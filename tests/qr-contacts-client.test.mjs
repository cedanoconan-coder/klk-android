import {readFileSync} from "node:fs";
import {test} from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
const source=readFileSync("qr-contacts.js","utf8").replace(
 'if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);else init();',
 'globalThis.qrTest={qrLink,parseContact,ensureMember,watchApproved,add};'
);
function setup({existing=false,mode="direct",origin="https://localhost"}={}){
 const writes=[],reads=[],notices={};
 const member={get:async()=>({exists:existing})};
 const db={
  collection(name){return {doc(){if(name==="contactPrivacy")return {get:async()=>({exists:true,data:()=>({mode})})};return {collection(){return {doc(){return member}}}}}}},
  async runTransaction(fn){return fn({get:async ref=>{reads.push(ref);return {exists:existing}},set:(ref,value)=>{writes.push(value)}})}
 };
 const context={URL,location:{origin,pathname:"/"},auth:{currentUser:{uid:"owner123"}},db,
  firebase:{firestore:{FieldValue:{serverTimestamp:()=>"server-time"}}},document:{getElementById:()=>notices},console};
 vm.createContext(context);vm.runInContext(source,context);
 return {api:context.qrTest,writes,reads,notices};
}
test("QR usa enlace público desde Android y acepta enlaces web y antiguos",()=>{
 const {api}=setup();
 const link=api.qrLink("other123");
 assert.equal(link,"https://cedanoconan-coder.github.io/klk-android/?contact=other123");
 assert.equal(api.parseContact(link),"other123");
 assert.equal(api.parseContact("https://localhost/?contact=other123"),"other123");
 assert.equal(api.parseContact("other123"),"other123");
 assert.equal(api.parseContact("https://example.com/?contact=other123"),null);
 assert.equal(api.parseContact("https://cedanoconan-coder.github.io/klk-android/?contact=bad!"),null);
});
test("contacto existente no se actualiza",async()=>{
 const {api,writes}=setup({existing:true});
 assert.equal(await api.add("other123"),"added");
 await api.ensureMember("owner123","other123");
 assert.equal(writes.length,0);
});
test("contacto directo nuevo se crea una sola vez mediante transacción",async()=>{
 const {api,writes,reads}=setup();
 assert.equal(await api.add("other123"),"added");
 assert.equal(reads.length,1);
 assert.equal(writes.length,1);
 assert.equal(writes[0].uid,"other123");
 assert.equal(writes[0].addedAt,"server-time");
});

test("chat resolves authorized profiles outside the QR list and clears denied ones",async()=>{
 const html=readFileSync("index.html","utf8");
 const start=html.indexOf("function klkChatProfile("),end=html.indexOf("let conversationListenersOwnerUid",start);
 assert.ok(start>=0&&end>start);
 const entry={},cached={uid:"peer",name:"Contacto",photoUrl:null};
 const peopleCache=new Map(),conversationSubscriptions=new Map([["chat",entry]]),conversationCache=new Map([["chat",cached]]);
 let receive,deny,renders=0,finishPhoto,callRefreshes=0;const grants=new Map();
 const db={collection(name){assert.equal(name,"publicProfiles");return{doc(uid){assert.equal(uid,"peer");return{onSnapshot(options,success,error){assert.equal(options.includeMetadataChanges,true);receive=success;deny=error;return()=>{};}};}};}};
 let directoryRenders=0;
 const context={renderPeople(){directoryRenders++;},window:{klkRefreshCallContacts(){callRefreshes++;}},localStorage:{getItem:k=>grants.get(k)||null,setItem:(k,v)=>grants.set(k,v),removeItem:k=>grants.delete(k)},klkReadCachedAvatarForDisplay:async()=>"",klkForgetOfflineAvatar(){},peopleCache,conversationSubscriptions,conversationCache,db,auth:{currentUser:{uid:"owner"}},activeConversationId:null,activeConversationPeerUid:null,console,scheduleConversationRender(){renders++;},resolveContactPhoto(){return new Promise(resolve=>{finishPhoto=resolve;});}};
 vm.createContext(context);vm.runInContext(html.slice(start,end),context);
 context.klkWatchChatProfile("chat","peer",entry,"owner");
 receive({metadata:{fromCache:true},exists:true,data:()=>({displayName:"Cached private"})});
 assert.equal(cached.name,"Contacto");
 receive({metadata:{fromCache:false},exists:true,data:()=>({displayName:"Nombre autorizado",directoryVisible:true,photoPath:"avatars/peer/photo"})});
 assert.equal(cached.name,"Nombre autorizado");assert.equal(peopleCache.size,0);
 assert.equal(grants.size,1);
 assert.equal(callRefreshes,1);
 entry.profile=undefined;
 receive({metadata:{fromCache:true},exists:true,data:()=>({displayName:"Nombre autorizado",directoryVisible:true,photoPath:"avatars/peer/photo"})});
 assert.equal(cached.name,"Nombre autorizado");
 peopleCache.set("peer",{displayName:"Nombre antiguo"});
 deny({code:"permission-denied"});
 assert.equal(grants.size,0);
 assert.equal(directoryRenders,1);
 assert.equal(peopleCache.get("peer").photoPath,undefined);
 assert.equal(callRefreshes,3);
 context.refreshConversationProfilesFromPeople();
 assert.equal(cached.name,"Contacto");assert.equal(cached.photoUrl,null);
 finishPhoto("blob:obsolete");await Promise.resolve();await Promise.resolve();
 assert.equal(cached.photoUrl,null);
 assert.ok(renders>=2);
 context.auth.currentUser.uid="other";
 receive({metadata:{fromCache:false},exists:true,data:()=>({displayName:"No pertenece a otra cuenta"})});
 assert.equal(cached.name,"Contacto");
 assert.equal(callRefreshes,3);
});

test("contact directory offers add contact independently of search, reuses QR and returns through Android back",()=>{
 const html=readFileSync("index.html","utf8"),nav=readFileSync("android-back-navigation.js","utf8");
 const directory=html.slice(html.indexOf('<div id="usersOverlay"'),html.indexOf('<div id="usersOverlayPeopleMount"'));
 assert.match(directory,/id="usersOverlayAddContact"/);
 assert.match(directory,/Agregar contacto/);
 assert.match(directory,/Escanea un QR o pega un enlace/);
 assert.match(source,/\$\("usersOverlayAddContact"\)\?\.addEventListener\("click",\(\)=>\{void open\(\{addFirst:true\}\)/);
 assert.match(source,/if\(addFirst\)\$\("qrContactNotice"\)\.after\(addSection\)/);
 assert.match(source,/if\(requestsFirst\)\$\("qrContactNotice"\)\.after\(pendingSection\)/);
 assert.ok(nav.indexOf('if(visible("qrContactOverlay"))')<nav.indexOf('if(document.getElementById("usersOverlay")'));
 assert.match(nav,/getElementById\("qrContactClose"\)\?\.click/);
});

test("directory provides distinct scan, invite and incoming/outgoing pending actions",()=>{
 const html=readFileSync("index.html","utf8"),nav=readFileSync("android-back-navigation.js","utf8");
 for(const id of ["usersOverlayScan","usersOverlayInvite","usersOverlayRequests"])assert.match(html,new RegExp('id="'+id+'"'));
 assert.match(source,/\$\("usersOverlayScan"\)\?\.addEventListener/);
 assert.match(source,/\$\("usersOverlayRequests"\)\?\.addEventListener/);
 assert.match(source,/id="qrContactOutgoing"/);
 assert.match(source,/where\("from","==",uid\)/);
 assert.match(html,/returnToContacts="true"/);
 assert.match(nav,/dataset\.returnToContacts==="true"/);
 assert.match(source,/if\(epoch!==scanEpoch\|\|current\(\)\?\.uid!==uid/);
});

test("shared contact uses the same approval path, never creates membership until authorized",async()=>{
 const calls=[],notices=[],member={get:async()=>({exists:false})};
 const request={get:async()=>({exists:false})};
 const db={collection(name){return{doc(){if(name==="contactPrivacy")return{get:async()=>({exists:true,data:()=>({mode:"approval"})})};if(name==="qrContactRequests")return request;return{collection(){return{doc(){return name==="qrContacts"?member:{}}}}}}}},batch(){return{set(ref,data){calls.push({ref,data})},async commit(){}}},runTransaction(){throw Error("membership must not be created before approval")}};
 const context={URL,auth:{currentUser:{uid:"owner123"}},db,firebase:{firestore:{FieldValue:{serverTimestamp:()=>"server-time"}}},document:{getElementById:()=>({})},console};
 vm.createContext(context);vm.runInContext(source,context);
 assert.equal(await context.qrTest.add("other123",m=>notices.push(m),()=>true),"pending");
 assert.equal(calls[0].data.status,"pending");assert.match(notices[0],/aprobación/);
});
test("shared contact abandons an invalid room scope before creating membership",async()=>{
 const {api,writes}=setup();
 let checks=0;
 assert.notEqual(await api.add("other123",()=>{},()=>++checks<2),"added");
 assert.equal(writes.length,0);
});
test("shared contact card exposes both actions and opens chat only after authorized result",()=>{
 const html=readFileSync("index.html","utf8");
 const card=html.slice(html.indexOf('const actions=document.createElement("div");actions.className="klkSharedContactActions"'),html.indexOf('actions.append(message,add);body.append(actions,status);'));
 assert.match(card,/Enviar mensaje/);assert.match(card,/Agregar contacto/);
 assert.match(card,/isUserBlockedEitherWay\(targetUid\)/);
 assert.match(card,/result!=="added"\|\|!write/);
 assert.match(card,/publicProfiles/);assert.match(card,/source:"server"/);
 assert.match(card,/activeConversationId===conversationId/);
 assert.match(card,/openPrivateConversation\(targetUid,verifiedName\)/);
});
