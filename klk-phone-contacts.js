(() => {
  "use strict";

  const get = id => document.getElementById(id);
  const panel = get("klkPhoneContactsPanel");
  const discovery = get("klkPhoneDiscovery");
  const sync = get("klkReadPhoneContacts");
  const form = get("klkFindPhoneContact");
  const results = get("klkPhoneContactsResults");
  const status = get("klkPhoneContactsStatus");
  const plugin = window.Capacitor?.Plugins?.KlkPhoneContacts;
  if (!panel || !window.auth) return;

  const profilePhone = document.createElement("small");
  profilePhone.className = "hint";
  profilePhone.hidden = true;
  get("profilePanelName")?.after(profilePhone);

  const contactList = get("usersOverlayPeopleMount");
  contactList?.after(panel);
  const overlay = get("usersOverlay");
  if (overlay) {
    new MutationObserver(() => {
      if (overlay.getAttribute("aria-hidden") === "true") panel.open = false;
    }).observe(overlay, {attributeFilter: ["aria-hidden"]});
  }

  function normalize(value) {
    const compact = String(value || "").trim().replace(/[\s().-]/g, "");
    const local = /^(?:1)?((?:809|829|849)\d{7})$/.exec(compact);
    if (local) return "+1" + local[1];
    return /^\+[1-9]\d{7,14}$/.test(compact) ? compact : null;
  }

  async function request(user, data) {
    const token = await user.getIdToken();
    const response = await fetch("https://us-central1-klk-familia.cloudfunctions.net/klkPhoneContacts", {
      method: "POST",
      headers: {"Content-Type": "application/json", Authorization: "Bearer " + token},
      body: JSON.stringify({data})
    }).catch(() => {
      throw new Error("No se pudo conectar con el servicio de contactos. Inténtalo de nuevo.");
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok || !payload?.result) {
      throw new Error(payload?.error?.message || "La búsqueda de contactos no está disponible.");
    }
    return payload.result;
  }

  let epoch = 0;
  function clear() {
    epoch++;
    results.replaceChildren();
    status.textContent = "";
    get("klkFindPhoneNumber").value = "";
    discovery.checked = false;
    discovery.disabled = true;
    sync.disabled = false;
    form.querySelector("button").disabled = false;
  }

  async function refreshPreference() {
    const user = window.auth.currentUser;
    if (!user || !panel.open) return;
    const generation = epoch;
    discovery.disabled = true;
    try {
      const result = await request(user, {action: "status"});
      if (generation !== epoch || user.uid !== window.auth.currentUser?.uid) return;
      discovery.checked = result.enabled;
      discovery.disabled = false;
    } catch (error) {
      if (generation === epoch) status.textContent = error.message;
    }
  }

  window.auth.onAuthStateChanged(user => {
    clear();
    panel.open = false;
    panel.hidden = !user || !plugin;
    profilePhone.hidden = !user;
    profilePhone.textContent = user?.phoneNumber
      ? "Número verificado: " + user.phoneNumber
      : "Sin número verificado";
  });
  panel.addEventListener("toggle", () => {
    if (panel.open) refreshPreference();
    else clear();
  });

  discovery.addEventListener("change", async () => {
    const user = window.auth.currentUser;
    if (!user) return;
    const enabled = discovery.checked;
    const generation = epoch;
    discovery.disabled = true;
    try {
      const result = await request(user, {action: "configure", enabled});
      if (generation === epoch) discovery.checked = result.enabled;
    } catch (error) {
      if (generation !== epoch) return;
      discovery.checked = !enabled;
      status.textContent = error.message;
    } finally {
      if (generation === epoch) discovery.disabled = false;
    }
  });

  async function lookup(read) {
    const user = window.auth.currentUser;
    if (!user || sync.disabled) return;
    const generation = epoch;
    const active = () => epoch === generation && user.uid === window.auth.currentUser?.uid;
    const submit = form.querySelector("button");
    sync.disabled = submit.disabled = true;
    results.replaceChildren();
    status.textContent = "Buscando contactos…";
    try {
      if (!user.phoneNumber) {
        await user.reload();
        if (!active()) return;
        if (!user.phoneNumber) throw new Error("Tu cuenta necesita un número verificado para buscar contactos.");
        profilePhone.textContent = "Número verificado: " + user.phoneNumber;
      }
      const contacts = await read();
      if (!active()) return;
      const phones = new Map();
      for (const contact of contacts) {
        const number = normalize(contact.normalizedNumber) || normalize(contact.number);
        if (number && !phones.has(number)) phones.set(number, contact.name || number);
      }
      if (!phones.size) throw new Error("No encontramos un número válido.");
      const numbers = [...phones.keys()];
      const matches = new Map();
      for (let offset = 0; offset < numbers.length; offset += 100) {
        const result = await request(user, {action: "lookup", numbers: numbers.slice(offset, offset + 100)});
        if (!active()) return;
        for (const match of result.matches) matches.set(match.number, match.uid);
      }
      status.textContent = matches.size ? matches.size + " números encontrados en KLK." : "No encontramos coincidencias en KLK.";
      for (const [title, found] of [["Contactos en KLK", true], ["Invitar a KLK", false]]) {
        const group = document.createElement("li");
        const heading = document.createElement("h3");
        heading.textContent = title;
        const list = document.createElement("ul");
        for (const [number, name] of phones) {
          const uid = matches.get(number);
          if (Boolean(uid) !== found) continue;
          const row = document.createElement("li");
          row.append(name + " ");
          const button = document.createElement("button");
          button.type = "button";
          button.textContent = uid ? "Abrir chat" : "Invitar";
          button.setAttribute("aria-label", button.textContent + " · " + name);
          button.addEventListener("click", () => {
            if (!active()) return;
            if (uid) {
              get("closeUsersOverlay")?.click();
              openPrivateConversation(uid, name, () => user.uid === window.auth.currentUser?.uid);
            } else {
              get("usersOverlayInvite")?.click();
            }
          });
          row.append(button);
          list.append(row);
        }
        if (list.childElementCount) {
          group.append(heading, list);
          results.append(group);
        }
      }
    } catch (error) {
      if (active()) status.textContent = error.message || "No se pudo leer la agenda.";
    } finally {
      if (active()) sync.disabled = submit.disabled = false;
    }
  }

  sync.addEventListener("click", () => lookup(async () => (await plugin.readContacts()).contacts));
  form.addEventListener("submit", event => {
    event.preventDefault();
    lookup(async () => [{number: get("klkFindPhoneNumber").value}]);
  });
})();
