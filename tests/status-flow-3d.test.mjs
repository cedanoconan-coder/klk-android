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
test("manual and automatic navigation pass a direction without changing quoted status entry",()=>{
  assert.equal(html.split("renderViewerAt(klkViewerIndex+1,1)").length-1,3);
  assert.ok(html.includes("renderViewerAt(klkViewerIndex-1,-1)"));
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
