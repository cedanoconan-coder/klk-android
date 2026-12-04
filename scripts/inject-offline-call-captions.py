from pathlib import Path
import hashlib
import re
import shutil
import urllib.request

root = Path(__file__).resolve().parents[1]
android = root / "android"
plugin_src = root / "android-plugin" / "com" / "klk" / "familia" / "CallCaptionsPlugin.java"
plugin_dst = android / "app" / "src" / "main" / "java" / "com" / "klk" / "familia" / "CallCaptionsPlugin.java"
main_activity = plugin_dst.parent / "MainActivity.java"
app_gradle = android / "app" / "build.gradle"

for required in (plugin_src, main_activity, app_gradle):
    if not required.exists():
        raise SystemExit(f"No se encontró el archivo Android requerido: {required}")

plugin_dst.parent.mkdir(parents=True, exist_ok=True)
shutil.copyfile(plugin_src, plugin_dst)

aar_dir = android / "app" / "libs"
aar_dir.mkdir(parents=True, exist_ok=True)
aar_path = aar_dir / "sherpa-onnx-2.0.3.aar"
aar_sha256 = "4c766e2e74c9d33d595338c21fe3b305c73ba45d47e96a235675c33142a2ec50"
if not aar_path.exists() or hashlib.sha256(aar_path.read_bytes()).hexdigest() != aar_sha256:
    partial = aar_path.with_suffix(".aar.part")
    request = urllib.request.Request(
        "https://github.com/k2-fsa/sherpa-onnx/releases/download/v2.0.3/sherpa-onnx-2.0.3.aar",
        headers={"User-Agent": "KLK-Familia-OfflineCaptions/1.0"},
    )
    digest = hashlib.sha256()
    with urllib.request.urlopen(request, timeout=180) as response, partial.open("wb") as output:
        while True:
            chunk = response.read(1024 * 1024)
            if not chunk:
                break
            output.write(chunk)
            digest.update(chunk)
    if digest.hexdigest() != aar_sha256:
        partial.unlink(missing_ok=True)
        raise SystemExit("La firma SHA-256 del AAR oficial de Sherpa-ONNX no coincide.")
    partial.replace(aar_path)

app = app_gradle.read_text()
dependencies = """
    implementation files('libs/sherpa-onnx-2.0.3.aar')
    implementation 'com.google.mlkit:translate:17.0.3'
    implementation 'org.apache.commons:commons-compress:1.27.1'
"""
if "com.github.k2-fsa:sherpa-onnx" not in app:
    app, count = re.subn(r"dependencies\s*\{", lambda match: match.group(0) + dependencies, app, count=1)
    if count != 1:
        raise SystemExit("No se pudo añadir las librerías de subtítulos locales.")
    app_gradle.write_text(app)

main = main_activity.read_text()
if "CallCaptionsPlugin.class" not in main:
    main = re.sub(
        r"public class MainActivity extends BridgeActivity\s*\{\s*\}",
        "public class MainActivity extends BridgeActivity {\n"
        "    @Override\n"
        "    public void onCreate(android.os.Bundle savedInstanceState) {\n"
        "        registerPlugin(CallCaptionsPlugin.class);\n"
        "        super.onCreate(savedInstanceState);\n"
        "    }\n"
        "}",
        main,
        count=1,
    )
    if "CallCaptionsPlugin.class" not in main:
        raise SystemExit("No se pudo registrar el plugin KlkOfflineCaptions en MainActivity.")
    main_activity.write_text(main)

print("AAR verificado y subtítulos locales KLK listos para compilar en Android.")
