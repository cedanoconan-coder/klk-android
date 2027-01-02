import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {readFileSync} from "node:fs";
const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
const scope=html.match(/function groupScopeValid\(uid,epoch,view\)\{[^\n]+\}/)[0];
test("group callback scope rejects account, view, generation and hidden modal changes",()=>{
 const ctx={modal:{hidden:false},groupOwner:"a",auth:{currentUser:{uid:"a"}},groupEpoch:1,groupView:"chat"};
 vm.createContext(ctx);vm.runInContext(scope,ctx);
 const valid=()=>vm.runInContext('groupScopeValid("a",1,"chat")',ctx);
 assert.equal(valid(),true);ctx.auth.currentUser={uid:"b"};assert.equal(valid(),false);
 ctx.auth.currentUser={uid:"a"};ctx.groupEpoch=2;assert.equal(valid(),false);
 ctx.groupEpoch=1;ctx.groupView="list";assert.equal(valid(),false);
 ctx.groupView="chat";ctx.modal.hidden=true;assert.equal(valid(),false);
 ctx.modal.hidden=false;ctx.groupOwner=null;assert.equal(valid(),false);
});
test("closing group clears private DOM and unsubscribes listeners",()=>{
 const code=html.match(/function close\(\)\{stopGroupWatch\(\);if\(stopMessages\)[\s\S]*?\n\}/)[0];
 let count=0,clears=0;
 const ctx={resetGroupPresentation:()=>{},stopGroupWatch:()=>count++,stopMessages:()=>count++,stopList:()=>count++,modal:{hidden:false},currentGroup:"g",groupView:"chat",groupOwner:"a",groupEpoch:1,content:{replaceChildren:()=>clears++},bottom:{replaceChildren:()=>clears++},title:{textContent:"private"},document:{getElementById:()=>null}};
 vm.createContext(ctx);vm.runInContext(code+"\nclose()",ctx);
 assert.equal(count,3);assert.equal(clears,2);assert.equal(ctx.groupEpoch,2);assert.equal(ctx.groupOwner,null);assert.equal(ctx.modal.hidden,true);assert.equal(ctx.title.textContent,"Grupos KLK");
});
test("group listeners and sends are scoped; UI accurately discloses current non-E2EE status",()=>{
 const section=html.slice(html.indexOf('let stopList=null,stopMessages=null,stopGroup=null,currentGroup=null'),html.indexOf('const chats=document.getElementById("chatsPanel"),search='));
 assert.match(section,/onAuthStateChanged\(user=>\{if\(groupOwner&&user\?\.uid!==groupOwner\)close\(\)/);
 assert.match(section,/onSnapshot\(snap=>\{if\(!groupScopeValid\(uid,epoch,"list"\)\)return/);
 assert.match(section,/onSnapshot\(snap=>\{if\(!groupScopeValid\(uid,epoch,"chat"\)\|\|currentGroup!==id\)return/);
 assert.match(section,/send\.onclick=async\(\)=>\{if\(!groupScopeValid\(uid,epoch,"chat"\)\|\|currentGroup!==id\|\|send.disabled\)return/);
 assert.match(section,/todavía no tienen cifrado de extremo a extremo/);
});
