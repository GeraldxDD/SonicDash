import { useEffect, useState } from 'react';
import type { VideoItem } from '../types';
import { artistKey, belongsToArtist } from '../utils/artistReferences';
import { findCatalogSongs, listArtistAlbums, type Album, type CatalogArtist } from '../utils/musicCatalog';
import { isAlternateRecording, searchKey, textMatch } from '../utils/searchRelevance';
import { fetchMusicFeed, searchVideoPage } from '../utils/ytxApi';

type ArtistCatalog = {
  key: string; name: string; channelId?: string; media: VideoItem[]; albums: Album[];
  cursor: string | null; loading: boolean; failed: boolean;
};

const unavailable = ['youtube', 'youtubecreator', ''];

function collect(items: VideoItem[], name: string, channelId?: string) {
  const seen = new Set<string>();
  return items.filter((item) => {
    if (seen.has(item.id) || !belongsToArtist(item, name, channelId) || isAlternateRecording(item.title)) return false;
    seen.add(item.id);
    return true;
  });
}

async function identify(item: VideoItem): Promise<CatalogArtist | undefined> {
  const source = item.title.split(/\s*[|｜]\s*/)[0]
    .replace(/\([^)]*(official|oficial|lyrics|letra)[^)]*\)/gi, '').trim();
  if (!source || /^loading youtube video/i.test(source)) return;
  const found = await findCatalogSongs(source).catch(() => undefined);
  const matches = (found?.tracks ?? []).filter((track) => !isAlternateRecording(track.title) &&
    textMatch(track.title, source) >= 75 && (
      artistKey(track.artist) === artistKey(item.channel) ||
      ` ${searchKey(source)} `.includes(` ${searchKey(track.artist)} `)
    ));
  if (matches[0]) return matches[0];
  if (!unavailable.includes(artistKey(item.channel))) {
    const byArtist = await findCatalogSongs(item.channel.replace(/\s*-\s*Topic$|VEVO$/i, '').trim()).catch(() => undefined);
    return byArtist?.artists.find((entry) => artistKey(entry.artist) === artistKey(item.channel));
  }
}

export function useArtistCatalog(anchor: VideoItem | null, enabled: boolean) {
  const [result, setResult] = useState<ArtistCatalog>();
  const key = anchor && enabled ? `${anchor.id}:${anchor.channel}:${anchor.title}` : '';
  const current = key && result?.key === key ? result : undefined;

  useEffect(() => {
    if (!anchor || !key) return;
    let active = true;
    async function load(item: VideoItem) {
      const preliminary = item.channel.replace(/\s*-\s*Topic$|VEVO$/i, '').trim();
      const original = unavailable.includes(artistKey(preliminary)) ? '' : preliminary;
      const early = original ? searchVideoPage(original, null, false).catch(() => undefined) : undefined;
      const credit = await identify(item);
      if (!active) return;
      const name = credit?.artist || original;
      const channelId = artistKey(name) === artistKey(original) ? item.channelId : undefined;
      if (!name) {
        setResult({ key, name, media: [], albums: [], cursor: null, loading: false, failed: false });
        return;
      }
      const videoRequest = early && artistKey(name) === artistKey(original) ? early : searchVideoPage(name, null, false).catch(() => undefined);
      const mediaRequest = credit || item.isMusic ? fetchMusicFeed(name, true) : Promise.resolve([]);
      const albumRequest = credit ? listArtistAlbums(credit).catch(() => []) : Promise.resolve([]);
      setResult({ key, name, channelId, media: [], albums: [], cursor: null, loading: true, failed: false });
      function update(patch: (value: ArtistCatalog) => ArtistCatalog) {
        if (active) setResult((prior) => prior?.key === key ? patch(prior) : prior);
      }
      const [page] = await Promise.all([
        videoRequest.then((page) => {
          if (page) update((prior) => ({ ...prior, cursor: page.nextpage,
            media: collect([...prior.media, ...page.items], name, channelId) }));
          return page;
        }),
        mediaRequest.then((songs) => update((prior) => ({ ...prior, media: collect([...prior.media, ...songs], name, channelId) }))),
        albumRequest.then((albums) => update((prior) => ({ ...prior, albums }))),
      ]);
      update((prior) => ({ ...prior, loading: false, failed: !page && !prior.media.length && !prior.albums.length }));
    }
    void load(anchor);
    return () => { active = false; };
  }, [key, anchor]);

  async function loadMore() {
    if (!current?.cursor || current.loading) return;
    const { key, name, channelId, cursor } = current;
    setResult((prev) => prev?.key === key ? { ...prev, loading: true } : prev);
    try {
      const page = await searchVideoPage(name, cursor, false);
      setResult((prev) => prev?.key === key ? { ...prev, media: collect([...prev.media, ...page.items], name, channelId),
        cursor: page.nextpage === cursor ? null : page.nextpage, loading: false, failed: false } : prev);
    } catch {
      setResult((prev) => prev?.key === key ? { ...prev, loading: false, failed: true } : prev);
    }
  }

  return { result: current, loading: Boolean(key && !current), loadMore };
}
