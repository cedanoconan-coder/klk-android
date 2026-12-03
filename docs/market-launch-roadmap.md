# KLK Familia — preparación para el mercado

Estado actualizado: 2 de diciembre de 2026. Este documento es una lista interna de preparación; no sustituye términos ni política legal.

## Estado actual

Los cambios de seguridad siguientes están preparados en el PR de lanzamiento, que sigue en borrador y no está desplegado:

- Los perfiles públicos están separados de los documentos privados y la visibilidad del directorio es voluntaria.
- La aplicación ofrece bloqueo de contactos y envío privado de denuncias. Las denuncias requieren revisión humana.
- Invitaciones y creación de conversaciones nuevas pasan por callables autenticadas con límites de cinco invitaciones y diez conversaciones por cuenta cada 24 horas. La regla de Firestore niega la creación directa del cliente.
- Las solicitudes de eliminación exigen reautenticación reciente y quedan en una cola privada. La función actual **no elimina** la cuenta ni sus datos.
- Aviso técnico visible: KLK no ofrece cifrado de extremo a extremo verificado. Firestore y Supabase pueden acceder técnicamente al contenido según los permisos de infraestructura.
- En el commit anterior a esta sincronización, CI pasó 48 reglas, 5 pruebas de funciones, 5 pruebas Nearby y sintaxis de 34 scripts inline. La función Nearby fue retirada por decisión de producto y sus pruebas ya no forman parte de esta rama sincronizada.

Nada de lo anterior confirma que las Functions, las reglas o la Edge Function de Supabase estén desplegadas en producción.

## Alcance actual

La mensajería sin internet mediante KLK Puente/Nearby está pospuesta y se retiró del cliente y del flujo de compilación. Los mensajes usan Firebase y requieren conexión. No se debe contar Nearby como una función activa ni volver a integrarla sin una nueva decisión.

## Siguiente trabajo técnico

### 1. Recuperar y verificar el servicio de medios

Cuando vuelva el acceso al proyecto Supabase:

1. Confirmar en el panel que el proyecto está activo y sin restricciones de cuota.
2. Revisar que el bucket `Chat-media` siga siendo privado y que la Edge Function `media` desplegada corresponda con el código de la rama.
3. Probar autorización, carga, descarga, expiración/revocación de enlaces y rechazo de archivos fuera de los límites con datos de prueba.
4. En dos teléfonos, enviar y recibir una foto y una nota de voz en ambos sentidos; repetir con la app cerrada y con conexión inestable.
5. Revisar consumo, errores, objetos huérfanos y alertas antes de reabrir las cargas a usuarios.

### 2. Proteger el contenido y la recuperación

- No declarar E2EE. Completar selección de protocolo y biblioteca con revisión de licencia, soporte para Android/PWA y revisión independiente antes de cifrar contenido nuevo.
- Definir cómo se verifican las claves entre dispositivos y cómo se recupera la cuenta si se pierde el teléfono o la clave de recuperación.
- Mientras no exista E2EE, explicar que el acceso a la cuenta permite sincronizar el historial almacenado en Firebase; pérdida de la cuenta, borrado o retención del servidor puede afectar la recuperación.
- Diseñar exportación/restauración de conversaciones y medios. No usar una copia de seguridad cifrada con una clave que también pueda recuperar el servidor y llamarla privada.
- Probar recuperación en un teléfono limpio sin desinstalar ni borrar el dispositivo de origen.

### 3. Cerrar controles de confianza

- Ejecutar pruebas de privacidad con al menos tres cuentas: miembros de una conversación, contacto bloqueado y usuario ajeno.
- Probar denuncia, bloqueo, invitaciones, llamadas, lectura de adjuntos y solicitudes de eliminación en más de una cuenta.
- Definir el procedimiento humano para revisar denuncias y completar eliminaciones; registrar quién la procesó y cuándo.
- Añadir controles de frecuencia para el envío repetido de mensajes antes de abrir el registro a gran escala.

### 4. Validar distribución y operación

- En dos teléfonos Android reales, probar texto, audio, fotos, llamadas entrantes/salientes, notificaciones con la app cerrada, regresar desde chats y actualizar el APK sobre la instalación existente conservando datos.
- Confirmar que la compilación de publicación mantiene el mismo identificador de paquete y la misma firma permanente antes de distribuir una actualización.
- Verificar mensajes de error, almacenamiento, cuotas, fallos de Functions y entrega de notificaciones; fijar responsables y umbrales de alerta.
- Completar política de privacidad, términos y ayuda con datos legales y canales reales. Estos documentos siguen pendientes de la información de Conan.
- Preparar publicación y actualizaciones desde Google Play; la descarga de un APK por sí sola no proporciona actualizaciones automáticas.

## Orden seguro cuando se recupere el acceso

1. Validar el estado de Supabase y ejecutar pruebas de medios.
2. Desplegar Functions en Firebase y probar las callables en staging.
3. Publicar Pages/PWA y APK con el cliente actualizado.
4. Desplegar reglas de Firestore después de que el cliente actualizado y las callables estén disponibles; los clientes antiguos no podrán crear invitaciones ni chats nuevos.
5. Completar pruebas de dos teléfonos y revisión de privacidad.
6. Resolver E2EE/recuperación, soporte y documentos legales antes de anunciar un lanzamiento comercial.

## Criterio de salida

KLK no está lista para un lanzamiento comercial amplio mientras sigan pendientes el E2EE o una explicación y decisión de producto explícita sobre el acceso del servidor, el borrado efectivo, la recuperación de conversaciones, las pruebas físicas, el servicio de medios y los documentos de soporte/legal. Mantener la distribución cerrada hasta cerrar estos puntos.


## Verificaciones manuales recientes

- Conan probó llamadas de voz y video entre dos teléfonos Android: ambas funcionan. Esto confirma la función y la conexión, pero no inspecciona por sí solo el estado DTLS-SRTP. La rama de preparación ahora añade un indicador en la pantalla de llamada y al diagnóstico para mostrar el estado que expone WebRTC, sin declarar verificada la identidad del contacto.
- En un teléfono se abrió el formulario de denuncia y se vieron las opciones de motivo. Aún no se envió una denuncia de prueba ni se confirmó el procesamiento administrativo.
- Conan confirmó que las fotos y notas de voz funcionaban antes de la restricción de Supabase. No se deben contar como funciones inexistentes; falta repetir la carga y recepción cuando el proyecto vuelva a estar activo.
- La solicitud de eliminación sigue siendo una cola de revisión: todavía no existe borrado automatizado. Antes de implementarlo se deben decidir retención de mensajes compartidos/grupales, tratamiento de denuncias y borrado de medios.
- El cifrado de extremo a extremo de chats sigue pendiente de elegir una biblioteca/protocolo compatible, completar revisión de licencia, implementar y auditar. No se añade cifrado casero ni una etiqueta engañosa.
