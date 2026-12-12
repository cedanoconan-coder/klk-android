#!/usr/bin/env python3
"""Configure generated Capacitor Gradle files without losing repository changes."""
from pathlib import Path
import re

def configure(root, app):
    root_text = root.read_text()
    # repo1 is the official alternate hostname for Maven Central.
    fallback = "\n        maven { url 'https://repo1.maven.org/maven2' }\n"
    if "https://repo1.maven.org/maven2" not in root_text:
        root_text, count = re.subn(r'(repositories\s*\{)', lambda m: m.group(1)+fallback, root_text, count=1)
        if count != 1:
            raise SystemExit("No se encontró repositories en android/build.gradle")
    classpath = "classpath 'com.google.gms:google-services:4.4.2'"
    if classpath not in root_text:
        anchor = "dependencies {"
        if anchor not in root_text:
            raise SystemExit("No se encontró dependencies en android/build.gradle.")
        root_text = root_text.replace(anchor, anchor+"\n        "+classpath, 1)
    # Always persist repository changes, even if Google Services was already present.
    root.write_text(root_text)
    app_text = app.read_text()
    plugin = "apply plugin: 'com.google.gms.google-services'"
    if plugin not in app_text:
        app.write_text(app_text.rstrip()+"\n\n"+plugin+"\n")
    assert "https://repo1.maven.org/maven2" in root.read_text()
    assert classpath in root.read_text()

if __name__ == "__main__":
    configure(Path("android/build.gradle"), Path("android/app/build.gradle"))
