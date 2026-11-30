/* eslint-disable react-hooks/refs, react-hooks/immutability, react/no-unknown-property */
import { Canvas, useFrame } from '@react-three/fiber/native';
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { PanResponder, StyleSheet, View } from 'react-native';
import * as THREE from 'three';

import {
  CROPPED_TOP_ID,
  getPattern,
  SHOULDER_BAG_ID,
  SKIRT_ID,
  TOTE_ID,
} from '@/fixtures/patterns';
import { clipToRegion } from '@/geometry/clip';
import { pieceToDesign } from '@/geometry/transform';
import type { GuideRegion, Pattern, Project } from '@/model/types';
import type { Point, Polygon } from '@/model/units';

import {
  getRegionProjection,
  type ProjectPoint,
  projectSkirt,
  SHOULDER_BOX,
  SKIRT_SHELL,
  TOTE_BOX,
} from './patternSurfaces';

const PAPER = '#f5f3ed';
const SHELL = '#adb9bd';
const MAX_EDGE_CM = 4;

type Triangle = [Point, Point, Point];

function triangulate(polygon: Polygon): Triangle[] {
  const points = polygon.filter(({ x, y }) => Number.isFinite(x) && Number.isFinite(y));
  if (points.length < 3) return [];
  return THREE.ShapeUtils.triangulateShape(
    points.map(({ x, y }) => new THREE.Vector2(x, y)),
    [],
  ).map(([a, b, c]) => [points[a!]!, points[b!]!, points[c!]!]);
}

function projectTriangle([a, b, c]: Triangle, project: ProjectPoint, out: number[], depth = 0) {
  const ab = Math.hypot(a.x - b.x, a.y - b.y);
  const bc = Math.hypot(b.x - c.x, b.y - c.y);
  const ca = Math.hypot(c.x - a.x, c.y - a.y);
  const longest = Math.max(ab, bc, ca);
  if (longest <= MAX_EDGE_CM || depth === 8) {
    for (const { x, y } of [a, b, c]) out.push(...project(x, y));
    return;
  }
  const [start, end, other] = longest === ab ? [a, b, c] : longest === bc ? [b, c, a] : [c, a, b];
  const middle = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
  projectTriangle([start, middle, other], project, out, depth + 1);
  projectTriangle([middle, end, other], project, out, depth + 1);
}

function geometry(positions: number[]) {
  const result = new THREE.BufferGeometry();
  result.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  return result;
}

interface PreviewRegion {
  guide: GuideRegion;
  project: ProjectPoint;
  clips: GuideRegion[];
}

function makeRegions(pattern: Pattern): PreviewRegion[] {
  return pattern.guideRegions.flatMap((guide) => {
    const project = getRegionProjection(pattern.id, guide);
    if (!project) return [];
    // The shared clipper accepts convex regions. Triangles also cover the
    // bodice neckline and armholes without projecting fabric across openings.
    return [
      {
        guide,
        project,
        clips: triangulate(guide.polygon).map((polygon) => ({ ...guide, polygon })),
      },
    ];
  });
}

function projectPiece(polygon: Polygon, regions: PreviewRegion[], continuous?: ProjectPoint) {
  const triangles = triangulate(polygon);
  const positions: number[] = [];
  if (continuous) {
    triangles.forEach((triangle) => projectTriangle(triangle, continuous, positions));
  } else {
    for (const { clips, project } of regions) {
      for (const clip of clips) {
        for (const triangle of triangles) {
          for (const fragment of clipToRegion(triangle, clip)) {
            triangulate(fragment).forEach((part) => projectTriangle(part, project, positions));
          }
        }
      }
    }
  }
  return positions;
}

function bodiceSeams(regions: PreviewRegion[]) {
  const [front, back] = regions;
  if (!front || !back) return [];
  // Bridge the shoulder straps and lower side seams. Leave neck, arms and hem open.
  const seams = [
    [0, 1, 5, 4],
    [4, 5, 1, 0],
    [7, 8, 10, 9],
    [9, 10, 8, 7],
  ] as const;
  return seams.flatMap(([a, b, c, d]) => {
    const f0 = front.guide.polygon[a]!;
    const f1 = front.guide.polygon[b]!;
    const b0 = back.guide.polygon[c]!;
    const b1 = back.guide.polygon[d]!;
    const p = front.project(f0.x, f0.y);
    const q = front.project(f1.x, f1.y);
    const r = back.project(b0.x, b0.y);
    const s = back.project(b1.x, b1.y);
    return [...p, ...q, ...s, ...p, ...s, ...r];
  });
}

interface PreviewModel {
  box?: [number, number, number];
  continuous?: ProjectPoint;
  guideShell?: (region: GuideRegion) => boolean;
  seams?: (regions: PreviewRegion[]) => number[];
}

const models: Record<string, PreviewModel> = {
  [SKIRT_ID]: { continuous: projectSkirt, guideShell: () => false },
  [TOTE_ID]: { box: TOTE_BOX, guideShell: ({ id }) => id.startsWith('tote-strap-') },
  [CROPPED_TOP_ID]: { seams: bodiceSeams },
  [SHOULDER_BAG_ID]: { box: SHOULDER_BOX },
};

function PreviewMeshes({ pattern, project }: { pattern: Pattern; project: Project }) {
  const model = models[pattern.id];
  const regions = useMemo(() => makeRegions(pattern), [pattern]);
  const shell = useMemo(() => {
    const panels = regions.flatMap(({ guide, project: map, clips }, index) => {
      if (model?.guideShell && !model.guideShell(guide)) return [];
      const positions: number[] = [];
      for (const { polygon } of clips) projectTriangle(polygon as Triangle, map, positions);
      const color = guide.id.includes('strap')
        ? (project.sources[0]?.shade ?? '#60798a')
        : index % 2 === 0
          ? SHELL
          : '#91a1a8';
      return [{ id: guide.id, geometry: geometry(positions), color }];
    });
    const seams = model?.seams?.(regions);
    if (seams?.length) panels.push({ id: 'seams', geometry: geometry(seams), color: SHELL });
    return panels;
  }, [model, project.sources, regions]);
  const fabric = useMemo(
    () =>
      project.pieces.flatMap((piece) => {
        if (piece.status !== 'canvas') return [];
        const positions = projectPiece(pieceToDesign(piece), regions, model?.continuous);
        return positions.length
          ? [{ id: piece.id, geometry: geometry(positions), color: piece.color }]
          : [];
      }),
    [model, project.pieces, regions],
  );

  useEffect(() => () => shell.forEach((item) => item.geometry.dispose()), [shell]);
  useEffect(() => () => fabric.forEach((item) => item.geometry.dispose()), [fabric]);

  return (
    <>
      {model?.continuous ? (
        <mesh>
          <cylinderGeometry
            args={[SKIRT_SHELL.waist, SKIRT_SHELL.hem, SKIRT_SHELL.height, 32, 1, true]}
          />
          <meshBasicMaterial color="#c0c5c8" wireframe transparent opacity={0.3} />
        </mesh>
      ) : null}
      {model?.box ? (
        <mesh>
          <boxGeometry args={model.box} />
          <meshBasicMaterial color={SHELL} />
        </mesh>
      ) : null}
      {shell.map((item) => (
        <mesh key={item.id} geometry={item.geometry}>
          <meshBasicMaterial color={item.color} side={THREE.DoubleSide} />
        </mesh>
      ))}
      {fabric.map((item) => (
        <mesh key={item.id} geometry={item.geometry}>
          <meshBasicMaterial
            color={item.color}
            side={THREE.DoubleSide}
            polygonOffset
            polygonOffsetFactor={-1}
            polygonOffsetUnits={-1}
          />
        </mesh>
      ))}
    </>
  );
}

function SceneContent({
  pattern,
  project,
  isDragging,
  dragOffset,
}: {
  pattern: Pattern;
  project: Project;
  isDragging: RefObject<boolean>;
  dragOffset: RefObject<number>;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const baseRotation = useRef(0);
  const wasDragging = useRef(false);

  useFrame((_state, delta) => {
    const group = groupRef.current;
    if (!group) return;
    if (isDragging.current) {
      wasDragging.current = true;
      group.rotation.y = baseRotation.current + dragOffset.current;
      return;
    }
    if (wasDragging.current) {
      baseRotation.current += dragOffset.current;
      dragOffset.current = 0;
      wasDragging.current = false;
    }
    baseRotation.current += delta * 0.4;
    group.rotation.y = baseRotation.current;
  });

  return (
    <group ref={groupRef}>
      <PreviewMeshes pattern={pattern} project={project} />
    </group>
  );
}

export function PatternPreview3D({ project }: { project: Project }) {
  const isDragging = useRef(false);
  const dragOffset = useRef(0);
  const [ready, setReady] = useState(false);
  const pattern = project.mode?.kind === 'pattern' ? getPattern(project.mode.patternId) : undefined;

  useEffect(() => {
    const timer = setTimeout(() => setReady(true), 400);
    return () => clearTimeout(timer);
  }, []);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          isDragging.current = true;
        },
        onPanResponderMove: (_event, gesture) => {
          dragOffset.current = gesture.dx * 0.01;
        },
        onPanResponderRelease: () => {
          isDragging.current = false;
        },
        onPanResponderTerminate: () => {
          isDragging.current = false;
        },
      }),
    [],
  );

  if (!pattern?.has3dPreview) return null;
  return (
    <View style={styles.canvas} {...panResponder.panHandlers}>
      {ready ? (
        <Canvas
          style={styles.canvas}
          camera={{ position: [0, 1.2, 7], fov: 50 }}
          onCreated={({ gl, camera }) => {
            gl.setClearColor(PAPER);
            camera.lookAt(0, 0, 0);
          }}
        >
          <color attach="background" args={[PAPER]} />
          <SceneContent
            pattern={pattern}
            project={project}
            isDragging={isDragging}
            dragOffset={dragOffset}
          />
        </Canvas>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({ canvas: { flex: 1, backgroundColor: PAPER } });
