import { useEffect, useState } from 'react';
import type { VideoItem } from '../types';
import { listAlbumTracks, listArtistAlbums, searchMusicCatalog, type Album, type AlbumSession, type AlbumTrack, type CatalogArtist, type CatalogMatches } from '../utils/musicCatalog';

export type PlayAlbumTrack = (album: Album, tracks: AlbumTrack[], index: number) => void;

function AlbumTracks({ album, tracks, current, onPlay }: {
  album: Album; tracks: AlbumTrack[]; current?: number; onPlay: PlayAlbumTrack;
}) {
  return (
    <ol className="mt-2 space-y-1">
      {tracks.map((track, index) => (
        <li key={track.id}>
          <button type="button" onClick={() => onPlay(album, tracks, index)}
            aria-current={current === index ? 'true' : undefined}
            className="flex w-full gap-3 rounded-lg px-3 py-2 text-left text-sm hover:bg-[var(--ytx-surface-2)] aria-[current=true]:font-bold aria-[current=true]:text-[var(--ytx-accent)]">
            <span aria-hidden="true" className="shrink-0 opacity-70">{track.disc > 1 ? `${track.disc}.` : ''}{track.number || index + 1}.</span>
            <span>{track.title}</span>
          </button>
        </li>
      ))}
    </ol>
  );
}

function AlbumBrowser({ albums, onPlay }: { albums: Album[]; onPlay: PlayAlbumTrack }) {
  const [expanded, setExpanded] = useState<Album>();
  const [data, setData] = useState<{ id: number; tracks: AlbumTrack[]; failed?: boolean }>();
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!expanded) return;
    let active = true;
    const album = expanded;
    void listAlbumTracks(album).then(
      (tracks) => { if (active) setData({ id: album.id, tracks }); },
      () => { if (active) setData({ id: album.id, tracks: [], failed: true }); },
    );
    return () => { active = false; };
  }, [expanded, retry]);

  if (!albums.length) return null;
  const selected = expanded && albums.some((album) => album.id === expanded.id) ? expanded : undefined;
  return (
    <section className="my-4">
      <h3 className="mb-2 font-semibold">Álbumes</h3>
      <div className="flex gap-3 overflow-x-auto pb-2">
        {albums.map((album) => (
          <button key={album.id} type="button" aria-expanded={selected?.id === album.id}
            onClick={() => setExpanded(selected?.id === album.id ? undefined : album)}
            className="w-28 shrink-0 rounded-xl p-1 text-left hover:bg-[var(--ytx-surface-2)] aria-expanded:ring-1 aria-expanded:ring-[var(--ytx-accent)]">
            <div className="aspect-square rounded-lg bg-[var(--ytx-surface-2)]">
              {album.artwork && <img src={album.artwork} loading="lazy" alt="" className="h-full w-full rounded-lg object-cover" />}
            </div>
            <span className="mt-1 block line-clamp-2 text-sm font-semibold">{album.title}</span>
            <span className="block text-xs opacity-70">{album.artist}{album.year ? ` · ${album.year}` : ''}</span>
          </button>
        ))}
      </div>
      {selected && (
        <div className="mt-3 rounded-xl border border-[var(--ytx-border)] p-3">
          <h4 className="font-semibold">{selected.title}</h4>
          {data?.id !== selected.id ? <p role="status" className="text-sm">Cargando pistas…</p>
            : data.failed ? <button type="button" className="text-sm underline" onClick={() => { setData(undefined); setRetry((n) => n + 1); }}>Reintentar la carga de pistas</button>
              : data.tracks.length ? <AlbumTracks album={selected} tracks={data.tracks} onPlay={onPlay} />
                : <p className="text-sm">No hay pistas disponibles para este álbum.</p>}
        </div>
      )}
    </section>
  );
}

export function MusicSearchResults({ query, onSong, onPlayAlbumTrack }: {
  query: string; onSong: (track: AlbumTrack) => void; onPlayAlbumTrack: PlayAlbumTrack;
}) {
  const [data, setData] = useState<{ query: string; matches: CatalogMatches }>();
  const [selected, setSelected] = useState<CatalogArtist>();
  const [discography, setDiscography] = useState<{ artistId: number; albums: Album[] }>();
  useEffect(() => {
    if (!selected) return;
    let active = true;
    void listArtistAlbums(selected).catch(() => []).then((albums) => {
      if (active) setDiscography({ artistId: selected.artistId, albums });
    });
    return () => { active = false; };
  }, [selected]);
  useEffect(() => {
    let active = true;
    void searchMusicCatalog(query).then((matches) => { if (active) setData({ query, matches }); }, () => {});
    return () => { active = false; };
  }, [query]);
  if (data?.query !== query) return null;
  const { artists, albums, tracks } = data.matches;
  if (!artists.length && !albums.length && !tracks.length) return null;
  return (
    <section aria-label="Resultados de música" className="mb-6 rounded-2xl border border-[var(--ytx-border)] p-4">
      {artists.map((item) => (
        <button type="button" key={item.artistId} onClick={() => setSelected(selected?.artistId === item.artistId ? undefined : item)}
          aria-expanded={selected?.artistId === item.artistId}
          className="rounded-full bg-[var(--ytx-surface-2)] px-4 py-2 text-sm font-semibold">{item.artist} · Discografía</button>
      ))}
      {selected && discography?.artistId !== selected.artistId && <p role="status" className="mt-3 text-sm">Cargando discografía…</p>}
      <AlbumBrowser key={selected?.artistId ?? query}
        albums={selected && discography?.artistId === selected.artistId && discography.albums.length > 0 ? discography.albums : albums}
        onPlay={onPlayAlbumTrack} />
      {tracks.length > 0 && (
        <details open={!albums.length}>
          <summary className="cursor-pointer font-semibold">Canciones</summary>
          <ul className="mt-1 grid gap-1 sm:grid-cols-2">
            {tracks.map((track) => <li key={track.id}><button type="button" onClick={() => onSong(track)}
              className="w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-[var(--ytx-surface-2)]">{track.title} · {track.artist}</button></li>)}
          </ul>
        </details>
      )}
    </section>
  );
}

export function ArtistReferences({
  name, media, albums, albumRun, loading, failed, hasMore, onLoadMore, onOpen, onPlayAlbumTrack, playingId,
}: {
  name: string; media: VideoItem[]; albums: Album[]; albumRun: AlbumSession | null; loading: boolean;
  failed: boolean; hasMore: boolean; onLoadMore: () => void; onOpen: (item: VideoItem) => void;
  onPlayAlbumTrack?: PlayAlbumTrack; playingId?: string;
}) {
  return (
    <section className="my-4 rounded-2xl border border-[var(--ytx-border)] bg-[var(--ytx-surface)] p-4">
      <h2 className="mb-3 text-base font-bold">{name ? `Más de ${name}` : 'Más del artista'}</h2>
      {albumRun && onPlayAlbumTrack && <section><h3 className="font-semibold">{albumRun.album.title} · En reproducción</h3>
        <AlbumTracks album={albumRun.album} tracks={albumRun.tracks} current={albumRun.index} onPlay={onPlayAlbumTrack} />
      </section>}
      {onPlayAlbumTrack && <AlbumBrowser albums={albums} onPlay={onPlayAlbumTrack} />}
      {media.length > 0 && <>
        <h3 className="my-3 font-semibold">Videos y canciones</h3>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {media.map((item) => <button type="button" key={item.id} onClick={() => onOpen(item)}
            aria-current={playingId === item.id ? 'true' : undefined}
            className="min-w-0 rounded-lg p-1 text-left aria-[current=true]:ring-1 aria-[current=true]:ring-[var(--ytx-accent)]">
            <img loading="lazy" alt="" src={item.thumbnail} className="aspect-video w-full rounded-lg object-cover" />
            <span className="line-clamp-2 text-sm">{item.title}</span>
            <span className="text-xs opacity-70">{item.isMusic ? 'Canción' : 'Video'}</span>
          </button>)}
        </div>
      </>}
      {loading ? <p role="status" className="mt-3 text-sm">Buscando contenido del artista…</p>
        : !media.length && !albums.length && !albumRun && <p className="text-sm opacity-75">
          {failed ? 'El catálogo del artista no está disponible en este momento.' : 'No encontramos contenido de este artista.'}
        </p>}
      {!loading && hasMore && <button type="button" onClick={onLoadMore} className="mt-4 rounded-lg bg-[var(--ytx-surface-2)] px-3 py-2 text-sm">
        {failed ? 'Reintentar' : 'Ver más videos'}
      </button>}
    </section>
  );
}
