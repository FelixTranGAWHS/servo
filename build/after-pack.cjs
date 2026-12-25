// Runs after electron-builder copies Electron, before it makes the .exe files.
// Removes Chromium's WebGPU shader compiler (25 MB): Servo draws with WebGL, which uses d3dcompiler_47.dll instead.
// That keeps the portable .exe under 100 MB, so Google Drive can virus-scan it.
const { rm } = require('node:fs/promises')
const { join } = require('node:path')

exports.default = async ({ appOutDir, electronPlatformName }) => {
  if (electronPlatformName === 'win32') await rm(join(appOutDir, 'dxcompiler.dll'), { force: true })
}
