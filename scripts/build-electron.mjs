import * as esbuild from 'esbuild';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const external = [
  'electron',
  'electron-updater',
  '@remotion/bundler',
  '@remotion/renderer',
  'remotion',
  'playwright-core',
  'msedge-tts',
  'node-cron',
  'rss-parser',
  'zod',
  'esbuild',
];

async function build() {
  await esbuild.build({
    entryPoints: [path.join(rootDir, 'src/main/index.ts')],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node18',
    outfile: path.join(rootDir, 'dist-electron/main/index.js'),
    external,
    sourcemap: true,
  });

  await esbuild.build({
    entryPoints: [path.join(rootDir, 'src/preload/index.ts')],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node18',
    outfile: path.join(rootDir, 'dist-electron/preload/index.js'),
    external: ['electron'],
    sourcemap: true,
  });

  console.log('[build-electron] Main & Preload built successfully.');
}

build().catch((err) => {
  console.error(err);
  process.exit(1);
});
