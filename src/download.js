import { Capacitor, registerPlugin } from '@capacitor/core';

const SharedDownloads = registerPlugin('SharedDownloads');
export const isAndroid = Capacitor.getPlatform() === 'android';
export const apkUrl = 'https://github.com/GeraldxDD/SonicDash/releases/latest/download/MusicDash.apk';
const MAX_BYTES = 250 * 1024 * 1024;

export async function downloadMedia(item) {
  const { url, extension } = item.download;
  const title = item.title.trim().replace(/[\\/:*?"<>|\p{C}]/gu, '_').slice(0, 110) || 'MusicDash';
  const name = title + '.' + extension;
  if (isAndroid) {
    const result = await SharedDownloads.save({ url, name });
    return result.saved ? 'Archivo guardado fuera de la app.' : '';
  }
  const response = await fetch(url, { credentials: 'omit', signal: AbortSignal.timeout(120_000) });
  const type = response.headers.get('content-type') || '';
  if (!response.ok || !response.body || !/^(?:audio\/|video\/|application\/octet-stream)/i.test(type) ||
      Number(response.headers.get('content-length')) > MAX_BYTES) {
    await response.body?.cancel();
    throw new Error('El archivo no está disponible o supera el límite de 250 MB.');
  }
  const chunks = [];
  let size = 0;
  const reader = response.body.getReader();
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BYTES) {
        await reader.cancel();
        throw new Error('El archivo supera el límite de 250 MB.');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const objectUrl = URL.createObjectURL(new Blob(chunks, { type }));
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 30_000);
  return 'Revisa las descargas del navegador.';
}
