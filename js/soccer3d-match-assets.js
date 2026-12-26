/**
 * 11人対11人フルサイズ試合用の拡張3Dアセット群
 * ワークスペース内の soccer3d-kit/soccer3d-assets.js を活かしつつ、
 * 足りない3Dデータ（両側ゴール付きフルスタジアム・観客360度・ベンチ・コーナーフラッグ・
 * スライディング＆転倒モーション・敵GKデザイン・3Dガイドマーカー・砂煙＆紙吹雪・必殺衝撃波）を追加する。
 */
(function (root) {
  'use strict';

  const SoccerGame = (root.SoccerGame = root.SoccerGame || {});

  function applySRGB(tex) {
    if ('colorSpace' in tex && THREE.SRGBColorSpace) {
      tex.colorSpace = THREE.SRGBColorSpace;
    } else if ('encoding' in tex && THREE.sRGBEncoding) {
      tex.encoding = THREE.sRGBEncoding;
    }
    return tex;
  }

  /**
   * カスタムシミュレーター用プリセット一覧（将来本編へもそのまま流用可能）
   */
  const CUSTOM_UNIFORMS = [
    { id: 'u_japan',   name: 'サムライ',   icon: '🇯🇵', main: '#1d4ed8', sub: '#ffffff', shorts: '#1e3a8a', swatch: ['#1d4ed8', '#ffffff'] },
    { id: 'u_blue',    name: 'ブルー',     icon: '💙', main: '#2563eb', sub: '#ffffff', shorts: '#1e3a8a', swatch: ['#2563eb', '#93c5fd'] },
    { id: 'u_red',     name: 'レッド',     icon: '❤️', main: '#dc2626', sub: '#fef08a', shorts: '#7f1d1d', swatch: ['#dc2626', '#fef08a'] },
    { id: 'u_yellow',  name: 'イエロー',   icon: '💛', main: '#eab308', sub: '#1d4ed8', shorts: '#1e40af', swatch: ['#eab308', '#1d4ed8'] },
    { id: 'u_green',   name: 'グリーン',   icon: '💚', main: '#16a34a', sub: '#ffffff', shorts: '#14532d', swatch: ['#16a34a', '#bbf7d0'] },
    { id: 'u_black',   name: 'ブラック金', icon: '🖤', main: '#18181b', sub: '#facc15', shorts: '#09090b', swatch: ['#18181b', '#facc15'] },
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
    { id: 'sunny', name: 'はれ',       icon: '☀️', desc: '☀️ はれ：ふつうの ばっちり コンディション！' },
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
    ctx.fillText('BLUE', 96, 38);

    ctx.fillStyle = '#f87171';
    ctx.font = '900 28px sans-serif';
    ctx.fillText('RED', W - 96, 38);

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

    // 観客ドット約228人（1ドローコール InstancedMesh・ゴール時に跳ねる）
    const fanPositions = [];
    // 北・南スタンドの観客
    for (let i = 0; i < 48; i++) {
      const row = i % 3;
      const fx = -31 + (i / 47) * 62;
      fanPositions.push({ x: fx, y: 2.25 + row * 1.4, z: -(fenceZ + 2.0 + row * 2.5), phase: i * 0.45 });
      fanPositions.push({ x: fx, y: 2.25 + row * 1.4, z:  (fenceZ + 2.0 + row * 2.5), phase: i * 0.45 + 1.2 });
    }
    // 西・東スタンドの観客
    for (let i = 0; i < 66; i++) {
      const row = i % 3;
      const fz = -45 + (i / 65) * 90;
      fanPositions.push({ x: -(fenceX + 2.0 + row * 2.5), y: 2.25 + row * 1.4, z: fz, phase: i * 0.35 });
      fanPositions.push({ x:  (fenceX + 2.0 + row * 2.5), y: 2.25 + row * 1.4, z: fz, phase: i * 0.35 + 1.7 });
    }
    const fanColors = ['#facc15', '#fb7185', '#38bdf8', '#ffffff', '#4ade80', '#fb923c'];
    const fansInst = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.45, 6, 5),
      new THREE.MeshBasicMaterial({ color: '#ffffff' }),
      fanPositions.length
    );
    fanPositions.forEach((fp, i) => {
      dummy.position.set(fp.x, fp.y, fp.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      fansInst.setMatrixAt(i, dummy.matrix);
      fansInst.setColorAt(i, col.set(fanColors[i % fanColors.length]));
    });
    fansInst.instanceMatrix.needsUpdate = true;
    if (fansInst.instanceColor) fansInst.instanceColor.needsUpdate = true;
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

    // サイドライン外の3Dチームベンチ2基（西サイド）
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
      root.add(bg);
    });

    // 北スタンド上の大型3D電光スコアボード（試合スコアをリアルタイム反映）
    const sbCanvas = document.createElement('canvas');
    sbCanvas.width = 512;
    sbCanvas.height = 160;
    drawDynamicScoreboard(sbCanvas, 0, 0, '03:00', null);
    const sbTex = applySRGB(new THREE.CanvasTexture(sbCanvas));
    const sbGroup = new THREE.Group();
    sbGroup.position.set(0, 12.2, -(fenceZ + 5.8));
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

    // ゴールお祝い3D花火（2基）
    const fireworks = [];
    const fwGeo = new THREE.OctahedronGeometry(0.55, 0);
    const fwCols = ['#fde047', '#fb7185', '#38bdf8', '#4ade80', '#f97316', '#e879f9'];
    for (let f = 0; f < 2; f++) {
      const fg = new THREE.Group();
      fg.visible = false;
      const sparks = [];
      for (let i = 0; i < 14; i++) {
        const ang = (i / 14) * Math.PI * 2;
        const m = new THREE.Mesh(fwGeo, new THREE.MeshBasicMaterial({ color: fwCols[i % fwCols.length], transparent: true, opacity: 1 }));
        fg.add(m);
        sparks.push({ mesh: m, dx: Math.cos(ang), dy: Math.sin(ang), dz: ((i % 3) - 1) * 0.35 });
      }
      root.add(fg);
      fireworks.push({ group: fg, sparks, timer: 0, dur: 1.5 });
    }

    let cheerTimer = 0;
    let lastBoardSig = '';
    let windFactor = 1.0;
    let currentThemeId = 'day';
    const tmpSky = new THREE.Color();
    const tmpFog = new THREE.Color();

    return {
      root,
      northGoal,
      southGoal,
      getThemeId() {
        return currentThemeId;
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
        sun.position.set(th.sunPos[0], th.sunPos[1], th.sunPos[2]);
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
      updateScoreboard(homeScore, awayScore, clockText, bannerText = null) {
        const sig = `${homeScore}|${awayScore}|${clockText}|${bannerText || ''}`;
        if (sig === lastBoardSig) return;
        lastBoardSig = sig;
        drawDynamicScoreboard(sbCanvas, homeScore, awayScore, clockText, bannerText);
        sbTex.needsUpdate = true;
      },
      triggerGoalCelebration(goalZ) {
        cheerTimer = 4.0;
        fireworks.forEach((fw, idx) => {
          fw.group.position.set(idx === 0 ? -12 : 12, 13 + idx * 2.5, goalZ + (goalZ < 0 ? -8 : 8));
          fw.group.visible = true;
          fw.timer = fw.dur;
        });
      },
      triggerCrowdCheer(duration = 2.4) {
        cheerTimer = Math.max(cheerTimer, duration);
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

        // 3D花火
        for (let f = 0; f < fireworks.length; f++) {
          const fw = fireworks[f];
          if (fw.timer > 0) {
            fw.timer = Math.max(0, fw.timer - dt);
            const p = 1 - fw.timer / fw.dur;
            const r = 0.6 + Math.sin(Math.min(1, p * 1.3) * Math.PI * 0.5) * 6.2;
            const fade = p < 0.7 ? 1 : Math.max(0, 1 - (p - 0.7) / 0.3);
            for (let i = 0; i < fw.sparks.length; i++) {
              const s = fw.sparks[i];
              s.mesh.position.set(s.dx * r, s.dy * r - p * p * 2.8, s.dz * r);
              s.mesh.material.opacity = fade;
              s.mesh.rotation.z += dt * 6;
            }
            if (fw.timer <= 0) fw.group.visible = false;
          }
        }
      }
    };
  }

  /**
   * 敵チームGKのユニフォームをライムグリーン系にして自チームGK（オレンジ）と見分けやすくする
   */
  function applyAwayKeeperLook(ch) {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 128;
    const ctx = c.getContext('2d');
    ctx.scale(0.5, 0.5);

    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, '#84cc16');
    g.addColorStop(1, '#15803d');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 256);

    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.moveTo(170, 55); ctx.lineTo(256, 118); ctx.lineTo(342, 55);
    ctx.stroke();

    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, 512, 28);
    ctx.font = '900 58px sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 8; ctx.strokeStyle = '#0f172a'; ctx.fillStyle = '#ffffff';
    ctx.strokeText('GK', 256, 185); ctx.fillText('GK', 256, 185);
    ctx.strokeText('1', 0, 175); ctx.fillText('1', 0, 175);
    ctx.strokeText('1', 512, 175); ctx.fillText('1', 512, 175);

    if (ch.torsoMat.map) ch.torsoMat.map.dispose();
    ch.torsoMat.map = applySRGB(new THREE.CanvasTexture(c));
    ch.torsoMat.needsUpdate = true;
    ch.sleeveMat.color.set('#22c55e');
    return ch;
  }

  /* =========================================================================
     キャラクター表情テクスチャキャッシュ＆リアルタイム切り替え
     mood: 'normal' | 'shoot' | 'steal' | 'shock' | 'happy' | 'angry'
     ========================================================================= */
  const FACE_EXPR_CACHE = new Map();

  function makeExpressionFaceTexture(variant = 0, isKeeper = false, mood = 'normal') {
    const key = `${variant}_${isKeeper ? 1 : 0}_${mood}`;
    if (FACE_EXPR_CACHE.has(key)) return FACE_EXPR_CACHE.get(key);

    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 128;
    const ctx = c.getContext('2d');
    ctx.scale(0.5, 0.5);

    // ベース肌グラデーション（soccer3d-kit の makeFaceTexture と完全一致）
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
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // 共通の大きなアニメ瞳を描くヘルパー
    const drawNormalEye = (ex, ey, intense = false) => {
      ctx.fillStyle = '#1e1b4b';
      ctx.beginPath();
      ctx.ellipse(ex, ey, intense ? 19 : 18, intense ? 20 : 22, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = eyeColor;
      ctx.beginPath();
      ctx.ellipse(ex, ey + 8, 12, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(ex, ey + 1, intense ? 7.5 : 8.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(ex - 7, ey - 8, intense ? 8 : 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(ex + 7, ey + 8, 3.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = outline;
      ctx.lineWidth = 6.5;
      ctx.beginPath();
      ctx.arc(ex, ey + 3, 21, 1.12 * Math.PI, 1.88 * Math.PI);
      ctx.stroke();
    };

    // 水色の冷や汗しずくを描くヘルパー
    const drawSweatDrop = (sx, sy) => {
      ctx.fillStyle = '#38bdf8';
      ctx.strokeStyle = '#0284c7';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(sx, sy - 16);
      ctx.quadraticCurveTo(sx + 13, sy + 2, sx, sy + 14);
      ctx.quadraticCurveTo(sx - 13, sy + 2, sx, sy - 16);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(sx - 3, sy + 1, 3, 0, Math.PI * 2);
      ctx.fill();
    };

    // ほっぺを描くヘルパー
    const drawCheeks = (alpha = 0.55) => {
      [-64, 64].forEach(dx => {
        ctx.fillStyle = `rgba(251, 113, 133, ${alpha})`;
        ctx.beginPath();
        ctx.ellipse(cx + dx, 160, 17, 10, 0, 0, Math.PI * 2);
        ctx.fill();
      });
    };

    if (mood === 'shoot') {
      // 気合い・シュート・ダッシュ・PK：キリッとつり上がった眉＆歯を食いしばる叫び口！
      ctx.strokeStyle = outline;
      ctx.lineWidth = 8.5;
      ctx.beginPath(); ctx.moveTo(cx - 60, 96); ctx.lineTo(cx - 18, 114); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx + 60, 96); ctx.lineTo(cx + 18, 114); ctx.stroke();

      drawNormalEye(cx - 38, 136, true);
      drawNormalEye(cx + 38, 136, true);
      drawCheeks(0.62);

      // 気合いの大きな叫び口（上下の白い歯がくっきり！）
      ctx.fillStyle = '#be123c';
      ctx.strokeStyle = outline;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(cx - 30, 166);
      ctx.quadraticCurveTo(cx, 158, cx + 30, 166);
      ctx.quadraticCurveTo(cx + 34, 198, cx, 198);
      ctx.quadraticCurveTo(cx - 34, 198, cx - 30, 166);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(cx - 24, 165, 48, 9);
      ctx.fillRect(cx - 20, 188, 40, 7);
    } else if (mood === 'steal') {
      // ボール奪取・ナイスセーブ：ドヤウインク＆自信たっぷりのニカッ笑顔！
      ctx.strokeStyle = outline;
      ctx.lineWidth = 7.5;
      ctx.beginPath(); ctx.moveTo(cx - 58, 100); ctx.quadraticCurveTo(cx - 38, 86, cx - 20, 100); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx + 20, 102); ctx.quadraticCurveTo(cx + 40, 92, cx + 58, 104); ctx.stroke();

      // 左目：元気なアーチウインク（＾）
      ctx.strokeStyle = outline;
      ctx.lineWidth = 8.5;
      ctx.beginPath();
      ctx.moveTo(cx - 56, 142);
      ctx.quadraticCurveTo(cx - 38, 114, cx - 20, 142);
      ctx.stroke();
      // 右目：キラッと大きな瞳
      drawNormalEye(cx + 38, 136, true);
      drawCheeks(0.65);

      // 得意げスマイル（ニカッと白い歯）
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = outline;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(cx - 32, 165);
      ctx.quadraticCurveTo(cx, 174, cx + 32, 161);
      ctx.quadraticCurveTo(cx + 26, 194, cx, 194);
      ctx.quadraticCurveTo(cx - 26, 194, cx - 32, 165);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (mood === 'shock') {
      // 奪われた・転倒・吹っ飛び・失点：＞＜のコミカルショック目＋冷や汗＋あわわ口！
      ctx.strokeStyle = outline;
      ctx.lineWidth = 7.5;
      // ハの字困り眉
      ctx.beginPath(); ctx.moveTo(cx - 58, 114); ctx.lineTo(cx - 22, 98); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx + 58, 114); ctx.lineTo(cx + 22, 98); ctx.stroke();

      // 左目：＞、右目：＜
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.moveTo(cx - 54, 120);
      ctx.lineTo(cx - 24, 136);
      ctx.lineTo(cx - 54, 152);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx + 54, 120);
      ctx.lineTo(cx + 24, 136);
      ctx.lineTo(cx + 54, 152);
      ctx.stroke();

      drawSweatDrop(cx + 72, 108);
      drawCheeks(0.35);

      // あわわの縦長ショック口
      ctx.fillStyle = '#9f1239';
      ctx.strokeStyle = outline;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.ellipse(cx, 182, 22, 17, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fb7185';
      ctx.beginPath();
      ctx.ellipse(cx, 191, 12, 6, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (mood === 'happy') {
      // ゴール・勝利：満面の⌒⌒スマイル＋ピンクほっぺ＋キラキラ星！
      ctx.strokeStyle = outline;
      ctx.lineWidth = 7;
      ctx.beginPath(); ctx.moveTo(cx - 58, 98); ctx.quadraticCurveTo(cx - 38, 84, cx - 20, 98); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx + 20, 98); ctx.quadraticCurveTo(cx + 38, 84, cx + 58, 98); ctx.stroke();

      // 両目とも大きく弧を描くニッコリ笑顔目
      ctx.lineWidth = 9;
      [-38, 38].forEach(dx => {
        ctx.beginPath();
        ctx.moveTo(cx + dx - 18, 144);
        ctx.quadraticCurveTo(cx + dx, 114, cx + dx + 18, 144);
        ctx.stroke();
      });

      drawCheeks(0.78);
      // 目の横にキラッと光る星アクセント
      ctx.fillStyle = '#facc15';
      [-74, 74].forEach(dx => {
        const sx = cx + dx, sy = 122;
        ctx.beginPath();
        ctx.moveTo(sx, sy - 11); ctx.lineTo(sx + 4, sy - 4); ctx.lineTo(sx + 11, sy);
        ctx.lineTo(sx + 4, sy + 4); ctx.lineTo(sx, sy + 11); ctx.lineTo(sx - 4, sy + 4);
        ctx.lineTo(sx - 11, sy); ctx.lineTo(sx - 4, sy - 4);
        ctx.closePath();
        ctx.fill();
      });

      // 大喜びの笑顔口
      ctx.fillStyle = '#be123c';
      ctx.strokeStyle = outline;
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.moveTo(cx - 32, 162);
      ctx.quadraticCurveTo(cx, 168, cx + 32, 162);
      ctx.quadraticCurveTo(cx + 28, 200, cx, 200);
      ctx.quadraticCurveTo(cx - 28, 200, cx - 32, 162);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(cx - 25, 164, 50, 8);
      ctx.fillStyle = '#fb7185';
      ctx.beginPath();
      ctx.ellipse(cx, 190, 16, 8, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (mood === 'angry') {
      // ファウル・イエローカード提示：ムッとした眉＋焦り白目＋冷や汗＋ギュッ口！
      ctx.strokeStyle = outline;
      ctx.lineWidth = 8.5;
      ctx.beginPath(); ctx.moveTo(cx - 58, 98); ctx.lineTo(cx - 18, 114); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx + 58, 98); ctx.lineTo(cx + 18, 114); ctx.stroke();

      [-38, 38].forEach(dx => {
        const ex = cx + dx, ey = 138;
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = outline;
        ctx.lineWidth = 5.5;
        ctx.beginPath();
        ctx.ellipse(ex, ey, 17, 15, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.arc(ex, ey + 1, 7.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(ex - 3, ey - 2, 2.5, 0, Math.PI * 2);
        ctx.fill();
      });

      drawSweatDrop(cx + 72, 108);
      drawCheeks(0.45);

      // ギュッと食いしばった波線口
      ctx.strokeStyle = outline;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(cx - 26, 178);
      ctx.quadraticCurveTo(cx - 12, 168, cx, 178);
      ctx.quadraticCurveTo(cx + 12, 188, cx + 26, 176);
      ctx.stroke();
    } else {
      // normal（念のためのフォールバック通常顔）
      ctx.strokeStyle = outline;
      ctx.lineWidth = 7;
      ctx.beginPath(); ctx.moveTo(cx - 58, 104); ctx.quadraticCurveTo(cx - 40, 94, cx - 22, 103); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx + 22, 103); ctx.quadraticCurveTo(cx + 40, 94, cx + 58, 104); ctx.stroke();
      drawNormalEye(cx - 38, 136, false);
      drawNormalEye(cx + 38, 136, false);
      drawCheeks(0.55);
      ctx.strokeStyle = outline;
      ctx.lineWidth = 6;
      ctx.beginPath(); ctx.moveTo(cx - 22, 170); ctx.quadraticCurveTo(cx, 188, cx + 22, 170); ctx.stroke();
    }

    const tex = applySRGB(new THREE.CanvasTexture(c));
    FACE_EXPR_CACHE.set(key, tex);
    return tex;
  }

  /** キャラクターの顔テクスチャをシーン別表情へ即時切り替え（GCゼロ・キャッシュ共有） */
  function setCharacterExpression(ch, mood = 'normal') {
    if (!ch || !ch.headGroup) return;
    if (!ch._faceMat) {
      const headMesh = ch.headGroup.children.find(obj => obj.isMesh && obj.material && obj.material.map);
      if (!headMesh) return;
      ch._faceMat = headMesh.material;
      ch._normalFaceTex = headMesh.material.map;
      ch._currentMood = 'normal';
    }
    const targetMood = mood || 'normal';
    if (ch._currentMood === targetMood) return;
    ch._currentMood = targetMood;
    ch._faceMat.map = (targetMood === 'normal' && ch._normalFaceTex)
      ? ch._normalFaceTex
      : makeExpressionFaceTexture(ch.variant || 0, Boolean(ch.isKeeper), targetMood);
    ch._faceMat.needsUpdate = true;
  }

  /**
   * 試合用の拡張キャラクターポーズ更新
   * soccer3d-kit 標準のアクションに加え、slide / tumble / celebrate / gkCatch / gkThrow に対応
   */
  function updateMatchCharacter(ch, dt, clockTime) {
    if (!ch || !ch.action) return;
    const a = ch.action;
    const type = a.type;

    if (type === 'slide') {
      // 低く芝を滑るスライディングポーズ
      a.t += dt;
      const p = Math.min(1, a.t / Math.max(0.05, a.dur || 0.42));
      const ease = Math.sin(Math.min(1, p * 1.25) * Math.PI * 0.5);
      ch.bodyRoot.position.set(0, 0.20, 0);
      ch.bodyRoot.rotation.set(-1.12 * ease, 0, 0.24 * ease);
      ch.headGroup.rotation.set(0.65 * ease, 0, 0);
      // 右脚を前に大きく突き出す
      ch.rightLeg.pivot.rotation.set(-1.15 * ease, 0, 0);
      ch.leftLeg.pivot.rotation.set(0.55 * ease, 0, -0.35 * ease);
      ch.leftArm.rotation.set(0.5 * ease, 0, -1.25 * ease);
      ch.rightArm.rotation.set(-0.3 * ease, 0, 0.95 * ease);
      if (p >= 1 && !a.loop) {
        a.type = ch.isKeeper ? 'keeperIdle' : 'idle';
        a.t = 0;
        a.loop = true;
        ch.resetPose();
      }
      Soccer3D.updateCharacterShadow(ch);
      return;
    }

    if (type === 'tumble') {
      // 奪われた・必殺シュートで吹っ飛んだときのコミカル転倒バウンド
      a.t += dt;
      const p = Math.min(1, a.t / Math.max(0.1, a.dur || 0.95));
      const bounce = p < 0.65 ? Math.abs(Math.sin((p / 0.65) * Math.PI * 1.5)) : 0;
      const recover = p > 0.68 ? (p - 0.68) / 0.32 : 0;
      ch.bodyRoot.position.set(0, bounce * 0.72 + (1 - recover) * 0.14, 0);
      ch.bodyRoot.rotation.set(-1.35 * (1 - recover), 0, Math.sin(p * 14) * 0.28 * (1 - recover));
      ch.leftArm.rotation.set(0, 0, -2.3 * (1 - recover) - 0.36);
      ch.rightArm.rotation.set(0, 0, 2.3 * (1 - recover) + 0.36);
      ch.leftLeg.pivot.rotation.set(-0.8 * (1 - recover), 0, 0);
      ch.rightLeg.pivot.rotation.set(-0.6 * (1 - recover), 0, 0);
      if (p >= 1 && !a.loop) {
        a.type = ch.isKeeper ? 'keeperIdle' : 'idle';
        a.t = 0;
        a.loop = true;
        ch.resetPose();
      }
      Soccer3D.updateCharacterShadow(ch);
      return;
    }

    if (type === 'celebrate') {
      // ゴールパフォーマンス用：喜びジャンプ＆バンザイ＆くるくる
      a.t += dt;
      const bounce = Math.abs(Math.sin(clockTime * 9.5));
      ch.bodyRoot.position.set(0, bounce * 0.95, 0);
      ch.bodyRoot.rotation.set(0, Math.sin(clockTime * 4.5) * 0.45, Math.sin(clockTime * 9.5) * 0.14);
      ch.leftArm.rotation.set(0, 0, -2.65);
      ch.rightArm.rotation.set(0, 0, 2.65);
      ch.headGroup.rotation.z = Math.sin(clockTime * 11) * 0.16;
      ch.leftLeg.pivot.rotation.x = bounce * 0.35;
      ch.rightLeg.pivot.rotation.x = -bounce * 0.35;
      Soccer3D.updateCharacterShadow(ch);
      return;
    }

    if (type === 'gkCatch') {
      a.t += dt;
      const p = Math.min(1, a.t / Math.max(0.1, a.dur || 0.55));
      ch.bodyRoot.position.set(0, Math.sin(p * Math.PI) * 0.22, 0);
      ch.bodyRoot.rotation.set(0.10, 0, 0);
      ch.leftArm.rotation.set(-1.38, 0, 0.22);
      ch.rightArm.rotation.set(-1.38, 0, -0.22);
      ch.leftArm.scale.set(1, 1, 1);
      ch.rightArm.scale.set(1, 1, 1);
      if (p >= 1 && !a.loop) {
        a.type = 'keeperIdle';
        a.t = 0;
        a.loop = true;
        ch.resetPose();
      }
      Soccer3D.updateCharacterShadow(ch);
      return;
    }

    if (type === 'gkHoldBall') {
      // ミラクルセーブ後・保持中：両手のグローブでボールをしっかり抱え続けて誇らしげに喜ぶポーズ
      const hop = Math.abs(Math.sin(clockTime * 6.0));
      const sway = Math.sin(clockTime * 3.0) * 0.06;
      ch.bodyRoot.position.set(0, hop * 0.22, 0);
      ch.bodyRoot.rotation.set(0.08, sway, sway * 0.5);
      ch.headGroup.rotation.set(-0.06, 0, sway * 0.8);
      ch.leftLeg.pivot.rotation.set(hop * 0.16, 0, 0);
      ch.rightLeg.pivot.rotation.set(-hop * 0.16, 0, 0);
      // 両グローブを胸の前（x≈±0.30, y≈1.08, z≈+0.54）へ寄せてボールをガッチリ包み込む
      ch.leftArm.rotation.set(-1.38, 0, 0.22);
      ch.rightArm.rotation.set(-1.38, 0, -0.22);
      ch.leftArm.scale.set(1, 1, 1);
      ch.rightArm.scale.set(1, 1, 1);
      Soccer3D.updateCharacterShadow(ch);
      return;
    }

    if (type === 'throwInHold') {
      // スローイン構え：ボールを両手で頭上高く掲げて狙いを定めるモーション
      const sway = Math.sin(clockTime * 3.2) * 0.05;
      ch.bodyRoot.position.set(0, Math.abs(sway) * 0.35, 0);
      ch.bodyRoot.rotation.set(-0.14 + sway, 0, 0);
      ch.headGroup.rotation.set(0.08, 0, 0);
      ch.leftArm.rotation.set(-2.75, 0.28, -0.25);
      ch.rightArm.rotation.set(-2.75, -0.28, 0.25);
      ch.leftLeg.pivot.rotation.set(-0.18, 0, 0);
      ch.rightLeg.pivot.rotation.set(0.18, 0, 0);
      Soccer3D.updateCharacterShadow(ch);
      return;
    }

    if (type === 'throwInThrow') {
      // スローイン投擲＋投げた後の余韻（フォロースルーでボールを見送り、ゆっくり構えを戻す）
      a.t += dt;
      const p = Math.min(1, a.t / Math.max(0.2, a.dur || 0.95));
      let bodyY = 0;
      let bodyZ = 0;
      let bodyRx = 0;
      let headRx = 0;
      let armX = 0;
      let armY = 0;
      let armZ = 0;
      let leftLegX = 0;
      let rightLegX = 0;

      if (p < 0.18) {
        // 1. リリース：頭上から両腕と上体を一気に前へ振り下ろす
        const q = p / 0.18;
        const ease = 1 - Math.pow(1 - q, 2);
        bodyY = Math.sin(q * Math.PI) * 0.14;
        bodyZ = ease * 0.22;
        bodyRx = -0.22 + ease * 0.60;   // -0.22 -> +0.38（しっかり前傾）
        headRx = 0.08 - ease * 0.24;    // 視線を前上方へ
        armX = -2.85 + ease * 1.95;     // -2.85 -> -0.90（両腕を前方へ伸ばし切る）
        armY = 0.28 - ease * 0.06;
        armZ = -0.24 - ease * 0.08;
        leftLegX = -0.18 - ease * 0.16; // 踏み込み前足
        rightLegX = 0.18 + ease * 0.28; // 後ろ足を軽く引きずる
      } else if (p < 0.72) {
        // 2. 余韻（フォロースルー）：伸ばした両腕と前傾姿勢のまま、飛んでいくボールを見送る
        const q = (p - 0.18) / 0.54;
        const recoil = Math.sin(q * Math.PI) * 0.05;
        bodyY = -0.04 + recoil * 0.6;
        bodyZ = 0.22 - q * 0.06;
        bodyRx = 0.38 - q * 0.10 + recoil;
        headRx = -0.16 - Math.sin(q * Math.PI) * 0.08; // ボールの放物線を追うように少し見上げる
        armX = -0.90 - q * 0.12 + recoil;
        armY = 0.22 - q * 0.12;
        armZ = -0.32 - q * 0.12; // 投げ終わりに両手がふんわり外へ開く
        leftLegX = -0.34 + q * 0.08;
        rightLegX = 0.46 - q * 0.10;
      } else {
        // 3. 構え戻し：余韻から自然に直立姿勢へ戻ってピッチ内へ戻る準備
        const q = (p - 0.72) / 0.28;
        const s = q * q * (3 - 2 * q); // smoothstep
        bodyY = -0.04 * (1 - s);
        bodyZ = 0.16 * (1 - s);
        bodyRx = 0.28 * (1 - s);
        headRx = -0.16 * (1 - s);
        armX = -1.02 * (1 - s);
        armY = 0.10 * (1 - s);
        armZ = -0.44 * (1 - s) - 0.18 * s;
        leftLegX = -0.26 * (1 - s);
        rightLegX = 0.36 * (1 - s);
      }

      ch.bodyRoot.position.set(0, bodyY, bodyZ);
      ch.bodyRoot.rotation.set(bodyRx, 0, 0);
      ch.headGroup.rotation.set(headRx, 0, 0);
      ch.leftArm.rotation.set(armX, armY, armZ);
      ch.rightArm.rotation.set(armX, -armY, -armZ);
      ch.leftLeg.pivot.rotation.set(leftLegX, 0, 0);
      ch.rightLeg.pivot.rotation.set(rightLegX, 0, 0);

      if (p >= 1 && !a.loop) {
        a.type = 'idle';
        a.t = 0;
        a.loop = true;
        ch.resetPose();
      }
      Soccer3D.updateCharacterShadow(ch);
      return;
    }

    if (type === 'shootKick') {
      // シュート蹴り抜き＋余韻（振り抜いた脚とバランス腕を残してボールを見送り、ゆっくり着地する）
      a.t += dt;
      const p = Math.min(1, a.t / Math.max(0.2, a.dur || 0.88));
      let bodyY = 0;
      let bodyRx = 0;
      let bodyRy = 0;
      let headRy = 0;
      let rightLegX = 0;
      let leftLegX = 0;
      let leftArmX = 0;
      let leftArmZ = -0.36;
      let rightArmX = 0;
      let rightArmZ = 0.36;

      if (p < 0.20) {
        // 1. インパクト＆豪快な振り抜き
        const q = p / 0.20;
        const ease = 1 - Math.pow(1 - q, 2);
        bodyY = Math.sin(q * Math.PI) * 0.24;
        bodyRx = -0.18 * ease;          // 振り抜きでわずかに上体が反る
        bodyRy = -0.34 * ease;          // 右足キックに伴う腰のひねり
        headRy = 0.28 * ease;           // 顔はゴール方向を見据える
        rightLegX = 0.35 - ease * 1.67; // 後ろから前方高くへ振り抜く（-> -1.32）
        leftLegX = 0.20 * ease;         // 軸足はしっかり踏み込み
        leftArmX = -0.35 * ease;
        leftArmZ = -0.36 - ease * 0.94; // バランスを取る左腕を大きく広げる
        rightArmX = 0.28 * ease;
        rightArmZ = 0.36 + ease * 0.74;
      } else if (p < 0.72) {
        // 2. 余韻（フォロースルー）：蹴り足を前に残したままシュートの行方を見送る
        const q = (p - 0.20) / 0.52;
        const settle = Math.sin(q * Math.PI) * 0.04;
        bodyY = 0.04 * (1 - q) + settle * 0.4;
        bodyRx = -0.18 + q * 0.09 - settle;
        bodyRy = -0.34 + q * 0.12;
        headRy = 0.28 - q * 0.08;
        rightLegX = -1.32 + q * 0.48 - settle; // 振り上げた右足をゆっくり下げながら余韻を保つ
        leftLegX = 0.20 - q * 0.06;
        leftArmX = -0.35 + q * 0.14;
        leftArmZ = -1.30 + q * 0.34;
        rightArmX = 0.28 - q * 0.10;
        rightArmZ = 1.10 - q * 0.28;
      } else {
        // 3. 着地＆構え戻し：自然に両足を揃えて通常体勢へ戻る
        const q = (p - 0.72) / 0.28;
        const s = q * q * (3 - 2 * q); // smoothstep
        bodyY = 0;
        bodyRx = -0.09 * (1 - s);
        bodyRy = -0.22 * (1 - s);
        headRy = 0.20 * (1 - s);
        rightLegX = -0.84 * (1 - s);
        leftLegX = 0.14 * (1 - s);
        leftArmX = -0.21 * (1 - s);
        leftArmZ = -0.96 * (1 - s) - 0.36 * s;
        rightArmX = 0.18 * (1 - s);
        rightArmZ = 0.82 * (1 - s) + 0.36 * s;
      }

      ch.bodyRoot.position.set(0, bodyY, 0);
      ch.bodyRoot.rotation.set(bodyRx, bodyRy, 0);
      ch.headGroup.rotation.set(0, headRy, 0);
      ch.rightLeg.pivot.rotation.set(rightLegX, 0, 0);
      ch.leftLeg.pivot.rotation.set(leftLegX, 0, 0);
      ch.leftArm.rotation.set(leftArmX, 0, leftArmZ);
      ch.rightArm.rotation.set(rightArmX, 0, rightArmZ);

      if (p >= 1 && !a.loop) {
        a.type = 'idle';
        a.t = 0;
        a.loop = true;
        ch.resetPose();
      }
      Soccer3D.updateCharacterShadow(ch);
      return;
    }

    if (type === 'gkStruggle') {
      // ひっさつシュートを受け止めて必死にブルブル踏ん張るコミカルポーズ
      a.t += dt;
      const shakeX = Math.sin(clockTime * 58) * 0.09;
      const shakeZ = Math.cos(clockTime * 47) * 0.04;
      ch.bodyRoot.position.set(shakeX, -0.08 + Math.abs(Math.sin(clockTime * 32)) * 0.05, shakeZ);
      ch.bodyRoot.rotation.set(-0.24, Math.sin(clockTime * 28) * 0.07, Math.sin(clockTime * 42) * 0.12);
      ch.headGroup.rotation.set(0.18, 0, Math.sin(clockTime * 38) * 0.10);
      ch.leftLeg.pivot.rotation.set(-0.38, 0, -0.25);
      ch.rightLeg.pivot.rotation.set(0.32, 0, 0.25);
      ch.leftArm.rotation.set(-1.42, 0.45, -0.28);
      ch.rightArm.rotation.set(-1.42, -0.45, 0.28);
      ch.leftArm.scale.set(1, 1.08, 1);
      ch.rightArm.scale.set(1, 1.08, 1);
      Soccer3D.updateCharacterShadow(ch);
      return;
    }

    if (type === 'gkThrow') {
      a.t += dt;
      const p = Math.min(1, a.t / Math.max(0.1, a.dur || 0.52));
      const swing = Math.sin(Math.min(1, p * 1.35) * Math.PI * 0.5);
      ch.bodyRoot.rotation.set(-0.2 + swing * 0.5, 0, 0);
      ch.bodyRoot.position.set(0, Math.sin(p * Math.PI) * 0.18, 0);
      ch.rightArm.rotation.set(-2.2 + swing * 2.9, 0, 2.5 - swing * 1.8);
      ch.leftArm.rotation.set(0.3, 0, -0.9);
      if (p >= 1 && !a.loop) {
        a.type = 'keeperIdle';
        a.t = 0;
        a.loop = true;
        ch.resetPose();
      }
      Soccer3D.updateCharacterShadow(ch);
      return;
    }

    if (type === 'rest') {
      // ハーフタイム小休止用：深呼吸＆ストレッチ／観客に手を振るコミカル休憩モーション
      const slow = clockTime * 2.4;
      const stretch = Math.sin(slow);
      ch.bodyRoot.position.set(0, Math.abs(stretch) * 0.08, 0);
      ch.bodyRoot.rotation.set(Math.sin(slow * 0.7) * 0.08, 0, Math.cos(slow * 0.7) * 0.09);
      ch.headGroup.rotation.set(0, Math.sin(slow * 0.9) * 0.22, 0);
      ch.leftArm.rotation.set(0, 0, -0.55 - Math.max(0, stretch) * 1.55);
      ch.rightArm.rotation.set(0, 0, 0.55 + Math.max(0, -stretch) * 1.55);
      ch.leftLeg.pivot.rotation.x = 0;
      ch.rightLeg.pivot.rotation.x = 0;
      Soccer3D.updateCharacterShadow(ch);
      return;
    }

    if (type === 'huddle') {
      // 円陣セット用：みんなで揃って「エイ・エイ・オー!!」のタメ＆拳突き上げジャンプ！
      const cyc = (clockTime * 0.65) % 1; // 1.54秒周期で一斉に掛け声！
      let jump = 0;
      let armLift = 0.2;
      let leanX = 0.28;
      if (cyc < 0.45) {
        // タメ（みんなで低く構えてウズウズ）
        const p = cyc / 0.45;
        leanX = 0.32 + Math.sin(p * Math.PI * 2) * 0.06;
        jump = -0.06 * Math.sin(p * Math.PI);
        armLift = 0.15;
      } else if (cyc < 0.82) {
        // オーー!!（一斉に拳を天高く突き上げてジャンプ！）
        const p = (cyc - 0.45) / 0.37;
        const arc = Math.sin(p * Math.PI);
        jump = arc * 0.85;
        leanX = -0.14 * arc;
        armLift = 2.65 * Math.min(1, p * 3.0);
      } else {
        // 着地してニコッと構え戻し
        const p = (cyc - 0.82) / 0.18;
        leanX = 0.28 * p;
        armLift = 2.65 * (1 - p);
      }
      ch.bodyRoot.position.set(0, Math.max(-0.08, jump), 0);
      ch.bodyRoot.rotation.set(leanX, 0, 0);
      ch.headGroup.rotation.set(-leanX * 0.4, 0, 0);
      ch.leftArm.rotation.set(-0.35, 0, -0.35 - armLift);
      ch.rightArm.rotation.set(-0.35, 0, 0.35 + armLift);
      ch.leftLeg.pivot.rotation.x = jump > 0.1 ? 0.28 : 0;
      ch.rightLeg.pivot.rotation.x = jump > 0.1 ? -0.28 : 0;
      Soccer3D.updateCharacterShadow(ch);
      return;
    }

    if (type === 'radioTaiso') {
      // ラジオ体操セット用：22人全員が同じタイミングで伸び→左右屈伸→元気ジャンプ！
      const phase = (clockTime * 0.32) % 4; // 4フェーズの体操サイクル
      let bodyY = 0;
      let rotZ = 0;
      let rotX = 0;
      let lArmZ = -0.35;
      let rArmZ = 0.35;
      let legX = 0;
      if (phase < 1) {
        // 1. 大きく背伸び（両腕バンザイぐるり）
        const s = Math.sin(phase * Math.PI);
        bodyY = s * 0.22;
        lArmZ = -0.35 - s * 2.55;
        rArmZ = 0.35 + s * 2.55;
      } else if (phase < 2) {
        // 2. 左へぐーっと体側曲げ
        const s = Math.sin((phase - 1) * Math.PI);
        rotZ = 0.36 * s;
        lArmZ = -0.5;
        rArmZ = 0.4 + s * 2.45;
      } else if (phase < 3) {
        // 3. 右へぐーっと体側曲げ
        const s = Math.sin((phase - 2) * Math.PI);
        rotZ = -0.36 * s;
        lArmZ = -0.4 - s * 2.45;
        rArmZ = 0.5;
      } else {
        // 4. イチ・ニ！イチ・ニ！屈伸＆ピョンピョン
        const b = Math.abs(Math.sin((phase - 3) * Math.PI * 2));
        bodyY = b * 0.48 - 0.08;
        rotX = (1 - b) * 0.18;
        lArmZ = -0.6 - b * 1.45;
        rArmZ = 0.6 + b * 1.45;
        legX = (1 - b) * 0.32;
      }
      ch.bodyRoot.position.set(0, Math.max(-0.1, bodyY), 0);
      ch.bodyRoot.rotation.set(rotX, 0, rotZ);
      ch.headGroup.rotation.set(0, 0, rotZ * 0.45);
      ch.leftArm.rotation.set(0, 0, lArmZ);
      ch.rightArm.rotation.set(0, 0, rArmZ);
      ch.leftLeg.pivot.rotation.x = legX;
      ch.rightLeg.pivot.rotation.x = legX;
      Soccer3D.updateCharacterShadow(ch);
      return;
    }

    if (type === 'waveJump') {
      // 22人ウェーブセット用：左から右へ順番にバンザイ大ジャンプが波打つ！
      const delay = a.wavePhase || 0;
      const w = ((clockTime * 0.85 - delay) % 2.4 + 2.4) % 2.4;
      let jump = 0;
      let lift = 0;
      if (w < 0.72) {
        const s = Math.sin((w / 0.72) * Math.PI);
        jump = s * 1.05;
        lift = s * 2.7;
      }
      ch.bodyRoot.position.set(0, jump, 0);
      ch.bodyRoot.rotation.set(-0.12 * (jump > 0.1 ? 1 : 0), 0, Math.sin(clockTime * 3.5 + delay) * 0.06);
      ch.headGroup.rotation.set(0, 0, Math.sin(clockTime * 5 + delay) * 0.1);
      ch.leftArm.rotation.set(0, 0, -0.35 - lift);
      ch.rightArm.rotation.set(0, 0, 0.35 + lift);
      ch.leftLeg.pivot.rotation.x = jump * 0.35;
      ch.rightLeg.pivot.rotation.x = -jump * 0.35;
      Soccer3D.updateCharacterShadow(ch);
      return;
    }

    if (type === 'sitRest') {
      // 芝生お座り作戦タイムセット用：足を前に投げ出してぺたん座り＆うなずき休憩
      const sway = Math.sin(clockTime * 2.2 + (a.wavePhase || 0));
      ch.bodyRoot.position.set(0, -0.34, 0);
      ch.bodyRoot.rotation.set(-0.14 + Math.abs(sway) * 0.05, 0, sway * 0.08);
      ch.headGroup.rotation.set(0.08 + Math.sin(clockTime * 3.1 + (a.wavePhase || 0)) * 0.12, sway * 0.18, 0);
      ch.leftLeg.pivot.rotation.set(-1.32, 0, -0.18);
      ch.rightLeg.pivot.rotation.set(-1.32, 0, 0.18);
      ch.leftArm.rotation.set(-0.55, 0, -0.45);
      ch.rightArm.rotation.set(-0.55, 0, 0.45);
      Soccer3D.updateCharacterShadow(ch);
      return;
    }

    if (type === 'jogCircle') {
      // センターサークル行進セット用：軽快なスキップ＆ジョギング行進！
      const t = clockTime * 7.5 + (a.wavePhase || 0);
      const stride = Math.sin(t);
      const hop = Math.abs(Math.sin(t)) * 0.28;
      ch.bodyRoot.position.set(0, hop, 0);
      ch.bodyRoot.rotation.set(0.10, 0, stride * 0.08);
      ch.headGroup.rotation.set(0, 0, -stride * 0.08);
      ch.leftLeg.pivot.rotation.set(stride * 0.72, 0, 0);
      ch.rightLeg.pivot.rotation.set(-stride * 0.72, 0, 0);
      ch.leftArm.rotation.set(-stride * 0.65, 0, -0.42);
      ch.rightArm.rotation.set(stride * 0.65, 0, 0.42);
      Soccer3D.updateCharacterShadow(ch);
      return;
    }

    if (type === 'cheerClap') {
      // 応援ダンス対決セット用：リズムに合わせて左右ステップ＆元気な手拍子！
      const beat = clockTime * 6.8 + (a.wavePhase || 0);
      const bounce = Math.abs(Math.sin(beat));
      const sway = Math.sin(beat * 0.5);
      const clap = Math.abs(Math.sin(beat));
      ch.bodyRoot.position.set(sway * 0.18, bounce * 0.36, 0);
      ch.bodyRoot.rotation.set(0, sway * 0.16, sway * 0.14);
      ch.headGroup.rotation.set(0, 0, -sway * 0.14);
      ch.leftArm.rotation.set(-1.25, 0.45 + clap * 0.42, -0.55);
      ch.rightArm.rotation.set(-1.25, -0.45 - clap * 0.42, 0.55);
      ch.leftLeg.pivot.rotation.x = sway * 0.26;
      ch.rightLeg.pivot.rotation.x = -sway * 0.26;
      Soccer3D.updateCharacterShadow(ch);
      return;
    }

    if (type === 'goalKneeSlide') {
      // ゴールパフォーマンス2：芝生を滑るひざスライディング → 立ち上がりガッツポーズ！
      a.t += dt;
      if (a.t < 1.38) {
        const pump = Math.sin(a.t * 14) * 0.22;
        ch.bodyRoot.position.set(0, -0.26, 0);
        ch.bodyRoot.rotation.set(-0.34, 0, Math.sin(a.t * 9) * 0.06);
        ch.headGroup.rotation.set(0.22, 0, 0);
        ch.leftLeg.pivot.rotation.set(1.18, 0, -0.16);
        ch.rightLeg.pivot.rotation.set(1.18, 0, 0.16);
        ch.leftArm.rotation.set(-0.35, 0, -2.05 - pump);
        ch.rightArm.rotation.set(-0.35, 0, 2.05 + pump);
      } else {
        const t2 = a.t - 1.38;
        const hop = Math.abs(Math.sin(t2 * 7.2)) * 0.62;
        const pump = Math.sin(t2 * 12) * 0.24;
        ch.bodyRoot.position.set(0, hop, 0);
        ch.bodyRoot.rotation.set(-0.08 * hop, 0, Math.sin(t2 * 6) * 0.08);
        ch.headGroup.rotation.set(0, 0, Math.sin(t2 * 6) * 0.08);
        ch.leftLeg.pivot.rotation.set(hop * 0.35, 0, 0);
        ch.rightLeg.pivot.rotation.set(-hop * 0.35, 0, 0);
        ch.leftArm.rotation.set(-0.4, 0, -2.55 - pump);
        ch.rightArm.rotation.set(-0.4, 0, 2.55 + pump);
      }
      Soccer3D.updateCharacterShadow(ch);
      return;
    }

    if (type === 'goalAirplane') {
      // ゴールパフォーマンス3：両腕を翼みたいに大きく広げてブーーンと飛行機ラン！
      a.t += dt;
      const stride = Math.sin(a.t * 11.5);
      const hop = Math.abs(stride) * 0.24;
      const bank = Math.sin(a.t * 3.8) * 0.36;
      ch.bodyRoot.position.set(0, hop, 0);
      ch.bodyRoot.rotation.set(0.26, 0, bank);
      ch.headGroup.rotation.set(-0.18, 0, -bank * 0.4);
      ch.leftArm.rotation.set(0, 0, -1.56);
      ch.rightArm.rotation.set(0, 0, 1.56);
      ch.leftLeg.pivot.rotation.set(stride * 0.82, 0, 0);
      ch.rightLeg.pivot.rotation.set(-stride * 0.82, 0, 0);
      Soccer3D.updateCharacterShadow(ch);
      return;
    }

    if (type === 'goalBackflip') {
      // ゴールパフォーマンス4：タメ → 空中360度くるりんバク宙 → ヒーロー着地ポーズ！
      a.t += dt;
      const cyc = (a.t % 1.85) / 1.85;
      if (cyc < 0.16) {
        const p = cyc / 0.16;
        ch.bodyRoot.position.set(0, -0.18 * p, 0);
        ch.bodyRoot.rotation.set(0.34 * p, 0, 0);
        ch.headGroup.rotation.set(-0.12 * p, 0, 0);
        ch.leftArm.rotation.set(0.65 * p, 0, -0.45);
        ch.rightArm.rotation.set(0.65 * p, 0, 0.45);
        ch.leftLeg.pivot.rotation.set(-0.35 * p, 0, 0);
        ch.rightLeg.pivot.rotation.set(-0.35 * p, 0, 0);
      } else if (cyc < 0.64) {
        const p = (cyc - 0.16) / 0.48;
        const arc = Math.sin(p * Math.PI);
        ch.bodyRoot.position.set(0, arc * 2.15, 0);
        ch.bodyRoot.rotation.set(-Math.PI * 2 * p, 0, 0);
        ch.headGroup.rotation.set(0.18 * arc, 0, 0);
        ch.leftArm.rotation.set(-0.85 * arc, 0, -0.65);
        ch.rightArm.rotation.set(-0.85 * arc, 0, 0.65);
        ch.leftLeg.pivot.rotation.set(-0.98 * arc, 0, 0);
        ch.rightLeg.pivot.rotation.set(-0.98 * arc, 0, 0);
      } else {
        const p = (cyc - 0.64) / 0.36;
        const landDip = p < 0.22 ? -Math.sin((p / 0.22) * Math.PI) * 0.16 : Math.abs(Math.sin((p - 0.22) * Math.PI * 2)) * 0.32;
        ch.bodyRoot.position.set(0, landDip, 0);
        ch.bodyRoot.rotation.set(p < 0.22 ? 0.18 : -0.06, 0, 0);
        ch.headGroup.rotation.set(0, 0, 0);
        ch.leftArm.rotation.set(-0.25, 0, -2.65);
        ch.rightArm.rotation.set(-0.25, 0, 2.65);
        ch.leftLeg.pivot.rotation.set(0, 0, -0.14);
        ch.rightLeg.pivot.rotation.set(0, 0, 0.14);
      }
      Soccer3D.updateCharacterShadow(ch);
      return;
    }

    if (type === 'goalRobot') {
      // ゴールパフォーマンス5：コマ送り風のカクカク・コミカルロボットダンス！
      a.t += dt;
      const step = Math.floor((a.t + (a.wavePhase || 0)) * 4.8);
      const beat = ((step % 4) + 4) % 4;
      if (beat === 0) {
        ch.bodyRoot.position.set(0.08, 0.04, 0);
        ch.bodyRoot.rotation.set(0, 0.14, 0.14);
        ch.headGroup.rotation.set(0, 0.44, 0.14);
        ch.leftArm.rotation.set(-1.55, 0, -1.55);
        ch.rightArm.rotation.set(0.45, 0, 0.35);
        ch.leftLeg.pivot.rotation.set(-0.36, 0, 0);
        ch.rightLeg.pivot.rotation.set(0.18, 0, 0);
      } else if (beat === 1) {
        ch.bodyRoot.position.set(0, 0.20, 0);
        ch.bodyRoot.rotation.set(0.08, 0, 0);
        ch.headGroup.rotation.set(0.16, 0, 0);
        ch.leftArm.rotation.set(-1.45, 0.4, -0.25);
        ch.rightArm.rotation.set(-1.45, -0.4, 0.25);
        ch.leftLeg.pivot.rotation.set(0, 0, -0.12);
        ch.rightLeg.pivot.rotation.set(0, 0, 0.12);
      } else if (beat === 2) {
        ch.bodyRoot.position.set(-0.08, 0.04, 0);
        ch.bodyRoot.rotation.set(0, -0.14, -0.14);
        ch.headGroup.rotation.set(0, -0.44, -0.14);
        ch.leftArm.rotation.set(0.45, 0, -0.35);
        ch.rightArm.rotation.set(-1.55, 0, 1.55);
        ch.leftLeg.pivot.rotation.set(0.18, 0, 0);
        ch.rightLeg.pivot.rotation.set(-0.36, 0, 0);
      } else {
        ch.bodyRoot.position.set(0, 0.34, 0);
        ch.bodyRoot.rotation.set(-0.12, 0, 0);
        ch.headGroup.rotation.set(-0.18, 0, 0);
        ch.leftArm.rotation.set(-0.2, 0, -2.45);
        ch.rightArm.rotation.set(-0.2, 0, 2.45);
        ch.leftLeg.pivot.rotation.set(-0.22, 0, -0.16);
        ch.rightLeg.pivot.rotation.set(-0.22, 0, 0.16);
      }
      Soccer3D.updateCharacterShadow(ch);
      return;
    }

    if (type === 'goalSpinHero') {
      // ゴールパフォーマンス6：仲間円陣の真ん中でクルクル回るスター大ジャンプ！
      a.t += dt;
      const hop = Math.abs(Math.sin(a.t * 6.2)) * 0.78;
      ch.bodyRoot.position.set(0, hop, 0);
      ch.bodyRoot.rotation.set(0, a.t * 7.6, 0);
      ch.headGroup.rotation.set(-0.10, 0, 0);
      ch.leftArm.rotation.set(-0.2, 0, -2.42);
      ch.rightArm.rotation.set(-0.2, 0, 2.42);
      ch.leftLeg.pivot.rotation.set(0.22 * hop, 0, -0.18);
      ch.rightLeg.pivot.rotation.set(-0.22 * hop, 0, 0.18);
      Soccer3D.updateCharacterShadow(ch);
      return;
    }

    // 走る速度半減に合わせ、run モーションの足振りテンポを自然な歩調に調整
    if (type === 'run') {
      Soccer3D.updateCharacterPose(ch, dt, clockTime * 0.62);
      return;
    }

    // それ以外は soccer3d-kit 標準モーションに委譲
    Soccer3D.updateCharacterPose(ch, dt, clockTime);
  }

  /** 選手リング・頭上マーカー・ダッシュゲージ・カードバッジ用の共有ジオメトリ＆マテリアルキャッシュ */
  let sharedPlayerRingGeo = null;
  let sharedOverheadMarkerGeo = null;
  let sharedDashFrameGeo = null;
  let sharedDashBgGeo = null;
  let sharedDashFillGeo = null;
  let sharedDashFrameMat = null;
  let sharedDashBgMat = null;
  let sharedYellowCardGeo = null;
  let sharedYellowCardFaceMat = null;
  let sharedYellowCardEdgeMat = null;

  /**
   * 22選手（ホーム11＋アウェイ11）の重複ジオメトリ＆静的マテリアルを共有化し、
   * Fire HD 8 の GPU メモリ・シェーダーコンパイル負荷を大幅に削減する
   * （表情切替用の顔マテリアル・背番号入り胴体・リング・マーカー・ダッシュゲージ等の動的要素は個別維持）
   */
  function optimizeTeamCharacters(players) {
    if (!Array.isArray(players) || !players.length) {
      return { geomBefore: 0, geomAfter: 0, matBefore: 0, matAfter: 0 };
    }

    const geomCache = new Map();
    const matCache = new Map();
    const dynamicMats = new Set();
    const seenGeomBefore = new Set();
    const seenMatBefore = new Set();
    const toDisposeGeom = new Set();
    const toDisposeMat = new Set();
    let sharedShadowMat = null;

    // チーム別フィールド選手ユニフォーム（袖・ソックス・パンツ）を各チーム1セットに共有しつつ動的保護
    // これにより Fire HD 8 の低ドローコールを維持したまま、ユニフォーム着せ替えを即座に適用できる
    const teamFieldMats = {
      home: { sleeve: null, sock: null, shorts: null },
      away: { sleeve: null, sock: null, shorts: null }
    };
    for (let i = 0; i < players.length; i++) {
      const p = players[i];
      const ch = p && p.char;
      if (!ch) continue;
      if (ch.torsoMat) dynamicMats.add(ch.torsoMat);
      if (!p.isGK && (p.team === 'home' || p.team === 'away')) {
        const tm = teamFieldMats[p.team];
        const origSleeve = ch.sleeveMat;
        const origSock = ch.sockMat;
        const origShorts = ch.shortsMat;
        if (origSleeve) {
          if (!tm.sleeve) { tm.sleeve = origSleeve; dynamicMats.add(tm.sleeve); }
        }
        if (origSock) {
          if (!tm.sock) { tm.sock = origSock; dynamicMats.add(tm.sock); }
        }
        if (origShorts) {
          if (!tm.shorts) { tm.shorts = origShorts; dynamicMats.add(tm.shorts); }
        }
        if (ch.root) {
          ch.root.traverse(node => {
            if (!node.isMesh || !node.material || Array.isArray(node.material)) return;
            if (origSleeve && node.material === origSleeve && tm.sleeve && origSleeve !== tm.sleeve) {
              toDisposeMat.add(origSleeve);
              node.material = tm.sleeve;
            } else if (origSock && node.material === origSock && tm.sock && origSock !== tm.sock) {
              toDisposeMat.add(origSock);
              node.material = tm.sock;
            } else if (origShorts && node.material === origShorts && tm.shorts && origShorts !== tm.shorts) {
              toDisposeMat.add(origShorts);
              node.material = tm.shorts;
            }
          });
        }
        if (tm.sleeve) ch.sleeveMat = tm.sleeve;
        if (tm.sock) ch.sockMat = tm.sock;
        if (tm.shorts) ch.shortsMat = tm.shorts;
      }
      if (ch.headGroup) {
        const headMesh = ch.headGroup.children.find(obj => obj.isMesh && obj.material && obj.material.map);
        if (headMesh && headMesh.material) dynamicMats.add(headMesh.material);
      }
      if (p.ring && p.ring.material) dynamicMats.add(p.ring.material);
      if (p.marker && p.marker.material) dynamicMats.add(p.marker.material);
      if (p.dashGauge && p.dashGauge.group) {
        p.dashGauge.group.traverse(n => {
          if (n.isMesh && n.material && n.material !== sharedDashFrameMat && n.material !== sharedDashBgMat) {
            dynamicMats.add(n.material);
          }
        });
      }
    }

    const makeGeomKey = (g) => {
      if (!g || !g.type || !g.parameters) return null;
      return `${g.type}:${JSON.stringify(g.parameters)}`;
    };

    const makeStaticMatKey = (m) => {
      if (!m || dynamicMats.has(m)) return null;
      if (m.type === 'MeshToonMaterial' && !m.map && m.color) {
        return `toon:${m.color.getHexString()}:${m.opacity}:${m.transparent ? 1 : 0}:${m.side}`;
      }
      if (m.type === 'MeshBasicMaterial' && !m.map && m.color) {
        return `basic:${m.color.getHexString()}:${m.opacity}:${m.transparent ? 1 : 0}:${m.side}:${m.depthWrite ? 1 : 0}`;
      }
      return null;
    };

    for (let i = 0; i < players.length; i++) {
      const p = players[i];
      const ch = p && p.char;
      if (!ch || !ch.root) continue;

      // 地面丸影マテリアルを22人で1つに共有
      if (ch.shadow && ch.shadow.isMesh && ch.shadow.material) {
        seenMatBefore.add(ch.shadow.material);
        if (!sharedShadowMat) {
          sharedShadowMat = ch.shadow.material;
        } else if (ch.shadow.material !== sharedShadowMat) {
          toDisposeMat.add(ch.shadow.material);
          ch.shadow.material = sharedShadowMat;
        }
      }

      ch.root.traverse(node => {
        if (!node.isMesh) return;

        // 1. 同一パラメータの BufferGeometry を共有化（fillGeo のように translate 済みの独自メッシュはそのまま維持）
        const g = node.geometry;
        if (g) {
          seenGeomBefore.add(g);
          if (g !== sharedDashFillGeo) {
            const gKey = makeGeomKey(g);
            if (gKey) {
              const cached = geomCache.get(gKey);
              if (cached) {
                if (cached !== g) {
                  toDisposeGeom.add(g);
                  node.geometry = cached;
                }
              } else {
                geomCache.set(gKey, g);
              }
            }
          }
        }

        // 2. 同一色・無テクスチャの静的マテリアルを共有化
        const m = node.material;
        if (m && !Array.isArray(m)) {
          seenMatBefore.add(m);
          const mKey = makeStaticMatKey(m);
          if (mKey) {
            const cachedM = matCache.get(mKey);
            if (cachedM) {
              if (cachedM !== m) {
                toDisposeMat.add(m);
                node.material = cachedM;
              }
            } else {
              matCache.set(mKey, m);
            }
          }
        } else if (Array.isArray(m)) {
          for (let k = 0; k < m.length; k++) {
            if (m[k]) seenMatBefore.add(m[k]);
          }
        }
      });
    }

    // 差し替え後の重複リソースを即座に GPU 解放
    toDisposeGeom.forEach(g => { if (typeof g.dispose === 'function') g.dispose(); });
    toDisposeMat.forEach(m => { if (typeof m.dispose === 'function') m.dispose(); });

    const seenGeomAfter = new Set();
    const seenMatAfter = new Set();
    for (let i = 0; i < players.length; i++) {
      const ch = players[i] && players[i].char;
      if (!ch || !ch.root) continue;
      ch.root.traverse(node => {
        if (!node.isMesh) return;
        if (node.geometry) seenGeomAfter.add(node.geometry);
        if (Array.isArray(node.material)) {
          node.material.forEach(mm => { if (mm) seenMatAfter.add(mm); });
        } else if (node.material) {
          seenMatAfter.add(node.material);
        }
      });
    }

    return {
      geomBefore: seenGeomBefore.size,
      geomAfter: seenGeomAfter.size,
      matBefore: seenMatBefore.size,
      matAfter: seenMatAfter.size
    };
  }

  /**
   * 選手足元の3D選択＆状態リング（ボール保持者・タップ可能味方など）
   */
  function createPlayerRing(color, innerR = 0.85, outerR = 1.15) {
    let geo;
    if (innerR === 0.85 && outerR === 1.15) {
      if (!sharedPlayerRingGeo) sharedPlayerRingGeo = new THREE.RingGeometry(0.85, 1.15, 24);
      geo = sharedPlayerRingGeo;
    } else {
      geo = new THREE.RingGeometry(innerR, outerR, 24);
    }
    const mesh = new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false
      })
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = 0.05;
    return mesh;
  }

  /** 頭上の矢印マーカー（ボール保持者／スライディング指令選手に付く） */
  function createOverheadMarker(color) {
    if (!sharedOverheadMarkerGeo) sharedOverheadMarkerGeo = new THREE.ConeGeometry(0.36, 0.62, 6);
    const cone = new THREE.Mesh(
      sharedOverheadMarkerGeo,
      new THREE.MeshBasicMaterial({ color })
    );
    cone.rotation.x = Math.PI;
    cone.position.y = 2.85;
    return cone;
  }

  /** 各選手の3Dダッシュゲージ（ダッシュ時だけ頭上に表示・ビルボード回転） */
  function createDashGauge() {
    const group = new THREE.Group();
    group.position.set(0, 3.35, 0);
    group.visible = false;

    const fullW = 1.65;
    const h = 0.24;

    if (!sharedDashFrameGeo) sharedDashFrameGeo = new THREE.PlaneGeometry(fullW + 0.14, h + 0.12);
    if (!sharedDashBgGeo) sharedDashBgGeo = new THREE.PlaneGeometry(fullW, h);
    if (!sharedDashFillGeo) {
      sharedDashFillGeo = new THREE.PlaneGeometry(fullW, h);
      sharedDashFillGeo.translate(fullW / 2, 0, 0);
    }
    if (!sharedDashFrameMat) sharedDashFrameMat = new THREE.MeshBasicMaterial({ color: '#0f172a', side: THREE.DoubleSide });
    if (!sharedDashBgMat) sharedDashBgMat = new THREE.MeshBasicMaterial({ color: '#334155', side: THREE.DoubleSide });

    const frame = new THREE.Mesh(sharedDashFrameGeo, sharedDashFrameMat);
    const bg = new THREE.Mesh(sharedDashBgGeo, sharedDashBgMat);
    bg.position.z = 0.01;

    // 左端基準で伸縮する塗りつぶしバー（色のみ各選手ごとに個別変化）
    const fillMat = new THREE.MeshBasicMaterial({ color: '#4ade80', side: THREE.DoubleSide });
    const fill = new THREE.Mesh(sharedDashFillGeo, fillMat);
    fill.position.set(-fullW / 2, 0, 0.02);

    group.add(frame, bg, fill);

    return {
      group,
      setRatio(ratio) {
        const r = Math.max(0.001, Math.min(1, ratio));
        fill.scale.x = r;
        if (r > 0.5) fillMat.color.set('#4ade80');
        else if (r > 0.22) fillMat.color.set('#facc15');
        else fillMat.color.set('#f97316');
      },
      faceCamera(camera) {
        if (group.visible && camera) {
          group.lookAt(camera.position);
        }
      }
    };
  }

  /** イエローカード用テクスチャキャッシュ（表裏どちらから見ても鮮やかな黒フチ付き黄色） */
  let sharedYellowCardFaceTex = null;
  function getYellowCardFaceTexture() {
    if (sharedYellowCardFaceTex) return sharedYellowCardFaceTex;
    const c = document.createElement('canvas');
    c.width = 96;
    c.height = 128;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, 96, 128);
    const g = ctx.createLinearGradient(0, 0, 96, 128);
    g.addColorStop(0, '#fef08a');
    g.addColorStop(0.5, '#fde047');
    g.addColorStop(1, '#facc15');
    ctx.fillStyle = g;
    ctx.fillRect(9, 9, 78, 110);
    // 左上にさりげないツヤ
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.fillRect(14, 14, 14, 46);
    sharedYellowCardFaceTex = applySRGB(new THREE.CanvasTexture(c));
    return sharedYellowCardFaceTex;
  }

  /** レッドカード用テクスチャキャッシュ（表裏どちらから見ても鮮やかな黒フチ付き赤色） */
  let sharedRedCardFaceTex = null;
  function getRedCardFaceTexture() {
    if (sharedRedCardFaceTex) return sharedRedCardFaceTex;
    const c = document.createElement('canvas');
    c.width = 96;
    c.height = 128;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, 96, 128);
    const g = ctx.createLinearGradient(0, 0, 96, 128);
    g.addColorStop(0, '#fca5a5');
    g.addColorStop(0.45, '#ef4444');
    g.addColorStop(1, '#b91c1c');
    ctx.fillStyle = g;
    ctx.fillRect(9, 9, 78, 110);
    ctx.fillStyle = 'rgba(255,255,255,0.40)';
    ctx.fillRect(14, 14, 14, 46);
    sharedRedCardFaceTex = applySRGB(new THREE.CanvasTexture(c));
    return sharedRedCardFaceTex;
  }

  /** 審判用ストライプシャツテクスチャを生成 */
  let sharedRefUniformTex = null;
  function getRefereeUniformTexture() {
    if (sharedRefUniformTex) return sharedRefUniformTex;
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 128;
    const ctx = c.getContext('2d');
    // 黒×明るい黄色の定番レフェリーストライプ
    const stripeW = 16;
    for (let x = 0; x < 256; x += stripeW) {
      ctx.fillStyle = ((x / stripeW) % 2 === 0) ? '#111827' : '#facc15';
      ctx.fillRect(x, 0, stripeW, 128);
    }
    // 黒えりライン＆胸ポケット・審判ワッペン
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, 256, 16);
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.fillRect(92, 34, 28, 32);
    ctx.strokeRect(92, 34, 28, 32);
    // 左胸の丸いレフェリーバッジ
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(154, 48, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 3;
    ctx.stroke();
    sharedRefUniformTex = applySRGB(new THREE.CanvasTexture(c));
    return sharedRefUniformTex;
  }

  /** 審判用アニメ顔テクスチャを生成（キリッと厳格な眉と目＋凛々しい表情） */
  let sharedRefFaceTex = null;
  function getRefereeFaceTexture() {
    if (sharedRefFaceTex) return sharedRefFaceTex;
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 256;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#ffe0bd';
    ctx.fillRect(0, 0, 512, 256);

    const cx = 256;
    const outline = '#1e293b';
    // キリッとした太眉
    ctx.strokeStyle = outline;
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(cx - 58, 96); ctx.lineTo(cx - 18, 110); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx + 58, 96); ctx.lineTo(cx + 18, 110); ctx.stroke();

    // 真剣な瞳（左右）
    [-38, 38].forEach(dx => {
      const ex = cx + dx;
      const ey = 136;
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.ellipse(ex, ey, 14, 15, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(ex - 4, ey - 5, 4.5, 0, Math.PI * 2);
      ctx.fill();
    });

    // ほんのり頬チーク
    ctx.fillStyle = 'rgba(244, 114, 182, 0.35)';
    ctx.beginPath(); ctx.ellipse(cx - 66, 158, 13, 8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(cx + 66, 158, 13, 8, 0, 0, Math.PI * 2); ctx.fill();

    // 笛を吹くときのキリッとした口
    ctx.fillStyle = '#9f1239';
    ctx.strokeStyle = outline;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.ellipse(cx, 178, 14, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    sharedRefFaceTex = applySRGB(new THREE.CanvasTexture(c));
    return sharedRefFaceTex;
  }

  /**
   * イエロー／レッドカード提示時に登場する 2.2頭身アニメ調 3D 審判キャラクターを生成
   * 駆け寄り → ホイッスル吹鳴 → 右手でカードを高々と掲げる（2枚目退場時は黄→赤の2段階切替）
   */
  function createRefereeCharacter() {
    const root = new THREE.Group();
    root.name = 'MatchReferee';
    root.visible = false;

    const shadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.65, 16),
      new THREE.MeshBasicMaterial({ color: '#0f172a', transparent: true, opacity: 0.28, depthWrite: false })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.03;
    root.add(shadow);

    const bodyRoot = new THREE.Group();
    root.add(bodyRoot);

    const skinMat = Soccer3D.makeToonMaterial('#ffe0bd');
    const blackMat = Soccer3D.makeToonMaterial('#111827');
    const darkHairMat = Soccer3D.makeToonMaterial('#1e293b');
    const whistleMat = Soccer3D.makeToonMaterial('#e2e8f0');
    const whiteMat = Soccer3D.makeToonMaterial('#f8fafc');

    // 胴体（黒×黄ストライプ審判シャツ）
    const torsoMat = new THREE.MeshToonMaterial({ map: getRefereeUniformTexture() });
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.44, 0.64, 16, 1, false, Math.PI, Math.PI * 2), torsoMat);
    torso.position.y = 0.98;
    bodyRoot.add(torso);

    // 黒パンツ
    const shorts = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.41, 0.28, 14), blackMat);
    shorts.position.y = 0.56;
    bodyRoot.add(shorts);

    // 頭部（真剣顔＋黒髪＋口元ホイッスル）
    const headGroup = new THREE.Group();
    headGroup.position.y = 1.66;
    bodyRoot.add(headGroup);

    const headMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.56, 18, 14, -Math.PI / 2, Math.PI * 2),
      new THREE.MeshToonMaterial({ map: getRefereeFaceTexture() })
    );
    headGroup.add(headMesh);

    const earGeo = new THREE.SphereGeometry(0.12, 8, 6);
    [-0.53, 0.53].forEach(ex => {
      const ear = new THREE.Mesh(earGeo, skinMat);
      ear.position.set(ex, -0.02, -0.02);
      headGroup.add(ear);
    });

    const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.60, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.54), darkHairMat);
    hairCap.position.set(0, 0.06, -0.04);
    hairCap.rotation.x = -0.22;
    headGroup.add(hairCap);
    const hairBack = new THREE.Mesh(new THREE.SphereGeometry(0.56, 14, 10), darkHairMat);
    hairBack.position.set(0, -0.02, -0.15);
    headGroup.add(hairBack);
    const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.24, 6), darkHairMat);
    tuft.position.set(0.05, 0.64, 0.08);
    tuft.rotation.z = -0.22;
    headGroup.add(tuft);

    // 銀色の3Dホイッスル（口元）
    const whistleGroup = new THREE.Group();
    whistleGroup.position.set(0, -0.13, 0.56);
    const whistleBody = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 6), whistleMat);
    const whistleTip = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.06, 0.16), whistleMat);
    whistleTip.position.set(0, 0.01, -0.06);
    whistleGroup.add(whistleBody, whistleTip);
    headGroup.add(whistleGroup);

    // 両腕（右手に大きく見やすいイエロー／レッドカード付き）
    const sleeveGeo = new THREE.CylinderGeometry(0.12, 0.13, 0.24, 8);
    const lowerArmGeo = new THREE.CylinderGeometry(0.095, 0.095, 0.30, 8);
    const handGeo = new THREE.SphereGeometry(0.115, 8, 6);

    const buildRefArm = (side) => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.42, 1.18, 0);
      const sl = new THREE.Mesh(sleeveGeo, blackMat);
      sl.position.y = -0.10;
      const lo = new THREE.Mesh(lowerArmGeo, skinMat);
      lo.position.y = -0.32;
      const hd = new THREE.Mesh(handGeo, skinMat);
      hd.position.y = -0.50;
      pivot.add(sl, lo, hd);
      bodyRoot.add(pivot);
      return pivot;
    };
    const leftArm = buildRefArm(-1);
    const rightArm = buildRefArm(1);

    // 右手の先端に掲げる 3D カード（表裏どちらから見てもクッキリ発色！）
    const yellowEdge = new THREE.MeshBasicMaterial({ color: '#facc15' });
    const yellowFace = new THREE.MeshBasicMaterial({ map: getYellowCardFaceTexture() });
    const yellowMats = [yellowEdge, yellowEdge, yellowEdge, yellowEdge, yellowFace, yellowFace];

    const redEdge = new THREE.MeshBasicMaterial({ color: '#ef4444' });
    const redFace = new THREE.MeshBasicMaterial({ map: getRedCardFaceTexture() });
    const redMats = [redEdge, redEdge, redEdge, redEdge, redFace, redFace];

    const cardMesh = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.72, 0.06), yellowMats);
    cardMesh.position.set(0, -0.88, 0.06);
    cardMesh.visible = false;
    rightArm.add(cardMesh);

    // 両脚（黒ソックス＋白ライン＋黒シューズ）
    const legGeo = new THREE.CylinderGeometry(0.11, 0.10, 0.36, 8);
    const bandGeo = new THREE.CylinderGeometry(0.116, 0.116, 0.06, 8);
    const shoeGeo = new THREE.BoxGeometry(0.22, 0.14, 0.36);

    const buildRefLeg = (side) => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.18, 0.44, 0);
      const leg = new THREE.Mesh(legGeo, blackMat);
      leg.position.y = -0.18;
      const band = new THREE.Mesh(bandGeo, whiteMat);
      band.position.y = -0.06;
      const shoe = new THREE.Mesh(shoeGeo, blackMat);
      shoe.position.set(0, -0.38, 0.06);
      pivot.add(leg, band, shoe);
      bodyRoot.add(pivot);
      return pivot;
    };
    const leftLeg = buildRefLeg(-1);
    const rightLeg = buildRefLeg(1);

    let currentCard = null;

    return {
      root,
      bodyRoot,
      headGroup,
      leftArm,
      rightArm,
      leftLeg,
      rightLeg,
      cardMesh,
      setCardColor(color) {
        currentCard = color || null;
        if (color === 'yellow') {
          cardMesh.material = yellowMats;
          cardMesh.visible = true;
        } else if (color === 'red') {
          cardMesh.material = redMats;
          cardMesh.visible = true;
        } else {
          cardMesh.visible = false;
        }
      },
      getCardWorldPos(outVec) {
        cardMesh.updateWorldMatrix(true, false);
        return outVec.setFromMatrixPosition(cardMesh.matrixWorld);
      },
      /** 駆け寄り(run) → ホイッスル(whistle) → カード高々提示(raise) のモーションを更新 */
      updatePose(stage, t, isRedOut = false) {
        if (stage === 'run') {
          const stride = Math.sin(t * 14);
          const hop = Math.abs(stride) * 0.22;
          bodyRoot.position.set(0, hop, 0);
          bodyRoot.rotation.set(0.18, 0, stride * 0.08);
          headGroup.rotation.set(-0.08, 0, 0);
          leftArm.rotation.set(-stride * 0.85, 0, -0.32);
          rightArm.rotation.set(stride * 0.85, 0, 0.32);
          leftLeg.rotation.set(stride * 0.82, 0, 0);
          rightLeg.rotation.set(-stride * 0.82, 0, 0);
          cardMesh.visible = false;
        } else if (stage === 'whistle') {
          // 急停止してホイッスルを「ピーッ!!」と吹く
          const nod = Math.sin(t * 22) * 0.08;
          bodyRoot.position.set(0, 0.04, 0);
          bodyRoot.rotation.set(0.14, 0, 0);
          headGroup.rotation.set(0.12 + nod, 0, 0);
          leftArm.rotation.set(-1.85, 0, 0.36);
          rightArm.rotation.set(0.35, 0, 0.25);
          leftLeg.rotation.set(-0.18, 0, 0);
          rightLeg.rotation.set(0.18, 0, 0);
          cardMesh.visible = false;
        } else {
          // 右手を天高くビシッと突き上げてイエロー／レッドカードを提示！
          const p = Math.min(1, t / 0.24);
          const ease = 1 - Math.pow(1 - p, 3);
          const bounce = p < 0.8 ? Math.sin(p * Math.PI) * 0.28 : Math.abs(Math.sin((t - 0.24) * 5.0)) * 0.06;
          bodyRoot.position.set(0, bounce, 0);
          bodyRoot.rotation.set(-0.14 * ease, -0.18 * ease, 0.06 * ease);
          headGroup.rotation.set(-0.10 * ease, 0.14 * ease, 0);
          // 右腕を真上やや外へ突き上げる（頭と重ならず cardMesh が頭上高く輝く！）
          rightArm.rotation.set(-0.12 * ease, 0, 0.35 + ease * 2.57);
          // レッド退場時は左手でピッチ外方向をビシッと指差し、イエロー時は腰に当てて威厳ポーズ
          if (isRedOut) {
            leftArm.rotation.set(-0.22 * ease, 0, -0.35 - ease * 1.38);
          } else {
            leftArm.rotation.set(-0.15, 0, -0.55 - ease * 0.25);
          }
          leftLeg.rotation.set(-0.14, 0, -0.08);
          rightLeg.rotation.set(0.16, 0, 0.08);

          if (currentCard) {
            cardMesh.visible = true;
            // 突き上げ瞬間にビヨンと弾むアニメポップスケール
            const popS = p < 0.7 ? (0.35 + (p / 0.7) * 0.92) : (1.27 - ((p - 0.7) / 0.3) * 0.27);
            cardMesh.scale.setScalar(popS);
          }
        }
        const sScale = Math.max(0.65, 1 - bodyRoot.position.y * 0.25);
        shadow.scale.setScalar(sScale);
      }
    };
  }

  /** イエローカード1枚所持の選手へ表示する3Dカードバッジ（表裏・側面すべて黄色・ジオメトリ＆マテリアル共有） */
  function createYellowCardBadge() {
    const group = new THREE.Group();
    group.position.set(0.75, 2.55, 0);
    group.visible = false;

    if (!sharedYellowCardFaceMat) sharedYellowCardFaceMat = new THREE.MeshBasicMaterial({ map: getYellowCardFaceTexture() });
    if (!sharedYellowCardEdgeMat) sharedYellowCardEdgeMat = new THREE.MeshBasicMaterial({ color: '#facc15' });
    if (!sharedYellowCardGeo) sharedYellowCardGeo = new THREE.BoxGeometry(0.42, 0.56, 0.05);
    // BoxGeometry の6面マテリアル：[+X, -X, +Y, -Y, +Z(表), -Z(裏)] → 表裏どちらも黄色カード面！
    const cardMesh = new THREE.Mesh(
      sharedYellowCardGeo,
      [sharedYellowCardEdgeMat, sharedYellowCardEdgeMat, sharedYellowCardEdgeMat, sharedYellowCardEdgeMat, sharedYellowCardFaceMat, sharedYellowCardFaceMat]
    );
    group.add(cardMesh);

    return {
      group,
      faceCamera(camera) {
        if (group.visible && camera) {
          group.lookAt(camera.position);
        }
      }
    };
  }

  /** 攻撃時に相手ゴール枠を光らせる3Dタップガイド */
  function createGoalTapGuide(width, height) {
    const group = new THREE.Group();
    const barMat = new THREE.MeshBasicMaterial({ color: '#fde047', transparent: true, opacity: 0.65 });
    const t = 0.22;
    const top = new THREE.Mesh(new THREE.BoxGeometry(width + 0.6, t, t), barMat);
    top.position.set(0, height + 0.2, 0.25);
    const left = new THREE.Mesh(new THREE.BoxGeometry(t, height + 0.4, t), barMat);
    left.position.set(-width / 2 - 0.2, height / 2, 0.25);
    const right = new THREE.Mesh(new THREE.BoxGeometry(t, height + 0.4, t), barMat);
    right.position.set(width / 2 + 0.2, height / 2, 0.25);

    // ゴール上に浮かぶターゲット矢印
    const arrow = new THREE.Mesh(
      new THREE.ConeGeometry(0.75, 1.35, 6),
      new THREE.MeshBasicMaterial({ color: '#fde047', transparent: true, opacity: 0.9 })
    );
    arrow.rotation.x = Math.PI;
    arrow.position.set(0, height + 1.45, 0.25);

    group.add(top, left, right, arrow);
    group.visible = false;
    return { group, barMat, arrow };
  }

  /** 敵シュート飛来時にボール周囲に表示するキャッチ用3Dターゲットリング */
  function createCatchTargetRing() {
    const group = new THREE.Group();
    const ring1 = new THREE.Mesh(
      new THREE.TorusGeometry(1.15, 0.11, 8, 28),
      new THREE.MeshBasicMaterial({ color: '#4ade80', transparent: true, opacity: 0.92 })
    );
    const ring2 = new THREE.Mesh(
      new THREE.TorusGeometry(1.55, 0.08, 6, 28),
      new THREE.MeshBasicMaterial({ color: '#fde047', transparent: true, opacity: 0.8 })
    );
    group.add(ring1, ring2);
    group.visible = false;
    return { group, ring1, ring2 };
  }

  /** 地面タップ波紋リング（パス先・スライディング指令・タップ反応） */
  function createTapPulseRing() {
    const mesh = new THREE.Mesh(
      new THREE.RingGeometry(0.6, 1.05, 24),
      new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false })
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = 0.08;
    mesh.visible = false;
    let timer = 0;
    const dur = 0.55;
    return {
      mesh,
      trigger(x, z, color = '#38bdf8') {
        mesh.position.set(x, 0.08, z);
        mesh.material.color.set(color);
        mesh.scale.setScalar(0.7);
        mesh.material.opacity = 0.95;
        mesh.visible = true;
        timer = dur;
      },
      update(dt) {
        if (timer > 0) {
          timer = Math.max(0, timer - dt);
          const p = 1 - timer / dur;
          mesh.scale.setScalar(0.7 + p * 2.2);
          mesh.material.opacity = (1 - p) * 0.95;
          if (timer <= 0) mesh.visible = false;
        }
      }
    };
  }

  // InstancedMesh 共通ダミー（毎フレームの GC ゼロで全パーティクル行列を更新）
  const _instDummy = new THREE.Object3D();
  const _instColor = new THREE.Color();

  /** キラキラ星3Dパーティクルプール（InstancedMesh 1ドローコール・待機時0ドローコール） */
  function createStarParticlePool(count = 72) {
    const geo = new THREE.OctahedronGeometry(0.14, 0);
    const mat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    const inst = new THREE.InstancedMesh(geo, mat, count);
    inst.name = 'StarParticleInstancedPool';
    inst.frustumCulled = false;
    inst.visible = false;

    const colors = ['#fde047', '#fb923c', '#38bdf8', '#f472b6', '#4ade80', '#ffffff'];
    const items = [];
    _instDummy.position.set(0, -999, 0);
    _instDummy.rotation.set(0, 0, 0);
    _instDummy.scale.set(0, 0, 0);
    _instDummy.updateMatrix();
    for (let i = 0; i < count; i++) {
      inst.setMatrixAt(i, _instDummy.matrix);
      inst.setColorAt(i, _instColor.set(colors[i % colors.length]));
      items.push({ x: 0, y: -999, z: 0, rx: 0, ry: 0, vx: 0, vy: 0, vz: 0, baseScale: 1, life: 0, maxLife: 1, spin: 6 });
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    let activeCount = 0;

    return {
      root: inst,
      spawnBurst(x, y, z, burstCount = 20) {
        let spawned = 0;
        for (let i = 0; i < items.length && spawned < burstCount; i++) {
          const p = items[i];
          if (p.life <= 0) {
            p.life = 0.75 + Math.random() * 0.45;
            p.maxLife = p.life;
            p.x = x; p.y = y; p.z = z;
            p.rx = Math.random() * Math.PI;
            p.ry = Math.random() * Math.PI;
            const angle = Math.random() * Math.PI * 2;
            const speed = 2.0 + Math.random() * 4.2;
            p.vx = Math.cos(angle) * speed;
            p.vy = 2.8 + Math.random() * 4.2;
            p.vz = Math.sin(angle) * speed;
            p.baseScale = 0.85 + Math.random() * 0.85;
            _instDummy.position.set(p.x, p.y, p.z);
            _instDummy.rotation.set(p.rx, p.ry, 0);
            _instDummy.scale.setScalar(p.baseScale);
            _instDummy.updateMatrix();
            inst.setMatrixAt(i, _instDummy.matrix);
            activeCount++;
            spawned++;
          }
        }
        if (spawned > 0) {
          inst.visible = true;
          inst.instanceMatrix.needsUpdate = true;
        }
      },
      spawnTrail(x, y, z, scale = 0.65) {
        for (let i = 0; i < items.length; i++) {
          const p = items[i];
          if (p.life <= 0) {
            p.life = scale > 0.9 ? 0.42 : 0.28;
            p.maxLife = p.life;
            p.x = x + (Math.random() - 0.5) * 0.28;
            p.y = y + (Math.random() - 0.5) * 0.28;
            p.z = z + (Math.random() - 0.5) * 0.18;
            p.rx = Math.random() * Math.PI;
            p.ry = Math.random() * Math.PI;
            p.vx = (Math.random() - 0.5) * 1.1;
            p.vy = 0.45 + Math.random() * 0.85;
            p.vz = (Math.random() - 0.5) * 1.1;
            p.baseScale = scale;
            _instDummy.position.set(p.x, p.y, p.z);
            _instDummy.rotation.set(p.rx, p.ry, 0);
            _instDummy.scale.setScalar(p.baseScale);
            _instDummy.updateMatrix();
            inst.setMatrixAt(i, _instDummy.matrix);
            activeCount++;
            inst.visible = true;
            inst.instanceMatrix.needsUpdate = true;
            break;
          }
        }
      },
      update(dt) {
        if (activeCount <= 0) return;
        let alive = 0;
        for (let i = 0; i < items.length; i++) {
          const p = items[i];
          if (p.life > 0) {
            p.life -= dt;
            if (p.life <= 0) {
              _instDummy.position.set(0, -999, 0);
              _instDummy.scale.set(0, 0, 0);
              _instDummy.updateMatrix();
              inst.setMatrixAt(i, _instDummy.matrix);
            } else {
              p.vy -= 9.5 * dt;
              p.x += p.vx * dt;
              p.y = Math.max(0.08, p.y + p.vy * dt);
              p.z += p.vz * dt;
              p.rx += dt * p.spin;
              p.ry += dt * p.spin;
              const s = p.baseScale * Math.min(1, (p.life / p.maxLife) * 1.5);
              _instDummy.position.set(p.x, p.y, p.z);
              _instDummy.rotation.set(p.rx, p.ry, 0);
              _instDummy.scale.setScalar(s);
              _instDummy.updateMatrix();
              inst.setMatrixAt(i, _instDummy.matrix);
              alive++;
            }
          }
        }
        activeCount = alive;
        inst.instanceMatrix.needsUpdate = true;
        if (alive === 0) inst.visible = false;
      }
    };
  }

  /** スライディング砂煙用 3Dパーティクルプール（InstancedMesh 1ドローコール・GCゼロ） */
  function createDustPool(count = 36) {
    const geo = new THREE.SphereGeometry(0.28, 7, 6);
    const mat = new THREE.MeshBasicMaterial({ color: '#f8fafc', transparent: true, opacity: 0.72, depthWrite: false });
    const inst = new THREE.InstancedMesh(geo, mat, count);
    inst.name = 'DustInstancedPool';
    inst.frustumCulled = false;
    inst.visible = false;

    const items = [];
    _instDummy.position.set(0, -999, 0);
    _instDummy.rotation.set(0, 0, 0);
    _instDummy.scale.set(0, 0, 0);
    _instDummy.updateMatrix();
    for (let i = 0; i < count; i++) {
      inst.setMatrixAt(i, _instDummy.matrix);
      items.push({ x: 0, y: -999, z: 0, vx: 0, vy: 0, vz: 0, scale: 0.8, life: 0, maxLife: 0.5 });
    }
    inst.instanceMatrix.needsUpdate = true;
    let activeCount = 0;

    return {
      root: inst,
      spawn(x, y, z, num = 4) {
        let c = 0;
        for (let i = 0; i < items.length && c < num; i++) {
          const it = items[i];
          if (it.life <= 0) {
            it.life = 0.35 + Math.random() * 0.25;
            it.maxLife = it.life;
            it.x = x + (Math.random() - 0.5) * 0.7;
            it.y = y + 0.18;
            it.z = z + (Math.random() - 0.5) * 0.7;
            it.vx = (Math.random() - 0.5) * 2.2;
            it.vy = 1.0 + Math.random() * 1.4;
            it.vz = (Math.random() - 0.5) * 2.2;
            it.scale = 0.6 + Math.random() * 0.6;
            _instDummy.position.set(it.x, it.y, it.z);
            _instDummy.rotation.set(0, 0, 0);
            _instDummy.scale.setScalar(it.scale);
            _instDummy.updateMatrix();
            inst.setMatrixAt(i, _instDummy.matrix);
            activeCount++;
            c++;
          }
        }
        if (c > 0) {
          inst.visible = true;
          inst.instanceMatrix.needsUpdate = true;
        }
      },
      update(dt) {
        if (activeCount <= 0) return;
        let alive = 0;
        for (let i = 0; i < items.length; i++) {
          const it = items[i];
          if (it.life > 0) {
            it.life -= dt;
            if (it.life <= 0) {
              _instDummy.position.set(0, -999, 0);
              _instDummy.scale.set(0, 0, 0);
              _instDummy.updateMatrix();
              inst.setMatrixAt(i, _instDummy.matrix);
            } else {
              it.x += it.vx * dt;
              it.y += it.vy * dt;
              it.z += it.vz * dt;
              const ratio = it.life / it.maxLife;
              const grow = it.scale + (1 - ratio) * 0.85;
              const fadeScale = grow * Math.min(1, ratio * 2.4);
              _instDummy.position.set(it.x, it.y, it.z);
              _instDummy.rotation.set(0, 0, 0);
              _instDummy.scale.setScalar(fadeScale);
              _instDummy.updateMatrix();
              inst.setMatrixAt(i, _instDummy.matrix);
              alive++;
            }
          }
        }
        activeCount = alive;
        inst.instanceMatrix.needsUpdate = true;
        if (alive === 0) inst.visible = false;
      }
    };
  }

  /** ゴールお祝い用 3Dカラフル紙吹雪プール（InstancedMesh 1ドローコール・GCゼロ） */
  function createConfettiPool(count = 72) {
    const geo = new THREE.PlaneGeometry(0.32, 0.18);
    const mat = new THREE.MeshBasicMaterial({ color: '#ffffff', side: THREE.DoubleSide });
    const inst = new THREE.InstancedMesh(geo, mat, count);
    inst.name = 'ConfettiInstancedPool';
    inst.frustumCulled = false;
    inst.visible = false;

    const cols = ['#fde047', '#fb7185', '#38bdf8', '#4ade80', '#f97316', '#c084fc', '#ffffff'];
    const items = [];
    _instDummy.position.set(0, -999, 0);
    _instDummy.rotation.set(0, 0, 0);
    _instDummy.scale.set(0, 0, 0);
    _instDummy.updateMatrix();
    for (let i = 0; i < count; i++) {
      inst.setMatrixAt(i, _instDummy.matrix);
      inst.setColorAt(i, _instColor.set(cols[i % cols.length]));
      items.push({ x: 0, y: -999, z: 0, rotX: 0, rotY: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, life: 0, maxLife: 2 });
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    let activeCount = 0;

    return {
      root: inst,
      burst(x, y, z, num = 48) {
        let c = 0;
        for (let i = 0; i < items.length && c < num; i++) {
          const it = items[i];
          if (it.life <= 0) {
            it.life = 1.6 + Math.random() * 1.4;
            it.maxLife = it.life;
            it.x = x + (Math.random() - 0.5) * 4;
            it.y = y + Math.random() * 2;
            it.z = z + (Math.random() - 0.5) * 4;
            it.rotX = Math.random() * Math.PI;
            it.rotY = Math.random() * Math.PI;
            const ang = Math.random() * Math.PI * 2;
            const spd = 2.5 + Math.random() * 5.5;
            it.vx = Math.cos(ang) * spd;
            it.vy = 5.5 + Math.random() * 5.0;
            it.vz = Math.sin(ang) * spd;
            it.rx = (Math.random() - 0.5) * 14;
            it.ry = (Math.random() - 0.5) * 14;
            _instDummy.position.set(it.x, it.y, it.z);
            _instDummy.rotation.set(it.rotX, it.rotY, 0);
            _instDummy.scale.set(1, 1, 1);
            _instDummy.updateMatrix();
            inst.setMatrixAt(i, _instDummy.matrix);
            activeCount++;
            c++;
          }
        }
        if (c > 0) {
          inst.visible = true;
          inst.instanceMatrix.needsUpdate = true;
        }
      },
      update(dt) {
        if (activeCount <= 0) return;
        let alive = 0;
        for (let i = 0; i < items.length; i++) {
          const it = items[i];
          if (it.life > 0) {
            it.life -= dt;
            if (it.life <= 0) {
              _instDummy.position.set(0, -999, 0);
              _instDummy.scale.set(0, 0, 0);
              _instDummy.updateMatrix();
              inst.setMatrixAt(i, _instDummy.matrix);
            } else {
              it.vy -= 5.5 * dt;
              it.x += it.vx * dt;
              it.y = Math.max(0.06, it.y + it.vy * dt);
              it.z += it.vz * dt;
              it.vx *= 0.985;
              it.vz *= 0.985;
              it.rotX += it.rx * dt;
              it.rotY += it.ry * dt;
              const s = Math.min(1, (it.life / it.maxLife) * 3.5);
              _instDummy.position.set(it.x, it.y, it.z);
              _instDummy.rotation.set(it.rotX, it.rotY, 0);
              _instDummy.scale.setScalar(s);
              _instDummy.updateMatrix();
              inst.setMatrixAt(i, _instDummy.matrix);
              alive++;
            }
          }
        }
        activeCount = alive;
        inst.instanceMatrix.needsUpdate = true;
        if (alive === 0) inst.visible = false;
      }
    };
  }

  /** ひっさつシュートのソニックブーム3D衝撃波リングプール */
  function createShockwavePool(count = 10) {
    const root = new THREE.Group();
    const geo = new THREE.TorusGeometry(0.9, 0.09, 6, 20);
    const items = [];
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? '#fde047' : '#f97316', transparent: true, opacity: 0 });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      root.add(mesh);
      items.push({ mesh, life: 0, maxLife: 0.45 });
    }
    return {
      root,
      spawn(pos, lookDir, color) {
        for (let i = 0; i < items.length; i++) {
          const it = items[i];
          if (it.life <= 0) {
            it.life = 0.42;
            it.maxLife = 0.42;
            it.mesh.position.copy(pos);
            if (lookDir) {
              it.mesh.lookAt(pos.x + lookDir.x, pos.y + lookDir.y, pos.z + lookDir.z);
            }
            if (color) it.mesh.material.color.set(color);
            it.mesh.scale.setScalar(0.5);
            it.mesh.material.opacity = 0.92;
            it.mesh.visible = true;
            break;
          }
        }
      },
      update(dt) {
        for (let i = 0; i < items.length; i++) {
          const it = items[i];
          if (it.life > 0) {
            it.life -= dt;
            if (it.life <= 0) {
              it.mesh.visible = false;
            } else {
              const p = 1 - it.life / it.maxLife;
              it.mesh.scale.setScalar(0.5 + p * 3.0);
              it.mesh.material.opacity = (1 - p) * 0.9;
            }
          }
        }
      }
    };
  }

  /** ピッチ上タップ移動の目的地3Dマーカー（回転リング＋上下に弾む矢印） */
  function createMoveTargetMarker() {
    const group = new THREE.Group();
    const outer = new THREE.Mesh(
      new THREE.RingGeometry(0.95, 1.32, 24),
      new THREE.MeshBasicMaterial({ color: '#fde047', transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false })
    );
    outer.rotation.x = -Math.PI / 2;
    outer.position.y = 0.07;

    const inner = new THREE.Mesh(
      new THREE.RingGeometry(0.32, 0.56, 18),
      new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false })
    );
    inner.rotation.x = -Math.PI / 2;
    inner.position.y = 0.08;

    const arrow = new THREE.Mesh(
      new THREE.ConeGeometry(0.36, 0.68, 6),
      new THREE.MeshBasicMaterial({ color: '#fde047' })
    );
    arrow.rotation.x = Math.PI;
    arrow.position.y = 1.25;

    group.add(outer, inner, arrow);
    group.visible = false;

    return {
      group,
      show(x, z) {
        group.position.set(x, 0, z);
        group.visible = true;
      },
      hide() {
        group.visible = false;
      },
      update(dt, clockTime) {
        if (!group.visible) return;
        outer.rotation.z += dt * 3.0;
        const s = 0.92 + Math.sin(clockTime * 10) * 0.12;
        outer.scale.setScalar(s);
        arrow.position.y = 1.18 + Math.sin(clockTime * 9) * 0.25;
      }
    };
  }

  /**
   * ひっさつシュートでゴールネットを突き破る3D演出（破れた穴メッシュ＋飛散するネット破片＋爆風リング）
   */
  function createNetRipEffect() {
    const root = new THREE.Group();
    root.name = 'NetRipEffect';

    // ギザギザに裂けた穴テクスチャを Canvas で生成
    const hc = document.createElement('canvas');
    hc.width = 256;
    hc.height = 256;
    const hctx = hc.getContext('2d');
    hctx.clearRect(0, 0, 256, 256);

    // ギザギザ外縁（白いちぎれたネットの縁）
    hctx.fillStyle = '#ffffff';
    hctx.beginPath();
    const spikes = 16;
    for (let i = 0; i < spikes * 2; i++) {
      const ang = (i / (spikes * 2)) * Math.PI * 2;
      const rad = i % 2 === 0 ? 118 : 66 + (i % 3) * 8;
      const px = 128 + Math.cos(ang) * rad;
      const py = 128 + Math.sin(ang) * rad;
      if (i === 0) hctx.moveTo(px, py);
      else hctx.lineTo(px, py);
    }
    hctx.closePath();
    hctx.fill();

    // 中央の突き破られた暗黒ホール＋焦げフチ
    hctx.fillStyle = '#f97316';
    hctx.beginPath();
    for (let i = 0; i < spikes * 2; i++) {
      const ang = (i / (spikes * 2)) * Math.PI * 2;
      const rad = i % 2 === 0 ? 88 : 54;
      const px = 128 + Math.cos(ang) * rad;
      const py = 128 + Math.sin(ang) * rad;
      if (i === 0) hctx.moveTo(px, py);
      else hctx.lineTo(px, py);
    }
    hctx.closePath();
    hctx.fill();

    hctx.fillStyle = '#0f172a';
    hctx.beginPath();
    hctx.arc(128, 128, 56, 0, Math.PI * 2);
    hctx.fill();

    const holeTex = applySRGB(new THREE.CanvasTexture(hc));
    const holeMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2.5, 2.5),
      new THREE.MeshBasicMaterial({ map: holeTex, transparent: true, side: THREE.DoubleSide, depthWrite: false })
    );
    holeMesh.visible = false;
    root.add(holeMesh);

    // 飛び散るネット破片（18枚の白い網目切れ端）
    const shredGeo = new THREE.PlaneGeometry(0.45, 0.24);
    const shreds = [];
    for (let i = 0; i < 18; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 4 === 0 ? '#fde047' : '#ffffff',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 1
      });
      const m = new THREE.Mesh(shredGeo, mat);
      m.visible = false;
      root.add(m);
      shreds.push({ mesh: m, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, life: 0, maxLife: 1.4 });
    }

    // 突き破り衝撃リング
    const blastRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.0, 0.14, 6, 20),
      new THREE.MeshBasicMaterial({ color: '#fde047', transparent: true, opacity: 0.95 })
    );
    blastRing.visible = false;
    root.add(blastRing);
    let blastTimer = 0;
    let holeOpenTimer = 0;

    return {
      root,
      ripAt(x, y, z, outDirZ) {
        // 穴メッシュを奥ネット面ぴったりに配置し、ボール貫通と同時に一気に裂け広がる演出
        holeMesh.position.set(x, Math.max(0.9, y), z - outDirZ * 0.04);
        holeMesh.rotation.set(0, 0, Math.random() * Math.PI);
        holeMesh.scale.setScalar(0.28);
        holeMesh.visible = true;
        holeOpenTimer = 0.07;

        blastRing.position.set(x, Math.max(0.9, y), z + outDirZ * 0.12);
        blastRing.scale.setScalar(0.5);
        blastRing.material.opacity = 0.95;
        blastRing.visible = true;
        blastTimer = 0.45;

        for (let i = 0; i < shreds.length; i++) {
          const s = shreds[i];
          const ang = (i / shreds.length) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
          const radial = 2.6 + Math.random() * 4.5;
          s.mesh.position.set(x + Math.cos(ang) * 0.35, Math.max(0.5, y + Math.sin(ang) * 0.35), z);
          s.mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
          s.vx = Math.cos(ang) * radial;
          s.vy = Math.sin(ang) * radial * 0.7 + 2.5 + Math.random() * 2.5;
          s.vz = outDirZ * (6.5 + Math.random() * 8.0);
          s.rx = (Math.random() - 0.5) * 18;
          s.ry = (Math.random() - 0.5) * 18;
          s.maxLife = 1.1 + Math.random() * 0.5;
          s.life = s.maxLife;
          s.mesh.material.opacity = 1;
          s.mesh.visible = true;
        }
      },
      reset() {
        holeMesh.visible = false;
        blastRing.visible = false;
        blastTimer = 0;
        holeOpenTimer = 0;
        for (let i = 0; i < shreds.length; i++) {
          shreds[i].life = 0;
          shreds[i].mesh.visible = false;
        }
      },
      update(dt) {
        if (holeOpenTimer > 0) {
          holeOpenTimer = Math.max(0, holeOpenTimer - dt);
          const p = 1 - holeOpenTimer / 0.07;
          holeMesh.scale.setScalar(0.28 + p * 0.77);
        }
        if (blastTimer > 0) {
          blastTimer = Math.max(0, blastTimer - dt);
          const p = 1 - blastTimer / 0.45;
          blastRing.scale.setScalar(0.5 + p * 3.4);
          blastRing.material.opacity = (1 - p) * 0.95;
          if (blastTimer <= 0) blastRing.visible = false;
        }
        for (let i = 0; i < shreds.length; i++) {
          const s = shreds[i];
          if (s.life > 0) {
            s.life -= dt;
            if (s.life <= 0) {
              s.mesh.visible = false;
            } else {
              s.vy -= 10.5 * dt;
              s.mesh.position.x += s.vx * dt;
              s.mesh.position.y = Math.max(0.06, s.mesh.position.y + s.vy * dt);
              s.mesh.position.z += s.vz * dt;
              s.mesh.rotation.x += s.rx * dt;
              s.mesh.rotation.y += s.ry * dt;
              s.mesh.material.opacity = Math.min(1, (s.life / s.maxLife) * 1.4);
            }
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

  SoccerGame.MatchAssets = {
    CUSTOM_UNIFORMS,
    CUSTOM_BALLS,
    STADIUM_THEMES,
    WEATHER_TYPES,
    createMatchStadium,
    applyTeamUniform,
    applyCustomBall,
    createWeatherSystem,
    applyAwayKeeperLook,
    setCharacterExpression,
    updateMatchCharacter,
    optimizeTeamCharacters,
    createPlayerRing,
    createOverheadMarker,
    createDashGauge,
    createYellowCardBadge,
    createRefereeCharacter,
    createGoalTapGuide,
    createCatchTargetRing,
    createTapPulseRing,
    createMoveTargetMarker,
    createNetRipEffect,
    createStarParticlePool,
    createDustPool,
    createConfettiPool,
    createShockwavePool
  };
})(window);
