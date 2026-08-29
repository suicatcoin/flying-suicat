"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Copy,
  LockKeyhole,
  Play,
  RefreshCw,
  ShieldCheck,
  Trophy,
  Volume2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  BIRD_RADIUS,
  BIRD_X,
  FIRST_PIPE_X,
  GAME_HEIGHT,
  GAME_WIDTH,
  GROUND_HEIGHT,
  PIPE_GAP,
  PIPE_SPACING,
  PIPE_WIDTH,
  SCROLL_SPEED,
  STEP_MS,
  createGameState,
  getGapCenter,
  getPipeX,
  stepGame,
  type GameState,
} from "@/lib/game-engine";

type Skin = "cat" | "runner";
type Phase = "idle" | "starting" | "running" | "submitting" | "finished";
type Profile = { username: string; privateCode: string; skin: Skin; bestScore: number };
type Leader = { username: string; score: number; skin: Skin; updatedAt: number };
type ActiveRun = { runId: string; seed: number; startedAt: number };

const PROFILE_KEY = "flying-suicat-private-profile-v1";
const SKINS: Record<Skin, { name: string; image: string; callout: string }> = {
  cat: { name: "suicat", image: "/characters/bearded-cat.png", callout: "OG PILOT" },
  runner: { name: "evan", image: "/characters/sui-runner.png", callout: "SPEED MODE" },
};

function medal(rank: number) {
  if (rank === 1) return "🥇";
  if (rank === 2) return "🥈";
  if (rank === 3) return "🥉";
  return String(rank).padStart(2, "0");
}

function safeMessage(error: unknown) {
  return error instanceof Error ? error.message : "Something went wrong. Try again.";
}

async function readJson(response: Response) {
  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : "Request failed.");
  return data;
}

export function GameArena() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imagesRef = useRef<Partial<Record<Skin, HTMLImageElement>>>({});
  const gameRef = useRef<GameState>(createGameState());
  const runRef = useRef<ActiveRun | null>(null);
  const flapFramesRef = useRef<number[]>([]);
  const pendingFlapRef = useRef(false);
  const phaseRef = useRef<Phase>("idle");
  const skinRef = useRef<Skin>("cat");
  const profileRef = useRef<Profile | null>(null);
  const finishRef = useRef<(state: GameState) => void>(() => undefined);
  const audioRef = useRef<AudioContext | null>(null);

  const [phase, setPhase] = useState<Phase>("idle");
  const [score, setScore] = useState(0);
  const [skin, setSkin] = useState<Skin>("cat");
  const [username, setUsername] = useState("");
  const [codeInput, setCodeInput] = useState("");
  const [showCodeField, setShowCodeField] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [leaders, setLeaders] = useState<Leader[]>([]);
  const [leaderboardLoading, setLeaderboardLoading] = useState(true);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ verified: boolean; isNewBest: boolean; bestScore: number } | null>(null);
  const [codeDialogOpen, setCodeDialogOpen] = useState(false);
  const [startAfterCode, setStartAfterCode] = useState(false);

  const setGamePhase = useCallback((next: Phase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  const saveProfile = useCallback((next: Profile) => {
    profileRef.current = next;
    setProfile(next);
    setUsername(next.username);
    setSkin(next.skin);
    skinRef.current = next.skin;
    localStorage.setItem(PROFILE_KEY, JSON.stringify(next));
  }, []);

  const refreshLeaderboard = useCallback(async () => {
    try {
      const response = await fetch("/api/leaderboard", { cache: "no-store" });
      const data = await readJson(response);
      setLeaders((data.leaderboard as Leader[]) ?? []);
    } catch {
      // Keep the last good leaderboard visible during a transient refresh error.
    } finally {
      setLeaderboardLoading(false);
    }
  }, []);

  useEffect(() => {
    const hydrateTimer = window.setTimeout(() => {
      const saved = localStorage.getItem(PROFILE_KEY);
      if (!saved) return;
      try {
        const parsed = JSON.parse(saved) as Profile;
        if (parsed.username && parsed.privateCode && (parsed.skin === "cat" || parsed.skin === "runner")) {
          saveProfile(parsed);
        }
      } catch {
        localStorage.removeItem(PROFILE_KEY);
      }
    }, 0);
    const initialRefreshTimer = window.setTimeout(refreshLeaderboard, 0);
    const timer = window.setInterval(refreshLeaderboard, 15_000);
    return () => {
      window.clearTimeout(hydrateTimer);
      window.clearTimeout(initialRefreshTimer);
      window.clearInterval(timer);
    };
  }, [refreshLeaderboard, saveProfile]);

  const playTone = useCallback((frequency: number, duration: number, type: OscillatorType = "sine") => {
    try {
      const AudioContextClass = window.AudioContext ??
        (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioContextClass) return;
      const audio = audioRef.current ?? new AudioContextClass();
      audioRef.current = audio;
      const oscillator = audio.createOscillator();
      const gain = audio.createGain();
      oscillator.type = type;
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.055, audio.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + duration);
      oscillator.connect(gain).connect(audio.destination);
      oscillator.start();
      oscillator.stop(audio.currentTime + duration);
    } catch {
      // Audio is optional; gameplay continues when a browser blocks it.
    }
  }, []);

  const queueFlap = useCallback(() => {
    if (phaseRef.current !== "running") return;
    pendingFlapRef.current = true;
    playTone(470, 0.08, "triangle");
  }, [playTone]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code === "Space" || event.code === "ArrowUp") {
        event.preventDefault();
        if (!event.repeat) queueFlap();
      }
    };
    window.addEventListener("keydown", onKeyDown, { passive: false });
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [queueFlap]);

  const drawScene = useCallback((time: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== GAME_WIDTH * dpr || canvas.height !== GAME_HEIGHT * dpr) {
      canvas.width = GAME_WIDTH * dpr;
      canvas.height = GAME_HEIGHT * dpr;
    }
    const context = canvas.getContext("2d");
    if (!context) return;
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    context.clearRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

    const sky = context.createLinearGradient(0, 0, 0, GAME_HEIGHT);
    sky.addColorStop(0, "#081a46");
    sky.addColorStop(0.55, "#0b60b5");
    sky.addColorStop(1, "#45d5e8");
    context.fillStyle = sky;
    context.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

    context.save();
    context.globalAlpha = 0.24;
    context.fillStyle = "#a8fbff";
    context.beginPath();
    context.arc(305, 110, 74, 0, Math.PI * 2);
    context.fill();
    context.globalAlpha = 0.13;
    context.beginPath();
    context.arc(305, 110, 108, 0, Math.PI * 2);
    context.fill();
    context.restore();

    for (let i = 0; i < 18; i += 1) {
      const x = (i * 79 + time * 0.018) % (GAME_WIDTH + 40) - 20;
      const y = 65 + ((i * 47) % 360);
      context.globalAlpha = 0.17 + (i % 3) * 0.07;
      context.fillStyle = "#d9ffff";
      context.fillRect(x, y, i % 2 ? 3 : 2, i % 2 ? 3 : 2);
    }
    context.globalAlpha = 1;

    const game = gameRef.current;
    const inRun = phaseRef.current === "running" || phaseRef.current === "submitting" || phaseRef.current === "finished";
    const frame = inRun ? game.frame : 0;
    const distance = (frame * STEP_MS * SCROLL_SPEED) / 1000;

    context.save();
    context.globalAlpha = 0.22;
    context.fillStyle = "#05235b";
    for (let i = 0; i < 10; i += 1) {
      const width = 26 + (i % 3) * 11;
      const x = ((i * 61 - distance * 0.25) % 510) - 50;
      const height = 65 + (i % 4) * 25;
      context.fillRect(x, GAME_HEIGHT - GROUND_HEIGHT - height, width, height);
      context.fillStyle = "#54f3ff";
      for (let windowY = GAME_HEIGHT - GROUND_HEIGHT - height + 14; windowY < GAME_HEIGHT - GROUND_HEIGHT - 8; windowY += 18) {
        context.fillRect(x + 7, windowY, 3, 6);
      }
      context.fillStyle = "#05235b";
    }
    context.restore();

    const pipeGradient = context.createLinearGradient(0, 0, PIPE_WIDTH, 0);
    pipeGradient.addColorStop(0, "#143674");
    pipeGradient.addColorStop(0.5, "#21d9f1");
    pipeGradient.addColorStop(1, "#0a2b68");
    const visibleStart = Math.max(0, Math.floor((distance - FIRST_PIPE_X) / PIPE_SPACING) - 1);

    for (let index = visibleStart; index <= visibleStart + 5; index += 1) {
      const x = getPipeX(frame, index);
      if (x < -PIPE_WIDTH - 20 || x > GAME_WIDTH + 20) continue;
      const center = getGapCenter(runRef.current?.seed ?? 77621, index);
      const gapTop = center - PIPE_GAP / 2;
      const gapBottom = center + PIPE_GAP / 2;

      context.save();
      context.shadowColor = "rgba(45, 242, 255, .58)";
      context.shadowBlur = 14;
      context.fillStyle = pipeGradient;
      context.fillRect(x, 0, PIPE_WIDTH, gapTop - 10);
      context.fillRect(x, gapBottom + 10, PIPE_WIDTH, GAME_HEIGHT - GROUND_HEIGHT - gapBottom - 10);
      context.fillStyle = "#62f5ff";
      context.beginPath();
      context.roundRect(x - 7, gapTop - 20, PIPE_WIDTH + 14, 20, 7);
      context.fill();
      context.beginPath();
      context.roundRect(x - 7, gapBottom, PIPE_WIDTH + 14, 20, 7);
      context.fill();
      context.fillStyle = "rgba(255,255,255,.42)";
      context.fillRect(x + 10, 0, 5, Math.max(0, gapTop - 20));
      context.fillRect(x + 10, gapBottom + 20, 5, GAME_HEIGHT - GROUND_HEIGHT - gapBottom - 20);
      context.restore();
    }

    const ground = context.createLinearGradient(0, GAME_HEIGHT - GROUND_HEIGHT, 0, GAME_HEIGHT);
    ground.addColorStop(0, "#a7f8ff");
    ground.addColorStop(0.12, "#1ad5ed");
    ground.addColorStop(0.14, "#092659");
    ground.addColorStop(1, "#030d28");
    context.fillStyle = ground;
    context.fillRect(0, GAME_HEIGHT - GROUND_HEIGHT, GAME_WIDTH, GROUND_HEIGHT);
    context.strokeStyle = "rgba(73,238,255,.35)";
    context.lineWidth = 1;
    for (let x = -30 + ((-distance * 1.2) % 30); x < GAME_WIDTH + 30; x += 30) {
      context.beginPath();
      context.moveTo(x, GAME_HEIGHT);
      context.lineTo(x + 32, GAME_HEIGHT - GROUND_HEIGHT);
      context.stroke();
    }

    const idle = phaseRef.current === "idle" || phaseRef.current === "starting";
    const birdY = idle ? 296 + Math.sin(time / 330) * 8 : game.y;
    const image = imagesRef.current[skinRef.current];
    if (image?.complete) {
      const size = skinRef.current === "cat" ? 82 : 86;
      const rotation = idle ? -0.06 : Math.max(-0.35, Math.min(0.72, game.velocityY / 650));
      context.save();
      context.translate(BIRD_X, birdY);
      context.rotate(rotation);
      context.shadowColor = "rgba(0,0,0,.28)";
      context.shadowBlur = 12;
      context.drawImage(image, -size / 2, -size / 2, size, size);
      context.restore();
    } else {
      context.fillStyle = "#ffb31a";
      context.beginPath();
      context.arc(BIRD_X, birdY, BIRD_RADIUS, 0, Math.PI * 2);
      context.fill();
    }

    if (phaseRef.current === "running" || phaseRef.current === "submitting") {
      context.save();
      context.font = "900 52px Arial Black, Arial, sans-serif";
      context.textAlign = "center";
      context.lineWidth = 8;
      context.strokeStyle = "rgba(3,13,40,.5)";
      context.strokeText(String(game.score), GAME_WIDTH / 2, 78);
      context.fillStyle = "#ffffff";
      context.fillText(String(game.score), GAME_WIDTH / 2, 78);
      context.restore();
    }
  }, []);

  useEffect(() => {
    (Object.keys(SKINS) as Skin[]).forEach((key) => {
      const image = new window.Image();
      image.src = SKINS[key].image;
      imagesRef.current[key] = image;
    });

    let animationFrame = 0;
    let last = performance.now();
    let accumulator = 0;
    const tick = (now: number) => {
      const delta = Math.min(50, now - last);
      last = now;
      if (phaseRef.current === "running") {
        accumulator += delta;
        while (accumulator >= STEP_MS && phaseRef.current === "running") {
          const shouldFlap = pendingFlapRef.current;
          pendingFlapRef.current = false;
          const nextFrame = gameRef.current.frame + 1;
          if (shouldFlap) flapFramesRef.current.push(nextFrame);
          const previousScore = gameRef.current.score;
          gameRef.current = stepGame(gameRef.current, runRef.current?.seed ?? 0, shouldFlap);
          if (gameRef.current.score !== previousScore) {
            setScore(gameRef.current.score);
            playTone(760, 0.12, "sine");
          }
          if (!gameRef.current.alive) {
            playTone(105, 0.28, "sawtooth");
            setGamePhase("submitting");
            finishRef.current(gameRef.current);
          }
          accumulator -= STEP_MS;
        }
      } else {
        accumulator = 0;
      }
      drawScene(now);
      animationFrame = requestAnimationFrame(tick);
    };
    animationFrame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(animationFrame);
  }, [drawScene, playTone, setGamePhase]);

  const finishRun = useCallback(async (finalState: GameState) => {
    const activeRun = runRef.current;
    const activeProfile = profileRef.current;
    if (!activeRun || !activeProfile) {
      setError("The run could not be verified.");
      setGamePhase("finished");
      return;
    }

    try {
      const response = await fetch("/api/runs/finish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: activeProfile.username,
          privateCode: activeProfile.privateCode,
          runId: activeRun.runId,
          score: finalState.score,
          durationFrames: finalState.frame,
          flapFrames: flapFramesRef.current,
        }),
      });
      const data = await readJson(response);
      const bestScore = Number(data.bestScore ?? finalState.score);
      const nextProfile = { ...activeProfile, bestScore };
      saveProfile(nextProfile);
      setResult({
        verified: Boolean(data.verified),
        isNewBest: Boolean(data.isNewBest),
        bestScore,
      });
      setError("");
      await refreshLeaderboard();
    } catch (submitError) {
      setResult({ verified: false, isNewBest: false, bestScore: activeProfile.bestScore });
      setError(safeMessage(submitError));
    } finally {
      setGamePhase("finished");
    }
  }, [refreshLeaderboard, saveProfile, setGamePhase]);

  useEffect(() => {
    finishRef.current = finishRun;
  }, [finishRun]);

  const startRun = useCallback(async (activeProfile: Profile) => {
    setError("");
    setResult(null);
    setGamePhase("starting");
    try {
      const response = await fetch("/api/runs/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: activeProfile.username,
          privateCode: activeProfile.privateCode,
        }),
      });
      const data = await readJson(response);
      runRef.current = {
        runId: String(data.runId),
        seed: Number(data.seed),
        startedAt: Number(data.startedAt),
      };
      gameRef.current = createGameState();
      flapFramesRef.current = [];
      pendingFlapRef.current = true;
      setScore(0);
      setGamePhase("running");
      playTone(330, 0.08, "triangle");
    } catch (startError) {
      setError(safeMessage(startError));
      setGamePhase("idle");
    }
  }, [playTone, setGamePhase]);

  const preparePlayer = useCallback(async () => {
    if (phaseRef.current === "starting") return;
    setError("");
    const normalizedUsername = username.trim();
    const savedMatches = profileRef.current?.username.toLocaleLowerCase() === normalizedUsername.toLocaleLowerCase();
    const effectiveCode = savedMatches ? profileRef.current?.privateCode ?? "" : codeInput.trim();
    setGamePhase("starting");

    try {
      const response = await fetch("/api/player", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: normalizedUsername, privateCode: effectiveCode, skin }),
      });
      const data = await readJson(response);
      const playerData = data.player as { username: string; skin: Skin; bestScore: number };
      const nextProfile: Profile = {
        username: playerData.username,
        privateCode: typeof data.privateCode === "string" ? data.privateCode : effectiveCode,
        skin: playerData.skin,
        bestScore: Number(playerData.bestScore ?? 0),
      };
      saveProfile(nextProfile);
      if (data.newPlayer) {
        setStartAfterCode(true);
        setCodeDialogOpen(true);
        setGamePhase("idle");
      } else {
        await startRun(nextProfile);
      }
    } catch (playerError) {
      const message = safeMessage(playerError);
      setError(message);
      if (message.includes("private code") || message.includes("taken")) setShowCodeField(true);
      setGamePhase("idle");
    }
  }, [codeInput, saveProfile, setGamePhase, skin, startRun, username]);

  const chooseSkin = (next: Skin) => {
    if (phaseRef.current === "running" || phaseRef.current === "submitting") return;
    setSkin(next);
    skinRef.current = next;
  };

  const copyCode = async () => {
    if (!profileRef.current?.privateCode) return;
    await navigator.clipboard?.writeText(profileRef.current.privateCode);
  };

  return (
    <main className="site-shell">
      <header className="topbar">
        <div className="brand-lockup">
          <div className="brand-mark"><img src="/brand/suicat-logo.jpg" alt="" /></div>
          <div>
            <p className="eyebrow">SUI COMMUNITY ARCADE</p>
            <h1>flying-<span>suicat</span></h1>
          </div>
        </div>
        <div className="header-actions">
          <div className="live-chip"><span /> TOP 100 LIVE</div>
          {profile && (
            <Button variant="outline" className="code-button" onClick={() => { setStartAfterCode(false); setCodeDialogOpen(true); }}>
              <LockKeyhole /> My code
            </Button>
          )}
        </div>
      </header>

      <section className="arena-grid" aria-label="flying-suicat game and leaderboard">
        <div className="play-column">
          <div className="game-frame">
            <div className="game-statusbar">
              <span><Volume2 /> TAP · CLICK · SPACE</span>
              <strong>{profile ? `@${profile.username}` : "GUEST PILOT"}</strong>
            </div>
            <div className="canvas-wrap">
              <canvas
                ref={canvasRef}
                className="game-canvas"
                aria-label="flying-suicat game area"
                onPointerDown={(event) => {
                  if (phaseRef.current === "running") {
                    event.preventDefault();
                    queueFlap();
                  }
                }}
              />

              {(phase === "idle" || phase === "starting" || phase === "finished") && (
                <div className="game-overlay" onPointerDown={(event) => event.stopPropagation()}>
                  {phase === "finished" ? (
                    <div className="result-card">
                      <p className="overlay-kicker">RUN COMPLETE</p>
                      <div className="final-score">{score}</div>
                      <p className="result-label">
                        {result?.verified ? <><ShieldCheck /> Verified score</> : <>Score not verified</>}
                      </p>
                      {result?.isNewBest && <div className="new-best">NEW PERSONAL BEST</div>}
                      <div className="best-line">BEST <strong>{result?.bestScore ?? profile?.bestScore ?? 0}</strong></div>
                      {error && <p className="form-error" role="alert">{error}</p>}
                      <Button className="launch-button" onClick={() => profile && startRun(profile)}>
                        <RefreshCw /> Fly again
                      </Button>
                    </div>
                  ) : (
                    <div className="start-card">
                      <p className="overlay-kicker">CHOOSE YOUR PILOT</p>
                      <div className="skin-grid" role="radiogroup" aria-label="Choose a character">
                        {(Object.keys(SKINS) as Skin[]).map((key) => (
                          <button
                            key={key}
                            type="button"
                            role="radio"
                            aria-checked={skin === key}
                            className={`skin-card ${skin === key ? "selected" : ""}`}
                            onClick={() => chooseSkin(key)}
                          >
                            <span className="skin-callout">{SKINS[key].callout}</span>
                            <img src={SKINS[key].image} alt="" />
                            <strong>{SKINS[key].name}</strong>
                          </button>
                        ))}
                      </div>

                      <label className="field-label" htmlFor="player-name">PLAYER NAME</label>
                      <Input
                        id="player-name"
                        value={username}
                        maxLength={18}
                        autoComplete="nickname"
                        placeholder="3–18 characters"
                        className="player-input"
                        onChange={(event) => setUsername(event.target.value)}
                      />
                      {showCodeField && (
                        <>
                          <label className="field-label" htmlFor="private-code">PRIVATE PLAYER CODE</label>
                          <Input
                            id="private-code"
                            value={codeInput}
                            autoCapitalize="characters"
                            autoComplete="off"
                            placeholder="SF-XXXX-XXXX"
                            className="player-input code-input"
                            onChange={(event) => setCodeInput(event.target.value.toUpperCase())}
                          />
                        </>
                      )}
                      {!showCodeField && !profile && (
                        <button className="text-action" type="button" onClick={() => setShowCodeField(true)}>
                          Already have a private code?
                        </button>
                      )}
                      {profile && (
                        <button className="text-action" type="button" onClick={() => { setUsername(""); setCodeInput(""); setShowCodeField(true); }}>
                          Switch player
                        </button>
                      )}
                      {error && <p className="form-error" role="alert">{error}</p>}
                      <Button className="launch-button" disabled={phase === "starting"} onClick={preparePlayer}>
                        {phase === "starting" ? <RefreshCw className="spin" /> : <Play />}
                        {phase === "starting" ? "Preparing run…" : "Start verified run"}
                      </Button>
                      <p className="microcopy"><ShieldCheck /> Results are checked before entering the Top 100.</p>
                    </div>
                  )}
                </div>
              )}

              {phase === "submitting" && (
                <div className="verify-strip"><RefreshCw className="spin" /> VERIFYING SCORE</div>
              )}
            </div>
          </div>

          <div className="trust-row">
            <span><ShieldCheck /> Server-checked runs</span>
            <span><LockKeyhole /> Private player codes</span>
            <span><Trophy /> Global Top 100</span>
          </div>
        </div>

        <aside className="leaderboard-panel" aria-labelledby="leaderboard-title">
          <div className="leaderboard-titlebar">
            <div>
              <p className="eyebrow">GLOBAL RANKING</p>
              <h2 id="leaderboard-title"><Trophy /> TOP 100</h2>
            </div>
            <button type="button" className="refresh-button" onClick={refreshLeaderboard} aria-label="Refresh leaderboard">
              <RefreshCw />
            </button>
          </div>
          <div className="leaderboard-scroll">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="rank-cell">RANK</TableHead>
                  <TableHead>PILOT</TableHead>
                  <TableHead className="score-cell">SCORE</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {leaders.map((leader, index) => (
                  <TableRow key={`${leader.username}-${index}`} className={index < 3 ? `podium rank-${index + 1}` : ""}>
                    <TableCell className="rank-cell"><span className="rank-badge">{medal(index + 1)}</span></TableCell>
                    <TableCell>
                      <div className="leader-name">
                        <img src={SKINS[leader.skin === "runner" ? "runner" : "cat"].image} alt="" />
                        <span>@{leader.username}</span>
                      </div>
                    </TableCell>
                    <TableCell className="score-cell">{leader.score.toLocaleString()}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {leaderboardLoading && <div className="empty-board"><RefreshCw className="spin" /> Loading the arena…</div>}
            {!leaderboardLoading && leaders.length === 0 && (
              <div className="empty-board"><Trophy /> No verified scores yet.<br />The first crown is waiting.</div>
            )}
          </div>
          <div className="leaderboard-footer">
            <span className="pulse-dot" /> Updates every 15 seconds
          </div>
        </aside>
      </section>

      <Dialog open={codeDialogOpen} onOpenChange={setCodeDialogOpen}>
        <DialogContent className="code-dialog" showCloseButton={!startAfterCode}>
          <DialogHeader>
            <div className="dialog-icon"><LockKeyhole /></div>
            <DialogTitle>{startAfterCode ? "Save your private player code" : "Your private player code"}</DialogTitle>
            <DialogDescription>
              This code is never shown on the leaderboard. Keep it safe—you need it to use this player name on another device.
            </DialogDescription>
          </DialogHeader>
          <button type="button" className="private-code" onClick={copyCode}>
            <span>{profile?.privateCode ?? "—"}</span><Copy />
          </button>
          <div className="privacy-note"><ShieldCheck /> Visible only here; game administrators can verify it securely.</div>
          <DialogFooter>
            <Button className="launch-button" onClick={async () => {
              setCodeDialogOpen(false);
              if (startAfterCode && profileRef.current) {
                setStartAfterCode(false);
                await startRun(profileRef.current);
              }
            }}>
              {startAfterCode ? <><Play /> Saved — play now</> : "Done"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </main>
  );
}
