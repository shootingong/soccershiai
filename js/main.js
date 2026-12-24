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

    const awayTensionWrap = document.querySelector('.away-tension-wrap');
    const awayTensionFill = document.getElementById('away-tension-fill');
    const awayTensionPct = document.getElementById('away-tension-pct');

    const shootGaugeWrap = document.getElementById('shoot-gauge-wrap');
    const homeTensionRing = document.getElementById('home-tension-ring');
    const homeTensionPct = document.getElementById('home-tension-pct');
    const RING_CIRC = 2 * Math.PI * 53; // SVG円周ゲージ(r=53)の円周長

    const commentaryBar = document.getElementById('commentary-bar');
    const commentaryText = document.getElementById('commentary-text');

    const btnShoot = document.getElementById('btn-shoot');
    const btnShootIcon = document.getElementById('btn-shoot-icon');
    const btnShootLabel = document.getElementById('btn-shoot-label');
    const btnCatch = document.getElementById('btn-catch');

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
    const btnTitleFullscreen = document.getElementById('btn-title-fullscreen');
    const titleFsIconEnter = document.getElementById('title-fs-icon-enter');
    const titleFsIconExit = document.getElementById('title-fs-icon-exit');
    const btnStartMatch = document.getElementById('btn-start-match');
    const btnOpenSim = document.getElementById('btn-open-sim');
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
    const simShotBtns = document.querySelectorAll('.sim-shot-btn');

    let simDistMode = 'mid';
    let simClashMode = 'none';

    const howtoScreen = document.getElementById('howto-screen');
    const btnCloseHowto = document.getElementById('btn-close-howto');

    const pauseScreen = document.getElementById('pause-screen');
    const pauseStats = document.getElementById('pause-stats');
    const btnPauseBgm = document.getElementById('btn-pause-bgm');
    const btnPauseVoice = document.getElementById('btn-pause-voice');
    const btnResume = document.getElementById('btn-resume');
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

    function syncVoiceButtons() {
      const on = SoccerGame.Sound.isVoiceEnabled();
      if (btnPauseVoice) {
        btnPauseVoice.classList.toggle('active', on);
        btnPauseVoice.textContent = on ? 'ON' : 'OFF';
      }
    }

    function syncBgmButtons() {
      const on = SoccerGame.Sound.isBgmEnabled();
      if (btnPauseBgm) {
        btnPauseBgm.classList.toggle('active', on);
        btnPauseBgm.textContent = on ? 'ON' : 'OFF';
      }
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
      const isTop = (kind === 'clashTop' || kind === 'saveTop');
      bannerOverlay.classList.toggle('banner-top', isTop);
      if (kind === 'away') bannerBox.classList.add('away-goal');
      if (kind === 'info' || kind === 'clashTop') bannerBox.classList.add('info-banner');
      if (kind === 'yellow') bannerBox.classList.add('yellow-card');
      if (kind === 'red') bannerBox.classList.add('red-card');
      bannerOverlay.classList.remove('hidden');
      if (bannerTimeout) clearTimeout(bannerTimeout);
      if (durationSec) {
        bannerTimeout = setTimeout(() => {
          bannerOverlay.classList.add('hidden');
        }, durationSec * 1000);
      }
    }

    function hideBanner() {
      if (bannerTimeout) clearTimeout(bannerTimeout);
      bannerOverlay.classList.add('hidden');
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
      },
      onCutinHide() {
        cutinOverlay.classList.add('hidden');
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
      onHalftime(active, info) {
        hud.classList.toggle('halftime-active', active);
        halftimeOverlay.classList.toggle('hidden', !active);
        hudBottom.classList.toggle('hidden', active);
        minimapWrap.classList.toggle('hidden', active);
        if (active && info) {
          if (halftimeBadge && info.badge) halftimeBadge.textContent = info.badge;
          halftimeScore.textContent = `キミ ${info.homeScore} - ${info.awayScore} ライバル`;
          if (info.ready) {
            halftimeMsg.textContent = info.readyMsg || 'じゅんび OK！ ボタンを押してスタート！';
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

        const ht = Math.round(state.homeTension);
        const isPKAim = state.uiMode === 'pkAim';
        const isPKPeriod = state.periodLabel === 'PKせん';
        const isAttack = state.uiMode === 'attack' || state.uiMode === 'freeKickHome';
        const canShoot = isAttack || isPKAim;
        if (ht !== lastHomeTension || state.uiMode !== lastUiMode || state.force) {
          lastHomeTension = ht;
          const full = ht >= 100 && !isPKPeriod;
          if (homeTensionRing) {
            const offset = RING_CIRC * (1 - Math.max(0, Math.min(100, ht)) / 100);
            homeTensionRing.style.strokeDashoffset = offset.toFixed(2);
          }
          if (homeTensionPct) {
            homeTensionPct.textContent = full ? 'MAX!' : `${ht}%`;
          }
          if (shootGaugeWrap) {
            shootGaugeWrap.classList.toggle('special-ready', full && !isPKAim);
            shootGaugeWrap.classList.toggle('pk-mode', isPKPeriod);
          }
          btnShoot.classList.toggle('standby', !canShoot);
          if (isPKAim) {
            btnShootIcon.textContent = '⚽';
            btnShootLabel.textContent = 'PK';
            btnShoot.setAttribute('aria-label', 'PKシュート');
          } else if (full) {
            btnShootIcon.textContent = '🔥';
            btnShootLabel.textContent = 'ひっさつ';
            btnShoot.setAttribute('aria-label', 'ひっさつシュート');
          } else {
            btnShootIcon.textContent = '⚽';
            btnShootLabel.textContent = 'シュート';
            btnShoot.setAttribute('aria-label', 'シュート');
          }
        }

        const at = Math.round(state.awayTension);
        if (at !== lastAwayTension || state.force) {
          lastAwayTension = at;
          awayTensionFill.style.width = `${at}%`;
          awayTensionPct.textContent = `${at}%`;
          awayTensionWrap.classList.toggle('full', at >= 100);
        }

        // 操作モード別のボタン表示制御（丸型シュート／ひっさつボタンは常時表示、キャッチボタンのみ敵シュート時に表示）
        if (state.uiMode !== lastUiMode || state.force) {
          lastUiMode = state.uiMode;
          const isCatch = state.uiMode === 'catch';
          btnCatch.classList.toggle('hidden', !isCatch);
        }
      },
      onMatchEnd(res) {
        replayHud.classList.add('hidden');
        pkPanel.classList.add('hidden');
        resultTrophy.textContent = res.winner === 'home' ? '🏆' : '🥈';
        resultHeadline.textContent = res.winner === 'home' ? 'やったー！大しょうり！' : 'おしかった！ナイスファイト！';
        resultScore.textContent = `${res.homeScore} - ${res.awayScore}`;
        resultSubscore.textContent = res.byPK ? `（PKせん ${res.pkHome} - ${res.pkAway}）` : '';
        statShots.textContent = `${res.stats.shots.home} - ${res.stats.shots.away}`;
        statSpecials.textContent = `${res.stats.specials.home} - ${res.stats.specials.away}`;
        statSteals.textContent = `${res.stats.steals.home} - ${res.stats.steals.away}`;
        statSaves.textContent = `${res.stats.saves.home} - ${res.stats.saves.away}`;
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

    btnShoot.addEventListener('pointerdown', (e) => {
      e.preventDefault();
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

    if (btnFullscreen) btnFullscreen.addEventListener('click', toggleFullscreen);
    if (btnTitleFullscreen) btnTitleFullscreen.addEventListener('click', toggleFullscreen);
    document.addEventListener('fullscreenchange', () => {
      syncFullscreenButtons();
      engine.resize();
    });
    document.addEventListener('webkitfullscreenchange', () => {
      syncFullscreenButtons();
      engine.resize();
    });

    // あそびかたモーダルの開閉
    if (btnOpenHowto && howtoScreen) {
      btnOpenHowto.addEventListener('click', () => {
        SoccerGame.Sound.unlock();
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
      titleScreen.classList.add('hidden');
      if (howtoScreen) howtoScreen.classList.add('hidden');
      if (simOverlay) simOverlay.classList.add('hidden');
      if (simReplayBar) simReplayBar.classList.add('hidden');
      pauseScreen.classList.add('hidden');
      resultScreen.classList.add('hidden');
      replayHud.classList.add('hidden');
      halftimeOverlay.classList.add('hidden');
      pkPanel.classList.add('hidden');
      hud.classList.remove('hidden', 'pk-active', 'replay-active', 'halftime-active');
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
      pauseStats.textContent = `スコア：キミ ${engine.scores.home} - ${engine.scores.away} ライバル`;
      closeConfirmModal();
      pauseScreen.classList.remove('hidden');
    });

    btnResume.addEventListener('click', () => {
      closeConfirmModal();
      pauseScreen.classList.add('hidden');
      engine.setPaused(false);
    });

    function goTitle() {
      closeConfirmModal();
      if (howtoScreen) howtoScreen.classList.add('hidden');
      if (simOverlay) simOverlay.classList.add('hidden');
      if (simReplayBar) simReplayBar.classList.add('hidden');
      pauseScreen.classList.add('hidden');
      resultScreen.classList.add('hidden');
      halftimeOverlay.classList.add('hidden');
      hud.classList.add('hidden');
      hud.classList.remove('pk-active', 'replay-active', 'halftime-active');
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
    function drawMinimap() {
      if (engine.phase !== 'playing' && engine.phase !== 'kickoffWait' && engine.phase !== 'freeKick') return;
      const ctx = minimapCtx;
      const W = minimapCanvas.width;
      const H = minimapCanvas.height;
      const P = SoccerGame.Config.PITCH;

      ctx.fillStyle = '#16a34a';
      ctx.fillRect(0, 0, W, H);

      // 白線
      ctx.strokeStyle = 'rgba(255,255,255,0.7)';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(4, 4, W - 8, H - 8);
      ctx.beginPath();
      ctx.moveTo(4, H / 2);
      ctx.lineTo(W - 4, H / 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(W / 2, H / 2, 11, 0, Math.PI * 2);
      ctx.stroke();

      // ペナルティエリア
      const pw = (P.penaltyW / P.width) * (W - 8);
      const ph = (P.penaltyD / P.length) * (H - 8);
      ctx.strokeRect((W - pw) / 2, 4, pw, ph);
      ctx.strokeRect((W - pw) / 2, H - 4 - ph, pw, ph);

      const toX = (wx) => 4 + ((wx + P.halfW) / P.width) * (W - 8);
      const toY = (wz) => 4 + ((wz + P.halfL) / P.length) * (H - 8);

      // 未退場の選手のみミニマップへ描画
      for (const p of engine.players) {
        if (p.sentOff) continue;
        ctx.fillStyle = p.team === 'home' ? (p.isGK ? '#f97316' : '#38bdf8') : (p.isGK ? '#84cc16' : '#ef4444');
        ctx.beginPath();
        ctx.arc(toX(p.x), toY(p.z), p === engine.ballState.carrier ? 3.8 : 2.7, 0, Math.PI * 2);
        ctx.fill();
      }

      // ボール
      const bp = engine.ball.group.position;
      ctx.fillStyle = '#fde047';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(toX(bp.x), toY(bp.z), 3.6, 0, Math.PI * 2);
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
      const dt = Math.min(0.05, (now - lastTime) / 1000 || 0.016);
      lastTime = now;

      engine.update(dt);
      if (++minimapCounter % 3 === 0) {
        drawMinimap();
      }
    }

    // デバッグ・検証用ハンドル公開
    window.__SOCCER_MATCH__ = { engine, sound: SoccerGame.Sound };

    // 検証用URLパラメータ対応（通常プレイでは指定されないためデフォルト前後半3分動作に影響なし）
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
    if (params.get('mode') === 'pk') {
      beginNewMatch();
      engine._startPKShootout();
    } else if (params.get('mode') === 'special') {
      beginNewMatch();
      engine.tension.home = 100;
      const shotParam = params.get('shot');
      if (shotParam && SoccerGame.Config.SPECIAL_SHOT_BY_ID[shotParam]) {
        engine.forceSpecialShotId = shotParam;
      }
      if (params.get('noclash') === '1') {
        // 検証用：対決なしでフル軌道＆ネット破壊を確認
        engine.cfg.DEFENSE.specialCatchClashChance = 0;
      }
      engine.phase = 'playing';
      engine._emitHUD(true);
    } else if (params.get('mode') === 'special_away') {
      // 検証用：ライバル側の特定ひっさつ技を即時発動して軌道＆エフェクトを確認
      beginNewMatch();
      engine.tension.away = 100;
      const shotParam = params.get('shot');
      if (shotParam && SoccerGame.Config.SPECIAL_SHOT_BY_ID[shotParam]) {
        engine.forceSpecialShotId = shotParam;
      }
      if (params.get('noclash') === '1') {
        engine.cfg.DEFENSE.specialCatchClashChance = 0;
      }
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
    } else if (params.get('mode') === 'special_break') {
      // 検証用：ひっさつシュート → 100%キャッチブルブル対決 → 吹っ飛ばし＆ネット破壊ゴール
      beginNewMatch();
      engine.tension.home = 100;
      engine.forceSpecialClashMode = 'break';
      engine.phase = 'playing';
      engine._emitHUD(true);
    } else if (params.get('mode') === 'special_save') {
      // 検証用：ひっさつシュート → 100%キャッチブルブル対決 → 奇跡の完全キャッチ
      beginNewMatch();
      engine.tension.home = 100;
      engine.forceSpecialClashMode = 'save';
      engine.phase = 'playing';
      engine._emitHUD(true);
    } else if (params.get('mode') === 'freekick') {
      beginNewMatch();
      const st = engine.homePlayers.find(p => p.role === 'ST');
      const fkZ = parseFloat(params.get('fkz'));
      st.x = 4;
      st.z = isFinite(fkZ) ? fkZ : -10;
      engine._setupFreeKick(st);
    } else if (params.get('mode') === 'pafoul') {
      // 検証用：相手ペナルティエリア内ファウル発生 → 自動で試合中PKへ移行
      beginNewMatch();
      const st = engine.homePlayers.find(p => p.role === 'ST');
      const cb = engine.awayPlayers.find(p => p.role === 'LCB') || engine.awayPlayers[2];
      st.x = 3.5;
      st.z = -34.5;
      cb.x = 3.5;
      cb.z = -33.2;
      engine._handleRearSlideFoul(cb, st);
    } else if (params.get('mode') === 'matchpk_away') {
      // 検証用：自陣ペナルティエリア内ファウル → ライバルの試合中PK（南ゴール）
      beginNewMatch();
      const enemySt = engine.awayPlayers.find(p => p.role === 'ST');
      const homeCb = engine.homePlayers.find(p => p.role === 'LCB') || engine.homePlayers[2];
      enemySt.x = -2.5;
      enemySt.z = 35.0;
      homeCb.x = -2.5;
      homeCb.z = 33.8;
      engine._handleRearSlideFoul(homeCb, enemySt);
    } else if (params.get('mode') === 'halftime') {
      // 検証用：指定したハーフタイム演出セット（set=0..5、省略時はランダム）を即時表示
      beginNewMatch();
      const setParam = params.get('set');
      const forcedSet = setParam !== null ? parseInt(setParam, 10) : null;
      engine._startHalftimeBreak('secondHalf', isFinite(forcedSet) ? forcedSet : null);
    } else if (params.get('mode') === 'yellowcard') {
      // 検証用：イエローカード所持選手の表裏＆各表情を間近に確認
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

    requestAnimationFrame(loop);
  });
})(window);
