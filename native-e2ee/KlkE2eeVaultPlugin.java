package com.klk.familia;

import android.content.Context;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.JSObject;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.security.KeyStore;
import java.nio.charset.StandardCharsets;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

@CapacitorPlugin(name="KlkE2eeVault")
public class KlkE2eeVaultPlugin extends Plugin {
    private static final String ALIAS="klk.e2ee.wrap.v1";
    private String id(PluginCall call) {
        String uid=call.getString("uid"), device=call.getString("deviceId");
        if(uid==null || device==null || !uid.matches("[A-Za-z0-9_-]{1,120}") || !device.matches("[A-Za-z0-9._=:-]{1,128}"))
            throw new IllegalArgumentException("Invalid identity");
        return uid+"/"+device;
    }
    private SecretKey key(boolean create) throws Exception {
        KeyStore ks=KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        if(ks.containsAlias(ALIAS)) return (SecretKey)ks.getKey(ALIAS,null);
        if(!create) throw new IllegalStateException("Missing wrapping key");
        KeyGenerator gen=KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore");
        gen.init(new KeyGenParameterSpec.Builder(ALIAS,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT)
            .setKeySize(256).setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
        return gen.generateKey();
    }
    @PluginMethod public synchronized void loadSecret(PluginCall call) {
        try {
            String id=id(call);
            String value=getContext().getSharedPreferences("klk_e2ee_vault",Context.MODE_PRIVATE).getString(id,null);
            JSObject result=new JSObject();
            if(value!=null) {
                String[] parts=value.split(":",2);
                Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
                cipher.init(Cipher.DECRYPT_MODE,key(false),new GCMParameterSpec(128,Base64.decode(parts[0],Base64.NO_WRAP)));
                cipher.updateAAD(id.getBytes(StandardCharsets.UTF_8));
                byte[] clear=cipher.doFinal(Base64.decode(parts[1],Base64.NO_WRAP));
                try { result.put("secret",new String(clear,StandardCharsets.UTF_8)); }
                finally { java.util.Arrays.fill(clear,(byte)0); }
            }
            call.resolve(result);
        } catch(Exception e) { call.reject("Cannot unlock existing local vault"); }
    }
    // Only call after successfully opening the matching encrypted crypto store.
    @PluginMethod public synchronized void rememberSecret(PluginCall call) {
        try {
            String id=id(call), secret=call.getString("secret");
            if(secret==null || secret.length()<12) throw new IllegalArgumentException();
            android.content.SharedPreferences prefs=getContext().getSharedPreferences("klk_e2ee_vault",Context.MODE_PRIVATE);
            if(prefs.contains(id)) throw new IllegalStateException("Credential already exists");
            Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE,key(true));
            cipher.updateAAD(id.getBytes(StandardCharsets.UTF_8));
            byte[] clear=secret.getBytes(StandardCharsets.UTF_8);
            try {
                String value=Base64.encodeToString(cipher.getIV(),Base64.NO_WRAP)+":"+Base64.encodeToString(cipher.doFinal(clear),Base64.NO_WRAP);
                if(!prefs.edit().putString(id,value).commit()) throw new IllegalStateException();
            } finally { java.util.Arrays.fill(clear,(byte)0); }
            call.resolve();
        } catch(Exception e) { call.reject("Cannot save local vault credential"); }
    }
}
