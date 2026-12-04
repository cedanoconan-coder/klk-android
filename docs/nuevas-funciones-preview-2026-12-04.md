# KLK Familia — vista web de funciones nuevas

**Versión web de prueba:** 159 · 4 de diciembre de 2026

## Incluido en esta vista

- Selector de idioma español, inglés y francés para la navegación principal y ajustes. El selector aplica un glosario de interfaz a navegación, ajustes y pantallas comunes; algunos textos dinámicos o menos frecuentes todavía pueden aparecer en español. El contenido de los mensajes no se traduce ni se modifica.
- Fondos animados opcionales Aurora morada, Ondas azules y Neón futurista. Se desactivan con el ajuste del chat y respetan la preferencia de movimiento reducido del dispositivo.
- Guardar y restaurar preferencias en Google Drive privado (`appDataFolder`). La copia contiene solo ajustes; no incluye conversaciones, fotos ni archivos. Requiere un OAuth Client ID de tipo web y tener habilitada Google Drive API para el proyecto KLK.
- Subtítulos traducidos para llamadas individuales: la función ya está conectada a la interfaz de llamada y exige consentimiento de ambos participantes.

## Requisitos que faltan para usar servicios conectados

- Desplegar la Cloud Function `issueOpenAITranslationClientSecret` y configurar el secreto `OPENAI_API_KEY` en Firebase. Sin eso, los subtítulos de traducción de llamadas no arrancan.
- Configurar el OAuth Client ID web de Google en Google Cloud, habilitar Drive API y autorizar los orígenes de prueba/producción. El usuario pega el Client ID público en Ajustes antes de usar la copia de Drive.

## Aún en desarrollo

- Traducción/doblaje de notas de voz y mensajes hablados; traducción de llamadas grupales.
- Copias de conversaciones y medios en Drive. Esta versión no los incluye.
- La interfaz en inglés y francés cubre las etiquetas principales; algunas pantallas, contenido dinámico y textos de ayuda siguen en español.

Esta vista web es un paquete de prueba. No es un APK Android firmado ni una publicación de producción.
