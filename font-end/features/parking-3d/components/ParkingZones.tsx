"use client";
import { useMemo, useState } from "react";
import { Line } from "@react-three/drei";
import { parkingZones } from "../data/parkingZones";
import { siteLayout, parkingSpaces, floorY } from "../data/siteLayout";
import type { ParkingSpace, ZoneId } from "../types";
import type { SceneTheme } from "../hooks/useSceneTheme";
import { Instances, Polygon, type Instance } from "./Geometry";
export default function ParkingZones({
  visible,
  selected,
  onSelect,
  onSpaceSelect,
  selectedSpace,
  floor,
  exploded,
  labels,
  outlines,
  cars,
  theme,
}: {
  visible: ZoneId[];
  selected: ZoneId;
  onSelect: (id: ZoneId) => void;
  onSpaceSelect: (space: ParkingSpace) => void;
  selectedSpace: string | null;
  floor: number | null;
  exploded: boolean;
  labels: boolean;
  outlines: boolean;
  cars: boolean;
  theme: SceneTheme;
}) {
  const [hovered, setHovered] = useState<ZoneId | null>(null);
  const spaces = useMemo(
    () =>
      parkingSpaces
        .filter(
          (s) =>
            visible.includes(s.zoneId) &&
            (s.zoneId !== "P5" || floor == null || s.floor === floor),
        )
        .map((s) => ({
          ...s,
          position:
            s.zoneId === "P5"
              ? ([s.position[0], floorY(s.floor!, exploded), s.position[2]] as [
                  number,
                  number,
                  number,
                ])
              : s.position,
        })),
    [visible, floor, exploded],
  );
  const { pads, lines, carBodies, carTops } = useMemo(() => {
    const pads: Instance[] = [],
      lines: Instance[] = [],
      carBodies: Instance[] = [],
      carTops: Instance[] = [];
    spaces.forEach((s, i) => {
      const [x, y, z] = s.position,
        r = s.rotation;
      pads.push({
        position: [x, y, z],
        scale: [1.5, 0.03, 2.9],
        rotation: r,
        color:
          s.id === selectedSpace
            ? "#f8cc5c"
            : theme.dark
              ? "#344b44"
              : "#9aa9a0",
      });
      for (const [dx, dz, sx, sz] of [
        [-0.75, 0, 0.07, 2.9],
        [0.75, 0, 0.07, 2.9],
        [0, 1.45, 1.5, 0.07],
      ])
        lines.push({
          position: [
            x + dx * Math.cos(r) + dz * Math.sin(r),
            y + 0.035,
            z - dx * Math.sin(r) + dz * Math.cos(r),
          ],
          scale: [sx, 0.03, sz],
          rotation: r,
        });
      // Deterministic illustration only, never occupancy data.
      if (cars && i % 4 === 0) {
        const color = ["#fafbf8", "#6c96ab", "#c2a580", "#65766d"][(i % 7) % 4];
        carBodies.push({
          position: [x, y + 0.4, z],
          scale: [1.12, 0.65, 2.25],
          rotation: r,
          color,
        });
        carTops.push({
          position: [x, y + 0.85, z],
          scale: [0.93, 0.38, 1.25],
          rotation: r,
        });
      }
    });
    return { pads, lines, carBodies, carTops };
  }, [spaces, selectedSpace, theme.dark, cars]);
  return (
    <group>
      {parkingZones
        .filter((z) => visible.includes(z.id))
        .map((zone) => {
          const points = siteLayout.polygons[zone.id],
            highlight = selected === zone.id || hovered === zone.id;
          return (
            <group key={zone.id}>
              <Polygon
                points={points}
                color={zone.color}
                opacity={highlight ? 0.36 : 0.13}
                height={0.19}
                onClick={() => onSelect(zone.id)}
                onHover={(hover) => {
                  setHovered(hover ? zone.id : null);
                  document.body.style.cursor = hover ? "pointer" : "";
                }}
              />
              {outlines && (
                <Line
                  points={[...points, points[0]].map(([x, z]) => [x, 0.24, z])}
                  color={zone.color}
                  lineWidth={highlight ? 3 : 1.5}
                />
              )}
            </group>
          );
        })}
      <Instances
        items={pads}
        color={theme.road}
        onSelect={(i) => onSpaceSelect(spaces[i])}
      />
      <Instances items={lines} color={theme.dark ? "#b7c8bc" : "#f9fff7"} />
      {cars && (
        <>
          <Instances items={carBodies} color="white" />
          <Instances
            items={carTops}
            color={theme.dark ? "#1d3542" : "#7998a0"}
          />
        </>
      )}
    </group>
  );
}
