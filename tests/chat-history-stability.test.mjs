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
 const end=html.indexOf("klkReconcileRoomNodes(pane,desiredNodes);",start);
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

test("active room owns incoming alert; list and snapshot do not sound early",()=>{
 const list=html.slice(html.indexOf("function syncConversationListeners()"),html.indexOf("function renderRequests()"));
 assert.match(list,/!klkIsVisibleRoom\(id,user.uid\)&&!klkIsPrivateChat\(uid\)/);
 const room=html.slice(html.indexOf("const renderRoomSnapshot=async"),html.indexOf("unsubscribe=messagesCollection()",html.indexOf("const renderRoomSnapshot=async")));
 assert.match(room,/pendingRoomAlerts\.add\(change\.doc\.id\)/);
 assert.doesNotMatch(room,/window\.klkNotifyIncoming&&/);
 assert.match(room,/slot\.replaceWith\(renderedMessages\);if\(receiptReady\)\{notifyRenderedIncoming\(doc\);acknowledgeRenderedMessage\(doc\);\}/);
});
test("incoming alert waits for paint and is suppressed for removed nodes, private rooms and stale sessions",()=>{
 const start=html.indexOf("function notifyRenderedIncoming(doc)"),end=html.indexOf("function acknowledgeRenderedMessage(doc)",start);
 assert.ok(start>=0&&end>start);
 const frames=[],pendingRoomAlerts=new Set(["fresh","removed","private","stale","missing"]),visible={dataset:{messageId:"fresh"},hidden:false,isConnected:true};
 let sounds=0,privateRoom=false,active=true;
 const pane={querySelectorAll:()=>[visible],contains:n=>n===visible};
 const context={pendingRoomAlerts,pane,requestAnimationFrame:fn=>frames.push(fn),loadEpoch:1,klkMessagesLoadEpoch:1,conversationId:"room",readOwner:"me",klkIsVisibleRoom:()=>active,klkIsPrivateChat:()=>privateRoom,activeConversationPeerUid:"peer",window:{klkNotifyRenderedIncoming:()=>sounds++}};
 const notify=vm.runInNewContext(html.slice(start,end)+";notifyRenderedIncoming",context);
 const flush=()=>{while(frames.length)frames.shift()();};
 notify({id:"fresh"});notify({id:"fresh"});assert.equal(sounds,0);frames.shift()();assert.equal(sounds,0);flush();assert.equal(sounds,1);
 visible.dataset.messageId="removed";notify({id:"removed"});visible.isConnected=false;flush();assert.equal(sounds,1);
 visible.isConnected=true;visible.dataset.messageId="private";notify({id:"private"});privateRoom=true;flush();assert.equal(sounds,1);
 privateRoom=false;visible.dataset.messageId="stale";notify({id:"stale"});active=false;flush();assert.equal(sounds,1);
 notify({id:"missing"});assert.equal(frames.length,0);assert.equal(sounds,1);
});

test("approved compact bubbles use the same layout for outgoing preview and rendered plain text",()=>{
 assert.match(html,/item\.className="msg mine klkCompactText";item\.dataset\.localPendingMessage="true"/);
 assert.match(html,/if\(\(data\.type==="text"\|\|!data\.type\)&&!data\.replyTo&&!body\.className&&body\.textContent\.trim\(\)\)item\.classList\.add\("klkCompactText"\)/);
 assert.match(html,/\.klkCompactText>\.messageMeta\{[^}]*position:static!important/);
 assert.match(html,/\.klkCompactText>p\{[^}]*white-space:pre-wrap!important/);
});
test("pinned chat does not rewrite scroll position if already at bottom",()=>{
 const start=html.indexOf("function klkKeepLatest("),end=html.indexOf("function klkScheduleLatest(",start);
 let position=200,writes=0;
 const pane={style:{overflowAnchor:"none"},scrollHeight:500,clientHeight:300,get scrollTop(){return position},set scrollTop(v){writes++;position=v}};
 const context={klkLatestPane:()=>pane,klkLatestPinned:true,klkLatestUserUntil:0,klkLatestExpectedTop:0,document:{getElementById:()=>({classList:{contains:()=>true}})}};
 const keep=vm.runInNewContext(html.slice(start,end)+";klkKeepLatest",context);
 keep();keep();assert.equal(writes,0);
 pane.scrollHeight=550;keep();assert.equal(writes,1);assert.equal(position,250);
 keep();assert.equal(writes,1);
 context.klkLatestPinned=false;pane.scrollHeight=600;keep();assert.equal(writes,1);
});
test("authenticated deferred attachments are stable until metadata changes or user requests media",()=>{
 const reuse=vm.runInNewContext(source+";klkCanReuseRoomMessage");
 const old={dataset:{}},raw={type:"encrypted"},prior={rawFingerprint:"same",data:{klkDeferredAttachment:true}};
 assert.equal(reuse(old,true,prior,raw,"same",undefined,"cipher",false),true);
 assert.equal(reuse(old,true,prior,raw,"changed",undefined,"cipher",false),false);
 assert.equal(reuse(old,true,prior,raw,"same",undefined,"cipher",true),false);
 assert.equal(reuse(old,false,prior,raw,"same",undefined,"cipher",false),false);
 assert.equal(reuse({dataset:{klkMediaFailed:"true"}},true,prior,raw,"same",undefined,"cipher",false),false);
 assert.equal(reuse(old,true,{data:{}},raw,"same",{fingerprint:"cipher"},"cipher",false),true);
});
