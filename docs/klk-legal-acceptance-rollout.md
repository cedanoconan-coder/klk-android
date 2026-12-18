# KLK Familia — integración legal (17/12/2026)
Relacionada con #596, #659, #669 y #728. Vista previa, no política vigente.

## Implementado en esta rama
En index.html: menú Perfil > Cuenta y ajustes > Información legal, con seis apartados de consulta; sección equivalente antes del botón Crear cuenta y casilla de simulación sin persistencia. Se reutilizan estilos y controles HTML existentes. Sin nuevas consultas, permisos, dependencias ni listeners. No se cambian flujos de Firebase, Google, confirmación de correo, inicio de sesión, recuperación, contactos o cifrado. No habilita eliminación de cuenta. No publicar rama ni APK oficial.

## Puertas para activar aceptación real
1. Aprobar textos completos, titular, contacto, audiencia, conservación, derechos y alcance real. Publicar páginas públicas HTTPS sin autenticación y versionar de forma inmutable términos y aviso de privacidad; no aceptar borradores.
2. Mostrar enlaces completos y aceptación explícita sin casillas premarcadas. Separar los consentimientos opcionales (contacto invitador, permisos y funciones) de los términos y constancia de lectura de privacidad.
3. Capturar solo versión de términos, versión de aviso, UID derivado de autenticación y sello temporal del servidor. No recopilar IP, huella del dispositivo, conversaciones ni claves para esta finalidad sin evaluación específica. Diseñar conservación y acceso restringido. No afirmar que una casilla demuestra lectura.
4. Asegurar la aceptación dentro de la misma transacción que crea users/{uid} y consume invitación; contemplar los tres caminos actuales: correo ya verificado, activación tras enlace de correo y nuevo Google. Revalidar versión aprobada y sesión. No consumir invitación ni crear perfil activo si falta aceptación. Preservar el flujo de inicio para cuentas existentes y recuperación; definir tratamiento de cambios materiales sin bloquear indebidamente acceso a datos. No confundir la cuenta Auth pendiente con perfil activado.
5. Diseñar reglas de Firestore en emulador: aceptar únicamente versión aprobada, propietario autenticado y sello del servidor; impedir creación de perfil sin constancia cuando se habilite la nueva política. La aceptación no debe ser editable por terceros, publicarse en directorio ni guardarse en texto libre. Usar transición compatible con clientes existentes; no desplegar reglas de bloqueo antes de tener candidato compatible.
6. Validar con cuentas sintéticas y pruebas de emulador: sin casilla no activar, versiones viejas rechazadas, no permitir UID ajeno, reintento idempotente, enlace de correo tras reinicio, Google existente y nuevo, invitación agotada, desconexión y cambio de política durante registro. Probar actualización sin pérdida de sesión ni claves en Android y web. Validar que no existe aceptación de borrador.
7. Aprobación jurídica y del propietario, comprobación de páginas públicas, despliegue coordinado y gradual. Mantener deshabilitada la eliminación de cuenta hasta que el proceso real esté probado.

## Verificación de esta etapa
Inspección de diff y anclas únicas de HTML. La casilla de simulación carece de name y no está dentro del formulario de autenticación. No es required y no tiene controlador ni escritura. Pendiente revisión visual física, CI y pruebas de la etapa de aceptación efectiva. No cerrar #596 ni declarar cumplimiento por esta vista previa.
