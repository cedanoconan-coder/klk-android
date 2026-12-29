import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const start = html.indexOf(" function klkCubeReduced(");
const end = html.indexOf(" let klkViewerIndex=0,", start);
assert.ok(start >= 0 && end > start);
function scenario({direction=1,reduced=false,expires=10000,connected=true,unsupported=false,localReduced=false,wrongAccount=false}={}) {
  const calls=[];
  let removed=0, canceled=0;
  const animate=(frames,options)=>{
    calls.push({frames,options});
    return {finished:Promise.resolve(),cancel(){canceled++}};
  };
  const incoming={animate:unsupported?undefined:animate,getBoundingClientRect:()=>({width:400})};
  const retained={isConnected:connected,dataset:{klkExpiresAt:String(Date.now()+expires),klkViewerUid:wrongAccount?"other":"test-user"},animate,remove(){removed++}};
  const context=vm.createContext({window:{auth:{currentUser:{uid:"test-user"}},localStorage:{getItem:()=>JSON.stringify({reduceMotion:localReduced})},matchMedia:()=>({matches:reduced})}});
  const transition=vm.runInContext(html.slice(start,end)+";klkFlowStoryTransition",context);
  transition({closest:()=>incoming},retained,direction);
  return {calls,counts:()=>({removed,canceled})};
}
test("Flow 3D mirrors the transition when navigating backward and cleans up",async()=>{
  for(const direction of [1,-1]){
    const {calls,counts}=scenario({direction});
    assert.equal(calls.length,2);
    assert.ok(calls[0].frames[0].transform.includes("rotateY("+direction*90+"deg)"));
    assert.ok(calls[1].frames[1].transform.includes("rotateY("+(-direction*90)+"deg)"));
    assert.equal(calls[0].options.duration,280);
    await Promise.resolve();
    assert.deepEqual(counts(),{removed:1,canceled:2});
  }
});
test("Flow 3D skips motion on reduced-motion, expiration, unsupported animation and non-navigation",()=>{
  for(const options of [{reduced:true},{localReduced:true},{expires:100},{connected:false},{unsupported:true},{wrongAccount:true},{direction:0}]){
    const {calls,counts}=scenario(options);
    assert.equal(calls.length,0);
    assert.deepEqual(counts(),{removed:1,canceled:0});
  }
});
test("tap stays on the same contact, swipe passes a cube direction and quoted entry stays direct",()=>{
  assert.ok(html.includes('klkAdjacentStoryIndex(klkViewerIndex,direction,"contact")'));
  assert.ok(html.includes('klkAdjacentStoryIndex(klkViewerIndex,direction,"other")'));
  assert.ok(html.includes("void renderViewerAt(index);"));
  assert.ok(html.includes("void renderViewerAt(index,direction)"));
  assert.ok(html.includes("renderViewerAt(next,1)"));
  assert.ok(html.includes("currentStatuses=[item];await renderViewerAt(0)"));
});

test("profile depth is scoped to the story viewer and only enters for a new owner or direct open",()=>{
  assert.ok(html.includes('if(!direction||priorAvatarOwner!==item.uid)'));
  assert.ok(html.includes('header.dataset.avatarOwner=item.uid'));
  assert.ok(html.includes('#statusViewer:not(.klkViewsDesign) .klkStoryAvatarEnter'));
  assert.ok(html.includes('@media(prefers-reduced-motion:reduce){#statusViewer:not(.klkViewsDesign) .klkStoryAvatarEnter{animation:none!important}}'));
});

test("cube moves the complete face with a shared radius, retaining a noninteractive outgoing face",async()=>{
  const {calls}=scenario();
  for(const call of calls) for(const frame of call.frames){
    assert.ok(frame.transform.includes("translateZ(-200px)"));
    assert.ok(frame.transform.endsWith("translateZ(200px)"));
  }
  assert.ok(html.includes('stage.closest("[data-klk-live-face]")'));
  assert.ok(html.includes('snapshot.inert=true'));
  assert.ok(html.includes('snapshot.querySelectorAll("[id]").forEach(n=>n.removeAttribute("id"))'));
  assert.ok(html.includes('viewerRoot.append(retained)'));
  assert.ok(html.includes('klkStatusContent.addEventListener("pointermove"'));
  assert.ok(html.includes('g.face?.style.removeProperty("transform")'));
});


test("status navigation distinguishes contacts and skips expired stories",()=>{
 const start=html.indexOf(" function klkAdjacentStoryIndex("),end=html.indexOf(" function klkStoryVideoFrame(",start);
 assert.ok(start>=0&&end>start);
 const currentStatuses=[{uid:"a",live:true},{uid:"a",live:true},{uid:"b",live:false},{uid:"b",live:true},{uid:"c",live:true}];
 const adjacent=vm.runInNewContext(html.slice(start,end)+";klkAdjacentStoryIndex",{currentStatuses,klkStatusLive:item=>item.live});
 assert.equal(adjacent(0,1,"contact"),1);
 assert.equal(adjacent(1,1,"contact"),-1);
 assert.equal(adjacent(0,1,"other"),3);
 assert.equal(adjacent(3,-1,"other"),1);
 assert.equal(adjacent(3,1,"other"),4);
 assert.equal(adjacent(4,1,"other"),-1);
});

test("drag renders the next real story on an inert second face without marking it seen",()=>{
 const start=html.indexOf(" function klkPaintStoryDrag("),end=html.indexOf(" function klkNextStory(",start);
 const drag=html.slice(start,end);
 assert.ok(drag.includes("currentStatuses[index]"));
 assert.ok(drag.includes("stage.append(media)"));
 assert.ok(drag.includes("preview.inert=true"));
 assert.ok(drag.includes("g.angle+direction*90"));
 assert.ok(drag.includes("owner!==g.owner"));
 assert.ok(drag.includes("g.previewExpiry=setTimeout"));
 assert.ok(!drag.includes("klkMarkStorySeen"));
 assert.ok(html.includes("klkDropStoryDrag(g);if(g.epoch!==klkViewerEpoch)"));
});

test("video drag faces use decoded pixels instead of a native video element",()=>{
 const start=html.indexOf(" function klkStoryVideoFrame("),end=html.indexOf(" function klkPaintStoryDrag(",start);
 assert.ok(start>=0&&end>start);
 const draws=[];let fail=false;
 const document={createElement(tag){assert.equal(tag,"canvas");return {style:{},getContext(){return {drawImage(...args){if(fail)throw Error("frame unavailable");draws.push(args)}}}}}};
 const frame=vm.runInNewContext(html.slice(start,end)+";klkStoryVideoFrame",{document});
 const video={readyState:2,videoWidth:1920,videoHeight:1080,seeking:false};
 assert.equal(frame({...video,readyState:1}),null);
 assert.equal(frame({...video,seeking:true}),null);
 assert.equal(frame({...video,videoWidth:0}),null);
 const canvas=frame(video);
 assert.equal(canvas.width,1280);assert.equal(canvas.height,720);
 assert.deepEqual(draws[0],[video,0,0,1280,720]);
 fail=true;assert.equal(frame(video),null);
 const drag=html.slice(end,html.indexOf(" function klkNextStory(",end));
 assert.ok(drag.includes("media=klkStoryVideoFrame(media);if(!media)return;"));
 assert.ok(drag.includes("stage.append(media)"));
});

test("all native videos receive a neutral poster without replacing authored thumbnails",()=>{
 const start=html.indexOf('<script id="klk-video-poster-policy">'),end=html.indexOf("</script>",start);
 assert.ok(start>=0&&end>start);
 const callbacks={},window={},doc={documentElement:{},querySelectorAll:()=>[],addEventListener:(event,cb)=>callbacks[event]=cb};
 let observer;
 class MutationObserver{constructor(fn){observer=fn}observe(){}}
 vm.runInNewContext(html.slice(html.indexOf(">",start)+1,end),{window,document:doc,MutationObserver});
 function video(initial){
  let poster=initial;const events={};return {tagName:"VIDEO",nodeType:1,events,getAttribute:()=>poster,setAttribute:(_,value)=>poster=value,addEventListener:(name,fn)=>events[name]=fn,querySelectorAll:()=>[]};
 }
 const plain=video(null),custom=video("real-thumbnail.jpg");
 window.klkPrepareVideo(plain);assert.match(plain.getAttribute("poster"),/^data:image\/svg\+xml,/);
 window.klkPrepareVideo(custom);assert.equal(custom.getAttribute("poster"),"real-thumbnail.jpg");
 const dynamic=video(null);observer([{type:"childList",addedNodes:[dynamic]}]);assert.equal(dynamic.getAttribute("poster"),plain.getAttribute("poster"));
 const lazy=video(null);callbacks.loadstart({target:lazy});assert.equal(lazy.getAttribute("poster"),plain.getAttribute("poster"));
 assert.ok(html.includes("canvas=klkStoryVideoFrame(media);if(!canvas)return null;"));
 assert.ok(html.includes('video::-webkit-media-controls-overlay-play-button'));
});

test("photo policy hides pending and failed native artwork, then reveals real images",()=>{
 const start=html.indexOf('<script id="klk-photo-display-policy">'),end=html.indexOf("</script>",start);
 assert.ok(start>=0&&end>start);
 const callbacks={},doc={documentElement:{},querySelectorAll:()=>[],addEventListener:(event,cb)=>callbacks[event]=cb};
 let observer;
 class MutationObserver{constructor(fn){observer=fn}observe(){}}
 vm.runInNewContext(html.slice(html.indexOf(">",start)+1,end),{document:doc,MutationObserver});
 const img={tagName:"IMG",nodeType:1,dataset:{},complete:false,naturalWidth:0,getAttribute:name=>name==="src"?"photo.jpg":null,querySelectorAll:()=>[]};
 observer([{type:"childList",addedNodes:[img]}]);assert.equal(img.dataset.klkPhotoState,"pending");
 img.complete=true;callbacks.error({target:img});assert.equal(img.dataset.klkPhotoState,"error");
 img.complete=false;observer([{type:"attributes",target:img}]);assert.equal(img.dataset.klkPhotoState,"pending");
 img.complete=true;img.naturalWidth=800;callbacks.load({target:img});assert.equal(img.dataset.klkPhotoState,"ready");
 assert.ok(html.includes('img[data-klk-photo-state="pending"],img[data-klk-photo-state="error"]{opacity:0!important}'));
});

test("video editor validates a real trim range and preserves original files without edits",()=>{
 const start=html.indexOf('<script id="klk-status-video-export">'),end=html.indexOf("</script>",start);
 assert.ok(start>=0&&end>start);
 const window={};
 vm.runInNewContext(html.slice(html.indexOf(">",start)+1,end),{window});
 const plan=window.klkStatusVideoEditPlan;
 assert.equal(plan(90,10,35).start,10);assert.equal(plan(90,10,35).end,35);
 for(const args of [[90,0,61],[10,0,11],[10,5,5],[10,-1,5],[Infinity,0,5]])assert.throws(()=>plan(...args));
 assert.ok(html.includes("source.connect(destination);destination.stream.getAudioTracks().forEach(track=>stream.addTrack(track))"));
 assert.ok(html.includes("file=await window.klkExportStatusVideo(it,paint,editorLimit())"));
 assert.ok(html.includes("const editorLimit=()=>chatSession?90:60"));
 assert.ok(html.includes("if(editor.dataset.media==='video')return;"));
 const camera=readFileSync(new URL("../status-camera-effects.js",import.meta.url),"utf8");
 assert.ok(camera.includes("inputText.value=caption;attach(file);};"));
 assert.ok(!camera.includes("attach(file);document.getElementById('publishStatus')?.click();"));
});

test("basic stickers have lightweight 3D replay without bubbles or changes to message payloads",()=>{
 const start=html.indexOf('<style id="klk-basic-stickers-3d-clean">'),end=html.indexOf("</style>",start),css=html.slice(start,end);
 assert.ok(start>=0&&end>start);
 assert.ok(css.includes("@keyframes klkBasicStickerPop"));
 assert.ok(css.includes("background:transparent!important;border:0!important"));
 assert.ok(css.includes("rotateY(-24deg)"));
 assert.ok(css.includes("prefers-reduced-motion:reduce"));
 assert.ok(html.includes('const stickerPayload={type:"sticker",text:sticker}'));
 const jsStart=html.indexOf('<script id="klk-basic-sticker-replay">'),jsEnd=html.indexOf("</script>",jsStart);
 const handler=html.slice(html.indexOf(">",jsStart)+1,jsEnd);
 let listener,plays=0,cancels=0,reduced=false;
 const document={addEventListener:(event,fn)=>{listener=fn}};
 const sticker={querySelector:()=>null,animate:()=>{plays++;return {cancel:()=>{cancels++}}}};
 vm.runInNewContext(handler,{document,localStorage:{getItem:()=>JSON.stringify({reduceMotion:reduced})},window:{matchMedia:()=>({matches:false})}});
 const event={target:{closest:()=>sticker}};
 listener(event);listener(event);assert.equal(plays,2);assert.equal(cancels,1);
 reduced=true;listener(event);assert.equal(plays,2);
});

test("final status preview is local and allows returning to the editor before publishing",()=>{
 const start=html.indexOf(" // Review actual local output"),end=html.indexOf(' let statusAudience=',start);
 assert.ok(start>=0&&end>start);
 const review=html.slice(start,end);
 assert.ok(review.includes('URL.createObjectURL(file)'));
 assert.ok(review.includes('URL.revokeObjectURL(reviewUrl)'));
 assert.ok(review.includes('video.controls=true'));
 assert.ok(review.includes('reviewBack.onclick=()=>{dismissFinalReview();window.klkReopenStatusEditor?.();}'));
 assert.ok(review.includes('reviewPublish.disabled=true'));
 assert.ok(review.includes('void openPrivacy(true)'));
 assert.ok(!review.includes('void publish('));
 assert.ok(html.includes('if(files.length){openFinalReview(files);return;}if(statusReplacement){publishReplacement();return;}void openPrivacy(true)'));
 assert.ok(html.includes('if(now){dismissFinalReview();void publish({mode,audience});}'));
 assert.ok(html.includes("window.klkReopenStatusEditor=()=>{if(chatSession||!items.length)return;"));
 const back=readFileSync(new URL("../android-back-navigation.js",import.meta.url),"utf8");
 assert.ok(back.includes('#klkFinalStatusReview:not([hidden]) #klkFinalStatusBack'));
});

test("video preview and editor reject foreign or executable URLs and preserve local blob playback",()=>{
 const previewStart=html.indexOf("   const localUrl=new URL(reviewUrl);");
 const previewEnd=html.indexOf("   window.klkPrepareVideo?.(video);",previewStart);
 const editorStart=html.indexOf(" const localUrl=new URL(url);");
 const editorEnd=html.indexOf(" window.klkPrepareVideo?.(element);",editorStart);
 assert.ok(previewStart>=0&&previewEnd>previewStart&&editorStart>=0&&editorEnd>editorStart);
 const location={origin:"https://localhost"};
 const preview=vm.runInNewContext("(reviewUrl,video,reviewCaption)=>{"+html.slice(previewStart,previewEnd)+"}",{URL,location});
 const editor=vm.runInNewContext("(url,element,bad)=>{"+html.slice(editorStart,editorEnd)+"}",{URL,location});
 const local="blob:https://localhost/9e2b0eae-4337-4763-997f-69edbbd2c7a1";
 const video={},element={},caption={hidden:true};let failures=0;
 preview(local,video,caption);editor(local,element,()=>failures++);
 assert.equal(video.src,local);assert.equal(element.src,local);
 for(const invalid of ["https://localhost/video.mp4","blob:https://other.example/id","javascript:alert(1)"]){
  const v={},e={},feedback={hidden:true};
  preview(invalid,v,feedback);editor(invalid,e,()=>failures++);
  assert.equal(v.src,undefined);assert.equal(e.src,undefined);assert.equal(feedback.hidden,false);
 }
 assert.equal(failures,3);
});

test("replacing a status photo commits the new photo and removes the old one together",async()=>{
 const start=html.indexOf("     await window.db.runTransaction(async transaction=>{");
 const end=html.indexOf("    }else if(restricted){",start);
 assert.ok(start>=0&&end>start);
 const data={uid:"owner",type:"image",storagePath:"new-photo"};
 const previous={uid:"owner",type:"image",audienceMode:"only",audienceUids:["contact"],musicName:"Original"};
 const replacement={id:"old-photo"};
 const mutations=[];
 const transaction={
  get:async()=>({data:()=>previous}),
  set:(ref,payload)=>mutations.push([ref,{...payload}]),
  delete:ref=>mutations.push([ref])
 };
 const scope={
  window:{db:{runTransaction:callback=>callback(transaction)},auth:{currentUser:{uid:"owner"}}},
  user:{uid:"owner"},replacement,statusReplacement:replacement,klkStatusLive:()=>true,
  data,restricted:true,music:null,original:"old-photo",next:"new-photo"
 };
 const run=()=>vm.runInNewContext("(async()=>{"+html.slice(start,end)+"})()",scope);
 await run();
 assert.deepEqual(mutations,[["new-photo",{...data,audienceMode:"only",audienceUids:["contact"],musicName:"Original"}],["old-photo"]]);
 mutations.length=0;
 scope.statusReplacement=null;
 await assert.rejects(run(),/estado original/);
 assert.equal(mutations.length,0);
});
