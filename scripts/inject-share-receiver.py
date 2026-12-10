"""Register Android share target and plugin after cap sync."""
from pathlib import Path
import json
import shutil
import xml.etree.ElementTree as ET

root = Path(__file__).resolve().parents[1]
app = root / "android" / "app" / "src" / "main"
relative = Path("com/klk/familia/ShareReceiverPlugin.java")
dest = app / "java" / relative
dest.parent.mkdir(parents=True, exist_ok=True)
shutil.copyfile(root / "android-plugin" / relative, dest)
registry = app / "assets" / "capacitor.plugins.json"
plugins = json.loads(registry.read_text())
classpath = "com.klk.familia.ShareReceiverPlugin"
if not any(p.get("classpath") == classpath for p in plugins):
    plugins.append({"pkg": "klk-share-receiver", "classpath": classpath})
registry.write_text(json.dumps(plugins, indent=2) + "\n")

ns = "http://schemas.android.com/apk/res/android"
ET.register_namespace("android", ns)
a = lambda name: "{%s}%s" % (ns, name)
manifest = app / "AndroidManifest.xml"
xml = ET.parse(manifest)
activity = next(x for x in xml.getroot().find("application").findall("activity")
                if x.get(a("name")) in (".MainActivity", "com.klk.familia.MainActivity"))
activity.set(a("exported"), "true")
activity.set(a("launchMode"), "singleTask")
for action in ("android.intent.action.SEND", "android.intent.action.SEND_MULTIPLE"):
    if not any(f.find("action") is not None and f.find("action").get(a("name")) == action for f in activity.findall("intent-filter")):
        f = ET.SubElement(activity, "intent-filter")
        ET.SubElement(f, "action", {a("name"): action})
        ET.SubElement(f, "category", {a("name"): "android.intent.category.DEFAULT"})
        ET.SubElement(f, "data", {a("mimeType"): "*/*"})
xml.write(manifest, encoding="utf-8", xml_declaration=True)

main = app / "java" / "com/klk/familia/MainActivity.java"
source = main.read_text()
if "void onNewIntent(" not in source:
    marker = "public class MainActivity extends BridgeActivity {"
    assert marker in source
    source = source.replace(marker, marker + """
    @Override public void onNewIntent(android.content.Intent intent) {
        setIntent(intent);
        super.onNewIntent(intent);
    }
""", 1)
    main.write_text(source)
print("KLK Android share receiver registered.")
