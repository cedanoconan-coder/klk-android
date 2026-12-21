/* Cámara de estados KLK con efecto de iris y seguimiento facial opcional. */
(function(){
 'use strict';
 // Orientation is sampled before recording; keep encoded dimensions stable.
 function klkPhysicalAngle(beta,gamma){
  if(!Number.isFinite(beta)||!Number.isFinite(gamma))return null;
  const rad=Math.PI/180,y=Math.sin(beta*rad),x=-Math.cos(beta*rad)*Math.sin(gamma*rad);
  if(Math.hypot(x,y)<.55)return null; // phone flat: no reliable up direction
  return (Math.round(Math.atan2(-x,y)/rad/90)*90+360)%360;
 }
 function klkLandscapePlan(width,height,angle){
  const landscape=angle===90||angle===270;
  const swap=landscape&&height>width;
  return {width:Math.max(2,2*Math.round((swap?height:width)/2)),height:Math.max(2,2*Math.round((swap?width:height)/2)),angle:landscape?angle:0};
 }
 function klkPaintRecordingFrame(target,source,plan){
  if(!source.width||!source.height)return;
  const ctx=target.getContext('2d');
  if(!ctx)return;
  // Already-horizontal camera frames must not be rotated a second time.
  const turn=plan.angle&&source.height>source.width?plan.angle:0;
  const swapped=turn===90||turn===270;
  const w=swapped?source.height:source.width,h=swapped?source.width:source.height;
  const scale=Math.min(target.width/w,target.height/h);
  ctx.save();ctx.setTransform(1,0,0,1,0,0);ctx.fillStyle='#000';ctx.fillRect(0,0,target.width,target.height);
  ctx.translate(target.width/2,target.height/2);ctx.rotate(turn*Math.PI/180);
  ctx.drawImage(source,-source.width*scale/2,-source.height*scale/2,source.width*scale,source.height*scale);ctx.restore();
 }
 // Match the centered object-fit:cover preview, baking the selfie mirror into the JPEG.
 function klkPhotoPreviewPlan(width,height,viewWidth,viewHeight){
  if(![width,height,viewWidth,viewHeight].every(n=>Number.isFinite(n)&&n>0))return null;
  const scale=Math.max(viewWidth/width,viewHeight/height);
  const sw=Math.min(width,viewWidth/scale),sh=Math.min(height,viewHeight/scale);
  return {sx:(width-sw)/2,sy:(height-sh)/2,sw,sh,width:Math.max(1,Math.round(sw)),height:Math.max(1,Math.round(sh))};
 }
 function klkPaintPreviewPhoto(target,source,plan,mirror){
  target.width=plan.width;target.height=plan.height;
  const ctx=target.getContext('2d');
  if(!ctx)return false;
  if(mirror){ctx.translate(target.width,0);ctx.scale(-1,1)}
  ctx.drawImage(source,plan.sx,plan.sy,plan.sw,plan.sh,0,0,target.width,target.height);
  return true;
 }
 function init(){
  const trigger=document.getElementById('statusCameraButton'),input=document.getElementById('statusPhoto');
  if(!trigger||!input||document.getElementById('klkStatusCamera'))return;
  const panel=document.createElement('div');panel.id='klkStatusCamera';
  panel.innerHTML='<div class="klkCameraBar"><button type="button" data-cam="close" aria-label="Cerrar cámara">×</button><strong>Crear estado</strong><button type="button" data-cam="flash" aria-label="Flash apagado" title="Flash apagado">⚡</button><button type="button" data-cam="flip" aria-label="Cambiar cámara"><svg width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h4l2-2h4l2 2h4a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z"/><path d="M8 13a4 4 0 0 1 7-2l1 1m0-3v3h-3m3 2a4 4 0 0 1-7 2l-1-1m0 3v-3h3"/></svg></button></div><div class="klkCameraPreview"><video autoplay playsinline muted></video><canvas aria-label="Vista previa de la cámara"></canvas><div class="klkRecordTimer" role="timer" aria-live="off"><span class="klkRecordDot"></span><span class="klkRecordClock">00:00</span><span class="klkRecordMax">/ 00:30</span></div><div class="klkRecordProgress"><span></span></div></div><div class="klkCameraMessage">Toca para foto · Mantén pulsado para grabar video</div><div class="klkCameraBar klkShutterBar"><button type="button" class="klkShutter" data-cam="shutter" aria-label="Tocar para foto, mantener pulsado para video"><span class="klkShutterLogo" aria-hidden="true">KLK</span></button></div>';
  const cameraStyle=document.createElement('style');cameraStyle.textContent=`
#klkStatusCamera{position:fixed!important;inset:0!important;z-index:2147483000!important;width:100vw!important;height:100vh!important;height:100dvh!important;box-sizing:border-box!important;background:#050608!important;color:#fff!important;overflow:hidden!important}
#klkStatusCamera.open{display:block!important}
#klkStatusCamera .klkCameraPreview{position:absolute!important;inset:0!important;width:100%!important;height:100%!important;min-height:0!important;margin:0!important;border:0!important;border-radius:0!important;background:#101114!important;overflow:hidden!important;z-index:0!important}
#klkStatusCamera .klkCameraPreview video,#klkStatusCamera .klkCameraPreview canvas{position:absolute!important;inset:0!important;width:100%!important;height:100%!important;object-fit:cover!important;border-radius:0!important}
#klkStatusCamera .klkCameraPreview video{z-index:0!important}
#klkStatusCamera .klkCameraPreview canvas{z-index:1!important}
#klkStatusCamera .klkCameraBar{position:absolute!important;left:0!important;right:0!important;display:flex!important;align-items:center!important;justify-content:space-between!important;gap:12px!important;padding:12px 18px!important;background:transparent!important;border:0!important;z-index:5!important}
#klkStatusCamera .klkCameraBar:first-child{top:env(safe-area-inset-top,0px)!important}
#klkStatusCamera [data-cam="flip"][aria-busy="true"] svg{opacity:.7;transform:rotate(180deg);transition:transform 150ms ease}
#klkStatusCamera .klkCameraBar:first-child strong{font-size:17px!important;font-weight:700!important;text-shadow:0 1px 5px #000!important}
#klkStatusCamera .klkCameraBar button:not(.klkShutter){min-width:48px!important;min-height:48px!important;border:0!important;border-radius:28px!important;background:rgba(20,21,25,.58)!important;color:#fff!important;backdrop-filter:blur(14px)!important}
#klkStatusCamera .klkCameraMessage{position:absolute!important;top:calc(env(safe-area-inset-top,0px) + 76px)!important;left:50%!important;transform:translateX(-50%)!important;z-index:4!important;width:max-content!important;max-width:86vw!important;padding:8px 13px!important;border-radius:20px!important;background:rgba(0,0,0,.42)!important;color:#fff!important;font-size:13px!important;text-align:center!important;backdrop-filter:blur(12px)!important}
#klkStatusCamera .klkRecordTimer,#klkStatusCamera .klkRecordProgress{z-index:3!important}
#klkStatusCamera .klkShutterBar{top:auto!important;bottom:calc(env(safe-area-inset-bottom,0px) + 14px)!important;justify-content:center!important;padding:8px!important}
#klkStatusCamera .klkShutter{display:grid!important;place-items:center!important;width:78px!important;height:78px!important;padding:5px!important;border:4px solid #fff!important;border-radius:50%!important;background:rgba(255,255,255,.2)!important;box-shadow:0 0 0 3px rgba(0,0,0,.45)!important}
#klkStatusCamera .klkShutterLogo{display:grid!important;place-items:center!important;width:100%!important;height:100%!important;border-radius:50%!important;background:#fff!important;color:#111!important;font-size:17px!important;font-weight:900!important}
#klkStatusCamera .klkShutter.recording{border-color:#ff4055!important}
@media(max-height:700px){#klkStatusCamera .klkShutter{width:68px!important;height:68px!important}}
`;document.head.appendChild(cameraStyle);
  document.body.appendChild(panel);
  const video=panel.querySelector('video'),canvas=panel.querySelector('canvas'),ctx=canvas.getContext('2d'),message=panel.querySelector('.klkCameraMessage'),shutter=panel.querySelector('[data-cam="shutter"]'),timerDisplay=panel.querySelector('.klkRecordTimer'),clock=panel.querySelector('.klkRecordClock'),progress=panel.querySelector('.klkRecordProgress span');

  let stream=null,outputStream=null,recorder=null,chunks=[],front=true,recordTimer=null,holdTimer=null,pressed=false,recordingByHold=false,discardRecording=false,elapsedTimer=null,recordStartedAt=0,renderFrame=0,closed=false;
  function resetElapsed(){clearInterval(elapsedTimer);elapsedTimer=null;timerDisplay.classList.remove('visible');progress.parentElement.style.display='none';progress.style.width='0%';clock.textContent='00:00'}
  function updateElapsed(){const seconds=Math.min(30,Math.floor((performance.now()-recordStartedAt)/1000));clock.textContent='00:'+String(seconds).padStart(2,'0');progress.style.width=Math.min(100,(performance.now()-recordStartedAt)/30000*100)+'%'}
  let recordCanvas=null,recordPlan=null,physicalAngle=null,orientationAt=0,orientationListening=false;
  function readPhysicalOrientation(event){
   const angle=klkPhysicalAngle(event.beta,event.gamma);
   if(angle!==null){physicalAngle=angle;orientationAt=performance.now();}
  }
  function watchOrientation(){
   if(orientationListening)return;
   orientationListening=true;physicalAngle=null;orientationAt=0;
   window.addEventListener('deviceorientation',readPhysicalOrientation,{passive:true});
   if(typeof window.DeviceOrientationEvent?.requestPermission==='function')window.DeviceOrientationEvent.requestPermission().catch(()=>{});
  }
  function unwatchOrientation(){
   window.removeEventListener('deviceorientation',readPhysicalOrientation);orientationListening=false;physicalAngle=null;orientationAt=0;
  }
  function captureAngle(){
   const screenAngle=Number(window.screen?.orientation?.angle??window.orientation??0);
   if(physicalAngle!==null&&performance.now()-orientationAt<2500)return physicalAngle;
   return (screenAngle+360)%360;
  }
  function stopOutput(){if(outputStream)outputStream.getTracks().forEach(track=>track.stop());outputStream=null;recordCanvas=null;recordPlan=null}
  let cameraEpoch=0,cameraOpening=false,cameraWatch=null,cameraRestartAt=0;
  let cameraAudio=null,audioRequest=null,audioEpoch=0;
  function releaseCameraAudio(){++audioEpoch;audioRequest=null;if(cameraAudio)cameraAudio.stop();cameraAudio=null;}
  function attachCameraAudio(source){if(source&&cameraAudio?.readyState==='live'&&!source.getAudioTracks().includes(cameraAudio))source.addTrack(cameraAudio);}
  function ensureCameraAudio(){
   if(cameraAudio?.readyState==='live'){attachCameraAudio(stream);return;}
   if(audioRequest)return;
   const generation=audioEpoch;
   audioRequest=cameraDeadline(navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true,sampleRate:{ideal:48000}},video:false}),10000,late=>late.getTracks().forEach(t=>t.stop())).then(mic=>{
    if(closed||generation!==audioEpoch){mic.getTracks().forEach(t=>t.stop());return;}
    cameraAudio=mic.getAudioTracks()[0]||null;mic.getTracks().filter(t=>t!==cameraAudio).forEach(t=>t.stop());attachCameraAudio(stream);
   }).catch(error=>{if(!closed&&generation===audioEpoch)console.warn('Micrófono de estados no disponible',error);}).finally(()=>{if(generation===audioEpoch)audioRequest=null;});
  }
  function cameraDeadline(promise,ms,onLate=()=>{}){let expired=false,t;return Promise.race([Promise.resolve(promise).then(value=>{if(expired){onLate(value);throw Error('Solicitud vencida')}return value}),new Promise((_,reject)=>{t=setTimeout(()=>{expired=true;reject(Error('La cámara no responde. Intenta de nuevo.'))},ms)})]).finally(()=>clearTimeout(t))}
  function watchCamera(epoch,source){let last=video.currentTime,stalledAt=Date.now();clearInterval(cameraWatch);cameraWatch=setInterval(()=>{if(epoch!==cameraEpoch||closed||stream!==source){clearInterval(cameraWatch);cameraWatch=null;return}if(document.hidden||cameraOpening||reviewFile||pressed||recorder?.state==='recording'){last=video.currentTime;stalledAt=Date.now();return}if(last!==video.currentTime){last=video.currentTime;stalledAt=Date.now();return}if(Date.now()-stalledAt>=4000&&Date.now()-cameraRestartAt>=15000){cameraRestartAt=Date.now();void start().catch(error=>{if(!closed)message.textContent=error.message})}},1000)}
  function stopStream(keepAudio=false){clearInterval(cameraWatch);cameraWatch=null;cancelAnimationFrame(renderFrame);renderFrame=0;stopOutput();if(stream)stream.getTracks().forEach(track=>{if(keepAudio&&track===cameraAudio)stream.removeTrack(track);else track.stop()});if(!keepAudio)releaseCameraAudio();stream=null;video.pause();video.srcObject=null;facePoints=null}
  function close(){++cameraEpoch;cameraOpening=false;unwatchOrientation();window.klkStatusPauseMusicPreview?.();clearReview();closed=true;clearTimeout(holdTimer);pressed=false;discardRecording=true;if(recorder&&recorder.state==='recording')recorder.stop();clearTimeout(recordTimer);resetElapsed();panel.classList.remove('open');stopStream()}
  async function start(){
   if(cameraOpening||recorder?.state==='recording')return;
   const epoch=++cameraEpoch;cameraOpening=true;stopStream(true);closed=false;shutter.disabled=true;
   const active=()=>epoch===cameraEpoch&&!closed;
   try{
   const desired=front?'user':'environment';
   const matcher=desired==='user'?/front|frontal|selfie|user|face|facing front/i:/back|rear|trasera|environment|facing back/i;
   // Open the requested lens directly; enumerate only if the fast path fails.
   const attempts=[{facingMode:{exact:desired}},null];
   let lastError=null,selected=null;
   for(const constraint of attempts){
    if(!constraint){
     const devices=await cameraDeadline(navigator.mediaDevices.enumerateDevices(),1500).catch(()=>[]);if(!active())return;
     const match=devices.find(device=>device.kind==='videoinput'&&matcher.test(device.label));
     if(match?.deviceId)attempts.push({deviceId:{exact:match.deviceId}});
     attempts.push({facingMode:{ideal:desired}});continue;
    }
    try{
     const candidate=await cameraDeadline(navigator.mediaDevices.getUserMedia({audio:false,video:constraint}),10000,late=>late.getTracks().forEach(t=>t.stop()));if(!active()){candidate.getTracks().forEach(t=>t.stop());return;}
     const track=candidate.getVideoTracks()[0];
     const settings=track?.getSettings?.()||{};
     const label=track?.label||'';
     const actual=settings.facingMode;
     const wrongFacing=actual&&actual!==desired;
     const wrongLabel=matcher.test(label)===false&&/(front|frontal|selfie|user|back|rear|trasera|environment)/i.test(label);
     if(wrongFacing||wrongLabel){candidate.getTracks().forEach(t=>t.stop());lastError=new Error('Android devolvió otra lente: '+(label||actual));continue}
     stream=candidate;selected={label:label||'Sin nombre',facing:actual||'no informado',deviceId:settings.deviceId||'no informado'};
     break;
    }catch(error){if(!active())return;lastError=error;if(error.name==='NotAllowedError'||error.message.includes('no responde'))break}
   }
   if(!active())return;
   if(!stream)throw lastError||new Error('No se pudo seleccionar la lente '+desired);
   const source=stream;
   video.srcObject=source;
   video.style.transform=front?'scaleX(-1)':'none';
   canvas.style.transform=front?'scaleX(-1)':'none';
   await cameraDeadline(video.play(),5000);if(!active()||stream!==source)return;
   attachCameraAudio(source);
   render();watchCamera(epoch,source);shutter.disabled=false;
   message.textContent='Toca para tomar una foto · mantén el botón para grabar video.';
   // A microphone permission request must never keep the lens switch locked.
   ensureCameraAudio();
   }catch(error){if(active()){stopStream();throw error;}}finally{if(epoch===cameraEpoch){cameraOpening=false;shutter.disabled=false;}}
  }
  function render(){
   if(!stream||closed)return;
   if(video.readyState>=2&&video.videoWidth){
    const scale=Math.min(1,1600/Math.max(video.videoWidth,video.videoHeight));
    const width=Math.max(1,Math.round(video.videoWidth*scale)),height=Math.max(1,Math.round(video.videoHeight*scale));
    if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height}
    ctx.drawImage(video,0,0,width,height);
    if(recordCanvas&&recordPlan)klkPaintRecordingFrame(recordCanvas,canvas,recordPlan);
   }
   renderFrame=requestAnimationFrame(render);
  }
  function attach(file){const transfer=new DataTransfer();transfer.items.add(file);input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));const feedback=document.getElementById('statusFeedback');if(feedback)feedback.textContent='';close()}
  // Review recorded videos locally before passing them to the status composer.
  const review=document.createElement('div');
  review.className='klkVideoReview';
  review.hidden=true;
  review.innerHTML='<div class="klkReviewTop"><button type="button" data-review="cancel" aria-label="Cancelar">×</button><strong>Vista previa</strong><button type="button" data-review="retake" aria-label="Grabar de nuevo">↻</button></div><div class="klkReviewStage"><video controls playsinline preload="auto" aria-label="Vista previa del video grabado"></video><div class="klkReviewHint" role="status"></div></div><div class="klkVideoReviewActions"><textarea data-review-caption rows="1" maxlength="500" placeholder="Añade un comentario…" aria-label="Comentario del estado"></textarea><button type="button" data-review="continue" aria-label="Editar video" title="Editar video">➤</button></div>';
  panel.appendChild(review);
  const reviewStyle=document.createElement('style');
  reviewStyle.textContent=`
#klkStatusCamera .klkVideoReview{position:absolute;inset:0;z-index:60;background:#08080c;display:flex;flex-direction:column;gap:0;padding:env(safe-area-inset-top,0px) 0 env(safe-area-inset-bottom,0px);box-sizing:border-box}
#klkStatusCamera .klkVideoReview[hidden]{display:none!important}
#klkStatusCamera .klkReviewTop{display:flex;align-items:center;gap:12px;padding:12px 14px;background:#101016}
#klkStatusCamera .klkReviewTop strong{flex:1;font-size:14px}
#klkStatusCamera .klkReviewTop button{display:grid;place-items:center;width:42px;height:42px;padding:0;border:0;border-radius:50%;background:#ffffff20;color:#fff;font-size:24px}
#klkStatusCamera .klkReviewStage{position:relative;flex:1;min-height:0;display:flex;align-items:center;justify-content:center;overflow:hidden}
#klkStatusCamera .klkVideoReview video{display:block!important;width:100%;height:100%;max-height:100%;object-fit:contain;background:#000;position:relative;visibility:visible!important;opacity:1!important}
#klkStatusCamera .klkReviewHint{position:absolute;left:12px;right:12px;top:50%;transform:translateY(-50%);color:#fff;text-align:center;font-size:13px;pointer-events:none;text-shadow:0 1px 4px #000;background:#0009;border-radius:12px;padding:10px}
#klkStatusCamera .klkReviewHint:empty{display:none}
#klkStatusCamera .klkVideoReviewActions{display:flex;align-items:center;gap:10px;padding:12px 14px;background:#101016}
#klkStatusCamera .klkVideoReviewActions textarea{flex:1;min-width:0;max-height:90px;resize:none;border:0;border-radius:24px;padding:12px 15px;margin:0;background:#27272e;color:#fff;font:14px system-ui}
#klkStatusCamera [data-review="continue"]{flex:none;display:grid;place-items:center;width:48px;height:48px;padding:0!important;border-radius:50%;background:#8734c6!important;color:white;font-size:23px}
#klkStatusCamera [data-review="continue"]:disabled{opacity:.4}
#klkStatusCamera.klkReviewOpen [data-status-music]{z-index:65!important;top:calc(env(safe-area-inset-top,0px) + 70px)!important;right:auto!important;max-width:calc(100% - 28px)}
`;
  document.head.appendChild(reviewStyle);
  let reviewFile=null,reviewUrl=null,reviewTimer=null,unbindMusicPreview=null;
  const reviewPlayer=review.querySelector('video'),reviewHint=review.querySelector('.klkReviewHint'),reviewSend=review.querySelector('[data-review="continue"]'),reviewCaption=review.querySelector('[data-review-caption]');
  function clearReview(){if(unbindMusicPreview){unbindMusicPreview();unbindMusicPreview=null;}clearTimeout(reviewTimer);reviewTimer=null;reviewPlayer.onloadeddata=null;reviewPlayer.oncanplay=null;reviewPlayer.onerror=null;reviewPlayer.pause();reviewPlayer.removeAttribute('src');reviewPlayer.load();if(reviewUrl)URL.revokeObjectURL(reviewUrl);reviewUrl=null;reviewFile=null;review.hidden=true;panel.classList.remove('klkReviewOpen');reviewHint.textContent='';reviewSend.disabled=true;}
  function showVideoReview(file){
   clearReview();
   if(!file||!file.size){message.textContent='No se pudo guardar el video. Intenta grabar otra vez.';return}
   reviewFile=file;reviewUrl=URL.createObjectURL(file);reviewCaption.value=document.getElementById('statusText')?.value||'';
   review.hidden=false;panel.classList.add('klkReviewOpen');reviewHint.textContent='Preparando vista previa…';
   reviewPlayer.muted=false;reviewPlayer.volume=1;reviewPlayer.playsInline=true;reviewPlayer.loop=true;reviewPlayer.preload='auto';
   const ready=()=>{if(!reviewFile||!reviewPlayer.videoWidth||!reviewPlayer.videoHeight)return;clearTimeout(reviewTimer);reviewSend.disabled=false;reviewHint.textContent='';reviewPlayer.play().catch(()=>{});};
   reviewPlayer.onloadeddata=ready;reviewPlayer.oncanplay=ready;
   reviewPlayer.onerror=()=>{clearTimeout(reviewTimer);reviewSend.disabled=true;reviewHint.textContent='No se puede reproducir el video. Vuelve a grabarlo.';};
   reviewTimer=setTimeout(()=>{if(reviewSend.disabled)reviewHint.textContent='No se pudo preparar la vista previa. Vuelve a grabarlo.';},15000);
   reviewPlayer.src=reviewUrl;reviewPlayer.load();unbindMusicPreview=window.klkStatusBindMusicPreview?.(reviewPlayer)||null;reviewPlayer.play().catch(()=>{if(reviewFile)reviewHint.textContent='Pulsa reproducir para escuchar tu voz y la música.';});
  }
  review.querySelector('[data-review="cancel"]').onclick=()=>{clearReview();close()};
  review.querySelector('[data-review="retake"]').onclick=()=>{clearReview();message.textContent='Mantén pulsado para grabar otro video'};
  reviewSend.onclick=()=>{if(!reviewFile||reviewSend.disabled)return;const file=reviewFile,caption=reviewCaption.value;clearReview();const inputText=document.getElementById('statusText');if(inputText)inputText.value=caption;attach(file);};
  let flashMode='off';
  const flashButton=panel.querySelector('[data-cam="flash"]');
  const flashScreen=document.createElement('div');
  flashScreen.setAttribute('aria-hidden','true');
  flashScreen.style.cssText='position:absolute;inset:0;background:#fff;opacity:0;pointer-events:none;z-index:50;transition:opacity 70ms';
  panel.appendChild(flashScreen);
  const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  function darkFrame(){
   try{
    const sample=document.createElement('canvas');sample.width=16;sample.height=16;
    const sampleCtx=sample.getContext('2d',{willReadFrequently:true});
    sampleCtx.drawImage(video,0,0,16,16);
    const data=sampleCtx.getImageData(0,0,16,16).data;let light=0;
    for(let i=0;i<data.length;i+=4)light+=.2126*data[i]+.7152*data[i+1]+.0722*data[i+2];
    return light/256<85;
   }catch(_){return false}
  }
  function shouldFlash(){return flashMode==='on'||flashMode==='auto'&&darkFrame()}
  function setFlashMode(mode){
   flashMode=mode;const names={off:'Apagado',on:'Encendido',auto:'Automático'};
   flashButton.textContent='⚡';
   flashButton.setAttribute('aria-label','Flash '+names[mode]);
   flashButton.title='Flash '+names[mode];
  }
  flashButton.addEventListener('click',()=>setFlashMode(flashMode==='off'?'auto':flashMode==='auto'?'on':'off'));
  async function withFlash(capture){
   if(!shouldFlash())return capture();
   const track=stream?.getVideoTracks()[0];
   const capabilities=track?.getCapabilities?.();
   let torch=false;
   if(!front&&capabilities?.torch){
    try{await track.applyConstraints({advanced:[{torch:true}]});torch=true;await sleep(160)}catch(_){}
   }
   if(!torch){flashScreen.style.opacity='0.9';await sleep(180)}
   // Screen flash brightens the subject before capture; it does not alter pixels artificially.
   try{return await capture()}finally{
    flashScreen.style.opacity='0';
    if(torch)try{await track.applyConstraints({advanced:[{torch:false}]})}catch(_){}
   }
  }
  async function takePhoto(){if(!video.videoWidth){message.textContent='La cámara aún no está lista.';return}const rect=canvas.getBoundingClientRect(),plan=klkPhotoPreviewPlan(canvas.width,canvas.height,rect.width,rect.height),mirror=front;if(!plan){message.textContent='La cámara aún no está lista.';return}shutter.disabled=true;try{const blob=await withFlash(()=>{const photo=document.createElement('canvas');if(!klkPaintPreviewPhoto(photo,canvas,plan,mirror))return null;return new Promise(resolve=>photo.toBlob(resolve,'image/jpeg',.94))});if(blob&&!closed)attach(new File([blob],'estado-foto.jpg',{type:'image/jpeg'}));else if(!closed)message.textContent='No se pudo guardar la foto. Intenta de nuevo.'}catch(error){if(!closed)message.textContent='No se pudo capturar la foto. Intenta de nuevo.'}finally{shutter.disabled=false}}
  function startRecording(){if(stream&&!stream.getAudioTracks().some(t=>t.readyState==='live'&&t.enabled)){message.textContent=audioRequest?'El micrófono aún se está preparando. Intenta de nuevo.':'Activa el permiso del micrófono para grabar con voz.';if(!audioRequest)ensureCameraAudio();recordingByHold=true;return;}window.klkStatusPauseMusicPreview?.();if(!pressed||!stream||typeof MediaRecorder==='undefined'){message.textContent='La grabación no está disponible en este navegador.';return}const preferred=['video/mp4;codecs=avc1.42E01E,mp4a.40.2','video/mp4','video/webm;codecs=vp8,opus','video/webm'],chosen=preferred.find(type=>MediaRecorder.isTypeSupported(type));try{stopOutput();if(!video.videoWidth||!canvas.width||!canvas.height)throw new Error('La cámara aún no está lista.');recordPlan=klkLandscapePlan(canvas.width,canvas.height,captureAngle());recordCanvas=document.createElement('canvas');recordCanvas.width=recordPlan.width;recordCanvas.height=recordPlan.height;klkPaintRecordingFrame(recordCanvas,canvas,recordPlan);const canvasStream=recordCanvas.captureStream(24);outputStream=new MediaStream([...canvasStream.getVideoTracks(),...stream.getAudioTracks().map(track=>track.clone())]);chunks=[];discardRecording=false;recorder=new MediaRecorder(outputStream,{...(chosen?{mimeType:chosen}:{}),videoBitsPerSecond:1600000,audioBitsPerSecond:128000});recorder.ondataavailable=event=>{if(event.data.size)chunks.push(event.data)};recorder.onstop=()=>{window.klkStatusPauseMusicPreview?.();clearTimeout(recordTimer);stopOutput();resetElapsed();shutter.classList.remove('recording');if(discardRecording)return;const blob=new Blob(chunks,{type:recorder.mimeType||'video/webm'});if(blob.size>52428800){message.textContent='Video demasiado grande. Graba uno más corto.';return}if(blob.size)showVideoReview(new File([blob],'estado-video.'+(blob.type.includes('mp4')?'mp4':'webm'),{type:blob.type}));else message.textContent='La grabación quedó vacía. Intenta otra vez.'};recorder.start(250);window.klkStatusStartRecordingMusic?.();recordStartedAt=performance.now();timerDisplay.classList.add('visible');progress.parentElement.style.display='block';updateElapsed();clearInterval(elapsedTimer);elapsedTimer=setInterval(updateElapsed,100);recordingByHold=true;shutter.classList.add('recording');message.textContent='Suelta para terminar (máximo 30 segundos)';recordTimer=setTimeout(()=>{if(recorder&&recorder.state==='recording'){updateElapsed();recorder.stop()}},30000)}catch(error){recordingByHold=false;stopOutput();message.textContent='No se pudo iniciar grabación: '+error.message}}
  trigger.addEventListener('click',async event=>{event.preventDefault();event.stopImmediatePropagation();watchOrientation();panel.classList.add('open');message.textContent='Solicitando acceso a cámara y micrófono…';try{if(!navigator.mediaDevices?.getUserMedia)throw new Error('Cámara no disponible');await start();}catch(error){panel.classList.remove('open');stopStream();message.textContent='No se pudo abrir la cámara de KLK: '+error.message;panel.classList.add('open')}},true);
  panel.querySelector('[data-cam="close"]').onclick=close;panel.querySelector('[data-cam="flip"]').onclick=async event=>{const button=event.currentTarget;if(button.disabled||cameraOpening||pressed||recorder?.state==='recording'||reviewFile)return;button.disabled=true;button.setAttribute('aria-busy','true');message.textContent='Cambiando cámara…';const previous=front,attempt=cameraEpoch+1;front=!front;try{await start()}catch(error){if(closed||cameraEpoch!==attempt)return;front=previous;message.textContent='No se pudo cambiar la cámara: '+error.message;try{await start()}catch(_){}}finally{button.disabled=false;button.removeAttribute('aria-busy')}};
  shutter.addEventListener('pointerdown',event=>{if(event.button!==0||cameraOpening||!stream||shutter.disabled)return;event.preventDefault();pressed=true;recordingByHold=false;try{shutter.setPointerCapture(event.pointerId)}catch(_){}holdTimer=setTimeout(startRecording,450)});
  function finishPress(event){if(!pressed)return;event.preventDefault();pressed=false;clearTimeout(holdTimer);if(recordingByHold){recordingByHold=false;if(recorder&&recorder.state==='recording')recorder.stop()}else takePhoto()}
  shutter.addEventListener('pointerup',finishPress);shutter.addEventListener('pointercancel',()=>{pressed=false;clearTimeout(holdTimer);if(recorder&&recorder.state==='recording'){discardRecording=true;recorder.stop()}});shutter.addEventListener('contextmenu',event=>event.preventDefault());
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!closed&&panel.classList.contains('open')&&!cameraOpening&&!reviewFile&&!pressed&&recorder?.state!=='recording'&&(!stream||stream.getVideoTracks().every(t=>t.readyState!=='live')))void start().catch(error=>{if(!closed)message.textContent=error.message})});
  window.addEventListener('pagehide',close);
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
