import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { frameSummary, sampleFrames, storageUsageMiB, documentReadyMs, collectDeviceHealth, formatDeviceHealth } from "../klk-device-health.mjs";

test("frame timing keeps outliers, rejects invalid samples and does not invent values",()=>{
  assert.equal(frameSummary([0,-1,NaN,Infinity,16]),null);
  assert.deepEqual(frameSummary([...Array(19).fill(16.7),120]),{samples:20,p95:17,max:120});
});
function frameEnv(){
  const pending=new Map(), listeners=new Map();
  let id=0;
  const env={document:{visibilityState:"visible",addEventListener:(k,f)=>listeners.set(k,f),removeEventListener:k=>listeners.delete(k)},
    setTimeout,clearTimeout,requestAnimationFrame:f=>{pending.set(++id,f);return id;},cancelAnimationFrame:i=>pending.delete(i)};
  return {env,pending,listeners,step:t=>{const callbacks=[...pending.values()];pending.clear();callbacks.forEach(f=>f(t));}};
}
test("on-demand sampler finishes and removes callbacks",async()=>{
  const {env,pending,listeners,step}=frameEnv();
  const result=sampleFrames(env,100);
  for(let t=0;t<=112;t+=16) step(t);
  assert.deepEqual(await result,{samples:7,p95:16,max:16});
  assert.equal(pending.size,0);assert.equal(listeners.size,0);
});
test("hidden tab cancels sample, not a false slow-device report",async()=>{
  const {env,pending,listeners}=frameEnv();
  const result=sampleFrames(env);
  env.document.visibilityState="hidden";
  listeners.get("visibilitychange")();
  assert.equal(await result,null);
  assert.equal(pending.size,0);assert.equal(listeners.size,0);
  assert.equal(await sampleFrames(env),null);
});
test("unavailable APIs and storage failures are safely handled",async()=>{
  const env={navigator:{storage:{estimate:()=>Promise.reject(Error("blocked"))}},setTimeout,clearTimeout};
  assert.equal(await storageUsageMiB(env),null);
  assert.deepEqual(await collectDeviceHealth(env),{frames:null,storageMiB:null,documentMs:null});
  assert.equal(documentReadyMs({performance:{getEntriesByType:()=>[{domInteractive:123.6}]}}),124);
  assert.equal(await storageUsageMiB({...env,navigator:{storage:{estimate:async()=>({usage:1572864})}}}),1.5);
});
test("report is local and names what metrics do not measure",()=>{
  const text=formatDeviceHealth({frames:{p95:17,max:25,samples:40},documentMs:200,storageMiB:2}).join("\n");
  assert.match(text,/17 ms/);assert.match(text,/no mide la apertura de chats/);assert.match(text,/no el tamaño de la APK/);
  const source=readFileSync(new URL("../klk-device-health.mjs",import.meta.url),"utf8");
  assert.doesNotMatch(source,/\b(fetch|sendBeacon|XMLHttpRequest|localStorage|indexedDB)\s*[.(]/);
  const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
  const sw=readFileSync(new URL("../sw.js",import.meta.url),"utf8");
  assert.match(html,/import\("\.\/klk-device-health\.mjs\?v=1"\)/);
  assert.match(sw,/\.\/klk-device-health\.mjs\?v=1/);
});
