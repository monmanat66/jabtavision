"use client";
import { useMemo } from "react";
import { siteLayout, treePositions } from "../data/siteLayout";
import type { SceneTheme } from "../hooks/useSceneTheme";
import { Instances, type Instance } from "./Geometry";
export default function Buildings({ theme }: { theme: SceneTheme }) {
  const { roofLines, windows, trunks, crowns } = useMemo(() => {
    const roofLines: Instance[] = [],
      windows: Instance[] = [];
    for (const b of siteLayout.buildings) {
      const [x, y, z] = b.position,
        [w, h, d] = b.size;
      for (let i = 1; i < Math.floor(w / 3); i++)
        roofLines.push({
          position: [x - w / 2 + i * 3, y + h / 2 + 0.35, z],
          scale: [0.12, 0.15, d - 0.4],
        });
      for (let i = 0; i < Math.floor(w / 4); i++)
        windows.push({
          position: [x - w / 2 + 2 + i * 4, 2, z + d / 2 + 0.05],
          scale: [2.7, 2.4, 0.12],
        });
    }
    return {
      roofLines,
      windows,
      trunks: treePositions.map(
        ([x, y, z]) =>
          ({ position: [x, y + 1, z], scale: [0.55, 2, 0.55] }) as Instance,
      ),
      crowns: treePositions.map(
        ([x, y, z], i) =>
          ({
            position: [x, y + 2.9, z],
            scale: [1.6 + (i % 3) * 0.15, 2.1, 1.6],
          }) as Instance,
      ),
    };
  }, []);
  return (
    <group>
      {siteLayout.buildings.map((b) => (
        <group key={b.id}>
          <mesh position={b.position}>
            <boxGeometry args={b.size} />
            <meshStandardMaterial color={theme.building} />
          </mesh>
          <mesh
            position={[
              b.position[0],
              b.position[1] + b.size[1] / 2 + 0.13,
              b.position[2],
            ]}
          >
            <boxGeometry args={[b.size[0] + 0.6, 0.26, b.size[2] + 0.6]} />
            <meshStandardMaterial
              color={theme.roof}
              metalness={0.15}
              roughness={0.7}
            />
          </mesh>
          <mesh
            position={[
              b.position[0],
              0.15,
              b.position[2] + b.size[2] / 2 + 1.6,
            ]}
          >
            <boxGeometry args={[b.size[0], 0.2, 3]} />
            <meshStandardMaterial color={theme.dark ? "#52695b" : "#eeeade"} />
          </mesh>
        </group>
      ))}
      <Instances items={roofLines} color={theme.dark ? "#688275" : "#e3ebe6"} />
      <Instances items={windows} color={theme.dark ? "#78b5a2" : "#7aa99a"} />
      <Instances items={trunks} color="#77654a" kind="cylinder" />
      <Instances items={crowns} color={theme.tree} kind="sphere" />
    </group>
  );
}
