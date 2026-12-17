import { readFileSync } from "node:fs";
import { before, after, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds
} from "@firebase/rules-unit-testing";
import {
  collection,
  query,
  where,
  doc,
  getDoc,
  getDocs,
  setDoc,
  deleteDoc,
  writeBatch,
  Timestamp,
  serverTimestamp
} from "firebase/firestore";

let testEnv;

before(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: "demo-klk",
    firestore: { rules: readFileSync("firestore.rules", "utf8") }
  });
});

after(async () => {
  await testEnv.cleanup();
});

beforeEach(async (t) => {
  await testEnv.clearFirestore();
  // Existing member fixtures must model activated accounts; registration tests
  // still create their own profiles by invitation.
  if (/invitaci[oó]n válida|invitations|invitation redemption|sin perfil KLK|activación obligatoria|el teléfono declarado/i.test(t.name)) return;
  const members=["member-1","member-2","visitor","outsider","owner","member","BMJ63X7P9oSvv9NuxtNogZ20FIH2","member-a","reporter-member","elegido","excluido","support-owner","support-other"];
  await testEnv.withSecurityRulesDisabled(async ctx=>{
    for(const uid of members)await setDoc(doc(ctx.firestore(),"users/"+uid),{uid,displayName:"Miembro "+uid});
  });
});

async function seedPublicProfile(uid, directoryVisible = true) {
  await testEnv.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), "publicProfiles/" + uid), {
      uid, displayName: "Miembro " + uid, directoryVisible, updatedAt: Timestamp.now()
    });
  });
}

async function seedConversation(a = "member-1", b = "member-2") {
  const members = [a, b].sort();
  await testEnv.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), "conversations/" + members.join("__")), {
      members, createdAt: Timestamp.now()
    });
  });
}

test("bloquea perfiles privados sin iniciar sesión", async () => {
  const db = testEnv.unauthenticatedContext().firestore();
  await assertFails(getDoc(doc(db, "users/member-1")));
});

test("cada usuario solo puede leer su perfil privado", async () => {
  await testEnv.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), "users/member-1"), {
      uid: "member-1", email: "private@example.com"
    });
  });
  const owner = testEnv.authenticatedContext("member-1", {email:"private@example.com"}).firestore();
  const outsider = testEnv.authenticatedContext("member-2").firestore();
  await assertSucceeds(getDoc(doc(owner, "users/member-1")));
  await assertFails(getDoc(doc(outsider, "users/member-1")));
  await assertFails(getDocs(collection(outsider, "users")));
});

test("el propietario puede actualizar su perfil aunque el correo del token esté desactualizado", async () => {
  await testEnv.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), "users/member-1"), {
      uid:"member-1", email:"old@example.com", displayName:"Miembro",
      updatedAt:Timestamp.now()
    });
  });
  const owner = testEnv.authenticatedContext("member-1", {email:"old@example.com"}).firestore();
  const outsider = testEnv.authenticatedContext("member-2").firestore();
  await assertSucceeds(setDoc(doc(owner,"users/member-1"), {
    uid:"member-1", email:"new@example.com", displayName:"Miembro actualizado",
    updatedAt:serverTimestamp()
  }, {merge:true}));
  await assertFails(setDoc(doc(outsider,"users/member-1"), {
    uid:"member-1", email:"intruso@example.com", displayName:"Intruso",
    updatedAt:serverTimestamp()
  }, {merge:true}));
});

test("el propietario puede guardar su perfil si el token no incluye correo", async () => {
  await testEnv.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), "users/member-1"), {
      uid:"member-1", email:"member@example.com", displayName:"Miembro",
      updatedAt:Timestamp.now()
    });
  });
  const owner = testEnv.authenticatedContext("member-1").firestore();
  await assertSucceeds(setDoc(doc(owner,"users/member-1"), {
    uid:"member-1", email:"", displayName:"Miembro",
    updatedAt:serverTimestamp()
  }, {merge:true}));
});

test("rechaza crear un perfil sin una invitación válida", async () => {
  const db = testEnv.authenticatedContext("member-1", {email:"member1@example.com"}).firestore();
  await assertFails(setDoc(doc(db, "users/member-1"), {
    uid:"member-1", email:"member1@example.com", displayName:"Miembro",
    updatedAt:serverTimestamp(), inviteCode:"inexistente", invitedBy:"admin"
  }));
});

test("el directorio solo expone perfiles con visibilidad activada", async () => {
  await seedPublicProfile("visible", true);
  await seedPublicProfile("hidden", false);
  const db = testEnv.authenticatedContext("visitor").firestore();
  const visible = await assertSucceeds(getDocs(query(collection(db,"publicProfiles"),where("directoryVisible","==",true))));
  assert.equal(visible.size, 1);
  assert.equal(visible.docs[0].id, "visible");
  await assertFails(getDoc(doc(db,"publicProfiles/hidden")));
});

test("los perfiles públicos no pueden incluir correo electrónico", async () => {
  const db = testEnv.authenticatedContext("member-1").firestore();
  await assertFails(setDoc(doc(db,"publicProfiles/member-1"), {
    uid:"member-1",displayName:"Miembro",email:"private@example.com",
    directoryVisible:true,updatedAt:serverTimestamp()
  }));
});

test("un miembro puede publicar su perfil público sin mostrarlo en el directorio", async () => {
  const db = testEnv.authenticatedContext("member-1").firestore();
  await assertSucceeds(setDoc(doc(db,"publicProfiles/member-1"), {
    uid:"member-1",displayName:"Miembro",about:"Hola",directoryVisible:false,updatedAt:serverTimestamp()
  }));
});

test("bloquea la colección global heredada de mensajes y las solicitudes antiguas", async () => {
  const db = testEnv.authenticatedContext("member-1", {email:"member1@example.com"}).firestore();
  await assertFails(getDocs(collection(db, "messages")));
  await assertFails(setDoc(doc(db, "messages/message-1"), {text:"No debe guardarse aquí"}));
  await assertFails(getDocs(collection(db, "contactRequests")));
  await assertFails(setDoc(doc(db, "contactRequests/member-1__member-2"), {status:"pending"}));
});

test("permite iniciar una conversación directamente con un perfil visible", async () => {
  await seedPublicProfile("member-2", true);
  const db = testEnv.authenticatedContext("member-1").firestore();
  await assertSucceeds(setDoc(doc(db, "conversations/member-1__member-2"), {
    members:["member-1","member-2"], createdAt:serverTimestamp()
  }));
});

test("un miembro también puede iniciar el chat cuando su UID queda en la segunda posición", async () => {
  await seedPublicProfile("member-1", true);
  const db = testEnv.authenticatedContext("member-2").firestore();
  await assertSucceeds(setDoc(doc(db, "conversations/member-1__member-2"), {
    members:["member-1","member-2"], createdAt:serverTimestamp()
  }));
});

test("cada miembro puede listar sus propias conversaciones", async () => {
  await seedConversation();
  const member = testEnv.authenticatedContext("member-1").firestore();
  const outsider = testEnv.authenticatedContext("outsider").firestore();
  await assertFails(getDocs(collection(member,"conversations")));
  const own = await assertSucceeds(getDocs(query(
    collection(member,"conversations"),where("members","array-contains","member-1")
  )));
  assert.equal(own.size,1);
  const none = await assertSucceeds(getDocs(query(
    collection(outsider,"conversations"),where("members","array-contains","outsider")
  )));
  assert.equal(none.size,0);
});

test("rechaza iniciar conversaciones con perfiles ocultos", async () => {
  await seedPublicProfile("member-2", false);
  const db = testEnv.authenticatedContext("member-1").firestore();
  await assertFails(setDoc(doc(db, "conversations/member-1__member-2"), {
    members:["member-1","member-2"], createdAt:serverTimestamp()
  }));
});

test("solo los miembros pueden leer y enviar mensajes privados", async () => {
  await seedConversation();
  const member = testEnv.authenticatedContext("member-1", {email:"member1@example.com"}).firestore();
  const recipient = testEnv.authenticatedContext("member-2", {email:"member2@example.com"}).firestore();
  const outsider = testEnv.authenticatedContext("outsider", {email:"outsider@example.com"}).firestore();
  const message = {
    type:"text", text:"Hola", email:"member1@example.com", uid:"member-1",
    displayName:"Miembro Uno", createdAt:serverTimestamp()
  };
  await assertSucceeds(setDoc(doc(member,"conversations/member-1__member-2/messages/message-1"),message));
  // UID is the authoritative sender identity; a missing/stale email claim must not block delivery.
  const {email: _email, ...messageWithoutEmail} = message;
  await assertSucceeds(setDoc(doc(member,"conversations/member-1__member-2/messages/message-2"),messageWithoutEmail));
  await assertSucceeds(getDoc(doc(recipient,"conversations/member-1__member-2/messages/message-1")));
  await assertSucceeds(getDoc(doc(recipient,"conversations/member-1__member-2/messages/message-2")));
  await assertFails(getDoc(doc(outsider,"conversations/member-1__member-2/messages/message-1")));
  await assertFails(setDoc(doc(outsider,"conversations/member-1__member-2/messages/message-2"),{
    ...message, uid:"outsider", email:"outsider@example.com"
  }));
});

test("rechaza mensajes con identidad de remitente incorrecta", async () => {
  await seedConversation();
  const db = testEnv.authenticatedContext("member-1", {email:"member1@example.com"}).firestore();
  await assertFails(setDoc(doc(db,"conversations/member-1__member-2/messages/invalid"),{
    type:"text",text:"No debe enviarse",email:"someone-else@example.com",
    uid:"member-1",displayName:123,createdAt:serverTimestamp()
  }));
});

test("permite enviar stickers autorizados y rechaza contenido arbitrario", async () => {
  await seedConversation();
  const db = testEnv.authenticatedContext("member-1", {email:"member1@example.com"}).firestore();
  await assertSucceeds(setDoc(doc(db,"conversations/member-1__member-2/messages/sticker-ok"),{
    type:"sticker",text:"😂",email:"member1@example.com",uid:"member-1",
    displayName:"Miembro Uno",createdAt:serverTimestamp()
  }));
  await assertFails(setDoc(doc(db,"conversations/member-1__member-2/messages/sticker-invalid"),{
    type:"sticker",text:"contenido no autorizado",email:"member1@example.com",
    uid:"member-1",displayName:"Miembro Uno",createdAt:serverTimestamp()
  }));
});

test("solo el autor y sus contactos QR autorizados pueden consultar estados", async () => {
  await seedPublicProfile("owner", false);
  await testEnv.withSecurityRulesDisabled(async context => {
    const admin=context.firestore();
    await setDoc(doc(admin,"statuses/status-visible"),{
      uid:"owner",displayName:"Propietario",type:"text",text:"Hola",
      createdAt:Timestamp.now(),expiresAt:Timestamp.fromMillis(Date.now()+24*60*60*1000)
    });
    await setDoc(doc(admin,"qrContacts/owner/members/member"),{uid:"member",addedAt:Timestamp.now()});
  });
  const owner=testEnv.authenticatedContext("owner").firestore();
  const member=testEnv.authenticatedContext("member").firestore();
  const outsider=testEnv.authenticatedContext("outsider").firestore();
  await assertSucceeds(getDoc(doc(owner,"statuses/status-visible")));
  await assertSucceeds(getDoc(doc(member,"statuses/status-visible")));
  await assertFails(getDoc(doc(outsider,"statuses/status-visible")));
  await assertSucceeds(getDocs(query(collection(member,"statuses"),where("uid","==","owner"))));
  await assertFails(getDocs(query(collection(outsider,"statuses"),where("expiresAt",">",Timestamp.fromMillis(Date.now())))));
  await assertFails(getDoc(doc(testEnv.unauthenticatedContext().firestore(),"statuses/status-visible")));
});

test("solo contactos autorizados pueden reaccionar y registrar vistas", async () => {
  await seedPublicProfile("owner", false);
  await testEnv.withSecurityRulesDisabled(async context => {
    const admin = context.firestore();
    await setDoc(doc(admin,"statuses/status-interactions"),{
      uid:"owner",displayName:"Propietario",type:"text",text:"Estado",
      createdAt:Timestamp.now(),expiresAt:Timestamp.fromMillis(Date.now()+24*60*60*1000)
    });
    await setDoc(doc(admin,"qrContacts/owner/members/member"),{uid:"member",addedAt:Timestamp.now()});
  });
  const member = testEnv.authenticatedContext("member").firestore();
  const outsider = testEnv.authenticatedContext("outsider").firestore();
  await assertSucceeds(setDoc(doc(member,"statuses/status-interactions/likes/member"),{
    uid:"member",displayName:"Miembro",likedAt:serverTimestamp()
  }));
  await assertSucceeds(setDoc(doc(member,"statuses/status-interactions/views/member"),{
    uid:"member",displayName:"Miembro",viewedAt:serverTimestamp()
  }));
  await assertSucceeds(getDoc(doc(member,"statuses/status-interactions/likes/member")));
  await assertFails(getDoc(doc(outsider,"statuses/status-interactions/likes/member")));
  await assertFails(setDoc(doc(outsider,"statuses/status-interactions/likes/outsider"),{
    uid:"outsider",displayName:"Desconocido",likedAt:serverTimestamp()
  }));
  await assertFails(setDoc(doc(outsider,"statuses/status-interactions/views/outsider"),{
    uid:"outsider",displayName:"Desconocido",viewedAt:serverTimestamp()
  }));
});

test("permite crear una llamada solo dentro de una conversación privada", async () => {
  await seedConversation();
  const db = testEnv.authenticatedContext("member-1").firestore();
  await assertSucceeds(setDoc(doc(db,"calls/call-1"),{
    callerUid:"member-1",calleeUid:"member-2",conversationId:"member-1__member-2",
    mode:"audio",status:"ringing",offer:{type:"offer",sdp:"offer-sdp"},
    createdAt:serverTimestamp(),updatedAt:serverTimestamp()
  }));
});


test("cada usuario administra su propia lista de bloqueos y no puede leer la de otros", async () => {
  const owner = testEnv.authenticatedContext("member-1").firestore();
  const other = testEnv.authenticatedContext("member-2").firestore();
  const blockRef = doc(owner, "userBlocks/member-1/blocked/member-2");
  await assertSucceeds(setDoc(blockRef, {blockedUid:"member-2",createdAt:serverTimestamp()}));
  await assertSucceeds(getDoc(blockRef));
  await assertFails(getDoc(doc(other, "userBlocks/member-1/blocked/member-2")));
  await assertFails(setDoc(doc(owner, "userBlocks/member-1/blocked/member-1"), {
    blockedUid:"member-1",createdAt:serverTimestamp()
  }));
  await assertSucceeds(deleteDoc(blockRef));
});

test("un bloqueo impide abrir y leer la conversación para ambos participantes", async () => {
  await seedConversation();
  await testEnv.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), "userBlocks/member-1/blocked/member-2"), {
      blockedUid:"member-2",createdAt:Timestamp.now()
    });
  });
  const first = testEnv.authenticatedContext("member-1").firestore();
  const second = testEnv.authenticatedContext("member-2").firestore();
  await assertFails(getDoc(doc(first, "conversations/member-1__member-2")));
  await assertFails(getDoc(doc(second, "conversations/member-1__member-2")));
  await assertFails(getDocs(collection(first, "conversations/member-1__member-2/messages")));
  await assertFails(getDocs(collection(second, "conversations/member-1__member-2/messages")));
});

test("la configuración de mensajes temporales solo la pueden cambiar los miembros del chat", async () => {
  await seedConversation();
  const member = testEnv.authenticatedContext("member-1").firestore();
  const outsider = testEnv.authenticatedContext("outsider").firestore();
  const settings = doc(member, "conversations/member-1__member-2/settings/disappearingMessages");
  await assertSucceeds(setDoc(settings, {
    durationHours: 24, updatedAt: serverTimestamp(), updatedBy: "member-1"
  }));
  await assertFails(getDoc(doc(outsider, "conversations/member-1__member-2/settings/disappearingMessages")));
  await assertFails(setDoc(doc(outsider, "conversations/member-1__member-2/settings/disappearingMessages"), {
    durationHours: 0, updatedAt: serverTimestamp(), updatedBy: "outsider"
  }));
});

test("rechaza duraciones temporales no permitidas", async () => {
  await seedConversation();
  const member = testEnv.authenticatedContext("member-1").firestore();
  await assertFails(setDoc(doc(member, "conversations/member-1__member-2/settings/disappearingMessages"), {
    durationHours: 48, updatedAt: serverTimestamp(), updatedBy: "member-1"
  }));
});

test("cuando los mensajes temporales están activos, no acepta mensajes sin fecha de expiración", async () => {
  await seedConversation();
  await testEnv.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), "conversations/member-1__member-2/settings/disappearingMessages"), {
      durationHours: 24, updatedAt: Timestamp.now(), updatedBy: "member-1"
    });
  });
  const db = testEnv.authenticatedContext("member-1", {email:"member1@example.com"}).firestore();
  await assertFails(setDoc(doc(db, "conversations/member-1__member-2/messages/without-expiry"), {
    type:"text", text:"Este mensaje debe tener expiración", uid:"member-1",
    email:"member1@example.com", displayName:"Miembro Uno", createdAt:serverTimestamp()
  }));
});

test("permite mensajes normales sin expiración cuando la función está desactivada", async () => {
  await seedConversation();
  await testEnv.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), "conversations/member-1__member-2/settings/disappearingMessages"), {
      durationHours: 0, updatedAt: Timestamp.now(), updatedBy: "member-1"
    });
  });
  const db = testEnv.authenticatedContext("member-1", {email:"member1@example.com"}).firestore();
  await assertSucceeds(setDoc(doc(db, "conversations/member-1__member-2/messages/normal"), {
    type:"text", text:"Mensaje normal", uid:"member-1",
    email:"member1@example.com", displayName:"Miembro Uno", createdAt:serverTimestamp()
  }));
});


test("admin can list activated users but other users cannot", async () => {
  await testEnv.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), "users/member-a"), {
      uid: "member-a", email: "a@example.test", displayName: "Member A", updatedAt: Timestamp.now()
    });
    await setDoc(doc(context.firestore(), "users/member-b"), {
      uid: "member-b", email: "b@example.test", displayName: "Member B", updatedAt: Timestamp.now()
    });
  });
  const admin = testEnv.authenticatedContext("BMJ63X7P9oSvv9NuxtNogZ20FIH2").firestore();
  const member = testEnv.authenticatedContext("member-a").firestore();
  await assertSucceeds(getDocs(collection(admin, "users")));
  await assertFails(getDocs(collection(member, "users")));
  await assertSucceeds(getDoc(doc(member, "users/member-a")));
  await assertFails(getDoc(doc(member, "users/member-b")));
});


test("permite un reporte válido y bloquea un segundo reporte de la misma cuenta", async () => {
  await seedPublicProfile("reported-member", true);
  const db = testEnv.authenticatedContext("reporter-member").firestore();
  const reportRef = doc(db, "accountReports/reporter-member/reports/reported-member");
  const report = {
    reporterUid: "reporter-member",
    targetUid: "reported-member",
    reason: "spam",
    details: "Mensaje no solicitado",
    relatedConversationId: "",
    createdAt: serverTimestamp()
  };
  await assertSucceeds(setDoc(reportRef, report));
  await assertFails(setDoc(reportRef, { ...report, details: "Intento duplicado" }));
});

test("bloquea reportes sin sesión, contra uno mismo y de perfiles inexistentes", async () => {
  const unauthenticated = testEnv.unauthenticatedContext().firestore();
  await assertFails(setDoc(doc(unauthenticated, "accountReports/reporter-member/reports/reported-member"), {
    reporterUid: "reporter-member", targetUid: "reported-member", reason: "spam",
    details: "", relatedConversationId: "", createdAt: serverTimestamp()
  }));

  const db = testEnv.authenticatedContext("reporter-member").firestore();
  await assertFails(setDoc(doc(db, "accountReports/reporter-member/reports/reporter-member"), {
    reporterUid: "reporter-member", targetUid: "reporter-member", reason: "spam",
    details: "", relatedConversationId: "", createdAt: serverTimestamp()
  }));
  await assertFails(setDoc(doc(db, "accountReports/reporter-member/reports/missing-profile"), {
    reporterUid: "reporter-member", targetUid: "missing-profile", reason: "spam",
    details: "", relatedConversationId: "", createdAt: serverTimestamp()
  }));
});

test("permite mensajes cifrados antes del consentimiento del segundo teléfono y bloquea texto claro tras el primero", async () => {
  await seedConversation();
  const db = testEnv.authenticatedContext("member-1").firestore();
  const conversationId = "member-1__member-2";
  const messages = collection(db, "conversations/" + conversationId + "/messages");
  await assertSucceeds(setDoc(doc(messages, "encrypted-first"), {
    type: "encrypted", uid: "member-1", encryptionVersion: 1, deviceId: "DEVICE1",
    encryptedContent: {
      protocol: "klk-e2ee-v1", room_id: "!room:klk.local", event_type: "m.room.encrypted",
      content: {
        algorithm: "m.megolm.v1.aes-sha2", ciphertext: "opaque-ciphertext",
        sender_key: "opaque-sender-key"
      }
    },
    createdAt: serverTimestamp()
  }));

  await assertSucceeds(setDoc(doc(db, "conversations/" + conversationId + "/e2eeConsents/member-1"), {
    protocol: "klk-e2ee-v1", deviceSetCode: "0123456789ABCDEF0123456789ABCDEF",
    consentedAt: serverTimestamp()
  }));
  await assertFails(setDoc(doc(messages, "plaintext-after-opt-in"), {
    type: "text", text: "no debe guardarse", uid: "member-1", createdAt: serverTimestamp()
  }));
});

test("estado dedicado: solo autor y contacto seleccionado; consultas y reacciones privadas", async () => {
  const id="restricted_ABCDEFGHIJKLMNOPQRST";
  await testEnv.withSecurityRulesDisabled(async context => {
    const admin=context.firestore();
    for(const uid of ["elegido","excluido"])await setDoc(doc(admin,"qrContacts/owner/members/"+uid),{uid});
  });
  const owner=testEnv.authenticatedContext("owner").firestore();
  const elegido=testEnv.authenticatedContext("elegido").firestore();
  const excluido=testEnv.authenticatedContext("excluido").firestore();
  const outsider=testEnv.authenticatedContext("outsider").firestore();
  const payload={uid:"owner",displayName:"Autor",type:"text",text:"Dedicado",audienceMode:"person",audienceUids:["elegido"],createdAt:serverTimestamp(),expiresAt:Timestamp.fromMillis(Date.now()+86400000)};
  const path="restrictedStatuses/"+id;
  await assertSucceeds(setDoc(doc(owner,path),payload));
  await assertSucceeds(getDoc(doc(owner,path)));
  await assertSucceeds(getDoc(doc(elegido,path)));
  await assertFails(getDoc(doc(excluido,path)));
  await assertFails(getDoc(doc(outsider,path)));
  await assertSucceeds(getDocs(query(collection(elegido,"restrictedStatuses"),where("uid","==","owner"),where("audienceUids","array-contains","elegido"))));
  await assertFails(getDocs(query(collection(excluido,"restrictedStatuses"),where("uid","==","owner"))));
  await assertSucceeds(getDocs(query(collection(owner,"restrictedStatuses"),where("uid","==","owner"))));
  await assertFails(setDoc(doc(owner,path),{audienceUids:["excluido"]},{merge:true}));
  await assertFails(setDoc(doc(owner,"restrictedStatuses/restricted_ZYXWVUTSRQPONMLKJIHG"),{...payload,audienceUids:["elegido","excluido"]}));
  await assertSucceeds(setDoc(doc(elegido,path+"/likes/elegido"),{uid:"elegido",displayName:"Elegido",likedAt:serverTimestamp()}));
  await assertFails(setDoc(doc(excluido,path+"/likes/excluido"),{uid:"excluido",displayName:"Excluido",likedAt:serverTimestamp()}));
  await assertFails(getDoc(doc(excluido,path+"/likes/elegido")));
  await assertSucceeds(setDoc(doc(elegido,path+"/views/elegido"),{uid:"elegido",displayName:"Elegido",viewedAt:serverTimestamp()}));
  await assertFails(setDoc(doc(excluido,path+"/views/excluido"),{uid:"excluido",displayName:"Excluido",viewedAt:serverTimestamp()}));
  await testEnv.withSecurityRulesDisabled(async context=>{await setDoc(doc(context.firestore(),"userBlocks/owner/blocked/elegido"),{uid:"elegido"});});
  await assertFails(getDoc(doc(elegido,path)));
  await assertSucceeds(deleteDoc(doc(owner,path)));
});


test("vista única: solo el destinatario puede marcar una apertura, sin revertirla ni repetirla", async () => {
  await seedConversation();
  const cid = "member-1__member-2";
  const path = "conversations/" + cid + "/messages/once-test";
  const sender = testEnv.authenticatedContext("member-1").firestore();
  const receiver = testEnv.authenticatedContext("member-2").firestore();
  const outsider = testEnv.authenticatedContext("outsider").firestore();
  const payload = {
    type: "encrypted", uid: "member-1", encryptionVersion: 1, deviceId: "DEVICE1",
    encryptedContent: {protocol:"klk-e2ee-v1",room_id:"!room:klk.local",event_type:"m.room.encrypted",content:{algorithm:"m.megolm.v1.aes-sha2",ciphertext:"opaque-ciphertext",sender_key:"opaque-sender-key"}},
    attachmentStoragePath: "once/" + cid + "/member-1/once-test/12345678-1234-1234-1234-123456789abc.bin",
    createdAt: serverTimestamp()
  };
  await assertSucceeds(setDoc(doc(sender,path),payload));
  await assertFails(setDoc(doc(sender,path),{viewOnceOpenedAt:serverTimestamp()},{merge:true}));
  await assertFails(setDoc(doc(outsider,path),{viewOnceOpenedAt:serverTimestamp()},{merge:true}));
  await assertSucceeds(setDoc(doc(receiver,path),{viewOnceOpenedAt:serverTimestamp()},{merge:true}));
  await assertFails(setDoc(doc(receiver,path),{viewOnceOpenedAt:serverTimestamp()},{merge:true}));
  await assertFails(setDoc(doc(receiver,path),{viewOnceOpenedAt:null},{merge:true}));
  await assertFails(setDoc(doc(sender,"conversations/"+cid+"/messages/wrong-id"),payload));
  const regular="conversations/"+cid+"/messages/regular";
  await assertSucceeds(setDoc(doc(sender,regular),{...payload,attachmentStoragePath:"dm/"+cid+"/member-1/normal.bin"}));
  await assertFails(setDoc(doc(receiver,regular),{viewOnceOpenedAt:serverTimestamp()},{merge:true}));
});


test("support: authenticated user can submit and read only own request", async () => {
  const owner = testEnv.authenticatedContext("support-owner").firestore();
  const other = testEnv.authenticatedContext("support-other").firestore();
  const anon = testEnv.unauthenticatedContext().firestore();
  const path = "supportTickets/support-owner";
  const ticket = {reference:"KLK-ABCDEF0123456789ABCDEF01",category:"messages",message:"No llegan mis mensajes",status:"open",createdAt:serverTimestamp()};
  await assertFails(setDoc(doc(anon,path),ticket));
  await assertFails(setDoc(doc(other,path),ticket));
  await assertFails(setDoc(doc(owner,path),{...ticket,status:"closed"}));
  await assertFails(setDoc(doc(owner,path),{...ticket,response:"staff spoof"}));
  await assertSucceeds(setDoc(doc(owner,path),ticket));
  await assertSucceeds(getDoc(doc(owner,path)));
  await assertFails(getDoc(doc(other,path)));
  await assertFails(getDocs(collection(owner,"supportTickets")));
  await assertFails(setDoc(doc(owner,path),{...ticket,reference:"KLK-111111111111111111111111"}));
  await assertFails(deleteDoc(doc(owner,path)));
});
test("support: only staff closes requests; closed request may be replaced after cooldown", async () => {
  const uid="support-owner";
  const path="supportTickets/"+uid;
  const owner=testEnv.authenticatedContext(uid).firestore();
  const newTicket={reference:"KLK-222222222222222222222222",category:"suggestion",message:"Una sugerencia de prueba",status:"open",createdAt:serverTimestamp()};
  const old={reference:"KLK-111111111111111111111111",category:"other",message:"Solicitud anterior",status:"closed",response:"Respuesta de soporte"};
  await testEnv.withSecurityRulesDisabled(async c=>setDoc(doc(c.firestore(),path),{...old,createdAt:Timestamp.now()}));
  await assertFails(setDoc(doc(owner,path),newTicket));
  await testEnv.withSecurityRulesDisabled(async c=>setDoc(doc(c.firestore(),path),{...old,createdAt:Timestamp.fromMillis(Date.now()-7200000)}));
  await assertSucceeds(setDoc(doc(owner,path),newTicket));
});


test("live location: only the sender may update a bounded encrypted point", async () => {
  await seedConversation();
  const a=testEnv.authenticatedContext("member-1").firestore(), b=testEnv.authenticatedContext("member-2").firestore(), other=testEnv.authenticatedContext("outsider").firestore();
  const base="conversations/member-1__member-2";
  const envelope={protocol:"klk-e2ee-v1",room_id:"!room:klk.local",event_type:"m.room.encrypted",content:{algorithm:"m.megolm.v1.aes-sha2",ciphertext:"opaque",sender_key:"opaque"}};
  await assertSucceeds(setDoc(doc(a,base+"/messages/live-1"),{type:"encrypted",uid:"member-1",deviceId:"DEVICE1",encryptionVersion:1,encryptedContent:envelope,createdAt:serverTimestamp()}));
  const path=base+"/liveLocations/live-1";
  const ticket={uid:"member-1",deviceId:"DEVICE1",createdAt:serverTimestamp(),updatedAt:serverTimestamp(),endsAt:Timestamp.fromMillis(Date.now()+900000),sequence:0,active:true,encryptedContent:envelope};
  await assertFails(setDoc(doc(b,path),ticket));
  await assertFails(setDoc(doc(a,path),{...ticket,latitude:18.4}));
  await assertFails(setDoc(doc(a,path),{...ticket,endsAt:Timestamp.fromMillis(Date.now()+9*3600000)}));
  await assertSucceeds(setDoc(doc(a,path),ticket));
  await assertSucceeds(getDoc(doc(b,path)));
  await assertFails(getDoc(doc(other,path)));
  await assertFails(getDocs(collection(b,base+"/liveLocations")));
  await assertFails(setDoc(doc(a,path),{sequence:1,updatedAt:serverTimestamp()},{merge:true}));
  await assertFails(setDoc(doc(b,path),{active:false,updatedAt:serverTimestamp()},{merge:true}));
  await assertSucceeds(setDoc(doc(a,path),{active:false,updatedAt:serverTimestamp()},{merge:true}));
  await assertFails(setDoc(doc(a,path),{active:true,updatedAt:serverTimestamp(),sequence:1},{merge:true}));
});


test("el teléfono declarado es privado, opcional y no es una credencial", async () => {
  await testEnv.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(),"users/member-1"),{uid:"member-1"});
  });
  const owner=testEnv.authenticatedContext("member-1").firestore();
  const stranger=testEnv.authenticatedContext("member-2").firestore();
  const anonymous=testEnv.unauthenticatedContext().firestore();
  const path="users/member-1/privateData/declaredPhone";
  await assertSucceeds(setDoc(doc(owner,path),{number:"+18091234567",updatedAt:serverTimestamp()}));
  await assertSucceeds(getDoc(doc(owner,path)));
  await assertFails(getDoc(doc(stranger,path)));
  await assertFails(getDoc(doc(anonymous,path)));
  await assertFails(getDocs(collection(owner,"users/member-1/privateData")));
  await assertFails(setDoc(doc(stranger,path),{number:"+18091234567",updatedAt:serverTimestamp()}));
  await assertFails(setDoc(doc(owner,path),{number:"8091234567",updatedAt:serverTimestamp()}));
  await assertFails(setDoc(doc(owner,path),{number:"+18091234567",verified:true,updatedAt:serverTimestamp()}));
  await assertFails(setDoc(doc(stranger,"users/member-2/privateData/declaredPhone"),{number:"+18091234567",updatedAt:serverTimestamp()}));
  await assertSucceeds(deleteDoc(doc(owner,path)));
});

test("Google sin perfil KLK no puede usar el directorio ni publicar perfiles", async () => {
  await seedPublicProfile("existing");
  const google = testEnv.authenticatedContext("new-google", {
    email:"new@example.com",email_verified:true,
    firebase:{sign_in_provider:"google.com",identities:{}}
  }).firestore();
  await assertSucceeds(getDoc(doc(google,"users/new-google")));
  await assertFails(getDoc(doc(google,"publicProfiles/existing")));
  await assertFails(getDocs(query(collection(google,"publicProfiles"),where("directoryVisible","==",true))));
  await assertFails(setDoc(doc(google,"publicProfiles/new-google"),{
    uid:"new-google",displayName:"Nuevo",directoryVisible:true,updatedAt:serverTimestamp()
  }));
  await assertFails(setDoc(doc(google,"invitations/NEWCODE123"),{
    createdBy:"new-google",createdAt:serverTimestamp(),expiresAt:Timestamp.fromMillis(Date.now()+3600000),
    redeemedBy:null,redeemedAt:null
  }));
});

test("Google con invitación válida puede activar perfil y número privado atómicamente", async () => {
  const uid="new-google",code="VALIDCODE123";
  await testEnv.withSecurityRulesDisabled(async context=>{
    await setDoc(doc(context.firestore(),"invitations/"+code),{
      createdBy:"existing",createdAt:Timestamp.now(),expiresAt:Timestamp.fromMillis(Date.now()+3600000),
      redeemedBy:null,redeemedAt:null
    });
  });
  await seedPublicProfile("existing");
  const google=testEnv.authenticatedContext(uid,{
    email:"new@example.com",email_verified:true,
    firebase:{sign_in_provider:"google.com",identities:{}}
  }).firestore();
  await assertFails(setDoc(doc(google,"invitations/"+code),{redeemedBy:uid,redeemedAt:serverTimestamp()},{merge:true}));
  const batch=writeBatch(google);
  batch.update(doc(google,"invitations/"+code),{redeemedBy:uid,redeemedAt:serverTimestamp()});
  batch.set(doc(google,"users/"+uid),{
    uid,email:"new@example.com",displayName:"Nuevo",directoryVisible:true,
    inviteCode:code,invitedBy:"existing",updatedAt:serverTimestamp()
  });
  batch.set(doc(google,"users/"+uid+"/privateData/declaredPhone"),{number:"+18091234567",updatedAt:serverTimestamp()});
  await assertSucceeds(batch.commit());
  await assertSucceeds(getDoc(doc(google,"publicProfiles/existing")));
  await assertSucceeds(getDoc(doc(google,"users/"+uid+"/privateData/declaredPhone")));
});

const permanentInviteAdmin="BMJ63X7P9oSvv9NuxtNogZ20FIH2";
function verifiedInviteUser(uid,provider="password"){
  return testEnv.authenticatedContext(uid,{email:uid+"@example.com",email_verified:true,firebase:{sign_in_provider:provider,identities:{}}}).firestore();
}
async function seedInviteOwner(uid){
  await testEnv.withSecurityRulesDisabled(async ctx=>{
    await setDoc(doc(ctx.firestore(),"users/"+uid),{uid,email:uid+"@example.com",displayName:"Owner",updatedAt:Timestamp.now()});
  });
}
function permanentInvite(owner,maxUses){
  return {createdBy:owner,createdAt:serverTimestamp(),maxUses,uses:0,revoked:false};
}
function inviteRedemption(db,uid,code,owner,uses){
  const batch=writeBatch(db);
  batch.update(doc(db,"invitations/"+code),{uses});
  batch.set(doc(db,"users/"+uid),{uid,email:uid+"@example.com",displayName:uid,inviteCode:code,invitedBy:owner,updatedAt:serverTimestamp()});
  batch.set(doc(db,"invitations/"+code+"/registrations/"+uid),{displayName:uid,registeredAt:serverTimestamp()});
  return batch.commit();
}
test("invitations reciprocal contacts require opted-in invite and verified atomic redemption",async()=>{
  const owner="pair-owner",code="PAIRCODE12",plain="PLAINCODE12";
  await seedInviteOwner(owner);
  const creator=verifiedInviteUser(owner);
  await assertSucceeds(setDoc(doc(creator,"invitations/"+code),{...permanentInvite(owner,5),autoContact:true}));
  await assertSucceeds(setDoc(doc(creator,"invitations/"+plain),permanentInvite(owner,2)));
  function redeemPair(uid,invite,uses,{pair=true,other=owner,half=false,verified=true}={}){
    const db=verified?verifiedInviteUser(uid):testEnv.authenticatedContext(uid,{email_verified:false}).firestore();
    const b=writeBatch(db);
    b.update(doc(db,"invitations/"+invite),{uses});
    b.set(doc(db,"users/"+uid),{uid,email:uid+"@example.com",displayName:uid,inviteCode:invite,invitedBy:owner,updatedAt:serverTimestamp()});
    b.set(doc(db,"invitations/"+invite+"/registrations/"+uid),{displayName:uid,registeredAt:serverTimestamp()});
    if(pair){
      b.set(doc(db,"qrContacts/"+uid+"/members/"+other),{uid:other,addedAt:serverTimestamp()});
      if(!half)b.set(doc(db,"qrContacts/"+other+"/members/"+uid),{uid,addedAt:serverTimestamp()});
    }
    return b.commit();
  }
  await assertFails(redeemPair("half",code,1,{half:true}));
  await assertFails(redeemPair("wrong",code,1,{other:"unrelated"}));
  await assertFails(redeemPair("unverified",code,1,{verified:false}));
  await assertFails(redeemPair("plain",plain,1));
  await assertSucceeds(redeemPair("accepted",code,1));
  const accepted=verifiedInviteUser("accepted");
  assert.equal((await assertSucceeds(getDoc(doc(accepted,"qrContacts/accepted/members/"+owner)))).exists(),true);
  assert.equal((await assertSucceeds(getDoc(doc(creator,"qrContacts/"+owner+"/members/accepted")))).exists(),true);
  await assertFails(setDoc(doc(accepted,"qrContacts/"+owner+"/members/unrelated"),{uid:"unrelated",addedAt:serverTimestamp()}));
  await assertFails(setDoc(doc(accepted,"invitations/"+plain),{autoContact:true},{merge:true}));
  await assertSucceeds(setDoc(doc(creator,"invitations/"+plain),{autoContact:true},{merge:true}));
  await assertSucceeds(redeemPair("old-code-opted-in",plain,1));
  await testEnv.withSecurityRulesDisabled(async ctx=>{
    await setDoc(doc(ctx.firestore(),"userBlocks/"+owner+"/blocked/blocked-registrant"),{uid:"blocked-registrant"});
  });
  await assertFails(redeemPair("blocked-registrant",code,2));
  await assertSucceeds(redeemPair("blocked-registrant",code,2,{pair:false}));
  await assertSucceeds(redeemPair("declined",code,3,{pair:false}));
  assert.equal((await assertSucceeds(getDoc(doc(creator,"qrContacts/"+owner+"/members/declined")))).exists(),false);
});
test("permanent invitations enforce limits and allow both Google and email registrations",async()=>{
  const owner="invite-owner",code="PERMANENT12";
  await seedInviteOwner(owner);
  const creator=verifiedInviteUser(owner);
  await assertSucceeds(setDoc(doc(creator,"invitations/"+code),permanentInvite(owner,2)));
  const first=verifiedInviteUser("first","google.com"),second=verifiedInviteUser("second"),third=verifiedInviteUser("third");
  await assertSucceeds(getDoc(doc(testEnv.unauthenticatedContext().firestore(),"invitations/"+code)));
  await assertFails(setDoc(doc(first,"invitations/"+code),{uses:1},{merge:true}));
  await assertFails(inviteRedemption(first,"first",code,owner,2));
  await assertSucceeds(inviteRedemption(first,"first",code,owner,1));
  await assertFails(inviteRedemption(first,"first",code,owner,2));
  await assertSucceeds(inviteRedemption(second,"second",code,owner,2));
  await assertFails(inviteRedemption(third,"third",code,owner,3));
  await assertFails(getDoc(doc(third,"invitations/"+code)));
  await assertSucceeds(getDocs(query(collection(creator,"invitations"),where("createdBy","==",owner))));
  await assertSucceeds(getDocs(collection(creator,"invitations/"+code+"/registrations")));
  await assertFails(getDocs(collection(first,"invitations/"+code+"/registrations")));
  await assertFails(getDocs(collection(first,"invitations")));
  const result=await getDoc(doc(creator,"invitations/"+code));
  assert.equal(result.data().uses,2);
  assert.equal("expiresAt" in result.data(),false);
});
test("only the activated administrator can issue unlimited invitations, owner may revoke but cannot restore",async()=>{
  const owner="ordinary",code="ADMINCODE123";
  await seedInviteOwner(owner);await seedInviteOwner(permanentInviteAdmin);
  const ordinary=verifiedInviteUser(owner),admin=verifiedInviteUser(permanentInviteAdmin);
  const unactivated=verifiedInviteUser("unactivated");
  await assertFails(setDoc(doc(ordinary,"invitations/INVALIDZERO"),permanentInvite(owner,0)));
  await assertFails(setDoc(doc(ordinary,"invitations/INVALIDLIMIT"),permanentInvite(owner,1001)));
  await assertFails(setDoc(doc(unactivated,"invitations/NOTMEMBER1"),permanentInvite("unactivated",1)));
  await assertSucceeds(setDoc(doc(admin,"invitations/"+code),permanentInvite(permanentInviteAdmin,0)));
  await assertFails(inviteRedemption(ordinary,owner,code,permanentInviteAdmin,1));
  await assertFails(setDoc(doc(ordinary,"invitations/"+code),{revoked:true},{merge:true}));
  const first=verifiedInviteUser("newone"),second=verifiedInviteUser("newtwo");
  await assertSucceeds(inviteRedemption(first,"newone",code,permanentInviteAdmin,1));
  await assertSucceeds(inviteRedemption(second,"newtwo",code,permanentInviteAdmin,2));
  await assertSucceeds(setDoc(doc(admin,"invitations/"+code),{revoked:true},{merge:true}));
  await assertFails(setDoc(doc(admin,"invitations/"+code),{revoked:false},{merge:true}));
  await assertFails(inviteRedemption(verifiedInviteUser("newthree"),"newthree",code,permanentInviteAdmin,3));
});
test("new invitation redemption requires verified identity, correct owner and private history receipt",async()=>{
  const owner="owner",code="INVITEONCE1";await seedInviteOwner(owner);
  const creator=verifiedInviteUser(owner);
  await assertSucceeds(setDoc(doc(creator,"invitations/"+code),permanentInvite(owner,1)));
  const unverified=testEnv.authenticatedContext("unverified",{email_verified:false}).firestore();
  await assertFails(inviteRedemption(unverified,"unverified",code,owner,1));
  const db=verifiedInviteUser("newperson");
  await assertFails(inviteRedemption(db,"newperson",code,"wrong-owner",1));
  const batch=writeBatch(db);
  batch.update(doc(db,"invitations/"+code),{uses:1});
  batch.set(doc(db,"users/newperson"),{uid:"newperson",email:"newperson@example.com",displayName:"newperson",inviteCode:code,invitedBy:owner,updatedAt:serverTimestamp()});
  await assertFails(batch.commit());
  await assertSucceeds(inviteRedemption(db,"newperson",code,owner,1));
});

test("activación obligatoria: identidad autenticada sin perfil no accede a recursos de miembro",async()=>{
  await seedPublicProfile("existing");
  for(const provider of ["password","google.com","anonymous","custom"]){
    const uid="pending-"+provider;
    const db=testEnv.authenticatedContext(uid,{email_verified:true,firebase:{sign_in_provider:provider,identities:{}}}).firestore();
    const own=await assertSucceeds(getDoc(doc(db,"users/"+uid)));
    assert.equal(own.exists(),false);
    await assertFails(getDoc(doc(db,"publicProfiles/existing")));
    await assertFails(getDocs(query(collection(db,"publicProfiles"),where("directoryVisible","==",true))));
    await assertFails(setDoc(doc(db,"publicProfiles/"+uid),{uid,displayName:"Pending",directoryVisible:true,updatedAt:serverTimestamp()}));
    await assertFails(setDoc(doc(db,"qrContactRequests/"+uid+"_existing"),{from:uid,to:"existing",status:"pending",createdAt:serverTimestamp(),updatedAt:serverTimestamp()}));
  }
});

test("invitation anti-spam: atomic guard, sixty-second cooldown and admin-only enforcement switch",async()=>{
  const owner="rate-owner";
  await seedInviteOwner(owner);
  await testEnv.withSecurityRulesDisabled(async ctx=>setDoc(doc(ctx.firestore(),"securityConfig/antiAbuse"),{enforced:true}));
  const db=verifiedInviteUser(owner),guard=doc(db,"abuseGuards/"+owner+"/actions/invite");
  const create=(code,target=code)=>{
    const batch=writeBatch(db);
    batch.set(doc(db,"invitations/"+code),permanentInvite(owner,2));
    batch.set(guard,{target,at:serverTimestamp()});
    return batch.commit();
  };
  await assertFails(setDoc(doc(db,"invitations/RATECODE01"),permanentInvite(owner,2)));
  await assertFails(create("RATECODE01","RATECODE02"));
  await assertSucceeds(create("RATECODE01"));
  await assertFails(create("RATECODE02"));
  await assertFails(deleteDoc(guard));
  await testEnv.withSecurityRulesDisabled(async ctx=>setDoc(doc(ctx.firestore(),"abuseGuards/"+owner+"/actions/invite"),{target:"RATECODE01",at:Timestamp.fromMillis(Date.now()-70000)}));
  await assertSucceeds(create("RATECODE02"));
});


test("E2EE obligatorio: bloquea nuevas escrituras en claro sin perder historial ni acceso cifrado", async () => {
  await seedConversation();
  const db = testEnv.authenticatedContext("member-1").firestore();
  const other = testEnv.authenticatedContext("member-2").firestore();
  const outsider = testEnv.authenticatedContext("outsider").firestore();
  const cid = "member-1__member-2";
  const base = "conversations/" + cid + "/messages/";
  const plain = () => ({type:"text", uid:"member-1", text:"legado", createdAt:serverTimestamp()});
  const encrypted = () => ({
    type:"encrypted", uid:"member-1", encryptionVersion:1, deviceId:"DEVICE1",
    encryptedContent:{protocol:"klk-e2ee-v1",room_id:"!room:klk.local",event_type:"m.room.encrypted",
      content:{algorithm:"m.megolm.v1.aes-sha2",ciphertext:"opaque-ciphertext",sender_key:"opaque-sender-key"}},
    createdAt:serverTimestamp()
  });
  const config = "securityConfig/dmE2EE";
  await assertSucceeds(setDoc(doc(db,base+"legacy"),plain()));
  await assertFails(setDoc(doc(db,config),{enforced:true}));
  await testEnv.withSecurityRulesDisabled(async ctx => setDoc(doc(ctx.firestore(),config),{enforced:true}));
  await assertFails(setDoc(doc(db,base+"plain"),plain()));
  await assertFails(setDoc(doc(db,base+"location"),{type:"location",uid:"member-1",latitude:18,longitude:-70,createdAt:serverTimestamp()}));
  await assertFails(setDoc(doc(db,base+"attachment"),{type:"image",uid:"member-1",storagePath:"dm/"+cid+"/legacy/photo.png",conversationId:cid,mimeType:"image/png",size:100,createdAt:serverTimestamp()}));
  await assertSucceeds(setDoc(doc(db,base+"encrypted"),encrypted()));
  await assertSucceeds(setDoc(doc(db,base+"chronological"),{...encrypted(),clientSentAtMs:Date.now()-60000}));
  await assertFails(setDoc(doc(db,base+"bad-chronology"),{...encrypted(),clientSentAtMs:"yesterday"}));
  await assertFails(setDoc(doc(db,base+"negative-chronology"),{...encrypted(),clientSentAtMs:-1}));
  await assertFails(setDoc(doc(db,base+"chronological"),{clientSentAtMs:1},{merge:true}));
  await assertSucceeds(getDoc(doc(other,base+"legacy")));
  await assertSucceeds(getDoc(doc(other,base+"encrypted")));
  await assertFails(getDoc(doc(outsider,base+"encrypted")));
  await assertFails(setDoc(doc(db,config),{enforced:false}));
  await assertFails(getDoc(doc(db,config)));
  await testEnv.withSecurityRulesDisabled(async ctx => setDoc(doc(ctx.firestore(),config),{enforced:false}));
  await assertSucceeds(setDoc(doc(db,base+"rollback"),plain()));
});


test("push registration: only activated owner, server timestamp, no token reads or deletes", async () => {
  const owner = testEnv.authenticatedContext("member-1").firestore();
  const other = testEnv.authenticatedContext("member-2").firestore();
  const pending = testEnv.authenticatedContext("pending-push").firestore();
  const anonymous = testEnv.unauthenticatedContext().firestore();
  const key = "users/member-1/pushTokens/" + "a".repeat(64);
  const data = () => ({token:"x".repeat(100),platform:"android",updatedAt:serverTimestamp()});
  await assertSucceeds(setDoc(doc(owner,key),data()));
  await assertSucceeds(setDoc(doc(owner,key),{...data(),platform:"web",userAgent:"test"},{merge:true}));
  await assertFails(setDoc(doc(owner,key),{...data(),updatedAt:Timestamp.fromMillis(1)}));
  await assertFails(setDoc(doc(owner,key),{...data(),updatedAt:"invalid"}));
  await assertFails(setDoc(doc(owner,key),{...data(),platform:"unsupported"}));
  await assertFails(setDoc(doc(owner,key),{...data(),extra:"private"}));
  await assertFails(setDoc(doc(other,key),data()));
  await assertFails(setDoc(doc(pending,"users/pending-push/pushTokens/test"),data()));
  await assertFails(setDoc(doc(anonymous,key),data()));
  await assertFails(getDoc(doc(owner,key)));
  await assertFails(getDoc(doc(other,key)));
  await assertFails(getDocs(collection(owner,"users/member-1/pushTokens")));
  await assertFails(deleteDoc(doc(owner,key)));
});

test("group access: only activated members can read or send, no sender impersonation", async () => {
  const a=testEnv.authenticatedContext("member-1").firestore();
  const b=testEnv.authenticatedContext("member-2").firestore();
  const outsider=testEnv.authenticatedContext("outsider").firestore();
  const pending=testEnv.authenticatedContext("pending-group").firestore();
  const anonymous=testEnv.unauthenticatedContext().firestore();
  const group="klkGroups/security-test";
  await assertSucceeds(setDoc(doc(a,group),{name:"Test group",members:["member-1","member-2","pending-group"],admin:"member-1",createdAt:serverTimestamp()}));
  const path=group+"/messages/";
  const message=uid=>({uid,text:"synthetic test",createdAt:serverTimestamp()});
  await assertSucceeds(setDoc(doc(a,path+"first"),message("member-1")));
  await assertSucceeds(setDoc(doc(b,path+"second"),message("member-2")));
  await assertSucceeds(getDoc(doc(b,path+"first")));
  await assertFails(getDoc(doc(outsider,group)));
  await assertFails(getDocs(collection(outsider,path.slice(0,-1))));
  for(const db of [outsider,pending,anonymous]){
    await assertFails(getDoc(doc(db,path+"first")));
    await assertFails(setDoc(doc(db,path+"blocked"),message("member-1")));
  }
  await assertFails(setDoc(doc(b,path+"spoof"),message("member-1")));
  await assertFails(setDoc(doc(b,path+"first"),message("member-2")));
  await assertFails(deleteDoc(doc(a,path+"first")));
});


test("group E2EE pilot: disabled by default, admin allowlist, immutable protocol and no plaintext fallback",async()=>{
  const a=testEnv.authenticatedContext("member-1").firestore();
  const b=testEnv.authenticatedContext("member-2").firestore();
  const c=testEnv.authenticatedContext("visitor").firestore();
  const outsider=testEnv.authenticatedContext("outsider").firestore();
  const anonymous=testEnv.unauthenticatedContext().firestore();
  const members=["member-1","member-2","visitor"];
  const config="securityConfig/groupE2EE";
  const group="klkGroups/pilot";
  const legacy="klkGroups/legacy";
  const data=(list=members)=>({name:"Test group",members:list,admin:"member-1",createdAt:serverTimestamp(),encryptionVersion:1});
  const plain=uid=>({uid,text:"synthetic",createdAt:serverTimestamp()});
  const enc=(uid="member-1")=>({uid,createdAt:serverTimestamp(),type:"encrypted",encryptionVersion:1,deviceId:"DEVICE1",encryptedContent:{protocol:"klk-e2ee-v1",room_id:"!klk_"+"a".repeat(64)+":klk.local",event_type:"m.room.encrypted",content:{algorithm:"m.megolm.v1.aes-sha2",ciphertext:"synthetic-ciphertext",sender_key:"key",session_id:"session",device_id:"DEVICE1"}}});
  const enable=(enabled,allowedMembers=members)=>testEnv.withSecurityRulesDisabled(async ctx=>setDoc(doc(ctx.firestore(),config),{enabled,allowedMembers}));
  await assertFails(setDoc(doc(a,group),data()));
  await assertFails(setDoc(doc(a,config),{enabled:true,allowedMembers:members}));
  await assertFails(getDoc(doc(a,config)));
  const legacyData=data();delete legacyData.encryptionVersion;
  await assertSucceeds(setDoc(doc(a,legacy),legacyData));
  await assertSucceeds(setDoc(doc(a,legacy+"/messages/old"),plain("member-1")));
  await assertFails(setDoc(doc(a,legacy+"/messages/invalid"),enc()));
  await enable(true);
  await assertFails(setDoc(doc(a,"klkGroups/not-allowed"),data([...members,"outsider"])));
  await assertFails(setDoc(doc(a,"klkGroups/unsupported"),{...data(),encryptionVersion:2}));
  await assertSucceeds(setDoc(doc(a,group),data()));
  const p=group+"/messages/";
  await assertFails(setDoc(doc(a,p+"plain"),plain("member-1")));
  await assertFails(setDoc(doc(a,p+"mixed"),{...enc(),text:"leak"}));
  const extra=enc();extra.encryptedContent.content.text="leak";
  await assertFails(setDoc(doc(a,p+"extra"),extra));
  const malformed=enc();malformed.encryptedContent.content.algorithm="wrong";
  await assertFails(setDoc(doc(a,p+"malformed"),malformed));
  const huge=enc();huge.encryptedContent.content.ciphertext="a".repeat(32769);
  await assertFails(setDoc(doc(a,p+"huge"),huge));
  await assertFails(setDoc(doc(b,p+"spoof"),enc()));
  await assertFails(setDoc(doc(outsider,p+"outside"),enc("outsider")));
  await assertFails(setDoc(doc(anonymous,p+"anon"),enc()));
  await assertSucceeds(setDoc(doc(a,p+"ok"),enc()));
  await assertSucceeds(setDoc(doc(b,p+"ok-b"),enc("member-2")));
  await assertSucceeds(getDoc(doc(c,p+"ok")));
  await assertFails(getDoc(doc(outsider,p+"ok")));
  await assertFails(setDoc(doc(a,group),legacyData));
  await assertFails(setDoc(doc(a,group),data(["member-1","member-2"])));
  await assertFails(deleteDoc(doc(a,p+"ok")));
  await enable(false);
  await assertFails(setDoc(doc(a,p+"paused"),enc()));
  await assertFails(setDoc(doc(a,p+"fallback"),plain("member-1")));
  await assertSucceeds(getDoc(doc(b,p+"ok")));
  await assertSucceeds(setDoc(doc(a,legacy+"/messages/still-works"),plain("member-1")));
});


test("eliminación de cuenta: petición cerrada por defecto, autorización reciente y estado inmutable",async()=>{
 const fresh=Math.floor(Date.now()/1000)-2;
 const owner=testEnv.authenticatedContext("member-1",{auth_time:fresh}).firestore();
 const stale=testEnv.authenticatedContext("member-1",{auth_time:fresh-600}).firestore();
 const other=testEnv.authenticatedContext("member-2",{auth_time:fresh}).firestore();
 const anon=testEnv.unauthenticatedContext().firestore();
 const request=()=>({uid:"member-1",status:"pending",createdAt:serverTimestamp()});
 const path="accountDeletionRequests/member-1";
 await assertFails(setDoc(doc(owner,path),request()));
 await assertFails(setDoc(doc(owner,"accountDeletionConfig/current"),{enabled:true}));
 await testEnv.withSecurityRulesDisabled(async ctx=>setDoc(doc(ctx.firestore(),"accountDeletionConfig/current"),{enabled:true}));
 await assertSucceeds(getDoc(doc(owner,"accountDeletionConfig/current")));
 await assertFails(getDoc(doc(anon,"accountDeletionConfig/current")));
 await assertFails(setDoc(doc(stale,path),request()));
 await assertFails(setDoc(doc(other,path),request()));
 await assertFails(setDoc(doc(owner,path),{...request(),status:"completed"}));
 await assertFails(setDoc(doc(owner,path),{...request(),privateData:"not allowed"}));
 await assertSucceeds(setDoc(doc(owner,path),request()));
 await assertSucceeds(getDoc(doc(owner,path)));
 await assertFails(getDoc(doc(other,path)));
 await assertFails(getDocs(collection(owner,"accountDeletionRequests")));
 await assertFails(setDoc(doc(owner,path),{...request(),status:"processing"}));
 await assertFails(deleteDoc(doc(owner,path)));
});


test("eliminación de cuenta: un token de miembro previo pierde acceso al retirar el perfil, sin borrar el chat del otro miembro",async()=>{
 const former=testEnv.authenticatedContext("member-1").firestore();
 const remaining=testEnv.authenticatedContext("member-2").firestore();
 await seedConversation();
 await seedPublicProfile("member-2",true);
 const chat="conversations/member-1__member-2";
 await assertSucceeds(getDoc(doc(former,chat)));
 await assertSucceeds(getDoc(doc(remaining,chat)));
 await assertSucceeds(getDoc(doc(former,"publicProfiles/member-2")));
 await testEnv.withSecurityRulesDisabled(async ctx=>{
  await deleteDoc(doc(ctx.firestore(),"users/member-1"));
 });
 // Keep the same authenticated test context to model a previously issued token.
 await assertFails(getDoc(doc(former,chat)));
 await assertFails(getDoc(doc(former,"publicProfiles/member-2")));
 await assertFails(setDoc(doc(former,"users/member-1"),{
  uid:"member-1",displayName:"Former",updatedAt:serverTimestamp()
 }));
 await assertSucceeds(getDoc(doc(remaining,chat)));
 await assertSucceeds(getDoc(doc(remaining,"users/member-2")));
});

test("deletion in progress prevents invitation reactivation by an old token without blocking new users",async()=>{
 const owner="deletion-invite-owner", former="deletion-former", fresh="deletion-fresh", code="DELETERACE01";
 await seedInviteOwner(owner);
 const creator=verifiedInviteUser(owner);
 await assertSucceeds(setDoc(doc(creator,"invitations/"+code),permanentInvite(owner,2)));
 await testEnv.withSecurityRulesDisabled(async ctx=>{
  const db=ctx.firestore();
  await setDoc(doc(db,"accountDeletionRequests/"+former),{uid:former,status:"processing",stage:"owned-data-removed"});
 });
 await assertFails(inviteRedemption(verifiedInviteUser(former),former,code,owner,1));
 await assertSucceeds(inviteRedemption(verifiedInviteUser(fresh),fresh,code,owner,1));
 await testEnv.withSecurityRulesDisabled(async ctx=>{
  const db=ctx.firestore();
  assert.equal((await getDoc(doc(db,"users/"+former))).exists(),false);
  assert.equal((await getDoc(doc(db,"invitations/"+code+"/registrations/"+former))).exists(),false);
  assert.equal((await getDoc(doc(db,"invitations/"+code))).data().uses,1);
 });
});
