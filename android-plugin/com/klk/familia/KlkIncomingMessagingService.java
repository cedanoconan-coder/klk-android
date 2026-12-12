package com.klk.familia;

import android.app.*;
import android.content.*;
import android.graphics.Color;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.*;
import android.view.*;
import android.widget.*;
import com.capacitorjs.plugins.pushnotifications.MessagingService;
import com.google.firebase.messaging.RemoteMessage;
import java.util.Map;

public class KlkIncomingMessagingService extends MessagingService {
    static final String CHANNEL = "klk_incoming_calls_v1";
    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("klk_native_call", Context.MODE_PRIVATE);
    }
    static boolean valid(String id) { return id != null && id.matches("[A-Za-z0-9_-]{1,128}"); }
    static NotificationManager manager(Context c) { return c.getSystemService(NotificationManager.class); }
    static void clear(Context c, String id) {
        if (!valid(id)) return;
        manager(c).cancel("klk-call-" + id, 711);
        SharedPreferences p = prefs(c);
        if (id.equals(p.getString("ringId", ""))) p.edit().remove("ringId").remove("deadline").apply();
    }
    static PendingIntent action(Context c, String id, String command) {
        Intent i = new Intent(c, KlkIncomingCallActivity.class)
            .setData(Uri.parse("klk-incoming:" + id + ":" + command))
            .putExtra("callId", id).putExtra("command", command)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(c, 0, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
    @Override public void onMessageReceived(RemoteMessage message) {
        Map<String,String> d = message.getData();
        String type=d.get("type"), id=d.get("callId");
        if (!"incoming_call".equals(type) && !"call_finished".equals(type)) {
            super.onMessageReceived(message); return;
        }
        SharedPreferences p=prefs(this);
        String uid=p.getString("uid", "");
        if (!valid(id) || uid.isEmpty() || !uid.equals(d.get("calleeUid"))) return;
        if ("call_finished".equals(type)) {
            p.edit().putString("finishedId",id).apply(); clear(this,id); return;
        }
        if (id.equals(p.getString("finishedId",""))) return;
        long expires;
        try { expires=Long.parseLong(d.get("expiresAt")); } catch(Exception e) { return; }
        long remaining=Math.min(45000,expires-System.currentTimeMillis());
        if (remaining<=0) return;
        if (id.equals(p.getString("ringId",""))) return;
        KeyguardManager keyguard=getSystemService(KeyguardManager.class);
        PowerManager power=getSystemService(PowerManager.class);
        ActivityManager.RunningAppProcessInfo state=new ActivityManager.RunningAppProcessInfo();
        ActivityManager.getMyMemoryState(state);
        if (power.isInteractive() && !keyguard.isKeyguardLocked() &&
            state.importance==ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND) {
            super.onMessageReceived(message); return;
        }
        NotificationManager nm=manager(this);
        if (!nm.areNotificationsEnabled()) return;
        String prior=p.getString("ringId","");
        if (valid(prior)) clear(this,prior);
        boolean video="video".equals(d.get("mode"));
        String name=d.get("callerName");
        if (name==null || name.isEmpty()) name="Un contacto";
        if (name.length()>80) name=name.substring(0,80);
        p.edit().putString("ringId",id).putLong("deadline",System.currentTimeMillis()+remaining)
            .putString("caller",name).putBoolean("video",video).apply();
        if (Build.VERSION.SDK_INT>=26) {
            NotificationChannel ch=new NotificationChannel(CHANNEL,"Llamadas entrantes",NotificationManager.IMPORTANCE_HIGH);
            ch.enableVibration(true);
            ch.setVibrationPattern(new long[]{0,500,250,500});
            ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            ch.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE),
                new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE).build());
            nm.createNotificationChannel(ch);
        }
        Notification.Builder b=Build.VERSION.SDK_INT>=26?new Notification.Builder(this,CHANNEL):new Notification.Builder(this);
        b.setSmallIcon(R.mipmap.ic_launcher).setContentTitle("KLK Familia")
            .setContentText(name + (video?" · Videollamada entrante":" · Llamada entrante"))
            .setCategory(Notification.CATEGORY_CALL).setPriority(Notification.PRIORITY_MAX)
            .setVisibility(Notification.VISIBILITY_PUBLIC).setOngoing(true).setOnlyAlertOnce(true)
            .setContentIntent(action(this,id,"show")).setFullScreenIntent(action(this,id,"show"),true);
        if (Build.VERSION.SDK_INT>=31) {
            b.setStyle(Notification.CallStyle.forIncomingCall(new Person.Builder().setName(name).setImportant(true).build(),
                action(this,id,"reject"),action(this,id,"answer")));
        } else {
            b.addAction(new Notification.Action.Builder(android.R.drawable.ic_menu_close_clear_cancel,"Rechazar",action(this,id,"reject")).build());
            b.addAction(new Notification.Action.Builder(android.R.drawable.ic_menu_call,"Responder",action(this,id,"answer")).build());
        }
        if (Build.VERSION.SDK_INT>=26) b.setTimeoutAfter(remaining);
        else b.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)).setVibrate(new long[]{0,500,250,500});
        nm.notify("klk-call-"+id,711,b.build());
    }
}
