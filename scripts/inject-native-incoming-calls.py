"""Install native lock-screen call notification after Capacitor sync."""
from pathlib import Path
import json
import shutil
import xml.etree.ElementTree as ET
root=Path(__file__).resolve().parents[1]
app=root/"android/app/src/main"
# Firebase Messaging is an implementation dependency of the Capacitor plugin,
# not exported to the app's Java compilation classpath. Declare it directly,
# using the same version configured by that plugin.
import re
plugin_gradle=root/"node_modules/@capacitor/push-notifications/android/build.gradle"
source=plugin_gradle.read_text()
match=re.search(r"firebaseMessagingVersion\s*=\s*[^\n]*?['\"]([0-9]+\.[0-9]+\.[0-9]+)['\"]",source)
if not match:
    raise SystemExit("No se encontró la versión Firebase Messaging de Capacitor")
gradle=root/"android/app/build.gradle"
text=gradle.read_text()
dependency="implementation 'com.google.firebase:firebase-messaging:"+match.group(1)+"'"
if dependency not in text:
    text+="\n\ndependencies {\n    "+dependency+"\n}\n"
    gradle.write_text(text)

for name in ("KlkIncomingMessagingService","KlkIncomingCallActivity","KlkNativeCallsPlugin"):
    path=Path("com/klk/familia")/(name+".java")
    shutil.copyfile(root/"android-plugin"/path,app/"java"/path)
registry=app/"assets/capacitor.plugins.json"
plugins=json.loads(registry.read_text())
classpath="com.klk.familia.KlkNativeCallsPlugin"
if not any(p.get("classpath")==classpath for p in plugins):
    plugins.append({"pkg":"klk-native-calls","classpath":classpath})
registry.write_text(json.dumps(plugins,indent=2)+"\n")
ns="http://schemas.android.com/apk/res/android"
tools="http://schemas.android.com/tools"
ET.register_namespace("android",ns)
ET.register_namespace("tools",tools)
a=lambda key:"{"+ns+"}"+key
manifest=app/"AndroidManifest.xml"
xml=ET.parse(manifest)
r=xml.getroot()
for name in ("android.permission.USE_FULL_SCREEN_INTENT","android.permission.VIBRATE"):
    if not any(n.get(a("name"))==name for n in r.findall("uses-permission")):
        ET.SubElement(r,"uses-permission",{a("name"):name})
application=r.find("application")
old="com.capacitorjs.plugins.pushnotifications.MessagingService"
if not any(n.get(a("name"))==old for n in application.findall("service")):
    ET.SubElement(application,"service",{a("name"):old,"{"+tools+"}node":"remove"})
service=ET.SubElement(application,"service",{a("name"):".KlkIncomingMessagingService",a("exported"):"false"})
f=ET.SubElement(service,"intent-filter")
ET.SubElement(f,"action",{a("name"):"com.google.firebase.MESSAGING_EVENT"})
ET.SubElement(application,"activity",{a("name"):".KlkIncomingCallActivity",a("exported"):"false",a("excludeFromRecents"):"true",a("launchMode"):"singleTop",a("theme"):"@android:style/Theme.Material.NoActionBar"})
xml.write(manifest,encoding="utf-8",xml_declaration=True)
print("Native lock-screen call bridge registered.")
