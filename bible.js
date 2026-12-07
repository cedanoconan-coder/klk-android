(() => {
  "use strict";
  const API = "https://bible-api.com/data";
  const editions = {
    rv1909: { label: "Reina-Valera 1909", short: "RV1909", speech: "es-ES" },
    kjv: { label: "King James Version", short: "KJV", speech: "en-US" }
  };
  const books = [["GEN","Génesis",50],["EXO","Éxodo",40],["LEV","Levítico",27],["NUM","Números",36],["DEU","Deuteronomio",34],["JOS","Josué",24],["JDG","Jueces",21],["RUT","Rut",4],["1SA","1 Samuel",31],["2SA","2 Samuel",24],["1KI","1 Reyes",22],["2KI","2 Reyes",25],["1CH","1 Crónicas",29],["2CH","2 Crónicas",36],["EZR","Esdras",10],["NEH","Nehemías",13],["EST","Ester",10],["JOB","Job",42],["PSA","Salmos",150],["PRO","Proverbios",31],["ECC","Eclesiastés",12],["SNG","Cantares",8],["ISA","Isaías",66],["JER","Jeremías",52],["LAM","Lamentaciones",5],["EZK","Ezequiel",48],["DAN","Daniel",12],["HOS","Oseas",14],["JOL","Joel",3],["AMO","Amós",9],["OBA","Abdías",1],["JON","Jonás",4],["MIC","Miqueas",7],["NAM","Nahúm",3],["HAB","Habacuc",3],["ZEP","Sofonías",3],["HAG","Hageo",2],["ZEC","Zacarías",14],["MAL","Malaquías",4],["MAT","Mateo",28],["MRK","Marcos",16],["LUK","Lucas",24],["JHN","Juan",21],["ACT","Hechos",28],["ROM","Romanos",16],["1CO","1 Corintios",16],["2CO","2 Corintios",13],["GAL","Gálatas",6],["EPH","Efesios",6],["PHP","Filipenses",4],["COL","Colosenses",4],["1TH","1 Tesalonicenses",5],["2TH","2 Tesalonicenses",3],["1TI","1 Timoteo",6],["2TI","2 Timoteo",4],["TIT","Tito",3],["PHM","Filemón",1],["HEB","Hebreos",13],["JAS","Santiago",5],["1PE","1 Pedro",5],["2PE","2 Pedro",3],["1JN","1 Juan",5],["2JN","2 Juan",1],["3JN","3 Juan",1],["JUD","Judas",1],["REV","Apocalipsis",22]];

  const $ = id => document.getElementById(id);
  const nativeTts = (() => {
    const capacitor = window.Capacitor;
    if (!capacitor?.isNativePlatform?.()) return null;
    return capacitor.Plugins?.TextToSpeech
      || (typeof capacitor.registerPlugin === "function" ? capacitor.registerPlugin("TextToSpeech") : null);
  })();
  const css = document.createElement("style");
  css.textContent = `
    #klkBibleEntry{display:flex;align-items:center;gap:12px;width:calc(100% - 28px);margin:10px 14px 16px;padding:14px;border:1px solid var(--klk-line,#e7ebea);border-radius:15px;background:var(--klk-surface,#fff);color:var(--klk-text,#17211e);text-align:left;font-size:16px}
    #klkBibleEntry span:first-child{display:grid;place-items:center;width:44px;height:44px;border-radius:13px;background:#efe7ff;font-size:25px}
    #klkBibleEntry small{display:block;margin-top:3px;color:var(--klk-muted,#68736f);font-size:13px}
    #klkBibleReader[hidden],#klkBibleCardDialog[hidden]{display:none!important}
    #klkBibleReader{position:fixed;z-index:1000000;inset:0;overflow:auto;background:#f5f7f6;color:#17211e;font:16px/1.45 Arial,sans-serif;padding-bottom:env(safe-area-inset-bottom)}
    .klkBibleShell{max-width:620px;min-height:100dvh;margin:auto;background:#fff;padding-bottom:28px}
    .klkBibleTop{position:sticky;top:0;z-index:2;display:flex;align-items:center;gap:12px;padding:calc(10px + env(safe-area-inset-top)) 16px 10px;background:#ffffffed;border-bottom:1px solid #e7ebea;backdrop-filter:blur(12px)}
    .klkBibleTop h2{margin:0;font-size:20px}.klkBibleBack,.klkBibleBtn{border:0;border-radius:22px;padding:10px 14px;background:#075e54;color:white;font:700 15px Arial,sans-serif;min-height:42px}.klkBibleBack{background:#e4f3ee;color:#075e54}
    .klkBibleBody{padding:16px}.klkBibleHint{color:#68736f;font-size:13px;line-height:1.5}.klkBibleFields{display:grid;grid-template-columns:1fr .65fr;gap:10px}.klkBibleField{margin-bottom:10px}.klkBibleField label{display:block;margin-bottom:5px;color:#68736f;font-size:13px;font-weight:700}.klkBibleField select{width:100%;min-height:46px;padding:9px 12px;border:1px solid #e0e5e3;border-radius:12px;background:#fff;color:#17211e;font:16px Arial,sans-serif}
    .klkBibleControls{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:10px 0}.klkBibleBtn.secondary{background:#e4f3ee;color:#075e54}.klkBibleBtn:disabled{opacity:.5}.klkBibleFont{margin-left:auto;display:flex;gap:6px}.klkBibleFont button{min-width:40px;border:0;border-radius:18px;padding:8px;background:#e4f3ee;color:#075e54;font-weight:700}
    #klkBibleStatus{min-height:22px;margin:8px 0;color:#68736f;font-size:13px}.klkBiblePage{margin:14px 1px;padding:18px 16px 20px 20px;border:1px solid #e8e1d2;border-left:5px solid #ded4bd;border-radius:5px 14px 14px 5px;background:#fffdf6;box-shadow:3px 4px 0 #eee8da,6px 8px 0 #f5f1e9,0 10px 26px #372b1510;transform-origin:left center;backface-visibility:hidden}.klkBiblePage.turn{animation:klkBiblePageTurn .62s cubic-bezier(.2,.68,.25,1) both}@keyframes klkBiblePageTurn{0%{transform:perspective(1100px) rotateY(-76deg);opacity:.3}62%{opacity:1}100%{transform:perspective(1100px) rotateY(0);opacity:1}}
    .klkBibleTitle{text-align:center;margin:0 0 12px;color:#45564c;font:700 19px Georgia,serif}.klkBibleVerse{display:grid;grid-template-columns:25px 1fr;gap:8px;padding:9px 1px;border-bottom:1px solid #eee8da;font:16px/1.65 Georgia,'Times New Roman',serif}.klkBibleVerse input{width:19px;height:19px;margin:3px 0;accent-color:#075e54}.klkBibleNum{color:#977d4f;font:700 12px Arial,sans-serif}
    #klkBibleCardDialog{position:fixed;z-index:1000001;inset:0;display:flex;align-items:flex-end;justify-content:center;background:#0a151277;padding:12px}#klkBibleCardDialog[hidden]{display:none}.klkBibleDialog{width:min(100%,500px);max-height:94dvh;overflow:auto;padding:16px;border-radius:22px 22px 12px 12px;background:#fff}.klkBibleDialogHead{display:flex;justify-content:space-between;align-items:center}.klkBibleDialogHead h3{margin:0;font-size:20px}.klkBibleCardCanvas{display:block;width:min(100%,240px);height:auto;aspect-ratio:9/16;margin:12px auto;border-radius:14px;box-shadow:0 12px 30px #0002}.klkBibleCaption{width:100%;min-height:58px;padding:10px;border:1px solid #e0e5e3;border-radius:10px;font:14px/1.4 Arial,sans-serif}.klkBibleDialogActions{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}.klkBibleDialogActions button{flex:1 1 130px}
    @media(prefers-reduced-motion:reduce){.klkBiblePage.turn{animation:none!important}}@media(max-width:370px){.klkBibleBody{padding:12px}.klkBibleControls .klkBibleBtn{font-size:13px;padding:9px 11px}}
  `;
  document.head.append(css);

  function mount() {
    const tools = $("toolsPanel");
    if (!tools || $("klkBibleEntry")) return;
    const entry = document.createElement("button");
    entry.id = "klkBibleEntry"; entry.type = "button";
    entry.innerHTML = '<span aria-hidden="true">📖</span><span><strong>Biblia</strong><small>Lee, escucha y comparte versículos</small></span>';
    const intro = tools.querySelector(".klkSettingsIntro");
    if (intro) intro.insertAdjacentElement("afterend", entry); else tools.prepend(entry);

    const reader = document.createElement("section");
    reader.id = "klkBibleReader"; reader.hidden = true; reader.setAttribute("aria-label", "Biblia");
    reader.innerHTML = `
      <div class="klkBibleShell"><header class="klkBibleTop"><button class="klkBibleBack" id="klkBibleClose" type="button">‹ Herramientas</button><h2>📖 Biblia</h2></header>
      <main class="klkBibleBody"><p id="klkBibleStatus" role="status" aria-live="polite">Elige un libro y capítulo.</p>
      <div class="klkBibleField"><label for="klkBibleEdition">Idioma y versión</label><select id="klkBibleEdition"><option value="rv1909">Español · Reina-Valera 1909</option><option value="kjv">English · King James Version</option></select></div>
      <div class="klkBibleFields"><div class="klkBibleField"><label for="klkBibleBook">Libro</label><select id="klkBibleBook"></select></div><div class="klkBibleField"><label for="klkBibleChapter">Capítulo</label><select id="klkBibleChapter"></select></div></div>
      <div class="klkBibleControls"><button class="klkBibleBtn" id="klkBibleListen" type="button">▶ Escuchar</button><button class="klkBibleBtn secondary" id="klkBiblePause" type="button" disabled>⏸ Pausar</button><button class="klkBibleBtn secondary" id="klkBibleStop" type="button" disabled>■ Detener</button><span class="klkBibleFont"><button id="klkBibleSmaller" type="button" aria-label="Reducir letra">A−</button><button id="klkBibleLarger" type="button" aria-label="Aumentar letra">A＋</button></span></div>
      <button class="klkBibleBtn secondary" id="klkBibleMakeCard" type="button" disabled>Compartir versículo en Novedades</button>
      <article class="klkBiblePage" id="klkBiblePage"><h3 class="klkBibleTitle" id="klkBiblePageTitle">Elige un capítulo</h3><div id="klkBibleVerses"></div></article>
      <p class="klkBibleHint">La consulta de textos requiere Internet. Los pasajes se solicitan a bible-api.com; tus mensajes personales no se envían con esa consulta.</p></main></div>`;
    document.body.append(reader);

    const dialog = document.createElement("section");
    dialog.id = "klkBibleCardDialog"; dialog.hidden = true; dialog.setAttribute("role", "dialog"); dialog.setAttribute("aria-modal", "true"); dialog.setAttribute("aria-labelledby", "klkBibleCardHeading");
    dialog.innerHTML = `<div class="klkBibleDialog"><div class="klkBibleDialogHead"><h3 id="klkBibleCardHeading">Tarjeta para Novedades</h3><button id="klkBibleCardClose" class="klkBibleBack" type="button" aria-label="Cerrar">×</button></div><canvas id="klkBibleCanvas" class="klkBibleCardCanvas" width="1080" height="1920"></canvas><textarea id="klkBibleCaption" class="klkBibleCaption" maxlength="500" aria-label="Texto para el estado"></textarea><p class="klkBibleHint">La tarjeta se prepara en el editor de estados; revisa el borrador y pulsa Publicar cuando esté listo.</p><div class="klkBibleDialogActions"><button class="klkBibleBtn secondary" id="klkBibleCopy" type="button">Copiar texto</button><button class="klkBibleBtn secondary" id="klkBibleDownload" type="button">Descargar tarjeta</button><button class="klkBibleBtn" id="klkBibleUseStatus" type="button">Usar tarjeta en Novedades</button></div></div>`;
    document.body.append(dialog);

    const edition = $("klkBibleEdition"), bibleBook = $("klkBibleBook"), bibleChapter = $("klkBibleChapter"), list = $("klkBibleVerses"), page = $("klkBiblePage"), status = $("klkBibleStatus"), makeCard = $("klkBibleMakeCard");
    const cache = new Map(); let current = [], fontScale = 1, speaking = false, readIndex = 0, request = 0, speechRun = 0, activeSpeechLanguage = "";
    books.forEach(([code, name]) => { const option = document.createElement("option"); option.value = code; option.textContent = name; bibleBook.append(option); });
    bibleBook.value = "PSA";
    function pageTurn() { page.classList.remove("turn"); void page.offsetWidth; page.classList.add("turn"); page.addEventListener("animationend", () => page.classList.remove("turn"), { once: true }); }
    function setSpeechControls(active) {
      $("klkBiblePause").disabled = !active || !!nativeTts;
      $("klkBibleStop").disabled = !active;
      $("klkBiblePause").textContent = "⏸ Pausar";
    }
    function stopSpeech() {
      speechRun++;
      speaking = false;
      if ("speechSynthesis" in window) speechSynthesis.cancel();
      if (nativeTts && typeof nativeTts.stop === "function") Promise.resolve(nativeTts.stop()).catch(() => {});
      setSpeechControls(false);
    }
    function speechFailure(error, run) {
      if (run !== speechRun) return;
      speaking = false;
      setSpeechControls(false);
      status.textContent = nativeTts
        ? "Android no pudo iniciar la voz. Revisa el motor de texto a voz y descarga Español en los ajustes del teléfono."
        : "No se pudo leer. Comprueba que haya una voz para el idioma elegido.";
      console.warn("Error de lectura bíblica:", error);
    }
    async function resolveNativeLanguage(target) {
      if (!nativeTts || typeof nativeTts.getSupportedLanguages !== "function") return target;
      try {
        const result = await nativeTts.getSupportedLanguages();
        const languages = Array.isArray(result) ? result : (result?.languages || []);
        const normalized = target.toLowerCase();
        return languages.find(lang => String(lang).toLowerCase() === normalized)
          || languages.find(lang => String(lang).toLowerCase().startsWith(normalized.split("-")[0] + "-"))
          || null;
      } catch (error) {
        return target;
      }
    }
    function say(text, onend, onerror, run = speechRun) {
      const lang = activeSpeechLanguage || editions[edition.value].speech;
      if (nativeTts && typeof nativeTts.speak === "function") {
        status.textContent = "Reproduciendo con la voz del teléfono…";
        nativeTts.speak({ text, lang, rate: .95, pitch: 1.0, volume: 1.0 })
          .then(() => { if (run === speechRun && speaking && onend) onend(); })
          .catch(error => { if (run === speechRun) (onerror || (e => speechFailure(e, run)))(error); });
        return true;
      }
      if (!("speechSynthesis" in window) || !("SpeechSynthesisUtterance" in window)) {
        status.textContent = "La lectura en voz alta no está disponible en este dispositivo.";
        return false;
      }
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = lang;
      utterance.rate = .95;
      const voices = speechSynthesis.getVoices();
      const voice = voices.find(item => item.lang.toLowerCase() === lang.toLowerCase())
        || voices.find(item => item.lang.toLowerCase().startsWith(lang.split("-")[0].toLowerCase() + "-"));
      if (voice) utterance.voice = voice;
      utterance.onstart = () => { if (run === speechRun) status.textContent = "Reproduciendo con la voz del teléfono…"; };
      utterance.onend = () => { if (run === speechRun && onend) onend(); };
      utterance.onerror = error => { if (run === speechRun) (onerror || (e => speechFailure(e, run)))(error); };
      speechSynthesis.speak(utterance);
      return true;
    }
    async function startVerse(verse) {
      stopSpeech();
      const run = ++speechRun;
      speaking = true;
      setSpeechControls(true);
      status.textContent = "Preparando la voz del teléfono…";
      const language = await resolveNativeLanguage(editions[edition.value].speech);
      if (run !== speechRun) return;
      if (!language) { speechFailure(new Error("No hay una voz para este idioma"), run); return; }
      activeSpeechLanguage = language;
      say(verse.text, () => { speaking = false; setSpeechControls(false); }, error => speechFailure(error, run), run);
    }
    function speakVerse(verse) { startVerse(verse); }
    async function loadChapter() {
      stopSpeech(); makeCard.disabled = true; const currentRequest = ++request; const item = books.find(row => row[0] === bibleBook.value); const chapterNumber = Number(bibleChapter.value || 1); const lang = edition.value;
      if (!item) return; status.textContent = `Cargando ${item[1]} ${chapterNumber} · ${editions[lang].label}…`; list.replaceChildren(); $("klkBiblePageTitle").textContent = `${item[1]} ${chapterNumber}`; pageTurn();
      const key = `${lang}:${item[0]}/${chapterNumber}`;
      try { let data = cache.get(key); if (!data) { const response = await fetch(`${API}/${lang}/${item[0]}/${chapterNumber}`, { headers: { Accept: "application/json" } }); if (!response.ok) throw new Error("API request failed"); data = await response.json(); cache.set(key, data); } if (currentRequest !== request) return;
        current = (data.verses || []).map(row => ({ number: Number(row.verse), text: String(row.text || "").trim() })); if (!current.length) throw new Error("No verses returned");
        current.forEach(verse => { const row = document.createElement("label"); row.className = "klkBibleVerse"; const check = document.createElement("input"); check.type = "checkbox"; check.setAttribute("aria-label", `Seleccionar versículo ${verse.number}`); const text = document.createElement("span"); text.style.fontSize = `${16 * fontScale}px`; const number = document.createElement("strong"); number.className = "klkBibleNum"; number.textContent = `${verse.number} `; text.append(number, document.createTextNode(verse.text)); check.addEventListener("change", () => { if (check.checked) { list.querySelectorAll("input").forEach(other => { if (other !== check) other.checked = false; }); speakVerse(verse); } makeCard.disabled = !list.querySelector("input:checked"); }); row.append(check, text); list.append(row); });
        status.textContent = `${item[1]} ${chapterNumber} · ${current.length} versículos · ${editions[lang].short}`;
      } catch (error) { if (currentRequest !== request) return; current = []; status.textContent = "No se pudo cargar el capítulo. Comprueba la conexión e inténtalo de nuevo."; }
    }
    function fillChapters(shouldLoad = true) { bibleChapter.replaceChildren(); const item = books.find(row => row[0] === bibleBook.value); for (let i = 1; i <= (item?.[2] || 1); i++) { const option = document.createElement("option"); option.value = String(i); option.textContent = String(i); bibleChapter.append(option); } if (shouldLoad) loadChapter(); }
    function openReader() { if (window.klkNavigateTab) window.klkNavigateTab("tools"); reader.hidden = false; reader.setAttribute("aria-hidden", "false"); loadChapter(); }
    function closeReader() { stopSpeech(); request++; reader.hidden = true; reader.setAttribute("aria-hidden", "true"); entry.focus(); }
    entry.addEventListener("click", openReader); $("klkBibleClose").addEventListener("click", closeReader); edition.addEventListener("change", loadChapter); bibleBook.addEventListener("change", fillChapters); bibleChapter.addEventListener("change", loadChapter);
    $("klkBibleListen").addEventListener("click", async () => {
      if (!current.length) { status.textContent = "Espera a que cargue el capítulo y vuelve a tocar Escuchar."; return; }
      if (!nativeTts && (!("speechSynthesis" in window) || !("SpeechSynthesisUtterance" in window))) {
        status.textContent = "La lectura en voz alta no está disponible en este dispositivo.";
        return;
      }
      stopSpeech();
      const run = ++speechRun;
      speaking = true;
      readIndex = 0;
      setSpeechControls(true);
      status.textContent = "Preparando la voz del teléfono…";
      const language = await resolveNativeLanguage(editions[edition.value].speech);
      if (run !== speechRun) return;
      if (!language) { speechFailure(new Error("No hay una voz para este idioma"), run); return; }
      activeSpeechLanguage = language;
      readNext(run);
    });
    function readNext(run = speechRun) {
      if (!speaking || run !== speechRun) return;
      if (readIndex >= current.length) {
        speaking = false;
        setSpeechControls(false);
        status.textContent = "Terminó la lectura del capítulo.";
        return;
      }
      status.textContent = `Leyendo versículo ${readIndex + 1} de ${current.length}…`;
      say(current[readIndex].text, () => { if (run !== speechRun) return; readIndex++; readNext(run); }, error => speechFailure(error, run), run);
    }
    $("klkBiblePause").addEventListener("click", () => {
      if (!speaking || nativeTts) return;
      if (speechSynthesis.paused) { speechSynthesis.resume(); $("klkBiblePause").textContent = "⏸ Pausar"; }
      else { speechSynthesis.pause(); $("klkBiblePause").textContent = "▶ Continuar"; }
    });
    $("klkBibleStop").addEventListener("click", stopSpeech);
    function setFont(value) { fontScale = Math.max(.85, Math.min(1.6, Math.round(value * 10) / 10)); list.querySelectorAll(".klkBibleVerse span:last-child").forEach(node => { node.style.fontSize = `${16 * fontScale}px`; }); }
    $("klkBibleSmaller").addEventListener("click", () => setFont(fontScale - .1)); $("klkBibleLarger").addEventListener("click", () => setFont(fontScale + .1));
    function selection() { const checked = list.querySelector("input:checked"), item = books.find(row => row[0] === bibleBook.value); if (!checked || !item) return null; const number = Number(checked.getAttribute("aria-label").replace(/\D/g, "")); const verse = current.find(row => row.number === number); if (!verse) return null; const ref = `${item[1]} ${bibleChapter.value}:${number}`; return { verse, ref, edition: editions[edition.value], text: `${ref}\n${verse.text}\n— ${editions[edition.value].label}` }; }
    function drawCard(text, ref, lang) { const canvas = $("klkBibleCanvas"), ctx = canvas.getContext("2d"), w = canvas.width, h = canvas.height; const gradient = ctx.createLinearGradient(0, 0, w, h); gradient.addColorStop(0, "#32105f"); gradient.addColorStop(.55, "#58319a"); gradient.addColorStop(1, "#075e54"); ctx.fillStyle = gradient; ctx.fillRect(0, 0, w, h); ctx.fillStyle = "#ffffff12"; ctx.beginPath(); ctx.arc(930, 165, 330, 0, Math.PI * 2); ctx.fill(); ctx.beginPath(); ctx.arc(120, 1760, 300, 0, Math.PI * 2); ctx.fill(); ctx.textAlign = "center"; ctx.fillStyle = "#fff"; ctx.font = "700 42px Arial"; ctx.fillText("KLK FAMILIA", w / 2, 155); ctx.fillStyle = "#efe7ff"; ctx.font = "700 28px Arial"; ctx.fillText(lang.short, w / 2, 218); const x = 92, y = 330, cw = w - 184, ch = 1260; ctx.fillStyle = "#fffdf7"; ctx.beginPath(); ctx.roundRect(x, y, cw, ch, 46); ctx.fill(); ctx.fillStyle = "#6b40b7"; ctx.font = "700 30px Arial"; ctx.fillText(lang.short === "KJV" ? "A VERSE FOR YOU" : "UN VERSÍCULO PARA TI", w / 2, y + 95); let size = 62, lines = []; const words = text.split(/\s+/), maxWidth = cw - 130; const wrap = fontSize => { ctx.font = `${fontSize}px Georgia, serif`; const out = []; let line = ""; words.forEach(word => { const test = line ? `${line} ${word}` : word; if (ctx.measureText(test).width > maxWidth && line) { out.push(line); line = word; } else line = test; }); if (line) out.push(line); return out; }; lines = wrap(size); while (lines.length * size * 1.42 > 900 && size > 30) { size -= 2; lines = wrap(size); } ctx.fillStyle = "#252a26"; ctx.font = `${size}px Georgia, serif`; ctx.textBaseline = "middle"; const lineHeight = size * 1.42, y0 = y + 175 + (900 - lines.length * lineHeight) / 2; lines.forEach((line, i) => ctx.fillText(line, w / 2, y0 + i * lineHeight, maxWidth)); ctx.textBaseline = "alphabetic"; ctx.fillStyle = "#6b40b7"; ctx.font = "700 34px Arial"; ctx.fillText(ref, w / 2, y + ch - 130); ctx.fillStyle = "#667078"; ctx.font = "24px Arial"; ctx.fillText(lang.label, w / 2, y + ch - 75); ctx.fillStyle = "#fff"; ctx.font = "26px Arial"; ctx.fillText("Comparte esperanza", w / 2, h - 110); }
    function blob() { return new Promise((resolve, reject) => $("klkBibleCanvas").toBlob(result => result ? resolve(result) : reject(new Error("No se pudo crear la tarjeta")), "image/png")); }
    makeCard.addEventListener("click", () => { const picked = selection(); if (!picked) return; $("klkBibleCaption").value = picked.text; drawCard(picked.verse.text, picked.ref, picked.edition); dialog.hidden = false; });
    $("klkBibleCardClose").addEventListener("click", () => { dialog.hidden = true; });
    $("klkBibleCopy").addEventListener("click", async () => { try { await navigator.clipboard.writeText($("klkBibleCaption").value); } catch (error) { $("klkBibleCaption").select(); document.execCommand("copy"); } status.textContent = "Texto copiado para pegar en el chat o en un estado."; });
    $("klkBibleDownload").addEventListener("click", async () => { try { const url = URL.createObjectURL(await blob()), link = document.createElement("a"); link.href = url; link.download = "klk-tarjeta-biblica.png"; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1500); } catch (error) { status.textContent = "No se pudo descargar la tarjeta."; } });
    $("klkBibleUseStatus").addEventListener("click", async () => {
      const input = $("statusPhoto"), caption = $("statusText"), openStatus = $("addStatusButton");
      if (!input || !caption || !openStatus || typeof DataTransfer === "undefined") { status.textContent = "No encontré el editor de Novedades disponible."; return; }
      try {
        const picked = selection(); if (!picked) return; const file = new File([await blob()], "klk-tarjeta-biblica.png", { type: "image/png" });
        const transfer = new DataTransfer(); transfer.items.add(file); input.files = transfer.files; caption.value = picked.ref; window.klkStatusEditedFiles = [];
        dialog.hidden = true; closeReader(); if (window.klkNavigateTab) window.klkNavigateTab("updates"); openStatus.click();
        input.dispatchEvent(new Event("change", { bubbles: true }));
        const feedback = $("statusFeedback"); if (feedback) feedback.textContent = "Tarjeta bíblica preparada. Revísala en el editor y pulsa Publicar para compartirla.";
      } catch (error) { status.textContent = "No se pudo pasar la tarjeta al editor de Novedades."; }
    });
    fillChapters(false);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount, { once: true }); else mount();
})();
