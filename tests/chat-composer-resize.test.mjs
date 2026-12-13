import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
test("composer coalesces resize requests outside observer delivery and preserves height bounds",()=>{
 const start=html.indexOf("let klkComposerResizeFrame=0;"),end=html.indexOf("function syncComposerMode(){",start);
 assert.ok(start>=0&&end>start);
 const callbacks=[],writes=[];
 const field={clientWidth:200,offsetWidth:200,clientHeight:40,scrollHeight:100,scrollTop:0,style:{setProperty(...a){writes.push(a);if(a[0]==="height"&&a[1]!=="auto")field.clientHeight=parseFloat(a[1]);}}};
 const messages={scrollHeight:200,scrollTop:100,clientHeight:100};
 const context=vm.createContext({$:id=>id==="message"?field:messages,requestAnimationFrame:fn=>{callbacks.push(fn);return callbacks.length;},getComputedStyle:()=>({borderTopWidth:"0px",borderBottomWidth:"0px",minHeight:"40px",maxHeight:"136px"})});
 const schedule=vm.runInContext(html.slice(start,end)+";klkScheduleComposerResize",context);
 schedule();schedule();assert.equal(callbacks.length,1);assert.equal(writes.length,0);
 callbacks.shift()();assert.equal(field.clientHeight,100);
 field.scrollHeight=250;schedule();callbacks.shift()();assert.equal(field.clientHeight,136);assert.equal(field.style.overflowY,"auto");
 field.scrollHeight=22;schedule();callbacks.shift()();assert.equal(field.clientHeight,40);assert.equal(field.style.overflowY,"hidden");
});
test("observer tracks stable width and schedules layout changes",()=>{
 assert.match(html,/new ResizeObserver\(\(\)=>\{[\s\S]*?const width=\$\("message"\)\.offsetWidth;[\s\S]*?klkScheduleComposerResize\(\);/);
 assert.ok(html.includes('<textarea id="message"'));
 assert.ok(html.includes('id="klk-chat-keyboard-controller"'));
});
