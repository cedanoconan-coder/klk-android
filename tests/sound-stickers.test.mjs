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
