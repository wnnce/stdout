import { describe, expect, test } from "bun:test";
import {
  baseWaveHeight,
  focalLength,
  projectPoint,
  sampleRipples,
  screenToPlane,
  smoothstep,
  type WaveCamera,
  type WaveRipple,
} from "./wave-bg";

function flatCamera(width = 1440, height = 900, camX = 0): WaveCamera {
  return {
    width,
    height,
    fov: focalLength(width),
    camX,
    cosYaw: 1,
    sinYaw: 0,
    cosPitch: 1,
    sinPitch: 0,
  };
}

describe("wave-bg math", () => {
  test("smoothstep clamps outside the range and interpolates smoothly within it", () => {
    expect(smoothstep(0, 1, -0.5)).toBe(0);
    expect(smoothstep(0, 1, 0)).toBe(0);
    expect(smoothstep(0, 1, 0.5)).toBe(0.5);
    expect(smoothstep(0, 1, 1)).toBe(1);
    expect(smoothstep(0, 1, 1.5)).toBe(1);
    // Inverted range still fades cleanly from 1 down to 0.
    expect(smoothstep(1, 0.9, 1)).toBe(0);
    expect(smoothstep(1, 0.9, 0.9)).toBe(1);
  });

  test("projectPoint maps nearer points lower and larger than distant points", () => {
    const cam = flatCamera();
    const near = projectPoint(0, 0, 320, cam);
    const far = projectPoint(0, 0, 1200, cam);
    expect(near).not.toBeNull();
    expect(far).not.toBeNull();
    expect(near?.scale ?? 0).toBeGreaterThan(far?.scale ?? 0);
    expect(near?.y ?? 0).toBeGreaterThan(far?.y ?? 0);
    expect(near?.x).toBeCloseTo(cam.width / 2, 5);
  });

  test("projectPoint lifts higher wave crests upward on screen and culls points behind the camera", () => {
    const cam = flatCamera();
    const rest = projectPoint(0, 0, 600, cam);
    const crest = projectPoint(0, 30, 600, cam);
    expect(crest?.y ?? 0).toBeLessThan(rest?.y ?? 0);
    expect(projectPoint(0, 0, 20, cam)).toBeNull();
  });

  test("screenToPlane round-trips cursor positions on the wave plane and softens hits above the horizon", () => {
    const cam = flatCamera(1440, 900, 40);
    const projected = projectPoint(180, 0, 620, cam);
    expect(projected).not.toBeNull();

    const hit = screenToPlane(
      projected?.x ?? 0,
      projected?.y ?? 0,
      cam.width,
      cam.height,
      cam.camX,
    );
    expect(hit.x).toBeCloseTo(180, 1);
    expect(hit.z).toBeCloseTo(620, 1);
    expect(hit.strength).toBe(1);

    const upperHit = screenToPlane(720, 120, cam.width, cam.height, 0);
    expect(upperHit.strength).toBeGreaterThan(0.2);
    expect(upperHit.strength).toBeLessThan(0.6);
  });

  test("sampleRipples peaks along the expanding ring and decays to zero after lifetime", () => {
    const ripple: WaveRipple = { x: 0, z: 500, bornAt: 10, strength: 1 };
    // At age 0.5s the ring radius is 0.5 * 230 = 115 world units.
    const onRing = sampleRipples(115, 500, 10.5, [ripple]);
    const farAway = sampleRipples(900, 500, 10.5, [ripple]);
    const expired = sampleRipples(115, 500, 14, [ripple]);

    expect(onRing.highlight).toBeGreaterThan(0.5);
    expect(onRing.height).toBeGreaterThan(0);
    expect(farAway.highlight).toBe(0);
    expect(farAway.height).toBe(0);
    expect(expired.highlight).toBe(0);
    expect(expired.height).toBe(0);
  });

  test("baseWaveHeight stays bounded and varies smoothly in space and time", () => {
    const a = baseWaveHeight(0, 500, 0);
    const b = baseWaveHeight(0, 500, 1);
    expect(Math.abs(a)).toBeLessThanOrEqual(41);
    expect(Math.abs(b)).toBeLessThanOrEqual(41);
    expect(a).not.toBeCloseTo(b, 3);
  });
});
