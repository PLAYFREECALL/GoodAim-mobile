/**
 * Ported directly from openVaim `native/data/rulesets/upstream.json`
 * 128-tick VALORANT movement physics constants.
 */
export const TICK_RATE = 128;
export const TICK_DT = 1 / TICK_RATE;

export const MOVEMENT_RULES = {
  base: {
    maxSpeed: 6.75, // m/s (unarmed / melee)
    accel: 36.75,
    friction: 4.75,
    frictionMin: 9.0,
    braking: 30.0,
  },
  aboveMaxDecay: 13.0,
  modes: {
    run: { accel: 1.0, friction: 1.0, frictionMin: 1.0, braking: 1.0, maxSpeed: 1.0 },
    walk: { accel: 0.55, friction: 0.9, frictionMin: 1.45, braking: 0.55, maxSpeed: 0.6 },
    crouch: { accel: 0.5, friction: 1.55, frictionMin: 1.55, braking: 1.0, maxSpeed: 0.35 },
    air: { accel: 4.0, friction: 0.0, frictionMin: 0.0, braking: 0.0, maxSpeed: 1.1 },
  },
  jump: {
    height: 1.15, // meters
    duration: 0.675, // seconds
    apexTime: 0.3375,
    launchSpeed: (2 * 1.15) / 0.3375, // ~6.8148 m/s
    gravity: (2 * 1.15) / (0.3375 * 0.3375), // ~20.192 m/s^2
    airControl: 0.45,
    airBoostMult: 2.0,
    airBoostThreshold: 0.25,
    airSpeedLimit: 0.75,
    counterSteerMult: 0.5,
  },
  crouch: {
    transitionSeconds: 0.275,
  },
  eye: {
    stand: 1.75,
    crouch: 1.35,
  },
  capsule: {
    radius: 0.42,
    halfHeight: 0.98,
    height: 1.96,
    stepHeight: 0.45,
  },
  hitSlow: {
    duration: 0.75,
    speedFactor: 0.275,
  },
  look: {
    yawDegreesPerCount: 0.07,
    pitchLimitDeg: 89.0,
    horizontalFov16x9: 103.0,
  },
  walkSpeedEpsilon: 0.01,
} as const;
