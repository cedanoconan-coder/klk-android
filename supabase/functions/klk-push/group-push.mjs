// Pure validation helpers shared by the Edge Function and Node regression tests.
const ID=/^[A-Za-z0-9_-]{1,150}$/;
const validUid=uid=>typeof uid==="string"&&uid.length>0&&uid.length<=128&&!uid.includes("/");
export function validGroupPushIds(groupId,messageId){
 return typeof groupId==="string"&&groupId.length<=128&&ID.test(groupId)&&typeof messageId==="string"&&ID.test(messageId);
}
export function groupPushMembers(group,message,senderUid,now){
 const fields=group?.fields, msg=message?.fields;
 if(!fields||!msg||!validUid(senderUid)||fields.closed?.booleanValue===true||Object.hasOwn(fields,"encryptionVersion"))return null;
 const members=(fields.members?.arrayValue?.values??[]).map(value=>value?.stringValue);
 if(members.length<1||members.length>50||!members.every(validUid)||new Set(members).size!==members.length||!members.includes(senderUid))return null;
 const created=Date.parse(msg.createdAt?.timestampValue??"");
 if(msg.uid?.stringValue!==senderUid||typeof msg.text?.stringValue!=="string"||!msg.text.stringValue.trim()||
    !Number.isFinite(created)||created>now+5000||now-created>120000)return null;
 return members.filter(uid=>uid!==senderUid);
}
export function groupPushPreferenceActive(pref,now){
 const value=pref?.fields?.muteUntil?.integerValue;
 if(typeof value!=="string"&&!Number.isInteger(value))return false;
 if(typeof value==="string"&&!/^-?\d+$/.test(value))return false;
 const until=Number(value);
 return Number.isSafeInteger(until)&&until>=0&&until<=now;
}
export function groupPushDevice(doc){
 const values=doc?.fields,platform=values?.platform?.stringValue;
 const token=values?.token?.stringValue;
 return ["android","web"].includes(platform)&&values?.groupPushV1?.booleanValue===true&&
  typeof token==="string"&&token.length>50&&token.length<=4096?{token,platform}:null;
}
export function groupPushEnvelope(groupId,messageId,recipientUid,device,now){
 if(!validGroupPushIds(groupId,messageId)||!validUid(recipientUid)||typeof device?.token!=="string"||!["android","web"].includes(device.platform))throw new Error("Invalid group notification");
 return {token:device.token,data:{type:"group_message_v1",groupId,messageId,recipientUid,expiresAt:String(now+60000)},
  ...(device.platform==="android"?{android:{priority:"HIGH",ttl:"60s"}}:{webpush:{headers:{TTL:"60",Urgency:"high"}}})};
}
