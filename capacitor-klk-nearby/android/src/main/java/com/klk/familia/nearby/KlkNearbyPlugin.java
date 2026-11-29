package com.klk.familia.nearby;

import android.Manifest;
import android.content.Context;
import android.content.pm.PackageManager;
import android.os.Build;
import android.util.Base64;

import androidx.core.content.ContextCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.google.android.gms.nearby.Nearby;
import com.google.android.gms.nearby.connection.AdvertisingOptions;
import com.google.android.gms.nearby.connection.ConnectionInfo;
import com.google.android.gms.nearby.connection.ConnectionLifecycleCallback;
import com.google.android.gms.nearby.connection.ConnectionResolution;
import com.google.android.gms.nearby.connection.ConnectionsClient;
import com.google.android.gms.nearby.connection.DiscoveredEndpointInfo;
import com.google.android.gms.nearby.connection.DiscoveryOptions;
import com.google.android.gms.nearby.connection.EndpointDiscoveryCallback;
import com.google.android.gms.nearby.connection.Payload;
import com.google.android.gms.nearby.connection.PayloadCallback;
import com.google.android.gms.nearby.connection.PayloadTransferUpdate;
import com.google.android.gms.nearby.connection.Strategy;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Collections;
import java.util.HashSet;
import java.util.Set;
import java.util.UUID;

@CapacitorPlugin(
    name = "KlkNearby",
    permissions = {
        @Permission(alias = "nearbyBluetooth", strings = {
            Manifest.permission.BLUETOOTH_ADVERTISE,
            Manifest.permission.BLUETOOTH_CONNECT,
            Manifest.permission.BLUETOOTH_SCAN
        }),
        @Permission(alias = "nearbyWifi", strings = { Manifest.permission.NEARBY_WIFI_DEVICES }),
        @Permission(alias = "legacyLocation", strings = { Manifest.permission.ACCESS_FINE_LOCATION })
    }
)
public class KlkNearbyPlugin extends Plugin {
    private static final String SERVICE_ID = "com.klk.familia.offline";
    private static final String PREFS = "klk-nearby";
    private static final String UID_KEY = "active_uid";
    private static final String DEVICE_KEY = "device_id";
    private static final Strategy STRATEGY = Strategy.P2P_CLUSTER;

    private ConnectionsClient client;
    private String uid = "";
    private String deviceId = "";
    private String endpointName = "";
    private boolean running = false;
    private final Set<String> connected = Collections.synchronizedSet(new HashSet<>());
    private final Set<String> known = Collections.synchronizedSet(new HashSet<>());

    private final PayloadCallback payloadCallback = new PayloadCallback() {
        @Override public void onPayloadReceived(String endpointId, Payload payload) {
            if (payload.getType() != Payload.Type.BYTES || payload.asBytes() == null) return;
            JSObject event = new JSObject();
            event.put("endpointId", endpointId);
            event.put("data", new String(payload.asBytes(), StandardCharsets.UTF_8));
            notifyListeners("payload", event);
        }
        @Override public void onPayloadTransferUpdate(String endpointId, PayloadTransferUpdate update) { }
    };

    private final ConnectionLifecycleCallback lifecycle = new ConnectionLifecycleCallback() {
        @Override public void onConnectionInitiated(String endpointId, ConnectionInfo info) {
            // Both KLK devices use the same isolated service ID. The payload itself
            // is still validated against the signed-in user and conversation in JS.
            client.acceptConnection(endpointId, payloadCallback);
        }
        @Override public void onConnectionResult(String endpointId, ConnectionResolution result) {
            if (result.getStatus().isSuccess()) {
                connected.add(endpointId);
                JSObject event = new JSObject(); event.put("endpointId", endpointId);
                notifyListeners("connected", event);
            } else {
                connected.remove(endpointId);
                known.remove(endpointId);
                emitDisconnected(endpointId);
            }
        }
        @Override public void onDisconnected(String endpointId) {
            connected.remove(endpointId);
            known.remove(endpointId);
            emitDisconnected(endpointId);
        }
    };

    private final EndpointDiscoveryCallback discovery = new EndpointDiscoveryCallback() {
        @Override public void onEndpointFound(String endpointId, DiscoveredEndpointInfo info) {
            if (!running || connected.contains(endpointId) || !known.add(endpointId)) return;
            // Deterministic tie-break: only one device requests the connection.
            if (endpointName.compareTo(info.getEndpointName()) < 0) {
                client.requestConnection(endpointName, endpointId, lifecycle)
                    .addOnFailureListener(error -> { known.remove(endpointId); emitError(error); });
            }
        }
        @Override public void onEndpointLost(String endpointId) { known.remove(endpointId); }
    };

    @Override public void load() {
        super.load();
        client = Nearby.getConnectionsClient(getContext());
        android.content.SharedPreferences prefs = getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        uid = prefs.getString(UID_KEY, "");
        deviceId = prefs.getString(DEVICE_KEY, "");
        if (deviceId.isEmpty()) { deviceId = UUID.randomUUID().toString(); prefs.edit().putString(DEVICE_KEY, deviceId).apply(); }
    }

    @PluginMethod public void start(PluginCall call) {
        String requestedUid = call.getString("uid", "");
        if (requestedUid == null || requestedUid.isEmpty()) {
            call.reject("Falta la identidad KLK para iniciar el puente."); return;
        }
        uid = requestedUid;
        getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(UID_KEY, uid).apply();
        endpointName = endpointNameFor(uid, deviceId);
        if (hasPermissions()) { startTransport(call); return; }
        if (Build.VERSION.SDK_INT >= 33) {
            requestPermissionForAliases(new String[] { "nearbyBluetooth", "nearbyWifi" }, call, "permissionsResult");
        } else if (Build.VERSION.SDK_INT >= 31 && Build.VERSION.SDK_INT < 33) {
            requestPermissionForAliases(new String[] { "nearbyBluetooth", "legacyLocation" }, call, "permissionsResult");
        } else if (Build.VERSION.SDK_INT >= 31) {
            requestPermissionForAlias("nearbyBluetooth", call, "permissionsResult");
        } else {
            requestPermissionForAlias("legacyLocation", call, "permissionsResult");
        }
    }

    @PermissionCallback private void permissionsResult(PluginCall call) {
        if (hasPermissions()) startTransport(call);
        else call.reject("Permite Dispositivos cercanos para activar KLK Puente.");
    }

    @PluginMethod public void stop(PluginCall call) {
        getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().remove(UID_KEY).apply();
        uid = ""; endpointName = "";
        stopTransport();
        call.resolve();
    }

    @PluginMethod public void send(PluginCall call) {
        String endpointId = call.getString("endpointId", "");
        String data = call.getString("data", "");
        if (endpointId == null || endpointId.isEmpty() || data == null || data.isEmpty()) {
            call.reject("Faltan los datos del mensaje o el destino."); return;
        }
        if (!connected.contains(endpointId)) { call.reject("El contacto KLK no está conectado cerca."); return; }
        byte[] bytes = data.getBytes(StandardCharsets.UTF_8);
        if (bytes.length > 1024 * 1024) { call.reject("El mensaje supera el tamaño permitido."); return; }
        client.sendPayload(endpointId, Payload.fromBytes(bytes))
            .addOnSuccessListener(unused -> call.resolve())
            .addOnFailureListener(error -> call.reject(error.getMessage(), error));
    }

    @PluginMethod public void getConnectedEndpoints(PluginCall call) {
        JSObject result = new JSObject();
        synchronized (connected) {
            result.put("endpointIds", new org.json.JSONArray(connected));
        }
        call.resolve(result);
    }

    @Override protected void handleOnResume() {
        super.handleOnResume();
        if (!uid.isEmpty() && hasPermissions()) startTransport(null);
    }

    @Override protected void handleOnPause() {
        stopTransport();
        super.handleOnPause();
    }

    @Override protected void handleOnDestroy() {
        stopTransport();
        super.handleOnDestroy();
    }

    private boolean hasPermissions() {
        Context context = getContext();
        if (Build.VERSION.SDK_INT >= 31 && (
            ContextCompat.checkSelfPermission(context, Manifest.permission.BLUETOOTH_ADVERTISE) != PackageManager.PERMISSION_GRANTED ||
            ContextCompat.checkSelfPermission(context, Manifest.permission.BLUETOOTH_CONNECT) != PackageManager.PERMISSION_GRANTED ||
            ContextCompat.checkSelfPermission(context, Manifest.permission.BLUETOOTH_SCAN) != PackageManager.PERMISSION_GRANTED)) return false;
        if (Build.VERSION.SDK_INT >= 33 && ContextCompat.checkSelfPermission(context, Manifest.permission.NEARBY_WIFI_DEVICES) != PackageManager.PERMISSION_GRANTED) return false;
        return Build.VERSION.SDK_INT > 32 || ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    private synchronized void startTransport(PluginCall call) {
        if (uid.isEmpty() || !hasPermissions()) {
            if (call != null) call.reject("Faltan permisos para buscar dispositivos KLK cercanos."); return;
        }
        if (running) { if (call != null) call.resolve(); return; }
        if (client == null) client = Nearby.getConnectionsClient(getContext());
        endpointName = endpointNameFor(uid, deviceId);
        running = true;
        AdvertisingOptions advertising = new AdvertisingOptions.Builder().setStrategy(STRATEGY).build();
        DiscoveryOptions discovering = new DiscoveryOptions.Builder().setStrategy(STRATEGY).build();
        com.google.android.gms.tasks.Tasks.whenAll(
            client.startAdvertising(endpointName, SERVICE_ID, lifecycle, advertising),
            client.startDiscovery(SERVICE_ID, discovery, discovering)
        ).addOnSuccessListener(unused -> {
            if (call != null) {
                JSObject result = new JSObject();
                result.put("started", true);
                call.resolve(result);
            }
        }).addOnFailureListener(error -> {
            stopTransport();
            emitError(error);
            if (call != null) call.reject(error.getMessage());
        });
    }

    private synchronized void stopTransport() {
        running = false;
        connected.clear(); known.clear();
        if (client != null) {
            client.stopAdvertising();
            client.stopDiscovery();
            client.stopAllEndpoints();
        }
    }

    private void emitDisconnected(String endpointId) {
        JSObject event = new JSObject(); event.put("endpointId", endpointId);
        notifyListeners("disconnected", event);
    }

    private void emitError(Exception error) {
        JSObject event = new JSObject(); event.put("message", error.getMessage() == null ? "Error de conexión cercana." : error.getMessage());
        notifyListeners("error", event);
    }

    private String endpointNameFor(String value, String device) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest((value + ":" + device).getBytes(StandardCharsets.UTF_8));
            return "klk-" + Base64.encodeToString(digest, Base64.NO_WRAP | Base64.URL_SAFE).substring(0, 12);
        } catch (Exception ignored) { return "klk-peer"; }
    }
}
