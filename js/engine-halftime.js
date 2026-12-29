/**
 * ピリオド遷移＆ハーフタイム演出拡張モジュール（MatchEngine プロトタイプ拡張）
 * 責務：
 *  - 前半・後半・延長前半・延長後半・PK戦へのピリオド遷移制御
 *  - 6種類のハーフタイム演出セット（並び＋全員連動モーション＋表情＋ボール演出＋専用メッセージ）のランダム再生
 */
(function (root) {
  'use strict';

  const SoccerGame = (root.SoccerGame = root.SoccerGame || {});
  const MatchEngine = SoccerGame.MatchEngine;
  if (!MatchEngine) return;

  /** ハーフタイム演出6セットの定義 */
  const HALFTIME_SETS = [
    { id: 'huddle',      msg: '🔥 みんなで えんじん！「エイ・エイ・オー!!」', syncClock: true,  frontCam: false, ballBounce: false, ballX: 0, ballZ: 0 },
    { id: 'radioTaiso',  msg: '🤸 ぜんいん そろって ラジオたいそう ちゅう！', syncClock: true,  frontCam: true,  camY: 11.2, camZ: 24.5, lookZ: 0.5, ballBounce: false, ballX: 0, ballZ: 7.2 },
    { id: 'stadiumWave', msg: '🌊 22にん ならんで だいウェーブ ショー!!',    syncClock: true,  frontCam: true,  camY: 10.5, camZ: 27.0, lookZ: 0,   ballBounce: true,  ballX: 0, ballZ: 6.2 },
    { id: 'picnicRest',  msg: '☕ しばふに すわって のんびり さくせんタイム！', syncClock: false, frontCam: false, ballBounce: false, ballX: -7.5, ballZ: 3.5 },
    { id: 'circleJog',   msg: '🏃 センターサークルを みんなで ぐるぐる こうしん！', syncClock: true, frontCam: false, ballBounce: false, ballX: 0, ballZ: 0 },
    { id: 'cheerBattle', msg: '👏 むかいあって おうえんダンス たいけつ!!',     syncClock: true,  frontCam: true,  camY: 11.8, camZ: 24.0, lookZ: 0,   ballBounce: true,  ballX: 0, ballZ: 0 }
  ];

  Object.assign(MatchEngine.prototype, {
    /** 前半・後半・延長戦の終了遷移（後半・延長前半・延長後半・PK戦すべての前に休憩＆ボタン開始） */
    _onPeriodEnd() {
      this.lastCountdownSec = 0;
      this.sound.setBgmTempo(1.0);
      this.sound.sfx('whistle');
      this._clearMoveTarget();
      this._hideAllVisualGuides();

      if (this.period === 'firstHalf') {
        this._startHalftimeBreak('secondHalf');
        return;
      }

      if (this.period === 'secondHalf') {
        if (this.scores.home !== this.scores.away) {
          this._finishMatch(this.scores.home > this.scores.away ? 'home' : 'away', false);
        } else {
          this._startHalftimeBreak('extra1');
        }
        return;
      }

      if (this.period === 'extra1') {
        this._startHalftimeBreak('extra2');
        return;
      }

      if (this.period === 'extra2') {
        if (this.scores.home !== this.scores.away) {
          this._finishMatch(this.scores.home > this.scores.away ? 'home' : 'away', false);
        } else {
          this._startHalftimeBreak('pk');
        }
      }
    },

    /** 休憩オーバーレイ用のステージ別文言・進捗データを生成 */
    _buildBreakInfo(ready) {
      const map = {
        secondHalf: {
          badge: '☕ ハーフタイム きゅうけい',
          waitPrefix: 'こうはんまで',
          skipBtn: '⏭️ すぐに こうはんスタート！',
          readyBtn: '⚽ タップして こうはんスタート!!',
          readyMsg: 'じゅんび OK！ したの ボタンを タップして こうはんスタート！'
        },
        extra1: {
          badge: '⚡ おなじ てん！えんちょうせん まえ きゅうけい',
          waitPrefix: 'えんちょう ぜんはんまで',
          skipBtn: '⏭️ すぐに えんちょうスタート！',
          readyBtn: '⚽ タップして えんちょうぜんはん スタート!!',
          readyMsg: 'えんちょうせん！ したの ボタンを タップして スタート！'
        },
        extra2: {
          badge: '⚡ えんちょう ハーフタイム',
          waitPrefix: 'えんちょう こうはんまで',
          skipBtn: '⏭️ すぐに えんちょうこうはん！',
          readyBtn: '⚽ タップして えんちょうこうはん スタート!!',
          readyMsg: 'ラストしょうぶ！ したの ボタンを タップして スタート！'
        },
        pk: {
          badge: '🥅 おなじ てん！うんめいの PKせん まえ きゅうけい',
          waitPrefix: 'PKせんまで',
          skipBtn: '⏭️ すぐに PKせんスタート！',
          readyBtn: '⚽ タップして PKせん スタート!!',
          readyMsg: 'うんめいの PKせん！ したの ボタンを タップして スタート！'
        }
      };
      const meta = map[this.pendingBreakNext] || map.secondHalf;
      const canSkip = !ready && this.halftimeElapsed >= 3.0;
      return {
        ready,
        canSkip,
        remainingSec: ready ? 0 : this.phaseTimer,
        totalSec: this.halftimeTotalSec,
        homeScore: this.scores.home,
        awayScore: this.scores.away,
        badge: meta.badge,
        waitPrefix: meta.waitPrefix,
        skipBtn: meta.skipBtn,
        readyBtn: meta.readyBtn,
        readyMsg: meta.readyMsg,
        animMsg: (this.halftimeSet && this.halftimeSet.msg) || 'せんしゅたちが きゅうけい＆ストレッチちゅう！'
      };
    },

    /** ハーフタイム演出セットを1セット丸ごと適用（並び＋全員連動モーション＋表情＋ボール演出） */
    _applyHalftimeSet(setIdx) {
      const idx = ((setIdx % HALFTIME_SETS.length) + HALFTIME_SETS.length) % HALFTIME_SETS.length;
      const setInfo = HALFTIME_SETS[idx];
      this.halftimeSetIndex = idx;
      this.halftimeSet = setInfo;
      this.halftimeElapsed = 0;

      const homeActive = [];
      const awayActive = [];
      this.players.forEach(p => {
        this._resetPlayerTransientState(p);
        p._htOrbit = null;
        if (p.sentOff) {
          p.char.root.visible = false;
          return;
        }
        p.char.root.visible = true;
        p.char.resetPose();
        if (p.team === 'home') homeActive.push(p);
        else awayActive.push(p);
      });

      this.ball.setPosition(setInfo.ballX || 0, this.ball.radius, setInfo.ballZ || 0);

      const place = (p, x, z, rotY, action, opts, mood) => {
        p.x = x;
        p.z = z;
        p.rotY = rotY;
        p.char.root.position.set(x, 0, z);
        p.char.root.rotation.set(0, rotY, 0);
        p.char.playAction(action, Object.assign({ loop: true }, opts || {}));
        this._setPlayerMood(p, mood || 'normal', 25);
      };

      if (setInfo.id === 'huddle') {
        const placeHuddle = (list, cx, cz) => {
          const r = 3.5;
          list.forEach((p, i) => {
            const ang = (i / Math.max(1, list.length)) * Math.PI * 2;
            const px = cx + Math.cos(ang) * r;
            const pz = cz + Math.sin(ang) * r;
            place(p, px, pz, Math.atan2(cx - px, cz - pz), 'huddle', {}, 'shoot');
          });
        };
        placeHuddle(homeActive, -5.0,  2.2);
        placeHuddle(awayActive,  5.0, -2.2);
      } else if (setInfo.id === 'radioTaiso') {
        const placeRows = (list, sideSign) => {
          const cap = list.find(p => p.num === '10') || list.find(p => p.role === 'ST') || list[list.length - 1];
          const others = list.filter(p => p !== cap);
          if (cap) place(cap, sideSign * 2.2, 5.0, 0, 'radioTaiso', {}, 'happy');
          others.forEach((p, i) => {
            const row = Math.floor(i / 5);
            const col = i % 5;
            const px = sideSign * (1.2 + col * 1.9);
            const pz = 0.8 - row * 3.8;
            place(p, px, pz, 0, 'radioTaiso', {}, 'happy');
          });
        };
        placeRows(homeActive, -1);
        placeRows(awayActive,  1);
      } else if (setInfo.id === 'stadiumWave') {
        const placeWaveRow = (list, baseZ, rowDelay) => {
          const total = Math.max(1, list.length);
          list.forEach((p, i) => {
            const frac = total > 1 ? (i / (total - 1)) : 0.5;
            const u = (frac - 0.5) * 2;
            const px = u * 8.6;
            const pz = baseZ + (u * u) * 2.2;
            place(p, px, pz, Math.atan2(-px * 0.25, 18 - pz), 'waveJump', { wavePhase: i * 0.14 + rowDelay }, 'happy');
          });
        };
        placeWaveRow(homeActive,  1.2, 0.0);
        placeWaveRow(awayActive, -2.6, 0.25);
      } else if (setInfo.id === 'picnicRest') {
        const placePicnic = (list, cx, cz, faceSign) => {
          const cap = list.find(p => p.num === '10') || list.find(p => p.role === 'ST') || list[list.length - 1];
          const others = list.filter(p => p !== cap);
          if (cap) place(cap, cx, cz, faceSign > 0 ? 0 : Math.PI, 'wave', {}, 'steal');
          others.forEach((p, i) => {
            const frac = others.length > 1 ? (i / (others.length - 1)) : 0.5;
            const ang = (faceSign > 0 ? 0.14 : Math.PI + 0.14) + frac * (Math.PI - 0.28);
            const r = 3.8 + (i % 2) * 1.25;
            const px = cx + Math.cos(ang) * r;
            const pz = cz + Math.sin(ang) * r;
            place(p, px, pz, Math.atan2(cx - px, cz - pz), 'sitRest', { wavePhase: i * 0.45 }, 'normal');
          });
        };
        placePicnic(homeActive, -4.6,  2.2,  1);
        placePicnic(awayActive,  4.6, -2.2, -1);
      } else if (setInfo.id === 'circleJog') {
        const homeAce = homeActive.find(p => p.role === 'ST') || homeActive[homeActive.length - 1];
        const awayAce = awayActive.find(p => p.role === 'ST') || awayActive[awayActive.length - 1];
        if (homeAce) place(homeAce, -2.2, 0,  Math.PI / 2, 'cheerClap', { wavePhase: 0 }, 'happy');
        if (awayAce) place(awayAce,  2.2, 0, -Math.PI / 2, 'cheerClap', { wavePhase: 0.5 }, 'happy');

        const ringList = [];
        const hRest = homeActive.filter(p => p !== homeAce);
        const aRest = awayActive.filter(p => p !== awayAce);
        const maxLen = Math.max(hRest.length, aRest.length);
        for (let i = 0; i < maxLen; i++) {
          if (hRest[i]) ringList.push(hRest[i]);
          if (aRest[i]) ringList.push(aRest[i]);
        }
        const ringR = 7.4;
        ringList.forEach((p, i) => {
          const ang = (i / Math.max(1, ringList.length)) * Math.PI * 2;
          const px = Math.cos(ang) * ringR;
          const pz = Math.sin(ang) * ringR;
          p._htOrbit = { ang };
          place(p, px, pz, Math.atan2(-Math.sin(ang), Math.cos(ang)), 'jogCircle', { wavePhase: i * 0.4 }, 'happy');
        });
      } else {
        const placeV = (list, sideSign) => {
          list.forEach((p, i) => {
            const rank = i - (list.length - 1) / 2;
            const px = rank * 1.75;
            const pz = sideSign * (2.8 + Math.abs(rank) * 0.8);
            const face = sideSign > 0 ? Math.PI : 0;
            place(p, px, pz, face, 'cheerClap', { wavePhase: sideSign > 0 ? 0 : Math.PI * 0.5 }, i % 2 === 0 ? 'steal' : 'happy');
          });
        };
        placeV(homeActive,  1);
        placeV(awayActive, -1);
      }

      if (setInfo.frontCam) {
        this.camera.position.set(0, setInfo.camY || 11.5, setInfo.camZ || 24.5);
        this._camCurLook.set(0, 1.9, setInfo.lookZ || 0);
      } else {
        this.camera.position.set(0, 13.5, 25);
        this._camCurLook.set(0, 2.0, 0);
      }
      this.camera.lookAt(this._camCurLook);
    },

    /** ハーフタイム演出の毎フレーム更新 */
    _updateHalftimePhase(dt) {
      this.halftimeElapsed += dt;
      const setInfo = this.halftimeSet;
      const syncMotion = setInfo && setInfo.syncClock;

      if (setInfo && setInfo.id === 'circleJog') {
        const ringR = 7.4;
        const speedRad = 0.56;
        for (let i = 0; i < this.players.length; i++) {
          const p = this.players[i];
          if (p.sentOff || !p._htOrbit) continue;
          p._htOrbit.ang += dt * speedRad;
          const a = p._htOrbit.ang;
          p.x = Math.cos(a) * ringR;
          p.z = Math.sin(a) * ringR;
          p.rotY = Math.atan2(-Math.sin(a), Math.cos(a));
          p.char.root.position.set(p.x, 0, p.z);
          p.char.root.rotation.set(0, p.rotY, 0);
        }
        const rally = (this.halftimeElapsed * 0.95) % 2;
        const leg = rally < 1 ? rally : (2 - rally);
        this.ball.setPosition(-2.2 + leg * 4.4, 0.65 + Math.sin(leg * Math.PI) * 3.1, 0);
        this.ball.mesh.rotation.x += dt * 12;
      } else if (setInfo && setInfo.ballBounce) {
        const bounce = Math.abs(Math.sin(this.halftimeElapsed * 4.2));
        this.ball.setPosition(setInfo.ballX || 0, this.ball.radius + bounce * 1.65, setInfo.ballZ || 0);
        this.ball.mesh.rotation.y += dt * 7;
      }

      this.players.forEach((p, i) => {
        if (p.sentOff) return;
        const tArg = syncMotion ? this.halftimeElapsed : (this.clockTime + i * 0.35);
        SoccerGame.MatchAssets.updateMatchCharacter(p.char, dt, tArg);
        p.yellowBadge.faceCamera(this.camera);
      });
      this.ball.update(dt, this.clockTime, this.particles);

      if (setInfo && setInfo.frontCam) {
        const sway = Math.sin(this.halftimeElapsed * 0.36) * 8.5;
        this._camTargetPos.set(sway, setInfo.camY || 11.5, setInfo.camZ || 24.5);
        this._camLookAt.set(0, 1.9, setInfo.lookZ || 0);
      } else {
        const ang = this.clockTime * 0.24;
        this._camTargetPos.set(Math.sin(ang) * 25, 12.2 + Math.sin(this.clockTime * 0.6) * 2.0, Math.cos(ang) * 26);
        this._camLookAt.set(0, 2.0, 0);
      }
      this.camera.position.lerp(this._camTargetPos, Math.min(1, dt * 3.5));
      this._camCurLook.lerp(this._camLookAt, Math.min(1, dt * 4.0));
      this.camera.lookAt(this._camCurLook);

      if (this.phase === 'halftimeAnim') {
        this.phaseTimer = Math.max(0, this.phaseTimer - dt);
        if (this.cb.onHalftime) {
          this.cb.onHalftime(true, this._buildBreakInfo(false));
        }
        if (this.phaseTimer <= 0) {
          this.enterPhase('halftimeReady');
          this.sound.sfx('cheer');
          this.stadium.triggerCrowdCheer(2.5);
          if (this.cb.onHalftime) {
            this.cb.onHalftime(true, this._buildBreakInfo(true));
          }
        }
      }
    },

    /** 各ピリオド間（後半前・延長前半前・延長後半前・PK戦前）の小休止アニメーションをセットアップ */
    _startHalftimeBreak(nextStage = 'secondHalf', forcedSetIdx = null) {
      this.pendingBreakNext = nextStage;
      this.enterPhase('halftimeAnim', { timer: this.halftimeTotalSec });
      this.ball.clearSpecialAura();
      this.specialVfx.clear();
      this.netRip.reset();

      const totalSets = HALFTIME_SETS.length;
      let chosen;
      if (forcedSetIdx !== null && forcedSetIdx !== undefined && isFinite(forcedSetIdx)) {
        chosen = Math.floor(forcedSetIdx);
      } else {
        chosen = Math.floor(Math.random() * totalSets);
        if (chosen === this.halftimeSetIndex) {
          chosen = (chosen + 1 + Math.floor(Math.random() * (totalSets - 1))) % totalSets;
        }
      }
      this._applyHalftimeSet(chosen);

      const sbText = nextStage === 'pk' ? 'つぎは PK！' : (nextStage === 'secondHalf' ? 'ハーフタイム' : 'えんちょう');
      this.stadium.updateScoreboard(this.scores.home, this.scores.away, 'きゅうけい', sbText);
      this.stadium.triggerCrowdCheer(3.5);
      this.sound.setBgm('halftime');
      this.sound.sfx('cheer');
      if (nextStage === 'secondHalf') this.sound.say('halftime', { priority: 3 });
      else if (nextStage === 'extra1') this.sound.say('extraTime', { priority: 3 });
      else if (nextStage === 'pk') this.sound.say('pkStart', { priority: 3 });

      if (this.cb.onHalftime) {
        this.cb.onHalftime(true, this._buildBreakInfo(false));
      }
      this._emitHUD(true);
    },

    /** 小休止後の開始ボタンタップから次ステージへ遷移 */
    _advanceAfterBreak() {
      const next = this.pendingBreakNext;
      this.lastCountdownSec = 0;
      this.sound.setBgmTempo(1.0);
      if (next === 'secondHalf') {
        this.period = 'secondHalf';
        this.periodTimeLeft = this.cfg.MATCH.halfDurationSec;
        // 後半コートチェンジ：攻める向きは上のまま、ベンチ・応援席・看板・芝目・太陽を180°反転！
        if (this.stadium && this.stadium.setCourtSideFlipped) {
          this.stadium.setCourtSideFlipped(true);
        }
        this._startKickoff('away', false);
        if (this.cb.onBanner) {
          this.cb.onBanner('🔄 コートチェンジ！', 'こうはん スタート!!（せめるむきは うえのまま！）', 'info', 1.7);
        }
        this.sound.setBgm('secondHalf');
        this.sound.sfx('whistle');
        this.sound.say('secondHalf', { priority: 3 });
        this._triggerCrowdCheer(false, null, { force: true, duration: 2.8 });
      } else if (next === 'extra1') {
        this.period = 'extra1';
        this.periodTimeLeft = this.cfg.MATCH.extraHalfDurationSec;
        if (this.stadium && this.stadium.setCourtSideFlipped) {
          this.stadium.setCourtSideFlipped(false);
        }
        this._startKickoff('home', false);
        this.sound.setBgm('extra');
        this.sound.sfx('whistle');
        this._triggerCrowdCheer(false, null, { force: true, duration: 2.8 });
      } else if (next === 'extra2') {
        this.period = 'extra2';
        this.periodTimeLeft = this.cfg.MATCH.extraHalfDurationSec;
        // 延長後半コートチェンジ：攻める向きは上のまま、コート風景のみ180°反転！
        if (this.stadium && this.stadium.setCourtSideFlipped) {
          this.stadium.setCourtSideFlipped(true);
        }
        this._startKickoff('away', false);
        if (this.cb.onBanner) {
          this.cb.onBanner('🔄 コートチェンジ！', 'えんちょう こうはん スタート!!', 'info', 1.6);
        }
        this.sound.setBgm('extra');
        this.sound.sfx('whistle');
        this._triggerCrowdCheer(false, null, { force: true, duration: 2.8 });
      } else if (next === 'pk') {
        this._startPKShootout();
      }
      this._emitHUD(true);
    }
  });
})(window);
