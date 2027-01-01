import type { ScenarioEntry } from '@sim/types';
import { ASCENT_A_ENVIRONMENT, ASCENT_A_SITE_BLOCKS } from './ascentMap';

export const BUILTIN_SCENARIOS: ScenarioEntry[] = [
  // 1. FREE PRACTICE (自由练习 — Kingdom Range from Screenshot 3)
  {
    item: {
      id: 'free-kingdom',
      name: 'Free Practice',
      nameTh: 'ฝึกอิสระ (Kingdom Range)',
      description: 'Open Kingdom tactical range with cover walls, boxes, and bots for warming up movement and weapons freely.',
      descriptionTh: 'สนามฝึก Kingdom แบบอิสระ มีกำแพงและจุดบังสำหรับซ้อมเดิน ยิง คุมแรงดีด และทดสอบ Sensitivity/Gyro',
      category: 'free',
      subMode: 'free',
      type: 'basic',
      mapId: 'kingdom',
      shareCode: 'f001000000000001',
      defaultRank: 'off',
    },
    scene: {
      authorNickname: 'GoodAim Valm',
      doc: {
        schemaVersion: 2,
        meta: { name: 'Free Practice', mapTheme: 'kingdom' },
        environment: { skyColor: '#1b2638', fogColor: '#141d2b', arenaSize: [30, 34] },
        playerSpawn: { position: [0, 0, 11], yaw: 0 },
        blocks: [
          // Tactical Kingdom cover walls with red trim (matching Screenshot 3)
          { position: [-5.5, 1.0, 2.5], size: [4.2, 2.0, 0.7], color: '#2b3444', material: 'metal' },
          { position: [5.5, 1.0, 1.5], size: [4.6, 2.0, 0.7], color: '#2b3444', material: 'metal' },
          { position: [0, 0.75, -1.5], size: [2.2, 1.5, 2.2], color: '#1f5a54', material: 'metal' },
          { position: [-8.5, 1.4, -5.0], size: [2.6, 2.8, 2.6], color: '#333d4f', material: 'concrete' },
          { position: [8.5, 1.4, -5.5], size: [2.6, 2.8, 2.6], color: '#333d4f', material: 'concrete' },
          { position: [0, 1.6, -12.5], size: [12, 3.2, 0.8], color: '#252f3f', material: 'concrete' },
        ],
        spawners: [
          { id: 'f1', kind: 'fixed', position: [-6, 0, -9], actorTemplateId: 'bot_still' },
          { id: 'f2', kind: 'fixed', position: [-2.5, 0, -8.5], actorTemplateId: 'bot_strafe' },
          { id: 'f3', kind: 'fixed', position: [2.5, 0, -8.5], actorTemplateId: 'bot_still' },
          { id: 'f4', kind: 'fixed', position: [6, 0, -9], actorTemplateId: 'bot_strafe' },
          { id: 'f5', kind: 'fixed', position: [0, 0, -5], actorTemplateId: 'bot_still' },
        ],
        actors: [
          {
            id: 'bot_still',
            hp: 100,
            armor: 50,
            body: { shape: 'humanoid', weapon: 'vandal' },
            behaviors: [{ kind: 'respawn', mode: 'reSpawner' }],
          },
          {
            id: 'bot_strafe',
            hp: 100,
            armor: 50,
            body: { shape: 'humanoid', weapon: 'phantom' },
            behaviors: [
              { kind: 'strafe', speed: 4.5, distance: 3.0, counterStrafe: true },
              { kind: 'respawn', mode: 'reSpawner' },
            ],
          },
        ],
        rules: {
          duration: 0,
          scoring: 'clicking',
          weapon: 'vandal',
          playerMovable: true,
          maxAlive: 5,
          spawnInterval: 0.35,
        },
      },
    },
  },

  // 2. SHOOTING TRAINING — PRACTICE MODE (练习模式 from Screenshot 2)
  {
    item: {
      id: 'shooting-practice',
      name: 'Practice Mode',
      nameTh: 'โหมดฝึกยิง (Practice)',
      description: 'Shoot bots freely with configurable kill goal (Unlimited / 50 / 100), Bot Armor (Off / 25 / 50), and Static or Moving bots.',
      descriptionTh: 'ยิงบอทปรับแต่งได้ครบเหมือนในเกม: จำนวนเป้าหมาย (ไม่จำกัด/50/100), เกราะบอท (ปิด/25/50) และบอทนิ่ง/เคลื่อนที่',
      category: 'shooting',
      subMode: 'practice',
      type: 'aim',
      mapId: 'kingdom',
      shareCode: 'a101000000000001',
      defaultRank: 'off',
      configurablePractice: true,
    },
    scene: {
      authorNickname: 'GoodAim Valm',
      doc: {
        schemaVersion: 2,
        meta: { name: 'Practice Mode', mapTheme: 'kingdom' },
        environment: { skyColor: '#1a2536', fogColor: '#141d2b', arenaSize: [28, 30] },
        playerSpawn: { position: [0, 0, 9.5], yaw: 0 },
        blocks: [
          { position: [-11.5, 1.8, -2], size: [1.2, 3.6, 18], color: '#263142', material: 'metal' },
          { position: [11.5, 1.8, -2], size: [1.2, 3.6, 18], color: '#263142', material: 'metal' },
          { position: [0, 0.55, 5.5], size: [16, 1.1, 0.5], color: '#2e3a4c', material: 'metal' },
        ],
        spawners: [
          { id: 'p1', kind: 'area', position: [-6.5, 0, -5.5], size: [3.2, 0, 3.5], actorTemplateId: 'range_bot' },
          { id: 'p2', kind: 'area', position: [-2.2, 0, -7.0], size: [3.2, 0, 3.5], actorTemplateId: 'range_bot' },
          { id: 'p3', kind: 'area', position: [2.2, 0, -6.5], size: [3.2, 0, 3.5], actorTemplateId: 'range_bot' },
          { id: 'p4', kind: 'area', position: [6.5, 0, -5.5], size: [3.2, 0, 3.5], actorTemplateId: 'range_bot' },
          { id: 'p5', kind: 'area', position: [0, 0, -3.5], size: [7.0, 0, 2.5], actorTemplateId: 'range_bot' },
        ],
        actors: [
          {
            id: 'range_bot',
            hp: 100,
            armor: 0,
            body: { shape: 'humanoid', weapon: 'vandal' },
            behaviors: [{ kind: 'respawn', mode: 'reSpawner' }],
          },
        ],
        rules: {
          duration: 0,
          scoring: 'clicking',
          weapon: 'vandal',
          playerMovable: false,
          targetKillGoal: 0,
          botArmor: 0,
          botMoving: false,
          maxAlive: 5,
          spawnInterval: 0.25,
        },
      },
    },
  },

  // 3. SHOOTING TRAINING — CHALLENGE MODE (挑战模式 from Screenshot 2)
  {
    item: {
      id: 'shooting-challenge',
      name: 'Challenge Mode (Flick)',
      nameTh: 'โหมดท้าทาย (Challenge)',
      description: 'Rapid one-by-one bot spawns across the range to train reaction speed and micro-flick accuracy.',
      descriptionTh: 'บอทเกิดทีละตัวแบบรวดเร็ว ฝึกปฏิกิริยาและสะบัดเป้า (Flick) แข่งกับเวลา 60 วินาที',
      category: 'shooting',
      subMode: 'challenge',
      type: 'aim',
      mapId: 'kingdom',
      shareCode: 'a102000000000002',
      defaultRank: 'off',
    },
    scene: {
      authorNickname: 'GoodAim Valm',
      doc: {
        schemaVersion: 2,
        meta: { name: 'Challenge Mode', mapTheme: 'kingdom' },
        environment: { skyColor: '#1a2536', fogColor: '#141d2b', arenaSize: [28, 30] },
        playerSpawn: { position: [0, 0, 9.5], yaw: 0 },
        blocks: [
          { position: [0, 0.55, 5.5], size: [14, 1.1, 0.45], color: '#2e3a4c', material: 'metal' },
        ],
        spawners: [
          { id: 'c1', kind: 'area', position: [0, 0, -6.5], size: [16, 0, 6], actorTemplateId: 'flick_bot' },
        ],
        actors: [
          {
            id: 'flick_bot',
            hp: 100,
            armor: 50,
            body: { shape: 'humanoid', weapon: 'vandal' },
            behaviors: [{ kind: 'respawn', mode: 'reSpawner' }],
          },
        ],
        rules: {
          duration: 60,
          scoring: 'clicking',
          weapon: 'vandal',
          playerMovable: false,
          maxAlive: 1,
          spawnInterval: 0.12,
        },
      },
    },
  },

  // 4. SHOOTING TRAINING — RANKED MODE (排名模式 from Screenshot 2)
  {
    item: {
      id: 'shooting-ranked',
      name: 'Ranked Mode',
      nameTh: 'โหมดจัดอันดับ (Ranked)',
      description: '60s competitive drill with strafing bots that shoot back at your chosen Iron–Radiant rank. Records Personal Best.',
      descriptionTh: 'โหมดแข่งคะแนน 60 วิ บอทสเตรฟและยิงสวนตามระดับ Rank (Iron–Radiant) พร้อมบันทึกสถิติสูงสุด',
      category: 'shooting',
      subMode: 'ranked',
      type: 'aim',
      mapId: 'kingdom',
      shareCode: 'a103000000000003',
      defaultRank: 'silver',
    },
    scene: {
      authorNickname: 'GoodAim Valm',
      doc: {
        schemaVersion: 2,
        meta: { name: 'Ranked Mode', mapTheme: 'kingdom' },
        environment: { skyColor: '#192233', fogColor: '#121926', arenaSize: [28, 30] },
        playerSpawn: { position: [0, 0, 9.5], yaw: 0 },
        blocks: [
          { position: [-4.5, 0.85, 2.5], size: [2.2, 1.7, 1.2], color: '#2b3444', material: 'concrete' },
          { position: [4.5, 0.85, 2.5], size: [2.2, 1.7, 1.2], color: '#2b3444', material: 'concrete' },
        ],
        spawners: [
          { id: 'r1', kind: 'area', position: [-6, 0, -6.5], size: [4, 0, 4], actorTemplateId: 'ranked_bot' },
          { id: 'r2', kind: 'area', position: [0, 0, -7.5], size: [4, 0, 4], actorTemplateId: 'ranked_bot' },
          { id: 'r3', kind: 'area', position: [6, 0, -6.5], size: [4, 0, 4], actorTemplateId: 'ranked_bot' },
        ],
        actors: [
          {
            id: 'ranked_bot',
            hp: 100,
            armor: 50,
            body: { shape: 'humanoid', weapon: 'vandal' },
            behaviors: [
              { kind: 'strafe', speed: 4.9, distance: 3.4, counterStrafe: true },
              { kind: 'shooter' },
              { kind: 'respawn', mode: 'reSpawner' },
            ],
          },
        ],
        rules: {
          duration: 60,
          scoring: 'clicking',
          weapon: 'vandal',
          playerMovable: true,
          playerDeath: 'endRound',
          healOnKill: true,
          maxAlive: 3,
          spawnInterval: 0.25,
        },
      },
    },
  },

  // 5. SHOOTING TRAINING — ANTI-FLASH (背闪练习 from Screenshot 2 & openVaim)
  {
    item: {
      id: 'shooting-antiflash',
      name: 'Anti-Flash Practice',
      nameTh: 'ฝึกหันหลบแฟลช (Anti-Flash)',
      description: 'Turn away >= 120° before the flash pops, then snap back and eliminate the peeking bots.',
      descriptionTh: 'ฝึกหันจอหนีแฟลช >= 120° ก่อนแฟลชแตก แล้วสะบัดเป้ากลับมายิงบอททันที (ทดสอบ Turn Assist / Speed Accel ได้ดีมาก)',
      category: 'shooting',
      subMode: 'antiflash',
      type: 'flash',
      mapId: 'kingdom',
      shareCode: 'd5a8557a5d9537e3',
      defaultRank: 'iron',
    },
    scene: {
      authorNickname: 'openVaim Mobile Port',
      doc: {
        schemaVersion: 2,
        meta: { name: 'Anti-Flash Practice', mapTheme: 'kingdom' },
        environment: { skyColor: '#1d2638', fogColor: '#151c29', arenaSize: [26, 28] },
        playerSpawn: { position: [0, 0, 8], yaw: 0 },
        blocks: [
          { position: [-5.5, 1.8, -1.5], size: [4.0, 3.6, 1.2], color: '#2b3648', material: 'concrete' },
          { position: [5.5, 1.8, -1.5], size: [4.0, 3.6, 1.2], color: '#2b3648', material: 'concrete' },
        ],
        spawners: [
          { id: 'af1', kind: 'area', position: [-3.5, 0, -6], size: [3, 0, 2.5], actorTemplateId: 'flash_bot' },
          { id: 'af2', kind: 'area', position: [3.5, 0, -6], size: [3, 0, 2.5], actorTemplateId: 'flash_bot' },
        ],
        actors: [
          {
            id: 'flash_bot',
            hp: 100,
            armor: 25,
            body: { shape: 'humanoid', weapon: 'vandal' },
            behaviors: [
              { kind: 'strafe', speed: 4.4, distance: 2.8, counterStrafe: true },
              { kind: 'flash', flashInterval: 3.8 },
              { kind: 'shooter' },
            ],
          },
        ],
        rules: {
          duration: 60,
          scoring: 'clicking',
          weapon: 'vandal',
          playerMovable: true,
          antiFlash: true,
          healOnKill: true,
          maxAlive: 2,
          spawnInterval: 0.35,
        },
      },
    },
  },

  // 6. ORB GRIDSHOT (from Screenshot 1 — 3 yellow orbs in Kingdom Bay)
  {
    item: {
      id: 'orb-gridshot',
      name: 'Target Orbs (Gridshot)',
      nameTh: 'เป้าทรงกลม (Target Orbs)',
      description: '3 floating yellow targets inside the Kingdom shooting bay — ideal for dialing in Touch & Gyro sensitivity.',
      descriptionTh: 'เป้าทรงกลมสีเหลืองลอย 3 ลูกในห้องฝึก Kingdom ตามต้นฉบับ VALORANT Mobile เหมาะสำหรับจูน Sensitivity และ Gyro',
      category: 'shooting',
      subMode: 'orb',
      type: 'basic',
      mapId: 'kingdom',
      shareCode: 'a106000000000006',
      defaultRank: 'off',
    },
    scene: {
      authorNickname: 'GoodAim Valm',
      doc: {
        schemaVersion: 2,
        meta: { name: 'Target Orbs', mapTheme: 'kingdom' },
        environment: { skyColor: '#283650', fogColor: '#1d283d', arenaSize: [24, 24] },
        playerSpawn: { position: [0, 0, 7.5], yaw: 0 },
        blocks: [
          { position: [-8.5, 2.2, -1], size: [1.5, 4.4, 18], color: '#2b3648', material: 'metal' },
          { position: [8.5, 2.2, -1], size: [1.5, 4.4, 18], color: '#2b3648', material: 'metal' },
          { position: [0, 2.4, -8.5], size: [17, 4.8, 1.0], color: '#3b485e', material: 'metal' },
        ],
        spawners: [
          { id: 'o1', kind: 'area', position: [-3.2, 2.0, -4.5], size: [2.6, 1.6, 0.5], actorTemplateId: 'yellow_orb' },
          { id: 'o2', kind: 'area', position: [0, 2.1, -4.5], size: [2.6, 1.6, 0.5], actorTemplateId: 'yellow_orb' },
          { id: 'o3', kind: 'area', position: [3.2, 2.0, -4.5], size: [2.6, 1.6, 0.5], actorTemplateId: 'yellow_orb' },
        ],
        actors: [
          {
            id: 'yellow_orb',
            hp: 1,
            armor: 0,
            body: { shape: 'sphere', radius: 0.36 },
            behaviors: [{ kind: 'respawn', mode: 'reSpawner' }],
          },
        ],
        rules: {
          duration: 60,
          scoring: 'clicking',
          weapon: 'phantom',
          playerMovable: false,
          maxAlive: 3,
          spawnInterval: 0.02,
        },
      },
    },
  },

  // 7. AGENT TRAINING (英雄训练 — Peek & Counter-Strafe Duels)
  {
    item: {
      id: 'agent-peek-drill',
      name: 'Duelist Entry & Counter-Strafe',
      nameTh: 'ฝึกจังหวะพีค & Counter-Strafe',
      description: 'Practice wide-swinging cover, stopping dead-still in the accuracy deadzone, and one-tapping defenders.',
      descriptionTh: 'ฝึกพีคออกจากที่กำบัง หยุดตัวด้วย Counter-Strafe ให้เป้าแม่น 100% แล้วยิงหัวบอท',
      category: 'agent',
      subMode: 'preaim',
      type: 'aim',
      mapId: 'ascent',
      shareCode: 'a201000000000001',
      defaultRank: 'silver',
    },
    scene: {
      authorNickname: 'GoodAim Valm',
      doc: {
        schemaVersion: 2,
        meta: { name: 'Duelist Entry & Counter-Strafe', mapTheme: 'ascent' },
        environment: { skyColor: '#4c76a8', fogColor: '#2f4562', arenaSize: [28, 32] },
        playerSpawn: { position: [-5, 0, 10], yaw: -0.2 },
        blocks: [
          { position: [-1.5, 1.8, 5.5], size: [3.2, 3.6, 1.4], color: '#c9885b', material: 'concrete' },
          { position: [3.5, 1.1, -1.0], size: [2.2, 2.2, 2.2], color: '#2b6c61', material: 'metal' },
          { position: [-6.5, 1.5, -4.5], size: [2.5, 3.0, 2.5], color: '#b97b50', material: 'concrete' },
        ],
        spawners: [
          { id: 'ag1', kind: 'fixed', position: [1.5, 0, -5.5], actorTemplateId: 'entry_bot' },
          { id: 'ag2', kind: 'fixed', position: [6.5, 0, -3.5], actorTemplateId: 'entry_bot' },
          { id: 'ag3', kind: 'fixed', position: [-3.5, 0, -8.5], actorTemplateId: 'entry_bot' },
        ],
        actors: [
          {
            id: 'entry_bot',
            hp: 100,
            armor: 50,
            body: { shape: 'humanoid', weapon: 'vandal' },
            behaviors: [
              { kind: 'strafe', speed: 4.4, distance: 2.2, counterStrafe: true },
              { kind: 'shooter' },
            ],
          },
        ],
        rules: {
          duration: 60,
          scoring: 'clicking',
          weapon: 'vandal',
          playerMovable: true,
          healOnKill: true,
          maxAlive: 3,
          spawnInterval: 0.3,
        },
      },
    },
  },

  // 8. SKILL TRAINING — BOT TRACKING (from openVaim `bot-tracking.json`)
  {
    item: {
      id: 'skill-tracking',
      name: 'Bot Tracking (ADAD)',
      nameTh: 'ฝึกไล่เป้า (Bot Tracking)',
      description: 'Keep your crosshair glued to an invincible ADAD counter-strafing bot for 60s. Ideal for Gyro smoothness.',
      descriptionTh: 'ลากเป้าตามบอทที่สเตรฟซ้ายขวาต่อเนื่อง 60 วิ คะแนนเต็ม 36,000 เหมาะมากสำหรับฝึกความนิ่งของ Gyroscope',
      category: 'skill',
      subMode: 'tracking',
      type: 'basic',
      mapId: 'tracking',
      shareCode: 'b07c4a1e8d2f0612',
      defaultRank: 'off',
    },
    scene: {
      authorNickname: 'openVaim Mobile Port',
      doc: {
        schemaVersion: 2,
        meta: { name: 'Bot Tracking', mapTheme: 'tracking' },
        environment: { skyColor: '#1a2332', fogColor: '#141c28', arenaSize: [24, 24] },
        playerSpawn: { position: [0, 0, 7], yaw: 0 },
        blocks: [
          { position: [0, 2.2, -9], size: [20, 4.4, 0.8], color: '#273244', material: 'concrete' },
        ],
        spawners: [
          { id: 'tr1', kind: 'fixed', position: [0, 0, -4.5], actorTemplateId: 'track_bot' },
        ],
        actors: [
          {
            id: 'track_bot',
            hp: 9999,
            armor: 0,
            body: { shape: 'humanoid', weapon: 'vandal' },
            behaviors: [{ kind: 'strafe', speed: 5.4, distance: 6.5, counterStrafe: true }],
          },
        ],
        rules: {
          duration: 60,
          scoring: 'tracking',
          weapon: 'vandal',
          playerMovable: false,
          targetsInvincible: true,
          maxAlive: 1,
        },
      },
    },
  },

  // 9. SKILL TRAINING — AIM RUSH BOXYARD (from openVaim `aim-rush-boxyard.json`)
  {
    item: {
      id: 'skill-aimrush',
      name: 'Aim Rush — Boxyard',
      nameTh: 'Aim Rush (บอทบุกเป็นเวฟ)',
      description: 'Bots rush you from multiple crate lanes. Stay mobile, clear angles fast, and survive.',
      descriptionTh: 'บอทวิ่งพุ่งเข้ามาจากหลายมุมรอบลานกล่องไม้ ฝึกสลับเป้าไวและการยิงหลายตัวต่อเนื่อง',
      category: 'skill',
      subMode: 'aimrush',
      type: 'basic',
      mapId: 'boxyard',
      shareCode: 'a17a008000000120',
      defaultRank: 'silver',
    },
    scene: {
      authorNickname: 'openVaim Mobile Port',
      doc: {
        schemaVersion: 2,
        meta: { name: 'Aim Rush — Boxyard', mapTheme: 'boxyard' },
        environment: { skyColor: '#25334a', fogColor: '#1b2638', arenaSize: [30, 30] },
        playerSpawn: { position: [0, 0, 9], yaw: 0 },
        blocks: [
          { position: [-5, 1.0, 2], size: [2.2, 2.0, 2.2], color: '#8f6b47', material: 'wood' },
          { position: [5, 1.0, 2], size: [2.2, 2.0, 2.2], color: '#8f6b47', material: 'wood' },
          { position: [0, 1.0, -3], size: [2.6, 2.0, 2.6], color: '#1f5e56', material: 'metal' },
          { position: [-7.5, 1.4, -6], size: [2.5, 2.8, 2.5], color: '#7a5c3d', material: 'wood' },
          { position: [7.5, 1.4, -6], size: [2.5, 2.8, 2.5], color: '#7a5c3d', material: 'wood' },
        ],
        spawners: [
          { id: 'ar1', kind: 'area', position: [-9, 0, -10], size: [3, 0, 3], actorTemplateId: 'rusher_bot' },
          { id: 'ar2', kind: 'area', position: [0, 0, -11], size: [4, 0, 2], actorTemplateId: 'rusher_bot' },
          { id: 'ar3', kind: 'area', position: [9, 0, -10], size: [3, 0, 3], actorTemplateId: 'rusher_bot' },
          { id: 'ar4', kind: 'area', position: [-10, 0, -2], size: [2, 0, 4], actorTemplateId: 'rusher_bot' },
          { id: 'ar5', kind: 'area', position: [10, 0, -2], size: [2, 0, 4], actorTemplateId: 'rusher_bot' },
        ],
        actors: [
          {
            id: 'rusher_bot',
            hp: 100,
            armor: 25,
            body: { shape: 'humanoid', weapon: 'phantom' },
            behaviors: [{ kind: 'patrol' }, { kind: 'shooter' }],
          },
        ],
        rules: {
          duration: 90,
          scoring: 'clicking',
          weapon: 'vandal',
          playerMovable: true,
          playerDeath: 'endRound',
          healOnKill: true,
          maxAlive: 4,
          spawnInterval: 0.45,
        },
      },
    },
  },

  // 10. ATTACK / DEFENSE — ASCENT A-MAIN PRE-AIM (攻防训练 — Real 6-Angle Site Clear)
  {
    item: {
      id: 'preaim-ascent-a',
      name: 'Ascent A-Main Pre-Aim',
      nameTh: 'บุกเคลียร์มุม A-Main (Pre-Aim)',
      description: 'Structured 6-angle Ascent A-Site entry clear: Wine → Gen → Dice → Tree → Hell → elevated Heaven. No rear respawns; clear all 6 to reset to A-Main (+1500 bonus).',
      descriptionTh: 'ซ้อมบุกเคลียร์มุม Ascent ไซต์ A แบบไล่เช็กทีละจุด: Wine → Gen → Dice → Tree → Hell → Heaven (บนชั้น 2) ไม่มีบอทเกิดข้างหลัง เคลียร์ครบ 6 มุมรับ +1,500 แล้ววนรอบใหม่',
      category: 'attack_defense',
      subMode: 'preaim',
      type: 'aim',
      mapId: 'ascent',
      shareCode: 'e301000000000001',
      defaultRank: 'iron',
    },
    scene: {
      authorNickname: 'GoodAim Valm',
      doc: {
        schemaVersion: 2,
        meta: { name: 'Ascent A-Main Pre-Aim', mapTheme: 'ascent' },
        environment: ASCENT_A_ENVIRONMENT,
        playerSpawn: { position: [-8.1, 0, 15.8], yaw: 0 },
        blocks: ASCENT_A_SITE_BLOCKS,
        spawners: [
          { id: 'aa_wine', kind: 'fixed', position: [-15.2, 0, 3.0], actorTemplateId: 'site_holder', callout: 'WINE' },
          { id: 'aa_gen', kind: 'fixed', position: [-6.5, 0, -0.5], actorTemplateId: 'site_holder', callout: 'GEN' },
          { id: 'aa_dice', kind: 'fixed', position: [0.0, 0, -3.5], actorTemplateId: 'site_peeker', callout: 'DICE' },
          { id: 'aa_tree', kind: 'fixed', position: [8.1, 0, 1.8], actorTemplateId: 'tree_peeker', callout: 'TREE' },
          { id: 'aa_hell', kind: 'fixed', position: [-6.4, 0, -12.6], actorTemplateId: 'site_holder', callout: 'HELL' },
          { id: 'aa_heaven', kind: 'fixed', position: [1.1, 2.76, -11.5], actorTemplateId: 'heaven_peeker', callout: 'HEAVEN' },
        ],
        actors: [
          {
            id: 'site_holder',
            hp: 100,
            armor: 50,
            body: { shape: 'humanoid', weapon: 'vandal' },
            behaviors: [{ kind: 'shooter' }, { kind: 'respawn', mode: 'never' }],
          },
          {
            id: 'site_peeker',
            hp: 100,
            armor: 50,
            body: { shape: 'humanoid', weapon: 'phantom' },
            behaviors: [
              { kind: 'strafe', speed: 4.5, distance: 1.4, counterStrafe: true },
              { kind: 'shooter' },
              { kind: 'respawn', mode: 'never' },
            ],
          },
          {
            id: 'tree_peeker',
            hp: 100,
            armor: 50,
            body: { shape: 'humanoid', weapon: 'vandal' },
            behaviors: [
              { kind: 'strafe', speed: 4.3, distance: 1.1, counterStrafe: true },
              { kind: 'shooter' },
              { kind: 'respawn', mode: 'never' },
            ],
          },
          {
            id: 'heaven_peeker',
            hp: 100,
            armor: 50,
            body: { shape: 'humanoid', weapon: 'vandal' },
            behaviors: [
              { kind: 'strafe', speed: 4.5, distance: 1.8, counterStrafe: true },
              { kind: 'shooter' },
              { kind: 'respawn', mode: 'never' },
            ],
          },
        ],
        rules: {
          duration: 120,
          scoring: 'clicking',
          weapon: 'vandal',
          playerMovable: true,
          playerDeath: 'respawn',
          healOnKill: true,
          clearCourse: true,
          maxAlive: 6,
          spawnInterval: 0.1,
        },
      },
    },
  },

  // 11. ATTACK / DEFENSE — ASCENT A-SITE HOLD (攻防训练 — Real Choke-Point Defense)
  {
    item: {
      id: 'hold-site-entry',
      name: 'Ascent A-Site Hold',
      nameTh: 'กันไซท์ A รับมือทีมบุก (Site Hold)',
      description: 'Defend Ascent A-Site from Dice, Gen, Hell, or Heaven as attackers wide-swing and execute through A-Main and Tree Door.',
      descriptionTh: 'ยืนกันไซท์ A ของ Ascent (เล่นได้ทั้งมุม Dice, Gen, Hell หรือขึ้นบันไดไป Heaven) รับมือทีมบุกที่วิ่งพีคและดันเข้ามาจากช่อง A-Main และประตู Tree',
      category: 'attack_defense',
      subMode: 'hold',
      type: 'hold',
      mapId: 'ascent',
      shareCode: 'e302000000000002',
      defaultRank: 'gold',
    },
    scene: {
      authorNickname: 'GoodAim Valm',
      doc: {
        schemaVersion: 2,
        meta: { name: 'Ascent A-Site Hold', mapTheme: 'ascent' },
        environment: ASCENT_A_ENVIRONMENT,
        playerSpawn: { position: [-0.8, 0, -6.2], yaw: Math.PI },
        blocks: ASCENT_A_SITE_BLOCKS,
        spawners: [
          { id: 'h_amain_wide', kind: 'fixed', position: [-8.1, 0, 13.8], actorTemplateId: 'amain_wide_entry', callout: 'A-MAIN' },
          { id: 'h_amain_def', kind: 'fixed', position: [-6.6, 0, 11.4], actorTemplateId: 'amain_default_peek', callout: 'A-MAIN' },
          { id: 'h_tree_push', kind: 'fixed', position: [13.2, 0, 7.5], actorTemplateId: 'tree_door_push', callout: 'TREE' },
          { id: 'h_tree_peek', kind: 'fixed', position: [11.8, 0, 2.0], actorTemplateId: 'tree_door_jiggle', callout: 'TREE' },
        ],
        actors: [
          {
            id: 'amain_wide_entry',
            hp: 100,
            armor: 50,
            body: { shape: 'humanoid', weapon: 'vandal' },
            behaviors: [
              {
                kind: 'cross',
                speed: 5.1,
                waypoints: [
                  [-8.1, 0, 6.2],
                  [-7.6, 0, 2.2],
                  [-8.1, 0, 6.2],
                  [-8.1, 0, 11.5],
                ],
              },
              { kind: 'shooter' },
              { kind: 'respawn', mode: 'reSpawner' },
            ],
          },
          {
            id: 'amain_default_peek',
            hp: 100,
            armor: 50,
            body: { shape: 'humanoid', weapon: 'phantom' },
            behaviors: [
              {
                kind: 'cross',
                speed: 5.0,
                waypoints: [
                  [-6.6, 0, 5.4],
                  [-1.8, 0, 4.4],
                  [-6.6, 0, 5.4],
                  [-6.6, 0, 10.6],
                ],
              },
              { kind: 'shooter' },
              { kind: 'respawn', mode: 'reSpawner' },
            ],
          },
          {
            id: 'tree_door_push',
            hp: 100,
            armor: 50,
            body: { shape: 'humanoid', weapon: 'vandal' },
            behaviors: [
              {
                kind: 'cross',
                speed: 5.1,
                waypoints: [
                  [12.4, 0, 1.8],
                  [6.8, 0, 1.8],
                  [12.4, 0, 1.8],
                  [13.0, 0, 6.5],
                ],
              },
              { kind: 'shooter' },
              { kind: 'respawn', mode: 'reSpawner' },
            ],
          },
          {
            id: 'tree_door_jiggle',
            hp: 100,
            armor: 50,
            body: { shape: 'humanoid', weapon: 'phantom' },
            behaviors: [
              {
                kind: 'cross',
                speed: 4.9,
                waypoints: [
                  [7.8, 0, 1.8],
                  [5.2, 0, -0.4],
                  [7.8, 0, 1.8],
                  [11.8, 0, 2.0],
                ],
              },
              { kind: 'shooter' },
              { kind: 'respawn', mode: 'reSpawner' },
            ],
          },
        ],
        rules: {
          duration: 90,
          scoring: 'clicking',
          weapon: 'phantom',
          playerMovable: true,
          playerDeath: 'endRound',
          healOnKill: true,
          maxAlive: 3,
          spawnInterval: 0.9,
        },
      },
    },
  },

  // 12. SHOOTING TRAINING — DOUBLE SHOT (2-Tap Burst Control)
  {
    item: {
      id: 'shooting-doubleshot',
      name: 'Double Shot (2-Tap Burst)',
      nameTh: 'ฝึกยิงเบิร์ส 2 นัด (Double Shot)',
      description: 'Each bot requires exactly 2 valid hits to eliminate. Master VALORANT 2-bullet bursts and recoil reset.',
      descriptionTh: 'บอททุกตัวต้องยิงโดนครบ 2 นัดพอดีถึงจะตาย ฝึกจังหวะเบิร์ส 2 นัดและคุมแรงดีดสไตล์ VALORANT',
      category: 'shooting',
      subMode: 'doubleshot',
      type: 'aim',
      mapId: 'kingdom',
      shareCode: 'o101000000000012',
      defaultRank: 'off',
    },
    scene: {
      authorNickname: 'GoodAim Valm',
      doc: {
        schemaVersion: 2,
        meta: { name: 'Double Shot (2-Tap Burst)', mapTheme: 'kingdom' },
        environment: { skyColor: '#1a2536', fogColor: '#141d2b', arenaSize: [28, 30] },
        playerSpawn: { position: [0, 0, 9.5], yaw: 0 },
        blocks: [
          { position: [-10.5, 1.8, -2], size: [1.2, 3.6, 18], color: '#263142', material: 'metal' },
          { position: [10.5, 1.8, -2], size: [1.2, 3.6, 18], color: '#263142', material: 'metal' },
          { position: [0, 0.55, 5.5], size: [15, 1.1, 0.45], color: '#2e3a4c', material: 'metal' },
        ],
        spawners: [
          { id: 'ds1', kind: 'area', position: [-5.0, 0, -5.5], size: [3.2, 0, 2.5], actorTemplateId: 'double_bot' },
          { id: 'ds2', kind: 'area', position: [0, 0, -6.5], size: [3.4, 0, 2.5], actorTemplateId: 'double_bot' },
          { id: 'ds3', kind: 'area', position: [5.0, 0, -5.5], size: [3.2, 0, 2.5], actorTemplateId: 'double_bot' },
        ],
        actors: [
          {
            id: 'double_bot',
            hp: 100,
            armor: 50,
            body: { shape: 'humanoid', weapon: 'vandal' },
            behaviors: [{ kind: 'respawn', mode: 'reSpawner' }],
          },
        ],
        rules: {
          duration: 60,
          scoring: 'clicking',
          weapon: 'vandal',
          playerMovable: false,
          requiredHitsToKill: 2,
          maxAlive: 3,
          spawnInterval: 0.08,
        },
      },
    },
  },

  // 13. SHOOTING TRAINING — MICRO CORRECTION (Tight Cluster)
  {
    item: {
      id: 'shooting-micro-correction',
      name: 'Micro Correction (Tight Cluster)',
      nameTh: 'ฝึกแก้เป้าระยะสั้น (Micro Correction)',
      description: 'Targets spawn tightly clustered at medium-long range so every kill trains small micro-adjustments on Touch & Gyro.',
      descriptionTh: 'บอทเกิดเกาะกลุ่มแคบๆ ระยะกลาง-ไกล บังคับให้ฝึกขยับเป้าแก้ระยะสั้น (Micro-Adjust) ด้วยนิ้วและ Gyroscope',
      category: 'shooting',
      subMode: 'micro',
      type: 'aim',
      mapId: 'kingdom',
      shareCode: 'o102000000000013',
      defaultRank: 'off',
    },
    scene: {
      authorNickname: 'GoodAim Valm',
      doc: {
        schemaVersion: 2,
        meta: { name: 'Micro Correction', mapTheme: 'kingdom' },
        environment: { skyColor: '#192434', fogColor: '#131c29', arenaSize: [28, 34] },
        playerSpawn: { position: [0, 0, 11.5], yaw: 0 },
        blocks: [
          { position: [-6.5, 1.8, -2], size: [3.5, 3.6, 1.2], color: '#273345', material: 'metal' },
          { position: [6.5, 1.8, -2], size: [3.5, 3.6, 1.2], color: '#273345', material: 'metal' },
        ],
        spawners: [
          { id: 'mc1', kind: 'area', position: [-1.15, 0, -5.0], size: [0.95, 0, 1.4], actorTemplateId: 'micro_bot' },
          { id: 'mc2', kind: 'area', position: [0.0, 0, -5.6], size: [0.95, 0, 1.4], actorTemplateId: 'micro_bot' },
          { id: 'mc3', kind: 'area', position: [1.15, 0, -5.0], size: [0.95, 0, 1.4], actorTemplateId: 'micro_bot' },
        ],
        actors: [
          {
            id: 'micro_bot',
            hp: 100,
            armor: 0,
            body: { shape: 'humanoid', weapon: 'vandal' },
            behaviors: [{ kind: 'respawn', mode: 'reSpawner' }],
          },
        ],
        rules: {
          duration: 60,
          scoring: 'clicking',
          weapon: 'vandal',
          playerMovable: false,
          maxAlive: 3,
          spawnInterval: 0.04,
        },
      },
    },
  },

  // 14. SKILL TRAINING — REACTION SPEED TEST (CLOSE RANGE)
  {
    item: {
      id: 'reaction-close',
      name: 'Reaction Speed — Close Range',
      nameTh: 'ทดสอบรีแอคชัน — ระยะใกล้ (ms)',
      description: 'Hold the close doorway angle and click the instant a bot appears (15 trials). Choose Rank for 5 speed tiers (750ms → 230ms).',
      descriptionTh: 'เล็งดักมุมประตูระยะใกล้แล้วยิงทันทีที่บอทโผล่ (15 รอบ) วัดความไวเป็น ms เลือก Rank เพื่อปรับความยาก 5 ระดับ (750ms → 230ms)',
      category: 'skill',
      subMode: 'reaction',
      type: 'hold',
      mapId: 'kingdom',
      shareCode: 'o201000000000014',
      defaultRank: 'gold',
    },
    scene: {
      authorNickname: 'GoodAim Valm',
      doc: {
        schemaVersion: 2,
        meta: { name: 'Reaction Speed — Close', mapTheme: 'kingdom' },
        environment: { skyColor: '#1b2638', fogColor: '#141d2b', arenaSize: [22, 24] },
        playerSpawn: { position: [0, 0, 5.5], yaw: 0 },
        blocks: [
          // Tight doorway framing the close peek lane (~8m ahead)
          { position: [-3.8, 2.0, -1.2], size: [5.0, 4.0, 1.2], color: '#2b3648', material: 'metal' },
          { position: [3.8, 2.0, -1.2], size: [5.0, 4.0, 1.2], color: '#2b3648', material: 'metal' },
        ],
        spawners: [
          { id: 'rc1', kind: 'area', position: [0, 0, -2.8], size: [1.5, 0, 0.4], actorTemplateId: 'react_close_bot' },
        ],
        actors: [
          {
            id: 'react_close_bot',
            hp: 100,
            armor: 0,
            body: { shape: 'humanoid', weapon: 'vandal' },
            behaviors: [],
          },
        ],
        rules: {
          duration: 0,
          scoring: 'clicking',
          weapon: 'vandal',
          playerMovable: false,
          reactionMode: true,
          reactionDelayRange: [0.85, 2.3],
          reactionTrials: 15,
          maxAlive: 1,
        },
      },
    },
  },

  // 15. SKILL TRAINING — REACTION SPEED TEST (LONG RANGE)
  {
    item: {
      id: 'reaction-long',
      name: 'Reaction Speed — Long Range',
      nameTh: 'ทดสอบรีแอคชัน — ระยะไกล (ms)',
      description: 'Hold a long Ascent corridor angle (21m) and snap-fire the moment the bot peeks (15 trials, 5 difficulty tiers).',
      descriptionTh: 'ดักมุมทางยาว Ascent ระยะไกล (21 เมตร) แล้วยิงทันทีที่บอทโผล่ (15 รอบ) ฝึกทั้งรีแอคชันและความนิ่งระยะไกล',
      category: 'skill',
      subMode: 'reaction',
      type: 'hold',
      mapId: 'ascent',
      shareCode: 'o202000000000015',
      defaultRank: 'gold',
    },
    scene: {
      authorNickname: 'GoodAim Valm',
      doc: {
        schemaVersion: 2,
        meta: { name: 'Reaction Speed — Long', mapTheme: 'ascent' },
        environment: { skyColor: '#5680b5', fogColor: '#314968', arenaSize: [28, 36] },
        playerSpawn: { position: [0, 0, 12.5], yaw: 0 },
        blocks: [
          // Long Ascent A-Long / Mid corridor walls framing a narrow peek gap
          { position: [-5.5, 2.2, -5.0], size: [7.6, 4.4, 1.4], color: '#c7885a', material: 'concrete' },
          { position: [5.5, 2.2, -5.0], size: [7.6, 4.4, 1.4], color: '#c7885a', material: 'concrete' },
          { position: [-8.5, 1.8, 3.5], size: [1.6, 3.6, 15.0], color: '#b87a4e', material: 'concrete' },
          { position: [8.5, 1.8, 3.5], size: [1.6, 3.6, 15.0], color: '#b87a4e', material: 'concrete' },
        ],
        spawners: [
          { id: 'rl1', kind: 'area', position: [0, 0, -8.5], size: [2.2, 0, 0.5], actorTemplateId: 'react_long_bot' },
        ],
        actors: [
          {
            id: 'react_long_bot',
            hp: 100,
            armor: 0,
            body: { shape: 'humanoid', weapon: 'vandal' },
            behaviors: [],
          },
        ],
        rules: {
          duration: 0,
          scoring: 'clicking',
          weapon: 'vandal',
          playerMovable: false,
          reactionMode: true,
          reactionDelayRange: [0.95, 2.5],
          reactionTrials: 15,
          maxAlive: 1,
        },
      },
    },
  },

  // 16. SKILL TRAINING — AIM BENCHMARK (BASELINE GRADE TEST)
  {
    item: {
      id: 'skill-benchmark',
      name: 'Aim Benchmark (Baseline Grade)',
      nameTh: 'วัดระดับความแม่น (Aim Benchmark)',
      description: 'Standardized 60s mixed static & strafing evaluation. Calculates your IRON–RADIANT grade and tracks progress vs Personal Baseline.',
      descriptionTh: 'ด่านทดสอบมาตรฐาน 60 วิ (บอทนิ่ง + สเตรฟผสม) สรุปเกรด IRON–RADIANT พร้อมกราฟเทียบพัฒนาการกับ Baseline ของคุณเอง',
      category: 'skill',
      subMode: 'benchmark',
      type: 'aim',
      mapId: 'kingdom',
      shareCode: 'o203000000000016',
      defaultRank: 'off',
    },
    scene: {
      authorNickname: 'GoodAim Valm',
      doc: {
        schemaVersion: 2,
        meta: { name: 'Aim Benchmark', mapTheme: 'kingdom' },
        environment: { skyColor: '#1a2538', fogColor: '#121b29', arenaSize: [28, 32] },
        playerSpawn: { position: [0, 0, 10.0], yaw: 0 },
        blocks: [
          { position: [-11.5, 1.8, -2], size: [1.2, 3.6, 20], color: '#263142', material: 'metal' },
          { position: [11.5, 1.8, -2], size: [1.2, 3.6, 20], color: '#263142', material: 'metal' },
          { position: [0, 0.55, 6.0], size: [16, 1.1, 0.45], color: '#2e3a4c', material: 'metal' },
        ],
        spawners: [
          { id: 'bm1', kind: 'area', position: [-5.5, 0, -5.5], size: [3.2, 0, 3.0], actorTemplateId: 'bench_static' },
          { id: 'bm2', kind: 'area', position: [0, 0, -7.2], size: [3.6, 0, 2.5], actorTemplateId: 'bench_strafe' },
          { id: 'bm3', kind: 'area', position: [5.5, 0, -5.5], size: [3.2, 0, 3.0], actorTemplateId: 'bench_static' },
        ],
        actors: [
          {
            id: 'bench_static',
            hp: 100,
            armor: 25,
            body: { shape: 'humanoid', weapon: 'vandal' },
            behaviors: [{ kind: 'respawn', mode: 'reSpawner' }],
          },
          {
            id: 'bench_strafe',
            hp: 100,
            armor: 25,
            body: { shape: 'humanoid', weapon: 'vandal' },
            behaviors: [
              { kind: 'strafe', speed: 4.5, distance: 3.0, counterStrafe: true },
              { kind: 'respawn', mode: 'reSpawner' },
            ],
          },
        ],
        rules: {
          duration: 60,
          scoring: 'clicking',
          weapon: 'vandal',
          playerMovable: true,
          maxAlive: 3,
          spawnInterval: 0.1,
        },
      },
    },
  },
  // =========================================================================
  // NEW MODES PACK (Aimlabs / KovaaK's / Aimflare / AimX / GyroDrill inspired)
  // =========================================================================

  // 1. Tactical: Retake Spike (Ascent A-Site)
  {
    item: {
      id: 'retake-spike-ascent',
      name: 'Retake Spike (Ascent A-Site)',
      nameTh: 'Retake Spike (เคลียร์ไซต์ A กู้ระเบิด)',
      description: 'Spike is ticking Default on Ascent A-Site (45s)! Clear defenders or sneak onto the Spike to TAP fake-defuse (baits nearby bots to peek) and HOLD defuse (7s total with 50% half-defuse checkpoint).',
      descriptionTh: 'Spike วางอยู่ที่ Default ไซต์ A (45 วิ)! ยิงเคลียร์มุมหรือย่องไปที่ Spike เพื่อกด TAP หลอกเสียงให้บอทพีคออกมา และกดค้างกู้ 7 วิ (ล็อก Checkpoint ครึ่งหลอด 50% ได้เหมือนเกมจริง)',
      category: 'attack_defense',
      subMode: 'retake',
      type: 'aim',
      mapId: 'ascent',
      shareCode: 'ga20000000000001',
      defaultRank: 'platinum',
    },
    scene: {
      authorNickname: 'GoodAim Valm',
      doc: {
        schemaVersion: 2,
        meta: { name: 'Retake Spike (Ascent A)', mapTheme: 'ascent' },
        environment: ASCENT_A_ENVIRONMENT,
        playerSpawn: { position: [7.4, 0, -8.2], yaw: 2.23 },
        blocks: ASCENT_A_SITE_BLOCKS,
        spawners: [
          { id: 'rt_gen', kind: 'fixed', position: [-6.5, 0, -0.5], actorTemplateId: 'retake_def_hold', callout: 'GEN' },
          { id: 'rt_dice', kind: 'fixed', position: [0.2, 0, -3.5], actorTemplateId: 'retake_def_strafe', callout: 'DICE' },
          { id: 'rt_tree', kind: 'fixed', position: [7.8, 0, 1.8], actorTemplateId: 'retake_def_strafe', callout: 'TREE' },
          { id: 'rt_wine', kind: 'fixed', position: [-14.8, 0, 3.0], actorTemplateId: 'retake_def_hold', callout: 'WINE' },
          { id: 'rt_amain', kind: 'fixed', position: [-8.1, 0, 9.2], actorTemplateId: 'retake_def_strafe', callout: 'A-MAIN' },
        ],
        actors: [
          {
            id: 'retake_def_hold',
            hp: 100,
            armor: 50,
            body: { shape: 'humanoid', weapon: 'vandal' },
            behaviors: [{ kind: 'shooter' }, { kind: 'respawn', mode: 'never' }],
          },
          {
            id: 'retake_def_strafe',
            hp: 100,
            armor: 50,
            body: { shape: 'humanoid', weapon: 'phantom' },
            behaviors: [
              { kind: 'strafe', speed: 4.8, distance: 1.5, counterStrafe: true },
              { kind: 'shooter' },
              { kind: 'respawn', mode: 'never' },
            ],
          },
        ],
        rules: {
          duration: 0,
          scoring: 'clicking',
          weapon: 'vandal',
          playerMovable: true,
          playerDeath: 'endRound',
          healOnKill: true,
          maxAlive: 5,
          spikeMode: 'retake',
          spikeTimerSec: 45,
          spikePosition: [-1.2, 0, -1.5],
        },
      },
    },
  },

  // 2. Tactical: Defend Spike (Ascent A-Site Post-Plant 45s)
  {
    item: {
      id: 'defend-spike-site',
      name: 'Defend Spike (Ascent Post-Plant 45s)',
      nameTh: 'Defend Spike (กันบอมบ์ไซต์ A 45 วิ)',
      description: 'Spike is planted Default on Ascent A-Site! Hold for 45s against CT retakers swinging from Heaven, Hell/CT, and Tree Door.',
      descriptionTh: 'วาง Spike ที่ Default ไซต์ A แล้ว! ยืนคุมมุมกันบอมบ์ให้ครบ 45 วิ จากฝ่าย CT ที่รีเทคเข้ามาจาก Heaven, Hell และประตู Tree',
      category: 'attack_defense',
      subMode: 'defend',
      type: 'hold',
      mapId: 'ascent',
      shareCode: 'ga20000000000002',
      defaultRank: 'gold',
    },
    scene: {
      authorNickname: 'GoodAim Valm',
      doc: {
        schemaVersion: 2,
        meta: { name: 'Defend Spike (Ascent A)', mapTheme: 'ascent' },
        environment: ASCENT_A_ENVIRONMENT,
        playerSpawn: { position: [-8.1, 0, 10.0], yaw: -0.35 },
        blocks: ASCENT_A_SITE_BLOCKS,
        spawners: [
          { id: 'df_heaven', kind: 'fixed', position: [1.1, 2.76, -11.5], actorTemplateId: 'defend_heaven_peek', callout: 'HEAVEN' },
          { id: 'df_hell', kind: 'fixed', position: [0.5, 0, -12.4], actorTemplateId: 'defend_ct_push', callout: 'CT/HELL' },
          { id: 'df_tree', kind: 'fixed', position: [12.2, 0, 1.8], actorTemplateId: 'defend_tree_push', callout: 'TREE' },
        ],
        actors: [
          {
            id: 'defend_heaven_peek',
            hp: 100,
            armor: 50,
            body: { shape: 'humanoid', weapon: 'vandal' },
            behaviors: [
              { kind: 'strafe', speed: 4.6, distance: 2.0, counterStrafe: true },
              { kind: 'shooter' },
              { kind: 'respawn', mode: 'reSpawner' },
            ],
          },
          {
            id: 'defend_ct_push',
            hp: 100,
            armor: 50,
            body: { shape: 'humanoid', weapon: 'phantom' },
            behaviors: [
              {
                kind: 'cross',
                speed: 4.9,
                waypoints: [
                  [0.5, 0, -7.2],
                  [-2.0, 0, -4.5],
                  [0.5, 0, -7.2],
                  [0.5, 0, -12.4],
                ],
              },
              { kind: 'shooter' },
              { kind: 'respawn', mode: 'reSpawner' },
            ],
          },
          {
            id: 'defend_tree_push',
            hp: 100,
            armor: 50,
            body: { shape: 'humanoid', weapon: 'vandal' },
            behaviors: [
              {
                kind: 'cross',
                speed: 5.0,
                waypoints: [
                  [7.6, 0, 1.8],
                  [5.2, 0, -0.5],
                  [7.6, 0, 1.8],
                  [12.2, 0, 1.8],
                ],
              },
              { kind: 'shooter' },
              { kind: 'respawn', mode: 'reSpawner' },
            ],
          },
        ],
        rules: {
          duration: 0,
          scoring: 'clicking',
          weapon: 'phantom',
          playerMovable: true,
          playerDeath: 'endRound',
          healOnKill: true,
          maxAlive: 3,
          spawnInterval: 0.85,
          spikeMode: 'defend',
          spikeTimerSec: 45,
          spikePosition: [-1.2, 0, -1.5],
        },
      },
    },
  },

  // 3. Tactical: Miss = Vanish (One-Chance Peek)
  {
    item: {
      id: 'vanish-onechance',
      name: 'Miss = Vanish (One-Chance Peek)',
      nameTh: 'พลาดแล้วหาย (One-Chance Peek)',
      description: 'Miss your first shot and the target instantly retreats! Forces calm first-bullet precision and crisp crosshair placement.',
      descriptionTh: 'ยิงนัดแรกพลาด = บอทหลบหายทันที! บังคับฝึกความแม่นยำนัดแรก (First-Bullet Accuracy) ไม่พึ่งสเปรย์แก้ตัว',
      category: 'attack_defense',
      subMode: 'vanish',
      type: 'aim',
      mapId: 'kingdom',
      shareCode: 'ga20000000000003',
      defaultRank: 'off',
    },
    scene: {
      authorNickname: 'GoodAim Valm',
      doc: {
        schemaVersion: 2,
        meta: { name: 'Miss = Vanish', mapTheme: 'kingdom' },
        environment: { skyColor: '#162234', fogColor: '#0f1824', arenaSize: [26, 28] },
        playerSpawn: { position: [0, 0, 9.0], yaw: 0 },
        blocks: [
          { position: [0, 0.55, 5.2], size: [14, 1.1, 0.45], color: '#2e3a4c', material: 'metal' },
        ],
        spawners: [
          { id: 'vn1', kind: 'area', position: [-4.5, 0, -4.5], size: [3.2, 0, 2.2], actorTemplateId: 'vanish_bot' },
          { id: 'vn2', kind: 'area', position: [0, 0, -6.5], size: [3.6, 0, 2.4], actorTemplateId: 'vanish_bot' },
          { id: 'vn3', kind: 'area', position: [4.5, 0, -4.5], size: [3.2, 0, 2.2], actorTemplateId: 'vanish_bot' },
        ],
        actors: [
          {
            id: 'vanish_bot',
            hp: 100,
            armor: 0,
            body: { shape: 'humanoid', weapon: 'vandal' },
            behaviors: [{ kind: 'respawn', mode: 'reSpawner' }],
          },
        ],
        rules: {
          duration: 60,
          scoring: 'clicking',
          weapon: 'vandal',
          playerMovable: false,
          headshotsOnly: true,
          maxAlive: 1,
          spawnInterval: 0.4,
          missVanish: true,
          missVanishMaxMisses: 1,
        },
      },
    },
  },

  // 4. Tactical: Operator / Sniper Angle Hold
  {
    item: {
      id: 'sniper-op-hold',
      name: 'Operator Hold (Sniper Peek)',
      nameTh: 'ดักสไนเปอร์ (Operator Angle Hold)',
      description: 'Hold a tight corridor with the Operator as fast wide-peekers cross your scope gap. Pure reflex and micro-flicks.',
      descriptionTh: 'ถือ Operator ดักมุมช่องแคบ ยิงบอทที่วิ่ง Wide Peek ตัดผ่านหน้ากล้องให้ทันในนัดเดียว',
      category: 'attack_defense',
      subMode: 'sniper',
      type: 'hold',
      mapId: 'ascent',
      shareCode: 'ga20000000000004',
      defaultRank: 'off',
    },
    scene: {
      authorNickname: 'GoodAim Valm',
      doc: {
        schemaVersion: 2,
        meta: { name: 'Operator Hold', mapTheme: 'ascent' },
        environment: { skyColor: '#1d2b40', fogColor: '#121b28', arenaSize: [28, 36] },
        playerSpawn: { position: [0, 0, 12.0], yaw: 0 },
        blocks: [
          { position: [-4.6, 2.0, -4.5], size: [6.0, 4.0, 1.4], color: '#3b4a5e', material: 'concrete' },
          { position: [4.6, 2.0, -4.5], size: [6.0, 4.0, 1.4], color: '#3b4a5e', material: 'concrete' },
        ],
        spawners: [
          { id: 'op1', kind: 'fixed', position: [-5.5, 0, -8.5], actorTemplateId: 'op_peeker' },
        ],
        actors: [
          {
            id: 'op_peeker',
            hp: 100,
            armor: 50,
            body: { shape: 'humanoid', weapon: 'vandal' },
            behaviors: [
              {
                kind: 'cross',
                speed: 6.2,
                waypoints: [
                  [-5.8, 0, -8.5],
                  [5.8, 0, -8.5],
                ],
              },
              { kind: 'respawn', mode: 'reSpawner' },
            ],
          },
        ],
        rules: {
          duration: 60,
          scoring: 'clicking',
          weapon: 'operator',
          playerMovable: false,
          maxAlive: 1,
          spawnInterval: 0.6,
        },
      },
    },
  },

  // 5. Agent / Duel: 1v1 Arena (Strafe Duel)
  {
    item: {
      id: 'duel-1v1-arena',
      name: '1v1 Arena (Strafe Duel)',
      nameTh: '1v1 Arena (ดวล ADAD หยุดยิง)',
      description: 'Head-to-head 1v1 combat duel. Out-strafe and counter-strafe an active ADAD opponent in an open tactical arena.',
      descriptionTh: 'ดวล 1 ต่อ 1 กับบอทที่วิ่งสลับ ADAD และยิงสวน ฝึกเดินหลบ + หยุดยิงใน Deadzone (ฆ่าแล้วฮีลเลือด)',
      category: 'agent',
      subMode: 'duel',
      type: 'aim',
      mapId: 'boxyard',
      shareCode: 'ga20000000000005',
      defaultRank: 'platinum',
    },
    scene: {
      authorNickname: 'GoodAim Valm',
      doc: {
        schemaVersion: 2,
        meta: { name: '1v1 Arena', mapTheme: 'boxyard' },
        environment: { skyColor: '#1d2738', fogColor: '#121822', arenaSize: [24, 28] },
        playerSpawn: { position: [0, 0, 8.0], yaw: 0 },
        blocks: [
          { position: [-6.5, 1.4, 0], size: [1.8, 2.8, 1.8], color: '#5c4b3b', material: 'wood' },
          { position: [6.5, 1.4, 0], size: [1.8, 2.8, 1.8], color: '#5c4b3b', material: 'wood' },
        ],
        spawners: [
          { id: 'd1', kind: 'area', position: [0, 0, -5.5], size: [6.0, 0, 2.5], actorTemplateId: 'duel_bot' },
        ],
        actors: [
          {
            id: 'duel_bot',
            hp: 100,
            armor: 50,
            body: { shape: 'humanoid', weapon: 'vandal' },
            behaviors: [
              { kind: 'duel', speed: 5.4, distance: 4.5, counterStrafe: true },
              { kind: 'respawn', mode: 'reSpawner' },
            ],
          },
        ],
        rules: {
          duration: 60,
          scoring: 'clicking',
          weapon: 'vandal',
          playerMovable: true,
          playerDeath: 'respawn',
          healOnKill: true,
          maxAlive: 1,
          spawnInterval: 0.35,
        },
      },
    },
  },

  // 6. Raw Aim: Spidershot (Center-to-Edge Flick)
  {
    item: {
      id: 'orb-spidershot',
      name: 'Spidershot (Center-Edge Flick)',
      nameTh: 'Spidershot (สะบัดกลาง-ขอบจอ)',
      description: 'Classic Aimlabs Spidershot: alternate between a cyan center anchor orb and random peripheral targets to build flick reset muscle memory.',
      descriptionTh: 'โหมด Spidershot สลับยิงเป้ากลางสีฟ้ากับเป้ารอบนอกแบบสุ่ม ช่วยฝึกการสะบัดยิงแล้วดึงเป้ากลับมาจุดพัก',
      category: 'shooting',
      subMode: 'spidershot',
      type: 'aim',
      mapId: 'kingdom',
      shareCode: 'ga20000000000006',
      defaultRank: 'off',
    },
    scene: {
      authorNickname: 'GoodAim Valm',
      doc: {
        schemaVersion: 2,
        meta: { name: 'Spidershot', mapTheme: 'kingdom' },
        environment: { skyColor: '#131d2c', fogColor: '#0c131d', arenaSize: [24, 24] },
        playerSpawn: { position: [0, 0, 5.0], yaw: 0 },
        blocks: [],
        spawners: [
          { id: 'sp_c', kind: 'fixed', position: [0, 1.95, -5.0], actorTemplateId: 'spider_orb' },
        ],
        actors: [
          {
            id: 'spider_orb',
            hp: 50,
            armor: 0,
            body: { shape: 'sphere', radius: 0.31 },
            behaviors: [{ kind: 'respawn', mode: 'reSpawner' }],
          },
        ],
        rules: {
          duration: 60,
          scoring: 'clicking',
          weapon: 'sheriff',
          playerMovable: false,
          maxAlive: 1,
          spidershot: true,
        },
      },
    },
  },

  // 7. Raw Aim: Dynamic Clicking (Pasu / B180)
  {
    item: {
      id: 'orb-dynamic-pasu',
      name: 'Dynamic Clicking (Pasu / B180)',
      nameTh: 'Dynamic Clicking (เป้าลอย/เด้ง Pasu)',
      description: '5 bouncing & arcing mid-air targets. Read trajectories and click-time moving aerial targets like Jett Dash or Raze Satchel.',
      descriptionTh: 'เป้ากลมลอยและเด้งกลางอากาศ 5 ลูกพร้อมกัน ฝึกอ่านวิถีแล้วคลิกยิงศัตรูที่กระโดดหรือลอยตัว',
      category: 'shooting',
      subMode: 'dynamic',
      type: 'aim',
      mapId: 'tracking',
      shareCode: 'ga20000000000007',
      defaultRank: 'off',
    },
    scene: {
      authorNickname: 'GoodAim Valm',
      doc: {
        schemaVersion: 2,
        meta: { name: 'Dynamic Clicking (Pasu)', mapTheme: 'tracking' },
        environment: { skyColor: '#132030', fogColor: '#0c1520', arenaSize: [28, 26] },
        playerSpawn: { position: [0, 0, 6.0], yaw: 0 },
        blocks: [],
        spawners: [
          { id: 'ps1', kind: 'area', position: [-3.5, 2.2, -5.5], size: [2.4, 1.0, 1.2], actorTemplateId: 'pasu_orb' },
          { id: 'ps2', kind: 'area', position: [-1.2, 2.6, -6.5], size: [2.4, 1.0, 1.2], actorTemplateId: 'pasu_orb' },
          { id: 'ps3', kind: 'area', position: [1.2, 2.3, -6.0], size: [2.4, 1.0, 1.2], actorTemplateId: 'pasu_orb' },
          { id: 'ps4', kind: 'area', position: [3.5, 2.5, -5.5], size: [2.4, 1.0, 1.2], actorTemplateId: 'pasu_orb' },
          { id: 'ps5', kind: 'area', position: [0, 2.8, -7.2], size: [3.0, 1.0, 1.2], actorTemplateId: 'pasu_orb' },
        ],
        actors: [
          {
            id: 'pasu_orb',
            hp: 50,
            armor: 0,
            body: { shape: 'sphere', radius: 0.32 },
            behaviors: [
              { kind: 'air', speed: 3.4, distance: 3.6, verticalRange: 1.55 },
              { kind: 'respawn', mode: 'reSpawner' },
            ],
          },
        ],
        rules: {
          duration: 60,
          scoring: 'clicking',
          weapon: 'guardian',
          playerMovable: false,
          maxAlive: 5,
          spawnInterval: 0.08,
        },
      },
    },
  },

  // 8. Raw Aim + Rhythm: Aim Rhythm (BPM Metronome)
  {
    item: {
      id: 'rhythm-bpm-drill',
      name: 'Aim Rhythm (BPM Metronome)',
      nameTh: 'Aim Rhythm (ยิงตามจังหวะ BPM)',
      description: 'Train consistent tap/burst cadence with a live BPM metronome (90/120/140/160 BPM). Land hits on the beat for +350 Rhythm Bonus!',
      descriptionTh: 'ฝึกยิงคุมจังหวะให้สม่ำเสมอด้วยเมโทรนอม BPM (เลือกได้ 90/120/140/160) ยิงตรงจังหวะรับโบนัส +350 ทุกนัด',
      category: 'shooting',
      subMode: 'rhythm',
      type: 'aim',
      mapId: 'kingdom',
      shareCode: 'ga20000000000008',
      defaultRank: 'off',
    },
    scene: {
      authorNickname: 'GoodAim Valm',
      doc: {
        schemaVersion: 2,
        meta: { name: 'Aim Rhythm (BPM)', mapTheme: 'kingdom' },
        environment: { skyColor: '#17152e', fogColor: '#100e20', arenaSize: [24, 24] },
        playerSpawn: { position: [0, 0, 5.2], yaw: 0 },
        blocks: [],
        spawners: [
          { id: 'rh1', kind: 'area', position: [-3.4, 2.0, -5.0], size: [2.2, 1.4, 0.5], actorTemplateId: 'rhythm_orb' },
          { id: 'rh2', kind: 'area', position: [0, 2.2, -5.0], size: [2.2, 1.4, 0.5], actorTemplateId: 'rhythm_orb' },
          { id: 'rh3', kind: 'area', position: [3.4, 2.0, -5.0], size: [2.2, 1.4, 0.5], actorTemplateId: 'rhythm_orb' },
        ],
        actors: [
          {
            id: 'rhythm_orb',
            hp: 50,
            armor: 0,
            body: { shape: 'sphere', radius: 0.34 },
            behaviors: [{ kind: 'respawn', mode: 'reSpawner' }],
          },
        ],
        rules: {
          duration: 60,
          scoring: 'clicking',
          weapon: 'guardian',
          playerMovable: false,
          maxAlive: 3,
          spawnInterval: 0.05,
          rhythmBpm: 120,
        },
      },
    },
  },

  // 9. Skill: Target Switching (Switchtrack)
  {
    item: {
      id: 'skill-switchtrack',
      name: 'Target Switching (Switchtrack)',
      nameTh: 'สลับเป้าต่อเนื่อง (Switchtrack)',
      description: '4 strafing targets with 120 HP each. Beam one down and snap immediately to the next within 0.9s for +250 Switch Bonus.',
      descriptionTh: 'เป้าเคลื่อนที่ 4 ตัว (ตัวละ 120 HP) ลากยิงให้แตกแล้วสะบัดข้ามไปตัวถัดไปทันทีภายใน 0.9 วิ รับโบนัส +250',
      category: 'skill',
      subMode: 'switchtrack',
      type: 'aim',
      mapId: 'tracking',
      shareCode: 'ga20000000000009',
      defaultRank: 'off',
    },
    scene: {
      authorNickname: 'GoodAim Valm',
      doc: {
        schemaVersion: 2,
        meta: { name: 'Target Switching', mapTheme: 'tracking' },
        environment: { skyColor: '#132030', fogColor: '#0e1722', arenaSize: [30, 28] },
        playerSpawn: { position: [0, 0, 8.0], yaw: 0 },
        blocks: [],
        spawners: [
          { id: 'sw1', kind: 'area', position: [-6.0, 0, -5.0], size: [2.5, 0, 2.0], actorTemplateId: 'switch_bot' },
          { id: 'sw2', kind: 'area', position: [-2.0, 0, -6.5], size: [2.5, 0, 2.0], actorTemplateId: 'switch_bot' },
          { id: 'sw3', kind: 'area', position: [2.0, 0, -6.5], size: [2.5, 0, 2.0], actorTemplateId: 'switch_bot' },
          { id: 'sw4', kind: 'area', position: [6.0, 0, -5.0], size: [2.5, 0, 2.0], actorTemplateId: 'switch_bot' },
        ],
        actors: [
          {
            id: 'switch_bot',
            hp: 120,
            armor: 0,
            body: { shape: 'humanoid', weapon: 'phantom' },
            behaviors: [
              { kind: 'strafe', speed: 4.5, distance: 3.0, counterStrafe: false },
              { kind: 'respawn', mode: 'reSpawner' },
            ],
          },
        ],
        rules: {
          duration: 60,
          scoring: 'clicking',
          weapon: 'phantom',
          playerMovable: false,
          maxAlive: 4,
          spawnInterval: 0.08,
          targetSwitchMode: true,
        },
      },
    },
  },

  // 10. Skill: 360° / Vertical Air Tracking
  {
    item: {
      id: 'skill-airtrack',
      name: '360° Vertical Air Tracking',
      nameTh: 'ลากเป้ากลางอากาศ (Air Tracking)',
      description: 'High-amplitude flying & bouncing sphere across wide horizontal and vertical arcs. Builds smooth vertical thumb & gyro control.',
      descriptionTh: 'เป้าบินลอยขึ้น-ลงและโค้งมุมกว้าง ฝึกคุมนิ้วแนวตั้งและไจโรสโคปให้ลากเกาะเป้านิ่งๆ',
      category: 'skill',
      subMode: 'airtrack',
      type: 'aim',
      mapId: 'tracking',
      shareCode: 'ga20000000000010',
      defaultRank: 'off',
    },
    scene: {
      authorNickname: 'GoodAim Valm',
      doc: {
        schemaVersion: 2,
        meta: { name: 'Air Tracking', mapTheme: 'tracking' },
        environment: { skyColor: '#122133', fogColor: '#0b1623', arenaSize: [30, 28] },
        playerSpawn: { position: [0, 0, 5.0], yaw: 0 },
        blocks: [],
        spawners: [
          { id: 'at1', kind: 'fixed', position: [0, 2.5, -5.8], actorTemplateId: 'air_track_orb' },
        ],
        actors: [
          {
            id: 'air_track_orb',
            hp: 99999,
            armor: 0,
            body: { shape: 'sphere', radius: 0.36 },
            behaviors: [
              { kind: 'air', speed: 4.8, distance: 6.2, verticalRange: 2.1 },
            ],
          },
        ],
        rules: {
          duration: 45,
          scoring: 'tracking',
          weapon: 'phantom',
          playerMovable: false,
          targetsInvincible: true,
          maxAlive: 1,
        },
      },
    },
  },

  // 11. Mobile Specialty: Gyro-Only Micro-Adjust & Circle Track
  {
    item: {
      id: 'skill-gyro-micro',
      name: 'Gyro-Only Micro & Circle Track',
      nameTh: 'ฝึกไจโรล้วน (Gyro Micro & Circle)',
      description: 'Locks touch-swipe look while training smooth orbital micro-tracking with your device Gyroscope (toggle Touch Assist anytime in HUD).',
      descriptionTh: 'ล็อกการปัดนิ้วชั่วคราวเพื่อบังคับใช้ Gyroscope ล้วนๆ ลากตามเป้าวงกลมขนาดเล็ก (กดสลับปัดนิ้วได้บน HUD)',
      category: 'skill',
      subMode: 'gyro',
      type: 'aim',
      mapId: 'tracking',
      shareCode: 'ga20000000000011',
      defaultRank: 'off',
    },
    scene: {
      authorNickname: 'GoodAim Valm',
      doc: {
        schemaVersion: 2,
        meta: { name: 'Gyro Micro Track', mapTheme: 'tracking' },
        environment: { skyColor: '#0f1f2b', fogColor: '#0a141d', arenaSize: [24, 24] },
        playerSpawn: { position: [0, 0, 5.2], yaw: 0 },
        blocks: [],
        spawners: [
          { id: 'gy1', kind: 'fixed', position: [0, 2.0, -5.2], actorTemplateId: 'gyro_orb' },
        ],
        actors: [
          {
            id: 'gyro_orb',
            hp: 99999,
            armor: 0,
            body: { shape: 'sphere', radius: 0.24 },
            behaviors: [
              { kind: 'circle', speed: 2.6, distance: 2.5, verticalRange: 0.95 },
            ],
          },
        ],
        rules: {
          duration: 45,
          scoring: 'tracking',
          weapon: 'phantom',
          playerMovable: false,
          targetsInvincible: true,
          maxAlive: 1,
          gyroOnlyMode: true,
        },
      },
    },
  },
];

export function getScenarioById(id: string): ScenarioEntry | undefined {
  return BUILTIN_SCENARIOS.find((s) => s.item.id === id);
}
