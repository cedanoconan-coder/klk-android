# KLK Familia — puertas de despliegue de cuentas (candidato)

Relacionado con #596 y #733. No es un despliegue ni una autorización para borrar cuentas.

## Bloqueos confirmados el 19/12/2026
- El run 50407760972 falló al intentar habilitar `artifactregistry.googleapis.com` por permisos de Service Usage. La autenticación federada había terminado correctamente.
- La función Supabase media desplegada v26 no contiene los endpoints nuevos de limpieza de cuenta. Antes de habilitarlos en producción, verificar su versión y contrato.
- La implementación original del endpoint confiaba en el JWT del usuario; la autorización debe rechazar llamadas directas del cliente y la cuenta administradora en ambos modos de eliminación.

## Candidato
- Secreto servidor-a-servidor de 32 bytes aleatorios, representado como 64 caracteres hexadecimales minúsculos: `KLK_ACCOUNT_MEDIA_SECRET` en Cloud Secret Manager y Supabase Edge Function Secrets. No guardar el valor en GitHub, en la app, en variables públicas, en capturas ni en logs. No crear ni cambiar facturación/secretos sin autorización del propietario. Revisar sus costos.
- Los dos callables privilegiados comprueban sesión reciente y revocación antes de operar; el servidor envía el secreto solo a media, que también exige la identidad autenticada y la ventana de reautenticación. La ausencia del secreto o una discrepancia impide borrar datos.
- Solo se inventarían rutas propias de perfil/estado y el espacio legado de usuario no reservado; nunca eliminar los prefijos compartidos dm/ ni once/. No se cambia el envío ni la descarga normal.
- La limpieza distribuida no es atómica: si una eliminación de objetos falla tras un lote exitoso, puede quedar parcial. No anunciar borrado integral ni habilitar en producción antes de implementar/validar recuperación y reintentos, revisar objetos pendientes y retención.
- La prueba local/CI usa fixtures sintéticos, no cuentas reales. No sustituye pruebas completas en emuladores y un entorno de prueba independiente.

## Secuencia antes de publicar
1. Examinar el error del run, listar APIs activas de klk-familia; el propietario debe revisar Artifact Registry y habilitarlo si corresponde. Se evita conceder roles globales al CI. Revisar permisos mínimos y facturación de Cloud Functions y Secret Manager.
2. Configurar exclusivamente en entornos autorizados el secreto concordante en ambos servidores. Mantenerlo fuera de cualquier cliente. Vincularlo solo a las funciones necesarias.
3. Validar endpoint de media en un entorno no productivo (JWT válido/revocado, secreto correcto/incorrecto, admin protegido, rutas cruzadas, fallo de almacenamiento y reanudación).
4. Probar callables Firebase en ese mismo entorno con cuentas de prueba y pérdida de red entre etapas; comprobar que los chats compartidos, claves y adjuntos de otros participantes permanecen intactos; verificar mensajes ordinarios, estados y llamadas.
5. Solo tras aprobación explícita: desplegar edge primero y verificar exclusivamente operaciones no destructivas, luego funciones Firebase por el flujo manual en main con confirm_production. Validar y documentar compatibilidad del cliente actual, sin publicar otra APK ni notificar usuarios automáticamente.
6. Registrar evidencia y cerrar los criterios de #596; mantener reversible el despliegue y suspender la capacidad si se detecta discrepancia.

Referencias oficiales:
- Firebase Functions Secret Manager: https://firebase.google.com/docs/functions/config-env
- Supabase Edge Function secrets: https://supabase.com/docs/guides/functions/secrets
- Google Cloud Service Usage: https://cloud.google.com/service-usage/docs/enable-disable
