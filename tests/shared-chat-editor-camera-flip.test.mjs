import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
const chat=read('chat-camera.js'),status=read('status-camera-effects.js'),html=read('index.html'),engine=read('e2ee-crypto-engine.js'),sw=read('sw.js');
test('camera uses the full shared editor for regular chat media, not documents or video notes',()=>{
 assert.match(chat,/!documentMode\(\)&&mode!=="note"&&typeof window\.klkOpenSharedChatEditor/);
 assert.match(chat,/if\(accepted\)\{close\(\);return;\}/);
 assert.match(chat,/if\(!sameChat\(\)\)throw Error/);
 assert.match(html,/chatSession\?90:60/);
 assert.match(html,/await session\.send\(output\[0\],captions\.get\(output\[0\]\)/);
 assert.match(html,/chatSession\|\|editorLoading\|\|items\.length/);
 assert.match(html,/if\(!session\)\{input\.value='';window\.klkStatusEditedFiles/);
});
test('rotation coalesces redraws and uses dedicated accessible SVG controls',()=>{
 assert.match(html,/it\.turn=\(it\.turn\+1\)%4;queueDraw\(\);return/);
 assert.match(html,/aria-label="Girar 90 grados"[^>]*><svg/);
 for(const src of [chat,status])assert.match(src,/aria-label="Cambiar cámara"><svg/);
});
test('failed chat lens switch recovers previous facing and reenables control',async()=>{
 const start=chat.indexOf('async function switchCamera(){'),end=chat.indexOf('async function toggleFlash()',start);
 assert.ok(start>=0&&end>start);
 const run=new Function(`let overlay={classList:{contains:()=>!!stream}},stream={},facing="environment",captureBusy=false,cameraBusy=false,pendingPhoto=null,recorder=null,recordPending=null,holdPointer=null;const calls=[],button={disabled:false,setAttribute(){},removeAttribute(){}};const $=()=>button;async function startStream(){calls.push(facing);stream=calls.length===1?null:{};}`+chat.slice(start,end)+';return async()=>{await switchCamera();return {calls,facing,disabled:button.disabled}}')();
 assert.deepEqual(await run(),{calls:['user','environment'],facing:'environment',disabled:false});
 assert.match(status,/if\(closed\|\|cameraEpoch!==attempt\)return;front=previous/);
});
test('captions use encrypted attachment payload and safe DOM text, not public fields',()=>{
 assert.match(engine,/caption: metadata\.caption\.trim\(\)\.slice\(0, 500\)/);
 assert.match(engine,/caption: payload\.caption\.slice\(0, 500\)/);
 assert.match(html,/mimeType,duration:durationSeconds,caption/);
 assert.match(html,/caption:decrypted\.metadata\.caption\|\|""/);
 assert.match(html,/caption\.textContent=data\.caption/);
 assert.match(sw,/klk-shell-immersive-camera-v2/);
});
