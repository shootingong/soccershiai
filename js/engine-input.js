/**
 * ユーザー入力＆選手アクションモジュール（MatchEngine プロトタイプ拡張）
 * 責務：
 *  - 3Dキャンバスタップのフェーズ別ディスパッチ（スローイン／CK／GK／FK／通常攻撃／守備／PK）
 *  - 画面座標→ワールド投影・ゴール判定・選手ピックアップ（強制リフローゼロ設計）
 *  - 右下アクションボタン操作（まえにパス／センタリング／シュート／ひっさつキャッチ／スライディング）
 *  - パス・浮き球ロブ・ダイレクト空中シュート・ドリブルフェイント・スライディング実行
 */
(function (root) {
  'use strict';

  const SoccerGame = (root.SoccerGame = root.SoccerGame || {});
  const MatchEngine = SoccerGame.MatchEngine;
  if (!MatchEngine) return;

  const { clamp, dist2D } = SoccerGame.MathUtil;

  Object.assign(MatchEngine.prototype, {
    /* =====================================================================
       ユーザー入力ディスパッチャ＆セットプレー／攻撃／守備サブハンドラ
       ===================================================================== */

    /** 3Dキャンバス上のタップ開始処理（空きスペース長押しで1.5倍ダッシュ対応） */
    handleCanvasTap(clientX, clientY, pointerId = null) {
      if (this.paused) return;

      // PK戦／試合中PKのタップ処理
      if (this.phase === 'pkAim') {
        this._handlePKAimTap(clientX, clientY);
        return;
      }
      if (this.phase === 'pkShot' && this.pk.turn === 'away') {
        this._tryPKCatchTap(clientX, clientY);
        return;
      }

      if (this.phase === 'throwIn') { this._handleThrowInTap(clientX, clientY); return; }
      if (this.phase === 'cornerKick') { this._handleCornerKickTap(clientX, clientY); return; }
      if (this.phase === 'goalKick') { this._handleGoalKickTap(clientX, clientY); return; }
      if (this.phase === 'freeKick') { this._handleFreeKickTap(clientX, clientY, pointerId); return; }
      if (this.phase !== 'playing') return;

      // 0. 自チーム通常シュート飛翔中（ゴールライン手前・未カーブ）：横スワイプによる空中あと曲げカーブ受付！
      const bs = this.ballState;
      if (
        bs.mode === 'shot' &&
        bs.shotTeam === 'home' &&
        !bs.isSpecial &&
        !bs.goalLineChecked &&
        !bs.curveApplied
      ) {
        this.beginCurveSwipe(clientX, clientY, pointerId);
        return;
      }

      // 1. 敵通常シュート飛来中（ゴールライン手前・枠内のみ）：ボールタップでGKキャッチ！
      if (
        bs.mode === 'shot' &&
        bs.shotTeam === 'away' &&
        !bs.isSpecial &&
        !bs.goalLineChecked &&
        bs.shotOutcome !== 'post' &&
        bs.shotOutcome !== 'missOut'
      ) {
        if (this._isTapNearWorld(clientX, clientY, this.ball.group.position.x, this.ball.group.position.y, this.ball.group.position.z, 96)) {
          this.triggerCatchButton();
          return;
        }
      }

      // 2. ゴール前への味方浮き球クロス飛翔中：ダイレクトシュート予約！
      if (bs.mode === 'lobPass' && bs.lastTeam === 'home' && bs.directShotEligible) {
        if (this._tryTapDirectShotChance(clientX, clientY)) return;
      }

      // 3. 自チーム攻撃中（ボール保持時）
      if (bs.mode === 'carried' && bs.carrier && bs.carrier.team === 'home') {
        this._handleHomeAttackTap(clientX, clientY, pointerId);
        return;
      }

      // 4. 守備時（敵チームがボール保持中）
      if (bs.mode === 'carried' && bs.carrier && bs.carrier.team === 'away') {
        this._handleHomeDefenseTap(clientX, clientY, pointerId);
      }
    },

    /** スローイン中のタップ処理（味方タップ／任意地点タップで両手スローイン、ドリブル不可） */
    _handleThrowInTap(clientX, clientY) {
      if (this.setPiece.team !== 'home' || !this.setPiece.kicker) return;
      const tiThrower = this.setPiece.kicker;
      const candidates = this.homePlayers.filter(p => !p.sentOff && !p.isGK && p !== tiThrower && p.stunTimer <= 0);
      const picked = this._pickPlayerByTap(clientX, clientY, candidates, 74);
      if (picked) {
        this.enterPhase('playing');
        this._executeThrowIn(tiThrower, picked.x, picked.z, picked);
        return;
      }
      const groundPt = this._screenToPitchPoint(clientX, clientY);
      if (groundPt) {
        this.enterPhase('playing');
        this._executeThrowIn(tiThrower, groundPt.x, groundPt.z, null);
      }
    },

    /** コーナーキック中のタップ処理（味方／ゴール付近／任意地点タップでクロス・パス、ドリブル不可） */
    _handleCornerKickTap(clientX, clientY) {
      if (this.setPiece.team !== 'home' || !this.setPiece.kicker) return;
      const ckKicker = this.setPiece.kicker;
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
      const hitGoal =
        this._isTapNearGoal(clientX, clientY, -this.PITCH.halfL) ||
        this._raycastGoalCached(clientX, clientY, this.stadium.northGoal);
      if (hitGoal) {
        this.enterPhase('playing');
        this._executeLobPassToPoint(ckKicker, 0, -this.PITCH.halfL + 7.8);
        return;
      }
      const groundPt = this._screenToPitchPoint(clientX, clientY);
      if (groundPt) {
        this.enterPhase('playing');
        this._executeLobPassToPoint(ckKicker, groundPt.x, groundPt.z);
      }
    },

    /** ゴールキック中のタップ処理（味方タップ／前方タップで大きく蹴り出し、ドリブル不可） */
    _handleGoalKickTap(clientX, clientY) {
      if (this.setPiece.team !== 'home' || !this.setPiece.kicker) return;
      const gkKicker = this.setPiece.kicker;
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
      const groundPt = this._screenToPitchPoint(clientX, clientY);
      if (groundPt) {
        this.enterPhase('playing');
        const kickZ = Math.min(this.PITCH.halfL - 12, groundPt.z);
        this._executeLobPassToPoint(gkKicker, groundPt.x, kickZ);
      }
    },

    /** フリーキック中のタップ処理（直接シュート／パス／ダブルタップ浮き球、ドリブル禁止） */
    _handleFreeKickTap(clientX, clientY, pointerId = null) {
      if (this.freeKick.team !== 'home' || !this.freeKick.kicker) return;
      const fkKicker = this.freeKick.kicker;

      const hitGoal =
        this._isTapNearGoal(clientX, clientY, -this.PITCH.halfL) ||
        this._raycastGoalCached(clientX, clientY, this.stadium.northGoal);
      if (hitGoal) {
        this.triggerShootButton();
        this.beginCurveSwipe(clientX, clientY, pointerId);
        return;
      }

      const candidates = this.homePlayers.filter(p => !p.sentOff && !p.isGK && p !== fkKicker && p.stunTimer <= 0);
      const picked = this._pickPlayerByTap(clientX, clientY, candidates, 68);
      if (picked) {
        this.enterPhase('playing');
        this._executePass(fkKicker, picked);
        return;
      }

      const groundPt = this._screenToPitchPoint(clientX, clientY);
      if (!groundPt) return;

      const now = performance.now();
      const isDoubleTap =
        (now - this.lastGroundTap.time <= 380) &&
        (Math.hypot(clientX - this.lastGroundTap.clientX, clientY - this.lastGroundTap.clientY) <= 76);
      if (isDoubleTap) {
        this.lastGroundTap.time = 0;
        this.enterPhase('playing');
        this._executeLobPassToPoint(fkKicker, groundPt.x, groundPt.z);
      } else {
        this.lastGroundTap.time = now;
        this.lastGroundTap.clientX = clientX;
        this.lastGroundTap.clientY = clientY;
        this.tapPulse.trigger(groundPt.x, groundPt.z, '#94a3b8');
        this._spawnComicPop('けってスタート!', fkKicker.x, 2.2, fkKicker.z, 'normal');
      }
    },

    /** ゴール前浮き球クロス飛翔中のダイレクト予約タップ判定 */
    _tryTapDirectShotChance(clientX, clientY) {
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
        return true;
      }
      return false;
    },

    /** 自チーム攻撃中のタップ処理（ゴール→シュート / 保持者→フェイント / 味方→パス / 地面→移動＆ダッシュ・2タップ浮き球） */
    _handleHomeAttackTap(clientX, clientY, pointerId) {
      const hitGoal =
        this._isTapNearGoal(clientX, clientY, -this.PITCH.halfL) ||
        this._raycastGoalCached(clientX, clientY, this.stadium.northGoal);
      if (hitGoal) {
        this.triggerShootButton();
        this.beginCurveSwipe(clientX, clientY, pointerId);
        return;
      }

      const homeCarrier = this.ballState.carrier;
      if (this._isTapNearWorld(clientX, clientY, homeCarrier.x, 1.05, homeCarrier.z, 64)) {
        this._triggerDribbleFeint(homeCarrier);
        return;
      }

      const candidates = this.homePlayers.filter(p => !p.sentOff && !p.isGK && p !== homeCarrier && p.stunTimer <= 0);
      const picked = this._pickPlayerByTap(clientX, clientY, candidates, 68);
      if (picked) {
        this._executePass(homeCarrier, picked);
        return;
      }

      // マルチタッチで別の指がすでに長押しダッシュ中なら上書きしない
      if (this.dashHold.active && this.dashHold.pointerId !== null && pointerId !== null && pointerId !== this.dashHold.pointerId) {
        return;
      }

      const groundPt = this._screenToPitchPoint(clientX, clientY);
      if (!groundPt) return;

      const now = performance.now();
      const isDoubleTap =
        (now - this.lastGroundTap.time <= 380) &&
        (Math.hypot(clientX - this.lastGroundTap.clientX, clientY - this.lastGroundTap.clientY) <= 76);

      if (isDoubleTap) {
        this.lastGroundTap.time = 0;
        const lobX = Math.abs(groundPt.rawX) > this.PITCH.halfW + 0.35
          ? clamp(groundPt.rawX, -this.PITCH.halfW - 2.2, this.PITCH.halfW + 2.2)
          : groundPt.x;
        this._executeLobPassToPoint(homeCarrier, lobX, groundPt.z, Math.abs(lobX) > this.PITCH.halfW);
      } else {
        this.lastGroundTap.time = now;
        this.lastGroundTap.clientX = clientX;
        this.lastGroundTap.clientY = clientY;
        const targetPt = this._resolveMoveTargetFromPitchPoint(groundPt);
        this.moveTarget = targetPt;
        const markX = clamp(targetPt.x, -this.PITCH.halfW + 0.5, this.PITCH.halfW - 0.5);
        this.moveMarker.show(markX, targetPt.z);
        this.tapPulse.trigger(markX, targetPt.z, '#fde047');
        this._beginDashHold('attack', null, pointerId, homeCarrier.stamina);
      }
    },

    /** 守備時のタップ処理（味方タップ／敵保持者タップでスライディング突進＆長押し1.5倍ダッシュ追撃） */
    _handleHomeDefenseTap(clientX, clientY, pointerId) {
      const defenders = this.homePlayers.filter(p => !p.sentOff && !p.isGK && p.stunTimer <= 0 && p.slideTimer <= 0);
      const picked = this._pickPlayerByTap(clientX, clientY, defenders, 76);
      if (picked) {
        this._commandDefenderSlide(picked);
        if (picked.slideTimer <= 0 && picked.chaseCarrier) {
          this._beginDashHold('defense', picked, pointerId, picked.stamina);
        }
        return;
      }
      const awayCarrier = this.ballState.carrier;
      if (this._isTapNearWorld(clientX, clientY, awayCarrier.x, 1.0, awayCarrier.z, 70)) {
        const chaser = this.triggerSlideButton();
        if (chaser && chaser.slideTimer <= 0 && chaser.chaseCarrier) {
          this._beginDashHold('defense', chaser, pointerId, chaser.stamina);
        }
      }
    },

    /** 長押しダッシュの共通開始ヘルパー */
    _beginDashHold(mode, player, pointerId, stamina) {
      this.dashHold.active = true;
      this.dashHold.mode = mode;
      this.dashHold.player = player;
      this.dashHold.pointerId = pointerId;
      this.dashHold.holdTime = 0;
      this.dashHold.exhausted = (stamina <= 0.02);
    },

    /** 長押し中に指を動かしたら攻撃時は移動目的地をリアルタイム追従、守備時は追撃ダッシュを維持 */
    handleCanvasMove(clientX, clientY, pointerId = null) {
      if (this.paused || this.phase !== 'playing') return;
      if (!this.dashHold.active) return;
      if (pointerId !== null && this.dashHold.pointerId !== null && pointerId !== this.dashHold.pointerId) return;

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
    },

    /** 空中あと曲げカーブ用の水平スワイプ追跡を開始 */
    beginCurveSwipe(clientX, clientY, pointerId = null) {
      if (this.paused || this.phase !== 'playing') return;
      const bs = this.ballState;
      if (bs.mode !== 'shot' || bs.shotTeam !== 'home' || bs.isSpecial || bs.goalLineChecked || bs.curveApplied) {
        return;
      }
      this.curveSwipe.active = true;
      this.curveSwipe.pointerId = pointerId;
      this.curveSwipe.startX = clientX;
      this.curveSwipe.startY = clientY;
    },

    /** 空中あと曲げカーブ用の水平スワイプ判定を更新（一定距離以上の横移動で即バナナカーブ発動！） */
    updateCurveSwipe(clientX, clientY, pointerId = null) {
      if (!this.curveSwipe || !this.curveSwipe.active) return false;
      if (pointerId !== null && this.curveSwipe.pointerId !== null && pointerId !== this.curveSwipe.pointerId) return false;
      const bs = this.ballState;
      if (this.paused || this.phase !== 'playing' || bs.mode !== 'shot' || bs.shotTeam !== 'home' || bs.isSpecial || bs.goalLineChecked || bs.curveApplied) {
        this.curveSwipe.active = false;
        this.curveSwipe.pointerId = null;
        return false;
      }
      const dx = clientX - this.curveSwipe.startX;
      const dy = clientY - this.curveSwipe.startY;
      const thresh = (this.cfg.CURVE_SHOT && this.cfg.CURVE_SHOT.swipeThresholdPx) || 26;
      if (Math.abs(dx) >= thresh && Math.abs(dx) >= Math.abs(dy) * 0.65) {
        this.curveSwipe.active = false;
        this.curveSwipe.pointerId = null;
        return this.applyMidFlightCurve(dx < 0 ? -1 : 1);
      }
      return false;
    },

    /** 空中あと曲げカーブ用のスワイプ追跡を終了 */
    endCurveSwipe(pointerId = null) {
      if (!this.curveSwipe || !this.curveSwipe.active) return;
      if (pointerId !== null && this.curveSwipe.pointerId !== null && pointerId !== this.curveSwipe.pointerId) return;
      this.curveSwipe.active = false;
      this.curveSwipe.pointerId = null;
    },

    /** 指を離したら長押しダッシュ＆カーブスワイプ解除（移動・追撃自体は継続） */
    handleCanvasUp(pointerId = null) {
      this.endCurveSwipe(pointerId);
      if (!this.dashHold.active) return;
      if (pointerId !== null && this.dashHold.pointerId !== null && pointerId !== this.dashHold.pointerId) return;
      this.dashHold.active = false;
      this.dashHold.mode = 'attack';
      this.dashHold.player = null;
      this.dashHold.pointerId = null;
      this.dashHold.holdTime = 0;
      this.dashHold.exhausted = false;
    },

    /* =====================================================================
       右下ボタン操作（シュート・まえにパス・ひっさつキャッチ・スライディング・通常キャッチ・スキップ）
       ===================================================================== */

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
    },

    /** 「まえにパス」ボタン（センタリング／コーナー／ゴールキック／スローイン／守備うばう／ひっさつキャッチ統合） */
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

      // 敵ひっさつシュート飛来中：タイミングキャッチ判定！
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
    },

    /** 敵ひっさつ飛来時（およびシミュのタイミング練習時）のタイミングキャッチ判定 */
    triggerSpecialCatchAttempt() {
      if (this.paused || this.phase !== 'playing') return;
      const bs = this.ballState;
      const canSimTiming = this.simMode && this.forceSpecialClashMode === 'timing';
      const canMatchTiming = !this.simMode && bs.shotTeam === 'away';
      if (!canSimTiming && !canMatchTiming) return;
      if (bs.mode !== 'shot' || !bs.isSpecial) return;
      if (bs.goalLineChecked || bs.specialCatchAttempted) return;
      // カットイン明け直後の誤タップ（80ms未満）は無視する親切設計
      if (bs.t < 0.08) return;

      const defendGK = bs.shotTeam === 'home' ? this.awayPlayers[0] : this.homePlayers[0];
      const arrivalT = this._computeSpecialGkArrivalTime(bs);
      const timeToGk = arrivalT - bs.t;
      const sweetWindow = (bs.specialShotDef && bs.specialShotDef.catchWindow) || 0.28;

      bs.specialCatchAttempted = true;

      if (timeToGk <= sweetWindow && timeToGk >= -0.08) {
        bs.specialCatchResult = 'just';
        bs.specialClashPending = true;
        this._setPlayerMood(defendGK, 'shoot', 2.0);
        this.sound.sfx('catch');
        this._spawnComicPop('ジャスト!!', defendGK.x, 2.55, defendGK.z, 'catch');
        this.tapPulse.trigger(defendGK.x, defendGK.z, '#4ade80');
        this.particles.spawnBurst(defendGK.x, 1.5, defendGK.z - bs.outSign * 0.5, 18);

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
        // 早押し失敗：押した瞬間にGKが空振りジャンプして芝生に転ぶコミカル演出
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
    },

    /** 敵ボール保持者タップ時／うばうボタン：ボールに一番近い味方へスライディング突進指令 */
    triggerSlideButton() {
      if (this.paused || this.phase !== 'playing') return null;
      if (this.ballState.mode !== 'carried' || !this.ballState.carrier || this.ballState.carrier.team !== 'away') return null;
      const carrier = this.ballState.carrier;
      let best = null;
      let bestD = Infinity;
      for (let i = 0; i < this.homePlayers.length; i++) {
        const p = this.homePlayers[i];
        if (p.sentOff || p.isGK || p.stunTimer > 0 || p.slideTimer > 0) continue;
        const d = dist2D(p.x, p.z, carrier.x, carrier.z);
        if (d < bestD) {
          bestD = d;
          best = p;
        }
      }
      if (best) this._commandDefenderSlide(best);
      return best;
    },

    /** 「キャッチ！」ボタン（または飛来ボールタップ：通常試合中の敵通常シュート専用） */
    triggerCatchButton() {
      if (this.paused || this.phase !== 'playing') return;
      const bs = this.ballState;
      if (bs.mode !== 'shot' || bs.shotTeam !== 'away' || bs.isSpecial) return;
      if (bs.caughtByTap || bs.goalLineChecked) return;
      if (bs.shotOutcome === 'post' || bs.shotOutcome === 'missOut') return;

      bs.caughtByTap = true;
      bs.willScore = false;
      const homeGK = this.homePlayers[0];
      const dzTotal = Math.abs(bs.goalZ - bs.startPos.z);
      const saveFrac = clamp(1 - 1.65 / Math.max(2.5, dzTotal), 0.15, 0.98);
      const rem = Math.max(0.14, bs.dur * bs.pGoalLine * saveFrac - bs.t);
      if (bs.gkDove || rem <= 0.55) {
        homeGK.rotY = Math.PI;
        homeGK.char.root.rotation.y = Math.PI;
        const relX = bs.goalCrossPos.x - homeGK.x;
        bs.gkDove = true;
        homeGK.char.playAction('keeperDive', {
          startX: homeGK.char.bodyRoot.position.x,
          hitX: clamp(-relX, -3.9, 3.9),
          hitY: clamp(bs.goalCrossPos.y, 0.7, 2.75),
          dur: rem,
          loop: false
        });
      }
      this.sound.sfx('catch');
      this._spawnComicPop('キャッチOK!!', this.ball.group.position.x, this.ball.group.position.y + 1.1, this.ball.group.position.z, 'catch');
      this.tapPulse.trigger(this.ball.group.position.x, this.ball.group.position.z, '#4ade80');
    },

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
    },

    /* =====================================================================
       タップ投影ヘルパー（リフローゼロ・2D投影優先で子供向けに優しく高速反応）
       ===================================================================== */

    _isTapNearWorld(clientX, clientY, wx, wy, wz, maxPx) {
      const p = this._projectWorld(wx, wy, wz);
      if (!p || !p.visible) return false;
      const rect = this._getCanvasRect();
      return Math.hypot(p.x - (clientX - rect.left), p.y - (clientY - rect.top)) <= maxPx;
    },

    _isTapNearGoal(clientX, clientY, goalZ) {
      const left = this._projectWorld(-this.PITCH.goalWidth * 0.62, 1.8, goalZ);
      const right = this._projectWorld(this.PITCH.goalWidth * 0.62, 1.8, goalZ);
      const top = this._projectWorld(0, this.PITCH.goalHeight + 1.0, goalZ);
      const bot = this._projectWorld(0, 0, goalZ);
      if (!left || !right || !top || !bot || (!top.visible && !bot.visible) || (!left.visible && !right.visible)) return false;
      const rect = this._getCanvasRect();
      const tx = clientX - rect.left;
      const ty = clientY - rect.top;
      return (
        tx >= Math.min(left.x, right.x) - 24 &&
        tx <= Math.max(left.x, right.x) + 24 &&
        ty >= Math.min(top.y, bot.y) - 26 &&
        ty <= Math.max(top.y, bot.y) + 22
      );
    },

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
    },

    /** 画面タップ位置をピッチ地面（y = 0）のワールド座標へ変換 */
    _screenToPitchPoint(clientX, clientY) {
      const rect = this._getCanvasRect();
      this._tapNdc.set(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1
      );
      this._tapRay.setFromCamera(this._tapNdc, this.camera);
      if (!this._tapRay.ray.intersectPlane(this._groundPlane, this._tapHit)) return null;
      if (!isFinite(this._tapHit.x) || !isFinite(this._tapHit.z)) return null;
      return {
        x: clamp(this._tapHit.x, -this.PITCH.halfW + 2.0, this.PITCH.halfW - 2.0),
        z: clamp(this._tapHit.z, -this.PITCH.halfL + 3.2, this.PITCH.halfL - 2.2),
        rawX: this._tapHit.x,
        rawZ: this._tapHit.z
      };
    },

    /** タッチライン外側タップのみライン外移動を許可し、ピッチ内タップは安全に内側へ収める */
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
    },

    _pickPlayerByTap(clientX, clientY, candidates, maxPx) {
      if (!candidates.length) return null;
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
    },

    /* =====================================================================
       パス・センタリング・浮き球・ダイレクト・フェイント・スライディング実行
       ===================================================================== */

    /** 自チーム保持者より前方にいる味方のうち、一番パスが通りやすい相手を1人選出（GK除外） */
    _findBestForwardPassTarget(fromP) {
      if (!fromP || fromP.team !== 'home') return null;
      const mates = this.homePlayers;
      const enemies = this.awayPlayers;
      let best = null;
      let bestScore = -Infinity;

      for (let i = 0; i < mates.length; i++) {
        const m = mates[i];
        if (m.sentOff || m.isGK || m === fromP || m.stunTimer > 0) continue;
        const fwd = fromP.z - m.z;
        if (fwd < 0.8) continue;
        const d = dist2D(fromP.x, fromP.z, m.x, m.z);
        if (d < 2.5 || d > 48) continue;

        const leadX = clamp(m.x, -this.PITCH.halfW + 1.5, this.PITCH.halfW - 1.5);
        const leadZ = clamp(m.z - 1.4, -this.PITCH.halfL + 2, this.PITCH.halfL - 2);
        const laneClear = this._computePassLaneClearance(fromP.x, fromP.z, leadX, leadZ, enemies);
        const laneSafety = clamp(laneClear / 8, 0, 1);

        let recClear = 10;
        for (let j = 0; j < enemies.length; j++) {
          const e = enemies[j];
          if (e.sentOff || e.isGK || e.stunTimer > 0) continue;
          const ed = dist2D(e.x, e.z, leadX, leadZ);
          if (ed < recClear) recClear = ed;
        }
        const openBonus = clamp(recClear / 6, 0, 1) * 10;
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
    },

    /** 相手ゴールライン付近（センタリング圏内）にいるかを判定 */
    _isInCenteringZone(p) {
      if (!p || p.team !== 'home' || p.isGK) return false;
      const oppGoalZ = -this.PITCH.halfL;
      const nearSideByline = p.z <= (oppGoalZ + 14.0) && Math.abs(p.x) >= 6.0;
      const veryNearGoalLine = p.z <= (oppGoalZ + 8.5);
      return nearSideByline || veryNearGoalLine;
    },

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
        if (dist2D(fromP.x, fromP.z, m.x, m.z) < 3.6) continue;
        const distGoal = Math.abs(m.z - oppGoalZ);
        if (distGoal > 24) continue;
        let minEnemy = 10;
        for (let j = 0; j < enemies.length; j++) {
          const e = enemies[j];
          if (e.sentOff || e.isGK || e.stunTimer > 0) continue;
          const ed = dist2D(e.x, e.z, m.x, m.z);
          if (ed < minEnemy) minEnemy = ed;
        }
        const score = Math.max(0, 14 - Math.abs(m.x)) * 1.4 + Math.max(0, 22 - distGoal) * 1.25 + clamp(minEnemy / 5, 0, 1) * 10;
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
        if (dist2D(fromP.x, fromP.z, tx, tz) < 4.0) {
          tx = fromP.x >= 0 ? -4.2 : 4.2;
          tz = oppGoalZ + 8.5;
        }
      } else {
        tx = fromP.x >= 0 ? -3.4 : 3.4;
        tz = oppGoalZ + 8.8;
      }
      this._executeLobPassToPoint(fromP, tx, tz, false, { isCentering: true });
    },

    _executePass(fromP, toP) {
      this._clearMoveTarget();
      const dist = dist2D(fromP.x, fromP.z, toP.x, toP.z);
      const speedMult = this._rollNormalBallSpeedMult();
      const baseDur = clamp(dist / this.cfg.SPEED.passSpeed, 0.24, 1.35);
      const dur = baseDur / speedMult;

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
      }
    },

    /** 地面ダブルタップ（またはFK・CK・センタリング）で指定地点へ高く弧を描く浮き球ロブパスを出す */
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

      const teamList = fromP.team === 'home' ? this.homePlayers : this.awayPlayers;
      let receiver = null;
      let bestD = Infinity;
      for (let i = 0; i < teamList.length; i++) {
        const m = teamList[i];
        if (m.sentOff || m.isGK || m === fromP || m.stunTimer > 0) continue;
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
      bs.arcH = isCentering
        ? clamp(2.4 + dist * 0.13, 2.8, 5.8)
        : clamp(2.8 + dist * 0.16, 3.2, 8.2);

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
          bs.lobVoicePending = true;
        }
        if (bs.directShotEligible) {
          this._emitHUD(true);
        }
      }
    },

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
    },

    /** 浮き球クロスを空中で直接叩き込むジャンピングヘディング／ボレー（満タン時は空中ひっさつ） */
    _executeDirectAerialShot(striker, bx, by, bz, forcedKind = null) {
      this._clearTransientBallFlags();
      this.moveMarker.hide();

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

      this.particles.spawnBurst(striker.x, contactY, striker.z, 24);
      this._tmpVec.set(0 - striker.x, 0, targetGoalZ - striker.z);
      if (this._tmpVec.lengthSq() < 0.001) this._tmpVec.set(0, 0, targetGoalZ < 0 ? -1 : 1);
      this._tmpVec.normalize();
      this._tmpVec2.set(striker.x, contactY, striker.z);
      this.shockwaves.spawn(
        this._tmpVec2,
        this._tmpVec,
        striker.team === 'home' ? '#fde047' : '#f87171'
      );

      if (striker.team === 'home') {
        this._triggerCrowdCheer(true, ['オーーッ!!', 'スゴイッ!!', 'イケーッ!!']);
      }
      this._initiateShot(striker, { aerialKind, startY: contactY });
    },

    /** ドリブル中のフェイント技（またぎステップ／くるりんターン）を発動 */
    _triggerDribbleFeint(carrier) {
      if (!carrier || carrier.sentOff || carrier.stunTimer > 0) return false;
      const fCfg = this.cfg.FEINT || { duration: 0.54, cooldown: 2.2 };
      if (carrier.feintTimer > 0 || carrier.feintCooldown > 0) return false;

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
    },

    /** 味方（または敵）にボール保持者への突進＆スライディングを指示 */
    _commandDefenderSlide(defender) {
      if (defender.team === 'home') {
        for (let i = 0; i < this.homePlayers.length; i++) {
          this.homePlayers[i].chaseCarrier = false;
        }
        this.tapPulse.trigger(defender.x, defender.z, '#22d3ee');
      }
      defender.chaseCarrier = true;
      defender.chaseTimer = 5.6;

      const carrier = this.ballState.carrier;
      if (carrier && dist2D(defender.x, defender.z, carrier.x, carrier.z) <= this.cfg.DEFENSE.slideTriggerDist) {
        this._startSlidingTackle(defender, carrier);
      }
    },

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
  });
})(window);
