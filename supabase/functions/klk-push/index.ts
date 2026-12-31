import { readJsonObject, firebaseJwtOptions, validFirebaseUid, createRateGuard } from "../_shared/request-security.mjs";
import { createRemoteJWKSet, jwtVerify, importPKCS8, SignJWT } from "npm:jose@5";
import {validGroupPushIds,groupPushMembers,groupPushPreferenceActive,groupPushDevice,groupPushEnvelope} from "./group-push.mjs";

import {directPushRecipient,directPushMarkerId,DIRECT_PUSH_RESERVATION_TTL_MS} from "./direct-push.mjs";

// A separate hosted staging backend must not verify production tokens or use
// the production Google service account. The service-account project is checked below.
const supabaseOrigin = (Deno.env.get("SUPABASE_URL") ?? "").replace(/\/$/, "");
const configuredProject = Deno.env.get("FIREBASE_PROJECT_ID") ?? "";
const production = supabaseOrigin === "https://nrnqzzhhvjramxkahkqs.supabase.co";
const hostedStaging = /^https:\/\/[a-z0-9]+\.supabase\.co$/.test(supabaseOrigin) && !production;
const PROJECT_ID = production && (!configuredProject || configuredProject === "klk-familia")
  ? "klk-familia"
  : hostedStaging && configuredProject !== "klk-familia" && /^[a-z][a-z0-9-]{4,29}$/.test(configuredProject)
    ? configuredProject : "";
// Opt in only after validating Firestore rules, delivery and cost in staging.
const DIRECT_PUSH_GUARD = Deno.env.get("KLK_DIRECT_PUSH_GUARD_ENABLED") === "true";
const directPushRate = createRateGuard({limit:120,windowMs:60000});
const FIREBASE_KEYS = createRemoteJWKSet(new URL("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com"));
const ALLOWED_ORIGINS = new Set(["https://cedanoconan-coder.github.io", "https://localhost", "http://localhost"]);

function cors(origin: string | null) {
  const safe = origin && ALLOWED_ORIGINS.has(origin) ? origin : "https://cedanoconan-coder.github.io";
  return {
    "Access-Control-Allow-Origin": safe,
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
    "Content-Type": "application/json; charset=utf-8",
  };
}
function reply(status: number, body: Record<string, unknown>, origin: string | null) {
  return new Response(JSON.stringify(body), { status, headers: cors(origin) });
}
async function verifyUser(request: Request): Promise<string | null> {
  const header = request.headers.get("Authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!PROJECT_ID || !token || token.length > 16384) return null;
  try {
    const { payload } = await jwtVerify(token, FIREBASE_KEYS, firebaseJwtOptions(PROJECT_ID));
    return validFirebaseUid(payload.sub) ? payload.sub as string : null;
  } catch {
    return null;
  }
}
async function getGoogleAccessToken() {
  const raw = Deno.env.get("FIREBASE_SERVICE_ACCOUNT_JSON");
  if (!raw) throw new Error("Falta el secreto FIREBASE_SERVICE_ACCOUNT_JSON en Supabase.");
  const account = JSON.parse(raw);
  if (!account.client_email || !account.private_key || account.project_id !== PROJECT_ID) {
    throw new Error("El JSON de cuenta de servicio no corresponde al proyecto configurado.");
  }
  const key = await importPKCS8(account.private_key, "RS256");
  const now = Math.floor(Date.now() / 1000);
  const assertion = await new SignJWT({
    scope: "https://www.googleapis.com/auth/firebase.messaging https://www.googleapis.com/auth/datastore",
  })
    .setProtectedHeader({ alg: "RS256", typ: "JWT" })
    .setIssuer(account.client_email)
    .setAudience("https://oauth2.googleapis.com/token")
    .setIssuedAt(now)
    .setExpirationTime(now + 3600)
    .sign(key);
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.access_token) throw new Error("Google no autorizó la cuenta de servicio.");
  return result.access_token as string;
}
async function firestoreGet(accessToken: string, path: string) {
  const url = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/${path}`;
  const response = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` } });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Firestore respondió ${response.status} al consultar datos.`);
  return await response.json();
}
function stringField(doc: any, key: string): string {
  return doc?.fields?.[key]?.stringValue ?? "";
}
// A committed, recent, authored legacy group message is the only source for this opt-in push.
async function dispatchGroupPush(senderUid: string, groupId: string, messageId: string, origin: string | null) {
  if (!validGroupPushIds(groupId,messageId)) return reply(400,{error:"Grupo o mensaje inválido."},origin);
  // Off until the candidate APK, rules and Edge Function have all been tested.
  if (Deno.env.get("KLK_GROUP_PUSH_ENABLED") !== "true") return reply(200,{ok:true,enabled:false},origin);
  try {
    const accessToken=await getGoogleAccessToken();
    const [sender,group,message]=await Promise.all([
      firestoreGet(accessToken,`users/${encodeURIComponent(senderUid)}`),
      firestoreGet(accessToken,`klkGroups/${groupId}`),
      firestoreGet(accessToken,`klkGroups/${groupId}/messages/${messageId}`)
    ]);
    const members=groupPushMembers(group,message,senderUid,Date.now());
    if(!sender||!members)return reply(403,{error:"Aviso de grupo no autorizado o vencido."},origin);
    // Reserve once per original message before reading recipients or sending anything.
    const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify([groupId,messageId])));
    const markerId=Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,"0")).join("");
    const markerUrl=`https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/klkGroupPushDispatch?documentId=${markerId}`;
    const markerResponse=await fetch(markerUrl,{method:"POST",headers:{Authorization:`Bearer ${accessToken}`,"Content-Type":"application/json"},body:JSON.stringify({fields:{createdAt:{timestampValue:new Date().toISOString()},expiresAt:{timestampValue:new Date(Date.now()+86400000).toISOString()}}})});
    if(markerResponse.status===409)return reply(200,{ok:true,duplicate:true},origin);
    if(!markerResponse.ok)throw new Error("No se pudo reservar el aviso de grupo.");
    const fcmUrl=`https://fcm.googleapis.com/v1/projects/${PROJECT_ID}/messages:send`;
    let sent=0,failed=0;
    // Bound concurrency and token fanout. Revalidate current membership and opt-in before sending.
    for(let i=0;i<members.length;i+=5){
      const latest=await firestoreGet(accessToken,`klkGroups/${groupId}`);
      const stillAllowed=groupPushMembers(latest,message,senderUid,Date.now());
      if(!stillAllowed)break;
      await Promise.all(members.slice(i,i+5).map(async (recipientUid:string)=>{
        if(!stillAllowed.includes(recipientUid))return;
        try{
          const root=`users/${encodeURIComponent(recipientUid)}`;
          const pref=await firestoreGet(accessToken,`${root}/groupPushPrefs/${groupId}`);
          if(!groupPushPreferenceActive(pref,Date.now()))return;
          if(!await firestoreGet(accessToken,root))return;
          const tokensResponse=await fetch(`https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/${root}/pushTokens?pageSize=25`,{headers:{Authorization:`Bearer ${accessToken}`}});
          if(!tokensResponse.ok){failed++;return;}
          const tokenResult=await tokensResponse.json();
          const devices=new Map<string,{token:string;platform:string}>();
          for(const doc of tokenResult.documents??[]){
            const device=groupPushDevice(doc);
            if(device&&(!devices.has(device.token)||device.platform==="android"))devices.set(device.token,device);
          }
          // Prevent a user who has just muted or left the group from being targeted.
          const [confirmedGroup,confirmedPref]=await Promise.all([
            firestoreGet(accessToken,`klkGroups/${groupId}`),
            firestoreGet(accessToken,`${root}/groupPushPrefs/${groupId}`)
          ]);
          if(!groupPushMembers(confirmedGroup,message,senderUid,Date.now())?.includes(recipientUid)||!groupPushPreferenceActive(confirmedPref,Date.now()))return;
          for(const device of Array.from(devices.values()).slice(0,10)){
            if(!groupPushMembers(confirmedGroup,message,senderUid,Date.now()))break;
            const response=await fetch(fcmUrl,{method:"POST",headers:{Authorization:`Bearer ${accessToken}`,"Content-Type":"application/json"},body:JSON.stringify({message:groupPushEnvelope(groupId,messageId,recipientUid,device,Date.now())})});
            if(response.ok)sent++;else failed++;
          }
        }catch(_){failed++;}
      }));
    }
    console.info("Group notification dispatch",{sent,failed});
    return reply(200,{ok:true},origin);
  }catch(_){
    console.warn("Group notification could not be dispatched.");
    return reply(500,{error:"No se pudo enviar el aviso de grupo."},origin);
  }
}
Deno.serve(async (request: Request) => {
  const origin = request.headers.get("Origin");
  if (request.method === "OPTIONS") return new Response("ok", { headers: cors(origin) });
  if (request.method !== "POST") return reply(405, { error: "Método no permitido." }, origin);

  if (!PROJECT_ID) return reply(503, {error:"El entorno de notificaciones no está configurado."},origin);
  const senderUid = await verifyUser(request);
  if (!senderUid) return reply(401, { error: "La sesión de Firebase no es válida." }, origin);

  let body: { conversationId?: string; messageId?: string; groupId?: string };
  try { body = await readJsonObject(request, 16 * 1024); } catch { return reply(400, { error: "Solicitud no válida." }, origin); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return reply(400,{error:"Solicitud no válida."},origin);
  if ("groupId" in body) return dispatchGroupPush(senderUid,body.groupId??"",body.messageId??"",origin);
  const callId = typeof (body as any).callId === "string" ? (body as any).callId : "";
  const cancel = (body as any).cancel === true;
  if (callId) {
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(callId)) return reply(400, {error:"Identificador de llamada inválido."}, origin);
    try {
      const accessToken = await getGoogleAccessToken();
      const call = await firestoreGet(accessToken, `calls/${callId}`);
      if (!call) return reply(404, {error:"No existe la llamada."}, origin);
      const callerUid = stringField(call,"callerUid");
      const recipientUid = stringField(call,"calleeUid");
      const mode = stringField(call,"mode");
      const status = stringField(call,"status");
      const created = Date.parse(call.fields?.createdAt?.timestampValue ?? "");
      const expiresAt=created+45000;
      if(!recipientUid || recipientUid === callerUid || !Number.isFinite(created) || Date.now()-created < -10000 ||
         (cancel ? (![callerUid,recipientUid].includes(senderUid) || !["active","ended","rejected"].includes(status) || Date.now()-created>90000)
                 : (callerUid!==senderUid || status!=="ringing" || Date.now()>=expiresAt))) {
        return reply(403, {error:"La llamada no está autorizada o ya no está activa."}, origin);
      }
      const tokenUrl = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/users/${recipientUid}/pushTokens?pageSize=100`;
      const tokenResponse = await fetch(tokenUrl,{headers:{Authorization:`Bearer ${accessToken}`}});
      if(!tokenResponse.ok) throw new Error("No se pudieron consultar los dispositivos de llamada.");
      const tokenResult = await tokenResponse.json();
      // Native Android first; Android browser is a fallback, desktop/iOS web remain independent.
      const devices = new Map<string, {token:string; native:boolean; androidWeb:boolean}>();
      for(const doc of (tokenResult.documents ?? [])){
        const token=stringField(doc,"token"),native=stringField(doc,"platform")==="android";
        if(token.length<=50||(cancel&&!native))continue;
        const androidWeb=!native&&stringField(doc,"platform")==="web"&&/Android/i.test(stringField(doc,"userAgent"));
        const previous=devices.get(token);
        if(!previous||native)devices.set(token,{token,native,androidWeb});
      }
      const tokens=[...devices.values()].sort((a,b)=>Number(b.native)-Number(a.native));
      const profile=cancel?null:await firestoreGet(accessToken,`publicProfiles/${encodeURIComponent(callerUid)}`);
      const callerName=(stringField(profile,"displayName")||"Un contacto").slice(0,80);
      const path=stringField(profile,"photoPath");
      const callerPhotoPath=profile?.fields?.directoryVisible?.booleanValue===true&&path.startsWith("avatars/"+callerUid+"/")&&/^avatars\/[A-Za-z0-9_-]{1,128}\/[A-Za-z0-9_-]{1,64}\.[A-Za-z0-9]{1,8}$/.test(path)?path:"";
      // Reserve one send per call and event. Firestore creates the document atomically;
      // clients cannot write this server-only collection under the existing default deny.
      if(!tokens.length)return reply(200,{ok:true,sent:0,registered:0},origin);
      const markerId=encodeURIComponent(callId+"_"+(cancel?"cancel":"ring"));
      const markerUrl=`https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/klkCallPushDispatch?documentId=${markerId}`;
      const marker=await fetch(markerUrl,{method:"POST",headers:{Authorization:`Bearer ${accessToken}`,"Content-Type":"application/json"},body:JSON.stringify({fields:{createdAt:{timestampValue:new Date().toISOString()}}})});
      if(marker.status===409)return reply(200,{ok:true,duplicate:true},origin);
      if(!marker.ok)throw new Error("No se pudo reservar el aviso de llamada.");
      // Recheck after reservation, so a cancelled call cannot begin ringing late.
      const latest=await firestoreGet(accessToken,`calls/${callId}`);
      if(!cancel&&(stringField(latest,"status")!=="ringing"||Date.now()>=expiresAt))return reply(200,{ok:true,expired:true},origin);
      const fcmUrl = `https://fcm.googleapis.com/v1/projects/${PROJECT_ID}/messages:send`;
      let sent=0;
      let nativeAccepted=false;
      for(const device of tokens.slice(0,100)){
        if(!cancel&&Date.now()>=expiresAt)break;
        if(!cancel&&device.androidWeb&&nativeAccepted)continue;
        const token=device.token;
        const response = await fetch(fcmUrl,{
          method:"POST",
          headers:{Authorization:`Bearer ${accessToken}`,"Content-Type":"application/json"},
          body:JSON.stringify({message:{
            token,
            data:cancel?{type:"incoming_call_cancel",callId,recipientUid}:{type:"incoming_call",callId,mode:mode==="video"?"video":"audio",callerName,callerPhotoPath:device.native?callerPhotoPath:"",recipientUid,expiresAt:String(expiresAt)},
            android:{priority:cancel?"NORMAL":"HIGH",ttl:cancel?"45s":`${Math.max(0,Math.floor((expiresAt-Date.now())/1000))}s`},
            webpush:{headers:{TTL:String(Math.max(0,Math.floor((expiresAt-Date.now())/1000))),Urgency:"high"}}
          }})
        });
        if(response.ok){sent++;if(device.native)nativeAccepted=true;}
        else console.warn("FCM rechazó aviso de llamada",response.status);
      }
      return reply(200,{ok:true,sent,registered:tokens.length},origin);
    }catch(error){
      console.error("klk-push call error",error);
      return reply(500,{error:error instanceof Error?error.message:"No se pudo avisar la llamada."},origin);
    }
  }
  const conversationId = typeof body.conversationId === "string" ? body.conversationId : "";
  const messageId = typeof body.messageId === "string" ? body.messageId : "";
  if (!/^[A-Za-z0-9_-]{10,140}$/.test(conversationId) || !/^[A-Za-z0-9_-]{1,150}$/.test(messageId)) {
    return reply(400, { error: "Falta la conversación o el mensaje." }, origin);
  }

  // Rate-limit direct notices separately, so they cannot exhaust call or
  // group notification allowance. The in-memory guard is per instance.
  if (DIRECT_PUSH_GUARD && !directPushRate(senderUid)) return reply(429,{error:"Demasiados avisos seguidos."},origin);
  try {
    const accessToken = await getGoogleAccessToken();
    const [conversation, message] = await Promise.all([
      firestoreGet(accessToken, `conversations/${conversationId}`),
      firestoreGet(accessToken, `conversations/${conversationId}/messages/${messageId}`),
    ]);
    if (!conversation || !message) return reply(404, { error: "No se encontró el mensaje." }, origin);
    if (stringField(message, "uid") !== senderUid) return reply(403, { error: "No puedes notificar por un mensaje de otra persona." }, origin);
    const members = (conversation.fields?.members?.arrayValue?.values ?? []).map((item: any) => item.stringValue).filter(Boolean);
    if (members.length !== 2 || !members.includes(senderUid)) return reply(403, { error: "No tienes acceso a esta conversación." }, origin);
    const recipientUid = members.find((uid: string) => uid !== senderUid);
    if (!recipientUid || !validFirebaseUid(recipientUid)) return reply(400, { error: "No se encontró el destinatario." }, origin);
    if (DIRECT_PUSH_GUARD) {
      // The server's committed createdAt is independent of client/offline time.
      if (directPushRecipient(conversation,message,senderUid,Date.now()) !== recipientUid)
        return reply(403,{error:"Aviso no autorizado o vencido."},origin);
      const [outgoingBlock,incomingBlock] = await Promise.all([
        firestoreGet(accessToken,`userBlocks/${senderUid}/blocked/${recipientUid}`),
        firestoreGet(accessToken,`userBlocks/${recipientUid}/blocked/${senderUid}`)
      ]);
      if (outgoingBlock || incomingBlock) return reply(403,{error:"Aviso no autorizado."},origin);
    }

    const tokenUrl = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/users/${recipientUid}/pushTokens?pageSize=100`;
    const tokenResponse = await fetch(tokenUrl, { headers: { Authorization: `Bearer ${accessToken}` } });
    if (!tokenResponse.ok) throw new Error("No se pudieron consultar los dispositivos registrados.");
    const tokenResult = await tokenResponse.json();
    const devices = new Map<string, boolean>();
    for (const doc of tokenResult.documents ?? []) {
      const token=stringField(doc,"token");
      if(token.length<=50)continue;
      const native=stringField(doc,"platform")==="android" && stringField(doc,"userAgent")==="KLK-native-message-v1";
      devices.set(token,native||devices.get(token)===true);
    }
    const tokens=Array.from(devices.keys());
    if (!tokens.length) return reply(200, { ok: true, sent: 0, message: "El destinatario todavía no ha activado las notificaciones en ningún dispositivo." }, origin);

    if (DIRECT_PUSH_GUARD) {
      // Firestore's create-only document ID is an atomic reservation across
      // Edge instances. Duplicate requests cannot send FCM again. Preserve
      // the marker after an ambiguous send failure to avoid duplicate alerts.
      const markerId = await directPushMarkerId(conversationId,messageId);
      const now = Date.now();
      const markerUrl = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/klkDirectPushDispatch?documentId=${markerId}`;
      const marker = await fetch(markerUrl,{method:"POST",headers:{Authorization:`Bearer ${accessToken}`,"Content-Type":"application/json"},
        body:JSON.stringify({fields:{createdAt:{timestampValue:new Date(now).toISOString()},expiresAt:{timestampValue:new Date(now+DIRECT_PUSH_RESERVATION_TTL_MS).toISOString()}}})});
      if (marker.status === 409) return reply(200,{ok:true,duplicate:true},origin);
      if (!marker.ok) return reply(503,{error:"No se pudo reservar el aviso."},origin);
    }

    const senderName = stringField(message, "displayName") || "Un contacto";
    const kind = stringField(message, "type");
    const content = stringField(message, "text").replace(/\s+/g, " ").trim();
    const preview = kind === "text" ? (content || "Mensaje") : kind === "image" ? "📷 Foto" : kind === "audio" ? "🎤 Nota de voz" : kind === "location" ? "📍 Ubicación" : kind === "sticker" ? "Sticker" : kind === "file" ? "📎 Archivo adjunto" : "Mensaje nuevo";
    const fcmUrl = `https://fcm.googleapis.com/v1/projects/${PROJECT_ID}/messages:send`;
    let sent = 0;
    for (const token of tokens.slice(0, 100)) {
      const response = await fetch(fcmUrl, {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          message: {
            token,
            ...(devices.get(token) ? {
              android: { priority: "HIGH", ttl: "86400s" },
              data: { type: "chat_message_v1", title: `klk · ${senderName.slice(0, 80)}`, body: "Mensaje nuevo", recipientUid, conversationId, senderUid, messageId },
            } : {
              data: { title: `klk · ${senderName.slice(0, 80)}`, body: preview.slice(0, 180), conversationId, senderUid, messageId },
              webpush: { headers: { TTL: "86400" } },
            }),
          },
        }),
      });
      if (response.ok) sent++;
      else {
        const failure = await response.json().catch(() => ({}));
        console.warn("FCM no aceptó un dispositivo:", response.status, failure?.error?.status || "sin código");
      }
    }
    return reply(200, { ok: true, sent, registered: tokens.length }, origin);
  } catch (error) {
    console.error("klk-push error:", error);
    return reply(500, { error: error instanceof Error ? error.message : "No se pudo enviar la notificación." }, origin);
  }
});
