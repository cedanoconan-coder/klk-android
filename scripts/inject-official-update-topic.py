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
