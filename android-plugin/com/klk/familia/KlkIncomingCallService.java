package com.klk.familia;

import android.Manifest;
import android.app.ActivityManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.service.notification.StatusBarNotification;
import androidx.annotation.NonNull;
import com.capacitorjs.plugins.pushnotifications.MessagingService;
import com.google.firebase.messaging.RemoteMessage;
import java.util.Map;

public class KlkIncomingCallService extends MessagingService {
    static final String CHANNEL="klk_incoming_calls_v1";
    private static final String PREFIX="klk-call:";
    private static final int ID=72001;
    static void channel(Context c){
        if(Build.VERSION.SDK_INT<26)return;
        NotificationManager n=c.getSystemService(NotificationManager.class);
        if(n==null)return;
        NotificationChannel ch=new NotificationChannel(CHANNEL,"Llamadas entrantes de KLK",NotificationManager.IMPORTANCE_HIGH);
        ch.setDescription("Avisos de llamadas de voz y video");
        ch.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE),new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
        ch.enableVibration(true);ch.setVibrationPattern(new long[]{0,350,150,350});
        ch.setLockscreenVisibility(Notification.VISIBILITY_PRIVATE);
        n.createNotificationChannel(ch);
    }
    static void cancel(Context c,String id){
        NotificationManager n=c.getSystemService(NotificationManager.class);
        if(n!=null)n.cancel(PREFIX+id,ID);
    }
    static void cancelAll(Context c){
        NotificationManager n=c.getSystemService(NotificationManager.class);
        if(n!=null)for(StatusBarNotification item:n.getActiveNotifications())if(item.getTag()!=null&&item.getTag().startsWith(PREFIX))n.cancel(item.getTag(),item.getId());
    }
    @Override public void onMessageReceived(@NonNull RemoteMessage message){
        Map<String,String> d=message.getData();
        String type=d.get("type");
        if(!"incoming_call".equals(type)&&!"incoming_call_cancel".equals(type)){super.onMessageReceived(message);return;}
        String uid=getSharedPreferences("klk_incoming_call",0).getString("uid","");
        String id=d.get("callId");
        if(uid.isEmpty()||!uid.equals(d.get("recipientUid"))||id==null||!id.matches("[A-Za-z0-9_-]{1,128}"))return;
        if("incoming_call_cancel".equals(type)){
            getSharedPreferences("klk_incoming_call",0).edit().putString("cancelledId",id).apply();
            cancel(this,id);return;
        }
        if(id.equals(getSharedPreferences("klk_incoming_call",0).getString("cancelledId","")))return;
        long expires;
        try{expires=Long.parseLong(d.get("expiresAt"));}catch(Exception e){return;}
        long remaining=expires-System.currentTimeMillis();
        if(remaining<=0||remaining>60000)return;
        NotificationManager n=getSystemService(NotificationManager.class);
        if(n==null||!n.areNotificationsEnabled()||(Build.VERSION.SDK_INT>=33&&checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED))return;
        // If the visible interactive WebView is already ringing, let its existing UI handle the call.
        ActivityManager.RunningAppProcessInfo process=new ActivityManager.RunningAppProcessInfo();
        ActivityManager.getMyMemoryState(process);
        PowerManager power=getSystemService(PowerManager.class);
        if(power!=null&&power.isInteractive()&&process.importance==ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND)return;
        channel(this);
        Intent open=getPackageManager().getLaunchIntentForPackage(getPackageName());
        if(open==null)return;
        open.setData(Uri.parse("klk-call://incoming/"+id));
        open.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pending=PendingIntent.getActivity(this,ID,open,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
        String name=d.get("callerName");if(name==null||name.trim().isEmpty())name="Un contacto";
        if(name.length()>80)name=name.substring(0,80);
        boolean video="video".equals(d.get("mode"));
        Notification.Builder b=Build.VERSION.SDK_INT>=26?new Notification.Builder(this,CHANNEL):new Notification.Builder(this);
        b.setSmallIcon(R.mipmap.ic_launcher).setContentTitle(name)
         .setContentText(video?"Videollamada entrante":"Llamada de voz entrante")
         .setCategory(Notification.CATEGORY_CALL).setPriority(Notification.PRIORITY_MAX)
         .setVisibility(Notification.VISIBILITY_PRIVATE).setContentIntent(pending)
         .setAutoCancel(true).setOnlyAlertOnce(true).setWhen(System.currentTimeMillis())
         .addAction(new Notification.Action.Builder(android.R.drawable.ic_menu_call,"Abrir llamada",pending).build());
        if(Build.VERSION.SDK_INT>=26)b.setTimeoutAfter(remaining);
        else b.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)).setVibrate(new long[]{0,350,150,350});
        Notification notice=b.build();
        // Use the user's configured notification-channel sound, never override Do Not Disturb.
        n.notify(PREFIX+id,ID,notice);
    }
}
