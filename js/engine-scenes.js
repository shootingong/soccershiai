/**
 * 演出シーン管理モジュール（MatchEngine プロトタイプ拡張）
 * 責務：
 *  - ゴール決定処理・6種ゴールパフォーマンス・2回スローリプレイ起動＆再開
 *  - 後方スライディングファウル判定・3D審判のイエロー／レッドカード提示演出
 *  - 試合終了＆リザルト通知
 */
(function (root) {
  'use strict';

  const SoccerGame = (root.SoccerGame = root.SoccerGame || {});
  const MatchEngine = SoccerGame.MatchEngine;
  if (!MatchEngine) return;

  const { clamp, dist2D } = SoccerGame.MathUtil;

  Object.assign(MatchEngine.prototype, {
    /** リプレイ（1回目／2回目）開始前の演出リセットと再生起動を共通化（ボール変化は実発射フレーム到達時に連動発動） */
    _startReplayPass(passIndex) {
      this.netRip.reset();
      this.specialVfx.clear();
      this.ball.clearSpecialAura();
      this._replayVfxMode = 0;
      this._replayWasInClash = false;
      this.lastGoal.clawTriggeredInReplay = false;
      const gObjReset = this.lastGoal.goalZ < 0 ? this.stadium.northGoal : this.stadium.southGoal;
      gObjReset.shakeTimer = 0;
      gObjReset.netGroup.scale.set(1, 1, 1);
      const triggerZ = this.lastGoal.isSpecial
        ? this.lastGoal.netContactZ
        : (this.lastGoal.goalZ + this.lastGoal.outSign * Math.max(0.8, this.PITCH.goalDepth - 0.8));
      const ok = this.replay.startPass(
        passIndex,
        this.lastGoal.goalX,
        this.lastGoal.goalZ,
        this.lastGoal.isSpecial,
        triggerZ,
        this.lastGoal.specialId
      );
      return ok;
    },

    /** 審判キャラを非表示にし、退場待ち選手が居れば確実にピッチから退出させる */
    _hideReferee() {
      if (this.refereeState && this.refereeState.pendingSendOff) {
        const so = this.refereeState.pendingSendOff;
        so.char.root.visible = false;
        so.yellowBadge.group.visible = false;
        this.refereeState.pendingSendOff = null;
      }
      if (this.refereeState) {
        this.refereeState.active = false;
        this.refereeState.cardMode = null;
        this.refereeState.tackler = null;
      }
      if (this.referee) {
        this.referee.root.visible = false;
        this.referee.setCardColor(null);
      }
    },

    /** ゴール決定時の処理（パフォーマンス → 別角度スローリプレイ×2） */
    _onGoalScored(team, scorer, goalX, goalZ, isSpecial = false, opts = {}) {
      // ゴールパフォーマンス切替前の「ネット到達／突き破り瞬間」をリプレイに確実記録
      this.replay.record(0.034, this.players, this.ball, true, false, isSpecial ? 2 : 0);
      this._clearMoveTarget();

      this.scores[team]++;
      this.catchRing.group.visible = false;
      this.goalTapGuide.group.visible = false;

      // 失点側の闘志が燃えてテンション上昇（「ぜったい取り返すぞ！」）
      const concededTeam = team === 'home' ? 'away' : 'home';
      this._addTension(concededTeam, this.cfg.TENSION.onGoalConceded, { reason: 'conceded' });

      // ゴールネット揺れ＆花火＆紙吹雪＆爆発パーティクル
      const goalObj = goalZ < 0 ? this.stadium.northGoal : this.stadium.southGoal;
      goalObj.triggerShake(isSpecial ? 1.5 : 1.2);
      this.stadium.triggerGoalCelebration(goalZ);
      this.particles.spawnBurst(goalX, 1.8, goalZ, 42);
      this.confettiPool.burst(scorer ? scorer.x : goalX, 2.5, scorer ? scorer.z : goalZ * 0.7, 65);

      this.stadium.updateScoreboard(this.scores.home, this.scores.away, this._formatClock(), '★ ゴール!! ★');
      this.sound.sfx('goal');
      // 吹っ飛ばしゴール専用実況が再生中のときは上書きせずそのまま最後まで鳴らし切る！
      if (!opts.skipGoalVoice) {
        this.sound.say(team === 'home' ? 'goalHome' : 'goalAway', { priority: 3, queueAfterCurrent: true });
      }

      const outSign = goalZ < 0 ? -1 : 1;
      const halfGW = this.PITCH.goalWidth / 2;
      const backNetZ = goalZ + outSign * this.PITCH.goalDepth;
      const useRippedPos = isSpecial && this.ballState.netRipped;
      const ripX = clamp(useRippedPos ? this.ballState.netRipPos.x : goalX, -(halfGW - 0.7), halfGW - 0.7);
      const ripY = clamp(useRippedPos ? this.ballState.netRipPos.y : (this.ballState.goalCrossPos.y || 1.6), 0.9, this.PITCH.goalHeight - 0.5);
      this.lastGoal = {
        team,
        scorer,
        goalX,
        goalY: ripY,
        goalZ,
        isSpecial,
        fromClash: Boolean(opts.fromClash),
        specialId: isSpecial ? (this.ballState.specialId || this.specialClash.specialId || 'dragon_fire') : null,
        clawTriggerZ: (isSpecial && !opts.fromClash && (this.ballState.specialId === 'crimson_fang' || this.specialClash.specialId === 'crimson_fang'))
          ? (goalZ - outSign * 4.8)
          : null,
        clawTriggeredInReplay: false,
        ripX,
        ripY,
        ripZ: backNetZ,
        netContactZ: backNetZ - outSign * this.ball.radius,
        outSign
      };
      this.kickoffTeam = concededTeam;
      if (!isSpecial) {
        this.specialVfx.clear();
      } else {
        // ゴールパフォーマンス中はボール追従ヘッドだけ止め、爪などの余韻演出はそのまま完了させる
        this.specialVfx.setHeadOnly(true);
      }

      // ゴールパフォーマンス開始（6種バリエーションをランダム選出・最低2.5秒＆実況音声完走後にリプレイへ！）
      this.enterPhase('goalPerf', { timer: 2.55, maxWait: 12.5, voiceDoneDelay: 0.25 });

      const perfInfo = this._setupGoalPerformance(team, scorer, goalX, goalZ, isSpecial);

      if (this.cb.onBanner) {
        const mainText = isSpecial ? 'ネットはかい ゴール!!' : (team === 'home' ? 'ゴーーール!!' : 'ゴールされた…');
        const subText = isSpecial
          ? `${scorer ? scorer.num : '10'}ばん ゴールネットを ブチやぶったーっ!!`
          : (team === 'home'
            ? `${scorer ? scorer.num : '10'}ばん やったー！スーパーゴール！`
            : 'ライバルに きめられた！ つぎは とりかえそう！');
        this.cb.onBanner(mainText, subText, team === 'home' ? 'home' : 'away', 2.6);
      }
      if (this.cb.onReplayState) {
        this.cb.onReplayState(true, 0, perfInfo ? perfInfo.badge : '🎉 ゴールパフォーマンス！');
      }
      this._emitHUD(true);
    },

    /** 6種類のゴールパフォーマンスからランダム選出（連続重複回避）し、得点者・味方のモーションと初期配置を設定 */
    _setupGoalPerformance(team, scorer, goalX, goalZ, isSpecial = false, forcedIdx = null) {
      const GOAL_PERFS = [
        { id: 'banzaiJump', badge: '🎉 バンザイ だいジャンプ！',     pop: 'やったーー!!' },
        { id: 'kneeSlide',  badge: '🔥 ひざスライディング！',         pop: 'ズザァーッ!!' },
        { id: 'airplane',   badge: '✈️ ひこうき ブーーン！',          pop: 'ブーーン!!' },
        { id: 'backflip',   badge: '🌀 くるりん バクちゅう！',        pop: 'くるりんっ!!' },
        { id: 'robotDance', badge: '🤖 カクカク ロボットダンス！',     pop: 'ピポパポ♪' },
        { id: 'teamHuddle', badge: '⭕ みんなで わっしょい えんじん！', pop: 'みんな サイコー!!' }
      ];

      let idx;
      if (forcedIdx !== null && forcedIdx !== undefined && isFinite(forcedIdx)) {
        idx = ((Math.floor(forcedIdx) % GOAL_PERFS.length) + GOAL_PERFS.length) % GOAL_PERFS.length;
      } else {
        idx = Math.floor(Math.random() * GOAL_PERFS.length);
        if (idx === this.lastGoalPerfIndex) {
          idx = (idx + 1 + Math.floor(Math.random() * (GOAL_PERFS.length - 1))) % GOAL_PERFS.length;
        }
      }
      this.lastGoalPerfIndex = idx;
      const def = GOAL_PERFS[idx];

      const teamList = team === 'home' ? this.homePlayers : this.awayPlayers;
      const loseList = team === 'home' ? this.awayPlayers : this.homePlayers;
      const star = (scorer && !scorer.sentOff)
        ? scorer
        : (teamList.find(p => !p.sentOff && !p.isGK) || teamList[0]);

      // 得点チームは全員キラキラ大喜び表情、失点チームはガーン表情！
      const activeMates = [];
      teamList.forEach(p => {
        if (p.sentOff) return;
        this._setPlayerMood(p, 'happy', 6.8);
        p.throwFollowTimer = 0;
        p.shotFollowTimer = 0;
        p.slideTimer = 0;
        if (!p.isGK && p !== star) activeMates.push(p);
      });
      loseList.forEach(p => {
        if (!p.sentOff) {
          this._setPlayerMood(p, 'shock', 6.2);
          if (!p.isGK || !isSpecial) p.char.playAction('idle', { loop: true });
        }
      });

      // 得点者がゴール際すぎる場合はパフォーマンスしやすいピッチ内側へ微調整
      if (star) {
        star.x = clamp(star.x, -this.PITCH.halfW + 4.0, this.PITCH.halfW - 4.0);
        star.z = clamp(star.z, -this.PITCH.halfL + 6.5, this.PITCH.halfL - 6.5);
        star.char.root.position.set(star.x, 0, star.z);
      }

      // 得点者から近い順に味方を並べ替え（ロボットダンス隊・円陣メンバー選抜用）
      activeMates.sort((a, b) => dist2D(a.x, a.z, star.x, star.z) - dist2D(b.x, b.z, star.x, star.z));

      // スライディング／飛行機ランの向き（ピッチ中央〜タッチライン側の広いスペース方向へ）
      const slideToX = star.x >= 0 ? (star.x - 6.0) : (star.x + 6.0);
      const slideToZ = star.z + (team === 'home' ? 7.5 : -7.5);
      const sLen = Math.max(0.01, Math.hypot(slideToX - star.x, slideToZ - star.z));
      const dirX = (slideToX - star.x) / sLen;
      const dirZ = (slideToZ - star.z) / sLen;

      const circleMates = [];

      if (def.id === 'banzaiJump') {
        if (star) star.char.playAction('celebrate', { loop: true });
        activeMates.forEach(m => m.char.playAction('celebrate', { loop: true }));
      } else if (def.id === 'kneeSlide') {
        if (star) {
          star.rotY = Math.atan2(dirX, dirZ);
          star.char.root.rotation.y = star.rotY;
          star.char.playAction('goalKneeSlide', { loop: true });
          this.dustPool.spawn(star.x, 0, star.z, 8);
        }
        activeMates.forEach((m, i) => {
          m.rotY = Math.atan2(star.x - m.x, star.z - m.z);
          m.char.root.rotation.y = m.rotY;
          m.char.playAction('cheerClap', { loop: true });
          m.char.action.wavePhase = i * 0.45;
        });
      } else if (def.id === 'airplane') {
        if (star) {
          star.rotY = Math.atan2(dirX, dirZ);
          star.char.root.rotation.y = star.rotY;
          star.char.playAction('goalAirplane', { loop: true });
        }
        activeMates.forEach((m, i) => {
          m.rotY = Math.atan2(star.x - m.x, star.z - m.z);
          m.char.root.rotation.y = m.rotY;
          m.char.playAction('waveJump', { loop: true });
          m.char.action.wavePhase = i * 0.25;
        });
      } else if (def.id === 'backflip') {
        if (star) {
          star.rotY = team === 'home' ? 0 : Math.PI;
          star.char.root.rotation.y = star.rotY;
          star.char.playAction('goalBackflip', { loop: true });
        }
        activeMates.forEach((m, i) => {
          m.rotY = Math.atan2(star.x - m.x, star.z - m.z);
          m.char.root.rotation.y = m.rotY;
          m.char.playAction('cheerClap', { loop: true });
          m.char.action.wavePhase = i * 0.35;
        });
      } else if (def.id === 'robotDance') {
        const faceCameraY = 0; // カメラ側（南側 +Z 方向）へ正面を向いてロボットダンス披露！
        if (star) {
          star.rotY = faceCameraY;
          star.char.root.rotation.y = faceCameraY;
          star.char.playAction('goalRobot', { loop: true });
          star.char.action.wavePhase = 0;
        }
        // 最寄り2人も得点者の左右に並んでシンクロロボットダンス！
        const troupeOffsets = [-2.2, 2.2];
        activeMates.forEach((m, i) => {
          if (i < 2) {
            m.x = clamp(star.x + troupeOffsets[i], -this.PITCH.halfW + 2.5, this.PITCH.halfW - 2.5);
            m.z = clamp(star.z - 0.9, -this.PITCH.halfL + 4.5, this.PITCH.halfL - 4.5);
            m.rotY = faceCameraY;
            m.char.root.position.set(m.x, 0, m.z);
            m.char.root.rotation.y = faceCameraY;
            m.char.playAction('goalRobot', { loop: true });
            m.char.action.wavePhase = 0;
          } else {
            m.rotY = faceCameraY;
            m.char.root.rotation.y = faceCameraY;
            m.char.playAction('cheerClap', { loop: true });
            m.char.action.wavePhase = i * 0.4;
          }
        });
      } else if (def.id === 'teamHuddle') {
        if (star) {
          star.char.playAction('goalSpinHero', { loop: true });
        }
        // 最寄り4人が得点者を囲む円陣スポットへ駆け寄って「エイ・エイ・オー!!」
        const count = Math.min(4, activeMates.length);
        for (let i = 0; i < activeMates.length; i++) {
          const m = activeMates[i];
          if (i < count) {
            const ang = (i / count) * Math.PI * 2 + Math.PI * 0.25;
            const tx = clamp(star.x + Math.cos(ang) * 2.55, -this.PITCH.halfW + 2.5, this.PITCH.halfW - 2.5);
            const tz = clamp(star.z + Math.sin(ang) * 2.55, -this.PITCH.halfL + 4.5, this.PITCH.halfL - 4.5);
            // 遠すぎる場合はスタート位置を少しだけ手前に寄せて2秒以内に必ず円陣が完成するようにする
            const dCur = dist2D(m.x, m.z, tx, tz);
            if (dCur > 6.5) {
              const ux = (m.x - tx) / dCur;
              const uz = (m.z - tz) / dCur;
              m.x = clamp(tx + ux * 6.0, -this.PITCH.halfW + 2.2, this.PITCH.halfW - 2.2);
              m.z = clamp(tz + uz * 6.0, -this.PITCH.halfL + 3.5, this.PITCH.halfL - 3.5);
              m.char.root.position.set(m.x, 0, m.z);
            }
            m.char.playAction('run', { loop: true });
            circleMates.push({ player: m, tx, tz, arrived: false });
          } else {
            m.rotY = Math.atan2(star.x - m.x, star.z - m.z);
            m.char.root.rotation.y = m.rotY;
            m.char.playAction('celebrate', { loop: true });
          }
        }
      }

      this.goalPerf = {
        id: def.id,
        badge: def.badge,
        pop: def.pop,
        scorer: star,
        team,
        elapsed: 0,
        dirX,
        dirZ,
        turnAng: Math.atan2(dirX, dirZ),
        fxTimer: 0.12,
        flipLanded: false,
        circleMates
      };

      if (star && def.pop) {
        this._spawnComicPop(def.pop, star.x, 2.35, star.z, team === 'home' ? 'special' : 'danger');
      }
      return def;
    },

    /** 6種ゴールパフォーマンスの毎フレーム動き・エフェクト・専用カメラワークを更新 */
    _updateGoalPerformance(dt) {
      const gp = this.goalPerf;
      if (gp) {
        gp.elapsed += dt;
        const star = gp.scorer;

        if (gp.id === 'kneeSlide' && star) {
          // 芝生を滑走しながら減速＆砂煙エフェクトを噴き上げる！
          if (gp.elapsed < 1.32) {
            const spd = 6.2 * Math.max(0.08, 1 - gp.elapsed / 1.38);
            star.x = clamp(star.x + gp.dirX * spd * dt, -this.PITCH.halfW + 3.0, this.PITCH.halfW - 3.0);
            star.z = clamp(star.z + gp.dirZ * spd * dt, -this.PITCH.halfL + 4.5, this.PITCH.halfL - 4.5);
            star.char.root.position.set(star.x, 0, star.z);
            gp.fxTimer -= dt;
            if (gp.fxTimer <= 0) {
              gp.fxTimer = 0.08;
              this.dustPool.spawn(star.x - gp.dirX * 0.4, 0, star.z - gp.dirZ * 0.4, 3);
            }
          }
        } else if (gp.id === 'airplane' && star) {
          // 大きく旋回しながら両腕を翼にしてピッチを駆け抜ける！
          gp.turnAng += dt * 1.15;
          const spd = 5.4;
          const vx = Math.sin(gp.turnAng) * spd;
          const vz = Math.cos(gp.turnAng) * spd;
          star.x = clamp(star.x + vx * dt, -this.PITCH.halfW + 3.5, this.PITCH.halfW - 3.5);
          star.z = clamp(star.z + vz * dt, -this.PITCH.halfL + 5.0, this.PITCH.halfL - 5.0);
          star.rotY = gp.turnAng;
          star.char.root.position.set(star.x, 0, star.z);
          star.char.root.rotation.y = star.rotY;
          gp.fxTimer -= dt;
          if (gp.fxTimer <= 0) {
            gp.fxTimer = 0.16;
            this.particles.spawnBurst(star.x, 1.25, star.z, 6);
          }
        } else if (gp.id === 'backflip' && star) {
          // バク宙着地の瞬間に砂煙＋キラキラ爆裂＋「キマったー!!」ポップ！
          const cyc = (gp.elapsed % 1.85) / 1.85;
          if (cyc >= 0.64 && !gp.flipLanded) {
            gp.flipLanded = true;
            this.dustPool.spawn(star.x, 0, star.z, 8);
            this.particles.spawnBurst(star.x, 1.4, star.z, 24);
            this._spawnComicPop('キマったー!!', star.x, 2.35, star.z, gp.team === 'home' ? 'special' : 'danger');
          } else if (cyc < 0.20) {
            gp.flipLanded = false;
          }
        } else if (gp.id === 'teamHuddle' && star) {
          // 味方4人が得点者を取り囲む位置へ駆け寄り、着いたら一斉に円陣ジャンプ！
          let allArrived = true;
          for (let i = 0; i < gp.circleMates.length; i++) {
            const cm = gp.circleMates[i];
            const m = cm.player;
            if (!cm.arrived) {
              const dx = cm.tx - m.x;
              const dz = cm.tz - m.z;
              const d = Math.hypot(dx, dz);
              if (d <= 0.45) {
                cm.arrived = true;
                m.rotY = Math.atan2(star.x - m.x, star.z - m.z);
                m.char.root.rotation.y = m.rotY;
                m.char.playAction('huddle', { loop: true });
              } else {
                allArrived = false;
                const step = Math.min(d, 7.6 * dt);
                m.x += (dx / d) * step;
                m.z += (dz / d) * step;
                m.rotY = Math.atan2(dx, dz);
                m.char.root.position.set(m.x, 0, m.z);
                m.char.root.rotation.y = m.rotY;
              }
            }
          }
          if (allArrived) {
            gp.fxTimer -= dt;
            if (gp.fxTimer <= 0) {
              gp.fxTimer = 0.85;
              this.confettiPool.burst(star.x, 2.6, star.z, 22);
            }
          }
        }
      }

      // 全選手のアニメーション更新（円陣やロボットダンスは同期タイマーで綺麗に揃える）
      const syncTime = gp && (gp.id === 'teamHuddle' || gp.id === 'robotDance');
      this.players.forEach((p, i) => {
        if (!p.sentOff) {
          SoccerGame.MatchAssets.updateMatchCharacter(p.char, dt, syncTime ? this.clockTime : (this.clockTime + i * 0.3));
          p.yellowBadge.faceCamera(this.camera);
        }
      });
      this.ball.update(dt, this.clockTime, this.particles);
      this.specialVfx.update(dt, null, this.camera);

      // パフォーマンス別の映えるカメラワーク
      const sc = (gp && gp.scorer) || this.lastGoal.scorer;
      const focusX = sc ? sc.x : this.lastGoal.goalX;
      const focusZ = sc ? sc.z : this.lastGoal.goalZ * 0.8;
      const perfId = gp ? gp.id : 'banzaiJump';

      if (perfId === 'robotDance') {
        // 正面からダンス隊全体がバッチリ見える低アングル固定寄りカメラ
        const sway = Math.sin(this.clockTime * 1.4) * 1.8;
        this._camTargetPos.set(focusX + sway, 3.2, focusZ + 8.6);
        this.camera.position.lerp(this._camTargetPos, Math.min(1, dt * 6));
        this.camera.lookAt(focusX, 1.35, focusZ);
      } else if (perfId === 'kneeSlide') {
        // 滑走を斜め前・低い目線からダイナミックに追うカメラ
        const sideX = (gp.dirZ || 1) * 4.5 + (gp.dirX || 0) * 5.2;
        const sideZ = -(gp.dirX || 0) * 4.5 + (gp.dirZ || 1) * 5.2;
        this._camTargetPos.set(focusX + sideX, 2.65, focusZ + sideZ);
        this.camera.position.lerp(this._camTargetPos, Math.min(1, dt * 5.5));
        this.camera.lookAt(focusX, 1.15, focusZ);
      } else if (perfId === 'backflip') {
        // 空中バク宙が映えるやや近め＆見上げ気味のオービットカメラ
        const orbit = this.clockTime * 1.25;
        this._camTargetPos.set(focusX + Math.sin(orbit) * 6.8, 3.0, focusZ + Math.cos(orbit) * 6.8);
        this.camera.position.lerp(this._camTargetPos, Math.min(1, dt * 5.5));
        this.camera.lookAt(focusX, 1.65, focusZ);
      } else if (perfId === 'teamHuddle') {
        // 円陣全体が俯瞰でくっきり収まる広めのオービットカメラ
        const orbit = this.clockTime * 0.95;
        this._camTargetPos.set(focusX + Math.sin(orbit) * 9.0, 4.6, focusZ + Math.cos(orbit) * 9.0);
        this.camera.position.lerp(this._camTargetPos, Math.min(1, dt * 5));
        this.camera.lookAt(focusX, 1.45, focusZ);
      } else {
        // バンザイ大ジャンプ／ひこうきブーーン用の軽快なオービットカメラ
        const orbit = this.clockTime * 1.1;
        this._camTargetPos.set(focusX + Math.sin(orbit) * 7.5, 3.6, focusZ + Math.cos(orbit) * 7.5);
        this.camera.position.lerp(this._camTargetPos, Math.min(1, dt * 5));
        this.camera.lookAt(focusX, 1.4, focusZ);
      }
    },

    /** ゴールパフォーマンス＆2回リプレイ終了後の再開 */
    _resumeAfterGoal() {
      this.ball.clearSpecialAura();
      this.specialVfx.clear();
      if (this.simMode) {
        this._returnToSimIdle();
        return;
      }
      if (this.setPieceSimMode) {
        this._finishSetPieceSimPlay();
        return;
      }
      // ロスタイム（残り0秒）のゴール後はキックオフ待ちを挟まずそのままピリオド終了へ遷移
      if (this.period !== 'pk' && this.periodTimeLeft <= 0) {
        this._onPeriodEnd();
        return;
      }
      this._startKickoff(this.kickoffTeam, false);
      this.sound.sfx('whistle');
      this._emitHUD(true);
    },

    /** 後方からのスライディング奪取でファウルが発生した際の処理（PA内はPK！イエロー20% / レッド5% / イエロー2枚で退場） */
    _handleRearSlideFoul(tackler, victim) {
      this._clearMoveTarget();
      this._hideAllVisualGuides();

      // ファウルをした側のテンションを5%減算（反則ペナルティ）＆ポゼッションを被害側へ切替
      this._subtractTension(tackler.team, (this.cfg.TENSION && this.cfg.TENSION.onFoulPenalty) || 5, { reason: 'foul' });
      this._resetPassCombo();
      this._resetPossessionProgress(victim.team, { grace: victim.team === 'home' });

      // ボールは被害チーム側へ戻す（ファウルで奪取無効）＆表情変化
      victim.char.playAction('tumble', { loop: false, dur: 0.9 });
      this._setPlayerMood(victim, 'shock', 5.0);
      this._setPlayerMood(tackler, 'angry', 5.0);
      this.ballState.mode = 'carried';
      this.ballState.carrier = victim;
      this.ballState.lastTeam = victim.team;
      this.foulResumePlayer = victim;

      // 守備側チームのペナルティエリア内でのファウルか判定（ホーム攻撃時は北PA、敵攻撃時は南PA）
      const halfPAW = this.PITCH.penaltyW / 2;
      const inHomeAttackPA = (victim.team === 'home') && Math.abs(victim.x) <= halfPAW && victim.z <= (-this.PITCH.halfL + this.PITCH.penaltyD);
      const inAwayAttackPA = (victim.team === 'away') && Math.abs(victim.x) <= halfPAW && victim.z >= (this.PITCH.halfL - this.PITCH.penaltyD);
      const isInPA = inHomeAttackPA || inAwayAttackPA;
      this.foulIsPK = isInPA;

      const sendOffPlayer = (p) => {
        p.sentOff = true;
        this._resetPlayerTransientState(p);
        p.yellowBadge.group.visible = false;
        // カード提示中は審判の前でショックを受ける姿を見せ、foulPause 終了時に _hideReferee() で退場させる
        p.char.root.visible = true;
        p.char.playAction('shake', { loop: false, dur: 1.4 });
        this._setPlayerMood(p, 'shock', 6.0);
      };

      const r = Math.random();
      const teamLabel = tackler.team === 'home' ? 'キミのチーム' : 'ライバル';
      const pkSuffix = isInPA ? ' ＋ 🥅 PK!!' : '';
      let cardKind = isInPA ? (victim.team === 'home' ? 'home' : 'away') : 'info';
      let refCardMode = null;
      let bannerMain = isInPA ? '🥅 ペナルティキック!!' : 'ピーッ！ファウル!!';
      let bannerSub = isInPA
        ? `ゴールまえの ファウル！ ${victim.team === 'home' ? 'キミの PKだ!!' : 'ライバルの PKだ!!'}`
        : `${teamLabel} ${tackler.num}ばん うしろからの スライディング！`;

      if (r < this.cfg.DEFENSE.redCardChance) {
        // 5%：レッドカード（一発退場！審判キャラが登場してレッドカードを高々と提示！）
        cardKind = 'red';
        refCardMode = 'red';
        sendOffPlayer(tackler);
        bannerMain = '🟥 レッドカード!!';
        bannerSub = `${teamLabel} ${tackler.num}ばん いっぱつ たいじょう!!${pkSuffix}`;
        this.sound.sfx('card');
        this.sound.say('redCard', { priority: 3 });
        this._spawnComicPop(isInPA ? 'たいじょう＆PK!!' : 'たいじょう!!', tackler.x, 2.2, tackler.z, 'danger');
      } else if (r < this.cfg.DEFENSE.redCardChance + this.cfg.DEFENSE.yellowCardChance) {
        // 20%：イエローカード（2枚目で退場！審判キャラが登場してカードを提示！）
        tackler.yellowCards++;
        if (tackler.yellowCards >= 2) {
          cardKind = 'red';
          refCardMode = 'secondYellow';
          sendOffPlayer(tackler);
          bannerMain = '🟨🟨→🟥 たいじょう!!';
          bannerSub = `${teamLabel} ${tackler.num}ばん イエロー2まいめで たいじょう!!${pkSuffix}`;
          this.sound.sfx('card');
          this.sound.say('secondYellow', { priority: 3 });
          this._spawnComicPop(isInPA ? 'たいじょう＆PK!!' : '2まいめ たいじょう!!', tackler.x, 2.2, tackler.z, 'danger');
        } else {
          cardKind = 'yellow';
          refCardMode = 'yellow';
          tackler.yellowBadge.group.visible = true;
          tackler.char.playAction('shake', { loop: false, dur: 1.2 });
          bannerMain = '🟨 イエローカード!';
          bannerSub = `${teamLabel} ${tackler.num}ばん つぎは たいじょうだよ！${pkSuffix}`;
          this.sound.sfx('card');
          this.sound.say('yellowCard', { priority: 3 });
          this._spawnComicPop(isInPA ? 'イエロー＆PK!!' : 'イエロー!!', tackler.x, 2.2, tackler.z, 'normal');
        }
      } else {
        // カードなしファウル（PA内ならPKアナウンス！）
        this._hideReferee();
        tackler.char.playAction('shake', { loop: false, dur: 0.9 });
        this.sound.sfx('whistle');
        this.sound.say(isInPA ? 'foulPK' : 'foul', { priority: 3 });
        this._spawnComicPop(isInPA ? 'PKかくとく!!' : 'ファウル!!', tackler.x, 2.1, tackler.z, isInPA ? 'special' : 'danger');
      }

      if (refCardMode) {
        this._startRefereeCardScene(tackler, refCardMode);
      }

      if (this.cb.onBanner) {
        // 音声終了まで表示し続け、foulPause 終了時に onBannerHide() で消す
        this.cb.onBanner(bannerMain, bannerSub, cardKind, null);
      }

      this.enterPhase('foulPause', {
        timer: refCardMode === 'secondYellow' ? 2.75 : (refCardMode ? 2.35 : 1.9),
        maxWait: 9.5, // 約4秒のファウル／カード実況を確実に鳴らし切る上限
        voiceDoneDelay: 0.25,
        emitHUD: true
      });
    },

    /** イエロー／レッドカード時に3D審判キャラをファウル選手前へ登場させる初期化 */
    _startRefereeCardScene(tackler, cardMode) {
      if (!this.referee || !tackler) return;
      // 審判がカメラからバッチリ見える位置（ファウル選手の左右どちらかの斜め手前）を算出
      const side = tackler.x >= 0 ? -1 : 1;
      const targetX = clamp(tackler.x + side * 2.25, -this.PITCH.halfW + 2.5, this.PITCH.halfW - 2.5);
      const targetZ = clamp(tackler.z + 0.75, -this.PITCH.halfL + 4.0, this.PITCH.halfL - 4.0);
      const startX = clamp(targetX + side * 4.8, -this.PITCH.halfW + 1.5, this.PITCH.halfW - 1.5);
      const startZ = clamp(targetZ + 1.4, -this.PITCH.halfL + 3.0, this.PITCH.halfL - 3.0);

      // ファウル選手を審判が来る方向へ振り向かせる
      tackler.rotY = Math.atan2(targetX - tackler.x, targetZ - tackler.z);
      tackler.char.root.rotation.y = tackler.rotY;

      this.referee.root.position.set(startX, 0, startZ);
      this.referee.root.rotation.set(0, Math.atan2(targetX - startX, targetZ - startZ), 0);
      this.referee.setCardColor(null);
      this.referee.updatePose('run', 0, false);
      this.referee.root.visible = true;

      this.refereeState = {
        active: true,
        cardMode,
        tackler,
        pendingSendOff: (cardMode === 'red' || cardMode === 'secondYellow') ? tackler : null,
        elapsed: 0,
        startX,
        startZ,
        targetX,
        targetZ,
        dustTimer: 0.05,
        cardRaised: false,
        secondCardRaised: false
      };
    },

    /** カード提示中の審判駆け寄り → ホイッスル → カード突き上げ＆専用クローズアップカメラ更新 */
    _updateRefereeCardScene(dt) {
      const rs = this.refereeState;
      const ref = this.referee;
      const tk = rs.tackler;
      if (!rs.active || !ref || !tk) return;

      rs.elapsed += dt;
      const runDur = 0.50;
      const whistleEnd = 0.76;

      if (rs.elapsed < runDur) {
        // 1. 審判がファウル選手の前へ猛ダッシュで駆け寄る！
        const p = rs.elapsed / runDur;
        const ease = 1 - Math.pow(1 - p, 2);
        const rx = rs.startX + (rs.targetX - rs.startX) * ease;
        const rz = rs.startZ + (rs.targetZ - rs.startZ) * ease;
        ref.root.position.set(rx, 0, rz);
        ref.root.rotation.y = Math.atan2(rs.targetX - rs.startX, rs.targetZ - rs.startZ);
        ref.updatePose('run', rs.elapsed, false);
        rs.dustTimer -= dt;
        if (rs.dustTimer <= 0) {
          rs.dustTimer = 0.11;
          this.dustPool.spawn(rx, 0, rz, 2);
        }
      } else if (rs.elapsed < whistleEnd) {
        // 2. ピタッと止まってファウル選手へ向き直り、ホイッスルを吹く！
        ref.root.position.set(rs.targetX, 0, rs.targetZ);
        ref.root.rotation.y = Math.atan2(tk.x - rs.targetX, tk.z - rs.targetZ);
        ref.updatePose('whistle', rs.elapsed - runDur, false);
      } else {
        // 3. ビシッと天高くカードを突き上げて提示！（2枚目退場時は黄→赤の2段階切替）
        ref.root.position.set(rs.targetX, 0, rs.targetZ);
        // カメラからもカードの表裏がくっきり映るよう、選手とカメラの中間方向へ体を少し開く
        const faceAng = Math.atan2((tk.x - rs.targetX) * 0.75, (tk.z - rs.targetZ) * 0.75 + 1.4);
        ref.root.rotation.y = faceAng;

        const tRaise = rs.elapsed - whistleEnd;
        if (rs.cardMode === 'secondYellow') {
          if (tRaise < 0.72) {
            if (!rs.cardRaised) {
              rs.cardRaised = true;
              ref.setCardColor('yellow');
              ref.updatePose('raise', 0.01, false);
              const cp = ref.getCardWorldPos(this._tmpVec);
              this.particles.spawnBurst(cp.x, cp.y, cp.z, 18);
            }
            ref.updatePose('raise', tRaise, false);
          } else if (tRaise < 0.90) {
            ref.setCardColor(null);
            ref.updatePose('whistle', tRaise - 0.72, false);
          } else {
            if (!rs.secondCardRaised) {
              rs.secondCardRaised = true;
              ref.setCardColor('red');
              ref.updatePose('raise', 0.01, true);
              const cp = ref.getCardWorldPos(this._tmpVec);
              this.particles.spawnBurst(cp.x, cp.y, cp.z, 26);
              this.sound.sfx('whistle');
              this._spawnComicPop('レッド!! たいじょう!!', rs.targetX, 2.8, rs.targetZ, 'danger');
            }
            ref.updatePose('raise', tRaise - 0.90, true);
          }
        } else {
          const isRed = rs.cardMode === 'red';
          if (!rs.cardRaised) {
            rs.cardRaised = true;
            ref.setCardColor(isRed ? 'red' : 'yellow');
            ref.updatePose('raise', 0.01, isRed);
            const cp = ref.getCardWorldPos(this._tmpVec);
            this.particles.spawnBurst(cp.x, cp.y, cp.z, isRed ? 26 : 18);
          }
          ref.updatePose('raise', tRaise, isRed);
        }
      }

      // 審判＋掲げたカード＋ショックを受けるファウル選手の2人を画面中央に収めるクローズアップカメラ（上部バナーに被らない高さ！）
      const midX = (rs.targetX + tk.x) * 0.5;
      const midZ = (rs.targetZ + tk.z) * 0.5;
      const camZ = clamp(midZ + 8.6, -this.PITCH.halfL + 4, this.PITCH.halfL + 16);
      this._camTargetPos.set(clamp(midX + 0.6, -this.PITCH.halfW + 3, this.PITCH.halfW - 3), 3.35, camZ);
      this._camLookAt.set(midX, 1.65, midZ);
      this.camera.position.lerp(this._camTargetPos, Math.min(1, dt * 6.5));
      this._camCurLook.lerp(this._camLookAt, Math.min(1, dt * 8.0));
      this.camera.lookAt(this._camCurLook);
    },

    _finishMatch(winnerTeam, byPK) {
      this.enterPhase('finished');
      this.lastCountdownSec = 0;
      this.sound.setBgmTempo(1.0);
      this.sound.setBgm(winnerTeam === 'home' ? 'title' : null);
      this.sound.sfx('whistleLong');
      this.sound.say(winnerTeam === 'home' ? 'win' : 'lose', { priority: 3 });

      const winList = winnerTeam === 'home' ? this.homePlayers : this.awayPlayers;
      const loseList = winnerTeam === 'home' ? this.awayPlayers : this.homePlayers;
      winList.forEach(p => {
        if (!p.sentOff) {
          this._setPlayerMood(p, 'happy', 99);
          p.char.playAction('celebrate', { loop: true });
        }
      });
      loseList.forEach(p => {
        if (!p.sentOff) this._setPlayerMood(p, 'shock', 99);
      });
      this.confettiPool.burst(0, 4, 0, 72);
      if (winnerTeam === 'home') {
        // 試合終了モーダルと被らないよう、勝利の大歓声SE＆観客ウェーブのみ発生
        this._triggerCrowdCheer(false, null, { force: true, duration: 4.5 });
      }

      if (this.cb.onPKUpdate) this.cb.onPKUpdate(false, this.pk, '');
      if (this.cb.onMatchEnd) {
        const pkHome = this.pk.results.home.filter(Boolean).length;
        const pkAway = this.pk.results.away.filter(Boolean).length;
        this.cb.onMatchEnd({
          winner: winnerTeam,
          byPK,
          homeScore: this.scores.home,
          awayScore: this.scores.away,
          pkHome,
          pkAway,
          stats: this.stats
        });
      }
    }
  });
})(window);