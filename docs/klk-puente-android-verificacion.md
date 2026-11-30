# KLK Puente — verificación nativa y entrega entre dos Android

## Implementación disponible en la rama

- Plugin Android `KLKNearby`: Nearby Connections, anuncio y descubrimiento local `P2P_CLUSTER`, solicitud de conexión, comparación de código en ambos teléfonos, paquetes de texto, permisos en tiempo de ejecución.
- Los chats normales generan un único ID Firestore/Nearby. El emisor lo conserva en Firestore offline y en una bandeja de salida local; el receptor lo conserva localmente. El receptor confirma (ACK) y ambas bandejas evitan repetidos por ID. Cuando Firestore confirma el documento desde el servidor, desaparece la copia local sin crear una segunda burbuja.
- Mensajes offline: **solo texto**, app abierta en ambos teléfonos, Bluetooth/Wi-Fi operativos, sin internet necesario. No garantiza recepción con app cerrada ni de dispositivos fuera de alcance.

## Verificación automática

El workflow `android-apk.yml` ejecuta `npm run test:nearby` y compila Java Android con el plugin. Las pruebas usan **dos teléfonos simulados**, cubriendo recepción, ACK, persistencia/reintento, deduplicación por ID y validación de paquetes. Son pruebas del código, **no prueba de radio Bluetooth entre teléfonos reales**.

## Prueba manual obligatoria antes de distribuir

1. Confirmar que la APK de publicación y la APK instalada usan `com.klk.familia`, **el mismo certificado**, y `versionCode` creciente. La versión debug antigua puede tener una firma distinta. **No borrar la APK anterior ni sus datos sin respaldo**.
2. Instalar **la misma APK firmada de publicación** en dos teléfonos Android con cuentas Firebase diferentes y contactos que ya pueden chatear. Mantener los teléfonos próximos y KLK Familia abierta en ambos.
3. Con internet, abrir el chat privado y enviar “prueba online A”. Comprobar recepción y luego responder desde el otro teléfono.
4. Desactivar **internet** en ambos dispositivos, pero mantener **Bluetooth y Wi-Fi encendidos** (aunque no estén conectados a una red). Conceder permisos de dispositivos cercanos, Bluetooth y ubicación según Android.
5. En ambos teléfonos aparecerá un diálogo de KLK Puente con **el mismo código de autenticación**. Compararlos y pulsar “Coincide” solo si son iguales y se reconoce el otro dispositivo.
6. Desde el primer chat enviar “prueba puente A”; desde el segundo, “prueba puente B”. Ambos deben aparecer sin internet, con indicación “Recibido/Entregado por KLK Puente”.
7. Repetir exactamente una entrega P2P o desconectar y reconectar: **no** debe aparecer dos veces un mismo ID.
8. Restaurar internet en ambos y comprobar que el mensaje aparece solo una vez después de la sincronización Firestore.
9. Cerrar y abrir la app, cambiar de chat y volver; comprobar que la bandeja local conserva los mensajes hasta que Firebase los confirme.
10. Documentar modelo Android, permisos concedidos, captura del código emparejado (sin información privada), error exacto si falla, y el estado de las dos conversaciones.

## Limitaciones de seguridad conocidas

El código de verificación de Nearby permite comprobar el enlace entre los dos dispositivos; la identidad declarada (`uid`) aún no está firmada ni validada criptográficamente contra Firebase cuando no hay red. No usar la versión como mensajería segura de producción hasta añadir verificación persistente de claves por contacto.

## Criterios de éxito

- GitHub Actions termina con `success` en pruebas, verificación de sintaxis y `assembleRelease` con firma estable.
- APK actualiza *sobre* la instalada sin conflictos o se documenta la migración única necesaria por certificados distintos.
- Dos Android reales envían y reciben texto **en ambos sentidos** con y sin internet.
- No se pierden mensajes al desconectar/reconectar ni aparecen duplicados después de sincronizar.

**Estado:** el test nativo físico sigue pendiente hasta ejecutar esta prueba con ambos dispositivos.
