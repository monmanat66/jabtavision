"use client";
import { useEffect, useRef, type RefObject } from "react";
import { Canvas, useThree, useFrame } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { PerspectiveCamera, Vector3 } from "three";
import type { CameraMarker, ParkingSpace, ZoneId } from "../types";
import type { SceneTheme } from "../hooks/useSceneTheme";
import { siteLayout } from "../data/siteLayout";
import Buildings from "./Buildings";
import Roads from "./Roads";
import ParkingGarageP5 from "./ParkingGarageP5";
import ParkingZones from "./ParkingZones";
import CameraMarkers from "./CameraMarkers";
import { Polygon } from "./Geometry";
import { ProjectLabels } from "./ZoneLabels";

type Props = {
  overlayRoot: RefObject<HTMLDivElement | null>;
  theme: SceneTheme;
  visible: ZoneId[];
  selected: ZoneId;
  selectedSpace: string | null;
  floor: number | null;
  exploded: boolean;
  labels: boolean;
  outlines: boolean;
  cars: boolean;
  resetKey: number;
  fitKey: number;
  cameraMarkers: CameraMarker[];
  onZoneSelect: (id: ZoneId) => void;
  onSpaceSelect: (space: ParkingSpace) => void;
  onCameraSelect: (camera: CameraMarker) => void;
  onReady: () => void;
  onContextLost: () => void;
};
function Controls({
  resetKey,
  fitKey,
  exploded,
  reduced,
}: {
  resetKey: number;
  fitKey: number;
  exploded: boolean;
  reduced: boolean;
}) {
  const controls = useRef<OrbitControlsImpl>(null),
    lastReset = useRef(-1),
    { gl, camera, size, invalidate } = useThree();
  useEffect(() => {
    if (!(camera instanceof PerspectiveCamera) || !controls.current) return;
    controls.current.target.set(7, exploded ? 14 : 1, 5);
    if (resetKey !== lastReset.current) {
      camera.position.set(133, 157, 173);
      lastReset.current = resetKey;
    }
    const direction = camera.position
      .clone()
      .sub(controls.current.target)
      .normalize();
    const vFov = (camera.fov * Math.PI) / 180,
      hFov =
        2 *
        Math.atan((Math.tan(vFov / 2) * size.width) / Math.max(1, size.height));
    const radius = 116,
      distance = radius / Math.sin(Math.min(vFov, hFov) / 2);
    camera.position.copy(
      controls.current.target
        .clone()
        .add(direction.multiplyScalar(distance * 0.88)),
    );
    camera.updateProjectionMatrix();
    controls.current.update();
    invalidate();
  }, [resetKey, fitKey, size.width, size.height, exploded, camera, invalidate]);
  useEffect(() => {
    const canvas = gl.domElement;
    const focus = () => canvas.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => {
      if (!controls.current) return;
      const target = controls.current.target,
        v = camera.position.clone().sub(target);
      if (e.key === "+" || e.key === "=") v.multiplyScalar(0.85);
      else if (e.key === "-") v.multiplyScalar(1.15);
      else if (e.key === "ArrowLeft" || e.key === "ArrowRight")
        v.applyAxisAngle(
          new Vector3(0, 1, 0),
          e.key === "ArrowLeft" ? 0.12 : -0.12,
        );
      else if (e.key === "ArrowUp" || e.key === "ArrowDown")
        v.applyAxisAngle(
          new Vector3().crossVectors(v, new Vector3(0, 1, 0)).normalize(),
          e.key === "ArrowUp" ? 0.08 : -0.08,
        );
      else return;
      e.preventDefault();
      camera.position.copy(target.clone().add(v));
      controls.current.update();
      invalidate();
    };
    canvas.addEventListener("keydown", key);
    canvas.addEventListener("pointerdown", focus);
    return () => {
      canvas.removeEventListener("keydown", key);
      canvas.removeEventListener("pointerdown", focus);
    };
  }, [gl, camera, invalidate]);
  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enableDamping={!reduced}
      dampingFactor={0.1}
      minDistance={28}
      maxDistance={900}
      minPolarAngle={0.12}
      maxPolarAngle={Math.PI / 2 - 0.04}
      target={[7, 1, 5]}
    />
  );
}
export default function ParkingScene(props: Props) {
  return (
    <Canvas
      frameloop="demand"
      dpr={[1, 1.5]}
      camera={{ position: [133, 157, 173], fov: 42, near: 0.5, far: 2500 }}
      gl={{ antialias: true, powerPreference: "high-performance" }}
      onCreated={({ gl }) => {
        gl.domElement.setAttribute(
          "aria-label",
          "พื้นที่โมเดล 3 มิติ หมุนด้วยการลาก ซูมด้วยล้อเมาส์",
        );
        gl.domElement.setAttribute("tabindex", "0");
        props.onReady();
      }}
      fallback={<p>อุปกรณ์นี้ไม่รองรับ WebGL</p>}
    >
      <ProjectLabels root={props.overlayRoot} />
      <ContextGuard onLost={props.onContextLost} />
      <color attach="background" args={[props.theme.background]} />
      <ambientLight intensity={props.theme.dark ? 1.6 : 2.1} />
      <hemisphereLight
        args={[
          props.theme.dark ? "#cce9dc" : "#ffffff",
          props.theme.ground,
          1.5,
        ]}
      />
      <directionalLight
        position={[35, 90, 50]}
        intensity={props.theme.dark ? 1.6 : 2.5}
      />
      <Polygon points={siteLayout.ground} color={props.theme.ground} />
      <Roads theme={props.theme} />
      <Buildings theme={props.theme} />
      {props.visible.includes("P5") && (
        <ParkingGarageP5
          floor={props.floor}
          exploded={props.exploded}
          theme={props.theme}
          onSelect={() => props.onZoneSelect("P5")}
          labels={props.labels}
        />
      )}
      <ParkingZones
        visible={props.visible}
        selected={props.selected}
        onSelect={props.onZoneSelect}
        onSpaceSelect={props.onSpaceSelect}
        selectedSpace={props.selectedSpace}
        floor={props.floor}
        exploded={props.exploded}
        labels={props.labels}
        outlines={props.outlines}
        cars={props.cars}
        theme={props.theme}
      />
      <CameraMarkers
        cameras={props.cameraMarkers}
        visible={props.visible}
        floor={props.floor}
        exploded={props.exploded}
        onSelect={props.onCameraSelect}
      />
      <Controls
        resetKey={props.resetKey}
        fitKey={props.fitKey}
        exploded={props.exploded}
        reduced={props.theme.reducedMotion}
      />
    </Canvas>
  );
}
function ContextGuard({ onLost }: { onLost: () => void }) {
  const gl = useThree((s) => s.gl);
  const frames = useRef(0);
  useFrame(() => {
    gl.domElement.dataset.renderFrames = String(++frames.current);
    gl.domElement.dataset.drawCalls = String(gl.info.render.calls);
    gl.domElement.dataset.triangles = String(gl.info.render.triangles);
  });
  useEffect(() => {
    const canvas = gl.domElement;
    const lost = (e: Event) => {
      e.preventDefault();
      onLost();
    };
    canvas.addEventListener("webglcontextlost", lost);
    return () => {
      canvas.removeEventListener("webglcontextlost", lost);
      document.body.style.cursor = "";
    };
  }, [gl, onLost]);
  return null;
}
