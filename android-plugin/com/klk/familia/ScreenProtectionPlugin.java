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
    private static boolean isEncryptedBackupEnvelope(org.json.JSONObject envelope) {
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

    @PluginMethod
    public void writeScheduledBackup(PluginCall call) {
        android.net.Uri created = null;
        android.content.ContentResolver resolver = getContext().getContentResolver();
        try {
            String raw = call.getString("content"), name = call.getString("name"), folder = call.getString("folder");
            if (raw == null || raw.length() > 30 * 1024 * 1024 || name == null || folder == null) throw new IllegalArgumentException();
            org.json.JSONObject e = new org.json.JSONObject(raw);
            if (!isEncryptedBackupEnvelope(e) || !isScheduledBackupFilename(name, e.optString("format"))) throw new IllegalArgumentException();
            android.net.Uri tree = android.net.Uri.parse(folder);
            boolean allowed = false;
            for (android.content.UriPermission permission : resolver.getPersistedUriPermissions()) {
                if (permission.getUri().equals(tree) && permission.isReadPermission() && permission.isWritePermission()) { allowed = true; break; }
            }
            if (!allowed || !android.provider.DocumentsContract.isTreeUri(tree)) throw new IllegalArgumentException("Carpeta no autorizada.");
            android.net.Uri parent = android.provider.DocumentsContract.buildDocumentUriUsingTree(tree, android.provider.DocumentsContract.getTreeDocumentId(tree));
            created = android.provider.DocumentsContract.createDocument(resolver, parent, "application/json", name);
            if (created == null) throw new java.io.IOException();
            byte[] expected = raw.getBytes(java.nio.charset.StandardCharsets.UTF_8);
            if (expected.length > 30 * 1024 * 1024) throw new IllegalArgumentException();
            byte[] expectedHash = java.security.MessageDigest.getInstance("SHA-256").digest(expected);
            try (java.io.OutputStream out = resolver.openOutputStream(created, "w")) {
                if (out == null) throw new java.io.IOException();
                out.write(expected);
                out.flush();
            }
            // Re-open the newly-created document after closing the output stream.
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
            }
            if (total != expected.length || !java.security.MessageDigest.isEqual(expectedHash, stored.digest())) {
                throw new java.io.IOException("Backup readback mismatch");
            }
            JSObject response = new JSObject(); response.put("saved", true); response.put("verified", true); response.put("sizeBytes", total); call.resolve(response);
        } catch (Exception error) {
            if (created != null) try { android.provider.DocumentsContract.deleteDocument(resolver, created); } catch (Exception ignored) {}
            call.reject("No se pudo guardar la copia automática. Revisa el permiso y el espacio de la carpeta.");
        }
    }

}
