import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
test("calendar labels are computed once per local day without moving messages",()=>{
 const a=html.indexOf("function klkDateValue("),b=html.indexOf("function klkDateHeading(",a);
 const c=html.indexOf("function klkSyncMessageDates(){"),d=html.indexOf("let klkDateFrame=",c);
 assert.ok(a>=0&&b>a&&c>=0&&d>c);
 const run=new Function("assert",html.slice(a,b)+html.slice(c,d)+`
 const original=klkDateGroup;let calls=0;
 klkDateGroup=(...args)=>{calls++;return original(...args)};
 const now=new Date();
 const make=(type,stamp)=>({classList:{contains:c=>c===type},dataset:{klkDateStamp:String(stamp)},querySelector:()=>null});
 const messages=Array.from({length:100},(_,i)=>make("msg",new Date(now.getFullYear(),now.getMonth(),now.getDate()-(i<50?2:1),12,0,i%50).getTime()));
 const children=[...messages];let insertions=0;
 const pane={children,querySelectorAll:()=>children.filter(n=>n.classList.contains("klkMessageDateDivider")),insertBefore(n,before){children.splice(children.indexOf(before),0,n);insertions++}};
 function klkDateHeading(group){const n=make("klkMessageDateDivider",0);n.dataset.dateGroup=group.key;n.textContent=group.label;Object.defineProperty(n,"nextElementSibling",{get:()=>children[children.indexOf(n)+1]});n.remove=()=>children.splice(children.indexOf(n),1);return n;}
 const $=id=>id==="messages"?pane:{classList:{contains:()=>true}};
 const klkEnsureChatEncryptionNote=()=>{};
 klkSyncMessageDates();assert.equal(calls,2);assert.equal(insertions,2);
 klkSyncMessageDates();assert.equal(calls,4);assert.equal(insertions,2);
 assert.ok(children.filter(n=>n.classList.contains("msg")).every((n,i)=>n===messages[i]));
 `);run(assert);
});
