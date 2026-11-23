"use client";
import { useLayoutEffect, useMemo, useRef } from "react";
import { Color, DoubleSide, InstancedMesh, Object3D, Shape } from "three";
import type { ThreeEvent } from "@react-three/fiber";
import type { Vec3 } from "../types";
export type Instance = {
  position: Vec3;
  scale: Vec3;
  rotation?: number;
  color?: string;
};
export function Instances({
  items,
  color,
  onSelect,
  kind = "box",
}: {
  items: Instance[];
  color: string;
  onSelect?: (index: number) => void;
  kind?: "box" | "sphere" | "cylinder";
}) {
  const mesh = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    if (!mesh.current) return;
    const object = new Object3D(),
      tint = new Color();
    items.forEach((item, i) => {
      object.position.set(...item.position);
      object.rotation.set(0, item.rotation ?? 0, 0);
      object.scale.set(...item.scale);
      object.updateMatrix();
      mesh.current!.setMatrixAt(i, object.matrix);
      mesh.current!.setColorAt(i, tint.set(item.color ?? color));
    });
    mesh.current.instanceMatrix.needsUpdate = true;
    if (mesh.current.instanceColor)
      mesh.current.instanceColor.needsUpdate = true;
    mesh.current.computeBoundingSphere();
    mesh.current.computeBoundingBox();
  }, [items, color]);
  if (!items.length) return null;
  return (
    <instancedMesh
      ref={mesh}
      args={[undefined, undefined, items.length]}
      onClick={
        onSelect
          ? (e: ThreeEvent<MouseEvent>) => {
              e.stopPropagation();
              if (e.instanceId != null) onSelect(e.instanceId);
            }
          : undefined
      }
    >
      {kind === "sphere" ? (
        <sphereGeometry args={[1, 8, 6]} />
      ) : kind === "cylinder" ? (
        <cylinderGeometry args={[0.5, 0.5, 1, 6]} />
      ) : (
        <boxGeometry args={[1, 1, 1]} />
      )}
      <meshStandardMaterial color="white" roughness={0.86} />
    </instancedMesh>
  );
}
export function Polygon({
  points,
  color,
  height = 0.03,
  opacity = 1,
  onClick,
  onHover,
}: {
  points: [number, number][];
  color: string;
  height?: number;
  opacity?: number;
  onClick?: () => void;
  onHover?: (hover: boolean) => void;
}) {
  const shape = useMemo(() => {
    const s = new Shape();
    points.forEach(([x, z], i) => (i ? s.lineTo(x, -z) : s.moveTo(x, -z)));
    s.closePath();
    return s;
  }, [points]);
  return (
    <mesh
      rotation={[-Math.PI / 2, 0, 0]}
      position={[0, height, 0]}
      onClick={
        onClick
          ? (e) => {
              e.stopPropagation();
              onClick();
            }
          : undefined
      }
      onPointerOver={
        onHover
          ? (e) => {
              e.stopPropagation();
              onHover(true);
            }
          : undefined
      }
      onPointerOut={onHover ? () => onHover(false) : undefined}
    >
      <shapeGeometry args={[shape]} />
      <meshStandardMaterial
        color={color}
        transparent={opacity < 1}
        opacity={opacity}
        side={DoubleSide}
        roughness={1}
      />
    </mesh>
  );
}
