import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig } from 'electron-vite'

// Pyodide (Python for the Servo Pi's programs) loads these files at run time, so the built app carries them next to its
// page (out/renderer/pyodide/). While developing they're served straight from node_modules.
const PYODIDE_FILES = ['pyodide.asm.mjs', 'pyodide.asm.wasm', 'python_stdlib.zip', 'pyodide-lock.json']

// No preload yet: the renderer needs no Node access.
export default defineConfig({
  main: {},
  renderer: {
    // Two pages: the main window, and the second window the code can move to (⧉).
    build: { rollupOptions: { input: { index: resolve('src/renderer/index.html'), second: resolve('src/renderer/second.html') } } },
    optimizeDeps: { exclude: ['pyodide'] }, // Pyodide finds its own files; pre-bundling would move it away from them
    worker: { format: 'es' }, // the program worker imports Pyodide as a module
    plugins: [{
      name: 'copy-pyodide',
      apply: 'build',
      generateBundle() {
        for (const f of PYODIDE_FILES) this.emitFile({ type: 'asset', fileName: `pyodide/${f}`, source: readFileSync(`node_modules/pyodide/${f}`) })
      },
    }],
  },
})
