/**
 * アプリケーションエントリーポイント・UIバインディング・ミニマップ描画・メインループ
 */
(function (root) {
  'use strict';

  const SoccerGame = (root.SoccerGame = root.SoccerGame || {});

  document.addEventListener('DOMContentLoaded', function () {
    if (typeof THREE === 'undefined' || typeof Soccer3D === 'undefined') {
      alert('Three.js または soccer3d-assets.js の読み込みに失敗しました。');
      return;
    }

    // DOM要素参照
    const canvas = document.getElementById('game-canvas');
    const fxLayer = document.getElementById('fx-layer');
    const hud = document.getElementById('hud');
    const hudBottom = document.getElementById('hud-bottom');

    const scoreHomeEl = document.getElementById('score-home');
    const scoreAwayEl = document.getElementById('score-away');
    const periodLabelEl = document.getElementById('period-label');
    const matchClockEl = document.getElementById('match-clock');
    const clockBoxEl = document.getElementById('clock-box');
    const countdownVignette = document.getElementById('countdown-vignette');
    const countdownOverlay = document.getElementById('countdown-overlay');
    const countdownLabel = document.getElementById('countdown-label');
    const countdownNum = document.getElementById('countdown-num');

    const awayTensionWrap = document.querySelector('.away-tension-wrap');
    const awayTensionFill = document.getElementById('away-tension-fill');
    const awayTensionPct = document.getElementById('away-tension-pct');

    const actionCirclesGroup = document.getElementById('action-circles-group');
    const shootGaugeWrap = document.getElementById('shoot-gauge-wrap');
    const homeTensionRing = document.getElementById('home-tension-ring');
    const homeTensionPct = document.getElementById('home-tension-pct');
    const RING_CIRC = 2 * Math.PI * 53; // SVG円周ゲージ(r=53)の円周長

    const commentaryBar = document.getElementById('commentary-bar');
    const commentaryText = document.getElementById('commentary-text');

    const btnPass = document.getElementById('btn-pass');
    const btnPassIcon = document.getElementById('btn-pass-icon');
    const btnPassLabel = document.getElementById('btn-pass-label');
    const btnShoot = document.getElementById('btn-shoot');
    const btnShootIcon = document.getElementById('btn-shoot-icon');
    const btnShootLabel = document.getElementById('btn-shoot-label');
    const btnCatch = document.getElementById('btn-catch');
    const playGuidePill = document.getElementById('play-guide-pill');

    const btnFullscreen = document.getElementById('btn-fullscreen');
    const fsIconEnter = document.getElementById('fs-icon-enter');
    const fsIconExit = document.getElementById('fs-icon-exit');
    const btnPause = document.getElementById('btn-pause');

    const cutinOverlay = document.getElementById('cutin-overlay');
    const cutinTeamBadge = document.getElementById('cutin-team-badge');
    const cutinTitle = document.getElementById('cutin-title');
    const cutinSub = document.getElementById('cutin-sub');

    const bannerOverlay = document.getElementById('banner-overlay');
    const bannerBox = document.getElementById('banner-box');
    const bannerMain = document.getElementById('banner-main');
    const bannerSub = document.getElementById('banner-sub');

    const halftimeOverlay = document.getElementById('halftime-overlay');
    const halftimeBadge = halftimeOverlay.querySelector('.halftime-badge');
    const halftimeScore = document.getElementById('halftime-score');
    const halftimeMsg = document.getElementById('halftime-msg');
    const halftimeProgressWrap = document.getElementById('halftime-progress-wrap');
    const halftimeProgressFill = document.getElementById('halftime-progress-fill');
    const halftimeCountdown = document.getElementById('halftime-countdown');
    const halftimeReadyBox = document.getElementById('halftime-ready-box');
    const btnStartSecondHalf = document.getElementById('btn-start-second-half');

    const replayHud = document.getElementById('replay-hud');
    const replayBadge = document.getElementById('replay-badge');
    const btnSkipReplay = document.getElementById('btn-skip-replay');

    const pkPanel = document.getElementById('pk-panel');
    const pkDotsHome = document.getElementById('pk-dots-home');
    const pkDotsAway = document.getElementById('pk-dots-away');
    const pkInstruction = document.getElementById('pk-instruction');

    const titleScreen = document.getElementById('title-screen');
    const btnTitleSound = document.getElementById('btn-title-sound');
    const titleSndIconOn = document.getElementById('title-snd-icon-on');
    const titleSndIconOff = document.getElementById('title-snd-icon-off');
    const btnTitleFullscreen = document.getElementById('btn-title-fullscreen');
    const titleFsIconEnter = document.getElementById('title-fs-icon-enter');
    const titleFsIconExit = document.getElementById('title-fs-icon-exit');
    const btnStartMatch = document.getElementById('btn-start-match');
    const btnOpenSim = document.getElementById('btn-open-sim');
    const btnOpenSetPieceSim = document.getElementById('btn-open-setpiece-sim');
    const btnOpenHowto = document.getElementById('btn-open-howto');

    const simOverlay = document.getElementById('sim-overlay');
    const simPanel = document.getElementById('sim-panel');
    const btnSimPick = document.getElementById('btn-sim-pick');
    const btnSimExit = document.getElementById('btn-sim-exit');
    const simReplayBar = document.getElementById('sim-replay-bar');
    const simReplayBadge = document.getElementById('sim-replay-badge');
    const btnSimSkip = document.getElementById('btn-sim-skip');
    const simDistBtns = document.querySelectorAll('#sim-dist-seg .sim-seg-btn');
    const simClashBtns = document.querySelectorAll('#sim-clash-seg .sim-seg-btn');
    const simShotBtns = document.querySelectorAll('#sim-panel .sim-shot-btn');

    let simDistMode = 'mid';
    let simClashMode = 'none';

    const spSimOverlay = document.getElementById('sp-sim-overlay');
    const spSimPanel = document.getElementById('sp-sim-panel');
    const btnSpSimRetry = document.getElementById('btn-sp-sim-retry');
    const btnSpSimPick = document.getElementById('btn-sp-sim-pick');
    const btnSpSimExit = document.getElementById('btn-sp-sim-exit');
    const spSimTeamBtns = document.querySelectorAll('#sp-sim-team-seg .sim-seg-btn');
    const spSimPosBtns = document.querySelectorAll('#sp-sim-pos-seg .sim-seg-btn');
    const spSimActionBtns = document.querySelectorAll('#sp-sim-panel .sim-shot-btn');

    let spSimTeam = 'home';
    let spSimPos = 'center';

    const howtoScreen = document.getElementById('howto-screen');
    const btnCloseHowto = document.getElementById('btn-close-howto');

    const pauseScreen = document.getElementById('pause-screen');
    const pauseStats = document.getElementById('pause-stats');
    const btnPauseBgm = document.getElementById('btn-pause-bgm');
    const btnPauseVoice = document.getElementById('btn-pause-voice');
    const btnResume = document.getElementById('btn-resume');
    const btnPauseHowto = document.getElementById('btn-pause-howto');
    const btnRestart = document.getElementById('btn-restart');
    const btnToTitle = document.getElementById('btn-to-title');

    const confirmScreen = document.getElementById('confirm-screen');
    const confirmTitle = document.getElementById('confirm-title');
    const confirmMsg = document.getElementById('confirm-msg');
    const btnConfirmYes = document.getElementById('btn-confirm-yes');
    const btnConfirmNo = document.getElementById('btn-confirm-no');

    const resultScreen = document.getElementById('result-screen');
    const resultTrophy = document.getElementById('result-trophy');
    const resultHeadline = document.getElementById('result-headline');
    const resultScore = document.getElementById('result-score');
    const resultSubscore = document.getElementById('result-subscore');
    const statShots = document.getElementById('stat-shots');
    const statSpecials = document.getElementById('stat-specials');
    const statSteals = document.getElementById('stat-steals');
    const statSaves = document.getElementById('stat-saves');
    const btnRematch = document.getElementById('btn-rematch');
    const btnResultTitle = document.getElementById('btn-result-title');

    const minimapWrap = document.getElementById('minimap-wrap');
    const minimapCanvas = document.getElementById('minimap-canvas');
    const minimapCtx = minimapCanvas.getContext('2d');

    let commentaryTimeout = null;
    let bannerTimeout = null;

    // 実況吹き出し表示（音声が鳴っている間は途中で消さず、終了後に自動で閉じる）
    function scheduleCommentaryHide(delayMs) {
      if (commentaryTimeout) clearTimeout(commentaryTimeout);
      commentaryTimeout = setTimeout(() => {
        if (SoccerGame.Sound.isSpeaking()) {
          scheduleCommentaryHide(700);
        } else {
          commentaryBar.classList.add('hidden');
        }
      }, delayMs);
    }

    SoccerGame.Sound.setOnCommentary((text) => {
      commentaryText.textContent = text;
      commentaryBar.classList.remove('hidden');
      scheduleCommentaryHide(2400);
    });

    function syncTitleSoundButton() {
      const anyOn = SoccerGame.Sound.isBgmEnabled() || SoccerGame.Sound.isVoiceEnabled();
      const label = anyOn ? 'おと オン（タップで けす）' : 'おと オフ（タップで だす）';
      if (btnTitleSound) {
        btnTitleSound.classList.toggle('sound-muted', !anyOn);
        btnTitleSound.setAttribute('title', label);
        btnTitleSound.setAttribute('aria-label', label);
      }
      if (titleSndIconOn) titleSndIconOn.classList.toggle('hidden', !anyOn);
      if (titleSndIconOff) titleSndIconOff.classList.toggle('hidden', anyOn);
    }

    function syncVoiceButtons() {
      const on = SoccerGame.Sound.isVoiceEnabled();
      if (btnPauseVoice) {
        btnPauseVoice.classList.toggle('active', on);
        btnPauseVoice.textContent = on ? 'オン' : 'オフ';
      }
      syncTitleSoundButton();
    }

    function syncBgmButtons() {
      const on = SoccerGame.Sound.isBgmEnabled();
      if (btnPauseBgm) {
        btnPauseBgm.classList.toggle('active', on);
        btnPauseBgm.textContent = on ? 'オン' : 'オフ';
      }
      syncTitleSoundButton();
    }

    function isFullscreenActive() {
      return Boolean(
        document.fullscreenElement ||
        document.webkitFullscreenElement ||
        document.msFullscreenElement
      );
    }

    function syncFullscreenButtons() {
      const on = isFullscreenActive();
      const label = on ? 'ぜんがめんを もどす' : 'ぜんがめん';
      if (btnFullscreen) {
        btnFullscreen.classList.toggle('fs-active', on);
        btnFullscreen.setAttribute('title', label);
        btnFullscreen.setAttribute('aria-label', label);
      }
      if (fsIconEnter) fsIconEnter.classList.toggle('hidden', on);
      if (fsIconExit) fsIconExit.classList.toggle('hidden', !on);

      if (btnTitleFullscreen) {
        btnTitleFullscreen.classList.toggle('fs-active', on);
        btnTitleFullscreen.setAttribute('title', label);
        btnTitleFullscreen.setAttribute('aria-label', label);
      }
      if (titleFsIconEnter) titleFsIconEnter.classList.toggle('hidden', on);
      if (titleFsIconExit) titleFsIconExit.classList.toggle('hidden', !on);
    }

    function toggleFullscreen() {
      SoccerGame.Sound.unlock();
      try {
        if (!isFullscreenActive()) {
          const el = document.documentElement;
          const req = el.requestFullscreen || el.webkitRequestFullscreen || el.msRequestFullscreen;
          if (req) {
            const p = req.call(el);
            if (p && typeof p.catch === 'function') p.catch(() => {});
          }
        } else {
          const ex = document.exitFullscreen || document.webkitExitFullscreen || document.msExitFullscreen;
          if (ex) {
            const p = ex.call(document);
            if (p && typeof p.catch === 'function') p.catch(() => {});
          }
        }
      } catch (e) {
        // フルスクリーン非対応ブラウザでは無視
      }
    }

    function showBanner(main, sub, kind, durationSec) {
      bannerMain.textContent = main;
      bannerSub.textContent = sub || '';
      bannerBox.className = 'banner-box';
      if (kind === 'away') bannerBox.classList.add('away-goal');
      if (kind === 'info' || kind === 'clashTop') bannerBox.classList.add('info-banner');
      if (kind === 'saveTop') bannerBox.classList.add('save-banner');
      if (kind === 'yellow') bannerBox.classList.add('yellow-card');
      if (kind === 'red') bannerBox.classList.add('red-card');
      bannerOverlay.classList.remove('hidden');
      hud.classList.add('banner-showing');
      if (bannerTimeout) clearTimeout(bannerTimeout);
      if (durationSec) {
        bannerTimeout = setTimeout(() => {
          bannerOverlay.classList.add('hidden');
          hud.classList.remove('banner-showing');
        }, durationSec * 1000);
      }
    }

    function hideBanner() {
      if (bannerTimeout) clearTimeout(bannerTimeout);
      bannerOverlay.classList.add('hidden');
      hud.classList.remove('banner-showing');
    }

    function renderPKDots(container, arr) {
      const total = Math.max(5, arr.length);
      container.innerHTML = '';
      for (let i = 0; i < total; i++) {
        const dot = document.createElement('div');
        dot.className = 'pk-dot';
        if (i < arr.length) {
          dot.classList.add(arr[i] ? 'goal' : 'miss');
          dot.textContent = arr[i] ? '○' : '×';
        }
        container.appendChild(dot);
      }
    }

    // 擬音コミックポップアップ（キャラの頭上へ少しオフセットして顔と被らないように表示）
    function spawnComicPop(text, x, y, type) {
      const el = document.createElement('div');
      el.className = 'comic-pop' + (type ? ` type-${type}` : '');
      el.textContent = text;
      el.style.left = `${Math.max(54, Math.min(window.innerWidth - 54, x))}px`;
      el.style.top = `${Math.max(146, Math.min(window.innerHeight - 150, y - 34))}px`;
      fxLayer.appendChild(el);
      setTimeout(() => {
        if (el.parentNode) el.parentNode.removeChild(el);
      }, 980);
    }

    // HUD差分更新用キャッシュ
    let lastClock = '';
    let lastPeriod = '';
    let lastHomeScore = -1;
    let lastAwayScore = -1;
    let lastHomeTension = -1;
    let lastAwayTension = -1;
    let lastUiMode = '';
    let lastHotChance = false;
    let lastFarFromGoal = false;
    let lastHasForwardPass = false;
    let lastHudPhase = '';
    let lastCountdownDisplay = -1;
    let lastCountdownPopVis = false;

    function renderStatPair(el, homeVal, awayVal) {
      el.innerHTML = `<span class="stat-home">${homeVal}</span><span class="stat-sep">-</span><span class="stat-away">${awayVal}</span>`;
    }

    // エンジン初期化
    const engine = new SoccerGame.MatchEngine(canvas, {
      onComicPop: spawnComicPop,
      onBanner: showBanner,
      onBannerHide: hideBanner,
      onCutin(team, title, sub, theme) {
        cutinOverlay.className = 'cutin-overlay';
        if (team === 'away') cutinOverlay.classList.add('away-cutin');
        if (theme) cutinOverlay.classList.add(`theme-${theme}`);
        cutinTeamBadge.textContent = team === 'home' ? '★ ひっさつシュート はつどう!! ★' : '⚠ ライバルの ひっさつシュート!! ⚠';
        cutinTitle.textContent = title;
        cutinSub.textContent = sub;
        hud.classList.add('cutin-showing');
      },
      onCutinHide() {
        cutinOverlay.classList.add('hidden');
        hud.classList.remove('cutin-showing');
      },
      onReplayState(active, passNum, labelText) {
        if (engine.simMode) {
          if (simReplayBar) simReplayBar.classList.toggle('hidden', !active);
          if (active && simReplayBadge) {
            simReplayBadge.textContent = labelText || `📺 リプレイ ${passNum} / 2`;
          }
          return;
        }
        hud.classList.toggle('replay-active', active);
        replayHud.classList.toggle('hidden', !active);
        hudBottom.classList.toggle('hidden', active);
        minimapWrap.classList.toggle('hidden', active);
        if (active) {
          replayBadge.textContent = labelText || `📺 リプレイ ${passNum} / 2`;
        }
      },
      onSimState(inSim, isPlaying) {
        if (!simOverlay) return;
        simOverlay.classList.toggle('hidden', !inSim);
        if (simPanel) simPanel.classList.toggle('hidden', !inSim || isPlaying);
        if (btnSimPick) btnSimPick.classList.toggle('hidden', !inSim || !isPlaying);
        if (!inSim || !isPlaying) {
          if (simReplayBar) simReplayBar.classList.add('hidden');
        }
      },
      onSetPieceSimState(inSim, isPlaying) {
        if (!spSimOverlay) return;
        spSimOverlay.classList.toggle('hidden', !inSim);
        if (spSimPanel) spSimPanel.classList.toggle('hidden', !inSim || isPlaying);
        if (btnSpSimRetry) btnSpSimRetry.classList.toggle('hidden', !inSim || !isPlaying);
        if (btnSpSimPick) btnSpSimPick.classList.toggle('hidden', !inSim || !isPlaying);
        if (inSim && isPlaying) {
          hud.classList.remove('hidden', 'halftime-active', 'pk-active', 'replay-active');
          hud.classList.add('setpiece-sim-mode');
          hudBottom.classList.remove('hidden');
          minimapWrap.classList.remove('hidden');
        } else {
          hud.classList.add('hidden');
          hud.classList.remove('setpiece-sim-mode', 'pk-active', 'replay-active', 'banner-showing', 'cutin-showing', 'catch-active');
          if (playGuidePill) playGuidePill.classList.add('hidden');
          replayHud.classList.add('hidden');
          pkPanel.classList.add('hidden');
        }
      },
      onHalftime(active, info) {
        hud.classList.toggle('halftime-active', active);
        halftimeOverlay.classList.toggle('hidden', !active);
        hudBottom.classList.toggle('hidden', active);
        minimapWrap.classList.toggle('hidden', active);
        if (active && info) {
          if (halftimeBadge && info.badge) halftimeBadge.textContent = info.badge;
          halftimeScore.textContent = `キミ ${info.homeScore} - ${info.awayScore} ライバル`;
          if (info.ready) {
            halftimeMsg.textContent = info.readyMsg || 'じゅんび OK！ したの ボタンを タップして スタート！';
            btnStartSecondHalf.textContent = info.readyBtn || '⚽ タップして こうはんスタート!!';
            halftimeProgressWrap.classList.add('hidden');
            halftimeReadyBox.classList.remove('hidden');
          } else {
            const pct = Math.max(0, Math.min(100, (1 - info.remainingSec / Math.max(0.1, info.totalSec)) * 100));
            const secLeft = Math.max(1, Math.ceil(info.remainingSec));
            halftimeMsg.textContent = info.animMsg || 'せんしゅたちが きゅうけい＆ストレッチちゅう！';
            halftimeProgressWrap.classList.remove('hidden');
            halftimeReadyBox.classList.add('hidden');
            halftimeProgressFill.style.width = `${pct.toFixed(1)}%`;
            halftimeCountdown.textContent = `${info.waitPrefix || 'こうはんまで'} あと ${secLeft} びょう…`;
          }
        }
      },
      onPKUpdate(active, pkData, instructionText) {
        hud.classList.toggle('pk-active', active);
        pkPanel.classList.toggle('hidden', !active);
        minimapWrap.classList.toggle('hidden', active);
        if (active && pkData) {
          renderPKDots(pkDotsHome, pkData.results.home);
          renderPKDots(pkDotsAway, pkData.results.away);
          pkInstruction.textContent = instructionText || '';
        }
      },
      onHUD(state) {
        if (state.homeScore !== lastHomeScore) {
          lastHomeScore = state.homeScore;
          scoreHomeEl.textContent = String(state.homeScore);
        }
        if (state.awayScore !== lastAwayScore) {
          lastAwayScore = state.awayScore;
          scoreAwayEl.textContent = String(state.awayScore);
        }
        if (state.periodLabel !== lastPeriod) {
          lastPeriod = state.periodLabel;
          periodLabelEl.textContent = state.periodLabel;
        }
        if (state.clockText !== lastClock) {
          lastClock = state.clockText;
          matchClockEl.textContent = state.clockText;
        }

        // 残り10秒カウントダウン演出（スコアボード時計の緊迫化＋外周ビネット＋上部スタンド帯の弾む数字ポップ）
        const cdSec = state.countdownSec || 0;
        const cdPopVis = Boolean(state.countdownPopVisible && cdSec > 0);
        if (cdSec !== lastCountdownDisplay || cdPopVis !== lastCountdownPopVis || state.force) {
          const tickChanged = cdSec !== lastCountdownDisplay && cdSec > 0;
          lastCountdownDisplay = cdSec;
          lastCountdownPopVis = cdPopVis;
          const isFinalThree = cdSec > 0 && cdSec <= 3;

          if (clockBoxEl) {
            clockBoxEl.classList.toggle('countdown-urgent', cdSec > 0);
            clockBoxEl.classList.toggle('countdown-final', isFinalThree);
          }
          if (countdownVignette) {
            countdownVignette.classList.toggle('hidden', !cdPopVis);
            countdownVignette.classList.toggle('final-three', isFinalThree);
          }
          if (countdownOverlay) {
            countdownOverlay.classList.toggle('hidden', !cdPopVis);
            countdownOverlay.classList.toggle('final-three', isFinalThree);
          }
          if (cdPopVis && countdownNum) {
            if (countdownLabel) {
              countdownLabel.textContent = isFinalThree ? '⚡ まもなく しゅうりょう!!' : '🔥 ラストスパート！';
            }
            countdownNum.textContent = String(cdSec);
            if (tickChanged) {
              countdownNum.classList.remove('tick-pop');
              void countdownNum.offsetWidth;
              countdownNum.classList.add('tick-pop');
            }
          }
        }

        const ht = Math.round(state.homeTension);
        const isPKAim = state.uiMode === 'pkAim';
        const isPKPhase = (state.phase === 'pkIntro' || state.phase === 'pkAim' || state.phase === 'pkShot' || state.phase === 'pkResultWait');
        const isPKMode = (state.periodLabel === 'PKせん') || isPKPhase;
        const isNormalAttack = state.uiMode === 'attack';
        const isFreeKickHome = state.uiMode === 'freeKickHome';
        const isShootAttack = isNormalAttack || isFreeKickHome;
        const isCornerHome = state.uiMode === 'cornerKickHome';
        const isGoalKickHome = state.uiMode === 'goalKickHome';
        const isThrowInHome = state.uiMode === 'throwInHome';
        const isDirectChance = state.uiMode === 'directChance';
        const isDirectReady = state.uiMode === 'directReady';
        const isDefense = state.uiMode === 'defense';
        const isCatch = state.uiMode === 'catch';
        const isHotChance = Boolean(state.isHotChance);
        const carrierFar = Boolean(state.carrierFarFromGoal);
        const hasForwardPass = Boolean(state.hasForwardPassTarget);
        const hideCircleBtn =
          isCatch ||
          state.uiMode === 'pkEnemyAim' ||
          state.phase === 'pkIntro' ||
          state.phase === 'pkResultWait' ||
          state.uiMode === 'specialClash' ||
          state.uiMode === 'specialClashSave';

        const visualChanged =
          ht !== lastHomeTension ||
          state.uiMode !== lastUiMode ||
          isHotChance !== lastHotChance ||
          carrierFar !== lastFarFromGoal ||
          hasForwardPass !== lastHasForwardPass ||
          state.phase !== lastHudPhase ||
          state.force;

        if (visualChanged) {
          lastHomeTension = ht;
          lastHotChance = isHotChance;
          lastFarFromGoal = carrierFar;
          lastHasForwardPass = hasForwardPass;
          lastHudPhase = state.phase;
          const full = ht >= 100 && !isPKMode;
          if (homeTensionRing) {
            const offset = RING_CIRC * (1 - Math.max(0, Math.min(100, ht)) / 100);
            homeTensionRing.style.strokeDashoffset = offset.toFixed(2);
          }
          if (homeTensionPct) {
            homeTensionPct.textContent = full ? 'MAX!' : `${ht}%`;
          }
          if (actionCirclesGroup) {
            actionCirclesGroup.classList.toggle('hidden', hideCircleBtn);
          }

          // 左ボタン：まえにパス／クロス／ける／なげる／うばう（使えないときは半透明待機）
          const isPassSetPiece = isCornerHome || isGoalKickHome || isThrowInHome;
          const canForwardPassNow = isShootAttack && hasForwardPass;
          const passStandby = !isPassSetPiece && !isDefense && !canForwardPassNow;
          if (btnPass) {
            btnPass.classList.toggle('setpiece-mode', isPassSetPiece);
            btnPass.classList.toggle('defense-mode', isDefense);
            btnPass.classList.toggle('standby', passStandby);
            if (isCornerHome) {
              btnPassIcon.textContent = '🚩';
              btnPassLabel.textContent = 'クロス';
              btnPass.setAttribute('aria-label', 'コーナーキックのクロスを上げる');
            } else if (isGoalKickHome) {
              btnPassIcon.textContent = '🥅';
              btnPassLabel.textContent = 'ける';
              btnPass.setAttribute('aria-label', 'ゴールキックをける');
            } else if (isThrowInHome) {
              btnPassIcon.textContent = '🙌';
              btnPassLabel.textContent = 'なげる';
              btnPass.setAttribute('aria-label', 'スローインをなげる');
            } else if (isDefense) {
              btnPassIcon.textContent = '💨';
              btnPassLabel.textContent = 'うばう';
              btnPass.setAttribute('aria-label', 'スライディングでボールをうばう');
            } else {
              btnPassIcon.textContent = '👟';
              btnPassLabel.textContent = 'まえにパス';
              btnPass.setAttribute('aria-label', canForwardPassNow ? 'まえのみかたへパス' : 'まえにパス（たいきちゅう）');
            }
          }

          // 右ボタン：シュート／ひっさつ／ダイレクト／PK（打てない場面は半透明待機）
          const shootStandby = !isPKAim && !isDirectReady && !isDirectChance && !isShootAttack;
          const shootSpecialActive = full && (isShootAttack || isDirectChance);
          if (shootGaugeWrap) {
            shootGaugeWrap.classList.toggle('special-ready', shootSpecialActive);
            shootGaugeWrap.classList.toggle('pk-mode', isPKMode);
          }

          btnShoot.classList.remove('defense-mode');
          btnShoot.classList.toggle('direct-ready', isDirectReady);
          btnShoot.classList.toggle('chance-hot', ((isNormalAttack && isHotChance) || isDirectChance) && !full);
          btnShoot.classList.toggle('standby', shootStandby);

          if (isPKAim) {
            btnShootIcon.textContent = '⚽';
            btnShootLabel.textContent = 'PK';
            btnShoot.setAttribute('aria-label', 'PKシュート');
          } else if (isDirectReady) {
            btnShootIcon.textContent = '✅';
            btnShootLabel.textContent = 'よやくOK';
            btnShoot.setAttribute('aria-label', 'ダイレクトシュート よやくOK');
          } else if (isDirectChance) {
            btnShootIcon.textContent = full ? '🔥' : '💥';
            btnShootLabel.textContent = full ? 'ひっさつ' : 'ダイレクト';
            btnShoot.setAttribute('aria-label', full ? 'くうちゅう ひっさつシュート' : 'ダイレクトシュート');
          } else if (full) {
            btnShootIcon.textContent = '🔥';
            btnShootLabel.textContent = 'ひっさつ';
            btnShoot.setAttribute('aria-label', 'ひっさつシュート');
          } else if (isNormalAttack && isHotChance) {
            btnShootIcon.textContent = '✨';
            btnShootLabel.textContent = 'チャンス!';
            btnShoot.setAttribute('aria-label', 'チャンス！シュート');
          } else {
            btnShootIcon.textContent = '⚽';
            btnShootLabel.textContent = 'シュート';
            btnShoot.setAttribute('aria-label', 'シュート');
          }

          // 左下の状況連動ガイド（2ボタン対応・5歳児でも迷わない1行ナビ）
          if (playGuidePill) {
            let guideText = '';
            let guideCls = 'play-guide-pill';
            if (!isCatch) {
              if (state.isMatchPK && isPKAim) {
                guideText = '🥅 キミの PK！ ゴール か PKボタンを タップ！';
                guideCls += ' guide-pk';
              } else if (state.isMatchPK && state.uiMode === 'pkEnemyAim') {
                guideText = '🧤 ライバルの PK！ とんでくる ボールを キャッチ！';
                guideCls += ' guide-pk';
              } else if (isDirectReady) {
                guideText = '✅ よやく OK！ ボールに あわせて ジャンプシュート！';
                guideCls += ' guide-direct-ready';
              } else if (isDirectChance) {
                guideText = full
                  ? '🔥 いま ひっさつボタンで くうちゅう ひっさつ！'
                  : '⚡ いま ダイレクトボタンで ジャンプシュート！';
                guideCls += ' guide-chance';
              } else if (isFreeKickHome) {
                guideText = hasForwardPass
                  ? '⚽ フリーキック！ まえにパス か シュートを タップ！'
                  : '⚽ フリーキック！ ゴール か シュートボタンを タップ！';
                guideCls += ' guide-chance';
              } else if (isCornerHome) {
                guideText = '🚩 コーナーキック！ クロスボタン か ゴールまえを タップ！';
                guideCls += ' guide-chance';
              } else if (state.uiMode === 'cornerKickAway') {
                guideText = '🚩 ライバルの コーナーキック！ ゴールまえを まもろう！';
                guideCls += ' guide-defense';
              } else if (isGoalKickHome) {
                guideText = '🥅 ゴールキック！ けるボタン か みかたを タップ！';
                guideCls += ' guide-chance';
              } else if (state.uiMode === 'goalKickAway') {
                guideText = '🥅 ライバルの ゴールキック！ じゅんびしよう！';
              } else if (isThrowInHome) {
                guideText = '🙌 スローイン！ なげるボタン か みかたを タップ！';
                guideCls += ' guide-chance';
              } else if (state.uiMode === 'throwInAway') {
                guideText = '🙌 ライバルの スローイン！ パスを けいかいしよう！';
                guideCls += ' guide-defense';
              } else if (isNormalAttack) {
                if (full) {
                  guideText = '🔥 ひっさつ まんたん！ ひっさつボタンで はっしゃ！';
                  guideCls += ' guide-chance';
                } else if (isHotChance) {
                  guideText = '✨ チャンス！ シュートボタンで ゴールを ねらえ！';
                  guideCls += ' guide-chance';
                } else if (hasForwardPass && carrierFar) {
                  guideText = '⬆ まえにパスボタン か みかたタップで パス！';
                } else if (hasForwardPass) {
                  guideText = '⚽ まえにパス か シュートボタンを タップ！';
                } else {
                  guideText = '⚽ ゴールへ ドリブル！ シュートボタンで うとう！';
                }
              } else if (isDefense) {
                guideText = '💨 うばうボタン か きいろのみかたタップで うばう！';
                guideCls += ' guide-defense';
              }
            }
            if (guideText) {
              playGuidePill.textContent = guideText;
              playGuidePill.className = guideCls;
            } else {
              playGuidePill.className = 'play-guide-pill hidden';
            }
          }
        }

        const at = Math.round(state.awayTension);
        if (at !== lastAwayTension || state.force) {
          lastAwayTension = at;
          awayTensionFill.style.width = `${at}%`;
          awayTensionPct.textContent = at >= 100 ? 'MAX!' : `${at}%`;
          awayTensionWrap.classList.toggle('full', at >= 100);
        }

        if (state.uiMode !== lastUiMode || state.force) {
          lastUiMode = state.uiMode;
          btnCatch.classList.toggle('hidden', !isCatch);
          hud.classList.toggle('catch-active', isCatch);
        }
      },
      onMatchEnd(res) {
        replayHud.classList.add('hidden');
        pkPanel.classList.add('hidden');
        if (playGuidePill) playGuidePill.classList.add('hidden');
        if (clockBoxEl) clockBoxEl.classList.remove('countdown-urgent', 'countdown-final');
        if (countdownVignette) countdownVignette.classList.add('hidden');
        if (countdownOverlay) countdownOverlay.classList.add('hidden');
        resultTrophy.textContent = res.winner === 'home' ? '🏆' : '🥈';
        resultHeadline.textContent = res.winner === 'home' ? 'やったー！だいしょうり！' : 'おしかった！ナイスファイト！';
        resultScore.textContent = `${res.homeScore} - ${res.awayScore}`;
        resultSubscore.textContent = res.byPK ? `（PKせん ${res.pkHome} - ${res.pkAway}）` : '';
        renderStatPair(statShots, res.stats.shots.home, res.stats.shots.away);
        renderStatPair(statSpecials, res.stats.specials.home, res.stats.specials.away);
        renderStatPair(statSteals, res.stats.steals.home, res.stats.steals.away);
        renderStatPair(statSaves, res.stats.saves.home, res.stats.saves.away);
        resultScreen.classList.remove('hidden');
      }
    });

    /* =====================================================================
       イベントバインディング
       ===================================================================== */
    // タップ入力＆長押し1.5倍ダッシュ（pointerdown / move / up / cancel を連携）
    canvas.addEventListener('pointerdown', (e) => {
      SoccerGame.Sound.unlock();
      engine.handleCanvasTap(e.clientX, e.clientY, e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => {
      engine.handleCanvasMove(e.clientX, e.clientY, e.pointerId);
    });
    window.addEventListener('pointerup', (e) => {
      engine.handleCanvasUp(e.pointerId);
    });
    window.addEventListener('pointercancel', (e) => {
      engine.handleCanvasUp(e.pointerId);
    });
    window.addEventListener('blur', () => {
      engine.handleCanvasUp();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) engine.handleCanvasUp();
    });

    if (btnPass) {
      btnPass.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        if (btnPass.classList.contains('standby')) return;
        SoccerGame.Sound.unlock();
        engine.triggerPassButton();
      });
    }

    btnShoot.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (btnShoot.classList.contains('standby')) return;
      SoccerGame.Sound.unlock();
      engine.triggerShootButton();
    });

    btnCatch.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      SoccerGame.Sound.unlock();
      engine.triggerCatchButton();
    });

    btnSkipReplay.addEventListener('click', () => {
      SoccerGame.Sound.unlock();
      engine.skipReplay();
    });

    btnStartSecondHalf.addEventListener('click', () => {
      SoccerGame.Sound.unlock();
      engine.startSecondHalf();
    });

    function toggleVoice() {
      SoccerGame.Sound.unlock();
      SoccerGame.Sound.setVoiceEnabled(!SoccerGame.Sound.isVoiceEnabled());
      syncVoiceButtons();
    }
    if (btnPauseVoice) btnPauseVoice.addEventListener('click', toggleVoice);

    function toggleBgm() {
      SoccerGame.Sound.unlock();
      SoccerGame.Sound.setBgmEnabled(!SoccerGame.Sound.isBgmEnabled());
      syncBgmButtons();
    }
    if (btnPauseBgm) btnPauseBgm.addEventListener('click', toggleBgm);

    if (btnTitleSound) {
      btnTitleSound.addEventListener('click', () => {
        SoccerGame.Sound.unlock();
        const nextOn = !(SoccerGame.Sound.isBgmEnabled() || SoccerGame.Sound.isVoiceEnabled());
        SoccerGame.Sound.setBgmEnabled(nextOn);
        SoccerGame.Sound.setVoiceEnabled(nextOn);
        syncBgmButtons();
        syncVoiceButtons();
      });
    }

    const onFullscreenChanged = () => {
      syncFullscreenButtons();
      engine.resize();
      setTimeout(() => engine.resize(), 180);
    };
    if (btnFullscreen) btnFullscreen.addEventListener('click', toggleFullscreen);
    if (btnTitleFullscreen) btnTitleFullscreen.addEventListener('click', toggleFullscreen);
    document.addEventListener('fullscreenchange', onFullscreenChanged);
    document.addEventListener('webkitfullscreenchange', onFullscreenChanged);
    document.addEventListener('msfullscreenchange', onFullscreenChanged);

    // あそびかたモーダルの開閉（タイトル画面およびポーズ画面の両方から起動可）
    if (btnOpenHowto && howtoScreen) {
      btnOpenHowto.addEventListener('click', () => {
        SoccerGame.Sound.unlock();
        howtoScreen.classList.remove('hidden');
      });
    }
    if (btnPauseHowto && howtoScreen) {
      btnPauseHowto.addEventListener('click', () => {
        howtoScreen.classList.remove('hidden');
      });
    }

    // ひっさつシュート シミュレーターの起動・技選択・終了
    if (btnOpenSim && simOverlay) {
      btnOpenSim.addEventListener('click', () => {
        SoccerGame.Sound.unlock();
        titleScreen.classList.add('hidden');
        if (howtoScreen) howtoScreen.classList.add('hidden');
        hud.classList.add('hidden');
        engine.enterSpecialSimMode();
      });
    }
    if (btnSimExit) {
      btnSimExit.addEventListener('click', () => {
        SoccerGame.Sound.unlock();
        hideBanner();
        cutinOverlay.classList.add('hidden');
        hud.classList.remove('cutin-showing');
        engine.exitSpecialSimMode();
        if (simOverlay) simOverlay.classList.add('hidden');
        titleScreen.classList.remove('hidden');
      });
    }
    if (btnSimPick) {
      btnSimPick.addEventListener('click', () => {
        SoccerGame.Sound.unlock();
        engine.stopSpecialSimPlayback();
      });
    }
    if (btnSimSkip) {
      btnSimSkip.addEventListener('click', () => {
        SoccerGame.Sound.unlock();
        engine.skipReplay();
      });
    }
    simDistBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        simDistMode = btn.getAttribute('data-dist') || 'mid';
        simDistBtns.forEach((b) => b.classList.toggle('active', b === btn));
      });
    });
    simClashBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        simClashMode = btn.getAttribute('data-clash') || 'none';
        simClashBtns.forEach((b) => b.classList.toggle('active', b === btn));
      });
    });
    simShotBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        SoccerGame.Sound.unlock();
        const shotId = btn.getAttribute('data-shot');
        if (shotId) engine.runSpecialSim(shotId, simDistMode, simClashMode);
      });
    });

    // セットプレー れんしゅう（シミュレーター）操作
    if (btnOpenSetPieceSim) {
      btnOpenSetPieceSim.addEventListener('click', () => {
        SoccerGame.Sound.unlock();
        titleScreen.classList.add('hidden');
        if (howtoScreen) howtoScreen.classList.add('hidden');
        if (simOverlay) simOverlay.classList.add('hidden');
        hud.classList.add('hidden');
        engine.enterSetPieceSimMode();
      });
    }
    if (btnSpSimExit) {
      btnSpSimExit.addEventListener('click', () => {
        SoccerGame.Sound.unlock();
        hideBanner();
        cutinOverlay.classList.add('hidden');
        hud.classList.remove('cutin-showing', 'setpiece-sim-mode');
        engine.exitSetPieceSimMode();
        if (spSimOverlay) spSimOverlay.classList.add('hidden');
        titleScreen.classList.remove('hidden');
      });
    }
    if (btnSpSimPick) {
      btnSpSimPick.addEventListener('click', () => {
        SoccerGame.Sound.unlock();
        hideBanner();
        engine.stopSetPieceSimPlayback();
      });
    }
    if (btnSpSimRetry) {
      btnSpSimRetry.addEventListener('click', () => {
        SoccerGame.Sound.unlock();
        hideBanner();
        engine.replayLastSetPieceSim();
      });
    }
    spSimTeamBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        spSimTeam = btn.getAttribute('data-team') || 'home';
        spSimTeamBtns.forEach((b) => b.classList.toggle('active', b === btn));
      });
    });
    spSimPosBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        spSimPos = btn.getAttribute('data-pos') || 'center';
        spSimPosBtns.forEach((b) => b.classList.toggle('active', b === btn));
      });
    });
    spSimActionBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        SoccerGame.Sound.unlock();
        const spType = btn.getAttribute('data-sp');
        if (spType) engine.runSetPieceSim(spType, spSimTeam, spSimPos);
      });
    });
    if (btnCloseHowto && howtoScreen) {
      btnCloseHowto.addEventListener('click', () => {
        howtoScreen.classList.add('hidden');
      });
    }
    if (howtoScreen) {
      howtoScreen.addEventListener('click', (e) => {
        if (e.target === howtoScreen) {
          howtoScreen.classList.add('hidden');
        }
      });
    }

    // タイトル画面上の最初のタップで自動的にタイトルBGMを解禁再生する
    document.addEventListener('pointerdown', () => {
      SoccerGame.Sound.unlock();
    }, { once: true });

    function beginNewMatch() {
      SoccerGame.Sound.unlock();
      hideBanner();
      cutinOverlay.classList.add('hidden');
      titleScreen.classList.add('hidden');
      if (howtoScreen) howtoScreen.classList.add('hidden');
      if (simOverlay) simOverlay.classList.add('hidden');
      if (simReplayBar) simReplayBar.classList.add('hidden');
      if (spSimOverlay) spSimOverlay.classList.add('hidden');
      pauseScreen.classList.add('hidden');
      resultScreen.classList.add('hidden');
      replayHud.classList.add('hidden');
      halftimeOverlay.classList.add('hidden');
      pkPanel.classList.add('hidden');
      if (clockBoxEl) clockBoxEl.classList.remove('countdown-urgent', 'countdown-final');
      if (countdownVignette) countdownVignette.classList.add('hidden');
      if (countdownOverlay) countdownOverlay.classList.add('hidden');
      lastCountdownDisplay = -1;
      lastCountdownPopVis = false;
      hud.classList.remove('hidden', 'setpiece-sim-mode', 'pk-active', 'replay-active', 'halftime-active', 'banner-showing', 'cutin-showing', 'catch-active');
      hudBottom.classList.remove('hidden');
      minimapWrap.classList.remove('hidden');
      engine.startMatch();
    }

    // 一時停止画面からの確認モーダル管理（さいしょからやりなおす／タイトルへもどる）
    let pendingConfirmAction = null;
    function openConfirmModal(action) {
      pendingConfirmAction = action;
      if (action === 'restart') {
        confirmTitle.textContent = '🔄 さいしょから やりなおす？';
        confirmMsg.textContent = 'いまの しあいを やめて、さいしょから はじめるよ！ いいかな？';
        btnConfirmYes.textContent = 'はい、やりなおす！';
      } else {
        confirmTitle.textContent = '🏠 タイトルへ もどる？';
        confirmMsg.textContent = 'いまの しあいを やめて、タイトルがめんへ もどるよ！ いいかな？';
        btnConfirmYes.textContent = 'はい、もどる！';
      }
      confirmScreen.classList.remove('hidden');
    }

    function closeConfirmModal() {
      pendingConfirmAction = null;
      confirmScreen.classList.add('hidden');
    }

    btnStartMatch.addEventListener('click', beginNewMatch);
    btnRematch.addEventListener('click', beginNewMatch);
    btnRestart.addEventListener('click', () => openConfirmModal('restart'));

    btnPause.addEventListener('click', () => {
      if (engine.phase === 'title' || engine.phase === 'finished') return;
      engine.setPaused(true);
      syncBgmButtons();
      syncVoiceButtons();
      pauseStats.textContent = `${periodLabelEl.textContent} ${matchClockEl.textContent} ／ キミ ${engine.scores.home} - ${engine.scores.away} ライバル`;
      closeConfirmModal();
      pauseScreen.classList.remove('hidden');
    });

    btnResume.addEventListener('click', () => {
      closeConfirmModal();
      if (howtoScreen) howtoScreen.classList.add('hidden');
      pauseScreen.classList.add('hidden');
      engine.setPaused(false);
    });

    function goTitle() {
      closeConfirmModal();
      if (howtoScreen) howtoScreen.classList.add('hidden');
      if (simOverlay) simOverlay.classList.add('hidden');
      if (simReplayBar) simReplayBar.classList.add('hidden');
      if (spSimOverlay) spSimOverlay.classList.add('hidden');
      if (playGuidePill) playGuidePill.classList.add('hidden');
      pauseScreen.classList.add('hidden');
      resultScreen.classList.add('hidden');
      replayHud.classList.add('hidden');
      pkPanel.classList.add('hidden');
      halftimeOverlay.classList.add('hidden');
      if (clockBoxEl) clockBoxEl.classList.remove('countdown-urgent', 'countdown-final');
      if (countdownVignette) countdownVignette.classList.add('hidden');
      if (countdownOverlay) countdownOverlay.classList.add('hidden');
      lastCountdownDisplay = -1;
      lastCountdownPopVis = false;
      hud.classList.add('hidden');
      hud.classList.remove('setpiece-sim-mode', 'pk-active', 'replay-active', 'halftime-active', 'banner-showing', 'cutin-showing', 'catch-active');
      hideBanner();
      cutinOverlay.classList.add('hidden');
      engine.returnToTitle();
      titleScreen.classList.remove('hidden');
    }
    btnToTitle.addEventListener('click', () => openConfirmModal('title'));
    btnResultTitle.addEventListener('click', goTitle);

    btnConfirmNo.addEventListener('click', closeConfirmModal);
    btnConfirmYes.addEventListener('click', () => {
      const act = pendingConfirmAction;
      closeConfirmModal();
      if (act === 'restart') {
        beginNewMatch();
      } else if (act === 'title') {
        goTitle();
      }
    });

    window.addEventListener('resize', () => engine.resize());

    /* =====================================================================
       ミニマップ描画（11vs11 のフォーメーションとボール位置をリアルタイム表示）
       ===================================================================== */
    let minimapCounter = 0;
    const MINIMAP_PHASES = new Set(['playing', 'kickoffWait', 'freeKick', 'foulPause', 'outPause', 'cornerKick', 'goalKick', 'throwIn', 'cutin', 'specialClash', 'specialClashBreak', 'specialClashSave', 'pkAim', 'pkShot']);
    function drawMinimap() {
      if (!MINIMAP_PHASES.has(engine.phase)) return;
      const ctx = minimapCtx;
      const W = minimapCanvas.width;
      const H = minimapCanvas.height;
      const P = SoccerGame.Config.PITCH;
      const pad = 8;

      ctx.fillStyle = '#15803d';
      ctx.fillRect(0, 0, W, H);

      // 白線（2倍解像度キャンバスにくっきり描画）
      ctx.strokeStyle = 'rgba(255,255,255,0.78)';
      ctx.lineWidth = 2.2;
      ctx.strokeRect(pad, pad, W - pad * 2, H - pad * 2);
      ctx.beginPath();
      ctx.moveTo(pad, H / 2);
      ctx.lineTo(W - pad, H / 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(W / 2, H / 2, 20, 0, Math.PI * 2);
      ctx.stroke();

      // ペナルティエリア
      const pw = (P.penaltyW / P.width) * (W - pad * 2);
      const ph = (P.penaltyD / P.length) * (H - pad * 2);
      ctx.strokeRect((W - pw) / 2, pad, pw, ph);
      ctx.strokeRect((W - pw) / 2, H - pad - ph, pw, ph);

      // 攻める方向（上＝相手ゴール）を黄色ラインで強調
      const gw = (P.goalWidth / P.width) * (W - pad * 2) * 1.4;
      ctx.fillStyle = '#fde047';
      ctx.fillRect((W - gw) / 2, pad - 3, gw, 6);

      const toX = (wx) => pad + ((wx + P.halfW) / P.width) * (W - pad * 2);
      const toY = (wz) => pad + ((wz + P.halfL) / P.length) * (H - pad * 2);

      // 未退場の選手をくっきり描画（敵GKは芝に埋もれない明るいマゼンタ＋白縁）
      for (const p of engine.players) {
        if (p.sentOff) continue;
        const px = toX(p.x);
        const py = toY(p.z);
        const isCar = (p === engine.ballState.carrier);
        if (isCar) {
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.arc(px, py, 9.2, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.fillStyle = p.team === 'home' ? (p.isGK ? '#f97316' : '#38bdf8') : (p.isGK ? '#e879f9' : '#ef4444');
        ctx.beginPath();
        ctx.arc(px, py, isCar ? 6.8 : 5.2, 0, Math.PI * 2);
        ctx.fill();
        if (p.isGK) {
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.6;
          ctx.stroke();
        }
      }

      // ボール
      const bp = engine.ball.group.position;
      ctx.fillStyle = '#fde047';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(toX(bp.x), toY(bp.z), 6.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    syncVoiceButtons();
    syncBgmButtons();
    syncFullscreenButtons();
    SoccerGame.Sound.setBgm('title');

    /* =====================================================================
       メインアニメーションループ
       ===================================================================== */
    let lastTime = performance.now();
    function loop(now) {
      requestAnimationFrame(loop);
      const dt = Math.max(0, Math.min(0.05, (now - lastTime) / 1000 || 0.016));
      lastTime = now;

      engine.update(dt);
      if (++minimapCounter % 3 === 0) {
        drawMinimap();
      }
    }

    // デバッグ・検証用ハンドル公開
    window.__SOCCER_MATCH__ = { engine, sound: SoccerGame.Sound };

    /** 検証用URLパラメータの適用（通常プレイ時は何もしない） */
    function applyDebugUrlParams() {
      const params = new URLSearchParams(window.location.search);
      const halfSecParam = parseFloat(params.get('halfSec'));
      if (halfSecParam > 0 && halfSecParam <= 600) {
        SoccerGame.Config.MATCH.halfDurationSec = halfSecParam;
      }
      const htSecParam = parseFloat(params.get('htSec'));
      if (htSecParam > 0 && htSecParam <= 30) {
        engine.halftimeTotalSec = htSecParam;
      }
      const extraSecParam = parseFloat(params.get('extraSec'));
      if (extraSecParam > 0 && extraSecParam <= 300) {
        SoccerGame.Config.MATCH.extraHalfDurationSec = extraSecParam;
      }

      const mode = params.get('mode');
      if (!mode) return;

      const shotParam = params.get('shot');
      const applyShotFlags = () => {
        if (shotParam && SoccerGame.Config.SPECIAL_SHOT_BY_ID[shotParam]) {
          engine.forceSpecialShotId = shotParam;
        }
        if (params.get('noclash') === '1') {
          engine.cfg.DEFENSE.specialCatchClashChance = 0;
        }
      };

      if (mode === 'pk') {
        beginNewMatch();
        engine._startPKShootout();
      } else if (mode === 'special') {
        beginNewMatch();
        engine.tension.home = 100;
        applyShotFlags();
        engine.phase = 'playing';
        engine._emitHUD(true);
      } else if (mode === 'special_away') {
        beginNewMatch();
        engine.tension.away = 100;
        applyShotFlags();
        const awaySt = engine.awayPlayers.find(p => p.role === 'ST') || engine.awayPlayers[1];
        awaySt.x = 0;
        awaySt.z = 8;
        awaySt.char.root.position.set(awaySt.x, 0, awaySt.z);
        engine.ballState.mode = 'carried';
        engine.ballState.carrier = awaySt;
        engine.ballState.lastTeam = 'away';
        engine.ball.setPosition(awaySt.x, engine.ball.radius, awaySt.z + 0.7);
        engine.phase = 'playing';
        engine._emitHUD(true);
        engine._initiateShot(awaySt);
      } else if (mode === 'special_break' || mode === 'special_save') {
        beginNewMatch();
        engine.tension.home = 100;
        engine.forceSpecialClashMode = mode === 'special_break' ? 'break' : 'save';
        engine.phase = 'playing';
        engine._emitHUD(true);
      } else if (mode === 'freekick') {
        beginNewMatch();
        const st = engine.homePlayers.find(p => p.role === 'ST');
        const fkZ = parseFloat(params.get('fkz'));
        st.x = 4;
        st.z = isFinite(fkZ) ? fkZ : -10;
        engine._setupFreeKick(st);
      } else if (mode === 'pafoul') {
        beginNewMatch();
        const st = engine.homePlayers.find(p => p.role === 'ST');
        const cb = engine.awayPlayers.find(p => p.role === 'LCB') || engine.awayPlayers[2];
        st.x = 3.5;
        st.z = -34.5;
        cb.x = 3.5;
        cb.z = -33.2;
        engine._handleRearSlideFoul(cb, st);
      } else if (mode === 'matchpk_away') {
        beginNewMatch();
        const enemySt = engine.awayPlayers.find(p => p.role === 'ST');
        const homeCb = engine.homePlayers.find(p => p.role === 'LCB') || engine.homePlayers[2];
        enemySt.x = -2.5;
        enemySt.z = 35.0;
        homeCb.x = -2.5;
        homeCb.z = 33.8;
        engine._handleRearSlideFoul(homeCb, enemySt);
      } else if (mode === 'halftime') {
        beginNewMatch();
        const setParam = params.get('set');
        const forcedSet = setParam !== null ? parseInt(setParam, 10) : null;
        engine._startHalftimeBreak('secondHalf', isFinite(forcedSet) ? forcedSet : null);
      } else if (mode === 'yellowcard') {
        beginNewMatch();
        engine.phase = 'playing';
        const st = engine.homePlayers.find(p => p.role === 'ST');
        const lw = engine.homePlayers.find(p => p.role === 'LW');
        const rw = engine.homePlayers.find(p => p.role === 'RW');
        const eSt = engine.awayPlayers.find(p => p.role === 'ST');
        st.yellowCards = 1;
        st.yellowBadge.group.visible = true;
        eSt.yellowCards = 1;
        eSt.yellowBadge.group.visible = true;
        engine._setPlayerMood(st, 'shoot', 30);
        engine._setPlayerMood(lw, 'steal', 30);
        engine._setPlayerMood(rw, 'happy', 30);
        engine._setPlayerMood(eSt, 'shock', 30);
      }
    }

    applyDebugUrlParams();
    requestAnimationFrame(loop);
  });
})(window);
