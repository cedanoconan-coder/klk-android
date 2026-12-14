import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../calls.js',import.meta.url),'utf8');
const start=source.indexOf(' async function klkOpenCallCamera('),end=source.indexOf(' const klkVideoStage=',start);
assert.ok(start>=0&&end>start);
function harness(fail=false,off=false){
 const events=[],requests=[],button={disabled:false,addEventListener(_type,fn){this.click=fn}},status={},preview={};
 const make=(facing,kind='video')=>({kind,enabled:true,readyState:'live',getSettings(){return {facingMode:facing,deviceId:facing}},stop(){this.readyState='ended';events.push('stop:'+kind+':'+facing)}});
 const old=make('user'),audio=make('mic','audio'),tracks=[old,audio];
 const stream={getVideoTracks:()=>tracks.filter(t=>t.kind==='video'),removeTrack(t){tracks.splice(tracks.indexOf(t),1)},addTrack(t){tracks.push(t)}};
 const sender={track:old,async replaceTrack(t){events.push('replace:'+t.getSettings().facingMode);this.track=t}};
 const connection={getSenders:()=>[sender]};
 const navigator={mediaDevices:{async getUserMedia(c){assert.equal(c.audio,false);assert.equal(old.readyState,'ended');const facing=c.video.facingMode?.exact||c.video.facingMode?.ideal||c.video.deviceId?.exact;requests.push(facing);if(fail&&facing==='environment')throw Object.assign(Error('busy'),{name:'NotReadableError'});const track=make(facing);return {getVideoTracks:()=>[track],getTracks:()=>[track]}}}};
 const setup=new Function('$','navigator','stream','connection','off','setTimeout','console',`let localStream=stream,peer=connection,callMode="video",cameraFacingMode="user",cameraOff=off,cameraSwitchOperation=null;function klkCallVideoConstraints(){return {width:{ideal:1280}}}async function klkTuneCallVideo(){}async function klkTuneCallSender(){}function klkUpdateMirrorPreview(){}`+source.slice(start,end)+';return {cancel(){cameraSwitchOperation=null;peer=null;localStream=null;$("switchCameraCall").disabled=false},facing:()=>cameraFacingMode}');
 const state=setup(id=>id==='switchCameraCall'?button:id==='callStatus'?status:preview,navigator,stream,connection,off,fn=>fn(),{warn(){}});
 return {events,requests,button,status,preview,old,audio,tracks,sender,state};
}
test('releases video before opening opposite lens and preserves live audio',async()=>{const h=harness();await h.button.click();assert.deepEqual(h.requests,['environment']);assert.equal(h.audio.readyState,'live');assert.equal(h.sender.track.getSettings().facingMode,'environment');assert.equal(h.button.disabled,false);assert.equal(h.state.facing(),'environment');assert.equal(h.preview.srcObject.getVideoTracks()[0],h.sender.track)});
test('recovers original lens after all target attempts fail',async()=>{const h=harness(true);await h.button.click();assert.deepEqual(h.requests,['environment','environment','environment','user']);assert.equal(h.sender.track.readyState,'live');assert.equal(h.state.facing(),'user');assert.equal(h.audio.readyState,'live');assert.match(h.status.textContent,/recuperó/);assert.equal(h.button.disabled,false)});
test('keeps video disabled when switching with camera off',async()=>{const h=harness(false,true);await h.button.click();assert.equal(h.sender.track.enabled,false);assert.equal(h.audio.readyState,'live')});
test('does not open a new camera after hangup while releasing lens',async()=>{const h=harness();const pending=h.button.click();h.state.cancel();await pending;assert.deepEqual(h.requests,[]);assert.equal(h.button.disabled,false)});
