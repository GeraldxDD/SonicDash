export const bands = [60, 250, 1000, 4000, 12000];
export const presets = {
  Plano: [0, 0, 0, 0, 0],
  Graves: [7, 4, 0, 0, -1],
  Voz: [-3, -1, 3, 5, 1],
  Fiesta: [5, 2, -1, 2, 4],
};

export function createMixer(context, media) {
  const source = context.createMediaElementSource(media);
  const filters = bands.map((frequency, index) => {
    const filter = context.createBiquadFilter();
    filter.type = index === 0 ? 'lowshelf' : index === bands.length - 1 ? 'highshelf' : 'peaking';
    filter.frequency.value = frequency;
    filter.Q.value = 1;
    return filter;
  });
  const gain = context.createGain();
  const limiter = context.createDynamicsCompressor();
  limiter.threshold.value = -3;
  limiter.knee.value = 0;
  limiter.ratio.value = 20;
  limiter.attack.value = 0.003;
  limiter.release.value = 0.15;
  const nodes = [source, ...filters, gain, limiter];
  nodes.forEach((node, index) => node.connect(nodes[index + 1] || context.destination));
  return {
    update(volume, levels) {
      gain.gain.setTargetAtTime(volume / 100, context.currentTime, 0.015);
      filters.forEach((filter, index) => {
        filter.gain.setTargetAtTime(levels[index], context.currentTime, 0.015);
      });
    },
    destroy() { nodes.forEach((node) => node.disconnect()); },
  };
}
