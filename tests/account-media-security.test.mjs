import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { authorizeAccountMedia, accountMediaPrefixes } from "../supabase/functions/media/account-media-policy.mjs";

const fixtureSecret="1".repeat(64); // synthetic only
const now=1800000000;
const admin="fixture-admin", owner="fixture-owner";
const fixture={action:"delete-own-account-media",uid:owner,authTime:now-30,adminUid:admin,providedSecret:fixtureSecret,configuredSecret:fixtureSecret,nowSeconds:now};

test("Only configured server requests can clean media, even with valid recent user identity", () => {
  for(const override of [{providedSecret:null},{providedSecret:"2".repeat(64)},{providedSecret:"1".repeat(63)}])
    assert.equal(authorizeAccountMedia({...fixture,...override}).status,403);
  for(const override of [{configuredSecret:undefined},{configuredSecret:"short"}])
    assert.equal(authorizeAccountMedia({...fixture,...override}).status,503);
});
test("Recent verified Firebase identity is mandatory",()=>{
  for(const authTime of [null,NaN,now-301,now+61,now-0.5,0])
    assert.equal(authorizeAccountMedia({...fixture,authTime}).status,403);
  assert.equal(authorizeAccountMedia(fixture).status,200);
});
test("Admin account cannot be deleted via either path; non-admin cannot target another account",()=>{
  assert.equal(authorizeAccountMedia({...fixture,uid:admin}).status,403);
  assert.equal(authorizeAccountMedia({...fixture,action:"delete-account-media-admin",targetUid:"other"}).status,403);
  assert.equal(authorizeAccountMedia({...fixture,action:"delete-account-media-admin",uid:admin,targetUid:admin}).status,403);
  const ok=authorizeAccountMedia({...fixture,action:"delete-account-media-admin",uid:admin,targetUid:"other"});
  assert.equal(ok.status,200);assert.equal(ok.targetUid,"other");
});
test("Exact owned prefixes never delete system paths or another user's files",()=>{
  assert.deepEqual(accountMediaPrefixes(owner),["avatars/"+owner+"/","covers/"+owner+"/","statuses/"+owner+"/",owner+"/"]);
  for(const uid of ["dm","once","avatars","covers","statuses"]){
    const prefixes=accountMediaPrefixes(uid);
    assert.equal(prefixes.length,3);
    assert.ok(!prefixes.includes(uid+"/"));
    assert.ok(!prefixes.some(prefix=>prefix.startsWith("dm/")||prefix.startsWith("once/")));
  }
  for(const uid of ["../dm","abc/def","",null])
    assert.throws(()=>accountMediaPrefixes(uid),/INVALID_ACCOUNT_UID/);
});
test("Self-service ignores a supplied target account",()=>{
  assert.equal(authorizeAccountMedia({...fixture,targetUid:"unrelated"}).targetUid,owner);
});

const backend=readFileSync(new URL("../functions/index.js",import.meta.url),"utf8");
const liveAdmin="BMJ63X7P9oSvv9NuxtNogZ20FIH2"; // existing public identifier, not a credential
function backendFixture({secret=fixtureSecret,revoked=false,stale=false,mediaOk=true,identity=owner}={}){
  const calls=[];
  class HttpsError extends Error { constructor(code,message){super(message);this.code=code;} }
  const auth={
    async verifyIdToken(token,checkRevoked){calls.push(["verify",token,checkRevoked]);if(revoked)throw Error("revoked");return {uid:identity,auth_time:Math.floor(Date.now()/1000)-(stale?301:10)};},
    async deleteUser(uid){calls.push(["delete-user",uid]);},
    async updateUser(uid,data){calls.push(["update-user",uid,data]);},
    async revokeRefreshTokens(uid){calls.push(["revoke",uid]);},
  };
  const db={collection(name){return {doc(uid){return name+"/"+uid;},async add(data){calls.push(["audit",name,data.outcome]);}};},async recursiveDelete(path){calls.push(["delete-doc",path]);}};
  const modules={
    "firebase-functions/v2/firestore":{onDocumentCreated:(_name,fn)=>fn},
    "firebase-admin/app":{initializeApp(){}},
    "firebase-admin/firestore":{getFirestore:()=>db,FieldValue:{serverTimestamp:()=>0}},
    "firebase-admin/messaging":{getMessaging:()=>({})},
    "firebase-admin/storage":{getStorage:()=>({bucket:()=>({async getFiles(){return [[]];}})})},
    "firebase-functions/v2/https":{onCall:(options,fn)=>{fn.options=options;return fn;},HttpsError},
    "firebase-admin/auth":{getAuth:()=>auth},
    "firebase-functions/params":{defineSecret:()=>({value:()=>secret})}
  };
  const sandbox={exports:{},require:(name)=>{assert.ok(modules[name],name);return modules[name];},console:{error(){},info(){}},AbortSignal,fetch:async(_url,options)=>{
    calls.push(["media",options.headers["X-KLK-Account-Media-Secret"],JSON.parse(options.body)]);
    return {ok:mediaOk,status:mediaOk?200:403,json:async()=>mediaOk?{success:true,removed:2}:{success:false}};
  }};
  vm.runInNewContext(backend,sandbox,{filename:"functions/index.js"});
  const request=(data,uid=identity)=>({auth:{uid,token:{}},rawRequest:{headers:{authorization:"Bearer synthetic-token"}},data});
  return {functions:sandbox.exports,calls,request};
}
test("revoked and stale tokens cannot access destructive operations",async()=>{
  for(const flags of [{revoked:true},{stale:true}]){
    const f=backendFixture(flags);
    await assert.rejects(()=>f.functions.deleteOwnKlkAccount(f.request({confirmation:"ELIMINAR"})));
    assert.deepEqual(f.calls,[["verify","synthetic-token",true]]);
  }
});
test("server secret absent or media call failure: Firebase data remains intact",async()=>{
  for(const flags of [{secret:""},{mediaOk:false}]){
    const f=backendFixture(flags);
    await assert.rejects(()=>f.functions.deleteOwnKlkAccount(f.request({confirmation:"ELIMINAR"})),{code:"failed-precondition"});
    assert.ok(!f.calls.some(c=>["delete-doc","delete-user"].includes(c[0])));
    if(flags.secret==="")assert.ok(!f.calls.some(c=>c[0]==="media"));
  }
});
test("successful synthetic self-deletion uses service header and cleans only owned roots after media",async()=>{
  const f=backendFixture();const result=await f.functions.deleteOwnKlkAccount(f.request({confirmation:"ELIMINAR"}));
  assert.equal(result.success,true);
  const media=f.calls.find(c=>c[0]==="media");
  assert.equal(media[1],fixtureSecret);assert.deepEqual(media[2],{action:"delete-own-account-media"});
  assert.ok(f.calls.findIndex(c=>c[0]==="media")<f.calls.findIndex(c=>c[0]==="delete-doc"));
  const roots=f.calls.filter(c=>c[0]==="delete-doc").map(c=>c[1]);
  assert.deepEqual(roots,["users","publicProfiles","userBlocks","contactPrivacy","qrContacts","activity","klkStories"].map(root=>root+"/"+owner));
  assert.ok(f.calls.some(c=>c[0]==="delete-user"&&c[1]===owner));
});
test("primary admin safe and invalid target rejected before any media call",async()=>{
  const f=backendFixture({identity:liveAdmin});
  await assert.rejects(()=>f.functions.deleteOwnKlkAccount(f.request({confirmation:"ELIMINAR"})),{code:"failed-precondition"});
  for(const targetUid of [liveAdmin,"../dm","bad/target"]){
    await assert.rejects(()=>f.functions.manageKlkAccount(f.request({action:"delete",targetUid})));
  }
  assert.ok(!f.calls.some(c=>c[0]==="media"||c[0]==="delete-user"));
});
