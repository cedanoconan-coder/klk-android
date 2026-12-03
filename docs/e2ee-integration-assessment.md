# Evaluación previa para E2EE en KLK Familia

## Decisión actual

No implementar criptografía propia ni añadir una biblioteca de criptografía antes de confirmar soporte para PWA y Android, licencia compatible, mantenimiento y revisión externa. El aviso de privacidad debe seguir diciendo que KLK no ofrece E2EE verificado.

## Candidato revisado: Signal libsignal

El repositorio oficial de Signal contiene el protocolo Signal y lo expone mediante APIs Java, Swift y TypeScript. Su README dice expresamente que el uso fuera de los productos de Signal no está soportado y que APIs e implementaciones pueden cambiar sin aviso. El proyecto está bajo AGPLv3. Por ello, que la biblioteca sea usada por Signal no significa que KLK obtenga soporte ni que la licencia sea automáticamente compatible con el modelo de distribución de KLK.

**No añadir el paquete hasta completar revisión de licencia y una prueba técnica** para Android Capacitor y PWA. En particular, el repositorio publica el paquete TypeScript para su uso propio y describe binarios Node; no documenta esa distribución como una integración estable para cualquier navegador/WebView.

## Requisitos del diseño

- Claves de identidad separadas por dispositivo; almacenamiento en Android Keystore cuando esté disponible y WebCrypto/IndexedDB para PWA.
- Distribución autenticada de paquetes de claves públicas, prekeys, cambios de clave y recuperación al cambiar de teléfono.
- Protocolo de sesión y ratchet usando una biblioteca mantenida; no reutilizar un secreto derivado de contraseña.
- Verificación de identidad entre participantes y avisos visibles al cambiar una clave.
- Cifrar el contenido antes de escribirlo en Firestore o subirlo a Supabase. Los medios deben ser ciphertext; las URL firmadas solo deben transportar ciphertext.
- Mantener notificaciones sin texto ni datos sensibles en claro.
- Un flujo de recuperación con clave que el servidor no pueda descifrar; explicar con claridad el riesgo de perderla.
- Compatibilidad documentada con texto, adjuntos, reintentos y deduplicación; la mensajería sin internet está pospuesta en el producto actual. No bajar silenciosamente a mensajes en claro si falla el cifrado.
- Protocolo de grupo separado y revisado antes de cifrar chats grupales.
- Revisión independiente de diseño y pruebas de claves sustituidas, replay, manipulación, degradación, cambio de dispositivo y restauración.

## Fases necesarias

1. Revisar licencia, soporte, versión y consecuencias de integrar una biblioteca en una app PWA + Android.
2. Prototipo aislado de dos cuentas y dos dispositivos; intercambio de claves, cifrado/descifrado, rotación y recuperación.
3. Pruebas de interoperabilidad y fallo seguro; servidor solo ve ciphertext de contenido.
4. Migración compatible y explícita; mensajes antiguos en claro no se pueden volver E2EE retroactivamente.
5. Auditoría externa y actualización del aviso de privacidad únicamente cuando la implementación de producción esté verificada.

## No declarar terminado

Un cifrado local aislado, TLS, URLs firmadas o Firebase Rules no equivalen a E2EE. La función Nearby se retiró del producto; cualquier transporte futuro necesitaría vincular la identidad autenticada del par al protocolo de claves.
