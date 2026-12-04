# Mapa de datos para eliminación de cuentas KLK

## Estado

La función actual `requestAccountDeletion` verifica una autenticación reciente y crea una solicitud privada pendiente. **No borra ningún dato ni desactiva la cuenta.** Este mapa prepara el procesador; no autoriza todavía un borrado automático.

## Datos propios a localizar

| Área | Datos / rutas | Acción técnica que deberá definirse |
|---|---|---|
| Cuenta | Firebase Authentication UID y `users/{uid}`, subcolección `pushTokens` | Eliminar usuario y tokens al terminar |
| Perfil | `publicProfiles/{uid}`, avatar y portada en `Chat-media` | Quitar perfil y objetos `avatars/{uid}/`, `covers/{uid}/` |
| Privacidad y contactos | `contactPrivacy/{uid}`, `userBlocks/{uid}/blocked`, `qrContacts/{uid}/members`, solicitudes QR entrantes/salientes | Borrar datos propios y decidir tratamiento de referencias en cuentas ajenas |
| Invitaciones | `invitations` donde el UID creó o canjeó el código | Borrar o anonimizar auditoría antifraude con un plazo definido |
| Estados | `statuses` creados por el UID y sus `views`/`likes`; archivos `statuses/{uid}/` | Borrar estado, reacciones/vistas y objetos |
| Conversaciones privadas | `conversations` donde el UID es miembro; `messages`, `activity` y ajustes anidados | Decidir si se borra todo el historial compartido o se conserva copia visible para el otro miembro |
| Grupos | `klkGroups` donde aparece en `members`, mensajes propios, llamadas de grupo | Quitar membresía; transferir administración; definir si los mensajes propios se borran o se anonimizan |
| Llamadas | `calls` donde figura como caller/callee, candidatos ICE; `groupCalls` y `signals` | Borrar registros y señalización según retención |
| Recuerdos y compartición | `moments`, `momentSharing` y las referencias asociadas | Revisar reglas de consentimiento y eliminar referencias/medios pertinentes |
| Archivos del chat | `dm/{conversationId}/{uid}/` y rutas heredadas `{uid}/...` en el bucket privado | Borrar objetos de Supabase con credenciales de servidor; el proyecto debe estar activo |
| Denuncias | `abuseReports` y límites de frecuencia, solicitudes de eliminación | Determinar retención mínima para seguridad, anonimización y acceso restringido |

## Decisiones de producto que faltan

1. ¿Al borrar una cuenta se eliminan también todos los mensajes del otro participante, o sus copias de mensajes recibidos se conservan?
2. ¿Qué pasa con los mensajes de la persona en un grupo: borrado, marcador “cuenta eliminada” o retención para los demás?
3. ¿Qué plazo de retención necesita el equipo para denuncias, invitaciones y registros de seguridad?
4. ¿Qué plazo se promete al usuario y cómo se confirma el borrado?
5. ¿Cómo se eliminan o verifican objetos en Supabase cuando el proyecto está inactivo?

## Procedimiento seguro antes de implementar

- Probar primero en un proyecto Firebase y bucket Supabase de staging con datos sintéticos.
- Preparar una simulación/lista de documentos y objetos antes del borrado real.
- Procesar idempotentemente; registrar progreso sin guardar contenido de mensajes en logs.
- No borrar el documento de solicitud hasta registrar su resultado.
- Evitar borrar contenido compartido de otra persona sin una política explícita.
- Verificar que no se pueda consultar el estado o la solicitud desde la app de otra cuenta.
