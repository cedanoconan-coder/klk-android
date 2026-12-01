const test = require('node:test');
const assert = require('node:assert/strict');
const { create } = require('../klk-nearby-chat.js');

const alice = 'firebaseUserAlice', bob = 'firebaseUserBob';
const cid = [alice, bob].sort().join('__');
class MemoryStorage {
  constructor() { this.map = new Map(); }
  getItem(key) { return this.map.get(key) || null; }
  setItem(key, value) { this.map.set(key, value); }
}
class NearbyFake {
  constructor() { this.handlers = new Map(); this.sent = []; this.uid = null; this.peer = null; this.stopCalls = 0; this.requestedPeers = []; }
  async addListener(name, callback) {
    if (!this.handlers.has(name)) this.handlers.set(name, new Set());
    this.handlers.get(name).add(callback);
    return { remove: async () => this.handlers.get(name).delete(callback) };
  }
  emit(name, event) {
    for (const callback of (this.handlers.get(name) || [])) callback(event);
  }
  async start({ uid }) { this.uid = uid; return { started: true }; }
  async stop() { this.stopCalls++; this.peer = null; }
  async connectPeer({ uid }) { this.requestedPeers.push(uid); return { connecting: true }; }
  pairWith(other) {
    this.peer = other; other.peer = this;
    this.emit('connection', { uid: other.uid, connected: true });
    other.emit('connection', { uid: this.uid, connected: true });
  }
  async send({ uid, packet }) {
    if (!this.peer || this.peer.uid !== uid) throw new Error('offline');
    this.sent.push(JSON.parse(packet));
    this.peer.emit('packet', { uid: this.uid, packet });
  }
}
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const message = (id='firestoreId123') => ({id,cid,uid:alice,to:bob,text:'KLK sin internet',at:Date.now()});

test('El botón solicita conexión con el contacto elegido sin reiniciar Nearby', async t => {
  const native = new NearbyFake();
  const bridge = create({storage:new MemoryStorage(),plugin:native});
  t.after(async()=>{await bridge.stop();});
  await bridge.start(alice);
  assert.equal(await bridge.reconnect(bob),true);
  assert.deepEqual(native.requestedPeers,[bob]);
  assert.equal(native.stopCalls,0);
});

test('Nearby entrega el texto al segundo teléfono, confirma recepción y deduplica por ID', async t => {
  const nativeA=new NearbyFake(),nativeB=new NearbyFake();
  const bridgeA=create({storage:new MemoryStorage(),plugin:nativeA});
  const bridgeB=create({storage:new MemoryStorage(),plugin:nativeB});
  t.after(async()=>{await bridgeA.stop();await bridgeB.stop();});
  await bridgeA.start(alice);await bridgeB.start(bob);
  bridgeA.queue(message()); // sin conexión física: queda en cola local
  assert.equal(bridgeB.list(cid).length,0);
  nativeA.pairWith(nativeB);
  await tick();await tick();
  assert.equal(bridgeB.list(cid).length,1);
  assert.equal(bridgeB.list(cid)[0].text,'KLK sin internet');
  assert.equal(bridgeA.list(cid)[0].delivered,true); // ACK desde el otro teléfono
  nativeB.emit('packet',{uid:alice,packet:JSON.stringify(nativeA.sent[0])});
  await tick();
  assert.equal(bridgeB.list(cid).length,1);
  // Al recibir el mismo ID por Firebase, la copia de Nearby desaparece.
  bridgeB.prune(cid,['firestoreId123']);
  assert.equal(bridgeB.list(cid).length,0);
  bridgeA.prune(cid,['firestoreId123']);
  assert.equal(bridgeA.list(cid).length,0);
  await bridgeA.stop();await bridgeB.stop();
});

test('Mensajes pendientes sobreviven a reinicio local y se reenvían al reconectar', async t=>{
  const storage=new MemoryStorage(),oldNative=new NearbyFake();
  const previous=create({storage,plugin:oldNative});
  t.after(async()=>{await previous.stop();});
  await previous.start(alice);
  previous.queue(message('persistedId456'));
  await previous.stop();
  const newNative=new NearbyFake(),recipientNative=new NearbyFake();
  const restored=create({storage,plugin:newNative});
  const recipient=create({storage:new MemoryStorage(),plugin:recipientNative});
  t.after(async()=>{await restored.stop();await recipient.stop();});
  await restored.start(alice);await recipient.start(bob);
  newNative.pairWith(recipientNative);
  await tick();await tick();
  assert.equal(recipient.list(cid).length,1);
  assert.equal(restored.list(cid)[0].delivered,true);
  await restored.stop();await recipient.stop();
});

test('La bandeja local conserva mensajes aunque el plugin Nearby no esté disponible', async t=>{
  const storage=new MemoryStorage();
  const errors=[];
  const first=create({storage,plugin:null,onError:message=>errors.push(message)});
  t.after(async()=>{await first.stop();});
  assert.equal(await first.start(alice),false);
  assert.equal(first.queue(message('savedWithoutNearby789')),true);
  assert.equal(first.list(cid).length,1);
  await first.stop();

  const restored=create({storage,plugin:null,onError:message=>errors.push(message)});
  t.after(async()=>{await restored.stop();});
  assert.equal(await restored.start(alice),false);
  assert.equal(restored.list(cid).length,1);
  assert.equal(restored.list(cid)[0].id,'savedWithoutNearby789');
  assert.ok(errors.some(message=>message.includes('plugin Android no disponible')));
});

test('Rechaza remitentes falsos, destinatarios ajenos y conversaciones diferentes',async t=>{
  const device=new NearbyFake();
  const receiver=create({storage:new MemoryStorage(),plugin:device});
  t.after(async()=>{await receiver.stop();});
  await receiver.start(bob);
  device.emit('connection',{uid:alice,connected:true});
  const valid=message('safeId123456');
  const badCases=[
    {...valid,uid:'fakeUser123'},
    {...valid,to:'thirdUser222'},
    {...valid,cid:'different__conversation'},
    {...valid,text:''},
    {...valid,id:'../../bad'}
  ];
  for(const packet of badCases)device.emit('packet',{uid:alice,packet:JSON.stringify({...packet,v:1,kind:'text'})});
  await tick();
  assert.equal(receiver.list(cid).length,0);
  device.emit('packet',{uid:alice,packet:JSON.stringify({...valid,v:1,kind:'text'})});
  await tick();
  assert.equal(receiver.list(cid).length,1);
  await receiver.stop();
});
