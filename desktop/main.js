const { app, BrowserWindow, ipcMain, dialog, shell, session, Menu, Notification } = require('electron');
const path = require('path');
const fs = require('fs');

app.setName('BookingTableEditor');
app.setAppUserModelId('sa.althiqa.bookingtable');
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
  let buf;
  if (Buffer.isBuffer(bytes)) buf = bytes;
  else if (bytes instanceof Uint8Array) buf = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  else if (bytes && bytes.type === 'Buffer' && Array.isArray(bytes.data)) buf = Buffer.from(bytes.data);
  else if (Array.isArray(bytes)) buf = Buffer.from(bytes);
  else if (bytes && typeof bytes === 'object') buf = Buffer.from(Object.values(bytes));
  else buf = Buffer.from(bytes || []);
  writeAtomic(filePath, buf);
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

ipcMain.handle('app:getVersion', () => app.getVersion());

// ---- Auto update (GitHub Releases) -----------------------------------------
let updateStatus = { state: 'idle', version: null, percent: 0, message: '' };
let updateReady = false;
let autoUpdater = null;
let notifiedAvailableVersion = null;
let notifiedReadyVersion = null;

function broadcastUpdate(payload) {
  updateStatus = Object.assign({}, updateStatus, payload || {});
  for (const win of BrowserWindow.getAllWindows()) {
    try { win.webContents.send('update:status', updateStatus); } catch (_) {}
  }
}

function notifyIcon() {
  try {
    const iconPath = path.join(__dirname, 'build', 'icon.png');
    return fs.existsSync(iconPath) ? iconPath : undefined;
  } catch {
    return undefined;
  }
}

function showSystemNotice(title, body, onClick) {
  try {
    if (!Notification.isSupported()) return false;
    const opts = {
      title: title || 'محرر جدول الحجوزات',
      body: body || '',
      silent: false
    };
    const icon = notifyIcon();
    if (icon) opts.icon = icon;
    const n = new Notification(opts);
    if (typeof onClick === 'function') {
      n.on('click', () => {
        try { onClick(); } catch (_) {}
      });
    }
    n.show();
    return true;
  } catch (err) {
    console.error('notification failed', err);
    return false;
  }
}

function focusMainWindow() {
  const win = BrowserWindow.getFocusedWindow() || BrowserWindow.getAllWindows()[0];
  if (!win || win.isDestroyed()) return null;
  try {
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
    win.flashFrame(true);
  } catch (_) {}
  return win;
}

function isUpdateHost(url) {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return (
      host === 'github.com' ||
      host.endsWith('.github.com') ||
      host === 'objects.githubusercontent.com' ||
      host.endsWith('.githubusercontent.com')
    );
  } catch {
    return false;
  }
}

function setupAutoUpdater() {
  if (!app.isPackaged) {
    broadcastUpdate({ state: 'dev', message: 'التحديث التلقائي يعمل في النسخة المثبتة فقط' });
    return;
  }
  try {
    ({ autoUpdater } = require('electron-updater'));
  } catch (err) {
    console.error('electron-updater missing', err);
    broadcastUpdate({ state: 'error', message: 'مكوّن التحديث غير متوفر' });
    return;
  }

  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on('checking-for-update', () => {
    broadcastUpdate({ state: 'checking', message: 'جاري التحقق من التحديثات…' });
  });
  autoUpdater.on('update-available', (info) => {
    updateReady = false;
    const ver = (info && info.version) || '';
    broadcastUpdate({
      state: 'available',
      version: ver,
      message: 'يتوفر تحديث جديد — جاري التنزيل تلقائياً…'
    });
    if (ver && ver !== notifiedAvailableVersion) {
      notifiedAvailableVersion = ver;
      const win = focusMainWindow();
      showSystemNotice(
        'تحديث جديد متاح',
        `الإصدار ${ver} متوفر. جاري تنزيله تلقائياً وسيتثبت بعد إعادة التشغيل.`
      );
      // نافذة داخل البرنامج حتى لو حجب Windows الإشعار
      dialog.showMessageBox(win || undefined, {
        type: 'info',
        title: 'تحديث جديد متاح',
        message: `يتوفر إصدار جديد (${ver}).`,
        detail: 'جاري تنزيل التحديث في الخلفية تلقائياً. سيظهر إشعار عند اكتمال التنزيل ويمكنك إعادة التشغيل للتثبيت فوراً.',
        buttons: ['حسناً'],
        noLink: true
      }).catch(() => {});
    }
  });
  autoUpdater.on('update-not-available', () => {
    broadcastUpdate({ state: 'none', version: app.getVersion(), message: 'أنت على أحدث إصدار' });
  });
  autoUpdater.on('download-progress', (p) => {
    broadcastUpdate({
      state: 'downloading',
      percent: Math.round((p && p.percent) || 0),
      message: `جاري تنزيل التحديث… ${Math.round((p && p.percent) || 0)}%`
    });
  });
  autoUpdater.on('update-downloaded', (info) => {
    updateReady = true;
    const ver = (info && info.version) || '';
    broadcastUpdate({
      state: 'ready',
      version: ver,
      percent: 100,
      message: 'التحديث جاهز — أعد التشغيل للتثبيت'
    });
    refreshAppMenu();
    if (ver && ver !== notifiedReadyVersion) {
      notifiedReadyVersion = ver;
      showSystemNotice(
        'التحديث جاهز للتثبيت',
        `تم تنزيل الإصدار ${ver}. انقر هنا لإعادة تشغيل البرنامج وتثبيت التحديث الآن.`,
        () => quitAndInstallUpdate()
      );
      const win = BrowserWindow.getFocusedWindow() || BrowserWindow.getAllWindows()[0];
      dialog.showMessageBox(win || undefined, {
        type: 'info',
        title: 'تحديث جاهز',
        message: `تم تنزيل الإصدار ${ver} بنجاح.`,
        detail: 'اضغط «إعادة التشغيل الآن» لتثبيت التحديث فوراً دون تنزيل نسخة Setup يدوياً.',
        buttons: ['إعادة التشغيل الآن', 'لاحقاً'],
        defaultId: 0,
        cancelId: 1,
        noLink: true
      }).then((r) => {
        if (r.response === 0) quitAndInstallUpdate();
      }).catch(() => {});
    }
  });
  autoUpdater.on('error', (err) => {
    console.error('autoUpdater error', err);
    broadcastUpdate({
      state: 'error',
      message: 'تعذر التحقق من التحديثات. تأكد من الاتصال بالإنترنت ثم أعد المحاولة.'
    });
  });

  // تحقق مبكر عند فتح البرنامج لإظهار إشعار التحديث بسرعة
  setTimeout(() => {
    autoUpdater.checkForUpdates().catch((err) => {
      console.error('auto check failed', err);
    });
  }, 2500);
}

function friendlyUpdateError(err) {
  const raw = String((err && err.message) || err || '');
  if (/404|private|authentication token/i.test(raw)) {
    return 'تعذر الوصول لخادم التحديثات. تأكد أن إصدار البرنامج منشور بشكل عام على GitHub.';
  }
  if (/ENOTFOUND|ECONN|net::|network/i.test(raw)) {
    return 'لا يوجد اتصال بالإنترنت أو خادم التحديثات غير متاح حالياً.';
  }
  return 'تعذر التحقق من التحديثات. حاول مرة أخرى بعد قليل.';
}

async function checkForUpdatesManual() {
  const win = BrowserWindow.getFocusedWindow() || BrowserWindow.getAllWindows()[0];
  if (!app.isPackaged || !autoUpdater) {
    await dialog.showMessageBox(win || undefined, {
      type: 'info',
      title: 'التحديثات',
      message: 'التحديث التلقائي يعمل بعد تثبيت نسخة البرنامج الرسمية (Setup).'
    });
    return;
  }
  try {
    broadcastUpdate({ state: 'checking', message: 'جاري التحقق من التحديثات…' });
    const result = await autoUpdater.checkForUpdates();
    // Let events update status; give a short clear summary to the user.
    const info = result && result.updateInfo;
    if (info && info.version && info.version !== app.getVersion()) {
      await dialog.showMessageBox(win || undefined, {
        type: 'info',
        title: 'التحديثات',
        message: `يتوفر إصدار جديد (${info.version}). جاري تنزيله في الخلفية.`
      });
    } else {
      await dialog.showMessageBox(win || undefined, {
        type: 'info',
        title: 'التحديثات',
        message: `أنت على أحدث إصدار (v${app.getVersion()}).`
      });
    }
  } catch (err) {
    console.error('manual update check failed', err);
    broadcastUpdate({ state: 'error', message: friendlyUpdateError(err) });
    await dialog.showMessageBox(win || undefined, {
      type: 'warning',
      title: 'التحديثات',
      message: friendlyUpdateError(err)
    });
  }
}

function quitAndInstallUpdate() {
  if (!updateReady || !autoUpdater) {
    dialog.showMessageBox({
      type: 'info',
      title: 'التحديثات',
      message: 'لا يوجد تحديث جاهز للتثبيت حالياً.'
    });
    return;
  }
  autoUpdater.quitAndInstall(false, true);
}

ipcMain.handle('update:getStatus', () => updateStatus);
ipcMain.handle('update:check', async () => {
  await checkForUpdatesManual();
  return updateStatus;
});
ipcMain.handle('update:install', async () => {
  quitAndInstallUpdate();
  return true;
});

function focusedWin() {
  return BrowserWindow.getFocusedWindow() || BrowserWindow.getAllWindows()[0] || null;
}

function sendMenuAction(action) {
  const win = focusedWin();
  if (win && !win.isDestroyed()) win.webContents.send('menu:action', action);
}

function showAboutDialog() {
  dialog.showMessageBox(focusedWin() || undefined, {
    type: 'info',
    title: 'حول البرنامج',
    message: 'محرر جدول الحجوزات',
    detail: `أبراج الثقة\nالإصدار ${app.getVersion()}\n\nالتحديثات من القائمة: مساعدة ← التحقق من التحديثات`
  });
}

function refreshAppMenu() {
  const template = [
    {
      label: 'ملف',
      submenu: [
        { label: 'مشروع جديد', accelerator: 'CmdOrCtrl+N', click: () => sendMenuAction('new') },
        { label: 'فتح مشروع…', accelerator: 'CmdOrCtrl+O', click: () => sendMenuAction('open') },
        { label: 'حفظ المشروع…', accelerator: 'CmdOrCtrl+S', click: () => sendMenuAction('save') },
        { type: 'separator' },
        { label: 'تصدير PNG…', click: () => sendMenuAction('png') },
        { label: 'تصدير PDF…', click: () => sendMenuAction('pdf') },
        { type: 'separator' },
        { role: 'quit', label: 'خروج' }
      ]
    },
    {
      label: 'تحرير',
      submenu: [
        { role: 'undo', label: 'تراجع' },
        { role: 'redo', label: 'إعادة' },
        { type: 'separator' },
        { role: 'cut', label: 'قص' },
        { role: 'copy', label: 'نسخ' },
        { role: 'paste', label: 'لصق' },
        { role: 'selectAll', label: 'تحديد الكل' }
      ]
    },
    {
      label: 'عرض',
      submenu: [
        { role: 'togglefullscreen', label: 'ملء الشاشة' },
        { type: 'separator' },
        { role: 'zoomIn', label: 'تكبير' },
        { role: 'zoomOut', label: 'تصغير' },
        { role: 'resetZoom', label: 'الحجم الافتراضي' }
      ]
    },
    {
      label: 'مساعدة',
      submenu: [
        { label: 'التحقق من التحديثات', click: () => { checkForUpdatesManual(); } },
        {
          id: 'install-update',
          label: 'إعادة التشغيل للتحديث',
          enabled: !!updateReady,
          click: () => quitAndInstallUpdate()
        },
        { type: 'separator' },
        { label: `حول البرنامج (v${app.getVersion()})`, click: () => showAboutDialog() }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1500, height: 940, minWidth: 1100, minHeight: 700,
    title: 'محرر جدول الحجوزات', backgroundColor: '#0b1222', show: false,
    autoHideMenuBar: false,
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, sandbox: true, nodeIntegration: false,
      webSecurity: true, spellcheck: false
    }
  });
  win.once('ready-to-show', () => { win.maximize(); win.show(); });
  win.setMenuBarVisibility(true);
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
    refreshAppMenu();
    session.defaultSession.setPermissionRequestHandler((_wc, _p, cb) => cb(false));
    // Block general internet access; allow only GitHub update hosts.
    session.defaultSession.webRequest.onBeforeRequest(
      { urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] },
      (details, cb) => cb({ cancel: !isUpdateHost(details.url) })
    );
    setupAutoUpdater();
    createWindow();
  });
  app.on('window-all-closed', () => app.quit());
}
