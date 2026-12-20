import {test} from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {readFileSync} from "node:fs";
import {webcrypto} from "node:crypto";
const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
const start=html.indexOf("// Bloqueo local mediante WebAuthn");
const end=html.indexOf("function klkProfileFieldsChanged",start);
const script=html.slice(start,end);
const legacy="klk-biometric-credential-v1";
const bytes=Uint8Array.from([1,2,3]),cred={type:"public-key",rawId:bytes.buffer};
const record=uid=>JSON.stringify({uid,id:"AQID"});
function harness(initial=[]){
 const store=new Map(initial),nodes=new Map(),events={},nativeEvents={};
 const $=id=>{
  if(!nodes.has(id))nodes.set(id,{style:{display:"none"},open:false,hidden:false,disabled:false,textContent:"",
   addEventListener(name,fn){this[name]=fn;},showModal(){this.open=true;},close(){this.open=false;}});
  return nodes.get(id);
 };
 const auth={currentUser:null},document={hidden:false,addEventListener(name,fn){events[name]=fn;}};
 const options=[], navigator={credentials:{
  async create(o){options.push(o.publicKey);return cred;},async get(o){options.push(o.publicKey);return cred;}
 }};
 const context=vm.createContext({$,auth,document,navigator,location:{hostname:"example.test"},crypto:webcrypto,btoa,atob,Uint8Array,
  localStorage:{getItem:key=>store.get(key)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},
  window:{isSecureContext:true,PublicKeyCredential:class{},Capacitor:{Plugins:{App:{addListener(name,fn){nativeEvents[name]=fn;return Promise.resolve();}}}}},
  klkMediaRecoveryScopeChanged(){},klkScheduleDurableSends(){}
 });
 vm.runInContext(script,context);
 return {store,$,auth,document,navigator,options,
  session(uid){auth.currentUser=uid?{uid}:null;context.klkSyncBiometricSession(auth.currentUser);},
  run:action=>context.klkRunBiometric(action),
  background(){document.hidden=true;events.visibilitychange();},foreground(){document.hidden=false;events.visibilitychange();},
  nativeBackground(){nativeEvents.appStateChange({isActive:false});},nativeForeground(){nativeEvents.appStateChange({isActive:true});},
  locked:()=>$("biometricLock").style.display==="flex"&&$("biometricLock").open};
}
test("existing credential opens modal before chat or asynchronous auth checks",async()=>{
 const app=harness([[legacy,record("a")]]);
 app.session("a");assert.equal(app.locked(),true);
 assert.match(html,/<dialog id="biometricLock"/);
 const auth=html.slice(html.indexOf("auth && auth.onAuthStateChanged(async user => {"));
 assert.ok(auth.indexOf("klkSyncBiometricSession(user)")<auth.indexOf("await "));
 let prevented=false;app.$("biometricLock").cancel({preventDefault(){prevented=true;}});assert.equal(prevented,true);
 assert.equal(await app.run("unlock"),true);assert.equal(app.locked(),false);
 assert.equal(app.options.at(-1).userVerification,"required");
});
test("failed, canceled and mismatched authenticator result never disables the lock",async()=>{
 const app=harness([[legacy,record("a")]]);app.session("a");await app.run("unlock");
 app.navigator.credentials.get=async()=>{throw Object.assign(new Error("cancel"),{name:"NotAllowedError"});};
 assert.equal(await app.run("disable"),false);assert.equal(app.store.get(legacy),record("a"));
 app.navigator.credentials.get=async()=>({type:"public-key",rawId:Uint8Array.of(8).buffer});
 assert.equal(await app.run("disable"),false);assert.equal(app.store.get(legacy),record("a"));
 app.navigator.credentials.get=async()=>cred;
 assert.equal(await app.run("disable"),true);assert.equal(app.store.has(legacy),false);
});
test("another account can enable its own protection without changing legacy owner",async()=>{
 const app=harness([[legacy,record("a")]]);app.session("b");assert.equal(app.locked(),false);
 assert.equal(await app.run("enable"),true);assert.equal(app.store.get(legacy),record("a"));
 assert.equal(JSON.parse(app.store.get(legacy+":b")).uid,"b");
 app.session("a");assert.equal(app.locked(),true);await app.run("unlock");
 app.session("b");assert.equal(app.locked(),true);await app.run("unlock");await app.run("disable");
 assert.equal(app.store.has(legacy+":b"),false);assert.equal(app.store.get(legacy),record("a"));
});
test("switching accounts invalidates delayed registration and verification",async()=>{
 const app=harness([[legacy,record("a")]]);app.session("a");let resolve;
 app.navigator.credentials.get=()=>new Promise(r=>{resolve=r;});
 const pending=app.run("unlock");app.session("b");app.session("a");resolve(cred);
 assert.equal(await pending,false);assert.equal(app.locked(),true);
 app.session("b");app.navigator.credentials.create=()=>new Promise(r=>{resolve=r;});
 const registration=app.run("enable");app.session("a");resolve(cred);
 assert.equal(await registration,false);assert.equal(app.store.has(legacy+":b"),false);assert.equal(app.locked(),true);
});
test("enabled account relocks on background and manual lock; no background unlock",async()=>{
 const app=harness();app.session("a");assert.equal(await app.run("enable"),true);
 assert.equal(app.options[0].authenticatorSelection.userVerification,"required");
 assert.equal(app.locked(),false);app.background();assert.equal(app.locked(),true);
 assert.equal(await app.run("unlock"),false);assert.equal(app.locked(),true);
 app.foreground();assert.equal(await app.run("unlock"),true);assert.equal(app.locked(),false);
 app.nativeBackground();assert.equal(app.locked(),true);assert.equal(await app.run("unlock"),false);app.nativeForeground();
 await app.run("unlock");app.$("klkBiometricLockNow").click();assert.equal(app.locked(),true);
});
test("Android hardware Back cannot dismiss the locked view or invoke chat controls",()=>{
 const back=readFileSync(new URL("../android-back-navigation.js",import.meta.url),"utf8");
 assert.match(back,/app.addListener\("backButton",\(\{canGoBack\}=\{\}\)=>\{\s*if\(visible\("biometricLock"\)\)\{app.minimizeApp/);
});
