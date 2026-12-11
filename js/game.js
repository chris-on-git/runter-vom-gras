(function (global) {
  'use strict';

  const DrehGame = (global.DrehGame = global.DrehGame || {});
  const { clamp, storageGet, storageSet } = DrehGame.Utils;
  const Audio = DrehGame.Audio;
  const Levels = DrehGame.Levels;
  const Physics = DrehGame.Physics;
  const Renderer = DrehGame.Renderer;
  const Leaderboard = DrehGame.Leaderboard;

  const SAVE_KEY = 'drehschritt_progress_v1';

  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');
  const appShell = document.getElementById('app');

  // HUD & UI Elements
  const hudEl = document.getElementById('hud');
  const hudLevelName = document.getElementById('hud-level-name');
  const hudProgressWrap = document.getElementById('hud-progress-wrap');
  const hudProgressFill = document.getElementById('hud-progress-fill');
  const hudProgressText = document.getElementById('hud-progress-text');
  const hudGoalsWrap = document.getElementById('hud-goals-wrap');
  const hudGoalsText = document.getElementById('hud-goals-text');
  const hudEndlessWrap = document.getElementById('hud-endless-wrap');
  const hudScoreText = document.getElementById('hud-score-text');
  const hudBestText = document.getElementById('hud-best-text');
  const hudStepsText = document.getElementById('hud-steps-text');
  const controlHint = document.getElementById('control-hint');

  const overlayMenu = document.getElementById('overlay-menu');
  const overlayGameOver = document.getElementById('overlay-gameover');
  const overlayVictory = document.getElementById('overlay-victory');

  const btnHudSettings = document.getElementById('btn-hud-settings');
  const btnMenuSettings = document.getElementById('btn-menu-settings');
  const btnMute = document.getElementById('btn-mute');
  const btnMenuMute = document.getElementById('btn-menu-mute');
  const btnRetry = document.getElementById('btn-retry');
  const btnFailMenu = document.getElementById('btn-fail-menu');
  const btnNextLevel = document.getElementById('btn-next-level');
  const btnWinRetry = document.getElementById('btn-win-retry');
  const btnWinMenu = document.getElementById('btn-win-menu');

  const overlaySettings = document.getElementById('overlay-settings');
  const settingsContextBadge = document.getElementById('settings-context-badge');
  const settingsGameActions = document.getElementById('settings-game-actions');
  const btnSettingsX = document.getElementById('btn-settings-x');
  const btnSettingsResume = document.getElementById('btn-settings-resume');
  const btnSettingsRestart = document.getElementById('btn-settings-restart');
  const btnSettingsHome = document.getElementById('btn-settings-home');
  const settingsSpeedSection = document.getElementById('settings-speed-section');
  const sliderLevelSpeed = document.getElementById('slider-level-speed');
  const settingsSpeedVal = document.getElementById('settings-speed-val');
  const settingsMenuFooter = document.getElementById('settings-menu-footer');
  const btnSettingsClose = document.getElementById('btn-settings-close');

  const toggleDog = document.getElementById('toggle-dog');
  const toggleDogStrict = document.getElementById('toggle-dog-strict');
  const dogStrictRow = document.getElementById('dog-strict-row');

  const overlayLeaderboard = document.getElementById('overlay-leaderboard');
  const fullLbMeta = document.getElementById('full-lb-meta');
  const fullLbStatus = document.getElementById('full-lb-status');
  const btnCloseFullLb = document.getElementById('btn-close-full-lb');
  const btnFullLbTop = document.getElementById('btn-full-lb-top');
  const btnFullLbMe = document.getElementById('btn-full-lb-me');
  const btnFullLbPrev = document.getElementById('btn-full-lb-prev');
  const fullLbList = document.getElementById('full-lb-list');
  const btnFullLbNext = document.getElementById('btn-full-lb-next');

  const gameoverReasonEl = document.getElementById('gameover-reason');
  const failStatLabel = document.getElementById('fail-stat-label');
  const failStatVal = document.getElementById('fail-stat-val');
  const failStepsVal = document.getElementById('fail-steps-val');

  const victorySubEl = document.getElementById('victory-sub');
  const winStepsVal = document.getElementById('win-steps-val');
  const winTimeVal = document.getElementById('win-time-val');
  const menuEndlessBest = document.getElementById('menu-endless-best');
  const menuMainView = document.getElementById('menu-main-view');
  const menuLevelsView = document.getElementById('menu-levels-view');
  const btnPlayEndless = document.getElementById('btn-play-endless');
  const btnOpenLevels = document.getElementById('btn-open-levels');
  const btnCloseLevels = document.getElementById('btn-close-levels');
  const menuNameInput = document.getElementById('menu-name-input');
  const menuLbPanel = document.getElementById('menu-lb-panel');
  const btnOpenFullLbMenu = document.getElementById('btn-open-full-lb-menu');
  const menuLbStatus = document.getElementById('menu-lb-status');
  const menuLbList = document.getElementById('menu-lb-list');

  const failStatsGrid = document.getElementById('fail-stats-grid');
  const failBestBox = document.getElementById('fail-best-box');
  const failBestVal = document.getElementById('fail-best-val');
  const failRankBanner = document.getElementById('fail-rank-banner');
  const gameoverNamePrompt = document.getElementById('gameover-name-prompt');
  const gameoverNameInput = document.getElementById('gameover-name-input');
  const btnSaveScore = document.getElementById('btn-save-score');
  const gameoverSyncMsg = document.getElementById('gameover-sync-msg');
  const gameoverLbPanel = document.getElementById('gameover-lb-panel');
  const gameoverLbStatus = document.getElementById('gameover-lb-status');
  const gameoverLbList = document.getElementById('gameover-lb-list');

  // Persistent save data
  const saveData = Object.assign(
    {
      completed: {},
      endlessBest: 0,
      playerName: '',
      dogEnabled: false,
      dogStrict: false,
      levelSpeed: 100
    },
    storageGet(SAVE_KEY, {})
  );
  saveData.levelSpeed = clamp(Math.round(Number(saveData.levelSpeed) || 100), 60, 140);

  let viewW = 800;
  let viewH = 600;
  let dpr = 1;

  let activeMode = 'endless'; // 'endless' or 0..3
  let screenMode = 'menu'; // 'menu' | 'playing' | 'paused' | 'gameover' | 'victory'
  let menuLevelsOpen = false;
  let settingsOpen = false;
  let fullLbOpen = false;
  let gameState = null;
  let gameOverShownAt = 0;
  let pendingScoreRun = null;
  let lastRunResult = null;
  let fullLbWindow = { offset: 0, limit: 50, total: 0 };
  let shakeTime = 0;
  let lastFrameMs = performance.now();

  const camera = {
    x: 0,
    y: 0,
    scale: 1
  };

  function persistSave() {
    storageSet(SAVE_KEY, saveData);
  }

  function isEditableTarget(el) {
    if (!el) return false;
    const tag = el.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || Boolean(el.isContentEditable);
  }

  function syncPlayerNameInputs(val) {
    if (menuNameInput && menuNameInput.value !== val) {
      menuNameInput.value = val;
    }
    if (gameoverNameInput && gameoverNameInput.value !== val) {
      gameoverNameInput.value = val;
    }
  }

  function refreshLeaderboardViews(highlightScore) {
    const opts = {
      localBest: saveData.endlessBest,
      highlightName: saveData.playerName,
      highlightScore
    };
    Leaderboard.renderList(menuLbList, menuLbStatus, opts);
    Leaderboard.renderList(gameoverLbList, gameoverLbStatus, opts);
  }

  function loadLeaderboard() {
    refreshLeaderboardViews();
    Leaderboard.fetchTopScores().then(function () {
      refreshLeaderboardViews(
        screenMode === 'gameover' && gameState && gameState.level.isEndless
          ? gameState.scoreMeters
          : undefined
      );
      if (screenMode === 'gameover' && gameState && gameState.level.isEndless) {
        updateGameOverGapBanner(gameState.scoreMeters, saveData.endlessBest);
      }
    });
  }

  function updateGameOverGapBanner(score, localBest) {
    if (!failRankBanner) return;
    const gap = Leaderboard.computeNextRankGap(score, localBest);
    if (!gap || !gap.text) {
      failRankBanner.classList.add('hidden');
      return;
    }
    failRankBanner.textContent = gap.text;
    failRankBanner.classList.toggle('rank-banner-gold', gap.highlight === 'gold');
    failRankBanner.classList.remove('hidden');
  }

  function setMenuLevelsView(open) {
    menuLevelsOpen = Boolean(open);
    menuMainView.classList.toggle('hidden', menuLevelsOpen);
    menuLevelsView.classList.toggle('hidden', !menuLevelsOpen);
  }

  function syncMuteUI() {
    const muted = Audio.isMuted();
    [btnMute, btnMenuMute].forEach(function (btn) {
      btn.setAttribute('aria-pressed', String(muted));
      btn.setAttribute('aria-label', muted ? 'Ton einschalten' : 'Ton stummschalten');
    });

    const onIcon = document.getElementById('icon-sound-on');
    const offIcon = document.getElementById('icon-sound-off');
    if (onIcon && offIcon) {
      onIcon.classList.toggle('hidden', muted);
      offIcon.classList.toggle('hidden', !muted);
    }
    const menuOn = btnMenuMute.querySelector('.sound-on-svg');
    const menuOff = btnMenuMute.querySelector('.sound-off-svg');
    if (menuOn && menuOff) {
      menuOn.classList.toggle('hidden', muted);
      menuOff.classList.toggle('hidden', !muted);
    }
  }

  function getLevelSpeedMultiplier(level) {
    if (!level || level.isEndless) return 1;
    return clamp((Number(saveData.levelSpeed) || 100) / 100, 0.6, 1.4);
  }

  function syncSettingsUI() {
    const inGame = screenMode === 'paused' || screenMode === 'playing';
    const isLevelsContext = inGame
      ? Boolean(gameState && gameState.level && !gameState.level.isEndless)
      : Boolean(menuLevelsOpen);

    if (inGame && gameState && gameState.level) {
      settingsContextBadge.textContent = gameState.level.name;
    } else if (menuLevelsOpen) {
      settingsContextBadge.textContent = 'Level-Modus';
    } else {
      settingsContextBadge.textContent = 'Startmenü';
    }

    settingsGameActions.classList.toggle('hidden', !inGame);
    settingsMenuFooter.classList.toggle('hidden', inGame);
    settingsSpeedSection.classList.toggle('hidden', !isLevelsContext);

    const speedPct = clamp(Math.round(Number(saveData.levelSpeed) || 100), 60, 140);
    sliderLevelSpeed.value = String(speedPct);
    settingsSpeedVal.textContent = speedPct + '%';

    toggleDog.checked = Boolean(saveData.dogEnabled);
    toggleDogStrict.checked = Boolean(saveData.dogStrict);
    dogStrictRow.classList.toggle('hidden', !saveData.dogEnabled);
  }

  function openSettings() {
    if (screenMode === 'playing') {
      screenMode = 'paused';
    }
    settingsOpen = true;
    syncSettingsUI();
    overlaySettings.classList.remove('hidden');
  }

  function closeSettings() {
    if (!settingsOpen) return;
    settingsOpen = false;
    overlaySettings.classList.add('hidden');
    if (screenMode === 'paused') {
      screenMode = 'playing';
      lastFrameMs = performance.now();
    }
  }

  function loadFullLeaderboardWindow(params, shouldScrollToRun) {
    fullLbList.textContent = '';
    const loadingLi = document.createElement('li');
    loadingLi.className = 'lb-empty';
    loadingLi.textContent = 'Globale Bestenliste wird geladen…';
    fullLbList.appendChild(loadingLi);
    fullLbMeta.textContent = 'Lädt Einträge…';
    btnFullLbPrev.classList.add('hidden');
    btnFullLbNext.classList.add('hidden');

    Leaderboard.fetchLeaderboardWindow(params).then(function (win) {
      if (!fullLbOpen) return;
      fullLbWindow = {
        offset: win.offset || 0,
        limit: win.limit || 50,
        total: win.total || 0
      };

      const targetScore =
        lastRunResult && Number.isInteger(lastRunResult.score) ? lastRunResult.score : null;
      const scrollEl = Leaderboard.renderFullList(fullLbList, fullLbStatus, fullLbMeta, win, {
        targetScore,
        playerName: saveData.playerName
      });

      const hasPrev = win.ok && fullLbWindow.offset > 0;
      const hasNext =
        win.ok && fullLbWindow.offset + (win.scores ? win.scores.length : 0) < fullLbWindow.total;
      btnFullLbPrev.classList.toggle('hidden', !hasPrev);
      btnFullLbNext.classList.toggle('hidden', !hasNext);

      if (scrollEl && shouldScrollToRun) {
        global.requestAnimationFrame(function () {
          scrollEl.scrollIntoView({ block: 'center' });
        });
      } else if (!shouldScrollToRun) {
        fullLbList.scrollTop = 0;
      }
    });
  }

  function openFullLeaderboard(focusRun) {
    fullLbOpen = true;
    overlayLeaderboard.classList.remove('hidden');
    const canJumpToRun = Boolean(lastRunResult);
    btnFullLbMe.classList.toggle('hidden', !canJumpToRun);

    if (focusRun && canJumpToRun) {
      loadFullLeaderboardWindow(
        {
          limit: 50,
          aroundId: lastRunResult.entryId || undefined,
          aroundScore: lastRunResult.score
        },
        true
      );
    } else {
      loadFullLeaderboardWindow({ limit: 50, offset: 0 }, false);
    }
  }

  function closeFullLeaderboard() {
    if (!fullLbOpen) return;
    fullLbOpen = false;
    overlayLeaderboard.classList.add('hidden');
  }

  function syncMenuUI() {
    for (let i = 0; i < Levels.COUNT; i++) {
      const badge = document.getElementById('status-lvl-' + i);
      if (badge) {
        badge.textContent = saveData.completed[i] ? '✓' : '▶';
      }
    }
    menuEndlessBest.textContent = 'Rekord: ' + saveData.endlessBest + ' m';
    syncPlayerNameInputs(saveData.playerName || '');

    toggleDog.checked = Boolean(saveData.dogEnabled);
    toggleDogStrict.checked = Boolean(saveData.dogStrict);
    dogStrictRow.classList.toggle('hidden', !saveData.dogEnabled);
    refreshLeaderboardViews();
  }

  function updateCameraScale() {
    const minDim = Math.min(viewW, viewH);
    camera.scale = clamp(minDim / 540, 0.65, 1.18);
  }

  function resizeCanvas() {
    const rect = appShell.getBoundingClientRect();
    viewW = Math.max(1, rect.width);
    viewH = Math.max(1, rect.height);
    dpr = Math.min(global.devicePixelRatio || 1, 2.5);

    canvas.width = Math.round(viewW * dpr);
    canvas.height = Math.round(viewH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    updateCameraScale();
  }

  function initPreviewWorld() {
    const previewLevel = Levels.createLevel('endless');
    gameState = Physics.createGameState(previewLevel, {
      dogEnabled: saveData.dogEnabled,
      dogStrict: false,
      levelSpeedMultiplier: 1
    });
    camera.x = previewLevel.start.x + 80;
    camera.y = previewLevel.start.y;
  }

  function startMode(mode) {
    activeMode = mode;
    pendingScoreRun = null;
    lastRunResult = null;
    settingsOpen = false;
    fullLbOpen = false;
    overlaySettings.classList.add('hidden');
    overlayLeaderboard.classList.add('hidden');

    const level = Levels.createLevel(mode);
    gameState = Physics.createGameState(level, {
      dogEnabled: saveData.dogEnabled,
      dogStrict: saveData.dogStrict,
      levelSpeedMultiplier: getLevelSpeedMultiplier(level)
    });

    camera.x = gameState.player.bodyPos.x + 55;
    camera.y = gameState.player.bodyPos.y;
    shakeTime = 0;

    screenMode = 'playing';
    overlayMenu.classList.add('hidden');
    overlayGameOver.classList.add('hidden');
    overlayVictory.classList.add('hidden');
    hudEl.classList.remove('hidden');

    hudLevelName.textContent = level.name;
    const isEndless = level.isEndless;
    hudProgressWrap.classList.toggle('hidden', isEndless);
    hudEndlessWrap.classList.toggle('hidden', !isEndless);
    hudGoalsWrap.classList.toggle('hidden', gameState.goalsTotal === 0);

    controlHint.classList.remove('hidden');
    updateHud();
  }

  function showMenu() {
    screenMode = 'menu';
    pendingScoreRun = null;
    settingsOpen = false;
    fullLbOpen = false;
    setMenuLevelsView(false);
    hudEl.classList.add('hidden');
    controlHint.classList.add('hidden');
    overlaySettings.classList.add('hidden');
    overlayLeaderboard.classList.add('hidden');
    overlayGameOver.classList.add('hidden');
    overlayVictory.classList.add('hidden');
    overlayMenu.classList.remove('hidden');
    syncMenuUI();
    initPreviewWorld();
    loadLeaderboard();
  }

  function handleFailImpact(failInfo) {
    Audio.playFail();
    if (failInfo && failInfo.isLawnViolation) {
      Audio.playWhistle();
    }
    if (gameState && gameState.dog.enabled && failInfo && failInfo.who === 'dog') {
      Audio.playDogYip();
    }
    shakeTime = 0.25;
    controlHint.classList.add('hidden');
  }

  function submitRunScore(rawName, score, durationMs) {
    const check = Leaderboard.validateName(rawName);
    if (!check.ok) {
      gameoverSyncMsg.textContent = check.error;
      gameoverSyncMsg.classList.remove('hidden');
      return;
    }

    saveData.playerName = check.cleanName;
    persistSave();
    syncPlayerNameInputs(check.cleanName);

    gameoverNamePrompt.classList.add('hidden');
    gameoverSyncMsg.textContent = 'Bestenliste wird aktualisiert…';
    gameoverSyncMsg.classList.remove('hidden');

    Leaderboard.submitScore(check.cleanName, score, durationMs).then(function (res) {
      if (res.ok && res.entry && res.entry.id && lastRunResult) {
        lastRunResult.entryId = res.entry.id;
      }
      if (screenMode !== 'gameover') return;
      if (res.ok) {
        if (pendingScoreRun) {
          pendingScoreRun.submitted = true;
        }
        gameoverSyncMsg.textContent = res.rank
          ? '✓ Global gespeichert – aktueller Rang #' + res.rank + '!'
          : '✓ In der globalen Bestenliste gespeichert!';
        refreshLeaderboardViews(score);
        updateGameOverGapBanner(score, saveData.endlessBest);
      } else if (res.offline) {
        gameoverSyncMsg.textContent = 'Rekord lokal gespeichert (Global-API offline).';
        refreshLeaderboardViews(score);
      } else {
        gameoverSyncMsg.textContent = res.error || 'Konnte nicht gespeichert werden.';
        gameoverNamePrompt.classList.remove('hidden');
      }
    });
  }

  function showGameOver(failInfo) {
    screenMode = 'gameover';
    gameOverShownAt = performance.now();

    const isEndless = Boolean(gameState.level.isEndless);
    const score = gameState.scoreMeters;
    const durationMs = Math.max(1, Math.round(gameState.elapsed * 1000));
    const prevBest = saveData.endlessBest;

    lastRunResult = isEndless ? { score, entryId: null } : null;

    if (isEndless && score > saveData.endlessBest) {
      saveData.endlessBest = score;
      persistSave();
    }

    gameoverReasonEl.textContent = (failInfo && failInfo.reason) || 'Runter vom Gras!';
    failStepsVal.textContent = String(gameState.steps);

    gameoverNamePrompt.classList.add('hidden');
    gameoverSyncMsg.classList.add('hidden');
    gameoverLbPanel.classList.toggle('hidden', !isEndless);

    if (isEndless) {
      failStatsGrid.classList.add('result-stats-3');
      failBestBox.classList.remove('hidden');
      failStatLabel.textContent = 'Distanz';
      failStatVal.textContent = score + ' m';
      failBestVal.textContent = saveData.endlessBest + ' m';

      updateGameOverGapBanner(score, prevBest);
      refreshLeaderboardViews(score);

      const qualifies = Leaderboard.qualifiesForSubmit(score, prevBest);
      if (qualifies) {
        const nameCheck = Leaderboard.validateName(saveData.playerName);
        if (nameCheck.ok) {
          submitRunScore(nameCheck.cleanName, score, durationMs);
        } else {
          pendingScoreRun = { score, durationMs, submitted: false };
          syncPlayerNameInputs(saveData.playerName || '');
          gameoverNamePrompt.classList.remove('hidden');
          gameoverSyncMsg.textContent = 'Stark! Namen eingeben (3–12 Zeichen) für die Bestenliste:';
          gameoverSyncMsg.classList.remove('hidden');
        }
      } else {
        Leaderboard.fetchTopScores().then(function () {
          if (screenMode !== 'gameover') return;
          refreshLeaderboardViews(score);
          updateGameOverGapBanner(score, saveData.endlessBest);
        });
      }
    } else {
      failStatsGrid.classList.remove('result-stats-3');
      failBestBox.classList.add('hidden');
      failRankBanner.classList.add('hidden');
      failStatLabel.textContent = 'Fortschritt';
      failStatVal.textContent = Math.round(gameState.progress * 100) + '%';
    }

    overlayGameOver.classList.remove('hidden');
  }

  function showVictory() {
    screenMode = 'victory';
    Audio.playWin();
    controlHint.classList.add('hidden');

    if (typeof activeMode === 'number') {
      saveData.completed[activeMode] = true;
      persistSave();
    }

    winStepsVal.textContent = String(gameState.steps);
    winTimeVal.textContent = gameState.elapsed.toFixed(1) + ' s';

    const hasNext = typeof activeMode === 'number' && activeMode + 1 < Levels.COUNT;
    btnNextLevel.classList.toggle('hidden', !hasNext);
    victorySubEl.textContent = hasNext
      ? 'Mmh, Erdbeermarmeladebrot mit Honig! Bereit für das nächste Level?'
      : 'Alle 4 Level gemeistert! Lust auf die Endlos-Wiese?';

    overlayVictory.classList.remove('hidden');
  }

  function updateHud() {
    if (!gameState) return;
    hudStepsText.textContent = String(gameState.steps);

    if (gameState.level.isEndless) {
      const best = Math.max(saveData.endlessBest, gameState.scoreMeters);
      hudScoreText.textContent = gameState.scoreMeters + ' m';
      hudBestText.textContent = 'Rekord: ' + best + ' m';
    } else {
      const pct = Math.round(gameState.progress * 100);
      hudProgressFill.style.width = pct + '%';
      hudProgressText.textContent = pct + '%';
    }

    if (gameState.goalsTotal > 0) {
      hudGoalsText.textContent = gameState.goalsScored + ' / ' + gameState.goalsTotal;
    }

    if (gameState.steps >= 2) {
      controlHint.classList.add('hidden');
    }
  }

  function performStepAction() {
    if (screenMode !== 'playing' || !gameState) return;
    Audio.unlock();
    if (Physics.switchPivot(gameState)) {
      Audio.playStep(gameState.player.isLeftPivot);
      if (gameState.dog.enabled && gameState.steps % 9 === 0) {
        Audio.playDogYip();
      }
      updateHud();
    }
  }

  // --- Input Wiring ---
  canvas.addEventListener('pointerdown', function (e) {
    if (e.isPrimary === false) return;
    if (e.button !== undefined && e.button !== 0) return;
    e.preventDefault();
    Audio.unlock();
    if (screenMode === 'playing') {
      performStepAction();
    }
  });

  // Tap anywhere on Game Over overlay (except interactive controls/inputs) for instant restart
  overlayGameOver.addEventListener('pointerdown', function (e) {
    if (screenMode !== 'gameover' || settingsOpen || fullLbOpen) return;
    if (
      e.target.closest('#btn-fail-menu') ||
      e.target.closest('#gameover-name-prompt') ||
      e.target.closest('#gameover-lb-panel')
    ) {
      return;
    }
    if (performance.now() - gameOverShownAt < 140) return;
    e.preventDefault();
    Audio.unlock();
    Audio.playClick();
    startMode(activeMode);
  });

  global.addEventListener('keydown', function (e) {
    if (isEditableTarget(e.target)) {
      if (e.code === 'Escape') {
        e.target.blur();
      }
      return;
    }

    if (fullLbOpen) {
      if (e.code === 'Escape') {
        closeFullLeaderboard();
      }
      return;
    }

    if (settingsOpen) {
      if (e.code === 'Escape') {
        closeSettings();
      }
      return;
    }

    if (e.code === 'Space') {
      if (screenMode === 'playing') {
        e.preventDefault();
        if (!e.repeat) {
          performStepAction();
        }
      } else if (screenMode === 'menu') {
        if (!menuLevelsOpen && !e.target.closest('button, label, input')) {
          e.preventDefault();
          if (!e.repeat) {
            Audio.unlock();
            Audio.playClick();
            startMode('endless');
          }
        }
      } else if (screenMode === 'gameover') {
        e.preventDefault();
        if (!e.repeat && performance.now() - gameOverShownAt >= 140) {
          Audio.unlock();
          Audio.playClick();
          startMode(activeMode);
        }
      } else if (screenMode === 'victory') {
        e.preventDefault();
        if (!e.repeat) {
          Audio.unlock();
          Audio.playClick();
          if (typeof activeMode === 'number' && activeMode + 1 < Levels.COUNT) {
            startMode(activeMode + 1);
          } else {
            startMode(activeMode);
          }
        }
      }
    } else if (e.code === 'Escape' || e.code === 'KeyP') {
      if (screenMode === 'playing') {
        openSettings();
      } else if (e.code === 'Escape') {
        if (screenMode === 'menu' && menuLevelsOpen) {
          setMenuLevelsView(false);
        } else if (screenMode !== 'menu') {
          showMenu();
        }
      }
    }
  });

  // Start Screen & Sub-navigation Events
  btnPlayEndless.addEventListener('click', function () {
    Audio.unlock();
    Audio.playClick();
    startMode('endless');
  });

  btnOpenLevels.addEventListener('click', function () {
    Audio.unlock();
    Audio.playClick();
    setMenuLevelsView(true);
  });

  btnCloseLevels.addEventListener('click', function () {
    Audio.playClick();
    setMenuLevelsView(false);
  });

  function handleNameInputChange(e) {
    saveData.playerName = e.target.value;
    persistSave();
    syncPlayerNameInputs(saveData.playerName);
  }

  function handleNameInputBlur(e) {
    const clean = Leaderboard.sanitizeName(e.target.value);
    saveData.playerName = clean;
    persistSave();
    syncPlayerNameInputs(clean);
  }

  menuNameInput.addEventListener('input', handleNameInputChange);
  menuNameInput.addEventListener('blur', handleNameInputBlur);
  gameoverNameInput.addEventListener('input', handleNameInputChange);
  gameoverNameInput.addEventListener('blur', handleNameInputBlur);

  gameoverNameInput.addEventListener('keydown', function (e) {
    if (e.code === 'Enter' && pendingScoreRun && !pendingScoreRun.submitted) {
      e.preventDefault();
      submitRunScore(gameoverNameInput.value, pendingScoreRun.score, pendingScoreRun.durationMs);
    }
  });

  btnSaveScore.addEventListener('click', function (e) {
    e.stopPropagation();
    Audio.unlock();
    Audio.playClick();
    if (pendingScoreRun && !pendingScoreRun.submitted) {
      submitRunScore(gameoverNameInput.value, pendingScoreRun.score, pendingScoreRun.durationMs);
    }
  });

  // Menu & HUD Button Events
  document.querySelectorAll('.level-btn').forEach(function (btn) {
    btn.addEventListener('click', function () {
      Audio.unlock();
      Audio.playClick();
      const modeAttr = btn.getAttribute('data-mode');
      if (modeAttr === 'endless') {
        startMode('endless');
      } else {
        startMode(Number(btn.getAttribute('data-level')) || 0);
      }
    });
  });

  toggleDog.addEventListener('change', function () {
    Audio.unlock();
    Audio.playClick();
    saveData.dogEnabled = toggleDog.checked;
    persistSave();
    dogStrictRow.classList.toggle('hidden', !saveData.dogEnabled);
    if (screenMode === 'menu') {
      initPreviewWorld();
    } else if (gameState) {
      Physics.setDogOptions(gameState, saveData.dogEnabled, saveData.dogStrict);
    }
  });

  toggleDogStrict.addEventListener('change', function () {
    Audio.unlock();
    Audio.playClick();
    saveData.dogStrict = toggleDogStrict.checked;
    persistSave();
    if (gameState && screenMode !== 'menu') {
      Physics.setDogOptions(gameState, saveData.dogEnabled, saveData.dogStrict);
    }
  });

  sliderLevelSpeed.addEventListener('input', function () {
    const val = clamp(Math.round(Number(sliderLevelSpeed.value) || 100), 60, 140);
    saveData.levelSpeed = val;
    settingsSpeedVal.textContent = val + '%';
    persistSave();
    if (gameState && gameState.level && !gameState.level.isEndless) {
      Physics.setLevelSpeedMultiplier(gameState, val / 100);
    }
  });

  btnMute.addEventListener('click', function () {
    Audio.toggleMute();
    syncMuteUI();
  });

  btnMenuMute.addEventListener('click', function () {
    Audio.toggleMute();
    syncMuteUI();
  });

  btnHudSettings.addEventListener('click', function () {
    Audio.unlock();
    Audio.playClick();
    openSettings();
  });

  btnMenuSettings.addEventListener('click', function () {
    Audio.unlock();
    Audio.playClick();
    openSettings();
  });

  btnSettingsX.addEventListener('click', function () {
    Audio.playClick();
    closeSettings();
  });

  btnSettingsClose.addEventListener('click', function () {
    Audio.playClick();
    closeSettings();
  });

  btnSettingsResume.addEventListener('click', function () {
    Audio.unlock();
    Audio.playClick();
    closeSettings();
  });

  btnSettingsRestart.addEventListener('click', function () {
    Audio.unlock();
    Audio.playClick();
    startMode(activeMode);
  });

  btnSettingsHome.addEventListener('click', function () {
    Audio.playClick();
    showMenu();
  });

  overlaySettings.addEventListener('click', function (e) {
    if (e.target === overlaySettings) {
      closeSettings();
    }
  });

  menuLbPanel.addEventListener('click', function (e) {
    if (e.target.closest('input, label') && !e.target.closest('#btn-open-full-lb-menu')) {
      return;
    }
    Audio.unlock();
    Audio.playClick();
    openFullLeaderboard(Boolean(lastRunResult));
  });

  btnOpenFullLbMenu.addEventListener('click', function (e) {
    e.stopPropagation();
    Audio.unlock();
    Audio.playClick();
    openFullLeaderboard(Boolean(lastRunResult));
  });

  gameoverLbPanel.addEventListener('click', function () {
    Audio.unlock();
    Audio.playClick();
    openFullLeaderboard(true);
  });

  gameoverLbPanel.addEventListener('keydown', function (e) {
    if (e.code === 'Enter' || e.code === 'Space') {
      e.preventDefault();
      Audio.unlock();
      Audio.playClick();
      openFullLeaderboard(true);
    }
  });

  btnCloseFullLb.addEventListener('click', function () {
    Audio.playClick();
    closeFullLeaderboard();
  });

  overlayLeaderboard.addEventListener('click', function (e) {
    if (e.target === overlayLeaderboard) {
      closeFullLeaderboard();
    }
  });

  btnFullLbTop.addEventListener('click', function () {
    Audio.playClick();
    loadFullLeaderboardWindow({ limit: 50, offset: 0 }, false);
  });

  btnFullLbMe.addEventListener('click', function () {
    if (!lastRunResult) return;
    Audio.playClick();
    loadFullLeaderboardWindow(
      {
        limit: 50,
        aroundId: lastRunResult.entryId || undefined,
        aroundScore: lastRunResult.score
      },
      true
    );
  });

  btnFullLbPrev.addEventListener('click', function () {
    Audio.playClick();
    const prevOffset = Math.max(0, fullLbWindow.offset - fullLbWindow.limit);
    loadFullLeaderboardWindow({ limit: fullLbWindow.limit, offset: prevOffset }, false);
  });

  btnFullLbNext.addEventListener('click', function () {
    Audio.playClick();
    const nextOffset = fullLbWindow.offset + fullLbWindow.limit;
    loadFullLeaderboardWindow({ limit: fullLbWindow.limit, offset: nextOffset }, false);
  });

  btnRetry.addEventListener('click', function (e) {
    e.stopPropagation();
    Audio.unlock();
    Audio.playClick();
    startMode(activeMode);
  });

  btnFailMenu.addEventListener('click', function (e) {
    e.stopPropagation();
    Audio.playClick();
    showMenu();
  });

  btnNextLevel.addEventListener('click', function () {
    Audio.unlock();
    Audio.playClick();
    if (typeof activeMode === 'number' && activeMode + 1 < Levels.COUNT) {
      startMode(activeMode + 1);
    }
  });

  btnWinRetry.addEventListener('click', function () {
    Audio.unlock();
    Audio.playClick();
    startMode(activeMode);
  });

  btnWinMenu.addEventListener('click', function () {
    Audio.playClick();
    showMenu();
  });

  // --- Main Loop ---
  function tick(nowMs) {
    const rawDt = (nowMs - lastFrameMs) / 1000;
    lastFrameMs = nowMs;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    if (gameState) {
      if (screenMode === 'menu') {
        // Gentle idle rotation on menu background preview
        const p = gameState.player;
        gameState.elapsed += dt;
        p.angle += 1.9 * p.direction * dt;
        p.swingFoot.x = p.pivotFoot.x + Math.cos(p.angle) * p.strideRadius;
        p.swingFoot.y = p.pivotFoot.y + Math.sin(p.angle) * p.strideRadius;
        p.bodyPos.x = (p.pivotFoot.x + p.swingFoot.x) * 0.5;
        p.bodyPos.y = (p.pivotFoot.y + p.swingFoot.y) * 0.5;
      } else if (screenMode !== 'paused') {
        Physics.stepPhysics(gameState, dt, {
          onFail: handleFailImpact,
          onGameOver: showGameOver,
          onVictory: showVictory,
          onKick: Audio.playKick,
          onGoalScored: function () {
            Audio.playGoal();
            updateHud();
          }
        });

        if (gameState.level.isEndless && gameState.status === 'playing') {
          Levels.extendEndlessLevel(gameState.level, gameState.player.bodyPos.x + 2000);
          Levels.pruneEndlessLevel(gameState.level, camera.x - 1800);
        }

        if (screenMode === 'playing') {
          updateHud();
        }

        // Smooth camera follow with subtle look-ahead
        const p = gameState.player;
        const lookAhead = 46;
        const targetX = p.bodyPos.x + Math.cos(p.lookAngle) * lookAhead;
        const targetY = p.bodyPos.y + Math.sin(p.lookAngle) * lookAhead;
        const followFactor = 1 - Math.exp(-7.5 * dt);
        camera.x += (targetX - camera.x) * followFactor;
        camera.y += (targetY - camera.y) * followFactor;
      }
    }

    // Apply brief impact shake on fail
    let renderCam = camera;
    if (shakeTime > 0) {
      shakeTime = Math.max(0, shakeTime - dt);
      const mag = (shakeTime / 0.25) * 9;
      renderCam = {
        x: camera.x + (Math.random() - 0.5) * mag * 2,
        y: camera.y + (Math.random() - 0.5) * mag * 2,
        scale: camera.scale
      };
    }

    Renderer.renderScene(ctx, viewW, viewH, gameState, renderCam, nowMs);
    global.requestAnimationFrame(tick);
  }

  // Initialize
  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(resizeCanvas);
    ro.observe(appShell);
  }
  global.addEventListener('resize', resizeCanvas);

  resizeCanvas();
  syncMuteUI();
  syncMenuUI();
  initPreviewWorld();
  loadLeaderboard();
  global.requestAnimationFrame(tick);
})(window);
