# KLK Familia — prueba física de eliminación de cuentas (bloqueada hasta staging)

Estado: plan de prueba, no ejecución. Candidato validado en CI: d059883d5a816a286af46ff40d1b657acb9c1906, ejecución 50155196415. El workflow de pull request compila assembleDebug sin artefacto descargable; no confundir con una APK firmada o una actualización oficial.

## Requisitos obligatorios
- Entorno Firebase de pruebas separado, Auth/Firestore/Storage, usuarios y archivos ficticios; entorno Supabase separado o adaptador de prueba. No reutilizar claves, tokens, proyectos, bucket, FCM ni cuentas de producción.
- APK de QA con identificador distinto, nombre visible KLK Familia Prueba, sin canal de actualizaciones oficiales, sin copiar datos privados del dispositivo. Validar firma y artefacto antes de instalar. No desinstalar la app oficial.
- Configuración de solicitud habilitada exclusivamente en staging; ejecución administrativa deshabilitada hasta validar toda la cadena. No habilitar borrado por una prueba de interfaz.
- Dos teléfonos, cuentas A y B ficticias; tercera cuenta C sintética para sucesión de grupo. Usar textos y archivos de prueba sin información personal.

## Casos y criterios
| Caso | Resultado esperado |
| --- | --- |
| Envío de texto, foto y audio A↔B | Entrega normal antes de solicitud |
| Solicitud deshabilitada | Mensaje informativo, ningún dato eliminado |
| Cancelación de confirmación | No se registra solicitud |
| Sesión antigua | Se exige iniciar sesión nuevamente |
| Confirmación reciente | Una solicitud pending; reintento sin duplicados |
| Nueva copia A | Se bloquea al confirmar solicitud; no se toca copia anterior |
| Nueva copia B | Funciona normalmente |
| Subida de perfil A con sesión antigua | Denegada en reglas candidatas |
| Subida B | Permitida |
| Transferencia grupo no cifrado | Solo sucesor autorizado acepta; transacción local preserva historial |
| Grupo cifrado | No se cambia automáticamente |
| Cierre y reinicio de app | Estado de solicitud persiste; sin falsa confirmación de borrado |

## Evidencia y condición de salida
Registrar versión y hash, modelos/Android, cuenta sintética, caso, esperado/observado, captura sin datos sensibles. No marcar casos como aprobados sin ejecutarlos. No habilitar borrado definitivo hasta verificar inventarios, referencias, cargas, retención, copias, claves, canal web y aprobación legal. La versión oficial y los datos reales permanecen intactos.

## Configuración QA: comprobación preliminar
Identidad propuesta: com.klk.familia.qa, nombre KLK Familia Prueba. Se agregó scripts/qa-config-preflight.mjs con pruebas sintéticas para rechazar identificadores de producción conocidos, google-services.json de otro proyecto, endpoints Supabase no válidos y canal de actualización oficial activo. Todavía no está conectado a una compilación instalable ni garantiza por sí solo aislamiento: queda revisar todos los recursos empaquetados, scripts nativos, URLs, credenciales públicas, reglas, tokens y tráfico de red de la APK, así como verificar el entorno real. No existe una configuración de staging verificada. Crear primero un proyecto Firebase exclusivo QA y un proyecto Supabase separado o entorno local de pruebas; no introducir secretos de servidor en la APK o GitHub. No reutilizar el proyecto León ni KLK de producción. No publicar ni distribuir hasta completar las verificaciones.
