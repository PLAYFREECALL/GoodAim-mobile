# GoodAim Valm (`GoodAim-mobile`)

**GoodAim Valm** is a non-profit, fan-made mobile tactical aim trainer inspired by **openVaim** (`unkwsr/open-aim`) and designed around **VALORANT Mobile** controls, Touch/Gyroscope sensitivity, Crosshair customization, and Custom HUD layouts.

> Not affiliated with, endorsed, or sponsored by Riot Games.

## Features (Phase 1)
- **128-Tick openVaim Simulation Core (`src/sim/`)**: Movement physics (run/walk/crouch/air, counter-strafing, jump apex 1.15m, tagging), weapon ballistics & recoil sway (`Vandal`, `Phantom`, `Guardian`, `Bulldog`, `Spectre`, `Operator`, `Marshal`, `Sheriff`, `Ghost`, `Classic`, `Melee`), Hitscan with **Headshot Priority**, Iron–Radiant bot ranks, Anti-Flash dodge detection (`≥120°`), Shooting Error telemetry, and 10Hz Position Map Replay.
- **Authentic VALORANT Mobile Sensitivity (`src/input/sensitivity.ts`, `gyro.ts`)**:
  - **Touch**: Low/Mid/High/Custom + Pro Presets, Fixed Speed vs. Speed Acceleration, Turn Assist, One-Key scaling, Separate Firing Sensitivity, Vertical Y-Axis %, ADS/2.5x/5.0x multipliers.
  - **Gyroscope**: Off / ADS Only / Always On, Invert X/Y, One-Key Gyro scaling (with Recommended mark), Separate Firing Gyro Sensitivity, Gyro Y-Axis %.
- **VALORANT Crosshair System (`src/crosshair/`)**: Primary, ADS, and Sniper Scope editor with live dynamic preview, movement/firing error expansion, and full bidirectional **VALORANT Crosshair Code** import/export (`0;P;...;A;...;S;...`).
- **Custom HUD Layout Editor (`src/ui/hudEditor.ts`)**: 2-Finger, 3-Finger, and 4-Finger Claw (`Skix`) presets, drag-and-drop with snap crosshairs, size/opacity sliders, 1px D-pad nudging, Joystick Modes (`Fixed / Left-Half / Follow`), Left Fire Modes (`Off / Always / ADS Only`), and shareable layout codes (`VALM-HUD-...`).
- **Scenarios & openVaim Compatibility (`src/scenarios/`)**: 11 built-in scenarios across 5 training tabs (Free Practice, Practice/Challenge/Ranked/Anti-Flash/Target Orbs, Agent Entry, Tracking/Aim Rush, Ascent Pre-Aim/Site Hold), Daily Warmup Playlist, and an importer for openVaim `scenarios/*.json` (`schemaVersion: 2`).

## Development & Build

```bash
# Install dependencies
npm install

# Run unit tests (Vitest)
npm test

# Start local dev server (Web / PC test with PointerLock + WASD, or mobile browser)
npm run dev

# Build production web bundle
npm run build

# Sync & build Android debug APK (requires Android SDK + Java 17/21)
npx cap sync android
cd android && ./gradlew assembleDebug
# Output: android/app/build/outputs/apk/debug/app-debug.apk
```
