package com.klk.familia;

import android.content.Intent;
import android.app.Activity;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.annotation.ActivityCallback;
import android.content.ClipData;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import android.util.Base64;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.InputStream;
import java.io.IOException;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.UUID;

@CapacitorPlugin(name = "KlkShareReceiver")
public class ShareReceiverPlugin extends Plugin {
    private static final int MAX_FILES = 20, MAX_BYTES = 20 * 1024 * 1024, CHUNK = 256 * 1024;
    private Intent seen;
    private String id, text, error;
    private final ArrayList<Uri> files = new ArrayList<>();
    private InputStream stream;
    private long bytes;

    private void closeStream() {
        if (stream != null) try { stream.close(); } catch (IOException ignored) {}
        stream = null; bytes = 0;
    }

    private void reset() {
        closeStream(); id = null; text = null; error = null; files.clear();
    }

    private void accept(Intent intent) {
        if (intent == null || intent == seen) return;
        seen = intent;
        String action = intent.getAction();
        if (!Intent.ACTION_SEND.equals(action) && !Intent.ACTION_SEND_MULTIPLE.equals(action)) return;
        reset(); id = UUID.randomUUID().toString();
        try {
            CharSequence value = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
            if (value != null) text = value.toString();
            LinkedHashSet<Uri> uris = new LinkedHashSet<>();
            if (Intent.ACTION_SEND_MULTIPLE.equals(action)) {
                ArrayList<Uri> list = intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
                if (list != null) uris.addAll(list);
            } else {
                Uri uri = intent.getParcelableExtra(Intent.EXTRA_STREAM);
                if (uri != null) uris.add(uri);
            }
            ClipData clip = intent.getClipData();
            if (clip != null) for (int i = 0; i < clip.getItemCount(); i++) {
                ClipData.Item item = clip.getItemAt(i);
                if (item.getUri() != null) uris.add(item.getUri());
                else if (text == null && item.getText() != null) text = item.getText().toString();
            }
            if (uris.size() > MAX_FILES) throw new IllegalArgumentException("Comparte hasta 20 archivos a la vez.");
            if (text != null && text.length() > 64000) throw new IllegalArgumentException("El texto compartido es demasiado largo.");
            for (Uri uri : uris) {
                if (uri == null || !"content".equals(uri.getScheme())) throw new IllegalArgumentException("El archivo no tiene un origen compatible.");
                // Do not allow a sender to use KLK as a deputy for its own private providers.
                if (uri.getAuthority() != null && uri.getAuthority().startsWith(getContext().getPackageName())) throw new IllegalArgumentException("Origen de archivo no permitido.");
                if (getContext().checkUriPermission(uri, android.os.Process.myPid(), android.os.Process.myUid(), Intent.FLAG_GRANT_READ_URI_PERMISSION) != android.content.pm.PackageManager.PERMISSION_GRANTED) throw new IllegalArgumentException("El origen no concedió acceso de lectura.");
                files.add(uri);
            }
            if (files.isEmpty() && (text == null || text.trim().isEmpty())) throw new IllegalArgumentException("No se recibió contenido compatible.");
        } catch (RuntimeException e) {
            files.clear(); text = null;
            error = e instanceof IllegalArgumentException ? e.getMessage() : "No se pudo leer el contenido compartido.";
        }
    }

    private String fileName(Uri uri) {
        try (Cursor c = getContext().getContentResolver().query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (c != null && c.moveToFirst() && !c.isNull(0)) {
                String name = c.getString(0).replaceAll("[\\\\/\\p{Cntrl}]", "_");
                if (!name.trim().isEmpty()) return name.substring(0, Math.min(200, name.length()));
            }
        } catch (RuntimeException ignored) {}
        return "archivo compartido";
    }

    private boolean matches(PluginCall call) { return id != null && id.equals(call.getString("id")); }

    @PluginMethod
    public synchronized void getPending(PluginCall call) {
        try {
            if (id == null && getActivity() != null) accept(getActivity().getIntent());
            JSObject result = new JSObject();
            if (id != null) {
                result.put("id", id);
                if (text != null) result.put("text", text);
                if (error != null) result.put("error", error);
                JSArray items = new JSArray();
                for (Uri uri : files) {
                    JSObject item = new JSObject();
                    item.put("name", fileName(uri));
                    String mime = null;
                    try { mime = getContext().getContentResolver().getType(uri); } catch (RuntimeException ignored) {}
                    item.put("mime", mime == null ? "application/octet-stream" : mime);
                    items.put(item);
                }
                result.put("files", items);
            }
            call.resolve(result);
        } catch (RuntimeException e) { call.reject("No se pudo leer el contenido compartido."); }
    }

    @PluginMethod
    public synchronized void startFile(PluginCall call) {
        Integer index = call.getInt("index");
        if (!matches(call) || index == null || index < 0 || index >= files.size()) { call.reject("Archivo no disponible."); return; }
        closeStream();
        try {
            stream = getContext().getContentResolver().openInputStream(files.get(index));
            if (stream == null) throw new IOException();
            call.resolve();
        } catch (Exception e) { closeStream(); call.reject("No se pudo abrir el archivo compartido."); }
    }

    @PluginMethod
    public synchronized void readChunk(PluginCall call) {
        if (!matches(call) || stream == null) { call.reject("Archivo no disponible."); return; }
        try {
            byte[] buffer = new byte[CHUNK];
            int n = stream.read(buffer);
            JSObject result = new JSObject();
            if (n < 0) { closeStream(); result.put("done", true); }
            else {
                bytes += n;
                if (bytes > MAX_BYTES) throw new IOException("El archivo supera 20 MB.");
                result.put("data", Base64.encodeToString(buffer, 0, n, Base64.NO_WRAP));
                result.put("done", false);
            }
            call.resolve(result);
        } catch (Exception e) { closeStream(); call.reject("No se pudo leer el archivo o supera 20 MB."); }
    }

    @PluginMethod
    public synchronized void closeFile(PluginCall call) {
        if (matches(call)) closeStream();
        call.resolve();
    }

    @PluginMethod
    public synchronized void clear(PluginCall call) {
        if (matches(call)) reset();
        call.resolve();
    }

    // Separate from incoming Android shares so the file browser cannot overwrite them.
    private boolean pickerPending;
    private String pickedId;
    private InputStream pickedStream;
    private long pickedBytes;

    private synchronized void closePicked() {
        if (pickedStream != null) try { pickedStream.close(); } catch (IOException ignored) {}
        pickedStream = null; pickedId = null; pickedBytes = 0;
    }

    @PluginMethod
    public synchronized void pickAttachment(PluginCall call) {
        String kind = call.getString("kind", "");
        if (!"document".equals(kind) && !"audio".equals(kind)) { call.reject("Tipo de archivo no válido."); return; }
        if (pickerPending || pickedId != null) { call.reject("Ya hay una selección abierta."); return; }
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("audio".equals(kind) ? "audio/*" : "*/*");
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        pickerPending = true;
        try { startActivityForResult(call, intent, "attachmentPicked"); }
        catch (RuntimeException e) { pickerPending = false; call.reject("No se encontró un explorador de archivos compatible."); }
    }

    @ActivityCallback
    private synchronized void attachmentPicked(PluginCall call, ActivityResult result) {
        pickerPending = false;
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
            JSObject cancelled = new JSObject(); cancelled.put("cancelled", true); call.resolve(cancelled); return;
        }
        Uri uri = result.getData().getData();
        if (uri == null || !"content".equals(uri.getScheme()) ||
            (uri.getAuthority() != null && uri.getAuthority().startsWith(getContext().getPackageName()))) {
            call.reject("Origen de archivo no permitido."); return;
        }
        try {
            String mime = getContext().getContentResolver().getType(uri);
            try (Cursor c = getContext().getContentResolver().query(uri, new String[]{OpenableColumns.SIZE}, null, null, null)) {
                if (c != null && c.moveToFirst() && !c.isNull(0) && c.getLong(0) > MAX_BYTES)
                    throw new IOException("El archivo supera 20 MB.");
            }
            pickedStream = getContext().getContentResolver().openInputStream(uri);
            if (pickedStream == null) throw new IOException();
            pickedId = UUID.randomUUID().toString(); pickedBytes = 0;
            JSObject info = new JSObject();
            info.put("id", pickedId); info.put("name", fileName(uri));
            info.put("mime", mime == null ? "application/octet-stream" : mime);
            call.resolve(info);
        } catch (Exception e) { closePicked(); call.reject("No se pudo abrir el archivo o supera 20 MB."); }
    }

    @PluginMethod
    public synchronized void readPickedChunk(PluginCall call) {
        if (pickedId == null || !pickedId.equals(call.getString("id")) || pickedStream == null) { call.reject("Archivo no disponible."); return; }
        try {
            byte[] buffer = new byte[CHUNK];
            int n = pickedStream.read(buffer);
            JSObject result = new JSObject();
            if (n < 0) { closePicked(); result.put("done", true); }
            else {
                pickedBytes += n;
                if (pickedBytes > MAX_BYTES) throw new IOException();
                result.put("data", Base64.encodeToString(buffer, 0, n, Base64.NO_WRAP));
                result.put("done", false);
            }
            call.resolve(result);
        } catch (Exception e) { closePicked(); call.reject("No se pudo leer el archivo o supera 20 MB."); }
    }

    @PluginMethod
    public synchronized void closePickedAttachment(PluginCall call) {
        if (pickedId != null && pickedId.equals(call.getString("id"))) closePicked();
        call.resolve();
    }

    @Override protected void handleOnDestroy() {
        closePicked(); closeStream(); super.handleOnDestroy();
    }
}
