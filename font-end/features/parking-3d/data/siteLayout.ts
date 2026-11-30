// Approximate local scene units, not metres, GPS or surveyed parking positions.
import type { CameraMarker, ParkingSpace, Vec3, ZoneId } from '../types';
import { parkingZones } from './parkingZones';
export const siteLayout = {
  ground: [[-77,-51],[78,-51],[78,29],[69,47],[30,52],[-30,47],[-77,4]] as [number,number][],
  road: [[-90,-7],[-67,21],[-35,48],[8,61],[53,64],[83,52],[91,27],[91,-55]] as [number,number][],
  buildings: [
    { id:'main', position:[-8,5,5] as Vec3, size:[48,10,37] as Vec3, roof:'sawtooth' },
    { id:'back-west', position:[-5,3.5,-42] as Vec3, size:[39,7,13] as Vec3 },
    { id:'back-east', position:[44,3.5,-42] as Vec3, size:[57,7,13] as Vec3 },
    { id:'front', position:[18,2.7,30] as Vec3, size:[91,5.4,8] as Vec3 },
    { id:'east', position:[64,3,3] as Vec3, size:[10,6,38] as Vec3 },
    { id:'left-shops', position:[-48,2.7,5] as Vec3, size:[21,5.4,10] as Vec3 },
  ],
  garage: { position:[-53,0,-30] as Vec3, width:37, depth:25, floorHeight:3.6 },
  polygons: {
    P1:[[23,-15],[56,-15],[56,16],[23,16]],
    P2:[[-28,-32],[74,-32],[74,-19],[-28,-19]],
    P3:[[-73,-12],[-30,-12],[-30,25],[-40,31],[-73,3]],
    P4:[[-31,36],[61,36],[73,24],[73,-13],[79,-13],[79,28],[67,45],[26,50],[-35,43]],
    P5:[[-72,-43],[-34,-43],[-34,-17],[-72,-17]],
  } as Record<ZoneId,[number,number][]>,
  labelPositions: { P1:[40,1,0], P2:[25,1,-25], P3:[-52,1,19], P4:[28,1,45], P5:[-53,26,-30] } as Record<ZoneId,Vec3>,
};
export const cameraMarkers: CameraMarker[] = []; // Supply surveyed, authorized camera positions here or through viewer props.
export function floorY(floor:number, exploded=false) { return (floor-1)*(exploded?8:siteLayout.garage.floorHeight)+0.7; }

export const parkingSpaces: ParkingSpace[] = [];
function row(zoneId: ZoneId, count:number, start:Vec3, dx:number, dz:number, rotation=0, floor?:number) {
  for(let i=0;i<count;i++) parkingSpaces.push({id:`${zoneId}${floor ? `-F${floor}`:''}-${parkingSpaces.filter(s=>s.zoneId===zoneId && s.floor===floor).length+1}`,zoneId,floor,position:[start[0]+dx*i,start[1],start[2]+dz*i],rotation});
}
// Conceptual bays sized to fit the approximate zones; capacity is authoritative, positions are not.
row('P1',17,[26,0.35,-11],1.7,0); row('P1',17,[26,0.35,12],1.7,0,Math.PI);row('P1',17,[26,0.35,0],1.7,0);
row('P2',27,[-24,0.35,-29],3.5,0);row('P2',27,[-24,0.35,-22],3.5,0,Math.PI);
row('P3',20,[-69,0.35,-9],1.8,0);row('P3',16,[-60,0.35,-4],1.8,0);row('P3',14,[-54,0.35,12],1.6,0);row('P3',12,[-46,0.35,23],1.1,0);
row('P4',70,[-28,0.35,39],1.25,0);row('P4',20,[76,0.35,-10],0,1.8,Math.PI/2);row('P4',14,[61,0.35,40],0.95,-0.7,Math.PI/4);
for(const [floor,count] of Object.entries(parkingZones[4].floorCapacities!)) {
  const f=Number(floor);
  for(let i=0;i<count;i++) row('P5',1,[-69+(i%15)*2.2,floorY(f),-40+Math.floor(i/15)*3.5],0,0,i%30<15?0:Math.PI,f);
}
export const treePositions: Vec3[] = [
 ...Array.from({length:36},(_,i)=>[-73+i*4.2,0,-49] as Vec3),
 ...Array.from({length:21},(_,i)=>[-65+i*6.3,0,44+Math.sin(i/7)*6] as Vec3),
 ...Array.from({length:17},(_,i)=>[83,0,-47+i*4.8] as Vec3),
 ...Array.from({length:7},(_,i)=>[-27,0,-10+i*5] as Vec3),
];
