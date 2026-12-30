/**
 * ゴールシーン録画＆スローモーションリプレイ再生（別角度×2回・スキップ対応）
 * GCゼロのリングバッファ方式で直近約3.3秒間の全22選手＋ボールの動きを記録・補間再生する
 */
(function (root) {
  'use strict';

  const SoccerGame = (root.SoccerGame = root.SoccerGame || {});

  const SAMPLE_INTERVAL = 1 / 30; // 30fps でサンプリング
  const MAX_FRAMES = 105;         // 最大約3.5秒分保持
  const REPLAY_SPEED = 0.44;      // スローモーション倍率（0.44倍速）
  const REPLAY_SPAN_SEC = 2.45;   // 再生する直前の長さ（秒）
  const PLAYER_STRIDE = 18;       // 各選手の記録要素数（位置・体3軸・脚・腕3軸・腕スケール）
  const EXPR_LIST = ['normal', 'shoot', 'steal', 'shock', 'happy', 'angry'];

  class ReplaySystem {
    constructor(playerCount) {
      this.playerCount = playerCount;
      this.buffer = new Array(MAX_FRAMES);
      for (let i = 0; i < MAX_FRAMES; i++) {
        this.buffer[i] = {
          time: 0,
          ballX: 0, ballY: 0.36, ballZ: 0,
          ballRx: 0, ballRy: 0,
          specialKind: null,
          inClash: false,
          specialVfxMode: 0, // 0: 通常ボール（変化前）, 1: ひっさつヘッドのみ（GKブルブル中）, 2: ひっさつフル演出＋軌跡
          // 各選手の [x, z, rotY, bodyX, bodyY, bodyZ, bodyRx, bodyRy, bodyRz, leftLegX, rightLegX, lArmX, lArmY, lArmZ, rArmX, rArmY, rArmZ, armScaleY]
          pData: new Float32Array(playerCount * PLAYER_STRIDE),
          // 各選手の表情コード（EXPR_LIST のインデックス）
          pExpr: new Uint8Array(playerCount)
        };
      }
      this.head = 0;
      this.count = 0;
      this.sampleAccum = 0;
      this.recordedClock = 0;

      // 再生状態
      this.playing = false;
      this.passIndex = 0; // 0: 1回目（サイドローアングル）, 1: 2回目（ゴール裏アングル）
      this.clipFrames = [];
      this.playTime = 0;
      this.clipDuration = 0;
      this.goalZ = -44;
      this.goalX = 0;
      this.outSign = -1;
      this.specialId = null;
      this.impactTriggerZ = -46.08;
      this.triggeredImpact = false;
      this.firstFrame = true;
      this._camVec = new THREE.Vector3();
    }

    /** バッファを初期化（キックオフ時など） */
    clear() {
      this.head = 0;
      this.count = 0;
      this.sampleAccum = 0;
      this.recordedClock = 0;
    }

    /** 毎フレーム呼び出してリングバッファへ状態記録（force=true で即時1フレーム追加、inClash=true でGKブルブル中、specialVfxMode: 0通常/1ヘッドのみ/2フル演出） */
    record(dt, players, ballObj, force = false, inClash = false, specialVfxMode = 0) {
      if (this.playing) return;
      this.recordedClock += dt;
      this.sampleAccum += dt;
      if (!force && this.sampleAccum < SAMPLE_INTERVAL) return;
      if (!force) {
        this.sampleAccum -= SAMPLE_INTERVAL;
      } else {
        this.sampleAccum = 0;
      }

      const slot = this.buffer[this.head];
      slot.time = this.recordedClock;
      slot.ballX = ballObj.group.position.x;
      slot.ballY = ballObj.group.position.y;
      slot.ballZ = ballObj.group.position.z;
      slot.ballRx = ballObj.mesh.rotation.x;
      slot.ballRy = ballObj.mesh.rotation.y;
      slot.specialKind = (ballObj.specialPersistent || ballObj.specialTimer > 0) ? ballObj.specialKind : null;
      slot.inClash = Boolean(inClash);
      slot.specialVfxMode = specialVfxMode | 0;

      const arr = slot.pData;
      const exprArr = slot.pExpr;
      for (let i = 0; i < players.length; i++) {
        const ch = players[i].char;
        const base = i * PLAYER_STRIDE;
        arr[base]      = ch.root.position.x;
        arr[base + 1]  = ch.root.position.z;
        arr[base + 2]  = ch.root.rotation.y;
        arr[base + 3]  = ch.bodyRoot.position.x;
        arr[base + 4]  = ch.bodyRoot.position.y;
        arr[base + 5]  = ch.bodyRoot.position.z;
        arr[base + 6]  = ch.bodyRoot.rotation.x;
        arr[base + 7]  = ch.bodyRoot.rotation.y;
        arr[base + 8]  = ch.bodyRoot.rotation.z;
        arr[base + 9]  = ch.leftLeg.pivot.rotation.x;
        arr[base + 10] = ch.rightLeg.pivot.rotation.x;
        arr[base + 11] = ch.leftArm.rotation.x;
        arr[base + 12] = ch.leftArm.rotation.y;
        arr[base + 13] = ch.leftArm.rotation.z;
        arr[base + 14] = ch.rightArm.rotation.x;
        arr[base + 15] = ch.rightArm.rotation.y;
        arr[base + 16] = ch.rightArm.rotation.z;
        arr[base + 17] = ch.leftArm.scale.y || 1;
        const eIdx = EXPR_LIST.indexOf(players[i].exprMood || 'normal');
        exprArr[i] = eIdx >= 0 ? eIdx : 0;
      }

      this.head = (this.head + 1) % MAX_FRAMES;
      if (this.count < MAX_FRAMES) this.count++;
    }

    /**
     * リプレイ再生を開始（passIndex: 0 = 1回目、1 = 2回目）
     * triggerZ: ボールがネットへ接触するZ座標（指定された実座標到達の瞬間に impactNow を発火）
     * specialId: ひっさつ技ID（dark_hurricane のみ酔い防止のためボール非追従の固定カメラにする）
     */
    startPass(passIndex, goalX, goalZ, isSpecialBreakthrough = false, triggerZ = null, specialId = null) {
      this.passIndex = passIndex;
      this.goalX = goalX;
      this.goalZ = goalZ;
      this.outSign = goalZ < 0 ? -1 : 1;
      this.specialId = specialId || null;
      this.impactTriggerZ = (triggerZ !== null && triggerZ !== undefined)
        ? triggerZ
        : (goalZ + this.outSign * (isSpecialBreakthrough ? 2.08 : 1.4));
      this.triggeredImpact = false;

      // 初回のみリングバッファから時系列順にクリップを切り出す
      if (passIndex === 0 || this.clipFrames.length === 0) {
        const ordered = [];
        const startIdx = (this.head - this.count + MAX_FRAMES) % MAX_FRAMES;
        for (let i = 0; i < this.count; i++) {
          ordered.push(this.buffer[(startIdx + i) % MAX_FRAMES]);
        }
        if (ordered.length >= 2) {
          const endTime = ordered[ordered.length - 1].time;
          const minTime = endTime - REPLAY_SPAN_SEC;
          this.clipFrames = ordered.filter(f => f.time >= minTime);
          if (this.clipFrames.length < 2) this.clipFrames = ordered.slice(-Math.min(ordered.length, 30));
        } else {
          this.clipFrames = ordered;
        }
      }

      if (this.clipFrames.length < 2) {
        this.playing = false;
        return false;
      }

      this.playing = true;
      this.playTime = 0;
      this.firstFrame = true;
      const t0 = this.clipFrames[0].time;
      const t1 = this.clipFrames[this.clipFrames.length - 1].time;
      this.clipDuration = Math.max(0.8, t1 - t0);
      return true;
    }

    stop() {
      this.playing = false;
    }

    /**
     * スローモーション再生を1フレーム進め、全選手・ボール・カメラへ適用する
     * @returns {{ finished: boolean, progress: number, impactNow: boolean }}
     */
    update(dt, players, ballObj, camera, particles) {
      if (!this.playing || this.clipFrames.length < 2) {
        return { finished: true, progress: 1, impactNow: false };
      }

      this.playTime += dt * REPLAY_SPEED;
      const t0 = this.clipFrames[0].time;
      const targetTime = t0 + this.playTime;
      const progress = Math.min(1, this.playTime / this.clipDuration);

      // 二分探索代わりに線形探索（高々90要素なので超高速）
      let idx = 0;
      const last = this.clipFrames.length - 1;
      while (idx < last - 1 && this.clipFrames[idx + 1].time < targetTime) {
        idx++;
      }
      const fA = this.clipFrames[idx];
      const fB = this.clipFrames[Math.min(last, idx + 1)];
      const span = Math.max(0.0001, fB.time - fA.time);
      const alpha = Math.max(0, Math.min(1, (targetTime - fA.time) / span));

      // ボール補間反映（ワープ消失フレーム specialVfxMode===3 のときはボールを不可視再現）
      const bx = fA.ballX + (fB.ballX - fA.ballX) * alpha;
      const by = fA.ballY + (fB.ballY - fA.ballY) * alpha;
      const bz = fA.ballZ + (fB.ballZ - fA.ballZ) * alpha;
      const dirX = fB.ballX - fA.ballX;
      const dirY = fB.ballY - fA.ballY;
      const dirZ = fB.ballZ - fA.ballZ;
      ballObj.group.visible = ((fA.specialVfxMode | 0) !== 3);
      ballObj.setPosition(bx, by, bz);
      ballObj.mesh.rotation.x = fA.ballRx + (fB.ballRx - fA.ballRx) * alpha;
      ballObj.mesh.rotation.y = fA.ballRy + (fB.ballRy - fA.ballRy) * alpha;

      if (this.firstFrame) {
        ballObj.clearSpecialAura();
      }
      if (fA.specialKind) {
        if (!ballObj.specialPersistent && ballObj.specialTimer <= 0) {
          ballObj.setSpecialAura(fA.specialKind, 0.6);
        }
      } else if (!this.firstFrame && (ballObj.specialPersistent || ballObj.specialTimer > 0)) {
        ballObj.clearSpecialAura();
      }
      ballObj.update(dt * REPLAY_SPEED, targetTime, particles);

      // 22選手を補間反映（表情もフレーム通りに復元！）
      const aA = fA.pData;
      const aB = fB.pData;
      const exprSrc = alpha < 0.5 ? fA.pExpr : fB.pExpr;
      const setExpr = SoccerGame.MatchAssets && SoccerGame.MatchAssets.setCharacterExpression;
      for (let i = 0; i < players.length; i++) {
        const ch = players[i].char;
        const base = i * PLAYER_STRIDE;
        ch.root.position.x = aA[base] + (aB[base] - aA[base]) * alpha;
        ch.root.position.z = aA[base + 1] + (aB[base + 1] - aA[base + 1]) * alpha;

        // 角度の最短補間
        let dRot = aB[base + 2] - aA[base + 2];
        while (dRot > Math.PI) dRot -= Math.PI * 2;
        while (dRot < -Math.PI) dRot += Math.PI * 2;
        ch.root.rotation.y = aA[base + 2] + dRot * alpha;

        ch.bodyRoot.position.set(
          aA[base + 3] + (aB[base + 3] - aA[base + 3]) * alpha,
          aA[base + 4] + (aB[base + 4] - aA[base + 4]) * alpha,
          aA[base + 5] + (aB[base + 5] - aA[base + 5]) * alpha
        );
        ch.bodyRoot.rotation.set(
          aA[base + 6] + (aB[base + 6] - aA[base + 6]) * alpha,
          aA[base + 7] + (aB[base + 7] - aA[base + 7]) * alpha,
          aA[base + 8] + (aB[base + 8] - aA[base + 8]) * alpha
        );
        ch.headGroup.rotation.set(0, 0, 0);
        ch.leftLeg.pivot.rotation.x = aA[base + 9] + (aB[base + 9] - aA[base + 9]) * alpha;
        ch.rightLeg.pivot.rotation.x = aA[base + 10] + (aB[base + 10] - aA[base + 10]) * alpha;
        ch.leftArm.rotation.set(
          aA[base + 11] + (aB[base + 11] - aA[base + 11]) * alpha,
          aA[base + 12] + (aB[base + 12] - aA[base + 12]) * alpha,
          aA[base + 13] + (aB[base + 13] - aA[base + 13]) * alpha
        );
        ch.rightArm.rotation.set(
          aA[base + 14] + (aB[base + 14] - aA[base + 14]) * alpha,
          aA[base + 15] + (aB[base + 15] - aA[base + 15]) * alpha,
          aA[base + 16] + (aB[base + 16] - aA[base + 16]) * alpha
        );
        const armSY = aA[base + 17] + (aB[base + 17] - aA[base + 17]) * alpha;
        ch.leftArm.scale.set(1, armSY, 1);
        ch.rightArm.scale.set(1, armSY, 1);
        if (setExpr && exprSrc) {
          setExpr(ch, EXPR_LIST[exprSrc[i]] || 'normal');
        }
        Soccer3D.updateCharacterShadow(ch);
        if (SoccerGame.MatchAssets && SoccerGame.MatchAssets.applyCharacterSunShadow) {
          SoccerGame.MatchAssets.applyCharacterSunShadow(ch);
        }
      }
      if (SoccerGame.MatchAssets && SoccerGame.MatchAssets.applyBallSunShadow) {
        SoccerGame.MatchAssets.applyBallSunShadow(ballObj);
      }

      // 別角度カメラワーク（passIndex 0 と 1 でまったく違う迫力アングル！初フレームは即時カット切替）
      const sideSign = this.goalZ < 0 ? 1 : -1;
      if (this.specialId === 'dark_hurricane') {
        // ダークハリケーン砲リプレイ専用：螺旋ボールの動きで酔わないよう完全固定カメラ＆固定注視点！
        if (this.passIndex === 0) {
          // 角度1：斜め前方からの固定ワイド視点（螺旋アプローチからネット破壊まで画面内に広く収める）
          camera.position.set(22.5 * sideSign, 10.5, this.goalZ + sideSign * 22.0);
          camera.lookAt(this.goalX * 0.25, 2.0, this.goalZ + sideSign * 8.5);
        } else {
          // 角度2：ゴール裏からの完全固定視点（ネット越しに螺旋球が飛び込んでくる迫力を酔わずに鑑賞）
          camera.position.set(-3.4 * sideSign, 3.8, this.goalZ - sideSign * 10.6);
          camera.lookAt(this.goalX * 0.3, 1.8, this.goalZ + sideSign * 4.5);
        }
      } else if (this.passIndex === 0) {
        // 角度1：ゴール斜め横からのドラマチック・ローアングル追従
        const camX = 13.5 * sideSign + Math.sin(progress * 1.4) * 3.0;
        const camY = 4.6 + progress * 1.2;
        const camZ = this.goalZ + sideSign * (11.5 - progress * 4.5);
        this._camVec.set(camX, camY, camZ);
        if (this.firstFrame) camera.position.copy(this._camVec);
        else camera.position.lerp(this._camVec, Math.min(1, dt * 8));
        camera.lookAt(bx * 0.75, Math.max(1.2, by), bz * 0.8 + this.goalZ * 0.2);
      } else {
        // 角度2：ゴール裏（ネット越し）からボールが飛び込んでくる超迫力視点！
        // （ひっさつでネット突き破り後もカメラが反転せず、破れたネットと飛び抜けるボールを美しく収める）
        const camX = -5.8 * sideSign + progress * 7.8 * sideSign;
        const camY = 3.0 + progress * 1.4;
        const camZ = this.goalZ - sideSign * 8.6;
        this._camVec.set(camX, camY, camZ);
        if (this.firstFrame) camera.position.copy(this._camVec);
        else camera.position.lerp(this._camVec, Math.min(1, dt * 8));
        const rawLookZ = bz * 0.85 + this.goalZ * 0.15;
        const clampedLookZ = sideSign > 0
          ? Math.max(this.goalZ - 2.6, rawLookZ)
          : Math.min(this.goalZ + 2.6, rawLookZ);
        camera.lookAt(bx * 0.55, Math.max(1.2, by * 0.85 + 0.35), clampedLookZ);
      }
      this.firstFrame = false;

      // ボールの実座標がネット接触面（impactTriggerZ）へ到達した瞬間にインパクトを発火（固定進捗ズレを完全解消！）
      let impactNow = false;
      let impactX = bx;
      let impactY = by;
      const reachedNet = (bz - this.impactTriggerZ) * this.outSign >= 0;
      if (!this.triggeredImpact && (reachedNet || progress >= 0.99)) {
        this.triggeredImpact = true;
        impactNow = true;
        // 直前フレームとの線分補間でネット接触面の正確な (x, y) を求める
        if (reachedNet && Math.abs(fB.ballZ - fA.ballZ) > 0.0001) {
          const tHit = Math.max(0, Math.min(1, (this.impactTriggerZ - fA.ballZ) / (fB.ballZ - fA.ballZ)));
          impactX = fA.ballX + (fB.ballX - fA.ballX) * tHit;
          impactY = fA.ballY + (fB.ballY - fA.ballY) * tHit;
        }
      }

      const finished = this.playTime >= this.clipDuration + 0.35;
      if (finished) this.playing = false;
      return {
        finished, progress, impactNow, impactX, impactY, bx, by, bz, dirX, dirY, dirZ,
        inClash: Boolean(fA.inClash),
        specialVfxMode: fA.specialVfxMode | 0
      };
    }
  }

  SoccerGame.ReplaySystem = ReplaySystem;
})(window);
