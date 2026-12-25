(() => {
  "use strict";
  const API = "https://bible-api.com/data";
  const editions = {
    rv1909: { label: "Reina-Valera 1909", short: "RV1909", speech: "es-ES" },
    kjv: { label: "King James Version", short: "KJV", speech: "en-US" }
  };
  const books = [["GEN","Génesis",50],["EXO","Éxodo",40],["LEV","Levítico",27],["NUM","Números",36],["DEU","Deuteronomio",34],["JOS","Josué",24],["JDG","Jueces",21],["RUT","Rut",4],["1SA","1 Samuel",31],["2SA","2 Samuel",24],["1KI","1 Reyes",22],["2KI","2 Reyes",25],["1CH","1 Crónicas",29],["2CH","2 Crónicas",36],["EZR","Esdras",10],["NEH","Nehemías",13],["EST","Ester",10],["JOB","Job",42],["PSA","Salmos",150],["PRO","Proverbios",31],["ECC","Eclesiastés",12],["SNG","Cantares",8],["ISA","Isaías",66],["JER","Jeremías",52],["LAM","Lamentaciones",5],["EZK","Ezequiel",48],["DAN","Daniel",12],["HOS","Oseas",14],["JOL","Joel",3],["AMO","Amós",9],["OBA","Abdías",1],["JON","Jonás",4],["MIC","Miqueas",7],["NAM","Nahúm",3],["HAB","Habacuc",3],["ZEP","Sofonías",3],["HAG","Hageo",2],["ZEC","Zacarías",14],["MAL","Malaquías",4],["MAT","Mateo",28],["MRK","Marcos",16],["LUK","Lucas",24],["JHN","Juan",21],["ACT","Hechos",28],["ROM","Romanos",16],["1CO","1 Corintios",16],["2CO","2 Corintios",13],["GAL","Gálatas",6],["EPH","Efesios",6],["PHP","Filipenses",4],["COL","Colosenses",4],["1TH","1 Tesalonicenses",5],["2TH","2 Tesalonicenses",3],["1TI","1 Timoteo",6],["2TI","2 Timoteo",4],["TIT","Tito",3],["PHM","Filemón",1],["HEB","Hebreos",13],["JAS","Santiago",5],["1PE","1 Pedro",5],["2PE","2 Pedro",3],["1JN","1 Juan",5],["2JN","2 Juan",1],["3JN","3 Juan",1],["JUD","Judas",1],["REV","Apocalipsis",22]];

  const storyGroups = [
    ["Los comienzos", [
      ["La creación", [["La creación del mundo","GEN",1],["El jardín del Edén","GEN",2]]],
      ["Noé y el diluvio", [["El arca","GEN",6,9],["El diluvio","GEN",7],["La tierra vuelve a secarse","GEN",8],["El pacto con Noé","GEN",9,1,17]]],
      ["Abraham y Sara", [["El llamado de Abram","GEN",12,1,9],["La promesa de un hijo","GEN",18,1,15],["Nace Isaac","GEN",21,1,8]]],
      ["José en Egipto", [["José y sus hermanos","GEN",37],["José en prisión","GEN",39],["Los sueños del faraón","GEN",41,1,46],["José se da a conocer a sus hermanos","GEN",45]]]
    ]],
    ["Moisés y los reyes", [
      ["Moisés y la salida de Egipto", [["El nacimiento de Moisés","EXO",2,1,10],["La zarza ardiente","EXO",3],["La Pascua y la salida","EXO",12],["El cruce del mar","EXO",14]]],
      ["David y Goliat", [["El desafío de Goliat","1SA",17,1,30],["David vence a Goliat","1SA",17,31,58]]],
      ["Daniel en el foso de los leones", [["El decreto y la oración de Daniel","DAN",6,1,15],["Daniel sale del foso","DAN",6,16,28]]]
    ]],
    ["La vida de Jesús", [
      ["El nacimiento de Jesús", [["El anuncio a María","LUK",1,26,38],["El nacimiento y los pastores","LUK",2,1,20],["La visita de los magos","MAT",2,1,12]]],
      ["Milagros de Jesús", [["Jesús calma la tormenta","MRK",4,35,41],["La multiplicación de los panes","JHN",6,1,15],["La resurrección de Lázaro","JHN",11,1,44]]],
      ["Parábolas de Jesús", [["El sembrador","MAT",13,1,23],["El buen samaritano","LUK",10,25,37],["El hijo pródigo","LUK",15,11,32]]],
      ["La crucifixión y la resurrección", [["La crucifixión","LUK",23,26,49],["La sepultura","LUK",23,50,56],["La resurrección","LUK",24,1,12],["El camino a Emaús","LUK",24,13,35]]]
    ]],
    ["Los primeros cristianos", [
      ["Pentecostés", [["La venida del Espíritu Santo","ACT",2,1,13],["Pedro habla a la multitud","ACT",2,14,41],["La primera comunidad","ACT",2,42,47]]],
      ["La conversión de Pablo", [["El camino a Damasco","ACT",9,1,9],["Ananías y Saulo","ACT",9,10,19],["Saulo empieza a predicar","ACT",9,20,31]]],
      ["Los viajes de Pablo", [["El comienzo del primer viaje","ACT",13,1,12],["Pablo y Silas en Filipos","ACT",16,6,40],["Pablo llega a Roma","ACT",28,11,31]]]
    ]]
  ];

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
  css.textContent += `
    #klkBibleReader{--kb-bg:#f9f7fc;--kb-card:#fff;--kb-ink:#24172e;--kb-muted:#675c70;--kb-purple:#7525a5;--kb-tint:#f1e7fa;--kb-line:#e1d5ed;--kb-paper:#fffaf4;--kb-green:#12683e;background:var(--kb-bg)!important;color:var(--kb-ink)!important;overscroll-behavior:contain;touch-action:pan-y;box-sizing:border-box}
    html[data-theme="dark"] #klkBibleReader{--kb-bg:#201926;--kb-card:#2c2433;--kb-ink:#f8efff;--kb-muted:#c9bcd3;--kb-purple:#d6aaff;--kb-tint:#412953;--kb-line:#50405e;--kb-paper:#302a32;--kb-green:#b3e7c9}
    #klkBibleReader *,#klkBibleCardDialog *{box-sizing:border-box}
    #klkBibleReader .klkBibleShell{background:var(--kb-bg)!important;min-height:100dvh}
    #klkBibleReader .klkBibleTop{display:flex!important;align-items:center;gap:10px;padding:calc(12px + env(safe-area-inset-top,0px)) 14px 12px!important;background:linear-gradient(120deg,var(--kb-card),var(--kb-tint))!important;color:var(--kb-ink)!important;border-bottom:1px solid var(--kb-line)!important;box-shadow:none}
    #klkBibleReader .klkBibleTop h2{font:800 24px/1.2 system-ui,sans-serif!important;color:var(--kb-purple)!important;margin:0!important}
    #klkBibleReader .klkBibleBrand{display:flex;align-items:center;gap:8px;flex:1;min-width:0}
    #klkBibleReader .klkBibleBrand img{width:39px;height:39px;border-radius:10px;object-fit:cover}
    #klkBibleReader .klkBibleBrand small{display:block;color:var(--kb-muted);font-size:11px}
    #klkBibleReader button,#klkBibleCardDialog button{touch-action:manipulation;white-space:normal;text-transform:none;letter-spacing:normal}
    #klkBibleReader .klkBibleBack{display:grid!important;place-items:center;flex:0 0 44px;width:44px!important;height:44px;min-width:44px;margin:0!important;padding:0!important;background:var(--kb-tint)!important;color:var(--kb-purple)!important;border:0!important;border-radius:13px!important;font:700 25px/1 system-ui!important}
    #klkBibleReader .klkBibleBody{padding:14px 14px calc(22px + env(safe-area-inset-bottom,0px))!important}
    #klkBibleReader .klkBibleField label{font-size:14px;color:var(--kb-purple)!important}
    #klkBibleReader .klkBibleField select,#klkBibleReader #klkBibleSpeed{display:block;width:100%;min-height:46px;background:var(--kb-card)!important;color:var(--kb-ink)!important;border:1px solid var(--kb-line)!important;border-radius:12px;padding:10px!important;font:500 15px system-ui,sans-serif!important}
    #klkBibleReader .klkBibleFields{grid-template-columns:minmax(0,1.4fr) minmax(0,1fr)}
    #klkBibleReader .klkBibleControls{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px;margin:12px 0}
    #klkBibleReader .klkBibleBtn{display:flex!important;justify-content:center;align-items:center;gap:6px;width:100%!important;min-height:46px;margin:0!important;padding:10px 8px!important;border:1px solid var(--kb-line)!important;border-radius:13px!important;background:var(--kb-tint)!important;color:var(--kb-purple)!important;font:700 14px/1.3 system-ui,sans-serif!important;box-shadow:none!important}
    #klkBibleReader #klkBibleListen{grid-column:1/-1;min-height:52px;background:linear-gradient(135deg,#ab43d1,#661493)!important;color:#fff!important;border:0!important;font-size:18px!important}
    #klkBibleReader button:disabled{opacity:.48!important;cursor:default}
    #klkBibleReader button:not(:disabled):active{transform:scale(.98);filter:brightness(.96)}
    #klkBibleReader button:focus-visible,#klkBibleReader select:focus-visible{outline:2px solid var(--kb-purple);outline-offset:2px}
    #klkBibleReader .klkBibleQuick{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px;margin:10px 0;align-items:center}
    #klkBibleReader .klkBibleSpeedField{grid-column:1/-1;display:flex;align-items:center;gap:12px;color:var(--kb-purple);font-size:13px;font-weight:700}
    #klkBibleReader #klkBibleSpeed{width:auto;flex:1;min-width:0}
    #klkBibleReader .klkBibleQuick .klkBibleBtn,#klkBibleReader #klkBibleMakeCard{background:color-mix(in srgb,var(--kb-green) 9%,var(--kb-card))!important;color:var(--kb-green)!important;border-color:color-mix(in srgb,var(--kb-green) 35%,var(--kb-card))!important}
    #klkBibleReader .klkBibleFont{display:flex;align-items:center;gap:7px;margin:10px 0;color:var(--kb-muted);font-size:13px}
    #klkBibleReader .klkBibleFont span{flex:1}
    #klkBibleReader .klkBibleFont button{display:grid!important;place-items:center;width:44px!important;height:44px;min-width:44px;margin:0!important;padding:0!important;border:1px solid var(--kb-line)!important;border-radius:12px!important;background:var(--kb-tint)!important;color:var(--kb-purple)!important;font:700 16px system-ui!important}
    #klkBibleReader #klkBibleStatus{color:var(--kb-muted)!important;min-height:20px;margin:4px 0 12px}
    #klkBibleReader .klkBiblePage{background:var(--kb-paper)!important;color:var(--kb-ink)!important;border:1px solid var(--kb-line)!important;border-radius:17px!important;padding:16px 13px!important;box-shadow:0 4px 16px #24103c0a!important;margin:14px 0;animation:none!important}
    #klkBibleReader .klkBibleTitle{color:var(--kb-purple)!important;font-size:23px}
    #klkBibleReader .klkBibleVerse{border-color:var(--kb-line)!important;grid-template-columns:22px minmax(0,1fr);overflow-wrap:anywhere;cursor:pointer}
    #klkBibleReader .klkBibleVerse:has(input:checked){background:var(--kb-tint);border-radius:8px}
    #klkBibleReader .klkBibleVerse input{accent-color:var(--kb-purple)!important}
    #klkBibleReader .klkBibleNum{color:var(--kb-purple)!important}
    #klkBibleReader .klkBibleHint{color:var(--kb-muted)!important}
    #klkBibleReader [hidden]{display:none!important}
    .klkBibleModes,.klkBibleStories section{display:grid;gap:8px;margin:10px 0}
    .klkBibleModes{grid-template-columns:1fr 1fr}
    #klkBibleReader .klkBibleModes button[aria-pressed="true"]{background:var(--kb-purple)!important;color:var(--kb-card)!important}
    .klkBibleStories h3,.klkBibleStoryPart h4{margin:12px 0 4px;color:var(--kb-purple)}
    .klkBibleStoryPart p{font-family:Georgia,serif;line-height:1.6;margin:8px 0}
    .klkBibleStoryPart{padding-bottom:16px;margin-bottom:12px;border-bottom:1px solid var(--kb-line)}
    @media(max-width:350px){#klkBibleReader .klkBibleBody{padding-inline:10px!important}#klkBibleReader .klkBibleTop h2{font-size:21px!important}}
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
      <div class="klkBibleShell"><header class="klkBibleTop"><button class="klkBibleBack" id="klkBibleClose" type="button" aria-label="Volver a Herramientas">←</button><div class="klkBibleBrand"><img src="./assets/file_0000000058e88212afea8bb7c50b88ef.png?v=148" alt=""><div><small>KLK Familia</small><h2>Biblia</h2></div></div></header>
      <main class="klkBibleBody"><nav class="klkBibleModes" aria-label="Secciones de la Biblia"><button id="klkBibleChaptersMode" class="klkBibleBtn" type="button" aria-pressed="true">Capítulos</button><button id="klkBibleStoriesMode" class="klkBibleBtn" type="button" aria-pressed="false">Historias</button></nav><div id="klkBibleStories" class="klkBibleStories" hidden></div><p id="klkBibleStatus" role="status" aria-live="polite">Elige un libro y capítulo.</p><button id="klkBibleRetry" class="klkBibleBtn secondary" type="button" hidden>Reintentar</button>
      <div id="klkBibleEditionField" class="klkBibleField"><label for="klkBibleEdition">Idioma y versión</label><select id="klkBibleEdition"><option value="rv1909">Español · Reina-Valera 1909</option><option value="kjv">English · King James Version</option></select></div>
      <div id="klkBibleChapterFields" class="klkBibleFields"><div class="klkBibleField"><label for="klkBibleBook">Libro</label><select id="klkBibleBook"></select></div><div class="klkBibleField"><label for="klkBibleChapter">Capítulo</label><select id="klkBibleChapter"></select></div></div>
      <div id="klkBiblePlayback" class="klkBibleControls"><button class="klkBibleBtn" id="klkBibleListen" type="button">▶ Escuchar</button><button class="klkBibleBtn secondary" id="klkBiblePause" type="button" disabled>⏸ Pausar</button><button class="klkBibleBtn secondary" id="klkBibleStop" type="button" disabled>■ Detener</button></div><div id="klkBibleQuickControls" class="klkBibleQuick"><label class="klkBibleSpeedField" for="klkBibleSpeed">Velocidad <select id="klkBibleSpeed"><option value="0.75">0,75× · Lenta</option><option value="0.95" selected>Normal</option><option value="1.25">1,25×</option><option value="1.5">1,5×</option></select></label><button class="klkBibleBtn secondary" id="klkBiblePrev" type="button">‹ Anterior</button><button class="klkBibleBtn secondary" id="klkBibleNext" type="button">Siguiente ›</button></div><div id="klkBibleFontControls" class="klkBibleFont"><span>Tamaño de letra</span><button id="klkBibleSmaller" type="button" aria-label="Reducir letra">A−</button><button id="klkBibleLarger" type="button" aria-label="Aumentar letra">A＋</button></div>
      <button class="klkBibleBtn secondary" id="klkBibleMakeCard" type="button" disabled>Compartir versículo en Actividades</button>
      <article class="klkBiblePage" id="klkBiblePage"><h3 class="klkBibleTitle" id="klkBiblePageTitle">Elige un capítulo</h3><div id="klkBibleVerses"></div></article>
      <p class="klkBibleHint">La consulta de textos requiere Internet. Los pasajes se solicitan a bible-api.com; tus mensajes personales no se envían con esa consulta.</p></main></div>`;
    document.body.append(reader);

    const dialog = document.createElement("section");
    dialog.id = "klkBibleCardDialog"; dialog.hidden = true; dialog.setAttribute("role", "dialog"); dialog.setAttribute("aria-modal", "true"); dialog.setAttribute("aria-labelledby", "klkBibleCardHeading");
    dialog.innerHTML = `<div class="klkBibleDialog"><div class="klkBibleDialogHead"><h3 id="klkBibleCardHeading">Tarjeta para Actividades</h3><button id="klkBibleCardClose" class="klkBibleBack" type="button" aria-label="Cerrar">×</button></div><canvas id="klkBibleCanvas" class="klkBibleCardCanvas" width="1080" height="1920"></canvas><textarea id="klkBibleCaption" class="klkBibleCaption" maxlength="500" aria-label="Texto para el estado"></textarea><p class="klkBibleHint">La tarjeta se prepara en el editor de estados; revisa el borrador y pulsa Publicar cuando esté listo.</p><div class="klkBibleDialogActions"><button class="klkBibleBtn secondary" id="klkBibleCopy" type="button">Copiar texto</button><button class="klkBibleBtn secondary" id="klkBibleDownload" type="button">Descargar tarjeta</button><button class="klkBibleBtn" id="klkBibleUseStatus" type="button">Usar tarjeta en Actividades</button></div></div>`;
    document.body.append(dialog);

    const edition = $("klkBibleEdition"), bibleBook = $("klkBibleBook"), bibleChapter = $("klkBibleChapter"), list = $("klkBibleVerses"), page = $("klkBiblePage"), status = $("klkBibleStatus"), makeCard = $("klkBibleMakeCard");
    const cache = new Map(), languageCache = new Map(); let current = [], fontScale = 1, speaking = false, paused = false, singleVerse = null, readIndex = 0, request = 0, speechRun = 0, activeSpeechLanguage = "", controller = null, loadedKey = "", nativeStop = Promise.resolve();
    books.forEach(([code, name]) => { const option = document.createElement("option"); option.value = code; option.textContent = name; bibleBook.append(option); });
    bibleBook.value = "PSA";
    let mode = "chapter", selectedStory = null;
    const storyList = $("klkBibleStories");
    const speechLanguage = () => editions[mode === "chapter" ? edition.value : "rv1909"].speech;
    async function fetchChapter(lang, code, chapter, signal) {
      const key = `${lang}:${code}/${chapter}`;
      let data = cache.get(key);
      if (!data) {
        const response = await fetch(`${API}/${lang}/${code}/${chapter}`, {signal, headers:{Accept:"application/json"}});
        if (!response.ok) throw new Error("API request failed");
        data = await response.json();
        if (signal.aborted) throw new Error("Lectura cancelada");
        if (!Array.isArray(data.verses) || !data.verses.length) throw new Error("No verses returned");
        cache.set(key,data);
        if (cache.size > 40) cache.delete(cache.keys().next().value);
      }
      return data.verses.map(row => ({number:Number(row.verse),text:String(row.text || "").trim()})).filter(row => Number.isInteger(row.number) && row.text);
    }
    function setMode(next) {
      stopSpeech();
      request++;
      controller?.abort();
      mode = next;
      current = [];
      loadedKey = "";
      list.replaceChildren();
      makeCard.disabled = true;
      $("klkBibleListen").disabled = true;
      $("klkBibleRetry").hidden = true;
      $("klkBibleChaptersMode").setAttribute("aria-pressed", String(mode === "chapter"));
      $("klkBibleStoriesMode").setAttribute("aria-pressed", String(mode !== "chapter"));
      storyList.hidden = mode !== "stories";
      for (const id of ["klkBibleEditionField","klkBibleChapterFields","klkBiblePrev","klkBibleNext","klkBibleFontControls","klkBibleMakeCard"]) $(id).hidden = mode !== "chapter";
      $("klkBiblePlayback").hidden = $("klkBibleQuickControls").hidden = page.hidden = mode === "stories";
      $("klkBibleListen").textContent = mode === "story" ? "▶ Escuchar historia" : "▶ Escuchar";
      if (mode === "stories") status.textContent = "Reina-Valera 1909 · Elige una historia.";
    }
    function chapterFromStory(code, chapter) {
      setMode("chapter");
      edition.value = "rv1909";
      bibleBook.value = code;
      fillChapters(false);
      bibleChapter.value = String(chapter);
      reader.scrollTop = 0;
      void loadChapter();
    }
    async function loadStory(story) {
      setMode("story");
      selectedStory = story;
      reader.scrollTop = 0;
      const [title, parts] = story;
      $("klkBiblePageTitle").textContent = title;
      status.textContent = "Cargando historia · Reina-Valera 1909…";
      controller = new AbortController();
      const {signal} = controller, currentRequest = request;
      const verses = [], fragment = document.createDocumentFragment();
      try {
        for (const [heading, code, chapter, first, last] of parts) {
          const rows = await fetchChapter("rv1909", code, chapter, signal);
          if (currentRequest !== request) return;
          const chosen = rows.filter(row => row.number >= (first ?? 1) && row.number <= (last ?? Infinity));
          if (!chosen.length) throw new Error("Pasaje sin versículos");
          const section = document.createElement("section");
          section.className = "klkBibleStoryPart";
          const name = document.createElement("h4");
          name.textContent = heading;
          const reference = document.createElement("p");
          reference.className = "klkBibleHint";
          reference.textContent = `${books.find(book => book[0] === code)[1]} ${chapter}${first ? `:${first}${last ? `–${last}` : " en adelante"}` : ""}`;
          section.append(name, reference);
          for (const verse of chosen) {
            const line = document.createElement("p");
            line.textContent = `${verse.number} ${verse.text}`;
            section.append(line);
          }
          const openChapter = document.createElement("button");
          openChapter.type = "button";
          openChapter.className = "klkBibleBtn secondary";
          openChapter.textContent = "Abrir capítulo completo";
          openChapter.addEventListener("click", () => chapterFromStory(code, chapter));
          section.append(openChapter);
          fragment.append(section);
          verses.push(...chosen);
        }
        current = verses;
        list.append(fragment);
        $("klkBibleListen").disabled = false;
        status.textContent = `Reina-Valera 1909 · ${parts.length} partes`;
      } catch (error) {
        if (currentRequest !== request) return;
        $("klkBibleRetry").hidden = false;
        status.textContent = "No se pudo cargar la historia. Comprueba la conexión e inténtalo de nuevo.";
      }
    }
    for (const [group, stories] of storyGroups) {
      const section = document.createElement("section"), heading = document.createElement("h3");
      heading.textContent = group;
      section.append(heading);
      for (const story of stories) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "klkBibleBtn secondary";
        button.textContent = story[0];
        button.addEventListener("click", () => void loadStory(story));
        section.append(button);
      }
      storyList.append(section);
    }
    $("klkBibleStoriesMode").addEventListener("click", () => { setMode("stories"); reader.scrollTop = 0; });
    $("klkBibleChaptersMode").addEventListener("click", () => { if (mode !== "chapter") {setMode("chapter");void loadChapter();} });
    function pageTurn() { page.classList.remove("turn"); }
    function setSpeechControls(active) {
      $("klkBiblePause").disabled = !active || (!!nativeTts && typeof nativeTts.stop!=="function");
      $("klkBibleStop").disabled = !active;
      $("klkBiblePause").textContent = "⏸ Pausar";
    }
    function stopSpeech() {
      speechRun++;
      const wasActive = speaking || paused;
      speaking = false; paused = false; singleVerse = null;
      if ("speechSynthesis" in window) speechSynthesis.cancel();
      if (wasActive && nativeTts && typeof nativeTts.stop === "function") nativeStop = nativeStop.catch(() => {}).then(() => nativeTts.stop()).catch(() => {});
      setSpeechControls(false);
    }
    function speechFailure(error, run) {
      if (run !== speechRun) return;
      speaking = false; paused = false;
      setSpeechControls(false);
      status.textContent = nativeTts
        ? "Android no pudo iniciar la voz. Revisa el motor de texto a voz y descarga Español en los ajustes del teléfono."
        : "No se pudo leer. Comprueba que haya una voz para el idioma elegido.";
      console.warn("Error de lectura bíblica:", error);
    }
    async function resolveNativeLanguage(target) {
      if (!nativeTts || typeof nativeTts.getSupportedLanguages !== "function") return target;
      if (languageCache.has(target)) return languageCache.get(target);
      try {
        const result = await nativeTts.getSupportedLanguages();
        const languages = Array.isArray(result) ? result : (result?.languages || []);
        const normalized = target.toLowerCase();
        const found = languages.find(lang => String(lang).toLowerCase() === normalized) || languages.find(lang => String(lang).toLowerCase().startsWith(normalized.split("-")[0] + "-")) || null;
        if(found)languageCache.set(target,found);return found;
      } catch (error) {
        return target;
      }
    }
    function say(text, onend, onerror, run = speechRun) {
      const lang = activeSpeechLanguage || speechLanguage();
      if (nativeTts && typeof nativeTts.speak === "function") {
        status.textContent = "Reproduciendo con la voz del teléfono…";
        nativeStop.then(() => { if(run !== speechRun || !speaking || paused)return; return nativeTts.speak({ text, lang, rate: Number($("klkBibleSpeed").value), pitch: 1.0, volume: 1.0 }); })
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
      utterance.rate = Number($("klkBibleSpeed").value);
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
      speaking = true; singleVerse = verse;
      setSpeechControls(true);
      status.textContent = "Preparando la voz del teléfono…";
      const language = await resolveNativeLanguage(speechLanguage());
      if (run !== speechRun) return;
      if (!language) { speechFailure(new Error("No hay una voz para este idioma"), run); return; }
      activeSpeechLanguage = language;
      playSingle(run);
    }
    function playSingle(run){if(!singleVerse||paused||run!==speechRun)return;if(!say(singleVerse.text,()=>{speaking=false;singleVerse=null;setSpeechControls(false);status.textContent="Terminó la lectura del versículo.";},error=>speechFailure(error,run),run))speechFailure(new Error("Voz no disponible"),run);}
    function speakVerse(verse) { startVerse(verse); }
    async function loadChapter() {
      stopSpeech(); controller?.abort(); controller = new AbortController(); const signal=controller.signal; current=[]; loadedKey=""; $("klkBibleListen").disabled=true; $("klkBibleRetry").hidden=true; makeCard.disabled = true; const currentRequest = ++request; const item = books.find(row => row[0] === bibleBook.value); const chapterNumber = Number(bibleChapter.value || 1); const lang = edition.value;
      if (!item) return; status.textContent = `Cargando ${item[1]} ${chapterNumber} · ${editions[lang].label}…`; list.replaceChildren(); $("klkBiblePageTitle").textContent = `${item[1]} ${chapterNumber}`; pageTurn();
      const key = `${lang}:${item[0]}/${chapterNumber}`; updateNav();
      try { const verses = await fetchChapter(lang,item[0],chapterNumber,signal); if(currentRequest!==request)return;
        current = verses; if (!current.length) throw new Error("No verses returned");
        const fragment=document.createDocumentFragment(); current.forEach(verse => { const row = document.createElement("label"); row.className = "klkBibleVerse"; const check = document.createElement("input"); check.type = "checkbox"; check.setAttribute("aria-label", `Seleccionar versículo ${verse.number}`); const text = document.createElement("span"); text.style.fontSize = `${16 * fontScale}px`; const number = document.createElement("strong"); number.className = "klkBibleNum"; number.textContent = `${verse.number} `; text.append(number, document.createTextNode(verse.text)); check.addEventListener("change", () => { if (check.checked) { list.querySelectorAll("input").forEach(other => { if (other !== check) other.checked = false; }); speakVerse(verse); } makeCard.disabled = !list.querySelector("input:checked"); }); row.append(check, text); fragment.append(row); }); list.append(fragment); loadedKey=key; $("klkBibleListen").disabled=false;
        status.textContent = `${item[1]} ${chapterNumber} · ${current.length} versículos · ${editions[lang].short}`;
      } catch (error) { if (currentRequest !== request) return; current = []; $("klkBibleRetry").hidden=false; status.textContent = "No se pudo cargar el capítulo. Comprueba la conexión e inténtalo de nuevo."; }
    }
    function fillChapters(shouldLoad = true) { bibleChapter.replaceChildren(); const item = books.find(row => row[0] === bibleBook.value); for (let i = 1; i <= (item?.[2] || 1); i++) { const option = document.createElement("option"); option.value = String(i); option.textContent = String(i); bibleChapter.append(option); } if (shouldLoad) loadChapter(); }
    function updateNav(){ const idx=books.findIndex(row=>row[0]===bibleBook.value), n=Number(bibleChapter.value||1); $("klkBiblePrev").disabled=idx===0&&n===1; $("klkBibleNext").disabled=idx===books.length-1&&n===books[idx][2]; }
    function navigateChapter(delta){let idx=books.findIndex(row=>row[0]===bibleBook.value), n=Number(bibleChapter.value)+delta;if(n<1){if(idx<=0)return;idx--;n=books[idx][2];}else if(n>books[idx][2]){if(idx>=books.length-1)return;idx++;n=1;}if(bibleBook.value!==books[idx][0]){bibleBook.value=books[idx][0];fillChapters(false);}bibleChapter.value=String(n);loadChapter();}
    function openReader() { if(!reader.hidden)return; if (window.klkNavigateTab) window.klkNavigateTab("tools"); reader.hidden = false; reader.setAttribute("aria-hidden", "false"); reader.scrollTop=0; if(mode==="stories")return;if(mode==="story"){void loadStory(selectedStory);return;} const key=edition.value+":"+bibleBook.value+"/"+bibleChapter.value;if(loadedKey!==key)loadChapter();else {updateNav();const item=books.find(row=>row[0]===bibleBook.value);status.textContent=item[1]+" "+bibleChapter.value+" · "+current.length+" versículos · "+editions[edition.value].short;} }
    function closeReader() { stopSpeech(); request++; controller?.abort(); reader.hidden = true; reader.setAttribute("aria-hidden", "true"); dialog.hidden=true; entry.focus({preventScroll:true}); }
    entry.addEventListener("click", openReader); $("klkBibleClose").addEventListener("click", closeReader); $("klkBibleRetry").addEventListener("click",()=>mode==="story"?loadStory(selectedStory):loadChapter()); $("klkBiblePrev").addEventListener("click",()=>navigateChapter(-1)); $("klkBibleNext").addEventListener("click",()=>navigateChapter(1)); edition.addEventListener("change", loadChapter); bibleBook.addEventListener("change", fillChapters); bibleChapter.addEventListener("change", loadChapter);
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
      const language = await resolveNativeLanguage(speechLanguage());
      if (run !== speechRun) return;
      if (!language) { speechFailure(new Error("No hay una voz para este idioma"), run); return; }
      activeSpeechLanguage = language;
      readNext(run);
    });
    function readNext(run = speechRun) {
      if (!speaking || paused || run !== speechRun) return;
      if (readIndex >= current.length) {
        speaking = false;
        setSpeechControls(false);
        status.textContent = mode === "story" ? "Terminó la lectura de la historia." : "Terminó la lectura del capítulo.";
        return;
      }
      status.textContent = `Leyendo versículo ${readIndex + 1} de ${current.length}…`;
      if(!say(current[readIndex].text, () => { if (run !== speechRun) return; readIndex++; readNext(run); }, error => speechFailure(error, run), run))speechFailure(new Error("Voz no disponible"),run);
    }
    $("klkBiblePause").addEventListener("click", async () => {
      if (!speaking) return;
      if(nativeTts){
        if(typeof nativeTts.stop!=="function")return;
        if(!paused){paused=true;speechRun++;nativeStop=nativeStop.catch(()=>{}).then(()=>nativeTts.stop()).catch(()=>{});$("klkBiblePause").textContent="▶ Continuar";status.textContent="Pausado. Al continuar se repite el versículo actual.";return;}
        paused=false;const run=++speechRun;$("klkBiblePause").textContent="⏸ Pausar";
        const language=await resolveNativeLanguage(speechLanguage());if(run!==speechRun)return;if(!language){speechFailure(new Error("No hay voz"),run);return;}activeSpeechLanguage=language;
        if(singleVerse)playSingle(run);else readNext(run);return;
      }
      if (speechSynthesis.paused) { speechSynthesis.resume(); $("klkBiblePause").textContent = "⏸ Pausar"; }
      else { speechSynthesis.pause(); $("klkBiblePause").textContent = "▶ Continuar"; }
    });
    $("klkBibleStop").addEventListener("click", ()=>{stopSpeech();status.textContent="Lectura detenida.";});
    function setFont(value) { fontScale = Math.max(.85, Math.min(1.6, Math.round(value * 10) / 10)); list.querySelectorAll(".klkBibleVerse > span").forEach(node => { node.style.fontSize = `${16 * fontScale}px`; }); }
    $("klkBibleSmaller").addEventListener("click", () => setFont(fontScale - .1)); $("klkBibleLarger").addEventListener("click", () => setFont(fontScale + .1));
    function selection() { const checked = list.querySelector("input:checked"), item = books.find(row => row[0] === bibleBook.value); if (!checked || !item) return null; const number = Number(checked.getAttribute("aria-label").replace(/\D/g, "")); const verse = current.find(row => row.number === number); if (!verse) return null; const ref = `${item[1]} ${bibleChapter.value}:${number}`; return { verse, ref, edition: editions[edition.value], text: `${ref}\n${verse.text}\n— ${editions[edition.value].label}` }; }
    function drawCard(text, ref, lang) { const canvas = $("klkBibleCanvas"), ctx = canvas.getContext("2d"), w = canvas.width, h = canvas.height; const gradient = ctx.createLinearGradient(0, 0, w, h); gradient.addColorStop(0, "#32105f"); gradient.addColorStop(.55, "#58319a"); gradient.addColorStop(1, "#075e54"); ctx.fillStyle = gradient; ctx.fillRect(0, 0, w, h); ctx.fillStyle = "#ffffff12"; ctx.beginPath(); ctx.arc(930, 165, 330, 0, Math.PI * 2); ctx.fill(); ctx.beginPath(); ctx.arc(120, 1760, 300, 0, Math.PI * 2); ctx.fill(); ctx.textAlign = "center"; ctx.fillStyle = "#fff"; ctx.font = "700 42px Arial"; ctx.fillText("KLK FAMILIA", w / 2, 155); ctx.fillStyle = "#efe7ff"; ctx.font = "700 28px Arial"; ctx.fillText(lang.short, w / 2, 218); const x = 92, y = 330, cw = w - 184, ch = 1260; ctx.fillStyle = "#fffdf7"; ctx.beginPath(); ctx.roundRect(x, y, cw, ch, 46); ctx.fill(); ctx.fillStyle = "#6b40b7"; ctx.font = "700 30px Arial"; ctx.fillText(lang.short === "KJV" ? "A VERSE FOR YOU" : "UN VERSÍCULO PARA TI", w / 2, y + 95); let size = 62, lines = []; const words = text.split(/\s+/), maxWidth = cw - 130; const wrap = fontSize => { ctx.font = `${fontSize}px Georgia, serif`; const out = []; let line = ""; words.forEach(word => { const test = line ? `${line} ${word}` : word; if (ctx.measureText(test).width > maxWidth && line) { out.push(line); line = word; } else line = test; }); if (line) out.push(line); return out; }; lines = wrap(size); while (lines.length * size * 1.42 > 900 && size > 30) { size -= 2; lines = wrap(size); } ctx.fillStyle = "#252a26"; ctx.font = `${size}px Georgia, serif`; ctx.textBaseline = "middle"; const lineHeight = size * 1.42, y0 = y + 175 + (900 - lines.length * lineHeight) / 2; lines.forEach((line, i) => ctx.fillText(line, w / 2, y0 + i * lineHeight, maxWidth)); ctx.textBaseline = "alphabetic"; ctx.fillStyle = "#6b40b7"; ctx.font = "700 34px Arial"; ctx.fillText(ref, w / 2, y + ch - 130); ctx.fillStyle = "#667078"; ctx.font = "24px Arial"; ctx.fillText(lang.label, w / 2, y + ch - 75); ctx.fillStyle = "#fff"; ctx.font = "26px Arial"; ctx.fillText("Comparte esperanza", w / 2, h - 110); }
    function blob() { return new Promise((resolve, reject) => $("klkBibleCanvas").toBlob(result => result ? resolve(result) : reject(new Error("No se pudo crear la tarjeta")), "image/png")); }
    // Prepare a compact status image while the user reviews the full-size card.
    // Keep the original canvas for the lossless PNG download.
    let statusDraft = null;
    function prepareStatusImage() {
      const source = $("klkBibleCanvas"), preview = document.createElement("canvas");
      preview.width = 720; preview.height = 1280;
      const context = preview.getContext("2d");
      if (!context) return Promise.resolve(null);
      context.drawImage(source, 0, 0, preview.width, preview.height);
      return new Promise(resolve => preview.toBlob(image => {
        if (!image || image.type !== "image/jpeg") return resolve(null);
        const file = new File([image], "klk-tarjeta-biblica.jpg", {type: "image/jpeg"});
        if (file.size <= 500 * 1024) (window.klkPreparedStatusImages ||= new WeakSet()).add(file);
        resolve(file);
      }, "image/jpeg", .88)).catch(() => null);
    }
    makeCard.addEventListener("click", () => {
      const picked = selection(); if (!picked) return;
      $("klkBibleCaption").value = picked.text;
      drawCard(picked.verse.text, picked.ref, picked.edition);
      dialog.hidden = false;
      statusDraft = {ref: picked.ref, file: prepareStatusImage()};
    });
    $("klkBibleCardClose").addEventListener("click", () => { dialog.hidden = true; statusDraft = null; });
    $("klkBibleCopy").addEventListener("click", async () => { try { await navigator.clipboard.writeText($("klkBibleCaption").value); } catch (error) { $("klkBibleCaption").select(); document.execCommand("copy"); } status.textContent = "Texto copiado para pegar en el chat o en un estado."; });
    $("klkBibleDownload").addEventListener("click", async () => { try { const url = URL.createObjectURL(await blob()), link = document.createElement("a"); link.href = url; link.download = "klk-tarjeta-biblica.png"; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1500); } catch (error) { status.textContent = "No se pudo descargar la tarjeta."; } });
    $("klkBibleUseStatus").addEventListener("click", async () => {
      const input = $("statusPhoto"), caption = $("statusText"), button = $("klkBibleUseStatus"), draft = statusDraft;
      if (button.disabled || !draft) return;
      if (!input || !caption || typeof DataTransfer === "undefined") { status.textContent = "No encontré el editor de Actividades disponible."; return; }
      button.disabled = true;
      try {
        let file = await draft.file;
        if (statusDraft !== draft || dialog.hidden) return;
        if (!file) file = new File([await blob()], "klk-tarjeta-biblica.png", {type: "image/png"});
        if (statusDraft !== draft || dialog.hidden) return;
        const transfer = new DataTransfer(); transfer.items.add(file); input.files = transfer.files; if (window.klkPreparedStatusImages?.has(file) && input.files[0]) window.klkPreparedStatusImages.add(input.files[0]); caption.value = draft.ref; window.klkStatusEditedFiles = [];
        dialog.hidden = true; statusDraft = null; closeReader();
        if (window.klkNavigateTab) window.klkNavigateTab("updates");
        // The media change listener opens the composer without focusing text.
        input.dispatchEvent(new Event("change", { bubbles: true }));
        const feedback = $("statusFeedback"); if (feedback) feedback.textContent = "";
      } catch (error) { status.textContent = "No se pudo pasar la tarjeta al editor de Actividades."; }
      finally { button.disabled = false; }
    });
    fillChapters(false); updateNav(); $("klkBibleListen").disabled=true;
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount, { once: true }); else mount();
})();
