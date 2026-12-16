"use strict";
// Read-only audit. Run from functions/ with Firebase ADC authorized for klk-familia.
// No file content, user IDs or paths are printed; no deletions, writes or scheduling.
const { initializeApp, applicationDefault } = require("firebase-admin/app");
const { getFirestore, FieldPath } = require("firebase-admin/firestore");
const PAGE = 250, MAX = 10000, GRACE = 48 * 60 * 60 * 1000;
const PROJECT = "klk-familia", BUCKET = "Chat-media";
const PATH = /^statuses\/[A-Za-z0-9_-]{1,128}\/[A-Za-z0-9-]{16,64}\.[a-z0-9]{1,8}$/i;
async function scan(db, name) {
  const rows = [];
  let cursor;
  while (true) {
    let q = db.collection(name).select("uid","storagePath","musicStoragePath","expiresAt").orderBy(FieldPath.documentId()).limit(PAGE);
    if (cursor) q = q.startAfter(cursor);
    const page = await q.get();
    for (const d of page.docs) rows.push(d.data());
    if (rows.length > MAX) throw Error("Audit limit exceeded; no partial report");
    if (page.size < PAGE) return rows;
    cursor = page.docs[page.docs.length - 1];
  }
}
function classify(rows, now) {
  const expired = new Set(), protect = new Set();
  for (const r of rows) {
    for (const p of [r.storagePath,r.musicStoragePath]) {
      if (typeof p !== "string" || !PATH.test(p)) continue;
      const expiry = r.expiresAt?.toMillis?.();
      if (typeof r.uid !== "string" || p.split("/")[1] !== r.uid || !Number.isFinite(expiry) || expiry > now - GRACE) protect.add(p);
      else expired.add(p);
    }
  }
  return [...expired].filter(p => !protect.has(p));
}
async function main() {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (url !== "https://nrnqzzhhvjramxkahkqs.supabase.co" || !key) throw Error("Expected KLK project URL and server credential");
  initializeApp({credential:applicationDefault(),projectId:PROJECT});
  const db = getFirestore(), now = Date.now();
  const [normal, restricted] = await Promise.all([scan(db,"statuses"),scan(db,"restrictedStatuses")]);
  const paths = classify([...normal,...restricted],now), wanted = new Set(paths);
  const owners = new Set(paths.map(p=>p.split("/").slice(0,2).join("/")));
  let found=0, bytes=0, unknownSizes=0;
  for (const prefix of owners) {
    for(let offset=0;;offset+=PAGE) {
      if(offset>=MAX) throw Error("Storage audit limit exceeded");
      const resp = await fetch(url+"/storage/v1/object/list/"+BUCKET,{method:"POST",headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify({prefix,limit:PAGE,offset,sortBy:{column:"name",order:"asc"}}),signal:AbortSignal.timeout(15000)});
      if(!resp.ok) throw Error("Storage list failed: "+resp.status);
      const files=await resp.json();
      if(!Array.isArray(files)) throw Error("Invalid storage result");
      for(const file of files) {
        const path=prefix+"/"+file.name;
        if(!wanted.has(path)||!file.id)continue;
        wanted.delete(path);
        const created=Date.parse(file.created_at);
        if(!Number.isFinite(created)||created>now-GRACE)continue;
        found++;
        const size=Number(file.metadata?.size);
        if(file.metadata?.size==null||!Number.isSafeInteger(size)||size<0)unknownSizes++;
        else bytes+=size;
      }
      if(files.length<PAGE)break;
    }
  }
  console.log(JSON.stringify({mode:"read-only",normalDocs:normal.length,restrictedDocs:restricted.length,expiredReferencedPaths:paths.length,confirmedOldObjects:found,knownBytes:bytes,unknownSizes,deleted:0}));
}
if(require.main===module)main().catch(e=>{console.error("Audit aborted:",e.message);process.exitCode=1;});
module.exports={classify};
