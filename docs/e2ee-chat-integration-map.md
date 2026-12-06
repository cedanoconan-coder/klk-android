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

## Estado

El repositorio todavía escribe y lee cuerpos de mensaje en claro en las rutas actuales. Este documento es un mapa previo a integración; no activa E2EE. La función debe permanecer apagada hasta completar toda la secuencia y verificar el comportamiento web y Android.
