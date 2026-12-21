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

});

test('the offline shell precaches the scripts referenced by the app',()=>{
 for(const file of ['klk-language','bible']){
  const url=html.match(new RegExp('src="\\./('+file+'\\.js\\?v=[^"]+)"'))?.[1];
  assert.ok(url);
  assert.ok(sw.includes('"./'+url+'"'));
 }
});

test('status camera opens target lens before enumerating and does not await mic',()=>{
 const start=status.slice(status.indexOf('async function start(){'),status.indexOf('function resetFaceTracker()'));
 assert.match(start,/const attempts=\[\{facingMode:\{exact:desired\}\},null\]/);
 assert.ok(start.indexOf('if(!constraint)')<start.indexOf('enumerateDevices()'));
 assert.match(start,/attachCameraAudio\(source\)/);
 assert.match(start,/ensureCameraAudio\(\);/);
 assert.doesNotMatch(start,/await ensureCameraAudio|audio:\{echoCancellation/);
});
test('status lens flip reuses audio and closes late microphone requests',async()=>{
 const source=status.slice(status.indexOf('let cameraAudio=null'),status.indexOf('function cameraDeadline'));
 let stopped=0,requested=0,resolveMic;
 const track={readyState:'live',stop(){stopped++;this.readyState='ended'}};
 const late={getAudioTracks:()=>[track],getTracks:()=>[track]};
 const media={getUserMedia(){requested++;return new Promise(resolve=>{resolveMic=resolve})}};
 const run=new Function('navigator','cameraDeadline', 'let stream=null,closed=false;'+source+';return {ensureCameraAudio,releaseCameraAudio,attachCameraAudio,setStream(v){stream=v},getAudio:()=>cameraAudio};')({mediaDevices:media},p=>p);
 const tracks=[], first={getAudioTracks:()=>tracks,addTrack:t=>tracks.push(t)};
 run.setStream(first);run.ensureCameraAudio();run.ensureCameraAudio();
 assert.equal(requested,1);resolveMic(late);await new Promise(resolve=>setTimeout(resolve,0));
 assert.deepEqual(tracks,[track]);
 const secondTracks=[],second={getAudioTracks:()=>secondTracks,addTrack:t=>secondTracks.push(t)};
 run.setStream(second);run.attachCameraAudio(second);run.ensureCameraAudio();assert.deepEqual(secondTracks,[track]);assert.equal(requested,1);
 run.releaseCameraAudio();assert.equal(stopped,1);run.ensureCameraAudio();run.releaseCameraAudio();resolveMic(late);await new Promise(resolve=>setTimeout(resolve,0));assert.equal(stopped,2);assert.equal(run.getAudio(),null);
 assert.match(status,/keepAudio&&track===cameraAudio\)stream\.removeTrack\(track\)/);
});

test('editor opens exactly one tool and clears touch state on switching',()=>{
 const source=html.slice(html.indexOf('let activeTool='),html.indexOf('for(const option of filterSelect.options)'));
 const run=new Function(`const filterChips={},emojiChips={},overlayText={blur(){},focus(){}},touches=new Map(),buttons=new Map();let drawing=false,pinchStart=null,dragStart=null,stickerPickerEpoch=0;const openStickerPicker=async()=>{};const document={createElement:()=>({style:{},setAttribute(){},append(){}})};const modal={append(){},addEventListener(){},querySelector(name){if(!buttons.has(name))buttons.set(name,{setAttribute(k,v){this[k]=v}});return buttons.get(name)}};`+source+`;return {setEditorTool,selectEditorTool,state:()=>({activeTool,drawing,filter:!filterChips.hidden,emoji:!emojiChips.hidden,text:!overlayText.hidden})};`)();
 run.setEditorTool('filter');assert.deepEqual(run.state(),{activeTool:'filter',drawing:false,filter:true,emoji:false,text:false});
 run.selectEditorTool('emoji');assert.deepEqual(run.state(),{activeTool:'emoji',drawing:false,filter:false,emoji:true,text:false});
 run.selectEditorTool('text');assert.deepEqual(run.state(),{activeTool:'text',drawing:false,filter:false,emoji:false,text:true});
 run.setEditorTool('draw',false);assert.deepEqual(run.state(),{activeTool:'draw',drawing:true,filter:false,emoji:false,text:false});
 run.setEditorTool();assert.deepEqual(run.state(),{activeTool:'',drawing:false,filter:false,emoji:false,text:false});
 assert.match(html,/if\(sticker\)\{sticker\.x=x;sticker\.y=y\}/);
 assert.match(html,/it\.textX\?\?\.5/);
 assert.match(html,/stickers\.push\(\{\.\.\.sticker,x:\.8-offset,y:\.2\+offset,scale:1\}\)/);
});
