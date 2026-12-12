import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const start = html.indexOf(" function klkFlowStoryTransition(");
const end = html.indexOf(" let klkViewerIndex=0,", start);
assert.ok(start >= 0 && end > start);
function scenario({direction=1,reduced=false,expires=10000,connected=true,unsupported=false,mode="fluid"}={}) {
  const calls=[];
  let removed=0, canceled=0;
  const animate=(frames,options)=>{
    calls.push({frames,options});
    return {finished:Promise.resolve(),cancel(){canceled++}};
  };
  const incoming={animate:unsupported?undefined:animate};
  const retained={isConnected:connected,dataset:{klkExpiresAt:String(Date.now()+expires)},animate,remove(){removed++}};
  const context=vm.createContext({window:{document:{documentElement:{dataset:{klk3d:mode}}},matchMedia:()=>({matches:reduced})}});
  const transition=vm.runInContext(html.slice(start,end)+";klkFlowStoryTransition",context);
  transition({querySelector:()=>incoming},retained,direction);
  return {calls,counts:()=>({removed,canceled})};
}
test("Flow 3D mirrors the transition when navigating backward and cleans up",async()=>{
  for(const direction of [1,-1]){
    const {calls,counts}=scenario({direction});
    assert.equal(calls.length,2);
    assert.ok(calls[0].frames[0].transform.includes("rotateY("+direction*52+"deg)"));
    assert.ok(calls[1].frames[1].transform.includes("rotateY("+(-direction*58)+"deg)"));
    assert.equal(calls[0].options.duration,280);
    await Promise.resolve();
    assert.deepEqual(counts(),{removed:1,canceled:2});
  }
});
test("Flow 3D skips motion on reduced-motion, expiration, unsupported animation and non-navigation",()=>{
  for(const options of [{reduced:true},{expires:100},{connected:false},{unsupported:true},{direction:0}]){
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

test("experience modes control Flow 3D duration and disable unnecessary motion",async()=>{
  for(const [mode,duration] of [["classic",0],["battery",0],["fluid",280],["future",320]]){
    const {calls,counts}=scenario({mode});
    assert.equal(calls.length,duration?2:0);
    if(duration)assert.equal(calls[0].options.duration,duration);
    await Promise.resolve();
    assert.equal(counts().removed,1);
  }
});
test("photo wallpapers and pinch gestures remain independent of the new effects",()=>{
  assert.ok(html.includes('String(!blob&&choiceId==="depth")'));
  assert.ok(html.includes('cancelPhotoFlow();e.preventDefault()'));
  assert.ok(html.includes('["setting3DExperience","experience3D"]'));
});
