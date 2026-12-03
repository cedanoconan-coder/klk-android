from pathlib import Path
import re

manifest = Path("android/app/src/main/AndroidManifest.xml")
if not manifest.is_file():
    raise SystemExit("No se encontró AndroidManifest.xml generado por Capacitor.")

source = manifest.read_text(encoding="utf-8")
match = re.search(r"<application\b[^>]*>", source)
if not match:
    raise SystemExit("No se encontró la etiqueta <application> en AndroidManifest.xml.")

application = match.group(0)

def set_attribute(tag: str, name: str, value: str) -> str:
    pattern = re.compile(rf'\s{re.escape(name)}="[^"]*"')
    replacement = f' {name}="{value}"'
    if pattern.search(tag):
        return pattern.sub(replacement, tag, count=1)
    return tag[:-1] + replacement + ">"

application = set_attribute(application, "android:allowBackup", "true")
application = set_attribute(application, "android:fullBackupContent", "@xml/backup_rules")
application = set_attribute(application, "android:dataExtractionRules", "@xml/data_extraction_rules")
source = source[:match.start()] + application + source[match.end():]
manifest.write_text(source, encoding="utf-8")

xml_dir = Path("android/app/src/main/res/xml")
xml_dir.mkdir(parents=True, exist_ok=True)
backup_rules = """<?xml version="1.0" encoding="utf-8"?>
<full-backup-content>
    <include domain="root" path="app_webview/Default/Local Storage/" />
    <include domain="sharedpref" path="." />
</full-backup-content>
"""
data_extraction_rules = """<?xml version="1.0" encoding="utf-8"?>
<data-extraction-rules>
    <cloud-backup>
        <include domain="root" path="app_webview/Default/Local Storage/" />
        <include domain="sharedpref" path="." />
    </cloud-backup>
    <device-transfer>
        <include domain="root" path="app_webview/Default/Local Storage/" />
        <include domain="sharedpref" path="." />
    </device-transfer>
</data-extraction-rules>
"""
(xml_dir / "backup_rules.xml").write_text(backup_rules, encoding="utf-8")
(xml_dir / "data_extraction_rules.xml").write_text(data_extraction_rules, encoding="utf-8")

package_dir = Path("android/app/src/main/java/com/klk/familia")
package_dir.mkdir(parents=True, exist_ok=True)
plugin_path = package_dir / "GoogleDriveBackupPlugin.java"
plugin_path.write_text("""package com.klk.familia;

import android.app.Activity;
import android.content.Intent;
import android.content.IntentSender;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.auth.api.identity.AuthorizationClient;
import com.google.android.gms.auth.api.identity.AuthorizationRequest;
import com.google.android.gms.auth.api.identity.AuthorizationResult;
import com.google.android.gms.auth.api.identity.Identity;
import com.google.android.gms.auth.api.identity.RevokeAccessRequest;
import com.google.android.gms.common.api.Scope;
import java.util.Collections;
import java.util.List;

@CapacitorPlugin(name = "GoogleDriveBackup", requestCodes = {7406})
public class GoogleDriveBackupPlugin extends Plugin {
    private static final int REQUEST_AUTHORIZE = 7406;
    private static final String DRIVE_APPDATA_SCOPE = "https://www.googleapis.com/auth/drive.appdata";

    @PluginMethod
    public void authorize(PluginCall call) {
        Scope scope = new Scope(DRIVE_APPDATA_SCOPE);
        AuthorizationRequest request = AuthorizationRequest.builder()
            .setRequestedScopes(Collections.singletonList(scope))
            .build();
        Identity.getAuthorizationClient(getActivity())
            .authorize(request)
            .addOnSuccessListener(result -> finishAuthorization(call, result))
            .addOnFailureListener(error -> call.reject("No se pudo autorizar el acceso a Google Drive.", error));
    }

    private void finishAuthorization(PluginCall call, AuthorizationResult result) {
        if (result.hasResolution()) {
            saveCall(call);
            try {
                getActivity().startIntentSenderForResult(
                    result.getPendingIntent().getIntentSender(),
                    REQUEST_AUTHORIZE,
                    null, 0, 0, 0
                );
            } catch (IntentSender.SendIntentException error) {
                call.reject("No se pudo abrir el permiso de Google Drive.", error);
            }
            return;
        }
        resolveToken(call, result);
    }

    private void resolveToken(PluginCall call, AuthorizationResult result) {
        String accessToken = result.getAccessToken();
        if (accessToken == null || accessToken.isEmpty()) {
            call.reject("Google no devolvió un token de acceso.");
            return;
        }
        JSObject response = new JSObject();
        response.put("accessToken", accessToken);
        call.resolve(response);
    }

    @Override
    protected void handleOnActivityResult(int requestCode, int resultCode, Intent data) {
        super.handleOnActivityResult(requestCode, resultCode, data);
        if (requestCode != REQUEST_AUTHORIZE) return;
        PluginCall call = getSavedCall();
        if (call == null) return;
        if (resultCode != Activity.RESULT_OK || data == null) {
            call.reject("Se canceló el permiso de Google Drive.");
            return;
        }
        try {
            AuthorizationResult result = Identity.getAuthorizationClient(getActivity())
                .getAuthorizationResultFromIntent(data);
            resolveToken(call, result);
        } catch (Exception error) {
            call.reject("No se pudo completar el permiso de Google Drive.", error);
        }
    }

    @PluginMethod
    public void disconnect(PluginCall call) {
        List<Scope> scopes = Collections.singletonList(new Scope(DRIVE_APPDATA_SCOPE));
        RevokeAccessRequest request = RevokeAccessRequest.builder().setScopes(scopes).build();
        Identity.getAuthorizationClient(getActivity())
            .revokeAccess(request)
            .addOnSuccessListener(ignored -> call.resolve())
            .addOnFailureListener(error -> call.reject("No se pudo desconectar la cuenta Google.", error));
    }
}
""", encoding="utf-8")

activity_path = package_dir / "MainActivity.java"
if not activity_path.exists():
    activity_path.write_text("""package com.klk.familia;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;
import com.klk.familia.GoogleDriveBackupPlugin;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(GoogleDriveBackupPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
""", encoding="utf-8")
else:
    activity = activity_path.read_text(encoding="utf-8")
    if "GoogleDriveBackupPlugin.class" not in activity:
        if "import android.os.Bundle;" not in activity:
            activity = activity.replace("package com.klk.familia;", "package com.klk.familia;\n\nimport android.os.Bundle;", 1)
        if "import com.klk.familia.GoogleDriveBackupPlugin;" not in activity:
            activity = activity.replace("import com.getcapacitor.BridgeActivity;", "import com.getcapacitor.BridgeActivity;\nimport com.klk.familia.GoogleDriveBackupPlugin;", 1)
        if "public class MainActivity extends BridgeActivity {" not in activity:
            raise SystemExit("No se encontró la clase MainActivity esperada.")
        if "public void onCreate(Bundle savedInstanceState)" not in activity:
            activity = activity.replace(
                "public class MainActivity extends BridgeActivity {",
                "public class MainActivity extends BridgeActivity {\n    @Override\n    public void onCreate(Bundle savedInstanceState) {\n        registerPlugin(GoogleDriveBackupPlugin.class);\n        super.onCreate(savedInstanceState);\n    }\n",
                1
            )
        else:
            activity = activity.replace(
                "super.onCreate(savedInstanceState);",
                "registerPlugin(GoogleDriveBackupPlugin.class);\n        super.onCreate(savedInstanceState);",
                1
            )
        activity_path.write_text(activity, encoding="utf-8")

gradle = Path("android/app/build.gradle")
if not gradle.exists():
    raise SystemExit("No se encontró android/app/build.gradle.")
gradle_text = gradle.read_text(encoding="utf-8")
dependency = "implementation 'com.google.android.gms:play-services-auth:21.6.0'"
if dependency not in gradle_text:
    if "dependencies {" not in gradle_text:
        raise SystemExit("No se encontró dependencies en android/app/build.gradle.")
    gradle_text = gradle_text.replace("dependencies {", "dependencies {\n    " + dependency, 1)
    gradle.write_text(gradle_text, encoding="utf-8")
print("Configurada la copia de Android y el acceso autorizado a Google Drive.")
