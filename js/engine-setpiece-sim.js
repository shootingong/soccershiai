/**
 * セットプレー専用シミュレーター拡張モジュール（MatchEngine プロトタイプ拡張）
 * 責務：
 *  - タイトル画面から起動できる 5種セットプレー練習モード
 *    （フリーキック／ゴールキック／PK／コーナーキック／スローイン）
 *  - キミ／ライバルの切替、左／中央／右の位置切替、即リトライ・選択画面復帰
 */
(function (root) {
  'use strict';

  const SoccerGame = (root.SoccerGame = root.SoccerGame || {});
  const MatchEngine = SoccerGame.MatchEngine;
  if (!MatchEngine) return;

  Object.assign(MatchEngine.prototype, {
    /** セットプレーシミュレーター待機画面へ移行 */
    enterSetPieceSimMode() {
      this.setPieceSimMode = true;
      this.simMode = false;
      this.paused = false;
      this.scores.home = 0;
      this.scores.away = 0;
      this.tension.home = 0;
      this.tension.away = 0;
      this.tensionNotifiedFull = false;
      this.period = 'firstHalf';
      this.periodTimeLeft = 999;
      this.replay.stop();
      this.replay.clear();
      this.ball.clearSpecialAura();
      this.specialVfx.clear();
      this.netRip.reset();
      this._clearMoveTarget();
      this.catchRing.group.visible = false;
      if (this.pkCourseTarget) this.pkCourseTarget.hide();
      this.goalTapGuide.group.visible = false;
      this.specialClash.active = false;
      this.pendingSpecialShot = null;
      this.pendingOut = null;
      this.pk.isMatchPK = false;
      this.spSimPlay = { started: false, elapsed: 0, promptShown: false };
      this.sound.stopVoice();
      this.sound.setBgm('firstHalf');

      this._setupSetPieceSimIdleScene();
      if (this.cb.onBannerHide) this.cb.onBannerHide();
      if (this.cb.onCutinHide) this.cb.onCutinHide();
      if (this.cb.onReplayState) this.cb.onReplayState(false, 0);
      if (this.cb.onPKUpdate) this.cb.onPKUpdate(false, this.pk, '');
      if (this.cb.onSetPieceSimPrompt) this.cb.onSetPieceSimPrompt(false, '');
      if (this.cb.onSetPieceSimState) this.cb.onSetPieceSimState(true, false);
      this._emitHUD(true);
    },

    /** セットプレーシミュレーターを終了してタイトル画面へ戻す */
    exitSetPieceSimMode() {
      this.setPieceSimMode = false;
      this.spSimPlay = { started: false, elapsed: 0, promptShown: false };
      this.returnToTitle();
      if (this.cb.onBannerHide) this.cb.onBannerHide();
      if (this.cb.onCutinHide) this.cb.onCutinHide();
      if (this.cb.onReplayState) this.cb.onReplayState(false, 0);
      if (this.cb.onSetPieceSimPrompt) this.cb.onSetPieceSimPrompt(false, '');
      if (this.cb.onSetPieceSimState) this.cb.onSetPieceSimState(false, false);
    },

    /** 練習中のセットプレーを手動中断して選択パネルへ戻る */
    stopSetPieceSimPlayback() {
      if (!this.setPieceSimMode) return;
      this.sound.stopVoice();
      this._finishSetPieceSimPlay();
    },

    /** 1回の練習完了後（ゴール・PKセーブ後）に音声を止めず選択パネルへ戻る */
    _finishSetPieceSimPlay() {
      if (!this.setPieceSimMode) return;
      this.replay.stop();
      this.ball.clearSpecialAura();
      this.specialVfx.clear();
      this.netRip.reset();
      this._clearMoveTarget();
      this.catchRing.group.visible = false;
      if (this.pkCourseTarget) this.pkCourseTarget.hide();
      this.goalTapGuide.group.visible = false;
      this.specialClash.active = false;
      this.pendingSpecialShot = null;
      this.pendingOut = null;
      this.pk.isMatchPK = false;
      this.spSimPlay = { started: false, elapsed: 0, promptShown: false };
      this._resetAllPlayerCards();
      if (this.cb.onBannerHide) this.cb.onBannerHide();
      if (this.cb.onCutinHide) this.cb.onCutinHide();
      if (this.cb.onReplayState) this.cb.onReplayState(false, 0);
      if (this.cb.onPKUpdate) this.cb.onPKUpdate(false, this.pk, '');
      if (this.cb.onSetPieceSimPrompt) this.cb.onSetPieceSimPrompt(false, '');
      this._setupSetPieceSimIdleScene();
      if (this.cb.onSetPieceSimState) this.cb.onSetPieceSimState(true, false);
      this._emitHUD(true);
    },

    /** 直前に選んだセットプレーを同じ条件でもう一度やり直す */
    replayLastSetPieceSim() {
      if (!this.setPieceSimMode) return;
      const last = this.lastSetPieceSim || { type: 'freeKick', team: 'home', pos: 'center' };
      this.runSetPieceSim(last.type, last.team, last.pos);
    },

    /** セットプレーシミュレーター待機時のスタジアム俯瞰表示 */
    _setupSetPieceSimIdleScene() {
      this.enterPhase('simIdle');
      this._resetPositionsForKickoff('home');
      this.stadium.updateScoreboard(0, 0, 'れんしゅう', 'セットプレー');
      this.camera.position.set(0, 22, 26);
      this._camCurLook.set(0, 1.4, -10);
      this.camera.lookAt(this._camCurLook);
    },

    /**
     * 指定されたセットプレーを即座にセットアップして体験開始
     * @param {'freeKick'|'goalKick'|'pk'|'cornerKick'|'throwIn'} type
     * @param {'home'|'away'} team
     * @param {'left'|'center'|'right'} posMode
     */
    runSetPieceSim(type, team = 'home', posMode = 'center') {
      if (!this.setPieceSimMode) this.setPieceSimMode = true;
      const safeTeam = team === 'away' ? 'away' : 'home';
      const safePos = (posMode === 'left' || posMode === 'right') ? posMode : 'center';
      this.lastSetPieceSim = { type, team: safeTeam, pos: safePos };

      this.paused = false;
      this.period = 'firstHalf';
      this.periodTimeLeft = 999;
      this.tension.home = 0;
      this.tension.away = 0;
      this.tensionNotifiedFull = false;
      this.replay.stop();
      this.replay.clear();
      this.ball.clearSpecialAura();
      this.specialVfx.clear();
      this.netRip.reset();
      this._clearMoveTarget();
      this.catchRing.group.visible = false;
      if (this.pkCourseTarget) this.pkCourseTarget.hide();
      this.goalTapGuide.group.visible = false;
      this.specialClash.active = false;
      this.pendingSpecialShot = null;
      this.pendingOut = null;
      this.pk.isMatchPK = false;
      this.spSimPlay = { started: false, elapsed: 0, promptShown: false };
      this.sound.stopVoice();
      if (this.cb.onBannerHide) this.cb.onBannerHide();
      if (this.cb.onCutinHide) this.cb.onCutinHide();
      if (this.cb.onReplayState) this.cb.onReplayState(false, 0);
      if (this.cb.onPKUpdate) this.cb.onPKUpdate(false, this.pk, '');
      if (this.cb.onSetPieceSimPrompt) this.cb.onSetPieceSimPrompt(false, '');

      // 全選手のカード・退場・スタミナ・表情を初期化して本番と同じ状態で練習開始
      this.players.forEach(p => {
        p.yellowCards = 0;
        p.sentOff = false;
        p.stamina = 1.0;
        this._resetPlayerTransientState(p);
        p.yellowBadge.group.visible = false;
        p.char.root.visible = true;
        p.char.bodyRoot.position.set(0, 0, 0);
        this._setPlayerMood(p, 'normal', 0);
      });
      this._resetPositionsForKickoff(safeTeam);

      const gkSide = safePos === 'left' ? -1 : (safePos === 'right' ? 1 : 0);
      const side = safePos === 'left' ? -1 : 1;
      const teamList = safeTeam === 'home' ? this.homePlayers : this.awayPlayers;
      const kicker = teamList.find(p => p.num === '10') || teamList.find(p => p.role === 'ST') || teamList.find(p => !p.isGK) || teamList[0];

      if (type === 'freeKick') {
        const fkX = safePos === 'left' ? -11.5 : (safePos === 'right' ? 11.5 : 0);
        const fkZ = safeTeam === 'home' ? -18.5 : 18.5;
        kicker.x = fkX;
        kicker.z = fkZ;
        kicker.char.root.position.set(fkX, 0, fkZ);
        this._setupFreeKick(kicker);
        this.camera.position.set(fkX * 0.85, 25.0, fkZ + (safeTeam === 'home' ? 23.0 : 25.0));
        this._camCurLook.set(fkX * 0.80, 1.2, fkZ + (safeTeam === 'home' ? -8.5 : 4.0));
        this.camera.lookAt(this._camCurLook);
      } else if (type === 'goalKick') {
        this._setupGoalKick(safeTeam, gkSide);
        const isHomeGK = safeTeam === 'home';
        this.camera.position.set(gkSide * 2.4, 27.0, isHomeGK ? 61.5 : -14.0);
        this._camCurLook.set(gkSide * 1.6, 1.1, isHomeGK ? 25.0 : -34.0);
        this.camera.lookAt(this._camCurLook);
      } else if (type === 'pk') {
        this._setupMatchPK(kicker);
        const goalZ = this.pk.goalZ;
        const inSign = goalZ < 0 ? 1 : -1;
        const spotZ = goalZ + inSign * this.PITCH.penaltySpotD;
        this.camera.position.set(0, 4.4, spotZ + inSign * 10.5);
        this._camCurLook.set(0, 1.85, goalZ + inSign * 1.0);
        this.camera.lookAt(this._camCurLook);
      } else if (type === 'cornerKick') {
        this._setupCornerKick(safeTeam, side);
        const isNorth = safeTeam === 'home';
        const targetGoalZ = isNorth ? -this.PITCH.halfL : this.PITCH.halfL;
        this.camera.position.set(side * 14.0, 33.0, isNorth ? (targetGoalZ + 31.0) : (targetGoalZ + 26.5));
        this._camCurLook.set(side * 12.8, 1.2, isNorth ? (targetGoalZ + 8.5) : (targetGoalZ - 8.5));
        this.camera.lookAt(this._camCurLook);
      } else if (type === 'throwIn') {
        const tiZ = safeTeam === 'home' ? -12.0 : 12.0;
        this._setupThrowIn(safeTeam, side, tiZ);
        this.camera.position.set(side * 20.0, 27.0, tiZ + 25.0);
        this._camCurLook.set(side * 18.5, 1.3, tiZ + (safeTeam === 'home' ? -4.5 : 2.5));
        this.camera.lookAt(this._camCurLook);
      }

      const spLabels = {
        freeKick: 'フリーキック',
        goalKick: 'ゴールキック',
        pk: 'PK',
        cornerKick: 'コーナー',
        throwIn: 'スローイン'
      };
      this.stadium.updateScoreboard(this.scores.home, this.scores.away, 'れんしゅう', spLabels[type] || 'セットプレー');
      if (this.cb.onSetPieceSimState) this.cb.onSetPieceSimState(true, true);
      this._emitHUD(true);
    }
  });
})(window);
