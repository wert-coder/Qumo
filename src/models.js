// Model metadata checked against @mlc-ai/web-llm 0.2.89
// (prebuiltAppConfig in node_modules/@mlc-ai/web-llm/lib/index.js).
// Model downloads are pinned to reviewed Hugging Face commits and verified
// against the SHA-256 checksums in src/model-checksums.json by the build and
// download scripts. WebLLM keeps the pinned /resolve/<revision>/ URLs as cache
// keys, so bundled builds seed the same cache entries the loader requests.
const MODEL_DEFINITIONS = [
  {
    id: 'Qwen3.5-4B-q4f16_1-MLC',
    label: 'Qwen3.5 4B',
    shortLabel: '4B',
    wasmFile: 'wasm/Qwen3.5-4B-q4f16_1_cs1k-webgpu.wasm',
    remoteUrl: 'https://huggingface.co/mlc-ai/Qwen3.5-4B-q4f16_1-MLC',
    revision: '44b42469f9e192814bfd90440e3b377d89ba7a13',
    cacheBaseUrl:
      'https://huggingface.co/mlc-ai/Qwen3.5-4B-q4f16_1-MLC/resolve/44b42469f9e192814bfd90440e3b377d89ba7a13/',
  },
  {
    id: 'Qwen3-4B-q4f16_1-MLC',
    label: 'Qwen3 4B',
    shortLabel: '4B',
    wasmFile: 'wasm/Qwen3-4B-q4f16_1_cs1k-webgpu.wasm',
    remoteUrl: 'https://huggingface.co/mlc-ai/Qwen3-4B-q4f16_1-MLC',
    revision: 'a5c9fab855e3ccbdfed2e7e69683d75f30332161',
    cacheBaseUrl:
      'https://huggingface.co/mlc-ai/Qwen3-4B-q4f16_1-MLC/resolve/a5c9fab855e3ccbdfed2e7e69683d75f30332161/',
  },
  {
    id: 'Qwen3-1.7B-q4f16_1-MLC',
    label: 'Qwen3 1.7B',
    shortLabel: '1.7B',
    wasmFile: 'wasm/Qwen3-1.7B-q4f16_1_cs1k-webgpu.wasm',
    remoteUrl: 'https://huggingface.co/mlc-ai/Qwen3-1.7B-q4f16_1-MLC',
    revision: '80b3abcec6c3b3f5355dc0cc99cc4fb578f192bc',
    cacheBaseUrl:
      'https://huggingface.co/mlc-ai/Qwen3-1.7B-q4f16_1-MLC/resolve/80b3abcec6c3b3f5355dc0cc99cc4fb578f192bc/',
  },
];

export const MODELS = Object.freeze(
  MODEL_DEFINITIONS.map((model) => Object.freeze(model)),
);

export const DEFAULT_MODEL = MODELS[0];
export const DEFAULT_MODEL_ID = DEFAULT_MODEL.id;

export const MODEL_ID_KEY = 'modelId';
export const MODEL_SOURCE_KEY = 'modelSource';
export const MODEL_BUNDLE_MANIFEST = 'bundle.json';
export const MODEL_SOURCES = Object.freeze({
  BUNDLED: 'bundled',
  REMOTE: 'remote',
});

export function getModel(modelId) {
  const model = MODELS.find((candidate) => candidate.id === modelId);
  if (!model) {
    throw new Error(`Unknown model: ${modelId}`);
  }
  return model;
}

export function resolveModelId(requested) {
  return typeof requested === 'string' && MODELS.some((model) => model.id === requested)
    ? requested
    : DEFAULT_MODEL_ID;
}

export function modelBundleManifestPath(modelId) {
  return `models/${getModel(modelId).id}/${MODEL_BUNDLE_MANIFEST}`;
}

export function resolveModelSource(requested, bundledAvailable) {
  if (requested === MODEL_SOURCES.REMOTE) return MODEL_SOURCES.REMOTE;
  if (
    requested === MODEL_SOURCES.BUNDLED ||
    requested === undefined ||
    requested === null ||
    requested === ''
  ) {
    return bundledAvailable ? MODEL_SOURCES.BUNDLED : MODEL_SOURCES.REMOTE;
  }
  return MODEL_SOURCES.REMOTE;
}

/**
 * Validate the build-generated manifest and turn each file into the exact
 * Hugging Face cache key WebLLM will look up. Returns null for a manifest from
 * a different model or build format.
 */
export function normalizeBundleManifest(raw, modelId = DEFAULT_MODEL_ID) {
  const model = MODELS.find((candidate) => candidate.id === modelId);
  if (!model) return null;
  if (!raw || typeof raw !== 'object') return null;
  if (raw.version !== 1 || raw.modelId !== model.id) return null;
  if (raw.baseUrl !== model.cacheBaseUrl) return null;
  if (!Array.isArray(raw.files) || raw.files.length === 0) return null;

  const files = [];
  for (const file of raw.files) {
    if (!file || typeof file.path !== 'string') return null;
    if (!/^[A-Za-z0-9._-]+$/.test(file.path)) return null;
    if (file.cache !== 'webllm/config' && file.cache !== 'webllm/model') {
      return null;
    }
    if (!Number.isSafeInteger(file.bytes) || file.bytes <= 0) return null;
    files.push({
      path: file.path,
      cache: file.cache,
      bytes: file.bytes,
      url: new URL(file.path, model.cacheBaseUrl).href,
    });
  }

  const totalBytes = files.reduce((sum, file) => sum + file.bytes, 0);
  return {
    version: 1,
    modelId: model.id,
    baseUrl: model.cacheBaseUrl,
    files,
    totalBytes,
  };
}

function errorText(error) {
  if (typeof error === 'string') return error;
  if (error && typeof error === 'object' && typeof error.message === 'string') {
    return error.message;
  }
  return String(error ?? '');
}

const MODEL_NOT_LOADED_PATTERN =
  /ModelNotLoadedError|Model not loaded before trying to complete|is not loaded with a model/i;
const GPU_RUNTIME_LOST_PATTERN =
  /Object has already been disposed|Tensor has already been disposed|Asyncify packed function has already been disposed|DeviceLostError|Device was lost|WebGPU device was lost|Device lost, calling Instance\.dispose|did not finish loading/i;
const NO_COMPATIBLE_GPU_PATTERN =
  /Unable to find a compatible GPU|WebGPU is not supported in your current environment|Cannot find WebGPU in the environment/i;

/**
 * WebLLM throws a ModelNotLoadedError (as a string from its worker handler)
 * when the worker's engine has no loaded model, for example after a Windows
 * WebGPU device loss unloaded it. Treat those messages as recoverable so the
 * offscreen engine can reload the model once and retry instead of failing the
 * user's question with the raw WebLLM error.
 */
export function isModelNotLoadedError(error) {
  return MODEL_NOT_LOADED_PATTERN.test(errorText(error));
}

/**
 * A lost WebGPU device can dispose WebLLM's TVM objects mid-load or mid-reply,
 * producing "Object has already been disposed" or DeviceLostError instead of
 * ModelNotLoadedError. Those mean the worker's runtime is unusable and a fresh
 * worker should load the model again. Also matches Qumo's own incomplete-load
 * error so the retry path treats a silently aborted reload the same way.
 */
export function isGpuRuntimeLostError(error) {
  return GPU_RUNTIME_LOST_PATTERN.test(errorText(error));
}

export function isRecoverableLocalModelError(error) {
  return isModelNotLoadedError(error) || isGpuRuntimeLostError(error);
}

/**
 * WebLLM throws this verbose error when navigator.gpu.requestAdapter() returns
 * null, even though navigator.gpu exists. Translate it into a short message
 * that tells the user what to check on Windows (hardware acceleration, driver,
 * browser restart) or that API mode is available.
 */
export function isNoCompatibleGpuError(error) {
  return NO_COMPATIBLE_GPU_PATTERN.test(errorText(error));
}

export function friendlyLocalModelError(error, browserName = 'your browser') {
  if (isNoCompatibleGpuError(error)) {
    return `No compatible GPU found. Check hardware acceleration and your GPU driver, then restart ${browserName} or press Retry. Or switch Run on to API.`;
  }
  if (/did not finish loading/i.test(errorText(error))) {
    return 'The on-device model did not finish loading. Press Retry to reload it.';
  }
  if (isModelNotLoadedError(error)) {
    return 'The on-device model was unloaded. Press Retry to reload it.';
  }
  if (isGpuRuntimeLostError(error)) {
    return 'The GPU reset while loading the model. Press Retry, update your GPU driver, or try Qwen3 1.7B. You can also switch Run on to API.';
  }
  return '';
}
