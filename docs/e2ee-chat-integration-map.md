# Mapa de integración E2EE para los chats de KLK

Este mapa identifica el trabajo de integración en el código actual. Sirve para impedir una migración parcial que deje unas rutas cifradas y otras en claro mientras la interfaz sugiera que todo el chat es privado.

## Flujo actual observado

La aplicación web y el WebView de Capacitor comparten el cliente principal en `index.html`. Los mensajes directos se guardan en Firestore bajo `conversations/{conversationId}/messages`; los grupos usan `klkGroups/{groupId}/messages`. Los adjuntos se suben a Supabase Storage y el documento de mensaje guarda una ruta. El cliente obtiene una URL firmada para descargar el archivo.

El cliente contiene estas rutas de contenido que tendrán que pasar por la misma capa criptográfica:

| Ruta actual | Contenido que debe quedar dentro del sobre cifrado |
| --- | --- |
| Mensajes directos de texto | Texto, respuesta citada y sus datos de contexto |
| Ubicación | Coordenadas y datos de la ubicación |
| Stickers | Identificador/paquete y contenido que se muestra |
| Fotos, videos, notas de voz y documentos | Clave aleatoria del archivo, nombre, tipo MIME y duración |
| Reenvío de mensajes/adjuntos | El contenido descifrado localmente debe volver a cifrarse para los miembros del nuevo chat |
| Mensajes de grupos | Todo el cuerpo; se requiere un protocolo de grupo y rekey al cambiar miembros |

Los puntos visibles en `index.html` incluyen `messagesCollection()`, el listener/renderizado de `loadMessages()`, los manejadores de envío de texto, ubicación y stickers, la rutina de subida de archivos y los manejadores de reenvío. Los grupos tienen su propio listener y escritura bajo `klkGroups/{groupId}/messages`; no deben quedar fuera de la migración.

## Límites de confidencialidad

- Firestore puede conservar miembros, remitente, hora, estado de entrega y un identificador aleatorio del sobre. No debe recibir texto, coordenadas, citas, nombre de archivo, miniatura, clave de adjunto ni vistas previas descifrables.
- Supabase debe recibir bytes cifrados antes de la subida. La clave de archivo se entrega dentro del mensaje cifrado, nunca en la ruta, URL firmada, metadato público o documento Firestore.
- Las notificaciones push deben limitarse a “Nuevo mensaje” y datos de navegación no sensibles. El servicio push no debe leer ni reenviar el cuerpo descifrado.
- Búsqueda, contenido compartido, exportación, respuestas citadas, caché de fotos, copias de seguridad, transcripción/traducción y León AI pueden crear copias de texto claro. Se deben rediseñar o excluir explícitamente del alcance cifrado antes de anunciar cobertura.
- Las funciones actuales de llamadas/subtítulos se auditan por separado: el cifrado del chat no cifra automáticamente el audio ni lo que se envía a proveedores.

## Secuencia para integrar sin degradación silenciosa

1. Elegir y fijar un protocolo de chat completo (incluidos grupos y dispositivos); el canal HPKE del prototipo solo es una prueba de intercambio y no es ese protocolo.
2. Diseñar identidad por dispositivo, publicación autenticada de claves públicas y claves de sesión, cambios/expulsiones de dispositivos, recuperación y verificación de contactos.
3. Implementar una capa de mensajería compartida para web/APK con almacenamiento local de claves, cifrado y descifrado antes de tocar las rutas Firestore/Supabase, y transporte de las solicitudes criptográficas que requiera el motor.
4. Cifrar adjuntos localmente con clave aleatoria y subir solo ciphertext; descifrar únicamente después de obtener el archivo cifrado.
5. Migrar primero en un entorno cerrado y probar web↔web, web↔APK, APK↔APK, grupos, adjuntos, reconexión, segundo dispositivo, cambio de miembros y pérdida/recuperación de claves.
6. Mantener los mensajes antiguos identificados como legado. Si un cliente no soporta o no puede descifrar un mensaje nuevo, mostrar un error y detener el envío; nunca recurrir silenciosamente al texto claro.
7. Revisar reglas Firestore, funciones de almacenamiento/notificaciones y todas las superficies que muestran contenido. Habilitarlo solo después de revisión independiente y compatibilidad entre versiones de clientes.

## Esquema de adjuntos implementado en el motor

- Antes de subir, `encryptAttachment()` cifra los bytes con una clave AES-256-GCM nueva por archivo y un IV de 96 bits.
- El motor cifra con Megolm la clave, IV, SHA-256, nombre, MIME, tamaño y duración opcional. El mensaje Firestore debe guardar este sobre, nunca esos metadatos en claro.
- Supabase recibe un `Blob` `application/octet-stream` con ciphertext. La descarga debe obtener esos bytes y pasarlos a `decryptAttachment()`; el helper valida autenticación GCM, tamaño y huella antes de devolver un Blob con su MIME original.
- Límite actual: la función de subida acepta hasta 20 MB de ciphertext; AES-GCM añade 16 bytes, así que el contenido útil máximo es 16 bytes menos que ese límite. El cifrado y descifrado cargan el archivo completo en memoria.
- La integración actual conecta cifrado antes de la subida y descifrado al recibir archivos en los chats directos de web/APK. La compatibilidad debe confirmarse con intercambio real entre dos teléfonos antes de anunciar disponibilidad general.

## Estado

Texto, stickers y ubicaciones en chats directos ya consultan los consentimientos por participante y, cuando están ambos, cifra/descifra mediante Megolm. Los adjuntos directos se cifran con AES-256-GCM antes de subirlos a Supabase; su clave, IV, huella y metadatos viajan dentro de un evento Megolm, y el cliente descarga y descifra localmente. Si existe un solo consentimiento, Firestore rechaza contenido en claro y la función media bloquea cargas sin la marca de ciphertext. Los consentimientos aún no tienen interfaz de usuario. Reenvíos y grupos cifrados todavía no están integrados. E2EE no está listo para activarse hasta completar la interfaz de consentimiento/verificación, recuperación de claves, migración de todas las rutas y compatibilidad web↔APK.

## Esquemas y permisos que deben cambiar juntos

- `firestore.rules` valida el texto visible de mensajes directos, permite solo campos de contenido en claro y valida respuestas citadas como texto. La escritura cifrada requiere una nueva forma estricta, por ejemplo un sobre versionado `ciphertext`/algoritmo/identificador de dispositivo y metadatos de entrega mínimos. No se debe ampliar la regla a campos arbitrarios ni aceptar formatos en claro para mensajes marcados como cifrados.
- Las reglas de `klkGroups/{groupId}/messages` solo aceptan `uid`, `text` y `createdAt`; el documento de grupo no permite actualmente cambios de membresía. La habilitación de grupos cifrados requiere reglas versionadas para sobres y una ceremonia explícita de rotación cuando se incorpore o retire a alguien.
- `supabase/functions/media/index.ts` crea URLs firmadas tras comprobar membresía del chat. La autorización por miembro se conserva, pero el cargador deberá subir bytes ya cifrados y la función debe manejar el MIME genérico de ciphertext sin confiar en metadatos de archivo proporcionados por el cliente.
- Clientes antiguos ya instalados conocen el esquema en claro. Durante despliegue gradual no se debe escribir ciphertext que esos clientes muestren vacío ni permitir que un cliente nuevo vuelva a enviar en claro. Una negociación explícita de capacidad/versión debe bloquear el chat con una explicación hasta que todos los dispositivos soporten el protocolo.

Estos cambios de esquema, reglas y cliente forman una sola versión de protocolo. Publicar solo una parte puede romper el chat o revelar contenido y queda fuera de esta preparación.
