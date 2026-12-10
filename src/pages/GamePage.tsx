import React, { useState, useRef, useCallback, useMemo, useEffect, lazy, Suspense } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { GameStats, PlayerProfile, DailyMission } from '../types';

import { GAME_LAYOUTS, DEFAULT_GAME_LAYOUT } from '../config/gameLayouts';
import { GAME_REGISTRY } from '../config/gameRegistry';
import { competitiveService } from '../services/competitiveService';
import { friendChallengeService, FriendChallenge } from '../services/friendChallengeService';
import { economyService } from '../services/economyService';
import { inputManager } from '../services/inputService';
import { progressionService } from '../services/progressionService';

import { useGameAudio } from '../hooks/useGameAudio';
import { useGameDisplayMode } from '../hooks/useGameDisplayMode';
import { useGameSession } from '../hooks/useGameSession';
import { useToast } from '../utils/ToastContext';
import { audioController } from '../sdk/audioController';
import { screenShake } from '../utils/screenShake';
import { haptics } from '../utils/haptics';

import { GamePageHeader } from '../components/gamepage/GamePageHeader';
import { MobileTouchControls } from '../components/gamepage/MobileTouchControls';
import { GameHeroCanvas } from '../components/gamepage/GameHeroCanvas';
import { GameHUDBar } from '../components/gamepage/GameHUDBar';
import { GameNotFound } from '../components/gamepage/GameNotFound';
import { FriendChallengeBanner } from '../components/gamepage/FriendChallengeBanner';
import { LiveArenaOverlayHUD } from '../components/arena/LiveArenaOverlayHUD';
import { MultiplayerRoom, multiplayerService } from '../services/multiplayerService';
import { realtimeArenaClient } from '../services/realtimeArenaClient';
import { replayService } from '../services/replayService';
import { Ghost, X } from 'lucide-react';

const GamePageRightSidebar = lazy(() =>
  import('../components/gamepage/GamePageRightSidebar').then((m) => ({ default: m.GamePageRightSidebar }))
);
const BossModeSpreadsheet = lazy(() =>
  import('../components/gamepage/BossModeSpreadsheet').then((m) => ({ default: m.BossModeSpreadsheet }))
);
const UnifiedTutorialModal = lazy(() =>
  import('../components/gamepage/UnifiedTutorialModal').then((m) => ({ default: m.UnifiedTutorialModal }))
);
const ShareResultModal = lazy(() =>
  import('../components/gamepage/ShareResultModal').then((m) => ({ default: m.ShareResultModal }))
);
const GameNavigationDrawer = lazy(() =>
  import('../components/gamepage/GameNavigationDrawer').then((m) => ({ default: m.GameNavigationDrawer }))
);
const QuickArcadeSettings = lazy(() =>
  import('../components/gamepage/QuickArcadeSettings').then((m) => ({ default: m.QuickArcadeSettings }))
);
const CreateFriendChallengeModal = lazy(() =>
  import('../components/gamepage/CreateFriendChallengeModal').then((m) => ({ default: m.CreateFriendChallengeModal }))
);
const ChallengeReceivedModal = lazy(() =>
  import('../components/gamepage/ChallengeReceivedModal').then((m) => ({ default: m.ChallengeReceivedModal }))
);
const ChallengeResultModal = lazy(() =>
  import('../components/gamepage/ChallengeResultModal').then((m) => ({ default: m.ChallengeResultModal }))
);
const MatchmakingModal = lazy(() =>
  import('../components/multiplayer/MatchmakingModal').then((m) => ({ default: m.MatchmakingModal }))
);

interface GamePageProps {
  games: GameStats[];
  profile: PlayerProfile;
  dailyMissions: DailyMission[];
  onScoreUpdate: (gameId: string, score: number) => void;
  onGameOver: (gameId: string, score: number, sessionId?: string, sessionDuration?: number, options?: { skipScoreSubmit?: boolean }) => void;
  onUpdateProfile?: (updates: Partial<PlayerProfile> | ((prev: PlayerProfile) => PlayerProfile)) => void;
}

const BACKGROUND_AMBIENTS = [
  { id: 'indigo', name: 'Cosmic Indigo', class: 'from-indigo-950/40 via-zinc-950 to-zinc-950', color: '#6366f1' },
  { id: 'rose', name: 'Cyber Ruby', class: 'from-rose-950/40 via-zinc-950 to-zinc-950', color: '#f43f5e' },
  { id: 'emerald', name: 'Matrix Green', class: 'from-emerald-950/40 via-zinc-950 to-zinc-950', color: '#10b981' },
  { id: 'amber', name: 'Solar Gold', class: 'from-amber-950/30 via-zinc-950 to-zinc-950', color: '#f59e0b' },
  { id: 'cyan', name: 'Vapor Blue', class: 'from-cyan-950/40 via-zinc-950 to-zinc-950', color: '#06b6d4' },
];

export default function GamePage({ games, profile, dailyMissions, onScoreUpdate, onGameOver, onUpdateProfile }: GamePageProps) {
  const { gameId } = useParams<{ gameId: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { showToast } = useToast();

  const activeGame = games.find((g) => g.id === gameId);
  const registryItem = gameId ? GAME_REGISTRY[gameId] : null;

  // Domain Hooks
  const {
    isFullscreen,
    isFocusMode,
    setIsFocusMode,
    isBossMode,
    setIsBossMode,
    isCrtFilter,
    setIsCrtFilter,
    containerRef,
    toggleFullscreen
  } = useGameDisplayMode();

  const {
    isMuted,
    isBgmOn,
    setIsBgmOn,
    handleToggleMute
  } = useGameAudio(isBossMode);

  // Challenge System States
  const [incomingChallenge, setIncomingChallenge] = useState<FriendChallenge | null>(() => {
    return friendChallengeService.parseChallengeFromUrl(searchParams);
  });
  const [activeChallenge, setActiveChallenge] = useState<FriendChallenge | null>(null);
  const [isCreateChallengeOpen, setIsCreateChallengeOpen] = useState(false);
  const [challengeResultData, setChallengeResultData] = useState<{ challenge: FriendChallenge; finalScore: number } | null>(null);
  const [isMultiplayerOpen, setIsMultiplayerOpen] = useState(false);
  const [activeRoom, setActiveRoom] = useState<MultiplayerRoom | null>(null);
  const [roomRole, setRoomRole] = useState<'host' | 'guest'>('host');
  const [sessionScore, setSessionScore] = useState(0);
  const targetBeatenRef = useRef(false);
  const lastMultiplayerSyncRef = useRef(0);
  const lastScoreRef = useRef(0);

  const [isGhostRaceEnabled, setIsGhostRaceEnabled] = useState(true);
  const personalGhost = useMemo(
    () => (activeGame ? replayService.getGhostRun(activeGame.id) : null),
    [activeGame, sessionScore]
  );

  // Wrapped Score Update with Challenge milestone detector & throttled 1v1 / WebSocket Arena sync
  const handleScoreUpdateProxy = useCallback((gid: string, score: number) => {
    lastScoreRef.current = score;
    setSessionScore(score);
    onScoreUpdate(gid, score);

    // Stream live score to WebSocket Live Arena / Party Room if active
    const arenaSnap = realtimeArenaClient.getSnapshot();
    if (arenaSnap.activeRoom && arenaSnap.activeRoom.gameId === gid) {
      const styleRank = score >= 1500 ? 'S' : score >= 800 ? 'A' : score >= 350 ? 'B' : score >= 120 ? 'C' : 'D';
      realtimeArenaClient.sendScoreUpdate(score, Math.floor(score / 100), styleRank, false);
    }

    if (activeRoom) {
      const now = performance.now();
      if (now - lastMultiplayerSyncRef.current >= 350) {
        lastMultiplayerSyncRef.current = now;
        multiplayerService.syncScore(activeRoom.code, roomRole, score, false).then((updated) => {
          if (updated) setActiveRoom(updated);
        }).catch(() => {});
      }
    }

    if (activeChallenge && score >= activeChallenge.targetScore && !targetBeatenRef.current) {
      targetBeatenRef.current = true;
      audioController.playPowerup();
      screenShake.trigger('subtle');
      haptics.trigger('success');
      showToast('🎯 Target Terlewati!', `Kamu berhasil mengalahkan target skor ${activeChallenge.targetScore.toLocaleString()}!`, 'success', '🏆');
    }
  }, [activeChallenge, activeRoom, roomRole, onScoreUpdate, showToast]);

  // Wrapped Game Over with Challenge result check and 1v1 / WebSocket Arena completion sync
  const handleGameOverProxy = useCallback((
    gid: string,
    score: number,
    sessionId?: string,
    sessionDuration?: number,
    options?: { skipScoreSubmit?: boolean }
  ) => {
    inputManager.releaseAllActions();
    onGameOver(gid, score, sessionId, sessionDuration, options);

    const arenaSnap = realtimeArenaClient.getSnapshot();
    if (arenaSnap.activeRoom && arenaSnap.activeRoom.gameId === gid) {
      const styleRank = score >= 1500 ? 'S' : score >= 800 ? 'A' : score >= 350 ? 'B' : score >= 120 ? 'C' : 'D';
      realtimeArenaClient.sendScoreUpdate(score, Math.floor(score / 100), styleRank, true);
    }

    if (activeRoom) {
      multiplayerService.syncScore(activeRoom.code, roomRole, score, true).then((updated) => {
        if (updated) setActiveRoom(updated);
      }).catch(() => {});
    }

    if (activeChallenge) {
      friendChallengeService.recordChallengeAttempt(activeChallenge.id, score);
      setChallengeResultData({
        challenge: activeChallenge,
        finalScore: score
      });
    }
  }, [activeChallenge, activeRoom, roomRole, onGameOver]);

  const {
    key,
    isRankedMode,
    setIsRankedMode,
    isStartingSession,
    sessionError,
    shareResultData,
    setShareResultData,
    hasExistingSave,
    setHasExistingSave,
    isTutorialOpen,
    setIsTutorialOpen,
    recentlyPlayed,
    handleRestart: baseRestart,
    handleScoreUpdate,
    handleWrappedGameOver
  } = useGameSession(activeGame, profile, handleScoreUpdateProxy, handleGameOverProxy);

  const handleRestart = useCallback(() => {
    targetBeatenRef.current = false;
    lastScoreRef.current = 0;
    setSessionScore(0);
    setChallengeResultData(null);
    baseRestart();
  }, [baseRestart]);

  // Handle incoming challenge accept
  const handleAcceptChallenge = () => {
    if (!incomingChallenge) return;
    friendChallengeService.saveIncomingChallenge(incomingChallenge);
    setActiveChallenge(incomingChallenge);
    setIncomingChallenge(null);
    targetBeatenRef.current = false;
    setSessionScore(0);
    handleRestart();
    showToast('Tantangan Diterima!', `Kalahkan skor ${incomingChallenge.targetScore.toLocaleString()} dari ${incomingChallenge.challengerName}`, 'info', '⚔️');
  };

  // Handle claim bounty with authoritative verification & profile credit
  const handleClaimChallengeBounty = async () => {
    if (!challengeResultData) return;
    const { challenge } = challengeResultData;
    const res = await economyService.claimReward(challenge.id, 'challenge', profile.name);
    if (!res.success) {
      showToast('Klaim Gagal', res.message || 'Gagal memproses klaim bounty tantangan.', 'error');
      return;
    }

    const awardedCoins = typeof res.amount === 'number' ? res.amount : challenge.bountyCoins;
    const awardedXp = typeof res.xp === 'number' ? res.xp : challenge.bountyXp;

    if (onUpdateProfile) {
      onUpdateProfile((prev) => {
        const nextXp = (prev.xp || 0) + awardedXp;
        return {
          ...prev,
          coins: typeof res.newBalance === 'number' ? res.newBalance : prev.coins + awardedCoins,
          xp: nextXp,
          level: progressionService.calculateLevel(nextXp).level
        };
      });
    }

    showToast('Bounty Diklaim!', `+${awardedCoins} Koin & +${awardedXp} XP berhasil ditambahkan!`, 'success', '💰');
  };

  // Page State
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'chat' | 'leaderboard' | 'quests'>('chat');
  const [mobileTab, setMobileTab] = useState<'game' | 'community'>('game');
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [showNavDrawer, setShowNavDrawer] = useState(false);

  // Release any active touch/keyboard actions when switching games or opening cabinet settings
  useEffect(() => {
    inputManager.releaseAllActions();
  }, [gameId, isSettingsOpen]);

  const [bgAmbient, setBgAmbient] = useState(() => {
    const defaultColor = profile.colorTheme || '#6366f1';
    const match = BACKGROUND_AMBIENTS.find(b => b.color.toLowerCase() === defaultColor.toLowerCase());
    return match ? match.id : 'indigo';
  });

  const competitiveInfo = useMemo(
    () => (activeGame ? competitiveService.getRating(activeGame.id) : undefined),
    [activeGame]
  );

  const controls = useMemo(() => ({
    keys: registryItem?.controls.split(' ') || ['⬆️', '⬇️', '⬅️', '➡️', 'SPASI'],
    tips: registryItem?.description || 'Gunakan tombol kontrol virtual atau keyboard untuk mengontrol permainan.',
    controlType: registryItem?.controlType || 'actiononly'
  }), [registryItem]);

  if (!activeGame) {
    return <GameNotFound gameId={gameId} onNavigateHome={() => navigate('/')} />;
  }

  const currentAmbient = BACKGROUND_AMBIENTS.find(b => b.id === bgAmbient) || BACKGROUND_AMBIENTS[0];

  const gameLayoutConfig = (gameId && GAME_LAYOUTS[gameId]) || DEFAULT_GAME_LAYOUT;
  const GameComponent = registryItem?.component || null;

  return (
    <div 
      ref={containerRef}
      className="relative w-full flex-1 min-h-0 h-full overflow-hidden flex flex-col bg-[#090b10] text-zinc-100 font-sans select-none"
      id="arcade-gamepage-root"
    >
      {/* Boss Mode Overlay Screen */}
      {isBossMode && (
        <Suspense fallback={null}>
          <BossModeSpreadsheet onExit={() => setIsBossMode(false)} />
        </Suspense>
      )}

      {/* Unified Tutorial Modal */}
      {isTutorialOpen && (
        <Suspense fallback={null}>
          <UnifiedTutorialModal
            game={activeGame}
            onClose={() => setIsTutorialOpen(false)}
            onStartGame={() => setIsTutorialOpen(false)}
          />
        </Suspense>
      )}

      {/* Shareable Result Card Modal (when not in challenge mode) */}
      {shareResultData && !challengeResultData && (
        <Suspense fallback={null}>
          <ShareResultModal
            data={shareResultData}
            onClose={() => setShareResultData(null)}
          />
        </Suspense>
      )}

      {/* Friend Challenge Modals */}
      {incomingChallenge && (
        <Suspense fallback={null}>
          <ChallengeReceivedModal
            challenge={incomingChallenge}
            onAccept={handleAcceptChallenge}
            onDecline={() => setIncomingChallenge(null)}
          />
        </Suspense>
      )}

      {isCreateChallengeOpen && (
        <Suspense fallback={null}>
          <CreateFriendChallengeModal
            isOpen={isCreateChallengeOpen}
            onClose={() => setIsCreateChallengeOpen(false)}
            activeGame={activeGame}
            profile={profile}
            lastScore={sessionScore || lastScoreRef.current}
          />
        </Suspense>
      )}

      {challengeResultData && (
        <Suspense fallback={null}>
          <ChallengeResultModal
            challenge={challengeResultData.challenge}
            finalScore={challengeResultData.finalScore}
            onRetry={handleRestart}
            onCounterChallenge={() => {
              setChallengeResultData(null);
              setIsCreateChallengeOpen(true);
            }}
            onClaimBounty={handleClaimChallengeBounty}
            onClose={() => setChallengeResultData(null)}
          />
        </Suspense>
      )}

      {isMultiplayerOpen && (
        <Suspense fallback={null}>
          <MatchmakingModal
            isOpen={isMultiplayerOpen}
            onClose={() => setIsMultiplayerOpen(false)}
            activeGame={activeGame}
            profile={profile}
            onRoomJoined={(room, role) => {
              setActiveRoom(room);
              setRoomRole(role);
              handleRestart();
            }}
          />
        </Suspense>
      )}

      {/* Simplified Header Navigation (Hidden in Focus Mode) */}
      {!isFocusMode && (
        <GamePageHeader
          activeGame={activeGame}
          onRestart={handleRestart}
          onNavigateHome={() => navigate('/')}
          onOpenSettings={() => setIsSettingsOpen(true)}
          isSidebarOpen={isSidebarOpen}
          setIsSidebarOpen={setIsSidebarOpen}
        />
      )}

      {/* Arcade Cabinet adjustments */}
      {isSettingsOpen && (
        <Suspense fallback={null}>
          <QuickArcadeSettings
            isOpen={isSettingsOpen}
            onClose={() => setIsSettingsOpen(false)}
            activeGame={activeGame}
            games={games}
            recentlyPlayedIds={recentlyPlayed}
            onSelectGame={(id) => navigate(`/game/${id}`)}
            onOpenTutorial={() => setIsTutorialOpen(true)}
            onOpenChallengeModal={() => setIsCreateChallengeOpen(true)}
            isMuted={isMuted}
            onToggleMute={handleToggleMute}
            isBgmOn={isBgmOn}
            setIsBgmOn={setIsBgmOn}
            isCrtFilter={isCrtFilter}
            setIsCrtFilter={setIsCrtFilter}
            bgAmbient={bgAmbient}
            setBgAmbient={setBgAmbient}
            backgroundAmbients={BACKGROUND_AMBIENTS}
            isFullscreen={isFullscreen}
            toggleFullscreen={toggleFullscreen}
            isFocusMode={isFocusMode}
            setIsFocusMode={setIsFocusMode}
          />
        </Suspense>
      )}

      {/* Main Single-Focus Hero Stage Layout */}
      <div className="flex-1 flex min-h-0 w-full overflow-hidden relative" id="gamepage-viewport-columns">
        {/* Center Stage: The Hero Game Viewport */}
        <div 
          className={`flex-1 flex-col h-full min-h-0 min-w-0 p-1.5 sm:p-3 md:p-4 overflow-hidden relative items-center justify-between ${
            isSidebarOpen ? 'hidden lg:flex' : 'flex'
          }`}
          id="center-game-viewport"
        >
          {/* WebSocket Live Arena / Party Room HUD */}
          <LiveArenaOverlayHUD currentGameId={activeGame.id} />

          {/* Ghost Race Personal Best Live Pace Strip */}
          {personalGhost && isGhostRaceEnabled && (
            <div
              className="w-full max-w-5xl mb-1.5 px-3 py-1.5 rounded-xl bg-zinc-950 border border-zinc-800 flex items-center justify-between gap-2 text-xs font-mono"
              data-testid="ghost-race-pace-bar"
            >
              <div className="flex items-center gap-2 text-zinc-300">
                <Ghost size={13} className="text-cyan-400" />
                <span className="font-bold text-cyan-300">GHOST RACE PB</span>
                <span className="text-zinc-600">·</span>
                <span className="tabular-nums">
                  Target: <strong className="text-white">{personalGhost.score.toLocaleString()}</strong>
                </span>
              </div>
              <div className="flex items-center gap-3 tabular-nums">
                <span className={sessionScore >= personalGhost.score ? 'text-emerald-400 font-bold' : 'text-amber-300'}>
                  {sessionScore >= personalGhost.score
                    ? `+${(sessionScore - personalGhost.score).toLocaleString()} REKOR BARU`
                    : `-${(personalGhost.score - sessionScore).toLocaleString()} ke PB`}
                </span>
                <button
                  onClick={() => navigate('/studio?tab=replays')}
                  className="text-[11px] text-cyan-400 hover:text-cyan-300 underline cursor-pointer"
                >
                  Replay 3D
                </button>
                <button
                  onClick={() => setIsGhostRaceEnabled(false)}
                  className="text-zinc-500 hover:text-white cursor-pointer"
                  title="Sembunyikan Ghost Pace"
                >
                  <X size={12} />
                </button>
              </div>
            </div>
          )}

          {/* Active Friend Challenge HUD Banner */}
          {activeChallenge && (
            <FriendChallengeBanner
              challenge={activeChallenge}
              currentScore={sessionScore}
            />
          )}

          {/* Active 1v1 Live Multiplayer Room Banner */}
          {activeRoom && (
            <div
              className="w-full max-w-5xl mb-1.5 px-3 py-1.5 rounded-xl bg-zinc-900/90 border border-rose-500/30 flex items-center justify-between gap-2 text-xs font-mono"
              data-testid="multiplayer-live-banner"
            >
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 font-bold text-[10px]">
                  ROOM {activeRoom.code}
                </span>
                <span className="text-zinc-200 font-bold">
                  {activeRoom.host.avatar} {activeRoom.host.name}:{' '}
                  <strong className="text-emerald-400">{activeRoom.host.score}</strong>
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-zinc-400">VS</span>
                <span className="text-zinc-200 font-bold">
                  {activeRoom.guest ? (
                    <>
                      {activeRoom.guest.avatar} {activeRoom.guest.name}:{' '}
                      <strong className="text-rose-400">{activeRoom.guest.score}</strong>
                    </>
                  ) : (
                    <span className="text-amber-400">Menunggu Lawan...</span>
                  )}
                </span>
                <button
                  onClick={() => setActiveRoom(null)}
                  className="text-zinc-500 hover:text-white ml-1 cursor-pointer"
                  title="Keluar Room 1v1"
                >
                  <X size={13} />
                </button>
              </div>
            </div>
          )}

          {/* Main Game Stage & Overlays */}
          <GameHeroCanvas
            activeGame={activeGame}
            GameComponent={GameComponent}
            gameKey={key}
            aspectRatio={gameLayoutConfig.aspectRatio}
            isStartingSession={isStartingSession}
            sessionError={sessionError}
            isRankedMode={isRankedMode}
            isCrtFilter={isCrtFilter}
            isFocusMode={isFocusMode}
            setIsFocusMode={setIsFocusMode}
            hasExistingSave={hasExistingSave}
            setHasExistingSave={setHasExistingSave}
            controlsHint={activeGame.controlsHint || registryItem?.controlsHint}
            onRestart={handleRestart}
            onGameOver={handleWrappedGameOver}
            onScoreUpdate={handleScoreUpdate}
          />

          {/* Virtual Touch Controller Deck for Mobile */}
          <MobileTouchControls visible={!isSidebarOpen} controlType={controls.controlType} />

          {/* Simplified Arcade-Grade HUD Bar */}
          <GameHUDBar
            activeGame={activeGame}
            isRankedMode={isRankedMode}
            setIsRankedMode={setIsRankedMode}
            competitiveInfo={competitiveInfo}
            onRestart={handleRestart}
            onOpenChallengeModal={() => setIsCreateChallengeOpen(true)}
            onOpenMultiplayerModal={() => setIsMultiplayerOpen(true)}
            isFullscreen={isFullscreen}
            onToggleFullscreen={toggleFullscreen}
          />

          {/* Inter-Game Navigation Drawer */}
          {showNavDrawer && (
            <div className="w-full max-w-5xl mt-3 flex-none animate-in fade-in slide-in-from-bottom-2 duration-200">
              <div className="bg-zinc-900 border border-zinc-800 p-4 rounded-2xl relative">
                <button
                  onClick={() => setShowNavDrawer(false)}
                  className="absolute top-3 right-3 text-zinc-500 hover:text-white cursor-pointer"
                >
                  <X size={16} />
                </button>
                <Suspense fallback={null}>
                  <GameNavigationDrawer
                    currentGame={activeGame}
                    allGames={games}
                    recentlyPlayedIds={recentlyPlayed}
                    onSelectGame={(id) => navigate(`/game/${id}`)}
                  />
                </Suspense>
              </div>
            </div>
          )}
        </div>

        {/* Right Community & Leaderboard Sidebar (Drawer toggleable) */}
        {!isFocusMode && isSidebarOpen && (
          <Suspense fallback={null}>
            <GamePageRightSidebar
              activeGame={activeGame}
              profile={profile}
              dailyMissions={dailyMissions}
              currentAmbient={currentAmbient}
              activeTab={activeTab}
              setActiveTab={setActiveTab}
              mobileTab={isSidebarOpen ? 'community' : mobileTab}
              isTheatreMode={false}
              isFullscreen={isFullscreen}
            />
          </Suspense>
        )}
      </div>
    </div>
  );
}
