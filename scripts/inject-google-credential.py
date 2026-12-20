"""Register a native Google credential picker without using an embedded OAuth browser."""
from pathlib import Path
import json
import shutil
root=Path(__file__).resolve().parents[1]
app=root/"android/app/src/main"
java=app/"java/com/klk/familia/KlkGoogleCredentialPlugin.java"
java.parent.mkdir(parents=True,exist_ok=True)
java.write_text(r'''package com.klk.familia;
import android.app.Activity;
import android.os.CancellationSignal;
import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.CustomCredential;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.exceptions.GetCredentialException;
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name="KlkGoogleCredential")
public class KlkGoogleCredentialPlugin extends Plugin {
    private CancellationSignal pending;
    @PluginMethod public void selectAccount(PluginCall call) {
        Activity activity=getActivity();
        if(activity==null){call.reject("No hay una pantalla activa.");return;}
        activity.runOnUiThread(()->{
            if(pending!=null){call.reject("Ya existe una selección de Google.");return;}
            int res=activity.getResources().getIdentifier("default_web_client_id","string",activity.getPackageName());
            if(res==0){call.reject("Falta configurar el cliente Google de KLK.","GOOGLE_CONFIG_MISSING");return;}
            try{
                String clientId=activity.getString(res);
                GetSignInWithGoogleOption option=new GetSignInWithGoogleOption.Builder(clientId).build();
                GetCredentialRequest request=new GetCredentialRequest.Builder().addCredentialOption(option).build();
                CancellationSignal signal=new CancellationSignal();
                pending=signal;
                CredentialManager.create(activity).getCredentialAsync(activity,request,signal,activity::runOnUiThread,
                    new CredentialManagerCallback<GetCredentialResponse,GetCredentialException>(){
                        @Override public void onResult(GetCredentialResponse response){
                            if(pending!=signal)return;
                            pending=null;
                            try{
                                if(!(response.getCredential() instanceof CustomCredential))throw new IllegalArgumentException();
                                CustomCredential custom=(CustomCredential)response.getCredential();
                                if(!GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL.equals(custom.getType()))throw new IllegalArgumentException();
                                String token=GoogleIdTokenCredential.createFrom(custom.getData()).getIdToken();
                                JSObject result=new JSObject();
                                result.put("idToken",token);
                                call.resolve(result);
                            }catch(Exception e){call.reject("Google no devolvió una credencial válida.","GOOGLE_INVALID_CREDENTIAL");}
                        }
                        @Override public void onError(GetCredentialException e){
                            if(pending!=signal)return;
                            pending=null;
                            call.reject("No se completó la selección de Google. Comprueba la configuración o vuelve a intentarlo.","GOOGLE_SELECTION_FAILED");
                        }
                    });
            }catch(Exception e){pending=null;call.reject("No se pudo iniciar Google.","GOOGLE_UNAVAILABLE");}
        });
    }
    @Override protected void handleOnDestroy(){
        CancellationSignal old=pending;pending=null;if(old!=null)old.cancel();
        super.handleOnDestroy();
    }
}
''',encoding="utf-8")
gradle=root/"android/app/build.gradle"
source=gradle.read_text()
marker="// KLK Google credential manager"
if marker not in source:
    gradle.write_text(source+"""
// KLK Google credential manager
dependencies {
    implementation 'androidx.credentials:credentials:1.3.0'
    implementation 'androidx.credentials:credentials-play-services-auth:1.3.0'
    implementation 'com.google.android.libraries.identity.googleid:googleid:1.1.1'
    implementation 'com.google.android.gms:play-services-auth:21.4.0'
}
""")
registry=app/"assets/capacitor.plugins.json"
plugins=json.loads(registry.read_text())
classpath="com.klk.familia.KlkGoogleCredentialPlugin"
if not any(p.get("classpath")==classpath for p in plugins):
    plugins.append({"pkg":"klk-google-credential","classpath":classpath})
drive="com/klk/familia/KlkDriveBackupPlugin.java"
shutil.copyfile(root/"android-plugin"/drive,app/"java"/drive)
drive_classpath="com.klk.familia.KlkDriveBackupPlugin"
if not any(p.get("classpath")==drive_classpath for p in plugins):
    plugins.append({"pkg":"klk-drive-backup","classpath":drive_classpath})
registry.write_text(json.dumps(plugins,indent=2)+"\n")
print("KlkGoogleCredential registered.")
