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
import com.google.mlkit.nl.languageid.LanguageIdentification;
import com.google.mlkit.nl.languageid.LanguageIdentifier;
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
import org.apache.commons.compress.archivers.tar.TarArchiveEntry;
import org.apache.commons.compress.archivers.tar.TarArchiveInputStream;
import org.apache.commons.compress.compressors.bzip2.BZip2CompressorInputStream;

@CapacitorPlugin(name = "KlkOfflineCaptions")
public class CallCaptionsPlugin extends Plugin {
    private static final String MODEL_URL = "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-whisper-tiny.tar.bz2";
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private volatile boolean running = false;
    private static final String SPEAKER_MODEL = "klk-captions/campplus.onnx";
    private static final int SAMPLE_RATE = 16000;
    private static final int CHUNK_SAMPLES = SAMPLE_RATE * 4;
    private static final double MIN_VOICE_POWER = 0.000025;
    private static final float SPEAKER_THRESHOLD = 0.69f;
    private static final float SPEAKER_MARGIN = 0.10f;
    private static final int VERIFY_FRAME = SAMPLE_RATE / 2;
    private static final int VERIFY_CONTEXT = SAMPLE_RATE * 5 / 4;
    private static final float FRAME_THRESHOLD = 0.62f;
    private static final String SEPARATOR_ASSET = "klk-captions/convtasnet-3fa85c7b.onnx";
    private static final long SEPARATOR_BYTES = 20166704;
    private static native long openSeparator(String path);
    private static native float[][] separateAudio(long handle, float[] audio);
    private static native void closeSeparator(long handle);
    private File modelDir;
    private SpeakerEmbeddingExtractor speakerExtractor;
    private float[] enrolledVoice;
    private long separator;
    private OfflineRecognizer recognizer;
    private Translator translator;
    private String translatorPair = "";
    private LanguageIdentifier languageIdentifier;
    private String previousTranscriptTail = "";
    private String stableSourceLanguage = "";
    private String candidateSourceLanguage = "";
    private int candidateSourceLanguageRuns = 0;

    @PluginMethod
    public void start(PluginCall call) {
        worker.execute(() -> {
            try {
                ensureModel();
                ensureSeparator();
                if (speakerExtractor == null) {
                    speakerExtractor = new SpeakerEmbeddingExtractor(getContext().getAssets(),
                            new SpeakerEmbeddingExtractorConfig(SPEAKER_MODEL, 1, false, "cpu"));
                }
                enrolledVoice = null;
                running = true;
                previousTranscriptTail = "";
                stableSourceLanguage = "";
                candidateSourceLanguage = "";
                candidateSourceLanguageRuns = 0;
                JSObject result = new JSObject();
                result.put("ready", true);
                result.put("offline", true);
                result.put("speakerSeparation", true);
                call.resolve(result);
            } catch (Exception | LinkageError error) {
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
        int encodedChunkLength = ((CHUNK_SAMPLES * 2 + 2) / 3) * 4;
        if (audio == null || audio.length() != encodedChunkLength) {
            call.reject("El audio debe contener cuatro segundos a 16 kHz.");
            return;
        }
        if (!("es".equals(target) || "en".equals(target) || "fr".equals(target))) {
            call.reject("Idioma de salida no compatible.");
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
                if (bytes.length != CHUNK_SAMPLES * 2) {
                    call.reject("El audio debe contener cuatro segundos a 16 kHz.");
                    return;
                }
                float[] samples = new float[CHUNK_SAMPLES];
                double signalPower = 0.0;
                float peak = 0.0f;
                for (int i = 0; i < samples.length; i++) {
                    short value = (short) (((bytes[2 * i + 1] & 0xff) << 8) | (bytes[2 * i] & 0xff));
                    samples[i] = value / 32768.0f;
                    signalPower += samples[i] * samples[i];
                    peak = Math.max(peak, Math.abs(samples[i]));
                }
                // Whisper hallucinates words over silence and very low-level call noise.
                if (samples.length == 0 || signalPower / samples.length < MIN_VOICE_POWER || peak < 0.012f) {
                    previousTranscriptTail = "";
                    JSObject empty = new JSObject(); empty.put("noSpeech", true); call.resolve(empty); return;
                }
                if (enroll) {
                    float[] embedding = speakerEmbedding(samples);
                    JSObject result = new JSObject();
                    enrolledVoice = embedding.length > 0 ? embedding : null;
                    result.put("voiceEnrolled", enrolledVoice != null);
                    call.resolve(result);
                    return;
                }
                float[] voice = isolateEnrolledSpeaker(samples);
                if (voice == null) {
                    previousTranscriptTail = "";
                    JSObject result = new JSObject();
                    result.put("noSpeech", true);
                    call.resolve(result);
                    return;
                }
                stream = recognizer.createStream();
                // The multilingual Whisper model has automatic detection enabled in its config.
                stream.acceptWaveform(voice, SAMPLE_RATE);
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
                String sourceLanguage = languageCode(decoded.getLang());
                if (sourceLanguage.isEmpty()) sourceLanguage = identifyLanguage(sourceText);
                if (!sourceLanguage.isEmpty()) sourceLanguage = stabilizeSourceLanguage(sourceLanguage);
                String translated = sourceText;
                boolean languageDetected = !sourceLanguage.isEmpty();
                boolean translationFailed = false;
                if (languageDetected && !sourceLanguage.equals(target)) {
                    try { translated = translate(sourceLanguage, target, sourceText); }
                    catch (Exception translationError) { translationFailed = true; translated = sourceText; }
                }
                if (!running) { call.resolve(new JSObject()); return; }
                JSObject result = new JSObject();
                result.put("source", sourceText);
                result.put("translated", translated);
                result.put("sourceLanguage", languageDetected ? sourceLanguage : "und");
                result.put("languageDetected", languageDetected);
                result.put("translationFailed", translationFailed);
                call.resolve(result);
            } catch (Exception error) {
                call.reject("Falló el subtitulado local: " + safeMessage(error));
            } finally { if (stream != null) stream.release(); }
        });
    }

    private void ensureSeparator() throws Exception {
        if (separator != 0) return;
        System.loadLibrary("klk_voice_separator");
        File model = new File(getContext().getFilesDir(), "convtasnet-3fa85c7b.onnx");
        if (model.length() != SEPARATOR_BYTES) {
            File partial = new File(model.getPath() + ".part");
            try {
                try (InputStream input = getContext().getAssets().open(SEPARATOR_ASSET);
                     FileOutputStream output = new FileOutputStream(partial)) {
                    byte[] buffer = new byte[64 * 1024];
                    int count;
                    while ((count = input.read(buffer)) != -1) output.write(buffer, 0, count);
                }
                if (partial.length() != SEPARATOR_BYTES || !partial.renameTo(model)) {
                    throw new IllegalStateException("No se pudo guardar el separador de voces.");
                }
            } finally {
                partial.delete();
            }
        }
        separator = openSeparator(model.getAbsolutePath());
        if (separator == 0) throw new IllegalStateException("No se pudo iniciar el separador de voces.");
    }

    private float[] isolateEnrolledSpeaker(float[] mixture) {
        if (enrolledVoice == null) return null;
        float[][] sources = separateAudio(separator, mixture);
        float first = sourceSimilarity(sources[0]);
        float second = sourceSimilarity(sources[1]);
        if (Math.max(first, second) < SPEAKER_THRESHOLD || Math.abs(first - second) < SPEAKER_MARGIN) {
            return null;
        }
        float[] selected = first > second ? sources[0] : sources[1];
        boolean hasVerifiedVoice = false;
        boolean[] verified = new boolean[selected.length / VERIFY_FRAME];
        for (int frame = 0; frame < verified.length; frame++) {
            int start = frame * VERIFY_FRAME;
            if (meanPower(selected, start, start + VERIFY_FRAME) < MIN_VOICE_POWER) continue;
            int contextStart = Math.max(0, Math.min(start - (VERIFY_CONTEXT - VERIFY_FRAME) / 2,
                    selected.length - VERIFY_CONTEXT));
            verified[frame] = sourceSimilarity(Arrays.copyOfRange(selected, contextStart,
                    contextStart + VERIFY_CONTEXT)) >= FRAME_THRESHOLD;
        }
        for (int frame = 0; frame < verified.length; frame++) {
            if (verified[frame]) hasVerifiedVoice = true;
            else Arrays.fill(selected, frame * VERIFY_FRAME, (frame + 1) * VERIFY_FRAME, 0f);
        }
        return hasVerifiedVoice ? selected : null;
    }

    private static double meanPower(float[] samples, int start, int end) {
        double power = 0.0;
        for (int i = start; i < end; i++) power += samples[i] * samples[i];
        return power / (end - start);
    }

    private float sourceSimilarity(float[] source) {
        double power = meanPower(source, 0, source.length);
        if (!Double.isFinite(power) || power < MIN_VOICE_POWER) return -1;
        float[] embedding = speakerEmbedding(source);
        if (embedding.length != enrolledVoice.length) return -1;

        double dot = 0.0, sourceNorm = 0.0, enrollmentNorm = 0.0;
        for (int i = 0; i < embedding.length; i++) {
            dot += embedding[i] * enrolledVoice[i];
            sourceNorm += embedding[i] * embedding[i];
            enrollmentNorm += enrolledVoice[i] * enrolledVoice[i];
        }
        double score = dot / Math.sqrt(sourceNorm * enrollmentNorm);
        return Double.isFinite(score) ? (float) score : -1;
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
            enrolledVoice = null;
            closeTranslator();
        });
        JSObject result = new JSObject();
        result.put("stopped", true);
        call.resolve(result);
    }

    private synchronized void ensureModel() throws Exception {
        if (recognizer != null) return;
        modelDir = new File(getContext().getFilesDir(), "klk-offline-captions/whisper-tiny");
        File encoder = new File(modelDir, "tiny-encoder.int8.onnx");
        File decoder = new File(modelDir, "tiny-decoder.int8.onnx");
        File tokens = new File(modelDir, "tiny-tokens.txt");
        if (!encoder.exists() || !decoder.exists() || !tokens.exists()) downloadModel(encoder, decoder, tokens);
        OfflineWhisperModelConfig whisper = new OfflineWhisperModelConfig(
            encoder.getAbsolutePath(), decoder.getAbsolutePath(), "", "transcribe", 1000, false, false);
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

    private String stabilizeSourceLanguage(String detected) {
        if (detected.equals(stableSourceLanguage)) {
            candidateSourceLanguage = "";
            candidateSourceLanguageRuns = 0;
            return stableSourceLanguage;
        }
        if (detected.equals(candidateSourceLanguage)) candidateSourceLanguageRuns++;
        else {
            candidateSourceLanguage = detected;
            candidateSourceLanguageRuns = 1;
        }
        if (candidateSourceLanguageRuns >= 2) {
            stableSourceLanguage = detected;
            candidateSourceLanguage = "";
            candidateSourceLanguageRuns = 0;
        }
        return stableSourceLanguage.isEmpty() ? detected : stableSourceLanguage;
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

    private String identifyLanguage(String text) throws Exception {
        if (languageIdentifier == null) languageIdentifier = LanguageIdentification.getClient();
        String detected = Tasks.await(languageIdentifier.identifyLanguage(text));
        if (detected == null || "und".equals(detected)) return "";
        String supported = TranslateLanguage.fromLanguageTag(detected);
        return supported == null ? "" : supported;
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

    private String languageCode(String language) {
        if (language == null) return "";
        String value = language.trim().toLowerCase(Locale.ROOT);
        // Sherpa returns the detected Whisper language as a BCP-47 tag. ML Kit
        // validates it against its supported-language list and returns null if absent.
        return TranslateLanguage.fromLanguageTag(value) == null ? "" : TranslateLanguage.fromLanguageTag(value);
    }

    private synchronized void closeTranslator() {
        if (translator != null) { translator.close(); translator = null; }
        translatorPair = "";
    }

    private static String safeMessage(Throwable error) {
        return error.getMessage() == null ? error.getClass().getSimpleName() : error.getMessage();
    }

    @Override
    protected void handleOnDestroy() {
        running = false;
        worker.execute(() -> {
            running = false;
            closeTranslator();
            if (recognizer != null) { recognizer.release(); recognizer = null; }
            enrolledVoice = null;
            if (separator != 0) { closeSeparator(separator); separator = 0; }
            if (speakerExtractor != null) { speakerExtractor.release(); speakerExtractor = null; }
            if (languageIdentifier != null) { languageIdentifier.close(); languageIdentifier = null; }
        });
        worker.shutdown();
        super.handleOnDestroy();
    }
}
