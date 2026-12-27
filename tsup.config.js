import { defineConfig } from 'tsup';

export default defineConfig({
  entry: {
    index: 'src/folder-gallery.js',          // core
    element: 'src/folder-gallery-element.js', // <folder-gallery> web component
    react: 'src/folder-gallery-react.js',     // React wrapper (react = peer dep)
    vue: 'src/folder-gallery-vue.js',         // Vue 3 wrapper (vue = peer dep)
  },
  external: ['react', 'vue'],
  format: ['esm', 'cjs'], // -> dist/*.js (ESM) + dist/*.cjs (CJS)
  outDir: 'dist',
  clean: true,
  sourcemap: true,
  minify: false, // let the consumer's bundler minify
  // Hand-written types + the stylesheet ride along into dist.
  onSuccess: 'node scripts/copy-assets.mjs',
});
