import importlib.util
import tempfile
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location("config", Path(__file__).resolve().parent.parent / "scripts/configure-android-gradle.py")
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

class GradleConfigTest(unittest.TestCase):
    def test_existing_plugin_does_not_skip_repository_write(self):
        with tempfile.TemporaryDirectory() as tmp:
            root, app = Path(tmp)/"build.gradle", Path(tmp)/"app.gradle"
            root.write_text("buildscript { repositories { google(); mavenCentral() } dependencies { classpath 'com.google.gms:google-services:4.4.2' } }")
            app.write_text("apply plugin: 'com.google.gms.google-services'")
            module.configure(root, app)
            first = root.read_text()
            self.assertIn("https://repo1.maven.org/maven2", first)
            module.configure(root, app)
            self.assertEqual(first, root.read_text())
    def test_new_plugin_and_repository_are_both_written(self):
        with tempfile.TemporaryDirectory() as tmp:
            root, app = Path(tmp)/"build.gradle", Path(tmp)/"app.gradle"
            root.write_text("buildscript { repositories { google(); mavenCentral() } dependencies { } }")
            app.write_text("")
            module.configure(root, app)
            self.assertIn("https://repo1.maven.org/maven2", root.read_text())
            self.assertIn("classpath 'com.google.gms:google-services:4.4.2'", root.read_text())
            self.assertIn("apply plugin: 'com.google.gms.google-services'", app.read_text())

if __name__ == "__main__":
    unittest.main()
