import { readFileSync } from "node:fs";
import { before, after, beforeEach, test } from "node:test";
import {
  initializeTestEnvironment, assertFails, assertSucceeds
} from "@firebase/rules-unit-testing";
import {
  doc, getDoc, setDoc, updateDoc, deleteDoc, writeBatch,
  arrayRemove, arrayUnion, serverTimestamp, Timestamp
} from "firebase/firestore";

let env;
const path = "klkGroups/admin-permissions";
const members = ["admin", "member", "other"];
const db = uid => env.authenticatedContext(uid).firestore();
const group = client => doc(client, path);
const message = (client, id) => doc(client, path + "/messages/" + id);
const invitation = (client, uid) => doc(client, path + "/invitations/" + uid);
const newMessage = uid => ({uid, text: "test", createdAt: serverTimestamp()});
const newInvitation = uid => ({inviter: uid, createdAt: serverTimestamp()});

before(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-klk",
    firestore: {rules: readFileSync("firestore.rules", "utf8")}
  });
});
after(async () => { await env.cleanup(); });
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async ctx => {
    const root = ctx.firestore();
    for (const uid of [...members, "invitee", "outsider"]) {
      await setDoc(doc(root, "users/" + uid), {uid, displayName: uid});
    }
    await setDoc(group(root), {
      name: "Grupo KLK", members, admin: "admin", createdAt: Timestamp.now()
    });
    await setDoc(message(root, "history"), {
      uid: "admin", text: "history", createdAt: Timestamp.now()
    });
  });
});

test("group: only admin can rename, transfer, remove or close", async () => {
  const admin = db("admin"), member = db("member"), outsider = db("outsider");
  for (const client of [member, outsider]) {
    await assertFails(updateDoc(group(client), {name: "Unauthorized"}));
    await assertFails(updateDoc(group(client), {admin: "member"}));
    await assertFails(updateDoc(group(client), {members: arrayRemove("other")}));
    await assertFails(updateDoc(group(client), {closed: true}));
    await assertFails(deleteDoc(group(client)));
  }
  await assertFails(updateDoc(group(admin), {name: ""}));
  await assertFails(updateDoc(group(admin), {name: "a".repeat(61)}));
  await assertFails(updateDoc(group(admin), {admin: "outsider"}));
  await assertFails(updateDoc(group(admin), {members: arrayUnion("outsider")}));
  await assertFails(updateDoc(group(admin), {members: arrayRemove("admin")}));
  await assertFails(updateDoc(group(admin), {name: "Valid", closed: true}));
  await assertSucceeds(updateDoc(group(admin), {name: "Valid"}));
  await assertSucceeds(updateDoc(group(admin), {admin: "member"}));
  await assertFails(updateDoc(group(admin), {name: "Former admin"}));
  await assertSucceeds(updateDoc(group(member), {name: "New admin"}));
  await assertFails(deleteDoc(group(member)));
});

test("group: remove or leave revokes reads and writes, preserving history for members", async () => {
  const admin = db("admin"), member = db("member"), other = db("other");
  await assertSucceeds(updateDoc(group(admin), {members: arrayRemove("other")}));
  await assertFails(getDoc(group(other)));
  await assertFails(getDoc(message(other, "history")));
  await assertFails(setDoc(message(other, "new"), newMessage("other")));
  await assertSucceeds(updateDoc(group(member), {members: arrayRemove("member")}));
  await assertFails(getDoc(message(member, "history")));
  await assertFails(setDoc(message(member, "new"), newMessage("member")));
  await assertSucceeds(getDoc(message(admin, "history")));
});

test("group: invitation is private, revocable and consumed with membership atomically", async () => {
  const admin = db("admin"), member = db("member"), invitee = db("invitee"), outsider = db("outsider");
  await assertFails(setDoc(invitation(member, "invitee"), newInvitation("member")));
  await assertSucceeds(setDoc(invitation(admin, "invitee"), newInvitation("admin")));
  await assertSucceeds(getDoc(invitation(invitee, "invitee")));
  await assertFails(getDoc(invitation(outsider, "invitee")));
  await assertFails(getDoc(group(invitee)));
  await assertFails(updateDoc(group(invitee), {members: arrayUnion("invitee")}));
  await assertSucceeds(deleteDoc(invitation(admin, "invitee")));
  const accept = (client, uid) => {
    const batch = writeBatch(client);
    batch.update(group(client), {members: arrayUnion(uid)});
    batch.delete(invitation(client, uid));
    return batch.commit();
  };
  await assertFails(accept(invitee, "invitee"));
  await assertSucceeds(setDoc(invitation(admin, "invitee"), newInvitation("admin")));
  await assertFails(accept(outsider, "outsider"));
  await assertSucceeds(accept(invitee, "invitee"));
  await assertSucceeds(getDoc(group(invitee)));
  await assertSucceeds(setDoc(message(invitee, "joined"), newMessage("invitee")));
  await assertSucceeds(updateDoc(group(admin), {members: arrayRemove("invitee")}));
  await assertFails(accept(invitee, "invitee"));
});

test("group: closure blocks sending and invitations but preserves history", async () => {
  const admin = db("admin"), member = db("member"), invitee = db("invitee");
  await assertSucceeds(setDoc(invitation(admin, "invitee"), newInvitation("admin")));
  await assertSucceeds(updateDoc(group(admin), {closed: true}));
  await assertSucceeds(getDoc(message(member, "history")));
  await assertFails(setDoc(message(admin, "after"), newMessage("admin")));
  await assertFails(setDoc(message(member, "after"), newMessage("member")));
  await assertFails(updateDoc(group(admin), {closed: false}));
  await assertFails(setDoc(invitation(admin, "outsider"), newInvitation("admin")));
  const batch = writeBatch(invitee);
  batch.update(group(invitee), {members: arrayUnion("invitee")});
  batch.delete(invitation(invitee, "invitee"));
  await assertFails(batch.commit());
});

test("group: cannot send in the same batch as leave or closure", async () => {
  const member = db("member"), admin = db("admin");
  const leave = writeBatch(member);
  leave.update(group(member), {members: arrayRemove("member")});
  leave.set(message(member, "leave-and-send"), newMessage("member"));
  await assertFails(leave.commit());
  const close = writeBatch(admin);
  close.update(group(admin), {closed: true});
  close.set(message(admin, "close-and-send"), newMessage("admin"));
  await assertFails(close.commit());
  await assertSucceeds(setDoc(message(member, "still-open"), newMessage("member")));
});

test("group: cannot issue invitation in a batch that closes or transfers the group", async () => {
  const admin = db("admin");
  for (const change of [{closed: true}, {admin: "member"}]) {
    const batch = writeBatch(admin);
    batch.update(group(admin), change);
    batch.set(invitation(admin, "invitee"), newInvitation("admin"));
    await assertFails(batch.commit());
  }
  await assertSucceeds(setDoc(invitation(admin, "invitee"), newInvitation("admin")));
});

test("group: encrypted pilot membership and metadata remain immutable", async () => {
  await env.withSecurityRulesDisabled(async ctx => {
    await updateDoc(group(ctx.firestore()), {encryptionVersion: 1});
  });
  const admin = db("admin"), member = db("member");
  for (const change of [
    {name: "Changed"}, {members: arrayRemove("other")}, {admin: "member"},
    {closed: true}
  ]) await assertFails(updateDoc(group(admin), change));
  await assertFails(updateDoc(group(member), {members: arrayRemove("member")}));
  await assertFails(setDoc(invitation(admin, "invitee"), newInvitation("admin")));
});

test("group push preference is private, member-only, and bounded; legacy push token still works", async () => {
  const admin=db("admin"), member=db("member"), outsider=db("outsider");
  const pref=(client,uid)=>doc(client,"users/"+uid+"/groupPushPrefs/admin-permissions");
  const value=muteUntil=>({muteUntil,updatedAt:serverTimestamp()});
  await assertSucceeds(getDoc(pref(member,"member")));
  await assertFails(getDoc(pref(admin,"member")));
  await assertFails(setDoc(pref(admin,"member"),value(0)));
  await assertFails(setDoc(pref(outsider,"outsider"),value(0)));
  await assertFails(setDoc(pref(member,"member"),value(-2)));
  await assertFails(setDoc(pref(member,"member"),value("0")));
  await assertFails(setDoc(pref(member,"member"),value(Date.now()+9*86400000)));
  await assertSucceeds(setDoc(pref(member,"member"),value(0)));
  await assertSucceeds(setDoc(pref(member,"member"),value(Date.now()+7*86400000)));
  await assertSucceeds(setDoc(pref(member,"member"),value(-1)));
  await assertSucceeds(updateDoc(group(admin),{members:arrayRemove("member")}));
  await assertFails(setDoc(pref(member,"member"),value(0)));
  await assertSucceeds(deleteDoc(pref(member,"member")));
  const token=doc(admin,"users/admin/pushTokens/group-test");
  const tokenData=platform=>({token:"x".repeat(80),platform,updatedAt:serverTimestamp()});
  await assertSucceeds(setDoc(token,tokenData("android")));
  await assertSucceeds(setDoc(token,{...tokenData("android"),groupPushV1:true}));
  await assertSucceeds(setDoc(token,{...tokenData("web"),groupPushV1:true}));
  await assertFails(setDoc(token,{...tokenData("android"),groupPushV1:"yes"}));
});

test("group attachment messages are member-only and bound to their sender, group and message id", async()=>{
 const member=db("member"),admin=db("admin"),outsider=db("outsider");
 const file=(id,overrides={})=>({uid:"member",text:"Archivo: foto.jpg",createdAt:serverTimestamp(),type:"attachment",attachmentStoragePath:"groups/admin-permissions/member/"+id+".bin",fileName:"foto.jpg",mimeType:"image/jpeg",size:100,...overrides});
 await assertSucceeds(setDoc(message(member,"file"),file("file")));
 await assertSucceeds(getDoc(message(admin,"file")));
 await assertFails(getDoc(message(outsider,"file")));
 await assertFails(setDoc(message(outsider,"outside"),file("outside",{uid:"outsider",attachmentStoragePath:"groups/admin-permissions/outsider/outside.bin"})));
 await assertFails(setDoc(message(member,"forged"),file("forged",{attachmentStoragePath:"groups/admin-permissions/admin/forged.bin"})));
 await assertFails(setDoc(message(member,"wrong-group"),file("wrong-group",{attachmentStoragePath:"groups/other/member/wrong-group.bin"})));
 await assertFails(setDoc(message(member,"large"),file("large",{size:20*1024*1024+1})));
 await assertFails(setDoc(message(member,"extra"),file("extra",{url:"https://example.com"})));
 await assertSucceeds(updateDoc(group(admin),{closed:true}));
 await assertFails(setDoc(message(member,"closed"),file("closed")));
 await assertSucceeds(getDoc(message(member,"file")));
});
