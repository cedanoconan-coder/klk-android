"use strict";
const {randomBytes} = require("node:crypto");

const INVITATION_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const MAX_INVITATIONS_PER_WINDOW = 5;
const INVITATION_WINDOW_MS = 24 * 60 * 60 * 1000;

function createInvitationCode(bytes = randomBytes(10)) {
  if (!Buffer.isBuffer(bytes) || bytes.length !== 10) {
    throw new TypeError("Invitation code entropy must be exactly 10 bytes.");
  }
  return Array.from(bytes, byte => INVITATION_ALPHABET[byte & 31]).join("");
}

function nextDailyQuota(count, windowStartedAtMs, nowMs, limit) {
  const hasWindow = Number.isFinite(windowStartedAtMs) && windowStartedAtMs > 0;
  const expired = !hasWindow || nowMs - windowStartedAtMs >= INVITATION_WINDOW_MS;
  const currentCount = expired ? 0 : Math.max(0, Number.isFinite(count) ? count : 0);
  return {
    allowed: currentCount < limit,
    count: currentCount + 1,
    windowStartedAtMs: currentCount === 0 ? nowMs : windowStartedAtMs
  };
}

function nextInvitationQuota(count, windowStartedAtMs, nowMs) {
  return nextDailyQuota(count, windowStartedAtMs, nowMs, MAX_INVITATIONS_PER_WINDOW);
}

function nextConversationQuota(count, windowStartedAtMs, nowMs) {
  return nextDailyQuota(count, windowStartedAtMs, nowMs, 10);
}

module.exports = {createInvitationCode,nextDailyQuota,nextInvitationQuota,nextConversationQuota,MAX_INVITATIONS_PER_WINDOW,INVITATION_WINDOW_MS};
