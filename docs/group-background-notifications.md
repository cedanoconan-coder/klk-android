# Avisos de grupos KLK (candidato Android)

Estado: **borrador, desactivado por defecto**. No se ha desplegado la función Edge ni las reglas de este cambio.

- Reutiliza la función Supabase `klk-push` y Firebase Cloud Messaging existentes. No añade un proveedor de pago. Sí añade lecturas de Firestore, una reserva por mensaje y solicitudes al servicio Edge cuando el piloto está activo.
- Los miembros de grupos tradicionales pueden optar por avisos de Android en segundo plano, pausarlos 8 horas, 7 días o indefinidamente, y reactivarlos. Esta preferencia de cuenta se guarda en `users/{uid}/groupPushPrefs/{groupId}`; la opción de sonido local sigue siendo independiente. Ausencia de preferencia significa desactivado.
- La función valida el token, autoría, antigüedad, perfil activo, membresía vigente, grupo abierto, no piloto E2EE y preferencia. Solo envía a tokens Android que anuncian compatibilidad. No transmite texto, nombre del grupo, nombre del remitente ni archivos. Una reserva atómica por mensaje limita repeticiones. El receptor verifica usuario y expiración; al tocar el aviso, el cliente confirma membresía con una lectura al servidor, no con caché.
- Es aviso de mejor esfuerzo después de confirmación del mensaje: sigue el patrón existente de KLK (el cliente emisor solicita el aviso). No garantiza entrega si el emisor se cierra antes de solicitarlo, falla la red, Android fuerza la detención o FCM no acepta el token. Web puede enviar el aviso, pero aún no recibe avisos de grupos con el navegador cerrado. No se cambian llamadas ni avisos de chat directo.
- No hay E2EE de grupos tradicionales en esta fase. El piloto cifrado queda excluido. El cliente nativo agrupa avisos por grupo; no hay texto en pantalla bloqueada.
- Las reservas en `klkGroupPushDispatch` incluyen `expiresAt`; antes de habilitación pública, configurar y verificar política TTL de Firestore para esa colección, medir consumo y revisar límites antiabuso. La reserva es at-most-once, no una cola duradera; no reintenta entregas parcialmente fallidas.

## Puertas de prueba (sin publicar cambios)
1. Confirmar CI: reglas emuladas, pruebas Node del flujo, APK Android, regresión de notificaciones directas/llamadas.
2. Aplicar reglas y desplegar en entorno de prueba autorizado, manteniendo `KLK_GROUP_PUSH_ENABLED` ausente o distinto de `true`. Verificar registro Android anterior y actual; el registro normal tiene fallback si la regla del indicador de capacidad aún no existe.
3. Instalar APK en dos teléfonos de prueba con cuentas distintas, aprobar permisos Android. Activar el piloto solo en entorno de prueba: `KLK_GROUP_PUSH_ENABLED=true`. Activar preferencia de grupo en receptor.
4. Probar aviso con receptor en segundo plano/pantalla apagada, abrir grupo desde aviso, pausa y reactivación, mensajes propios, miembros retirados, cambio de cuenta, cierre de grupo, intent obsoleto, duplicados y ausencia de texto privado. Validar que otros grupos y chats directos sigan funcionando.
5. Medir lecturas/escrituras por grupo, latencia, fanout y cuotas antes de habilitarlo al público. Si falla, desactivar la variable en el servicio (no modifica historial) y conservar versión oficial. No prometer entrega garantizada.
