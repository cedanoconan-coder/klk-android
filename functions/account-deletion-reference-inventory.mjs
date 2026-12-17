// Read-only candidate: inventory known top-level references using exact UID.
// Never deletes or returns document contents, and never claims complete coverage.
export const REFERENCE_QUERIES=Object.freeze([
 ["qrContactRequests","from","=="],["qrContactRequests","to","=="],
 ["invitations","createdBy","=="],["invitations","redeemedBy","=="],
 ["users","invitedBy","=="],["statuses","uid","=="],
 ["restrictedStatuses","uid","=="],["restrictedStatuses","audienceUids","array-contains"],
 ["calls","callerUid","=="],["calls","calleeUid","=="],
 ["groupCalls","hostUid","=="],["groupCalls","memberUids","array-contains"],
 ["conversations","members","array-contains"],["klkGroups","members","array-contains"],
 ["klkGroups","admin","=="]
].map(Object.freeze));
const LIMIT=500;
export async function inventoryKnownReferences({db,uid}={}){
 if(typeof uid!=="string"||!/^[A-Za-z0-9_-]{1,128}$/.test(uid))throw Error("Invalid UID");
 const results=[];
 // Sequential, capped reads. No unfiltered collection scans or message contents.
 for(const [collection,field,op] of REFERENCE_QUERIES){
  const snapshot=await db.collection(collection).where(field,op,uid).select().limit(LIMIT+1).get();
  if(!Number.isInteger(snapshot?.size)||snapshot.size<0||snapshot.size>LIMIT+1)throw Error("Inventory unavailable");
  results.push({collection,field,op,count:Math.min(snapshot.size,LIMIT),truncated:snapshot.size>LIMIT});
 }
 return {mode:"review-only",results,complete:false,identityDeleted:false};
}
