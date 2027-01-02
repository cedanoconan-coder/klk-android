/* KLK sticker studio — local packs; images sent via existing authenticated media uploader. */
(()=>{"use strict";
const panel=document.getElementById("stickersPanel");if(!panel)return;
const style=document.createElement("style");style.textContent=`
#klkStudio{position:fixed;inset:0;z-index:100000;background:#101820d9;display:none;align-items:center;justify-content:center;padding:12px}
#klkStudio.open{display:flex}#klkStudio .sheet{width:min(440px,100%);max-height:94dvh;overflow:auto;background:#fff;color:#20272b;border-radius:20px;padding:16px;box-sizing:border-box}
#klkStudio canvas{display:block;width:min(100%,320px);aspect-ratio:1;margin:12px auto;background:repeating-conic-gradient(#eee 0 25%,#fff 0 50%) 0/20px 20px;border-radius:12px;touch-action:none}
#klkStudio .actions{display:flex;gap:7px;flex-wrap:wrap;margin:10px 0}#klkStudio button{border:0;border-radius:10px;padding:10px;background:#eee;color:#222}#klkStudio button.primary{background:#7844b4;color:white}
#klkStudio input[type=text],#klkStudio select{width:100%;padding:9px;border:1px solid #ccc;border-radius:8px;box-sizing:border-box}
#klkSaved{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}#klkSaved button{padding:3px;background:#f2f2f2}#klkSaved img{width:100%;aspect-ratio:1;object-fit:contain}

#klkStudio{padding:0;align-items:flex-end;background:#101820aa}
#klkStudio .sheet{width:100%;max-width:540px;max-height:92dvh;border-radius:22px 22px 0 0;padding:14px 16px calc(18px + env(safe-area-inset-bottom));overscroll-behavior:contain}
#klkStudio .actions{gap:8px;margin:8px 0}
#klkStudio button{font:inherit;font-size:13px;font-weight:600;padding:9px 12px;min-height:38px}
#klkStudio .sheet>label{display:block;font-size:13px;font-weight:600;margin:10px 0}
#klkStudio input[type=file]{display:block;width:100%;max-width:100%;box-sizing:border-box;font-size:12px;margin-top:5px}
#klkStudio input[type=file]::file-selector-button{border:0;border-radius:10px;padding:9px;background:#f0edf6;color:#513476;font-weight:600;margin-right:7px}
#klkStudio .actions>label{min-width:0;flex:1 1 150px;font-size:12px;font-weight:600}
#klkStudio canvas{width:min(100%,220px);margin:10px auto}
#klkStudio h4{font-size:14px;margin:14px 0 8px}
#klkStudio #klkStickerNotice{display:block;font-size:12px;line-height:1.4;margin:8px 0}
@media(min-width:600px){#klkStudio{align-items:center;padding:12px}#klkStudio .sheet{border-radius:20px}}
`;document.head.appendChild(style);
const launch=document.createElement("button");launch.type="button";launch.textContent="＋ Crear sticker";launch.className="stickerChoice";launch.style.cssText="width:auto;aspect-ratio:auto;padding:8px;font-size:13px";panel.querySelector(".stickerContentArea")?.prepend(launch);
const modal=document.createElement("div");modal.id="klkStudio";modal.setAttribute("role","dialog");modal.setAttribute("aria-modal","true");modal.setAttribute("aria-label","Creador de stickers KLK");
modal.innerHTML='<div class="sheet"><div class="actions"><strong style="flex:1">🎨 Crear sticker KLK</strong><button id="klkClose" type="button">✕</button></div><label>Foto o GIF<input id="klkStickerFile" type="file" accept="image/png,image/jpeg,image/webp,image/gif"></label><div class="actions"><label style="flex:1">Importar stickers de WhatsApp (WEBP, PNG, GIF)<input id="klkImportFiles" type="file" accept="image/webp,image/png,image/gif" multiple></label><label style="flex:1">Seleccionar carpeta<input id="klkImportFolder" type="file" webkitdirectory multiple></label></div><canvas id="klkStickerCanvas" width="512" height="512"></canvas><label>Texto<input id="klkStickerText" type="text" maxlength="35" placeholder="Escribe algo divertido"></label><div class="actions"><button type="button" id="klkEmoji">😂 Emoji</button><button type="button" id="klkErase">Quitar fondo uniforme</button><button type="button" id="klkReset">Restablecer</button></div><label>Paquete<select id="klkPack"></select></label><div class="actions"><button id="klkNewPack" type="button">＋ Paquete</button><button id="klkSave" class="primary" type="button">Guardar</button><button id="klkSend" class="primary" type="button">Enviar</button></div><small id="klkStickerNotice" aria-live="polite">El recorte elimina fondos de color uniforme. Los GIF animados se envían como archivo para conservar la animación.</small><h4>Mis stickers (en este dispositivo)</h4><div id="klkSaved"></div></div>';

// Organización móvil: pestañas separadas y acciones fijas, sin alterar los datos guardados.
const sheet=modal.querySelector(".sheet");
sheet.classList.add("klk-organized");
const header=sheet.firstElementChild;
header.classList.add("klk-studio-header");
const title=header.querySelector("strong");title.textContent="🎨 Stickers KLK";
const tabs=document.createElement("nav");tabs.className="klk-studio-tabs";tabs.setAttribute("aria-label","Secciones de stickers");
const sections={};
for(const [id,label] of [["create","Crear"],["import","Importar"],["saved","Mis stickers"]]){
 const button=document.createElement("button");button.type="button";button.textContent=label;button.dataset.tab=id;button.setAttribute("aria-selected",id==="create"?"true":"false");tabs.append(button);
 const section=document.createElement("section");section.className="klk-studio-section";section.dataset.section=id;section.hidden=id!=="create";sections[id]=section;
}
header.after(tabs);
const fileLabel=sheet.querySelector("#klkStickerFile").closest("label");
const importActions=sheet.querySelector("#klkImportFiles").closest(".actions");
const preview=sheet.querySelector("#klkStickerCanvas");
const textLabel=sheet.querySelector("#klkStickerText").closest("label");
const editActions=sheet.querySelector("#klkEmoji").closest(".actions");
const packLabel=sheet.querySelector("#klkPack").closest("label");
const actionRow=sheet.querySelector("#klkSave").closest(".actions");
const newPack=sheet.querySelector("#klkNewPack");
const noticeElement=sheet.querySelector("#klkStickerNotice");
const savedTitle=sheet.querySelector("h4");
const savedGrid=sheet.querySelector("#klkSaved");
const savedActions=document.createElement("div");savedActions.className="klkSavedActions";
const clearSaved=document.createElement("button");clearSaved.type="button";clearSaved.id="klkClearSaved";clearSaved.textContent="Vaciar este paquete";savedActions.append(clearSaved);
sections.create.append(fileLabel,preview,textLabel,editActions,packLabel,newPack);
sections.import.append(importActions);
const importHelp=document.createElement("p");importHelp.className="klk-studio-hint";importHelp.textContent="Selecciona archivos WEBP, PNG o GIF de WhatsApp, o una carpeta. Se importarán al paquete elegido.";sections.import.prepend(importHelp);
const importPack=document.createElement("p");importPack.className="klk-studio-hint";importPack.textContent="Elige el paquete en la pestaña Crear antes de importar.";sections.import.append(importPack);
sections.saved.append(savedTitle,savedActions,savedGrid);
tabs.after(sections.create,sections.import,sections.saved);
const footer=document.createElement("footer");footer.className="klk-studio-footer";footer.append(noticeElement,actionRow);sheet.append(footer);
const extraStyle=document.createElement("style");extraStyle.textContent=`
#klkStudio .klk-organized{display:flex;flex-direction:column;overflow:hidden;padding:0;max-height:92dvh;font-size:14px}
#klkStudio .klk-studio-header{display:flex;align-items:center;gap:12px;margin:0;padding:16px;background:#743bb0;color:white;flex-shrink:0}
#klkStudio .klk-studio-header strong{font-size:19px}
#klkStudio .klk-studio-header button{margin-left:auto;background:#ffffff25;color:white;min-width:42px;font-size:21px}
#klkStudio .klk-studio-tabs{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;padding:10px 12px;background:white;flex-shrink:0}
#klkStudio .klk-studio-tabs button{background:#f3eff8;color:#533475;padding:10px 4px;font-size:13px}
#klkStudio .klk-studio-tabs button[aria-selected=true]{background:#743bb0;color:white}
#klkStudio .klk-studio-section{overflow:auto;min-height:0;flex:1;padding:8px 16px 16px;overscroll-behavior:contain}
#klkStudio .klk-studio-section[hidden]{display:none}
#klkStudio .klk-studio-section>label{display:block;margin:12px 0;font-weight:600}
#klkStudio .klk-studio-section>label input,#klkStudio .klk-studio-section>label select{margin-top:7px}
#klkStudio .klk-studio-section canvas{width:min(100%,260px);margin:12px auto}
#klkStudio .klk-studio-section .actions{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px}
#klkStudio .klk-studio-section .actions button{white-space:normal;padding:10px 4px;min-width:0}
#klkStudio .klk-studio-section[data-section=import] .actions{grid-template-columns:repeat(2,minmax(0,1fr))}
#klkStudio .klk-studio-section[data-section=import] .actions label{min-width:0;overflow-wrap:anywhere}
#klkStudio .klk-studio-hint{font-size:13px;color:#625b69;line-height:1.5}
#klkStudio .klk-studio-footer{padding:8px 16px calc(12px + env(safe-area-inset-bottom));background:white;border-top:1px solid #e6e0eb;flex-shrink:0}
#klkStudio .klk-studio-footer .actions{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:8px 0 0}
#klkStudio .klk-studio-footer button{background:#743bb0;color:white;min-height:46px;font-size:15px}
#klkStudio .klk-studio-footer button:disabled{opacity:.55;cursor:wait}
#klkStudio #klkStickerNotice{max-height:42px;overflow:auto;margin:0;font-size:12px}
#klkStudio #klkSaved{grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}
#klkStudio #klkSaved button{aspect-ratio:1;padding:4px;overflow:hidden}
#klkStudio #klkSaved img{display:block;height:100%}
#klkStudio #klkSaved .klkSavedItem{position:relative;min-width:0;aspect-ratio:1}
#klkStudio #klkSaved .klkSavedSelect{width:100%;height:100%;padding:4px;background:#f2f2f2}
#klkStudio #klkSaved .klkSavedSelect img{display:block;width:100%;height:100%;aspect-ratio:1;object-fit:contain}
#klkStudio #klkSaved .klkSavedDelete{position:absolute;top:2px;right:2px;z-index:2;width:26px;height:26px;min-width:26px;padding:0;border-radius:50%;background:#c62828;color:#fff;font-size:20px;font-weight:700;line-height:1}
#klkStudio .klkSavedActions{display:flex;justify-content:flex-end;margin:0 0 8px}
#klkStudio #klkClearSaved{padding:8px 12px;background:#fff0f0;color:#a31919;border:1px solid #e3b7b7;font-size:12px}
#klkStudio #klkClearSaved:disabled{opacity:.5}
@media(max-width:360px){#klkStudio .klk-studio-tabs button{font-size:12px}#klkStudio .klk-studio-section{padding:8px 12px}}
`;document.head.append(extraStyle);
function switchStudioTab(tab){if(tab==="saved")void refreshSounds();for(const [id,section] of Object.entries(sections))section.hidden=id!==tab;tabs.querySelectorAll("button").forEach(b=>b.setAttribute("aria-selected",String(b.dataset.tab===tab)))}
tabs.addEventListener("click",e=>{const b=e.target.closest("button[data-tab]");if(b)switchStudioTab(b.dataset.tab)});

document.body.appendChild(modal);
const $=id=>modal.querySelector("#"+id),canvas=$("klkStickerCanvas"),ctx=canvas.getContext("2d",{willReadFrequently:true});
let source=null,sourceFile=null,erase=false,chosen=null,studioScope=null,studioEpoch=0,packEpoch=0;
let stickerAction=null,imageLoading=false;
function resetStickerAction(){stickerAction=null;$("klkSave").disabled=$("klkSend").disabled=false;}
async function runStickerAction(kind,work){
 if(stickerAction)return;
 if(!scoped()){notice("Abre una conversación antes de continuar.");return;}
 if(imageLoading){notice("Espera a que termine de cargar la imagen.");return;}
 if(soundEditor?.busy){notice("Termina de grabar o cargar el sonido.");return;}
 if(!source&&!chosen){switchStudioTab("create");sections.create.scrollTop=0;notice("Selecciona una imagen para el sticker. El sonido se conservará.");return;}
 const token={},epoch=studioEpoch,scope=studioScope;
 stickerAction=token;$("klkSave").disabled=$("klkSend").disabled=true;
 const current=()=>stickerAction===token&&epoch===studioEpoch&&scoped();
 const check=()=>{if(!current())throw Error("El chat o la imagen cambió. Inténtalo de nuevo.");};
 try{await work({scope,current,check});}
 catch(e){if(current())notice((kind==="send"?"No se pudo enviar: ":"No se pudo guardar: ")+(e?.message||"Inténtalo de nuevo."));}
 finally{if(stickerAction===token)resetStickerAction();}
}
const scoped=()=>{const now=window.klkStickerScope?.();return !!studioScope?.uid&&!!studioScope?.chat&&now?.uid===studioScope.uid&&now?.chat===studioScope.chat&&modal.classList.contains("open");};
// The audio editor returns a controller, not a DOM node. Mount its root only.
let soundEditor=null;
try{const controller=window.klkSoundStickers?.editor(notice);if(controller?.root instanceof HTMLElement){sections.create.insertBefore(controller.root,packLabel);soundEditor=controller;}}catch(error){console.warn("KLK: editor de sonido no disponible",error);}
if(!soundEditor){const hint=document.createElement("small");hint.textContent="El sonido no está disponible en esta sesión. Puedes editar la imagen.";sections.create.insertBefore(hint,packLabel);}
const key="klk-sticker-packs-v1";let packs;
try{packs=JSON.parse(localStorage.getItem(key)||'{"Mis stickers":[]}');if(!packs||typeof packs!=="object"||Array.isArray(packs))throw Error()}catch{packs={"Mis stickers":[]}}
function notice(s){$("klkStickerNotice").textContent=s}
function persist(){try{localStorage.setItem(key,JSON.stringify(packs));return true}catch{notice("No hay espacio local para guardar más stickers.");return false}}
function draw(){ctx.clearRect(0,0,512,512);if(source){const scale=Math.min(512/source.width,512/source.height),w=source.width*scale,h=source.height*scale;ctx.drawImage(source,(512-w)/2,(512-h)/2,w,h);if(erase){const data=ctx.getImageData(0,0,512,512),p=data.data;const corners=[0,(511)*4,(511*512)*4,(512*512-1)*4];let rgb=[0,1,2].map(c=>corners.reduce((sum,i)=>sum+p[i+c],0)/4);for(let i=0;i<p.length;i+=4){const d=Math.hypot(p[i]-rgb[0],p[i+1]-rgb[1],p[i+2]-rgb[2]);if(d<65)p[i+3]=0;else if(d<100)p[i+3]=Math.round(p[i+3]*(d-65)/35)}ctx.putImageData(data,0,0)}}const text=$("klkStickerText").value.trim();if(text){ctx.font="bold 42px sans-serif";ctx.textAlign="center";ctx.lineWidth=7;ctx.strokeStyle="#222";ctx.fillStyle="#fff";ctx.strokeText(text,256,465,475);ctx.fillText(text,256,465,475)}}
function refresh(){const select=$("klkPack"),previous=select.value;select.replaceChildren();Object.keys(packs).forEach(name=>{const o=document.createElement("option");o.value=o.textContent=name;select.append(o)});if(packs[previous])select.value=previous;const grid=$("klkSaved"),items=packs[select.value]||[];clearSaved.disabled=!items.length;grid.replaceChildren();items.forEach((item,i)=>{const card=document.createElement("div");card.className="klkSavedItem";const choose=document.createElement("button");choose.type="button";choose.className="klkSavedSelect";const img=document.createElement("img");img.src=item.data;img.alt="Sticker guardado "+(i+1);choose.append(img);choose.onclick=()=>{studioEpoch++;imageLoading=false;soundEditor?.reset();chosen=item;notice("Sticker seleccionado. Pulsa Enviar para compartirlo.")};const remove=document.createElement("button");remove.type="button";remove.className="klkSavedDelete";remove.textContent="×";remove.title="Eliminar sticker";remove.setAttribute("aria-label","Eliminar sticker "+(i+1));remove.onclick=event=>{event.preventDefault();event.stopPropagation();if(!confirm("¿Eliminar este sticker solo de este dispositivo?"))return;const current=packs[select.value]||[],removed=current.splice(i,1)[0];if(!persist()){current.splice(i,0,removed);return}if(chosen===removed)chosen=null;refresh();notice("Sticker eliminado.")};card.append(choose,remove);grid.append(card)})}
function open(){studioEpoch++;resetStickerAction();imageLoading=false;studioScope=window.klkStickerScope?.();source=sourceFile=chosen=null;erase=false;notice("Selecciona una imagen. Puedes añadirle sonido.");$("klkStickerText").value="";$("klkStickerFile").value="";soundEditor?.reset();switchStudioTab("create");modal.classList.add("open");refresh();draw()}function close(){studioEpoch++;resetStickerAction();imageLoading=false;studioScope=null;soundEditor?.reset();source=sourceFile=chosen=null;draw();modal.classList.remove("open")}
async function loadForEditing(blob,scope){
 if(!scoped()||scope.uid!==studioScope.uid||scope.chat!==studioScope.chat)throw Error("El chat cambió.");
 const epoch=++studioEpoch;imageLoading=true;source=sourceFile=chosen=null;erase=false;soundEditor?.reset();draw();
 let url;
 try{
  const api=window.klkSoundStickers,isSound=blob.type==="application/vnd.klk.sound-sticker";
  if(isSound&&(!api||!soundEditor))throw Error("El editor de sonido no está disponible.");
  const sound=isSound?await api.unpack(blob):null,image=sound?.i||blob;
  if(!/^image\/(png|jpeg|webp|gif)$/i.test(image.type)||image.size>5*1024*1024)throw Error("Sticker no compatible.");
  url=URL.createObjectURL(image);
  const img=new Image();await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(Error("No se pudo abrir la imagen."));img.src=url});
  if(!scoped()||epoch!==studioEpoch)throw Error("El chat cambió.");
  source=img;sourceFile=new File([image],"sticker-klk",{type:image.type});$("klkStickerText").value="";switchStudioTab("create");draw();
  if(sound){await soundEditor.load(sound.a);if(!soundEditor.audio)throw Error("No se pudo cargar el sonido.");}
  if(scoped()&&epoch===studioEpoch)notice("Sticker listo para editar.");
 }finally{if(url)URL.revokeObjectURL(url);if(epoch===studioEpoch)imageLoading=false;}
}
window.klkOpenStickerEditor=async(blob,scope)=>{try{open();notice("Preparando sticker…");await loadForEditing(blob,scope);}catch(e){if(scoped()){notice(e.message||"No se pudo cargar el sticker.");}throw e;}};
const soundGrid=document.createElement("div");soundGrid.className="klkSavedActions";soundGrid.style.cssText="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px";savedGrid.after(soundGrid);
async function refreshSounds(){const name=$("klkPack").value,epoch=++packEpoch; soundGrid.replaceChildren();if(!scoped())return;try{const entries=await window.klkSoundPackList(name);if(!scoped()||epoch!==packEpoch||name!==$("klkPack").value)return;for(const entry of entries){const card=document.createElement("div"),edit=document.createElement("button"),remove=document.createElement("button");edit.type=remove.type="button";if(entry.blob.type==="application/vnd.klk.sound-sticker")card.append(window.klkSoundStickers.render(entry.blob,true));else{const img=document.createElement("img"),url=URL.createObjectURL(entry.blob);img.alt="Sticker guardado";img.onload=img.onerror=()=>URL.revokeObjectURL(url);img.src=url;img.style.cssText="width:100%;height:80px;object-fit:contain";card.append(img);}edit.textContent="Seleccionar";edit.onclick=()=>{if(scoped())void loadForEditing(entry.blob,studioScope).catch(e=>notice(e.message));};remove.textContent="Quitar";remove.onclick=async()=>{try{if(!scoped()||!confirm("¿Quitar este sticker del paquete?"))return;await window.klkSoundPackRemove(entry,studioScope);await refreshSounds();}catch(e){notice(e.message);}};card.append(edit,remove);soundGrid.append(card);}}catch(e){if(scoped())notice("No se pudieron cargar los stickers con sonido.");}}
async function soundFile(){if(!source&&!chosen)throw Error("Selecciona una imagen para el sticker.");const audio=soundEditor?.audio;const image=chosen?await (await fetch(chosen.data)).blob():sourceFile&&!erase&&!$("klkStickerText").value.trim()?sourceFile:await new Promise(resolve=>canvas.toBlob(resolve,"image/png"));if(!image)throw Error("No se pudo preparar la imagen.");return window.klkSoundStickers.pack(image,audio);}
function refreshAll(){refresh();void refreshSounds();}
launch.onclick=open;$("klkClose").onclick=close;modal.addEventListener("click",e=>{if(e.target===modal)close()});$("klkPack").onchange=refreshAll;clearSaved.onclick=()=>{const name=$("klkPack").value,items=packs[name]||[];if(!items.length){notice("Este paquete ya está vacío.");return}if(!confirm("¿Eliminar todos los stickers del paquete "+name+" solo de este dispositivo?"))return;const previousItems=items.slice();packs[name]=[];if(!persist()){packs[name]=previousItems;return}chosen=null;refresh();notice("Se quitaron "+previousItems.length+" stickers del paquete "+name+".")};
async function importStickers(files){const name=$("klkPack").value;let count=0,duplicates=0,invalid=0;const selected=Array.from(files||[]);const existing=new Set((packs[name]||[]).map(x=>x.data));for(const file of selected){if(!/\.(webp|png|gif)$/i.test(file.name)||file.size>10*1024*1024){invalid++;continue}let url;try{url=URL.createObjectURL(file);const img=new Image();await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=reject;img.src=url});const c=document.createElement("canvas");c.width=c.height=256;const x=c.getContext("2d");const scale=Math.min(256/img.width,256/img.height);x.drawImage(img,(256-img.width*scale)/2,(256-img.height*scale)/2,img.width*scale,img.height*scale);const data=c.toDataURL("image/png");if(data.length>900000){invalid++;continue}if(existing.has(data)){duplicates++;continue}packs[name].push({data,created:Date.now()});existing.add(data);if(!persist()){packs[name].pop();existing.delete(data);break}count++;if(count%10===0){notice("Importados "+count+" de "+selected.length+"...");await new Promise(resolve=>setTimeout(resolve,0))}}catch{invalid++}finally{if(url)URL.revokeObjectURL(url)}}refresh();notice(count+" importados; "+duplicates+" duplicados; "+invalid+" no compatibles. Los GIF se guardan como imagen fija. El almacenamiento local limita la cantidad.")}
$("klkImportFiles").onchange=async e=>{await importStickers(e.target.files);e.target.value=""};
$("klkImportFolder").onchange=async e=>{await importStickers(e.target.files);e.target.value=""};
$("klkStickerFile").onchange=async e=>{const file=e.target.files?.[0];if(!file)return;if(!/^image\/(png|jpeg|webp|gif)$/.test(file.type)||file.size>10*1024*1024){notice("Usa una imagen PNG, JPG, WEBP o GIF de hasta 10 MB.");return}const epoch=++studioEpoch;imageLoading=true;source=null;sourceFile=null;chosen=null;erase=false;draw();try{const url=URL.createObjectURL(file);const img=new Image();img.onload=()=>{if(epoch!==studioEpoch||!scoped()){URL.revokeObjectURL(url);return;}imageLoading=false;source=img;sourceFile=file;draw();URL.revokeObjectURL(url);notice(file.type==="image/gif"?"GIF cargado: se puede enviar animado sin editar o guardar un fotograma estático.":"Imagen lista para editar.")};img.onerror=()=>{URL.revokeObjectURL(url);if(epoch===studioEpoch&&scoped()){imageLoading=false;notice("No se pudo abrir la imagen.");}};img.src=url}catch{if(epoch===studioEpoch){imageLoading=false;notice("No se pudo cargar el archivo.");}}};
$("klkStickerText").oninput=()=>{chosen=null;draw()};$("klkEmoji").onclick=()=>{$("klkStickerText").value+= "😂";chosen=null;draw()};$("klkErase").onclick=()=>{erase=!erase;chosen=null;draw()};$("klkReset").onclick=()=>{erase=false;$("klkStickerText").value="";chosen=null;draw()};
$("klkNewPack").onclick=()=>{const name=prompt("Nombre del paquete (máximo 30 caracteres):");if(!name)return;const clean=name.trim().slice(0,30);if(!clean)return;if(!packs[clean])packs[clean]=[];persist();refresh();$("klkPack").value=clean;refresh()};
$("klkSave").onclick=()=>runStickerAction("save",async({scope,current,check})=>{
 const name=$("klkPack").value;
 if(soundEditor?.audio){
  const packed=await soundFile();check();
  await window.klkSoundPackSave(name,packed,scope);
  if(current()){notice("Sticker con sonido guardado en "+name);void refreshSounds();}
  return;
 }
 const data=chosen?.data||canvas.toDataURL("image/png");
 if(data.length>900000)throw Error("Imagen demasiado grande para guardar localmente.");
 const items=packs[name]||[];
 const existing=items.find(item=>item.data===data);
 if(existing){chosen=existing;notice("El sticker ya está guardado en "+name);return;}
 const item={data,created:Date.now()},previous=items.slice();
 packs[name]=[...items,item].slice(-24);
 if(!persist()){packs[name]=previous;return;}
 chosen=item;refresh();notice("Guardado en "+name);
});
$("klkSend").onclick=()=>runStickerAction("send",async({current,check})=>{
 if(typeof window.klkSendCustomSticker!=="function")throw Error("El servicio de envío no está disponible.");
 let file,type="image";
 if(soundEditor?.audio){file=await soundFile();type="file";}
 else if(["image/gif","image/webp"].includes(sourceFile?.type)&&!chosen&&!erase&&!$("klkStickerText").value.trim())file=sourceFile;
 else{
  const blob=chosen?await(await fetch(chosen.data)).blob():await new Promise(resolve=>canvas.toBlob(resolve,"image/png"));
  if(!blob)throw Error("No se pudo exportar la imagen.");
  file=new File([blob],"sticker-klk.png",{type:"image/png"});
 }
 check();
 await window.klkSendCustomSticker(file,type);
 if(current())close();
});
})();

/* KLK chat sticker card — short tap opens actions; long press stays message selection. */
(()=>{
 "use strict";
 const messages=document.getElementById("messages"),chat=document.getElementById("chat");
 if(!messages||!chat||typeof favoriteDescriptor!=="function")return;
 const css=document.createElement("style");
 css.textContent=`
 #klkStickerActions{position:fixed;inset:auto 10px calc(10px + env(safe-area-inset-bottom,0px));margin:0 auto;width:min(480px,calc(100% - 20px));max-width:none;max-height:calc(100dvh - 32px);padding:0;border:1px solid #e2d3ef;border-radius:24px;background:#fff;color:#292033;box-sizing:border-box;overflow:auto;overscroll-behavior:contain;box-shadow:0 16px 40px #2b16432b;font:15px system-ui}
 #klkStickerActions::backdrop{background:#24133365}
 #klkStickerActions header{position:static;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 16px;background:#f4eafa;color:#56268b;box-shadow:none}
 #klkStickerActions h2{font-size:16px;margin:0;font-weight:750}
 #klkStickerActions button{font:inherit;color:inherit;margin:0;border:0;cursor:pointer;min-height:44px;background:#f5effb;border-radius:14px;padding:10px;text-align:left;width:auto;box-shadow:none}
 #klkStickerActions button:disabled{opacity:.45;cursor:default}
 #klkStickerActions button:focus-visible,#klkStickerActions input:focus-visible,#klkStickerActions select:focus-visible{outline:2px solid #8c43c7;outline-offset:2px}
 #klkStickerActions [data-dismiss]{background:#fff;text-align:center;width:44px;font-size:22px}
 #klkStickerActions .klkStickerPreview{display:grid;place-items:center;height:150px;margin:12px 16px 4px;overflow:hidden;background:#faf7fe;border-radius:16px}
 #klkStickerActions .klkStickerPreview>img,#klkStickerActions .klkStickerPreview .stickerMessage img{max-width:100%;max-height:142px;object-fit:contain}
 #klkStickerActions .klkStickerPreview .stickerMessage{font-size:64px;margin:0;line-height:1.1;text-align:center;max-width:100%}
 #klkStickerActions .klkCardLabel{margin:6px 16px 12px;text-align:center;font-size:13px;color:#64556e;overflow-wrap:anywhere}
 #klkStickerActions .klkStickerActionGrid{padding:0 14px 12px;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
 #klkStickerActions .klkStickerActionGrid button{display:flex;align-items:center;gap:8px;min-height:56px;font-size:14px;font-weight:650;line-height:1.3}
 #klkStickerActions .klkStickerActionGrid button span:first-child{font-size:20px;color:#743bb0;flex:none}
 #klkStickerActions .klkStickerActionGrid button:last-child{grid-column:1/-1}
 #klkStickerActions .klkStickerDetails{padding:16px;display:grid;gap:9px}
 #klkStickerActions .klkStickerDetails[hidden],#klkStickerActions [hidden]{display:none!important}
 #klkStickerActions select,#klkStickerActions input{box-sizing:border-box;width:100%;min-height:44px;padding:8px;border:1px solid #d8c9e8;border-radius:12px;background:#fff;color:#292033;font:inherit}
 #klkStickerActions .klkStickerPackGrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(106px,1fr));gap:8px}
 #klkStickerActions .klkStickerPackGrid article{min-width:0;background:#f7f2fb;border-radius:14px;padding:6px;display:grid;gap:4px}
 #klkStickerActions .klkStickerPackGrid img{width:100%;height:86px;object-fit:contain}
 #klkStickerActions .klkStickerPackGrid button{text-align:center;font-size:13px;padding:6px;background:white}
 #klkStickerActions .klkStickerNotice{margin:0 16px 12px;color:#694192;font-size:13px;min-height:16px;overflow-wrap:anywhere}
 @media(prefers-reduced-motion:no-preference){#klkStickerActions[open]{animation:klkStickerCardIn .16s ease-out}@keyframes klkStickerCardIn{from{transform:translateY(12px);opacity:0}to{transform:none;opacity:1}}}
 html[data-theme=dark] #klkStickerActions{background:#251c30;color:#f6effc;border-color:#5e4772}
 html[data-theme=dark] #klkStickerActions header,html[data-theme=dark] #klkStickerActions button,html[data-theme=dark] #klkStickerActions .klkStickerPreview,html[data-theme=dark] #klkStickerActions .klkStickerPackGrid article{background:#39294d;color:#f6effc}
 html[data-theme=dark] #klkStickerActions .klkCardLabel,html[data-theme=dark] #klkStickerActions .klkStickerNotice{color:#dbc7ef}
 `;document.head.append(css);
 const dialog=document.createElement("dialog");dialog.id="klkStickerActions";dialog.setAttribute("aria-labelledby","klkStickerActionsTitle");
 dialog.innerHTML='<header><h2 id="klkStickerActionsTitle">Sticker KLK</h2><button type="button" data-dismiss aria-label="Cerrar opciones del sticker">×</button></header><div class="klkStickerPreview"></div><p class="klkCardLabel"></p><div class="klkStickerActionGrid"></div><section class="klkStickerDetails" hidden></section><p class="klkStickerNotice" role="status" aria-live="polite"></p>';
 document.body.append(dialog);
 const preview=dialog.querySelector(".klkStickerPreview"),label=dialog.querySelector(".klkCardLabel"),grid=dialog.querySelector(".klkStickerActionGrid"),details=dialog.querySelector(".klkStickerDetails"),notice=dialog.querySelector(".klkStickerNotice");
 let session=null,urls=[],busy=false;
 const getScope=()=>window.klkStickerScope?.();
 function valid(s){
  const now=getScope(),live=s&&window.klkMessageRecords?.get(s.id),d=live?.data;
  return !!(s&&session===s&&dialog.open&&now?.uid===s.uid&&now?.chat===s.chat&&klkRoomVisible(s.chat)&&klkDurableUnlocked()&&!klkIsPrivateChat(activeConversationPeerUid)&&live===s.record&&d&&!d.expiresAt&&!d.viewOnce&&!d.viewOnceOpenedAt&&!d.deletedFor?.includes(s.uid));
 }
 function check(s){if(!valid(s))throw Error("La conversación cambió.");}
 function release(){for(const url of urls)URL.revokeObjectURL(url);urls=[];}
 function reset(){session=null;busy=false;dialog.removeAttribute("aria-busy");release();preview.replaceChildren();grid.replaceChildren();details.replaceChildren();details.hidden=true;notice.textContent="";}
 function close(){if(dialog.open)dialog.close();reset();}
 dialog.querySelector("[data-dismiss]").onclick=close;
 dialog.addEventListener("cancel",e=>{e.preventDefault();close();});
 dialog.addEventListener("click",e=>{if(e.target===dialog)close();});
 document.addEventListener("visibilitychange",()=>{if(document.hidden)close();});
 auth?.onAuthStateChanged(()=>{if(session&&!valid(session))close();});
 const observer=new MutationObserver(()=>{if(session&&!valid(session))close();});
 observer.observe(chat,{attributes:true,attributeFilter:["class","style"]});
 observer.observe(messages,{childList:true});
 const lock=document.getElementById("biometricLock");if(lock)observer.observe(lock,{attributes:true,attributeFilter:["style","class"]});
 function button(parent,text,fn,icon=""){
  const b=document.createElement("button");b.type="button";
  if(icon){const i=document.createElement("span");i.setAttribute("aria-hidden","true");i.textContent=icon;b.append(i);}
  const t=document.createElement("span");t.textContent=text;b.append(t);b.onclick=fn;parent.append(b);return b;
 }
 function image(blob,parent){const img=document.createElement("img"),url=URL.createObjectURL(blob);urls.push(url);img.src=url;img.alt="Sticker";parent.append(img);}
 function thumb(blob,parent,audible=false){if(blob.type==="application/vnd.klk.sound-sticker")parent.append(window.klkSoundStickers.render(blob,!audible));else image(blob,parent);}
 async function hash(blob){return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",await blob.arrayBuffer())),x=>x.toString(16).padStart(2,"0")).join("");}
 function catalogChoice(value){return [...stickerItemsGrid.querySelectorAll("[data-sticker]")].find(b=>b.dataset.sticker===value);}
 function descriptor(record,target){
  if(record?.conversationId!==getScope()?.chat)return null;
  const base=favoriteDescriptor(record);if(base)return base;
  const d=record?.data;
  if(!d||!klkIsStickerMedia(d)||d.expiresAt||d.viewOnce||d.viewOnceOpenedAt)return null;
  const url=target?.currentSrc||target?.src;
  // Legacy cached images may have a locally generated object URL rather than localMediaUrl.
  if(typeof url==="string"&&url.startsWith("blob:")&&new URL(url).origin===location.origin)return {url};
  return null;
 }
 async function prepare(s){
  const desc=descriptor(s.record,s.target);if(!desc)throw Error("El sticker no está disponible todavía.");
  let blob;
  if(desc.url){
   const response=await fetch(desc.url);if(!response.ok)throw Error("No se pudo abrir el sticker.");blob=await response.blob();
  }else{
   // Catalog assets are bundled locally. A basic emoji/label can be edited as a new image.
   const img=s.target.querySelector("img");
   if(img&&img.getAttribute("src")){
    const src=new URL(img.getAttribute("src"),location.href);
    if(src.origin!==location.origin||!src.pathname.includes("/assets/"))throw Error("Imagen de catálogo no disponible.");
    const response=await fetch(src.href);if(!response.ok)throw Error("No se pudo cargar el diseño.");blob=await response.blob();
   }else{
    const canvas=document.createElement("canvas");canvas.width=canvas.height=512;
    const c=canvas.getContext("2d"),value=s.target.textContent.trim()||desc.value;
    c.textAlign="center";c.textBaseline="middle";c.fillStyle="#743bb0";c.font=(value.length<=4?"240":"80")+"px system-ui";c.fillText(value,256,256,480);
    blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/png"));
   }
  }
  check(s);
  if(!blob||!favoriteMime.test(blob.type)||!blob.size||blob.size>5*1024*1024)throw Error("Sticker no compatible o mayor de 5 MB.");
  if(blob.type==="application/vnd.klk.sound-sticker")await window.klkSoundStickers.unpack(blob);
  const digest=await hash(blob);check(s);
  return {blob,digest,entry:desc.key?{key:desc.key,value:desc.value}:{key:"media:"+digest,blob},catalog:desc.value};
 }
 async function run(s,fn){
  if(!valid(s)||busy)return;busy=true;notice.textContent="";dialog.setAttribute("aria-busy","true");
  try{await fn();}catch(e){if(valid(s))notice.textContent=e.message||"No se pudo completar la acción.";}
  finally{if(session===s){busy=false;dialog.removeAttribute("aria-busy");}}
 }
 function packNames(entries){return [...new Set(["Mis stickers",...entries.filter(x=>x.soundPack).map(x=>x.soundPack)])];}
 async function showPacks(s,add){
  const entries=await readFavoriteItems(s.uid);check(s);
  grid.hidden=true;details.hidden=false;details.replaceChildren();
  button(details,"‹ Volver",()=>{details.hidden=true;grid.hidden=false;notice.textContent="";});
  const heading=document.createElement("strong");heading.textContent=add?"Añadir a paquete":"Mis paquetes de stickers";details.append(heading);
  const select=document.createElement("select");select.setAttribute("aria-label","Paquete de stickers");for(const name of packNames(entries)){const o=document.createElement("option");o.value=o.textContent=name;select.append(o);}details.append(select);
  const containing=entries.find(x=>x.soundPack&&x.key==="pack:"+x.soundPack+":"+s.prepared.digest);if(containing)select.value=containing.soundPack;
  if(add){
   const input=document.createElement("input");input.maxLength=30;input.placeholder="O escribe un paquete nuevo";input.setAttribute("aria-label","Nombre de paquete nuevo");details.append(input);
   button(details,"Guardar en paquete",()=>void run(s,async()=>{
    check(s);const name=input.value.trim()||select.value,p=s.prepared;
    await writeFavorite(s.uid,{key:"pack:"+name+":"+p.digest,soundPack:name,blob:p.blob});
    check(s);notice.textContent="Sticker guardado en "+name+".";details.hidden=true;grid.hidden=false;
   }),"＋");
  }else{
   const list=document.createElement("div");list.className="klkStickerPackGrid";details.append(list);
   const refresh=()=>{
    list.replaceChildren();const items=entries.filter(x=>x.soundPack===select.value&&x.blob);
    if(!items.length){const p=document.createElement("p");p.textContent="Este paquete está vacío.";list.append(p);}
    for(const item of items){
     const card=document.createElement("article");thumb(item.blob,card);list.append(card);
     button(card,"Enviar",()=>void run(s,async()=>{check(s);const sound=item.blob.type==="application/vnd.klk.sound-sticker",ext=sound?"klks":item.blob.type.split("/")[1].replace("jpeg","jpg");await window.klkSendCustomSticker(new File([item.blob],"sticker-klk."+ext,{type:item.blob.type}),sound?"file":"image");if(valid(s))close();}));
     button(card,"Quitar",()=>void run(s,async()=>{check(s);await writeFavorite(s.uid,item,true);check(s);entries.splice(entries.indexOf(item),1);refresh();}));
    }
   };select.onchange=refresh;refresh();
  }
 }
 function showCatalog(s){
  const choice=catalogChoice(s.prepared.catalog);if(!choice)return false;
  const pack=choice.dataset.klkStickerPack||(s.prepared.catalog.startsWith("KLK:B")?"animados":s.prepared.catalog.startsWith("KLK:")?"all":"basicos");
  close();
  if(!stickersPanel.classList.contains("open"))stickersToggle.click();
  activeStickerPack=pack;activeStickerMode="sticker";activeStickerCategory="recent";if(stickerSearch)stickerSearch.value="";updateStickerPicker();return true;
 }
 function createActions(s){
  grid.hidden=false;grid.replaceChildren();
  const p=s.prepared,fav=button(grid,"Añadir a favoritos",()=>void run(s,async()=>{
   const entries=await readFavoriteItems(s.uid);check(s);const remove=entries.some(x=>x.key===p.entry.key);
   await writeFavorite(s.uid,p.entry,remove);check(s);await loadFavoriteItems();check(s);
   fav.lastElementChild.textContent=remove?"Añadir a favoritos":"Quitar de favoritos";notice.textContent=remove?"Sticker quitado de favoritos.":"Sticker añadido a favoritos.";
  }),"☆");
  button(grid,"Añadir al paquete",()=>void run(s,()=>showPacks(s,true)),"＋");
  button(grid,"Editar sticker",()=>void run(s,async()=>{check(s);const scope={uid:s.uid,chat:s.chat};close();await window.klkOpenStickerEditor(p.blob,scope);}),"✎");
  button(grid,"Crear el tuyo",()=>{if(valid(s)){close();document.querySelector("#stickersPanel .stickerContentArea > .stickerChoice")?.click();}},"✦");
  button(grid,"Ver paquete de stickers",()=>void run(s,async()=>{if(!showCatalog(s))await showPacks(s,false);}),"▦");
  return fav;
 }
 messages.addEventListener("click",e=>{
  if(e.defaultPrevented||dialog.open||document.querySelector(".klkMessageSelectionBar:not([hidden])"))return;
  const target=e.target.closest?.(".messageStickerImage,.stickerMessage,.klkSoundSticker"),node=target?.closest(".msg[data-message-id]");
  if(!node||!messages.contains(node)||target.closest(".klkQuotedMessage"))return;
  const id=node.dataset.messageId,record=window.klkMessageRecords?.get(id),scope=getScope();
  if(!scope?.uid||!scope.chat||!record||record.data?.expiresAt||record.data?.viewOnce||record.data?.viewOnceOpenedAt||record.data?.deletedFor?.includes(scope.uid)||!descriptor(record,target)||!klkDurableUnlocked()||!klkRoomVisible(scope.chat)||klkIsPrivateChat(activeConversationPeerUid))return;
  e.preventDefault();e.stopImmediatePropagation();
  reset();grid.hidden=false;
  const s=session={...scope,id,record,target};
  const copy=target.cloneNode(true);copy.removeAttribute("id");copy.removeAttribute("tabindex");
  if(copy.classList.contains("klkSoundSticker"))preview.textContent="♪";else preview.append(copy);
  label.textContent=record.data.fileName||"Sticker de KLK Familia";notice.textContent="Preparando opciones…";
  button(grid,"Crear el tuyo",()=>{if(valid(s)){close();document.querySelector("#stickersPanel .stickerContentArea > .stickerChoice")?.click();}},"✦");
  dialog.showModal();dialog.querySelector("[data-dismiss]").focus();
  void (async()=>{
   try{
    const prepared=await prepare(s);check(s);s.prepared=prepared;
    if(prepared.blob.type==="application/vnd.klk.sound-sticker"){preview.replaceChildren();thumb(prepared.blob,preview,true);}
    const fav=createActions(s);const items=await readFavoriteItems(s.uid);check(s);
    fav.lastElementChild.textContent=items.some(x=>x.key===prepared.entry.key)?"Quitar de favoritos":"Añadir a favoritos";notice.textContent="";
   }catch(error){if(valid(s))notice.textContent=error.message||"No se pudo preparar el sticker.";}
  })();
 },true);
})();
