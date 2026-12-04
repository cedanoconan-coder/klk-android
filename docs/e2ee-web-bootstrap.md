# Cifrado de extremo a extremo en la web de KLK

## Estado

Base de servidor y primera ruta cliente preparadas en feature/web-e2ee-bootstrap: registro de claves Matrix, preclaves, consulta/reclamo, revocación y bandeja privada Olm; almacenamiento cifrado IndexedDB; carga local del WASM en web y Android; adaptador de consulta/reclamo y distribución de claves para chats directos; cifrado y descifrado de texto directo con una envoltura sin texto legible en Firestore. Las reglas admiten esta envoltura y el flujo permanece desactivado por defecto. No se ha desplegado ni validado en dos dispositivos, por lo que todavía no debe presentarse como E2EE listo para producción.

## Decisión de arquitectura

- Mantener Firebase Authentication, Firestore y Supabase Storage.
- Usar @matrix-org/matrix-sdk-crypto-wasm como motor criptográfico WebAssembly en el navegador. El SDK contiene una máquina de estado de cifrado sin transporte de red; KLK debe implementar ese transporte contra Firebase.
- Mantener una identidad criptográfica por instalación web y guardar el estado de sesión cifrado en IndexedDB. El ID Matrix se deriva de forma estable del UID Firebase y usa el dominio interno klk.invalid. No guardar claves privadas en Firestore ni en Supabase.
- Cada mensaje y archivo debe cifrarse en el cliente. Firebase y Supabase solo recibirán ciphertext y metadatos mínimos.
- La misma capa de cifrado debe servir a chats directos y grupos. No se publicará el modo seguro para grupos hasta completar distribución de claves y control de miembros/dispositivos.

## Adaptación necesaria en Firebase

El primer corte ya implementa estas operaciones autenticadas:

1. Registrar claves públicas de dispositivo Matrix (Curve25519 y Ed25519), preclaves signed_curve25519 y fallback; fijar la identidad de cada dispositivo y rechazar claves repetidas dentro de una transacción.
2. Consultar dispositivos solo si ambos usuarios comparten conversación directa o grupo; entregar las claves firmadas en el formato Matrix y reclamar una clave de un solo uso dentro de una transacción, exigiendo que el dispositivo solicitante esté registrado.
3. Revocar dispositivos propios.
4. Enviar eventos de dispositivo únicamente con el sobre cifrado Olm aprobado, verificando que sender_key y la clave destinataria correspondan a los dispositivos registrados; leer hasta cincuenta entregas del buzón e2eeInboxItems y confirmarlas después de procesarlas.
5. Pendiente: completar límites de uso, limpieza automática de vencidos, notificaciones del buzón y validación de la forma exacta de eventos que emite el motor WASM.

El cliente traduce KeysUploadRequest, KeysQueryRequest, KeysClaimRequest y ToDeviceRequest al contrato de las funciones y pasa las respuestas al motor mediante OlmMachine.markRequestAsSent. Firebase no ejecuta operaciones criptográficas ni guarda claves privadas. Los endpoints añadidos aún requieren revisión, despliegue y conexión desde el cliente web. El buzón conserva entregas hasta que el cliente confirme su procesamiento; el campo de vencimiento se filtra al leer, pero todavía no tiene una política automática de borrado. El cliente incluye consulta y reclamo de claves, envío Olm a la bandeja Firebase, sondeo para recibir claves de sala y descifrado del contenido Megolm de texto. La clave del almacén se conserva envuelta localmente con una clave WebCrypto no exportable. Pendiente: validar el contrato real de todos los eventos, recuperar mensajes cifrados al abrir el chat, verificar identidad de dispositivos, integrar grupos y archivos, límites de uso y expiración automática, y pruebas en dos dispositivos antes de activar la opción.

## Formato de mensajes

Los mensajes nuevos usarán una envoltura versionada que incluya algoritmo, versión de protocolo, dispositivo emisor, identificador de sala, tipo de contenido y ciphertext. El texto, la ubicación, los stickers, las respuestas y los metadatos privados no se guardarán en campos legibles. Los mensajes históricos conservan su formato y deben identificarse como heredados sin cifrado.

## Archivos multimedia

Antes de subir una foto, video, documento o nota de voz a Supabase, el navegador cifra los bytes con una clave aleatoria. Solo el ciphertext se sube al bucket privado. La clave y el nonce viajan dentro del mensaje E2EE. Las miniaturas y vistas previas también se generan localmente o se cifran; no se deben subir versiones en claro.

## Activación progresiva

1. Añadir el paquete WASM al proceso de build y servirlo desde la app bajo una versión fijada; no depender de un CDN en producción.
2. Implementar y validar el almacenamiento de claves por instalación y el adaptador Firebase.
3. Habilitar pruebas E2EE solo en conversaciones de prueba.
4. Integrar mensajes directos y archivos; luego grupos, cambios de dispositivos y verificación de identidad.
5. Activar el modo seguro solo cuando ambos clientes lo soporten. No convertir silenciosamente mensajes nuevos a texto claro si falla el cifrado.
6. Publicar una migración que permita leer mensajes históricos y deje claro cuáles no tienen E2EE.

## Condiciones antes de producción

- Confirmar licencias y versiones del paquete WASM y distribuir el artefacto fijado junto con la app.
- Revisar la seguridad de reglas y funciones Firebase para las nuevas colecciones.
- Probar recuperación de sesión, rotación de claves, revocación de dispositivos, miembros añadidos/eliminados y restauración cifrada.
- Verificar desde dos cuentas que Firestore y Supabase no reciben texto ni archivos legibles.
- No anunciar E2EE para grupos, archivos o llamadas hasta validar cada ruta por separado.
