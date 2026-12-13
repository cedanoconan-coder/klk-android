import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../status-camera-effects.js',import.meta.url),'utf8');
new vm.Script(source);
const start=source.indexOf(' function klkPhysicalAngle('),end=source.indexOf(' function init(){',start);
assert.ok(start>=0&&end>start);
const {klkPhysicalAngle:angle,klkLandscapePlan:plan,klkPaintRecordingFrame:paint}=vm.runInNewContext(source.slice(start,end)+';({klkPhysicalAngle,klkLandscapePlan,klkPaintRecordingFrame})');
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
