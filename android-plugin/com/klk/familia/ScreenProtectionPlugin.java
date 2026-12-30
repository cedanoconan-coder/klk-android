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

    // Accept only authenticated encrypted backup envelopes; full backups store ciphertext in blocks.
    static boolean isEncryptedBackupEnvelope(org.json.JSONObject envelope) {
        String format = envelope.optString("format");
        if ("klk-e2ee-recovery-v1".equals(format) || "klk-chat-archive-v1".equals(format)) {
            return "AES-256-GCM".equals(envelope.optString("cipher")) &&
                !envelope.optString("ciphertext").isEmpty();
        }
        if ("klk-recovery-bundle-v1".equals(format)) {
            if (envelope.optInt("version", -1) != 1 ||
                !"AES-256-GCM".equals(envelope.optString("cipher")) ||
                !"PBKDF2-SHA-256".equals(envelope.optString("kdf")) ||
                envelope.optInt("iterations", -1) != 600000 ||
                envelope.optString("salt").isEmpty() || envelope.optString("iv").isEmpty() ||
                envelope.optString("ciphertext").isEmpty() || envelope.optString("ciphertext").length() > 1400) return false;
            try {
                if (!(envelope.opt("keys") instanceof String) || !(envelope.opt("history") instanceof String)) return false;
                String keys = envelope.optString("keys"), history = envelope.optString("history");
                if (keys.isEmpty() || history.isEmpty() || history.length() > 24 * 1024 * 1024 ||
                    (long) keys.length() + history.length() > 30L * 1024 * 1024) return false;
                org.json.JSONObject keyEnvelope = new org.json.JSONObject(keys), historyEnvelope = new org.json.JSONObject(history);
                return "klk-e2ee-recovery-v1".equals(keyEnvelope.optString("format")) &&
                    "klk-full-backup-v1".equals(historyEnvelope.optString("format")) &&
                    isEncryptedBackupEnvelope(keyEnvelope) && isEncryptedBackupEnvelope(historyEnvelope);
            } catch (Exception error) { return false; }
        }
        if ("klk-full-backup-v1".equals(format)) {
            org.json.JSONArray blocks = envelope.optJSONArray("blocks");
            if (!"AES-256-GCM".equals(envelope.optString("cipher")) ||
                !"PBKDF2-SHA-256".equals(envelope.optString("kdf")) ||
                envelope.optInt("iterations", -1) != 600000 ||
                envelope.optString("backupId").isEmpty() ||
                envelope.optString("salt").isEmpty() ||
                blocks == null || blocks.length() < 1 ||
                envelope.optInt("manifestIndex", -1) != blocks.length() - 1) return false;
            for (int i = 0; i < blocks.length(); i++) {
                org.json.JSONObject block = blocks.optJSONObject(i);
                if (block == null || block.optInt("index", -1) != i ||
                    block.optString("iv").isEmpty() || block.optString("ciphertext").isEmpty()) return false;
            }
            return true;
        }
        return false;
    }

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

    // Ordinary documents only: keep decrypted viewing data in private cache.
    private byte[] pdfBytes(PluginCall call) {
        String encoded = call.getString("base64");
        if (encoded == null || encoded.length() > 28 * 1024 * 1024) throw new IllegalArgumentException("PDF demasiado grande");
        byte[] bytes = android.util.Base64.decode(encoded, android.util.Base64.DEFAULT);
        if (bytes.length < 5 || bytes.length > 20 * 1024 * 1024 ||
            bytes[0] != '%' || bytes[1] != 'P' || bytes[2] != 'D' || bytes[3] != 'F' || bytes[4] != '-')
            throw new IllegalArgumentException("El archivo no es un PDF válido");
        return bytes;
    }

    @PluginMethod
    public void openPdf(PluginCall call) {
        java.io.File temporary = null;
        android.os.ParcelFileDescriptor fd = null;
        try {
            Activity activity = getActivity();
            if (activity == null) throw new IllegalStateException("Lector no disponible");
            byte[] bytes = pdfBytes(call);
            temporary = java.io.File.createTempFile("klk-pdf-", ".pdf", activity.getCacheDir());
            try (java.io.FileOutputStream output = new java.io.FileOutputStream(temporary)) {
                output.write(bytes);
            }
            fd = android.os.ParcelFileDescriptor.open(temporary, android.os.ParcelFileDescriptor.MODE_READ_ONLY);
            android.graphics.pdf.PdfRenderer renderer = new android.graphics.pdf.PdfRenderer(fd);
            fd = null; // PdfRenderer now owns the descriptor.
            final java.io.File privateFile = temporary;
            // Linux retains the opened file descriptor after unlink; no persistent plaintext is needed.
            privateFile.delete();
            activity.runOnUiThread(() -> {
                try {
                    android.widget.LinearLayout layout = new android.widget.LinearLayout(activity);
                    layout.setOrientation(android.widget.LinearLayout.VERTICAL);
                    android.widget.TextView pageLabel = new android.widget.TextView(activity);
                    pageLabel.setGravity(android.view.Gravity.CENTER);
                    android.widget.LinearLayout controls = new android.widget.LinearLayout(activity);
                    controls.setGravity(android.view.Gravity.CENTER);
                    android.widget.Button previous = new android.widget.Button(activity);
                    previous.setText("Anterior");
                    android.widget.Button next = new android.widget.Button(activity);
                    next.setText("Siguiente");
                    controls.addView(previous); controls.addView(pageLabel); controls.addView(next);
                    android.widget.ScrollView scroll = new android.widget.ScrollView(activity);
                    android.widget.ImageView image = new android.widget.ImageView(activity);
                    image.setAdjustViewBounds(true);
                    image.setScaleType(android.widget.ImageView.ScaleType.FIT_CENTER);
                    scroll.addView(image, new android.widget.ScrollView.LayoutParams(-1, -2));
                    layout.addView(controls);
                    layout.addView(scroll, new android.widget.LinearLayout.LayoutParams(-1, 0, 1));
                    final int[] current = {0};
                    final android.graphics.Bitmap[] bitmap = {null};
                    android.app.AlertDialog dialog = new android.app.AlertDialog.Builder(activity)
                        .setTitle(call.getString("name", "Documento PDF"))
                        .setView(layout).setPositiveButton("Cerrar", null).create();
                    Runnable render = () -> {
                        try (android.graphics.pdf.PdfRenderer.Page page = renderer.openPage(current[0])) {
                            float scale = Math.min(2.5f, Math.min(1800f / page.getWidth(), 2400f / page.getHeight()));
                            android.graphics.Bitmap fresh = android.graphics.Bitmap.createBitmap(
                                Math.max(1, Math.round(page.getWidth() * scale)),
                                Math.max(1, Math.round(page.getHeight() * scale)), android.graphics.Bitmap.Config.ARGB_8888);
                            fresh.eraseColor(android.graphics.Color.WHITE);
                            page.render(fresh, null, null, android.graphics.pdf.PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY);
                            image.setImageBitmap(fresh);
                            if (bitmap[0] != null) bitmap[0].recycle();
                            bitmap[0] = fresh;
                            pageLabel.setText("  " + (current[0] + 1) + " / " + renderer.getPageCount() + "  ");
                            previous.setEnabled(current[0] > 0);
                            next.setEnabled(current[0] + 1 < renderer.getPageCount());
                            scroll.scrollTo(0, 0);
                        } catch (Exception error) {
                            android.widget.Toast.makeText(activity, "No se pudo mostrar esta página", android.widget.Toast.LENGTH_LONG).show();
                        }
                    };
                    if (renderer.getPageCount() == 0) throw new IllegalArgumentException("PDF sin páginas");
                    previous.setOnClickListener(v -> { if (current[0] > 0) { current[0]--; render.run(); } });
                    next.setOnClickListener(v -> { if (current[0] + 1 < renderer.getPageCount()) { current[0]++; render.run(); } });
                    dialog.setOnDismissListener(d -> {
                        image.setImageDrawable(null);
                        if (bitmap[0] != null) bitmap[0].recycle();
                        renderer.close();
                        privateFile.delete();
                    });
                    dialog.show();
                    if (dialog.getWindow() != null) dialog.getWindow().setLayout(-1, -1);
                    render.run();
                    call.resolve();
                } catch (Exception error) {
                    renderer.close(); privateFile.delete();
                    call.reject("No se pudo abrir el PDF", error);
                }
            });
        } catch (Exception error) {
            if (fd != null) try { fd.close(); } catch (Exception ignored) {}
            if (temporary != null) temporary.delete();
            call.reject("No se pudo abrir el PDF", error);
        }
    }

    @PluginMethod
    public void savePdf(PluginCall call) {
        try {
            pdfBytes(call);
            android.content.Intent intent = new android.content.Intent(android.content.Intent.ACTION_CREATE_DOCUMENT);
            intent.addCategory(android.content.Intent.CATEGORY_OPENABLE);
            intent.setType("application/pdf");
            intent.putExtra(android.content.Intent.EXTRA_TITLE, call.getString("name", "documento.pdf"));
            startActivityForResult(call, intent, "pdfSaveResult");
        } catch (Exception error) {
            call.reject("No se pudo guardar el PDF", error);
        }
    }

    @com.getcapacitor.annotation.ActivityCallback
    private void pdfSaveResult(PluginCall call, androidx.activity.result.ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            call.resolve(); return;
        }
        try (java.io.OutputStream out = getContext().getContentResolver().openOutputStream(result.getData().getData(), "w")) {
            if (out == null) throw new java.io.IOException("Destino no disponible");
            out.write(pdfBytes(call));
            call.resolve();
        } catch (Exception error) {
            call.reject("No se pudo guardar el PDF", error);
        }
    }

    // Only accept the encrypted recovery envelope; never write raw key material.
    @PluginMethod
    public void saveRecoveryBackup(PluginCall call) {
        try {
            String content = call.getString("content");
            if (content == null || content.length() > 30 * 1024 * 1024) throw new IllegalArgumentException();
            org.json.JSONObject envelope = new org.json.JSONObject(content);
            if (!isEncryptedBackupEnvelope(envelope)) throw new IllegalArgumentException();
            android.content.Intent intent = new android.content.Intent(android.content.Intent.ACTION_CREATE_DOCUMENT);
            intent.addCategory(android.content.Intent.CATEGORY_OPENABLE);
            intent.setType("application/json");
            intent.putExtra(android.content.Intent.EXTRA_TITLE, call.getString("name", "klk-respaldo-cifrado.json"));
            startActivityForResult(call, intent, "recoverySaveResult");
        } catch (Exception error) {
            call.reject("No se pudo preparar la copia cifrada.");
        }
    }

    @com.getcapacitor.annotation.ActivityCallback
    private void recoverySaveResult(PluginCall call, androidx.activity.result.ActivityResult result) {
        if (call == null) return;
        JSObject response = new JSObject();
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            response.put("saved", false); call.resolve(response); return;
        }
        try (java.io.OutputStream out = getContext().getContentResolver().openOutputStream(result.getData().getData(), "w")) {
            if (out == null) throw new java.io.IOException();
            out.write(call.getString("content").getBytes(java.nio.charset.StandardCharsets.UTF_8));
            response.put("saved", true); call.resolve(response);
        } catch (Exception error) {
            call.reject("No se pudo guardar la copia cifrada.");
        }
    }


    @PluginMethod
    public void saveArchivedAttachment(PluginCall call) {
        try {
            String encoded = call.getString("base64");
            if (encoded == null || encoded.length() > 21 * 1024 * 1024) throw new IllegalArgumentException();
            android.content.Intent intent = new android.content.Intent(android.content.Intent.ACTION_CREATE_DOCUMENT);
            intent.addCategory(android.content.Intent.CATEGORY_OPENABLE);
            intent.setType("application/octet-stream");
            intent.putExtra(android.content.Intent.EXTRA_TITLE, call.getString("name", "archivo"));
            startActivityForResult(call, intent, "archiveAttachmentResult");
        } catch (Exception error) { call.reject("No se pudo preparar el archivo."); }
    }

    @com.getcapacitor.annotation.ActivityCallback
    private void archiveAttachmentResult(PluginCall call, androidx.activity.result.ActivityResult result) {
        if (call == null) return;
        JSObject response = new JSObject();
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            response.put("saved", false); call.resolve(response); return;
        }
        byte[] bytes = null;
        try {
            bytes = android.util.Base64.decode(call.getString("base64"), android.util.Base64.DEFAULT);
            if (bytes.length > 15 * 1024 * 1024) throw new IllegalArgumentException();
            try (java.io.OutputStream out = getContext().getContentResolver().openOutputStream(result.getData().getData(), "w")) {
                if (out == null) throw new java.io.IOException();
                out.write(bytes);
            }
            response.put("saved", true); call.resolve(response);
        } catch (Exception error) { call.reject("No se pudo guardar el archivo."); }
        finally { if (bytes != null) java.util.Arrays.fill(bytes, (byte) 0); }
    }


    @PluginMethod
    public void chooseBackupFolder(PluginCall call) {
        android.content.Intent intent = new android.content.Intent(android.content.Intent.ACTION_OPEN_DOCUMENT_TREE);
        intent.addFlags(android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION |
            android.content.Intent.FLAG_GRANT_WRITE_URI_PERMISSION |
            android.content.Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION |
            android.content.Intent.FLAG_GRANT_PREFIX_URI_PERMISSION);
        try { startActivityForResult(call, intent, "backupFolderResult"); }
        catch (Exception error) { call.reject("No se pudo abrir el selector de carpetas."); }
    }

    @com.getcapacitor.annotation.ActivityCallback
    private void backupFolderResult(PluginCall call, androidx.activity.result.ActivityResult result) {
        if (call == null) return;
        JSObject response = new JSObject();
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            response.put("selected", false); call.resolve(response); return;
        }
        try {
            android.net.Uri uri = result.getData().getData();
            int flags = result.getData().getFlags() & (android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION | android.content.Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
            if ((flags & android.content.Intent.FLAG_GRANT_WRITE_URI_PERMISSION) == 0 ||
                (flags & android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION) == 0) throw new IllegalArgumentException();
            getContext().getContentResolver().takePersistableUriPermission(uri, flags);
            response.put("selected", true); response.put("uri", uri.toString());
            call.resolve(response);
        } catch (Exception error) { call.reject("La carpeta no admite acceso persistente de lectura y escritura."); }
    }

    // Keep the extension and encrypted envelope format aligned.
    private static boolean isScheduledBackupFilename(String name, String format) {
        if (name == null) return false;
        if ("klk-e2ee-recovery-v1".equals(format)) return name.matches("klk-claves-[A-Za-z0-9-]+\\.json");
        if ("klk-chat-archive-v1".equals(format)) return name.matches("klk-chat-[A-Za-z0-9-]+\\.json");
        if ("klk-full-backup-v1".equals(format)) return name.matches("klk-full-backup-[A-Za-z0-9-]+\\.json");
        if ("klk-recovery-bundle-v1".equals(format)) return name.matches("klk-respaldo-[A-Za-z0-9-]+\\.json");
        return false;
    }

    @PluginMethod
    public void localStorageInfo(PluginCall call) {
        try {
            android.os.StatFs stat = new android.os.StatFs(getContext().getFilesDir().getAbsolutePath());
            JSObject result = new JSObject();
            result.put("totalBytes", stat.getTotalBytes());
            result.put("availableBytes", stat.getAvailableBytes());
            call.resolve(result);
        } catch (Exception error) {
            call.reject("No se pudo consultar el espacio de almacenamiento.");
        }
    }

    private static final String AUTO_BACKUP_FOLDER = "klk-auto-downloads-v1";
    private static final int LOCAL_BACKUP_MAX = 30 * 1024 * 1024;

    @PluginMethod
    public void readLatestScheduledBackup(PluginCall call) {
        String uid = call.getString("uid", "");
        if (!mediaOwnerCurrent(uid)) {
            call.reject("La cuenta de KLK cambió.");
            return;
        }
        String savedUri = getContext().getSharedPreferences("klk_local_chat_backups", 0).getString(uid, "");
        JSObject response = new JSObject();
        if (savedUri.isEmpty()) {
            response.put("found", false);
            call.resolve(response);
            return;
        }
        android.net.Uri uri = android.net.Uri.parse(savedUri);
        try (java.io.InputStream input = getContext().getContentResolver().openInputStream(uri);
             java.io.ByteArrayOutputStream bytes = new java.io.ByteArrayOutputStream()) {
            if (input == null) throw new java.io.FileNotFoundException();
            byte[] buffer = new byte[8192];
            int count;
            while ((count = input.read(buffer)) != -1) {
                if (count == 0 || bytes.size() + count > LOCAL_BACKUP_MAX) {
                    throw new java.io.IOException("Tamaño de respaldo no válido");
                }
                bytes.write(buffer, 0, count);
            }
            String raw = bytes.toString("UTF-8");
            org.json.JSONObject envelope = new org.json.JSONObject(raw);
            if (!"klk-recovery-bundle-v1".equals(envelope.optString("format")) ||
                !isEncryptedBackupEnvelope(envelope)) throw new IllegalArgumentException();
            synchronized (KlkIncomingCallService.class) {
                if (!mediaOwnerCurrent(uid)) throw new SecurityException("La cuenta de KLK cambió.");
                response.put("found", true);
                response.put("content", raw);
                call.resolve(response);
            }
        } catch (java.io.FileNotFoundException error) {
            response.put("found", false);
            call.resolve(response);
        } catch (Exception error) {
            call.reject("No se pudo abrir la copia de este teléfono. Busca el archivo en Descargas / KLK Respaldos.");
        }
    }
    private static final String AUTO_BACKUP_PATH =
        android.os.Environment.DIRECTORY_DOWNLOADS + "/KLK Respaldos/";

    @PluginMethod
    public void writeScheduledBackup(PluginCall call) {
        android.net.Uri created = null;
        byte[] expected = null;
        boolean automatic = false;
        android.content.ContentResolver resolver = getContext().getContentResolver();
        try {
            String raw = call.getString("content"), name = call.getString("name"), folder = call.getString("folder");
            String uid = call.getString("uid", "");
            if (raw == null || raw.length() > 30 * 1024 * 1024 || name == null || folder == null) throw new IllegalArgumentException();
            org.json.JSONObject e = new org.json.JSONObject(raw);
            if (!isEncryptedBackupEnvelope(e) || !isScheduledBackupFilename(name, e.optString("format"))) throw new IllegalArgumentException();
            expected = raw.getBytes(java.nio.charset.StandardCharsets.UTF_8);
            if (expected.length > 30 * 1024 * 1024) throw new IllegalArgumentException();
            byte[] expectedHash = java.security.MessageDigest.getInstance("SHA-256").digest(expected);
            automatic = AUTO_BACKUP_FOLDER.equals(folder);
            if (automatic) {
                if (android.os.Build.VERSION.SDK_INT < 29) {
                    call.reject("La carpeta automática de respaldo requiere Android 10 o posterior."); return;
                }
                if (!mediaOwnerCurrent(uid)) throw new SecurityException("Sesión modificada o no vinculada a Android.");
                android.content.ContentValues values = new android.content.ContentValues();
                values.put(android.provider.MediaStore.MediaColumns.DISPLAY_NAME, name);
                values.put(android.provider.MediaStore.MediaColumns.MIME_TYPE, "application/json");
                values.put(android.provider.MediaStore.MediaColumns.RELATIVE_PATH, AUTO_BACKUP_PATH);
                values.put(android.provider.MediaStore.MediaColumns.IS_PENDING, 1);
                android.net.Uri downloads = android.provider.MediaStore.Downloads.getContentUri(
                    android.provider.MediaStore.VOLUME_EXTERNAL_PRIMARY);
                created = resolver.insert(downloads, values);
            } else {
                // Compatibility for existing installations using an explicitly authorized provider.
                android.net.Uri tree = android.net.Uri.parse(folder);
                boolean allowed = false;
                for (android.content.UriPermission permission : resolver.getPersistedUriPermissions()) {
                    if (permission.getUri().equals(tree) && permission.isReadPermission() && permission.isWritePermission()) { allowed = true; break; }
                }
                if (!allowed || !android.provider.DocumentsContract.isTreeUri(tree)) throw new IllegalArgumentException("Carpeta no autorizada.");
                android.net.Uri parent = android.provider.DocumentsContract.buildDocumentUriUsingTree(tree, android.provider.DocumentsContract.getTreeDocumentId(tree));
                created = android.provider.DocumentsContract.createDocument(resolver, parent, "application/json", name);
            }
            if (created == null) throw new java.io.IOException();
            try (java.io.OutputStream out = resolver.openOutputStream(created, "w")) {
                if (out == null) throw new java.io.IOException();
                out.write(expected);
                out.flush();
            }
            // Re-open and verify the new document before publishing it or claiming success.
            java.security.MessageDigest stored = java.security.MessageDigest.getInstance("SHA-256");
            long total = 0;
            byte[] buffer = new byte[8192];
            try (java.io.InputStream in = resolver.openInputStream(created)) {
                if (in == null) throw new java.io.IOException();
                int count;
                while ((count = in.read(buffer)) != -1) {
                    if (count == 0) throw new java.io.IOException("Empty read");
                    total += count;
                    if (total > expected.length) throw new java.io.IOException("Unexpected backup size");
                    stored.update(buffer, 0, count);
                }
            } finally { java.util.Arrays.fill(buffer, (byte) 0); }
            if (total != expected.length || !java.security.MessageDigest.isEqual(expectedHash, stored.digest())) {
                throw new java.io.IOException("Backup readback mismatch");
            }
            synchronized (KlkIncomingCallService.class) {
                if (automatic) {
                    if (!mediaOwnerCurrent(uid)) throw new SecurityException("Sesión modificada.");
                    android.content.ContentValues publish = new android.content.ContentValues();
                    publish.put(android.provider.MediaStore.MediaColumns.IS_PENDING, 0);
                    if (resolver.update(created, publish, null, null) != 1) throw new java.io.IOException("No se pudo publicar el respaldo.");
                    if ("klk-recovery-bundle-v1".equals(e.optString("format")) &&
                        !name.startsWith("klk-respaldo-incremental-") &&
                        !name.startsWith("klk-respaldo-partial-incremental-")) {
                        getContext().getSharedPreferences("klk_local_chat_backups", 0)
                            .edit().putString(uid, created.toString()).apply();
                    }
                }
                JSObject response = new JSObject(); response.put("saved", true); response.put("verified", true); response.put("sizeBytes", total);
                if (automatic) response.put("folder", AUTO_BACKUP_FOLDER);
                call.resolve(response);
            }
        } catch (Exception error) {
            if (created != null) try {
                if (automatic) resolver.delete(created, null, null);
                else android.provider.DocumentsContract.deleteDocument(resolver, created);
            } catch (Exception ignored) {}
            call.reject(error instanceof SecurityException ? "Sesión de Android no vinculada. Abre KLK y vuelve a intentar." :
                "No se pudo guardar y verificar el respaldo cifrado. Revisa el espacio del teléfono.");
        } finally { if (expected != null) java.util.Arrays.fill(expected, (byte) 0); }
    }

    private static java.io.File chatCacheRoot(java.io.File directory, String uid) {
        String account = android.util.Base64.encodeToString(uid.getBytes(java.nio.charset.StandardCharsets.UTF_8),
            android.util.Base64.URL_SAFE | android.util.Base64.NO_WRAP | android.util.Base64.NO_PADDING);
        return new java.io.File(new java.io.File(directory, "KLK Cache"), account);
    }

    static void prepareChatCache(android.content.Context context, String uid) {
        java.io.File root = chatCacheRoot(context.getNoBackupFilesDir(), uid);
        for (String category : KLK_MEDIA_FOLDERS) new java.io.File(root, category).mkdirs();
    }

    static void clearChatCache(android.content.Context context, String uid) {
        if (uid == null || uid.isEmpty()) return;
        clearChatCacheRoot(chatCacheRoot(context.getNoBackupFilesDir(), uid));
        clearChatCacheRoot(chatCacheRoot(context.getCacheDir(), uid));
    }

    private static void clearChatCacheRoot(java.io.File root) {
        for (String category : KLK_MEDIA_FOLDERS) {
            java.io.File folder = new java.io.File(root, category);
            java.io.File[] entries = folder.listFiles();
            if (entries != null) for (java.io.File entry : entries) entry.delete();
            folder.delete();
        }
        root.delete();
    }

    @PluginMethod
    public void chatMediaCache(PluginCall call) {
        String uid = call.getString("uid", "");
        String action = call.getString("action", "");
        String key = call.getString("key", "");
        synchronized (KlkIncomingCallService.class) {
            if (!mediaOwnerCurrent(uid)) { call.reject("Sesión modificada."); return; }
            try {
                java.io.File root = chatCacheRoot(getContext().getNoBackupFilesDir(), uid);
                java.io.File legacyRoot = chatCacheRoot(getContext().getCacheDir(), uid);
                JSObject result = new JSObject();
                if ("write".equals(action)) {
                    for (String category : KLK_MEDIA_FOLDERS) {
                        java.io.File folder = new java.io.File(root, category);
                        if (!folder.isDirectory() && !folder.mkdirs()) throw new java.io.IOException();
                    }
                }
                if (key == null || !key.matches("[0-9a-f]{64}")) throw new java.io.IOException();
                if ("write".equals(action)) {
                    String encoded = call.getString("data", "");
                    if (encoded == null || encoded.length() > 28 * 1024 * 1024) throw new java.io.IOException();
                    byte[] bytes = android.util.Base64.decode(encoded, android.util.Base64.NO_WRAP);
                    if (bytes.length < 16 || bytes.length > KLK_MEDIA_MAX) throw new java.io.IOException();
                    String category = mediaFolder(call.getString("mime", ""), Boolean.TRUE.equals(call.getBoolean("sticker", false)));
                    android.util.AtomicFile target = new android.util.AtomicFile(new java.io.File(new java.io.File(root, category), key));
                    java.io.FileOutputStream stream = target.startWrite();
                    try { stream.write(bytes); target.finishWrite(stream); }
                    catch (java.io.IOException error) { target.failWrite(stream); throw error; }
                    result.put("saved", true);
                }
                if ("read".equals(action) || "delete".equals(action)) {
                    for (java.io.File source : new java.io.File[]{root, legacyRoot}) {
                        for (String category : KLK_MEDIA_FOLDERS) {
                            java.io.File file = new java.io.File(new java.io.File(source, category), key);
                            android.util.AtomicFile entry = new android.util.AtomicFile(file);
                            if ("delete".equals(action)) {
                                entry.delete();
                            } else if (file.length() >= 16 && file.length() <= KLK_MEDIA_MAX) {
                                byte[] bytes = entry.readFully();
                                if (source.equals(legacyRoot)) {
                                    java.io.File migrated = new java.io.File(new java.io.File(root, category), key);
                                    if (migrated.getParentFile().isDirectory() || migrated.getParentFile().mkdirs()) {
                                        android.util.AtomicFile target = new android.util.AtomicFile(migrated);
                                        java.io.FileOutputStream stream = null;
                                        try {
                                            stream = target.startWrite();
                                            stream.write(bytes);
                                            target.finishWrite(stream);
                                            entry.delete();
                                        } catch (java.io.IOException error) {
                                            if (stream != null) target.failWrite(stream);
                                        }
                                    }
                                }
                                result.put("data", android.util.Base64.encodeToString(bytes, android.util.Base64.NO_WRAP));
                                call.resolve(result);
                                return;
                            }
                        }
                    }
                }
                call.resolve(result);
            } catch (Exception error) {
                call.reject("No se pudo acceder a la caché de archivos de KLK.");
            }
        }
    }

    // KLK Media: ordinary, explicitly exported user files. Never stores chat keys or backups here.
    private static final int KLK_MEDIA_MAX = 20 * 1024 * 1024;
    private static final String[] KLK_MEDIA_FOLDERS = {"Fotos", "Videos", "Audios", "Documentos", "Stickers"};

    private boolean mediaOwnerCurrent(String uid) {
        return uid != null && !uid.isEmpty() && uid.length() <= 128 &&
            uid.equals(getContext().getSharedPreferences("klk_incoming_call", 0).getString("uid", ""));
    }

    private static String mediaFolder(String mime, boolean sticker) {
        if ("application/vnd.klk.sound-sticker".equals(mime) || (sticker && mime.startsWith("image/"))) return "Stickers";
        if (mime.startsWith("image/")) return "Fotos";
        if (mime.startsWith("video/")) return "Videos";
        if (mime.startsWith("audio/")) return "Audios";
        return "Documentos";
    }

    private static String mediaPath(String folder) {
        return android.os.Environment.DIRECTORY_DOWNLOADS + "/KLK Media/" + folder + "/";
    }

    private static String mediaFilename(String raw) {
        String candidate = raw == null ? "" : raw;
        if (candidate.length() > 2048) candidate = candidate.substring(0, 2048);
        String name = java.text.Normalizer.normalize(candidate, java.text.Normalizer.Form.NFKC);
        name = name.replaceAll("[\\\\/\\p{Cc}\\p{Cf}:*?\"<>|]", "_").trim().replaceAll("^\\.+|[. ]+$", "");
        if (name.isEmpty()) name = "archivo-klk";
        if (name.codePointCount(0, name.length()) > 100) {
            int dot = name.lastIndexOf('.');
            String extension = dot > 0 && name.length() - dot <= 12 ? name.substring(dot) : "";
            name = name.substring(0, name.offsetByCodePoints(0, 85)) + extension;
        }
        return name;
    }

    @PluginMethod
    public void mediaFoldersInfo(PluginCall call) {
        JSObject result = new JSObject();
        if (android.os.Build.VERSION.SDK_INT < 29) { result.put("supported", false); call.resolve(result); return; }
        String uid = call.getString("uid", "");
        if (!mediaOwnerCurrent(uid)) { call.reject("Sesión modificada o aún no vinculada a Android."); return; }
        android.content.ContentResolver resolver = getContext().getContentResolver();
        android.net.Uri collection = android.provider.MediaStore.Downloads.getContentUri(android.provider.MediaStore.VOLUME_EXTERNAL_PRIMARY);
        org.json.JSONArray rows = new org.json.JSONArray();
        for (String folder : KLK_MEDIA_FOLDERS) {
            JSObject info = new JSObject(); info.put("name", folder);
            try (android.database.Cursor cursor = resolver.query(collection,
                    new String[]{android.provider.MediaStore.MediaColumns.SIZE},
                    android.provider.MediaStore.MediaColumns.RELATIVE_PATH + "=? AND owner_package_name=? AND " +
                    android.provider.MediaStore.MediaColumns.IS_PENDING + "=0",
                    new String[]{mediaPath(folder), getContext().getPackageName()}, null)) {
                if (cursor == null) throw new java.io.IOException();
                long count = 0, total = 0;
                boolean known = true;
                while (cursor.moveToNext()) {
                    count++;
                    if (cursor.isNull(0) || cursor.getLong(0) < 0 || Long.MAX_VALUE - total < cursor.getLong(0)) known = false;
                    else total += cursor.getLong(0);
                }
                info.put("count", count);
                if (known) info.put("sizeBytes", total);
            } catch (Exception ignored) { /* Missing measurements are not reported as zero. */ }
            rows.put(info);
        }
        synchronized (KlkIncomingCallService.class) {
            if (!mediaOwnerCurrent(uid)) { call.reject("Sesión modificada."); return; }
            result.put("supported", true); result.put("folders", rows); call.resolve(result);
        }
    }

    @PluginMethod
    public void exportKlkMedia(PluginCall call) {
        if (android.os.Build.VERSION.SDK_INT < 29) { call.reject("KLK Media requiere Android 10 o posterior."); return; }
        android.net.Uri created = null;
        byte[] data = null;
        android.content.ContentResolver resolver = getContext().getContentResolver();
        try {
            String uid = call.getString("uid", ""), encoded = call.getString("base64");
            String mime = call.getString("mimeType", "application/octet-stream").toLowerCase(java.util.Locale.ROOT);
            Integer requestedSize = call.getInt("sizeBytes");
            if (!mediaOwnerCurrent(uid)) throw new SecurityException("Sesión modificada o aún no vinculada a Android.");
            if (encoded == null || encoded.length() > ((KLK_MEDIA_MAX + 2L) / 3L) * 4L ||
                    requestedSize == null || requestedSize < 1 || requestedSize > KLK_MEDIA_MAX ||
                    !mime.matches("[a-z0-9][a-z0-9!#$&^_.+-]{0,79}/[a-z0-9][a-z0-9!#$&^_.+-]{0,79}"))
                throw new IllegalArgumentException("Archivo inválido o demasiado grande.");
            data = android.util.Base64.decode(encoded, android.util.Base64.NO_WRAP);
            if (data.length != requestedSize) throw new IllegalArgumentException("Tamaño de archivo inválido.");
            String folder = mediaFolder(mime, Boolean.TRUE.equals(call.getBoolean("sticker", false)));
            android.content.ContentValues values = new android.content.ContentValues();
            values.put(android.provider.MediaStore.MediaColumns.DISPLAY_NAME, mediaFilename(call.getString("name")));
            values.put(android.provider.MediaStore.MediaColumns.MIME_TYPE, mime);
            values.put(android.provider.MediaStore.MediaColumns.RELATIVE_PATH, mediaPath(folder));
            values.put(android.provider.MediaStore.MediaColumns.IS_PENDING, 1);
            android.net.Uri collection = android.provider.MediaStore.Downloads.getContentUri(android.provider.MediaStore.VOLUME_EXTERNAL_PRIMARY);
            synchronized (KlkIncomingCallService.class) {
                if (!mediaOwnerCurrent(uid)) throw new SecurityException("Sesión modificada.");
                created = resolver.insert(collection, values);
            }
            if (created == null) throw new java.io.IOException("No se pudo crear el archivo.");
            byte[] expected = java.security.MessageDigest.getInstance("SHA-256").digest(data);
            try (java.io.OutputStream out = resolver.openOutputStream(created, "w")) {
                if (out == null) throw new java.io.IOException();
                out.write(data); out.flush();
            }
            java.security.MessageDigest stored = java.security.MessageDigest.getInstance("SHA-256");
            long total = 0;
            byte[] buffer = new byte[8192];
            try (java.io.InputStream in = resolver.openInputStream(created)) {
                if (in == null) throw new java.io.IOException();
                int n;
                while ((n = in.read(buffer)) != -1) {
                    if (n == 0 || (total += n) > data.length) throw new java.io.IOException();
                    stored.update(buffer, 0, n);
                }
            } finally { java.util.Arrays.fill(buffer, (byte) 0); }
            if (total != data.length || !java.security.MessageDigest.isEqual(expected, stored.digest()))
                throw new java.io.IOException("Verificación de archivo fallida.");
            synchronized (KlkIncomingCallService.class) {
                if (!mediaOwnerCurrent(uid)) throw new SecurityException("Sesión modificada.");
                android.content.ContentValues publish = new android.content.ContentValues();
                publish.put(android.provider.MediaStore.MediaColumns.IS_PENDING, 0);
                if (resolver.update(created, publish, null, null) != 1) throw new java.io.IOException("No se pudo publicar el archivo.");
                JSObject result = new JSObject(); result.put("saved", true); result.put("verified", true);
                result.put("folder", folder); result.put("sizeBytes", total); call.resolve(result);
            }
        } catch (Exception error) {
            if (created != null) try { resolver.delete(created, null, null); } catch (Exception ignored) {}
            call.reject(error instanceof SecurityException ? "Sesión modificada o no vinculada a Android." : "No se pudo guardar y verificar el archivo en KLK Media.");
        } finally { if (data != null) java.util.Arrays.fill(data, (byte) 0); }
    }

    @PluginMethod
    public void openKlkMediaDownloads(PluginCall call) {
        String uid = call.getString("uid", "");
        Activity activity = getActivity();
        if (activity == null || !mediaOwnerCurrent(uid)) { call.reject("Sesión no disponible."); return; }
        activity.runOnUiThread(() -> {
            try {
                if (!mediaOwnerCurrent(uid)) throw new SecurityException();
                activity.startActivity(new android.content.Intent(android.app.DownloadManager.ACTION_VIEW_DOWNLOADS));
                JSObject result = new JSObject(); result.put("opened", true); call.resolve(result);
            } catch (Exception error) { call.reject("Abre Archivos > Descargas > KLK Media."); }
        });
    }

}
