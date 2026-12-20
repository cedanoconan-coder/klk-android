# Candidato consolidado: KLK Familia — grupos, respaldo y almacenamiento

Base estable: main previamente verificada. Integra los borradores de grupos (#745) y respaldo incremental (#735–741), sin publicar ni tocar datos, sesiones o reglas productivos.

## Centro de almacenamiento y datos
- Nueva sección accesible desde Herramientas > Almacenamiento y copias. Muestra espacio disponible/total de la partición Android según StatFs, uso/cuota estimados del origen web o WebView y desglose de caché si el navegador lo proporciona. No son tamaños de cada chat, APK, Supabase, Drive ni tráfico del operador.
- Android: mide y permite liberar únicamente miniaturas de llamadas (directorio dedicado, canónico y cuenta nativa vigente). Vuelven a generarse. Web: borra exclusivamente cachés KLK de versiones anteriores mediante el service worker activo; nunca borra el shell actual, preferencias de avisos, IndexedDB, claves o datos de chats. Se pide confirmación y se informa lo realmente eliminado. Si una capacidad no está disponible, no se inventan datos.
- Última copia: fecha, alcance/omisiones, tramo incremental, destino y tamaño confirmado por lectura de retorno en Android o metadatos de Drive cuando estén disponibles. Copias anteriores sin tamaño/destino registrado se muestran como no disponibles. El resumen no expone la frase ni rutas privadas. Botón de acceso al respaldo y recuperación existentes.

## Límites y puertas de publicación
- Las copias de chat Android siguen siendo cifradas, sujetas a límites, consultables en visor privado; la recuperación de claves intenta abrir mensajes vigentes. No incluyen grupos ni todos los archivos y la web conserva claves. Las incrementales no reemplazan una base completa ni registran cambios/eliminaciones anteriores. No hay borrado general de medios ni inventario por conversación todavía.
- Quedan pendientes medición real por conversación, archivos grandes, descarga automática por red/calidad, tráfico medido y cuotas remotas. No añadir botones inertes ni borrar contenido pendiente. La rama de cuenta #734 conserva su propia puerta de despliegue.
- Notificaciones grupales siguen desactivadas por defecto y requieren pruebas de backend, Android y web. Acciones nuevas de almacenamiento requieren CI y validación Android/Chromium. No fusionar a main ni publicar hasta probar ambas cuentas, historial/adjuntos, claves/reinstalación, llamadas, estados y permisos sin usar cuentas reales destructivas.
