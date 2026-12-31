/**
 * シュート・GKキャッチ＆スロー・ボール物理モジュール（MatchEngine プロトタイプ拡張）
 * 責務：
 *  - 通常シュート／全14種ひっさつシュートの結果決定・軌道初期化・発射演出
 *  - FKの壁当たり判定（通常ブロック跳ね返り／ひっさつ貫通）
 *  - GKキャッチ＆スロー、ゴールライン厳密判定・ポスト跳ね返り・ネット破壊
 *  - ドリブル保持／パス＆ロブ飛翔／インターセプト／ルーズボール物理バウンド更新
 */
(function (root) {
  'use strict';

  const SoccerGame = (root.SoccerGame = root.SoccerGame || {});
  const MatchEngine = SoccerGame.MatchEngine;
  if (!MatchEngine) return;

  const { clamp, dist2D } = SoccerGame.MathUtil;

  /** 全14種ひっさつシュートの発射効果音マッピング */
  const SPECIAL_LAUNCH_SFX = {
    thunder_bolt: 'thunder',
    miracle_rainbow: 'rainbow',
    galaxy_meteor: 'meteor',
    dark_hurricane: 'hurricane',
    ice_freeze: 'freeze',
    phantom_warp: 'warp',
    jumping_bound: 'bounce',
    phantom_bubble: 'bubble',
    mach_sonic: 'sonic',
    tornado_boomerang: 'boomerang',
    shadow_triple: 'warp'
  };

  /** 全14種ひっさつシュートの発射時コミックポップ文言 */
  const SPECIAL_LAUNCH_POPS = {
    dragon_fire: 'ドラゴン ファイヤー!!',
    thunder_bolt: 'バリバリッ!!',
    miracle_rainbow: 'キラッキラ!!',
    galaxy_meteor: 'メテオ はっしゃ!!',
    blaze_tiger: 'ガオーッ!!',
    dark_hurricane: 'くろい かぜ!!',
    crimson_fang: 'あかい ツメ!!',
    ice_freeze: 'こおりの ヤイバ!!',
    phantom_warp: 'きえたーっ!?',
    jumping_bound: 'ビヨヨーン!!',
    phantom_bubble: 'ふわふわ〜♪',
    mach_sonic: 'ズキューン!!',
    tornado_boomerang: 'ブーメラン!!',
    shadow_triple: '3つに ぶんしん!!'
  };

  /** 稲妻ジグザグ弾道用の5区間制御点テンプレート */
  const THUNDER_ZIGZAG_SPECS = [
    { f: 0.00, o:  0.00, dy: 0.00 },
    { f: 0.20, o:  1.00, dy: 0.95 },
    { f: 0.42, o: -1.00, dy: 1.65 },
    { f: 0.64, o:  0.85, dy: 1.15 },
    { f: 0.83, o: -0.45, dy: 0.45 },
    { f: 1.00, o:  0.00, dy: 0.00 }
  ];

  Object.assign(MatchEngine.prototype, {
    /* =====================================================================
       シュート開始・結果判定・軌道初期化・発射
       ===================================================================== */

    /** ひっさつシュートの正確なGK到達時刻を汎用二分探索で算出（全14技・GCゼロ対応） */
    _computeSpecialGkArrivalTime(bs) {
      const gkSaveZ = bs.goalZ - bs.outSign * 1.65;
      let lo = 0;
      let hi = 1;
      for (let i = 0; i < 12; i++) {
        const mid = (lo + hi) * 0.5;
        const pos = this._evalSpecialShotPos(bs, mid, true);
        if ((pos.z - gkSaveZ) * bs.outSign >= 0) hi = mid;
        else lo = mid;
      }
      return bs.dur * bs.pGoalLine * hi;
    },

    /** シュート開始（テンション満タンならひっさつシュート！浮き球クロスからの空中シュートにも対応） */
    _initiateShot(shooter, opts = {}) {
      this._clearMoveTarget();
      const team = shooter.team;
      const targetGoalZ = team === 'home' ? -this.PITCH.halfL : this.PITCH.halfL;
      const isSpecial = this.tension[team] >= this.cfg.TENSION.max;
      const aerialKind = opts && opts.aerialKind ? opts.aerialKind : null;
      const startY = opts && typeof opts.startY === 'number' ? opts.startY : null;
      const fromFreeKick = Boolean(opts && opts.fromFreeKick);
      const fkWallPlayers = (opts && Array.isArray(opts.fkWallPlayers)) ? opts.fkWallPlayers : null;

      shooter.rotY = Math.atan2(0 - shooter.x, targetGoalZ - shooter.z);
      shooter.char.root.rotation.y = shooter.rotY;
      this.stats.shots[team]++;
      const isComboShot = Boolean(
        this.passCombo &&
        this.passCombo.team === team &&
        this.passCombo.count >= ((this.cfg.PASS_COMBO && this.cfg.PASS_COMBO.triggerCount) || 3)
      );
      this._resetPassCombo();
      this._resetPossessionProgress(team);

      if (isSpecial) {
        this._hideAllVisualGuides();
        this.tension[team] = 0;
        if (team === 'home') this.tensionNotifiedFull = false;
        this.stats.specials[team]++;

        const shotPool = this.cfg.SPECIAL_SHOTS[team];
        const forcedDef = this.forceSpecialShotId && this.cfg.SPECIAL_SHOT_BY_ID[this.forceSpecialShotId];
        const shotDef = forcedDef || shotPool[Math.floor(Math.random() * shotPool.length)];
        const moveName = shotDef.name;

        this.pendingSpecialShot = { shooter, team, targetGoalZ, shotDef, moveName, aerialKind, startY, fromFreeKick, fkWallPlayers };
        this.enterPhase('cutin', {
          timer: 0.95,
          maxWait: 9.5,
          voiceDoneDelay: 0.16,
          emitHUD: true
        });
        if (aerialKind === 'header') {
          shooter.char.playAction('headJump', { loop: false, dur: 1.25 });
        } else if (aerialKind === 'volley') {
          shooter.char.playAction('liftKick', { loop: false, dur: 1.25, jumpH: 0.72, dir: shooter.x >= 0 ? -1 : 1 });
        } else {
          shooter.char.playAction('kick', { loop: false, dur: 1.2 });
        }
        this._setPlayerMood(shooter, 'shoot', 6.4);

        if (aerialKind && startY !== null) {
          this.ball.setPosition(
            shooter.x + Math.sin(shooter.rotY) * 0.55,
            startY,
            shooter.z + Math.cos(shooter.rotY) * 0.55
          );
        }
        this.ball.clearSpecialAura();
        const outSignCutin = targetGoalZ < 0 ? -1 : 1;
        this._tmpVec.set(0 - shooter.x, 0.25, targetGoalZ - shooter.z);
        if (this._tmpVec.lengthSq() < 0.001) this._tmpVec.set(0, 0, outSignCutin);
        this.specialVfx.start(shotDef.id, this._tmpVec, true);
        this.particles.spawnBurst(shooter.x, startY || 1.4, shooter.z, 30);

        this.sound.sfx('special');
        this.sound.say(team === 'home' ? 'specialHome' : 'specialAway', { priority: 3 });
        this._triggerCrowdCheer(false, null, { force: true, duration: 3.0 });
        if (this.simMode && this.forceSpecialClashMode === 'timing' && this.cb.onSimCatchState) {
          this.cb.onSimCatchState('ready');
        }
        if (this.cb.onCutin) {
          const cutinTitle = aerialKind === 'header'
            ? `${moveName}（ヘッド！）`
            : (aerialKind === 'volley' ? `${moveName}（ボレー！）` : moveName);
          this.cb.onCutin(team, cutinTitle, `${shooter.num}ばん ${shooter.name}`, shotDef.cutinTheme);
        }
        return;
      }

      // 通常シュート
      this._setPlayerMood(shooter, 'shoot', 1.4);
      const enemyGK = team === 'home' ? this.awayPlayers[0] : this.homePlayers[0];
      this._setPlayerMood(enemyGK, 'shoot', 1.3);
      const baseShotGain = aerialKind
        ? (this.cfg.TENSION.onDirectShot || this.cfg.TENSION.onNormalShot)
        : this.cfg.TENSION.onNormalShot;
      const comboShotExtra = isComboShot ? ((this.cfg.PASS_COMBO && this.cfg.PASS_COMBO.comboShotBonus) || 5) : 0;
      if (isComboShot && team === 'home') {
        this._spawnComicPop('⚡ コンボシュート!!', shooter.x, 2.35, shooter.z, 'special');
      }
      this._addTension(team, baseShotGain + comboShotExtra, { reason: isComboShot ? 'combo' : (aerialKind ? 'direct' : 'shot') });
      this._launchShotBall(shooter, team, targetGoalZ, false, null, { aerialKind, startY, fromFreeKick, fkWallPlayers });
    },

    /** シュート成否・ゴール通過点・ひっさつ対決有無を決定 */
    _resolveShotOutcome(shooter, team, targetGoalZ, isSpecial, goalInfo) {
      const outSign = targetGoalZ < 0 ? -1 : 1;
      const halfGW = this.PITCH.goalWidth / 2;
      const goalH = this.PITCH.goalHeight;
      const forwardDist = (targetGoalZ - shooter.z) * outSign;
      const side = Math.random() < 0.5 ? -1 : 1;

      if (isSpecial) {
        const isTimingCatchMode =
          (this.simMode && this.forceSpecialClashMode === 'timing') ||
          (!this.simMode && team === 'away' && this.forceSpecialClashMode === null);
        let clashTriggered = false;
        if (this.forceSpecialClashMode === 'none' || this.forceSpecialClashMode === 'timing') {
          clashTriggered = false;
        } else if (this.forceSpecialClashMode !== null) {
          clashTriggered = true;
        } else if (team === 'away' && !this.simMode) {
          clashTriggered = false;
        } else {
          clashTriggered = (Math.random() < this.cfg.DEFENSE.specialCatchClashChance);
        }
        const crossX = (clashTriggered || isTimingCatchMode)
          ? side * (0.4 + Math.random() * 1.6)
          : side * (0.6 + Math.random() * (halfGW - 1.7));
        const crossY = (clashTriggered || isTimingCatchMode)
          ? (1.38 + Math.random() * 0.42)
          : (1.25 + Math.random() * (goalH - 2.1));
        return { outcome: 'goal', willScore: true, crossX, crossY, clashTriggered, forwardDist };
      }

      // 極端に浅い角度（ゴール横の延長線上）はポストまたは枠外
      if (forwardDist < 1.8 && Math.abs(shooter.x) > halfGW + 1.0) {
        const nearSide = shooter.x >= 0 ? 1 : -1;
        if (Math.random() < 0.5) {
          return { outcome: 'post', willScore: false, crossX: nearSide * halfGW, crossY: 1.1 + Math.random() * 1.6, clashTriggered: false, forwardDist };
        }
        return { outcome: 'missOut', willScore: false, crossX: nearSide * (halfGW + 0.65), crossY: 0.9 + Math.random() * 1.5, clashTriggered: false, forwardDist };
      }

      const willScore = Math.random() < goalInfo.prob;
      if (willScore) {
        return {
          outcome: 'goal',
          willScore: true,
          crossX: clamp(side * (1.4 + Math.random() * (halfGW - 2.2)), -(halfGW - 0.85), halfGW - 0.85),
          crossY: 0.78 + Math.random() * (goalH - 1.55),
          clashTriggered: false,
          forwardDist
        };
      }
      if (team === 'away') {
        return {
          outcome: 'save',
          willScore: false,
          crossX: clamp(side * (1.1 + Math.random() * 2.1), -(halfGW - 0.9), halfGW - 0.9),
          crossY: 0.85 + Math.random() * 1.6,
          clashTriggered: false,
          forwardDist
        };
      }
      const rMiss = Math.random();
      if (rMiss < 0.23) {
        const isSidePost = Math.random() < 0.72;
        return {
          outcome: 'post',
          willScore: false,
          crossX: isSidePost ? (side * halfGW) : ((Math.random() - 0.5) * (this.PITCH.goalWidth - 1.2)),
          crossY: isSidePost ? (1.0 + Math.random() * (goalH - 1.3)) : goalH,
          clashTriggered: false,
          forwardDist
        };
      }
      if (rMiss < 0.38) {
        return {
          outcome: 'missOut',
          willScore: false,
          crossX: side * (halfGW + 0.72),
          crossY: 0.85 + Math.random() * 1.8,
          clashTriggered: false,
          forwardDist
        };
      }
      return {
        outcome: 'save',
        willScore: false,
        crossX: clamp(side * (1.0 + Math.random() * 2.2), -(halfGW - 0.9), halfGW - 0.9),
        crossY: 0.85 + Math.random() * 1.5,
        clashTriggered: false,
        forwardDist
      };
    },

    /** 全14種ひっさつシュート固有の軌道パラメータ・VFX開始・発射SE／ポップを設定 */
    _setupSpecialShotTrajectory(bs, shooter, team, activeDef, dist, forwardDist, startZ, targetGoalZ, crossX, crossY, outSign, startY) {
      const sid = activeDef.id;
      if (sid === 'thunder_bolt') {
        const dxLine = crossX - bs.startPos.x;
        const dzLine = targetGoalZ - startZ;
        const lenXZ = Math.max(1, Math.hypot(dxLine, dzLine));
        const rx = -dzLine / lenXZ;
        const rz = dxLine / lenXZ;
        const amp = clamp(dist * 0.16, 2.4, 4.8);
        const zig = Math.random() < 0.5 ? 1 : -1;
        if (!this._zigzagPool) {
          this._zigzagPool = THUNDER_ZIGZAG_SPECS.map(() => new THREE.Vector3());
        }
        bs.zigzagPts = this._zigzagPool;
        for (let idx = 0; idx < THUNDER_ZIGZAG_SPECS.length; idx++) {
          const sp = THUNDER_ZIGZAG_SPECS[idx];
          const pt = this._zigzagPool[idx];
          if (idx === 0) {
            pt.copy(bs.startPos);
          } else if (idx === THUNDER_ZIGZAG_SPECS.length - 1) {
            pt.copy(bs.goalCrossPos);
          } else {
            const bx0 = bs.startPos.x + dxLine * sp.f + rx * (amp * sp.o * zig);
            const bz0 = startZ + dzLine * sp.f + rz * (amp * 0.22 * sp.o * zig);
            const by0 = bs.startPos.y + (crossY - bs.startPos.y) * sp.f + sp.dy;
            const safeZ = outSign < 0
              ? Math.max(targetGoalZ + 1.2, bz0)
              : Math.min(targetGoalZ - 1.2, bz0);
            pt.set(
              clamp(bx0, -this.PITCH.halfW + 2.4, this.PITCH.halfW - 2.4),
              Math.max(this.ball.radius + 0.25, by0),
              safeZ
            );
          }
        }
      } else if (sid === 'miracle_rainbow') {
        bs.arcH = clamp(dist * 0.25, 6.2, 9.6);
      } else if (sid === 'galaxy_meteor') {
        const shiftX = (shooter.x >= 0 ? -1 : 1) * clamp(dist * 0.11, 1.8, 4.2);
        const apexX = clamp(bs.startPos.x * 0.72 + crossX * 0.28 + shiftX, -this.PITCH.halfW + 3.2, this.PITCH.halfW - 3.2);
        const apexY = clamp(12.8 + dist * 0.08, 12.8, 16.4);
        const apexZ = startZ + (targetGoalZ - startZ) * 0.25;
        bs.meteorApex.set(apexX, apexY, apexZ);
      } else if (sid === 'dark_hurricane') {
        bs.helixRadius = clamp(dist * 0.095, 1.85, 2.95);
        bs.helixDir = Math.random() < 0.5 ? 1 : -1;
      } else if (sid === 'crimson_fang') {
        const clawDist = clamp(forwardDist * 0.28, 4.0, 7.2);
        bs.clawTriggerZ = targetGoalZ - outSign * clawDist;
      }

      this.ball.clearSpecialAura();
      this.ball.setPosition(bs.startPos.x, bs.startPos.y, bs.startPos.z);
      this._tmpVec.subVectors(bs.goalCrossPos, bs.startPos);
      if (this.simMode && this.forceSpecialClashMode === 'timing') {
        if (this.cb.onSimCatchState) this.cb.onSimCatchState('active');
      } else if (team === 'away' && !this.simMode) {
        this._emitHUD(true);
      }
      this.specialVfx.start(sid, this._tmpVec, false);
      this.specialVfx.enableTrail(bs.startPos, this._tmpVec);
      this.replay.record(0.016, this.players, this.ball, true, false, 2);

      const sfxKey = SPECIAL_LAUNCH_SFX[sid];
      if (sfxKey) this.sound.sfx(sfxKey);
      this._spawnComicPop(SPECIAL_LAUNCH_POPS[sid] || 'ドカーーン!!', shooter.x, Math.max(2.0, startY + 0.4), shooter.z, 'special');
    },

    /** シュートボール発射処理（通常・ひっさつ・空中ダイレクト・FK壁ジャンプ対応） */
    _launchShotBall(shooter, team, targetGoalZ, isSpecial, shotDef = null, opts = {}) {
      const bs = this.ballState;
      const aerialKind = opts && opts.aerialKind ? opts.aerialKind : null;
      const startY = opts && typeof opts.startY === 'number' ? opts.startY : (this.ball.radius + 0.1);
      const fromFreeKick = Boolean(opts && opts.fromFreeKick);
      const fkWallPlayers = (opts && Array.isArray(opts.fkWallPlayers)) ? opts.fkWallPlayers : null;
      const goalInfo = this.cfg.computeNormalShotGoalChance(shooter.x, shooter.z, targetGoalZ);
      const outSign = targetGoalZ < 0 ? -1 : 1;
      const halfGW = this.PITCH.goalWidth / 2;
      const goalH = this.PITCH.goalHeight;
      const goalD = this.PITCH.goalDepth;

      const followDur = isSpecial ? 1.05 : (aerialKind ? 0.86 : 0.88);
      shooter.shotFollowTimer = followDur;
      if (aerialKind === 'header') {
        shooter.char.playAction('headJump', { loop: false, dur: followDur });
      } else if (aerialKind === 'volley') {
        shooter.char.playAction('liftKick', { loop: false, dur: followDur, jumpH: 0.72, dir: shooter.x >= 0 ? -1 : 1 });
      } else {
        shooter.char.playAction('shootKick', { loop: false, dur: followDur });
      }
      if (!isSpecial) this.sound.sfx(aerialKind ? 'aerialHit' : 'kick');

      const res = this._resolveShotOutcome(shooter, team, targetGoalZ, isSpecial, goalInfo);
      const { outcome, willScore, crossX, crossY, clashTriggered, forwardDist } = res;
      const dist = dist2D(shooter.x, shooter.z, crossX, targetGoalZ);
      const activeDef = isSpecial ? (shotDef || this.cfg.SPECIAL_SHOTS[team][0]) : null;

      let dur;
      let speedMult = 1.0;
      if (isSpecial) {
        dur = (activeDef.dur || this.cfg.SPEED.specialShotDur) + 0.34;
      } else {
        speedMult = this._rollNormalBallSpeedMult();
        const baseDur = team === 'away'
          ? clamp(0.92 + dist * 0.012, 1.0, 1.48)
          : clamp(0.68 + dist * 0.013, this.cfg.SPEED.normalShotMinDur, this.cfg.SPEED.normalShotMaxDur);
        const fkExtra = (fromFreeKick && team === 'home')
          ? ((this.cfg.CURVE_SHOT && this.cfg.CURVE_SHOT.fkExtraDurSec) || 0.18)
          : 0;
        dur = baseDur / speedMult + fkExtra;
      }

      bs.mode = 'shot';
      bs.carrier = null;
      bs.fromPlayer = shooter;
      bs.shotTeam = team;
      bs.lastTeam = team;
      bs.lastTouchTeam = team;
      bs.shotOutcome = outcome;
      bs.goalZ = targetGoalZ;
      bs.outSign = outSign;
      bs.isSpecial = isSpecial;
      bs.specialId = activeDef ? activeDef.id : null;
      bs.specialShotDef = activeDef;
      bs.specialClashPending = clashTriggered;
      bs.willScore = willScore;
      bs.isPostMiss = (outcome === 'post');
      bs.enteredGoalFrame = false;
      bs.goalLineChecked = false;
      bs.netRipped = false;
      bs.caughtByTap = false;
      bs.specialCatchAttempted = false;
      bs.specialCatchResult = null;
      bs.gkDove = false;
      bs.shockTimer = 0;
      bs.t = 0;
      bs.dur = dur;
      bs.speedMult = speedMult;
      bs.pGoalLine = isSpecial ? (activeDef.pGoalLine || 0.68) : 0.84;
      bs.zigzagPts = [];
      bs.zigzagCornerPassed = 0;
      bs.meteorApexTriggered = false;
      bs.clawTriggered = false;
      bs.iceFreezeTriggered = false;
      bs.iceShatterTriggered = false;
      bs.warpPhase = 0;
      bs.warpSide = Math.random() < 0.5 ? -1 : 1;
      bs.bounceCount = 0;
      bs.boomerangDir = Math.random() < 0.5 ? -1 : 1;
      bs.boomerangAmp = clamp(dist * 0.34, 6.2, 10.5);
      bs.tripleMerged = false;
      bs.fromFreeKick = fromFreeKick;
      bs.fkWallPlayers = (fromFreeKick && fkWallPlayers && fkWallPlayers.length) ? fkWallPlayers : null;
      bs.fkWallChecked = false;
      bs.baseGoalProb = goalInfo ? goalInfo.prob : 0.1;
      bs.curveDir = 0;
      bs.curveApplied = false;
      bs.curveStartQ = 0;
      bs.curveStartX = shooter.x;
      bs.curveCtrlX = shooter.x;
      bs.curveWallDodged = false;
      bs.curveTrailTimer = 0;
      this.ball.group.visible = true;
      this._clearTransientBallFlags();

      // フリーキック直接シュート時：相手の壁選手たちがその場で一斉ジャンプしてブロックを狙う
      if (bs.fkWallPlayers) {
        for (let i = 0; i < bs.fkWallPlayers.length; i++) {
          const wp = bs.fkWallPlayers[i];
          if (wp && !wp.sentOff && wp.stunTimer <= 0) {
            wp.wallJumpTimer = 0.72;
            wp.char.playAction('headJump', { loop: false, dur: 0.72 });
            this._setPlayerMood(wp, 'shoot', 1.0);
          }
        }
      }

      const startZ = targetGoalZ < 0
        ? Math.max(shooter.z, targetGoalZ + 1.2)
        : Math.min(shooter.z, targetGoalZ - 1.2);
      bs.startPos.set(shooter.x, startY, startZ);
      bs.prevPos.copy(bs.startPos);
      bs.goalCrossPos.set(crossX, crossY, targetGoalZ);

      if (isSpecial) {
        const endY = activeDef.id === 'galaxy_meteor'
          ? clamp(crossY - 0.55, 0.72, goalH - 0.7)
          : (activeDef.id === 'miracle_rainbow' ? clamp(crossY - 0.30, 0.82, goalH - 0.6) : Math.max(1.0, crossY));
        bs.endPos.set(
          clamp(crossX * 0.92, -(halfGW - 0.7), halfGW - 0.7),
          endY,
          targetGoalZ + outSign * (goalD + 11.5)
        );
        this._setupSpecialShotTrajectory(bs, shooter, team, activeDef, dist, forwardDist, startZ, targetGoalZ, crossX, crossY, outSign, startY);
        return;
      }

      if (outcome === 'missOut') {
        bs.endPos.set(crossX + (crossX >= 0 ? 0.45 : -0.45), Math.max(0.5, crossY * 0.9), targetGoalZ + outSign * 1.6);
      } else {
        bs.endPos.set(clamp(crossX * 0.92, -(halfGW - 0.65), halfGW - 0.65), Math.max(0.5, crossY * 0.88), targetGoalZ + outSign * (goalD - 0.45));
      }

      if (aerialKind === 'header') {
        bs.arcH = 0.35;
        this._spawnComicPop('ヘディング!!', shooter.x, startY + 0.5, shooter.z, team === 'home' ? 'special' : 'danger');
        this.sound.say('headerShot', { priority: 2, queueAfterCurrent: true });
      } else if (aerialKind === 'volley') {
        bs.arcH = clamp(dist * 0.045, 0.35, 1.8);
        this._spawnComicPop('ボレー!!', shooter.x, startY + 0.5, shooter.z, team === 'home' ? 'special' : 'danger');
        this.sound.say('volleyShot', { priority: 2, queueAfterCurrent: true });
      } else {
        bs.arcH = (fromFreeKick && bs.fkWallPlayers)
          ? (willScore
            ? clamp(dist * 0.13 + 1.4, 2.6, 5.0)
            : (Math.random() < 0.45 ? clamp(dist * 0.045, 0.55, 1.55) : clamp(dist * 0.11 + 0.8, 1.9, 4.2)))
          : clamp(dist * 0.08, 0.5, 4.2);
        if (team === 'home') {
          this._spawnComicPop('シュート!!', shooter.x, 1.8, shooter.z, 'normal');
          this.sound.say(goalInfo.zone === 'longRange' ? 'shootLong' : 'shootNormal', { priority: 2 });
        } else {
          this._spawnComicPop('キャッチだ!!', shooter.x, 1.9, shooter.z, 'danger');
          this.sound.say('shootEnemy', { priority: 2 });
        }
      }
      if (team === 'home') {
        this._emitHUD(true);
      }
    },

    /**
     * 通常シュート＆FK飛行中の「空中あと曲げカーブ（案B・向き①・効果②）」を発動
     * dir < 0: 左スワイプ（右外へふくらんで左隅へグイッと曲がる）
     * dir > 0: 右スワイプ（左外へふくらんで右隅へグイッと曲がる）
     */
    applyMidFlightCurve(dir) {
      if (this.paused || this.phase !== 'playing') return false;
      const bs = this.ballState;
      if (bs.mode !== 'shot' || bs.shotTeam !== 'home' || bs.isSpecial || bs.goalLineChecked || bs.curveApplied) {
        return false;
      }
      const cCfg = this.cfg.CURVE_SHOT || {};
      const p = clamp(bs.t / Math.max(0.05, bs.dur), 0, 1);
      const q = clamp(p / Math.max(0.05, bs.pGoalLine), 0, 1);
      if (q >= (cCfg.maxQToTrigger || 0.80)) return false;

      const cDir = dir < 0 ? -1 : 1;
      const halfGW = this.PITCH.goalWidth / 2;
      const goalD = this.PITCH.goalDepth;
      const curPos = this.ball.group.position;

      bs.curveApplied = true;
      bs.curveDir = cDir;
      bs.curveStartQ = q;
      bs.curveStartX = curPos.x;
      bs.curveTrailTimer = 0;

      // 効果②：カーブ成功時にゴール率を正確に +4% アップ（未決定の外れを条件付き確率で昇格）
      const forwardDist = (bs.goalZ - bs.startPos.z) * bs.outSign;
      const extremeAngle = (forwardDist < 1.8 && Math.abs(bs.startPos.x) > halfGW + 1.0);
      if (!bs.willScore && !extremeAngle) {
        const bonus = cCfg.goalProbBonus !== undefined ? cCfg.goalProbBonus : 0.04;
        const baseP = clamp(bs.baseGoalProb || 0.05, 0.01, 0.94);
        const upgradeP = clamp(bonus / Math.max(0.05, 1 - baseP), 0, 1);
        if (Math.random() < upgradeP) {
          bs.willScore = true;
          bs.shotOutcome = 'goal';
          bs.isPostMiss = false;
        }
      }

      // 向き①：スワイプ方向（cDir）のゴール隅へ切れ込む新ゴール通過点＆2次ベジェ制御点
      let newCrossX;
      if (bs.shotOutcome === 'goal') {
        newCrossX = clamp(cDir * (halfGW - 1.0 - Math.random() * 0.6), -(halfGW - 0.85), halfGW - 0.85);
      } else if (bs.shotOutcome === 'post') {
        newCrossX = cDir * halfGW;
      } else if (bs.shotOutcome === 'missOut') {
        newCrossX = cDir * (halfGW + 0.68);
      } else {
        newCrossX = clamp(cDir * (1.25 + Math.random() * 1.65), -(halfGW - 0.9), halfGW - 0.9);
      }
      bs.goalCrossPos.x = newCrossX;
      bs.endPos.x = bs.shotOutcome === 'missOut'
        ? (newCrossX + cDir * 0.45)
        : clamp(newCrossX * 0.92, -(halfGW - 0.65), halfGW - 0.65);

      const remZ = Math.abs(bs.goalZ - curPos.z);
      const hasWallAhead = Boolean(bs.fromFreeKick && bs.fkWallPlayers && !bs.fkWallChecked);
      const bend = hasWallAhead
        ? clamp(remZ * 0.24, cCfg.fkBendMin || 3.4, cCfg.fkBendMax || 5.8)
        : clamp(remZ * 0.19, cCfg.bendMin || 2.4, cCfg.bendMax || 5.0);
      // 2次ベジェ制御点：中点から逆側(-cDir)へ膨らませることで、常にcDir方向のマグヌス加速度で切れ込む！
      bs.curveCtrlX = (bs.curveStartX + newCrossX) * 0.5 - cDir * bend;
      if (hasWallAhead) {
        bs.arcH = Math.max(bs.arcH, 1.85);
      }

      // すでにGKが旧コースへダイブ開始していた場合は新コースに合わせて破綻を防ぐ
      if (bs.gkDove) {
        const defendGK = this.awayPlayers[0];
        if (defendGK) {
          const relX = bs.goalCrossPos.x - defendGK.x;
          const diveX = bs.willScore ? clamp(relX * 0.45, -2.4, 2.4) : clamp(relX, -3.8, 3.8);
          defendGK.char.playAction('keeperDive', {
            hitX: diveX,
            hitY: clamp(bs.goalCrossPos.y, 0.7, 2.75),
            dur: 0.24,
            loop: false
          });
        }
      }

      // テンションちょい足し＆爽快スピン演出
      this._addTension('home', cCfg.tensionBonus || 2, { reason: 'curve' });
      this.sound.sfx('curveKick');
      this._tmpVec.set(cDir * 0.55, 0.12, bs.outSign).normalize();
      this.shockwaves.spawn(curPos, this._tmpVec, '#38bdf8');
      this.particles.spawnBurst(curPos.x, curPos.y, curPos.z, 18);
      this._spawnComicPop(cDir < 0 ? '🍌 ひだりカーブ!!' : '🍌 みぎカーブ!!', curPos.x, curPos.y + 1.15, curPos.z, 'special');
      this._emitHUD(true);
      return true;
    },

    /* =====================================================================
       GKキャッチ・リスタート保持・スロー
       ===================================================================== */

    /** GKキャッチ成功時の処理 → 必ずピッチ内側で両手キャッチし、すぐに味方へ投げてパスを出す */
    _onKeeperCatch(gk) {
      const bs = this.ballState;
      this.stats.saves[gk.team]++;
      this._clearActiveBallEffects({ hideGuides: true });
      this._clearMoveTarget();

      const halfGW = this.PITCH.goalWidth / 2;
      const diveShiftX = gk.char.bodyRoot.position.x * (gk.team === 'away' ? 1 : -1);
      gk.x = clamp(gk.x + diveShiftX, -(halfGW - 0.55), halfGW - 0.55);
      gk.z = gk.team === 'home' ? (this.PITCH.halfL - 2.1) : (-this.PITCH.halfL + 2.1);
      gk.rotY = gk.team === 'home' ? Math.PI : 0;
      gk.char.root.position.set(gk.x, 0, gk.z);
      gk.char.root.rotation.y = gk.rotY;
      gk.char.bodyRoot.position.set(0, 0, 0);

      bs.mode = 'gkHold';
      bs.carrier = gk;
      bs.lastTeam = gk.team;
      bs.gkHoldTimer = 0.62;
      this._resetPassCombo();
      this._resetPossessionProgress(gk.team, { grace: gk.team === 'home' });
      this._emitHUD(true);
      this._addTension(gk.team, this.cfg.TENSION.onKeeperCatch, { reason: 'catch' });

      const handX = gk.x + Math.sin(gk.rotY) * 0.62;
      const handZ = gk.z + Math.cos(gk.rotY) * 0.62;
      this.ball.setPosition(handX, 1.3, handZ);

      gk.char.playAction('gkHoldBall', { loop: true });
      this._setPlayerMood(gk, 'steal', 1.8);
      if (bs.fromPlayer && bs.fromPlayer.team !== gk.team) {
        this._setPlayerMood(bs.fromPlayer, 'shock', 1.6);
      }
      this.particles.spawnBurst(handX, 1.6, handZ, 22);
      this.sound.sfx('catch');

      if (gk.team === 'home') {
        this._spawnComicPop('ナイスキャッチ!!', gk.x, 2.2, gk.z, 'catch');
        this.sound.say('gkCatchHome', { priority: 2, queueAfterCurrent: true });
      } else {
        this._spawnComicPop('セーブされた!', gk.x, 2.2, gk.z, 'danger');
        this.sound.say('gkCatchAway', { priority: 2, queueAfterCurrent: true });
      }
    },

    /** ルーズボール回収時のGKリスタート保持（セーブ数やセーブ実況を誤発火しない） */
    _restartByKeeper(gk) {
      const bs = this.ballState;
      this._clearActiveBallEffects({ hideGuides: true });
      this._clearMoveTarget();

      const halfGW = this.PITCH.goalWidth / 2;
      gk.x = clamp(gk.x, -(halfGW - 0.55), halfGW - 0.55);
      gk.z = gk.team === 'home' ? (this.PITCH.halfL - 2.1) : (-this.PITCH.halfL + 2.1);
      gk.rotY = gk.team === 'home' ? Math.PI : 0;
      gk.char.root.position.set(gk.x, 0, gk.z);
      gk.char.root.rotation.y = gk.rotY;
      gk.char.bodyRoot.position.set(0, 0, 0);

      bs.mode = 'gkHold';
      bs.carrier = gk;
      bs.lastTeam = gk.team;
      bs.gkHoldTimer = 0.55;
      this._resetPassCombo();
      this._resetPossessionProgress(gk.team, { grace: gk.team === 'home' });

      const handX = gk.x + Math.sin(gk.rotY) * 0.62;
      const handZ = gk.z + Math.cos(gk.rotY) * 0.62;
      this.ball.setPosition(handX, 1.3, handZ);
      gk.char.playAction('gkHoldBall', { loop: true });
    },

    /** GKがキャッチしたボールを味方へスロー */
    _executeKeeperThrow(gk) {
      const teamAll = gk.team === 'home' ? this.homePlayers : this.awayPlayers;
      let mates = teamAll.filter(p => !p.sentOff && !p.isGK && p.stunTimer <= 0);
      if (!mates.length) {
        mates = teamAll.filter(p => !p.sentOff && !p.isGK);
      }
      if (!mates.length) {
        const bs = this.ballState;
        const fwd = gk.team === 'home' ? -1 : 1;
        bs.mode = 'loose';
        bs.carrier = null;
        bs.looseVx = (Math.random() - 0.5) * 4;
        bs.looseVy = 4.2;
        bs.looseVz = fwd * 12;
        bs.loosePickupDelay = 0;
        bs.looseReason = 'gkClear';
        gk.char.playAction('gkThrow', { loop: false, dur: 0.52 });
        this.sound.sfx('pass');
        return;
      }

      let best = mates[0];
      let bestScore = -Infinity;
      for (let i = 0; i < mates.length; i++) {
        const m = mates[i];
        const d = dist2D(gk.x, gk.z, m.x, m.z);
        if (d > 38) continue;
        const score = this._evaluatePassSafety(gk, m) * 20 - Math.abs(d - 19) * 0.4;
        if (score > bestScore) {
          bestScore = score;
          best = m;
        }
      }

      gk.rotY = Math.atan2(best.x - gk.x, best.z - gk.z);
      gk.char.root.rotation.y = gk.rotY;
      gk.char.playAction('gkThrow', { loop: false, dur: 0.52 });

      const dist = dist2D(gk.x, gk.z, best.x, best.z);
      const bs = this.ballState;
      bs.mode = 'gkThrow';
      bs.carrier = null;
      bs.fromPlayer = gk;
      bs.toPlayer = best;
      bs.lastTeam = gk.team;
      bs.lastTouchTeam = gk.team;
      bs.startPos.set(gk.x, 1.85, gk.z);
      bs.endPos.set(best.x, this.ball.radius, best.z);
      bs.t = 0;
      bs.dur = clamp(dist / this.cfg.SPEED.gkThrowSpeed, 0.35, 1.35);
      bs.speedMult = 1.0;
      bs.arcH = clamp(dist * 0.14, 1.4, 4.2);
      this._clearTransientBallFlags();

      this.sound.sfx('pass');
      if (gk.team === 'home') {
        this.sound.say('gkThrow', { priority: 1 });
        this._spawnComicPop('スロー!', gk.x, 2.1, gk.z, 'steal');
      }
    },

    /* =====================================================================
       ボール物理＆ゲームプレイ毎フレーム更新
       ===================================================================== */

    /** ボール挙動＆パス／シュート／インターセプト／GK更新（モード別ヘルパーへ委譲） */
    _updateBallAndGameplay(dt) {
      const mode = this.ballState.mode;
      if (mode === 'carried' && this.ballState.carrier) {
        this._updateCarriedBall(dt);
      } else if (mode === 'pass' || mode === 'lobPass' || mode === 'gkThrow') {
        this._updatePassOrLobBall(dt);
      } else if (mode === 'gkHold') {
        this._updateGkHoldBall(dt);
      } else if (mode === 'shot') {
        this._updateShotBall(dt);
      } else if (mode === 'loose') {
        this._updateLooseBall(dt);
      }
    },

    /** ドリブル保持中のボール位置・タッチライン割れ・敵キャリアーAI更新 */
    _updateCarriedBall(dt) {
      const bs = this.ballState;
      const c = bs.carrier;
      bs.lastTouchTeam = c.team;
      const ahead = 0.85;
      const bx = c.x + Math.sin(c.rotY) * ahead;
      const bz = c.z + Math.cos(c.rotY) * ahead;
      this.ball.setPosition(bx, this.ball.radius, bz);
      this.ball.mesh.rotation.x += dt * 9.5;
      this.ball.update(dt, this.clockTime, this.particles);

      if (Math.abs(bx) >= this.PITCH.halfW && Math.abs(bz) < this.PITCH.halfL) {
        const throwTeam = c.team === 'home' ? 'away' : 'home';
        const outSide = bx >= 0 ? 1 : -1;
        const outZ = clamp(bz, -this.PITCH.halfL + 4.0, this.PITCH.halfL - 4.0);
        this.ball.setPosition(outSide * (this.PITCH.halfW + 0.45), this.ball.radius, outZ);
        this._startOutPause('throwIn', throwTeam, outSide, 'touchOut', outZ);
        return;
      }

      if (c.team === 'away') {
        this.enemyActionCooldown -= dt;
        if (this.enemyActionCooldown <= 0) {
          this._runEnemyCarrierAI(c);
        }
      }
    },

    /** パス／浮き球パス／GKスロー飛翔中および着弾処理 */
    _updatePassOrLobBall(dt) {
      const bs = this.ballState;
      bs.t += dt;
      const p = clamp(bs.t / Math.max(0.05, bs.dur), 0, 1);
      const bx = bs.startPos.x + (bs.endPos.x - bs.startPos.x) * p;
      const bz = bs.startPos.z + (bs.endPos.z - bs.startPos.z) * p;
      const by = this.ball.radius + Math.sin(p * Math.PI) * bs.arcH + (1 - p) * (bs.startPos.y - this.ball.radius);
      this.ball.setPosition(bx, by, bz);
      this.ball.mesh.rotation.x += dt * (bs.mode === 'pass' ? 13 * (bs.speedMult || 1) : (bs.mode === 'lobPass' ? 11 : 13));
      this.ball.update(dt, this.clockTime, this.particles);

      if ((bs.mode === 'pass' || bs.mode === 'lobPass') && p > 0.12 && Math.abs(bs.endPos.x) > this.PITCH.halfW && Math.abs(bx) >= this.PITCH.halfW) {
        this.moveMarker.hide();
        bs.lobVoicePending = false;
        const touchTeam = bs.lastTouchTeam || bs.lastTeam;
        const throwTeam = touchTeam === 'home' ? 'away' : 'home';
        const outSide = bx >= 0 ? 1 : -1;
        const outZ = clamp(bz, -this.PITCH.halfL + 4.0, this.PITCH.halfL - 4.0);
        this.ball.setPosition(outSide * (this.PITCH.halfW + 0.45), this.ball.radius, outZ);
        this._startOutPause('throwIn', throwTeam, outSide, 'touchOut', outZ);
        return;
      }

      if (bs.mode === 'lobPass' && bs.lobVoicePending && p >= 0.30 && by >= 2.2) {
        bs.lobVoicePending = false;
        this.sound.say('lobPass', { priority: 1 });
      }

      if (bs.mode === 'lobPass' && bs.directShotEligible && bs.directShotQueued && p >= 0.78) {
        const strikePool = bs.lastTeam === 'home' ? this.homePlayers : this.awayPlayers;
        let striker = null;
        if (
          bs.toPlayer &&
          !bs.toPlayer.sentOff &&
          !bs.toPlayer.isGK &&
          bs.toPlayer.stunTimer <= 0 &&
          bs.toPlayer !== bs.fromPlayer &&
          dist2D(bs.toPlayer.x, bs.toPlayer.z, bx, bz) <= 5.2
        ) {
          striker = bs.toPlayer;
        } else {
          let bestD = 4.6;
          for (let i = 0; i < strikePool.length; i++) {
            const m = strikePool[i];
            if (m.sentOff || m.isGK || m.stunTimer > 0 || m === bs.fromPlayer) continue;
            const d = dist2D(m.x, m.z, bx, bz);
            if (d < bestD) { bestD = d; striker = m; }
          }
        }
        if (striker) {
          const pref = bs.directShotPrefKind || 'header';
          const readyHeader = pref === 'header' && p >= 0.82 && by <= 2.38;
          const readyVolley = pref === 'volley' && p >= 0.86 && by <= 1.58;
          if (readyHeader || readyVolley || p >= 0.94) {
            this._executeDirectAerialShot(striker, bx, by, bz, by >= 1.65 ? 'header' : 'volley');
            return;
          }
        }
      }

      const skipDirectDuelCut = bs.mode === 'lobPass' && bs.directShotQueued && p >= 0.80;
      if ((bs.mode === 'pass' || bs.mode === 'lobPass') && !skipDirectDuelCut && p > 0.12 && p < 0.94 && by < 2.15) {
        const enemies = bs.lastTeam === 'home' ? this.awayPlayers : this.homePlayers;
        for (let i = 0; i < enemies.length; i++) {
          const e = enemies[i];
          if (e.sentOff || e.isGK || e.stunTimer > 0) continue;
          if (dist2D(e.x, e.z, bx, bz) <= this.cfg.DEFENSE.interceptRadius) {
            this.moveMarker.hide();
            this._clearTransientBallFlags();
            const victimTeam = bs.lastTeam;
            if (Math.random() < (this.cfg.DEFENSE.trapMissChance || 0.05)) {
              this._triggerTrapMiss(e, bx, bz, bs.endPos.x - bs.startPos.x, bs.endPos.z - bs.startPos.z);
              return;
            }
            this._resetPassCombo();
            this._resetPossessionProgress(e.team, { grace: e.team === 'home' });
            this._addTension(e.team, this.cfg.TENSION.onInterceptSuccess, { reason: 'intercept' });
            this._addTension(victimTeam, this.cfg.TENSION.onPassIntercepted, { reason: 'lost' });
            this.stats.steals[e.team]++;
            bs.mode = 'carried';
            bs.carrier = e;
            bs.lastTeam = e.team;
            bs.lastTouchTeam = e.team;
            if (e.team === 'away') this.enemyActionCooldown = 1.0;
            e.char.playAction('bump', { loop: false, dur: 0.35 });
            this._setPlayerMood(e, 'steal', 1.8);
            if (bs.fromPlayer) this._setPlayerMood(bs.fromPlayer, 'shock', 1.7);
            this.particles.spawnBurst(bx, 1.0, bz, 16);
            this.sound.sfx('steal');
            if (e.team === 'home') {
              this._triggerCrowdCheer(true, ['ナイス!!', 'イケーッ!!', 'ワァァァーッ!!']);
            }
            this._spawnComicPop(e.team === 'home' ? 'カット!!' : 'とられた!!', bx, 1.8, bz, e.team === 'home' ? 'steal' : 'danger');
            this.sound.say(e.team === 'home' ? 'interceptHome' : 'interceptAway', { priority: 2 });
            return;
          }
        }
      }

      if (p < 1) return;

      if (bs.mode === 'lobPass') {
        this._resolveLobPassLanding(bx, bz);
        return;
      }

      const receiver = bs.toPlayer;
      if (receiver && !receiver.sentOff && receiver.stunTimer <= 0) {
        if (!receiver.isGK && Math.random() < (this.cfg.DEFENSE.trapMissChance || 0.05)) {
          this._triggerTrapMiss(receiver, bx, bz, bs.endPos.x - bs.startPos.x, bs.endPos.z - bs.startPos.z);
          return;
        }
        const wasPass = bs.mode === 'pass';
        const normalPassSuccess = wasPass && receiver.team === bs.lastTeam && receiver !== bs.fromPlayer;
        bs.mode = 'carried';
        bs.carrier = receiver;
        bs.lastTeam = receiver.team;
        bs.lastTouchTeam = receiver.team;
        this.enemyActionCooldown = 1.1;
        if (normalPassSuccess) {
          this._onPassCompleted(receiver.team, receiver, true, bs.fromPlayer, bs.startPos.z);
        } else if (wasPass) {
          this._resetPassCombo();
          this._resetPossessionProgress(receiver.team, { grace: receiver.team === 'home' });
        }
      } else {
        this._assignNearestCarrier(bx, bz);
      }
    },

    /** 浮き球ロブパス着弾時のトラップ／ダイレクト／バウンド転がり判定 */
    _resolveLobPassLanding(bx, bz) {
      const bs = this.ballState;
      this.moveMarker.hide();
      bs.lobVoicePending = false;
      let trapper = null;
      let bestDist = 3.2;
      const mates = bs.lastTeam === 'home' ? this.homePlayers : this.awayPlayers;
      for (let i = 0; i < mates.length; i++) {
        const m = mates[i];
        if (m.sentOff || m.isGK || m.stunTimer > 0) continue;
        const d = dist2D(m.x, m.z, bx, bz);
        if (d < bestDist) { bestDist = d; trapper = m; }
      }
      if (!trapper) {
        let eBest = 2.6;
        for (let i = 0; i < this.players.length; i++) {
          const pAll = this.players[i];
          if (pAll.sentOff || pAll.isGK || pAll.stunTimer > 0) continue;
          const d = dist2D(pAll.x, pAll.z, bx, bz);
          if (d < eBest) { eBest = d; trapper = pAll; }
        }
      }
      if (trapper) {
        if (bs.directShotEligible && bs.directShotQueued && trapper.team === bs.lastTeam && trapper !== bs.fromPlayer) {
          this._executeDirectAerialShot(trapper, bx, 1.25, bz, 'volley');
          return;
        }
        this._clearTransientBallFlags();
        if (!trapper.isGK && Math.random() < (this.cfg.DEFENSE.trapMissChance || 0.05)) {
          this._triggerTrapMiss(trapper, bx, bz, bs.endPos.x - bs.startPos.x, bs.endPos.z - bs.startPos.z);
          return;
        }
        const lobPassSuccess = trapper.team === bs.lastTeam && trapper !== bs.fromPlayer;
        bs.mode = 'carried';
        bs.carrier = trapper;
        bs.lastTeam = trapper.team;
        bs.lastTouchTeam = trapper.team;
        this.enemyActionCooldown = 1.1;
        if (lobPassSuccess) {
          this._onPassCompleted(trapper.team, trapper, false, bs.fromPlayer, bs.startPos.z);
        } else {
          this._resetPassCombo();
          this._resetPossessionProgress(trapper.team, { grace: trapper.team === 'home' });
        }
      } else {
        this._clearTransientBallFlags();
        const dx = bs.endPos.x - bs.startPos.x;
        const dz = bs.endPos.z - bs.startPos.z;
        const dl = Math.max(0.01, Math.hypot(dx, dz));
        const airSpeed = dl / Math.max(0.25, bs.dur);
        const rollSpeed = clamp(airSpeed * 0.38, 3.2, 5.4);
        bs.mode = 'loose';
        bs.lastTouchTeam = bs.lastTeam;
        bs.looseVx = (dx / dl) * rollSpeed;
        bs.looseVy = clamp(2.5 + (bs.arcH || 2.5) * 0.24, 2.8, 4.0);
        bs.looseVz = (dz / dl) * rollSpeed;
        bs.loosePickupDelay = 0;
        bs.looseReason = 'lob';
      }
    },

    /** GKキャッチ後の両手保持＆味方スロー移行更新 */
    _updateGkHoldBall(dt) {
      const bs = this.ballState;
      const gk = bs.carrier;
      if (gk) {
        const bodyY = gk.char.bodyRoot.position.y || 0;
        const bx = gk.x + Math.sin(gk.rotY) * 0.54;
        const bz = gk.z + Math.cos(gk.rotY) * 0.54;
        this.ball.setPosition(bx, 1.09 + bodyY, bz);
        this.ball.update(dt, this.clockTime, this.particles);
      }
      bs.gkHoldTimer -= dt;
      if (bs.gkHoldTimer <= 0 && gk) {
        this._executeKeeperThrow(gk);
      }
    },

    /** FK壁当たり判定ヘルパー（通常FKブロックで true を返しシュート更新終了） */
    _checkFreeKickWallHit(bs, bx, by, bz, p) {
      if (!bs.fromFreeKick || bs.fkWallChecked || !bs.fkWallPlayers || bs.goalLineChecked || p <= 0.04 || p >= bs.pGoalLine) {
        return false;
      }
      let hitWallPlayer = null;
      for (let i = 0; i < bs.fkWallPlayers.length; i++) {
        const wp = bs.fkWallPlayers[i];
        if (!wp || wp.sentOff) continue;
        if (dist2D(bx, bz, wp.x, wp.z) <= 1.08 && by <= 2.38) {
          hitWallPlayer = wp;
          break;
        }
      }
      if (!hitWallPlayer) {
        // カーブシュートで壁の横をぐるっと避けて通過した瞬間に爽快演出＆追加テンション！
        if (bs.curveApplied && !bs.curveWallDodged && !bs.isSpecial) {
          let sumZ = 0;
          let wCnt = 0;
          for (let i = 0; i < bs.fkWallPlayers.length; i++) {
            const wp = bs.fkWallPlayers[i];
            if (wp && !wp.sentOff) { sumZ += wp.z; wCnt++; }
          }
          if (wCnt > 0 && (bz - (sumZ / wCnt)) * bs.outSign > 1.25) {
            bs.curveWallDodged = true;
            const bonus = (this.cfg.CURVE_SHOT && this.cfg.CURVE_SHOT.fkWallDodgeBonus) || 3;
            this._addTension(bs.shotTeam, bonus, { reason: 'curve' });
            this._spawnComicPop('✨ かべを かわした!!', bx, Math.max(1.8, by + 0.85), bz, 'special');
            this._triggerCrowdCheer(true, ['ウマいっ!!', 'ワァァァーッ!!']);
          }
        }
        return false;
      }

      bs.fkWallChecked = true;
      if (bs.isSpecial) {
        hitWallPlayer.stunTimer = 1.25;
        hitWallPlayer.char.playAction('tumble', { loop: false, dur: 1.15 });
        this._setPlayerMood(hitWallPlayer, 'shock', 2.0);
        this.particles.spawnBurst(hitWallPlayer.x, 1.35, hitWallPlayer.z, 26);
        this.sound.sfx('wallBlock');
        this._spawnComicPop('かべを ブチぬいた!!', hitWallPlayer.x, 2.3, hitWallPlayer.z, 'special');
        return false;
      }

      this.catchRing.group.visible = false;
      hitWallPlayer.char.playAction('bump', { loop: false, dur: 0.45 });
      this._setPlayerMood(hitWallPlayer, 'steal', 1.6);
      if (bs.fromPlayer) this._setPlayerMood(bs.fromPlayer, 'shock', 1.4);
      this.particles.spawnBurst(bx, Math.max(0.9, by), bz, 22);
      this.sound.sfx('wallBlock');
      this._spawnComicPop('かべブロック!!', hitWallPlayer.x, 2.2, hitWallPlayer.z, hitWallPlayer.team === 'home' ? 'catch' : 'danger');
      if (hitWallPlayer.team === 'home') {
        this._triggerCrowdCheer(true, ['ナイスブロック!!', 'オォォーッ!!']);
      }
      const sideBounce = bx >= hitWallPlayer.x ? 1 : -1;
      this.ball.setPosition(bx, Math.max(this.ball.radius, by), bz - bs.outSign * 0.55);
      bs.mode = 'loose';
      bs.carrier = null;
      bs.fromFreeKick = false;
      bs.fkWallPlayers = null;
      bs.lastTouchTeam = hitWallPlayer.team;
      bs.looseVx = sideBounce * (3.6 + Math.random() * 2.6);
      bs.looseVy = 3.2 + Math.random() * 1.4;
      bs.looseVz = -bs.outSign * (5.5 + Math.random() * 2.4);
      bs.loosePickupDelay = 0.16;
      bs.looseReason = 'wallBlock';
      return true;
    },

    /** シュート飛来中のGK対決・セーブ・ダイブ開始判定（セーブ／対決突入で true） */
    _updateShotKeeperDefense(bs, bz, defendGK) {
      const gkSaveZ = bs.goalZ - bs.outSign * 1.65;
      if (bs.isSpecial && bs.specialClashPending && !bs.goalLineChecked) {
        if ((bz - gkSaveZ) * bs.outSign >= 0) {
          bs.goalLineChecked = true;
          bs.specialClashPending = false;
          this.catchRing.group.visible = false;
          this._startSpecialClash(defendGK);
          return true;
        }
      }
      if (!bs.isSpecial && !bs.goalLineChecked && bs.shotOutcome !== 'post' && bs.shotOutcome !== 'missOut' && (!bs.willScore || bs.caughtByTap)) {
        if ((bz - gkSaveZ) * bs.outSign >= 0) {
          bs.goalLineChecked = true;
          this.catchRing.group.visible = false;
          if (!bs.gkDove) {
            bs.gkDove = true;
            defendGK.rotY = defendGK.team === 'away' ? 0 : Math.PI;
            defendGK.char.root.rotation.y = defendGK.rotY;
            const relX = bs.goalCrossPos.x - defendGK.x;
            const localHitX = defendGK.team === 'away' ? relX : -relX;
            defendGK.char.playAction('keeperDive', {
              hitX: clamp(localHitX, -3.8, 3.8),
              hitY: clamp(bs.goalCrossPos.y, 0.7, 2.75),
              dur: 0.22,
              loop: false
            });
          }
          defendGK.char.snapKeeperDivePeak();
          this._onKeeperCatch(defendGK);
          if (defendGK.team === 'home') {
            this._triggerCrowdCheer(true, ['ナイスキーパー!!', 'ワァァァーッ!!', 'スゴイッ!!'], { force: true });
          }
          return true;
        }
      }

      const timeToGkSave = bs.isSpecial
        ? (this._computeSpecialGkArrivalTime(bs) - bs.t)
        : (bs.dur * bs.pGoalLine * clamp(1 - 1.65 / Math.max(2.5, Math.abs(bs.goalZ - bs.startPos.z)), 0.15, 0.98) - bs.t);
      const waitSpecialCatch = bs.isSpecial && !bs.specialCatchAttempted && (
        (!this.simMode && bs.shotTeam === 'away') ||
        (this.simMode && this.forceSpecialClashMode === 'timing')
      );
      const diveLeadSec = waitSpecialCatch ? 0.14 : 0.44;
      if (!bs.gkDove && !bs.specialClashPending && timeToGkSave <= diveLeadSec && bs.shotOutcome !== 'missOut') {
        bs.gkDove = true;
        defendGK.rotY = defendGK.team === 'away' ? 0 : Math.PI;
        defendGK.char.root.rotation.y = defendGK.rotY;
        const relX = bs.goalCrossPos.x - defendGK.x;
        const localHitX = defendGK.team === 'away' ? relX : -relX;
        const diveX = bs.willScore ? clamp(localHitX * 0.52, -2.5, 2.5) : clamp(localHitX, -3.8, 3.8);
        defendGK.char.playAction('keeperDive', {
          hitX: diveX,
          hitY: clamp(bs.goalCrossPos.y, 0.7, 2.75),
          dur: Math.max(0.22, timeToGkSave - 0.03),
          loop: false
        });
      }
      return false;
    },

    /** ゴールライン通過時の厳密枠内・ポスト・外枠・セーブ判定（シュート終了時は true） */
    _resolveShotGoalLineCross(bs, bx, by, bz, defendGK) {
      const halfGW = this.PITCH.goalWidth / 2;
      const goalH = this.PITCH.goalHeight;
      bs.goalLineChecked = true;
      this.catchRing.group.visible = false;

      const dzSpan = bz - bs.prevPos.z;
      const ratio = Math.abs(dzSpan) > 0.0001 ? clamp((bs.goalZ - bs.prevPos.z) / dzSpan, 0, 1) : 1;
      const cx = (bs.willScore && bs.shotOutcome === 'goal')
        ? bs.goalCrossPos.x
        : (bs.prevPos.x + (bx - bs.prevPos.x) * ratio);
      const cy = (bs.willScore && bs.shotOutcome === 'goal')
        ? bs.goalCrossPos.y
        : (bs.prevPos.y + (by - bs.prevPos.y) * ratio);
      const startedInsidePitch = (bs.startPos.z - bs.goalZ) * bs.outSign < -0.1;

      if (bs.isSpecial) {
        bs.enteredGoalFrame = true;
        this.ball.group.visible = true;
        this.specialVfx.setWarpHidden(false);
        this.specialVfx.setIceFrozen(false);
        if (this.simMode && this.cb.onSimCatchState) this.cb.onSimCatchState('hidden');
        this._setPlayerMood(defendGK, 'shock', 2.4);
        if (defendGK.char.action.type !== 'keeperEarlyFail') {
          defendGK.char.playAction('tumble', { loop: false, dur: 1.15 });
        }
        return false;
      }

      const hitSidePost = Math.abs(Math.abs(cx) - halfGW) <= 0.38 && cy <= goalH + 0.30;
      const hitCrossbar = Math.abs(cx) <= halfGW + 0.32 && Math.abs(cy - goalH) <= 0.32;
      if (bs.shotOutcome === 'post' || hitSidePost || hitCrossbar) {
        if (bs.fromPlayer) this._setPlayerMood(bs.fromPlayer, 'shock', 1.4);
        this.sound.sfx('post');
        this.sound.say('postHit', { priority: 2, queueAfterCurrent: true });
        this._triggerCrowdCheer(true, ['オォォーッ!!', 'おしいっ!!']);
        this._spawnComicPop('カーン!!', cx, Math.min(goalH + 0.4, cy + 0.5), bs.goalZ, 'danger');
        this.particles.spawnBurst(cx, Math.min(goalH, cy), bs.goalZ, 22);
        this.ball.setPosition(cx, Math.max(this.ball.radius, cy), bs.goalZ - bs.outSign * 0.45);
        bs.mode = 'loose';
        bs.lastTouchTeam = bs.shotTeam;
        bs.looseVx = (cx >= 0 ? 1 : -1) * (4.2 + Math.random() * 2.5);
        bs.looseVy = 3.8 + Math.random() * 1.4;
        bs.looseVz = -bs.outSign * (7.2 + Math.random() * 2.4);
        bs.loosePickupDelay = 0;
        bs.looseReason = 'post';
        return true;
      }

      const insideFrame =
        startedInsidePitch &&
        Math.abs(cx) <= (halfGW - this.ball.radius * 0.65) &&
        cy >= 0 &&
        cy <= (goalH - this.ball.radius * 0.5);

      if (!insideFrame || bs.shotOutcome === 'missOut') {
        this.sound.sfx('miss');
        this.sound.say('shotMiss', { priority: 2, queueAfterCurrent: true });
        this._spawnComicPop('わくの そと!!', cx, Math.min(goalH + 0.9, cy + 0.6), bs.goalZ, 'normal');
        const outSide = cx >= 0 ? 1 : -1;
        const wentOverBar = Math.abs(cx) <= halfGW && cy > (goalH - this.ball.radius * 0.5);
        if (wentOverBar) {
          this.ball.setPosition(cx, this.ball.radius, bs.goalZ + bs.outSign * (this.PITCH.goalDepth + 1.2));
        } else {
          this.ball.setPosition(outSide * Math.max(halfGW + 0.85, Math.abs(cx)), this.ball.radius, bs.goalZ + bs.outSign * 0.95);
        }
        this._startOutPause('goalKick', defendGK.team, outSide, 'shotMiss');
        return true;
      }

      if (!bs.willScore || bs.caughtByTap) {
        defendGK.char.snapKeeperDivePeak();
        this._onKeeperCatch(defendGK);
        if (defendGK.team === 'home') {
          this._triggerCrowdCheer(true, ['ナイスキーパー!!', 'ワァァァーッ!!', 'スゴイッ!!'], { force: true });
        }
        return true;
      }

      bs.enteredGoalFrame = true;
      return false;
    },

    /** シュート飛翔・FK壁判定・GKセーブ／ひっさつ対決・ゴールライン厳密判定・ネット破壊更新 */
    _updateShotBall(dt) {
      const bs = this.ballState;
      bs.prevPos.copy(this.ball.group.position);
      bs.t += dt;
      const p = clamp(bs.t / Math.max(0.05, bs.dur), 0, 1);
      const halfGW = this.PITCH.goalWidth / 2;
      const goalH = this.PITCH.goalHeight;
      const backNetZ = bs.goalZ + bs.outSign * this.PITCH.goalDepth;
      const goalObj = bs.goalZ < 0 ? this.stadium.northGoal : this.stadium.southGoal;

      let bx, by, bz;
      if (p <= bs.pGoalLine) {
        const q = clamp(p / Math.max(0.05, bs.pGoalLine), 0, 1);
        if (bs.isSpecial) {
          const sp = this._evalSpecialShotPos(bs, q);
          bx = sp.x; by = sp.y; bz = sp.z;
        } else {
          if (bs.curveApplied && bs.curveDir !== 0) {
            const span = Math.max(0.05, 1 - bs.curveStartQ);
            const u = clamp((q - bs.curveStartQ) / span, 0, 1);
            const inv = 1 - u;
            bx = inv * inv * bs.curveStartX + 2 * inv * u * bs.curveCtrlX + u * u * bs.goalCrossPos.x;
          } else {
            bx = bs.startPos.x + (bs.goalCrossPos.x - bs.startPos.x) * q;
          }
          bz = bs.startPos.z + (bs.goalCrossPos.z - bs.startPos.z) * q;
          by = bs.startPos.y + (bs.goalCrossPos.y - bs.startPos.y) * q + Math.sin(q * Math.PI) * bs.arcH;
        }
      } else {
        const q2 = clamp((p - bs.pGoalLine) / Math.max(0.05, 1 - bs.pGoalLine), 0, 1);
        bx = bs.goalCrossPos.x + (bs.endPos.x - bs.goalCrossPos.x) * q2;
        bz = bs.goalCrossPos.z + (bs.endPos.z - bs.goalCrossPos.z) * q2;
        by = bs.goalCrossPos.y + (bs.endPos.y - bs.goalCrossPos.y) * q2;
      }

      by = Math.max(this.ball.radius, by);
      this.ball.setPosition(bx, by, bz);
      this.ball.mesh.rotation.x += dt * (bs.isSpecial ? 28 : 16 * (bs.speedMult || 1));
      this.ball.mesh.rotation.y += dt * (bs.isSpecial ? 18 : (bs.curveApplied ? bs.curveDir * 34 : 6 * (bs.speedMult || 1)));
      if (!bs.isSpecial && bs.curveApplied && !bs.goalLineChecked) {
        bs.curveTrailTimer -= dt;
        if (bs.curveTrailTimer <= 0) {
          bs.curveTrailTimer = 0.036;
          this.particles.spawnTrail(bx, by, bz, 0.85);
        }
      }
      this.ball.update(dt, this.clockTime, this.particles);

      // 1. フリーキック壁の当たり判定
      if (this._checkFreeKickWallHit(bs, bx, by, bz, p)) return;

      // 2. ひっさつ専用VFX・紅蓮の爪・衝撃波リング更新
      if (bs.isSpecial) {
        this._tmpVec.subVectors(this.ball.group.position, bs.prevPos);
        if (this._tmpVec.lengthSq() > 0.0001) this._tmpVec.normalize();
        else this._tmpVec.set(0, 0, bs.outSign);
        this.specialVfx.update(dt, this.ball.group.position, this.camera, this._tmpVec);

        if (
          bs.specialId === 'crimson_fang' &&
          !bs.clawTriggered &&
          ((bz - bs.clawTriggerZ) * bs.outSign >= 0 || p >= bs.pGoalLine * 0.56)
        ) {
          bs.clawTriggered = true;
          const clawZ = bs.goalZ - bs.outSign * 2.6;
          this.specialVfx.triggerCrimsonClaw(bs.goalCrossPos.x, bs.goalCrossPos.y + 0.2, clawZ, bs.outSign);
          this.sound.sfx('slash');
          this._spawnComicPop('ザシュッ!!', bs.goalCrossPos.x, bs.goalCrossPos.y + 1.2, clawZ, 'danger');
        }

        bs.shockTimer -= dt;
        if (bs.shockTimer <= 0) {
          bs.shockTimer = 0.10;
          const shockCol = (bs.specialShotDef && bs.specialShotDef.shockColor) || (bs.shotTeam === 'home' ? '#fde047' : '#ef4444');
          this.shockwaves.spawn(this.ball.group.position, this._tmpVec, shockCol);
        }
      }

      // 3. 敵通常シュート時のボール追従キャッチリング表示
      if (
        bs.shotTeam === 'away' &&
        !bs.isSpecial &&
        !bs.caughtByTap &&
        !bs.goalLineChecked &&
        bs.shotOutcome !== 'post' &&
        bs.shotOutcome !== 'missOut'
      ) {
        this.catchRing.group.visible = true;
        this.catchRing.group.position.copy(this.ball.group.position);
        this.catchRing.ring1.rotation.z += dt * 5;
        this.catchRing.ring2.rotation.x += dt * 4;
        this.catchRing.group.scale.setScalar(1.0 + Math.sin(this.clockTime * 18) * 0.14);
      } else {
        this.catchRing.group.visible = false;
      }

      // 4. GK対決・セーブ・ダイブ開始判定
      const defendGK = bs.shotTeam === 'home' ? this.awayPlayers[0] : this.homePlayers[0];
      if (this._updateShotKeeperDefense(bs, bz, defendGK)) return;

      // 5. ゴールライン通過時の厳密枠内・ポスト・外枠判定
      const crossedGoalLine = !bs.goalLineChecked && (
        ((bs.prevPos.z - bs.goalZ) * bs.outSign <= 0 && (bz - bs.goalZ) * bs.outSign >= 0) ||
        p >= bs.pGoalLine
      );
      if (crossedGoalLine && this._resolveShotGoalLineCross(bs, bx, by, bz, defendGK)) return;

      // 6. ひっさつシュートのゴール奥ネット突き破り演出
      const netContactZ = backNetZ - bs.outSign * this.ball.radius;
      if (bs.isSpecial && bs.enteredGoalFrame && !bs.netRipped && (bz - netContactZ) * bs.outSign >= 0) {
        bs.netRipped = true;
        const dzNet = bz - bs.prevPos.z;
        const tNet = Math.abs(dzNet) > 0.0001 ? clamp((netContactZ - bs.prevPos.z) / dzNet, 0, 1) : 1;
        const hitX = clamp(bs.prevPos.x + (bx - bs.prevPos.x) * tNet, -(halfGW - 0.7), halfGW - 0.7);
        const hitY = clamp(bs.prevPos.y + (by - bs.prevPos.y) * tNet, 0.9, goalH - 0.5);
        bs.netRipPos.set(hitX, hitY, backNetZ);
        this.netRip.ripAt(hitX, hitY, backNetZ, bs.outSign);
        goalObj.triggerShake(1.5);
        this.sound.sfx('netRip');
        this.particles.spawnBurst(hitX, hitY, backNetZ, 38);
        this._spawnComicPop('ブチやぶったーー!!', hitX, hitY + 0.9, backNetZ, 'special');
      }

      // 7. 飛行完了
      if (p >= 1) {
        this.catchRing.group.visible = false;
        if (bs.enteredGoalFrame) {
          this._onGoalScored(bs.shotTeam, bs.fromPlayer, bs.goalCrossPos.x, bs.goalZ, bs.isSpecial);
        } else {
          this._onKeeperCatch(defendGK);
        }
      }
    },

    /** ルーズボールの物理バウンド・ラインアウト判定・選手回収更新 */
    _updateLooseBall(dt) {
      const bs = this.ballState;
      const pos = this.ball.group.position;
      if (bs.loosePickupDelay > 0) {
        bs.loosePickupDelay = Math.max(0, bs.loosePickupDelay - dt);
      }
      bs.looseVy -= 15 * dt;
      let nx = pos.x + bs.looseVx * dt;
      let ny = pos.y + bs.looseVy * dt;
      let nz = pos.z + bs.looseVz * dt;
      if (ny <= this.ball.radius) {
        ny = this.ball.radius;
        if (Math.abs(bs.looseVy) > 0.65) {
          bs.looseVy = -bs.looseVy * 0.44;
          bs.looseVx *= 0.87;
          bs.looseVz *= 0.87;
        } else {
          bs.looseVy = 0;
          const rollDamp = Math.pow(0.46, dt);
          bs.looseVx *= rollDamp;
          bs.looseVz *= rollDamp;
          if (bs.looseVx * bs.looseVx + bs.looseVz * bs.looseVz < 0.015) {
            bs.looseVx = 0;
            bs.looseVz = 0;
          }
        }
      }

      const halfGW = this.PITCH.goalWidth / 2;
      const goalH = this.PITCH.goalHeight;
      if (Math.abs(nz) >= this.PITCH.halfL - 0.35 && Math.abs(Math.abs(nx) - halfGW) <= 0.42 && ny <= goalH + 0.25) {
        this.sound.sfx('post');
        nz = clamp(nz, -this.PITCH.halfL + 0.55, this.PITCH.halfL - 0.55);
        bs.looseVz = -bs.looseVz * 0.58;
      } else if (nz <= -this.PITCH.halfL) {
        const touchTeam = bs.lastTouchTeam || bs.lastTeam;
        const outSide = nx >= 0 ? 1 : -1;
        this.ball.setPosition(clamp(nx, -this.PITCH.halfW + 0.5, this.PITCH.halfW - 0.5), this.ball.radius, -this.PITCH.halfL - 0.45);
        this._startOutPause(touchTeam === 'away' ? 'cornerKick' : 'goalKick', touchTeam === 'away' ? 'home' : 'away', outSide, bs.looseReason || 'out');
        return;
      } else if (nz >= this.PITCH.halfL) {
        const touchTeam = bs.lastTouchTeam || bs.lastTeam;
        const outSide = nx >= 0 ? 1 : -1;
        this.ball.setPosition(clamp(nx, -this.PITCH.halfW + 0.5, this.PITCH.halfW - 0.5), this.ball.radius, this.PITCH.halfL + 0.45);
        this._startOutPause(touchTeam === 'home' ? 'cornerKick' : 'goalKick', touchTeam === 'home' ? 'away' : 'home', outSide, bs.looseReason || 'out');
        return;
      } else if (nx <= -this.PITCH.halfW || nx >= this.PITCH.halfW) {
        const touchTeam = bs.lastTouchTeam || bs.lastTeam;
        const throwTeam = touchTeam === 'home' ? 'away' : 'home';
        const outSide = nx >= 0 ? 1 : -1;
        const outZ = clamp(nz, -this.PITCH.halfL + 4.0, this.PITCH.halfL - 4.0);
        this.ball.setPosition(outSide * (this.PITCH.halfW + 0.45), this.ball.radius, outZ);
        this._startOutPause('throwIn', throwTeam, outSide, bs.looseReason || 'touchOut', outZ);
        return;
      }

      this.ball.setPosition(nx, ny, nz);
      this.ball.mesh.rotation.x += bs.looseVz * dt * 2.5;
      this.ball.mesh.rotation.z -= bs.looseVx * dt * 2.5;
      this.ball.update(dt, this.clockTime, this.particles);

      if (bs.loosePickupDelay <= 0) {
        for (let i = 0; i < this.players.length; i++) {
          const p = this.players[i];
          if (p.sentOff || p.stunTimer > 0) continue;
          if (dist2D(p.x, p.z, nx, nz) < 1.85 && ny < 1.5) {
            if (p.isGK) {
              this._restartByKeeper(p);
            } else {
              const prevTeam = this.possessionState ? this.possessionState.team : null;
              bs.mode = 'carried';
              bs.carrier = p;
              bs.lastTeam = p.team;
              bs.lastTouchTeam = p.team;
              if (prevTeam !== p.team) {
                this._resetPassCombo();
                this._resetPossessionProgress(p.team, { grace: p.team === 'home' });
              }
              this.enemyActionCooldown = 1.0;
              this._clearMoveTarget();
            }
            return;
          }
        }
      }
    }
  });
})(window);
