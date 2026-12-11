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
