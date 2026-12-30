/**
 * 3Dスタジアム・天候・カスタム着せ替え環境モジュール（SoccerGame.MatchAssets 拡張）
 * 責務：
 *  - 6種スタジアムテーマ（あおぞら／ゆうやけ／ナイター／ゆきぐに／ビーチ／うちゅう）＆芝テクスチャ生成
 *  - 4種軽量3D天候パーティクル（はれ／あめ／ゆき／つよいかぜ：InstancedMesh）
 *  - 8種ユニフォーム着せ替え＆7種ボール切替（スイカボール含む）
 */
(function (root) {
  'use strict';

  const SoccerGame = (root.SoccerGame = root.SoccerGame || {});
  const MatchAssets = (SoccerGame.MatchAssets = SoccerGame.MatchAssets || {});
  const applySRGB = MatchAssets.applySRGB || function (tex) {
    if ('colorSpace' in tex && THREE.SRGBColorSpace) {
      tex.colorSpace = THREE.SRGBColorSpace;
    } else if ('encoding' in tex && THREE.sRGBEncoding) {
      tex.encoding = THREE.sRGBEncoding;
    }
    return tex;
  };

  /**
   * カスタムシミュレーター用プリセット一覧（将来本編へもそのまま流用可能）
   */
  const CUSTOM_UNIFORMS = [
    { id: 'u_japan',   name: 'サムライ',   icon: '🇯🇵', main: '#1d4ed8', sub: '#ffffff', shorts: '#1e3a8a', swatch: ['#1d4ed8', '#ffffff'] },
    { id: 'u_blue',    name: 'ブルー',     icon: '💙', main: '#2563eb', sub: '#ffffff', shorts: '#1e3a8a', swatch: ['#2563eb', '#93c5fd'] },
    { id: 'u_red',     name: 'レッド',     icon: '❤️', main: '#dc2626', sub: '#fef08a', shorts: '#7f1d1d', swatch: ['#dc2626', '#fef08a'] },
    { id: 'u_yellow',  name: 'イエロー',   icon: '💛', main: '#eab308', sub: '#1d4ed8', shorts: '#1e40af', swatch: ['#eab308', '#1d4ed8'] },
    { id: 'u_green',   name: 'グリーン',   icon: '💚', main: '#16a34a', sub: '#ffffff', shorts: '#14532d', swatch: ['#16a34a', '#bbf7d0'] },
    { id: 'u_black',   name: 'ブラックゴールド', icon: '🖤', main: '#18181b', sub: '#facc15', shorts: '#09090b', swatch: ['#18181b', '#facc15'] },
    { id: 'u_sakura',  name: 'さくら',     icon: '🌸', main: '#ec4899', sub: '#ffffff', shorts: '#831843', swatch: ['#ec4899', '#fbcfe8'] },
    { id: 'u_rainbow', name: 'レインボー', icon: '🌈', main: 'rainbow', sub: '#ffffff', shorts: '#4f46e5', swatch: ['#f43f5e', '#38bdf8'] }
  ];

  const CUSTOM_BALLS = [
    { id: 'b_normal',     name: 'ノーマル',     icon: '⚽' },
    { id: 'b_star',       name: 'スター',       icon: '⭐' },
    { id: 'b_fire',       name: 'ファイア',     icon: '🔥' },
    { id: 'b_rainbow',    name: 'レインボー',   icon: '🌈' },
    { id: 'b_gold',       name: 'ゴールド',     icon: '👑' },
    { id: 'b_galaxy',     name: 'ギャラクシー', icon: '🌌' },
    { id: 'b_watermelon', name: 'スイカ',       icon: '🍉' }
  ];

  const STADIUM_THEMES = {
    day: {
      id: 'day',
      name: 'あおぞら',
      icon: '☀️',
      pitchA: '#27c762',
      pitchB: '#1eb455',
      runoff: 'rgba(6, 78, 59, 0.22)',
      line: 'rgba(255, 255, 255, 0.92)',
      grain: 'rgba(255, 255, 255, 0.045)',
      outerGround: '#15803d',
      basePlate: '#166534',
      baseFrame: '#78350f',
      baseTrim: '#d97706',
      standA: '#1e40af',
      standB: '#1d4ed8',
      standWall: '#172554',
      pillarCol: '#cbd5e1',
      roof: '#f8fafc',
      boards: ['#2563eb', '#f59e0b', '#10b981', '#ef4444', '#0ea5e9', '#a855f7'],
      treeLeaf: ['#16a34a', '#22c55e', '#15803d', '#4ade80'],
      treeTrunk: '#78350f',
      showTrees: true,
      showOuterGround: true,
      sky: '#5ec8f8',
      skyZenith: '#0284c7',
      skyMid: '#38bdf8',
      skyHorizon: '#bae6fd',
      fog: '#9cd9fb',
      fogNear: 96,
      fogFar: 235,
      sunColor: '#fde047',
      sunPos: [34, 42, -96],
      sunScale: 1.0,
      sunLightPos: [14, 24, 10],
      rimLightPos: [-10, 10, -12],
      shadowStretch: 1.0,
      aoOpacity: 0.34,
      planetRing: false,
      stars: false,
      clouds: true,
      cloudColor: '#ffffff',
      cloudOpacity: 0.92,
      balloons: true,
      towerGlow: '#fef9c3',
      beamOpacity: 0,
      beamColor: '#fef9c3',
      hemiSky: '#ffffff',
      hemiGround: '#fff0dd',
      hemiInt: 0.86,
      sunLightCol: '#fffdf5',
      sunLightInt: 0.88,
      rimCol: '#e0f2fe',
      rimInt: 0.32
    },
    sunset: {
      id: 'sunset',
      name: 'ゆうやけ',
      icon: '🌇',
      pitchA: '#2cb357',
      pitchB: '#239e4b',
      runoff: 'rgba(124, 45, 18, 0.25)',
      line: 'rgba(255, 247, 237, 0.94)',
      grain: 'rgba(254, 215, 170, 0.05)',
      outerGround: '#3f6212',
      basePlate: '#365314',
      baseFrame: '#6c2b10',
      baseTrim: '#f59e0b',
      standA: '#9a3412',
      standB: '#c2410c',
      standWall: '#7c2d12',
      pillarCol: '#fed7aa',
      roof: '#ffedd5',
      boards: ['#f97316', '#facc15', '#ec4899', '#ef4444', '#fb923c', '#a855f7'],
      treeLeaf: ['#b45309', '#d97706', '#65a30d', '#ea580c'],
      treeTrunk: '#5c2d16',
      showTrees: true,
      showOuterGround: true,
      sky: '#fb923c',
      skyZenith: '#312e81',
      skyMid: '#f97316',
      skyHorizon: '#fde047',
      fog: '#fdba74',
      fogNear: 88,
      fogFar: 225,
      sunColor: '#ef4444',
      sunPos: [22, 18, -98],
      sunScale: 1.38,
      sunLightPos: [24, 7.5, -26],
      rimLightPos: [-16, 12, 14],
      shadowStretch: 2.35,
      aoOpacity: 0.40,
      planetRing: false,
      stars: false,
      clouds: true,
      cloudColor: '#fed7aa',
      cloudOpacity: 0.86,
      balloons: true,
      towerGlow: '#fde047',
      beamOpacity: 0.09,
      beamColor: '#fde68a',
      hemiSky: '#ffedd5',
      hemiGround: '#fed7aa',
      hemiInt: 0.84,
      sunLightCol: '#ffedd5',
      sunLightInt: 0.98,
      rimCol: '#f472b6',
      rimInt: 0.44
    },
    night: {
      id: 'night',
      name: 'ナイター',
      icon: '🌙',
      pitchA: '#1ea355',
      pitchB: '#168c46',
      runoff: 'rgba(15, 23, 42, 0.42)',
      line: 'rgba(255, 255, 255, 0.96)',
      grain: 'rgba(186, 230, 253, 0.04)',
      outerGround: '#0f2922',
      basePlate: '#0c221d',
      baseFrame: '#334155',
      baseTrim: '#38bdf8',
      standA: '#1e1b4b',
      standB: '#312e81',
      standWall: '#0f172a',
      pillarCol: '#94a3b8',
      roof: '#cbd5e1',
      boards: ['#38bdf8', '#facc15', '#f43f5e', '#4ade80', '#c084fc', '#fb923c'],
      treeLeaf: ['#064e3b', '#065f46', '#115e59', '#0f766e'],
      treeTrunk: '#292524',
      showTrees: true,
      showOuterGround: true,
      sky: '#0b122b',
      skyZenith: '#020617',
      skyMid: '#0f172a',
      skyHorizon: '#1e3a8a',
      fog: '#172554',
      fogNear: 90,
      fogFar: 240,
      sunColor: '#fef08a',
      sunPos: [-30, 44, -96],
      sunScale: 0.92,
      sunLightPos: [-10, 26, 12],
      rimLightPos: [14, 14, -14],
      shadowStretch: 1.05,
      aoOpacity: 0.42,
      planetRing: false,
      stars: true,
      clouds: false,
      cloudColor: '#64748b',
      cloudOpacity: 0.35,
      balloons: true,
      towerGlow: '#ffffff',
      beamOpacity: 0.16,
      beamColor: '#e0f2fe',
      hemiSky: '#c7d2fe',
      hemiGround: '#1e293b',
      hemiInt: 0.72,
      sunLightCol: '#e0f2fe',
      sunLightInt: 0.92,
      rimCol: '#38bdf8',
      rimInt: 0.48
    },
    snow: {
      id: 'snow',
      name: 'ゆきぐに',
      icon: '⛄',
      pitchA: '#7cd4a0',
      pitchB: '#66c48d',
      runoff: 'rgba(226, 232, 240, 0.48)',
      line: 'rgba(255, 255, 255, 0.98)',
      grain: 'rgba(255, 255, 255, 0.16)',
      outerGround: '#dbeafe',
      basePlate: '#e2e8f0',
      baseFrame: '#64748b',
      baseTrim: '#38bdf8',
      standA: '#0284c7',
      standB: '#0ea5e9',
      standWall: '#0369a1',
      pillarCol: '#e2e8f0',
      roof: '#ffffff',
      boards: ['#38bdf8', '#ffffff', '#60a5fa', '#22d3ee', '#818cf8', '#f472b6'],
      treeLeaf: ['#f8fafc', '#e0f2fe', '#cbd5e1', '#93c5fd'],
      treeTrunk: '#57534e',
      showTrees: true,
      showOuterGround: true,
      sky: '#bae6fd',
      skyZenith: '#60a5fa',
      skyMid: '#bae6fd',
      skyHorizon: '#f1f5f9',
      fog: '#e0f2fe',
      fogNear: 84,
      fogFar: 215,
      sunColor: '#fffbeb',
      sunPos: [30, 38, -96],
      sunScale: 0.9,
      sunLightPos: [15, 19, -14],
      rimLightPos: [-12, 10, 12],
      shadowStretch: 1.28,
      aoOpacity: 0.30,
      planetRing: false,
      stars: false,
      clouds: true,
      cloudColor: '#f8fafc',
      cloudOpacity: 0.95,
      balloons: false,
      towerGlow: '#e0f2fe',
      beamOpacity: 0.05,
      beamColor: '#e0f2fe',
      hemiSky: '#f0f9ff',
      hemiGround: '#e2e8f0',
      hemiInt: 0.96,
      sunLightCol: '#f8fafc',
      sunLightInt: 0.82,
      rimCol: '#bae6fd',
      rimInt: 0.36
    },
    beach: {
      id: 'beach',
      name: 'ビーチ',
      icon: '🏖️',
      pitchA: '#34d374',
      pitchB: '#26bf64',
      runoff: 'rgba(245, 158, 11, 0.28)',
      line: 'rgba(255, 255, 255, 0.95)',
      grain: 'rgba(254, 240, 138, 0.06)',
      outerGround: '#38bdf8',
      basePlate: '#fde68a',
      baseFrame: '#b45309',
      baseTrim: '#fef08a',
      standA: '#0891b2',
      standB: '#06b6d4',
      standWall: '#155e75',
      pillarCol: '#fef3c7',
      roof: '#fef3c7',
      boards: ['#f43f5e', '#facc15', '#06b6d4', '#fb923c', '#22c55e', '#f472b6'],
      treeLeaf: ['#22c55e', '#4ade80', '#84cc16', '#16a34a'],
      treeTrunk: '#92400e',
      showTrees: true,
      showOuterGround: true,
      sky: '#38bdf8',
      skyZenith: '#0369a1',
      skyMid: '#0ea5e9',
      skyHorizon: '#a5f3fc',
      fog: '#7dd3fc',
      fogNear: 98,
      fogFar: 245,
      sunColor: '#fef08a',
      sunPos: [26, 46, -94],
      sunScale: 1.15,
      sunLightPos: [12, 28, 8],
      rimLightPos: [-12, 12, -10],
      shadowStretch: 1.0,
      aoOpacity: 0.34,
      planetRing: false,
      stars: false,
      clouds: true,
      cloudColor: '#ffffff',
      cloudOpacity: 0.92,
      balloons: true,
      towerGlow: '#fef9c3',
      beamOpacity: 0,
      beamColor: '#fef9c3',
      hemiSky: '#ffffff',
      hemiGround: '#fef3c7',
      hemiInt: 0.92,
      sunLightCol: '#fffbeb',
      sunLightInt: 0.96,
      rimCol: '#67e8f9',
      rimInt: 0.36
    },
    space: {
      id: 'space',
      name: 'うちゅう',
      icon: '🚀',
      pitchA: '#2e1065',
      pitchB: '#3b0764',
      runoff: 'rgba(15, 23, 42, 0.55)',
      line: 'rgba(56, 189, 248, 0.96)',
      grain: 'rgba(192, 132, 252, 0.08)',
      outerGround: '#09071a',
      basePlate: '#1e1b4b',
      baseFrame: '#312e81',
      baseTrim: '#22d3ee',
      standA: '#4c1d95',
      standB: '#6d28d9',
      standWall: '#2e1065',
      pillarCol: '#67e8f9',
      roof: '#38bdf8',
      boards: ['#22d3ee', '#e879f9', '#facc15', '#38bdf8', '#a855f7', '#4ade80'],
      treeLeaf: ['#a855f7', '#38bdf8', '#e879f9', '#22d3ee'],
      treeTrunk: '#4c1d95',
      showTrees: false,
      showOuterGround: false,
      sky: '#050816',
      skyZenith: '#02030a',
      skyMid: '#1e1b4b',
      skyHorizon: '#4c1d95',
      fog: '#1e1b4b',
      fogNear: 96,
      fogFar: 260,
      sunColor: '#38bdf8',
      sunPos: [28, 38, -96],
      sunScale: 1.55,
      sunLightPos: [16, 20, -18],
      rimLightPos: [-16, 12, 14],
      shadowStretch: 1.22,
      aoOpacity: 0.36,
      planetRing: true,
      stars: true,
      clouds: false,
      cloudColor: '#a855f7',
      cloudOpacity: 0.25,
      balloons: false,
      towerGlow: '#67e8f9',
      beamOpacity: 0.16,
      beamColor: '#a855f7',
      hemiSky: '#e0e7ff',
      hemiGround: '#3b0764',
      hemiInt: 0.78,
      sunLightCol: '#e0f2fe',
      sunLightInt: 0.92,
      rimCol: '#e879f9',
      rimInt: 0.52
    }
  };

  const WEATHER_TYPES = [
    { id: 'sunny', name: 'はれ',       icon: '☀️', desc: '☀️ はれ：とっても はしりやすい いい てんき！' },
    { id: 'rain',  name: 'あめ',       icon: '🌧️', desc: '🌧️ あめ：ぬれた しばで ボールが すべって よく ころがる！' },
    { id: 'snow',  name: 'ゆき',       icon: '❄️', desc: '❄️ ゆき：ふわふわの ゆきで ボールが はやく とまりやすい！' },
    { id: 'wind',  name: 'つよいかぜ', icon: '🍃', desc: '🍃 かぜ：ふわっとパスが よこかぜで グイッと まがる！' }
  ];

  /**
   * 11vs11 フルピッチ用テクスチャ生成（南北両側のペナルティエリア・ゴールエリア・白線を正確比率で描画）
   */
  function makeFullPitchTexture(pitchCfg, totalW, totalL, theme = null) {
    const t = theme || STADIUM_THEMES.day;
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 1024;
    const ctx = c.getContext('2d');

    const W = c.width;
    const H = c.height;

    // ワールド座標 (wx, wz) → キャンバス座標 (px, py)
    // PlaneGeometry は -Z が上（py = 0）、+Z が下（py = H）に対応
    const toX = (wx) => ((wx / totalW) + 0.5) * W;
    const toY = (wz) => ((wz / totalL) + 0.5) * H;
    const sx = W / totalW;
    const sy = H / totalL;

    // 芝生ベース（外側ランオフ込みのストライプ）
    const stripes = 22;
    const sh = H / stripes;
    for (let i = 0; i < stripes; i++) {
      ctx.fillStyle = i % 2 === 0 ? t.pitchA : t.pitchB;
      ctx.fillRect(0, i * sh, W, sh + 2);
    }

    // 芝のやさしいテクスチャ粒感（決定論的）
    ctx.fillStyle = t.grain || 'rgba(255, 255, 255, 0.045)';
    for (let i = 0; i < 320; i++) {
      const gx = (i * 197 + 23) % W;
      const gy = (i * 389 + 61) % H;
      ctx.fillRect(gx, gy, t.id === 'snow' ? 5 : 3, t.id === 'snow' ? 5 : 10);
    }

    // ピッチ外のトラック縁
    ctx.fillStyle = t.runoff || 'rgba(6, 78, 59, 0.22)';
    const xL = toX(-pitchCfg.halfW);
    const xR = toX(pitchCfg.halfW);
    const yT = toY(-pitchCfg.halfL);
    const yB = toY(pitchCfg.halfL);
    ctx.fillRect(0, 0, W, yT);
    ctx.fillRect(0, yB, W, H - yB);
    ctx.fillRect(0, yT, xL, yB - yT);
    ctx.fillRect(xR, yT, W - xR, yB - yT);

    // 白線（宇宙スタジアムではネオンシアンライン）
    ctx.strokeStyle = t.line || 'rgba(255, 255, 255, 0.92)';
    ctx.fillStyle = t.line || '#ffffff';
    ctx.lineWidth = 4.5;

    // 外枠タッチライン＆ゴールライン
    ctx.strokeRect(xL, yT, xR - xL, yB - yT);

    // ハーフウェイライン＆センターサークル
    const yMid = toY(0);
    const xMid = toX(0);
    ctx.beginPath();
    ctx.moveTo(xL, yMid);
    ctx.lineTo(xR, yMid);
    ctx.stroke();

    ctx.beginPath();
    ctx.ellipse(xMid, yMid, pitchCfg.centerCircleR * sx, pitchCfg.centerCircleR * sy, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(xMid, yMid, 5, 0, Math.PI * 2);
    ctx.fill();

    // 北側（相手ゴール側 -Z）ペナルティエリア＆ゴールエリア
    const penW = pitchCfg.penaltyW * sx;
    const penH = pitchCfg.penaltyD * sy;
    const gaW = pitchCfg.goalAreaW * sx;
    const gaH = pitchCfg.goalAreaD * sy;
    const penSpotTopY = toY(-pitchCfg.halfL + pitchCfg.penaltySpotD);
    const penSpotBotY = toY(pitchCfg.halfL - pitchCfg.penaltySpotD);

    // 北ペナルティエリア・ゴールエリア
    ctx.strokeRect(xMid - penW / 2, yT, penW, penH);
    ctx.strokeRect(xMid - gaW / 2, yT, gaW, gaH);
    ctx.beginPath();
    ctx.arc(xMid, penSpotTopY, 4.5, 0, Math.PI * 2);
    ctx.fill();
    // 北ペナルティアーク
    ctx.beginPath();
    ctx.ellipse(xMid, penSpotTopY, 7.2 * sx, 7.2 * sy, 0, 0.19 * Math.PI, 0.81 * Math.PI);
    ctx.stroke();

    // 南側（自陣ゴール側 +Z）ペナルティエリア＆ゴールエリア
    ctx.strokeRect(xMid - penW / 2, yB - penH, penW, penH);
    ctx.strokeRect(xMid - gaW / 2, yB - gaH, gaW, gaH);
    ctx.beginPath();
    ctx.arc(xMid, penSpotBotY, 4.5, 0, Math.PI * 2);
    ctx.fill();
    // 南ペナルティアーク
    ctx.beginPath();
    ctx.ellipse(xMid, penSpotBotY, 7.2 * sx, 7.2 * sy, 0, 1.19 * Math.PI, 1.81 * Math.PI);
    ctx.stroke();

    // 四隅コーナーアーク
    const cr = 1.6 * sx;
    ctx.beginPath(); ctx.arc(xL, yT, cr, 0, Math.PI * 0.5); ctx.stroke();
    ctx.beginPath(); ctx.arc(xR, yT, cr, Math.PI * 0.5, Math.PI); ctx.stroke();
    ctx.beginPath(); ctx.arc(xR, yB, cr, Math.PI, Math.PI * 1.5); ctx.stroke();
    ctx.beginPath(); ctx.arc(xL, yB, cr, Math.PI * 1.5, Math.PI * 2); ctx.stroke();

    // ピッチサイド：両チームベンチ前のテクニカルエリア破線枠（DIO-05：追加ドローコール 0！）
    // 後半コートチェンジ時は pitchMesh.rotation.z = Math.PI とベンチ反転が同時連動するため完全一致
    ctx.save();
    ctx.lineWidth = 2.6;
    ctx.setLineDash([6, 5]);
    const techX1 = toX(-pitchCfg.halfW - 5.2);
    const techX2 = toX(-pitchCfg.halfW - 1.0);
    [-12, 12].forEach((bz) => {
      const ty1 = toY(bz - 5.2);
      const ty2 = toY(bz + 5.2);
      ctx.strokeRect(techX1, ty1, techX2 - techX1, ty2 - ty1);
    });
    // ハーフウェイ脇の交代エリア小ライン
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(toX(-pitchCfg.halfW - 1.8), toY(0));
    ctx.lineTo(toX(-pitchCfg.halfW - 0.5), toY(0));
    ctx.stroke();
    ctx.restore();

    const tex = applySRGB(new THREE.CanvasTexture(c));
    tex.anisotropy = 2;
    return tex;
  }

  /** 電光スコアボードの動的テキストテクスチャを描画 */
  function drawDynamicScoreboard(canvas, homeScore, awayScore, clockText, bannerText) {
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, '#0f172a');
    g.addColorStop(0.5, '#1e3a8a');
    g.addColorStop(1, '#0f172a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 8;
    ctx.strokeRect(6, 6, W - 12, H - 12);

    if (bannerText) {
      ctx.fillStyle = '#fde047';
      ctx.font = '900 54px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(bannerText, W / 2, H / 2);
      return;
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    ctx.fillStyle = '#60a5fa';
    ctx.font = '900 28px sans-serif';
    ctx.fillText('キミ', 96, 38);

    ctx.fillStyle = '#f87171';
    ctx.font = '900 26px sans-serif';
    ctx.fillText('ライバル', W - 96, 38);

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 52px sans-serif';
    ctx.fillText(`${homeScore}  -  ${awayScore}`, W / 2, 72);

    ctx.fillStyle = '#fde047';
    ctx.font = '900 24px sans-serif';
    ctx.fillText(clockText || '03:00', W / 2, 126);
  }

  /* =========================================================================
     ジオラマ表現ビルダー群（DIO-01 / 02 / 04 / 05 / 11 / 15 / 16）
     すべて Fire HD 8（第12世代）向けに InstancedMesh 統合・静的描画主体で超軽量化
     ========================================================================= */

  /** DIO-02：建築・小物用の柔らかい擬似接地影（ベイクドAO）テクスチャ（64×64・1枚共有） */
  function makeSoftAOPlaneTexture() {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 64, 64);
    // 楕円〜角丸矩形の中央が濃く縁がふんわり消えるソフト接地影
    const g = ctx.createRadialGradient(32, 32, 6, 32, 32, 31);
    g.addColorStop(0.0, 'rgba(15, 23, 42, 0.85)');
    g.addColorStop(0.55, 'rgba(15, 23, 42, 0.52)');
    g.addColorStop(0.82, 'rgba(15, 23, 42, 0.16)');
    g.addColorStop(1.0, 'rgba(15, 23, 42, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  }

  /** DIO-15：ナイター遠景ビルの光る窓明かりテクスチャ（128×128・1枚共有） */
  function makeNightCityWindowTexture() {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#0b1530';
    ctx.fillRect(0, 0, 128, 128);
    // 屋上付近は暗く、中腹〜下層に温かな窓明かりドットを規則＋少しランダムに配置
    const cols = ['#fef08a', '#fde047', '#e0f2fe', '#fed7aa', '#ffffff'];
    for (let row = 2; row < 15; row++) {
      for (let colIdx = 1; colIdx < 11; colIdx++) {
        const hash = (row * 37 + colIdx * 73 + row * colIdx * 11) % 19;
        if (hash < 7) {
          ctx.fillStyle = cols[hash % cols.length];
          ctx.fillRect(colIdx * 11 + 1, row * 8 + 2, 6, 4);
        }
      }
    }
    const tex = applySRGB(new THREE.CanvasTexture(c));
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    return tex;
  }

  /** DIO-11：空の3段グラデーションドーム（低ポリ16×10・頂点カラー・+1ドローコール・更新0） */
  function buildSkyGradientDome() {
    const geo = new THREE.SphereGeometry(195, 16, 10);
    const posAttr = geo.attributes.position;
    const colors = new Float32Array(posAttr.count * 3);
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = -10;
    mesh.frustumCulled = false;

    const cZenith = new THREE.Color();
    const cMid = new THREE.Color();
    const cHoriz = new THREE.Color();
    const cBelow = new THREE.Color();
    const cCloudy = new THREE.Color();
    const cOut = new THREE.Color();

    function applyColors(theme, weatherId) {
      cZenith.set(theme.skyZenith || theme.sky || '#0284c7');
      cMid.set(theme.skyMid || theme.sky || '#38bdf8');
      cHoriz.set(theme.skyHorizon || theme.fog || '#bae6fd');
      if (weatherId === 'rain') {
        const k = (theme.id === 'night' || theme.id === 'space') ? 0.16 : 0.42;
        cCloudy.set('#475569');
        cZenith.lerp(cCloudy, k);
        cMid.lerp(cCloudy, k * 0.95);
        cHoriz.lerp(cCloudy.set('#64748b'), k * 0.9);
      } else if (weatherId === 'snow') {
        const k = (theme.id === 'night' || theme.id === 'space') ? 0.10 : 0.28;
        cCloudy.set('#cbd5e1');
        cZenith.lerp(cCloudy, k);
        cMid.lerp(cCloudy, k);
        cHoriz.lerp(cCloudy.set('#e2e8f0'), k * 0.95);
      }
      cBelow.copy(cHoriz).multiplyScalar(theme.id === 'space' ? 0.45 : 0.78);

      const colAttr = geo.attributes.color;
      for (let i = 0; i < posAttr.count; i++) {
        const ny = posAttr.getY(i) / 195;
        if (ny < 0) {
          const b = Math.min(1, -ny * 2.2);
          cOut.copy(cHoriz).lerp(cBelow, b);
        } else if (ny <= 0.34) {
          const t = ny / 0.34;
          cOut.copy(cHoriz).lerp(cMid, t * t * (3 - 2 * t));
        } else {
          const t = Math.min(1, (ny - 0.34) / 0.66);
          cOut.copy(cMid).lerp(cZenith, t);
        }
        colAttr.setXYZ(i, cOut.r, cOut.g, cOut.b);
      }
      colAttr.needsUpdate = true;
    }

    return { mesh, applyColors };
  }

  /** DIO-01：4面スタンドの背面壁・屋根支柱・梁ブラケット・電光板支柱（計+3ドローコール・更新0） */
  function buildStandSupportsAndWalls(fenceX, fenceZ, wallMat, pillarMat) {
    const group = new THREE.Group();
    const d = new THREE.Object3D();

    // 1. 4面背面壁（1 InstancedMesh）
    const wallsInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 7.9, 1), wallMat, 4);
    const wallSpecs = [
      { x: 0, z: -(fenceZ + 8.95), sx: 71.6, sz: 0.9 },
      { x: 0, z:  (fenceZ + 8.95), sx: 71.6, sz: 0.9 },
      { x: -(fenceX + 8.95), z: 0, sx: 0.9, sz: 99.6 },
      { x:  (fenceX + 8.95), z: 0, sx: 0.9, sz: 99.6 }
    ];
    wallSpecs.forEach((w, i) => {
      d.position.set(w.x, 3.95, w.z);
      d.rotation.set(0, 0, 0);
      d.scale.set(w.sx, 1, w.sz);
      d.updateMatrix();
      wallsInst.setMatrixAt(i, d.matrix);
    });
    wallsInst.instanceMatrix.needsUpdate = true;
    group.add(wallsInst);

    // 2. 屋根支柱（北南7本×2＋東西9本×2＋四隅コーナー柱4本＋電光板支柱2本＝38本を 1 InstancedMesh）
    const pillarSpecs = [];
    const bracketSpecs = [];
    // 北・南スタンドの背面支柱＆屋根持ち送り梁
    for (let k = 0; k < 7; k++) {
      const px = -33 + k * 11;
      [-1, 1].forEach((sgn) => {
        pillarSpecs.push({ x: px, y: 4.0, z: sgn * (fenceZ + 8.45), sy: 1.0, rScale: 1.0 });
        bracketSpecs.push({
          x: px, y: 7.75, z: sgn * (fenceZ + 6.4),
          rx: -sgn * 0.22, ry: 0, rz: 0, sx: 0.34, sy: 0.34, sz: 4.4
        });
      });
    }
    // 西・東スタンドの背面支柱＆屋根持ち送り梁
    for (let k = 0; k < 9; k++) {
      const pz = -46 + k * 11.5;
      [-1, 1].forEach((sgn) => {
        pillarSpecs.push({ x: sgn * (fenceX + 8.45), y: 4.0, z: pz, sy: 1.0, rScale: 1.0 });
        bracketSpecs.push({
          x: sgn * (fenceX + 6.4), y: 7.75, z: pz,
          rx: 0, ry: 0, rz: sgn * 0.22, sx: 4.4, sy: 0.34, sz: 0.34
        });
      });
    }
    // スタンド四隅の補強コーナー柱4本
    [
      [-35.4, -(fenceZ + 8.6)], [35.4, -(fenceZ + 8.6)],
      [-35.4,  (fenceZ + 8.6)], [35.4,  (fenceZ + 8.6)]
    ].forEach(([cx, cz]) => {
      pillarSpecs.push({ x: cx, y: 4.05, z: cz, sy: 1.02, rScale: 1.35 });
    });
    // 北電光スコアボードを支える屋根上支柱2本（宙浮き解消）
    [-5.2, 5.2].forEach((sx) => {
      pillarSpecs.push({ x: sx, y: 10.2, z: -(fenceZ + 7.4), sy: 0.56, rScale: 1.15 });
    });

    const pillarsInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.28, 0.34, 8.0, 6),
      pillarMat,
      pillarSpecs.length
    );
    pillarSpecs.forEach((p, i) => {
      d.position.set(p.x, p.y, p.z);
      d.rotation.set(0, 0, 0);
      d.scale.set(p.rScale, p.sy, p.rScale);
      d.updateMatrix();
      pillarsInst.setMatrixAt(i, d.matrix);
    });
    pillarsInst.instanceMatrix.needsUpdate = true;
    group.add(pillarsInst);

    const bracketsInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      pillarMat,
      bracketSpecs.length
    );
    bracketSpecs.forEach((b, i) => {
      d.position.set(b.x, b.y, b.z);
      d.rotation.set(b.rx, b.ry, b.rz);
      d.scale.set(b.sx, b.sy, b.sz);
      d.updateMatrix();
      bracketsInst.setMatrixAt(i, d.matrix);
    });
    bracketsInst.instanceMatrix.needsUpdate = true;
    group.add(bracketsInst);

    return { group };
  }

  /** DIO-02：建築＆ベンチ小物の擬似接地影（ベイクドAOプレーン：+2ドローコール・更新0） */
  function buildStadiumBakedAO(pitchCfg, fenceX, fenceZ) {
    const aoTex = makeSoftAOPlaneTexture();
    const aoMat = new THREE.MeshBasicMaterial({
      map: aoTex,
      transparent: true,
      opacity: 0.34,
      depthWrite: false
    });
    const planeGeo = new THREE.PlaneGeometry(1, 1);
    planeGeo.rotateX(-Math.PI / 2);
    const d = new THREE.Object3D();

    // 1. 静的建築用 AO（南北ゴール2＋看板4面＋スタンド前縁4＋背面壁4＋照明タワー4＝18枚を1ドローコール）
    const staticSlots = [
      // 南北ゴール枠＆ネット下
      { x: 0, z: -pitchCfg.halfL - pitchCfg.goalDepth * 0.48, sx: pitchCfg.goalWidth + 1.8, sz: pitchCfg.goalDepth + 1.6 },
      { x: 0, z:  pitchCfg.halfL + pitchCfg.goalDepth * 0.48, sx: pitchCfg.goalWidth + 1.8, sz: pitchCfg.goalDepth + 1.6 },
      // 広告フェンス看板4面
      { x: 0, z: -fenceZ, sx: 68, sz: 2.2 },
      { x: 0, z:  fenceZ, sx: 68, sz: 2.2 },
      { x: -fenceX, z: 0, sx: 2.2, sz: 98 },
      { x:  fenceX, z: 0, sx: 2.2, sz: 98 },
      // スタンド前縁＆背面壁の接地影
      { x: 0, z: -(fenceZ + 2.4), sx: 72, sz: 4.5 },
      { x: 0, z:  (fenceZ + 2.4), sx: 72, sz: 4.5 },
      { x: -(fenceX + 2.4), z: 0, sx: 4.5, sz: 100 },
      { x:  (fenceX + 2.4), z: 0, sx: 4.5, sz: 100 },
      { x: 0, z: -(fenceZ + 9.2), sx: 74, sz: 3.4 },
      { x: 0, z:  (fenceZ + 9.2), sx: 74, sz: 3.4 },
      { x: -(fenceX + 9.2), z: 0, sx: 3.4, sz: 102 },
      { x:  (fenceX + 9.2), z: 0, sx: 3.4, sz: 102 },
      // 照明タワー4基の根元
      { x: -fenceX - 4, z: -fenceZ - 4, sx: 3.6, sz: 3.6 },
      { x:  fenceX + 4, z: -fenceZ - 4, sx: 3.6, sz: 3.6 },
      { x: -fenceX - 4, z:  fenceZ + 4, sx: 3.6, sz: 3.6 },
      { x:  fenceX + 4, z:  fenceZ + 4, sx: 3.6, sz: 3.6 }
    ];
    const staticAO = new THREE.InstancedMesh(planeGeo, aoMat, staticSlots.length);
    staticSlots.forEach((s, i) => {
      d.position.set(s.x, 0.014, s.z);
      d.rotation.set(0, 0, 0);
      d.scale.set(s.sx, 1, s.sz);
      d.updateMatrix();
      staticAO.setMatrixAt(i, d.matrix);
    });
    staticAO.instanceMatrix.needsUpdate = true;

    // 2. ベンチ＆ピッチサイド小物用 AO（benchesGroup へ入れて後半コートチェンジに自動追従！）
    const bx = -pitchCfg.halfW - 3.6;
    const benchSlots = [
      { x: bx, z:  12, sx: 3.2, sz: 9.6 },
      { x: bx, z: -12, sx: 3.2, sz: 9.6 },
      { x: -pitchCfg.halfW - 2.15, z:  7.3, sx: 1.4, sz: 1.4 }, // ホーム監督足元
      { x: -pitchCfg.halfW - 2.15, z: -7.3, sx: 1.4, sz: 1.4 }, // アウェイ監督足元
      { x: -pitchCfg.halfW - 2.9,  z:  16.6, sx: 1.6, sz: 1.6 }, // ホームクーラー
      { x: -pitchCfg.halfW - 2.9,  z: -16.6, sx: 1.6, sz: 1.6 }, // アウェイクーラー
      { x: -pitchCfg.halfW - 3.8,  z:  0,    sx: 2.0, sz: 3.4 }  // 予備ボールラック
    ];
    const benchAO = new THREE.InstancedMesh(planeGeo, aoMat, benchSlots.length);
    benchSlots.forEach((s, i) => {
      d.position.set(s.x, 0.016, s.z);
      d.rotation.set(0, 0, 0);
      d.scale.set(s.sx, 1, s.sz);
      d.updateMatrix();
      benchAO.setMatrixAt(i, d.matrix);
    });
    benchAO.instanceMatrix.needsUpdate = true;

    return {
      staticAO,
      benchAO,
      setOpacity(op) {
        aoMat.opacity = op;
      }
    };
  }

  /** DIO-16：木枠付きジオラマ台座＆外周ミニチュア並木（+5ドローコール・宇宙時並木非表示で+3・更新0） */
  function buildDioramaBaseAndTrees() {
    const group = new THREE.Group();
    const d = new THREE.Object3D();
    const col = new THREE.Color();

    // 1. 厚みあるジオラマ土台プレート（上面 y = -0.06 でピッチの直下に密着）
    const basePlateMat = new THREE.MeshLambertMaterial({ color: '#166534' });
    const basePlate = new THREE.Mesh(new THREE.BoxGeometry(116, 1.5, 150), basePlateMat);
    basePlate.position.set(0, -0.81, 0);
    group.add(basePlate);

    // 2. 木製ジオラマ額縁フレーム 4辺（1 InstancedMesh）
    const frameMat = Soccer3D.makeToonMaterial('#78350f');
    const frameInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 3.4, 1), frameMat, 4);
    [
      { x: 0, z: -76.2, sx: 120.8, sz: 2.4 },
      { x: 0, z:  76.2, sx: 120.8, sz: 2.4 },
      { x: -59.2, z: 0, sx: 2.4, sz: 150.0 },
      { x:  59.2, z: 0, sx: 2.4, sz: 150.0 }
    ].forEach((f, i) => {
      d.position.set(f.x, -1.45, f.z);
      d.rotation.set(0, 0, 0);
      d.scale.set(f.sx, 1, f.sz);
      d.updateMatrix();
      frameInst.setMatrixAt(i, d.matrix);
    });
    frameInst.instanceMatrix.needsUpdate = true;
    group.add(frameInst);

    // 3. 額縁天面のゴールド／宇宙ネオン飾りトリム 4辺（1 InstancedMesh）
    const trimMat = new THREE.MeshBasicMaterial({ color: '#d97706' });
    const trimInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.22, 1), trimMat, 4);
    [
      { x: 0, z: -76.2, sx: 119.6, sz: 0.65 },
      { x: 0, z:  76.2, sx: 119.6, sz: 0.65 },
      { x: -59.2, z: 0, sx: 0.65, sz: 152.2 },
      { x:  59.2, z: 0, sx: 0.65, sz: 152.2 }
    ].forEach((f, i) => {
      d.position.set(f.x, 0.30, f.z);
      d.rotation.set(0, 0, 0);
      d.scale.set(f.sx, 1, f.sz);
      d.updateMatrix();
      trimInst.setMatrixAt(i, d.matrix);
    });
    trimInst.instanceMatrix.needsUpdate = true;
    group.add(trimInst);

    // 4. スタジアム外周のトイ風ミニチュア並木 44本（幹1 + 葉1 = +2ドローコール・更新0）
    const treeSlots = [];
    // 東西外周（12本×2）
    for (let i = 0; i < 12; i++) {
      const tz = -59 + (i / 11) * 118;
      const jitter = ((i % 3) - 1) * 1.4;
      const sc = 0.85 + ((i * 7) % 5) * 0.10;
      treeSlots.push({ x: -51.4 + jitter, z: tz, sc, rot: i * 1.1 });
      treeSlots.push({ x:  51.4 - jitter, z: tz, sc: 0.85 + (((i + 2) * 7) % 5) * 0.10, rot: i * 1.7 });
    }
    // 南北外周（10本×2）
    for (let i = 0; i < 10; i++) {
      const tx = -44 + (i / 9) * 88;
      const jitter = ((i % 3) - 1) * 1.3;
      const sc = 0.84 + ((i * 5) % 5) * 0.11;
      treeSlots.push({ x: tx, z: -68.4 + jitter, sc, rot: i * 0.9 });
      treeSlots.push({ x: tx, z:  68.4 - jitter, sc: 0.84 + (((i + 3) * 5) % 5) * 0.11, rot: i * 1.4 });
    }
    const trunkMat = Soccer3D.makeToonMaterial('#78350f');
    const leafMat = Soccer3D.makeToonMaterial('#ffffff');
    const trunksInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.28, 0.42, 2.5, 6),
      trunkMat,
      treeSlots.length
    );
    const leavesInst = new THREE.InstancedMesh(
      new THREE.DodecahedronGeometry(1.95, 0),
      leafMat,
      treeSlots.length
    );
    treeSlots.forEach((tr, i) => {
      d.position.set(tr.x, 1.2 * tr.sc - 0.06, tr.z);
      d.rotation.set(0, tr.rot, 0);
      d.scale.set(tr.sc, tr.sc, tr.sc);
      d.updateMatrix();
      trunksInst.setMatrixAt(i, d.matrix);

      d.position.set(tr.x, 3.35 * tr.sc - 0.06, tr.z);
      d.rotation.set(tr.rot * 0.3, tr.rot, 0);
      d.scale.set(tr.sc * 1.05, tr.sc * 1.15, tr.sc * 1.05);
      d.updateMatrix();
      leavesInst.setMatrixAt(i, d.matrix);
    });
    trunksInst.instanceMatrix.needsUpdate = true;
    leavesInst.instanceMatrix.needsUpdate = true;
    group.add(trunksInst, leavesInst);

    function applyTheme(theme) {
      basePlateMat.color.set(theme.basePlate || theme.outerGround || '#166534');
      frameMat.color.set(theme.baseFrame || '#78350f');
      trimMat.color.set(theme.baseTrim || '#d97706');
      const showT = theme.showTrees !== false;
      trunksInst.visible = showT;
      leavesInst.visible = showT;
      if (showT) {
        trunkMat.color.set(theme.treeTrunk || '#78350f');
        const leafPal = theme.treeLeaf || ['#16a34a', '#22c55e', '#15803d', '#4ade80'];
        for (let i = 0; i < treeSlots.length; i++) {
          leavesInst.setColorAt(i, col.set(leafPal[i % leafPal.length]));
        }
        if (leavesInst.instanceColor) leavesInst.instanceColor.needsUpdate = true;
      }
    }

    return { group, applyTheme };
  }

  /**
   * DIO-04 & DIO-05：無人の3Dベンチに「監督2人＋控え選手8人」＆ピッチサイド小物
   * すべて benchesGroup 内に配置するため、後半コートチェンジ時に180°自動反転！
   * 監督・控えはパーツ別 5 InstancedMesh（+5ドローコール・通常時CPU更新 0・ゴール時のみ大喜び！）
   */
  function buildBenchCrewAndSideProps(pitchCfg) {
    const group = new THREE.Group();
    const d = new THREE.Object3D();
    const col = new THREE.Color();

    const bx = -pitchCfg.halfW - 3.6; // -31.6
    const seatX = bx - 0.25;          // -31.85

    // 10人（各チーム：座り控え4人＋立ち監督1人）
    const people = [];
    const hairPal = ['#4a2c18', '#1e293b', '#7c3f1d', '#334155'];
    [
      { team: 'home', baseZ: 12, coachZ: 7.3, bibCol: '#bef264', coachJacket: '#1e3a8a', shortsCol: '#1e3a8a', capCol: '#2563eb' },
      { team: 'away', baseZ: -12, coachZ: -7.3, bibCol: '#fb923c', coachJacket: '#7f1d1d', shortsCol: '#7f1d1d', capCol: '#dc2626' }
    ].forEach((tDef, ti) => {
      // 控え選手4人（座り姿・蛍光ビブス）
      [-2.55, -0.85, 0.85, 2.55].forEach((dz, idx) => {
        people.push({
          team: tDef.team,
          isCoach: false,
          x: seatX + 0.04,
          baseY: 0.72,
          z: tDef.baseZ + dz,
          torsoCol: tDef.bibCol,
          legCol: tDef.shortsCol,
          hairCol: hairPal[(idx + ti * 2) % hairPal.length],
          phase: idx * 0.9 + ti * 2.1
        });
      });
      // 監督1人（立ち姿・テクニカルエリア内）
      people.push({
        team: tDef.team,
        isCoach: true,
        x: -pitchCfg.halfW - 2.15,
        baseY: 0.0,
        z: tDef.coachZ,
        torsoCol: tDef.coachJacket,
        legCol: '#1e293b',
        hairCol: tDef.capCol,
        phase: 0.35 + ti * 1.5
      });
    });

    const headInst = new THREE.InstancedMesh(new THREE.SphereGeometry(0.34, 8, 6), Soccer3D.makeToonMaterial('#ffe0bd'), people.length);
    const hairInst = new THREE.InstancedMesh(new THREE.SphereGeometry(0.36, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.58), Soccer3D.makeToonMaterial('#ffffff'), people.length);
    const torsoInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.24, 0.30, 0.56, 8), Soccer3D.makeToonMaterial('#ffffff'), people.length);
    const legInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.11, 0.10, 0.48, 6), Soccer3D.makeToonMaterial('#ffffff'), people.length * 2);
    const armInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.09, 0.08, 0.46, 6), Soccer3D.makeToonMaterial('#ffffff'), people.length * 2);

    const applyCrewColors = (homeMain, awayMain) => {
      for (let i = 0; i < people.length; i++) {
        const p = people[i];
        const teamCol = p.team === 'home' ? (homeMain || '#2563eb') : (awayMain || '#dc2626');
        const torsoColor = p.isCoach ? teamCol : p.torsoCol;
        const hairColor = p.isCoach ? teamCol : p.hairCol;
        torsoInst.setColorAt(i, col.set(torsoColor));
        hairInst.setColorAt(i, col.set(hairColor));
        legInst.setColorAt(i * 2, col.set(p.isCoach ? '#1e293b' : teamCol));
        legInst.setColorAt(i * 2 + 1, col.set(p.isCoach ? '#1e293b' : teamCol));
        armInst.setColorAt(i * 2, col.set(torsoColor));
        armInst.setColorAt(i * 2 + 1, col.set(torsoColor));
      }
      if (torsoInst.instanceColor) torsoInst.instanceColor.needsUpdate = true;
      if (hairInst.instanceColor) hairInst.instanceColor.needsUpdate = true;
      if (legInst.instanceColor) legInst.instanceColor.needsUpdate = true;
      if (armInst.instanceColor) armInst.instanceColor.needsUpdate = true;
    };

    const writePose = (clockTime, cheerAmt, cheerTeam) => {
      for (let i = 0; i < people.length; i++) {
        const p = people[i];
        const excited = cheerAmt > 0 && (cheerTeam === 'both' || cheerTeam === p.team);
        const hopAmp = excited ? (p.isCoach ? 0.56 : 0.40) : (cheerAmt > 0 ? 0.08 : 0);
        const hop = hopAmp > 0 ? Math.abs(Math.sin(clockTime * 11.5 + p.phase)) * hopAmp : 0;
        const torsoY = (p.isCoach ? 0.88 : p.baseY + 0.28) + hop;

        // 胴体
        d.position.set(p.x, torsoY, p.z);
        d.rotation.set(0, 0, p.isCoach ? (excited ? -0.14 : -0.06) : 0);
        d.scale.set(1, p.isCoach ? 1.12 : 1.0, 1);
        d.updateMatrix();
        torsoInst.setMatrixAt(i, d.matrix);

        // 頭
        d.position.set(p.x + 0.03, torsoY + (p.isCoach ? 0.54 : 0.48), p.z);
        d.rotation.set(0, 0, 0);
        d.scale.set(1, 1, 1);
        d.updateMatrix();
        headInst.setMatrixAt(i, d.matrix);

        // 髪／監督キャップ
        d.position.set(p.x + 0.03, torsoY + (p.isCoach ? 0.58 : 0.51), p.z);
        d.rotation.set(0, 0, p.isCoach ? -0.18 : 0);
        d.scale.set(1.04, 1.04, 1.04);
        d.updateMatrix();
        hairInst.setMatrixAt(i, d.matrix);

        // 両脚（控えは前へ投げ出して座る・監督は直立）
        for (let s = 0; s < 2; s++) {
          const zOff = s === 0 ? -0.14 : 0.14;
          if (p.isCoach) {
            d.position.set(p.x, 0.30 + hop * 0.85, p.z + zOff);
            d.rotation.set(0, 0, excited ? (s === 0 ? 0.22 : -0.22) : 0);
          } else {
            d.position.set(p.x + 0.28, 0.40 + hop * 0.75, p.z + zOff);
            d.rotation.set(0, 0, 0.92);
          }
          d.scale.set(1, 1, 1);
          d.updateMatrix();
          legInst.setMatrixAt(i * 2 + s, d.matrix);
        }

        // 両腕（平常時：監督はピッチ指示／控えは膝付近、ゴール時：バンザイ！）
        for (let s = 0; s < 2; s++) {
          const zSign = s === 0 ? -1 : 1;
          if (excited) {
            const wave = Math.sin(clockTime * 15 + p.phase + s) * 0.28;
            d.position.set(p.x + 0.06, torsoY + 0.32, p.z + zSign * 0.32);
            d.rotation.set(zSign * (0.45 + wave), 0, -0.22);
          } else if (p.isCoach && s === 1) {
            // 監督の片手はピッチ方向へ指示ポーズ！
            d.position.set(p.x + 0.26, torsoY + 0.08, p.z + zSign * 0.28);
            d.rotation.set(0, 0, 1.25);
          } else {
            d.position.set(p.x + 0.08, torsoY - 0.02, p.z + zSign * 0.30);
            d.rotation.set(zSign * 0.22, 0, 0.25);
          }
          d.scale.set(1, 1, 1);
          d.updateMatrix();
          armInst.setMatrixAt(i * 2 + s, d.matrix);
        }
      }
      torsoInst.instanceMatrix.needsUpdate = true;
      headInst.instanceMatrix.needsUpdate = true;
      hairInst.instanceMatrix.needsUpdate = true;
      legInst.instanceMatrix.needsUpdate = true;
      armInst.instanceMatrix.needsUpdate = true;
    };

    applyCrewColors('#2563eb', '#dc2626');
    writePose(0, 0, 'both');
    group.add(headInst, hairInst, torsoInst, legInst, armInst);

    // === DIO-05：ピッチサイド小物（クーラーボックス2基・給水ボトル12本・予備ボールラック＆予備ボール6個・第4審判台） ===
    // 1. 箱物一式（クーラー本体2＋フタ2＋ボールラック棚2＋第4審判ミニ台2＝8箱を 1 InstancedMesh）
    const boxProps = [
      // ホームクーラー（本体＆青フタ）
      { x: -pitchCfg.halfW - 2.9, y: 0.28, z:  16.6, sx: 0.95, sy: 0.56, sz: 0.68, c: '#f8fafc' },
      { x: -pitchCfg.halfW - 2.9, y: 0.59, z:  16.6, sx: 1.00, sy: 0.10, sz: 0.72, c: '#2563eb' },
      // アウェイクーラー（本体＆赤フタ）
      { x: -pitchCfg.halfW - 2.9, y: 0.28, z: -16.6, sx: 0.95, sy: 0.56, sz: 0.68, c: '#f8fafc' },
      { x: -pitchCfg.halfW - 2.9, y: 0.59, z: -16.6, sx: 1.00, sy: 0.10, sz: 0.72, c: '#ef4444' },
      // ハーフウェイ脇の予備ボールラック（枠台＆支柱）
      { x: -pitchCfg.halfW - 3.8, y: 0.36, z: 0.0, sx: 0.85, sy: 0.10, sz: 2.6, c: '#94a3b8' },
      { x: -pitchCfg.halfW - 3.8, y: 0.86, z: 0.0, sx: 0.85, sy: 0.10, sz: 2.6, c: '#94a3b8' },
      // 第4審判ミニ交代ボード台（ハーフウェイ脇）
      { x: -pitchCfg.halfW - 2.4, y: 0.52, z: 0.0, sx: 0.18, sy: 1.04, sz: 0.18, c: '#334155' },
      { x: -pitchCfg.halfW - 2.4, y: 1.06, z: 0.0, sx: 0.14, sy: 0.52, sz: 0.95, c: '#0f172a' }
    ];
    const propsBoxInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), Soccer3D.makeToonMaterial('#ffffff'), boxProps.length);
    boxProps.forEach((bp, i) => {
      d.position.set(bp.x, bp.y, bp.z);
      d.rotation.set(0, 0, 0);
      d.scale.set(bp.sx, bp.sy, bp.sz);
      d.updateMatrix();
      propsBoxInst.setMatrixAt(i, d.matrix);
      propsBoxInst.setColorAt(i, col.set(bp.c));
    });
    propsBoxInst.instanceMatrix.needsUpdate = true;
    if (propsBoxInst.instanceColor) propsBoxInst.instanceColor.needsUpdate = true;
    group.add(propsBoxInst);

    // 2. 給水スクイズボトル12本（各ベンチ前＆クーラー脇に6本ずつ・1 InstancedMesh）
    const bottleSlots = [];
    const homeBottleCols = ['#38bdf8', '#facc15', '#ffffff', '#2563eb', '#38bdf8', '#facc15'];
    const awayBottleCols = ['#fb7185', '#facc15', '#ffffff', '#ef4444', '#fb923c', '#ffffff'];
    for (let i = 0; i < 6; i++) {
      bottleSlots.push({ x: -pitchCfg.halfW - 2.25 - (i % 2) * 0.28, z: 15.6 - i * 0.48, c: homeBottleCols[i] });
      bottleSlots.push({ x: -pitchCfg.halfW - 2.25 - (i % 2) * 0.28, z: -15.6 + i * 0.48, c: awayBottleCols[i] });
    }
    const bottlesInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.08, 0.09, 0.34, 6), Soccer3D.makeToonMaterial('#ffffff'), bottleSlots.length);
    bottleSlots.forEach((bt, i) => {
      d.position.set(bt.x, 0.17, bt.z);
      d.rotation.set(0, 0, 0);
      d.scale.set(1, 1, 1);
      d.updateMatrix();
      bottlesInst.setMatrixAt(i, d.matrix);
      bottlesInst.setColorAt(i, col.set(bt.c));
    });
    bottlesInst.instanceMatrix.needsUpdate = true;
    if (bottlesInst.instanceColor) bottlesInst.instanceColor.needsUpdate = true;
    group.add(bottlesInst);

    // 3. 予備サッカーボール6個（ラック2段×3個・1 InstancedMesh）
    const spareBallsInst = new THREE.InstancedMesh(new THREE.SphereGeometry(0.32, 8, 6), Soccer3D.makeToonMaterial('#f8fafc'), 6);
    let bi = 0;
    [0.64, 1.14].forEach((by) => {
      [-0.78, 0.0, 0.78].forEach((bz) => {
        d.position.set(-pitchCfg.halfW - 3.8, by, bz);
        d.rotation.set(0, 0, 0);
        d.scale.set(1, 1, 1);
        d.updateMatrix();
        spareBallsInst.setMatrixAt(bi++, d.matrix);
      });
    });
    spareBallsInst.instanceMatrix.needsUpdate = true;
    group.add(spareBallsInst);

    return {
      group,
      setTeamColors(homeHex, awayHex) {
        applyCrewColors(homeHex, awayHex);
        // クーラーフタ2枚のチーム色もさりげなく連動
        propsBoxInst.setColorAt(1, col.set(homeHex || '#2563eb'));
        propsBoxInst.setColorAt(3, col.set(awayHex || '#ef4444'));
        if (propsBoxInst.instanceColor) propsBoxInst.instanceColor.needsUpdate = true;
      },
      updateCheer(clockTime, cheerAmt, cheerTeam) {
        writePose(clockTime, cheerAmt, cheerTeam);
      },
      resetPose() {
        writePose(0, 0, 'both');
      }
    };
  }

  /**
   * DIO-15：テーマ固有プロップ（ナイター夜景ビル群＆ゆうやけシルエット＋遠景山並み＋夕空の鳥）
   * 昼・雪・ビーチ・宇宙では非表示でドローコール 0・CPU 0！
   */
  function buildNightSunsetBackdrop() {
    const group = new THREE.Group();
    const d = new THREE.Object3D();
    const col = new THREE.Color();

    // 1. 360度ぐるり遠景ビル群 52棟（1 InstancedMesh・ナイター窓明かり／夕焼けシルエットをマテリアル切替）
    const cityCount = 52;
    const cityGeo = new THREE.BoxGeometry(1, 1, 1);
    const cityWindowTex = makeNightCityWindowTexture();
    const cityNightMat = new THREE.MeshBasicMaterial({ map: cityWindowTex, color: '#ffffff' });
    const citySunsetMat = new THREE.MeshBasicMaterial({ color: '#431426' });
    const cityInst = new THREE.InstancedMesh(cityGeo, cityNightMat, cityCount);
    for (let i = 0; i < cityCount; i++) {
      const ang = (i / cityCount) * Math.PI * 2;
      const layer = (i % 2 === 0) ? 0 : 12;
      const rx = 112 + layer + ((i * 13) % 7);
      const rz = 126 + layer + ((i * 17) % 9);
      const w = 8.2 + ((i * 19) % 9);
      const h = 17 + ((i * 29) % 32);
      const depth = 7.4 + ((i * 11) % 7);
      d.position.set(Math.cos(ang) * rx, -3.2 + h * 0.5, Math.sin(ang) * rz);
      d.rotation.set(0, -ang + Math.PI * 0.5, 0);
      d.scale.set(w, h, depth);
      d.updateMatrix();
      cityInst.setMatrixAt(i, d.matrix);
    }
    cityInst.instanceMatrix.needsUpdate = true;
    cityInst.visible = false;
    group.add(cityInst);

    // 2. ゆうやけ用：遠景のなだらかな山並みシルエット 16峰（1 InstancedMesh）
    const hillCount = 16;
    const hillMat = new THREE.MeshBasicMaterial({ color: '#5b1f33' });
    const hillsInst = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, 6), hillMat, hillCount);
    for (let i = 0; i < hillCount; i++) {
      const ang = (i / hillCount) * Math.PI * 2 + 0.18;
      const h = 18 + ((i * 23) % 19);
      const r = 26 + ((i * 17) % 16);
      d.position.set(Math.cos(ang) * 142, -3.4 + h * 0.48, Math.sin(ang) * 154);
      d.rotation.set(0, i * 0.8, 0);
      d.scale.set(r, h, r * 0.72);
      d.updateMatrix();
      hillsInst.setMatrixAt(i, d.matrix);
    }
    hillsInst.instanceMatrix.needsUpdate = true;
    hillsInst.visible = false;
    group.add(hillsInst);

    // 3. ゆうやけ用：夕空をゆったり舞う羽ばたき鳥 5羽（10枚翼を 1 InstancedMesh）
    const birdSpecs = [
      { cx: 14, cy: 23, cz: -72, rx: 16, rz: 10, spd: 0.42, phase: 0.0, sc: 1.15 },
      { cx: 20, cy: 26, cz: -66, rx: 19, rz: 12, spd: 0.36, phase: 1.3, sc: 1.00 },
      { cx:  4, cy: 29, cz: -78, rx: 14, rz:  9, spd: 0.48, phase: 2.5, sc: 0.92 },
      { cx: -18, cy: 25, cz: -70, rx: 18, rz: 11, spd: 0.38, phase: 3.8, sc: 1.08 },
      { cx: 28, cy: 21, cz: -60, rx: 13, rz:  8, spd: 0.45, phase: 5.1, sc: 0.88 }
    ];
    const wingGeo = new THREE.BoxGeometry(1.15, 0.08, 0.42);
    wingGeo.translate(0.55, 0, 0);
    const birdsInst = new THREE.InstancedMesh(
      wingGeo,
      new THREE.MeshBasicMaterial({ color: '#2b0d1f' }),
      birdSpecs.length * 2
    );
    birdsInst.frustumCulled = false;
    birdsInst.visible = false;
    group.add(birdsInst);

    let mode = 'none'; // 'none' | 'night' | 'sunset'

    return {
      group,
      applyTheme(themeId) {
        if (themeId === 'night') {
          mode = 'night';
          cityInst.material = cityNightMat;
          cityInst.visible = true;
          hillsInst.visible = false;
          birdsInst.visible = false;
        } else if (themeId === 'sunset') {
          mode = 'sunset';
          cityInst.material = citySunsetMat;
          cityInst.visible = true;
          hillsInst.visible = true;
          birdsInst.visible = true;
        } else {
          mode = 'none';
          cityInst.visible = false;
          hillsInst.visible = false;
          birdsInst.visible = false;
        }
      },
      update(clockTime) {
        if (mode !== 'sunset' || !birdsInst.visible) return;
        for (let i = 0; i < birdSpecs.length; i++) {
          const b = birdSpecs[i];
          const t = clockTime * b.spd + b.phase;
          const bx = b.cx + Math.cos(t) * b.rx;
          const bz = b.cz + Math.sin(t) * b.rz;
          const by = b.cy + Math.sin(t * 2.1) * 1.4;
          const heading = Math.atan2(-Math.sin(t) * b.rx, Math.cos(t) * b.rz);
          const flap = Math.sin(clockTime * 7.8 + b.phase * 2.3) * 0.55;
          // 右翼
          d.position.set(bx, by, bz);
          d.rotation.set(0, heading, flap);
          d.scale.setScalar(b.sc);
          d.updateMatrix();
          birdsInst.setMatrixAt(i * 2, d.matrix);
          // 左翼
          d.position.set(bx, by, bz);
          d.rotation.set(0, heading + Math.PI, flap);
          d.scale.setScalar(b.sc);
          d.updateMatrix();
          birdsInst.setMatrixAt(i * 2 + 1, d.matrix);
        }
        birdsInst.instanceMatrix.needsUpdate = true;
      }
    };
  }

  /**
   * 11対11対応 フルサイズ3Dスタジアム（両側ゴール・4面スタンド・観客・照明4基・ベンチ・コーナーフラッグ・花火）
   */
  function createMatchStadium(pitchCfg) {
    const root = new THREE.Group();
    root.name = 'FullMatchStadium';

    const totalW = pitchCfg.width + 14;  // 70
    const totalL = pitchCfg.length + 16; // 104

    // DIO-11：空の3段グラデーションドーム（+1ドローコール・更新0）
    const skyDome = buildSkyGradientDome();
    root.add(skyDome.mesh);

    // 外周地面（木枠ジオラマ台座の下に広がる遠景ベース・宇宙テーマでは非表示にして宇宙コロニー化）
    const outerGround = new THREE.Mesh(
      new THREE.PlaneGeometry(420, 420),
      new THREE.MeshLambertMaterial({ color: '#15803d' })
    );
    outerGround.rotation.x = -Math.PI / 2;
    outerGround.position.y = -3.22;
    root.add(outerGround);

    // DIO-16：木枠付きジオラマ台座＆外周ミニチュア並木
    const dioramaBase = buildDioramaBaseAndTrees();
    root.add(dioramaBase.group);

    // DIO-15：ナイター夜景ビル群＆ゆうやけ遠景シルエット＋夕空の鳥
    const cityBackdrop = buildNightSunsetBackdrop();
    root.add(cityBackdrop.group);

    // メイン芝ピッチ（テーマ切替時はキャッシュ済みテクスチャを即座に差し替え）
    const pitchTexCache = {
      day: makeFullPitchTexture(pitchCfg, totalW, totalL, STADIUM_THEMES.day)
    };
    const pitchMat = new THREE.MeshLambertMaterial({ map: pitchTexCache.day });
    const pitchMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(totalW, totalL),
      pitchMat
    );
    pitchMesh.rotation.x = -Math.PI / 2;
    pitchMesh.position.set(0, 0, 0);
    root.add(pitchMesh);

    // ゴール2基（soccer3d-kit の createGoal を活用！）
    const northGoal = Soccer3D.createGoal({
      width: pitchCfg.goalWidth,
      height: pitchCfg.goalHeight,
      depth: pitchCfg.goalDepth,
      postRadius: 0.14
    });
    northGoal.root.position.set(0, 0, -pitchCfg.halfL);
    root.add(northGoal.root);

    const southGoal = Soccer3D.createGoal({
      width: pitchCfg.goalWidth,
      height: pitchCfg.goalHeight,
      depth: pitchCfg.goalDepth,
      postRadius: 0.14
    });
    southGoal.root.position.set(0, 0, pitchCfg.halfL);
    southGoal.root.rotation.y = Math.PI;
    root.add(southGoal.root);

    // カラフル広告フェンス看板（4面を 1 InstancedMesh で軽量描画）
    const fenceX = pitchCfg.halfW + 6.5; // 34.5
    const fenceZ = pitchCfg.halfL + 7.5; // 51.5
    const boardColors = ['#2563eb', '#f59e0b', '#10b981', '#ef4444', '#0ea5e9', '#a855f7'];
    const boardSlots = [];
    // 南北
    for (let x = -30; x <= 30; x += 6) {
      boardSlots.push({ x, z: -fenceZ, ry: 0 });
      boardSlots.push({ x, z: fenceZ, ry: 0 });
    }
    // 東西
    for (let z = -45; z <= 45; z += 6) {
      boardSlots.push({ x: -fenceX, z, ry: Math.PI / 2 });
      boardSlots.push({ x: fenceX, z, ry: Math.PI / 2 });
    }
    const boardsMesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(5.8, 1.35, 0.4),
      new THREE.MeshLambertMaterial({ color: '#ffffff' }),
      boardSlots.length
    );
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    boardSlots.forEach((b, i) => {
      dummy.position.set(b.x, 0.68, b.z);
      dummy.rotation.set(0, b.ry, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      boardsMesh.setMatrixAt(i, dummy.matrix);
      boardsMesh.setColorAt(i, col.set(boardColors[i % boardColors.length]));
    });
    boardsMesh.instanceMatrix.needsUpdate = true;
    if (boardsMesh.instanceColor) boardsMesh.instanceColor.needsUpdate = true;
    root.add(boardsMesh);

    // 4面3段スタンド＆屋根＋DIO-01 背面壁・屋根支柱・梁ブラケット
    const standMatA = Soccer3D.makeToonMaterial('#1e40af');
    const standMatB = Soccer3D.makeToonMaterial('#1d4ed8');
    const standWallMat = Soccer3D.makeToonMaterial('#172554');
    const pillarMat = Soccer3D.makeToonMaterial('#cbd5e1');
    const roofMat = Soccer3D.makeToonMaterial('#f8fafc');
    const standsGroup = new THREE.Group();

    const addStandSide = (len, dist, axis, sign) => {
      for (let r = 0; r < 3; r++) {
        const w = axis === 'z' ? len : 2.8;
        const d = axis === 'z' ? 2.8 : len;
        const tier = new THREE.Mesh(new THREE.BoxGeometry(w, 1.45, d), r % 2 === 0 ? standMatA : standMatB);
        const offset = dist + 2.2 + r * 2.5;
        if (axis === 'z') tier.position.set(0, 1.1 + r * 1.4, sign * offset);
        else tier.position.set(sign * offset, 1.1 + r * 1.4, 0);
        standsGroup.add(tier);
      }
      const rw = axis === 'z' ? len + 3 : 7.5;
      const rd = axis === 'z' ? 7.5 : len + 3;
      const roof = new THREE.Mesh(new THREE.BoxGeometry(rw, 0.55, rd), roofMat);
      const rOff = dist + 5.8;
      if (axis === 'z') {
        roof.position.set(0, 8.2, sign * rOff);
        roof.rotation.x = -sign * 0.1;
      } else {
        roof.position.set(sign * rOff, 8.2, 0);
        roof.rotation.z = sign * 0.1;
      }
      standsGroup.add(roof);
    };

    addStandSide(70, fenceZ, 'z', -1); // 北スタンド（相手ゴール裏）
    addStandSide(70, fenceZ, 'z',  1); // 南スタンド（自陣ゴール裏）
    addStandSide(98, fenceX, 'x', -1); // 西スタンド
    addStandSide(98, fenceX, 'x',  1); // 東スタンド
    const standSupports = buildStandSupportsAndWalls(fenceX, fenceZ, standWallMat, pillarMat);
    standsGroup.add(standSupports.group);
    root.add(standsGroup);

    // DIO-02：建築・小物の擬似接地影（ベイクドAOプレーン）
    const bakedAO = buildStadiumBakedAO(pitchCfg, fenceX, fenceZ);
    root.add(bakedAO.staticAO);

    // 観客ドット約228人（1ドローコール InstancedMesh・ホーム／アウェイ応援エリア色分け＋ゴール時に跳ねる）
    const fanPositions = [];
    // 北・南スタンドの観客（north=奥側、south=手前側）
    for (let i = 0; i < 48; i++) {
      const row = i % 3;
      const fx = -31 + (i / 47) * 62;
      fanPositions.push({ x: fx, y: 2.25 + row * 1.4, z: -(fenceZ + 2.0 + row * 2.5), phase: i * 0.45, zone: 'north' });
      fanPositions.push({ x: fx, y: 2.25 + row * 1.4, z:  (fenceZ + 2.0 + row * 2.5), phase: i * 0.45 + 1.2, zone: 'south' });
    }
    // 西・東スタンドの観客（z<0 が奥側、z>=0 が手前側）
    for (let i = 0; i < 66; i++) {
      const row = i % 3;
      const fz = -45 + (i / 65) * 90;
      const zSide = fz < 0 ? 'north' : 'south';
      fanPositions.push({ x: -(fenceX + 2.0 + row * 2.5), y: 2.25 + row * 1.4, z: fz, phase: i * 0.35, zone: zSide });
      fanPositions.push({ x:  (fenceX + 2.0 + row * 2.5), y: 2.25 + row * 1.4, z: fz, phase: i * 0.35 + 1.7, zone: zSide });
    }
    const homeFanColors = ['#38bdf8', '#2563eb', '#ffffff', '#fde047', '#60a5fa', '#38bdf8'];
    const awayFanColors = ['#ef4444', '#fb7185', '#ffffff', '#fb923c', '#f87171', '#facc15'];
    const fansInst = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.45, 6, 5),
      new THREE.MeshBasicMaterial({ color: '#ffffff' }),
      fanPositions.length
    );
    const applyFanSectionColors = (flipped) => {
      for (let i = 0; i < fanPositions.length; i++) {
        const fp = fanPositions[i];
        const isHomeSection = flipped ? (fp.zone === 'north') : (fp.zone === 'south');
        const pal = isHomeSection ? homeFanColors : awayFanColors;
        fansInst.setColorAt(i, col.set(pal[i % pal.length]));
      }
      if (fansInst.instanceColor) fansInst.instanceColor.needsUpdate = true;
    };
    fanPositions.forEach((fp, i) => {
      dummy.position.set(fp.x, fp.y, fp.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      fansInst.setMatrixAt(i, dummy.matrix);
    });
    fansInst.instanceMatrix.needsUpdate = true;
    applyFanSectionColors(false);
    root.add(fansInst);

    // 四隅の大型照明タワー4基
    const poleGeo = new THREE.CylinderGeometry(0.38, 0.55, 19, 8);
    const headGeo = new THREE.BoxGeometry(5.2, 2.4, 0.8);
    const glowGeo = new THREE.PlaneGeometry(4.6, 1.8);
    const poleMat = Soccer3D.makeToonMaterial('#94a3b8');
    const headMat = Soccer3D.makeToonMaterial('#e2e8f0');
    const glowMat = new THREE.MeshBasicMaterial({ color: '#fef9c3' });
    const beamGeo = new THREE.ConeGeometry(8.2, 22, 10, 1, true);
    const beamMat = new THREE.MeshBasicMaterial({
      color: '#e0f2fe',
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const beamCones = [];
    const towerCoords = [
      [-fenceX - 4, -fenceZ - 4,  Math.PI * 0.25],
      [ fenceX + 4, -fenceZ - 4, -Math.PI * 0.25],
      [-fenceX - 4,  fenceZ + 4,  Math.PI * 0.75],
      [ fenceX + 4,  fenceZ + 4, -Math.PI * 0.75]
    ];
    towerCoords.forEach(([tx, tz, rotY]) => {
      const tg = new THREE.Group();
      tg.position.set(tx, 0, tz);
      tg.rotation.y = rotY;
      const pole = new THREE.Mesh(poleGeo, poleMat);
      pole.position.y = 9.5;
      tg.add(pole);
      const head = new THREE.Mesh(headGeo, headMat);
      head.position.set(0, 19.2, 0.3);
      head.rotation.x = 0.28;
      tg.add(head);
      const glow = new THREE.Mesh(glowGeo, glowMat);
      glow.position.set(0, 19.1, 0.74);
      glow.rotation.x = 0.28;
      tg.add(glow);
      // ナイター・ゆうやけ・宇宙テーマ時に点灯する照明光ビーム
      const beam = new THREE.Mesh(beamGeo, beamMat);
      beam.position.set(0, 10.6, 7.6);
      beam.rotation.x = -0.64;
      beam.visible = false;
      tg.add(beam);
      beamCones.push(beam);
      root.add(tg);
    });

    // 3Dコーナーフラッグ4本（四隅の白線角）
    const flagCloths = [];
    const cfPoleGeo = new THREE.CylinderGeometry(0.05, 0.06, 2.1, 6);
    const cfPoleMat = Soccer3D.makeToonMaterial('#ffffff');
    const cfClothGeo = new THREE.ConeGeometry(0.36, 0.9, 3);
    cfClothGeo.rotateZ(-Math.PI / 2);
    const cfClothMat = new THREE.MeshBasicMaterial({ color: '#fde047' });
    [
      [-pitchCfg.halfW, -pitchCfg.halfL],
      [ pitchCfg.halfW, -pitchCfg.halfL],
      [-pitchCfg.halfW,  pitchCfg.halfL],
      [ pitchCfg.halfW,  pitchCfg.halfL]
    ].forEach(([cx, cz]) => {
      const fg = new THREE.Group();
      fg.position.set(cx, 0, cz);
      const pole = new THREE.Mesh(cfPoleGeo, cfPoleMat);
      pole.position.y = 1.05;
      fg.add(pole);
      const cloth = new THREE.Mesh(cfClothGeo, cfClothMat);
      cloth.position.set(0.45, 1.85, 0);
      fg.add(cloth);
      flagCloths.push(cloth);
      root.add(fg);
    });

    // サイドライン外の3Dチームベンチ2基（グループ化し、後半コートチェンジ時に東サイドへ180°反転可能！）
    const benchesGroup = new THREE.Group();
    const benchBodyMat = Soccer3D.makeToonMaterial('#e2e8f0');
    const benchGlassMat = new THREE.MeshBasicMaterial({ color: '#bae6fd', transparent: true, opacity: 0.45 });
    const homeBenchSeatMat = Soccer3D.makeToonMaterial('#2563eb');
    const awayBenchSeatMat = Soccer3D.makeToonMaterial('#ef4444');
    [
      { z: 12, mat: homeBenchSeatMat },
      { z: -12, mat: awayBenchSeatMat }
    ].forEach(bDef => {
      const bg = new THREE.Group();
      bg.position.set(-pitchCfg.halfW - 3.6, 0, bDef.z);
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.25, 2.2, 8.2), benchBodyMat);
      back.position.set(-0.9, 1.1, 0);
      bg.add(back);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.18, 8.4), benchGlassMat);
      roof.position.set(0, 2.25, 0);
      bg.add(roof);
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.55, 7.6), bDef.mat);
      seat.position.set(-0.25, 0.45, 0);
      bg.add(seat);
      benchesGroup.add(bg);
    });
    // DIO-02 ベンチ接地影 ＋ DIO-04 監督＆控え10人 ＋ DIO-05 ピッチサイド小物をベンチと同グループへ
    benchesGroup.add(bakedAO.benchAO);
    const benchCrew = buildBenchCrewAndSideProps(pitchCfg);
    benchesGroup.add(benchCrew.group);
    root.add(benchesGroup);

    // 北スタンド上の大型3D電光スコアボード（試合スコアをリアルタイム反映）
    const sbCanvas = document.createElement('canvas');
    sbCanvas.width = 512;
    sbCanvas.height = 160;
    drawDynamicScoreboard(sbCanvas, 0, 0, '03:00', null);
    const sbTex = applySRGB(new THREE.CanvasTexture(sbCanvas));
    const sbGroup = new THREE.Group();
    // ゴール前カメラでも上部HUD・実況バーと文字が切れにくくなるよう少し高めに配置
    sbGroup.position.set(0, 14.6, -(fenceZ + 7.4));
    sbGroup.scale.setScalar(0.88);
    const sbFrame = new THREE.Mesh(new THREE.BoxGeometry(19.6, 6.2, 0.9), Soccer3D.makeToonMaterial('#facc15'));
    sbGroup.add(sbFrame);
    const sbScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(18.4, 5.4),
      new THREE.MeshBasicMaterial({ map: sbTex })
    );
    sbScreen.position.z = 0.5;
    sbGroup.add(sbScreen);
    // 金の王冠アクセント
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.0, 1.1, 7), Soccer3D.makeToonMaterial('#facc15'));
    crown.position.set(0, 3.65, 0);
    sbGroup.add(crown);
    root.add(sbGroup);

    // 青空の太陽（ナイターでは満月、宇宙では環付き惑星に切替）＆星空＆3D入道雲＆カラフル気球
    const sunMat = new THREE.MeshBasicMaterial({ color: '#fde047' });
    const sun = new THREE.Mesh(new THREE.SphereGeometry(5.5, 12, 8), sunMat);
    sun.position.set(34, 42, -96);
    const planetRing = new THREE.Mesh(
      new THREE.RingGeometry(7.2, 10.6, 28),
      new THREE.MeshBasicMaterial({ color: '#c084fc', transparent: true, opacity: 0.72, side: THREE.DoubleSide })
    );
    planetRing.rotation.set(1.18, 0.24, 0.18);
    planetRing.visible = false;
    sun.add(planetRing);
    root.add(sun);

    // ナイター・宇宙用の満天の星（1ドローコール InstancedMesh・昼間は非表示）
    const starCount = 96;
    const starsInst = new THREE.InstancedMesh(
      new THREE.OctahedronGeometry(0.45, 0),
      new THREE.MeshBasicMaterial({ color: '#ffffff' }),
      starCount
    );
    const starCols = ['#ffffff', '#fef08a', '#bae6fd', '#e879f9'];
    for (let i = 0; i < starCount; i++) {
      const ang = (i * 2.39996) % (Math.PI * 2);
      const rad = 85 + (i % 7) * 9;
      const sy = 26 + ((i * 19) % 44);
      dummy.position.set(Math.cos(ang) * rad, sy, Math.sin(ang) * rad - 18);
      dummy.rotation.set(i * 0.4, i * 0.7, 0);
      dummy.scale.setScalar(0.65 + (i % 4) * 0.35);
      dummy.updateMatrix();
      starsInst.setMatrixAt(i, dummy.matrix);
      starsInst.setColorAt(i, col.set(starCols[i % starCols.length]));
    }
    starsInst.instanceMatrix.needsUpdate = true;
    if (starsInst.instanceColor) starsInst.instanceColor.needsUpdate = true;
    starsInst.visible = false;
    root.add(starsInst);

    const cloudsGroup = new THREE.Group();
    const cloudDefs = [
      { x: -38, y: 26, z: -88, s: 2.8 },
      { x:  10, y: 31, z: -98, s: 3.2 },
      { x:  45, y: 24, z: -80, s: 2.5 },
      { x: -55, y: 24, z: -20, s: 2.4 },
      { x:  55, y: 25, z: -25, s: 2.6 }
    ];
    const puffs = [[0, 0, 0, 1.3], [-1.1, -0.25, 0, 0.95], [1.15, -0.2, 0, 1.0], [0.4, 0.45, -0.2, 0.9]];
    const cloudMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.92 });
    const cloudInst = new THREE.InstancedMesh(
      new THREE.SphereGeometry(1, 8, 6),
      cloudMat,
      cloudDefs.length * puffs.length
    );
    let ci = 0;
    cloudDefs.forEach(cd => {
      puffs.forEach(([px, py, pz, pr]) => {
        dummy.position.set(cd.x + px * cd.s, cd.y + py * cd.s, cd.z + pz * cd.s);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(pr * cd.s);
        dummy.updateMatrix();
        cloudInst.setMatrixAt(ci++, dummy.matrix);
      });
    });
    cloudInst.instanceMatrix.needsUpdate = true;
    cloudsGroup.add(cloudInst);
    root.add(cloudsGroup);

    // 気球バルーン 4基
    const balloons = new THREE.Group();
    const bGeo = new THREE.SphereGeometry(1.8, 10, 8);
    const basketGeo = new THREE.BoxGeometry(0.9, 0.7, 0.9);
    const basketMat = Soccer3D.makeToonMaterial('#92400e');
    [
      { x: -24, y: 18, z: -72, c: '#fb7185' },
      { x: -13, y: 21, z: -76, c: '#38bdf8' },
      { x:  13, y: 21, z: -76, c: '#facc15' },
      { x:  24, y: 18, z: -72, c: '#a855f7' }
    ].forEach(bd => {
      const ug = new THREE.Group();
      const sp = new THREE.Mesh(bGeo, Soccer3D.makeToonMaterial(bd.c));
      sp.scale.set(1, 1.18, 1);
      ug.add(sp);
      const bk = new THREE.Mesh(basketGeo, basketMat);
      bk.position.y = -2.8;
      ug.add(bk);
      ug.position.set(bd.x, bd.y, bd.z);
      balloons.add(ug);
    });
    root.add(balloons);

    // ゴールお祝い3D花火（2基×14火花＝28粒を 1 InstancedMesh で1ドローコール描画）
    const FW_COUNT = 2;
    const FW_SPARKS = 14;
    const fwGeo = new THREE.OctahedronGeometry(0.55, 0);
    const fwMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 1 });
    const fwInst = new THREE.InstancedMesh(fwGeo, fwMat, FW_COUNT * FW_SPARKS);
    fwInst.frustumCulled = false;
    fwInst.visible = false;
    const fwCols = ['#fde047', '#fb7185', '#38bdf8', '#4ade80', '#f97316', '#e879f9'];
    const fireworks = [];
    for (let f = 0; f < FW_COUNT; f++) {
      const sparks = [];
      for (let i = 0; i < FW_SPARKS; i++) {
        const idx = f * FW_SPARKS + i;
        const ang = (i / FW_SPARKS) * Math.PI * 2;
        fwInst.setColorAt(idx, col.set(fwCols[i % fwCols.length]));
        dummy.position.set(0, -100, 0);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(0);
        dummy.updateMatrix();
        fwInst.setMatrixAt(idx, dummy.matrix);
        sparks.push({ idx, dx: Math.cos(ang), dy: Math.sin(ang), dz: ((i % 3) - 1) * 0.35, rotZ: 0 });
      }
      fireworks.push({ ox: 0, oy: 14, oz: 0, sparks, timer: 0, dur: 1.5 });
    }
    fwInst.instanceMatrix.needsUpdate = true;
    if (fwInst.instanceColor) fwInst.instanceColor.needsUpdate = true;
    root.add(fwInst);

    let cheerTimer = 0;
    let cheerTeam = 'both';
    let lastBoardSig = '';
    let windFactor = 1.0;
    let currentThemeId = 'day';
    let courtFlipped = false;
    let baseSunX = 34;
    let lastLightsRef = null;
    const tmpSky = new THREE.Color();
    const tmpFog = new THREE.Color();

    /** DIO-03：現在テーマ＆コート反転状態に合わせて光源方向とキャラクター長い影プロファイルを同期 */
    const syncDirectionalLightingAndShadows = (theme, lightsObj) => {
      const targetLights = lightsObj || lastLightsRef;
      const sx = (theme.sunLightPos ? theme.sunLightPos[0] : 14) * (courtFlipped ? -1 : 1);
      const sy = theme.sunLightPos ? theme.sunLightPos[1] : 24;
      const sz = theme.sunLightPos ? theme.sunLightPos[2] : 10;
      if (targetLights && targetLights.sunLight) {
        targetLights.sunLight.position.set(sx, sy, sz);
      }
      if (targetLights && targetLights.rimLight && theme.rimLightPos) {
        targetLights.rimLight.position.set(
          theme.rimLightPos[0] * (courtFlipped ? -1 : 1),
          theme.rimLightPos[1],
          theme.rimLightPos[2]
        );
      }
      if (MatchAssets.setGlobalShadowProfile) {
        // 影は太陽の反対方向 (-sx, -sz) へ伸びる
        MatchAssets.setGlobalShadowProfile(-sx, -sz, theme.shadowStretch || 1.0);
      }
    };

    return {
      root,
      northGoal,
      southGoal,
      getThemeId() {
        return currentThemeId;
      },
      isCourtFlipped() {
        return courtFlipped;
      },
      /** カスタムユニフォーム色に合わせてベンチ座席・監督・クーラーの色を同期 */
      setBenchTeamColors(homeColor, awayColor) {
        if (homeColor) homeBenchSeatMat.color.set(homeColor);
        if (awayColor) awayBenchSeatMat.color.set(awayColor);
        benchCrew.setTeamColors(homeColor || '#2563eb', awayColor || '#dc2626');
      },
      /** 後半・延長後半コートチェンジ：攻める方向（上＝-Z）は変えずにコート側（ベンチ・応援席・看板・芝目・太陽・気球・光源方向）を180°反転！ */
      setCourtSideFlipped(flipped) {
        const next = Boolean(flipped);
        courtFlipped = next;
        pitchMesh.rotation.z = next ? Math.PI : 0;
        benchesGroup.rotation.y = next ? Math.PI : 0;
        boardsMesh.rotation.y = next ? Math.PI : 0;
        balloons.scale.x = next ? -1 : 1;
        sun.position.x = next ? -baseSunX : baseSunX;
        applyFanSectionColors(next);
        const th = STADIUM_THEMES[currentThemeId] || STADIUM_THEMES.day;
        syncDirectionalLightingAndShadows(th, lastLightsRef);
      },
      setWindFactor(mult = 1.0) {
        windFactor = Math.max(0.5, mult);
      },
      /** スタジアムテーマ（6種）＆天候に応じた空ドーム・霧・照明・長い影・芝・スタンド・台座・遠景を一括反映 */
      applyTheme(themeId, scene, lights, weatherId = 'sunny') {
        const th = STADIUM_THEMES[themeId] || STADIUM_THEMES.day;
        currentThemeId = th.id;
        if (lights) lastLightsRef = lights;

        if (!pitchTexCache[th.id]) {
          pitchTexCache[th.id] = makeFullPitchTexture(pitchCfg, totalW, totalL, th);
        }
        pitchMat.map = pitchTexCache[th.id];
        // 雨のときは濡れた芝のしっとり感をわずかに反映
        if (weatherId === 'rain') pitchMat.color.set('#d8e6ef');
        else if (weatherId === 'snow' && th.id !== 'snow') pitchMat.color.set('#e8f4fc');
        else pitchMat.color.set('#ffffff');
        pitchMat.needsUpdate = true;

        outerGround.material.color.set(th.outerGround);
        outerGround.visible = th.showOuterGround !== false;
        dioramaBase.applyTheme(th);
        cityBackdrop.applyTheme(th.id);
        skyDome.applyColors(th, weatherId);
        bakedAO.setOpacity(th.aoOpacity !== undefined ? th.aoOpacity : 0.34);

        standMatA.color.set(th.standA);
        standMatB.color.set(th.standB);
        standWallMat.color.set(th.standWall || th.standA);
        pillarMat.color.set(th.pillarCol || '#cbd5e1');
        roofMat.color.set(th.roof);

        for (let i = 0; i < boardSlots.length; i++) {
          boardsMesh.setColorAt(i, col.set(th.boards[i % th.boards.length]));
        }
        if (boardsMesh.instanceColor) boardsMesh.instanceColor.needsUpdate = true;

        sunMat.color.set(th.sunColor);
        baseSunX = th.sunPos[0];
        sun.position.set(courtFlipped ? -baseSunX : baseSunX, th.sunPos[1], th.sunPos[2]);
        sun.scale.setScalar(th.sunScale);
        planetRing.visible = Boolean(th.planetRing);
        starsInst.visible = Boolean(th.stars);
        cloudsGroup.visible = Boolean(th.clouds);
        cloudMat.color.set(weatherId === 'rain' ? '#cbd5e1' : th.cloudColor);
        cloudMat.opacity = th.cloudOpacity;
        balloons.visible = Boolean(th.balloons);

        glowMat.color.set(th.towerGlow);
        beamMat.color.set(th.beamColor);
        beamMat.opacity = th.beamOpacity;
        const showBeams = th.beamOpacity > 0.005;
        for (let i = 0; i < beamCones.length; i++) {
          beamCones[i].visible = showBeams;
        }

        if (scene) {
          tmpSky.set(th.sky);
          tmpFog.set(th.fog);
          if (weatherId === 'rain') {
            tmpSky.lerp(col.set('#475569'), th.id === 'night' || th.id === 'space' ? 0.18 : 0.42);
            tmpFog.lerp(col.set('#64748b'), th.id === 'night' || th.id === 'space' ? 0.2 : 0.45);
          } else if (weatherId === 'snow') {
            tmpSky.lerp(col.set('#cbd5e1'), th.id === 'night' || th.id === 'space' ? 0.12 : 0.28);
            tmpFog.lerp(col.set('#e2e8f0'), th.id === 'night' || th.id === 'space' ? 0.15 : 0.34);
          }
          if (scene.background) scene.background.copy(tmpSky);
          if (scene.fog) {
            scene.fog.color.copy(tmpFog);
            scene.fog.near = weatherId === 'rain' || weatherId === 'snow' ? Math.max(66, th.fogNear - 18) : th.fogNear;
            scene.fog.far = weatherId === 'rain' || weatherId === 'snow' ? Math.max(168, th.fogFar - 32) : th.fogFar;
          }
        }

        if (lights) {
          const wDim = weatherId === 'rain' ? 0.84 : (weatherId === 'snow' ? 0.94 : 1.0);
          if (lights.hemiLight) {
            lights.hemiLight.color.set(th.hemiSky);
            lights.hemiLight.groundColor.set(th.hemiGround);
            lights.hemiLight.intensity = th.hemiInt * wDim;
          }
          if (lights.sunLight) {
            lights.sunLight.color.set(th.sunLightCol);
            lights.sunLight.intensity = th.sunLightInt * wDim;
          }
          if (lights.rimLight) {
            lights.rimLight.color.set(th.rimCol);
            lights.rimLight.intensity = th.rimInt;
          }
        }
        syncDirectionalLightingAndShadows(th, lights);
      },
      /** 指定テーマ以外のキャッシュ済み芝CanvasTextureをVRAMから解放（keepId=nullで全解放） */
      disposeUnusedThemes(keepId = 'day') {
        const keys = Object.keys(pitchTexCache);
        for (let i = 0; i < keys.length; i++) {
          const k = keys[i];
          if (keepId !== null && k === keepId) continue;
          const tex = pitchTexCache[k];
          if (tex && typeof tex.dispose === 'function') {
            tex.dispose();
          }
          delete pitchTexCache[k];
        }
      },
      updateScoreboard(homeScore, awayScore, clockText, bannerText = null) {
        const sig = `${homeScore}|${awayScore}|${clockText}|${bannerText || ''}`;
        if (sig === lastBoardSig) return;
        lastBoardSig = sig;
        drawDynamicScoreboard(sbCanvas, homeScore, awayScore, clockText, bannerText);
        sbTex.needsUpdate = true;
      },
      triggerGoalCelebration(goalZ) {
        cheerTimer = 4.0;
        cheerTeam = goalZ < 0 ? 'home' : 'away';
        for (let idx = 0; idx < fireworks.length; idx++) {
          const fw = fireworks[idx];
          fw.ox = idx === 0 ? -12 : 12;
          fw.oy = 13 + idx * 2.5;
          fw.oz = goalZ + (goalZ < 0 ? -8 : 8);
          fw.timer = fw.dur;
          for (let i = 0; i < fw.sparks.length; i++) {
            fw.sparks[i].rotZ = 0;
          }
        }
        fwMat.opacity = 1;
        fwInst.visible = true;
      },
      triggerCrowdCheer(duration = 2.4) {
        if (cheerTimer <= 0) cheerTeam = 'both';
        cheerTimer = Math.max(cheerTimer, duration);
      },
      /** 花火・観客＆ベンチ応援ジャンプ等の進行中エフェクトを即時リセット（タイトル復帰・シミュ終了時用） */
      resetEffects() {
        if (cheerTimer > 0) {
          cheerTimer = 0;
          cheerTeam = 'both';
          for (let i = 0; i < fanPositions.length; i++) {
            const fp = fanPositions[i];
            dummy.position.set(fp.x, fp.y, fp.z);
            dummy.rotation.set(0, 0, 0);
            dummy.scale.set(1, 1, 1);
            dummy.updateMatrix();
            fansInst.setMatrixAt(i, dummy.matrix);
          }
          fansInst.instanceMatrix.needsUpdate = true;
          benchCrew.resetPose();
        }
        for (let f = 0; f < fireworks.length; f++) {
          fireworks[f].timer = 0;
        }
        fwInst.visible = false;
      },
      update(dt, clockTime) {
        northGoal.update(dt);
        southGoal.update(dt);
        cloudsGroup.position.x = Math.sin(clockTime * 0.12) * 3.5;
        balloons.position.y = Math.sin(clockTime * 1.1) * 0.7;
        crown.rotation.y += dt * 1.2;
        cityBackdrop.update(clockTime);

        // コーナーフラッグの揺れ（強風時はバタバタ激しくなびく）
        for (let i = 0; i < flagCloths.length; i++) {
          flagCloths[i].rotation.y = (windFactor > 1.5 ? 0.38 : 0) + Math.sin(clockTime * 5.2 * windFactor + i) * (0.35 * Math.min(1.65, windFactor));
        }
        if (starsInst.visible) {
          starsInst.rotation.y = clockTime * 0.012;
        }

        // ゴール・歓声時の観客＆ベンチ監督・控えジャンプ応援（平常時は更新 0 で超軽量）
        if (cheerTimer > 0) {
          cheerTimer = Math.max(0, cheerTimer - dt);
          for (let i = 0; i < fanPositions.length; i++) {
            const fp = fanPositions[i];
            const bounce = cheerTimer > 0 ? Math.abs(Math.sin(clockTime * 12 + fp.phase)) * 0.75 : 0;
            dummy.position.set(fp.x, fp.y + bounce, fp.z);
            dummy.rotation.set(0, 0, 0);
            dummy.scale.set(1, 1, 1);
            dummy.updateMatrix();
            fansInst.setMatrixAt(i, dummy.matrix);
          }
          fansInst.instanceMatrix.needsUpdate = true;
          benchCrew.updateCheer(clockTime, cheerTimer, cheerTeam);
        }

        // 3D花火（1 InstancedMesh 更新）
        if (fwInst.visible) {
          let anyActive = false;
          let maxFade = 0;
          for (let f = 0; f < fireworks.length; f++) {
            const fw = fireworks[f];
            if (fw.timer > 0) {
              anyActive = true;
              fw.timer = Math.max(0, fw.timer - dt);
              const p = 1 - fw.timer / fw.dur;
              const r = 0.6 + Math.sin(Math.min(1, p * 1.3) * Math.PI * 0.5) * 6.2;
              const fade = p < 0.7 ? 1 : Math.max(0, 1 - (p - 0.7) / 0.3);
              if (fade > maxFade) maxFade = fade;
              const sc = fw.timer > 0 ? Math.max(0.01, fade) : 0;
              for (let i = 0; i < fw.sparks.length; i++) {
                const s = fw.sparks[i];
                s.rotZ += dt * 6;
                dummy.position.set(fw.ox + s.dx * r, fw.oy + s.dy * r - p * p * 2.8, fw.oz + s.dz * r);
                dummy.rotation.set(0, 0, s.rotZ);
                dummy.scale.setScalar(sc);
                dummy.updateMatrix();
                fwInst.setMatrixAt(s.idx, dummy.matrix);
              }
            } else {
              for (let i = 0; i < fw.sparks.length; i++) {
                dummy.position.set(0, -100, 0);
                dummy.scale.setScalar(0);
                dummy.updateMatrix();
                fwInst.setMatrixAt(fw.sparks[i].idx, dummy.matrix);
              }
            }
          }
          fwMat.opacity = maxFade;
          fwInst.instanceMatrix.needsUpdate = true;
          if (!anyActive || maxFade <= 0.001) {
            fwInst.visible = false;
          }
        }
      }
    };
  }

  /**
   * チーム全員（GK除く）のユニフォームをリアルタイム着せ替え
   */
  function applyTeamUniform(teamPlayers, uniformId) {
    if (!Array.isArray(teamPlayers) || !teamPlayers.length) return;
    const def = CUSTOM_UNIFORMS.find(u => u.id === uniformId) || CUSTOM_UNIFORMS[0];
    const isRainbow = def.id === 'u_rainbow' || def.main === 'rainbow';
    const mainCol = isRainbow ? '#38bdf8' : def.main;
    const updatedMats = new Set();

    for (let i = 0; i < teamPlayers.length; i++) {
      const p = teamPlayers[i];
      if (!p || p.isGK || !p.char) continue;
      const ch = p.char;
      const newTex = Soccer3D.makeUniformTexture(def, String(p.num || ch.number || '10'), false);
      if (ch.torsoMat) {
        if (ch.torsoMat.map) ch.torsoMat.map.dispose();
        ch.torsoMat.map = newTex;
        ch.torsoMat.needsUpdate = true;
      }
      if (ch.sleeveMat && !updatedMats.has(ch.sleeveMat)) {
        ch.sleeveMat.color.set(mainCol);
        updatedMats.add(ch.sleeveMat);
      }
      if (ch.sockMat && !updatedMats.has(ch.sockMat)) {
        ch.sockMat.color.set(mainCol);
        updatedMats.add(ch.sockMat);
      }
      if (ch.shortsMat && !updatedMats.has(ch.shortsMat)) {
        ch.shortsMat.color.set(def.shorts || '#1e3a8a');
        updatedMats.add(ch.shortsMat);
      }
      ch.uniform = def;
    }
  }

  /** スイカボール用キャンバス柄を生成 */
  function makeWatermelonBallTexture() {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 128;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#22c55e';
    ctx.fillRect(0, 0, 256, 128);
    // ジグザグしま模様（濃い深緑）
    ctx.fillStyle = '#14532d';
    const stripes = 8;
    const step = 256 / stripes;
    for (let i = 0; i < stripes; i++) {
      const cx = i * step + step * 0.5;
      ctx.beginPath();
      ctx.moveTo(cx - 5, 0);
      for (let y = 0; y <= 128; y += 16) {
        const zig = ((y / 16) % 2 === 0) ? 5 : -5;
        ctx.lineTo(cx + zig + 5, y);
      }
      for (let y = 128; y >= 0; y -= 16) {
        const zig = ((y / 16) % 2 === 0) ? 5 : -5;
        ctx.lineTo(cx + zig - 5, y);
      }
      ctx.closePath();
      ctx.fill();
    }
    // てっぺんの茶色いヘタ丸
    ctx.fillStyle = '#713f12';
    ctx.fillRect(0, 0, 256, 10);
    return applySRGB(new THREE.CanvasTexture(c));
  }

  /** ボールのデザイン（キット6種＋お楽しみスイカボール）をリアルタイム切替 */
  function applyCustomBall(ballObj, ballId) {
    if (!ballObj) return;
    if (ballId === 'b_watermelon') {
      const newTex = makeWatermelonBallTexture();
      if (ballObj.meshMat && ballObj.meshMat.map) ballObj.meshMat.map.dispose();
      if (ballObj.meshMat) {
        ballObj.meshMat.map = newTex;
        ballObj.meshMat.needsUpdate = true;
      }
      if (ballObj.galaxyRing) ballObj.galaxyRing.visible = false;
      if (ballObj.fireAura && !ballObj.specialPersistent && ballObj.specialTimer <= 0) {
        ballObj.fireAura.visible = false;
      }
      ballObj.preset = { id: 'b_watermelon', name: 'スイカボール', type: 'watermelon' };
      return;
    }
    Soccer3D.applyBallAppearance(ballObj, ballId || 'b_normal');
  }

  /**
   * 軽量 3D 天候パーティクルシステム（あめ・ゆき・つよいかぜ）
   * InstancedMesh で各 1 ドローコール、はれ時は 0 ドローコール（Fire HD 8 最適化）
   */
  function createWeatherSystem() {
    const root = new THREE.Group();
    root.visible = false;
    const dummy = new THREE.Object3D();

    // 1. 雨粒（160本・斜めに高速落下）
    const rainCount = 160;
    const rainInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.055, 1.35, 0.055),
      new THREE.MeshBasicMaterial({ color: '#bae6fd', transparent: true, opacity: 0.72, depthWrite: false }),
      rainCount
    );
    rainInst.frustumCulled = false;
    rainInst.visible = false;
    const rainDrops = [];
    for (let i = 0; i < rainCount; i++) {
      rainDrops.push({
        ox: ((i * 37) % 100) / 100 * 64 - 32,
        y: ((i * 53) % 100) / 100 * 24,
        oz: ((i * 71) % 100) / 100 * 64 - 32,
        vy: 24 + (i % 6) * 2.5
      });
    }
    root.add(rainInst);

    // 2. 雪の結晶ドット（140粒・ゆらゆら舞い落ちる）
    const snowCount = 140;
    const snowInst = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.16, 5, 4),
      new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.92, depthWrite: false }),
      snowCount
    );
    snowInst.frustumCulled = false;
    snowInst.visible = false;
    const snowFlakes = [];
    for (let i = 0; i < snowCount; i++) {
      snowFlakes.push({
        ox: ((i * 43) % 100) / 100 * 64 - 32,
        y: ((i * 29) % 100) / 100 * 24,
        oz: ((i * 67) % 100) / 100 * 64 - 32,
        vy: 2.2 + (i % 5) * 0.45,
        phase: i * 0.7,
        scale: 0.75 + (i % 4) * 0.28
      });
    }
    root.add(snowInst);

    // 3. 強風ライン（42本の白い風リボンが +X 方向へ吹き抜ける）
    const windCount = 42;
    const windInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(4.2, 0.11, 0.14),
      new THREE.MeshBasicMaterial({ color: '#f0f9ff', transparent: true, opacity: 0.56, depthWrite: false }),
      windCount
    );
    windInst.frustumCulled = false;
    windInst.visible = false;
    const windLines = [];
    for (let i = 0; i < windCount; i++) {
      windLines.push({
        ox: ((i * 61) % 100) / 100 * 72 - 36,
        y: 1.0 + ((i * 17) % 13),
        oz: ((i * 47) % 100) / 100 * 64 - 32,
        vx: 22 + (i % 5) * 4.5,
        phase: i * 0.9
      });
    }
    root.add(windInst);

    let weatherId = 'sunny';

    return {
      root,
      getWeather() {
        return weatherId;
      },
      setWeather(nextId) {
        weatherId = (nextId === 'rain' || nextId === 'snow' || nextId === 'wind') ? nextId : 'sunny';
        rainInst.visible = (weatherId === 'rain');
        snowInst.visible = (weatherId === 'snow');
        windInst.visible = (weatherId === 'wind');
        root.visible = (weatherId !== 'sunny');
      },
      update(dt, clockTime, focusX = 0, focusZ = 0) {
        if (!root.visible) return;
        if (weatherId === 'rain') {
          for (let i = 0; i < rainCount; i++) {
            const d = rainDrops[i];
            d.y -= d.vy * dt;
            d.ox += 3.2 * dt;
            if (d.y < 0.2) {
              d.y += 24;
              d.ox = ((d.ox + 32) % 64) - 32;
            }
            if (d.ox > 32) d.ox -= 64;
            dummy.position.set(focusX + d.ox, d.y, focusZ + d.oz);
            dummy.rotation.set(0, 0, 0.14);
            dummy.scale.set(1, 1, 1);
            dummy.updateMatrix();
            rainInst.setMatrixAt(i, dummy.matrix);
          }
          rainInst.instanceMatrix.needsUpdate = true;
        } else if (weatherId === 'snow') {
          for (let i = 0; i < snowCount; i++) {
            const f = snowFlakes[i];
            f.y -= f.vy * dt;
            if (f.y < 0.15) f.y += 24;
            const swayX = Math.sin(clockTime * 1.6 + f.phase) * 1.4;
            const swayZ = Math.cos(clockTime * 1.2 + f.phase) * 0.9;
            dummy.position.set(focusX + f.ox + swayX, f.y, focusZ + f.oz + swayZ);
            dummy.rotation.set(0, 0, 0);
            dummy.scale.setScalar(f.scale);
            dummy.updateMatrix();
            snowInst.setMatrixAt(i, dummy.matrix);
          }
          snowInst.instanceMatrix.needsUpdate = true;
        } else if (weatherId === 'wind') {
          for (let i = 0; i < windCount; i++) {
            const w = windLines[i];
            w.ox += w.vx * dt;
            if (w.ox > 36) w.ox -= 72;
            const waveY = Math.sin(clockTime * 5.2 + w.phase) * 0.45;
            dummy.position.set(focusX + w.ox, w.y + waveY, focusZ + w.oz);
            dummy.rotation.set(0, 0, Math.cos(clockTime * 5.2 + w.phase) * 0.06);
            dummy.scale.set(0.85 + Math.sin(clockTime * 4 + w.phase) * 0.25, 1, 1);
            dummy.updateMatrix();
            windInst.setMatrixAt(i, dummy.matrix);
          }
          windInst.instanceMatrix.needsUpdate = true;
        }
      }
    };
  }

  Object.assign(MatchAssets, {
    CUSTOM_UNIFORMS,
    CUSTOM_BALLS,
    STADIUM_THEMES,
    WEATHER_TYPES,
    createMatchStadium,
    applyTeamUniform,
    applyCustomBall,
    createWeatherSystem
  });
})(window);