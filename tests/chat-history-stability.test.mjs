import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
const source=html.slice(html.indexOf("function klkMergeRoomPendingNodes("),html.indexOf("function loadMessages(retryAttempt"));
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

test("a pending voice note stays between older and newer text instead of at the bottom",()=>{
 const {list,moves,pane,node}=fixture(["old","voice","new"]);const [old,voice,newer]=list;
 old.dataset={klkDateStamp:"100"};voice.dataset={klkDateStamp:"200",klkPendingId:"v"};newer.dataset={klkDateStamp:"300"};
 const fresh=node("latest");fresh.dataset={klkDateStamp:"400"};
 klkReconcileRoomNodes(pane,[old,newer,fresh],[voice]);
 assert.deepEqual(list.map(x=>x.name),["old","voice","new","latest"]);
 assert.deepEqual(moves,["latest"]);
});
test("a pending voice preview follows its confirmed server anchor until replacement",()=>{
 const {list,pane,node}=fixture(["old","new","voice"]);const [old,newer,voice]=list;
 old.dataset={klkDateStamp:"100"};newer.dataset={klkDateStamp:"300"};voice.dataset={klkDateStamp:"500",klkPendingId:"v"};
 const slot=node("anchor");slot.dataset={klkDateStamp:"200",klkLoadingMessage:"v"};
 klkReconcileRoomNodes(pane,[old,slot,newer],[voice]);
 assert.deepEqual(list.map(x=>x.name),["old","voice","anchor","new"]);
 assert.equal(voice.dataset.klkDateStamp,"200");
 const confirmed=node("confirmed");confirmed.dataset={messageId:"v",klkDateStamp:"200"};
 klkReconcileRoomNodes(pane,[old,confirmed,newer]);
 assert.deepEqual(list.map(x=>x.name),["old","confirmed","new"]);
});


test("bidirectional history converges with reversed arrival, delayed media and equal timestamps",()=>{
 const sort=vm.runInNewContext(source+";klkSortRoomDocs");
 const doc=(id,client,server)=>({id,data:()=>({clientSentAtMs:client,createdAt:{toMillis:()=>server}})});
 const a=doc("a",1000,1000),b=doc("b",2000,9000),c=doc("c",3000,3000),d=doc("d",3000,3000);
 const ids=items=>Array.from(sort(items),x=>x.id);
 assert.deepEqual(ids([d,c,a,b]),["a","b","c","d"]);
 assert.deepEqual(ids([b,a,d,c]),["a","b","c","d"]);
 assert.deepEqual(ids([doc("future",9999999,5000),doc("legacy",undefined,4000)]),["legacy","future"]);
});
test("equal timestamp pending messages use the same ID tie break",()=>{
 const {list,pane,node}=fixture(["b","a"]);const [b,a]=list;
 b.dataset={messageId:"b",klkDateStamp:"100"};a.dataset={klkPendingId:"a",klkDateStamp:"100"};
 klkReconcileRoomNodes(pane,[b],[a]);assert.deepEqual(list.map(x=>x.name),["a","b"]);
});
test("pending restoration keeps the persisted timestamp for text and media",()=>{
 assert.match(html,/sentAt=m\.sentAtMs\|\|draft\.at/);
 assert.match(html,/klkShowOptimisticText\(cid,m\.payload\.text,sentAt\)/);
 assert.match(html,/klkShowPendingMedia\(row\.mid,cid,uid,file,m\.type,m\.duration,m\.sticker,m\.caption,sentAt\)/);
 assert.match(html,/clientSentAtMs:meta\.sentAtMs\|\|at/);
});

test("history opens the encrypted local store without publishing keys; online membership remains mandatory",async()=>{
 const start=html.indexOf("async function klkPrepareRoomHistory("),end=html.indexOf("async function klkEncryptDmMessage(",start);
 const calls=[],membership=Promise.resolve({exists:true});
 const db={collection:name=>({doc:id=>({get:options=>{calls.push({name,id,source:options.source});return membership}})})};
 const prepare=(id,options)=>{calls.push({id,options});return Promise.resolve("engine")};
 const helper=vm.runInNewContext(html.slice(start,end)+";klkPrepareRoomHistory",{db,klkPrepareDmE2EE:prepare});
 assert.equal(await helper("room",false),"engine");
 assert.equal(calls[0].source,"server");
 assert.equal(calls[1].options.serverMembership,membership);
 assert.equal(calls[1].options.localHistory,true);
 assert.equal(calls[1].options.syncInbox,false);
 calls.length=0;
 await helper("room",true);
 assert.equal(calls.length,1);
 assert.equal(calls[0].options.serverMembership,null);
});
test("missing history keys synchronize only with the same authenticated crypto engine",async()=>{
 const start=html.indexOf("async function klkPrepareRoomHistory("),end=html.indexOf("async function klkEncryptDmMessage(",start);
 const engine={},scope={scopeType:"dm",scopeId:"room"};let active=engine,syncs=0;
 const refresh=vm.runInNewContext(html.slice(start,end)+";klkRefreshRoomHistoryKeys",{window:{klkEnsureE2EEEngine:async()=>active},klkSyncHistoryInbox:async(e,s)=>{assert.equal(e,engine);assert.equal(s,scope);syncs++}});
 await refresh(engine,scope);assert.equal(syncs,1);
 active={};await assert.rejects(refresh(engine,scope),/sesión de cifrado cambió/);assert.equal(syncs,1);
});
test("a nonempty cached conversation update is not suppressed merely because an older preview exists",()=>{
 assert.match(html,/if\(messages\.metadata\.fromCache&&messages\.empty&&conversationCache\.has\(id\)&&!messages\.metadata\.hasPendingWrites\)return;/);
});
