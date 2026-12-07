/* Navegación principal de klk: cinco destinos claros y herramientas agrupadas. */
(() => {
  "use strict";
  const tabs = ["chats", "contacts", "calls", "updates", "tools"];
  const panelIds = ["chatsPanel", "requestsPanel", "peopleList", "contactProfilePanel", "callsPanel", "updatesPanel", "toolsPanel", "assistantPanel"];

  function navigate(tab) {
    if (!tabs.includes(tab)) return;
    const get = id => document.getElementById(id);
    const home = get("homeView");
    if (home) { home.style.display = "block"; home.dataset.klkTab = tab; }

    panelIds.forEach(id => {
      const panel = get(id);
      if (panel) {
        panel.hidden = false;
        panel.style.display = "none";
      }
    });

    const isChats = tab === "chats";
    const isContacts = tab === "contacts";
    const search = get("homeSearch");
    const status = get("homeStatus");
    const filters = document.querySelector(".homeFilters");
    if (search) search.style.display = (isChats || isContacts) ? "block" : "none";
    if (status) status.style.display = isChats ? "block" : "none";
    if (filters) filters.style.display = isContacts ? "flex" : "none";

    if (isChats) {
      const chats = get("chatsPanel");
      if (chats) chats.style.display = "block";
      const requests = get("requestsPanel");
      const people = get("peopleList");
      if (requests) requests.style.display = "none";
      if (people) people.style.display = "none";
    } else if (isContacts) {
      const requests = get("requestsPanel");
      const people = get("peopleList");
      if (requests) requests.style.display = "none";
      if (people) people.style.display = "block";
      const peopleFilter = document.querySelector('.homeFilters button[data-filter="people"]');
      if (peopleFilter) {
        document.querySelectorAll(".homeFilters button").forEach(button => {
          button.classList.toggle("active", button === peopleFilter);
        });
      }
    } else {
      const panel = get(tab === "calls" ? "callsPanel" :
        tab === "updates" ? "updatesPanel" : "toolsPanel");
      if (panel) panel.style.display = "block";
    }

    document.querySelectorAll(".homeBottom button").forEach(button => {
      const active = button.dataset.tab === tab;
      button.classList.toggle("active", active);
      if (active) button.setAttribute("aria-current", "page");
      else button.removeAttribute("aria-current");
    });
    if (tab !== "chats" && tab !== "contacts") window.scrollTo({ top: 0, behavior: "smooth" });
  }

  window.klkNavigateTab = navigate;
  document.querySelectorAll(".homeBottom button[data-tab]").forEach(button => {
    button.addEventListener("click", event => {
      event.preventDefault();
      event.stopImmediatePropagation();
      navigate(button.dataset.tab);
    }, true);
  });

  document.querySelectorAll("[data-go-tab]").forEach(button => {
    button.addEventListener("click", event => {
      event.preventDefault();
      event.stopImmediatePropagation();
      navigate(button.dataset.goTab);
    }, true);
  });


  // Explorador de klk: índice de pantallas, ajustes y comprobaciones visibles.
  function installExplorer() {
    const get = id => document.getElementById(id);
    const grid = get("toolsPanel")?.querySelector(".toolGrid");
    const home = get("homeView");
    if (!grid || !home || get("explorerPanel")) return;

    const tile = document.createElement("button");
    tile.type = "button";
    tile.innerHTML = '<span aria-hidden="true">🧭</span>Recorrido completo';
    tile.addEventListener("click", () => {
      navigate("tools");
      const panel = get("explorerPanel");
      if (panel) panel.hidden = false;
      if (panel) panel.scrollIntoView({behavior:"smooth", block:"start"});
    });
    grid.appendChild(tile);

    const panel = document.createElement("section");
    panel.id = "explorerPanel";
    panel.className = "homeUtilityPanel";
    panel.setAttribute("aria-label", "Recorrido completo por klk");
    panel.hidden = true;
    panel.innerHTML = `
      <div style="display:flex;align-items:center;gap:10px;justify-content:space-between">
        <h2 style="margin:8px 0">🧭 Recorrido completo</h2>
        <button type="button" data-explorer-close style="width:auto;margin:0;padding:9px 13px">Cerrar</button>
      </div>
      <p class="hint">Explora las secciones de klk, abre los ajustes y comprueba qué elementos están disponibles en esta versión.</p>
      <div role="status" aria-live="polite" style="padding:12px;border-radius:12px;background:var(--klk-soft);color:var(--klk-text);margin:12px 0">
        <strong id="explorerCount">Preparando revisión…</strong>
        <div id="explorerDetail" class="hint" style="margin-top:5px">El resultado se calcula en este teléfono.</div>
      </div>
      <h3 style="font-size:16px;margin:18px 0 8px">Pantallas principales</h3>
      <div class="toolGrid">
        <button type="button" data-explorer-tab="chats"><span>💬</span>Chats</button>
        <button type="button" data-explorer-tab="contacts"><span>👥</span>Contactos</button>
        <button type="button" data-explorer-tab="calls"><span>☎️</span>Llamadas</button>
        <button type="button" data-explorer-tab="updates"><span>◉</span>Novedades</button>
        <button type="button" data-explorer-tab="tools"><span>☷</span>Herramientas</button>
        <button type="button" data-explorer-target="assistant"><span>🤖</span>Asistente IA</button>
        <button type="button" data-explorer-target="profile"><span>🖼️</span>Mi perfil</button>
        <button type="button" data-explorer-target="invite"><span>＋</span>Invitaciones</button>
      </div>
      <h3 style="font-size:16px;margin:20px 0 8px">Configuración</h3>
      <div class="toolGrid">
        <button type="button" data-explorer-target="settings"><span>⚙️</span>Abrir todos los ajustes</button>
        <button type="button" data-explorer-target="privacy"><span>🛡️</span>Privacidad</button>
        <button type="button" data-explorer-target="notifications"><span>🔔</span>Notificaciones y sonidos</button>
        <button type="button" data-explorer-target="appearance"><span>🎨</span>Apariencia y lectura</button>
      </div>
      <h3 style="font-size:16px;margin:20px 0 8px">Revisión de componentes</h3>
      <div id="explorerChecks" style="display:grid;gap:8px"></div>
      <p class="hint" style="margin-top:12px">La revisión comprueba que los controles existan en la pantalla. No realiza llamadas reales, no envía mensajes ni modifica permisos o datos.</p>
      <button type="button" data-explorer-recheck class="secondary">↻ Volver a comprobar</button>
    `;
    const nav = home.querySelector(".homeBottom");
    home.insertBefore(panel, nav || null);

    const checkIds = [
      ["Navegación principal", "homeBottom"],
      ["Lista de chats", "chatsList"],
      ["Lista de contactos", "peopleList"],
      ["Solicitudes", "requestsList"],
      ["Panel de llamadas", "callsPanel"],
      ["Novedades", "updatesPanel"],
      ["Herramientas", "toolsPanel"],
      ["Asistente IA", "assistantPanel"],
      ["Mi perfil", "homeProfilePanel"],
      ["Perfil de contacto", "contactProfilePanel"],
      ["Configuración", "settingsPanel"],
      ["Mensajes y compositor", "messages"],
      ["Llamada y controles", "callOverlay"]
    ];
    function runChecks() {
      const host = get("explorerChecks");
      if (!host) return;
      host.replaceChildren();
      let passed = 0;
      checkIds.forEach(([label, id]) => {
        const exists = !!get(id);
        if (exists) passed++;
        const row = document.createElement("div");
        row.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 12px;border:1px solid var(--klk-line);border-radius:10px;background:var(--klk-surface)";
        const name = document.createElement("span");
        name.textContent = label;
        const status = document.createElement("strong");
        status.textContent = exists ? "✓ Disponible" : "No encontrado";
        status.style.color = exists ? "#16834b" : "#b42318";
        row.append(name, status);
        host.appendChild(row);
      });
      const count = get("explorerCount");
      const detail = get("explorerDetail");
      if (count) count.textContent = passed + " de " + checkIds.length + " componentes encontrados";
      if (detail) detail.textContent = "Comprobación estructural local; no equivale a una prueba funcional del servidor.";
    }
    panel.addEventListener("click", event => {
      const button = event.target.closest("button");
      if (!button) return;
      if (button.hasAttribute("data-explorer-close")) {
        panel.hidden = true;
        return;
      }
      if (button.dataset.explorerTab) {
        panel.hidden = true;
        navigate(button.dataset.explorerTab);
        return;
      }
      const target = button.dataset.explorerTarget;
      if (["settings","privacy","notifications","appearance"].includes(target)) {
        const settings = get("settingsPanel");
        if (settings) {
          panel.hidden = true;
          settings.style.display = "block";
          settings.scrollTop = 0;
          const focusId = target === "appearance" ? "settingTheme" : target === "notifications" ? "settingSound" : target === "privacy" ? "settingPreview" : "settingTextSize";
          get(focusId)?.scrollIntoView({behavior:"smooth", block:"center"});
        }
      } else if (target === "profile") {
        panel.hidden = true;
        get("profileButton")?.click();
      } else if (target === "invite") {
        panel.hidden = true;
        navigate("tools");
        get("inviteMember")?.click();
      } else if (target === "assistant") {
        panel.hidden = true;
        navigate("tools");
        const assistant = get("assistantPanel");
        if (assistant) { assistant.hidden = false; assistant.style.display = "block"; assistant.scrollIntoView({behavior:"smooth", block:"start"}); }
      }
      if (button.hasAttribute("data-explorer-recheck")) runChecks();
    });
    runChecks();
  }


  // Lector bíblico: capítulos completos, cambio de hoja, copia y tarjeta visual para Novedades.
  function installBibleReader() {
    const get = id => document.getElementById(id);
    const tools = get("toolsPanel");
    if (!tools || get("klkBibleReader")) return;
    const books = [
      ["Génesis","Genesis"],["Éxodo","Exodus"],["Levítico","Leviticus"],["Números","Numbers"],["Deuteronomio","Deuteronomy"],
      ["Josué","Joshua"],["Jueces","Judges"],["Rut","Ruth"],["1 Samuel","1 Samuel"],["2 Samuel","2 Samuel"],
      ["1 Reyes","1 Kings"],["2 Reyes","2 Kings"],["1 Crónicas","1 Chronicles"],["2 Crónicas","2 Chronicles"],["Esdras","Ezra"],
      ["Nehemías","Nehemiah"],["Ester","Esther"],["Job","Job"],["Salmos","Psalms"],["Proverbios","Proverbs"],
      ["Eclesiastés","Ecclesiastes"],["Cantares","Song of Solomon"],["Isaías","Isaiah"],["Jeremías","Jeremiah"],["Lamentaciones","Lamentations"],
      ["Ezequiel","Ezekiel"],["Daniel","Daniel"],["Oseas","Hosea"],["Joel","Joel"],["Amós","Amos"],["Abdías","Obadiah"],
      ["Jonás","Jonah"],["Miqueas","Micah"],["Nahúm","Nahum"],["Habacuc","Habakkuk"],["Sofonías","Zephaniah"],
      ["Hageo","Haggai"],["Zacarías","Zechariah"],["Malaquías","Malachi"],["Mateo","Matthew"],["Marcos","Mark"],
      ["Lucas","Luke"],["Juan","John"],["Hechos","Acts"],["Romanos","Romans"],["1 Corintios","1 Corinthians"],
      ["2 Corintios","2 Corinthians"],["Gálatas","Galatians"],["Efesios","Ephesians"],["Filipenses","Philippians"],
      ["Colosenses","Colossians"],["1 Tesalonicenses","1 Thessalonians"],["2 Tesalonicenses","2 Thessalonians"],
      ["1 Timoteo","1 Timothy"],["2 Timoteo","2 Timothy"],["Tito","Titus"],["Filemón","Philemon"],["Hebreos","Hebrews"],
      ["Santiago","James"],["1 Pedro","1 Peter"],["2 Pedro","2 Peter"],["1 Juan","1 John"],["2 Juan","2 John"],
      ["3 Juan","3 John"],["Judas","Jude"],["Apocalipsis","Revelation"]
    ];
    const css = document.createElement("style");
    css.id = "klkBibleReaderCss";
    css.textContent = ".klkBibleLaunch{display:flex;align-items:center;gap:14px;width:calc(100% - 32px);margin:12px 16px;padding:15px 17px;border:1px solid var(--klk-line);border-radius:18px;background:linear-gradient(135deg,#e9f7f0,#f5f0ff);color:var(--klk-text);text-align:left}.klkBibleLaunch .icon{display:grid;place-items:center;width:48px;height:48px;border-radius:16px;background:#fff;font-size:27px}.klkBibleLaunch strong,.klkBibleLaunch small{display:block}.klkBibleLaunch small{margin-top:4px;color:var(--klk-muted);font-weight:400}.klkBibleReader{padding:14px 16px 110px}.klkBibleReader[hidden]{display:none}.klkBibleTop{display:flex;align-items:center;justify-content:space-between;gap:10px}.klkBibleTop h2{margin:4px 0}.klkBibleTop button,.klkBibleActions button,.klkBibleNav button{width:auto;margin:0;padding:10px 13px;border-radius:13px}.klkBibleControls{display:grid;grid-template-columns:1fr .7fr;gap:9px;margin:13px 0}.klkBibleControls select,.klkBibleControls input{width:100%;min-width:0;margin:0;padding:11px;border:1px solid var(--klk-line);border-radius:12px;background:var(--klk-surface);color:var(--klk-text)}.klkBibleBook{grid-column:1/-1}.klkBibleSheet{position:relative;min-height:330px;padding:20px 17px 16px;border:1px solid #c9b894;border-radius:5px 18px 18px 5px;background:linear-gradient(90deg,#eee3cd 0,#fffaf0 4%,#fffdf8 100%);box-shadow:inset 10px 0 18px #6d4e2712,0 12px 28px #24190018;transform-origin:left center;transition:transform .23s ease,opacity .23s ease;color:#352a1c}.klkBibleSheet.flip-next{transform:perspective(700px) rotateY(-8deg);opacity:.45}.klkBibleSheet.flip-prev{transform:perspective(700px) rotateY(8deg);opacity:.45}.klkBibleSheet h3{margin:0 0 14px;text-align:center;font-family:Georgia,serif;font-size:21px}.klkBibleVerse{display:flex;align-items:flex-start;gap:8px;margin:0;padding:8px 0;border-bottom:1px solid #9a815321;font:16px/1.55 Georgia,serif}.klkBibleVerse.selected{background:#f2ebd9;border-radius:8px}.klkBibleVerse sup{color:#8a6b3e;font:700 11px Arial,sans-serif}.klkBibleVerse button{flex:0 0 auto;width:auto;margin:0 0 0 auto;padding:5px 8px;border-radius:9px;background:#e8f2ed;color:#15594b;font-size:11px}.klkBibleNav{display:flex;justify-content:space-between;gap:10px;margin:12px 0}.klkBibleNav button{background:#eee8dd;color:#453726}.klkBibleActions{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}.klkBibleActions button{flex:1;min-width:135px}.klkBibleCardPreview{display:block;width:min(100%,260px);aspect-ratio:4/5;margin:12px auto;border-radius:18px;box-shadow:0 8px 24px #0002;background:#d9eee7}.klkBibleStatus{min-height:20px;margin:8px 0;color:var(--klk-muted);font-size:13px}.klkBibleReader .hint{margin:8px 0}.klkBibleReader button:focus-visible,.klkBibleReader select:focus-visible,.klkBibleReader input:focus-visible{outline:3px solid #128c7e66;outline-offset:2px}html[data-theme=dark] .klkBibleLaunch{background:linear-gradient(135deg,#21483e,#28213a)}html[data-theme=dark] .klkBibleSheet{background:linear-gradient(90deg,#2c2923,#373126 5%,#40392c);border-color:#66583e;color:#f6eddb}html[data-theme=dark] .klkBibleVerse.selected{background:#51452d}html[data-theme=dark] .klkBibleNav button{background:#373126;color:#f6eddb}@media(prefers-reduced-motion:reduce){.klkBibleSheet{transition:none}}";
    document.head.appendChild(css);

    const launch = document.createElement("button");
    launch.type = "button";
    launch.className = "klkBibleLaunch";
    launch.innerHTML = '<span class="icon" aria-hidden="true">📖</span><span><strong>La Biblia</strong><small>Lee, copia y comparte versículos</small></span>';
    const intro = tools.querySelector(".klkSettingsIntro");
    if (intro) intro.insertAdjacentElement("afterend", launch);
    else tools.insertBefore(launch, tools.firstChild);

    const reader = document.createElement("section");
    reader.id = "klkBibleReader";
    reader.className = "klkBibleReader";
    reader.hidden = true;
    reader.setAttribute("aria-label", "Lector de la Biblia");
    reader.innerHTML = '<div class="klkBibleTop"><h2>📖 La Biblia</h2><button type="button" data-bible-close class="secondary">Volver</button></div><p class="hint">Lee un capítulo y toca un versículo para copiarlo, añadirlo a un chat o prepararlo como tarjeta para Novedades.</p><div class="klkBibleControls"><select class="klkBibleBook" aria-label="Libro"></select><select class="klkBibleLanguage" aria-label="Idioma y traducción"><option value="rv1909">Español · Reina-Valera 1909</option><option value="kjv">English · King James Version</option></select><input class="klkBibleChapter" type="number" min="1" max="150" value="1" aria-label="Capítulo"><button type="button" class="klkBibleLoad">Abrir capítulo</button></div><div class="klkBibleSheet" role="region" aria-live="polite"><h3 class="klkBibleHeading">Génesis 1</h3><div class="klkBibleVerses"><p class="hint">Abriendo el capítulo…</p></div></div><div class="klkBibleNav"><button type="button" data-bible-turn="-1">‹ Capítulo anterior</button><button type="button" data-bible-turn="1">Capítulo siguiente ›</button></div><div class="klkBibleActions"><button type="button" class="secondary" data-bible-copy>Copiar versículo</button><button type="button" data-bible-chat>Añadir al mensaje</button></div><canvas class="klkBibleCardPreview" width="960" height="1200" aria-label="Vista previa de la tarjeta bíblica"></canvas><div class="klkBibleActions"><select class="klkBiblePalette" aria-label="Color de la tarjeta"><option value="emerald">Verde KLK</option><option value="night">Noche elegante</option><option value="sunrise">Amanecer</option><option value="lavender">Lila suave</option></select><button type="button" data-bible-card>Preparar tarjeta para Novedades</button></div><p class="klkBibleStatus" role="status" aria-live="polite"></p><p class="hint">La tarjeta se prepara en Novedades; revísala y pulsa Publicar para compartirla. No se envía ni publica automáticamente.</p>';
    launch.insertAdjacentElement("afterend", reader);

    const bookSelect = reader.querySelector(".klkBibleBook");
    books.forEach((book, index) => {
      const option = document.createElement("option");
      option.value = String(index);
      option.textContent = book[0];
      bookSelect.appendChild(option);
    });
    const chapterInput = reader.querySelector(".klkBibleChapter");
    const languageSelect = reader.querySelector(".klkBibleLanguage");
    const sheet = reader.querySelector(".klkBibleSheet");
    const versesHost = reader.querySelector(".klkBibleVerses");
    const status = reader.querySelector(".klkBibleStatus");
    const cache = new Map();
    let selected = null;
    let rows = [];

    function selectedText() {
      if (!selected) return "";
      return books[Number(bookSelect.value)][0] + " " + chapterInput.value + ":" + selected.verse + " — " + selected.text;
    }
    function drawCard() {
      const canvas = reader.querySelector(".klkBibleCardPreview");
      const ctx = canvas.getContext("2d");
      if (!ctx || !selected) return;
      const ref = books[Number(bookSelect.value)][0] + " " + chapterInput.value + ":" + selected.verse;
      const colors = {
        emerald:["#073f39","#13806a","#d8f4e7","#fffdf1"],
        night:["#12192a","#34456d","#edf2ff","#fff"],
        sunrise:["#783c37","#d68c59","#fff1d9","#fffdf8"],
        lavender:["#3d2a61","#8562a8","#f1e8ff","#fffdf9"]
      }[reader.querySelector(".klkBiblePalette").value] || ["#073f39","#13806a","#d8f4e7","#fffdf1"];
      const gradient = ctx.createLinearGradient(40,40,920,1160);
      gradient.addColorStop(0,colors[0]);gradient.addColorStop(1,colors[1]);
      ctx.fillStyle=gradient;ctx.fillRect(0,0,960,1200);
      ctx.globalAlpha=.13;ctx.strokeStyle="#fff";ctx.lineWidth=2;
      for(let j=0;j<6;j++){ctx.beginPath();ctx.arc(80+j*180,100+j*175,220,0,Math.PI*2);ctx.stroke();}
      ctx.globalAlpha=1;
      ctx.fillStyle=colors[2];ctx.textAlign="center";
      ctx.font="700 24px Arial";ctx.fillText("KLK FAMILIA  ·  PALABRA DE VIDA",480,135);
      ctx.font="44px Georgia";ctx.fillText("✦",480,220);
      const maxWidth=760, words=selected.text.trim().split(/\s+/), lines=[];let line="";
      ctx.font="46px Georgia";
      words.forEach(word=>{const next=line?line+" "+word:word;if(ctx.measureText(next).width>maxWidth&&line){lines.push(line);line=word;}else line=next;});
      if(line)lines.push(line);
      const lineHeight=66, blockHeight=lines.length*lineHeight;
      let y=Math.max(390,(710-blockHeight)/2);
      ctx.font="46px Georgia";lines.forEach(t=>{ctx.fillText(t,480,y,maxWidth);y+=lineHeight;});
      ctx.fillStyle=colors[3];ctx.font="700 34px Arial";ctx.fillText(ref,480,1010);
      ctx.globalAlpha=.85;ctx.font="24px Arial";ctx.fillText(languageSelect.value==="kjv"?"KING JAMES VERSION":"REINA-VALERA 1909",480,1075);ctx.globalAlpha=1;
      ctx.strokeStyle="#ffffff65";ctx.lineWidth=2;ctx.strokeRect(40,40,880,1120);
    }
    function renderVerses(data) {
      rows = data.verses || [];
      selected = null;
      reader.querySelector(".klkBibleHeading").textContent = books[Number(bookSelect.value)][0] + " " + chapterInput.value;
      versesHost.replaceChildren();
      if (!rows.length) { const p=document.createElement("p");p.className="hint";p.textContent="No se encontraron versículos.";versesHost.appendChild(p);return; }
      rows.forEach(verse=>{
        const row=document.createElement("div");row.className="klkBibleVerse";row.dataset.verse=String(verse.verse);
        const number=document.createElement("sup");number.textContent=String(verse.verse);
        const text=document.createElement("span");text.textContent=String(verse.text||"").trim();
        const pick=document.createElement("button");pick.type="button";pick.textContent="Elegir";
        pick.addEventListener("click",()=>chooseVerse(verse,row));
        row.append(number,text,pick);versesHost.appendChild(row);
      });
      chooseVerse(rows[0],versesHost.firstElementChild);
    }
    function chooseVerse(verse,row) {
      selected = verse;
      versesHost.querySelectorAll(".klkBibleVerse").forEach(el=>el.classList.toggle("selected",el===row));
      drawCard();
    }
    async function loadChapter() {
      const book=books[Number(bookSelect.value)], chapter=Math.max(1,Math.min(150,Number(chapterInput.value)||1)), translation=languageSelect.value;
      chapterInput.value=String(chapter);status.textContent="Cargando capítulo…";
      const key=book[1]+":"+chapter+":"+translation;
      try {
        let data=cache.get(key);
        if(!data){
          const url="https://bible-api.com/"+encodeURIComponent(book[1]+" "+chapter)+"?translation="+encodeURIComponent(translation);
          const response=await fetch(url,{headers:{Accept:"application/json"}});
          if(!response.ok)throw new Error(response.status===429?"La consulta está temporalmente limitada. Espera un momento y vuelve a intentar.":"No se pudo cargar el capítulo ("+response.status+").");
          data=await response.json();
          if(!Array.isArray(data.verses)||!data.verses.length)throw new Error("La versión no devolvió versículos para este capítulo.");
          cache.set(key,data);if(cache.size>24)cache.delete(cache.keys().next().value);
        }
        renderVerses(data);status.textContent=translation==="kjv"?"King James Version · capítulo cargado.":"Reina-Valera 1909 · capítulo cargado.";
      } catch(error) { status.textContent=error.message||"No se pudo consultar la Biblia. Revisa tu conexión e inténtalo de nuevo."; }
    }
    async function turnPage(direction) {
      const old=Number(chapterInput.value)||1;
      sheet.classList.add(direction>0?"flip-next":"flip-prev");
      await new Promise(resolve=>setTimeout(resolve,180));
      chapterInput.value=String(Math.max(1,old+direction));
      await loadChapter();
      requestAnimationFrame(()=>sheet.classList.remove("flip-next","flip-prev"));
    }
    async function copyText(text) {
      if(!text)return false;
      try { await navigator.clipboard.writeText(text);return true; }
      catch(e) {
        const area=document.createElement("textarea");area.value=text;area.style.position="fixed";area.style.opacity="0";document.body.appendChild(area);area.select();
        const ok=document.execCommand("copy");area.remove();return ok;
      }
    }

    reader.querySelector("[data-bible-close]").addEventListener("click",()=>{reader.hidden=true;launch.hidden=false;tools.querySelector(".klkSettingsList")?.removeAttribute("hidden");});
    launch.addEventListener("click",()=>{navigate("tools");launch.hidden=true;reader.hidden=false;tools.querySelector(".klkSettingsList")?.setAttribute("hidden","");reader.scrollIntoView({behavior:"smooth",block:"start"});if(!rows.length)loadChapter();});
    reader.querySelector(".klkBibleLoad").addEventListener("click",loadChapter);
    reader.querySelector(".klkBibleBook").addEventListener("change",()=>{chapterInput.value="1";loadChapter();});
    languageSelect.addEventListener("change",loadChapter);
    reader.querySelectorAll("[data-bible-turn]").forEach(button=>button.addEventListener("click",()=>turnPage(Number(button.dataset.bibleTurn))));
    reader.querySelector("[data-bible-copy]").addEventListener("click",async()=>{const ok=await copyText(selectedText());status.textContent=ok?"Versículo copiado.":"No se pudo copiar; selecciona el texto para copiarlo.";});
    reader.querySelector("[data-bible-chat]").addEventListener("click",async()=>{
      const message=get("message"),chat=get("chat"),text=selectedText();
      if(!text)return;
      if(chat?.classList.contains("room-open")&&message){
        message.value=(message.value?message.value+"\n":"")+text;message.dispatchEvent(new Event("input",{bubbles:true}));message.focus();status.textContent="Versículo añadido al mensaje. Revísalo y envíalo cuando quieras.";
      } else {
        const ok=await copyText(text);status.textContent=ok?"No hay una conversación abierta. El versículo quedó copiado; abre un chat y pégalo.":"Abre primero una conversación para añadir el versículo.";
      }
    });
    reader.querySelector(".klkBiblePalette").addEventListener("change",drawCard);
    reader.querySelector("[data-bible-card]").addEventListener("click",async()=>{
      if(!selected){status.textContent="Elige primero un versículo.";return;}
      const photo=get("statusPhoto"),caption=get("statusText"),composer=get("statusComposer");
      if(!photo||!caption||!composer){status.textContent="No se encontró el editor actual de Novedades.";return;}
      try{
        drawCard();
        const blob=await new Promise(resolve=>reader.querySelector(".klkBibleCardPreview").toBlob(resolve,"image/png"));
        if(!blob)throw new Error("No se pudo crear la imagen de la tarjeta.");
        const file=new File([blob],"klk-tarjeta-biblica.png",{type:"image/png"});
        const transfer=new DataTransfer();transfer.items.add(file);photo.files=transfer.files;
        caption.value=selectedText();
        if(typeof navigate==="function")navigate("updates");
        composer.hidden=false;
        photo.dispatchEvent(new Event("change",{bubbles:true}));
        composer.scrollIntoView({behavior:"smooth",block:"center"});
        status.textContent="Tarjeta lista en Novedades. Revísala y pulsa Publicar para compartirla.";
      }catch(error){status.textContent=error.message||"No se pudo preparar la tarjeta.";}
    });
    renderVerses({verses:[]});
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", installExplorer, {once:true});
    document.addEventListener("DOMContentLoaded", installBibleReader, {once:true});
  } else {
    installExplorer();
    installBibleReader();
  }

})();
