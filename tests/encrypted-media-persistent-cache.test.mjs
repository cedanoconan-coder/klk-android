import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
const code=html.slice(html.indexOf("const klkCipherCache=new Map()"),html.indexOf("const klkAvatarBytes=new Map()"));
function fixture(){
 const stores=new Map(),auth={currentUser:{uid:"a"}};let downloads=0;
 const caches={async open(name){if(!stores.has(name))stores.set(name,new Map());const m=stores.get(name);return {async match(k){return m.get(k)?.clone()},async put(k,v){m.set(k,v.clone())},async delete(k){return m.delete(k)},async keys(){return [...m.keys()]}}},async keys(){return [...stores.keys()]},async delete(k){return stores.delete(k)}};
 const ctx={auth,caches,URL,Response,Blob,AbortSignal,AbortController,setTimeout,clearTimeout,location:{href:"https://example.org/klk/"},klkIsPrivateChat:uid=>uid==="private",klkHistoryWithTimeout:p=>p,klkRecordDataUsage:()=>{},fetch:async()=>{downloads++;return {ok:true,blob:async()=>new Blob([new Uint8Array(20)])}}};
 const open=()=>vm.runInNewContext(code+";({get:klkGetCipherBlob,write:klkWriteCipherDisk,clear:klkClearCipherCache,queue:klkCipherDiskJob,allowed:klkCipherPersistentAllowed})",{...ctx});
 return {open,auth,downloads:()=>downloads};
}
test("ciphertext survives reload and is reused offline with no extra download",async()=>{
 const f=fixture(),path="dm/room/file",a=f.open();
 const t=await a.get(path,"room","signed",{persistent:true});await a.write("a",path,t.blob,()=>true);
 const b=f.open();assert.equal((await b.get(path,"room","",{persistent:true,offlineAuthorized:true})).downloaded,false);assert.equal(f.downloads(),1);
 await assert.rejects(b.get(path,"other","",{persistent:true,offlineAuthorized:true}),/no autorizado/);
 f.auth.currentUser={uid:"b"};await assert.rejects(b.get(path,"room","",{persistent:true,offlineAuthorized:true}),/no guardado/);
});
test("logout removes persisted ciphertext and private and expiring messages are excluded",async()=>{
 const f=fixture(),path="dm/room/file",a=f.open();await a.write("a",path,new Blob([new Uint8Array(20)]),()=>true);
 assert.equal(a.allowed({expiresAt:{}},"peer"),false);assert.equal(a.allowed({},"private"),false);assert.equal(a.allowed({},"peer"),true);
 a.clear();await a.queue(async()=>{});await assert.rejects(f.open().get(path,"room","",{persistent:true,offlineAuthorized:true}),/no guardado/);
});

test("persisted ciphertext still requires authorization while online",async()=>{
 const f=fixture(),path="dm/room/file",a=f.open();await a.write("a",path,new Blob([new Uint8Array(20)]),()=>true);
 const b=f.open();await assert.rejects(b.get(path,"room","",{persistent:true}),/no autorizado/);
 await b.get(path,"room","signed",{persistent:true});assert.equal(f.downloads(),0);
});
