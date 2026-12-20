/* Selector de música para estados: archivo propio y catálogo libre con créditos. */
(()=>{'use strict';
const MAX_BYTES=20*1024*1024,MAX_CLIP_SECONDS=40;
const CATALOG=[
 {title:'No Worry Me',mood:'alegre',artist:'Ketsa',genre:'Latin hip-hop · instrumental',file:'./assets/status-music/no-worry-me-60s.mp3',source:'https://freemusicarchive.org/music/Ketsa/upbeat-street/no-worry-me/',license:'https://creativecommons.org/licenses/by/4.0/',credit:'No Worry Me — Ketsa'},
 {title:'Latin Life',mood:'alegre',artist:'Ketsa',genre:'Latin hip-hop · instrumental',file:'./assets/status-music/latin-life-60s.mp3',source:'https://freemusicarchive.org/music/Ketsa/upbeat-street/latin-life/',license:'https://creativecommons.org/licenses/by/4.0/',credit:'Latin Life — Ketsa'},
 {title:'Cuban Crunch',mood:'alegre',artist:'Ketsa',genre:'Jazz latino · instrumental',file:'./assets/status-music/cuban-crunch-60s.mp3',source:'https://freemusicarchive.org/music/Ketsa/upbeat-street/cuban-crunch/',license:'https://creativecommons.org/licenses/by/4.0/',credit:'Cuban Crunch — Ketsa'}
 ,
 {title:'Recuerdos',mood:'melancolica',artist:'KLK Familia',genre:'Piano · nostalgia',synth:0},
 {title:'Un nuevo comienzo',mood:'inspiradora',artist:'KLK Familia',genre:'Piano y cuerdas · esperanza',synth:1},
 {title:'Bajo las estrellas',mood:'relajante',artist:'KLK Familia',genre:'Ambiental · serenidad',synth:2},
 {title:'Siempre contigo',mood:'romantica',artist:'KLK Familia',genre:'Guitarra suave · amor',synth:3},
 {title:'Luz de esperanza',mood:'inspiradora',artist:'KLK Familia',genre:'Cinematográfica · inspiración',synth:4},
 {title:'Silencio del alma',mood:'reflexiva',artist:'KLK Familia',genre:'Piano · reflexión',synth:5}
];
const MOODS=[
 {id:'melancolica',label:'Melancólica y nostálgica',icon:'☁',keywords:'triste tristeza recuerdos nostalgia melancolia'},
 {id:'alegre',label:'Alegre y feliz',icon:'☀',keywords:'felicidad alegria fiesta celebración divertida animada'},
 {id:'romantica',label:'Romántica y amor',icon:'♡',keywords:'amor cariño romance pareja'},
 {id:'relajante',label:'Relajante y tranquila',icon:'☾',keywords:'paz calma serenidad descanso'},
 {id:'inspiradora',label:'Inspiradora y motivadora',icon:'✦',keywords:'esperanza motivación ánimo superación'},
 {id:'reflexiva',label:'Reflexiva y profunda',icon:'◇',keywords:'reflexión meditación pensamiento'}
];
// Original instrumental arrangements; render locally to a standard PCM WAV file.
function renderEmotionalTrack(track){
 const configs=[
  {bpm:64,chords:[[57,60,64,67],[53,57,60,64],[60,64,67,71],[55,59,62,67]],melody:[2,3,2,1,0,2,1,-1],tone:'piano',pad:.045},
  {bpm:78,chords:[[60,64,67,72],[55,59,62,67],[57,60,64,69],[53,57,60,65]],melody:[1,2,3,2,1,3,2,-1],tone:'piano',pad:.09},
  {bpm:58,chords:[[62,65,69,72],[58,62,65,69],[65,69,72,76],[60,64,67,72]],melody:[3,-1,2,-1,1,2,-1,3],tone:'bell',pad:.11},
  {bpm:82,chords:[[55,59,62,67],[62,66,69,74],[64,67,71,74],[60,64,67,72]],melody:[2,1,0,2,3,2,1,-1],tone:'guitar',pad:.035},
  {bpm:72,chords:[[57,60,64,69],[53,57,60,65],[60,64,67,72],[55,59,62,67]],melody:[0,2,3,2,1,2,3,3],tone:'bell',pad:.13},
  {bpm:60,chords:[[59,62,66,69],[55,59,62,66],[62,66,69,74],[57,61,64,69]],melody:[2,-1,1,0,2,-1,3,1],tone:'piano',pad:.05}
 ];
 const cfg=configs[track.synth],sr=44100,duration=60,n=sr*duration,beat=60/cfg.bpm,pcm=new Float32Array(n),tau=Math.PI*2;
 function note(midi,at,length,gain,kind){
  const f=440*Math.pow(2,(midi-69)/12),first=Math.max(0,Math.round(at*sr)),count=Math.min(n-first,Math.ceil(length*sr));
  const attack=kind==='pad'?.48:kind==='guitar'?.012:.025;
  for(let j=0;j<count;j++){
   const t=j/sr,release=Math.min(1,Math.max(0,(length-t)/(kind==='pad'?.65:.22))),a=Math.min(1,t/attack)*release;
   let wave;
   if(kind==='pad'){wave=(Math.sin(tau*f*t)+.45*Math.sin(tau*f*1.003*t)+.22*Math.sin(tau*f*2*t))*.6;}
   else if(kind==='guitar'){wave=(Math.sin(tau*f*t)+.42*Math.sin(tau*f*2*t)*Math.exp(-t*3)+.22*Math.sin(tau*f*3*t)*Math.exp(-t*5))*Math.exp(-t*1.8);}
   else if(kind==='bell'){wave=(Math.sin(tau*f*t)+.18*Math.sin(tau*f*2*t)*Math.exp(-t*3)+.08*Math.sin(tau*f*3.01*t)*Math.exp(-t*6))*Math.exp(-t*.85);}
   else{wave=(Math.sin(tau*f*t)+.38*Math.sin(tau*f*2*t)*Math.exp(-t*2.8)+.16*Math.sin(tau*f*3*t)*Math.exp(-t*5))*Math.exp(-t*1.15);}
   pcm[first+j]+=wave*a*gain;
  }
 }
 const arp=[0,2,1,3,0,2,1,2];
 for(let bar=0;bar*beat*4<duration;bar++){
  const at=bar*beat*4,ch=cfg.chords[bar%cfg.chords.length];
  note(ch[0]-12,at,beat*3.8,.12,'piano');
  ch.forEach(m=>note(m,at,beat*4.1,cfg.pad,'pad'));
  for(let k=0;k<8;k++){
   note(ch[arp[k]],at+k*beat/2,beat*1.6,.10+(k%4===0?.025:0),cfg.tone);
   const m=cfg.melody[(k+Math.floor(bar/4)*2)%8];
   if(m>=0&&(k%2===0||bar%4===3))note(ch[m]+12,at+k*beat/2,beat*1.7,.115,cfg.tone);
  }
 }
 let peak=0;const d1=Math.round(sr*.17),d2=Math.round(sr*.31);
 for(let i=n-1;i>=0;i--){const wet=pcm[i]+(i>=d1?pcm[i-d1]*.16:0)+(i>=d2?pcm[i-d2]*.09:0);pcm[i]=wet*Math.min(1,i/(sr*.5),(n-i)/(sr*2));peak=Math.max(peak,Math.abs(pcm[i]));}
 const buffer=new ArrayBuffer(44+n*2),v=new DataView(buffer);const str=(o,s)=>{for(let i=0;i<s.length;i++)v.setUint8(o+i,s.charCodeAt(i))};
 str(0,'RIFF');v.setUint32(4,36+n*2,true);str(8,'WAVE');str(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,sr,true);v.setUint32(28,sr*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);str(36,'data');v.setUint32(40,n*2,true);
 const scale=peak>0?26000/peak:0;for(let i=0;i<n;i++)v.setInt16(44+i*2,Math.round(pcm[i]*scale),true);
 return new File([buffer],track.title+'.wav',{type:'audio/wav'});
}
let url='',audio=null,selected=null,selectedMeta=null,reviewVideo=null,reviewMusicEnabled=true;
function mount(){
 const camera=document.getElementById('klkStatusCamera');if(!camera||camera.querySelector('[data-status-music]'))return;
 const host=document.createElement('div');host.dataset.statusMusic='';
 host.innerHTML='<button type="button" data-music-open aria-label="Añadir música" aria-expanded="false">♫ Música</button><div data-music-source hidden><button type="button" data-local-music>Desde mi teléfono</button><button type="button" data-catalog-open>Buscar música</button></div><input type="file" accept="audio/*,.mp3,.m4a,.wav,.ogg" hidden aria-label="Seleccionar audio"><section data-music-catalog hidden><strong>Buscar música</strong><small>Catálogo autorizado · artistas, canciones y géneros</small><input type="search" data-catalog-search aria-label="Buscar artista o canción" placeholder="Artista, canción o emoción" autocomplete="off" spellcheck="false"><div data-mood-filters role="group" aria-label="Emociones musicales"></div><button type="button" data-online-search>Buscar en Internet</button><section data-online-results hidden><strong>Resultados de Openverse</strong><small>Hecho con Openverse · sin certificación ni respaldo de Openverse. Verifica la licencia en la fuente original.</small><small data-online-message role="status"></small><div data-online-list></div></section><small data-catalog-count role="status" aria-live="polite"></small><div data-catalog-list></div><small data-catalog-empty hidden>Sin coincidencias en la biblioteca local.</small><button type="button" data-catalog-back>← Volver</button></section><section data-music-editor hidden><div data-music-durations role="group" aria-label="Duración de la música"></div><div data-music-times><label>Inicio (s)<input type="number" inputmode="decimal" min="0" step="0.1" data-music-start-seconds></label><label>Fin (s)<input type="number" inputmode="decimal" min="0" step="0.1" data-music-end-seconds></label></div><div data-music-row><button type="button" data-music-play aria-label="Reproducir fragmento">▶</button><strong data-music-name></strong><span data-music-range></span><button type="button" data-music-expand aria-label="Ajustar fragmento" aria-expanded="false">⌄</button><button type="button" data-music-change aria-label="Cambiar canción">♫</button><button type="button" data-music-remove aria-label="Quitar música">×</button></div><div data-music-details hidden><label>Inicio <input type="range" data-music-start min="0" max="0" step="0.1" value="0"></label></div></section>';
 const css=document.createElement('style');
 css.textContent='#klkStatusCamera [data-status-music]{position:absolute;top:calc(env(safe-area-inset-top,0px) + 72px);left:14px;right:14px;z-index:12;color:#fff;font:14px system-ui;pointer-events:none}#klkStatusCamera [data-status-music]>*{pointer-events:auto}#klkStatusCamera [data-status-music]>[data-music-open]{display:inline-flex;align-items:center;margin:0;border:1px solid #ffffff35;border-radius:22px;background:#15151bd9;color:#fff;padding:9px 15px;font-size:14px;font-weight:650;box-shadow:0 3px 12px #0004;max-width:min(82vw,340px);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#klkStatusCamera [data-music-source],#klkStatusCamera [data-music-catalog],#klkStatusCamera [data-music-editor]{background:#16131def;border:1px solid #ffffff25;border-radius:16px;padding:10px;margin:8px 0 0;max-width:min(420px,92vw);box-shadow:0 3px 12px #0005}#klkStatusCamera [data-music-source][hidden],#klkStatusCamera [data-music-catalog][hidden],#klkStatusCamera [data-music-editor][hidden],#klkStatusCamera [data-music-details][hidden]{display:none}#klkStatusCamera [data-music-source]{display:flex;gap:8px}#klkStatusCamera [data-music-source] button,#klkStatusCamera [data-catalog-back]{border:0;border-radius:12px;background:#38343f;color:#fff;padding:9px 11px;font-size:13px}#klkStatusCamera [data-music-catalog]>strong,#klkStatusCamera [data-music-catalog]>small{display:block;margin:2px 0 6px}#klkStatusCamera [data-music-catalog]>small{font-size:11px;color:#ddd}#klkStatusCamera [data-catalog-list]{display:grid;gap:6px;margin:9px 0;max-height:min(48dvh,440px);overflow-y:auto;overscroll-behavior:contain}#klkStatusCamera [data-catalog-track]{display:flex;align-items:center;gap:7px;padding:8px;border-radius:12px;background:#ffffff12}#klkStatusCamera [data-catalog-track] div{min-width:0;flex:1}#klkStatusCamera [data-catalog-track] strong,#klkStatusCamera [data-catalog-track] small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#klkStatusCamera [data-catalog-track] small{font-size:11px;color:#ddd}#klkStatusCamera [data-catalog-track] button{border:0;border-radius:12px;background:#7b30ad;color:#fff;padding:8px 10px;font-size:12px}#klkStatusCamera [data-music-row]{display:flex;align-items:center;gap:8px;min-height:38px}#klkStatusCamera [data-music-row] strong{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px}#klkStatusCamera [data-music-row] span{font-size:12px;white-space:nowrap}#klkStatusCamera [data-music-row] button{flex-shrink:0;border:0;border-radius:50%;background:#39343ecc;color:#fff;width:32px;height:32px;padding:0;font-size:19px}#klkStatusCamera [data-music-details]{padding:6px 10px 4px;display:grid;gap:8px}#klkStatusCamera [data-music-details] label{display:grid;gap:5px}#klkStatusCamera [data-music-details] input{width:100%;accent-color:#8a35c4}#klkStatusCamera [data-music-details] small{color:#ddd;font-size:11px}#klkStatusCamera .klkCameraEffects,#klkStatusCamera .klkSmartTools,#klkStatusCamera .klkEffectCarousel{display:none!important}#klkStatusCamera .klkCameraMessage{top:auto!important;bottom:calc(env(safe-area-inset-bottom,0px) + 128px)!important;width:auto!important;left:14px!important;right:14px!important;transform:none!important;padding:0!important;background:transparent!important;text-align:left!important;opacity:.82;font-size:12px!important}#klkStatusCamera .klkCameraBar{justify-content:flex-start!important;gap:10px!important;padding:10px 14px!important}#klkStatusCamera .klkCameraBar:first-child strong{font-size:15px!important;flex:1}#klkStatusCamera .klkCameraBar button:not(.klkShutter){min-width:44px!important;min-height:44px!important;padding:8px 12px!important;font-size:13px!important;border-radius:50%!important}#klkStatusCamera .klkCameraPreview{background:#000!important}#klkStatusCamera .klkCameraBar.klkShutterBar{position:absolute!important;top:auto!important;left:0!important;right:0!important;bottom:calc(env(safe-area-inset-bottom,0px) + 10px)!important;width:100%!important;height:112px!important;box-sizing:border-box!important;justify-content:center!important;align-items:center!important;padding:0!important;background:linear-gradient(180deg,transparent,rgba(0,0,0,.32))!important;z-index:8!important}#klkStatusCamera .klkShutter{display:grid!important;place-items:center!important;width:82px!important;height:82px!important;min-width:82px!important;padding:5px!important;border:4px solid rgba(255,255,255,.96)!important;border-radius:50%!important;background:linear-gradient(145deg,#a546dd,#5a1e8a)!important;box-shadow:0 0 0 4px rgba(127,51,173,.34),0 12px 28px rgba(0,0,0,.42)!important;transform:translateY(-4px);transition:transform .16s ease,box-shadow .16s ease}#klkStatusCamera .klkShutter:active{transform:translateY(-2px) scale(.96)}#klkStatusCamera .klkShutterLogo{display:grid!important;place-items:center!important;width:100%!important;height:100%!important;box-sizing:border-box!important;padding:0!important;border-radius:50%!important;background:rgba(255,255,255,.96)!important;color:#481966!important;font-size:13px!important;font-weight:900!important;letter-spacing:.04em!important;text-shadow:none!important}#klkStatusCamera .klkShutter.recording{border-color:#ff6374!important;background:#e63250!important;box-shadow:0 0 0 5px rgba(230,50,80,.35),0 12px 28px rgba(0,0,0,.42)!important}#klkStatusCamera .klkCameraMessage{left:12px!important;right:12px!important;bottom:calc(env(safe-area-inset-bottom,0px) + 112px)!important;text-align:center!important;font-size:13px!important;line-height:1.4!important;text-shadow:0 1px 8px #000!important}#statusViewerContent [data-status-track]{display:block;align-self:center;max-width:min(88vw,360px);margin:12px auto 4px;padding:10px 15px;border:1px solid #ffffff45;border-radius:24px;background:#17171dcc;color:#fff;font:600 14px system-ui;box-shadow:0 3px 14px #0004}#statusViewerContent [data-status-music-credit]{display:block;align-self:center;max-width:min(88vw,360px);margin:0 auto 10px;color:#fff;font:11px/1.45 system-ui;text-align:center;overflow-wrap:anywhere}#statusViewerContent [data-status-music-credit] a{color:#e8d2ff;text-decoration:underline}';
 css.textContent += '#klkStatusCamera [data-catalog-search]{box-sizing:border-box;width:100%;margin:7px 0 3px;padding:10px 12px;border:1px solid #ffffff45;border-radius:14px;background:#ffffff12;color:#fff;font:16px system-ui;outline:none}#klkStatusCamera [data-catalog-search]:focus{border-color:#c29bf0}#klkStatusCamera [data-catalog-search]::placeholder{color:#ddd}#klkStatusCamera [data-catalog-track][hidden],#klkStatusCamera [data-catalog-empty][hidden]{display:none!important}#klkStatusCamera [data-catalog-count]{min-height:1em}#klkStatusCamera [data-catalog-track] button[data-track-preview]{background:#38343f;flex-shrink:0;min-width:38px}';
 css.textContent += '#klkStatusCamera [data-mood-filters]{display:flex;gap:6px;overflow-x:auto;overscroll-behavior-inline:contain;padding:5px 0 8px;scrollbar-width:thin}#klkStatusCamera [data-mood-filters] button{width:auto;flex:0 0 auto;white-space:nowrap;margin:0;border:1px solid #ffffff35;background:#ffffff10;color:#fff;font:600 12px system-ui;padding:8px 12px;border-radius:18px}#klkStatusCamera [data-mood-filters] button[aria-pressed=true]{background:#7136a7;border-color:#c29bf0}#klkStatusCamera [data-mood-section]{display:grid;gap:6px;min-width:0}#klkStatusCamera [data-mood-section][hidden]{display:none!important}#klkStatusCamera [data-mood-heading]{margin:10px 0 2px;font:650 14px system-ui;color:#e6cfff}#klkStatusCamera [data-catalog-list]{max-height:min(38dvh,360px)}';
 css.textContent += '#klkStatusCamera [data-online-search]{width:100%;background:#7136a7;color:#fff;border:0;border-radius:12px;padding:10px;margin:6px 0}#klkStatusCamera [data-online-results][hidden]{display:none!important}#klkStatusCamera [data-online-results]>small{display:block;font-size:11px;color:#ddd;margin:5px 0}#klkStatusCamera [data-online-list]{display:grid;gap:7px;max-height:30dvh;overflow:auto;overscroll-behavior:contain}#klkStatusCamera [data-online-list] a{color:#ead6ff;font-size:12px}#klkStatusCamera [data-online-list] [data-catalog-track]{flex-wrap:wrap}#klkStatusCamera [data-online-list] [data-catalog-track]>div{flex-basis:100%}';
 css.textContent += '#klkStatusCamera [data-music-catalog]{box-sizing:border-box;max-height:min(65dvh,calc(100dvh - 175px - env(safe-area-inset-top,0px) - env(safe-area-inset-bottom,0px)));overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin}#klkStatusCamera [data-catalog-list],#klkStatusCamera [data-online-list]{max-height:none;overflow:visible}#klkStatusCamera [data-online-results]{margin:8px 0 16px}';
 camera.append(css,host);
 css.textContent += `
#klkStatusCamera [data-music-durations]{display:flex;flex-wrap:wrap;gap:5px;margin-bottom:6px}
#klkStatusCamera [data-music-durations] button{flex:1 0 42px;min-height:44px;margin:0;padding:4px;border:1px solid #ffffff35;border-radius:12px;background:#38343f;color:#fff;font:600 13px system-ui;white-space:nowrap}
#klkStatusCamera [data-music-durations] button[aria-pressed="true"]{border-color:#d7baff;background:#6e42b5}
#klkStatusCamera [data-music-durations] button:disabled{opacity:.42}
#klkStatusCamera [data-music-times]{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:6px 0}
#klkStatusCamera [data-music-times] label{display:grid;gap:4px;font-size:12px}
#klkStatusCamera [data-music-times] input{box-sizing:border-box;width:100%;min-height:44px;margin:0;padding:6px 10px;border:1px solid #ffffff45;border-radius:10px;background:#30263e;color:#fff;font:16px system-ui}
`;
 const input=host.querySelector('input[type=file]'),editor=host.querySelector('[data-music-editor]'),sourceMenu=host.querySelector('[data-music-source]'),catalog=host.querySelector('[data-music-catalog]'),catalogList=host.querySelector('[data-catalog-list]'),start=host.querySelector('[data-music-start]'),range=host.querySelector('[data-music-range]'),details=host.querySelector('[data-music-details]'),expand=host.querySelector('[data-music-expand]'),play=host.querySelector('[data-music-play]'),open=host.querySelector('[data-music-open]');
 const search=host.querySelector('[data-catalog-search]'),count=host.querySelector('[data-catalog-count]'),empty=host.querySelector('[data-catalog-empty]'),rows=[],sections=new Map(),filters=host.querySelector('[data-mood-filters]');
 let activeMood='all';
 const onlinePanel=host.querySelector('[data-online-results]'),onlineList=host.querySelector('[data-online-list]'),onlineMessage=host.querySelector('[data-online-message]'),onlineButton=host.querySelector('[data-online-search]');
 let onlineAbort=null,onlineToken=0,onlinePlayer=null,onlineTimer=null;
 const onlineCache=new Map();
 const resetOnline=()=>{clearTimeout(onlineTimer);onlineTimer=null;onlineToken++;if(onlineAbort)onlineAbort.abort();onlineAbort=null;if(onlinePlayer){onlinePlayer.pause();onlinePlayer.removeAttribute('src');onlinePlayer.load();onlinePlayer=null;}onlineList.replaceChildren();onlinePanel.hidden=true;onlineButton.disabled=false;};
 const httpsUrl=value=>{try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password?u:null;}catch(_){return null;}};
 function normalizeOnline(item){
  const source=httpsUrl(item.foreign_landing_url),file=httpsUrl(item.url),license=httpsUrl(item.license_url);
  if(!source||!file||!license||item.category!=='music'||item.mature===true||item.unstable__sensitivity===true||!item.title||!item.creator)return null;
  const licensePath=license.hostname==='creativecommons.org'?license.pathname:'';
  const cc0=item.license==='cc0'&&/^\/publicdomain\/zero\/1\.0\/?$/.test(licensePath);
  const by=item.license==='by'&&/^\/licenses\/by\/(1\.0|2\.0|2\.5|3\.0|4\.0)\/?$/.test(licensePath);
  const by4=by&&/^\/licenses\/by\/4\.0\/?$/.test(licensePath);
  if(!cc0&&!by)return null;
  const mime=({mp3:'audio/mpeg',ogg:'audio/ogg',oga:'audio/ogg',wav:'audio/wav',m4a:'audio/mp4',flac:'audio/flac',opus:'audio/ogg'})[String(item.filetype||file.pathname.split('.').pop()||'').toLowerCase()];
  const downloadable=Boolean(mime)&&!(Number(item.filesize)>MAX_BYTES);
  const credit=String(item.title)+' — '+String(item.creator);
  const creditFits=credit.length<=200&&source.href.length<=500;
  return {title:String(item.title),artist:String(item.creator),source:source.href,file:file.href,license:cc0?'https://creativecommons.org/publicdomain/zero/1.0/':by4?'https://creativecommons.org/licenses/by/4.0/':license.href,mime,credit,canUse:downloadable&&creditFits&&(cc0||(by4&&source.hostname==='freemusicarchive.org'))};
 }
 async function fetchOnlineFile(track,signal){
  const response=await fetch(track.file,{signal,credentials:'omit',referrerPolicy:'no-referrer'});
  if(!response.ok||!response.body||Number(response.headers.get('content-length'))>MAX_BYTES)throw Error('Audio no disponible');
  const type=(response.headers.get('content-type')||'').split(';')[0].toLowerCase();
  if(type&&!type.startsWith('audio/')&&type!=='application/octet-stream'&&type!=='application/ogg')throw Error('Formato no compatible');
  const reader=response.body.getReader(),chunks=[];let size=0;
  try{while(true){const part=await reader.read();if(part.done)break;size+=part.value.byteLength;if(size>MAX_BYTES)throw Error('Audio demasiado grande');chunks.push(part.value);}}finally{await reader.cancel().catch(()=>{});}
  if(!size)throw Error('Audio vacío');
  return new File(chunks,track.title,{type:track.mime});
 }
 onlineButton.onclick=async()=>{
  const q=search.value.trim().slice(0,200);resetOnline();onlinePanel.hidden=false;
  if(q.length<3){onlineMessage.textContent='Escribe un nombre o género más completo (mínimo 3 letras). Ejemplo: piano, jazz o salsa.';return;}
  const token=onlineToken,controller=new AbortController();onlineAbort=controller;onlineButton.disabled=true;onlineMessage.textContent='Buscando música…';
  const timeout=setTimeout(()=>controller.abort(),12000);
  try{
   const key=q.toLowerCase();let tracks=onlineCache.get(key);
   if(!tracks){const endpoint=new URL('https://api.openverse.org/v1/audio/');endpoint.search=new URLSearchParams({q,category:'music',license:'by,cc0',page_size:'20'}).toString();const response=await fetch(endpoint,{signal:controller.signal,credentials:'omit',referrerPolicy:'no-referrer'});if(!response.ok)throw Error(response.status===429?'Límite temporal de búsquedas.':'Servicio no disponible.');const data=await response.json();tracks=(Array.isArray(data.results)?data.results:[]).map(normalizeOnline).filter(Boolean);if(onlineCache.size>=20)onlineCache.delete(onlineCache.keys().next().value);onlineCache.set(key,tracks);}
   if(token!==onlineToken)return;
   onlineMessage.textContent=tracks.length?tracks.length+' resultados con licencia declarada compatible. Revisa la fuente.':'No encontramos pistas abiertas para esta búsqueda. Prueba con el nombre completo o con un género como piano, jazz o salsa.';
   for(const track of tracks){
    const row=document.createElement('div'),info=document.createElement('div'),title=document.createElement('strong'),artist=document.createElement('small'),source=document.createElement('a'),license=document.createElement('a'),preview=document.createElement('button'),use=document.createElement('button');
    row.dataset.catalogTrack='';title.textContent=track.title;artist.textContent=track.artist;source.href=track.source;source.target='_blank';source.rel='noopener noreferrer';source.textContent='Ver fuente original';license.href=track.license;license.target='_blank';license.rel='noopener noreferrer';license.textContent=' · Licencia';info.append(title,artist,source,license);row.append(info);
    preview.type='button';preview.textContent='Escuchar';preview.onclick=()=>{stopCatalogPreview();if(audio)audio.pause();if(onlinePlayer){onlinePlayer.pause();onlinePlayer.removeAttribute('src');onlinePlayer.load();onlinePlayer=null;}const player=new Audio();player.preload='none';player.src=track.file;onlinePlayer=player;player.volume=1;player.ontimeupdate=()=>{if(player.currentTime>=15)player.pause();};player.play().catch(()=>{if(onlinePlayer===player)onlineMessage.textContent='La fuente no permite reproducir este audio aquí. Abre la fuente original.';});};row.append(preview);
    use.type='button';use.textContent=track.canUse?'Usar':'Solo consulta';use.disabled=!track.canUse;if(!track.canUse){const note=document.createElement('small');note.textContent='Solo consulta: licencia, créditos o formato no admitidos para publicar.';row.append(note);}
    use.onclick=async()=>{if(!track.canUse||!confirm('Verifica en la fuente original que la licencia y los derechos permiten usar esta pista en un estado. ¿Lo has comprobado?'))return;stopCatalogPreview();if(onlinePlayer)onlinePlayer.pause();const chosen=++selectionToken;use.disabled=true;use.textContent='Cargando…';const download=new AbortController(),limit=setTimeout(()=>download.abort(),20000);try{const file=await fetchOnlineFile(track,download.signal);if(token!==onlineToken||chosen!==selectionToken||catalog.hidden)return;setFile(file,{credit:track.credit,source:track.source,license:track.license,changes:'Fragmento musical seleccionado para estado'});}catch(_){if(token===onlineToken)onlineMessage.textContent='No se pudo descargar este audio desde su fuente. Prueba otra pista.';}finally{clearTimeout(limit);use.disabled=false;use.textContent='Usar';}};row.append(use);onlineList.append(row);
   }
  }catch(error){if(token===onlineToken)onlineMessage.textContent=error.name==='AbortError'?'La búsqueda tardó demasiado. Intenta otra vez.':String(error.message||'No hay conexión.');}finally{clearTimeout(timeout);if(token===onlineToken){onlineAbort=null;onlineButton.disabled=false;}}
 };
 const normalize=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
 let previewAudio=null,previewUrl='',previewButton=null,previewToken=0,selectionToken=0;
 const stopCatalogPreview=()=>{previewToken++;if(previewAudio){previewAudio.pause();previewAudio.removeAttribute('src');previewAudio.load();previewAudio=null;}if(previewUrl){URL.revokeObjectURL(previewUrl);previewUrl='';}if(previewButton){previewButton.textContent='▶';previewButton.setAttribute('aria-pressed','false');previewButton=null;}};
 const filterCatalog=()=>{resetOnline();stopCatalogPreview();selectionToken++;const terms=normalize(search.value).split(/\s+/).filter(Boolean);let visible=0;const visibleMoods=new Set();for(const {row,keywords,mood} of rows){row.hidden=(activeMood!=='all'&&mood!==activeMood)||!terms.every(term=>keywords.includes(term));if(!row.hidden){visible++;visibleMoods.add(mood);}}for(const [id,section] of sections)section.hidden=!visibleMoods.has(id);for(const button of filters.querySelectorAll('button'))button.setAttribute('aria-pressed',String(button.dataset.mood===activeMood));count.textContent=visible+' '+(visible===1?'pista local':'pistas locales');empty.hidden=visible!==0;catalogList.scrollTop=0;};
 const showCatalog=()=>{sourceMenu.hidden=true;catalog.hidden=false;search.value='';activeMood='all';filterCatalog();};
 const hideCatalog=()=>{resetOnline();selectionToken++;stopCatalogPreview();catalog.hidden=true;};
 async function loadTrack(track){if(Number.isInteger(track.synth)){await new Promise(resolve=>setTimeout(resolve,20));return renderEmotionalTrack(track);}const response=await fetch(track.file);if(!response.ok)throw new Error('No se pudo descargar la pista');const blob=await response.blob();if(blob.size>MAX_BYTES)throw new Error('Audio demasiado grande');return new File([blob],track.title+'.mp3',{type:'audio/mpeg'});}
 const durationPresets=[5,10,15,30,MAX_CLIP_SECONDS];
 let clipSeconds=MAX_CLIP_SECONDS;
 const durationGroup=host.querySelector('[data-music-durations]');
 const startSeconds=host.querySelector('[data-music-start-seconds]');
 const endSeconds=host.querySelector('[data-music-end-seconds]');
 const durationButtons=durationPresets.map(seconds=>{
  const button=document.createElement('button');
  button.type='button';
  button.textContent=seconds+' s';
  button.onclick=()=>{
   clipSeconds=seconds;
   sync();
   seekToSelection();
  };
  durationGroup.appendChild(button);
  return button;
 });
 const clipDuration=()=>Number.isFinite(audio?.duration)
  ? Math.min(clipSeconds,Math.max(0,audio.duration-Number(start.value)))
  : 0;
 const clipEnd=()=>Number(start.value)+clipDuration();
 const fmt=n=>Number.isFinite(n)?Math.floor(n/60)+':'+String(Math.floor(n%60)).padStart(2,'0'):'0:00';
 const syncReview=(force=false)=>{if(!audio||!reviewVideo||!Number.isFinite(audio.duration))return;const offset=Number(start.value)||0,end=clipEnd(),target=offset+reviewVideo.currentTime;audio.volume=.35;if(!reviewMusicEnabled||reviewVideo.paused||reviewVideo.seeking||reviewVideo.ended||target>=end){audio.pause();return;}if(force||Math.abs(audio.currentTime-target)>.45)audio.currentTime=Math.min(target,end);if(audio.paused)audio.play().catch(()=>{});};
 const sync=()=>{
  if(!Number.isFinite(audio?.duration))return;
  const maxStart=Math.floor((Math.max(0,audio.duration-clipSeconds)+1e-8)*10)/10;
  if(Number(start.value)>maxStart)start.value=String(maxStart);
  start.max=String(maxStart);
  startSeconds.value=String(Number(start.value));
  endSeconds.value=String(Number(clipEnd().toFixed(1)));
  range.textContent=fmt(Number(start.value))+' – '+fmt(clipEnd());
  durationButtons.forEach((button,index)=>{
   const seconds=durationPresets[index];
   button.disabled=seconds>audio.duration;
   button.setAttribute('aria-pressed',String(Math.abs(seconds-clipSeconds)<1e-8));
  });
 };
 const seekToSelection=()=>{
  if(reviewVideo)syncReview(true);
  else if(audio&&!audio.paused)audio.currentTime=Number(start.value);
 };
 function setManualTime(event){
  if(!Number.isFinite(audio?.duration)||audio.duration<=0)return;
  const field=event.currentTarget;
  const value=field.valueAsNumber;
  if(!Number.isFinite(value)){
   sync();
   return;
  }
  const previousStart=Number(start.value);
  const previousEnd=clipEnd();
  const minimum=Math.min(.1,audio.duration);
  const seconds=Math.round(value*10)/10;
  if(field===startSeconds){
   const latestStart=Math.max(0,Math.floor((previousEnd-minimum+1e-8)*10)/10);
   const earliestStart=Math.max(0,Math.ceil((previousEnd-MAX_CLIP_SECONDS-1e-8)*10)/10);
   const nextStart=Math.min(latestStart,Math.max(earliestStart,seconds));
   clipSeconds=previousEnd-nextStart;
   start.max=String(latestStart);
   start.value=String(nextStart);
  }else{
   const lastSecond=Math.min(audio.duration,previousStart+MAX_CLIP_SECONDS);
   const nextEnd=Math.min(lastSecond,Math.max(previousStart+minimum,seconds));
   clipSeconds=nextEnd-previousStart;
  }
  sync();
  seekToSelection();
 }
 for(const field of [startSeconds,endSeconds]){
  field.addEventListener('change',setManualTime);
  field.addEventListener('keydown',event=>{
   if(event.key!=='Enter')return;
   event.preventDefault();
   field.blur();
  });
 }
 const stop=()=>{hideCatalog();details.hidden=true;expand.setAttribute('aria-expanded','false');expand.textContent='⌄';play.textContent='▶';if(audio){audio.pause();audio.removeAttribute('src');audio.load();audio=null}if(url){URL.revokeObjectURL(url);url=''}selected=null;selectedMeta=null;editor.hidden=true;sourceMenu.hidden=true;catalog.hidden=true;open.hidden=false;open.textContent='♫ Música';open.setAttribute('aria-expanded','false')};
 function setFile(file,meta=null){if(!file)return;stop();if(!file.type.startsWith('audio/')||file.size>MAX_BYTES){alert('Selecciona un audio compatible de hasta 20 MB.');return}selected=file;selectedMeta=meta;url=URL.createObjectURL(file);audio=new Audio();audio.preload='metadata';audio.onloadedmetadata=()=>{if(!Number.isFinite(audio.duration)||audio.duration<=0){stop();alert('No se pudo leer la duración.');return}clipSeconds=durationPresets.filter(seconds=>seconds<=audio.duration).at(-1)??audio.duration;start.value='0';const displayName=meta?.credit||file.name;host.querySelector('[data-music-name]').textContent=displayName;editor.hidden=false;details.hidden=true;expand.setAttribute('aria-expanded','false');expand.textContent='⌄';open.hidden=false;open.textContent='♫ '+displayName;open.setAttribute('aria-label','Música seleccionada: '+displayName+' · abrir ajustes');open.setAttribute('aria-expanded','true');sync();if(reviewVideo){reviewMusicEnabled=true;syncReview(true);}};audio.onplay=()=>{play.textContent='Ⅱ';play.setAttribute('aria-label','Pausar fragmento')};audio.onpause=()=>{play.textContent='▶';play.setAttribute('aria-label','Reproducir fragmento')};audio.ontimeupdate=()=>{if(audio&&audio.currentTime>=clipEnd())audio.pause()};audio.onerror=()=>{stop();alert('No se pudo abrir el audio.')};audio.src=url;}
 for(const mood of [{id:'all',label:'Todas',icon:'♫'},...MOODS]){
  const button=document.createElement('button');button.type='button';button.dataset.mood=mood.id;button.textContent=mood.icon+' '+mood.label;button.setAttribute('aria-pressed',String(mood.id===activeMood));button.onclick=()=>{activeMood=mood.id;filterCatalog();};filters.appendChild(button);
  if(mood.id==='all')continue;
  const section=document.createElement('section'),heading=document.createElement('h3');section.dataset.moodSection=mood.id;heading.dataset.moodHeading='';heading.textContent=mood.icon+' '+mood.label;section.appendChild(heading);catalogList.appendChild(section);sections.set(mood.id,section);
 }
 CATALOG.forEach(track=>{
  const row=document.createElement('div');row.dataset.catalogTrack='';
  const info=document.createElement('div'),title=document.createElement('strong'),subtitle=document.createElement('small'),preview=document.createElement('button'),use=document.createElement('button');
  title.textContent=track.title;subtitle.textContent=track.artist+' · '+track.genre;
  preview.type='button';preview.dataset.trackPreview='';preview.textContent='▶';preview.setAttribute('aria-label','Escuchar '+track.title+' de '+track.artist);preview.setAttribute('aria-pressed','false');
  let pending=null;const getFile=()=>pending||(pending=loadTrack(track).catch(error=>{pending=null;throw error;}));
  preview.onclick=async()=>{if(onlinePlayer)onlinePlayer.pause();if(previewButton===preview){stopCatalogPreview();return;}stopCatalogPreview();if(audio)audio.pause();const token=previewToken;previewButton=preview;preview.textContent='…';preview.setAttribute('aria-pressed','true');try{const file=await getFile();if(token!==previewToken||catalog.hidden||!camera.isConnected)return;previewUrl=URL.createObjectURL(file);const player=new Audio(previewUrl);previewAudio=player;player.volume=1;player.ontimeupdate=()=>{if(player===previewAudio&&player.currentTime>=15)stopCatalogPreview();};player.onended=()=>{if(player===previewAudio)stopCatalogPreview();};player.onerror=()=>{if(player===previewAudio)stopCatalogPreview();};await player.play();if(token===previewToken)preview.textContent='Ⅱ';}catch(error){if(token===previewToken){stopCatalogPreview();alert('No se pudo reproducir la vista previa.');}}};
  use.type='button';use.textContent='Usar';use.setAttribute('aria-label','Usar '+track.title+' de '+track.artist);
  use.onclick=async()=>{stopCatalogPreview();const token=++selectionToken;use.disabled=true;use.textContent='Cargando…';try{const file=await getFile();if(token!==selectionToken||catalog.hidden||!camera.isConnected)return;setFile(file,Number.isInteger(track.synth)?{credit:track.title+' — '+track.artist,changes:'Instrumental original · fragmento de hasta 40 s'}:{credit:track.credit,source:track.source,license:track.license,changes:'Fragmento de 60 s preparado para recortar hasta 40 s'});}catch(error){if(token===selectionToken)alert('No se pudo cargar esta canción. Inténtalo otra vez.');}finally{use.disabled=false;use.textContent='Usar';}};
  info.append(title,subtitle);row.append(info,preview,use);const mood=MOODS.find(m=>m.id===track.mood);sections.get(track.mood).appendChild(row);rows.push({row,mood:track.mood,keywords:normalize([track.title,track.artist,track.genre,mood.label,mood.keywords].join(' '))});
 });search.addEventListener('input',()=>{filterCatalog();if(activeMood==='all'&&search.value.trim().length>=3){onlineTimer=setTimeout(()=>{if(!catalog.hidden)onlineButton.onclick();},850);}});search.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();onlineButton.onclick();search.blur();}});filterCatalog();
 host.querySelector('[data-music-open]').onclick=()=>{if(selected){hideCatalog();sourceMenu.hidden=true;editor.hidden=!editor.hidden;open.setAttribute('aria-expanded',String(!editor.hidden));if(editor.hidden&&audio)audio.pause();return}sourceMenu.hidden=!sourceMenu.hidden;hideCatalog();open.setAttribute('aria-expanded',String(!sourceMenu.hidden))};
 host.querySelector('[data-local-music]').onclick=()=>{sourceMenu.hidden=true;input.click()};host.querySelector('[data-catalog-open]').onclick=showCatalog;host.querySelector('[data-catalog-back]').onclick=()=>{hideCatalog();sourceMenu.hidden=false};
 host.querySelector('[data-music-change]').onclick=()=>{editor.hidden=true;sourceMenu.hidden=false;open.setAttribute('aria-expanded','true')};host.querySelector('[data-music-remove]').onclick=()=>{stop();input.value=''};host.querySelector('[data-music-play]').onclick=()=>{if(!audio)return;if(camera.querySelector('.klkShutter.recording'))return;if(reviewVideo){reviewMusicEnabled=!reviewMusicEnabled;if(reviewMusicEnabled){if(reviewVideo.paused)reviewVideo.play().catch(()=>{});syncReview(true);}else audio.pause();return;}audio.volume=1;if(!audio.paused){audio.pause();return}audio.currentTime=Number(start.value);audio.play().catch(()=>{})};
 expand.onclick=()=>{details.hidden=!details.hidden;expand.setAttribute('aria-expanded',String(!details.hidden));expand.textContent=details.hidden?'⌄':'⌃'};start.oninput=()=>{sync();seekToSelection()};input.onchange=()=>{const file=input.files&&input.files[0];if(file)setFile(file);input.value=''};
 const observer=new MutationObserver(()=>{if(!camera.isConnected){stop();observer.disconnect()}else if(!camera.classList.contains('open')){hideCatalog();if(audio&&!audio.paused)audio.pause()}});observer.observe(camera,{attributes:true,attributeFilter:['class']});observer.observe(document.body,{childList:true});
 window.klkStatusPauseMusicPreview=()=>{if(onlinePlayer)onlinePlayer.pause();stopCatalogPreview();if(audio)audio.pause();};
 window.klkStatusStartRecordingMusic=()=>{hideCatalog();if(!audio||!selected)return;audio.pause();audio.volume=.35;try{audio.currentTime=Number(start.value)||0;}catch(_){}audio.play().catch(()=>{});};
 window.klkStatusBindMusicPreview=video=>{reviewVideo=video;reviewMusicEnabled=true;const onPlay=()=>syncReview(true),onPause=()=>{if(audio)audio.pause()},onTime=()=>syncReview(false);video.addEventListener('playing',onPlay);video.addEventListener('pause',onPause);video.addEventListener('waiting',onPause);video.addEventListener('seeking',onPause);video.addEventListener('seeked',onPlay);video.addEventListener('timeupdate',onTime);video.addEventListener('ended',onPause);syncReview(true);return()=>{video.removeEventListener('playing',onPlay);video.removeEventListener('pause',onPause);video.removeEventListener('waiting',onPause);video.removeEventListener('seeking',onPause);video.removeEventListener('seeked',onPlay);video.removeEventListener('timeupdate',onTime);video.removeEventListener('ended',onPause);if(audio){audio.pause();audio.volume=1;}if(reviewVideo===video)reviewVideo=null;};};
 window.klkStatusMusicPreview=()=>selected?{name:selected.name,start:Number(start.value),duration:clipDuration()}:null;
 window.klkStatusMusicSelection=()=>selected&&audio?{file:selected,name:selectedMeta?.credit||selected.name,start:Number(start.value),duration:clipDuration(),credit:selectedMeta?.credit||'',source:selectedMeta?.source||'',license:selectedMeta?.license||'',changes:selectedMeta?.changes||''}:null;
 window.klkStatusMusicReset=()=>{stop();input.value=''};document.addEventListener('klk-status-published',()=>{stop();input.value=''});
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
const observer=new MutationObserver(()=>{if(document.getElementById('klkStatusCamera')){mount();observer.disconnect()}});observer.observe(document.documentElement,{childList:true,subtree:true});
})();
