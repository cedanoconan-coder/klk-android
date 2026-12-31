# KLK Familia — auditoría defensiva inicial (27/12/2026)

Base revisada: 2aa4d6b5bcdca00ff2620ac78660f3ff7acc74d3.
Rama aislada, no apta aún para lanzamiento. No desplegar funciones/reglas ni
publicar APK hasta completar los controles pendientes.

## Cambios
- Android y web: no navegar directamente a URLs suministradas por adjuntos;
  restringir orígenes de archivos a almacenamiento KLK o blobs descifrados
  registrados; guardar contenido como datos, no como página activa; limitar
  lectura por streaming a 20 MiB (límite existente de adjuntos, no de respaldos).
  Alertar antes de descargar tipos potencialmente ejecutables. PDF Android
  conserva el lector nativo y verifica la cabecera; en web se descarga.
  El análisis de nombre/MIME no es un antivirus ni certifica la seguridad de archivos.
- Supabase: verificar algoritmo/claims del ID token Firebase, acotar UID y
  token, leer JSON con límites reales; cubrir media, push, asistente, transporte
  de claves. Exigir autenticación reciente para eliminación de medios.
- Limitar creación de tickets multimedia y acotar el limitador de León.
  Los límites son por instancia: no equivalen a cuotas distribuidas ni App Check.
- APK: rechazar paquetes depurables además de la firma e identificador existentes.
- Integrar pruebas defensivas en los flujos Android y web; añadir auditoría
  de dependencias sin ejecutar scripts ni desplegar. No aplicar cambios
  mayores automáticos ni modificar claves, formato de cifrado o sesiones.

## Evidencia
- 15 pruebas focalizadas aprobadas (seguridad y galería).
- 368 de 372 pruebas locales no-emulador aprobadas. Las mismas cuatro
  fallan en la base intacta: tres pruebas experimentales de barba obsoletas
  y una prueba de stickers que requiere Chromium funcional.
- 49 scripts JS inline pasan node --check; bash -n y git diff --check correctos.
- Resolución temporal npm (sin lockfile previo): raíz 27 alertas:
  1 crítica, 11 altas, 15 moderadas; omitiendo dev, 0.
  Backend Firebase: 8 moderadas; prototipo E2EE: 0.
  npm audit fix sin --force en directorio temporal dejó 26 alertas,
  incluida la crítica y las 11 altas. No se aplicó a la rama: faltan pruebas
  de las versiones y varios cambios mayores (Firebase CLI/SDK y herramientas).
  La auditoría npm no cubre SDK remotos, npm: de Deno, Gradle ni configuración desplegada.
- Sin SDK Android, Deno ni Chromium funcional en este entorno; no hay
  evidencia nueva de emuladores ni teléfonos reales. No se genera APK.

## Bloqueos de lanzamiento
- Aislar y validar Firebase/Supabase en staging; comprobar RLS/bucket privado,
  reglas, revocación de tokens y App Check en modo observación antes de exigirlo.
- Confirmar controles de invitaciones/QR y antiabuso existentes (rollout
  securityConfig); no activar a ciegas para evitar romper clientes antiguos.
  Añadir cuotas distribuidas y protección de registro/push. Verificar MFA y
  reautenticación de operaciones sensibles; no forzar cierre de sesiones.
- Auditar dependencias restantes y fijar versiones/hashes de SDK remotos; validar
  actualización de herramientas con emuladores y flujo de compilación firmado.
- Auditar revisión de integridad Play Integrity/alternativa para distribución
  fuera de Google Play y actualizar sin perder datos con el certificado original.
- Verificar E2EE grupal por separado, sin afirmar que ya está completo.
- Pruebas reales Android y web (PDF, documentos, estados, envío, latencia,
  llamadas, sesión, privacidad y backups). No inspeccionar mensajes descifrados
  en servidor ni usar servicios externos de análisis de archivos.
- Repositorio público: artefactos Actions de una APK de prueba no garantizan
  confidencialidad. Elegir un canal autorizado y privado para entregar la
  APK si se supera la puerta de pruebas y firma.
