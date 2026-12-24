import test from 'node:test';
import assert from 'node:assert/strict';
import {
  adapterRequestOptions,
  installAdapterFallback,
} from '../src/webgpu.js';

test('adapterRequestOptions tries default and low-power after high-performance', () => {
  assert.deepEqual(adapterRequestOptions({ powerPreference: 'high-performance' }), [
    { powerPreference: 'high-performance' },
    {},
    { powerPreference: 'low-power' },
  ]);
  assert.deepEqual(adapterRequestOptions({ powerPreference: 'low-power', foo: true }), [
    { powerPreference: 'low-power', foo: true },
    { foo: true },
  ]);
  assert.deepEqual(adapterRequestOptions({ powerPreference: 'high-performance', foo: true }), [
    { powerPreference: 'high-performance', foo: true },
    { foo: true },
    { foo: true, powerPreference: 'low-power' },
  ]);
  assert.deepEqual(adapterRequestOptions(undefined), [{}, { powerPreference: 'low-power' }]);
  assert.deepEqual(adapterRequestOptions(null), [{}, { powerPreference: 'low-power' }]);
});

test('installAdapterFallback wraps once and returns the first fallback adapter', async () => {
  const calls = [];
  const adapter = { name: 'default' };
  const gpu = {
    async requestAdapter(options) {
      calls.push(options);
      return options?.powerPreference === 'high-performance' ? null : adapter;
    },
  };
  assert.equal(installAdapterFallback(gpu), true);
  assert.equal(installAdapterFallback(gpu), true);
  assert.equal(
    await gpu.requestAdapter({ powerPreference: 'high-performance' }),
    adapter,
  );
  assert.deepEqual(calls, [{ powerPreference: 'high-performance' }, {}]);
});

test('installAdapterFallback continues after errors and returns null when no adapter exists', async () => {
  const calls = [];
  const adapter = { name: 'low' };
  const gpu = {
    async requestAdapter(options) {
      calls.push(options);
      if (options?.powerPreference === 'high-performance') {
        throw new Error('adapter request failed');
      }
      if (options?.powerPreference === 'low-power') return adapter;
      return null;
    },
  };
  assert.equal(installAdapterFallback(gpu), true);
  assert.equal(
    await gpu.requestAdapter({ powerPreference: 'high-performance' }),
    adapter,
  );
  assert.deepEqual(calls, [
    { powerPreference: 'high-performance' },
    {},
    { powerPreference: 'low-power' },
  ]);

  const emptyGpu = {
    async requestAdapter() {
      return null;
    },
  };
  assert.equal(installAdapterFallback(emptyGpu), true);
  assert.equal(
    await emptyGpu.requestAdapter({ powerPreference: 'high-performance' }),
    null,
  );
});

test('installAdapterFallback rethrows when every request throws and skips missing GPU', async () => {
  const gpu = {
    async requestAdapter() {
      throw new Error('no adapter');
    },
  };
  installAdapterFallback(gpu);
  await assert.rejects(
    gpu.requestAdapter({ powerPreference: 'high-performance' }),
    /no adapter/,
  );
  assert.equal(installAdapterFallback(null), false);
  assert.equal(installAdapterFallback({}), false);
});
