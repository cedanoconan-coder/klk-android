"""Native NFC presence-only demo. No identifiers, APDUs, transactions or networking."""
from pathlib import Path
import json
import xml.etree.ElementTree as ET

root=Path(__file__).resolve().parents[1]
app=root/"android/app/src/main"
java=app/"java/com/klk/familia/KlkNfcDemoPlugin.java"
java.parent.mkdir(parents=True,exist_ok=True)
java.write_text(r'''package com.klk.familia;

import android.app.Activity;
import android.nfc.NfcAdapter;
import android.nfc.Tag;
import android.os.Handler;
import android.os.Looper;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name="KlkNfcDemo")
public class KlkNfcDemoPlugin extends Plugin {
    private final Handler ui = new Handler(Looper.getMainLooper());
    private NfcAdapter adapter;
    private PluginCall pending;
    private Runnable timeout;
    private long generation = 0;
    private boolean foreground = true;

    @PluginMethod public void scan(PluginCall call) {
        ui.post(() -> {
            Activity a = getActivity();
            if (a == null || !foreground || a.isFinishing()) {
                call.reject("Pantalla no activa", "INACTIVE"); return;
            }
            if (pending != null) { call.reject("Lectura en curso", "BUSY"); return; }
            adapter = NfcAdapter.getDefaultAdapter(a);
            if (adapter == null) { call.reject("Este dispositivo no tiene NFC", "UNSUPPORTED"); return; }
            if (!adapter.isEnabled()) { call.reject("Activa NFC en ajustes del teléfono", "DISABLED"); return; }
            pending = call;
            final long token = ++generation;
            try {
                adapter.enableReaderMode(a, (Tag ignored) -> {
                    // Technology classification only. No ID, payload, APDU, or card data.
                    boolean compatible = false;
                    for (String tech : ignored.getTechList()) {
                        if ("android.nfc.tech.IsoDep".equals(tech)) { compatible = true; break; }
                    }
                    if (compatible) ui.post(() -> {
                        if (pending != null && token == generation) finish("detected", null);
                    });
                }, NfcAdapter.FLAG_READER_NFC_A | NfcAdapter.FLAG_READER_NFC_B |
                   NfcAdapter.FLAG_READER_SKIP_NDEF_CHECK | NfcAdapter.FLAG_READER_NO_PLATFORM_SOUNDS, null);
                timeout = () -> { if (token == generation) finish("timeout", null); };
                ui.postDelayed(timeout, 20000);
            } catch (Exception e) { finish(null, "UNAVAILABLE"); }
        });
    }

    @PluginMethod public void stop(PluginCall call) {
        ui.post(() -> { finish("cancelled", null); call.resolve(); });
    }

    private void finish(String status, String error) {
        PluginCall p = pending;
        pending = null;
        generation++;
        if (timeout != null) { ui.removeCallbacks(timeout); timeout = null; }
        if (p != null && adapter != null && getActivity() != null) {
            try { adapter.disableReaderMode(getActivity()); } catch (Exception ignored) {}
        }
        if (p == null) return;
        if (error != null) { p.reject("No se pudo activar NFC", error); return; }
        JSObject result = new JSObject();
        result.put("status", status);
        p.resolve(result);
    }

    @Override protected void handleOnResume() { super.handleOnResume(); ui.post(() -> foreground = true); }
    @Override protected void handleOnPause() { ui.post(() -> { foreground = false; finish("cancelled", null); }); super.handleOnPause(); }
    @Override protected void handleOnDestroy() { ui.post(() -> { foreground = false; finish("cancelled", null); }); super.handleOnDestroy(); }
}
''',encoding="utf-8")

manifest=app/"AndroidManifest.xml"
ns="http://schemas.android.com/apk/res/android"
ET.register_namespace("android",ns)
tree=ET.parse(manifest)
m=tree.getroot()
def add_once(tag,name,attrs):
    if not any(x.get("{"+ns+"}name")==name for x in m.findall(tag)):
        m.insert(0,ET.Element(tag,{"{"+ns+"}name":name,**attrs}))
add_once("uses-permission","android.permission.NFC",{})
add_once("uses-feature","android.hardware.nfc",{"{"+ns+"}required":"false"})
tree.write(manifest,encoding="utf-8",xml_declaration=True)
registry=app/"assets/capacitor.plugins.json"
plugins=json.loads(registry.read_text())
classpath="com.klk.familia.KlkNfcDemoPlugin"
if not any(p.get("classpath")==classpath for p in plugins):
    plugins.append({"pkg":"klk-nfc-demo","classpath":classpath})
registry.write_text(json.dumps(plugins,indent=2)+"\n")
print("KlkNfcDemo: presence-only reader registered.")
