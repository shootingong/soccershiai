/**
 * 全14種類のひっさつシュート専用 3D エフェクトシステム（GCゼロ・InstancedMesh モバイル軽量設計）
 *
 * キミ（自チーム）:
 *   1. dragon_fire     : 龍の顔型の炎ヘッド ＋ うねる炎の龍の体トレイル
 *   2. thunder_bolt    : ビリビリ電気オーラ ＋ 稲妻ジグザグ光リボン＆放電スパーク
 *   3. miracle_rainbow : 虹色キラキラ星オーラ ＋ 7色の虹アーチリボン
 *   4. galaxy_meteor   : 隕石ロック＆マグマシェル ＋ 宇宙彗星テール＆頂点フラッシュ
 *
 * ライバル（敵チーム）:
 *   5. blaze_tiger     : 炎の虎ヘッド（虎しま＆丸耳＆牙） ＋ しま模様の炎ボディトレイル
 *   6. dark_hurricane  : 黒い風の竜巻オーラ ＋ 螺旋ブラックウインド＆渦リング
 *   7. crimson_fang    : 真っ赤な紅蓮オーラ＆軌跡 ＋ ゴール手前の巨大4本爪ひっかきエフェクト
 */
(function (root) {
  'use strict';

  const SoccerGame = (root.SoccerGame = root.SoccerGame || {});

  const MAX_TRAIL_PTS = 56;
  const RAINBOW_COLORS = [
    '#ff2a55', // 赤
    '#ff8c00', // 橙
    '#ffe600', // 黄
    '#22dd55', // 緑
    '#00d4ff', // 水
    '#2563eb', // 青
    '#a855f7'  // 紫
  ];

  // InstancedMesh 更新用の共通再利用オブジェクト（GCゼロ）
  const _instDummy = new THREE.Object3D();
  const _instCol = new THREE.Color();
  const _instQuat = new THREE.Quaternion();
  const _instSpineOff = new THREE.Vector3();
  const _instSpineTilt = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.45, 0, 0));

  /**
   * 動的3Dリボンメッシュ（WebGLの1px線制限を回避し、どの端末でも極太＆鮮やかな軌跡を描画）
   * すべて事前確保バッファでGCゼロ更新
   */
  function createDynamicRibbon(maxPts, color, opacity, additive) {
    const vertCount = maxPts * 2;
    const positions = new Float32Array(vertCount * 3);
    const indices = [];
    for (let i = 0; i < maxPts - 1; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.setDrawRange(0, 0);

    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.visible = false;

    const tmpT = new THREE.Vector3();
    const tmpV = new THREE.Vector3();
    const tmpS = new THREE.Vector3();

    return {
      mesh,
      mat,
      positions,
      geo,
      clear() {
        geo.setDrawRange(0, 0);
        mesh.visible = false;
      },
      /**
       * pts: Array<{x,y,z}>（先頭0が古い尾、末尾count-1が先端ヘッド）
       * opts: { halfW, camera, verticalStackY, jitterAmp, spiralOffset, spiralPhase, time, taperTail, taperHead }
       */
      update(pts, count, opts) {
        if (count < 2) {
          this.clear();
          return;
        }
        const n = Math.min(count, maxPts);
        const startOffset = count - n;
        const halfW = opts.halfW || 0.4;
        const camPos = opts.camera ? opts.camera.position : null;
        const useVertical = Boolean(opts.useVertical);
        const stackY = opts.verticalStackY || 0;
        const sideOffset = opts.sideOffset || 0;
        const jitterAmp = opts.jitterAmp || 0;
        const spiralR = opts.spiralOffset || 0;
        const spiralPhase = opts.spiralPhase || 0;
        const tNow = opts.time || 0;
        const taperTail = opts.taperTail !== undefined ? opts.taperTail : 0.15;
        const taperHead = opts.taperHead !== undefined ? opts.taperHead : 1.0;

        for (let i = 0; i < n; i++) {
          const p = pts[startOffset + i];
          const pPrev = pts[startOffset + Math.max(0, i - 1)];
          const pNext = pts[startOffset + Math.min(n - 1, i + 1)];
          const frac = i / (n - 1); // 0:尾 -> 1:先頭

          tmpT.set(pNext.x - pPrev.x, pNext.y - pPrev.y, pNext.z - pPrev.z);
          if (tmpT.lengthSq() < 0.00001) tmpT.set(0, 0, -1);
          else tmpT.normalize();

          if (useVertical) {
            // 虹アーチ用：垂直方向に帯を並べて7色がくっきり層になるようにする
            tmpS.set(0, 1, 0);
          } else if (camPos) {
            tmpV.set(camPos.x - p.x, camPos.y - p.y, camPos.z - p.z);
            tmpS.crossVectors(tmpT, tmpV);
            if (tmpS.lengthSq() < 0.0001) tmpS.set(1, 0, 0);
            else tmpS.normalize();
          } else {
            tmpS.set(1, 0, 0);
          }

          let cx = p.x + tmpS.x * sideOffset;
          let cy = p.y + tmpS.y * sideOffset + stackY;
          let cz = p.z + tmpS.z * sideOffset;

          // 稲妻用ジッター（先端と尾はピタッと繋ぎ、中間をビリビリ震わせる）
          if (jitterAmp > 0 && i > 0 && i < n - 1) {
            const env = Math.sin(frac * Math.PI);
            const j1 = Math.sin(i * 19.3 + tNow * 55) * jitterAmp * env;
            const j2 = Math.cos(i * 13.7 - tNow * 48) * jitterAmp * 0.65 * env;
            cx += tmpS.x * j1;
            cy += j2;
            cz += tmpS.z * j1;
          }

          // 黒い風用：主軌跡の周囲をさらに螺旋状に巻き付くオフセット
          if (spiralR > 0) {
            const env = Math.sin(frac * Math.PI);
            const ang = i * 0.72 - tNow * 18 + spiralPhase;
            cx += Math.cos(ang) * spiralR * env;
            cy += Math.sin(ang) * spiralR * 0.75 * env;
          }

          const widthScale = taperTail + (taperHead - taperTail) * Math.pow(frac, 0.65);
          const w = halfW * widthScale;

          const idx0 = i * 6;
          positions[idx0]     = cx + tmpS.x * w;
          positions[idx0 + 1] = cy + tmpS.y * w;
          positions[idx0 + 2] = cz + tmpS.z * w;
          positions[idx0 + 3] = cx - tmpS.x * w;
          positions[idx0 + 4] = cy - tmpS.y * w;
          positions[idx0 + 5] = cz - tmpS.z * w;
        }

        geo.attributes.position.needsUpdate = true;
        geo.setDrawRange(0, (n - 1) * 6);
        mesh.visible = true;
      }
    };
  }

  /**
   * 1. 龍の顔型の炎ヘッド（+Z方向を正面にして進行方向へ lookAt）
   */
  function buildDragonHead() {
    const group = new THREE.Group();

    const matCore = new THREE.MeshBasicMaterial({ color: '#fef08a', transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
    const matFire = new THREE.MeshBasicMaterial({ color: '#ff4500', transparent: true, opacity: 0.92 });
    const matFireBright = new THREE.MeshBasicMaterial({ color: '#f97316', transparent: true, opacity: 0.9 });
    const matHorn = new THREE.MeshBasicMaterial({ color: '#facc15' });
    const matEye = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    const matBrow = new THREE.MeshBasicMaterial({ color: '#7f1d1d' });
    const matFang = new THREE.MeshBasicMaterial({ color: '#fffbeb' });

    // ボールを包む中心炎オーラ
    const coreAura = new THREE.Mesh(new THREE.SphereGeometry(0.66, 10, 8), matCore);
    group.add(coreAura);

    // 龍の上顎・細長いシャープな顔
    const skull = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.56, 1.05), matFire);
    skull.position.set(0, 0.16, 0.25);
    group.add(skull);

    const snout = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.36, 0.85), matFireBright);
    snout.position.set(0, 0.08, 0.98);
    group.add(snout);

    // 鼻先の炎とんがり
    const noseTip = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.55, 4), matHorn);
    noseTip.rotation.x = Math.PI / 2;
    noseTip.rotation.z = Math.PI / 4;
    noseTip.position.set(0, 0.12, 1.56);
    group.add(noseTip);

    // 龍の下顎（ガバッと開いた咆哮）
    const lowerJaw = new THREE.Group();
    lowerJaw.position.set(0, -0.18, 0.22);
    const jawMesh = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.22, 1.02), matFire);
    jawMesh.position.set(0, -0.06, 0.45);
    lowerJaw.add(jawMesh);
    // 牙（上下4本）
    const fangGeo = new THREE.ConeGeometry(0.08, 0.28, 4);
    [-0.22, 0.22].forEach((fx) => {
      const topFang = new THREE.Mesh(fangGeo, matFang);
      topFang.rotation.x = Math.PI;
      topFang.position.set(fx, -0.14, 1.18);
      group.add(topFang);

      const botFang = new THREE.Mesh(fangGeo, matFang);
      botFang.position.set(fx * 0.9, 0.10, 0.82);
      lowerJaw.add(botFang);
    });
    lowerJaw.rotation.x = 0.28;
    group.add(lowerJaw);

    // つり上がった鋭い龍の瞳＆眉（+Z正面視で外上がりの吊り目にするため rotation.z = +s）
    const eyeGeo = new THREE.BoxGeometry(0.26, 0.12, 0.38);
    const browGeo = new THREE.BoxGeometry(0.36, 0.11, 0.48);
    [-1, 1].forEach((s) => {
      const eye = new THREE.Mesh(eyeGeo, matEye);
      eye.position.set(s * 0.44, 0.24, 0.58);
      eye.rotation.z = s * 0.42;
      group.add(eye);

      const brow = new THREE.Mesh(browGeo, matBrow);
      brow.position.set(s * 0.45, 0.36, 0.54);
      brow.rotation.z = s * 0.46;
      group.add(brow);
    });

    // 後ろへ長く伸びる黄金の龍角（2本）
    const hornGeo = new THREE.ConeGeometry(0.15, 1.48, 6);
    [-1, 1].forEach((s) => {
      const horn = new THREE.Mesh(hornGeo, matHorn);
      horn.position.set(s * 0.44, 0.68, -0.35);
      horn.rotation.set(-1.12, 0, -s * 0.36);
      group.add(horn);
    });

    // 頬からなびく龍の炎たてがみ＆ひげ（左右各3本）
    const maneGroup = new THREE.Group();
    const spikeGeo = new THREE.ConeGeometry(0.18, 1.15, 5);
    for (let i = 0; i < 6; i++) {
      const side = i < 3 ? -1 : 1;
      const row = i % 3;
      const sp = new THREE.Mesh(spikeGeo, row === 1 ? matHorn : matFireBright);
      sp.position.set(side * (0.58 + row * 0.08), 0.26 - row * 0.24, -0.32 - row * 0.12);
      sp.rotation.set(-1.35 + row * 0.12, 0, -side * (0.48 + row * 0.14));
      maneGroup.add(sp);
    }
    group.add(maneGroup);

    group.scale.setScalar(1.38);
    group.visible = false;
    return { group, lowerJaw, coreAura, maneGroup };
  }

  /**
   * 5. 炎の猛虎ヘッド（鋭い吊り目・くっきり黒眉＆しま模様・尖り耳・長い牙・燃え盛るたてがみ）
   */
  function buildTigerHead() {
    const group = new THREE.Group();

    const matCore = new THREE.MeshBasicMaterial({ color: '#fde047', transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending, depthWrite: false });
    const matFur = new THREE.MeshBasicMaterial({ color: '#ff6a00' });
    const matFurBright = new THREE.MeshBasicMaterial({ color: '#fb923c' });
    const matCheek = new THREE.MeshBasicMaterial({ color: '#fef08a' });
    const matStripe = new THREE.MeshBasicMaterial({ color: '#140707' });
    const matEyeGlow = new THREE.MeshBasicMaterial({ color: '#fffbeb' });
    const matEyeIris = new THREE.MeshBasicMaterial({ color: '#ef4444' });
    const matNose = new THREE.MeshBasicMaterial({ color: '#2b0909' });
    const matMouthIn = new THREE.MeshBasicMaterial({ color: '#7f1d1d' });
    const matFang = new THREE.MeshBasicMaterial({ color: '#ffffff' });

    const coreAura = new THREE.Mesh(new THREE.SphereGeometry(0.72, 10, 8), matCore);
    group.add(coreAura);

    // 精悍な猛虎の頭蓋（やや前傾・引き締まったシャープな輪郭）
    const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.76, 12, 10), matFur);
    cranium.scale.set(1.16, 0.88, 1.12);
    cranium.position.set(0, 0.14, 0.08);
    group.add(cranium);

    // 筋張った鼻筋〜シャープなマズル（角張った箱っぽさをなくし精悍に造形）
    const noseBridge = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.34, 0.72), matFurBright);
    noseBridge.position.set(0, 0.16, 0.72);
    noseBridge.rotation.x = 0.22;
    group.add(noseBridge);

    // 左右の力強いヒゲ袋（ウィスカーパッド）＋鋭い逆三角の黒い鼻先
    [-1, 1].forEach((s) => {
      const pad = new THREE.Mesh(new THREE.SphereGeometry(0.27, 8, 7), matCheek);
      pad.scale.set(1.05, 0.78, 1.15);
      pad.position.set(s * 0.26, -0.02, 0.88);
      group.add(pad);
    });
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.22, 3), matNose);
    nose.rotation.set(Math.PI * 0.55, 0, Math.PI);
    nose.position.set(0, 0.10, 1.14);
    group.add(nose);

    // 鋭く吊り上がった猛虎の目＆極太の怒り黒眉（+Z正面視で外上がりの吊り目 \ / → rotation.z = +s）
    [-1, 1].forEach((s) => {
      // 目の奥の黒アイライン（鋭い切れ長シルエット）
      const eyeSocket = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.18, 0.22), matStripe);
      eyeSocket.position.set(s * 0.42, 0.30, 0.74);
      eyeSocket.rotation.set(0.08, s * 0.24, s * 0.46);
      group.add(eyeSocket);

      // 灼熱の赤い虹彩＋白く光る鋭い瞳孔
      const iris = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.11, 0.24), matEyeIris);
      iris.position.set(s * 0.42, 0.29, 0.76);
      iris.rotation.set(0.08, s * 0.24, s * 0.46);
      group.add(iris);

      const pupil = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.08, 0.26), matEyeGlow);
      pupil.position.set(s * 0.38, 0.28, 0.78);
      pupil.rotation.set(0.08, s * 0.24, s * 0.46);
      group.add(pupil);

      // 眉間へグッと落ち込む精悍な黒眉＆炎の眉骨
      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.12, 0.30), matStripe);
      brow.position.set(s * 0.40, 0.44, 0.70);
      brow.rotation.set(0.12, s * 0.22, s * 0.52);
      group.add(brow);
    });

    // 額のシャープな虎しま模様（中央の太い1本＋左右V字に流れる2本）
    const centerStripe = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.10, 0.64), matStripe);
    centerStripe.position.set(0, 0.74, 0.26);
    centerStripe.rotation.x = 0.28;
    group.add(centerStripe);
    [-1, 1].forEach((s) => {
      const sideCrown = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.10, 0.56), matStripe);
      sideCrown.position.set(s * 0.28, 0.71, 0.22);
      sideCrown.rotation.set(0.25, -s * 0.26, -s * 0.18);
      group.add(sideCrown);

      // 頬を鋭く切り裂くワイルドな虎しま模様（左右各3本）
      [0.20, 0.02, -0.16].forEach((cy, idx) => {
        const chSt = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 0.56), matStripe);
        chSt.position.set(s * (0.84 - idx * 0.04), cy, 0.22 - idx * 0.06);
        chSt.rotation.set(0.05, s * 0.28, s * 0.22);
        group.add(chSt);
      });
    });

    // 後ろへシャープに寝かせた猛虎の尖り耳（黒耳先＋金の内耳）
    const earGeo = new THREE.ConeGeometry(0.27, 0.54, 4);
    const earTipGeo = new THREE.ConeGeometry(0.14, 0.26, 4);
    const innerEarGeo = new THREE.ConeGeometry(0.15, 0.32, 4);
    [-1, 1].forEach((s) => {
      const ear = new THREE.Mesh(earGeo, matFur);
      ear.position.set(s * 0.62, 0.76, -0.10);
      ear.rotation.set(-0.42, s * 0.15, -s * 0.48);
      group.add(ear);

      const earTip = new THREE.Mesh(earTipGeo, matStripe);
      earTip.position.set(s * 0.74, 0.94, -0.20);
      earTip.rotation.set(-0.42, s * 0.15, -s * 0.48);
      group.add(earTip);

      const innerEar = new THREE.Mesh(innerEarGeo, matCheek);
      innerEar.position.set(s * 0.59, 0.73, -0.02);
      innerEar.rotation.set(-0.38, s * 0.15, -s * 0.48);
      group.add(innerEar);
    });

    // 咆哮する赤い口内＆ガバッと開いた下顎＋長いサーベル犬歯！
    const mouthInner = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.34, 0.46), matMouthIn);
    mouthInner.position.set(0, -0.22, 0.72);
    group.add(mouthInner);

    const lowerJaw = new THREE.Group();
    lowerJaw.position.set(0, -0.28, 0.36);
    const jawMesh = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.18, 0.72), matCheek);
    jawMesh.position.set(0, -0.08, 0.34);
    lowerJaw.add(jawMesh);
    const chinFur = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.45, 4), matFur);
    chinFur.rotation.x = -Math.PI * 0.68;
    chinFur.position.set(0, -0.20, 0.38);
    lowerJaw.add(chinFur);

    // 鋭い長いサーベル牙（上2本＋下2本）
    const topFangGeo = new THREE.ConeGeometry(0.085, 0.42, 5);
    const botFangGeo = new THREE.ConeGeometry(0.07, 0.30, 5);
    [-0.23, 0.23].forEach((fx) => {
      const topF = new THREE.Mesh(topFangGeo, matFang);
      topF.rotation.x = Math.PI + 0.12;
      topF.position.set(fx, -0.24, 0.96);
      group.add(topF);

      const botF = new THREE.Mesh(botFangGeo, matFang);
      botF.rotation.x = -0.12;
      botF.position.set(fx * 0.84, 0.10, 0.62);
      lowerJaw.add(botF);
    });
    lowerJaw.rotation.x = 0.30;
    group.add(lowerJaw);

    // 顔の周囲から炎のように逆立つワイルドな猛虎たてがみ（10本）
    const maneGroup = new THREE.Group();
    const maneGeo = new THREE.ConeGeometry(0.22, 1.18, 5);
    for (let i = 0; i < 10; i++) {
      const ang = (i / 10) * Math.PI * 2;
      const sp = new THREE.Mesh(maneGeo, i % 2 === 0 ? matFur : matCheek);
      sp.position.set(Math.cos(ang) * 0.82, 0.10 + Math.sin(ang) * 0.66, -0.34);
      sp.rotation.set(-1.28, 0, -Math.cos(ang) * 0.72);
      maneGroup.add(sp);
    }
    group.add(maneGroup);

    group.scale.setScalar(1.26);
    group.visible = false;
    return { group, lowerJaw, coreAura, maneGroup };
  }

  /**
   * 龍／虎の炎ボディ（うねる連続セグメント＋背びれ炎を 2 InstancedMesh で一括描画）
   */
  function buildBeastBody(segCount, isTiger) {
    const group = new THREE.Group();
    const sphereGeo = new THREE.SphereGeometry(0.56, 8, 6);
    const spineGeo = new THREE.ConeGeometry(0.18, 0.68, 4);

    const bodyMat = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0.90
    });
    const bodyInst = new THREE.InstancedMesh(sphereGeo, bodyMat, segCount);
    bodyInst.frustumCulled = false;

    const spineIndices = [];
    const segs = [];
    for (let i = 0; i < segCount; i++) {
      const frac = i / Math.max(1, segCount - 1);
      let col;
      if (isTiger) {
        // 虎はオレンジ・金と黒赤のしま模様パターン！
        col = (i % 3 === 1) ? '#2a0909' : (i % 2 === 0 ? '#fb923c' : '#facc15');
      } else {
        // 龍は金→橙→鮮やかな紅蓮炎グラデーション（芝の上でもくすまず明るく発色！）
        col = frac < 0.35 ? '#fde047' : (frac < 0.70 ? '#fb923c' : '#ff3b00');
      }
      bodyInst.setColorAt(i, _instCol.set(col));
      _instDummy.position.set(0, -100, 0);
      _instDummy.scale.setScalar(0);
      _instDummy.updateMatrix();
      bodyInst.setMatrixAt(i, _instDummy.matrix);

      let spineIdx = -1;
      if (!isTiger || i % 2 === 0) {
        spineIdx = spineIndices.length;
        spineIndices.push(i);
      }
      segs.push({ baseScale: Math.max(0.26, 1.15 - frac * 0.82), spineIdx });
    }
    bodyInst.instanceMatrix.needsUpdate = true;
    if (bodyInst.instanceColor) bodyInst.instanceColor.needsUpdate = true;

    const spineMat = new THREE.MeshBasicMaterial({
      color: isTiger ? '#fde047' : '#fef08a',
      transparent: true,
      opacity: 0.78
    });
    const spineInst = new THREE.InstancedMesh(spineGeo, spineMat, Math.max(1, spineIndices.length));
    spineInst.frustumCulled = false;
    for (let s = 0; s < spineIndices.length; s++) {
      _instDummy.position.set(0, -100, 0);
      _instDummy.scale.setScalar(0);
      _instDummy.updateMatrix();
      spineInst.setMatrixAt(s, _instDummy.matrix);
    }
    spineInst.instanceMatrix.needsUpdate = true;

    group.add(bodyInst, spineInst);
    group.visible = false;
    return { group, bodyInst, spineInst, segs };
  }

  /**
   * 2. ビリビリ電気オーラヘッド
   */
  function buildThunderHead() {
    const group = new THREE.Group();
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(0.68, 10, 8),
      new THREE.MeshBasicMaterial({ color: '#fef08a', transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    const outer = new THREE.Mesh(
      new THREE.SphereGeometry(0.92, 10, 8),
      new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.38, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    group.add(core, outer);

    // 周囲に弾けるギザギザ放電スパイク（8本）
    const spikes = [];
    const spGeo = new THREE.ConeGeometry(0.11, 1.18, 4);
    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(
        spGeo,
        new THREE.MeshBasicMaterial({
          color: i % 2 === 0 ? '#fde047' : '#7dd3fc',
          transparent: true,
          opacity: 0.92,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        })
      );
      group.add(m);
      spikes.push(m);
    }

    // 3重の放電リング
    const rings = [];
    const rGeo = new THREE.TorusGeometry(0.98, 0.065, 5, 16);
    for (let i = 0; i < 3; i++) {
      const r = new THREE.Mesh(
        rGeo,
        new THREE.MeshBasicMaterial({
          color: i === 0 ? '#ffffff' : (i === 1 ? '#fde047' : '#38bdf8'),
          transparent: true,
          opacity: 0.88,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        })
      );
      group.add(r);
      rings.push(r);
    }

    group.visible = false;
    return { group, core, outer, spikes, rings };
  }

  /**
   * 3. 虹色キラキラ星オーラヘッド＋アーチ上キラキラ星プール
   */
  function buildRainbowHead() {
    const group = new THREE.Group();
    const halo = new THREE.Mesh(
      new THREE.SphereGeometry(0.84, 12, 10),
      new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    group.add(halo);

    const starGeo = new THREE.OctahedronGeometry(0.24, 0);
    const orbitStars = [];
    for (let i = 0; i < 10; i++) {
      const st = new THREE.Mesh(
        starGeo,
        new THREE.MeshBasicMaterial({
          color: RAINBOW_COLORS[i % RAINBOW_COLORS.length],
          transparent: true,
          opacity: 0.95
        })
      );
      group.add(st);
      orbitStars.push({ mesh: st, phase: (i / 10) * Math.PI * 2, radius: 0.75 + (i % 3) * 0.24, tilt: (i % 4) * 0.7 });
    }
    group.visible = false;
    return { group, halo, orbitStars };
  }

  /**
   * 4. 隕石ロック＆マグマ＋大気圏突入フレアヘッド
   */
  function buildMeteorHead() {
    const group = new THREE.Group();

    // ゴツゴツした岩の隕石シェル（頂点を確定的に凹凸加工）
    const rockGeo = new THREE.IcosahedronGeometry(0.78, 1);
    const pos = rockGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const n = 1.0 + Math.sin(x * 7.3 + y * 5.1) * 0.16 + Math.cos(z * 6.7 - y * 4.3) * 0.14;
      pos.setXYZ(i, x * n, y * n, z * n);
    }
    rockGeo.computeVertexNormals();
    const rock = new THREE.Mesh(
      rockGeo,
      new THREE.MeshLambertMaterial({ color: '#2e1b3d', emissive: '#581c87', emissiveIntensity: 0.35 })
    );
    group.add(rock);

    // 亀裂から覗く灼熱マグマコア
    const magma = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.76, 0),
      new THREE.MeshBasicMaterial({ color: '#ff5500', transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    group.add(magma);

    // 進行方向先端を包む大気圏突入の炎シールドコーン
    const coneGeo = new THREE.ConeGeometry(1.26, 2.05, 12, 1, true);
    coneGeo.rotateX(Math.PI / 2);
    const heatCone = new THREE.Mesh(
      coneGeo,
      new THREE.MeshBasicMaterial({
        color: '#f97316',
        transparent: true,
        opacity: 0.56,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    heatCone.position.z = 0.25;
    group.add(heatCone);

    // 銀河リング
    const cosmicRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.18, 0.085, 6, 22),
      new THREE.MeshBasicMaterial({ color: '#e879f9', transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    group.add(cosmicRing);

    group.scale.setScalar(1.32);
    group.visible = false;
    return { group, rock, magma, heatCone, cosmicRing };
  }

  /**
   * 6. 黒い風の竜巻オーラヘッド
   */
  function buildHurricaneHead() {
    const group = new THREE.Group();

    const darkCore = new THREE.Mesh(
      new THREE.SphereGeometry(0.74, 10, 8),
      new THREE.MeshBasicMaterial({ color: '#090910', transparent: true, opacity: 0.78, depthWrite: false })
    );
    group.add(darkCore);

    // 5重に高速回転する黒い風＋暗紫の渦リング
    const rings = [];
    for (let i = 0; i < 5; i++) {
      const r = 0.74 + i * 0.18;
      const col = i % 2 === 0 ? '#0b0b14' : '#5b21b6';
      const mesh = new THREE.Mesh(
        new THREE.TorusGeometry(r, 0.11 - i * 0.01, 6, 20, Math.PI * 1.45),
        new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.84 - i * 0.07, side: THREE.DoubleSide, depthWrite: false })
      );
      group.add(mesh);
      rings.push({ mesh, spdX: 9 + i * 3.5, spdY: 14 - i * 2.1, spdZ: 16 + i * 4.0 });
    }

    // 外周の黒い風刃（6枚）
    const blades = [];
    const bladeGeo = new THREE.PlaneGeometry(0.28, 1.35);
    for (let i = 0; i < 6; i++) {
      const bm = new THREE.Mesh(
        bladeGeo,
        new THREE.MeshBasicMaterial({
          color: i % 2 === 0 ? '#11111a' : '#4c1d95',
          transparent: true,
          opacity: 0.78,
          side: THREE.DoubleSide,
          depthWrite: false
        })
      );
      group.add(bm);
      blades.push({ mesh: bm, phase: (i / 6) * Math.PI * 2 });
    }

    group.visible = false;
    return { group, darkCore, rings, blades };
  }

  /**
   * 7. 真っ赤な紅蓮オーラヘッド ＋ ゴール手前・巨大4本爪ひっかきエフェクト
   */
  function buildCrimsonHead() {
    const group = new THREE.Group();

    const core = new THREE.Mesh(
      new THREE.SphereGeometry(0.72, 10, 8),
      new THREE.MeshBasicMaterial({ color: '#dc2626', transparent: true, opacity: 0.85, depthWrite: false })
    );
    const glow = new THREE.Mesh(
      new THREE.SphereGeometry(0.96, 10, 8),
      new THREE.MeshBasicMaterial({ color: '#ff1e42', transparent: true, opacity: 0.48, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    const ring1 = new THREE.Mesh(
      new THREE.TorusGeometry(0.98, 0.09, 6, 20),
      new THREE.MeshBasicMaterial({ color: '#ef4444', transparent: true, opacity: 0.9, depthWrite: false })
    );
    const ring2 = new THREE.Mesh(
      new THREE.TorusGeometry(1.18, 0.06, 6, 20),
      new THREE.MeshBasicMaterial({ color: '#fda4af', transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    group.add(core, glow, ring1, ring2);
    group.visible = false;
    return { group, core, glow, ring1, ring2 };
  }

  /** 三日月形の鋭い爪痕ブレードジオメトリを作成 */
  function createCrescentSlashGeometry(length, maxWidth, archDepth, segs) {
    const vertCount = (segs + 1) * 2;
    const positions = new Float32Array(vertCount * 3);
    const indices = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs; // 0..1
      const u = (t - 0.5) * 2; // -1..+1
      const x = u * (length * 0.5);
      // 緩やかに弧を描く爪の軌跡
      const yCenter = Math.cos(u * Math.PI * 0.5) * archDepth;
      // 両端が鋭く尖り中央が太い刃
      const halfW = Math.pow(Math.sin(t * Math.PI), 0.78) * (maxWidth * 0.5);

      const base = i * 6;
      positions[base]     = x;
      positions[base + 1] = yCenter + halfW;
      positions[base + 2] = 0;
      positions[base + 3] = x;
      positions[base + 4] = yCenter - halfW;
      positions[base + 5] = 0;

      if (i < segs) {
        const a = i * 2;
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setIndex(indices);
    return geo;
  }

  /** ゴール手前でガシャッと切り裂く巨大4本爪ひっかきエフェクト */
  function buildCrimsonClawEffect() {
    const root = new THREE.Group();
    root.visible = false;

    const slashGroup = new THREE.Group();
    slashGroup.rotation.z = -0.62; // 右上から左下へ斜めに鮮烈にひっかく！
    root.add(slashGroup);

    const outerGeo = createCrescentSlashGeometry(6.4, 0.54, 0.72, 18);
    const innerGeo = createCrescentSlashGeometry(5.9, 0.20, 0.72, 18);

    const claws = [];
    const offsetsY = [1.35, 0.45, -0.45, -1.35];
    const offsetsX = [-0.28, 0.14, 0.06, -0.22];
    const scales = [0.88, 1.06, 1.04, 0.85];

    for (let i = 0; i < 4; i++) {
      const holder = new THREE.Group();
      holder.position.set(offsetsX[i], offsetsY[i], i * 0.04);

      const outerMat = new THREE.MeshBasicMaterial({
        color: '#dc2626',
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false
      });
      const innerMat = new THREE.MeshBasicMaterial({
        color: '#fff1f2',
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });

      const outerMesh = new THREE.Mesh(outerGeo, outerMat);
      const innerMesh = new THREE.Mesh(innerGeo, innerMat);
      innerMesh.position.z = 0.02;
      holder.add(outerMesh, innerMesh);
      slashGroup.add(holder);

      claws.push({
        holder,
        outerMat,
        innerMat,
        delay: i * 0.048,
        baseScale: scales[i]
      });
    }

    // ひっかき瞬間の真っ赤な閃光フラッシュ（芝の上でも鮮やかな真紅を保つため通常ブレンド）
    const flashMat = new THREE.MeshBasicMaterial({
      color: '#dc2626',
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const flashDisc = new THREE.Mesh(new THREE.CircleGeometry(2.8, 20), flashMat);
    root.add(flashDisc);

    // 紅蓮スパーク（16個を 1 InstancedMesh で軽量描画）
    const SPARK_COUNT = 16;
    const sparkGeo = new THREE.ConeGeometry(0.12, 0.85, 4);
    const sparkMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0 });
    const sparkInst = new THREE.InstancedMesh(sparkGeo, sparkMat, SPARK_COUNT);
    sparkInst.frustumCulled = false;
    sparkInst.visible = false;
    const sparks = [];
    for (let i = 0; i < SPARK_COUNT; i++) {
      sparkInst.setColorAt(i, _instCol.set(i % 2 === 0 ? '#ef4444' : '#fecdd3'));
      _instDummy.position.set(0, -100, 0);
      _instDummy.scale.setScalar(0);
      _instDummy.updateMatrix();
      sparkInst.setMatrixAt(i, _instDummy.matrix);
      sparks.push({ x: 0, y: 0, z: 0, rotZ: 0, vx: 0, vy: 0, vz: 0 });
    }
    sparkInst.instanceMatrix.needsUpdate = true;
    if (sparkInst.instanceColor) sparkInst.instanceColor.needsUpdate = true;
    root.add(sparkInst);

    let active = false;
    let elapsed = 0;
    const totalDur = 1.05;

    return {
      root,
      trigger(x, y, z, outSign) {
        root.position.set(x, Math.max(1.8, y), z);
        root.rotation.set(0, outSign < 0 ? 0 : Math.PI, 0);
        root.visible = true;
        active = true;
        elapsed = 0;

        sparkMat.opacity = 1;
        sparkInst.visible = true;
        for (let i = 0; i < sparks.length; i++) {
          const sp = sparks[i];
          const ang = (i / sparks.length) * Math.PI * 2 + (Math.random() - 0.5) * 0.3;
          const spd = 4.5 + Math.random() * 6.5;
          sp.vx = Math.cos(ang) * spd;
          sp.vy = Math.sin(ang) * spd;
          sp.vz = (Math.random() - 0.5) * 3.0;
          sp.x = (Math.random() - 0.5) * 2.2;
          sp.y = (Math.random() - 0.5) * 2.2;
          sp.z = 0;
          sp.rotZ = ang - Math.PI / 2;
          _instDummy.position.set(sp.x, sp.y, sp.z);
          _instDummy.rotation.set(0, 0, sp.rotZ);
          _instDummy.scale.setScalar(1);
          _instDummy.updateMatrix();
          sparkInst.setMatrixAt(i, _instDummy.matrix);
        }
        sparkInst.instanceMatrix.needsUpdate = true;
      },
      reset() {
        active = false;
        elapsed = 0;
        sparkInst.visible = false;
        root.visible = false;
      },
      update(dt) {
        if (!active) return;
        elapsed += dt;
        if (elapsed >= totalDur) {
          this.reset();
          return;
        }

        // 中央フラッシュ（鮮やかな真紅の斬撃オーラ）
        const fp = Math.min(1, elapsed / 0.28);
        flashDisc.scale.setScalar(0.5 + fp * 1.35);
        flashMat.opacity = (1 - fp) * 0.44;

        // 4本の爪が時間差でザシュッ！ザシュッ！と切り裂く
        for (let i = 0; i < claws.length; i++) {
          const c = claws[i];
          const lt = elapsed - c.delay;
          if (lt <= 0) {
            c.outerMat.opacity = 0;
            c.innerMat.opacity = 0;
            continue;
          }
          const slashIn = Math.min(1, lt / 0.12);
          const fadeOut = lt > 0.32 ? Math.max(0, 1 - (lt - 0.32) / 0.62) : 1;
          c.holder.scale.set(
            c.baseScale * (0.25 + slashIn * 0.92),
            c.baseScale * (0.45 + slashIn * 0.68),
            1
          );
          c.outerMat.opacity = 0.96 * fadeOut;
          c.innerMat.opacity = 0.95 * fadeOut;
        }

        // 紅蓮スパーク飛散（1 InstancedMesh 更新）
        const spFade = Math.max(0, 1 - elapsed / 0.65);
        if (spFade <= 0.01) {
          sparkInst.visible = false;
        } else {
          sparkMat.opacity = spFade;
          for (let i = 0; i < sparks.length; i++) {
            const sp = sparks[i];
            sp.x += sp.vx * dt;
            sp.y += sp.vy * dt;
            sp.z += sp.vz * dt;
            sp.vx *= 0.94;
            sp.vy *= 0.94;
            _instDummy.position.set(sp.x, sp.y, sp.z);
            _instDummy.rotation.set(0, 0, sp.rotZ);
            _instDummy.scale.setScalar(1);
            _instDummy.updateMatrix();
            sparkInst.setMatrixAt(i, _instDummy.matrix);
          }
          sparkInst.instanceMatrix.needsUpdate = true;
        }
      }
    };
  }

  /**
   * 8. アイスフリーズ：氷の結晶オーラ＆停止時の分厚い氷ブロック＋氷片飛散 InstancedMesh
   */
  function buildIceHead() {
    const group = new THREE.Group();
    const core = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.92, 0),
      new THREE.MeshBasicMaterial({ color: '#bae6fd', transparent: true, opacity: 0.78, depthWrite: false })
    );
    const outerCrystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(1.16, 0),
      new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.42, wireframe: true })
    );
    const spikes = [];
    const spGeo = new THREE.ConeGeometry(0.16, 1.05, 4);
    const spMat = new THREE.MeshBasicMaterial({ color: '#e0f2fe', transparent: true, opacity: 0.92 });
    const dirs = [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
    for (let i = 0; i < dirs.length; i++) {
      const m = new THREE.Mesh(spGeo, spMat);
      m.position.set(dirs[i][0] * 0.72, dirs[i][1] * 0.72, dirs[i][2] * 0.72);
      m.lookAt(dirs[i][0] * 3, dirs[i][1] * 3, dirs[i][2] * 3);
      m.rotateX(Math.PI / 2);
      group.add(m);
      spikes.push(m);
    }
    // 空中ストップ中（「カチーン!!」）にボールを丸ごと閉じ込める巨大な氷ブロック！
    const freezeCube = new THREE.Mesh(
      new THREE.BoxGeometry(2.1, 2.1, 2.1),
      new THREE.MeshBasicMaterial({ color: '#7dd3fc', transparent: true, opacity: 0.56, depthWrite: false })
    );
    const freezeWire = new THREE.Mesh(
      new THREE.BoxGeometry(2.16, 2.16, 2.16),
      new THREE.MeshBasicMaterial({ color: '#ffffff', wireframe: true, transparent: true, opacity: 0.88 })
    );
    freezeCube.add(freezeWire);
    freezeCube.visible = false;
    group.add(core, outerCrystal, freezeCube);
    group.visible = false;
    return { group, core, outerCrystal, freezeCube };
  }

  /**
   * 9. ファントムワープ：紫の怪しい幽霊オーラ＆2重ワープリング
   */
  function buildWarpHead() {
    const group = new THREE.Group();
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(0.76, 10, 8),
      new THREE.MeshBasicMaterial({ color: '#3b0764', transparent: true, opacity: 0.86, depthWrite: false })
    );
    const glow = new THREE.Mesh(
      new THREE.SphereGeometry(0.98, 10, 8),
      new THREE.MeshBasicMaterial({ color: '#c084fc', transparent: true, opacity: 0.48, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    const ring1 = new THREE.Mesh(
      new THREE.TorusGeometry(1.06, 0.09, 6, 20),
      new THREE.MeshBasicMaterial({ color: '#a855f7', transparent: true, opacity: 0.92, depthWrite: false })
    );
    const ring2 = new THREE.Mesh(
      new THREE.TorusGeometry(1.24, 0.06, 6, 20),
      new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.86, depthWrite: false })
    );
    group.add(core, glow, ring1, ring2);
    group.visible = false;
    return { group, core, glow, ring1, ring2 };
  }

  /**
   * 10. ジャンピングバウンド：弾むバネ輪っか付きネオンライムオーブ
   */
  function buildBoundHead() {
    const group = new THREE.Group();
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(0.78, 12, 10),
      new THREE.MeshBasicMaterial({ color: '#4ade80', transparent: true, opacity: 0.84, depthWrite: false })
    );
    const coil1 = new THREE.Mesh(
      new THREE.TorusGeometry(0.96, 0.11, 6, 18),
      new THREE.MeshBasicMaterial({ color: '#fde047', transparent: true, opacity: 0.94 })
    );
    coil1.rotation.x = Math.PI / 2;
    const coil2 = new THREE.Mesh(
      new THREE.TorusGeometry(0.78, 0.08, 6, 18),
      new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9 })
    );
    coil2.rotation.x = Math.PI / 2;
    coil2.position.y = -0.32;
    group.add(core, coil1, coil2);
    group.visible = false;
    return { group, core, coil1, coil2 };
  }

  /**
   * 11. ゆらゆらファントムバブル：キラキラ虹色シャボン玉ヘッド
   */
  function buildBubbleHead() {
    const group = new THREE.Group();
    const shell = new THREE.Mesh(
      new THREE.SphereGeometry(1.18, 14, 12),
      new THREE.MeshBasicMaterial({ color: '#a5f3fc', transparent: true, opacity: 0.44, depthWrite: false })
    );
    const shine = new THREE.Mesh(
      new THREE.SphereGeometry(0.32, 8, 6),
      new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.88, depthWrite: false })
    );
    shine.position.set(-0.46, 0.56, 0.52);
    const ring1 = new THREE.Mesh(
      new THREE.TorusGeometry(1.22, 0.055, 6, 22),
      new THREE.MeshBasicMaterial({ color: '#f472b6', transparent: true, opacity: 0.8, depthWrite: false })
    );
    const ring2 = new THREE.Mesh(
      new THREE.TorusGeometry(1.14, 0.055, 6, 22),
      new THREE.MeshBasicMaterial({ color: '#67e8f9', transparent: true, opacity: 0.8, depthWrite: false })
    );
    group.add(shell, shine, ring1, ring2);
    group.visible = false;
    return { group, shell, ring1, ring2 };
  }

  /**
   * 12. マッハソニック：音速突破ノーズコーン＆二重マッハ衝撃コーン
   */
  function buildSonicHead() {
    const group = new THREE.Group();
    const noseGeo = new THREE.ConeGeometry(0.88, 2.3, 12, 1, true);
    noseGeo.rotateX(Math.PI / 2);
    const nose = new THREE.Mesh(
      noseGeo,
      new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false })
    );
    nose.position.z = 0.45;
    const cone2Geo = new THREE.ConeGeometry(1.42, 2.2, 14, 1, true);
    cone2Geo.rotateX(Math.PI / 2);
    const cone2 = new THREE.Mesh(
      cone2Geo,
      new THREE.MeshBasicMaterial({ color: '#22d3ee', transparent: true, opacity: 0.62, side: THREE.DoubleSide, depthWrite: false })
    );
    cone2.position.z = -0.35;
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(0.68, 10, 8),
      new THREE.MeshBasicMaterial({ color: '#06b6d4', transparent: true, opacity: 0.9, depthWrite: false })
    );
    group.add(core, nose, cone2);
    group.visible = false;
    return { group, core, nose, cone2 };
  }

  /**
   * 13. トルネードブーメラン：高速回転する光のブーメラン刃＆オーラ円盤
   */
  function buildBoomerangHead() {
    const group = new THREE.Group();
    const spinGroup = new THREE.Group();
    const bladeGeo = new THREE.TorusGeometry(1.18, 0.16, 6, 18, Math.PI * 1.12);
    bladeGeo.rotateX(Math.PI / 2);
    const b1 = new THREE.Mesh(bladeGeo, new THREE.MeshBasicMaterial({ color: '#f59e0b', transparent: true, opacity: 0.94 }));
    const b2 = new THREE.Mesh(bladeGeo, new THREE.MeshBasicMaterial({ color: '#fef08a', transparent: true, opacity: 0.92 }));
    b2.rotation.y = Math.PI;
    const halo = new THREE.Mesh(
      new THREE.RingGeometry(0.75, 1.38, 22),
      new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.56, side: THREE.DoubleSide, depthWrite: false })
    );
    halo.rotation.x = -Math.PI / 2;
    spinGroup.add(b1, b2, halo);
    group.add(spinGroup);
    group.visible = false;
    return { group, spinGroup };
  }

  /**
   * 14. シャドウトリプル：中央本体オーラ＋左右分身2球（合体前まで展開）
   */
  function buildTripleHead() {
    const group = new THREE.Group();
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(0.74, 10, 8),
      new THREE.MeshBasicMaterial({ color: '#9333ea', transparent: true, opacity: 0.88, depthWrite: false })
    );
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1.02, 0.08, 6, 18),
      new THREE.MeshBasicMaterial({ color: '#f472b6', transparent: true, opacity: 0.9, depthWrite: false })
    );
    group.add(core, ring);
    group.visible = false;

    const makeClone = (col) => {
      const g = new THREE.Group();
      const s = new THREE.Mesh(
        new THREE.SphereGeometry(0.58, 10, 8),
        new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.84, depthWrite: false })
      );
      const r = new THREE.Mesh(
        new THREE.TorusGeometry(0.82, 0.07, 6, 16),
        new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85, depthWrite: false })
      );
      g.add(s, r);
      g.visible = false;
      return { group: g, ring: r };
    };
    const cloneL = makeClone('#ec4899');
    const cloneR = makeClone('#6366f1');
    return { group, core, ring, cloneL, cloneR };
  }

  /**
   * 統合 3D ひっさつエフェクト管理システム（全14技対応）
   */
  function createSpecialVFXSystem() {
    const root = new THREE.Group();

    // 各技のヘッド（ボール追従）
    const dragonHead = buildDragonHead();
    const dragonBody = buildBeastBody(18, false);
    const dragonRibbon = createDynamicRibbon(MAX_TRAIL_PTS, '#ff5500', 0.68, true);

    const tigerHead = buildTigerHead();
    const tigerBody = buildBeastBody(16, true);
    const tigerRibbon = createDynamicRibbon(MAX_TRAIL_PTS, '#f97316', 0.62, true);

    const thunderHead = buildThunderHead();
    // 明るい芝の上でも鮮やかな黄色と青の稲妻がくっきり見えるよう通常ブレンド＋中心白コア
    const thunderOuter = createDynamicRibbon(MAX_TRAIL_PTS, '#facc15', 0.94, false);
    const thunderCore = createDynamicRibbon(MAX_TRAIL_PTS, '#ffffff', 0.98, false);
    const thunderSub = createDynamicRibbon(MAX_TRAIL_PTS, '#0ea5e9', 0.92, false);

    const rainbowHead = buildRainbowHead();
    const rainbowBands = RAINBOW_COLORS.map((col) => createDynamicRibbon(MAX_TRAIL_PTS, col, 0.94, false));
    // 虹アーチ沿いに残るキラキラ星（16個を 1 InstancedMesh で描画）
    const RAINBOW_STAR_COUNT = 16;
    const trailStarGeo = new THREE.OctahedronGeometry(0.26, 0);
    const rainbowStarInst = new THREE.InstancedMesh(
      trailStarGeo,
      new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.95 }),
      RAINBOW_STAR_COUNT
    );
    rainbowStarInst.frustumCulled = false;
    rainbowStarInst.visible = false;
    for (let i = 0; i < RAINBOW_STAR_COUNT; i++) {
      rainbowStarInst.setColorAt(i, _instCol.set(RAINBOW_COLORS[i % RAINBOW_COLORS.length]));
      _instDummy.position.set(0, -100, 0);
      _instDummy.scale.setScalar(0);
      _instDummy.updateMatrix();
      rainbowStarInst.setMatrixAt(i, _instDummy.matrix);
    }
    rainbowStarInst.instanceMatrix.needsUpdate = true;
    if (rainbowStarInst.instanceColor) rainbowStarInst.instanceColor.needsUpdate = true;
    root.add(rainbowStarInst);

    const meteorHead = buildMeteorHead();
    const meteorOuter = createDynamicRibbon(MAX_TRAIL_PTS, '#ea580c', 0.88, false);
    const meteorInner = createDynamicRibbon(MAX_TRAIL_PTS, '#9333ea', 0.92, false);
    // 隕石の火の粉（16個を 1 InstancedMesh で描画）
    const METEOR_EMBER_COUNT = 16;
    const emberGeo = new THREE.DodecahedronGeometry(0.26, 0);
    const meteorEmberInst = new THREE.InstancedMesh(
      emberGeo,
      new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.94 }),
      METEOR_EMBER_COUNT
    );
    meteorEmberInst.frustumCulled = false;
    meteorEmberInst.visible = false;
    for (let i = 0; i < METEOR_EMBER_COUNT; i++) {
      meteorEmberInst.setColorAt(i, _instCol.set(i % 2 === 0 ? '#facc15' : '#a855f7'));
      _instDummy.position.set(0, -100, 0);
      _instDummy.scale.setScalar(0);
      _instDummy.updateMatrix();
      meteorEmberInst.setMatrixAt(i, _instDummy.matrix);
    }
    meteorEmberInst.instanceMatrix.needsUpdate = true;
    if (meteorEmberInst.instanceColor) meteorEmberInst.instanceColor.needsUpdate = true;
    root.add(meteorEmberInst);

    // 隕石が上空頂点へ達したときの銀河フラッシュリング（くっきり紫金リング）
    const apexRingMat = new THREE.MeshBasicMaterial({
      color: '#a855f7',
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const apexRing = new THREE.Mesh(new THREE.RingGeometry(1.15, 1.55, 24), apexRingMat);
    apexRing.visible = false;
    let apexRingTimer = 0;

    const hurricaneHead = buildHurricaneHead();
    const hurricaneBlack = createDynamicRibbon(MAX_TRAIL_PTS, '#090912', 0.86, false);
    const hurricaneViolet = createDynamicRibbon(MAX_TRAIL_PTS, '#6d28d9', 0.78, false);
    // 黒い風リング（10個を 1 InstancedMesh で描画）
    const HURRICANE_RING_COUNT = 10;
    const hRingGeo = new THREE.TorusGeometry(1.1, 0.11, 6, 18);
    const hurricaneRingInst = new THREE.InstancedMesh(
      hRingGeo,
      new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.72, depthWrite: false }),
      HURRICANE_RING_COUNT
    );
    hurricaneRingInst.frustumCulled = false;
    hurricaneRingInst.visible = false;
    for (let i = 0; i < HURRICANE_RING_COUNT; i++) {
      hurricaneRingInst.setColorAt(i, _instCol.set(i % 2 === 0 ? '#0b0b14' : '#4c1d95'));
      _instDummy.position.set(0, -100, 0);
      _instDummy.scale.setScalar(0);
      _instDummy.updateMatrix();
      hurricaneRingInst.setMatrixAt(i, _instDummy.matrix);
    }
    hurricaneRingInst.instanceMatrix.needsUpdate = true;
    if (hurricaneRingInst.instanceColor) hurricaneRingInst.instanceColor.needsUpdate = true;
    root.add(hurricaneRingInst);

    const crimsonHead = buildCrimsonHead();
    const crimsonOuter = createDynamicRibbon(MAX_TRAIL_PTS, '#dc2626', 0.88, false);
    const crimsonCore = createDynamicRibbon(MAX_TRAIL_PTS, '#ff6b81', 0.92, true);
    const crimsonClaw = buildCrimsonClawEffect();

    // --- 新規7技のヘッド・リボン・InstancedMesh プール ---
    // 8. アイスフリーズ
    const iceHead = buildIceHead();
    const iceOuter = createDynamicRibbon(MAX_TRAIL_PTS, '#0ea5e9', 0.86, false);
    const iceCore = createDynamicRibbon(MAX_TRAIL_PTS, '#e0f2fe', 0.94, false);
    const ICE_SHARD_COUNT = 16;
    const iceShardMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.95 });
    const iceShardInst = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.24, 0), iceShardMat, ICE_SHARD_COUNT);
    iceShardInst.frustumCulled = false;
    iceShardInst.visible = false;
    const iceShards = [];
    for (let i = 0; i < ICE_SHARD_COUNT; i++) {
      iceShardInst.setColorAt(i, _instCol.set(i % 2 === 0 ? '#e0f2fe' : '#38bdf8'));
      iceShards.push({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, life: 0, maxLife: 0.7 });
    }
    if (iceShardInst.instanceColor) iceShardInst.instanceColor.needsUpdate = true;
    let iceFrozen = false;

    // 9. ファントムワープ
    const warpHead = buildWarpHead();
    const warpRibbon = createDynamicRibbon(MAX_TRAIL_PTS, '#7c3aed', 0.82, false);
    const warpPortals = [];
    for (let i = 0; i < 2; i++) {
      const pg = new THREE.Group();
      const outer = new THREE.Mesh(
        new THREE.RingGeometry(0.85, 1.38, 22),
        new THREE.MeshBasicMaterial({ color: '#a855f7', transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })
      );
      const inner = new THREE.Mesh(
        new THREE.CircleGeometry(0.85, 18),
        new THREE.MeshBasicMaterial({ color: '#1e1b4b', transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })
      );
      pg.add(outer, inner);
      pg.visible = false;
      root.add(pg);
      warpPortals.push({ group: pg, outerMat: outer.material, innerMat: inner.material, timer: 0 });
    }
    let warpPortalCursor = 0;
    let warpHidden = false;

    // 10. ジャンピングバウンド
    const boundHead = buildBoundHead();
    const boundOuter = createDynamicRibbon(MAX_TRAIL_PTS, '#22c55e', 0.88, false);
    const boundCore = createDynamicRibbon(MAX_TRAIL_PTS, '#fef08a', 0.94, false);
    const bounceRings = [];
    const brGeo = new THREE.RingGeometry(0.65, 1.15, 22);
    brGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 3; i++) {
      const bm = new THREE.MeshBasicMaterial({ color: '#4ade80', transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false });
      const m = new THREE.Mesh(brGeo, bm);
      m.visible = false;
      root.add(m);
      bounceRings.push({ mesh: m, mat: bm, timer: 0 });
    }
    let bounceRingCursor = 0;

    // 11. ゆらゆらファントムバブル
    const bubbleHead = buildBubbleHead();
    const bubbleRibbon = createDynamicRibbon(MAX_TRAIL_PTS, '#67e8f9', 0.54, false);
    const BUBBLE_TRAIL_COUNT = 18;
    const bubbleTrailInst = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.28, 8, 6),
      new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.72, depthWrite: false }),
      BUBBLE_TRAIL_COUNT
    );
    bubbleTrailInst.frustumCulled = false;
    bubbleTrailInst.visible = false;
    const bubbleCols = ['#67e8f9', '#f472b6', '#c4b5fd', '#fef08a', '#a5f3fc'];
    for (let i = 0; i < BUBBLE_TRAIL_COUNT; i++) {
      bubbleTrailInst.setColorAt(i, _instCol.set(bubbleCols[i % bubbleCols.length]));
    }
    if (bubbleTrailInst.instanceColor) bubbleTrailInst.instanceColor.needsUpdate = true;

    // 12. マッハソニック
    const sonicHead = buildSonicHead();
    const sonicOuter = createDynamicRibbon(MAX_TRAIL_PTS, '#06b6d4', 0.90, false);
    const sonicCore = createDynamicRibbon(MAX_TRAIL_PTS, '#ffffff', 0.98, false);
    const SONIC_RING_COUNT = 8;
    const sonicRingInst = new THREE.InstancedMesh(
      new THREE.TorusGeometry(1.15, 0.08, 6, 18),
      new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.78, depthWrite: false }),
      SONIC_RING_COUNT
    );
    sonicRingInst.frustumCulled = false;
    sonicRingInst.visible = false;
    for (let i = 0; i < SONIC_RING_COUNT; i++) {
      sonicRingInst.setColorAt(i, _instCol.set(i % 2 === 0 ? '#ffffff' : '#22d3ee'));
    }
    if (sonicRingInst.instanceColor) sonicRingInst.instanceColor.needsUpdate = true;

    // 13. トルネードブーメラン
    const boomerangHead = buildBoomerangHead();
    const boomerangOuter = createDynamicRibbon(MAX_TRAIL_PTS, '#f59e0b', 0.90, false);
    const boomerangInner = createDynamicRibbon(MAX_TRAIL_PTS, '#38bdf8', 0.86, false);

    // 14. シャドウトリプル
    const tripleHead = buildTripleHead();
    const tripleMainRibbon = createDynamicRibbon(MAX_TRAIL_PTS, '#9333ea', 0.88, false);
    const tripleLeftRibbon = createDynamicRibbon(MAX_TRAIL_PTS, '#ec4899', 0.78, false);
    const tripleRightRibbon = createDynamicRibbon(MAX_TRAIL_PTS, '#6366f1', 0.78, false);
    const tripleMergeMat = new THREE.MeshBasicMaterial({ color: '#f0abfc', transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false });
    const tripleMergeRing = new THREE.Mesh(new THREE.RingGeometry(0.95, 1.55, 24), tripleMergeMat);
    tripleMergeRing.visible = false;
    let tripleMergeTimer = 0;
    let tripleSpread = 0;

    root.add(
      dragonHead.group, dragonBody.group, dragonRibbon.mesh,
      tigerHead.group, tigerBody.group, tigerRibbon.mesh,
      thunderHead.group, thunderOuter.mesh, thunderCore.mesh, thunderSub.mesh,
      rainbowHead.group,
      meteorHead.group, meteorOuter.mesh, meteorInner.mesh, apexRing,
      hurricaneHead.group, hurricaneBlack.mesh, hurricaneViolet.mesh,
      crimsonHead.group, crimsonOuter.mesh, crimsonCore.mesh, crimsonClaw.root,
      iceHead.group, iceOuter.mesh, iceCore.mesh, iceShardInst,
      warpHead.group, warpRibbon.mesh,
      boundHead.group, boundOuter.mesh, boundCore.mesh,
      bubbleHead.group, bubbleRibbon.mesh, bubbleTrailInst,
      sonicHead.group, sonicOuter.mesh, sonicCore.mesh, sonicRingInst,
      boomerangHead.group, boomerangOuter.mesh, boomerangInner.mesh,
      tripleHead.group, tripleHead.cloneL.group, tripleHead.cloneR.group,
      tripleMainRibbon.mesh, tripleLeftRibbon.mesh, tripleRightRibbon.mesh, tripleMergeRing
    );
    rainbowBands.forEach((b) => root.add(b.mesh));

    // 軌跡リングバッファ（事前確保）
    const trailPts = new Array(MAX_TRAIL_PTS);
    for (let i = 0; i < MAX_TRAIL_PTS; i++) {
      trailPts[i] = { x: 0, y: 0, z: 0 };
    }
    let trailCount = 0;
    let activeId = null;
    let headOnlyMode = false; // カットイン・GKブルブル対決中はヘッドオーラのみ表示
    let clockTime = 0;
    const lastDir = new THREE.Vector3(0, 0, -1);
    const tmpRight = new THREE.Vector3();
    const tmpUp = new THREE.Vector3(0, 1, 0);

    function hideAllEffects() {
      dragonHead.group.visible = false;
      dragonBody.group.visible = false;
      dragonRibbon.clear();

      tigerHead.group.visible = false;
      tigerBody.group.visible = false;
      tigerRibbon.clear();

      thunderHead.group.visible = false;
      thunderOuter.clear();
      thunderCore.clear();
      thunderSub.clear();

      rainbowHead.group.visible = false;
      rainbowBands.forEach((b) => b.clear());
      rainbowStarInst.visible = false;

      meteorHead.group.visible = false;
      meteorOuter.clear();
      meteorInner.clear();
      meteorEmberInst.visible = false;
      apexRing.visible = false;

      hurricaneHead.group.visible = false;
      hurricaneBlack.clear();
      hurricaneViolet.clear();
      hurricaneRingInst.visible = false;

      crimsonHead.group.visible = false;
      crimsonOuter.clear();
      crimsonCore.clear();

      iceHead.group.visible = false;
      iceHead.freezeCube.visible = false;
      iceOuter.clear();
      iceCore.clear();
      iceShardInst.visible = false;

      warpHead.group.visible = false;
      warpRibbon.clear();
      warpPortals.forEach((wp) => { wp.group.visible = false; wp.timer = 0; });

      boundHead.group.visible = false;
      boundOuter.clear();
      boundCore.clear();
      bounceRings.forEach((br) => { br.mesh.visible = false; br.timer = 0; });

      bubbleHead.group.visible = false;
      bubbleRibbon.clear();
      bubbleTrailInst.visible = false;

      sonicHead.group.visible = false;
      sonicOuter.clear();
      sonicCore.clear();
      sonicRingInst.visible = false;

      boomerangHead.group.visible = false;
      boomerangOuter.clear();
      boomerangInner.clear();

      tripleHead.group.visible = false;
      tripleHead.cloneL.group.visible = false;
      tripleHead.cloneR.group.visible = false;
      tripleMainRibbon.clear();
      tripleLeftRibbon.clear();
      tripleRightRibbon.clear();
      tripleMergeRing.visible = false;
    }

    function pushTrailPoint(x, y, z) {
      if (trailCount > 0) {
        const last = trailPts[trailCount - 1];
        const dx = x - last.x;
        const dy = y - last.y;
        const dz = z - last.z;
        const dSq = dx * dx + dy * dy + dz * dz;
        if (dSq < 0.04) return; // 極小移動は間引いて滑らかな軌跡を維持
        lastDir.set(dx, dy, dz).normalize();
      }
      if (trailCount < MAX_TRAIL_PTS) {
        trailPts[trailCount].x = x;
        trailPts[trailCount].y = y;
        trailPts[trailCount].z = z;
        trailCount++;
      } else {
        // 1つ前へ詰める（56要素なので超軽量・GCゼロ）
        for (let i = 0; i < MAX_TRAIL_PTS - 1; i++) {
          trailPts[i].x = trailPts[i + 1].x;
          trailPts[i].y = trailPts[i + 1].y;
          trailPts[i].z = trailPts[i + 1].z;
        }
        trailPts[MAX_TRAIL_PTS - 1].x = x;
        trailPts[MAX_TRAIL_PTS - 1].y = y;
        trailPts[MAX_TRAIL_PTS - 1].z = z;
      }
    }

    /** 龍・虎の体セグメントを軌跡に沿ってうねらせながら InstancedMesh で一括配置 */
    function updateBeastBodySegments(bodyObj, isTiger, tNow) {
      if (headOnlyMode || trailCount < 2) {
        bodyObj.group.visible = false;
        return;
      }
      bodyObj.group.visible = true;
      const segs = bodyObj.segs;
      const bodyInst = bodyObj.bodyInst;
      const spineInst = bodyObj.spineInst;
      const maxSpan = Math.min(trailCount - 1, 28);
      for (let i = 0; i < segs.length; i++) {
        const seg = segs[i];
        const frac = (i + 1) / (segs.length + 1);
        const fIdx = (trailCount - 1) - frac * maxSpan;
        if (fIdx < 0) {
          _instDummy.position.set(0, -100, 0);
          _instDummy.scale.setScalar(0);
          _instDummy.updateMatrix();
          bodyInst.setMatrixAt(i, _instDummy.matrix);
          if (seg.spineIdx >= 0) spineInst.setMatrixAt(seg.spineIdx, _instDummy.matrix);
          continue;
        }
        const i0 = Math.max(0, Math.floor(fIdx));
        const i1 = Math.min(trailCount - 1, i0 + 1);
        const a = fIdx - i0;
        const p0 = trailPts[i0];
        const p1 = trailPts[i1];
        const px = p0.x + (p1.x - p0.x) * a;
        const py = p0.y + (p1.y - p0.y) * a;
        const pz = p0.z + (p1.z - p0.z) * a;

        // 進行方向と直交するうねり（龍は大きくしなやかに、虎は力強く！）
        const dirX = p1.x - p0.x;
        const dirY = p1.y - p0.y;
        const dirZ = p1.z - p0.z;
        const len = Math.hypot(dirX, dirY, dirZ) || 1;
        tmpRight.set(-dirZ / len, 0, dirX / len);
        if (tmpRight.lengthSq() < 0.01) tmpRight.set(1, 0, 0);
        else tmpRight.normalize();

        const slitherAmp = (isTiger ? 0.16 : 0.34) * (0.25 + frac * 0.9);
        const wave = Math.sin(tNow * (isTiger ? 18 : 14) - i * 0.72) * slitherAmp;
        const waveY = Math.cos(tNow * 11 - i * 0.55) * (isTiger ? 0.08 : 0.16) * frac;

        const cx = px + tmpRight.x * wave;
        const cy = Math.max(0.32, py + waveY);
        const cz = pz + tmpRight.z * wave;
        const pulse = 1.0 + Math.sin(tNow * 22 - i * 0.8) * 0.12;
        const sc = seg.baseScale * pulse;

        _instDummy.position.set(cx, cy, cz);
        _instDummy.lookAt(cx + dirX, cy + dirY, cz + dirZ);
        _instQuat.copy(_instDummy.quaternion);
        _instDummy.scale.set(sc * 1.0, sc * 0.92, sc * 1.32);
        _instDummy.updateMatrix();
        bodyInst.setMatrixAt(i, _instDummy.matrix);

        if (seg.spineIdx >= 0) {
          _instSpineOff.set(0, 0.54 * sc, 0).applyQuaternion(_instQuat);
          _instDummy.position.set(cx + _instSpineOff.x, cy + _instSpineOff.y, cz + _instSpineOff.z);
          _instDummy.quaternion.copy(_instQuat).multiply(_instSpineTilt);
          _instDummy.scale.setScalar(sc);
          _instDummy.updateMatrix();
          spineInst.setMatrixAt(seg.spineIdx, _instDummy.matrix);
        }
      }
      bodyInst.instanceMatrix.needsUpdate = true;
      spineInst.instanceMatrix.needsUpdate = true;
    }

    return {
      root,

      /** ひっさつ演出開始（headOnly=true はカットイン／GK対決用） */
      start(shotId, initDir, headOnly = false) {
        hideAllEffects();
        activeId = shotId || 'dragon_fire';
        headOnlyMode = Boolean(headOnly);
        trailCount = 0;
        if (initDir && initDir.lengthSq() > 0.0001) {
          lastDir.copy(initDir).normalize();
        }
      },

      /** 飛行開始時にヘッドのみモードからフル軌跡モードへ切り替え */
      enableTrail(startPos, initDir) {
        headOnlyMode = false;
        trailCount = 0;
        if (initDir && initDir.lengthSq() > 0.0001) {
          lastDir.copy(initDir).normalize();
        }
        if (startPos) {
          pushTrailPoint(startPos.x, startPos.y, startPos.z);
        }
      },

      /** GKブルブル対決中は軌跡を隠してヘッドオーラだけをボール周囲で暴れさせる */
      setHeadOnly(headOnly, faceDir) {
        headOnlyMode = Boolean(headOnly);
        if (faceDir && faceDir.lengthSq() > 0.0001) {
          lastDir.copy(faceDir).normalize();
        }
        if (headOnlyMode) {
          trailCount = 0;
          dragonBody.group.visible = false;
          dragonRibbon.clear();
          tigerBody.group.visible = false;
          tigerRibbon.clear();
          thunderOuter.clear();
          thunderCore.clear();
          thunderSub.clear();
          rainbowBands.forEach((b) => b.clear());
          rainbowStarInst.visible = false;
          meteorOuter.clear();
          meteorInner.clear();
          meteorEmberInst.visible = false;
          hurricaneBlack.clear();
          hurricaneViolet.clear();
          hurricaneRingInst.visible = false;
          crimsonOuter.clear();
          crimsonCore.clear();
          iceHead.freezeCube.visible = false;
          iceOuter.clear();
          iceCore.clear();
          warpRibbon.clear();
          warpHidden = false;
          boundOuter.clear();
          boundCore.clear();
          bubbleRibbon.clear();
          bubbleTrailInst.visible = false;
          sonicOuter.clear();
          sonicCore.clear();
          sonicRingInst.visible = false;
          boomerangOuter.clear();
          boomerangInner.clear();
          tripleHead.cloneL.group.visible = false;
          tripleHead.cloneR.group.visible = false;
          tripleMainRibbon.clear();
          tripleLeftRibbon.clear();
          tripleRightRibbon.clear();
          tripleSpread = 0;
        }
      },

      /** 氷結ストップ状態（アイスフリーズ用）の氷ブロック表示切替 */
      setIceFrozen(frozen) {
        iceFrozen = Boolean(frozen);
        iceHead.freezeCube.visible = iceFrozen;
      },

      /** 氷砕け急発進時の氷片バースト発火（アイスフリーズ用） */
      triggerIceShatter(x, y, z) {
        iceFrozen = false;
        iceHead.freezeCube.visible = false;
        iceShardMat.opacity = 1;
        iceShardInst.visible = true;
        for (let i = 0; i < iceShards.length; i++) {
          const s = iceShards[i];
          const ang = (i / iceShards.length) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
          const spd = 4.5 + Math.random() * 6.5;
          s.x = x; s.y = y; s.z = z;
          s.vx = Math.cos(ang) * spd;
          s.vy = Math.sin(ang) * spd * 0.8 + 2.4;
          s.vz = (Math.random() - 0.5) * 5.0;
          s.rx = Math.random() * 3;
          s.ry = Math.random() * 3;
          s.maxLife = 0.65 + Math.random() * 0.25;
          s.life = s.maxLife;
        }
      },

      /** ワープ消失／出現の状態制御＆ワープポータルリング発火（ファントムワープ用） */
      setWarpHidden(hidden) {
        warpHidden = Boolean(hidden);
        if (warpHidden) {
          warpHead.group.visible = false;
          trailCount = 0;
          warpRibbon.clear();
        }
      },

      triggerWarpPortal(x, y, z, camera) {
        const wp = warpPortals[warpPortalCursor++ % warpPortals.length];
        wp.group.position.set(x, Math.max(0.9, y), z);
        if (camera) wp.group.lookAt(camera.position);
        wp.group.scale.setScalar(0.35);
        wp.outerMat.opacity = 0.96;
        wp.innerMat.opacity = 0.86;
        wp.group.visible = true;
        wp.timer = 0.46;
      },

      /** 軌跡バッファのみリセット（ワープ出現時など直前位置と線で繋がらないようにする） */
      resetTrail(startPos) {
        trailCount = 0;
        if (startPos) pushTrailPoint(startPos.x, startPos.y, startPos.z);
      },

      /** 地面バウンド衝撃リング発火（ジャンピングバウンド用） */
      triggerBounceRing(x, z) {
        const br = bounceRings[bounceRingCursor++ % bounceRings.length];
        br.mesh.position.set(x, 0.08, z);
        br.mesh.scale.setScalar(0.45);
        br.mat.opacity = 0.95;
        br.mesh.visible = true;
        br.timer = 0.48;
      },

      /** 分身2球の横展開幅更新＆合体フラッシュ発火（シャドウトリプル用） */
      setTripleSpread(spreadMeters) {
        tripleSpread = Math.max(0, spreadMeters || 0);
      },

      triggerTripleMerge(x, y, z, camera) {
        tripleSpread = 0;
        tripleMergeRing.position.set(x, Math.max(1.0, y), z);
        if (camera) tripleMergeRing.lookAt(camera.position);
        tripleMergeRing.scale.setScalar(0.45);
        tripleMergeMat.opacity = 0.96;
        tripleMergeRing.visible = true;
        tripleMergeTimer = 0.48;
      },

      /** ゴール手前の巨大爪ひっかきエフェクト発火（クリムゾンファング専用） */
      triggerCrimsonClaw(x, y, z, outSign) {
        crimsonClaw.trigger(x, y, z, outSign);
      },

      /** 隕石の上空頂点フラッシュ発火（ギャラクシーメテオ専用） */
      triggerMeteorApex(x, y, z, camera) {
        apexRing.position.set(x, y, z);
        if (camera) apexRing.lookAt(camera.position);
        apexRing.scale.setScalar(0.5);
        apexRingMat.opacity = 0.95;
        apexRing.visible = true;
        apexRingTimer = 0.55;
      },

      /** 全エフェクトを即時停止・消去 */
      clear() {
        activeId = null;
        headOnlyMode = false;
        trailCount = 0;
        apexRingTimer = 0;
        iceFrozen = false;
        warpHidden = false;
        tripleMergeTimer = 0;
        tripleSpread = 0;
        for (let i = 0; i < iceShards.length; i++) iceShards[i].life = 0;
        hideAllEffects();
        crimsonClaw.reset();
      },

      /** 爪エフェクト単体リセット（リプレイ開始時など） */
      resetClaw() {
        crimsonClaw.reset();
      },

      getActiveId() {
        return activeId;
      },

      /** 毎フレーム更新（通常プレイ・カットイン・GK対決・スローリプレイすべて共通利用） */
      update(dt, ballPos, camera, overrideDir) {
        clockTime += dt;
        crimsonClaw.update(dt);

        if (apexRingTimer > 0) {
          apexRingTimer = Math.max(0, apexRingTimer - dt);
          const ap = 1 - apexRingTimer / 0.55;
          apexRing.scale.setScalar(0.6 + ap * 3.8);
          apexRingMat.opacity = (1 - ap) * 0.92;
          if (camera) apexRing.lookAt(camera.position);
          if (apexRingTimer <= 0) apexRing.visible = false;
        }

        // 氷片バースト（アイスフリーズ用 InstancedMesh）
        if (iceShardInst.visible) {
          let anyAlive = false;
          for (let i = 0; i < iceShards.length; i++) {
            const s = iceShards[i];
            if (s.life > 0) {
              s.life -= dt;
              if (s.life > 0) {
                anyAlive = true;
                s.vy -= 11.5 * dt;
                s.x += s.vx * dt;
                s.y = Math.max(0.1, s.y + s.vy * dt);
                s.z += s.vz * dt;
                s.rx += dt * 11;
                s.ry += dt * 13;
                _instDummy.position.set(s.x, s.y, s.z);
                _instDummy.rotation.set(s.rx, s.ry, 0);
                _instDummy.scale.setScalar(Math.min(1, (s.life / s.maxLife) * 1.4));
                _instDummy.updateMatrix();
                iceShardInst.setMatrixAt(i, _instDummy.matrix);
                continue;
              }
            }
            _instDummy.position.set(0, -100, 0);
            _instDummy.scale.setScalar(0);
            _instDummy.updateMatrix();
            iceShardInst.setMatrixAt(i, _instDummy.matrix);
          }
          iceShardInst.instanceMatrix.needsUpdate = true;
          if (!anyAlive) iceShardInst.visible = false;
        }

        // ワープポータルリング（ファントムワープ用）
        for (let i = 0; i < warpPortals.length; i++) {
          const wp = warpPortals[i];
          if (wp.timer > 0) {
            wp.timer = Math.max(0, wp.timer - dt);
            const p = 1 - wp.timer / 0.46;
            wp.group.scale.setScalar(0.35 + Math.sin(p * Math.PI) * 1.65);
            wp.group.rotation.z += dt * 12;
            wp.outerMat.opacity = (1 - p) * 0.96;
            wp.innerMat.opacity = (1 - p) * 0.85;
            if (camera) wp.group.lookAt(camera.position);
            if (wp.timer <= 0) wp.group.visible = false;
          }
        }

        // 地面バウンド衝撃リング（ジャンピングバウンド用）
        for (let i = 0; i < bounceRings.length; i++) {
          const br = bounceRings[i];
          if (br.timer > 0) {
            br.timer = Math.max(0, br.timer - dt);
            const p = 1 - br.timer / 0.48;
            br.mesh.scale.setScalar(0.45 + p * 2.8);
            br.mat.opacity = (1 - p) * 0.92;
            if (br.timer <= 0) br.mesh.visible = false;
          }
        }

        // 分身合体フラッシュリング（シャドウトリプル用）
        if (tripleMergeTimer > 0) {
          tripleMergeTimer = Math.max(0, tripleMergeTimer - dt);
          const mp = 1 - tripleMergeTimer / 0.48;
          tripleMergeRing.scale.setScalar(0.45 + mp * 3.4);
          tripleMergeMat.opacity = (1 - mp) * 0.96;
          if (camera) tripleMergeRing.lookAt(camera.position);
          if (tripleMergeTimer <= 0) tripleMergeRing.visible = false;
        }

        if (!activeId || !ballPos) return;

        if (overrideDir && overrideDir.lengthSq() > 0.0001) {
          lastDir.copy(overrideDir).normalize();
        }
        if (!headOnlyMode && !(activeId === 'phantom_warp' && warpHidden)) {
          pushTrailPoint(ballPos.x, ballPos.y, ballPos.z);
        }

        const bx = ballPos.x;
        const by = ballPos.y;
        const bz = ballPos.z;
        const lx = bx + lastDir.x * 2.0;
        const ly = by + lastDir.y * 2.0;
        const lz = bz + lastDir.z * 2.0;

        if (activeId === 'dragon_fire') {
          dragonHead.group.visible = true;
          dragonHead.group.position.set(bx, by, bz);
          dragonHead.group.lookAt(lx, ly, lz);
          dragonHead.lowerJaw.rotation.x = 0.24 + Math.sin(clockTime * 28) * 0.14;
          dragonHead.coreAura.scale.setScalar(0.95 + Math.sin(clockTime * 36) * 0.16);
          dragonHead.maneGroup.scale.set(1, 1, 0.92 + Math.sin(clockTime * 30) * 0.18);
          updateBeastBodySegments(dragonBody, false, clockTime);
          if (!headOnlyMode) {
            dragonRibbon.update(trailPts, trailCount, { halfW: 0.42, camera, time: clockTime, taperTail: 0.12, taperHead: 0.95 });
          }
          return;
        }

        if (activeId === 'blaze_tiger') {
          tigerHead.group.visible = true;
          tigerHead.group.position.set(bx, by, bz);
          tigerHead.group.lookAt(lx, ly, lz);
          tigerHead.lowerJaw.rotation.x = 0.22 + Math.sin(clockTime * 32) * 0.15;
          tigerHead.coreAura.scale.setScalar(0.96 + Math.cos(clockTime * 34) * 0.15);
          tigerHead.maneGroup.scale.setScalar(0.96 + Math.sin(clockTime * 28) * 0.12);
          updateBeastBodySegments(tigerBody, true, clockTime);
          if (!headOnlyMode) {
            tigerRibbon.update(trailPts, trailCount, { halfW: 0.38, camera, time: clockTime, taperTail: 0.10, taperHead: 0.92 });
          }
          return;
        }

        if (activeId === 'thunder_bolt') {
          thunderHead.group.visible = true;
          thunderHead.group.position.set(bx, by, bz);
          thunderHead.core.scale.setScalar(0.9 + Math.sin(clockTime * 64) * 0.2);
          thunderHead.outer.scale.setScalar(1.0 + Math.cos(clockTime * 52) * 0.22);
          for (let i = 0; i < thunderHead.rings.length; i++) {
            const r = thunderHead.rings[i];
            r.rotation.set(
              clockTime * (16 + i * 7) + i,
              clockTime * (21 - i * 5) + i * 2,
              clockTime * (14 + i * 9)
            );
          }
          // 放電スパイクがバチバチとランダム角度へ跳ねる
          const step = Math.floor(clockTime * 24);
          for (let i = 0; i < thunderHead.spikes.length; i++) {
            const sp = thunderHead.spikes[i];
            const h1 = Math.sin(step * 17.3 + i * 9.7);
            const h2 = Math.cos(step * 23.1 + i * 13.3);
            const h3 = Math.sin(step * 11.9 - i * 7.1);
            const l = Math.hypot(h1, h2, h3) || 1;
            const nx = h1 / l, ny = h2 / l, nz = h3 / l;
            sp.position.set(nx * 0.72, ny * 0.72, nz * 0.72);
            sp.lookAt(bx + nx * 3, by + ny * 3, bz + nz * 3);
            sp.rotateX(Math.PI / 2);
            sp.scale.setScalar(0.65 + (Math.abs(h1) * 0.75));
          }
          if (!headOnlyMode) {
            thunderOuter.update(trailPts, trailCount, { halfW: 0.56, camera, jitterAmp: 0.26, time: clockTime, taperTail: 0.25, taperHead: 1.0 });
            thunderCore.update(trailPts, trailCount, { halfW: 0.22, camera, jitterAmp: 0.16, time: clockTime * 1.2, taperTail: 0.18, taperHead: 1.0 });
            thunderSub.update(trailPts, trailCount, { halfW: 0.14, camera, jitterAmp: 0.52, time: clockTime * 1.5, taperTail: 0.15, taperHead: 0.85 });
          }
          return;
        }

        if (activeId === 'miracle_rainbow') {
          rainbowHead.group.visible = true;
          rainbowHead.group.position.set(bx, by, bz);
          rainbowHead.halo.scale.setScalar(1.0 + Math.sin(clockTime * 18) * 0.14);
          for (let i = 0; i < rainbowHead.orbitStars.length; i++) {
            const os = rainbowHead.orbitStars[i];
            const ang = clockTime * 7.5 + os.phase;
            os.mesh.position.set(
              Math.cos(ang) * os.radius,
              Math.sin(ang * 1.3 + os.tilt) * os.radius * 0.78,
              Math.sin(ang) * os.radius
            );
            os.mesh.rotation.set(clockTime * 6, clockTime * 8, 0);
            os.mesh.scale.setScalar(0.75 + Math.abs(Math.sin(clockTime * 14 + i)) * 0.65);
          }
          if (!headOnlyMode) {
            // 7色の虹アーチリボン（カメラに対して常に幅広に7色が並列表示されるビルボード7層虹！）
            for (let b = 0; b < rainbowBands.length; b++) {
              const offset = (b - 3) * 0.27;
              const stackY = (3 - b) * 0.08;
              rainbowBands[b].update(trailPts, trailCount, {
                halfW: 0.145,
                camera,
                sideOffset: offset,
                verticalStackY: stackY,
                time: clockTime,
                taperTail: 0.55,
                taperHead: 1.0
              });
            }
            // 虹に沿ってキラキラ星を散りばめる（1 InstancedMesh 更新）
            if (trailCount < 3) {
              rainbowStarInst.visible = false;
            } else {
              for (let i = 0; i < RAINBOW_STAR_COUNT; i++) {
                const idx = Math.floor((i / RAINBOW_STAR_COUNT) * (trailCount - 1));
                if (idx >= trailCount - 1) {
                  _instDummy.position.set(0, -100, 0);
                  _instDummy.scale.setScalar(0);
                  _instDummy.updateMatrix();
                  rainbowStarInst.setMatrixAt(i, _instDummy.matrix);
                  continue;
                }
                const pt = trailPts[idx];
                const ox = Math.sin(i * 5.7 + clockTime * 4) * 0.55;
                const oy = Math.cos(i * 4.3 + clockTime * 5) * 0.78;
                _instDummy.position.set(pt.x + ox, Math.max(0.4, pt.y + oy), pt.z);
                _instDummy.rotation.set(clockTime * 5 + i, clockTime * 7, 0);
                const tw = 0.55 + Math.abs(Math.sin(clockTime * 12 + i * 1.7)) * 0.85;
                _instDummy.scale.setScalar(tw);
                _instDummy.updateMatrix();
                rainbowStarInst.setMatrixAt(i, _instDummy.matrix);
              }
              rainbowStarInst.instanceMatrix.needsUpdate = true;
              rainbowStarInst.visible = true;
            }
          }
          return;
        }

        if (activeId === 'galaxy_meteor') {
          meteorHead.group.visible = true;
          meteorHead.group.position.set(bx, by, bz);
          meteorHead.group.lookAt(lx, ly, lz);
          meteorHead.rock.rotation.x += dt * 11;
          meteorHead.rock.rotation.y += dt * 15;
          meteorHead.magma.rotation.y -= dt * 12;
          meteorHead.magma.scale.setScalar(0.96 + Math.sin(clockTime * 28) * 0.12);
          // 降下中（lastDir.y < -0.1）は大気圏突入フレアを大きく燃え上がらせる！
          const diveBoost = lastDir.y < -0.05 ? 1.35 : 0.82;
          meteorHead.heatCone.scale.set(diveBoost, diveBoost, diveBoost + Math.sin(clockTime * 34) * 0.15);
          meteorHead.cosmicRing.rotation.set(clockTime * 8, clockTime * 10, 0);
          if (!headOnlyMode) {
            meteorOuter.update(trailPts, trailCount, { halfW: 0.78, camera, time: clockTime, taperTail: 0.12, taperHead: 1.05 });
            meteorInner.update(trailPts, trailCount, { halfW: 0.36, camera, time: clockTime, taperTail: 0.08, taperHead: 0.92 });
            if (trailCount < 3) {
              meteorEmberInst.visible = false;
            } else {
              for (let i = 0; i < METEOR_EMBER_COUNT; i++) {
                const idx = Math.floor((i / METEOR_EMBER_COUNT) * (trailCount - 1));
                if (idx >= trailCount - 1) {
                  _instDummy.position.set(0, -100, 0);
                  _instDummy.scale.setScalar(0);
                  _instDummy.updateMatrix();
                  meteorEmberInst.setMatrixAt(i, _instDummy.matrix);
                  continue;
                }
                const pt = trailPts[idx];
                const spread = (1 - idx / Math.max(1, trailCount - 1)) * 1.35 + 0.25;
                _instDummy.position.set(
                  pt.x + Math.sin(i * 9.1 + clockTime * 6) * spread,
                  Math.max(0.35, pt.y + Math.cos(i * 7.3 + clockTime * 5) * spread),
                  pt.z + Math.sin(i * 5.3) * 0.4
                );
                _instDummy.rotation.set(clockTime * 8 + i, clockTime * 6, 0);
                _instDummy.scale.setScalar(0.5 + (idx / Math.max(1, trailCount - 1)) * 0.85);
                _instDummy.updateMatrix();
                meteorEmberInst.setMatrixAt(i, _instDummy.matrix);
              }
              meteorEmberInst.instanceMatrix.needsUpdate = true;
              meteorEmberInst.visible = true;
            }
          }
          return;
        }

        if (activeId === 'dark_hurricane') {
          hurricaneHead.group.visible = true;
          hurricaneHead.group.position.set(bx, by, bz);
          hurricaneHead.darkCore.scale.setScalar(0.94 + Math.sin(clockTime * 26) * 0.14);
          for (let i = 0; i < hurricaneHead.rings.length; i++) {
            const r = hurricaneHead.rings[i];
            r.mesh.rotation.x += dt * r.spdX;
            r.mesh.rotation.y += dt * r.spdY;
            r.mesh.rotation.z += dt * r.spdZ;
          }
          for (let i = 0; i < hurricaneHead.blades.length; i++) {
            const b = hurricaneHead.blades[i];
            const ang = clockTime * 16 + b.phase;
            b.mesh.position.set(Math.cos(ang) * 1.05, Math.sin(ang * 0.7) * 0.55, Math.sin(ang) * 1.05);
            b.mesh.lookAt(bx, by, bz);
          }
          if (!headOnlyMode) {
            hurricaneBlack.update(trailPts, trailCount, {
              halfW: 0.62, camera, spiralOffset: 0.45, spiralPhase: 0, time: clockTime, taperTail: 0.18, taperHead: 1.0
            });
            hurricaneViolet.update(trailPts, trailCount, {
              halfW: 0.26, camera, spiralOffset: 0.52, spiralPhase: Math.PI, time: clockTime, taperTail: 0.15, taperHead: 0.92
            });
            // 螺旋の軌跡に沿って回転する黒い風リングを配置（1 InstancedMesh 更新）
            if (trailCount < 4) {
              hurricaneRingInst.visible = false;
            } else {
              for (let i = 0; i < HURRICANE_RING_COUNT; i++) {
                const idx = Math.floor(((i + 1) / (HURRICANE_RING_COUNT + 1)) * (trailCount - 1));
                if (idx >= trailCount - 1) {
                  _instDummy.position.set(0, -100, 0);
                  _instDummy.scale.setScalar(0);
                  _instDummy.updateMatrix();
                  hurricaneRingInst.setMatrixAt(i, _instDummy.matrix);
                  continue;
                }
                const pt = trailPts[idx];
                const next = trailPts[Math.min(trailCount - 1, idx + 1)];
                _instDummy.position.set(pt.x, pt.y, pt.z);
                _instDummy.lookAt(next.x, next.y, next.z);
                _instDummy.rotateZ(clockTime * 18 + i);
                const frac = idx / Math.max(1, trailCount - 1);
                _instDummy.scale.setScalar(0.55 + (1 - frac) * 0.85);
                _instDummy.updateMatrix();
                hurricaneRingInst.setMatrixAt(i, _instDummy.matrix);
              }
              hurricaneRingInst.instanceMatrix.needsUpdate = true;
              hurricaneRingInst.visible = true;
            }
          }
          return;
        }

        if (activeId === 'crimson_fang') {
          crimsonHead.group.visible = true;
          crimsonHead.group.position.set(bx, by, bz);
          crimsonHead.core.scale.setScalar(0.95 + Math.sin(clockTime * 34) * 0.15);
          crimsonHead.glow.scale.setScalar(1.0 + Math.cos(clockTime * 28) * 0.18);
          crimsonHead.ring1.rotation.set(clockTime * 14, clockTime * 11, 0);
          crimsonHead.ring2.rotation.set(-clockTime * 12, clockTime * 16, clockTime * 9);
          if (!headOnlyMode) {
            crimsonOuter.update(trailPts, trailCount, { halfW: 0.58, camera, time: clockTime, taperTail: 0.14, taperHead: 1.0 });
            crimsonCore.update(trailPts, trailCount, { halfW: 0.22, camera, time: clockTime, taperTail: 0.10, taperHead: 0.95 });
          }
          return;
        }

        if (activeId === 'ice_freeze') {
          iceHead.group.visible = true;
          iceHead.group.position.set(bx, by, bz);
          iceHead.core.rotation.set(clockTime * 6, clockTime * 8, 0);
          iceHead.outerCrystal.rotation.set(-clockTime * 5, clockTime * 7, clockTime * 4);
          if (iceFrozen) {
            const vib = 1.0 + Math.sin(clockTime * 48) * 0.05;
            iceHead.freezeCube.scale.setScalar(vib);
            iceHead.freezeCube.rotation.set(0.22, clockTime * 1.4, 0.15);
          }
          if (!headOnlyMode) {
            iceOuter.update(trailPts, trailCount, { halfW: 0.56, camera, time: clockTime, taperTail: 0.15, taperHead: 0.98 });
            iceCore.update(trailPts, trailCount, { halfW: 0.22, camera, time: clockTime, taperTail: 0.12, taperHead: 0.95 });
          }
          return;
        }

        if (activeId === 'phantom_warp') {
          if (warpHidden) {
            warpHead.group.visible = false;
            return;
          }
          warpHead.group.visible = true;
          warpHead.group.position.set(bx, by, bz);
          warpHead.glow.scale.setScalar(0.95 + Math.sin(clockTime * 30) * 0.18);
          warpHead.ring1.rotation.set(clockTime * 12, clockTime * 16, 0);
          warpHead.ring2.rotation.set(-clockTime * 14, clockTime * 9, clockTime * 11);
          if (!headOnlyMode) {
            warpRibbon.update(trailPts, trailCount, { halfW: 0.50, camera, time: clockTime, taperTail: 0.10, taperHead: 0.96 });
          }
          return;
        }

        if (activeId === 'jumping_bound') {
          boundHead.group.visible = true;
          boundHead.group.position.set(bx, by, bz);
          const squash = by < 0.72 ? 1.28 : 0.94;
          const stretch = by < 0.72 ? 0.72 : 1.08;
          boundHead.group.scale.set(squash, stretch, squash);
          boundHead.coil1.rotation.z = clockTime * 14;
          boundHead.coil2.rotation.z = -clockTime * 18;
          if (!headOnlyMode) {
            boundOuter.update(trailPts, trailCount, { halfW: 0.50, camera, time: clockTime, taperTail: 0.18, taperHead: 0.96 });
            boundCore.update(trailPts, trailCount, { halfW: 0.20, camera, time: clockTime, taperTail: 0.12, taperHead: 0.92 });
          }
          return;
        }

        if (activeId === 'phantom_bubble') {
          bubbleHead.group.visible = true;
          bubbleHead.group.position.set(bx, by, bz);
          const wx = 1.0 + Math.sin(clockTime * 11) * 0.12;
          const wy = 1.0 + Math.cos(clockTime * 11) * 0.12;
          bubbleHead.shell.scale.set(wx, wy, 1.0 + Math.sin(clockTime * 9) * 0.08);
          bubbleHead.ring1.rotation.set(clockTime * 4.5, clockTime * 6.0, 0);
          bubbleHead.ring2.rotation.set(-clockTime * 5.2, clockTime * 3.8, clockTime * 4.0);
          if (!headOnlyMode) {
            bubbleRibbon.update(trailPts, trailCount, { halfW: 0.68, camera, time: clockTime, taperTail: 0.35, taperHead: 0.92 });
            if (trailCount < 3) {
              bubbleTrailInst.visible = false;
            } else {
              for (let i = 0; i < BUBBLE_TRAIL_COUNT; i++) {
                const idx = Math.floor((i / BUBBLE_TRAIL_COUNT) * (trailCount - 1));
                if (idx >= trailCount - 1) {
                  _instDummy.position.set(0, -100, 0);
                  _instDummy.scale.setScalar(0);
                  _instDummy.updateMatrix();
                  bubbleTrailInst.setMatrixAt(i, _instDummy.matrix);
                  continue;
                }
                const pt = trailPts[idx];
                const ox = Math.sin(i * 4.7 + clockTime * 3.2) * 0.85;
                const oy = Math.cos(i * 3.9 + clockTime * 2.8) * 0.65 + 0.25;
                _instDummy.position.set(pt.x + ox, Math.max(0.35, pt.y + oy), pt.z);
                _instDummy.rotation.set(0, 0, 0);
                _instDummy.scale.setScalar(0.55 + Math.abs(Math.sin(clockTime * 5 + i)) * 0.72);
                _instDummy.updateMatrix();
                bubbleTrailInst.setMatrixAt(i, _instDummy.matrix);
              }
              bubbleTrailInst.instanceMatrix.needsUpdate = true;
              bubbleTrailInst.visible = true;
            }
          }
          return;
        }

        if (activeId === 'mach_sonic') {
          sonicHead.group.visible = true;
          sonicHead.group.position.set(bx, by, bz);
          sonicHead.group.lookAt(lx, ly, lz);
          const pulse = 1.0 + Math.sin(clockTime * 44) * 0.12;
          sonicHead.nose.scale.set(pulse, pulse, 1.05);
          sonicHead.cone2.scale.set(1.0 + Math.cos(clockTime * 36) * 0.14, 1.0 + Math.cos(clockTime * 36) * 0.14, 1);
          if (!headOnlyMode) {
            sonicOuter.update(trailPts, trailCount, { halfW: 0.68, camera, time: clockTime, taperTail: 0.08, taperHead: 1.05 });
            sonicCore.update(trailPts, trailCount, { halfW: 0.28, camera, time: clockTime, taperTail: 0.05, taperHead: 1.0 });
            if (trailCount < 4) {
              sonicRingInst.visible = false;
            } else {
              for (let i = 0; i < SONIC_RING_COUNT; i++) {
                const idx = Math.floor(((i + 1) / (SONIC_RING_COUNT + 1)) * (trailCount - 1));
                if (idx >= trailCount - 1) {
                  _instDummy.position.set(0, -100, 0);
                  _instDummy.scale.setScalar(0);
                  _instDummy.updateMatrix();
                  sonicRingInst.setMatrixAt(i, _instDummy.matrix);
                  continue;
                }
                const pt = trailPts[idx];
                const next = trailPts[Math.min(trailCount - 1, idx + 1)];
                _instDummy.position.set(pt.x, pt.y, pt.z);
                _instDummy.lookAt(next.x, next.y, next.z);
                const frac = idx / Math.max(1, trailCount - 1);
                _instDummy.scale.setScalar(0.55 + (1 - frac) * 0.95);
                _instDummy.updateMatrix();
                sonicRingInst.setMatrixAt(i, _instDummy.matrix);
              }
              sonicRingInst.instanceMatrix.needsUpdate = true;
              sonicRingInst.visible = true;
            }
          }
          return;
        }

        if (activeId === 'tornado_boomerang') {
          boomerangHead.group.visible = true;
          boomerangHead.group.position.set(bx, by, bz);
          boomerangHead.spinGroup.rotation.y += dt * 26;
          boomerangHead.spinGroup.rotation.z = Math.sin(clockTime * 10) * 0.28;
          if (!headOnlyMode) {
            boomerangOuter.update(trailPts, trailCount, { halfW: 0.64, camera, time: clockTime, taperTail: 0.14, taperHead: 1.02 });
            boomerangInner.update(trailPts, trailCount, { halfW: 0.24, camera, sideOffset: 0.34, time: clockTime, taperTail: 0.10, taperHead: 0.95 });
          }
          return;
        }

        if (activeId === 'shadow_triple') {
          tripleHead.group.visible = true;
          tripleHead.group.position.set(bx, by, bz);
          tripleHead.core.scale.setScalar(0.96 + Math.sin(clockTime * 30) * 0.14);
          tripleHead.ring.rotation.set(clockTime * 14, clockTime * 11, 0);
          if (!headOnlyMode && tripleSpread > 0.18) {
            tripleHead.cloneL.group.visible = true;
            tripleHead.cloneR.group.visible = true;
            tripleHead.cloneL.group.position.set(bx - tripleSpread, by + Math.sin(clockTime * 12) * 0.32, bz);
            tripleHead.cloneR.group.position.set(bx + tripleSpread, by - Math.sin(clockTime * 12) * 0.32, bz);
            tripleHead.cloneL.ring.rotation.set(clockTime * 16, -clockTime * 12, 0);
            tripleHead.cloneR.ring.rotation.set(-clockTime * 16, clockTime * 12, 0);
          } else {
            tripleHead.cloneL.group.visible = false;
            tripleHead.cloneR.group.visible = false;
          }
          if (!headOnlyMode) {
            tripleMainRibbon.update(trailPts, trailCount, { halfW: 0.46, camera, time: clockTime, taperTail: 0.12, taperHead: 0.98 });
            if (tripleSpread > 0.18) {
              tripleLeftRibbon.update(trailPts, trailCount, { halfW: 0.30, camera, sideOffset: -tripleSpread * 0.65, time: clockTime, taperTail: 0.08, taperHead: 0.90 });
              tripleRightRibbon.update(trailPts, trailCount, { halfW: 0.30, camera, sideOffset: tripleSpread * 0.65, time: clockTime, taperTail: 0.08, taperHead: 0.90 });
            } else {
              tripleLeftRibbon.clear();
              tripleRightRibbon.clear();
            }
          }
        }
      }
    };
  }

  SoccerGame.SpecialVFX = {
    createSpecialVFXSystem
  };
})(window);
