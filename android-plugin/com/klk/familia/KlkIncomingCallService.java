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
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Typeface;
import android.media.AudioAttributes;
import java.io.File;
import java.io.FileOutputStream;
import java.util.Arrays;
import java.util.Comparator;
import android.util.Base64;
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
    static final String MESSAGE_CHANNEL="klk_messages_v1";
    private static final String MESSAGE_PREFIX="klk-message:";
    private static final String GROUP_MESSAGE_PREFIX="klk-group:";
    private static final int ID=72001;
    private static final long AVATAR_TTL=24L*60*60*1000;
    private static File avatarDir(Context c){return new File(c.getNoBackupFilesDir(),"klk-call-avatars");}
    private static boolean validAvatarPath(String path){
        return path!=null&&path.matches("avatars/[A-Za-z0-9_-]{1,128}/[A-Za-z0-9_-]{1,64}\\.[A-Za-z0-9]{1,8}");
    }
    private static File avatarFile(Context c,String path){return new File(avatarDir(c),path.substring(8).replace('/','~'));}
    static synchronized void clearAvatars(Context c){
        File[] files=avatarDir(c).listFiles();if(files!=null)for(File f:files)f.delete();
    }
    static synchronized boolean forgetAvatar(Context c,String owner,String path){
        if(owner.isEmpty()||!owner.equals(c.getSharedPreferences("klk_incoming_call",0).getString("uid",""))||!validAvatarPath(path))return false;
        File file=avatarFile(c,path);
        return !file.exists()||file.delete();
    }
    // Only the disposable, bounded call thumbnail directory is inspected or cleared.
    static synchronized long[] avatarCacheInfo(Context c, boolean clear){
        File dir=avatarDir(c); File[] files=dir.listFiles();
        long count=0, bytes=0, removed=0, removedBytes=0;
        if(files!=null)for(File file:files){
            try{
                if(!file.isFile()||!file.getName().matches("[A-Za-z0-9_-]{1,128}~[A-Za-z0-9_-]{1,64}\\.[A-Za-z0-9]{1,8}"))continue;
                if(!dir.getCanonicalFile().equals(file.getCanonicalFile().getParentFile()))continue;
                long size=file.length();
                count++;bytes+=size;
                if(clear&&file.delete()){removed++;removedBytes+=size;}
            }catch(Exception ignored){}
        }
        return new long[]{count,bytes,removed,removedBytes};
    }
    static synchronized boolean cacheAvatar(Context c,String owner,String path,String image){
        if(owner.isEmpty()||!owner.equals(c.getSharedPreferences("klk_incoming_call",0).getString("uid",""))||!validAvatarPath(path)||image==null||image.length()>32000)return false;
        try{
            byte[] bytes=Base64.decode(image,Base64.DEFAULT);
            if(bytes.length==0||bytes.length>24000)return false;
            BitmapFactory.Options opts=new BitmapFactory.Options();opts.inJustDecodeBounds=true;
            BitmapFactory.decodeByteArray(bytes,0,bytes.length,opts);
            if(opts.outWidth<1||opts.outHeight<1||opts.outWidth>96||opts.outHeight>96)return false;
            File dir=avatarDir(c);if(!dir.exists()&&!dir.mkdirs())return false;
            File file=avatarFile(c,path);
            try(FileOutputStream out=new FileOutputStream(file)){out.write(bytes);}
            File[] files=dir.listFiles();if(files!=null){
                Arrays.sort(files,Comparator.comparingLong(File::lastModified));
                for(int i=0;i<files.length;i++)if(i<files.length-64||System.currentTimeMillis()-files[i].lastModified()>AVATAR_TTL)files[i].delete();
            }
            return true;
        }catch(Exception e){return false;}
    }
    private static synchronized Bitmap avatar(Context c,String owner,String path,String name){
        if(owner.equals(c.getSharedPreferences("klk_incoming_call",0).getString("uid",""))&&validAvatarPath(path)){
            File file=avatarFile(c,path);
            if(file.isFile()&&file.length()<=24000&&System.currentTimeMillis()-file.lastModified()<=AVATAR_TTL){
                Bitmap image=BitmapFactory.decodeFile(file.getAbsolutePath());if(image!=null)return image;
            }
        }
        Bitmap image=Bitmap.createBitmap(96,96,Bitmap.Config.ARGB_8888);
        Canvas canvas=new Canvas(image);Paint p=new Paint(Paint.ANTI_ALIAS_FLAG);
        p.setColor(0xff6d28d9);canvas.drawCircle(48,48,48,p);
        p.setColor(0xffffffff);p.setTextSize(44);p.setTypeface(Typeface.DEFAULT_BOLD);p.setTextAlign(Paint.Align.CENTER);
        String letter=name.trim().isEmpty()?"?":new String(Character.toChars(name.trim().codePointAt(0))).toUpperCase(java.util.Locale.ROOT);
        canvas.drawText(letter,48,48-(p.ascent()+p.descent())/2,p);return image;
    }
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
        NotificationChannel messages=new NotificationChannel(MESSAGE_CHANNEL,"Mensajes de KLK",NotificationManager.IMPORTANCE_HIGH);
        messages.setDescription("Avisos de mensajes nuevos");
        messages.enableVibration(true);
        messages.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION),new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION).build());
        messages.setLockscreenVisibility(Notification.VISIBILITY_PRIVATE);
        n.createNotificationChannel(messages);
    }
    static void cancel(Context c,String id){
        NotificationManager n=c.getSystemService(NotificationManager.class);
        if(n!=null)n.cancel(PREFIX+id,ID);
    }
    static void cancelAll(Context c){
        NotificationManager n=c.getSystemService(NotificationManager.class);
        if(n!=null)for(StatusBarNotification item:n.getActiveNotifications())if(item.getTag()!=null&&(item.getTag().startsWith(PREFIX)||item.getTag().startsWith(MESSAGE_PREFIX)||item.getTag().startsWith(GROUP_MESSAGE_PREFIX)))n.cancel(item.getTag(),item.getId());
    }
    private void showMessage(Map<String,String> d){
        String uid=getSharedPreferences("klk_incoming_call",0).getString("uid","");
        String id=d.get("messageId"),room=d.get("conversationId");
        if(uid.isEmpty()||!uid.equals(d.get("recipientUid"))||id==null||!id.matches("[A-Za-z0-9_-]{1,150}")||room==null||!room.matches("[A-Za-z0-9_-]{10,140}"))return;
        if(getSharedPreferences("klk_incoming_call",0).getStringSet("mutedRooms",java.util.Collections.emptySet()).contains(room))return;
        NotificationManager n=getSystemService(NotificationManager.class);
        if(n==null||!n.areNotificationsEnabled()||(Build.VERSION.SDK_INT>=33&&checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED))return;
        ActivityManager.RunningAppProcessInfo process=new ActivityManager.RunningAppProcessInfo();
        ActivityManager.getMyMemoryState(process);
        PowerManager power=getSystemService(PowerManager.class);
        android.app.KeyguardManager keyguard=getSystemService(android.app.KeyguardManager.class);
        if(power!=null&&power.isInteractive()&&keyguard!=null&&!keyguard.isKeyguardLocked()&&process.importance==ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND)return;
        channel(this);
        Intent open=getPackageManager().getLaunchIntentForPackage(getPackageName());
        if(open==null)return;
        open.setData(Uri.parse("klk-message://open/"+room+"/"+id));
        open.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pending=PendingIntent.getActivity(this,72002,open,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
        String title=d.get("title");if(title==null||title.trim().isEmpty())title="KLK Familia";
        Notification.Builder b=Build.VERSION.SDK_INT>=26?new Notification.Builder(this,MESSAGE_CHANNEL):new Notification.Builder(this);
        Notification.Builder publicNotice=Build.VERSION.SDK_INT>=26?new Notification.Builder(this,MESSAGE_CHANNEL):new Notification.Builder(this);
        publicNotice.setSmallIcon(R.mipmap.ic_launcher).setContentTitle("KLK Familia").setContentText("Mensaje nuevo");
        b.setSmallIcon(R.mipmap.ic_launcher).setContentTitle(title).setContentText("Mensaje nuevo")
         .setCategory(Notification.CATEGORY_MESSAGE).setPriority(Notification.PRIORITY_HIGH)
         .setVisibility(Notification.VISIBILITY_PRIVATE).setPublicVersion(publicNotice.build())
         .setContentIntent(pending).setAutoCancel(true).setOnlyAlertOnce(true);
        if(Build.VERSION.SDK_INT<26)b.setDefaults(Notification.DEFAULT_SOUND|Notification.DEFAULT_VIBRATE);
        n.notify(MESSAGE_PREFIX+room+":"+id,72002,b.build());
    }
    private void showGroupMessage(Map<String,String> d){
        String uid=getSharedPreferences("klk_incoming_call",0).getString("uid","");
        String groupId=d.get("groupId"),id=d.get("messageId");
        if(uid.isEmpty()||!uid.equals(d.get("recipientUid"))||groupId==null||!groupId.matches("[A-Za-z0-9_-]{1,128}")||id==null||!id.matches("[A-Za-z0-9_-]{1,150}"))return;
        long remaining;
        try{remaining=Long.parseLong(d.get("expiresAt"))-System.currentTimeMillis();}catch(Exception e){return;}
        if(remaining<=0||remaining>65000)return;
        NotificationManager n=getSystemService(NotificationManager.class);
        if(n==null||!n.areNotificationsEnabled()||(Build.VERSION.SDK_INT>=33&&checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED))return;
        ActivityManager.RunningAppProcessInfo process=new ActivityManager.RunningAppProcessInfo();
        ActivityManager.getMyMemoryState(process);
        PowerManager power=getSystemService(PowerManager.class);
        android.app.KeyguardManager keyguard=getSystemService(android.app.KeyguardManager.class);
        if(power!=null&&power.isInteractive()&&keyguard!=null&&!keyguard.isKeyguardLocked()&&process.importance==ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND)return;
        channel(this);
        Intent open=getPackageManager().getLaunchIntentForPackage(getPackageName());
        if(open==null)return;
        open.setData(new Uri.Builder().scheme("klk-group").authority("open").appendPath(uid).appendPath(groupId).build());
        open.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pending=PendingIntent.getActivity(this,72003,open,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder b=Build.VERSION.SDK_INT>=26?new Notification.Builder(this,MESSAGE_CHANNEL):new Notification.Builder(this);
        b.setSmallIcon(R.mipmap.ic_launcher).setContentTitle("KLK Familia").setContentText("Mensaje nuevo de grupo")
         .setCategory(Notification.CATEGORY_MESSAGE).setPriority(Notification.PRIORITY_HIGH)
         .setVisibility(Notification.VISIBILITY_PRIVATE).setContentIntent(pending).setAutoCancel(true).setOnlyAlertOnce(true);
        if(Build.VERSION.SDK_INT<26)b.setDefaults(Notification.DEFAULT_SOUND|Notification.DEFAULT_VIBRATE);
        synchronized(KlkIncomingCallService.class){
            if(!uid.equals(getSharedPreferences("klk_incoming_call",0).getString("uid","")))return;
            n.notify(GROUP_MESSAGE_PREFIX+groupId,72003,b.build());
        }
    }
    @Override public void onMessageReceived(@NonNull RemoteMessage message){
        Map<String,String> d=message.getData();
        String type=d.get("type");
        if("chat_message_v1".equals(type)){showMessage(d);return;}
        if("group_message_v1".equals(type)){showGroupMessage(d);return;}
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
        b.setLargeIcon(avatar(this,uid,d.get("callerPhotoPath"),name));
        Notification notice=b.build();
        // Use the user's configured notification-channel sound, never override Do Not Disturb.
        n.notify(PREFIX+id,ID,notice);
    }
}
