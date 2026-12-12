# KLK Familia: recuperación y salida segura

Este documento prepara la reactivación de medios y la validación previa a distribuir KLK Familia. No se deben marcar pruebas como aprobadas hasta conservar evidencia de cada ejecución.

## Estado conocido

- El proyecto Supabase `Klk-familia` (ref `nrnqzzhhvjramxkahkqs`) figura actualmente como `INACTIVE`.
- El cliente de medios usa el bucket privado `Chat-media` y la Edge Function `media`. La función valida el token de Firebase y autoriza las rutas antes de emitir URL firmadas.
- La función acepta imágenes de hasta 10 MiB y audio de hasta 20 MiB; el bucket debe permitir el máximo de 20 MiB.
- El repositorio tiene el botón Atrás corregido y la integración de medios, pero las pruebas reales de dos teléfonos siguen pendientes. CI y simulaciones no certifican recepción física.
- Esta lista no implica que el proyecto esté restaurado, que la función esté desplegada o que los teléfonos hayan pasado las pruebas.

## A. Cuando se recupere el acceso a Supabase

1. Confirmar que `Klk-familia` vuelve a estado saludable y conserva el ref anterior. No crear otro proyecto ni cambiar la URL del cliente sin revisar primero los datos existentes.
2. Confirmar que el bucket `Chat-media` existe, es privado y admite hasta 20 MiB. Revisar que los objetos anteriores sigan presentes.
3. Revisar los secretos de la Edge Function: `SUPABASE_URL` y `SUPABASE_SECRET_KEYS` (o el nombre heredado `SUPABASE_SERVICE_ROLE_KEY`). No copiar secretos a HTML, APK, logs ni commits.
4. Desplegar la versión revisada de `supabase/functions/media/index.ts` con `verify_jwt=false`: la función valida el ID token de Firebase internamente. Confirmar que el proyecto Firebase configurado es `klk-familia`.
5. Revisar y publicar las reglas de Firestore que guardan rutas privadas de medios. No almacenar URLs firmadas como enlaces permanentes.
6. Ejecutar primero las pruebas negativas: sin token, token inválido, UID fuera de la conversación, ruta de otro chat, MIME no aceptado y archivos por encima de los límites deben fallar sin dejar objetos huérfanos.
7. Ejecutar las pruebas positivas con dos cuentas distintas: subir una foto y una nota de voz desde el teléfono A; abrir y reproducirlas desde B. Confirmar descarga tras cerrar y reabrir el chat y que solo miembros autorizados obtienen URL firmada.
8. Revisar logs y uso de almacenamiento después de la prueba. Registrar fecha, versión de función, dispositivos, resultado y cualquier error. Borrar únicamente los archivos de prueba identificados.

## B. Matriz de prueba en dos teléfonos reales

Usar dos Android con cuentas distintas y la misma APK firmada. Antes de instalar encima, confirmar que la firma coincide y que el `versionCode` es superior. No desinstalar la versión existente durante esta prueba.

| Área | Prueba | Aprobación |
|---|---|---|
| Texto | Enviar A→B y B→A con internet; repetir al volver de una interrupción breve | El mensaje aparece una vez en ambos chats, con estado correcto |
| Foto | Enviar, abrir, volver al chat y abrir de nuevo | Se ve completa; cerrar/reabrir la app no la pierde |
| Nota de voz | Grabar, enviar, reproducir en ambos sentidos | Audio audible, duración correcta y sin duplicados |
| Llamadas | Probar llamada entrante/saliente de voz y video | Audio/video bidireccional; finalizar y volver al chat |
| Notificaciones | Con KLK en segundo plano y luego cerrada, enviar un mensaje | Llega la notificación permitida y abre la conversación correcta |
| Botón Atrás | Abrir una conversación y regresar a la lista | Vuelve una vez a la lista, sin cerrar sesión ni dejar pantalla vacía |
| Actualización | Instalar la APK nueva encima de la anterior | Android acepta la actualización y conserva cuenta, chats y ajustes |
| Seguridad | Probar cuenta no miembro contra conversación/archivo | Acceso rechazado; guardar evidencia sin exponer tokens ni contenido privado |

Anotar para cada fila: fecha/hora, versión APK y firma, modelo/Android, cuenta de prueba (alias, nunca contraseña), red, resultado y captura/log con datos personales ocultos.

## C. Privacidad y protección de cuentas antes de crecer

- [ ] Documentar con claridad que el cifrado de extremo a extremo no está implementado/validado todavía. Aclarar qué datos puede leer el servidor mientras tanto.
- [ ] Diseñar E2EE con un protocolo y una implementación revisados por especialistas; no crear criptografía propia. Definir intercambio y rotación de claves, nuevos dispositivos, recuperación y verificación de identidad.
- [ ] No anunciar E2EE ni copias de seguridad cifradas hasta que las pruebas independientes y la recuperación estén terminadas.
- [ ] Completar flujos visibles para denunciar abusos y bloquear contactos; probarlos con varias cuentas.
- [ ] Definir recuperación de cuenta y eliminación/exportación de datos con verificación de identidad y política de retención.
- [ ] Añadir pruebas contra spam, abuso de invitaciones, enumeración de perfiles y accesos cruzados entre múltiples cuentas.

## D. Operación y distribución

- [ ] Publicar política de privacidad, términos y un canal de ayuda que alguien revise.
- [ ] Configurar seguimiento de errores sin registrar mensajes, tokens ni archivos privados; revisar alertas y consumo de Storage.
- [ ] Definir límites, retención y respuesta cuando se alcance la cuota de medios.
- [ ] Preparar distribución y actualización por Google Play, incluida la conservación de la clave de firma.
- [ ] Diseñar copias de seguridad y restauración entre teléfonos. Si se ofrece cifrado de extremo a extremo, que la recuperación use una clave que el servidor no pueda descifrar y que el usuario entienda cómo conservar.

## Criterio de salida

No anunciar “medios restablecidos” hasta completar A. No llamar “probada en teléfonos” la versión hasta completar B con evidencia de ambos Android. Los puntos de C que cambian la seguridad prometida requieren revisión de diseño y pruebas antes de publicar; la lista por sí sola no los implementa.
