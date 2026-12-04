# Traducción de voz web para KLK Familia

## Recomendación

Empezar con traducción de voz en la nube, activada por el usuario y con consentimiento visible. Para llamadas, ambos participantes deben aceptar antes de enviar audio a Azure Speech. Para una nota de voz, el destinatario la traduce al tocar “Traducir audio”. La traducción no reemplaza ni modifica el audio original.

Azure Speech Live Interpreter es la opción inicial a evaluar: su documentación describe traducción de voz a voz, identificación automática del idioma y salida de voz natural. La tabla oficial incluye español dominicano (`es-DO`) y francés. No fijar precios hasta confirmar la tarifa actual de Live Interpreter por separado; el nivel gratuito que muestra la página de precios para Speech Translation estándar no debe interpretarse como crédito para Live Interpreter.

## Privacidad y límites

- El audio que KLK envíe al proveedor para traducir será procesado fuera de la aplicación. No se debe presentar esa ruta como cifrada de extremo a extremo.
- Mostrar un indicador durante toda la sesión: “Traducción de voz con servicio externo activada”.
- Detener la captura y cerrar el reconocedor al apagar la traducción o finalizar la llamada.
- No guardar grabaciones ni transcripciones por defecto. Mostrar subtítulos solo en el dispositivo del destinatario; guardarlos en el chat requeriría una decisión aparte.
- La llamada WebRTC original y la ruta de traducción deben mantenerse separadas. No sustituir ni alterar la pista original hasta que la nueva salida de voz esté verificada.
- La clave de Azure debe quedarse en Firebase Functions como secreto. El servidor entregará credenciales temporales; nunca exponer una clave permanente en JavaScript, HTML, Android o logs.

## Idiomas iniciales

- Español: `es-DO` cuando se selecciona español dominicano.
- Inglés: selección automática del idioma hablado y destino `en`.
- Francés: destino configurable entre francés de Francia y Canadá cuando el proveedor lo admita.

Guardar una preferencia de idioma por usuario. En llamada, el sistema identifica el idioma fuente y traduce al idioma destino de quien escucha. La selección manual del idioma fuente quedará disponible si la detección automática falla.

## Fases de trabajo

1. **Notas de voz:** traducción bajo demanda de audios recibidos; mostrar texto traducido y permitir reproducir voz sintetizada. Mantener intacto el archivo original.
2. **Llamadas directas:** procesar la pista de audio remota desde `calls.js`, mostrar subtítulos parciales/finales y reproducir la voz traducida en el receptor, con control de pausa y selección de salida.
3. **Llamadas grupales:** aislar cada pista remota y atribuir subtítulos al participante correcto. Implementar después de validar llamadas directas.
4. **Accesibilidad y calidad:** tamaño de subtítulos, alternar audio original/traducido, manejo de ruido/acento, reconexión y control de gasto.
5. **Activación:** empezar con prueba interna y dos dispositivos; habilitar gradualmente tras revisar costo, calidad, privacidad, estabilidad y batería.

## Integración técnica propuesta

- Mantener WebRTC como llamada principal. Para traducir, extraer en el dispositivo receptor el audio remoto y alimentarlo al reconocedor de voz en tiempo real.
- Consumir resultados parciales como subtítulos provisionales y reemplazarlos con el resultado final de cada frase.
- Reproducir audio sintetizado de traducción localmente. Añadir eco/feedback guards para no volver a enviar la voz sintetizada al reconocedor.
- Integrar notas de voz desde el flujo existente de archivos de Supabase, solo tras acción explícita del usuario.
- Añadir en Firebase Functions una función autenticada para emitir un token corto de Speech. Guardar endpoint, región y clave en secretos administrados.
- Empaquetar el SDK necesario localmente para GitHub Pages y APK; evitar claves permanentes y dependencias de CDN no fijadas.
- Crear una interfaz de proveedor para poder sustituir Azure o añadir procesamiento local sin cambiar los controles de llamada y chat.

## Pruebas antes de habilitar

- Llamadas entre dos dispositivos con español dominicano, inglés y francés en ambas direcciones.
- Verificar que al apagar traducción se detiene la captura enseguida y el audio original continúa.
- Probar pérdida de red, permisos de micrófono, llamadas entrantes, pausa/reanudación, Bluetooth/auriculares y retorno desde PiP.
- Medir retraso, errores de traducción, consumo de datos, batería y coste por minuto.
- Confirmar que sin consentimiento no sale audio al proveedor y que no se guardan grabaciones ni transcripciones.

## Referencias oficiales

- [Azure Speech: Live Interpreter](https://learn.microsoft.com/azure/ai-services/speech-service/how-to-use-live-interpreter)
- [Azure Speech: idiomas y voces](https://learn.microsoft.com/azure/ai-services/speech-service/language-support)
- [Azure Speech: regiones](https://learn.microsoft.com/azure/ai-services/speech-service/regions)
- [Azure Speech: precios](https://azure.microsoft.com/pricing/details/cognitive-services/speech-services/)


## Estado de implementación de la fase de subtítulos

- Se agregó el panel 🌐 en llamadas individuales, con consentimiento por participante, selección de idioma y subtítulos efímeros en el dispositivo receptor.
- El audio original de WebRTC sigue reproduciéndose; la traducción no lo sustituye.
- Se agregó una callable de Firebase Functions que solo entrega tokens temporales de Azure Speech si la llamada sigue activa y las dos personas aceptaron. La clave permanente no se envía al navegador.
- La función requiere configurar el secreto `AZURE_SPEECH_KEY`, la variable `AZURE_SPEECH_REGION` y desplegar Functions y reglas de Firestore. No se ha cargado una clave ni se ha activado consumo del servicio.
- Configuración del proyecto Firebase: `firebase functions:secrets:set AZURE_SPEECH_KEY`, establecer `AZURE_SPEECH_REGION` en el entorno de Functions y desplegar Functions y reglas con Firebase CLI. La región debe coincidir con el recurso Speech de Azure. La variable puede ir en el archivo local `.env.<project-id>` de Firebase, que no debe subirse a GitHub.
- La acción `Web preview` publica un artefacto descargable para la rama de prueba, sin sustituir el sitio principal.

## Alcance de esta compilación

La fase incluida es traducción de subtítulos en llamadas individuales. Traducción de mensajes de voz, audio doblado y llamadas grupales quedan para las fases siguientes.
