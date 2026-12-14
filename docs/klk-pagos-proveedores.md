# KLK Pagos: preparación de proveedores

Estado: laboratorio privado, sin dinero real. La comisión inicial del 1% cubierta por el proveedor es exclusivamente un ejemplo, no un acuerdo comercial. Se puede ensayar un porcentaje o importe fijo por servicio/proveedor. El cálculo se hace en centavos de DOP; la simulación no representa liquidaciones reales.

## Datos a solicitar a cada proveedor
- Identificador de comercio, servicios habilitados, códigos de facturadores y formatos de referencia.
- Documentación API, URL y credenciales separadas de pruebas y producción, método de autenticación, firma de notificaciones y rotación de claves.
- Tarifas y comisiones, quién las cubre, impuestos, límites, horarios, liquidación, conciliación y soporte.
- Operaciones de consulta, confirmación, consulta de estado, cancelación o devolución según contrato.

## Contrato interno propuesto (pendiente de implementación)
- Consultar: servicio, proveedor, referencia y monto cuando corresponda. El servidor devuelve identificador de cotización, importe, comisión del usuario, total, moneda y vencimiento.
- Confirmar: cotización e identificador de idempotencia; el servidor valida usuario, monto, vigencia y estado. No confiar en importes enviados por el cliente.
- Estado y comprobante: pendiente, confirmado, rechazado o en revisión; solo marcar confirmado con evidencia verificable del proveedor. En caso de timeout consultar estado antes de reintentar.
- Conciliar: registrar importe, comisión KLK, costos, reversos y liquidación de cada operación. No confundir ingresos simulados con dinero real.

## Activación futura
1. Revisar requisitos regulatorios y acuerdos con proveedores autorizados.
2. Implementar adaptador del proveedor según su API y almacenar credenciales solo en el servidor mediante gestión de secretos. Nunca incluirlas en la APK, web, Firestore accesible al cliente ni repositorio.
3. Validar autenticación, autorización por rol en servidor, idempotencia persistente, verificación de notificaciones, límites y conciliación. No guardar números completos de tarjetas ni CVV; usar el flujo tokenizado del procesador.
4. Probar en sandbox, incluyendo rechazo, timeout, duplicados, devolución y caída de red. La detección NFC del laboratorio no es un sistema de aceptación de tarjetas.
5. Habilitar producción por proveedor mediante configuración del servidor, con activación explícita y mecanismo de desactivación. Mantener deshabilitada hasta aprobar todos los controles.

El usuario solo debe elegir servicio, consultar, revisar el total, confirmar y recibir comprobante. Los campos administrativos y las credenciales no deben aparecer en el flujo público. Las reglas de cada proveedor pueden requerir código adicional; introducir credenciales no basta por sí solo.
