import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
import {File,Blob} from "node:buffer";
const window={};
const document={addEventListener(){},createElement(){return {};},head:{append(){}}};
runInNewContext(readFileSync(new URL("../klk-sound-stickers.js",import.meta.url),"utf8"),{window,document,File,Blob,TextDecoder,Uint8Array,Map});
const api=window.klkSoundStickers;
test("round trip preserves animated image bytes and audio bytes",async()=>{
 const img=new Blob(["GIF89a-test"],{type:"image/gif"});
 const audio=new Blob(["RIFF-test"],{type:"audio/wav"});
 const packed=api.pack(img,audio);
 assert.equal(packed.type,api.MIME);
 const result=await api.unpack(packed);
 assert.equal(result.i.type,"image/gif");
 assert.equal(await result.i.text(),"GIF89a-test");
 assert.equal(await result.a.text(),"RIFF-test");
});
test("rejects unsupported MIME and oversized audio",()=>{
 const img=new Blob(["image"],{type:"image/png"});
 assert.throws(()=>api.pack(img,new Blob(["x"],{type:"text/html"})));
 assert.throws(()=>api.pack(img,new Blob([new Uint8Array(1048577)],{type:"audio/wav"})));
});
test("rejects malformed headers and invalid bounds",async()=>{
 await assert.rejects(api.unpack(new Blob(["not a header"])));
 await assert.rejects(api.unpack(new Blob(['{"v":1,"image":"image/png","audio":"audio/wav","size":9999}\nx'])));
});

test("sound sticker restores its media after a cached chat is detached and reopened",async()=>{
 const urls=[],revoked=[],audios=[];
 let observer;
 const node=()=>({nodeType:1,isConnected:false,children:[],setAttribute(){},querySelectorAll(){return [];},replaceChildren(...children){this.children=children;},set textContent(value){this.text=value;this.children=[];},get textContent(){return this.text;}});
 const doc={addEventListener(){},createElement:node,head:{append(){}},body:{}};
 const scope={};
 class Observer{constructor(callback){observer=callback;}observe(){}}
 class AudioMock{constructor(url){this.url=url;this.paused=true;audios.push(this);}pause(){this.paused=true;}play(){this.paused=false;return Promise.resolve();}}
 const URLMock={createObjectURL(){const u="blob:mock-"+urls.length;urls.push(u);return u;},revokeObjectURL(u){revoked.push(u);}};
 runInNewContext(readFileSync(new URL("../klk-sound-stickers.js",import.meta.url),"utf8"),{window:scope,document:doc,File,Blob,TextDecoder,Uint8Array,Map,WeakMap,MutationObserver:Observer,URL:URLMock,Audio:AudioMock});
 const blob=scope.klkSoundStickers.pack(new Blob(["GIF89a"],{type:"image/gif"}),new Blob(["RIFF"],{type:"audio/wav"}));
 const sticker=scope.klkSoundStickers.render(blob);
 const settle=()=>new Promise(resolve=>setImmediate(resolve));
 assert.equal(urls.length,0);
 sticker.isConnected=true;observer([{addedNodes:[sticker]}]);await settle();
 assert.equal(sticker.children.length,2);assert.equal(urls.length,2);
 sticker.onclick({stopPropagation(){}});assert.equal(audios[0].paused,false);
 sticker.isConnected=false;observer([{addedNodes:[]}]);
 assert.equal(audios[0].paused,true);assert.deepEqual(revoked,urls.slice(0,2));
 sticker.isConnected=true;observer([{addedNodes:[sticker]}]);await settle();
 assert.equal(sticker.children.length,2);assert.equal(urls.length,4);
 sticker.onclick({stopPropagation(){}});assert.equal(audios[1].paused,false);
});

test("sticker studio initializes and opens an existing GIF in real Chromium",async()=>{
 const {mkdtemp,writeFile,rm}=await import("node:fs/promises");
 const {tmpdir}=await import("node:os");
 const {join}=await import("node:path");
 const {pathToFileURL}=await import("node:url");
 const {spawnSync}=await import("node:child_process");
 const chrome=[process.env.KLK_CHROME,"google-chrome","chromium","chromium-browser"].filter(Boolean).find(bin=>spawnSync(bin,["--version"],{encoding:"utf8"}).status===0);
 assert.ok(chrome,"Chromium is required for the sticker studio integration test");
 const dir=await mkdtemp(join(tmpdir(),"klk-studio-test-"));
 try{
  const file=join(dir,"test.html");
  const sources=["klk-sound-stickers.js","sticker-studio.js"].map(name=>readFileSync(new URL("../"+name,import.meta.url),"utf8"));
  const fixture='<!doctype html><meta charset="utf-8"><div id="stickersPanel"><div class="stickerContentArea"></div></div><output id="result">PENDING</output><script>window.klkStickerScope=()=>({uid:"owner",chat:"chat"});window.addEventListener("error",e=>document.getElementById("result").textContent="ERROR "+e.message);</script>'+sources.map(s=>"<script>"+s+"</"+"script>").join("")+'<script>(async()=>{try{const check=(ok,message)=>{if(!ok)throw Error(message)};check(typeof window.klkOpenStickerEditor==="function","editor entry point missing");check(document.querySelector("#klkStudio .klkSoundEditor [data-record]"),"audio controls missing");document.querySelector(".stickerContentArea button").click();check(document.querySelector("#klkStudio").classList.contains("open"),"create failed");document.getElementById("klkClose").click();const gif=new Blob([Uint8Array.from(atob("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"),c=>c.charCodeAt(0))],{type:"image/gif"});await window.klkOpenStickerEditor(gif,window.klkStickerScope());check(document.querySelector("#klkStudio").classList.contains("open"),"edit failed");check(document.getElementById("klkStickerNotice").textContent.includes("listo"),"GIF not ready");await document.getElementById("klkSave").onclick();const packs=JSON.parse(localStorage.getItem("klk-sticker-packs-v1"));check(packs["Mis stickers"].length===1,"save button failed");await document.getElementById("klkSave").onclick();check(JSON.parse(localStorage.getItem("klk-sticker-packs-v1"))["Mis stickers"].length===1,"duplicate save");let sent=0;window.klkSendCustomSticker=async(file,type)=>{check(file.size>0&&type==="image","wrong sticker payload");sent++;};await document.getElementById("klkSend").onclick();check(sent===1&&!document.querySelector("#klkStudio").classList.contains("open"),"send failed");document.getElementById("result").textContent="KLK_STUDIO_PASS";}catch(e){document.getElementById("result").textContent="FAIL "+e.message}})();</script>';
  await writeFile(file,fixture);
  const result=spawnSync(chrome,["--headless","--no-sandbox","--disable-dev-shm-usage","--no-first-run","--user-data-dir="+join(dir,"profile"),"--virtual-time-budget=10000","--dump-dom",pathToFileURL(file).href],{encoding:"utf8",timeout:45000,maxBuffer:4*1024*1024});
  assert.equal(result.status,0,result.error?.message||result.stderr);
  assert.match(result.stdout,/<output id="result">KLK_STUDIO_PASS<\/output>/,result.stdout.match(/<output id="result">[^<]*/)?.[0]||"No browser result");
 }finally{await rm(dir,{recursive:true,force:true,maxRetries:3,retryDelay:200});}
});

test("sticker buttons serialize actions, roll back storage failures and keep sound payloads",async()=>{
 const studio=readFileSync(new URL("../sticker-studio.js",import.meta.url),"utf8");
 const a=studio.slice(studio.indexOf("function resetStickerAction(){"),studio.indexOf("const scoped=()=>"));
 const b=studio.slice(studio.indexOf('$("klkSave").onclick=()=>runStickerAction'),studio.lastIndexOf("\n})();"));
 assert.ok(a.includes("runStickerAction")&&b.includes("klkSendCustomSticker"));
 const state=new Function("Blob",`
 let stickerAction=null,imageLoading=false,studioEpoch=1,studioScope={uid:"owner",chat:"chat"},source={},chosen=null,sourceFile={type:"image/gif"},erase=false,packs={Pack:[]};
 let valid=true,persistOK=true,closed=0,sent=[],saved=[],notices=[],soundEditor={audio:null,busy:false},pendingResolve;
 const els={klkSave:{},klkSend:{},klkPack:{value:"Pack"},klkStickerText:{value:""}};
 const $=id=>els[id],scoped=()=>valid,sections={create:{scrollTop:1}},switchStudioTab=()=>{},notice=s=>notices.push(s);
 const canvas={toDataURL:()=>"data:image/png;base64,abc"},refresh=()=>{},refreshSounds=()=>{},persist=()=>persistOK;
 const close=()=>{closed++;valid=false;studioEpoch++;resetStickerAction()};
 const soundFile=async()=>({type:"application/vnd.klk.sound-sticker"});
 const window={klkSoundPackSave:async(...args)=>saved.push(args),klkSendCustomSticker:async(...args)=>{sent.push(args);await new Promise(resolve=>pendingResolve=resolve)}};
 ${a}
 ${b}
 return {els,packs,sent,saved,notices,get closed(){return closed},get chosen(){return chosen},set chosen(v){chosen=v},set persistOK(v){persistOK=v},set source(v){source=v},set sound(v){soundEditor.audio=v},finish(){pendingResolve?.()}};
 `)(Blob);
 await state.els.klkSave.onclick();assert.equal(state.packs.Pack.length,1);
 await state.els.klkSave.onclick();assert.equal(state.packs.Pack.length,1);
 state.chosen=null;state.packs.Pack=[];state.persistOK=false;
 await state.els.klkSave.onclick();assert.equal(state.packs.Pack.length,0);
 state.sound={};state.source=null;await state.els.klkSave.onclick();
 assert.equal(state.saved.length,0);assert.match(state.notices.at(-1),/Selecciona una imagen/);
 state.source={};await state.els.klkSave.onclick();assert.equal(state.saved.length,1);
 const first=state.els.klkSend.onclick();await Promise.resolve();await Promise.resolve();
 await state.els.klkSend.onclick();assert.equal(state.sent.length,1);assert.equal(state.els.klkSend.disabled,true);
 state.finish();await first;assert.equal(state.closed,1);assert.equal(state.sent[0][1],"file");
});
