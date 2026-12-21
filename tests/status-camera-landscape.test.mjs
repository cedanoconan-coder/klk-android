import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../status-camera-effects.js',import.meta.url),'utf8');
new vm.Script(source);
const start=source.indexOf(' function klkPhysicalAngle('),end=source.indexOf(' function init(){',start);
assert.ok(start>=0&&end>start);
const {klkPhysicalAngle:angle,klkLandscapePlan:plan,klkPaintRecordingFrame:paint,klkPhotoPreviewPlan:photoPlan,klkPaintPreviewPhoto:paintPhoto}=vm.runInNewContext(source.slice(start,end)+';({klkPhysicalAngle,klkLandscapePlan,klkPaintRecordingFrame,klkPhotoPreviewPlan,klkPaintPreviewPhoto})');
test('physical orientation detects both landscape directions even when screen is locked',()=>{
 assert.equal(angle(0,85),90);
 assert.equal(angle(0,-85),270);
 assert.equal(angle(85,0),0);
 assert.equal(angle(0,0),null);
 assert.equal(angle(null,85),null);
});
test('landscape frames have stable wide dimensions; portrait remains unchanged',()=>{
 for(const turn of [90,270]){const p=plan(720,1280,turn);assert.equal(p.width,1280);assert.equal(p.height,720);assert.equal(p.angle,turn);}
 const portrait=plan(720,1280,0);assert.equal(portrait.width,720);assert.equal(portrait.height,1280);
 const native=plan(1280,720,90);assert.equal(native.width,1280);assert.equal(native.height,720);
});
test('canvas rotation is encoded in pixels and avoids double rotation of native landscape',()=>{
 const calls=[];
 const ctx={save(){},restore(){},setTransform(){},fillRect(){},translate(){},rotate(a){calls.push(a)},drawImage(...a){calls.push(a)}};
 const target={width:1280,height:720,getContext:()=>ctx};
 const p=plan(720,1280,270);
 paint(target,{width:720,height:1280},p);assert.equal(calls[0],270*Math.PI/180);
 assert.deepEqual(calls[1].slice(1),[-360,-640,720,1280]);
 paint(target,{width:1280,height:720},p);assert.equal(calls[2],0);
});
test('recording retains microphone and uses corrected canvas output',()=>{
 assert.ok(source.includes('recordCanvas.captureStream(24)'));
 assert.ok(source.includes('...stream.getAudioTracks().map(track=>track.clone())'));
 assert.ok(source.includes('klkPaintRecordingFrame(recordCanvas,canvas,recordPlan)'));
});

test('status photo matches the centered portrait preview without stretching',()=>{
 const p=photoPlan(1200,1600,400,800);
 assert.equal(p.sx,200);assert.equal(p.sy,0);
 assert.equal(p.width,800);assert.equal(p.height,1600);
 const wide=photoPlan(1200,1600,800,400);
 assert.equal(wide.sx,0);assert.equal(wide.sy,500);
 assert.equal(wide.width,1200);assert.equal(wide.height,600);
 assert.equal(photoPlan(0,1600,400,800),null);
});
test('front photo bakes in exactly one mirror; rear photo is not mirrored',()=>{
 const calls=[],ctx={translate(...args){calls.push(['translate',...args])},scale(...args){calls.push(['scale',...args])},drawImage(...args){calls.push(['drawImage',...args])}};
 const target={getContext:()=>ctx},src={width:1200,height:1600},p=photoPlan(1200,1600,400,800);
 assert.equal(paintPhoto(target,src,p,true),true);
 assert.deepEqual(calls,[['translate',800,0],['scale',-1,1],['drawImage',src,200,0,800,1600,0,0,800,1600]]);
 calls.length=0;paintPhoto(target,src,p,false);
 assert.deepEqual(calls,[['drawImage',src,200,0,800,1600,0,0,800,1600]]);
 assert.ok(source.includes('klkPaintPreviewPhoto(photo,canvas,plan,mirror)'));
});

test('status capture has no effects controls or face tracker',()=>{
 assert.doesNotMatch(source,/klkEffectCarousel|klkCameraEffects|data-cam="effects"|FaceLandmarker/);
 for(const action of ['shutter','flash','flip'])assert.ok(source.includes('data-cam="'+action+'"'));
});

test('status camera opens, switches lenses, closes, and reopens without effects',async()=>{
 const requested=[],stopped=[],nodes=new Map(),handlers=new Map();
 const node=()=>({
  style:{},classList:{add(){},remove(){}},parentElement:{style:{}},
  getContext:()=>({}),pause(){},play:async()=>{},load(){},removeAttribute(){},setAttribute(){},
  appendChild(){},addEventListener(){},querySelector(selector){
   if(!nodes.has(selector))nodes.set(selector,node());
   return nodes.get(selector);
  }
 });
 const trigger={addEventListener:(type,handler)=>handlers.set(type,handler)};
 const document={
  readyState:'complete',body:node(),head:node(),createElement:node,addEventListener(){},
  getElementById:id=>id==='statusCameraButton'?trigger:id==='statusPhoto'?node():null
 };
 const navigator={mediaDevices:{async getUserMedia({video}){
  if(!video)return {getAudioTracks:()=>[],getTracks:()=>[]};
  const facing=video.facingMode.exact;requested.push(facing);
  const track={getSettings:()=>({facingMode:facing}),stop:()=>stopped.push(facing)};
  return {getTracks:()=>[track],getVideoTracks:()=>[track],getAudioTracks:()=>[]};
 }}};
 vm.runInNewContext(source,{document,navigator,window:{addEventListener(){},removeEventListener(){}},
  setTimeout,clearTimeout,setInterval:()=>1,clearInterval(){},requestAnimationFrame:()=>1,cancelAnimationFrame(){}});
 const open=handlers.get('click'),event={preventDefault(){},stopImmediatePropagation(){}};
 await open(event);
 assert.deepEqual(requested,['user']);
 const flip=nodes.get('[data-cam="flip"]'),close=nodes.get('[data-cam="close"]');
 await flip.onclick({currentTarget:flip});
 close.onclick();
 await open(event);
 close.onclick();
 assert.deepEqual(requested,['user','environment','environment']);
 assert.deepEqual(stopped,requested);
});
