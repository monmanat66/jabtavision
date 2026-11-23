"use client";
import type { RefObject } from "react";
import { Video } from "lucide-react";
import { useFrame } from "@react-three/fiber";
import { Vector3 } from "three";
import { parkingZones } from "../data/parkingZones";
import { floorY, siteLayout } from "../data/siteLayout";
import type { CameraMarker, Vec3, ZoneId } from "../types";

// HTML remains in the application's React root; WebGL only projects its positions.
// This avoids creating/unmounting a second React root per label on route/floor changes.
export function ProjectLabels({
  root,
}: {
  root: RefObject<HTMLDivElement | null>;
}) {
  const point = new Vector3();
  useFrame(({ camera, size }) => {
    root.current
      ?.querySelectorAll<HTMLElement>("[data-world-position]")
      .forEach((node) => {
        const [x, y, z] = node.dataset.worldPosition!.split(",").map(Number);
        point.set(x, y, z).project(camera);
        node.style.visibility =
          point.z >= -1 &&
          point.z <= 1 &&
          Math.abs(point.x) < 1.15 &&
          Math.abs(point.y) < 1.15
            ? "visible"
            : "hidden";
        node.style.transform = `translate(${(point.x / 2 + 0.5) * size.width}px, ${(-point.y / 2 + 0.5) * size.height}px) translate(-50%, -50%)`;
      });
  });
  return null;
}
export default function ZoneLabels({
  root,
  visible,
  selected,
  floor,
  exploded,
  labels,
  cameras,
  onZoneSelect,
  onFloorSelect,
  onCameraSelect,
}: {
  root: RefObject<HTMLDivElement | null>;
  visible: ZoneId[];
  selected: ZoneId;
  floor: number | null;
  exploded: boolean;
  labels: boolean;
  cameras: CameraMarker[];
  onZoneSelect: (id: ZoneId) => void;
  onFloorSelect: (floor: number) => void;
  onCameraSelect: (c: CameraMarker) => void;
}) {
  return (
    <div className="parking-html-labels" ref={root}>
      {labels &&
        parkingZones
          .filter((z) => visible.includes(z.id))
          .map((zone) => {
            const position = [...siteLayout.labelPositions[zone.id]] as Vec3;
            if (zone.id === "P5")
              position[1] = floorY(floor ?? 6, exploded) + 5.5;
            return (
              <div
                className="parking-world-label"
                data-world-position={position.join(",")}
                key={zone.id}
              >
                <button
                  className={`zone-label ${selected === zone.id ? "selected" : ""}`}
                  style={{ "--zone-color": zone.color } as React.CSSProperties}
                  onClick={() => onZoneSelect(zone.id)}
                  aria-label={`เลือกโซน ${zone.id}`}
                >
                  <strong>{zone.id}</strong>
                  <span>
                    {zone.id === "P5" ? "อาคารจอดรถ 6 ชั้น" : zone.label}
                    <small>{zone.capacity} ช่อง</small>
                  </span>
                </button>
              </div>
            );
          })}
      {labels &&
        visible.includes("P5") &&
        [1, 2, 3, 4, 5, 6]
          .filter((f) => floor == null || f === floor)
          .map((f) => (
            <div
              className="parking-world-label"
              key={`floor-${f}`}
              data-world-position={[
                siteLayout.garage.position[0] - siteLayout.garage.width / 2 - 1,
                floorY(f, exploded) + 0.4,
                siteLayout.garage.position[2] + siteLayout.garage.depth / 2,
              ].join(",")}
            >
              <button
                className="garage-floor-label"
                onClick={() => onFloorSelect(f)}
                aria-label={`P5 ชั้น ${f}`}
              >
                {f}
              </button>
            </div>
          ))}
      {cameras
        .filter(
          (c) =>
            visible.includes(c.zoneId) &&
            (c.zoneId !== "P5" || floor == null || c.floor === floor),
        )
        .map((c) => {
          const p = [...c.position] as Vec3;
          p[1] += 1.6;
          if (c.zoneId === "P5" && c.floor && exploded)
            p[1] += floorY(c.floor, true) - floorY(c.floor, false);
          return (
            <div
              className="parking-world-label"
              key={`camera-${c.id}`}
              data-world-position={p.join(",")}
            >
              <button
                className="camera-map-marker"
                onClick={() => onCameraSelect(c)}
                aria-label={`เลือกกล้อง ${c.name}`}
              >
                <Video size={14} />
                {c.name}
              </button>
            </div>
          );
        })}
    </div>
  );
}
