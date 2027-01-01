import type { ScenarioBlock } from '@sim/types';

/**
 * Authentic, multi-level VALORANT Ascent A-Site architectural blockout (100% procedural).
 *
 * Coordinate orientation:
 *   -Z = North (Hell, Elevated A-Heaven / Rafters, CT Stairs)
 *   +Z = South (A-Main Tunnel, Wine, Catwalk / A-Short approach)
 *   -X = West  (Wine cubby, Generator, Back-Site / Boat)
 *   +X = East  (Dice, Switch box, Tree Doorway, Garden, CT Stairs)
 *
 * All heights are calibrated to VALORANT 128-tick capsule rules:
 *   - Player eye height: 1.75m (stand), capsule height: 1.96m, stepHeight: 0.45m
 *   - Heaven floor top: Y = 2.75m (bottom Y = 2.45m -> clean Hell clearance underneath)
 *   - Heaven parapet top: Y = 3.63m -> standing defender on Heaven (eye 4.50m) gets a real head/chest peek!
 *   - CT Stairs: 8 steps x 0.345m = 2.76m so players can smoothly walk up onto Heaven and drop off Rafters.
 */
export const ASCENT_A_ARENA_SIZE: [number, number] = [36, 40];

export const ASCENT_A_ENVIRONMENT = {
  skyColor: '#6aa4d9',
  fogColor: '#8db4d6',
  arenaSize: ASCENT_A_ARENA_SIZE,
};

const PLASTER_WARM = '#d6b48e';
const PLASTER_LIGHT = '#e3c8a6';
const PLASTER_SHADED = '#be9670';
const TERRACOTTA = '#b35c3e';
const RADIANITE_TEAL = '#1d6f63';
const RADIANITE_LIGHT = '#278274';
const GEN_STEEL = '#647488';
const GEN_CAP = '#475569';
const SHUTTER_IRON = '#364150';
const CRATE_WOOD = '#a2774c';

const CT_STAIRS: ScenarioBlock[] = Array.from({ length: 8 }, (_, idx) => {
  const stepNum = idx + 1;
  const h = Number((stepNum * 0.345).toFixed(3));
  const z = Number((-8.4 - idx * 0.7).toFixed(2));
  return {
    position: [12.8, Number((h * 0.5).toFixed(3)), z] as [number, number, number],
    size: [3.6, h, 0.72] as [number, number, number],
    color: stepNum % 2 === 0 ? '#cbb18f' : '#c0a37e',
    material: 'concrete' as const,
  };
});

export const ASCENT_A_SITE_BLOCKS: ScenarioBlock[] = [
  // =========================================================================
  // 1. A-MAIN CORRIDOR (South-West entry tunnel leading onto A-Site)
  // =========================================================================
  // A-Main West tunnel wall
  { position: [-14.8, 2.7, 13.5], size: [1.4, 5.4, 12.2], color: PLASTER_SHADED, material: 'concrete' },
  // A-Main East tunnel wall (separates A-Main from Catwalk / South-East Garden lane)
  { position: [-3.2, 2.7, 13.5], size: [2.2, 5.4, 12.2], color: PLASTER_SHADED, material: 'concrete' },
  // A-Main Choke Left Jamb (between A-Main exit and Wine cubby) -> X: -14.2 .. -11.0
  { position: [-12.6, 2.7, 7.2], size: [3.2, 5.4, 1.4], color: PLASTER_WARM, material: 'concrete' },
  // South A-Site Wall from A-Main East Jamb to Tree Wall -> X: -5.2 .. +9.2 (leaves 5.8m A-Main archway X: -11.0..-5.2)
  { position: [2.0, 2.7, 7.2], size: [14.4, 5.4, 1.4], color: PLASTER_WARM, material: 'concrete' },
  // A-Main Archway Overhead Lintel (minY = 3.70, maxY = 5.40)
  { position: [-8.1, 4.55, 7.2], size: [6.0, 1.7, 1.4], color: PLASTER_LIGHT, material: 'concrete' },
  // A-Main Archway Terracotta Cap
  { position: [-8.1, 5.48, 7.2], size: [6.4, 0.24, 1.65], color: TERRACOTTA, material: 'concrete' },
  // Iconic A-Main inner left wood box before peeking choke
  { position: [-13.2, 0.72, 11.4], size: [1.45, 1.44, 1.45], color: CRATE_WOOD, material: 'wood' },

  // =========================================================================
  // 2. WINE CUBBY (Far West pocket immediately left of A-Main doorway)
  // =========================================================================
  // Wine North Wall forming deep check-left pocket (X: -17.7 .. -12.7, Z: -1.2 .. 0.0)
  { position: [-15.2, 2.7, -0.6], size: [5.0, 5.4, 1.2], color: PLASTER_SHADED, material: 'concrete' },
  // Wine corner wood crate
  { position: [-16.6, 0.65, 5.3], size: [1.4, 1.3, 1.4], color: CRATE_WOOD, material: 'wood' },

  // =========================================================================
  // 3. A-SITE CORE LANDMARKS: GENERATOR, DICE, SWITCH & BACK-SITE
  // =========================================================================
  // GENERATOR (Center-Left dark industrial steel unit, X: -5.65..-3.15, Z: -1.7..+1.3)
  { position: [-4.4, 1.3, -0.2], size: [2.5, 2.6, 3.0], color: GEN_STEEL, material: 'metal' },
  { position: [-4.4, 2.8, -0.4], size: [1.85, 0.4, 2.1], color: GEN_CAP, material: 'metal' },

  // DICE (Center-Right iconic Radianite teal crate + low side jump-box)
  { position: [2.0, 1.15, -2.4], size: [2.3, 2.3, 2.3], color: RADIANITE_TEAL, material: 'metal' },
  { position: [3.65, 0.55, -2.4], size: [1.0, 1.1, 1.2], color: RADIANITE_LIGHT, material: 'metal' },

  // SWITCH BOX near Tree Doorway
  { position: [7.55, 0.72, 4.85], size: [1.35, 1.44, 1.35], color: RADIANITE_TEAL, material: 'metal' },

  // BACK-SITE / BOAT COVER (North-West cover crates near Hell)
  { position: [-12.8, 0.9, -5.8], size: [2.2, 1.8, 2.0], color: PLASTER_SHADED, material: 'concrete' },
  { position: [-11.0, 0.55, -5.8], size: [1.3, 1.1, 1.4], color: CRATE_WOOD, material: 'wood' },

  // =========================================================================
  // 4. A-TREE / GARDEN WALL & DOORWAY (East flank of A-Site)
  // =========================================================================
  // Tree Wall South Segment (Z: +3.4 .. +7.4)
  { position: [9.2, 2.7, 5.4], size: [1.2, 5.4, 4.0], color: PLASTER_WARM, material: 'concrete' },
  // Tree Wall North Segment (Z: -5.4 .. +0.2 -> leaves clean 3.2m Tree Doorway at Z: +0.2..+3.4)
  { position: [9.2, 2.7, -2.6], size: [1.2, 5.4, 5.6], color: PLASTER_WARM, material: 'concrete' },
  // Tree Doorway Overhead Mechanical Shutter Lintel (minY = 3.40, maxY = 5.40)
  { position: [9.2, 4.4, 1.8], size: [1.35, 2.0, 3.4], color: SHUTTER_IRON, material: 'metal' },
  // Garden North Wall separating Tree/Garden from CT Alley & Stairs (Z: -5.4 .. -4.2)
  { position: [13.8, 2.7, -4.8], size: [8.4, 5.4, 1.2], color: PLASTER_SHADED, material: 'concrete' },

  // =========================================================================
  // 5. A-HELL (UNDERCROFT) & ELEVATED A-HEAVEN / RAFTERS (North)
  // =========================================================================
  // Elevated Heaven Floor Slab (minY = 2.45, maxY = 2.75 -> players & bots walk cleanly under in Hell!)
  { position: [0.5, 2.6, -14.25], size: [20.0, 0.3, 8.5], color: '#cbb18f', material: 'concrete' },
  // Heaven Upper Landing connecting top of CT Stairs to Heaven floor
  { position: [12.8, 2.6, -16.1], size: [4.8, 0.3, 4.8], color: '#cbb18f', material: 'concrete' },

  // Heaven Front Parapet Balustrade (Y: 2.75..3.63 -> authentic head/chest peek + 2.0m Heaven Drop gap at X: -2.5..-0.5!)
  { position: [-6.0, 3.19, -10.18], size: [7.0, 0.88, 0.36], color: PLASTER_LIGHT, material: 'concrete' },
  { position: [4.25, 3.19, -10.18], size: [9.5, 0.88, 0.36], color: PLASTER_LIGHT, material: 'concrete' },
  // Heaven Rafters Cover Box on elevated platform
  { position: [-5.2, 3.45, -13.4], size: [1.5, 1.4, 1.5], color: RADIANITE_TEAL, material: 'metal' },

  // Hell West Enclosing Wall (left wall of Hell cubby)
  { position: [-9.8, 2.7, -14.2], size: [1.2, 5.4, 8.8], color: PLASTER_SHADED, material: 'concrete' },
  // Hell Support Pillars (iconic Hell peek pillar & East CT pillar)
  { position: [-4.6, 1.25, -10.3], size: [1.1, 2.5, 1.1], color: PLASTER_SHADED, material: 'concrete' },
  { position: [4.6, 1.25, -10.3], size: [1.1, 2.5, 1.1], color: PLASTER_SHADED, material: 'concrete' },

  // Heaven Upper Window Columns (Y: 2.75..5.40, keeping X: -8.5..+4.4 wide open for duels)
  { position: [-9.2, 4.08, -10.2], size: [0.75, 2.65, 0.75], color: PLASTER_LIGHT, material: 'concrete' },
  { position: [4.9, 4.08, -10.2], size: [0.75, 2.65, 0.75], color: PLASTER_LIGHT, material: 'concrete' },
  { position: [9.4, 4.08, -10.2], size: [0.75, 2.65, 0.75], color: PLASTER_LIGHT, material: 'concrete' },
  // Heaven Terracotta Roof Cornice Beam along upper front edge
  { position: [0.5, 5.26, -10.2], size: [20.4, 0.38, 0.9], color: TERRACOTTA, material: 'concrete' },

  // =========================================================================
  // 6. CT STAIRS UP TO HEAVEN (North-East CT Alley, 8 smooth steps)
  // =========================================================================
  ...CT_STAIRS,
];
