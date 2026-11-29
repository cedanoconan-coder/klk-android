package com.klk.familia;

import android.Manifest;
import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.PermissionCallback;
import com.getcapacitor.annotation.Permission;
import com.google.android.gms.nearby.Nearby;
import com.google.android.gms.nearby.connection.ConnectionInfo;
import com.google.android.gms.nearby.connection.ConnectionLifecycleCallback;
import com.google.android.gms.nearby.connection.ConnectionResolution;
import com.google.android.gms.nearby.connection.ConnectionsClient;
import com.google.android.gms.nearby.connection.ConnectionsStatusCodes;
import com.google.android.gms.nearby.connection.DiscoveredEndpointInfo;
import com.google.android.gms.nearby.connection.EndpointDiscoveryCallback;
import com.google.android.gms.nearby.connection.Payload;
import com.google.android.gms.nearby.connection.PayloadCallback;
import com.google.android.gms.nearby.connection.PayloadTransferUpdate;
import com.google.android.gms.nearby.connection.Strategy;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

@CapacitorPlugin(
    name = "KlkNearby",
    permissions = {
        @Permission(alias = "legacyLocation", strings = {
            Manifest.permission.ACCESS_FINE_LOCATION,
            Manifest.permission.ACCESS_COARSE_LOCATION
        }),
        @Permission(alias = "nearbyBluetooth", strings = {
            Manifest.permission.BLUETOOTH_ADVERTISE,
            Manifest.permission.BLUETOOTH_CONNECT,
            Manifest.permission.BLUETOOTH_SCAN
        }),
        @Permission(alias = "nearbyWifi", strings = {
            Manifest.permission.NEARBY_WIFI_DEVICES
        })
    }
)
public final class KlkNearbyPlugin extends Plugin {
    private static final String SERVICE_ID = "com.klk.familia.messages";
    private static final Strategy STRATEGY = Strategy.P2P_CLUSTER;
    private final Set<String> connected = Collections.newSetFromMap(new ConcurrentHashMap<>());
    private final Set<String> connecting = Collections.newSetFromMap(new ConcurrentHashMap<>());
    private ConnectionsClient client;
    private boolean running = false;

    private final PayloadCallback payloadCallback = new PayloadCallback() {
        @Override public void onPayloadReceived(String endpointId, Payload payload) {
            if (payload.getType() != Payload.Type.BYTES || payload.asBytes() == null) return;
            String text = new String(payload.asBytes(), StandardCharsets.UTF_8);
            JSObject event = new JSObject();
            event.put("endpointId", endpointId);
            event.put("text", text);
            notifyListeners("payload", event);
        }
        @Override public void onPayloadTransferUpdate(String endpointId, PayloadTransferUpdate update) {}
    };

    private final ConnectionLifecycleCallback lifecycle = new ConnectionLifecycleCallback() {
        @Override public void onConnectionInitiated(String endpointId, ConnectionInfo info) {
            client.acceptConnection(endpointId, payloadCallback);
        }
        @Override public void onConnectionResult(String endpointId, ConnectionResolution result) {
            connecting.remove(endpointId);
            if (result.getStatus().getStatusCode() == ConnectionsStatusCodes.STATUS_OK) {
                connected.add(endpointId);
                JSObject event = new JSObject(); event.put("endpointId", endpointId); event.put("connected", true);
                notifyListeners("connection", event);
            } else {
                JSObject event = new JSObject(); event.put("endpointId", endpointId); event.put("connected", false);
                event.put("status", result.getStatus().getStatusCode()); notifyListeners("connection", event);
            }
        }
        @Override public void onDisconnected(String endpointId) {
            connected.remove(endpointId); connecting.remove(endpointId);
            JSObject event = new JSObject(); event.put("endpointId", endpointId); event.put("connected", false);
            notifyListeners("connection", event);
        }
    };

    private final EndpointDiscoveryCallback discovery = new EndpointDiscoveryCallback() {
        @Override public void onEndpointFound(String endpointId, DiscoveredEndpointInfo info) {
            if (connected.contains(endpointId) || !connecting.add(endpointId)) return;
            client.requestConnection("KLK Familia", endpointId, lifecycle)
                .addOnFailureListener(error -> connecting.remove(endpointId));
        }
        @Override public void onEndpointLost(String endpointId) {}
    };

    @PluginMethod public void start(PluginCall call) {
        String[] aliases = requiredPermissionAliases();
        if (!hasRequiredPermissions(aliases)) {
            requestPermissionForAliases(aliases, call, "permissionResult");
            return;
        }
        begin(call);
    }

    @PermissionCallback private void permissionResult(PluginCall call) {
        if (!hasRequiredPermissions(requiredPermissionAliases())) { call.reject("Se necesitan permisos de dispositivos cercanos para activar KLK Puente."); return; }
        begin(call);
    }

    private String[] requiredPermissionAliases() {
        if (Build.VERSION.SDK_INT >= 33) return new String[] {"nearbyBluetooth", "nearbyWifi"};
        if (Build.VERSION.SDK_INT >= 31) return new String[] {"nearbyBluetooth"};
        return new String[] {"legacyLocation"};
    }

    private boolean hasRequiredPermissions(String[] aliases) {
        for (String alias : aliases) if (getPermissionState(alias) != com.getcapacitor.PermissionState.GRANTED) return false;
        return true;
    }

    private void begin(PluginCall call) {
        if (running) { JSObject result = new JSObject(); result.put("running", true); call.resolve(result); return; }
        client = Nearby.getConnectionsClient(getContext());
        running = true;
        client.startAdvertising("KLK Familia", SERVICE_ID, lifecycle,
            new com.google.android.gms.nearby.connection.AdvertisingOptions.Builder().setStrategy(STRATEGY).build())
            .addOnFailureListener(error -> emitError("advertise", error));
        client.startDiscovery(SERVICE_ID, discovery,
            new com.google.android.gms.nearby.connection.DiscoveryOptions.Builder().setStrategy(STRATEGY).build())
            .addOnFailureListener(error -> emitError("discover", error));
        JSObject result = new JSObject(); result.put("running", true); call.resolve(result);
    }

    @PluginMethod public void send(PluginCall call) {
        String endpointId = call.getString("endpointId");
        String text = call.getString("text");
        if (client == null || endpointId == null || text == null || !connected.contains(endpointId)) {
            call.reject("El dispositivo cercano no está conectado."); return;
        }
        client.sendPayload(endpointId, Payload.fromBytes(text.getBytes(StandardCharsets.UTF_8)))
            .addOnSuccessListener(unused -> call.resolve())
            .addOnFailureListener(error -> call.reject("No se pudo entregar el mensaje cercano.", error));
    }

    @PluginMethod public void stop(PluginCall call) {
        if (client != null) {
            client.stopAdvertising(); client.stopDiscovery(); client.stopAllEndpoints();
        }
        connected.clear(); connecting.clear(); running = false; client = null; call.resolve();
    }

    private void emitError(String stage, Exception error) {
        JSObject event = new JSObject(); event.put("stage", stage); event.put("message", error.getMessage());
        notifyListeners("error", event);
    }

    @Override protected void handleOnDestroy() {
        if (client != null) { client.stopAdvertising(); client.stopDiscovery(); client.stopAllEndpoints(); }
        running = false; super.handleOnDestroy();
    }
}
