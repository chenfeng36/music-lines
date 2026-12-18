const {
  app, BrowserWindow, Tray, Menu, ipcMain, session,
  desktopCapturer, screen, globalShortcut, nativeImage
} = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { loadSettings, saveSettings } = require('./settings');

const BASE_WIDTH = 520;
const BASE_HEIGHT = 80;
const EDGE_DEPTH = 64;
const ICON_PATH = path.join(__dirname, '../assets/icon.png');

let settings = null;
let panelWin = null;
let overlayWin = null;
let tray = null;
let isQuiting = false;
let lastStatus = { active: false, level: 0, bpm: 0, error: null, ready: false };
let overlayFadeTimer = null;

const isDev = !app.isPackaged;

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

function appendLog(line) {
  try {
    const p = path.join(app.getPath('userData'), 'music-lines.log');
    if (fs.existsSync(p) && fs.statSync(p).size > 1024 * 1024) fs.writeFileSync(p, '');
    fs.appendFileSync(p, `[${new Date().toISOString()}] ${line}\n`, 'utf8');
  } catch {
    // 日志失败不影响运行
  }
}

function debounce(fn, wait) {
  let timer = null;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}

/* ---------------- 窗口 ---------------- */

function getFloatingBounds() {
  const scale = settings.scale || 1;
  const w = Math.round(BASE_WIDTH * scale);
  const h = Math.round(BASE_HEIGHT * scale);
  const saved = settings.floatingBounds;
  if (saved && saved.width && saved.height) {
    const visible = screen.getAllDisplays().some((d) => {
      const a = d.workArea;
      return (
        saved.x + saved.width > a.x + 24 &&
        saved.x < a.x + a.width - 24 &&
        saved.y + saved.height > a.y + 12 &&
        saved.y < a.y + a.height - 12
      );
    });
    if (visible) {
      return { x: saved.x, y: saved.y, width: saved.width, height: saved.height };
    }
  }
  const a = screen.getPrimaryDisplay().workArea;
  return {
    x: Math.round(a.x + (a.width - w) / 2),
    y: Math.round(a.y + a.height - h - 96),
    width: w,
    height: h
  };
}

function createOverlay() {
  const b = getFloatingBounds();
  overlayWin = new BrowserWindow({
    x: b.x,
    y: b.y,
    width: b.width,
    height: b.height,
    frame: false,
    transparent: true,
    resizable: true,
    movable: true,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    hasShadow: false,
    show: false,
    backgroundColor: '#00000000',
    icon: ICON_PATH,
    webPreferences: {
      preload: path.join(__dirname, '../preload/preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false
    }
  });

  overlayWin.setMenuBarVisibility(false);
  overlayWin.loadFile(path.join(__dirname, '../renderer/overlay/index.html'));

  overlayWin.webContents.on('did-finish-load', () => {
    appendLog('overlay loaded');
    sendSettings();
    applyMode(settings.mode);
    fadeOverlay(1);
    if (settings.visible) overlayWin.show();
  });

  const persistBounds = debounce(() => {
    if (!overlayWin || overlayWin.isDestroyed()) return;
    if (settings.mode !== 'floating') return;
    settings.floatingBounds = overlayWin.getBounds();
    saveSettings(settings);
  }, 400);
  overlayWin.on('move', persistBounds);
  overlayWin.on('resize', persistBounds);
  overlayWin.on('closed', () => { overlayWin = null; });
}

function createPanel() {
  const area = screen.getPrimaryDisplay().workArea;
  const width = Math.min(1040, Math.max(860, area.width - 60));
  const height = Math.min(760, Math.max(580, area.height - 60));
  panelWin = new BrowserWindow({
    width,
    height,
    minWidth: 820,
    minHeight: 560,
    center: true,
    title: 'Music Lines',
    backgroundColor: '#0F1115',
    icon: ICON_PATH,
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, '../preload/preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  panelWin.setMenuBarVisibility(false);
  panelWin.loadFile(path.join(__dirname, '../renderer/panel/index.html'));
  panelWin.once('ready-to-show', () => {
    panelWin.show();
    panelWin.focus();
  });
  panelWin.on('close', (e) => {
    if (!isQuiting) {
      e.preventDefault();
      panelWin.hide();
    }
  });
}

function showPanel() {
  if (!panelWin || panelWin.isDestroyed()) {
    createPanel();
    return;
  }
  if (panelWin.isMinimized()) panelWin.restore();
  panelWin.show();
  panelWin.focus();
}

/* ---------------- 模式与设置 ---------------- */

function applyMode(mode) {
  if (!overlayWin || overlayWin.isDestroyed()) return;
  const win = overlayWin;

  if (mode === 'floating') {
    win.setIgnoreMouseEvents(false);
    win.setResizable(true);
    win.setMovable(true);
    win.setAlwaysOnTop(true, 'screen-saver');
    win.setBounds(getFloatingBounds());
  } else if (mode === 'edge') {
    const d = screen.getPrimaryDisplay();
    const wa = d.workArea;
    win.setResizable(false);
    win.setMovable(false);
    win.setAlwaysOnTop(true, 'screen-saver');

    const pos = settings.edgePosition;
    let bounds;
    if (pos === 'all') {
      bounds = { x: wa.x, y: wa.y, width: wa.width, height: wa.height };
    } else if (pos === 'top') {
      bounds = { x: wa.x, y: wa.y, width: wa.width, height: EDGE_DEPTH };
    } else if (pos === 'left') {
      bounds = { x: wa.x, y: wa.y, width: EDGE_DEPTH, height: wa.height };
    } else if (pos === 'right') {
      bounds = { x: wa.x + wa.width - EDGE_DEPTH, y: wa.y, width: EDGE_DEPTH, height: wa.height };
    } else {
      bounds = { x: wa.x, y: wa.y + wa.height - EDGE_DEPTH, width: wa.width, height: EDGE_DEPTH };
    }

    win.setBounds(bounds);
    win.setIgnoreMouseEvents(true, { forward: true });
  }
}

// 切换模式时用透明度淡入遮盖窗口尺寸变化，避免闪屏
function fadeOverlay(to, ms = 180) {
  if (!overlayWin || overlayWin.isDestroyed()) return;
  clearInterval(overlayFadeTimer);
  const from = overlayWin.getOpacity();
  if (Math.abs(from - to) < 0.01) {
    overlayWin.setOpacity(to);
    return;
  }
  const start = Date.now();
  overlayFadeTimer = setInterval(() => {
    if (!overlayWin || overlayWin.isDestroyed()) {
      clearInterval(overlayFadeTimer);
      return;
    }
    const t = Math.min(1, (Date.now() - start) / ms);
    overlayWin.setOpacity(from + (to - from) * t);
    if (t >= 1) clearInterval(overlayFadeTimer);
  }, 16);
}

function applyScale() {
  if (!overlayWin || overlayWin.isDestroyed() || settings.mode !== 'floating') return;
  const b = overlayWin.getBounds();
  const w = Math.round(BASE_WIDTH * settings.scale);
  const h = Math.round(BASE_HEIGHT * settings.scale);
  overlayWin.setBounds({
    x: Math.round(b.x + (b.width - w) / 2),
    y: Math.round(b.y + (b.height - h) / 2),
    width: w,
    height: h
  });
  settings.floatingBounds = overlayWin.getBounds();
  saveSettings(settings);
}

function applySettingsPatch(patch) {
  if (!patch || !settings) return;
  const prevMode = settings.mode;
  Object.assign(settings, patch);
  saveSettings(settings);

  const modeChanged = patch.mode !== undefined && settings.mode !== prevMode;

  if (modeChanged) {
    if (overlayWin && !overlayWin.isDestroyed()) overlayWin.setOpacity(0);
    applyMode(settings.mode);
    sendSettings();
    fadeOverlay(1);
  } else if (patch.edgePosition !== undefined && settings.mode === 'edge') {
    if (overlayWin && !overlayWin.isDestroyed()) overlayWin.setOpacity(0);
    applyMode('edge');
    sendSettings();
    fadeOverlay(1);
  } else {
    if (patch.scale !== undefined && settings.mode === 'floating') applyScale();
    sendSettings();
  }

  if (patch.shortcut !== undefined) registerShortcut();
  if (patch.autostart !== undefined) applyAutostart();
  if (patch.visible !== undefined && overlayWin && !overlayWin.isDestroyed()) {
    if (settings.visible) {
      overlayWin.setOpacity(1);
      overlayWin.show();
    } else {
      overlayWin.hide();
    }
  }
}

function sendSettings() {
  if (!settings) return;
  for (const w of [overlayWin, panelWin]) {
    if (w && !w.isDestroyed()) w.webContents.send('settings:changed', settings);
  }
  updateTrayMenu();
}

/* ---------------- 托盘 / 快捷键 / 开机自启 ---------------- */

function updateTrayMenu() {
  if (!tray) return;
  const menu = Menu.buildFromTemplate([
    { label: '打开控制面板', click: showPanel },
    { type: 'separator' },
    {
      label: '显示律动条',
      type: 'checkbox',
      checked: !!settings.visible,
      click: (item) => applySettingsPatch({ visible: item.checked })
    },
    {
      label: '显示模式',
      submenu: [
        {
          label: '悬浮窗',
          type: 'radio',
          checked: settings.mode === 'floating',
          click: () => applySettingsPatch({ mode: 'floating' })
        },
        {
          label: '屏幕边缘细条',
          type: 'radio',
          checked: settings.mode === 'edge',
          click: () => applySettingsPatch({ mode: 'edge' })
        }
      ]
    },
    { type: 'separator' },
    {
      label: '退出 Music Lines',
      click: () => { isQuiting = true; app.quit(); }
    }
  ]);
  tray.setContextMenu(menu);
}

function createTray() {
  let img = nativeImage.createFromPath(ICON_PATH);
  if (!img.isEmpty()) img = img.resize({ width: 16, height: 16 });
  tray = new Tray(img);
  tray.setToolTip('Music Lines');
  tray.on('click', showPanel);
  updateTrayMenu();
}

function registerShortcut() {
  globalShortcut.unregisterAll();
  try {
    const ok = globalShortcut.register(settings.shortcut || 'Control+Alt+M', () => {
      applySettingsPatch({ visible: !settings.visible });
    });
    if (!ok) appendLog('shortcut register failed: ' + settings.shortcut);
  } catch (err) {
    appendLog('shortcut error: ' + err.message);
  }
}

function applyAutostart() {
  try {
    if (isDev) {
      app.setLoginItemSettings({
        openAtLogin: !!settings.autostart,
        path: process.execPath,
        args: [app.getAppPath()]
      });
    } else {
      app.setLoginItemSettings({ openAtLogin: !!settings.autostart });
    }
  } catch (err) {
    appendLog('autostart error: ' + err.message);
  }
}

/* ---------------- 系统音频回环 ---------------- */

function setupDisplayMediaHandler() {
  session.defaultSession.setDisplayMediaRequestHandler(async (request, callback) => {
    try {
      const sources = await desktopCapturer.getSources({
        types: ['screen'],
        thumbnailSize: { width: 0, height: 0 }
      });
      const source = sources[0];
      if (!source) {
        callback({});
        return;
      }
      callback({ video: source, audio: 'loopback' });
    } catch (err) {
      appendLog('display media handler error: ' + err.message);
      callback({});
    }
  });
}

/* ---------------- IPC ---------------- */

function registerIpc() {
  ipcMain.handle('settings:get', () => settings);
  ipcMain.handle('settings:set', (event, patch) => {
    applySettingsPatch(patch || {});
    return settings;
  });
  ipcMain.handle('mode:set', (event, mode) => {
    if (['floating', 'edge'].includes(mode)) {
      applySettingsPatch({ mode });
    }
    return settings;
  });
  ipcMain.handle('status:get', () => lastStatus);

  let lastStatusLog = 0;
  ipcMain.on('overlay:status', (event, status) => {
    lastStatus = status || lastStatus;
    if (panelWin && !panelWin.isDestroyed()) {
      panelWin.webContents.send('status:update', lastStatus);
    }
    if (process.env.MUSIC_LINES_DEBUG && Date.now() - lastStatusLog > 2000) {
      lastStatusLog = Date.now();
      appendLog('status ' + JSON.stringify(lastStatus));
    }
  });
  ipcMain.on('overlay:idle', (event, idle) => {
    if (overlayWin && !overlayWin.isDestroyed() && settings.mode === 'floating') {
      overlayWin.setIgnoreMouseEvents(!!idle, { forward: true });
    }
  });
  ipcMain.on('panel:open', showPanel);
  ipcMain.on('audio:retry', () => {
    if (overlayWin && !overlayWin.isDestroyed()) {
      overlayWin.webContents.send('audio:retry');
    }
  });
  ipcMain.on('log:error', (event, msg) => appendLog('renderer error: ' + String(msg)));
}

/* ---------------- 生命周期 ---------------- */

async function onReady() {
  settings = loadSettings();
  app.setAppUserModelId('com.musiclines.app');

  setupDisplayMediaHandler();
  registerIpc();
  createOverlay();
  createPanel();
  createTray();
  registerShortcut();
  applyAutostart();

  screen.on('display-metrics-changed', () => {
    if (settings.mode === 'edge') applyMode(settings.mode);
  });
  screen.on('display-removed', () => {
    if (settings.mode === 'edge') applyMode(settings.mode);
  });

  appendLog('app ready');

  if (process.env.MUSIC_LINES_DEBUG) {
    const d = screen.getPrimaryDisplay();
    appendLog('display ' + JSON.stringify({
      bounds: d.bounds,
      workArea: d.workArea,
      scaleFactor: d.scaleFactor
    }));
    setTimeout(() => {
      if (panelWin && !panelWin.isDestroyed()) {
        appendLog('panel bounds ' + JSON.stringify(panelWin.getBounds()));
      }
      if (overlayWin && !overlayWin.isDestroyed()) {
        appendLog('overlay bounds ' + JSON.stringify(overlayWin.getBounds()) + ' visible=' + overlayWin.isVisible());
      }
    }, 3000);

    setTimeout(async () => {
      try {
        if (overlayWin && !overlayWin.isDestroyed()) {
          const img = await overlayWin.webContents.capturePage();
          const p = path.join(app.getPath('userData'), 'overlay-debug.png');
          fs.writeFileSync(p, img.toPNG());
          appendLog('overlay capture saved size=' + JSON.stringify(img.getSize()));
        }
      } catch (err) {
        appendLog('capture error: ' + err.message);
      }
    }, 8000);
  }
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', showPanel);
  app.whenReady().then(onReady);
}

app.on('before-quit', () => { isQuiting = true; });
app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', () => {
  // 常驻托盘，不随窗口关闭退出
});
