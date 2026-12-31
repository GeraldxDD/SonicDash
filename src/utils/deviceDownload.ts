import type { DownloadJob, StreamFormat, VideoItem } from '../types';
import { resolveClientDownloadUrl } from './clientDownloader';
import { buildCleanDownloadFilename } from './formatters';
import { isStaticHostingMode } from './ytxApi';

export type DeviceDownload = { href: string; filename: string; release?: () => void };

function waitForPoll(signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted();
    const timer = window.setTimeout(() => {
      signal.removeEventListener('abort', abort);
      resolve();
    }, 1500);
    const abort = () => {
      window.clearTimeout(timer);
      reject(signal.reason);
    };
    signal.addEventListener('abort', abort, { once: true });
  });
}

async function prepareServerDownload(video: VideoItem, format: StreamFormat, signal: AbortSignal) {
  const response = await fetch('/api/downloads', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      videoId: video.id, title: video.title, channel: video.channel,
      thumbnail: video.thumbnail, durationText: video.durationText,
      itag: format.itag, audioItag: format.audioItag, qualityLabel: format.qualityLabel,
      container: format.container, estimatedBytes: format.estimatedBytes,
      mediaType: format.hasVideo ? 'video' : 'music',
    }),
    signal,
  });
  if (!response.ok) throw new Error('Cannot start download');
  const { job }: { job?: DownloadJob } = await response.json();
  if (!job?.id) throw new Error('Missing download job');

  for (let current: DownloadJob = job; ;) {
    if (current.status === 'error') throw new Error('Download preparation failed');
    if (current.status === 'completed') {
      return { href: `/api/downloads/${encodeURIComponent(job.id)}/file`, filename: current.fileName };
    }
    await waitForPoll(signal);
    const status = await fetch('/api/downloads', { cache: 'no-store', signal });
    if (!status.ok) throw new Error('Cannot check download status');
    const { jobs }: { jobs?: DownloadJob[] } = await status.json();
    const updated = jobs?.find((item) => item.id === job.id);
    if (!updated) throw new Error('Download job expired');
    current = updated;
  }
}

export async function fetchDeviceFile(
  url: string, filename: string, signal: AbortSignal,
): Promise<DeviceDownload> {
  const response = await fetch(url, { mode: 'cors', signal });
  const contentType = response.headers.get('content-type') ?? '';
  if (!response.ok || /^(text\/|application\/(?:json|xml))/i.test(contentType)) {
    throw new Error('The provider did not return a media file');
  }
  const file = await response.blob();
  if (!file.size) throw new Error('Empty media file');
  const href = URL.createObjectURL(file);
  return { href, filename, release: () => URL.revokeObjectURL(href) };
}

export async function prepareDeviceDownload(
  video: VideoItem,
  format: StreamFormat,
  signal: AbortSignal,
): Promise<DeviceDownload> {
  const transfer = new AbortController();
  const cancel = () => transfer.abort();
  const timer = window.setTimeout(cancel, 5 * 60_000);
  signal.addEventListener('abort', cancel, { once: true });
  try {
    signal.throwIfAborted();
    if (!isStaticHostingMode() && !format.needsClientExtractor) {
      try {
        return await prepareServerDownload(video, format, transfer.signal);
      } catch {
        transfer.signal.throwIfAborted();
        // Some formats are provided directly rather than by the backend.
      }
    }
    const result = await resolveClientDownloadUrl(video.id, { isAudio: !format.hasVideo, height: format.height });
    transfer.signal.throwIfAborted();
    const title = video.title && !['YouTube Video', 'Loading YouTube video...'].includes(video.title)
      ? video.title : result.title || video.id;
    const filename = buildCleanDownloadFilename(title, result.container.toLowerCase());
    return await fetchDeviceFile(result.downloadUrl, filename, transfer.signal);
  } finally {
    window.clearTimeout(timer);
    signal.removeEventListener('abort', cancel);
  }
}
