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
