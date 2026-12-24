/**
 * Soccer3D Assets Library
 * 「めざせ！サッカーせんしゅ」の3D要素を別Webプロジェクトへそのまま再利用できるよう
 * 独立モジュール化した Three.js 用プロシージャル3Dアセット集。
 *
 * - 外部3Dモデル（.glb等）・外部画像ファイル不要（Canvasテクスチャ＋基本ジオメトリで動的生成）
 * - Three.js v0.147.0 以降の幅広いバージョンに対応（sRGBカラー空間・トゥーン階調の互換対応済み）
 * - タブレット・スマホでも軽快に動く InstancedMesh ＆ GC削減設計
 * - ブラウザ直接読み込み（window.Soccer3D）および CommonJS / バンドラ環境に対応
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.Soccer3D = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this), function () {
  'use strict';

  /* =========================================================================
     1. プリセット定義（ユニフォーム7種・ボール6種・スパイク6種・必殺カラー6種）
     ========================================================================= */
  const UNIFORMS = [
    { id: 'u_blue',    name: 'ブルーユニ',         main: '#2563eb', sub: '#ffffff', shorts: '#1e3a8a' },
    { id: 'u_red',     name: 'レッドユニ',         main: '#dc2626', sub: '#fef08a', shorts: '#7f1d1d' },
    { id: 'u_yellow',  name: 'イエローユニ',       main: '#eab308', sub: '#1d4ed8', shorts: '#1e40af' },
    { id: 'u_green',   name: 'グリーンユニ',       main: '#16a34a', sub: '#ffffff', shorts: '#14532d' },
    { id: 'u_black',   name: 'ブラック＆ゴールド', main: '#18181b', sub: '#facc15', shorts: '#09090b' },
    { id: 'u_rainbow', name: 'レインボーユニ',     main: 'rainbow', sub: '#ffffff', shorts: '#4f46e5' },
    { id: 'u_japan',   name: 'サムライブルー',     main: '#1d4ed8', sub: '#ffffff', shorts: '#1e3a8a' }
  ];

  const BALLS = [
    { id: 'b_normal',  name: 'ノーマルボール',     type: 'normal' },
    { id: 'b_star',    name: 'スターボール',       type: 'star' },
    { id: 'b_fire',    name: 'ファイアボール',     type: 'fire' },
    { id: 'b_rainbow', name: 'レインボーボール',   type: 'rainbow' },
    { id: 'b_gold',    name: 'ゴールドボール',     type: 'gold' },
    { id: 'b_galaxy',  name: 'ギャラクシーボール', type: 'galaxy' }
  ];

  const SPIKES = [
    { id: 's_white',  name: 'ホワイトスパイク',     color: '#f8fafc', accent: '#334155' },
    { id: 's_orange', name: 'オレンジスパイク',     color: '#f97316', accent: '#ffffff' },
    { id: 's_neon',   name: 'ネオンスパイク',       color: '#a3e635', accent: '#111827' },
    { id: 's_pink',   name: 'ピンクスパイク',       color: '#ec4899', accent: '#ffffff' },
    { id: 's_sky',    name: 'スカイブルースパイク', color: '#0ea5e9', accent: '#fef08a' },
    { id: 's_gold',   name: 'ゴールドスパイク',     color: '#facc15', accent: '#713f12' }
  ];

  const SPECIAL_PALETTES = {
    pass:    { r1: '#38bdf8', r2: '#f472b6', halo: '#fde047', rainbowCycle: true },
    dribble: { r1: '#fde047', r2: '#22d3ee', halo: '#38bdf8', rainbowCycle: false },
    shoot:   { r1: '#fde047', r2: '#ef4444', halo: '#f97316', rainbowCycle: false },
    lifting: { r1: '#fde047', r2: '#a855f7', halo: '#38bdf8', rainbowCycle: true },
    heading: { r1: '#fef08a', r2: '#f97316', halo: '#ef4444', rainbowCycle: false },
    throwin: { r1: '#34d399', r2: '#38bdf8', halo: '#fde047', rainbowCycle: false }
  };

  /* =========================================================================
     2. Three.js 参照管理 ＆ バージョン互換ヘルパー
     ========================================================================= */
  let threeRef = null;
  let sharedToonGradMap = null;
  let sharedShadowTex = null;
  let sharedRaycaster = null;
  let sharedPointerNdc = null;
  let sharedProjVec = null;

  /**
   * ES Modules 環境などで THREE を明示的に登録したい場合に呼び出す。
   * 通常の <script> 読み込み時はグローバルの window.THREE を自動参照するため不要。
   */
  function init(threeInstance) {
    if (threeInstance) threeRef = threeInstance;
    return getTHREE();
  }

  function getTHREE() {
    if (threeRef) return threeRef;
    if (typeof globalThis !== 'undefined' && globalThis.THREE) {
      threeRef = globalThis.THREE;
      return threeRef;
    }
    if (typeof window !== 'undefined' && window.THREE) {
      threeRef = window.THREE;
      return threeRef;
    }
    throw new Error('Soccer3D: Three.js（THREE）が見つかりません。先に three.min.js を読み込むか Soccer3D.init(THREE) を呼んでください。');
  }

  /** Three.js r147 以前（encoding）と r152 以降（colorSpace）の両方に対応 */
  function applySRGB(texture) {
    const T = getTHREE();
    if ('colorSpace' in texture && T.SRGBColorSpace) {
      texture.colorSpace = T.SRGBColorSpace;
    } else if ('encoding' in texture && T.sRGBEncoding) {
      texture.encoding = T.sRGBEncoding;
    }
    return texture;
  }

  function applyRendererSRGB(renderer) {
    const T = getTHREE();
    if ('outputColorSpace' in renderer && T.SRGBColorSpace) {
      renderer.outputColorSpace = T.SRGBColorSpace;
    } else if ('outputEncoding' in renderer && T.sRGBEncoding) {
      renderer.outputEncoding = T.sRGBEncoding;
    }
  }

  function resolveUniform(input) {
    if (!input) return UNIFORMS[0];
    if (typeof input === 'string') {
      return UNIFORMS.find(u => u.id === input) || UNIFORMS[0];
    }
    return { ...UNIFORMS[0], ...input };
  }

  function resolveBall(input) {
    if (!input) return BALLS[0];
    if (typeof input === 'string') {
      return BALLS.find(b => b.id === input || b.type === input) || BALLS[0];
    }
    return { ...BALLS[0], ...input };
  }

  function resolveSpike(input) {
    if (!input) return SPIKES[0];
    if (typeof input === 'string') {
      return SPIKES.find(s => s.id === input) || SPIKES[0];
    }
    return { ...SPIKES[0], ...input };
  }

  function isRainbowUniform(u) {
    return u.id === 'u_rainbow' || u.main === 'rainbow' || u.main === 'url(#grad-rainbow)';
  }

  /* =========================================================================
     3. 共通テクスチャ・マテリアル生成関数
     ========================================================================= */

  /** 3段階トゥーンシェーディング用グラデーションマップ（WebGL1/WebGL2 全バージョン互換 RGBA） */
  function makeToonGradient() {
    const T = getTHREE();
    const data = new Uint8Array([
      152, 152, 152, 255,
      218, 218, 218, 255,
      255, 255, 255, 255
    ]);
    const tex = new T.DataTexture(data, 3, 1, T.RGBAFormat);
    tex.minFilter = T.NearestFilter;
    tex.magFilter = T.NearestFilter;
    tex.needsUpdate = true;
    return tex;
  }

  function getSharedToonGradient() {
    if (!sharedToonGradMap) sharedToonGradMap = makeToonGradient();
    return sharedToonGradMap;
  }

  /** キャラ・ボール・コーンの足元に敷くソフト丸影テクスチャ */
  function makeSoftShadowTexture() {
    const T = getTHREE();
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(64, 64, 10, 64, 64, 60);
    g.addColorStop(0, 'rgba(6, 40, 22, 0.45)');
    g.addColorStop(0.65, 'rgba(6, 40, 22, 0.2)');
    g.addColorStop(1, 'rgba(6, 40, 22, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    return new T.CanvasTexture(c);
  }

  function getSharedShadowTexture() {
    if (!sharedShadowTex) sharedShadowTex = makeSoftShadowTexture();
    return sharedShadowTex;
  }

  /** トゥーン調マテリアル生成 */
  function makeToonMaterial(color, opts = {}) {
    const T = getTHREE();
    return new T.MeshToonMaterial({
      color,
      gradientMap: getSharedToonGradient(),
      ...opts
    });
  }

  /** 芝生ピッチ用テクスチャ（ストライプ＋白線＋ペナルティエリア＋センターサークル） */
  function makePitchTexture() {
    const T = getTHREE();
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d');
    ctx.scale(0.5, 0.5);

    const stripes = 14;
    const sh = 1024 / stripes;
    for (let i = 0; i < stripes; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#27c762' : '#1eb455';
      ctx.fillRect(0, i * sh, 1024, sh + 2);
    }
    // 芝の粒感（決定論的パターンで再現性を確保）
    ctx.fillStyle = 'rgba(255,255,255,0.04)';
    for (let i = 0; i < 200; i++) {
      const gx = ((i * 197 + 31) % 1024);
      const gy = ((i * 353 + 79) % 1024);
      ctx.fillRect(gx, gy, 4, 10);
    }
    // 白ライン
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.lineWidth = 10;
    ctx.strokeRect(70, 90, 884, 844);
    // 上側ペナルティエリア
    ctx.strokeRect(270, 90, 484, 210);
    ctx.strokeRect(382, 90, 260, 86);
    ctx.beginPath();
    ctx.arc(512, 232, 85, 0.2 * Math.PI, 0.8 * Math.PI);
    ctx.stroke();
    // ペナルティスポット
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(512, 232, 9, 0, Math.PI * 2);
    ctx.fill();
    // センターライン＆サークル
    ctx.beginPath();
    ctx.moveTo(70, 560);
    ctx.lineTo(954, 560);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(512, 560, 120, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(512, 560, 10, 0, Math.PI * 2);
    ctx.fill();

    const tex = applySRGB(new T.CanvasTexture(c));
    tex.anisotropy = 1;
    return tex;
  }

  /** ゴールネット用網目テクスチャ */
  function makeNetTexture() {
    const T = getTHREE();
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d');
    ctx.scale(0.5, 0.5);
    ctx.clearRect(0, 0, 256, 256);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.lineWidth = 4;
    const step = 24;
    for (let i = -256; i <= 512; i += step) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + 256, 256); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(i, 256); ctx.lineTo(i + 256, 0); ctx.stroke();
    }
    const tex = new T.CanvasTexture(c);
    tex.wrapS = T.RepeatWrapping;
    tex.wrapT = T.RepeatWrapping;
    tex.repeat.set(3, 1.5);
    return tex;
  }

  /** コーン用オレンジ＆反射帯テクスチャ */
  function makeConeTexture() {
    const T = getTHREE();
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d');
    ctx.scale(0.5, 0.5);
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, '#fb923c');
    g.addColorStop(0.5, '#f97316');
    g.addColorStop(1, '#ea580c');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(0, 74, 256, 24);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 124, 256, 44);
    ctx.fillStyle = 'rgba(43, 29, 26, 0.35)';
    ctx.fillRect(0, 122, 256, 3);
    ctx.fillRect(0, 168, 256, 3);
    return applySRGB(new T.CanvasTexture(c));
  }

  /** ちびキャラ・アニメ風 顔テクスチャ（variant: 0〜3で瞳色変化、isKeeper: true で凛々しいGK表情） */
  function makeFaceTexture(variant = 0, isKeeper = false) {
    const T = getTHREE();
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 128;
    const ctx = c.getContext('2d');
    ctx.scale(0.5, 0.5);

    const sg = ctx.createLinearGradient(0, 0, 0, 256);
    sg.addColorStop(0, '#ffeed9');
    sg.addColorStop(0.75, '#ffd4a8');
    sg.addColorStop(1, '#f4b57e');
    ctx.fillStyle = sg;
    ctx.fillRect(0, 0, 512, 256);

    const cx = 256;
    const eyeGlows = ['#38bdf8', '#4ade80', '#fb923c', '#f472b6'];
    const eyeColor = isKeeper ? '#fb923c' : eyeGlows[Math.abs(variant) % eyeGlows.length];
    const outline = '#2b1d1a';

    // 眉
    ctx.strokeStyle = outline;
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    if (isKeeper) {
      ctx.beginPath(); ctx.moveTo(cx - 56, 102); ctx.lineTo(cx - 22, 110); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx + 56, 102); ctx.lineTo(cx + 22, 110); ctx.stroke();
    } else {
      ctx.beginPath(); ctx.moveTo(cx - 58, 104); ctx.quadraticCurveTo(cx - 40, 94, cx - 22, 103); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx + 22, 103); ctx.quadraticCurveTo(cx + 40, 94, cx + 58, 104); ctx.stroke();
    }

    // 瞳（左右）
    [-38, 38].forEach(dx => {
      const ex = cx + dx;
      const ey = 136;
      ctx.fillStyle = '#1e1b4b';
      ctx.beginPath(); ctx.ellipse(ex, ey, 18, 22, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = eyeColor;
      ctx.beginPath(); ctx.ellipse(ex, ey + 9, 12, 9, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.beginPath(); ctx.arc(ex, ey + 1, 8.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(ex - 7, ey - 9, 7, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(ex + 7, ey + 9, 3.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = outline;
      ctx.lineWidth = 6;
      ctx.beginPath(); ctx.arc(ex, ey + 3, 21, 1.15 * Math.PI, 1.85 * Math.PI); ctx.stroke();
    });

    // ほっぺ
    [-64, 64].forEach(dx => {
      ctx.fillStyle = 'rgba(251, 113, 133, 0.55)';
      ctx.beginPath(); ctx.ellipse(cx + dx, 160, 16, 9, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(cx + dx - 5, 158); ctx.lineTo(cx + dx - 1, 162); ctx.stroke();
    });

    // 口
    if (isKeeper) {
      ctx.strokeStyle = outline;
      ctx.lineWidth = 6.5;
      ctx.beginPath(); ctx.moveTo(cx - 24, 166); ctx.quadraticCurveTo(cx, 184, cx + 26, 162); ctx.stroke();
    } else {
      ctx.fillStyle = '#be123c';
      ctx.strokeStyle = outline;
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.moveTo(cx - 26, 164);
      ctx.quadraticCurveTo(cx, 169, cx + 26, 164);
      ctx.quadraticCurveTo(cx + 22, 194, cx, 194);
      ctx.quadraticCurveTo(cx - 22, 194, cx - 26, 164);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(cx - 20, 166, 40, 7);
      ctx.fillStyle = '#fb7185';
      ctx.beginPath(); ctx.ellipse(cx, 186, 13, 6.5, 0, 0, Math.PI * 2); ctx.fill();
    }

    return applySRGB(new T.CanvasTexture(c));
  }

  /** ユニフォーム胴体用テクスチャ（正面胸番号＋背面大背番号） */
  function makeUniformTexture(uniformInput, number = '10', isKeeper = false) {
    const T = getTHREE();
    const uniformObj = resolveUniform(uniformInput);
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 128;
    const ctx = c.getContext('2d');
    ctx.scale(0.5, 0.5);

    if (isKeeper) {
      const g = ctx.createLinearGradient(0, 0, 0, 256);
      g.addColorStop(0, '#fb923c');
      g.addColorStop(1, '#ea580c');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 512, 256);
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 14;
      ctx.beginPath(); ctx.moveTo(170, 55); ctx.lineTo(256, 118); ctx.lineTo(342, 55); ctx.stroke();
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(0, 0, 512, 28);
      ctx.font = '900 58px sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 8; ctx.strokeStyle = '#2b1d1a'; ctx.fillStyle = '#ffffff';
      ctx.strokeText('GK', 256, 185); ctx.fillText('GK', 256, 185);
      const gkNum = String(number || '1');
      ctx.strokeText(gkNum, 0, 175); ctx.fillText(gkNum, 0, 175);
      ctx.strokeText(gkNum, 512, 175); ctx.fillText(gkNum, 512, 175);
    } else {
      const isJapan = uniformObj.id === 'u_japan';
      const isRainbow = isRainbowUniform(uniformObj);
      const isBlack = uniformObj.id === 'u_black';

      if (isRainbow) {
        const rg = ctx.createLinearGradient(0, 0, 512, 256);
        rg.addColorStop(0, '#fb7185');
        rg.addColorStop(0.25, '#facc15');
        rg.addColorStop(0.5, '#4ade80');
        rg.addColorStop(0.75, '#38bdf8');
        rg.addColorStop(1, '#a855f7');
        ctx.fillStyle = rg;
      } else {
        ctx.fillStyle = uniformObj.main;
      }
      ctx.fillRect(0, 0, 512, 256);

      // 襟ライン
      ctx.fillStyle = isJapan ? '#ef4444' : isBlack ? '#facc15' : '#ffffff';
      ctx.fillRect(0, 0, 512, 26);

      if (isJapan) {
        ctx.fillStyle = 'rgba(56, 189, 248, 0.35)';
        ctx.beginPath(); ctx.moveTo(160, 40); ctx.lineTo(240, 140); ctx.lineTo(180, 220); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(350, 50); ctx.lineTo(280, 150); ctx.lineTo(360, 210); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(298, 52, 46, 30);
        ctx.fillStyle = '#dc2626';
        ctx.beginPath(); ctx.arc(321, 67, 9.5, 0, Math.PI * 2); ctx.fill();
      } else if (isBlack) {
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = 12;
        ctx.beginPath(); ctx.moveTo(168, 52); ctx.lineTo(256, 108); ctx.lineTo(344, 52); ctx.stroke();
      } else {
        ctx.fillStyle = uniformObj.sub || '#ffffff';
        ctx.beginPath(); ctx.arc(315, 74, 16, 0, Math.PI * 2); ctx.fill();
      }

      // 正面の胸番号
      ctx.font = '900 76px sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 10;
      ctx.strokeStyle = '#1e293b';
      ctx.fillStyle = uniformObj.sub || '#ffffff';
      ctx.strokeText(String(number), 256, 194);
      ctx.fillText(String(number), 256, 194);

      // 背面の大きな背番号
      ctx.font = '900 104px sans-serif';
      ctx.lineWidth = 12;
      ctx.strokeText(String(number), 0, 184);
      ctx.fillText(String(number), 0, 184);
      ctx.strokeText(String(number), 512, 184);
      ctx.fillText(String(number), 512, 184);
    }

    return applySRGB(new T.CanvasTexture(c));
  }

  /** サッカーボール全6種のテクスチャ生成 */
  function makeBallTexture(ballInput) {
    const T = getTHREE();
    const ballObj = resolveBall(ballInput);
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 128;
    const ctx = c.getContext('2d');
    ctx.scale(0.5, 0.5);
    const t = ballObj.type || 'normal';

    if (t === 'star') {
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(0, 0, 512, 256);
      const drawStar = (cx, cy, r) => {
        ctx.fillStyle = '#f59e0b';
        ctx.strokeStyle = '#b45309';
        ctx.lineWidth = 5;
        ctx.beginPath();
        for (let i = 0; i < 10; i++) {
          const rad = i % 2 === 0 ? r : r * 0.45;
          const a = (Math.PI * i) / 5 - Math.PI / 2;
          ctx[i === 0 ? 'moveTo' : 'lineTo'](cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
        }
        ctx.closePath(); ctx.fill(); ctx.stroke();
      };
      drawStar(128, 128, 54); drawStar(384, 128, 54);
      drawStar(256, 56, 30); drawStar(256, 200, 30);
    } else if (t === 'fire') {
      const g = ctx.createLinearGradient(0, 0, 0, 256);
      g.addColorStop(0, '#fef08a');
      g.addColorStop(0.45, '#f97316');
      g.addColorStop(1, '#b91c1c');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 512, 256);
      ctx.fillStyle = '#fef08a';
      for (let i = 0; i < 8; i++) {
        const x = i * 64 + 32;
        ctx.beginPath();
        ctx.moveTo(x, 42);
        ctx.quadraticCurveTo(x + 26, 128, x, 214);
        ctx.quadraticCurveTo(x - 26, 128, x, 42);
        ctx.fill();
      }
    } else if (t === 'rainbow') {
      const g = ctx.createLinearGradient(0, 0, 512, 0);
      g.addColorStop(0, '#f43f5e');
      g.addColorStop(0.2, '#facc15');
      g.addColorStop(0.4, '#22c55e');
      g.addColorStop(0.6, '#38bdf8');
      g.addColorStop(0.8, '#a855f7');
      g.addColorStop(1, '#f43f5e');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 512, 256);
      ctx.strokeStyle = 'rgba(255,255,255,0.65)';
      ctx.lineWidth = 8;
      for (let y = 64; y < 256; y += 64) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(512, y); ctx.stroke();
      }
    } else if (t === 'gold') {
      const g = ctx.createLinearGradient(0, 0, 512, 256);
      g.addColorStop(0, '#fef08a');
      g.addColorStop(0.5, '#facc15');
      g.addColorStop(1, '#ca8a04');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 512, 256);
      ctx.strokeStyle = '#a16207';
      ctx.lineWidth = 6;
      for (let x = 64; x < 512; x += 128) {
        ctx.fillStyle = 'rgba(254, 249, 195, 0.7)';
        ctx.beginPath(); ctx.arc(x, 128, 34, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
    } else if (t === 'galaxy') {
      const g = ctx.createLinearGradient(0, 0, 512, 256);
      g.addColorStop(0, '#1e1b4b');
      g.addColorStop(0.5, '#4c1d95');
      g.addColorStop(1, '#0f172a');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 512, 256);
      ctx.strokeStyle = 'rgba(192, 132, 252, 0.6)';
      ctx.lineWidth = 14;
      ctx.beginPath(); ctx.moveTo(0, 180); ctx.bezierCurveTo(170, 60, 340, 210, 512, 90); ctx.stroke();
      const starColors = ['#fde047', '#38bdf8', '#f472b6', '#ffffff'];
      for (let i = 0; i < 42; i++) {
        ctx.fillStyle = starColors[i % starColors.length];
        ctx.beginPath();
        ctx.arc((i * 73) % 512, (i * 47 + 20) % 236, (i % 4) + 2, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // 王道白黒サッカーボール
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, 512, 256);
      const drawPent = (cx, cy, r) => {
        ctx.fillStyle = '#1e293b';
        ctx.beginPath();
        for (let i = 0; i < 5; i++) {
          const a = (Math.PI * 2 * i) / 5 - Math.PI / 2;
          ctx[i === 0 ? 'moveTo' : 'lineTo'](cx + Math.cos(a) * r, cy + Math.sin(a) * r);
        }
        ctx.closePath(); ctx.fill();
      };
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 4;
      const pts = [[64, 72], [192, 72], [320, 72], [448, 72], [128, 184], [256, 184], [384, 184], [0, 184], [512, 184]];
      pts.forEach(([x, y]) => {
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 64, y + 112); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 64, y + 112); ctx.stroke();
      });
      pts.forEach(([x, y]) => drawPent(x, y, 28));
      drawPent(256, 12, 26);
      drawPent(256, 244, 26);
    }

    return applySRGB(new T.CanvasTexture(c));
  }

  /** スタジアム大型電光ボード用テクスチャ（テキストを自由にカスタマイズ可能） */
  function makeScoreboardTexture(titleText = '★ SUPER STADIUM ★', subText = 'GO! GO! GOAL!!') {
    const T = getTHREE();
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 96;
    const ctx = c.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 256, 96);
    g.addColorStop(0, '#0f172a');
    g.addColorStop(0.5, '#1e3a8a');
    g.addColorStop(1, '#0f172a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 96);
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 6;
    ctx.strokeRect(5, 5, 246, 86);
    ctx.fillStyle = '#fde047';
    ctx.font = '900 22px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(titleText, 128, 36);
    ctx.fillStyle = '#38bdf8';
    ctx.font = '900 18px sans-serif';
    ctx.fillText(subText, 128, 66);
    return applySRGB(new T.CanvasTexture(c));
  }

  /* =========================================================================
     4. シーン・レンダラー・ライティング共通セットアップ
     ========================================================================= */

  /**
   * 3Dシーン・カメラ・レンダラー・トゥーン調3点ライティングを一括構築する
   * @param {HTMLCanvasElement} canvas 描画先キャンバス
   * @param {object} options
   *   - skyColor: 背景色（既定 '#5ec8f8'）
   *   - fogColor: フォグ色（既定 '#9cd9fb'）
   *   - fogNear / fogFar: フォグ開始・終了距離（既定 28 / 68）
   *   - mobileLightweight: モバイル端末で自動的に軽量化するか（既定 true）
   *   - width / height: 初期サイズ（省略時はキャンバス表示サイズまたは window サイズ）
   */
  function createSceneSetup(canvas, options = {}) {
    const T = getTHREE();
    const opts = {
      skyColor: '#5ec8f8',
      fogColor: '#9cd9fb',
      fogNear: 28,
      fogFar: 68,
      mobileLightweight: true,
      alpha: false,
      ...options
    };

    const isMobileGPU = opts.mobileLightweight && ((typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0) || (typeof window !== 'undefined' && window.innerWidth <= 1024));
    const width = opts.width || (canvas && canvas.clientWidth) || (typeof window !== 'undefined' ? window.innerWidth : 800);
    const height = Math.max(1, opts.height || (canvas && canvas.clientHeight) || (typeof window !== 'undefined' ? window.innerHeight : 600));

    const renderer = new T.WebGLRenderer({
      canvas,
      antialias: !isMobileGPU,
      alpha: opts.alpha,
      powerPreference: 'high-performance'
    });
    const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) ? window.devicePixelRatio : 1;
    renderer.setPixelRatio(isMobileGPU ? 1 : Math.min(dpr, 1.5));
    renderer.setSize(width, height, false);
    applyRendererSRGB(renderer);

    const scene = new T.Scene();
    if (!opts.alpha && opts.skyColor) {
      scene.background = new T.Color(opts.skyColor);
    }
    if (opts.fogColor) {
      scene.fog = new T.Fog(opts.fogColor, opts.fogNear, opts.fogFar);
    }

    const camera = new T.PerspectiveCamera(48, width / height, 0.1, 120);
    camera.position.set(0, 2.25, 6.6);
    camera.lookAt(0, 1.15, 0);

    // トゥーン調の明るく自然な3点ライティング
    const hemiLight = new T.HemisphereLight(0xffffff, 0xfff0dd, 0.86);
    const sunLight = new T.DirectionalLight(0xfffdf5, 0.88);
    sunLight.position.set(9, 18, 13);
    const rimLight = new T.DirectionalLight(0xe0f2fe, 0.32);
    rimLight.position.set(-8, 8, -10);
    scene.add(hemiLight, sunLight, rimLight);

    function resize(w, h) {
      const nw = w || (canvas && canvas.clientWidth) || (typeof window !== 'undefined' ? window.innerWidth : 800);
      const nh = Math.max(1, h || (canvas && canvas.clientHeight) || (typeof window !== 'undefined' ? window.innerHeight : 600));
      renderer.setSize(nw, nh, false);
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      return { width: nw, height: nh, isPortrait: (nw / nh) < 0.95 };
    }

    function dispose() {
      disposeObject(scene);
      renderer.dispose();
    }

    return {
      renderer,
      scene,
      camera,
      lights: { hemiLight, sunLight, rimLight },
      resize,
      dispose
    };
  }

  /** 用途別の推奨カメラ位置プリセットを返す（縦向き・横向き自動対応） */
  function getCameraPreset(presetName, aspect = 0.625) {
    const isPortrait = aspect < 0.95;
    const fov = isPortrait ? 52 : 44;
    const map = {
      home:      { pos: [0, 2.25, isPortrait ? 6.6 : 5.6],                 look: [0, 1.15, 0] },
      pass:      { pos: [0, isPortrait ? 5.4 : 4.6, isPortrait ? 10.3 : 8.8], look: [0, 0.95, -0.7] },
      dribble:   { pos: [0, isPortrait ? 5.5 : 4.7, isPortrait ? 10.3 : 8.8], look: [0, 0.85, -0.7] },
      shoot:     { pos: [0, isPortrait ? 4.75 : 4.10, isPortrait ? 10.6 : 9.0], look: [0, 1.45, -2.5] },
      lifting:   { pos: [0, 2.55, isPortrait ? 7.6 : 6.4],                 look: [0, 1.95, 0] },
      heading:   { pos: [isPortrait ? -1.45 : -1.8, isPortrait ? 4.55 : 3.85, isPortrait ? 11.6 : 9.8], look: [0.1, 2.0, -1.5] },
      throwin:   { pos: [0, isPortrait ? 5.4 : 4.6, isPortrait ? 10.3 : 8.8], look: [0, 0.95, -0.7] },
      pk:        { pos: [0, isPortrait ? 3.0 : 2.6, isPortrait ? 9.3 : 8.0],  look: [0, 1.55, -3.8] },
      stadium:   { pos: [0, isPortrait ? 5.2 : 4.4, isPortrait ? 11.8 : 9.8], look: [0, 2.4, -8.5] }
    };
    const p = map[presetName] || map.home;
    return { fov, pos: p.pos, look: p.look };
  }

  /* =========================================================================
     5. 3Dモデルビルダー群（すべての3Dオブジェクト）
     ========================================================================= */

  /**
   * 3Dちびキャラ選手／キーパーを生成（2.2頭身・関節アニメーション対応）
   * @param {object} options
   *   - uniform: ユニフォームID文字列（例 'u_japan'）またはオブジェクト
   *   - spike: スパイクID文字列（例 's_gold'）またはオブジェクト
   *   - number: 背番号（既定 '10' / キーパー時 '1'）
   *   - variant: 見た目バリエーション 0〜3（0・1: アホ毛、2: ヘアバンド、3: ショート、瞳＆髪色も変化）
   *   - isKeeper: キーパーモード（後ろかぶりキャップ＆GKグローブ＆専用ユニフォーム）
   */
  function createCharacter(options = {}) {
    const T = getTHREE();
    const isKeeper = Boolean(options.isKeeper);
    const uniformObj = resolveUniform(options.uniform);
    const spikeObj = resolveSpike(options.spike);
    const number = options.number !== undefined ? String(options.number) : (isKeeper ? '1' : '10');
    const variant = options.variant || 0;

    const toonGradMap = getSharedToonGradient();
    const shadowTex = getSharedShadowTexture();

    const root = new T.Group();
    root.name = isKeeper ? 'SoccerKeeper' : `SoccerPlayer_${number}`;

    // 地面のソフト丸影
    const shadow = new T.Mesh(
      new T.PlaneGeometry(1.5, 1.5),
      new T.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.02;
    root.add(shadow);

    const bodyRoot = new T.Group();
    root.add(bodyRoot);

    const skinMat = makeToonMaterial('#ffe0bd');
    const hairColors = ['#5c3a21', '#854d27', '#263447', '#b45a20'];
    const hairMat = makeToonMaterial(isKeeper ? '#1e293b' : hairColors[Math.abs(variant) % hairColors.length]);
    const shortsColor = isKeeper ? '#1e293b' : (uniformObj.shorts || '#1e3a8a');
    const shortsMat = makeToonMaterial(shortsColor);
    const mainFlatColor = isKeeper ? '#1e293b' : (isRainbowUniform(uniformObj) ? '#38bdf8' : uniformObj.main);
    const sockMat = makeToonMaterial(mainFlatColor);
    const spikeMat = makeToonMaterial(isKeeper ? '#f97316' : (spikeObj.color || '#f8fafc'));
    const spikeAccentMat = makeToonMaterial(isKeeper ? '#fef08a' : (spikeObj.accent || '#334155'));

    // 胴体（ユニフォームテクスチャ）
    const uniformTex = makeUniformTexture(uniformObj, number, isKeeper);
    const torsoMat = new T.MeshToonMaterial({ map: uniformTex, gradientMap: toonGradMap });
    const torsoGeo = new T.CylinderGeometry(0.35, 0.44, 0.64, 16, 1, false, Math.PI, Math.PI * 2);
    const torso = new T.Mesh(torsoGeo, torsoMat);
    torso.position.y = 0.98;
    bodyRoot.add(torso);

    // パンツ
    const shorts = new T.Mesh(new T.CylinderGeometry(0.38, 0.41, 0.28, 14), shortsMat);
    shorts.position.y = 0.56;
    bodyRoot.add(shorts);

    // 頭グループ（首ピボット）
    const headGroup = new T.Group();
    headGroup.position.y = 1.66;
    bodyRoot.add(headGroup);

    // 丸顔（正面 +Z にアニメ顔）
    const faceTex = makeFaceTexture(variant, isKeeper);
    const headGeo = new T.SphereGeometry(0.56, 18, 14, -Math.PI / 2, Math.PI * 2);
    const headMesh = new T.Mesh(headGeo, new T.MeshToonMaterial({ map: faceTex, gradientMap: toonGradMap }));
    headGroup.add(headMesh);

    // 左右の耳
    const earGeo = new T.SphereGeometry(0.12, 8, 6);
    [-0.53, 0.53].forEach(ex => {
      const ear = new T.Mesh(earGeo, skinMat);
      ear.position.set(ex, -0.02, -0.02);
      headGroup.add(ear);
    });

    // 立体ヘア / キーパーキャップ
    if (isKeeper) {
      const capDome = new T.Mesh(
        new T.SphereGeometry(0.585, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.53),
        makeToonMaterial('#1e293b')
      );
      capDome.position.y = 0.05;
      headGroup.add(capDome);

      const brim = new T.Mesh(new T.BoxGeometry(0.56, 0.07, 0.34), makeToonMaterial('#ef4444'));
      brim.position.set(0, 0.12, -0.52);
      brim.rotation.x = 0.16;
      headGroup.add(brim);

      const badge = new T.Mesh(new T.SphereGeometry(0.09, 8, 6), makeToonMaterial('#facc15'));
      badge.position.set(0, 0.32, 0.50);
      badge.scale.set(1, 1, 0.4);
      headGroup.add(badge);

      const kBangGeo = new T.ConeGeometry(0.12, 0.24, 6);
      [-0.22, 0, 0.22].forEach((bx, i) => {
        const bang = new T.Mesh(kBangGeo, hairMat);
        bang.position.set(bx, 0.16, 0.49);
        bang.rotation.x = Math.PI - 0.3;
        bang.rotation.z = (i - 1) * -0.15;
        headGroup.add(bang);
      });
    } else {
      const hairCap = new T.Mesh(
        new T.SphereGeometry(0.60, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.56),
        hairMat
      );
      hairCap.position.set(0, 0.05, -0.04);
      hairCap.rotation.x = -0.24;
      headGroup.add(hairCap);

      const hairBack = new T.Mesh(new T.SphereGeometry(0.56, 14, 10), hairMat);
      hairBack.position.set(0, -0.02, -0.15);
      headGroup.add(hairBack);

      const tuftGeo = new T.SphereGeometry(1, 8, 6);
      const bangs = [
        { x: -0.34, y: 0.27, z: 0.44, rz: 0.35, sx: 0.14, sy: 0.19, sz: 0.10 },
        { x: -0.14, y: 0.32, z: 0.51, rz: 0.12, sx: 0.15, sy: 0.20, sz: 0.10 },
        { x:  0.12, y: 0.32, z: 0.51, rz: -0.12, sx: 0.15, sy: 0.20, sz: 0.10 },
        { x:  0.34, y: 0.27, z: 0.44, rz: -0.35, sx: 0.14, sy: 0.19, sz: 0.10 }
      ];
      bangs.forEach(b => {
        const tuft = new T.Mesh(tuftGeo, hairMat);
        tuft.scale.set(b.sx, b.sy, b.sz);
        tuft.position.set(b.x, b.y, b.z);
        tuft.rotation.set(0.22, 0, b.rz);
        headGroup.add(tuft);
      });

      // アホ毛（variant 0 / 1）
      if (variant === 0 || variant === 1) {
        const spike1 = new T.Mesh(new T.ConeGeometry(0.095, 0.28, 6), hairMat);
        spike1.position.set(0.06, 0.66, 0.04);
        spike1.rotation.z = -0.28;
        headGroup.add(spike1);
        const spike2 = new T.Mesh(new T.ConeGeometry(0.075, 0.22, 6), hairMat);
        spike2.position.set(-0.08, 0.64, 0.06);
        spike2.rotation.z = 0.3;
        headGroup.add(spike2);
      }
      // スポーツヘアバンド（variant 2）
      if (variant === 2) {
        const band = new T.Mesh(new T.TorusGeometry(0.57, 0.055, 6, 18), makeToonMaterial('#facc15'));
        band.position.set(0, 0.24, 0.0);
        band.rotation.x = Math.PI / 2 + 0.12;
        headGroup.add(band);
      }
    }

    // 左右の腕（肩ピボット）
    const sleeveColor = isKeeper ? '#f97316' : (isRainbowUniform(uniformObj) ? '#38bdf8' : uniformObj.main);
    const sleeveMat = makeToonMaterial(sleeveColor);
    const gloveMat = makeToonMaterial('#fde047');
    const sleeveGeo = new T.CylinderGeometry(0.12, 0.13, 0.24, 8);
    const lowerArmGeo = new T.CylinderGeometry(0.095, 0.095, 0.30, 8);
    const handGeo = new T.SphereGeometry(0.115, 8, 6);
    const gloveGeo = new T.SphereGeometry(0.20, 10, 8);

    function buildArm(side) {
      const pivot = new T.Group();
      pivot.position.set(side * 0.42, 1.18, 0);
      const sleeve = new T.Mesh(sleeveGeo, sleeveMat);
      sleeve.position.y = -0.10;
      pivot.add(sleeve);
      const lower = new T.Mesh(lowerArmGeo, isKeeper ? sleeveMat : skinMat);
      lower.position.y = -0.32;
      pivot.add(lower);
      if (isKeeper) {
        const glove = new T.Mesh(gloveGeo, gloveMat);
        glove.scale.set(1.05, 1.18, 0.65);
        glove.position.set(0, -0.56, 0.04);
        pivot.add(glove);
      } else {
        const hand = new T.Mesh(handGeo, skinMat);
        hand.position.y = -0.48;
        pivot.add(hand);
      }
      pivot.rotation.z = side * (isKeeper ? 0.95 : 0.36);
      return pivot;
    }
    const leftArm = buildArm(-1);
    const rightArm = buildArm(1);
    bodyRoot.add(leftArm, rightArm);

    // 左右の脚（股関節ピボット）
    const thighGeo = new T.CylinderGeometry(0.11, 0.10, 0.22, 8);
    const sockGeo = new T.CylinderGeometry(0.105, 0.10, 0.24, 8);
    const shoeGeo = new T.BoxGeometry(0.23, 0.14, 0.40);
    const soleGeo = new T.BoxGeometry(0.24, 0.045, 0.42);
    const whiteMat = makeToonMaterial('#ffffff');

    function buildLeg(side) {
      const pivot = new T.Group();
      pivot.position.set(side * 0.20, 0.52, 0);
      const thigh = new T.Mesh(thighGeo, skinMat);
      thigh.position.y = -0.11;
      pivot.add(thigh);
      const sock = new T.Mesh(sockGeo, sockMat);
      sock.position.y = -0.32;
      pivot.add(sock);
      const shoe = new T.Mesh(shoeGeo, spikeMat);
      shoe.position.set(0, -0.46, 0.10);
      pivot.add(shoe);
      const sole = new T.Mesh(soleGeo, whiteMat);
      sole.position.set(0, -0.52, 0.10);
      pivot.add(sole);
      return { pivot, sock, shoe };
    }
    const leftLeg = buildLeg(-1);
    const rightLeg = buildLeg(1);
    bodyRoot.add(leftLeg.pivot, rightLeg.pivot);

    const ch = {
      root, shadow, bodyRoot, headGroup, torso, shorts,
      leftArm, rightArm, leftLeg, rightLeg,
      sleeveMat, sockMat, spikeMat, spikeAccentMat, shortsMat, torsoMat,
      isKeeper, variant, number,
      uniform: uniformObj,
      spike: spikeObj,
      // 組み込みポーズアニメーション用の簡易ステート
      action: { type: isKeeper ? 'keeperIdle' : 'idle', t: 0, dur: 0.7, loop: true, dir: 1, jumpH: 0.55, diveDir: 1 }
    };

    ch.setEquipment = function (eqOpts) {
      return applyEquipment(ch, eqOpts);
    };
    ch.resetPose = function () {
      return resetCharacterPose(ch);
    };
    ch.playAction = function (type, actOpts = {}) {
      const action = {
        type,
        t: 0,
        dur: actOpts.dur || (type === 'keeperDive' ? 0.45 : 0.7),
        loop: actOpts.loop !== undefined ? actOpts.loop : (type === 'idle' || type === 'wave' || type === 'run' || type === 'throwReady' || type === 'keeperIdle'),
        dir: actOpts.dir || 1,
        jumpH: actOpts.jumpH !== undefined ? actOpts.jumpH : 0.65,
        diveDir: actOpts.diveDir || 1,
        holdDur: actOpts.holdDur !== undefined ? actOpts.holdDur : 0.16,
        landDur: actOpts.landDur !== undefined ? actOpts.landDur : 0.30
      };
      if (type === 'keeperDive') {
        // hitX / hitY が指定された場合は両手グローブがぴったり接触する姿勢を逆算（従来の diveDir 指定も互換対応）
        const hitX = actOpts.hitX !== undefined ? actOpts.hitX : (action.diveDir * 2.15);
        const hitY = actOpts.hitY !== undefined ? actOpts.hitY : 1.55;
        const pose = computeKeeperDivePose(hitX, hitY, actOpts);
        action.startX = actOpts.startX !== undefined ? actOpts.startX : ch.bodyRoot.position.x;
        action.targetX = pose.targetX - (actOpts.rootBaseX !== undefined ? actOpts.rootBaseX : 0);
        action.targetY = pose.targetY;
        action.tiltZ = pose.tiltZ;
        action.useWorldRootX = Boolean(actOpts.useWorldRootX);
        if (action.useWorldRootX) {
          action.startX = actOpts.startX !== undefined ? actOpts.startX : ch.root.position.x;
          action.targetX = pose.targetX;
        }
      }
      ch.action = action;
      if (type !== 'keeperDive') resetCharacterPose(ch);
      return ch;
    };
    ch.snapKeeperDivePeak = function () {
      return snapKeeperDivePeak(ch);
    };
    ch.update = function (dt, clockTime = 0) {
      return updateCharacterPose(ch, dt, clockTime);
    };

    return ch;
  }

  /** キャラクターのユニフォーム・スパイク・背番号をリアルタイム更新 */
  function applyEquipment(ch, options = {}) {
    if (!ch) return ch;
    const isKeeper = options.isKeeper !== undefined ? Boolean(options.isKeeper) : ch.isKeeper;
    const uniformObj = options.uniform !== undefined ? resolveUniform(options.uniform) : ch.uniform;
    const spikeObj = options.spike !== undefined ? resolveSpike(options.spike) : ch.spike;
    const number = options.number !== undefined ? String(options.number) : ch.number;

    const newTex = makeUniformTexture(uniformObj, number, isKeeper);
    if (ch.torsoMat.map) ch.torsoMat.map.dispose();
    ch.torsoMat.map = newTex;
    ch.torsoMat.needsUpdate = true;

    if (!isKeeper) {
      const mainCol = isRainbowUniform(uniformObj) ? '#38bdf8' : uniformObj.main;
      ch.sleeveMat.color.set(mainCol);
      ch.sockMat.color.set(mainCol);
      ch.shortsMat.color.set(uniformObj.shorts || '#1e3a8a');
      ch.spikeMat.color.set(spikeObj.color || '#f8fafc');
      ch.spikeAccentMat.color.set(spikeObj.accent || '#334155');
    }
    ch.uniform = uniformObj;
    ch.spike = spikeObj;
    ch.number = number;
    ch.isKeeper = isKeeper;
    return ch;
  }

  /** キャラクターの関節ポーズを初期状態に戻す */
  function resetCharacterPose(ch) {
    if (!ch) return;
    ch.bodyRoot.position.set(0, 0, 0);
    ch.bodyRoot.rotation.set(0, 0, 0);
    ch.headGroup.rotation.set(0, 0, 0);
    ch.leftLeg.pivot.rotation.set(0, 0, 0);
    ch.rightLeg.pivot.rotation.set(0, 0, 0);
    const armRest = ch.isKeeper ? 1.15 : 0.36;
    ch.leftArm.rotation.set(0, 0, -armRest);
    ch.rightArm.rotation.set(0, 0, armRest);
    ch.leftArm.scale.set(1, 1, 1);
    ch.rightArm.scale.set(1, 1, 1);
    updateCharacterShadow(ch);
  }

  /**
   * キーパーの伸ばした両手グローブ中心が目標点 (hitX, hitY) にぴったり接触するダイブ姿勢を逆算する
   * @param {number} hitX ボール着弾 X 座標
   * @param {number} hitY ボール着弾 Y 座標
   * @returns {{ targetX: number, targetY: number, tiltZ: number, gloveCenterY: number }}
   */
  function computeKeeperDivePose(hitX, hitY) {
    // ダイブ時は両腕を頭上へ伸ばしてボール幅へ寄せる（armSY=1.68, armZ=3.22 → 両グローブ中心は bodyRoot ローカル y≈2.08）
    const gloveCenterY = 2.08;
    let tiltZ = 0;
    if (Math.abs(hitX) >= 0.25) {
      const isLeft = hitX < 0;
      const absTilt = hitY >= 2.0 ? 0.72 : (hitY >= 1.3 ? 0.96 : 1.24);
      tiltZ = isLeft ? absTilt : -absTilt;
    }
    const c = Math.cos(tiltZ);
    const s = Math.sin(tiltZ);
    const rotX = -gloveCenterY * s;
    const rotY = gloveCenterY * c;

    const targetX = hitX - rotX;
    const targetY = Math.max(0.06, Math.max(0.45, hitY) - rotY);
    return { targetX, targetY, tiltZ, gloveCenterY };
  }

  /** セーブ瞬間にキーパーを確実に接触ピーク姿勢へ同期（フレーム落ち時のズレ防止） */
  function snapKeeperDivePeak(ch) {
    if (!ch || !ch.action || ch.action.type !== 'keeperDive') return ch;
    const a = ch.action;
    a.t = Math.max(a.t, a.dur);
    if (a.useWorldRootX) ch.root.position.x = a.targetX;
    else ch.bodyRoot.position.x = a.targetX;
    ch.bodyRoot.position.y = a.targetY;
    ch.bodyRoot.rotation.z = a.tiltZ;
    ch.leftArm.rotation.set(-0.38, 0, -3.22);
    ch.rightArm.rotation.set(-0.38, 0, 3.22);
    ch.leftArm.scale.set(1.12, 1.68, 1.12);
    ch.rightArm.scale.set(1.12, 1.68, 1.12);
    updateCharacterShadow(ch);
    return ch;
  }

  /** キャラクターのジャンプ高さに合わせて足元丸影を自動伸縮 */
  function updateCharacterShadow(ch) {
    if (!ch || !ch.shadow) return;
    const y = Math.max(0, ch.bodyRoot.position.y);
    const sc = Math.max(0.45, 1.0 - y * 0.25);
    ch.shadow.scale.setScalar(sc);
    ch.shadow.material.opacity = Math.max(0.25, 1.0 - y * 0.25);
  }

  /**
   * キャラクターの組み込みモーションを1フレーム進める
   * 対応アクション: idle, wave, run, kick, happy, liftKick, headJump,
   *                throwReady, throwMotion, keeperIdle, keeperDive, shake, bump
   */
  function updateCharacterPose(ch, dt, clockTime = 0) {
    if (!ch || !ch.action) return;
    const a = ch.action;
    const type = a.type;

    if (type === 'idle') {
      const breath = Math.sin(clockTime * 3.4);
      ch.bodyRoot.position.y = Math.abs(breath) * 0.06;
      ch.headGroup.rotation.z = Math.sin(clockTime * 1.9) * 0.06;
      ch.leftArm.rotation.set(0, 0, -0.36 - breath * 0.06);
      ch.rightArm.rotation.set(0, 0, 0.36 + breath * 0.06);
      ch.leftLeg.pivot.rotation.x = 0;
      ch.rightLeg.pivot.rotation.x = 0;
      ch.bodyRoot.rotation.set(0, 0, 0);
    } else if (type === 'wave') {
      const phase = clockTime * 3.4;
      ch.bodyRoot.position.y = Math.abs(Math.sin(phase)) * 0.08;
      ch.rightArm.rotation.set(0, 0, 2.1 + Math.sin(phase * 2.2) * 0.35);
      ch.leftArm.rotation.set(0, 0, -0.45);
      ch.leftLeg.pivot.rotation.x = 0;
      ch.rightLeg.pivot.rotation.x = 0;
    } else if (type === 'run') {
      const stride = Math.sin(clockTime * 18);
      ch.leftLeg.pivot.rotation.x = stride * 0.9;
      ch.rightLeg.pivot.rotation.x = -stride * 0.9;
      ch.leftArm.rotation.set(-stride * 0.8, 0, -0.36);
      ch.rightArm.rotation.set(stride * 0.8, 0, 0.36);
      ch.bodyRoot.position.y = Math.abs(stride) * 0.18;
      ch.bodyRoot.rotation.set(0.14, 0, 0);
    } else if (type === 'keeperIdle') {
      const sway = Math.sin(clockTime * 3.8);
      ch.bodyRoot.position.x = sway * 0.32;
      ch.bodyRoot.position.y = Math.abs(Math.cos(clockTime * 3.8)) * 0.14;
      ch.bodyRoot.rotation.set(0, 0, -sway * 0.07);
      ch.leftArm.rotation.set(0, 0, -1.15 - Math.sin(clockTime * 7.6) * 0.12);
      ch.rightArm.rotation.set(0, 0, 1.15 + Math.sin(clockTime * 7.6) * 0.12);
      ch.leftArm.scale.set(1, 1, 1);
      ch.rightArm.scale.set(1, 1, 1);
    } else if (type === 'keeperDive') {
      // ボール着弾（dur）で最高到達点・伸ばし両手ピークに到達 → 一瞬保持 → 自然に着地
      a.t += dt;
      const dur = Math.max(0.05, a.dur || 0.45);
      const holdDur = a.holdDur !== undefined ? a.holdDur : 0.16;
      const landDur = a.landDur !== undefined ? a.landDur : 0.30;
      const totalDur = dur + holdDur + landDur;
      const sx = a.startX || 0;
      const tx = a.targetX !== undefined ? a.targetX : (a.diveDir || 1) * 1.4;
      const ty = a.targetY !== undefined ? a.targetY : 0.65;
      const tz = a.tiltZ !== undefined ? a.tiltZ : -(a.diveDir || 1) * 0.96;

      if (a.t <= dur) {
        const p = Math.min(1, a.t / dur);
        const ease = 1 - Math.pow(1 - p, 2.2);
        const curX = sx + (tx - sx) * ease;
        if (a.useWorldRootX) ch.root.position.x = curX;
        else ch.bodyRoot.position.x = curX;
        ch.bodyRoot.position.y = ty * Math.sin(p * Math.PI * 0.5);
        ch.bodyRoot.rotation.z = tz * ease;
        const armZ = 1.15 + (3.22 - 1.15) * ease;
        const armX = -0.38 * ease;
        const armSY = 1 + 0.68 * ease;
        const armSXZ = 1 + 0.12 * ease;
        ch.leftArm.rotation.set(armX, 0, -armZ);
        ch.rightArm.rotation.set(armX, 0, armZ);
        ch.leftArm.scale.set(armSXZ, armSY, armSXZ);
        ch.rightArm.scale.set(armSXZ, armSY, armSXZ);
      } else {
        const after = a.t - dur;
        const landP = after <= holdDur ? 0 : Math.min(1, (after - holdDur) / Math.max(0.05, landDur));
        const dropEase = landP * landP;
        if (a.useWorldRootX) ch.root.position.x = tx;
        else ch.bodyRoot.position.x = tx;
        ch.bodyRoot.position.y = ty * (1 - dropEase);
        ch.bodyRoot.rotation.z = tz;
        const armSY = 1.68 - 0.68 * dropEase;
        const armSXZ = 1.12 - 0.12 * dropEase;
        ch.leftArm.rotation.set(-0.38 * (1 - dropEase), 0, -3.22);
        ch.rightArm.rotation.set(-0.38 * (1 - dropEase), 0, 3.22);
        ch.leftArm.scale.set(armSXZ, armSY, armSXZ);
        ch.rightArm.scale.set(armSXZ, armSY, armSXZ);
      }

      if (a.t >= totalDur) {
        if (a.loop) {
          a.t = 0;
        } else {
          a.type = ch.isKeeper ? 'keeperIdle' : 'idle';
          a.t = 0;
          a.loop = true;
          resetCharacterPose(ch);
        }
      }
    } else if (type === 'throwReady') {
      const breath = Math.sin(clockTime * 3.0);
      ch.bodyRoot.position.y = Math.abs(breath) * 0.05;
      ch.bodyRoot.rotation.set(-0.08, 0, 0);
      ch.headGroup.rotation.set(0, 0, 0);
      ch.leftArm.rotation.set(0, 0, -2.75);
      ch.rightArm.rotation.set(0, 0, 2.75);
      ch.leftLeg.pivot.rotation.x = -0.15;
      ch.rightLeg.pivot.rotation.x = 0.15;
    } else {
      // タイムライン型モーション
      a.t += dt;
      let p = a.t / Math.max(0.05, a.dur);
      if (p >= 1) {
        if (a.loop) {
          a.t %= a.dur;
          p = a.t / a.dur;
        } else {
          p = 1;
        }
      }

      if (type === 'kick') {
        if (p < 0.35) {
          const k = p / 0.35;
          ch.rightLeg.pivot.rotation.x = 0.95 * k;
          ch.bodyRoot.rotation.x = -0.15 * k;
        } else {
          const k = (p - 0.35) / 0.65;
          const swing = Math.sin(k * Math.PI);
          ch.rightLeg.pivot.rotation.x = -1.25 * swing;
          ch.bodyRoot.position.y = swing * 0.25;
          ch.leftArm.rotation.z = -0.95 * swing - 0.36;
          ch.rightArm.rotation.z = 0.95 * swing + 0.36;
        }
      } else if (type === 'happy') {
        const bounce = Math.abs(Math.sin(p * Math.PI * 2));
        ch.bodyRoot.position.y = bounce * 0.85;
        ch.leftArm.rotation.z = -2.45;
        ch.rightArm.rotation.z = 2.45;
        ch.headGroup.rotation.z = Math.sin(p * Math.PI * 4) * 0.12;
      } else if (type === 'liftKick') {
        const arc = Math.sin(p * Math.PI);
        ch.bodyRoot.position.y = arc * (a.jumpH || 0.65);
        ch.bodyRoot.rotation.z = (a.dir || 1) * 0.18 * arc;
        if ((a.dir || 1) > 0) {
          ch.rightLeg.pivot.rotation.x = -1.35 * arc;
          ch.leftLeg.pivot.rotation.x = 0.25 * arc;
        } else {
          ch.leftLeg.pivot.rotation.x = -1.35 * arc;
          ch.rightLeg.pivot.rotation.x = 0.25 * arc;
        }
        ch.leftArm.rotation.z = -0.85 * arc - 0.36;
        ch.rightArm.rotation.z = 0.85 * arc + 0.36;
      } else if (type === 'headJump') {
        const arc = Math.sin(p * Math.PI);
        ch.bodyRoot.position.y = arc * 1.18;
        ch.bodyRoot.rotation.x = arc * 0.28;
        ch.headGroup.rotation.x = arc * 0.55;
        ch.leftArm.rotation.z = -1.35 * arc - 0.36;
        ch.rightArm.rotation.z = 1.35 * arc + 0.36;
        ch.leftLeg.pivot.rotation.x = 0.45 * arc;
        ch.rightLeg.pivot.rotation.x = -0.35 * arc;
      } else if (type === 'throwMotion') {
        const swing = Math.sin(Math.min(1, p * 1.35) * Math.PI * 0.5);
        ch.bodyRoot.rotation.x = -0.18 + swing * 0.48;
        ch.bodyRoot.position.y = Math.sin(p * Math.PI) * 0.14;
        ch.leftArm.rotation.set(-swing * 1.45, 0, -2.75 + swing * 2.15);
        ch.rightArm.rotation.set(-swing * 1.45, 0, 2.75 - swing * 2.15);
      } else if (type === 'shake') {
        ch.headGroup.rotation.y = Math.sin(p * Math.PI * 4) * 0.45;
      } else if (type === 'bump') {
        ch.bodyRoot.rotation.x = -Math.sin(p * Math.PI) * 0.35;
        ch.bodyRoot.position.y = Math.sin(p * Math.PI) * 0.25;
      }

      if (p >= 1 && !a.loop) {
        a.type = ch.isKeeper ? 'keeperIdle' : 'idle';
        a.t = 0;
        a.loop = true;
        resetCharacterPose(ch);
      }
    }

    updateCharacterShadow(ch);
  }

  /**
   * 3Dサッカーボール生成（6種デザイン＋丸影＋ギャラクシーリング＋ファイアオーラ＋必殺2重リング内蔵）
   * scene.add(ball.root) するだけで本体と地面影の両方が配置されます。
   */
  function createBall(options = {}) {
    const T = getTHREE();
    const ballPreset = resolveBall(options.ball || options.type);
    const radius = options.radius || 0.36;
    const toonGradMap = getSharedToonGradient();
    const shadowTex = getSharedShadowTexture();

    // root が「ボール本体グループ」と「地面影」の両方を保持
    const root = new T.Group();
    root.name = 'SoccerBallRoot';

    const shadow = new T.Mesh(
      new T.PlaneGeometry(0.95, 0.95),
      new T.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.025;
    root.add(shadow);

    const group = new T.Group();
    group.position.set(0, radius, 0);
    root.add(group);

    const meshMat = new T.MeshToonMaterial({
      map: makeBallTexture(ballPreset),
      gradientMap: toonGradMap
    });
    const mesh = new T.Mesh(new T.SphereGeometry(radius, 16, 12), meshMat);
    group.add(mesh);

    // ギャラクシーリング
    const galaxyRing = new T.Mesh(
      new T.TorusGeometry(radius * 1.44, 0.045, 6, 20),
      new T.MeshBasicMaterial({ color: '#e879f9', transparent: true, opacity: 0.78 })
    );
    galaxyRing.rotation.set(1.2, 0.3, 0);
    galaxyRing.visible = false;
    group.add(galaxyRing);

    // ファイアオーラ
    const fireAura = new T.Mesh(
      new T.SphereGeometry(radius * 1.25, 12, 8),
      new T.MeshBasicMaterial({ color: '#f97316', transparent: true, opacity: 0.32 })
    );
    fireAura.visible = false;
    group.add(fireAura);

    // ぴったり発光
    const perfectGlow = new T.Mesh(
      new T.SphereGeometry(radius * 1.36, 12, 8),
      new T.MeshBasicMaterial({ color: '#fde047', transparent: true, opacity: 0.42 })
    );
    perfectGlow.visible = false;
    group.add(perfectGlow);

    // 必殺技用：ハロー＆2重エネルギーリング
    const specialHalo = new T.Mesh(
      new T.SphereGeometry(radius * 1.56, 12, 8),
      new T.MeshBasicMaterial({ color: '#f97316', transparent: true, opacity: 0.52 })
    );
    specialHalo.visible = false;
    group.add(specialHalo);

    const specialRing1 = new T.Mesh(
      new T.TorusGeometry(radius * 1.72, 0.07, 6, 20),
      new T.MeshBasicMaterial({ color: '#fde047', transparent: true, opacity: 0.94 })
    );
    specialRing1.visible = false;
    group.add(specialRing1);

    const specialRing2 = new T.Mesh(
      new T.TorusGeometry(radius * 2.16, 0.055, 6, 20),
      new T.MeshBasicMaterial({ color: '#ef4444', transparent: true, opacity: 0.86 })
    );
    specialRing2.rotation.set(Math.PI / 3, 0.6, 0);
    specialRing2.visible = false;
    group.add(specialRing2);

    const b = {
      root, group, mesh, meshMat, shadow, radius,
      galaxyRing, fireAura, perfectGlow, specialHalo, specialRing1, specialRing2,
      preset: ballPreset,
      specialKind: null,
      specialTimer: 0,
      specialPersistent: false
    };

    b.setAppearance = function (presetInput) {
      return applyBallAppearance(b, presetInput);
    };
    b.setPosition = function (x, y, z) {
      b.group.position.set(x, y, z);
      syncBallShadow(b);
      return b;
    };
    b.setSpecialAura = function (kind = 'shoot', duration = 1.65) {
      return triggerBallSpecialAura(b, kind, duration);
    };
    b.clearSpecialAura = function () {
      b.specialTimer = 0;
      b.specialPersistent = false;
      b.specialKind = null;
      resetBallVisuals(b);
      return b;
    };
    b.update = function (dt, clockTime = 0, particlePool = null) {
      return updateBallEffects(b, dt, clockTime, particlePool);
    };

    applyBallAppearance(b, ballPreset);
    syncBallShadow(b);
    return b;
  }

  /** ボールのデザイン（6種）を切り替え */
  function applyBallAppearance(ballObj, presetInput) {
    if (!ballObj) return ballObj;
    const preset = resolveBall(presetInput);
    const newTex = makeBallTexture(preset);
    if (ballObj.meshMat.map) ballObj.meshMat.map.dispose();
    ballObj.meshMat.map = newTex;
    ballObj.meshMat.needsUpdate = true;
    ballObj.preset = preset;
    ballObj.galaxyRing.visible = preset.type === 'galaxy';
    if (!ballObj.specialPersistent && ballObj.specialTimer <= 0) {
      ballObj.fireAura.visible = preset.type === 'fire';
    }
    return ballObj;
  }

  function resetBallVisuals(ballObj) {
    if (!ballObj) return;
    ballObj.fireAura.visible = ballObj.preset && ballObj.preset.type === 'fire';
    ballObj.fireAura.scale.setScalar(1);
    ballObj.fireAura.material.opacity = 0.32;
    ballObj.perfectGlow.visible = false;
    ballObj.perfectGlow.scale.setScalar(1);
    ballObj.specialHalo.visible = false;
    ballObj.specialRing1.visible = false;
    ballObj.specialRing2.visible = false;
    ballObj.mesh.scale.setScalar(1);
  }

  /** 必殺技ボールエフェクトを発動（duration に Infinity を渡すと常時点灯） */
  function triggerBallSpecialAura(ballObj, kind = 'shoot', duration = 1.65) {
    if (!ballObj) return ballObj;
    const pal = SPECIAL_PALETTES[kind] || SPECIAL_PALETTES.shoot;
    ballObj.specialKind = kind;
    ballObj.specialPersistent = (duration === Infinity || duration < 0);
    ballObj.specialTimer = ballObj.specialPersistent ? 1 : duration;

    ballObj.specialRing1.material.color.set(pal.r1);
    ballObj.specialRing2.material.color.set(pal.r2);
    ballObj.specialHalo.material.color.set(pal.halo);
    ballObj.specialHalo.visible = true;
    ballObj.specialRing1.visible = true;
    ballObj.specialRing2.visible = true;
    ballObj.fireAura.visible = true;
    ballObj.fireAura.material.opacity = 0.56;
    ballObj.perfectGlow.visible = true;
    ballObj.mesh.scale.setScalar(1.16);
    return ballObj;
  }

  /** ボールの地面丸影を現在位置＆高さに合わせて更新 */
  function syncBallShadow(ballObj) {
    if (!ballObj || !ballObj.shadow) return;
    const pos = ballObj.group.position;
    ballObj.shadow.position.set(pos.x, 0.025, pos.z);
    const h = Math.max(0, pos.y - ballObj.radius);
    const sc = Math.max(0.32, 1.0 - h * 0.16);
    ballObj.shadow.scale.setScalar(sc);
    ballObj.shadow.material.opacity = Math.max(0.22, 1.0 - h * 0.18);
  }

  /** ボールのオーラ回転・必殺リング・丸影追従を毎フレーム更新 */
  function updateBallEffects(ballObj, dt, clockTime = 0, particlePool = null) {
    if (!ballObj || !ballObj.root.visible) return;
    if (ballObj.galaxyRing.visible) {
      ballObj.galaxyRing.rotation.z += dt * 1.8;
    }

    const auraActive = ballObj.specialPersistent || ballObj.specialTimer > 0;
    if (auraActive) {
      if (!ballObj.specialPersistent) {
        ballObj.specialTimer = Math.max(0, ballObj.specialTimer - dt);
      }
      const sp = 1.24 + Math.sin(clockTime * 24) * 0.2;
      ballObj.fireAura.scale.setScalar(sp);
      ballObj.perfectGlow.scale.setScalar(sp * 1.12);
      ballObj.specialHalo.scale.setScalar(1.1 + Math.cos(clockTime * 20) * 0.16);

      ballObj.specialRing1.rotation.x += dt * 11;
      ballObj.specialRing1.rotation.y += dt * 7.5;
      ballObj.specialRing1.scale.setScalar(1.0 + Math.sin(clockTime * 18) * 0.14);
      ballObj.specialRing2.rotation.y -= dt * 12;
      ballObj.specialRing2.rotation.z += dt * 8.5;
      ballObj.specialRing2.scale.setScalar(1.0 + Math.cos(clockTime * 18) * 0.14);

      const pal = SPECIAL_PALETTES[ballObj.specialKind];
      if (pal && pal.rainbowCycle) {
        ballObj.specialRing1.material.color.setHSL((clockTime * 1.6) % 1, 0.95, 0.6);
        ballObj.specialRing2.material.color.setHSL(((clockTime * 1.6) + 0.5) % 1, 0.95, 0.6);
      }

      if (particlePool && typeof particlePool.spawnTrail === 'function') {
        const wp = ballObj.group.position;
        particlePool.spawnTrail(wp.x + ballObj.root.position.x, wp.y + ballObj.root.position.y, wp.z + ballObj.root.position.z, 1.15);
      }

      if (!ballObj.specialPersistent && ballObj.specialTimer <= 0) {
        resetBallVisuals(ballObj);
      }
    } else {
      if (ballObj.fireAura.visible) {
        ballObj.fireAura.scale.setScalar(1.0 + Math.sin(clockTime * 14) * 0.08);
      }
      if (ballObj.perfectGlow.visible) {
        ballObj.perfectGlow.scale.setScalar(1.05 + Math.sin(clockTime * 16) * 0.12);
      }
    }

    syncBallShadow(ballObj);
  }

  /**
   * 3Dスタジアム豪華化装飾（Lv.2〜Lv.6）を生成
   *   - lv2: カラフルおうえんフラッグ 6本
   *   - lv3: 大型電光ボード＆左右ライト（タイトル・サブ文字カスタム可能）
   *   - lv4: 青空カラフル気球バルーン 4基
   *   - lv5: ピッチ奥 巨大ゴールデントロフィー 2基
   *   - lv6: 金の王冠＆3Dお祝い花火
   */
  function createStadiumUpgrades(options = {}) {
    const T = getTHREE();
    const titleText = options.scoreboardTitle || '★ SUPER STADIUM ★';
    const subText = options.scoreboardSub || 'GO! GO! GOAL!!';
    const initialLevel = options.level !== undefined ? options.level : 1;

    const root = new T.Group();
    root.name = 'StadiumUpgrades';

    const lv2 = new T.Group();
    const lv3 = new T.Group();
    const lv4 = new T.Group();
    const lv5 = new T.Group();
    const lv6 = new T.Group();

    // Lv.2: おうえんフラッグ 6本
    const flagXs = [-4.6, -3.1, -1.6, 1.6, 3.1, 4.6];
    const flagCols = ['#ef4444', '#facc15', '#38bdf8', '#f472b6', '#4ade80', '#fb923c'];
    const fPoleGeo = new T.CylinderGeometry(0.055, 0.065, 2.6, 6);
    const fPoleMat = makeToonMaterial('#f8fafc');
    const fClothGeo = new T.ConeGeometry(0.45, 1.15, 3);
    fClothGeo.rotateZ(-Math.PI / 2);
    const flagsPivot = new T.Group();
    flagXs.forEach((fx, i) => {
      const pole = new T.Mesh(fPoleGeo, fPoleMat);
      pole.position.set(fx, 2.35, -10.45);
      lv2.add(pole);
      const cloth = new T.Mesh(fClothGeo, new T.MeshBasicMaterial({ color: flagCols[i % flagCols.length] }));
      cloth.position.set(fx + 0.52, 3.25, -10.45);
      flagsPivot.add(cloth);
    });
    lv2.add(flagsPivot);

    // Lv.3: 大型電光ボード＆ライト
    const boardFrame = new T.Mesh(new T.BoxGeometry(5.2, 1.55, 0.3), makeToonMaterial('#facc15'));
    boardFrame.position.set(0, 4.45, -12.25);
    lv3.add(boardFrame);
    const boardScreenMat = new T.MeshBasicMaterial({ map: makeScoreboardTexture(titleText, subText) });
    const boardScreen = new T.Mesh(new T.PlaneGeometry(4.85, 1.28), boardScreenMat);
    boardScreen.position.set(0, 4.45, -12.08);
    lv3.add(boardScreen);
    [-2.95, 2.95].forEach(sx => {
      const lamp = new T.Mesh(new T.SphereGeometry(0.32, 8, 6), new T.MeshBasicMaterial({ color: '#fef08a' }));
      lamp.position.set(sx, 4.55, -12.15);
      lv3.add(lamp);
    });

    // Lv.4: カラフル気球バルーン 4基
    const balloonDefs = [
      { x: -4.4, y: 5.05, z: -13.6, c: '#fb7185', r: 0.56 },
      { x: -3.2, y: 5.55, z: -14.2, c: '#38bdf8', r: 0.48 },
      { x:  3.2, y: 5.55, z: -14.2, c: '#facc15', r: 0.48 },
      { x:  4.4, y: 5.05, z: -13.6, c: '#a855f7', r: 0.56 }
    ];
    const balloons = new T.Group();
    const bGeo = new T.SphereGeometry(1, 10, 8);
    const basketGeo = new T.BoxGeometry(0.3, 0.24, 0.3);
    const basketMat = makeToonMaterial('#92400e');
    const ropeGeo = new T.CylinderGeometry(0.022, 0.022, 0.55, 5);
    const ropeMat = new T.MeshBasicMaterial({ color: '#ffffff' });
    balloonDefs.forEach(bd => {
      const unit = new T.Group();
      const sphere = new T.Mesh(bGeo, makeToonMaterial(bd.c));
      sphere.scale.set(bd.r, bd.r * 1.15, bd.r);
      unit.add(sphere);
      const rope = new T.Mesh(ropeGeo, ropeMat);
      rope.position.y = -bd.r * 1.15 - 0.2;
      unit.add(rope);
      const basket = new T.Mesh(basketGeo, basketMat);
      basket.position.y = -bd.r * 1.15 - 0.52;
      unit.add(basket);
      unit.position.set(bd.x, bd.y, bd.z);
      balloons.add(unit);
    });
    lv4.add(balloons);

    // Lv.5: 巨大ゴールデントロフィー 2基
    const trophyStars = [];
    const goldMat = makeToonMaterial('#facc15');
    const goldBrightMat = new T.MeshBasicMaterial({ color: '#fef08a' });
    const baseStoneMat = makeToonMaterial('#334155');
    [-3.7, 3.7].forEach(tx => {
      const tg = new T.Group();
      tg.position.set(tx, 0, -9.2);
      const ped = new T.Mesh(new T.BoxGeometry(1.15, 0.55, 1.15), baseStoneMat);
      ped.position.y = 0.275;
      tg.add(ped);
      const stem = new T.Mesh(new T.CylinderGeometry(0.14, 0.28, 0.65, 10), goldMat);
      stem.position.y = 0.85;
      tg.add(stem);
      const cup = new T.Mesh(new T.CylinderGeometry(0.56, 0.26, 0.92, 12), goldMat);
      cup.position.y = 1.55;
      tg.add(cup);
      const rim = new T.Mesh(new T.TorusGeometry(0.55, 0.06, 6, 16), goldBrightMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 2.0;
      tg.add(rim);
      [-0.56, 0.56].forEach(hx => {
        const handle = new T.Mesh(new T.TorusGeometry(0.22, 0.045, 6, 10), goldMat);
        handle.position.set(hx, 1.62, 0);
        tg.add(handle);
      });
      const topStar = new T.Mesh(new T.OctahedronGeometry(0.28, 0), goldBrightMat);
      topStar.position.y = 2.48;
      tg.add(topStar);
      trophyStars.push(topStar);
      lv5.add(tg);
    });

    // Lv.6: 金の王冠＆3Dお祝い花火
    const crown = new T.Group();
    crown.position.set(0, 5.55, -12.1);
    crown.add(new T.Mesh(new T.CylinderGeometry(0.55, 0.42, 0.42, 8), goldMat));
    for (let k = 0; k < 5; k++) {
      const ang = (k / 5) * Math.PI * 2;
      const spike = new T.Mesh(new T.ConeGeometry(0.13, 0.36, 5), goldBrightMat);
      spike.position.set(Math.cos(ang) * 0.42, 0.34, Math.sin(ang) * 0.42);
      crown.add(spike);
    }
    lv6.add(crown);

    const fireworkGroup = new T.Group();
    const fireworkSparks = [];
    const fwGeo = new T.OctahedronGeometry(0.22, 0);
    const fwCols = ['#fde047', '#fb7185', '#38bdf8', '#4ade80', '#f97316', '#e879f9'];
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2;
      const mat = new T.MeshBasicMaterial({ color: fwCols[i % fwCols.length], transparent: true, opacity: 0.95 });
      const sp = new T.Mesh(fwGeo, mat);
      fireworkGroup.add(sp);
      fireworkSparks.push({ mesh: sp, dx: Math.cos(ang), dy: Math.sin(ang), dz: ((i % 3) - 1) * 0.25 });
    }
    fireworkGroup.position.set(2.2, 5.2, -13.2);
    lv6.add(fireworkGroup);

    root.add(lv2, lv3, lv4, lv5, lv6);

    const upgrades = {
      root,
      lv2, lv3, lv4, lv5, lv6,
      flagsPivot, balloons, trophyStars, crown, fireworkGroup, fireworkSparks, boardScreenMat,
      fireworkCycle: 0.55,
      level: 1,
      setLevel(lv) {
        const n = Math.max(1, Math.min(6, Math.floor(lv || 1)));
        upgrades.level = n;
        lv2.visible = n >= 2;
        lv3.visible = n >= 3;
        lv4.visible = n >= 4;
        lv5.visible = n >= 5;
        lv6.visible = n >= 6;
        return upgrades;
      },
      setScoreboardText(newTitle, newSub) {
        const nextTex = makeScoreboardTexture(newTitle, newSub);
        if (boardScreenMat.map) boardScreenMat.map.dispose();
        boardScreenMat.map = nextTex;
        boardScreenMat.needsUpdate = true;
        return upgrades;
      },
      update(dt, clockTime = 0) {
        if (lv2.visible) {
          flagsPivot.position.x = Math.sin(clockTime * 4.2) * 0.08;
          flagsPivot.position.y = Math.sin(clockTime * 6.0) * 0.04;
        }
        if (lv4.visible) {
          balloons.position.y = Math.sin(clockTime * 1.4) * 0.22;
        }
        if (lv5.visible) {
          for (let i = 0; i < trophyStars.length; i++) {
            trophyStars[i].rotation.y += dt * 2.2;
            trophyStars[i].position.y = 2.48 + Math.sin(clockTime * 3.0 + i) * 0.08;
          }
        }
        if (lv6.visible) {
          crown.rotation.y += dt * 1.1;
          upgrades.fireworkCycle += dt;
          const period = 2.2;
          if (upgrades.fireworkCycle >= period) {
            upgrades.fireworkCycle -= period;
            const fx = (Math.random() - 0.5) * 6.8;
            const fy = 4.6 + Math.random() * 1.1;
            fireworkGroup.position.set(fx, fy, -13.2);
          }
          const t = upgrades.fireworkCycle / period;
          const radius = 0.2 + Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.5) * 1.55;
          const fade = t < 0.72 ? 1 : Math.max(0, 1 - (t - 0.72) / 0.28);
          for (let i = 0; i < fireworkSparks.length; i++) {
            const s = fireworkSparks[i];
            s.mesh.position.set(s.dx * radius, s.dy * radius - t * t * 0.85, s.dz * radius);
            s.mesh.scale.setScalar(0.55 + fade * 0.65);
            s.mesh.material.opacity = fade;
            s.mesh.rotation.z += dt * 5;
          }
        }
      }
    };

    upgrades.setLevel(initialLevel);
    return upgrades;
  }

  /**
   * 3Dスタジアム環境一式を生成
   * 芝生ピッチ・カラフルフェンス看板・観客スタンド3段＆屋根・観客42人・照明タワー2基・太陽・入道雲
   * （options.withUpgrades !== false のとき Lv.2〜6 の豪華化装飾も同梱）
   */
  function createStadium(options = {}) {
    const T = getTHREE();
    const withUpgrades = options.withUpgrades !== false;
    const root = new T.Group();
    root.name = 'SoccerStadium';

    // 芝生ピッチ
    const pitch = new T.Mesh(
      new T.PlaneGeometry(46, 56),
      new T.MeshLambertMaterial({ map: makePitchTexture() })
    );
    pitch.rotation.x = -Math.PI / 2;
    pitch.position.set(0, 0, -2);
    root.add(pitch);

    // カラフルフェンス看板（InstancedMesh）
    const boardColors = ['#2563eb', '#f59e0b', '#10b981', '#ef4444', '#2563eb', '#f59e0b'];
    const boards = new T.InstancedMesh(
      new T.BoxGeometry(5.8, 1.15, 0.35),
      new T.MeshLambertMaterial({ color: '#ffffff' }),
      boardColors.length
    );
    const dummy = new T.Object3D();
    const col = new T.Color();
    boardColors.forEach((hex, i) => {
      dummy.position.set(-14.5 + i * 5.8, 0.58, -10.8);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      boards.setMatrixAt(i, dummy.matrix);
      boards.setColorAt(i, col.set(hex));
    });
    boards.instanceMatrix.needsUpdate = true;
    if (boards.instanceColor) boards.instanceColor.needsUpdate = true;
    root.add(boards);

    // 観客スタンド（3段）＆屋根
    const stands = new T.Group();
    for (let r = 0; r < 3; r++) {
      const tier = new T.Mesh(new T.BoxGeometry(38, 1.1, 2.2), makeToonMaterial(r % 2 === 0 ? '#1e40af' : '#1d4ed8'));
      tier.position.set(0, 1.0 + r * 1.05, -12.6 - r * 1.9);
      stands.add(tier);
    }
    const roof = new T.Mesh(new T.BoxGeometry(40, 0.45, 5.2), makeToonMaterial('#f8fafc'));
    roof.position.set(0, 6.2, -14.8);
    roof.rotation.x = 0.12;
    stands.add(roof);
    root.add(stands);

    // 観客ドット42人（1ドローコール InstancedMesh）
    const fanColors = ['#facc15', '#fb7185', '#38bdf8', '#ffffff', '#4ade80'];
    const fans = new T.InstancedMesh(
      new T.SphereGeometry(0.32, 6, 5),
      new T.MeshBasicMaterial({ color: '#ffffff' }),
      42
    );
    for (let i = 0; i < 42; i++) {
      const row = i % 3;
      dummy.position.set(-15.5 + (i * 0.76), 1.85 + row * 1.05, -12.2 - row * 1.9);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      fans.setMatrixAt(i, dummy.matrix);
      fans.setColorAt(i, col.set(fanColors[i % fanColors.length]));
    }
    fans.instanceMatrix.needsUpdate = true;
    if (fans.instanceColor) fans.instanceColor.needsUpdate = true;
    root.add(fans);

    // 左右照明タワー
    const lightTowers = new T.Group();
    const poleGeo = new T.CylinderGeometry(0.22, 0.30, 10, 8);
    const headGeo = new T.BoxGeometry(2.8, 1.4, 0.5);
    const glowGeo = new T.PlaneGeometry(2.4, 1.0);
    const poleMat = makeToonMaterial('#94a3b8');
    const headMat = makeToonMaterial('#e2e8f0');
    const glowMat = new T.MeshBasicMaterial({ color: '#fef9c3' });
    [-11.5, 11.5].forEach(lx => {
      const pole = new T.Mesh(poleGeo, poleMat);
      pole.position.set(lx, 5, -13.5);
      lightTowers.add(pole);
      const head = new T.Mesh(headGeo, headMat);
      head.position.set(lx, 10.2, -13.3);
      head.rotation.x = 0.25;
      lightTowers.add(head);
      const glow = new T.Mesh(glowGeo, glowMat);
      glow.position.set(lx, 10.15, -13.02);
      glow.rotation.x = 0.25;
      lightTowers.add(glow);
    });
    root.add(lightTowers);

    // 青空の太陽
    const sun = new T.Mesh(new T.SphereGeometry(2.1, 12, 8), new T.MeshBasicMaterial({ color: '#fde047' }));
    sun.position.set(11, 14, -28);
    root.add(sun);

    // 3D入道雲（1ドローコール InstancedMesh）
    const cloudsGroup = new T.Group();
    const cloudDefs = [
      { x: -10, y: 10.5, z: -24, s: 1.2 },
      { x: 3,   y: 12.0, z: -28, s: 1.4 },
      { x: 14,  y: 9.8,  z: -22, s: 1.0 },
      { x: -3,  y: 9.2,  z: -20, s: 0.9 }
    ];
    const puffs = [[0, 0, 0, 1.3], [-1.1, -0.25, 0, 0.95], [1.15, -0.2, 0, 1.0], [0.4, 0.45, -0.2, 0.9]];
    const cloudInst = new T.InstancedMesh(
      new T.SphereGeometry(1, 8, 6),
      new T.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.92 }),
      cloudDefs.length * puffs.length
    );
    let ci = 0;
    cloudDefs.forEach(cd => {
      puffs.forEach(([px, py, pz, pr]) => {
        dummy.position.set(cd.x + px * cd.s, cd.y + py * cd.s, cd.z + pz * cd.s);
        dummy.scale.setScalar(pr * cd.s);
        dummy.updateMatrix();
        cloudInst.setMatrixAt(ci++, dummy.matrix);
      });
    });
    cloudInst.instanceMatrix.needsUpdate = true;
    cloudsGroup.add(cloudInst);
    root.add(cloudsGroup);

    const upgrades = withUpgrades ? createStadiumUpgrades(options) : null;
    if (upgrades) root.add(upgrades.root);

    const stadium = {
      root,
      pitch,
      boards,
      stands,
      roof,
      fans,
      lightTowers,
      sun,
      cloudsGroup,
      upgrades,
      setLevel(level) {
        if (upgrades) upgrades.setLevel(level);
        return stadium;
      },
      setScoreboardText(title, sub) {
        if (upgrades) upgrades.setScoreboardText(title, sub);
        return stadium;
      },
      update(dt, clockTime = 0) {
        cloudsGroup.position.x = Math.sin(clockTime * 0.18) * 1.4;
        if (upgrades) upgrades.update(dt, clockTime);
      }
    };

    return stadium;
  }

  /**
   * 3D立体サッカーゴールを生成（白ポスト＋クロスバー＋揺れる立体ネット）
   */
  function createGoal(options = {}) {
    const T = getTHREE();
    const W = options.width || 6.2;
    const H = options.height || 3.15;
    const D = options.depth || 2.0;
    const r = options.postRadius || 0.11;

    const root = new T.Group();
    root.name = 'SoccerGoal';

    const postMat = makeToonMaterial('#ffffff');
    const leftPost = new T.Mesh(new T.CylinderGeometry(r, r, H, 12), postMat);
    leftPost.position.set(-W / 2, H / 2, 0);
    const rightPost = new T.Mesh(new T.CylinderGeometry(r, r, H, 12), postMat);
    rightPost.position.set(W / 2, H / 2, 0);
    const crossBar = new T.Mesh(new T.CylinderGeometry(r, r, W + r * 2, 12), postMat);
    crossBar.rotation.z = Math.PI / 2;
    crossBar.position.set(0, H, 0);

    const backMat = makeToonMaterial('#e2e8f0');
    const backBarTop = new T.Mesh(new T.CylinderGeometry(0.06, 0.06, W, 10), backMat);
    backBarTop.rotation.z = Math.PI / 2;
    backBarTop.position.set(0, H - 0.15, -D);
    const backBarBot = new T.Mesh(new T.CylinderGeometry(0.06, 0.06, W, 10), backMat);
    backBarBot.rotation.z = Math.PI / 2;
    backBarBot.position.set(0, 0.06, -D);

    root.add(leftPost, rightPost, crossBar, backBarTop, backBarBot);

    const netGroup = new T.Group();
    const netMat = new T.MeshBasicMaterial({
      map: makeNetTexture(),
      transparent: true,
      side: T.DoubleSide,
      depthWrite: false
    });
    const backNet = new T.Mesh(new T.PlaneGeometry(W, H), netMat);
    backNet.position.set(0, H / 2, -D);
    const topNet = new T.Mesh(new T.PlaneGeometry(W, D), netMat);
    topNet.rotation.x = Math.PI / 2;
    topNet.position.set(0, H - 0.05, -D / 2);
    const leftNet = new T.Mesh(new T.PlaneGeometry(D, H), netMat);
    leftNet.rotation.y = Math.PI / 2;
    leftNet.position.set(-W / 2, H / 2, -D / 2);
    const rightNet = new T.Mesh(new T.PlaneGeometry(D, H), netMat);
    rightNet.rotation.y = Math.PI / 2;
    rightNet.position.set(W / 2, H / 2, -D / 2);
    netGroup.add(backNet, topNet, leftNet, rightNet);
    root.add(netGroup);

    const goal = {
      root,
      netGroup,
      width: W,
      height: H,
      depth: D,
      shakeTimer: 0,
      // ゴールローカル座標での四隅ターゲット位置（シュート系ゲームに便利）
      cornerTargets: [
        { name: 'topLeft',     x: -W * 0.33, y: H * 0.74, z: 0.35 },
        { name: 'topRight',    x:  W * 0.33, y: H * 0.74, z: 0.35 },
        { name: 'bottomLeft',  x: -W * 0.33, y: H * 0.29, z: 0.35 },
        { name: 'bottomRight', x:  W * 0.33, y: H * 0.29, z: 0.35 }
      ],
      triggerShake(duration = 0.75) {
        goal.shakeTimer = Math.max(goal.shakeTimer, duration);
        return goal;
      },
      update(dt) {
        if (goal.shakeTimer > 0) {
          goal.shakeTimer = Math.max(0, goal.shakeTimer - dt);
          const amp = goal.shakeTimer * 0.25;
          netGroup.scale.set(
            1 + Math.sin(goal.shakeTimer * 45) * amp * 0.4,
            1,
            1 + Math.sin(goal.shakeTimer * 35) * amp
          );
        } else if (netGroup.scale.z !== 1) {
          netGroup.scale.set(1, 1, 1);
        }
      }
    };

    return goal;
  }

  /**
   * 3Dシュート数字パネル盤面を Canvas へ描画する（問題ごとの再利用 Canvas に対応）
   */
  function drawShootTargetFace(canvas, value) {
    const ctx = canvas.getContext('2d');
    const size = canvas.width;
    const half = size / 2;
    ctx.clearRect(0, 0, size, size);

    // 外側の鮮やかな黄色〜オレンジリング
    const outerGrad = ctx.createLinearGradient(0, 0, 0, size);
    outerGrad.addColorStop(0, '#fef08a');
    outerGrad.addColorStop(0.5, '#facc15');
    outerGrad.addColorStop(1, '#f97316');
    ctx.fillStyle = outerGrad;
    ctx.beginPath();
    ctx.arc(half, half, half - 2, 0, Math.PI * 2);
    ctx.fill();

    // 白フチ
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(half, half, half - 10, 0, Math.PI * 2);
    ctx.stroke();

    // 赤い的リング
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(half, half, half - 24, 0, Math.PI * 2);
    ctx.fill();

    // 中央の白い数字プレート
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(half, half, half - 42, 0, Math.PI * 2);
    ctx.fill();

    // 的の十字ガイド線
    ctx.strokeStyle = 'rgba(239, 68, 68, 0.22)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(half, 30); ctx.lineTo(half, 52);
    ctx.moveTo(half, size - 52); ctx.lineTo(half, size - 30);
    ctx.moveTo(30, half); ctx.lineTo(52, half);
    ctx.moveTo(size - 52, half); ctx.lineTo(size - 30, half);
    ctx.stroke();

    // くっきり極太数字（2文字以上は自動縮小）
    const text = String(value);
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 8;
    ctx.font = text.length >= 2 ? '900 108px sans-serif' : '900 124px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeText(text, half, half + 6);
    ctx.fillText(text, half, half + 6);
  }

  /** シュート数字パネル用テクスチャを新規生成 */
  function makeShootTargetTexture(value = '10') {
    const T = getTHREE();
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    drawShootTargetFace(canvas, value);
    return applySRGB(new T.CanvasTexture(canvas));
  }

  /**
   * ゴール四隅の3D数字パネル（的）＆ボール衝突で割れる3D破片プール＋衝撃波リングを一式で生成
   * @param {object} options
   *   - positions: 各パネル座標配列（既定はゴール四隅の4点）
   *   - values: 各パネルに表示する数字・文字配列（既定 [1, 2, 3, 4]）
   *   - shardCount: 割れたときに飛び散る破片数（既定 14）
   */
  function createShootTargets(options = {}) {
    const T = getTHREE();
    const toonGradMap = getSharedToonGradient();
    const positions = options.positions || [
      { x: -2.28, y: 2.38, z: -4.45 }, // 0: 左上
      { x:  2.28, y: 2.38, z: -4.45 }, // 1: 右上
      { x: -2.28, y: 0.86, z: -4.45 }, // 2: 左下
      { x:  2.28, y: 0.86, z: -4.45 }  // 3: 右下
    ];
    const initialValues = options.values || positions.map((_, i) => i + 1);
    const shardCount = options.shardCount || 14;

    const root = new T.Group();
    root.name = 'ShootTargetsRoot';

    // 共通ジオメトリ
    const bodyGeo = new T.CylinderGeometry(0.64, 0.64, 0.14, 22);
    bodyGeo.rotateX(Math.PI / 2);
    const faceGeo = new T.CircleGeometry(0.60, 22);
    const rimGeo = new T.TorusGeometry(0.62, 0.055, 6, 22);
    const hookGeo = new T.BoxGeometry(0.10, 0.24, 0.08);
    const bodyMat = makeToonMaterial('#f59e0b');
    const rimMat = makeToonMaterial('#ffffff');
    const hookMat = makeToonMaterial('#e2e8f0');

    const targets = positions.map((pt, idx) => {
      const g = new T.Group();
      g.name = `ShootTarget_${idx}`;
      g.position.set(pt.x, pt.y, pt.z);

      g.add(new T.Mesh(bodyGeo, bodyMat));
      const rim = new T.Mesh(rimGeo, rimMat);
      rim.position.z = 0.072;
      g.add(rim);

      const hook = new T.Mesh(hookGeo, hookMat);
      hook.position.set(0, 0.72, -0.02);
      g.add(hook);

      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 256;
      drawShootTargetFace(canvas, initialValues[idx] !== undefined ? initialValues[idx] : '');
      const tex = applySRGB(new T.CanvasTexture(canvas));
      const face = new T.Mesh(faceGeo, new T.MeshBasicMaterial({ map: tex }));
      face.position.z = 0.078;
      g.add(face);

      root.add(g);
      return { group: g, canvas, tex, baseX: pt.x, baseY: pt.y, baseZ: pt.z, broken: false, wobble: 0 };
    });

    // 3D破片プール（再利用でGCゼロ）
    const shardGeos = [
      new T.CylinderGeometry(0.24, 0.14, 0.07, 3),
      new T.BoxGeometry(0.26, 0.22, 0.07),
      new T.CylinderGeometry(0.20, 0.10, 0.07, 4)
    ];
    const shardColors = ['#ffffff', '#ef4444', '#facc15', '#f97316', '#ffffff', '#fde047'];
    const shards = [];
    for (let i = 0; i < shardCount; i++) {
      const mat = new T.MeshToonMaterial({
        color: shardColors[i % shardColors.length],
        gradientMap: toonGradMap,
        transparent: true,
        opacity: 1
      });
      const mesh = new T.Mesh(shardGeos[i % shardGeos.length], mat);
      mesh.visible = false;
      root.add(mesh);
      shards.push({ mesh, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0, life: 0, maxLife: 1 });
    }

    // 衝撃波リング
    const shatterRing = new T.Mesh(
      new T.TorusGeometry(0.58, 0.075, 6, 20),
      new T.MeshBasicMaterial({ color: '#fef08a', transparent: true, opacity: 0.95 })
    );
    shatterRing.visible = false;
    root.add(shatterRing);
    let shatterRingTimer = 0;

    function resetShards() {
      for (let i = 0; i < shards.length; i++) {
        shards[i].life = 0;
        shards[i].mesh.visible = false;
      }
      shatterRingTimer = 0;
      shatterRing.visible = false;
    }

    function reset() {
      resetShards();
      targets.forEach(t => {
        t.broken = false;
        t.wobble = 0;
        t.group.visible = true;
        t.group.position.set(t.baseX, t.baseY, t.baseZ);
        t.group.rotation.set(0, 0, 0);
        t.group.scale.setScalar(1);
      });
      return api;
    }

    function setValues(values) {
      reset();
      targets.forEach((t, i) => {
        const val = values && values[i] !== undefined ? values[i] : '';
        drawShootTargetFace(t.canvas, val);
        t.tex.needsUpdate = true;
      });
      return api;
    }

    function shatter(idx, particlePool = null) {
      const t = targets[idx];
      if (!t || t.broken) return false;
      t.broken = true;
      t.group.visible = false;

      shatterRing.position.set(t.baseX, t.baseY, t.baseZ + 0.08);
      shatterRing.scale.setScalar(0.5);
      shatterRing.material.opacity = 0.95;
      shatterRing.visible = true;
      shatterRingTimer = 0.36;

      for (let i = 0; i < shards.length; i++) {
        const s = shards[i];
        const ang = (i / shards.length) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
        const rOff = 0.12 + Math.random() * 0.34;
        s.mesh.position.set(
          t.baseX + Math.cos(ang) * rOff,
          t.baseY + Math.sin(ang) * rOff,
          t.baseZ + (Math.random() - 0.5) * 0.1
        );
        s.mesh.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
        s.mesh.scale.setScalar(1.05 + Math.random() * 0.65);
        s.mesh.material.opacity = 1;
        s.mesh.visible = true;

        const radial = 2.4 + Math.random() * 3.4;
        s.vx = Math.cos(ang) * radial;
        s.vy = Math.sin(ang) * radial * 0.85 + 2.4 + Math.random() * 2.4;
        s.vz = i % 5 === 0 ? (0.8 + Math.random() * 1.4) : -(2.2 + Math.random() * 3.6);
        s.rx = (Math.random() - 0.5) * 16;
        s.ry = (Math.random() - 0.5) * 16;
        s.rz = (Math.random() - 0.5) * 16;
        s.maxLife = 0.95 + Math.random() * 0.35;
        s.life = s.maxLife;
      }

      if (particlePool && typeof particlePool.spawnBurst === 'function') {
        particlePool.spawnBurst(t.baseX + root.position.x, t.baseY + root.position.y, t.baseZ + root.position.z, 26);
      }
      return true;
    }

    function triggerWobble(idx, duration = 0.45) {
      const t = targets[idx];
      if (t && !t.broken) t.wobble = Math.max(t.wobble, duration);
      return api;
    }

    function update(dt, clockTime = 0) {
      for (let i = 0; i < targets.length; i++) {
        const t = targets[i];
        if (t.broken || !t.group.visible) continue;
        if (t.wobble > 0) {
          t.wobble = Math.max(0, t.wobble - dt);
          t.group.rotation.z = Math.sin(t.wobble * 48) * 0.24 * t.wobble;
          t.group.rotation.y = Math.cos(t.wobble * 36) * 0.18 * t.wobble;
          t.group.position.y = t.baseY;
        } else {
          t.group.position.y = t.baseY + Math.sin(clockTime * 2.6 + i * 1.3) * 0.045;
          t.group.rotation.y = Math.sin(clockTime * 2.1 + i * 1.5) * 0.09;
          t.group.rotation.z = 0;
        }
      }

      for (let i = 0; i < shards.length; i++) {
        const s = shards[i];
        if (s.life > 0) {
          s.life -= dt;
          if (s.life <= 0) {
            s.mesh.visible = false;
          } else {
            s.vy -= 13.5 * dt;
            s.mesh.position.x += s.vx * dt;
            s.mesh.position.y += s.vy * dt;
            s.mesh.position.z += s.vz * dt;
            if (s.mesh.position.y < 0.06) {
              s.mesh.position.y = 0.06;
              s.vy = -s.vy * 0.42;
              s.vx *= 0.72;
              s.vz *= 0.72;
            }
            s.mesh.rotation.x += s.rx * dt;
            s.mesh.rotation.y += s.ry * dt;
            s.mesh.rotation.z += s.rz * dt;
            const ratio = s.life / s.maxLife;
            s.mesh.material.opacity = ratio < 0.35 ? (ratio / 0.35) : 1;
          }
        }
      }

      if (shatterRingTimer > 0) {
        shatterRingTimer = Math.max(0, shatterRingTimer - dt);
        const p = 1 - (shatterRingTimer / 0.36);
        shatterRing.scale.setScalar(0.5 + p * 2.1);
        shatterRing.material.opacity = Math.max(0, (1 - p) * 0.95);
        if (shatterRingTimer <= 0) shatterRing.visible = false;
      }
    }

    const api = {
      root,
      targets,
      shards,
      shatterRing,
      setValues,
      shatter,
      triggerWobble,
      reset,
      resetShards,
      update,
      getGroups() { return targets.map(t => t.group); }
    };
    return api;
  }

  /**
   * 3Dトレーニングコーン1基を生成（丸影＋台座＋反射帯付きコーン）
   */
  function createCone(options = {}) {
    const T = getTHREE();
    const toonGradMap = getSharedToonGradient();
    const shadowTex = getSharedShadowTexture();
    const coneTex = options.texture || makeConeTexture();

    const root = new T.Group();
    root.name = 'TrainingCone';

    const shadow = new T.Mesh(
      new T.PlaneGeometry(1.5, 1.5),
      new T.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.02;
    root.add(shadow);

    const base = new T.Mesh(new T.BoxGeometry(1.05, 0.14, 1.05), makeToonMaterial('#ea580c'));
    base.position.y = 0.07;
    root.add(base);

    const body = new T.Mesh(
      new T.ConeGeometry(0.45, 1.35, 18),
      new T.MeshToonMaterial({ map: coneTex, gradientMap: toonGradMap })
    );
    body.position.y = 0.78;
    root.add(body);

    const cone = {
      root,
      shadow,
      base,
      body,
      wobbleTimer: 0,
      triggerWobble(duration = 0.65) {
        cone.wobbleTimer = Math.max(cone.wobbleTimer, duration);
        return cone;
      },
      update(dt) {
        if (cone.wobbleTimer > 0) {
          cone.wobbleTimer = Math.max(0, cone.wobbleTimer - dt);
          root.rotation.z = Math.sin(cone.wobbleTimer * 38) * 0.32 * cone.wobbleTimer;
        } else if (root.rotation.z !== 0) {
          root.rotation.z = 0;
        }
      }
    };

    return cone;
  }

  /**
   * コーンをテクスチャ共有で複数生成
   * @param {Array<{x:number,y?:number,z:number}>} positions 既定は3本横並び
   */
  function createCones(positions = [{ x: -2.45, z: -3.1 }, { x: 0, z: -3.1 }, { x: 2.45, z: -3.1 }]) {
    const sharedTex = makeConeTexture();
    return positions.map(p => {
      const c = createCone({ texture: sharedTex });
      c.root.position.set(p.x || 0, p.y || 0, p.z || 0);
      return c;
    });
  }

  /**
   * リフティング／タイミング判定用の3Dリング2本（ナイスリング＋ぴったりリング）を生成
   */
  function createLiftingRings(options = {}) {
    const T = getTHREE();
    const niceY = options.niceY !== undefined ? options.niceY : 2.23;
    const perfectY = options.perfectY !== undefined ? options.perfectY : 1.25;
    const root = new T.Group();
    root.name = 'LiftingRings';

    const niceRing = new T.Mesh(
      new T.TorusGeometry(0.95, 0.045, 8, 32),
      new T.MeshBasicMaterial({ color: options.niceColor || '#4ade80', transparent: true, opacity: 0.45 })
    );
    niceRing.rotation.x = Math.PI / 2;
    niceRing.position.y = niceY;

    const perfectRing = new T.Mesh(
      new T.TorusGeometry(0.88, 0.065, 10, 32),
      new T.MeshBasicMaterial({ color: options.perfectColor || '#fde047', transparent: true, opacity: 0.78 })
    );
    perfectRing.rotation.x = Math.PI / 2;
    perfectRing.position.y = perfectY;

    root.add(niceRing, perfectRing);
    return { root, niceRing, perfectRing };
  }

  /**
   * 3Dキラキラ星パーティクルプールを生成（毎フレームのGCゼロ設計）
   */
  function createParticlePool(count = 48) {
    const T = getTHREE();
    const root = new T.Group();
    root.name = 'StarParticlePool';

    const geo = new T.OctahedronGeometry(0.14, 0);
    const colors = ['#fde047', '#fb923c', '#38bdf8', '#f472b6', '#4ade80', '#ffffff'];
    const particles = [];

    for (let i = 0; i < count; i++) {
      const mat = new T.MeshBasicMaterial({ color: colors[i % colors.length], transparent: true, opacity: 0 });
      const mesh = new T.Mesh(geo, mat);
      mesh.visible = false;
      root.add(mesh);
      particles.push({ mesh, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 1, spin: 6 });
    }

    function spawnBurst(x, y, z, burstCount = 20) {
      let spawned = 0;
      for (let i = 0; i < particles.length && spawned < burstCount; i++) {
        const p = particles[i];
        if (p.life <= 0) {
          p.life = 0.75 + Math.random() * 0.45;
          p.maxLife = p.life;
          p.mesh.position.set(x, y, z);
          const angle = Math.random() * Math.PI * 2;
          const speed = 2.0 + Math.random() * 4.2;
          p.vx = Math.cos(angle) * speed;
          p.vy = 2.8 + Math.random() * 4.2;
          p.vz = Math.sin(angle) * speed;
          p.mesh.scale.setScalar(0.85 + Math.random() * 0.85);
          p.mesh.visible = true;
          p.mesh.material.opacity = 1;
          spawned++;
        }
      }
    }

    function spawnTrail(x, y, z, scale = 0.65) {
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        if (p.life <= 0) {
          p.life = scale > 0.9 ? 0.42 : 0.28;
          p.maxLife = p.life;
          p.mesh.position.set(
            x + (Math.random() - 0.5) * 0.28,
            y + (Math.random() - 0.5) * 0.28,
            z + (Math.random() - 0.5) * 0.18
          );
          p.vx = (Math.random() - 0.5) * 1.1;
          p.vy = 0.45 + Math.random() * 0.85;
          p.vz = (Math.random() - 0.5) * 1.1;
          p.mesh.scale.setScalar(scale);
          p.mesh.visible = true;
          p.mesh.material.opacity = 0.95;
          break;
        }
      }
    }

    function update(dt) {
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        if (p.life > 0) {
          p.life -= dt;
          if (p.life <= 0) {
            p.mesh.visible = false;
          } else {
            p.vy -= 9.5 * dt;
            p.mesh.position.x += p.vx * dt;
            p.mesh.position.y = Math.max(0.08, p.mesh.position.y + p.vy * dt);
            p.mesh.position.z += p.vz * dt;
            p.mesh.rotation.x += dt * p.spin;
            p.mesh.rotation.y += dt * p.spin;
            p.mesh.material.opacity = Math.min(1, p.life / p.maxLife);
          }
        }
      }
    }

    return { root, particles, spawnBurst, spawnTrail, update };
  }

  /* =========================================================================
     6. 3D ユーティリティ（座標投影・タップ判定・メモリ解放）
     ========================================================================= */

  /** 3Dワールド座標を DOM 要素内の 2D ピクセル座標へ変換する */
  function projectWorldToElement(camera, wx, wy, wz, targetEl) {
    if (!camera || !targetEl) return null;
    const T = getTHREE();
    if (!sharedProjVec) sharedProjVec = new T.Vector3();
    camera.updateMatrixWorld();
    sharedProjVec.set(wx, wy, wz).project(camera);
    const rect = targetEl.getBoundingClientRect();
    return {
      x: (sharedProjVec.x * 0.5 + 0.5) * rect.width,
      y: (-sharedProjVec.y * 0.5 + 0.5) * rect.height,
      visible: sharedProjVec.z >= -1 && sharedProjVec.z <= 1
    };
  }

  /**
   * タップ／クリック位置から3Dオブジェクト群のどれに当たったか判定する
   * @returns {number} 当たった targets 配列のインデックス（外れは -1）
   */
  function pickObject(camera, clientX, clientY, targets, domElement) {
    if (!camera || !targets || !targets.length) return -1;
    const T = getTHREE();
    if (!sharedRaycaster) sharedRaycaster = new T.Raycaster();
    if (!sharedPointerNdc) sharedPointerNdc = new T.Vector2();

    const rect = domElement
      ? domElement.getBoundingClientRect()
      : { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };

    sharedPointerNdc.set(
      ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1,
      -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1
    );
    sharedRaycaster.setFromCamera(sharedPointerNdc, camera);

    for (let i = 0; i < targets.length; i++) {
      const obj = targets[i] && targets[i].root ? targets[i].root : targets[i];
      if (!obj || !obj.visible) continue;
      if (sharedRaycaster.intersectObject(obj, true).length > 0) return i;
    }
    return -1;
  }

  /** 3Dオブジェクト配下のジオメトリ・マテリアル・テクスチャを安全に解放する */
  function disposeObject(object3D) {
    if (!object3D || typeof object3D.traverse !== 'function') return;
    object3D.traverse(node => {
      if (node.geometry && typeof node.geometry.dispose === 'function') {
        node.geometry.dispose();
      }
      const mats = Array.isArray(node.material) ? node.material : (node.material ? [node.material] : []);
      mats.forEach(mat => {
        if (!mat) return;
        if (mat.map && mat.map !== sharedShadowTex && mat.map !== sharedToonGradMap) {
          mat.map.dispose();
        }
        if (typeof mat.dispose === 'function') mat.dispose();
      });
    });
  }

  /* =========================================================================
     7. 公開 API
     ========================================================================= */
  return {
    version: '1.1.0',
    // 初期化・プリセット
    init,
    UNIFORMS,
    BALLS,
    SPIKES,
    SPECIAL_PALETTES,
    // シーン＆カメラ
    createSceneSetup,
    getCameraPreset,
    // テクスチャ＆マテリアル
    makeToonGradient,
    makeSoftShadowTexture,
    makeToonMaterial,
    makePitchTexture,
    makeNetTexture,
    makeConeTexture,
    makeFaceTexture,
    makeUniformTexture,
    makeBallTexture,
    makeScoreboardTexture,
    drawShootTargetFace,
    makeShootTargetTexture,
    // 3Dモデルビルダー＆更新関数
    createCharacter,
    applyEquipment,
    resetCharacterPose,
    updateCharacterShadow,
    updateCharacterPose,
    computeKeeperDivePose,
    snapKeeperDivePeak,
    createBall,
    applyBallAppearance,
    triggerBallSpecialAura,
    syncBallShadow,
    updateBallEffects,
    createStadium,
    createStadiumUpgrades,
    createGoal,
    createShootTargets,
    createCone,
    createCones,
    createLiftingRings,
    createParticlePool,
    // ユーティリティ
    projectWorldToElement,
    pickObject,
    disposeObject
  };
});
