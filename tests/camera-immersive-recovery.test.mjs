import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
const chat=read('chat-camera.js'),status=read('status-camera-effects.js'),html=read('index.html');
for(const [name,source] of [['chat',chat],['status',status]]){
 test(name+' camera timeout releases a late stream',async()=>{
  const start=source.indexOf('function cameraDeadline('),end=source.indexOf('function watchCamera(',start);
  assert.ok(start>=0&&end>start);
  const deadline=new Function(source.slice(start,end)+';return cameraDeadline')();
  let resolve,stopped=false;
  const pending=new Promise(r=>{resolve=r});
  await assert.rejects(deadline(pending,5,stream=>stream.stop()),/no responde/);
  resolve({stop(){stopped=true}});
  await new Promise(r=>setTimeout(r,0));
  assert.equal(stopped,true);
  assert.equal(await deadline(Promise.resolve(42),50),42);
 });
}
test('camera recovery avoids interrupting active recording and review',()=>{
 assert.match(chat,/document\.hidden\|\|pendingPhoto\|\|captureBusy\|\|recorder/);
 assert.match(status,/document\.hidden\|\|cameraOpening\|\|reviewFile\|\|pressed\|\|recorder/);
 assert.match(status,/if\(!active\(\)\)\{candidate\.getTracks\(\)/);
});
test('filters are collapsed at entry and editor media uses full viewport',()=>{
 assert.ok(chat.includes('chips.hidden=true;chips.style.display="none"'));
 assert.match(html,/class="klkFilterChips"[^>]* hidden>/);
 assert.ok(html.includes('id="klk-immersive-editor"'));
 assert.match(html,/\.klkEditPreview\{position:absolute!important;inset:0!important/);
});
test('chat video filter exports with shared audio pipeline and leaves original untouched by default',()=>{
 assert.ok(chat.includes('!isPhoto&&editFilterIndex?await exportFilteredChatVideo(file):file'));
 assert.ok(chat.includes('window.klkExportStatusVideo({img:media,url:pendingPhotoUrl,start:0,end:media.duration},paint,90)'));
 const start=html.indexOf('function plan(duration,start,end,maxSeconds=60)'),end=html.indexOf('window.klkStatusVideoEditPlan=plan;',start);
 assert.ok(start>=0&&end>start);
 const plan=new Function(html.slice(start,end)+';return plan')();
 assert.throws(()=>plan(80,0,80),/60 segundos/);
 assert.deepEqual(plan(80,0,80,90),{start:0,end:80});
 assert.throws(()=>plan(91,0,91,90),/90 segundos/);
 assert.ok(html.includes('destination.stream.getAudioTracks().forEach(track=>stream.addTrack(track))'));
});
