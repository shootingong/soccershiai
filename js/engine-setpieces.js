/**
 * セットプレー＆アウト処理モジュール（MatchEngine プロトタイプ拡張）
 * 責務：
 *  - フリーキック（オフサイド防止配置・壁配置）／トラップミス／アウト一時停止
 *  - コーナーキック／ゴールキック／スローインのセットアップ＆オート実行
 */
(function (root) {
  'use strict';

  const SoccerGame = (root.SoccerGame = root.SoccerGame || {});
  const MatchEngine = SoccerGame.MatchEngine;
  if (!MatchEngine) return;

  const { clamp, dist2D } = SoccerGame.MathUtil;

  Object.assign(MatchEngine.prototype, {
    /** ファウル地点からフリーキック配置をセットアップ（壁配置＆キッカー構え） */
    _setupFreeKick(kicker) {
      this._clearMoveTarget();
      this._hideAllVisualGuides();
      this.ball.clearSpecialAura();
      this.specialVfx.clear();
      this.players.forEach(p => this._resetPlayerTransientState(p));

      const team = kicker.team;
      // フィールド選手10人全員退場という極端ケースではGKを敵陣へワープさせず自陣ゴールキック再開へ安全フォールバック
      if (kicker.isGK) {
        const ownHalf = (team === 'home' && kicker.z > 0) || (team === 'away' && kicker.z < 0);
        if (!ownHalf) {
          this._setupGoalKick(team, kicker.x >= 0 ? 1 : -1);
          return;
        }
      }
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
      const wallPlayers = [];
      opps.forEach((op, idx) => {
        op.stunTimer = 0;
        op.slideTimer = 0;
        op.chaseCarrier = false;
        if (idx < wallCount) {
          const lateral = (idx - (wallCount - 1) / 2) * 1.45;
          op.x = clamp(spotX + ux * wallDist + px * lateral, -this.PITCH.halfW + 1.8, this.PITCH.halfW - 1.8);
          op.z = clamp(spotZ + uz * wallDist + pz * lateral, -this.PITCH.halfL + 3.0, this.PITCH.halfL - 3.0);
          wallPlayers.push(op);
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
        wallPlayers,
        aiTimer: team === 'away' ? 2.15 : 0
      };
      this._resetPassCombo();
      this._resetPossessionProgress(team, { grace: team === 'home' });

      this.enterPhase('freeKick');
      this.moveMarker.show(spotX, spotZ);
      this.tapPulse.trigger(spotX, spotZ, team === 'home' ? '#fde047' : '#ef4444');
      this.goalTapGuide.group.visible = (team === 'home');

      this._spawnComicPop('フリーキック!!', spotX, 2.2, spotZ, team === 'home' ? 'special' : 'danger');
      this.sound.say(team === 'home' ? 'freeKick' : 'freeKickAway', { priority: 2, queueAfterCurrent: true });
      if (team === 'home' && spotZ < -10) {
        this._triggerCrowdCheer(true, ['チャンスだー!!', 'イケーッ!!', 'ガンバレー!!']);
      }
      this._emitHUD(true);
    },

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
      this._clearTransientBallFlags();
      this._resetPassCombo();

      this.ball.setPosition(bx, Math.max(this.ball.radius, 0.45), bz);
      this.particles.spawnBurst(bx, 0.85, bz, 12);
      this.dustPool.spawn(player.x, 0, player.z, 5);
      this.sound.sfx('trapMiss');
      this._spawnComicPop('トラップミス!!', bx, 1.9, bz, player.team === 'home' ? 'danger' : 'steal');
      this.sound.say('trapMiss', { priority: 2, queueAfterCurrent: true });
    },

    /** ゴールライン割れ／タッチライン割れ／外ネット当たりの一時停止フェーズ（実況終了を待って各セットプレーへ遷移） */
    _startOutPause(type, team, side, reason = 'out', spotZ = 0) {
      this._clearMoveTarget();
      this._hideAllVisualGuides();
      this.ball.clearSpecialAura();
      this.specialVfx.clear();

      const bs = this.ballState;
      bs.mode = 'carried';
      bs.carrier = null;
      bs.lastTeam = team;
      bs.looseVx = 0;
      bs.looseVy = 0;
      bs.looseVz = 0;
      this._clearTransientBallFlags();
      this._resetPassCombo();

      this.pendingOut = {
        type,
        team,
        side: side >= 0 ? 1 : -1,
        reason,
        spotZ: clamp(spotZ || 0, -this.PITCH.halfL + 4.5, this.PITCH.halfL - 4.5)
      };
      this.enterPhase('outPause', {
        timer: reason === 'shotMiss' ? 1.25 : 1.05,
        maxWait: 10.5,
        voiceDoneDelay: 0.22
      });

      this.sound.sfx('whistle');
      if (this.cb.onBanner) {
        // outPause 完了時の onBannerHide() で実況音声と同時終了させる（duration=null で無表示待ちを防止）
        if (type === 'cornerKick') {
          this.cb.onBanner(
            '🚩 コーナーキック！',
            team === 'home' ? 'キミの コーナーキック！ チャンス！' : 'ライバルの コーナーキック！ ゴールまえを まもろう！',
            team === 'home' ? 'home' : 'away',
            null
          );
        } else if (type === 'throwIn') {
          this.cb.onBanner(
            '🙌 スローイン！',
            team === 'home' ? 'キミの スローインから スタート！' : 'ライバルの スローイン！ ボールを みよう！',
            team === 'home' ? 'home' : 'away',
            null
          );
        } else {
          this.cb.onBanner(
            '🥅 ゴールキック！',
            team === 'home' ? 'キミの ゴールキックから スタート！' : 'ライバルの ゴールキックで スタート！',
            'info',
            null
          );
        }
      }
      this._emitHUD(true);
    },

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
      // フィールド選手10人全員退場時はGKを敵陣コーナーへワープさせず自陣ゴールキックへ安全フォールバック
      if (!attackField.length) {
        this._setupGoalKick(team, cSide);
        return;
      }

      // コーナーキッカー選出（右コーナーはRW、左コーナーはLWを優先）
      const preferRole = cSide >= 0 ? 'RW' : 'LW';
      const kicker = attackField.find(p => p.role === preferRole)
        || attackField.find(p => p.role === 'CM' || p.role === 'RCM' || p.role === 'LCM')
        || attackField[0];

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
      this._resetPassCombo();
      this._resetPossessionProgress(team, { grace: team === 'home' });
      this.enterPhase('cornerKick');
      this.moveMarker.show(spotX, spotZ);
      this.tapPulse.trigger(spotX, spotZ, team === 'home' ? '#fde047' : '#ef4444');
      this._spawnComicPop('コーナーキック!!', spotX, 2.2, spotZ, team === 'home' ? 'special' : 'danger');
      this.sound.say(team === 'home' ? 'cornerKickHome' : 'cornerKickAway', { priority: 2, queueAfterCurrent: true });
      if (team === 'home') {
        this._triggerCrowdCheer(true, ['チャンスだー!!', 'イケーッ!!', 'ガンバレー!!']);
      }
      this._emitHUD(true);
    },

    /** ゴールキックのセットアップ（GKがゴールエリアから前方の味方へ蹴り出して再開） */
    _setupGoalKick(team, side) {
      this._clearMoveTarget();
      this.ball.clearSpecialAura();
      this.specialVfx.clear();
      this.catchRing.group.visible = false;
      this.goalTapGuide.group.visible = false;

      const gSide = side === 0 ? 0 : (side > 0 ? 1 : -1);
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
      this._resetPassCombo();
      this._resetPossessionProgress(team, { grace: team === 'home' });
      this.enterPhase('goalKick');
      this.moveMarker.show(spotX, spotZ);
      this.tapPulse.trigger(spotX, spotZ, team === 'home' ? '#38bdf8' : '#ef4444');
      this._spawnComicPop('ゴールキック!!', spotX, 2.2, spotZ, team === 'home' ? 'steal' : 'normal');
      this.sound.say(team === 'home' ? 'goalKickHome' : 'goalKickAway', { priority: 2, queueAfterCurrent: true });
      this._emitHUD(true);
    },

    /** 右下の丸ボタン押し時：キミのコーナーキックをゴール前の好位置へクロス */
    _executeHomeCornerKickAuto() {
      const sp = this.setPiece;
      if (!sp.kicker) return;
      this.enterPhase('playing');
      const boxMates = this.homePlayers.filter(
        p => !p.sentOff && !p.isGK && p !== sp.kicker && p.z < -this.PITCH.halfL + 16 && Math.abs(p.x) < 13
      );
      if (boxMates.length) {
        const tgt = boxMates[Math.floor(Math.random() * boxMates.length)];
        this._executeLobPassToPoint(sp.kicker, tgt.x, clamp(tgt.z - 0.8, -this.PITCH.halfL + 4.8, -this.PITCH.halfL + 13.5));
      } else {
        this._executeLobPassToPoint(sp.kicker, 0, -this.PITCH.halfL + 8.0);
      }
    },

    /** 右下の丸ボタン押し時：キミのゴールキックを前方のオープンな味方へ大きく蹴り出す */
    _executeHomeGoalKickAuto() {
      const sp = this.setPiece;
      if (!sp.kicker) return;
      this.enterPhase('playing');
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
    },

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
      // フィールド選手10人全員退場時はGKをタッチラインへワープさせず自陣ゴールキックへ安全フォールバック
      if (!throwField.length) {
        this._setupGoalKick(team, tSide);
        return;
      }

      // タッチラインに最も近いフィールド選手（または同サイドのSB/WG）をスロワーに選出
      let thrower = throwField[0];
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
      this._resetPassCombo();
      this._resetPossessionProgress(team, { grace: team === 'home' });
      this.enterPhase('throwIn');
      this.moveMarker.show(tSide * (this.PITCH.halfW - 0.6), spotZ);
      this.tapPulse.trigger(tSide * (this.PITCH.halfW - 0.6), spotZ, team === 'home' ? '#fde047' : '#ef4444');
      this._spawnComicPop('スローイン!!', thrower.x + inward * 1.4, 2.4, thrower.z, team === 'home' ? 'special' : 'danger');
      this.sound.say(team === 'home' ? 'throwInHome' : 'throwInAway', { priority: 2, queueAfterCurrent: true });
      this._emitHUD(true);
    },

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
      this._clearTransientBallFlags();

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
    },

    /** 右下の丸ボタン押し時：キミのスローインを一番投げやすい近くの味方へ投げる */
    _executeHomeThrowInAuto() {
      const sp = this.setPiece;
      if (!sp.kicker) return;
      this.enterPhase('playing');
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
  });
})(window);