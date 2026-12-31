"use strict";

// Keep destructive account operations isolated from the live media service.
const PRODUCTION_PROJECT = "klk-familia";
const PRODUCTION_MEDIA = "https://nrnqzzhhvjramxkahkqs.supabase.co/functions/v1/media";
const MEDIA_PATH = "/functions/v1/media";
const EMULATOR_KEYS = ["FIREBASE_AUTH_EMULATOR_HOST", "FIRESTORE_EMULATOR_HOST", "FIREBASE_STORAGE_EMULATOR_HOST"];

function validAccountUid(uid) {
  return typeof uid === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(uid);
}

function validLocalHost(value) {
  const match = /^(?:127\.0\.0\.1|localhost):(\d{1,5})$/.exec(value || "");
  return !!match && Number(match[1]) >= 1 && Number(match[1]) <= 65535;
}

function isEmulator(env) {
  return env.FUNCTIONS_EMULATOR === "true" || EMULATOR_KEYS.some(key => !!env[key]) || !!env.STORAGE_EMULATOR_HOST;
}

// An emulator must never operate on a real project, or use a mixture of
// emulated and live Firebase services during an irreversible operation.
function assertAccountMutationEnvironment(projectId, env = process.env) {
  if (typeof projectId !== "string" || !projectId) throw new Error("Account project is not configured");
  if (isEmulator(env)) {
    if (!/^demo-[a-z0-9-]+$/.test(projectId) || !EMULATOR_KEYS.every(key => validLocalHost(env[key]))) {
      throw new Error("Account mutation requires a demo project and loopback Firebase emulators");
    }
    // The Storage client can also honor STORAGE_EMULATOR_HOST.
    if (env.STORAGE_EMULATOR_HOST) {
      const storageHost = env.STORAGE_EMULATOR_HOST.replace(/^http:\/\//, "");
      if (!validLocalHost(storageHost) || storageHost !== env.FIREBASE_STORAGE_EMULATOR_HOST) {
        throw new Error("Unexpected storage emulator endpoint");
      }
    }
  } else if (projectId.startsWith("demo-")) {
    throw new Error("Demo account mutations require local emulators");
  }
}

function resolveAccountMediaEndpoint({projectId, configuredEndpoint = "", env = process.env}) {
  assertAccountMutationEnvironment(projectId, env);
  if (typeof configuredEndpoint !== "string") throw new Error("Invalid account media endpoint");
  // Retain the existing production service, but never allow a different host
  // to receive its users' Firebase credentials.
  if (projectId === PRODUCTION_PROJECT && !isEmulator(env)) {
    if (configuredEndpoint && configuredEndpoint !== PRODUCTION_MEDIA) throw new Error("Unexpected production media endpoint");
    return PRODUCTION_MEDIA;
  }
  if (!configuredEndpoint) throw new Error("Explicit isolated media endpoint required");
  const url = new URL(configuredEndpoint);
  if (url.username || url.password || url.search || url.hash || url.pathname !== MEDIA_PATH) {
    throw new Error("Invalid isolated media endpoint");
  }
  if (isEmulator(env)) {
    if (url.protocol !== "http:" || !validLocalHost(url.host)) throw new Error("Emulator media must use loopback");
  } else {
    if (url.protocol !== "https:" || url.port || !/^[a-z0-9]+\.supabase\.co$/.test(url.hostname) ||
        url.origin === new URL(PRODUCTION_MEDIA).origin) {
      throw new Error("Staging media must use a separate Supabase project");
    }
  }
  return url.href;
}

module.exports = {validAccountUid, assertAccountMutationEnvironment, resolveAccountMediaEndpoint};
