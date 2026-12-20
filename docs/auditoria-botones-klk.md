# Auditoría de botones KLK - 19/12/2026
## Alcance 
Inventario estático de index.html excluyendo scripts y estilos: 345 botones, 166 con ID y 179 sin ID. Todos los ID tienen una referencia en el código; controles sin ID se asocian a acciones declarativas, envío de formularios o funciones delegadas. Una referencia no demuestra que la acción o el servicio remoto funcionen. Los botones dinámicos no forman parte de este inventario, y «Próximamente» permanece desactivado de forma intencional.
## Correcciones
- La lupa de búsqueda del panel de stickers ahora activa el campo y ejecuta el filtro existente.
- La cancelación de carpeta muestra un estado; guardar configuración sin sesión lista muestra una explicación.
- Actualizado el test anterior del selector de copias para comprobar el nuevo selector de alcance, sin retirar los límites, validación de inventario ni pruebas de seguridad.
## Pruebas de navegador
Ejercicio de botones reales de la pantalla de respaldo en Chromium: primera configuración, manual, elegir/cancelar carpeta, consentir/rechazar frase, crear copia, repetir copia, listar chat, archivo cifrado, abrir/cerrar, guardar adjunto, selector unificado, conectar Drive, guardar/listar/restaurar claves de Drive y desactivar. Servicios externos y plugin Android se simulan con fixtures aislados; no se escribe en producción. Pruebas de criptografía y descifrado de archivos de chat usan los módulos reales.
## Pendiente
Prueba física de los botones en Android 14/15 con dos cuentas de prueba; comprobación real de cámara, llamadas, notificaciones, permisos, Drive, archivos y servicios remotos. Auditar pantallas de chat, estados, llamadas, directorio y herramientas mediante pruebas funcionales adicionales. No activar opciones no implementadas, eliminar cuentas reales ni publicar sin validación.
