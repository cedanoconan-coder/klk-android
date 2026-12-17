import {test} from "node:test";
import {readFileSync} from "node:fs";
const source=readFileSync(new URL("../navigation.js",import.meta.url),"utf8");
test("home swipes preserve scrolling and protected surfaces",()=>{

class FakeElement {
 constructor(id){this.id=id;this.dataset={};this.hidden=false;this.disabled=false;this.shown=true;this.scrollTop=0;this.scrollHeight=500;this.clientHeight=300;this.scrollWidth=360;this.clientWidth=360;this.css={overflowY:"visible",overflowX:"visible",touchAction:"pan-y",visibility:"visible"};this.handlers={};this.classList={contains:()=>false,toggle:()=>{}};this.attrs=new Map();this.props=new Map();this.priorities=new Map();this.inert=false;this.style={display:"",getPropertyValue:k=>this.props.get(k)||"",getPropertyPriority:k=>this.priorities.get(k)||"",setProperty:(k,v,p="")=>{this.props.set(k,v);this.priorities.set(k,p)},removeProperty:k=>{this.props.delete(k);this.priorities.delete(k)}};}
 getClientRects(){return this.shown?[{}]:[];}
 getBoundingClientRect(){return {left:0,top:this.id==="nav"?650:80,bottom:650,width:360,height:570};}
 addEventListener(name,fn){(this.handlers[name]??=[]).push(fn);}
 fire(name,event){for(const fn of this.handlers[name]||[])fn(event);}
 closest(selector){return this.isTab&&selector.includes(".homeBottom")?this:null;}
 contains(target){return target===this||target.parentElement===this||target.isTab&&this.id==="nav";}
 querySelector(){return null;} querySelectorAll(){return [];}
 getAttribute(k){return this.attrs.get(k)??null;} hasAttribute(k){return this.attrs.has(k);} setAttribute(k,v){this.attrs.set(k,v);} removeAttribute(k){this.attrs.delete(k);}
}
const el={};for(const id of ["homeView","chat","nav","chatsPanel","callsPanel","updatesPanel","toolsPanel","chatsList","callContacts","statusesFeed","usersOverlay"])el[id]=new FakeElement(id);
el.usersOverlay.shown=false;
const home=el.homeView,nav=el.nav,chat=el.chat,frames=[],tabs=["chats","calls","updates","tools"].map(tab=>{const b=new FakeElement(tab);b.dataset.tab=tab;b.isTab=true;b.click=()=>{home.fire("click",{target:b});home.dataset.klkTab=tab;};return b;});
home.dataset.klkTab="chats";
home.querySelector=s=>s===".homeBottom"?nav:null;
nav.querySelectorAll=()=>tabs;nav.querySelector=()=>tabs.find(b=>b.dataset.tab===home.dataset.klkTab);
const doc={addEventListener(){},readyState:"complete",documentElement:{clientWidth:360},head:{append(){}},getElementById:id=>el[id]||null,querySelector:()=>null,querySelectorAll:()=>[],createElement:id=>new FakeElement(id)};
let reduced=true,sequence=0;const timers=new Map(),canceled=new Set();
const requestFrame=fn=>{const id=++sequence;frames.push({id,fn});return id};
const cancelFrame=id=>canceled.add(id);
const setTimer=fn=>{const id=++sequence;timers.set(id,fn);return id};
const clearTimer=id=>timers.delete(id);
class MutationObserver{observe(){}}
new Function("document","window","Element","getComputedStyle","requestAnimationFrame","cancelAnimationFrame","MutationObserver","setTimeout","clearTimeout",source)(doc,{innerHeight:720,addEventListener(){},matchMedia:()=>({matches:reduced})},FakeElement,e=>e.css,requestFrame,cancelFrame,MutationObserver,setTimer,clearTimer);
function flush(){while(frames.length){const {id,fn}=frames.shift();if(!canceled.delete(id))fn();}}
function settle(){for(const [id,fn] of [...timers]){timers.delete(id);fn();}flush();}
function assert(value,message){if(!value)throw Error(message);}
function gesture(dx,dy,{startX=170,cancel=false,multi=false,canCancel=true,skipMove=false}={}){
 const tab=home.dataset.klkTab, target=new FakeElement("row");target.parentElement=el[tab+"Panel"];
 const t=(x,y)=>({clientX:x,clientY:y,identifier:1});let prevented=0;
 const event={target,cancelable:canCancel,preventDefault(){prevented++;}};
 home.fire("touchstart",{...event,touches:multi?[t(startX,150),t(190,150)]:[t(startX,150)]});
 if(!skipMove)home.fire("touchmove",{...event,touches:[t(startX+dx,150+dy)]});
 if(cancel)home.fire("touchcancel",{});
 home.fire("touchend",{...event,touches:[],changedTouches:[t(startX+dx,150+dy)]});
 flush();return prevented;
}
home.scrollTop=145;assert(gesture(-100,5)>0&&home.dataset.klkTab==="calls","left swipe changes tab");assert(home.scrollTop===0,"new tab starts at top");
home.scrollTop=82;gesture(100,5);assert(home.dataset.klkTab==="chats"&&home.scrollTop===145,"return restores scroll");
assert(gesture(0,120)===0&&home.dataset.klkTab==="chats","vertical scroll not intercepted");
assert(gesture(-20,1)>=0&&home.dataset.klkTab==="chats","short swipe no switch");
assert(gesture(-100,0,{startX:10})===0&&home.dataset.klkTab==="chats","edge gesture ignored");
gesture(-100,0,{cancel:true});assert(home.dataset.klkTab==="chats","canceled swipe ignored");
gesture(-100,0,{multi:true});assert(home.dataset.klkTab==="chats","multitouch ignored");
el.usersOverlay.shown=true;assert(gesture(-100,0)===0&&home.dataset.klkTab==="chats","overlay protects gestures");el.usersOverlay.shown=false;
chat.classList.contains=x=>x==="room-open";assert(gesture(-100,0)===0&&home.dataset.klkTab==="chats","chat protects gestures");chat.classList.contains=()=>false;
tabs[1].click();flush();assert(home.scrollTop===82,"button restores position too");
assert(gesture(100,5,{canCancel:false})===0&&home.dataset.klkTab==="chats","non-cancelable Android move still switches");
assert(gesture(-100,5,{skipMove:true})>0&&home.dataset.klkTab==="calls","quick swipe with only start and end switches");
assert(gesture(0,120,{skipMove:true})===0&&home.dataset.klkTab==="calls","vertical start and end never switch");
 // Multiple tab changes can occur before the next animation frame.
 home.scrollTop=92;
 tabs[0].click();tabs[1].click();flush();
 assert(home.scrollTop===92,"rapid round trip keeps calls offset");
 tabs[0].click();flush();
 assert(home.scrollTop===145,"unrestored chats offset is not overwritten");
 tabs[1].click();flush();
 assert(home.scrollTop===92,"calls offset remains independent");
 // Exercise real drag transforms and cancellation, not just reduced-motion navigation.
 reduced=false;
 const target=new FakeElement("row");target.parentElement=el.callsPanel;
 const event={target,cancelable:true,preventDefault(){}};
 const touch=x=>({clientX:x,clientY:150,identifier:1});
 home.fire("touchstart",{...event,touches:[touch(170)]});
 home.fire("touchmove",{...event,touches:[touch(90)]});flush();
 assert(home.dataset.klkTab==="calls","drag does not select next tab prematurely");
 assert(home.style.getPropertyValue("--klk-swipe-x")==="-80px","active page follows finger");
 assert(home.style.getPropertyValue("--klk-preview-x")==="280px","adjacent page follows same displacement");
 assert(el.updatesPanel.hasAttribute("data-klk-swipe-preview")&&el.updatesPanel.inert,"preview is non-interactive");
 home.fire("touchend",{...event,touches:[],changedTouches:[touch(90)]});settle();
 assert(home.dataset.klkTab==="updates"&&!el.updatesPanel.hasAttribute("data-klk-swipe-preview"),"committed swipe selects and cleans up");
 gesture(20,1);settle();assert(home.dataset.klkTab==="updates","short animated swipe returns");
 gesture(100,0,{cancel:true});settle();assert(home.dataset.klkTab==="updates"&&!el.callsPanel.inert,"cancellation restores preview");

});
