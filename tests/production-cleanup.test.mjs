import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
const html=read("index.html");
test("experimental payment and NFC UI and runtime are absent",()=>{
 assert.doesNotMatch(html,/klkAdminPayments|klkPaymentPilot|klk-private-payments-demo|KlkNfcDemo|klk-demo-nfc/);
});
test("production Android workflows exclude native experimental NFC",()=>{
 for(const file of [".github/workflows/android-apk.yml",".github/workflows/android-release.yml"]) assert.doesNotMatch(read(file),/inject-nfc-demo/);
 assert.match(read("scripts/verify-release-apk.sh"),/assert not any\(p.get\('classpath'\)=='com.klk.familia.KlkNfcDemoPlugin'/);
});
test("login animation is bounded and core feature entry points remain",()=>{
 assert.match(html,/animation:klkThumbBounce 1\.8s ease-in-out 2[;}]/);
 assert.doesNotMatch(html,/animation:klkThumbBounce[^;}]*infinite/);
 for(const id of ["chatsPanel","callsPanel","updatesPanel","klkDataPanel","recordAudio","messages"]) assert.ok(html.includes('id="'+id+'"'),id);
 assert.ok(html.includes("qr-contacts.js"));
 assert.ok(html.includes("klkPublishDurableDraft"));
 assert.ok(html.includes("klkRunRoomTextAndMedia"));
});

test("message deletion plays a sound on success and reports failures",async()=>{
 const start=html.indexOf(" async function deleteSelected(){\n  const items=ordered();");
 const end=html.indexOf(" async function forwardSelected(){",start);
 assert.ok(start>=0&&end>start);
 const source=html.slice(start,end);
 const status={textContent:""},writes=[],sounds=[];
 const owner={uid:"owner"};
 const items=[{data:{uid:"owner"},ref:{delete:async()=>writes.push("delete")}},
 {data:{uid:"peer"},ref:{update:async value=>writes.push(value.deletedFor)}}];
 let cancelled=0;
 const run=new Function("ordered","auth","klkChooseDeleteMode","firebase","document","cancel","klkPrepareDeleteSound",source+";return deleteSelected;")(
 ()=>items,{currentUser:owner},async()=>"all",{firestore:{FieldValue:{arrayUnion:uid=>uid}}},{getElementById:()=>status},()=>cancelled++,kind=>()=>sounds.push(kind));
 await run();
 assert.deepEqual(writes,["delete","owner"]);assert.equal(status.textContent,"");assert.equal(cancelled,1);assert.deepEqual(sounds,["message"]);
 items[0].ref.delete=async()=>{throw Error("sin conexión")};
 await run();
 assert.match(status.textContent,/No se pudieron eliminar todos los mensajes/);assert.equal(cancelled,1);assert.deepEqual(sounds,["message"]);
});
