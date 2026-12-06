// Bundle a TypeScript game against the studio-kit. Usage: node scripts/build-kit.mjs <entry.ts> <outdir>
import { build } from 'esbuild'; import { fileURLToPath } from 'node:url'; import path from 'node:path';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [entry, out] = process.argv.slice(2);
await build({ entryPoints: [path.resolve(entry)], bundle: true, format: 'iife', minify: true, outfile: path.join(path.resolve(out), 'game.js'), target: 'es2022', alias: { 'studio-kit': path.join(root, 'kit/src/index.ts') }, nodePaths: [path.join(root, 'node_modules')], legalComments: 'none', logLevel: 'error' });
