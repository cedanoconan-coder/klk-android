function klkNotificationTarget(value, scope) {
  const base = new URL(scope);
  try {
    const url = new URL(typeof value === "string" && value ? value : "./", base);
    if (url.origin !== base.origin || url.username || url.password) return base.href;
    if (!url.pathname.startsWith(base.pathname)) {
      if (url.pathname === "/" || url.pathname === "/index.html") {
        const repaired = new URL(base.href);
        repaired.search = url.search;
        repaired.hash = url.hash;
        return repaired.href;
      }
      return base.href;
    }
    return url.href;
  } catch (_) { return base.href; }
}
self.addEventListener("notificationclick", event => {
  event.notification.close();
  const info = event.notification.data || {};
  const target = klkNotificationTarget(info.url, self.registration.scope);
  if (event.action === "decline") return;
  event.waitUntil((async () => {
    const clientsList = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of clientsList) {
      if (client.url.startsWith(self.registration.scope) && "focus" in client) { await client.focus(); return; }
    }
    if (self.clients.openWindow) await self.clients.openWindow(target);
  })());
});

importScripts("./klk-vendor-sw-app.js");
importScripts("./klk-vendor-sw-messaging.js");

firebase.initializeApp({
  apiKey: "AIzaSyAgMkDOS77y-jHnzCEteQW1UgC90gShjuU",
  authDomain: "klk-familia.firebaseapp.com",
  projectId: "klk-familia",
  storageBucket: "klk-familia.firebasestorage.app",
  messagingSenderId: "184754934059",
  appId: "1:184754934059:web:1d385677b2c7c00699b56e",
  measurementId: "G-DXX2PHDNN0"
});
const messaging = firebase.messaging();
async function klkWebRoomMuted(data){
 if(typeof data.conversationId!=="string"||typeof data.senderUid!=="string")return false;
 try{
  const cache=await caches.open("klk-notification-prefs-v1");
  const response=await cache.match(new URL("./klk-local-muted-rooms",self.registration.scope));
  if(!response)return false;
  const p=await response.json();
  return typeof p.owner==="string"&&p.owner!==data.senderUid&&data.conversationId===[p.owner,data.senderUid].sort().join("__")&&Array.isArray(p.rooms)&&p.rooms.includes(data.conversationId);
 }catch{return false;}
}
messaging.onBackgroundMessage(async payload => {
  const data = payload && payload.data ? payload.data : {};
  if (data.type === "incoming_call" && typeof data.callId === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(data.callId)) {
    const video = data.mode === "video";
    const caller = typeof data.callerName === "string" ? data.callerName.slice(0,80) : "Un contacto";
    return self.registration.showNotification("KLK · Llamada entrante", {
      body: caller + (video ? " te está videollamando" : " te está llamando"),
      icon: "./icon-192.png", badge: "./icon-192.png",
      tag: "klk-call-" + data.callId, renotify: true,
      requireInteraction: true,
      vibrate: [350,150,350,150,350],
      data: { url: "./?incomingCall=" + encodeURIComponent(data.callId) },
      actions: [{action:"answer",title:"Abrir llamada"},{action:"decline",title:"Cerrar aviso"}]
    });
  }
  const muted=await klkWebRoomMuted(data);
  const title = data.title || "klk · Nuevo mensaje";
  const body = typeof data.body === "string" && data.body.trim() ? data.body.trim().slice(0,240) : "Tienes un mensaje nuevo";
  return self.registration.showNotification(title, {
    body,
    icon: "./icon-192.png",
    badge: "./icon-192.png",
    tag: "klk-" + (data.conversationId || "message"),
    data: { url: "./?from=notification" },
    actions: [{action:"open",title:"Ver conversación"}],
    timestamp: Date.now(),
    ...(muted?{silent:true,renotify:false}:{renotify:true,vibrate:[180,80,180]})
  });
});
const CACHE_NAME = "klk-shell-respaldo-incremental-v6";
// Only bound network-first requests when a same-version shell fallback exists.
async function klkShellNetwork(request, cached){
  const controller=new AbortController();
  const timer=cached?setTimeout(()=>controller.abort(),3000):null;
  try{return await fetch(request,{cache:"no-store",signal:controller.signal});}
  finally{if(timer!==null)clearTimeout(timer);}
}
const APP_SHELL = ["./klk-nearby-chat.js", "./", "./index.html", "./manifest.webmanifest", "./icon.svg", "./icon-192.png", "./icon-512.png", "./icon-maskable-512.png", "./calls.js?v=245", "./klk-call-theme.css?v=4", "./navigation.js", "./chat-camera.js?v=251", "./document-scan.mjs?v=2", "./document-edges.mjs?v=4", "./document-paper-lines.mjs?v=2", "./klk-sound-stickers.js?v=3", "./sticker-studio.js?v=7", "./status-camera-effects.js?v=439", "./version.json", "./klk-language.js?v=4", "./klk-live-wallpapers.css?v=3", "./klk-drive-backup.js?v=2", "./e2ee-background-vault.js?v=1", "./e2ee-crypto-engine.js?v=199", "./e2ee-operation-queue.mjs", "./encrypted-media-outbox.mjs", "./encrypted-media-recovery.mjs", "./encrypted-media-recovery-controller.mjs", "./encrypted-media-firebase-adapter.mjs", "./encrypted-media-expiry.mjs", "./e2ee-crypto-wasm-index.js", "./e2ee-crypto-wasm-bindings.js", "./e2ee-crypto-wasm-bg.wasm", ...Array.from({length:6}, (_,i) => `./assets/klk-familia-original-${String(i+1).padStart(2,"0")}.webp`), ...Array.from({length:6}, (_,i) => `./assets/klk-familia-original-${String(i+1).padStart(2,"0")}.png`)];
// Exact entry-point URLs (including version query strings) for cold offline start.
APP_SHELL.push(...["./klk-device-health.mjs?v=1","./durable-sends.mjs","./manifest.webmanifest","./icon-192.png","./klk-call-theme.css?v=4","./navigation.js","./android-back-navigation.js?v=9","./klk-vendor-firebase-app.js","./klk-vendor-firebase-auth.js","./klk-vendor-firebase-firestore.js","./klk-vendor-firebase-messaging.js","./klk-vendor-supabase.js","./klk-vendor-qrcode.js","./e2ee-background-vault.js?v=1","./chat-camera.js?v=251","./calls.js?v=245","./group-calls.js?v=198","./status-camera-effects.js?v=439","./qr-contacts.js?v=9","./klk-sound-stickers.js?v=4","./sticker-studio.js?v=7","./ui-cleanup-v432.css?v=432","./status-photo-editor-v433.css?v=433","./status-preview-design.css?v=442","./status-touch-ui.css?v=440","./status-music-picker.js?v=451","./klk-live-wallpapers.css?v=3","./klk-language.js?v=5","./klk-drive-backup.js?v=3","./klk-recovery-backup.js?v=4","./klk-chat-archive.js?v=5","./klk-backup-schedule.js?v=4","./klk-room-recovery.mjs","./klk-room-recovery-ui.mjs","./klk-backup-source-proof.mjs","./klk-backup-incremental.mjs","./klk-backup-simple.mjs","./klk-recovery-bundle.mjs","./klk-full-backup-format.mjs","./klk-full-backup-chat-items.mjs","./bible.js?v=20261213-2","./e2ee-key-transport.js","./e2ee-crypto-engine.js?v=199","./encrypted-media-firebase-adapter.mjs","./encrypted-media-expiry.mjs"]);
self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => Promise.allSettled(APP_SHELL.map(path => cache.add(path)))));
  self.skipWaiting();
});
self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith("klk-shell-") && key !== CACHE_NAME).map(key => caches.delete(key)))));
  self.clients.claim();
});
self.addEventListener("fetch", event => {
  const request = event.request;
  if(request.method !== "GET")return;
  const url = new URL(request.url);
  if(url.origin !== self.location.origin)return;
  // No almacenar invitaciones ni respuestas de servicios privados.
  if(url.searchParams.has("invite"))return;
  const isShell = request.mode === "navigate" || /\.(?:js|mjs|wasm|css|svg|webmanifest|html|png)$/.test(url.pathname) || url.pathname.endsWith("/") || /\/assets\/klk-familia-original-\d{2}\.(?:webp|png)$/.test(url.pathname);
  if(!isShell)return;
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE_NAME);
    if(request.mode==="navigate"){
      const fallback=(await cache.match(request))||(await cache.match("./index.html"));
      try{const fresh=await klkShellNetwork(request,fallback);if(fresh.ok){await cache.put(request,fresh.clone());return fresh;}return fallback&&(fresh.status>=500||fresh.status===408||fresh.status===429)?fallback:fresh;}catch(error){return fallback||Response.error();}
    }
    const cached=await cache.match(request);
    if(/\/encrypted-media-(?:outbox|recovery|recovery-controller|firebase-adapter|expiry)\.mjs$/.test(url.pathname) || /\/e2ee-(?:crypto-engine|crypto-wasm-index|crypto-wasm-bindings|crypto-wasm-bg|operation-queue)\.(?:js|mjs|wasm)$/.test(url.pathname) || url.pathname.endsWith("/status-camera-effects.js") || url.pathname.endsWith("/chat-camera.js") || url.pathname.endsWith("/calls.js") || url.pathname.endsWith("/sticker-studio.js") || url.pathname.endsWith("/navigation.js")){
      try{const fresh=await klkShellNetwork(request,cached);if(fresh.ok){await cache.put(request,fresh.clone());return fresh;}}catch(error){}
      return cached||Response.error();
    }
    const update=fetch(request).then(async fresh=>{if(fresh.ok)await cache.put(request,fresh.clone());return fresh;});
    if(cached){event.waitUntil(update.catch(()=>{}));return cached;}
    try{return await update;}catch(error){return Response.error();}
  })());
});
