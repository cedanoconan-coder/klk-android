# KLK Familia — prueba integrada de recuperación
Candidato de las mejoras #735, #736 y #737, sin cambios de producción.
Esta rama solo genera artefactos APK firmada de prueba y previsualización web. No debe fusionarse su configuración de disparo temporal ni publicarse una actualización oficial.

## Prueba con cuentas de ensayo en dos teléfonos
1. No desinstalar la aplicación principal ni borrar sus datos/llaves. Preparar un segundo dispositivo aislado con una cuenta de prueba y verificar que ambos dispositivos pueden abrir el chat de ensayo.
2. Enviar texto, foto, nota de voz y documento permanentes. Incluir un temporal/una sola vista y un mensaje que se elimine antes de la exportación.
3. Crear una copia de recuperación de claves y una copia cifrada de chats con una frase de prueba. Guardar una versión anterior y comprobar la nueva cobertura (incluidos, omitidos, no recuperables). Comprobar archivo válido tras lectura de retorno.
4. Abrir Historial recuperado del chat correcto, seleccionar la copia y desbloquearla. Comprobar que un chat ajeno y una cuenta distinta no la pueden abrir; contraseña incorrecta no revela datos. Los temporales/eliminados antes de exportar no se incluyen.
5. Conservar copia cifrada local en el segundo dispositivo, reiniciar y volver a abrirla con la frase. Desactivar/redesconectar y verificar el bloqueo del visor vinculado al mensaje.
6. Solo si se reproduce un fallo de descifrado permanente en una cuenta de ensayo, comprobar Recuperar de copia. El mensaje original debe seguir autorizado y coincidir exactamente con su huella. No debe cambiar el historial en ninguno de los dispositivos, ni crear recibos. Copias antiguas solo en visor independiente.
7. Verificar uso normal de chat, notificaciones con pantalla apagada, llamadas, estados y scroll. No migrar ni eliminar cuentas reales.

## Criterio de publicación
Revisar resultados de CI en esta rama, verificar firma y actualización sobre APK previa, comprobar físicamente Android 14/15 y obtener aprobación antes de fusionar los PR base o publicar. El respaldo abarca chats directos con límites; no restaura automáticamente el historial activo, grupos ni garantiza ejecución con la aplicación cerrada.
