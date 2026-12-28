/**
 * カスタム要素プレビュー専用シミュレーター（MatchEngine プロトタイプ拡張）
 * 責務：
 *  - タイトル画面から起動できる「ユニフォーム・ボール・スタジアム・天候」のリアルタイム3Dプレビュー
 *  - まだゲーム本編には影響させず、タイトルへ戻る際に自動でデフォルト見た目・天候へ完全復元
 *  - アップ／全体カメラ切替、ランダム組合せ、「🎈 ふわっと（天候物理デモ）」「⚽ シュート（花火デモ）」実演
 */
(function (root) {
  'use strict';

  const SoccerGame = (root.SoccerGame = root.SoccerGame || {});
  const MatchEngine = SoccerGame.MatchEngine;
  if (!MatchEngine) return;

  const { clamp } = SoccerGame.MathUtil;

  Object.assign(MatchEngine.prototype, {
    /** カスタムプレビュー用の内部状態を初期化（未生成時のみ） */
    _ensureCustomSimState() {
      if (!this.customSim) {
        this.customSim = {
          homeUniform: 'u_japan',
          awayUniform: 'u_red',
          ball: 'b_normal',
          stadium: 'day',
          weather: 'sunny',
          cameraMode: 'closeup', // 'closeup' | 'stadium'
          demo: null             // { kind:'lob'|'shoot', stage:'windup'|'flight'|'roll'|'done', ... }
        };
      }
      return this.customSim;
    },

    /** タイトル画面からカスタムシミュレーターを起動 */
    enterCustomSimMode() {
      const cs = this._ensureCustomSimState();
      this._visualsDirty = true;
      this.customSimMode = true;
      this.simMode = false;
      this.setPieceSimMode = false;
      this.paused = false;
      this.replay.stop();
      this.replay.clear();
      this.ball.clearSpecialAura();
      this.specialVfx.clear();
      this.netRip.reset();
      this._clearMoveTarget();
      this._hideReferee();
      this.catchRing.group.visible = false;
      this.goalTapGuide.group.visible = false;
      this.specialClash.active = false;
      this.pendingSpecialShot = null;
      this.pendingOut = null;
      this.sound.stopVoice();
      this.sound.setBgm('title');

      cs.demo = null;
      this.enterPhase('customSim');
      this._setupCustomSimStage();
      this._applyAllCustomSimVisuals();

      if (this.cb.onBannerHide) this.cb.onBannerHide();
      if (this.cb.onCutinHide) this.cb.onCutinHide();
      if (this.cb.onReplayState) this.cb.onReplayState(false, 0);
      if (this.cb.onPKUpdate) this.cb.onPKUpdate(false, this.pk, '');
      if (this.cb.onCustomSimState) this.cb.onCustomSimState(true, { ...cs });
    },

    /** カスタムシミュレーターを終了し、ゲーム本編用のデフォルト見た目を完全復元してタイトルへ戻る */
    exitCustomSimMode() {
      this.customSimMode = false;
      if (this.customSim) this.customSim.demo = null;
      // 本編へ一切影響を残さないよう全アセット・天候・選手表示を標準へ復元
      this._restoreDefaultVisuals();
      this.returnToTitle();
      if (this.cb.onCustomSimState) this.cb.onCustomSimState(false, null);
    },

    /** 本編デフォルトの見た目（あおぞら・はれ・サムライブルー・レッド・ノーマルボール）へ完全復元 */
    _restoreDefaultVisuals() {
      this.players.forEach(p => {
        p.char.root.visible = !p.sentOff;
        p.ring.visible = false;
        p.marker.visible = false;
        p.dashGauge.group.visible = false;
      });
      SoccerGame.MatchAssets.applyTeamUniform(this.homePlayers, this.homeUniform || 'u_japan');
      SoccerGame.MatchAssets.applyTeamUniform(this.awayPlayers, 'u_red');
      SoccerGame.MatchAssets.applyCustomBall(this.ball, this.ballPreset || 'b_normal');
      if (this.weather) this.weather.setWeather('sunny');
      this.stadium.setWindFactor(1.0);
      this.stadium.applyTheme('day', this.scene, this.setup.lights, 'sunny');
      if (this.stadium.disposeUnusedThemes) this.stadium.disposeUnusedThemes('day');
      if (this.stadium.resetEffects) this.stadium.resetEffects();
      this._visualsDirty = false;
    },

    /** プレビュー用の選手・ボールのステージ配置 */
    _setupCustomSimStage() {
      const homeST = this.homePlayers.find(p => p.num === '10') || this.homePlayers.find(p => p.role === 'ST') || this.homePlayers[1];
      const homeLW = this.homePlayers.find(p => p.num === '11') || this.homePlayers.find(p => p.role === 'LW') || this.homePlayers[2];
      const homeRW = this.homePlayers.find(p => p.num === '9') || this.homePlayers.find(p => p.role === 'RW') || this.homePlayers[3];
      const homeGK = this.homePlayers[0];
      const awayST = this.awayPlayers.find(p => p.num === '10') || this.awayPlayers.find(p => p.role === 'ST') || this.awayPlayers[1];
      const awayCB = this.awayPlayers.find(p => p.role === 'LCB') || this.awayPlayers[2];
      const awayGK = this.awayPlayers[0];

      const showcase = new Set([homeST, homeLW, homeRW, homeGK, awayST, awayCB, awayGK]);
      this.players.forEach(p => {
        p.ring.visible = false;
        p.marker.visible = false;
        p.dashGauge.group.visible = false;
        p.yellowBadge.group.visible = false;
        p.char.root.visible = showcase.has(p);
      });

      const place = (p, x, z, rotY, action) => {
        if (!p) return;
        p.x = x;
        p.z = z;
        p.rotY = rotY;
        p.char.root.position.set(x, 0, z);
        p.char.root.rotation.set(0, rotY, 0);
        p.char.playAction(action, { loop: true });
        SoccerGame.MatchAssets.setCharacterExpression(p.char, 'happy');
      };

      // キミ側エースを中央に配置し、両脇に味方＆少し後方にライバル2人を並べて両ユニフォームを比較しやすくする
      place(homeST,  0.0,  2.0,  0.0,   'idle');
      place(homeLW, -3.1,  0.6,  0.22,  'idle');
      place(homeRW,  3.1,  0.6, -0.22,  'idle');
      place(homeGK,  0.0, 26.0,  Math.PI, 'idle');
      place(awayST, -5.6, -3.2,  0.35,  'idle');
      place(awayCB,  5.6, -3.2, -0.35,  'idle');
      place(awayGK,  0.0, -this.PITCH.halfL + 2.2, 0.0, 'idle');

      // プレビュー用ボールをエースのすぐ足元前に配置
      this.ball.clearSpecialAura();
      this.ball.setPosition(0.0, this.ball.radius, 3.25);

      // カメラ初期位置（アップビュー）
      this.camera.position.set(0, 3.2, 9.8);
      this._camCurLook.set(0, 1.05, 1.5);
      this.camera.lookAt(this._camCurLook);
    },

    /** 現在のカスタムシミュ設定を3Dシーンへすべて適用 */
    _applyAllCustomSimVisuals() {
      const cs = this._ensureCustomSimState();
      SoccerGame.MatchAssets.applyTeamUniform(this.homePlayers, cs.homeUniform);
      SoccerGame.MatchAssets.applyTeamUniform(this.awayPlayers, cs.awayUniform);
      SoccerGame.MatchAssets.applyCustomBall(this.ball, cs.ball);
      if (this.weather) this.weather.setWeather(cs.weather);
      this.stadium.setWindFactor(cs.weather === 'wind' ? 2.6 : 1.0);
      this.stadium.applyTheme(cs.stadium, this.scene, this.setup.lights, cs.weather);
      const th = SoccerGame.MatchAssets.STADIUM_THEMES[cs.stadium] || SoccerGame.MatchAssets.STADIUM_THEMES.day;
      this.stadium.updateScoreboard(0, 0, 'カスタム', `${th.icon} ${th.name}`);
    },

    /** 個別オプションを即時プレビュー反映 */
    setCustomSimOption(kind, value) {
      if (!this.customSimMode) return null;
      const cs = this._ensureCustomSimState();
      const homeST = this.homePlayers.find(p => p.num === '10') || this.homePlayers.find(p => p.role === 'ST') || this.homePlayers[1];

      if (kind === 'homeUniform') {
        cs.homeUniform = value;
        SoccerGame.MatchAssets.applyTeamUniform(this.homePlayers, value);
        if (homeST && !cs.demo) {
          homeST.char.playAction('celebrate', { loop: false, dur: 0.9 });
          this.particles.spawnBurst(homeST.x, 1.4, homeST.z, 16);
        }
        this.sound.sfx('pass');
      } else if (kind === 'awayUniform') {
        cs.awayUniform = value;
        SoccerGame.MatchAssets.applyTeamUniform(this.awayPlayers, value);
        const awayST = this.awayPlayers.find(p => p.role === 'ST') || this.awayPlayers[1];
        if (awayST && !cs.demo) {
          awayST.char.playAction('celebrate', { loop: false, dur: 0.9 });
          this.particles.spawnBurst(awayST.x, 1.4, awayST.z, 14);
        }
        this.sound.sfx('pass');
      } else if (kind === 'ball') {
        cs.ball = value;
        SoccerGame.MatchAssets.applyCustomBall(this.ball, value);
        const bp = this.ball.group.position;
        this.particles.spawnBurst(bp.x, bp.y + 0.35, bp.z, 18);
        this.sound.sfx('kick');
      } else if (kind === 'stadium') {
        cs.stadium = value;
        this.stadium.applyTheme(cs.stadium, this.scene, this.setup.lights, cs.weather);
        const th = SoccerGame.MatchAssets.STADIUM_THEMES[cs.stadium] || SoccerGame.MatchAssets.STADIUM_THEMES.day;
        this.stadium.updateScoreboard(0, 0, 'CUSTOM', `${th.icon} ${th.name}`);
        this.sound.sfx('cheer');
        this.stadium.triggerCrowdCheer(1.8);
      } else if (kind === 'weather') {
        cs.weather = value;
        if (this.weather) this.weather.setWeather(cs.weather);
        this.stadium.setWindFactor(cs.weather === 'wind' ? 2.6 : 1.0);
        this.stadium.applyTheme(cs.stadium, this.scene, this.setup.lights, cs.weather);
        this.sound.sfx('pass');
      } else if (kind === 'camera') {
        cs.cameraMode = (value === 'stadium') ? 'stadium' : 'closeup';
        cs.demo = null;
        this._setupCustomSimStage();
      }
      return { ...cs };
    },

    /** ランダムな組み合わせをワンタップでお試し */
    randomizeCustomSim() {
      if (!this.customSimMode) return null;
      const cs = this._ensureCustomSimState();
      const uniforms = SoccerGame.MatchAssets.CUSTOM_UNIFORMS;
      const balls = SoccerGame.MatchAssets.CUSTOM_BALLS;
      const stadiumIds = Object.keys(SoccerGame.MatchAssets.STADIUM_THEMES);
      const weathers = SoccerGame.MatchAssets.WEATHER_TYPES;

      const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
      cs.homeUniform = pick(uniforms).id;
      const awayPool = uniforms.filter(u => u.id !== cs.homeUniform);
      cs.awayUniform = pick(awayPool).id;
      cs.ball = pick(balls).id;
      cs.stadium = pick(stadiumIds);
      cs.weather = pick(weathers).id;

      this._applyAllCustomSimVisuals();
      const homeST = this.homePlayers.find(p => p.role === 'ST') || this.homePlayers[1];
      if (homeST && !cs.demo) {
        homeST.char.playAction('celebrate', { loop: false, dur: 1.0 });
        this.particles.spawnBurst(homeST.x, 1.5, homeST.z, 24);
      }
      this.sound.sfx('tensionFull');
      return { ...cs };
    },

    /**
     * ためしげりミニデモを実行
     *  - 'lob'   : ふわっとパス → 天候（雨の滑り／雪の減速／強風カーブ）を実演！
     *  - 'shoot' : ゴールへシュート → ネット揺れ＆スタジアム花火（ナイター・宇宙映え！）
     */
    triggerCustomSimDemo(action) {
      if (!this.customSimMode) return;
      const cs = this._ensureCustomSimState();
      const homeST = this.homePlayers.find(p => p.role === 'ST') || this.homePlayers[1];
      const awayGK = this.awayPlayers[0];
      if (!homeST) return;

      this._setupCustomSimStage();

      if (action === 'shoot') {
        // ゴール前シュート＆花火デモ
        homeST.x = 0;
        homeST.z = -24.5;
        homeST.rotY = Math.PI;
        homeST.char.root.position.set(homeST.x, 0, homeST.z);
        homeST.char.root.rotation.set(0, homeST.rotY, 0);
        homeST.char.playAction('kick', { loop: false, dur: 0.72 });
        SoccerGame.MatchAssets.setCharacterExpression(homeST.char, 'shoot');
        if (awayGK) {
          awayGK.x = 0;
          awayGK.z = -this.PITCH.halfL + 2.1;
          awayGK.rotY = 0;
          awayGK.char.root.position.set(awayGK.x, 0, awayGK.z);
          awayGK.char.root.rotation.set(0, 0, 0);
        }
        this.ball.setPosition(0, this.ball.radius, -25.1);
        this.sound.sfx('kick');
        const targetX = (Math.random() < 0.5 ? -1 : 1) * 2.4;
        cs.demo = {
          kind: 'shoot',
          stage: 'flight',
          t: 0,
          dur: 0.85,
          startX: 0,
          startZ: -25.1,
          endX: targetX,
          endY: 2.1,
          endZ: -this.PITCH.halfL - 1.1,
          gkDove: false,
          holdTimer: 0
        };
      } else {
        // ふわっとパス＆天候物理デモ（はれ／あめ／ゆき／つよいかぜ の差を体感！）
        homeST.x = -3.0;
        homeST.z = 4.0;
        homeST.rotY = Math.PI;
        homeST.char.root.position.set(homeST.x, 0, homeST.z);
        homeST.char.root.rotation.set(0, homeST.rotY, 0);
        homeST.char.playAction('kick', { loop: false, dur: 0.65 });
        SoccerGame.MatchAssets.setCharacterExpression(homeST.char, 'shoot');
        this.ball.setPosition(homeST.x, this.ball.radius, homeST.z - 0.55);
        this.sound.sfx('pass');
        const windShift = cs.weather === 'wind' ? 7.2 : 0;
        cs.demo = {
          kind: 'lob',
          stage: 'flight',
          t: 0,
          dur: 1.18,
          startX: homeST.x,
          startZ: homeST.z - 0.55,
          endX: homeST.x + windShift,
          endZ: homeST.z - 17.5,
          arcH: 4.9,
          windPopped: false,
          vx: 0,
          vy: 0,
          vz: 0,
          holdTimer: 0
        };
      }
    },

    /** カスタムシミュレーターの毎フレーム更新 */
    _updateCustomSim(dt) {
      const cs = this._ensureCustomSimState();
      const homeST = this.homePlayers.find(p => p.role === 'ST') || this.homePlayers[1];
      const awayGK = this.awayPlayers[0];

      // 選手アニメーション更新
      for (let i = 0; i < this.players.length; i++) {
        const p = this.players[i];
        if (p.char.root.visible) {
          SoccerGame.MatchAssets.updateMatchCharacter(p.char, dt, this.clockTime + i * 0.45);
        }
      }

      let focusX = 0;
      let focusZ = 2.0;

      if (cs.demo) {
        const d = cs.demo;
        if (d.kind === 'lob') {
          if (d.stage === 'flight') {
            d.t += dt;
            const p = clamp(d.t / d.dur, 0, 1);
            // 強風時は空中で風下（+X）へなめらかにカーブする放物線
            const windCurve = cs.weather === 'wind' ? Math.pow(p, 1.75) * (d.endX - d.startX) : (d.endX - d.startX) * p;
            const bx = d.startX + windCurve;
            const bz = d.startZ + (d.endZ - d.startZ) * p;
            const by = this.ball.radius + Math.sin(p * Math.PI) * d.arcH;
            this.ball.setPosition(bx, by, bz);
            this.ball.mesh.rotation.x -= dt * 11;
            if (cs.weather === 'wind' && !d.windPopped && p >= 0.45) {
              d.windPopped = true;
              this._spawnComicPop('🍃 かぜで まがった!!', bx, by + 1.1, bz, 'steal');
            }
            focusX = bx * 0.55;
            focusZ = bz;
            this._camTargetPos.set(focusX + 4.5, 9.5, bz + 16.5);
            this._camLookAt.set(bx, Math.max(1.0, by * 0.5), bz - 2.0);

            if (p >= 1) {
              d.stage = 'roll';
              d.t = 0;
              const baseRoll = cs.weather === 'rain' ? 7.6 : (cs.weather === 'snow' ? 2.1 : 4.5);
              const dirX = d.endX - d.startX;
              const dirZ = d.endZ - d.startZ;
              const len = Math.max(0.01, Math.hypot(dirX, dirZ));
              d.vx = (dirX / len) * baseRoll;
              d.vz = (dirZ / len) * baseRoll;
              d.vy = cs.weather === 'snow' ? 1.8 : (cs.weather === 'rain' ? 3.5 : 3.2);
              this.tapPulse.trigger(bx, bz, cs.weather === 'rain' ? '#38bdf8' : (cs.weather === 'snow' ? '#ffffff' : '#fde047'));
              if (cs.weather === 'rain') {
                this.dustPool.spawn(bx, 0.25, bz, 6);
                this._spawnComicPop('💧 よく すべる!!', bx, 1.6, bz, 'steal');
              } else if (cs.weather === 'snow') {
                this.dustPool.spawn(bx, 0.25, bz, 6);
                this._spawnComicPop('❄️ ゆきで とまる!!', bx, 1.6, bz, 'normal');
              }
            }
          } else if (d.stage === 'roll') {
            d.t += dt;
            const pos = this.ball.group.position;
            d.vy -= 15 * dt;
            let nx = pos.x + d.vx * dt;
            let ny = pos.y + d.vy * dt;
            let nz = pos.z + d.vz * dt;
            if (ny <= this.ball.radius) {
              ny = this.ball.radius;
              if (Math.abs(d.vy) > 0.65) {
                d.vy = -d.vy * (cs.weather === 'snow' ? 0.26 : 0.44);
                const bounceKeep = cs.weather === 'rain' ? 0.94 : (cs.weather === 'snow' ? 0.62 : 0.87);
                d.vx *= bounceKeep;
                d.vz *= bounceKeep;
              } else {
                d.vy = 0;
                const dampRate = cs.weather === 'rain' ? 0.72 : (cs.weather === 'snow' ? 0.14 : 0.46);
                const rd = Math.pow(dampRate, dt);
                d.vx *= rd;
                d.vz *= rd;
                if (d.vx * d.vx + d.vz * d.vz < 0.02) { d.vx = 0; d.vz = 0; }
              }
            }
            nx = clamp(nx, -this.PITCH.halfW + 1.2, this.PITCH.halfW - 1.2);
            nz = clamp(nz, -this.PITCH.halfL + 1.5, this.PITCH.halfL - 1.5);
            this.ball.setPosition(nx, ny, nz);
            this.ball.mesh.rotation.x += d.vz * dt * 2.5;
            this.ball.mesh.rotation.z -= d.vx * dt * 2.5;
            focusX = nx * 0.55;
            focusZ = nz;
            this._camTargetPos.set(focusX + 4.5, 8.8, nz + 15.5);
            this._camLookAt.set(nx, 0.8, nz - 1.5);

            const spdSq = d.vx * d.vx + d.vz * d.vz;
            if ((spdSq < 0.03 && d.vy === 0 && d.t > 0.9) || d.t > 3.1) {
              d.stage = 'done';
              d.holdTimer = 0.65;
            }
          } else {
            d.holdTimer -= dt;
            if (d.holdTimer <= 0) {
              cs.demo = null;
              this._setupCustomSimStage();
            }
          }
        } else if (d.kind === 'shoot') {
          if (d.stage === 'flight') {
            d.t += dt;
            const p = clamp(d.t / d.dur, 0, 1);
            const bx = d.startX + (d.endX - d.startX) * p;
            const bz = d.startZ + (d.endZ - d.startZ) * p;
            const by = this.ball.radius + (d.endY - this.ball.radius) * p + Math.sin(p * Math.PI) * 1.1;
            this.ball.setPosition(bx, by, bz);
            this.ball.mesh.rotation.x -= dt * 18;
            if (awayGK && !d.gkDove && p >= 0.45) {
              d.gkDove = true;
              awayGK.char.playAction('keeperDive', {
                startX: 0,
                hitX: d.endX > 0 ? -1.8 : 1.8,
                hitY: 1.5,
                dur: 0.48,
                loop: false
              });
            }
            focusX = bx * 0.4;
            focusZ = bz;
            this._camTargetPos.set(bx * 0.45, 7.2, Math.max(-24, bz + 16));
            this._camLookAt.set(0, 2.6, -this.PITCH.halfL);

            if (p >= 1) {
              d.stage = 'done';
              d.holdTimer = 2.0;
              this.stadium.northGoal.triggerShake(1.2);
              this.stadium.triggerGoalCelebration(-this.PITCH.halfL);
              this.particles.spawnBurst(bx, by, -this.PITCH.halfL, 36);
              this.confettiPool.burst(0, 3.8, -this.PITCH.halfL + 3, 46);
              this.sound.sfx('goal');
              this.sound.sfx('cheer');
              this._spawnComicPop('ゴーーール!!', bx, by + 1.2, -this.PITCH.halfL + 1, 'special');
              if (homeST) homeST.char.playAction('celebrate', { loop: true });
            }
          } else {
            d.holdTimer -= dt;
            focusX = 0;
            focusZ = -this.PITCH.halfL + 8;
            // 花火がよく見えるよう少し見上げるアングル！
            this._camTargetPos.set(Math.sin(this.clockTime * 0.8) * 5, 6.2, -this.PITCH.halfL + 22);
            this._camLookAt.set(0, 6.5, -this.PITCH.halfL - 4);
            if (d.holdTimer <= 0) {
              cs.demo = null;
              this._setupCustomSimStage();
            }
          }
        }
      } else {
        // 通常プレビュー中：ボールをくるくる回転させ、カメラをアップ／全体へスムーズ追従
        const bp = this.ball.group.position;
        bp.y = this.ball.radius + Math.abs(Math.sin(this.clockTime * 3.2)) * 0.14;
        this.ball.setPosition(bp.x, bp.y, bp.z);
        this.ball.mesh.rotation.y += dt * 1.9;
        this.ball.mesh.rotation.x += dt * 0.9;

        if (cs.cameraMode === 'stadium') {
          const ang = Math.sin(this.clockTime * 0.28) * 0.45;
          focusX = 0;
          focusZ = -10;
          this._camTargetPos.set(Math.sin(ang) * 28, 19.5, 24);
          this._camLookAt.set(0, 3.5, -18);
        } else {
          const sway = Math.sin(this.clockTime * 0.55) * 2.2;
          focusX = 0;
          focusZ = 1.5;
          // 下部カスタムパネルと絶対に被らないよう、キャラ＋ボールを画面上〜中央に映すフレーミング
          this._camTargetPos.set(sway, 3.4, 10.6);
          this._camLookAt.set(0, 0.55, 1.2);
        }
      }

      if (this.weather) {
        this.weather.update(dt, this.clockTime, focusX, focusZ);
      }

      this.camera.position.lerp(this._camTargetPos, Math.min(1, dt * 4.5));
      this._camCurLook.lerp(this._camLookAt, Math.min(1, dt * 5.0));
      this.camera.lookAt(this._camCurLook);
      this.ball.update(dt, this.clockTime, this.particles);
      this.renderer.render(this.scene, this.camera);
    }
  });
})(window);
