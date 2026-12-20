#!/usr/bin/env python3
"""Register Android links for shared KLK contacts."""
from pathlib import Path
import xml.etree.ElementTree as ET

path = Path("android/app/src/main/AndroidManifest.xml")
ns = "http://schemas.android.com/apk/res/android"
ET.register_namespace("android", ns)
android = lambda key: f"{{{ns}}}{key}"
tree = ET.parse(path)
activity = next(node for node in tree.findall("./application/activity")
                if node.get(android("name")) == ".MainActivity")
host = "cedanoconan-coder.github.io"
route = "/klk-android/contacto.html"
if not any(data.get(android("host")) == host and data.get(android("path")) == route
           for data in activity.findall("./intent-filter/data")):
    intent = ET.SubElement(activity, "intent-filter", {android("autoVerify"): "true"})
    ET.SubElement(intent, "action", {android("name"): "android.intent.action.VIEW"})
    for category in ("DEFAULT", "BROWSABLE"):
        ET.SubElement(intent, "category", {android("name"): f"android.intent.category.{category}"})
    ET.SubElement(intent, "data", {android("scheme"): "https", android("host"): host,
                                   android("path"): route})
    tree.write(path, encoding="utf-8", xml_declaration=True)
