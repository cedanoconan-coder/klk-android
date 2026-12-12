"""Register Android devices for public release announcements, without requesting permissions."""
from pathlib import Path

activity = Path("android/app/src/main/java/com/klk/familia/MainActivity.java")
source = activity.read_text(encoding="utf-8")
anchor = "super.onCreate(state);"
marker = "// KLK_OFFICIAL_UPDATE_TOPIC"
if marker not in source:
    if source.count(anchor) != 1:
        raise SystemExit("Expected exactly one MainActivity onCreate anchor")
    source = source.replace(anchor, anchor + """
        // KLK_OFFICIAL_UPDATE_TOPIC
        if (android.os.Build.VERSION.SDK_INT >= 26) {
            android.app.NotificationManager manager = getSystemService(android.app.NotificationManager.class);
            if (manager != null) {
                android.app.NotificationChannel channel = new android.app.NotificationChannel(
                    "klk_app_updates", "Actualizaciones de KLK",
                    android.app.NotificationManager.IMPORTANCE_DEFAULT);
                channel.setDescription("Avisos de nuevas versiones oficiales");
                manager.createNotificationChannel(channel);
            }
        }
        // Firebase stores the topic subscription; retry at the next application launch.
        try {
            com.google.firebase.messaging.FirebaseMessaging.getInstance()
                .subscribeToTopic("klk_official_android_updates")
                .addOnFailureListener(error -> android.util.Log.w("KLK", "Update topic unavailable", error));
        } catch (RuntimeException error) {
            android.util.Log.w("KLK", "Update registration unavailable", error);
        }
""", 1)
    activity.write_text(source, encoding="utf-8")

# Capacitor's messaging dependency is implementation-scoped; expose the same
# resolved version to MainActivity rather than introducing a second SDK version.
import re
plugin = Path("node_modules/@capacitor/push-notifications/android/build.gradle").read_text(encoding="utf-8")
match = re.search(r"firebaseMessagingVersion[^\n]*?:\s*['\"]([0-9][^'\"]*)['\"]", plugin)
if not match:
    raise SystemExit("Cannot determine Capacitor Firebase Messaging version")
gradle = Path("android/app/build.gradle")
source = gradle.read_text(encoding="utf-8")
marker = "// KLK_OFFICIAL_UPDATE_MESSAGING"
if marker not in source:
    source += '\n' + marker + '\ndependencies { implementation "com.google.firebase:firebase-messaging:' + match.group(1) + '" }\n'
    gradle.write_text(source, encoding="utf-8")
