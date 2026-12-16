import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
const js=readFileSync(new URL("../calls.js",import.meta.url),"utf8");
const start=js.indexOf("function watchCallContacts(uid)");
const end=js.indexOf("function formatCallTime",start);
test("directory listener is reused for same account and rejects old callbacks",()=>{
 assert.ok(start>=0&&end>start);
 const listeners=[],counts=[];
 const ctx={callPeopleUnsub:null,callConversationUnsub:null,callDirectoryOwner:null,callDirectoryEpoch:0,currentUid:"a",callDirectoryPeople:new Map(),callConversationPeople:new Map(),updateCallPeople(){},console,$:()=>({}),window:{auth:{currentUser:{uid:"a"}},klkCountCallQuotaActivity:(...v)=>counts.push(v),db:{collection:()=>({where:()=>({onSnapshot:(receive,fail)=>{const entry={receive,fail,stopped:false};listeners.push(entry);return()=>{entry.stopped=true;};}})})}}};
 vm.createContext(ctx);vm.runInContext(js.slice(start,end),ctx);
 ctx.watchCallContacts("a");ctx.watchCallContacts("a");
 assert.equal(listeners.length,1);
 const snapshot={metadata:{fromCache:false},docs:[{id:"peer",data:()=>({displayName:"Peer"})}],docChanges:()=>[{}]};
 listeners[0].receive(snapshot);
 assert.equal(ctx.callDirectoryPeople.size,1);
 ctx.currentUid="b";ctx.window.auth.currentUser={uid:"b"};ctx.watchCallContacts("b");
 assert.equal(listeners.length,2);assert.equal(listeners[0].stopped,true);
 assert.equal(ctx.callDirectoryPeople.size,0);
 listeners[0].receive(snapshot);assert.equal(ctx.callDirectoryPeople.size,0);
 listeners[1].receive(snapshot);assert.equal(ctx.callDirectoryPeople.size,1);
 assert.equal(counts.filter(x=>x[0]==="callDirectorySubscriptions").length,2);
 assert.equal(counts.filter(x=>x[0]==="callDirectoryChanges").length,2);
});

test("hidden calls tab clears old DOM without resolving avatars",()=>{
 const start=js.indexOf("function renderCallContacts(){");
 const end=js.indexOf("let callHistoryOwner=",start);
 assert.ok(start>=0&&end>start);
 let cleared=0;
 const list={replaceChildren(){cleared++;}};
 const ctx={window:{auth:{currentUser:{uid:"a"}}},$:(id)=>id==="callContacts"?list:id==="homeView"?{dataset:{klkTab:"chats"}}:null};
 vm.createContext(ctx);
 vm.runInContext(js.slice(start,end),ctx);
 ctx.renderCallContacts();
 assert.equal(cleared,1);
});
