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
      standA: '#1e40af',
      standB: '#1d4ed8',
      roof: '#f8fafc',
      boards: ['#2563eb', '#f59e0b', '#10b981', '#ef4444', '#0ea5e9', '#a855f7'],
      sky: '#5ec8f8',
      fog: '#9cd9fb',
      fogNear: 88,
      fogFar: 215,
      sunColor: '#fde047',
      sunPos: [34, 42, -96],
      sunScale: 1.0,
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
      standA: '#9a3412',
      standB: '#c2410c',
      roof: '#ffedd5',
      boards: ['#f97316', '#facc15', '#ec4899', '#ef4444', '#fb923c', '#a855f7'],
      sky: '#fb923c',
      fog: '#fdba74',
      fogNear: 78,
      fogFar: 205,
      sunColor: '#ef4444',
      sunPos: [22, 18, -98],
      sunScale: 1.38,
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
      sunLightInt: 0.95,
      rimCol: '#f472b6',
      rimInt: 0.42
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
      standA: '#1e1b4b',
      standB: '#312e81',
      roof: '#cbd5e1',
      boards: ['#38bdf8', '#facc15', '#f43f5e', '#4ade80', '#c084fc', '#fb923c'],
      sky: '#0b122b',
      fog: '#172554',
      fogNear: 82,
      fogFar: 220,
      sunColor: '#fef08a',
      sunPos: [-30, 44, -96],
      sunScale: 0.92,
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
      standA: '#0284c7',
      standB: '#0ea5e9',
      roof: '#ffffff',
      boards: ['#38bdf8', '#ffffff', '#60a5fa', '#22d3ee', '#818cf8', '#f472b6'],
      sky: '#bae6fd',
      fog: '#e0f2fe',
      fogNear: 76,
      fogFar: 195,
      sunColor: '#fffbeb',
      sunPos: [30, 38, -96],
      sunScale: 0.9,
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
      outerGround: '#fde68a',
      standA: '#0891b2',
      standB: '#06b6d4',
      roof: '#fef3c7',
      boards: ['#f43f5e', '#facc15', '#06b6d4', '#fb923c', '#22c55e', '#f472b6'],
      sky: '#38bdf8',
      fog: '#7dd3fc',
      fogNear: 90,
      fogFar: 225,
      sunColor: '#fef08a',
      sunPos: [26, 46, -94],
      sunScale: 1.15,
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
      standA: '#4c1d95',
      standB: '#6d28d9',
      roof: '#38bdf8',
      boards: ['#22d3ee', '#e879f9', '#facc15', '#38bdf8', '#a855f7', '#4ade80'],
      sky: '#050816',
      fog: '#1e1b4b',
      fogNear: 86,
      fogFar: 230,
      sunColor: '#38bdf8',
      sunPos: [28, 38, -96],
      sunScale: 1.55,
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

  /**
   * 11対11対応 フルサイズ3Dスタジアム（両側ゴール・4面スタンド・観客・照明4基・ベンチ・コーナーフラッグ・花火）
   */
  function createMatchStadium(pitchCfg) {
    const root = new THREE.Group();
    root.name = 'FullMatchStadium';

    const totalW = pitchCfg.width + 14;  // 70
    const totalL = pitchCfg.length + 16; // 104

    // 外周地面（スタジアムのさらに外）
    const outerGround = new THREE.Mesh(
      new THREE.PlaneGeometry(240, 260),
      new THREE.MeshLambertMaterial({ color: '#15803d' })
    );
    outerGround.rotation.x = -Math.PI / 2;
    outerGround.position.y = -0.06;
    root.add(outerGround);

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

    // 4面3段スタンド＆屋根
    const standMatA = Soccer3D.makeToonMaterial('#1e40af');
    const standMatB = Soccer3D.makeToonMaterial('#1d4ed8');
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
    root.add(standsGroup);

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
    [
      { z: 12, seatCol: '#2563eb' },
      { z: -12, seatCol: '#ef4444' }
    ].forEach(bDef => {
      const bg = new THREE.Group();
      bg.position.set(-pitchCfg.halfW - 3.6, 0, bDef.z);
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.25, 2.2, 8.2), benchBodyMat);
      back.position.set(-0.9, 1.1, 0);
      bg.add(back);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.18, 8.4), benchGlassMat);
      roof.position.set(0, 2.25, 0);
      bg.add(roof);
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.55, 7.6), Soccer3D.makeToonMaterial(bDef.seatCol));
      seat.position.set(-0.25, 0.45, 0);
      bg.add(seat);
      benchesGroup.add(bg);
    });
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
    let lastBoardSig = '';
    let windFactor = 1.0;
    let currentThemeId = 'day';
    let courtFlipped = false;
    let baseSunX = 34;
    const tmpSky = new THREE.Color();
    const tmpFog = new THREE.Color();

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
      /** 後半・延長後半コートチェンジ：攻める方向（上＝-Z）は変えずにコート側（ベンチ・応援席・看板・芝目・太陽・気球）を180°反転！ */
      setCourtSideFlipped(flipped) {
        const next = Boolean(flipped);
        courtFlipped = next;
        pitchMesh.rotation.z = next ? Math.PI : 0;
        benchesGroup.rotation.y = next ? Math.PI : 0;
        boardsMesh.rotation.y = next ? Math.PI : 0;
        balloons.scale.x = next ? -1 : 1;
        sun.position.x = next ? -baseSunX : baseSunX;
        applyFanSectionColors(next);
      },
      setWindFactor(mult = 1.0) {
        windFactor = Math.max(0.5, mult);
      },
      /** スタジアムテーマ（6種）＆天候に応じた空・霧・照明・芝・スタンドを一括反映 */
      applyTheme(themeId, scene, lights, weatherId = 'sunny') {
        const th = STADIUM_THEMES[themeId] || STADIUM_THEMES.day;
        currentThemeId = th.id;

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
        standMatA.color.set(th.standA);
        standMatB.color.set(th.standB);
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
            scene.fog.near = weatherId === 'rain' || weatherId === 'snow' ? Math.max(58, th.fogNear - 18) : th.fogNear;
            scene.fog.far = weatherId === 'rain' || weatherId === 'snow' ? Math.max(150, th.fogFar - 32) : th.fogFar;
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
        cheerTimer = Math.max(cheerTimer, duration);
      },
      /** 花火・観客ジャンプ等の進行中エフェクトを即時リセット（タイトル復帰・シミュ終了時用） */
      resetEffects() {
        if (cheerTimer > 0) {
          cheerTimer = 0;
          for (let i = 0; i < fanPositions.length; i++) {
            const fp = fanPositions[i];
            dummy.position.set(fp.x, fp.y, fp.z);
            dummy.rotation.set(0, 0, 0);
            dummy.scale.set(1, 1, 1);
            dummy.updateMatrix();
            fansInst.setMatrixAt(i, dummy.matrix);
          }
          fansInst.instanceMatrix.needsUpdate = true;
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

        // コーナーフラッグの揺れ（強風時はバタバタ激しくなびく）
        for (let i = 0; i < flagCloths.length; i++) {
          flagCloths[i].rotation.y = (windFactor > 1.5 ? 0.38 : 0) + Math.sin(clockTime * 5.2 * windFactor + i) * (0.35 * Math.min(1.65, windFactor));
        }
        if (starsInst.visible) {
          starsInst.rotation.y = clockTime * 0.012;
        }

        // ゴール時の観客ジャンプ応援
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