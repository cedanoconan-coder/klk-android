import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
test("compact composer switches controls without changing send and recording guards",()=>{
 const start=html.indexOf("function syncComposerMode(){"),end=html.indexOf('$("message").addEventListener("input",syncComposerMode)',start);
 assert.ok(start>=0&&end>start);
 const run=new Function("assert",`
 const composer={dataset:{}},field={value:"",closest:()=>composer};
 const controls={message:field,send:{setAttribute(k,v){this[k]=v}},pickPhoto:{},takePhoto:{},recordAudio:{}};
 const $=id=>controls[id];let sending=false,klkTextSending=false,resizes=0;
 const klkResizeComposer=()=>resizes++,klkRefreshVoiceRetry=()=>{};
 `+html.slice(start,end)+`
 syncComposerMode();assert.equal(composer.dataset.klkText,"0");assert.equal(controls.send.disabled,true);assert.equal(controls.recordAudio.disabled,false);
 field.value=" Hola ";syncComposerMode();assert.equal(composer.dataset.klkText,"1");assert.equal(controls.send.disabled,false);assert.equal(controls.recordAudio.disabled,true);
 klkTextSending=true;syncComposerMode();assert.equal(controls.send.disabled,true);assert.equal(composer.dataset.klkText,"1");
 klkTextSending=false;field.value="  ";syncComposerMode();assert.equal(composer.dataset.klkText,"0");assert.equal(controls.recordAudio.disabled,false);
 sending=true;syncComposerMode();assert.equal(controls.recordAudio.disabled,true);assert.equal(resizes,5);
 `);run(assert);
 assert.ok(html.includes('data-klk-text="0"] #send{display:none!important}'));
 assert.ok(html.includes(':not(:has(#recordAudio.recording,#voiceTimer:not([hidden]))) #recordAudio'));
 assert.ok(html.includes('env(safe-area-inset-bottom,0px)'));
});
