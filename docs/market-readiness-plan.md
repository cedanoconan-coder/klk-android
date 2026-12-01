# KLK Familia: mejoras para competir

## Alcance

Este plan cubre la aplicación y Firebase. La recuperación de servicios externos de archivos queda fuera de este trabajo, como pidió Conan.

## Ya implementado en esta rama

- Los mensajes de voz fallidos se guardan en IndexedDB por cuenta y pueden reintentarse después de cerrar y volver a abrir KLK, sin volver a grabarlos. Si el navegador no permite persistirlos, la app avisa que no debe cerrarse.
- Cada archivo multimedia conserva el chat donde comenzó la carga; un error de notificación no convierte en fallida una carga terminada.
- Se añadió “Reportar contacto” al perfil, con categorías de spam, acoso, suplantación, contenido inapropiado y otros.
- Las reglas mantienen los reportes privados: cada usuario solo puede crear y consultar su reporte, una vez por contacto; no puede editarlo ni borrarlo. La cuenta administradora puede revisar la colección y marcar el resultado, sin borrar el reporte.
- Se añadió una bandeja de moderación visible solo para la cuenta administradora y un aviso de privacidad dentro de la app que informa que los chats aún no tienen cifrado de extremo a extremo.
- Las invitaciones ahora tienen un enfriamiento de cinco minutos por cuenta, protegido por una escritura atómica en Firestore. Las reglas exigen que el próximo permiso quede entre cuatro y seis minutos desde la hora del servidor para tolerar diferencias de reloj.
- Se agregó una lista para comprobar la experiencia con dos teléfonos.

## Pendiente antes de habilitar estas mejoras en producción

- Publicar las reglas nuevas de Firestore. Hasta entonces, el formulario de reportes y el límite de invitaciones no funcionarán con la configuración de seguridad de producción.
- Publicar las reglas que permiten la bandeja administrativa y definir el procedimiento de respuesta y conservación de reportes.
- Probar con dos cuentas en dos teléfonos: envío y recepción de texto, persistencia al cerrar/reabrir el chat, bloqueo, reporte, notificaciones, botón Atrás, llamadas y actualización de APK conservando los datos.
- Confirmar que la APK publicada se firma con la misma clave permanente para permitir actualizaciones sobre instalaciones existentes.

## Trabajo de seguridad por completar

- **Cifrado de extremo a extremo:** no está implementado y el aviso en la app ahora lo declara. Requiere escoger y revisar un protocolo mantenido, definir el manejo de dispositivos y recuperación, e integrarlo en web y Android de forma compatible.
- **Eliminar cuenta y datos:** no ofrecer un botón que borre solo el acceso y deje mensajes o perfil atrás. Hace falta una operación autenticada y coordinada que borre o anonimice datos del usuario, relaciones, tokens y contenido asociado, con una política de conservación clara.
- **Privacidad y condiciones:** publicar política de privacidad, términos, canal de soporte y una explicación sencilla de qué datos se guardan y quién puede verlos.
- **Abuso y spam:** aplicar límites también a acciones repetitivas de mensajes y solicitudes, y observar su efecto para no bloquear el uso normal.
- **Recuperación:** definir una opción segura para recuperar la cuenta y decidir qué pasa con el historial al cambiar de teléfono.

## Lista de verificación de lanzamiento

1. Publicar y revisar las reglas de Firestore en un entorno de prueba.
2. Crear dos cuentas de prueba y verificar texto, bloqueo, denuncia y límite de invitaciones.
3. Probar notificaciones en primer plano, segundo plano y con pantalla bloqueada.
4. Probar volver desde un chat y llamadas de voz/video.
5. Instalar una compilación nueva sobre la anterior sin desinstalar y comprobar que conserva sesión y datos.
6. Revisar errores y permisos con registros que no incluyan el contenido privado de mensajes.
7. Hacer una beta pequeña, corregir los problemas observados y después preparar distribución por Google Play.

## Estado de esta rama

Los cambios viven en `codex/market-readiness-phase1`. No se han publicado en la rama principal ni se han validado en dispositivos. Las partes que necesitan pruebas reales, publicación de reglas o decisiones de seguridad siguen pendientes; no se deben dar por terminadas hasta completarlas.
