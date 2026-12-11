"""Register native Android biometric authentication after Capacitor sync."""
from pathlib import Path
import json
import xml.etree.ElementTree as ET
root=Path(__file__).resolve().parents[1]
app=root/"android/app/src/main"
java=app/"java/com/klk/familia/KlkBiometricPlugin.java"
java.parent.mkdir(parents=True,exist_ok=True)
java.write_text(r'''package com.klk.familia;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.fragment.app.FragmentActivity;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name="KlkBiometric")
public class KlkBiometricPlugin extends Plugin {
    private BiometricPrompt prompt;
    private PluginCall pending;
    private static final int AUTH = BiometricManager.Authenticators.BIOMETRIC_STRONG;
    @PluginMethod public void available(PluginCall call) {
        JSObject result=new JSObject();
        result.put("available",BiometricManager.from(getContext()).canAuthenticate(AUTH)==BiometricManager.BIOMETRIC_SUCCESS);
        call.resolve(result);
    }
    @PluginMethod public void authenticate(PluginCall call) {
        if (!(getActivity() instanceof FragmentActivity)) { call.reject("No hay pantalla activa."); return; }
        FragmentActivity activity=(FragmentActivity)getActivity();
        activity.runOnUiThread(()->{
            if (pending!=null) { call.reject("Ya hay una verificación activa."); return; }
            if (BiometricManager.from(activity).canAuthenticate(AUTH)!=BiometricManager.BIOMETRIC_SUCCESS) {
                call.reject("Configura una huella o biometría compatible en los ajustes de Android.","BIOMETRIC_UNAVAILABLE"); return;
            }
            pending=call;
            try {
                prompt=new BiometricPrompt(activity, ContextCompat.getMainExecutor(activity),new BiometricPrompt.AuthenticationCallback(){
                    @Override public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result){
                        if(pending!=call)return;
                        pending=null;prompt=null;
                        JSObject data=new JSObject();data.put("verified",true);call.resolve(data);
                    }
                    @Override public void onAuthenticationError(int code, CharSequence message){
                        if(pending!=call)return;
                        pending=null;prompt=null;call.reject(message.toString(),"BIOMETRIC_CANCELLED");
                    }
                });
                prompt.authenticate(new BiometricPrompt.PromptInfo.Builder()
                    .setTitle("Seguridad de KLK Familia")
                    .setSubtitle("Verifica tu identidad")
                    .setAllowedAuthenticators(AUTH)
                    .setNegativeButtonText("Cancelar").build());
            } catch(Exception e) {pending=null;prompt=null;call.reject("No se pudo abrir la autenticación de Android.");}
        });
    }
    @Override protected void handleOnDestroy(){
        PluginCall call=pending;pending=null;
        if(prompt!=null){prompt.cancelAuthentication();prompt=null;}
        if(call!=null)call.reject("Se cerró la verificación.");
        super.handleOnDestroy();
    }
}
''',encoding="utf-8")
gradle=root/"android/app/build.gradle"
source=gradle.read_text()
marker="// KLK native biometric"
if marker not in source:
    gradle.write_text(source+"\n"+marker+"\ndependencies { implementation 'androidx.biometric:biometric:1.1.0' }\n")
manifest=app/"AndroidManifest.xml"
android="http://schemas.android.com/apk/res/android"
ET.register_namespace("android",android)
tree=ET.parse(manifest)
for permission in ["android.permission.USE_BIOMETRIC","android.permission.USE_FINGERPRINT"]:
    if not any(e.get("{"+android+"}name")==permission for e in tree.getroot().findall("uses-permission")):
        ET.SubElement(tree.getroot(),"uses-permission",{"{"+android+"}name":permission})
tree.write(manifest,encoding="utf-8",xml_declaration=True)
registry=app/"assets/capacitor.plugins.json"
plugins=json.loads(registry.read_text())
classpath="com.klk.familia.KlkBiometricPlugin"
if not any(p.get("classpath")==classpath for p in plugins):
    plugins.append({"pkg":"klk-native-biometric","classpath":classpath})
registry.write_text(json.dumps(plugins,indent=2)+"\n")
print("KlkBiometric registered.")
