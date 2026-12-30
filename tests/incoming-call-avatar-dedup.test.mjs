import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const server=readFileSync(new URL("../supabase/functions/klk-push/index.ts",import.meta.url),"utf8");
const service=readFileSync(new URL("../android-plugin/com/klk/familia/KlkIncomingCallService.java",import.meta.url),"utf8");
const plugin=readFileSync(new URL("../android-plugin/com/klk/familia/KlkIncomingCallPlugin.java",import.meta.url),"utf8");
const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
const routing=server.slice(server.indexOf("      const devices = new Map"),server.indexOf("      const profile=cancel?"));
const route=new Function("tokenResult","cancel","stringField",routing.replace("new Map<string, {token:string; native:boolean; androidWeb:boolean}>()","new Map()")+"\nreturn tokens;");
const token=(c)=>c.repeat(64);
const doc=(c,platform,userAgent="")=>({token:token(c),platform,userAgent});
const field=(d,k)=>d?.[k]||"";
test("native first, one entry per token, web classified by Android UA",()=>{
 const tokens=route({documents:[doc("b","web","Android"),doc("c","web","Windows"),doc("a","android"),doc("a","web","Android"),doc("d","web","iPhone")]},false,field);
 assert.deepEqual(tokens.map(x=>[x.token[0],x.native,x.androidWeb]),[["a",true,false],["b",false,true],["c",false,false],["d",false,false]]);
});
test("cancellation preserves native targets",()=>{
 assert.deepEqual(route({documents:[doc("b","web","Android"),doc("a","android")]},true,field).map(x=>x.token),[token("a")]);
});
test("native success gates Android web fallback, never desktop or iOS",()=>{
 assert.match(server,/if\(!cancel&&device\.androidWeb&&nativeAccepted\)continue/);
 assert.match(server,/if\(response\.ok\)\{sent\+\+;if\(device\.native\)nativeAccepted=true;\}/);
});
test("avatar path restricted to caller, cached only with matching account",()=>{
 assert.match(server,/path\.startsWith\("avatars\/"\+callerUid\+"\/"\)/);
 assert.match(service,/getNoBackupFilesDir\(\)/);
 assert.match(service,/setLargeIcon\(avatar\(this,uid,d\.get\("callerPhotoPath"\),name\)\)/);
 assert.match(service,/AVATAR_TTL/);
 assert.match(service,/owner\.equals\(c\.getSharedPreferences/);
 assert.match(plugin,/clearAvatars\(c\)/);
 assert.match(html,/void klkCacheNativeCallAvatar\(uid,path,blob\)/);
});


test("background chat messages have a separate high priority channel and account-bound private alert",()=>{
 assert.match(server,/android: \{ priority: "HIGH", ttl: "86400s" \}/);
 assert.match(server,/type: "chat_message_v1".*recipientUid/);
 assert.match(server,/stringField\(doc,"userAgent"\)==="KLK-native-message-v1"/);
 assert.match(service,/new NotificationChannel\(MESSAGE_CHANNEL,"Mensajes de KLK",NotificationManager.IMPORTANCE_HIGH\)/);
 assert.match(service,/setPublicVersion\(publicNotice.build\(\)\)/);
 assert.match(service,/!keyguard.isKeyguardLocked\(\)/);
 assert.match(service,/n.notify\(MESSAGE_PREFIX\+room\+":"\+id/);
 assert.match(html,/nativeMessageAlerts\?"KLK-native-message-v1"/);
});
test("authorized disk avatar also populates native call thumbnail",()=>{
 assert.match(html,/if\(disk\)\{void klkCacheNativeCallAvatar\(uid,path,disk.blob\)/);
});

const calls=readFileSync(new URL("../calls.js",import.meta.url),"utf8");
test("call directory does not subscribe to all public profiles; only fetches a participant",()=>{
 assert.doesNotMatch(calls,/collection\("publicProfiles"\)\.where\(/);
 assert.match(calls,/collection\("publicProfiles"\)\.doc\(uid\)\.get\(\{source:"server"\}\)/);
 assert.match(calls,/if\(prior\?\.pending\)return prior\.pending/);
 assert.match(calls,/if\(!fresh&&prior&&prior\.until>Date\.now\(\)\)return prior\.profile/);
 assert.match(calls,/if\(!callConversationPeople\.has\(uid\)\)\{/);
 assert.match(calls,/await readCallProfile\(uid,\{fresh:true\}\)/);
 assert.match(calls,/callProfileEpoch===epoch/);
 assert.match(calls,/listenIncoming\(user\.uid\)/);
 assert.match(html,/window\.klkGetCallKnownProfile=\(owner,uid\)=>/);
});

test("login only writes changed profile fields, not a new timestamp on every launch",()=>{
 const source=html.match(/function klkProfileFieldsChanged\(existing,desired\)\{[^\n]+\}/)?.[0];
 assert.ok(source);
 const changed=new Function(source+";return klkProfileFieldsChanged;")();
 const base={uid:"u",displayName:"Nombre",directoryVisible:true,updatedAt:100};
 assert.equal(changed(base,{uid:"u",displayName:"Nombre",directoryVisible:true}),false);
 assert.equal(changed(base,{directoryVisible:false}),true);
 assert.equal(changed(base,{displayName:"Nuevo"}),true);
 assert.equal(changed({}, {uid:"u"}),true);
 assert.match(html,/if\(!publicSnap\.exists\|\|klkProfileFieldsChanged\(publicSnap\.data\(\),publicFields\)\)tx\.set/);
 assert.match(html,/Promise\.all\(\[tx\.get\(profileRef\),tx\.get\(publicRef\)\]\)/);
});

const photoLoader=calls.slice(calls.indexOf(" async function paintCallPhoto("),calls.indexOf(" let klkPeerUid=null;"));
function callPhotoFixture(resolve,loads){
 const requests=[];
 const document={createElement:()=>({style:{},set src(url){
  this.url=url;
  requests.push(url);
  queueMicrotask(()=>loads.has(url)?this.onload():this.onerror());
 }})};
 const node={photo:null,replaceChildren(image){this.photo=image.url;}};
 const paint=new Function("window","document","navigator",photoLoader+"return paintCallPhoto;")(
  {klkResolveProfilePhoto:resolve},document,{onLine:true});
 return {node,requests,paint};
}

test("broken call thumbnail refreshes its signed URL before displaying",async()=>{
 const resolutions=[];
 const fixture=callPhotoFixture(async(path,force)=>{
  resolutions.push([path,!!force]);
  return force?"blob:fresh":"https://expired.example/photo";
 },new Set(["blob:fresh"]));
 const photoPath="avatars/peer/photo.jpg";
 await fixture.paint(fixture.node,{photoPath},"peer",()=>true);
 assert.deepEqual(resolutions,[[photoPath,false],[photoPath,true]]);
 assert.equal(fixture.node.photo,"blob:fresh");
});

test("call thumbnails respect denied profile storage and ignore obsolete rows",async()=>{
 const denied=callPhotoFixture(async()=>{throw Object.assign(Error(),{status:403});},new Set(["https://old.example/photo"]));
 await denied.paint(denied.node,{photoPath:"avatars/peer/photo.jpg",photoURL:"https://old.example/photo"},"peer",()=>true);
 assert.deepEqual(denied.requests,[]);
 const obsolete=callPhotoFixture(async()=>{throw Error("Unexpected photo lookup");},new Set(["blob:cached"]));
 let current=true;
 const loading=obsolete.paint(obsolete.node,{avatarUrl:"blob:cached"},"peer",()=>current);
 current=false;
 await loading;
 assert.equal(obsolete.node.photo,null);
});

test("history batches renders, loads attached avatars and reuses unchanged rows", async () => {
 const children=[];
 const makeNode=()=>({
  children:[],classList:{add(){}},setAttribute(){},
  append(...nodes){this.children.push(...nodes);}
 });
 const list={children,replaceChildren(fragment){children.splice(0,children.length,...fragment.children);}};
 const document={createElement:makeNode,createDocumentFragment:makeNode};
 const callHome={dataset:{klkTab:"calls"}};
 const frames=[],photos=[];
 const profile={displayName:"Ana"};
 const people=new Map([["ana",profile]]);
 const history=new Map([
  ["recent",{id:"recent",data:{callerUid:"me",calleeUid:"ana",createdAt:200}}],
  ["older",{id:"older",data:{callerUid:"me",calleeUid:"bob",createdAt:100}}]
 ]);
 const source=calls.slice(calls.indexOf(" function formatCallTime("),calls.indexOf(" let callHistoryOwner=null;"));
 const schedule=new Function("document","window","callHome","requestAnimationFrame","$","callPeople","paintCallPhoto",source+`
  const currentUid="me",callProfileEpoch=0;
  const isCallContactAccepted=uid=>callPeople.has(uid);
  return scheduleCallHistoryRender;
 `)(document,{auth:{currentUser:{uid:"me"}},klkCallHistory:history},callHome,
  callback=>frames.push(callback),()=>list,people,(avatar,_,uid)=>{
   assert.ok(children.some(row=>row.children.includes(avatar)));
   photos.push(uid);
  });
 schedule();
 schedule();
 assert.equal(frames.length,1);
 frames.shift()();
 await Promise.resolve();
 assert.deepEqual(photos,["ana","bob"]);
 const [recent,older]=children;
 people.set("bob",{displayName:"Bob"});
 schedule();
 frames.shift()();
 await Promise.resolve();
 assert.equal(children[0],recent);
 assert.notEqual(children[1],older);
 assert.deepEqual(photos,["ana","bob","bob"]);
 callHome.dataset.klkTab="chats";
 schedule();
 assert.equal(frames.length,0);
});
