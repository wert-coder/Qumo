import { prebuiltAppConfig, WebWorkerMLCEngineHandler } from '@mlc-ai/web-llm';
import { MODELS } from './models.js';
import { installAdapterFallback } from './webgpu.js';

// WebLLM requests only a high-performance adapter by default.
installAdapterFallback(globalThis.navigator?.gpu);

// The model weights come from Hugging Face on first use. The executable
// WebAssembly runtime library is copied into dist/ at build time and loaded
// from the extension itself, so no remote code is fetched at runtime.
const modelList = MODELS.map((model) => {
  const base = prebuiltAppConfig.model_list.find(
    (candidate) => candidate.model_id === model.id,
  );
  if (!base) {
    throw new Error(
      `Model ${model.id} is not present in the installed WebLLM prebuilt config.`,
    );
  }
  return {
    ...base,
    model: model.cacheBaseUrl,
    model_lib: new URL(model.wasmFile, self.location.href).href,
  };
});

const handler = new WebWorkerMLCEngineHandler();
handler.engine.setAppConfig({
  ...prebuiltAppConfig,
  model_list: modelList,
});

self.onmessage = (event) => handler.onmessage(event);
