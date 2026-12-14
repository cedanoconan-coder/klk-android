import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {performance} from "node:perf_hooks";
import {initializeTestEnvironment,assertFails} from "@firebase/rules-unit-testing";
import {doc,collection,query,orderBy,limit,getDocs,getDoc,setDoc,writeBatch,serverTimestamp,Timestamp} from "firebase/firestore";

// Never use production credentials or a remote emulator.
const host=process.env.FIRESTORE_EMULATOR_HOST||"";
assert.match(host,/^(localhost|127\.0\.0\.1|\[::1\]):\d+$/,"Se exige un emulador local.");
const percentile=(values,p)=>[...values].sort((a,b)=>a-b)[Math.max(0,Math.ceil(values.length*p)-1)];
const summarize=values=>({n:values.length,p50_ms:Math.round(percentile(values,.5)),p95_ms:Math.round(percentile(values,.95)),max_ms:Math.round(Math.max(...values))});
async function boundedMap(items,concurrency,operation){
 let i=0;
 await Promise.all(Array.from({length:Math.min(items.length,concurrency)},async()=>{while(i<items.length){const item=items[i++];await operation(item);}}));
}
test("beta controlada: 20 cuentas sintéticas, 100 envíos y aislamiento bajo concurrencia", {timeout:120000},async()=>{
 const env=await initializeTestEnvironment({projectId:"demo-klk",firestore:{rules:readFileSync("firestore.rules","utf8")}});
 const writes=[],reads=[],denials=[];
 const uids=Array.from({length:20},(_,i)=>"load_"+String(i).padStart(2,"0"));
 const pairs=Array.from({length:10},(_,i)=>uids.slice(i*2,i*2+2));
 const dbs=new Map();
 const measure=async(bucket,fn)=>{const start=performance.now();const result=await fn();bucket.push(performance.now()-start);return result;};
 try{
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async ctx=>{
   const db=ctx.firestore(),batch=writeBatch(db);
   for(const uid of [...uids,"load_outsider"])batch.set(doc(db,"users",uid),{uid,displayName:"Synthetic"});
   for(const members of pairs)batch.set(doc(db,"conversations",members.join("__")),{members,createdAt:Timestamp.now()});
   batch.set(doc(db,"securityConfig","dmE2EE"),{enforced:true});
   await batch.commit();
  });
  for(const uid of [...uids,"load_outsider"])dbs.set(uid,env.authenticatedContext(uid).firestore());
  const started=performance.now();
  // Ten independent conversations; bounded parallelism and no sleeps.
  await boundedMap(pairs,5,async members=>{
   const cid=members.join("__");
   for(let i=0;i<10;i++){
    const uid=members[i%2],db=dbs.get(uid),mid="m"+String(i).padStart(2,"0");
    await measure(writes,()=>setDoc(doc(db,"conversations",cid,"messages",mid),{
     uid,type:"encrypted",deviceId:"SYNTHETIC",encryptionVersion:1,
     encryptedContent:{protocol:"klk-e2ee-v1",room_id:"!room:klk.local",event_type:"m.room.encrypted",content:{algorithm:"m.megolm.v1.aes-sha2",ciphertext:"fixture-"+mid,sender_key:"fixture-key"}},
     createdAt:serverTimestamp()
    }));
   }
   for(const uid of members){
    const snap=await measure(reads,()=>getDocs(query(collection(dbs.get(uid),"conversations",cid,"messages"),orderBy("createdAt","desc"),limit(20))));
    assert.equal(snap.size,10);assert.equal(new Set(snap.docs.map(d=>d.id)).size,10);
    for(const d of snap.docs){assert.equal(d.data().type,"encrypted");assert.ok(members.includes(d.data().uid));}
   }
   const outsider=dbs.get("load_outsider"),sender=dbs.get(members[0]);
   await measure(denials,()=>assertFails(getDoc(doc(outsider,"conversations",cid,"messages","m00"))));
   await measure(denials,()=>assertFails(setDoc(doc(sender,"conversations",cid,"messages","plain"),{uid:members[0],type:"text",text:"no",createdAt:serverTimestamp()})));
  });
  assert.equal(writes.length,100);assert.equal(reads.length,20);assert.equal(denials.length,20);
  console.log("KLK_EMULATOR_BETA_METRICS "+JSON.stringify({accounts:20,conversations:10,concurrency:5,elapsed_ms:Math.round(performance.now()-started),writes:summarize(writes),reads:summarize(reads),expected_denials:summarize(denials),scope:"local_emulator_only",ciphertext:"synthetic"}));
 }finally{await env.cleanup();}
});
