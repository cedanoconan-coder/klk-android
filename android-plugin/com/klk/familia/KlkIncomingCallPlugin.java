package com.klk.familia;
import android.Manifest;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import com.getcapacitor.JSObject;
import com.getcapacitor.JSArray;
import java.util.HashSet;
import java.util.Set;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.firebase.messaging.FirebaseMessaging;

@CapacitorPlugin(name="KlkIncomingCall")
public class KlkIncomingCallPlugin extends Plugin {
    @Override public void load(){KlkIncomingCallService.channel(getContext());}
    @PluginMethod public void register(PluginCall call){
        String uid=call.getString("uid","");
        if(uid.isEmpty() || uid.length()>128){call.reject("Sesión inválida");return;}
        Context c=getContext();
        synchronized(KlkIncomingCallService.class){
            String previousUid=c.getSharedPreferences("klk_incoming_call",0).getString("uid","");
            if(!uid.equals(previousUid)){
                ScreenProtectionPlugin.clearChatCache(c,previousUid);
                KlkIncomingCallService.clearAvatars(c);
                c.getSharedPreferences("klk_incoming_call",0).edit().remove("mutedRooms").commit();
            }
            c.getSharedPreferences("klk_incoming_call",0).edit().putString("uid",uid).commit();
            ScreenProtectionPlugin.prepareChatCache(c,uid);
        }
        KlkIncomingCallService.channel(c);
        FirebaseMessaging.getInstance().getToken().addOnSuccessListener(token->{
            if(!uid.equals(c.getSharedPreferences("klk_incoming_call",0).getString("uid",""))){call.reject("Sesión modificada");return;}
            JSObject data=new JSObject();data.put("token",token);data.put("nativeMessageAlerts",true);data.put("nativeGroupAlerts",true);call.resolve(data);
        }).addOnFailureListener(e->call.reject("Firebase no entregó el token",e));
    }
    @PluginMethod public void storageAvatarCache(PluginCall call){
        String uid=call.getString("uid","");
        Context c=getContext();
        synchronized(KlkIncomingCallService.class){
            if(uid.isEmpty()||!uid.equals(c.getSharedPreferences("klk_incoming_call",0).getString("uid",""))){call.reject("Sesión modificada");return;}
            long[] stats=KlkIncomingCallService.avatarCacheInfo(c,Boolean.TRUE.equals(call.getBoolean("clear",false)));
            JSObject result=new JSObject();
            result.put("count",stats[0]);result.put("sizeBytes",stats[1]);result.put("removed",stats[2]);result.put("removedBytes",stats[3]);
            call.resolve(result);
        }
    }
    @PluginMethod public void getPendingGroup(PluginCall call){
        String uid=call.getString("uid","");
        JSObject data=new JSObject();
        synchronized(KlkIncomingCallService.class){
            if(uid.isEmpty()||!uid.equals(getContext().getSharedPreferences("klk_incoming_call",0).getString("uid",""))){call.resolve(data);return;}
            Intent intent=getActivity()!=null?getActivity().getIntent():null;
            android.net.Uri uri=intent!=null?intent.getData():null;
            if(uri!=null&&"klk-group".equals(uri.getScheme())&&"open".equals(uri.getHost())){
                java.util.List<String> parts=uri.getPathSegments();
                intent.setData(null);
                if(parts.size()==2&&uid.equals(parts.get(0))&&parts.get(1).matches("[A-Za-z0-9_-]{1,128}"))data.put("groupId",parts.get(1));
            }
        }
        call.resolve(data);
    }
    @PluginMethod public void setMutedRooms(PluginCall call){
        String uid=call.getString("uid","");
        JSArray rooms=call.getArray("rooms");
        if(uid.isEmpty()||rooms==null){call.reject("Preferencias inválidas");return;}
        Set<String> muted=new HashSet<>();
        for(int i=0;i<rooms.length();i++){
            String room=rooms.optString(i,"");
            if(!room.matches("[A-Za-z0-9_-]{10,140}")){call.reject("Chat inválido");return;}
            muted.add(room);
        }
        Context c=getContext();
        synchronized(KlkIncomingCallService.class){
            if(!uid.equals(c.getSharedPreferences("klk_incoming_call",0).getString("uid",""))){call.reject("Sesión modificada");return;}
            if(!c.getSharedPreferences("klk_incoming_call",0).edit().putStringSet("mutedRooms",muted).commit()){call.reject("No se pudo guardar el silencio");return;}
        }
        call.resolve();
    }
    @PluginMethod public void clear(PluginCall call){
        Context c=getContext();
        synchronized(KlkIncomingCallService.class){
            ScreenProtectionPlugin.clearChatCache(c,c.getSharedPreferences("klk_incoming_call",0).getString("uid",""));
            c.getSharedPreferences("klk_incoming_call",0).edit().remove("uid").remove("mutedRooms").commit();
            KlkIncomingCallService.clearAvatars(c);
        }
        KlkIncomingCallService.cancelAll(c);call.resolve();
    }
    @PluginMethod public void cacheAvatar(PluginCall call){
        if(KlkIncomingCallService.cacheAvatar(getContext(),call.getString("owner",""),call.getString("path",""),call.getString("image","")))call.resolve();
        else call.reject("Miniatura no disponible");
    }
    @PluginMethod public void forgetAvatar(PluginCall call){
        if(KlkIncomingCallService.forgetAvatar(getContext(),call.getString("owner",""),call.getString("path","")))call.resolve();
        else call.reject("No se pudo eliminar la miniatura");
    }
    @PluginMethod public void dismiss(PluginCall call){
        String id=call.getString("callId","");
        if(!id.isEmpty())KlkIncomingCallService.cancel(getContext(),id);call.resolve();
    }
    @PluginMethod public void diagnose(PluginCall call){
        Context c=getContext();KlkIncomingCallService.channel(c);
        NotificationManager n=c.getSystemService(NotificationManager.class);
        PowerManager p=c.getSystemService(PowerManager.class);
        JSObject d=new JSObject();
        d.put("notifications",n!=null && n.areNotificationsEnabled() && (Build.VERSION.SDK_INT<33||c.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)==PackageManager.PERMISSION_GRANTED));
        if(Build.VERSION.SDK_INT>=26 && n!=null){
            android.app.NotificationChannel ch=n.getNotificationChannel(KlkIncomingCallService.CHANNEL);
            d.put("channel",ch!=null&&ch.getImportance()>=NotificationManager.IMPORTANCE_HIGH);
            d.put("sound",ch!=null&&ch.getSound()!=null);
        }else{d.put("channel",true);d.put("sound",true);}
        d.put("batteryUnrestricted",p!=null&&p.isIgnoringBatteryOptimizations(c.getPackageName()));
        d.put("normalInterruption",n!=null&&n.getCurrentInterruptionFilter()==NotificationManager.INTERRUPTION_FILTER_ALL);
        d.put("accountBound",!c.getSharedPreferences("klk_incoming_call",0).getString("uid","").isEmpty());
        call.resolve(d);
    }
    @PluginMethod public void openSettings(PluginCall call){
        try{
            Intent i=new Intent(Build.VERSION.SDK_INT>=26?Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS:Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
            if(Build.VERSION.SDK_INT>=26)i.putExtra(Settings.EXTRA_APP_PACKAGE,getContext().getPackageName()).putExtra(Settings.EXTRA_CHANNEL_ID,KlkIncomingCallService.CHANNEL);
            else i.setData(android.net.Uri.parse("package:"+getContext().getPackageName()));
            getActivity().startActivity(i);call.resolve();
        }catch(Exception e){call.reject("Abre los ajustes de KLK en Android",e);}
    }
}
