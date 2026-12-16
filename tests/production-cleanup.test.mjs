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
