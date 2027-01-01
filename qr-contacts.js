(()=>{
"use strict";
const $=id=>document.getElementById(id);
const serverTime=()=>firebase.firestore.FieldValue.serverTimestamp();
const current=()=>typeof auth!=="undefined"&&auth?.currentUser;
const store=()=>typeof db!=="undefined"&&db;
let unsubs=[];
let opening=false,openEpoch=0,scanEpoch=0;
let scannerStream=null,scannerTimer=null,scannerBusy=false;
function notify(message){$("qrContactNotice").textContent=message;}
function stopScanner(){++scanEpoch;if(scannerTimer){clearInterval(scannerTimer);scannerTimer=null;}if(scannerStream){scannerStream.getTracks().forEach(t=>t.stop());scannerStream=null;}const video=$("qrScannerVideo");if(video){video.pause();video.srcObject=null;}const area=$("qrScannerArea");if(area)area.hidden=true;scannerBusy=false;}
function close(){++openEpoch;stopScanner(); $("qrContactOverlay").hidden=true;unsubs.forEach(fn=>fn());unsubs=[];opening=false;}
const PUBLIC_CONTACT_URL="https://cedanoconan-coder.github.io/klk-android/";
const validUid=uid=>typeof uid==="string"&&/^[a-zA-Z0-9_-]{6,128}$/.test(uid);
function qrLink(uid){const url=new URL(PUBLIC_CONTACT_URL);url.searchParams.set("contact",uid);return url.href;}
async function ensureMember(owner,other,valid=()=>true){
 if(current()?.uid!==owner||!valid())throw new Error("Sesión cambiada");
 const ref=db.collection("qrContacts").doc(owner).collection("members").doc(other);
 // Existing membership is immutable by design; a repeat must not issue an update.
 return db.runTransaction(async tx=>{
  const existing=await tx.get(ref);
  if(current()?.uid!==owner||!valid())throw new Error("Sesión cambiada");
  if(!existing.exists)tx.set(ref,{uid:other,addedAt:serverTime()});
 });
}
let approvalUnsub=null,approvalOwner=null;
const syncedApprovals=new Set();
function watchApproved(user){
 if(approvalUnsub)approvalUnsub();
 approvalUnsub=null;approvalOwner=user?.uid||null;syncedApprovals.clear();
 if(!approvalOwner||!store())return;
 const owner=approvalOwner;
 // Listen for sender-side approval, even after the QR panel closes.
 approvalUnsub=db.collection("qrContactRequests").where("from","==",owner).onSnapshot(snapshot=>{
  for(const request of snapshot.docs){
   const data=request.data();
   if(data.status!=="approved"||!validUid(data.to)||data.to===owner||syncedApprovals.has(request.id))continue;
   syncedApprovals.add(request.id);
   void ensureMember(owner,data.to).catch(error=>{
    if(approvalOwner===owner)syncedApprovals.delete(request.id);
    console.warn("KLK contact approval sync",error.code||error.message);
   });
  }
 },error=>console.warn("KLK contact approval listener",error.code||error.message));
}
async function open({addFirst=false,requestsFirst=false}={}){
 if(!current()||!store()||opening)return;
 opening=true;
 const epoch=++openEpoch;
 $("qrContactOverlay").hidden=false;
 const addSection=$("qrContactAddSection"),pendingSection=$("qrContactRequestsSection"),anchor=$("qrContactSectionsEnd");
 anchor.before(addSection,pendingSection);
 if(addFirst)$("qrContactNotice").after(addSection);
 if(requestsFirst)$("qrContactNotice").after(pendingSection);
 $("qrContactOverlay").scrollTop=0;
 unsubs.forEach(fn=>fn());unsubs=[];
 notify("");
 const uid=current().uid;
 const url=qrLink(uid);
 $("qrContactLink").value=url;
 const box=$("qrContactCode");box.replaceChildren();
 if(window.QRCode)new QRCode(box,{text:url,width:180,height:180,colorDark:"#33265d",colorLight:"#ffffff"});
 else box.textContent="Comparte el enlace de tu perfil";
 try{
  const doc=await db.collection("contactPrivacy").doc(uid).get();
  if(epoch!==openEpoch||current()?.uid!==uid)return;
  $("qrContactMode").value=doc.exists&&doc.data().mode==="direct"?"direct":"approval";
 }catch(e){if(epoch!==openEpoch||current()?.uid!==uid)return;notify("No se pudo consultar la privacidad: "+e.message);}
 if(epoch!==openEpoch||current()?.uid!==uid)return;
 $("qrContactPending").textContent="Consultando solicitudes…";
 $("qrContactOutgoing").textContent="Consultando solicitudes…";
 unsubs.push(db.collection("qrContactRequests").where("to","==",uid).onSnapshot(snapshot=>{
  if(epoch!==openEpoch||current()?.uid!==uid)return;
  const list=$("qrContactPending");list.replaceChildren();
  const pending=snapshot.docs.filter(d=>d.data().status==="pending");
  if(!pending.length)list.textContent="No tienes solicitudes recibidas pendientes.";
  pending.forEach(d=>{
   const row=document.createElement("div");row.style.cssText="padding:10px;border-bottom:1px solid #ddd";
   const label=document.createElement("span");label.textContent="Solicitud de contacto: "+d.data().from.slice(0,12)+"… ";
   const accept=document.createElement("button");accept.textContent="Aceptar";accept.style.width="auto";
   accept.onclick=async()=>{try{await d.ref.update({status:"approved",updatedAt:serverTime()});await ensureMember(uid,d.data().from);notify("Solicitud aceptada. El contacto queda autorizado.");}catch(e){notify(e.message);}};
   const reject=document.createElement("button");reject.textContent="Rechazar";reject.style.width="auto";reject.className="secondary";
   reject.onclick=async()=>{try{await d.ref.update({status:"rejected",updatedAt:serverTime()});}catch(e){notify(e.message);}};
   row.append(label,accept,reject);list.append(row);
  });
 },e=>{if(epoch===openEpoch)$("qrContactPending").textContent="No se pudieron consultar las solicitudes recibidas.";}));
 unsubs.push(db.collection("qrContactRequests").where("from","==",uid).onSnapshot(snapshot=>{
  if(epoch!==openEpoch||current()?.uid!==uid)return;
  const list=$("qrContactOutgoing");list.replaceChildren();
  const pending=snapshot.docs.filter(d=>d.data().status==="pending");
  if(!pending.length)list.textContent="No tienes solicitudes enviadas pendientes.";
  for(const request of pending){const row=document.createElement("p");row.textContent="Contacto "+request.data().to.slice(0,12)+"… · Esperando aprobación";list.append(row);}
 },e=>{if(epoch===openEpoch)$("qrContactOutgoing").textContent="No se pudieron consultar las solicitudes enviadas.";}));
}
async function add(uid,report=notify,valid=()=>true){
 if(!current())return report("Inicia sesión para agregar contactos");
 if(!validUid(uid)||uid===current().uid)return report("Código de contacto no válido");
 try{
  const owner=current().uid;
  const check=()=>{if(current()?.uid!==owner||!valid())throw new Error("Sesión cambiada");};check();
  const member=db.collection("qrContacts").doc(owner).collection("members").doc(uid);
  const existingMember=await member.get({source:"server"});check();
  if(existingMember.exists){report("Este contacto ya está agregado");return "added";}
  const privacy=await db.collection("contactPrivacy").doc(uid).get({source:"server"});check();
  const direct=privacy.exists&&privacy.data().mode==="direct";
  if(direct){
   await ensureMember(owner,uid,valid);check();
   report("Contacto agregado correctamente");
   return "added";
  }else{
   if(current()?.uid!==owner)throw new Error("Sesión cambiada");
   const id=owner+"_"+uid;
   const ref=db.collection("qrContactRequests").doc(id);
   // Do not read a nonexistent request: the get rule depends on resource.data
   // and Firebase rejects that lookup before the first request exists.
   try{
    const payload={from:owner,to:uid,status:"pending",createdAt:serverTime(),updatedAt:serverTime()};
    const batch=db.batch();
    batch.set(ref,payload);
    batch.set(db.collection("abuseGuards").doc(owner).collection("actions").doc("qrRequest"),{target:id,at:serverTime()});
    check();try{await batch.commit();check();}catch(error){
     // Compatibility with rules not yet rolled out. Once enforcement is on,
     // the server rejects this fallback too; it cannot bypass the cooldown.
     if(error.code!=="permission-denied"||current()?.uid!==owner)throw error;
     check();await ref.set(payload);check();
    }
    report("Solicitud enviada. Espera su aprobación.");
    return "pending";
   }catch(writeError){
    // An existing request is intentionally immutable to the sender.
    // Fetch its status only after the create attempt has failed.
    check();let existing=null;
    try{existing=await ref.get();}catch(readError){}
    check();if(existing?.exists){
     if(existing.data().status==="approved"){
      await ensureMember(owner,uid,valid);check();
      report("Contacto agregado");
      return "added";
     }
     report("Esta solicitud ya existe: "+existing.data().status);
     return existing.data().status==="pending"?"pending":null;
    }
    throw writeError;
   }
  }
 }catch(e){console.warn("KLK contact add",e.code||e.message);if(!valid())return null;report(e.code==="permission-denied"?"No se pudo agregar. Comprueba que el contacto exista, permita solicitudes y que ninguno haya bloqueado al otro. Si enviaste otra solicitud recientemente, espera unos segundos.": "No se pudo agregar: "+e.message);}
}
function parseContact(raw){
 try{
  const u=new URL(raw);
  const normalize=path=>path.endsWith("/")?path.slice(0,-1):path;
  const canonical=new URL(PUBLIC_CONTACT_URL);
  const publicMatch=u.origin===canonical.origin&&(normalize(u.pathname)===normalize(canonical.pathname)||u.pathname===new URL("contacto.html",canonical).pathname);
  // Accept legacy APK QR codes as identifiers only, never navigate to localhost.
  const legacyMatch=u.origin==="https://localhost"&&normalize(u.pathname)==="";
  if(u.username||u.password||(!publicMatch&&!legacyMatch))return null;
  const uid=u.searchParams.get("contact");return validUid(uid)?uid:null;
 }catch(e){return validUid(raw)?raw:null;}
}
async function scanContact(raw){
 const uid=parseContact(raw);if(!uid){notify("Este QR no pertenece a un contacto KLK válido");return;}
 stopScanner();$("qrContactTarget").value=uid;const result=await add(uid);
 if(result==="added"||result==="pending"){close();document.querySelector('.homeBottom button[data-tab="chats"]')?.click();const message=document.createElement("div");message.textContent=result==="added"?"Contacto agregado":"Solicitud de contacto enviada";message.setAttribute("role","status");message.style.cssText="position:fixed;bottom:90px;left:16px;right:16px;z-index:10002;padding:14px;border-radius:12px;background:#075e54;color:white;text-align:center";document.body.append(message);setTimeout(()=>message.remove(),4000);}
}
async function startScanner(){
 if(!current())return notify("Inicia sesión para escanear contactos");
 if(!navigator.mediaDevices?.getUserMedia)return notify("La cámara no está disponible en este dispositivo");
 if(!("BarcodeDetector" in window))return notify("Este dispositivo no admite lectura QR integrada. Puedes abrir el QR con la cámara del teléfono o pegar el enlace.");
 stopScanner();const epoch=scanEpoch,uid=current().uid;const area=$("qrScannerArea");area.hidden=false;notify("Apunta la cámara al código QR de KLK");
 try{
  const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:"environment"}},audio:false});
  if(epoch!==scanEpoch||current()?.uid!==uid||$("qrContactOverlay").hidden){stream.getTracks().forEach(t=>t.stop());return;}
  scannerStream=stream;
  const video=$("qrScannerVideo");video.srcObject=scannerStream;await video.play();
  if(epoch!==scanEpoch)return;
  const detector=new BarcodeDetector({formats:["qr_code"]});
  scannerTimer=setInterval(async()=>{
   if(scannerBusy||video.readyState<2)return;scannerBusy=true;
   try{const codes=await detector.detect(video);if(epoch===scanEpoch&&codes.length){await scanContact(codes[0].rawValue);}}catch(e){notify("No se pudo leer el QR: "+e.message);stopScanner();}
   finally{scannerBusy=false;}
  },300);
 }catch(e){if(epoch===scanEpoch){stopScanner();notify("No se pudo abrir la cámara: "+e.message);}}
}
function init(){
 window.klkAddSharedContact=(uid,report,valid)=>add(uid,report,valid);
 window.klkContactShareLink=qrLink;
 const style=document.createElement("style");style.textContent="#qrContactOverlay[hidden]{display:none!important}#qrContactOverlay{position:fixed;inset:0;z-index:10000;background:#fff;color:#17211e;overflow:auto;padding:22px;max-width:760px;margin:auto}#qrContactOverlay button{max-width:100%}#qrContactCode{width:200px;min-height:200px;margin:12px auto;padding:10px;background:white}";document.head.append(style);
 const panel=document.createElement("section");panel.id="qrContactOverlay";panel.hidden=true;
 panel.innerHTML='<button type="button" id="qrContactClose" class="secondary">← Volver</button><p id="qrContactNotice" role="status"></p><h2>Contactos KLK por QR</h2><p>Comparte tu QR personal con quien quieras agregar.</p><div id="qrContactCode"></div><input id="qrContactLink" readonly aria-label="Enlace de contacto"><button type="button" id="qrContactShare">Compartir enlace</button><h3>Privacidad</h3><label for="qrContactMode">Cuando me encuentran por QR o contacto compartido</label><select id="qrContactMode" style="width:100%;padding:12px"><option value="approval">Solicitar mi aprobación (predeterminado)</option><option value="direct">Agregar directamente</option></select><button type="button" id="qrContactSave">Guardar privacidad</button><section id="qrContactAddSection"><h3>Agregar contacto</h3><button type="button" id="qrScanStart">▦ Escanear código QR</button><div id="qrScannerArea" hidden><video id="qrScannerVideo" autoplay muted playsinline style="width:100%;max-height:55vh;background:#111;border-radius:14px"></video><button type="button" id="qrScanStop" class="secondary">Cerrar cámara</button></div><p>Pega el enlace o identificador recibido. También puedes escanear el QR con la cámara del teléfono para abrir el enlace.</p><input id="qrContactTarget" placeholder="Enlace o identificador KLK"><button type="button" id="qrContactAdd">Agregar contacto</button></section><section id="qrContactRequestsSection"><h3>Mis solicitudes</h3><h4>Recibidas</h4><div id="qrContactPending"></div><h4>Enviadas</h4><div id="qrContactOutgoing"></div></section><div id="qrContactSectionsEnd"></div>';
 document.body.append(panel);
 const entry=document.createElement("button");entry.type="button";entry.textContent="▦ Contactos por QR";entry.className="secondary";entry.id="qrContactEntry";entry.onclick=open;
 const profileActions=$("profileShareShortcut")?.parentElement;
 if(profileActions)profileActions.after(entry);
 else ($("homeProfilePanel")||$("homeView"))?.append(entry);
 $("qrContactClose").onclick=close;
 $("usersOverlayAddContact")?.addEventListener("click",()=>{void open({addFirst:true});});
 $("usersOverlayScan")?.addEventListener("click",async()=>{await open({addFirst:true});if(!$("qrContactOverlay").hidden)await startScanner();});
 $("usersOverlayRequests")?.addEventListener("click",()=>{void open({requestsFirst:true});});
 $("qrScanStart").onclick=startScanner;$("qrScanStop").onclick=stopScanner;
 $("qrChatsScanEntry")?.remove();
 $("klkToolsQrContacts")?.addEventListener("click",()=>{void open({addFirst:true});});
 if(typeof auth!=="undefined"&&auth?.onAuthStateChanged)auth.onAuthStateChanged(user=>{if(opening)close();watchApproved(user);});
 $("qrContactSave").onclick=async()=>{try{await db.collection("contactPrivacy").doc(current().uid).set({mode:$("qrContactMode").value,updatedAt:serverTime()});notify("Privacidad guardada");}catch(e){notify(e.message);}};
 $("qrContactShare").onclick=async()=>{const url=$("qrContactLink").value;try{if(navigator.share)await navigator.share({title:"Mi contacto KLK",url});else{await navigator.clipboard.writeText(url);notify("Enlace copiado");}}catch(e){notify("Comparte este enlace manualmente");}};
 $("qrContactAdd").onclick=()=>{let val=$("qrContactTarget").value.trim();try{val=parseContact(val)||"";}catch(e){}void add(val);};
 // Keep the link pending until Firebase Auth has restored or created the session.
 let incoming=null,processing=false;
 const finish=async()=>{
  if(processing||!incoming||!current()||!store())return;
  processing=true;
  const uid=incoming,owner=current().uid;
  incoming=null;
  try{
   await open();
   if(current()?.uid!==owner)return;
   $("qrContactTarget").value=uid;
   const result=await add(uid);
   if(current()?.uid!==owner)return;
   if(result==="added"||result==="pending"){
    const url=new URL(location.href);
    if(url.searchParams.get("contact")===uid){
     url.searchParams.delete("contact");
     history.replaceState(history.state,"",url.pathname+url.search+url.hash);
    }
    if(!window.Capacitor?.isNativePlatform?.()){
     close();
     document.querySelector('.homeBottom button[data-tab="chats"]')?.click();
     const notice=document.createElement("div");
     notice.setAttribute("role","status");
     notice.textContent=result==="added"?"Contacto agregado a KLK":"Solicitud de contacto enviada; pendiente de aprobación";
     notice.style.cssText="position:fixed;bottom:95px;left:16px;right:16px;z-index:10001;padding:14px;border-radius:12px;background:#075e54;color:#fff;text-align:center;box-shadow:0 4px 18px #0003";
     document.body.append(notice);
     setTimeout(()=>notice.remove(),4500);
    }
   }
  }finally{
   processing=false;
   if(incoming)void finish();
  }
 };
 const queueContact=uid=>{
  if(!validUid(uid))return;
  incoming=uid;
  void finish();
 };
 queueContact(new URLSearchParams(location.search).get("contact"));
 if(typeof auth!=="undefined")auth?.onAuthStateChanged(user=>{if(user)void finish();});
 const app=window.Capacitor?.Plugins?.App;
 if(window.Capacitor?.isNativePlatform?.()&&app){
  let receivedLiveLink=false;
  const openContactUrl=url=>{
   try{
    const parsed=new URL(url);
    if(parsed.origin!==new URL(PUBLIC_CONTACT_URL).origin)return;
    queueContact(parseContact(parsed.href));
   }catch(_){}
  };
  app.addListener("appUrlOpen",({url})=>{
   receivedLiveLink=true;
   openContactUrl(url);
  });
  app.getLaunchUrl().then(result=>{
   if(!receivedLiveLink&&result?.url)openContactUrl(result.url);
  }).catch(()=>{});
 }
 window.addEventListener("popstate",()=>{if(!$("qrContactOverlay").hidden)close();});
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);else init();
})();