// Reject new media/key operations for accounts without an activated profile or
// with an administrative deletion already processing. No cache: decisions are per request.
export async function memberAccess({projectId,uid,token,fetcher=fetch}){
 if(!/^[A-Za-z0-9_-]{1,128}$/.test(uid)||!token||!projectId)return 403;
 const root="https://firestore.googleapis.com/v1/projects/"+encodeURIComponent(projectId)+"/databases/(default)/documents/";
 const read=path=>fetcher(root+path+encodeURIComponent(uid),{headers:{Authorization:"Bearer "+token},signal:AbortSignal.timeout(4000)});
 try{
  const profile=await read("users/");
  if([403,404].includes(profile.status))return 403;
  if(!profile.ok)return profile.status===401?401:503;
  const p=await profile.json();
  if(p.fields?.uid?.stringValue!==uid)return 403;
  const request=await read("accountDeletionRequests/");
  if(request.status===404)return 200;
  if(!request.ok)return request.status===401?401:503;
  const data=(await request.json()).fields;
  if(data?.uid?.stringValue!==uid)return 403;
  return data.status?.stringValue==="pending"?200:403;
 }catch{return 503;}
}
