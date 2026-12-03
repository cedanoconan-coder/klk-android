from pathlib import Path
import re

manifest = Path("android/app/src/main/AndroidManifest.xml")
if not manifest.is_file():
    raise SystemExit("No se encontró AndroidManifest.xml generado por Capacitor.")

source = manifest.read_text(encoding="utf-8")
match = re.search(r"<application\\b[^>]*>", source)
if not match:
    raise SystemExit("No se encontró la etiqueta <application> en AndroidManifest.xml.")

application = match.group(0)

def set_attribute(tag: str, name: str, value: str) -> str:
    pattern = re.compile(rf'\\s{re.escape(name)}="[^"]*"')
    replacement = f' {name}="{value}"'
    if pattern.search(tag):
        return pattern.sub(replacement, tag, count=1)
    return tag[:-1] + replacement + ">"

application = set_attribute(application, "android:allowBackup", "true")
application = set_attribute(application, "android:fullBackupContent", "@xml/backup_rules")
application = set_attribute(application, "android:dataExtractionRules", "@xml/data_extraction_rules")
source = source[:match.start()] + application + source[match.end():]
manifest.write_text(source, encoding="utf-8")

xml_dir = Path("android/app/src/main/res/xml")
xml_dir.mkdir(parents=True, exist_ok=True)

backup_rules = """<?xml version="1.0" encoding="utf-8"?>
<full-backup-content>
    <!-- Respalda preferencias locales de la app y los ajustes guardados por Capacitor. -->
    <include domain="root" path="app_webview/Default/Local Storage/" />
    <include domain="sharedpref" path="." />
</full-backup-content>
"""

data_extraction_rules = """<?xml version="1.0" encoding="utf-8"?>
<data-extraction-rules>
    <cloud-backup>
        <include domain="root" path="app_webview/Default/Local Storage/" />
        <include domain="sharedpref" path="." />
    </cloud-backup>
    <device-transfer>
        <include domain="root" path="app_webview/Default/Local Storage/" />
        <include domain="sharedpref" path="." />
    </device-transfer>
</data-extraction-rules>
"""

(xml_dir / "backup_rules.xml").write_text(backup_rules, encoding="utf-8")
(xml_dir / "data_extraction_rules.xml").write_text(data_extraction_rules, encoding="utf-8")
print("Configurada la copia de seguridad Android de preferencias locales.")
