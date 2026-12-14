# Seguridad comercial: registro push y alcance del cifrado
Fecha: 2026-12-14.
## Cambio
Los registros push de propietarios activados requieren timestamp de servidor en cada escritura. Los clientes Android y web actuales ya usan serverTimestamp. Se conserva el acceso de backend y los registros previos; no se borran tokens ni se cambian claves. Las pruebas de emulador cubren actualización, suplantación, acceso no autenticado, lectura y eliminación denegadas. No se añade un límite de frecuencia ni se demuestra revocación de tokens al cerrar sesión.
## Grupos
La colección klkGroups protege lectura y envío mediante membresía y perfil activado. Sus mensajes actuales contienen texto, no sobres E2EE; no afirmar cifrado de extremo a extremo para grupos. Las pruebas negativas cubren terceros, perfiles no activados y suplantación. No cambian el comportamiento ni migran el historial.
## Puertas de lanzamiento
- Confirmar reglas y funciones realmente desplegadas; validar dos dispositivos Android y web, notificaciones entrantes y actualización de registro.
- Verificar indicadores securityConfig/dmE2EE y antiAbuse con administrador autorizado, sin activar hasta comprobar clientes. El control de mensajes directos no cubre grupos.
- Diseñar protocolo de grupos con rotación de claves y membresía verificada, tratamiento de altas/bajas, nuevos dispositivos y migración compatible; pruebas antes de exigir E2EE.
- Revisar revocación de tokens, privacidad de estados y alcance de llamadas, y eliminación de cuenta. No recopilar chats ni secretos para diagnóstico.
No habilitar nuevas políticas globales, abrir registro ni cambiar facturación con este PR.
