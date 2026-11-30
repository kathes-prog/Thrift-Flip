import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import type { PickedPhoto } from './photos';

const MAX_LONG_EDGE = 2048;

export async function prepareGarmentIqUpload(photo: PickedPhoto) {
  // The native loader applies orientation and can downsample while decoding.
  const context = ImageManipulator.manipulate(photo.uri, {
    maxWidth: MAX_LONG_EDGE,
    maxHeight: MAX_LONG_EDGE,
  });
  try {
    let image = await context.renderAsync();
    try {
      const longEdge = Math.max(image.width, image.height);
      if (longEdge > MAX_LONG_EDGE) {
        const scale = MAX_LONG_EDGE / longEdge;
        context.resize({
          width: Math.max(1, Math.round(image.width * scale)),
          height: Math.max(1, Math.round(image.height * scale)),
        });
        const resized = await context.renderAsync();
        image.release();
        image = resized;
      }
      const { uri, width, height } = await image.saveAsync({
        format: SaveFormat.JPEG,
        compress: 0.9,
      });
      return { uri, width, height, name: 'garment-front.jpg', type: 'image/jpeg' as const };
    } finally {
      image.release();
    }
  } finally {
    context.release();
  }
}
