// tslint:disable
/* eslint-disable */
import {Home, Play, RotateCw, Trophy, Volume2, VolumeX} from 'lucide-react';
import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  getConfig,
  SATCHEL_SLOTS,
  SECTORS,
  THEME,
  TOTAL_LEVELS,
} from './constants';
import {Game} from './Game';
import {createInitialInputSnapshot, type InputSnapshot} from './input';
import {
  createTouchState,
  FloatingStick,
  TapButton,
  useTouchMode,
  useTouchReset,
} from './TouchControls';
import type {GameBridge, HudSnapshot} from './types';
import BackgroundMusic from './utils/BackgroundMusic';
import {
  gameAudio,
  type GameState,
  MenuOverlay,
} from './utils/helper';
import {
  usePlayground,
  usePlaygroundGameLifecycle,
  usePlaygroundResume,
} from './utils/usePlayground';

const INITIAL_HUD: HudSnapshot = {
  health: 100,
  maxHealth: 100,
  sunstoneCharged: 0,
  sunstoneRequired: SECTORS[0].requiredSunstone,
  sectorName: SECTORS[0].name,
  phaseLabel: 'Day',
  dayProgress: 0.14,
  selectedSlot: 0,
  inventory: SATCHEL_SLOTS.map((s) => s.startCount),
  cameraMode: 'first',
  targetLabel: '',
  canDepositBeacon: false,
  blocksBroken: 0,
  blocksPlaced: 0,
  constructsCleared: 0,
  statusBanner: '',
};

export default function App() {
  // --- PLAYGROUND SDK INTEGRATION ---
  const {sdk, isReady} = usePlayground();
  const sharedInputRef = useRef<InputSnapshot>(createInitialInputSnapshot());
  const touchRef = useRef(createTouchState());
  const showTouchControls = useTouchMode(touchRef);
  const bridgeRef = useRef<GameBridge | null>(null);

  // Do not remove: Playground save/resume
  const {initialLevel, initialScore, persistenceEnabled, autoStartPending} =
    usePlaygroundResume({
      isReady,
      onAutoStart: () => {
        if (gameStateRef.current.status === 'START') {
          initGame();
        }
      },
    });

  const startLevel = Math.min(initialLevel, TOTAL_LEVELS);
  const startScore = initialScore;

  const levelStartScoreRef = useRef(startScore);
  const prevLevelRef = useRef(startLevel);
  const runWonRef = useRef(false);

  const [gameState, setGameState] = useState<GameState>({
    status: 'START',
    score: startScore,
    level: startLevel,
  });

  const gameStateRef = useRef(gameState);
  gameStateRef.current = gameState;

  const [gameKey, setGameKey] = useState(0);
  const [isGameMenuOpen, setIsGameMenuOpen] = useState(false);
  const [isHowToPlayOpen, setIsHowToPlayOpen] = useState(false);
  const [sfxMuted, setSfxMuted] = useState(false);
  const [musicMuted, setMusicMuted] = useState(false);
  const [assistOn, setAssistOn] = useState(false);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [showBriefHint, setShowBriefHint] = useState(true);

  useTouchReset(touchRef, gameState.status, showTouchControls, isGameMenuOpen);

  // Load distinctive Google Fonts cleanly once
  useEffect(() => {
    if (document.getElementById('sunridge-fonts')) return;
    const link = document.createElement('link');
    link.id = 'sunridge-fonts';
    link.rel = 'stylesheet';
    link.href =
      'https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@500;700&family=Syne:wght@700;800&display=swap';
    document.head.appendChild(link);
  }, []);

  // Auto-hide transient control tip 5 seconds into play
  useEffect(() => {
    if (gameState.status !== 'PLAYING') return;
    setShowBriefHint(true);
    const id = window.setTimeout(() => setShowBriefHint(false), 5200);
    return () => window.clearTimeout(id);
  }, [gameState.status, gameKey]);

  // Win / lose audio stingers
  useEffect(() => {
    if (gameState.status === 'GAME_OVER') {
      gameAudio.playDefeatMotif();
    } else if (gameState.status === 'VICTORY') {
      gameAudio.playVictoryFanfare();
    }
  }, [gameState.status]);

  useEffect(() => {
    if (gameState.level !== prevLevelRef.current) {
      prevLevelRef.current = gameState.level;
      levelStartScoreRef.current = gameStateRef.current.score;
    }
  }, [gameState.level]);

  useEffect(() => {
    if (gameState.status === 'VICTORY') {
      runWonRef.current = true;
    }
  }, [gameState.status]);

  useEffect(() => {
    const canHandle = ['PLAYING', 'PAUSED'].includes(gameState.status);
    (window as unknown as Record<string, unknown>).canHandleBackKey = canHandle;
    if (window.parent && window.parent !== window) {
      window.parent.postMessage(
        {
          type: 'PLAYGROUND_CAN_HANDLE_BACK_KEY',
          value: canHandle,
        },
        '*',
      );
    }
  }, [gameState.status]);

  // Starts a run cleanly by remounting the 3D sector scene
  const startRun = useCallback(
    (level: number, score: number) => {
      const clampedLevel = Math.max(1, Math.min(TOTAL_LEVELS, level));
      levelStartScoreRef.current = score;
      prevLevelRef.current = clampedLevel;
      runWonRef.current = false;
      Object.assign(sharedInputRef.current, createInitialInputSnapshot());
      touchRef.current = createTouchState(touchRef.current.usingTouch);
      setIsGameMenuOpen(false);
      setIsHowToPlayOpen(false);
      const sec = SECTORS[clampedLevel - 1];
      setHud({
        ...INITIAL_HUD,
        maxHealth: getConfig('maxHealth'),
        health: getConfig('maxHealth'),
        sectorName: sec.name,
        sunstoneRequired: sec.requiredSunstone,
        inventory: SATCHEL_SLOTS.map((s) => s.startCount),
      });
      setGameState((prev) => ({
        ...prev,
        status: 'PLAYING',
        level: clampedLevel,
        score,
      }));
      setGameKey((prev) => prev + 1);
      if (sdk) {
        sdk.startGame();
      }
    },
    [sdk],
  );

  // START and TRY AGAIN
  const initGame = useCallback(() => {
    if (persistenceEnabled && !runWonRef.current) {
      startRun(gameStateRef.current.level, levelStartScoreRef.current);
    } else {
      startRun(1, 0);
    }
  }, [startRun, persistenceEnabled]);

  // PLAY AGAIN after VICTORY
  const resetGame = useCallback(() => {
    startRun(1, 0);
  }, [startRun]);

  // Next Sector from LEVEL_COMPLETE
  const advanceSector = useCallback(() => {
    const next = Math.min(TOTAL_LEVELS, gameStateRef.current.level + 1);
    startRun(next, gameStateRef.current.score);
  }, [startRun]);

  const togglePauseMenu = useCallback(() => {
    if (gameStateRef.current.status !== 'PLAYING') return;
    setIsHowToPlayOpen(false);
    setIsGameMenuOpen((prev) => !prev);
    gameAudio.playCrispClick();
  }, []);

  // --- PLAYGROUND SDK SCORE & LIFECYCLE REPORTING ---
  usePlaygroundGameLifecycle(gameState, sdk);

  // Auto-start when ?autoplay is in URL
  const hasAutoplayed = useRef(false);
  useEffect(() => {
    if (
      !hasAutoplayed.current &&
      new URLSearchParams(window.location.search).has('autoplay')
    ) {
      hasAutoplayed.current = true;
      initGame();
    }
  }, [initGame]);

  // Touch camera-look drag handler (right open play surface)
  const lookPointerRef = useRef<{id: number | null; lastX: number; lastY: number}>({
    id: null,
    lastX: 0,
    lastY: 0,
  });

  const handleLookDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
    e.stopPropagation();
    lookPointerRef.current = {id: e.pointerId, lastX: e.clientX, lastY: e.clientY};
    if (e.currentTarget.isConnected) {
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {}
    }
  };
  const handleLookMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPointerRef.current.id !== e.pointerId) return;
    e.stopPropagation();
    const dx = e.clientX - lookPointerRef.current.lastX;
    const dy = e.clientY - lookPointerRef.current.lastY;
    lookPointerRef.current.lastX = e.clientX;
    lookPointerRef.current.lastY = e.clientY;
    touchRef.current.lookDeltaX += dx;
    touchRef.current.lookDeltaY += dy;
  };
  const handleLookEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPointerRef.current.id !== e.pointerId) return;
    lookPointerRef.current.id = null;
  };

  const isMusicPlaying =
    ['PLAYING', 'LEVEL_COMPLETE'].includes(gameState.status) && !isGameMenuOpen;

  const hpPct = Math.max(0, Math.min(100, (hud.health / Math.max(1, hud.maxHealth)) * 100));
  const currentSectorSpec =
    SECTORS[Math.max(0, Math.min(TOTAL_LEVELS - 1, gameState.level - 1))];

  return (
    <div
      className="fixed inset-0 overflow-hidden touch-none flex flex-col bg-stone-950 text-amber-50 select-none"
      style={{fontFamily: THEME.fontFamily}}>
      <BackgroundMusic
        url={getConfig('backgroundMusicUrl')}
        isPlaying={isMusicPlaying}
        isMuted={musicMuted}
        volume={getConfig('defaultMusicVolume')}
      />

      {/* Compact Top HUD Bar — max 1 row landscape, max 2 rows portrait, 0px overflow at 360px */}
      {gameState.status === 'PLAYING' && (
        <header className="w-full max-w-full overflow-x-hidden flex flex-wrap items-center justify-between gap-x-1.5 gap-y-1 px-2 sm:px-3 py-1.5 bg-stone-950/80 border-b border-amber-800/40 z-20 shrink-0">
          <div className="flex flex-wrap min-w-0 items-center gap-1.5">
            {/* Integrity Bar */}
            <div className="flex items-center gap-1.5 px-1.5 py-0.5 rounded-md bg-stone-900/90 border border-amber-700/40 whitespace-nowrap">
              <span className="text-[10px] sm:text-xs font-bold text-amber-200 max-[400px]:hidden">
                HP
              </span>
              <div className="w-16 sm:w-24 h-2.5 rounded-full bg-stone-800 overflow-hidden border border-stone-700">
                <div
                  className="h-full transition-all duration-150"
                  style={{
                    width: `${hpPct}%`,
                    backgroundColor:
                      hpPct > 55 ? '#2dd4bf' : hpPct > 28 ? '#f59e0b' : '#ef4444',
                  }}
                />
              </div>
              <span className="text-[10px] sm:text-xs font-bold text-amber-50">
                {hud.health}
              </span>
            </div>

            {/* Sunstone Beacon Objective */}
            <div className="px-1.5 py-0.5 rounded-md bg-teal-950/85 border border-teal-400/50 text-[10px] sm:text-xs font-bold text-teal-200 whitespace-nowrap">
              Beacon {hud.sunstoneCharged}/{hud.sunstoneRequired}
            </div>

            {/* Sector & Score */}
            <div className="px-1.5 py-0.5 rounded-md bg-stone-900/90 border border-amber-700/40 text-[10px] sm:text-xs font-semibold text-amber-100 whitespace-nowrap">
              S{gameState.level}/{TOTAL_LEVELS} · {gameState.score}
            </div>

            {/* Day/Dusk Phase */}
            <div className="px-1.5 py-0.5 rounded-md bg-amber-950/80 border border-amber-500/40 text-[10px] sm:text-xs font-semibold text-amber-200 whitespace-nowrap max-[400px]:hidden">
              {hud.phaseLabel}
            </div>
          </div>

          {/* Exclusively Menu button in top-right */}
          <button
            type="button"
            aria-label="Open menu"
            data-testid="menu-button"
            onClick={togglePauseMenu}
            className="shrink-0 px-2.5 py-1 min-h-[34px] rounded-md bg-amber-600/90 hover:bg-amber-500 active:bg-amber-700 text-stone-950 font-bold text-xs border border-amber-200/70 transition-colors cursor-pointer">
            Menu
          </button>
        </header>
      )}

      {/* Main 3D Viewport */}
      <div className="flex-1 w-full min-h-0 relative overflow-hidden">
        <Game
          key={gameKey}
          gameState={gameState}
          setGameState={setGameState}
          gameStateRef={gameStateRef}
          externalInputRef={sharedInputRef}
          touchRef={touchRef}
          isPaused={isGameMenuOpen || isHowToPlayOpen}
          assistOn={assistOn}
          onTogglePause={togglePauseMenu}
          onHudUpdate={setHud}
          bridgeRef={bridgeRef}
        />

        {/* Center Crosshair & Subtle Target Prompt */}
        {gameState.status === 'PLAYING' && !isGameMenuOpen && !isHowToPlayOpen && (
          <div className="absolute inset-0 pointer-events-none z-10 flex items-center justify-center">
            <div className="relative flex flex-col items-center">
              <div className="w-5 h-5 relative flex items-center justify-center">
                <div className="w-4 h-[2px] bg-amber-50/90 shadow-sm" />
                <div className="h-4 w-[2px] bg-amber-50/90 shadow-sm absolute" />
                <div className="w-1 h-1 rounded-full bg-teal-300 absolute" />
              </div>
              {hud.canDepositBeacon && (
                <div className="mt-3 px-2 py-0.5 rounded bg-teal-950/85 border border-teal-300/80 text-[10px] sm:text-xs font-bold text-teal-100 whitespace-nowrap">
                  Tap Dig / Place to Charge Beacon
                </div>
              )}
              {!hud.canDepositBeacon && hud.targetLabel && (
                <div className="mt-3 px-1.5 py-0.5 rounded bg-stone-950/65 text-[10px] text-amber-100/90 whitespace-nowrap">
                  {hud.targetLabel}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Slim transient event banner */}
        {gameState.status === 'PLAYING' &&
          !isGameMenuOpen &&
          !isHowToPlayOpen &&
          hud.statusBanner && (
            <div className="absolute top-12 sm:top-3 left-1/2 -translate-x-1/2 pointer-events-none z-20 px-3 py-1 rounded-full bg-teal-950/85 border border-teal-300/70 text-[11px] sm:text-xs font-bold text-teal-100 shadow-lg whitespace-nowrap">
              {hud.statusBanner}
            </div>
          )}

        {/* Material Satchel Dock: bottom-center on desktop, top-center under header on touch (0px overlap with thumb zones!) */}
        {gameState.status === 'PLAYING' && !isGameMenuOpen && !isHowToPlayOpen && (
          <div
            className={`absolute left-1/2 -translate-x-1/2 z-20 flex items-center gap-1 px-1.5 py-1 rounded-xl bg-stone-950/75 border border-amber-700/50 backdrop-blur-sm ${
              showTouchControls ? 'top-2' : 'bottom-3'
            }`}>
            {SATCHEL_SLOTS.map((slot, idx) => {
              const active = hud.selectedSlot === idx;
              const qty = hud.inventory[idx] ?? 0;
              return (
                <button
                  key={slot.blockId}
                  type="button"
                  aria-label={`Select ${slot.name}`}
                  onClick={() => bridgeRef.current?.selectSlot(idx)}
                  className={`relative w-11 h-11 sm:w-12 sm:h-12 rounded-lg border-2 flex flex-col items-center justify-center transition-transform cursor-pointer touch-none ${
                    active
                      ? 'border-teal-300 bg-stone-800/95 scale-105 shadow-md'
                      : 'border-stone-700/80 bg-stone-900/75 hover:border-amber-500/60'
                  }`}>
                  <div
                    className="w-5 h-5 rounded-sm border shadow-inner"
                    style={{
                      backgroundColor: slot.swatch,
                      borderColor: slot.border,
                      boxShadow: slot.emissive ? `0 0 8px ${slot.swatch}` : undefined,
                    }}
                  />
                  <span className="text-[9px] font-bold leading-none mt-0.5 text-amber-50">
                    {qty}
                  </span>
                  {!showTouchControls && (
                    <span className="absolute top-0.5 left-1 text-[8px] font-bold text-amber-200/70">
                      {idx + 1}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {/* Transient desktop control tip (auto-hides after 5s) */}
        {gameState.status === 'PLAYING' &&
          !showTouchControls &&
          showBriefHint &&
          !isGameMenuOpen &&
          !isHowToPlayOpen && (
            <div className="absolute bottom-[74px] left-1/2 -translate-x-1/2 pointer-events-none z-10 px-3 py-1 rounded-full bg-stone-950/65 border border-amber-700/40 text-[10px] text-amber-100/90 whitespace-nowrap">
              Drag to look · Click Dig · Right-click Place · Space Jump · V Camera
            </div>
          )}
      </div>

      {/* Sibling Touch Controls Overlay (strictly outside <Game /> / .canvas-wrapper) */}
      {showTouchControls &&
        gameState.status === 'PLAYING' &&
        !isGameMenuOpen &&
        !isHowToPlayOpen && (
          <div className="absolute inset-0 z-30 pointer-events-none">
            {/* Open-surface drag zone for camera aiming */}
            <div
              onPointerDown={handleLookDown}
              onPointerMove={handleLookMove}
              onPointerUp={handleLookEnd}
              onPointerCancel={handleLookEnd}
              onLostPointerCapture={handleLookEnd}
              onContextMenu={(e) => e.preventDefault()}
              className="absolute inset-0 top-14 pointer-events-auto touch-none"
            />
            {/* Left-thumb analog movement stick */}
            <FloatingStick
              touch={touchRef}
              radius={58}
              axis="xy"
              className="left-8 w-[calc(50%-40px)] max-w-[210px] h-[44%] max-h-[190px] min-h-[120px]"
              style={{bottom: 'calc(28px + env(safe-area-inset-bottom, 0px))'}}
            />
            {/* Right-thumb compact 3-button cluster (<= 3 TapButtons, 0 HoldButtons) */}
            <div
              className="absolute right-8 flex flex-wrap justify-end items-end gap-2.5 max-w-[calc(50%-40px)]"
              style={{bottom: 'calc(28px + env(safe-area-inset-bottom, 0px))'}}>
              <TapButton
                touch={touchRef}
                name="dig"
                className="w-14 h-14 sm:w-16 sm:h-16 rounded-full border-2 border-amber-200/80 bg-amber-600/80 text-white text-xs font-extrabold shadow-lg shrink-0">
                DIG
              </TapButton>
              <TapButton
                touch={touchRef}
                name="place"
                className="w-14 h-14 sm:w-16 sm:h-16 rounded-full border-2 border-teal-200/80 bg-teal-600/80 text-white text-[11px] font-extrabold shadow-lg shrink-0">
                BUILD
              </TapButton>
              <TapButton
                touch={touchRef}
                name="jump"
                className="w-16 h-16 sm:w-[72px] sm:h-[72px] rounded-full border-2 border-amber-100/90 bg-orange-600/85 text-white text-xs font-extrabold shadow-lg shrink-0">
                JUMP
              </TapButton>
            </div>
          </div>
        )}

      {/* START Screen */}
      {gameState.status === 'START' && !autoStartPending && !isHowToPlayOpen && (
        <MenuOverlay tone="neutral" zIndex={40} backdropClassName="bg-stone-950/60">
          <div className="w-full max-w-md max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col items-center bg-stone-900/95 border-2 border-amber-600/70 rounded-2xl p-5 [@media(max-height:450px)]:p-3 gap-3 [@media(max-height:450px)]:gap-1.5 shadow-2xl">
            <div className="px-2.5 py-0.5 rounded-full bg-teal-950/90 border border-teal-400/50 text-[11px] font-bold uppercase tracking-widest text-teal-300 [@media(max-height:450px)]:hidden">
              Sector {gameState.level} · {currentSectorSpec.name}
            </div>
            <h1
              className="text-3xl sm:text-4xl [@media(max-height:450px)]:text-2xl font-extrabold text-amber-300 text-center leading-tight"
              style={{fontFamily: THEME.displayFont}}>
              {getConfig('title')}
            </h1>
            <p className="text-sm text-amber-100/90 text-center line-clamp-2">
              Carve canyon strata, build summit bridges, fend off dusk drones, and ignite the three Sunstone Beacons.
            </p>
            <div className="w-full grid grid-cols-1 [@media(max-height:450px)]:grid-cols-2 gap-2 mt-1">
              <button
                type="button"
                onClick={initGame}
                autoFocus
                data-testid="start-button"
                className="w-full min-h-[48px] px-4 py-2.5 [@media(max-height:450px)]:py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-stone-950 font-extrabold text-base sm:text-lg [@media(max-height:450px)]:text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer">
                <Play size={20} />
                {persistenceEnabled && !runWonRef.current && gameState.level > 1
                  ? 'CONTINUE'
                  : 'START GAME'}
              </button>
              <button
                type="button"
                onClick={() => setIsHowToPlayOpen(true)}
                className="w-full min-h-[48px] px-4 py-2.5 [@media(max-height:450px)]:py-2 rounded-xl bg-stone-800 hover:bg-stone-700 border border-amber-600/50 text-amber-100 font-bold text-sm transition-colors cursor-pointer">
                How to Play
              </button>
            </div>
          </div>
        </MenuOverlay>
      )}

      {/* PAUSE / GAME MENU */}
      {isGameMenuOpen && !isHowToPlayOpen && (
        <MenuOverlay tone="neutral" zIndex={45} backdropClassName="bg-black/80">
          <div className="w-full max-w-md max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col items-center bg-stone-900 border-2 border-amber-600/70 rounded-2xl p-5 [@media(max-height:450px)]:p-3 gap-3 [@media(max-height:450px)]:gap-1.5 shadow-2xl">
            <h2
              className="text-3xl sm:text-4xl [@media(max-height:450px)]:text-2xl font-extrabold text-amber-300 text-center leading-tight"
              style={{fontFamily: THEME.displayFont}}>
              Game Menu
            </h2>
            <button
              type="button"
              autoFocus
              onClick={() => {
                setIsGameMenuOpen(false);
                gameAudio.playCrispClick();
              }}
              className="w-full min-h-[48px] px-4 py-2.5 [@media(max-height:450px)]:py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-stone-950 font-extrabold text-base sm:text-lg [@media(max-height:450px)]:text-sm flex items-center justify-center gap-2 cursor-pointer">
              <Play size={20} />
              Resume
            </button>
            <div className="w-full grid grid-cols-2 gap-2 [@media(max-height:450px)]:gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setIsGameMenuOpen(false);
                  startRun(gameStateRef.current.level, levelStartScoreRef.current);
                }}
                className="min-h-[48px] px-3 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 border border-amber-700/50 text-amber-100 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 cursor-pointer">
                <RotateCw size={16} />
                Try Level Again
              </button>
              <button
                type="button"
                onClick={() => setIsHowToPlayOpen(true)}
                className="min-h-[48px] px-3 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 border border-amber-700/50 text-amber-100 font-bold text-xs sm:text-sm flex items-center justify-center cursor-pointer">
                How to Play
              </button>
              <button
                type="button"
                onClick={() => setSfxMuted(gameAudio.toggleMute())}
                className="min-h-[48px] px-3 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 border border-amber-700/50 text-amber-100 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 cursor-pointer">
                {sfxMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}
                SFX: {sfxMuted ? 'Off' : 'On'}
              </button>
              <button
                type="button"
                onClick={() => setMusicMuted((m) => !m)}
                className="min-h-[48px] px-3 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 border border-amber-700/50 text-amber-100 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 cursor-pointer">
                {musicMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}
                Music: {musicMuted ? 'Off' : 'On'}
              </button>
              <button
                type="button"
                onClick={() => setAssistOn((a) => !a)}
                className="min-h-[48px] px-3 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 border border-teal-500/50 text-teal-200 font-bold text-xs sm:text-sm flex items-center justify-center cursor-pointer">
                Assist: {assistOn ? 'On' : 'Off'}
              </button>
              <button
                type="button"
                onClick={() => bridgeRef.current?.toggleCameraMode()}
                className="min-h-[48px] px-3 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 border border-amber-700/50 text-amber-100 font-bold text-xs sm:text-sm flex items-center justify-center cursor-pointer">
                View: {hud.cameraMode === 'first' ? '1st' : '3rd'}
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                setIsGameMenuOpen(false);
                setIsHowToPlayOpen(false);
                setGameState((prev) => ({...prev, status: 'START'}));
              }}
              className="w-full min-h-[48px] px-4 py-2 rounded-xl bg-red-950/90 hover:bg-red-900 border border-red-500/50 text-red-100 font-bold text-sm flex items-center justify-center gap-2 cursor-pointer">
              <Home size={16} />
              Quit to Menu
            </button>
          </div>
        </MenuOverlay>
      )}

      {/* HOW TO PLAY OVERLAY (zIndex=60 above Game Menu) */}
      {isHowToPlayOpen && (
        <MenuOverlay tone="neutral" zIndex={60} backdropClassName="bg-black/90">
          <div className="w-full max-w-md max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col items-center bg-stone-900 border-2 border-teal-400/70 rounded-2xl p-5 [@media(max-height:450px)]:p-3 gap-3 shadow-2xl">
            <h2
              className="text-2xl sm:text-3xl font-extrabold text-teal-300 text-center"
              style={{fontFamily: THEME.displayFont}}>
              How to Play
            </h2>
            <div className="w-full text-xs sm:text-sm text-amber-100/95 space-y-2">
              <p>
                <strong className="text-teal-300">Goal:</strong> Mine glowing turquoise Sunstone Ore, bring it to the elevated Summit Beacon shrine (marked by the vertical light beam), and ignite all 3 sectors.
              </p>
              <p>
                <strong className="text-amber-300">Move &amp; Look:</strong> WASD / Arrow keys (or left stick) to walk. Drag on the view to aim. Space / JUMP scales ledges.
              </p>
              <p>
                <strong className="text-amber-300">Dig, Build &amp; Defend:</strong> Click / F / DIG breaks blocks or strikes hostile drones and beetles. Right-click / E / BUILD places your selected material block. Tap 1-6 or the Satchel Dock to switch blocks. V switches First/Third person view.
              </p>
              <p>
                <strong className="text-emerald-300">Tip:</strong> Defeated Shard Drones and Basalt Beetles drop glowing green Energy Berries that restore Integrity.
              </p>
            </div>
            <button
              type="button"
              autoFocus
              onClick={() => {
                setIsHowToPlayOpen(false);
                gameAudio.playCrispClick();
              }}
              className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-teal-400 hover:bg-teal-300 text-stone-950 font-extrabold text-sm sm:text-base cursor-pointer">
              Close
            </button>
          </div>
        </MenuOverlay>
      )}

      {/* SECTOR COMPLETE */}
      {gameState.status === 'LEVEL_COMPLETE' && (
        <MenuOverlay tone="victory" zIndex={45} backdropClassName="bg-teal-950/80">
          <div className="w-full max-w-md max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col items-center bg-stone-900 border-2 border-teal-400 rounded-2xl p-5 [@media(max-height:450px)]:p-3 gap-3 shadow-2xl">
            <Trophy size={36} className="text-teal-300 [@media(max-height:450px)]:hidden" />
            <h2
              className="text-3xl sm:text-4xl [@media(max-height:450px)]:text-2xl font-extrabold text-teal-300 text-center leading-tight"
              style={{fontFamily: THEME.displayFont}}>
              Sector Ignited
            </h2>
            <p className="text-sm text-amber-100 text-center">
              {currentSectorSpec.name} Beacon is glowing bright! Score: {gameState.score}
            </p>
            <div className="w-full grid grid-cols-3 gap-2 text-center text-xs [@media(max-height:450px)]:hidden">
              <div className="rounded-lg bg-stone-800 p-2">
                <div className="font-bold text-amber-300">{hud.blocksBroken}</div>
                <div className="text-amber-100/70">Dug</div>
              </div>
              <div className="rounded-lg bg-stone-800 p-2">
                <div className="font-bold text-teal-300">{hud.blocksPlaced}</div>
                <div className="text-amber-100/70">Built</div>
              </div>
              <div className="rounded-lg bg-stone-800 p-2">
                <div className="font-bold text-orange-300">{hud.constructsCleared}</div>
                <div className="text-amber-100/70">Cleared</div>
              </div>
            </div>
            <button
              type="button"
              autoFocus
              onClick={advanceSector}
              className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-teal-400 hover:bg-teal-300 text-stone-950 font-extrabold text-base sm:text-lg flex items-center justify-center gap-2 cursor-pointer">
              <Play size={20} />
              Next Sector
            </button>
          </div>
        </MenuOverlay>
      )}

      {/* VICTORY */}
      {gameState.status === 'VICTORY' && (
        <MenuOverlay tone="victory" zIndex={45} backdropClassName="bg-emerald-950/80">
          <div className="w-full max-w-md max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col items-center bg-stone-900 border-2 border-amber-300 rounded-2xl p-5 [@media(max-height:450px)]:p-3 gap-3 shadow-2xl">
            <Trophy size={40} className="text-amber-300 [@media(max-height:450px)]:hidden" />
            <h2
              className="text-3xl sm:text-4xl [@media(max-height:450px)]:text-2xl font-extrabold text-amber-300 text-center leading-tight"
              style={{fontFamily: THEME.displayFont}}>
              Frontier Restored
            </h2>
            <p className="text-sm text-amber-100 text-center">
              All three canyon beacons shine across Sunridge! Final Score: {gameState.score}
            </p>
            <button
              type="button"
              autoFocus
              onClick={resetGame}
              className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-stone-950 font-extrabold text-base sm:text-lg flex items-center justify-center gap-2 cursor-pointer">
              <RotateCw size={20} />
              PLAY AGAIN
            </button>
          </div>
        </MenuOverlay>
      )}

      {/* GAME OVER */}
      {gameState.status === 'GAME_OVER' && (
        <MenuOverlay tone="danger" zIndex={45} backdropClassName="bg-red-950/85">
          <div className="w-full max-w-md max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col items-center bg-stone-900 border-2 border-red-400 rounded-2xl p-5 [@media(max-height:450px)]:p-3 gap-3 shadow-2xl">
            <h2
              className="text-3xl sm:text-4xl [@media(max-height:450px)]:text-2xl font-extrabold text-red-300 text-center leading-tight"
              style={{fontFamily: THEME.displayFont}}>
              Signal Lost
            </h2>
            <p className="text-sm text-amber-100 text-center">
              Final Score: {gameState.score} · Sector {gameState.level}/{TOTAL_LEVELS}
            </p>
            <div className="w-full grid grid-cols-1 [@media(max-height:450px)]:grid-cols-2 gap-2">
              <button
                type="button"
                autoFocus
                onClick={initGame}
                className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-stone-950 font-extrabold text-base flex items-center justify-center gap-2 cursor-pointer">
                <RotateCw size={20} />
                TRY AGAIN
              </button>
              <button
                type="button"
                onClick={() => setGameState((prev) => ({...prev, status: 'START'}))}
                className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-stone-800 hover:bg-stone-700 border border-amber-700/50 text-amber-100 font-bold text-sm flex items-center justify-center gap-2 cursor-pointer">
                <Home size={16} />
                Main Menu
              </button>
            </div>
          </div>
        </MenuOverlay>
      )}
    </div>
  );
}
