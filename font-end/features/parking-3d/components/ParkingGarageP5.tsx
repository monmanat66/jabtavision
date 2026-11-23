"use client";
import { useMemo } from "react";
import { siteLayout, floorY } from "../data/siteLayout";
import type { SceneTheme } from "../hooks/useSceneTheme";
import { Instances, type Instance } from "./Geometry";
export default function ParkingGarageP5({
  floor,
  exploded,
  theme,
  onSelect,
  labels,
}: {
  floor: number | null;
  exploded: boolean;
  theme: SceneTheme;
  onSelect: () => void;
  labels: boolean;
}) {
  const g = siteLayout.garage;
  const floors = [1, 2, 3, 4, 5, 6].filter((f) => floor == null || f === floor);
  const columns = useMemo(() => {
    const all: Instance[] = [];
    floors.forEach((f) => {
      const y = floorY(f, exploded);
      [-1, 1].forEach((side) => {
        for (let i = 0; i < 9; i++)
          all.push({
            position: [
              g.position[0] - g.width / 2 + 1 + i * 4.3,
              y + 1.5,
              g.position[2] + side * (g.depth / 2 - 0.7),
            ],
            scale: [0.5, 3.1, 0.5],
          });
      });
    });
    return all;
  }, [floor, exploded]);
  return (
    <group>
      {floors.map((f) => {
        const y = floorY(f, exploded);
        return (
          <group key={f}>
            <mesh
              position={[g.position[0], y - 0.3, g.position[2]]}
              onClick={(e) => {
                e.stopPropagation();
                onSelect();
              }}
            >
              <boxGeometry args={[g.width, 0.45, g.depth]} />
              <meshStandardMaterial
                color={theme.dark ? "#6d8494" : "#d4dee4"}
              />
            </mesh>
            <mesh
              position={[g.position[0], y + 0.12, g.position[2] + g.depth / 2]}
            >
              <boxGeometry args={[g.width, 0.4, 0.3]} />
              <meshStandardMaterial color="#3485de" />
            </mesh>
            <mesh
              position={[g.position[0], y + 0.12, g.position[2] - g.depth / 2]}
            >
              <boxGeometry args={[g.width, 0.4, 0.3]} />
              <meshStandardMaterial color="#3485de" />
            </mesh>
          </group>
        );
      })}
      <Instances items={columns} color={theme.building} />
      {[1, 2].map((i) => (
        <mesh
          key={i}
          position={[
            g.position[0] + (i === 1 ? -g.width / 2 + 5 : g.width / 2 - 5),
            floorY(floor ?? 6, exploded) + 0.3,
            g.position[2] - 4,
          ]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <ringGeometry args={[2.3, 3.6, 24]} />
          <meshStandardMaterial color={theme.roof} />
        </mesh>
      ))}
    </group>
  );
}
