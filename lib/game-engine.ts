export const GAME_WIDTH = 390;
export const GAME_HEIGHT = 640;
export const GROUND_HEIGHT = 52;
export const BIRD_X = 92;
export const BIRD_RADIUS = 23;
export const GRAVITY = 1_160;
export const FLAP_VELOCITY = -380;
export const SCROLL_SPEED = 138;
export const PIPE_WIDTH = 74;
export const PIPE_GAP = 164;
export const PIPE_SPACING = 205;
export const FIRST_PIPE_X = 440;
export const STEP_MS = 1000 / 60;
export const MAX_RUN_FRAMES = 43_200;

export type GameState = {
  frame: number;
  y: number;
  velocityY: number;
  score: number;
  alive: boolean;
};

export function createGameState(): GameState {
  return { frame: 0, y: 310, velocityY: 0, score: 0, alive: true };
}

function hash(seed: number, index: number) {
  let value = (seed ^ Math.imul(index + 1, 0x9e3779b1)) >>> 0;
  value ^= value << 13;
  value ^= value >>> 17;
  value ^= value << 5;
  return value >>> 0;
}

export function getGapCenter(seed: number, index: number) {
  const playableHeight = GAME_HEIGHT - GROUND_HEIGHT;
  const margin = PIPE_GAP / 2 + 52;
  const range = playableHeight - margin * 2;
  return margin + (hash(seed, index) % Math.max(1, Math.floor(range)));
}

export function getPipeX(seedFrame: number, index: number) {
  const distance = (seedFrame * STEP_MS * SCROLL_SPEED) / 1000;
  return FIRST_PIPE_X + index * PIPE_SPACING - distance;
}

export function scoreAtFrame(frame: number) {
  const distance = (frame * STEP_MS * SCROLL_SPEED) / 1000;
  const numerator = BIRD_X - (FIRST_PIPE_X + PIPE_WIDTH) + distance;
  return numerator < 0 ? 0 : Math.floor(numerator / PIPE_SPACING) + 1;
}

export function stepGame(state: GameState, seed: number, flap: boolean): GameState {
  if (!state.alive) return state;

  const dt = STEP_MS / 1000;
  const frame = state.frame + 1;
  let velocityY = flap ? FLAP_VELOCITY : state.velocityY;
  velocityY += GRAVITY * dt;
  const y = state.y + velocityY * dt;
  const score = scoreAtFrame(frame);
  let alive = y - BIRD_RADIUS > 0 && y + BIRD_RADIUS < GAME_HEIGHT - GROUND_HEIGHT;

  const distance = (frame * STEP_MS * SCROLL_SPEED) / 1000;
  const nearIndex = Math.floor((distance + BIRD_X - FIRST_PIPE_X) / PIPE_SPACING);

  for (let index = Math.max(0, nearIndex - 1); alive && index <= nearIndex + 2; index += 1) {
    const x = getPipeX(frame, index);
    const overlapsX = BIRD_X + BIRD_RADIUS > x && BIRD_X - BIRD_RADIUS < x + PIPE_WIDTH;
    if (!overlapsX) continue;

    const center = getGapCenter(seed, index);
    const gapTop = center - PIPE_GAP / 2;
    const gapBottom = center + PIPE_GAP / 2;
    if (y - BIRD_RADIUS < gapTop || y + BIRD_RADIUS > gapBottom) alive = false;
  }

  return { frame, y, velocityY, score, alive };
}

export function replayRun(seed: number, flapFrames: number[], durationFrames: number) {
  const flaps = new Set(flapFrames);
  let state = createGameState();
  while (state.alive && state.frame < durationFrames) {
    state = stepGame(state, seed, flaps.has(state.frame + 1));
  }
  return state;
}
