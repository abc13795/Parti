import { defineRoom } from '@parti/worker-sdk';

/* ============================================================
 * 《夜半宿舍》—— 双人合作守门塔防（Parti 房间权威逻辑）
 * 世界观：熄灯后的旧宿舍楼，六间房，走廊里游荡着鬼。
 * 玩家躺在床上赚金币，升级床把经济滚起来，修门、架炮台，
 * 撑过一波又一波。门破了，鬼就会进来，人就没了。
 * ============================================================ */

const TICK_MS = 100;
const RW = 5;              // 房间宽（格）
const RH = 5;              // 房间高（格）
const ROW_H = 6;           // 每行 5 格 + 1 格走廊/墙
const CORR_X = 5.75;       // 中间走廊的中线
const WORLD_W = 11.5;
const WORLD_H = 17;

// 六间房：左列 x=0，右列 x=6.5，中间 5~6.5 是走廊
const ROOMS = [
  { id: 'A', col: 0, row: 0 },
  { id: 'B', col: 1, row: 0 },
  { id: 'C', col: 0, row: 1 },
  { id: 'D', col: 1, row: 1 },
  { id: 'E', col: 0, row: 2 },
  { id: 'F', col: 1, row: 2 },
].map((r) => ({
  ...r,
  x: r.col === 0 ? 0 : 6.5,
  y: r.row * ROW_H,
  doorX: r.col === 0 ? 5 : 6.5,       // 门贴走廊
  standX: r.col === 0 ? 5.35 : 6.15,  // 鬼拍门时站的位置
}));

const ROOM_BY_ID = Object.fromEntries(ROOMS.map((r) => [r.id, r]));

const BED_RATE = [0, 2, 4, 7, 11, 16, 22, 30, 40];
const BED_COST = [0, 20, 45, 90, 170, 300, 520, 880];
const TUR_DPS = [0, 10, 20, 38, 70, 120];
const TUR_COST = [0, 25, 60, 130, 250, 450];
const DOOR_HP = [0, 400, 900, 2000, 4200, 8000, 14000];
const DOOR_COST = [0, 35, 85, 180, 380, 780];
const TUR_RANGE = 4.2;
const TUR_MAX_PER_PLAYER = 3;
const MAX_GHOSTS = 40;
const START_GOLD = 80;

const KINDS = {
  wander: { hp: 30, speed: 1.1, dmg: 6, name: '游魂' },
  fierce: { hp: 70, speed: 1.5, dmg: 11, name: '厉鬼' },
  brute: { hp: 160, speed: 0.9, dmg: 20, name: '猛鬼' },
  boss: { hp: 700, speed: 0.7, dmg: 45, name: '夜叉' },
};

const NPC_NAMES = ['阿肥', '小黎', '老王', '阿珍'];

function cellIdx(cx, cy) { return cy * RW + cx; }

function makeRoom(def) {
  return {
    id: def.id,
    owner: null,
    door: { lv: 1, hp: DOOR_HP[1], max: DOOR_HP[1], broken: false },
    cells: {},           // idx -> { type:'bed'|'turret', lv, owner, hp }
  };
}

function makePlayer(id, name, seat, isNpc) {
  return {
    id, name, seat, isNpc,
    room: null,
    gold: START_GOLD,
    alive: true,
    hp: 100,
    bedLv: 0,
    kills: 0,
  };
}

function worldPos(roomId, idx) {
  const R = ROOM_BY_ID[roomId];
  const cx = idx % RW, cy = Math.floor(idx / RW);
  return { x: R.x + cx + 0.5, y: R.y + cy + 0.5 };
}

/* ---------- 出怪 ---------- */

function pickKind(wave, rand) {
  if (wave % 5 === 0 && wave > 0) return 'boss';
  const roll = rand();
  if (wave >= 6 && roll < 0.2) return 'brute';
  if (wave >= 3 && roll < 0.55) return 'fierce';
  return 'wander';
}

function spawnWave(ctx) {
  const s = ctx.state;
  s.wave += 1;
  const w = s.wave;
  const count = Math.min(2 + Math.floor(w * 0.8), 12);
  const hpScale = 1 + 0.18 * (w - 1);
  const dmgScale = 1 + 0.1 * (w - 1);
  const alive = Object.values(s.players).filter((p) => p.alive && p.room);

  for (let i = 0; i < count; i++) {
    if (s.ghosts.length >= MAX_GHOSTS) break;
    const kind = pickKind(w, () => ctx.random());
    const K = KINDS[kind];
    const target = pickTarget(s, alive, () => ctx.random());
    if (!target) break;
    s.ghosts.push({
      id: s.ghostSeq++,
      kind,
      x: CORR_X + (ctx.random() - 0.5) * 0.5,
      y: -0.6 - i * 1.1,
      hp: Math.round(K.hp * hpScale),
      max: Math.round(K.hp * hpScale),
      dmg: K.dmg * dmgScale,
      speed: K.speed,
      room: target,
      mode: 'walk',
      phase: 1,
      w: 0,
    });
  }
  pushFeed(ctx, `第 ${w} 波来了，${count} 只`);
  ctx.broadcast('wave', { wave: w, count });
}

function pickTarget(state, alive, rand) {
  if (!alive.length) return null;
  // 门越破、等级越低的房间越招鬼
  let total = 0;
  const weights = alive.map((p) => {
    const R = state.rooms[p.room];
    const ratio = R ? R.door.hp / R.door.max : 1;
    const w = 0.6 + (1 - ratio) * 2 + Math.max(0, 4 - (R ? R.door.lv : 1)) * 0.4;
    total += w;
    return w;
  });
  let r = rand() * total;
  for (let i = 0; i < alive.length; i++) {
    r -= weights[i];
    if (r <= 0) return alive[i].room;
  }
  return alive[alive.length - 1].room;
}

function pushFeed(ctx, text) {
  const s = ctx.state;
  s.feed.unshift(text);
  if (s.feed.length > 4) s.feed.length = 4;
}

/* ---------- 经济 ---------- */

function income(ctx, dt) {
  const s = ctx.state;
  for (const p of Object.values(s.players)) {
    if (!p.alive || !p.room) continue;
    const R = s.rooms[p.room];
    if (!R) continue;
    const bed = Object.values(R.cells).find(
      (c) => c.type === 'bed' && c.owner === p.id
    );
    if (bed) p.gold += BED_RATE[bed.lv] * dt;
  }
}

/* ---------- 鬼 ---------- */

function updateGhosts(ctx, dt) {
  const s = ctx.state;
  for (let i = s.ghosts.length - 1; i >= 0; i--) {
    const g = s.ghosts[i];
    const R = ROOM_BY_ID[g.room] ? s.rooms[g.room] : null;
    if (!R) { s.ghosts.splice(i, 1); continue; }

    if (g.mode === 'walk') {
      const doorY = ROOM_BY_ID[g.room].y + 2.5;
      const standX = ROOM_BY_ID[g.room].standX;
      if (g.phase === 1) {
        // 沿走廊往下走到门前高度
        const dy = doorY - g.y;
        if (Math.abs(dy) < 0.08) { g.x = CORR_X; g.y = doorY; g.phase = 2; }
        else {
          const step = Math.sign(dy) * g.speed * dt;
          g.y += Math.abs(step) > Math.abs(dy) ? dy : step;
        }
      } else {
        // 横着挪到门口
        const dx = standX - g.x;
        if (Math.abs(dx) < 0.05) { g.x = standX; g.mode = 'door'; }
        else {
          const step = Math.sign(dx) * g.speed * dt;
          g.x += Math.abs(step) > Math.abs(dx) ? dx : step;
        }
      }
    }

    if (g.mode === 'door') {
      if (R.door.broken) {
        g.mode = 'inside';
        continue;
      }
      R.door.hp -= g.dmg * dt;
      if (R.door.hp <= 0) {
        R.door.hp = 0;
        R.door.broken = true;
        pushFeed(ctx, `${g.room} 号房的门被破了！`);
        ctx.broadcast('doorBreak', { room: g.room });
        g.mode = 'inside';
      }
    }

    if (g.mode === 'inside') {
      const Rdef = ROOM_BY_ID[g.room];
      const cx = Rdef.x + 2.5, cy = Rdef.y + 2.5;
      const dx = cx - g.x, dy = cy - g.y;
      const d = Math.hypot(dx, dy);
      if (d > 0.12) {
        const step = Math.min(g.speed * dt * 1.4, d);
        g.x += (dx / d) * step;
        g.y += (dy / d) * step;
      } else {
        g.w += dt;
        // 先咬人，没人了拆家具
        const owner = Object.values(s.players).find(
          (p) => p.alive && p.room === g.room
        );
        if (owner) {
          owner.hp -= g.dmg * dt;
          if (owner.hp <= 0) {
            owner.hp = 0;
            owner.alive = false;
            pushFeed(ctx, `${owner.name} 凉了`);
            ctx.broadcast('death', { id: owner.id, name: owner.name });
            if (owner.isNpc) clearRoom(ctx, g.room);
          }
        } else {
          const entries = Object.entries(R.cells);
          if (entries.length) {
            const [k, c] = entries[Math.floor(ctx.random() * entries.length)];
            c.hp -= g.dmg * dt * 0.8;
            if (c.hp <= 0) delete R.cells[k];
          } else {
            clearRoom(ctx, g.room);
            g.mode = 'walk';
            g.phase = 1;
            const alive = Object.values(s.players).filter((p) => p.alive && p.room);
            const next = pickTarget(s, alive, () => ctx.random());
            if (next) { g.room = next; g.y = ROOM_BY_ID[next].y + 2.5; g.x = CORR_X; }
            else { s.ghosts.splice(i, 1); }
          }
        }
      }
    }
  }
}

function clearRoom(ctx, roomId) {
  const s = ctx.state;
  const R = s.rooms[roomId];
  if (!R || R.cleared) return;
  R.cleared = true;
  for (const p of Object.values(s.players)) {
    if (p.room === roomId && p.alive) {
      p.alive = false;
      p.hp = 0;
    }
  }
  pushFeed(ctx, `${roomId} 号房彻底沦陷`);
  ctx.broadcast('roomLost', { room: roomId });
}

/* ---------- 炮台 ---------- */

function turrets(ctx, dt) {
  const s = ctx.state;
  for (const R of Object.values(s.rooms)) {
    for (const [idx, c] of Object.entries(R.cells)) {
      if (c.type !== 'turret') continue;
      const pos = worldPos(R.id, Number(idx));
      const dmg = TUR_DPS[c.lv] * dt;
      let best = null, bestD = TUR_RANGE;
      for (const g of s.ghosts) {
        const d = Math.hypot(g.x - pos.x, g.y - pos.y);
        if (d < bestD) { bestD = d; best = g; }
      }
      if (!best) continue;
      best.hp -= dmg;
      if (best.hp <= 0) {
        const owner = s.players[c.owner];
        if (owner) owner.kills += 1;
        const k = s.ghosts.indexOf(best);
        if (k >= 0) s.ghosts.splice(k, 1);
        ctx.broadcast('kill', { x: best.x, y: best.y, kind: best.kind });
      }
    }
  }
}

/* ---------- 人机同学 ---------- */

function npcThink(ctx) {
  const s = ctx.state;
  for (const p of Object.values(s.players)) {
    if (!p.isNpc || !p.alive || !p.room) continue;
    const R = s.rooms[p.room];
    if (!R || R.cleared) continue;

    const bed = Object.entries(R.cells).find(
      ([, c]) => c.type === 'bed' && c.owner === p.id
    );
    if (!bed) {
      const idx = findFreeCell(R, [12, 7, 11, 13, 17]);
      if (idx != null && p.gold >= BED_COST[1]) {
        p.gold -= BED_COST[1];
        R.cells[idx] = { type: 'bed', lv: 1, owner: p.id, hp: 120 };
        p.bedLv = 1;
      }
      continue;
    }

    const [bedIdx, bedCell] = bed;
    const turretCount = Object.values(R.cells).filter((c) => c.type === 'turret' && c.owner === p.id).length;
    const doorRatio = R.door.hp / R.door.max;

    if (bedCell.lv < 6 && p.gold >= BED_COST[bedCell.lv + 1] * 1.05) {
      p.gold -= BED_COST[bedCell.lv + 1];
      bedCell.lv += 1;
      p.bedLv = bedCell.lv;
      continue;
    }
    if (doorRatio < 0.55 && p.gold >= repairCost(R)) {
      doRepair(R, p);
      continue;
    }
    if (turretCount < 1 + Math.floor(R.door.lv / 2) && p.gold >= TUR_COST[1] * 1.1) {
      const idx = findFreeCell(R, [3, 8, 6, 9, 1, 5]);
      if (idx != null) {
        p.gold -= TUR_COST[1];
        R.cells[idx] = { type: 'turret', lv: 1, owner: p.id, hp: 90 };
      }
      continue;
    }
    if (R.door.lv < 5 && p.gold >= DOOR_COST[R.door.lv + 1] * 1.25) {
      p.gold -= DOOR_COST[R.door.lv + 1];
      upgradeDoor(R);
    }
  }
}

function findFreeCell(R, order) {
  for (const idx of order) if (!R.cells[idx]) return idx;
  for (let i = 0; i < RW * RH; i++) if (!R.cells[i]) return i;
  return null;
}

function repairCost(R) {
  const missing = R.door.max - R.door.hp;
  return Math.max(5, Math.ceil(missing * 0.2));
}

function doRepair(R, p) {
  const cost = repairCost(R);
  if (p.gold < cost) return false;
  p.gold -= cost;
  R.door.hp = Math.min(R.door.max, R.door.hp + R.door.max * 0.5);
  return true;
}

function upgradeDoor(R) {
  if (R.door.lv >= 6) return;
  R.door.lv += 1;
  R.door.max = DOOR_HP[R.door.lv];
  R.door.hp = R.door.max;
  R.door.broken = false;
}

/* ---------- 判定 ---------- */

function checkOver(ctx) {
  const s = ctx.state;
  const humans = Object.values(s.players).filter((p) => !p.isNpc);
  if (humans.length && humans.every((p) => !p.alive)) {
    s.phase = 'over';
    ctx.clearTimer('tick');
    ctx.broadcast('over', { wave: s.wave, t: Math.round(s.t) });
  }
}

function tick(ctx) {
  const s = ctx.state;
  if (s.phase !== 'playing') return;
  const dt = TICK_MS / 1000;
  s.t += dt;

  income(ctx, dt);
  s.npcTimer += dt;
  if (s.npcTimer >= 1) { s.npcTimer = 0; npcThink(ctx); }
  updateGhosts(ctx, dt);
  turrets(ctx, dt);

  s.nextIn -= dt;
  if (s.nextIn <= 0) {
    spawnWave(ctx);
    s.nextIn = Math.max(26, 38 - s.wave * 0.5);
  }

  checkOver(ctx);
  if (s.phase === 'playing') ctx.setTimer('tick', TICK_MS, () => tick(ctx));
}

/* ---------- 开局 ---------- */

function setupGame(ctx, mode) {
  const s = ctx.state;
  s.mode = mode;
  s.phase = 'playing';
  s.t = 0;
  s.wave = 0;
  s.nextIn = 20;
  s.ghosts = [];
  s.feed = [];
  s.rooms = {};
  for (const def of ROOMS) s.rooms[def.id] = makeRoom(def);

  const humans = Object.values(s.players).filter((p) => !p.isNpc);
  humans.sort((a, b) => a.seat - b.seat);
  humans.forEach((p, i) => {
    p.alive = true; p.hp = 100; p.gold = START_GOLD; p.bedLv = 1; p.kills = 0;
    p.room = mode === 'duo' ? 'A' : i === 0 ? 'A' : 'B';
    const R = s.rooms[p.room];
    R.owner = R.owner || p.id;
  });

  // 双人模式只有一个人时，补一个人机队友，方便单人试玩
  if (mode === 'duo' && humans.length === 1) {
    const pid = 'ally-1';
    const ally = makePlayer(pid, '小满（人机队友）', 9, true);
    s.players[pid] = ally;
    ally.room = 'A';
    humans.push(ally);
  }

  // 补满 6 间房的床位
  const npcRooms = mode === 'duo' ? ['B', 'C', 'D', 'E'] : ['C', 'D', 'E', 'F'];
  NPC_NAMES.forEach((name, i) => {
    const pid = 'npc-' + i;
    if (!s.players[pid]) s.players[pid] = makePlayer(pid, name, 10 + i, true);
    const p = s.players[pid];
    p.alive = true; p.hp = 100; p.gold = START_GOLD; p.bedLv = 1; p.kills = 0;
    p.room = npcRooms[i];
    s.rooms[p.room].owner = p.id;
  });

  // 每人在自己房里放一张 1 级床
  const placeBed = (p, idx) => {
    const R = s.rooms[p.room];
    if (R && !R.cells[idx]) {
      R.cells[idx] = { type: 'bed', lv: 1, owner: p.id, hp: 120 };
    }
  };
  humans.forEach((p, i) => placeBed(p, i === 0 ? cellIdx(0, 2) : cellIdx(4, 2)));
  NPC_NAMES.forEach((_, i) => {
    const p = s.players['npc-' + i];
    if (p) placeBed(p, cellIdx(2, 2));
  });

  pushFeed(ctx, mode === 'duo' ? '双人一间房：门一起守' : '一人一间房：各自为战');
  ctx.broadcast('started', { mode });
}

function playerOf(ctx, id) { return ctx.state.players[id] || null; }

function ownRoom(ctx, p) {
  if (!p || !p.room || !p.alive) return null;
  const R = ctx.state.rooms[p.room];
  if (!R || R.cleared) return null;
  return R;
}

/* ---------- 房间定义 ---------- */

export default defineRoom({
  meta: { name: '夜半宿舍', minPlayers: 1, maxPlayers: 4 },

  initialState() {
    return {
      phase: 'lobby',
      mode: 'duo',
      t: 0,
      wave: 0,
      nextIn: 0,
      npcTimer: 0,
      ghostSeq: 1,
      ghosts: [],
      feed: [],
      players: {},
      rooms: {},
      seed: Math.floor(Math.random() * 1e9),
    };
  },

  onRestore(ctx) {
    if (ctx.state.phase === 'playing') {
      ctx.setTimer('tick', TICK_MS, () => tick(ctx));
    }
  },

  onJoin(ctx, player) {
    const s = ctx.state;
    const taken = Object.values(s.players)
      .filter((p) => !p.isNpc)
      .map((p) => p.seat);
    let seat = 0;
    while (taken.includes(seat)) seat += 1;
    s.players[player.id] = makePlayer(player.id, player.name || '同学', seat, false);
    ctx.broadcast('joined', { id: player.id, name: player.name });
  },

  onLeave(ctx, player) {
    const s = ctx.state;
    const p = s.players[player.id];
    if (p) {
      p.alive = false;
      delete s.players[player.id];
    }
  },

  actions: {
    // 开局：{ mode: 'duo' | 'two' }
    start(ctx, { player, payload }) {
      const s = ctx.state;
      const p = s.players[player.id];
      if (!p || s.phase === 'playing') return;
      const mode = payload && payload.mode === 'two' ? 'two' : 'duo';
      setupGame(ctx, mode);
      ctx.setTimer('tick', TICK_MS, () => tick(ctx));
    },

    // 建造：{ idx, type: 'bed' | 'turret' }
    build(ctx, { player, payload }) {
      const s = ctx.state;
      if (s.phase !== 'playing') return;
      const p = playerOf(ctx, player.id);
      const R = ownRoom(ctx, p);
      if (!R) return;
      const idx = Number(payload && payload.idx);
      const type = payload && payload.type;
      if (!Number.isInteger(idx) || idx < 0 || idx >= RW * RH) return;
      if (R.cells[idx]) return;

      if (type === 'bed') {
        if (p.gold < BED_COST[1]) return;
        const hasBed = Object.values(R.cells).some((c) => c.type === 'bed' && c.owner === p.id);
        if (hasBed) return;
        p.gold -= BED_COST[1];
        R.cells[idx] = { type: 'bed', lv: 1, owner: p.id, hp: 120 };
        p.bedLv = 1;
      } else if (type === 'turret') {
        const mine = Object.values(R.cells).filter((c) => c.type === 'turret' && c.owner === p.id).length;
        const cap = TUR_MAX_PER_PLAYER + Math.floor(R.door.lv / 2);
        if (mine >= cap) return;
        if (p.gold < TUR_COST[1]) return;
        p.gold -= TUR_COST[1];
        R.cells[idx] = { type: 'turret', lv: 1, owner: p.id, hp: 90 };
      }
    },

    // 升级：自己的床或炮台
    upgrade(ctx, { player, payload }) {
      const s = ctx.state;
      if (s.phase !== 'playing') return;
      const p = playerOf(ctx, player.id);
      const R = ownRoom(ctx, p);
      if (!R) return;
      const idx = Number(payload && payload.idx);
      const c = R.cells[idx];
      if (!c || c.owner !== p.id) return;

      if (c.type === 'bed') {
        if (c.lv >= 8) return;
        const cost = BED_COST[c.lv + 1];
        if (p.gold < cost) return;
        p.gold -= cost; c.lv += 1; p.bedLv = c.lv;
      } else {
        if (c.lv >= 5) return;
        const cost = TUR_COST[c.lv + 1];
        if (p.gold < cost) return;
        p.gold -= cost; c.lv += 1;
      }
    },

    // 修门
    repair(ctx, { player }) {
      const s = ctx.state;
      if (s.phase !== 'playing') return;
      const p = playerOf(ctx, player.id);
      const R = ownRoom(ctx, p);
      if (!R || R.door.broken) return;
      doRepair(R, p);
    },

    // 升级门
    door(ctx, { player }) {
      const s = ctx.state;
      if (s.phase !== 'playing') return;
      const p = playerOf(ctx, player.id);
      const R = ownRoom(ctx, p);
      if (!R || R.door.lv >= 6) return;
      const cost = DOOR_COST[R.door.lv + 1];
      if (p.gold < cost) return;
      p.gold -= cost;
      upgradeDoor(R);
      ctx.broadcast('doorUp', { room: R.id, lv: R.door.lv });
    },

    restart(ctx) {
      const s = ctx.state;
      ctx.clearTimer('tick');
      s.phase = 'lobby'; s.t = 0; s.wave = 0; s.nextIn = 0; s.npcTimer = 0;
      s.ghosts = []; s.feed = []; s.rooms = {}; s.ghostSeq = 1;
      for (const p of Object.values(s.players)) {
        p.alive = true; p.hp = 100; p.gold = START_GOLD;
        p.room = null; p.bedLv = 0; p.kills = 0;
      }
      ctx.broadcast('reset', {});
    },
  },
});
