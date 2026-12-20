package com.klk.familia;

import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Intent;
import android.content.pm.ShortcutInfo;
import android.content.pm.ShortcutManager;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.drawable.Icon;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.util.Base64;
import android.util.Log;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.nio.charset.StandardCharsets;
import java.util.UUID;

@CapacitorPlugin(name = "KlkChatBubbles")
public class KlkChatBubblesPlugin extends Plugin {
    static final String ACTION_OPEN_CHAT = "com.klk.familia.OPEN_BUBBLE_CHAT";
    private static final String CHANNEL = "klk_chat_bubbles";

    private static boolean validUid(String uid) {
        return uid != null && uid.matches("[A-Za-z0-9_-]{6,128}");
    }

    private static Icon conversationIcon(Activity activity, String image, int fallbackResource) {
        if (image != null && !image.isEmpty() && image.length() <= 65536) {
            try {
                byte[] bytes = Base64.decode(image, Base64.DEFAULT);
                BitmapFactory.Options options = new BitmapFactory.Options();
                options.inJustDecodeBounds = true;
                BitmapFactory.decodeByteArray(bytes, 0, bytes.length, options);
                if (options.outWidth == 96 && options.outHeight == 96) {
                    Bitmap bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.length);
                    if (bitmap != null) return Icon.createWithAdaptiveBitmap(bitmap);
                }
            } catch (IllegalArgumentException ignored) {
                // Invalid image data must not prevent the conversation from opening.
            }
        }
        return Icon.createWithResource(activity, fallbackResource);
    }

    @PluginMethod public void getChat(PluginCall call) {
        Activity activity = getActivity();
        JSObject result = new JSObject();
        if (activity instanceof KlkChatBubbleActivity) {
            Intent intent = activity.getIntent();
            String owner = intent.getStringExtra("owner");
            String peer = intent.getStringExtra("peer");
            if (ACTION_OPEN_CHAT.equals(intent.getAction()) && validUid(owner) && validUid(peer) && !owner.equals(peer)) {
                result.put("owner", owner);
                result.put("peer", peer);
            }
        }
        call.resolve(result);
    }

    @PluginMethod public void openSettings(PluginCall call) {
        Activity activity = getActivity();
        if (activity == null || Build.VERSION.SDK_INT < 30) {
            call.reject("Las burbujas requieren Android 11 o posterior.");
            return;
        }
        activity.runOnUiThread(() -> {
            NotificationManager manager = activity.getSystemService(NotificationManager.class);
            NotificationChannel channel = manager.getNotificationChannel(CHANNEL);
            Intent settings;
            if (!manager.areNotificationsEnabled()) {
                settings = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
            } else if (channel != null && channel.getImportance() == NotificationManager.IMPORTANCE_NONE) {
                settings = new Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS)
                        .putExtra(Settings.EXTRA_CHANNEL_ID, CHANNEL);
            } else {
                settings = new Intent(Settings.ACTION_APP_NOTIFICATION_BUBBLE_SETTINGS);
            }
            settings.putExtra(Settings.EXTRA_APP_PACKAGE, activity.getPackageName());
            try {
                activity.startActivity(settings);
                call.resolve();
            } catch (Exception error) {
                call.reject("Abre Ajustes de Android → Notificaciones → KLK Familia.");
            }
        });
    }

    @PluginMethod public void open(PluginCall call) {
        Activity activity = getActivity();
        String owner = call.getString("owner");
        String peer = call.getString("peer");
        if (activity == null || Build.VERSION.SDK_INT < 30) {
            call.reject("Las burbujas requieren Android 11 o posterior.");
            return;
        }
        if (!validUid(owner) || !validUid(peer) || owner.equals(peer)) {
            call.reject("Selecciona un chat individual para abrirlo en burbuja.");
            return;
        }

        activity.runOnUiThread(() -> {
            try {
                NotificationManager manager = activity.getSystemService(NotificationManager.class);
                JSObject result = new JSObject();
                if (!manager.areNotificationsEnabled()) {
                    result.put("needsSettings", true);
                    call.resolve(result);
                    return;
                }

                NotificationChannel channel = new NotificationChannel(CHANNEL, "Burbujas de chat", NotificationManager.IMPORTANCE_HIGH);
                channel.setLockscreenVisibility(Notification.VISIBILITY_SECRET);
                channel.setSound(null, null);
                manager.createNotificationChannel(channel);

                String id = "klk-bubble-" + UUID.nameUUIDFromBytes((owner + "/" + peer).getBytes(StandardCharsets.UTF_8));
                Intent chat = new Intent(activity, KlkChatBubbleActivity.class)
                        .setAction(ACTION_OPEN_CHAT)
                        .setData(Uri.parse("klk-familia://bubble/" + id))
                        .putExtra("owner", owner)
                        .putExtra("peer", peer)
                        .addFlags(Intent.FLAG_ACTIVITY_NEW_DOCUMENT | Intent.FLAG_ACTIVITY_MULTIPLE_TASK);
                int iconResource = activity.getApplicationInfo().icon;
                Icon icon = conversationIcon(activity, call.getString("image"), iconResource);
                android.app.Person person = new android.app.Person.Builder()
                        .setName("Contacto de KLK").setKey(id).setIcon(icon).build();
                ShortcutInfo shortcut = new ShortcutInfo.Builder(activity, id)
                        .setShortLabel("Chat de KLK").setIcon(icon).setPerson(person)
                        .setLongLived(true).setIntent(chat).build();
                activity.getSystemService(ShortcutManager.class).pushDynamicShortcut(shortcut);

                android.app.Person self = new android.app.Person.Builder().setName("Tú").build();
                android.app.PendingIntent content = android.app.PendingIntent.getActivity(activity, 0, chat,
                        android.app.PendingIntent.FLAG_UPDATE_CURRENT | android.app.PendingIntent.FLAG_IMMUTABLE);
                NotificationChannel savedChannel = manager.getNotificationChannel(CHANNEL);
                boolean channelBlocked = savedChannel.getImportance() == NotificationManager.IMPORTANCE_NONE;
                boolean needsBubbleSettings;
                if (Build.VERSION.SDK_INT >= 31) {
                    int preference = manager.getBubblePreference();
                    needsBubbleSettings = !manager.areBubblesEnabled()
                            || preference == NotificationManager.BUBBLE_PREFERENCE_NONE
                            || (preference == NotificationManager.BUBBLE_PREFERENCE_SELECTED && !savedChannel.canBubble());
                } else {
                    needsBubbleSettings = !manager.areBubblesAllowed() && !savedChannel.canBubble();
                }
                Notification.BubbleMetadata bubble = new Notification.BubbleMetadata.Builder(id)
                        .setAutoExpandBubble(!Boolean.FALSE.equals(call.getBoolean("expand")))
                        .setDesiredHeight(560).build();
                Notification notification = new Notification.Builder(activity, CHANNEL)
                        .setSmallIcon(iconResource).setShortcutId(id).setBubbleMetadata(bubble)
                        .setContentIntent(content).setVisibility(Notification.VISIBILITY_SECRET)
                        .setStyle(new Notification.MessagingStyle(self)
                                .addMessage("Abrir chat de KLK", System.currentTimeMillis(), person))
                        .setOnlyAlertOnce(true).build();
                manager.notify(id, 1, notification);
                result.put("needsSettings", channelBlocked || needsBubbleSettings);
                call.resolve(result);
            } catch (Exception error) {
                Log.w("KlkChatBubbles", "Unable to prepare conversation bubble", error);
                call.reject("Android no pudo preparar la burbuja.");
            }
        });
    }
}
