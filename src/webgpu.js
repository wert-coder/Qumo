// WebLLM 0.2.89 always calls navigator.gpu.requestAdapter({
// powerPreference: 'high-performance' }). On some Windows systems that request
// returns null even though an adapter with another preference can run WebGPU.
// Try the default and low-power requests before reporting that no GPU exists.

const wrapped = new WeakSet();

function optionsKey(options) {
  return JSON.stringify(
    Object.keys(options)
      .sort()
      .map((key) => [key, options[key]]),
  );
}

export function adapterRequestOptions(options) {
  const base = options && typeof options === 'object' ? { ...options } : {};
  const attempts = [base];
  const seen = new Set([optionsKey(base)]);
  if (base.powerPreference) {
    const { powerPreference, ...rest } = base;
    for (const candidate of [rest, { ...rest, powerPreference: 'low-power' }]) {
      const key = optionsKey(candidate);
      if (!seen.has(key)) {
        seen.add(key);
        attempts.push(candidate);
      }
    }
  }
  return attempts;
}

export function installAdapterFallback(gpu) {
  if (!gpu || typeof gpu.requestAdapter !== 'function') return false;
  if (wrapped.has(gpu)) return true;
  const original = gpu.requestAdapter.bind(gpu);
  const requestAdapter = async (options) => {
    const attempts = adapterRequestOptions(options);
    let lastError;
    for (let index = 0; index < attempts.length; index += 1) {
      const attempt = attempts[index];
      try {
        const adapter = await original(attempt);
        if (adapter) {
          if (index > 0) {
            console.info(
              `[Qumo] WebGPU adapter found with ${
                attempt.powerPreference || 'default'
              } preference after the requested adapter was unavailable.`,
            );
          }
          return adapter;
        }
      } catch (error) {
        lastError = error;
      }
    }
    if (lastError) throw lastError;
    return null;
  };
  try {
    Object.defineProperty(gpu, 'requestAdapter', {
      value: requestAdapter,
      configurable: true,
      writable: true,
    });
  } catch {
    return false;
  }
  wrapped.add(gpu);
  return true;
}
