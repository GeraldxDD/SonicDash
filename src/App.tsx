import { ArtistReferences, MusicSearchResults } from './components/ArtistReferences';
import { useArtistCatalog } from './hooks/useArtistCatalog';
import { matchCatalogRecording, type Album, type AlbumSession, type AlbumTrack } from './utils/musicCatalog';
import { nextInArtistList } from './utils/artistReferences';
import { probableCorrection, searchSuggestions } from './utils/searchRelevance';
import { useWebRelease, WEB_BUILD_ID } from './hooks/useWebRelease';
import { takeWebCheckpoint, type WebCheckpoint } from './utils/webRelease';
import { PlaybackSound } from './components/PlaybackSound';
import { claimMediaSession, pauseMediaSession, releaseMediaSession } from './utils/mediaSession';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import { DownloadQualityModal } from './components/DownloadQualityModal';
import { GlassNavBar } from './components/GlassNavBar';
import { HomeView } from './components/HomeView';
import { LibraryView } from './components/LibraryView';
import { LiquidGlassDefs } from './components/LiquidGlassDefs';
import { MiniPlayerBar } from './components/MiniPlayerBar';
import { MusicView } from './components/MusicView';
import { SettingsView } from './components/SettingsView';
import { TopBar } from './components/TopBar';
import { WatchView } from './components/WatchView';
import { useYtxStorage } from './hooks/useLocalStore';
import {
  YTX_THEMES,
  type FeedCategory,
  type NavTab,
  type StreamFormat,
  type VideoDetails,
  type VideoItem,
} from './types';
import {
  prefetchAdFreeStream,
  resolveAdFreeDirectStream,
  warmMediaCdn,
} from './utils/clientDownloader';
import {
  loadRecommendationProfile,
  recordDislikeInteraction,
  recordLikeInteraction,
  recordSearchInteraction,
  recordSubscribeInteraction,
  recordWatchInteraction,
} from './utils/recommendationEngine';
import { fetchLiveTotalVisits, recordOrFetchTotalVisits } from './utils/visitCounter';
import { extractYouTubeId } from './utils/formatters';
import { prepareDeviceDownload } from './utils/deviceDownload';
import { selectLikedQueue } from './utils/personalQueue';
import {
  fetchFeedVideos,
  fetchMusicFeed,
  fetchVideoDetails,
  searchVideoPage,
} from './utils/ytxApi';
import { loadYouTubeIframeApi, type YTPlayerInstance } from './utils/ytIframeApi';

async function resolveCatalogSong(track: AlbumTrack, albumTitle?: string) {
  const term = `${track.artist} ${track.title}`;
  const videos = (await searchVideoPage(term).catch(() => undefined))?.items ?? [];
  return matchCatalogRecording(track, videos, albumTitle) ??
    matchCatalogRecording(track, await fetchMusicFeed(term, true), albumTitle);
}

export default function App() {
  const storage = useYtxStorage();

  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [showSettings, setShowSettings] = useState(false);

  const [category, setCategory] = useState<FeedCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [correctedSearch, setCorrectedSearch] = useState<{ query: string; term: string }>();
  const searchTerm = correctedSearch?.query === searchQuery ? correctedSearch.term : searchQuery;
  const feedRequest = useRef(0);
  const smartQueue = useRef<VideoItem[] | null>(null);
  const [artistAnchor, setArtistAnchor] = useState<VideoItem | null>(null);
  const [albumSession, setAlbumSession] = useState<AlbumSession | null>(null);
  const catalogPlaybackRequest = useRef(0);
  const catalogBusy = useRef(false);
  const artistCatalog = useArtistCatalog(artistAnchor, smartQueue.current === null);
  const musicRequest = useRef(0);
  const watchRequest = useRef(0);
  const audioHandoff = useRef<{ time: number; play: boolean }>({time: 0, play: true});
  const [audioOptions, setAudioOptions] = useState<Array<{url: string; label: string}>>([]);
  const [feedVideos, setFeedVideos] = useState<VideoItem[]>([]);
  const [loadingFeed, setLoadingFeed] = useState(true);
  const [loadingMoreFeed, setLoadingMoreFeed] = useState(false);
  const [searchExhausted, setSearchExhausted] = useState(false);
  const [feedError, setFeedError] = useState<string | null>(null);
  const feedRefreshNonceRef = useRef(Math.floor(Math.random() * 100000));
  const feedPageRef = useRef(0);
  const loadingMoreFeedRef = useRef(false);
  const needsPersonalizedRefreshRef = useRef(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const musicYtHostRef = useRef<HTMLDivElement | null>(null);
  const musicYtPlayerRef = useRef<YTPlayerInstance | null>(null);
  const musicEngineRef = useRef<'audio' | 'yt'>('audio');
  const handleNextMusicRef = useRef<() => void>(() => {});
  const [musicTrack, setMusicTrack] = useState<VideoItem | null>(null);
  const [musicAudioUrl, setMusicAudioUrl] = useState<string | undefined>(undefined);
  const [musicEngine, setMusicEngine] = useState<'audio' | 'yt'>('audio');
  const setIframeVolume = useCallback((volume: number) => {
    try { musicYtPlayerRef.current?.setVolume(volume); } catch {}
  }, []);
  const [musicPlaying, setMusicPlaying] = useState(false);
  const [musicCollapsed, setMusicCollapsed] = useState(false);
  const [musicTime, setMusicTime] = useState(0);
  const [musicDuration, setMusicDuration] = useState(0);

  const [activeWatchVideo, setActiveWatchVideo] = useState<VideoItem | null>(null);
  const [watchOpen, setWatchOpen] = useState(false);
  const watchRestore = useRef<{ time: number; play: boolean } | undefined>(undefined);
  const [watchDetails, setWatchDetails] = useState<VideoDetails | null>(null);
  const [loadingWatch, setLoadingWatch] = useState(false);

  const [downloadModalVideo, setDownloadModalVideo] = useState<VideoItem | null>(null);
  const [downloadFormats, setDownloadFormats] = useState<StreamFormat[]>([]);
  const [loadingFormats, setLoadingFormats] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [totalVisits, setTotalVisits] = useState<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((curr) => (curr === msg ? null : curr)), 3200);
  }, []);

  useEffect(() => {
    void recordOrFetchTotalVisits().then((count) => {
      if (count !== null) setTotalVisits(count);
    });
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => {
      void fetchLiveTotalVisits().then((count) => {
        if (count !== null) setTotalVisits(count);
      });
    }, 15000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!showSettings) return;
    void fetchLiveTotalVisits().then((count) => {
      if (count !== null) setTotalVisits(count);
    });
  }, [showSettings]);

  useEffect(() => {
    const root = document.documentElement;
    const mediaQuery = window.matchMedia?.('(prefers-color-scheme: dark)');

    const applyTheme = () => {
      const prefersDark = mediaQuery ? mediaQuery.matches : true;
      const useDark =
        storage.settings.themeMode === 'dark' ||
        (storage.settings.themeMode === 'system' && prefersDark);
      root.classList.toggle('dark', useDark);
    };

    applyTheme();

    const palette = YTX_THEMES.find((t) => t.id === storage.settings.accentId) || YTX_THEMES[0];
    root.style.setProperty('--ytx-accent', palette.hex);
    root.style.setProperty('--ytx-accent-soft', `${palette.hex}26`);

    const blurPx =
      storage.settings.glassIntensity === 'subtle'
        ? '14px'
        : storage.settings.glassIntensity === 'balanced'
          ? '22px'
          : '28px';
    root.style.setProperty('--ytx-blur', blurPx);

    if (storage.settings.themeMode === 'system' && mediaQuery?.addEventListener) {
      mediaQuery.addEventListener('change', applyTheme);
      return () => mediaQuery.removeEventListener('change', applyTheme);
    }
  }, [storage.settings.themeMode, storage.settings.accentId, storage.settings.glassIntensity]);

  useEffect(() => {
    musicEngineRef.current = musicEngine;
    if (musicEngine !== 'yt' || !musicTrack) return;
    const id = window.setInterval(() => {
      const yt = musicYtPlayerRef.current;
      if (!yt) return;
      try {
        const t = yt.getCurrentTime?.() || 0;
        const d = yt.getDuration?.() || 0;
        if (Number.isFinite(t)) setMusicTime(t);
        if (d > 0 && Number.isFinite(d)) setMusicDuration(d);
      } catch {

      }
    }, 350);
    return () => window.clearInterval(id);
  }, [musicEngine, musicTrack]);

  useEffect(() => {
    return () => {
      try {
        musicYtPlayerRef.current?.destroy?.();
      } catch {

      }
      musicYtPlayerRef.current = null;
    };
  }, []);

  useEffect(() => {
    warmMediaCdn();
  }, []);

  const loadFeed = useCallback(
    async (cat: FeedCategory, query: string, bumpNonce = false) => {
      const request = ++feedRequest.current;
      if (bumpNonce) {
        feedRefreshNonceRef.current += 1;
      }
      feedPageRef.current = 0;
      setLoadingFeed(true);
      setSearchExhausted(false);
      setFeedError(null);
      try {
        const options = {
          subscribedChannels: storage.subscriptions.map((s) => s.name),
          refreshNonce: feedRefreshNonceRef.current,
          appendPage: 0,
        };
        const exactResults = fetchFeedVideos(cat, query, options);
        const correction = query ? probableCorrection(query, await searchSuggestions(query)) : undefined;
        if (feedRequest.current !== request) { await exactResults; return; }
        setCorrectedSearch(correction ? { query, term: correction } : undefined);
        const revised = correction ? await fetchFeedVideos(cat, correction, options) : undefined;
        const items = revised?.length ? revised : await exactResults;
        if (feedRequest.current !== request) return;
        setFeedVideos(items);

        items.slice(0, 4).forEach((v) => {
          if (v.id) prefetchAdFreeStream(v.id, 360);
        });
      } catch (err) {
        if (feedRequest.current === request) setFeedError(err instanceof Error ? err.message : 'Failed to load videos');
      } finally {
        if (feedRequest.current === request) setLoadingFeed(false);
      }
    },
    [storage.subscriptions]
  );

  const handleLoadMoreFeed = useCallback(async () => {
    if (loadingMoreFeedRef.current || loadingFeed || (searchTerm && searchExhausted)) return;
    const request = feedRequest.current;
    loadingMoreFeedRef.current = true;
    setLoadingMoreFeed(true);
    try {
      const nextPage = feedPageRef.current + 1;
      feedPageRef.current = nextPage;
      const existingIds = feedVideos.map((v) => v.id);
      const more = await fetchFeedVideos(category, searchTerm, {
        subscribedChannels: storage.subscriptions.map((s) => s.name),
        refreshNonce: feedRefreshNonceRef.current,
        excludeIds: existingIds,
        appendPage: nextPage,
      });
      if (feedRequest.current === request && searchTerm && more.length === 0) setSearchExhausted(true);
      if (feedRequest.current === request && more.length > 0) {
        setFeedVideos((prev) => {
          const seen = new Set(prev.map((v) => v.id));
          const unique = more.filter((v) => !seen.has(v.id));
          return unique.length > 0 ? [...prev, ...unique] : prev;
        });
      }
    } catch {

    } finally {
      loadingMoreFeedRef.current = false;
      setLoadingMoreFeed(false);
    }
  }, [category, feedVideos, loadingFeed, searchTerm, searchExhausted, storage.subscriptions]);

  useEffect(() => {
    void loadFeed(category, searchQuery, false);
  }, [category, searchQuery, loadFeed]);

  const pauseAllMusic = useCallback(() => {
    if (audioRef.current && !audioRef.current.paused) {
      audioRef.current.pause();
    }
    try {
      musicYtPlayerRef.current?.pauseVideo?.();
    } catch {

    }
    setMusicPlaying(false);
  }, []);

  const openVideo = useCallback(
    async (video: VideoItem, expand = true, restore?: { time: number; play: boolean }) => {
      ++catalogPlaybackRequest.current;
      catalogBusy.current = false;
      const request = ++watchRequest.current;
      ++musicRequest.current;
      pauseAllMusic();
      setShowSettings(false);
      const sameVideo = activeWatchVideo?.id === video.id;
      setMusicTrack(null);
      setMusicAudioUrl(undefined);
      watchRestore.current = restore;
      setActiveWatchVideo(video);
      setWatchOpen(expand);
      setLoadingWatch(true);
      if (!sameVideo) {
        setWatchDetails(null);
      }
      storage.recordWatch(video);
      recordWatchInteraction(video, 3.8);
      needsPersonalizedRefreshRef.current = true;
      if (expand) window.scrollTo({ top: 0, behavior: 'smooth' });

      try {
        const details = await fetchVideoDetails(video.id, video);
        if (watchRequest.current !== request) return;
        setWatchDetails(details);
        if (video.channel === 'YouTube' && details.video.channel !== 'YouTube') {
          setArtistAnchor((anchor) => anchor?.id === video.id ? details.video : anchor);
        }
        if (details?.video?.title && details.video.title !== 'YouTube Video') {
          recordWatchInteraction(details.video, 1.5);
        }
      } catch {

      } finally {
        if (watchRequest.current === request) setLoadingWatch(false);
      }
    },
    [activeWatchVideo?.id, pauseAllMusic, storage]
  );

  const startMusicYtFallback = useCallback(
    async (videoId: string, restore?: { time: number; play: boolean }) => {
      setMusicEngine('yt');
      musicEngineRef.current = 'yt';
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.removeAttribute('src');
      }

      if (musicYtPlayerRef.current) {
        try {
          musicYtPlayerRef.current.loadVideoById(videoId);
          musicYtPlayerRef.current.playVideo();
          setMusicPlaying(true);
          return;
        } catch {

          try {
            musicYtPlayerRef.current.destroy();
          } catch {

          }
          musicYtPlayerRef.current = null;
        }
      }

      const YT = await loadYouTubeIframeApi();
      const host = musicYtHostRef.current;
      if (!host) return;
      host.innerHTML = '';
      const target = document.createElement('div');
      host.appendChild(target);

      musicYtPlayerRef.current = new YT.Player(target, {
        videoId,
        width: '1',
        height: '1',
        playerVars: {
          autoplay: restore?.play === false ? 0 : 1,
          controls: 0,
          disablekb: 1,
          fs: 0,
          modestbranding: 1,
          rel: 0,
          playsinline: 1,
          origin: window.location.origin,
        },
        events: {
          onReady: (ev) => {
            try {
              const d = ev.target.getDuration?.() || 0;
              if (d > 0) setMusicDuration(d);
              if (restore?.time) ev.target.seekTo(restore.time, true);
              if (restore?.play !== false) ev.target.playVideo();
              else ev.target.pauseVideo();
            } catch {

            }
          },
          onStateChange: (ev) => {
            if (ev.data === 1) {
              setMusicPlaying(true);
            } else if (ev.data === 2) {
              setMusicPlaying(false);
            } else if (ev.data === 0) {
              if (storage.settings.autoplayEnabled) {
                handleNextMusicRef.current();
              } else {
                setMusicPlaying(false);
              }
            }
          },
        },
      });
    },
    [storage.settings.autoplayEnabled]
  );

  const playMusicTrack = useCallback(
    async (track: VideoItem, expand = true, restore?: { time: number; play: boolean }) => {
      ++catalogPlaybackRequest.current;
      catalogBusy.current = false;
      const request = ++musicRequest.current;
      ++watchRequest.current;
      pauseAllMusic();
      setMusicAudioUrl(undefined);
      setAudioOptions([]);
      audioHandoff.current = restore ?? { time: 0, play: true };
      setWatchOpen(false);
      setActiveWatchVideo(null);
      setShowSettings(false);
      if (expand) setMusicCollapsed(false);
      setMusicTrack(track);
      setMusicTime(restore?.time ?? 0);
      setMusicDuration(track.durationSec || 0);
      storage.recordWatch({ ...track, isMusic: true });
      recordWatchInteraction(track);

      try {
        const metadata = fetchVideoDetails(track.id, track, true).then((details) => {
          if (musicRequest.current === request) {
            setAudioOptions(details.audioRenditions ?? details.audioFormats.map((format) => ({
              label: format.qualityLabel,
              url: `/api/stream?videoId=${encodeURIComponent(track.id)}&itag=${format.itag}`,
            })));
            if (details.video.durationSec) setMusicDuration(details.video.durationSec);
          }
          const url = details.audioStreamUrl || details.playableStreamUrl;
          if (!url || url.includes('googlevideo.com')) throw new Error('No direct audio in metadata');
          return url;
        });
        const direct = resolveAdFreeDirectStream(track.id, { isAudio: true }).then((result) => {
          if (!result?.downloadUrl) throw new Error('No audio rendition');
          return result.downloadUrl;
        });
        const stream = await Promise.any([metadata, direct]).catch(() => undefined);

        if (musicRequest.current !== request) return;
        if (stream) {
          try {
            musicYtPlayerRef.current?.pauseVideo?.();
          } catch {

          }
          setMusicEngine('audio');
          musicEngineRef.current = 'audio';
          setMusicAudioUrl(stream);
        } else {
          setMusicAudioUrl(undefined);
          await startMusicYtFallback(track.id, restore);
        }
      } catch {
        if (musicRequest.current !== request) return;
        setMusicAudioUrl(undefined);
        await startMusicYtFallback(track.id, restore);
      }
    },
    [pauseAllMusic, startMusicYtFallback, storage]
  );

  const toggleMusicPlay = useCallback(() => {
    if (musicEngineRef.current === 'yt') {
      const yt = musicYtPlayerRef.current;
      if (!yt) {
        if (musicTrack) void startMusicYtFallback(musicTrack.id);
        return;
      }
      try {
        const state = yt.getPlayerState?.();
        if (state === 1) {
          yt.pauseVideo();
          setMusicPlaying(false);
        } else {
          yt.playVideo();
          setMusicPlaying(true);
        }
      } catch {

      }
      return;
    }

    const el = audioRef.current;
    if (!el || !musicAudioUrl) {
      if (musicTrack) void playMusicTrack(musicTrack, false);
      return;
    }
    if (el.paused) {
      el.play().then(() => setMusicPlaying(true)).catch(() => {});
    } else {
      el.pause();
      setMusicPlaying(false);
    }
  }, [musicAudioUrl, musicTrack, playMusicTrack, startMusicYtFallback]);

  const seekMusic = useCallback((sec: number) => {
    setMusicTime(sec);
    if (musicEngineRef.current === 'yt') {
      try {
        musicYtPlayerRef.current?.seekTo(sec, true);
      } catch {

      }
    } else if (audioRef.current) {
      audioRef.current.currentTime = sec;
    }
  }, []);

  const showMusicPlayer = Boolean(musicTrack && !musicCollapsed && !showSettings && !watchOpen);
  const showMusicMini = Boolean(musicTrack && !showMusicPlayer);
  const miniProgress = musicDuration > 0 ? musicTime / musicDuration : 0;

  const playPersonal = () => {
    const queue = selectLikedQueue(storage.likedVideos, loadRecommendationProfile(), storage.dislikedIds);
    const first = queue.shift();
    if (!first) {
      showToast('Marca algún video o canción con Me gusta para reproducirlo aquí.');
      return;
    }
    smartQueue.current = queue;
    setArtistAnchor(null);
    setAlbumSession(null);
    if (first.isMusic) void playMusicTrack(first);
    else void openVideo(first);
  };

  const takeNextFavorite = () => {
    // Check the current likes too: users can remove a favorite from the library while listening.
    const queue = smartQueue.current;
    while (queue?.length) {
      const next = queue.shift()!;
      if (storage.likedVideos.some((item) => item.id === next.id) && !storage.dislikedIds.includes(next.id)) {
        return next;
      }
    }
  };

  const artistMedia = (artistCatalog.result?.media ?? []).filter((item) =>
    item.id !== artistAnchor?.id && !storage.dislikedIds.includes(item.id));

  function playArtistItem(item: VideoItem, expand: boolean) {
    setAlbumSession(null);
    if (item.isMusic) {
      setMusicCollapsed(!expand);
      void playMusicTrack(item, expand);
    } else void openVideo(item, expand);
  }

  async function startCatalogTrack(session: AlbumSession | null, track: AlbumTrack, expand: boolean, allowSkip = false) {
    const request = ++catalogPlaybackRequest.current;
    catalogBusy.current = true;
    if (!allowSkip) showToast('Buscando la grabación…');
    try {
      const tracks = session && allowSkip ? session.tracks.slice(session.index, session.index + 4) : [track];
      for (const [offset, entry] of tracks.entries()) {
        const playable = await resolveCatalogSong(entry, session?.album.title).catch(() => undefined);
        if (catalogPlaybackRequest.current !== request) return;
        if (!playable || storage.dislikedIds.includes(playable.id)) continue;
        smartQueue.current = null;
        if (!allowSkip) setArtistAnchor({ ...playable, channel: entry.artist, channelId: undefined });
        setAlbumSession(session ? { ...session, index: session.index + offset } : null);
        setMusicCollapsed(!expand);
        void playMusicTrack(playable, expand);
        return;
      }
      showToast('No encontramos una versión reproducible de esta pista.');
    } finally {
      if (catalogPlaybackRequest.current === request) catalogBusy.current = false;
    }
  }

  const handlePlayAlbumTrack = (album: Album, tracks: AlbumTrack[], index: number) => {
    if (tracks[index]) void startCatalogTrack({ album, tracks, index }, tracks[index], true);
  };

  const nextArtistItem = (currentId: string) => nextInArtistList(
    (artistCatalog.result?.media ?? []).filter((item) => item.id !== artistAnchor?.id),
    currentId, storage.dislikedIds,
  );
  const handleNextMusic = () => {
    if (catalogBusy.current) return;
    if (smartQueue.current) {
      const next = takeNextFavorite();
      if (next?.isMusic) void playMusicTrack(next, false);
      else if (next) void openVideo(next, showMusicPlayer);
      return;
    }
    if (albumSession) {
      const index = albumSession.index + 1;
      const track = albumSession.tracks[index];
      if (track) void startCatalogTrack({ ...albumSession, index }, track, showMusicPlayer, true);
      return;
    }
    if (!musicTrack) return;
    const next = nextArtistItem(musicTrack.id);
    if (next) playArtistItem(next, showMusicPlayer);
  };
  useEffect(() => {
    handleNextMusicRef.current = () => {
      setMusicPlaying(false);
      handleNextMusic();
    };
  });

  const formatRequest = useRef(0);
  const fetchFormatsForDownload = useCallback(
    async (video: VideoItem, forceReload = false) => {
      const request = ++formatRequest.current;
      const formatsFor = (formats: StreamFormat[]) => video.isMusic
        ? formats.filter((format) => !format.hasVideo)
        : formats;
      if (
        !forceReload &&
        watchDetails &&
        watchDetails.video.id === video.id &&
        watchDetails.downloadFormats.length > 0
      ) {
        setDownloadFormats(formatsFor(watchDetails.downloadFormats));
        setLoadingFormats(false);
        return;
      }
      setLoadingFormats(true);
      setDownloadFormats([]);
      try {
        const details = await fetchVideoDetails(video.id, video);
        if (request === formatRequest.current) setDownloadFormats(formatsFor(details.downloadFormats));
      } catch {
        if (request === formatRequest.current) setDownloadFormats([]);
      } finally {
        if (request === formatRequest.current) setLoadingFormats(false);
      }
    },
    [watchDetails]
  );

  const openDownloadModal = useCallback(
    async (video: VideoItem) => {
      setDownloadModalVideo(video);
      await fetchFormatsForDownload(video, false);
    },
    [fetchFormatsForDownload]
  );

  const playSelection = (item: VideoItem) => {
    smartQueue.current = null;
    setArtistAnchor(item);
    playArtistItem(item, true);
  };

  const handleSearchSubmit = useCallback(
    (q: string) => {
      const directId = /[./0-9_-]/.test(q) ? extractYouTubeId(q) : null;
      if (directId) {
        smartQueue.current = null;
        storage.addSearchQuery(q);
        const video = {
          id: directId,
          title: 'Loading YouTube video...',
          channel: 'YouTube',
          thumbnail: `https://i.ytimg.com/vi/${directId}/hqdefault.jpg`,
          durationSec: 0,
          durationText: '0:00',
          views: 0,
          viewsText: '',
          uploaded: '',
        };
        setArtistAnchor(video);
        setAlbumSession(null);
        void openVideo(video);
        return;
      }
      if (q) {
        storage.addSearchQuery(q);
        recordSearchInteraction(q);
        needsPersonalizedRefreshRef.current = true;
      }
      setSearchQuery(q);
      setMusicCollapsed(true);
      setWatchOpen(false);
      setShowSettings(false);
      setActiveTab('home');
    },
    [openVideo, storage]
  );

  const handleSelectTab = (tab: NavTab) => {
    setShowSettings(false);
    setWatchOpen(false);
    setMusicCollapsed(true);
    setActiveTab(tab);
    if (tab === 'home' && !searchQuery && needsPersonalizedRefreshRef.current) {
      needsPersonalizedRefreshRef.current = false;
      void loadFeed(category, '', true);
    }
  };

  const likedIds = useMemo(() => new Set(storage.likedVideos.map((v) => v.id)), [storage.likedVideos]);
  const dislikedIds = useMemo(() => new Set(storage.dislikedIds), [storage.dislikedIds]);
  const subscribedNames = useMemo(
    () => new Set(storage.subscriptions.map((s) => s.name.toLowerCase())),
    [storage.subscriptions]
  );
  const watchLaterIds = useMemo(() => {
    const wl = storage.playlists.find((p) => p.id === 'watch-later');
    return new Set(wl?.videoIds || []);
  }, [storage.playlists]);

  useEffect(() => {
    const element = audioRef.current;
    return () => releaseMediaSession(element);
  }, [musicAudioUrl]);

  const restoredUpdate = useRef(false);
  useEffect(() => {
    if (restoredUpdate.current) return;
    restoredUpdate.current = true;
    const saved = takeWebCheckpoint(WEB_BUILD_ID);
    if (!saved) return;
    setActiveTab(saved.tab);
    setSearchQuery(saved.query);
    const media = saved.media;
    if (!media) return;
    smartQueue.current = saved.queue ?? null;
    if (!saved.queue) setArtistAnchor(saved.artistAnchor ?? media.item);
    setAlbumSession(saved.albumSession ?? null);
    const handoff = { time: media.time, play: media.playing };
    if (media.music) {
      setMusicCollapsed(!media.expanded);
      void playMusicTrack(media.item, false, handoff);
    } else {
      void openVideo(media.item, media.expanded, handoff);
    }
  }, [openVideo, playMusicTrack]);

  const webUpdate = useWebRelease((version): WebCheckpoint => {
    const item = activeWatchVideo ?? musicTrack;
    const checkpoint: WebCheckpoint = { version, tab: activeTab, query: searchQuery };
    if (!item) return checkpoint;
    if (smartQueue.current) checkpoint.queue = smartQueue.current;
    if (artistAnchor) checkpoint.artistAnchor = artistAnchor;
    if (albumSession) checkpoint.albumSession = albumSession;
    const video = activeWatchVideo ? document.querySelector<HTMLVideoElement>('[data-sonicdash-watch]') : null;
    const audio = !activeWatchVideo && musicEngineRef.current === 'audio' ? audioRef.current : null;
    const time = video?.currentTime ?? audio?.currentTime ?? musicTime;
    checkpoint.media = {
      item, time: Number.isFinite(time) ? Math.max(0, time) : 0,
      playing: video ? !video.paused : audio ? !audio.paused : !activeWatchVideo && musicPlaying,
      music: !activeWatchVideo,
      expanded: activeWatchVideo ? watchOpen : showMusicPlayer,
    };
    return checkpoint;
  }, () => {
    const mediaPlaying = Array.from(document.querySelectorAll<HTMLMediaElement>('audio,video'))
      .some((element) => !element.paused && !element.ended);
    return !mediaPlaying && !musicPlaying && !(activeWatchVideo && loadingWatch) &&
      !downloadModalVideo &&
      !document.activeElement?.matches('input,textarea,select,[contenteditable=true]');
  });

  const currentItem = activeWatchVideo ?? musicTrack;
  const hasMusicNext = smartQueue.current
    ? Boolean(smartQueue.current.length)
    : albumSession ? albumSession.index + 1 < albumSession.tracks.length : Boolean(musicTrack && nextArtistItem(musicTrack.id));
  const references = smartQueue.current === null && artistAnchor && (
    <ArtistReferences
      name={artistCatalog.result?.name || albumSession?.album.artist || artistAnchor.channel}
      media={artistMedia}
      albums={artistCatalog.result?.albums ?? []}
      albumRun={albumSession}
      loading={artistCatalog.loading || Boolean(artistCatalog.result?.loading)}
      failed={Boolean(artistCatalog.result?.failed)}
      hasMore={Boolean(artistCatalog.result?.cursor)}
      onLoadMore={() => void artistCatalog.loadMore()}
      onOpen={(item) => playArtistItem(item, true)}
      onPlayAlbumTrack={handlePlayAlbumTrack}
      playingId={currentItem?.id}
    />
  );

  return (
    <div className="min-h-screen bg-[var(--ytx-bg)] text-[var(--ytx-text)]">
      <LiquidGlassDefs />

      <audio
        key={musicAudioUrl}
        ref={audioRef}
        src={musicAudioUrl}
        onLoadedMetadata={(event) => {
          const el = event.currentTarget;
          const { time, play } = audioHandoff.current;
          if (time > 0) el.currentTime = time;
          if (play) void el.play().catch(() => setMusicPlaying(false));
        }}
        onTimeUpdate={(e) => {
          if (musicEngineRef.current !== 'audio') return;
          setMusicTime(e.currentTarget.currentTime);
          if (e.currentTarget.duration && Number.isFinite(e.currentTarget.duration)) {
            setMusicDuration(e.currentTarget.duration);
          }
        }}
        onEnded={() => {
          if (musicEngineRef.current !== 'audio') return;
          if (storage.settings.autoplayEnabled) handleNextMusicRef.current();
          else setMusicPlaying(false);
        }}
        onPlay={(event) => {
          if (musicEngineRef.current === 'audio') {
            setMusicPlaying(true);
            audioHandoff.current.play = true;
            if (musicTrack) claimMediaSession(event.currentTarget, musicTrack);
          }
        }}
        onPause={(event) => {
          pauseMediaSession(event.currentTarget);
          if (musicEngineRef.current === 'audio') {
            audioHandoff.current.play = false;
            setMusicPlaying(false);
          }
        }}
      />
      <div
        ref={musicYtHostRef}
        aria-hidden="true"
        className="pointer-events-none fixed -top-[9999px] -left-[9999px] h-px w-px opacity-0"
      />

      <TopBar
        updateState={webUpdate.state}
        onApplyUpdate={webUpdate.apply}
        searchQuery={searchQuery}
        searchHistory={storage.searchHistory}
        onSearchSubmit={handleSearchSubmit}
        onRemoveHistory={storage.removeSearchQuery}
        onLogoClick={() => {
          setSearchQuery('');
          setCategory('all');
          setMusicCollapsed(true);
          setWatchOpen(false);
          setShowSettings(false);
          setActiveTab('home');
        }}
      />

      <div hidden={showSettings || watchOpen || showMusicPlayer || activeTab !== 'home'}
        className="mx-auto max-w-[1440px] px-5 pt-4 lg:px-8">
        <button type="button" onClick={playPersonal}
          className="rounded-xl bg-[var(--ytx-surface-2)] px-4 py-2 font-bold">
          REPRODUCIR
        </button>
      </div>
      <div hidden={!showMusicPlayer}
        className="mx-auto max-w-[1440px] px-5 lg:px-8">
        <label className="flex flex-wrap items-center gap-2">
          Calidad de audio
          <select value={audioOptions.some((option) => option.url === musicAudioUrl) ? musicAudioUrl : ''}
            disabled={audioOptions.length === 0 || musicEngine !== 'audio'}
            onChange={(event) => {
              const url = event.target.value;
              if (!url || url === musicAudioUrl) return;
              audioHandoff.current = { time: audioRef.current?.currentTime || 0, play: !audioRef.current?.paused };
              setMusicAudioUrl(url);
            }}>
            <option value="" disabled>Automática</option>
            {audioOptions.map((option) => <option value={option.url} key={option.url}>{option.label}</option>)}
          </select>
        </label>
        <PlaybackSound media={audioRef} url={musicAudioUrl} alternatives={audioOptions}
          externalVolume={musicEngine === 'yt' ? setIframeVolume : undefined} />
      </div>
      {activeWatchVideo && (
          <WatchView
            key={activeWatchVideo.id}
            restore={watchRestore.current}
            video={activeWatchVideo}
            details={watchDetails}
            isLoading={loadingWatch}
            settings={storage.settings}
            isLiked={likedIds.has(activeWatchVideo.id)}
            isDisliked={dislikedIds.has(activeWatchVideo.id)}
            isSubscribed={subscribedNames.has(
              (watchDetails?.video.channel || activeWatchVideo.channel).toLowerCase()
            )}
            isWatchLater={watchLaterIds.has(activeWatchVideo.id)}
            compact={!watchOpen}
            suspended={false}
            references={references}
            onMinimize={() => setWatchOpen(false)}
            onExpand={() => { setShowSettings(false); setWatchOpen(true); }}
            onClose={() => {
              ++watchRequest.current;
              ++catalogPlaybackRequest.current;
              catalogBusy.current = false;
              smartQueue.current = null;
              setArtistAnchor(null);
              setActiveWatchVideo(null);
              setWatchOpen(false);
            }}
            onOpenDownload={() =>
              void openDownloadModal({
                ...activeWatchVideo,
                ...(watchDetails?.video || {}),
                title:
                  watchDetails?.video.title && watchDetails.video.title !== 'YouTube Video'
                    ? watchDetails.video.title
                    : activeWatchVideo.title,
                channel:
                  watchDetails?.video.channel &&
                  watchDetails.video.channel !== 'YouTube Creator' &&
                  watchDetails.video.channel !== 'YouTube'
                    ? watchDetails.video.channel
                    : activeWatchVideo.channel,
              })
            }
            onOpenInMusic={(v) => playSelection({ ...v, isMusic: true })}
            onToggleLike={() => {
              const target = watchDetails?.video || activeWatchVideo;
              const willLike = !likedIds.has(target.id);
              storage.toggleLike(target);
              recordLikeInteraction(target, willLike);
              needsPersonalizedRefreshRef.current = true;
            }}
            onToggleDislike={() => {
              const target = watchDetails?.video || activeWatchVideo;
              storage.toggleDislike(activeWatchVideo.id);
              if (!dislikedIds.has(activeWatchVideo.id)) {
                recordDislikeInteraction(target);
                needsPersonalizedRefreshRef.current = true;
              }
            }}
            onToggleSubscribe={() => {
              const chName = watchDetails?.video.channel || activeWatchVideo.channel;
              const willSub = !subscribedNames.has(chName.toLowerCase());
              storage.toggleSubscribe({
                id: watchDetails?.video.channelId || activeWatchVideo.channelId,
                name: chName,
                avatar: watchDetails?.video.avatar || activeWatchVideo.avatar,
                subscribersText: watchDetails?.subscriberCountText,
              });
              recordSubscribeInteraction(chName, willSub);
              needsPersonalizedRefreshRef.current = true;
            }}
            onToggleWatchLater={() => storage.toggleWatchLater(watchDetails?.video || activeWatchVideo)}
            onAutoNext={() => {
              if (catalogBusy.current) return true;
              if (smartQueue.current) {
                const next = takeNextFavorite();
                if (next?.isMusic) {
                  setMusicCollapsed(!watchOpen);
                  void playMusicTrack(next, watchOpen);
                } else if (next) void openVideo(next, watchOpen);
                return Boolean(next);
              }
              const next = nextArtistItem(activeWatchVideo.id);
              if (next) playArtistItem(next, watchOpen);
              return Boolean(next);
            }}
          />
      )}

      <main hidden={watchOpen && !showSettings}>
        {showSettings ? (
          <SettingsView
            settings={storage.settings}
            totalVisits={totalVisits}
            historyCount={storage.history.length}
            likedCount={storage.likedVideos.length}
            onUpdateSettings={storage.updateSettings}
            onClearHistory={() => {
              storage.clearHistory();
              showToast('Watch history cleared');
            }}
            onClearSearchHistory={() => {
              storage.clearSearchHistory();
              showToast('Search history cleared');
            }}
            onBack={() => setShowSettings(false)}
          />
        ) : showMusicPlayer && musicTrack ? (
          <MusicView
            currentTrack={musicTrack}
            references={references}
            onMinimize={() => setMusicCollapsed(true)}
            isPlaying={musicPlaying}
            currentTime={musicTime}
            duration={musicDuration}
            likedIds={likedIds}
            onTogglePlay={toggleMusicPlay}
            onSeek={seekMusic}
            onNext={hasMusicNext ? handleNextMusic : undefined}
            onToggleLike={(t) => {
              const item = { ...t, isMusic: true };
              storage.toggleLike(item);
              recordLikeInteraction(item, !likedIds.has(item.id));
            }}
            onDownloadTrack={(t) => void openDownloadModal({ ...t, isMusic: true })}
          />
        ) : activeTab === 'home' ? (
          <HomeView
            videos={feedVideos}
            category={category}
            searchQuery={searchQuery}
            correctedQuery={searchTerm}
            musicMatches={searchTerm && <MusicSearchResults key={searchTerm} query={searchTerm}
              onSong={(track) => void startCatalogTrack(null, track, true)}
              onPlayAlbumTrack={handlePlayAlbumTrack}
            />}
            isLoading={loadingFeed}
            isLoadingMore={loadingMoreFeed}
            hasMore={!searchTerm || !searchExhausted}
            error={feedError}
            watchLaterIds={watchLaterIds}
            subscriptions={storage.subscriptions}
            onCategoryChange={(cat) => {
              setSearchQuery('');
              setCategory(cat);
            }}
            onSelectVideo={playSelection}
            onPlayAsMusic={(v) => playSelection({ ...v, isMusic: true })}
            onQuickDownload={(v) => void openDownloadModal(v)}
            onToggleWatchLater={(v) => {
              storage.toggleWatchLater(v);
              showToast(watchLaterIds.has(v.id) ? 'Removed from Watch Later' : 'Saved to Watch Later');
            }}
            onRefresh={() => void loadFeed(category, searchQuery, true)}
            onLoadMore={() => void handleLoadMoreFeed()}
            onClearSearch={() => setSearchQuery('')}
          />
        ) : (
          <LibraryView
            onOpenSettings={() => setShowSettings(true)}
            history={storage.history}
            likedVideos={storage.likedVideos}
            subscriptions={storage.subscriptions}
            playlists={storage.playlists}
            onSelectVideo={playSelection}
            onClearHistory={() => {
              storage.clearHistory();
              showToast('Watch history cleared');
            }}
            onUnsubscribe={(sub) => storage.toggleSubscribe(sub)}
            onCreatePlaylist={(name) => {
              storage.createPlaylist(name);
              showToast(`Created playlist "${name}"`);
            }}
          />
        )}
      </main>

      <div className="pointer-events-none fixed inset-x-0 bottom-3.5 z-40 flex flex-col items-center sm:bottom-4">
        <AnimatePresence>
          {showMusicMini && musicTrack && (
            <MiniPlayerBar
              video={musicTrack}
              isPlaying={musicPlaying}
              currentTime={musicTime}
              progress={miniProgress}
              styleMode={storage.settings.miniPlayerStyle}
              isMusicMode
              onTogglePlay={toggleMusicPlay}
              onNext={hasMusicNext ? handleNextMusic : undefined}
              onExpand={() => {
                setShowSettings(false);
                setWatchOpen(false);
                setMusicCollapsed(false);
              }}
              onClose={() => {
                ++musicRequest.current;
                ++catalogPlaybackRequest.current;
                catalogBusy.current = false;
                smartQueue.current = null;
                setArtistAnchor(null);
                setAlbumSession(null);
                pauseAllMusic();
                setMusicAudioUrl(undefined);
                setMusicTrack(null);
                setMusicCollapsed(false);
              }}
            />
          )}
        </AnimatePresence>

        <GlassNavBar
          activeTab={activeTab}
          onSelectTab={handleSelectTab}
        />
      </div>

      <AnimatePresence>
        {downloadModalVideo && (
          <DownloadQualityModal
            video={downloadModalVideo}
            formats={downloadFormats}
            isLoadingFormats={loadingFormats}
            onClose={() => setDownloadModalVideo(null)}
            onRetry={() => void fetchFormatsForDownload(downloadModalVideo, true)}
            onPrepareDownload={(format, signal) => prepareDeviceDownload(downloadModalVideo, format, signal)}
          />
        )}
      </AnimatePresence>

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="kyant-glass-dock fixed top-20 right-4 z-50 rounded-full px-4 py-2 text-xs font-semibold text-[var(--ytx-text)] sm:right-6"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
