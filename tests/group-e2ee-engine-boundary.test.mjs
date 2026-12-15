import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const e=readFileSync(new URL("../e2ee-crypto-engine.js",import.meta.url),"utf8");
test("group-only engine uses a separate store and never releases pending keys by the generic path",()=>{
 assert.match(e,/groupPilotOnly = false/);
 assert.match(e,/STORE_PREFIX \+ \(groupPilotOnly \? ":group-pilot:" : ":"\)/);
 assert.match(e,/requireValue\(!groupPilotOnly && scope.scopeType !== "group"/);
 assert.match(e,/if \(groupPilotOnly && scope\) requireValue\(scope.scopeType === "group"/);
});
test("approval check and complete preflight precede key sends, and normal DM branch remains",()=>{
 const p=e.slice(e.indexOf("async function prepareRoom"),e.indexOf("async function encryptRoomContent"));
 assert.ok(p.indexOf("verificationCodeForDevices(approvedDevices)")<p.indexOf("machine.shareRoomKey("));
 assert.ok(p.indexOf("preflightGroupKeyShares({")<p.indexOf("for (const entry of batch) await keyTransport.sendToDevice"));
 assert.match(p,/await machine.invalidateGroupSession\(room\)/);
 assert.match(p,/await dispatchRequest\(request, scope\)/);
});
