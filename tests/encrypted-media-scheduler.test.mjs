import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
const start=html.indexOf("function klkRequestEncryptedRecovery()"),end=html.indexOf("async function klkGetMediaRecoveryController()",start);
assert.ok(start>=0&&end>start);
const create=new Function(`let klkMediaRecoveryPreview=true,klkRecoveryEpoch=1,klkRecoveryRequestedEpoch=null,klkRecoveryRunning=false,sending=false,klkRecoveryTimer=null,callbacks=[],runs=0;
const setTimeout=fn=>{callbacks.push(fn);return callbacks.length;};
const klkRunEncryptedRecovery=()=>{runs++;};
${html.slice(start,end)}
return {request:klkRequestEncryptedRecovery,drain:klkDrainEncryptedRecovery,busy:v=>sending=v,recovering:v=>klkRecoveryRunning=v,epoch:v=>klkRecoveryEpoch=v,flush:()=>callbacks.shift()?.(),runs:()=>runs,pending:()=>callbacks.length,preview:v=>klkMediaRecoveryPreview=v};`);
test("reconnection during an upload is deferred rather than lost",()=>{const h=create();h.busy(true);h.request();assert.equal(h.pending(),0);h.busy(false);h.drain();h.flush();assert.equal(h.runs(),1);});
test("repeated reconnection requests are coalesced",()=>{const h=create();h.request();h.request();assert.equal(h.pending(),1);h.flush();assert.equal(h.runs(),1);});
test("a stale chat or account epoch cannot trigger recovery",()=>{const h=create();h.request();h.epoch(2);h.flush();assert.equal(h.runs(),0);});
test("request during recovery is retained",()=>{const h=create();h.recovering(true);h.request();h.recovering(false);h.drain();h.flush();assert.equal(h.runs(),1);});
test("upload beginning before timer fires postpones recovery",()=>{const h=create();h.request();h.busy(true);h.flush();assert.equal(h.runs(),0);h.busy(false);h.drain();h.flush();assert.equal(h.runs(),1);});
test("production mode does not schedule experimental recovery",()=>{const h=create();h.preview(false);h.request();h.drain();assert.equal(h.pending(),0);assert.equal(h.runs(),0);});
