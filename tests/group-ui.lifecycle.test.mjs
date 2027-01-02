import { readFileSync } from "node:fs";
import vm from "node:vm";
import test from "node:test";
import assert from "node:assert/strict";

// Exercise the real group UI implementation with isolated DOM/Firestore doubles.
// The browser/Android acceptance test remains separate.
const html = readFileSync("index.html", "utf8");
const start = html.indexOf('const modal=document.getElementById("klkGroupModal")');
const end = html.indexOf('const chats=document.getElementById("chatsPanel"),search=document.querySelector(".homeSearch");', start);
assert.ok(start >= 0 && end > start, "Group UI script not found");
const source = html.slice(start, end);

class Node {
  constructor(tag) { this.tag = tag; this.children = []; this.textContent = ""; this.value = ""; this.hidden = false; this.listeners={}; this.isConnected=true; }
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) { this.children = nodes; }
  insertBefore(node, before) { const index = this.children.indexOf(before); this.children.splice(index < 0 ? this.children.length : index, 0, node); }
  setAttribute() {}
  addEventListener(name, callback) {this.listeners[name]=callback;}
  click(){this.clicked=true;}
}
function setup(options={}) {
  const elements = new Map(["klkGroupModal", "klkGroupContent", "klkGroupBottom", "klkGroupTitle", "klkGroupBack", "klkGroupAvatar", "klkGroupSubtitle", "klkGroupMenuAction", "klkGroupCallAction"].map(id => [id, new Node(id)]));
  elements.get("klkGroupModal").hidden = true;
  const watches = {group: [], list: [], messages: []}, notices = [], sounds = [], writes=[], calls=[];
  const authListeners=[],workerEvents={},historyChanges=[];let now = 1000000;
  class TestDate extends Date { static now() { return now; } }
  const auth = {currentUser: {uid: "member",getIdToken:async()=>"test-token"}, onAuthStateChanged(fn) { authListeners.push(fn); }};
  function watch(kind, options, callback, failure) {
    if (typeof options === "function") { failure = callback; callback = options; }
    const item = {callback, failure, stopped: false};
    watches[kind].push(item);
    return () => { item.stopped = true; };
  }
  const sentFiles=[],mediaRequests=[],uploads=[];
  const messageRef = {
    doc(){const id="file"+(sentFiles.length+1);return {id,async set(data){sentFiles.push(data);}};},
    orderBy() { return this; }, limit() { return this; },
    onSnapshot(...args) { return watch("messages", ...args); }
  };
  const groupRef = { onSnapshot(...args) { return watch("group", ...args); }, collection() { return messageRef; }, async get(config){assert.equal(config.source,"server");return {exists:true,data:()=>options.noticeGroup??{name:"Notificación",admin:"admin",members:["member","admin"]}};} };
  const prefRef={async get(config){assert.equal(config.source,"server");return {exists:options.pushUntil!==undefined,data:()=>({muteUntil:options.pushUntil})};},async set(data){if(options.rejectWrite)throw Error("offline");writes.push(data);}};
  const db = {collection(name) { if(name==="users")return {doc:()=>({collection:()=>({doc:()=>prefRef})})};return {
    doc() { return groupRef; }, where() { return this; },
    onSnapshot(...args) { return watch("list", ...args); }
  }; }};
  const document = {getElementById: id => elements.get(id) || null, createElement: tag => new Node(tag)};
  const storage = new Map();
  const context = vm.createContext({
    document, auth, db, Date: TestDate, URLSearchParams, URL, Blob, navigator:{onLine:true},
    getMediaMimeType:file=>file.type||"application/octet-stream",klkRiskyAttachment:()=>false,
    SUPABASE_URL:"https://test.invalid",SUPABASE_PUBLISHABLE_KEY:"test",sendKlkPushForGroup:async()=>{},
    fetch:async(url,options)=>{const body=JSON.parse(options.body);mediaRequests.push(body);return {ok:true,json:async()=>({path:"groups/"+body.groupId+"/member/"+body.messageId+".bin",token:"ticket"})};},
    getSupabaseClient:()=>({storage:{from:()=>({uploadToSignedUrl:async(path,token,blob)=>{uploads.push({path,token,blob});return {};}})}}),window: {
      klkPlayNotificationSound: () => sounds.push("notification"),
      klkStartGroupAudio: async ids=>calls.push({ids:[...ids],mode:"audio"}),
      klkStartGroupVideo: async ids=>calls.push({ids:[...ids],mode:"video"}),
      location:{hash:options.hash??"",pathname:"/klk-android/",search:""},
      history:{state:null,replaceState:(state,title,url)=>historyChanges.push(url)},
      navigator:{serviceWorker:{addEventListener:(name,callback)=>{workerEvents[name]=callback;}}},
      ...(options.groupPush?{klkGroupPushOwner:"member",Capacitor:{Plugins:{KlkIncomingCall:{getPendingGroup:async()=>({groupId:options.noticeId})}}}}:{})
    }, alert: message => notices.push(message),
    firebase:{firestore:{FieldValue:{serverTimestamp:()=>({server:true})}}},klkPrivateLock:()=>{},
    peopleCache: new Map(), blockedUsers: new Set(),
    localStorage: {getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key)},
    requestAnimationFrame: callback => callback()
  });
  vm.runInContext("(function() {\n" + source + "\nwindow.testGroup = {open, showChat, showList, close, groupBack};\n})();", context);
  const api = context.window.testGroup;
  api.open();
  const initial = {name: "Grupo", admin: "admin", members: ["member", "admin"]};
  api.showChat("g", initial);
  const snap = (data, metadata = {}) => ({exists: !!data, data: () => data, metadata});
  return {api, elements, watches, notices, initial, snap, sounds, document, storage, writes, calls, sentFiles,mediaRequests,uploads,openNotice:context.window.klkOpenPendingGroupNotice,
    advance(ms) { now += ms; }, changeAccount(uid) { auth.currentUser = {uid}; for(const listener of authListeners)listener(auth.currentUser); },
    webMessage(data){workerEvents.message({data});},historyChanges};
}
const title = s => s.elements.get("klkGroupTitle").textContent;
const footer = s => s.elements.get("klkGroupBottom").children;
const findText = (node, text) => node.textContent === text || node.children.some(child => findText(child, text));
const last = list => list[list.length - 1];

test("confirmed closure updates the live composer and cleans up old listeners", () => {
  const s = setup();
  const oldGroup = last(s.watches.group), oldMessages = last(s.watches.messages);
  assert.equal(footer(s)[0].tag, "div");
  oldGroup.callback(s.snap({...s.initial, closed: true}, {hasPendingWrites: true}));
  assert.equal(footer(s)[0].tag, "div");
  oldGroup.callback(s.snap({...s.initial, closed: true}, {fromCache: true}));
  assert.equal(footer(s)[0].tag, "div");
  oldGroup.callback(s.snap({...s.initial, closed: true}));
  assert.equal(footer(s)[0].textContent, "Grupo cerrado. Historial disponible.");
  assert.ok(oldGroup.stopped && oldMessages.stopped);
  oldGroup.callback(s.snap({...s.initial, name: "stale"}));
  assert.equal(title(s), "Grupo");
});

test("confirmed rename keeps the composer and role transfer updates administrative controls", () => {
  const s = setup();
  const group = last(s.watches.group);
  const input = footer(s)[0].children[0];
  input.value = "borrador";
  group.callback(s.snap({...s.initial, name: "Renombrado"}));
  assert.equal(title(s), "Renombrado");
  assert.equal(footer(s)[0].children[0], input);
  group.callback(s.snap({...s.initial, name: "Renombrado", admin: "member"}));
  assert.equal(footer(s)[0].children[0].value, "borrador");
  assert.ok(findText(s.elements.get("klkGroupContent"), "Cambiar nombre del grupo"));
  last(s.watches.group).callback(s.snap({...s.initial, name: "Renombrado"}));
  assert.ok(!findText(s.elements.get("klkGroupContent"), "Cambiar nombre del grupo"));
});

test("authorization loss removes chat contents and ignores callbacks from the old scope", () => {
  const s = setup();
  const group = last(s.watches.group), messages = last(s.watches.messages);
  group.failure({code: "permission-denied"});
  assert.equal(title(s), "Grupos KLK");
  assert.ok(group.stopped && messages.stopped);
  assert.equal(s.notices.length, 1);
  group.callback(s.snap({...s.initial, admin: "member"}));
  assert.equal(title(s), "Grupos KLK");
});

test("message permission loss and account changes remove chat contents", () => {
  const s = setup();
  last(s.watches.messages).failure({code: "permission-denied"});
  assert.equal(title(s), "Grupos KLK");
  s.api.showChat("g", s.initial);
  const group = last(s.watches.group), messages = last(s.watches.messages);
  s.changeAccount("other");
  assert.ok(s.elements.get("klkGroupModal").hidden);
  assert.equal(s.elements.get("klkGroupContent").children.length, 0);
  assert.ok(group.stopped && messages.stopped);
});

function findNode(node, condition) {
  if (condition(node)) return node;
  for (const child of node.children) {
    const found = findNode(child, condition);
    if (found) return found;
  }
}
const messageDoc = (id, uid, time, pending = false) => ({
  id, metadata: {hasPendingWrites: pending},
  data: () => ({uid, text: "test", createdAt: {toMillis: () => time}})
});
const messageSnapshot = (docs, metadata = {}) => ({docs, metadata});
const groupContent = s => s.elements.get("klkGroupContent");
const soundButton = s => findNode(groupContent(s), n => n.tag === "button" && /sonido del grupo/.test(n.textContent));
function confirmGroup(s) { last(s.watches.group).callback(s.snap(s.initial)); }
function deliver(s, docs, metadata) { last(s.watches.messages).callback(messageSnapshot(docs, metadata)); }

test("group sound: initial history, cached snapshots, own sends and duplicates are silent", () => {
  const s = setup(); confirmGroup(s);
  const old = messageDoc("old", "admin", 100);
  deliver(s, [old], {fromCache: true});
  deliver(s, [old]);
  assert.equal(s.sounds.length, 0);
  const mine = messageDoc("mine", "member", 101);
  deliver(s, [mine, old]);
  assert.equal(s.sounds.length, 0);
  const peer = messageDoc("peer", "admin", 102);
  deliver(s, [peer, mine, old]);
  assert.equal(s.sounds.length, 1);
  deliver(s, [peer, mine, old]);
  assert.equal(s.sounds.length, 1);
  const sameTime = messageDoc("another-peer", "admin", 102);
  deliver(s, [sameTime, peer, mine, old]);
  assert.equal(s.sounds.length, 2);
  const pending = messageDoc("pending", "admin", 103, true);
  deliver(s, [pending, sameTime, peer]);
  assert.equal(s.sounds.length, 2);
  const confirmed = messageDoc("pending", "admin", 103);
  deliver(s, [confirmed, sameTime, peer]);
  assert.equal(s.sounds.length, 3);
});

test("group sound: 8-hour mute blocks new messages, expires and persists across reopening", () => {
  const s = setup(); confirmGroup(s);
  const old = messageDoc("old", "admin", 100);
  deliver(s, [old]);
  const button = soundButton(s);
  assert.equal(button.textContent, "Silenciar sonido del grupo");
  button.onclick();
  assert.equal(button.textContent, "Activar sonido del grupo");
  const peer = messageDoc("peer", "admin", 101);
  deliver(s, [peer, old]);
  assert.equal(s.sounds.length, 0);
  s.api.showList(); s.api.showChat("g", s.initial); confirmGroup(s);
  assert.equal(soundButton(s).textContent, "Activar sonido del grupo");
  deliver(s, [peer, old]);
  s.advance(8*60*60*1000+1);
  const after = messageDoc("after", "admin", 102);
  deliver(s, [after, peer]);
  assert.equal(s.sounds.length, 1);
  assert.equal(soundButton(s).textContent, "Silenciar sonido del grupo");
});

test("group sound: indefinite mute is isolated by group and can be undone", () => {
  const s = setup(); confirmGroup(s);
  const select = findNode(groupContent(s), n => n.tag === "select" && n.children.some(c => c.value === "always"));
  select.value = "always";
  soundButton(s).onclick();
  s.advance(30*24*60*60*1000);
  assert.equal(soundButton(s).textContent, "Activar sonido del grupo");
  s.api.showChat("another", s.initial);
  assert.equal(soundButton(s).textContent, "Silenciar sonido del grupo");
  s.api.showChat("g", s.initial);
  assert.equal(soundButton(s).textContent, "Activar sonido del grupo");
  soundButton(s).onclick();
  assert.equal(soundButton(s).textContent, "Silenciar sonido del grupo");
});

test("group sound: no sound while hidden, unverified or after leaving the view", () => {
  const s = setup();
  const old = messageDoc("old", "admin", 100);
  deliver(s, [old]);
  const a = messageDoc("a", "admin", 101);
  deliver(s, [a, old]);
  assert.equal(s.sounds.length, 0);
  confirmGroup(s);
  s.document.hidden = true;
  const b = messageDoc("b", "admin", 102);
  deliver(s, [b, a]);
  assert.equal(s.sounds.length, 0);
  s.document.hidden = false;
  const listener = last(s.watches.messages);
  s.api.showList();
  listener.callback(messageSnapshot([messageDoc("c", "admin", 103), b]));
  assert.equal(s.sounds.length, 0);
});

const pushButton=s=>findNode(groupContent(s),n=>n.tag==="button"&&/avisos del grupo/.test(n.textContent));
test("group background alerts: default off, opt-in confirmed, pause persists on server",async()=>{
 const s=setup({groupPush:true});
 await Promise.resolve();await Promise.resolve();
 const button=pushButton(s);
 assert.equal(button.textContent,"Activar avisos del grupo");
 await button.onclick();
 assert.equal(button.textContent,"Pausar avisos del grupo");
 assert.equal(s.writes[0].muteUntil,0);
 await button.onclick();
 assert.ok(s.writes[1].muteUntil>1000000);
 assert.equal(button.textContent,"Activar avisos del grupo");
});
test("group background alerts: failed write never claims enabled",async()=>{
 const s=setup({groupPush:true,rejectWrite:true});
 await Promise.resolve();await Promise.resolve();
 const button=pushButton(s);
 await button.onclick();
 assert.equal(button.textContent,"Activar avisos del grupo");
 assert.equal(s.writes.length,0);
});
test("notification tap opens only a group confirmed by server membership",async()=>{
 const s=setup({groupPush:true,noticeId:"target"});
 await s.openNotice();
 assert.equal(title(s),"Notificación");
 const revoked=setup({groupPush:true,noticeId:"target",noticeGroup:{name:"Private",admin:"other",members:["other"]}});
 await revoked.openNotice();
 assert.equal(title(revoked),"Grupo");
});

test("web group notice: warm browser opens only the signed-in recipient's authorized group",async()=>{
 const s=setup();
 s.webMessage({type:"klk_group_open_v1",groupId:"target",recipientUid:"other"});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(title(s),"Grupo");
 s.webMessage({type:"klk_group_open_v1",groupId:"target",recipientUid:"member"});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(title(s),"Notificación");
 const revoked=setup({noticeGroup:{name:"Private",admin:"other",members:["other"]}});
 revoked.webMessage({type:"klk_group_open_v1",groupId:"target",recipientUid:"member"});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(title(revoked),"Grupo");
});
test("web group notice: cold-start fragment is consumed and membership checked",async()=>{
 const s=setup({hash:"#klkGroupNotice=target&klkGroupRecipient=member"});
 assert.deepEqual(s.historyChanges,["/klk-android/"]);
 await s.openNotice();
 assert.equal(title(s),"Notificación");
 const wrong=setup({hash:"#klkGroupNotice=target&klkGroupRecipient=other"});
 await wrong.openNotice();
 assert.equal(title(wrong),"Grupo");
});

test("expired background mute refreshes the action before making another change",async()=>{
 const s=setup({groupPush:true,pushUntil:1000100});
 await Promise.resolve();await Promise.resolve();
 const button=pushButton(s);
 assert.equal(button.textContent,"Activar avisos del grupo");
 s.advance(101);
 await button.onclick();
 assert.equal(button.textContent,"Pausar avisos del grupo");
 assert.equal(s.writes.length,0);
});

test("group chat opens on conversation, menus and panels preserve the message draft",()=>{
 const s=setup(),root=groupContent(s),menu=findNode(root,n=>n.className==="klkGroupMenu"),panel=findNode(root,n=>n.className==="klkGroupSettings"),chat=findNode(root,n=>n.className==="klkGroupConversation");
 const input=footer(s)[0].children[0];input.value="en progreso";
 assert.ok(menu.hidden&&panel.hidden&&!chat.hidden);
 assert.equal(s.elements.get("klkGroupSubtitle").textContent,"2 participantes");
 s.elements.get("klkGroupMenuAction").onclick();assert.equal(menu.hidden,false);
 findNode(menu,n=>n.textContent==="Información y miembros").onclick();
 assert.ok(menu.hidden&&!panel.hidden&&chat.hidden&&s.elements.get("klkGroupBottom").hidden);
 assert.ok(findText(panel,"Participantes"));
 assert.equal(s.api.groupBack(),true);
 assert.ok(panel.hidden&&!chat.hidden&&!s.elements.get("klkGroupBottom").hidden);
 assert.equal(input.value,"en progreso");
 s.api.showList();assert.equal(s.elements.get("klkGroupMenuAction").hidden,true);
});
test("group style is device-local and scoped to group; search reads recent authorized messages",()=>{
 const s=setup();confirmGroup(s);let root=groupContent(s);
 s.elements.get("klkGroupMenuAction").onclick();findNode(root,n=>n.textContent==="Apariencia").onclick();
 findNode(root,n=>n.textContent==="Lila claro").onclick();
 assert.match(s.elements.get("klkGroupModal").className,/klkGroupLilac/);
 s.api.showChat("another",s.initial);assert.doesNotMatch(s.elements.get("klkGroupModal").className,/klkGroupLilac/);
 s.api.showChat("g",s.initial);assert.match(s.elements.get("klkGroupModal").className,/klkGroupLilac/);
 deliver(s,[messageDoc("new","admin",100)]);
 root=groupContent(s);s.elements.get("klkGroupMenuAction").onclick();findNode(root,n=>n.textContent==="Buscar mensajes").onclick();
 const search=findNode(root,n=>n.className==="klkGroupSearchInput");search.value="test";
 // Snapshot delivery also refreshes the live search.
 deliver(s,[messageDoc("new","admin",100)]);
 assert.ok(findText(root,"1 coincidencia(s) en mensajes recientes."));
 assert.ok(findText(root,"test"));
 last(s.watches.messages).failure({code:"permission-denied"});
 assert.equal(s.elements.get("klkGroupMenuAction").hidden,true);
 assert.ok(!findText(groupContent(s),"test"));
});

test("group calling is restricted to selected members and confirmed membership",async()=>{
 const s=setup(),root=groupContent(s);
 s.elements.get("klkGroupCallAction").onclick();
 const panel=findNode(root,n=>n.className==="klkGroupCallMembers");
 assert.equal(panel.children.length,1);
 panel.children[0].onclick();
 const call=findNode(root,n=>n.textContent==="Llamada de voz");
 await call.onclick();assert.equal(s.calls.length,0);
 confirmGroup(s);
 await call.onclick();assert.equal(s.calls.length,1);assert.deepEqual(s.calls[0].ids,["admin"]);
 last(s.watches.group).failure({code:"permission-denied"});
 await call.onclick();assert.equal(s.calls.length,1);
});

test("group attachments: no picker before server confirmation and no late send after leaving",async()=>{
 const s=setup(),attach=findNode(footer(s)[0],n=>n.className==="klkGroupAttach");
 const panel=footer(s)[1];assert.ok(panel.hidden);
 attach.onclick();assert.ok(panel.hidden);
 confirmGroup(s);attach.onclick();assert.equal(panel.hidden,false);
 const choice=findNode(panel,n=>n.textContent==="Galería"),picker=panel.children[1];
 await choice.onclick();assert.ok(picker.clicked);
 picker.files=[{name:"foto.jpg",type:"image/jpeg",size:5}];
 s.api.showList();picker.listeners.change();await new Promise(r=>setImmediate(r));
 assert.equal(s.mediaRequests.length,0);assert.equal(s.sentFiles.length,0);
});
test("group attachments: selected photo and document use group-bound tickets and neutral upload MIME",async()=>{
 const s=setup();confirmGroup(s);
 const panel=footer(s)[1],picker=panel.children[1],one=new Blob(["photo"],{type:"image/jpeg"}),two=new Blob(["doc"],{type:"application/pdf"});Object.defineProperty(one,"name",{value:"foto.jpg"});Object.defineProperty(two,"name",{value:"archivo.pdf"});
 picker.files=[one,two];picker.listeners.change();await new Promise(r=>setImmediate(r));
 assert.equal(s.sentFiles.length,2);assert.equal(s.mediaRequests.length,2);
 assert.equal(s.sentFiles[0].attachmentStoragePath,"groups/g/member/file1.bin");
 assert.equal(s.sentFiles[1].mimeType,"application/pdf");
 assert.equal(s.uploads[0].blob.type,"application/octet-stream");
 assert.equal(s.sentFiles[0].text,"Archivo: foto.jpg");
});
test("group attachments: invalid size rejected; closed and encrypted groups do not expose the attachment menu",async()=>{
 const s=setup();confirmGroup(s);const picker=footer(s)[1].children[1];
 picker.files=[{name:"huge.zip",size:21*1024*1024,type:"application/zip"}];picker.listeners.change();await new Promise(r=>setImmediate(r));assert.equal(s.sentFiles.length,0);assert.equal(s.mediaRequests.length,0);
 s.api.showChat("g",{...s.initial,closed:true});assert.ok(!findNode(footer(s)[0],n=>n.className==="klkGroupAttach"));
 s.api.showChat("g",{...s.initial,encryptionVersion:1});assert.ok(!findNode(footer(s)[0],n=>n.className==="klkGroupAttach"));
});
test("group attachments: received attachment is visible with file controls but invalid path cannot be opened",()=>{
 const s=setup();confirmGroup(s);
 const file=(id,path)=>({id,metadata:{},data:()=>({uid:"admin",type:"attachment",text:"Archivo: prueba.pdf",fileName:"prueba.pdf",mimeType:"application/pdf",size:5,attachmentStoragePath:path,createdAt:{toMillis:()=>100}})});
 deliver(s,[file("doc","groups/g/admin/doc.bin")]);let root=groupContent(s);assert.ok(findText(root,"prueba.pdf"));assert.ok(findText(root,"Guardar"));
 deliver(s,[file("doc","dm/other/admin/doc.bin")]);assert.ok(findText(root,"prueba.pdf"));assert.ok(!findText(root,"Guardar"));
});
