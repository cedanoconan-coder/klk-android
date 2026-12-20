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
  constructor(tag) { this.tag = tag; this.children = []; this.textContent = ""; this.value = ""; this.hidden = false; }
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) { this.children = nodes; }
  insertBefore(node, before) { const index = this.children.indexOf(before); this.children.splice(index < 0 ? this.children.length : index, 0, node); }
  setAttribute() {}
  addEventListener() {}
}
function setup() {
  const elements = new Map(["klkGroupModal", "klkGroupContent", "klkGroupBottom", "klkGroupTitle", "klkGroupBack"].map(id => [id, new Node(id)]));
  elements.get("klkGroupModal").hidden = true;
  const watches = {group: [], list: [], messages: []}, notices = [];
  let authListener;
  const auth = {currentUser: {uid: "member"}, onAuthStateChanged(fn) { authListener = fn; }};
  function watch(kind, options, callback, failure) {
    if (typeof options === "function") { failure = callback; callback = options; }
    const item = {callback, failure, stopped: false};
    watches[kind].push(item);
    return () => { item.stopped = true; };
  }
  const messageRef = {
    orderBy() { return this; }, limit() { return this; },
    onSnapshot(...args) { return watch("messages", ...args); }
  };
  const groupRef = { onSnapshot(...args) { return watch("group", ...args); }, collection() { return messageRef; }};
  const db = {collection() { return {
    doc() { return groupRef; }, where() { return this; },
    onSnapshot(...args) { return watch("list", ...args); }
  }; }};
  const document = {getElementById: id => elements.get(id) || null, createElement: tag => new Node(tag)};
  const storage = new Map();
  const context = vm.createContext({
    document, auth, db, window: {}, alert: message => notices.push(message),
    peopleCache: new Map(), blockedUsers: new Set(),
    localStorage: {getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key)},
    requestAnimationFrame: callback => callback()
  });
  vm.runInContext("(function() {\n" + source + "\nwindow.testGroup = {open, showChat, showList, close};\n})();", context);
  const api = context.window.testGroup;
  api.open();
  const initial = {name: "Grupo", admin: "admin", members: ["member", "admin"]};
  api.showChat("g", initial);
  const snap = (data, metadata = {}) => ({exists: !!data, data: () => data, metadata});
  return {api, elements, watches, notices, initial, snap, changeAccount(uid) { auth.currentUser = {uid}; authListener(auth.currentUser); }};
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
