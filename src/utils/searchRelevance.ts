import type { VideoItem } from '../types';

export function searchKey(text: string) {
  return text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

const variant = /\b(remix|mashup|megamix|cover|karaoke|sped up|slowed|reaction|reaccion|mezcla|tributo|nightcore)\b/;
export function isAlternateRecording(text: string) {
  const normalized = searchKey(text);
  return variant.test(normalized) ||
    /\b(live (?:at|in|from)|en vivo|acoustic version|version acustica|dj mix)\b/.test(normalized) ||
    /[(\[–—-]\s*(?:live|mix|acoustic|instrumental|ac[uú]stico)\b/i.test(text);
}

function oneEdit(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1) return false;
  const first = [...a].findIndex((letter, i) => letter !== b[i]);
  if (first < 0) return true;
  if (a.length === b.length) {
    return a.slice(first + 1) === b.slice(first + 1) ||
      (a[first] === b[first + 1] && a[first + 1] === b[first] && a.slice(first + 2) === b.slice(first + 2));
  }
  return a.length > b.length
    ? a.slice(first + 1) === b.slice(first)
    : a.slice(first) === b.slice(first + 1);
}

export function probableCorrection(query: string, suggestions: string[]): string | undefined {
  const input = searchKey(query);
  if (suggestions.some((term) => searchKey(term) === input)) return undefined;
  const words = input.split(' ');
  return suggestions.find((suggestion) => {
    const next = searchKey(suggestion).split(' ');
    if (next.length !== words.length || input.length < 4) return false;
    const changed = words.filter((word, index) => word !== next[index]);
    return changed.length === 1 && words.every((word, index) =>
      word === next[index] || (word.length >= 3 && oneEdit(word, next[index])));
  });
}

export function textMatch(query: string, name: string) {
  const key = searchKey(query);
  const value = searchKey(name);
  if (!key || !value) return 0;
  if (key === value) return 100;
  if (` ${value} `.includes(` ${key} `)) return 75;
  const available = new Set(value.split(' '));
  const words = key.split(' ');
  return Math.round(60 * words.filter((word) => available.has(word)).length / words.length);
}

export function rankSearchVideos(query: string, items: VideoItem[]) {
  const wantsVariation = isAlternateRecording(query);
  const score = (item: VideoItem) => Math.max(textMatch(query, item.title), textMatch(query, item.channel), textMatch(query, `${item.channel} ${item.title}`)) -
    (!wantsVariation && isAlternateRecording(item.title) ? 55 : 0);
  return [...items].sort((a, b) => score(b) - score(a));
}

const suggestionsCache = new Map<string, string[]>();
export async function searchSuggestions(query: string): Promise<string[]> {
  const term = query.trim().slice(0, 160);
  if (term.length < 3 || /https?:\/\//i.test(term)) return [];
  const key = term.toLowerCase();
  const cached = suggestionsCache.get(key);
  if (cached) return cached;
  try {
    // Suggestions are optional: avoid changing the selected playback API instance.
    const response = await fetch(`https://api.piped.private.coffee/suggestions?query=${encodeURIComponent(term)}`,
      { signal: AbortSignal.timeout(2600) });
    if (!response.ok) return [];
    const data: unknown = await response.json();
    if (!Array.isArray(data)) return [];
    const items = [...new Set(data.filter((item): item is string => typeof item === 'string' && item.length <= 160))].slice(0, 8);
    if (suggestionsCache.size >= 80) suggestionsCache.clear();
    suggestionsCache.set(key, items);
    return items;
  } catch { return []; }
}
