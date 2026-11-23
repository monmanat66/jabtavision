"use client";
import { useMemo } from "react";
import { CatmullRomCurve3, Vector3 } from "three";
import { siteLayout } from "../data/siteLayout";
import type { SceneTheme } from "../hooks/useSceneTheme";
import { Instances, Polygon, type Instance } from "./Geometry";
export default function Roads({ theme }: { theme: SceneTheme }) {
  const { edge, marks } = useMemo(() => {
    const curve = new CatmullRomCurve3(
      siteLayout.road.map(([x, z]) => new Vector3(x, 0, z)),
    );
    const left: [number, number][] = [],
      right: [number, number][] = [],
      marks: Instance[] = [];
    for (let i = 0; i <= 110; i++) {
      const t = i / 110,
        p = curve.getPoint(t),
        v = curve.getTangent(t);
      left.push([p.x - v.z * 5.8, p.z + v.x * 5.8]);
      right.push([p.x + v.z * 5.8, p.z - v.x * 5.8]);
      if (i % 3 === 0)
        marks.push({
          position: [p.x, 0.095, p.z],
          scale: [0.18, 0.04, 2.2],
          rotation: Math.atan2(v.x, v.z),
        });
    }
    return { edge: [...left, ...right.reverse()], marks };
  }, []);
  return (
    <>
      <Polygon points={edge} color={theme.road} height={0.06} />
      <Instances items={marks} color={theme.dark ? "#cfca89" : "#fff4c3"} />
    </>
  );
}
