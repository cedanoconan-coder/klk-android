package com.klk.familia;

import android.accounts.Account;
import android.accounts.AccountManager;
import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import androidx.activity.result.ActivityResult;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.IntentSenderRequest;
import androidx.activity.result.contract.ActivityResultContracts;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.auth.api.identity.AuthorizationRequest;
import com.google.android.gms.auth.api.identity.AuthorizationResult;
import com.google.android.gms.auth.api.identity.Identity;
import com.google.android.gms.common.api.Scope;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Collections;
import java.util.Locale;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

/** Native OAuth + Drive appData transport. Access tokens stay native; only encrypted backup data is transferred to Google. */
@CapacitorPlugin(name="KlkDriveBackup")
public class KlkDriveBackupPlugin extends Plugin {
    private static final String SCOPE="https://www.googleapis.com/auth/drive.appdata";
    private static final String ROOT="https://www.googleapis.com/drive/v3/";
    private static final String FIELDS="id,name,size,createdTime,sha256Checksum,md5Checksum,appProperties,trashed,parents";
    private static final int MAX=30*1024*1024;
    private final AtomicBoolean busy=new AtomicBoolean(false);
    private final ExecutorService worker=Executors.newSingleThreadExecutor();
    private ActivityResultLauncher<IntentSenderRequest> consentLauncher;
    private PluginCall pendingConsent;
    private String pendingEmail;
    private volatile boolean destroyed;

    @Override public void load() {
        consentLauncher=getActivity().getActivityResultRegistry().register("klk-drive-backup-consent",
                new ActivityResultContracts.StartIntentSenderForResult(), result -> {
            PluginCall call=pendingConsent; String email=pendingEmail;
            pendingConsent=null; pendingEmail=null;
            if(call==null)return;
            if(result.getResultCode()!=Activity.RESULT_OK||result.getData()==null){fail(call,"Autorización de Drive cancelada.");return;}
            try { handleAuthorization(call,email,true,Identity.getAuthorizationClient(getActivity()).getAuthorizationResultFromIntent(result.getData()),null); }
            catch(Exception ex){fail(call,"Google Drive no autorizó el respaldo. Vuelve a conectar.");}
        });
    }

    private boolean owner(String uid) {
        return !destroyed && uid!=null && !uid.isEmpty() && uid.length()<=128 &&
            uid.equals(getContext().getSharedPreferences("klk_incoming_call",0).getString("uid",""));
    }
    private SharedPreferences prefs(){return getContext().getSharedPreferences("klk_drive_backup_v1",0);}
    private String key(String uid){return "account:"+uid;}
    private String linked(String uid){return prefs().getString(key(uid),"");}
    private void check(String uid,String email,boolean linking) throws Exception {
        if(!owner(uid)||(!linking&&!linked(uid).equals(email)))throw new Exception("La sesión o cuenta de Drive cambió.");
    }
    private boolean begin(PluginCall call){
        if(!owner(call.getString("uid"))){call.reject("Sesión Android no vinculada. Abre KLK y reintenta.");return false;}
        if(!busy.compareAndSet(false,true)){call.reject("Hay una operación de Drive en curso.");return false;}
        return true;
    }
    private void fail(PluginCall call,String message){busy.set(false);call.reject(message);}
    private void success(PluginCall call,JSObject result){busy.set(false);call.resolve(result);}
    private static JSObject object(String email){JSObject result=new JSObject();result.put("account",email);return result;}

    @PluginMethod public void getLink(PluginCall call){
        String uid=call.getString("uid"); if(!owner(uid)){call.reject("Sesión Android no vinculada.");return;}
        call.resolve(object(linked(uid)));
    }
    @PluginMethod public void disconnect(PluginCall call){
        if(!begin(call))return;
        if(!prefs().edit().remove(key(call.getString("uid"))).commit()){fail(call,"No se pudo desconectar Drive.");return;}
        success(call,object(""));
    }
    @PluginMethod public void connect(PluginCall call){
        if(!begin(call))return;
        getActivity().runOnUiThread(()->{
            try{
                Intent picker=AccountManager.newChooseAccountIntent(null,null,new String[]{"com.google"},null,null,null,null);
                startActivityForResult(call,picker,"accountPicked");
            }catch(Exception ex){fail(call,"No hay un selector de cuentas Google disponible.");}
        });
    }
    @ActivityCallback private void accountPicked(PluginCall call,ActivityResult result){
        if(call==null){busy.set(false);return;}
        Intent data=result.getData();
        if(result.getResultCode()!=Activity.RESULT_OK||data==null){fail(call,"Selección de cuenta cancelada.");return;}
        String email=data.getStringExtra(AccountManager.KEY_ACCOUNT_NAME);
        String type=data.getStringExtra(AccountManager.KEY_ACCOUNT_TYPE);
        if(email==null||email.isEmpty()||email.length()>320||!"com.google".equals(type)){fail(call,"Selecciona una cuenta Google del teléfono.");return;}
        authorize(call,email,true,null);
    }

    interface DriveTask { JSObject run(String uid,String email,String token) throws Exception; }
    private void operation(PluginCall call,DriveTask task){
        if(!begin(call))return;
        String email=linked(call.getString("uid"));
        if(email.isEmpty()){fail(call,"Conecta Google Drive primero.");return;}
        if(!email.equals(call.getString("account"))){fail(call,"La cuenta de Drive cambió. Vuelve a intentar.");return;}
        authorize(call,email,false,task);
    }
    private void authorize(PluginCall call,String email,boolean linking,DriveTask task){
        getActivity().runOnUiThread(()->{
            try {
                check(call.getString("uid"),email,linking);
                AuthorizationRequest request=AuthorizationRequest.builder().setAccount(new Account(email,"com.google"))
                    .setRequestedScopes(Collections.singletonList(new Scope(SCOPE))).setOptOutIncludingGrantedScopes(true).build();
                Identity.getAuthorizationClient(getActivity()).authorize(request)
                    .addOnSuccessListener(result->handleAuthorization(call,email,linking,result,task))
                    .addOnFailureListener(error->fail(call,"Google Drive no está disponible. Comprueba Google Play y vuelve a conectar."));
            }catch(Exception ex){fail(call,"No fue posible iniciar la autorización de Drive.");}
        });
    }
    private void handleAuthorization(PluginCall call,String email,boolean linking,AuthorizationResult result,DriveTask task) {
        try {
            check(call.getString("uid"),email,linking);
            if(result.hasResolution()){
                if(!linking){fail(call,"Drive necesita autorización. Pulsa Conectar Google Drive.");return;}
                pendingConsent=call;pendingEmail=email;
                try{consentLauncher.launch(new IntentSenderRequest.Builder(result.getPendingIntent().getIntentSender()).build());}
                catch(Exception ex){pendingConsent=null;pendingEmail=null;fail(call,"No se pudo abrir el permiso de Google Drive.");}
                return;
            }
            String token=result.getAccessToken();
            if(token==null||token.isEmpty()||result.getGrantedScopes()==null||!result.getGrantedScopes().contains(SCOPE)){
                fail(call,"Google no concedió el permiso privado de respaldos.");return;
            }
            worker.execute(()->{
                String uid=call.getString("uid");
                try {
                    check(uid,email,linking);
                    // Confirm the token actually belongs to the selected Google account before any file transfer.
                    JSONObject about=json(request(ROOT+"about?fields=user(emailAddress)",token,"GET",null,null,64*1024,uid,email,linking));
                    String actual=about.getJSONObject("user").optString("emailAddress");
                    if(!email.equalsIgnoreCase(actual))throw new Exception("La cuenta de Google no coincide con la seleccionada.");
                    check(uid,email,linking);
                    if(linking){
                        if(!prefs().edit().putString(key(uid),email).commit())throw new Exception("No se pudo guardar la cuenta vinculada.");
                        success(call,object(email));
                    } else {
                        JSObject response=task.run(uid,email,token);
                        check(uid,email,false);success(call,response);
                    }
                }catch(Exception ex){fail(call,ex instanceof DriveFailure?ex.getMessage():"No se pudo confirmar la operación privada de Drive. Revisa la conexión, la cuenta o la configuración de KLK.");}
            });
        }catch(Exception ex){fail(call,"La autorización de Drive cambió o no está disponible.");}
    }
    private static class DriveFailure extends Exception { DriveFailure(String message){super(message);} }
    private static String enc(String value)throws Exception{return URLEncoder.encode(value,"UTF-8");}
    private static String digest(byte[] bytes,String algorithm)throws Exception{
        StringBuilder out=new StringBuilder();
        for(byte b:MessageDigest.getInstance(algorithm).digest(bytes))out.append(String.format(Locale.ROOT,"%02x",b&255));
        return out.toString();
    }
    private static String namespace(String uid)throws Exception{return digest(("klk-recovery-v1:"+uid).getBytes(StandardCharsets.UTF_8),"SHA-256");}
    private static JSONObject json(byte[] bytes)throws Exception{return new JSONObject(new String(bytes,StandardCharsets.UTF_8));}
    private byte[] request(String url,String token,String method,String contentType,byte[][] chunks,int cap,String uid,String email,boolean linking)throws Exception{
        check(uid,email,linking);
        if(!url.startsWith("https://www.googleapis.com/"))throw new Exception("Destino no autorizado.");
        HttpURLConnection connection=(HttpURLConnection)new URL(url).openConnection();
        try{
            connection.setInstanceFollowRedirects(false);
            connection.setConnectTimeout(20000);connection.setReadTimeout(45000);
            connection.setRequestMethod(method);connection.setRequestProperty("Authorization","Bearer "+token);
            if(chunks!=null){
                long length=0;for(byte[] chunk:chunks)length+=chunk.length;
                connection.setDoOutput(true);connection.setRequestProperty("Content-Type",contentType);connection.setFixedLengthStreamingMode(length);
                try(OutputStream output=connection.getOutputStream()){
                    for(byte[] chunk:chunks){
                        for(int offset=0;offset<chunk.length;){
                            check(uid,email,linking);
                            int count=Math.min(32768,chunk.length-offset);
                            output.write(chunk,offset,count);offset+=count;
                        }
                    }
                }
            }
            int code=connection.getResponseCode();
            if(code<200||code>=300){
                if(code==401||code==403)throw new DriveFailure("Drive rechazó el permiso o la API no está habilitada. Revisa la cuenta y vuelve a conectar.");
                if(code==507)throw new DriveFailure("No hay espacio suficiente en Google Drive.");
                if(code==429||code>=500)throw new DriveFailure("Drive no está disponible temporalmente. Intenta más tarde.");
                throw new DriveFailure("Drive no confirmó la operación (HTTP "+code+").");
            }
            try(InputStream input=connection.getInputStream();ByteArrayOutputStream output=new ByteArrayOutputStream()){
                byte[] buffer=new byte[32768];int read,total=0;
                while((read=input.read(buffer))!=-1){check(uid,email,linking);total+=read;if(total>cap)throw new DriveFailure("La copia de Drive supera el límite permitido.");output.write(buffer,0,read);}
                return output.toByteArray();
            }
        }finally{connection.disconnect();}
    }
    private JSONObject metadata(String uid,String email,String token,String id)throws Exception{
        if(id==null||!id.matches("[A-Za-z0-9_-]{1,200}"))throw new DriveFailure("Selecciona una copia válida.");
        JSONObject meta=json(request(ROOT+"files/"+enc(id)+"?fields="+enc(FIELDS),token,"GET",null,null,64*1024,uid,email,false));
        JSONObject props=meta.optJSONObject("appProperties");
        String kind=props==null?"":props.optString("klkKind");
        long size=meta.optLong("size",-1);
        if(!id.equals(meta.optString("id"))||meta.optBoolean("trashed")||props==null||!namespace(uid).equals(props.optString("klkAccount"))||
                !("bundle-v1".equals(kind)||"room-keys-v1".equals(kind))||size<=0||size>MAX)throw new DriveFailure("La copia no pertenece a esta cuenta de KLK o no es válida.");
        return meta;
    }
    private byte[] readback(String uid,String email,String token,String id,JSONObject meta)throws Exception{
        byte[] bytes=request(ROOT+"files/"+enc(id)+"?alt=media",token,"GET",null,null,MAX,uid,email,false);
        if(bytes.length!=meta.optLong("size",-1))throw new DriveFailure("Drive no devolvió el archivo completo.");
        String hash=meta.optString("sha256Checksum");
        if(!hash.isEmpty()&&!hash.equalsIgnoreCase(digest(bytes,"SHA-256")))throw new DriveFailure("No se pudo verificar la integridad del archivo en Drive.");
        return bytes;
    }
    @PluginMethod public void upload(PluginCall call){
        operation(call,(uid,email,token)->{
            String raw=call.getString("content"),name=call.getString("name");
            if(raw==null||raw.length()>MAX||name==null||!name.matches("klk-(respaldo|claves)-[A-Za-z0-9.-]{1,180}\\.json"))throw new DriveFailure("Archivo de respaldo no válido.");
            byte[] data=raw.getBytes(StandardCharsets.UTF_8);
            JSONObject envelope=new JSONObject(raw);
            String format=envelope.optString("format");
            if(data.length>MAX||!ScreenProtectionPlugin.isEncryptedBackupEnvelope(envelope)||
                !("klk-e2ee-recovery-v1".equals(format)||"klk-recovery-bundle-v1".equals(format)))throw new DriveFailure("Solo se admiten copias cifradas de KLK.");
            JSONObject properties=new JSONObject().put("klkKind","klk-recovery-bundle-v1".equals(format)?"bundle-v1":"room-keys-v1").put("klkAccount",namespace(uid));
            JSONObject metadata=new JSONObject().put("name",name).put("parents",new JSONArray().put("appDataFolder")).put("appProperties",properties);
            String boundary="klk_"+UUID.randomUUID();
            byte[] start=("--"+boundary+"\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n"+metadata+"\r\n--"+boundary+"\r\nContent-Type: application/json\r\n\r\n").getBytes(StandardCharsets.UTF_8);
            byte[] end=("\r\n--"+boundary+"--\r\n").getBytes(StandardCharsets.UTF_8);
            JSONObject saved=json(request("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields="+enc(FIELDS),token,"POST","multipart/related; boundary="+boundary,new byte[][]{start,data,end},64*1024,uid,email,false));
            String id=saved.optString("id");
            JSONObject confirmed=metadata(uid,email,token,id);
            if(confirmed.optLong("size")!=data.length)throw new DriveFailure("Drive no confirmó el tamaño del respaldo.");
            String hash=confirmed.optString("sha256Checksum");
            if(hash.isEmpty()){
                byte[] bytes=readback(uid,email,token,id,confirmed);
                if(!MessageDigest.isEqual(MessageDigest.getInstance("SHA-256").digest(data),MessageDigest.getInstance("SHA-256").digest(bytes)))throw new DriveFailure("Drive no confirmó la integridad del respaldo.");
            }else if(!hash.equalsIgnoreCase(digest(data,"SHA-256")))throw new DriveFailure("Drive no confirmó la integridad del respaldo.");
            JSObject response=object(email);response.put("verified",true);response.put("sizeBytes",data.length);response.put("id",id);return response;
        });
    }
    @PluginMethod public void list(PluginCall call){
        operation(call,(uid,email,token)->{
            String q="trashed=false and appProperties has { key='klkAccount' and value='"+namespace(uid)+"' } and (appProperties has { key='klkKind' and value='bundle-v1' } or appProperties has { key='klkKind' and value='room-keys-v1' })";
            JSONObject page=json(request(ROOT+"files?spaces=appDataFolder&q="+enc(q)+"&orderBy="+enc("createdTime desc")+"&pageSize=100&fields="+enc("nextPageToken,files(id,name,size,createdTime,appProperties)"),token,"GET",null,null,512*1024,uid,email,false));
            JSONArray items=page.optJSONArray("files"),safe=new JSONArray();
            for(int i=0;items!=null&&i<items.length();i++){
                JSONObject item=items.optJSONObject(i);if(item==null||item.optLong("size",-1)<=0||item.optLong("size")>MAX||!item.optString("id").matches("[A-Za-z0-9_-]{1,200}"))continue;
                JSONObject props=item.optJSONObject("appProperties");if(props==null||!namespace(uid).equals(props.optString("klkAccount")))continue;
                safe.put(item);
            }
            JSObject response=object(email);response.put("files",safe);response.put("more",!page.optString("nextPageToken").isEmpty());return response;
        });
    }
    @PluginMethod public void download(PluginCall call){
        operation(call,(uid,email,token)->{
            String id=call.getString("id");JSONObject meta=metadata(uid,email,token,id);
            byte[] bytes=readback(uid,email,token,id,meta);
            String raw=new String(bytes,StandardCharsets.UTF_8);
            if(!ScreenProtectionPlugin.isEncryptedBackupEnvelope(new JSONObject(raw)))throw new DriveFailure("Drive no devolvió una copia cifrada válida.");
            JSObject response=object(email);response.put("content",raw);response.put("sizeBytes",bytes.length);return response;
        });
    }
    @Override protected void handleOnDestroy(){
        destroyed=true;if(consentLauncher!=null)consentLauncher.unregister();worker.shutdownNow();super.handleOnDestroy();
    }
}
