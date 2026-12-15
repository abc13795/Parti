import { defineRoom } from '@parti/worker-sdk';

/* 《连线成双》
 * 一根线，两头各由一个人拉。针眼从右边滑过来，
 * 线必须从针眼中间穿过去，否则勾住。
 * 你只动你这头，线中间的高度靠两个人一起决定。
 */

const TICK_MS = 80;
const H = 10;              // 世界高度（0..10）

export default defineRoom({
  meta: { name: '连线成双', minPlayers: 1, maxPlayers: 2 },

  initialState() {
    return {
      phase: 'lobby',
      t: 0,
      dist: 0,
      hp: 100,
      a: 4, b: 4,            // 两个端点高度
      va: 0, vb: 0,
      holdA: 0, holdB: 0,
      holes: [],             // [{ at, y, r }]
      nextHole: 12,
      players: {},
      result: null,
      feed: [],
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
  onLeave(ctx, p) {
    const s = ctx.state;
    delete s.players[p.id];
    if (s.phase === 'lobby') {
      const humans = Object.values(s.players).filter((x) => !x.isNpc);
      if (humans.length === 1 && !s.players.buddy) {
        s.players.buddy = { id: 'buddy', name: '小满（搭档）', seat: 1, isNpc: true };
      }
    }
  },
  onRestore(ctx) {
    if (ctx.state.phase === 'playing') ctx.setTimer('tick', TICK_MS, () => tick(ctx));
  },

  actions: {
    start(ctx) {
      const s = ctx.state;
      if (s.phase === 'playing') return;
      s.phase = 'playing'; s.t = 0; s.dist = 0; s.hp = 100;
      s.a = 4; s.b = 4; s.va = 0; s.vb = 0; s.holdA = 0; s.holdB = 0;
      s.holes = []; s.nextHole = 12; s.result = null; s.feed = [];
      ctx.setTimer('tick', TICK_MS, () => tick(ctx));
      ctx.broadcast('go', {});
    },

    // 按住往上：{ on: bool }
    lift(ctx, { player, payload }) {
      const s = ctx.state;
      if (s.phase !== 'playing') return;
      const p = s.players[player.id];
      if (!p) return;
      const on = !!(payload && payload.on);
      if (p.seat === 0) s.holdA = on ? 1 : 0;
      else s.holdB = on ? 1 : 0;
    },

    restart(ctx) {
      const s = ctx.state;
      ctx.clearTimer('tick');
      s.phase = 'lobby'; s.dist = 0; s.hp = 100; s.holes = []; s.result = null;
      ctx.broadcast('reset', {});
    },
  },
});

function tick(ctx) {
  const s = ctx.state;
  if (s.phase !== 'playing') return;
  const dt = TICK_MS / 1000;
  s.t += dt;

  // 端点：按住往上、松手往下（简化成加速度）
  s.va += (s.holdA ? 18 : -9) * dt;
  s.vb += (s.holdB ? 18 : -9) * dt;
  s.va *= 0.9; s.vb *= 0.9;
  s.a += s.va * dt; s.b += s.vb * dt;

  if (s.a < 0.6) { s.a = 0.6; s.va = 0; }
  if (s.b < 0.6) { s.b = 0.6; s.vb = 0; }
  if (s.a > H - 0.6) { s.a = H - 0.6; s.va = 0; }
  if (s.b > H - 0.6) { s.b = H - 0.6; s.vb = 0; }

  s.dist += (2.2 + Math.min(2.6, s.t * 0.02)) * dt;

  if (s.dist >= s.nextHole) {
    s.holes.push({ at: s.dist + 7.6, y: 2 + ctx.random() * 6, r: 1.1 + ctx.random() * 0.7 });
    s.nextHole += 10 + ctx.random() * 6;
    ctx.broadcast('hole', {});
  }

  for (let i = s.holes.length - 1; i >= 0; i--) {
    const h = s.holes[i];
    const x = h.at - s.dist;         // 0 表示正好在线的左端
    if (x < 0.8) { s.holes.splice(i, 1); continue; }
    if (x > 1 && x <= 6) {
      // 针眼扫过线：算线在这个位置的高度
      const lineY = s.a + (s.b - s.a) * ((x - 1) / 5);
      if (Math.abs(lineY - h.y) > h.r * 0.72) {
        s.hp -= 16;
        s.holes.splice(i, 1);
        ctx.broadcast('snag', {});
        if (s.hp <= 0) { over(ctx, 'lose'); return; }
      }
    }
  }

  if (s.players.buddy) s.holdB = s.holdA;
  if (s.t > 180) { over(ctx, 'win'); return; }
  ctx.setTimer('tick', TICK_MS, () => tick(ctx));
}

function over(ctx, result) {
  const s = ctx.state;
  s.phase = 'over'; s.result = result;
  ctx.clearTimer('tick');
  ctx.broadcast('over', { result, dist: Math.round(s.dist) });
}
