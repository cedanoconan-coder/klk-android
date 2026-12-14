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

test("approved chat layout preserves text sizing, existing handlers and one visible action",()=>{
 assert.match(html,/item\.className="msg mine klkCompactText"/);
 assert.match(html,/item\.classList\.add\("klkCompactText"\)/);
 assert.match(html,/classList\.toggle\("klkComposerHasText",hasText\)/);
 assert.match(html,/\.composer:not\(\.klkComposerHasText\) #send\{display:none!important\}/);
 assert.match(html,/\.composer\.klkComposerHasText:not\(:has\(#recordAudio\.recording\)\) #recordAudio\{display:none!important\}/);
 assert.match(html,/\.composer:has\(#recordAudio\.recording\) #send\{display:none!important\}/);
 for(const id of ["stickersToggle","pickPhoto","takePhoto","message","send","recordAudio"])assert.equal(html.split('id="'+id+'"').length,2);
 assert.match(html,/<div class="messageInputShell">\s*<button id="stickersToggle"/);
 assert.match(html,/\.klkCompactText>\.messageMeta\{[^}]*position:static!important/);
 assert.match(html,/var\(--klk-chat-text-size,15px\)/);
});

test("original composer controls remain usable with a draft, but lock during media upload",()=>{
 const start=html.indexOf("function syncComposerMode(){"),end=html.indexOf('$("message").addEventListener("input",syncComposerMode);',start);
 assert.ok(start>=0&&end>start);
 const controls=Object.fromEntries(["pickPhoto","takePhoto","recordAudio","send"].map(id=>[id,{disabled:false,setAttribute(key,value){this[key]=value;}}]));
 controls.message={value:"",closest(){return {classList:{toggle(){}}};}};
 const context=vm.createContext({$:id=>controls[id],sending:false,klkTextSending:false,klkResizeComposer(){},klkRefreshVoiceRetry(){}});
 const sync=vm.runInContext(html.slice(start,end)+";syncComposerMode",context);
 const state=()=>["pickPhoto","takePhoto","recordAudio","send"].map(id=>controls[id].disabled);
 sync();assert.deepEqual(state(),[false,false,false,true]);
 controls.message.value="Test draft";sync();assert.deepEqual(state(),[false,false,true,false]);
 context.sending=true;sync();assert.deepEqual(state(),[true,true,true,false]);
 context.sending=false;context.klkTextSending=true;sync();assert.deepEqual(state(),[false,false,true,true]);
 context.klkTextSending=false;controls.message.value="   ";sync();assert.deepEqual(state(),[false,false,false,true]);
});
