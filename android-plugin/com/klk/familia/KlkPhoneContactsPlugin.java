package com.klk.familia;

import android.Manifest;
import android.database.Cursor;
import android.provider.ContactsContract.CommonDataKinds.Phone;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

@CapacitorPlugin(
    name = "KlkPhoneContacts",
    permissions = @Permission(alias = "contacts", strings = Manifest.permission.READ_CONTACTS)
)
public class KlkPhoneContactsPlugin extends Plugin {
    @PluginMethod
    public void readContacts(PluginCall call) {
        if (getPermissionState("contacts") == PermissionState.GRANTED) {
            contactsPermissionResult(call);
        } else {
            requestPermissionForAlias("contacts", call, "contactsPermissionResult");
        }
    }

    @PermissionCallback
    private void contactsPermissionResult(PluginCall call) {
        if (getPermissionState("contacts") != PermissionState.GRANTED) {
            call.reject("Permiso de contactos denegado.", "CONTACTS_DENIED");
            return;
        }

        JSArray contacts = new JSArray();
        String[] columns = {Phone.DISPLAY_NAME, Phone.NUMBER, Phone.NORMALIZED_NUMBER};
        try (Cursor cursor = getContext().getContentResolver().query(
                Phone.CONTENT_URI, columns, null, null, null)) {
            if (cursor == null) {
                call.reject("La agenda no está disponible.", "CONTACTS_UNAVAILABLE");
                return;
            }
            while (cursor.moveToNext()) {
                String number = cursor.getString(1);
                if (number == null || number.trim().isEmpty()) continue;
                JSObject contact = new JSObject();
                contact.put("name", cursor.getString(0));
                contact.put("number", number);
                contact.put("normalizedNumber", cursor.getString(2));
                contacts.put(contact);
            }
        } catch (RuntimeException error) {
            call.reject("No se pudo leer la agenda.", "CONTACTS_UNAVAILABLE");
            return;
        }
        JSObject result = new JSObject();
        result.put("contacts", contacts);
        call.resolve(result);
    }
}
