import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
const source=html.slice(html.indexOf("function klkReconcileRoomNodes("),html.indexOf("function loadMessages(retryAttempt"));
const {klkReconcileRoomNodes,klkMessageContentFingerprint}=vm.runInNewContext(source+"\n;({klkReconcileRoomNodes,klkMessageContentFingerprint})");
function fixture(names){
 const list=[],moves=[];
 const node=(name,kind="msg")=>({name,nodeType:1,classList:{contains:k=>k===kind},get nextElementSibling(){return list[list.indexOf(this)+1]||null},remove(){const i=list.indexOf(this);if(i>=0)list.splice(i,1)}});
 for(const name of names)list.push(node(name));
 const pane={get childNodes(){return list},get firstElementChild(){return list[0]||null},insertBefore(n,c){moves.push(n.name);n.remove();list.splice(c?list.indexOf(c):list.length,0,n)}};
 return {list,moves,pane,node};
}
test("append new message without detaching audio or existing nodes",()=>{
 const {list,moves,pane,node}=fixture(["audio","video"]);const [audio,video]=list;const fresh=node("new");
 klkReconcileRoomNodes(pane,[audio,video,fresh]);
 assert.deepEqual(list.map(x=>x.name),["audio","video","new"]);
 assert.deepEqual(moves,["new"]);
 assert.equal(list[0],audio);
});
test("delete and insert without remounting unaffected messages",()=>{
 const {list,moves,pane,node}=fixture(["old","a","b"]);const [,a,b]=list;
 const newNode=node("new");klkReconcileRoomNodes(pane,[a,newNode,b]);
 assert.deepEqual(list.map(x=>x.name),["a","new","b"]);assert.deepEqual(moves,["new"]);
});
test("date dividers and encryption note stay in place",()=>{
 const {list,moves,pane,node}=fixture(["a","b"]);const [a,b]=list;
 const note=node("note","klkChatEncryptionNote"),day=node("day","klkMessageDateDivider");
 list.unshift(note,day);
 klkReconcileRoomNodes(pane,[a,b]);assert.deepEqual(moves,[]);assert.deepEqual(list.map(x=>x.name),["note","day","a","b"]);
});
test("metadata changes do not change message content identity",()=>{
 const data={type:"audio",storagePath:"file",readBy:[],createdAt:1};
 assert.equal(klkMessageContentFingerprint(data),klkMessageContentFingerprint({...data,readBy:["recipient"],createdAt:2}));
 assert.notEqual(klkMessageContentFingerprint(data),klkMessageContentFingerprint({...data,storagePath:"other"}));
});

test("only non-reused messages allocate hidden rendering anchors",()=>{
 const start=html.indexOf("const slots=new Map(),desiredNodes=[],readReceipts=[];");
 const end=html.indexOf("klkReconcileRoomNodes(pane,desiredNodes,pendingNodes);",start);
 assert.ok(start>=0&&end>start);
 const loop=html.slice(start,end);
 assert.match(loop,/if\(reuse\)\{[\s\S]*?\}else\{\s*\/\/[^\n]*\n\s*const slot=klkCreateRoomMessageSlot\(/);
 assert.equal((loop.match(/klkCreateRoomMessageSlot\(/g)||[]).length,1);
 assert.doesNotMatch(loop,/document\.createElement\(/);
 const created=[];
 const mockDocument={createElement:tag=>{const node={tag,dataset:{},style:{setProperty(...args){node.display=args}},setAttribute(key,value){node[key]=value}};created.push(node);return node}};
 const create=vm.runInNewContext(source+"\n;klkCreateRoomMessageSlot",{document:mockDocument});
 const slot=create("new-message",true);
 assert.equal(created.length,1);assert.equal(slot.dataset.klkLoadingMessage,"new-message");
 assert.equal(slot.className,"msg mine");assert.equal(slot.hidden,true);
 assert.equal(slot["aria-hidden"],"true");
 assert.deepEqual(Array.from(slot.display),["display","none","important"]);
});
test("unchanged message timestamps avoid DOM writes while localized labels remain current",()=>{
 let label="10:00",dateTime="",textContent="",writes=0;
 const update=vm.runInNewContext(source+"\n;klkUpdateRoomMessageTime",{formatMessageTime:value=>value?label:""});
 const time={get dateTime(){return dateTime},set dateTime(v){dateTime=v;writes++},get textContent(){return textContent},set textContent(v){textContent=v;writes++}};
 const stamp={toDate:()=>new Date("2026-12-13T14:00:00Z")};
 update(time,stamp);assert.equal(writes,2);
 update(time,stamp);assert.equal(writes,2);
 label="09:00";update(time,stamp);assert.equal(writes,3);assert.equal(textContent,"09:00");
 update(time,null);assert.equal(writes,5);assert.equal(dateTime,"");assert.equal(textContent,"");
 update(null,stamp);assert.equal(writes,5);
});

test("ordinary rendered messages remain cached alongside temporary, one-view or unfinished messages",()=>{
 const start=html.indexOf("function klkCollectRoomView("),end=html.indexOf("function klkRememberRoomView(",start);
 assert.ok(start>=0&&end>start);
 const collect=vm.runInNewContext(html.slice(start,end)+";klkCollectRoomView");
 const node=(id,options={})=>({dataset:{messageId:id,klkMediaFailed:options.failed},hidden:!!options.hidden,classList:{contains:k=>k==="msg"},querySelector:()=>options.once?{}:null});
 const nodes=[node("normal"),node("temporary"),node("once",{once:true}),node("unfinished",{hidden:true}),node("wrong"),node("missing-media"),node("valid-media"),node("deleted"),node("failed",{failed:true})];
 const records=new Map(nodes.map(n=>[n.dataset.messageId,{conversationId:"room",data:{}}]));
 records.get("temporary").data.expiresAt=1;
 records.get("wrong").conversationId="other";
 records.get("missing-media").data.localMediaUrl="missing";
 records.get("valid-media").data.localMediaUrl="valid";
 records.get("deleted").data.deletedFor=["owner"];
 const result=collect({children:nodes},records,"room","owner",new Set(["valid"]));
 assert.deepEqual(Array.from(result.nodes,n=>n.dataset.messageId),["normal","valid-media"]);
 assert.deepEqual(Array.from(result.records.keys()),["normal","valid-media"]);
});
test("text rendering is prioritized without changing chronological slot placement",()=>{
 const prioritize=vm.runInNewContext(source+";klkPrioritizeRoomText");
 const doc=(id,data)=>({id,data:()=>data});
 const docs=[doc("new-audio",{type:"encrypted",attachmentStoragePath:"dm/audio"}),doc("new-text",{type:"encrypted"}),doc("old-photo",{type:"image"}),doc("old-text",{type:"text"})];
 assert.deepEqual(Array.from(prioritize(docs),d=>d.id),["new-text","old-text","new-audio","old-photo"]);
 assert.deepEqual(docs.map(d=>d.id),["new-audio","new-text","old-photo","old-text"]);
});

test("pending local bubble stays attached during incoming snapshots",()=>{
 const {list,moves,pane,node}=fixture(["a","pending"]);const [a,pending]=list;const fresh=node("new");
 klkReconcileRoomNodes(pane,[a,fresh],[pending]);
 assert.deepEqual(list.map(x=>x.name),["a","new","pending"]);
 assert.deepEqual(moves,["new"]);
 assert.equal(list[2],pending);
});


test("deferred encrypted audio cards survive unrelated snapshots but not explicit opens or changed content",()=>{
 const reuse=vm.runInNewContext(source+";klkCanReuseRoomMessage");
 const old={dataset:{}},raw={type:"encrypted"},prior={data:{klkDeferredAttachment:true},rawFingerprint:"same"};
 assert.equal(reuse(old,true,prior,raw,"same",undefined,"fp",false),true);
 assert.equal(reuse(old,true,prior,raw,"changed",undefined,"fp",false),false);
 assert.equal(reuse(old,true,prior,raw,"same",undefined,"fp",true),false);
 assert.equal(reuse(old,false,prior,raw,"same",undefined,"fp",false),false);
 assert.equal(reuse({dataset:{klkMediaFailed:"true"}},true,prior,raw,"same",undefined,"fp",false),false);
 assert.equal(reuse(old,true,{data:{},rawFingerprint:"same"},raw,"same",undefined,"fp",false),false);
 assert.equal(reuse(old,true,{data:{},rawFingerprint:"same"},raw,"same",{fingerprint:"fp"},"fp",false),true);
});
test("pinned chat avoids redundant scroll writes and respects reading older messages",()=>{
 const start=html.indexOf("function klkKeepLatest("),end=html.indexOf("function klkScheduleLatest(",start);
 assert.ok(start>=0&&end>start);let writes=0,top=300;
 const pane={style:{overflowAnchor:"none"},scrollHeight:500,clientHeight:200,get scrollTop(){return top},set scrollTop(v){top=v;writes++}};
 const ctx={klkLatestPane:()=>pane,klkLatestPinned:true,klkLatestUserUntil:0,klkLatestExpectedTop:0,document:{getElementById:()=>({classList:{contains:()=>true}})}};
 const keep=vm.runInNewContext(html.slice(start,end)+";klkKeepLatest",ctx);
 keep();assert.equal(writes,0);pane.scrollHeight=550;keep();assert.equal(top,350);assert.equal(writes,1);keep();assert.equal(writes,1);
 ctx.klkLatestPinned=false;top=100;keep();assert.equal(top,100);assert.equal(writes,1);
});


test("chat call history is participant-scoped, terminal, chronological and correctly labeled",()=>{
 const begin=html.indexOf("function klkRoomCallEntries("),end=html.indexOf("function klkSyncRoomCalls(",begin);
 assert.ok(begin>=0&&end>begin);
 const entries=vm.runInNewContext(html.slice(begin,end)+";klkRoomCallEntries",{klkDateValue:v=>v==null?null:new Date(v)});
 const make=(id,extra={})=>({id,data:{conversationId:"a__b",callerUid:"a",calleeUid:"b",createdAt:1000,mode:"audio",status:"ended",...extra}});
 const list=[make("sent",{connectedAt:2000,endedAt:65000}),make("missed",{callerUid:"b",calleeUid:"a",createdAt:2000}),make("incoming",{callerUid:"b",calleeUid:"a",createdAt:3000,connectedAt:4000,endedAt:6000,mode:"video"}),make("rejected",{createdAt:4000,status:"rejected"}),make("ringing",{status:"ringing"}),make("foreign",{calleeUid:"c"}),make("wrongRoom",{conversationId:"a__c"})];
 const result=entries(new Map(list.map(r=>[r.id,r])),"a","b","a__b");
 assert.deepEqual(Array.from(result,r=>[r.id,r.outcome,r.duration,r.video]),[["sent","Realizada","1:03",false],["missed","Perdida","",false],["incoming","Recibida","0:02",true],["rejected","Rechazada","",false]]);
 assert.equal(entries(new Map(list.map(r=>[r.id,r])),"c","b","a__b").length,0);
});
test("call cards survive message reconciliation without moving existing message nodes",()=>{
 const {list,moves,pane,node}=fixture(["a","b"]);const [a,b]=list;const call=node("call","klkRoomCall");list.splice(1,0,call);const fresh=node("new");
 klkReconcileRoomNodes(pane,[a,b,fresh]);assert.deepEqual(list.map(x=>x.name),["a","call","b","new"]);assert.deepEqual(moves,["new"]);
});


test("profile gallery recognizes encrypted attachments and excludes private one-view, temporary and removed items",()=>{
 const start=html.indexOf("function klkProfileMediaVisible("),end=html.indexOf("async function klkProfileMediaMetadata(",start);
 const {visible,kind,matches}=vm.runInNewContext(html.slice(start,end)+";({visible:klkProfileMediaVisible,kind:klkProfileMediaKind,matches:klkProfileMediaMatches})");
 const base={type:"encrypted",attachmentStoragePath:"dm/a__b/photo"};
 assert.equal(visible(base,"a","a__b"),true);
 for(const extra of [{deletedFor:["a"]},{expiresAt:100},{viewOnce:true},{viewOnceOpenedAt:1},{attachmentStoragePath:"once/photo"},{attachmentStoragePath:"dm/a__c/photo"}])assert.equal(visible({...base,...extra},"a","a__b"),false);
 assert.equal(visible({type:"audio",storagePath:"legacy/audio"},"a","a__b"),true);
 assert.equal(visible({type:"text",text:"hello"},"a","a__b"),false);
 assert.equal(kind("video/mp4","file"),"video");assert.equal(kind("audio/webm"),"audio");assert.equal(kind("application/pdf"),"file");assert.equal(matches("audio","all"),true);assert.equal(matches("audio","image"),false);
});

test("call history and pending bubbles coexist during reconciliation",()=>{
 const {list,moves,pane,node}=fixture(["a","pending"]);const [a,pending]=list;const call=node("call","klkRoomCall"),fresh=node("new");list.splice(1,0,call);
 klkReconcileRoomNodes(pane,[a,fresh],[pending]);assert.deepEqual(list.map(x=>x.name),["a","call","new","pending"]);assert.deepEqual(moves,["new"]);
});
