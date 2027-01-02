import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const start = html.indexOf("/* KLK: actualizaciones oficiales Android y web. */");
assert.ok(start >= 0);
const script = html.slice(start, html.indexOf("</script>", start));
const digest = "a".repeat(64);
const info = {
    body: "KLK_VERSION_CODE=158",
    assets: [{ name: "klk-manin.apk", size: 100, digest: "sha256:" + digest,
        browser_download_url: "https://github.com/cedanoconan-coder/klk-android/releases/download/android-158/klk-manin.apk" }]
};

class Element {
    constructor(tag = "div") {
        this.tagName = tag.toUpperCase();
        this.style = {};
        this.dataset = {};
        this.children = [];
        this.listeners = {};
        this.attributes = {};
    }
    setAttribute(name, value) { this.attributes[name] = value; }
    removeAttribute(name) { delete this.attributes[name]; }
    addEventListener(name, handler) { this.listeners[name] = handler; }
    append(...children) { this.children.push(...children); }
    before(el) { this.previous = el; }
    after(el) { this.next = el; }
    remove() { this.removed = true; }
    querySelector(selector) {
        return this.children.find(el => selector === "[data-cancel-update]"
            ? el.dataset.cancelUpdate : el.tagName === selector.toUpperCase());
    }
    click() {
        const event = { prevented: false, preventDefault() { this.prevented = true; } };
        this.listeners.click?.(event);
        this.onclick?.(event);
        return event;
    }
}
const drain = async () => {
    for (let i = 0; i < 5; i++) await new Promise(resolve => setImmediate(resolve));
};

async function harness({ release = info, native = true, available = true, initial = { state: "idle" } } = {}) {
    const elements = Object.fromEntries(["klkUpdateSettings", "klkCheckUpdate", "klkUpdateResult", "klkUpdateDownload", "klkInstalledVersion"]
        .map(id => [id, new Element(id === "klkUpdateDownload" ? "a" : "div")]));
    const callbacks = {}, intervals = new Map(), downloads = [], installs = [], replacements = [];
    let state = initial, timer = 0, permission = true;
    const document = {
        hidden: false, visibilityState: "visible", readyState: "complete", activeElement: null,
        body: new Element("body"), getElementById: id => elements[id],
        createElement: tag => new Element(tag), querySelector: () => null,
        querySelectorAll: () => [], addEventListener: (name, handler) => { callbacks[name] = handler; }
    };
    const updater = {
        async status() {
            if (!available) throw Error("plugin not implemented");
            return state;
        },
        async download(data) {
            downloads.push(JSON.parse(JSON.stringify(data)));
            return state = { state: "downloading", code: 158, total: 100, received: 0 };
        },
        async install() {
            installs.push(true);
            return { ...state, ...(permission ? { permissionRequired: true } : { installerOpened: true }) };
        },
        async cancel() { return state = { state: "idle" }; }
    };
    const window = {
        Capacitor: native ? { isNativePlatform: () => true, Plugins: { KlkUpdate: updater } } : null,
        addEventListener: (name, handler) => { callbacks[name] = handler; },
        setInterval: (handler, delay) => { intervals.set(++timer, { handler, delay }); return timer; },
        clearInterval: id => intervals.delete(id)
    };
    const storage = new Map();
    const location = { href: "https://localhost/index.html", search: "", replace: url => replacements.push(url) };
    vm.runInNewContext(script, {
        window, document, navigator: { onLine: true }, location, URL, URLSearchParams,
        AbortController, setTimeout, clearTimeout, console: { warn() {} }, Date,
        localStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) },
        fetch: async () => ({ ok: true, json: async () => native ? release : { version: 158 } })
    });
    await drain();
    return {
        elements, document, downloads, installs, replacements, callbacks, intervals, window,
        setState: value => { state = value; },
        setPermission: value => { permission = value; },
        async tick() {
            for (const entry of intervals.values()) if (entry.delay === 1000) entry.handler();
            await drain();
        }
    };
}

test("official APK downloads internally, reports progress and asks Android to install after a click", async () => {
    const h = await harness();
    const button = h.elements.klkUpdateDownload;
    const status = h.elements.klkUpdateResult;
    assert.equal(button.textContent, "Actualizar ahora");
    assert.equal(button.click().prevented, true);
    await drain();
    assert.equal(h.downloads.length, 1);
    assert.equal(h.downloads[0].digest, digest);
    assert.equal(h.downloads[0].size, 100);
    assert.equal(button.textContent, "Descargando…");
    button.click();
    await drain();
    assert.equal(h.downloads.length, 1);
    h.setState({ state: "downloading", code: 158, total: 100, received: 48 });
    await h.tick();
    assert.match(status.textContent, /48 %/);
    assert.equal(button.previous.value, 48);
    h.setState({ state: "paused", code: 158, total: 100, received: 48 });
    await h.tick();
    assert.match(status.textContent, /pausa/);
    h.setState({ state: "ready", code: 158, total: 100, received: 100 });
    await h.tick();
    assert.equal(button.textContent, "Instalar ahora");
    assert.equal(h.installs.length, 0);
    button.click();
    await drain();
    assert.match(status.textContent, /Autoriza a KLK/);
    h.setPermission(false);
    button.click();
    await drain();
    assert.equal(h.installs.length, 2);
    assert.match(status.textContent, /Confirma la instalación/);
    assert.equal(button.next.hidden, false);
    button.next.click();
    await drain();
    assert.equal(button.textContent, "Actualizar ahora");
    assert.equal(button.next.hidden, true);
});

test("a persisted ready APK can be installed after app restart without a new release result", async () => {
    const h = await harness({ release: {}, initial: { state: "ready", code: 158, total: 100, received: 100 } });
    assert.equal(h.elements.klkUpdateDownload.textContent, "Instalar ahora");
    h.elements.klkUpdateDownload.click();
    await drain();
    assert.equal(h.installs.length, 1);
    assert.equal(h.downloads.length, 0);
});

test("an unsupported native bridge preserves the existing official link", async () => {
    const h = await harness({ available: false });
    assert.equal(h.elements.klkUpdateDownload.href, info.assets[0].browser_download_url);
    assert.equal(h.elements.klkUpdateDownload.click().prevented, false);
    assert.equal(h.downloads.length, 0);
});

test("rejects unofficial URLs and prereleases and leaves web updates working", async () => {
    for (const release of [
        { ...info, prerelease: true },
        { ...info, assets: [{ ...info.assets[0], browser_download_url: "https://example.org/klk-manin.apk" }] },
        { ...info, assets: [{ ...info.assets[0], digest: "sha256:invalid" }] }
    ]) {
        const h = await harness({ release });
        assert.equal(h.elements.klkUpdateDownload.hidden, true);
        assert.equal(h.downloads.length, 0);
    }
    const web = await harness({ native: false });
    assert.equal(web.replacements.length, 1);
    assert.match(web.replacements[0], /klkUpdate=158/);
});
