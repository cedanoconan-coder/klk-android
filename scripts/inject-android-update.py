"""Register the official Android updater with a narrow, private APK provider."""
from pathlib import Path
import json
import shutil
import xml.etree.ElementTree as ET

root = Path(__file__).resolve().parents[1]
app = root / "android/app/src/main"
package = "com/klk/familia"
source = "KlkUpdatePlugin.java"
shutil.copyfile(root / "android-plugin" / package / source, app / "java" / package / source)

manifest = app / "AndroidManifest.xml"
tree = ET.parse(manifest)
ns = "{http://schemas.android.com/apk/res/android}"
ET.register_namespace("android", ns[1:-1])
name = "android.permission.REQUEST_INSTALL_PACKAGES"
if not any(node.get(ns + "name") == name for node in tree.getroot().findall("uses-permission")):
    tree.getroot().insert(0, ET.Element("uses-permission", {ns + "name": name}))
application = tree.find("application")
provider_name = ".KlkUpdatePlugin$UpdateProvider"
if not any(node.get(ns + "name") == provider_name for node in application.findall("provider")):
    provider = ET.SubElement(application, "provider", {
        ns + "name": provider_name,
        ns + "authorities": "${applicationId}.klkupdate",
        ns + "exported": "false",
        ns + "grantUriPermissions": "true",
    })
    ET.SubElement(provider, "meta-data", {
        ns + "name": "android.support.FILE_PROVIDER_PATHS",
        ns + "resource": "@xml/klk_update_paths",
    })
tree.write(manifest, encoding="utf-8", xml_declaration=True)

paths = app / "res/xml/klk_update_paths.xml"
paths.parent.mkdir(parents=True, exist_ok=True)
paths.write_text('<paths><cache-path name="klk_updates" path="klk-updates/" /></paths>\n', encoding="utf-8")

registry = app / "assets/capacitor.plugins.json"
plugins = json.loads(registry.read_text())
class_name = "com.klk.familia.KlkUpdatePlugin"
if not any(plugin.get("classpath") == class_name for plugin in plugins):
    plugins.append({"pkg": "klk-update", "classpath": class_name})
    registry.write_text(json.dumps(plugins, indent=2) + "\n")
