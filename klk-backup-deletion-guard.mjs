// Candidate client guard, not a server authorization boundary.
// Check only when a backup operation is about to run, not on idle ticks.
export async function assertBackupAllowed({uid,currentUid,readRequest}){
 if(typeof uid!=="string"||!uid||currentUid()!==uid)throw Error("La sesión cambió.");
 let snapshot;
 try{snapshot=await readRequest(uid);}catch{throw Error("No se pudo verificar el estado de la cuenta. Respaldo pausado.");}
 if(currentUid()!==uid)throw Error("La sesión cambió.");
 if(!snapshot||typeof snapshot.exists!=="boolean"||snapshot.metadata?.fromCache!==false||snapshot.metadata?.hasPendingWrites!==false)throw Error("Estado de cuenta no confirmado. Respaldo pausado.");
 if(snapshot.exists)throw Error("Hay una solicitud de eliminación. No se crearán nuevos respaldos.");
}
export function checkCurrentBackup(uid){
 return assertBackupAllowed({uid,currentUid:()=>globalThis.auth?.currentUser?.uid||"",readRequest:id=>globalThis.db.collection("accountDeletionRequests").doc(id).get({source:"server"})});
}
