// 主题与颜色工具：供叠加窗口和控制面板共用
window.ML = window.ML || {};

ML.THEMES = {
  aurora: {
    key: 'aurora',
    name: '极光绿',
    main: '#0FDC78',
    bass: '#02743B',
    high: '#85FABF',
    glow: 'rgba(15, 220, 120, 0.55)',
    bg: '#0A0D0B'
  },
  violet: {
    key: 'violet',
    name: '赛博紫',
    main: '#8B5CF6',
    bass: '#D946EF',
    high: '#C4B5FD',
    glow: 'rgba(139, 92, 246, 0.55)',
    bg: '#0C0A12'
  },
  pink: {
    key: 'pink',
    name: '霓虹粉',
    main: '#F472B6',
    bass: '#FB7185',
    high: '#FDA4AF',
    glow: 'rgba(244, 114, 182, 0.5)',
    bg: '#120A0E'
  },
  ice: {
    key: 'ice',
    name: '冰蓝',
    main: '#38BDF8',
    bass: '#2563EB',
    high: '#BAE6FD',
    glow: 'rgba(56, 189, 248, 0.5)',
    bg: '#080D14'
  }
};

ML.hexToRgb = function (hex) {
  const h = hex.replace('#', '');
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16)
  ];
};

ML.rgba = function (hex, alpha) {
  const [r, g, b] = ML.hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
};

ML.mixHex = function (a, b, t) {
  const c1 = ML.hexToRgb(a);
  const c2 = ML.hexToRgb(b);
  const c = c1.map((v, i) => Math.round(v + (c2[i] - v) * t));
  return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
};

ML.STYLE_LIST = [
  { id: 'spectrum', name: '频谱线条', desc: '细密线条随频段起伏，节拍整体脉冲' },
  { id: 'geometry', name: '3D 几何', desc: '立方体与隧道随节奏旋转缩放' }
];

ML.MODE_LIST = [
  { id: 'floating', name: '悬浮窗', desc: '横向频谱条，可拖动可缩放' },
  { id: 'edge', name: '边缘细条', desc: '贴边频谱条，可选单边或四边' }
];

ML.RELEASE_MAP = { slow: 0.045, medium: 0.1, fast: 0.2 };
