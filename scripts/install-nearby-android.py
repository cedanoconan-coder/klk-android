from pathlib import Path
import re
import shutil

root = Path(__file__).resolve().parents[1]
android = root / "android"
variables_gradle = android / "variables.gradle"
variables_text = variables_gradle.read_text(encoding="utf-8")
variables_text, min_sdk_updates = re.subn(
    r"(?m)^(\s*minSdkVersion\s*=\s*)\d+",
    r"\g<1>24",
    variables_text,
    count=1,
)
if min_sdk_updates != 1:
    raise SystemExit("No se pudo actualizar minSdkVersion a 24 para Nearby Connections.")
variables_gradle.write_text(variables_text, encoding="utf-8")

main_activity = next((android / "app/src/main/java").rglob("MainActivity.java"), None)
if main_activity is None:
    raise SystemExit("No se encontró MainActivity.java generado por Capacitor.")

source = (root / "android-native/KlkNearbyPlugin.java").read_text(encoding="utf-8")
package = re.search(r"^package\s+([\w.]+);", source, re.M)
if not package:
    raise SystemExit("KlkNearbyPlugin.java no declara un paquete Java.")
plugin_dir = android / "app/src/main/java" / Path(package.group(1).replace(".", "/"))
plugin_dir.mkdir(parents=True, exist_ok=True)
shutil.copy2(root / "android-native/KlkNearbyPlugin.java", plugin_dir / "KlkNearbyPlugin.java")

activity = main_activity.read_text(encoding="utf-8")
if "KlkNearbyPlugin.class" not in activity:
    activity = re.sub(r"(public\s+class\s+MainActivity\s+extends\s+BridgeActivity\s*\{)", r"\1\n    @Override\n    public void onCreate(android.os.Bundle savedInstanceState) {\n        registerPlugin(KlkNearbyPlugin.class);\n        super.onCreate(savedInstanceState);\n    }", activity, count=1)
    if "KlkNearbyPlugin.class" not in activity:
        raise SystemExit("No se pudo registrar KlkNearbyPlugin en MainActivity.java.")
    activity = re.sub(r"(?m)^ {8}\}\n\}$", "    }\n}\n", activity)
    main_activity.write_text(activity, encoding="utf-8")

manifest = android / "app/src/main/AndroidManifest.xml"
text = manifest.read_text(encoding="utf-8")
permissions = [
    '<uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" android:maxSdkVersion="30" />',
    '<uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" android:maxSdkVersion="30" />',
    '<uses-permission android:name="android.permission.BLUETOOTH" android:maxSdkVersion="30" />',
    '<uses-permission android:name="android.permission.BLUETOOTH_ADMIN" android:maxSdkVersion="30" />',
    '<uses-permission android:name="android.permission.ACCESS_WIFI_STATE" />',
    '<uses-permission android:name="android.permission.CHANGE_WIFI_STATE" />',
    '<uses-permission android:name="android.permission.BLUETOOTH_ADVERTISE" />',
    '<uses-permission android:name="android.permission.BLUETOOTH_CONNECT" />',
    '<uses-permission android:name="android.permission.BLUETOOTH_SCAN" android:usesPermissionFlags="neverForLocation" />',
    '<uses-permission android:name="android.permission.NEARBY_WIFI_DEVICES" android:usesPermissionFlags="neverForLocation" />',
]
for permission in permissions:
    name = re.search(r'android:name="([^"]+)"', permission).group(1)
    if name not in text:
        text = text.replace("<application", "    " + permission + "\n    <application", 1)
manifest.write_text(text, encoding="utf-8")

gradle = android / "app/build.gradle"
gradle_text = gradle.read_text(encoding="utf-8")
dependency = "implementation 'com.google.android.gms:play-services-nearby:19.5.1'"
if dependency not in gradle_text:
    match = re.search(r"dependencies\s*\{", gradle_text)
    if not match:
        raise SystemExit("No se encontró el bloque dependencies en android/app/build.gradle.")
    at = match.end()
    gradle_text = gradle_text[:at] + "\n    " + dependency + gradle_text[at:]
gradle.write_text(gradle_text, encoding="utf-8")
print("Nearby Connections quedó registrado en la app Android.")
