// Post-build step (tsup onSuccess): the hand-written types and the stylesheet
// ride along into dist. Each entry gets two declaration files, because a
// package with "type": "module" makes TypeScript read .d.ts as ESM: a CommonJS
// consumer (require, under node16/nodenext resolution) needs a .d.cts twin.
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';

const ENTRIES = {
  index: 'src/folder-gallery.d.ts',
  element: 'src/folder-gallery-element.d.ts',
  react: 'src/folder-gallery-react.d.ts',
  vue: 'src/folder-gallery-vue.d.ts',
};

for (const [name, src] of Object.entries(ENTRIES)) {
  const dts = readFileSync(src, 'utf8');
  writeFileSync(`dist/${name}.d.ts`, dts);
  // The CommonJS twin must point at the CommonJS twin of the core types.
  writeFileSync(`dist/${name}.d.cts`, dts.replaceAll("'./index.js'", "'./index.cjs'"));
}
copyFileSync('src/folder-gallery.css', 'dist/folder-gallery.css');
