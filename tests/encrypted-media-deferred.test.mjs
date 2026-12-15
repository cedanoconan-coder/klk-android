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
test("confirmation preserves every sender attachment preview until a rendered replacement exists",()=>{
 const a=html.indexOf("function klkConfirmPendingMedia("),b=html.indexOf("function klkRestorePendingMedia(",a);
 assert.ok(a>=0&&b>a);
 const entries=new Map(),removed=[];
 const confirm=new Function("klkPendingMedia","klkDropPendingMedia",html.slice(a,b)+";return klkConfirmPendingMedia;")(entries,id=>{removed.push(id);entries.delete(id);});
 const tick={textContent:"…",setAttribute(key,value){this[key]=value;}};
 for(const type of ["audio","file","image"])entries.set(type,{type,tick:{...tick}});
 entries.set("text",{tick});
 for(const type of ["audio","file","image"]){confirm(type);assert.equal(entries.has(type),true);assert.equal(entries.get(type).tick.textContent,"✓");assert.equal(entries.get(type).tick["aria-label"],"Enviado");}
 confirm("text");assert.deepEqual(removed,["text"]);
 assert.match(html,/if\(result==="confirmed"\)klkConfirmPendingMedia\(row\.mid\)/);
 assert.match(html,/onConfirmed:r=>klkConfirmPendingMedia\(r\.messageId\)/);
});

test("normal attachments retain a visible slot when encryption is unavailable",()=>{
 const a=html.indexOf("function klkShowRoomAttachmentSlot("),b=html.indexOf("function klkUpdateRoomMessageTime(",a);
 assert.ok(a>=0&&b>a);
 const make=()=>({hidden:true,children:[],style:{removeProperty(k){this.removed=k}},setAttribute(k,v){this[k]=v},removeAttribute(k){delete this[k]},append(...children){this.children.push(...children)}});
 const slot=make();slot["aria-hidden"]="true";let retried=0;
 const show=new Function("document","klkUpdateRoomMessageTime",html.slice(a,b)+";return klkShowRoomAttachmentSlot;")({createElement:make},(time,value)=>time.value=value);
 show(slot,123,()=>retried++);
 assert.equal(slot.hidden,false);assert.equal(slot.style.removed,"display");assert.equal(slot["aria-hidden"],undefined);
 assert.equal(slot.children[0].textContent,"Archivo adjunto");slot.children[0].onclick();assert.equal(retried,1);
 assert.equal(slot.children[1].children[0].value,123);
 assert.ok(html.includes("preserveSlot=!!rawMessageData.attachmentStoragePath"));
 assert.ok(html.includes("receiptReady=!item.dataset.klkMediaFailed"));
 assert.ok(html.includes("if(localMediaUrl)img.src=localMediaUrl"));
});
