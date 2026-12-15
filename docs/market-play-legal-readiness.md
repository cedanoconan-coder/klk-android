# KLK Familia — preparación comercial (borrador, 14-12-2026)
No publicar como política vigente. Propietario, contacto oficial, retención, audiencia y servicios desplegados por confirmar. Sustituye el aplazamiento de legal y Google Play; no cambia producción ni las funciones aprobadas.

## Puertas de aceptación
| Apartado | Evidencia actual | Siguiente control |
|---|---|---|
| Registro y recuperación | #661 integrado; emuladores aprobados | correo real, Google y cambio de dispositivo con cuentas sintéticas |
| E2EE individual | aceptación funcional del propietario | auditoría y pruebas negativas de archivos, revocación y respaldo |
| E2EE grupal | #658 y #663, pruebas CI aprobadas | relay real en staging, dispositivos no verificados, exclusión/rotación y tres teléfonos; no activar piloto |
| Borrado de cuenta | #659/#663, ensayo aprobado | borrado efectivo idempotente de Auth, Firestore, medios, claves, tokens, respaldos y referencias; canal web autenticado y prueba negativa; no usar cuentas existentes |
| Antiabuso | #598 integrado, #662/#663 aprobados | validar enforcement desplegado, denuncias y proceso operativo |
| Calidad | aceptación funcional y APK firmada | Android 14/15/16 físico, llamadas bloqueadas, red débil, recuperación, actualización sin pérdida |
| Infraestructura | ensayo local 20 cuentas, integración simulada | cuotas reales, alertas, staging, carga escalonada; sin cambiar facturación |
| Fondos | #667 compilado | validar visualmente e integrar con candidato final |
| Legal/Play | requisitos revisados | aprobar textos, publicar URLs, auditar datos/SDK, completar consola |
No incorporar #668 si los botones actuales funcionan; no rediseñar la interfaz. Candidato final único, Android y web, con package ID com.klk.familia y firma persistente.

## Borrador de política de privacidad (para revisión jurídica)
KLK Familia permite comunicarse con contactos, gestionar un perfil y compartir estados y archivos. Responsable: [titular legal por confirmar]. Contacto de privacidad: [correo oficial operativo por confirmar].
Según las funciones elegidas, se tratarán identificadores de cuenta, correo, perfil, relaciones de contacto, metadatos de mensajes y llamadas, archivos, estados, registros de dispositivos, notificaciones y datos de diagnóstico; ubicación, cámara y micrófono cuando el usuario los autorice y utilice. Inventariar categorías exactas y finalidad antes de publicar. Los datos se utilizan para proporcionar la comunicación, autenticación, recuperación, protección frente al abuso y soporte.
Firebase y Supabase se utilizan en la arquitectura; Google y otros servicios pueden intervenir en funciones opcionales. Confirmar proveedores efectivos, regiones, transferencias, contratos y periodos de conservación. No afirmar que todos los contenidos o metadatos están cifrados extremo a extremo: verificar alcance por función. El cifrado no impide que un destinatario conserve información recibida. No prometer eliminación instantánea de copias externas ni almacenamiento que no controla KLK.
El usuario podrá gestionar permisos y privacidad, pedir acceso, rectificación y eliminación de datos mediante [canal verificado por confirmar]. El proceso de eliminación deberá explicar identidad, plazos, tratamiento de respaldos, excepciones legales y datos compartidos. No anunciarlo como operativo hasta validar borrado real.
Pendientes: audiencia y edad mínima, tratamiento de menores, política de conservación por categoría, derechos y base jurídica, incidentes, cambios y fecha efectiva. Revisar Ley 172-13 con asesoría local.

## Borrador de términos y normas
Usar KLK Familia de manera lícita, respetar privacidad y consentimiento, no enviar spam, acosar, suplantar identidades, distribuir malware, explotar menores, compartir material sexual de menores, amenazas ni contenido ilícito o sin derechos. Prohibir el abuso del servicio y el acceso no autorizado. Permitir bloqueo y denuncia; revisar reportes de forma proporcionada sin acceder indiscriminadamente a chats cifrados. Definir revisión, medidas de restricción y apelación, canal de soporte, contacto de seguridad infantil, proceso de reporte a autoridades pertinentes y plazos operativos. Confirmar audiencia, licencias, responsabilidad, suspensión y ley aplicable con asesoría. No imponer condiciones definitivas sin aprobación del titular.

## Inventario previo a Data safety (no declaración final)
- Auth: correo, UID, inicio Google, tokens y recuperación.
- Firestore: perfil, contactos, invitaciones, mensajes/sobres, estados, llamadas, reportes, metadatos.
- Supabase: objetos multimedia, URLs temporales, relay; confirmar reglas, retención y terceros.
- FCM: tokens y metadatos de notificaciones.
- Permisos: cámara, audio, ubicación, notificaciones, NFC y archivos; comprobar uso, minimización, justificación y divulgación.
- Funciones opcionales: traducción, música, Biblia, copia Drive, servicios externos; inspeccionar rutas reales y licencias. Diferenciar datos locales, enviados, compartidos, efímeros y cifrados.
- Completar formulario con evidencia por SDK, finalidad, obligatoriedad, cifrado en tránsito, eliminación y compartición; no marcar respuestas sin verificar.

## Google Play
- Confirmar cuenta y tipo (personal/organización), identidad y acceso. No crear cuenta ni pagar automáticamente.
- API objetivo 36 para nuevas apps móviles, AAB firmado, ABI y compatibilidad 16 KB; verificar manifest final, bundletool, instalación y actualización.
- Mantener com.klk.familia. Antes de subir, decidir Play App Signing conservando certificado compatible con APK actuales; verificar huellas Firebase/OAuth y separar clave de carga según proceda. No exportar claves por chat.
- Ficha propuesta: KLK Familia | Mensajes, llamadas y estados para estar cerca de tu gente. No anunciar funciones desactivadas ni seguridad no verificada.
- Capturas de versión real sin datos privados; descripción, icono, contacto, acceso de revisión con cuenta sintética, clasificación de edad, audiencia, anuncios, permisos, Data safety, URLs públicas de privacidad y eliminación.
- Moderación y protección infantil: publicar estándares y contacto, canal de reporte y respuesta; confirmar requisitos específicos de categoría social.
- Si cuenta personal creada después del 13-11-2023: al menos 12 probadores inscritos 14 días consecutivos y solicitud de acceso a producción. Beta invitada escalonada según capacidad medida.
- No subir a Play ni notificar usuarios automáticamente. Pruebas de firma, 16 KB, requisitos de tienda y revisión jurídica son puertas de aceptación.

## Referencias oficiales consultadas
- https://support.google.com/googleplay/android-developer/answer/11926878 (API)
- https://support.google.com/googleplay/android-developer/answer/14151465 (pruebas)
- https://support.google.com/googleplay/android-developer/answer/13327111 (borrado)
- https://support.google.com/googleplay/android-developer/answer/10787469 (Data safety)
- https://support.google.com/googleplay/android-developer/answer/9842756 (firma)
- https://support.google.com/googleplay/android-developer/answer/9878809 (seguridad infantil)
- https://support.google.com/googleplay/android-developer/answer/12923286 (moderación)
- https://developer.android.com/guide/practices/page-sizes (16 KB)
- https://www.sb.gob.do/regulacion/leyes/ley-no-172-13-proteccion-de-los-datos/ (referencia normativa RD)
