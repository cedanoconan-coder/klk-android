# KLK Familia: plan para estar lista para competir

## Estado verificado

- La grabación de notas de voz funciona, pero el proyecto Supabase **Klk-familia** figura inactivo y la organización tiene una restricción de servicio. El intento de restauración fue rechazado; hay que levantar la restricción en Supabase antes de que audio y fotos vuelvan a subirse.
- La app utiliza Firebase/Firestore para mensajes y Supabase Storage para archivos multimedia.
- El puente de mensajería directa sin internet fue retirado. KLK no debe anunciar envío entre teléfonos sin internet.
- La rama de trabajo `codex/market-readiness-phase1` contiene la primera mejora de fiabilidad del flujo multimedia.

## Orden de implementación

### P0 — Recuperar la operación multimedia
- Levantar la restricción del proyecto Supabase y confirmar que Edge Function `media` y el bucket privado `Chat-media` estén disponibles.
- Después, probar una foto y una nota de voz de ida y vuelta entre dos teléfonos.
- Mantener visible el error y permitir reintentar sin grabar de nuevo.

**Bloqueo actual:** requiere una acción del propietario en la organización de Supabase; el código de la app no puede quitar una restricción de facturación/servicio.

**Seguridad:** las nuevas reglas de reportes están en esta rama y deben publicarse en Firebase antes de que el formulario funcione en producción.

### Lista de verificación con dos teléfonos
1. Instalar la misma APK firmada en ambos teléfonos e iniciar sesión con dos cuentas diferentes.
2. Enviar mensajes de texto en ambas direcciones; comprobar que aparecen una sola vez y permanecen al cerrar y volver a abrir el chat.
3. Probar notificaciones con KLK abierta, en segundo plano y con la pantalla bloqueada.
4. Abrir y cerrar conversaciones con el botón Atrás; comprobar que regresa a la lista.
5. Bloquear un contacto y confirmar en el otro teléfono que no puede iniciar conversación ni llamada; desbloquear y repetir.
6. Enviar un reporte y verificar que el usuario no reportado no puede leerlo; los reportes se revisan con acceso administrativo.
7. Probar llamadas de voz/video y recuperación tras cortar la conexión.
8. Instalar la siguiente APK sobre la anterior sin desinstalar y confirmar que la cuenta y los chats siguen disponibles.
9. Tras restablecer el servicio multimedia, repetir los pasos de foto y nota de voz en ambas direcciones.

### P1 — Fiabilidad y pruebas de uso real
- Verificar texto, fotos, audio, llamadas, notificaciones con la app en segundo plano, botón Atrás y actualización del APK sin perder la sesión.
- Comprobar cada flujo con dos cuentas y registrar errores sin guardar contenido privado.
- Confirmar límites de tamaño, respuestas de carga y recuperación ante fallos de red.

**Implementado en la primera rama de trabajo:** una nota fallida queda disponible para reintento mientras KLK permanece abierta; los adjuntos quedan ligados al chat donde se iniciaron; un fallo de notificación ya no presenta una carga completada como fallida. La nota pendiente todavía no sobrevive a cerrar la app; persistirla localmente es una mejora siguiente.

### P2 — Privacidad y seguridad
- Revisar reglas de Firestore, medios privados, perfiles públicos y estados con dos cuentas.
- Diseñar cifrado de extremo a extremo usando un protocolo auditado; no inventar criptografía propia ni prometer E2EE antes de verificarla.
- Definir copias de seguridad y recuperación de cuenta sin exponer claves ni contenido.

### P3 — Protección de miembros
- El bloqueo de contactos ya existe en el código. En esta rama se añadió un formulario de denuncia privado: cada miembro puede reportar una vez a cada perfil, y el reporte solo puede consultarlo quien lo creó; la moderación requiere acceso administrativo.
- Antes de habilitar crecimiento, completar límites contra invitaciones y mensajes abusivos, y revisar los controles de privacidad.
- Añadir eliminación de cuenta y datos con un flujo comprensible.
- Publicar política de privacidad, términos y un canal de soporte.

### P4 — Operación y distribución
- Configurar alertas de cuotas y consumo de medios, monitoreo de errores y respaldos.
- Preparar lanzamiento y actualizaciones firmadas en Google Play.
- Medir estabilidad, entregas correctas, fallos y retención en una beta pequeña antes de abrir el registro.

## Criterio de lanzamiento

No abrir a más usuarios hasta que texto y medios funcionen de forma repetible, los controles de seguridad estén revisados y los costos/soporte estén operativos.
