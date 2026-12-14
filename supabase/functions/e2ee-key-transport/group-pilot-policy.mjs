// Closed-by-default group pilot policy; no credentials or data access.
export const PILOT_PREFIX="KLK-PILOT-";
export const PILOT_LIKE="KLK-PILOT-%";
const uid=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,120}$/.test(x);
const group=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
export const isPilotDevice=x=>typeof x==="string"&&x.startsWith(PILOT_PREFIX);
const validPilotDevice=x=>typeof x==="string"&&/^KLK-PILOT-[A-Z0-9]{12,64}$/.test(x);
const same=(a,b)=>a.length===b.length&&[...a].sort().every((v,i)=>v===[...b].sort()[i]);
export function createPilotPolicy(enabled,config){
 const groups=new Map();
 if(enabled==="true"){
  try{
   const raw=JSON.parse(config||"{}");
   if(!raw||typeof raw!=="object"||Array.isArray(raw)||Object.keys(raw).length>20)throw Error();
   for(const [id,users] of Object.entries(raw)){
    if(!group(id)||!Array.isArray(users)||users.length<2||users.length>5||!users.every(uid)||new Set(users).size!==users.length)throw Error();
    groups.set(id,[...users]);
   }
  }catch{groups.clear();}
 }
 const allowedUser=user=>[...groups.values()].some(users=>users.includes(user));
 const allowedGroup=(id,user)=>groups.get(id)?.includes(user)===true;
 const scopeAllowed=(id,user,members,version)=>allowedGroup(id,user)&&version==="1"&&Array.isArray(members)&&same(members,groups.get(id));
 const requestAllowed=(body,user)=>{
  if(!body||typeof body!=="object")return false;
  const {action,scopeType,scopeId}=body;
  // Revocation must remain possible after a pilot closes or a user loses eligibility.
  // The handler authenticates the caller and scopes the mutation to their own UID.
  if(action==="revoke-device"&&isPilotDevice(body.deviceId))return validPilotDevice(body.deviceId)&&uid(user);
  const ids=action==="claim-one-time-key"?[body.deviceId,body.claimingDeviceId]:action==="send-to-device"?[body.senderDeviceId,body.recipientDeviceId]:action==="list-device-keys"?[]:[body.deviceId];
  if(["claim-one-time-key","send-to-device","list-device-keys"].includes(action)){
   if(scopeType==="group")return allowedGroup(scopeId,user)&&ids.every(validPilotDevice);
   if(scopeType==="dm")return ids.every(id=>!isPilotDevice(id));
   return false;
  }
  return ids.every(id=>!isPilotDevice(id)||(validPilotDevice(id)&&allowedUser(user)));
 };
 return Object.freeze({allowedUser,allowedGroup,scopeAllowed,requestAllowed});
}
