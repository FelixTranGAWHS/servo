import { defineConfig } from 'electron-vite'

// No preload yet: the renderer needs no Node access.
export default defineConfig({
  main: {},
  renderer: {}
})
