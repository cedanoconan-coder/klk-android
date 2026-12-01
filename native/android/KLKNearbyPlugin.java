package com.klk.familia;

import android.Manifest;
import android.app.AlertDialog;
import android.os.Build;

import androidx.core.content.ContextCompat;
import android.content.pm.PackageManager;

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
import com.google.android.gms.nearby.connection.ConnectionsStatusCodes;
import com.google.android.gms.nearby.connection.DiscoveredEndpointInfo;
import com.google.android.gms.nearby.connection.DiscoveryOptions;
import com.google.android.gms.nearby.connection.EndpointDiscoveryCallback;
import com.google.android.gms.nearby.connection.Payload;
import com.google.android.gms.nearby.connection.PayloadCallback;
import com.google.android.gms.nearby.connection.PayloadTransferUpdate;
import com.google.android.gms.nearby.connection.Strategy;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;

@CapacitorPlugin(name = "KLKNearby", permissions = {
    @Permission(alias = "location", strings = {
        Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.ACCESS_FINE_LOCATION
    }),
    @Permission(alias = "bluetooth", strings = {
        Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_CONNECT,
        Manifest.permission.BLUETOOTH_ADVERTISE
    }),
    @Permission(alias = "nearbyWifi", strings = { Manifest.permission.NEARBY_WIFI_DEVICES })
})
public class KLKNearbyPlugin extends Plugin {
    private static final String SERVICE_ID = "com.klk.familia";
    private static final Strategy STRATEGY = Strategy.P2P_CLUSTER;
    private static final int MAX_PACKET_BYTES = 16 * 1024;
    private ConnectionsClient connections;
    private String selfUid = null;
    private boolean running = false;
    private boolean starting = false;
    private long generation = 0;
    private final android.os.Handler retryHandler = new android.os.Handler(android.os.Looper.getMainLooper());
    private final Map<String, String> discovered = new HashMap<>();
    private final java.util.Set<String> requesting = new java.util.HashSet<>();
    private final java.util.Set<String> declined = new java.util.HashSet<>();
    private final java.util.Set<String> requestedPeers = new java.util.HashSet<>();

    private final Runnable retryConnections = new Runnable() {
        @Override public void run() {
            if (!running || selfUid == null) return;
            for (Map.Entry<String, String> entry : new HashMap<>(discovered).entrySet()) {
                requestPeer(entry.getKey(), entry.getValue());
            }
            retryHandler.postDelayed(this, 5000);
        }
    };

    private void requestPeer(String endpointId, String peer) {
        if (selfUid == null || declined.contains(peer)
            || endpointByPeer.containsKey(peer) || pendingPeer.containsValue(peer)
            || !requesting.add(endpointId)) return;
        client().requestConnection(selfUid, endpointId, lifecycle)
            .addOnFailureListener(ex -> {
                requesting.remove(endpointId);
                error("requestConnection", ex);
            });
    }
    private final Map<String, String> pendingPeer = new HashMap<>();
    private final Map<String, String> peerByEndpoint = new HashMap<>();
    private final Map<String, String> endpointByPeer = new HashMap<>();

    private ConnectionsClient client() {
        if (connections == null) connections = Nearby.getConnectionsClient(getContext());
        return connections;
    }

    private boolean has(String permission) {
        return ContextCompat.checkSelfPermission(getContext(), permission) == PackageManager.PERMISSION_GRANTED;
    }

    private String[] missingAliases() {
        ArrayList<String> missing = new ArrayList<>();
        if (Build.VERSION.SDK_INT >= 31) {
            if (!has(Manifest.permission.BLUETOOTH_SCAN)
                || !has(Manifest.permission.BLUETOOTH_CONNECT)
                || !has(Manifest.permission.BLUETOOTH_ADVERTISE)) missing.add("bluetooth");
            if (Build.VERSION.SDK_INT >= 33 && !has(Manifest.permission.NEARBY_WIFI_DEVICES)) missing.add("nearbyWifi");
            if (Build.VERSION.SDK_INT <= 32 && !has(Manifest.permission.ACCESS_FINE_LOCATION)) missing.add("location");
        } else if (Build.VERSION.SDK_INT >= 29) {
            if (!has(Manifest.permission.ACCESS_FINE_LOCATION)) missing.add("location");
        } else {
            if (!has(Manifest.permission.ACCESS_COARSE_LOCATION)) missing.add("location");
        }
        return missing.toArray(new String[0]);
    }

    @PluginMethod
    public void start(PluginCall call) {
        String uid = call.getString("uid");
        if (uid == null || !uid.matches("[A-Za-z0-9_-]{6,128}")) {
            call.reject("UID de usuario inválido");
            return;
        }
        if (starting && uid.equals(selfUid)) { call.reject("KLK Puente iniciándose; reintentar"); return; }
        if (running && uid.equals(selfUid)) {
            JSObject data = new JSObject();
            data.put("started", true);
            call.resolve(data);
            return;
        }
        stopInternal();
        selfUid = uid;
        String[] missing = missingAliases();
        if (missing.length != 0) {
            requestPermissionForAliases(missing, call, "permissionsReceived");
            return;
        }
        begin(call);
    }

    @PermissionCallback
    private void permissionsReceived(PluginCall call) {
        if (missingAliases().length != 0) {
            call.reject("Permisos Bluetooth, Wi-Fi cercano o ubicación denegados");
        } else {
            begin(call);
        }
    }

    private void error(String operation, Exception ex) {
        JSObject value = new JSObject();
        value.put("operation", operation);
        value.put("message", ex.getMessage() == null ? ex.toString() : ex.getMessage());
        notifyListeners("bridgeError", value);
    }

    private void begin(PluginCall call) {
        if (selfUid == null) { call.reject("No hay usuario autenticado"); return; }
        final String uid = selfUid;
        starting = true;
        final long attempt = ++generation;
        AtomicInteger started = new AtomicInteger(0);
        Runnable success = () -> {
            if (attempt != generation) return;
            if (started.incrementAndGet() == 2 && uid.equals(selfUid)) {
                starting = false;
                running = true;
                retryHandler.removeCallbacks(retryConnections);
                retryHandler.postDelayed(retryConnections, 5000);
                JSObject value = new JSObject();
                value.put("started", true);
                call.resolve(value);
            }
        };
        client().startAdvertising(uid, SERVICE_ID, lifecycle,
            new AdvertisingOptions.Builder().setStrategy(STRATEGY).build())
            .addOnSuccessListener(ignored -> success.run())
            .addOnFailureListener(ex -> {
                if (attempt != generation) return;
                error("advertising", ex);
                stopInternal();
                call.reject("No se pudo anunciar KLK Puente: " + ex.getMessage());
            });
        client().startDiscovery(SERVICE_ID, discovery,
            new DiscoveryOptions.Builder().setStrategy(STRATEGY).build())
            .addOnSuccessListener(ignored -> success.run())
            .addOnFailureListener(ex -> {
                if (attempt != generation) return;
                error("discovery", ex);
                stopInternal();
                call.reject("No se pudo buscar teléfonos: " + ex.getMessage());
            });
    }

    private final EndpointDiscoveryCallback discovery = new EndpointDiscoveryCallback() {
        @Override
        public void onEndpointFound(String endpointId, DiscoveredEndpointInfo info) {
            String peer = info.getEndpointName();
            if (selfUid == null || peer == null || !peer.matches("[A-Za-z0-9_-]{6,128}")
                || peer.equals(selfUid)) return;
            // Prefer one initiator, but allow the other device to recover asymmetric discovery.
            discovered.put(endpointId, peer);
            if (requestedPeers.contains(peer)) { requestPeer(endpointId, peer); return; }
            if (selfUid.compareTo(peer) < 0) requestPeer(endpointId, peer);
            else retryHandler.postDelayed(() -> {
                if (running && peer.equals(discovered.get(endpointId))) requestPeer(endpointId, peer);
            }, 3500);
        }

        @Override public void onEndpointLost(String endpointId) { discovered.remove(endpointId); requesting.remove(endpointId); }
    };

    private final ConnectionLifecycleCallback lifecycle = new ConnectionLifecycleCallback() {
        @Override
        public void onConnectionInitiated(String endpointId, ConnectionInfo info) {
            String peer = info.getEndpointName();
            if (selfUid == null || peer == null || !peer.matches("[A-Za-z0-9_-]{6,128}")
                || peer.equals(selfUid)) {
                client().rejectConnection(endpointId);
                return;
            }
            requesting.remove(endpointId);
            if (declined.contains(peer)) { client().rejectConnection(endpointId); return; }
            // Si ambos tocaron Conectar en el chat con este contacto, ya dieron
            // consentimiento explícito: aceptar ese enlace sin repetir el diálogo.
            if (requestedPeers.contains(peer)) {
                pendingPeer.put(endpointId, peer);
                client().acceptConnection(endpointId, receivedPayloads)
                    .addOnFailureListener(ex -> error("acceptConnection", ex));
                return;
            }
            pendingPeer.put(endpointId, peer);
            // Nearby's token authenticates the transport; no messages are exchanged
            // before both people compare the digits and explicitly accept.
            getActivity().runOnUiThread(() -> new AlertDialog.Builder(getActivity())
                .setTitle("KLK Puente: verificar dispositivo")
                .setMessage("Confirma que el código en ambos teléfonos sea igual:\n"
                    + info.getAuthenticationDigits()
                    + "\n\nSolo acepta si reconoces el otro teléfono. Usuario: " + peer)
                .setPositiveButton("Coincide", (dialog, which) ->
                    client().acceptConnection(endpointId, receivedPayloads)
                        .addOnFailureListener(ex -> error("acceptConnection", ex)))
                .setNegativeButton("Rechazar", (dialog, which) -> {
                    declined.add(peer);
                    pendingPeer.remove(endpointId);
                    client().rejectConnection(endpointId);
                })
                .setOnCancelListener(dialog -> {
                    declined.add(peer);
                    pendingPeer.remove(endpointId);
                    client().rejectConnection(endpointId);
                })
                .show());
        }

        @Override
        public void onConnectionResult(String endpointId, ConnectionResolution resolution) {
            requesting.remove(endpointId);
            String peer = pendingPeer.remove(endpointId);
            // Explicit local rejection is tracked by the dialog; transient remote failures can retry.
            if (resolution.getStatus().getStatusCode() == ConnectionsStatusCodes.STATUS_OK
                && peer != null) {
                requestedPeers.remove(peer);
                peerByEndpoint.put(endpointId, peer);
                endpointByPeer.put(peer, endpointId);
                connectionEvent(peer, true);
            } else if (peer != null && !endpointByPeer.containsKey(peer)) {
                connectionEvent(peer, false);
            }
        }

        @Override
        public void onDisconnected(String endpointId) {
            requesting.remove(endpointId);
            pendingPeer.remove(endpointId);
            String peer = peerByEndpoint.remove(endpointId);
            if (peer != null) {
                if (endpointId.equals(endpointByPeer.get(peer))) {
                    endpointByPeer.remove(peer);
                    connectionEvent(peer, false);
                }
            }
        }
    };

    private void connectionEvent(String uid, boolean connected) {
        JSObject event = new JSObject();
        event.put("uid", uid);
        event.put("connected", connected);
        notifyListeners("connection", event);
    }

    private final PayloadCallback receivedPayloads = new PayloadCallback() {
        @Override
        public void onPayloadReceived(String endpointId, Payload payload) {
            String peer = peerByEndpoint.get(endpointId);
            // Nearby puede entregar bytes justo antes del callback onConnectionResult.
            if (peer == null) peer = pendingPeer.get(endpointId);
            if (peer == null || payload.getType() != Payload.Type.BYTES) return;
            byte[] bytes = payload.asBytes();
            if (bytes == null || bytes.length == 0 || bytes.length > MAX_PACKET_BYTES) return;
            JSObject value = new JSObject();
            value.put("uid", peer);
            value.put("packet", new String(bytes, StandardCharsets.UTF_8));
            notifyListeners("packet", value);
        }
        @Override public void onPayloadTransferUpdate(String endpointId, PayloadTransferUpdate update) { }
    };

    @PluginMethod
    public void connectPeer(PluginCall call) {
        String peer = call.getString("uid");
        if (selfUid == null || peer == null || !peer.matches("[A-Za-z0-9_-]{6,128}") || peer.equals(selfUid)) {
            call.reject("Identificador de contacto inválido");
            return;
        }
        if (!running) {
            call.reject("KLK Puente todavía está iniciando la búsqueda");
            return;
        }
        declined.remove(peer);
        requestedPeers.add(peer);
        boolean discoveredPeer = false;
        for (Map.Entry<String, String> entry : new HashMap<>(discovered).entrySet()) {
            if (peer.equals(entry.getValue())) {
                discoveredPeer = true;
                requestPeer(entry.getKey(), peer);
            }
        }
        JSObject result = new JSObject();
        result.put("connecting", true);
        result.put("discovered", discoveredPeer);
        call.resolve(result);
    }

    @PluginMethod
    public void send(PluginCall call) {
        String peer = call.getString("uid");
        String packet = call.getString("packet");
        if (selfUid == null || peer == null || packet == null) {
            call.reject("Faltan datos del envío"); return;
        }
        String endpoint = endpointByPeer.get(peer);
        if (endpoint == null) { call.reject("El contacto no está conectado por KLK Puente"); return; }
        byte[] bytes = packet.getBytes(StandardCharsets.UTF_8);
        if (bytes.length == 0 || bytes.length > MAX_PACKET_BYTES) {
            call.reject("Mensaje supera el tamaño permitido"); return;
        }
        client().sendPayload(endpoint, Payload.fromBytes(bytes))
            .addOnSuccessListener(ignored -> call.resolve())
            .addOnFailureListener(ex -> call.reject("No se pudo enviar el mensaje por Nearby", ex));
    }

    private void stopInternal() {
        running = false;
        starting = false;
        generation++;
        retryHandler.removeCallbacks(retryConnections);
        discovered.clear();
        requesting.clear();
        declined.clear();
        requestedPeers.clear();
        selfUid = null;
        if (connections != null) {
            connections.stopAdvertising();
            connections.stopDiscovery();
            connections.stopAllEndpoints();
        }
        pendingPeer.clear();
        peerByEndpoint.clear();
        endpointByPeer.clear();
    }

    @PluginMethod
    public void stop(PluginCall call) {
        stopInternal();
        call.resolve();
    }

    @Override
    protected void handleOnDestroy() {
        stopInternal();
        super.handleOnDestroy();
    }
}
