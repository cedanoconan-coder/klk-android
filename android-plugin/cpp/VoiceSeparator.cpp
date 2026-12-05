#include <dlfcn.h>
#include <jni.h>

#include <cstdint>
#include <memory>
#include <stdexcept>
#include <vector>

#include "onnxruntime_c_api.h"

namespace {
void check(const OrtApi& api, OrtStatus* status) {
    if (!status) return;
    std::unique_ptr<OrtStatus, decltype(api.ReleaseStatus)> error(status, api.ReleaseStatus);
    throw std::runtime_error(api.GetErrorMessage(error.get()));
}

const OrtApi& runtime() {
    // Sherpa supplies the single ONNX Runtime shared library used by both models.
    static const OrtApi* api = [] {
        auto* library = dlopen("libonnxruntime.so", RTLD_NOW | RTLD_LOCAL);
        if (!library) throw std::runtime_error("Could not load ONNX Runtime");
        auto getApi = reinterpret_cast<decltype(&OrtGetApiBase)>(dlsym(library, "OrtGetApiBase"));
        const OrtApi* result = getApi ? getApi()->GetApi(ORT_API_VERSION) : nullptr;
        if (!result) {
            dlclose(library);
            throw std::runtime_error("Incompatible ONNX Runtime API");
        }
        return result;
    }();
    return *api;
}

struct Separator {
    const OrtApi& api = runtime();
    std::unique_ptr<OrtEnv, decltype(api.ReleaseEnv)> env{nullptr, api.ReleaseEnv};
    std::unique_ptr<OrtSession, decltype(api.ReleaseSession)> session{nullptr, api.ReleaseSession};
    std::unique_ptr<OrtMemoryInfo, decltype(api.ReleaseMemoryInfo)> memory{nullptr, api.ReleaseMemoryInfo};

    explicit Separator(const char* path) {
        OrtEnv* newEnv = nullptr;
        check(api, api.CreateEnv(ORT_LOGGING_LEVEL_WARNING, "KLK", &newEnv));
        env.reset(newEnv);
        OrtSessionOptions* newOptions = nullptr;
        check(api, api.CreateSessionOptions(&newOptions));
        std::unique_ptr<OrtSessionOptions, decltype(api.ReleaseSessionOptions)> options(
            newOptions, api.ReleaseSessionOptions);
        check(api, api.SetIntraOpNumThreads(options.get(), 2));
        OrtSession* newSession = nullptr;
        check(api, api.CreateSession(env.get(), path, options.get(), &newSession));
        session.reset(newSession);
        OrtMemoryInfo* newMemory = nullptr;
        check(api, api.CreateCpuMemoryInfo(OrtArenaAllocator, OrtMemTypeDefault, &newMemory));
        memory.reset(newMemory);
    }

    jobjectArray run(JNIEnv* jni, jfloatArray audio) const {
        const jsize frames = jni->GetArrayLength(audio);
        if (frames != 64000) throw std::runtime_error("Expected four seconds of 16 kHz audio");
        std::vector<float> samples(frames);
        jni->GetFloatArrayRegion(audio, 0, frames, samples.data());
        const int64_t inputShape[] = {1, frames};
        OrtValue* input = nullptr;
        check(api, api.CreateTensorWithDataAsOrtValue(memory.get(), samples.data(),
            samples.size() * sizeof(float), inputShape, 2, ONNX_TENSOR_ELEMENT_DATA_TYPE_FLOAT, &input));
        std::unique_ptr<OrtValue, decltype(api.ReleaseValue)> waveform(input, api.ReleaseValue);
        const char* inputNames[] = {"mixture"};
        const char* outputNames[] = {"sources"};
        const OrtValue* inputs[] = {waveform.get()};
        OrtValue* output = nullptr;
        check(api, api.Run(session.get(), nullptr, inputNames, inputs, 1, outputNames, 1, &output));
        std::unique_ptr<OrtValue, decltype(api.ReleaseValue)> sources(output, api.ReleaseValue);

        OrtTensorTypeAndShapeInfo* shapeInfo = nullptr;
        check(api, api.GetTensorTypeAndShape(sources.get(), &shapeInfo));
        std::unique_ptr<OrtTensorTypeAndShapeInfo, decltype(api.ReleaseTensorTypeAndShapeInfo)> shape(
            shapeInfo, api.ReleaseTensorTypeAndShapeInfo);
        size_t rank = 0;
        check(api, api.GetDimensionsCount(shape.get(), &rank));
        if (rank != 3) throw std::runtime_error("Unexpected source tensor rank");
        int64_t dimensions[3];
        check(api, api.GetDimensions(shape.get(), dimensions, 3));
        if (dimensions[0] != 1 || dimensions[1] != 2 || dimensions[2] < frames)
            throw std::runtime_error("Unexpected source tensor dimensions");
        void* data = nullptr;
        check(api, api.GetTensorMutableData(sources.get(), &data));
        const auto* separated = static_cast<const float*>(data);
        jclass arrayType = jni->FindClass("[F");
        if (!arrayType) return nullptr;
        jobjectArray result = jni->NewObjectArray(2, arrayType, nullptr);
        if (!result) return nullptr;
        for (int source = 0; source < 2; ++source) {
            jfloatArray channel = jni->NewFloatArray(frames);
            if (!channel) return nullptr;
            jni->SetFloatArrayRegion(channel, 0, frames, separated + source * dimensions[2]);
            jni->SetObjectArrayElement(result, source, channel);
            jni->DeleteLocalRef(channel);
        }
        return result;
    }
};

void throwJava(JNIEnv* env, const std::exception& error) {
    jclass type = env->FindClass("java/lang/IllegalStateException");
    if (type) env->ThrowNew(type, error.what());
}
}  // namespace

extern "C" JNIEXPORT jlong JNICALL
Java_com_klk_familia_CallCaptionsPlugin_openSeparator(JNIEnv* env, jclass, jstring path) {
    const char* model = env->GetStringUTFChars(path, nullptr);
    if (!model) return 0;
    jlong handle = 0;
    try {
        handle = reinterpret_cast<jlong>(new Separator(model));
    } catch (const std::exception& error) {
        throwJava(env, error);
    }
    env->ReleaseStringUTFChars(path, model);
    return handle;
}

extern "C" JNIEXPORT jobjectArray JNICALL
Java_com_klk_familia_CallCaptionsPlugin_separateAudio(JNIEnv* env, jclass, jlong handle, jfloatArray audio) {
    try {
        return reinterpret_cast<Separator*>(handle)->run(env, audio);
    } catch (const std::exception& error) {
        throwJava(env, error);
        return nullptr;
    }
}

extern "C" JNIEXPORT void JNICALL
Java_com_klk_familia_CallCaptionsPlugin_closeSeparator(JNIEnv*, jclass, jlong handle) {
    delete reinterpret_cast<Separator*>(handle);
}
