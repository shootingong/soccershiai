/**
 * 11人対11人 3Dサッカー ゲームエンジン
 * 要件：
 *  - GK＋4-3-3（11vs11）、控えめな移動速度、前半3分・後半3分→延長戦→PK戦
 *  - 自動ドリブル、味方タップでパス（軌道上インターセプト有）
 *  - 相手ゴール／シュートボタンでシュート（距離別得点率：自陣超ロング5%、PA内25%、GA内75%）
 *  - 守備並走＋味方タップで接近＆スライディング（奪取率50%）、敵も同様にスライディング
 *  - 敵シュート飛来時にボール／キャッチボタンタップでGKキャッチ（失敗時はランダム判定）→即味方へスロー
 *  - 両チームテンションゲージ（1試合両チーム計4本前後のひっさつシュート）→満タン時100%ゴール決定
 *  - ゴールパフォーマンス＋別角度スローモーションリプレイ×2（スキップ可）
 */
(function (root) {
  'use strict';

  const SoccerGame = (root.SoccerGame = root.SoccerGame || {});

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function dist2D(x1, z1, x2, z2) {
    return Math.hypot(x2 - x1, z2 - z1);
  }

  function lerpAngle(current, target, factor) {
    let diff = target - current;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    return current + diff * factor;
  }

  class MatchEngine {
    constructor(canvas, callbacks = {}) {
      this.canvas = canvas;
      this.cb = callbacks;
      this.cfg = SoccerGame.Config;
      this.PITCH = this.cfg.PITCH;
      this.sound = SoccerGame.Sound;

      // Three.js シーン構築（soccer3d-kit の createSceneSetup を使用し、フルスタジアム用に視野を拡張）
      this.setup = Soccer3D.createSceneSetup(canvas, {
        skyColor: '#5ec8f8',
        fogColor: '#9cd9fb',
        fogNear: 88,
        fogFar: 215,
        mobileLightweight: true
      });
      this.scene = this.setup.scene;
      this.camera = this.setup.camera;
      this.renderer = this.setup.renderer;
      this.camera.far = 280;
      this.camera.updateProjectionMatrix();

      // 3Dスタジアム＆エフェクトプール構築
      this.stadium = SoccerGame.MatchAssets.createMatchStadium(this.PITCH);
      this.scene.add(this.stadium.root);

      this.particles = Soccer3D.createParticlePool(72);
      this.scene.add(this.particles.root);

      this.dustPool = SoccerGame.MatchAssets.createDustPool(40);
      this.scene.add(this.dustPool.root);

      this.confettiPool = SoccerGame.MatchAssets.createConfettiPool(80);
      this.scene.add(this.confettiPool.root);

      this.shockwaves = SoccerGame.MatchAssets.createShockwavePool(12);
      this.scene.add(this.shockwaves.root);

      this.tapPulse = SoccerGame.MatchAssets.createTapPulseRing();
      this.scene.add(this.tapPulse.mesh);

      // ピッチ上タップ移動の目的地3Dマーカー＆ひっさつシュート用ゴールネット突き破り演出
      this.moveMarker = SoccerGame.MatchAssets.createMoveTargetMarker();
      this.scene.add(this.moveMarker.group);

      this.netRip = SoccerGame.MatchAssets.createNetRipEffect();
      this.scene.add(this.netRip.root);

      // 7種類のひっさつシュート専用3Dエフェクトシステム（龍・雷・虹・隕石・虎・黒風・紅蓮爪）
      this.specialVfx = SoccerGame.SpecialVFX.createSpecialVFXSystem();
      this.scene.add(this.specialVfx.root);

      // 相手ゴール用タップガイド＆敵シュートキャッチリング
      this.goalTapGuide = SoccerGame.MatchAssets.createGoalTapGuide(this.PITCH.goalWidth, this.PITCH.goalHeight);
      this.goalTapGuide.group.position.set(0, 0, -this.PITCH.halfL);
      this.scene.add(this.goalTapGuide.group);

      this.catchRing = SoccerGame.MatchAssets.createCatchTargetRing();
      this.scene.add(this.catchRing.group);

      // サッカーボール（soccer3d-kit の createBall を活用）
      this.ballPreset = 'b_normal';
      this.homeUniform = 'u_japan';
      this.ball = Soccer3D.createBall({ ball: this.ballPreset, radius: 0.42 });
      this.scene.add(this.ball.root);

      // 22人の選手を生成（ホーム11人＋アウェイ11人）
      this.players = [];
      this.homePlayers = [];
      this.awayPlayers = [];
      this._buildTeams();

      // リプレイシステム
      this.replay = new SoccerGame.ReplaySystem(this.players.length);

      // 試合状態
      this.clockTime = 0;
      this.paused = false;
      this.phase = 'title'; // title, kickoffWait, playing, foulPause, cutin, goalPerf, replay1, replay2, halftimeAnim, halftimeReady, periodBreak, pkIntro, pkAim, pkShot, pkResultWait, finished
      this.phaseTimer = 0;
      this.phaseMaxWait = 0;
      this.voiceDoneDelay = 0;
      this.period = 'firstHalf'; // firstHalf, secondHalf, extra1, extra2, pk
      this.periodTimeLeft = this.cfg.MATCH.halfDurationSec;
      this.kickoffTeam = 'home';
      this.halftimeTotalSec = this.cfg.MATCH.halftimeBreakSec;
      this.pendingBreakNext = 'secondHalf'; // secondHalf | extra1 | extra2 | pk
      this.foulResumePlayer = null;
      this.foulIsPK = false;
      this.freeKick = { team: 'home', kicker: null, spotX: 0, spotZ: 0, aiTimer: 0 };
      this.crowdCheerTimer = 11 + Math.random() * 7;

      // ピッチ上のタップ移動目標＆長押し1.5倍ダッシュ＆ダブルタップロブパス判定
      this.moveTarget = null;
      this.dashHold = { active: false, pointerId: null, holdTime: 0, exhausted: false };
      this.lastGroundTap = { time: 0, clientX: 0, clientY: 0 };
      this._groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
      this._tapRay = new THREE.Raycaster();
      this._tapNdc = new THREE.Vector2();
      this._tapHit = new THREE.Vector3();

      this.scores = { home: 0, away: 0 };
      this.tension = { home: 0, away: 0 };
      this.tensionNotifiedFull = false;
      this.stats = {
        shots: { home: 0, away: 0 },
        specials: { home: 0, away: 0 },
        steals: { home: 0, away: 0 },
        saves: { home: 0, away: 0 }
      };

      // ボール挙動ステート
      this.ballState = {
        mode: 'carried', // carried, pass, shot, gkHold, gkThrow, loose
        carrier: null,
        lastTeam: 'home',
        // パス・シュート・スロー軌道
        startPos: new THREE.Vector3(),
        ctrlPos: new THREE.Vector3(),
        goalCrossPos: new THREE.Vector3(),
        endPos: new THREE.Vector3(),
        prevPos: new THREE.Vector3(),
        netRipPos: new THREE.Vector3(),
        t: 0,
        dur: 1,
        pGoalLine: 0.86,
        pGkPlane: 0.82,
        pkAimX: 0,
        pkAimY: 1.5,
        pkSaveZ: -43.05,
        pkGoalZ: -44,
        pkOutSign: -1,
        arcH: 1.0,
        fromPlayer: null,
        toPlayer: null,
        shotTeam: 'home',
        shotOutcome: 'goal', // goal, save, post, sideNet
        goalZ: -44,
        outSign: -1,
        isSpecial: false,
        specialId: null,
        specialShotDef: null,
        zigzagPts: [],
        zigzagCornerPassed: 0,
        meteorApex: new THREE.Vector3(),
        meteorApexTriggered: false,
        clawTriggered: false,
        clawTriggerZ: -38,
        helixRadius: 2.2,
        helixDir: 1,
        willScore: false,
        isPostMiss: false,
        enteredGoalFrame: false,
        goalLineChecked: false,
        netRipped: false,
        caughtByTap: false,
        gkDove: false,
        shockTimer: 0,
        gkHoldTimer: 0,
        looseVx: 0,
        looseVy: 0,
        looseVz: 0
      };

      // ひっさつシュート待機情報（カットイン後に発射）
      this.pendingSpecialShot = null;

      // ひっさつシュート 20% キーパーキャッチ＆ブルブル焦らし対決ステート
      this.specialClash = {
        active: false,
        gk: null,
        shooter: null,
        team: 'home',
        specialId: null,
        goalZ: -44,
        outSign: -1,
        baseX: 0,
        baseY: 1.45,
        baseZ: -42.2,
        breakStartZ: -43.2,
        prevBallZ: -43.2,
        elapsed: 0,
        pulseTimer: 0,
        popStep: 0,
        willBreak: false,
        breakProgress: 0,
        netRipped: false
      };
      this.forceSpecialClashMode = null; // null=通常確率(20%/50%), 'none'=対決なし, 'break'=吹っ飛ばし検証, 'save'=キャッチ検証
      this.forceSpecialShotId = null;    // 検証・シミュレーター用：特定ひっさつ技IDを固定発動
      this.simMode = false;              // ひっさつシュート専用シミュレーターモード中か
      this.halftimeSetIndex = -1;        // 直前に選ばれたハーフタイム演出セット番号（連続重複回避）
      this.halftimeSet = null;           // 現在実行中のハーフタイム演出セット情報
      this.halftimeElapsed = 0;          // ハーフタイム演出の経過秒数

      // ゴール情報
      this.lastGoal = {
        team: 'home', scorer: null, goalX: 0, goalY: 1.6, goalZ: -44,
        isSpecial: false, specialId: null,
        clawTriggerZ: null, clawTriggeredInReplay: false,
        ripX: 0, ripY: 1.6, ripZ: -46.5, outSign: -1
      };

      // 敵AI制御タイマー
      this.enemySlideCooldown = 2.0;
      this.enemyActionCooldown = 1.0;

      // PK状態（試合終了後のPK戦 と ペナルティエリア内ファウルによる試合中PK の両方を管理）
      this.pk = {
        isMatchPK: false,
        goalZ: -this.PITCH.halfL,
        turn: 'home', // 'home' or 'away'
        round: 0,
        results: { home: [], away: [] },
        kicker: null,
        keeper: null,
        aimX: 0,
        aimY: 1.5,
        tapSaved: false
      };

      // カメラ補間用一時ベクトル（GC回避）
      this._camTargetPos = new THREE.Vector3(0, 26, 28);
      this._camLookAt = new THREE.Vector3(0, 1.2, 0);
      this._camCurLook = new THREE.Vector3(0, 1.2, 0);
      this._tmpVec = new THREE.Vector3();

      this._resetPositionsForKickoff('home');
      this.resize();
    }

    /** GK＋4-3-3 の両チーム計22人を構築 */
    _buildTeams() {
      const form = this.cfg.FORMATION_433;
      const spikesHome = ['s_gold', 's_sky', 's_white', 's_neon'];
      const spikesAway = ['s_orange', 's_white', 's_pink', 's_orange'];

      ['home', 'away'].forEach((team) => {
        const isHome = team === 'home';
        const list = isHome ? this.homePlayers : this.awayPlayers;

        form.forEach((slot, idx) => {
          const isGK = slot.role === 'GK';
          const ch = Soccer3D.createCharacter({
            uniform: isHome ? this.homeUniform : 'u_red',
            spike: isHome ? spikesHome[idx % spikesHome.length] : spikesAway[idx % spikesAway.length],
            number: slot.num,
            variant: slot.variant,
            isKeeper: isGK
          });

          if (!isHome && isGK) {
            SoccerGame.MatchAssets.applyAwayKeeperLook(ch);
          }

          // 足元リング＆頭上マーカーを選手ルートへ追加
          const ring = SoccerGame.MatchAssets.createPlayerRing(isHome ? '#38bdf8' : '#f87171');
          ring.visible = false;
          ch.root.add(ring);

          const marker = SoccerGame.MatchAssets.createOverheadMarker(isHome ? '#fde047' : '#ef4444');
          marker.visible = false;
          ch.root.add(marker);

          // 各選手の3Dダッシュゲージ（ダッシュ中のみ表示）＆イエローカードバッジ
          const dashGauge = SoccerGame.MatchAssets.createDashGauge();
          ch.root.add(dashGauge.group);

          const yellowBadge = SoccerGame.MatchAssets.createYellowCardBadge();
          ch.root.add(yellowBadge.group);

          this.scene.add(ch.root);

          const player = {
            id: `${team}_${idx}`,
            index: this.players.length,
            team,
            role: slot.role,
            isGK,
            num: slot.num,
            name: slot.name,
            homeX: isHome ? slot.x : -slot.x,
            homeZ: isHome ? slot.z : -slot.z,
            x: isHome ? slot.x : -slot.x,
            z: isHome ? slot.z : -slot.z,
            rotY: isHome ? Math.PI : 0,
            char: ch,
            ring,
            marker,
            dashGauge,
            yellowBadge,
            // ステート
            stunTimer: 0,
            slideTimer: 0,
            slideDirX: 0,
            slideDirZ: 0,
            slideChecked: false,
            chaseCarrier: false,
            chaseTimer: 0,
            dustTimer: 0,
            // ダッシュ＆カード＆表情状態
            stamina: 1.0,
            isDashing: false,
            yellowCards: 0,
            sentOff: false,
            exprMood: 'normal',
            exprTimer: 0,
            targetX: isHome ? slot.x : -slot.x,
            targetZ: isHome ? slot.z : -slot.z
          };

          this.players.push(player);
          list.push(player);
        });
      });
    }

    /** タイトル画面からのカスタマイズ反映 */
    setAppearance(uniformId, ballId) {
      if (uniformId) {
        this.homeUniform = uniformId;
        this.homePlayers.forEach(p => {
          if (!p.isGK) p.char.setEquipment({ uniform: uniformId });
        });
      }
      if (ballId) {
        this.ballPreset = ballId;
        this.ball.setAppearance(ballId);
      }
    }

    resize() {
      const info = this.setup.resize();
      // Fire HD 8 縦向き（aspect ≈ 0.625）でピッチ横幅が広く見えるようFOV調整
      this.camera.fov = info.isPortrait ? 54 : 44;
      this.camera.updateProjectionMatrix();
    }

    /** 新規試合スタート */
    startMatch() {
      this.paused = false;
      this.scores.home = 0;
      this.scores.away = 0;
      this.tension.home = 0;
      this.tension.away = 0;
      this.tensionNotifiedFull = false;
      this.stats = {
        shots: { home: 0, away: 0 },
        specials: { home: 0, away: 0 },
        steals: { home: 0, away: 0 },
        saves: { home: 0, away: 0 }
      };
      this.period = 'firstHalf';
      this.periodTimeLeft = this.cfg.MATCH.halfDurationSec;
      this.kickoffTeam = 'home';
      this.pendingBreakNext = 'secondHalf';
      this.foulResumePlayer = null;
      this.foulIsPK = false;
      this.specialClash.active = false;
      this.forceSpecialClashMode = null;
      this.forceSpecialShotId = null;
      this.simMode = false;
      this.pk.isMatchPK = false;
      this.pk.goalZ = -this.PITCH.halfL;
      this.goalTapGuide.group.position.set(0, 0, -this.PITCH.halfL);

      // 全選手のカード・退場・スタミナを初期化
      this.players.forEach(p => {
        p.yellowCards = 0;
        p.sentOff = false;
        p.stamina = 1.0;
        p.isDashing = false;
        p.exprMood = 'normal';
        p.exprTimer = 0;
        SoccerGame.MatchAssets.setCharacterExpression(p.char, 'normal');
        p.char.root.visible = true;
        p.dashGauge.group.visible = false;
        p.yellowBadge.group.visible = false;
      });

      this._startKickoff('home', true);
      this.sound.setBgm('firstHalf');
      this.sound.sfx('whistle');
      this.sound.say('kickoff', { priority: 3 });
      this._emitHUD(true);
    }

    setPaused(flag) {
      this.paused = Boolean(flag);
      this.sound.setBgmPaused(this.paused);
      if (this.paused) this.sound.stopVoice();
    }

    returnToTitle() {
      this.paused = false;
      this.sound.setBgmPaused(false);
      this.sound.setBgm('title');
      this.phase = 'title';
      this.replay.stop();
      this.ball.clearSpecialAura();
      this.catchRing.group.visible = false;
      this.goalTapGuide.group.visible = false;
      this.netRip.reset();
      this.specialVfx.clear();
      this._clearMoveTarget();
      this.foulIsPK = false;
      this.specialClash.active = false;
      this.forceSpecialClashMode = null;
      this.forceSpecialShotId = null;
      this.simMode = false;
      this.pk.isMatchPK = false;
      this.pk.goalZ = -this.PITCH.halfL;
      if (this.cb.onHalftime) this.cb.onHalftime(false);
      this._resetPositionsForKickoff('home');
      this.sound.stopVoice();
    }

    /* =====================================================================
       ひっさつシュート専用シミュレーター（タイトル隅ボタンから起動）
       ===================================================================== */

    /** ひっさつシミュレーター待機画面へ移行 */
    enterSpecialSimMode() {
      this.simMode = true;
      this.paused = false;
      this.replay.stop();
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
      if (this.cb.onSimState) this.cb.onSimState(true, false);
    }

    /** シミュレーター終了してタイトル画面へ戻す */
    exitSpecialSimMode() {
      this.simMode = false;
      this.returnToTitle();
      if (this.cb.onSimState) this.cb.onSimState(false, false);
    }

    /** シミュレーター演出を中断して技選択パネルへ即座に戻る */
    stopSpecialSimPlayback() {
      if (!this.simMode) return;
      this.sound.stopVoice();
      this._returnToSimIdle();
    }

    /** シミュレーター待機時のピッチ配置とカメラを初期化 */
    _setupSimIdleScene() {
      this.phase = 'simIdle';
      this._resetPositionsForKickoff('home');
      this.stadium.updateScoreboard(0, 0, 'SIM', 'SPECIAL');
      this.camera.position.set(0, 18, 22);
      this._camCurLook.set(0, 1.8, -14);
      this.camera.lookAt(this._camCurLook);
    }

    /** 1本のシミュレーション再生完了後に技選択状態へ復帰 */
    _returnToSimIdle() {
      this.replay.stop();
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
      this._setupSimIdleScene();
      if (this.cb.onSimState) this.cb.onSimState(true, false);
    }

    /** 指定したひっさつ技・距離・GK対決モードで即座にシミュレーション発射！ */
    runSpecialSim(shotId, distMode = 'mid', clashMode = 'none') {
      if (!this.simMode) this.simMode = true;
      const shotDef = this.cfg.SPECIAL_SHOT_BY_ID[shotId] || this.cfg.SPECIAL_SHOTS.home[0];
      const team = shotDef.team;
      const targetGoalZ = team === 'home' ? -this.PITCH.halfL : this.PITCH.halfL;
      const outSign = targetGoalZ < 0 ? -1 : 1; // 北:-1, 南:+1

      this.paused = false;
      this.replay.stop();
      this.replay.clear();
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
      const shooter = attackList.find(p => p.role === 'ST') || attackList[1];
      const defendGK = defendList[0];

      // 軌道とエフェクトが見やすいよう、キッカーと守備GKを中央へ、他選手は左右サイドへすっきり配置
      let sideIdx = 0;
      this.players.forEach(p => {
        p.sentOff = false;
        p.yellowCards = 0;
        p.stunTimer = 0;
        p.slideTimer = 0;
        p.chaseCarrier = false;
        p.isDashing = false;
        p.ring.visible = false;
        p.marker.visible = false;
        p.dashGauge.group.visible = false;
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

      // カメラをキッカー付近へ寄せてカットインへの移行を滑らかにする
      const camSide = team === 'home' ? 1 : -1;
      this.camera.position.set(shooter.x + 6.5, 4.2, shooter.z + camSide * 9.0);
      this._camCurLook.set(shooter.x, 1.3, shooter.z);
      this.camera.lookAt(this._camCurLook);

      this.tension[team] = this.cfg.TENSION.max;
      this.forceSpecialShotId = shotDef.id;
      this.forceSpecialClashMode = clashMode === 'break' ? 'break' : (clashMode === 'save' ? 'save' : 'none');

      this.phase = 'playing';
      if (this.cb.onSimState) this.cb.onSimState(true, true);
      this._initiateShot(shooter);
    }

    _clearMoveTarget() {
      this.moveTarget = null;
      this.dashHold.active = false;
      this.dashHold.pointerId = null;
      this.dashHold.holdTime = 0;
      this.dashHold.exhausted = false;
      if (this.moveMarker) this.moveMarker.hide();
    }

    /** 選手の表情を一時的に切り替え（duration秒後に自動で通常顔へ戻す） */
    _setPlayerMood(player, mood, duration = 1.5) {
      if (!player || player.sentOff) return;
      player.exprMood = mood || 'normal';
      player.exprTimer = mood === 'normal' ? 0 : Math.max(0.2, duration);
      SoccerGame.MatchAssets.setCharacterExpression(player.char, player.exprMood);
    }

    /** 全選手の表情タイマーを更新し、終了したら通常顔へ戻す */
    _updatePlayerExpressions(dt) {
      for (let i = 0; i < this.players.length; i++) {
        const p = this.players[i];
        if (p.sentOff) continue;
        if (p.isDashing) {
          if (p.exprMood !== 'shoot') {
            p.exprMood = 'shoot';
            SoccerGame.MatchAssets.setCharacterExpression(p.char, 'shoot');
          }
          continue;
        }
        if (p.exprTimer > 0) {
          p.exprTimer -= dt;
          if (p.exprTimer <= 0) {
            p.exprTimer = 0;
            p.exprMood = 'normal';
            SoccerGame.MatchAssets.setCharacterExpression(p.char, 'normal');
          }
        } else if (p.exprMood !== 'normal' && this.phase === 'playing') {
          p.exprMood = 'normal';
          SoccerGame.MatchAssets.setCharacterExpression(p.char, 'normal');
        }
      }
    }

    /** 試合中の歓声を鳴らし、観客ウェーブ＆応援ポップを発生させる */
    _triggerCrowdCheer(withPop = true) {
      this.sound.sfx('cheer');
      this.stadium.triggerCrowdCheer(2.6);
      if (withPop && this.cb.onComicPop) {
        const chants = ['ワァァァーッ!!', 'イケーッ!!', 'ガンバレー!!', 'オーーッ!!'];
        const txt = chants[Math.floor(Math.random() * chants.length)];
        const rect = this.canvas.getBoundingClientRect();
        const px = rect.width * (0.28 + Math.random() * 0.44);
        const py = 185 + Math.random() * 45;
        this.cb.onComicPop(txt, px, py, 'cheer');
      }
    }

    /** ハーフタイム（後半前・延長前半前・延長後半前・PK前）の小休止後にボタンタップで次ステージを開始 */
    startSecondHalf() {
      if (this.paused) return;
      if (this.phase !== 'halftimeReady' && this.phase !== 'halftimeAnim') return;
      if (this.cb.onHalftime) this.cb.onHalftime(false);
      this._advanceAfterBreak();
    }

    /** キックオフ配置へ戻す */
    _resetPositionsForKickoff(team) {
      this.ball.clearSpecialAura();
      this.specialVfx.clear();
      this.catchRing.group.visible = false;
      this.netRip.reset();
      this._clearMoveTarget();

      const teamList = team === 'home' ? this.homePlayers : this.awayPlayers;
      const kickerCandidate =
        teamList.find(p => p.role === 'ST' && !p.sentOff) ||
        teamList.find(p => !p.isGK && !p.sentOff) ||
        teamList[0];

      this.players.forEach(p => {
        p.stunTimer = 0;
        p.slideTimer = 0;
        p.chaseCarrier = false;
        p.chaseTimer = 0;
        p.isDashing = false;
        p.dashGauge.group.visible = false;
        p.exprMood = 'normal';
        p.exprTimer = 0;
        SoccerGame.MatchAssets.setCharacterExpression(p.char, 'normal');

        if (p.sentOff) {
          p.char.root.visible = false;
          p.ring.visible = false;
          p.marker.visible = false;
          p.yellowBadge.group.visible = false;
          return;
        }

        p.char.root.visible = true;
        p.yellowBadge.group.visible = (p.yellowCards === 1);
        p.x = p.homeX;
        p.z = p.homeZ;
        // キックオフチーム以外はセンターサークル外へ少し引く
        if (p.team !== team && Math.hypot(p.x, p.z) < 9.2) {
          p.z = p.team === 'home' ? 9.5 : -9.5;
        }
        if (p === kickerCandidate) {
          p.x = 0;
          p.z = team === 'home' ? 0.9 : -0.9;
        }
        p.rotY = p.team === 'home' ? Math.PI : 0;
        p.char.root.position.set(p.x, 0, p.z);
        p.char.root.rotation.set(0, p.rotY, 0);
        p.char.playAction(p.isGK ? 'keeperIdle' : 'idle', { loop: true });
      });

      this.ballState.mode = 'carried';
      this.ballState.carrier = kickerCandidate;
      this.ballState.lastTeam = team;
      this.ball.setPosition(0, this.ball.radius, 0);
      this.enemySlideCooldown = 2.4;
      this.enemyActionCooldown = 1.6;
      this.replay.clear();
    }

    _startKickoff(team, showBanner = false) {
      this._resetPositionsForKickoff(team);
      this.phase = 'kickoffWait';
      this.phaseTimer = 0.85;
      if (showBanner && this.cb.onBanner) {
        this.cb.onBanner('KICK OFF!', 'さあ、しあいスタート！', 'info', 1.1);
      }
      this._syncScoreboard();
    }

    /* =====================================================================
       ユーザー入力処理（タップ＆大型ボタン）
       ===================================================================== */

    /** 3Dキャンバス上のタップ開始処理（空きスペース長押しで1.5倍ダッシュ対応） */
    handleCanvasTap(clientX, clientY, pointerId = null) {
      if (this.paused) return;

      // PK戦のタップ処理
      if (this.phase === 'pkAim') {
        this._handlePKAimTap(clientX, clientY);
        return;
      }
      if (this.phase === 'pkShot' && this.pk.turn === 'away') {
        this._tryPKCatchTap(clientX, clientY, false);
        return;
      }

      if (this.phase !== 'playing' && this.phase !== 'freeKick') return;

      // フリーキック中：自チームフリーキック操作のみ受け付け（ドリブル不可・必ずキックで再開！）
      if (this.phase === 'freeKick') {
        if (this.freeKick.team !== 'home' || !this.freeKick.kicker) return;
        const fkKicker = this.freeKick.kicker;

        // 1. 相手ゴールタップ → フリーキック直接シュート！
        const hitGoal =
          Soccer3D.pickObject(this.camera, clientX, clientY, [this.stadium.northGoal], this.canvas) >= 0 ||
          this._isTapNearGoal(clientX, clientY, -this.PITCH.halfL);
        if (hitGoal) {
          this.triggerShootButton();
          return;
        }

        // 2. 味方選手タップ → その味方へフリーキックパス！
        const candidates = this.homePlayers.filter(p => !p.sentOff && p !== fkKicker && p.stunTimer <= 0);
        const picked = this._pickPlayerByTap(clientX, clientY, candidates, 68);
        if (picked) {
          this.phase = 'playing';
          this.moveMarker.hide();
          this._executePass(fkKicker, picked);
          return;
        }

        // 3. 地面タップ：ダブルタップのみ弧を描く浮き球フリーキック（シングルタップではドリブル禁止！）
        const groundPt = this._screenToPitchPoint(clientX, clientY);
        if (groundPt) {
          const now = performance.now();
          const isDoubleTap =
            (now - this.lastGroundTap.time <= 380) &&
            (Math.hypot(clientX - this.lastGroundTap.clientX, clientY - this.lastGroundTap.clientY) <= 76);

          if (isDoubleTap) {
            this.lastGroundTap.time = 0;
            this.phase = 'playing';
            this.moveMarker.hide();
            this._executeLobPassToPoint(fkKicker, groundPt.x, groundPt.z);
          } else {
            // シングルタップ時はダブルタップ待ちとして座標だけ記録し、ドリブルは開始しない
            this.lastGroundTap.time = now;
            this.lastGroundTap.clientX = clientX;
            this.lastGroundTap.clientY = clientY;
            this.tapPulse.trigger(groundPt.x, groundPt.z, '#94a3b8');
            this._spawnComicPop('けってスタート!', fkKicker.x, 2.2, fkKicker.z, 'normal');
          }
        }
        return;
      }

      // 1. 敵シュート飛来中：ボールタップでGKキャッチ！
      if (this.ballState.mode === 'shot' && this.ballState.shotTeam === 'away' && !this.ballState.isSpecial) {
        if (this._isTapNearWorld(clientX, clientY, this.ball.group.position.x, this.ball.group.position.y, this.ball.group.position.z, 96)) {
          this.triggerCatchButton();
          return;
        }
      }

      // 2. 自チーム攻撃中（ボール保持時）：
      //    相手ゴールタップ → シュート / 味方タップ → パス / 地面ダブルタップ → 弧を描く浮き球パス / 地面シングルタップ → 移動（長押しで1.5倍ダッシュ！）
      if (this.ballState.mode === 'carried' && this.ballState.carrier && this.ballState.carrier.team === 'home') {
        // 相手ゴールのタップ判定（Raycaster ＋ 2D矩形ゆとり判定）
        const hitGoal =
          Soccer3D.pickObject(this.camera, clientX, clientY, [this.stadium.northGoal], this.canvas) >= 0 ||
          this._isTapNearGoal(clientX, clientY, -this.PITCH.halfL);

        if (hitGoal) {
          this.triggerShootButton();
          return;
        }

        // 味方選手タップ判定（ボール保持者以外の未退場味方）
        const candidates = this.homePlayers.filter(p => !p.sentOff && p !== this.ballState.carrier && p.stunTimer <= 0);
        const picked = this._pickPlayerByTap(clientX, clientY, candidates, 68);
        if (picked) {
          this._executePass(this.ballState.carrier, picked);
          return;
        }

        // それ以外のピッチ上の場所をタップ → ダブルタップなら弧を描く浮き球パス、シングルタップなら移動＆長押しダッシュ！
        const groundPt = this._screenToPitchPoint(clientX, clientY);
        if (groundPt) {
          const now = performance.now();
          const isDoubleTap =
            (now - this.lastGroundTap.time <= 380) &&
            (Math.hypot(clientX - this.lastGroundTap.clientX, clientY - this.lastGroundTap.clientY) <= 76);

          if (isDoubleTap) {
            this.lastGroundTap.time = 0;
            this._executeLobPassToPoint(this.ballState.carrier, groundPt.x, groundPt.z);
          } else {
            this.lastGroundTap.time = now;
            this.lastGroundTap.clientX = clientX;
            this.lastGroundTap.clientY = clientY;
            this.moveTarget = groundPt;
            this.moveMarker.show(groundPt.x, groundPt.z);
            this.tapPulse.trigger(groundPt.x, groundPt.z, '#fde047');
            this.dashHold.active = true;
            this.dashHold.pointerId = pointerId;
            this.dashHold.holdTime = 0;
            this.dashHold.exhausted = (this.ballState.carrier.stamina <= 0.02);
          }
        }
        return;
      }

      // 3. 守備時（敵チームがボール保持中）：味方選手タップでボールへ走り近づくとスライディング！
      if (this.ballState.mode === 'carried' && this.ballState.carrier && this.ballState.carrier.team === 'away') {
        const defenders = this.homePlayers.filter(p => !p.sentOff && !p.isGK && p.stunTimer <= 0 && p.slideTimer <= 0);
        const picked = this._pickPlayerByTap(clientX, clientY, defenders, 74);
        if (picked) {
          this._commandDefenderSlide(picked);
          return;
        }
        // 敵ボール保持者自身をタップした場合も、一番近い味方が突進してくれる親切設計
        if (this._isTapNearWorld(clientX, clientY, this.ballState.carrier.x, 1.0, this.ballState.carrier.z, 70)) {
          this.triggerSlideButton();
        }
      }
    }

    /** 長押し中に指を動かしたら移動目的地をリアルタイム追従 */
    handleCanvasMove(clientX, clientY, pointerId = null) {
      if (this.paused || this.phase !== 'playing') return;
      if (!this.dashHold.active) return;
      if (pointerId !== null && this.dashHold.pointerId !== null && pointerId !== this.dashHold.pointerId) return;
      if (this.ballState.mode !== 'carried' || !this.ballState.carrier || this.ballState.carrier.team !== 'home') {
        this.dashHold.active = false;
        return;
      }
      const pt = this._screenToPitchPoint(clientX, clientY);
      if (pt) {
        this.moveTarget = pt;
        this.moveMarker.show(pt.x, pt.z);
      }
    }

    /** 指を離したら長押しダッシュ解除（移動自体は目的地まで継続） */
    handleCanvasUp(pointerId = null) {
      if (!this.dashHold.active) return;
      if (pointerId !== null && this.dashHold.pointerId !== null && pointerId !== this.dashHold.pointerId) return;
      this.dashHold.active = false;
      this.dashHold.pointerId = null;
      this.dashHold.holdTime = 0;
      this.dashHold.exhausted = false;
    }

    /** 「シュート！」（または満タン時「ひっさつシュート！」）ボタン（フリーキック・PK時も対応） */
    triggerShootButton() {
      if (this.paused) return;
      if (this.phase === 'pkAim' && this.pk.turn === 'home') {
        const side = Math.random() < 0.5 ? -1 : 1;
        const aimX = side * (1.8 + Math.random() * 1.4);
        const aimY = 1.0 + Math.random() * 1.45;
        this._launchPKShot(aimX, aimY);
        return;
      }
      if (this.phase === 'freeKick' && this.freeKick.team === 'home' && this.freeKick.kicker) {
        this.phase = 'playing';
        this.moveMarker.hide();
        this._initiateShot(this.freeKick.kicker);
        return;
      }
      if (this.phase !== 'playing') return;
      if (this.ballState.mode !== 'carried' || !this.ballState.carrier || this.ballState.carrier.team !== 'home') return;
      this._initiateShot(this.ballState.carrier);
    }

    /** 補助ボタン：「味方へパス」（一番前方のフリー味方へ自動選択パス・フリーキック時も対応） */
    triggerQuickPassButton() {
      if (this.paused) return;
      let carrier = null;
      if (this.phase === 'freeKick' && this.freeKick.team === 'home' && this.freeKick.kicker) {
        carrier = this.freeKick.kicker;
      } else if (this.phase === 'playing' && this.ballState.mode === 'carried' && this.ballState.carrier && this.ballState.carrier.team === 'home') {
        carrier = this.ballState.carrier;
      }
      if (!carrier) return;

      let best = null;
      let bestScore = -Infinity;
      for (const mate of this.homePlayers) {
        if (mate.sentOff || mate === carrier || mate.isGK || mate.stunTimer > 0) continue;
        const d = dist2D(carrier.x, carrier.z, mate.x, mate.z);
        if (d < 4 || d > 44) continue;
        // 前進度（-Zほど良い）＋インターセプトされにくさ
        const forwardGain = (carrier.z - mate.z) * 1.4;
        const safety = this._evaluatePassSafety(carrier, mate) * 18;
        const score = forwardGain + safety - d * 0.25;
        if (score > bestScore) {
          bestScore = score;
          best = mate;
        }
      }
      if (best) {
        if (this.phase === 'freeKick') {
          this.phase = 'playing';
          this.moveMarker.hide();
        }
        this._executePass(carrier, best);
      }
    }

    /** 補助ボタン：「スライディング！」（ボールに一番近い味方へスライディング突進指令） */
    triggerSlideButton() {
      if (this.paused || this.phase !== 'playing') return;
      if (this.ballState.mode !== 'carried' || !this.ballState.carrier || this.ballState.carrier.team !== 'away') return;
      const carrier = this.ballState.carrier;
      let best = null;
      let bestD = Infinity;
      for (const p of this.homePlayers) {
        if (p.sentOff || p.isGK || p.stunTimer > 0 || p.slideTimer > 0) continue;
        const d = dist2D(p.x, p.z, carrier.x, carrier.z);
        if (d < bestD) {
          bestD = d;
          best = p;
        }
      }
      if (best) this._commandDefenderSlide(best);
    }

    /** 「キャッチ！」ボタン（または飛来ボールタップ） */
    triggerCatchButton() {
      if (this.paused) return;
      if (this.phase === 'pkShot' && this.pk.turn === 'away') {
        this._tryPKCatchTap(0, 0, true);
        return;
      }
      if (this.phase !== 'playing') return;
      if (this.ballState.mode !== 'shot' || this.ballState.shotTeam !== 'away' || this.ballState.isSpecial) return;
      if (this.ballState.caughtByTap) return;

      this.ballState.caughtByTap = true;
      this.ballState.willScore = false;
      // 既に逆サイドへダイブ開始していた場合も、即座にボール軌道へダイブ先を上書き！
      const homeGK = this.homePlayers[0];
      const rem = Math.max(0.14, this.ballState.dur * this.ballState.pGoalLine - this.ballState.t);
      homeGK.rotY = Math.PI;
      homeGK.char.root.rotation.y = Math.PI;
      const relX = this.ballState.goalCrossPos.x - homeGK.x;
      this.ballState.gkDove = true;
      homeGK.char.playAction('keeperDive', {
        startX: homeGK.char.bodyRoot.position.x,
        hitX: clamp(-relX, -3.9, 3.9),
        hitY: clamp(this.ballState.goalCrossPos.y, 0.7, 2.75),
        dur: rem,
        loop: false
      });
      this.sound.sfx('catch');
      this._spawnComicPop('キャッチOK!!', this.ball.group.position.x, this.ball.group.position.y + 1.1, this.ball.group.position.z, 'catch');
      this.tapPulse.trigger(this.ball.group.position.x, this.ball.group.position.z, '#4ade80');
    }

    /** リプレイ／ゴールパフォーマンスのスキップ */
    skipReplay() {
      if (this.phase === 'goalPerf' || this.phase === 'replay1' || this.phase === 'replay2') {
        this.replay.stop();
        this.specialVfx.clear();
        if (this.cb.onReplayState) this.cb.onReplayState(false, 0);
        if (this.cb.onBannerHide) this.cb.onBannerHide();
        this._resumeAfterGoal();
      }
    }

    /* =====================================================================
       タップ投影ヘルパー（子供向けに当たり判定を優しく広めに）
       ===================================================================== */
    _isTapNearWorld(clientX, clientY, wx, wy, wz, maxPx) {
      const p = Soccer3D.projectWorldToElement(this.camera, wx, wy, wz, this.canvas);
      if (!p || !p.visible) return false;
      const rect = this.canvas.getBoundingClientRect();
      const tx = clientX - rect.left;
      const ty = clientY - rect.top;
      return Math.hypot(p.x - tx, p.y - ty) <= maxPx;
    }

    _isTapNearGoal(clientX, clientY, goalZ) {
      const left = Soccer3D.projectWorldToElement(this.camera, -this.PITCH.goalWidth * 0.62, 1.8, goalZ, this.canvas);
      const right = Soccer3D.projectWorldToElement(this.camera, this.PITCH.goalWidth * 0.62, 1.8, goalZ, this.canvas);
      const top = Soccer3D.projectWorldToElement(this.camera, 0, this.PITCH.goalHeight + 1.0, goalZ, this.canvas);
      const bot = Soccer3D.projectWorldToElement(this.camera, 0, 0, goalZ, this.canvas);
      if (!left || !right || !top || !bot || !top.visible) return false;
      const rect = this.canvas.getBoundingClientRect();
      const tx = clientX - rect.left;
      const ty = clientY - rect.top;
      const minX = Math.min(left.x, right.x) - 24;
      const maxX = Math.max(left.x, right.x) + 24;
      const minY = Math.min(top.y, bot.y) - 26;
      const maxY = Math.max(top.y, bot.y) + 22;
      return tx >= minX && tx <= maxX && ty >= minY && ty <= maxY;
    }

    /** 画面タップ位置をピッチ地面（y = 0）のワールド座標へ変換 */
    _screenToPitchPoint(clientX, clientY) {
      const rect = this.canvas.getBoundingClientRect();
      this._tapNdc.set(
        ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1,
        -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1
      );
      this._tapRay.setFromCamera(this._tapNdc, this.camera);
      if (!this._tapRay.ray.intersectPlane(this._groundPlane, this._tapHit)) {
        return null;
      }
      // 大きく空方向を向いている異常値を除外しつつピッチ内へクランプ
      if (!isFinite(this._tapHit.x) || !isFinite(this._tapHit.z)) return null;
      return {
        x: clamp(this._tapHit.x, -this.PITCH.halfW + 2.0, this.PITCH.halfW - 2.0),
        z: clamp(this._tapHit.z, -this.PITCH.halfL + 3.2, this.PITCH.halfL - 2.2)
      };
    }

    _pickPlayerByTap(clientX, clientY, candidates, maxPx) {
      if (!candidates.length) return null;
      // まず3D Raycasterで直接ヒット確認
      const rayIdx = Soccer3D.pickObject(this.camera, clientX, clientY, candidates.map(p => p.char), this.canvas);
      if (rayIdx >= 0) return candidates[rayIdx];

      // 次に画面上の2D投影距離で一番近い選手を採用（指が少しズレても気持ちよく反応！）
      const rect = this.canvas.getBoundingClientRect();
      const tx = clientX - rect.left;
      const ty = clientY - rect.top;
      let best = null;
      let bestDist = maxPx;
      for (const p of candidates) {
        const proj = Soccer3D.projectWorldToElement(this.camera, p.x, 1.15, p.z, this.canvas);
        if (!proj || !proj.visible) continue;
        const d = Math.hypot(proj.x - tx, proj.y - ty);
        if (d < bestDist) {
          bestDist = d;
          best = p;
        }
      }
      return best;
    }

    /* =====================================================================
       パス・スライディング・シュート・テンションのコアロジック
       ===================================================================== */

    _addTension(team, amount) {
      if (this.period === 'pk') return;
      const prev = this.tension[team];
      this.tension[team] = clamp(prev + amount, 0, this.cfg.TENSION.max);
      if (team === 'home' && prev < 100 && this.tension.home >= 100 && !this.tensionNotifiedFull) {
        this.tensionNotifiedFull = true;
        this.sound.sfx('tensionFull');
        this.sound.say('tensionFullHome', { priority: 2 });
        this._spawnComicPop('テンションMAX!!', 0, 2.2, this.ball.group.position.z, 'special');
      }
    }

    _evaluatePassSafety(fromP, toP) {
      const enemies = fromP.team === 'home' ? this.awayPlayers : this.homePlayers;
      let minDist = 12;
      const vx = toP.x - fromP.x;
      const vz = toP.z - fromP.z;
      const lenSq = vx * vx + vz * vz;
      if (lenSq < 0.01) return 0;
      for (const e of enemies) {
        if (e.isGK) continue;
        const t = clamp(((e.x - fromP.x) * vx + (e.z - fromP.z) * vz) / lenSq, 0.08, 0.96);
        const px = fromP.x + vx * t;
        const pz = fromP.z + vz * t;
        const d = dist2D(e.x, e.z, px, pz);
        if (d < minDist) minDist = d;
      }
      return clamp(minDist / 8, 0, 1);
    }

    _executePass(fromP, toP) {
      this._clearMoveTarget();
      const dist = dist2D(fromP.x, fromP.z, toP.x, toP.z);
      const dur = clamp(dist / this.cfg.SPEED.passSpeed, 0.24, 1.35);

      // キックの向き合わせ＆モーション＆気合い表情
      fromP.rotY = Math.atan2(toP.x - fromP.x, toP.z - fromP.z);
      fromP.char.root.rotation.y = fromP.rotY;
      fromP.char.playAction('kick', { loop: false, dur: 0.45 });
      this._setPlayerMood(fromP, 'shoot', 0.65);

      const bs = this.ballState;
      bs.mode = 'pass';
      bs.carrier = null;
      bs.fromPlayer = fromP;
      bs.toPlayer = toP;
      bs.lastTeam = fromP.team;
      bs.startPos.set(fromP.x, this.ball.radius, fromP.z);
      // 少し前方を狙ったリードパス
      const leadZ = toP.team === 'home' ? -1.4 : 1.4;
      bs.endPos.set(
        clamp(toP.x, -this.PITCH.halfW + 1.5, this.PITCH.halfW - 1.5),
        this.ball.radius,
        clamp(toP.z + leadZ, -this.PITCH.halfL + 2, this.PITCH.halfL - 2)
      );
      bs.t = 0;
      bs.dur = dur;
      bs.arcH = clamp(dist * 0.06, 0.2, 1.8);

      this.sound.sfx('pass');
      if (fromP.team === 'home') {
        this.tapPulse.trigger(toP.x, toP.z, '#38bdf8');
        this.sound.say('pass', { priority: 1 });
      }
    }

    /**
     * 地面ダブルタップ（またはフリーキック）で指定地点へ高く弧を描く浮き球ロブパスを出す
     */
    _executeLobPassToPoint(fromP, tx, tz) {
      this._clearMoveTarget();
      const targetX = clamp(tx, -this.PITCH.halfW + 1.8, this.PITCH.halfW - 1.8);
      const targetZ = clamp(tz, -this.PITCH.halfL + 2.5, this.PITCH.halfL - 2.5);
      const dist = Math.max(2.5, dist2D(fromP.x, fromP.z, targetX, targetZ));
      const dur = clamp(0.56 + dist / 15.5, 0.58, 1.85);

      // 落下地点に最も近い味方フィールド選手を受け手として自動的に走らせる
      const mates = (fromP.team === 'home' ? this.homePlayers : this.awayPlayers)
        .filter(p => !p.sentOff && !p.isGK && p !== fromP && p.stunTimer <= 0);
      let receiver = null;
      let bestD = Infinity;
      for (const m of mates) {
        const d = dist2D(m.x, m.z, targetX, targetZ);
        if (d < bestD) {
          bestD = d;
          receiver = m;
        }
      }

      fromP.rotY = Math.atan2(targetX - fromP.x, targetZ - fromP.z);
      fromP.char.root.rotation.y = fromP.rotY;
      fromP.char.playAction('kick', { loop: false, dur: 0.5 });
      this._setPlayerMood(fromP, 'shoot', 0.75);

      const bs = this.ballState;
      bs.mode = 'lobPass';
      bs.carrier = null;
      bs.fromPlayer = fromP;
      bs.toPlayer = receiver;
      bs.lastTeam = fromP.team;
      bs.startPos.set(fromP.x, this.ball.radius, fromP.z);
      bs.endPos.set(targetX, this.ball.radius, targetZ);
      bs.t = 0;
      bs.dur = dur;
      // 敵の頭上を越える大きくきれいな弧（ロブ弾道）
      bs.arcH = clamp(2.8 + dist * 0.16, 3.2, 8.2);

      this.moveMarker.show(targetX, targetZ);
      this.tapPulse.trigger(targetX, targetZ, '#38bdf8');
      this.sound.sfx('lobPass');
      if (fromP.team === 'home') {
        this._spawnComicPop('フワッとパス!!', fromP.x, 1.9, fromP.z, 'steal');
        this.sound.say('lobPass', { priority: 1 });
      }
    }

    /** ファウル地点からフリーキック配置をセットアップ（壁配置＆キッカー構え） */
    _setupFreeKick(kicker) {
      this._clearMoveTarget();
      this.ball.clearSpecialAura();
      this.specialVfx.clear();
      this.catchRing.group.visible = false;

      const team = kicker.team;
      const targetGoalZ = team === 'home' ? -this.PITCH.halfL : this.PITCH.halfL;
      const spotX = clamp(kicker.x, -this.PITCH.halfW + 2.8, this.PITCH.halfW - 2.8);
      const spotZ = clamp(kicker.z, -this.PITCH.halfL + 4.5, this.PITCH.halfL - 4.5);

      // ゴール方向への単位ベクトル
      const gx = 0 - spotX;
      const gz = targetGoalZ - spotZ;
      const gLen = Math.max(0.01, Math.hypot(gx, gz));
      const ux = gx / gLen;
      const uz = gz / gLen;
      // 壁の横並び用垂直ベクトル
      const px = -uz;
      const pz = ux;

      // キッカーをボールの少し後ろに構えさせる
      kicker.stunTimer = 0;
      kicker.slideTimer = 0;
      kicker.x = clamp(spotX - ux * 1.4, -this.PITCH.halfW + 1.5, this.PITCH.halfW - 1.5);
      kicker.z = clamp(spotZ - uz * 1.4, -this.PITCH.halfL + 2.0, this.PITCH.halfL - 2.0);
      kicker.rotY = Math.atan2(ux, uz);
      kicker.char.root.position.set(kicker.x, 0, kicker.z);
      kicker.char.root.rotation.set(0, kicker.rotY, 0);
      kicker.char.playAction('idle', { loop: true });

      // 相手チーム：フリーキックの壁（2〜3人）＋最終守備ライン（最大4人）でサッカーらしいオフサイドラインを形成
      const fwdSign = team === 'home' ? -1 : 1; // 攻撃方向（ホーム:-Z、アウェイ:+Z）
      const distToGoalLine = Math.max(5.0, (targetGoalZ - spotZ) * fwdSign);
      const wallDist = Math.min(9.0, Math.max(5.5, gLen - 3.5));
      const oppAll = (team === 'home' ? this.awayPlayers : this.homePlayers).filter(p => !p.sentOff);
      const opps = oppAll
        .filter(p => !p.isGK)
        .sort((a, b) => dist2D(a.x, a.z, spotX, spotZ) - dist2D(b.x, b.z, spotX, spotZ));

      // 壁のさらに奥に4バック風の最終守備ラインを配置（ゴール前6.5mより手前・ボールから最大18.5m先）
      const defLineFwd = Math.min(18.5, Math.max(wallDist + 2.5, distToGoalLine - 8.0));
      const defLineZ = clamp(spotZ + fwdSign * defLineFwd, -this.PITCH.halfL + 6.5, this.PITCH.halfL - 6.5);
      const defLineXs = [-11.5, -4.0, 4.0, 11.5];

      const wallCount = Math.min(3, opps.length);
      opps.forEach((op, idx) => {
        op.stunTimer = 0;
        op.slideTimer = 0;
        op.chaseCarrier = false;
        if (idx < wallCount) {
          const lateral = (idx - (wallCount - 1) / 2) * 1.55;
          op.x = clamp(spotX + ux * wallDist + px * lateral, -this.PITCH.halfW + 1.8, this.PITCH.halfW - 1.8);
          op.z = clamp(spotZ + uz * wallDist + pz * lateral, -this.PITCH.halfL + 3.0, this.PITCH.halfL - 3.0);
        } else if (idx < wallCount + 4) {
          const dIdx = idx - wallCount;
          op.x = clamp(defLineXs[dIdx] + spotX * 0.18, -this.PITCH.halfW + 2.2, this.PITCH.halfW - 2.2);
          op.z = defLineZ;
          if (dist2D(op.x, op.z, spotX, spotZ) < 9.2) {
            op.z = clamp(spotZ + fwdSign * 9.5, -this.PITCH.halfL + 5.5, this.PITCH.halfL - 5.5);
          }
        } else {
          const d = dist2D(op.x, op.z, spotX, spotZ);
          if (d < 9.5) {
            const ang = d > 0.01 ? Math.atan2(op.x - spotX, op.z - spotZ) : Math.atan2(ux, uz);
            op.x = clamp(spotX + Math.sin(ang) * 9.8, -this.PITCH.halfW + 1.8, this.PITCH.halfW - 1.8);
            op.z = clamp(spotZ + Math.cos(ang) * 9.8, -this.PITCH.halfL + 3.0, this.PITCH.halfL - 3.0);
          }
        }
        op.rotY = Math.atan2(spotX - op.x, spotZ - op.z);
        op.char.root.position.set(op.x, 0, op.z);
        op.char.root.rotation.set(0, op.rotY, 0);
        op.char.playAction('idle', { loop: true });
      });

      // 【厳密なオフサイド防止ライン計算】
      // 相手チーム全員（GK含む未退場）をゴールに近い順に並べ、後ろから2番目の選手（通常は最後方DF）を基準にする
      const oppsByGoalDist = oppAll
        .slice()
        .sort((a, b) => ((targetGoalZ - a.z) * fwdSign) - ((targetGoalZ - b.z) * fwdSign));
      const secondLastOppZ = oppsByGoalDist.length >= 2
        ? oppsByGoalDist[1].z
        : (oppsByGoalDist.length === 1 ? oppsByGoalDist[0].z : spotZ);

      // 自陣側(0)・ボール位置(spotZ)・後ろから2番目の相手選手(secondLastOppZ) のうち最もゴール寄りがオンサイド境界
      const offsideBoundaryZ = team === 'home'
        ? Math.min(0, spotZ, secondLastOppZ)
        : Math.max(0, spotZ, secondLastOppZ);
      // 見た目にも明確にオフサイドでないと分かるよう、境界からさらに1.2m手前を味方の最前線上限にする
      const safeOnsideLimitZ = offsideBoundaryZ - fwdSign * 1.2;
      const maxOnsideFwd = Math.max(0, (safeOnsideLimitZ - spotZ) * fwdSign);
      const maxFwd = Math.min(Math.max(3.5, distToGoalLine - 5.0), maxOnsideFwd);

      // サイドライン際でFKになったときはピッチ中央側へ広げて重なりを防ぐ
      const lateralShift = clamp(-spotX * 0.36, -7.5, 7.5);

      const roleRank = (r) => {
        if (r === 'ST' || r === 'LW' || r === 'RW') return 0;
        if (r === 'CM' || r === 'LCM' || r === 'RCM') return 1;
        return 2;
      };
      const mates = (team === 'home' ? this.homePlayers : this.awayPlayers)
        .filter(p => !p.sentOff && !p.isGK && p !== kicker)
        .sort((a, b) => roleRank(a.role) - roleRank(b.role));

      // 前方6人（すべてオンサイド範囲内に収まるよう maxFwd でスケーリング）＋後方サポート3人
      const slotDefs = [
        { dx: -8.5, fwd: Math.min(10.0, maxFwd * 0.65) },
        { dx:  8.5, fwd: Math.min(10.0, maxFwd * 0.65) },
        { dx: -4.4, fwd: Math.min(16.5, maxFwd * 0.96) },
        { dx:  4.6, fwd: Math.min(16.0, maxFwd * 0.94) },
        { dx: -15.5, fwd: Math.min(7.5, maxFwd * 0.48) },
        { dx:  15.5, fwd: Math.min(7.5, maxFwd * 0.48) },
        { dx: -10.0, fwd: -6.0 },
        { dx:  10.0, fwd: -6.0 },
        { dx:   0.0, fwd: -12.0 }
      ];

      mates.forEach((m, idx) => {
        m.stunTimer = 0;
        m.slideTimer = 0;
        m.chaseCarrier = false;
        const slot = slotDefs[idx % slotDefs.length];
        let mx = clamp(spotX + lateralShift + slot.dx, -this.PITCH.halfW + 2.4, this.PITCH.halfW - 2.4);
        let mz = clamp(spotZ + fwdSign * slot.fwd, -this.PITCH.halfL + 4.5, this.PITCH.halfL - 4.5);

        // オフサイド絶対防止クランプ（必ず後ろから2番目の相手選手＆安全マージンより手前に配置）
        if (team === 'home') {
          mz = Math.max(mz, safeOnsideLimitZ);
        } else {
          mz = Math.min(mz, safeOnsideLimitZ);
        }

        // 相手の壁や守備選手と重なりすぎないよう横へ少しずらしてパスコースを確保
        for (const op of opps) {
          if (dist2D(mx, mz, op.x, op.z) < 3.2) {
            const pushX = mx >= op.x ? 3.4 : -3.4;
            mx = clamp(mx + pushX, -this.PITCH.halfW + 2.4, this.PITCH.halfW - 2.4);
          }
        }
        // キッカーやボールに近すぎないことを保証
        if (dist2D(mx, mz, spotX, spotZ) < 5.2) {
          mx = clamp(spotX + (slot.dx >= 0 ? 6.5 : -6.5), -this.PITCH.halfW + 2.4, this.PITCH.halfW - 2.4);
        }

        m.x = mx;
        m.z = mz;
        m.rotY = Math.atan2(spotX - m.x, spotZ - m.z);
        m.char.root.position.set(m.x, 0, m.z);
        m.char.root.rotation.set(0, m.rotY, 0);
        m.char.playAction('idle', { loop: true });
      });

      this._setPlayerMood(kicker, 'shoot', 1.8);

      this.ball.setPosition(spotX, this.ball.radius, spotZ);
      this.ballState.mode = 'carried';
      this.ballState.carrier = kicker;
      this.ballState.lastTeam = team;

      this.freeKick = {
        team,
        kicker,
        spotX,
        spotZ,
        aiTimer: team === 'away' ? 1.35 : 0
      };

      this.phase = 'freeKick';
      this.moveMarker.show(spotX, spotZ);
      this.tapPulse.trigger(spotX, spotZ, team === 'home' ? '#fde047' : '#ef4444');
      this.goalTapGuide.group.visible = (team === 'home');

      this._spawnComicPop('フリーキック!!', spotX, 2.2, spotZ, team === 'home' ? 'special' : 'danger');
      if (team === 'home') {
        this.sound.say('freeKick', { priority: 2 });
      }
      this._emitHUD(true);
    }

    /** 味方（または敵）にボール保持者への突進＆スライディングを指示 */
    _commandDefenderSlide(defender) {
      // 既に他の味方が追っていたら切り替え
      if (defender.team === 'home') {
        this.homePlayers.forEach(p => { p.chaseCarrier = false; });
        this.tapPulse.trigger(defender.x, defender.z, '#22d3ee');
      }
      defender.chaseCarrier = true;
      defender.chaseTimer = 5.6;

      // すでにスライディング射程内なら即発動！
      const carrier = this.ballState.carrier;
      if (carrier && dist2D(defender.x, defender.z, carrier.x, carrier.z) <= this.cfg.DEFENSE.slideTriggerDist) {
        this._startSlidingTackle(defender, carrier);
      }
    }

    _startSlidingTackle(defender, carrier) {
      const dx = carrier.x - defender.x;
      const dz = carrier.z - defender.z;
      const len = Math.max(0.01, Math.hypot(dx, dz));
      defender.slideDirX = dx / len;
      defender.slideDirZ = dz / len;
      defender.rotY = Math.atan2(defender.slideDirX, defender.slideDirZ);
      defender.char.root.rotation.y = defender.rotY;
      defender.slideTimer = this.cfg.SPEED.slideDuration;
      defender.slideChecked = false;
      defender.chaseCarrier = false;
      defender.char.playAction('slide', { loop: false, dur: this.cfg.SPEED.slideDuration + 0.08 });
      this._setPlayerMood(defender, 'shoot', 1.0);

      this.sound.sfx('slide');
      this.dustPool.spawn(defender.x, 0, defender.z, 6);
      this._spawnComicPop('ズサァーッ!', defender.x, 1.4, defender.z, 'steal');
    }

    /** シュート開始（テンション満タンならひっさつシュート！） */
    _initiateShot(shooter) {
      this._clearMoveTarget();
      const team = shooter.team;
      const targetGoalZ = team === 'home' ? -this.PITCH.halfL : this.PITCH.halfL;
      const isSpecial = this.tension[team] >= this.cfg.TENSION.max;

      shooter.rotY = Math.atan2(0 - shooter.x, targetGoalZ - shooter.z);
      shooter.char.root.rotation.y = shooter.rotY;
      this.stats.shots[team]++;

      if (isSpecial) {
        // ひっさつシュート発動！技ごとの専用カットイン＆ヘッドオーラ展開！
        this.tension[team] = 0;
        if (team === 'home') this.tensionNotifiedFull = false;
        this.stats.specials[team]++;

        const shotPool = this.cfg.SPECIAL_SHOTS[team];
        const forcedDef = this.forceSpecialShotId && this.cfg.SPECIAL_SHOT_BY_ID[this.forceSpecialShotId];
        const shotDef = forcedDef || shotPool[Math.floor(Math.random() * shotPool.length)];
        const moveName = shotDef.name;

        this.pendingSpecialShot = { shooter, team, targetGoalZ, shotDef, moveName };
        this.phase = 'cutin';
        this.phaseTimer = 0.95;
        this.phaseMaxWait = 9.5; // ひっさつシュート発動音声（敵4.4秒・味方3.1秒＋読込余裕）を確実に鳴らし切る上限
        this.voiceDoneDelay = 0.16;
        shooter.char.playAction('kick', { loop: false, dur: 1.2 });
        this._setPlayerMood(shooter, 'shoot', 6.4);

        // ボールをキッカー足元へ整え、技専用のヘッドエフェクトをカットイン中から出現させる！
        this.ball.clearSpecialAura();
        const outSignCutin = targetGoalZ < 0 ? -1 : 1;
        this._tmpVec.set(0 - shooter.x, 0.25, targetGoalZ - shooter.z);
        if (this._tmpVec.lengthSq() < 0.001) this._tmpVec.set(0, 0, outSignCutin);
        this.specialVfx.start(shotDef.id, this._tmpVec, true);
        this.particles.spawnBurst(shooter.x, 1.4, shooter.z, 30);

        this.sound.sfx('special');
        this.sound.say(team === 'home' ? 'specialHome' : 'specialAway', { priority: 3 });
        if (this.cb.onCutin) {
          this.cb.onCutin(team, moveName, `#${shooter.num} ${shooter.name}`, shotDef.cutinTheme);
        }
        return;
      }

      // 通常シュート：打ったチームのテンションを大きく上昇＆キッカーと相手GKが気合い顔に！
      this._setPlayerMood(shooter, 'shoot', 1.4);
      const enemyGK = team === 'home' ? this.awayPlayers[0] : this.homePlayers[0];
      this._setPlayerMood(enemyGK, 'shoot', 1.3);
      this._addTension(team, this.cfg.TENSION.onNormalShot);
      this._launchShotBall(shooter, team, targetGoalZ, false, null);
    }

    _launchShotBall(shooter, team, targetGoalZ, isSpecial, shotDef = null) {
      const bs = this.ballState;
      const goalInfo = this.cfg.computeNormalShotGoalChance(shooter.x, shooter.z, targetGoalZ);
      const outSign = targetGoalZ < 0 ? -1 : 1; // 北ゴール:-1, 南ゴール:+1
      const halfGW = this.PITCH.goalWidth / 2;
      const goalH = this.PITCH.goalHeight;
      const goalD = this.PITCH.goalDepth;

      shooter.char.playAction('kick', { loop: false, dur: 0.55 });
      if (!isSpecial) this.sound.sfx('kick');

      // ゴールライン手前からの距離（ピッチ内側なら正）
      const forwardDist = (targetGoalZ - shooter.z) * outSign;
      const side = Math.random() < 0.5 ? -1 : 1;

      let outcome = 'goal'; // 'goal' | 'save' | 'post' | 'sideNet'
      let willScore = true;
      let crossX = side * (1.2 + Math.random() * (halfGW - 2.1));
      let crossY = 0.85 + Math.random() * (goalH - 1.65);

      if (isSpecial) {
        // ひっさつシュートは敵味方とも20%でGKが受け止めるブルブル対決へ突入！（シミュレーターの 'none' 時は無効）
        const clashTriggered = (this.forceSpecialClashMode === 'none')
          ? false
          : ((this.forceSpecialClashMode !== null)
            ? true
            : (Math.random() < this.cfg.DEFENSE.specialCatchClashChance));
        outcome = 'goal';
        willScore = true;
        if (clashTriggered) {
          // 対決時はGKが正面でガシッと受け止めやすい中央〜やや横・胸の高さへ飛ばす
          crossX = side * (0.4 + Math.random() * 1.6);
          crossY = 1.38 + Math.random() * 0.42;
        } else {
          crossX = side * (0.6 + Math.random() * (halfGW - 1.7));
          crossY = 1.25 + Math.random() * (goalH - 2.1);
        }
        bs.specialClashPending = clashTriggered;
      } else {
        bs.specialClashPending = false;
        // ゴール横の極端に浅い角度（ゴールライン直近のサイド）から打った場合は枠内を通せずポスト／外ネットへ
        const impossibleAngle = forwardDist < 1.8 && Math.abs(shooter.x) > halfGW + 1.0;
        if (impossibleAngle) {
          willScore = false;
          const nearSide = shooter.x >= 0 ? 1 : -1;
          if (Math.random() < 0.5) {
            outcome = 'post';
            crossX = nearSide * halfGW;
            crossY = 1.1 + Math.random() * 1.6;
          } else {
            outcome = 'sideNet';
            crossX = nearSide * (halfGW + 0.6);
            crossY = 0.9 + Math.random() * 1.5;
          }
        } else {
          // 距離別得点率で判定
          willScore = Math.random() < goalInfo.prob;
          if (willScore) {
            outcome = 'goal';
            crossX = clamp(side * (1.4 + Math.random() * (halfGW - 2.2)), -(halfGW - 0.85), halfGW - 0.85);
            crossY = 0.78 + Math.random() * (goalH - 1.55);
          } else if (team === 'away') {
            // 敵通常シュートは枠内へ飛び、プレイヤーのタップキャッチまたはGK自動セーブへ
            outcome = 'save';
            crossX = clamp(side * (1.1 + Math.random() * 2.1), -(halfGW - 0.9), halfGW - 0.9);
            crossY = 0.85 + Math.random() * 1.6;
          } else {
            // 自チーム通常シュート失敗時：62%でGKセーブ、23%でポスト/クロスバー跳ね返り、15%で外側ネット
            const rMiss = Math.random();
            if (rMiss < 0.23) {
              outcome = 'post';
              if (Math.random() < 0.72) {
                // 左右ゴールポスト直撃
                crossX = side * halfGW;
                crossY = 1.0 + Math.random() * (goalH - 1.3);
              } else {
                // クロスバー直撃
                crossX = (Math.random() - 0.5) * (this.PITCH.goalWidth - 1.2);
                crossY = goalH;
              }
            } else if (rMiss < 0.38) {
              outcome = 'sideNet';
              crossX = side * (halfGW + 0.62);
              crossY = 0.85 + Math.random() * 1.8;
            } else {
              outcome = 'save';
              crossX = clamp(side * (1.0 + Math.random() * 2.2), -(halfGW - 0.9), halfGW - 0.9);
              crossY = 0.85 + Math.random() * 1.5;
            }
          }
        }
      }

      const dist = dist2D(shooter.x, shooter.z, crossX, targetGoalZ);
      const activeDef = isSpecial
        ? (shotDef || this.cfg.SPECIAL_SHOTS[team][0])
        : null;
      let dur;
      if (isSpecial) {
        dur = (activeDef.dur || this.cfg.SPEED.specialShotDur) + 0.34; // ネット突き破り後の飛翔時間込み
      } else if (team === 'away') {
        dur = clamp(0.92 + dist * 0.012, 1.0, 1.48);
      } else {
        dur = clamp(0.68 + dist * 0.013, this.cfg.SPEED.normalShotMinDur, this.cfg.SPEED.normalShotMaxDur);
      }

      bs.mode = 'shot';
      bs.carrier = null;
      bs.fromPlayer = shooter;
      bs.shotTeam = team;
      bs.lastTeam = team;
      bs.shotOutcome = outcome;
      bs.goalZ = targetGoalZ;
      bs.outSign = outSign;
      bs.isSpecial = isSpecial;
      bs.specialId = activeDef ? activeDef.id : null;
      bs.specialShotDef = activeDef;
      bs.willScore = willScore;
      bs.isPostMiss = (outcome === 'post');
      bs.enteredGoalFrame = false;
      bs.goalLineChecked = false;
      bs.netRipped = false;
      bs.caughtByTap = false;
      bs.gkDove = false;
      bs.shockTimer = 0;
      bs.t = 0;
      bs.dur = dur;
      bs.pGoalLine = isSpecial ? (activeDef.pGoalLine || 0.68) : 0.84;
      bs.zigzagPts = [];
      bs.zigzagCornerPassed = 0;
      bs.meteorApexTriggered = false;
      bs.clawTriggered = false;

      // 始点（ピッチ内側を保証）
      const startZ = targetGoalZ < 0
        ? Math.max(shooter.z, targetGoalZ + 1.2)
        : Math.min(shooter.z, targetGoalZ - 1.2);
      bs.startPos.set(shooter.x, this.ball.radius + 0.1, startZ);
      bs.prevPos.copy(bs.startPos);

      // ゴールライン通過点（ここを必ず正面通過するように弾道設計！）
      bs.goalCrossPos.set(crossX, crossY, targetGoalZ);

      // ゴール奥・突き抜け終点
      if (isSpecial) {
        const endY = activeDef.id === 'galaxy_meteor'
          ? clamp(crossY - 0.55, 0.72, goalH - 0.7)
          : (activeDef.id === 'miracle_rainbow'
            ? clamp(crossY - 0.30, 0.82, goalH - 0.6)
            : Math.max(1.0, crossY));
        // 奥ネット（goalD）をブチ破ってさらに11.5m後ろへ吹っ飛ぶ！
        bs.endPos.set(
          clamp(crossX * 0.92, -(halfGW - 0.7), halfGW - 0.7),
          endY,
          targetGoalZ + outSign * (goalD + 11.5)
        );
      } else if (outcome === 'sideNet') {
        // ゴールの外側（サイドネットの外）へ抜ける終点
        bs.endPos.set(
          crossX + (crossX >= 0 ? 0.35 : -0.35),
          Math.max(0.5, crossY * 0.9),
          targetGoalZ + outSign * 1.4
        );
      } else {
        // 通常ゴール／セーブ：枠内奥ネット手前（絶対に左右サイドネットを突き抜けないX範囲）
        bs.endPos.set(
          clamp(crossX * 0.92, -(halfGW - 0.65), halfGW - 0.65),
          Math.max(0.5, crossY * 0.88),
          targetGoalZ + outSign * (goalD - 0.45)
        );
      }

      // 技別の軌道パラメータを事前構築
      if (isSpecial) {
        const sid = activeDef.id;
        if (sid === 'thunder_bolt') {
          // 稲妻ジグザグの5区間折れ線頂点を生成（最後は必ずゴール正面へ吸い込まれる！）
          const dxLine = crossX - bs.startPos.x;
          const dzLine = targetGoalZ - startZ;
          const lenXZ = Math.max(1, Math.hypot(dxLine, dzLine));
          const rx = -dzLine / lenXZ;
          const rz = dxLine / lenXZ;
          const amp = clamp(dist * 0.16, 2.4, 4.8);
          const zig = Math.random() < 0.5 ? 1 : -1;
          const specs = [
            { f: 0.00, o:  0.00, dy: 0.00 },
            { f: 0.20, o:  1.00, dy: 0.95 },
            { f: 0.42, o: -1.00, dy: 1.65 },
            { f: 0.64, o:  0.85, dy: 1.15 },
            { f: 0.83, o: -0.45, dy: 0.45 },
            { f: 1.00, o:  0.00, dy: 0.00 }
          ];
          bs.zigzagPts = specs.map((sp, idx) => {
            if (idx === 0) return bs.startPos.clone();
            if (idx === specs.length - 1) return bs.goalCrossPos.clone();
            const bx0 = bs.startPos.x + dxLine * sp.f + rx * (amp * sp.o * zig);
            const bz0 = startZ + dzLine * sp.f + rz * (amp * 0.22 * sp.o * zig);
            const by0 = bs.startPos.y + (crossY - bs.startPos.y) * sp.f + sp.dy;
            // ゴールラインを手前で超えないよう安全にピッチ内側へクランプ
            const safeZ = outSign < 0
              ? Math.max(targetGoalZ + 1.2, bz0)
              : Math.min(targetGoalZ - 1.2, bz0);
            return new THREE.Vector3(
              clamp(bx0, -this.PITCH.halfW + 2.4, this.PITCH.halfW - 2.4),
              Math.max(this.ball.radius + 0.25, by0),
              safeZ
            );
          });
        } else if (sid === 'miracle_rainbow') {
          // 大きな美しい虹のアーチ高度
          bs.arcH = clamp(dist * 0.25, 6.2, 9.6);
        } else if (sid === 'galaxy_meteor') {
          // 上空へ一気に打ち上げてからゴールへ向かって斜め降下する頂点座標
          const shiftX = (shooter.x >= 0 ? -1 : 1) * clamp(dist * 0.11, 1.8, 4.2);
          const apexX = clamp(bs.startPos.x * 0.72 + crossX * 0.28 + shiftX, -this.PITCH.halfW + 3.2, this.PITCH.halfW - 3.2);
          const apexY = clamp(12.8 + dist * 0.08, 12.8, 16.4);
          const apexZ = startZ + (targetGoalZ - startZ) * 0.25;
          bs.meteorApex.set(apexX, apexY, apexZ);
        } else if (sid === 'dark_hurricane') {
          // 3D螺旋コークスクリュー半径＆回転向き
          bs.helixRadius = clamp(dist * 0.095, 1.85, 2.95);
          bs.helixDir = Math.random() < 0.5 ? 1 : -1;
        } else if (sid === 'crimson_fang') {
          // ゴール手前で巨大な赤い爪ひっかきエフェクトを発動するZライン
          const clawDist = clamp(forwardDist * 0.28, 4.0, 7.2);
          bs.clawTriggerZ = targetGoalZ - outSign * clawDist;
        }

        // 技専用3Dエフェクトのフル軌跡モードを開始！（汎用オレンジ球はオフにして各技の色をくっきり見せる）
        this.ball.clearSpecialAura();
        this._tmpVec.subVectors(bs.goalCrossPos, bs.startPos);
        this.specialVfx.start(activeDef.id, this._tmpVec, false);
        this.specialVfx.enableTrail(bs.startPos, this._tmpVec);

        // 技別の発射効果音＆擬音ポップ
        if (activeDef.id === 'thunder_bolt') this.sound.sfx('thunder');
        else if (activeDef.id === 'miracle_rainbow') this.sound.sfx('rainbow');
        else if (activeDef.id === 'galaxy_meteor') this.sound.sfx('meteor');
        else if (activeDef.id === 'dark_hurricane') this.sound.sfx('hurricane');

        const popMap = {
          dragon_fire: '炎龍咆哮!!',
          thunder_bolt: 'バリバリッ!!',
          miracle_rainbow: 'キラッキラ!!',
          galaxy_meteor: 'メテオ発射!!',
          blaze_tiger: 'ガオーッ!!',
          dark_hurricane: '黒風旋回!!',
          crimson_fang: '紅蓮一閃!!'
        };
        this._spawnComicPop(popMap[activeDef.id] || 'ドカーーン!!', shooter.x, 2.0, shooter.z, 'special');
      } else {
        bs.arcH = clamp(dist * 0.08, 0.5, 4.2);
        if (team === 'home') {
          this._spawnComicPop('シュート!!', shooter.x, 1.8, shooter.z, 'normal');
          this.sound.say(goalInfo.zone === 'longRange' ? 'shootLong' : 'shootNormal', { priority: 2 });
        } else {
          this._spawnComicPop('キャッチだ!!', shooter.x, 1.9, shooter.z, 'danger');
          this.sound.say('shootEnemy', { priority: 2 });
        }
      }
    }

    /** 7種のひっさつシュートそれぞれの専用軌道座標を算出（q: 0=発射 -> 1=ゴールライン通過点） */
    _evalSpecialShotPos(bs, q) {
      const sid = bs.specialId;
      const sx = bs.startPos.x, sy = bs.startPos.y, sz = bs.startPos.z;
      const gx = bs.goalCrossPos.x, gy = bs.goalCrossPos.y, gz = bs.goalCrossPos.z;

      // 1. 稲妻ジグザグ軌道（サンダーボルト）
      if (sid === 'thunder_bolt' && bs.zigzagPts.length >= 2) {
        const segCount = bs.zigzagPts.length - 1;
        const scaled = clamp(q, 0, 1) * segCount;
        const idx = Math.min(segCount - 1, Math.floor(scaled));
        const localT = scaled - idx;
        const pA = bs.zigzagPts[idx];
        const pB = bs.zigzagPts[idx + 1];
        // 角を曲がるたびにビリビリ放電スパーク＆衝撃波を発生！
        if (idx > bs.zigzagCornerPassed && idx < segCount) {
          bs.zigzagCornerPassed = idx;
          this.particles.spawnBurst(pA.x, pA.y, pA.z, 14);
          this._tmpVec.subVectors(pB, pA).normalize();
          this.shockwaves.spawn(pA, this._tmpVec, '#fde047');
        }
        return {
          x: pA.x + (pB.x - pA.x) * localT,
          y: pA.y + (pB.y - pA.y) * localT,
          z: pA.z + (pB.z - pA.z) * localT
        };
      }

      // 2. 虹アーチ軌道（ミラクルレインボー砲）
      if (sid === 'miracle_rainbow') {
        return {
          x: sx + (gx - sx) * q,
          y: sy + (gy - sy) * q + Math.sin(q * Math.PI) * bs.arcH,
          z: sz + (gz - sz) * q
        };
      }

      // 3. 上空へ上昇→頂点からゴールへななめ急降下（ギャラクシーメテオ）
      if (sid === 'galaxy_meteor') {
        const qSplit = 0.40;
        const ax = bs.meteorApex.x, ay = bs.meteorApex.y, az = bs.meteorApex.z;
        if (q <= qSplit) {
          const u = q / qSplit;
          const e = 1 - (1 - u) * (1 - u);
          return {
            x: sx + (ax - sx) * e,
            y: sy + (ay - sy) * e,
            z: sz + (az - sz) * e
          };
        }
        if (!bs.meteorApexTriggered) {
          bs.meteorApexTriggered = true;
          this.specialVfx.triggerMeteorApex(ax, ay, az, this.camera);
          this.particles.spawnBurst(ax, ay, az, 26);
          this.sound.sfx('meteor');
          this._spawnComicPop('急降下!!', ax, ay, az, 'special');
        }
        const u = (q - qSplit) / (1 - qSplit);
        const e = u * u * 0.55 + u * 0.45;
        return {
          x: ax + (gx - ax) * e,
          y: ay + (gy - ay) * e,
          z: az + (gz - az) * e
        };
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
        return {
          x: baseX + rx * ox,
          y: Math.max(this.ball.radius + 0.15, baseY + oy),
          z: nz
        };
      }

      // 5. まっすぐ剛速球軌道（ドラゴンファイヤー／ブレイズタイガー／クリムゾンファング）
      return {
        x: sx + (gx - sx) * q,
        y: sy + (gy - sy) * q + Math.sin(q * Math.PI) * 0.18,
        z: sz + (gz - sz) * q
      };
    }

    /** GKキャッチ成功時の処理 → 必ずピッチ内側で両手キャッチし、すぐに味方へ投げてパスを出す */
    _onKeeperCatch(gk) {
      const bs = this.ballState;
      this.stats.saves[gk.team]++;
      this.ball.clearSpecialAura();
      this.specialVfx.clear();
      this.catchRing.group.visible = false;
      this._clearMoveTarget();

      // ダイブ中の横ずれを着地位置へ自然に反映しつつ、ゴールラインより必ず2mピッチ内側へ配置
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
      bs.gkHoldTimer = 0.62; // キャッチ後すぐに投げてパスを出す

      // ボールがゴール内に残らないよう、即座にピッチ内側のGK両手位置へ吸着
      const handX = gk.x + Math.sin(gk.rotY) * 0.62;
      const handZ = gk.z + Math.cos(gk.rotY) * 0.62;
      this.ball.setPosition(handX, 1.3, handZ);

      gk.char.playAction('gkCatch', { loop: false, dur: 0.6 });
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
    }

    /** GKがキャッチしたボールを味方へスロー */
    _executeKeeperThrow(gk) {
      const mates = (gk.team === 'home' ? this.homePlayers : this.awayPlayers)
        .filter(p => !p.sentOff && !p.isGK && p.stunTimer <= 0);
      // 敵が近くに少ない DF / MF を優先選択
      let best = mates[0];
      let bestScore = -Infinity;
      for (const m of mates) {
        const d = dist2D(gk.x, gk.z, m.x, m.z);
        if (d > 38) continue;
        const safety = this._evaluatePassSafety(gk, m) * 20;
        const score = safety - Math.abs(d - 19) * 0.4;
        if (score > bestScore) {
          bestScore = score;
          best = m;
        }
      }
      if (!best) best = mates[0];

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
      bs.startPos.set(gk.x, 1.85, gk.z);
      bs.endPos.set(best.x, this.ball.radius, best.z);
      bs.t = 0;
      bs.dur = clamp(dist / this.cfg.SPEED.gkThrowSpeed, 0.35, 1.35);
      bs.arcH = clamp(dist * 0.14, 1.4, 4.2);

      this.sound.sfx('pass');
      if (gk.team === 'home') {
        this.sound.say('gkThrow', { priority: 1 });
        this._spawnComicPop('スロー!', gk.x, 2.1, gk.z, 'steal');
      }
    }

    /** ゴール決定時の処理（パフォーマンス → 別角度スローリプレイ×2） */
    _onGoalScored(team, scorer, goalX, goalZ, isSpecial = false, opts = {}) {
      // ゴールパフォーマンス切替前の「ネット到達／突き破り瞬間」をリプレイに確実記録
      this.replay.record(0.034, this.players, this.ball, true);
      this._clearMoveTarget();

      this.scores[team]++;
      this.catchRing.group.visible = false;
      this.goalTapGuide.group.visible = false;

      // 失点側のテンションを少し上げる
      const concededTeam = team === 'home' ? 'away' : 'home';
      this._addTension(concededTeam, this.cfg.TENSION.onGoalConceded);

      // ゴールネット揺れ＆花火＆紙吹雪＆爆発パーティクル
      const goalObj = goalZ < 0 ? this.stadium.northGoal : this.stadium.southGoal;
      goalObj.triggerShake(isSpecial ? 1.5 : 1.2);
      this.stadium.triggerGoalCelebration(goalZ);
      this.particles.spawnBurst(goalX, 1.8, goalZ, 42);
      this.confettiPool.burst(scorer ? scorer.x : goalX, 2.5, scorer ? scorer.z : goalZ * 0.7, 65);

      this.stadium.updateScoreboard(this.scores.home, this.scores.away, this._formatClock(), '★ GOAL!! ★');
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
        specialId: isSpecial ? (this.ballState.specialId || this.specialClash.specialId || 'dragon_fire') : null,
        clawTriggerZ: (isSpecial && (this.ballState.specialId === 'crimson_fang' || this.specialClash.specialId === 'crimson_fang'))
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

      // ゴールパフォーマンス開始（最低2.25秒、シュート＋ゴール／吹っ飛ばし実況音声がすべて鳴り終えてからリプレイへ進む！）
      this.phase = 'goalPerf';
      this.phaseTimer = 2.25;
      this.phaseMaxWait = 12.5;
      this.voiceDoneDelay = 0.25;

      // 得点チームは全員キラキラ大喜び表情＆喜びダンス、失点チームはガーン表情！
      const teamList = team === 'home' ? this.homePlayers : this.awayPlayers;
      const loseList = team === 'home' ? this.awayPlayers : this.homePlayers;
      teamList.forEach(p => {
        if (!p.sentOff) {
          this._setPlayerMood(p, 'happy', 6.8);
          if (!p.isGK) p.char.playAction('celebrate', { loop: true });
        }
      });
      loseList.forEach(p => {
        if (!p.sentOff) this._setPlayerMood(p, 'shock', 6.2);
      });

      if (this.cb.onBanner) {
        const mainText = isSpecial ? 'NET BREAK GOAL!!' : (team === 'home' ? 'GOAL!!' : 'GOAL...');
        const subText = isSpecial
          ? `#${scorer ? scorer.num : '10'} ゴールネットを ブチやぶったーっ!!`
          : (team === 'home'
            ? `#${scorer ? scorer.num : '10'} やったー！スーパーゴール！`
            : 'ライバルに決められた！次はとりかえそう！');
        this.cb.onBanner(mainText, subText, team === 'home' ? 'home' : 'away', 2.6);
      }
      if (this.cb.onReplayState) {
        this.cb.onReplayState(true, 0, '🎉 ゴールパフォーマンス！');
      }
      this._emitHUD(true);
    }

    /** ゴールパフォーマンス＆2回リプレイ終了後の再開 */
    _resumeAfterGoal() {
      this.ball.clearSpecialAura();
      this.specialVfx.clear();
      if (this.simMode) {
        this._returnToSimIdle();
        return;
      }
      this._startKickoff(this.kickoffTeam, false);
      this.sound.sfx('whistle');
      this._emitHUD(true);
    }

    /* =====================================================================
       PKロジック（延長戦同点時のPK戦 ＋ 試合中ペナルティエリア内ファウルのPK）
       ===================================================================== */
    _startPKShootout() {
      this.period = 'pk';
      this.pk = {
        isMatchPK: false,
        goalZ: -this.PITCH.halfL,
        turn: 'home',
        round: 0,
        results: { home: [], away: [] },
        kicker: this.homePlayers.find(p => p.role === 'ST' && !p.sentOff) || this.homePlayers.find(p => !p.isGK && !p.sentOff),
        keeper: this.awayPlayers.find(p => p.isGK),
        aimX: 0,
        aimY: 1.5,
        tapSaved: false
      };
      this.phase = 'pkIntro';
      this.phaseTimer = 2.2;
      this.sound.setBgm('pk');
      this.sound.sfx('whistle');
      this.sound.say('pkStart', { priority: 3 });
      // 前のイベントバナーが残っていれば消し、PKパネル自体だけで視界をクリアに保つ
      if (this.cb.onBannerHide) this.cb.onBannerHide();
      if (this.cb.onPKUpdate) this.cb.onPKUpdate(true, this.pk, 'まもなく PKせん スタート！');
      this._setupPKPositions('home');
    }

    /** 試合中のペナルティエリア内ファウルからPK（1本勝負）をセットアップ */
    _setupMatchPK(kicker) {
      this._clearMoveTarget();
      this.ball.clearSpecialAura();
      this.specialVfx.clear();
      this.catchRing.group.visible = false;
      this.replay.clear();

      const turn = kicker.team; // 'home'（北ゴールへ蹴る）または 'away'（南ゴールへ蹴る）
      const goalZ = turn === 'home' ? -this.PITCH.halfL : this.PITCH.halfL;
      const outSign = goalZ < 0 ? -1 : 1;
      const inSign = -outSign;
      const spotZ = goalZ + inSign * this.PITCH.penaltySpotD;
      const keepTeam = turn === 'home' ? this.awayPlayers : this.homePlayers;
      const keeper = keepTeam[0];

      this.pk = {
        isMatchPK: true,
        goalZ,
        turn,
        round: 0,
        results: { home: [], away: [] },
        kicker,
        keeper,
        aimX: 0,
        aimY: 1.5,
        tapSaved: false
      };

      // キッカーとGKをペナルティエリアへ、他の全選手はペナルティエリア外の両脇（カメラ視界を遮らない位置）へ配置
      const lineZ = goalZ + inSign * (this.PITCH.penaltyD + 2.8);
      let sideIdx = 0;
      this.players.forEach(p => {
        p.stunTimer = 0;
        p.slideTimer = 0;
        p.chaseCarrier = false;
        p.isDashing = false;
        p.ring.visible = false;
        p.marker.visible = false;
        p.dashGauge.group.visible = false;
        if (p.sentOff) {
          p.char.root.visible = false;
          p.yellowBadge.group.visible = false;
          return;
        }
        p.char.root.visible = true;
        p.yellowBadge.group.visible = (p.yellowCards === 1);
        if (p === kicker) {
          p.x = 0;
          p.z = spotZ + inSign * 2.4;
          p.rotY = outSign < 0 ? Math.PI : 0;
          p.char.playAction('idle', { loop: true });
        } else if (p === keeper) {
          p.x = 0;
          p.z = goalZ + inSign * 0.95; // ゴールラインから0.95mピッチ内側
          p.rotY = outSign < 0 ? 0 : Math.PI;
          p.char.bodyRoot.position.set(0, 0, 0);
          p.char.playAction('keeperIdle', { loop: true });
        } else if (p.isGK) {
          // 攻撃側GKは自陣ゴール前に待機
          p.x = 0;
          p.z = p.team === 'home' ? (this.PITCH.halfL - 2.0) : (-this.PITCH.halfL + 2.0);
          p.rotY = p.team === 'home' ? Math.PI : 0;
          p.char.playAction('keeperIdle', { loop: true });
        } else {
          // カメラ中央視界（|x| < 6.2）を空けて左右に整列待機
          const lr = (sideIdx % 2 === 0) ? -1 : 1;
          const row = Math.floor(sideIdx / 2);
          p.x = clamp(lr * (6.8 + (row % 5) * 2.2), -this.PITCH.halfW + 2.2, this.PITCH.halfW - 2.2);
          p.z = lineZ + inSign * (Math.floor(row / 5) * 2.8);
          p.rotY = Math.atan2(0 - p.x, spotZ - p.z);
          p.char.playAction('idle', { loop: true });
          sideIdx++;
        }
        p.char.root.position.set(p.x, 0, p.z);
        p.char.root.rotation.set(0, p.rotY, 0);
      });

      this.ball.setPosition(0, this.ball.radius, spotZ);
      this.ballState.mode = 'carried';
      this.ballState.carrier = kicker;
      this.ballState.lastTeam = turn;

      // PK戦専用スコアパネルは非表示のまま維持
      if (this.cb.onPKUpdate) this.cb.onPKUpdate(false, this.pk, '');
      this.goalTapGuide.group.position.set(0, 0, -this.PITCH.halfL);
      this.goalTapGuide.group.visible = (turn === 'home');

      this.phase = 'pkAim';
      this.phaseTimer = turn === 'home' ? 0 : 1.25;
      this._spawnComicPop('PK!!', 0, 2.3, spotZ, turn === 'home' ? 'special' : 'danger');
      this._emitHUD(true);
    }

    _setupPKPositions(turn) {
      this.pk.isMatchPK = false;
      this.pk.goalZ = -this.PITCH.halfL;
      this.pk.turn = turn;
      this.pk.tapSaved = false;
      this.ball.clearSpecialAura();
      this.specialVfx.clear();
      this.catchRing.group.visible = false;

      // 全選手をハーフウェイライン付近に待機させ、キッカーとGKだけペナルティエリアへ
      const goalZ = this.pk.goalZ;
      const spotZ = goalZ + this.PITCH.penaltySpotD;

      const kickTeam = (turn === 'home' ? this.homePlayers : this.awayPlayers).filter(p => !p.sentOff);
      const keepTeam = turn === 'home' ? this.awayPlayers : this.homePlayers;
      const fieldKickers = kickTeam.filter(p => !p.isGK);
      const kickerList = fieldKickers.length ? fieldKickers : kickTeam;
      const kicker = kickerList[kickerList.length - 1 - (this.pk.round % kickerList.length)];
      const keeper = keepTeam[0];

      this.pk.kicker = kicker;
      this.pk.keeper = keeper;

      this.players.forEach(p => {
        p.stunTimer = 0;
        p.slideTimer = 0;
        p.chaseCarrier = false;
        p.isDashing = false;
        p.ring.visible = false;
        p.marker.visible = false;
        p.dashGauge.group.visible = false;
        if (p.sentOff) {
          p.char.root.visible = false;
          p.yellowBadge.group.visible = false;
          return;
        }
        p.char.root.visible = true;
        if (p === kicker) {
          p.x = 0;
          p.z = spotZ + 2.4;
          p.rotY = Math.PI;
          p.char.playAction('idle', { loop: true });
        } else if (p === keeper) {
          p.x = 0;
          p.z = goalZ + 0.95; // GKはゴールラインより0.95mピッチ内側で構える
          p.rotY = 0;
          p.char.bodyRoot.position.set(0, 0, 0);
          p.char.playAction('keeperIdle', { loop: true });
        } else {
          // センターラインに横並び観戦
          const side = p.team === 'home' ? -1 : 1;
          const slot = (p.index % 11) - 5;
          p.x = slot * 2.2;
          p.z = side * 4.5;
          p.rotY = Math.PI;
          p.char.playAction('wave', { loop: true });
        }
        p.char.root.position.set(p.x, 0, p.z);
        p.char.root.rotation.set(0, p.rotY, 0);
      });

      this.ball.setPosition(0, this.ball.radius, spotZ);
      this.goalTapGuide.group.position.set(0, 0, goalZ);
      this.goalTapGuide.group.visible = (turn === 'home');

      if (turn === 'home') {
        this.phase = 'pkAim';
        this.phaseTimer = 0;
        if (this.cb.onPKUpdate) this.cb.onPKUpdate(true, this.pk, 'キミのキック！ ゴールの ねらうばしょを タップ！');
      } else {
        this.phase = 'pkAim';
        this.phaseTimer = 1.1; // 敵は1.1秒後に蹴ってくる
        if (this.cb.onPKUpdate) this.cb.onPKUpdate(true, this.pk, 'ライバルのキック！ とんでくるボールを タップでキャッチ！');
      }
    }

    _handlePKAimTap(clientX, clientY) {
      if (this.pk.turn !== 'home') return;
      // 画面タップから北ゴール面 z = -halfL 上の狙い座標を逆算
      const rect = this.canvas.getBoundingClientRect();
      const ndcX = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      const ndcY = -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
      const ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);

      const goalPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), this.PITCH.halfL);
      const hit = new THREE.Vector3();
      let aimX = (Math.random() < 0.5 ? -1 : 1) * 2.8;
      let aimY = 1.6;
      if (ray.ray.intersectPlane(goalPlane, hit)) {
        aimX = clamp(hit.x, -this.PITCH.goalWidth * 0.43, this.PITCH.goalWidth * 0.43);
        aimY = clamp(hit.y, 0.55, this.PITCH.goalHeight - 0.5);
      }
      this._launchPKShot(aimX, aimY);
    }

    _launchPKShot(aimX, aimY) {
      const goalZ = this.pk.goalZ;
      const outSign = goalZ < 0 ? -1 : 1; // 北ゴール:-1, 南ゴール:+1
      const inSign = -outSign;
      const spotZ = goalZ + inSign * this.PITCH.penaltySpotD;
      const halfGW = this.PITCH.goalWidth / 2;
      const kicker = this.pk.kicker;
      kicker.char.playAction('kick', { loop: false, dur: 0.55 });
      this._setPlayerMood(kicker, 'shoot', 1.5);
      this._setPlayerMood(this.pk.keeper, 'shoot', 1.5);
      this.sound.sfx('kick');
      this.goalTapGuide.group.visible = false;

      // GKが両手ダイブで確実にボールへ触れる枠内コースへ収める
      const safeX = clamp(aimX, -(halfGW - 0.85), halfGW - 0.85);
      const safeY = clamp(aimY, 0.72, this.PITCH.goalHeight - 0.75);
      const saveZ = goalZ + inSign * 0.95; // GKの立ち位置と完全一致（ピッチ内側）

      const bs = this.ballState;
      bs.mode = 'shot';
      bs.shotTeam = this.pk.turn;
      bs.isSpecial = false;
      bs.caughtByTap = false;
      bs.gkDove = false;
      bs.t = 0;
      bs.dur = this.pk.turn === 'away' ? 1.12 : 0.78;
      bs.pGkPlane = 0.82; // p=0.82 でちょうどGKの手元Z面（saveZ）を通過
      bs.pkAimX = safeX;
      bs.pkAimY = safeY;
      bs.pkSaveZ = saveZ;
      bs.pkGoalZ = goalZ;
      bs.pkOutSign = outSign;
      bs.startPos.set(0, this.ball.radius, spotZ);
      bs.goalCrossPos.set(safeX, safeY, saveZ);
      bs.endPos.set(safeX, safeY * 0.92, goalZ + outSign * 1.55); // ゴール時の奥ネット着弾位置
      bs.arcH = 0.55;

      if (this.pk.turn === 'home') {
        // 敵GKの読み：30%でコースを読んでセーブ、70%でゴール！
        bs.willScore = Math.random() < 0.70;
      } else {
        // 敵PK：タップできなければ75%で決められる（タップできれば確実にGKがボールへ飛びついてセーブ！）
        bs.willScore = Math.random() < 0.75;
        this.catchRing.group.visible = true;
      }
      this.phase = 'pkShot';
    }

    _tryPKCatchTap(clientX, clientY, fromButton) {
      if (this.pk.tapSaved) return;
      if (!fromButton) {
        const hitBall = this._isTapNearWorld(clientX, clientY, this.ball.group.position.x, this.ball.group.position.y, this.ball.group.position.z, 105);
        if (!hitBall) return;
      }
      this.pk.tapSaved = true;
      const bs = this.ballState;
      bs.caughtByTap = true;
      bs.willScore = false; // タイミングよくキャッチタップできたのでセーブ成功！

      // GKがすでに別方向へ飛び始めていても、即座にボールの正確な座標 (pkAimX, pkAimY) へ両手を伸ばしてダイブし直す！
      const keeper = this.pk.keeper;
      const timeToSave = Math.max(0.14, bs.dur * bs.pGkPlane - bs.t);
      const keeperFaceSign = (bs.pkOutSign < 0) ? 1 : -1;
      bs.gkDove = true;
      keeper.rotY = bs.pkOutSign < 0 ? 0 : Math.PI;
      keeper.char.root.rotation.y = keeper.rotY;
      keeper.char.playAction('keeperDive', {
        startX: keeper.char.bodyRoot.position.x,
        hitX: bs.pkAimX * keeperFaceSign,
        hitY: bs.pkAimY,
        dur: timeToSave,
        loop: false
      });

      this.sound.sfx('catch');
      this._spawnComicPop('ナイスセーブ!!', this.ball.group.position.x, this.ball.group.position.y + 1.0, this.ball.group.position.z, 'catch');
    }

    _finishPKKick(scored) {
      this.catchRing.group.visible = false;
      const turn = this.pk.turn;
      const bs = this.ballState;
      const goalZ = this.pk.goalZ;
      const inSign = -(bs.pkOutSign || -1);

      // 試合中のペナルティエリア内ファウルによるPKの場合
      if (this.pk.isMatchPK) {
        this.stats.shots[turn]++;
        if (scored) {
          this.pk.isMatchPK = false;
          this.ballState.goalCrossPos.set(bs.pkAimX, bs.pkAimY, goalZ);
          // 通常の試合ゴール処理へ接続（スコア加算＋ゴールパフォーマンス＋2回スローリプレイ＋キックオフ再開！）
          this._onGoalScored(turn, this.pk.kicker, bs.pkAimX, goalZ, false);
          return;
        }
        // セーブ時は1秒間キャッチ姿勢を見せたあと、GKスローから試合続行！
        const keeper = this.pk.keeper;
        this.stats.saves[keeper.team]++;
        this._setPlayerMood(keeper, 'steal', 2.0);
        this._setPlayerMood(this.pk.kicker, 'shock', 2.0);
        keeper.char.snapKeeperDivePeak();
        const saveX = bs.pkAimX;
        const saveY = bs.pkAimY;
        const saveZ = bs.pkSaveZ + inSign * 0.12;
        this.ball.setPosition(saveX, Math.max(this.ball.radius, saveY), saveZ);
        this.particles.spawnBurst(saveX, saveY, saveZ, 28);
        this.sound.sfx('catch');
        this.sound.say(turn === 'home' ? 'pkMissHome' : 'pkSaveHome', { priority: 3 });
        this._spawnComicPop('セーブ!!', saveX, saveY + 0.9, saveZ, 'catch');
        this.phase = 'pkResultWait';
        this.phaseTimer = 1.0;
        return;
      }

      // 試合終了後のPK戦の場合
      this.pk.results[turn].push(scored);

      if (scored) {
        const gObj = goalZ < 0 ? this.stadium.northGoal : this.stadium.southGoal;
        gObj.triggerShake(0.95);
        this.particles.spawnBurst(bs.endPos.x, bs.endPos.y, goalZ, 28);
        this.sound.sfx('goal');
        this.pk.kicker.char.playAction('celebrate', { loop: true });
        this._setPlayerMood(this.pk.kicker, 'happy', 2.2);
        this._setPlayerMood(this.pk.keeper, 'shock', 2.2);
        this.sound.say(turn === 'home' ? 'pkGoalHome' : 'pkGoalAway', { priority: 3 });
        this._spawnComicPop('GOAL!!', 0, 2.4, goalZ + inSign * 2, turn === 'home' ? 'special' : 'danger');
      } else {
        // セーブ瞬間：GKの伸ばした両手グローブの位置へボールをピタッと吸着（ゴール内には絶対に残さない！）
        const keeper = this.pk.keeper;
        this._setPlayerMood(keeper, 'steal', 2.0);
        this._setPlayerMood(this.pk.kicker, 'shock', 2.0);
        keeper.char.snapKeeperDivePeak();
        const saveX = bs.pkAimX;
        const saveY = bs.pkAimY;
        const saveZ = bs.pkSaveZ + inSign * 0.12;
        this.ball.setPosition(saveX, Math.max(this.ball.radius, saveY), saveZ);
        this.particles.spawnBurst(saveX, saveY, saveZ, 28);
        this.sound.sfx('catch');
        this.sound.say(turn === 'home' ? 'pkMissHome' : 'pkSaveHome', { priority: 3 });
        this._spawnComicPop('セーブ!!', saveX, saveY + 0.9, saveZ, 'catch');
      }

      if (this.cb.onPKUpdate) {
        this.cb.onPKUpdate(true, this.pk, scored ? '⚽ ゴール!!' : '🧤 ナイスセーブ!!');
      }

      this.phase = 'pkResultWait';
      this.phaseTimer = 1.45;
    }

    _checkPKWinner() {
      const hArr = this.pk.results.home;
      const aArr = this.pk.results.away;
      const hGoals = hArr.filter(Boolean).length;
      const aGoals = aArr.filter(Boolean).length;
      const std = this.cfg.MATCH.pkStandardRounds;

      if (hArr.length <= std && aArr.length <= std) {
        const hRem = std - hArr.length;
        const aRem = std - aArr.length;
        if (hGoals > aGoals + aRem) return 'home';
        if (aGoals > hGoals + hRem) return 'away';
        if (hArr.length === std && aArr.length === std && hGoals !== aGoals) {
          return hGoals > aGoals ? 'home' : 'away';
        }
        return null;
      }

      // サドンデス（両チーム同本数蹴った時点で差があれば決着）
      if (hArr.length === aArr.length && hGoals !== aGoals) {
        return hGoals > aGoals ? 'home' : 'away';
      }
      return null;
    }

    /* =====================================================================
       メインフレーム更新ループ
       ===================================================================== */
    update(dt) {
      this.clockTime += dt;
      this.stadium.update(dt, this.clockTime);
      this.particles.update(dt);
      this.dustPool.update(dt);
      this.confettiPool.update(dt);
      this.shockwaves.update(dt);
      this.tapPulse.update(dt);
      this.moveMarker.update(dt, this.clockTime);
      // スローリプレイ中はネット破片や裂け演出もスローモーション倍率（0.44倍）で再生して完全同期させる
      const netRipDt = (this.phase === 'replay1' || this.phase === 'replay2') ? dt * 0.44 : dt;
      this.netRip.update(netRipDt);

      if (this.paused) {
        this.renderer.render(this.scene, this.camera);
        return;
      }

      // リプレイ再生中以外は各選手の表情タイマーを更新
      if (this.phase !== 'replay1' && this.phase !== 'replay2') {
        this._updatePlayerExpressions(dt);
      }

      // タイトル画面：スタジアムをゆったり見渡すデモカメラ
      if (this.phase === 'title') {
        const ang = this.clockTime * 0.16;
        this.camera.position.set(Math.sin(ang) * 32, 20 + Math.sin(this.clockTime * 0.4) * 2, Math.cos(ang) * 36);
        this.camera.lookAt(0, 2.0, -4);
        this.players.forEach((p, i) => SoccerGame.MatchAssets.updateMatchCharacter(p.char, dt, this.clockTime + i * 0.4));
        this.ball.update(dt, this.clockTime, this.particles);
        this.renderer.render(this.scene, this.camera);
        return;
      }

      // ひっさつシミュレーター待機中：明るいピッチと待機選手を見渡すカメラ
      if (this.phase === 'simIdle') {
        const ang = Math.sin(this.clockTime * 0.35) * 0.28;
        this._camTargetPos.set(Math.sin(ang) * 18, 17.5, 22);
        this._camLookAt.set(0, 1.8, -14);
        this.camera.position.lerp(this._camTargetPos, Math.min(1, dt * 3.5));
        this._camCurLook.lerp(this._camLookAt, Math.min(1, dt * 4.0));
        this.camera.lookAt(this._camCurLook);
        this.players.forEach((p, i) => SoccerGame.MatchAssets.updateMatchCharacter(p.char, dt, this.clockTime + i * 0.4));
        this.ball.update(dt, this.clockTime, this.particles);
        this.renderer.render(this.scene, this.camera);
        return;
      }

      // カットイン（ひっさつシュート発動音声が鳴り終えてから発射へ進む！）
      if (this.phase === 'cutin') {
        this.phaseTimer -= dt;
        this.phaseMaxWait -= dt;
        const info = this.pendingSpecialShot;
        if (info) {
          const sh = info.shooter;
          SoccerGame.MatchAssets.updateMatchCharacter(sh.char, dt * 0.22, this.clockTime);
          this.ball.update(dt, this.clockTime, this.particles);
          // キッカーにクローズアップ！
          const side = info.team === 'home' ? 1 : -1;
          this._camTargetPos.set(sh.x + 5.5, 3.2, sh.z + side * 7.5);
          this._camLookAt.set(sh.x, 1.3, sh.z);
          this.camera.position.lerp(this._camTargetPos, Math.min(1, dt * 10));
          this._camCurLook.lerp(this._camLookAt, Math.min(1, dt * 12));
          this.camera.lookAt(this._camCurLook);
          this._tmpVec.set(0 - sh.x, 0.25, info.targetGoalZ - sh.z);
          this.specialVfx.update(dt, this.ball.group.position, this.camera, this._tmpVec);
        }
        const voiceStillPlaying = this.sound.isSpeaking() && this.phaseMaxWait > 0;
        if (this.phaseTimer <= 0 && !voiceStillPlaying) {
          this.voiceDoneDelay -= dt;
        }
        if ((this.phaseTimer <= 0 && !voiceStillPlaying && this.voiceDoneDelay <= 0) || this.phaseMaxWait <= 0) {
          if (this.cb.onCutinHide) this.cb.onCutinHide();
          this.phase = 'playing';
          if (info) {
            this._launchShotBall(info.shooter, info.team, info.targetGoalZ, true, info.shotDef);
            this.pendingSpecialShot = null;
          }
        }
        this.renderer.render(this.scene, this.camera);
        return;
      }

      // ひっさつシュート 20% キーパーキャッチ＆ブルブル焦らし対決フェーズ
      if (this.phase === 'specialClash') {
        this._updateSpecialClash(dt);
        this.renderer.render(this.scene, this.camera);
        return;
      }

      // ひっさつ対決・50%敗北：キーパーを吹っ飛ばしてネット破壊ゴールへ突入！
      if (this.phase === 'specialClashBreak') {
        this._updateSpecialClashBreak(dt);
        this.renderer.render(this.scene, this.camera);
        return;
      }

      // ひっさつ対決・50%勝利：奇跡の完全キャッチ！実況完走後にGKスローで試合再開
      if (this.phase === 'specialClashSave') {
        this._updateSpecialClashSave(dt);
        this.renderer.render(this.scene, this.camera);
        return;
      }

      // ゴールパフォーマンス（ゴール実況音声が最後まで鳴り終えてからリプレイ1回目へ移行）
      if (this.phase === 'goalPerf') {
        this.phaseTimer -= dt;
        this.phaseMaxWait -= dt;
        this.players.forEach((p, i) => SoccerGame.MatchAssets.updateMatchCharacter(p.char, dt, this.clockTime + i * 0.3));
        this.ball.update(dt, this.clockTime, this.particles);
        this.specialVfx.update(dt, null, this.camera);

        const sc = this.lastGoal.scorer;
        const focusX = sc ? sc.x : this.lastGoal.goalX;
        const focusZ = sc ? sc.z : this.lastGoal.goalZ * 0.8;
        const orbit = this.clockTime * 1.1;
        this._camTargetPos.set(focusX + Math.sin(orbit) * 7.5, 3.8, focusZ + Math.cos(orbit) * 7.5);
        this.camera.position.lerp(this._camTargetPos, Math.min(1, dt * 5));
        this.camera.lookAt(focusX, 1.4, focusZ);

        const voiceStillPlaying = this.sound.isSpeaking() && this.phaseMaxWait > 0;
        if (this.phaseTimer <= 0 && !voiceStillPlaying) {
          this.voiceDoneDelay -= dt;
        }
        if ((this.phaseTimer <= 0 && !voiceStillPlaying && this.voiceDoneDelay <= 0) || this.phaseMaxWait <= 0) {
          if (this.cb.onBannerHide) this.cb.onBannerHide();
          // リプレイ1回目開始！（ネットの破れ・揺れ・ひっさつエフェクトをリセットして完全再現）
          this.netRip.reset();
          this.specialVfx.clear();
          this.lastGoal.clawTriggeredInReplay = false;
          const gObjReset = this.lastGoal.goalZ < 0 ? this.stadium.northGoal : this.stadium.southGoal;
          gObjReset.shakeTimer = 0;
          gObjReset.netGroup.scale.set(1, 1, 1);
          const triggerZ = this.lastGoal.isSpecial
            ? this.lastGoal.netContactZ
            : (this.lastGoal.goalZ + this.lastGoal.outSign * Math.max(0.8, this.PITCH.goalDepth - 0.8));
          const ok = this.replay.startPass(0, this.lastGoal.goalX, this.lastGoal.goalZ, this.lastGoal.isSpecial, triggerZ, this.lastGoal.specialId);
          if (ok) {
            this.phase = 'replay1';
            if (this.lastGoal.isSpecial && this.lastGoal.specialId) {
              this._tmpVec.set(0, 0, this.lastGoal.outSign);
              this.specialVfx.start(this.lastGoal.specialId, this._tmpVec, false);
            }
            this.sound.say('replay', { priority: 2 });
            if (this.cb.onReplayState) this.cb.onReplayState(true, 1, '📺 スローリプレイ 1 / 2');
          } else {
            this.skipReplay();
          }
        }
        this.renderer.render(this.scene, this.camera);
        return;
      }

      // リプレイ1回目＆2回目（別角度スローモーション再生＋7種ひっさつエフェクト完全再現！）
      if (this.phase === 'replay1' || this.phase === 'replay2') {
        const res = this.replay.update(dt, this.players, this.ball, this.camera, this.particles);
        if (this.lastGoal.isSpecial && this.lastGoal.specialId) {
          this.ball.clearSpecialAura();
          this._tmpVec.set(res.dirX || 0, res.dirY || 0, res.dirZ || this.lastGoal.outSign);
          this.specialVfx.update(dt * 0.44, this.ball.group.position, this.camera, this._tmpVec);
          // クリムゾンファング時はスローリプレイ中でもゴール手前で巨大爪ひっかきを再発火！
          if (
            this.lastGoal.specialId === 'crimson_fang' &&
            !this.lastGoal.clawTriggeredInReplay &&
            this.lastGoal.clawTriggerZ !== null &&
            res.bz !== undefined &&
            (res.bz - this.lastGoal.clawTriggerZ) * this.lastGoal.outSign >= 0
          ) {
            this.lastGoal.clawTriggeredInReplay = true;
            this.specialVfx.triggerCrimsonClaw(
              this.lastGoal.goalX,
              this.lastGoal.goalY + 0.2,
              this.lastGoal.goalZ - this.lastGoal.outSign * 2.6,
              this.lastGoal.outSign
            );
            this.sound.sfx('slash');
          }
        }
        if (res.impactNow) {
          const gObj = this.lastGoal.goalZ < 0 ? this.stadium.northGoal : this.stadium.southGoal;
          gObj.triggerShake(this.lastGoal.isSpecial ? 1.5 : 0.85);
          if (this.lastGoal.isSpecial) {
            const halfGW = this.PITCH.goalWidth / 2;
            const hitX = clamp(res.impactX !== undefined ? res.impactX : this.lastGoal.ripX, -(halfGW - 0.7), halfGW - 0.7);
            const hitY = clamp(res.impactY !== undefined ? res.impactY : this.lastGoal.ripY, 0.9, this.PITCH.goalHeight - 0.5);
            this.netRip.ripAt(hitX, hitY, this.lastGoal.ripZ, this.lastGoal.outSign);
            this.particles.spawnBurst(hitX, hitY, this.lastGoal.ripZ, 34);
            this.sound.sfx('netRip');
          } else {
            this.particles.spawnBurst(this.lastGoal.goalX, 1.8, this.lastGoal.goalZ, 26);
          }
        }
        if (res.finished) {
          if (this.phase === 'replay1') {
            this.netRip.reset();
            this.specialVfx.clear();
            this.lastGoal.clawTriggeredInReplay = false;
            const gObjReset = this.lastGoal.goalZ < 0 ? this.stadium.northGoal : this.stadium.southGoal;
            gObjReset.shakeTimer = 0;
            gObjReset.netGroup.scale.set(1, 1, 1);
            const triggerZ = this.lastGoal.isSpecial
              ? this.lastGoal.netContactZ
              : (this.lastGoal.goalZ + this.lastGoal.outSign * Math.max(0.8, this.PITCH.goalDepth - 0.8));
            this.replay.startPass(1, this.lastGoal.goalX, this.lastGoal.goalZ, this.lastGoal.isSpecial, triggerZ, this.lastGoal.specialId);
            if (this.lastGoal.isSpecial && this.lastGoal.specialId) {
              this._tmpVec.set(0, 0, this.lastGoal.outSign);
              this.specialVfx.start(this.lastGoal.specialId, this._tmpVec, false);
            }
            this.phase = 'replay2';
            if (this.cb.onReplayState) this.cb.onReplayState(true, 2, '📺 スローリプレイ 2 / 2');
          } else {
            this.skipReplay();
          }
        }
        this.renderer.render(this.scene, this.camera);
        return;
      }

      // ハーフタイム10秒小休止アニメーション＆次ステージ開始ボタン待機（6種のセット演出をランダム再生）
      if (this.phase === 'halftimeAnim' || this.phase === 'halftimeReady') {
        this.halftimeElapsed += dt;
        const setInfo = this.halftimeSet;
        const syncMotion = setInfo && setInfo.syncClock;

        // センターサークル行進セット：外周の20人を滑らかに円周移動＆中央エース2人の間でボールをリフティング！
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
            // 進行方向（接線）を向いて元気にジョギング！
            p.rotY = Math.atan2(-Math.sin(a), Math.cos(a));
            p.char.root.position.set(p.x, 0, p.z);
            p.char.root.rotation.set(0, p.rotY, 0);
          }
          // 中央の2人のエース間でポンポンと楽しくリフティング往復！
          const rally = (this.halftimeElapsed * 0.95) % 2;
          const leg = rally < 1 ? rally : (2 - rally);
          const bx = -2.2 + leg * 4.4;
          const by = 0.65 + Math.sin(leg * Math.PI) * 3.1;
          this.ball.setPosition(bx, by, 0);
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
        });
        this.ball.update(dt, this.clockTime, this.particles);

        // セットごとの見やすい周回／正面パノラマカメラ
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
            this.phase = 'halftimeReady';
            this.sound.sfx('cheer');
            this.stadium.triggerCrowdCheer(2.5);
            if (this.cb.onHalftime) {
              this.cb.onHalftime(true, this._buildBreakInfo(true));
            }
          }
        }
        this.renderer.render(this.scene, this.camera);
        return;
      }

      // ファウル・カード提示の一時演出フェーズ（ファウル／カード音声が最後まで鳴り終えてからFK・PKへ進む）
      if (this.phase === 'foulPause') {
        this.phaseTimer -= dt;
        this.phaseMaxWait -= dt;
        this.players.forEach((p, i) => {
          if (!p.sentOff) {
            SoccerGame.MatchAssets.updateMatchCharacter(p.char, dt, this.clockTime + i * 0.3);
            p.yellowBadge.faceCamera(this.camera);
          }
        });
        this.ball.update(dt, this.clockTime, this.particles);
        this._updateMatchCamera(dt);

        const voiceStillPlaying = this.sound.isSpeaking() && this.phaseMaxWait > 0;
        if (this.phaseTimer <= 0 && !voiceStillPlaying) {
          this.voiceDoneDelay -= dt;
        }
        if ((this.phaseTimer <= 0 && !voiceStillPlaying && this.voiceDoneDelay <= 0) || this.phaseMaxWait <= 0) {
          if (this.cb.onBannerHide) this.cb.onBannerHide();
          // ペナルティエリア内ファウルならPK、それ以外はファウル地点からフリーキックで再開！
          const fp = this.foulResumePlayer;
          const isPK = this.foulIsPK;
          this.foulResumePlayer = null;
          this.foulIsPK = false;
          const fallbackList = this.ballState.lastTeam === 'home' ? this.homePlayers : this.awayPlayers;
          const kicker = (fp && !fp.sentOff) ? fp : (fallbackList.find(p => !p.sentOff && !p.isGK) || fallbackList[0]);
          if (isPK) {
            this._setupMatchPK(kicker);
          } else {
            this._setupFreeKick(kicker);
          }
        }
        this.renderer.render(this.scene, this.camera);
        return;
      }

      // フリーキック構え＆実行待ちフェーズ
      if (this.phase === 'freeKick') {
        const fk = this.freeKick;
        this.ball.setPosition(fk.spotX, this.ball.radius, fk.spotZ);
        this.ball.update(dt, this.clockTime, this.particles);
        this.players.forEach((p, i) => {
          if (!p.sentOff) {
            SoccerGame.MatchAssets.updateMatchCharacter(p.char, dt, this.clockTime + i * 0.3);
            p.yellowBadge.faceCamera(this.camera);
          }
        });
        this._updateVisualGuides();
        this._updateMatchCamera(dt);
        this._emitHUD(false);

        // 敵チームのフリーキックは1.35秒後に自動キック（近距離・満タンならシュート、遠ければロブパス）
        if (fk.team === 'away' && fk.kicker) {
          fk.aiTimer -= dt;
          if (fk.aiTimer <= 0) {
            this.phase = 'playing';
            this.moveMarker.hide();
            const distGoal = this.PITCH.halfL - fk.spotZ;
            if (distGoal <= 28 || this.tension.away >= this.cfg.TENSION.max) {
              this._initiateShot(fk.kicker);
            } else {
              const mates = this.awayPlayers.filter(a => !a.sentOff && !a.isGK && a !== fk.kicker && a.z > fk.spotZ - 4);
              const tgt = mates.length ? mates[Math.floor(Math.random() * mates.length)] : null;
              if (tgt) {
                this._executeLobPassToPoint(fk.kicker, tgt.x, clamp(tgt.z + 3.5, -this.PITCH.halfL + 4, this.PITCH.halfL - 5));
              } else {
                this._initiateShot(fk.kicker);
              }
            }
          }
        }
        this.renderer.render(this.scene, this.camera);
        return;
      }

      // ピリオド区切り（ハーフタイム／延長戦突入など）
      if (this.phase === 'periodBreak') {
        this.phaseTimer -= dt;
        this.players.forEach((p, i) => SoccerGame.MatchAssets.updateMatchCharacter(p.char, dt, this.clockTime + i * 0.25));
        this._updateMatchCamera(dt);
        if (this.phaseTimer <= 0) {
          if (this.cb.onBannerHide) this.cb.onBannerHide();
          this._advanceNextPeriod();
        }
        this.renderer.render(this.scene, this.camera);
        return;
      }

      // PK戦の各フェーズ
      if (this.phase === 'pkIntro' || this.phase === 'pkAim' || this.phase === 'pkShot' || this.phase === 'pkResultWait') {
        this._updatePK(dt);
        this._emitHUD(false);
        this.renderer.render(this.scene, this.camera);
        return;
      }

      // キックオフ構え待ち
      if (this.phase === 'kickoffWait') {
        this.phaseTimer -= dt;
        this.players.forEach((p, i) => SoccerGame.MatchAssets.updateMatchCharacter(p.char, dt, this.clockTime + i * 0.3));
        this.ball.update(dt, this.clockTime, this.particles);
        this._updateMatchCamera(dt);
        this._emitHUD(false);
        if (this.phaseTimer <= 0) {
          this.phase = 'playing';
        }
        this.renderer.render(this.scene, this.camera);
        return;
      }

      // 試合終了状態
      if (this.phase === 'finished') {
        this.players.forEach((p, i) => SoccerGame.MatchAssets.updateMatchCharacter(p.char, dt, this.clockTime + i * 0.3));
        const ang = this.clockTime * 0.35;
        this.camera.position.set(Math.sin(ang) * 20, 10, Math.cos(ang) * 20);
        this.camera.lookAt(0, 1.5, 0);
        this.renderer.render(this.scene, this.camera);
        return;
      }

      /* ===== 通常試合中（playing） ===== */
      if (this.simMode) {
        // シミュレーター飛翔中：タイマー・通常AIを止めてひっさつ弾道とGK・カメラ・リプレイ録画のみ進行
        this._updateBallAndGameplay(dt);
        if (this.phase !== 'playing') {
          this.renderer.render(this.scene, this.camera);
          return;
        }
        this.players.forEach((p, i) => {
          if (!p.sentOff) SoccerGame.MatchAssets.updateMatchCharacter(p.char, dt, this.clockTime + i * 0.3);
        });
        this.replay.record(dt, this.players, this.ball);
        this._updateMatchCamera(dt);
        this.renderer.render(this.scene, this.camera);
        return;
      }

      // 1. 試合タイマー＆控えめな時間経過テンション上昇＆ときどき湧き上がる歓声
      this.periodTimeLeft = Math.max(0, this.periodTimeLeft - dt);
      this._addTension('home', this.cfg.TENSION.perSecond * dt);
      this._addTension('away', this.cfg.TENSION.perSecond * dt);

      this.crowdCheerTimer -= dt;
      if (this.crowdCheerTimer <= 0) {
        this.crowdCheerTimer = 13 + Math.random() * 9;
        this._triggerCrowdCheer(true);
      }

      // ピリオド終了判定（ボールがシュート飛翔中でなければ終了）
      if (this.periodTimeLeft <= 0 && this.ballState.mode !== 'shot') {
        this._onPeriodEnd();
        this.renderer.render(this.scene, this.camera);
        return;
      }

      // 2. ボール・選手AI・衝突更新
      this._updateBallAndGameplay(dt);
      if (this.phase !== 'playing') {
        this.renderer.render(this.scene, this.camera);
        return;
      }
      this._updateAllPlayers(dt);
      this._updateVisualGuides(dt);

      // 3. リプレイ用リングバッファ記録
      this.replay.record(dt, this.players, this.ball);

      // 4. カメラ・スコアボード・HUD更新
      this._updateMatchCamera(dt);
      this._syncScoreboard();
      this._emitHUD(false);

      this.renderer.render(this.scene, this.camera);
    }

    /** ボール挙動＆パス／シュート／インターセプト／GK更新 */
    _updateBallAndGameplay(dt) {
      const bs = this.ballState;

      if (bs.mode === 'carried' && bs.carrier) {
        const c = bs.carrier;
        const ahead = 0.85;
        const bx = c.x + Math.sin(c.rotY) * ahead;
        const bz = c.z + Math.cos(c.rotY) * ahead;
        this.ball.setPosition(bx, this.ball.radius, bz);
        this.ball.mesh.rotation.x += dt * 9.5;
        this.ball.update(dt, this.clockTime, this.particles);

        // 敵チームの自動攻撃判断（パス・シュート・ひっさつシュート）
        if (c.team === 'away') {
          this.enemyActionCooldown -= dt;
          if (this.enemyActionCooldown <= 0) {
            this._runEnemyCarrierAI(c);
          }
        }
        return;
      }

      if (bs.mode === 'pass' || bs.mode === 'lobPass' || bs.mode === 'gkThrow') {
        bs.t += dt;
        const p = clamp(bs.t / Math.max(0.05, bs.dur), 0, 1);
        const bx = bs.startPos.x + (bs.endPos.x - bs.startPos.x) * p;
        const bz = bs.startPos.z + (bs.endPos.z - bs.startPos.z) * p;
        const by = this.ball.radius + Math.sin(p * Math.PI) * bs.arcH + (1 - p) * (bs.startPos.y - this.ball.radius);
        this.ball.setPosition(bx, by, bz);
        this.ball.mesh.rotation.x += dt * (bs.mode === 'lobPass' ? 11 : 13);
        this.ball.update(dt, this.clockTime, this.particles);

        // パス軌道上のインターセプト判定（ロブパスは高く頭上を越えている間はカットされず、低い高度 by < 2.15 のときだけインターセプト可能！）
        if ((bs.mode === 'pass' || bs.mode === 'lobPass') && p > 0.12 && p < 0.94 && by < 2.15) {
          const enemies = bs.lastTeam === 'home' ? this.awayPlayers : this.homePlayers;
          for (const e of enemies) {
            if (e.sentOff || e.isGK || e.stunTimer > 0) continue;
            if (dist2D(e.x, e.z, bx, bz) <= this.cfg.DEFENSE.interceptRadius) {
              // インターセプト成功！
              this.moveMarker.hide();
              const victimTeam = bs.lastTeam;
              this._addTension(victimTeam, this.cfg.TENSION.onPassIntercepted);
              this.stats.steals[e.team]++;
              bs.mode = 'carried';
              bs.carrier = e;
              bs.lastTeam = e.team;
              e.char.playAction('bump', { loop: false, dur: 0.35 });
              this._setPlayerMood(e, 'steal', 1.8);
              if (bs.fromPlayer) this._setPlayerMood(bs.fromPlayer, 'shock', 1.7);
              this.particles.spawnBurst(bx, 1.0, bz, 16);
              this.sound.sfx('steal');
              this._spawnComicPop(
                e.team === 'home' ? 'カット!!' : 'とられた!!',
                bx, 1.8, bz,
                e.team === 'home' ? 'steal' : 'danger'
              );
              this.sound.say(e.team === 'home' ? 'interceptHome' : 'interceptAway', { priority: 2 });
              return;
            }
          }
        }

        // パス／ロブパス着弾
        if (p >= 1) {
          if (bs.mode === 'lobPass') {
            this.moveMarker.hide();
            // 落下地点の近くにいる味方（または相手）がトラップ、まだ到達していなければ軽くバウンドするルーズボールへ
            let trapper = null;
            let bestDist = 3.2;
            const mates = bs.lastTeam === 'home' ? this.homePlayers : this.awayPlayers;
            for (const m of mates) {
              if (m.sentOff || m.isGK || m.stunTimer > 0) continue;
              const d = dist2D(m.x, m.z, bx, bz);
              if (d < bestDist) { bestDist = d; trapper = m; }
            }
            if (!trapper) {
              let eBest = 2.6;
              for (const pAll of this.players) {
                if (pAll.sentOff || pAll.isGK || pAll.stunTimer > 0) continue;
                const d = dist2D(pAll.x, pAll.z, bx, bz);
                if (d < eBest) { eBest = d; trapper = pAll; }
              }
            }
            if (trapper) {
              bs.mode = 'carried';
              bs.carrier = trapper;
              bs.lastTeam = trapper.team;
              this.enemyActionCooldown = 1.1;
            } else {
              // 落下点にまだ選手がいなければ軽くバウンドさせて走り込む味方が拾えるようにする
              const dx = bs.endPos.x - bs.startPos.x;
              const dz = bs.endPos.z - bs.startPos.z;
              const dl = Math.max(0.01, Math.hypot(dx, dz));
              bs.mode = 'loose';
              bs.looseVx = (dx / dl) * 2.4;
              bs.looseVy = 3.2;
              bs.looseVz = (dz / dl) * 2.4;
            }
            return;
          }

          const receiver = bs.toPlayer;
          if (receiver && !receiver.sentOff && receiver.stunTimer <= 0) {
            bs.mode = 'carried';
            bs.carrier = receiver;
            bs.lastTeam = receiver.team;
            this.enemyActionCooldown = 1.1;
          } else {
            // 受け手が転倒中なら最寄り選手が回収
            this._assignNearestCarrier(bx, bz);
          }
        }
        return;
      }

      if (bs.mode === 'gkHold') {
        const gk = bs.carrier;
        if (gk) {
          const bx = gk.x + Math.sin(gk.rotY) * 0.55;
          const bz = gk.z + Math.cos(gk.rotY) * 0.55;
          this.ball.setPosition(bx, 1.25, bz);
          this.ball.update(dt, this.clockTime, this.particles);
        }
        bs.gkHoldTimer -= dt;
        if (bs.gkHoldTimer <= 0 && gk) {
          this._executeKeeperThrow(gk);
        }
        return;
      }

      if (bs.mode === 'shot') {
        bs.prevPos.copy(this.ball.group.position);
        bs.t += dt;
        const p = clamp(bs.t / Math.max(0.05, bs.dur), 0, 1);
        const halfGW = this.PITCH.goalWidth / 2;
        const goalH = this.PITCH.goalHeight;
        const backNetZ = bs.goalZ + bs.outSign * this.PITCH.goalDepth;
        const goalObj = bs.goalZ < 0 ? this.stadium.northGoal : this.stadium.southGoal;

        let bx, by, bz;
        if (p <= bs.pGoalLine) {
          // ゴールライン到達まで（q: 0 -> 1 で確実に goalCrossPos を正面通過！）
          const q = clamp(p / Math.max(0.05, bs.pGoalLine), 0, 1);
          if (bs.isSpecial) {
            const sp = this._evalSpecialShotPos(bs, q);
            bx = sp.x;
            by = sp.y;
            bz = sp.z;
          } else {
            bx = bs.startPos.x + (bs.goalCrossPos.x - bs.startPos.x) * q;
            bz = bs.startPos.z + (bs.goalCrossPos.z - bs.startPos.z) * q;
            const baseY = bs.startPos.y + (bs.goalCrossPos.y - bs.startPos.y) * q;
            by = baseY + Math.sin(q * Math.PI) * bs.arcH;
          }
        } else {
          // ゴールライン通過後：枠内奥ネットへ到達（ひっさつ時はネットを突き破って後方へ吹っ飛ぶ！）
          const q2 = clamp((p - bs.pGoalLine) / Math.max(0.05, 1 - bs.pGoalLine), 0, 1);
          bx = bs.goalCrossPos.x + (bs.endPos.x - bs.goalCrossPos.x) * q2;
          bz = bs.goalCrossPos.z + (bs.endPos.z - bs.goalCrossPos.z) * q2;
          by = bs.goalCrossPos.y + (bs.endPos.y - bs.goalCrossPos.y) * q2;
        }

        by = Math.max(this.ball.radius, by);
        this.ball.setPosition(bx, by, bz);
        this.ball.mesh.rotation.x += dt * (bs.isSpecial ? 28 : 16);
        this.ball.mesh.rotation.y += dt * (bs.isSpecial ? 18 : 6);
        this.ball.update(dt, this.clockTime, this.particles);

        // 必殺シュートの専用3Dエフェクト更新＆衝撃波リング＆クリムゾンファング爪発動
        if (bs.isSpecial) {
          this._tmpVec.subVectors(this.ball.group.position, bs.prevPos);
          if (this._tmpVec.lengthSq() > 0.0001) this._tmpVec.normalize();
          else this._tmpVec.set(0, 0, bs.outSign);
          this.specialVfx.update(dt, this.ball.group.position, this.camera, this._tmpVec);

          // クリムゾンファング：ゴール手前で巨大な赤い爪ひっかきエフェクトを発動!!
          if (
            bs.specialId === 'crimson_fang' &&
            !bs.clawTriggered &&
            ((bz - bs.clawTriggerZ) * bs.outSign >= 0 || p >= bs.pGoalLine * 0.72)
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

        // 敵通常シュート時：ゴールライン到達前だけキャッチ用3Dリング追従
        if (bs.shotTeam === 'away' && !bs.isSpecial && !bs.caughtByTap && !bs.goalLineChecked) {
          this.catchRing.group.visible = true;
          this.catchRing.group.position.copy(this.ball.group.position);
          this.catchRing.ring1.rotation.z += dt * 5;
          this.catchRing.ring2.rotation.x += dt * 4;
          const pulse = 1.0 + Math.sin(this.clockTime * 18) * 0.14;
          this.catchRing.group.scale.setScalar(pulse);
        } else {
          this.catchRing.group.visible = false;
        }

        // ゴールライン手前（GKの立ち位置ライン）でセーブ対象シュートおよび10%ひっさつキャッチ対決を処理
        const defendGK = bs.shotTeam === 'home' ? this.awayPlayers[0] : this.homePlayers[0];
        const gkSaveZ = bs.goalZ - bs.outSign * 1.65;
        if (bs.isSpecial && bs.specialClashPending && !bs.goalLineChecked) {
          const reachedGkLine = (bz - gkSaveZ) * bs.outSign >= 0;
          if (reachedGkLine) {
            bs.goalLineChecked = true;
            bs.specialClashPending = false;
            this.catchRing.group.visible = false;
            this._startSpecialClash(defendGK);
            return;
          }
        }
        if (!bs.isSpecial && !bs.goalLineChecked && bs.shotOutcome !== 'post' && bs.shotOutcome !== 'sideNet' && (!bs.willScore || bs.caughtByTap)) {
          const reachedGkLine = (bz - gkSaveZ) * bs.outSign >= 0;
          if (reachedGkLine) {
            bs.goalLineChecked = true;
            this.catchRing.group.visible = false;
            defendGK.char.snapKeeperDivePeak();
            this._onKeeperCatch(defendGK);
            if (defendGK.team === 'home') this._triggerCrowdCheer(false);
            return;
          }
        }

        // ゴールライン到達の約0.44秒前に守備側GKがダイブ開始！（10%ひっさつ対決時は正面で受け止める）
        const timeToGoalLine = bs.dur * bs.pGoalLine - bs.t;
        if (!bs.gkDove && !bs.specialClashPending && timeToGoalLine <= 0.44 && bs.shotOutcome !== 'sideNet') {
          bs.gkDove = true;
          defendGK.rotY = defendGK.team === 'away' ? 0 : Math.PI;
          defendGK.char.root.rotation.y = defendGK.rotY;
          const relX = bs.goalCrossPos.x - defendGK.x;
          const localHitX = defendGK.team === 'away' ? relX : -relX;
          const diveX = bs.willScore ? clamp(localHitX * 0.52, -2.5, 2.5) : clamp(localHitX, -3.8, 3.8);
          defendGK.char.playAction('keeperDive', {
            hitX: diveX,
            hitY: clamp(bs.goalCrossPos.y, 0.7, 2.75),
            dur: Math.max(0.22, timeToGoalLine - 0.04),
            loop: false
          });
        }

        // 【厳密なゴールライン正面通過チェック】ピッチ内側からゴールラインを横切った瞬間を検証！
        const crossedGoalLine = !bs.goalLineChecked && (
          ((bs.prevPos.z - bs.goalZ) * bs.outSign <= 0 && (bz - bs.goalZ) * bs.outSign >= 0) ||
          p >= bs.pGoalLine
        );
        if (crossedGoalLine) {
          bs.goalLineChecked = true;
          this.catchRing.group.visible = false;

          // 線分補間でゴールライン上の正確な交点 (cx, cy) を計算
          const dzSpan = bz - bs.prevPos.z;
          const ratio = Math.abs(dzSpan) > 0.0001 ? clamp((bs.goalZ - bs.prevPos.z) / dzSpan, 0, 1) : 1;
          const cx = bs.prevPos.x + (bx - bs.prevPos.x) * ratio;
          const cy = bs.prevPos.y + (by - bs.prevPos.y) * ratio;

          // ピッチ内側から正面に入ったか確認
          const startedInsidePitch = (bs.startPos.z - bs.goalZ) * bs.outSign < -0.1;

          if (bs.isSpecial) {
            // ひっさつシュートは正面枠内通過を確定し、GKをショック顔で吹っ飛ばす
            bs.enteredGoalFrame = true;
            this._setPlayerMood(defendGK, 'shock', 2.4);
            defendGK.char.playAction('tumble', { loop: false, dur: 1.15 });
          } else {
            // 1. ポスト／クロスバー衝突チェック（当たったら必ず跳ね返り、得点にしない！）
            const hitSidePost = Math.abs(Math.abs(cx) - halfGW) <= 0.38 && cy <= goalH + 0.30;
            const hitCrossbar = Math.abs(cx) <= halfGW + 0.32 && Math.abs(cy - goalH) <= 0.32;
            if (bs.shotOutcome === 'post' || hitSidePost || hitCrossbar) {
              if (bs.fromPlayer) this._setPlayerMood(bs.fromPlayer, 'shock', 1.4);
              this.sound.sfx('post');
              this.sound.say('postHit', { priority: 2, queueAfterCurrent: true });
              this._spawnComicPop('カーン!!', cx, Math.min(goalH + 0.4, cy + 0.5), bs.goalZ, 'danger');
              this.particles.spawnBurst(cx, Math.min(goalH, cy), bs.goalZ, 22);
              this.ball.setPosition(cx, Math.max(this.ball.radius, cy), bs.goalZ - bs.outSign * 0.45);
              bs.mode = 'loose';
              bs.looseVx = (cx >= 0 ? 1 : -1) * (4.2 + Math.random() * 2.5);
              bs.looseVy = 3.8 + Math.random() * 1.4;
              bs.looseVz = -bs.outSign * (7.2 + Math.random() * 2.4); // 必ずピッチ内へ跳ね返る！
              return;
            }

            // 2. ゴール枠の外側チェック（外側からネットに触れても絶対に得点にしない！）
            const insideFrame =
              startedInsidePitch &&
              Math.abs(cx) <= (halfGW - this.ball.radius * 0.65) &&
              cy >= 0 &&
              cy <= (goalH - this.ball.radius * 0.5);

            if (!insideFrame || bs.shotOutcome === 'sideNet') {
              goalObj.triggerShake(0.35);
              this.sound.sfx('sideNet');
              this.sound.say('sideNet', { priority: 2, queueAfterCurrent: true });
              this._spawnComicPop('そとネット!!', cx, cy + 0.6, bs.goalZ, 'normal');
              // 外側ネットに当たってピッチ外／横へ跳ね返り、守備側GK再開へ
              this.ball.setPosition(
                cx + (cx >= 0 ? 0.65 : -0.65),
                Math.max(this.ball.radius, cy * 0.7),
                bs.goalZ - bs.outSign * 0.6
              );
              this._onKeeperCatch(defendGK);
              return;
            }

            // 3. 枠内シュートだがセーブ判定（タップキャッチ or 自動セーブ）
            if (!bs.willScore || bs.caughtByTap) {
              defendGK.char.snapKeeperDivePeak();
              this._onKeeperCatch(defendGK);
              if (defendGK.team === 'home') this._triggerCrowdCheer(false);
              return;
            }

            // 4. 厳密にゴール枠内通過を確認！
            bs.enteredGoalFrame = true;
          }
        }

        // ひっさつシュートのボール先端が奥ネット面（backNetZ）に触れた瞬間にネットをブチ破る！！
        const netContactZ = backNetZ - bs.outSign * this.ball.radius;
        if (bs.isSpecial && bs.enteredGoalFrame && !bs.netRipped && (bz - netContactZ) * bs.outSign >= 0) {
          bs.netRipped = true;
          // 前フレーム→現フレームの線分補間で奥ネット接触点の正確な座標を算出
          const dzNet = bz - bs.prevPos.z;
          const tNet = Math.abs(dzNet) > 0.0001 ? clamp((netContactZ - bs.prevPos.z) / dzNet, 0, 1) : 1;
          const hitX = clamp(bs.prevPos.x + (bx - bs.prevPos.x) * tNet, -(halfGW - 0.7), halfGW - 0.7);
          const hitY = clamp(bs.prevPos.y + (by - bs.prevPos.y) * tNet, 0.9, goalH - 0.5);
          bs.netRipPos.set(hitX, hitY, backNetZ);
          this.netRip.ripAt(hitX, hitY, backNetZ, bs.outSign);
          goalObj.triggerShake(1.5);
          this.sound.sfx('netRip');
          this.particles.spawnBurst(hitX, hitY, backNetZ, 38);
          this._spawnComicPop('ブチ破ったーー!!', hitX, hitY + 0.9, backNetZ, 'special');
        }

        // 弾道完了（厳密に枠内通過済みの場合のみゴール成立！）
        if (p >= 1) {
          this.catchRing.group.visible = false;
          if (bs.enteredGoalFrame) {
            this._onGoalScored(bs.shotTeam, bs.fromPlayer, bs.goalCrossPos.x, bs.goalZ, bs.isSpecial);
          } else {
            this._onKeeperCatch(defendGK);
          }
        }
        return;
      }

      if (bs.mode === 'loose') {
        const pos = this.ball.group.position;
        bs.looseVy -= 15 * dt;
        let nx = pos.x + bs.looseVx * dt;
        let ny = pos.y + bs.looseVy * dt;
        let nz = pos.z + bs.looseVz * dt;
        if (ny < this.ball.radius) {
          ny = this.ball.radius;
          bs.looseVy = -bs.looseVy * 0.45;
          bs.looseVx *= 0.82;
          bs.looseVz *= 0.82;
        }
        // ルーズボールがゴール裏やサイドネット外側へ抜けないようピッチ内へ跳ね返す
        const halfGW = this.PITCH.goalWidth / 2;
        if (Math.abs(nz) >= this.PITCH.halfL - 0.5) {
          if (Math.abs(nx) <= halfGW + 0.4 && Math.abs(Math.abs(nx) - halfGW) <= 0.45) {
            this.sound.sfx('post');
          }
          nz = clamp(nz, -this.PITCH.halfL + 0.6, this.PITCH.halfL - 0.6);
          bs.looseVz = -bs.looseVz * 0.55;
        }
        nx = clamp(nx, -this.PITCH.halfW + 1, this.PITCH.halfW - 1);
        this.ball.setPosition(nx, ny, nz);
        this.ball.update(dt, this.clockTime, this.particles);

        // 誰かが近づいたら拾う
        for (const p of this.players) {
          if (p.sentOff || p.stunTimer > 0) continue;
          if (dist2D(p.x, p.z, nx, nz) < 1.85 && ny < 1.5) {
            if (p.isGK) {
              this._onKeeperCatch(p);
            } else {
              bs.mode = 'carried';
              bs.carrier = p;
              bs.lastTeam = p.team;
              this._clearMoveTarget();
            }
            return;
          }
        }
      }
    }

    /** 敵ボール保持者の判断AI（基本は自動ドリブル、状況でパス・シュート・ひっさつシュート） */
    _runEnemyCarrierAI(carrier) {
      const distToHomeGoal = this.PITCH.halfL - carrier.z;

      // テンション100%で自陣を越えていたら「ひっさつシュート」発動！
      if (this.tension.away >= this.cfg.TENSION.max && carrier.z > -4) {
        this._initiateShot(carrier);
        return;
      }

      // ペナルティエリア付近に入ったらシュートを狙う
      if (distToHomeGoal <= this.PITCH.penaltyD + 3.5 && Math.abs(carrier.x) <= 17) {
        if (Math.random() < 0.72 || distToHomeGoal <= this.PITCH.goalAreaD + 2.5) {
          this._initiateShot(carrier);
          return;
        }
      }

      // まれにミドルレンジからもシュート
      if (distToHomeGoal <= 26 && Math.random() < 0.16) {
        this._initiateShot(carrier);
        return;
      }

      // 前方に味方がいて、目の前に青い守備がいるときはパスも使う
      const closeBlue = this.homePlayers.some(h => !h.sentOff && !h.isGK && dist2D(h.x, h.z, carrier.x, carrier.z) < 6.0);
      if (closeBlue && Math.random() < 0.45) {
        const mates = this.awayPlayers.filter(a => !a.sentOff && a !== carrier && !a.isGK && a.stunTimer <= 0 && a.z > carrier.z - 2);
        if (mates.length) {
          const target = mates[Math.floor(Math.random() * mates.length)];
          if (dist2D(carrier.x, carrier.z, target.x, target.z) >= 6) {
            this._executePass(carrier, target);
            this.enemyActionCooldown = 1.6;
            return;
          }
        }
      }

      this.enemyActionCooldown = 0.85 + Math.random() * 0.55;
    }

    /** 全22選手の移動・並走守備・スライディング・GKポジション更新 */
    _updateAllPlayers(dt) {
      const bs = this.ballState;
      const bx = this.ball.group.position.x;
      const bz = this.ball.group.position.z;
      const carrier = bs.mode === 'carried' ? bs.carrier : null;

      // 敵AIのスライディング判断（自チームがボール保持時）
      if (carrier && carrier.team === 'home') {
        this.enemySlideCooldown -= dt;
        if (this.enemySlideCooldown <= 0) {
          // ボール保持者に近い敵選手がスライディングを仕掛ける
          let nearestEnemy = null;
          let minD = 5.2;
          for (const e of this.awayPlayers) {
            if (e.sentOff || e.isGK || e.stunTimer > 0 || e.slideTimer > 0) continue;
            const d = dist2D(e.x, e.z, carrier.x, carrier.z);
            if (d < minD) {
              minD = d;
              nearestEnemy = e;
            }
          }
          if (nearestEnemy) {
            this._startSlidingTackle(nearestEnemy, carrier);
            this.enemySlideCooldown = this.cfg.DEFENSE.enemySlideInterval + Math.random() * 1.1;
          } else {
            this.enemySlideCooldown = 0.45;
          }
        }
      }

      // 並走守備をする味方の上位3人を事前決定（敵がボール保持時）
      let shadowHomeSet = null;
      if (carrier && carrier.team === 'away') {
        const sorted = this.homePlayers
          .filter(p => !p.sentOff && !p.isGK && p.stunTimer <= 0 && p.slideTimer <= 0)
          .sort((a, b) => dist2D(a.x, a.z, carrier.x, carrier.z) - dist2D(b.x, b.z, carrier.x, carrier.z));
        shadowHomeSet = new Set(sorted.slice(0, 3));
      }

      // 攻撃側・守備側ラインの押し上げ量
      const ballZRatio = bz / this.PITCH.halfL; // -1（北）〜 +1（南）
      const dashCfg = this.cfg.DASH;

      for (let i = 0; i < this.players.length; i++) {
        const p = this.players[i];
        if (p.sentOff) {
          p.char.root.visible = false;
          p.dashGauge.group.visible = false;
          p.yellowBadge.group.visible = false;
          continue;
        }

        // 各選手のダッシュスタミナ更新（長押し中のボール保持者のみ消費、それ以外は10秒で満タン回復）
        const canDashNow =
          p === carrier &&
          p.team === 'home' &&
          this.dashHold.active &&
          !this.dashHold.exhausted &&
          Boolean(this.moveTarget);

        if (canDashNow) {
          this.dashHold.holdTime += dt;
          if (this.dashHold.holdTime >= dashCfg.holdThresholdSec && p.stamina > 0) {
            p.isDashing = true;
            p.stamina = Math.max(0, p.stamina - dt / dashCfg.drainSec); // 5秒で空
            if (p.stamina <= 0) {
              p.isDashing = false;
              this.dashHold.exhausted = true; // 空になったら通常速度に戻る
            }
          } else {
            p.isDashing = false;
          }
        } else {
          p.isDashing = false;
          p.stamina = Math.min(1.0, p.stamina + dt / dashCfg.recoverSec); // 10秒で満タン回復
        }

        // ダッシュゲージはダッシュ時だけ表示！
        p.dashGauge.group.visible = p.isDashing;
        if (p.isDashing) {
          p.dashGauge.setRatio(p.stamina);
          p.dashGauge.faceCamera(this.camera);
        }
        p.yellowBadge.group.visible = (p.yellowCards === 1);
        if (p.yellowBadge.group.visible) {
          p.yellowBadge.faceCamera(this.camera);
        }

        // 1. 転倒・硬直タイマー中
        if (p.stunTimer > 0) {
          p.stunTimer = Math.max(0, p.stunTimer - dt);
          SoccerGame.MatchAssets.updateMatchCharacter(p.char, dt, this.clockTime + i * 0.3);
          continue;
        }

        // 2. スライディング実行中
        if (p.slideTimer > 0) {
          p.slideTimer = Math.max(0, p.slideTimer - dt);
          const spd = this.cfg.SPEED.slideBurst * (0.45 + 0.55 * (p.slideTimer / this.cfg.SPEED.slideDuration));
          p.x = clamp(p.x + p.slideDirX * spd * dt, -this.PITCH.halfW + 1, this.PITCH.halfW - 1);
          p.z = clamp(p.z + p.slideDirZ * spd * dt, -this.PITCH.halfL + 1, this.PITCH.halfL - 1);
          p.char.root.position.set(p.x, 0, p.z);

          p.dustTimer -= dt;
          if (p.dustTimer <= 0) {
            p.dustTimer = 0.08;
            this.dustPool.spawn(p.x, 0, p.z, 2);
          }

          // ボール保持者への接触＆50%奪取判定（後方からのスライディング奪取時は50%でファウル＆カード！）
          if (!p.slideChecked && carrier && carrier.team !== p.team) {
            const d = dist2D(p.x, p.z, carrier.x, carrier.z);
            if (d <= 2.35) {
              p.slideChecked = true;
              const success = Math.random() < this.cfg.DEFENSE.slideStealChance; // 奪取率50%！
              if (success) {
                const victim = carrier;
                // 後方からのスライディング判定：被害選手の正面ベクトルと被害者→タックラーベクトルの内積が負（背面側）
                const fwdX = Math.sin(victim.rotY);
                const fwdZ = Math.cos(victim.rotY);
                const toTx = p.x - victim.x;
                const toTz = p.z - victim.z;
                const toLen = Math.max(0.001, Math.hypot(toTx, toTz));
                const rearDot = (fwdX * toTx + fwdZ * toTz) / toLen;
                const isFromBehind = rearDot < -0.15;

                if (isFromBehind && Math.random() < this.cfg.DEFENSE.rearFoulChance) {
                  // 後方スライディングによるファウル発生！（50%の確率）
                  p.slideTimer = 0;
                  this._handleRearSlideFoul(p, victim);
                  return;
                }

                // クリーンなボール奪取成功！奪った選手はドヤ笑顔、奪われた選手はショック顔！
                this._addTension(victim.team, this.cfg.TENSION.onBallStolen);
                this.stats.steals[p.team]++;
                victim.stunTimer = this.cfg.DEFENSE.stunDurationSteal;
                victim.char.playAction('tumble', { loop: false, dur: this.cfg.DEFENSE.stunDurationSteal });
                this._setPlayerMood(p, 'steal', 1.9);
                this._setPlayerMood(victim, 'shock', 2.1);

                bs.mode = 'carried';
                bs.carrier = p;
                bs.lastTeam = p.team;
                this._clearMoveTarget();
                p.slideTimer = 0;
                p.char.playAction('run', { loop: true });
                this.enemyActionCooldown = 1.25;

                this.particles.spawnBurst(p.x, 1.1, p.z, 22);
                this.sound.sfx('steal');
                if (p.team === 'home' && Math.random() < 0.45) this._triggerCrowdCheer(false);
                this._spawnComicPop(
                  p.team === 'home' ? 'うばった!!' : 'とられた!!',
                  p.x, 1.9, p.z,
                  p.team === 'home' ? 'steal' : 'danger'
                );
                this.sound.say(p.team === 'home' ? 'slideStealHome' : 'slideStealAway', { priority: 2 });
              } else {
                // 50%で失敗（かわされた！）
                p.stunTimer = this.cfg.DEFENSE.stunDurationMiss;
                this._setPlayerMood(p, 'shock', 1.2);
                this.sound.sfx('miss');
                this._spawnComicPop('スカッ!', p.x, 1.7, p.z, 'normal');
                if (p.team === 'home') this.sound.say('slideMiss', { priority: 1 });
              }
            }
          }

          SoccerGame.MatchAssets.updateMatchCharacter(p.char, dt, this.clockTime + i * 0.3);
          continue;
        }

        // 3. キーパーの動き
        if (p.isGK) {
          const homeGoalZ = p.team === 'home' ? this.PITCH.halfL - 2.0 : -this.PITCH.halfL + 2.0;
          const desiredX = clamp(bx * 0.24, -this.PITCH.goalWidth * 0.36, this.PITCH.goalWidth * 0.36);
          if (p.char.action.type !== 'keeperDive' && p.char.action.type !== 'gkCatch' && p.char.action.type !== 'gkThrow') {
            const dx = desiredX - p.x;
            const dz = homeGoalZ - p.z;
            const move = Math.min(Math.hypot(dx, dz), (this.cfg.SPEED.gkMove || 3.3) * dt);
            if (move > 0.01) {
              const ang = Math.atan2(dx, dz);
              p.x += Math.sin(ang) * move;
              p.z += Math.cos(ang) * move;
            }
            p.rotY = Math.atan2(bx - p.x, bz - p.z);
            p.char.root.position.set(p.x, 0, p.z);
            p.char.root.rotation.y = p.rotY;
          }
          SoccerGame.MatchAssets.updateMatchCharacter(p.char, dt, this.clockTime + i * 0.3);
          continue;
        }

        // 4. ボール保持者：ホームはタップ目的地があればそこへ移動、無ければ自動で相手ゴール方向へドリブル！
        if (p === carrier) {
          let dirX, dirZ;
          if (p.team === 'home' && this.moveTarget) {
            dirX = this.moveTarget.x - p.x;
            dirZ = this.moveTarget.z - p.z;
            if (Math.hypot(dirX, dirZ) <= 1.35) {
              // 目的地へ到達したら自動ドリブルへ戻す
              this._clearMoveTarget();
            }
          }

          if (p.team !== 'home' || !this.moveTarget) {
            const goalZ = p.team === 'home' ? -this.PITCH.halfL + 3.2 : this.PITCH.halfL - 3.2;
            dirX = (0 - p.x) * 0.22;
            dirZ = goalZ - p.z;

            // 目の前の敵をわずかに避ける自然なドリブル誘導
            const enemies = p.team === 'home' ? this.awayPlayers : this.homePlayers;
            for (const e of enemies) {
              if (e.isGK || e.stunTimer > 0) continue;
              const d = dist2D(p.x, p.z, e.x, e.z);
              if (d < 5.5 && d > 0.1) {
                const push = (5.5 - d) / 5.5;
                dirX += ((p.x - e.x) / d) * push * 4.2;
              }
            }
          }

          const len = Math.max(0.01, Math.hypot(dirX, dirZ));
          const moveSpeed = p.isDashing ? (this.cfg.SPEED.dribble * dashCfg.speedMultiplier) : this.cfg.SPEED.dribble;
          const vx = (dirX / len) * moveSpeed;
          const vz = (dirZ / len) * moveSpeed;

          // ダッシュ中は足元からダッシュ煙を出す
          if (p.isDashing) {
            p.dustTimer -= dt;
            if (p.dustTimer <= 0) {
              p.dustTimer = 0.14;
              this.dustPool.spawn(p.x, 0, p.z, 1);
            }
          }

          // ゴールライン直前で突き抜けないようクランプ
          const minZ = p.team === 'home' ? -this.PITCH.halfL + 3.2 : -this.PITCH.halfL + 2.0;
          const maxZ = p.team === 'home' ? this.PITCH.halfL - 2.0 : this.PITCH.halfL - 3.2;
          p.x = clamp(p.x + vx * dt, -this.PITCH.halfW + 1.8, this.PITCH.halfW - 1.8);
          p.z = clamp(p.z + vz * dt, minZ, maxZ);
          p.rotY = lerpAngle(p.rotY, Math.atan2(vx, vz), Math.min(1, dt * 10));

          p.char.root.position.set(p.x, 0, p.z);
          p.char.root.rotation.y = p.rotY;
          if (p.char.action.type !== 'run' && p.char.action.type !== 'kick' && p.char.action.type !== 'bump') {
            p.char.playAction('run', { loop: true });
          }
          SoccerGame.MatchAssets.updateMatchCharacter(p.char, dt, this.clockTime * (p.isDashing ? 1.45 : 1.0) + i * 0.3);
          continue;
        }

        // 5. スライディング突進指令を受けている味方（タップされた選手）
        if (p.chaseCarrier && carrier && carrier.team !== p.team) {
          p.chaseTimer -= dt;
          const d = dist2D(p.x, p.z, carrier.x, carrier.z);
          if (d <= this.cfg.DEFENSE.slideTriggerDist) {
            this._startSlidingTackle(p, carrier);
            SoccerGame.MatchAssets.updateMatchCharacter(p.char, dt, this.clockTime + i * 0.3);
            continue;
          }
          if (p.chaseTimer <= 0) {
            p.chaseCarrier = false;
          } else {
            this._movePlayerToward(p, carrier.x, carrier.z, this.cfg.SPEED.chaseRun, dt);
            SoccerGame.MatchAssets.updateMatchCharacter(p.char, dt, this.clockTime + i * 0.3);
            continue;
          }
        } else {
          p.chaseCarrier = false;
        }

        // 6. パス／ロブパスの受け手はボール落下点へ全力で向かう
        if ((bs.mode === 'pass' || bs.mode === 'lobPass' || bs.mode === 'gkThrow') && bs.toPlayer === p) {
          const chaseSpd = bs.mode === 'lobPass' ? this.cfg.SPEED.chaseRun : (this.cfg.SPEED.supportRun * 1.15);
          this._movePlayerToward(p, bs.endPos.x, bs.endPos.z, chaseSpd, dt);
          SoccerGame.MatchAssets.updateMatchCharacter(p.char, dt, this.clockTime + i * 0.3);
          continue;
        }

        // 7. パス飛翔中：軌道近くの敵が少しだけインターセプトを狙って寄る（ロブパス時は落下点近くのみ競り合う）
        if ((bs.mode === 'pass' || bs.mode === 'lobPass') && bs.lastTeam !== p.team) {
          const targetX = bs.mode === 'lobPass' ? bs.endPos.x : bx;
          const targetZ = bs.mode === 'lobPass' ? bs.endPos.z : bz;
          const dBall = dist2D(p.x, p.z, targetX, targetZ);
          if (dBall < 6.8) {
            this._movePlayerToward(p, targetX, targetZ, this.cfg.SPEED.supportRun * 0.85, dt);
            SoccerGame.MatchAssets.updateMatchCharacter(p.char, dt, this.clockTime + i * 0.3);
            continue;
          }
        }

        // 8. ルーズボール時は最寄り選手が回収に向かう
        if (bs.mode === 'loose' && dist2D(p.x, p.z, bx, bz) < 15) {
          this._movePlayerToward(p, bx, bz, this.cfg.SPEED.supportRun * 1.1, dt);
          SoccerGame.MatchAssets.updateMatchCharacter(p.char, dt, this.clockTime + i * 0.3);
          continue;
        }

        // 9. 守備時の並走ロジック（敵がボール保持時、味方は一定距離を保って並走！）
        if (shadowHomeSet && shadowHomeSet.has(p) && carrier) {
          const d = dist2D(p.x, p.z, carrier.x, carrier.z);
          const desiredDist = 5.6;
          // 自陣ゴール側（+Z方向）とやや横をキープして並走
          const slotOffset = (p.index % 3 - 1) * 4.2;
          let tx = clamp(carrier.x + slotOffset, -this.PITCH.halfW + 2, this.PITCH.halfW - 2);
          let tz = clamp(carrier.z + desiredDist, -this.PITCH.halfL + 4, this.PITCH.halfL - 5);
          if (d < this.cfg.DEFENSE.shadowDistMin) {
            // 近すぎたら少し距離を保つ（勝手には奪わずプレイヤーのタップを待つ）
            const ang = Math.atan2(p.x - carrier.x, p.z - carrier.z);
            tx = carrier.x + Math.sin(ang) * desiredDist;
            tz = carrier.z + Math.cos(ang) * desiredDist;
          }
          this._movePlayerToward(p, tx, tz, this.cfg.SPEED.supportRun * 1.05, dt);
          SoccerGame.MatchAssets.updateMatchCharacter(p.char, dt, this.clockTime + i * 0.3);
          continue;
        }

        // 10. 敵チームの守備チェイス（自チームがボール保持時、一番近い敵1〜2人が寄せてくる）
        if (carrier && carrier.team === 'home' && p.team === 'away') {
          const d = dist2D(p.x, p.z, carrier.x, carrier.z);
          if (d < 15 && (p.role.includes('DF') || p.role.includes('CM') || p.role.includes('B') || d < 10)) {
            this._movePlayerToward(p, carrier.x, carrier.z - 1.2, this.cfg.SPEED.supportRun * 0.98, dt);
            SoccerGame.MatchAssets.updateMatchCharacter(p.char, dt, this.clockTime + i * 0.3);
            continue;
          }
        }

        // 11. 通常の4-3-3フォーメーション連動移動（ボール位置に応じて押し上げ・押し下げ）
        const attackShift = p.team === 'home'
          ? (bs.lastTeam === 'home' ? -13 : 6)
          : (bs.lastTeam === 'away' ? 13 : -6);
        const dynamicZ = clamp(
          p.homeZ + ballZRatio * 18 + attackShift * 0.55,
          -this.PITCH.halfL + 5.5,
          this.PITCH.halfL - 5.5
        );
        const dynamicX = clamp(
          p.homeX + bx * 0.22 + Math.sin(this.clockTime * 0.9 + p.index) * 1.4,
          -this.PITCH.halfW + 2.5,
          this.PITCH.halfW - 2.5
        );
        this._movePlayerToward(p, dynamicX, dynamicZ, this.cfg.SPEED.supportRun, dt);
        SoccerGame.MatchAssets.updateMatchCharacter(p.char, dt, this.clockTime + i * 0.3);
      }

      // 選手同士が重なりすぎないソフト反発
      this._separateOverlappingPlayers(dt);
    }

    _movePlayerToward(p, tx, tz, speed, dt) {
      const dx = tx - p.x;
      const dz = tz - p.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.35) {
        const step = Math.min(d, speed * dt);
        p.x = clamp(p.x + (dx / d) * step, -this.PITCH.halfW + 1.5, this.PITCH.halfW - 1.5);
        p.z = clamp(p.z + (dz / d) * step, -this.PITCH.halfL + 1.5, this.PITCH.halfL - 1.5);
        p.rotY = lerpAngle(p.rotY, Math.atan2(dx, dz), Math.min(1, dt * 10));
        p.char.root.position.set(p.x, 0, p.z);
        p.char.root.rotation.y = p.rotY;
        if (p.char.action.type !== 'run' && p.char.action.type !== 'kick' && p.char.action.type !== 'bump') {
          p.char.playAction('run', { loop: true });
        }
      } else {
        // 停止中はボールの方を向いて待機
        const bx = this.ball.group.position.x;
        const bz = this.ball.group.position.z;
        p.rotY = lerpAngle(p.rotY, Math.atan2(bx - p.x, bz - p.z), Math.min(1, dt * 6));
        p.char.root.rotation.y = p.rotY;
        if (p.char.action.type === 'run') {
          p.char.playAction('idle', { loop: true });
        }
      }
    }

    /** ひっさつシュート 10% 発生：キーパーが受け止めたもののボールがまだブルブル震えるドキドキ対決を開始 */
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

      this.ball.clearSpecialAura();
      this._tmpVec.set(0, 0, outSign);
      this.specialVfx.setHeadOnly(true, this._tmpVec);
      this.ball.setPosition(baseX, baseY, baseZ - outSign * 0.62);
      this.particles.spawnBurst(baseX, baseY, baseZ - outSign * 0.62, 28);
      this.sound.sfx('catch');
      // 発動カットイン音声はすでに終了済みなので途中キャンセルなしで焦らし実況を開始！
      this.sound.say('specialClash', { priority: 3 });

      if (this.cb.onBanner) {
        this.cb.onBanner('⚡ とめたが…!?', 'ボールが まだ ブルブルしてる!!', 'clashTop', null);
      }
      this._spawnComicPop('ガシッ!!', baseX, baseY + 0.9, baseZ, 'catch');

      this.phase = 'specialClash';
      this.phaseTimer = 2.8;     // 最低焦らし時間
      this.phaseMaxWait = 12.5;  // 7.4秒の焦らし実況を絶対に途中で切らない安全上限
      this.voiceDoneDelay = 0.45;// 焦らし実況が終わってからのドキドキ静寂タメ！
      this._emitHUD(true);
    }

    /** ひっさつ対決中（ブルブル焦らし演出）の毎フレーム更新 */
    _updateSpecialClash(dt) {
      const sc = this.specialClash;
      const gk = sc.gk;
      const outSign = sc.outSign;

      sc.elapsed += dt;
      this.phaseTimer -= dt;
      this.phaseMaxWait -= dt;

      // ゴールライン手前ギリギリまでジリジリ後ろへ押し込まれる演出（ラインは割らない！）
      const pushDepth = Math.min(1.05, sc.elapsed * 0.26);
      gk.z = sc.baseZ + outSign * pushDepth;
      gk.char.root.position.set(gk.x, 0, gk.z);
      gk.char.root.rotation.set(0, gk.rotY, 0);

      // 途中からGKが冷や汗ダラダラの限界顔（'angry'）に変わる！
      if (sc.elapsed >= 1.5 && gk.exprMood !== 'angry') {
        this._setPlayerMood(gk, 'angry', 7.0);
      }

      // 全選手のポーズ更新（GKは必死にブルブル踏ん張る！）
      this.players.forEach((p, i) => {
        if (!p.sentOff) {
          SoccerGame.MatchAssets.updateMatchCharacter(p.char, dt, this.clockTime + i * 0.3);
          p.yellowBadge.faceCamera(this.camera);
        }
      });

      // ボールが必殺オーラのまま激しくブルブル震え続ける！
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

      // 鼓動音・衝撃波・足元のズルズル砂煙でドキドキ焦らし感を盛り上げる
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
        this._spawnComicPop('耐えられるか…!?', gk.x, 2.5, gk.z, 'danger');
      } else if (sc.popStep === 2 && sc.elapsed >= 3.2) {
        sc.popStep = 3;
        this._spawnComicPop('限界だーっ!!', gk.x, 2.5, gk.z, 'special');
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

      // 吹っ飛ばしゴールになった時のスローリプレイにも熱い焦らし終盤を記録
      this.replay.record(dt, this.players, this.ball);

      // 焦らし実況が最後まで鳴り終え、さらにドキドキのタメを置いたら 50% / 50% で劇的決着！
      const voiceStillPlaying = this.sound.isSpeaking() && this.phaseMaxWait > 0;
      if (this.phaseTimer <= 0 && !voiceStillPlaying) {
        this.voiceDoneDelay -= dt;
      }
      if ((this.phaseTimer <= 0 && !voiceStillPlaying && this.voiceDoneDelay <= 0) || this.phaseMaxWait <= 0) {
        if (this.cb.onBannerHide) this.cb.onBannerHide();
        if (sc.willBreak) {
          // 50%：キーパーを吹っ飛ばしてネット破壊ゴール！！
          sc.breakStartZ = bz;
          sc.prevBallZ = bz;
          sc.breakProgress = 0;
          sc.netRipped = false;
          gk.char.playAction('tumble', { loop: false, dur: 1.4 });
          this._setPlayerMood(gk, 'shock', 6.5);
          this.sound.sfx('special');
          this.sound.say('specialBreakthrough', { priority: 3 });
          this._spawnComicPop('吹っ飛んだーー!!', gk.x, 2.3, gk.z, 'special');
          this.particles.spawnBurst(bx, by, bz, 36);
          this._tmpVec.set(0, 0, outSign);
          this.specialVfx.enableTrail(this.ball.group.position, this._tmpVec);
          this.phase = 'specialClashBreak';
        } else {
          // 50%：めでたく完全キャッチ（ミラクルセーブ）！！
          this.stats.saves[gk.team]++;
          this.ball.clearSpecialAura();
          this.specialVfx.clear();
          gk.z = gk.team === 'home' ? (this.PITCH.halfL - 2.1) : (-this.PITCH.halfL + 2.1);
          gk.char.root.position.set(gk.x, 0, gk.z);
          gk.char.bodyRoot.position.set(0, 0, 0);
          gk.char.playAction('gkCatch', { loop: false, dur: 0.75 });
          this._setPlayerMood(gk, 'steal', 6.0);
          if (sc.shooter) this._setPlayerMood(sc.shooter, 'shock', 4.5);

          const handX = gk.x + Math.sin(gk.rotY) * 0.62;
          const handZ = gk.z + Math.cos(gk.rotY) * 0.62;
          this.ball.setPosition(handX, 1.35, handZ);
          this.particles.spawnBurst(handX, 1.5, handZ, 38);
          this.confettiPool.burst(gk.x, 2.3, gk.z, 36);
          this.sound.sfx('catch');
          this.sound.sfx('cheer');
          this.stadium.triggerCrowdCheer(3.2);
          this.sound.say('specialMiracleSave', { priority: 3 });
          this._spawnComicPop('止めたーーっ!!', gk.x, 2.4, gk.z, 'catch');
          if (this.cb.onBanner) {
            this.cb.onBanner('🧤 MIRACLE SAVE!!', 'ひっさつシュートを とめたーっ!!', 'saveTop', null);
          }

          this.phase = 'specialClashSave';
          this.phaseTimer = 1.9;
          this.phaseMaxWait = 12.5; // 7.3秒のミラクルセーブ実況を最後まで確実に鳴らし切る安全上限
          this.voiceDoneDelay = 0.28;
          this._emitHUD(true);
        }
      }
    }

    /** ひっさつ対決 50% 敗北：キーパーを吹っ飛ばし、ボールが奥ネットを突き破ってゴール成立！ */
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
        }
      });

      // ボールはGKの手を弾き飛ばして奥ネットのさらに先まで貫通！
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

      // ボール表面が奥ネットに触れたまさにその瞬間にネットをブチ破る！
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
        this._spawnComicPop('ブチ破ったーー!!', hitX, hitY + 0.9, backNetZ, 'special');
      }
      sc.prevBallZ = bz;

      this.replay.record(dt, this.players, this.ball);

      // カメラは突き破るゴールへ少し引いて全体を見渡す
      this._camTargetPos.set(clamp(bx * 0.6 + 6.5, -18, 18), 4.2, sc.goalZ - outSign * 11.5);
      this._camLookAt.set(bx, 1.5, backNetZ);
      this.camera.position.lerp(this._camTargetPos, Math.min(1, dt * 6));
      this._camCurLook.lerp(this._camLookAt, Math.min(1, dt * 8));
      this.camera.lookAt(this._camCurLook);

      if (q >= 1) {
        sc.active = false;
        // specialBreakthrough の実況音声をそのままゴール実況として最後まで鳴らし切る！
        this._onGoalScored(sc.team, sc.shooter, sc.baseX, sc.goalZ, true, { skipGoalVoice: true });
      }
    }

    /** ひっさつ対決 50% 勝利：奇跡の完全キャッチ！実況音声が鳴り終えてからGKスローで試合再開 */
    _updateSpecialClashSave(dt) {
      const sc = this.specialClash;
      const gk = sc.gk;
      const outSign = sc.outSign;

      this.phaseTimer -= dt;
      this.phaseMaxWait -= dt;

      this.players.forEach((p, i) => {
        if (!p.sentOff) {
          SoccerGame.MatchAssets.updateMatchCharacter(p.char, dt, this.clockTime + i * 0.3);
          p.yellowBadge.faceCamera(this.camera);
        }
      });

      // ボールはピッチ内側のGK両手位置へピタッと保持（絶対にゴール内に残さない）
      const handX = gk.x + Math.sin(gk.rotY) * 0.62;
      const handZ = gk.z + Math.cos(gk.rotY) * 0.62;
      this.ball.setPosition(handX, 1.32, handZ);
      this.ball.update(dt, this.clockTime, this.particles);

      // ミラクルセーブしたGKを称えるカメラ
      this._camTargetPos.set(clamp(gk.x + 4.2, -16, 16), 3.1, gk.z - outSign * 6.8);
      this._camLookAt.set(gk.x, 1.45, gk.z);
      this.camera.position.lerp(this._camTargetPos, Math.min(1, dt * 5));
      this._camCurLook.lerp(this._camLookAt, Math.min(1, dt * 7));
      this.camera.lookAt(this._camCurLook);

      const voiceStillPlaying = this.sound.isSpeaking() && this.phaseMaxWait > 0;
      if (this.phaseTimer <= 0 && !voiceStillPlaying) {
        this.voiceDoneDelay -= dt;
      }
      if ((this.phaseTimer <= 0 && !voiceStillPlaying && this.voiceDoneDelay <= 0) || this.phaseMaxWait <= 0) {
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
        this.phase = 'playing';
        this._emitHUD(true);
      }
    }

    /** 後方からのスライディング奪取でファウルが発生した際の処理（PA内はPK！イエロー20% / レッド5% / イエロー2枚で退場） */
    _handleRearSlideFoul(tackler, victim) {
      this._clearMoveTarget();
      this.catchRing.group.visible = false;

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

      const r = Math.random();
      const teamLabel = tackler.team === 'home' ? 'キミのチーム' : 'ライバル';
      const pkSuffix = isInPA ? ' ＋ 🥅 PK!!' : '';
      let cardKind = isInPA ? (victim.team === 'home' ? 'home' : 'away') : 'info';
      let bannerMain = isInPA ? '🥅 ペナルティキック!!' : 'FOUL!!';
      let bannerSub = isInPA
        ? `ペナルティエリア内の ファウル！ ${victim.team === 'home' ? 'キミのPKだ!!' : 'ライバルのPKだ!!'}`
        : `${teamLabel} #${tackler.num} うしろからのスライディング！`;

      if (r < this.cfg.DEFENSE.redCardChance) {
        // 5%：レッドカード（一発退場！）
        cardKind = 'red';
        tackler.sentOff = true;
        tackler.char.root.visible = false;
        tackler.ring.visible = false;
        tackler.marker.visible = false;
        tackler.dashGauge.group.visible = false;
        tackler.yellowBadge.group.visible = false;
        bannerMain = '🟥 レッドカード!!';
        bannerSub = `${teamLabel} #${tackler.num} いっぱつ たいじょう!!${pkSuffix}`;
        this.sound.sfx('card');
        this.sound.say('redCard', { priority: 3 });
        this._spawnComicPop(isInPA ? '退場＆PK!!' : 'たいじょう!!', tackler.x, 2.2, tackler.z, 'danger');
      } else if (r < this.cfg.DEFENSE.redCardChance + this.cfg.DEFENSE.yellowCardChance) {
        // 20%：イエローカード（2枚目で退場！）
        tackler.yellowCards++;
        if (tackler.yellowCards >= 2) {
          cardKind = 'red';
          tackler.sentOff = true;
          tackler.char.root.visible = false;
          tackler.ring.visible = false;
          tackler.marker.visible = false;
          tackler.dashGauge.group.visible = false;
          tackler.yellowBadge.group.visible = false;
          bannerMain = '🟨🟨→🟥 たいじょう!!';
          bannerSub = `${teamLabel} #${tackler.num} イエロー2まいめで たいじょう!!${pkSuffix}`;
          this.sound.sfx('card');
          this.sound.say('secondYellow', { priority: 3 });
          this._spawnComicPop(isInPA ? '退場＆PK!!' : '2まいめ退場!!', tackler.x, 2.2, tackler.z, 'danger');
        } else {
          cardKind = 'yellow';
          tackler.yellowBadge.group.visible = true;
          tackler.char.playAction('shake', { loop: false, dur: 1.0 });
          bannerMain = '🟨 イエローカード!';
          bannerSub = `${teamLabel} #${tackler.num} つぎは たいじょうだよ！${pkSuffix}`;
          this.sound.sfx('card');
          this.sound.say('yellowCard', { priority: 3 });
          this._spawnComicPop(isInPA ? 'イエロー＆PK!!' : 'イエロー!!', tackler.x, 2.2, tackler.z, 'normal');
        }
      } else {
        // カードなしファウル（PA内ならPKアナウンス！）
        tackler.char.playAction('shake', { loop: false, dur: 0.9 });
        this.sound.sfx('whistle');
        this.sound.say(isInPA ? 'foulPK' : 'foul', { priority: 3 });
        this._spawnComicPop(isInPA ? 'PKかくとく!!' : 'ファウル!!', tackler.x, 2.1, tackler.z, isInPA ? 'special' : 'danger');
      }

      if (this.cb.onBanner) {
        // 音声終了まで表示し続け、foulPause 終了時に onBannerHide() で消す
        this.cb.onBanner(bannerMain, bannerSub, cardKind, null);
      }

      this.phase = 'foulPause';
      this.phaseTimer = 1.9;
      this.phaseMaxWait = 9.5; // 約4秒のファウル／カード実況を確実に鳴らし切る上限
      this.voiceDoneDelay = 0.25;
      this._emitHUD(true);
    }

    _separateOverlappingPlayers(dt) {
      const minSep = 1.9;
      for (let i = 0; i < this.players.length; i++) {
        const a = this.players[i];
        if (a.sentOff || a.isGK) continue;
        for (let j = i + 1; j < this.players.length; j++) {
          const b = this.players[j];
          if (b.sentOff || b.isGK) continue;
          const dx = b.x - a.x;
          const dz = b.z - a.z;
          const dSq = dx * dx + dz * dz;
          if (dSq > 0.0001 && dSq < minSep * minSep) {
            const d = Math.sqrt(dSq);
            const push = (minSep - d) * 0.5 * Math.min(1, dt * 8);
            const nx = dx / d;
            const nz = dz / d;
            a.x -= nx * push;
            a.z -= nz * push;
            b.x += nx * push;
            b.z += nz * push;
            a.char.root.position.set(a.x, 0, a.z);
            b.char.root.position.set(b.x, 0, b.z);
          }
        }
      }
    }

    _assignNearestCarrier(bx, bz) {
      let best = null;
      let minD = Infinity;
      for (const p of this.players) {
        if (p.sentOff || p.isGK || p.stunTimer > 0) continue;
        const d = dist2D(p.x, p.z, bx, bz);
        if (d < minD) {
          minD = d;
          best = p;
        }
      }
      if (best) {
        this.ballState.mode = 'carried';
        this.ballState.carrier = best;
        this.ballState.lastTeam = best.team;
      }
    }

    /** 足元リング・頭上マーカー・相手ゴールガイドの演出更新 */
    _updateVisualGuides() {
      const bs = this.ballState;
      const carrier = bs.mode === 'carried' ? bs.carrier : null;
      const homeAttack = carrier && carrier.team === 'home';
      const awayAttack = carrier && carrier.team === 'away';
      const specialReady = this.tension.home >= this.cfg.TENSION.max;

      // 相手ゴールタップガイド
      this.goalTapGuide.group.visible = Boolean(homeAttack);
      if (homeAttack) {
        const pulse = 0.5 + 0.5 * Math.sin(this.clockTime * (specialReady ? 14 : 6));
        this.goalTapGuide.barMat.color.set(specialReady ? '#f97316' : '#fde047');
        this.goalTapGuide.barMat.opacity = 0.45 + pulse * 0.45;
        this.goalTapGuide.arrow.position.y = this.PITCH.goalHeight + 1.3 + pulse * 0.55;
      }

      // 各選手のリング・頭上マーカー
      for (const p of this.players) {
        if (p.sentOff) {
          p.ring.visible = false;
          p.marker.visible = false;
          continue;
        }
        const isCarrier = p === carrier;
        p.marker.visible = isCarrier || p.chaseCarrier;
        if (p.marker.visible) {
          p.marker.position.y = 2.85 + Math.sin(this.clockTime * 8) * 0.16;
          p.marker.material.color.set(p.chaseCarrier ? '#22d3ee' : (p.team === 'home' ? '#fde047' : '#ef4444'));
        }

        if (isCarrier) {
          p.ring.visible = true;
          p.ring.material.color.set(p.team === 'home' ? (specialReady ? '#fde047' : '#38bdf8') : '#ef4444');
          p.ring.material.opacity = 0.9;
          p.ring.scale.setScalar(1.05 + Math.sin(this.clockTime * 9) * 0.1);
        } else if (p.team === 'home' && !p.isGK && p.stunTimer <= 0 && (homeAttack || awayAttack)) {
          // タップ可能な味方の足元をガイド表示（フリーキック中は前方味方が一目でわかるよう明るく表示！）
          const isHomeFK = (this.phase === 'freeKick' && this.freeKick.team === 'home');
          const nearBall = dist2D(p.x, p.z, this.ball.group.position.x, this.ball.group.position.z) < (isHomeFK ? 34 : 28);
          p.ring.visible = nearBall || p.chaseCarrier;
          p.ring.material.color.set(p.chaseCarrier ? '#22d3ee' : (awayAttack ? '#4ade80' : (isHomeFK ? '#38bdf8' : '#bae6fd')));
          p.ring.material.opacity = p.chaseCarrier ? 0.95 : (isHomeFK ? 0.78 : 0.42);
          p.ring.scale.setScalar(p.chaseCarrier ? 1.2 : (isHomeFK ? 1.04 : 0.92));
        } else {
          p.ring.visible = false;
        }
      }
    }

    /** PKフレーム更新（PK戦および試合中PKの両方・北／南ゴール両対応） */
    _updatePK(dt) {
      this.players.forEach((p, i) => {
        if (!p.sentOff) {
          SoccerGame.MatchAssets.updateMatchCharacter(p.char, dt, this.clockTime + i * 0.3);
          p.yellowBadge.faceCamera(this.camera);
        }
      });
      this.ball.update(dt, this.clockTime, this.particles);

      const goalZ = this.pk.goalZ;
      const outSign = goalZ < 0 ? -1 : 1;
      const inSign = -outSign;
      const spotZ = goalZ + inSign * this.PITCH.penaltySpotD;

      // PK用迫力カメラ（ペナルティスポット後方から対象ゴールを見据える）
      this._camTargetPos.set(0, 4.4, spotZ + inSign * 10.5);
      this._camLookAt.set(0, 1.85, goalZ + inSign * 1.0);
      this.camera.position.lerp(this._camTargetPos, Math.min(1, dt * 6));
      this._camCurLook.lerp(this._camLookAt, Math.min(1, dt * 8));
      this.camera.lookAt(this._camCurLook);

      if (this.phase === 'pkIntro') {
        this.phaseTimer -= dt;
        if (this.phaseTimer <= 0) {
          if (this.cb.onBannerHide) this.cb.onBannerHide();
          this._setupPKPositions('home');
        }
        return;
      }

      if (this.phase === 'pkAim') {
        if (this.pk.turn === 'home') {
          const pulse = 0.5 + 0.5 * Math.sin(this.clockTime * 7);
          this.goalTapGuide.barMat.opacity = 0.45 + pulse * 0.45;
          this.goalTapGuide.arrow.position.y = this.PITCH.goalHeight + 1.2 + pulse * 0.5;
        } else {
          this.phaseTimer -= dt;
          if (this.phaseTimer <= 0) {
            const side = Math.random() < 0.5 ? -1 : 1;
            const aimX = side * (1.4 + Math.random() * (this.PITCH.goalWidth * 0.3));
            const aimY = 0.8 + Math.random() * 2.0;
            this._launchPKShot(aimX, aimY);
          }
        }
        return;
      }

      if (this.phase === 'pkShot') {
        const bs = this.ballState;
        bs.t += dt;
        const p = clamp(bs.t / Math.max(0.05, bs.dur), 0, 1);

        // 2区間補間：p <= pGkPlane でGKの両手Z面（saveZ）へ正確に到達、ゴール時はそのまま奥ネットへ！
        let bx, by, bz;
        if (p <= bs.pGkPlane) {
          const q = clamp(p / Math.max(0.05, bs.pGkPlane), 0, 1);
          bx = bs.startPos.x + (bs.goalCrossPos.x - bs.startPos.x) * q;
          bz = bs.startPos.z + (bs.goalCrossPos.z - bs.startPos.z) * q;
          by = bs.startPos.y + (bs.goalCrossPos.y - bs.startPos.y) * q + Math.sin(q * Math.PI) * bs.arcH;
        } else {
          const q2 = clamp((p - bs.pGkPlane) / Math.max(0.05, 1 - bs.pGkPlane), 0, 1);
          bx = bs.goalCrossPos.x + (bs.endPos.x - bs.goalCrossPos.x) * q2;
          bz = bs.goalCrossPos.z + (bs.endPos.z - bs.goalCrossPos.z) * q2;
          by = bs.goalCrossPos.y + (bs.endPos.y - bs.goalCrossPos.y) * q2;
        }

        this.ball.setPosition(bx, Math.max(this.ball.radius, by), bz);
        this.ball.mesh.rotation.x += dt * 18;

        // 試合中PKはゴール時の2回スローリプレイ用にフレームを記録
        if (this.pk.isMatchPK) {
          this.replay.record(dt, this.players, this.ball);
        }

        if (this.pk.turn === 'away' && !this.pk.tapSaved && p < bs.pGkPlane) {
          this.catchRing.group.visible = true;
          this.catchRing.group.position.copy(this.ball.group.position);
          this.catchRing.ring1.rotation.z += dt * 6;
        } else {
          this.catchRing.group.visible = false;
        }

        // GKライン到達の約0.44秒前にGKがダイブ開始（セーブ時はボールの正確な着弾点へ両手を伸ばす！）
        const remainingToGk = bs.dur * bs.pGkPlane - bs.t;
        if (!bs.gkDove && remainingToGk <= 0.44) {
          bs.gkDove = true;
          const keeperFaceSign = (bs.pkOutSign < 0) ? 1 : -1;
          const diveWorldX = bs.willScore ? (bs.pkAimX >= 0 ? -2.9 : 2.9) : bs.pkAimX;
          this.pk.keeper.char.playAction('keeperDive', {
            hitX: diveWorldX * keeperFaceSign,
            hitY: bs.pkAimY,
            dur: Math.max(0.20, remainingToGk),
            loop: false
          });
        }

        // GKライン（saveZ、ゴールラインの手前！）到達時：セーブ判定ならここで両手キャッチ確定（ゴールに入れない！）
        if (p >= bs.pGkPlane && !bs.willScore) {
          this._finishPKKick(false);
          return;
        }

        // ゴール時は奥ネット到達で確定
        if (p >= 1) {
          this._finishPKKick(true);
        }
        return;
      }

      if (this.phase === 'pkResultWait') {
        // セーブ後はGKの伸ばした両手グローブのワールド座標を厳密に追跡し、着地までずっと両手で掴み続ける！
        if (!this.ballState.willScore && this.pk.keeper) {
          const k = this.pk.keeper;
          const a = k.char.action;
          const keeperFaceSign = (this.ballState.pkOutSign < 0) ? 1 : -1;
          if (a && a.type === 'keeperDive') {
            const armSY = k.char.leftArm.scale.y || 1;
            const gloveReach = 1.35 + (armSY - 1.0) * 1.073; // ピーク時(1.68)にちょうど 2.08 に一致
            const tz = k.char.bodyRoot.rotation.z;
            const localGloveX = k.char.bodyRoot.position.x - Math.sin(tz) * gloveReach;
            const gx = k.x + localGloveX * keeperFaceSign;
            const gy = Math.max(this.ball.radius, k.char.bodyRoot.position.y + Math.cos(tz) * gloveReach);
            this.ball.setPosition(gx, gy, k.z + inSign * 0.25);
          } else {
            const gx = k.x + k.char.bodyRoot.position.x * keeperFaceSign;
            const gy = Math.max(this.ball.radius, 1.15 + k.char.bodyRoot.position.y);
            this.ball.setPosition(gx, gy, k.z + inSign * 0.48);
          }
        }
        this.phaseTimer -= dt;
        if (this.phaseTimer <= 0) {
          // 試合中PKがセーブされた場合：GKがピッチ内側で保持した状態からスローでそのまま試合続行！
          if (this.pk.isMatchPK) {
            const gk = this.pk.keeper;
            this.pk.isMatchPK = false;
            const halfGW = this.PITCH.goalWidth / 2;
            const keeperFaceSign = (this.ballState.pkOutSign < 0) ? 1 : -1;
            gk.x = clamp(gk.x + gk.char.bodyRoot.position.x * keeperFaceSign, -(halfGW - 0.55), halfGW - 0.55);
            gk.z = gk.team === 'home' ? (this.PITCH.halfL - 2.1) : (-this.PITCH.halfL + 2.1);
            gk.rotY = gk.team === 'home' ? Math.PI : 0;
            gk.char.root.position.set(gk.x, 0, gk.z);
            gk.char.root.rotation.y = gk.rotY;
            gk.char.bodyRoot.position.set(0, 0, 0);
            gk.char.playAction('gkCatch', { loop: false, dur: 0.45 });

            const bs = this.ballState;
            bs.mode = 'gkHold';
            bs.carrier = gk;
            bs.lastTeam = gk.team;
            bs.gkHoldTimer = 0.42;
            this.ball.setPosition(gk.x + Math.sin(gk.rotY) * 0.62, 1.3, gk.z + Math.cos(gk.rotY) * 0.62);
            this.phase = 'playing';
            this._emitHUD(true);
            return;
          }

          const winner = this._checkPKWinner();
          if (winner) {
            this._finishMatch(winner, true);
            return;
          }
          if (this.pk.turn === 'home') {
            this._setupPKPositions('away');
          } else {
            this.pk.round++;
            this._setupPKPositions('home');
          }
        }
      }
    }

    /** 前半・後半・延長戦の終了遷移（後半・延長前半・延長後半・PK戦のすべて前にハーフタイム休憩＆ボタン開始！） */
    _onPeriodEnd() {
      this.sound.sfx('whistle');
      this._clearMoveTarget();
      this.catchRing.group.visible = false;
      this.goalTapGuide.group.visible = false;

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
    }

    /** 休憩オーバーレイ用のステージ別文言・進捗データを生成 */
    _buildBreakInfo(ready) {
      const map = {
        secondHalf: {
          badge: '☕ ハーフタイム きゅうけい',
          waitPrefix: 'こうはんまで',
          readyBtn: '⚽ タップして こうはんスタート!!',
          readyMsg: 'じゅんび OK！ ボタンを押して こうはんスタート！'
        },
        extra1: {
          badge: '🔥 どうてん！えんちょうせん まえ きゅうけい',
          waitPrefix: 'えんちょう ぜんはんまで',
          readyBtn: '⚽ タップして えんちょうぜんはん スタート!!',
          readyMsg: 'えんちょうせん（1.5ふん×2）！ ボタンを押してスタート！'
        },
        extra2: {
          badge: '⚡ えんちょう ハーフタイム',
          waitPrefix: 'えんちょう こうはんまで',
          readyBtn: '⚽ タップして えんちょうこうはん スタート!!',
          readyMsg: 'ラスト1.5ふん！ ボタンを押してスタート！'
        },
        pk: {
          badge: '🥅 どうてん！うんめいの PKせん まえ きゅうけい',
          waitPrefix: 'PKせんまで',
          readyBtn: '⚽ タップして PKせん スタート!!',
          readyMsg: 'うんめいのPKせん！ ボタンを押してスタート！'
        }
      };
      const meta = map[this.pendingBreakNext] || map.secondHalf;
      return {
        ready,
        remainingSec: ready ? 0 : this.phaseTimer,
        totalSec: this.halftimeTotalSec,
        homeScore: this.scores.home,
        awayScore: this.scores.away,
        badge: meta.badge,
        waitPrefix: meta.waitPrefix,
        readyBtn: meta.readyBtn,
        readyMsg: meta.readyMsg,
        animMsg: (this.halftimeSet && this.halftimeSet.msg) || 'せんしゅたちが きゅうけい＆ストレッチちゅう！'
      };
    }

    /**
     * ハーフタイム演出セットを1セット丸ごと適用（並び＋全員連動モーション＋表情＋ボール演出）
     * 0: みんなで円陣！「エイ・エイ・オー!!」
     * 1: 全員そろってラジオ体操
     * 2: 22人ならんで大ウェーブショー
     * 3: 芝生にお座り＆のんびり作戦タイム
     * 4: センターサークルぐるぐる行進＆エースのリフティング
     * 5: 向かい合って応援ダンス対決
     */
    _applyHalftimeSet(setIdx) {
      const SETS = [
        { id: 'huddle',      msg: '🔥 みんなで えんじん！「エイ・エイ・オー!!」', syncClock: true,  frontCam: false, ballBounce: false, ballX: 0, ballZ: 0 },
        { id: 'radioTaiso',  msg: '🤸 ぜんいん そろって ラジオたいそう ちゅう！', syncClock: true,  frontCam: true,  camY: 11.2, camZ: 24.5, lookZ: 0.5, ballBounce: false, ballX: 0, ballZ: 7.2 },
        { id: 'stadiumWave', msg: '🌊 22にん ならんで だいウェーブ ショー!!',    syncClock: true,  frontCam: true,  camY: 10.5, camZ: 27.0, lookZ: 0,   ballBounce: true,  ballX: 0, ballZ: 6.2 },
        { id: 'picnicRest',  msg: '☕ しばふに すわって のんびり さくせんタイム！', syncClock: false, frontCam: false, ballBounce: false, ballX: -7.5, ballZ: 3.5 },
        { id: 'circleJog',   msg: '🏃 センターサークルを みんなで ぐるぐる こうしん！', syncClock: true, frontCam: false, ballBounce: false, ballX: 0, ballZ: 0 },
        { id: 'cheerBattle', msg: '👏 むかいあって おうえんダンス たいけつ!!',     syncClock: true,  frontCam: true,  camY: 11.8, camZ: 24.0, lookZ: 0,   ballBounce: true,  ballX: 0, ballZ: 0 }
      ];

      const idx = ((setIdx % SETS.length) + SETS.length) % SETS.length;
      const setInfo = SETS[idx];
      this.halftimeSetIndex = idx;
      this.halftimeSet = setInfo;
      this.halftimeElapsed = 0;

      // 全選手の表示と補助フラグを初期化
      const homeActive = [];
      const awayActive = [];
      this.players.forEach(p => {
        p.ring.visible = false;
        p.marker.visible = false;
        p.dashGauge.group.visible = false;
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
        // セット0：左右でそれぞれぎゅっと円陣を組んで一斉に「エイ・エイ・オー!!」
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
        // セット1：全員カメラ正面を向いて4列に整列＆2人のキャプテンを手本に一斉ラジオ体操！
        const placeRows = (list, sideSign) => {
          const cap = list.find(p => p.role === 'ST') || list[list.length - 1];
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
        // セット2：前後2段の22人アーチにぎゅっと並び、左端から右端へ大ウェーブが連鎖！
        const placeWaveRow = (list, baseZ, rowDelay) => {
          const total = Math.max(1, list.length);
          list.forEach((p, i) => {
            const frac = total > 1 ? (i / (total - 1)) : 0.5;
            const u = (frac - 0.5) * 2; // -1..+1
            const px = u * 8.6;
            const pz = baseZ + (u * u) * 2.2;
            place(p, px, pz, Math.atan2(-px * 0.25, 18 - pz), 'waveJump', { wavePhase: i * 0.14 + rowDelay }, 'happy');
          });
        };
        placeWaveRow(homeActive,  1.2, 0.0);
        placeWaveRow(awayActive, -2.6, 0.25);
      } else if (setInfo.id === 'picnicRest') {
        // セット3：芝生にぺたんと半円座りして、中央に立つキャプテンの作戦会議を聞く！
        const placePicnic = (list, cx, cz, faceSign) => {
          const cap = list.find(p => p.role === 'ST') || list[list.length - 1];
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
        // セット4：20人がセンターサークルをぐるぐる行進＆中央で両チームのエース2人がリフティング！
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
        // セット5：V字フォーメーションで向かい合って応援ダンス対決!!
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

      // カメラを初フレームから心地よく切り替える
      if (setInfo.frontCam) {
        this.camera.position.set(0, setInfo.camY || 11.5, setInfo.camZ || 24.5);
        this._camCurLook.set(0, 1.9, setInfo.lookZ || 0);
      } else {
        this.camera.position.set(0, 13.5, 25);
        this._camCurLook.set(0, 2.0, 0);
      }
      this.camera.lookAt(this._camCurLook);
    }

    /** 各ピリオド間（後半前・延長前半前・延長後半前・PK戦前）の小休止アニメーションをセットアップ */
    _startHalftimeBreak(nextStage = 'secondHalf', forcedSetIdx = null) {
      this.pendingBreakNext = nextStage;
      this.phase = 'halftimeAnim';
      this.phaseTimer = this.halftimeTotalSec;
      this.ball.clearSpecialAura();
      this.specialVfx.clear();
      this.netRip.reset();

      // 6種類のハーフタイム演出セットからランダムに1セット選択（前回と連続重複しない）
      const totalSets = 6;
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

      const sbText = nextStage === 'pk' ? 'NEXT: PK' : (nextStage === 'secondHalf' ? 'HALF TIME' : 'EXTRA TIME');
      this.stadium.updateScoreboard(this.scores.home, this.scores.away, 'BREAK', sbText);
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
    }

    /** 小休止後の開始ボタンタップから次ステージへ遷移 */
    _advanceAfterBreak() {
      const next = this.pendingBreakNext;
      if (next === 'secondHalf') {
        this.period = 'secondHalf';
        this.periodTimeLeft = this.cfg.MATCH.halfDurationSec;
        this._startKickoff('away', false);
        this.sound.setBgm('secondHalf');
        this.sound.sfx('whistle');
        this.sound.say('secondHalf', { priority: 3 });
      } else if (next === 'extra1') {
        this.period = 'extra1';
        this.periodTimeLeft = this.cfg.MATCH.extraHalfDurationSec;
        this._startKickoff('home', false);
        this.sound.setBgm('extra');
        this.sound.sfx('whistle');
      } else if (next === 'extra2') {
        this.period = 'extra2';
        this.periodTimeLeft = this.cfg.MATCH.extraHalfDurationSec;
        this._startKickoff('away', false);
        this.sound.setBgm('extra');
        this.sound.sfx('whistle');
      } else if (next === 'pk') {
        this._startPKShootout();
      }
      this._emitHUD(true);
    }

    _finishMatch(winnerTeam, byPK) {
      this.phase = 'finished';
      this.catchRing.group.visible = false;
      this.goalTapGuide.group.visible = false;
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

    /** 試合中のダイナミック追従カメラ（縦向きFire HD 8で味方・相手ゴール・守備が見やすい角度） */
    _updateMatchCamera(dt) {
      const bx = this.ball.group.position.x;
      const by = this.ball.group.position.y;
      const bz = this.ball.group.position.z;
      const bs = this.ballState;

      // 高空を舞うひっさつ（ギャラクシーメテオ／ミラクルレインボー砲）はやや斜めから視線を上げて美しいアーチ／降下全体を見せる！
      if (bs.mode === 'shot' && bs.isSpecial && (bs.specialId === 'galaxy_meteor' || bs.specialId === 'miracle_rainbow')) {
        const camY = (this.camera.aspect < 0.95 ? 22.0 : 18.5) + by * 0.32;
        const sideShift = bs.specialId === 'miracle_rainbow' ? 11.5 : 8.5;
        this._camTargetPos.set(
          clamp(bx * 0.42 + sideShift, -18, 18),
          camY,
          clamp(bz + 26.5, -14, 66)
        );
        this._camLookAt.set(
          clamp(bx * 0.55, -14, 14),
          Math.max(1.6, by * 0.56),
          clamp(bz * 0.62 + bs.goalZ * 0.38, -this.PITCH.halfL, this.PITCH.halfL)
        );
      } else if (bs.mode === 'shot' && bs.shotTeam === 'away') {
        // 敵シュート飛来時は自ゴール＆ボール（および敵ひっさつの螺旋・虎・爪）が見やすい視点へ素早く寄る
        const pullBack = bs.isSpecial ? 24 : 19;
        const camH = bs.isSpecial ? 17.5 : 13.5;
        this._camTargetPos.set(clamp(bx * 0.55, -14, 14), camH, clamp(bz + pullBack, 26, 62));
        this._camLookAt.set(bx * 0.45, 1.8, Math.min(this.PITCH.halfL, bz + 4));
      } else {
        const isHomeAttack = bs.lastTeam === 'home';
        const lookShiftZ = isHomeAttack ? -8.5 : 3.0;
        const camOffsetZ = isHomeAttack ? 23.5 : 26.5;
        const camY = this.camera.aspect < 0.95 ? 25.5 : 21.5;

        this._camTargetPos.set(
          clamp(bx * 0.62, -16, 16),
          camY,
          clamp(bz + camOffsetZ, -20, 62)
        );
        this._camLookAt.set(
          clamp(bx * 0.45, -14, 14),
          1.1,
          clamp(bz + lookShiftZ, -this.PITCH.halfL, this.PITCH.halfL - 2)
        );
      }

      const smooth = Math.min(1, dt * 4.5);
      this.camera.position.lerp(this._camTargetPos, smooth);
      this._camCurLook.lerp(this._camLookAt, Math.min(1, dt * 6.5));
      this.camera.lookAt(this._camCurLook);
    }

    _formatClock() {
      const sec = Math.ceil(this.periodTimeLeft);
      const m = Math.floor(sec / 60);
      const s = sec % 60;
      return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    }

    _syncScoreboard() {
      this.stadium.updateScoreboard(this.scores.home, this.scores.away, this._formatClock(), null);
    }

    _spawnComicPop(text, wx, wy, wz, type) {
      if (!this.cb.onComicPop) return;
      const proj = Soccer3D.projectWorldToElement(this.camera, wx, wy, wz, this.canvas);
      if (proj && proj.visible) {
        this.cb.onComicPop(text, proj.x, proj.y, type);
      }
    }

    /** HUD 向けスナップショット通知 */
    _emitHUD(force) {
      if (!this.cb.onHUD) return;
      const bs = this.ballState;
      const carrier = bs.mode === 'carried' ? bs.carrier : null;

      let uiMode = 'neutral';
      if (this.phase === 'pkAim' && this.pk.turn === 'home') {
        uiMode = 'pkAim';
      } else if (this.phase === 'pkAim' && this.pk.turn === 'away') {
        uiMode = 'pkEnemyAim';
      } else if (this.phase === 'pkShot' && this.pk.turn === 'away') {
        uiMode = 'catch';
      } else if (this.phase === 'specialClash') {
        uiMode = 'specialClash';
      } else if (this.phase === 'specialClashSave') {
        uiMode = 'specialClashSave';
      } else if (this.phase === 'freeKick') {
        uiMode = this.freeKick.team === 'home' ? 'freeKickHome' : 'freeKickAway';
      } else if (this.phase === 'playing') {
        if (bs.mode === 'shot' && bs.shotTeam === 'away' && !bs.isSpecial && !bs.caughtByTap) {
          uiMode = 'catch';
        } else if (carrier && carrier.team === 'home') {
          uiMode = 'attack';
        } else if (carrier && carrier.team === 'away') {
          uiMode = 'defense';
        }
      }

      const periodLabels = {
        firstHalf: 'ぜんはん',
        secondHalf: 'こうはん',
        extra1: 'えんちょう前',
        extra2: 'えんちょう後',
        pk: 'PKせん'
      };

      this.cb.onHUD({
        force,
        homeScore: this.scores.home,
        awayScore: this.scores.away,
        periodLabel: periodLabels[this.period] || 'しあい',
        clockText: this.period === 'pk' ? 'PK' : this._formatClock(),
        homeTension: this.tension.home,
        awayTension: this.tension.away,
        uiMode,
        phase: this.phase
      });
    }
  }

  SoccerGame.MatchEngine = MatchEngine;
})(window);
