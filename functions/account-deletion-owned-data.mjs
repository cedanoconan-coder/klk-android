// Administrative stage only. Not exported as a callable or deployed trigger.
// Keep the Auth identity disabled until the full media/retention/relay workflow is complete.
const validUid=uid=>typeof uid==="string"&&/^[A-Za-z0-9_-]{1,128}$/.test(uid);
export async function removeOwnedFirestoreData({auth,db,uid}){
 if(!validUid(uid))throw new Error("Invalid deletion identity");
 const config=db.doc("accountDeletionConfig/current");
 const request=db.doc("accountDeletionRequests/"+uid);
 const stage=await db.runTransaction(async tx=>{
  const [settings,record]=await Promise.all([tx.get(config),tx.get(request)]);
  if(settings.data()?.enabled!==true||settings.data()?.executionEnabled!==true)throw new Error("Administrative execution disabled");
  const data=record.data();
  if(!record.exists||data.uid!==uid||!["pending","processing"].includes(data.status))throw new Error("No authorized deletion request");
  if(data.status==="processing"&&!["owned-data-started","owned-data-removed"].includes(data.stage))throw new Error("Unexpected deletion stage");
  if(data.stage==="owned-data-removed")return "done";
  tx.update(request,{status:"processing",stage:"owned-data-started"});
  return "run";
 });
 if(stage==="done")return {stage:"owned-data-removed",identityDeleted:false};
 // Disable first, then revoke refresh tokens; do not continue on an Auth error.
 await auth.updateUser(uid,{disabled:true});
 await auth.revokeRefreshTokens(uid);
 if(!(await auth.getUser(uid)).disabled)throw new Error("Account not disabled");
 // Drop member/profile access before recursive cleanup. No shared conversation paths.
 await db.doc("users/"+uid).delete();
 await db.doc("publicProfiles/"+uid).delete();
 for(const root of ["users","abuseGuards","qrContacts","userBlocks","klkStories"]){
  await db.recursiveDelete(db.doc(root+"/"+uid));
 }
 await db.doc("contactPrivacy/"+uid).delete();
 await db.runTransaction(async tx=>{
  const record=await tx.get(request);
  const data=record.data();
  if(data?.uid!==uid||data.status!=="processing"||!["owned-data-started","owned-data-removed"].includes(data.stage))throw new Error("Request changed");
  tx.update(request,{stage:"owned-data-removed"});
 });
 return {stage:"owned-data-removed",identityDeleted:false};
}
