/* KLK Chat Camera: foto, video, nota de video, galería, flash y cámara frontal/trasera */
(function(){
 "use strict";
 let pendingPhoto=null,pendingPhotoUrl=null,pendingSeconds=null,pendingPhotoIsImage=false,previewImage=null,previewActions=null,previewDock=null,photoRotation=0,editFilterIndex=0,cropRect={left:0,top:0,right:1,bottom:1},cropChanged=false,cropFrame=null,cropBounds=null,cropDrag=null,cropMoveHandler=null,cropUpHandler=null,cropResizeHandler=null,chatSendButton=null,chatSendParent=null,chatSendNextSibling=null,chatSendStyle=null,chatSendGlyphStyle=null,chatSendLabel=null,chatSendTitle=null,chatSendDisabled=false,mediaSending=false;let overlay=null,video=null,stream=null,facing="environment",mode="photo",recorder=null,chunks=[],recordStarted=0,timer=null,filterIndex=0,torchOn=false,cameraRequest=0,cameraBusy=false,queuedShutter=false;
 const filters=["none","grayscale(1)","sepia(.7)","contrast(1.2) saturate(1.4)","brightness(1.12) saturate(.8)"];
 const filterNames=["Original","B/N","Cálido","Vivo","Suave"];
 const documentFilters=["contrast(1.18) brightness(1.06)","grayscale(1) contrast(1.35) brightness(1.08)","none"],documentFilterNames=["Mejorado","Blanco y negro","Original"];
 let holdTimer=null,holdPointer=null,holdAttempt=null,recordPending=null,recordAudioStream=null,previewVideoFrame=null;
 let documentFormat="pdf",documentFilterIndex=0,captureBusy=false,documentQuad=null,documentScanBusy=false,documentScanHint=null,documentCleanPreview=null,documentCropConfirmed=false;
 // Estimate the local paper illumination from bright samples, then lift shadows
 // and sharpen only existing detail. Original mode always bypasses this processing.
 function enhanceDocumentPixels(image,mode){
  if(mode===2)return image;
  const {data,width:w,height:h}=image,n=w*h,lum=new Uint8Array(n);
  for(let i=0;i<n;i++)lum[i]=Math.round(.299*data[i*4]+.587*data[i*4+1]+.114*data[i*4+2]);
  const cols=12,rows=12,grid=new Float32Array(cols*rows);
  for(let gy=0;gy<rows;gy++)for(let gx=0;gx<cols;gx++){
   const hist=new Uint32Array(256);let count=0;
   const x0=Math.floor(gx*w/cols),x1=Math.min(w,Math.ceil((gx+1)*w/cols)),y0=Math.floor(gy*h/rows),y1=Math.min(h,Math.ceil((gy+1)*h/rows));
   for(let y=y0;y<y1;y+=3)for(let x=x0;x<x1;x+=3){hist[lum[y*w+x]]++;count++;}
   let sum=0,bg=255;for(let j=0;j<256;j++){sum+=hist[j];if(sum>=count*.82){bg=j;break;}}
   grid[gy*cols+gx]=Math.max(100,bg);
  }
  const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
  for(let y=0;y<h;y++){
   const yy=clamp((y+.5)*rows/h-.5,0,rows-1),iy=Math.floor(yy),fy=yy-iy,ny=Math.min(rows-1,iy+1);
   for(let x=0;x<w;x++){
    const xx=clamp((x+.5)*cols/w-.5,0,cols-1),ix=Math.floor(xx),fx=xx-ix,nx=Math.min(cols-1,ix+1);
    const bg=(grid[iy*cols+ix]*(1-fx)+grid[iy*cols+nx]*fx)*(1-fy)+(grid[ny*cols+ix]*(1-fx)+grid[ny*cols+nx]*fx)*fy;
    const i=y*w+x,L=lum[i],gain=clamp(231/bg,1,1.65),local=L*gain;
    const avg=(lum[y*w+Math.max(0,x-1)]+lum[y*w+Math.min(w-1,x+1)]+lum[Math.max(0,y-1)*w+x]+lum[Math.min(h-1,y+1)*w+x])/4;
    const detail=clamp((L-avg)*.48,-16,16),target=clamp(128+(local-128)*1.10+detail,0,255);
    for(let k=0;k<3;k++){const original=data[i*4+k];data[i*4+k]=mode===1?target:clamp(target+(original-L)*Math.min(gain,1.18),0,255);}
   }
  }
  return image;
 }
 let scanPages=[],scanPageIndex=-1,autoCapture=true,stableFrames=0;
 let liveScanTimer=null,liveScanGeneration=0,liveQuad=null,liveMisses=0,liveFilter=2,liveQuadAt=0;
 function stopLiveDocumentScan(){
  liveScanGeneration++;if(liveScanTimer!==null)clearTimeout(liveScanTimer);liveScanTimer=null;liveQuad=null;liveMisses=0;stableFrames=0;
  const line=$("klkLiveDocumentOutline");if(line)line.removeAttribute("points");const guide=$("klkDocumentGuide");if(guide)guide.style.visibility="";
 }
 function drawLiveDocumentQuad(q){
  const line=$("klkLiveDocumentOutline"),stage=$("klkCameraStage"),guide=$("klkDocumentGuide");
  if(!line||!stage||!video)return;
  if(!q||!video.videoWidth||!video.videoHeight){line.removeAttribute("points");if(guide)guide.style.visibility="";return;}
  const sw=stage.clientWidth,sh=stage.clientHeight,scale=Math.min(sw/video.videoWidth,sh/video.videoHeight),w=video.videoWidth*scale,h=video.videoHeight*scale;
  if(!sw||!sh)return;
  line.setAttribute("points",q.map(p=>((sw-w)/2+p.x*w)+","+((sh-h)/2+p.y*h)).join(" "));
  if(guide)guide.style.visibility="hidden";
 }
 async function startLiveDocumentScan(){
  stopLiveDocumentScan();if(!documentMode()||!stream||!overlay)return;
  const generation=liveScanGeneration,activeStream=stream,canvas=document.createElement("canvas");
  const ctx=canvas.getContext("2d",{willReadFrequently:true});if(!ctx)return;
  let api;try{api=await documentTools();}catch(e){return;}
  const active=()=>generation===liveScanGeneration&&stream===activeStream&&documentMode()&&!pendingPhoto&&overlay;
  function tick(){
   if(!active())return;
   if(!captureBusy&&video.readyState>=2&&video.videoWidth&&video.videoHeight){
    try{
     const scale=Math.min(1,320/Math.max(video.videoWidth,video.videoHeight)),w=Math.max(24,Math.round(video.videoWidth*scale)),h=Math.max(24,Math.round(video.videoHeight*scale));
     if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
     ctx.drawImage(video,0,0,w,h);
     const q=api.detectDocumentQuad(ctx.getImageData(0,0,w,h).data,w,h);
     if(q){
      const stable=liveQuad&&q.every((p,i)=>Math.hypot(p.x-liveQuad[i].x,p.y-liveQuad[i].y)<.025);
      liveQuad=stable?q.map((p,i)=>({x:liveQuad[i].x*.28+p.x*.72,y:liveQuad[i].y*.28+p.y*.72})):q;liveMisses=0;liveQuadAt=Date.now();
      drawLiveDocumentQuad(liveQuad);stableFrames=stable?stableFrames+1:0;const hint=$('klkScanLiveHint');if(hint)hint.textContent=autoCapture?'Mantén el teléfono firme':'Documento detectado';if(autoCapture&&stableFrames>=3){stableFrames=0;void capturePhoto();}
     }else{stableFrames=0;const hint=$('klkScanLiveHint');if(hint)hint.textContent='Encuadra las cuatro esquinas';if(++liveMisses>=2){liveQuad=null;drawLiveDocumentQuad(null);}}
    }catch(e){stableFrames=0;liveQuad=null;drawLiveDocumentQuad(null);}
   }
   if(active())liveScanTimer=setTimeout(tick,420);
  }
  tick();
 }
 function applyLiveDocumentFilter(value){
  liveFilter=value;const group=$("klkDocumentLiveFilters");if(group)group.querySelectorAll("button").forEach(b=>b.setAttribute("aria-pressed",String(Number(b.dataset.filter)===value)));
  if(video)video.style.filter=documentMode()?documentFilters[value]:"none";
 }
 // Keep a safety margin in source coordinates, not a digital zoom.
 function expandScanQuad(q,factor=1.08){
  const center=q.reduce((a,p)=>({x:a.x+p.x/4,y:a.y+p.y/4}),{x:0,y:0});
  return q.map(p=>({x:Math.max(0,Math.min(1,center.x+(p.x-center.x)*factor)),y:Math.max(0,Math.min(1,center.y+(p.y-center.y)*factor))}));
 }
 function chooseScanQuad(api,detected,live){
  if(!api.validQuad(live))return {quad:detected,confirmed:api.validQuad(detected)};
  if(!api.validQuad(detected))return {quad:live,confirmed:false};
  const area=q=>Math.abs(q.reduce((a,p,i)=>a+p.x*q[(i+1)%4].y-p.y*q[(i+1)%4].x,0))/2;
  const contains=(outer,inner)=>inner.every(p=>outer.every((a,i)=>{const b=outer[(i+1)%4];return (b.x-a.x)*(p.y-a.y)-(b.y-a.y)*(p.x-a.x)>=-.018;}));
  const larger=area(live)>area(detected)?live:detected,smaller=larger===live?detected:live;
  if(contains(larger,smaller))return {quad:larger,confirmed:true};
  const similar=live.every((p,i)=>Math.hypot(p.x-detected[i].x,p.y-detected[i].y)<.045);
  return {quad:larger,confirmed:similar};
 }
 function addScanMargin(canvas){
  const margin=Math.max(4,Math.round(Math.min(canvas.width,canvas.height)*.015));
  const out=document.createElement("canvas");out.width=canvas.width+2*margin;out.height=canvas.height+2*margin;
  const ctx=out.getContext("2d");ctx.fillStyle="#fff";ctx.fillRect(0,0,out.width,out.height);ctx.drawImage(canvas,margin,margin);return out;
 }
 const initialDocumentQuad=()=>[{x:0,y:0},{x:1,y:0},{x:1,y:1},{x:0,y:1}];
 let documentToolsPromise=null;const documentTools=()=>documentToolsPromise||(documentToolsPromise=import("./document-edges.mjs?v=4").catch(error=>{documentToolsPromise=null;throw error;}));
 const documentMode=()=>mode==="document";
 const stillMode=()=>mode==="photo"||documentMode();
 const $=id=>overlay&&overlay.querySelector("#"+id);
 function status(message){const el=$("klkCameraStatus");if(!el)return;el.textContent=message||"";el.style.display=/no se|no pudo|permite|comprueba|intenta|error/i.test(message||"")?"block":"none";}
 function isPhotoFile(file){return(file.type||"").startsWith("image/")||/\.(jpe?g|png|gif|webp|heic|heif)$/i.test(file.name||"");}
 let cameraWatch=null, cameraRestartAt=0;
 function cameraDeadline(promise,ms,onLate=()=>{}){let expired=false,t;return Promise.race([Promise.resolve(promise).then(value=>{if(expired){onLate(value);throw Error("Solicitud vencida");}return value;}),new Promise((_,reject)=>{t=setTimeout(()=>{expired=true;reject(Error("La cámara no responde. Intenta de nuevo."));},ms);})]).finally(()=>clearTimeout(t));}
 function watchCamera(next,preview,request){let last=preview.currentTime,stalledAt=Date.now();clearInterval(cameraWatch);cameraWatch=setInterval(()=>{if(request!==cameraRequest||stream!==next||!overlay){clearInterval(cameraWatch);cameraWatch=null;return;}if(document.hidden||pendingPhoto||captureBusy||recorder||recordPending||holdPointer!==null||cameraBusy){last=preview.currentTime;stalledAt=Date.now();return;}if(preview.currentTime!==last){last=preview.currentTime;stalledAt=Date.now();return;}if(Date.now()-stalledAt>=4000&&Date.now()-cameraRestartAt>=15000){cameraRestartAt=Date.now();void startStream();}},1000);}
 function stopStream(){clearInterval(cameraWatch);cameraWatch=null;queuedShutter=false;overlay?.classList.remove("klkCameraReady");stopLiveDocumentScan();if(stream){stream.getTracks().forEach(t=>t.stop());stream=null;}if(video){video.pause();video.srcObject=null;}torchOn=false;}
 function restoreChatSendButton(){if(!chatSendButton)return;if(chatSendButton.id==="klkDocumentSend"){chatSendButton.remove();chatSendButton=null;return;}if(chatSendParent){if(chatSendNextSibling&&chatSendNextSibling.parentNode===chatSendParent)chatSendParent.insertBefore(chatSendButton,chatSendNextSibling);else chatSendParent.appendChild(chatSendButton);}if(chatSendStyle===null)chatSendButton.removeAttribute("style");else chatSendButton.setAttribute("style",chatSendStyle);const glyph=chatSendButton.querySelector(".sendGlyph");if(glyph){if(chatSendGlyphStyle===null)glyph.removeAttribute("style");else glyph.setAttribute("style",chatSendGlyphStyle);}if(chatSendLabel===null)chatSendButton.removeAttribute("aria-label");else chatSendButton.setAttribute("aria-label",chatSendLabel);if(chatSendTitle===null)chatSendButton.removeAttribute("title");else chatSendButton.setAttribute("title",chatSendTitle);chatSendButton.disabled=chatSendDisabled;chatSendButton=null;chatSendParent=null;chatSendNextSibling=null;chatSendStyle=null;chatSendGlyphStyle=null;chatSendLabel=null;chatSendTitle=null;}
 function clearCropEditor(){if(cropMoveHandler)window.removeEventListener("pointermove",cropMoveHandler);if(cropUpHandler)window.removeEventListener("pointerup",cropUpHandler);if(cropResizeHandler)window.removeEventListener("resize",cropResizeHandler);cropMoveHandler=null;cropUpHandler=null;cropResizeHandler=null;if(cropFrame){cropFrame.remove();cropFrame=null;}cropBounds=null;cropDrag=null;cropRect={left:0,top:0,right:1,bottom:1};cropChanged=false;}
 function clearPendingPhoto(){previewVideoFrame?.remove();previewVideoFrame=null;$('klkScanPages')?.remove();documentCleanPreview?.remove();documentCleanPreview=null;documentCropConfirmed=false;documentQuad=null;documentScanBusy=false;documentScanHint=null;restoreChatSendButton();clearCropEditor();if(pendingPhotoUrl)URL.revokeObjectURL(pendingPhotoUrl);pendingPhotoUrl=null;pendingPhoto=null;pendingSeconds=null;pendingPhotoIsImage=false;photoRotation=0;editFilterIndex=0;mediaSending=false;if(previewImage){if(previewImage.tagName==="VIDEO")previewImage.pause();previewImage.remove();previewImage=null;}if(previewActions){previewActions.remove();previewActions=null;}if(previewDock){previewDock.remove();previewDock=null;}overlay?.classList.remove('klkReview');if(video)video.style.display="";if(overlay){const controls=$("klkCameraBottom"),modes=$("klkCameraModes"),top=$("klkCameraTop"),statusBar=$("klkCameraStatus"),timerLabel=$("klkCameraTimer");if(controls)controls.style.display="";if(modes)modes.style.display="";if(top)top.style.display="";if(statusBar){statusBar.style.display="";statusBar.style.bottom="232px";}if(timerLabel)timerLabel.style.display="";$("klkCameraStage").style.marginTop="48px";}}
 function close(){cancelHold();recordPending=null;const oldRecorder=recorder;recorder=null;if(oldRecorder&&oldRecorder.state!=="inactive"){try{oldRecorder.stop();}catch(e){}}recordAudioStream?.getTracks().forEach(t=>t.stop());recordAudioStream=null;for(const p of scanPages)URL.revokeObjectURL(p.thumb);scanPages=[];scanPageIndex=-1;autoCapture=true;++cameraRequest;cameraBusy=false;captureBusy=false;clearPendingPhoto();if(recorder&&recorder.state!=="inactive"){try{recorder.stop();}catch(e){}}if(timer){clearInterval(timer);timer=null;}stopStream();if(overlay){overlay.remove();overlay=null;}document.body.style.overflow="";mode="photo";}
 function build(){
  if(overlay)return;
  overlay=document.createElement("section");overlay.id="klkChatCamera";overlay.setAttribute("role","dialog");overlay.setAttribute("aria-modal","true");overlay.setAttribute("aria-label","Cámara del chat");
  overlay.innerHTML='<style>#klkChatCamera.klkNoteMode:not(.klkReview) #klkCameraPreview{inset:0;margin:auto;width:min(76vw, 54dvh, 340px);height:min(76vw, 54dvh, 340px);border-radius:50%;clip-path:circle(50%);object-fit:cover}\n#klkChatCamera{position:fixed;inset:0;z-index:30000;background:#000;color:#fff;display:flex;flex-direction:column;font:15px system-ui,-apple-system,sans-serif;padding:env(safe-area-inset-top) 0 env(safe-area-inset-bottom);overflow:hidden}\n#klkChatCamera *{box-sizing:border-box}\n#klkChatCamera.klkReview{background:#111!important;gap:0}\n#klkChatCamera.klkReview #klkCameraStage{margin:0!important;flex:1 1 0!important;min-height:0!important;width:100%;background:#111}\n#klkChatCamera.klkReview #klkCameraStage>img,#klkChatCamera.klkReview #klkCameraStage>video:not(#klkCameraPreview){background:#111!important}\n#klkChatCamera.klkReview #klkReviewDock #send{position:static!important;inset:auto!important;display:grid!important;place-items:center!important;min-height:54px!important;max-height:54px!important;width:54px!important;height:54px!important;margin:0!important;background:#fff!important;color:#111!important;transform:none!important;border-radius:50%!important}\n#klkChatCamera.klkReview #klkCameraStatus{z-index:12;bottom:calc(72px + env(safe-area-inset-bottom,0px))!important}\n#klkCameraTop{position:absolute;z-index:5;left:0;right:0;top:42px;display:flex;align-items:center;justify-content:space-between;padding:0 22px;pointer-events:none}\n#klkCameraTop strong{display:none}\n#klkCameraTop button,#klkCameraBottom button{pointer-events:auto;border:0;color:#fff;background:#1119;border-radius:50%;width:54px;height:54px;font-size:29px;display:grid;place-items:center;backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px)}\n#klkCameraTop button:disabled{opacity:.35}\n#klkCameraStage{position:relative;flex:1;min-height:0;display:grid;place-items:center;background:#111;overflow:hidden;margin-top:48px;margin-bottom:0}\n#klkCameraPreview{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;filter:none;visibility:hidden;pointer-events:none;background:#111}#klkChatCamera.klkCameraReady #klkCameraPreview{visibility:visible}#klkCameraPreview::-webkit-media-controls{display:none!important}#klkCameraPreview::-webkit-media-controls-start-playback-button{display:none!important}#klkCameraShutter{touch-action:none;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent}#klkCameraShutter.klkCapturing{opacity:.75;transform:scale(.94)}\n#klkCameraBottom{position:absolute;z-index:6;left:0;right:0;bottom:126px;display:flex;align-items:center;justify-content:space-between;padding:0 22px;gap:10px;pointer-events:none}\n#klkCameraBottom button{width:62px;height:62px;font-size:28px}\n#klkCameraGallery{order:0}\n#klkCameraShutter{order:2;width:88px!important;height:88px!important;background:#fff!important;border:6px solid #aaa!important;border-radius:50%!important;box-shadow:0 0 0 4px #fff!important;color:#111!important;margin:0 auto}\n#klkCameraShutter.recording{background:#e53935!important;border-radius:22px!important}\n#klkCameraSwitch{order:2}\n#klkCameraThumb{display:none}\n#klkCameraStatus{position:absolute;z-index:4;left:0;right:0;bottom:232px;min-height:18px;text-align:center;font-size:11px;color:#fff;padding:0 10px;text-shadow:0 1px 4px #000;pointer-events:none}\n#klkCameraTimer{position:absolute;z-index:4;top:20px;left:50%;transform:translateX(-50%);background:#d22;border-radius:16px;padding:6px 12px;font-size:13px;display:none}\n#klkCameraTimer.on{display:block}\n#klkCameraModes{flex:0 0 112px;display:flex;justify-content:center;align-items:center;gap:18px;padding:8px 8px 18px;background:#000;z-index:5}\n#klkCameraModes button{border:0;background:transparent;color:#fff;font-size:16px;font-weight:500;padding:10px 14px;border-radius:28px;line-height:1.2;white-space:nowrap}\n#klkCameraModes button.active{background:#292929;font-weight:600;padding:12px 18px}\n#klkCameraFiles{display:none}\n#klkCameraModes{gap:4px}#klkCameraModes button,#klkCameraModes button.active{padding:10px 8px;font-size:clamp(11px,3.6vw,15px)}\n#klkDocumentGuide{display:none;position:absolute;inset:16% 11% 29%;border:2px solid #fff;border-radius:10px;box-shadow:0 0 0 999px #0005;z-index:3;pointer-events:none}#klkDocumentGuide span{position:absolute;bottom:100%;left:0;right:0;text-align:center;padding:10px 0;font-size:12px;text-shadow:0 1px 4px #000}#klkChatCamera.klkDocument:not(.klkReview) #klkDocumentGuide{display:block}#klkChatCamera.klkDocument #klkCameraPreview{object-fit:contain}\n#klkLiveDocumentSvg,#klkDocumentLiveFilters{display:none}#klkChatCamera.klkDocument:not(.klkReview) #klkLiveDocumentSvg{display:block;position:absolute;inset:0;width:100%;height:100%;z-index:4;pointer-events:none}#klkChatCamera.klkDocument:not(.klkReview) #klkDocumentLiveFilters{display:flex;position:absolute;top:12px;left:50%;transform:translateX(-50%);z-index:5;gap:2px;padding:4px;border:1px solid #ffffff70;border-radius:12px;background:#17171770;white-space:nowrap}#klkDocumentLiveFilters button{padding:7px 10px;border:0;border-radius:8px;background:transparent;color:white;font-size:13px;min-width:0;min-height:0}#klkDocumentLiveFilters button[aria-pressed="true"]{background:white;color:#111}#klkChatCamera.klkDocument #klkCameraShutter{box-shadow:none!important;border:2px solid white!important}#klkChatCamera.klkDocument #klkCameraModes button.active{color:#ffd43b;background:transparent}\n@media(max-width:380px){#klkCameraTop{padding:0 18px}#klkCameraBottom{padding:0 16px;bottom:122px}#klkCameraBottom button{width:56px;height:56px}#klkCameraShutter{width:82px!important;height:82px!important}#klkCameraModes{gap:8px;flex-basis:106px}#klkCameraModes button{font-size:14px;padding:9px 10px}#klkCameraModes button.active{padding:10px 14px}}\n@media(max-height:650px){#klkCameraTop{top:12px}#klkCameraBottom{bottom:104px}#klkCameraModes{flex-basis:90px}}\n#klkChatCamera.klkDocument{background:#171322}#klkChatCamera.klkDocument #klkCameraModes{background:#171322;flex-basis:104px;align-items:flex-end}#klkChatCamera.klkDocument #klkCameraModes button.active{color:#d6bfff;background:#b48cff25}#klkChatCamera.klkDocument #klkCameraShutter{background:#e7d9ff!important;border:4px solid #aa86eb!important}#klkChatCamera.klkDocument #klkCameraBottom{bottom:118px}#klkChatCamera.klkDocument #klkCameraSwitch{visibility:hidden}#klkChatCamera.klkDocument #klkDocumentGuide{border-color:#cbb2ff}#klkScanControl{display:none}#klkChatCamera.klkDocument:not(.klkReview) #klkScanControl{position:absolute;z-index:8;bottom:64px;left:0;right:0;display:flex;justify-content:center;gap:8px;pointer-events:none}#klkScanControl button,#klkScanPages button{border:1px solid #bca2ed66;border-radius:14px;color:#f4edff;background:#312440;padding:9px 12px;font:600 12px system-ui;pointer-events:auto}#klkScanControl button[aria-pressed=true]{background:#d6bfff;color:#241834}#klkScanLiveHint{display:none}#klkChatCamera.klkDocument:not(.klkReview) #klkScanLiveHint{display:block;position:absolute;top:58px;left:12px;right:12px;z-index:6;text-align:center;color:#fff;text-shadow:0 1px 4px #000;font-size:13px;pointer-events:none}#klkScanPages{flex:0 0 auto;z-index:10;background:#21192e;padding:8px 12px;display:grid;gap:8px}#klkScanPages .scanThumbs{display:flex;gap:8px;overflow-x:auto;min-height:58px}#klkScanPages .scanThumbs button{position:relative;padding:3px;flex:0 0 48px;height:58px}#klkScanPages .scanThumbs img{width:100%;height:100%;object-fit:cover;border-radius:8px}#klkScanPages .scanThumbs span{position:absolute;bottom:2px;right:2px;background:#171322;color:#fff;border-radius:6px;padding:2px 4px}#klkScanPages .scanThumbs button[aria-current=true]{border:2px solid #d6bfff}#klkScanPages .scanPageActions{display:flex;justify-content:space-between;gap:6px}#klkScanPages .scanPageActions button{flex:1}#klkChatCamera.klkDocument.klkReview #klkReviewDock{background:#21192e!important}#klkDocumentSend{background:#d6bfff!important;color:#241834!important}#klkChatCamera.klkDocument.klkReview #klkCameraStage{background:#171322!important}</style>\n<div id="klkCameraTop"><button type="button" id="klkCameraClose" aria-label="Cerrar cámara">×</button><strong>KLK · Cámara</strong><button type="button" id="klkCameraFlash" aria-label="Activar flash">ϟ̸</button></div>\n<div id="klkCameraStage"><video id="klkCameraPreview" autoplay muted playsinline></video><span id="klkCameraTimer"></span><div id="klkDocumentGuide"><span>Encuadra el documento y toma la foto</span></div><svg id="klkLiveDocumentSvg" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"><polygon id="klkLiveDocumentOutline" fill="#b48cff28" stroke="#cbb2ff" stroke-width="2.5" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg><div id="klkDocumentLiveFilters" role="group" aria-label="Filtro del documento"><button type="button" data-filter="2" aria-pressed="true">Original</button><button type="button" data-filter="1" aria-pressed="false">B/N</button><button type="button" data-filter="0" aria-pressed="false">Mejorado</button></div></div>\n<div id="klkCameraStatus" role="status">Iniciando cámara…</div>\n<div id="klkCameraBottom"><button type="button" id="klkCameraGallery" aria-label="Abrir galería">▧</button><img id="klkCameraThumb" alt="Última captura" hidden><button type="button" id="klkCameraShutter" aria-label="Capturar"></button><button type="button" id="klkCameraSwitch" aria-label="Cambiar cámara"><svg width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h4l2-2h4l2 2h4a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z"/><path d="M8 13a4 4 0 0 1 7-2l1 1m0-3v3h-3m3 2a4 4 0 0 1-7 2l-1-1m0 3v-3h3"/></svg></button><input id="klkCameraFiles" type="file" accept="image/*,video/*" multiple hidden></div><div id="klkScanLiveHint" role="status">Encuadra las cuatro esquinas</div><div id="klkScanControl"><button type="button" id="klkScanManual" aria-pressed="false">Manual</button><button type="button" id="klkScanAuto" aria-pressed="true">Automático</button><button type="button" id="klkScanFinish" hidden>Revisar páginas</button></div>\n<nav id="klkCameraModes" aria-label="Modo de cámara"><button type="button" data-mode="video">Vídeo</button><button type="button" data-mode="photo" class="active">Foto</button><button type="button" data-mode="note">Nota de video</button><button type="button" data-mode="document">Documento</button></nav>';
  document.body.appendChild(overlay);document.body.style.overflow="hidden";video=$("klkCameraPreview");video.muted=true;video.defaultMuted=true;video.playsInline=true;video.controls=false;video.disablePictureInPicture=true;
  $("klkCameraClose").onclick=()=>{if(scanPages.length&&!window.confirm("¿Descartar las páginas escaneadas?"))return;close();};$("klkScanManual").onclick=()=>setScanAuto(false);$("klkScanAuto").onclick=()=>setScanAuto(true);$("klkScanFinish").onclick=()=>{if(captureBusy||!scanPages.length)return;openScanPage(scanPages.length-1);};$("klkCameraSwitch").onclick=switchCamera;$("klkCameraFlash").onclick=toggleFlash;bindShutter($("klkCameraShutter"));$("klkCameraGallery").onclick=()=>{if(!recorder&&!recordPending&&holdPointer===null&&!captureBusy)$("klkCameraFiles").click();};
  $("klkCameraFiles").onchange=e=>{const files=Array.from(e.target.files||[]);e.target.value="";if(!files.length)return;if(documentMode()){if(!isPhotoFile(files[0]))status("No se puede escanear un video. Selecciona una foto.");else showReview(files[0]);return;}if(files.length>1){if(typeof window.klkReviewMediaBatch!=="function"){status("No se pudo abrir la selección múltiple. Actualiza KLK.");return;}if(window.klkReviewMediaBatch(files)){close();}return;}showReview(files[0]);};
  overlay.querySelectorAll("[data-mode]").forEach(b=>b.onclick=()=>setMode(b.dataset.mode));$("klkDocumentLiveFilters").querySelectorAll("button").forEach(b=>b.onclick=()=>applyLiveDocumentFilter(Number(b.dataset.filter)));
 }
 async function startStream(){
  const request=++cameraRequest;
  if(cameraBusy){stopStream();}
  stopStream();
  if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia){status("Tu navegador no permite abrir la cámara. Usa Chrome actualizado.");return;}
  cameraBusy=true;status("Iniciando cámara…");
  try{
   const wantsAudio=!stillMode();
   const constraints={audio:wantsAudio?{echoCancellation:true,noiseSuppression:true,autoGainControl:true}:false,video:{facingMode:{ideal:facing},width:{ideal:documentMode()?3264:1280},height:{ideal:documentMode()?2448:720},frameRate:{ideal:documentMode()?15:30,max:30}}};
   const next=await cameraDeadline(navigator.mediaDevices.getUserMedia(constraints),10000,late=>late.getTracks().forEach(t=>t.stop()));
   if(request!==cameraRequest||!overlay){next.getTracks().forEach(t=>t.stop());return;}
   const actual=next.getVideoTracks()[0]?.getSettings?.().facingMode;if(actual&&actual!==facing){next.getTracks().forEach(t=>t.stop());throw Error("No se pudo seleccionar la lente solicitada.");}stream=next;const preview=video;preview.srcObject=next;preview.style.transform=facing==="user"?"scaleX(-1)":"none";
   const ready=()=>{if(request!==cameraRequest||stream!==next||!overlay||preview.readyState<2||!preview.videoWidth)return;overlay.classList.add("klkCameraReady");status("Cámara lista");if(queuedShutter){queuedShutter=false;cameraBusy=false;void shutter();}};
   preview.addEventListener("loadeddata",ready,{once:true});preview.addEventListener("playing",ready,{once:true});
   await cameraDeadline(preview.play(),5000);if(request!==cameraRequest||stream!==next||!overlay)return;ready();watchCamera(next,preview,request);
   const track=stream.getVideoTracks()[0],caps=track&&track.getCapabilities?track.getCapabilities():{};
   if(track&&track.applyConstraints){
    const advanced={};
    if(caps.focusMode&&caps.focusMode.includes("continuous"))advanced.focusMode="continuous";
    if(caps.exposureMode&&caps.exposureMode.includes("continuous"))advanced.exposureMode="continuous";
    if(caps.whiteBalanceMode&&caps.whiteBalanceMode.includes("continuous"))advanced.whiteBalanceMode="continuous";
    if(caps.imageStabilization)advanced.imageStabilization=true;
    if(Object.keys(advanced).length)void track.applyConstraints({advanced:[advanced]}).catch(()=>{});
   }
   if(request!==cameraRequest||!overlay)return;$("klkCameraFlash").disabled=!caps.torch;status("Cámara lista");applyLiveDocumentFilter(liveFilter);if(documentMode())void startLiveDocumentScan();
  }catch(e){
   if(request===cameraRequest){stopStream();status(e.name==="NotAllowedError"?"Permite el acceso a la cámara y al micrófono.":e.name==="NotFoundError"?"No se encontró una cámara disponible.":"No se pudo iniciar la cámara: "+(e.message||"comprueba los permisos."));}
  }finally{if(request===cameraRequest)cameraBusy=false;}
 }
 async function switchCamera(){if(captureBusy||cameraBusy||pendingPhoto||recorder||recordPending||holdPointer!==null)return;const current=overlay,button=$("klkCameraSwitch"),previous=facing;if(!button)return;button.disabled=true;button.setAttribute("aria-busy","true");facing=facing==="environment"?"user":"environment";try{await startStream();if(overlay===current&&(!stream||!overlay.classList.contains("klkCameraReady"))){facing=previous;await startStream();}}finally{if(overlay===current){button.disabled=false;button.removeAttribute("aria-busy");}}}
 async function toggleFlash(){const track=stream&&stream.getVideoTracks()[0];if(!track||!track.getCapabilities||!track.getCapabilities().torch){status("El flash no está disponible en este dispositivo.");return;}try{torchOn=!torchOn;await track.applyConstraints({advanced:[{torch:torchOn}]});$("klkCameraFlash").textContent=torchOn?"ϟ":"ϟ̸";}catch(e){torchOn=false;status("No se pudo cambiar el flash.");}}
 async function setMode(next){if(documentMode()&&next!=="document"&&scanPages.length){status("Revisa las páginas antes de cambiar de modo.");return;}if(captureBusy||cameraBusy||mediaSending||recorder||recordPending||holdPointer!==null||mode===next)return;mode=next;overlay.classList.toggle("klkNoteMode",mode==="note");overlay.classList.toggle("klkDocument",documentMode());$("klkCameraFiles").accept=documentMode()?"image/*":"image/*,video/*";$("klkCameraFiles").multiple=!documentMode();if(documentMode()){facing="environment";liveFilter=2;refreshScanCapture();}overlay.querySelectorAll("[data-mode]").forEach(b=>b.classList.toggle("active",b.dataset.mode===mode));$("klkCameraShutter").classList.remove("recording");$("klkCameraShutter").setAttribute("aria-label",documentMode()?"Escanear documento":stillMode()?"Toca para foto, mantén para video":"Iniciar grabación");await startStream();status(documentMode()?"Modo Documento":mode==="photo"?"Modo Foto":mode==="video"?"Modo Vídeo":"Nota de video · máximo 60 segundos");}
 function cancelHold(){clearTimeout(holdTimer);holdTimer=null;holdPointer=null;if(holdAttempt)holdAttempt.released=true;holdAttempt=null;}
 function bindShutter(button){
  button.setAttribute("aria-label","Toca para foto, mantén para video");
  button.addEventListener("contextmenu",e=>e.preventDefault());
  button.addEventListener("pointerdown",e=>{
   if(mode!=="photo"||!e.isPrimary||e.button!==0||holdPointer!==null||pendingPhoto||captureBusy||recorder||recordPending)return;
   e.preventDefault();holdPointer=e.pointerId;const attempt={released:false,long:false};holdAttempt=attempt;
   try{button.setPointerCapture(e.pointerId);}catch(e){}
   holdTimer=setTimeout(()=>{holdTimer=null;if(holdAttempt!==attempt||!overlay)return;attempt.long=true;void beginRecording(attempt);},350);
  });
  const finish=(e,cancelled)=>{
   if(holdPointer!==e.pointerId)return;
   e.preventDefault();const attempt=holdAttempt;cancelHold();
   if(!attempt)return;
   if(attempt.long){if(recorder?.state==="recording")recorder.stop();}
   else if(!cancelled)void shutter();
  };
  button.addEventListener("pointerup",e=>finish(e,false));
  button.addEventListener("pointercancel",e=>finish(e,true));
  button.addEventListener("lostpointercapture",e=>finish(e,true));
  button.addEventListener("click",e=>{if(mode==="photo"&&(e.detail!==0||e.pointerType))return;if(holdPointer!==null||recordPending)return;void shutter();});
 }
 async function shutter(){
  if(pendingPhoto||captureBusy||recordPending)return;
  if(recorder){if(recorder.state==="recording")recorder.stop();return;}
  if(!stream||video.readyState<2||!video.videoWidth){if(!cameraBusy&&!stream){const opening=startStream();queuedShutter=true;await opening;}else queuedShutter=true;status("Preparando cámara…");return;}
  if(stillMode()){void capturePhoto();return;}
  await beginRecording();
 }
 async function beginRecording(attempt=null){
  if(!overlay||pendingPhoto||captureBusy||recorder||recordPending||attempt?.released)return;
  if(!stream||video.readyState<2||!video.videoWidth){status("La cámara todavía no está lista. Intenta de nuevo.");return;}
  if(!window.MediaRecorder){status("Este navegador no permite grabar video.");return;}
  const session=overlay,source=stream,kind=mode,request={};recordPending=request;
  let mic=null,current=null;
  try{
   let tracks=source.getTracks();
   if(!source.getAudioTracks().length){
    mic=await cameraDeadline(navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true,sampleRate:{ideal:48000}},video:false}),10000,late=>late.getTracks().forEach(t=>t.stop()));
    if(overlay!==session||stream!==source||recordPending!==request||attempt?.released){mic.getTracks().forEach(t=>t.stop());return;}
    tracks=[...source.getVideoTracks(),...mic.getAudioTracks()];
   }
   if(overlay!==session||stream!==source||recordPending!==request||attempt?.released){mic?.getTracks().forEach(t=>t.stop());return;}
   const mime=["video/mp4;codecs=avc1.42E01E,mp4a.40.2","video/mp4","video/webm;codecs=vp8,opus","video/webm;codecs=vp9,opus","video/webm"].find(x=>MediaRecorder.isTypeSupported(x));
   const opts={videoBitsPerSecond:1500000,audioBitsPerSecond:128000};if(mime)opts.mimeType=mime;
   current=new MediaRecorder(new MediaStream(tracks),opts);recorder=current;recordAudioStream=mic;
   const parts=[];let bytes=0,failed=false,started=0;
   current.ondataavailable=e=>{if(e.data?.size){parts.push(e.data);bytes+=e.data.size;if(bytes>=18*1024*1024&&current.state==="recording")current.stop();}};
   current.onerror=()=>{failed=true;if(overlay===session)status("No se pudo completar la grabación.");if(current.state==="recording")current.stop();};
   current.onstop=()=>{
    mic?.getTracks().forEach(t=>t.stop());
    if(recorder!==current||overlay!==session)return;
    recorder=null;recordAudioStream=null;if(timer){clearInterval(timer);timer=null;}
    $("klkCameraShutter")?.classList.remove("recording");$("klkCameraTimer")?.classList.remove("on");
    const type=(current.mimeType||parts[0]?.type||"video/webm").split(";")[0],blob=new Blob(parts,{type});
    if(failed||!blob.size||blob.size>20*1024*1024){status("No se pudo preparar el video. Intenta grabar de nuevo.");return;}
    const seconds=Math.max(1,Math.round((Date.now()-started)/1000)),ext=type.startsWith("video/mp4")?"mp4":"webm";
    showReview(new File([blob],(kind==="note"?"nota-video-":"video-")+Date.now()+"."+ext,{type,lastModified:Date.now()}),seconds);
   };
   current.start(250);started=Date.now();$("klkCameraShutter").classList.add("recording");$("klkCameraTimer").classList.add("on");$("klkCameraTimer").textContent="● 00:00";
   timer=setInterval(()=>{const sec=Math.floor((Date.now()-started)/1000);if(overlay!==session||recorder!==current)return;$("klkCameraTimer").textContent="● "+String(Math.floor(sec/60)).padStart(2,"0")+":"+String(sec%60).padStart(2,"0");if((kind==="note"?sec>=60:sec>=90)&&current.state==="recording")current.stop();},250);
  }catch(e){mic?.getTracks().forEach(t=>t.stop());if(recorder===current)recorder=null;if(recordAudioStream===mic)recordAudioStream=null;if(overlay===session)status("No se pudo iniciar la grabación: "+(e.message||"comprueba el micrófono"));}
  finally{if(recordPending===request)recordPending=null;}
 }
 async function capturePhoto(){
  if(pendingPhoto||captureBusy)return;
  const w=video.videoWidth,h=video.videoHeight;
  if(!w||!h){status("La cámara todavía está enfocando. Inténtalo de nuevo.");return;}
  try{
   captureBusy=true;$("klkCameraShutter").classList.add("klkCapturing");const activeOverlay=overlay,documentCapture=documentMode(),activeStream=stream;
   const captureQuad=documentCapture&&liveQuad&&Date.now()-liveQuadAt<900?liveQuad.map(p=>({...p})):null;
   if(documentCapture&&!captureQuad&&autoCapture&&typeof window.ImageCapture==="function"){
    let timer;
    try{
     const track=activeStream?.getVideoTracks()[0];
     const blob=await Promise.race([new window.ImageCapture(track).takePhoto(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error("Captura no disponible")),700);})]);
     if(!overlay||overlay!==activeOverlay||stream!==activeStream)return;
     if(blob?.size){captureBusy=false;$("klkCameraShutter")?.classList.remove("klkCapturing");showReview(new File([blob],"klk-documento-"+Date.now()+".jpg",{type:blob.type||"image/jpeg",lastModified:Date.now()}));return;}
    }catch(e){}finally{clearTimeout(timer);}
   }
   if(!overlay||overlay!==activeOverlay||stream!==activeStream){captureBusy=false;return;}
   const canvas=document.createElement("canvas");canvas.width=w;canvas.height=h;
   const ctx=canvas.getContext("2d");if(!ctx)throw new Error("No se pudo preparar la fotografía.");
   ctx.filter=documentCapture?"none":filters[filterIndex];
   ctx.drawImage(video,0,0,w,h);
   canvas.toBlob(blob=>{
    if(!overlay||overlay!==activeOverlay||stream!==activeStream)return;captureBusy=false;$("klkCameraShutter")?.classList.remove("klkCapturing");
    if(!blob){status("No se pudo capturar la foto.");return;}
    showReview(new File([blob],(documentCapture?"klk-documento-":"klk-foto-")+Date.now()+".jpg",{type:"image/jpeg",lastModified:Date.now()}),null,captureQuad);
   },"image/jpeg",documentCapture ? .97 : .92);
  }catch(e){captureBusy=false;$("klkCameraShutter")?.classList.remove("klkCapturing");status("No se pudo capturar la foto: "+(e.message||"error"));}
}
 function showReview(file,seconds=null,captureQuad=null,saved=null){
  if(!overlay||!file)return;if(!documentMode()&&mode!=="note"&&typeof window.klkOpenSharedChatEditor==="function"){const scope=window.klkStickerScope?.();if(scope?.uid&&scope?.chat){const sameChat=()=>{const now=window.klkStickerScope?.();return now?.uid===scope.uid&&now?.chat===scope.chat};const accepted=window.klkOpenSharedChatEditor(file,{cancel:message=>{if(sameChat()){window.klkOpenChatCamera();if(message)status(message);}},send:async(outgoing,caption,duration)=>{if(!sameChat())throw Error("La conversación cambió. No se envió el archivo.");const id=await window.uploadMedia(outgoing,isPhotoFile(outgoing)?"image":"file",duration??seconds,{caption});if(!id)throw Error("No se pudo enviar el archivo.");}});if(accepted){close();return;}}}clearPendingPhoto();if(documentMode()&&!saved)scanPageIndex=scanPages.length;pendingPhoto=file;pendingSeconds=seconds;pendingPhotoIsImage=isPhotoFile(file);pendingPhotoUrl=URL.createObjectURL(file);photoRotation=0;editFilterIndex=0;stopStream();video.style.display="none";overlay.classList.add("klkReview");
  const isPhoto=pendingPhotoIsImage,isDocument=documentMode()&&isPhoto;documentFormat="pdf";documentFilterIndex=isDocument?(saved?saved.filter:liveFilter):0;documentScanBusy=isDocument;if(isDocument)documentQuad=initialDocumentQuad();previewImage=document.createElement(isPhoto?"img":"video");previewImage.onload=()=>{const cropButton=previewActions&&previewActions.querySelector('[aria-label="Recortar foto"]');if(cropButton){cropButton.disabled=false;if(isDocument){if(saved){photoRotation=saved.rotation;documentQuad=saved.quad.map(p=>({...p}));documentCropConfirmed=true;applyRotationPreview();void showCleanDocumentPreview(cropButton).finally(()=>{if(pendingPhoto===file){documentScanBusy=false;if(chatSendButton)chatSendButton.disabled=false;}});}else void autoFrameDocument(previewImage,cropButton,captureQuad);}}if(cropFrame)updateCropFrame();};if(isDocument){previewImage.style.filter=documentFilters[documentFilterIndex];previewImage.onerror=()=>{documentScanBusy=false;if(chatSendButton)chatSendButton.disabled=true;if(documentScanHint)documentScanHint.textContent="No se pudo leer la imagen";};}previewImage.src=pendingPhotoUrl;previewImage.alt=isPhoto?"Vista previa de la foto":"Vista previa del video";previewImage.setAttribute("playsinline","");
  if(!isPhoto){previewImage.controls=false;previewImage.preload="auto";previewImage.addEventListener("error",()=>{if(pendingPhoto===file&&chatSendButton)chatSendButton.disabled=true;});}
  Object.assign(previewImage.style,{position:"absolute",inset:"0",width:"100%",height:"100%",objectFit:"contain",background:"#000",zIndex:"3"});if(isPhoto)$("klkCameraStage").appendChild(previewImage);else{previewVideoFrame=prepareVideoFrame(previewImage,true,isVideoNote(file.name));$("klkCameraStage").appendChild(previewVideoFrame);}
  const top=$("klkCameraTop"),statusBar=$("klkCameraStatus"),timerLabel=$("klkCameraTimer");
  if(top)top.style.display="none";if(statusBar)statusBar.style.display="none";if(timerLabel)timerLabel.style.display="none";
  $("klkCameraStage").style.marginTop="0";$("klkCameraBottom").style.display="none";$("klkCameraModes").style.display="none";
  previewActions=document.createElement("div");if(!isDocument)previewActions.className="klkLilaReviewTools";Object.assign(previewActions.style,{position:"relative",zIndex:"9",display:"flex",alignItems:"center",justifyContent:"space-between",padding:"5px 12px",flex:"0 0 auto",minHeight:"54px",pointerEvents:"none"});
  const back=document.createElement("button");back.type="button";back.textContent="×";back.title="Volver a cámara";back.setAttribute("aria-label","Volver a cámara");Object.assign(back.style,{pointerEvents:"auto",width:"46px",height:"46px",border:"0",borderRadius:"50%",background:"#111a",color:"#fff",fontSize:"30px"});back.onclick=async()=>{if(mediaSending||documentScanBusy)return;if(isDocument){if(!saveScanPage())return;await addScanPage();}else{clearPendingPhoto();await startStream();}};
  const tools=document.createElement("div");Object.assign(tools.style,{display:"flex",gap:"10px",pointerEvents:"auto"});
  if(isPhoto){
   const filter=document.createElement("button");filter.type="button";filter.textContent="✣";filter.title="Cambiar filtro";filter.setAttribute("aria-label","Cambiar filtro");
   const crop=document.createElement("button");crop.type="button";crop.textContent="⛶";crop.title="Recortar foto";crop.setAttribute("aria-label","Recortar foto");crop.setAttribute("aria-pressed","false");crop.disabled=!previewImage.naturalWidth;
   const rotate=document.createElement("button");rotate.type="button";rotate.innerHTML="<svg width=\"23\" height=\"23\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.9\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><rect x=\"4\" y=\"10\" width=\"10\" height=\"10\" rx=\"2\" transform=\"rotate(-15 9 15)\"/><path d=\"M10 4h5a5 5 0 0 1 5 5v2m-3-3 3 3 3-3\"/></svg>";rotate.title="Girar foto";rotate.setAttribute("aria-label","Girar foto");
   for(const button of [filter,crop,rotate])Object.assign(button.style,{width:"46px",height:"46px",border:"0",borderRadius:"50%",background:"#111a",color:"#fff",fontSize:"24px"});
   filter.onclick=()=>{if(documentScanBusy||mediaSending)return;if(isDocument){documentFilterIndex=(documentFilterIndex+1)%documentFilters.length;previewImage.style.filter=documentFilters[documentFilterIndex];if(documentCleanPreview)void showCleanDocumentPreview(crop);filter.textContent=documentFilterIndex===1?"B/N":documentFilterIndex===2?"Original":"Mejorado";filter.title="Filtro: "+documentFilterNames[documentFilterIndex];filter.setAttribute("aria-label",filter.title);}else{editFilterIndex=(editFilterIndex+1)%filters.length;previewImage.style.filter=filters[editFilterIndex];filter.title="Filtro: "+filterNames[editFilterIndex];}};if(isDocument){filter.textContent=documentFilterIndex===1?"B/N":documentFilterIndex===2?"Original":"Mejorado";filter.style.fontSize="12px";filter.title="Filtro: "+documentFilterNames[documentFilterIndex];}
   crop.onclick=()=>{if(documentScanBusy||mediaSending)return;if(isDocument)void switchDocumentPreview(crop);else toggleCropEditor(crop,false);};
   rotate.onclick=()=>{if(documentScanBusy||mediaSending)return;photoRotation=(photoRotation+90)%360;if(documentQuad){const q=documentQuad;documentQuad=[q[3],q[0],q[1],q[2]].map(p=>({x:1-p.y,y:p.x}));}const{left,top,right,bottom}=cropRect;cropRect={left:1-bottom,top:left,right:1-top,bottom:right};applyRotationPreview();if(documentCleanPreview)void showCleanDocumentPreview(crop);};tools.append(crop,rotate,filter);
   if(!isDocument){const chips=document.createElement("div");chips.className="klkChatFilterChips";chips.setAttribute("role","group");chips.setAttribute("aria-label","Filtros de foto");chips.style.cssText="display:flex;gap:6px;overflow-x:auto;padding:6px 10px;flex:0 0 auto;background:#241a33;scrollbar-width:none";
   const sync=()=>{for(const chip of chips.children){const selected=Number(chip.dataset.value)===editFilterIndex;chip.setAttribute("aria-pressed",String(selected));chip.style.background=selected?"#8353ce":"#332645";}};
   for(const [i,name] of filterNames.entries()){const chip=document.createElement("button");chip.type="button";chip.dataset.value=String(i);chip.textContent=name;chip.style.cssText="flex:none;margin:0;padding:8px 12px;min-height:40px;border-radius:18px;border:1px solid #c5a7f35e;color:#fff;touch-action:manipulation;transition:none";chip.onclick=()=>{if(mediaSending||!previewImage)return;editFilterIndex=i;previewImage.style.filter=filters[i];sync()};chips.appendChild(chip)}
   filter.onclick=()=>{chips.hidden=!chips.hidden;chips.style.display=chips.hidden?"none":"flex";filter.setAttribute("aria-pressed",String(!chips.hidden))};filter.setAttribute("aria-pressed","false");chips.hidden=true;chips.style.display="none";sync();overlay.appendChild(chips);const oldRemove=previewActions.remove.bind(previewActions);previewActions.remove=()=>{chips.remove();oldRemove()};}

  }
  if(!isPhoto){const filter=document.createElement("button");filter.type="button";filter.textContent="✣";filter.title="Filtros de video";filter.setAttribute("aria-label","Filtros de video");filter.setAttribute("aria-pressed","false");filter.style.cssText="width:46px;height:46px;font-size:24px;pointer-events:auto";const chips=document.createElement("div");chips.className="klkChatFilterChips";chips.hidden=true;chips.style.cssText="display:none;gap:6px;overflow-x:auto;padding:6px 10px;background:#241a33;scrollbar-width:none";chips.setAttribute("role","group");chips.setAttribute("aria-label","Filtros de video");for(const [i,name] of filterNames.entries()){const chip=document.createElement("button");chip.type="button";chip.textContent=name;chip.setAttribute("aria-pressed",String(i===0));chip.style.cssText="flex:none;padding:8px 12px;min-height:40px;border-radius:18px;background:#332645;color:#fff;border:1px solid #c5a7f35e";chip.onclick=()=>{if(mediaSending||!previewImage)return;editFilterIndex=i;previewImage.style.filter=filters[i];for(const [j,b] of Array.from(chips.children).entries())b.setAttribute("aria-pressed",String(i===j));};chips.appendChild(chip);}filter.onclick=()=>{if(mediaSending)return;chips.hidden=!chips.hidden;chips.style.display=chips.hidden?"none":"flex";filter.setAttribute("aria-pressed",String(!chips.hidden));};tools.append(filter);overlay.appendChild(chips);const oldRemove=previewActions.remove.bind(previewActions);previewActions.remove=()=>{chips.remove();oldRemove()};}
  if(!isDocument){const style=document.createElement("style");style.textContent=`#klkChatCamera.klkReview:not(.klkDocument) #klkCameraStage{position:absolute!important;inset:0!important;width:100%!important;height:100%!important;background:#09060d!important}#klkChatCamera.klkReview:not(.klkDocument) .klkLilaReviewTools{position:absolute!important;top:calc(6px + env(safe-area-inset-top,0px));left:0;right:0;padding:6px 12px!important}#klkChatCamera.klkReview:not(.klkDocument) .klkLilaReviewTools button{border-radius:50%!important;background:linear-gradient(145deg,#34234be8,#160c26c9)!important;border:1px solid #b18ae78c!important;color:#f3eaff!important;box-shadow:0 2px 8px #5c22994d}#klkChatCamera.klkReview:not(.klkDocument) .klkChatFilterChips{position:absolute;top:calc(66px + env(safe-area-inset-top,0px));right:8px;left:8px;z-index:11;border-radius:18px}#klkChatCamera.klkReview:not(.klkDocument) #klkReviewDock{position:absolute!important;bottom:env(safe-area-inset-bottom,0px);left:0;right:0;background:linear-gradient(transparent,#100a1de8)!important}#klkChatCamera.klkReview:not(.klkDocument) #klkReviewDock #send{background:linear-gradient(145deg,#b17bff,#6925cf)!important;color:white!important;border-radius:50%!important}`;previewActions.append(style);}
  previewActions.append(back);if(isDocument){documentScanHint=document.createElement("span");documentScanHint.textContent="Buscando bordes…";documentScanHint.style.cssText="font-size:11px;max-width:110px;text-align:center;color:#d8d8d8;pointer-events:none";previewActions.append(documentScanHint);}previewActions.append(tools);overlay.insertBefore(previewActions,$('klkCameraStage'));
  const dock=document.createElement("div");previewDock=dock;dock.id="klkReviewDock";Object.assign(dock.style,{position:"relative",zIndex:"10",display:"flex",justifyContent:"flex-end",alignItems:"center",padding:"6px 14px",flex:"0 0 auto",minHeight:"66px",background:"#111"});overlay.appendChild(dock);if(!isDocument){dock.style.background="#241a33";for(const button of previewActions.querySelectorAll("button")){Object.assign(button.style,{borderRadius:"14px",background:"#b69ae52b",color:"#f4eaff",border:"1px solid #c9adff55",touchAction:"manipulation",transition:"none"});}}
  if(isDocument){renderScanPages();dock.style.justifyContent="space-between";const format=document.createElement("div");format.style.cssText="display:flex;align-items:center;gap:6px";format.setAttribute("role","group");format.setAttribute("aria-label","Formato de documento");for(const [value,label] of (Math.max(scanPages.length,scanPageIndex+1)>1?[["pdf","PDF · "+Math.max(scanPages.length,scanPageIndex+1)+" páginas"]]:[["pdf","PDF"],["jpg","Foto JPG"]])){const b=document.createElement("button");b.type="button";b.textContent=label;b.dataset.format=value;b.setAttribute("aria-pressed",String(value===documentFormat));b.style.cssText="border:1px solid #666;border-radius:20px;padding:10px 13px;color:white;background:"+(value===documentFormat?"#6d35aa":"#252525");b.onclick=()=>{documentFormat=value;for(const x of format.querySelectorAll("button")){const active=x.dataset.format===value;x.style.background=active?"#6d35aa":"#252525";x.setAttribute("aria-pressed",String(active));}};format.appendChild(b);}dock.appendChild(format);}
  chatSendButton=document.getElementById("send");if(isDocument){chatSendButton=chatSendButton?chatSendButton.cloneNode(true):document.createElement("button");if(!chatSendButton.querySelector(".sendGlyph"))chatSendButton.textContent="➤";chatSendButton.id="klkDocumentSend";chatSendButton.type="button";chatSendButton.removeAttribute("onclick");chatSendButton.removeAttribute("form");chatSendButton.addEventListener("click",event=>{event.preventDefault();event.stopPropagation();void sendFile();});}if(chatSendButton){chatSendParent=chatSendButton.parentNode;chatSendNextSibling=chatSendButton.nextSibling;chatSendStyle=chatSendButton.getAttribute("style");chatSendLabel=chatSendButton.getAttribute("aria-label");chatSendTitle=chatSendButton.getAttribute("title");chatSendDisabled=chatSendButton.disabled;const glyph=chatSendButton.querySelector(".sendGlyph");chatSendGlyphStyle=glyph&&glyph.getAttribute("style");dock.appendChild(chatSendButton);Object.assign(chatSendButton.style,{display:"grid",placeItems:"center",width:"54px",height:"54px",minWidth:"54px",margin:"0",padding:"0",border:"0",borderRadius:"50%",background:"#fff",color:"#111",boxShadow:"0 2px 6px #0005"});if(glyph)Object.assign(glyph.style,{width:"25px",height:"25px",color:"#111"});chatSendButton.style.setProperty("position","static","important");chatSendButton.style.setProperty("flex","0 0 54px","important");chatSendButton.style.setProperty("transform","none","important");if(!isDocument){chatSendButton.style.setProperty("background","#8849df","important");chatSendButton.style.setProperty("color","#fff","important");chatSendButton.style.setProperty("border-radius","17px","important");chatSendButton.style.touchAction="manipulation";if(glyph)glyph.style.color="#fff";}chatSendButton.disabled=documentScanBusy;chatSendButton.setAttribute("aria-label",isDocument?"Enviar documento":isPhoto?"Enviar foto":"Enviar video");chatSendButton.title=isDocument?"Enviar documento":isPhoto?"Enviar foto":"Enviar video";}
 }
 function isVideoNote(fileName){
  return /^nota-video-\d+\.(?:mp4|webm)$/i.test(String(fileName||"").trim());
 }
 function prepareVideoFrame(media,review=false,videoNote=false){
  const frame=document.createElement("div");frame.className=review?"klkVideoFrame klkReviewVideoFrame":"klkVideoFrame klkChatVideoFrame";
  frame.style.cssText=review?"position:absolute;inset:0;z-index:3;background:#111;overflow:hidden":"position:relative;width:240px;max-width:100%;aspect-ratio:16/9;max-height:300px;border-radius:12px;overflow:hidden;background:#111";
  if(videoNote){
   frame.classList.add("klkVideoNoteFrame");
   const width=review?"min(76vw, 58dvh, 340px)":"min(210px, 66vw)";
   frame.style.cssText=(review?"position:absolute;inset:0;margin:auto;z-index:3;":"position:relative;")+"width:"+width+";height:"+width+";max-width:100%;aspect-ratio:1;border-radius:50%;overflow:hidden;background:#111;clip-path:circle(50%)";
  }
  media.controls=false;media.playsInline=true;media.preload="auto";media.removeAttribute("poster");
  media.style.cssText="display:block;position:absolute;inset:0;width:100%;height:100%;max-width:100%;max-height:100%;margin:0;object-fit:contain;background:#111;border-radius:inherit";
  media.style.setProperty("height","100%","important");
  if(videoNote)media.style.setProperty("object-fit","cover","important");
  const play=document.createElement("button");play.type="button";play.textContent="▶";play.setAttribute("aria-label",videoNote?"Reproducir nota de video":"Reproducir video");
  play.style.cssText="position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:44px;min-width:44px;height:44px;min-height:44px;padding:0;border:1px solid #ffffff65;border-radius:50%;background:#17121dcc;color:#fff;font:18px system-ui;display:grid;place-items:center;z-index:2";
  const notice=document.createElement("span");notice.style.cssText="position:absolute;inset:auto 8px 10px;text-align:center;color:white;font:12px system-ui;pointer-events:none";notice.hidden=true;
  const ready=()=>{
   if(!review&&!videoNote&&media.videoWidth&&media.videoHeight){const ratio=media.videoWidth/media.videoHeight;frame.style.aspectRatio=String(ratio);frame.style.width=Math.min(240,300*ratio)+"px";}
   if(media.readyState<2||!media.videoWidth||!media.videoHeight)return;
   try{const c=document.createElement("canvas"),scale=Math.min(1,480/Math.max(media.videoWidth,media.videoHeight));c.width=Math.max(1,Math.round(media.videoWidth*scale));c.height=Math.max(1,Math.round(media.videoHeight*scale));c.getContext("2d").drawImage(media,0,0,c.width,c.height);media.poster=c.toDataURL("image/jpeg",.82);}catch(e){media.removeAttribute("poster");}
  };
  media.addEventListener("loadedmetadata",ready);media.addEventListener("loadeddata",ready,{once:true});if(media.readyState>=2)ready();
  const paused=()=>{media.controls=false;play.style.display="grid";};media.addEventListener("play",()=>{play.style.display="none";media.controls=!videoNote;notice.hidden=true;});media.addEventListener("pause",paused);media.addEventListener("ended",paused);
  media.addEventListener("error",()=>{notice.textContent="No se pudo reproducir el video";notice.hidden=false;play.style.display="none";});
  play.addEventListener("click",e=>{e.stopPropagation();if(videoNote&&!media.paused){media.pause();return;}void media.play().catch(()=>{notice.textContent="No se pudo reproducir el video";notice.hidden=false;});});
  if(videoNote){
   media.disablePictureInPicture=true;
   notice.style.inset="auto 15% 22%";
   const syncButton=()=>{
    const playing=!media.paused&&!media.ended;
    play.textContent=playing?"❚❚":"▶";
    play.setAttribute("aria-label",playing?"Pausar nota de video":"Reproducir nota de video");
    if(!media.error)play.style.display="grid";
    play.style.opacity=playing?"0":"1";
   };
   for(const event of ["play","pause","ended"])media.addEventListener(event,syncButton);
   play.addEventListener("focus",()=>{play.style.opacity="1";});
   play.addEventListener("blur",syncButton);
   play.style.inset="0";
   play.style.margin="auto";
   play.style.transform="none";
   syncButton();
  }
  media.addEventListener("click",e=>{e.stopPropagation();if(videoNote&&!media.paused)media.pause();});
  frame.append(media,play,notice);return frame;
 }
 window.klkIsVideoNote=isVideoNote;
 window.klkCreateChatVideo=function(url,fileName){const media=document.createElement("video");const frame=prepareVideoFrame(media,false,isVideoNote(fileName));media.src=url;return frame;};
 function getCropBounds(){if(!previewImage||!previewImage.naturalWidth||!previewImage.naturalHeight)return null;const stage=$("klkCameraStage").getBoundingClientRect(),sideways=photoRotation%180!==0,scale=sideways?Math.min(stage.height/previewImage.naturalWidth,stage.width/previewImage.naturalHeight):Math.min(stage.width/previewImage.naturalWidth,stage.height/previewImage.naturalHeight),width=(sideways?previewImage.naturalHeight:previewImage.naturalWidth)*scale,height=(sideways?previewImage.naturalWidth:previewImage.naturalHeight)*scale;return{left:stage.left+(stage.width-width)/2,top:stage.top+(stage.height-height)/2,width,height};}
 function applyRotationPreview(){const stage=$("klkCameraStage").getBoundingClientRect(),sideways=photoRotation%180!==0;if(sideways)Object.assign(previewImage.style,{inset:"auto",left:"50%",top:"50%",right:"auto",bottom:"auto",width:stage.height+"px",height:stage.width+"px",transform:"translate(-50%,-50%) rotate("+photoRotation+"deg)"});else Object.assign(previewImage.style,{inset:"0",left:"0",top:"0",right:"0",bottom:"0",width:"100%",height:"100%",transform:photoRotation?"rotate("+photoRotation+"deg)":"none"});if(cropFrame&&cropFrame.style.display!=="none")updateCropFrame();}
 function paintCropFrame(){if(!cropFrame||!cropBounds)return;if(documentQuad){paintDocumentCorners();return;}Object.assign(cropFrame.style,{left:(cropBounds.left+cropBounds.width*cropRect.left)+"px",top:(cropBounds.top+cropBounds.height*cropRect.top)+"px",width:(cropBounds.width*(cropRect.right-cropRect.left))+"px",height:(cropBounds.height*(cropRect.bottom-cropRect.top))+"px"});}
 function updateCropFrame(){if(!cropFrame)return;cropBounds=getCropBounds();if(cropBounds)paintCropFrame();}
 async function autoFrameDocument(image,button,captureQuad=null){
  if(!image||image!==previewImage||!pendingPhoto)return;
  documentScanBusy=true;const file=pendingPhoto,review=overlay;
  try{
   const api=await documentTools();
   if(overlay!==review||pendingPhoto!==file||previewImage!==image)return;
   const scale=Math.min(1,480/Math.max(image.naturalWidth,image.naturalHeight)),c=document.createElement("canvas");
   c.width=Math.max(1,Math.round(image.naturalWidth*scale));c.height=Math.max(1,Math.round(image.naturalHeight*scale));
   const ctx=c.getContext("2d",{willReadFrequently:true});ctx.drawImage(image,0,0,c.width,c.height);
   const detected=api.detectDocumentQuad(ctx.getImageData(0,0,c.width,c.height).data,c.width,c.height);
   const selected=chooseScanQuad(api,detected,captureQuad);
   documentQuad=api.validQuad(selected.quad)?expandScanQuad(selected.quad):initialDocumentQuad();
   documentCropConfirmed=selected.confirmed&&api.validQuad(documentQuad);
   if(documentCropConfirmed){await showCleanDocumentPreview(button);}
   else{if(documentScanHint)documentScanHint.textContent="Comprueba los 4 bordes";toggleDocumentCorners(button);}
  }catch(error){
   if(overlay===review&&pendingPhoto===file){documentCropConfirmed=false;documentQuad=initialDocumentQuad();if(documentScanHint)documentScanHint.textContent="Ajusta bordes y envía";if(!cropFrame)toggleDocumentCorners(button);}
  }finally{
   if(overlay===review&&pendingPhoto===file){documentScanBusy=false;if(chatSendButton)chatSendButton.disabled=false;}
  }
 }
 async function showCleanDocumentPreview(button){
  const image=previewImage,file=pendingPhoto,review=overlay,quad=documentQuad?.map(p=>({...p})),angle=photoRotation;
  if(!image||!quad||!file)return;
  try{
   const api=await documentTools();
   if(overlay!==review||pendingPhoto!==file||photoRotation!==angle)return;
   const scale=Math.min(1,1600/Math.max(image.naturalWidth,image.naturalHeight)),w=image.naturalWidth*scale,h=image.naturalHeight*scale,side=angle%180!==0;
   const src=document.createElement("canvas");src.width=Math.max(2,Math.round(side?h:w));src.height=Math.max(2,Math.round(side?w:h));
   const ctx=src.getContext("2d",{willReadFrequently:true});ctx.translate(src.width/2,src.height/2);ctx.rotate(angle*Math.PI/180);ctx.drawImage(image,-w/2,-h/2,w,h);
   const result=api.rectifyDocument(ctx.getImageData(0,0,src.width,src.height).data,src.width,src.height,quad,1600);
   const raw=document.createElement("canvas");raw.width=result.width;raw.height=result.height;raw.getContext("2d").putImageData(enhanceDocumentPixels(new ImageData(result.data,result.width,result.height),documentFilterIndex),0,0);const clean=addScanMargin(raw);
   Object.assign(clean.style,{position:"absolute",inset:"12px",width:"calc(100% - 24px)",height:"calc(100% - 24px)",objectFit:"contain",background:"#111",zIndex:"4",filter:"none"});
   documentCleanPreview?.remove();documentCleanPreview=clean;$("klkCameraStage").appendChild(clean);
   if(cropFrame)cropFrame.style.display="none";button.setAttribute("aria-pressed","false");button.title="Ajustar bordes";if(documentScanHint)documentScanHint.textContent="Documento recortado";
  }catch(error){documentCropConfirmed=false;documentCleanPreview?.remove();documentCleanPreview=null;if(!cropFrame||cropFrame.style.display==="none")toggleDocumentCorners(button);if(documentScanHint)documentScanHint.textContent="Ajusta bordes y envía";}
 }
 async function switchDocumentPreview(button){
  if(documentScanBusy||mediaSending)return;
  if(documentCleanPreview){documentCleanPreview.remove();documentCleanPreview=null;if(!cropFrame||cropFrame.style.display==="none")toggleDocumentCorners(button);if(documentScanHint)documentScanHint.textContent="Ajusta bordes y envía";button.title="Confirmar recorte";documentCropConfirmed=false;if(chatSendButton)chatSendButton.disabled=false;return;}
  if(!cropFrame){toggleDocumentCorners(button);return;}
  if(!documentQuad||documentQuad.every((p,i)=>p.x===initialDocumentQuad()[i].x&&p.y===initialDocumentQuad()[i].y)){if(documentScanHint)documentScanHint.textContent="Ajusta las cuatro esquinas";return;}
  documentScanBusy=true;documentCropConfirmed=true;try{await showCleanDocumentPreview(button);}finally{documentScanBusy=false;if(chatSendButton)chatSendButton.disabled=false;}
 }
 function paintDocumentCorners(){
  if(!cropFrame||!cropBounds||!documentQuad)return;
  Object.assign(cropFrame.style,{left:cropBounds.left+"px",top:cropBounds.top+"px",width:cropBounds.width+"px",height:cropBounds.height+"px"});
  const coords=documentQuad.map(p=>[p.x*1000,p.y*1000]);
  const outline=cropFrame.querySelector("polygon"),mask=cropFrame.querySelector("path");
  if(outline)outline.setAttribute("points",coords.map(p=>p.join(",")).join(" "));
  if(mask)mask.setAttribute("d","M0 0H1000V1000H0Z M"+coords.map(p=>p.join(" ")).join("L")+"Z");
  cropFrame.querySelectorAll("[data-doc-corner]").forEach((el,i)=>{el.style.left=(documentQuad[i].x*100)+"%";el.style.top=(documentQuad[i].y*100)+"%";});
 }
 function toggleDocumentCorners(button){
  if(cropFrame){const hide=cropFrame.style.display!=="none";cropFrame.style.display=hide?"none":"block";button.setAttribute("aria-pressed",String(!hide));if(!hide)updateCropFrame();return;}
  if(!documentQuad)documentQuad=initialDocumentQuad();
  cropFrame=document.createElement("div");cropFrame.setAttribute("role","group");cropFrame.setAttribute("aria-label","Bordes del documento. Arrastra las cuatro esquinas para ajustar.");
  cropFrame.style.cssText="position:fixed;z-index:8;pointer-events:none;touch-action:none";
  const ns="http://www.w3.org/2000/svg",svg=document.createElementNS(ns,"svg");svg.setAttribute("viewBox","0 0 1000 1000");svg.setAttribute("preserveAspectRatio","none");svg.style.cssText="position:absolute;inset:0;width:100%;height:100%;overflow:visible";
  const mask=document.createElementNS(ns,"path");mask.setAttribute("fill","rgba(0,0,0,.53)");mask.setAttribute("fill-rule","evenodd");
  const poly=document.createElementNS(ns,"polygon");poly.setAttribute("fill","none");poly.setAttribute("stroke","#cbb2ff");poly.setAttribute("stroke-width","2.5");poly.setAttribute("vector-effect","non-scaling-stroke");svg.append(mask,poly);cropFrame.append(svg);
  for(let i=0;i<4;i++){const handle=document.createElement("button");handle.type="button";handle.dataset.docCorner=String(i);handle.setAttribute("aria-label","Esquina "+(i+1));handle.style.cssText="position:absolute;transform:translate(-50%,-50%);width:28px;height:28px;border:3px solid #fff;background:#8b5ed1;border-radius:50%;padding:0;pointer-events:auto;touch-action:none;box-shadow:0 1px 5px #0008";cropFrame.append(handle);}
  overlay.append(cropFrame);cropBounds=getCropBounds();if(!cropBounds){cropFrame.remove();cropFrame=null;return;}paintDocumentCorners();button.setAttribute("aria-pressed","true");
  cropFrame.addEventListener("pointerdown",e=>{const handle=e.target.closest("[data-doc-corner]");if(!handle||mediaSending)return;e.preventDefault();cropDrag={pointerId:e.pointerId,index:Number(handle.dataset.docCorner)};try{handle.setPointerCapture(e.pointerId);}catch(error){}});
  cropMoveHandler=e=>{if(!cropDrag||e.pointerId!==cropDrag.pointerId||mediaSending||!cropBounds)return;e.preventDefault();
   const clamp=n=>Math.max(0,Math.min(1,n)),candidate=documentQuad.map(p=>({...p}));candidate[cropDrag.index]={x:clamp((e.clientX-cropBounds.left)/cropBounds.width),y:clamp((e.clientY-cropBounds.top)/cropBounds.height)};
   const cross=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
   if(candidate.every((p,i)=>cross(p,candidate[(i+1)%4],candidate[(i+2)%4])>.004)){documentQuad=candidate;paintDocumentCorners();if(documentScanHint)documentScanHint.textContent="Bordes ajustados. Puedes enviar";}
  };
  cropUpHandler=e=>{if(cropDrag&&e.pointerId===cropDrag.pointerId)cropDrag=null;};
  window.addEventListener("pointermove",cropMoveHandler,{passive:false});window.addEventListener("pointerup",cropUpHandler);cropResizeHandler=updateCropFrame;window.addEventListener("resize",cropResizeHandler);
 }
 function toggleCropEditor(button,fullDocument=false){
  if(cropFrame){const hide=cropFrame.style.display!=="none";cropFrame.style.display=hide?"none":"block";button.setAttribute("aria-pressed",String(!hide));return;}
  cropRect=fullDocument?{left:0,top:0,right:1,bottom:1}:{left:.05,top:.05,right:.95,bottom:.95};cropChanged=true;cropFrame=document.createElement("div");cropFrame.setAttribute("role","group");cropFrame.setAttribute("aria-label","Marco de recorte. Arrastra el marco para moverlo y las esquinas para cambiar el tamaño.");
  Object.assign(cropFrame.style,{position:"fixed",zIndex:"8",border:"2px solid #fff",boxShadow:"0 0 0 9999px rgba(0,0,0,.48)",touchAction:"none",cursor:"move",display:"block"});
  for(const corner of ["nw","ne","sw","se"]){const handle=document.createElement("span");handle.dataset.cropHandle=corner;Object.assign(handle.style,{position:"absolute",width:"22px",height:"22px",background:"#fff",border:"2px solid #333",borderRadius:"4px",touchAction:"none"});if(corner.includes("n"))handle.style.top="-11px";else handle.style.bottom="-11px";if(corner.includes("w"))handle.style.left="-11px";else handle.style.right="-11px";cropFrame.appendChild(handle);}
  overlay.appendChild(cropFrame);cropBounds=getCropBounds();if(!cropBounds){cropFrame.remove();cropFrame=null;return;}paintCropFrame();button.setAttribute("aria-pressed","true");
  cropFrame.addEventListener("pointerdown",event=>{event.preventDefault();const handle=event.target.closest("[data-crop-handle]");cropDrag={pointerId:event.pointerId,handle:handle?handle.dataset.cropHandle:"move",x:event.clientX,y:event.clientY,initial:{...cropRect}};try{cropFrame.setPointerCapture(event.pointerId);}catch(error){};});
  cropMoveHandler=event=>{if(!cropDrag||event.pointerId!==cropDrag.pointerId)return;event.preventDefault();const dx=(event.clientX-cropDrag.x)/cropBounds.width,dy=(event.clientY-cropDrag.y)/cropBounds.height;let{left,top,right,bottom}=cropDrag.initial;const handle=cropDrag.handle,min=.12;if(handle==="move"){const width=right-left,height=bottom-top;left=Math.max(0,Math.min(1-width,left+dx));top=Math.max(0,Math.min(1-height,top+dy));right=left+width;bottom=top+height;}else{if(handle.includes("w"))left=Math.max(0,Math.min(right-min,left+dx));if(handle.includes("e"))right=Math.min(1,Math.max(left+min,right+dx));if(handle.includes("n"))top=Math.max(0,Math.min(bottom-min,top+dy));if(handle.includes("s"))bottom=Math.min(1,Math.max(top+min,bottom+dy));}cropRect={left,top,right,bottom};cropChanged=true;paintCropFrame();};
  cropUpHandler=event=>{if(cropDrag&&event.pointerId===cropDrag.pointerId)cropDrag=null;};window.addEventListener("pointermove",cropMoveHandler,{passive:false});window.addEventListener("pointerup",cropUpHandler);cropResizeHandler=updateCropFrame;window.addEventListener("resize",cropResizeHandler);
 }
 async function exportEditedPhoto(file,asPdf=false,scanState=null){
  const rotation=scanState?.rotation??photoRotation,quad=scanState?.quad??documentQuad,docFilter=scanState?.filter??documentFilterIndex;
  const objectUrl=URL.createObjectURL(file);
  try{
   const source=await new Promise((resolve,reject)=>{const image=new Image();image.onload=()=>resolve(image);image.onerror=reject;image.src=objectUrl;});
   const rotated=document.createElement("canvas"),rotateSideways=rotation%180!==0;
   const scale=documentMode()?Math.min(1,3200/Math.max(source.width,source.height)):1;
   rotated.width=Math.max(1,Math.round((rotateSideways?source.height:source.width)*scale));rotated.height=Math.max(1,Math.round((rotateSideways?source.width:source.height)*scale));
   const rotateContext=rotated.getContext("2d");if(!rotateContext)throw new Error("No se pudo preparar la foto.");
   rotateContext.translate(rotated.width/2,rotated.height/2);rotateContext.rotate(rotation*Math.PI/180);rotateContext.drawImage(source,-source.width*scale/2,-source.height*scale/2,source.width*scale,source.height*scale);
   let input=rotated,sx=Math.round(rotated.width*cropRect.left),sy=Math.round(rotated.height*cropRect.top),sw=Math.max(1,Math.round(rotated.width*(cropRect.right-cropRect.left))),sh=Math.max(1,Math.round(rotated.height*(cropRect.bottom-cropRect.top)));
   if(documentMode()&&quad){const api=await documentTools();const result=api.rectifyDocument(rotateContext.getImageData(0,0,rotated.width,rotated.height).data,rotated.width,rotated.height,quad,3000);input=document.createElement("canvas");input.width=sw=result.width;input.height=sh=result.height;input.getContext("2d").putImageData(new ImageData(result.data,sw,sh),0,0);sx=sy=0;}
   const canvas=document.createElement("canvas");canvas.width=sw;canvas.height=sh;const ctx=canvas.getContext("2d");if(!ctx)throw new Error("No se pudo preparar la foto.");ctx.filter=documentMode()?"none":(filters[editFilterIndex]||"none");ctx.drawImage(input,sx,sy,sw,sh,0,0,sw,sh);if(documentMode()&&docFilter!==2)ctx.putImageData(enhanceDocumentPixels(ctx.getImageData(0,0,sw,sh),docFilter),0,0);
   const output=documentMode()?addScanMargin(canvas):canvas;const blob=await new Promise(resolve=>output.toBlob(resolve,"image/jpeg",documentMode() ? .96 : .92));if(!blob)throw new Error("No se pudo preparar la foto.");if(scanState)return {jpeg:new Uint8Array(await blob.arrayBuffer()),width:output.width,height:output.height};if(asPdf){const {createDocumentPdf}=await import("./document-scan.mjs?v=2");const pdf=createDocumentPdf(new Uint8Array(await blob.arrayBuffer()),output.width,output.height);return new File([pdf],"documento-"+Date.now()+".pdf",{type:"application/pdf",lastModified:Date.now()});}return new File([blob],(file.name||"foto.jpg").replace(/\.[^.]+$/,"-editada.jpg"),{type:"image/jpeg",lastModified:Date.now()});
  }finally{URL.revokeObjectURL(objectUrl);}
 }
 function setScanAuto(value){autoCapture=value;stableFrames=0;$("klkScanManual")?.setAttribute("aria-pressed",String(!value));$("klkScanAuto")?.setAttribute("aria-pressed",String(value));}
 function refreshScanCapture(){const finish=$("klkScanFinish");if(finish){finish.hidden=!scanPages.length;finish.textContent="Páginas · "+scanPages.length;}}
 function saveScanPage(){
  if(!pendingPhoto||documentScanBusy||mediaSending)return false;
  if(!documentQuad||(!documentCropConfirmed&&documentQuad.every((p,i)=>p.x===initialDocumentQuad()[i].x&&p.y===initialDocumentQuad()[i].y))){if(documentScanHint)documentScanHint.textContent="Ajusta los cuatro bordes";return false;}
  const old=scanPages[scanPageIndex];const page={file:pendingPhoto,rotation:photoRotation,quad:documentQuad.map(p=>({...p})),filter:documentFilterIndex,thumb:old?.thumb||URL.createObjectURL(pendingPhoto)};
  scanPages[scanPageIndex]=page;return true;
 }
 function openScanPage(index){const page=scanPages[index];if(!page||mediaSending||documentScanBusy)return;scanPageIndex=index;showReview(page.file,null,null,page);}
 async function addScanPage(){if(scanPages.length>=20){if(documentScanHint)documentScanHint.textContent="Máximo 20 páginas";return;}clearPendingPhoto();scanPageIndex=scanPages.length;refreshScanCapture();await startStream();}
 function renderScanPages(){
  const panel=document.createElement("div");panel.id="klkScanPages";
  const title=document.createElement("strong");title.textContent="KLK Escáner · Página "+(scanPageIndex+1)+" de "+Math.max(scanPages.length,scanPageIndex+1);title.style.fontSize="13px";panel.append(title);
  const strip=document.createElement("div");strip.className="scanThumbs";
  const count=Math.max(scanPages.length,scanPageIndex+1);
  for(let i=0;i<count;i++){const button=document.createElement("button");button.type="button";button.setAttribute("aria-label","Editar página "+(i+1));button.setAttribute("aria-current",String(i===scanPageIndex));const img=document.createElement("img");img.alt="";img.src=i===scanPageIndex?pendingPhotoUrl:scanPages[i].thumb;const label=document.createElement("span");label.textContent=String(i+1);button.append(img,label);button.onclick=()=>{if(i!==scanPageIndex&&saveScanPage())openScanPage(i);};strip.append(button);}
  panel.append(strip);const actions=document.createElement("div");actions.className="scanPageActions";
  const add=document.createElement("button");add.type="button";add.textContent="+ Añadir página";add.disabled=count>=20;add.onclick=()=>{if(saveScanPage())void addScanPage();};
  const remove=document.createElement("button");remove.type="button";remove.textContent="Eliminar página";remove.onclick=()=>{if(documentScanBusy||mediaSending)return;const page=scanPages[scanPageIndex];if(page){URL.revokeObjectURL(page.thumb);scanPages.splice(scanPageIndex,1);}clearPendingPhoto();if(scanPages.length)openScanPage(Math.min(scanPageIndex,scanPages.length-1));else void addScanPage();};
  actions.append(add,remove);panel.append(actions);overlay.insertBefore(panel,previewDock);
 }
 async function exportScanPages(){const {createDocumentPagesPdf}=await import("./document-scan.mjs?v=2");const pages=[];for(const page of scanPages)pages.push(await exportEditedPhoto(page.file,false,page));return new File([createDocumentPagesPdf(pages)],"KLK-escaneo-"+Date.now()+".pdf",{type:"application/pdf",lastModified:Date.now()});}
 async function exportFilteredChatVideo(file){const media=previewImage;if(!media||!Number.isFinite(media.duration)||media.duration<.2||media.duration>90)throw Error("Los filtros admiten videos de hasta 90 segundos. Selecciona Original para enviar sin cambios.");if(typeof window.klkExportStatusVideo!=="function")throw Error("El editor de video no está disponible. Selecciona Original para enviar.");const selected=filters[editFilterIndex];const paint=(_item,canvas,source,scale)=>{const w=Math.max(2,Math.round(source.videoWidth*scale/2)*2),h=Math.max(2,Math.round(source.videoHeight*scale/2)*2);if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}const ctx=canvas.getContext("2d");ctx.filter=selected;ctx.drawImage(source,0,0,w,h);ctx.filter="none";};media.pause();const exported=await window.klkExportStatusVideo({img:media,url:pendingPhotoUrl,start:0,end:media.duration},paint,90);return new File([exported],(isVideoNote(file.name)?"nota-video-":"klk-video-editado-")+Date.now()+(exported.type.includes("mp4")?".mp4":".webm"),{type:exported.type});}
 async function sendFile(file=pendingPhoto,seconds=pendingSeconds){if(mediaSending||documentScanBusy||!file)return false;if(!pendingPhotoIsImage&&previewImage?.error){status("No se pudo leer el video. Grábalo de nuevo.");return false;}if(documentMode()&&!documentCropConfirmed){if(!documentQuad||documentQuad.every((p,i)=>p.x===initialDocumentQuad()[i].x&&p.y===initialDocumentQuad()[i].y)){if(documentScanHint)documentScanHint.textContent="Ajusta las esquinas antes de enviar";return false;}documentCropConfirmed=true;}if(documentMode()&&!saveScanPage())return false;const sendingOverlay=overlay;mediaSending=true;if(chatSendButton)chatSendButton.disabled=true;try{if(typeof window.uploadMedia!=="function")throw new Error("El envío multimedia no está disponible. Recarga KLK.");const isPhoto=pendingPhotoIsImage;const isDocument=isPhoto&&documentMode(),asPdf=isDocument&&(documentFormat==="pdf"||scanPages.length>1);const outgoing=asPdf?await exportScanPages():isPhoto&&(isDocument||photoRotation||editFilterIndex||cropChanged)?await exportEditedPhoto(file,asPdf):!isPhoto&&editFilterIndex?await exportFilteredChatVideo(file):file;if(overlay!==sendingOverlay)return false;const originalOverlay=overlay;let returnedToChat=false;const result=await window.uploadMedia(outgoing,isPhoto&&!asPdf?"image":"file",seconds,{documentScan:isDocument,onLocalPreview:()=>{if(!isDocument&&overlay===originalOverlay){returnedToChat=true;close();}}});if(!result)throw new Error("No se pudo enviar. Comprueba el tamaño del archivo e inténtalo de nuevo.");if(!returnedToChat&&overlay===originalOverlay)close();return true;}catch(e){if(overlay!==sendingOverlay)return false;mediaSending=false;if(chatSendButton)chatSendButton.disabled=false;const statusBar=$("klkCameraStatus");if(statusBar){statusBar.style.display="block";statusBar.style.bottom="92px";statusBar.textContent="No se pudo enviar: "+(e?.message||"Inténtalo de nuevo.");statusBar.style.display="block";}return false;}}
 document.addEventListener("click",event=>{const button=event.target.closest&&event.target.closest("#send");if(!button||!overlay||!pendingPhoto)return;event.preventDefault();event.stopImmediatePropagation();void sendFile();},{capture:true});
 document.addEventListener("click",function(event){const button=event.target.closest&&event.target.closest("#takePhoto,#shareCamera");if(!button)return;event.preventDefault();event.stopImmediatePropagation();close();build();startStream();},{capture:true});
 window.klkOpenChatCamera=function(){close();build();startStream();};
 window.klkOpenDocumentScanner=function(){close();build();void setMode("document");};
 document.addEventListener("visibilitychange",()=>{if(!document.hidden&&overlay&&!pendingPhoto&&!captureBusy&&!recorder&&!recordPending&&!cameraBusy&&(!stream||stream.getVideoTracks().every(t=>t.readyState!=="live")))void startStream();});
 window.addEventListener("pagehide",()=>{if(overlay)close();});
})();
