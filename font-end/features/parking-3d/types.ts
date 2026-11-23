export type ZoneId = "P1" | "P2" | "P3" | "P4" | "P5";
export type Vec3 = [number, number, number];
export type ParkingZone = {
  id: ZoneId;
  label: string;
  capacity: number;
  color: string;
  polygon?: [number, number][];
  floorCapacities?: Record<number, number>;
};
export type CameraMarker = {
  id: string;
  name: string;
  zoneId: ZoneId;
  floor?: number;
  position: Vec3;
  rotation?: Vec3;
  fovDegrees?: number;
  status?: "online" | "offline" | "unknown";
  streamId?: string;
};
export type ParkingSpace = {
  id: string;
  zoneId: ZoneId;
  floor?: number;
  position: Vec3;
  rotation: number;
};
export type ParkingViewerProps = {
  cameraMarkers?: CameraMarker[];
  onCameraSelect?: (camera: CameraMarker) => void;
  onZoneSelect?: (zone: ParkingZone) => void;
  onParkingSpaceSelect?: (space: ParkingSpace) => void;
};
