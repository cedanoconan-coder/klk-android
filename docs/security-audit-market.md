# Revisión de seguridad para KLK Familia

Estado: revisión técnica de la rama de preparación comercial, 2 de diciembre de 2026. Los cambios descritos aquí siguen en un PR en borrador; no se consideran desplegados.

## Controles preparados

### Perfiles y directorio

- Los datos privados viven en `users/{uid}` y solo el propietario (más la cuenta administrativa heredada definida en reglas) puede leerlos.
- El directorio consulta `publicProfiles` con `directoryVisible == true`.
- La lista permitida del perfil público no admite correo electrónico.
- Pendiente: revisar el permiso administrativo heredado antes del lanzamiento y validar el flujo con cuentas reales.

### Conversaciones y mensajes

- Las reglas de `conversations/{id}/messages` verifican que quien lee o escribe sea miembro y que el UID del remitente coincida con la sesión.
- Las conversaciones nuevas se crean mediante `createConversation`, que verifica el perfil visible, los bloqueos en ambos sentidos y un límite de diez conversaciones nuevas por cuenta en 24 horas.
- La regla Firestore impide crear conversaciones o modificar su límite directamente desde clientes.
- Las pruebas automatizadas cubren acceso de miembros y denegación a terceros, mensajes manipulados y reglas de acceso a otras funciones del chat.
- Pendiente: limitar también el envío masivo dentro de conversaciones ya existentes y probar llamadas/medios en dispositivos físicos.

### Contactos y abuso

- El bloqueo impide el contacto desde los flujos de conversación y llamadas sujetos a las reglas actuales.
- `submitAbuseReport` recibe denuncias autenticadas, limita cinco por cuenta cada 24 horas y las guarda en una colección privada para revisión humana.
- `createInvitation` limita cinco invitaciones por cuenta cada 24 horas; los códigos expiran en siete días y se canjean una sola vez.
- Pendiente: App Check, proceso de revisión humana, apelaciones y monitoreo de patrones de abuso antes de abrir el registro.

### Eliminación y recuperación

- `requestAccountDeletion` requiere reautenticación reciente y crea una solicitud privada pendiente.
- La función no borra documentos, medios ni la cuenta Firebase. La eliminación manual debe seguir el mapa en `docs/account-deletion-data-map.md` hasta que exista un procesador completo e idempotente.
- El restablecimiento de contraseña de Firebase recupera acceso a la cuenta; no sustituye una estrategia de exportación y restauración de conversaciones.
- Pendiente: política de retención, recuperación segura entre teléfonos y pruebas de pérdida/restauración de cuenta.

### Medios y llamadas

- La aplicación usa un bucket privado Supabase y Edge Function para autorizar acceso a archivos de conversaciones.
- El proyecto Supabase `Klk-familia` fue confirmado como inactivo/restringido. No se puede validar hoy la subida real de fotos ni notas de voz.
- Pendiente: confirmar despliegue de la Edge Function, seguridad del bucket, enlaces temporales, consumo, llamadas y notificaciones al recuperar el acceso.

## Cifrado

KLK todavía no ofrece E2EE verificado para mensajes ni llamadas. Firestore almacena mensajes de texto; los medios están protegidos por autorización de almacenamiento, pero no se ha verificado cifrado de contenido con claves solo de participantes. Los administradores con permisos de infraestructura pueden tener acceso técnico al contenido.

La evaluación para una futura integración está en `docs/e2ee-integration-assessment.md`. No añadir criptografía propia ni presentar TLS, reglas de base de datos, un bucket privado o enlaces firmados como E2EE. Antes de prometerlo, se necesita protocolo y biblioteca compatibles con Android/PWA, plan de claves y recuperación, migración y revisión independiente.

## Pruebas automatizadas de esta rama

- `npm run test:rules`: 48 pruebas aprobadas en Firestore Emulator.
- `npm run test:functions`: 5 pruebas de generación de invitaciones y cuotas aprobadas.
- La mensajería Nearby se retiró del producto; esas cinco pruebas pertenecían al estado anterior y no se ejecutan en esta rama sincronizada.
- 34 scripts inline de `index.html` y archivos JS revisados pasan `node --check`.

Estas pruebas no confirman despliegues en Firebase/Supabase ni sustituyen pruebas con dos teléfonos reales y varias cuentas.

## Bloqueos antes del lanzamiento

1. Recuperar Supabase, verificar el bucket y probar fotos/notas de voz en dos teléfonos.
2. Probar el conjunto de reglas y los callables en un proyecto Firebase de staging; desplegar Functions antes de reglas y cliente.
3. Completar pruebas de abuso, notificaciones, llamadas, actualización del APK y recuperación de conversaciones.
4. Decidir e implementar E2EE con revisión especializada o mantener visible que el servidor puede acceder técnicamente al contenido.
5. Completar borrado de datos, monitoreo, soporte y documentos legales antes de abrir distribución amplia.
