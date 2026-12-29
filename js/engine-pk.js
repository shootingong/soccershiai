/**
 * PK戦・試合中PK拡張モジュール（MatchEngine プロトタイプ拡張）
 * 責務：
 *  - 延長戦同点時のPK戦（5本勝負＋サドンデス）
 *  - 試合中ペナルティエリア内ファウルによる1本勝負PK（北・南ゴール両対応）
 *  - PK照準タップ・GKダイブ／キャッチ判定・グローブ位置ボール吸着・勝敗判定
 */
(function (root) {
  'use strict';

  const SoccerGame = (root.SoccerGame = root.SoccerGame || {});
  const MatchEngine = SoccerGame.MatchEngine;
  if (!MatchEngine) return;

  const { clamp } = SoccerGame.MathUtil;

  Object.assign(MatchEngine.prototype, {
    /** 延長戦同点時のPK戦を開始 */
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
      this.enterPhase('pkIntro', { timer: 2.0, maxWait: 7.5, voiceDoneDelay: 0.2 });
      this.sound.setBgm('pk');
      this.sound.sfx('whistle');
      this.sound.say('pkStart', { priority: 3, queueAfterCurrent: true });
      // 前のイベントバナーが残っていれば消し、PKパネルだけで視界をクリアに保つ
      if (this.cb.onBannerHide) this.cb.onBannerHide();
      if (this.cb.onPKUpdate) this.cb.onPKUpdate(true, this.pk, 'まもなく PKせん スタート！');
      this._setupPKPositions('home', true);
    },

    /** 試合中のペナルティエリア内ファウルからPK（1本勝負）をセットアップ */
    _setupMatchPK(kicker) {
      this._clearMoveTarget();
      this.ball.clearSpecialAura();
      this.specialVfx.clear();
      this.catchRing.group.visible = false;
      if (this.pkCourseTarget) this.pkCourseTarget.hide();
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
        this._resetPlayerTransientState(p);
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

      this.enterPhase('pkAim', { timer: turn === 'home' ? 0 : 1.25 });
      this._spawnComicPop('PK!!', 0, 2.3, spotZ, turn === 'home' ? 'special' : 'danger');
      this._emitHUD(true);
    },

    /** PK戦の各キッカー・GK配置をセットアップ（keepIntro=true のときは pkIntro 待機を維持） */
    _setupPKPositions(turn, keepIntro = false) {
      this.pk.isMatchPK = false;
      this.pk.goalZ = -this.PITCH.halfL;
      this.pk.turn = turn;
      this.pk.tapSaved = false;
      this.ball.clearSpecialAura();
      this.specialVfx.clear();
      this.catchRing.group.visible = false;
      if (this.pkCourseTarget) this.pkCourseTarget.hide();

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
        this._resetPlayerTransientState(p);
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
      this.goalTapGuide.group.visible = (!keepIntro && turn === 'home');

      if (keepIntro) {
        this._emitHUD(true);
        return;
      }

      if (turn === 'home') {
        this.enterPhase('pkAim', { timer: 0 });
        if (this.cb.onPKUpdate) this.cb.onPKUpdate(true, this.pk, 'キミのキック！ ゴールの ねらうばしょを タップ！');
      } else {
        this.enterPhase('pkAim', { timer: 1.1 }); // 敵は1.1秒後に蹴ってくる
        if (this.cb.onPKUpdate) this.cb.onPKUpdate(true, this.pk, 'ライバルのキック！ ゴールわくないの 〇を タップでキャッチ！');
      }
      this._emitHUD(true);
    },

    /** 画面タップ座標からゴール面上のPK狙い点を逆算してシュート */
    _handlePKAimTap(clientX, clientY) {
      if (this.pk.turn !== 'home') return;
      const rect = this._getCanvasRect();
      const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
      const ndcY = -((clientY - rect.top) / rect.height) * 2 + 1;
      this._tapNdc.set(ndcX, ndcY);
      this._tapRay.setFromCamera(this._tapNdc, this.camera);

      const goalPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), this.PITCH.halfL);
      let aimX = (Math.random() < 0.5 ? -1 : 1) * 2.8;
      let aimY = 1.6;
      if (this._tapRay.ray.intersectPlane(goalPlane, this._tapHit)) {
        aimX = clamp(this._tapHit.x, -this.PITCH.goalWidth * 0.43, this.PITCH.goalWidth * 0.43);
        aimY = clamp(this._tapHit.y, 0.55, this.PITCH.goalHeight - 0.5);
      }
      this._launchPKShot(aimX, aimY);
    },

    /** PKシュートを発射 */
    _launchPKShot(aimX, aimY) {
      const goalZ = this.pk.goalZ;
      const outSign = goalZ < 0 ? -1 : 1; // 北ゴール:-1, 南ゴール:+1
      const inSign = -outSign;
      const spotZ = goalZ + inSign * this.PITCH.penaltySpotD;
      const halfGW = this.PITCH.goalWidth / 2;
      const kicker = this.pk.kicker;
      kicker.char.playAction('shootKick', { loop: false, dur: 0.92 });
      this._setPlayerMood(kicker, 'shoot', 1.5);
      this._setPlayerMood(this.pk.keeper, 'shoot', 1.5);
      this.sound.sfx('kick');
      this.goalTapGuide.group.visible = false;

      // GKが両手ダイブで確実に触れ、かつコース〇表示がゴール枠内へ綺麗に収まる範囲にクランプ
      const safeX = clamp(aimX, -(halfGW - 1.05), halfGW - 1.05);
      const safeY = clamp(aimY, 0.92, this.PITCH.goalHeight - 0.92);
      const saveZ = goalZ + inSign * 0.95; // GKの立ち位置と完全一致（ピッチ内側）
      const netEndZ = goalZ + outSign * 1.55; // ゴール時の奥ネット着弾位置

      const bs = this.ballState;
      bs.mode = 'shot';
      bs.shotTeam = this.pk.turn;
      bs.isSpecial = false;
      bs.caughtByTap = false;
      bs.gkDove = false;
      const speedMult = this._rollNormalBallSpeedMult();
      const baseDur = this.pk.turn === 'away' ? 1.22 : 0.78;
      bs.t = 0;
      bs.speedMult = speedMult;
      bs.dur = baseDur / speedMult; // PK通常シュートも0.5〜1.0倍のランダム速度
      bs.pGkPlane = 0.80; // p=0.80 でちょうどGKの手元Z面（saveZ）を通過
      // ボールがゴールライン（goalZ）を越える正確な進行度（この手前まで〇タップでキャッチOK）
      bs.pGoalLine = bs.pGkPlane + (1 - bs.pGkPlane) * (0.95 / (0.95 + 1.55));
      bs.pkAimX = safeX;
      bs.pkAimY = safeY;
      bs.pkSaveZ = saveZ;
      bs.pkGoalZ = goalZ;
      bs.pkOutSign = outSign;
      bs.startPos.set(0, this.ball.radius, spotZ);
      bs.goalCrossPos.set(safeX, safeY, saveZ);
      bs.endPos.set(safeX, safeY * 0.92, netEndZ);
      bs.arcH = 0.55;

      // フェーズ遷移でガイドを一括クリアした後に、敵PK時のみゴール枠内の「〇」ターゲットを表示
      this.enterPhase('pkShot');
      this.catchRing.group.visible = false;

      if (this.pk.turn === 'home') {
        // 敵GKの読み：30%でコースを読んでセーブ、70%でゴール
        bs.willScore = Math.random() < 0.70;
        if (this.pkCourseTarget) this.pkCourseTarget.hide();
      } else {
        // 敵PK：ゴール枠内のシュートコースへ「〇」を表示し、ボールがゴールに入る前までに〇をタップすればキャッチ！
        bs.willScore = true;
        if (this.pkCourseTarget) {
          this.pkCourseTarget.show(safeX, safeY, goalZ + inSign * 1.12);
        }
      }
      this._emitHUD(true);
    },

    /** 敵PK時のゴール枠内「〇」タップによるキャッチ判定（ボールがゴールに入る前まで受付） */
    _tryPKCatchTap(clientX, clientY) {
      if (this.pk.tapSaved) return;
      const bs = this.ballState;
      const p = bs.t / Math.max(0.05, bs.dur);
      const ballZ = this.ball.group.position.z;
      const beforeGoalLine = ((ballZ - bs.pkGoalZ) * bs.pkOutSign < 0) && (p < bs.pGoalLine);
      if (!beforeGoalLine) return;

      // 1. ゴール枠内の〇中心との2D投影距離で判定
      const targetZ = bs.pkGoalZ - bs.pkOutSign * 1.12;
      let hitTarget = this._isTapNearWorld(clientX, clientY, bs.pkAimX, bs.pkAimY, targetZ, 82);

      // 2. 3Dレイキャストでゴール面との交点距離もチェック（縦画面・距離差によらず見た目通りの〇当たり判定）
      if (!hitTarget) {
        const rect = this._getCanvasRect();
        this._tapNdc.set(
          ((clientX - rect.left) / rect.width) * 2 - 1,
          -((clientY - rect.top) / rect.height) * 2 + 1
        );
        this._tapRay.setFromCamera(this._tapNdc, this.camera);
        if (!this._pkTargetPlane) this._pkTargetPlane = new THREE.Plane();
        if (!this._pkPlaneNormal) this._pkPlaneNormal = new THREE.Vector3(0, 0, 1);
        this._pkTargetPlane.set(this._pkPlaneNormal, -targetZ);
        if (this._tapRay.ray.intersectPlane(this._pkTargetPlane, this._tapHit)) {
          const d3 = Math.hypot(this._tapHit.x - bs.pkAimX, this._tapHit.y - bs.pkAimY);
          if (d3 <= 1.32) hitTarget = true;
        }
      }
      if (!hitTarget) return;

      this.pk.tapSaved = true;
      bs.caughtByTap = true;
      bs.willScore = false;
      if (this.pkCourseTarget) this.pkCourseTarget.hide();

      const keeper = this.pk.keeper;
      const keeperFaceSign = (bs.pkOutSign < 0) ? 1 : -1;
      this.particles.spawnBurst(bs.pkAimX, bs.pkAimY, bs.pkSaveZ, 22);

      // GK面をわずかに過ぎた直後〜ゴールライン直前のギリギリタップなら、その場で飛びついて即キャッチ確定！
      if (p >= bs.pGkPlane) {
        bs.gkDove = true;
        keeper.rotY = bs.pkOutSign < 0 ? 0 : Math.PI;
        keeper.char.root.rotation.y = keeper.rotY;
        keeper.char.playAction('keeperDive', {
          startX: keeper.char.bodyRoot.position.x,
          hitX: bs.pkAimX * keeperFaceSign,
          hitY: bs.pkAimY,
          dur: 0.16,
          loop: false
        });
        this._finishPKKick(false);
        return;
      }

      // GKライン到達前：既にダイブ開始済み、または到着0.55秒以内なら即座に正確な〇座標へダイブ軌道修正
      const timeToSave = Math.max(0.14, bs.dur * bs.pGkPlane - bs.t);
      if (bs.gkDove || timeToSave <= 0.55) {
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
      }

      this.sound.sfx('catch');
      this._spawnComicPop('ナイスセーブ!!', bs.pkAimX, bs.pkAimY + 0.9, bs.pkSaveZ, 'catch');
      this._emitHUD(true);
    },

    /** PKキックの成否確定処理（試合中PK／PK戦の両方に対応） */
    _finishPKKick(scored) {
      this.catchRing.group.visible = false;
      if (this.pkCourseTarget) this.pkCourseTarget.hide();
      const turn = this.pk.turn;
      const bs = this.ballState;
      const goalZ = this.pk.goalZ;
      const inSign = -(bs.pkOutSign || -1);

      // セーブ時の共通演出（ダイブ着地後はそのまま両手抱え込みポーズへ繋ぎ、常に両グローブの中点へボールを吸着）
      const applySaveVisual = () => {
        const keeper = this.pk.keeper;
        this._setPlayerMood(keeper, 'steal', 2.4);
        this._setPlayerMood(this.pk.kicker, 'shock', 2.0);
        if (keeper.char.action && keeper.char.action.type === 'keeperDive') {
          keeper.char.snapKeeperDivePeak();
          this.pk.saveDiveX = keeper.char.action.targetX !== undefined
            ? keeper.char.action.targetX
            : (keeper.char.bodyRoot.position.x || 0);
        } else {
          this.pk.saveDiveX = 0;
          keeper.char.playAction('gkHoldBall', { loop: true });
          SoccerGame.MatchAssets.updateMatchCharacter(keeper.char, 0, this.clockTime);
        }
        this._syncBallToKeeperGloves(keeper);
        const bp = this.ball.group.position;
        this.particles.spawnBurst(bp.x, bp.y, bp.z, 28);
        this.sound.sfx('catch');
        this.sound.say(turn === 'home' ? 'pkMissHome' : 'pkSaveHome', { priority: 3, queueAfterCurrent: true });
        if (turn === 'away') {
          // PK HUDや「セーブ!!」ポップと重ならないよう、大歓声SE＆観客ウェーブのみ発生
          this._triggerCrowdCheer(false, null, { force: true });
        }
        this._spawnComicPop('セーブ!!', bp.x, bp.y + 0.9, bp.z, 'catch');
      };

      // 試合中のペナルティエリア内ファウルによるPKの場合
      if (this.pk.isMatchPK) {
        this.stats.shots[turn]++;
        if (scored) {
          this.pk.isMatchPK = false;
          this.ballState.goalCrossPos.set(bs.pkAimX, bs.pkAimY, goalZ);
          this._onGoalScored(turn, this.pk.kicker, bs.pkAimX, goalZ, false);
          return;
        }
        this.stats.saves[this.pk.keeper.team]++;
        applySaveVisual();
        this.enterPhase('pkResultWait', { timer: 1.1, maxWait: 7.5, voiceDoneDelay: 0.22 });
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
        this.sound.say(turn === 'home' ? 'pkGoalHome' : 'pkGoalAway', { priority: 3, queueAfterCurrent: true });
        if (turn === 'home') {
          // PK HUDや「ゴーーール!!」ポップと重ならないよう、大歓声SE＆観客ウェーブのみ発生
          this._triggerCrowdCheer(false, null, { force: true });
        }
        this._spawnComicPop('ゴーーール!!', 0, 2.4, goalZ + inSign * 2, turn === 'home' ? 'special' : 'danger');
      } else {
        applySaveVisual();
      }

      if (this.cb.onPKUpdate) {
        this.cb.onPKUpdate(true, this.pk, scored ? '⚽ ゴール!!' : '🧤 ナイスセーブ!!');
      }
      this.enterPhase('pkResultWait', { timer: 1.45, maxWait: 7.5, voiceDoneDelay: 0.22 });
    },

    /** PK戦の勝敗決着判定（5本勝負＋サドンデス） */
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
    },

    /** GKの左右グローブ実ワールド座標の中点へボールを密着配置（ダイブ中・抱え込み中ともズレゼロ） */
    _syncBallToKeeperGloves(keeper) {
      if (!keeper || !keeper.char) return;
      const ch = keeper.char;
      ch.root.updateMatrixWorld(true);
      if (!this._pkGloveL) this._pkGloveL = new THREE.Vector3();
      if (!this._pkGloveR) this._pkGloveR = new THREE.Vector3();
      this._pkGloveL.set(0, -0.56, 0.04);
      this._pkGloveR.set(0, -0.56, 0.04);
      ch.leftArm.localToWorld(this._pkGloveL);
      ch.rightArm.localToWorld(this._pkGloveR);
      const gx = (this._pkGloveL.x + this._pkGloveR.x) * 0.5;
      const gy = Math.max(this.ball.radius, (this._pkGloveL.y + this._pkGloveR.y) * 0.5);
      const gz = (this._pkGloveL.z + this._pkGloveR.z) * 0.5;
      this.ball.setPosition(gx, gy, gz);
    },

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
        if (this._tickVoiceWaitPhase(dt)) {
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
            const aimX = side * (0.75 + Math.random() * 2.45);
            const aimY = 0.95 + Math.random() * 1.70;
            this._launchPKShot(aimX, aimY);
          }
        }
        return;
      }

      if (this.phase === 'pkShot') {
        const bs = this.ballState;
        bs.t += dt;
        const p = clamp(bs.t / Math.max(0.05, bs.dur), 0, 1);

        // 2区間補間：p <= pGkPlane でGKの両手Z面（saveZ）へ正確に到達、ゴール時はそのまま奥ネットへ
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
        this.ball.mesh.rotation.x += dt * (18 * (bs.speedMult || 1));

        if (this.pk.isMatchPK) {
          this.replay.record(dt, this.players, this.ball);
        }

        this.catchRing.group.visible = false;
        const beforeGoalLine = ((bz - bs.pkGoalZ) * bs.pkOutSign < 0) && (p < bs.pGoalLine);
        if (this.pk.turn === 'away' && !this.pk.tapSaved && beforeGoalLine) {
          if (this.pkCourseTarget) {
            this.pkCourseTarget.update(this.clockTime, clamp(p / Math.max(0.05, bs.pGoalLine), 0, 1));
          }
        } else if (this.pkCourseTarget) {
          this.pkCourseTarget.hide();
        }

        // GKライン到達の約0.44秒前にGKがダイブ開始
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

        // GKライン到達時：セーブ判定ならここで両手キャッチ確定（ゴールに入れない）
        if (p >= bs.pGkPlane && !bs.willScore) {
          this._finishPKKick(false);
          return;
        }
        if (p >= 1) {
          this._finishPKKick(true);
        }
        return;
      }

      if (this.phase === 'pkResultWait') {
        // セーブ後：ダイブ着地が完了した瞬間に keeperIdle（両手開き）へ戻さず、その場で gkHoldBall（両手抱え込み）へ移行し常に両グローブ間へボールを密着保持
        if (!this.ballState.willScore && this.pk.keeper) {
          const k = this.pk.keeper;
          const a = k.char.action;
          const keeperFaceSign = (this.ballState.pkOutSign < 0) ? 1 : -1;
          if (!a || (a.type !== 'keeperDive' && a.type !== 'gkHoldBall')) {
            const halfGW = this.PITCH.goalWidth / 2;
            const diveLocalX = this.pk.saveDiveX || 0;
            this.pk.saveDiveX = 0;
            k.x = clamp(k.x + diveLocalX * keeperFaceSign, -(halfGW - 0.55), halfGW - 0.55);
            k.char.root.position.set(k.x, 0, k.z);
            k.char.root.rotation.y = k.rotY;
            k.char.bodyRoot.position.set(0, 0, 0);
            k.char.bodyRoot.rotation.set(0, 0, 0);
            k.char.playAction('gkHoldBall', { loop: true });
            SoccerGame.MatchAssets.updateMatchCharacter(k.char, 0, this.clockTime);
          }
          this._syncBallToKeeperGloves(k);
        }
        // 実況音声が最後まで鳴り終えてから次へ進む（途中キャンセル防止）
        if (this._tickVoiceWaitPhase(dt)) {
          // 試合中PKがセーブされた場合：セットプレー練習中なら選択画面へ戻り、通常試合ならGK保持から続行
          if (this.pk.isMatchPK) {
            if (this.setPieceSimMode) {
              this.pk.isMatchPK = false;
              this._finishSetPieceSimPlay();
              return;
            }
            const gk = this.pk.keeper;
            this.pk.isMatchPK = false;
            const halfGW = this.PITCH.goalWidth / 2;
            const keeperFaceSign = (this.ballState.pkOutSign < 0) ? 1 : -1;
            const diveOffset = (gk.char.action && gk.char.action.type === 'keeperDive')
              ? gk.char.bodyRoot.position.x
              : (this.pk.saveDiveX || 0);
            this.pk.saveDiveX = 0;
            gk.x = clamp(gk.x + diveOffset * keeperFaceSign, -(halfGW - 0.55), halfGW - 0.55);
            gk.z = gk.team === 'home' ? (this.PITCH.halfL - 2.1) : (-this.PITCH.halfL + 2.1);
            gk.rotY = gk.team === 'home' ? Math.PI : 0;
            gk.char.root.position.set(gk.x, 0, gk.z);
            gk.char.root.rotation.y = gk.rotY;
            gk.char.bodyRoot.position.set(0, 0, 0);
            gk.char.bodyRoot.rotation.set(0, 0, 0);
            gk.char.playAction('gkHoldBall', { loop: true });

            const bs = this.ballState;
            bs.mode = 'gkHold';
            bs.carrier = gk;
            bs.lastTeam = gk.team;
            bs.gkHoldTimer = 0.42;
            this.ball.setPosition(gk.x + Math.sin(gk.rotY) * 0.54, 1.09, gk.z + Math.cos(gk.rotY) * 0.54);
            this.enterPhase('playing', { emitHUD: true });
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
  });
})(window);
