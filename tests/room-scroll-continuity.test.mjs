import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
test("room scroll respects slow gestures and isolates pending frames",()=>{
 const start=html.indexOf("let klkLatestPinned="),end=html.indexOf("function klkCollectRoomView",start);
 assert.ok(start>=0&&end>start);
 const exercise=new Function("assert",`
 let activeConversationId="A",klkMessagesLoadEpoch=1,top=900,writes=0;
 const handlers={},frames=[];
 const pane={clientHeight:100,scrollHeight:1000,style:{},get scrollTop(){return top},set scrollTop(v){top=v;writes++},addEventListener(n,fn){handlers[n]=fn}};
 const document={getElementById:id=>id==="messages"?pane:{classList:{contains:()=>true}}};
 const window={addEventListener(){}},performance={now:()=>100};
 const requestAnimationFrame=fn=>frames.push(fn);
 class MutationObserver{observe(){}}
 const ResizeObserver=undefined;
 `+html.slice(start,end)+`
 const touch=y=>({touches:[{clientY:y}]});
 const flush=()=>{while(frames.length)frames.shift()()};
 klkKeepLatest();assert.equal(writes,0,"no redundant scroll write");
 handlers.touchstart(touch(100));
 for(const y of [102,104,106])handlers.touchmove(touch(y));
 assert.equal(klkLatestPinned,false,"small consecutive movements accumulate");
 top=894;handlers.scroll();assert.equal(klkLatestPinned,false,"upward scroll near bottom does not repin");
 pane.scrollHeight=1020;klkScheduleLatest();flush();assert.equal(top,894,"new message does not pull reader down");
 top=920;handlers.scroll();assert.equal(klkLatestPinned,true,"return toward latest repins");
 handlers.touchend();assert.equal(klkLatestTouchY,null);
 klkScheduleLatest();klkScheduleLatest();assert.equal(frames.length,1,"same room frame coalesces");
 activeConversationId="B";klkMessagesLoadEpoch++;pane.scrollHeight=1200;top=0;
 klkScheduleLatest();assert.equal(frames.length,2);
 frames.shift()();assert.equal(top,0,"old room callback ignored");
 flush();assert.equal(top,1100,"new room receives its own callback");
 klkScheduleLatest();klkMessagesLoadEpoch++;top=0;klkScheduleLatest();
 frames.shift()();assert.equal(top,0,"old subscription callback ignored");flush();assert.equal(top,1100);
 handlers.touchstart(touch(100));handlers.touchcancel();assert.equal(klkLatestTouchY,null);
 `);
 exercise(assert);
});
