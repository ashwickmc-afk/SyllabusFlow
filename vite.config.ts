import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

const rootDir = dirname(fileURLToPath(import.meta.url));

/**
 * Injects the hashed build assets into the hand-written service worker and
 * stamps a fresh cache version. `public/sw.js` is copied to `dist` by Vite
 * before `closeBundle` runs, so the markers can be replaced in place.
 */
function serviceWorkerPrecache(): Plugin {
  let outDir = resolve(rootDir, 'dist');

  return {
    name: 'syllabusflow-sw-precache',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      const swPath = join(outDir, 'sw.js');
      const pkg = JSON.parse(readFileSync(join(rootDir, 'package.json'), 'utf8')) as {
        version: string;
      };

      const assetDir = join(outDir, 'assets');
      const hashedAssets = readdirSync(assetDir)
        .filter((file) => /\.(?:js|css)$/.test(file))
        .sort()
        .map((file) => `./assets/${file}`);

      const precache = [
        './',
        './index.html',
        './manifest.webmanifest',
        './favicon.svg',
        './icons/icon-192.svg',
        './icons/icon-512.svg',
        './icons/icon-maskable-192.svg',
        './icons/icon-maskable-512.svg',
        ...hashedAssets
      ];

      let sw = readFileSync(swPath, 'utf8');
      sw = sw.replaceAll('__SW_CACHE_VERSION__', `${pkg.version}-${Date.now()}`);
      sw = sw.replace('__SW_PRECACHE__', JSON.stringify(precache));
      writeFileSync(swPath, sw);
    }
  };
}

export default defineConfig({
  base: '/SyllabusFlow/',
  plugins: [serviceWorkerPrecache()],
  build: {
    target: 'es2022',
    cssCodeSplit: false
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
    strictPort: true
  }
});
