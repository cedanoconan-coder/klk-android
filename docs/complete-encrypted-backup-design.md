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


## Mapa real de datos y límites confirmados en el código

- Mensajes directos: `conversations/{conversationId}/messages`. El índice de chats se consulta por `members array-contains uid`; el archivo actual limita el inventario a 250 chats y 500 mensajes por chat.
- Mensajes de grupo: `klkGroups/{groupId}/messages`. El mapa E2EE del repositorio advierte que las reglas actuales de grupos solo aceptan `uid`, `text` y `createdAt`; no existe aún un protocolo de grupo cifrado completo y validado. Por tanto, no se debe anunciar ni exportar contenido de grupo como respaldo E2EE completo en esta fase.
- Adjuntos: se almacenan en Supabase Storage y los documentos de mensaje conservan rutas. El exportador actual solo puede incluir adjuntos que sigan disponibles, cuya autorización de miembro siga vigente y cuyas claves estén en el almacén E2EE local.
- Claves de sala: el archivo actual de recuperación tiene su propio formato y flujo de Drive. El nuevo paquete no sustituye ni modifica ese formato; la integración deberá incluir un paso de recuperación de claves compatible y una comprobación de que cada sobre puede abrirse.
- Google Drive: el código actual utiliza el espacio privado `appDataFolder` y OAuth con scope `drive.appdata`. La nueva subida debe usar el mismo espacio privado, pero con nombre y `appProperties` distintos para identificar `klk-full-backup-v1`, cuenta, fecha y estado de verificación.
- Android: el plugin actual guarda archivos mediante SAF. Antes de anunciar programación con la app cerrada, se requiere un worker nativo persistente (WorkManager) y pruebas de permisos/continuidad; un temporizador JavaScript no es suficiente.

## Contrato de inventario para la integración

El recolector futuro debe producir registros normalizados con IDs estables y tipo explícito, por ejemplo `conversation`, `direct-message`, `attachment`, `room-key-reference` y `backup-report`. No debe guardar tokens, credenciales, frases de recuperación ni claves E2EE en claro.

Cada registro debe indicar procedencia, ID de conversación, ID de mensaje/adjunto, fecha del servidor y estado de recuperación. Los datos de mensaje solo se incorporan después de descifrado E2EE satisfactorio y verificación de remitente/dispositivo. Los adjuntos se incorporan solo después de comprobar autorización, descargar ciphertext, autenticar/descifrar y validar tamaño/hash. Si un elemento falla, se registra como omitido/no recuperable; el respaldo no se etiqueta como completo.

Los IDs de mensaje y adjunto se conservan como identificadores de origen para deduplicación y auditoría, no como permiso para reinsertar. La restauración inicial será una vista de lectura/recuperación local; escribir de vuelta en Firestore requiere una fase separada con reglas, transacciones y una estrategia de idempotencia probada.

## Alcance de la primera versión funcional

La primera versión conectada podrá declarar cobertura solo para conversaciones directas que el usuario pueda leer y descifrar completamente, dentro de límites explícitos de paginación y tamaño. Los grupos se mostrarán como no compatibles hasta que el protocolo de grupo, sus reglas y la rotación de claves estén implementados y probados. El informe distinguirá claramente: completo, parcial, omitido y no recuperable.

No se debe usar la palabra «completo» para una copia que no incluye todos los mensajes elegibles, adjuntos elegibles y referencias de claves necesarias, o que no haya superado una restauración de prueba.


## Límite de exploración del inventario

El inventario directo ahora tiene un máximo independiente de 5.000 documentos de conversación explorados por ejecución, además del límite de 250 chats incluidos. Esto evita que una cuenta con muchos grupos u otros documentos no compatibles fuerce un recorrido ilimitado. Si el límite de exploración se alcanza y Firestore indica que hay más páginas, el resultado se marca como cobertura parcial. El conteo de documentos explorados forma parte del resultado para auditoría. Este límite no convierte el inventario en una exportación multi-chat: el generador programado aún procesa el chat seleccionado.

## Estado de integración en la rama feat/complete-encrypted-backups

La rama ahora conecta el respaldo programado de Android para el chat directo seleccionado con el formato autenticado `klk-full-backup-v1`:

- El exportador conserva el ID de origen de cada mensaje y usa el descifrador E2EE existente; no exporta claves de sala en claro.
- Los registros normalizados y los fragmentos de adjuntos se sellan en bloques AES-256-GCM con manifiesto autenticado.
- El archivo nuevo se guarda junto al archivo de chat cifrado anterior y al respaldo de claves; los formatos anteriores no se sobrescriben.
- El visor de solo lectura reconoce el sobre nuevo, verifica todos los bloques y reconstruye el chat para previsualización.
- Se añadieron pruebas para fragmentación de adjuntos, reconstrucción y ciclo cifrar/abrir.

Límites que siguen vigentes: esta integración cubre únicamente el chat directo que el usuario seleccionó, con el máximo actual de 500 mensajes y 15 MiB del exportador existente. No es todavía un respaldo de todos los chats, no incluye grupos y no convierte una ruta de adjunto ausente en un archivo recuperable. La programación continúa dependiendo de que KLK esté abierta, desbloqueada, visible y conectada. La restauración permanece en modo de lectura; no escribe mensajes de vuelta en Firestore.

No se debe anunciar esta fase como respaldo integral completo ni fusionarla/publicarla hasta que CI termine y se complete la expansión multi-chat, la verificación de cobertura/adjuntos y las pruebas de restauración en instalación limpia.


## Límites agregados del sobre cifrado

El formato `klk-full-backup-v1` ahora rechaza el paquete antes de cifrar si excede 10.000 elementos, 16 MiB de contenido plano agregado, 2 MiB por elemento o 256 bloques de datos y 24 MiB de contenido Base64 cifrado. El lector valida tamaño y forma de cada bloque antes de derivar la clave o descifrar, y vuelve a comprobar el total declarado en el manifiesto autenticado. Estos topes reducen el riesgo de consumo excesivo de memoria y paquetes desproporcionados; no amplían por sí mismos la cobertura funcional ni convierten el exportador de chat seleccionado en multi-chat.


## Primer soporte puro para varios chats directos

Se añadieron funciones de empaquetado y reconstrucción para una colección de hasta 250 conversaciones directas dentro de un mismo sobre. Cada chat conserva sus IDs de origen, mensajes, fragmentos de adjuntos e informe individual; un índice autenticado relaciona las conversaciones y sus conteos. El visor de archivo ahora puede mostrar una colección multi-chat en modo de solo lectura. Esta fase añade el formato y la lectura, pero todavía no conecta el programador con la exportación de todos los chats ni demuestra restauración a Firestore. El límite agregado del sobre (16 MiB) puede hacer que una colección grande se rechace; no se debe presentar como copia completa si el inventario o cualquier chat queda parcial.


## Candidato de fiabilidad del respaldo programado — 19/12/2026

Se identificó una incompatibilidad verificable en main: el programador escribía `klk-full-backup-*.json`, pero el componente Android solo aceptaba `klk-claves-*.json` y `klk-chat-*.json`. El candidato admite los tres nombres de acuerdo con el tipo de sobre cifrado y exige lectura/escritura de la carpeta. Después de guardar, vuelve a leer el documento recién creado y compara SHA-256 y tamaño antes de informar éxito. No borra copias anteriores; ante error intenta retirar exclusivamente el archivo nuevo no verificado.

El programador abre y verifica cada bloque del sobre de chats antes de escribirlo, exporta las claves después de preparar los chats, y distingue las copias solo de claves de las de chats. Los mensajes recuperables se conservan incluso si algunos adjuntos fallan o un chat está vacío, con informes autenticados; archivos parciales llevan `partial-` en el nombre. Las omisiones se clasifican conservadoramente como cobertura parcial, incluso si hubo exclusiones intencionales por privacidad. La interfaz ya no presenta fechas históricas de cobertura desconocida ni copias solo de claves como respaldo completo de conversaciones. Las copias normales y parciales son de solo lectura; restaurar al historial activo sigue pendiente. El límite de 500 mensajes por chat y el tamaño agregado no se amplían en esta fase; si se alcanza un límite duro de contenido/inventario se cancela el paquete de chats y se preservan archivos anteriores.

Se requieren pruebas físicas Android de SAF, reanudación tras cierre, corrupción/almacenamiento incompleto, carpeta con permiso revocado y reinstalación con una copia existente. Los tests Node ejercitan formatos, informe, compatibilidad de nombre y contrato de lectura posterior; no ejecutan el sistema de archivos Android real. No publicar ni modificar producción hasta validar.
