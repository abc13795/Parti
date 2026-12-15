import { defineRoom } from '@parti/worker-sdk';

/* 《背靠背》
 * 两个人背靠背站着，各守一面。
 * 座位 0 守上面，座位 1 守下面。
 * 你只看得见你那一侧，另一边只能靠喊。
 * 有东西摸到中间，就扣血。
 */

const TICK_MS = 100;
const LANES = 3;

export default defineRoom({
  meta: { name: '背靠背', minPlayers: 1, maxPlayers: 2 },

  initialState() {
    return {
      phase: 'lobby',
      t: 0,
      hp: 100,
      kills: 0,
      enemies: [],
      nextId: 1,
      nextSpawn: 1,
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
      s.phase = 'playing'; s.t = 0; s.hp = 100; s.kills = 0;
      s.enemies = []; s.nextId = 1; s.nextSpawn = 1.2; s.result = null; s.feed = [];
      ctx.setTimer('tick', TICK_MS, () => tick(ctx));
      ctx.broadcast('go', {});
    },

    // 打自己这一面的某条道：{ lane: 0..2 }
    shoot(ctx, { player, payload }) {
      const s = ctx.state;
      if (s.phase !== 'playing') return;
      const p = s.players[player.id];
      if (!p) return;
      const lane = Number(payload && payload.lane);
      if (!Number.isInteger(lane) || lane < 0 || lane >= LANES) return;
      // 找自己这一面、这条道、离中间最近的那只
      let best = null;
      for (const e of s.enemies) {
        if (e.side !== p.seat || e.lane !== lane) continue;
        if (!best || e.y > best.y) best = e;
      }
      if (!best) return;
      s.enemies = s.enemies.filter((e) => e !== best);
      s.kills += 1;
      ctx.broadcast('kill', { side: p.seat, lane });
    },

    restart(ctx) {
      const s = ctx.state;
      ctx.clearTimer('tick');
      s.phase = 'lobby'; s.hp = 100; s.kills = 0; s.enemies = []; s.result = null;
      ctx.broadcast('reset', {});
    },
  },
});

function tick(ctx) {
  const s = ctx.state;
  if (s.phase !== 'playing') return;
  const dt = TICK_MS / 1000;
  s.t += dt;

  s.nextSpawn -= dt;
  if (s.nextSpawn <= 0) {
    const side = ctx.random() < 0.5 ? 0 : 1;
    s.enemies.push({
      id: s.nextId++,
      side,
      lane: Math.floor(ctx.random() * LANES),
      y: 0,
      speed: 0.22 + Math.min(0.3, s.t * 0.006),
    });
    s.nextSpawn = Math.max(0.28, 0.9 - s.t * 0.004) + ctx.random() * 0.4;
  }

  for (let i = s.enemies.length - 1; i >= 0; i--) {
    const e = s.enemies[i];
    e.y += e.speed * dt;
    if (e.y >= 1) {
      s.enemies.splice(i, 1);
      s.hp -= 9;
      ctx.broadcast('hurt', { side: e.side });
      if (s.hp <= 0) {
        s.phase = 'over'; s.result = 'lose';
        ctx.clearTimer('tick');
        ctx.broadcast('over', { result: 'lose', t: Math.round(s.t), kills: s.kills });
        return;
      }
    }
  }

  // 搭档自动打自己那面
  if (s.players.buddy && ctx.random() < 0.5) {
    let best = null;
    for (const e of s.enemies) {
      if (e.side !== 1) continue;
      if (!best || e.y > best.y) best = e;
    }
    if (best) {
      s.enemies = s.enemies.filter((e) => e !== best);
      s.kills += 1;
      ctx.broadcast('kill', { side: 1, lane: best.lane });
    }
  }

  if (s.t > 120) {
    s.phase = 'over'; s.result = 'win';
    ctx.clearTimer('tick');
    ctx.broadcast('over', { result: 'win', t: Math.round(s.t), kills: s.kills });
    return;
  }
  ctx.setTimer('tick', TICK_MS, () => tick(ctx));
}
