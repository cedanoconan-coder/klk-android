# KLK Familia — diseño de respaldo integral cifrado

Estado: diseño inicial; no habilita ni modifica respaldos de producción.

## Hallazgos de la implementación existente

- `klk-recovery-backup.js` respalda claves E2EE en un sobre AES-256-GCM con PBKDF2-SHA-256 (600.000 iteraciones). Drive usa `appDataFolder` y conserva versiones.
- `klk-backup-schedule.js` guarda la programación en IndexedDB y ejecuta vencimientos cuando la app está abierta, desbloqueada, visible y conectada. El temporizador en página no garantiza ejecución con la app cerrada.
- En web, `perform()` solo sube el archivo de claves a Drive.
- En Android, la programación puede escribir un archivo de chat, pero el registro guarda la selección de un solo chat. La función actual del archivo de chat limita a 500 mensajes y 15 MiB, y el visor es de solo lectura.
- `klk-chat-archive.js` lee la subcolección `conversations/{id}/messages`, descifra mensajes individuales con `klkPrepareDmE2EE` y adjuntos con `decryptAttachment`. No demuestra cobertura de grupos.
- El plugin Android escribe en una carpeta SAF elegida por el usuario y valida el formato del sobre, pero no crea por sí solo una copia incremental ni un manifiesto verificable.

## Decisiones de seguridad

1. Mantener intactos los formatos y rutas de recuperación actuales hasta que exista migración probada.
2. No guardar frases, claves sin cifrar ni tokens OAuth en Firebase, Drive o logs.
3. Cifrar cada bloque con AEAD y vincularlo mediante AAD a cuenta, ID de copia, versión de formato y número de bloque.
4. El manifiesto también debe quedar autenticado/cifrado; registrar por elemento si se incluyó, omitió o no se pudo recuperar.
5. No marcar una copia como válida hasta verificar hashes, tamaño, autenticidad y lectura de todos los bloques.
6. Conservar siempre la última copia válida y todas las versiones previas durante la primera entrega.
7. Excluir mensajes temporales, eliminados para la cuenta, de una sola vista, no autorizados o fuera del alcance de claves disponibles.
8. La restauración inicial será de previsualización y restauración controlada; no insertar en chats activos hasta definir IDs idempotentes y reglas de autorización.

## Fases de implementación

### Fase A — inventario y formato
- Inventariar conversaciones individuales y grupales compatibles usando membership del servidor.
- Definir paginación estable, cursor y detección de cambios durante el respaldo.
- Definir manifiesto, bloques, hashes, límites y versión de formato.
- Tests puros para serialización, cifrado, corrupción, truncamiento, bloques ausentes y límites.

### Fase B — exportación
- Exportar todos los chats soportados con el motor E2EE existente; no inferir compatibilidad de grupos sin localizar su protocolo.
- Incluir adjuntos disponibles y descifrados únicamente en memoria antes de sellarlos en el paquete.
- Reanudar por bloques y mantener el estado local protegido.
- Adaptar destino Drive y Android SAF con escrituras temporales y confirmación final.

### Fase C — validación y restauración
- Verificar manifiesto, hashes y descifrado completo antes de confirmar una copia.
- Implementar previsualización y restauración idempotente en un entorno limpio.
- No sobrescribir ni duplicar mensajes existentes.
- Reportar de forma explícita mensajes/medios que ya no existan o cuyas claves falten.

### Fase D — programación y pruebas en dispositivos
- Reutilizar frecuencias diarias, semanales y mensuales.
- Evaluar WorkManager nativo para Android; la programación actual basada en página no funciona con garantía cuando la app está cerrada.
- Mantener la ejecución web limitada a la sesión activa salvo que se implemente un backend seguro y autorizado.
- Ejecutar tests automatizados y pruebas reales en Android 14 y 15 antes de publicar.

## Criterio de aceptación

Una copia se etiqueta como completa solo cuando su manifiesto y todos los bloques incluidos superan la verificación criptográfica y se puede abrir/restaurar en una instalación limpia de prueba. Una copia parcial nunca sustituye a una copia válida anterior.
