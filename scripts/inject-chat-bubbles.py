"""Register the Android chat bubble activity and its Capacitor bridge."""
import json
from pathlib import Path
import shutil
import xml.etree.ElementTree as ET

root = Path(__file__).resolve().parents[1]
app = root / "android/app/src/main"
package = "com/klk/familia"
for source in ("KlkChatBubbleActivity.java", "KlkChatBubblesPlugin.java"):
    shutil.copyfile(root / "android-plugin" / package / source, app / "java" / package / source)

manifest = app / "AndroidManifest.xml"
tree = ET.parse(manifest)
ns = "{http://schemas.android.com/apk/res/android}"
ET.register_namespace("android", ns[1:-1])
application = tree.find("application")
name = ".KlkChatBubbleActivity"
if not any(node.get(ns + "name") == name for node in application.findall("activity")):
    ET.SubElement(application, "activity", {
        ns + "name": name, ns + "exported": "false", ns + "allowEmbedded": "true",
        ns + "resizeableActivity": "true", ns + "documentLaunchMode": "always",
        ns + "windowSoftInputMode": "adjustResize", ns + "theme": "@style/AppTheme.NoActionBarLaunch"
    })
    tree.write(manifest, encoding="utf-8", xml_declaration=True)

registry = app / "assets/capacitor.plugins.json"
plugins = json.loads(registry.read_text())
class_name = "com.klk.familia.KlkChatBubblesPlugin"
if not any(plugin.get("classpath") == class_name for plugin in plugins):
    plugins.append({"pkg": "klk-chat-bubbles", "classpath": class_name})
    registry.write_text(json.dumps(plugins, indent=2) + "\n")
