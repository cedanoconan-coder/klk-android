import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
const source=html.match(/\/\* Galería de archivos: reutiliza el historial descifrado de la conversación activa\. \*\/\s*([\s\S]*?)\n\s*<\/script>/)?.[1];
assert.ok(source,"Gallery script must be present");
class Element {
 constructor(tag="div"){this.tagName=tag;this.children=[];this.dataset={};this.events={};this.attributes={};this.hidden=false;this.value="";this.checked=false;this.disabled=false;this.textContent="";this.classList={toggle(){}};}
 append(...children){this.children.push(...children);}
 replaceChildren(...children){this.children=children;}
 setAttribute(k,v){this.attributes[k]=v;}
 addEventListener(k,fn){(this.events[k]??=[]).push(fn);}
 emit(k){if(k==="click"&&this.disabled)return;for(const f of this.events[k]||[])f({target:this});}
 click(){this.emit("click");this.onclick?.();}
 querySelectorAll(selector){if(selector==="[data-room-media-id]")return this.children.filter(x=>x.dataset.roomMediaId);return [];}
 querySelector(selector){if(selector==="input[type=checkbox]")return this.children.find(x=>x.tagName==="input"&&x.type==="checkbox")||null;return null;}
 remove(){}
}
function fixture(){
 const elements={};
 const get=id=>elements[id]??(elements[id]=new Element());
 for(const id of ["roomMediaKind","roomMediaAvailability"])get(id).value="all";
 get("roomMediaOrder").value="newest";
 get("roomMediaGallery").hidden=true;get("roomMediaDeleteOptions").hidden=true;
 const user={uid:"a"},auth={currentUser:user,onAuthStateChanged(fn){this.onChange=fn;}};
 const writes=[],confirms=[],downloads=[],forwards=[],pendingOpens=[],sounds=[];
 let accept=true,failId="";
 const doc={getElementById:get,createElement:tag=>{const el=new Element(tag);if(tag==="a"){el.click=()=>downloads.push({name:el.download,url:el.href});}return el;},body:new Element("body"),addEventListener(k,fn){this[k]=fn;}};
 const records=new Map();
 const add=(id,overrides={},room="chat")=>{
  const d={type:"file",fileName:id,mimeType:"application/pdf",uid:"a",storagePath:"files/"+id,createdAt:{toMillis:()=>10},...overrides};
  records.set(id,{conversationId:room,rawFingerprint:"v-"+id,data:d,ref:{
    async delete(){if(id===failId)throw Error("fallo de prueba");writes.push(["everyone",id]);records.delete(id);},
    async update(value){if(id===failId)throw Error("fallo de prueba");writes.push(["mine",id,value]);d.deletedFor=["a"];}
  }});
 };
 add("mine-pdf",{fileName:"Álbum.pdf",createdAt:{toMillis:()=>100}});
 add("received",{uid:"b",fileName:"Recibo.pdf",createdAt:{toMillis:()=>50}});
 add("photo",{type:"image",mimeType:"image/jpeg",fileName:"Foto.jpg",createdAt:{toMillis:()=>200}});
 add("video",{mimeType:"video/mp4",fileName:"Video.mp4",encryptedContent:true,localMediaUrl:"blob:ready",createdAt:{toMillis:()=>300}});
 add("pending",{fileName:"Pendiente.pdf",encryptedContent:true,localMediaUrl:"blob:unknown",createdAt:{toMillis:()=>400}});
 add("temporary",{expiresAt:99});add("once",{viewOnce:true});add("other",{},"foreign");add("deleted",{deletedFor:["a"]});add("music",{type:"audio",mimeType:"audio/mpeg",fileName:"Tema.mp3",createdAt:{toMillis:()=>5}});add("zip",{mimeType:"application/zip",fileName:"Archivo.zip"});add("voice",{type:"audio",mimeType:"audio/ogg",fileName:"nota-de-voz.ogg",createdAt:{toMillis:()=>5}});add("sticker",{type:"image",isSticker:true,mimeType:"image/webp",fileName:"Sticker.webp",createdAt:{toMillis:()=>25}});
 const original={dataset:{messageId:"pending"},querySelector:selector=>selector===".klkFileOpen"?{disabled:false,click:()=>pendingOpens.push("pending")}:null};
 get("messages").querySelectorAll=selector=>selector==="[data-message-id]"?[original]:[];
 const ctx={klkPrepareDeleteSound:kind=>()=>sounds.push(kind),document:doc,window:{klkMessageRecords:records},auth,activeConversationId:"chat",activeConversationPeerUid:"b",klkRoomVisible:()=>true,klkDurableUnlocked:()=>true,klkIsPrivateChat:()=>false,klkPrivateUnlocked:()=>true,klkIsStickerMedia:()=>false,klkEncryptedMediaObjectUrls:new Set(["blob:ready"]),MutationObserver:class{observe(){}disconnect(){}},requestAnimationFrame:fn=>{fn();return 1;},cancelAnimationFrame(){},confirm:m=>{confirms.push(m);return accept;},klkDownloadAttachment:async(url,name,mime,guard)=>{if(!guard())return false;downloads.push({name,url});return true;},klkSafeAttachmentUrl:url=>url,klkRiskyAttachment:()=>false,getMediaUrl:async p=>"https://example.test/"+p,klkForwardEncrypted:async(items,status,success,options)=>{if(options.guard()){forwards.push(items.map(x=>x.id));success();}},firebase:{firestore:{FieldValue:{arrayUnion:uid=>["union",uid]}}},setTimeout:fn=>{fn();return 0;},console};
 vm.createContext(ctx);vm.runInContext(source,ctx);
 const open=()=>get("roomMediaToggle").click();
 const cards=()=>get("roomMediaGrid").children.filter(c=>c.dataset.roomMediaId);
 const ids=()=>cards().map(c=>c.dataset.roomMediaId);
 const change=(id,value,event="change")=>{get(id).value=value;get(id).emit(event);};
 const check=id=>{const c=cards().find(c=>c.dataset.roomMediaId===id).querySelector("input[type=checkbox]");c.checked=true;c.onchange();};
 const flush=()=>new Promise(resolve=>setImmediate(resolve));
 return {get,open,ids,change,check,records,auth,ctx,writes,confirms,downloads,forwards,pendingOpens,sounds,cards,flush,setAccept:v=>{accept=v;},setFailure:v=>{failId=v;}};
}
test("gallery controls have accessible markup and correct filters and counts",()=>{
 const f=fixture();f.open();assert.deepEqual(f.ids(),["pending","video","photo","mine-pdf","received","music"]);
 assert.match(f.get("roomMediaCount").textContent,/6 de 6.*0 seleccionados/);
 f.change("roomMediaKind","video");assert.deepEqual(f.ids(),["video"]);
 f.change("roomMediaKind","document");assert.deepEqual(f.ids(),["pending","mine-pdf","received"]);
 f.change("roomMediaAvailability","pending");assert.deepEqual(f.ids(),["pending"]);
 assert.equal(f.get("roomMediaSelectVisible").disabled,true);
 f.cards()[0].children.find(c=>c.tagName==="button").click();assert.deepEqual(f.pendingOpens,["pending"]);
 f.get("roomMediaReset").click();assert.equal(f.ids().length,6);
 f.change("roomMediaKind","audio");assert.deepEqual(f.ids(),["music"]);
 f.get("roomMediaReset").click();
 f.change("roomMediaSearch","album","input");assert.deepEqual(f.ids(),["mine-pdf"]);
 f.change("roomMediaSearch","","input");f.change("roomMediaOrder","oldest");assert.deepEqual(f.ids(),["music","received","mine-pdf","photo","video","pending"]);
 f.change("roomMediaOrder","name");assert.deepEqual(f.ids(),["mine-pdf","photo","pending","received","music","video"]);
 assert.match(html,/aria-controls="roomMediaDeleteOptions"/);assert.match(html,/id="roomMediaCount" role="status"/);
});
test("select visible and clear only operate on available visible items; filter changes clear selection",()=>{
 const f=fixture();f.open();f.get("roomMediaSelectVisible").click();assert.match(f.get("roomMediaCount").textContent,/5 seleccionados/);
 assert.equal(f.get("roomMediaSelectVisible").disabled,true);
 f.get("roomMediaClearSelection").click();assert.match(f.get("roomMediaCount").textContent,/0 seleccionados/);assert.equal(f.get("roomMediaDelete").disabled,true);
 f.change("roomMediaKind","image");f.get("roomMediaSelectVisible").click();assert.match(f.get("roomMediaCount").textContent,/1 seleccionados/);
 f.change("roomMediaKind","video");assert.match(f.get("roomMediaCount").textContent,/0 seleccionados/);assert.equal(f.get("roomMediaDelete").disabled,true);
});
test("deletion menu separates private deletion from everyone's; cancel is non-destructive",async()=>{
 const f=fixture();f.open();f.check("mine-pdf");f.check("received");f.get("roomMediaDelete").click();
 assert.equal(f.get("roomMediaDeleteOptions").hidden,false);assert.equal(f.get("roomMediaDeleteEveryone").hidden,true);
 f.get("roomMediaDeleteEveryone").click();await f.flush();assert.equal(f.writes.length,0);
 f.get("roomMediaDeleteCancel").click();assert.equal(f.get("roomMediaDeleteOptions").hidden,true);assert.equal(f.writes.length,0);
 f.get("roomMediaDelete").click();f.setAccept(false);f.get("roomMediaDeleteMine").click();await f.flush();assert.equal(f.writes.length,0);
 f.setAccept(true);f.get("roomMediaDelete").click();f.get("roomMediaDeleteMine").click();await f.flush();
 assert.deepEqual(f.writes.map(x=>x.slice(0,2)),[["mine","mine-pdf"],["mine","received"]]);assert.deepEqual(f.sounds,["message"]);assert.match(f.get("roomMediaStatus").textContent,/2 archivo\(s\).*solo para ti/);
});
test("own-only deletion can explicitly remove for everyone and reports partial failures",async()=>{
 const f=fixture();f.open();f.check("photo");f.check("mine-pdf");f.get("roomMediaDelete").click();assert.equal(f.get("roomMediaDeleteEveryone").hidden,false);
 f.setFailure("mine-pdf");f.get("roomMediaDeleteEveryone").click();await f.flush();assert.deepEqual(f.writes,[["everyone","photo"]]);assert.match(f.get("roomMediaStatus").textContent,/1 de 2 eliminados/);assert.deepEqual(f.sounds,[]);
});
test("download and forward remain connected, including only selected available items",async()=>{
 const f=fixture();f.open();f.change("roomMediaKind","video");f.get("roomMediaSelectVisible").click();f.get("roomMediaDownload").click();await f.flush();assert.deepEqual(f.downloads,[{name:"Video.mp4",url:"blob:ready"}]);
 f.get("roomMediaForward").click();await f.flush();assert.equal(JSON.stringify(f.forwards),'[["video"]]');assert.match(f.get("roomMediaCount").textContent,/0 seleccionados/);
});
test("closing, changing conversation or account prevents use of stale selection",async()=>{
 const f=fixture();f.open();f.check("photo");f.get("roomMediaDelete").click();f.auth.currentUser={uid:"c"};f.auth.onChange();assert.equal(f.get("roomMediaGallery").hidden,true);f.get("roomMediaDeleteEveryone").click();await f.flush();assert.equal(f.writes.length,0);
 f.auth.currentUser={uid:"a"};f.open();assert.match(f.get("roomMediaCount").textContent,/0 seleccionados/);
 f.check("photo");f.get("roomMediaDelete").click();f.ctx.activeConversationId="foreign";f.get("roomMediaDeleteMine").click();await f.flush();assert.equal(f.writes.length,0);
 f.get("closeRoomMedia").click();assert.equal(f.get("roomMediaDeleteOptions").hidden,true);
});

test("a changed attachment fingerprint invalidates deletion even before the next render",async()=>{
 const f=fixture();f.open();f.check("photo");f.get("roomMediaDelete").click();f.records.get("photo").rawFingerprint="changed";f.get("roomMediaDeleteEveryone").click();f.get("roomMediaDeleteMine").click();await f.flush();assert.equal(f.writes.length,0);
});

test("explicit native export saves only selected ordinary files, with a second confirmation and current-record guard",async()=>{
 const f=fixture();const saved=[];
 f.ctx.window.klkMediaFolders={getFolders:async()=>[{name:"Fotos"}],save:async args=>{assert.equal(args.uid,"a");assert.equal(args.guard(),true);saved.push(args.data.fileName);return {saved:true,verified:true};}};
 f.open();await f.flush();assert.equal(f.get("roomMediaSaveKlk").hidden,false);
 f.change("roomMediaKind","audio");f.get("roomMediaSelectVisible").click();f.setAccept(false);f.get("roomMediaSaveKlk").click();await f.flush();assert.deepEqual(saved,[]);
 f.setAccept(true);f.get("roomMediaSaveKlk").click();await f.flush();assert.deepEqual(saved,["Tema.mp3"]);assert.match(f.get("roomMediaStatus").textContent,/1 archivo\(s\) guardado/);
 f.get("closeRoomMedia").click();f.ctx.klkIsPrivateChat=()=>true;f.ctx.klkPrivateUnlocked=()=>true;f.open();await f.flush();assert.equal(f.get("roomMediaSaveKlk").hidden,true);assert.equal(f.get("roomMediaSaveKlk").disabled,true);
});
test("native export cannot continue after current attachment fingerprint changes",async()=>{
 const f=fixture();let called=0;
 f.ctx.window.klkMediaFolders={getFolders:async()=>[{name:"Fotos"}],save:async()=>{called++;}};
 f.open();await f.flush();f.check("photo");f.records.get("photo").rawFingerprint="changed";f.get("roomMediaSaveKlk").click();await f.flush();assert.equal(called,0);
});

test("shared folder export cannot bypass attachment origin or active-content checks",async()=>{
 const f=fixture();let saved=0;
 f.ctx.window.klkMediaFolders={getFolders:async()=>[{name:"Fotos"}],save:async()=>{saved++;}};
 f.open();await f.flush();f.check("photo");
 f.ctx.klkSafeAttachmentUrl=()=>"";f.get("roomMediaSaveKlk").click();await f.flush();
 assert.equal(saved,0);assert.match(f.get("roomMediaStatus").textContent,/Origen/);
 f.ctx.klkSafeAttachmentUrl=url=>url;f.ctx.klkRiskyAttachment=()=>true;
 f.get("roomMediaSaveKlk").click();await f.flush();
 assert.equal(saved,0);assert.match(f.get("roomMediaStatus").textContent,/advertencia/);
});
