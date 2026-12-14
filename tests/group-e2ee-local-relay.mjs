// Test-only in-memory relay. Never uses production accounts, tokens or endpoints.
export function createLocalGroupRelay(members,groupId){
 const assert=(ok,msg)=>{if(!ok)throw Error(msg);};
const devices=new Map(),oneTime=new Map(),fallback=new Map(),inbox=new Map(),sent=[];
const k=(u,d)=>JSON.stringify([u,d]);
const clones=x=>structuredClone(x);
function transport(uid){
 const own=d=>k(uid,d);
 function authorized(s){assert(s.scopeType==="group"&&s.scopeId===groupId&&members.includes(uid),"Relay simulado: fuera del grupo");}
 return {
  registerDevice:async({deviceId,deviceKeys})=>{devices.set(own(deviceId),clones(deviceKeys));return {};},
  uploadOneTimeKeys:async({deviceId,oneTimeKeys})=>{const map=oneTime.get(own(deviceId))||new Map();for(const [id,data] of Object.entries(oneTimeKeys))map.set(id,clones(data));oneTime.set(own(deviceId),map);return {};},
  uploadFallbackKey:async({deviceId,keyId,keyData})=>{fallback.set(own(deviceId),{key_id:keyId,key_data:clones(keyData)});return {};},
  getKeyCounts:async({deviceId})=>({one_time_key_counts:{signed_curve25519:oneTime.get(own(deviceId))?.size||0},unused_fallback_key_types:fallback.has(own(deviceId))?["signed_curve25519"]:[]}),
  listDeviceKeys:async s=>{authorized(s);const result={};for(const [id,keys] of devices){const [u,d]=JSON.parse(id);if(members.includes(u))(result[u]??={})[d]=clones(keys);}return {member_uids:[...members],device_keys:result};},
  claimOneTimeKey:async s=>{authorized(s);assert(members.includes(s.ownerUid)&&devices.has(own(s.claimingDeviceId)),"Reclamación no autorizada");const id=k(s.ownerUid,s.deviceId),map=oneTime.get(id);const first=map?.entries().next();if(first&&!first.done){const [key_id,key_data]=first.value;map.delete(key_id);return {one_time_key:{key_id,key_data:clones(key_data)}};}return {one_time_key:clones(fallback.get(id)||null)};},
  sendToDevice:async s=>{authorized(s);assert(members.includes(s.recipientUid)&&devices.has(k(s.recipientUid,s.recipientDeviceId))&&devices.has(own(s.senderDeviceId)),"Destino no autorizado");const key=k(s.recipientUid,s.recipientDeviceId),rows=inbox.get(key)||[];const row={id:crypto.randomUUID(),scope_type:s.scopeType,scope_id:s.scopeId,sender_uid:uid,event_type:"m.room.encrypted",encrypted_content:clones(s.encryptedContent)};rows.push(row);inbox.set(key,rows);sent.push({uid,recipient:s.recipientUid,device:s.recipientDeviceId,content:row.encrypted_content});return {};},
  pollInbox:async({deviceId,limit})=>({events:clones((inbox.get(own(deviceId))||[]).slice(0,limit))}),
  acknowledgeInbox:async({deviceId,ids})=>{inbox.set(own(deviceId),(inbox.get(own(deviceId))||[]).filter(row=>!ids.includes(row.id)));return {};}
 };
}

 return {transport,devices,sent};
}
