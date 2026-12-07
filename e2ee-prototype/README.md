# Prototipo local E2EE para KLK

Este sitio aislado carga el paquete fijado `@matrix-org/matrix-sdk-crypto-wasm@19.1.0` desde archivos locales. Usa una identidad sintética y un almacén IndexedDB local cifrado con una contraseña de prueba.

## Límites

- No forma parte del flujo normal de chats.
- No se conecta a Firebase, Supabase ni a una API externa.
- Incluye una demostración HPKE temporal de dos dispositivos: los paquetes se transfieren manualmente mediante copiar/pegar.
- La demostración puede cifrar y abrir textos de prueba dentro del canal HPKE, pero no cifra, descifra ni envía mensajes o adjuntos de KLK.
- No tiene ratchet de chat, identidad persistente de contacto, ciclo de vida de dispositivos ni transporte de la aplicación.
- El código corto HPKE es solo una ceremonia de prueba; no sustituye la verificación de identidad que necesita KLK.
- No usar la contraseña de KLK ni guardar datos reales.
- No considerar este prototipo como una función de seguridad lista para producción.

## Compilación del prototipo

Desde la raíz del repositorio:

```sh
bash scripts/prepare-e2ee-prototype.sh
```

El script instala la versión exacta, copia su paquete WASM a `e2ee-prototype/matrix-sdk-crypto-wasm/` y elimina `node_modules`. GitHub Pages y los flujos de APK ejecutan el mismo script para servir la misma versión local en ambos entornos.

La demostración solo crea un canal HPKE temporal para intercambio fuera de banda; no cambia el protocolo ni los mensajes existentes. Antes de considerar el E2EE real de KLK todavía se requiere un protocolo de mensajería con ratchet, verificación de identidad, gestión y rotación de dispositivos, cifrado de archivos, transporte de claves, interoperabilidad y revisión independiente.
