package com.klk.familia;

import android.app.Activity;
import android.view.Window;
import android.view.WindowManager;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.JSObject;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "KlkScreenProtection")
public class ScreenProtectionPlugin extends Plugin {
    private boolean ownsSecureFlag = false;

    @PluginMethod
    public void setProtected(PluginCall call) {
        Boolean enabled = call.getBoolean("enabled");
        Activity activity = getActivity();
        if (enabled == null || activity == null) {
            call.reject("Secure window unavailable");
            return;
        }
        activity.runOnUiThread(() -> {
            try {
                Window window = activity.getWindow();
                if (window == null) {
                    call.reject("Secure window unavailable");
                    return;
                }
                int flag = WindowManager.LayoutParams.FLAG_SECURE;
                if (enabled) {
                    if ((window.getAttributes().flags & flag) == 0) {
                        window.addFlags(flag);
                        ownsSecureFlag = true;
                    }
                } else if (ownsSecureFlag) {
                    window.clearFlags(flag);
                    ownsSecureFlag = false;
                }
                boolean secure = (window.getAttributes().flags & flag) != 0;
                if (enabled && !secure) {
                    call.reject("Secure window unavailable");
                    return;
                }
                JSObject result = new JSObject();
                result.put("protected", secure);
                call.resolve(result);
            } catch (Exception e) {
                call.reject("Secure window unavailable", e);
            }
        });
    }
}
