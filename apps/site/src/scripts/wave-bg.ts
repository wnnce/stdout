/**
 * Subtle bottom-horizon 3D perspective particle wave for non-article pages on desktop pointer
 * devices. Responds to cursor movement with gentle camera parallax and expanding accent-tinted
 * wave ripples. Disabled on touch devices, narrow viewports, and when reduced motion is preferred.
 */

/** Active only on desktop pointer devices wide enough for the layout, with motion allowed. */
const ACTIVE_QUERY =
  "(hover: hover) and (pointer: fine) and (width >= 48rem) and (prefers-reduced-motion: no-preference)";

const COLS = 56;
const ROWS = 24;
const PARTICLE_COUNT = COLS * ROWS;
const SPACING_X = 84;
const SPACING_Z = 50;
const Z_NEAR = 220;
const Z_FAR = Z_NEAR + (ROWS - 1) * SPACING_Z;

/** Camera height above the resting wave plane (world units). */
const CAMERA_Y = 210;
/** Vertical anchor of the horizon as a fraction of viewport height. */
const HORIZON_RATIO = 0.56;
const NEAR_CLIP = 40;
/** Fixed epoch offset (ms) keeping continuous time small enough for full trig precision. */
const TIME_EPOCH_MS = 1_700_000_000_000;

/** Ripple simulation limits and decay constants. */
const MAX_RIPPLES = 10;
const RIPPLE_LIFE_S = 2.6;
const RIPPLE_SPEED = 230;
const RIPPLE_BAND = 72;
const RIPPLE_AMP = 44;
const RIPPLE_MIN_DIST_PX = 28;
const RIPPLE_INTERVAL_MS = 65;

/** Alpha quantization buckets so all particles render in a handful of batched draw calls. */
const BASE_BUCKETS = 8;
const ACCENT_BUCKETS = 4;
const MAX_DPR = 2;
const TAU = Math.PI * 2;

export interface WaveRipple {
  readonly x: number;
  readonly z: number;
  readonly bornAt: number;
  readonly strength: number;
}

export interface WaveCamera {
  readonly width: number;
  readonly height: number;
  readonly fov: number;
  readonly camX: number;
  readonly cosYaw: number;
  readonly sinYaw: number;
  readonly cosPitch: number;
  readonly sinPitch: number;
}

export interface ProjectedPoint {
  readonly x: number;
  readonly y: number;
  readonly scale: number;
}

export interface PlaneHit {
  readonly x: number;
  readonly z: number;
  readonly strength: number;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge0 === edge1) return x < edge0 ? 0 : 1;
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function focalLength(viewportWidth: number): number {
  return Math.max(480, Math.min(820, viewportWidth * 0.42));
}

/** Ambient multi-harmonic swell across the wave plane. */
export function baseWaveHeight(x: number, z: number, time: number): number {
  return (
    Math.sin(x * 0.0042 + time * 0.72) * 18 +
    Math.cos(z * 0.0058 - time * 0.56) * 14 +
    Math.sin((x + z) * 0.0028 + time * 0.38) * 9
  );
}

/** Projects a 3D point on the wave plane into viewport coordinates; returns null behind the camera. */
export function projectPoint(
  wx: number,
  wy: number,
  wz: number,
  camera: WaveCamera,
): ProjectedPoint | null {
  const dx = wx - camera.camX;
  const rx = dx * camera.cosYaw - wz * camera.sinYaw;
  const rz = dx * camera.sinYaw + wz * camera.cosYaw;
  const dy = CAMERA_Y - wy;
  const ry = dy * camera.cosPitch - rz * camera.sinPitch;
  const pz = dy * camera.sinPitch + rz * camera.cosPitch;
  if (pz <= NEAR_CLIP) return null;
  const scale = camera.fov / pz;
  return {
    x: camera.width * 0.5 + rx * scale,
    y: camera.height * HORIZON_RATIO + ry * scale,
    scale,
  };
}

/**
 * Intersects a viewport cursor position with the resting wave plane. Cursors in the upper half of
 * the page (above the horizon) gently excite the distant horizon at reduced strength.
 */
export function screenToPlane(
  clientX: number,
  clientY: number,
  viewportWidth: number,
  viewportHeight: number,
  camX: number,
): PlaneHit {
  const fov = focalLength(viewportWidth);
  const sx = clientX - viewportWidth * 0.5;
  const horizonY = viewportHeight * HORIZON_RATIO;
  const sy = clientY - horizonY;
  const minSy = (CAMERA_Y * fov) / Z_FAR;

  if (sy >= minSy) {
    const z = Math.max(Z_NEAR, Math.min(Z_FAR, (CAMERA_Y * fov) / sy));
    return { x: camX + (sx * z) / fov, z, strength: 1 };
  }

  const above = Math.min(1, (minSy - sy) / Math.max(1, horizonY));
  const z = Z_FAR * (1 - 0.12 * (1 - above));
  return {
    x: camX + (sx * z) / fov,
    z,
    strength: Math.max(0.28, 0.55 * (1 - above * 0.5)),
  };
}

/** Evaluates combined elevation and highlight intensity contributed by active expanding ripples. */
export function sampleRipples(
  x: number,
  z: number,
  now: number,
  ripples: readonly WaveRipple[],
): { height: number; highlight: number } {
  let height = 0;
  let highlight = 0;
  const bandCutoff = RIPPLE_BAND * 3;
  const invTwoBandSq = 1 / (2 * RIPPLE_BAND * RIPPLE_BAND);

  for (const ripple of ripples) {
    const age = now - ripple.bornAt;
    if (age < 0 || age >= RIPPLE_LIFE_S) continue;
    const radius = age * RIPPLE_SPEED;
    const dist = Math.hypot(x - ripple.x, z - ripple.z);
    const delta = dist - radius;
    if (Math.abs(delta) > bandCutoff) continue;

    const ring = Math.exp(-delta * delta * invTwoBandSq);
    const fade = 1 - age / RIPPLE_LIFE_S;
    const envelope = ring * fade * fade * ripple.strength;
    height += Math.cos(delta * 0.048) * envelope * RIPPLE_AMP;
    highlight += envelope;
  }

  return { height, highlight: Math.min(1, highlight) };
}

interface Palette {
  base: string;
  accent: string;
  baseAlpha: number;
  accentAlpha: number;
}

function readPalette(): Palette {
  const root = document.documentElement;
  const styles = getComputedStyle(root);
  const dark = root.classList.contains("dark");
  const base = styles.getPropertyValue("--tk-fg").trim() || "currentColor";
  const accent = styles.getPropertyValue("--tk-accent").trim() || base;
  return {
    base,
    accent,
    baseAlpha: dark ? 0.44 : 0.24,
    accentAlpha: dark ? 0.85 : 0.62,
  };
}

export function setupWaveBg(): void {
  const foundCanvas = document.querySelector<HTMLCanvasElement>("[data-wave-bg]");
  if (!foundCanvas) return;
  const foundCtx = foundCanvas.getContext("2d");
  if (!foundCtx) return;

  const canvas = foundCanvas;
  const ctx = foundCtx;
  const mq = matchMedia(ACTIVE_QUERY);

  let width = 0;
  let height = 0;
  let dpr = 1;
  let rafId = 0;
  let running = false;
  let palette = readPalette();

  // Pre-allocated per-frame scratch buffers so the animation loop allocates nothing.
  const screenXs = new Float32Array(PARTICLE_COUNT);
  const screenYs = new Float32Array(PARTICLE_COUNT);
  const screenRs = new Float32Array(PARTICLE_COUNT);
  const baseBuckets = new Uint8Array(PARTICLE_COUNT);
  const accentBuckets = new Uint8Array(PARTICLE_COUNT);
  const baseCounts = new Uint16Array(BASE_BUCKETS + 1);
  const accentCounts = new Uint16Array(ACCENT_BUCKETS + 1);

  // Precomputed grid coordinates on the resting plane.
  const gridX = new Float32Array(PARTICLE_COUNT);
  const gridZ = new Float32Array(PARTICLE_COUNT);
  const gridDepthFade = new Float32Array(PARTICLE_COUNT);
  const halfCols = (COLS - 1) * 0.5;
  for (let row = 0; row < ROWS; row++) {
    const z = Z_NEAR + row * SPACING_Z;
    const depthT = 1 - row / (ROWS - 1);
    // Melt both the distant horizon and the very closest foreground row smoothly into the canvas.
    const depthFade = smoothstep(0, 0.3, depthT) * smoothstep(1, 0.9, depthT);
    for (let col = 0; col < COLS; col++) {
      const idx = row * COLS + col;
      gridX[idx] = (col - halfCols) * SPACING_X;
      gridZ[idx] = z;
      gridDepthFade[idx] = depthFade;
    }
  }

  // Smoothed camera parallax and pointer-on-plane state.
  let targetNormX = 0;
  let targetNormY = 0;
  let smoothNormX = 0;
  let smoothNormY = 0;
  let targetPlaneX = 0;
  let targetPlaneZ = (Z_NEAR + Z_FAR) * 0.5;
  let smoothPlaneX = targetPlaneX;
  let smoothPlaneZ = targetPlaneZ;
  let targetHoverStrength = 0;
  let smoothHoverStrength = 0;

  let lastRippleX = -1;
  let lastRippleY = -1;
  let lastRippleTimeMs = 0;
  const ripples: WaveRipple[] = [];

  function nowSeconds(): number {
    return (Date.now() - TIME_EPOCH_MS) * 0.001;
  }

  function resize(): void {
    width = window.innerWidth;
    height = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
  }

  function renderFrame(): void {
    rafId = 0;
    if (!running) return;

    const now = nowSeconds();
    // Smoothly damp camera parallax and hover proximity.
    smoothNormX += (targetNormX - smoothNormX) * 0.06;
    smoothNormY += (targetNormY - smoothNormY) * 0.06;
    smoothPlaneX += (targetPlaneX - smoothPlaneX) * 0.14;
    smoothPlaneZ += (targetPlaneZ - smoothPlaneZ) * 0.14;
    smoothHoverStrength += (targetHoverStrength - smoothHoverStrength) * 0.08;

    // Drop expired ripples in-place from the front of the queue.
    while (ripples.length > 0 && now - (ripples[0]?.bornAt ?? now) >= RIPPLE_LIFE_S) {
      ripples.shift();
    }

    const yaw = -smoothNormX * 0.05;
    const pitch = smoothNormY * 0.04;
    const camera: WaveCamera = {
      width,
      height,
      fov: focalLength(width),
      camX: smoothNormX * 95,
      cosYaw: Math.cos(yaw),
      sinYaw: Math.sin(yaw),
      cosPitch: Math.cos(pitch),
      sinPitch: Math.sin(pitch),
    };

    baseCounts.fill(0);
    accentCounts.fill(0);
    let visibleCount = 0;
    const hoverActive = smoothHoverStrength > 0.01;
    const hasRipples = ripples.length > 0;
    const invTwoHoverSq = 1 / (2 * 105 * 105);

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const wx = gridX[i] ?? 0;
      const wz = gridZ[i] ?? Z_NEAR;
      const depthFade = gridDepthFade[i] ?? 0;
      if (depthFade <= 0.005) continue;

      const ambient = baseWaveHeight(wx, wz, now);
      let wy = ambient;
      let highlight = Math.max(0, Math.min(0.2, (ambient / 42) * 0.2));

      if (hoverActive) {
        const hdx = wx - smoothPlaneX;
        const hdz = wz - smoothPlaneZ;
        const distSq = hdx * hdx + hdz * hdz;
        if (distSq < 280 * 280) {
          const hover = Math.exp(-distSq * invTwoHoverSq) * smoothHoverStrength;
          wy += hover * 20;
          highlight = Math.min(1, highlight + hover * 0.55);
        }
      }

      if (hasRipples) {
        const ripple = sampleRipples(wx, wz, now, ripples);
        wy += ripple.height;
        highlight = Math.min(1, highlight + ripple.highlight * 0.85);
      }

      const projected = projectPoint(wx, wy, wz, camera);
      if (!projected) continue;
      if (
        projected.x < -6 ||
        projected.x > width + 6 ||
        projected.y < -6 ||
        projected.y > height + 6
      ) {
        continue;
      }

      const edgeX = Math.min(projected.x, width - projected.x) / Math.max(1, width * 0.08);
      const edgeFade = smoothstep(0, 1, edgeX);
      const visibility = depthFade * edgeFade;
      if (visibility <= 0.01) continue;

      const radius = (0.7 + projected.scale * 1.1) * (1 + highlight * 0.35);
      const baseStrength = visibility * (1 - highlight * 0.55);
      const baseBucket = Math.min(BASE_BUCKETS, Math.round(baseStrength * BASE_BUCKETS));
      const accentStrength = highlight > 0.06 ? visibility * highlight : 0;
      const accentBucket = Math.min(ACCENT_BUCKETS, Math.round(accentStrength * ACCENT_BUCKETS));
      if (baseBucket === 0 && accentBucket === 0) continue;

      screenXs[visibleCount] = projected.x;
      screenYs[visibleCount] = projected.y;
      screenRs[visibleCount] = radius;
      baseBuckets[visibleCount] = baseBucket;
      accentBuckets[visibleCount] = accentBucket;
      baseCounts[baseBucket] = (baseCounts[baseBucket] ?? 0) + 1;
      accentCounts[accentBucket] = (accentCounts[accentBucket] ?? 0) + 1;
      visibleCount++;
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    ctx.fillStyle = palette.base;
    for (let bucket = 1; bucket <= BASE_BUCKETS; bucket++) {
      if ((baseCounts[bucket] ?? 0) === 0) continue;
      ctx.globalAlpha = (bucket / BASE_BUCKETS) * palette.baseAlpha;
      ctx.beginPath();
      for (let i = 0; i < visibleCount; i++) {
        if (baseBuckets[i] !== bucket) continue;
        const x = screenXs[i] ?? 0;
        const y = screenYs[i] ?? 0;
        const r = screenRs[i] ?? 1;
        ctx.moveTo(x + r, y);
        ctx.arc(x, y, r, 0, TAU);
      }
      ctx.fill();
    }

    ctx.fillStyle = palette.accent;
    for (let bucket = 1; bucket <= ACCENT_BUCKETS; bucket++) {
      if ((accentCounts[bucket] ?? 0) === 0) continue;
      ctx.globalAlpha = (bucket / ACCENT_BUCKETS) * palette.accentAlpha;
      ctx.beginPath();
      for (let i = 0; i < visibleCount; i++) {
        if (accentBuckets[i] !== bucket) continue;
        const x = screenXs[i] ?? 0;
        const y = screenYs[i] ?? 0;
        const r = screenRs[i] ?? 1;
        ctx.moveTo(x + r, y);
        ctx.arc(x, y, r, 0, TAU);
      }
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    rafId = requestAnimationFrame(renderFrame);
  }

  function start(): void {
    if (running) return;
    running = true;
    palette = readPalette();
    resize();
    rafId = requestAnimationFrame(renderFrame);
  }

  function stop(): void {
    running = false;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }

  function syncActive(): void {
    if (mq.matches && !document.hidden) start();
    else stop();
  }

  window.addEventListener(
    "pointermove",
    (event) => {
      if (!running || event.pointerType === "touch") return;
      targetNormX = width > 0 ? (event.clientX / width) * 2 - 1 : 0;
      targetNormY = height > 0 ? (event.clientY / height) * 2 - 1 : 0;

      const hit = screenToPlane(event.clientX, event.clientY, width, height, smoothNormX * 95);
      targetPlaneX = hit.x;
      targetPlaneZ = hit.z;
      targetHoverStrength = hit.strength;

      const nowMs = performance.now();
      const moved =
        lastRippleX < 0
          ? RIPPLE_MIN_DIST_PX
          : Math.hypot(event.clientX - lastRippleX, event.clientY - lastRippleY);
      if (moved >= RIPPLE_MIN_DIST_PX && nowMs - lastRippleTimeMs >= RIPPLE_INTERVAL_MS) {
        const speedBoost = Math.max(0.4, Math.min(1, moved / 90));
        if (ripples.length >= MAX_RIPPLES) ripples.shift();
        ripples.push({
          x: hit.x,
          z: hit.z,
          bornAt: nowSeconds(),
          strength: hit.strength * speedBoost,
        });
        lastRippleX = event.clientX;
        lastRippleY = event.clientY;
        lastRippleTimeMs = nowMs;
      }
    },
    { passive: true },
  );

  document.addEventListener("pointerleave", () => {
    targetNormX = 0;
    targetNormY = 0;
    targetHoverStrength = 0;
    lastRippleX = -1;
    lastRippleY = -1;
  });

  window.addEventListener(
    "resize",
    () => {
      if (running) resize();
    },
    { passive: true },
  );

  window.addEventListener("themechange", () => {
    palette = readPalette();
  });

  mq.addEventListener("change", syncActive);
  document.addEventListener("visibilitychange", syncActive);

  syncActive();
}
