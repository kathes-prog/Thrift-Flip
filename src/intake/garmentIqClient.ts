/** Owner: P1. Adapter for the GarmentIQ Tailor HTTP API. */
import { Platform } from 'react-native';

import type { PickedPhoto } from './photos';
import { prepareGarmentIqUpload } from './prepareGarmentIqUpload';

export interface RawGarmentAnalysis {
  garmentType: string;
  /** Distances in the coordinate space of the uploaded image (pixels). */
  measurementsPx: Record<string, number>;
  landmarkConfidence?: Record<string, number>;
}

const headers = { 'ngrok-skip-browser-warning': '1' };
const trousersFields = {
  waist: 'waist',
  hips: 'hips',
  fullLength: 'full length',
  frontRise: 'front rise',
};

function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function invalidResponse(reason: string): never {
  throw new Error(`Invalid GarmentIQ response: ${reason}`);
}

// Decode UTF-8 JSON without relying on browser-only base64 APIs on native.
function decodeReport(encoded: string): unknown {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(encoded)) {
    invalidResponse('measurement report is not valid base64');
  }
  let bits = 0;
  let buffer = 0;
  let escaped = '';
  for (const char of encoded) {
    if (char === '=') break;
    buffer = (buffer << 6) | alphabet.indexOf(char);
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      escaped += '%' + ((buffer >> bits) & 255).toString(16).padStart(2, '0');
    }
  }
  return JSON.parse(decodeURIComponent(escaped));
}

function parseMeasurement(value: unknown): RawGarmentAnalysis {
  const image = Array.isArray(value) && value.length === 1 ? record(value[0]) : undefined;
  const label = image?.Class;
  const imageName = image?.['Image name'];
  const encoded = image?.['Measurement JSON (base64)'];
  if (typeof label !== 'string' || typeof imageName !== 'string' || typeof encoded !== 'string') {
    invalidResponse('expected one image result with a class, image name, and measurement report');
  }
  const garmentType = label
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, ' ');
  const report = record(record(decodeReport(encoded))?.[imageName]);
  const measurements = record(report?.measurements);
  if (!garmentType || !measurements)
    invalidResponse('missing garment class or report measurements');

  const measurementsPx: Record<string, number> = {};
  if (garmentType === 'trousers') {
    for (const [key, name] of Object.entries(trousersFields)) {
      const distance = record(measurements[name])?.distance;
      if (typeof distance !== 'number' || !Number.isFinite(distance) || distance < 0) {
        invalidResponse(`invalid or missing trouser distance for ${name}`);
      }
      measurementsPx[key] = distance;
    }
  }

  const confidence = Object.entries(record(report?.landmarks) ?? {}).flatMap(([id, value]) => {
    const score = record(value)?.conf;
    return typeof score === 'number' && Number.isFinite(score) ? [[id, score] as const] : [];
  });
  return {
    garmentType,
    measurementsPx,
    ...(confidence.length > 0 && { landmarkConfidence: Object.fromEntries(confidence) }),
  };
}

type RequestStage = 'health' | 'setup' | 'measure';
const MEASURE_TIMEOUT_MS = 120_000;

function redactDiagnostic(text: string): string {
  return text
    .replace(/data:[^\s"']+/gi, '[data URI redacted]')
    .replace(/\b(?:Bearer|Basic)\s+[\w./+=-]+/gi, '[authorization redacted]')
    .replace(
      /(["']?[^\s"'=:,{}]*(?:token|secret|password|api[_-]?key|authorization|cookie|base64)[^\s"'=:,{}]*["']?\s*[:=]\s*)(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[^\s,;}]+)/gi,
      '$1[redacted]',
    )
    .replace(/https?:\/\/[^\s"'<>]+/gi, '[URL redacted]')
    .replace(/[A-Za-z0-9+/_=-]{32,}/g, '[long value redacted]')
    .slice(0, 1000);
}

// Expo's default fetch cannot serialize RN's URI-backed FormData parts.
// React Native's XMLHttpRequest sends them through its native multipart encoder.
function postNativeForm(
  url: string,
  body: FormData,
  timeoutMs: number,
  signal: AbortSignal,
): Promise<Pick<Response, 'status' | 'ok' | 'text' | 'json'>> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url);
    xhr.timeout = timeoutMs;
    for (const [name, value] of Object.entries(headers)) xhr.setRequestHeader(name, value);
    xhr.onload = () =>
      resolve({
        status: xhr.status,
        ok: xhr.status >= 200 && xhr.status < 300,
        text: async () => xhr.responseText,
        json: async () => JSON.parse(xhr.responseText),
      });
    xhr.onerror = () => reject(new Error('GarmentIQ upload failed'));
    xhr.ontimeout = () => reject(new Error('GarmentIQ upload timed out'));
    signal.addEventListener(
      'abort',
      () => {
        reject(new Error('GarmentIQ upload timed out'));
        xhr.abort();
      },
      { once: true },
    );
    xhr.send(body);
  });
}

async function request(
  baseUrl: string,
  stage: RequestStage,
  timeoutMs: number,
  body?: FormData,
): Promise<unknown> {
  const nativeUpload = stage === 'measure' && body && Platform.OS !== 'web';
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  const measureStartedAt = __DEV__ && stage === 'measure' ? Date.now() : null;
  try {
    if (__DEV__) console.info(`[GarmentIQ] ${stage} start`);
    const requestUrl = `${baseUrl}/${stage}`;
    if (__DEV__ && stage === 'health') console.log('[GarmentIQ] health URL', requestUrl);
    const response = nativeUpload
      ? await postNativeForm(requestUrl, body, timeoutMs, controller.signal)
      : await fetch(requestUrl, {
          method: body ? 'POST' : 'GET',
          headers,
          body,
          signal: controller.signal,
        });
    if (__DEV__) console.info(`[GarmentIQ] ${stage} status`, response.status);
    if (!response.ok) {
      if (__DEV__ && stage !== 'health') {
        try {
          const responseText = await response.text();
          console.warn(
            `[GarmentIQ] ${stage} error response`,
            response.status,
            redactDiagnostic(responseText),
          );
        } catch (error) {
          console.warn(
            `[GarmentIQ] ${stage} error response could not be read`,
            redactDiagnostic(String(error)),
          );
        }
      }
      throw new Error(`GarmentIQ request failed with HTTP ${response.status}`);
    }
    return await response.json();
  } finally {
    clearTimeout(timeout);
    if (measureStartedAt !== null) {
      console.info(
        `[GarmentIQ] measure duration ${((Date.now() - measureStartedAt) / 1000).toFixed(1)}s`,
      );
    }
  }
}

export async function measureWithGarmentIq(
  baseUrl: string,
  front: PickedPhoto,
): Promise<{ rawAnalysis: RawGarmentAnalysis; calibrationPhoto: PickedPhoto }> {
  try {
    const health = record(await request(baseUrl, 'health', 10_000));
    if (typeof health?.status !== 'string' || !health.status.trim()) {
      invalidResponse('health payload is missing a status');
    }
  } catch (error) {
    if (__DEV__) {
      console.warn('[GarmentIQ] health unavailable; continuing', redactDiagnostic(String(error)));
    }
  }

  let stage: RequestStage | 'measure photo preparation' | 'parse' = 'setup';
  try {
    // Setup sets options on the runtime. Match Tailor's setup-before-measure flow.
    const setup = new FormData();
    setup.append('do_derive', 'true');
    setup.append('do_refine', 'true');
    if (!record(await request(baseUrl, 'setup', 60_000, setup))) {
      invalidResponse('setup payload is not a JSON object');
    }

    stage = 'measure photo preparation';
    if (__DEV__) {
      const uri = /^(file|blob|content|ph|assets-library):/i.test(front.uri)
        ? front.uri.split(/[?#]/, 1)[0]
        : '[URI redacted]';
      console.info('[GarmentIQ] front photo URI', uri);
      const extension = /\.([a-z0-9]+)$/i.exec(uri ?? '')?.[1]?.toLowerCase();
      if (extension) console.info('[GarmentIQ] front photo extension', extension);
    }
    const { uri, width, height, name, type } = await prepareGarmentIqUpload(front);
    if (__DEV__) {
      console.info('[GarmentIQ] prepared upload URI', uri);
      console.info('[GarmentIQ] prepared upload type', type);
      console.info('[GarmentIQ] prepared upload dimensions', { width, height });
    }
    const images = new FormData();
    if (Platform.OS === 'web') {
      const photo = await fetch(uri);
      if (!photo.ok) throw new Error('Could not read prepared garment photo');
      images.append('images', await photo.blob(), name);
    } else {
      // The DOM typings omit the URI descriptor supported by native FormData.
      images.append('images', { uri, name, type } as unknown as Blob);
    }
    stage = 'measure';
    const response = await request(baseUrl, 'measure', MEASURE_TIMEOUT_MS, images);
    stage = 'parse';
    const analysis = parseMeasurement(response);
    if (__DEV__) console.info('[GarmentIQ] parse success, detected class', analysis.garmentType);
    return { rawAnalysis: analysis, calibrationPhoto: { uri, width, height } };
  } catch (error) {
    if (__DEV__)
      console.warn(
        `[GarmentIQ] falling back after ${stage} failure`,
        redactDiagnostic(String(error)),
      );
    throw error;
  }
}
