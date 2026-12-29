import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {categoryFor,normalizeFolders,mediaBridge,getFolders,readExportBytes,encodeBase64,saveExport,saveAutomatically,KLK_MEDIA_MAX,mountFolders} from "../klk-media-folders.mjs";
const bytes=new Uint8Array([0,1,127,128,255]);
const authUid="account";
function fixture({payload=bytes,result,guard=()=>true}={}){
 const calls=[];
 const plugin={
  mediaFoldersInfo:async args=>{calls.push(["info",args]);return {supported:true,folders:[{name:"Fotos",count:2,sizeBytes:5}]};},
  exportKlkMedia:async args=>{calls.push(["export",args]);return result??{saved:true,verified:true,folder:"Fotos",sizeBytes:payload.length};}
 };
 const env={Capacitor:{isNativePlatform:()=>true,getPlatform:()=>"android",Plugins:{KlkScreenProtection:plugin}},setTimeout,clearTimeout,fetch:async (url,opts)=>{calls.push(["fetch",url,opts]);return new Response(payload,{headers:{"content-type":"image/jpeg"}});},dispatchEvent:event=>calls.push(["event",event.type])};
 return {env,calls,guard};
}
test("folders are native Android only, statistics do not invent zero and cover five categories",async()=>{
 const {env,calls}=fixture();
 assert.ok(mediaBridge(env));assert.equal(mediaBridge({Capacitor:{isNativePlatform:()=>true,getPlatform:()=>"ios"}}),null);
 const rows=await getFolders(env,authUid);assert.equal(rows.length,5);
 assert.deepEqual(rows[0],{name:"Fotos",count:2,bytes:5});assert.deepEqual(rows[1],{name:"Videos",count:null,bytes:null});
 assert.deepEqual(calls,[["info",{uid:authUid}]]);
 assert.equal(normalizeFolders({supported:false,folders:[]}),null);
 assert.equal(await getFolders(env,null),null);
});
test("grouping assigns actual attachment formats to folders",()=>{
 assert.equal(categoryFor({mimeType:"image/jpeg"}),"Fotos");
 assert.equal(categoryFor({mimeType:"video/mp4"}),"Videos");
 assert.equal(categoryFor({mimeType:"audio/ogg"}),"Audios");
 assert.equal(categoryFor({mimeType:"application/pdf"}),"Documentos");
 assert.equal(categoryFor({isSticker:true,mimeType:"image/webp"}),"Stickers");
 assert.equal(categoryFor({mimeType:"application/vnd.klk.sound-sticker"}),"Stickers");
});
test("bounded download accepts only HTTPS and local blob and stops at the limit",async()=>{
 const {env,calls}=fixture();
 const read=await readExportBytes(env,"blob:https://example.test/ready",()=>true,5);
 assert.deepEqual(read.bytes,bytes);assert.equal(calls[0][2].credentials,"omit");assert.equal(calls[0][2].redirect,"error");
 await assert.rejects(readExportBytes(env,"https://example.test/file",()=>true,4),/supera/);
 await assert.rejects(readExportBytes(env,"file:///secret",()=>true),/Origen/);
 await assert.rejects(readExportBytes(env,"data:text/plain,x",()=>true),/Origen/);
 await assert.rejects(readExportBytes(env,"https://example.test/file",()=>false),/cambió/);
});
test("base64 preserves all byte values across block boundaries",()=>{
 const many=new Uint8Array(12288+5);for(let i=0;i<many.length;i++)many[i]=i%256;
 assert.deepEqual(new Uint8Array(Buffer.from(encodeBase64(many),"base64")),many);
});
test("explicit native export checks scope, content, readback and reports successful event",async()=>{
 const {env,calls}=fixture();
 const result=await saveExport(env,{uid:authUid,data:{type:"image",mimeType:"image/jpeg",fileName:"foto.jpg",size:5},url:"blob:https://example.test/file",guard:()=>true});
 assert.equal(result.saved,true);assert.equal(result.verified,true);
 const req=calls.find(c=>c[0]==="export")[1];assert.equal(req.uid,authUid);assert.equal(req.name,"foto.jpg");assert.equal(req.sizeBytes,5);
 assert.deepEqual(new Uint8Array(Buffer.from(req.base64,"base64")),bytes);
 assert.deepEqual(calls.at(-1),["event","klkMediaFoldersChanged"]);
});
test("temporary, one-view, oversized and stale records never reach native export",async()=>{
 const {env,calls}=fixture();
 for(const data of [{viewOnce:true},{viewOnceOpenedAt:1},{expiresAt:1},{storagePath:"once/file"},{size:KLK_MEDIA_MAX+1}]){
  await assert.rejects(saveExport(env,{uid:authUid,data,url:"https://example.test/file",guard:()=>true}));
 }
 await assert.rejects(saveExport(env,{uid:authUid,data:{},url:"https://example.test/file",guard:()=>false}));
 assert.equal(calls.length,0);
});
test("mismatched native result never claims successful save",async()=>{
 const {env,calls}=fixture({result:{saved:true,verified:false,folder:"Fotos",sizeBytes:5}});
 await assert.rejects(saveExport(env,{uid:authUid,data:{mimeType:"image/jpeg"},url:"https://example.test/file",guard:()=>true}),/verificar/);
 assert.equal(calls.some(c=>c[0]==="event"),false);
});
test("native MediaStore implementation is scoped, verifies readback and rolls back failed pending entries",()=>{
 const src=readFileSync(new URL("../android-plugin/com/klk/familia/ScreenProtectionPlugin.java",import.meta.url),"utf8");
 const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
 const sw=readFileSync(new URL("../sw.js",import.meta.url),"utf8");
 const body=src.slice(src.indexOf("// KLK Media:"));
 assert.match(body,/getContentUri\(android\.provider\.MediaStore\.VOLUME_EXTERNAL_PRIMARY\)/);
 assert.match(body,/DIRECTORY_DOWNLOADS \+ "\/KLK Media\/" \+ folder/);
 assert.match(body,/MediaColumns\.IS_PENDING, 1/);
 assert.match(body,/MessageDigest\.isEqual\(expected, stored\.digest\(\)\)/);
 assert.match(body,/MediaColumns\.IS_PENDING, 0/);
 assert.ok(body.indexOf("IS_PENDING, 0")>body.indexOf("MessageDigest.isEqual"));
 assert.match(body,/resolver\.delete\(created, null, null\)/);assert.match(body,/mediaOwnerCurrent\(uid\)/);
 assert.match(body,/owner_package_name=\?/);assert.match(body,/if \(known\) info\.put\("sizeBytes", total\)/);
 assert.doesNotMatch(body,/MANAGE_EXTERNAL_STORAGE|requestPermissions|java\.io\.File\(/);
 assert.match(html,/id="roomMediaSaveKlk"[^>]*disabled hidden/);assert.match(html,/!klkIsPrivateChat\(ctx\.peer\)/);
 assert.match(sw,/klk-media-folders\.mjs\?v=2/);
});

test("folder manager renders verified statistics, opens Downloads and hides stale account results",async()=>{
 const {env,calls}=fixture();const elements=new Map(),make=()=>({children:[],textContent:"",hidden:false,disabled:false,events:{},append(...x){this.children.push(...x);},replaceChildren(){this.children=[];},addEventListener(k,fn){this.events[k]=fn;}});
 const get=id=>{if(!elements.has(id))elements.set(id,make());return elements.get(id);};
 env.document={getElementById:get,createElement:make};env.addEventListener=()=>{};
 let current={uid:authUid},listener;
 env.auth={get currentUser(){return current;},onAuthStateChanged(fn){listener=fn;}};
 env.Capacitor.Plugins.KlkScreenProtection.openKlkMediaDownloads=async args=>{calls.push(["open",args]);return {opened:true};};
 mountFolders(env);
 get("klkMediaFoldersRefresh").events.click();await new Promise(resolve=>setImmediate(resolve));
 assert.equal(get("klkMediaFoldersList").children.length,5);
 assert.match(get("klkMediaFoldersList").children[0].children[1].textContent,/2 archivo/);
 assert.equal(get("klkMediaFoldersOpen").hidden,false);
 await get("klkMediaFoldersOpen").events.click();
 assert.deepEqual(calls.at(-1),["open",{uid:authUid}]);
 current=null;listener();assert.equal(get("klkMediaFoldersList").children.length,0);assert.equal(get("klkMediaFoldersOpen").hidden,true);
});

test("automatic copies reuse local bytes, avoid duplicates and skip protected or stale items",async()=>{
 const {env,calls}=fixture();
 const saved=new Map();
 env.crypto=globalThis.crypto;
 env.localStorage={getItem:key=>saved.get(key),setItem:(key,value)=>saved.set(key,value)};
 const args={
  uid:authUid,conversationId:"chat",messageId:"message",
  data:{mimeType:"image/jpeg",storagePath:"dm/chat/media"},url:"blob:https://example.test/ready",
  guard:()=>true
 };
 await Promise.all([saveAutomatically(env,args),saveAutomatically(env,args)]);
 await saveAutomatically(env,args);
 await saveAutomatically(env,{...args,messageId:"once",data:{...args.data,viewOnce:true}});
 await saveAutomatically(env,{...args,messageId:"expired",data:{...args.data,expiresAt:{}}});
 let current=true;
 const stale=saveAutomatically(env,{...args,messageId:"stale",guard:()=>current});
 current=false;
 await stale;
 assert.equal(calls.filter(([type])=>type==="export").length,1);
 assert.deepEqual(calls.filter(([type])=>type==="fetch").map(([,url])=>url),[args.url]);
});
