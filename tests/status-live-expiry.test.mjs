import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
const start=html.indexOf(" let currentStatuses=[],klkStatusFeedItems=");
const end=html.indexOf(" // Local per-account seen state",start);
assert.ok(start>=0&&end>start);
function scenario(){
 let now=1000,serial=0,closed=0,next=-1;
 const timers=new Map(), cards=new Map(), feed={children:[],querySelector(){return null},append(p){this.children.push(p)}};
 const viewer={classList:{contains(c){return c==="visible"}}};
 const handlers={};
 const ctx=vm.createContext({Date:{now:()=>now},Map,Math,window:{auth:{currentUser:{uid:"me"}},addEventListener(k,f){handlers[k]=f}},document:{hidden:false,addEventListener(k,f){handlers[k]=f},createElement(){return {}}},$:id=>id==="statusesFeed"?feed:id==="statusViewer"?viewer:{click(){closed++}},setTimeout(f,delay){const id=++serial;timers.set(id,{f,delay});return id},clearTimeout(id){timers.delete(id)},klkSeenCards:cards,age:()=>"ahora",klkPaintSeenCard(){},klkPaintContactStatusRings(){},klkViewerIndex:0,klkAdjacentStoryIndex:()=>next,renderViewerAt(i){next=i}});
 const api=vm.runInContext(html.slice(start,end)+`;({live:klkStatusLive,prune:klkPruneExpiredStatuses,arm:klkArmViewerExpiry,clear:klkClearViewerExpiry,setItems(items){klkStatusFeedItems=items},getItems(){return klkStatusFeedItems}})`,ctx);
 const item=(id,expiry)=>({id,uid:"other",expiresAt:{toMillis:()=>expiry}});
 return {api,feed,cards,timers,item,handlers,advance(t){now=t},closed:()=>closed};
}
test("exact deadline removes expired stories and retains remaining stories in a group",()=>{
 const s=scenario(),a=s.item("a",2000),b=s.item("b",3000),group=[a,b];
 const card={remove(){s.feed.children.splice(s.feed.children.indexOf(card),1)}};
 s.feed.children.push(card);s.cards.set("other",{group,card,desc:{}});
 s.api.setItems([a,b]);s.api.prune();
 assert.equal([...s.timers.values()][0].delay,1000);
 s.advance(2000);s.api.prune();
 assert.equal(s.api.live(a),false);assert.equal(group.length,1);assert.equal(group[0],b);
 assert.equal(s.api.getItems().length,1);
 s.advance(3000);s.api.prune();
 assert.equal(s.cards.size,0);assert.equal(s.api.getItems().length,0);
 assert.match(s.feed.children[0].textContent,/Todavía no hay estados/);
});
test("an open expired viewer closes on resume without fetching media",()=>{
 const s=scenario();s.api.arm(s.item("a",2000));s.advance(2000);
 s.handlers.visibilitychange();
 assert.equal(s.closed(),1);
});
test("closing a viewer cancels its expiry timer",()=>{
 const s=scenario();s.api.arm(s.item("a",2000));s.api.clear();
 assert.equal(s.timers.size,0);
 s.advance(2000);s.handlers.pageshow();assert.equal(s.closed(),0);
});

const avatarSrc=html.slice(html.indexOf(" async function loadStatusViewAvatar("),html.indexOf(" let statusViews=null;"));
function avatarScenario(){
 const profile={uid:"peer",directoryVisible:true,photoPath:"avatars/peer/picture.jpg"};
 const avatar={isConnected:true,textContent:"P",replaceChildren(img){this.photo=img.src;}};
 const entry={uid:"peer",avatar};
 let active=true;
 const reads=[],requests=[];
 const ctx={conversationListenersOwnerUid:"owner",conversationSubscriptions:new Map(),blockedUsers:new Set(),navigator:{onLine:true},
  klkProfileGrant:()=>false,klkReadContactProfile:async uid=>{reads.push(uid);return profile;},
  klkGetProfileImage:async(path,force)=>{requests.push([path,force]);return "blob:photo";},
  resolveContactPhoto:async p=>p.photoURL,document:{createElement:()=>({decode:async()=>{}})}};
 const load=vm.runInNewContext(avatarSrc+";loadStatusViewAvatar",ctx);
 return {profile,avatar,ctx,reads,requests,load:()=>load(entry,"owner",()=>active),close(){active=false;}};
}
test("Visto por resolves photoPath from the current profile, without fetching it twice",async()=>{
 const f=avatarScenario();
 f.ctx.conversationSubscriptions.set("owner__peer",{profile:f.profile});
 await f.load();
 assert.deepEqual(f.reads,[]);assert.equal(f.avatar.photo,"blob:photo");
 assert.deepEqual(f.requests,[[f.profile.photoPath,false]]);
 const other=avatarScenario();await other.load();
 assert.deepEqual(other.reads,["peer"]);assert.equal(other.avatar.photo,"blob:photo");
});
test("revoked, private, blocked, unauthorized offline and mismatched viewers retain initials",async()=>{
 for(const setup of [f=>f.ctx.conversationSubscriptions.set("owner__peer",{profile:null}),
  f=>f.ctx.blockedUsers.add("peer"),f=>f.profile.directoryVisible=false,f=>f.ctx.navigator.onLine=false,
  f=>f.profile.uid="other",f=>f.profile.photoPath="avatars/other/photo.jpg",f=>f.close()]){
  const f=avatarScenario();setup(f);await f.load();
  assert.equal(f.avatar.photo,undefined);assert.equal(f.requests.length,0);
 }
});
test("a denied avatar never uses an old URL and a broken image retries exactly once",async()=>{
 const f=avatarScenario();f.profile.photoURL="https://example.test/old";
 f.ctx.klkGetProfileImage=async()=>{throw Error("403");};
 await assert.rejects(f.load(),/403/);assert.equal(f.avatar.photo,undefined);
 const retry=avatarScenario();let decodes=0;
 retry.ctx.document.createElement=()=>({decode:async()=>{if(++decodes===1)throw Error("expired");}});
 await retry.load();assert.deepEqual(retry.requests.map(x=>x[1]),[false,true]);assert.equal(retry.avatar.photo,"blob:photo");
});
test("a late decode cannot update a closed, blocked or revoked viewer",async()=>{
 for(const stop of [f=>f.close(),f=>f.ctx.blockedUsers.add("peer"),f=>f.ctx.conversationSubscriptions.set("owner__peer",{profile:null})]){
  const f=avatarScenario();f.ctx.document.createElement=()=>({decode:async()=>stop(f)});
  await f.load();assert.equal(f.avatar.photo,undefined);
 }
});
test("view photos queue only visible rows and abort outstanding work on close",async()=>{
 const start=html.indexOf(" function queueVisibleStatusRows("),end=html.indexOf(" async function view(item)",start);
 let notify,disconnected=false;
 const entries=Array.from({length:8},(_,row)=>({row})),calls=[],request=new AbortController();
 class Observer{constructor(cb){notify=cb;}observe(){}unobserve(){}disconnect(){disconnected=true;}}
 const queue=vm.runInNewContext(html.slice(start,end)+";queueVisibleStatusRows",{IntersectionObserver:Observer});
 let release;const hold=new Promise(resolve=>{release=resolve;});
 queue({},entries,request,async ({row})=>{calls.push(row);await hold;});
 assert.deepEqual(calls,[]);
 notify(entries.map(({row})=>({target:row,isIntersecting:row>1})));
 assert.deepEqual(calls,[2,3,4]);
 request.abort();release();await new Promise(resolve=>setImmediate(resolve));
 assert.ok(disconnected);assert.deepEqual(calls,[2,3,4]);
});

test("contact rings change from new to seen and disappear on expiry or account change",()=>{
 const start=html.indexOf(" let klkRingAccount=");
 const end=html.indexOf(" function klkPaintSeenCard",start);
 const avatar={dataset:{statusContact:"peer"},alt:"Foto",setAttribute(){},removeAttribute(){}};
 const seen=new Set(),blocked=new Set(),status={id:"story",live:true};
 const auth={currentUser:{uid:"owner"}};
 const ctx={window:{auth},blockedUsers:blocked,klkSeenCards:new Map([["peer",{group:[status]}]]),
  klkStatusLive:item=>item.live,klkSeenFor:()=>seen,klkSeenKey:item=>item.id};
 const paint=vm.runInNewContext(html.slice(start,end)+';klkRingAccount="owner";klkPaintContactStatus',ctx);
 paint(avatar);assert.equal(avatar.dataset.statusRing,"new");
 seen.add(status.id);paint(avatar);assert.equal(avatar.dataset.statusRing,"seen");
 blocked.add("peer");paint(avatar);assert.equal(avatar.dataset.statusRing,undefined);
 blocked.clear();status.live=false;paint(avatar);assert.equal(avatar.dataset.statusRing,undefined);
 status.live=true;auth.currentUser={uid:"different"};paint(avatar);assert.equal(avatar.dataset.statusRing,undefined);
});

test("room and profile photos open only the active contact's first unseen status",()=>{
 const start=html.indexOf(" let klkRingAccount=");
 const end=html.indexOf(" function klkPaintSeenCard",start);
 const seen={id:"seen",live:true},unseen={id:"unseen",live:true},viewed=[];
 const ctx={window:{auth:{currentUser:{uid:"owner"}}},blockedUsers:new Set(),
  activeConversationPeerUid:"peer",activeContactProfileUid:"peer",
  klkSeenCards:new Map([["peer",{group:[seen,unseen]}]]),
  klkStatusLive:item=>item.live,klkSeenFor:()=>new Set([seen.id]),
  klkSeenKey:item=>item.id,view:item=>viewed.push(item.id)};
 vm.runInNewContext(html.slice(start,end)+';klkRingAccount="owner"',ctx);
 const open=ctx.window.klkOpenContactStatus;
 for(const id of ["roomAvatar","contactProfilePhoto"])assert.equal(open({id}),true);
 assert.deepEqual(viewed,["unseen","unseen"]);
 ctx.activeConversationPeerUid="another";
 ctx.activeContactProfileUid=null;
 assert.equal(open({id:"roomAvatar"}),false);
 assert.equal(open({id:"contactProfilePhoto"}),false);
});
