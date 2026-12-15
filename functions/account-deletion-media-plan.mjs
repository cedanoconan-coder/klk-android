// A dry-run inventory classification only. No network, storage SDK or deletion.
// Unknown or shared paths are never approved for automatic deletion.
const segment=s=>typeof s==="string"&&/^[A-Za-z0-9_-]{1,128}$/.test(s);
const file=s=>typeof s==="string"&&/^[A-Za-z0-9_-]+\.[A-Za-z0-9]{1,12}$/.test(s);
export function classify(uid,bucket,path){
 if(!segment(uid)||typeof path!=="string")return "review";
 const p=path.split("/");
 if(bucket==="firebase-profile"){
  if(p.length!==4||p[0]!=="users"||!segment(p[1])||p[2]!=="profile"||!file(p[3]))return "review";
  return p[1]===uid?"owned-profile":"other-owner";
 }
 if(bucket!=="Chat-media")return "review";
 if(p.length===3&&["avatars","covers","statuses"].includes(p[0])&&segment(p[1])&&file(p[2])){
  return p[1]===uid?"owned-personal-review-references":"other-owner";
 }
 if(p.length===4&&p[0]==="dm"&&segment(p[1])&&segment(p[2])&&file(p[3])){
  return p[2]===uid?"shared-review":"other-owner";
 }
 if(p.length===5&&p[0]==="once"&&segment(p[1])&&segment(p[2])&&segment(p[3])&&file(p[4])){
  return p[2]===uid?"shared-review":"other-owner";
 }
 if(p.length===2&&segment(p[0])&&file(p[1]))return p[0]===uid?"legacy-review":"other-owner";
 return "review";
}

/** Classify a complete server-supplied inventory; no delete operation is exposed. */
export function planMediaInventory(uid, entries) {
 if(!segment(uid)||!Array.isArray(entries))throw new TypeError("Invalid inventory");
 const seen=new Set(), items=[];
 for(const entry of entries){
  if(!entry||typeof entry.bucket!=="string"||typeof entry.path!=="string")throw new TypeError("Invalid inventory entry");
  const key=JSON.stringify([entry.bucket,entry.path]);
  if(seen.has(key))continue;
  seen.add(key);
  items.push({bucket:entry.bucket,path:entry.path,classification:classify(uid,entry.bucket,entry.path)});
 }
 const counts=Object.create(null);
 for(const item of items)counts[item.classification]=(counts[item.classification]||0)+1;
 return {mode:"review-only",items,counts};
}
