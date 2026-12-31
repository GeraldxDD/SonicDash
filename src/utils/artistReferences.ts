import type { VideoItem } from '../types';

export function artistKey(name: string) {
  return name.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '')
    .replace(/(?:\s*-\s*topic|vevo)$/, '').replace(/[^\p{L}\p{N}]/gu, '');
}

export function sameArtist(item: VideoItem, candidates: VideoItem[]) {
  const key = artistKey(item.channel);
  if (!key || ['youtube', 'youtubecreator'].includes(key)) return [];
  return [...new Map(candidates.filter((entry) => entry.id !== item.id &&
    ((item.channelId && entry.channelId === item.channelId) || artistKey(entry.channel) === key))
    .map((entry) => [entry.id, entry])).values()].slice(0, 8);
}

export function initialVideoHeight(network?: { saveData?: boolean; effectiveType?: string; type?: string; downlink?: number }) {
  if (network?.saveData || network?.type === 'cellular' || ['slow-2g', '2g', '3g'].includes(network?.effectiveType ?? '') ||
      (typeof network?.downlink === 'number' && network.downlink > 0 && network.downlink < 2)) return 360;
  return 720;
}
