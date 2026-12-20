# Requisito de completitud funcional — KLK Familia

No es suficiente que una opción se vea: cada función debe tener controles operativos, menús contextuales/desplegables, opciones de configuración pertinentes y un resultado verificable en Android y web. No añadir botones sin acción real. Mantener la identidad visual KLK, sin copiar diseños propietarios.

## Criterios de aceptación transversal
- Acceso fácil desde la pantalla correspondiente, navegación de regreso, cierre o cancelación sin perder datos.
- Controles de configuración y gestión acordes con la función y permisos; selección y filtros cuando el volumen de contenido lo requiera.
- Estados vacío, ocupado, éxito, error y reintento cuando aplique. Las acciones irreversibles muestran su alcance y requieren confirmación explícita.
- Aislamiento por cuenta y conversación, permisos verificados por el backend, estado de privacidad y cifrado preservados.
- Prueba de botones, menús, navegación, persistencia, errores, permisos y accesibilidad; no considerar aprobada una función únicamente por una prueba estática.

## Matriz de verificación para el lanzamiento
| Área | Controles que deben verificarse | Estado de esta revisión |
| --- | --- | --- |
| Chats | búsqueda, anclado/favoritos, archivo, silenciar, privacidad, fondo, temporal, cifrado, vaciar, bloquear, reportar; mensajes copiar, responder, seleccionar, editar cuando aplique, reenviar, eliminar | Inventario estático y flujos existentes; faltan pruebas funcionales integrales Android/web. |
| Archivos del chat | búsqueda, tipo, disponibilidad, orden, seleccionar disponibles, quitar selección, descargar, reenviar y eliminación con alcance explícito | Implementado y verificado en PR #747 (controlador y Chromium). La nueva etapa añade audios, stickers y exportación en KLK Media; CI y APK pendientes. |
| Grupos | crear, invitar, cancelar invitación, modificar nombre, administrar participantes, transferir administración, salir, cerrar, archivar, ocultar, vaciar local, silenciar y avisos | Integrado en candidato #746; reglas y pruebas automatizadas aprobadas. Notificaciones de segundo plano requieren backend y prueba física. |
| Estados | crear, editar, publicar, audiencia, ver, reaccionar/responder, eliminar propio y controles de reproducción | Pendiente auditoría integral de acciones/estados en dispositivos. |
| Llamadas | iniciar/responder/rechazar, micro/cámara, giro, finalizar, minimizar, participantes, diagnósticos e historial | Confirmar permisos, acciones con pantalla apagada, reconexión y pruebas cruzadas de Android/web. |
| Directorio/contactos | búsqueda, perfil, QR e invitación aprobada, contactos existentes, favoritos, bloqueos y reporte | Pendiente auditoría funcional integral. |
| Respaldo y recuperación | alcance, destino, frecuencia, copia manual, guardado, recuperar, errores, historial recuperado | Integrado en #746, Chromium y pruebas automatizadas aprobadas; respaldo aún con límites, sin garantía de restaurar todos los adjuntos y grupos. |
| Almacenamiento | medición, desglose, limpieza segura, archivos por conversación, manejo de descargas | Centro de almacenamiento #746 y exportación/medición de carpetas KLK Media Android. Faltan inventario real de bytes por chat, configuración de descarga automática por red y prueba física del nuevo flujo. |
| Stickers, multimedia, herramientas y cuenta | crear/editar/guardar/quitar, opciones de uso, controles de reproducción, privacidad/seguridad, eliminar cuenta con contraseña y confirmación, soporte | Auditoría funcional por pantalla pendiente; cuenta #734 requiere puerta de despliegue separada. |

## Límites de esta etapa
La galería refleja el historial cargado y no toda la base de datos; no mide bytes ni modifica la configuración de descarga automática. Excluye mensajes temporales/de una sola vista; la etapa KLK Media añade stickers y notas de voz ordinarios. La exportación compartida no se habilita en chats privados. Los cambios de filtros descartan la selección para impedir acciones sobre archivos ocultos; archivos pendientes no se seleccionan. Se verifica la vigencia de la huella del registro y la cuenta antes de ejecutar acciones. La eliminación para todos solo aparece cuando todos los elementos seleccionados pertenecen al emisor; no convierte una cancelación en una eliminación local y muestra fallos parciales. Las pruebas simulan las referencias de Firestore y no eliminan datos reales. No publicar sin CI y evaluación en dos teléfonos; no activar servicios privados ni cambiar producción.
