package com.klk.familia;
import android.app.NotificationManager;
import android.content.*;
import android.os.Build;
import android.provider.Settings;
import android.net.Uri;
import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.firebase.messaging.FirebaseMessaging;

@CapacitorPlugin(name="KlkNativeCalls")
public class KlkNativeCallsPlugin extends Plugin {
    @PluginMethod public void register(PluginCall call){
        String uid=call.getString("uid","");
        if(uid.isEmpty()||uid.length()>128){call.reject("Invalid uid");return;}
        android.content.SharedPreferences p=KlkIncomingMessagingService.prefs(getContext());
        if(!uid.equals(p.getString("uid",""))){
            KlkIncomingMessagingService.clear(getContext(),p.getString("ringId",""));
            p.edit().clear().putString("uid",uid).apply();
        }
        FirebaseMessaging.getInstance().getToken().addOnCompleteListener(task->{
            if(!task.isSuccessful()){call.reject("FCM token unavailable");return;}
            if(!uid.equals(p.getString("uid",""))){call.reject("Session changed");return;}
            JSObject out=new JSObject();out.put("token",task.getResult());call.resolve(out);
        });
    }
    @PluginMethod public void consume(PluginCall call){
        android.content.SharedPreferences p=KlkIncomingMessagingService.prefs(getContext());
        String uid=call.getString("uid","");JSObject out=new JSObject();
        if(!uid.isEmpty()&&uid.equals(p.getString("pendingUid",""))&&uid.equals(p.getString("uid",""))
            && p.getLong("pendingDeadline",0)>System.currentTimeMillis()){
            out.put("callId",p.getString("pendingId",""));out.put("action",p.getString("pendingAction",""));
        }
        p.edit().remove("pendingUid").remove("pendingId").remove("pendingAction").remove("pendingDeadline").apply();call.resolve(out);
    }
    @PluginMethod public void clear(PluginCall call){KlkIncomingMessagingService.clear(getContext(),call.getString("callId",""));call.resolve();}
    @PluginMethod public void logout(PluginCall call){
        android.content.SharedPreferences p=KlkIncomingMessagingService.prefs(getContext());
        KlkIncomingMessagingService.clear(getContext(),p.getString("ringId",""));p.edit().clear().apply();call.resolve();
    }
    @PluginMethod public void permissionOverview(PluginCall call){
        Context c=getContext();
        NotificationManager nm=c.getSystemService(NotificationManager.class);
        android.os.PowerManager pm=c.getSystemService(android.os.PowerManager.class);
        JSObject out=new JSObject();
        out.put("notifications",nm.areNotificationsEnabled());
        out.put("fullScreen",Build.VERSION.SDK_INT<34||nm.canUseFullScreenIntent());
        out.put("camera",c.checkSelfPermission(android.Manifest.permission.CAMERA)==android.content.pm.PackageManager.PERMISSION_GRANTED);
        out.put("microphone",c.checkSelfPermission(android.Manifest.permission.RECORD_AUDIO)==android.content.pm.PackageManager.PERMISSION_GRANTED);
        out.put("location",c.checkSelfPermission(android.Manifest.permission.ACCESS_FINE_LOCATION)==android.content.pm.PackageManager.PERMISSION_GRANTED||c.checkSelfPermission(android.Manifest.permission.ACCESS_COARSE_LOCATION)==android.content.pm.PackageManager.PERMISSION_GRANTED);
        out.put("batteryUnrestricted",pm.isIgnoringBatteryOptimizations(c.getPackageName()));
        call.resolve(out);
    }
    @PluginMethod public void openAppPermissionSettings(PluginCall call){
        try{
            getActivity().startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,Uri.parse("package:"+getContext().getPackageName())));
            call.resolve();
        }catch(Exception e){call.reject("No se pudieron abrir los ajustes de Android",e);}
    }
    @PluginMethod public void fullScreenStatus(PluginCall call){
        NotificationManager nm=getContext().getSystemService(NotificationManager.class);
        JSObject out=new JSObject();out.put("allowed",Build.VERSION.SDK_INT<34||nm.canUseFullScreenIntent());call.resolve(out);
    }
    @PluginMethod public void openFullScreenSettings(PluginCall call){
        if(Build.VERSION.SDK_INT>=34) getActivity().startActivity(new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT,Uri.parse("package:"+getContext().getPackageName())));
        call.resolve();
    }
}
