"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const {createInvitationCode,nextInvitationQuota,MAX_INVITATIONS_PER_WINDOW,INVITATION_WINDOW_MS} = require("./invitation-policy");

test("los códigos son de 10 caracteres y usan el alfabeto que acepta el cliente", () => {
  const code = createInvitationCode(Buffer.from([0,1,2,3,4,5,6,7,30,31]));
  assert.match(code, /^[A-HJ-NP-Z2-9]{10}$/);
  assert.equal(code.length, 10);
});

test("rechaza una fuente de aleatoriedad con tamaño incorrecto", () => {
  assert.throws(() => createInvitationCode(Buffer.alloc(9)), TypeError);
});

test("el límite permite cinco invitaciones y rechaza la sexta", () => {
  const now = 1_800_000_000_000;
  const first = nextInvitationQuota(0, 0, now);
  assert.deepEqual(first, {allowed:true,count:1,windowStartedAtMs:now});
  const fifth = nextInvitationQuota(4, now, now + 1000);
  assert.equal(fifth.allowed, true);
  assert.equal(fifth.count, MAX_INVITATIONS_PER_WINDOW);
  const sixth = nextInvitationQuota(5, now, now + 2000);
  assert.equal(sixth.allowed, false);
  assert.equal(sixth.count, MAX_INVITATIONS_PER_WINDOW + 1);
});

test("la cuota se renueva al cumplirse la ventana de 24 horas", () => {
  const started = 1_800_000_000_000;
  const next = nextInvitationQuota(5, started, started + INVITATION_WINDOW_MS);
  assert.deepEqual(next, {allowed:true,count:1,windowStartedAtMs:started + INVITATION_WINDOW_MS});
});

test("la cuota de conversaciones limita los chats nuevos a diez por cada 24 horas", () => {
  const {nextConversationQuota} = require("./invitation-policy");
  const started = 1_800_000_000_000;
  assert.equal(nextConversationQuota(9,started,started+1000).allowed,true);
  assert.equal(nextConversationQuota(10,started,started+2000).allowed,false);
});
