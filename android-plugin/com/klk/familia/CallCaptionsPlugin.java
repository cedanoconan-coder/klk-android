package com.klk.familia;

import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.tasks.Tasks;
import com.google.mlkit.nl.translate.TranslateLanguage;
import com.google.mlkit.nl.translate.Translation;
import com.google.mlkit.nl.translate.Translator;
import com.google.mlkit.nl.translate.TranslatorOptions;
import com.google.mlkit.common.model.DownloadConditions;
import com.k2fsa.sherpa.onnx.FeatureConfig;
import com.k2fsa.sherpa.onnx.OfflineModelConfig;
import com.k2fsa.sherpa.onnx.OfflineRecognizer;
import com.k2fsa.sherpa.onnx.OfflineRecognizerConfig;
import com.k2fsa.sherpa.onnx.OfflineRecognizerResult;
import com.k2fsa.sherpa.onnx.OfflineStream;
import com.k2fsa.sherpa.onnx.OfflineWhisperModelConfig;
import com.k2fsa.sherpa.onnx.OnlineStream;
import com.k2fsa.sherpa.onnx.SpeakerEmbeddingExtractor;
import com.k2fsa.sherpa.onnx.SpeakerEmbeddingExtractorConfig;
import com.k2fsa.sherpa.onnx.SpeakerEmbeddingManager;
import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Arrays;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicLong;
import org.apache.commons.compress.archivers.tar.TarArchiveEntry;
import org.apache.commons.compress.archivers.tar.TarArchiveInputStream;
import org.apache.commons.compress.compressors.bzip2.BZip2CompressorInputStream;

@CapacitorPlugin(name = "KlkOfflineCaptions")
public class CallCaptionsPlugin extends Plugin {
    private static final String MODEL_URL = "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-whisper-tiny.tar.bz2";
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final ExecutorService translationWorker = Executors.newSingleThreadExecutor();
    private final AtomicLong captionSequence = new AtomicLong();
    private volatile boolean running = false;
    private static final String SPEAKER_MODEL = "klk-captions/campplus.onnx";
    private static final int SAMPLE_RATE = 16000;
    private static final int SPEAKER_FRAME = SAMPLE_RATE / 2;
    private static final int SPEAKER_CONTEXT = SAMPLE_RATE * 2;
    private static final float SPEAKER_THRESHOLD = 0.50f;
    private static final String LOCAL_SPEAKER = "local";
    private File modelDir;
    private SpeakerEmbeddingExtractor speakerExtractor;
    private SpeakerEmbeddingManager speakers;
    private OfflineRecognizer recognizer;
    private Translator translator;
    private String translatorPair = "";
    private String previousTranscriptTail = "";
    private String selectedSourceLanguage = "es";
    private String modelLanguage = "";

    @PluginMethod
    public void start(PluginCall call) {
        String requestedSourceLanguage = call.getString("sourceLanguage", "es");
        if (!isSupportedLanguage(requestedSourceLanguage)) {
            call.reject("Idioma hablado no compatible.");
            return;
        }
        worker.execute(() -> {
            try {
                ensureModel(requestedSourceLanguage);
                selectedSourceLanguage = requestedSourceLanguage;
                if (speakerExtractor == null) {
                    speakerExtractor = new SpeakerEmbeddingExtractor(getContext().getAssets(),
                            new SpeakerEmbeddingExtractorConfig(SPEAKER_MODEL, 1, false, "cpu"));
                    speakers = new SpeakerEmbeddingManager(speakerExtractor.dim());
                }
                speakers.remove(LOCAL_SPEAKER);
                running = true;
                previousTranscriptTail = "";
                JSObject result = new JSObject();
                result.put("ready", true);
                result.put("offline", true);
                result.put("speakerVerification", true);
                call.resolve(result);
            } catch (Exception error) {
                running = false;
                call.reject("No se pudieron preparar los modelos locales: " + safeMessage(error));
            }
        });
    }

    @PluginMethod
    public void appendAudio(PluginCall call) {
        if (!running || recognizer == null) {
            call.reject("Los subtítulos locales no están iniciados.");
            return;
        }
        String audio = call.getString("pcm16le");
        String target = call.getString("targetLanguage", "es");
        String sourceLanguage = call.getString("sourceLanguage", selectedSourceLanguage);
        if (audio == null || audio.length() < 100) { call.resolve(new JSObject()); return; }
        if (!isSupportedLanguage(target)) {
            call.reject("Idioma de salida no compatible.");
            return;
        }
        if (!isSupportedLanguage(sourceLanguage) || !sourceLanguage.equals(selectedSourceLanguage)) {
            call.reject("Selecciona el idioma hablado y vuelve a iniciar los subtítulos.");
            return;
        }
        boolean enroll = Boolean.TRUE.equals(call.getBoolean("enrollVoice", false));
        worker.execute(() -> {
            if (!running) {
                call.resolve(new JSObject());
                return;
            }
            OfflineStream stream = null;
            try {
                byte[] bytes = Base64.decode(audio, Base64.DEFAULT);
                float[] samples = new float[bytes.length / 2];
                double signalPower = 0.0;
                float peak = 0.0f;
                for (int i = 0; i < samples.length; i++) {
                    short value = (short) (((bytes[2 * i + 1] & 0xff) << 8) | (bytes[2 * i] & 0xff));
                    samples[i] = value / 32768.0f;
                    signalPower += samples[i] * samples[i];
                    peak = Math.max(peak, Math.abs(samples[i]));
                }
                // Whisper hallucinates words over silence and very low-level call noise.
                if (samples.length == 0 || signalPower / samples.length < 0.000025 || peak < 0.012f) {
                    previousTranscriptTail = "";
                    JSObject empty = new JSObject(); empty.put("noSpeech", true); call.resolve(empty); return;
                }
                if (enroll) {
                    float[] embedding = speakerEmbedding(samples);
                    JSObject result = new JSObject();
                    if (embedding.length > 0) speakers.remove(LOCAL_SPEAKER);
                    result.put("voiceEnrolled", embedding.length > 0 && speakers.add(LOCAL_SPEAKER, embedding));
                    call.resolve(result);
                    return;
                }
                if (!retainVerifiedVoice(samples)) {
                    previousTranscriptTail = "";
                    JSObject result = new JSObject();
                    result.put("noSpeech", true);
                    call.resolve(result);
                    return;
                }
                stream = recognizer.createStream();
                // Force the user-selected language; Whisper automatic detection is disabled.
                stream.acceptWaveform(samples, SAMPLE_RATE);
                recognizer.decode(stream);
                OfflineRecognizerResult decoded = recognizer.getResult(stream);
                String sourceText = cleanTranscript(decoded.getText());
                if (sourceText.isEmpty() || isLikelyHallucination(sourceText)) {
                    previousTranscriptTail = "";
                    JSObject empty = new JSObject(); empty.put("noSpeech", true); call.resolve(empty); return;
                }
                sourceText = removeChunkOverlap(sourceText);
                if (sourceText.isEmpty()) {
                    JSObject empty = new JSObject(); empty.put("noSpeech", true); call.resolve(empty); return;
                }
                final String transcriptText = sourceText;
                if (!running) { call.resolve(new JSObject()); return; }
                boolean translationPending = !sourceLanguage.equals(target);
                long sequence = captionSequence.incrementAndGet();
                JSObject result = new JSObject();
                result.put("source", sourceText);
                result.put("translated", translationPending ? "" : sourceText);
                result.put("sourceLanguage", sourceLanguage);
                result.put("languageDetected", true);
                result.put("translationFailed", false);
                result.put("translationPending", translationPending);
                result.put("sequence", sequence);
                // Return the transcript immediately so translation/model downloads cannot freeze captions.
                call.resolve(result);
                if (translationPending) {
                    try {
                        translationWorker.execute(() -> {
                            try {
                                String translated = translate(sourceLanguage, target, transcriptText);
                                if (!running) return;
                                JSObject update = new JSObject();
                                update.put("sequence", sequence);
                                update.put("source", transcriptText);
                                update.put("translated", translated);
                                update.put("translationFailed", false);
                                notifyListeners("captionTranslated", update, true);
                            } catch (Exception translationError) {
                                if (!running) return;
                                JSObject update = new JSObject();
                                update.put("sequence", sequence);
                                update.put("source", transcriptText);
                                update.put("translated", transcriptText);
                                update.put("translationFailed", true);
                                notifyListeners("captionTranslated", update, true);
                            }
                        });
                    } catch (Exception rejected) {
                        JSObject update = new JSObject();
                        update.put("sequence", sequence);
                        update.put("source", transcriptText);
                        update.put("translated", transcriptText);
                        update.put("translationFailed", true);
                        notifyListeners("captionTranslated", update, true);
                    }
                }
            } catch (Exception error) {
                call.reject("Falló el subtitulado local: " + safeMessage(error));
            } finally { if (stream != null) stream.release(); }
        });
    }

    private boolean retainVerifiedVoice(float[] samples) {
        // Compare a full four-second speech chunk against the enrolled sample.
        // Short per-frame embeddings were rejecting the caller's voice on-device.
        if (samples.length < SAMPLE_RATE * 3 || speakers == null || !speakers.contains(LOCAL_SPEAKER)) {
            return false;
        }
        float[] embedding = speakerEmbedding(samples);
        return embedding.length > 0
                && speakers.verify(LOCAL_SPEAKER, embedding, SPEAKER_THRESHOLD);
    }

    private float[] speakerEmbedding(float[] samples) {
        OnlineStream stream = speakerExtractor.createStream();
        try {
            stream.acceptWaveform(samples, SAMPLE_RATE);
            stream.inputFinished();
            return speakerExtractor.isReady(stream) ? speakerExtractor.compute(stream) : new float[0];
        } finally {
            stream.release();
        }
    }

    @PluginMethod
    public void stop(PluginCall call) {
        running = false;
        worker.execute(() -> {
            running = false;
            if (speakers != null) speakers.remove(LOCAL_SPEAKER);
        });
        translationWorker.execute(this::closeTranslator);
        JSObject result = new JSObject();
        result.put("stopped", true);
        call.resolve(result);
    }

    private synchronized void ensureModel(String sourceLanguage) throws Exception {
        if (recognizer != null && sourceLanguage.equals(modelLanguage)) return;
        if (recognizer != null) { recognizer.release(); recognizer = null; }
        modelDir = new File(getContext().getFilesDir(), "klk-offline-captions/whisper-tiny");
        File encoder = new File(modelDir, "tiny-encoder.int8.onnx");
        File decoder = new File(modelDir, "tiny-decoder.int8.onnx");
        File tokens = new File(modelDir, "tiny-tokens.txt");
        if (!encoder.exists() || !decoder.exists() || !tokens.exists()) downloadModel(encoder, decoder, tokens);
        OfflineWhisperModelConfig whisper = new OfflineWhisperModelConfig(
            encoder.getAbsolutePath(), decoder.getAbsolutePath(), sourceLanguage, "transcribe", 1000, false, false);
        OfflineModelConfig model = new OfflineModelConfig();
        model.setWhisper(whisper);
        model.setTokens(tokens.getAbsolutePath());
        model.setNumThreads(2);
        model.setModelType("whisper");
        model.setProvider("cpu");
        FeatureConfig feature = new FeatureConfig(16000, 80, 0.0f);
        OfflineRecognizerConfig config = new OfflineRecognizerConfig();
        config.setFeatConfig(feature);
        config.setModelConfig(model);
        config.setDecodingMethod("greedy_search");
        recognizer = new OfflineRecognizer(null, config);
        modelLanguage = sourceLanguage;
    }

    private void downloadModel(File encoder, File decoder, File tokens) throws Exception {
        File parent = modelDir.getParentFile();
        if (!parent.exists() && !parent.mkdirs()) throw new Exception("No se pudo crear espacio para el modelo");
        File archive = new File(parent, "whisper-tiny.tar.bz2.part");
        HttpURLConnection connection = (HttpURLConnection) new URL(MODEL_URL).openConnection();
        connection.setConnectTimeout(20000); connection.setReadTimeout(60000);
        connection.setRequestProperty("User-Agent", "KLK-Familia-OfflineCaptions/1.0");
        try {
            connection.connect();
            int total = connection.getContentLength(); long count = 0;
            try (InputStream input = new BufferedInputStream(connection.getInputStream());
                 FileOutputStream output = new FileOutputStream(archive)) {
                byte[] buffer = new byte[64 * 1024]; int n;
                while ((n = input.read(buffer)) != -1) {
                    output.write(buffer, 0, n); count += n;
                    if (total > 0) {
                        JSObject progress = new JSObject(); progress.put("percent", Math.min(99, count * 100 / total));
                        notifyListeners("modelProgress", progress, true);
                    }
                }
            }
        } finally { connection.disconnect(); }
        JSObject preparing = new JSObject();
        preparing.put("phase", "prepare");
        notifyListeners("modelProgress", preparing, true);
        if (!modelDir.exists() && !modelDir.mkdirs()) throw new Exception("No se pudo crear carpeta del modelo");
        try (InputStream file = new BufferedInputStream(new java.io.FileInputStream(archive));
             BZip2CompressorInputStream bzip = new BZip2CompressorInputStream(file);
             TarArchiveInputStream tar = new TarArchiveInputStream(bzip)) {
            TarArchiveEntry entry; byte[] buffer = new byte[64 * 1024];
            while ((entry = tar.getNextTarEntry()) != null) {
                if (entry.isDirectory()) continue;
                String name = new File(entry.getName()).getName();
                File outputFile;
                if ("tiny-encoder.int8.onnx".equals(name)) outputFile = encoder;
                else if ("tiny-decoder.int8.onnx".equals(name)) outputFile = decoder;
                else if ("tiny-tokens.txt".equals(name)) outputFile = tokens;
                else continue;
                try (FileOutputStream output = new FileOutputStream(outputFile)) {
                    int n; while ((n = tar.read(buffer)) != -1) output.write(buffer, 0, n);
                }
            }
        } finally { archive.delete(); }
        if (!encoder.exists() || !decoder.exists() || !tokens.exists()) throw new Exception("El paquete de idioma quedó incompleto");
    }

    private String cleanTranscript(String text) {
        if (text == null) return "";
        return text
            .replaceAll("(?i)\\*\\s*(?:sad music|music|coughing|cough|whistling|murmuring|speaking in foreign language)\\s*\\*", " ")
            .replaceAll("(?i)\\(\\s*(?:coughing|cough|whistling|murmuring|speaking in foreign language)\\s*\\)", " ")
            .replaceAll("\\s+", " ").trim();
    }

    private String removeChunkOverlap(String transcript) {
        String[] prior = previousTranscriptTail.isEmpty() ? new String[0] : previousTranscriptTail.split("\\s+");
        String[] current = transcript.split("\\s+");
        int overlap = 0;
        int limit = Math.min(6, Math.min(prior.length, current.length));
        for (int size = limit; size >= 2; size--) {
            boolean matches = true;
            for (int i = 0; i < size; i++) {
                if (!comparableWord(prior[prior.length - size + i]).equals(comparableWord(current[i]))) {
                    matches = false;
                    break;
                }
            }
            if (matches) { overlap = size; break; }
        }
        String remaining = transcript;
        if (overlap > 0) {
            int cursor = 0;
            for (int i = 0; i < overlap; i++) {
                int start = transcript.indexOf(current[i], cursor);
                if (start < 0) break;
                cursor = start + current[i].length();
            }
            if (cursor > 0) remaining = transcript.substring(cursor).replaceFirst("^[\\p{Punct}\\s]+", "").trim();
        }
        int keepFrom = Math.max(0, current.length - 8);
        previousTranscriptTail = String.join(" ", java.util.Arrays.copyOfRange(current, keepFrom, current.length));
        return remaining;
    }

    private String comparableWord(String word) {
        return word.toLowerCase(Locale.ROOT).replaceAll("[^\\p{L}\\p{N}]", "");
    }

    private boolean isLikelyHallucination(String text) {
        String[] words = text.toLowerCase(Locale.ROOT).split("\\s+");
        int repeated = 1;
        for (int i = 1; i < words.length; i++) {
            repeated = words[i].equals(words[i - 1]) ? repeated + 1 : 1;
            if (repeated >= 5) return true;
        }
        return text.matches("(?s).*?(\\S{2,12})\\1{4,}.*");
    }

    private String translate(String source, String target, String text) throws Exception {
        String pair = source + "_" + target;
        if (translator == null || !pair.equals(translatorPair)) {
            closeTranslator();
            TranslatorOptions options = new TranslatorOptions.Builder().setSourceLanguage(source).setTargetLanguage(target).build();
            translator = Translation.getClient(options);
            translatorPair = pair;
            Tasks.await(translator.downloadModelIfNeeded(new DownloadConditions.Builder().build()));
        }
        return Tasks.await(translator.translate(text));
    }

    private boolean isSupportedLanguage(String language) {
        return "es".equals(language) || "en".equals(language) || "fr".equals(language)
                || "de".equals(language) || "it".equals(language) || "pl".equals(language);
    }

    private synchronized void closeTranslator() {
        if (translator != null) { translator.close(); translator = null; }
        translatorPair = "";
    }

    private static String safeMessage(Exception error) {
        return error.getMessage() == null ? error.getClass().getSimpleName() : error.getMessage();
    }

    @Override
    protected void handleOnDestroy() {
        running = false;
        worker.execute(() -> {
            running = false;
            if (recognizer != null) { recognizer.release(); recognizer = null; }
            if (speakers != null) { speakers.release(); speakers = null; }
            if (speakerExtractor != null) { speakerExtractor.release(); speakerExtractor = null; }
        });
        translationWorker.execute(this::closeTranslator);
        worker.shutdown();
        translationWorker.shutdown();
        super.handleOnDestroy();
    }
}
