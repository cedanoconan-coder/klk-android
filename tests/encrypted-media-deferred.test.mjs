import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
const engine=readFileSync(new URL("../e2ee-crypto-engine.js",import.meta.url),"utf8");
test("non-image files other than voice notes require explicit download",()=>{
 const a=html.indexOf("const attachmentMeta=decoded.payload"),b=html.indexOf("const transfer=await klkGetCipherBlob",a);
 assert.ok(a>=0&&b>a);
 assert.match(html.slice(a,b),/!klkExplicitMediaRequests\.has\(requestKey\)/);
 assert.match(html.slice(a,b),/klkDeferredAttachment:true/);
 assert.match(html,/klkExplicitMediaRequests\.add\(key\)/);
});
test("small video thumbnail is encrypted inside the key envelope",()=>{
 const a=engine.indexOf("const thumbnail=await klkEncryptedVideoThumbnail"),b=engine.indexOf("return {",a);
 assert.match(engine.slice(a,b),/\.\.\.\(thumbnail\?\{thumbnail\}:\{\}\)/);
 assert.match(engine,/thumbnail\.length<=9000/);
 assert.match(html,/data:image\\\/jpeg;base64/);
});

test("recorded voice notes use the inline player and reuse the authorized local file",()=>{
 const a=html.indexOf("const attachmentMeta=decoded.payload"),b=html.indexOf("const transfer=await klkGetCipherBlob",a);
 const block=html.slice(a,b);
 assert.match(block,/const isVoiceNote=deferredMime\.startsWith\("audio\/"\)/);
 assert.match(block,/data\.uid===auth\.currentUser\?\.uid&&localVoice\?\.uid===data\.uid&&localVoice\.conversationId===conversationId/);
 assert.match(block,/URL\.createObjectURL\(localVoice\.file\)/);
 assert.match(block,/else if\(!isVoiceNote&&!deferredMime\.startsWith/);
 assert.match(html,/klkCreateVoicePlayer\(url,data\.uid,conversationId,data\.duration,data\.fileName\)/);
});
test("confirmation preserves the sender's voice preview until a rendered replacement exists",()=>{
 const a=html.indexOf("function klkConfirmPendingMedia("),b=html.indexOf("function klkRestorePendingMedia(",a);
 assert.ok(a>=0&&b>a);
 const entries=new Map(),removed=[];
 const confirm=new Function("klkPendingMedia","klkDropPendingMedia",html.slice(a,b)+";return klkConfirmPendingMedia;")(entries,id=>{removed.push(id);entries.delete(id);});
 const tick={textContent:"…",setAttribute(key,value){this[key]=value;}};
 entries.set("audio",{type:"audio",tick});entries.set("file",{type:"file"});
 confirm("audio");assert.equal(entries.has("audio"),true);assert.equal(tick.textContent,"✓");assert.equal(tick["aria-label"],"Enviado");
 confirm("file");assert.deepEqual(removed,["file"]);
 assert.match(html,/if\(result==="confirmed"\)klkConfirmPendingMedia\(row\.mid\)/);
 assert.match(html,/onConfirmed:r=>klkConfirmPendingMedia\(r\.messageId\)/);
});
