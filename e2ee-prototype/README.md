# Prototipo local E2EE para KLK

Este sitio aislado carga el paquete fijado `@matrix-org/matrix-sdk-crypto-wasm@19.1.0` desde archivos locales. Usa una identidad sintética y un almacén IndexedDB local cifrado con una contraseña de prueba.

## Límites

- No forma parte del flujo normal de chats.
- No se conecta a Firebase, Supabase ni a una API externa.
- No cifra, descifra ni envía mensajes o adjuntos.
- No usar la contraseña de KLK ni guardar datos reales.
- No considerar este prototipo como una función de seguridad lista para producción.

## Compilación del prototipo

Desde la raíz del repositorio:

```sh
bash scripts/prepare-e2ee-prototype.sh
```

El script instala la versión exacta, copia su paquete WASM a `e2ee-prototype/vendor/` y elimina `node_modules`. GitHub Pages y los flujos de APK ejecutan el mismo script para servir la misma versión local en ambos entornos.

La prueba no cambia los mensajes existentes. El paso siguiente es una prueba aislada de dos dispositivos y el adaptador de transporte, con pruebas de interoperabilidad antes de considerar cualquier integración.
