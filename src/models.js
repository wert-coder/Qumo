// Model metadata checked against @mlc-ai/web-llm 0.2.89
// (prebuiltAppConfig in node_modules/@mlc-ai/web-llm/lib/index.js).
const MODEL_DEFINITIONS = [
  {
    id: 'Qwen3.5-4B-q4f16_1-MLC',
    label: 'Qwen3.5 4B',
    shortLabel: '4B',
    wasmFile: 'wasm/Qwen3.5-4B-q4f16_1_cs1k-webgpu.wasm',
    remoteUrl: 'https://huggingface.co/mlc-ai/Qwen3.5-4B-q4f16_1-MLC',
    cacheBaseUrl:
      'https://huggingface.co/mlc-ai/Qwen3.5-4B-q4f16_1-MLC/resolve/main/',
  },
  {
    id: 'Qwen3-4B-q4f16_1-MLC',
    label: 'Qwen3 4B',
    shortLabel: '4B',
    wasmFile: 'wasm/Qwen3-4B-q4f16_1_cs1k-webgpu.wasm',
    remoteUrl: 'https://huggingface.co/mlc-ai/Qwen3-4B-q4f16_1-MLC',
    cacheBaseUrl:
      'https://huggingface.co/mlc-ai/Qwen3-4B-q4f16_1-MLC/resolve/main/',
  },
  {
    id: 'Qwen3-1.7B-q4f16_1-MLC',
    label: 'Qwen3 1.7B',
    shortLabel: '1.7B',
    wasmFile: 'wasm/Qwen3-1.7B-q4f16_1_cs1k-webgpu.wasm',
    remoteUrl: 'https://huggingface.co/mlc-ai/Qwen3-1.7B-q4f16_1-MLC',
    cacheBaseUrl:
      'https://huggingface.co/mlc-ai/Qwen3-1.7B-q4f16_1-MLC/resolve/main/',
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

/**
 * WebLLM throws a ModelNotLoadedError (as a string from its worker handler)
 * when the worker's engine has no loaded model, for example after a Windows
 * WebGPU device loss unloaded it. Treat those messages as recoverable so the
 * offscreen engine can reload the model once and retry instead of failing the
 * user's question with the raw WebLLM error.
 */
export function isModelNotLoadedError(error) {
  const text =
    typeof error === 'string'
      ? error
      : error && typeof error === 'object' && typeof error.message === 'string'
        ? error.message
        : String(error ?? '');
  return /ModelNotLoadedError|Model not loaded before trying to complete|is not loaded with a model/i.test(
    text,
  );
}
