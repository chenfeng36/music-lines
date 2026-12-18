const { app } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

const DEFAULTS = {
  mode: 'floating',          // floating | edge
  style: 'spectrum',         // spectrum | particles | geometry
  theme: 'aurora',           // aurora | violet | pink | ice
  sensitivity: 1.2,          // 0.5 ~ 3
  release: 'medium',         // slow | medium | fast
  bars: 96,                  // 64 | 96 | 128
  bgOpacity: 35,             // 0 ~ 100
  scale: 1,                  // 0.6 ~ 1.6
  idleBehavior: 'breathe',   // breathe | hide | static
  edgePosition: 'bottom',    // top | bottom | left | right | all
  visible: true,
  autostart: false,
  shortcut: 'Control+Alt+M',
  floatingBounds: null
};

const VALID = {
  mode: ['floating', 'edge'],
  style: ['spectrum', 'geometry'],
  theme: ['aurora', 'violet', 'pink', 'ice'],
  edgePosition: ['top', 'bottom', 'left', 'right', 'all'],
  idleBehavior: ['breathe', 'hide', 'static'],
  release: ['slow', 'medium', 'fast'],
  bars: [64, 96, 128]
};

function sanitize(s) {
  for (const key of Object.keys(VALID)) {
    if (!VALID[key].includes(s[key])) s[key] = DEFAULTS[key];
  }
  return s;
}

function settingsPath() {
  return path.join(app.getPath('userData'), 'settings.json');
}

function loadSettings() {
  try {
    const raw = fs.readFileSync(settingsPath(), 'utf8');
    const parsed = JSON.parse(raw);
    return sanitize({ ...DEFAULTS, ...parsed });
  } catch {
    return { ...DEFAULTS };
  }
}

function saveSettings(settings) {
  try {
    const p = settingsPath();
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, JSON.stringify(settings, null, 2), 'utf8');
  } catch {
    // 设置写入失败不影响运行
  }
}

module.exports = { DEFAULTS, loadSettings, saveSettings };
