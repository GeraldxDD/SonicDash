import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import {randomUUID} from 'node:crypto';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  const revision = process.env.GITHUB_SHA;
  const apkKind = process.env.VITE_SONICDASH_APK_KIND;
  const buildId = revision && /^[a-f0-9]{40}$/.test(revision)
    ? revision + (apkKind === 'official' ? '-official' : '')
    : randomUUID();
  return {
    base: process.env.GITHUB_PAGES === 'true' ? './' : '/',
    define: { __SONICDASH_BUILD_ID__: JSON.stringify(buildId) },
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'sonicdash-version',
        apply: 'build',
        enforce: 'post',
        generateBundle(_, bundle) {
          const assets = Object.keys(bundle).filter((file) => /^assets\/[\w.-]+\.(?:m?js|css)$/.test(file));
          this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ buildId, assets }) });
        },
      },

      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {

      hmr: process.env.DISABLE_HMR !== 'true',

      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
