import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);


if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  const worker = new URL(import.meta.env.BASE_URL + 'sw.js', location.href);
  void navigator.serviceWorker.register(worker, { updateViaCache: 'none' })
    .catch((error: unknown) => console.warn('SonicDash: no se pudo preparar la instalación web.', error));
}
