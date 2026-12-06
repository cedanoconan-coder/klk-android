# Prototipo de cifrado de extremo a extremo (E2EE)

Estado: prototipo local de generación y almacenamiento de claves, más diseño del transporte. **El cifrado E2EE no está activo en los chats de KLK.** Los mensajes y archivos actuales siguen el flujo de almacenamiento existente; no se deben presentar como cifrados de extremo a extremo.

El siguiente documento mapea las rutas reales de mensajes directos, grupos, archivos, notificaciones y vistas previas que habrá que migrar antes de activar el cifrado: [mapa de integración E2EE](e2ee-chat-integration-map.md).

## Objetivo

Preparar una única arquitectura de mensajería cifrada para la PWA web y la APK Android (Capacitor/WebView). El servidor puede transportar y guardar paquetes cifrados, pero nunca debe necesitar claves para leer su contenido.

## Decisiones de seguridad

- Usar un protocolo estándar mantenido por una implementación revisada; no diseñar primitivas criptográficas propias.
- Evaluar compatibilidad real entre navegador, Android WebView y APK; compartir código no basta si sus proveedores criptográficos difieren.
- No activar E2EE ni cambiar el formato de los mensajes hasta que una implementación adecuada pase evaluación independiente, pruebas de interoperabilidad del protocolo y revisión de seguridad.
- El soporte de una biblioteca para web y Android, su historial de vulnerabilidades y su estado de auditoría se deben verificar de nuevo antes de escoger una versión.
- La compilación debe fallar cerrada si el motor o el estado criptográfico no está disponible. No enviar el contenido en texto claro como alternativa silenciosa.

## Forma prevista

1. Cada dispositivo crea su identidad criptográfica local. Las claves privadas no se envían a Firebase ni Supabase.
2. Los dispositivos publican paquetes públicos autenticados para que los remitentes puedan iniciar una sesión cifrada.
3. Los mensajes se cifran en el cliente antes de escribirse en Firestore. Firestore conserva solo el sobre cifrado, metadatos mínimos y datos de entrega.
4. Cada adjunto se cifra en el cliente con una clave aleatoria independiente. El archivo subido a Supabase es ciphertext; la clave del archivo viaja dentro del mensaje cifrado.
5. Al agregar, quitar o reemplazar un dispositivo, se actualiza la membresía y se rotan claves. La verificación entre contactos muestra un código comparable por un canal independiente.
6. Una recuperación de dispositivo usa material que controla el usuario. No se promete recuperar mensajes si se pierde ese material; no se crea una clave maestra de servidor capaz de descifrarlos.
7. Se evalúan por separado notificaciones, llamadas/subtítulos, León AI, búsqueda, exportación y copias de seguridad. Una función que envíe contenido a un proveedor externo necesita una explicación y consentimiento propios.

## Candidato adicional en evaluación

- [matrix-sdk-crypto-wasm](https://github.com/matrix-org/matrix-sdk-crypto-wasm) ofrece bindings WebAssembly para JavaScript y documenta que el motor de cifrado es una máquina de estado sin I/O de red. Eso lo hace técnicamente interesante para la PWA y la APK basada en WebView.
- El motor pertenece al SDK de Matrix, pero la API WASM expone `encryptRoomEvent`/`decryptRoomEvent` y una cola `outgoingRequests` que el cliente debe transportar y confirmar con `markRequestAsSent`. Su documentación Rust indica que el identificador de grupo puede ser un identificador único propio, no necesariamente una sala Matrix. Esto hace viable investigar un adaptador para Firebase/Supabase, pero KLK tendría que implementar publicación/consulta/solicitud de claves, mensajes entre dispositivos y entrega de respuestas; no basta con guardar ciphertext en Firestore. Referencias: [API OlmMachine](https://matrix-org.github.io/matrix-sdk-crypto-wasm/classes/OlmMachine.html) y [tutorial de solicitudes](https://matrix-org.github.io/matrix-rust-sdk/matrix_sdk_crypto/tutorial/index.html).
- En web, el paquete requiere inicialización asíncrona, carga del WASM y almacenamiento persistente; la documentación recomienda IndexedDB. La PWA de KLK es actualmente HTML estático sin empaquetador, por lo que también hay que preparar distribución local y fijada del módulo/WASM para que web y Capacitor WebView carguen exactamente la misma versión sin depender de una CDN en tiempo de ejecución.
- Matrix publica una auditoría independiente de vodozemac, su implementación Rust de Olm/Megolm. Esa auditoría no equivale a auditar el paquete WASM completo, su uso concreto en KLK, el adaptador de Firebase ni la gestión de claves de la app.
- Prototipo actual: `e2ee-prototype/` inicializa el paquete fijado `@matrix-org/matrix-sdk-crypto-wasm@19.1.0` en un origen local, crea una identidad sintética y abre un almacén IndexedDB cifrado con una contraseña introducida por el usuario. El mismo código se empaqueta para GitHub Pages y para `www/e2ee-prototype/` de Capacitor.
- La página incluye una demostración HPKE temporal entre dos dispositivos: A comparte una clave pública de invitación, B crea un saludo cifrado, A lo abre y devuelve la respuesta cifrada, y ambos establecen un canal bidireccional tras comparar manualmente un código corto por un canal independiente. Los textos se cifran y descifran localmente y los sobres se transfieren con copiar/pegar.
- Límites: es una demostración del canal HPKE usado por Matrix para un canal seguro de QR, no el protocolo de chat de KLK. No usa ratchet de mensajería, identidad persistente/verificable, gestión de dispositivos ni transporte de Firebase/Supabase. No cifra mensajes ni archivos de KLK, no publica claves y no altera chats. El código corto es solo una comprobación de la demostración; no es suficiente para establecer confianza de contacto en producción. No introducir datos reales ni reutilizar contraseñas.
- Siguiente paso: escoger y diseñar el protocolo E2EE de chat con ratchet, identidad y ciclo de vida de dispositivos; integrar un transporte separado y reversible en entorno de ensayo; probar interoperabilidad web↔web, web↔APK y APK↔APK; y obtener revisión independiente antes de considerar una activación.

## Migración

Los mensajes ya guardados no se vuelven E2EE retroactivamente. Durante una migración, los mensajes antiguos seguirán sujetos al modelo actual; los nuevos solo podrán pasar al modo cifrado cuando ambos clientes soporten el mismo protocolo y la activación esté habilitada. No debe existir envío silencioso en claro cuando el usuario crea que el cifrado está activo.

## Condiciones antes de activar

- Motor criptográfico común compatible con navegador y APK, con versión fijada y dependencias revisadas.
- Sin vulnerabilidades altas/críticas sin corregir y con revisión independiente documentada.
- Interoperabilidad entre web↔web, web↔APK y APK↔APK, incluida conversación de grupo y cambios de dispositivos.
- Verificación de identidad y recuperación probadas, incluyendo rechazo de claves desconocidas o repetidas.
- Pruebas que demuestren que personas ajenas, dispositivos retirados y el backend no pueden descifrar mensajes posteriores; archivos cifrados antes de salir del cliente.
- Copias de seguridad, registros, notificaciones, vista previa, diagnósticos y telemetría comprobados para que no filtren texto claro.
- Plan de compatibilidad y reversión que nunca convierta silenciosamente un mensaje cifrado en texto claro.
- Revisión final de seguridad y aprobación explícita para desplegar. Hasta entonces la función permanece apagada.

## Evaluación de implementaciones

- [Signal libsignal](https://github.com/signalapp/libsignal): ofrece bindings para Android y componentes TypeScript/Node usados por sus clientes. No ofrece en su distribución oficial un binding de navegador listo para esta PWA; el soporte de Android por sí solo no satisface la base común.
- [ts-mls](https://github.com/LukaJCB/ts-mls): implementa MLS en TypeScript y puede ejecutarse en navegador, pero su propio aviso indica que no ha recibido auditoría profesional. Además, se publicó el aviso de alta severidad [GHSA-gwp3-968w-m7gv](https://github.com/LukaJCB/ts-mls/security/advisories/GHSA-gwp3-968w-m7gv); no se adoptará hasta verificar una versión corregida y obtener una revisión adecuada.

Por tanto, este cambio incorpora la biblioteca únicamente en un prototipo técnico aislado de generación/almacenamiento de claves. No conecta la biblioteca con los chats, no cifra el formato actual ni activa E2EE en KLK.
