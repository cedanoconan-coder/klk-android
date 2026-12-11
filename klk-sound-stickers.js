/* KLK sound sticker: a bounded image + audio container, transported as one encrypted attachment. */
(()=>{
"use strict";
const MIME="application/vnd.klk.sound-sticker", MAX=5*1024*1024, MAX_AUDIO=1024*1024;
const images=/^image\/(png|jpeg|webp|gif)$/i, sounds=/^audio\/(webm|ogg|mp4|mpeg|wav|x-wav|aac)$/i;
const normalized=b=>b.type.split(";")[0].toLowerCase();
function valid(i,a){if(!images.test(normalized(i))||!sounds.test(normalized(a))||!i.size||!a.size||a.size>MAX_AUDIO||i.size+a.size>MAX-512)throw Error("Sticker o audio no compatible (máximo 5 MB juntos y 1 MB de sonido).");}
function pack(i,a){valid(i,a);const header=JSON.stringify({v:1,image:normalized(i),audio:normalized(a),size:i.size})+"\n";return new File([header,i,a],"sticker-klk-sound.klks",{type:MIME});}
async function unpack(blob){if(blob.size>MAX||blob.size<5)throw Error("Sticker no válido.");const h=new Uint8Array(await blob.slice(0,512).arrayBuffer()),end=h.indexOf(10);if(end<1)throw Error("Cabecera inválida.");const m=JSON.parse(new TextDecoder().decode(h.slice(0,end)));if(m.v!==1||!Number.isSafeInteger(m.size)||m.size<1||m.size>=blob.size-end-1||!images.test(m.image)||!sounds.test(m.audio))throw Error("Formato inválido.");const i=blob.slice(end+1,end+1+m.size,m.image),a=blob.slice(end+1+m.size,blob.size,m.audio);valid(i,a);return {i,a};}
let playing=null;
const live=new Map();
const cleanup=()=>{for(const [node,entry] of live){if(!node.isConnected){entry.audio.pause();if(playing===entry.audio)playing=null;entry.urls.forEach(u=>URL.revokeObjectURL(u));live.delete(node);}}};
let observer;
function stop(){if(playing){playing.pause();playing.currentTime=0;playing=null;}}
document.addEventListener("visibilitychange",()=>{if(document.hidden)stop();});
function render(source,thumbnail=false){
 const button=document.createElement(thumbnail?"div":"button");if(!thumbnail)button.type="button";button.className="klkSoundSticker";button.setAttribute("aria-label",thumbnail?"Sticker con sonido":"Reproducir sticker con sonido");button.textContent="♪";
 (async()=>{try{const blob=typeof source==="string"?await (await fetch(source,{credentials:"omit"})).blob():source;const {i,a}=await unpack(blob);if(!button.isConnected)return;
 const img=document.createElement("img"),badge=document.createElement("span");img.alt="Sticker con sonido";img.src=URL.createObjectURL(i);badge.textContent="♪";badge.className="klkSoundBadge";button.replaceChildren(img,badge);
 if(thumbnail){live.set(button,{audio:{pause(){}},urls:[img.src]});}
 else{const url=URL.createObjectURL(a),audio=new Audio(url);audio.preload="none";live.set(button,{audio,urls:[img.src,url]});button.onclick=e=>{e.stopPropagation();if(playing===audio&&!audio.paused){stop();return;}stop();playing=audio;audio.currentTime=0;audio.play().catch(()=>{if(playing===audio)playing=null;});};audio.onended=()=>{if(playing===audio)playing=null;};}
 if(!observer){observer=new MutationObserver(cleanup);observer.observe(document.body,{childList:true,subtree:true});}
 }catch{button.textContent="Sticker no disponible";}})();return button;
}
function tone(kind){const rate=16000,seconds=kind==="pop"?.25:kind==="alert"?.65:.8,n=Math.round(rate*seconds),bytes=new ArrayBuffer(44+n*2),v=new DataView(bytes);const ascii=(p,s)=>[...s].forEach((c,i)=>v.setUint8(p+i,c.charCodeAt(0)));ascii(0,"RIFF");v.setUint32(4,36+n*2,true);ascii(8,"WAVE");ascii(12,"fmt ");v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,rate,true);v.setUint32(28,rate*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);ascii(36,"data");v.setUint32(40,n*2,true);for(let j=0;j<n;j++){const t=j/rate,env=Math.min(1,t*120)*Math.pow(1-t/seconds,2),phase=kind==="pop"?2*Math.PI*(380*t-450*t*t):kind==="alert"?2*Math.PI*740*t:2*Math.PI*(440*t+350*t*t);v.setInt16(44+j*2,Math.round(Math.sin(phase)*env*10000*(kind==="alert"&&Math.floor(t*8)%2?0:1)),true);}return new Blob([bytes],{type:"audio/wav"});}
async function verifyAudio(blob){if(!sounds.test(normalized(blob))||!blob.size||blob.size>MAX_AUDIO)throw Error("Audio no compatible o mayor de 1 MB.");const C=window.AudioContext||window.webkitAudioContext;if(!C)throw Error("Este dispositivo no permite verificar audio.");const c=new C();try{const b=await c.decodeAudioData(await blob.arrayBuffer());if(!Number.isFinite(b.duration)||b.duration<=0||b.duration>10.1)throw Error("El audio debe durar hasta 10 segundos.");}finally{await c.close().catch(()=>{});}return blob;}
function editor(notice){
 const root=document.createElement("section");root.className="klkSoundEditor";
 root.innerHTML='<strong>♪ Añade sonido</strong><div class="actions"><button type="button" data-record>Grabar voz</button><button type="button" data-preview>Escuchar</button><button type="button" data-clear>Quitar</button></div><label>Archivo de audio<input type="file" accept="audio/*"></label><label>Efectos<select><option value="">Selecciona un efecto</option><option value="pop">Pop</option><option value="alert">Alerta</option><option value="rise">Sorpresa</option></select></label><small>Hasta 10 segundos · 1 MB</small>';
 const rec=root.querySelector("[data-record]"),file=root.querySelector("input"),effects=root.querySelector("select");let audio=null,recorder=null,stream=null,timer=null,epoch=0,busy=false,previewUrl=null,previewAudio=null,requesting=false;
 function stopPreview(){if(previewAudio)previewAudio.pause();if(previewUrl)URL.revokeObjectURL(previewUrl);previewAudio=previewUrl=null;}
 function stopCapture(){clearTimeout(timer);if(recorder&&recorder.state!=="inactive")recorder.stop();if(stream)stream.getTracks().forEach(t=>t.stop());stream=null;rec.textContent="Grabar voz";}
 function reset(){epoch++;audio=null;busy=false;stopCapture();stopPreview();file.value="";effects.value="";}
 async function setAudio(blob){const token=++epoch;busy=true;audio=null;stopPreview();try{const checked=await verifyAudio(blob);if(token===epoch){audio=checked;notice("Sonido listo. Puedes escucharlo o enviarlo.");}}catch(e){if(token===epoch)notice(e.message||"Audio no compatible.");}finally{if(token===epoch)busy=false;}}
 file.onchange=()=>{const b=file.files?.[0];if(b){epoch++;stopCapture();effects.value="";void setAudio(b);}};
 effects.onchange=()=>{if(effects.value){epoch++;stopCapture();file.value="";void setAudio(tone(effects.value));}};
 root.querySelector("[data-clear]").onclick=()=>{reset();notice("Sonido eliminado.");};
 root.querySelector("[data-preview]").onclick=()=>{if(!audio)return notice("Añade un sonido primero.");stopPreview();stop();previewUrl=URL.createObjectURL(audio);previewAudio=new Audio(previewUrl);previewAudio.play().catch(()=>notice("No se pudo reproducir."));};
 rec.onclick=async()=>{if(requesting)return;if(recorder?.state==="recording"){stopCapture();return;}reset();const token=epoch;requesting=true;busy=true;try{if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)throw Error("La grabación no está disponible.");const s=await navigator.mediaDevices.getUserMedia({audio:true});if(token!==epoch){s.getTracks().forEach(t=>t.stop());return;}stream=s;const chunks=[];const m=recorder=new MediaRecorder(s);m.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};m.onstop=()=>{if(token===epoch){const b=new Blob(chunks,{type:m.mimeType||"audio/webm"});void setAudio(b);}};m.onerror=()=>{if(token===epoch){reset();notice("No se pudo grabar.");}};m.start();rec.textContent="Detener";timer=setTimeout(stopCapture,9500);notice("Grabando sonido…");}catch(e){if(token===epoch){reset();notice(e.message||"No se pudo abrir el micrófono.");}}finally{requesting=false;}};
 document.addEventListener("visibilitychange",()=>{if(document.hidden){if(busy||requesting)reset();else stopPreview();}});
 return {root,reset,load:async blob=>{reset();await setAudio(blob);},get audio(){return audio;},get busy(){return busy||requesting;}};
}
const css=document.createElement("style");css.textContent=".klkSoundEditor{padding:12px;border-radius:14px;background:#f3edf9;margin:12px 0}.klkSoundEditor label{display:block;margin-top:8px}.klkSoundSticker{display:block;position:relative;width:var(--klk-sticker-size,120px);height:var(--klk-sticker-size,120px);max-width:100%;padding:0!important;background:transparent!important;border:0!important;cursor:pointer}.klkSoundSticker img{width:100%!important;height:100%!important;object-fit:contain!important;margin:0!important;border-radius:0!important}.klkSoundBadge{position:absolute;bottom:3px;right:3px;border-radius:50%;background:#743bb0;color:white;width:26px;height:26px;display:grid;place-items:center;font-weight:bold}.klkFavoriteCard .klkSoundSticker{width:100%;height:100%;pointer-events:none}";document.head.append(css);
window.klkSoundStickers=Object.freeze({MIME,pack,unpack,render,editor});
})();