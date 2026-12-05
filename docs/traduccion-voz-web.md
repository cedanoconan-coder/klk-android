# Subtítulos traducidos en llamadas de KLK Familia

## Alcance de esta fase

En llamadas individuales, cada participante puede aceptar subtítulos, elegir Español, English, Français, Polski, Deutsch o Italiano como idioma de salida e iniciar el procesamiento en su propio teléfono Android. El idioma hablado se detecta automáticamente entre español, inglés, francés, polaco, alemán e italiano. Esta versión presenta el texto original y su traducción; **no reproduce voz traducida**. La traducción de voz se deja para una fase posterior.

## Procesamiento local y costo

- El reconocimiento de voz usa el modelo multilingüe Whisper tiny de Sherpa-ONNX y la traducción de texto usa Google ML Kit en el dispositivo.
- El audio entrante se toma de la pista remota de la llamada y se procesa localmente. El módulo de subtítulos no lo manda a OpenAI ni a una función de traducción en la nube.
- No hay tarifa de API por minuto. El usuario sí necesita conexión y espacio para descargar por primera vez el modelo de reconocimiento y los modelos de traducción; esas descargas consumen datos y almacenamiento. Después, el reconocimiento y la traducción se ejecutan en el teléfono.
- La detección de origen es automática. Esta integración admite español, inglés, francés, polaco, alemán e italiano como idiomas de origen y de salida. ML Kit admite esos seis idiomas; si falta un modelo en el teléfono, la aplicación debe descargarlo antes de traducir.
- Esta ruta usa el plugin nativo incluido por `scripts/inject-offline-call-captions.py` en la compilación Android. La web/PWA no ofrece esta ruta local y no envía el audio a un proveedor de pago.

## Consentimiento y privacidad

- Los dos participantes deben aceptar explícitamente. Si una persona retira su aceptación o termina la llamada, se detiene la captura de audio.
- Los documentos `translationConsents` sincronizan solo el estado de aceptación y el idioma de salida; no contienen grabaciones ni transcripciones.
- Los subtítulos se conservan solo en la interfaz mientras dura la llamada. La llamada mantiene su transporte habitual; los subtítulos no añaden cifrado de extremo a extremo a ese transporte.

## Componentes de Android

- `android-plugin/com/klk/familia/CallCaptionsPlugin.java`: descarga inicial y reconocimiento/traducción locales.
- `scripts/inject-offline-call-captions.py`: añade el plugin y sus dependencias al Android generado por Capacitor.
- `.github/workflows/android-apk.yml` y `.github/workflows/android-release.yml`: invocan la integración durante la compilación.
- `voice-translation.js`: interfaz, consentimiento, captura de la pista remota y visualización de los subtítulos.

## Limitaciones y siguiente fase

La transcripción Whisper tiny es más pequeña que los modelos mayores y puede equivocarse con ruido, solapamiento de voces, nombres propios y acentos. La demora depende del teléfono y del tamaño de cada fragmento procesado. Antes de distribuirla, hay que compilar la APK y probar llamadas reales en dos teléfonos, con idiomas, auriculares, permisos, pérdida de conexión y retirada del consentimiento. La síntesis/reproducción de voz traducida se implementará después y tendrá que evaluarse por separado.
