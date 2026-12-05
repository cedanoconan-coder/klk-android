from pathlib import Path
import hashlib
import json
import re
import shutil
from urllib.request import urlopen

root = Path(__file__).resolve().parents[1]
android = root / "android"
plugin_src = root / "android-plugin" / "com" / "klk" / "familia" / "CallCaptionsPlugin.java"
plugin_dst = android / "app" / "src" / "main" / "java" / "com" / "klk" / "familia" / "CallCaptionsPlugin.java"
app_gradle = android / "app" / "build.gradle"
settings_gradle = android / "settings.gradle"
root_gradle = android / "build.gradle"
plugins_json = android / "app" / "src" / "main" / "assets" / "capacitor.plugins.json"

for required in (plugin_src, app_gradle, settings_gradle, root_gradle, plugins_json):
    if not required.exists():
        raise SystemExit(f"No se encontró el archivo Android requerido: {required}")

source = plugin_src.read_text()
if '@CapacitorPlugin(name = "KlkOfflineCaptions")' not in source:
    raise SystemExit("El nombre del plugin nativo no coincide con KlkOfflineCaptions.")

plugin_dst.parent.mkdir(parents=True, exist_ok=True)
shutil.copyfile(plugin_src, plugin_dst)

def download_verified(destination, url, checksum):
    if destination.exists() and hashlib.sha256(destination.read_bytes()).hexdigest() == checksum:
        return
    destination.parent.mkdir(parents=True, exist_ok=True)
    with urlopen(url, timeout=90) as response:
        data = response.read()
    if hashlib.sha256(data).hexdigest() != checksum:
        raise SystemExit(f"La suma de comprobación no coincide para {destination.name}.")
    destination.write_bytes(data)


assets = plugins_json.parent / "klk-captions"
download_verified(
    assets / "campplus.onnx",
    "https://github.com/k2-fsa/sherpa-onnx/releases/download/speaker-recongition-models/"
    "3dspeaker_speech_campplus_sv_zh-cn_16k-common.onnx",
    "e6af4d4c444f3dab01d991bb9b7d5af98eb979e329f6c8880a19d5553561ed25",
)
separator_source = "https://huggingface.co/iamdgarcia/ConvTasNet_Libri2Mix_sepnoisy_16k-onnx"
download_verified(
    assets / "convtasnet-3fa85c7b.onnx",
    separator_source + "/resolve/da34e6715813c8825f2b238977b35ebdf21e3c7e/convtasnet_sepnoisy_16k.onnx",
    "3fa85c7bb2537ced4bb7acb2ea91255c7d6b222fd3d0fae5088e8a3999a963fd",
)
(assets / "convtasnet-license.txt").write_text(
    "Conv-TasNet Libri2Mix sepnoisy 16 kHz. Original model by Joris Cos; ONNX export by iamdgarcia.\n"
    "Original model: https://huggingface.co/JorisCos/ConvTasNet_Libri2Mix_sepnoisy_16k\n"
    f"ONNX export: {separator_source}\n"
    "CC BY-SA 4.0: https://creativecommons.org/licenses/by-sa/4.0/\n",
    encoding="utf-8",
)

cpp = android / "app" / "src" / "main" / "cpp"
shutil.copytree(root / "android-plugin" / "cpp", cpp, dirs_exist_ok=True)
download_verified(
    cpp / "onnxruntime_c_api.h",
    "https://cdn.jsdelivr.net/gh/microsoft/onnxruntime@v1.22.0/include/onnxruntime/core/session/onnxruntime_c_api.h",
    "d683537d0fdc29e977b5520f7f15d87a0ac212ae6d94fa9be8893a52655621ae",
)

settings = settings_gradle.read_text()
if "https://jitpack.io" not in settings and "https://jitpack.io" not in root_gradle.read_text():
    dependency_repositories = re.search(
        r"dependencyResolutionManagement\s*\{[\s\S]*?repositories\s*\{",
        settings,
    )
    if dependency_repositories:
        position = dependency_repositories.end()
        settings = settings[:position] + "\n        maven { url 'https://jitpack.io' }" + settings[position:]
        settings_gradle.write_text(settings)
    else:
        root_build = root_gradle.read_text()
        all_projects_repositories = re.search(r"allprojects\s*\{\s*repositories\s*\{", root_build)
        if all_projects_repositories:
            position = all_projects_repositories.end()
            root_build = root_build[:position] + "\n        maven { url 'https://jitpack.io' }" + root_build[position:]
        else:
            root_build = root_build.rstrip() + "\n\nallprojects {\n    repositories {\n        maven { url 'https://jitpack.io' }\n    }\n}\n"
        root_gradle.write_text(root_build)

app = app_gradle.read_text()
if "abiFilters 'arm64-v8a'" not in app:
    app, count = re.subn(
        r"defaultConfig\s*\{",
        lambda match: match.group(0) + "\n        // This test APK targets current 64-bit Android phones to avoid bundling every Sherpa ABI.\n        ndk { abiFilters 'arm64-v8a' }",
        app,
        count=1,
    )
    if count != 1:
        raise SystemExit("No se pudo limitar la APK de prueba a ARM64.")
    app_gradle.write_text(app)

if "src/main/cpp/CMakeLists.txt" not in app:
    app, count = re.subn(
        r"(?m)^android\s*\{",
        lambda match: match.group(0) + """
    externalNativeBuild {
        cmake {
            path file('src/main/cpp/CMakeLists.txt')
            version '3.22.1'
        }
    }""",
        app,
        count=1,
    )
    if count != 1:
        raise SystemExit("No se pudo registrar el separador de voces.")
    app_gradle.write_text(app)

dependencies = """
    implementation 'com.github.k2-fsa.sherpa-onnx:sherpa-onnx:v1.13.5'
    implementation 'com.google.mlkit:translate:17.0.3'
    implementation 'com.google.mlkit:language-id:17.0.6'
    implementation 'org.apache.commons:commons-compress:1.27.1'
"""
if "com.github.k2-fsa.sherpa-onnx:sherpa-onnx" not in app:
    app, count = re.subn(r"dependencies\s*\{", lambda match: match.group(0) + dependencies, app, count=1)
    if count != 1:
        raise SystemExit("No se pudo añadir las librerías de subtítulos locales.")
    app_gradle.write_text(app)

plugins = json.loads(plugins_json.read_text())
plugin_class = "com.klk.familia.CallCaptionsPlugin"
if not any(item.get("classpath") == plugin_class for item in plugins):
    plugins.append({"pkg": "klk-offline-captions", "classpath": plugin_class})
plugins_json.write_text(json.dumps(plugins, indent=2) + "\n")

print("Subtítulos locales KLK registrados para cargarse en Android.")
