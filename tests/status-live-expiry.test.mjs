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
 const ctx=vm.createContext({Date:{now:()=>now},Map,Math,window:{auth:{currentUser:{uid:"me"}},addEventListener(k,f){handlers[k]=f}},document:{hidden:false,addEventListener(k,f){handlers[k]=f},createElement(){return {}}},$:id=>id==="statusesFeed"?feed:id==="statusViewer"?viewer:{click(){closed++}},setTimeout(f,delay){const id=++serial;timers.set(id,{f,delay});return id},clearTimeout(id){timers.delete(id)},klkSeenCards:cards,age:()=>"ahora",klkPaintSeenCard(){},klkViewerIndex:0,klkAdjacentStoryIndex:()=>next,renderViewerAt(i){next=i}});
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
