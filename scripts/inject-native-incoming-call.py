"""Install the Android FCM call receiver, keeping Capacitor's existing non-call path."""
from pathlib import Path
import json
import shutil
import xml.etree.ElementTree as ET

root=Path(__file__).resolve().parents[1]
app=root/"android/app/src/main"
for name in ("KlkIncomingCallPlugin.java","KlkIncomingCallService.java"):
    dest=app/"java/com/klk/familia"/name
    dest.parent.mkdir(parents=True,exist_ok=True)
    shutil.copyfile(root/"android-plugin/com/klk/familia"/name,dest)
registry=app/"assets/capacitor.plugins.json"
plugins=json.loads(registry.read_text())
classpath="com.klk.familia.KlkIncomingCallPlugin"
if not any(p.get("classpath")==classpath for p in plugins):
    plugins.append({"pkg":"klk-native-incoming-call","classpath":classpath})
registry.write_text(json.dumps(plugins,indent=2)+"\n")
android="http://schemas.android.com/apk/res/android"
tools="http://schemas.android.com/tools"
ET.register_namespace("android",android)
ET.register_namespace("tools",tools)
manifest=app/"AndroidManifest.xml"
tree=ET.parse(manifest)
top=tree.getroot()
an=lambda name:"{"+android+"}"+name
for permission in ("android.permission.VIBRATE","android.permission.POST_NOTIFICATIONS"):
    if not any(e.get(an("name"))==permission for e in top.findall("uses-permission")):
        top.insert(0,ET.Element("uses-permission",{an("name"):permission}))
application=top.find("application")
for name in ("com.capacitorjs.plugins.pushnotifications.MessagingService","com.klk.familia.KlkIncomingCallService"):
    for node in list(application.findall("service")):
        if node.get(an("name"))==name:application.remove(node)
ET.SubElement(application,"service",{an("name"):"com.capacitorjs.plugins.pushnotifications.MessagingService","{"+tools+"}node":"remove"})
service=ET.SubElement(application,"service",{an("name"):"com.klk.familia.KlkIncomingCallService",an("exported"):"false"})
ET.SubElement(ET.SubElement(service,"intent-filter"),"action",{an("name"):"com.google.firebase.MESSAGING_EVENT"})
tree.write(manifest,encoding="utf-8",xml_declaration=True)
# Match the Firebase Messaging dependency already selected by Capacitor.
import re
plugin=(root/"node_modules/@capacitor/push-notifications/android/build.gradle").read_text()
match=re.search(r"firebaseMessagingVersion[^\n]*?:\s*['\"]([0-9][^'\"]*)['\"]",plugin)
if not match:raise SystemExit("Cannot determine Firebase Messaging version")
gradle=root/"android/app/build.gradle"
s=gradle.read_text()
if "// KLK_OFFICIAL_UPDATE_MESSAGING" not in s and "// KLK_INCOMING_CALL_MESSAGING" not in s:
    gradle.write_text(s+'\n// KLK_INCOMING_CALL_MESSAGING\ndependencies { implementation "com.google.firebase:firebase-messaging:'+match.group(1)+'" }\n')
print("KLK native call receiver installed")
