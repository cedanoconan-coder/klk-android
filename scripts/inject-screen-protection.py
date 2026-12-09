"""Install and register the secure-window plugin AFTER cap sync."""
from pathlib import Path
import json
import shutil

root = Path(__file__).resolve().parents[1]
app = root / "android" / "app" / "src" / "main"
relative = Path("com/klk/familia/ScreenProtectionPlugin.java")
source = root / "android-plugin" / relative
destination = app / "java" / relative
registry = app / "assets" / "capacitor.plugins.json"
destination.parent.mkdir(parents=True, exist_ok=True)
shutil.copyfile(source, destination)
plugins = json.loads(registry.read_text())
classpath = "com.klk.familia.ScreenProtectionPlugin"
if not any(plugin.get("classpath") == classpath for plugin in plugins):
    plugins.append({"pkg": "klk-screen-protection", "classpath": classpath})
registry.write_text(json.dumps(plugins, indent=2) + "\n")
print("KlkScreenProtection registered.")
