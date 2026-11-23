"use client";
import type { CameraMarker, ZoneId } from "../types";
import { floorY, siteLayout } from "../data/siteLayout";
export default function CameraMarkers({
  cameras,
  visible,
  floor,
  exploded,
  onSelect,
}: {
  cameras: CameraMarker[];
  visible: ZoneId[];
  floor: number | null;
  exploded: boolean;
  onSelect: (camera: CameraMarker) => void;
}) {
  return (
    <group>
      {cameras
        .filter(
          (c) =>
            visible.includes(c.zoneId) &&
            (c.zoneId !== "P5" || floor == null || c.floor === floor),
        )
        .map((c) => {
          const p = [...c.position] as [number, number, number];
          if (c.zoneId === "P5" && c.floor && exploded)
            p[1] += floorY(c.floor, true) - floorY(c.floor, false);
          return (
            <group key={c.id} position={p}>
              <mesh>
                <sphereGeometry args={[0.65, 8, 6]} />
                <meshStandardMaterial color="#4e9383" />
              </mesh>
            </group>
          );
        })}
    </group>
  );
}
