/**
 * 11人対11人 3Dサッカー ゲームエンジン（コアモジュール）
 * 主な責務：
 *  - Three.js シーン・22選手（GK＋3種フォーメーション）・ボール物理・カメラ・HUD連携
 *  - タップ操作（まえにパス／センタリング／地面移動＆長押し1.5倍ダッシュ／浮き球パス／スライディング／GKキャッチ）
 *  - テンション管理・パスコンボ・7種ひっさつシュート発射・ゴール判定（ポスト跳ね返り＆外ネット除外）
 *
 * 拡張モジュール（MatchEngine.prototype を拡張）：
 *  - js/engine-setpieces.js    : フリーキック／トラップミス／コーナー／ゴールキック／スローイン
 *  - js/engine-scenes.js       : 6種ゴールパフォーマンス／2回リプレイ／審判カード演出／試合終了
 *  - js/engine-ai.js           : 敵保持者AI／攻撃サポート展開／22選手移動＆並走守備／重なり反発
 *  - js/engine-special.js      : ひっさつシミュレーター／7種専用弾道／20%キーパー対決
 *  - js/engine-setpiece-sim.js : 5種セットプレー練習シミュレーター
 *  - js/engine-custom-sim.js   : ユニフォーム・ボール・スタジアム・天候プレビューシミュレーター
 *  - js/engine-pk.js           : 延長後PK戦／試合中ペナルティエリア内ファウルPK
 *  - js/engine-halftime.js     : ピリオド遷移／6種のハーフタイム演出セット
 */
(function (root) {
  'use strict';

  const SoccerGame = (root.SoccerGame = root.SoccerGame || {});
  const { clamp, dist2D, lerpAngle } = SoccerGame.MathUtil;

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

      // PK守備時：ゴール枠内に相手シュートコースを表示する「〇」タップターゲット
      this.pkCourseTarget = SoccerGame.MatchAssets.createPKCourseTarget();
      this.scene.add(this.pkCourseTarget.group);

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
      this.freeKick = { team: 'home', kicker: null, spotX: 0, spotZ: 0, wallPlayers: [], aiTimer: 0 };
      this.pendingOut = null;
      this.setPiece = { type: 'cornerKick', team: 'home', kicker: null, spotX: 0, spotZ: 0, side: 1, aiTimer: 0 };
      this.cheerCooldown = 0;         // 歓声の連続鳴りすぎ防止クールダウン（秒）
      this._homeInChanceZone = false; // ペナルティエリア付近へ突入した瞬間の歓声エッジ判定

      // ピッチ上のタップ移動目標＆長押し1.5倍ダッシュ（攻撃移動／守備チェイス共通）＆ダブルタップロブパス判定
      this.moveTarget = null;
      this.dashHold = { active: false, mode: 'attack', player: null, pointerId: null, holdTime: 0, exhausted: false };
      this.lastGroundTap = { time: 0, clientX: 0, clientY: 0 };
      this._groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
      this._tapRay = new THREE.Raycaster();
      this._tapNdc = new THREE.Vector2();
      this._tapHit = new THREE.Vector3();

      this.scores = { home: 0, away: 0 };
      this.tension = { home: 0, away: 0 };
      this.tensionNotifiedFull = false;
      this.homeTactic = 'balance'; // 'balance' (4-3-3) | 'attack' (3-3-4) | 'defense' (5-3-2)
      this.matchLengthId = 'normal'; // 'short' (1:30) | 'normal' (3:00)
      this._visualsDirty = false;
      this._hudEmitAccum = 0;
      this.passCombo = { team: null, count: 0, timer: 0 };
      // 自陣滞留ハイプレス＆ポゼッション管理（鳥かご・自陣無限パス稼ぎ対策）
      this.homeOwnHalfHoldSec = 0;
      this.homeHighPressStage = 0;
      this.homePressGraceTimer = 0;
      this.homePressHintShown = false;
      this.possessionState = {
        team: null,
        ownHalfPassGains: 0,
        comboBonusCycles: 0,
        comboCycleCounted: false,
        lastPassFromId: null,
        lastPassToId: null,
        ownHalfBlockedCount: 0
      };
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
        specialClashPending: false,
        specialCatchAttempted: false,
        specialCatchResult: null,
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
        lobVoicePending: false,
        fromFreeKick: false,
        fkWallPlayers: null,
        fkWallChecked: false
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
      this.spSimPlay = { started: false, elapsed: 0, promptShown: false };
      this.lastSetPieceSim = { type: 'freeKick', team: 'home', pos: 'center' };
      this.disposed = false;
      this.enemySpecialHoldTimer = 0;    // 敵ひっさつ発射タイミング分散用タイマー
      this.enemySpecialMinZ = -2;        // 敵ひっさつ発射Zライン分散
      this.awayDashTimer = 0;            // 敵保持者ダッシュバースト残り時間
      this.awayDashCooldown = 2.0;       // 敵保持者ダッシュクールダウン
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
            wallJumpTimer: 0,
            slideTimer: 0,
            slideDirX: 0,
            slideDirZ: 0,
            slideChecked: false,
            chaseCarrier: false,
            chaseTimer: 0,
            dustTimer: 0,
            feintTimer: 0,
            feintCooldown: 0,
            feintSide: 1,
            feintDodgeAwarded: false,
            _lastFeintKind: null,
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
      if (this.paused) {
        this.renderer.render(this.scene, this.camera);
      }
    }

    /** 試合時間プリセット（みじかい 1:30 ／ ふつう 3:00）を切り替え */
    setMatchLength(lengthId) {
      const map = this.cfg.MATCH_LENGTHS || {};
      const def = map[lengthId] || map.normal || { id: 'normal', halfSec: 180, extraSec: 90 };
      this.matchLengthId = def.id;
      this.cfg.MATCH.halfDurationSec = def.halfSec;
      this.cfg.MATCH.extraHalfDurationSec = def.extraSec;
      return this.matchLengthId;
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

      // カスタムシミュレーターを使用した場合のみ標準の見た目・天候へ復元（通常試合開始の無駄テクスチャ再生成を回避）
      if (this._visualsDirty && this._restoreDefaultVisuals) this._restoreDefaultVisuals();
      if (this.stadium.resetEffects) this.stadium.resetEffects();
      if (this.stadium.setCourtSideFlipped) this.stadium.setCourtSideFlipped(false);
      this.customSimMode = false;
      this._resetPassCombo();
      this._resetPossessionProgress('home', { grace: true });
      this.setHomeTactic(this.homeTactic, { silent: true });

      // 全選手のカード・退場・スタミナを初期化
      this._resetAllPlayerCards();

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
      if (this.paused) {
        this.sound.stopVoice();
        this.renderer.render(this.scene, this.camera);
      }
    }

    returnToTitle() {
      this.paused = false;
      this.sound.setBgmPaused(false);
      this.sound.setBgmTempo(1.0);
      this.sound.setBgm('title');
      this.lastCountdownSec = 0;
      this.goalPerf = null;
      this._hideReferee();
      this.enterPhase('title');
      this.replay.stop();
      this.ball.group.visible = true;
      this.ball.clearSpecialAura();
      this._hideAllVisualGuides();
      this.netRip.reset();
      this.specialVfx.clear();
      if (this.stadium.resetEffects) this.stadium.resetEffects();
      if (this.stadium.setCourtSideFlipped) this.stadium.setCourtSideFlipped(false);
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
      this._resetPassCombo();
      this._resetPossessionProgress(null);
      this._resetAllPlayerCards();
      if (this.cb.onHalftime) this.cb.onHalftime(false);
      if (this.cb.onBannerHide) this.cb.onBannerHide();
      if (this.cb.onCutinHide) this.cb.onCutinHide();
      if (this.cb.onSimCatchState) this.cb.onSimCatchState('hidden');
      if (this.cb.onSetPieceSimPrompt) this.cb.onSetPieceSimPrompt(false, '');
      this._resetPositionsForKickoff('home');
      this.sound.stopVoice();
    }

    /** 共通フェーズ終了ハンドラ（前フェーズ固有の後始末を一元管理） */
    exitPhase(prevPhase, nextPhase) {
      if (prevPhase === 'foulPause' && nextPhase !== 'foulPause') {
        this._hideReferee();
      }
      if (prevPhase === 'cutin' && nextPhase !== 'cutin') {
        if (this.cb.onCutinHide) this.cb.onCutinHide();
      }
      if ((prevPhase === 'replay1' || prevPhase === 'replay2') && nextPhase !== 'replay1' && nextPhase !== 'replay2') {
        this.replay.stop();
        this.ball.group.visible = true;
      }
      if (prevPhase === 'goalPerf' && nextPhase !== 'goalPerf') {
        this.goalPerf = null;
      }
      if ((prevPhase === 'halftimeAnim' || prevPhase === 'halftimeReady') && nextPhase !== 'halftimeAnim' && nextPhase !== 'halftimeReady') {
        if (this.cb.onHalftime) this.cb.onHalftime(false);
      }
      if (prevPhase === 'freeKick' || prevPhase === 'cornerKick' || prevPhase === 'goalKick' || prevPhase === 'throwIn') {
        if (this.moveMarker) this.moveMarker.hide();
        // セットプレー練習中：キック／スロー開始で1回のチャレンジ経過計測をスタート
        if (this.setPieceSimMode && nextPhase === 'playing' && this.spSimPlay) {
          this.spSimPlay.started = true;
          this.spSimPlay.elapsed = 0;
          this.spSimPlay.promptShown = false;
        }
      }
    }

    /** 共通フェーズ遷移ハンドラ（後始末・3Dガイド自動消去・タイマー設定を一元管理） */
    enterPhase(nextPhase, opts = {}) {
      const prev = this.phase;
      if (prev !== nextPhase) {
        this.exitPhase(prev, nextPhase);
      }
      this.phase = nextPhase;
      const keepGuides = (
        nextPhase === 'playing' ||
        nextPhase === 'freeKick' ||
        nextPhase === 'cornerKick' ||
        nextPhase === 'goalKick' ||
        nextPhase === 'throwIn' ||
        nextPhase === 'pkAim'
      );
      if (!keepGuides) {
        this._hideAllVisualGuides();
      }
      if (opts.timer !== undefined) this.phaseTimer = opts.timer;
      if (opts.maxWait !== undefined) this.phaseMaxWait = opts.maxWait;
      if (opts.voiceDoneDelay !== undefined) this.voiceDoneDelay = opts.voiceDoneDelay;
      if (opts.emitHUD) this._emitHUD(true);
    }

    /** GPU リソース（ジオメトリ・マテリアル・テクスチャ・レンダラー）を安全に全解放する終了 API */
    dispose() {
      if (this.disposed) return;
      this.disposed = true;
      this.paused = true;
      this.sound.setBgmPaused(true);
      this.sound.stopVoice();
      this.replay.stop();
      if (this.specialVfx) this.specialVfx.clear();
      if (this.netRip) this.netRip.reset();
      if (this.stadium && this.stadium.disposeUnusedThemes) {
        this.stadium.disposeUnusedThemes(null);
      }
      const disposedGeos = new Set();
      const disposedMats = new Set();
      const disposedTexs = new Set();
      if (this.scene) {
        this.scene.traverse((obj) => {
          if (obj.geometry && !disposedGeos.has(obj.geometry)) {
            disposedGeos.add(obj.geometry);
            try { obj.geometry.dispose(); } catch (e) {}
          }
          if (obj.material) {
            const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
            for (let i = 0; i < mats.length; i++) {
              const m = mats[i];
              if (!m || disposedMats.has(m)) continue;
              disposedMats.add(m);
              ['map', 'alphaMap', 'emissiveMap', 'gradientMap'].forEach((k) => {
                if (m[k] && !disposedTexs.has(m[k])) {
                  disposedTexs.add(m[k]);
                  try { m[k].dispose(); } catch (e) {}
                }
              });
              try { m.dispose(); } catch (e) {}
            }
          }
        });
      }
      if (this.renderer) {
        try { this.renderer.dispose(); } catch (e) {}
      }
      this.players.length = 0;
      this.homePlayers.length = 0;
      this.awayPlayers.length = 0;
    }

    /* =====================================================================
       共通ヘルパー（選手状態リセット・ガイド非表示・音声待機タイマー・リプレイ起動）
       ===================================================================== */

    /** 全選手のカード・退場・スタミナ・表情を完全初期化（新規試合・タイトル復帰・シミュ復帰共通） */
    _resetAllPlayerCards() {
      for (let i = 0; i < this.players.length; i++) {
        const p = this.players[i];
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
      }
    }

    /** 試合中の3Dガイド（足元リング・頭上マーカー・ダッシュゲージ・ゴールガイド・キャッチリング）を一括非表示 */
    _hideAllVisualGuides() {
      if (this.catchRing) this.catchRing.group.visible = false;
      if (this.pkCourseTarget) this.pkCourseTarget.hide();
      if (this.goalTapGuide) this.goalTapGuide.group.visible = false;
      for (let i = 0; i < this.players.length; i++) {
        const p = this.players[i];
        p.isDashing = false;
        p.ring.visible = false;
        p.marker.visible = false;
        p.dashGauge.group.visible = false;
      }
    }

    /** 選手の一時的なプレイ状態とガイド表示を共通初期化 */
    _resetPlayerTransientState(p) {
      p.stunTimer = 0;
      p.throwFollowTimer = 0;
      p.shotFollowTimer = 0;
      p.wallJumpTimer = 0;
      p.slideTimer = 0;
      p.chaseCarrier = false;
      p.chaseTimer = 0;
      p.feintTimer = 0;
      p.feintCooldown = 0;
      p.feintDodgeAwarded = false;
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

    _clearMoveTarget(opts = {}) {
      this.moveTarget = null;
      if (!opts.keepDashHold) {
        this.dashHold.active = false;
        this.dashHold.mode = 'attack';
        this.dashHold.player = null;
        this.dashHold.pointerId = null;
        this.dashHold.holdTime = 0;
        this.dashHold.exhausted = false;
      }
      if (!opts.keepLastTap) {
        this.lastGroundTap.time = 0;
      }
      if (this.moveMarker) this.moveMarker.hide();
    }

    /** 浮き球ダイレクト予約・遅延実況などの一時ボールフラグを一括クリア */
    _clearTransientBallFlags() {
      const bs = this.ballState;
      bs.directShotEligible = false;
      bs.directShotQueued = false;
      bs.directShotPrefKind = null;
      bs.lobVoicePending = false;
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
      this._clearTransientBallFlags();
      this._resetPassCombo();
      this._resetPossessionProgress(team, { grace: team === 'home' });

      const teamList = team === 'home' ? this.homePlayers : this.awayPlayers;
      const kickerCandidate =
        teamList.find(p => p.num === '10' && !p.sentOff) ||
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
      this.enterPhase('kickoffWait', { timer: 0.85 });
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
        this._tryPKCatchTap(clientX, clientY);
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
          this.enterPhase('playing');
          this._executeThrowIn(tiThrower, picked.x, picked.z, picked);
          return;
        }

        // 2. ピッチ内の任意地点タップ → その場所へ向けて弧を描くスローイン！
        const groundPt = this._screenToPitchPoint(clientX, clientY);
        if (groundPt) {
          this.enterPhase('playing');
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
          this.enterPhase('playing');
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
          this._raycastGoalCached(clientX, clientY, this.stadium.northGoal);
        if (hitGoal) {
          this.enterPhase('playing');
          this._executeLobPassToPoint(ckKicker, 0, -this.PITCH.halfL + 7.8);
          return;
        }

        // 3. ピッチ上の任意地点タップ → その場所へ浮き球クロス！（1タップで直感的に蹴れる）
        const groundPt = this._screenToPitchPoint(clientX, clientY);
        if (groundPt) {
          this.enterPhase('playing');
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
          this.enterPhase('playing');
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
          this.enterPhase('playing');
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
          this._raycastGoalCached(clientX, clientY, this.stadium.northGoal);
        if (hitGoal) {
          this.triggerShootButton();
          return;
        }

        // 2. 味方選手タップ → その味方へフリーキックパス！（GKへのパス硬直を防止）
        const candidates = this.homePlayers.filter(p => !p.sentOff && !p.isGK && p !== fkKicker && p.stunTimer <= 0);
        const picked = this._pickPlayerByTap(clientX, clientY, candidates, 68);
        if (picked) {
          this.enterPhase('playing');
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
            this.enterPhase('playing');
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
          this._raycastGoalCached(clientX, clientY, this.stadium.northGoal);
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
          this._raycastGoalCached(clientX, clientY, this.stadium.northGoal);

        if (hitGoal) {
          this.triggerShootButton();
          return;
        }

        // ボール保持者自身をタップ → ドリブルフェイント技（またぎステップ／くるりんターン）で敵スライディングをかわす！
        const homeCarrier = this.ballState.carrier;
        if (this._isTapNearWorld(clientX, clientY, homeCarrier.x, 1.05, homeCarrier.z, 64)) {
          this._triggerDribbleFeint(homeCarrier);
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
            this.dashHold.mode = 'attack';
            this.dashHold.player = null;
            this.dashHold.pointerId = pointerId;
            this.dashHold.holdTime = 0;
            this.dashHold.exhausted = (this.ballState.carrier.stamina <= 0.02);
          }
        }
        return;
      }

      // 3. 守備時（敵チームがボール保持中）：味方選手タップでボールへ走り近づくとスライディング！（長押しで1.5倍ダッシュ追撃！）
      if (this.ballState.mode === 'carried' && this.ballState.carrier && this.ballState.carrier.team === 'away') {
        const defenders = this.homePlayers.filter(p => !p.sentOff && !p.isGK && p.stunTimer <= 0 && p.slideTimer <= 0);
        const picked = this._pickPlayerByTap(clientX, clientY, defenders, 76);
        if (picked) {
          this._commandDefenderSlide(picked);
          if (picked.slideTimer <= 0 && picked.chaseCarrier) {
            this.dashHold.active = true;
            this.dashHold.mode = 'defense';
            this.dashHold.player = picked;
            this.dashHold.pointerId = pointerId;
            this.dashHold.holdTime = 0;
            this.dashHold.exhausted = (picked.stamina <= 0.02);
          }
          return;
        }
        // 敵ボール保持者自身をタップした場合も、一番近い味方が突進＆長押しダッシュしてくれる親切設計
        if (this._isTapNearWorld(clientX, clientY, this.ballState.carrier.x, 1.0, this.ballState.carrier.z, 70)) {
          const chaser = this.triggerSlideButton();
          if (chaser && chaser.slideTimer <= 0 && chaser.chaseCarrier) {
            this.dashHold.active = true;
            this.dashHold.mode = 'defense';
            this.dashHold.player = chaser;
            this.dashHold.pointerId = pointerId;
            this.dashHold.holdTime = 0;
            this.dashHold.exhausted = (chaser.stamina <= 0.02);
          }
        }
      }
    }

    /** 長押し中に指を動かしたら攻撃時は移動目的地をリアルタイム追従、守備時は追撃ダッシュを維持 */
    handleCanvasMove(clientX, clientY, pointerId = null) {
      if (this.paused || this.phase !== 'playing') return;
      if (!this.dashHold.active) return;
      if (pointerId !== null && this.dashHold.pointerId !== null && pointerId !== this.dashHold.pointerId) return;

      // 守備時の味方長押しダッシュ中は少し指が動いても継続（敵がボールを失うかスライディング開始で終了）
      if (this.dashHold.mode === 'defense') {
        const defP = this.dashHold.player;
        if (
          this.ballState.mode !== 'carried' ||
          !this.ballState.carrier ||
          this.ballState.carrier.team !== 'away' ||
          !defP ||
          !defP.chaseCarrier ||
          defP.slideTimer > 0 ||
          defP.stunTimer > 0
        ) {
          this.handleCanvasUp(pointerId);
        }
        return;
      }

      if (this.ballState.mode !== 'carried' || !this.ballState.carrier || this.ballState.carrier.team !== 'home') {
        this.handleCanvasUp(pointerId);
        return;
      }
      const pt = this._screenToPitchPoint(clientX, clientY);
      if (pt) {
        const targetPt = this._resolveMoveTargetFromPitchPoint(pt);
        this.moveTarget = targetPt;
        this.moveMarker.show(clamp(targetPt.x, -this.PITCH.halfW + 0.5, this.PITCH.halfW - 0.5), targetPt.z);
      }
    }

    /** 指を離したら長押しダッシュ解除（移動・追撃自体は継続） */
    handleCanvasUp(pointerId = null) {
      if (!this.dashHold.active) return;
      if (pointerId !== null && this.dashHold.pointerId !== null && pointerId !== this.dashHold.pointerId) return;
      this.dashHold.active = false;
      this.dashHold.mode = 'attack';
      this.dashHold.player = null;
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
        const fkWall = this.freeKick.wallPlayers ? this.freeKick.wallPlayers.slice() : [];
        this.enterPhase('playing');
        this._initiateShot(this.freeKick.kicker, { fromFreeKick: true, fkWallPlayers: fkWall });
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
          this.enterPhase('playing');
          this._executeHomeCentering(this.freeKick.kicker);
          this._emitHUD(true);
          return;
        }
        const target = this._findBestForwardPassTarget(this.freeKick.kicker);
        if (!target) return;
        this.enterPhase('playing');
        this._executePass(this.freeKick.kicker, target);
        this._emitHUD(true);
        return;
      }
      if (this.phase !== 'playing') return;
      // 敵ひっさつシュート飛来中：パスボタンが変化した「キャッチ！」のタイミングタップ判定！
      if (
        this.ballState.mode === 'shot' &&
        this.ballState.shotTeam === 'away' &&
        this.ballState.isSpecial &&
        !this.simMode
      ) {
        this.triggerSpecialCatchAttempt();
        return;
      }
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

    /**
     * ひっさつシュートの正確なGK到達時刻を汎用二分探索で算出（全14技・一時停止・急加速・ワープ・急降下すべて0msズレで対応！）
     */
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
    }

    triggerSpecialCatchAttempt() {
      if (this.paused || this.phase !== 'playing') return;
      const bs = this.ballState;
      const canSimTiming = this.simMode && this.forceSpecialClashMode === 'timing';
      const canMatchTiming = !this.simMode && bs.shotTeam === 'away';
      if (!canSimTiming && !canMatchTiming) return;
      if (bs.mode !== 'shot' || !bs.isSpecial) return;
      if (bs.goalLineChecked || bs.specialCatchAttempted) return;
      // カットイン明け直後の誤タップ（80ms未満）は早押しペナルティにせず無視する親切設計
      if (bs.t < 0.08) return;

      const defendGK = bs.shotTeam === 'home' ? this.awayPlayers[0] : this.homePlayers[0];
      const arrivalT = this._computeSpecialGkArrivalTime(bs);
      const timeToGk = arrivalT - bs.t;
      const sweetWindow = (bs.specialShotDef && bs.specialShotDef.catchWindow) || 0.28;

      bs.specialCatchAttempted = true;

      if (timeToGk <= sweetWindow && timeToGk >= -0.08) {
        // ジャストタイミング成功！ブルブルモード突入確定！
        bs.specialCatchResult = 'just';
        bs.specialClashPending = true;
        this._setPlayerMood(defendGK, 'shoot', 2.0);
        this.sound.sfx('catch');
        this._spawnComicPop('ジャスト!!', defendGK.x, 2.55, defendGK.z, 'catch');
        this.tapPulse.trigger(defendGK.x, defendGK.z, '#4ade80');
        this.particles.spawnBurst(defendGK.x, 1.5, defendGK.z - bs.outSign * 0.5, 18);

        // すでにGKの目の前（到達直前／到達済み）なら即座にブルブル対決を開始！
        const gkSaveZ = bs.goalZ - bs.outSign * 1.65;
        if (timeToGk <= 0.04 || (this.ball.group.position.z - gkSaveZ) * bs.outSign >= 0) {
          bs.goalLineChecked = true;
          bs.specialClashPending = false;
          this.catchRing.group.visible = false;
          this._startSpecialClash(defendGK);
          return;
        }
        if (this.simMode && this.cb.onSimCatchState) this.cb.onSimCatchState('just');
        else this._emitHUD(true);
      } else {
        // タイミング早押し失敗！ボタンを押した瞬間にGKが空振りジャンプしてドテッと転ぶコミカル演出！
        bs.specialCatchResult = 'early';
        bs.specialClashPending = false;
        bs.gkDove = true;
        const relX = bs.goalCrossPos.x - defendGK.x;
        const failDir = relX >= 0
          ? (defendGK.team === 'away' ? 1 : -1)
          : (defendGK.team === 'away' ? -1 : 1);
        defendGK.rotY = defendGK.team === 'away' ? 0 : Math.PI;
        defendGK.char.root.rotation.y = defendGK.rotY;
        defendGK.char.playAction('keeperEarlyFail', { dir: failDir || 1, dur: 1.55, loop: false });
        this._setPlayerMood(defendGK, 'shock', 2.2);
        this.dustPool.spawn(defendGK.x, 0, defendGK.z, 6);
        this.sound.sfx('gkSlip');
        this._spawnComicPop('はやいっ!!', defendGK.x, 2.45, defendGK.z, 'danger');
        if (this.simMode && this.cb.onSimCatchState) this.cb.onSimCatchState('miss');
        else this._emitHUD(true);
      }
    }

    /** 敵ボール保持者タップ時：ボールに一番近い味方へスライディング突進指令 */
    triggerSlideButton() {
      if (this.paused || this.phase !== 'playing') return null;
      if (this.ballState.mode !== 'carried' || !this.ballState.carrier || this.ballState.carrier.team !== 'away') return null;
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
      return best;
    }

    /** 「キャッチ！」ボタン（または飛来ボールタップ：通常試合中の敵通常シュート専用） */
    triggerCatchButton() {
      if (this.paused) return;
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
      const saveFrac = clamp(1 - 1.65 / Math.max(2.5, dzTotal), 0.15, 0.98);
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

    /** キャッシュ済みキャンバス矩形を用いた強制リフローゼロのゴールレイキャスト判定 */
    _raycastGoalCached(clientX, clientY, goalObj) {
      if (!goalObj) return false;
      const targetRoot = goalObj.root || goalObj;
      const rect = this._getCanvasRect();
      this._tapNdc.set(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1
      );
      this._tapRay.setFromCamera(this._tapNdc, this.camera);
      return this._tapRay.intersectObject(targetRoot, true).length > 0;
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
      if (this.paused) return this.homeTactic;
      if (this.phase !== 'playing' && this.phase !== 'freeKick' && this.phase !== 'cornerKick' && this.phase !== 'goalKick' && this.phase !== 'throwIn') {
        return this.homeTactic;
      }
      const order = ['balance', 'attack', 'defense'];
      const curIdx = order.indexOf(this.homeTactic);
      const nextId = order[(curIdx + 1) % order.length];
      return this.setHomeTactic(nextId);
    }

    /** パスコンボをリセット（同一ポゼッション内のコンボサイクル上限は維持） */
    _resetPassCombo() {
      if (!this.passCombo) {
        this.passCombo = { team: null, count: 0, timer: 0 };
      } else {
        this.passCombo.team = null;
        this.passCombo.count = 0;
        this.passCombo.timer = 0;
      }
      if (this.possessionState) {
        this.possessionState.comboCycleCounted = false;
      }
    }

    /** ポゼッション＆自陣滞留ハイプレス状態をリセット（攻守交代・セットプレー・GKキャッチ・シュート時） */
    _resetPossessionProgress(team = null, opts = {}) {
      const hp = (this.cfg.DEFENSE && this.cfg.DEFENSE.highPress) || {};
      this.homeOwnHalfHoldSec = 0;
      this.homeHighPressStage = 0;
      this.homePressHintShown = false;
      this.homePressGraceTimer = (opts && opts.grace && team === 'home')
        ? (hp.buildupGraceSec || 1.5)
        : 0;
      if (!this.possessionState) {
        this.possessionState = {
          team: null,
          ownHalfPassGains: 0,
          comboBonusCycles: 0,
          comboCycleCounted: false,
          lastPassFromId: null,
          lastPassToId: null,
          ownHalfBlockedCount: 0
        };
      }
      this.possessionState.team = team;
      this.possessionState.ownHalfPassGains = 0;
      this.possessionState.comboBonusCycles = 0;
      this.possessionState.comboCycleCounted = false;
      this.possessionState.lastPassFromId = null;
      this.possessionState.lastPassToId = null;
      this.possessionState.ownHalfBlockedCount = 0;
    }

    /** パス／ロブパス成功時のパスコンボ更新＆テンションボーナス・演出・実況（攻撃前進＆自陣稼ぎ防止ルール込み） */
    _onPassCompleted(team, receiver, isGroundPass = true, fromPlayer = null, startZ = null) {
      if (!team || !receiver) return;
      if (!this.possessionState || this.possessionState.team !== team) {
        this._resetPossessionProgress(team, { grace: team === 'home' });
      }
      const ps = this.possessionState;
      const tCfg = this.cfg.TENSION || {};
      const pcCfg = this.cfg.PASS_COMBO || {
        triggerCount: 3, maxBonusCount: 5, maxCyclesPerPossession: 1, timeoutSec: 7.5, bonusAtTrigger: 8, bonusPerExtra: 6
      };

      // 前進距離・受け手エリア・同一ペア往復パスを判定（敵味方共通の公平ルール）
      const fwdSign = team === 'home' ? -1 : 1; // ホーム:-Z、アウェイ:+Z が前進
      const originZ = typeof startZ === 'number' ? startZ : (fromPlayer ? fromPlayer.z : receiver.z);
      const fwdGain = (receiver.z - originZ) * fwdSign;
      const receiverInOppHalf = team === 'home' ? (receiver.z <= 0) : (receiver.z >= 0);
      const deepZ = tCfg.ownHalfDeepZ || 18.0;
      const receiverInOwnDeep = team === 'home' ? (receiver.z > deepZ) : (receiver.z < -deepZ);
      const minFwd = receiverInOwnDeep
        ? (tCfg.ownHalfDeepMinForwardGain || 6.0)
        : (tCfg.ownHalfMinForwardGain || 4.0);
      const maxOwnGains = tCfg.maxOwnHalfPassGainsPerPossession !== undefined ? tCfg.maxOwnHalfPassGainsPerPossession : 2;
      const isPingPong = Boolean(
        fromPlayer &&
        ps.lastPassFromId === receiver.id &&
        ps.lastPassToId === fromPlayer.id
      );

      // 直前のパス元・受け手ペアを記録
      ps.lastPassFromId = fromPlayer ? fromPlayer.id : null;
      ps.lastPassToId = receiver.id;

      // 敵陣でのパスは従来どおり全面許可。自陣でのパスは「往復NG・しっかり前進・1ポゼッション上限内」のみ許可
      const allowTensionAndCombo = receiverInOppHalf || (
        !isPingPong &&
        fwdGain >= minFwd &&
        ps.ownHalfPassGains < maxOwnGains
      );

      if (!allowTensionAndCombo) {
        if (team === 'home') {
          ps.ownHalfBlockedCount += 1;
          if (ps.ownHalfBlockedCount === 2 && !this.homePressHintShown) {
            this.homePressHintShown = true;
            this._spawnComicPop('まえへ せめよう!', receiver.x, 2.25, receiver.z, 'normal');
          }
        }
        this._emitHUD(true);
        return;
      }

      if (!receiverInOppHalf) {
        ps.ownHalfPassGains += 1;
      }

      if (this.passCombo.team === team) {
        this.passCombo.count += 1;
      } else {
        this.passCombo.team = team;
        this.passCombo.count = 1;
        ps.comboCycleCounted = false;
      }
      this.passCombo.timer = pcCfg.timeoutSec;

      const count = this.passCombo.count;
      const maxCycles = pcCfg.maxCyclesPerPossession !== undefined ? pcCfg.maxCyclesPerPossession : 1;
      let gain = tCfg.onPassComplete || 3;
      let isComboTrigger = false;
      if (count === pcCfg.triggerCount) {
        if (ps.comboBonusCycles < maxCycles) {
          ps.comboBonusCycles += 1;
          ps.comboCycleCounted = true;
          gain += pcCfg.bonusAtTrigger;
          isComboTrigger = true;
        }
      } else if (count > pcCfg.triggerCount && count <= pcCfg.maxBonusCount && ps.comboCycleCounted) {
        gain += pcCfg.bonusPerExtra;
        isComboTrigger = true;
      }

      this._addTension(team, gain, { reason: isComboTrigger ? 'combo' : 'pass' });

      if (team === 'home') {
        if (count === 2) {
          this.sound.sfx('combo', 2);
          if (isGroundPass) this.sound.say('pass', { priority: 1 });
        } else if (count === pcCfg.triggerCount && isComboTrigger) {
          this.sound.sfx('combo', 3);
          this.particles.spawnBurst(receiver.x, 1.5, receiver.z, 22);
          this._spawnComicPop(`🔥 ${count}コンボパス!!`, receiver.x, 2.25, receiver.z, 'special');
          this._triggerCrowdCheer(true, ['ナイスパス!!', 'スゴイッ!!', 'ワァァァーッ!!']);
          this.sound.say('passCombo', { priority: 2 });
        } else if (count > pcCfg.triggerCount && isComboTrigger) {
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

    /** テンションを減算（ファウルペナルティ等：0未満にはならず、MAX未満へ落ちたら再通知フラグも解除） */
    _subtractTension(team, amount, opts = {}) {
      if (this.period === 'pk' || !amount || amount <= 0) return 0;
      const reason = (opts && opts.reason) || 'foul';
      const prev = this.tension[team];
      this.tension[team] = clamp(prev - amount, 0, this.cfg.TENSION.max);
      const lost = prev - this.tension[team];
      if (team === 'home' && this.tension.home < this.cfg.TENSION.max) {
        this.tensionNotifiedFull = false;
      }
      if (lost > 0 && this.cb.onTensionGain) {
        this.cb.onTensionGain({
          team,
          amount: -Math.max(1, Math.round(lost)),
          reason,
          boosted: false,
          total: this.tension[team]
        });
      }
      return lost;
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
      this._clearTransientBallFlags();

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
        this._spawnComicPop(popLabel, fromP.x, isCentering ? 2.95 : 1.9, fromP.z, isCentering ? 'special' : 'steal');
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
      this._clearTransientBallFlags();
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

    /** ドリブル中のフェイント技（またぎステップ／くるりんターン）を発動 */
    _triggerDribbleFeint(carrier) {
      if (!carrier || carrier.sentOff || carrier.stunTimer > 0) return false;
      const fCfg = this.cfg.FEINT || { duration: 0.54, cooldown: 2.2 };
      if (carrier.feintTimer > 0 || carrier.feintCooldown > 0) return false;

      // 最も近い敵の反対側へ華麗に切り返す
      const enemies = carrier.team === 'home' ? this.awayPlayers : this.homePlayers;
      let nearestE = null;
      let minD = 9.0;
      for (let i = 0; i < enemies.length; i++) {
        const e = enemies[i];
        if (e.sentOff || e.isGK || e.stunTimer > 0) continue;
        const d = dist2D(carrier.x, carrier.z, e.x, e.z);
        if (d < minD) {
          minD = d;
          nearestE = e;
        }
      }
      let side = nearestE ? (carrier.x >= nearestE.x ? 1 : -1) : (Math.random() < 0.5 ? -1 : 1);
      // タッチライン際ならピッチ内側へ切り返す
      if (carrier.x > this.PITCH.halfW - 5.5) side = -1;
      else if (carrier.x < -this.PITCH.halfW + 5.5) side = 1;

      const kind = carrier._lastFeintKind === 'feintStep' ? 'feintSpin' : 'feintStep';
      carrier._lastFeintKind = kind;
      carrier.feintSide = side;
      carrier.feintTimer = fCfg.duration || 0.54;
      carrier.feintCooldown = fCfg.cooldown || 2.2;
      carrier.feintDodgeAwarded = false;

      carrier.char.playAction(kind, { dir: side, dur: carrier.feintTimer, loop: false });
      this._setPlayerMood(carrier, 'shoot', 1.1);
      this.sound.sfx('feint');
      this.particles.spawnBurst(carrier.x, 1.0, carrier.z, 12);
      this.dustPool.spawn(carrier.x, 0, carrier.z, 5);
      this.tapPulse.trigger(carrier.x, carrier.z, '#fde047');
      this._spawnComicPop(
        kind === 'feintSpin' ? 'くるりんターン!!' : 'またぎステップ!!',
        carrier.x, 2.05, carrier.z,
        'steal'
      );
      return true;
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
      if (this.dashHold.active && this.dashHold.mode === 'defense' && this.dashHold.player === defender) {
        this.handleCanvasUp();
      }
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
        // ひっさつシュート発動！技ごとの専用カットイン＆ヘッドオーラ展開（空中ならジャンプ姿勢のまま展開！）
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
          maxWait: 9.5, // ひっさつシュート発動音声（敵4.4秒・味方3.1秒＋読込余裕）を確実に鳴らし切る上限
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

      // 通常シュート（ダイレクトヘディング／ボレー時はゴール確率はそのまま、テンションだけ少し多めに上昇！）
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
    }

    _launchShotBall(shooter, team, targetGoalZ, isSpecial, shotDef = null, opts = {}) {
      const bs = this.ballState;
      const aerialKind = opts && opts.aerialKind ? opts.aerialKind : null;
      const startY = opts && typeof opts.startY === 'number' ? opts.startY : (this.ball.radius + 0.1);
      const fromFreeKick = Boolean(opts && opts.fromFreeKick);
      const fkWallPlayers = (opts && Array.isArray(opts.fkWallPlayers)) ? opts.fkWallPlayers : null;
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
        // 試合中の敵ひっさつ＆シミュレーターの「タイミング」モード時は、プレイヤーのタイミングキャッチでブルブル対決へ突入！
        // 自チームひっさつ（試合中）は従来通り20%で敵GKとのブルブル対決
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
        outcome = 'goal';
        willScore = true;
        if (clashTriggered || isTimingCatchMode) {
          // 対決時・タイミングキャッチ時はGK正面〜やや横・胸の高さへ飛ばしてタイミングを見極めやすくする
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
      this.ball.group.visible = true;
      this._clearTransientBallFlags();

      // フリーキック直接シュート時：相手の壁選手たちがその場で一斉ジャンプしてブロックを狙う！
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
        if (this.simMode && this.forceSpecialClashMode === 'timing') {
          if (this.cb.onSimCatchState) this.cb.onSimCatchState('active');
        } else if (team === 'away' && !this.simMode) {
          // 敵ひっさつ発射フレームで即座に「キャッチ！」ボタンを有効化
          this._emitHUD(true);
        }
        this.specialVfx.start(activeDef.id, this._tmpVec, false);
        this.specialVfx.enableTrail(bs.startPos, this._tmpVec);
        // リプレイ上で「まさに蹴った瞬間」からボールが変化するよう発射フレームを即時記録！
        this.replay.record(0.016, this.players, this.ball, true, false, 2);

        // 技別の発射効果音＆擬音ポップ（全14技）
        if (activeDef.id === 'thunder_bolt') this.sound.sfx('thunder');
        else if (activeDef.id === 'miracle_rainbow') this.sound.sfx('rainbow');
        else if (activeDef.id === 'galaxy_meteor') this.sound.sfx('meteor');
        else if (activeDef.id === 'dark_hurricane') this.sound.sfx('hurricane');
        else if (activeDef.id === 'ice_freeze') this.sound.sfx('freeze');
        else if (activeDef.id === 'phantom_warp') this.sound.sfx('warp');
        else if (activeDef.id === 'jumping_bound') this.sound.sfx('bounce');
        else if (activeDef.id === 'phantom_bubble') this.sound.sfx('bubble');
        else if (activeDef.id === 'mach_sonic') this.sound.sfx('sonic');
        else if (activeDef.id === 'tornado_boomerang') this.sound.sfx('boomerang');
        else if (activeDef.id === 'shadow_triple') this.sound.sfx('warp');

        const popMap = {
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
        this._spawnComicPop(popMap[activeDef.id] || 'ドカーーン!!', shooter.x, Math.max(2.0, startY + 0.4), shooter.z, 'special');
      } else {
        if (aerialKind === 'header') {
          bs.arcH = 0.35;
        } else if (aerialKind === 'volley') {
          bs.arcH = clamp(dist * 0.045, 0.35, 1.8);
        } else if (fromFreeKick && bs.fkWallPlayers) {
          // フリーキック時は壁を越える高弾道と壁に引っかかる低め弾道の駆け引きを演出
          bs.arcH = willScore
            ? clamp(dist * 0.13 + 1.4, 2.6, 5.0)
            : (Math.random() < 0.45 ? clamp(dist * 0.045, 0.55, 1.55) : clamp(dist * 0.11 + 0.8, 1.9, 4.2));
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
      this._resetPossessionProgress(gk.team, { grace: gk.team === 'home' });
      this._emitHUD(true);
      this._addTension(gk.team, this.cfg.TENSION.onKeeperCatch, { reason: 'catch' });

      // ボールがゴール内に残らないよう、即座にピッチ内側のGK両手位置へ吸着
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
      this._resetPassCombo();
      this._resetPossessionProgress(gk.team, { grace: gk.team === 'home' });

      const handX = gk.x + Math.sin(gk.rotY) * 0.62;
      const handZ = gk.z + Math.cos(gk.rotY) * 0.62;
      this.ball.setPosition(handX, 1.3, handZ);
      gk.char.playAction('gkHoldBall', { loop: true });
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
        bs.loosePickupDelay = 0;
        bs.looseReason = 'gkClear';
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
      this._clearTransientBallFlags();

      this.sound.sfx('pass');
      if (gk.team === 'home') {
        this.sound.say('gkThrow', { priority: 1 });
        this._spawnComicPop('スロー!', gk.x, 2.1, gk.z, 'steal');
      }
    }

    /* =====================================================================
       メインフレーム更新ループ（フェーズ別ディスパッチャ＋個別ヘルパー分割）
       ===================================================================== */
    update(dt) {
      if (this.disposed || this.paused) {
        // 破棄後または一時停止中は不要な60fps WebGL再描画を停止し、Fire HD 8 の発熱・バッテリー消費を抑制
        return;
      }

      this.clockTime += dt;
      this._hudEmitAccum += dt;
      this.stadium.update(dt, this.clockTime);
      this.particles.update(dt);
      this.dustPool.update(dt);
      this.confettiPool.update(dt);
      this.shockwaves.update(dt);
      this.tapPulse.update(dt);
      this.moveMarker.update(dt, this.clockTime);
      const netRipDt = (this.phase === 'replay1' || this.phase === 'replay2') ? dt * 0.44 : dt;
      this.netRip.update(netRipDt);

      if (this.phase !== 'replay1' && this.phase !== 'replay2') {
        this._updatePlayerExpressions(dt);
      }

      // 1. タイトル／各種シミュ待機フェーズ
      if (this.phase === 'title') {
        const ang = this.clockTime * 0.16;
        this.camera.position.set(Math.sin(ang) * 32, 20 + Math.sin(this.clockTime * 0.4) * 2, Math.cos(ang) * 36);
        this.camera.lookAt(0, 2.0, -4);
        this.players.forEach((p, i) => SoccerGame.MatchAssets.updateMatchCharacter(p.char, dt, this.clockTime + i * 0.4));
        this.ball.update(dt, this.clockTime, this.particles);
        this.renderer.render(this.scene, this.camera);
        return;
      }
      if (this.phase === 'customSim' && this._updateCustomSim) {
        this._updateCustomSim(dt);
        return;
      }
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

      // 2. 演出・割り込み・セットプレー・PKフェーズを個別ヘルパーへ委譲
      if (this.phase === 'cutin') { this._updateCutinPhase(dt); this.renderer.render(this.scene, this.camera); return; }
      if (this.phase === 'specialClash') { this._updateSpecialClash(dt); this.renderer.render(this.scene, this.camera); return; }
      if (this.phase === 'specialClashBreak') { this._updateSpecialClashBreak(dt); this.renderer.render(this.scene, this.camera); return; }
      if (this.phase === 'specialClashSave') { this._updateSpecialClashSave(dt); this.renderer.render(this.scene, this.camera); return; }
      if (this.phase === 'goalPerf') { this._updateGoalPerfPhase(dt); this.renderer.render(this.scene, this.camera); return; }
      if (this.phase === 'replay1' || this.phase === 'replay2') { this._updateReplayPhase(dt); this.renderer.render(this.scene, this.camera); return; }
      if (this.phase === 'halftimeAnim' || this.phase === 'halftimeReady') { this._updateHalftimePhase(dt); this.renderer.render(this.scene, this.camera); return; }
      if (this.phase === 'foulPause') { this._updateFoulPausePhase(dt); this.renderer.render(this.scene, this.camera); return; }
      if (this.phase === 'outPause') { this._updateOutPausePhase(dt); this.renderer.render(this.scene, this.camera); return; }
      if (this.phase === 'freeKick' || this.phase === 'cornerKick' || this.phase === 'goalKick' || this.phase === 'throwIn') {
        this._updateSetPieceWaitPhase(dt);
        this.renderer.render(this.scene, this.camera);
        return;
      }
      if (this.phase === 'pkIntro' || this.phase === 'pkAim' || this.phase === 'pkShot' || this.phase === 'pkResultWait') {
        this._updatePK(dt);
        this._emitHUD(false);
        this.renderer.render(this.scene, this.camera);
        return;
      }
      if (this.phase === 'kickoffWait') {
        this.phaseTimer -= dt;
        this.players.forEach((p, i) => SoccerGame.MatchAssets.updateMatchCharacter(p.char, dt, this.clockTime + i * 0.3));
        this.ball.update(dt, this.clockTime, this.particles);
        this._updateMatchCamera(dt);
        this._emitHUD(false);
        if (this.phaseTimer <= 0) this.enterPhase('playing');
        this.renderer.render(this.scene, this.camera);
        return;
      }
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
        this._updateBallAndGameplay(dt);
        if (this.phase !== 'playing') { this.renderer.render(this.scene, this.camera); return; }
        this.players.forEach((p, i) => {
          if (!p.sentOff) SoccerGame.MatchAssets.updateMatchCharacter(p.char, dt, this.clockTime + i * 0.3);
        });
        const simVfxMode = (this.ballState.mode === 'shot' && this.ballState.isSpecial)
          ? (this.ball.group.visible ? 2 : 3)
          : 0;
        this.replay.record(dt, this.players, this.ball, false, false, simVfxMode);
        this._updateMatchCamera(dt);
        this.renderer.render(this.scene, this.camera);
        return;
      }

      // 1. 試合タイマー・残り10秒・パスコンボ・セットプレー練習区切り・ピリオド終了チェック
      if (this._updatePlayingTimers(dt)) {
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
      if (this.phase === 'playing') {
        this._updateVisualGuides();
      }

      // 3. リプレイ用リングバッファ記録
      const playVfxMode = (this.ballState.mode === 'shot' && this.ballState.isSpecial)
        ? (this.ball.group.visible ? 2 : 3)
        : 0;
      this.replay.record(dt, this.players, this.ball, false, false, playVfxMode);

      // 4. カメラ・スコアボード・HUD更新
      this._updateMatchCamera(dt);
      this._syncScoreboard();
      this._emitHUD(false);
      this.renderer.render(this.scene, this.camera);
    }

    /** ひっさつシュート・カットイン演出フェーズ更新 */
    _updateCutinPhase(dt) {
      const info = this.pendingSpecialShot;
      if (info) {
        const sh = info.shooter;
        SoccerGame.MatchAssets.updateMatchCharacter(sh.char, dt * 0.22, this.clockTime);
        this.ball.update(dt, this.clockTime, this.particles);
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
        this.enterPhase('playing');
        if (info) {
          this._launchShotBall(info.shooter, info.team, info.targetGoalZ, true, info.shotDef, {
            aerialKind: info.aerialKind || null,
            startY: info.startY,
            fromFreeKick: Boolean(info.fromFreeKick),
            fkWallPlayers: info.fkWallPlayers || null
          });
          this.pendingSpecialShot = null;
        }
      }
    }

    /** ゴールパフォーマンスフェーズ更新（6種演出→リプレイ1回目へ移行） */
    _updateGoalPerfPhase(dt) {
      this._updateGoalPerformance(dt);
      if (this._tickVoiceWaitPhase(dt)) {
        this.goalPerf = null;
        if (this.cb.onBannerHide) this.cb.onBannerHide();
        if (this._startReplayPass(0)) {
          this.enterPhase('replay1');
          this.sound.say('replay', { priority: 2 });
          if (this.cb.onReplayState) this.cb.onReplayState(true, 1, '📺 リプレイ 1 / 2');
        } else {
          this.skipReplay();
        }
      }
    }

    /** リプレイ1回目＆2回目フェーズ更新（別角度スロー再生＆同一タイミング必殺VFX再現） */
    _updateReplayPhase(dt) {
      const res = this.replay.update(dt, this.players, this.ball, this.camera, this.particles);
      if (this.lastGoal.isSpecial && this.lastGoal.specialId) {
        this.ball.clearSpecialAura();
        const vfxMode = res.specialVfxMode | 0;
        const isBeast = (this.lastGoal.specialId === 'dragon_fire' || this.lastGoal.specialId === 'blaze_tiger');
        if (vfxMode === 0) {
          if (this._replayVfxMode !== 0) {
            this.specialVfx.clear();
            this._replayVfxMode = 0;
            this._replayWasInClash = false;
          }
        } else if (vfxMode === 3) {
          // ファントムワープ消失フレーム：ヘッド＆軌跡を一時非表示
          this.specialVfx.setWarpHidden(true);
          this._replayVfxMode = 3;
          this.specialVfx.update(dt * 0.44, this.ball.group.position, this.camera, this._tmpVec);
        } else if (vfxMode === 1 || res.inClash) {
          this.specialVfx.setWarpHidden(false);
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
          if (this._replayVfxMode === 3) {
            this.specialVfx.setWarpHidden(false);
            this.specialVfx.resetTrail(this.ball.group.position);
          }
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
          this.enterPhase('replay2');
          if (this.cb.onReplayState) this.cb.onReplayState(true, 2, '📺 リプレイ 2 / 2');
        } else {
          this.skipReplay();
        }
      }
    }

    /** ファウル・審判カード提示の一時停止フェーズ更新 */
    _updateFoulPausePhase(dt) {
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
    }

    /** ゴールライン／タッチライン割れ後の一時停止フェーズ更新 */
    _updateOutPausePhase(dt) {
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
        if (!this.setPieceSimMode && this.period !== 'pk' && this.periodTimeLeft <= 0) {
          this._onPeriodEnd();
          return;
        }
        if (info && info.type === 'cornerKick') {
          this._setupCornerKick(info.team, info.side);
        } else if (info && info.type === 'goalKick') {
          this._setupGoalKick(info.team, info.side);
        } else if (info && info.type === 'throwIn') {
          this._setupThrowIn(info.team, info.side, info.spotZ);
        } else {
          this.enterPhase('playing');
        }
      }
    }

    /** 4種セットプレー（FK・CK・GK・スローイン）の構え＆敵AI自動キック共通更新 */
    _updateSetPieceWaitPhase(dt) {
      if (this.phase === 'freeKick') {
        this.ball.setPosition(this.freeKick.spotX, this.ball.radius, this.freeKick.spotZ);
      } else if (this.phase === 'throwIn') {
        if (this.setPiece.kicker) {
          this.ball.setPosition(this.setPiece.kicker.x, 2.52, this.setPiece.kicker.z);
        }
      } else {
        this.ball.setPosition(this.setPiece.spotX, this.ball.radius, this.setPiece.spotZ);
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

      if (this.phase === 'freeKick') {
        const fk = this.freeKick;
        if (fk.team === 'away' && fk.kicker) {
          fk.aiTimer -= dt;
          if (fk.aiTimer <= 0) {
            const fkWall = fk.wallPlayers ? fk.wallPlayers.slice() : [];
            this.enterPhase('playing');
            const distGoal = this.PITCH.halfL - fk.spotZ;
            if (distGoal <= 28 || this.tension.away >= this.cfg.TENSION.max) {
              this._initiateShot(fk.kicker, { fromFreeKick: true, fkWallPlayers: fkWall });
            } else {
              const mates = this.awayPlayers.filter(a => !a.sentOff && !a.isGK && a !== fk.kicker && a.z > fk.spotZ - 4);
              const tgt = mates.length ? mates[Math.floor(Math.random() * mates.length)] : null;
              if (tgt) {
                this._executeLobPassToPoint(fk.kicker, tgt.x, clamp(tgt.z + 3.5, -this.PITCH.halfL + 4, this.PITCH.halfL - 5));
              } else {
                this._initiateShot(fk.kicker, { fromFreeKick: true, fkWallPlayers: fkWall });
              }
            }
          }
        }
        return;
      }

      const sp = this.setPiece;
      if (sp.team !== 'away' || !sp.kicker) return;
      sp.aiTimer -= dt;
      if (sp.aiTimer > 0) return;

      const phaseNow = this.phase;
      this.enterPhase('playing');
      if (phaseNow === 'cornerKick') {
        const boxMates = this.awayPlayers.filter(
          a => !a.sentOff && !a.isGK && a !== sp.kicker && a.z > this.PITCH.halfL - 16 && Math.abs(a.x) < 13
        );
        if (boxMates.length) {
          const tgt = boxMates[Math.floor(Math.random() * boxMates.length)];
          this._executeLobPassToPoint(sp.kicker, tgt.x, clamp(tgt.z + 0.6, this.PITCH.halfL - 13.5, this.PITCH.halfL - 4.8));
        } else {
          this._executeLobPassToPoint(sp.kicker, 0, this.PITCH.halfL - 8.2);
        }
      } else if (phaseNow === 'goalKick') {
        const mates = this.awayPlayers.filter(
          a => !a.sentOff && !a.isGK && a !== sp.kicker && a.z > -this.PITCH.halfL + 14 && a.z < 6
        );
        if (mates.length) {
          const tgt = mates[Math.floor(Math.random() * mates.length)];
          this._executeLobPassToPoint(sp.kicker, tgt.x, clamp(tgt.z + 2.5, -this.PITCH.halfL + 16, 10));
        } else {
          this._executeLobPassToPoint(sp.kicker, (Math.random() - 0.5) * 16, -12);
        }
      } else if (phaseNow === 'throwIn') {
        const mates = this.awayPlayers.filter(a => !a.sentOff && !a.isGK && a !== sp.kicker);
        let best = null;
        let bestScore = -Infinity;
        for (const m of mates) {
          const d = dist2D(sp.kicker.x, sp.kicker.z, m.x, m.z);
          if (d > 24) continue;
          const safety = this._evaluatePassSafety(sp.kicker, m) * 20;
          const fwdBonus = (m.z - sp.kicker.z) * 0.45;
          const score = safety + fwdBonus - Math.abs(d - 10) * 0.4;
          if (score > bestScore) { bestScore = score; best = m; }
        }
        if (best) {
          this._executeThrowIn(sp.kicker, best.x, best.z, best);
        } else {
          const inward = sp.side >= 0 ? -1 : 1;
          this._executeThrowIn(sp.kicker, sp.spotX + inward * 10, clamp(sp.spotZ + 5, -this.PITCH.halfL + 6, this.PITCH.halfL - 6), null);
        }
      }
    }

    /** 通常プレイ中の時計・残り10秒カウントダウン・コンボ・セットプレー練習区切り・ピリオド終了判定 */
    _updatePlayingTimers(dt) {
      if (this.setPieceSimMode) {
        this.periodTimeLeft = 999;
        // セットプレー練習でキック／スロー後、一定時間（7.5秒）またはGK保持で1回の区切り案内を表示
        if (this.spSimPlay && this.spSimPlay.started && !this.spSimPlay.promptShown) {
          this.spSimPlay.elapsed += dt;
          const endedNaturally = (this.ballState.mode === 'gkHold' && this.spSimPlay.elapsed > 1.2);
          if (this.spSimPlay.elapsed >= 7.5 || endedNaturally) {
            this.spSimPlay.promptShown = true;
            if (this.cb.onSetPieceSimPrompt) {
              this.cb.onSetPieceSimPrompt(true, '✨ 1プレー おわり！');
            }
          }
        }
      } else {
        this.periodTimeLeft = Math.max(0, this.periodTimeLeft - dt);
        if (this.period !== 'pk') {
          const secLeft = Math.ceil(this.periodTimeLeft);
          if (secLeft >= 1 && secLeft <= 10) {
            if (secLeft !== this.lastCountdownSec) {
              this.lastCountdownSec = secLeft;
              if (secLeft === 10) {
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

      // 自陣滞留ハイプレス＆ビルドアップ猶予タイマー更新（鳥かご・自ゴール前稼ぎを段階的プレスで封鎖）
      if (this.homePressGraceTimer > 0) {
        this.homePressGraceTimer = Math.max(0, this.homePressGraceTimer - dt);
      }
      const bsNow = this.ballState;
      const isHomeLivePossession = (
        (bsNow.mode === 'carried' && bsNow.carrier && bsNow.carrier.team === 'home') ||
        ((bsNow.mode === 'pass' || bsNow.mode === 'lobPass' || bsNow.mode === 'gkThrow') && bsNow.lastTeam === 'home')
      );
      const isAwayLivePossession = (
        (bsNow.mode === 'carried' && bsNow.carrier && bsNow.carrier.team === 'away') ||
        ((bsNow.mode === 'pass' || bsNow.mode === 'lobPass' || bsNow.mode === 'gkThrow') && bsNow.lastTeam === 'away')
      );

      if (isHomeLivePossession) {
        if (!this.possessionState || this.possessionState.team !== 'home') {
          this._resetPossessionProgress('home', { grace: true });
        }
        const hp = (this.cfg.DEFENSE && this.cfg.DEFENSE.highPress) || {};
        const bzNow = this.ball.group.position.z;
        if (bzNow <= (hp.resetOppHalfZ !== undefined ? hp.resetOppHalfZ : -2.0)) {
          // 敵陣へ攻め込んだら自陣滞留とハイプレスを即時解除！
          this.homeOwnHalfHoldSec = 0;
          this.homeHighPressStage = 0;
          this.homePressHintShown = false;
          if (this.possessionState) {
            this.possessionState.ownHalfPassGains = 0;
            this.possessionState.ownHalfBlockedCount = 0;
          }
        } else if (
          bzNow > (hp.ownHalfTriggerZ || 0) &&
          !this.setPieceSimMode &&
          !this.simMode &&
          this.homePressGraceTimer <= 0
        ) {
          this.homeOwnHalfHoldSec += dt;
          const prevStage = this.homeHighPressStage;
          const nextStage = this.homeOwnHalfHoldSec >= (hp.stage2Sec || 6.0)
            ? 2
            : (this.homeOwnHalfHoldSec >= (hp.stage1Sec || 3.0) ? 1 : 0);
          if (nextStage !== prevStage) {
            this.homeHighPressStage = nextStage;
            // 最寄りの敵選手の頭上にハイプレス発動ポップを表示
            let nearestPressEnemy = null;
            let bestPressD = Infinity;
            const bxNow = this.ball.group.position.x;
            for (let i = 0; i < this.awayPlayers.length; i++) {
              const e = this.awayPlayers[i];
              if (e.sentOff || e.isGK || e.stunTimer > 0) continue;
              const d = dist2D(e.x, e.z, bxNow, bzNow);
              if (d < bestPressD) {
                bestPressD = d;
                nearestPressEnemy = e;
              }
            }
            if (nearestPressEnemy) {
              this._spawnComicPop(
                nextStage >= 2 ? 'おいつめろ!!' : 'プレスだ!!',
                nearestPressEnemy.x, 2.2, nearestPressEnemy.z,
                'danger'
              );
            }
            if (nextStage >= 2 && !this.homePressHintShown && bsNow.carrier && bsNow.carrier.team === 'home') {
              this.homePressHintShown = true;
              this._spawnComicPop('まえへ せめよう!', bsNow.carrier.x, 2.3, bsNow.carrier.z, 'normal');
            }
          }
        }
      } else if (isAwayLivePossession) {
        if (!this.possessionState || this.possessionState.team !== 'away') {
          this._resetPossessionProgress('away');
        }
      }

      // ハイプレス発動中（自陣に3秒以上滞留）はホームの時間経過テンションを一時停止
      if (this.homeHighPressStage < 1) {
        this._addTension('home', this.cfg.TENSION.perSecond * dt, { reason: 'tick' });
      }
      this._addTension('away', this.cfg.TENSION.perSecond * dt, { reason: 'tick' });

      if (this.passCombo.count > 0 && this.ballState.mode === 'carried') {
        this.passCombo.timer -= dt;
        if (this.passCombo.timer <= 0) {
          this._resetPassCombo();
        }
      }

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

      if (this.periodTimeLeft <= 0 && this.ballState.mode !== 'shot') {
        this._onPeriodEnd();
        return true;
      }
      return false;
    }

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
    }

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
    }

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

      const skipDirectDuelCut = bs.mode === 'lobPass' && bs.directShotQueued && p >= 0.80;
      if ((bs.mode === 'pass' || bs.mode === 'lobPass') && !skipDirectDuelCut && p > 0.12 && p < 0.94 && by < 2.15) {
        const enemies = bs.lastTeam === 'home' ? this.awayPlayers : this.homePlayers;
        for (const e of enemies) {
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

      if (p < 1) return;

      if (bs.mode === 'lobPass') {
        this.moveMarker.hide();
        bs.lobVoicePending = false;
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
    }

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
    }

    /** シュート飛翔・GKセーブ／20%ひっさつ対決・ゴールライン厳密判定・ネット破壊更新 */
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

      // フリーキックの「かべ」当たり判定（通常FKは当たると跳ね返りルーズボール！ひっさつFKは壁を吹き飛ばして貫通！）
      if (bs.fromFreeKick && !bs.fkWallChecked && bs.fkWallPlayers && !bs.goalLineChecked && p > 0.04 && p < bs.pGoalLine) {
        let hitWallPlayer = null;
        for (let i = 0; i < bs.fkWallPlayers.length; i++) {
          const wp = bs.fkWallPlayers[i];
          if (!wp || wp.sentOff) continue;
          if (dist2D(bx, bz, wp.x, wp.z) <= 1.08 && by <= 2.38) {
            hitWallPlayer = wp;
            break;
          }
        }
        if (hitWallPlayer) {
          bs.fkWallChecked = true;
          if (bs.isSpecial) {
            // ひっさつシュートは壁選手を豪快に吹き飛ばしてそのままゴールへ突き進む！
            hitWallPlayer.stunTimer = 1.25;
            hitWallPlayer.char.playAction('tumble', { loop: false, dur: 1.15 });
            this._setPlayerMood(hitWallPlayer, 'shock', 2.0);
            this.particles.spawnBurst(hitWallPlayer.x, 1.35, hitWallPlayer.z, 26);
            this.sound.sfx('wallBlock');
            this._spawnComicPop('かべを ブチぬいた!!', hitWallPlayer.x, 2.3, hitWallPlayer.z, 'special');
          } else {
            // 通常FK：壁ブロック成立！跳ね返りルーズボールでプレー続行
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
            return;
          }
        }
      }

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
        const pulse = 1.0 + Math.sin(this.clockTime * 18) * 0.14;
        this.catchRing.group.scale.setScalar(pulse);
      } else {
        this.catchRing.group.visible = false;
      }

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
          return;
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

      const crossedGoalLine = !bs.goalLineChecked && (
        ((bs.prevPos.z - bs.goalZ) * bs.outSign <= 0 && (bz - bs.goalZ) * bs.outSign >= 0) ||
        p >= bs.pGoalLine
      );
      if (crossedGoalLine) {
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
        } else {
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
            return;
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
            return;
          }

          if (!bs.willScore || bs.caughtByTap) {
            defendGK.char.snapKeeperDivePeak();
            this._onKeeperCatch(defendGK);
            if (defendGK.team === 'home') {
              this._triggerCrowdCheer(true, ['ナイスキーパー!!', 'ワァァァーッ!!', 'スゴイッ!!'], { force: true });
            }
            return;
          }

          bs.enteredGoalFrame = true;
        }
      }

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

      if (p >= 1) {
        this.catchRing.group.visible = false;
        if (bs.enteredGoalFrame) {
          this._onGoalScored(bs.shotTeam, bs.fromPlayer, bs.goalCrossPos.x, bs.goalZ, bs.isSpecial);
        } else {
          this._onKeeperCatch(defendGK);
        }
      }
    }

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
        if (touchTeam === 'away') {
          this._startOutPause('cornerKick', 'home', outSide, bs.looseReason || 'out');
        } else {
          this._startOutPause('goalKick', 'away', outSide, bs.looseReason || 'out');
        }
        return;
      } else if (nz >= this.PITCH.halfL) {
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
        for (const p of this.players) {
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

    /** 足元リング・頭上マーカー・相手ゴールガイドの演出更新（数値色キャッシュで毎フレームの文字列パースを排除） */
    _updateVisualGuides() {
      if (
        this.phase !== 'playing' &&
        this.phase !== 'freeKick' &&
        this.phase !== 'cornerKick' &&
        this.phase !== 'goalKick' &&
        this.phase !== 'throwIn'
      ) {
        this._hideAllVisualGuides();
        return;
      }

      const setMatHex = (mat, hex) => {
        if (mat._lastHex !== hex) {
          mat._lastHex = hex;
          mat.color.setHex(hex);
        }
      };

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
        const guideHex = homeDirectChance
          ? (bs.directShotQueued ? 0x4ade80 : (specialReady ? 0xf97316 : 0xfde047))
          : (specialReady ? 0xf97316 : 0xfde047);
        setMatHex(this.goalTapGuide.barMat, guideHex);
        this.goalTapGuide.barMat.opacity = 0.45 + pulse * 0.45;
        this.goalTapGuide.arrow.position.y = this.PITCH.goalHeight + 1.3 + pulse * 0.55;
      }

      const isHomeSetPiece =
        (this.phase === 'freeKick' && this.freeKick.team === 'home') ||
        ((this.phase === 'cornerKick' || this.phase === 'goalKick' || this.phase === 'throwIn') && this.setPiece.team === 'home');
      const guideRadius = (this.phase === 'goalKick' || this.phase === 'cornerKick')
        ? 48
        : (this.phase === 'throwIn' ? 32 : (isHomeSetPiece ? 34 : 28));
      const ballX = this.ball.group.position.x;
      const ballZ = this.ball.group.position.z;

      // 各選手のリング・頭上マーカー
      for (let i = 0; i < this.players.length; i++) {
        const p = this.players[i];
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
            setMatHex(p.marker.material, bs.directShotQueued ? 0x4ade80 : 0xfde047);
          } else {
            setMatHex(p.marker.material, p.chaseCarrier ? 0x22d3ee : (p.team === 'home' ? 0xfde047 : 0xef4444));
          }
        }

        if (isDirectTarget) {
          p.ring.visible = true;
          setMatHex(p.ring.material, bs.directShotQueued ? 0x4ade80 : 0xfde047);
          p.ring.material.opacity = 0.95;
          p.ring.scale.setScalar(1.12 + Math.sin(this.clockTime * 12) * 0.14);
        } else if (isCarrier) {
          p.ring.visible = true;
          setMatHex(p.ring.material, p.team === 'home' ? (specialReady ? 0xfde047 : 0x38bdf8) : 0xef4444);
          p.ring.material.opacity = 0.9;
          p.ring.scale.setScalar(1.05 + Math.sin(this.clockTime * 9) * 0.1);
        } else if (p.team === 'home' && !p.isGK && p.stunTimer <= 0 && (homeAttack || (awayAttack && this.phase === 'playing'))) {
          // タップ可能な味方の足元を芝生に埋もれない高コントラスト色でガイド表示
          const nearBall = dist2D(p.x, p.z, ballX, ballZ) < guideRadius;
          p.ring.visible = nearBall || p.chaseCarrier;
          if (p.chaseCarrier) {
            setMatHex(p.ring.material, 0x22d3ee);
            p.ring.material.opacity = 0.95;
            p.ring.scale.setScalar(1.2);
          } else if (awayAttack) {
            // 守備時は芝生の緑と明確に対比する明るいレモンイエローで脈動表示
            setMatHex(p.ring.material, 0xfef08a);
            p.ring.material.opacity = 0.82;
            p.ring.scale.setScalar(0.96 + Math.sin(this.clockTime * 7 + p.index) * 0.08);
          } else {
            // 攻撃時のパス可能味方は明るい水色リングでくっきり表示
            setMatHex(p.ring.material, isHomeSetPiece ? 0x38bdf8 : 0x7dd3fc);
            p.ring.material.opacity = isHomeSetPiece ? 0.86 : 0.74;
            p.ring.scale.setScalar(isHomeSetPiece ? 1.06 : 0.98);
          }
        } else {
          p.ring.visible = false;
        }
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
      } else if (bs.mode === 'shot' && bs.isSpecial && bs.shotTeam === 'away' && (!this.simMode || this.forceSpecialClashMode === 'timing')) {
        // 敵ひっさつ飛来時（本編＆シミュのタイミング練習）：高弾道の技も含め自ゴールGKとボールを両方フレーム内へ収める！
        const camH = (isPortrait ? 19.5 : 15.5) + Math.max(0, by - 2.0) * 0.25;
        const camX = clamp(bx * 0.48, -14, 14);
        const lookX = clamp(bx * 0.42, -10, 10);
        const lookZ = clamp(bz * 0.42 + (this.PITCH.halfL - 2.0) * 0.58, 16, this.PITCH.halfL - 1.0);
        this._camTargetPos.set(camX, camH, 60.5);
        this._camLookAt.set(lookX, Math.max(1.6, by * 0.34), lookZ);
      } else if (bs.mode === 'shot' && bs.isSpecial && bs.shotTeam === 'home' && this.simMode && this.forceSpecialClashMode === 'timing') {
        // シミュレーターのタイミングキャッチ練習（キミ発射）：北ゴールGKと飛来ボールを両方くっきり収める！
        const camH = (isPortrait ? 20.5 : 16.5) + by * 0.25;
        const camX = clamp(bx * 0.52, -14, 14);
        const lookX = clamp(bx * 0.46, -10, 10);
        const lookZ = clamp(bz * 0.42 + (-this.PITCH.halfL + 2.0) * 0.58, -this.PITCH.halfL + 1.0, 10);
        this._camTargetPos.set(camX, camH, clamp(bz + 25.0, -16, 48));
        this._camLookAt.set(lookX, Math.max(1.6, by * 0.42), lookZ);
      } else if (bs.mode === 'shot' && bs.isSpecial && (bs.specialId === 'galaxy_meteor' || bs.specialId === 'miracle_rainbow')) {
        const camY = (isPortrait ? 22.0 : 18.5) + by * 0.32;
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
        // 敵の通常シュート／シミュ鑑賞時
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

      const isTimingSpecialFlight = bs.mode === 'shot' && bs.isSpecial && (
        (!this.simMode && bs.shotTeam === 'away') ||
        (this.simMode && this.forceSpecialClashMode === 'timing')
      );
      const posSmooth = Math.min(1, dt * (isTimingSpecialFlight ? 11.5 : 7.2));
      const lookSmooth = Math.min(1, dt * (isTimingSpecialFlight ? 13.0 : 9.5));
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

    /** HUD 向けスナップショット通知（通常フレームは0.1秒間隔に間引いてFire HD 8負荷を軽減、force時は即時通知） */
    _emitHUD(force) {
      if (!this.cb.onHUD) return;
      if (!force && this._hudEmitAccum < 0.10) return;
      this._hudEmitAccum = 0;
      const bs = this.ballState;
      const carrier = bs.mode === 'carried' ? bs.carrier : null;

      let uiMode = 'neutral';
      if (this.phase === 'pkAim' && this.pk.turn === 'home') {
        uiMode = 'pkAim';
      } else if (this.phase === 'pkAim' && this.pk.turn === 'away') {
        uiMode = 'pkEnemyAim';
      } else if (this.phase === 'pkShot' && this.pk.turn === 'away') {
        const pkProg = bs.t / Math.max(0.05, bs.dur);
        const beforeGoal = ((this.ball.group.position.z - bs.pkGoalZ) * bs.pkOutSign < 0) && (pkProg < (bs.pGoalLine || 0.89));
        // PK守備時は右下「タップでキャッチ!!」ボタンを出さず、ゴール枠内の〇タップ専用にする
        uiMode = (!this.pk.tapSaved && beforeGoal) ? 'pkEnemyShot' : 'pkEnemyAim';
      } else if (this.phase === 'cutin' && this.pendingSpecialShot && this.pendingSpecialShot.team === 'away' && !this.simMode) {
        uiMode = 'specialCatchReady';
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
          bs.isSpecial &&
          !bs.goalLineChecked &&
          !this.simMode
        ) {
          if (!bs.specialCatchAttempted) uiMode = 'specialCatch';
          else if (bs.specialCatchResult === 'just') uiMode = 'specialCatchJust';
          else uiMode = 'specialCatchMiss';
        } else if (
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

      const shotChanceInfo = (uiMode === 'attack' && carrier)
        ? this.cfg.computeNormalShotGoalChance(carrier.x, carrier.z, -this.PITCH.halfL)
        : null;
      const isHotChance = Boolean(shotChanceInfo && shotChanceInfo.isHot);
      const isSuperHotChance = Boolean(shotChanceInfo && shotChanceInfo.isSuperHot);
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
        isSuperHotChance,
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