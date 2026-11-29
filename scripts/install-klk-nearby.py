#!/usr/bin/env python3
"""Install KLK Nearby Connections Capacitor plugin into generated Android project."""
from pathlib import Path
p=Path("android/app/src/main/java/com/klk/familia")
p.mkdir(parents=True,exist_ok=True)
plugin=r'''package com.klk.familia;

import android.Manifest;
import android.os.Build;
import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.google.android.gms.nearby.Nearby;
import com.google.android.gms.nearby.connection.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import org.json.JSONObject;

@CapacitorPlugin(name="KlkNearby", permissions={
 @Permission(alias="nearby", strings={Manifest.permission.ACCESS_FINE_LOCATION}),
 @Permission(alias="bluetooth", strings={"android.permission.BLUETOOTH_SCAN","android.permission.BLUETOOTH_ADVERTISE","android.permission.BLUETOOTH_CONNECT"}),
 @Permission(alias="wifi", strings={"android.permission.NEARBY_WIFI_DEVICES"})
})
public class KlkNearbyPlugin extends Plugin {
 private ConnectionsClient client;
 private final Map<String,String> peers=new HashMap<>();
 private String uid="";
 private final String service="com.klk.familia.nearby";
 private final Strategy strategy=Strategy.P2P_CLUSTER;
 private final PayloadCallback payloads=new PayloadCallback(){
  @Override public void onPayloadReceived(String endpoint,Payload payload){
   if(payload.getType()!=Payload.Type.BYTES)return;
   try{
    String value=new String(payload.asBytes(),StandardCharsets.UTF_8);
    JSONObject data=new JSONObject(value);
    if("hello".equals(data.optString("kind"))){
     String peer=data.optString("uid","");
     if(!peer.isEmpty()){peers.put(endpoint,peer);JSObject event=new JSObject();event.put("uid",peer);notifyListeners("peer",event);}
    }else if("message".equals(data.optString("kind"))){
     if(!peers.containsKey(endpoint))return;
     JSObject event=new JSObject();event.put("uid",peers.get(endpoint));event.put("message",data.optJSONObject("message").toString());notifyListeners("message",event);
    }
   }catch(Exception error){android.util.Log.w("KlkNearby","Invalid payload",error);}
  }
  @Override public void onPayloadTransferUpdate(String endpoint,PayloadTransferUpdate update){}
 };
 private final ConnectionLifecycleCallback lifecycle=new ConnectionLifecycleCallback(){
  @Override public void onConnectionInitiated(String endpoint,ConnectionInfo info){client.acceptConnection(endpoint,payloads);}
  @Override public void onConnectionResult(String endpoint,ConnectionResolution result){
   if(result.getStatus().isSuccess()){
    try{JSONObject hello=new JSONObject();hello.put("kind","hello");hello.put("uid",uid);client.sendPayload(endpoint,Payload.fromBytes(hello.toString().getBytes(StandardCharsets.UTF_8)));}catch(Exception e){android.util.Log.e("KlkNearby","Handshake failed",e);}
   }
  }
  @Override public void onDisconnected(String endpoint){String peer=peers.remove(endpoint);JSObject event=new JSObject();event.put("uid",peer==null?"":peer);notifyListeners("disconnected",event);}
 };
 private final EndpointDiscoveryCallback discovery=new EndpointDiscoveryCallback(){
  @Override public void onEndpointFound(String endpoint,DiscoveredEndpointInfo info){client.requestConnection(uid,endpoint,lifecycle);}
  @Override public void onEndpointLost(String endpoint){}
 };
 @PluginMethod public void start(PluginCall call){
  uid=call.getString("uid","");
  if(uid.isEmpty()){call.reject("uid required");return;}
  if(Build.VERSION.SDK_INT>=33 && getContext().checkSelfPermission("android.permission.NEARBY_WIFI_DEVICES")!=0){requestPermissionForAlias("wifi",call,"startGranted");return;}
  if(Build.VERSION.SDK_INT>=31 && getContext().checkSelfPermission("android.permission.BLUETOOTH_SCAN")!=0){requestPermissionForAlias("bluetooth",call,"startGranted");return;}
  if(getContext().checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)!=0){requestPermissionForAlias("nearby",call,"startGranted");return;}
  begin(call);
 }
 @PermissionCallback private void startGranted(PluginCall call){if(call==null)return;start(call);}
 private void begin(PluginCall call){
  client=Nearby.getConnectionsClient(getContext());
  AdvertisingOptions a=new AdvertisingOptions.Builder().setStrategy(strategy).build();
  DiscoveryOptions d=new DiscoveryOptions.Builder().setStrategy(strategy).build();
  client.startAdvertising(uid,service,lifecycle,a).addOnFailureListener(e->android.util.Log.e("KlkNearby","Advertising failed",e));
  client.startDiscovery(service,discovery,d).addOnFailureListener(e->android.util.Log.e("KlkNearby","Discovery failed",e));
  call.resolve();
 }
 @PluginMethod public void send(PluginCall call){
  String target=call.getString("uid",""),value=call.getString("message","");
  ArrayList<String> endpoints=new ArrayList<>();
  for(Map.Entry<String,String> entry:peers.entrySet())if(entry.getValue().equals(target))endpoints.add(entry.getKey());
  if(endpoints.isEmpty()){call.reject("Peer not connected");return;}
  try{
   JSONObject packet=new JSONObject();packet.put("kind","message");packet.put("message",new JSONObject(value));
   client.sendPayload(endpoints,Payload.fromBytes(packet.toString().getBytes(StandardCharsets.UTF_8)))
    .addOnSuccessListener(v->call.resolve()).addOnFailureListener(e->call.reject(e.getMessage()));
  }catch(Exception e){call.reject(e.getMessage());}
 }
 @PluginMethod public void stop(PluginCall call){if(client!=null){client.stopAdvertising();client.stopDiscovery();client.stopAllEndpoints();}peers.clear();call.resolve();}
}
'''
(p/"KlkNearbyPlugin.java").write_text(plugin)
activity=p/"MainActivity.java"
s=activity.read_text()
s=s.replace("        super.onCreate(state);","        registerPlugin(KlkNearbyPlugin.class);\n        super.onCreate(state);",1)
activity.write_text(s)
manifest=Path("android/app/src/main/AndroidManifest.xml")
s=manifest.read_text()
permissions=[
 '<uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />',
 '<uses-permission android:name="android.permission.ACCESS_WIFI_STATE" />',
 '<uses-permission android:name="android.permission.CHANGE_WIFI_STATE" />',
 '<uses-permission android:name="android.permission.BLUETOOTH" android:maxSdkVersion="30" />',
 '<uses-permission android:name="android.permission.BLUETOOTH_ADMIN" android:maxSdkVersion="30" />',
 '<uses-permission android:name="android.permission.BLUETOOTH_SCAN" />',
 '<uses-permission android:name="android.permission.BLUETOOTH_ADVERTISE" />',
 '<uses-permission android:name="android.permission.BLUETOOTH_CONNECT" />',
 '<uses-permission android:name="android.permission.NEARBY_WIFI_DEVICES" />']
s=s.replace("<application","\n".join(permissions)+"\n<application",1)
manifest.write_text(s)
gradle=Path("android/app/build.gradle")
s=gradle.read_text()
s+="\ndependencies { implementation 'com.google.android.gms:play-services-nearby:19.3.0' }\n"
gradle.write_text(s)
print("KLK Nearby native plugin installed")
