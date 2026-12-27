import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createE2EEOperationQueue} from "../e2ee-operation-queue.mjs";
import * as expiry from "../encrypted-media-expiry.mjs";

const read=name=>readFileSync(new URL("../"+name,import.meta.url),"utf8");
const source=read("e2ee-crypto-engine.js");
const html=read("index.html");
const turn=()=>new Promise(resolve=>setImmediate(resolve));
const gate=()=>{let release;const promise=new Promise(resolve=>{release=resolve});return {promise,release};};
const scope={scopeType:"dm",scopeId:"a__b"},memberUids=["a","b"];
const target="@klk_62:klk.local";
class Handle {
 constructor(value){this.value=value;}
 toString(){return this.value;}
 free(){}
}
// Exercise the production queue and relay paths with an isolated fake machine.
async function open(transport,machine={}){
 const sdk={
  createE2EEOperationQueue,localStorage:{getItem:()=>"dev"},initAsync:async()=>{},
  UserId:Handle,RoomId:Handle,DeviceId:Handle,DeviceLists:Handle,EncryptionSettings:Handle,
  CollectStrategy:{allDevices:()=>({})},EncryptionAlgorithm:{},RequestType:{KeysQuery:1,KeysClaim:2,ToDevice:3},
  OlmMachine:{initialize:async()=>({
   deviceId:new Handle("dev"),close(){},outgoingRequests:()=>[],updateTrackedUsers(){},
   queryKeysForUsers:()=>({type:1,body:JSON.stringify({device_keys:{[target]:[]}})}),
   getMissingSessions:()=>null,markRequestAsSent(){},shareRoomKey:()=>[],
   getUserDevices:()=>({devices:()=>[{isDeleted:()=>false,free(){}}],free(){}}),
   invalidateGroupSession(){},...machine
  })}
 };
 const create=new Function(...Object.keys(sdk),source.slice(source.indexOf("const STORE_PREFIX")).replace("export async function","async function")+";return createKlkE2EECryptoEngine;")(...Object.values(sdk));
 return create({firebaseUid:"a",storePassphrase:"test-fixture-only",deviceId:"dev",
  keyTransport:{registerDevice(){},listDeviceKeys:async()=>({member_uids:memberUids}),...transport}});
}
test("a blocked network poll does not occupy the machine, and close drops a late page",async()=>{
 const slow=gate();let polls=0,closed=false;
 const engine=await open({pollInbox:()=>{polls++;return slow.promise;},getKeyCounts:()=>({})},{close(){closed=true;}});
 const poll=engine.processToDeviceInbox({scope});
 const second=engine.processToDeviceInbox({scope});
 const outcomes=Promise.allSettled([poll,second]);
 await turn();assert.equal(polls,1);
 const close=engine.close();await turn();assert.equal(closed,true);
 slow.release({events:[]});await close;
 assert.deepEqual((await outcomes).map(r=>r.status),["rejected","rejected"]);
 assert.equal(polls,1);
});
test("one authorized directory per preparation and bounded parallel device requests",async()=>{
 const calls=[],marked=[];let reads=0,live=0,peak=0;
 const devices=Array.from({length:6},(_,i)=>"d"+i);
 const map=value=>({[target]:Object.fromEntries(devices.map(id=>[id,value]))});
 async function relay(id){calls.push(id);peak=Math.max(++live,peak);await turn();live--;}
 const engine=await open({
  listDeviceKeys(){reads++;return {member_uids:memberUids,device_keys:{b:{d0:{ok:true}}}};},
  async claimOneTimeKey({deviceId}){await relay(deviceId);return {one_time_key:{key_id:"k",key_data:deviceId}};},
  sendToDevice:({recipientDeviceId})=>relay(recipientDeviceId)
 },{
  outgoingRequests:()=>[{type:1,body:JSON.stringify({device_keys:map([])})}],
  getMissingSessions:()=>({type:2,body:JSON.stringify({one_time_keys:map("signed_curve25519")})}),
  shareRoomKey:()=>[{type:3,event_type:"m.room.encrypted",body:JSON.stringify({messages:map({})})}],
  markRequestAsSent(id,type,body){assert.equal(live,0);marked.push([type,JSON.parse(body)]);}
 });
 await engine.prepareRoom({scope,memberUids});
 assert.equal(reads,1);assert.equal(peak,4);assert.deepEqual(calls,[...devices,...devices]);
 assert.deepEqual(marked.map(x=>x[0]),[1,1,2,3]);assert.ok(marked[1][1].device_keys[target].d0.ok);
 assert.equal(marked[2][1].one_time_keys[target].d5.k,"d5");
 await engine.prepareRoom({scope,memberUids});assert.equal(reads,1);
 await engine.prepareRoom({scope,memberUids,forceRefresh:true});assert.equal(reads,2);
});
test("a failed relay waits for its peers, never marks the share sent and invalidates it",async()=>{
 let finished=false,invalidated=false;
 const engine=await open({async sendToDevice({recipientDeviceId}){
  if(recipientDeviceId==="bad")throw Error("offline");
  await turn();finished=true;
 }},{
  shareRoomKey:()=>[{type:3,event_type:"m.room.encrypted",body:JSON.stringify({messages:{[target]:{bad:{},good:{}}}})}],
  markRequestAsSent(id,type){assert.notEqual(type,3);},
  invalidateGroupSession(){assert.ok(finished);invalidated=true;}
 });
 await assert.rejects(engine.prepareRoom({scope,memberUids}),/offline/);
 assert.ok(invalidated);
});
test("typing prepares once without content and cannot share on a blocked or switched chat",async()=>{
 let blocked=true,prepared=0;
 const ctx={auth:{currentUser:{uid:"a"}},activeConversationId:"a__b",navigator:{onLine:true},window:{klkShareProfileReady:"a"},
  klkRoomVisible:()=>true,klkDurableAllowed:()=>true,klkDurablePeer:()=>"b",klkHistoryWithTimeout:x=>x,
  db:{collection:()=>({doc:()=>({get:()=>({exists:true,data:()=>({members:memberUids})})})})},
  blockedUsersRef:()=>({doc:()=>({get:()=>({exists:blocked})})}),$:()=>({value:"secret text"}),
  klkPrepareDmE2EE:()=>({security:{members:memberUids},engine:{prepareRoom(args){prepared++;assert.deepEqual(args,{scope,memberUids,rotate:false});}}})};
 const warm=()=>new Function(...Object.keys(ctx),html.slice(html.indexOf("let klkTextWarmup="),html.indexOf("async function klkDurableQueue"))+";return {run:klkWarmTextRoom,leave(){activeConversationId=null}};")(...Object.values(ctx));
 await warm().run();assert.equal(prepared,0);blocked=false;
 const switched=warm(),p=switched.run();switched.leave();await p;assert.equal(prepared,0);
 const session=warm();await Promise.all([session.run(),session.run()]);assert.equal(prepared,1);
});
test("first check and local timing wait for the real write and never include the draft",async()=>{
 const ack=gate(),events=[],user={uid:"a"};let now=0;
 const ref={set(){events.push("set");return ack.promise;}};
 const ctx={auth:{currentUser:user,onAuthStateChanged(){}},klkDurableAllowed:()=>true,klkDurablePeer:()=>"b",
  performance:{now:()=>now},Date:{now:()=>1010},klkHistoryWithTimeout:x=>x,expiryModule:expiry,
  db:{collection:()=>({doc:()=>({get:()=>({exists:true,data:()=>({members:memberUids})}),collection:()=>({doc:()=>ref})})})},
  blockedUsersRef:()=>({doc:()=>({get:()=>({exists:false})})}),disappearingSettingsRef:()=>({get:()=>({exists:false})}),
  klkPrepareDmE2EE:async(cid,{serverMembership})=>{await serverMembership;now=20;return {security:{members:memberUids},engine:{userId:"@klk_61:klk.local",deviceId:"dev",encryptRoomContent(){now=35;return {};}}};},
  firebase:{firestore:{FieldValue:{serverTimestamp:()=>0}}},klkConfirmPendingMedia:()=>events.push("tick"),sendKlkPushForMessage:()=>events.push("push")};
 const code=html.slice(html.indexOf("let klkLastTextTiming="),html.indexOf("function klkScheduleDurableSends")).replace('import("./encrypted-media-expiry.mjs")','expiryModule');
 const api=new Function(...Object.keys(ctx),code+";return {publish:klkPublishDurableDraft,report:klkTextTimingReport};")(...Object.values(ctx));
 const run=api.publish({uid:"a",cid:"a__b",mid:"id",at:1000,meta:{kind:"text",hours:0,payload:{text:"secret"}}},()=>true,{stage(){events.push("stage");}});
 await turn();assert.deepEqual(events,["stage","set"]);assert.doesNotMatch(api.report(user),/ms/);
 now=155;ack.release();assert.equal(await run,"confirmed");assert.deepEqual(events,["stage","set","tick","push"]);
 assert.match(api.report(user),/165 ms.*\n.*10 ms.*20 ms.*15 ms.*120 ms/);assert.doesNotMatch(api.report(user),/secret/);
 assert.doesNotMatch(api.report({uid:"b"}),/ms/);
});
