/* eslint-disable react-hooks/refs, react-hooks/immutability, react/no-unknown-property */
import { Canvas, useFrame } from '@react-three/fiber/native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, StyleSheet, View } from 'react-native';
import * as THREE from 'three';
import { pieceToDesign } from '@/geometry/transform';
import type { Project } from '@/model/types';

const SHOW_PIECES = true;

// --- SKIRT CONSTANTS ---
const R_TOP = 1.2;
const R_BOTTOM = 2.0;
const SKIRT_HEIGHT = 3.0;
const SURFACE_OFFSET = 0.02;
const MAX_EDGE_CM = 4;
const MAX_DEPTH = 8;

// --- TOTE BAG CONSTANTS ---
const TOTE_WIDTH = 3.0;
const TOTE_HEIGHT = 3.5;
const TOTE_DEPTH = 1.2;

// --- EXACT GUIDE BOUNDS FROM patterns.ts ---
// Skirt: Front guide goes from X=13 to X=57, Y=5 to Y=65. Center X is 35.
const SKIRT_MIN_X = 13;
const SKIRT_MAX_X = 57;
const SKIRT_MIN_Y = 5;
const SKIRT_MAX_Y = 65;

// Tote: Front guide goes X=5 to X=45. Back guide goes X=55 to X=95. Y=20 to Y=80.
const TOTE_FRONT_MIN_X = 5;
const TOTE_FRONT_MAX_X = 45;
const TOTE_BACK_MIN_X = 55;
const TOTE_BACK_MAX_X = 95;
const TOTE_MIN_Y = 20;
const TOTE_MAX_Y = 80;

type P = { x: number; y: number };
type Ref<T> = { current: T };

const dist = (a: P, b: P) => Math.hypot(a.x - b.x, a.y - b.y);
const mid = (a: P, b: P): P => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

// ---------------------------------------------------------
// 1. GEOMETRY PROJECTIONS
// ---------------------------------------------------------

// Skirt projection (Cylinder)
function projectToCone(x: number, y: number, out: number[]) {
  // Map X so the center of the skirt guide (X=35) is the front of the 3D cylinder
  // The canvas is 120cm wide, so we divide by 120 to get the full circle
  const theta = ((x - 35) / 120) * Math.PI * 2;

  // Map Y directly from the guide bounds (5 to 65) to the height of the skirt (0 to 1)
  let v = (y - SKIRT_MIN_Y) / (SKIRT_MAX_Y - SKIRT_MIN_Y);
  v = Math.max(0, Math.min(1, v)); // Clamp to edges

  const r = R_TOP + v * (R_BOTTOM - R_TOP) + SURFACE_OFFSET;
  out.push(r * Math.sin(theta), SKIRT_HEIGHT / 2 - v * SKIRT_HEIGHT, r * Math.cos(theta));
}

// Tote Bag projection (Box)
function projectToBox(x: number, y: number, out: number[]) {
  // Map Y from the tote guide bounds (20 to 80) to the box height
  let v = (y - TOTE_MIN_Y) / (TOTE_MAX_Y - TOTE_MIN_Y);
  v = Math.max(0, Math.min(1, v));
  const worldY = (0.5 - v) * TOTE_HEIGHT;

  if (x < 50) {
    // FRONT FACE
    let u = (x - TOTE_FRONT_MIN_X) / (TOTE_FRONT_MAX_X - TOTE_FRONT_MIN_X);
    u = Math.max(0, Math.min(1, u));
    const frontX = (u - 0.5) * TOTE_WIDTH;
    out.push(frontX, worldY, TOTE_DEPTH / 2 + SURFACE_OFFSET);
  } else {
    // BACK FACE (Mirrored so it appears correctly when rotated)
    let u = (x - TOTE_BACK_MIN_X) / (TOTE_BACK_MAX_X - TOTE_BACK_MIN_X);
    u = Math.max(0, Math.min(1, u));
    const backX = (0.5 - u) * TOTE_WIDTH;
    out.push(backX, worldY, -TOTE_DEPTH / 2 - SURFACE_OFFSET);
  }
}

// ---------------------------------------------------------
// 2. TRIANGULATION & SUBDIVISION
// ---------------------------------------------------------
function subdivide(a: P, b: P, c: P, tris: P[][], depth: number) {
  const ab = dist(a, b);
  const bc = dist(b, c);
  const ca = dist(c, a);
  const m = Math.max(ab, bc, ca);
  if (!isFinite(m)) return;
  if (m <= MAX_EDGE_CM || depth >= MAX_DEPTH) {
    tris.push([a, b, c]);
    return;
  }
  if (m === ab) {
    const d = mid(a, b);
    subdivide(a, d, c, tris, depth + 1);
    subdivide(d, b, c, tris, depth + 1);
  } else if (m === bc) {
    const d = mid(b, c);
    subdivide(a, b, d, tris, depth + 1);
    subdivide(a, d, c, tris, depth + 1);
  } else {
    const d = mid(c, a);
    subdivide(a, b, d, tris, depth + 1);
    subdivide(d, b, c, tris, depth + 1);
  }
}

function buildPieceGeometry(
  poly: P[],
  projectFn: (x: number, y: number, out: number[]) => void,
): THREE.BufferGeometry | null {
  const pts = poly.filter((p) => isFinite(p.x) && isFinite(p.y));
  if (pts.length > 1) {
    const f = pts[0]!;
    const l = pts[pts.length - 1]!;
    if (f.x === l.x && f.y === l.y) pts.pop();
  }
  if (pts.length < 3) return null;

  let triIndexes: number[][] = [];
  try {
    triIndexes = THREE.ShapeUtils.triangulateShape(
      pts.map((p) => new THREE.Vector2(p.x, p.y)),
      [],
    );
  } catch {
    triIndexes = [];
  }
  if (triIndexes.length === 0) {
    for (let i = 1; i < pts.length - 1; i++) triIndexes.push([0, i, i + 1]);
  }

  const tris: P[][] = [];
  for (const t of triIndexes) {
    const a = pts[t[0]!];
    const b = pts[t[1]!];
    const c = pts[t[2]!];
    if (a && b && c) subdivide(a, b, c, tris, 0);
  }
  if (tris.length === 0) return null;

  const positions: number[] = [];
  for (const t of tris) {
    for (const p of t) projectFn(p.x, p.y, positions);
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  return g;
}

// ---------------------------------------------------------
// 3. REACT COMPONENTS
// ---------------------------------------------------------
function PlacedPieces({ project, isTote }: { project: Project; isTote: boolean }) {
  const items = useMemo(() => {
    const result: { id: string; color: string; geometry: THREE.BufferGeometry }[] = [];
    if (!SHOW_PIECES) return result;
    const projectFn = isTote ? projectToBox : projectToCone;

    for (const piece of project.pieces) {
      if (piece.status !== 'canvas') continue;
      try {
        const poly = pieceToDesign(piece) as P[] | undefined;
        if (!poly) continue;
        const geometry = buildPieceGeometry(poly, projectFn);
        if (geometry) {
          result.push({ id: piece.id, color: piece.color || '#4d718a', geometry });
        }
      } catch (e) {
        console.log('3D piece failed:', piece.id, e);
      }
    }
    return result;
  }, [project.pieces, isTote]);

  useEffect(() => {
    return () => {
      items.forEach((i) => i.geometry.dispose());
    };
  }, [items]);

  return (
    <>
      {items.map((i) => (
        <mesh key={i.id} geometry={i.geometry}>
          {/* polygonOffset prevents the flickering/layering issues on iOS */}
          <meshBasicMaterial
            color={i.color}
            side={THREE.DoubleSide}
            polygonOffset
            polygonOffsetFactor={-1}
          />
        </mesh>
      ))}
    </>
  );
}

function SkirtModel() {
  return (
    <mesh>
      <cylinderGeometry args={[R_TOP, R_BOTTOM, SKIRT_HEIGHT, 32, 1, true]} />
      <meshBasicMaterial color="#c0c5c8" wireframe={true} transparent opacity={0.3} />
    </mesh>
  );
}

function ToteModel() {
  return (
    <group>
      <mesh>
        <boxGeometry args={[TOTE_WIDTH, TOTE_HEIGHT, TOTE_DEPTH]} />
        <meshBasicMaterial color="#c0c5c8" wireframe={true} transparent opacity={0.3} />
      </mesh>
      {/* Handles */}
      <mesh position={[-0.8, TOTE_HEIGHT / 2 + 0.6, 0]} rotation={[0, Math.PI / 2, 0]}>
        <torusGeometry args={[0.6, 0.06, 16, 32, Math.PI]} />
        <meshBasicMaterial color="#a0a5a8" />
      </mesh>
      <mesh position={[0.8, TOTE_HEIGHT / 2 + 0.6, 0]} rotation={[0, Math.PI / 2, 0]}>
        <torusGeometry args={[0.6, 0.06, 16, 32, Math.PI]} />
        <meshBasicMaterial color="#a0a5a8" />
      </mesh>
    </group>
  );
}

function SceneContent({ project, isDragging, dragOffset, isTote }: any) {
  const groupRef = useRef<THREE.Group>(null);
  const baseRotation = useRef(0);
  const wasDragging = useRef(false);

  useFrame((_state, delta) => {
    const g = groupRef.current;
    if (!g) return;
    if (isDragging.current) {
      wasDragging.current = true;
      g.rotation.y = baseRotation.current + dragOffset.current;
    } else {
      if (wasDragging.current) {
        baseRotation.current += dragOffset.current;
        dragOffset.current = 0;
        wasDragging.current = false;
      }
      baseRotation.current += delta * 0.4;
      g.rotation.y = baseRotation.current;
    }
  });

  return (
    <group ref={groupRef}>
      {isTote ? <ToteModel /> : <SkirtModel />}
      <PlacedPieces project={project} isTote={isTote} />
    </group>
  );
}

export function SkirtPreview({ project }: { project: Project }) {
  const isDragging = useRef(false);
  const dragOffset = useRef(0);
  const [ready, setReady] = useState(false);

  const isTote = project.mode?.kind === 'pattern' && project.mode.patternId === 'tote';

  useEffect(() => {
    const t = setTimeout(() => setReady(true), 400);
    return () => clearTimeout(t);
  }, []);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        isDragging.current = true;
      },
      onPanResponderMove: (_e, g) => {
        dragOffset.current = g.dx * 0.01;
      },
      onPanResponderRelease: () => {
        isDragging.current = false;
      },
      onPanResponderTerminate: () => {
        isDragging.current = false;
      },
    }),
  ).current;

  return (
    <View style={styles.container}>
      <View style={styles.canvasWrapper} {...panResponder.panHandlers}>
        {ready && (
          <Canvas
            style={{ flex: 1 }}
            camera={{ position: [0, 0, 6], fov: 50 }}
            onCreated={(s) => {
              s.gl.setClearColor('#f5f3ed');
              s.camera.lookAt(0, 0, 0);
            }}
          >
            {/* 1. Add a background color to the canvas so we know it's rendering */}
            <color attach="background" args={['#f5f3ed']} />

            <SceneContent
              project={project}
              isDragging={isDragging}
              dragOffset={dragOffset}
              isTote={isTote}
            />
          </Canvas>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  canvasWrapper: { flex: 1, backgroundColor: '#f5f3ed' },
});
