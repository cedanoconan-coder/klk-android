# Antiabuso: despliegue gradual
## Alcance
Solicitudes QR: intervalo mínimo de 5 segundos por cuenta; invitaciones nuevas: 60 segundos por cuenta. Los límites no restringen la redención de invitaciones existentes ni mensajes, ni eliminan cuentas. No sustituyen límites diarios, App Check, protección de Auth, moderación ni controles de creación de cuentas. Se rechazan solicitudes QR dirigidas a identidades sin perfil activado.

## Activación
1. Aprobar CI, revisar reglas y validar las escrituras atómicas en emulador.
2. Desplegar reglas en entorno de prueba con securityConfig/antiAbuse ausente o enforced=false. El servidor permite clientes antiguos; los nuevos intentan registrar el guard junto con la operación.
3. Publicar cliente compatible, probar solicitudes QR, creación/redención de invitaciones, actualizar sin borrar datos y verificar que se conserva acceso.
4. Cuando todos los clientes de la beta sean compatibles, el administrador puede establecer securityConfig/antiAbuse con enforced=true usando consola o SDK administrativo. Los clientes no pueden modificar el interruptor ni borrar el guard. No activar antes de verificar compatibilidad.
5. Confirmar que la segunda solicitud/invitación inmediata es rechazada incluso desde cliente antiguo; repetir después del intervalo, y comprobar solicitudes recibidas. Medir lecturas/escrituras adicionales.
6. Si hay un problema operativo, el administrador puede volver a enforced=false temporalmente. No borrar registros ni revocar invitaciones para recuperar compatibilidad.

Los tiempos son iniciales y se deben ajustar según la beta. No se almacenan contenidos de chats ni claves. Cada cuenta tiene hasta dos documentos de guard, con el identificador de la última operación y su hora. El control es por cuenta y no bloquea abuso distribuido. No se activa producción desde este PR.
