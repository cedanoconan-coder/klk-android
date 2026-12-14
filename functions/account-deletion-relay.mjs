// Administrative relay revocation stage. Not exposed to clients or deployed.
// Keep historical keys and outbound envelopes for retention review; do not touch another UID.
export async function revokeDeletionRelay({db,auth,relay,uid,now=Date.now()}){
 if(typeof uid!=="string"||!/^[A-Za-z0-9_-]{1,120}$/.test(uid)||!Number.isFinite(now))throw Error("Invalid identity");
 const [config,request,review]=await Promise.all([
  db.doc("accountDeletionConfig/current").get(),
  db.doc("accountDeletionRequests/"+uid).get(),
  db.doc("accountDeletionRelayReviews/"+uid).get()
 ]);
 const c=config.data(),r=request.data(),v=review.data();
 if(c?.enabled!==true||c.executionEnabled!==true)throw Error("Execution disabled");
 if(r?.uid!==uid||r.status!=="processing"||r.stage!=="owned-data-removed")throw Error("Invalid deletion stage");
 if(v?.uid!==uid||v.approved!==true||v.accessFenceVerified!==true)throw Error("Relay review required");
 if(!(await auth.getUser(uid)).disabled)throw Error("Account still active");
 const {error}=await relay.from("e2ee_devices").update({revoked_at:new Date(now).toISOString()}).eq("user_id",uid).is("revoked_at",null);
 if(error)throw Error("Device revocation failed");
 const remaining=await relay.from("e2ee_devices").select("device_id",{count:"exact",head:true}).eq("user_id",uid).is("revoked_at",null);
 if(remaining.error||remaining.count!==0)throw Error("Revocation not verified");
 return {stage:"relay-devices-revoked",identityDeleted:false};
}
