from pathlib import Path
import re
import shutil

root = Path(__file__).resolve().parents[1]
android = root / "android"
plugin_src = root / "android-plugin" / "com" / "klk" / "familia" / "CallCaptionsPlugin.java"
plugin_dst = android / "app" / "src" / "main" / "java" / "com" / "klk" / "familia" / "CallCaptionsPlugin.java"
app_gradle = android / "app" / "build.gradle"
settings_gradle = android / "settings.gradle"
root_gradle = android / "build.gradle"

for required in (plugin_src, app_gradle, settings_gradle, root_gradle):
    if not required.exists():
        raise SystemExit(f"No se encontró el archivo Android requerido: {required}")

plugin_dst.parent.mkdir(parents=True, exist_ok=True)
shutil.copyfile(plugin_src, plugin_dst)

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
        root = root_gradle.read_text()
        all_projects_repositories = re.search(r"allprojects\s*\{\s*repositories\s*\{", root)
        if all_projects_repositories:
            position = all_projects_repositories.end()
            root = root[:position] + "\n        maven { url 'https://jitpack.io' }" + root[position:]
        else:
            root = root.rstrip() + "\n\nallprojects {\n    repositories {\n        maven { url 'https://jitpack.io' }\n    }\n}\n"
        root_gradle.write_text(root)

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

dependencies = """
    implementation 'com.github.k2-fsa.sherpa-onnx:sherpa-onnx:v1.13.5'
    implementation 'com.google.mlkit:translate:17.0.3'
    implementation 'com.google.mlkit:language-id:17.0.6'
    implementation 'org.apache.commons:commons-compress:1.27.1'
"""
if "com.github.k2-fsa:sherpa-onnx" not in app:
    app, count = re.subn(r"dependencies\s*\{", lambda match: match.group(0) + dependencies, app, count=1)
    if count != 1:
        raise SystemExit("No se pudo añadir las librerías de subtítulos locales.")
    app_gradle.write_text(app)

# Capacitor 7 generates native JavaScript plugin headers from this registry.
# Run this script after cap sync as well, since sync rewrites the registry.
plugin_registry = android / "app" / "src" / "main" / "assets" / "capacitor.plugins.json"
plugin_class = "com.klk.familia.CallCaptionsPlugin"
plugin_entry = {"pkg": "klk-offline-call-captions", "classpath": plugin_class}
if plugin_registry.exists():
    import json
    plugins = json.loads(plugin_registry.read_text())
    if not any(item.get("classpath") == plugin_class for item in plugins):
        plugins.append(plugin_entry)
        plugin_registry.write_text(json.dumps(plugins, indent=2) + "\n")
    print("Plugin KlkOfflineCaptions registrado en capacitor.plugins.json.")
else:
    print("Registro del plugin pendiente de cap sync.")

print("Subtítulos locales KLK listos para compilar en Android.")
