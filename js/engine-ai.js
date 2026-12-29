/**
 * 選手AI＆ポジショニングモジュール（MatchEngine プロトタイプ拡張）
 * 責務：
 *  - 敵ボール保持者のパス／浮き球クロス／シュート／ひっさつ／ダッシュ判断AI
 *  - スコア差に応じたライバルAIの自動作戦切替（攻撃押し上げ／リード守り）
 *  - 攻撃側サポート選手のパス受けポケット自動展開（2トップ横展開対応・GCゼロ設計）
 *  - 全22選手のフレーム更新・並走守備・選手間ソフト反発・ルーズボール回収
 */
(function (root) {
  'use strict';

  const SoccerGame = (root.SoccerGame = root.SoccerGame || {});
  const MatchEngine = SoccerGame.MatchEngine;
  if (!MatchEngine) return;

  const { clamp, dist2D, lerpAngle } = SoccerGame.MathUtil;

  // =========================================================================
  // GC削減用・事前確保定数＆再利用バッファ（毎フレームの新規配列／クロージャ生成ゼロ）
  // =========================================================================
  const ROLE_ORDER = {
    ST: 0, LW: 1, RW: 2, LCM: 3, RCM: 4, CM: 5, LB: 6, RB: 7, LCB: 8, RCB: 9
  };

  const SHADOW_OFFSET_PRESETS = {
    1: [0],
    2: [-3.4, 3.4],
    3: [-4.4, 0, 4.4],
    4: [-5.8, -1.9, 1.9, 5.8]
  };

  const SUPPORT_OFFSETS_HOME = [
    [0, 0],
    [-5.2, 0], [5.2, 0],
    [0, -4.8], [0, 4.6],
    [-4.5, -4.0], [4.5, -4.0],
    [-4.5, 3.8], [4.5, 3.8]
  ];

  const SUPPORT_OFFSETS_AWAY = [
    [0, 0],
    [-5.2, 0], [5.2, 0],
    [0, 4.8], [0, -4.6],
    [-4.5, 4.0], [4.5, 4.0],
    [-4.5, -3.8], [4.5, -3.8]
  ];

  const AWAY_TACTIC_ATTACK  = { lineShiftZ:  5.0, supportFwdBonus:  3.0, chaseMax: 3, shootBonus:  0.12 };
  const AWAY_TACTIC_BALANCE = { lineShiftZ:  0.0, supportFwdBonus:  0.0, chaseMax: 2, shootBonus:  0.00 };
  const AWAY_TACTIC_PROTECT = { lineShiftZ: -4.5, supportFwdBonus: -2.0, chaseMax: 2, shootBonus: -0.08 };

  const _tmpEnemies = [];
  const _tmpMates = [];
  const _tmpAssigned = [];
  for (let _i = 0; _i < 12; _i++) {
    _tmpAssigned.push({ x: 0, z: 0, angle: 0, dCar: 0 });
  }
  const _tmpTopDefs = [];
  const _tmpChasers = [];
  const _tmpHomeMates = [];
  const _shadowSlotMap = new Map();
  const _enemyPressTargetMap = new Map();
  const _pressGoalSlots = [];
  for (let _i = 0; _i < 6; _i++) {
    _pressGoalSlots.push({ x: 0, z: 0, speedMult: 1.0 });
  }

  // ソート用共有基準座標＆モジュール比較関数（フレーム内クロージャ生成を排除）
  let _sortRefX = 0;
  let _sortRefZ = 0;

  function _compareByRole(a, b) {
    const oa = ROLE_ORDER[a.role] !== undefined ? ROLE_ORDER[a.role] : 10;
    const ob = ROLE_ORDER[b.role] !== undefined ? ROLE_ORDER[b.role] : 10;
    if (oa !== ob) return oa - ob;
    return a.index - b.index;
  }

  function _compareByDistToRef(a, b) {
    return dist2D(a.x, a.z, _sortRefX, _sortRefZ) - dist2D(b.x, b.z, _sortRefX, _sortRefZ);
  }

  function _compareByX(a, b) {
    return a.x - b.x;
  }

  /** ソフト反発時のZ軸クランプ（ボール保持者のゴールライン突き抜け防止） */
  function _clampSepZ(p, z, carrier, pitchHalfL) {
    if (p === carrier) {
      const minZ = p.team === 'home' ? -pitchHalfL + 3.2 : -pitchHalfL + 2.0;
      const maxZ = p.team === 'home' ? pitchHalfL - 2.0 : pitchHalfL - 3.2;
      return clamp(z, minZ, maxZ);
    }
    const maxFieldL = pitchHalfL - 1.5;
    return clamp(z, -maxFieldL, maxFieldL);
  }

  // _updateOffBallPlayer へ渡す再利用コンテキスト（GCゼロ）
  const _offBallCtx = {
    bx: 0,
    bz: 0,
    carrier: null,
    supportAnchor: null,
    hasShadowMap: false,
    hasEnemyChase: false,
    highPressStage: 0,
    ballZRatio: 0,
    homeLineShift: 0,
    awayLineShift: 0
  };

  Object.assign(MatchEngine.prototype, {
    /**
     * スコア差に応じたライバルAIの作戦パラメータを取得
     * ・ビハインド時：前線押し上げ＋チェイス最大3人＋積極シュート
     * ・2点以上リード時：ラインを下げて堅実に守備
     */
    _getAwayTacticShift() {
      const diff = this.scores.away - this.scores.home;
      if (diff < 0) return AWAY_TACTIC_ATTACK;
      if (diff >= 2) return AWAY_TACTIC_PROTECT;
      return AWAY_TACTIC_BALANCE;
    },

    /** 敵ボール保持者の判断AI（ドリブル・ダッシュ・浮き球クロス・パス・シュート・ひっさつ） */
    _runEnemyCarrierAI(carrier) {
      const halfW = this.PITCH.halfW;
      const halfL = this.PITCH.halfL;
      const distToHomeGoal = halfL - carrier.z;
      const awayTactic = this._getAwayTacticShift();
      const isSpecialReady = this.tension.away >= this.cfg.TENSION.max;

      // 近くでプレスしてきている自チーム選手の有無を確認（GCゼロループ）
      let closeBlue = false;
      for (let i = 0; i < this.homePlayers.length; i++) {
        const h = this.homePlayers[i];
        if (!h.sentOff && !h.isGK && dist2D(h.x, h.z, carrier.x, carrier.z) < 6.5) {
          closeBlue = true;
          break;
        }
      }

      // 1. テンション100%時：発射タイミング・距離を毎回ばらけさせて「ひっさつシュート」発動！
      if (isSpecialReady) {
        const readyToUnleash =
          (this.enemySpecialHoldTimer <= 0 && carrier.z >= this.enemySpecialMinZ) ||
          distToHomeGoal <= 13.0;
        if (readyToUnleash) {
          this.enemyActionCooldown = 1.4;
          this.awayDashTimer = 0;
          this._initiateShot(carrier);
          return;
        }
      }

      // 2. 敵保持者もスタミナに余裕があればドリブルダッシュで仕掛けてくる
      if (
        carrier.stamina > 0.45 &&
        this.awayDashCooldown <= 0 &&
        distToHomeGoal > 10 &&
        distToHomeGoal < 42
      ) {
        const dashProb = closeBlue ? 0.52 : (this.scores.away < this.scores.home ? 0.44 : 0.26);
        if (Math.random() < dashProb) {
          this.awayDashTimer = 1.2 + Math.random() * 1.4;
          this.awayDashCooldown = 4.2 + Math.random() * 2.5;
        }
      }

      // 3. 深いサイド位置にいるときはゴール前の味方へ浮き球センタリング（ヘディング／ボレー連動）
      if (distToHomeGoal <= 18.0 && Math.abs(carrier.x) >= 10.5) {
        let bestBoxMate = null;
        let bestBoxScore = -Infinity;
        for (let i = 0; i < this.awayPlayers.length; i++) {
          const a = this.awayPlayers[i];
          if (a.sentOff || a === carrier || a.isGK || a.stunTimer > 0) continue;
          if (a.z < halfL - 18.5 || Math.abs(a.x) > 13.5) continue;
          const sc = (a.z - (halfL - 18.5)) * 1.2 - Math.abs(a.x) * 0.45 + Math.random() * 2.5;
          if (sc > bestBoxScore) {
            bestBoxScore = sc;
            bestBoxMate = a;
          }
        }
        if (bestBoxMate && Math.random() < 0.58) {
          const crossX = clamp(bestBoxMate.x * 0.85, -10.5, 10.5);
          const crossZ = clamp(bestBoxMate.z + 1.0, halfL - 13.5, halfL - 5.2);
          this.awayDashTimer = 0;
          this._executeLobPassToPoint(carrier, crossX, crossZ, false, { isCentering: true });
          this.enemyActionCooldown = 1.5;
          return;
        }
      }

      // 4. 通常シュート判定（ひっさつ温存待機中は暴発を避けてドリブル／パスで前進）
      if (!isSpecialReady) {
        if (distToHomeGoal <= this.PITCH.penaltyD + 3.5 && Math.abs(carrier.x) <= 17) {
          const boxShootProb = clamp(0.72 + awayTactic.shootBonus, 0.55, 0.88);
          if (Math.random() < boxShootProb || distToHomeGoal <= this.PITCH.goalAreaD + 2.5) {
            this.enemyActionCooldown = 1.4;
            this.awayDashTimer = 0;
            this._initiateShot(carrier);
            return;
          }
        }
        const midShootProb = clamp(0.16 + awayTactic.shootBonus * 0.5, 0.10, 0.28);
        if (distToHomeGoal <= 26 && Math.random() < midShootProb) {
          this.enemyActionCooldown = 1.4;
          this.awayDashTimer = 0;
          this._initiateShot(carrier);
          return;
        }
      }

      // 5. 前方やオープンな味方へ地上パスで展開
      const deepWing = distToHomeGoal < 11 && Math.abs(carrier.x) > 15;
      const tryPassProb = (closeBlue || deepWing) ? 0.62 : 0.22;
      if (Math.random() < tryPassProb) {
        let bestTarget = null;
        let bestScore = -Infinity;
        for (let i = 0; i < this.awayPlayers.length; i++) {
          const a = this.awayPlayers[i];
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
          this.awayDashTimer = 0;
          this._executePass(carrier, bestTarget);
          this.enemyActionCooldown = 1.55;
          return;
        }
      }

      // 6. 中盤からの裏抜け浮き球ロブパス（プレス回避・サイドチェンジにも活用）
      if (distToHomeGoal > 15 && distToHomeGoal < 58 && Math.random() < (closeBlue ? 0.28 : 0.16)) {
        let bestLobMate = null;
        let bestLobScore = -Infinity;
        for (let i = 0; i < this.awayPlayers.length; i++) {
          const a = this.awayPlayers[i];
          if (a.sentOff || a === carrier || a.isGK || a.stunTimer > 0) continue;
          const d = dist2D(carrier.x, carrier.z, a.x, a.z);
          const fwdGain = a.z - carrier.z;
          if (d < 10.5 || d > 29 || fwdGain < 7.5) continue;
          const sc = fwdGain * 1.2 + Math.abs(a.x - carrier.x) * 0.25 + Math.random() * 3.0;
          if (sc > bestLobScore) {
            bestLobScore = sc;
            bestLobMate = a;
          }
        }
        if (bestLobMate) {
          const lobX = clamp(bestLobMate.x, -halfW + 3.0, halfW - 3.0);
          const lobZ = clamp(bestLobMate.z + 3.0, -halfL + 6.0, halfL - 6.0);
          this.awayDashTimer = 0;
          this._executeLobPassToPoint(carrier, lobX, lobZ, false);
          this.enemyActionCooldown = 1.55;
          return;
        }
      }

      this.enemyActionCooldown = 0.85 + Math.random() * 0.55;
    },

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

      // 事前確保バッファへ詰め替え（GCゼロ）
      _tmpEnemies.length = 0;
      for (let i = 0; i < enemyList.length; i++) {
        const e = enemyList[i];
        if (!e.sentOff && !e.isGK && e.stunTimer <= 0) _tmpEnemies.push(e);
      }

      _tmpMates.length = 0;
      for (let i = 0; i < teamList.length; i++) {
        const p = teamList[i];
        if (!p.sentOff && !p.isGK && p !== anchor) _tmpMates.push(p);
      }
      _tmpMates.sort(_compareByRole);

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

      const offsets = team === 'home' ? SUPPORT_OFFSETS_HOME : SUPPORT_OFFSETS_AWAY;
      const tacticFwdShift = team === 'home'
        ? (this.getHomeTacticDef().supportFwdBonus || 0)
        : this._getAwayTacticShift().supportFwdBonus;

      let assignedCount = 0;

      for (let mIdx = 0; mIdx < _tmpMates.length; mIdx++) {
        const m = _tmpMates[mIdx];
        const isFrontMid = (
          m.role === 'ST' || m.role === 'LW' || m.role === 'RW' ||
          m.role === 'LCM' || m.role === 'RCM' || m.role === 'CM'
        );

        // 役割別の基準サポート座標（ボール保持者の位置＋作戦の前線押し上げ補正に応じてパス三角形を作る）
        let prefX;
        let fwdOff;
        if (m.role === 'ST') {
          fwdOff = 11.5 * fwdScale + tacticFwdShift;
          if (Math.abs(m.homeX) > 2.0) {
            // 2トップ（3-3-4／5-3-2）では各自の左右基準位置を活かして横幅を確保
            prefX = m.homeX * 0.92 + anchor.x * 0.14;
            if (Math.abs(prefX - anchor.x) < 5.2) {
              prefX += (m.homeX >= 0 ? 4.8 : -4.8);
            }
          } else {
            // 1トップ（4-3-3）はボール保持者の反対側中央へ顔を出す
            prefX = Math.abs(anchor.x) < 6.5 ? (anchor.x >= 0 ? -5.8 : 5.8) : clamp(-anchor.x * 0.25, -5.5, 5.5);
          }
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
          const laneClear = this._computePassLaneClearance(anchor.x, anchor.z, tx, tz, _tmpEnemies);
          let score = Math.min(laneClear, 7.5) * 4.4;
          if (laneClear < interceptNeed) {
            score -= 28 * (1 - laneClear / interceptNeed);
          }

          // 2. 相手DFからのマーク外し（フリースペース確保）
          let minEnemyDist = 12;
          for (let eIdx = 0; eIdx < _tmpEnemies.length; eIdx++) {
            const ed = dist2D(_tmpEnemies[eIdx].x, _tmpEnemies[eIdx].z, tx, tz);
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
          for (let aIdx = 0; aIdx < assignedCount; aIdx++) {
            const other = _tmpAssigned[aIdx];
            const dMate = dist2D(tx, tz, other.x, other.z);
            if (dMate < 8.6) {
              score -= 70 * (1 - dMate / 8.6);
            }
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
        if (assignedCount < _tmpAssigned.length) {
          const slot = _tmpAssigned[assignedCount++];
          slot.x = bestX;
          slot.z = bestZ;
          slot.angle = bestAngle;
          slot.dCar = bestDCar;
        }
      }
    },

    /** 敵AIのタイマー更新（ひっさつタイミング分散・ダッシュクールダウン・スライディング判断） */
    _updateEnemySlideAndTimers(carrier, dt) {
      // 敵ダッシュタイマー＆クールダウン更新
      if (this.awayDashCooldown > 0) this.awayDashCooldown = Math.max(0, this.awayDashCooldown - dt);
      if (carrier && carrier.team === 'away') {
        if (this.awayDashTimer > 0) this.awayDashTimer = Math.max(0, this.awayDashTimer - dt);
      } else {
        this.awayDashTimer = 0;
      }

      // 敵ひっさつ発射タイミング分散タイマー（満タン直後の機械的即撃ちを防止）
      if (this.tension.away >= this.cfg.TENSION.max) {
        if (!this._enemySpecialArmed) {
          this._enemySpecialArmed = true;
          this.enemySpecialHoldTimer = 0.6 + Math.random() * 2.0;
          this.enemySpecialMinZ = -2 + Math.random() * 18;
        } else if (carrier && carrier.team === 'away' && this.enemySpecialHoldTimer > 0) {
          this.enemySpecialHoldTimer = Math.max(0, this.enemySpecialHoldTimer - dt);
        }
      } else {
        this._enemySpecialArmed = false;
        this.enemySpecialHoldTimer = 0;
      }

      // 敵AIのスライディング判断（自チームがボール保持時・ハイプレス段階に応じて積極性アップ）
      if (carrier && carrier.team === 'home') {
        const hp = this.cfg.DEFENSE.highPress || {};
        const stage = this.homeHighPressStage || 0;
        const inGrace = (this.homePressGraceTimer || 0) > 0;
        const baseSlideInterval = stage >= 2
          ? (hp.stage2SlideInterval || 1.35)
          : (stage === 1 ? (hp.stage1SlideInterval || 2.2) : this.cfg.DEFENSE.enemySlideInterval);
        const jitterMax = stage >= 2 ? 0.45 : (stage === 1 ? 0.65 : 1.1);

        // ハイプレス段階が上がった瞬間に長いクールダウンが残っていれば短縮クランプ
        if (stage >= 1 && this.enemySlideCooldown > baseSlideInterval) {
          this.enemySlideCooldown = baseSlideInterval * 0.65;
        }

        if (!inGrace) {
          this.enemySlideCooldown -= dt;
          if (this.enemySlideCooldown <= 0) {
            let nearestEnemy = null;
            let minD = stage >= 1 ? 5.8 : 5.2;
            for (let i = 0; i < this.awayPlayers.length; i++) {
              const e = this.awayPlayers[i];
              if (e.sentOff || e.isGK || e.stunTimer > 0 || e.slideTimer > 0) continue;
              const d = dist2D(e.x, e.z, carrier.x, carrier.z);
              if (d < minD) {
                minD = d;
                nearestEnemy = e;
              }
            }
            if (nearestEnemy) {
              this._startSlidingTackle(nearestEnemy, carrier);
              this.enemySlideCooldown = baseSlideInterval + Math.random() * jitterMax;
            } else {
              this.enemySlideCooldown = stage >= 1 ? 0.25 : 0.45;
            }
          }
        }
      }
    },

    /** 並走守備スロット＆敵チェイス／パスコース遮断セットを再利用バッファで準備（GCゼロ） */
    _prepareDefenseMarkerSets(carrier, awayTactic) {
      _shadowSlotMap.clear();
      _enemyPressTargetMap.clear();
      let hasShadowMap = false;
      let hasEnemyChase = false;
      const halfW = this.PITCH.halfW;
      const halfL = this.PITCH.halfL;

      if (carrier && carrier.team === 'away') {
        const shadowMax = this.getHomeTacticDef().defShadowCount || 3;
        _tmpTopDefs.length = 0;
        for (let i = 0; i < this.homePlayers.length; i++) {
          const p = this.homePlayers[i];
          if (!p.sentOff && !p.isGK && p.stunTimer <= 0 && p.slideTimer <= 0) {
            _tmpTopDefs.push(p);
          }
        }
        _sortRefX = carrier.x;
        _sortRefZ = carrier.z;
        _tmpTopDefs.sort(_compareByDistToRef);
        if (_tmpTopDefs.length > shadowMax) _tmpTopDefs.length = shadowMax;
        _tmpTopDefs.sort(_compareByX);

        const offsets = SHADOW_OFFSET_PRESETS[_tmpTopDefs.length] || SHADOW_OFFSET_PRESETS[1];
        for (let k = 0; k < _tmpTopDefs.length; k++) {
          _shadowSlotMap.set(_tmpTopDefs[k], offsets[k]);
        }
        hasShadowMap = _tmpTopDefs.length > 0;
      }

      // 自チーム攻撃中（保持中・パス飛翔中）：距離15m上限を撤廃し、ピッチ全域で段階的ハイプレス＆パスコース遮断
      const bs = this.ballState;
      const pressAnchor = (carrier && carrier.team === 'home')
        ? carrier
        : ((bs.mode === 'pass' || bs.mode === 'lobPass') && bs.lastTeam === 'home' && bs.toPlayer && !bs.toPlayer.sentOff ? bs.toPlayer : null);

      if (pressAnchor) {
        const hp = this.cfg.DEFENSE.highPress || {};
        const stage = this.homeHighPressStage || 0;
        const inGrace = (this.homePressGraceTimer || 0) > 0;
        let chaseMax;
        let speedMult;
        if (stage >= 2) {
          chaseMax = Math.max(awayTactic.chaseMax || 2, hp.stage2ChaseCount || 4);
          speedMult = hp.stage2SpeedMult || 1.32;
        } else if (stage === 1) {
          chaseMax = Math.max(awayTactic.chaseMax || 2, hp.stage1ChaseCount || 3);
          speedMult = hp.stage1SpeedMult || 1.18;
        } else if (inGrace) {
          chaseMax = 1;
          speedMult = hp.graceSpeedMult || 0.88;
        } else {
          chaseMax = Math.max(awayTactic.chaseMax || 2, hp.normalChaseCount || 2);
          speedMult = 1.00;
        }

        _tmpChasers.length = 0;
        for (let i = 0; i < this.awayPlayers.length; i++) {
          const p = this.awayPlayers[i];
          if (!p.sentOff && !p.isGK && p.stunTimer <= 0 && p.slideTimer <= 0) {
            _tmpChasers.push(p);
          }
        }
        _sortRefX = pressAnchor.x;
        _sortRefZ = pressAnchor.z;
        _tmpChasers.sort(_compareByDistToRef);
        const limit = Math.min(chaseMax, _tmpChasers.length, _pressGoalSlots.length);

        // 2人目以降がパスコースを塞ぐための自チーム近場パス候補を距離順に収集
        _tmpHomeMates.length = 0;
        if (limit > 1) {
          for (let i = 0; i < this.homePlayers.length; i++) {
            const m = this.homePlayers[i];
            if (m.sentOff || m.isGK || m === pressAnchor || m.stunTimer > 0) continue;
            const dMate = dist2D(pressAnchor.x, pressAnchor.z, m.x, m.z);
            if (dMate >= 3.0 && dMate <= 28.0) {
              _tmpHomeMates.push(m);
            }
          }
          _tmpHomeMates.sort(_compareByDistToRef);
        }

        for (let k = 0; k < limit; k++) {
          const chaser = _tmpChasers[k];
          const slot = _pressGoalSlots[k];
          slot.speedMult = speedMult;

          if (k === 0) {
            // 1人目（最寄り）：ボール保持者へ直接プレス
            slot.x = clamp(pressAnchor.x, -halfW + 1.8, halfW - 1.8);
            slot.z = clamp(pressAnchor.z - 0.95, -halfL + 2.4, halfL - 2.0);
          } else {
            const mateIdx = k - 1;
            const guardMate = mateIdx < _tmpHomeMates.length ? _tmpHomeMates[mateIdx] : null;
            if (guardMate) {
              // 2人目以降：保持者→味方パス先のライン上（受け手の手前2.8m付近）に張り付いてパスコースを封鎖！
              const dMate = Math.max(0.1, dist2D(pressAnchor.x, pressAnchor.z, guardMate.x, guardMate.z));
              const frac = clamp(1 - 2.8 / dMate, 0.36, 0.78);
              slot.x = clamp(pressAnchor.x + (guardMate.x - pressAnchor.x) * frac, -halfW + 1.8, halfW - 1.8);
              slot.z = clamp(pressAnchor.z + (guardMate.z - pressAnchor.z) * frac, -halfL + 2.4, halfL - 2.2);
            } else {
              // 近場にパス先がいない場合は左右斜め前から保持者を挟み込み包囲
              const flank = (k % 2 === 1 ? 1 : -1) * 2.8;
              slot.x = clamp(pressAnchor.x + flank, -halfW + 1.8, halfW - 1.8);
              slot.z = clamp(pressAnchor.z - 1.5, -halfL + 2.4, halfL - 2.0);
            }
          }
          _enemyPressTargetMap.set(chaser, slot);
        }
        hasEnemyChase = limit > 0;
      }

      _offBallCtx.hasShadowMap = hasShadowMap;
      _offBallCtx.hasEnemyChase = hasEnemyChase;
    },

    /** 個別選手のダッシュスタミナ・ダッシュゲージ・イエローバッジ更新（攻撃移動＆守備味方長押し共通対応） */
    _updatePlayerDashAndBadges(p, carrier, dt) {
      const dashCfg = this.cfg.DASH;
      // 守備時の味方長押しダッシュが終了条件を満たしたら自動でクリーンアップ
      if (this.dashHold.active && this.dashHold.mode === 'defense') {
        const dp = this.dashHold.player;
        if (
          !carrier ||
          carrier.team !== 'away' ||
          !dp ||
          dp.sentOff ||
          !dp.chaseCarrier ||
          dp.slideTimer > 0 ||
          dp.stunTimer > 0
        ) {
          this.handleCanvasUp();
        }
      }

      const canHomeAttackDash =
        p === carrier &&
        p.team === 'home' &&
        this.dashHold.active &&
        this.dashHold.mode === 'attack' &&
        !this.dashHold.exhausted &&
        Boolean(this.moveTarget);
      const canHomeDefenseDash =
        p.team === 'home' &&
        !p.isGK &&
        carrier &&
        carrier.team === 'away' &&
        this.dashHold.active &&
        this.dashHold.mode === 'defense' &&
        this.dashHold.player === p &&
        p.chaseCarrier &&
        p.slideTimer <= 0 &&
        p.stunTimer <= 0 &&
        !this.dashHold.exhausted;
      const canHomeDash = canHomeAttackDash || canHomeDefenseDash;
      const canAwayDash =
        p === carrier &&
        p.team === 'away' &&
        this.awayDashTimer > 0 &&
        p.stamina > 0.05;

      if (canHomeDash) {
        this.dashHold.holdTime += dt;
        if (this.dashHold.holdTime >= dashCfg.holdThresholdSec && p.stamina > 0) {
          p.isDashing = true;
          p.stamina = Math.max(0, p.stamina - dt / dashCfg.drainSec);
          if (p.stamina <= 0) {
            p.isDashing = false;
            this.dashHold.exhausted = true;
          }
        } else {
          p.isDashing = false;
        }
      } else if (canAwayDash) {
        p.isDashing = true;
        p.stamina = Math.max(0, p.stamina - dt / dashCfg.drainSec);
        if (p.stamina <= 0) {
          p.isDashing = false;
          this.awayDashTimer = 0;
        }
      } else {
        p.isDashing = false;
        p.stamina = Math.min(1.0, p.stamina + dt / dashCfg.recoverSec);
      }

      // ダッシュゲージはダッシュ中のみ表示
      p.dashGauge.group.visible = p.isDashing;
      if (p.isDashing) {
        p.dashGauge.setRatio(p.stamina);
        p.dashGauge.faceCamera(this.camera);
      }
      p.yellowBadge.group.visible = (p.yellowCards === 1);
      if (p.yellowBadge.group.visible) {
        p.yellowBadge.faceCamera(this.camera);
      }
    },

    /** スライディング実行中の選手移動・奪取判定・後方ファウル判定（ファウル発生時は true を返す） */
    _updateSlidingPlayer(p, carrier, dt, idx) {
      const bs = this.ballState;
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

      // ボール保持者への接触＆50%奪取判定（フェイント中は華麗に回避！後方奪取時は50%でファウル＆カード！）
      if (!p.slideChecked && carrier && carrier.team !== p.team) {
        const d = dist2D(p.x, p.z, carrier.x, carrier.z);
        if (d <= 2.35) {
          p.slideChecked = true;
          if (carrier.feintTimer > 0) {
            // フェイント技でスライディングを鮮やかにかわした！
            p.stunTimer = this.cfg.DEFENSE.stunDurationMiss;
            this._setPlayerMood(p, 'shock', 1.4);
            this._setPlayerMood(carrier, 'steal', 1.5);
            this.sound.sfx('feint');
            this.particles.spawnBurst(carrier.x, 1.15, carrier.z, 18);
            this._spawnComicPop('スカッ!', p.x, 1.7, p.z, 'normal');
            if (!carrier.feintDodgeAwarded) {
              carrier.feintDodgeAwarded = true;
              const fCfg = this.cfg.FEINT || { dodgeTensionBonus: 5 };
              this._addTension(carrier.team, fCfg.dodgeTensionBonus || 5, { reason: 'feint' });
              this._spawnComicPop('✨ かわした!!', carrier.x, 3.25, carrier.z, 'special');
              if (carrier.team === 'home') {
                this._triggerCrowdCheer(true, ['うまいっ!!', 'ナイスフェイント!!', 'ワァァァーッ!!']);
              }
            }
            SoccerGame.MatchAssets.updateMatchCharacter(p.char, dt, this.clockTime + idx * 0.3);
            return false;
          }
          const success = Math.random() < this.cfg.DEFENSE.slideStealChance;
          if (success) {
            const victim = carrier;
            const fwdX = Math.sin(victim.rotY);
            const fwdZ = Math.cos(victim.rotY);
            const toTx = p.x - victim.x;
            const toTz = p.z - victim.z;
            const toLen = Math.max(0.001, Math.hypot(toTx, toTz));
            const rearDot = (fwdX * toTx + fwdZ * toTz) / toLen;
            const isFromBehind = rearDot < -0.15;

            if (isFromBehind && Math.random() < this.cfg.DEFENSE.rearFoulChance) {
              p.slideTimer = 0;
              this._handleRearSlideFoul(p, victim);
              return true;
            }

            // クリーンなボール奪取成功！
            this._resetPassCombo();
            this._resetPossessionProgress(p.team, { grace: p.team === 'home' });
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
            this.awayDashTimer = 0;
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

      SoccerGame.MatchAssets.updateMatchCharacter(p.char, dt, this.clockTime + idx * 0.3);
      return false;
    },

    /** ボール保持者のドリブル移動（ホームはタップ目的地＆フェイント切り返し／敵は斜め揺さぶり付き自動ドリブル） */
    _updateCarrierMovement(p, dt, idx) {
      const dashCfg = this.cfg.DASH;
      const feintCfg = this.cfg.FEINT || { speedMultiplier: 1.48, dodgeTensionBonus: 5, dodgeDetectRadius: 4.8 };
      const isFeinting = p.feintTimer > 0;
      if (isFeinting) {
        p.feintTimer = Math.max(0, p.feintTimer - dt);
      }

      let dirX, dirZ;

      if (p.team === 'home' && this.moveTarget) {
        dirX = this.moveTarget.x - p.x;
        dirZ = this.moveTarget.z - p.z;
        if (Math.hypot(dirX, dirZ) <= 1.35) {
          this._clearMoveTarget({ keepDashHold: this.dashHold.active, keepLastTap: true });
        }
      }

      if (p.team !== 'home' || !this.moveTarget) {
        const goalZ = p.team === 'home' ? -this.PITCH.halfL + 3.2 : this.PITCH.halfL - 3.2;
        dirX = (0 - p.x) * 0.22;
        dirZ = goalZ - p.z;

        // 敵チームは単調な直線ドリブルにならないよう、ゴール手前まで緩やかに斜めへ揺さぶる
        if (p.team === 'away') {
          const distGoal = Math.max(0, this.PITCH.halfL - p.z);
          const weaveScale = clamp((distGoal - 8.5) / 22, 0.14, 1.0);
          const sideBias = (p.index % 2 === 0 ? 1 : -1) * 2.2;
          dirX += (Math.sin(this.clockTime * 1.35 + p.index * 1.7) * 5.2 + sideBias) * weaveScale;
        }

        // 目の前の敵をわずかに避ける自然なドリブル誘導
        const enemies = p.team === 'home' ? this.awayPlayers : this.homePlayers;
        for (let eIdx = 0; eIdx < enemies.length; eIdx++) {
          const e = enemies[eIdx];
          if (e.sentOff || e.isGK || e.stunTimer > 0) continue;
          const d = dist2D(p.x, p.z, e.x, e.z);
          if (d < 5.5 && d > 0.1) {
            const push = (5.5 - d) / 5.5;
            dirX += ((p.x - e.x) / d) * push * 4.2;
          }
        }
      }

      // フェイント中は鋭い横切り返しベクトルを加算し、至近距離の敵をかわしたらボーナス発動！
      if (isFeinting) {
        const fwdSign = p.team === 'home' ? -1 : 1;
        dirX += (p.feintSide || 1) * 7.2;
        dirZ += fwdSign * 5.2;
        p.dustTimer -= dt;
        if (p.dustTimer <= 0) {
          p.dustTimer = 0.10;
          this.dustPool.spawn(p.x, 0, p.z, 2);
        }
        if (!p.feintDodgeAwarded) {
          const enemies = p.team === 'home' ? this.awayPlayers : this.homePlayers;
          const detectR = feintCfg.dodgeDetectRadius || 4.8;
          for (let eIdx = 0; eIdx < enemies.length; eIdx++) {
            const e = enemies[eIdx];
            if (e.sentOff || e.isGK || e.stunTimer > 0) continue;
            if (dist2D(p.x, p.z, e.x, e.z) <= detectR) {
              p.feintDodgeAwarded = true;
              e.stunTimer = Math.max(e.stunTimer, 0.58);
              this._setPlayerMood(e, 'shock', 1.1);
              this._setPlayerMood(p, 'steal', 1.4);
              this._addTension(p.team, feintCfg.dodgeTensionBonus || 5, { reason: 'feint' });
              this.particles.spawnBurst(p.x, 1.15, p.z, 16);
              this._spawnComicPop('✨ かわした!!', p.x, 3.25, p.z, 'special');
              if (p.team === 'home') {
                this._triggerCrowdCheer(true, ['うまいっ!!', 'ナイスフェイント!!', 'イケーッ!!']);
              }
              break;
            }
          }
        }
      }

      const len = Math.max(0.01, Math.hypot(dirX, dirZ));
      let moveSpeed = p.isDashing ? (this.cfg.SPEED.dribble * dashCfg.speedMultiplier) : this.cfg.SPEED.dribble;
      if (isFeinting) {
        moveSpeed = Math.max(moveSpeed, this.cfg.SPEED.dribble * (feintCfg.speedMultiplier || 1.48));
      }
      const vx = (dirX / len) * moveSpeed;
      const vz = (dirZ / len) * moveSpeed;

      // ダッシュ中は足元からダッシュ煙を出す
      if (p.isDashing && !isFeinting) {
        p.dustTimer -= dt;
        if (p.dustTimer <= 0) {
          p.dustTimer = 0.14;
          this.dustPool.spawn(p.x, 0, p.z, 1);
        }
      }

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
      const actType = p.char.action.type;
      if (
        actType !== 'run' &&
        actType !== 'kick' &&
        actType !== 'bump' &&
        actType !== 'feintStep' &&
        actType !== 'feintSpin'
      ) {
        p.char.playAction('run', { loop: true });
      }
      SoccerGame.MatchAssets.updateMatchCharacter(p.char, dt, this.clockTime * ((p.isDashing || isFeinting) ? 1.45 : 1.0) + idx * 0.3);
    },

    /** オフザボールのフィールド選手移動（チェイス・受け手・サポート・並走守備・陣形連動） */
    _updateOffBallPlayer(p, idx, ctx, dt) {
      const bs = this.ballState;
      const carrier = ctx.carrier;
      const bx = ctx.bx;
      const bz = ctx.bz;

      // 5. スライディング突進指令を受けている味方（タップされた選手・長押し中は1.5倍ダッシュ追撃！）
      if (p.chaseCarrier && carrier && carrier.team !== p.team) {
        p.chaseTimer -= dt;
        const d = dist2D(p.x, p.z, carrier.x, carrier.z);
        if (d <= this.cfg.DEFENSE.slideTriggerDist) {
          this._startSlidingTackle(p, carrier);
          SoccerGame.MatchAssets.updateMatchCharacter(p.char, dt, this.clockTime + idx * 0.3);
          return;
        }
        if (p.chaseTimer <= 0) {
          p.chaseCarrier = false;
        } else {
          const chaseSpeed = p.isDashing
            ? (this.cfg.SPEED.chaseRun * this.cfg.DASH.speedMultiplier)
            : this.cfg.SPEED.chaseRun;
          if (p.isDashing) {
            p.chaseTimer = Math.max(p.chaseTimer, 1.0);
            p.dustTimer -= dt;
            if (p.dustTimer <= 0) {
              p.dustTimer = 0.14;
              this.dustPool.spawn(p.x, 0, p.z, 1);
            }
          }
          this._movePlayerToward(p, carrier.x, carrier.z, chaseSpeed, dt);
          SoccerGame.MatchAssets.updateMatchCharacter(p.char, dt, this.clockTime * (p.isDashing ? 1.45 : 1.0) + idx * 0.3);
          return;
        }
      } else {
        p.chaseCarrier = false;
      }

      // 6. パス／ロブパスの受け手はボール落下点へ全力で向かう
      if ((bs.mode === 'pass' || bs.mode === 'lobPass' || bs.mode === 'gkThrow') && bs.toPlayer === p) {
        const chaseSpd = bs.mode === 'lobPass'
          ? (bs.directShotQueued ? this.cfg.SPEED.chaseRun * 1.38 : this.cfg.SPEED.chaseRun)
          : (this.cfg.SPEED.supportRun * 1.15);
        this._movePlayerToward(p, bs.endPos.x, bs.endPos.z, chaseSpd, dt);
        SoccerGame.MatchAssets.updateMatchCharacter(p.char, dt, this.clockTime + idx * 0.3);
        return;
      }

      // 7. パス飛翔中：軌道近くの敵がインターセプトを狙って寄る（ハイプレス中は反応半径＆速度を強化！）
      if ((bs.mode === 'pass' || bs.mode === 'lobPass') && bs.lastTeam !== p.team) {
        const isLob = bs.mode === 'lobPass';
        const targetX = isLob ? bs.endPos.x : bx;
        const targetZ = isLob ? bs.endPos.z : bz;
        const dBall = dist2D(p.x, p.z, targetX, targetZ);
        const minR = this.cfg.SPEED.randomSpeedMin || 0.68;
        const maxR = this.cfg.SPEED.randomSpeedMax || 1.0;
        const ratio01 = clamp(((bs.speedMult || 1) - minR) / Math.max(0.05, maxR - minR), 0, 1);
        const hp = this.cfg.DEFENSE.highPress || {};
        const isAwayHighPress = p.team === 'away' && ctx.highPressStage >= 1;
        const pressRadiusBonus = isAwayHighPress
          ? (ctx.highPressStage >= 2 ? (hp.stage2InterceptBonus || 3.4) : (hp.stage1InterceptBonus || 1.8))
          : 0;
        const chaseRadius = (isLob ? 6.8 : (4.8 + ratio01 * 2.0)) + pressRadiusBonus;
        if (dBall < chaseRadius) {
          let chaseRate = isLob ? 0.85 : (0.48 + ratio01 * 0.37);
          if (isAwayHighPress) {
            chaseRate = Math.max(chaseRate, ctx.highPressStage >= 2 ? 1.24 : 1.08);
          }
          this._movePlayerToward(p, targetX, targetZ, this.cfg.SPEED.supportRun * chaseRate, dt);
          SoccerGame.MatchAssets.updateMatchCharacter(p.char, dt, this.clockTime + idx * 0.3);
          return;
        }
      }

      // 8. ルーズボール時は最寄り選手が回収に向かう
      if (bs.mode === 'loose' && dist2D(p.x, p.z, bx, bz) < 15) {
        this._movePlayerToward(p, bx, bz, this.cfg.SPEED.supportRun * 1.1, dt);
        SoccerGame.MatchAssets.updateMatchCharacter(p.char, dt, this.clockTime + idx * 0.3);
        return;
      }

      // 8.5. 攻撃側チームの保持者以外のメンバー：パスを受けやすく重ならない位置へ移動
      if (ctx.supportAnchor && p.team === ctx.supportAnchor.team && p !== ctx.supportAnchor) {
        this._movePlayerToward(p, p.supportTargetX, p.supportTargetZ, this.cfg.SPEED.supportRun * 1.12, dt);
        SoccerGame.MatchAssets.updateMatchCharacter(p.char, dt, this.clockTime + idx * 0.3);
        return;
      }

      // 9. 守備時の並走ロジック（作戦人数に応じて綺麗に広がって並走）
      if (ctx.hasShadowMap && _shadowSlotMap.has(p) && carrier) {
        const d = dist2D(p.x, p.z, carrier.x, carrier.z);
        const desiredDist = 5.6;
        const slotOffset = _shadowSlotMap.get(p);
        let tx = clamp(carrier.x + slotOffset, -this.PITCH.halfW + 2, this.PITCH.halfW - 2);
        let tz = clamp(carrier.z + desiredDist, -this.PITCH.halfL + 4, this.PITCH.halfL - 5);
        if (d < this.cfg.DEFENSE.shadowDistMin) {
          const ang = Math.atan2(p.x - carrier.x, p.z - carrier.z);
          tx = carrier.x + Math.sin(ang) * desiredDist;
          tz = carrier.z + Math.cos(ang) * desiredDist;
        }
        this._movePlayerToward(p, tx, tz, this.cfg.SPEED.supportRun * 1.15, dt);
        SoccerGame.MatchAssets.updateMatchCharacter(p.char, dt, this.clockTime + idx * 0.3);
        return;
      }

      // 10. 敵チームの守備チェイス＆パスコース遮断（ピッチ全域・段階的ハイプレス連動）
      if (ctx.hasEnemyChase && _enemyPressTargetMap.has(p)) {
        const slot = _enemyPressTargetMap.get(p);
        const hp = this.cfg.DEFENSE.highPress || {};
        const dToSlot = dist2D(p.x, p.z, slot.x, slot.z);
        let effMult = slot.speedMult;
        // 12m以上遠くから自陣へ詰める間はスプリントで素早く間合いを縮める（猶予中を除く）
        if (ctx.highPressStage === 0 && (this.homePressGraceTimer || 0) <= 0 && dToSlot > 12.0) {
          effMult = Math.max(effMult, hp.farApproachSpeedMult || 1.42);
        }
        const isPressSprint = ctx.highPressStage >= 1 || effMult >= 1.35;
        if (isPressSprint && dToSlot > 1.2) {
          p.dustTimer -= dt;
          if (p.dustTimer <= 0) {
            p.dustTimer = 0.16;
            this.dustPool.spawn(p.x, 0, p.z, 1);
          }
        }
        this._movePlayerToward(p, slot.x, slot.z, this.cfg.SPEED.supportRun * effMult, dt);
        SoccerGame.MatchAssets.updateMatchCharacter(p.char, dt, this.clockTime * (isPressSprint ? 1.38 : 1.0) + idx * 0.3);
        return;
      }

      // 11. フォーメーション＆作戦（ホーム3種＋アウェイ点差＆ハイプレス連動押し上げ）の陣形移動
      let attackShift = p.team === 'home'
        ? (bs.lastTeam === 'home' ? -13 : 6)
        : (bs.lastTeam === 'away' ? 13 : -6);
      let ownHalfPressPush = 0;
      let lateralFollow = 0.22;
      if (p.team === 'away' && bs.lastTeam === 'home' && bz > 0) {
        // 自チームが自陣でボールを持っているときは、敵ライン全体も連動して押し上げ間延びを防止
        const ownDepth = clamp(bz / this.PITCH.halfL, 0, 1);
        attackShift = 0;
        ownHalfPressPush = ownDepth * (ctx.highPressStage >= 2 ? 23.0 : (ctx.highPressStage === 1 ? 18.0 : 13.0));
        lateralFollow = ctx.highPressStage >= 1 ? 0.36 : 0.28;
      }
      const lineShift = p.team === 'home' ? ctx.homeLineShift : ctx.awayLineShift;
      const dynamicZ = clamp(
        p.homeZ + lineShift + ctx.ballZRatio * 18 + attackShift * 0.55 + ownHalfPressPush,
        -this.PITCH.halfL + 5.5,
        this.PITCH.halfL - 5.5
      );
      const dynamicX = clamp(
        p.homeX + bx * lateralFollow + Math.sin(this.clockTime * 0.9 + p.index) * 1.4,
        -this.PITCH.halfW + 2.5,
        this.PITCH.halfW - 2.5
      );
      const formSpeed = (p.team === 'away' && bs.lastTeam === 'home' && bz > 0)
        ? this.cfg.SPEED.supportRun * (ctx.highPressStage >= 2 ? 1.45 : (ctx.highPressStage === 1 ? 1.32 : 1.15))
        : this.cfg.SPEED.supportRun;
      this._movePlayerToward(p, dynamicX, dynamicZ, formSpeed, dt);
      SoccerGame.MatchAssets.updateMatchCharacter(p.char, dt, this.clockTime + idx * 0.3);
    },

    /** 全22選手の移動・並走守備・スライディング・GKポジション更新 */
    _updateAllPlayers(dt) {
      const bs = this.ballState;
      const bx = this.ball.group.position.x;
      const bz = this.ball.group.position.z;
      const carrier = bs.mode === 'carried' ? bs.carrier : null;
      const awayTactic = this._getAwayTacticShift();

      // 1. 敵AIタイマー＆スライディング判断
      this._updateEnemySlideAndTimers(carrier, dt);

      // 2. 攻撃側サポート配置を一定間隔または保持者変更時に更新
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

      // 3. 守備並走・チェイス対象セットを再利用バッファで準備
      this._prepareDefenseMarkerSets(carrier, awayTactic);

      // 4. 再利用コンテキストへ今フレーム共有値をセット
      _offBallCtx.bx = bx;
      _offBallCtx.bz = bz;
      _offBallCtx.carrier = carrier;
      _offBallCtx.supportAnchor = supportAnchor;
      _offBallCtx.highPressStage = this.homeHighPressStage || 0;
      _offBallCtx.ballZRatio = bz / this.PITCH.halfL;
      _offBallCtx.homeLineShift = this.getHomeTacticDef().lineShiftZ || 0;
      _offBallCtx.awayLineShift = awayTactic.lineShiftZ || 0;

      // 5. 全22選手の個別更新ループ
      for (let i = 0; i < this.players.length; i++) {
        const p = this.players[i];
        if (p.sentOff) {
          p.char.root.visible = false;
          p.dashGauge.group.visible = false;
          p.yellowBadge.group.visible = false;
          continue;
        }

        this._updatePlayerDashAndBadges(p, carrier, dt);
        if (p.feintCooldown > 0) p.feintCooldown = Math.max(0, p.feintCooldown - dt);
        if (p !== carrier && p.feintTimer > 0) p.feintTimer = 0;

        // 転倒・硬直タイマー中
        if (p.stunTimer > 0) {
          p.stunTimer = Math.max(0, p.stunTimer - dt);
          SoccerGame.MatchAssets.updateMatchCharacter(p.char, dt, this.clockTime + i * 0.3);
          continue;
        }

        // スローインの投げ終わり余韻中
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

        // シュート後のフォロースルー余韻中
        if (p.shotFollowTimer > 0) {
          p.shotFollowTimer = Math.max(0, p.shotFollowTimer - dt);
          const lookAng = Math.atan2(bx - p.x, bz - p.z);
          p.rotY = lerpAngle(p.rotY, lookAng, Math.min(1, dt * 6));
          p.char.root.position.set(p.x, 0, p.z);
          p.char.root.rotation.y = p.rotY;
          SoccerGame.MatchAssets.updateMatchCharacter(p.char, dt, this.clockTime + i * 0.3);
          continue;
        }

        // フリーキックの壁ジャンプ中（その場で一斉ジャンプしてブロック姿勢を維持）
        if (p.wallJumpTimer > 0) {
          p.wallJumpTimer = Math.max(0, p.wallJumpTimer - dt);
          p.char.root.position.set(p.x, 0, p.z);
          p.char.root.rotation.y = p.rotY;
          SoccerGame.MatchAssets.updateMatchCharacter(p.char, dt, this.clockTime + i * 0.3);
          continue;
        }

        // スライディング実行中
        if (p.slideTimer > 0) {
          if (this._updateSlidingPlayer(p, carrier, dt, i)) return;
          continue;
        }

        // キーパーの横ポジショニング
        if (p.isGK) {
          const homeGoalZ = p.team === 'home' ? this.PITCH.halfL - 2.0 : -this.PITCH.halfL + 2.0;
          const desiredX = clamp(bx * 0.24, -this.PITCH.goalWidth * 0.36, this.PITCH.goalWidth * 0.36);
          const actType = p.char.action.type;
          if (
            actType !== 'keeperDive' &&
            actType !== 'gkCatch' &&
            actType !== 'gkHoldBall' &&
            actType !== 'gkThrow' &&
            actType !== 'keeperEarlyFail'
          ) {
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

        // ボール保持者
        if (p === carrier) {
          this._updateCarrierMovement(p, dt, i);
          continue;
        }

        // オフザボールのフィールド選手
        this._updateOffBallPlayer(p, i, _offBallCtx, dt);
      }

      // 6. 選手同士が重なりすぎないソフト反発
      this._separateOverlappingPlayers(dt);
    },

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
        const actType = p.char.action.type;
        if (
          actType !== 'run' &&
          actType !== 'kick' &&
          actType !== 'bump' &&
          actType !== 'throwInThrow' &&
          actType !== 'shootKick' &&
          actType !== 'headJump' &&
          actType !== 'liftKick'
        ) {
          p.char.playAction('run', { loop: true });
        }
      } else {
        const bx = this.ball.group.position.x;
        const bz = this.ball.group.position.z;
        p.rotY = lerpAngle(p.rotY, Math.atan2(bx - p.x, bz - p.z), Math.min(1, dt * 6));
        p.char.root.rotation.y = p.rotY;
        if (p.char.action.type === 'run') {
          p.char.playAction('idle', { loop: true });
        }
      }
    },

    _separateOverlappingPlayers(dt) {
      const carrier = this.ballState.mode === 'carried' ? this.ballState.carrier : null;
      const halfW = this.PITCH.halfW - 1.5;
      const pitchHalfL = this.PITCH.halfL;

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
              b.z = _clampSepZ(b, b.z + nz * push, carrier, pitchHalfL);
              b.char.root.position.set(b.x, 0, b.z);
            } else if (sameTeam && b === carrier) {
              a.x = clamp(a.x - nx * push, -halfW, halfW);
              a.z = _clampSepZ(a, a.z - nz * push, carrier, pitchHalfL);
              a.char.root.position.set(a.x, 0, a.z);
            } else {
              a.x = clamp(a.x - nx * push * 0.5, -halfW, halfW);
              a.z = _clampSepZ(a, a.z - nz * push * 0.5, carrier, pitchHalfL);
              b.x = clamp(b.x + nx * push * 0.5, -halfW, halfW);
              b.z = _clampSepZ(b, b.z + nz * push * 0.5, carrier, pitchHalfL);
              a.char.root.position.set(a.x, 0, a.z);
              b.char.root.position.set(b.x, 0, b.z);
            }
          }
        }
      }
    },

    _assignNearestCarrier(bx, bz) {
      let best = null;
      let minD = Infinity;
      for (let i = 0; i < this.players.length; i++) {
        const p = this.players[i];
        if (p.sentOff || p.isGK || p.stunTimer > 0) continue;
        const d = dist2D(p.x, p.z, bx, bz);
        if (d < minD) {
          minD = d;
          best = p;
        }
      }
      if (!best) {
        for (let i = 0; i < this.players.length; i++) {
          const p = this.players[i];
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
        this.ballState.mode = 'loose';
        this.ballState.carrier = null;
        this.ballState.looseVx = -bx * 0.15;
        this.ballState.looseVy = 2.6;
        this.ballState.looseVz = -bz * 0.15;
      }
    }
  });
})(window);
