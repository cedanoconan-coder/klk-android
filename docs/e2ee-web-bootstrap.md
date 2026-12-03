# Cifrado de extremo a extremo en la web de KLK

## Estado

Primer componente de servidor añadido en feature/web-e2ee-bootstrap: registro de dispositivo, listado de claves por conversación, reclamo atómico de clave de un solo uso y revocación de dispositivo. No está desplegado en Firebase; la rama no activa cifrado en los chats y no debe publicarse como versión E2EE.

## Decisión de arquitectura

- Mantener Firebase Authentication, Firestore y Supabase Storage.
- Usar @matrix-org/matrix-sdk-crypto-wasm como motor criptográfico WebAssembly en el navegador. El SDK contiene una máquina de estado de cifrado sin transporte de red; KLK debe implementar ese transporte contra Firebase.
- Mantener una identidad criptográfica por instalación web y guardar el estado de sesión cifrado en IndexedDB. No guardar claves privadas en Firestore ni en Supabase.
- Cada mensaje y archivo debe cifrarse en el cliente. Firebase y Supabase solo recibirán ciphertext y metadatos mínimos.
- La misma capa de cifrado debe servir a chats directos y grupos. No se publicará el modo seguro para grupos hasta completar distribución de claves y control de miembros/dispositivos.

## Adaptación necesaria en Firebase

El primer corte ya implementa estas operaciones autenticadas:

1. Registrar claves públicas y claves de un solo uso por dispositivo; las claves de identidad se fijan por dispositivo y las preclaves repetidas se rechazan.
2. Consultar dispositivos solo si ambos usuarios comparten conversación directa o grupo, y reclamar una clave de un solo uso dentro de una transacción.
3. Revocar dispositivos propios.
4. Pendiente: encolar, recibir y confirmar mensajes cifrados entre dispositivos.
5. Pendiente: añadir límites de uso y política de expiración para claves y entregas.

El cliente procesará las solicitudes salientes del motor criptográfico, enviará cada resultado a Firebase y confirmará el resultado al motor. Firebase no ejecutará operaciones criptográficas ni tendrá las claves privadas. Los endpoints añadidos aún requieren revisión, despliegue y conexión desde el cliente web.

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
