// Model metadata checked against @mlc-ai/web-llm 0.2.89
// (prebuiltAppConfig in node_modules/@mlc-ai/web-llm/lib/index.js).
export const DEFAULT_MODEL = {
  id: 'Qwen3-1.7B-q4f16_1-MLC',
  label: 'Qwen3 1.7B',
  wasmFile: 'wasm/Qwen3-1.7B-q4f16_1_cs1k-webgpu.wasm',
};

export const MODELS = [DEFAULT_MODEL];

export const DEFAULT_MODEL_ID = DEFAULT_MODEL.id;

export function getModel(modelId) {
  const model = MODELS.find((candidate) => candidate.id === modelId);
  if (!model) {
    throw new Error(`Unknown model: ${modelId}`);
  }
  return model;
}
