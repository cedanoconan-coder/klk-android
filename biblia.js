(() => {
  "use strict";
  const API_ROOT = "https://bible-api.com/data";
  const VERSIONS = { vbl: { name: "Versión Biblia Libre (VBL)", lang: "es-ES" }, kjv: { name: "King James Version (KJV)", lang: "en-US" } };
  let activeVersion = "vbl";
  let VERSION = VERSIONS.vbl.name;
  let style;
  let reading = [];
  let readIndex = 0;
  let utteranceActive = false;
  let fontScale = 1;
  let chapterCache = new Map();

  const books = [
    ["GEN","Génesis",50],["EXO","Éxodo",40],["LEV","Levítico",27],["NUM","Números",36],["DEU","Deuteronomio",34],
    ["JOS","Josué",24],["JDG","Jueces",21],["RUT","Rut",4],["1SA","1 Samuel",31],["2SA","2 Samuel",24],
    ["1KI","1 Reyes",22],["2KI","2 Reyes",25],["1CH","1 Crónicas",29],["2CH","2 Crónicas",36],["EZR","Esdras",10],
    ["NEH","Nehemías",13],["EST","Ester",10],["JOB","Job",42],["PSA","Salmos",150],["PRO","Proverbios",31],
    ["ECC","Eclesiastés",12],["SNG","Cantares",8],["ISA","Isaías",66],["JER","Jeremías",52],["LAM","Lamentaciones",5],
    ["EZK","Ezequiel",48],["DAN","Daniel",12],["HOS","Oseas",14],["JOL","Joel",3],["AMO","Amós",9],
    ["OBA","Abdías",1],["JON","Jonás",4],["MIC","Miqueas",7],["NAM","Nahúm",3],["HAB","Habacuc",3],
    ["ZEP","Sofonías",3],["HAG","Hageo",2],["ZEC","Zacarías",14],["MAL","Malaquías",4],
    ["MAT","Mateo",28],["MRK","Marcos",16],["LUK","Lucas",24],["JHN","Juan",21],["ACT","Hechos",28],
    ["ROM","Romanos",16],["1CO","1 Corintios",16],["2CO","2 Corintios",13],["GAL","Gálatas",6],["EPH","Efesios",6],
    ["PHP","Filipenses",4],["COL","Colosenses",4],["1TH","1 Tesalonicenses",5],["2TH","2 Tesalonicenses",3],
    ["1TI","1 Timoteo",6],["2TI","2 Timoteo",4],["TIT","Tito",3],["PHM","Filemón",1],["HEB","Hebreos",13],
    ["JAS","Santiago",5],["1PE","1 Pedro",5],["2PE","2 Pedro",3],["1JN","1 Juan",5],["2JN","2 Juan",1],
    ["3JN","3 Juan",1],["JUD","Judas",1],["REV","Apocalipsis",22]
  ];

  const css = `
  #klkBibleLaunch{display:flex;align-items:center;gap:13px;width:calc(100% - 32px);min-height:68px;margin:10px 16px;padding:13px 16px;border:1px solid var(--klk-line,#e7ebea);border-radius:16px;background:var(--klk-message-bg,#f6f7f7);color:var(--klk-text,#111b21);text-align:left}
  #klkBibleLaunch .klkBibleGlyph{font-size:27px}
  #klkBibleLaunch strong,#klkBibleLaunch small{display:block}
  #klkBibleLaunch small{margin-top:4px;color:var(--klk-muted,#68736f);font-size:12px;font-weight:400}
  #klkBiblePanel{padding:16px 16px 112px;background:var(--klk-surface,#fff);color:var(--klk-text,#111b21)}
  #klkBiblePanel[hidden]{display:none!important}
  #klkBiblePanel .klkBibleHead{display:flex;align-items:center;gap:10px;margin-bottom:12px}
  #klkBiblePanel .klkBibleHead h2{flex:1;margin:0;font-size:22px}
  #klkBiblePanel button.klkBibleBack{width:auto;min-height:42px;margin:0;padding:9px 13px;border-radius:22px;background:var(--klk-soft,#e3f2ed);color:var(--klk-accent,#075e54)}
  #klkBiblePanel .klkBibleControls{display:grid;grid-template-columns:1fr .65fr;gap:9px}
  #klkBiblePanel .klkBibleVersion{grid-column:1/-1}
  #klkBiblePanel .klkBibleCardBox{margin:14px 0;padding:12px;border:1px solid var(--klk-line,#e7ebea);border-radius:16px;background:var(--klk-message-bg,#f6f7f7)}
  #klkBiblePanel .klkBibleCardBox label{display:block;margin-bottom:7px}
  #klkBiblePanel .klkBibleCardBox select{width:100%;min-height:42px;margin-bottom:10px;border:1px solid var(--klk-line,#e7ebea);border-radius:10px;background:var(--klk-surface,#fff);color:var(--klk-text,#111b21);padding:9px}
  #klkBiblePanel .klkBibleCardCanvas{display:block;width:min(100%,300px);height:auto;aspect-ratio:4/5;margin:8px auto;border-radius:16px;box-shadow:0 8px 22px #10201c24;background:#174f45}
  #klkBiblePanel .klkBibleCardHint{margin:7px 0 0;color:var(--klk-muted,#68736f);font-size:12px;line-height:1.45}
  #klkBiblePanel label{display:block;margin:0 0 5px;color:var(--klk-muted,#68736f);font-size:12px;font-weight:700}
  #klkBiblePanel select{width:100%;min-height:46px;margin:0;padding:10px;border:1px solid var(--klk-line,#e7ebea);border-radius:12px;background:var(--klk-surface,#fff);color:var(--klk-text,#111b21)}
  #klkBiblePanel .klkBibleToolbar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:12px 0}
  #klkBiblePanel .klkBibleToolbar button{width:auto;min-height:42px;margin:0;padding:9px 13px;border-radius:22px}
  #klkBiblePanel .klkBibleToolbar button.secondary{background:var(--klk-soft,#e3f2ed)!important;color:var(--klk-accent,#075e54)!important}
  #klkBiblePanel .klkBibleToolbar .klkBibleFont{display:inline-flex;align-items:center;gap:5px;margin-left:auto}
  #klkBiblePanel .klkBibleFont button{min-width:40px;padding:7px 10px}
  #klkBiblePanel .klkBibleList{display:grid;gap:7px;margin-top:14px}
  #klkBiblePanel .klkBibleVerse{display:grid;grid-template-columns:25px 1fr;gap:8px;align-items:start;padding:11px 10px;border:1px solid var(--klk-line,#e7ebea);border-radius:12px;background:var(--klk-surface,#fff);color:var(--klk-text,#111b21);line-height:1.55}
  #klkBiblePanel .klkBibleVerse input{width:20px;height:20px;margin:2px 0;accent-color:var(--klk-accent,#075e54)}
  #klkBiblePanel .klkBibleVerse strong{margin-right:6px;color:var(--klk-accent,#075e54)}
  #klkBiblePanel .klkBibleStatus{min-height:20px;margin:9px 0;color:var(--klk-muted,#68736f);font-size:13px;line-height:1.45}
  #klkBiblePanel .klkBibleSource{margin-top:14px;padding:10px;border-radius:10px;background:var(--klk-message-bg,#f6f7f7);color:var(--klk-muted,#68736f);font-size:11px;line-height:1.45}
  #klkBiblePanel .klkBibleList{transform-origin:left center;transform-style:preserve-3d;backface-visibility:hidden}
  #klkBiblePanel .klkBibleList.klkBibleTurning{animation:klkBiblePageTurn .62s cubic-bezier(.2,.68,.25,1) both}
  @keyframes klkBiblePageTurn{0%{transform:perspective(1100px) rotateY(-76deg);opacity:.25}62%{opacity:1}100%{transform:perspective(1100px) rotateY(0);opacity:1}}
  @media(prefers-reduced-motion:reduce){#klkBiblePanel .klkBibleList.klkBibleTurning{animation:none}}
  @media(max-width:360px){#klkBiblePanel{padding-right:12px;padding-left:12px}#klkBiblePanel .klkBibleToolbar button{padding:8px 10px;font-size:13px}}
  `;

  function el(tag, attrs = {}, text = "") {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs)) {
      if (key === "class") node.className = value;
      else if (key === "style") node.style.cssText = value;
      else node.setAttribute(key, value);
    }
    if (text) node.textContent = text;
    return node;
  }

  function setup() {
    const tools = document.getElementById("toolsPanel");
    if (!tools || document.getElementById("klkBibleLaunch")) return;
    style = el("style", { id: "klkBibleStyles" }, css);
    document.head.appendChild(style);

    const intro = tools.querySelector(".klkSettingsIntro");
    const launch = el("button", { id: "klkBibleLaunch", type: "button", "aria-label": "Abrir Biblia" });
    launch.innerHTML = '<span class="klkBibleGlyph" aria-hidden="true">📖</span><span><strong>Biblia</strong><small>Lee, escucha y comparte versículos</small></span>';
    const panel = el("section", { id: "klkBiblePanel", "aria-label": "Biblia en español", hidden: "" });
    panel.innerHTML = `
      <div class="klkBibleHead"><button class="klkBibleBack" type="button" data-bible-back>‹ Herramientas</button><h2>📖 Biblia</h2></div>
      <p class="klkBibleStatus" id="klkBibleStatus" role="status" aria-live="polite">Elige un libro y capítulo para comenzar.</p>
      <div class="klkBibleControls">
        <div class="klkBibleVersion"><label for="klkBibleVersion">Idioma y traducción</label><select id="klkBibleVersion"><option value="vbl">Español · Biblia Libre</option><option value="kjv">English · King James Version</option></select></div>
        <div><label for="klkBibleBook">Libro</label><select id="klkBibleBook"></select></div>
        <div><label for="klkBibleChapter">Capítulo</label><select id="klkBibleChapter"></select></div>
      </div>
      <div class="klkBibleToolbar">
        <button type="button" id="klkBibleListen">▶ Escuchar</button>
        <button type="button" id="klkBiblePause" class="secondary" disabled>⏸ Pausar</button>
        <button type="button" id="klkBibleStop" class="secondary" disabled>■ Detener</button>
        <span class="klkBibleFont"><button type="button" id="klkBibleSmaller" class="secondary" aria-label="Reducir letra">A−</button><button type="button" id="klkBibleLarger" class="secondary" aria-label="Aumentar letra">A＋</button></span>
      </div>
      <div class="klkBibleCardBox">
        <label for="klkBiblePalette">Diseño de la tarjeta</label>
        <select id="klkBiblePalette"><option value="green">Verde KLK</option><option value="lilac">Lila elegante</option><option value="sunrise">Amanecer</option></select>
        <canvas id="klkBibleCardCanvas" class="klkBibleCardCanvas" width="960" height="1200" aria-label="Vista previa de la tarjeta bíblica"></canvas>
        <p class="klkBibleCardHint">Selecciona un versículo para crear una tarjeta con su cita y referencia. La tarjeta se preparará en Novedades para que la revises antes de publicarla.</p>
      </div>
      <button type="button" id="klkBibleShare" class="secondary" disabled>Preparar tarjeta para Novedades</button>
      <div class="klkBibleList" id="klkBibleVerses"></div>
      <p class="klkBibleSource">Biblia Libre en español o King James en inglés. Los capítulos se consultan por Internet desde bible-api.com; se solicita solamente la referencia elegida. Si el servicio no responde, inténtalo de nuevo más tarde.</p>`;
    if (intro) intro.insertAdjacentElement("afterend", launch);
    else tools.prepend(launch);
    launch.insertAdjacentElement("afterend", panel);

    const bookSelect = panel.querySelector("#klkBibleBook");
    books.forEach(([id, name]) => bookSelect.appendChild(el("option", { value: id }, name)));
    try { fontScale = Math.max(.85, Math.min(1.6, Number(localStorage.getItem("klk-bible-font-scale")) || 1)); } catch (_) {}
    panel.querySelector("[data-bible-back]").addEventListener("click", closeReader);
    launch.addEventListener("click", openReader);
    bookSelect.addEventListener("change", () => loadChapterOptions());
    panel.querySelector("#klkBibleChapter").addEventListener("change", () => loadChapter());
    panel.querySelector("#klkBibleListen").addEventListener("click", startReading);
    panel.querySelector("#klkBiblePause").addEventListener("click", togglePause);
    panel.querySelector("#klkBibleStop").addEventListener("click", stopReading);
    panel.querySelector("#klkBibleSmaller").addEventListener("click", () => setFont(fontScale - .1));
    panel.querySelector("#klkBibleLarger").addEventListener("click", () => setFont(fontScale + .1));
    panel.querySelector("#klkBibleShare").addEventListener("click", shareVerse);
    panel.querySelector("#klkBibleVersion").addEventListener("change", event => {
      activeVersion = event.target.value === "kjv" ? "kjv" : "vbl";
      VERSION = VERSIONS[activeVersion].name;
      loadChapter();
    });
    panel.querySelector("#klkBiblePalette").addEventListener("change", renderCardPreview);
    loadChapterOptions();
  }

  function openReader() {
    const tools = document.getElementById("toolsPanel");
    const panel = document.getElementById("klkBiblePanel");
    if (!tools || !panel) return;
    tools.querySelectorAll(":scope > .klkSettingsIntro, :scope > .klkSettingsList, :scope > #invitePanel, :scope > #klkBibleLaunch").forEach(node => node.hidden = true);
    panel.hidden = false;
    panel.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function closeReader() {
    stopReading();
    const tools = document.getElementById("toolsPanel");
    const panel = document.getElementById("klkBiblePanel");
    if (!tools || !panel) return;
    panel.hidden = true;
    tools.querySelectorAll(":scope > .klkSettingsIntro, :scope > .klkSettingsList, :scope > #invitePanel, :scope > #klkBibleLaunch").forEach(node => node.hidden = false);
  }

  function animatePageTurn() {
    const page = document.getElementById("klkBibleVerses");
    if (!page) return;
    page.classList.remove("klkBibleTurning");
    void page.offsetWidth;
    page.classList.add("klkBibleTurning");
    page.addEventListener("animationend", () => page.classList.remove("klkBibleTurning"), { once: true });
  }

  function setStatus(message) {
    const status = document.getElementById("klkBibleStatus");
    if (status) status.textContent = message;
  }

  async function fetchJson(url) {
    const response = await fetch(url, { headers: { Accept: "application/json" }, cache: "no-store" });
    if (!response.ok) throw new Error("HTTP " + response.status);
    return response.json();
  }

  async function loadChapterOptions() {
    stopReading();
    const id = document.getElementById("klkBibleBook").value;
    const book = books.find(item => item[0] === id);
    const select = document.getElementById("klkBibleChapter");
    select.replaceChildren();
    (book ? Array.from({ length: book[2] }, (_, index) => index + 1) : []).forEach(number => {
      select.appendChild(el("option", { value: String(number) }, String(number)));
    });
    await loadChapter();
  }

  async function loadChapter() {
    stopReading();
    const bookId = document.getElementById("klkBibleBook").value;
    const book = books.find(item => item[0] === bookId);
    const chapter = Number(document.getElementById("klkBibleChapter").value || 1);
    const list = document.getElementById("klkBibleVerses");
    const share = document.getElementById("klkBibleShare");
    if (!book) return;
    list.replaceChildren();
    share.disabled = true;
    setStatus(`Cargando ${book[1]} ${chapter}…`);
    const key = activeVersion + "/" + bookId + "/" + chapter;
    try {
      let data = chapterCache.get(key);
      if (!data) {
        data = await fetchJson(API_ROOT + "/" + activeVersion + "/" + encodeURIComponent(bookId) + "/" + chapter);
        chapterCache.set(key, data);
      }
      const verses = Array.isArray(data.verses) ? data.verses : [];
      if (!verses.length) throw new Error("El capítulo no contiene versículos.");
      reading = verses.map(item => ({ number: Number(item.verse), text: String(item.text || "").trim() }));
      reading.forEach(item => {
        const label = el("label", { class: "klkBibleVerse" });
        const check = el("input", { type: "checkbox", "aria-label": `Seleccionar versículo ${item.number}` });
        const copy = el("span");
        copy.style.fontSize = (16 * fontScale) + "px";
        copy.append(el("strong", {}, String(item.number)), document.createTextNode(item.text));
        check.addEventListener("change", () => {
          if (check.checked) list.querySelectorAll('input[type="checkbox"]').forEach(other => { if (other !== check) other.checked = false; });
          share.disabled = !list.querySelector('input[type="checkbox"]:checked');
          renderCardPreview();
        });
        label.append(check, copy);
        list.appendChild(label);
      });
      animatePageTurn();
      setStatus(`${book[1]} ${chapter} · ${verses.length} versículos · ${VERSION}`);
      share.disabled = true;
      renderCardPreview();
    } catch (error) {
      reading = [];
      setStatus("No se pudo cargar el capítulo. Revisa tu conexión y vuelve a elegir el capítulo.");
    }
  }

  function setFont(value) {
    fontScale = Math.max(.85, Math.min(1.6, Math.round(value * 10) / 10));
    document.querySelectorAll("#klkBibleVerses .klkBibleVerse span").forEach(node => { node.style.fontSize = (16 * fontScale) + "px"; });
    try { localStorage.setItem("klk-bible-font-scale", String(fontScale)); } catch (_) {}
  }

  function startReading() {
    if (!("speechSynthesis" in window) || !("SpeechSynthesisUtterance" in window)) {
      setStatus("La lectura en voz alta no está disponible en este dispositivo.");
      return;
    }
    if (!reading.length) return;
    window.speechSynthesis.cancel();
    reading = reading.filter(item => item.text);
    readIndex = 0;
    utteranceActive = true;
    updateSpeechButtons();
    speakNext();
  }

  function speakNext() {
    if (!utteranceActive || readIndex >= reading.length) {
      utteranceActive = false;
      updateSpeechButtons();
      if (readIndex >= reading.length) setStatus("Terminó la lectura del capítulo.");
      return;
    }
    const item = reading[readIndex];
    const utterance = new SpeechSynthesisUtterance(item.text);
    utterance.lang = VERSIONS[activeVersion].lang;
    utterance.onend = () => { readIndex += 1; speakNext(); };
    utterance.onerror = () => {
      utteranceActive = false;
      updateSpeechButtons();
      setStatus("No se pudo continuar la lectura. Comprueba que el teléfono tenga una voz en español.");
    };
    window.speechSynthesis.speak(utterance);
  }

  function togglePause() {
    if (!("speechSynthesis" in window)) return;
    if (window.speechSynthesis.paused) window.speechSynthesis.resume();
    else window.speechSynthesis.pause();
    const button = document.getElementById("klkBiblePause");
    if (button) button.textContent = window.speechSynthesis.paused ? "▶ Continuar" : "⏸ Pausar";
  }

  function stopReading() {
    utteranceActive = false;
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    updateSpeechButtons();
  }

  function updateSpeechButtons() {
    const active = !!utteranceActive;
    const pause = document.getElementById("klkBiblePause");
    const stop = document.getElementById("klkBibleStop");
    if (pause) { pause.disabled = !active; pause.textContent = "⏸ Pausar"; }
    if (stop) stop.disabled = !active;
  }

  function selectedVerse() {
    const checkbox = document.querySelector("#klkBibleVerses input[type=checkbox]:checked");
    if (!checkbox) return null;
    const number = Number(checkbox.getAttribute("aria-label").replace(/\D/g, ""));
    const item = reading.find(verse => verse.number === number);
    const book = books.find(entry => entry[0] === document.getElementById("klkBibleBook").value);
    if (!item || !book) return null;
    return { item, book, chapter: document.getElementById("klkBibleChapter").value };
  }

  function renderCardPreview() {
    const selected = selectedVerse();
    const canvas = document.getElementById("klkBibleCardCanvas");
    const share = document.getElementById("klkBibleShare");
    if (share) share.disabled = !selected;
    if (!canvas || !selected) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const themes = {
      green: ["#073f39", "#11806d", "#e8fff4", "#fffdf4"],
      lilac: ["#30214f", "#76569c", "#f6eaff", "#fffdf9"],
      sunrise: ["#683c37", "#d58a56", "#fff2db", "#fffdf8"]
    };
    const colors = themes[document.getElementById("klkBiblePalette")?.value] || themes.green;
    const bg = ctx.createLinearGradient(40, 40, 920, 1160);
    bg.addColorStop(0, colors[0]); bg.addColorStop(1, colors[1]);
    ctx.fillStyle = bg; ctx.fillRect(0, 0, 960, 1200);
    ctx.globalAlpha = .14; ctx.strokeStyle = "#fff"; ctx.lineWidth = 2;
    for (let n = 0; n < 6; n++) { ctx.beginPath(); ctx.arc(70 + n * 170, 100 + n * 160, 205, 0, Math.PI * 2); ctx.stroke(); }
    ctx.globalAlpha = 1; ctx.strokeStyle = "#ffffff70"; ctx.strokeRect(34, 34, 892, 1132);
    ctx.textAlign = "center"; ctx.fillStyle = colors[2];
    ctx.font = "700 23px Arial"; ctx.fillText("KLK FAMILIA  ·  PALABRA DE VIDA", 480, 118);
    ctx.font = "42px Georgia"; ctx.fillText("✦", 480, 205);
    const words = selected.item.text.trim().split(/\s+/), lines = [];
    let fontSize = 45, lineHeight = 64, line = "";
    const maxWidth = 760;
    while (fontSize > 30) {
      ctx.font = fontSize + "px Georgia"; lines.length = 0; line = "";
      words.forEach(word => {
        const candidate = line ? line + " " + word : word;
        if (ctx.measureText(candidate).width > maxWidth && line) { lines.push(line); line = word; }
        else line = candidate;
      });
      if (line) lines.push(line);
      lineHeight = fontSize * 1.42;
      if (lines.length * lineHeight <= 610) break;
      fontSize -= 2;
    }
    ctx.font = fontSize + "px Georgia";
    let y = Math.max(330, (760 - lines.length * lineHeight) / 2);
    lines.forEach(text => { ctx.fillText(text, 480, y, maxWidth); y += lineHeight; });
    ctx.fillStyle = colors[3]; ctx.font = "700 34px Arial";
    ctx.fillText(selected.book[1] + " " + selected.chapter + ":" + selected.item.number, 480, 1010);
    ctx.font = "22px Arial";
    ctx.fillText(activeVersion === "kjv" ? "KING JAMES VERSION" : "BIBLIA LIBRE", 480, 1072);
  }

  async function shareVerse() {
    const selected = selectedVerse();
    const input = document.getElementById("statusText");
    const photo = document.getElementById("statusPhoto");
    const openComposer = document.getElementById("addStatusButton");
    const canvas = document.getElementById("klkBibleCardCanvas");
    const content = selected && (selected.book[1] + " " + selected.chapter + ":" + selected.item.number + "\n" + selected.item.text.trim() + "\n— " + VERSION);
    if (!selected || !input || !photo || !openComposer || !canvas || content.length > 500) {
      setStatus("Selecciona un versículo breve para preparar la tarjeta.");
      return;
    }
    try {
      renderCardPreview();
      const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
      if (!blob) throw new Error("No se pudo crear la tarjeta.");
      const file = new File([blob], "klk-tarjeta-biblica.png", { type: "image/png" });
      const transfer = new DataTransfer();
      transfer.items.add(file);
      photo.files = transfer.files;
      input.value = content;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      closeReader();
      if (typeof window.klkNavigateTab === "function") window.klkNavigateTab("updates");
      requestAnimationFrame(() => {
        if (document.getElementById("statusComposer")?.hidden) openComposer.click();
        photo.dispatchEvent(new Event("change", { bubbles: true }));
        input.focus();
        setStatus("Tarjeta preparada en Novedades. Revísala y pulsa Publicar para compartirla.");
      });
    } catch (error) {
      setStatus(error.message || "No se pudo preparar la tarjeta para Novedades.");
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", setup, { once: true });
  else setup();
})();