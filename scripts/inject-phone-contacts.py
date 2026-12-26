"""Install the KLK phone contacts plugin in the generated Capacitor project."""
import json
from pathlib import Path
import shutil
import xml.etree.ElementTree as ET

root = Path(__file__).resolve().parents[1]
app = root / "android/app/src/main"
source = Path("com/klk/familia/KlkPhoneContactsPlugin.java")
destination = app / "java" / source
destination.parent.mkdir(parents=True, exist_ok=True)
shutil.copyfile(root / "android-plugin" / source, destination)

registry = app / "assets/capacitor.plugins.json"
plugins = json.loads(registry.read_text())
classpath = "com.klk.familia.KlkPhoneContactsPlugin"
if not any(plugin.get("classpath") == classpath for plugin in plugins):
    plugins.append({"pkg": "klk-phone-contacts", "classpath": classpath})
    registry.write_text(json.dumps(plugins, indent=2) + "\n")

namespace = "http://schemas.android.com/apk/res/android"
ET.register_namespace("android", namespace)
name = f"{{{namespace}}}name"
permission = "android.permission.READ_CONTACTS"
manifest = app / "AndroidManifest.xml"
document = ET.parse(manifest)
if not any(entry.get(name) == permission for entry in document.findall("uses-permission")):
    ET.SubElement(document.getroot(), "uses-permission", {name: permission})
    document.write(manifest, encoding="utf-8", xml_declaration=True)
