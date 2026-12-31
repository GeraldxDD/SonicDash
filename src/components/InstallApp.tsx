import { useEffect, useRef, useState } from 'react';
import { Download } from 'lucide-react';

interface InstallPrompt extends Event {
  prompt(): Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const standalone = window.matchMedia('(display-mode: standalone)');
let promptEvent: InstallPrompt | undefined;
window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  promptEvent = event as InstallPrompt;
});
window.addEventListener('appinstalled', () => { promptEvent = undefined; });

function isInstalled() {
  return standalone.matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

export function InstallApp() {
  const [installed, setInstalled] = useState(isInstalled);
  const [prompting, setPrompting] = useState(false);
  const instructions = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const installedNow = () => setInstalled(true);
    const displayChanged = () => setInstalled(isInstalled());
    window.addEventListener('appinstalled', installedNow);
    standalone.addEventListener('change', displayChanged);
    return () => {
      window.removeEventListener('appinstalled', installedNow);
      standalone.removeEventListener('change', displayChanged);
    };
  }, []);

  async function install() {
    const event = promptEvent;
    if (!event) {
      instructions.current?.showModal();
      return;
    }
    promptEvent = undefined;
    setPrompting(true);
    try {
      const { outcome } = await event.prompt();
      if (outcome === 'accepted') setInstalled(true);
    } catch {
      instructions.current?.showModal();
    } finally {
      setPrompting(false);
    }
  }

  if (installed) return null;
  return (
    <>
      <button type="button" onClick={() => void install()} disabled={prompting}
        className="flex shrink-0 items-center gap-1 rounded-full border px-2 py-2 text-xs"
        aria-label="Instalar SonicDash" title="Instalar SonicDash">
        <Download size={16} aria-hidden="true" />
        <span>Instalar</span>
      </button>
      <dialog ref={instructions} aria-labelledby="install-title"
        className="m-auto w-[min(25rem,calc(100%-2rem))] rounded-2xl border border-[var(--ytx-border)] bg-[var(--ytx-surface)] p-5 text-[var(--ytx-text)] backdrop:bg-black/60">
        <h2 id="install-title" className="text-lg font-bold">Instalar SonicDash</h2>
        <p className="mt-3 text-sm"><strong>Android:</strong> abre el menú del navegador y elige <strong>Instalar app</strong> o <strong>Añadir a la pantalla de inicio</strong>.</p>
        <p className="mt-2 text-sm"><strong>iPhone:</strong> en Safari, toca <strong>Compartir → Añadir a pantalla de inicio</strong>.</p>
        <form method="dialog" className="mt-4 flex justify-end">
          <button className="rounded-full border px-4 py-1.5 text-sm" autoFocus>Cerrar</button>
        </form>
      </dialog>
    </>
  );
}
