import assert from 'node:assert/strict';
import test from 'node:test';
import { bands, createMixer, presets } from '../src/audio.js';

test('la amplificación y las cinco bandas pasan por el compresor antes de la salida', () => {
  const param = () => ({ value: 0, setTargetAtTime(value) { this.value = value; } });
  const nodes = [];
  function node(kind) {
    const entry = {
      kind, frequency: param(), Q: param(), gain: param(), threshold: param(), knee: param(),
      ratio: param(), attack: param(), release: param(),
      connect(target) { this.target = target; },
      disconnect() { this.target = null; },
    };
    nodes.push(entry);
    return entry;
  }
  const context = {
    currentTime: 1, destination: {},
    createMediaElementSource: () => node('media'),
    createBiquadFilter: () => node('filter'),
    createGain: () => node('gain'),
    createDynamicsCompressor: () => node('compressor'),
  };
  const mixer = createMixer(context, {});
  mixer.update(100, presets.Plano);
  assert.equal(nodes.at(-2).gain.value, 1);
  mixer.update(300, presets.Graves);
  assert.equal(nodes.at(-2).gain.value, 3);
  assert.deepEqual(nodes.slice(1, -2).map((filter) => filter.frequency.value), bands);
  assert.deepEqual(nodes.slice(1, -2).map((filter) => filter.gain.value), presets.Graves);
  assert.equal(nodes.at(-2).target.kind, 'compressor');
  assert.equal(nodes.at(-1).target, context.destination);
  mixer.destroy();
  assert.ok(nodes.every(({ target }) => target === null));
});
