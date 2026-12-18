import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const start = html.indexOf("function klkStartPresence(){");
const end = html.indexOf('document.addEventListener("visibilitychange"', start);

test("idle presence writes immediately then every 40 seconds, without writing while hidden or recording", () => {
  assert.ok(start >= 0 && end > start);
  let tick, interval, writes = [], cleared = [];
  const ctx = {
    klkPresenceInterval: 7, activeConversationId: "chat",
    document: { visibilityState: "visible", getElementById: () => ({value: ""}) },
    auth: { currentUser: {uid: "owner"} }, voiceHoldActive: false,
    mediaRecorder: {state: "inactive"},
    klkPublishActivity: kind => writes.push(kind),
    clearInterval: id => cleared.push(id),
    setInterval: (fn, ms) => { tick = fn; interval = ms; return 8; }
  };
  vm.createContext(ctx);
  vm.runInContext(html.slice(start,end) + "\nklkStartPresence();",ctx);
  assert.deepEqual(cleared,[7]);
  assert.deepEqual(writes,["online"]);
  assert.equal(interval,40000);
  assert.match(html,/const online=age<65000/);
  tick();
  assert.equal(writes.length,2);
  ctx.document.visibilityState = "hidden"; tick();
  ctx.document.visibilityState = "visible"; ctx.mediaRecorder.state = "recording"; tick();
  ctx.mediaRecorder.state = "inactive"; ctx.document.getElementById = () => ({value:"draft"}); tick();
  assert.equal(writes.length,2);
});
