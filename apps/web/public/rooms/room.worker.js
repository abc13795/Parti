import { defineRoom } from '@parti/worker-sdk';

/* 《双头怪》：两个人共用一个身体逃出鬼屋
 * 一人控左腿一人控右腿，必须交替迈步才走得动；
 * 交替太快、同一个人连迈，都会踉跄。
 * 路上有障碍，两个人得一起跳。
 */

const TICK_MS = 100;
const GOAL = 120;         // 逃出去需要的距离
const STRIDE = 1.05;      // 一步的距离
const MIN_GAP = 0.16;     // 两次迈步的最小间隔（秒）
const IDEAL_GAP = 0.34;   // 最舒服的节奏

function mkPlayer(id, name, seat) {
  return { id, name, seat, jumps: 0, stumbles: 0 };
}

export default defineRoom({
  meta: { name: '双头怪', minPlayers: 1, maxPlayers: 2 },

  initialState() {
    return {
      phase: 'lobby',
      t: 0,
      dist: 0,
      speed: 0,
      hp: 100,
      ghost: 22,          // 鬼离你多远（米），小于 0 就被抓
      lastLeg: null,      // 上一次迈步的人
      lastStepAt: -9,
      players: {},
      hazard: null,       // { at, type, until }
      nextHazard: 24,
      jumpBuf: [],        // 最近的跳跃记录 [{id, t}]
      feed: [],
      result: null,
    };
  },

  onJoin(ctx, player) {
    const s = ctx.state;
    const humans = Object.values(s.players).filter((p) => !p.isNpc);
    if (humans.length >= 2) return;
    const seat = humans.length;
    s.players[player.id] = { id: player.id, name: player.name || '同学', seat };
    if (seat === 1 && s.players.buddy) delete s.players.buddy;
    if (seat === 0 && !s.players.buddy) {
      s.players.buddy = { id: 'buddy', name: '小满（搭档）', seat: 1, isNpc: true };
    }
  },

  onLeave(ctx, player) {
    const s = ctx.state;
    if (s.players[player.id]) delete s.players[player.id];
  },

  onRestore(ctx) {
    if (ctx.state.phase === 'playing') ctx.setTimer('tick', TICK_MS, () => tick(ctx));
  },

  actions: {
    start(ctx) {
      const s = ctx.state;
      if (s.phase === 'playing') return;
      s.phase = 'playing';
      s.t = 0; s.dist = 0; s.speed = 0; s.hp = 100; s.ghost = 22;
      s.lastLeg = null; s.lastStepAt = -9; s.hazard = null; s.nextHazard = 24;
      s.jumpBuf = []; s.feed = []; s.result = null;
      for (const p of Object.values(s.players)) { p.jumps = 0; p.stumbles = 0; }
      ctx.setTimer('tick', TICK_MS, () => tick(ctx));
      ctx.broadcast('go', {});
    },

    // 迈一步
    step(ctx, { player }) {
      const s = ctx.state;
      if (s.phase !== 'playing') return;
      const p = s.players[player.id];
      if (!p) return;
      const dt = s.t - s.lastStepAt;
      if (s.lastLeg === player.id || dt < MIN_GAP) {
        // 顺拐 / 太急
        s.speed = Math.max(0, s.speed - 1.2);
        s.dist = Math.max(0, s.dist - 0.6);
        s.hp = Math.max(0, s.hp - 2);
        p.stumbles += 1;
        s.lastStepAt = s.t;
        s.lastLeg = player.id;
        ctx.broadcast('stumble', { id: player.id });
        return;
      }
      const quality = Math.min(1, Math.max(0.35, 1 - Math.abs(dt - IDEAL_GAP) * 1.1));
      s.dist += STRIDE * (0.7 + quality * 0.6);
      s.speed = Math.min(4, s.speed + quality * 0.55);
      s.lastStepAt = s.t;
      s.lastLeg = player.id;
      ctx.broadcast('step', { id: player.id });
      checkGoal(ctx);
    },

    // 跳
    jump(ctx, { player }) {
      const s = ctx.state;
      if (s.phase !== 'playing') return;
      const p = s.players[player.id];
      if (!p) return;
      p.jumps += 1;
      s.jumpBuf.push({ id: player.id, t: s.t });
      ctx.broadcast('jump', { id: player.id });
      if (s.hazard) checkHazard(ctx);
    },

    restart(ctx) {
      const s = ctx.state;
      ctx.clearTimer('tick');
      s.phase = 'lobby'; s.dist = 0; s.speed = 0; s.hp = 100; s.ghost = 22;
      s.hazard = null; s.feed = []; s.result = null;
      ctx.broadcast('reset', {});
    },
  },
});

function say(ctx, text) {
  const s = ctx.state;
  s.feed.unshift(text);
  if (s.feed.length > 3) s.feed.length = 3;
}

function checkGoal(ctx) {
  const s = ctx.state;
  if (s.dist >= GOAL) {
    s.phase = 'over';
    s.result = 'win';
    ctx.clearTimer('tick');
    ctx.broadcast('over', { result: 'win', t: Math.round(s.t) });
  }
}

function checkHazard(ctx) {
  const s = ctx.state;
  const h = s.hazard;
  if (!h) return;
  const recent = s.jumpBuf.filter((j) => s.t - j.t < 0.5);
  const ids = new Set(recent.map((j) => j.id));
  if (ids.size >= 2) {
    s.hazard = null;
    s.dist += 2;
    s.speed = Math.min(4, s.speed + 1);
    say(ctx, '一起跳过去了！');
    ctx.broadcast('hazardClear', {});
  }
}

function tick(ctx) {
  const s = ctx.state;
  if (s.phase !== 'playing') return;
  const dt = TICK_MS / 1000;
  s.t += dt;

  // 速度自然衰减
  s.speed = Math.max(0, s.speed - dt * 1.5);
  s.dist += s.speed * dt * 0.9;

  // 鬼：你慢它就追
  const pressure = s.speed > 1.2 ? 0.22 : s.speed > 0.5 ? 0.7 : 1.15;
  s.ghost -= dt * pressure;
  if (s.ghost <= 0) {
    s.phase = 'over';
    s.result = 'lose';
    ctx.clearTimer('tick');
    ctx.broadcast('over', { result: 'lose', t: Math.round(s.t) });
    return;
  }

  // 障碍
  if (!s.hazard && s.dist >= s.nextHazard) {
    s.hazard = { type: 'gap', until: s.t + 1.6 };
    s.nextHazard += 26;
    say(ctx, '前面有坑！一起跳！');
    ctx.broadcast('hazard', {});
    s.jumpBuf = [];
  }
  if (s.hazard) {
    if (s.t > s.hazard.until) {
      s.hazard = null;
      s.dist = Math.max(0, s.dist - 3);
      s.speed = 0;
      s.hp = Math.max(0, s.hp - 12);
      say(ctx, '摔进坑里了…');
      ctx.broadcast('fell', {});
      if (s.hp <= 0) {
        s.phase = 'over';
        s.result = 'lose';
        ctx.clearTimer('tick');
        ctx.broadcast('over', { result: 'lose', t: Math.round(s.t) });
        return;
      }
    } else {
      checkHazard(ctx);
    }
  }

  // 搭档自动迈步（单人补位）
  const buddy = Object.values(s.players).find((p) => p.isNpc);
  if (buddy) {
    if (s.lastLeg !== buddy.id && s.t - s.lastStepAt >= IDEAL_GAP + 0.05) {
      ctx.state.lastLeg = buddy.id;
      s.lastStepAt = s.t;
      s.dist += STRIDE * 0.9;
      s.speed = Math.min(4, s.speed + 0.4);
      ctx.broadcast('step', { id: buddy.id });
    }
  }

  if (s.jumpBuf.length > 8) s.jumpBuf = s.jumpBuf.slice(-8);
  checkGoal(ctx);
  if (s.phase === 'playing') ctx.setTimer('tick', TICK_MS, () => tick(ctx));
}
