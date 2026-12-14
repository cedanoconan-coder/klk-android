// Administrative read-only review helper. Not a callable or a production job.
// No contents, document IDs or identities are returned. This is a partial inventory,
// never a certificate of deletion or authorization to remove shared data.
const checks = [
 ["conversations","members","array-contains"],
 ["klkGroups","members","array-contains"],
 ["klkGroups","admin","=="],
 ["qrContactRequests","from","=="],
 ["qrContactRequests","to","=="],
 ["statuses","uid","=="],
 ["restrictedStatuses","uid","=="],
 ["restrictedStatuses","audienceUids","array-contains"],
 ["calls","callerUid","=="],
 ["calls","calleeUid","=="],
 ["groupCalls","memberUids","array-contains"],
 ["groupCalls","hostUid","=="],
 ["invitations","createdBy","=="],
 ["invitations","redeemedBy","=="],
];
export async function inventoryDeletionReferences({db,auth,uid,limit=100}){
 if(typeof uid!=="string"||!/^[A-Za-z0-9_-]{1,120}$/.test(uid)||!Number.isInteger(limit)||limit<1||limit>500)throw Error("Invalid inventory request");
 async function assertAuthorized(){
  const [config,request]=await Promise.all([db.doc("accountDeletionConfig/current").get(),db.doc("accountDeletionRequests/"+uid).get()]);
  const c=config.data(),r=request.data();
  if(c?.enabled!==true||c.executionEnabled!==true||r?.uid!==uid||r.status!=="processing"||r.stage!=="owned-data-removed")throw Error("Review not authorized");
  if((await auth.getUser(uid)).disabled!==true)throw Error("Account still active");
 }
 await assertAuthorized();
 const results=[];
 for(const [collection,field,op] of checks){
  // Projection excludes document contents. Bounded per-query; any limit hit
  // requires another reviewed inventory, never an assumption of completeness.
  const snap=await db.collection(collection).where(field,op,uid).select().limit(limit+1).get();
  if(!Number.isInteger(snap.size)||snap.size<0||snap.size>limit+1)throw Error("Incomplete reference inventory");
  results.push({category:collection+"."+field,count:Math.min(snap.size,limit),truncated:snap.size>limit});
 }
 const ticket=await db.doc("supportTickets/"+uid).get();
 results.push({category:"supportTickets",count:ticket.exists?1:0,truncated:false});
 // Reject the report if authorization or account status changed during the scan.
 // This is not an atomic snapshot or permission to delete shared data.
 await assertAuthorized();
 return {mode:"review-only",results,requiresFurtherReview:true,identityDeletionAuthorized:false,
  outstanding:["nested messages and shared media","reverse contacts and blocks","invitation registrations","reports and support retention","status reactions and views","call signals and activity","relay history and backups","legacy schemas and concurrent writes"]};
}
