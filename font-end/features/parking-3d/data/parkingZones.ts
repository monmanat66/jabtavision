import { parkingCapacity } from '@/lib/parking-capacity';
import type { ParkingZone } from '../types';
export const parkingZones: ParkingZone[] = [
  { id: 'P1', label: 'QUICK PARK', capacity: parkingCapacity.carZones.P1, color: '#dc8518' },
  { id: 'P2', label: '7-11 – ลำแม่ยอ', capacity: parkingCapacity.carZones.P2, color: '#23985d' },
  { id: 'P3', label: 'หลังริมปิง', capacity: parkingCapacity.carZones.P3, color: '#d84b51' },
  { id: 'P4', label: 'ธ.ออมสิน – Digital Photo', capacity: parkingCapacity.carZones.P4, color: '#9252d4' },
  { id: 'P5', label: 'อาคารจอดรถ 6 ชั้น', capacity: parkingCapacity.carZones.P5, color: '#3485de', floorCapacities: parkingCapacity.p5Floors },
];
export const carCapacity = parkingZones.reduce((n, z) => n + z.capacity, 0);
export const motorcycleCapacity = parkingCapacity.motorcycles;
