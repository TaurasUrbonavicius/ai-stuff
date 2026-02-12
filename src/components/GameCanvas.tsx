import React, { useEffect, useRef, useState } from "react";

const CANVAS_WIDTH = 800;
const CANVAS_HEIGHT = 600;

const GRAVITY = 0.6;
const FLAP_VELOCITY = -10;
const BIRD_RADIUS = 16;
const PIPE_WIDTH = 80;
const PIPE_GAP = 230; // px
const PIPE_SPEED = 2.5; // px per frame
const PIPE_SPAWN_MIN = 1300; // ms
const PIPE_SPAWN_MAX = 2600; // ms
const PIPE_MIN_H_SPACING = 300; // px

type Pipe = { x: number; gapY: number; passed?: boolean };
type Building = { x: number; w: number; h: number; depth: number; windows: { x: number; y: number; w: number; h: number }[] };
type Cloud = { x: number; y: number; w: number; h: number; speed: number };
type HighScore = { name: string; score: number; date: string };

export default function GameCanvas(): JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);

  const birdX = CANVAS_WIDTH * 0.25;
  const birdYRef = useRef<number>(CANVAS_HEIGHT / 2);
  const velRef = useRef<number>(0);

  const pipesRef = useRef<Pipe[]>([]);
  const lastSpawnRef = useRef<number>(0);
  const nextSpawnRef = useRef<number>(PIPE_SPAWN_MIN);
  const runningRef = useRef<boolean>(false);

  const [gameOver, setGameOver] = useState(false);
  const gameOverRef = useRef<boolean>(false);
  const [showNamePrompt, setShowNamePrompt] = useState(false);
  const showNamePromptRef = useRef<boolean>(false);

  const [nameInput, setNameInput] = useState("");
  const scoreRef = useRef<number>(0);
  const [, setScoreUi] = useState(0);

  const buildingsRef = useRef<Building[]>([]);
  const cloudsRef = useRef<Cloud[]>([]);
  const birdAngleRef = useRef<number>(0);

  const [highScores, setHighScores] = useState<HighScore[]>([]);
  const HIGH_KEY = "flappy_highscores_v1";
  const SPEED_KEY = "flappy_speed_mult_v1";
  const MODE_KEY = "flappy_speed_mode_v1";
  const [speedMultiplier, setSpeedMultiplier] = useState<number>(1);
  const [showSettings, setShowSettings] = useState<boolean>(false);
  const [mode, setMode] = useState<"simple" | "harder" | "custom">("custom");
  const speedRef = useRef<number>(1);

  const audioCtxRef = useRef<AudioContext | null>(null);
  function ensureAudio() {
    if (!audioCtxRef.current) {
      try {
        audioCtxRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
      } catch (e) {
        audioCtxRef.current = null;
      }
    }
  }
  function playBeep(freq = 440, duration = 80) {
    ensureAudio();
    const ctx = audioCtxRef.current;
    if (!ctx) return;
    if (ctx.state === "suspended") ctx.resume();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = "sine";
    o.frequency.value = freq;
    g.gain.value = 0.08;
    o.connect(g);
    g.connect(ctx.destination);
    o.start();
    const t = ctx.currentTime;
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration / 1000);
    o.stop(t + duration / 1000 + 0.02);
  }

  function flap() {
    velRef.current = FLAP_VELOCITY;
    playBeep(900, 60);
  }

  function loadHighScores(): HighScore[] {
    try {
      const raw = localStorage.getItem(HIGH_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as HighScore[];
      setHighScores(parsed);
      return parsed;
    } catch (e) {
      return [];
    }
  }
  function saveHighScores(list: HighScore[]) {
    try {
      const toSave = list.slice(0, 10);
      localStorage.setItem(HIGH_KEY, JSON.stringify(toSave));
      setHighScores(toSave);
    } catch (e) {
      // ignore
    }
  }

  function persistSpeed(mult: number) {
    try {
      localStorage.setItem(SPEED_KEY, String(mult));
    } catch (e) {
      // ignore
    }
  }

  function persistMode(m: "simple" | "harder" | "custom") {
    try {
      localStorage.setItem(MODE_KEY, m);
    } catch (e) {
      // ignore
    }
  }

  function spawnPipe(now: number) {
    const minGapTop = 60;
    const maxGapTop = CANVAS_HEIGHT - PIPE_GAP - 60;
    const gapY = Math.floor(Math.random() * (maxGapTop - minGapTop + 1)) + minGapTop;
    const offset = Math.floor(Math.random() * 80) + 40; // base offset
    let xPos = CANVAS_WIDTH + offset;
    const last = pipesRef.current[pipesRef.current.length - 1];
    if (last) {
      const minX = last.x + PIPE_MIN_H_SPACING;
      if (xPos < minX) xPos = minX;
    }
    pipesRef.current.push({ x: xPos, gapY, passed: false });
    lastSpawnRef.current = now;
    // adjust next spawn delay by speed multiplier (faster forward -> shorter delays)
    const baseDelay = Math.floor(Math.random() * (PIPE_SPAWN_MAX - PIPE_SPAWN_MIN + 1)) + PIPE_SPAWN_MIN;
    nextSpawnRef.current = Math.max(300, Math.floor(baseDelay / Math.max(0.01, speedRef.current)));
  }

  function resetGame() {
    if (showNamePromptRef.current) return; // block restart while prompting
    birdYRef.current = CANVAS_HEIGHT / 2;
    velRef.current = 0;
    pipesRef.current = [];
    lastSpawnRef.current = performance.now();
    const initialDelay = Math.floor(Math.random() * (PIPE_SPAWN_MAX - PIPE_SPAWN_MIN + 1)) + PIPE_SPAWN_MIN;
    nextSpawnRef.current = Math.max(300, Math.floor(initialDelay / Math.max(0.01, speedRef.current)));
    scoreRef.current = 0;
    setScoreUi(0);
    setGameOver(false);
    runningRef.current = true;
    birdAngleRef.current = 0;

    // init buildings
    const buildings: Building[] = [];
    let cursor = 0;
    const count = 26;
    for (let i = 0; i < count; i++) {
      const depth = Math.random() * 0.7 + 0.15;
      const w = Math.floor(Math.random() * 80) + 40;
      const h = Math.floor(Math.random() * (CANVAS_HEIGHT / 3)) + 60;
      const gap = Math.floor(Math.random() * 40) + 20;
      const x = cursor;
      cursor += w + gap;
      const windows: { x: number; y: number; w: number; h: number }[] = [];
      for (let wx = 6; wx < w - 6; wx += 12) {
        for (let wy = 8; wy < h - 8; wy += 14) {
          if (Math.random() > 0.6) continue;
          windows.push({ x: wx, y: wy, w: 6, h: 8 });
        }
      }
      buildings.push({ x: x + Math.floor(Math.random() * 120), w, h, depth, windows });
    }
    buildingsRef.current = buildings;

    // init clouds
    const clouds: Cloud[] = [];
    for (let i = 0; i < 8; i++) {
      const w = 80 + Math.random() * 120;
      const h = 30 + Math.random() * 20;
      const x = Math.random() * CANVAS_WIDTH;
      const y = 40 + Math.random() * (CANVAS_HEIGHT / 3);
      const speed = 0.2 + Math.random() * 0.6;
      clouds.push({ x, y, w, h, speed });
    }
    cloudsRef.current = clouds;

    if (!rafRef.current) rafRef.current = requestAnimationFrame(loop);
  }

  function endGame() {
    runningRef.current = false;
    setGameOver(true);
    playBeep(120, 400);
    birdAngleRef.current = Math.PI / 2;
    // check high-score eligibility (threshold: 5)
    setTimeout(() => {
      const s = scoreRef.current;
      const loaded = loadHighScores();
      if (s >= 5) {
        const isWorthy = loaded.length < 10 || s > (loaded[loaded.length - 1]?.score ?? -1);
        if (isWorthy) setShowNamePrompt(true);
      }
    }, 60);
  }

  function loop(time = performance.now()) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // physics
    velRef.current += GRAVITY;
    birdYRef.current += velRef.current;

    // compute effective speed based on selected mode
    if (mode === "simple") {
      speedRef.current = 1;
    } else if (mode === "custom") {
      speedRef.current = Math.max(0.01, speedMultiplier);
    } else if (mode === "harder") {
      // increases by 0.01 per score point
      speedRef.current = Math.max(0.01, 1 + (scoreRef.current || 0) * 0.01);
    }

    // bird angle target
    if (!gameOver) {
      const maxTilt = Math.PI / 4;
      const velForMax = 12;
      const target = Math.max(-maxTilt, Math.min(maxTilt, (velRef.current / velForMax) * maxTilt));
      birdAngleRef.current += (target - birdAngleRef.current) * 0.08;
    }

    // spawn
    if (time - lastSpawnRef.current > nextSpawnRef.current) spawnPipe(time);

    // clouds move
    for (const c of cloudsRef.current) {
      c.x -= c.speed * speedRef.current;
      if (c.x + c.w < -50) {
        c.x = CANVAS_WIDTH + Math.random() * 200;
        c.y = 40 + Math.random() * (CANVAS_HEIGHT / 3);
        c.w = 80 + Math.random() * 120;
        c.h = 30 + Math.random() * 30;
        c.speed = 0.2 + Math.random() * 0.6;
      }
    }

    // buildings move
    for (const b of buildingsRef.current) {
      const speed = (0.25 + 1.3 * (1 - b.depth)) * speedRef.current;
      b.x -= speed;
      if (b.x + b.w < -80) {
        b.x = CANVAS_WIDTH + Math.random() * 200;
        b.w = Math.floor(Math.random() * 80) + 40;
        b.h = Math.floor(Math.random() * (CANVAS_HEIGHT / 3)) + 60;
        b.depth = Math.random() * 0.7 + 0.15;
        const windows: { x: number; y: number; w: number; h: number }[] = [];
        for (let wx = 6; wx < b.w - 6; wx += 12) {
          for (let wy = 8; wy < b.h - 8; wy += 14) {
            if (Math.random() > 0.6) continue;
            windows.push({ x: wx, y: wy, w: 6, h: 8 });
          }
        }
        b.windows = windows;
      }
    }

    // pipes move + score
    for (const pipe of pipesRef.current) {
      pipe.x -= PIPE_SPEED * speedRef.current;
      if (!pipe.passed && pipe.x + PIPE_WIDTH < birdX) {
        pipe.passed = true;
        scoreRef.current += 1;
        setScoreUi(scoreRef.current);
        playBeep(1200, 40);
      }
    }
    pipesRef.current = pipesRef.current.filter((p) => p.x + PIPE_WIDTH > -50);

    // collisions
    for (const pipe of pipesRef.current) {
      const inX = birdX + BIRD_RADIUS > pipe.x && birdX - BIRD_RADIUS < pipe.x + PIPE_WIDTH;
      if (inX) {
        if (birdYRef.current - BIRD_RADIUS < pipe.gapY || birdYRef.current + BIRD_RADIUS > pipe.gapY + PIPE_GAP) {
          endGame();
        }
      }
    }
    if (birdYRef.current - BIRD_RADIUS < 0 || birdYRef.current + BIRD_RADIUS > CANVAS_HEIGHT) endGame();

    // draw
    ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    const grad = ctx.createLinearGradient(0, 0, 0, CANVAS_HEIGHT);
    grad.addColorStop(0, "#87CEEB");
    grad.addColorStop(0.6, "#a6d8ff");
    grad.addColorStop(1, "#cfefff");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    // clouds behind
    for (const c of cloudsRef.current) {
      ctx.save();
      ctx.globalAlpha = 0.95;
      ctx.fillStyle = "#ffffff";
      const cx = Math.round(c.x);
      const cy = Math.round(c.y);
      ctx.beginPath();
      ctx.ellipse(cx, cy, c.w * 0.6, c.h, 0, 0, Math.PI * 2);
      ctx.ellipse(cx + c.w * 0.35, cy + 6, c.w * 0.45, c.h * 0.9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // buildings
    for (const b of buildingsRef.current.slice().sort((a, b) => a.depth - b.depth)) {
      const shade = 60 + Math.floor((1 - b.depth) * 110);
      ctx.fillStyle = `rgb(${shade},${shade},${shade + 10})`;
      const bx = Math.round(b.x);
      const by = CANVAS_HEIGHT - 40 - b.h;
      ctx.beginPath();
      const radius = 6 + Math.floor((1 - b.depth) * 8);
      ctx.moveTo(bx + radius, by);
      ctx.lineTo(bx + b.w - radius, by);
      ctx.quadraticCurveTo(bx + b.w, by, bx + b.w, by + radius);
      ctx.lineTo(bx + b.w, by + b.h);
      ctx.lineTo(bx, by + b.h);
      ctx.lineTo(bx, by + radius);
      ctx.quadraticCurveTo(bx, by, bx + radius, by);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = `rgba(255,255,200,${0.06 + (1 - b.depth) * 0.18})`;
      for (const w of b.windows) ctx.fillRect(bx + w.x, by + w.y, w.w, w.h);
    }

    // ground
    ctx.fillStyle = "#70c24a";
    ctx.fillRect(0, CANVAS_HEIGHT - 40, CANVAS_WIDTH, 40);

    // grass blades
    ctx.fillStyle = "#4aa23a";
    for (let gx = 0; gx < CANVAS_WIDTH; gx += 8) {
      const h = 6 + (Math.sin((gx + (performance.now() % 1000)) / 60) + 1) * 3;
      ctx.beginPath();
      ctx.moveTo(gx, CANVAS_HEIGHT - 40);
      ctx.lineTo(gx + 4, CANVAS_HEIGHT - 40 - h);
      ctx.lineTo(gx + 8, CANVAS_HEIGHT - 40);
      ctx.fill();
    }

    // pipes (detailed)
    for (const pipe of pipesRef.current) {
      const gx = pipe.x;
      const gyTop = 0;
      const gyBottom = pipe.gapY;
      const gyTop2 = pipe.gapY + PIPE_GAP;
      const gyBottom2 = CANVAS_HEIGHT - 40;
      const gradTop = ctx.createLinearGradient(gx, 0, gx + PIPE_WIDTH, 0);
      gradTop.addColorStop(0, "#2aa06a");
      gradTop.addColorStop(0.5, "#257f58");
      gradTop.addColorStop(1, "#2aa06a");
      ctx.fillStyle = gradTop;
      ctx.fillRect(pipe.x, gyTop, PIPE_WIDTH, gyBottom);
      const gradBot = ctx.createLinearGradient(gx, 0, gx + PIPE_WIDTH, 0);
      gradBot.addColorStop(0, "#2aa06a");
      gradBot.addColorStop(0.5, "#257f58");
      gradBot.addColorStop(1, "#2aa06a");
      ctx.fillStyle = gradBot;
      ctx.fillRect(pipe.x, gyTop2, PIPE_WIDTH, gyBottom2 - gyTop2);
      ctx.strokeStyle = "#1f5e3d";
      ctx.lineWidth = 3;
      ctx.strokeRect(pipe.x + 1, gyTop + 1, PIPE_WIDTH - 2, gyBottom - 1);
      ctx.strokeRect(pipe.x + 1, gyTop2 + 1, PIPE_WIDTH - 2, gyBottom2 - gyTop2 - 1);
      ctx.fillStyle = "#d6f3df";
      for (let ry = 12; ry < gyBottom - 12; ry += 28) {
        ctx.beginPath();
        ctx.arc(pipe.x + 8, ry, 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(pipe.x + PIPE_WIDTH - 8, ry, 3, 0, Math.PI * 2);
        ctx.fill();
      }
      for (let ry = gyTop2 + 12; ry < gyBottom2 - 12; ry += 28) {
        ctx.beginPath();
        ctx.arc(pipe.x + 8, ry, 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(pipe.x + PIPE_WIDTH - 8, ry, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // bird (detailed, rotated)
    ctx.save();
    ctx.translate(birdX, birdYRef.current);
    ctx.rotate(birdAngleRef.current);
    ctx.beginPath();
    ctx.fillStyle = "#FFD54F";
    ctx.ellipse(0, 0, BIRD_RADIUS * 1.4, BIRD_RADIUS, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.closePath();
    ctx.save();
    ctx.translate(-4, 0);
    ctx.rotate(-0.45);
    ctx.beginPath();
    ctx.fillStyle = "#FFB74D";
    ctx.ellipse(0, 0, BIRD_RADIUS * 0.7, BIRD_RADIUS * 0.35, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.closePath();
    ctx.restore();
    ctx.beginPath();
    ctx.fillStyle = "#ff8a00";
    const beakOffset = BIRD_RADIUS * 1.1;
    ctx.moveTo(beakOffset, -4);
    ctx.lineTo(beakOffset + 12, 0);
    ctx.lineTo(beakOffset, 6);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.fillStyle = "#000";
    ctx.arc(6, -4, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.closePath();
    ctx.restore();

    // score HUD
    ctx.fillStyle = "#ffffff";
    ctx.font = "30px sans-serif";
    ctx.fillText(String(scoreRef.current), CANVAS_WIDTH - 60, 40);

    // high score overlay is rendered as DOM; remove canvas HUD to avoid duplication

    // loop
    if (runningRef.current) rafRef.current = requestAnimationFrame(loop);
    else {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    }
  }

  useEffect(() => {
    runningRef.current = false;
    setGameOver(false);
    loadHighScores();
    // load speed multiplier + mode from storage
    try {
      const raw = localStorage.getItem(SPEED_KEY);
      if (raw) {
        const v = Number(raw);
        setSpeedMultiplier(v);
        speedRef.current = v;
      }
      const rm = localStorage.getItem(MODE_KEY) as "simple" | "harder" | "custom" | null;
      if (rm === "simple" || rm === "harder" || rm === "custom") {
        setMode(rm);
      }
    } catch (e) {
      /* ignore */
    }

    function handleKey(e: KeyboardEvent) {
      if (e.code === "Space" || e.key === " ") {
        e.preventDefault();
        if (showNamePromptRef.current) return; // block input while prompting
        if (!runningRef.current && !gameOverRef.current) {
          resetGame();
          return;
        }
        if (gameOverRef.current) return;
        flap();
      }
    }

    window.addEventListener("keydown", handleKey);
    return () => {
      window.removeEventListener("keydown", handleKey);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // keep refs in sync with state
  useEffect(() => {
    gameOverRef.current = gameOver;
    showNamePromptRef.current = showNamePrompt;
  }, [gameOver, showNamePrompt]);

  return (
    <div style={{ display: "flex", justifyContent: "center", alignItems: "center", padding: 20 }}>
      <div style={{ position: "relative", width: CANVAS_WIDTH, height: CANVAS_HEIGHT }}>
        <canvas ref={canvasRef} width={CANVAS_WIDTH} height={CANVAS_HEIGHT} style={{ display: "block", border: "4px solid #333", borderRadius: 8 }} />

        {!runningRef.current && !gameOver && (
          <div style={{ position: "absolute", left: 0, top: 0, width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", pointerEvents: "none" }}>
            <div style={{ pointerEvents: "auto", textAlign: "center", background: "rgba(0,0,0,0.35)", color: "white", padding: 20, borderRadius: 8 }}>
              <div style={{ fontSize: 28, marginBottom: 8 }}>Flappy — Press Space to Start</div>
              <div style={{ fontSize: 14 }}>Space = flap</div>
            </div>
          </div>
        )}

        {gameOver && (
          <div style={{ position: "absolute", left: 0, top: 0, width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <div style={{ background: "rgba(0,0,0,0.6)", color: "white", padding: 20, borderRadius: 8, textAlign: "center" }}>
              <div style={{ fontSize: 32, marginBottom: 8 }}>Game Over</div>
              <div style={{ marginBottom: 12 }}>Score: {scoreRef.current}</div>
              <div>
                <button
                  onClick={() => {
                    if (!showNamePromptRef.current) resetGame();
                  }}
                  disabled={showNamePrompt}
                  style={{ padding: "8px 14px", fontSize: 16, borderRadius: 6, cursor: showNamePrompt ? "not-allowed" : "pointer", opacity: showNamePrompt ? 0.5 : 1 }}
                >
                  Restart
                </button>
              </div>
            </div>
          </div>
        )}

        {showNamePrompt && (
          <div style={{ position: "absolute", left: 0, top: 0, width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <div style={{ background: "rgba(0,0,0,0.85)", color: "white", padding: 20, borderRadius: 8, textAlign: "center" }}>
              <div style={{ fontSize: 20, marginBottom: 8 }}>New High Score: {scoreRef.current}</div>
              <input
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                placeholder="Enter your name"
                style={{ padding: 8, fontSize: 16, borderRadius: 6, width: 200, marginBottom: 10 }}
              />
              <div>
                <button
                  onClick={() => {
                    const name = nameInput.trim() || "Anon";
                    const entry: HighScore = { name, score: scoreRef.current, date: new Date().toISOString() };
                    const merged = [...loadHighScores(), entry];
                    merged.sort((a, b) => b.score - a.score || a.date.localeCompare(b.date));
                    const top = merged.slice(0, 10);
                    saveHighScores(top);
                    setShowNamePrompt(false);
                    setNameInput("");
                  }}
                  style={{ padding: "8px 14px", fontSize: 16, borderRadius: 6, cursor: "pointer", marginRight: 8 }}
                >
                  Save
                </button>
                <button
                  onClick={() => {
                    // skip saving and close prompt
                    setShowNamePrompt(false);
                    setNameInput("");
                  }}
                  style={{ padding: "8px 14px", fontSize: 16, borderRadius: 6, cursor: "pointer" }}
                >
                  Don't set record
                </button>
              </div>
            </div>
          </div>
        )}

        <div style={{ position: "absolute", left: 12, top: 12, width: 220, background: "rgba(0,0,0,0.35)", color: "#fff", padding: 8, borderRadius: 8 }}>
          <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 6 }}>High Scores</div>
          {highScores.length === 0 && <div style={{ fontSize: 12 }}>No scores yet</div>}
          {highScores.slice(0, 5).map((h, idx) => (
            <div key={idx} style={{ fontSize: 12, lineHeight: 1.2 }}>
              {idx + 1}. {h.name} — {h.score}
            </div>
          ))}
        </div>
        <div style={{ position: "absolute", right: 12, top: 12 }}>
          <button
            onClick={() => setShowSettings(true)}
            style={{ padding: "8px 12px", fontSize: 14, borderRadius: 8, cursor: "pointer" }}
          >
            Settings
          </button>
        </div>

        {showSettings && (
          <div style={{ position: "absolute", left: 0, top: 0, width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <div style={{ background: "rgba(0,0,0,0.9)", color: "white", padding: 20, borderRadius: 8, textAlign: "center", width: 460 }}>
              <div style={{ fontSize: 18, marginBottom: 8 }}>Settings</div>

              <div style={{ textAlign: "left", marginBottom: 10 }}>
                <div style={{ fontSize: 13, marginBottom: 6 }}>Mode</div>
                <label style={{ display: "block", marginBottom: 6 }}>
                  <input
                    type="radio"
                    name="mode"
                    checked={mode === "simple"}
                    onChange={() => {
                      setMode("simple");
                      persistMode("simple");
                    }}
                  />{' '}
                  Simple — fixed 1x speed
                </label>
                <label style={{ display: "block", marginBottom: 6 }}>
                  <input
                    type="radio"
                    name="mode"
                    checked={mode === "harder"}
                    onChange={() => {
                      setMode("harder");
                      persistMode("harder");
                    }}
                  />{' '}
                  Harder — speed increases by 0.01 per point
                </label>
                <label style={{ display: "block", marginBottom: 6 }}>
                  <input
                    type="radio"
                    name="mode"
                    checked={mode === "custom"}
                    onChange={() => {
                      setMode("custom");
                      persistMode("custom");
                    }}
                  />{' '}
                  Custom — use slider below
                </label>
              </div>

              <div style={{ marginBottom: 12 }}>
                <div style={{ marginBottom: 6 }}>Effective speed: {((mode === "simple") ? 1 : mode === "custom" ? speedMultiplier : 1 + (scoreRef.current || 0) * 0.01).toFixed(2)}x</div>
                <input
                  type="range"
                  min={0.5}
                  max={5}
                  step={0.1}
                  value={speedMultiplier}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setMode("custom");
                    persistMode("custom");
                    speedRef.current = v;
                    setSpeedMultiplier(v);
                    persistSpeed(v);
                  }}
                  style={{ width: "100%", marginBottom: 12 }}
                />
              </div>

              <div>
                <button
                  onClick={() => setShowSettings(false)}
                  style={{ padding: "8px 14px", fontSize: 14, borderRadius: 6, cursor: "pointer" }}
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
