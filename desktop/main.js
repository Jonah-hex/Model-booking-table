const { app, BrowserWindow, ipcMain, dialog, shell, session, Menu } = require('electron');
const path = require('path');
const fs = require('fs');

app.setName('BookingTableEditor');
app.setPath('userData', path.join(app.getPath('appData'), 'BookingTableEditor'));

const DATA_DIR = app.getPath('userData');
const STATE_FILE = path.join(DATA_DIR, 'state.json');
const PROJECTS_DIR = path.join(DATA_DIR, 'المشاريع');
fs.mkdirSync(PROJECTS_DIR, { recursive: true });

// Only paths the user picked in a native dialog may be written.
const approved = new Set();

function writeAtomic(file, data) {
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, file);
}

ipcMain.on('state:load', (e) => {
  try { e.returnValue = fs.readFileSync(STATE_FILE, 'utf8'); } catch { e.returnValue = null; }
});
ipcMain.on('state:save', (_e, json) => {
  if (typeof json === 'string') writeAtomic(STATE_FILE, json);
});

ipcMain.handle('file:pickSave', async (e, { name, kind }) => {
  const isProject = kind === 'json';
  const dir = isProject ? PROJECTS_DIR : app.getPath('downloads');
  const filters = {
    json: [{ name: 'مشروع', extensions: ['json'] }],
    png: [{ name: 'صورة PNG', extensions: ['png'] }],
    pdf: [{ name: 'PDF', extensions: ['pdf'] }]
  }[kind];
  if (!filters) return null;
  const r = await dialog.showSaveDialog(BrowserWindow.fromWebContents(e.sender), {
    defaultPath: path.join(dir, path.basename(String(name))), filters
  });
  if (r.canceled || !r.filePath) return null;
  approved.add(r.filePath);
  return r.filePath;
});

ipcMain.handle('file:write', async (_e, { filePath, bytes }) => {
  if (!approved.has(filePath)) throw new Error('path not approved');
  approved.delete(filePath);
  writeAtomic(filePath, Buffer.from(bytes));
  if (!filePath.startsWith(PROJECTS_DIR)) shell.showItemInFolder(filePath);
  return path.basename(filePath);
});

ipcMain.handle('file:openProject', async (e) => {
  const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), {
    defaultPath: PROJECTS_DIR, properties: ['openFile'],
    filters: [{ name: 'مشروع', extensions: ['json'] }]
  });
  if (r.canceled || !r.filePaths[0]) return null;
  return fs.readFileSync(r.filePaths[0], 'utf8');
});

function createWindow() {
  const win = new BrowserWindow({
    width: 1500, height: 940, minWidth: 1100, minHeight: 700,
    title: 'محرر جدول الحجوزات', backgroundColor: '#0b1222', show: false,
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, sandbox: true, nodeIntegration: false,
      webSecurity: true, spellcheck: false
    }
  });
  win.once('ready-to-show', () => { win.maximize(); win.show(); });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (ev) => ev.preventDefault());
  win.loadFile(path.join(__dirname, 'app', 'editor.html'));
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const w = BrowserWindow.getAllWindows()[0];
    if (w) { if (w.isMinimized()) w.restore(); w.focus(); }
  });
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    session.defaultSession.setPermissionRequestHandler((_wc, _p, cb) => cb(false));
    // Offline app: block every network request.
    session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] }, (_d, cb) => cb({ cancel: true }));
    createWindow();
  });
  app.on('window-all-closed', () => app.quit());
}
