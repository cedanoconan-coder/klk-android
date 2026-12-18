
import test from "node:test";
import assert from "node:assert/strict";
import {seal,unseal,eligible,b64,un64} from "../klk-chat-archive.mjs";
const phrase="frase exclusiva muy larga",uid="a",cid="a__b";
test("round trip, wrong password/account, tampering",async()=>{
 const p={format:"klk-chat-content-v1",uid,chatName:"B",messages:[{type:"text",text:"secreto",mine:true,at:1},{type:"attachment",name:"f",data:"AQID",mine:false,at:2}]};
 const raw=await seal(p,phrase);assert(!raw.includes("secreto"));assert.deepEqual(await unseal(raw,phrase,uid),p);
 await assert.rejects(unseal(raw,"otra frase muy larga",uid));await assert.rejects(unseal(raw,phrase,"b"));
 const t=JSON.parse(raw),bytes=un64(t.ciphertext,10000);bytes[0]^=1;t.ciphertext=b64(bytes);await assert.rejects(unseal(JSON.stringify(t),phrase,uid));
});
test("excludes temporary, deleted, once, legacy, cross-room",()=>{
 const d={type:"encrypted",encryptionVersion:1,uid:"b",deviceId:"x",encryptedContent:{content:{}}};assert(eligible(d,uid,cid));
 for(const x of [{expiresAt:null},{expiresAt:123},{deletedFor:[uid]},{viewOnceOpenedAt:1},{attachmentStoragePath:"once/x"},{attachmentStoragePath:"dm/other/x"},{type:"text"}])assert(!eligible({...d,...x},uid,cid));
 assert(eligible({...d,attachmentStoragePath:"dm/"+cid+"/file"},uid,cid));
});
test("base64 chunk boundaries",()=>{const x=crypto.getRandomValues(new Uint8Array(49153));assert.deepEqual(un64(b64(x),x.length),x);});


import {readFileSync} from "node:fs";

test("private archive closes even if backgrounded during asynchronous opening",async()=>{
 const nodes=new Map(),listeners=new Map();
 const element=()=>({value:"",hidden:true,children:[],files:[],replaceChildren(...children){this.children=children;},append(...children){this.children.push(...children);},addEventListener(){}});
 const get=id=>{if(!nodes.has(id))nodes.set(id,element());return nodes.get(id);};
 const document={hidden:false,getElementById:get,createElement:element,addEventListener:(name,handler)=>listeners.set(name,handler)};
 let onAuth;
 const window={auth:{currentUser:{uid},onAuthStateChanged(fn){onAuth=fn;}}};
 let release,readStarted;
 const started=new Promise(resolve=>{readStarted=resolve;});
 const data={chatName:"Private",messages:[]};
 const pending=new Promise(resolve=>{release=resolve;});
 const source=readFileSync(new URL("../klk-chat-archive.js",import.meta.url),"utf8");
 const original='const mod=()=>import("./klk-chat-archive.mjs");';
 assert(source.includes(original));
 const injected=source.replace(original,"const mod=()=>Promise.resolve(archiveModule);");
 new Function("document","window","getComputedStyle","MutationObserver","Option","archiveModule",injected)(
  document,window,()=>({display:"none"}),class{observe(){}},class{}, {MAX_FILE:1000,unseal:async()=>data});
 const file=get("klkArchiveFile"),secret=get("klkRecoverySecret"),view=get("klkArchiveView");
 file.files=[{size:10,text:()=>{readStarted();return pending;}}];secret.value=phrase;
 const opening=get("klkArchiveOpen").onclick();
 await started;
 document.hidden=true;listeners.get("visibilitychange")();
 document.hidden=false;listeners.get("visibilitychange")();
 release("encrypted");
 await opening;
 assert.equal(view.hidden,true);assert.equal(view.children.length,0);assert.equal(secret.value,"");
 file.files=[{size:10,text:async()=>JSON.stringify({format:"klk-chat-content-v1"})}];secret.value=phrase;
 await get("klkArchiveOpen").onclick();
 assert.equal(view.hidden,false);
 document.hidden=true;listeners.get("visibilitychange")();
 assert.equal(view.hidden,true);assert.equal(view.children.length,0);
 document.hidden=false;secret.value=phrase;get("klkRecoveryConfirm").value=phrase;onAuth();
 assert.equal(secret.value,"");assert.equal(get("klkRecoveryConfirm").value,"");
});
