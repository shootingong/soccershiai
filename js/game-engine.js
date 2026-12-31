/**
 * 11人対11人 3Dサッカー ゲームエンジン（コアモジュール）
 * 主な責務：
 *  - Three.js シーン・22選手（GK＋3種フォーメーション）・カメラ・HUD連携・ライフサイクル管理
 *  - テンション管理・パスコンボ・自陣滞留ハイプレス・フェーズ遷移（enterPhase/exitPhase）
 *
 * 拡張モジュール（MatchEngine.prototype を拡張）：
 *  - js/engine-input.js        : タップ投影／ボタン操作／パス・ロブ・ダイレクト・フェイント・スライディング
 *  - js/engine-ball.js         : 全14種ひっさつ＆通常シュート／FK壁判定／GKキャッチ＆スロー／ボール物理
 *  - js/engine-setpieces.js    : フリーキック（壁・オフサイド防止）／トラップミス／CK・GK・スローイン
 *  - js/engine-scenes.js       : 6種ゴールパフォーマンス／2回リプレイ／審判カード演出／試合終了
 *  - js/engine-ai.js           : 敵保持者AI／ハイプレス＆パスコース遮断／攻撃サポート／22選手移動
 *  - js/engine-special.js      : ひっさつシミュレーター／全14種専用弾道／キーパー対決
 *  - js/engine-setpiece-sim.js : 5種セットプレー練習シミュレーター
 *  - js/engine-custom-sim.js   : ユニフォーム・ボール・スタジアム・天候プレビューシミュレーター
 *  - js/engine-pk.js           : 延長後PK戦／試合中ファウルPK（ゴール枠内〇タップキャッチ対応）
 *  - js/engine-halftime.js     : ピリオド遷移／6種のハーフタイム演出セット／後半コートチェンジ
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
      this.camera.far = 360;
      this.camera.updateProjectionMatrix();
      this._canvasRect = null;
      this._projVec = new THREE.Vector3();

      // 3Dスタジアム＆天候＆エフェクトプール構築（すべて InstancedMesh 1ドローコール化）
      this.stadium = SoccerGame.MatchAssets.createMatchStadium(this.PITCH);
      this.scene.add(this.stadium.root);
      if (this.stadium.applyTheme) this.stadium.applyTheme('day', this.scene, this.setup.lights, 'sunny');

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

      // 全14種類のひっさつシュート専用3Dエフェクトシステム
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

      // ピッチ上のタップ移動目標＆長押し1.5倍ダッシュ（攻撃移動／守備チェイス共通）＆ダブルタップロブパス判定＆空中カーブスワイプ
      this.moveTarget = null;
      this.dashHold = { active: false, mode: 'attack', player: null, pointerId: null, holdTime: 0, exhausted: false };
      this.curveSwipe = { active: false, pointerId: null, startX: 0, startY: 0 };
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
        fkWallChecked: false,
        baseGoalProb: 0.1,
        curveDir: 0,
        curveApplied: false,
        curveStartQ: 0,
        curveStartX: 0,
        curveCtrlX: 0,
        curveWallDodged: false,
        curveTrailTimer: 0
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

      // カメラ補間・計算用一時ベクトル（GC回避）
      this._camTargetPos = new THREE.Vector3(0, 26, 28);
      this._camLookAt = new THREE.Vector3(0, 1.2, 0);
      this._camCurLook = new THREE.Vector3(0, 1.2, 0);
      this._tmpVec = new THREE.Vector3();
      this._tmpVec2 = new THREE.Vector3();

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
      this._clearActiveBallEffects({ hideGuides: true, resetNet: true });
      this._hideAllVisualGuides();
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

    /** ボールオーラ・ひっさつVFX・任意でガイド／ネット破壊を一括クリア（全モジュール共通） */
    _clearActiveBallEffects(opts = {}) {
      if (this.ball) this.ball.clearSpecialAura();
      if (this.specialVfx) this.specialVfx.clear();
      if (opts.hideGuides) {
        if (this.catchRing) this.catchRing.group.visible = false;
        if (this.pkCourseTarget) this.pkCourseTarget.hide();
        if (this.goalTapGuide) this.goalTapGuide.group.visible = false;
      }
      if (opts.resetNet && this.netRip) {
        this.netRip.reset();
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
      this._clearActiveBallEffects({ hideGuides: true, resetNet: true });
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

    /** 通常パス・通常シュート用のランダム速度倍率（0.68〜1.0倍）を抽選 */
    _rollNormalBallSpeedMult() {
      const minR = this.cfg.SPEED.randomSpeedMin || 0.68;
      const maxR = this.cfg.SPEED.randomSpeedMax || 1.0;
      return minR + Math.random() * Math.max(0, maxR - minR);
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
        if (SoccerGame.MatchAssets.applyBallSunShadow) SoccerGame.MatchAssets.applyBallSunShadow(this.ball);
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
      if (SoccerGame.MatchAssets.applyBallSunShadow) SoccerGame.MatchAssets.applyBallSunShadow(this.ball);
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
          bs.shotTeam === 'home' &&
          !bs.isSpecial &&
          !bs.goalLineChecked
        ) {
          uiMode = bs.curveApplied ? 'curveDone' : 'curveReady';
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