// The server timestamp, never the device clock, is the backup boundary.
export function backupTimestampMs(data){
 const value=data?.createdAt;const ms=Math.floor(typeof value?.toMillis==="function"?value.toMillis():NaN);
 return Number.isSafeInteger(ms)&&ms>=0?ms:null;
}
const validId=id=>typeof id==="string"&&id.length>0&&id.length<=512;
export function checkpointMap(value){
 if(!Array.isArray(value)||value.length>250)return null;
 const map=new Map();
 for(const c of value){
  if(!validId(c?.cid)||map.has(c.cid)||!Number.isSafeInteger(c.ms)||c.ms<0||!Array.isArray(c.ids)||c.ids.length<1||c.ids.length>500||c.ids.some(id=>!validId(id))||new Set(c.ids).size!==c.ids.length)return null;
  map.set(c.cid,{cid:c.cid,ms:c.ms,ids:[...c.ids]});
 }
 return map;
}
export function alreadyBackedUp(checkpoint,id,ms){
 return !!checkpoint&&ms===checkpoint.ms&&checkpoint.ids.includes(id);
}
// A later confirmed event with the same rounded millisecond is still included.
// If any input cannot be verified or processed, leave the prior boundary intact.
export function checkpointForScan(cid,docs,prior,complete){
 if(!complete)return {ready:false,checkpoint:prior||null};
 let ms=prior?.ms??-1,ids=new Set(prior?.ids||[]);
 for(const doc of docs){
  if(!validId(doc.id)||doc.metadata?.fromCache||doc.metadata?.hasPendingWrites)return {ready:false,checkpoint:prior||null};
  const at=backupTimestampMs(doc.data());
  if(at===null)return {ready:false,checkpoint:prior||null};
  if(at>ms){ms=at;ids=new Set([doc.id]);}
  else if(at===ms)ids.add(doc.id);
 }
 if(ids.size>500)return {ready:false,checkpoint:prior||null};
 return {ready:true,checkpoint:ms<0?null:{cid,ms,ids:[...ids]}};
}
