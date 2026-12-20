import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {MessageChannel} from "node:worker_threads";
import {readFileSync} from "node:fs";

const source=readFileSync("sw.js","utf8");
const end=source.indexOf("const CACHE_NAME");
assert.ok(end>0);
const scope="https://cedanoconan-coder.github.io/klk-android/";
const now=1800000000000;
class TestDate extends Date {static now(){return now;}}
function harness(owner="member",clients=[]){
 let currentOwner=owner,background;
 const listeners={},shown=[],opened=[],focused=[],posted=[];
 const self={
  registration:{scope,showNotification:async(title,options)=>shown.push({title,options})},
  addEventListener:(name,handler)=>{listeners[name]=handler;},
  clients:{matchAll:async()=>clients,openWindow:async url=>opened.push(url)}
 };
 const caches={open:async()=>({match:async key=>{
  assert.equal(key.href,scope+"klk-local-muted-rooms");
  return currentOwner?{json:async()=>({owner:currentOwner,rooms:[]})}:undefined;
 }})};
 const context=vm.createContext({self,URL,URLSearchParams,Date:TestDate,caches,importScripts:()=>{},firebase:{initializeApp:()=>{},messaging:()=>({onBackgroundMessage:fn=>{background=fn;}})}});
 vm.runInContext(source.slice(0,end),context);
 return {shown,opened,posted,focused,setOwner:uid=>{currentOwner=uid;},
  receive:data=>background({data}),
  async click(info){
   let pending;listeners.notificationclick({action:"open",notification:{close(){},data:info},waitUntil:p=>{pending=p;}});
   await pending;
  },
  async capability(uid){
   let pending,result;listeners.message({data:{type:"klk_group_push_capability_v1",owner:uid},ports:[{postMessage:value=>{result=value;}}],waitUntil:p=>{pending=p;}});
   await pending;return result?.supported;
  }
 };
}
const push={type:"group_message_v1",groupId:"group_1",messageId:"message-1",recipientUid:"member",expiresAt:String(now+60000),title:"Secret group",body:"Secret text"};
const info={type:"klk_group_notice_v1",groupId:"group_1",recipientUid:"member"};
test("web group notices are generic and only delivered to correct cached account before expiry",async()=>{
 const h=harness();
 await h.receive({...push,recipientUid:"other"});
 await h.receive({...push,expiresAt:String(now-1)});
 await h.receive({...push,expiresAt:String(now+70000)});
 await h.receive({...push,groupId:"../private"});
 await h.receive({...push,messageId:"invalid/path"});
 assert.equal(h.shown.length,0);
 await h.receive(push);
 assert.equal(h.shown.length,1);
 const n=h.shown[0];assert.equal(n.title,"KLK Familia");assert.equal(n.options.body,"Mensaje nuevo de grupo");
 assert.equal(n.options.data.groupId,"group_1");
 assert.equal(n.options.data.recipientUid,"member");
 assert.ok(!JSON.stringify(n).includes("Secret"));
 h.setOwner(null);await h.receive(push);assert.equal(h.shown.length,1);
});
test("capability is advertised only when worker and account binding are available",async()=>{
 const h=harness();
 assert.equal(await h.capability("member"),true);
 assert.equal(await h.capability("other"),false);
 h.setOwner(null);assert.equal(await h.capability("member"),false);
});
test("group notification cold click stays in Github Pages scope and checks account",async()=>{
 const h=harness();
 await h.click({...info,recipientUid:"other"});
 await h.click({...info,groupId:"../wrong"});
 assert.equal(h.opened.length,0);
 await h.click(info);
 const url=new URL(h.opened[0]);assert.equal(url.origin,new URL(scope).origin);assert.equal(url.pathname,"/klk-android/");
 const fragment=new URLSearchParams(url.hash.slice(1));
 assert.equal(fragment.get("klkGroupNotice"),"group_1");assert.equal(fragment.get("klkGroupRecipient"),"member");
});
test("group notification warm click focuses a KLK tab and posts a guarded navigation request",async()=>{
 const posted=[],focused=[];
 const h=harness("member",[{url:"https://example.org/",focus:async()=>{throw Error("wrong tab");}},
  {url:scope,postMessage:data=>posted.push(data),focus:async()=>focused.push(true)}]);
 await h.click(info);
 assert.equal(posted.length,1);assert.equal(posted[0].type,"klk_group_open_v1");
 assert.equal(posted[0].groupId,"group_1");assert.equal(posted[0].recipientUid,"member");
 assert.equal(focused.length,1);assert.equal(h.opened.length,0);
});

test("page advertises Web group capability only after matching active-worker handshake",async()=>{
 const html=readFileSync("index.html","utf8");
 const start=html.indexOf("async function klkWebGroupPushCapability");
 const end=html.indexOf("async function registerKlkWebPush",start);
 assert.ok(start>=0&&end>start);
 const auth={currentUser:{uid:"member"}};
 let synced=true;
 const context=vm.createContext({auth,MessageChannel,setTimeout,clearTimeout,klkSyncMutedRooms:async()=>synced});
 vm.runInContext(html.slice(start,end),context);
 const reg=(supported,changeAccount=false)=>({active:{postMessage(data,ports){
  assert.equal(data.type,"klk_group_push_capability_v1");
  assert.equal(data.owner,"member");
  if(changeAccount)auth.currentUser={uid:"other"};
  ports[0].postMessage({type:"klk_group_push_capability_v1",supported});
  ports[0].close();
 }}});
 assert.equal(await context.klkWebGroupPushCapability(reg(true),"member"),true);
 assert.equal(await context.klkWebGroupPushCapability(reg(false),"member"),false);
 synced=false;assert.equal(await context.klkWebGroupPushCapability(reg(true),"member"),false);
 synced=true;assert.equal(await context.klkWebGroupPushCapability(reg(true,true),"member"),false);
 assert.equal(await context.klkWebGroupPushCapability(reg(true),"member"),false);
});
