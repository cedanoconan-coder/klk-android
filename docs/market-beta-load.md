# Capacidad técnica — prueba controlada local
Ejecutar `npm run test:rules` con el emulador de Firestore (demo-klk). La prueba market-beta-load.rules.test.mjs exige host local, genera 20 cuentas de prueba, 10 conversaciones, 100 mensajes con sobres sintéticos, 20 consultas de historial y 20 rechazos esperados (acceso ajeno y texto claro cuando el flag está activo). Máximo cinco conversaciones en paralelo; informa latencia p50/p95/máxima. No usa producción, no prueba criptografía y no mide capacidad, facturación ni cuotas reales. El éxito requiere cero errores inesperados y ninguna lectura/escritura indebida.

## Puertas antes de ampliar beta real
- Usar exclusivamente cuentas sintéticas y un entorno de pruebas autorizado; no generar tráfico sobre cuentas actuales.
- Medir mensajes, archivos, estados, llamadas, autenticación, reconexión y uso de datos por usuario; registrar solo agregados, sin contenidos ni tokens.
- Medir consumo basal y después de cada escalón, latencia p95 y errores; detener ante errores de permisos inesperados, fallos de entrega, crecimiento anormal o cercanía a cuota. El número de usuarios admisibles depende de uso y cuotas verificadas; 20/100 no son capacidades certificadas.
- Hacer prueba física de Android gama baja/media/alta con conexión débil, actualización firmada y llamadas con pantalla apagada. Probar recuperación con cuenta sintética antes de borrar una instalación.
- Confirmar flags y reglas desplegados, proceso de moderación y borrado efectivo de cuenta. No abrir registro masivo, activar flags ni cambiar facturación automáticamente.
