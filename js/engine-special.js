/**
 * ひっさつシュート拡張モジュール（MatchEngine プロトタイプ拡張）
 * 責務：
 *  - ひっさつシュート専用シミュレーター（タイトル隅ボタンから起動）
 *  - 7種のひっさつ弾道計算（直線・稲妻ジグザグ・虹アーチ・隕石急降下・3D螺旋）
 *  - 20%キーパーキャッチ＆ブルブル焦らし対決 → 50%吹っ飛ばしゴール／50%ミラクルセーブ
 */
(function (root) {
  'use strict';

  const SoccerGame = (root.SoccerGame = root.SoccerGame || {});
  const MatchEngine = SoccerGame.MatchEngine;
  if (!MatchEngine) return;

  const { clamp } = SoccerGame.MathUtil;
  // _evalSpecialShotPos の pure 呼び出し（二分探索のGK到達時刻計算）用・GCゼロ共有返却オブジェクト
  const _purePosOut = { x: 0, y: 0, z: 0 };

  Object.assign(MatchEngine.prototype, {
    /* =====================================================================
       ひっさつシュート専用シミュレーター
       ===================================================================== */

    /** ひっさつシミュレーター待機画面へ移行 */
    enterSpecialSimMode() {
      this.simMode = true;
      this.setPieceSimMode = false;
      this.paused = false;
      this.scores.home = 0;
      this.scores.away = 0;
      this.replay.stop();
      this.ball.group.visible = true;
      this.ball.clearSpecialAura();
      this.specialVfx.clear();
      this.netRip.reset();
      this._clearMoveTarget();
      this.catchRing.group.visible = false;
      this.goalTapGuide.group.visible = false;
      this.specialClash.active = false;
      this.pendingSpecialShot = null;
      this.sound.stopVoice();
      this.sound.setBgm('firstHalf');
      this._setupSimIdleScene();
      if (this.cb.onBannerHide) this.cb.onBannerHide();
      if (this.cb.onCutinHide) this.cb.onCutinHide();
      if (this.cb.onReplayState) this.cb.onReplayState(false, 0);
      if (this.cb.onSimCatchState) this.cb.onSimCatchState('hidden');
      if (this.cb.onSimState) this.cb.onSimState(true, false);
    },

    /** シミュレーター終了してタイトル画面へ戻す */
    exitSpecialSimMode() {
      this.simMode = false;
      this.returnToTitle();
      if (this.cb.onBannerHide) this.cb.onBannerHide();
      if (this.cb.onCutinHide) this.cb.onCutinHide();
      if (this.cb.onSimCatchState) this.cb.onSimCatchState('hidden');
      if (this.cb.onSimState) this.cb.onSimState(false, false);
    },

    /** シミュレーター演出を中断して技選択パネルへ即座に戻る */
    stopSpecialSimPlayback() {
      if (!this.simMode) return;
      this.sound.stopVoice();
      this._returnToSimIdle();
    },

    /** シミュレーター待機時のピッチ配置とカメラを初期化 */
    _setupSimIdleScene() {
      this.enterPhase('simIdle');
      this._resetPositionsForKickoff('home');
      this.stadium.updateScoreboard(0, 0, 'れんしゅう', 'ひっさつ');
      this.camera.position.set(0, 18, 22);
      this._camCurLook.set(0, 1.8, -14);
      this.camera.lookAt(this._camCurLook);
    },

    /** 1本のシミュレーション再生完了後に技選択状態へ復帰 */
    _returnToSimIdle() {
      this.replay.stop();
      this.ball.group.visible = true;
      this.ball.clearSpecialAura();
      this.specialVfx.clear();
      this.netRip.reset();
      this.specialClash.active = false;
      this.pendingSpecialShot = null;
      this.forceSpecialClashMode = null;
      this.forceSpecialShotId = null;
      if (this.cb.onBannerHide) this.cb.onBannerHide();
      if (this.cb.onCutinHide) this.cb.onCutinHide();
      if (this.cb.onReplayState) this.cb.onReplayState(false, 0);
      if (this.cb.onSimCatchState) this.cb.onSimCatchState('hidden');
      this._setupSimIdleScene();
      if (this.cb.onSimState) this.cb.onSimState(true, false);
    },

    /** 指定したひっさつ技・距離・GK対決モード・撃つチーム（キミ／ライバル両対応）でシミュレーション発射 */
    runSpecialSim(shotId, distMode = 'mid', clashMode = 'none', teamOverride = null) {
      if (!this.simMode) this.simMode = true;
      const shotDef = this.cfg.SPECIAL_SHOT_BY_ID[shotId] || this.cfg.SPECIAL_SHOTS.home[0];
      const team = (teamOverride === 'home' || teamOverride === 'away')
        ? teamOverride
        : (shotDef.defaultTeam || 'home');
      const targetGoalZ = team === 'home' ? -this.PITCH.halfL : this.PITCH.halfL;
      const outSign = targetGoalZ < 0 ? -1 : 1; // 北:-1, 南:+1

      this.paused = false;
      this.scores.home = 0;
      this.scores.away = 0;
      this.replay.stop();
      this.replay.clear();
      this.ball.group.visible = true;
      this.ball.clearSpecialAura();
      this.specialVfx.clear();
      this.netRip.reset();
      this._clearMoveTarget();
      this.specialClash.active = false;
      this.pendingSpecialShot = null;
      this.sound.stopVoice();
      if (this.cb.onBannerHide) this.cb.onBannerHide();
      if (this.cb.onCutinHide) this.cb.onCutinHide();
      if (this.cb.onReplayState) this.cb.onReplayState(false, 0);

      // 距離設定（ゴールからの距離：ちかい15m / ふつう28m / とおい43m）
      const distMap = { near: 15, mid: 28, far: 43 };
      const dist = distMap[distMode] || 28;
      const shooterZ = clamp(targetGoalZ - outSign * dist, -this.PITCH.halfL + 6, this.PITCH.halfL - 6);

      const attackList = team === 'home' ? this.homePlayers : this.awayPlayers;
      const defendList = team === 'home' ? this.awayPlayers : this.homePlayers;
      const shooter = attackList.find(p => p.num === '10') || attackList.find(p => p.role === 'ST') || attackList[1];
      const defendGK = defendList[0];

      // 軌道とエフェクトが見やすいよう、キッカーと守備GKを中央へ、他選手は左右サイドへすっきり配置
      let sideIdx = 0;
      this.players.forEach(p => {
        p.sentOff = false;
        p.yellowCards = 0;
        this._resetPlayerTransientState(p);
        p.yellowBadge.group.visible = false;
        p.char.root.visible = true;
        p.char.bodyRoot.position.set(0, 0, 0);
        this._setPlayerMood(p, 'normal', 0);

        if (p === shooter) {
          p.x = 0;
          p.z = shooterZ;
          p.rotY = outSign < 0 ? Math.PI : 0;
          p.char.playAction('idle', { loop: true });
        } else if (p === defendGK) {
          p.x = 0;
          p.z = targetGoalZ - outSign * 2.0;
          p.rotY = outSign < 0 ? 0 : Math.PI;
          p.char.playAction('keeperIdle', { loop: true });
        } else if (p.isGK) {
          p.x = 0;
          p.z = -targetGoalZ + outSign * 2.2;
          p.rotY = outSign < 0 ? Math.PI : 0;
          p.char.playAction('keeperIdle', { loop: true });
        } else {
          const lr = (sideIdx % 2 === 0) ? -1 : 1;
          const row = Math.floor(sideIdx / 2);
          p.x = clamp(lr * (11.5 + (row % 3) * 3.8), -this.PITCH.halfW + 2.5, this.PITCH.halfW - 2.5);
          p.z = clamp(shooterZ + (row - 4) * 5.2, -this.PITCH.halfL + 6, this.PITCH.halfL - 6);
          p.rotY = Math.atan2(0 - p.x, shooterZ - p.z);
          p.char.playAction('idle', { loop: true });
          sideIdx++;
        }
        p.char.root.position.set(p.x, 0, p.z);
        p.char.root.rotation.set(0, p.rotY, 0);
      });

      this.ballState.mode = 'carried';
      this.ballState.carrier = shooter;
      this.ballState.lastTeam = team;
      this.ball.setPosition(shooter.x, this.ball.radius, shooter.z + outSign * 0.72);

      // リプレイ冒頭で「通常ボールで構えてから発射瞬間に変化する」流れを再現するため通常フレームを少しだけ先行記録
      this.replay.record(0.01, this.players, this.ball, true, false, 0);
      this.replay.record(0.32, this.players, this.ball, true, false, 0);

      // カメラをキッカー付近へ寄せてカットインへの移行を滑らかにする
      const camSide = team === 'home' ? 1 : -1;
      this.camera.position.set(shooter.x + 6.5, 4.2, shooter.z + camSide * 9.0);
      this._camCurLook.set(shooter.x, 1.3, shooter.z);
      this.camera.lookAt(this._camCurLook);

      this.tension[team] = this.cfg.TENSION.max;
      this.forceSpecialShotId = shotDef.id;
      this.forceSpecialClashMode =
        clashMode === 'break' ? 'break'
        : (clashMode === 'save' ? 'save'
          : (clashMode === 'timing' ? 'timing' : 'none'));

      if (this.cb.onSimCatchState) this.cb.onSimCatchState('hidden');
      this.enterPhase('playing');
      if (this.cb.onSimState) this.cb.onSimState(true, true);
      this._initiateShot(shooter);
    },

    /* =====================================================================
       全14種のひっさつシュート専用軌道計算（pure=true時は副作用なし・GCゼロ返却）
       ===================================================================== */

    /** 全14種のひっさつシュートそれぞれの専用軌道座標を算出（q: 0=発射 -> 1=ゴールライン通過点） */
    _evalSpecialShotPos(bs, q, pure = false) {
      const sid = bs.specialId;
      const sx = bs.startPos.x, sy = bs.startPos.y, sz = bs.startPos.z;
      const gx = bs.goalCrossPos.x, gy = bs.goalCrossPos.y, gz = bs.goalCrossPos.z;
      const halfW = this.PITCH.halfW;
      const out = pure ? _purePosOut : { x: 0, y: 0, z: 0 };

      // 1. 稲妻ジグザグ軌道（サンダーボルト）
      if (sid === 'thunder_bolt' && bs.zigzagPts.length >= 2) {
        const segCount = bs.zigzagPts.length - 1;
        const scaled = clamp(q, 0, 1) * segCount;
        const idx = Math.min(segCount - 1, Math.floor(scaled));
        const localT = scaled - idx;
        const pA = bs.zigzagPts[idx];
        const pB = bs.zigzagPts[idx + 1];
        if (!pure && idx > bs.zigzagCornerPassed && idx < segCount) {
          bs.zigzagCornerPassed = idx;
          this.particles.spawnBurst(pA.x, pA.y, pA.z, 14);
          this._tmpVec.subVectors(pB, pA).normalize();
          this.shockwaves.spawn(pA, this._tmpVec, '#fde047');
        }
        out.x = pA.x + (pB.x - pA.x) * localT;
        out.y = pA.y + (pB.y - pA.y) * localT;
        out.z = pA.z + (pB.z - pA.z) * localT;
        return out;
      }

      // 2. 虹アーチ軌道（ミラクルレインボー砲）
      if (sid === 'miracle_rainbow') {
        out.x = sx + (gx - sx) * q;
        out.y = sy + (gy - sy) * q + Math.sin(q * Math.PI) * bs.arcH;
        out.z = sz + (gz - sz) * q;
        return out;
      }

      // 3. 上空へ上昇→頂点からゴールへななめ急降下（ギャラクシーメテオ）
      if (sid === 'galaxy_meteor') {
        const qSplit = 0.40;
        const ax = bs.meteorApex.x, ay = bs.meteorApex.y, az = bs.meteorApex.z;
        if (q <= qSplit) {
          const u = q / qSplit;
          const e = 1 - (1 - u) * (1 - u);
          out.x = sx + (ax - sx) * e;
          out.y = sy + (ay - sy) * e;
          out.z = sz + (az - sz) * e;
          return out;
        }
        if (!pure && !bs.meteorApexTriggered) {
          bs.meteorApexTriggered = true;
          this.specialVfx.triggerMeteorApex(ax, ay, az, this.camera);
          this.particles.spawnBurst(ax, ay, az, 26);
          this.sound.sfx('meteor');
          this._spawnComicPop('きゅうこうか!!', ax, ay, az, 'special');
        }
        const u = (q - qSplit) / (1 - qSplit);
        const e = u * u * 0.55 + u * 0.45;
        out.x = ax + (gx - ax) * e;
        out.y = ay + (gy - ay) * e;
        out.z = az + (gz - az) * e;
        return out;
      }

      // 4. 黒い風の3D螺旋軌道（ダークハリケーン砲）
      if (sid === 'dark_hurricane') {
        const baseX = sx + (gx - sx) * q;
        const baseY = sy + (gy - sy) * q;
        const baseZ = sz + (gz - sz) * q;
        const dx = gx - sx;
        const dz = gz - sz;
        const len = Math.max(1, Math.hypot(dx, dz));
        const rx = -dz / len;
        const rz = dx / len;
        const env = Math.sin(q * Math.PI);
        const theta = q * Math.PI * 2 * 3.5 * (bs.helixDir || 1);
        const r = bs.helixRadius || 2.2;
        const ox = Math.cos(theta) * r * env;
        const oy = Math.sin(theta) * (r * 0.58) * env + 1.15 * env;
        let nz = baseZ + rz * ox * 0.35;
        if (q < 0.97) {
          nz = bs.outSign < 0 ? Math.max(gz + 0.25, nz) : Math.min(gz - 0.25, nz);
        }
        out.x = baseX + rx * ox;
        out.y = Math.max(this.ball.radius + 0.15, baseY + oy);
        out.z = nz;
        return out;
      }

      // 5. 紅蓮の爪フェイント＋直後に急加速して伸びてくる軌道（クリムゾンファング）
      if (sid === 'crimson_fang') {
        const qEff = q < 0.56 ? (q * 0.88) : (0.4928 + ((q - 0.56) / 0.44) * 0.5072);
        out.x = sx + (gx - sx) * qEff;
        out.y = sy + (gy - sy) * qEff + Math.sin(qEff * Math.PI) * 0.22;
        out.z = sz + (gz - sz) * qEff;
        return out;
      }

      // 6. 氷結ストップフェイント（アイスフリーズ）：中盤でピタッと0.37秒凍って停止→氷砕け急発進！
      if (sid === 'ice_freeze') {
        let zFrac;
        if (q < 0.45) {
          zFrac = (q / 0.45) * 0.58;
        } else if (q <= 0.70) {
          zFrac = 0.58;
        } else {
          const u = (q - 0.70) / 0.30;
          zFrac = 0.58 + (u * 0.65 + u * u * 0.35) * 0.42;
        }
        const px = sx + (gx - sx) * zFrac;
        const py = sy + (gy - sy) * zFrac + Math.sin(zFrac * Math.PI) * 0.92;
        const pz = sz + (gz - sz) * zFrac;
        if (!pure) {
          if (q >= 0.45 && q <= 0.70 && !bs.iceFreezeTriggered) {
            bs.iceFreezeTriggered = true;
            this.specialVfx.setIceFrozen(true);
            this.particles.spawnBurst(px, py, pz, 18);
            this.sound.sfx('freeze');
            this._spawnComicPop('カチーン!!', px, py + 1.1, pz, 'steal');
          } else if (q > 0.70 && !bs.iceShatterTriggered) {
            bs.iceShatterTriggered = true;
            this.specialVfx.triggerIceShatter(px, py, pz);
            this.particles.spawnBurst(px, py, pz, 28);
            this.sound.sfx('shatter');
            this._spawnComicPop('パリンッ!!', px, py + 1.15, pz, 'special');
          }
        }
        out.x = px; out.y = py; out.z = pz;
        return out;
      }

      // 7. 瞬間移動ワープ（ファントムワープ）：2回シュンッと消失＆瞬間移動してGK手前から飛び出し！
      if (sid === 'phantom_warp') {
        let zFrac;
        let lat = 0;
        const side = bs.warpSide || 1;
        if (q < 0.24) {
          zFrac = (q / 0.24) * 0.30;
        } else if (q < 0.44) {
          zFrac = 0.30 + ((q - 0.24) / 0.20) * 0.24;
        } else if (q < 0.56) {
          zFrac = 0.54 + ((q - 0.44) / 0.12) * 0.08;
          lat = side * 2.4;
        } else if (q < 0.73) {
          zFrac = 0.62 + ((q - 0.56) / 0.17) * 0.14;
        } else {
          zFrac = 0.76 + ((q - 0.73) / 0.27) * 0.24;
        }
        const px = clamp(sx + (gx - sx) * zFrac + lat, -halfW + 2.2, halfW - 2.2);
        const py = sy + (gy - sy) * zFrac + Math.sin(zFrac * Math.PI) * 0.65;
        const pz = sz + (gz - sz) * zFrac;
        if (!pure) {
          if (q >= 0.24 && bs.warpPhase === 0) {
            bs.warpPhase = 1;
            this.specialVfx.triggerWarpPortal(px, py, pz, this.camera);
            this.specialVfx.setWarpHidden(true);
            this.ball.group.visible = false;
            this.sound.sfx('warp');
          } else if (q >= 0.44 && bs.warpPhase === 1) {
            bs.warpPhase = 2;
            this.ball.group.visible = true;
            this.specialVfx.setWarpHidden(false);
            this.specialVfx.resetTrail({ x: px, y: py, z: pz });
            this.specialVfx.triggerWarpPortal(px, py, pz, this.camera);
            this.sound.sfx('warp');
            this._spawnComicPop('シュンッ!!', px, py + 1.0, pz, 'steal');
          } else if (q >= 0.56 && bs.warpPhase === 2) {
            bs.warpPhase = 3;
            this.specialVfx.triggerWarpPortal(px, py, pz, this.camera);
            this.specialVfx.setWarpHidden(true);
            this.ball.group.visible = false;
            this.sound.sfx('warp');
          } else if (q >= 0.73 && bs.warpPhase === 3) {
            bs.warpPhase = 4;
            this.ball.group.visible = true;
            this.specialVfx.setWarpHidden(false);
            this.specialVfx.resetTrail({ x: px, y: py, z: pz });
            this.specialVfx.triggerWarpPortal(px, py, pz, this.camera);
            this.sound.sfx('warp');
            this._spawnComicPop('ここだっ!!', px, py + 1.15, pz, 'special');
          }
        }
        out.x = px; out.y = py; out.z = pz;
        return out;
      }

      // 8. 3段ホップバウンド（ジャンピングバウンドほう）：ポン・ポーン・ドーーーン！と弾んで急上昇突入！
      if (sid === 'jumping_bound') {
        const px = sx + (gx - sx) * q;
        const pz = sz + (gz - sz) * q;
        let py;
        if (q < 0.28) {
          py = this.ball.radius + Math.sin((q / 0.28) * Math.PI) * 2.6;
        } else if (q < 0.56) {
          py = this.ball.radius + Math.sin(((q - 0.28) / 0.28) * Math.PI) * 3.8;
        } else if (q < 0.80) {
          py = this.ball.radius + Math.sin(((q - 0.56) / 0.24) * Math.PI) * 4.5;
        } else {
          const u = (q - 0.80) / 0.20;
          py = this.ball.radius + (gy - this.ball.radius) * Math.sin(u * Math.PI * 0.5);
        }
        if (!pure) {
          if (q >= 0.28 && bs.bounceCount < 1) {
            bs.bounceCount = 1;
            this.specialVfx.triggerBounceRing(px, pz);
            this.dustPool.spawn(px, 0, pz, 5);
            this.sound.sfx('bounce');
            this._spawnComicPop('ポンッ!', px, 1.45, pz, 'steal');
          } else if (q >= 0.56 && bs.bounceCount < 2) {
            bs.bounceCount = 2;
            this.specialVfx.triggerBounceRing(px, pz);
            this.dustPool.spawn(px, 0, pz, 6);
            this.sound.sfx('bounce');
            this._spawnComicPop('ポーン!!', px, 1.6, pz, 'steal');
          } else if (q >= 0.80 && bs.bounceCount < 3) {
            bs.bounceCount = 3;
            this.specialVfx.triggerBounceRing(px, pz);
            this.dustPool.spawn(px, 0, pz, 8);
            this.sound.sfx('bounce');
            this._spawnComicPop('ドーーーン!!', px, 1.8, pz, 'special');
          }
        }
        out.x = px; out.y = py; out.z = pz;
        return out;
      }

      // 9. 超スロー蛇行変化球（ゆらゆらファントムバブル）：じらすような超遅球＆ふわふわ蛇行！
      if (sid === 'phantom_bubble') {
        const env = Math.sin(q * Math.PI);
        const ox = Math.sin(q * Math.PI * 5.0) * 2.2 * env;
        const oy = Math.sin(q * Math.PI * 3.5) * 1.15 * env + 1.55 * env;
        out.x = clamp(sx + (gx - sx) * q + ox, -halfW + 2.0, halfW - 2.0);
        out.y = Math.max(this.ball.radius + 0.2, sy + (gy - sy) * q + oy);
        out.z = sz + (gz - sz) * q;
        return out;
      }

      // 10. 超高速レーザー（マッハソニック）：他より圧倒的に速い音速加速弾道！
      if (sid === 'mach_sonic') {
        const qEff = q * 0.72 + q * q * 0.28;
        out.x = sx + (gx - sx) * qEff;
        out.y = sy + (gy - sy) * qEff + Math.sin(qEff * Math.PI) * 0.12;
        out.z = sz + (gz - sz) * qEff;
        return out;
      }

      // 11. 大バナナカーブ（トルネードブーメラン）：枠外へ大きく膨らんでからギュイーンと内側へ切れ込む！
      if (sid === 'tornado_boomerang') {
        const dir = bs.boomerangDir || 1;
        const amp = bs.boomerangAmp || 8.0;
        const curveEnv = Math.sin(Math.pow(clamp(q, 0, 1), 0.82) * Math.PI);
        out.x = clamp(sx + (gx - sx) * q + dir * amp * curveEnv, -halfW + 1.8, halfW - 1.8);
        out.y = sy + (gy - sy) * q + Math.sin(q * Math.PI) * 1.35;
        out.z = sz + (gz - sz) * q;
        return out;
      }

      // 12. 3球分身＆合体突入（シャドウトリプル）：左右2体の分身がゴール手前で1球に合体フラッシュ！
      if (sid === 'shadow_triple') {
        const px = sx + (gx - sx) * q;
        const py = sy + (gy - sy) * q + Math.sin(q * Math.PI) * 0.65;
        const pz = sz + (gz - sz) * q;
        if (!pure) {
          if (q < 0.76) {
            this.specialVfx.setTripleSpread(Math.sin((q / 0.76) * Math.PI) * 4.8);
          } else {
            this.specialVfx.setTripleSpread(0);
            if (!bs.tripleMerged) {
              bs.tripleMerged = true;
              this.specialVfx.triggerTripleMerge(px, py, pz, this.camera);
              this.particles.spawnBurst(px, py, pz, 28);
              this.sound.sfx('tripleMerge');
              this._spawnComicPop('がったい!!', px, py + 1.2, pz, 'special');
            }
          }
        }
        out.x = px; out.y = py; out.z = pz;
        return out;
      }

      // 13. まっすぐ剛速球軌道（ドラゴンファイヤー／ブレイズタイガー）
      out.x = sx + (gx - sx) * q;
      out.y = sy + (gy - sy) * q + Math.sin(q * Math.PI) * 0.18;
      out.z = sz + (gz - sz) * q;
      return out;
    },

    /* =====================================================================
       ひっさつシュート 20% キーパーキャッチ＆ブルブル焦らし対決
       ===================================================================== */

    /** 20%発生：キーパーが受け止めたもののボールがまだブルブル震えるドキドキ対決を開始 */
    _startSpecialClash(gk) {
      const bs = this.ballState;
      const outSign = bs.outSign; // 北ゴール:-1, 南ゴール:+1
      const halfGW = this.PITCH.goalWidth / 2;
      const baseX = clamp(bs.goalCrossPos.x, -(halfGW - 1.5), halfGW - 1.5);
      const baseZ = bs.goalZ - outSign * 1.75; // ゴールラインの1.75m手前（ピッチ内側）
      const baseY = clamp(bs.goalCrossPos.y, 1.32, 1.75);

      gk.x = baseX;
      gk.z = baseZ;
      gk.rotY = outSign < 0 ? 0 : Math.PI;
      gk.char.root.position.set(gk.x, 0, gk.z);
      gk.char.root.rotation.set(0, gk.rotY, 0);
      gk.char.bodyRoot.position.set(0, 0, 0);
      gk.char.playAction('gkStruggle', { loop: true });
      this._setPlayerMood(gk, 'shoot', 8.5);

      const willBreak = this.forceSpecialClashMode === 'break'
        ? true
        : (this.forceSpecialClashMode === 'save'
          ? false
          : (Math.random() < this.cfg.DEFENSE.specialClashBreakChance));

      this.specialClash = {
        active: true,
        gk,
        shooter: bs.fromPlayer,
        team: bs.shotTeam,
        specialId: bs.specialId || 'dragon_fire',
        goalZ: bs.goalZ,
        outSign,
        baseX,
        baseY,
        baseZ,
        breakStartZ: baseZ,
        prevBallZ: baseZ,
        elapsed: 0,
        pulseTimer: 0.25,
        popStep: 0,
        willBreak,
        breakProgress: 0,
        netRipped: false
      };

      this.ball.group.visible = true;
      this.ball.clearSpecialAura();
      this._tmpVec.set(0, 0, outSign);
      this.specialVfx.setWarpHidden(false);
      this.specialVfx.setIceFrozen(false);
      this.specialVfx.setHeadOnly(true, this._tmpVec);
      this.ball.setPosition(baseX, baseY, baseZ - outSign * 0.62);
      this.particles.spawnBurst(baseX, baseY, baseZ - outSign * 0.62, 28);
      this.sound.sfx('catch');
      this.sound.say('specialClash', { priority: 3 });

      if (this.cb.onSimCatchState) this.cb.onSimCatchState('hidden');
      if (this.cb.onBanner) {
        this.cb.onBanner('⚡ とめたが…!?', 'ボールが まだ ブルブルしてる!!', 'clashTop', null);
      }
      this._spawnComicPop('ガシッ!!', baseX, baseY + 0.9, baseZ, 'catch');

      this.enterPhase('specialClash', {
        timer: 2.8,           // 最低焦らし時間
        maxWait: 12.5,        // 7.4秒の焦らし実況を絶対に途中で切らない安全上限
        voiceDoneDelay: 0.45, // 焦らし実況が終わってからのドキドキ静寂タメ
        emitHUD: true
      });
    },

    /** ひっさつ対決中（ブルブル焦らし演出）の毎フレーム更新 */
    _updateSpecialClash(dt) {
      const sc = this.specialClash;
      const gk = sc.gk;
      const outSign = sc.outSign;

      sc.elapsed += dt;

      // ゴールライン手前ギリギリまでジリジリ後ろへ押し込まれる演出（ラインは割らない）
      const pushDepth = Math.min(1.05, sc.elapsed * 0.26);
      gk.z = sc.baseZ + outSign * pushDepth;
      gk.char.root.position.set(gk.x, 0, gk.z);
      gk.char.root.rotation.set(0, gk.rotY, 0);

      // 途中からGKが冷や汗ダラダラの限界顔（'angry'）に変わる
      if (sc.elapsed >= 1.5 && gk.exprMood !== 'angry') {
        this._setPlayerMood(gk, 'angry', 7.0);
      }

      this.players.forEach((p, i) => {
        if (!p.sentOff) {
          SoccerGame.MatchAssets.updateMatchCharacter(p.char, dt, this.clockTime + i * 0.3);
          p.yellowBadge.faceCamera(this.camera);
        }
      });

      // ボールが必殺オーラのまま激しくブルブル震え続ける
      const amp = 0.08 + Math.min(0.15, sc.elapsed * 0.036);
      const vibX = Math.sin(this.clockTime * 72) * amp;
      const vibY = Math.cos(this.clockTime * 61) * amp * 0.85;
      const vibZ = Math.sin(this.clockTime * 83) * amp * 0.7;
      const bx = gk.x + vibX;
      const by = sc.baseY + vibY;
      const bz = gk.z - outSign * 0.62 + vibZ;
      this.ball.setPosition(bx, by, bz);
      this.ball.mesh.rotation.x += dt * 38;
      this.ball.mesh.rotation.y += dt * 26;
      this.ball.update(dt, this.clockTime, this.particles);
      this._tmpVec.set(0, 0, outSign);
      this.specialVfx.update(dt, this.ball.group.position, this.camera, this._tmpVec);

      // 鼓動音・衝撃波・足元の砂煙で焦らし感を盛り上げる
      sc.pulseTimer -= dt;
      if (sc.pulseTimer <= 0) {
        sc.pulseTimer = Math.max(0.24, 0.46 - sc.elapsed * 0.05);
        this.sound.sfx('clashPulse');
        this.dustPool.spawn(gk.x, 0, gk.z, 3);
        this.particles.spawnBurst(bx, by, bz, 10);
        this._tmpVec.set(0, 0, outSign);
        this.shockwaves.spawn(this.ball.group.position, this._tmpVec, sc.team === 'home' ? '#fde047' : '#ef4444');
      }

      // コミックポップで焦らし演出
      if (sc.popStep === 0 && sc.elapsed >= 0.75) {
        sc.popStep = 1;
        this._spawnComicPop('ブルブルブル!!', bx, by + 1.0, bz, 'special');
      } else if (sc.popStep === 1 && sc.elapsed >= 1.95) {
        sc.popStep = 2;
        this._spawnComicPop('たえられるか…!?', gk.x, 2.5, gk.z, 'danger');
      } else if (sc.popStep === 2 && sc.elapsed >= 3.2) {
        sc.popStep = 3;
        this._spawnComicPop('げんかいだーっ!!', gk.x, 2.5, gk.z, 'special');
      }

      // 迫力のクローズアップ＋微振動カメラ
      const camShakeX = Math.sin(this.clockTime * 54) * (0.04 + amp * 0.35);
      const camShakeY = Math.cos(this.clockTime * 48) * (0.03 + amp * 0.25);
      this._camTargetPos.set(
        clamp(gk.x + 5.2, -16, 16) + camShakeX,
        2.75 + camShakeY,
        gk.z - outSign * 7.2
      );
      this._camLookAt.set(gk.x, 1.4, gk.z);
      this.camera.position.lerp(this._camTargetPos, Math.min(1, dt * 7));
      this._camCurLook.lerp(this._camLookAt, Math.min(1, dt * 10));
      this.camera.lookAt(this._camCurLook);

      // 吹っ飛ばしゴールになった時のスローリプレイにも熱い焦らし終盤を記録（inClash=true, specialVfxMode=1 で龍虎の正面向きを保持）
      this.replay.record(dt, this.players, this.ball, false, true, 1);

      // 焦らし実況が最後まで鳴り終えたら 50% / 50% で劇的決着
      if (this._tickVoiceWaitPhase(dt)) {
        if (this.cb.onBannerHide) this.cb.onBannerHide();
        if (sc.willBreak) {
          // 50%：キーパーを吹っ飛ばしてネット破壊ゴール
          sc.breakStartZ = bz;
          sc.prevBallZ = bz;
          sc.breakProgress = 0;
          sc.netRipped = false;
          gk.char.playAction('tumble', { loop: false, dur: 1.4 });
          this._setPlayerMood(gk, 'shock', 6.5);
          this.sound.sfx('special');
          this.sound.say('specialBreakthrough', { priority: 3 });
          this._spawnComicPop('ふっとんだーー!!', gk.x, 2.3, gk.z, 'special');
          this.particles.spawnBurst(bx, by, bz, 36);
          this._tmpVec.set(0, 0, outSign);
          this.specialVfx.enableTrail(this.ball.group.position, this._tmpVec);
          this.enterPhase('specialClashBreak');
        } else {
          // 50%：めでたく完全キャッチ（ミラクルセーブ）
          this.stats.saves[gk.team]++;
          if (!this.simMode) {
            this._addTension(gk.team, this.cfg.TENSION.onKeeperCatch, { reason: 'catch' });
          }
          this.ball.clearSpecialAura();
          this.specialVfx.clear();
          gk.z = gk.team === 'home' ? (this.PITCH.halfL - 2.1) : (-this.PITCH.halfL + 2.1);
          gk.char.root.position.set(gk.x, 0, gk.z);
          gk.char.bodyRoot.position.set(0, 0, 0);
          // ボールを両手でしっかり抱え続けるループポーズ（待機中も腕を下ろさず宙浮きさせない）
          gk.char.playAction('gkHoldBall', { loop: true });
          this._setPlayerMood(gk, 'steal', 6.0);
          if (sc.shooter) this._setPlayerMood(sc.shooter, 'shock', 4.5);

          const handX = gk.x + Math.sin(gk.rotY) * 0.54;
          const handZ = gk.z + Math.cos(gk.rotY) * 0.54;
          this.ball.setPosition(handX, 1.09, handZ);
          this.particles.spawnBurst(handX, 1.5, handZ, 38);
          this.confettiPool.burst(gk.x, 2.3, gk.z, 36);
          this.sound.sfx('catch');
          this.sound.sfx('cheer');
          this.stadium.triggerCrowdCheer(3.2);
          this.sound.say('specialMiracleSave', { priority: 3 });
          this._spawnComicPop('とめたーーっ!!', gk.x, 2.4, gk.z, 'catch');
          if (this.cb.onBanner) {
            this.cb.onBanner('🧤 ミラクル キャッチ!!', 'ひっさつシュートを とめたーっ!!', 'saveTop', null);
          }

          this.enterPhase('specialClashSave', {
            timer: 1.9,
            maxWait: 12.5, // 7.3秒のミラクルセーブ実況を最後まで確実に鳴らし切る安全上限
            voiceDoneDelay: 0.28,
            emitHUD: true
          });
        }
      }
    },

    /** ひっさつ対決 50% 敗北：キーパーを吹っ飛ばし、ボールが奥ネットを突き破ってゴール成立 */
    _updateSpecialClashBreak(dt) {
      const sc = this.specialClash;
      const gk = sc.gk;
      const outSign = sc.outSign;
      const halfGW = this.PITCH.goalWidth / 2;
      const goalD = this.PITCH.goalDepth;
      const backNetZ = sc.goalZ + outSign * goalD;
      const goalObj = sc.goalZ < 0 ? this.stadium.northGoal : this.stadium.southGoal;

      sc.breakProgress = Math.min(1, sc.breakProgress + dt / 0.52);
      const q = sc.breakProgress;

      // GKがゴール横奥へ豪快に吹っ飛ぶ
      const flySide = sc.baseX >= 0 ? -1 : 1;
      gk.x = clamp(sc.baseX + flySide * 2.4 * q, -(halfGW - 0.6), halfGW - 0.6);
      gk.z = sc.baseZ + outSign * (1.05 + 2.35 * q);
      gk.char.root.position.set(gk.x, 0, gk.z);

      this.players.forEach((p, i) => {
        if (!p.sentOff) {
          SoccerGame.MatchAssets.updateMatchCharacter(p.char, dt, this.clockTime + i * 0.3);
          p.yellowBadge.faceCamera(this.camera);
        }
      });

      // ボールはGKの手を弾き飛ばして奥ネットのさらに先まで貫通
      const endZ = sc.goalZ + outSign * (goalD + 11.5);
      const bx = sc.baseX;
      const by = Math.max(1.05, sc.baseY);
      const bz = sc.breakStartZ + (endZ - sc.breakStartZ) * q;
      this.ball.setPosition(bx, by, bz);
      this.ball.mesh.rotation.x += dt * 34;
      this.ball.mesh.rotation.y += dt * 22;
      this.ball.update(dt, this.clockTime, this.particles);
      this._tmpVec.set(0, 0, outSign);
      this.specialVfx.update(dt, this.ball.group.position, this.camera, this._tmpVec);

      // ボール表面が奥ネットに触れた瞬間にネットをブチ破る
      const netContactZ = backNetZ - outSign * this.ball.radius;
      if (!sc.netRipped && (bz - netContactZ) * outSign >= 0) {
        sc.netRipped = true;
        const hitX = clamp(bx, -(halfGW - 0.7), halfGW - 0.7);
        const hitY = clamp(by, 0.9, this.PITCH.goalHeight - 0.5);
        this.ballState.netRipped = true;
        this.ballState.netRipPos.set(hitX, hitY, backNetZ);
        this.ballState.goalCrossPos.set(hitX, hitY, sc.goalZ);
        this.netRip.ripAt(hitX, hitY, backNetZ, outSign);
        goalObj.triggerShake(1.6);
        this.sound.sfx('netRip');
        this.particles.spawnBurst(hitX, hitY, backNetZ, 42);
        this._spawnComicPop('ブチやぶったーー!!', hitX, hitY + 0.9, backNetZ, 'special');
      }
      sc.prevBallZ = bz;

      this.replay.record(dt, this.players, this.ball, false, false, 2);

      // カメラは突き破るゴールへ少し引いて全体を見渡す
      this._camTargetPos.set(clamp(bx * 0.6 + 6.5, -18, 18), 4.2, sc.goalZ - outSign * 11.5);
      this._camLookAt.set(bx, 1.5, backNetZ);
      this.camera.position.lerp(this._camTargetPos, Math.min(1, dt * 6));
      this._camCurLook.lerp(this._camLookAt, Math.min(1, dt * 8));
      this.camera.lookAt(this._camCurLook);

      if (q >= 1) {
        sc.active = false;
        this._onGoalScored(sc.team, sc.shooter, sc.baseX, sc.goalZ, true, { skipGoalVoice: true, fromClash: true });
      }
    },

    /** ひっさつ対決 50% 勝利：奇跡の完全キャッチ！実況音声が鳴り終えてから再開 */
    _updateSpecialClashSave(dt) {
      const sc = this.specialClash;
      const gk = sc.gk;
      const outSign = sc.outSign;

      this.players.forEach((p, i) => {
        if (!p.sentOff) {
          SoccerGame.MatchAssets.updateMatchCharacter(p.char, dt, this.clockTime + i * 0.3);
          p.yellowBadge.faceCamera(this.camera);
        }
      });

      // ボールはGKの両手グローブ位置（ジャンプ上下にも完全連動）へ抱え続ける
      const bodyY = gk.char.bodyRoot.position.y || 0;
      const handX = gk.x + Math.sin(gk.rotY) * 0.54;
      const handZ = gk.z + Math.cos(gk.rotY) * 0.54;
      this.ball.setPosition(handX, 1.09 + bodyY, handZ);
      this.ball.update(dt, this.clockTime, this.particles);

      // ミラクルセーブしたGKを称えるカメラ
      this._camTargetPos.set(clamp(gk.x + 4.2, -16, 16), 3.1, gk.z - outSign * 6.8);
      this._camLookAt.set(gk.x, 1.45, gk.z);
      this.camera.position.lerp(this._camTargetPos, Math.min(1, dt * 5));
      this._camCurLook.lerp(this._camLookAt, Math.min(1, dt * 7));
      this.camera.lookAt(this._camCurLook);

      if (this._tickVoiceWaitPhase(dt)) {
        sc.active = false;
        if (this.cb.onBannerHide) this.cb.onBannerHide();
        if (this.simMode) {
          this._returnToSimIdle();
          return;
        }
        const bs = this.ballState;
        bs.mode = 'gkHold';
        bs.carrier = gk;
        bs.lastTeam = gk.team;
        bs.gkHoldTimer = 0.45;
        this.enterPhase('playing', { emitHUD: true });
      }
    }
  });
})(window);
