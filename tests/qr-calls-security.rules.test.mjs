import { readFileSync } from "node:fs";
import { before, after, beforeEach, test } from "node:test";
import { initializeTestEnvironment, assertFails, assertSucceeds } from "@firebase/rules-unit-testing";
import { doc, getDoc, setDoc, updateDoc, writeBatch, deleteDoc, serverTimestamp, Timestamp } from "firebase/firestore";

let env;
const db = uid => env.authenticatedContext(uid).firestore();
before(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-klk",
    firestore: { rules: readFileSync("firestore.rules", "utf8") }
  });
});
after(async () => { await env.cleanup(); });
beforeEach(async () => { await env.clearFirestore(); await env.withSecurityRulesDisabled(async c=>{for(const uid of ["alice","bob","charlie"])await setDoc(doc(c.firestore(),"users/"+uid),{uid});}); });

async function seed(path, data) {
  await env.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), path), data);
  });
}
async function conversation() {
  await seed("conversations/alice__bob", {
    members: ["alice", "bob"], createdAt: Timestamp.now()
  });
}

test("QR requiere aprobación del destinatario antes de añadir contacto", async () => {
  await assertSucceeds(setDoc(doc(db("alice"), "qrContactRequests/alice_bob"), {
    from: "alice", to: "bob", status: "pending",
    createdAt: serverTimestamp(), updatedAt: serverTimestamp()
  }));
  await assertFails(setDoc(doc(db("alice"), "qrContacts/alice/members/bob"), {
    uid: "bob", addedAt: serverTimestamp()
  }));
  await assertFails(updateDoc(doc(db("alice"), "qrContactRequests/alice_bob"), {
    status: "approved", updatedAt: serverTimestamp()
  }));
  await assertSucceeds(updateDoc(doc(db("bob"), "qrContactRequests/alice_bob"), {
    status: "approved", updatedAt: serverTimestamp()
  }));
  await assertSucceeds(setDoc(doc(db("alice"), "qrContacts/alice/members/bob"), {
    uid: "bob", addedAt: serverTimestamp()
  }));
});

test("QR directo solo si el destinatario eligió modo directo", async () => {
  await assertSucceeds(setDoc(doc(db("bob"), "contactPrivacy/bob"), {
    mode: "approval", updatedAt: serverTimestamp()
  }));
  await assertFails(setDoc(doc(db("alice"), "qrContacts/alice/members/bob"), {
    uid: "bob", addedAt: serverTimestamp()
  }));
  await assertSucceeds(setDoc(doc(db("bob"), "contactPrivacy/bob"), {
    mode: "direct", updatedAt: serverTimestamp()
  }));
  await assertSucceeds(setDoc(doc(db("alice"), "qrContacts/alice/members/bob"), {
    uid: "bob", addedAt: serverTimestamp()
  }));
});

test("QR impide leer contactos ajenos y bloquea enlaces con usuarios bloqueados", async () => {
  await seed("contactPrivacy/bob", { mode: "direct", updatedAt: Timestamp.now() });
  await seed("userBlocks/bob/blocked/alice", { blockedUid: "alice", createdAt: Timestamp.now() });
  await assertFails(setDoc(doc(db("alice"), "qrContacts/alice/members/bob"), {
    uid: "bob", addedAt: serverTimestamp()
  }));
  await seed("qrContacts/bob/members/alice", { uid: "alice", addedAt: Timestamp.now() });
  await assertFails(getDoc(doc(db("charlie"), "qrContacts/bob/members/alice")));
});

test("llamadas solo para participantes y sin suplantar al llamante", async () => {
  await conversation();
  const call = {
    callerUid: "alice", calleeUid: "bob", conversationId: "alice__bob",
    mode: "audio", status: "ringing", offer: { type: "offer", sdp: "offer-sdp" },
    createdAt: serverTimestamp(), updatedAt: serverTimestamp()
  };
  await assertFails(setDoc(doc(db("charlie"), "calls/fake"), call));
  await assertSucceeds(setDoc(doc(db("alice"), "calls/real"), call));
  await assertFails(getDoc(doc(db("charlie"), "calls/real")));
  await assertSucceeds(getDoc(doc(db("bob"), "calls/real")));
  await assertFails(updateDoc(doc(db("charlie"), "calls/real"), {
    status: "ended", updatedAt: serverTimestamp()
  }));
  await assertFails(updateDoc(doc(db("alice"), "calls/real"), {
    status: "active", answer: { type: "answer", sdp: "fake" },
    updatedAt: serverTimestamp()
  }));
  await assertSucceeds(updateDoc(doc(db("bob"), "calls/real"), {
    status: "active", answer: { type: "answer", sdp: "answer-sdp" },
    updatedAt: serverTimestamp()
  }));
});

test("bloquear durante una llamada revoca señalización y permite cerrarla", async () => {
  await conversation();
  await seed("calls/call", {
    callerUid: "alice", calleeUid: "bob", conversationId: "alice__bob",
    mode: "video", status: "active", offer: { type: "offer", sdp: "sdp" },
    answer: { type: "answer", sdp: "answer-sdp" },
    createdAt: Timestamp.now(), updatedAt: Timestamp.now()
  });
  await seed("calls/call/callerCandidates/one", {
    candidate: "candidate:1 1 udp 1 127.0.0.1 1234 typ host"
  });
  await seed("userBlocks/alice/blocked/bob", { blockedUid: "bob", createdAt: Timestamp.now() });

  await assertFails(getDoc(doc(db("alice"), "calls/call")));
  await assertFails(getDoc(doc(db("bob"), "calls/call")));
  await assertFails(getDoc(doc(db("bob"), "calls/call/callerCandidates/one")));
  await assertFails(updateDoc(doc(db("bob"), "calls/call"), {
    status: "active", answer: { type: "answer", sdp: "another-answer" },
    updatedAt: serverTimestamp()
  }));
  await assertSucceeds(updateDoc(doc(db("alice"), "calls/call"), {
    status: "ended", endedAt: serverTimestamp(), updatedAt: serverTimestamp()
  }));
});

test("candidatos ICE solo pueden ser escritos por el participante correspondiente", async () => {
  await conversation();
  await seed("calls/call", {
    callerUid: "alice", calleeUid: "bob", conversationId: "alice__bob",
    mode: "video", status: "ringing", offer: { type: "offer", sdp: "sdp" },
    createdAt: Timestamp.now(), updatedAt: Timestamp.now()
  });
  const candidate = { candidate: "candidate:1 1 udp 1 127.0.0.1 1234 typ host" };
  await assertSucceeds(setDoc(doc(db("alice"), "calls/call/callerCandidates/one"), candidate));
  await assertFails(setDoc(doc(db("bob"), "calls/call/callerCandidates/two"), candidate));
  await assertSucceeds(setDoc(doc(db("bob"), "calls/call/calleeCandidates/one"), candidate));
  await assertFails(setDoc(doc(db("charlie"), "calls/call/calleeCandidates/two"), candidate));
});

test("QR anti-spam: admin-only switch requires matching atomic guard and enforces cooldown",async()=>{
  await seed("securityConfig/antiAbuse",{enforced:true});
  const alice=db("alice"), bob=db("bob");
  const payload=to=>({from:"alice",to,status:"pending",createdAt:serverTimestamp(),updatedAt:serverTimestamp()});
  const guard=doc(alice,"abuseGuards/alice/actions/qrRequest");
  const send=(to,target="alice_"+to)=>{
    const batch=writeBatch(alice);
    batch.set(doc(alice,"qrContactRequests/alice_"+to),payload(to));
    batch.set(guard,{target,at:serverTimestamp()});
    return batch.commit();
  };
  await assertFails(setDoc(doc(alice,"securityConfig/antiAbuse"),{enforced:false}));
  await assertFails(setDoc(doc(alice,"qrContactRequests/alice_bob"),payload("bob")));
  await assertFails(send("bob","alice_charlie"));
  await assertFails(setDoc(guard,{target:"alice_bob",at:serverTimestamp()}));
  await assertSucceeds(send("bob"));
  await assertFails(send("charlie"));
  await assertFails(deleteDoc(guard));
  await assertFails(getDoc(doc(bob,"abuseGuards/alice/actions/qrRequest")));
  await seed("abuseGuards/alice/actions/qrRequest",{target:"alice_bob",at:Timestamp.fromMillis(Date.now()-10000)});
  await assertSucceeds(send("charlie"));
  await assertFails(send("nonexistent"));
});
test("QR cannot create requests targeting an unactivated identity even during compatibility rollout",async()=>{
  const alice=db("alice");
  await assertFails(setDoc(doc(alice,"qrContactRequests/alice_missing"),{from:"alice",to:"missing",status:"pending",createdAt:serverTimestamp(),updatedAt:serverTimestamp()}));
});
