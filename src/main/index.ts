import { app, BrowserWindow, Menu, dialog } from 'electron'
import { join } from 'node:path'

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    title: 'Servo',
    // Keep physics and programs running when the window is behind another one (or on the other monitor).
    webPreferences: { backgroundThrottling: false },
  })
  // The page asks to stay open when the build has changes not saved yet (see ui/file-menu.ts): ask the student.
  win.webContents.on('will-prevent-unload', (e) => {
    const leave = dialog.showMessageBoxSync(win, {
      type: 'question', buttons: ['Keep editing', 'Close without saving'], defaultId: 0, cancelId: 0,
      message: "Your build has changes you haven't saved.", detail: 'To keep them, choose Keep editing, then Save (Ctrl+S).',
    })
    if (leave === 1) e.preventDefault() // preventDefault here means: close anyway
  })
  if (process.env.ELECTRON_RENDERER_URL) win.loadURL(process.env.ELECTRON_RENDERER_URL)
  else win.loadFile(join(__dirname, '../renderer/index.html'))
}

app.whenReady().then(() => {
  // No File/Edit/View menu bar on Windows: Servo doesn't use it, and its shortcuts (Ctrl+W closes the window,
  // Ctrl+R reloads and loses the build) would fire while students hold Ctrl and W to fly the camera. The Mac keeps its menu (⌘Q, copy/paste).
  if (process.platform !== 'darwin') Menu.setApplicationMenu(null)
  createWindow()
  app.on('activate', () => BrowserWindow.getAllWindows().length === 0 && createWindow())
})
app.on('window-all-closed', () => process.platform !== 'darwin' && app.quit())
