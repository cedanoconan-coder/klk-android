/* Navegación principal de klk: cinco destinos claros y herramientas agrupadas. */
(() => {
  "use strict";
  const tabs = ["chats", "contacts", "calls", "updates", "tools"];
  const panelIds = ["chatsPanel", "requestsPanel", "peopleList", "contactProfilePanel", "callsPanel", "updatesPanel", "toolsPanel", "assistantPanel"];

  function navigate(tab) {
    if (!tabs.includes(tab)) return;
    const get = id => document.getElementById(id);
    const home = get("homeView");
    if (home) { if (home.style.display !== "block") home.style.display = "block"; if (home.dataset.klkTab !== tab) home.dataset.klkTab = tab; }

    const visiblePanel = { chats:"chatsPanel", contacts:"peopleList", calls:"callsPanel", updates:"updatesPanel", tools:"toolsPanel" }[tab];
    panelIds.forEach(id => {
      const panel = get(id);
      if (!panel) return;
      const show = id === visiblePanel;
      const display = show ? "block" : "none";
      if (show && panel.hidden) panel.hidden = false;
      if (panel.style.getPropertyValue("display") !== display) panel.style.setProperty("display",display,panel.style.getPropertyPriority("display"));
    });

    const isChats = tab === "chats";
    const isContacts = tab === "contacts";
    const search = get("homeSearch");
    const status = get("homeStatus");
    const filters = document.querySelector(".homeFilters");
    if (search) search.style.display = (isChats || isContacts) ? "block" : "none";
    if (status) status.style.display = isChats ? "block" : "none";
    if (filters) filters.style.display = isContacts ? "flex" : "none";

    if (isContacts) {
      const peopleFilter = document.querySelector('.homeFilters button[data-filter="people"]');
      if (peopleFilter) {
        document.querySelectorAll(".homeFilters button").forEach(button => {
          if (button.classList.contains("active") !== (button === peopleFilter)) button.classList.toggle("active", button === peopleFilter);
        });
      }
    }

    document.querySelectorAll(".homeBottom button").forEach(button => {
      const active = button.dataset.tab === tab;
      if (button.classList.contains("active") !== active) button.classList.toggle("active", active);
      if (active && button.getAttribute("aria-current") !== "page") button.setAttribute("aria-current", "page");
      else if (!active && button.hasAttribute("aria-current")) button.removeAttribute("aria-current");
    });
    if (tab !== "chats" && tab !== "contacts") window.scrollTo({ top: 0, behavior: "instant" });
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



  // Swipe between the actual bottom tabs. Keep the native vertical scroll and
  // reuse the same click path (including the existing tab isolation handlers).
  function installFluidHome() {
    const home = document.getElementById("homeView");
    const chat = document.getElementById("chat");
    const nav = home?.querySelector(".homeBottom");
    if (!home || !chat || !nav || home.dataset.klkFluidHome) return;
    home.dataset.klkFluidHome = "1";
    const ids = {chats:"chatsPanel",calls:"callsPanel",updates:"updatesPanel",tools:"toolsPanel"};
    const buttons = () => Array.from(nav.querySelectorAll("button[data-tab]")).filter(b => ids[b.dataset.tab] && !b.hidden && !b.disabled);
    const current = () => home.dataset.klkTab || nav.querySelector("[data-tab].active")?.dataset.tab;
    const panel = tab => document.getElementById(ids[tab]);
    const visible = el => !!el && !el.hidden && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden";
    const mainOpen = () => visible(home) && visible(nav) &&
      !chat.classList.contains("room-open") && !chat.classList.contains("profile-open") &&
      !document.querySelector("dialog[open]") &&
      !["usersOverlay","settingsPanel","invitePanel","explorerPanel","contactProfilePanel","assistantPanel","callOverlay","statusViewer"].some(id => visible(document.getElementById(id)));
    const style = document.createElement("style");
    style.textContent = "#chat:not(.room-open):not(.profile-open) #homeView[data-klk-fluid-home]{scroll-behavior:auto!important;-webkit-overflow-scrolling:touch;overscroll-behavior-y:contain}#chat:not(.room-open):not(.profile-open) #homeView[data-klk-fluid-home] :is(#chatsPanel,#callsPanel,#updatesPanel,#toolsPanel){scroll-behavior:auto!important}";
    document.head.append(style);
    const positions = new Map();
    const surface = tab => {
      const p = panel(tab);
      return p && /auto|scroll/.test(getComputedStyle(p).overflowY) && p.scrollHeight > p.clientHeight ? p : home;
    };
    let generation = 0, swipe = null, gestureNavigation = 0, suppressClickUntil = 0;
    let pendingTab = null, tabAnimation = null;
    const animationTargets = {chats:"chatsList",calls:"callContacts",updates:"statusesFeed",tools:"toolsPanel"};
    home.addEventListener("click", event => {
      if (event.isTrusted && event.detail > 0 && Date.now() < suppressClickUntil) { event.preventDefault(); event.stopImmediatePropagation(); return; }
      const button = event.target.closest(".homeBottom button[data-tab]");
      if (!button || !nav.contains(button)) return;
      const from = current(), to = button.dataset.tab;
      if (!ids[from] || !ids[to] || from === to) return;
      // A tab that has not restored yet still shows the previous tab's offset.
      if (pendingTab !== from) positions.set(from, surface(from).scrollTop);
      pendingTab = to;
      tabAnimation?.cancel?.();
      tabAnimation = null;
      const token = ++generation, direction = gestureNavigation;
      requestAnimationFrame(() => {
        if (token !== generation) return;
        pendingTab = null;
        if (current() !== to || !mainOpen()) return;
        surface(to).scrollTop = positions.get(to) ?? 0;
        if (direction && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
          const target = document.getElementById(animationTargets[to]);
          tabAnimation = target?.animate?.([{transform:"translateX(" + direction * 24 + "px)",opacity:.82},{transform:"translateX(0)",opacity:1}],{duration:180,easing:"cubic-bezier(.2,.7,.2,1)"});
        }
      });
    }, true);

    function blocked(target, activePanel) {
      if (!(target instanceof Element) || !activePanel || (!activePanel.contains(target) && target !== home)) return true;
      if (target.closest("input,textarea,select,option,label,summary,a,video,audio,canvas,iframe,[contenteditable=true],[role=slider],#statusComposer,.statusFab,#statusSearchWrap,.homeBottom,#openUsersFab,[data-no-tab-swipe]")) return true;
      // A nested horizontal carousel owns its own swipe.
      for (let el=target; el && el!==activePanel; el=el.parentElement) {
        const css=getComputedStyle(el);
        if (css.touchAction==="none" || /pan-x/.test(css.touchAction) ||
            (/auto|scroll/.test(css.overflowX) && el.scrollWidth>el.clientWidth+2)) return true;
      }
      return false;
    }
    home.addEventListener("touchstart", event => {
      swipe=null;
      suppressClickUntil=0;
      const tab=current(), activePanel=panel(tab);
      if (event.touches.length!==1 || !ids[tab] || !mainOpen() || blocked(event.target,activePanel)) return;
      const t=event.touches[0], width=document.documentElement.clientWidth;
      // Respect Android's system back gestures at both edges.
      if (t.clientX<24 || t.clientX>width-24) return;
      swipe={tab,x:t.clientX,y:t.clientY,id:t.identifier,axis:null,width};
    },{passive:true});
    home.addEventListener("touchmove", event => {
      if (!swipe) return;
      if (event.touches.length!==1 || current()!==swipe.tab || !mainOpen()) {swipe=null;return;}
      const t=event.touches[0];
      if (t.identifier!==swipe.id) {swipe=null;return;}
      const dx=t.clientX-swipe.x,dy=t.clientY-swipe.y;
      if (!swipe.axis && Math.max(Math.abs(dx),Math.abs(dy))>=12) {
        if (Math.abs(dx)>Math.abs(dy)*1.5) swipe.axis="x";
        else if (Math.abs(dy)>=Math.abs(dx)) {swipe=null;return;}
      }
      if (swipe.axis==="x") {
        // Android WebView may deliver non-cancelable moves even with pan-y.
        // Keep tracking horizontal movement; never cancel a vertical scroll.
        if (event.cancelable) event.preventDefault();
      }
    },{passive:false});
    home.addEventListener("touchend", event => {
      const start=swipe;swipe=null;
      if (!start || event.touches.length || current()!==start.tab || !mainOpen()) return;
      const t=Array.from(event.changedTouches).find(t=>t.identifier===start.id);
      if (!t) return;
      const dx=t.clientX-start.x,dy=t.clientY-start.y;
      if (Math.abs(dx)<Math.max(52,Math.min(100,start.width*.16)) || Math.abs(dx)<Math.abs(dy)*1.5) return;
      const list=buttons(), index=list.findIndex(b=>b.dataset.tab===start.tab);
      const direction=dx<0?1:-1, next=list[index+direction];
      if (index<0 || !next) return;
      if (event.cancelable) event.preventDefault();
      suppressClickUntil=Date.now()+350;
      gestureNavigation=direction;
      try {next.click();} finally {gestureNavigation=0;}
    },{passive:false});
    home.addEventListener("touchcancel",()=>{swipe=null;},{passive:true});
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded",installFluidHome,{once:true});
  else installFluidHome();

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

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", installExplorer, {once:true});
  } else {
    installExplorer();
  }

})();
