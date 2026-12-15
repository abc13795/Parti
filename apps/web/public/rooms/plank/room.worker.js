import { defineRoom } from '@parti/worker-sdk';

/* 《抬杠》
 * 一块板，两头各由一个人抬。球在板上滚。
 * 谁抬得高，球就滚向另一边 —— 想稳住，两个人得同时调整。
 * 路上有洞，球掉进去就结束。
 */

const TICK_MS = 80;
const WIDTH = 10;          // 板长（球坐标 0..10）

export default defineRoom({
  meta: { name: '抬杠', minPlayers: 1, maxPlayers: 2 },

  initialState() {
    return {
      phase: 'lobby',
      t: 0,
      dist: 0,
      ball: 5,
      vel: 0,
      hL: 0, hR: 0,        // 两端的抬升量 -1..1
      holdL: 0, holdR: 0,
      holes: [],           // [{ at, from, to }] 以 dist 为参考
      nextHole: 14,
      hp: 100,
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
      s.phase = 'playing'; s.t = 0; s.dist = 0; s.ball = 5; s.vel = 0;
      s.hL = 0; s.hR = 0; s.holdL = 0; s.holdR = 0;
      s.holes = []; s.nextHole = 14; s.hp = 100; s.result = null; s.feed = [];
      ctx.setTimer('tick', TICK_MS, () => tick(ctx));
      ctx.broadcast('go', {});
    },

    // 按住抬升：{ side: 'L'|'R', on: bool }
    lift(ctx, { player, payload }) {
      const s = ctx.state;
      if (s.phase !== 'playing') return;
      const p = s.players[player.id];
      if (!p) return;
      const side = p.seat === 0 ? 'L' : 'R';
      const on = !!(payload && payload.on);
      if (side === 'L') s.holdL = on ? 1 : 0;
      else s.holdR = on ? 1 : 0;
    },

    restart(ctx) {
      const s = ctx.state;
      ctx.clearTimer('tick');
      s.phase = 'lobby'; s.dist = 0; s.ball = 5; s.vel = 0;
      s.holes = []; s.hp = 100; s.result = null;
      ctx.broadcast('reset', {});
    },
  },
});

function tick(ctx) {
  const s = ctx.state;
  if (s.phase !== 'playing') return;
  const dt = TICK_MS / 1000;
  s.t += dt;

  // 两端高度趋近按住状态（有惯性的抬升）
  s.hL += ((s.holdL ? 1 : 0) - s.hL) * Math.min(1, dt * 6);
  s.hR += ((s.holdR ? 1 : 0) - s.hR) * Math.min(1, dt * 6);

  // 坡度 → 球的加速度
  const slope = s.hL - s.hR;
  s.vel += slope * 22 * dt;
  s.vel *= 0.985;
  s.ball += s.vel * dt;

  // 两边掉下去
  if (s.ball < 0.4 || s.ball > WIDTH - 0.4) {
    end(ctx, 'lose', '球从边上滚下去了');
    return;
  }

  // 前进：球越靠中间走得越快
  s.dist += (1.6 + (1 - Math.abs(s.ball - WIDTH / 2) / (WIDTH / 2)) * 2.2) * dt;

  // 板上裂开的洞：从右往左滑过去
  if (s.dist >= s.nextHole) {
    s.holes.push({ at: s.dist + 12, w: 1.3 + ctx.random() * 1.2 });
    s.nextHole += 15 + ctx.random() * 8;
    ctx.broadcast('hole', {});
  }

  for (let i = s.holes.length - 1; i >= 0; i--) {
    const h = s.holes[i];
    const pos = h.at - s.dist;            // 洞在板上的位置（0..10 之间才看得见）
    if (Math.abs(pos - s.ball) < h.w / 2 + 0.45) {
      s.hp -= 34;
      s.ball = WIDTH / 2; s.vel = 0;
      s.holes.splice(i, 1);
      ctx.broadcast('fall', {});
      if (s.hp <= 0) { end(ctx, 'lose', '板子撑不住了'); return; }
      continue;
    }
    if (pos < -2) s.holes.splice(i, 1);
  }
  if (s.holes.length > 8) s.holes = s.holes.slice(-8);

  // 搭档自动配平（单人可玩）
  if (s.players.buddy) {
    const target = s.ball < WIDTH / 2 ? 1 : 0;
    s.holdR = target && Math.abs(s.ball - WIDTH / 2) > 0.6 ? 1 : 0;
  }

  if (s.t > 240) { end(ctx, 'win', '你们抬完了整段路'); return; }
  ctx.setTimer('tick', TICK_MS, () => tick(ctx));
}

function end(ctx, result, why) {
  const s = ctx.state;
  s.phase = 'over';
  s.result = result;
  s.feed.unshift(why);
  ctx.clearTimer('tick');
  ctx.broadcast('over', { result, why, dist: Math.round(s.dist) });
}
