package com.klk.familia;

import android.app.Activity;
import android.app.DownloadManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.net.URI;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "KlkUpdate")
public class KlkUpdatePlugin extends Plugin {
    public static class UpdateProvider extends FileProvider {}

    private static final String PREFS = "klk-official-update";
    private static final String APK_TYPE = "application/vnd.android.package-archive";
    // A single worker serializes downloads, verification, cancellation and installation.
    private static final ExecutorService worker = Executors.newSingleThreadExecutor();

    private SharedPreferences prefs() {
        return getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private DownloadManager downloads() {
        return (DownloadManager) getContext().getSystemService(Context.DOWNLOAD_SERVICE);
    }

    private static long version(PackageInfo info) {
        return Build.VERSION.SDK_INT >= 28 ? info.getLongVersionCode() : info.versionCode;
    }

    private int signingFlags() {
        return Build.VERSION.SDK_INT >= 28
            ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES;
    }

    private PackageInfo installed() throws PackageManager.NameNotFoundException {
        return getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), signingFlags());
    }

    private Set<Signature> signers(PackageInfo info) {
        Signature[] signatures = Build.VERSION.SDK_INT >= 28
            ? (info.signingInfo == null ? null : info.signingInfo.getApkContentsSigners())
            : info.signatures;
        return signatures == null ? new HashSet<>() : new HashSet<>(Arrays.asList(signatures));
    }

    private File privateDir() throws Exception {
        File dir = new File(getContext().getCacheDir(), "klk-updates");
        if (!dir.isDirectory() && !dir.mkdirs()) throw new Exception("No hay espacio para la actualización.");
        return dir;
    }

    private File readyFile(long code) throws Exception {
        return new File(privateDir(), "update-" + code + ".apk");
    }

    private File downloadedFile() {
        String name = prefs().getString("filename", "");
        if (!name.matches("klk-update-[0-9]+-[0-9]+\\.apk")) return null;
        File dir = getContext().getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
        return dir == null ? null : new File(dir, name);
    }

    private void removeDownload() {
        long id = prefs().getLong("id", -1);
        if (id != -1) downloads().remove(id);
        File file = downloadedFile();
        if (file != null) file.delete();
    }

    private void discard() throws Exception {
        long code = prefs().getLong("code", 0);
        removeDownload();
        if (code > 0) readyFile(code).delete();
        new File(privateDir(), "verifying.apk").delete();
        prefs().edit().clear().commit();
    }

    private JSObject state(String status, long code, long received, long size) {
        JSObject result = new JSObject();
        result.put("state", status);
        result.put("code", code);
        result.put("received", received);
        result.put("total", size);
        return result;
    }

    private JSObject failed(long code, long size, String message) throws Exception {
        removeDownload();
        readyFile(code).delete();
        new File(privateDir(), "verifying.apk").delete();
        prefs().edit().putString("failure", message).commit();
        JSObject result = state("failed", code, 0, size);
        result.put("message", message);
        return result;
    }

    private URI releaseUri(String value) throws Exception {
        URI uri = new URI(value == null ? "" : value);
        if (!"https".equals(uri.getScheme()) || !"github.com".equals(uri.getHost())
                || uri.getPort() != -1 || uri.getUserInfo() != null
                || uri.getRawQuery() != null || uri.getRawFragment() != null
                || !uri.getRawPath().matches("/cedanoconan-coder/klk-android/releases/download/[A-Za-z0-9._-]+/klk-manin\\.apk")) {
            throw new Exception("El enlace no pertenece a una publicación oficial de KLK.");
        }
        return uri;
    }

    private void verify(File file, long code, long size, String digest) throws Exception {
        if (!file.isFile() || file.length() != size) throw new Exception("La descarga está incompleta.");
        if (!digest.isEmpty()) {
            MessageDigest sha = MessageDigest.getInstance("SHA-256");
            try (FileInputStream input = new FileInputStream(file)) {
                byte[] buffer = new byte[128 * 1024];
                int count;
                while ((count = input.read(buffer)) != -1) sha.update(buffer, 0, count);
            }
            StringBuilder actual = new StringBuilder();
            for (byte b : sha.digest()) actual.append(String.format(Locale.ROOT, "%02x", b & 255));
            if (!digest.equals(actual.toString())) throw new Exception("La integridad de la APK no coincide.");
        }
        PackageInfo current = installed();
        PackageInfo candidate = getContext().getPackageManager().getPackageArchiveInfo(file.getAbsolutePath(), signingFlags());
        if (candidate == null || !current.packageName.equals(candidate.packageName)
                || version(candidate) != code || code <= version(current)) {
            throw new Exception("La APK no corresponde a una versión nueva de KLK.");
        }
        Set<Signature> trusted = signers(current);
        if (trusted.isEmpty() || !trusted.equals(signers(candidate))) {
            throw new Exception("La firma de seguridad de la APK no coincide.");
        }
    }

    private JSObject currentState() throws Exception {
        SharedPreferences p = prefs();
        long code = p.getLong("code", 0);
        long size = p.getLong("size", 0);
        if (code == 0) return state("idle", 0, 0, 0);
        if (code <= version(installed())) {
            discard();
            return state("idle", 0, 0, 0);
        }
        String failure = p.getString("failure", "");
        if (!failure.isEmpty()) {
            JSObject result = state("failed", code, 0, size);
            result.put("message", failure);
            return result;
        }
        File ready = readyFile(code);
        if (ready.isFile() && ready.length() == size) return state("ready", code, size, size);
        long id = p.getLong("id", -1);
        try (Cursor cursor = downloads().query(new DownloadManager.Query().setFilterById(id))) {
            if (cursor == null || !cursor.moveToFirst()) return failed(code, size, "La descarga ya no está disponible. Inténtalo de nuevo.");
            int status = cursor.getInt(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS));
            long received = cursor.getLong(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR));
            if (status == DownloadManager.STATUS_FAILED) return failed(code, size, "No se pudo descargar la actualización. Inténtalo de nuevo.");
            if (status != DownloadManager.STATUS_SUCCESSFUL) {
                return state(status == DownloadManager.STATUS_PAUSED ? "paused" : "downloading", code, received, size);
            }
        }
        // DownloadManager writes outside the internal cache. Move through a bounded copy
        // into private storage before checking the exact bytes and exposing them to Android.
        File source = downloadedFile();
        File temporary = new File(privateDir(), "verifying.apk");
        try {
            if (source == null || !source.isFile() || source.length() != size)
                throw new Exception("La descarga está incompleta.");
            try (FileInputStream input = new FileInputStream(source);
                 FileOutputStream output = new FileOutputStream(temporary)) {
                byte[] buffer = new byte[128 * 1024];
                long copied = 0;
                int count;
                while ((count = input.read(buffer)) != -1) {
                    copied += count;
                    if (copied > size) throw new Exception("La descarga tiene un tamaño inesperado.");
                    output.write(buffer, 0, count);
                }
            }
            verify(temporary, code, size, p.getString("digest", ""));
            if (!temporary.renameTo(ready)) throw new Exception("No se pudo guardar la actualización.");
            removeDownload();
            return state("ready", code, size, size);
        } catch (Exception error) {
            return failed(code, size, "No se pudo verificar la APK oficial. Comprueba el espacio disponible e inténtalo de nuevo.");
        } finally {
            temporary.delete();
        }
    }

    @PluginMethod
    public void status(PluginCall call) {
        worker.execute(() -> {
            try { call.resolve(currentState()); }
            catch (Exception error) { call.reject("No se pudo consultar la actualización."); }
        });
    }

    @PluginMethod
    public void download(PluginCall call) {
        worker.execute(() -> {
            try {
                long code = call.getData().optLong("code", 0);
                long size = call.getData().optLong("size", 0);
                URI uri = releaseUri(call.getString("url"));
                String digest = call.getString("digest", "");
                if (!digest.isEmpty() && !digest.matches("[0-9a-f]{64}"))
                    throw new Exception("Huella de la APK inválida.");
                if (code <= version(installed()) || code > 2100000000L || size <= 0)
                    throw new Exception("La versión o el tamaño de la APK no es válido.");
                JSObject existing = currentState();
                String status = existing.optString("state");
                if (!"idle".equals(status) && !"failed".equals(status)) {
                    call.resolve(existing);
                    return;
                }
                discard();
                String filename = "klk-update-" + code + "-" + System.currentTimeMillis() + ".apk";
                DownloadManager.Request request = new DownloadManager.Request(Uri.parse(uri.toASCIIString()));
                request.setTitle("Actualización de KLK Familia");
                request.setDescription("Descargando versión oficial");
                request.setMimeType(APK_TYPE);
                request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE);
                request.setDestinationInExternalFilesDir(getContext(), Environment.DIRECTORY_DOWNLOADS, filename);
                long id = downloads().enqueue(request);
                if (!prefs().edit().putLong("id", id).putLong("code", code).putLong("size", size)
                        .putString("filename", filename).putString("digest", digest).commit()) {
                    downloads().remove(id);
                    throw new Exception("No se pudo registrar la descarga.");
                }
                call.resolve(state("downloading", code, 0, size));
            } catch (Exception error) { call.reject("No se pudo iniciar la descarga oficial. Inténtalo de nuevo."); }
        });
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        worker.execute(() -> {
            try {
                discard();
                call.resolve(state("idle", 0, 0, 0));
            } catch (Exception error) { call.reject("No se pudo cancelar la descarga."); }
        });
    }

    @PluginMethod
    public void install(PluginCall call) {
        worker.execute(() -> {
            try {
                JSObject status = currentState();
                if (!"ready".equals(status.optString("state"))) {
                    call.resolve(status);
                    return;
                }
                long code = prefs().getLong("code", 0);
                long size = prefs().getLong("size", 0);
                File file = readyFile(code);
                try { verify(file, code, size, prefs().getString("digest", "")); }
                catch (Exception error) {
                    call.resolve(failed(code, size, "La APK ya no supera la verificación de seguridad. Descárgala de nuevo."));
                    return;
                }
                Activity activity = getActivity();
                if (activity == null) { call.reject("Abre KLK para instalar la actualización."); return; }
                activity.runOnUiThread(() -> {
                    try {
                        if (!activity.hasWindowFocus()) { call.reject("Abre KLK para instalar la actualización."); return; }
                        JSObject result = state("ready", code, size, size);
                        if (Build.VERSION.SDK_INT >= 26 && !getContext().getPackageManager().canRequestPackageInstalls()) {
                            Intent settings = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                                Uri.parse("package:" + getContext().getPackageName()));
                            activity.startActivity(settings);
                            result.put("permissionRequired", true);
                        } else {
                            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".klkupdate", file);
                            Intent installer = new Intent(Intent.ACTION_VIEW);
                            installer.setDataAndType(uri, APK_TYPE);
                            installer.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                            activity.startActivity(installer);
                            result.put("installerOpened", true);
                        }
                        call.resolve(result);
                    } catch (Exception error) { call.reject("Android no pudo abrir el instalador. Inténtalo de nuevo."); }
                });
            } catch (Exception error) { call.reject("No se pudo preparar la instalación."); }
        });
    }
}
