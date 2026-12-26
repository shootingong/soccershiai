/**
 * 11人対11人 3Dサッカー ゲームエンジン（コアモジュール）
 * 主な責務：
 *  - Three.js シーン・22選手（GK＋4-3-3）・ボール物理・カメラ・HUD連携
 *  - タップ操作（パス／地面タップ移動＆長押し1.5倍ダッシュ／ダブルタップ浮き球パス／スライディング／GKキャッチ）
 *  - 後方スライディングによるファウル・イエロー／レッドカード・フリーキック配置（オフサイド防止）
 *  - テンション管理・7種ひっさつシュート発射・ゴール判定（ポスト跳ね返り＆外ネット除外）・2回スローリプレイ
 *
 * 拡張モジュール（MatchEngine.prototype を拡張）：
 *  - js/engine-special.js  : ひっさつシミュレーター／7種専用弾道／20%キーパー対決
 *  - js/engine-pk.js       : 延長後PK戦／試合中ペナルティエリア内ファウルPK
 *  - js/engine-halftime.js : ピリオド遷移／6種のハーフタイム演出セット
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
      this._canvasRect = null;
      this._projVec = new THREE.Vector3();

      // 3Dスタジアム＆天候＆エフェクトプール構築（すべて InstancedMesh 1ドローコール化）
      this.stadium = SoccerGame.MatchAssets.createMatchStadium(this.PITCH);
      this.scene.add(this.stadium.root);

      this.weather = SoccerGame.MatchAssets.createWeatherSystem();
      this.scene.add(this.weather.root);

      this.particles = SoccerGame.MatchAssets.createStarParticlePool(72);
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

      // イエロー／レッドカード提示用の3Dアニメ審判キャラ
      this.referee = SoccerGame.MatchAssets.createRefereeCharacter();
      this.scene.add(this.referee.root);
      this.refereeState = {
        active: false,
        cardMode: null, // 'yellow' | 'red' | 'secondYellow'
        tackler: null,
        pendingSendOff: null,
        elapsed: 0,
        startX: 0,
        startZ: 0,
        targetX: 0,
        targetZ: 0,
        dustTimer: 0,
        cardRaised: false,
        secondCardRaised: false
      };
      this._replayVfxMode = 0;

      // リプレイシステム
      this.replay = new SoccerGame.ReplaySystem(this.players.length);

      // 試合状態
      this.clockTime = 0;
      this.paused = false;
      this.phase = 'title'; // title, simIdle, kickoffWait, playing, freeKick, foulPause, cutin, specialClash, specialClashBreak, specialClashSave, goalPerf, replay1, replay2, halftimeAnim, halftimeReady, pkIntro, pkAim, pkShot, pkResultWait, finished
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
      this.pendingOut = null;
      this.setPiece = { type: 'cornerKick', team: 'home', kicker: null, spotX: 0, spotZ: 0, side: 1, aiTimer: 0 };
      this.cheerCooldown = 0;         // 歓声の連続鳴りすぎ防止クールダウン（秒）
      this._homeInChanceZone = false; // ペナルティエリア付近へ突入した瞬間の歓声エッジ判定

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
      this.homeTactic = 'balance'; // 'balance' (4-3-3) | 'attack' (3-3-4) | 'defense' (5-3-2)
      this.passCombo = { team: null, count: 0, timer: 0 };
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
        lastTouchTeam: 'home',
        // パス・シュート・スロー軌道
        startPos: new THREE.Vector3(),
        goalCrossPos: new THREE.Vector3(),
        endPos: new THREE.Vector3(),
        prevPos: new THREE.Vector3(),
        netRipPos: new THREE.Vector3(),
        t: 0,
        dur: 1,
        speedMult: 1.0,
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
        shotOutcome: 'goal', // goal, save, post, missOut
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
        looseVz: 0,
        loosePickupDelay: 0,
        looseReason: '',
        directShotEligible: false,
        directShotQueued: false,
        directShotPrefKind: null,
        lobVoicePending: false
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
      this.setPieceSimMode = false;      // セットプレー専用シミュレーターモード中か
      this.lastSetPieceSim = { type: 'freeKick', team: 'home', pos: 'center' };
      this.halftimeSetIndex = -1;        // 直前に選ばれたハーフタイム演出セット番号（連続重複回避）
      this.halftimeSet = null;           // 現在実行中のハーフタイム演出セット情報
      this.halftimeElapsed = 0;          // ハーフタイム演出の経過秒数
      this.lastGoalPerfIndex = -1;       // 直前に選ばれたゴールパフォーマンス番号（連続重複回避）
      this.goalPerf = null;              // 現在再生中のゴールパフォーマンス演出状態
      this.lastCountdownSec = 0;         // 残り10秒カウントダウンの直前発火秒数（10〜1）

      // ゴール情報
      this.lastGoal = {
        team: 'home', scorer: null, goalX: 0, goalY: 1.6, goalZ: -44,
        isSpecial: false, specialId: null,
        clawTriggerZ: null, clawTriggeredInReplay: false,
        ripX: 0, ripY: 1.6, ripZ: -46.5, outSign: -1
      };

      // 敵AI制御＆攻撃時オフザボールサポート更新タイマー
      this.enemySlideCooldown = 2.0;
      this.enemyActionCooldown = 1.0;
      this._supportUpdateTimer = 0;
      this._lastSupportAnchor = null;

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
            throwFollowTimer: 0,
            shotFollowTimer: 0,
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
            supportTargetX: isHome ? slot.x : -slot.x,
            supportTargetZ: isHome ? slot.z : -slot.z
          };

          this.players.push(player);
          list.push(player);
        });
      });

      // 22選手間で同一ジオメトリ＆静的マテリアルを共有化し、Fire HD 8 の GPU メモリ・描画負荷を削減
      this._teamOptStats = SoccerGame.MatchAssets.optimizeTeamCharacters(this.players);
    }

    /** キャンバス矩形を resize 時のみ計測キャッシュ（タップ／ポップ毎の強制リフローを排除） */
    _refreshCanvasRect() {
      const r = this.canvas.getBoundingClientRect();
      this._canvasRect = {
        left: r.left,
        top: r.top,
        width: Math.max(1, r.width),
        height: Math.max(1, r.height)
      };
      return this._canvasRect;
    }

    _getCanvasRect() {
      if (!this._canvasRect || this._canvasRect.width <= 1 || this._canvasRect.height <= 1) {
        return this._refreshCanvasRect();
      }
      return this._canvasRect;
    }

    /** キャッシュ済み矩形＆再利用ベクトルによるリフローゼロ・GCゼロの 3D→2D 画面投影 */
    _projectWorld(wx, wy, wz) {
      const rect = this._getCanvasRect();
      this._projVec.set(wx, wy, wz).project(this.camera);
      return {
        x: (this._projVec.x * 0.5 + 0.5) * rect.width,
        y: (-this._projVec.y * 0.5 + 0.5) * rect.height,
        z: this._projVec.z,
        visible: this._projVec.z >= -1 && this._projVec.z <= 1
      };
    }

    resize() {
      const info = this.setup.resize();
      // Fire HD 8 縦向き（aspect ≈ 0.625）でピッチ横幅が広く見えるようFOV調整
      this.camera.fov = info.isPortrait ? 54 : 44;
      this.camera.updateProjectionMatrix();
      this._refreshCanvasRect();
    }

    /** 新規試合スタート */
    startMatch() {
      this.paused = false;
      this.sound.setBgmPaused(false);
      this.sound.stopVoice();
      this.replay.stop();
      this.pendingSpecialShot = null;
      this.lastGroundTap.time = 0;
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
      this.lastCountdownSec = 0;
      this.cheerCooldown = 0;
      this._homeInChanceZone = false;
      this.goalPerf = null;
      this._hideReferee();
      this.sound.setBgmTempo(1.0);
      this.kickoffTeam = 'home';
      this.pendingBreakNext = 'secondHalf';
      this.foulResumePlayer = null;
      this.foulIsPK = false;
      this.pendingOut = null;
      this.setPiece.kicker = null;
      this.specialClash.active = false;
      this.forceSpecialClashMode = null;
      this.forceSpecialShotId = null;
      this.simMode = false;
      this.setPieceSimMode = false;
      this.customSimMode = false;
      this.pk.isMatchPK = false;
      this.pk.goalZ = -this.PITCH.halfL;
      this.goalTapGuide.group.position.set(0, 0, -this.PITCH.halfL);

      // カスタムシミュレーターのプレビューが本編へ影響しないよう標準の見た目・天候を保証
      if (this._restoreDefaultVisuals) this._restoreDefaultVisuals();
      this.customSimMode = false;
      this._resetPassCombo();
      this.setHomeTactic(this.homeTactic, { silent: true });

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
      // キックオフバナーと被らないよう、観客ウェーブ＆大歓声SEのみ発生
      this._triggerCrowdCheer(false, null, { force: true, duration: 2.8 });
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
      this.sound.setBgmTempo(1.0);
      this.sound.setBgm('title');
      this.lastCountdownSec = 0;
      this.goalPerf = null;
      this._hideReferee();
      this.phase = 'title';
      this.replay.stop();
      this.ball.clearSpecialAura();
      this.catchRing.group.visible = false;
      this.goalTapGuide.group.visible = false;
      this.netRip.reset();
      this.specialVfx.clear();
      this._clearMoveTarget();
      this.foulIsPK = false;
      this.pendingOut = null;
      this.setPiece.kicker = null;
      this.specialClash.active = false;
      this.pendingSpecialShot = null;
      this.forceSpecialClashMode = null;
      this.forceSpecialShotId = null;
      this.simMode = false;
      this.setPieceSimMode = false;
      this.customSimMode = false;
      this.pk.isMatchPK = false;
      this.pk.goalZ = -this.PITCH.halfL;
      if (this.cb.onHalftime) this.cb.onHalftime(false);
      if (this.cb.onBannerHide) this.cb.onBannerHide();
      if (this.cb.onCutinHide) this.cb.onCutinHide();
      this._resetPositionsForKickoff('home');
      this.sound.stopVoice();
    }

    /* =====================================================================
       共通ヘルパー（選手状態リセット・音声待機タイマー・リプレイ起動）
       ===================================================================== */

    /** 選手の一時的なプレイ状態とガイド表示を共通初期化 */
    _resetPlayerTransientState(p) {
      p.stunTimer = 0;
      p.throwFollowTimer = 0;
      p.shotFollowTimer = 0;
      p.slideTimer = 0;
      p.chaseCarrier = false;
      p.chaseTimer = 0;
      p.isDashing = false;
      p.ring.visible = false;
      p.marker.visible = false;
      p.dashGauge.group.visible = false;
    }

    /** 実況音声の再生完了待ちタイマーを共通更新し、次フェーズへ進んでよいか返す */
    _tickVoiceWaitPhase(dt) {
      this.phaseTimer -= dt;
      this.phaseMaxWait -= dt;
      const voiceStillPlaying = this.sound.isSpeaking() && this.phaseMaxWait > 0;
      if (this.phaseTimer <= 0 && !voiceStillPlaying) {
        this.voiceDoneDelay -= dt;
      }
      return (this.phaseTimer <= 0 && !voiceStillPlaying && this.voiceDoneDelay <= 0) || this.phaseMaxWait <= 0;
    }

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
    }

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
    }

    _clearMoveTarget() {
      this.moveTarget = null;
      this.dashHold.active = false;
      this.dashHold.pointerId = null;
      this.dashHold.holdTime = 0;
      this.dashHold.exhausted = false;
      this.lastGroundTap.time = 0;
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

    /** 試合の盛り上がりタイミングに合わせて歓声を鳴らし、観客ウェーブ＆応援ポップを発生させる */
    _triggerCrowdCheer(withPop = true, chants = null, opts = {}) {
      const force = Boolean(opts && opts.force);
      if (!force && this.cheerCooldown > 0) return;
      const duration = (opts && opts.duration) || 2.6;
      this.cheerCooldown = force ? 4.2 : 5.5;
      this.sound.sfx('cheer');
      this.stadium.triggerCrowdCheer(duration);
      if (withPop && this.cb.onComicPop) {
        const list = (Array.isArray(chants) && chants.length > 0)
          ? chants
          : ['ワァァァーッ!!', 'イケーッ!!', 'ガンバレー!!', 'オーーッ!!'];
        const txt = list[Math.floor(Math.random() * list.length)];
        const rect = this._getCanvasRect();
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
      this._hideReferee();
      this.ballState.directShotEligible = false;
      this.ballState.directShotQueued = false;
      this.ballState.directShotPrefKind = null;
      this.ballState.lobVoicePending = false;
      this._resetPassCombo();

      const teamList = team === 'home' ? this.homePlayers : this.awayPlayers;
      const kickerCandidate =
        teamList.find(p => p.role === 'ST' && !p.sentOff) ||
        teamList.find(p => !p.isGK && !p.sentOff) ||
        teamList[0];

      this.players.forEach(p => {
        this._resetPlayerTransientState(p);
        p.exprMood = 'normal';
        p.exprTimer = 0;
        SoccerGame.MatchAssets.setCharacterExpression(p.char, 'normal');

        if (p.sentOff) {
          p.char.root.visible = false;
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
        p.supportTargetX = p.x;
        p.supportTargetZ = p.z;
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
      this._supportUpdateTimer = 0;
      this._lastSupportAnchor = null;
      this.replay.clear();
    }

    _startKickoff(team, showBanner = false) {
      this._resetPositionsForKickoff(team);
      this.phase = 'kickoffWait';
      this.phaseTimer = 0.85;
      if (showBanner && this.cb.onBanner) {
        this.cb.onBanner('キックオフ!!', 'さあ、しあい スタート！', 'info', 1.1);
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

      if (this.phase !== 'playing' && this.phase !== 'freeKick' && this.phase !== 'cornerKick' && this.phase !== 'goalKick' && this.phase !== 'throwIn') return;

      // スローイン中：自チームのみ操作受け付け（味方タップ／任意地点タップで両手スローイン、ドリブル不可）
      if (this.phase === 'throwIn') {
        if (this.setPiece.team !== 'home' || !this.setPiece.kicker) return;
        const tiThrower = this.setPiece.kicker;

        // 1. 味方選手タップ → その味方へ向けて両手オーバーヘッドスローイン！
        const candidates = this.homePlayers.filter(p => !p.sentOff && !p.isGK && p !== tiThrower && p.stunTimer <= 0);
        const picked = this._pickPlayerByTap(clientX, clientY, candidates, 74);
        if (picked) {
          this.phase = 'playing';
          this.moveMarker.hide();
          this._executeThrowIn(tiThrower, picked.x, picked.z, picked);
          return;
        }

        // 2. ピッチ内の任意地点タップ → その場所へ向けて弧を描くスローイン！
        const groundPt = this._screenToPitchPoint(clientX, clientY);
        if (groundPt) {
          this.phase = 'playing';
          this.moveMarker.hide();
          this._executeThrowIn(tiThrower, groundPt.x, groundPt.z, null);
        }
        return;
      }

      // コーナーキック中：自チームのみ操作受け付け（味方タップ／ゴール前タップでクロス・パス、ドリブル不可）
      if (this.phase === 'cornerKick') {
        if (this.setPiece.team !== 'home' || !this.setPiece.kicker) return;
        const ckKicker = this.setPiece.kicker;

        // 1. 味方選手タップ → 遠ければ浮き球クロス、近ければショートコーナーパス！
        const candidates = this.homePlayers.filter(p => !p.sentOff && !p.isGK && p !== ckKicker && p.stunTimer <= 0);
        const picked = this._pickPlayerByTap(clientX, clientY, candidates, 72);
        if (picked) {
          this.phase = 'playing';
          this.moveMarker.hide();
          if (dist2D(ckKicker.x, ckKicker.z, picked.x, picked.z) > 13.5) {
            this._executeLobPassToPoint(ckKicker, picked.x, picked.z);
          } else {
            this._executePass(ckKicker, picked);
          }
          return;
        }

        // 2. 相手ゴール付近タップ → ゴール前中央へ狙い澄ました浮き球クロス！
        const hitGoal =
          this._isTapNearGoal(clientX, clientY, -this.PITCH.halfL) ||
          Soccer3D.pickObject(this.camera, clientX, clientY, [this.stadium.northGoal], this.canvas) >= 0;
        if (hitGoal) {
          this.phase = 'playing';
          this.moveMarker.hide();
          this._executeLobPassToPoint(ckKicker, 0, -this.PITCH.halfL + 7.8);
          return;
        }

        // 3. ピッチ上の任意地点タップ → その場所へ浮き球クロス！（1タップで直感的に蹴れる）
        const groundPt = this._screenToPitchPoint(clientX, clientY);
        if (groundPt) {
          this.phase = 'playing';
          this.moveMarker.hide();
          this._executeLobPassToPoint(ckKicker, groundPt.x, groundPt.z);
        }
        return;
      }

      // ゴールキック中：自チームGKのみ操作受け付け（味方タップ／前方タップで大きく蹴り出し、ドリブル不可）
      if (this.phase === 'goalKick') {
        if (this.setPiece.team !== 'home' || !this.setPiece.kicker) return;
        const gkKicker = this.setPiece.kicker;

        // 1. 味方選手タップ → 近ければ地上パス、遠ければ大きく浮き球ゴールキック！
        const candidates = this.homePlayers.filter(p => !p.sentOff && !p.isGK && p !== gkKicker && p.stunTimer <= 0);
        const picked = this._pickPlayerByTap(clientX, clientY, candidates, 72);
        if (picked) {
          this.phase = 'playing';
          this.moveMarker.hide();
          if (dist2D(gkKicker.x, gkKicker.z, picked.x, picked.z) > 19) {
            this._executeLobPassToPoint(gkKicker, picked.x, picked.z);
          } else {
            this._executePass(gkKicker, picked);
          }
          return;
        }

        // 2. 前方ピッチの任意地点タップ → その地点へ高く弧を描くゴールキック！
        const groundPt = this._screenToPitchPoint(clientX, clientY);
        if (groundPt) {
          this.phase = 'playing';
          this.moveMarker.hide();
          const kickZ = Math.min(this.PITCH.halfL - 12, groundPt.z);
          this._executeLobPassToPoint(gkKicker, groundPt.x, kickZ);
        }
        return;
      }

      // フリーキック中：自チームフリーキック操作のみ受け付け（ドリブル不可・必ずキックで再開！）
      if (this.phase === 'freeKick') {
        if (this.freeKick.team !== 'home' || !this.freeKick.kicker) return;
        const fkKicker = this.freeKick.kicker;

        // 1. 相手ゴールタップ → フリーキック直接シュート！
        const hitGoal =
          this._isTapNearGoal(clientX, clientY, -this.PITCH.halfL) ||
          Soccer3D.pickObject(this.camera, clientX, clientY, [this.stadium.northGoal], this.canvas) >= 0;
        if (hitGoal) {
          this.triggerShootButton();
          return;
        }

        // 2. 味方選手タップ → その味方へフリーキックパス！（GKへのパス硬直を防止）
        const candidates = this.homePlayers.filter(p => !p.sentOff && !p.isGK && p !== fkKicker && p.stunTimer <= 0);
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

      // 1. 敵シュート飛来中（ゴールライン手前・枠内のみ）：ボールタップでGKキャッチ！
      if (
        this.ballState.mode === 'shot' &&
        this.ballState.shotTeam === 'away' &&
        !this.ballState.isSpecial &&
        !this.ballState.goalLineChecked &&
        this.ballState.shotOutcome !== 'post' &&
        this.ballState.shotOutcome !== 'missOut'
      ) {
        if (this._isTapNearWorld(clientX, clientY, this.ball.group.position.x, this.ball.group.position.y, this.ball.group.position.z, 96)) {
          this.triggerCatchButton();
          return;
        }
      }

      // 1.5. ゴール前への味方浮き球クロス飛翔中：ゴール・ボール・落下点・受け手タップでダイレクトシュート予約！
      if (
        this.ballState.mode === 'lobPass' &&
        this.ballState.lastTeam === 'home' &&
        this.ballState.directShotEligible
      ) {
        const bs = this.ballState;
        const hitGoal =
          this._isTapNearGoal(clientX, clientY, -this.PITCH.halfL) ||
          Soccer3D.pickObject(this.camera, clientX, clientY, [this.stadium.northGoal], this.canvas) >= 0;
        const hitBall = this._isTapNearWorld(
          clientX, clientY,
          this.ball.group.position.x, this.ball.group.position.y, this.ball.group.position.z,
          105
        );
        const hitSpot = this._isTapNearWorld(clientX, clientY, bs.endPos.x, 0.8, bs.endPos.z, 105);
        const hitReceiver = bs.toPlayer && this._isTapNearWorld(clientX, clientY, bs.toPlayer.x, 1.2, bs.toPlayer.z, 95);
        if (hitGoal || hitBall || hitSpot || hitReceiver) {
          this._queueHomeDirectShot();
          return;
        }
      }

      // 2. 自チーム攻撃中（ボール保持時）：
      //    相手ゴールタップ → シュート / 味方タップ → パス / 地面ダブルタップ → 弧を描く浮き球パス / 地面シングルタップ → 移動（長押しで1.5倍ダッシュ！）
      if (this.ballState.mode === 'carried' && this.ballState.carrier && this.ballState.carrier.team === 'home') {
        // 相手ゴールのタップ判定（Raycaster ＋ 2D矩形ゆとり判定）
        const hitGoal =
          this._isTapNearGoal(clientX, clientY, -this.PITCH.halfL) ||
          Soccer3D.pickObject(this.camera, clientX, clientY, [this.stadium.northGoal], this.canvas) >= 0;

        if (hitGoal) {
          this.triggerShootButton();
          return;
        }

        // 味方選手タップ判定（ボール保持者・GK以外の未退場味方）
        const candidates = this.homePlayers.filter(p => !p.sentOff && !p.isGK && p !== this.ballState.carrier && p.stunTimer <= 0);
        const picked = this._pickPlayerByTap(clientX, clientY, candidates, 68);
        if (picked) {
          this._executePass(this.ballState.carrier, picked);
          return;
        }

        // マルチタッチで別の指がすでに長押しダッシュ中なら上書きしない
        if (this.dashHold.active && this.dashHold.pointerId !== null && pointerId !== null && pointerId !== this.dashHold.pointerId) {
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
            // タッチラインの外側を明確にダブルタップした場合はライン外へ向けて飛ばす（スローイン判定対応）
            const lobX = Math.abs(groundPt.rawX) > this.PITCH.halfW + 0.35
              ? clamp(groundPt.rawX, -this.PITCH.halfW - 2.2, this.PITCH.halfW + 2.2)
              : groundPt.x;
            this._executeLobPassToPoint(this.ballState.carrier, lobX, groundPt.z, Math.abs(lobX) > this.PITCH.halfW);
          } else {
            this.lastGroundTap.time = now;
            this.lastGroundTap.clientX = clientX;
            this.lastGroundTap.clientY = clientY;
            const targetPt = this._resolveMoveTargetFromPitchPoint(groundPt);
            this.moveTarget = targetPt;
            this.moveMarker.show(clamp(targetPt.x, -this.PITCH.halfW + 0.5, this.PITCH.halfW - 0.5), targetPt.z);
            this.tapPulse.trigger(clamp(targetPt.x, -this.PITCH.halfW + 0.5, this.PITCH.halfW - 0.5), targetPt.z, '#fde047');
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
        const targetPt = this._resolveMoveTargetFromPitchPoint(pt);
        this.moveTarget = targetPt;
        this.moveMarker.show(clamp(targetPt.x, -this.PITCH.halfW + 0.5, this.PITCH.halfW - 0.5), targetPt.z);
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

    /** 「シュート！」（または満タン時「ひっさつ！」・ダイレクト・PK）ボタン */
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
      if (this.ballState.mode === 'lobPass' && this.ballState.lastTeam === 'home' && this.ballState.directShotEligible) {
        this._queueHomeDirectShot();
        return;
      }
      if (this.ballState.mode !== 'carried' || !this.ballState.carrier || this.ballState.carrier.team !== 'home') return;
      this._initiateShot(this.ballState.carrier);
    }

    /**
     * 自チーム保持者より前方にいる味方のうち、一番パスが通りやすい相手を1人選出（GK除外）
     * 前方に有効な味方が誰もいない場合は null を返す
     */
    _findBestForwardPassTarget(fromP) {
      if (!fromP || fromP.team !== 'home') return null;
      const mates = this.homePlayers;
      const enemies = this.awayPlayers;
      let best = null;
      let bestScore = -Infinity;

      for (let i = 0; i < mates.length; i++) {
        const m = mates[i];
        if (m.sentOff || m.isGK || m === fromP || m.stunTimer > 0) continue;
        // 自チームは -Z 方向（上ゴール）へ攻めるため、z が 0.8m 以上前方の味方のみ対象
        const fwd = fromP.z - m.z;
        if (fwd < 0.8) continue;
        const d = dist2D(fromP.x, fromP.z, m.x, m.z);
        if (d < 2.5 || d > 48) continue;

        // 実際のリードパス到達点までのパスコース安全度（敵との最短距離）を最優先評価
        const leadX = clamp(m.x, -this.PITCH.halfW + 1.5, this.PITCH.halfW - 1.5);
        const leadZ = clamp(m.z - 1.4, -this.PITCH.halfL + 2, this.PITCH.halfL - 2);
        const laneClear = this._computePassLaneClearance(fromP.x, fromP.z, leadX, leadZ, enemies);
        const laneSafety = clamp(laneClear / 8, 0, 1);

        // 受け手周囲のフリー度（マークが薄い味方を優先）
        let recClear = 10;
        for (let j = 0; j < enemies.length; j++) {
          const e = enemies[j];
          if (e.sentOff || e.isGK || e.stunTimer > 0) continue;
          const ed = dist2D(e.x, e.z, leadX, leadZ);
          if (ed < recClear) recClear = ed;
        }
        const openBonus = clamp(recClear / 6, 0, 1) * 10;
        // 敵がパスラインを塞いでいる相手は強く減点
        const interceptPenalty = laneClear < 2.2 ? -18 : 0;
        const fwdBonus = clamp(fwd / 24, 0, 1) * 8;
        const distPenalty = Math.abs(d - 16) * 0.22;

        const score = laneSafety * 32 + openBonus + fwdBonus + interceptPenalty - distPenalty;
        if (score > bestScore) {
          bestScore = score;
          best = m;
        }
      }
      return best;
    }

    /**
     * 相手ゴールライン付近（センタリング圏内）にいるかを判定
     * ・ペナルティエリア深さ以深のサイド帯（z <= -30 かつ |x| >= 6）
     * ・または相手ゴールライン至近（z <= -35.5）
     */
    _isInCenteringZone(p) {
      if (!p || p.team !== 'home' || p.isGK) return false;
      const oppGoalZ = -this.PITCH.halfL; // -44
      const nearSideByline = p.z <= (oppGoalZ + 14.0) && Math.abs(p.x) >= 6.0;
      const veryNearGoalLine = p.z <= (oppGoalZ + 8.5);
      return nearSideByline || veryNearGoalLine;
    }

    /** 相手ゴールライン付近からゴール前の味方へ鋭い浮き球センタリングを上げる */
    _executeHomeCentering(fromP) {
      if (!fromP) return;
      const oppGoalZ = -this.PITCH.halfL;
      const mates = this.homePlayers;
      const enemies = this.awayPlayers;
      let best = null;
      let bestScore = -Infinity;

      for (let i = 0; i < mates.length; i++) {
        const m = mates[i];
        if (m.sentOff || m.isGK || m === fromP || m.stunTimer > 0) continue;
        const dFrom = dist2D(fromP.x, fromP.z, m.x, m.z);
        if (dFrom < 3.6) continue;
        // ゴール前エリア〜ペナルティエリア付近の味方を強く優先
        const distGoal = Math.abs(m.z - oppGoalZ);
        if (distGoal > 24) continue;
        let minEnemy = 10;
        for (let j = 0; j < enemies.length; j++) {
          const e = enemies[j];
          if (e.sentOff || e.isGK || e.stunTimer > 0) continue;
          const ed = dist2D(e.x, e.z, m.x, m.z);
          if (ed < minEnemy) minEnemy = ed;
        }
        const centerBonus = Math.max(0, 14 - Math.abs(m.x)) * 1.4;
        const boxBonus = Math.max(0, 22 - distGoal) * 1.25;
        const openBonus = clamp(minEnemy / 5, 0, 1) * 10;
        const score = centerBonus + boxBonus + openBonus;
        if (score > bestScore) {
          bestScore = score;
          best = m;
        }
      }

      let tx;
      let tz;
      if (best) {
        tx = clamp(best.x * 0.85, -10.5, 10.5);
        tz = clamp(best.z - 1.1, oppGoalZ + 5.0, oppGoalZ + 13.5);
        // 蹴り手と近すぎる場合は少し中央／逆サイド側へ逃がして綺麗なクロス軌道にする
        if (dist2D(fromP.x, fromP.z, tx, tz) < 4.0) {
          tx = fromP.x >= 0 ? -4.2 : 4.2;
          tz = oppGoalZ + 8.5;
        }
      } else {
        // ゴール前にまだ味方が入りきっていないときはファーポスト付近の危険エリアへ上げる
        tx = fromP.x >= 0 ? -3.4 : 3.4;
        tz = oppGoalZ + 8.8;
      }
      this._executeLobPassToPoint(fromP, tx, tz, false, { isCentering: true });
    }

    /** 「まえにパス」ボタン（ゴールライン付近＝センタリング／コーナー＝クロス／ゴールキック＝ける／スローイン＝なげる／守備＝うばう を統合） */
    triggerPassButton() {
      if (this.paused) return;
      if (this.phase === 'cornerKick' && this.setPiece.team === 'home' && this.setPiece.kicker) {
        this._executeHomeCornerKickAuto();
        return;
      }
      if (this.phase === 'goalKick' && this.setPiece.team === 'home' && this.setPiece.kicker) {
        this._executeHomeGoalKickAuto();
        return;
      }
      if (this.phase === 'throwIn' && this.setPiece.team === 'home' && this.setPiece.kicker) {
        this._executeHomeThrowInAuto();
        return;
      }
      if (this.phase === 'freeKick' && this.freeKick.team === 'home' && this.freeKick.kicker) {
        if (this._isInCenteringZone(this.freeKick.kicker)) {
          this.phase = 'playing';
          this.moveMarker.hide();
          this._executeHomeCentering(this.freeKick.kicker);
          this._emitHUD(true);
          return;
        }
        const target = this._findBestForwardPassTarget(this.freeKick.kicker);
        if (!target) return;
        this.phase = 'playing';
        this.moveMarker.hide();
        this._executePass(this.freeKick.kicker, target);
        this._emitHUD(true);
        return;
      }
      if (this.phase !== 'playing') return;
      if (this.ballState.mode === 'carried' && this.ballState.carrier) {
        if (this.ballState.carrier.team === 'away') {
          this.triggerSlideButton();
          return;
        }
        if (this.ballState.carrier.team === 'home') {
          if (this._isInCenteringZone(this.ballState.carrier)) {
            this._executeHomeCentering(this.ballState.carrier);
            this._emitHUD(true);
            return;
          }
          const target = this._findBestForwardPassTarget(this.ballState.carrier);
          if (!target) return;
          this._executePass(this.ballState.carrier, target);
          this._emitHUD(true);
        }
      }
    }

    /** 敵ボール保持者タップ時：ボールに一番近い味方へスライディング突進指令 */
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
      if (this.ballState.caughtByTap || this.ballState.goalLineChecked) return;
      if (this.ballState.shotOutcome === 'post' || this.ballState.shotOutcome === 'missOut') return;

      this.ballState.caughtByTap = true;
      this.ballState.willScore = false;
      // 遅い通常シュートで早めにタップされた場合は、GKライン到着直前（0.44秒前）の自然なダイブに任せ、
      // 既にダイブ済み・または到着直前（0.55秒以内）なら即座にボール軌道へダイブ先を上書きする
      const homeGK = this.homePlayers[0];
      const dzTotal = Math.abs(this.ballState.goalZ - this.ballState.startPos.z);
      const saveFrac = clamp(1 - 1.65 / Math.max(2.5, dzTotal), 0.55, 0.98);
      const rem = Math.max(0.14, this.ballState.dur * this.ballState.pGoalLine * saveFrac - this.ballState.t);
      if (this.ballState.gkDove || rem <= 0.55) {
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
      }
      this.sound.sfx('catch');
      this._spawnComicPop('キャッチOK!!', this.ball.group.position.x, this.ball.group.position.y + 1.1, this.ball.group.position.z, 'catch');
      this.tapPulse.trigger(this.ball.group.position.x, this.ball.group.position.z, '#4ade80');
    }

    /** リプレイ／ゴールパフォーマンスのスキップ */
    skipReplay() {
      if (this.paused) return;
      if (this.phase === 'goalPerf' || this.phase === 'replay1' || this.phase === 'replay2') {
        this.replay.stop();
        this.specialVfx.clear();
        if (this.cb.onReplayState) this.cb.onReplayState(false, 0);
        if (this.cb.onBannerHide) this.cb.onBannerHide();
        this._resumeAfterGoal();
      }
    }

    /* =====================================================================
       タップ投影ヘルパー（リフローゼロ・2D投影優先で子供向けに優しく高速反応）
       ===================================================================== */
    _isTapNearWorld(clientX, clientY, wx, wy, wz, maxPx) {
      const p = this._projectWorld(wx, wy, wz);
      if (!p || !p.visible) return false;
      const rect = this._getCanvasRect();
      const tx = clientX - rect.left;
      const ty = clientY - rect.top;
      return Math.hypot(p.x - tx, p.y - ty) <= maxPx;
    }

    _isTapNearGoal(clientX, clientY, goalZ) {
      const left = this._projectWorld(-this.PITCH.goalWidth * 0.62, 1.8, goalZ);
      const right = this._projectWorld(this.PITCH.goalWidth * 0.62, 1.8, goalZ);
      const top = this._projectWorld(0, this.PITCH.goalHeight + 1.0, goalZ);
      const bot = this._projectWorld(0, 0, goalZ);
      if (!left || !right || !top || !bot || (!top.visible && !bot.visible) || (!left.visible && !right.visible)) return false;
      const rect = this._getCanvasRect();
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
      const rect = this._getCanvasRect();
      this._tapNdc.set(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1
      );
      this._tapRay.setFromCamera(this._tapNdc, this.camera);
      if (!this._tapRay.ray.intersectPlane(this._groundPlane, this._tapHit)) {
        return null;
      }
      // 大きく空方向を向いている異常値を除外しつつピッチ内座標と生座標を返す
      if (!isFinite(this._tapHit.x) || !isFinite(this._tapHit.z)) return null;
      return {
        x: clamp(this._tapHit.x, -this.PITCH.halfW + 2.0, this.PITCH.halfW - 2.0),
        z: clamp(this._tapHit.z, -this.PITCH.halfL + 3.2, this.PITCH.halfL - 2.2),
        rawX: this._tapHit.x,
        rawZ: this._tapHit.z
      };
    }

    /** 意図的にタッチライン外側をタップした場合のみライン外への移動を許可し、ピッチ内タップは安全に内側へ収める */
    _resolveMoveTargetFromPitchPoint(pt) {
      const outsideTouchline = Math.abs(pt.rawX) > this.PITCH.halfW + 0.35 && Math.abs(pt.rawZ) < this.PITCH.halfL - 1.5;
      if (outsideTouchline) {
        return {
          x: (pt.rawX >= 0 ? 1 : -1) * (this.PITCH.halfW + 1.8),
          z: pt.z,
          allowTouchOut: true
        };
      }
      return { x: pt.x, z: pt.z, allowTouchOut: false };
    }

    _pickPlayerByTap(clientX, clientY, candidates, maxPx) {
      if (!candidates.length) return null;
      // 2D画面投影距離を最優先（全候補への高負荷3Dレイキャスト＆毎回のDOM計測を完全回避！）
      const rect = this._getCanvasRect();
      const tx = clientX - rect.left;
      const ty = clientY - rect.top;
      let best = null;
      let bestDist = maxPx;
      let bestDepth = Infinity;
      for (let i = 0; i < candidates.length; i++) {
        const p = candidates[i];
        const proj = this._projectWorld(p.x, 1.15, p.z);
        if (!proj.visible) continue;
        const d = Math.hypot(proj.x - tx, proj.y - ty);
        if (d < bestDist - 8 || (Math.abs(d - bestDist) <= 8 && proj.z < bestDepth)) {
          bestDist = d;
          bestDepth = proj.z;
          best = p;
        }
      }
      return best;
    }

    /* =====================================================================
       パス・スライディング・シュート・テンションのコアロジック
       ===================================================================== */

    /** 現在の自チーム作戦定義（バランス 4-3-3／せめる 3-3-4／まもる 5-3-2）を返す */
    getHomeTacticDef() {
      const map = this.cfg.FORMATIONS;
      if (!map) return { id: 'balance', label: 'バランス', code: '4-3-3', icon: '⚖️', lineShiftZ: 0, supportFwdBonus: 0, defShadowCount: 3 };
      return map[this.homeTactic] || map.balance;
    }

    /** かんたん作戦（フォーメーション3種）を切り替え、自チーム11人の基準位置＆AI役割を即時反映 */
    setHomeTactic(tacticId, opts = {}) {
      const map = this.cfg.FORMATIONS;
      if (!map) return this.homeTactic;
      const def = map[tacticId] || map.balance;
      const changed = this.homeTactic !== def.id;
      this.homeTactic = def.id;

      if (Array.isArray(def.slots) && this.homePlayers.length) {
        for (let i = 0; i < this.homePlayers.length; i++) {
          const p = this.homePlayers[i];
          const s = def.slots[i];
          if (!p || !s) continue;
          p.role = s.role;
          p.homeX = s.x;
          p.homeZ = s.z;
        }
      }
      this._supportUpdateTimer = 0;

      if (!opts.silent) {
        this.sound.sfx('tactic');
        if (changed && (this.phase === 'playing' || this.phase === 'freeKick' || this.phase === 'cornerKick' || this.phase === 'goalKick' || this.phase === 'throwIn')) {
          const rect = this._getCanvasRect();
          if (this.cb.onComicPop) {
            this.cb.onComicPop(`${def.icon} ${def.label} ${def.code}!!`, rect.width * 0.5, 200, 'steal');
          }
        }
      }
      this._emitHUD(true);
      return this.homeTactic;
    }

    /** 試合中ワンタップで作戦を順番切替（バランス → せめる → まもる） */
    cycleHomeTactic() {
      const order = ['balance', 'attack', 'defense'];
      const curIdx = order.indexOf(this.homeTactic);
      const nextId = order[(curIdx + 1) % order.length];
      return this.setHomeTactic(nextId);
    }

    /** パスコンボをリセット */
    _resetPassCombo() {
      if (!this.passCombo) {
        this.passCombo = { team: null, count: 0, timer: 0 };
        return;
      }
      this.passCombo.team = null;
      this.passCombo.count = 0;
      this.passCombo.timer = 0;
    }

    /** パス／ロブパス成功時のパスコンボ更新＆テンションボーナス・演出・実況 */
    _onPassCompleted(team, receiver, isGroundPass = true) {
      if (!team || !receiver) return;
      const pcCfg = this.cfg.PASS_COMBO || {
        triggerCount: 3, maxBonusCount: 5, timeoutSec: 7.5, bonusAtTrigger: 8, bonusPerExtra: 6
      };
      if (this.passCombo.team === team) {
        this.passCombo.count += 1;
      } else {
        this.passCombo.team = team;
        this.passCombo.count = 1;
      }
      this.passCombo.timer = pcCfg.timeoutSec;

      const count = this.passCombo.count;
      let gain = this.cfg.TENSION.onPassComplete || 3;
      let isComboTrigger = false;
      if (count === pcCfg.triggerCount) {
        gain += pcCfg.bonusAtTrigger;
        isComboTrigger = true;
      } else if (count > pcCfg.triggerCount && count <= pcCfg.maxBonusCount) {
        gain += pcCfg.bonusPerExtra;
        isComboTrigger = true;
      }

      this._addTension(team, gain, { reason: isComboTrigger ? 'combo' : 'pass' });

      if (team === 'home') {
        if (count === 2) {
          this.sound.sfx('combo', 2);
          if (isGroundPass) this.sound.say('pass', { priority: 1 });
        } else if (count === pcCfg.triggerCount) {
          this.sound.sfx('combo', 3);
          this.particles.spawnBurst(receiver.x, 1.5, receiver.z, 22);
          this._spawnComicPop(`🔥 ${count}コンボパス!!`, receiver.x, 2.25, receiver.z, 'special');
          this._triggerCrowdCheer(true, ['ナイスパス!!', 'スゴイッ!!', 'ワァァァーッ!!']);
          this.sound.say('passCombo', { priority: 2 });
        } else if (count > pcCfg.triggerCount) {
          this.sound.sfx('combo', count);
          this.particles.spawnBurst(receiver.x, 1.5, receiver.z, 26);
          this._spawnComicPop(`🔥 ${count}コンボパス!!`, receiver.x, 2.25, receiver.z, 'special');
          if (count === pcCfg.maxBonusCount) {
            this._triggerCrowdCheer(true, ['スゴイッ!!', 'ワァァァーッ!!']);
          }
          if (isGroundPass) this.sound.say('pass', { priority: 1 });
        } else if (isGroundPass) {
          // インターセプト・トラップミスされずに味方へ確実に通ったタイミングで初めて「ナイスパス！」実況を鳴らす
          this.sound.say('pass', { priority: 1 });
        }
      }
      this._emitHUD(true);
    }

    /** 点差に応じたテンション獲得倍率を算出（負けている側ほど1回の好プレーで大きく溜まる） */
    _getTensionScoreMultiplier(team) {
      if (this.simMode || this.setPieceSimMode || this.period === 'pk') return 1.0;
      const m = this.cfg.TENSION.scoreDiffMult;
      if (!m) return 1.0;
      const other = team === 'home' ? 'away' : 'home';
      const diff = this.scores[team] - this.scores[other];
      if (diff <= -2) return m.behind2Plus;
      if (diff === -1) return m.behind1;
      if (diff === 0) return m.tied;
      if (diff === 1) return team === 'away' ? m.ahead1Away : m.ahead1Home;
      return team === 'away' ? m.ahead2PlusAway : m.ahead2PlusHome;
    }

    /** 劣勢ブースト段階（0:通常 / 1:1点ビハインド / 2:2点以上ビハインド） */
    _getComebackLevel(team) {
      if (this.simMode || this.setPieceSimMode || this.period === 'pk') return 0;
      const other = team === 'home' ? 'away' : 'home';
      const diff = this.scores[team] - this.scores[other];
      if (diff <= -2) return 2;
      if (diff === -1) return 1;
      return 0;
    }

    _addTension(team, amount, opts = {}) {
      if (this.period === 'pk' || !amount || amount <= 0) return 0;
      const reason = (opts && opts.reason) || 'action';
      const isTick = reason === 'tick';
      const mult = isTick ? 1.0 : this._getTensionScoreMultiplier(team);
      const prev = this.tension[team];
      this.tension[team] = clamp(prev + amount * mult, 0, this.cfg.TENSION.max);
      const gained = this.tension[team] - prev;

      if (!isTick && gained >= 0.8 && this.cb.onTensionGain) {
        this.cb.onTensionGain({
          team,
          amount: Math.max(1, Math.round(gained)),
          reason,
          boosted: mult > 1.05,
          total: this.tension[team]
        });
      }

      if (team === 'home' && prev < 100 && this.tension.home >= 100 && !this.tensionNotifiedFull) {
        this.tensionNotifiedFull = true;
        this.sound.sfx('tensionFull');
        this.sound.say('tensionFullHome', { priority: 2 });
        this._spawnComicPop('テンションMAX!!', 0, 2.2, this.ball.group.position.z, 'special');
        this._triggerCrowdCheer(true, ['キターッ!!', 'ワァァァーッ!!']);
      }
      return gained;
    }

    /** 始点→終点のパスコース上で最も近い有効な相手フィールド選手までの距離（m）を算出 */
    _computePassLaneClearance(fromX, fromZ, toX, toZ, enemies) {
      let minDist = 12;
      const vx = toX - fromX;
      const vz = toZ - fromZ;
      const lenSq = vx * vx + vz * vz;
      if (lenSq < 0.01) return 0;
      for (let i = 0; i < enemies.length; i++) {
        const e = enemies[i];
        if (e.sentOff || e.isGK || e.stunTimer > 0) continue;
        const t = clamp(((e.x - fromX) * vx + (e.z - fromZ) * vz) / lenSq, 0.08, 0.96);
        const px = fromX + vx * t;
        const pz = fromZ + vz * t;
        const d = dist2D(e.x, e.z, px, pz);
        if (d < minDist) minDist = d;
      }
      return minDist;
    }

    _evaluatePassSafety(fromP, toP) {
      const enemies = fromP.team === 'home' ? this.awayPlayers : this.homePlayers;
      const minDist = this._computePassLaneClearance(fromP.x, fromP.z, toP.x, toP.z, enemies);
      return clamp(minDist / 8, 0, 1);
    }

    /** 通常パス・通常シュート用のランダム速度倍率（0.5〜1.0倍）を抽選 */
    _rollNormalBallSpeedMult() {
      const minR = this.cfg.SPEED.randomSpeedMin || 0.5;
      const maxR = this.cfg.SPEED.randomSpeedMax || 1.0;
      return minR + Math.random() * Math.max(0, maxR - minR);
    }

    _executePass(fromP, toP) {
      this._clearMoveTarget();
      const dist = dist2D(fromP.x, fromP.z, toP.x, toP.z);
      const speedMult = this._rollNormalBallSpeedMult();
      const baseDur = clamp(dist / this.cfg.SPEED.passSpeed, 0.24, 1.35);
      const dur = baseDur / speedMult;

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
      bs.lastTouchTeam = fromP.team;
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
      bs.speedMult = speedMult;
      bs.arcH = clamp(dist * 0.06, 0.2, 1.8);
      bs.directShotEligible = false;
      bs.directShotQueued = false;
      bs.directShotPrefKind = null;
      bs.lobVoicePending = false;

      this.sound.sfx('pass');
      if (fromP.team === 'home') {
        this.tapPulse.trigger(toP.x, toP.z, '#38bdf8');
        // 「ナイスパス！」実況は蹴った直後ではなく、奪われずに味方へ通った _onPassCompleted 時のみ再生する
      }
    }

    /**
     * 地面ダブルタップ（またはフリーキック・センタリング）で指定地点へ高く弧を描く浮き球ロブパスを出す
     */
    _executeLobPassToPoint(fromP, tx, tz, allowOutX = false, opts = {}) {
      this._clearMoveTarget();
      const isCentering = Boolean(opts && opts.isCentering);
      const targetX = allowOutX
        ? clamp(tx, -this.PITCH.halfW - 2.2, this.PITCH.halfW + 2.2)
        : clamp(tx, -this.PITCH.halfW + 1.8, this.PITCH.halfW - 1.8);
      const targetZ = clamp(tz, -this.PITCH.halfL + 2.5, this.PITCH.halfL - 2.5);
      const dist = Math.max(2.5, dist2D(fromP.x, fromP.z, targetX, targetZ));
      const dur = isCentering
        ? clamp(0.54 + dist / 18.0, 0.58, 1.48)
        : clamp(0.56 + dist / 15.5, 0.58, 1.85);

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
      bs.lastTouchTeam = fromP.team;
      bs.startPos.set(fromP.x, this.ball.radius, fromP.z);
      bs.endPos.set(targetX, this.ball.radius, targetZ);
      bs.t = 0;
      bs.dur = dur;
      bs.speedMult = 1.0;
      // 敵の頭上を越える大きくきれいな弧（センタリング時はやや鋭いクロス弾道）
      bs.arcH = isCentering
        ? clamp(2.4 + dist * 0.13, 2.8, 5.8)
        : clamp(2.8 + dist * 0.16, 3.2, 8.2);

      // 相手ペナルティエリア付近へ飛ぶ浮き球クロスなら、ダイレクトヘディング／ボレー対象にする
      const oppGoalZ = fromP.team === 'home' ? -this.PITCH.halfL : this.PITCH.halfL;
      const distToOppGoal = Math.abs(targetZ - oppGoalZ);
      const inBoxZone = !allowOutX &&
        distToOppGoal <= (this.PITCH.penaltyD + 3.5) &&
        Math.abs(targetX) <= (this.PITCH.penaltyW / 2 + 2.5);
      bs.directShotEligible = Boolean(inBoxZone && receiver);
      bs.directShotQueued = false;
      bs.directShotPrefKind = bs.directShotEligible ? (Math.random() < 0.55 ? 'header' : 'volley') : null;
      bs.lobVoicePending = false;
      if (bs.directShotEligible && fromP.team === 'away') {
        // 敵チームのゴール前クロスは設定確率（45%）でダイレクト空中シュートを狙う
        bs.directShotQueued = Math.random() < (this.cfg.DEFENSE.enemyDirectShotChance || 0.45);
      }

      this.moveMarker.show(targetX, targetZ);
      this.tapPulse.trigger(targetX, targetZ, bs.directShotEligible && fromP.team === 'home' ? '#fde047' : '#38bdf8');
      this.sound.sfx('lobPass');
      if (fromP.team === 'home') {
        const isCornerArea = Math.abs(fromP.x) > this.PITCH.halfW - 3.2 && Math.abs(fromP.z) > this.PITCH.halfL - 3.2;
        const popLabel = fromP.isGK
          ? 'ゴールキック!!'
          : (isCentering ? 'センタリング!!' : (isCornerArea ? 'ナイスクロス!!' : 'フワッとパス!!'));
        this._spawnComicPop(popLabel, fromP.x, 1.9, fromP.z, isCentering ? 'special' : 'steal');
        if (isCentering) {
          this.sound.say('centering', { priority: 2 });
        } else if (!fromP.isGK && !isCornerArea) {
          // 蹴った瞬間ではなく、頭上を越えてふわっと浮き上がったのを確認してから実況を鳴らす
          bs.lobVoicePending = true;
        }
        if (bs.directShotEligible) {
          this._emitHUD(true);
        }
      }
    }

    /** ゴール前の浮き球クロス飛翔中：ダイレクトヘディング／ボレー（満タン時は空中ひっさつ）を予約 */
    _queueHomeDirectShot() {
      const bs = this.ballState;
      if (bs.mode !== 'lobPass' || bs.lastTeam !== 'home' || !bs.directShotEligible || bs.directShotQueued) return;
      bs.directShotQueued = true;
      this.sound.sfx('directReady');
      const tgt = bs.toPlayer || { x: bs.endPos.x, z: bs.endPos.z };
      this.tapPulse.trigger(bs.endPos.x, bs.endPos.z, '#4ade80');
      const isFull = this.tension.home >= this.cfg.TENSION.max;
      this._spawnComicPop(isFull ? 'くうちゅう ひっさつ!!' : 'ねらった!!', tgt.x, 2.35, tgt.z, isFull ? 'special' : 'steal');
      this._emitHUD(true);
    }

    /** 浮き球クロスを空中で直接叩き込むジャンピングヘディング／ボレー（テンション満タン時は空中ひっさつ！） */
    _executeDirectAerialShot(striker, bx, by, bz, forcedKind = null) {
      const bs = this.ballState;
      bs.directShotEligible = false;
      bs.directShotQueued = false;
      bs.directShotPrefKind = null;
      this.moveMarker.hide();

      // ボール落下点へ向けて踏み込みジャンプ（最大1.6mの自然な飛び込み）
      const dx = bx - striker.x;
      const dz = bz - striker.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.35) {
        const step = Math.min(d, 1.6);
        striker.x = clamp(striker.x + (dx / d) * step, -this.PITCH.halfW + 1.8, this.PITCH.halfW - 1.8);
        striker.z = clamp(striker.z + (dz / d) * step, -this.PITCH.halfL + 2.2, this.PITCH.halfL - 2.2);
        striker.char.root.position.set(striker.x, 0, striker.z);
      }

      const aerialKind = forcedKind || (by >= 1.65 ? 'header' : 'volley');
      const contactY = aerialKind === 'header'
        ? clamp(by, 1.80, 2.35)
        : clamp(by, 1.05, 1.55);

      const targetGoalZ = striker.team === 'home' ? -this.PITCH.halfL : this.PITCH.halfL;
      striker.rotY = Math.atan2(0 - striker.x, targetGoalZ - striker.z);
      striker.char.root.rotation.y = striker.rotY;

      // 空中ミートの衝撃パーティクル＆衝撃波リング
      this.particles.spawnBurst(striker.x, contactY, striker.z, 24);
      this._tmpVec.set(0 - striker.x, 0, targetGoalZ - striker.z);
      if (this._tmpVec.lengthSq() < 0.001) this._tmpVec.set(0, 0, targetGoalZ < 0 ? -1 : 1);
      this._tmpVec.normalize();
      this.shockwaves.spawn(
        new THREE.Vector3(striker.x, contactY, striker.z),
        this._tmpVec,
        striker.team === 'home' ? '#fde047' : '#f87171'
      );

      if (striker.team === 'home') {
        this._triggerCrowdCheer(true, ['オーーッ!!', 'スゴイッ!!', 'イケーッ!!']);
      }
      this._initiateShot(striker, { aerialKind, startY: contactY });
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
        aiTimer: team === 'away' ? 2.15 : 0
      };

      this.phase = 'freeKick';
      this.moveMarker.show(spotX, spotZ);
      this.tapPulse.trigger(spotX, spotZ, team === 'home' ? '#fde047' : '#ef4444');
      this.goalTapGuide.group.visible = (team === 'home');

      this._spawnComicPop('フリーキック!!', spotX, 2.2, spotZ, team === 'home' ? 'special' : 'danger');
      this.sound.say(team === 'home' ? 'freeKick' : 'freeKickAway', { priority: 2, queueAfterCurrent: true });
      if (team === 'home' && spotZ < -10) {
        this._triggerCrowdCheer(true, ['チャンスだー!!', 'イケーッ!!', 'ガンバレー!!']);
      }
      this._emitHUD(true);
    }

    /**
     * トラップミス（5%）：ボールが足元から弾んでこぼれる演出＆ルーズボール化
     * 最終タッチチームを記録しておき、そのままゴールラインを割った際のコーナーキック／ゴールキック判定へ繋げる
     */
    _triggerTrapMiss(player, bx, bz, passDirX, passDirZ) {
      this._clearMoveTarget();
      const bs = this.ballState;
      player.stunTimer = 0.62;
      player.slideTimer = 0;
      player.chaseCarrier = false;
      player.char.playAction('bump', { loop: false, dur: 0.44 });
      this._setPlayerMood(player, 'shock', 1.5);

      // パス進行方向ベースにランダムなブレを加えてボールをこぼす
      let ux = passDirX;
      let uz = passDirZ;
      const len = Math.hypot(ux, uz);
      if (len > 0.05) {
        ux /= len;
        uz /= len;
      } else {
        ux = Math.sin(player.rotY);
        uz = Math.cos(player.rotY);
      }
      const jitter = (Math.random() - 0.5) * 0.84;
      const cosJ = Math.cos(jitter);
      const sinJ = Math.sin(jitter);
      const dirX = ux * cosJ - uz * sinJ;
      const dirZ = ux * sinJ + uz * cosJ;
      const spillSpeed = 6.6 + Math.random() * 3.0;

      bs.mode = 'loose';
      bs.carrier = null;
      bs.lastTeam = player.team;
      bs.lastTouchTeam = player.team;
      bs.looseVx = dirX * spillSpeed;
      bs.looseVy = 2.4 + Math.random() * 1.4;
      bs.looseVz = dirZ * spillSpeed;
      bs.loosePickupDelay = 0.22;
      bs.looseReason = 'trapMiss';
      bs.directShotEligible = false;
      bs.directShotQueued = false;
      bs.directShotPrefKind = null;
      this._resetPassCombo();

      this.ball.setPosition(bx, Math.max(this.ball.radius, 0.45), bz);
      this.particles.spawnBurst(bx, 0.85, bz, 12);
      this.dustPool.spawn(player.x, 0, player.z, 5);
      this.sound.sfx('trapMiss');
      this._spawnComicPop('トラップミス!!', bx, 1.9, bz, player.team === 'home' ? 'danger' : 'steal');
      this.sound.say('trapMiss', { priority: 2, queueAfterCurrent: true });
    }

    /** ゴールライン割れ／タッチライン割れ／外ネット当たりの一時停止フェーズ（実況終了を待って各セットプレーへ遷移） */
    _startOutPause(type, team, side, reason = 'out', spotZ = 0) {
      this._clearMoveTarget();
      this.ball.clearSpecialAura();
      this.specialVfx.clear();
      this.catchRing.group.visible = false;
      this.goalTapGuide.group.visible = false;

      const bs = this.ballState;
      bs.mode = 'carried';
      bs.carrier = null;
      bs.lastTeam = team;
      bs.looseVx = 0;
      bs.looseVy = 0;
      bs.looseVz = 0;
      bs.directShotEligible = false;
      bs.directShotQueued = false;
      bs.directShotPrefKind = null;
      this._resetPassCombo();

      this.pendingOut = {
        type,
        team,
        side: side >= 0 ? 1 : -1,
        reason,
        spotZ: clamp(spotZ || 0, -this.PITCH.halfL + 4.5, this.PITCH.halfL - 4.5)
      };
      this.phase = 'outPause';
      this.phaseTimer = reason === 'shotMiss' ? 1.25 : 1.05;
      this.phaseMaxWait = 10.5;
      this.voiceDoneDelay = 0.22;

      this.sound.sfx('whistle');
      if (this.cb.onBanner) {
        if (type === 'cornerKick') {
          this.cb.onBanner(
            '🚩 コーナーキック！',
            team === 'home' ? 'キミの コーナーキック！ チャンス！' : 'ライバルの コーナーキック！ ゴールまえを まもろう！',
            team === 'home' ? 'home' : 'away',
            1.6
          );
        } else if (type === 'throwIn') {
          this.cb.onBanner(
            '🙌 スローイン！',
            team === 'home' ? 'キミの スローインから さいかい！' : 'ライバルの スローイン！ パスを けいかい！',
            team === 'home' ? 'home' : 'away',
            1.6
          );
        } else {
          this.cb.onBanner(
            '🥅 ゴールキック！',
            team === 'home' ? 'キミの ゴールキックから さいかい！' : 'ライバルの ゴールキックで さいかい！',
            'info',
            1.6
          );
        }
      }
      this._emitHUD(true);
    }

    /** コーナーキックのセットアップ（キッカー・ゴール前ボックス陣形を整え、キックで再開） */
    _setupCornerKick(team, side) {
      this._clearMoveTarget();
      this.ball.clearSpecialAura();
      this.specialVfx.clear();
      this.catchRing.group.visible = false;

      const cSide = side >= 0 ? 1 : -1;
      const targetGoalZ = team === 'home' ? -this.PITCH.halfL : this.PITCH.halfL;
      const outSign = targetGoalZ < 0 ? -1 : 1; // 北ゴール:-1, 南ゴール:+1
      const inSign = -outSign;
      const spotX = cSide * (this.PITCH.halfW - 1.15);
      const spotZ = targetGoalZ + inSign * 1.15;

      // 全選手の待機・状態リセット
      this.players.forEach(p => this._resetPlayerTransientState(p));

      const attackTeam = (team === 'home' ? this.homePlayers : this.awayPlayers).filter(p => !p.sentOff);
      const defendTeam = (team === 'home' ? this.awayPlayers : this.homePlayers).filter(p => !p.sentOff);
      const attackField = attackTeam.filter(p => !p.isGK);

      // コーナーキッカー選出（右コーナーはRW、左コーナーはLWを優先）
      const preferRole = cSide >= 0 ? 'RW' : 'LW';
      const kicker = attackField.find(p => p.role === preferRole)
        || attackField.find(p => p.role === 'CM' || p.role === 'RCM' || p.role === 'LCM')
        || attackField[0]
        || attackTeam[0];

      // キッカーをコーナーボールの斜め後ろへ構えさせる
      kicker.x = clamp(spotX + cSide * 0.55, -this.PITCH.halfW + 0.35, this.PITCH.halfW - 0.35);
      kicker.z = clamp(spotZ + outSign * 0.55, -this.PITCH.halfL + 0.35, this.PITCH.halfL - 0.35);
      kicker.rotY = Math.atan2(0 - kicker.x, (targetGoalZ + inSign * 8.5) - kicker.z);
      kicker.char.root.position.set(kicker.x, 0, kicker.z);
      kicker.char.root.rotation.set(0, kicker.rotY, 0);
      kicker.char.playAction('idle', { loop: true });
      this._setPlayerMood(kicker, 'shoot', 2.0);

      // 攻撃側GKは自陣ゴール前へ待機
      const attGK = attackTeam.find(p => p.isGK);
      if (attGK) {
        attGK.x = 0;
        attGK.z = -targetGoalZ - inSign * 2.2;
        attGK.rotY = Math.atan2(spotX - attGK.x, spotZ - attGK.z);
        attGK.char.root.position.set(attGK.x, 0, attGK.z);
        attGK.char.root.rotation.set(0, attGK.rotY, 0);
        attGK.char.playAction('idle', { loop: true });
      }

      // 攻撃側味方：ゴール前ボックス内に4人＋ショートコーナー1人＋ペナルティ外2人＋後方カバー2人
      const roleOrder = (r) => (r === 'ST' ? 0 : (r === 'LW' || r === 'RW' ? 1 : (r === 'CM' || r === 'LCM' || r === 'RCM' ? 2 : 3)));
      const mates = attackField.filter(p => p !== kicker).sort((a, b) => roleOrder(a.role) - roleOrder(b.role));
      const attSlots = [
        { x: -1.2 * cSide, dist: 6.8 },  // ゴール前中央
        { x:  4.5 * cSide, dist: 7.4 },  // ニアポスト付近
        { x: -5.8 * cSide, dist: 9.2 },  // ファーポスト付近
        { x:  1.4 * cSide, dist: 11.4 }, // ペナルティスポット付近
        { x: 18.8 * cSide, dist: 6.4 },  // ショートコーナー受け手
        { x: -7.5 * cSide, dist: 17.0 }, // こぼれ球狙い1
        { x:  8.5 * cSide, dist: 16.5 }, // こぼれ球狙い2
        { x: -10.0,        dist: 34.0 }, // カウンター警戒DF1
        { x:  10.0,        dist: 34.0 }  // カウンター警戒DF2
      ];
      mates.forEach((m, idx) => {
        const s = attSlots[idx % attSlots.length];
        m.x = clamp(s.x, -this.PITCH.halfW + 2.2, this.PITCH.halfW - 2.2);
        m.z = clamp(targetGoalZ + inSign * s.dist, -this.PITCH.halfL + 3.0, this.PITCH.halfL - 3.0);
        m.rotY = Math.atan2(spotX - m.x, spotZ - m.z);
        m.char.root.position.set(m.x, 0, m.z);
        m.char.root.rotation.set(0, m.rotY, 0);
        m.char.playAction('idle', { loop: true });
      });

      // 守備側：GKはゴール正面ややコーナー寄り、DF5人はボックス内マーク（コーナーから9.5m以上離す）
      const defGK = defendTeam.find(p => p.isGK);
      if (defGK) {
        defGK.x = cSide * 1.4;
        defGK.z = targetGoalZ + inSign * 1.9;
        defGK.rotY = Math.atan2(spotX - defGK.x, spotZ - defGK.z);
        defGK.char.root.position.set(defGK.x, 0, defGK.z);
        defGK.char.root.rotation.set(0, defGK.rotY, 0);
        defGK.char.playAction('idle', { loop: true });
      }
      const defField = defendTeam.filter(p => !p.isGK);
      const defSlots = [
        { x:  5.8 * cSide, dist: 5.0 },
        { x:  1.2 * cSide, dist: 5.2 },
        { x: -3.8 * cSide, dist: 6.4 },
        { x:  3.6 * cSide, dist: 10.0 },
        { x: -6.8 * cSide, dist: 11.6 },
        { x: 11.5 * cSide, dist: 12.2 },
        { x:  0.0,         dist: 15.8 },
        { x: -10.5 * cSide, dist: 18.0 },
        { x:  6.5 * cSide, dist: 28.0 },
        { x: -4.0 * cSide, dist: 40.0 }
      ];
      defField.forEach((d, idx) => {
        const s = defSlots[idx % defSlots.length];
        let dx = clamp(s.x, -this.PITCH.halfW + 2.2, this.PITCH.halfW - 2.2);
        let dz = clamp(targetGoalZ + inSign * s.dist, -this.PITCH.halfL + 3.0, this.PITCH.halfL - 3.0);
        // コーナー地点から最低9.5mは離す
        if (dist2D(dx, dz, spotX, spotZ) < 9.5) {
          dx = clamp(dx - cSide * 5.0, -this.PITCH.halfW + 2.2, this.PITCH.halfW - 2.2);
          dz = clamp(dz + inSign * 5.0, -this.PITCH.halfL + 3.0, this.PITCH.halfL - 3.0);
        }
        d.x = dx;
        d.z = dz;
        d.rotY = Math.atan2(spotX - d.x, spotZ - d.z);
        d.char.root.position.set(d.x, 0, d.z);
        d.char.root.rotation.set(0, d.rotY, 0);
        d.char.playAction('idle', { loop: true });
      });

      this.ball.setPosition(spotX, this.ball.radius, spotZ);
      this.ballState.mode = 'carried';
      this.ballState.carrier = kicker;
      this.ballState.lastTeam = team;
      this.ballState.lastTouchTeam = team;

      this.setPiece = {
        type: 'cornerKick',
        team,
        kicker,
        spotX,
        spotZ,
        side: cSide,
        aiTimer: team === 'away' ? 1.35 : 0
      };
      this.phase = 'cornerKick';
      this.moveMarker.show(spotX, spotZ);
      this.tapPulse.trigger(spotX, spotZ, team === 'home' ? '#fde047' : '#ef4444');
      this._spawnComicPop('コーナーキック!!', spotX, 2.2, spotZ, team === 'home' ? 'special' : 'danger');
      this.sound.say(team === 'home' ? 'cornerKickHome' : 'cornerKickAway', { priority: 2, queueAfterCurrent: true });
      if (team === 'home') {
        this._triggerCrowdCheer(true, ['チャンスだー!!', 'イケーッ!!', 'ガンバレー!!']);
      }
      this._emitHUD(true);
    }

    /** ゴールキックのセットアップ（GKがゴールエリアから前方の味方へ蹴り出して再開） */
    _setupGoalKick(team, side) {
      this._clearMoveTarget();
      this.ball.clearSpecialAura();
      this.specialVfx.clear();
      this.catchRing.group.visible = false;
      this.goalTapGuide.group.visible = false;

      const gSide = side >= 0 ? 1 : -1;
      const ownGoalZ = team === 'home' ? this.PITCH.halfL : -this.PITCH.halfL;
      const fwdSign = team === 'home' ? -1 : 1; // 蹴り出す前方方向
      const spotX = gSide * 3.2;
      const spotZ = ownGoalZ + fwdSign * 4.6; // ゴールエリア内（5.5m）

      this.players.forEach(p => this._resetPlayerTransientState(p));

      const kickTeam = (team === 'home' ? this.homePlayers : this.awayPlayers).filter(p => !p.sentOff);
      const oppTeam = (team === 'home' ? this.awayPlayers : this.homePlayers).filter(p => !p.sentOff);
      const gk = kickTeam.find(p => p.isGK) || kickTeam[0];

      // GKをボールの少し後ろに構えさせる
      gk.x = spotX;
      gk.z = ownGoalZ + fwdSign * 3.0;
      gk.rotY = team === 'home' ? Math.PI : 0;
      gk.char.root.position.set(gk.x, 0, gk.z);
      gk.char.root.rotation.set(0, gk.rotY, 0);
      gk.char.playAction('idle', { loop: true });
      this._setPlayerMood(gk, 'shoot', 1.8);

      // 味方フィールド選手：パスを受けやすい左右・中盤・前線ポジションへ展開
      const kickField = kickTeam.filter(p => p !== gk);
      const gkMateSlots = [
        { x: -16.5, dist: 16.5 }, // 左SB
        { x:  -6.5, dist: 18.5 }, // 左CB
        { x:   6.5, dist: 18.5 }, // 右CB
        { x:  16.5, dist: 16.5 }, // 右SB
        { x: -14.0, dist: 29.0 }, // 左MF
        { x:   0.0, dist: 27.5 }, // 中央MF
        { x:  14.0, dist: 29.0 }, // 右MF
        { x: -15.0, dist: 41.0 }, // 左FW
        { x:   0.0, dist: 43.0 }, // 中央FW
        { x:  15.0, dist: 41.0 }  // 右FW
      ];
      kickField.forEach((m, idx) => {
        const s = gkMateSlots[idx % gkMateSlots.length];
        m.x = clamp(s.x, -this.PITCH.halfW + 2.4, this.PITCH.halfW - 2.4);
        m.z = clamp(ownGoalZ + fwdSign * s.dist, -this.PITCH.halfL + 4.5, this.PITCH.halfL - 4.5);
        m.rotY = Math.atan2(spotX - m.x, spotZ - m.z);
        m.char.root.position.set(m.x, 0, m.z);
        m.char.root.rotation.set(0, m.rotY, 0);
        m.char.playAction('idle', { loop: true });
      });

      // 相手チーム：全員ペナルティエリア外（ゴールラインから19m以上）へ離して配置
      const oppGK = oppTeam.find(p => p.isGK);
      if (oppGK) {
        oppGK.x = 0;
        oppGK.z = -ownGoalZ - fwdSign * 2.2;
        oppGK.rotY = team === 'home' ? 0 : Math.PI;
        oppGK.char.root.position.set(oppGK.x, 0, oppGK.z);
        oppGK.char.root.rotation.set(0, oppGK.rotY, 0);
        oppGK.char.playAction('idle', { loop: true });
      }
      const oppField = oppTeam.filter(p => !p.isGK);
      const oppSlots = [
        { x: -11.0, dist: 22.0 },
        { x:   0.0, dist: 21.0 },
        { x:  11.0, dist: 22.0 },
        { x: -14.0, dist: 33.0 },
        { x:   0.0, dist: 34.0 },
        { x:  14.0, dist: 33.0 },
        { x: -16.0, dist: 48.0 },
        { x:  -5.5, dist: 50.0 },
        { x:   5.5, dist: 50.0 },
        { x:  16.0, dist: 48.0 }
      ];
      oppField.forEach((op, idx) => {
        const s = oppSlots[idx % oppSlots.length];
        op.x = clamp(s.x, -this.PITCH.halfW + 2.4, this.PITCH.halfW - 2.4);
        op.z = clamp(ownGoalZ + fwdSign * s.dist, -this.PITCH.halfL + 4.5, this.PITCH.halfL - 4.5);
        op.rotY = Math.atan2(spotX - op.x, spotZ - op.z);
        op.char.root.position.set(op.x, 0, op.z);
        op.char.root.rotation.set(0, op.rotY, 0);
        op.char.playAction('idle', { loop: true });
      });

      this.ball.setPosition(spotX, this.ball.radius, spotZ);
      this.ballState.mode = 'carried';
      this.ballState.carrier = gk;
      this.ballState.lastTeam = team;
      this.ballState.lastTouchTeam = team;

      this.setPiece = {
        type: 'goalKick',
        team,
        kicker: gk,
        spotX,
        spotZ,
        side: gSide,
        aiTimer: team === 'away' ? 1.35 : 0
      };
      this.phase = 'goalKick';
      this.moveMarker.show(spotX, spotZ);
      this.tapPulse.trigger(spotX, spotZ, team === 'home' ? '#38bdf8' : '#ef4444');
      this._spawnComicPop('ゴールキック!!', spotX, 2.2, spotZ, team === 'home' ? 'steal' : 'normal');
      this.sound.say(team === 'home' ? 'goalKickHome' : 'goalKickAway', { priority: 2, queueAfterCurrent: true });
      this._emitHUD(true);
    }

    /** 右下の丸ボタン押し時：キミのコーナーキックをゴール前の好位置へクロス */
    _executeHomeCornerKickAuto() {
      const sp = this.setPiece;
      if (!sp.kicker) return;
      this.phase = 'playing';
      this.moveMarker.hide();
      const boxMates = this.homePlayers.filter(
        p => !p.sentOff && !p.isGK && p !== sp.kicker && p.z < -this.PITCH.halfL + 16 && Math.abs(p.x) < 13
      );
      if (boxMates.length) {
        const tgt = boxMates[Math.floor(Math.random() * boxMates.length)];
        this._executeLobPassToPoint(sp.kicker, tgt.x, clamp(tgt.z - 0.8, -this.PITCH.halfL + 4.8, -this.PITCH.halfL + 13.5));
      } else {
        this._executeLobPassToPoint(sp.kicker, 0, -this.PITCH.halfL + 8.0);
      }
    }

    /** 右下の丸ボタン押し時：キミのゴールキックを前方のオープンな味方へ大きく蹴り出す */
    _executeHomeGoalKickAuto() {
      const sp = this.setPiece;
      if (!sp.kicker) return;
      this.phase = 'playing';
      this.moveMarker.hide();
      const mates = this.homePlayers.filter(p => !p.sentOff && !p.isGK && p !== sp.kicker);
      let best = null;
      let bestScore = -Infinity;
      for (const m of mates) {
        const d = dist2D(sp.kicker.x, sp.kicker.z, m.x, m.z);
        if (d < 14 || d > 42) continue;
        const safety = this._evaluatePassSafety(sp.kicker, m) * 20;
        const score = safety + (this.PITCH.halfL - m.z) * 0.35;
        if (score > bestScore) {
          bestScore = score;
          best = m;
        }
      }
      if (best) {
        this._executeLobPassToPoint(sp.kicker, best.x, clamp(best.z - 2.0, -this.PITCH.halfL + 8, this.PITCH.halfL - 14));
      } else {
        this._executeLobPassToPoint(sp.kicker, 0, 8);
      }
    }

    /** スローインのセットアップ（タッチライン外にスロワーを立たせ、受け手と守備陣を自然配置） */
    _setupThrowIn(team, side, outZ) {
      this._clearMoveTarget();
      this.ball.clearSpecialAura();
      this.specialVfx.clear();
      this.catchRing.group.visible = false;
      this.goalTapGuide.group.visible = false;

      const tSide = side >= 0 ? 1 : -1; // +1: 右タッチライン(+28), -1: 左タッチライン(-28)
      const inward = -tSide;            // ピッチ内側方向
      const fwdSign = team === 'home' ? -1 : 1; // 攻撃方向
      const spotZ = clamp(outZ, -this.PITCH.halfL + 4.5, this.PITCH.halfL - 4.5);
      const spotX = tSide * (this.PITCH.halfW + 0.55);

      this.players.forEach(p => this._resetPlayerTransientState(p));

      const throwTeam = (team === 'home' ? this.homePlayers : this.awayPlayers).filter(p => !p.sentOff);
      const oppTeam = (team === 'home' ? this.awayPlayers : this.homePlayers).filter(p => !p.sentOff);
      const throwField = throwTeam.filter(p => !p.isGK);

      // タッチラインに最も近いフィールド選手（または同サイドのSB/WG）をスロワーに選出
      let thrower = throwField[0] || throwTeam[0];
      let bestDist = Infinity;
      for (const p of throwField) {
        const d = dist2D(p.x, p.z, spotX, spotZ);
        if (d < bestDist) {
          bestDist = d;
          thrower = p;
        }
      }

      // スロワーをタッチライン外に立たせ、両手で頭上にボールを掲げてピッチ内側を向かせる
      thrower.x = spotX;
      thrower.z = spotZ;
      thrower.rotY = Math.atan2(inward, 0);
      thrower.char.root.position.set(thrower.x, 0, thrower.z);
      thrower.char.root.rotation.set(0, thrower.rotY, 0);
      thrower.char.playAction('throwInHold', { loop: true });
      this._setPlayerMood(thrower, 'shoot', 2.0);

      // 味方GKは自陣ゴール前へ配置
      const ownGK = throwTeam.find(p => p.isGK);
      if (ownGK) {
        ownGK.x = 0;
        ownGK.z = team === 'home' ? (this.PITCH.halfL - 2.2) : (-this.PITCH.halfL + 2.2);
        ownGK.rotY = Math.atan2(spotX - ownGK.x, spotZ - ownGK.z);
        ownGK.char.root.position.set(ownGK.x, 0, ownGK.z);
        ownGK.char.root.rotation.set(0, ownGK.rotY, 0);
        ownGK.char.playAction('idle', { loop: true });
      }

      // 味方フィールド選手：スロワー付近に投げやすい受け手4人＋中盤・反対サイドへ展開
      const mates = throwField
        .filter(p => p !== thrower)
        .sort((a, b) => dist2D(a.x, a.z, spotX, spotZ) - dist2D(b.x, b.z, spotX, spotZ));
      const mateSlots = [
        { inD:  6.2, dz:  fwdSign * 6.5 },  // ライン際の前方受け手
        { inD:  9.5, dz:  fwdSign * 1.2 },  // 正面の近い受け手
        { inD:  7.8, dz: -fwdSign * 6.2 },  // 安全な後方受け手
        { inD: 15.5, dz:  fwdSign * 10.5 }, // 斜め前の攻撃ターゲット
        { inD: 16.0, dz: -fwdSign * 2.5 },  // 中央サポート
        { inD: 24.0, dz:  fwdSign * 5.0 },  // センター展開
        { inD: 25.0, dz: -fwdSign * 10.0 }, // 後方カバー
        { inD: 33.0, dz:  fwdSign * 11.0 }, // 逆サイド前線
        { inD: 34.0, dz: -fwdSign * 7.0 }   // 逆サイド守備
      ];
      mates.forEach((m, idx) => {
        const s = mateSlots[idx % mateSlots.length];
        m.x = clamp(tSide * this.PITCH.halfW + inward * s.inD, -this.PITCH.halfW + 2.2, this.PITCH.halfW - 2.2);
        m.z = clamp(spotZ + s.dz, -this.PITCH.halfL + 4.5, this.PITCH.halfL - 4.5);
        m.rotY = Math.atan2(spotX - m.x, spotZ - m.z);
        m.char.root.position.set(m.x, 0, m.z);
        m.char.root.rotation.set(0, m.rotY, 0);
        m.char.playAction('idle', { loop: true });
      });

      // 相手チーム：スローイン地点から4.5m以上離し、受け手付近を自然にマーク
      const oppGK = oppTeam.find(p => p.isGK);
      if (oppGK) {
        oppGK.x = 0;
        oppGK.z = team === 'home' ? (-this.PITCH.halfL + 2.2) : (this.PITCH.halfL - 2.2);
        oppGK.rotY = Math.atan2(spotX - oppGK.x, spotZ - oppGK.z);
        oppGK.char.root.position.set(oppGK.x, 0, oppGK.z);
        oppGK.char.root.rotation.set(0, oppGK.rotY, 0);
        oppGK.char.playAction('idle', { loop: true });
      }
      const oppField = oppTeam
        .filter(p => !p.isGK)
        .sort((a, b) => dist2D(a.x, a.z, spotX, spotZ) - dist2D(b.x, b.z, spotX, spotZ));
      const oppSlots = [
        { inD:  7.8, dz:  fwdSign * 9.8 },
        { inD: 12.2, dz:  fwdSign * 4.2 },
        { inD: 11.5, dz: -fwdSign * 3.8 },
        { inD: 19.0, dz:  fwdSign * 13.0 },
        { inD: 20.5, dz:  fwdSign * 0.5 },
        { inD: 21.5, dz: -fwdSign * 9.5 },
        { inD: 29.0, dz:  fwdSign * 8.0 },
        { inD: 30.0, dz: -fwdSign * 4.0 },
        { inD: 38.0, dz:  fwdSign * 12.0 },
        { inD: 37.0, dz: -fwdSign * 12.0 }
      ];
      oppField.forEach((op, idx) => {
        const s = oppSlots[idx % oppSlots.length];
        let ox = clamp(tSide * this.PITCH.halfW + inward * s.inD, -this.PITCH.halfW + 2.2, this.PITCH.halfW - 2.2);
        let oz = clamp(spotZ + s.dz, -this.PITCH.halfL + 4.5, this.PITCH.halfL - 4.5);
        // 味方受け手と重なりすぎないようにわずかに離す
        for (const m of mates) {
          if (dist2D(ox, oz, m.x, m.z) < 2.8) {
            ox = clamp(ox + inward * 2.8, -this.PITCH.halfW + 2.2, this.PITCH.halfW - 2.2);
          }
        }
        // スローイン地点から最低4.8mは離す
        if (dist2D(ox, oz, spotX, spotZ) < 4.8) {
          ox = clamp(tSide * this.PITCH.halfW + inward * 6.0, -this.PITCH.halfW + 2.2, this.PITCH.halfW - 2.2);
        }
        op.x = ox;
        op.z = oz;
        op.rotY = Math.atan2(spotX - op.x, spotZ - op.z);
        op.char.root.position.set(op.x, 0, op.z);
        op.char.root.rotation.set(0, op.rotY, 0);
        op.char.playAction('idle', { loop: true });
      });

      // ボールはスロワーの両手頭上へセット
      this.ball.setPosition(thrower.x, 2.52, thrower.z);
      this.ballState.mode = 'carried';
      this.ballState.carrier = thrower;
      this.ballState.lastTeam = team;
      this.ballState.lastTouchTeam = team;

      this.setPiece = {
        type: 'throwIn',
        team,
        kicker: thrower,
        spotX,
        spotZ,
        side: tSide,
        aiTimer: team === 'away' ? 1.35 : 0
      };
      this.phase = 'throwIn';
      this.moveMarker.show(tSide * (this.PITCH.halfW - 0.6), spotZ);
      this.tapPulse.trigger(tSide * (this.PITCH.halfW - 0.6), spotZ, team === 'home' ? '#fde047' : '#ef4444');
      this._spawnComicPop('スローイン!!', thrower.x + inward * 1.4, 2.4, thrower.z, team === 'home' ? 'special' : 'danger');
      this.sound.say(team === 'home' ? 'throwInHome' : 'throwInAway', { priority: 2, queueAfterCurrent: true });
      this._emitHUD(true);
    }

    /** スローインの実行（頭上から弧を描いてピッチ内へ投げ入れる） */
    _executeThrowIn(thrower, tx, tz, targetPlayer) {
      this._clearMoveTarget();
      const targetX = clamp(tx, -this.PITCH.halfW + 2.2, this.PITCH.halfW - 2.2);
      const targetZ = clamp(tz, -this.PITCH.halfL + 3.0, this.PITCH.halfL - 3.0);
      const dist = Math.max(2.5, dist2D(thrower.x, thrower.z, targetX, targetZ));

      thrower.rotY = Math.atan2(targetX - thrower.x, targetZ - thrower.z);
      thrower.char.root.rotation.y = thrower.rotY;
      thrower.throwFollowTimer = 0.95; // 投げ終わりフォロースルー余韻（この間はその場で見送る）
      thrower.char.playAction('throwInThrow', { loop: false, dur: 0.95 });
      this._setPlayerMood(thrower, 'shoot', 1.15);

      const bs = this.ballState;
      bs.carrier = null;
      bs.fromPlayer = thrower;
      bs.lastTeam = thrower.team;
      bs.lastTouchTeam = thrower.team;
      bs.startPos.set(thrower.x, 2.45, thrower.z);
      bs.endPos.set(targetX, this.ball.radius, targetZ);
      bs.t = 0;
      bs.speedMult = 1.0;
      bs.directShotEligible = false;
      bs.directShotQueued = false;
      bs.directShotPrefKind = null;

      if (targetPlayer) {
        bs.mode = 'pass';
        bs.toPlayer = targetPlayer;
        bs.dur = clamp(0.40 + dist / 16.5, 0.44, 1.35);
        bs.arcH = clamp(1.1 + dist * 0.09, 1.2, 3.2);
      } else {
        // 落下地点に一番近い味方を受け手として走らせる
        const mates = (thrower.team === 'home' ? this.homePlayers : this.awayPlayers)
          .filter(p => !p.sentOff && !p.isGK && p !== thrower && p.stunTimer <= 0);
        let receiver = null;
        let bestD = Infinity;
        for (const m of mates) {
          const d = dist2D(m.x, m.z, targetX, targetZ);
          if (d < bestD) { bestD = d; receiver = m; }
        }
        bs.mode = 'lobPass';
        bs.toPlayer = receiver;
        bs.dur = clamp(0.45 + dist / 15.5, 0.48, 1.45);
        bs.arcH = clamp(1.4 + dist * 0.11, 1.5, 3.8);
      }

      // 投げた直後はタッチライン際で余韻を残して見送るため、ここでは瞬間移動させず throwFollowTimer 終了間際に自然に戻る
      this.tapPulse.trigger(targetX, targetZ, '#38bdf8');
      this.sound.sfx('pass');
      if (thrower.team === 'home') {
        const popX = thrower.x + (thrower.x >= 0 ? -3.6 : 3.6);
        this._spawnComicPop('ナイススロー!', popX, 2.1, thrower.z, 'steal');
      }
    }

    /** 右下の丸ボタン押し時：キミのスローインを一番投げやすい近くの味方へ投げる */
    _executeHomeThrowInAuto() {
      const sp = this.setPiece;
      if (!sp.kicker) return;
      this.phase = 'playing';
      this.moveMarker.hide();
      const mates = this.homePlayers.filter(p => !p.sentOff && !p.isGK && p !== sp.kicker);
      let best = null;
      let bestScore = -Infinity;
      for (const m of mates) {
        const d = dist2D(sp.kicker.x, sp.kicker.z, m.x, m.z);
        if (d > 24) continue;
        const safety = this._evaluatePassSafety(sp.kicker, m) * 20;
        const fwdBonus = (sp.kicker.z - m.z) * 0.45; // 前方へ投げるほど高評価
        const score = safety + fwdBonus - Math.abs(d - 10) * 0.4;
        if (score > bestScore) {
          bestScore = score;
          best = m;
        }
      }
      if (best) {
        this._executeThrowIn(sp.kicker, best.x, best.z, best);
      } else {
        const inward = sp.side >= 0 ? -1 : 1;
        this._executeThrowIn(sp.kicker, sp.spotX + inward * 10, clamp(sp.spotZ - 5, -this.PITCH.halfL + 6, this.PITCH.halfL - 6), null);
      }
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

    /** シュート開始（テンション満タンならひっさつシュート！浮き球クロスからの空中シュートにも対応） */
    _initiateShot(shooter, opts = {}) {
      this._clearMoveTarget();
      const team = shooter.team;
      const targetGoalZ = team === 'home' ? -this.PITCH.halfL : this.PITCH.halfL;
      const isSpecial = this.tension[team] >= this.cfg.TENSION.max;
      const aerialKind = opts && opts.aerialKind ? opts.aerialKind : null;
      const startY = opts && typeof opts.startY === 'number' ? opts.startY : null;

      shooter.rotY = Math.atan2(0 - shooter.x, targetGoalZ - shooter.z);
      shooter.char.root.rotation.y = shooter.rotY;
      this.stats.shots[team]++;
      const isComboShot = Boolean(
        this.passCombo &&
        this.passCombo.team === team &&
        this.passCombo.count >= ((this.cfg.PASS_COMBO && this.cfg.PASS_COMBO.triggerCount) || 3)
      );
      this._resetPassCombo();

      if (isSpecial) {
        // ひっさつシュート発動！技ごとの専用カットイン＆ヘッドオーラ展開（空中ならジャンプ姿勢のまま展開！）
        this.tension[team] = 0;
        if (team === 'home') this.tensionNotifiedFull = false;
        this.stats.specials[team]++;

        const shotPool = this.cfg.SPECIAL_SHOTS[team];
        const forcedDef = this.forceSpecialShotId && this.cfg.SPECIAL_SHOT_BY_ID[this.forceSpecialShotId];
        const shotDef = forcedDef || shotPool[Math.floor(Math.random() * shotPool.length)];
        const moveName = shotDef.name;

        this.pendingSpecialShot = { shooter, team, targetGoalZ, shotDef, moveName, aerialKind, startY };
        this.phase = 'cutin';
        this.phaseTimer = 0.95;
        this.phaseMaxWait = 9.5; // ひっさつシュート発動音声（敵4.4秒・味方3.1秒＋読込余裕）を確実に鳴らし切る上限
        this.voiceDoneDelay = 0.16;
        if (aerialKind === 'header') {
          shooter.char.playAction('headJump', { loop: false, dur: 1.25 });
        } else if (aerialKind === 'volley') {
          shooter.char.playAction('liftKick', { loop: false, dur: 1.25, jumpH: 0.72, dir: shooter.x >= 0 ? -1 : 1 });
        } else {
          shooter.char.playAction('kick', { loop: false, dur: 1.2 });
        }
        this._setPlayerMood(shooter, 'shoot', 6.4);

        // ボールをキッカー正面（空中ひっさつ時は空中打点）へ整え、技専用のヘッドエフェクトをカットイン中から出現させる！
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
        // カットイン表示と重ならないよう、大歓声SE＆観客ウェーブのみ発生
        this._triggerCrowdCheer(false, null, { force: true, duration: 3.0 });
        if (this.cb.onCutin) {
          const cutinTitle = aerialKind === 'header'
            ? `${moveName}（ヘッド！）`
            : (aerialKind === 'volley' ? `${moveName}（ボレー！）` : moveName);
          this.cb.onCutin(team, cutinTitle, `${shooter.num}ばん ${shooter.name}`, shotDef.cutinTheme);
        }
        return;
      }

      // 通常シュート（ダイレクトヘディング／ボレー時はゴール確率はそのまま、テンションだけ少し多めに上昇！）
      this._setPlayerMood(shooter, 'shoot', 1.4);
      const enemyGK = team === 'home' ? this.awayPlayers[0] : this.homePlayers[0];
      this._setPlayerMood(enemyGK, 'shoot', 1.3);
      const baseShotGain = aerialKind
        ? (this.cfg.TENSION.onDirectShot || this.cfg.TENSION.onNormalShot)
        : this.cfg.TENSION.onNormalShot;
      const comboShotExtra = isComboShot ? ((this.cfg.PASS_COMBO && this.cfg.PASS_COMBO.comboShotBonus) || 5) : 0;
      if (isComboShot && team === 'home') {
        this._spawnComicPop('🔥 コンボシュート!!', shooter.x, 2.35, shooter.z, 'special');
      }
      this._addTension(team, baseShotGain + comboShotExtra, { reason: isComboShot ? 'combo' : (aerialKind ? 'direct' : 'shot') });
      this._launchShotBall(shooter, team, targetGoalZ, false, null, { aerialKind, startY });
    }

    _launchShotBall(shooter, team, targetGoalZ, isSpecial, shotDef = null, opts = {}) {
      const bs = this.ballState;
      const aerialKind = opts && opts.aerialKind ? opts.aerialKind : null;
      const startY = opts && typeof opts.startY === 'number' ? opts.startY : (this.ball.radius + 0.1);
      const goalInfo = this.cfg.computeNormalShotGoalChance(shooter.x, shooter.z, targetGoalZ);
      const outSign = targetGoalZ < 0 ? -1 : 1; // 北ゴール:-1, 南ゴール:+1
      const halfGW = this.PITCH.goalWidth / 2;
      const goalH = this.PITCH.goalHeight;
      const goalD = this.PITCH.goalDepth;

      const followDur = isSpecial ? 1.05 : (aerialKind ? 0.86 : 0.88);
      shooter.shotFollowTimer = followDur; // シュート後のフォロースルー余韻（その場でボールを見送る）
      if (aerialKind === 'header') {
        shooter.char.playAction('headJump', { loop: false, dur: followDur });
      } else if (aerialKind === 'volley') {
        shooter.char.playAction('liftKick', { loop: false, dur: followDur, jumpH: 0.72, dir: shooter.x >= 0 ? -1 : 1 });
      } else {
        shooter.char.playAction('shootKick', { loop: false, dur: followDur });
      }
      if (!isSpecial) this.sound.sfx(aerialKind ? 'aerialHit' : 'kick');

      // ゴールライン手前からの距離（ピッチ内側なら正）
      const forwardDist = (targetGoalZ - shooter.z) * outSign;
      const side = Math.random() < 0.5 ? -1 : 1;

      let outcome = 'goal'; // 'goal' | 'save' | 'post' | 'missOut'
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
        // ゴール横の極端に浅い角度（ゴールライン直近のサイド）から打った場合は枠内を通せずポスト／枠外へ
        const impossibleAngle = forwardDist < 1.8 && Math.abs(shooter.x) > halfGW + 1.0;
        if (impossibleAngle) {
          willScore = false;
          const nearSide = shooter.x >= 0 ? 1 : -1;
          if (Math.random() < 0.5) {
            outcome = 'post';
            crossX = nearSide * halfGW;
            crossY = 1.1 + Math.random() * 1.6;
          } else {
            outcome = 'missOut';
            crossX = nearSide * (halfGW + 0.65);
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
            // 自チーム通常シュート失敗時：62%でGKセーブ、23%でポスト/クロスバー跳ね返り、15%で枠外シュート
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
              outcome = 'missOut';
              crossX = side * (halfGW + 0.72);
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
      let speedMult = 1.0;
      if (isSpecial) {
        dur = (activeDef.dur || this.cfg.SPEED.specialShotDur) + 0.34; // ひっさつは速度そのまま（ネット突き破り後の飛翔時間込み）
      } else {
        speedMult = this._rollNormalBallSpeedMult();
        if (team === 'away') {
          const baseDur = clamp(0.92 + dist * 0.012, 1.0, 1.48);
          dur = baseDur / speedMult; // 敵の通常シュート速度を0.5〜1.0倍でランダム決定
        } else {
          const baseDur = clamp(0.68 + dist * 0.013, this.cfg.SPEED.normalShotMinDur, this.cfg.SPEED.normalShotMaxDur);
          dur = baseDur / speedMult; // 味方の通常シュート速度を0.5〜1.0倍でランダム決定
        }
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
      bs.speedMult = speedMult;
      bs.pGoalLine = isSpecial ? (activeDef.pGoalLine || 0.68) : 0.84;
      bs.zigzagPts = [];
      bs.zigzagCornerPassed = 0;
      bs.meteorApexTriggered = false;
      bs.clawTriggered = false;
      bs.directShotEligible = false;
      bs.directShotQueued = false;
      bs.directShotPrefKind = null;

      // 始点（ピッチ内側を保証。空中ダイレクト時は実際のジャンプ打点の高さから発射！）
      const startZ = targetGoalZ < 0
        ? Math.max(shooter.z, targetGoalZ + 1.2)
        : Math.min(shooter.z, targetGoalZ - 1.2);
      bs.startPos.set(shooter.x, startY, startZ);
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
      } else if (outcome === 'missOut') {
        // ゴール枠の外側へ抜けてゴールラインを割る終点
        bs.endPos.set(
          crossX + (crossX >= 0 ? 0.45 : -0.45),
          Math.max(0.5, crossY * 0.9),
          targetGoalZ + outSign * 1.6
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
        this.ball.setPosition(bs.startPos.x, bs.startPos.y, bs.startPos.z);
        this._tmpVec.subVectors(bs.goalCrossPos, bs.startPos);
        this.specialVfx.start(activeDef.id, this._tmpVec, false);
        this.specialVfx.enableTrail(bs.startPos, this._tmpVec);
        // リプレイ上で「まさに蹴った瞬間」からボールが変化するよう発射フレームを即時記録！
        this.replay.record(0.016, this.players, this.ball, true, false, 2);

        // 技別の発射効果音＆擬音ポップ
        if (activeDef.id === 'thunder_bolt') this.sound.sfx('thunder');
        else if (activeDef.id === 'miracle_rainbow') this.sound.sfx('rainbow');
        else if (activeDef.id === 'galaxy_meteor') this.sound.sfx('meteor');
        else if (activeDef.id === 'dark_hurricane') this.sound.sfx('hurricane');

        const popMap = {
          dragon_fire: 'ドラゴン ファイヤー!!',
          thunder_bolt: 'バリバリッ!!',
          miracle_rainbow: 'キラッキラ!!',
          galaxy_meteor: 'メテオ はっしゃ!!',
          blaze_tiger: 'ガオーッ!!',
          dark_hurricane: 'くろい かぜ!!',
          crimson_fang: 'あかい ツメ!!'
        };
        this._spawnComicPop(popMap[activeDef.id] || 'ドカーーン!!', shooter.x, Math.max(2.0, startY + 0.4), shooter.z, 'special');
      } else {
        if (aerialKind === 'header') {
          bs.arcH = 0.35;
        } else if (aerialKind === 'volley') {
          bs.arcH = clamp(dist * 0.045, 0.35, 1.8);
        } else {
          bs.arcH = clamp(dist * 0.08, 0.5, 4.2);
        }
        if (aerialKind === 'header') {
          this._spawnComicPop('ヘディング!!', shooter.x, startY + 0.5, shooter.z, team === 'home' ? 'special' : 'danger');
          this.sound.say('headerShot', { priority: 2, queueAfterCurrent: true });
        } else if (aerialKind === 'volley') {
          this._spawnComicPop('ボレー!!', shooter.x, startY + 0.5, shooter.z, team === 'home' ? 'special' : 'danger');
          this.sound.say('volleyShot', { priority: 2, queueAfterCurrent: true });
        } else if (team === 'home') {
          this._spawnComicPop('シュート!!', shooter.x, 1.8, shooter.z, 'normal');
          this.sound.say(goalInfo.zone === 'longRange' ? 'shootLong' : 'shootNormal', { priority: 2 });
        } else {
          this._spawnComicPop('キャッチだ!!', shooter.x, 1.9, shooter.z, 'danger');
          this.sound.say('shootEnemy', { priority: 2 });
        }
      }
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
      this._resetPassCombo();
      this._emitHUD(true);
      this._addTension(gk.team, this.cfg.TENSION.onKeeperCatch, { reason: 'catch' });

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

    /** 外ネット外れ・ルーズボール回収時のGKリスタート保持（セーブ数やセーブ実況を誤発火しない） */
    _restartByKeeper(gk) {
      const bs = this.ballState;
      this.ball.clearSpecialAura();
      this.specialVfx.clear();
      this.catchRing.group.visible = false;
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

      const handX = gk.x + Math.sin(gk.rotY) * 0.62;
      const handZ = gk.z + Math.cos(gk.rotY) * 0.62;
      this.ball.setPosition(handX, 1.3, handZ);
      gk.char.playAction('gkCatch', { loop: false, dur: 0.52 });
    }

    /** GKがキャッチしたボールを味方へスロー */
    _executeKeeperThrow(gk) {
      const teamAll = gk.team === 'home' ? this.homePlayers : this.awayPlayers;
      let mates = teamAll.filter(p => !p.sentOff && !p.isGK && p.stunTimer <= 0);
      if (!mates.length) {
        // 全員一時転倒中ならスタンを解除して安全にスロー先を確保
        mates = teamAll.filter(p => !p.sentOff && !p.isGK);
      }
      if (!mates.length) {
        // フィールド選手が0人という極端ケースでもフリーズしないよう前へ蹴り出す
        const bs = this.ballState;
        const fwd = gk.team === 'home' ? -1 : 1;
        bs.mode = 'loose';
        bs.carrier = null;
        bs.looseVx = (Math.random() - 0.5) * 4;
        bs.looseVy = 4.2;
        bs.looseVz = fwd * 12;
        gk.char.playAction('gkThrow', { loop: false, dur: 0.52 });
        this.sound.sfx('pass');
        return;
      }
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
      bs.lastTouchTeam = gk.team;
      bs.startPos.set(gk.x, 1.85, gk.z);
      bs.endPos.set(best.x, this.ball.radius, best.z);
      bs.t = 0;
      bs.dur = clamp(dist / this.cfg.SPEED.gkThrowSpeed, 0.35, 1.35);
      bs.speedMult = 1.0;
      bs.arcH = clamp(dist * 0.14, 1.4, 4.2);
      bs.directShotEligible = false;
      bs.directShotQueued = false;
      bs.directShotPrefKind = null;
      bs.lobVoicePending = false;

      this.sound.sfx('pass');
      if (gk.team === 'home') {
        this.sound.say('gkThrow', { priority: 1 });
        this._spawnComicPop('スロー!', gk.x, 2.1, gk.z, 'steal');
      }
    }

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
      this.phase = 'goalPerf';
      this.phaseTimer = 2.55;
      this.phaseMaxWait = 12.5;
      this.voiceDoneDelay = 0.25;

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
    }

    /** 6種類のゴールパフォーマンスからランダム選出（連続重複回避）し、得点者・味方のモーションと初期配置を設定 */
    _setupGoalPerformance(team, scorer, goalX, goalZ, isSpecial = false, forcedIdx = null) {
      const GOAL_PERFS = [
        { id: 'banzaiJump', badge: '🎉 バンザイ だいジャンプ！',     pop: 'やったーー!!' },
        { id: 'kneeSlide',  badge: '🔥 ひざスライディング！',         pop: 'ズザァーッ!!' },
        { id: 'airplane',   badge: '✈️ ひこうき ブーーン！',          pop: 'ブーーン!!' },
        { id: 'backflip',   badge: '🌀 くるりん バク宙！',            pop: 'くるりんっ!!' },
        { id: 'robotDance', badge: '🤖 カクカク ロボットダンス！',     pop: 'ピポパポ♪' },
        { id: 'teamHuddle', badge: '⭕ みんなで わっしょい円陣！',     pop: 'みんな サイコー!!' }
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
    }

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
    }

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
    }

    /* =====================================================================
       メインフレーム更新ループ
       ===================================================================== */
    update(dt) {
      if (this.paused) {
        this.renderer.render(this.scene, this.camera);
        return;
      }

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

      // カスタムプレビューシミュレーター中（ユニフォーム・ボール・スタジアム・天候プレビュー）
      if (this.phase === 'customSim' && this._updateCustomSim) {
        this._updateCustomSim(dt);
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

      // カットイン（ひっさつシュート発動音声が鳴り終えてから発射へ進む）
      if (this.phase === 'cutin') {
        const info = this.pendingSpecialShot;
        if (info) {
          const sh = info.shooter;
          SoccerGame.MatchAssets.updateMatchCharacter(sh.char, dt * 0.22, this.clockTime);
          this.ball.update(dt, this.clockTime, this.particles);
          // キッカーにクローズアップ（空中ひっさつ時はジャンプ打点に合わせて少し高めを映す）
          const side = info.team === 'home' ? 1 : -1;
          const lookY = info.aerialKind ? Math.max(1.8, (info.startY || 1.8)) : 1.3;
          this._camTargetPos.set(sh.x + 5.5, info.aerialKind ? 3.8 : 3.2, sh.z + side * 7.5);
          this._camLookAt.set(sh.x, lookY, sh.z);
          this.camera.position.lerp(this._camTargetPos, Math.min(1, dt * 10));
          this._camCurLook.lerp(this._camLookAt, Math.min(1, dt * 12));
          this.camera.lookAt(this._camCurLook);
          this._tmpVec.set(0 - sh.x, 0.25, info.targetGoalZ - sh.z);
          this.specialVfx.update(dt, this.ball.group.position, this.camera, this._tmpVec);
        }
        if (this._tickVoiceWaitPhase(dt)) {
          if (this.cb.onCutinHide) this.cb.onCutinHide();
          this.phase = 'playing';
          if (info) {
            this._launchShotBall(info.shooter, info.team, info.targetGoalZ, true, info.shotDef, {
              aerialKind: info.aerialKind || null,
              startY: info.startY
            });
            this.pendingSpecialShot = null;
          }
        }
        this.renderer.render(this.scene, this.camera);
        return;
      }

      // ひっさつシュート 20% キーパーキャッチ＆ブルブル焦らし対決フェーズ（engine-special.js）
      if (this.phase === 'specialClash') {
        this._updateSpecialClash(dt);
        this.renderer.render(this.scene, this.camera);
        return;
      }

      // ひっさつ対決・50%敗北：キーパーを吹っ飛ばしてネット破壊ゴールへ突入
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

      // ゴールパフォーマンス（6種演出を実行し、ゴール実況音声が最後まで鳴り終えてからリプレイ1回目へ移行）
      if (this.phase === 'goalPerf') {
        this._updateGoalPerformance(dt);

        if (this._tickVoiceWaitPhase(dt)) {
          this.goalPerf = null;
          if (this.cb.onBannerHide) this.cb.onBannerHide();
          if (this._startReplayPass(0)) {
            this.phase = 'replay1';
            this.sound.say('replay', { priority: 2 });
            if (this.cb.onReplayState) this.cb.onReplayState(true, 1, '📺 スローリプレイ 1 / 2');
          } else {
            this.skipReplay();
          }
        }
        this.renderer.render(this.scene, this.camera);
        return;
      }

      // リプレイ1回目＆2回目（別角度スローモーション再生＋リプレイ前と同一タイミングでひっさつ変化を再現）
      if (this.phase === 'replay1' || this.phase === 'replay2') {
        const res = this.replay.update(dt, this.players, this.ball, this.camera, this.particles);
        if (this.lastGoal.isSpecial && this.lastGoal.specialId) {
          this.ball.clearSpecialAura();
          const vfxMode = res.specialVfxMode | 0;
          const isBeast = (this.lastGoal.specialId === 'dragon_fire' || this.lastGoal.specialId === 'blaze_tiger');
          if (vfxMode === 0) {
            // ひっさつ発動前のドリブル／構えフレーム：通常ボールのままエフェクトを出さない！
            if (this._replayVfxMode !== 0) {
              this.specialVfx.clear();
              this._replayVfxMode = 0;
              this._replayWasInClash = false;
            }
          } else if (vfxMode === 1 || res.inClash) {
            // GKブルブル対決中のリプレイ：正面方向固定＆ヘッドのみで振動させる（龍虎の顔のブレ防止）
            this._tmpVec.set(0, 0, this.lastGoal.outSign);
            if (this._replayVfxMode === 0) {
              this.specialVfx.start(this.lastGoal.specialId, this._tmpVec, true);
            } else if (this._replayVfxMode !== 1) {
              this.specialVfx.setHeadOnly(true, this._tmpVec);
            }
            this._replayVfxMode = 1;
            this._replayWasInClash = true;
            this.specialVfx.update(dt * 0.44, this.ball.group.position, this.camera, this._tmpVec);
          } else {
            // ひっさつ発射フレーム〜ゴール貫通：実発射の瞬間にボール変化＋軌跡スタート！
            if (isBeast && (this.lastGoal.fromClash || (res.dirZ * this.lastGoal.outSign) <= 0.02)) {
              this._tmpVec.set(0, 0, this.lastGoal.outSign);
            } else {
              this._tmpVec.set(res.dirX || 0, res.dirY || 0, res.dirZ || this.lastGoal.outSign);
              if (this._tmpVec.lengthSq() < 0.0001) this._tmpVec.set(0, 0, this.lastGoal.outSign);
            }
            if (this._replayVfxMode === 0) {
              this.specialVfx.start(this.lastGoal.specialId, this._tmpVec, false);
              this.specialVfx.enableTrail(this.ball.group.position, this._tmpVec);
              this.particles.spawnBurst(this.ball.group.position.x, this.ball.group.position.y, this.ball.group.position.z, 22);
            } else if (this._replayVfxMode === 1) {
              this.specialVfx.enableTrail(this.ball.group.position, this._tmpVec);
            }
            this._replayVfxMode = 2;
            this._replayWasInClash = false;
            this.specialVfx.update(dt * 0.44, this.ball.group.position, this.camera, this._tmpVec);
          }
          // クリムゾンファング時はスローリプレイ中でもゴール手前で巨大爪ひっかきを再発火
          if (
            vfxMode === 2 &&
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
          if (this.phase === 'replay1' && this._startReplayPass(1)) {
            this.phase = 'replay2';
            if (this.cb.onReplayState) this.cb.onReplayState(true, 2, '📺 スローリプレイ 2 / 2');
          } else {
            this.skipReplay();
          }
        }
        this.renderer.render(this.scene, this.camera);
        return;
      }

      // ハーフタイム小休止アニメーション＆次ステージ開始ボタン待機（engine-halftime.js）
      if (this.phase === 'halftimeAnim' || this.phase === 'halftimeReady') {
        this._updateHalftimePhase(dt);
        this.renderer.render(this.scene, this.camera);
        return;
      }

      // ファウル・カード提示の一時演出フェーズ（カード時は審判キャラが駆け寄り提示！音声完走後にFK・PKへ進む）
      if (this.phase === 'foulPause') {
        const refVisible = Boolean(this.refereeState && this.refereeState.active);
        const pendingOff = this.refereeState && this.refereeState.pendingSendOff;
        this.players.forEach((p, i) => {
          if (!p.sentOff || p === pendingOff) {
            SoccerGame.MatchAssets.updateMatchCharacter(p.char, dt, this.clockTime + i * 0.3);
            p.yellowBadge.faceCamera(this.camera);
          }
        });
        this.ball.update(dt, this.clockTime, this.particles);
        if (refVisible) {
          this._updateRefereeCardScene(dt);
        } else {
          this._updateMatchCamera(dt);
        }

        if (this._tickVoiceWaitPhase(dt)) {
          if (this.cb.onBannerHide) this.cb.onBannerHide();
          this._hideReferee();
          // ペナルティエリア内ファウルならPK、それ以外はファウル地点からフリーキックで再開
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

      // ゴールライン割れ／外ネット当たりの一時停止フェーズ（実況完了を待ってからコーナー／ゴールキックへ遷移）
      if (this.phase === 'outPause') {
        this.players.forEach((p, i) => {
          if (!p.sentOff) {
            SoccerGame.MatchAssets.updateMatchCharacter(p.char, dt, this.clockTime + i * 0.3);
            p.yellowBadge.faceCamera(this.camera);
          }
        });
        this.ball.update(dt, this.clockTime, this.particles);
        this._updateMatchCamera(dt);

        if (this._tickVoiceWaitPhase(dt)) {
          if (this.cb.onBannerHide) this.cb.onBannerHide();
          const info = this.pendingOut;
          this.pendingOut = null;
          if (info && info.type === 'cornerKick') {
            this._setupCornerKick(info.team, info.side);
          } else if (info && info.type === 'goalKick') {
            this._setupGoalKick(info.team, info.side);
          } else if (info && info.type === 'throwIn') {
            this._setupThrowIn(info.team, info.side, info.spotZ);
          } else {
            this.phase = 'playing';
          }
        }
        this.renderer.render(this.scene, this.camera);
        return;
      }

      // コーナーキック構え＆実行待ちフェーズ
      if (this.phase === 'cornerKick') {
        const sp = this.setPiece;
        this.ball.setPosition(sp.spotX, this.ball.radius, sp.spotZ);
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

        // 敵チームのコーナーキックは1.35秒後に自動でゴール前へクロスを上げる
        if (sp.team === 'away' && sp.kicker) {
          sp.aiTimer -= dt;
          if (sp.aiTimer <= 0) {
            this.phase = 'playing';
            this.moveMarker.hide();
            const boxMates = this.awayPlayers.filter(
              a => !a.sentOff && !a.isGK && a !== sp.kicker && a.z > this.PITCH.halfL - 16 && Math.abs(a.x) < 13
            );
            if (boxMates.length) {
              const tgt = boxMates[Math.floor(Math.random() * boxMates.length)];
              this._executeLobPassToPoint(sp.kicker, tgt.x, clamp(tgt.z + 0.6, this.PITCH.halfL - 13.5, this.PITCH.halfL - 4.8));
            } else {
              this._executeLobPassToPoint(sp.kicker, 0, this.PITCH.halfL - 8.2);
            }
          }
        }
        this.renderer.render(this.scene, this.camera);
        return;
      }

      // ゴールキック構え＆実行待ちフェーズ
      if (this.phase === 'goalKick') {
        const sp = this.setPiece;
        this.ball.setPosition(sp.spotX, this.ball.radius, sp.spotZ);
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

        // 敵チームのゴールキックは1.35秒後に自動で中盤〜前方の味方へ蹴り出す
        if (sp.team === 'away' && sp.kicker) {
          sp.aiTimer -= dt;
          if (sp.aiTimer <= 0) {
            this.phase = 'playing';
            this.moveMarker.hide();
            const mates = this.awayPlayers.filter(
              a => !a.sentOff && !a.isGK && a !== sp.kicker && a.z > -this.PITCH.halfL + 14 && a.z < 6
            );
            if (mates.length) {
              const tgt = mates[Math.floor(Math.random() * mates.length)];
              this._executeLobPassToPoint(sp.kicker, tgt.x, clamp(tgt.z + 2.5, -this.PITCH.halfL + 16, 10));
            } else {
              this._executeLobPassToPoint(sp.kicker, (Math.random() - 0.5) * 16, -12);
            }
          }
        }
        this.renderer.render(this.scene, this.camera);
        return;
      }

      // スローイン構え＆実行待ちフェーズ
      if (this.phase === 'throwIn') {
        const sp = this.setPiece;
        if (sp.kicker) {
          // ボールをスロワーの頭上両手位置へ保持
          this.ball.setPosition(sp.kicker.x, 2.52, sp.kicker.z);
        }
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

        // 敵チームのスローインは1.35秒後に自動でオープンな味方へ投げる
        if (sp.team === 'away' && sp.kicker) {
          sp.aiTimer -= dt;
          if (sp.aiTimer <= 0) {
            this.phase = 'playing';
            this.moveMarker.hide();
            const mates = this.awayPlayers.filter(a => !a.sentOff && !a.isGK && a !== sp.kicker);
            let best = null;
            let bestScore = -Infinity;
            for (const m of mates) {
              const d = dist2D(sp.kicker.x, sp.kicker.z, m.x, m.z);
              if (d > 24) continue;
              const safety = this._evaluatePassSafety(sp.kicker, m) * 20;
              const fwdBonus = (m.z - sp.kicker.z) * 0.45;
              const score = safety + fwdBonus - Math.abs(d - 10) * 0.4;
              if (score > bestScore) {
                bestScore = score;
                best = m;
              }
            }
            if (best) {
              this._executeThrowIn(sp.kicker, best.x, best.z, best);
            } else {
              const inward = sp.side >= 0 ? -1 : 1;
              this._executeThrowIn(sp.kicker, sp.spotX + inward * 10, clamp(sp.spotZ + 5, -this.PITCH.halfL + 6, this.PITCH.halfL - 6), null);
            }
          }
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
        const simVfxMode = (this.ballState.mode === 'shot' && this.ballState.isSpecial) ? 2 : 0;
        this.replay.record(dt, this.players, this.ball, false, false, simVfxMode);
        this._updateMatchCamera(dt);
        this.renderer.render(this.scene, this.camera);
        return;
      }

      // 1. 試合タイマー＆残り10秒カウントダウン演出＆控えめな時間経過テンション上昇（セットプレー練習中はタイマー停止）
      if (this.setPieceSimMode) {
        this.periodTimeLeft = 999;
      } else {
        this.periodTimeLeft = Math.max(0, this.periodTimeLeft - dt);
        if (this.period !== 'pk') {
          const secLeft = Math.ceil(this.periodTimeLeft);
          if (secLeft >= 1 && secLeft <= 10) {
            if (secLeft !== this.lastCountdownSec) {
              this.lastCountdownSec = secLeft;
              if (secLeft === 10) {
                // ラスト10秒突入：BGMテンポアップ＆大歓声（カウントダウン数字と被らないようポップなし）＆専用実況！
                this.sound.setBgmTempo(1.16);
                this._triggerCrowdCheer(false, null, { force: true, duration: 3.5 });
                this.sound.say('last10Sec', { priority: 2, queueAfterCurrent: true });
              }
              this.sound.sfx(secLeft <= 3 ? 'countdownFinal' : 'countdownTick', secLeft);
              this._emitHUD(true);
            }
          } else if (secLeft > 10 && this.lastCountdownSec !== 0) {
            this.lastCountdownSec = 0;
            this.sound.setBgmTempo(1.0);
          }
        }
      }
      this._addTension('home', this.cfg.TENSION.perSecond * dt, { reason: 'tick' });
      this._addTension('away', this.cfg.TENSION.perSecond * dt, { reason: 'tick' });

      // パスコンボ継続タイマー（ボール保持ドリブル中のみ減算し、パス飛行中は切れない）
      if (this.passCombo.count > 0 && this.ballState.mode === 'carried') {
        this.passCombo.timer -= dt;
        if (this.passCombo.timer <= 0) {
          this._resetPassCombo();
        }
      }

      // 歓声クールダウン更新＆自チームが相手ペナルティエリア付近へ突入した瞬間に盛り上がり歓声！
      if (this.cheerCooldown > 0) this.cheerCooldown = Math.max(0, this.cheerCooldown - dt);
      const liveCarrier = this.ballState.mode === 'carried' ? this.ballState.carrier : null;
      const inHomeDangerBox = Boolean(
        liveCarrier &&
        liveCarrier.team === 'home' &&
        liveCarrier.z <= (-this.PITCH.halfL + this.PITCH.penaltyD + 3.0)
      );
      if (inHomeDangerBox && !this._homeInChanceZone) {
        this._homeInChanceZone = true;
        this._triggerCrowdCheer(true, ['チャンスだー!!', 'イケーッ!!', 'うてーっ!!']);
      } else if (!liveCarrier || liveCarrier.team !== 'home' || liveCarrier.z > -21) {
        this._homeInChanceZone = false;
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

      // 3. リプレイ用リングバッファ記録（ひっさつ発射前は 0、発射飛行中は 2 を正確に記録）
      const playVfxMode = (this.ballState.mode === 'shot' && this.ballState.isSpecial) ? 2 : 0;
      this.replay.record(dt, this.players, this.ball, false, false, playVfxMode);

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
        bs.lastTouchTeam = c.team;
        const ahead = 0.85;
        const bx = c.x + Math.sin(c.rotY) * ahead;
        const bz = c.z + Math.cos(c.rotY) * ahead;
        this.ball.setPosition(bx, this.ball.radius, bz);
        this.ball.mesh.rotation.x += dt * 9.5;
        this.ball.update(dt, this.clockTime, this.particles);

        // ドリブル中にタッチラインを割った場合は相手チームのスローインへ
        if (Math.abs(bx) >= this.PITCH.halfW && Math.abs(bz) < this.PITCH.halfL) {
          const throwTeam = c.team === 'home' ? 'away' : 'home';
          const outSide = bx >= 0 ? 1 : -1;
          const outZ = clamp(bz, -this.PITCH.halfL + 4.0, this.PITCH.halfL - 4.0);
          this.ball.setPosition(outSide * (this.PITCH.halfW + 0.45), this.ball.radius, outZ);
          this._startOutPause('throwIn', throwTeam, outSide, 'touchOut', outZ);
          return;
        }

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
        this.ball.mesh.rotation.x += dt * (bs.mode === 'pass' ? 13 * (bs.speedMult || 1) : (bs.mode === 'lobPass' ? 11 : 13));
        this.ball.update(dt, this.clockTime, this.particles);

        // 意図的にタッチライン外側へ蹴り出されたパス／浮き球がラインを割ったら相手のスローインへ（スローイン自体の投入時は除外）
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

        // ふわっとパス実況：蹴った直後ではなく、頭上を越えてしっかり浮き上がったのを確認してから再生
        if (bs.mode === 'lobPass' && bs.lobVoicePending && p >= 0.30 && by >= 2.2) {
          bs.lobVoicePending = false;
          this.sound.say('lobPass', { priority: 1 });
        }

        // 予約済みダイレクト空中シュート（ゴール前クロスの落下タイミングでジャンピングヘディング／ボレー発射！）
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
            for (const m of strikePool) {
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
              const kind = by >= 1.65 ? 'header' : 'volley';
              this._executeDirectAerialShot(striker, bx, by, bz, kind);
              return;
            }
          }
        }

        // パス軌道上のインターセプト判定（ロブパスは高く頭上を越えている間はカットされず、低い高度 by < 2.15 のときだけインターセプト可能！）
        const skipDirectDuelCut = bs.mode === 'lobPass' && bs.directShotQueued && p >= 0.80;
        if ((bs.mode === 'pass' || bs.mode === 'lobPass') && !skipDirectDuelCut && p > 0.12 && p < 0.94 && by < 2.15) {
          const enemies = bs.lastTeam === 'home' ? this.awayPlayers : this.homePlayers;
          for (const e of enemies) {
            if (e.sentOff || e.isGK || e.stunTimer > 0) continue;
            if (dist2D(e.x, e.z, bx, bz) <= this.cfg.DEFENSE.interceptRadius) {
              // インターセプト判定（5%でトラップミスしてボールがこぼれる！）
              this.moveMarker.hide();
              bs.directShotEligible = false;
              bs.directShotQueued = false;
              bs.directShotPrefKind = null;
              bs.lobVoicePending = false;
              const victimTeam = bs.lastTeam;
              if (Math.random() < (this.cfg.DEFENSE.trapMissChance || 0.05)) {
                this._triggerTrapMiss(e, bx, bz, bs.endPos.x - bs.startPos.x, bs.endPos.z - bs.startPos.z);
                return;
              }
              this._resetPassCombo();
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
            bs.lobVoicePending = false;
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
              // 予約済みダイレクトシュートが着弾寸前で間に合った場合は即ボレーで叩き込む！
              if (bs.directShotEligible && bs.directShotQueued && trapper.team === bs.lastTeam && trapper !== bs.fromPlayer) {
                this._executeDirectAerialShot(trapper, bx, 1.25, bz, 'volley');
                return;
              }
              bs.directShotEligible = false;
              bs.directShotQueued = false;
              bs.directShotPrefKind = null;
              // 5%の確率でトラップミス（ボールがこぼれる）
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
                this._onPassCompleted(trapper.team, trapper, false);
              } else {
                this._resetPassCombo();
              }
            } else {
              bs.directShotEligible = false;
              bs.directShotQueued = false;
              bs.directShotPrefKind = null;
              // 落下点にまだ選手がいなければ、浮き球の勢いを少し引き継いで軽く弾みながら芝の上を転がす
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
            return;
          }

          const receiver = bs.toPlayer;
          if (receiver && !receiver.sentOff && receiver.stunTimer <= 0) {
            // 5%の確率でトラップミス（通常パス／GKスロー受け取り時にボールがこぼれる）
            if (!receiver.isGK && Math.random() < (this.cfg.DEFENSE.trapMissChance || 0.05)) {
              this._triggerTrapMiss(receiver, bx, bz, bs.endPos.x - bs.startPos.x, bs.endPos.z - bs.startPos.z);
              return;
            }
            const normalPassSuccess = bs.mode === 'pass' && receiver.team === bs.lastTeam && receiver !== bs.fromPlayer;
            bs.mode = 'carried';
            bs.carrier = receiver;
            bs.lastTeam = receiver.team;
            bs.lastTouchTeam = receiver.team;
            this.enemyActionCooldown = 1.1;
            if (normalPassSuccess) {
              this._onPassCompleted(receiver.team, receiver, true);
            } else if (bs.mode === 'pass') {
              this._resetPassCombo();
            }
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
        this.ball.mesh.rotation.x += dt * (bs.isSpecial ? 28 : 16 * (bs.speedMult || 1));
        this.ball.mesh.rotation.y += dt * (bs.isSpecial ? 18 : 6 * (bs.speedMult || 1));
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

        // ゴールライン手前（GKの立ち位置ライン）でセーブ対象シュートおよび20%ひっさつキャッチ対決を処理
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
        if (!bs.isSpecial && !bs.goalLineChecked && bs.shotOutcome !== 'post' && bs.shotOutcome !== 'missOut' && (!bs.willScore || bs.caughtByTap)) {
          const reachedGkLine = (bz - gkSaveZ) * bs.outSign >= 0;
          if (reachedGkLine) {
            bs.goalLineChecked = true;
            this.catchRing.group.visible = false;
            defendGK.char.snapKeeperDivePeak();
            this._onKeeperCatch(defendGK);
            if (defendGK.team === 'home') {
              this._triggerCrowdCheer(true, ['ナイスキーパー!!', 'ワァァァーッ!!', 'スゴイッ!!'], { force: true });
            }
            return;
          }
        }

        // GK立ち位置ライン到達の約0.44秒前に守備側GKがダイブ開始！（半速シュートでも至近距離〜ロングまで自然なタイミングで飛ぶ）
        const dzTotal = Math.abs(bs.goalZ - bs.startPos.z);
        const saveFrac = clamp(1 - 1.65 / Math.max(2.5, dzTotal), 0.55, 0.98);
        const timeToGkSave = bs.dur * bs.pGoalLine * saveFrac - bs.t;
        if (!bs.gkDove && !bs.specialClashPending && timeToGkSave <= 0.44 && bs.shotOutcome !== 'missOut') {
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
              this._triggerCrowdCheer(true, ['オォォーッ!!', 'おしいっ!!']);
              this._spawnComicPop('カーン!!', cx, Math.min(goalH + 0.4, cy + 0.5), bs.goalZ, 'danger');
              this.particles.spawnBurst(cx, Math.min(goalH, cy), bs.goalZ, 22);
              this.ball.setPosition(cx, Math.max(this.ball.radius, cy), bs.goalZ - bs.outSign * 0.45);
              bs.mode = 'loose';
              bs.lastTouchTeam = bs.shotTeam;
              bs.looseVx = (cx >= 0 ? 1 : -1) * (4.2 + Math.random() * 2.5);
              bs.looseVy = 3.8 + Math.random() * 1.4;
              bs.looseVz = -bs.outSign * (7.2 + Math.random() * 2.4); // 必ずピッチ内へ跳ね返る！
              bs.loosePickupDelay = 0;
              bs.looseReason = 'post';
              return;
            }

            // 2. ゴール枠の外側チェック（外側からネットに触れても絶対に得点にせず、ゴールキックで再開！）
            const insideFrame =
              startedInsidePitch &&
              Math.abs(cx) <= (halfGW - this.ball.radius * 0.65) &&
              cy >= 0 &&
              cy <= (goalH - this.ball.radius * 0.5);

            if (!insideFrame || bs.shotOutcome === 'missOut') {
              // ゴール枠外へ抜けてゴールラインを割った（ネットは揺らさず、枠外シュート実況→ゴールキックで再開！）
              this.sound.sfx('miss');
              this.sound.say('shotMiss', { priority: 2, queueAfterCurrent: true });
              this._spawnComicPop('わくの そと!!', cx, Math.min(goalH + 0.9, cy + 0.6), bs.goalZ, 'normal');
              const outSide = cx >= 0 ? 1 : -1;
              const wentOverBar = Math.abs(cx) <= halfGW && cy > (goalH - this.ball.radius * 0.5);
              if (wentOverBar) {
                this.ball.setPosition(
                  cx,
                  this.ball.radius,
                  bs.goalZ + bs.outSign * (this.PITCH.goalDepth + 1.2)
                );
              } else {
                this.ball.setPosition(
                  outSide * Math.max(halfGW + 0.85, Math.abs(cx)),
                  this.ball.radius,
                  bs.goalZ + bs.outSign * 0.95
                );
              }
              this._startOutPause('goalKick', defendGK.team, outSide, 'shotMiss');
              return;
            }

            // 3. 枠内シュートだがセーブ判定（タップキャッチ or 自動セーブ）
            if (!bs.willScore || bs.caughtByTap) {
              defendGK.char.snapKeeperDivePeak();
              this._onKeeperCatch(defendGK);
              if (defendGK.team === 'home') {
                this._triggerCrowdCheer(true, ['ナイスキーパー!!', 'ワァァァーッ!!', 'スゴイッ!!'], { force: true });
              }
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
          this._spawnComicPop('ブチやぶったーー!!', hitX, hitY + 0.9, backNetZ, 'special');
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
            // 芝の上を自然に転がりながら緩やかに減速（ふわっとパス着地後に少し転がる感触）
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
        // ゴールポスト柱への直撃だけはピッチ内へ跳ね返す
        if (Math.abs(nz) >= this.PITCH.halfL - 0.35 && Math.abs(Math.abs(nx) - halfGW) <= 0.42 && ny <= goalH + 0.25) {
          this.sound.sfx('post');
          nz = clamp(nz, -this.PITCH.halfL + 0.55, this.PITCH.halfL - 0.55);
          bs.looseVz = -bs.looseVz * 0.58;
        } else if (nz <= -this.PITCH.halfL) {
          // 北側ゴールライン（ライバル側ゴールライン）を割った！
          // ライバルが最後に触っていたらキミのコーナーキック、キミが最後に触っていたらライバルのゴールキック
          const touchTeam = bs.lastTouchTeam || bs.lastTeam;
          const outSide = nx >= 0 ? 1 : -1;
          this.ball.setPosition(clamp(nx, -this.PITCH.halfW + 0.5, this.PITCH.halfW - 0.5), this.ball.radius, -this.PITCH.halfL - 0.45);
          if (touchTeam === 'away') {
            this._startOutPause('cornerKick', 'home', outSide, bs.looseReason || 'out');
          } else {
            this._startOutPause('goalKick', 'away', outSide, bs.looseReason || 'out');
          }
          return;
        } else if (nz >= this.PITCH.halfL) {
          // 南側ゴールライン（キミ側ゴールライン）を割った！
          // キミが最後に触っていたらライバルのコーナーキック、ライバルが最後に触っていたらキミのゴールキック
          const touchTeam = bs.lastTouchTeam || bs.lastTeam;
          const outSide = nx >= 0 ? 1 : -1;
          this.ball.setPosition(clamp(nx, -this.PITCH.halfW + 0.5, this.PITCH.halfW - 0.5), this.ball.radius, this.PITCH.halfL + 0.45);
          if (touchTeam === 'home') {
            this._startOutPause('cornerKick', 'away', outSide, bs.looseReason || 'out');
          } else {
            this._startOutPause('goalKick', 'home', outSide, bs.looseReason || 'out');
          }
          return;
        } else if (nx <= -this.PITCH.halfW || nx >= this.PITCH.halfW) {
          // 左右のタッチラインを割った！最後に触ったチームの相手のスローインで再開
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

        // 誰かが近づいたら拾う（トラップミス直後のごく短い瞬間はこぼれ球が視覚的に見えるよう待機）
        if (bs.loosePickupDelay <= 0) {
          for (const p of this.players) {
            if (p.sentOff || p.stunTimer > 0) continue;
            if (dist2D(p.x, p.z, nx, nz) < 1.85 && ny < 1.5) {
              if (p.isGK) {
                this._restartByKeeper(p);
              } else {
                bs.mode = 'carried';
                bs.carrier = p;
                bs.lastTeam = p.team;
                bs.lastTouchTeam = p.team;
                this.enemyActionCooldown = 1.0;
                this._clearMoveTarget();
              }
              return;
            }
          }
        }
      }
    }

    /** 敵ボール保持者の判断AI（基本は自動ドリブル、状況でパス・シュート・ひっさつシュート） */
    _runEnemyCarrierAI(carrier) {
      const distToHomeGoal = this.PITCH.halfL - carrier.z;

      // テンション100%で自陣を越えていたら「ひっさつシュート」発動！
      if (this.tension.away >= this.cfg.TENSION.max && carrier.z > -4) {
        this.enemyActionCooldown = 1.4;
        this._initiateShot(carrier);
        return;
      }

      // ペナルティエリア付近に入ったらシュートを狙う
      if (distToHomeGoal <= this.PITCH.penaltyD + 3.5 && Math.abs(carrier.x) <= 17) {
        if (Math.random() < 0.72 || distToHomeGoal <= this.PITCH.goalAreaD + 2.5) {
          this.enemyActionCooldown = 1.4;
          this._initiateShot(carrier);
          return;
        }
      }

      // まれにミドルレンジからもシュート
      if (distToHomeGoal <= 26 && Math.random() < 0.16) {
        this.enemyActionCooldown = 1.4;
        this._initiateShot(carrier);
        return;
      }

      // 前方やオープンな味方がいるとき（プレス中・深いサイドからの折り返し・フリー味方）はパスで展開
      const closeBlue = this.homePlayers.some(h => !h.sentOff && !h.isGK && dist2D(h.x, h.z, carrier.x, carrier.z) < 6.5);
      const deepWing = distToHomeGoal < 11 && Math.abs(carrier.x) > 15;
      const tryPassProb = (closeBlue || deepWing) ? 0.62 : 0.22;
      if (Math.random() < tryPassProb) {
        let bestTarget = null;
        let bestScore = -Infinity;
        for (const a of this.awayPlayers) {
          if (a.sentOff || a === carrier || a.isGK || a.stunTimer > 0) continue;
          const d = dist2D(carrier.x, carrier.z, a.x, a.z);
          if (d < 6.5 || d > 27) continue;
          const safety = this._evaluatePassSafety(carrier, a);
          if (safety < 0.42) continue;
          const fwdGain = a.z - carrier.z;
          if (!closeBlue && !deepWing && fwdGain < 2.5) continue;
          const score = safety * 22 + fwdGain * 1.15 - Math.abs(d - 13) * 0.35 + Math.random() * 2.5;
          if (score > bestScore) {
            bestScore = score;
            bestTarget = a;
          }
        }
        if (bestTarget) {
          this._executePass(carrier, bestTarget);
          this.enemyActionCooldown = 1.55;
          return;
        }
      }

      this.enemyActionCooldown = 0.85 + Math.random() * 0.55;
    }

    /**
     * 攻撃側チーム（敵味方共通）のボール保持者以外のフィールド選手に対して、
     * 「パスコースが通りやすく・敵マークを外し・味方同士の位置もパス角度も被らない」移動先を算出
     */
    _updateAttackSupportTargets(anchor) {
      const team = anchor.team;
      const fwd = team === 'home' ? -1 : 1; // ホーム:-Z方向、アウェイ:+Z方向へ攻撃
      const halfW = this.PITCH.halfW;
      const halfL = this.PITCH.halfL;
      const targetGoalZ = team === 'home' ? -halfL : halfL;
      const ownGoalZ = -targetGoalZ;

      const teamList = team === 'home' ? this.homePlayers : this.awayPlayers;
      const enemyList = team === 'home' ? this.awayPlayers : this.homePlayers;
      const enemies = enemyList.filter(e => !e.sentOff && !e.isGK && e.stunTimer <= 0);

      // 役割優先順位を固定してフレーム間の入れ替わり・フラつきを防止
      const roleOrder = { ST: 0, LW: 1, RW: 2, LCM: 3, RCM: 4, CM: 5, LB: 6, RB: 7, LCB: 8, RCB: 9 };
      const mates = teamList
        .filter(p => !p.sentOff && !p.isGK && p !== anchor)
        .sort((a, b) => (roleOrder[a.role] !== undefined ? roleOrder[a.role] : 10) - (roleOrder[b.role] !== undefined ? roleOrder[b.role] : 10));

      // GK保持中はゴール前から前線へ広く展開できるよう基準Zを前へ寄せる
      const refZ = anchor.isGK ? (ownGoalZ + fwd * 22) : anchor.z;
      const distToOppGoal = Math.max(2, (targetGoalZ - refZ) * fwd);
      const distFromOwnGoal = Math.max(2, (refZ - ownGoalZ) * fwd);
      const fwdScale = clamp((distToOppGoal - 5) / 14, 0.25, 1.0);
      const backScale = clamp((distFromOwnGoal - 6) / 14, 0.18, 1.0);

      const interceptNeed = this.cfg.DEFENSE.interceptRadius + 1.25;
      const minX = -halfW + 3.0;
      const maxX = halfW - 3.0;
      const minZ = -halfL + 3.8;
      const maxZ = halfL - 3.8;

      // 既に割り当てた味方のターゲット座標・角度リスト（かぶり防止の基準）
      const assigned = [];
      const offsets = [
        [0, 0],
        [-5.2, 0], [5.2, 0],
        [0, fwd * 4.8], [0, -fwd * 4.6],
        [-4.5, fwd * 4.0], [4.5, fwd * 4.0],
        [-4.5, -fwd * 3.8], [4.5, -fwd * 3.8]
      ];

      for (let mIdx = 0; mIdx < mates.length; mIdx++) {
        const m = mates[mIdx];
        const isFrontMid = (m.role === 'ST' || m.role === 'LW' || m.role === 'RW' || m.role === 'LCM' || m.role === 'RCM' || m.role === 'CM');

        // 役割別の基準サポート座標（ボール保持者の位置＋作戦の前線押し上げ補正に応じてパス三角形を作る）
        const tacticFwdShift = team === 'home' ? (this.getHomeTacticDef().supportFwdBonus || 0) : 0;
        let prefX;
        let fwdOff;
        if (m.role === 'ST') {
          fwdOff = 11.5 * fwdScale + tacticFwdShift;
          prefX = Math.abs(anchor.x) < 6.5 ? (anchor.x >= 0 ? -5.8 : 5.8) : clamp(-anchor.x * 0.25, -5.5, 5.5);
        } else if (m.role === 'LW' || m.role === 'RW') {
          fwdOff = 9.6 * fwdScale + tacticFwdShift;
          prefX = m.homeX * 0.72 + anchor.x * 0.20;
          if (Math.abs(prefX - anchor.x) < 6.5) {
            if (Math.abs(anchor.x) > 13 && anchor.x * m.homeX > 0) {
              // 保持者がすでに同じサイド際にいるときは内側のハーフスペースへ切り込んでパスコースを作る
              prefX = anchor.x - (m.homeX >= 0 ? 9.0 : -9.0);
            } else {
              prefX += (m.homeX >= 0 ? 5.5 : -5.5);
            }
          }
        } else if (m.role === 'LCM' || m.role === 'RCM') {
          fwdOff = 4.2 * fwdScale + tacticFwdShift * 0.8;
          prefX = m.homeX * 0.76 + anchor.x * 0.22;
        } else if (m.role === 'CM') {
          fwdOff = (anchor.isGK ? 0.5 : (-5.2 * backScale)) + tacticFwdShift * 0.6;
          prefX = clamp(-anchor.x * 0.38, -8.5, 8.5);
        } else if (m.role === 'LB' || m.role === 'RB') {
          fwdOff = (anchor.isGK ? -6.5 : (-8.6 * backScale)) + tacticFwdShift * 0.5;
          prefX = m.homeX * 0.85 + anchor.x * 0.14;
        } else {
          // LCB / RCB
          fwdOff = (anchor.isGK ? -11.5 : (-15.5 * backScale)) + tacticFwdShift * 0.4;
          prefX = m.homeX * 0.90 + anchor.x * 0.12;
        }

        const baseX = clamp(prefX, minX, maxX);
        const baseZ = clamp(refZ + fwd * fwdOff, minZ, maxZ);

        let bestX = baseX;
        let bestZ = baseZ;
        let bestScore = -Infinity;
        let bestAngle = Math.atan2(baseX - anchor.x, baseZ - anchor.z);
        let bestDCar = dist2D(anchor.x, anchor.z, baseX, baseZ);

        // 周辺9候補＋現在ターゲット維持（ヒステリシス）を評価して最適ポケットを選ぶ
        const totalCands = offsets.length + 1;
        for (let c = 0; c < totalCands; c++) {
          let tx, tz;
          if (c < offsets.length) {
            tx = clamp(baseX + offsets[c][0], minX, maxX);
            tz = clamp(baseZ + offsets[c][1], minZ, maxZ);
          } else {
            tx = clamp(m.supportTargetX, minX, maxX);
            tz = clamp(m.supportTargetZ, minZ, maxZ);
          }

          const dCar = dist2D(anchor.x, anchor.z, tx, tz);
          const candAngle = Math.atan2(tx - anchor.x, tz - anchor.z);

          // 1. パスコースの通りやすさ（インターセプト回避）
          const laneClear = this._computePassLaneClearance(anchor.x, anchor.z, tx, tz, enemies);
          let score = Math.min(laneClear, 7.5) * 4.4;
          if (laneClear < interceptNeed) {
            score -= 28 * (1 - laneClear / interceptNeed);
          }

          // 2. 相手DFからのマーク外し（フリースペース確保）
          let minEnemyDist = 12;
          for (let eIdx = 0; eIdx < enemies.length; eIdx++) {
            const ed = dist2D(enemies[eIdx].x, enemies[eIdx].z, tx, tz);
            if (ed < minEnemyDist) minEnemyDist = ed;
          }
          score += Math.min(minEnemyDist, 8.0) * 2.4;
          if (minEnemyDist < 4.6) {
            score -= 18 * (1 - minEnemyDist / 4.6);
          }

          // 3. ボール保持者との適正距離（近すぎて密集／遠すぎて届かないを回避）
          if (dCar < 7.4) {
            score -= 38 * (1 - dCar / 7.4);
          }
          const maxIdeal = isFrontMid ? 22.0 : 30.0;
          if (dCar > maxIdeal) {
            score -= (dCar - maxIdeal) * (isFrontMid ? 1.15 : 0.70);
          }

          // 4. 他の味方との距離＆パス角度のかぶり防止
          for (let aIdx = 0; aIdx < assigned.length; aIdx++) {
            const other = assigned[aIdx];
            const dMate = dist2D(tx, tz, other.x, other.z);
            if (dMate < 8.6) {
              score -= 70 * (1 - dMate / 8.6);
            }
            // パス射程内の味方同士が同じ直線パスコース上に並ぶのを防ぐ
            if (dCar < 26 && other.dCar < 26) {
              const angDiff = Math.abs(Math.atan2(Math.sin(candAngle - other.angle), Math.cos(candAngle - other.angle)));
              if (angDiff < 0.45) {
                score -= 30 * (1 - angDiff / 0.45);
              }
            }
          }

          // 5. フォーメーション基準位置の尊重＋移動の滑らかさ（ヒステリシス）＋縦画面視認性
          score -= dist2D(tx, tz, baseX, baseZ) * 0.82;
          const dPrev = dist2D(tx, tz, m.supportTargetX, m.supportTargetZ);
          if (dPrev < 5.5) {
            score += (5.5 - dPrev) * 0.55;
          }
          if (isFrontMid && Math.abs(tx - anchor.x) <= 17.5) {
            score += 2.2;
          }

          if (score > bestScore) {
            bestScore = score;
            bestX = tx;
            bestZ = tz;
            bestAngle = candAngle;
            bestDCar = dCar;
          }
        }

        m.supportTargetX = bestX;
        m.supportTargetZ = bestZ;
        assigned.push({ x: bestX, z: bestZ, angle: bestAngle, dCar: bestDCar });
      }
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

      // 攻撃側チーム（敵味方とも）のパス受けサポート配置を一定間隔または保持者変更時に更新
      const supportAnchor =
        carrier ||
        (bs.mode === 'gkHold' && bs.carrier ? bs.carrier : null) ||
        ((bs.mode === 'pass' || bs.mode === 'lobPass' || bs.mode === 'gkThrow') && bs.toPlayer && !bs.toPlayer.sentOff ? bs.toPlayer : null);
      if (supportAnchor) {
        if (this._lastSupportAnchor !== supportAnchor) {
          this._lastSupportAnchor = supportAnchor;
          this._supportUpdateTimer = 0;
        }
        this._supportUpdateTimer -= dt;
        if (this._supportUpdateTimer <= 0) {
          this._updateAttackSupportTargets(supportAnchor);
          this._supportUpdateTimer = 0.22;
        }
      } else {
        this._lastSupportAnchor = null;
      }

      // 並走守備をする味方人数を作戦に応じて切替（せめる:2人 / バランス:3人 / まもる:4人）
      let shadowSlotMap = null;
      if (carrier && carrier.team === 'away') {
        const shadowMax = this.getHomeTacticDef().defShadowCount || 3;
        const topDefs = this.homePlayers
          .filter(p => !p.sentOff && !p.isGK && p.stunTimer <= 0 && p.slideTimer <= 0)
          .sort((a, b) => dist2D(a.x, a.z, carrier.x, carrier.z) - dist2D(b.x, b.z, carrier.x, carrier.z))
          .slice(0, shadowMax)
          .sort((a, b) => a.x - b.x);
        shadowSlotMap = new Map();
        const offsetPresets = {
          1: [0],
          2: [-3.4, 3.4],
          3: [-4.4, 0, 4.4],
          4: [-5.8, -1.9, 1.9, 5.8]
        };
        const offsets = offsetPresets[topDefs.length] || [0];
        for (let k = 0; k < topDefs.length; k++) {
          shadowSlotMap.set(topDefs[k], offsets[k]);
        }
      }

      // 敵チームの守備チェイス対象を最寄り最大2人までに制限（中盤の団子化を防止）
      let enemyChaseSet = null;
      if (carrier && carrier.team === 'home') {
        const chasers = this.awayPlayers
          .filter(p => !p.sentOff && !p.isGK && p.stunTimer <= 0 && p.slideTimer <= 0 && dist2D(p.x, p.z, carrier.x, carrier.z) < 15)
          .sort((a, b) => dist2D(a.x, a.z, carrier.x, carrier.z) - dist2D(b.x, b.z, carrier.x, carrier.z))
          .slice(0, 2);
        enemyChaseSet = new Set(chasers);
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

        // 1.5. スローイン／シュートの投げ・蹴り終わり余韻中（その場でフォロースルーしてボールを見送る）
        if (p.throwFollowTimer > 0) {
          p.throwFollowTimer = Math.max(0, p.throwFollowTimer - dt);
          const lookAng = Math.atan2(bx - p.x, bz - p.z);
          p.rotY = lerpAngle(p.rotY, lookAng, Math.min(1, dt * 6));
          if (p.throwFollowTimer < 0.26) {
            const insideX = clamp(p.x, -this.PITCH.halfW + 1.2, this.PITCH.halfW - 1.2);
            p.x += (insideX - p.x) * Math.min(1, dt * 8);
          }
          p.char.root.position.set(p.x, 0, p.z);
          p.char.root.rotation.y = p.rotY;
          SoccerGame.MatchAssets.updateMatchCharacter(p.char, dt, this.clockTime + i * 0.3);
          continue;
        }

        if (p.shotFollowTimer > 0) {
          p.shotFollowTimer = Math.max(0, p.shotFollowTimer - dt);
          const lookAng = Math.atan2(bx - p.x, bz - p.z);
          p.rotY = lerpAngle(p.rotY, lookAng, Math.min(1, dt * 6));
          p.char.root.position.set(p.x, 0, p.z);
          p.char.root.rotation.y = p.rotY;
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

                // クリーンなボール奪取成功！奪った選手は好プレーで大きく上昇、奪われた側も控えめに闘志アップ
                this._resetPassCombo();
                this._addTension(p.team, this.cfg.TENSION.onStealSuccess, { reason: 'steal' });
                this._addTension(victim.team, this.cfg.TENSION.onBallStolen, { reason: 'lost' });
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
                if (p.team === 'home') {
                  this._triggerCrowdCheer(true, ['ナイス!!', 'イケーッ!!', 'ワァァァーッ!!']);
                }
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
          if (p.char.action.type !== 'keeperDive' && p.char.action.type !== 'gkCatch' && p.char.action.type !== 'gkHoldBall' && p.char.action.type !== 'gkThrow') {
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

            // 目の前の敵をわずかに避ける自然なドリブル誘導（退場選手は除外）
            const enemies = p.team === 'home' ? this.awayPlayers : this.homePlayers;
            for (const e of enemies) {
              if (e.sentOff || e.isGK || e.stunTimer > 0) continue;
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

          // ゴールライン直前で突き抜けないようクランプ（タッチライン外への意図的タップ時のみライン際まで許可）
          const minZ = p.team === 'home' ? -this.PITCH.halfL + 3.2 : -this.PITCH.halfL + 2.0;
          const maxZ = p.team === 'home' ? this.PITCH.halfL - 2.0 : this.PITCH.halfL - 3.2;
          const xBound = (p.team === 'home' && this.moveTarget && this.moveTarget.allowTouchOut)
            ? (this.PITCH.halfW + 0.6)
            : (this.PITCH.halfW - 1.8);
          p.x = clamp(p.x + vx * dt, -xBound, xBound);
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

        // 6. パス／ロブパスの受け手はボール落下点へ全力で向かう（ダイレクト予約中はさらにスピードアップして飛び込む！）
        if ((bs.mode === 'pass' || bs.mode === 'lobPass' || bs.mode === 'gkThrow') && bs.toPlayer === p) {
          const chaseSpd = bs.mode === 'lobPass'
            ? (bs.directShotQueued ? this.cfg.SPEED.chaseRun * 1.38 : this.cfg.SPEED.chaseRun)
            : (this.cfg.SPEED.supportRun * 1.15);
          this._movePlayerToward(p, bs.endPos.x, bs.endPos.z, chaseSpd, dt);
          SoccerGame.MatchAssets.updateMatchCharacter(p.char, dt, this.clockTime + i * 0.3);
          continue;
        }

        // 7. パス飛翔中：軌道近くの敵が少しだけインターセプトを狙って寄る（通常パスはその回のランダム速度に応じて寄り幅をバランス調整）
        if ((bs.mode === 'pass' || bs.mode === 'lobPass') && bs.lastTeam !== p.team) {
          const isLob = bs.mode === 'lobPass';
          const targetX = isLob ? bs.endPos.x : bx;
          const targetZ = isLob ? bs.endPos.z : bz;
          const dBall = dist2D(p.x, p.z, targetX, targetZ);
          const ratio01 = clamp(((bs.speedMult || 1) - 0.5) / 0.5, 0, 1);
          const chaseRadius = isLob ? 6.8 : (4.8 + ratio01 * 2.0);
          if (dBall < chaseRadius) {
            const chaseRate = isLob ? 0.85 : (0.48 + ratio01 * 0.37);
            this._movePlayerToward(p, targetX, targetZ, this.cfg.SPEED.supportRun * chaseRate, dt);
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

        // 8.5. 攻撃側チームの保持者以外のメンバー（敵味方とも）：パスを受けやすく重ならない位置へ移動！
        if (supportAnchor && p.team === supportAnchor.team && p !== supportAnchor) {
          this._movePlayerToward(p, p.supportTargetX, p.supportTargetZ, this.cfg.SPEED.supportRun * 1.12, dt);
          SoccerGame.MatchAssets.updateMatchCharacter(p.char, dt, this.clockTime + i * 0.3);
          continue;
        }

        // 9. 守備時の並走ロジック（敵がボール保持時、味方3人が左・中・右へ綺麗に広がって並走！）
        if (shadowSlotMap && shadowSlotMap.has(p) && carrier) {
          const d = dist2D(p.x, p.z, carrier.x, carrier.z);
          const desiredDist = 5.6;
          const slotOffset = shadowSlotMap.get(p);
          let tx = clamp(carrier.x + slotOffset, -this.PITCH.halfW + 2, this.PITCH.halfW - 2);
          let tz = clamp(carrier.z + desiredDist, -this.PITCH.halfL + 4, this.PITCH.halfL - 5);
          if (d < this.cfg.DEFENSE.shadowDistMin) {
            // 近すぎたら少し距離を保つ（勝手には奪わずプレイヤーのタップを待つ）
            const ang = Math.atan2(p.x - carrier.x, p.z - carrier.z);
            tx = carrier.x + Math.sin(ang) * desiredDist;
            tz = carrier.z + Math.cos(ang) * desiredDist;
          }
          this._movePlayerToward(p, tx, tz, this.cfg.SPEED.supportRun * 1.15, dt);
          SoccerGame.MatchAssets.updateMatchCharacter(p.char, dt, this.clockTime + i * 0.3);
          continue;
        }

        // 10. 敵チームの守備チェイス（自チームがボール保持時、一番近い敵最大2人が寄せてくる）
        if (enemyChaseSet && enemyChaseSet.has(p) && carrier) {
          this._movePlayerToward(p, carrier.x, carrier.z - 1.2, this.cfg.SPEED.supportRun * 0.98, dt);
          SoccerGame.MatchAssets.updateMatchCharacter(p.char, dt, this.clockTime + i * 0.3);
          continue;
        }

        // 11. フォーメーション＆作戦（4-3-3／3-3-4／5-3-2）連動移動（ボール位置に応じて押し上げ・押し下げ）
        const attackShift = p.team === 'home'
          ? (bs.lastTeam === 'home' ? -13 : 6)
          : (bs.lastTeam === 'away' ? 13 : -6);
        const homeLineShift = p.team === 'home' ? (this.getHomeTacticDef().lineShiftZ || 0) : 0;
        const dynamicZ = clamp(
          p.homeZ + homeLineShift + ballZRatio * 18 + attackShift * 0.55,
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
        if (
          p.char.action.type !== 'run' &&
          p.char.action.type !== 'kick' &&
          p.char.action.type !== 'bump' &&
          p.char.action.type !== 'throwInThrow' &&
          p.char.action.type !== 'shootKick' &&
          p.char.action.type !== 'headJump' &&
          p.char.action.type !== 'liftKick'
        ) {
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

      this.phase = 'foulPause';
      this.phaseTimer = refCardMode === 'secondYellow' ? 2.75 : (refCardMode ? 2.35 : 1.9);
      this.phaseMaxWait = 9.5; // 約4秒のファウル／カード実況を確実に鳴らし切る上限
      this.voiceDoneDelay = 0.25;
      this._emitHUD(true);
    }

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
    }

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
    }

    _separateOverlappingPlayers(dt) {
      const carrier = this.ballState.mode === 'carried' ? this.ballState.carrier : null;
      const halfW = this.PITCH.halfW - 1.5;
      const halfL = this.PITCH.halfL - 1.5;
      const clampZFor = (p, z) => {
        if (p === carrier) {
          const minZ = p.team === 'home' ? -this.PITCH.halfL + 3.2 : -this.PITCH.halfL + 2.0;
          const maxZ = p.team === 'home' ? this.PITCH.halfL - 2.0 : this.PITCH.halfL - 3.2;
          return clamp(z, minZ, maxZ);
        }
        return clamp(z, -halfL, halfL);
      };
      for (let i = 0; i < this.players.length; i++) {
        const a = this.players[i];
        if (a.sentOff || a.isGK || a.throwFollowTimer > 0 || a.shotFollowTimer > 0) continue;
        for (let j = i + 1; j < this.players.length; j++) {
          const b = this.players[j];
          if (b.sentOff || b.isGK || b.throwFollowTimer > 0 || b.shotFollowTimer > 0) continue;
          const sameTeam = (a.team === b.team);
          const minSep = (sameTeam && a.slideTimer <= 0 && b.slideTimer <= 0 && a.stunTimer <= 0 && b.stunTimer <= 0) ? 3.5 : 1.9;
          const dx = b.x - a.x;
          const dz = b.z - a.z;
          const dSq = dx * dx + dz * dz;
          if (dSq < minSep * minSep) {
            const d = dSq > 0.0001 ? Math.sqrt(dSq) : 0.01;
            const nx = dSq > 0.0001 ? (dx / d) : ((i % 2 === 0) ? 1 : -1);
            const nz = dSq > 0.0001 ? (dz / d) : 0;
            const push = (minSep - d) * Math.min(1, dt * (sameTeam ? 6.5 : 8));
            if (sameTeam && a === carrier) {
              b.x = clamp(b.x + nx * push, -halfW, halfW);
              b.z = clampZFor(b, b.z + nz * push);
              b.char.root.position.set(b.x, 0, b.z);
            } else if (sameTeam && b === carrier) {
              a.x = clamp(a.x - nx * push, -halfW, halfW);
              a.z = clampZFor(a, a.z - nz * push);
              a.char.root.position.set(a.x, 0, a.z);
            } else {
              a.x = clamp(a.x - nx * push * 0.5, -halfW, halfW);
              a.z = clampZFor(a, a.z - nz * push * 0.5);
              b.x = clamp(b.x + nx * push * 0.5, -halfW, halfW);
              b.z = clampZFor(b, b.z + nz * push * 0.5);
              a.char.root.position.set(a.x, 0, a.z);
              b.char.root.position.set(b.x, 0, b.z);
            }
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
      if (!best) {
        // 全員一時転倒中なら非退場フィールド選手へフォールバック
        for (const p of this.players) {
          if (p.sentOff || p.isGK) continue;
          const d = dist2D(p.x, p.z, bx, bz);
          if (d < minD) {
            minD = d;
            best = p;
          }
        }
      }
      if (best) {
        this.ballState.mode = 'carried';
        this.ballState.carrier = best;
        this.ballState.lastTeam = best.team;
        this.ballState.lastTouchTeam = best.team;
        if (best.team === 'away') this.enemyActionCooldown = 1.0;
      } else {
        // フィールド選手0人の極端ケースでもパス状態で永久停止しないようルーズボールへ移行
        this.ballState.mode = 'loose';
        this.ballState.carrier = null;
        this.ballState.looseVx = -bx * 0.15;
        this.ballState.looseVy = 2.6;
        this.ballState.looseVz = -bz * 0.15;
      }
    }

    /** 足元リング・頭上マーカー・相手ゴールガイドの演出更新 */
    _updateVisualGuides() {
      const bs = this.ballState;
      const carrier = bs.mode === 'carried' ? bs.carrier : null;
      const homeAttack = carrier && carrier.team === 'home';
      const awayAttack = carrier && carrier.team === 'away';
      const homeDirectChance = this.phase === 'playing' && bs.mode === 'lobPass' && bs.lastTeam === 'home' && bs.directShotEligible;
      const specialReady = this.tension.home >= this.cfg.TENSION.max;

      // 相手ゴールタップガイド（ゴールキック・スローイン中は表示せず、攻撃・FK・CK・ダイレクトチャンス時に表示）
      const showGoalGuide = (Boolean(homeAttack) && this.phase !== 'goalKick' && this.phase !== 'throwIn') || homeDirectChance;
      this.goalTapGuide.group.visible = showGoalGuide;
      if (showGoalGuide) {
        const pulse = 0.5 + 0.5 * Math.sin(this.clockTime * ((specialReady || homeDirectChance) ? 14 : 6));
        const guideCol = homeDirectChance
          ? (bs.directShotQueued ? '#4ade80' : (specialReady ? '#f97316' : '#fde047'))
          : (specialReady ? '#f97316' : '#fde047');
        this.goalTapGuide.barMat.color.set(guideCol);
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
        const isDirectTarget = homeDirectChance && p === bs.toPlayer;
        p.marker.visible = isCarrier || p.chaseCarrier || isDirectTarget;
        if (p.marker.visible) {
          p.marker.position.y = 2.85 + Math.sin(this.clockTime * 8) * 0.16;
          if (isDirectTarget) {
            p.marker.material.color.set(bs.directShotQueued ? '#4ade80' : '#fde047');
          } else {
            p.marker.material.color.set(p.chaseCarrier ? '#22d3ee' : (p.team === 'home' ? '#fde047' : '#ef4444'));
          }
        }

        if (isDirectTarget) {
          p.ring.visible = true;
          p.ring.material.color.set(bs.directShotQueued ? '#4ade80' : '#fde047');
          p.ring.material.opacity = 0.95;
          p.ring.scale.setScalar(1.12 + Math.sin(this.clockTime * 12) * 0.14);
        } else if (isCarrier) {
          p.ring.visible = true;
          p.ring.material.color.set(p.team === 'home' ? (specialReady ? '#fde047' : '#38bdf8') : '#ef4444');
          p.ring.material.opacity = 0.9;
          p.ring.scale.setScalar(1.05 + Math.sin(this.clockTime * 9) * 0.1);
        } else if (p.team === 'home' && !p.isGK && p.stunTimer <= 0 && (homeAttack || (awayAttack && this.phase === 'playing'))) {
          // タップ可能な味方の足元を芝生に埋もれない高コントラスト色でガイド表示
          const isHomeSetPiece =
            (this.phase === 'freeKick' && this.freeKick.team === 'home') ||
            ((this.phase === 'cornerKick' || this.phase === 'goalKick' || this.phase === 'throwIn') && this.setPiece.team === 'home');
          const guideRadius = (this.phase === 'goalKick' || this.phase === 'cornerKick')
            ? 48
            : (this.phase === 'throwIn' ? 32 : (isHomeSetPiece ? 34 : 28));
          const nearBall = dist2D(p.x, p.z, this.ball.group.position.x, this.ball.group.position.z) < guideRadius;
          p.ring.visible = nearBall || p.chaseCarrier;
          if (p.chaseCarrier) {
            p.ring.material.color.set('#22d3ee');
            p.ring.material.opacity = 0.95;
            p.ring.scale.setScalar(1.2);
          } else if (awayAttack) {
            // 守備時は芝生の緑と明確に対比する明るいレモンイエローで脈動表示
            p.ring.material.color.set('#fef08a');
            p.ring.material.opacity = 0.82;
            p.ring.scale.setScalar(0.96 + Math.sin(this.clockTime * 7 + p.index) * 0.08);
          } else {
            // 攻撃時のパス可能味方は明るい水色リングでくっきり表示
            p.ring.material.color.set(isHomeSetPiece ? '#38bdf8' : '#7dd3fc');
            p.ring.material.opacity = isHomeSetPiece ? 0.86 : 0.74;
            p.ring.scale.setScalar(isHomeSetPiece ? 1.06 : 0.98);
          }
        } else {
          p.ring.visible = false;
        }
      }
    }

    _finishMatch(winnerTeam, byPK) {
      this.phase = 'finished';
      this.lastCountdownSec = 0;
      this.sound.setBgmTempo(1.0);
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

    /** 試合中のダイナミック追従カメラ（縦向きFire HD 8でも左右端のボールを絶対に画面外へ逃さない追従） */
    _updateMatchCamera(dt) {
      const bx = this.ball.group.position.x;
      const by = this.ball.group.position.y;
      const bz = this.ball.group.position.z;
      const bs = this.ballState;
      const isPortrait = this.camera.aspect < 0.95;
      const halfW = this.PITCH.halfW;

      // コーナーキック中はキッカー・ゴール前ボックス・ゴールが一画面に収まる引きカメラにする
      if (this.phase === 'cornerKick') {
        const sp = this.setPiece;
        const cSide = sp.side >= 0 ? 1 : -1;
        const isNorth = sp.team === 'home';
        const targetGoalZ = isNorth ? -this.PITCH.halfL : this.PITCH.halfL;
        const camY = isPortrait ? 33.5 : 24.5;
        const camZ = isNorth ? (targetGoalZ + 31.0) : (targetGoalZ + 26.5);
        const lookZ = isNorth ? (targetGoalZ + 8.5) : (targetGoalZ - 8.5);
        this._camTargetPos.set(cSide * (isPortrait ? 14.2 : 12.0), camY, camZ);
        this._camLookAt.set(cSide * (isPortrait ? 13.0 : 9.5), 1.2, lookZ);
      } else if (this.phase === 'goalKick') {
        // ゴールキック中はGKと前方のパス受け手が見渡せる視野にする
        const sp = this.setPiece;
        const isHomeGK = sp.team === 'home';
        const camY = isPortrait ? 27.5 : 22.0;
        if (isHomeGK) {
          this._camTargetPos.set(clamp(sp.spotX * 0.75, -10, 10), camY, 61.5);
          this._camLookAt.set(clamp(sp.spotX * 0.5, -8, 8), 1.1, 25.0);
        } else {
          this._camTargetPos.set(clamp(sp.spotX * 0.75, -10, 10), camY, -14.0);
          this._camLookAt.set(clamp(sp.spotX * 0.5, -8, 8), 1.1, -34.0);
        }
      } else if (this.phase === 'throwIn') {
        // スローイン中はタッチライン外のスロワーとピッチ内側の受け手たちが一画面に収まる視点にする
        const sp = this.setPiece;
        const tSide = sp.side >= 0 ? 1 : -1;
        const camY = isPortrait ? 27.5 : 22.0;
        const camX = tSide * (isPortrait ? 20.5 : 16.5);
        const lookX = tSide * (isPortrait ? 19.0 : 14.5);
        const lookShiftZ = sp.team === 'home' ? -4.5 : 2.5;
        this._camTargetPos.set(camX, camY, clamp(sp.spotZ + 25.0, -18, 62));
        this._camLookAt.set(lookX, 1.3, clamp(sp.spotZ + lookShiftZ, -this.PITCH.halfL + 4, this.PITCH.halfL - 4));
      } else if (bs.mode === 'shot' && bs.isSpecial && (bs.specialId === 'galaxy_meteor' || bs.specialId === 'miracle_rainbow')) {
        const camY = (isPortrait ? 22.0 : 18.5) + by * 0.32;
        // サイド端から撃ってもボールが見切れないよう、ピッチ中央側へ少しだけ振る
        const inwardDir = bx >= 0 ? -1 : 1;
        const sideShift = (bs.specialId === 'miracle_rainbow' ? 1.0 : 0.75) * (isPortrait ? 5.5 : 10.0);
        this._camTargetPos.set(
          clamp(bx * (isPortrait ? 0.86 : 0.64) + inwardDir * sideShift, -(halfW - 0.5), halfW - 0.5),
          camY,
          clamp(bz + 26.5, -14, 66)
        );
        this._camLookAt.set(
          clamp(bx * (isPortrait ? 0.90 : 0.72), -(halfW - 1.2), halfW - 1.2),
          Math.max(1.6, by * 0.56),
          clamp(bz * 0.62 + bs.goalZ * 0.38, -this.PITCH.halfL, this.PITCH.halfL)
        );
      } else if (bs.mode === 'shot' && bs.shotTeam === 'away') {
        // 敵シュート飛来時はサイドからのシュートも含め、ボールと自ゴールを確実にフレーム内へ収める
        const pullBack = bs.isSpecial ? 24 : 19.5;
        const camH = bs.isSpecial ? 17.5 : 14.2;
        const camX = isPortrait
          ? clamp(bx * 0.92, -(halfW - 0.8), halfW - 0.8)
          : clamp(bx * 0.72, -(halfW - 4.0), halfW - 4.0);
        const lookX = isPortrait
          ? clamp(bx * 0.88, -(halfW - 1.5), halfW - 1.5)
          : clamp(bx * 0.68, -(halfW - 5.0), halfW - 5.0);
        this._camTargetPos.set(camX, camH, clamp(bz + pullBack, 26, 62));
        this._camLookAt.set(lookX, 1.8, Math.min(this.PITCH.halfL, bz + 4));
      } else {
        const isHomeAttack = bs.lastTeam === 'home';
        const lookShiftZ = isHomeAttack ? -8.5 : 3.0;
        const camOffsetZ = isHomeAttack ? 23.5 : 26.5;
        const camY = isPortrait ? 25.5 : 21.5;

        // 縦向き画面は横の視野が狭いため、タッチライン際（±28m）までしっかり横追従してボールを見失わないようにする
        const camX = isPortrait
          ? clamp(bx * 0.96, -halfW, halfW)
          : clamp(bx * 0.80, -(halfW - 3.5), halfW - 3.5);
        const lookX = isPortrait
          ? clamp(bx * 0.92, -(halfW - 1.0), halfW - 1.0)
          : clamp(bx * 0.76, -(halfW - 4.5), halfW - 4.5);

        this._camTargetPos.set(
          camX,
          camY,
          clamp(bz + camOffsetZ, -20, 62)
        );
        this._camLookAt.set(
          lookX,
          1.1,
          clamp(bz + lookShiftZ, -this.PITCH.halfL, this.PITCH.halfL - 2)
        );
      }

      const posSmooth = Math.min(1, dt * 7.2);
      const lookSmooth = Math.min(1, dt * 9.5);
      this.camera.position.lerp(this._camTargetPos, posSmooth);
      this._camCurLook.lerp(this._camLookAt, lookSmooth);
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
      const proj = this._projectWorld(wx, wy, wz);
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
        const pkProg = bs.t / Math.max(0.05, bs.dur);
        uiMode = (!this.pk.tapSaved && pkProg < bs.pGkPlane) ? 'catch' : 'pkEnemyAim';
      } else if (this.phase === 'specialClash') {
        uiMode = 'specialClash';
      } else if (this.phase === 'specialClashSave') {
        uiMode = 'specialClashSave';
      } else if (this.phase === 'freeKick') {
        uiMode = this.freeKick.team === 'home' ? 'freeKickHome' : 'freeKickAway';
      } else if (this.phase === 'cornerKick') {
        uiMode = this.setPiece.team === 'home' ? 'cornerKickHome' : 'cornerKickAway';
      } else if (this.phase === 'goalKick') {
        uiMode = this.setPiece.team === 'home' ? 'goalKickHome' : 'goalKickAway';
      } else if (this.phase === 'throwIn') {
        uiMode = this.setPiece.team === 'home' ? 'throwInHome' : 'throwInAway';
      } else if (this.phase === 'playing') {
        if (
          bs.mode === 'shot' &&
          bs.shotTeam === 'away' &&
          !bs.isSpecial &&
          !bs.caughtByTap &&
          !bs.goalLineChecked &&
          bs.shotOutcome !== 'post' &&
          bs.shotOutcome !== 'missOut'
        ) {
          uiMode = 'catch';
        } else if (bs.mode === 'lobPass' && bs.lastTeam === 'home' && bs.directShotEligible) {
          uiMode = bs.directShotQueued ? 'directReady' : 'directChance';
        } else if (carrier && carrier.team === 'home') {
          uiMode = 'attack';
        } else if (carrier && carrier.team === 'away') {
          uiMode = 'defense';
        }
      }

      const isHotChance = Boolean(
        uiMode === 'attack' &&
        carrier &&
        this.cfg.computeNormalShotGoalChance(carrier.x, carrier.z, -this.PITCH.halfL).isHot
      );
      const carrierFarFromGoal = Boolean(uiMode === 'attack' && carrier && carrier.z > -16);
      const passOrigin = uiMode === 'attack'
        ? carrier
        : (uiMode === 'freeKickHome' ? this.freeKick.kicker : null);
      const canCentering = Boolean(passOrigin && this._isInCenteringZone(passOrigin));
      const hasForwardPassTarget = Boolean(passOrigin && this._findBestForwardPassTarget(passOrigin));

      const periodLabels = {
        firstHalf: 'ぜんはん',
        secondHalf: 'こうはん',
        extra1: 'えんちょう1',
        extra2: 'えんちょう2',
        pk: 'PKせん'
      };

      const countdownActive = Boolean(
        !this.setPieceSimMode &&
        !this.simMode &&
        this.period !== 'pk' &&
        (this.phase === 'playing' || this.phase === 'freeKick' || this.phase === 'cornerKick' || this.phase === 'goalKick' || this.phase === 'throwIn') &&
        this.periodTimeLeft > 0 &&
        this.periodTimeLeft <= 10
      );
      const countdownSec = countdownActive ? Math.ceil(this.periodTimeLeft) : 0;

      this.cb.onHUD({
        force,
        homeScore: this.scores.home,
        awayScore: this.scores.away,
        periodLabel: periodLabels[this.period] || 'しあい',
        clockText: this.period === 'pk' ? 'PK' : this._formatClock(),
        homeTension: this.tension.home,
        awayTension: this.tension.away,
        homeComebackLevel: this._getComebackLevel('home'),
        homeTactic: this.homeTactic,
        homePassCombo: (this.passCombo && this.passCombo.team === 'home' && this.phase === 'playing') ? this.passCombo.count : 0,
        uiMode,
        phase: this.phase,
        isHotChance,
        carrierFarFromGoal,
        canCentering,
        hasForwardPassTarget,
        isMatchPK: Boolean(this.pk.isMatchPK),
        countdownSec,
        countdownPopVisible: Boolean(countdownActive && this.phase === 'playing')
      });
    }
  }

  SoccerGame.MatchEngine = MatchEngine;
})(window);
