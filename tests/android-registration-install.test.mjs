import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const start=html.indexOf('function klkIsAndroidBrowser(){'),end=html.indexOf('const registrationLabels=',start);
const installStart=html.indexOf('(function(){\n const apkUrl='),installEnd=html.indexOf('</script>',installStart);
assert.ok(start>=0&&end>start&&installStart>=0&&installEnd>installStart);
function harness({ua='Android',native=false,registered=null,user='new',standalone=false}={}){
 const nodes=new Map(),events={},storage=new Map(),downloads=[];
 if(registered)storage.set('klkNewAndroidRegistration',registered);
 function element(tag){return {tag,style:{},children:[],events:{},hidden:true,setAttribute(){},append(...items){this.children.push(...items);for(const item of items)if(item.id)nodes.set(item.id,item)},remove(){nodes.delete(this.id)},addEventListener(n,fn){this.events[n]=fn}}}
 const button=element('button');nodes.set('installApp',button);
 const document={getElementById:id=>nodes.get(id)||null,createElement:element,body:element('body')};
 const navigator={userAgent:ua};
 const window={navigator,Capacitor:{isNativePlatform:()=>native},matchMedia:()=>({matches:standalone}),addEventListener:(n,fn)=>events[n]=fn,location:{assign:url=>downloads.push(url)},auth:{onAuthStateChanged(fn){fn(user?{uid:user}:null)}}};
 const sessionStorage={getItem:key=>storage.get(key)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
 const run=new Function('window','navigator','document','sessionStorage',html.slice(start,end)+html.slice(installStart,installEnd)+';return {mark:klkMarkNewAndroidRegistration}');
 const api=run(window,navigator,document,sessionStorage);
 return {nodes,events,storage,downloads,button,api};
}
test('new Android registration offers the official APK and never prompts PWA',async()=>{
 const h=harness({registered:'new'}),card=h.nodes.get('klkAndroidWelcome');assert.ok(card);const link=card.children.find(c=>c.tag==='a');assert.equal(link.href,'https://github.com/cedanoconan-coder/klk-android/releases/latest/download/klk-manin.apk');let prevented=false,prompted=false;h.events.beforeinstallprompt({preventDefault(){prevented=true},prompt(){prompted=true}});await h.button.events.click();assert.ok(prevented);assert.equal(prompted,false);assert.deepEqual(h.downloads,[link.href]);link.events.click();assert.equal(h.nodes.has('klkAndroidWelcome'),false);assert.equal(h.storage.size,0);
});
test('existing account or other account does not get welcome',()=>{for(const h of [harness(),harness({registered:'different'})])assert.equal(h.nodes.has('klkAndroidWelcome'),false)});
test('native APK and non-Android browser do not receive Android welcome or registration marker',()=>{for(const h of [harness({native:true,registered:'new'}),harness({ua:'iPhone',registered:'new'})]){assert.equal(h.nodes.has('klkAndroidWelcome'),false);h.storage.clear();h.api.mark('new');assert.equal(h.storage.size,0)}});
test('Android can defer and standalone PWA can migrate',()=>{const h=harness({registered:'new',standalone:true});h.nodes.get('klkAndroidWelcome').children.find(c=>c.tag==='button').events.click();assert.equal(h.nodes.has('klkAndroidWelcome'),false);assert.equal(h.storage.size,0);h.api.mark('another');assert.equal(h.storage.get('klkNewAndroidRegistration'),'another')});
test('all three registration completion paths mark only after profile creation',()=>{assert.match(html,/klkMarkNewAndroidRegistration\(newUser.uid\);\s*registrationStep\(4/);assert.match(html,/if\(created\)klkMarkNewAndroidRegistration\(user.uid\)/);assert.match(html,/klkMarkNewAndroidRegistration\(user.uid\);\s*sessionStorage.removeItem\("klkPendingInvite"\)/)});
