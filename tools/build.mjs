import { build } from 'esbuild';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
await build({ entryPoints: ['src/app.js'], bundle: true, outfile: 'assets/app.js', format: 'esm', target: ['es2020'], minify: true, legalComments: 'eof' });
const paths = ['index.html','style.css','assets/app.js','local-report.html','manifest.json','icon192.png','icon512.png'];
const hash = createHash('sha256');
for (const p of paths) hash.update(await readFile(p));
const worker = await readFile('tools/worker.template.js', 'utf8');
await writeFile('sw.js',worker.replace('__VERSION__',hash.digest('hex').slice(0,16)).replace('__ASSETS__',JSON.stringify(paths)));
