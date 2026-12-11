import {readFileSync} from "node:fs";
import {test} from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
const source=readFileSync("qr-contacts.js","utf8").replace(
 'if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);else init();',
 'globalThis.qrTest={qrLink,parseContact,ensureMember,watchApproved,add};'
);
function setup({existing=false,mode="direct",origin="https://localhost"}={}){
 const writes=[],reads=[],notices={};
 const member={get:async()=>({exists:existing})};
 const db={
  collection(name){return {doc(){if(name==="contactPrivacy")return {get:async()=>({exists:true,data:()=>({mode})})};return {collection(){return {doc(){return member}}}}}}},
  async runTransaction(fn){return fn({get:async ref=>{reads.push(ref);return {exists:existing}},set:(ref,value)=>{writes.push(value)}})}
 };
 const context={URL,location:{origin,pathname:"/"},auth:{currentUser:{uid:"owner123"}},db,
  firebase:{firestore:{FieldValue:{serverTimestamp:()=>"server-time"}}},document:{getElementById:()=>notices},console};
 vm.createContext(context);vm.runInContext(source,context);
 return {api:context.qrTest,writes,reads,notices};
}
test("QR usa enlace público desde Android y acepta enlaces web y antiguos",()=>{
 const {api}=setup();
 const link=api.qrLink("other123");
 assert.equal(link,"https://cedanoconan-coder.github.io/klk-android/?contact=other123");
 assert.equal(api.parseContact(link),"other123");
 assert.equal(api.parseContact("https://localhost/?contact=other123"),"other123");
 assert.equal(api.parseContact("other123"),"other123");
 assert.equal(api.parseContact("https://example.com/?contact=other123"),null);
 assert.equal(api.parseContact("https://cedanoconan-coder.github.io/klk-android/?contact=bad!"),null);
});
test("contacto existente no se actualiza",async()=>{
 const {api,writes}=setup({existing:true});
 assert.equal(await api.add("other123"),"added");
 await api.ensureMember("owner123","other123");
 assert.equal(writes.length,0);
});
test("contacto directo nuevo se crea una sola vez mediante transacción",async()=>{
 const {api,writes,reads}=setup();
 assert.equal(await api.add("other123"),"added");
 assert.equal(reads.length,1);
 assert.equal(writes.length,1);
 assert.equal(writes[0].uid,"other123");
 assert.equal(writes[0].addedAt,"server-time");
});
