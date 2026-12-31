import { useEffect, useState } from 'react';
import type { VideoItem } from '../types';
import { sameArtist, artistKey } from '../utils/artistReferences';
import { fetchFeedVideos, fetchMusicFeed } from '../utils/ytxApi';

export function ArtistReferences({ item, existing = [], music = false, onOpen }: {
  item: VideoItem; existing?: VideoItem[]; music?: boolean; onOpen: (item: VideoItem) => void;
}) {
  const [remote, setRemote] = useState<{ id: string; items: VideoItem[] }>({ id: '', items: [] });
  const known = sameArtist(item, existing);
  useEffect(() => {
    let active = true;
    const key = artistKey(item.channel);
    if (!key || ['youtube', 'youtubecreator'].includes(key) || known.length >= 4) return;
    const lookup = music ? fetchMusicFeed(item.channel, true) : fetchFeedVideos('all', item.channel, { noSearchFallback: true });
    void lookup.catch(() => []).then((items) => { if (active) setRemote({ id: item.id, items }); });
    return () => { active = false; };
  }, [item.id, item.channel, music, known.length]);
  const items = sameArtist(item, [...existing, ...(remote.id === item.id ? remote.items : [])]);
  return <section className="my-4 rounded-2xl border border-[var(--ytx-border)] bg-[var(--ytx-surface)] p-4 text-[var(--ytx-text)]">
    <h2 className="mb-3 text-base font-bold">{item.channel ? `Más de ${item.channel}` : 'Más del artista'}</h2>
    {items.length ? <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {items.map((video) => <button type="button" key={video.id} onClick={() => onOpen(video)} className="min-w-0 text-left">
        <img loading="lazy" alt="" src={video.thumbnail} className="aspect-video w-full rounded-lg object-cover" />
        <span className="line-clamp-2 text-sm">{video.title}</span>
      </button>)}
    </div> : <p className="text-sm opacity-75">{remote.id === item.id || !artistKey(item.channel) || ['youtube', 'youtubecreator'].includes(artistKey(item.channel)) ? 'No encontramos coincidencias de este artista.' : 'Buscando contenido del artista…'}</p>}
  </section>;
}
