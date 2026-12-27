"""Install KLK's private, compact chat audio notification after Capacitor sync."""
from pathlib import Path
import json
root=Path(__file__).resolve().parents[1]
app=root/"android/app/src/main"
java=app/"java/com/klk/familia/ChatAudioNotificationPlugin.java"
layout=app/"res/layout/klk_audio_notification.xml"
java.parent.mkdir(parents=True,exist_ok=True)
layout.parent.mkdir(parents=True,exist_ok=True)
layout.write_text(r'''<?xml version="1.0" encoding="utf-8"?>
<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:layout_width="match_parent" android:layout_height="48dp"
    android:gravity="center_vertical" android:orientation="horizontal">
    <ImageView android:id="@+id/klk_audio_toggle" android:layout_width="42dp"
        android:layout_height="44dp" android:padding="9dp"
        android:src="@android:drawable/ic_media_pause" android:tint="?android:attr/textColorPrimary"
        android:contentDescription="Pausar o reproducir audio"/>
    <LinearLayout android:layout_width="0dp" android:layout_height="match_parent"
        android:layout_weight="1" android:orientation="vertical" android:gravity="center_vertical"
        android:paddingEnd="8dp">
        <ProgressBar android:id="@+id/klk_audio_progress" style="?android:attr/progressBarStyleHorizontal"
            android:layout_width="match_parent" android:layout_height="8dp" android:max="1000"
            android:progressTint="#9060C7"/>
        <LinearLayout android:layout_width="match_parent" android:layout_height="wrap_content"
            android:orientation="horizontal" android:gravity="center_vertical">
            <TextView android:id="@+id/klk_audio_title" android:layout_width="0dp" android:layout_weight="1"
                android:layout_height="wrap_content" android:singleLine="true" android:ellipsize="end"
                android:textAppearance="@android:style/TextAppearance.Material.Notification.Line2"
                android:textSize="12sp"/>
            <TextView android:id="@+id/klk_audio_time" android:layout_width="wrap_content"
                android:layout_height="wrap_content" android:textAppearance="@android:style/TextAppearance.Material.Notification.Line2"
                android:textSize="12sp"/>
        </LinearLayout>
    </LinearLayout>
    <ImageView android:id="@+id/klk_audio_avatar" android:layout_width="40dp"
        android:layout_height="40dp" android:scaleType="centerCrop"
        android:src="@mipmap/ic_launcher_round" android:contentDescription="Foto del audio"/>
</LinearLayout>
''',encoding="utf-8")
java.write_text(r'''package com.klk.familia;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.os.Build;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.util.Base64;
import android.widget.RemoteViews;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.Locale;

@CapacitorPlugin(name="KlkChatAudioNotification")
public class ChatAudioNotificationPlugin extends Plugin {
    private static final String CHANNEL="klk_chat_audio_v1";
    private static final int ID=71903;
    private String current="";
    private String action;
    private Bitmap artwork;
    private boolean registered=false;
    private NotificationManager manager;
    private final BroadcastReceiver receiver=new BroadcastReceiver(){
        @Override public void onReceive(Context context,Intent intent){
            if(!action.equals(intent.getAction()) || current.isEmpty() ||
               !current.equals(intent.getStringExtra("session"))) return;
            JSObject data=new JSObject();
            data.put("session",current);
            data.put("action",intent.getStringExtra("command"));
            notifyListeners("audioControl",data);
        }
    };
    @Override public void load(){
        Context context=getContext();
        manager=(NotificationManager)context.getSystemService(Context.NOTIFICATION_SERVICE);
        action=context.getPackageName()+".KLK_CHAT_AUDIO_CONTROL";
        if(Build.VERSION.SDK_INT>=26){
            NotificationChannel channel=new NotificationChannel(CHANNEL,"Reproducción de audio",NotificationManager.IMPORTANCE_LOW);
            channel.setSound(null,null);
            channel.enableVibration(false);
            channel.setLockscreenVisibility(Notification.VISIBILITY_PRIVATE);
            manager.createNotificationChannel(channel);
        }
        IntentFilter filter=new IntentFilter(action);
        if(Build.VERSION.SDK_INT>=33)context.registerReceiver(receiver,filter,Context.RECEIVER_NOT_EXPORTED);
        else context.registerReceiver(receiver,filter);
        registered=true;
    }
    private boolean permitted(){
        return manager!=null && manager.areNotificationsEnabled() &&
          (Build.VERSION.SDK_INT<33||getContext().checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)==PackageManager.PERMISSION_GRANTED) &&
          (Build.VERSION.SDK_INT<26||manager.getNotificationChannel(CHANNEL).getImportance()!=NotificationManager.IMPORTANCE_NONE);
    }
    private PendingIntent control(String command,int code){
        Intent intent=new Intent(action).setPackage(getContext().getPackageName());
        intent.putExtra("session",current).putExtra("command",command);
        return PendingIntent.getBroadcast(getContext(),code,intent,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
    }
    private Notification.Builder builder(){
        return Build.VERSION.SDK_INT>=26?new Notification.Builder(getContext(),CHANNEL):new Notification.Builder(getContext());
    }
    private String time(double seconds){
        long n=(long)Math.max(0,Math.min(86400,seconds));
        return String.format(Locale.ROOT,"%02d:%02d",n/60,n%60);
    }
    @PluginMethod public void show(PluginCall call){
        getActivity().runOnUiThread(()->{
            try {
                if(!permitted()){JSObject result=new JSObject();result.put("shown",false);call.resolve(result);return;}
                String session=call.getString("session","");
                if(session.isEmpty()||session.length()>100){call.reject("Sesión no válida");return;}
                if(!current.equals(session)){current=session;artwork=null;}
                String image=call.getString("artwork","");
                if(!image.isEmpty()&&image.length()<120000){
                    try{byte[] bytes=Base64.decode(image,Base64.DEFAULT);
                        Bitmap bitmap=BitmapFactory.decodeByteArray(bytes,0,bytes.length);
                        if(bitmap!=null&&bitmap.getWidth()<=256&&bitmap.getHeight()<=256)artwork=bitmap;
                    }catch(Exception ignored){}
                }
                boolean playing=Boolean.TRUE.equals(call.getBoolean("playing",false));
                double duration=Math.max(0,call.getDouble("duration",0.0));
                double position=Math.max(0,call.getDouble("position",0.0));
                String label=call.getString("label","Audio");
                if(label.length()>100)label=label.substring(0,100);
                RemoteViews view=new RemoteViews(getContext().getPackageName(),R.layout.klk_audio_notification);
                view.setTextViewText(R.id.klk_audio_title,label);
                view.setTextViewText(R.id.klk_audio_time,time(position)+" / "+time(duration));
                view.setProgressBar(R.id.klk_audio_progress,1000,duration>0?(int)Math.min(1000,position/duration*1000):0,false);
                view.setImageViewResource(R.id.klk_audio_toggle,playing?android.R.drawable.ic_media_pause:android.R.drawable.ic_media_play);
                view.setOnClickPendingIntent(R.id.klk_audio_toggle,control(playing?"pause":"play",71904));
                if(artwork!=null)view.setImageViewBitmap(R.id.klk_audio_avatar,artwork);
                Intent launch=getContext().getPackageManager().getLaunchIntentForPackage(getContext().getPackageName());
                Notification.Builder notice=builder().setSmallIcon(R.mipmap.ic_launcher)
                    .setContentTitle("KLK Familia").setContentText(label)
                    .setOnlyAlertOnce(true).setShowWhen(false).setOngoing(playing)
                    .setVisibility(Notification.VISIBILITY_PRIVATE)
                    .setPublicVersion(builder().setSmallIcon(R.mipmap.ic_launcher).setContentTitle("KLK Familia").setContentText("Audio en reproducción").build())
                    .setCustomContentView(view).setStyle(new Notification.DecoratedCustomViewStyle());
                if(launch!=null)notice.setContentIntent(PendingIntent.getActivity(getContext(),71905,launch,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE));
                notice.setDeleteIntent(control("stop",71906));
                manager.notify(ID,notice.build());
                JSObject result=new JSObject();result.put("shown",true);call.resolve(result);
            }catch(Exception error){call.reject("No se pudo mostrar el audio",error);}
        });
    }
    @PluginMethod public void voicePress(PluginCall call){
        getActivity().runOnUiThread(() -> {
            if (!vibrateVoicePress()) {
                getBridge().getWebView().performHapticFeedback(
                    android.view.HapticFeedbackConstants.VIRTUAL_KEY);
            }
            call.resolve();
        });
    }

    @SuppressWarnings("deprecation")
    private boolean vibrateVoicePress() {
        Context context = getContext();
        if (context.checkSelfPermission(Manifest.permission.VIBRATE) != PackageManager.PERMISSION_GRANTED) {
            return false;
        }
        Vibrator vibrator;
        if (Build.VERSION.SDK_INT >= 31) {
            VibratorManager manager = context.getSystemService(VibratorManager.class);
            vibrator = manager == null ? null : manager.getDefaultVibrator();
        } else {
            vibrator = context.getSystemService(Vibrator.class);
        }
        if (vibrator == null || !vibrator.hasVibrator()) {
            return false;
        }
        if (Build.VERSION.SDK_INT >= 26) {
            vibrator.vibrate(VibrationEffect.createOneShot(30, VibrationEffect.DEFAULT_AMPLITUDE));
        } else {
            vibrator.vibrate(30);
        }
        return true;
    }

    @PluginMethod public void clear(PluginCall call){
        getActivity().runOnUiThread(()->{
            String session=call.getString("session","");
            if(session.isEmpty()||current.equals(session)){if(manager!=null)manager.cancel(ID);current="";artwork=null;}
            call.resolve();
        });
    }
    @Override protected void handleOnDestroy(){
        if(manager!=null)manager.cancel(ID);
        if(registered){try{getContext().unregisterReceiver(receiver);}catch(Exception ignored){}}
        registered=false;current="";artwork=null;
        super.handleOnDestroy();
    }
}
''',encoding="utf-8")
registry=app/"assets/capacitor.plugins.json"
plugins=json.loads(registry.read_text())
classpath="com.klk.familia.ChatAudioNotificationPlugin"
if not any(p.get("classpath")==classpath for p in plugins):
    plugins.append({"pkg":"klk-chat-audio-notification","classpath":classpath})
registry.write_text(json.dumps(plugins,indent=2)+"\n")
print("KlkChatAudioNotification registered.")
