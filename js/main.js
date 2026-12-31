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

    const homeTensionTopWrap = document.getElementById('home-tension-top-wrap');
    const homeTensionTopFill = document.getElementById('home-tension-top-fill');
    const homeTensionTopPct = document.getElementById('home-tension-top-pct');

    const awayTensionWrap = document.querySelector('.away-tension-wrap');
    const awayTensionFill = document.getElementById('away-tension-fill');
    const awayTensionPct = document.getElementById('away-tension-pct');

    const actionCirclesGroup = document.getElementById('action-circles-group');
    const shootGaugeWrap = document.getElementById('shoot-gauge-wrap');
    const homeComebackBadge = document.getElementById('home-comeback-badge');
    const tensionGainLayer = document.getElementById('tension-gain-layer');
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
    const btnHudTactic = document.getElementById('btn-hud-tactic');
    const hudTacticMain = document.getElementById('hud-tactic-main');
    const hudTacticCode = document.getElementById('hud-tactic-code');
    const passComboBadge = document.getElementById('pass-combo-badge');
    const passComboText = document.getElementById('pass-combo-text');
    const allTacticBtns = document.querySelectorAll('.tactic-btn');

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
    const btnOpenCustomSim = document.getElementById('btn-open-custom-sim');
    const btnOpenHowto = document.getElementById('btn-open-howto');
    const matchLengthBtns = document.querySelectorAll('.match-length-btn');

    const simOverlay = document.getElementById('sim-overlay');
    const simPanel = document.getElementById('sim-panel');
    const btnSimPick = document.getElementById('btn-sim-pick');
    const btnSimExit = document.getElementById('btn-sim-exit');
    const simReplayBar = document.getElementById('sim-replay-bar');
    const simReplayBadge = document.getElementById('sim-replay-badge');
    const btnSimSkip = document.getElementById('btn-sim-skip');
    const simCatchBar = document.getElementById('sim-catch-bar');
    const simCatchGuide = document.getElementById('sim-catch-guide');
    const btnSimCatch = document.getElementById('btn-sim-catch');
    const btnSimCatchIcon = document.getElementById('btn-sim-catch-icon');
    const btnSimCatchLabel = document.getElementById('btn-sim-catch-label');
    const simTeamBtns = document.querySelectorAll('#sim-team-seg .sim-seg-btn');
    const simDistBtns = document.querySelectorAll('#sim-dist-seg .sim-seg-btn');
    const simClashBtns = document.querySelectorAll('#sim-clash-seg .sim-seg-btn');
    const simShotBtns = document.querySelectorAll('#sim-panel .sim-shot-btn');

    let simTeamMode = 'home';
    let simDistMode = 'mid';
    let simClashMode = 'none';

    const spSimOverlay = document.getElementById('sp-sim-overlay');
    const spSimPanel = document.getElementById('sp-sim-panel');
    const btnSpSimRetry = document.getElementById('btn-sp-sim-retry');
    const btnSpSimPick = document.getElementById('btn-sp-sim-pick');
    const btnSpSimExit = document.getElementById('btn-sp-sim-exit');
    const btnSpSimStart = document.getElementById('btn-sp-sim-start');
    const spSimPrompt = document.getElementById('sp-sim-prompt');
    const spSimPromptText = document.getElementById('sp-sim-prompt-text');
    const btnSpSimPromptRetry = document.getElementById('btn-sp-sim-prompt-retry');
    const btnSpSimPromptPick = document.getElementById('btn-sp-sim-prompt-pick');
    const spSimPosGroup = document.getElementById('sp-sim-pos-group');
    const spSimPosCenter = document.getElementById('sp-sim-pos-center');
    const spSimTeamBtns = document.querySelectorAll('#sp-sim-team-seg .sim-seg-btn');
    const spSimPosBtns = document.querySelectorAll('#sp-sim-pos-seg .sim-seg-btn');
    const spSimActionBtns = document.querySelectorAll('#sp-sim-panel .sim-shot-btn');

    let spSimType = 'freeKick';
    let spSimTeam = 'home';
    let spSimPos = 'center';

    const customSimOverlay = document.getElementById('custom-sim-overlay');
    const customSimPanel = document.getElementById('custom-sim-panel');
    const customOrbitHint = document.getElementById('custom-orbit-hint');
    const btnCustomZoomIn = document.getElementById('btn-custom-zoom-in');
    const btnCustomZoomOut = document.getElementById('btn-custom-zoom-out');
    const btnCustomCamReset = document.getElementById('btn-custom-cam-reset');
    const btnCustomTogglePanel = document.getElementById('btn-custom-toggle-panel');
    const btnCustomSimExit = document.getElementById('btn-custom-sim-exit');
    const btnCustomDemoLob = document.getElementById('btn-custom-demo-lob');
    const btnCustomDemoShoot = document.getElementById('btn-custom-demo-shoot');
    const btnCustomRandom = document.getElementById('btn-custom-random');
    const customSummaryPill = document.getElementById('custom-summary-pill');
    const customCamBtns = document.querySelectorAll('#custom-cam-seg .custom-cam-btn');
    const customTabBtns = document.querySelectorAll('#custom-tab-bar .custom-tab-btn');
    const customUniTeamBtns = document.querySelectorAll('#custom-uni-team-seg .sim-seg-btn');
    const customPaneUniform = document.getElementById('custom-pane-uniform');
    const customPaneBall = document.getElementById('custom-pane-ball');
    const customPaneStadium = document.getElementById('custom-pane-stadium');
    const customPaneWeather = document.getElementById('custom-pane-weather');
    const customUniformGrid = document.getElementById('custom-uniform-grid');
    const customBallGrid = document.getElementById('custom-ball-grid');
    const customStadiumGrid = document.getElementById('custom-stadium-grid');
    const customWeatherGrid = document.getElementById('custom-weather-grid');
    const customWeatherDesc = document.getElementById('custom-weather-desc');

    let customUniTeam = 'home';
    let customSimSnapshot = {
      homeUniform: 'u_japan',
      awayUniform: 'u_red',
      ball: 'b_normal',
      stadium: 'day',
      weather: 'sunny',
      cameraMode: 'closeup'
    };

    const howtoScreen = document.getElementById('howto-screen');
    const btnCloseHowto = document.getElementById('btn-close-howto');

    const pauseScreen = document.getElementById('pause-screen');
    const pauseStats = document.getElementById('pause-stats');
    const btnPauseBgm = document.getElementById('btn-pause-bgm');
    const btnPauseSfx = document.getElementById('btn-pause-sfx');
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
    let bannerTimeLeft = 0; // ゲームループ連動のバナー表示残り秒数（ポーズ・タブ非表示中は停止）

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
      const anyOn = SoccerGame.Sound.isBgmEnabled() || SoccerGame.Sound.isSfxEnabled() || SoccerGame.Sound.isVoiceEnabled();
      const label = anyOn ? 'おと オン（タップで けす）' : 'おと オフ（タップで だす）';
      if (btnTitleSound) {
        btnTitleSound.classList.toggle('sound-muted', !anyOn);
        btnTitleSound.setAttribute('title', label);
        btnTitleSound.setAttribute('aria-label', label);
      }
      if (titleSndIconOn) titleSndIconOn.classList.toggle('hidden', !anyOn);
      if (titleSndIconOff) titleSndIconOff.classList.toggle('hidden', anyOn);
    }

    function syncAudioToggle(btn, on) {
      if (btn) {
        btn.classList.toggle('active', on);
        btn.textContent = on ? 'オン' : 'オフ';
      }
      syncTitleSoundButton();
    }

    function syncVoiceButtons() { syncAudioToggle(btnPauseVoice, SoccerGame.Sound.isVoiceEnabled()); }
    function syncBgmButtons() { syncAudioToggle(btnPauseBgm, SoccerGame.Sound.isBgmEnabled()); }
    function syncSfxButtons() { syncAudioToggle(btnPauseSfx, SoccerGame.Sound.isSfxEnabled()); }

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
      // durationSec 指定時はメインループ内のゲーム時間（ポーズ・バックグラウンド時は停止）で減算
      bannerTimeLeft = (durationSec && durationSec > 0) ? durationSec : 0;
    }

    function hideBanner() {
      bannerTimeLeft = 0;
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

    // 擬音コミックポップアップ（キャラの頭上より少し高めに出し、ゴール前のボールや顔と被らないように調整）
    function spawnComicPop(text, x, y, type) {
      const el = document.createElement('div');
      el.className = 'comic-pop' + (type ? ` type-${type}` : '');
      el.textContent = text;
      el.style.left = `${Math.max(54, Math.min(window.innerWidth - 54, x))}px`;
      el.style.top = `${Math.max(146, Math.min(window.innerHeight - 150, y - 50))}px`;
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
    let lastSuperHotChance = false;
    let lastFarFromGoal = false;
    let lastCanCentering = false;
    let lastHasForwardPass = false;
    let lastComebackLevel = -1;
    let lastHomeTactic = '';
    let lastPassCombo = -1;
    let lastHudPhase = '';
    let lastCountdownDisplay = -1;
    let lastCountdownPopVis = false;
    let homeGainFlashTimer = null;
    let awayGainPulseTimer = null;
    let tensionPopSeq = 0;

    // テンション増減時のリング発光＆「+12% / -5%」ミニポップ演出
    function showTensionGainFeedback(info) {
      if (!info || !info.amount) return;

      // ファウル等によるテンション減少（-5%）の視覚フィードバック（上部スコアバーに確実に表示）
      if (info.amount < 0) {
        const lossVal = Math.abs(info.amount);
        const barWrap = info.team === 'home' ? homeTensionTopWrap : awayTensionWrap;
        if (barWrap) {
          barWrap.classList.remove('loss-pulse');
          void barWrap.offsetWidth;
          barWrap.classList.add('loss-pulse');
          const pop = document.createElement('div');
          pop.className = 'tension-bar-loss-pop';
          pop.textContent = `⚠️ -${lossVal}%`;
          barWrap.appendChild(pop);
          setTimeout(() => {
            barWrap.classList.remove('loss-pulse');
            if (pop.parentNode) pop.parentNode.removeChild(pop);
          }, 1150);
        }
        return;
      }

      if (info.team === 'home') {
        if (shootGaugeWrap) {
          shootGaugeWrap.classList.remove('gain-flash');
          void shootGaugeWrap.offsetWidth;
          shootGaugeWrap.classList.add('gain-flash');
          if (homeGainFlashTimer) clearTimeout(homeGainFlashTimer);
          homeGainFlashTimer = setTimeout(() => {
            shootGaugeWrap.classList.remove('gain-flash');
            if (homeTensionTopWrap) homeTensionTopWrap.classList.remove('gain-pulse');
          }, 360);
        }
        if (homeTensionTopWrap) {
          homeTensionTopWrap.classList.remove('gain-pulse');
          void homeTensionTopWrap.offsetWidth;
          homeTensionTopWrap.classList.add('gain-pulse');
        }
        if (tensionGainLayer && !actionCirclesGroup.classList.contains('hidden')) {
          const iconMap = {
            catch: '🧤',
            direct: '⚡',
            combo: '🔥',
            feint: '✨',
            steal: '💨',
            intercept: '💨',
            shot: '⚽',
            pass: '👟',
            conceded: '🔥',
            lost: '💢'
          };
          const icon = info.boosted ? '🔥' : (iconMap[info.reason] || '✨');
          const el = document.createElement('div');
          let cls = 'tension-gain-pop';
          if ((info.boosted && info.reason !== 'pass') || info.reason === 'combo') cls += ' gain-boost';
          else if (info.reason === 'conceded') cls += ' gain-conceded';
          else if (info.reason === 'pass' && info.amount <= 5) cls += ' gain-small';
          else if (info.amount >= 10) cls += ' gain-big';
          el.className = cls;
          const dxPattern = [0, -16, 16];
          el.style.setProperty('--pop-dx', `${dxPattern[tensionPopSeq++ % dxPattern.length]}px`);
          el.textContent = `${icon} +${info.amount}%`;
          // 同時表示が多すぎないよう最大3件に整理
          while (tensionGainLayer.children.length >= 3) {
            tensionGainLayer.removeChild(tensionGainLayer.firstChild);
          }
          tensionGainLayer.appendChild(el);
          setTimeout(() => {
            if (el.parentNode) el.parentNode.removeChild(el);
          }, 940);
        }
      } else if (info.team === 'away' && info.amount >= 8 && awayTensionWrap) {
        awayTensionWrap.classList.remove('gain-pulse');
        void awayTensionWrap.offsetWidth;
        awayTensionWrap.classList.add('gain-pulse');
        if (awayGainPulseTimer) clearTimeout(awayGainPulseTimer);
        awayGainPulseTimer = setTimeout(() => {
          awayTensionWrap.classList.remove('gain-pulse');
        }, 420);
      }
    }

    function renderStatPair(el, homeVal, awayVal) {
      el.innerHTML = `<span class="stat-home">${homeVal}</span><span class="stat-sep">-</span><span class="stat-away">${awayVal}</span>`;
    }

    /** HUD更新ヘルパー1：残り10秒カウントダウン演出の更新 */
    function updateCountdownUI(state) {
      const cdSec = state.countdownSec || 0;
      const cdPopVis = Boolean(state.countdownPopVisible && cdSec > 0);
      if (cdSec === lastCountdownDisplay && cdPopVis === lastCountdownPopVis && !state.force) return;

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
          countdownLabel.textContent = isFinalThree ? '⚡ まもなく しゅうりょう!!' : '⏱️ ラストスパート！';
        }
        countdownNum.textContent = String(cdSec);
        if (tickChanged) {
          countdownNum.classList.remove('tick-pop');
          void countdownNum.offsetWidth;
          countdownNum.classList.add('tick-pop');
        }
      }
    }

    /** HUD更新ヘルパー2：テンションリング＆左右丸ボタン（パス・キャッチ・シュート・ひっさつ・セットプレー）更新 */
    function updateActionButtonsUI(ht, flags) {
      const {
        full, isPKMode, isPKAim, isNormalAttack, isShootAttack,
        isCornerHome, isGoalKickHome, isThrowInHome, isDirectChance, isDirectReady,
        isDefense, isSpecialCatchReady, isSpecialCatch, isSpecialCatchJust, isSpecialCatchMiss,
        isHotChance, isSuperHotChance, canCentering, hasForwardPass, comebackLv, hideCircleBtn
      } = flags;

      if (homeTensionRing) {
        const offset = RING_CIRC * (1 - Math.max(0, Math.min(100, ht)) / 100);
        homeTensionRing.style.strokeDashoffset = offset.toFixed(2);
      }
      if (homeTensionPct) homeTensionPct.textContent = full ? 'MAX!' : `${ht}%`;
      if (homeTensionTopFill) homeTensionTopFill.style.width = `${ht}%`;
      if (homeTensionTopPct) homeTensionTopPct.textContent = full ? 'MAX!' : `${ht}%`;
      if (homeTensionTopWrap) {
        homeTensionTopWrap.classList.toggle('full', full);
        homeTensionTopWrap.classList.toggle('comeback-boost', comebackLv >= 1 && !full && !isPKMode);
      }
      if (actionCirclesGroup) {
        actionCirclesGroup.classList.toggle('hidden', hideCircleBtn);
      }

      // 左ボタン：敵ひっさつ時「キャッチ！」／センタリング／まえにパス／クロス／ける／なげる／うばう
      const isPassSetPiece = isCornerHome || isGoalKickHome || isThrowInHome;
      const canCenteringNow = isShootAttack && canCentering;
      const canForwardPassNow = isShootAttack && !canCentering && hasForwardPass;
      const isSpecialCatchActive = isSpecialCatch;
      const passStandby =
        !isSpecialCatchActive &&
        !isSpecialCatchReady &&
        !isSpecialCatchJust &&
        !isPassSetPiece &&
        !isDefense &&
        !canCenteringNow &&
        !canForwardPassNow;
      if (btnPass) {
        btnPass.classList.toggle('special-catch-ready', isSpecialCatchReady);
        btnPass.classList.toggle('special-catch-mode', isSpecialCatchActive);
        btnPass.classList.toggle('special-catch-just', isSpecialCatchJust);
        btnPass.classList.toggle('setpiece-mode', isPassSetPiece);
        btnPass.classList.toggle('centering-mode', canCenteringNow);
        btnPass.classList.toggle('defense-mode', isDefense);
        btnPass.classList.toggle('standby', passStandby || isSpecialCatchMiss);
        if (isSpecialCatchActive) {
          btnPassIcon.textContent = '🧤';
          btnPassLabel.textContent = 'キャッチ！';
          btnPass.setAttribute('aria-label', 'タイミングよく ひっさつシュートを キャッチ！');
        } else if (isSpecialCatchReady) {
          btnPassIcon.textContent = '🧤';
          btnPassLabel.textContent = 'キャッチ！';
          btnPass.setAttribute('aria-label', 'ひっさつキャッチ じゅんびちゅう');
        } else if (isSpecialCatchJust) {
          btnPassIcon.textContent = '✨';
          btnPassLabel.textContent = 'ナイス!!';
          btnPass.setAttribute('aria-label', 'ジャストキャッチ せいこう！');
        } else if (isSpecialCatchMiss) {
          btnPassIcon.textContent = '💦';
          btnPassLabel.textContent = 'はやい!';
          btnPass.setAttribute('aria-label', 'タイミングが はやかった');
        } else if (isCornerHome) {
          btnPassIcon.textContent = '🚩';
          btnPassLabel.textContent = 'クロス';
          btnPass.setAttribute('aria-label', 'コーナーキックのクロスを あげる');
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
        } else if (canCenteringNow) {
          btnPassIcon.textContent = '🎯';
          btnPassLabel.textContent = 'センタリング';
          btnPass.setAttribute('aria-label', 'ゴールまえへ センタリング');
        } else {
          btnPassIcon.textContent = '👟';
          btnPassLabel.textContent = 'まえにパス';
          btnPass.setAttribute('aria-label', canForwardPassNow ? 'まえのみかたへパス' : 'まえにパス（たいきちゅう）');
        }
      }

      // 右ボタン：シュート／ひっさつ／ダイレクト／PK
      const shootStandby = !isPKAim && !isDirectReady && !isDirectChance && !isShootAttack;
      const shootSpecialActive = full && (isShootAttack || isDirectChance);
      const showComebackAura = comebackLv >= 1 && !full && !isPKMode;
      if (shootGaugeWrap) {
        shootGaugeWrap.classList.toggle('special-ready', shootSpecialActive);
        shootGaugeWrap.classList.toggle('comeback-boost', showComebackAura);
        shootGaugeWrap.classList.toggle('comeback-strong', comebackLv >= 2 && showComebackAura);
        shootGaugeWrap.classList.toggle('pk-mode', isPKMode);
      }
      if (homeComebackBadge) {
        const showBadge = showComebackAura && !hideCircleBtn;
        homeComebackBadge.classList.toggle('hidden', !showBadge);
        homeComebackBadge.classList.toggle('strong', comebackLv >= 2);
        if (showBadge) {
          homeComebackBadge.textContent = comebackLv >= 2 ? '⚡ ぎゃくてん だいアップ!' : '⚡ ぎゃくてんアップ';
        }
      }

      btnShoot.classList.toggle('direct-ready', isDirectReady);
      btnShoot.classList.toggle('chance-super', isNormalAttack && isSuperHotChance && !full);
      btnShoot.classList.toggle('chance-hot', ((isNormalAttack && isHotChance && !isSuperHotChance) || isDirectChance) && !full);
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
      } else if (isNormalAttack && isSuperHotChance) {
        btnShootIcon.textContent = '🌟';
        btnShootLabel.textContent = 'だいチャンス!';
        btnShoot.setAttribute('aria-label', 'だいチャンス！シュート');
      } else if (isNormalAttack && isHotChance) {
        btnShootIcon.textContent = '✨';
        btnShootLabel.textContent = 'チャンス!';
        btnShoot.setAttribute('aria-label', 'チャンス！シュート');
      } else {
        btnShootIcon.textContent = '⚽';
        btnShootLabel.textContent = 'シュート';
        btnShoot.setAttribute('aria-label', 'シュート');
      }
    }

    /** HUD更新ヘルパー3：左下の状況連動1行ガイド更新 */
    function updatePlayGuideUI(state, flags) {
      if (!playGuidePill) return;
      const {
        full, isPKAim, isNormalAttack, isFreeKickHome,
        isCornerHome, isGoalKickHome, isThrowInHome,
        isDirectChance, isDirectReady, isDefense, isCatch,
        isCurveReady, isCurveDone,
        isSpecialCatchReady, isSpecialCatch, isSpecialCatchJust, isSpecialCatchMiss,
        isHotChance, isSuperHotChance, carrierFar, canCentering, hasForwardPass
      } = flags;

      let guideText = '';
      let guideCls = 'play-guide-pill';
      if (!isCatch) {
        if (isCurveReady) {
          guideText = '🍌 よこに スワイプで カーブ!!';
          guideCls += ' guide-chance';
        } else if (isCurveDone) {
          guideText = '✨ ナイス バナナカーブ!!';
          guideCls += ' guide-direct-ready';
        } else if (isSpecialCatch) {
          guideText = '🧤 キーパーの めのまえに きたら キャッチ！をタップ!!';
          guideCls += ' guide-direct-ready';
        } else if (isSpecialCatchReady) {
          guideText = '🧤 ライバルの ひっさつ！ めのまえで キャッチ！を ねらえ！';
          guideCls += ' guide-chance';
        } else if (isSpecialCatchJust) {
          guideText = '⚡ ジャスト!! ブルブル しょうぶ だ!!';
          guideCls += ' guide-chance';
        } else if (isSpecialCatchMiss) {
          guideText = '💦 タイミングが はやかった…!!';
          guideCls += ' guide-defense';
        } else if (state.isMatchPK && isPKAim) {
          guideText = '🥅 キミの PK！ ゴール か PKボタンを タップ！';
          guideCls += ' guide-pk';
        } else if (state.isMatchPK && state.uiMode === 'pkEnemyAim') {
          guideText = '🧤 ライバルの PK！ でてくる 〇を タップで キャッチ！';
          guideCls += ' guide-pk';
        } else if (state.isMatchPK && state.uiMode === 'pkEnemyShot') {
          guideText = '⭕ ゴールわくないの 〇を タップで キャッチ!!';
          guideCls += ' guide-direct-ready';
        } else if (isDirectReady) {
          guideText = '✅ よやく OK！ ボールに あわせて ジャンプシュート！';
          guideCls += ' guide-direct-ready';
        } else if (isDirectChance) {
          guideText = full
            ? '🔥 いま ひっさつボタンで くうちゅう ひっさつ！'
            : '⚡ いま ダイレクトボタンで ジャンプシュート！';
          guideCls += ' guide-chance';
        } else if (isFreeKickHome) {
          guideText = canCentering
            ? '🎯 チャンス！ センタリング か シュートを タップ！'
            : (hasForwardPass
              ? '⚽ フリーキック！ まえにパス か シュートを タップ！'
              : '⚽ フリーキック！ ゴール か シュートボタンを タップ！');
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
          guideText = '🙌 ライバルの スローイン！ ボールを みよう！';
          guideCls += ' guide-defense';
        } else if (isNormalAttack) {
          if (full) {
            guideText = '🔥 ひっさつ まんたん！ ひっさつボタンを タップ！';
            guideCls += ' guide-chance';
          } else if (isSuperHotChance) {
            guideText = '🌟 だいチャンス!! いま シュートで ゴールだ!!';
            guideCls += ' guide-super-chance';
          } else if (canCentering && isHotChance) {
            guideText = '✨ チャンス！ センタリング か シュートボタン！';
            guideCls += ' guide-chance';
          } else if (canCentering) {
            guideText = '🎯 ゴールラインちかく！ センタリングで ゴールまえへ！';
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
          guideText = '💨 みかたタップ（ながおしダッシュ！）か うばうボタン！';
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

    /** HUD更新ヘルパー4：パスコンボ表示バッジの更新 */
    function updatePassComboUI(state) {
      const comboCnt = state.homePassCombo || 0;
      if (comboCnt === lastPassCombo && !state.force) return;
      const increased = comboCnt > lastPassCombo && comboCnt >= 2;
      lastPassCombo = comboCnt;
      if (!passComboBadge || !passComboText) return;
      if (comboCnt >= 2) {
        passComboBadge.classList.remove('hidden');
        passComboBadge.classList.toggle('combo-hot', comboCnt >= 3);
        passComboText.textContent = comboCnt >= 3
          ? `⚡ ${comboCnt}コンボパス!!`
          : `✨ ${comboCnt}レン パス!`;
        if (increased) {
          passComboBadge.classList.remove('combo-pop');
          void passComboBadge.offsetWidth;
          passComboBadge.classList.add('combo-pop');
        }
      } else {
        passComboBadge.classList.add('hidden');
        passComboBadge.classList.remove('combo-hot', 'combo-pop');
      }
    }

    /** セットプレー練習の1プレー区切りプロンプト＆「もういっかい」強調表示を制御 */
    function setSetPieceSimPrompt(show, text) {
      if (spSimPrompt) {
        spSimPrompt.classList.toggle('hidden', !show);
        if (show && spSimPromptText && text) {
          spSimPromptText.textContent = text;
        }
      }
      if (btnSpSimRetry) {
        btnSpSimRetry.classList.toggle('sp-retry-highlight', Boolean(show));
      }
    }

    // エンジン初期化
    const engine = new SoccerGame.MatchEngine(canvas, {
      onComicPop: spawnComicPop,
      onTensionGain: showTensionGainFeedback,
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
      onSimCatchState(mode) {
        if (!simCatchBar || !btnSimCatch) return;
        const visible = mode && mode !== 'hidden';
        simCatchBar.classList.toggle('hidden', !visible);
        if (!visible) return;
        btnSimCatch.classList.toggle('special-catch-ready', mode === 'ready');
        btnSimCatch.classList.toggle('special-catch-mode', mode === 'active');
        btnSimCatch.classList.toggle('special-catch-just', mode === 'just');
        btnSimCatch.classList.toggle('standby', mode === 'miss');
        if (mode === 'active') {
          btnSimCatchIcon.textContent = '🧤';
          btnSimCatchLabel.textContent = 'キャッチ！';
          if (simCatchGuide) {
            simCatchGuide.textContent = '🧤 キーパーの めのまえに きたら キャッチ！をタップ!!';
            simCatchGuide.className = 'play-guide-pill guide-direct-ready';
          }
        } else if (mode === 'ready') {
          btnSimCatchIcon.textContent = '🧤';
          btnSimCatchLabel.textContent = 'キャッチ！';
          if (simCatchGuide) {
            simCatchGuide.textContent = '🧤 タイミングキャッチ じゅんび！ めのまえで タップ！';
            simCatchGuide.className = 'play-guide-pill guide-chance';
          }
        } else if (mode === 'just') {
          btnSimCatchIcon.textContent = '✨';
          btnSimCatchLabel.textContent = 'ナイス!!';
          if (simCatchGuide) {
            simCatchGuide.textContent = '⚡ ジャスト!! ブルブル しょうぶ だ!!';
            simCatchGuide.className = 'play-guide-pill guide-chance';
          }
        } else if (mode === 'miss') {
          btnSimCatchIcon.textContent = '💦';
          btnSimCatchLabel.textContent = 'はやい!';
          if (simCatchGuide) {
            simCatchGuide.textContent = '💦 タイミングが はやかった…!!';
            simCatchGuide.className = 'play-guide-pill guide-defense';
          }
        }
      },
      onSimState(inSim, isPlaying) {
        if (!simOverlay) return;
        simOverlay.classList.toggle('hidden', !inSim);
        if (simPanel) simPanel.classList.toggle('hidden', !inSim || isPlaying);
        if (btnSimPick) btnSimPick.classList.toggle('hidden', !inSim || !isPlaying);
        if (!inSim || !isPlaying) {
          if (simReplayBar) simReplayBar.classList.add('hidden');
          if (simCatchBar) simCatchBar.classList.add('hidden');
        }
      },
      onSetPieceSimPrompt: setSetPieceSimPrompt,
      onSetPieceSimState(inSim, isPlaying) {
        if (!spSimOverlay) return;
        spSimOverlay.classList.toggle('hidden', !inSim);
        if (spSimPanel) spSimPanel.classList.toggle('hidden', !inSim || isPlaying);
        if (btnSpSimRetry) btnSpSimRetry.classList.toggle('hidden', !inSim || !isPlaying);
        if (btnSpSimPick) btnSpSimPick.classList.toggle('hidden', !inSim || !isPlaying);
        if (!inSim || !isPlaying) setSetPieceSimPrompt(false, '');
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
      onCustomSimState(inSim, snap) {
        if (!customSimOverlay) return;
        customSimOverlay.classList.toggle('hidden', !inSim);
        if (inSim && snap) {
          customSimSnapshot = snap;
          if (customSimPanel) customSimPanel.classList.remove('panel-hidden');
          if (btnCustomTogglePanel) btnCustomTogglePanel.classList.remove('active');
          if (customOrbitHint) customOrbitHint.classList.remove('faded');
          syncCustomSimUI();
        }
      },
      onCustomOrbitInteract() {
        if (customOrbitHint) customOrbitHint.classList.add('faded');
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
            btnStartSecondHalf.classList.remove('is-skip-mode');
            halftimeProgressWrap.classList.add('hidden');
            halftimeReadyBox.classList.remove('hidden');
          } else {
            const pct = Math.max(0, Math.min(100, (1 - info.remainingSec / Math.max(0.1, info.totalSec)) * 100));
            const secLeft = Math.max(1, Math.ceil(info.remainingSec));
            halftimeMsg.textContent = info.animMsg || 'せんしゅたちが きゅうけい＆ストレッチちゅう！';
            halftimeProgressWrap.classList.remove('hidden');
            if (info.canSkip) {
              btnStartSecondHalf.textContent = info.skipBtn || '⏭️ すぐに こうはんスタート！';
              btnStartSecondHalf.classList.add('is-skip-mode');
              halftimeReadyBox.classList.remove('hidden');
            } else {
              btnStartSecondHalf.classList.remove('is-skip-mode');
              halftimeReadyBox.classList.add('hidden');
            }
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

        // 1. 残り10秒カウントダウン演出
        updateCountdownUI(state);

        // 2. テンションリング・左右アクションボタン・状況連動ガイド
        const ht = Math.round(state.homeTension);
        const isPKAim = state.uiMode === 'pkAim';
        const isPKPhase = (state.phase === 'pkIntro' || state.phase === 'pkAim' || state.phase === 'pkShot' || state.phase === 'pkResultWait');
        const isPKMode = (state.periodLabel === 'PKせん') || isPKPhase;
        const isNormalAttack = state.uiMode === 'attack';
        const isFreeKickHome = state.uiMode === 'freeKickHome';
        const isCatch = state.uiMode === 'catch';
        const isHotChance = Boolean(state.isHotChance);
        const isSuperHotChance = Boolean(state.isSuperHotChance);
        const carrierFar = Boolean(state.carrierFarFromGoal);
        const canCentering = Boolean(state.canCentering);
        const hasForwardPass = Boolean(state.hasForwardPassTarget);
        const comebackLv = state.homeComebackLevel || 0;

        const visualChanged =
          ht !== lastHomeTension ||
          state.uiMode !== lastUiMode ||
          isHotChance !== lastHotChance ||
          isSuperHotChance !== lastSuperHotChance ||
          carrierFar !== lastFarFromGoal ||
          canCentering !== lastCanCentering ||
          hasForwardPass !== lastHasForwardPass ||
          comebackLv !== lastComebackLevel ||
          state.phase !== lastHudPhase ||
          state.force;

        if (visualChanged) {
          lastHomeTension = ht;
          lastHotChance = isHotChance;
          lastSuperHotChance = isSuperHotChance;
          lastFarFromGoal = carrierFar;
          lastCanCentering = canCentering;
          lastHasForwardPass = hasForwardPass;
          lastComebackLevel = comebackLv;
          lastHudPhase = state.phase;

          const flags = {
            full: ht >= 100 && !isPKMode,
            isPKMode,
            isPKAim,
            isNormalAttack,
            isFreeKickHome,
            isShootAttack: isNormalAttack || isFreeKickHome,
            isCornerHome: state.uiMode === 'cornerKickHome',
            isGoalKickHome: state.uiMode === 'goalKickHome',
            isThrowInHome: state.uiMode === 'throwInHome',
            isDirectChance: state.uiMode === 'directChance',
            isDirectReady: state.uiMode === 'directReady',
            isCurveReady: state.uiMode === 'curveReady',
            isCurveDone: state.uiMode === 'curveDone',
            isDefense: state.uiMode === 'defense',
            isSpecialCatchReady: state.uiMode === 'specialCatchReady',
            isSpecialCatch: state.uiMode === 'specialCatch',
            isSpecialCatchJust: state.uiMode === 'specialCatchJust',
            isSpecialCatchMiss: state.uiMode === 'specialCatchMiss',
            isCatch,
            isHotChance,
            isSuperHotChance,
            carrierFar,
            canCentering,
            hasForwardPass,
            comebackLv,
            hideCircleBtn:
              isCatch ||
              state.uiMode === 'pkEnemyAim' ||
              state.uiMode === 'pkEnemyShot' ||
              state.phase === 'pkIntro' ||
              state.phase === 'pkResultWait' ||
              state.uiMode === 'specialClash' ||
              state.uiMode === 'specialClashSave'
          };
          updateActionButtonsUI(ht, flags);
          updatePlayGuideUI(state, flags);
        }

        // 3. ライバル側テンションバー
        const at = Math.round(state.awayTension);
        if (at !== lastAwayTension || state.force) {
          lastAwayTension = at;
          awayTensionFill.style.width = `${at}%`;
          awayTensionPct.textContent = at >= 100 ? 'MAX!' : `${at}%`;
          awayTensionWrap.classList.toggle('near-full', at >= 80 && at < 100);
          awayTensionWrap.classList.toggle('full', at >= 100);
        }

        // 4. かんたん作戦チップ＆パスコンボバッジ
        const tacticId = state.homeTactic || 'balance';
        if (tacticId !== lastHomeTactic || state.force) {
          lastHomeTactic = tacticId;
          syncTacticUI(tacticId);
        }
        updatePassComboUI(state);

        hud.classList.toggle('match-pk-active', Boolean(state.isMatchPK));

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
        if (homeComebackBadge) homeComebackBadge.classList.add('hidden');
        if (passComboBadge) passComboBadge.classList.add('hidden');
        if (tensionGainLayer) tensionGainLayer.innerHTML = '';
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
    // タップ入力＆長押し1.5倍ダッシュ（カスタム画面時は360度オービット＆2本指ピンチズームへ切替）
    canvas.addEventListener('pointerdown', (e) => {
      SoccerGame.Sound.unlock();
      if (engine.customSimMode) {
        engine.handleCustomOrbitDown(e.clientX, e.clientY, e.pointerId);
        return;
      }
      engine.handleCanvasTap(e.clientX, e.clientY, e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (engine.customSimMode) {
        engine.handleCustomOrbitMove(e.clientX, e.clientY, e.pointerId);
        return;
      }
      engine.handleCanvasMove(e.clientX, e.clientY, e.pointerId);
    });
    // シュートボタン押下からの連続横スライドも確実に拾えるよう window で空中カーブスワイプを追跡
    window.addEventListener('pointermove', (e) => {
      if (!engine.customSimMode && engine.curveSwipe && engine.curveSwipe.active) {
        engine.updateCurveSwipe(e.clientX, e.clientY, e.pointerId);
      }
    });
    canvas.addEventListener('wheel', (e) => {
      if (!engine.customSimMode) return;
      e.preventDefault();
      engine.handleCustomOrbitWheel(e.deltaY);
    }, { passive: false });
    window.addEventListener('pointerup', (e) => {
      if (engine.customSimMode) engine.handleCustomOrbitUp(e.pointerId);
      engine.handleCanvasUp(e.pointerId);
    });
    window.addEventListener('pointercancel', (e) => {
      if (engine.customSimMode) engine.handleCustomOrbitUp(e.pointerId);
      engine.handleCanvasUp(e.pointerId);
    });
    window.addEventListener('blur', () => {
      if (engine.customSimMode) engine.handleCustomOrbitUp();
      engine.handleCanvasUp();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        if (engine.customSimMode) engine.handleCustomOrbitUp();
        engine.handleCanvasUp();
      }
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
      // ボタン押下直後に指をそのまま左右へ滑らせても空中カーブ発動！
      engine.beginCurveSwipe(e.clientX, e.clientY, e.pointerId);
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

    // かんたん作戦（フォーメーション3種）UI同期＆クリック操作
    function syncTacticUI(tacticId) {
      const defs = (SoccerGame.Config && SoccerGame.Config.FORMATIONS) || {};
      const def = defs[tacticId] || { id: 'balance', label: 'バランス', code: '4-3-3', icon: '⚖️' };
      allTacticBtns.forEach((b) => {
        b.classList.toggle('active', b.getAttribute('data-tactic') === def.id);
      });
      if (btnHudTactic) {
        btnHudTactic.classList.remove('tactic-balance', 'tactic-attack', 'tactic-defense');
        btnHudTactic.classList.add(`tactic-${def.id}`);
      }
      if (hudTacticMain) hudTacticMain.textContent = `${def.icon} ${def.label}`;
      if (hudTacticCode) hudTacticCode.textContent = def.code;
    }

    allTacticBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        SoccerGame.Sound.unlock();
        const tid = btn.getAttribute('data-tactic') || 'balance';
        engine.setHomeTactic(tid);
        syncTacticUI(tid);
      });
    });

    if (btnHudTactic) {
      btnHudTactic.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        SoccerGame.Sound.unlock();
        const nextId = engine.cycleHomeTactic();
        syncTacticUI(nextId);
      });
    }
    syncTacticUI(engine.homeTactic || 'balance');

    // 試合時間セレクト（みじかい 1分半 ／ ふつう 3分）UI同期＆クリック操作
    function syncMatchLengthUI(lengthId) {
      matchLengthBtns.forEach((b) => {
        b.classList.toggle('active', b.getAttribute('data-length') === lengthId);
      });
    }
    matchLengthBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        SoccerGame.Sound.unlock();
        const lid = btn.getAttribute('data-length') || 'normal';
        engine.setMatchLength(lid);
        SoccerGame.Sound.sfx('tactic');
        syncMatchLengthUI(lid);
      });
    });
    syncMatchLengthUI(engine.matchLengthId || 'normal');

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

    function toggleSfx() {
      SoccerGame.Sound.unlock();
      SoccerGame.Sound.setSfxEnabled(!SoccerGame.Sound.isSfxEnabled());
      syncSfxButtons();
      if (SoccerGame.Sound.isSfxEnabled()) SoccerGame.Sound.sfx('tactic');
    }
    if (btnPauseSfx) btnPauseSfx.addEventListener('click', toggleSfx);

    if (btnTitleSound) {
      btnTitleSound.addEventListener('click', () => {
        SoccerGame.Sound.unlock();
        const nextOn = !(SoccerGame.Sound.isBgmEnabled() || SoccerGame.Sound.isSfxEnabled() || SoccerGame.Sound.isVoiceEnabled());
        SoccerGame.Sound.setBgmEnabled(nextOn);
        SoccerGame.Sound.setSfxEnabled(nextOn);
        SoccerGame.Sound.setVoiceEnabled(nextOn);
        syncBgmButtons();
        syncSfxButtons();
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
        if (fxLayer) fxLayer.innerHTML = '';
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
    if (btnSimCatch) {
      btnSimCatch.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        if (btnSimCatch.classList.contains('standby')) return;
        SoccerGame.Sound.unlock();
        engine.triggerSpecialCatchAttempt();
      });
    }
    simTeamBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        simTeamMode = btn.getAttribute('data-team') || 'home';
        simTeamBtns.forEach((b) => b.classList.toggle('active', b === btn));
      });
    });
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
        if (shotId) engine.runSpecialSim(shotId, simDistMode, simClashMode, simTeamMode);
      });
    });

    // セットプレー れんしゅう（シミュレーター）操作（種別に応じた「いち」自動制御＋スタート連携）
    function syncSpSimOptionsUI() {
      spSimActionBtns.forEach((b) => {
        b.classList.toggle('sp-selected', b.getAttribute('data-sp') === spSimType);
      });
      const isPK = spSimType === 'pk';
      const allowCenter = spSimType === 'freeKick';
      if (spSimPosGroup) {
        spSimPosGroup.classList.toggle('hidden', isPK);
      }
      if (spSimPosCenter) {
        spSimPosCenter.classList.toggle('hidden', !allowCenter);
      }
      // まんなかが非対応の種別では自動で「みぎ」へ切替えて無効選択を防止
      if (!isPK && !allowCenter && spSimPos === 'center') {
        spSimPos = 'right';
      }
      spSimPosBtns.forEach((b) => {
        b.classList.toggle('active', b.getAttribute('data-pos') === spSimPos);
      });
    }
    syncSpSimOptionsUI();

    if (btnOpenSetPieceSim) {
      btnOpenSetPieceSim.addEventListener('click', () => {
        SoccerGame.Sound.unlock();
        titleScreen.classList.add('hidden');
        if (howtoScreen) howtoScreen.classList.add('hidden');
        if (simOverlay) simOverlay.classList.add('hidden');
        hud.classList.add('hidden');
        syncSpSimOptionsUI();
        engine.enterSetPieceSimMode();
      });
    }
    if (btnSpSimExit) {
      btnSpSimExit.addEventListener('click', () => {
        SoccerGame.Sound.unlock();
        hideBanner();
        setSetPieceSimPrompt(false, '');
        if (fxLayer) fxLayer.innerHTML = '';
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
        setSetPieceSimPrompt(false, '');
        engine.stopSetPieceSimPlayback();
      });
    }
    if (btnSpSimRetry) {
      btnSpSimRetry.addEventListener('click', () => {
        SoccerGame.Sound.unlock();
        hideBanner();
        setSetPieceSimPrompt(false, '');
        engine.replayLastSetPieceSim();
      });
    }
    if (btnSpSimPromptRetry) {
      btnSpSimPromptRetry.addEventListener('click', () => {
        SoccerGame.Sound.unlock();
        hideBanner();
        setSetPieceSimPrompt(false, '');
        engine.replayLastSetPieceSim();
      });
    }
    if (btnSpSimPromptPick) {
      btnSpSimPromptPick.addEventListener('click', () => {
        SoccerGame.Sound.unlock();
        hideBanner();
        setSetPieceSimPrompt(false, '');
        engine.stopSetPieceSimPlayback();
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
        if (!spType) return;
        if (spSimType === spType) {
          // 既に選択中のプレーをもう1回タップすれば即スタート！
          engine.runSetPieceSim(spSimType, spSimTeam, spSimPos);
        } else {
          spSimType = spType;
          syncSpSimOptionsUI();
          SoccerGame.Sound.sfx('tactic');
        }
      });
    });
    if (btnSpSimStart) {
      btnSpSimStart.addEventListener('click', () => {
        SoccerGame.Sound.unlock();
        engine.runSetPieceSim(spSimType, spSimTeam, spSimPos);
      });
    }

    // カスタム要素プレビューシミュレーター（ユニフォーム・ボール・スタジアム・天候）の構築＆操作
    function buildCustomSimButtons() {
      const assets = SoccerGame.MatchAssets;
      if (!assets) return;
      if (customUniformGrid && !customUniformGrid.children.length) {
        assets.CUSTOM_UNIFORMS.forEach((u) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'custom-opt-btn';
          btn.setAttribute('data-val', u.id);
          const swBg = u.main === 'rainbow'
            ? 'linear-gradient(90deg, #ef4444, #f59e0b, #22c55e, #38bdf8, #a855f7)'
            : `linear-gradient(135deg, ${u.swatch[0]} 60%, ${u.swatch[1]} 60%)`;
          btn.innerHTML = `<span class="custom-opt-swatch" style="background:${swBg}"></span><span class="custom-opt-name">${u.icon} ${u.name}</span>`;
          btn.addEventListener('click', () => {
            SoccerGame.Sound.unlock();
            const key = customUniTeam === 'away' ? 'awayUniform' : 'homeUniform';
            const next = engine.setCustomSimOption(key, u.id);
            if (next) { customSimSnapshot = next; syncCustomSimUI(); }
          });
          customUniformGrid.appendChild(btn);
        });
      }
      if (customBallGrid && !customBallGrid.children.length) {
        assets.CUSTOM_BALLS.forEach((b) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'custom-opt-btn';
          btn.setAttribute('data-val', b.id);
          btn.innerHTML = `<span class="custom-opt-icon">${b.icon}</span><span class="custom-opt-name">${b.name}</span>`;
          btn.addEventListener('click', () => {
            SoccerGame.Sound.unlock();
            const next = engine.setCustomSimOption('ball', b.id);
            if (next) { customSimSnapshot = next; syncCustomSimUI(); }
          });
          customBallGrid.appendChild(btn);
        });
      }
      if (customStadiumGrid && !customStadiumGrid.children.length) {
        Object.keys(assets.STADIUM_THEMES).forEach((k) => {
          const st = assets.STADIUM_THEMES[k];
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'custom-opt-btn';
          btn.setAttribute('data-val', st.id);
          btn.innerHTML = `<span class="custom-opt-icon">${st.icon}</span><span class="custom-opt-name">${st.name}</span>`;
          btn.addEventListener('click', () => {
            SoccerGame.Sound.unlock();
            const next = engine.setCustomSimOption('stadium', st.id);
            if (next) { customSimSnapshot = next; syncCustomSimUI(); }
          });
          customStadiumGrid.appendChild(btn);
        });
      }
      if (customWeatherGrid && !customWeatherGrid.children.length) {
        assets.WEATHER_TYPES.forEach((w) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'custom-opt-btn';
          btn.setAttribute('data-val', w.id);
          btn.innerHTML = `<span class="custom-opt-icon">${w.icon}</span><span class="custom-opt-name">${w.name}</span>`;
          btn.addEventListener('click', () => {
            SoccerGame.Sound.unlock();
            const next = engine.setCustomSimOption('weather', w.id);
            if (next) { customSimSnapshot = next; syncCustomSimUI(); }
          });
          customWeatherGrid.appendChild(btn);
        });
      }
    }

    function syncCustomSimUI() {
      const assets = SoccerGame.MatchAssets;
      if (!assets || !customSimSnapshot) return;
      const activeUni = customUniTeam === 'away' ? customSimSnapshot.awayUniform : customSimSnapshot.homeUniform;
      if (customUniformGrid) {
        customUniformGrid.querySelectorAll('.custom-opt-btn').forEach((b) => {
          b.classList.toggle('active', b.getAttribute('data-val') === activeUni);
        });
      }
      if (customBallGrid) {
        customBallGrid.querySelectorAll('.custom-opt-btn').forEach((b) => {
          b.classList.toggle('active', b.getAttribute('data-val') === customSimSnapshot.ball);
        });
      }
      if (customStadiumGrid) {
        customStadiumGrid.querySelectorAll('.custom-opt-btn').forEach((b) => {
          b.classList.toggle('active', b.getAttribute('data-val') === customSimSnapshot.stadium);
        });
      }
      if (customWeatherGrid) {
        customWeatherGrid.querySelectorAll('.custom-opt-btn').forEach((b) => {
          b.classList.toggle('active', b.getAttribute('data-val') === customSimSnapshot.weather);
        });
      }
      customCamBtns.forEach((b) => {
        b.classList.toggle('active', b.getAttribute('data-cam') === customSimSnapshot.cameraMode);
      });
      const uObj = assets.CUSTOM_UNIFORMS.find(u => u.id === customSimSnapshot.homeUniform) || assets.CUSTOM_UNIFORMS[0];
      const bObj = assets.CUSTOM_BALLS.find(b => b.id === customSimSnapshot.ball) || assets.CUSTOM_BALLS[0];
      const sObj = assets.STADIUM_THEMES[customSimSnapshot.stadium] || assets.STADIUM_THEMES.day;
      const wObj = assets.WEATHER_TYPES.find(w => w.id === customSimSnapshot.weather) || assets.WEATHER_TYPES[0];
      if (customSummaryPill) {
        customSummaryPill.textContent = `${uObj.icon}${bObj.icon}${sObj.icon}${wObj.icon} ${sObj.name}・${wObj.name}`;
      }
      if (customWeatherDesc) {
        customWeatherDesc.textContent = wObj.desc;
      }
    }

    buildCustomSimButtons();

    if (btnOpenCustomSim) {
      btnOpenCustomSim.addEventListener('click', () => {
        SoccerGame.Sound.unlock();
        titleScreen.classList.add('hidden');
        if (howtoScreen) howtoScreen.classList.add('hidden');
        if (simOverlay) simOverlay.classList.add('hidden');
        if (spSimOverlay) spSimOverlay.classList.add('hidden');
        hud.classList.add('hidden');
        engine.enterCustomSimMode();
      });
    }
    if (btnCustomSimExit) {
      btnCustomSimExit.addEventListener('click', () => {
        SoccerGame.Sound.unlock();
        if (fxLayer) fxLayer.innerHTML = '';
        engine.exitCustomSimMode();
        if (customSimOverlay) customSimOverlay.classList.add('hidden');
        titleScreen.classList.remove('hidden');
      });
    }
    customTabBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = btn.getAttribute('data-tab');
        customTabBtns.forEach((b) => b.classList.toggle('active', b === btn));
        if (customPaneUniform) customPaneUniform.classList.toggle('hidden', tab !== 'uniform');
        if (customPaneBall) customPaneBall.classList.toggle('hidden', tab !== 'ball');
        if (customPaneStadium) customPaneStadium.classList.toggle('hidden', tab !== 'stadium');
        if (customPaneWeather) customPaneWeather.classList.toggle('hidden', tab !== 'weather');
      });
    });
    customUniTeamBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        customUniTeam = btn.getAttribute('data-uniteam') || 'home';
        customUniTeamBtns.forEach((b) => b.classList.toggle('active', b === btn));
        syncCustomSimUI();
      });
    });
    customCamBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        SoccerGame.Sound.unlock();
        const cam = btn.getAttribute('data-cam') || 'closeup';
        const next = engine.setCustomSimOption('camera', cam);
        if (next) { customSimSnapshot = next; syncCustomSimUI(); }
      });
    });
    if (btnCustomDemoLob) {
      btnCustomDemoLob.addEventListener('click', () => {
        SoccerGame.Sound.unlock();
        engine.triggerCustomSimDemo('lob');
      });
    }
    if (btnCustomDemoShoot) {
      btnCustomDemoShoot.addEventListener('click', () => {
        SoccerGame.Sound.unlock();
        engine.triggerCustomSimDemo('shoot');
      });
    }
    if (btnCustomRandom) {
      btnCustomRandom.addEventListener('click', () => {
        SoccerGame.Sound.unlock();
        const next = engine.randomizeCustomSim();
        if (next) { customSimSnapshot = next; syncCustomSimUI(); }
      });
    }
    if (btnCustomZoomIn) {
      btnCustomZoomIn.addEventListener('click', () => {
        SoccerGame.Sound.unlock();
        engine.stepCustomOrbitZoom(1);
      });
    }
    if (btnCustomZoomOut) {
      btnCustomZoomOut.addEventListener('click', () => {
        SoccerGame.Sound.unlock();
        engine.stepCustomOrbitZoom(-1);
      });
    }
    if (btnCustomCamReset) {
      btnCustomCamReset.addEventListener('click', () => {
        SoccerGame.Sound.unlock();
        engine.resetCustomOrbitCamera();
        if (customOrbitHint) customOrbitHint.classList.remove('faded');
      });
    }
    if (btnCustomTogglePanel) {
      btnCustomTogglePanel.addEventListener('click', () => {
        SoccerGame.Sound.unlock();
        if (!customSimPanel) return;
        const willHide = !customSimPanel.classList.contains('panel-hidden');
        customSimPanel.classList.toggle('panel-hidden', willHide);
        btnCustomTogglePanel.classList.toggle('active', willHide);
        engine.setCustomSimPanelHidden(willHide);
        SoccerGame.Sound.sfx('tactic');
      });
    }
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

    // ブラウザの自動再生ブロック時でも、画面のどこかへの初回操作で確実にタイトルBGMを解禁再生する
    const unlockEvents = ['pointerdown', 'touchstart', 'click', 'keydown'];
    const handleFirstUserUnlock = () => {
      SoccerGame.Sound.unlock();
      if (SoccerGame.Sound.isAudioRunning()) {
        unlockEvents.forEach((ev) => document.removeEventListener(ev, handleFirstUserUnlock, true));
      }
    };
    unlockEvents.forEach((ev) => document.addEventListener(ev, handleFirstUserUnlock, true));

    /** 試合開始・タイトル復帰時のオーバーレイ／HUD状態・各種タイマーのリセットを共通化 */
    function resetMatchOverlays() {
      hideBanner();
      if (commentaryTimeout) {
        clearTimeout(commentaryTimeout);
        commentaryTimeout = null;
      }
      if (homeGainFlashTimer) {
        clearTimeout(homeGainFlashTimer);
        homeGainFlashTimer = null;
      }
      if (awayGainPulseTimer) {
        clearTimeout(awayGainPulseTimer);
        awayGainPulseTimer = null;
      }
      if (commentaryBar) commentaryBar.classList.add('hidden');
      cutinOverlay.classList.add('hidden');
      if (howtoScreen) howtoScreen.classList.add('hidden');
      if (simOverlay) simOverlay.classList.add('hidden');
      if (simReplayBar) simReplayBar.classList.add('hidden');
      if (simCatchBar) simCatchBar.classList.add('hidden');
      if (spSimOverlay) spSimOverlay.classList.add('hidden');
      setSetPieceSimPrompt(false, '');
      if (customSimOverlay) customSimOverlay.classList.add('hidden');
      pauseScreen.classList.add('hidden');
      resultScreen.classList.add('hidden');
      replayHud.classList.add('hidden');
      halftimeOverlay.classList.add('hidden');
      pkPanel.classList.add('hidden');
      if (clockBoxEl) clockBoxEl.classList.remove('countdown-urgent', 'countdown-final');
      if (countdownVignette) countdownVignette.classList.add('hidden');
      if (countdownOverlay) countdownOverlay.classList.add('hidden');
      if (homeComebackBadge) homeComebackBadge.classList.add('hidden');
      if (passComboBadge) passComboBadge.classList.add('hidden');
      if (tensionGainLayer) tensionGainLayer.innerHTML = '';
      if (fxLayer) fxLayer.innerHTML = '';
      if (shootGaugeWrap) shootGaugeWrap.classList.remove('gain-flash', 'comeback-boost', 'comeback-strong');
      if (homeTensionTopWrap) homeTensionTopWrap.classList.remove('full', 'comeback-boost', 'gain-pulse');
      if (awayTensionWrap) awayTensionWrap.classList.remove('near-full', 'full', 'gain-pulse');
      lastCountdownDisplay = -1;
      lastCountdownPopVis = false;
      lastComebackLevel = -1;
      lastPassCombo = -1;
      hud.classList.remove('setpiece-sim-mode', 'pk-active', 'match-pk-active', 'replay-active', 'halftime-active', 'banner-showing', 'cutin-showing', 'catch-active');
    }

    function beginNewMatch() {
      SoccerGame.Sound.unlock();
      resetMatchOverlays();
      titleScreen.classList.add('hidden');
      hud.classList.remove('hidden');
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
      syncSfxButtons();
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
      resetMatchOverlays();
      if (playGuidePill) playGuidePill.classList.add('hidden');
      hud.classList.add('hidden');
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
       ミニマップ描画（静的ピッチ背景はオフスクリーンキャッシュで超軽量化）
       ===================================================================== */
    let minimapCounter = 0;
    const MINIMAP_PHASES = new Set(['playing', 'kickoffWait', 'freeKick', 'foulPause', 'outPause', 'cornerKick', 'goalKick', 'throwIn', 'cutin', 'specialClash', 'specialClashBreak', 'specialClashSave', 'pkAim', 'pkShot']);
    const minimapBgCanvas = document.createElement('canvas');
    minimapBgCanvas.width = minimapCanvas.width;
    minimapBgCanvas.height = minimapCanvas.height;
    (function renderStaticMinimapBg() {
      const bctx = minimapBgCanvas.getContext('2d');
      const W = minimapBgCanvas.width;
      const H = minimapBgCanvas.height;
      const P = SoccerGame.Config.PITCH;
      const pad = 8;

      bctx.fillStyle = '#15803d';
      bctx.fillRect(0, 0, W, H);

      bctx.strokeStyle = 'rgba(255,255,255,0.78)';
      bctx.lineWidth = 2.2;
      bctx.strokeRect(pad, pad, W - pad * 2, H - pad * 2);
      bctx.beginPath();
      bctx.moveTo(pad, H / 2);
      bctx.lineTo(W - pad, H / 2);
      bctx.stroke();
      bctx.beginPath();
      bctx.arc(W / 2, H / 2, 20, 0, Math.PI * 2);
      bctx.stroke();

      const pw = (P.penaltyW / P.width) * (W - pad * 2);
      const ph = (P.penaltyD / P.length) * (H - pad * 2);
      bctx.strokeRect((W - pw) / 2, pad, pw, ph);
      bctx.strokeRect((W - pw) / 2, H - pad - ph, pw, ph);

      const gw = (P.goalWidth / P.width) * (W - pad * 2) * 1.4;
      bctx.fillStyle = '#fde047';
      bctx.fillRect((W - gw) / 2, pad - 3, gw, 6);
    })();

    function drawMinimap() {
      if (!MINIMAP_PHASES.has(engine.phase)) return;
      const ctx = minimapCtx;
      const W = minimapCanvas.width;
      const H = minimapCanvas.height;
      const P = SoccerGame.Config.PITCH;
      const pad = 8;

      ctx.drawImage(minimapBgCanvas, 0, 0);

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
    syncSfxButtons();
    syncFullscreenButtons();
    SoccerGame.Sound.setBgm('title');
    SoccerGame.Sound.tryAutoStartBgm();

    /* =====================================================================
       メインアニメーションループ
       ===================================================================== */
    let lastTime = performance.now();
    function loop(now) {
      if (engine.disposed) return;
      requestAnimationFrame(loop);
      const dt = Math.max(0, Math.min(0.05, (now - lastTime) / 1000 || 0.016));
      lastTime = now;

      // バナー自動消去タイマー（ポーズ中・タブ非表示中は停止して再開後に残り時間ぶん表示）
      if (bannerTimeLeft > 0 && !engine.paused && !document.hidden) {
        bannerTimeLeft -= dt;
        if (bannerTimeLeft <= 0) {
          hideBanner();
        }
      }

      engine.update(dt);
      if (!engine.paused && ++minimapCounter % 3 === 0) {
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
