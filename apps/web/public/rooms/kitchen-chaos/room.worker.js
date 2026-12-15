import { defineRoom } from '@parti/worker-sdk';

/* 《厨房大乱》：
 * 座位 0 切菜，座位 1 炒菜。
 * 每张订单要先切够次数，才能开炒；炒够次数才能出餐。
 * 炒菜的人提早下锅，菜就糊了（扣时间）。
 */

const TICK_MS = 100;
const DISHES = ['蛋炒饭', '番茄炒蛋', '青椒肉丝', '夜宵炒面', '土豆丝'];
const TOTAL = 12;

export default defineRoom({
  meta: { name: '厨房大乱', minPlayers: 1, maxPlayers: 2 },

  initialState() {
    return {
      phase: 'lobby',
      t: 0,
      served: 0,
      hp: 3,
      order: null,
      queue: [],
      nextId: 1,
      nextSpawn: 0,
      players: {},
      feed: [],
      result: null,
      combo: 0,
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
      s.phase = 'playing'; s.t = 0; s.served = 0; s.hp = 3;
      s.order = null; s.queue = []; s.nextId = 1; s.nextSpawn = 0.8;
      s.feed = []; s.result = null; s.combo = 0;
      ctx.setTimer('tick', TICK_MS, () => tick(ctx));
      ctx.broadcast('go', {});
    },

    chop(ctx, { player }) {
      const s = ctx.state;
      if (s.phase !== 'playing') return;
      const p = s.players[player.id];
      if (!p || p.seat !== 0) return;
      const o = s.order;
      if (!o || o.cooked) return;
      if (o.chopP < o.needChop) {
        o.chopP += 1;
        ctx.broadcast('chop', {});
      }
    },

    cook(ctx, { player }) {
      const s = ctx.state;
      if (s.phase !== 'playing') return;
      const p = s.players[player.id];
      if (!p || p.seat !== 1) return;
      const o = s.order;
      if (!o) return;
      if (o.chopP < o.needChop) {
        o.timeLeft -= 2.5;
        s.combo = 0;
        ctx.broadcast('burn', {});
        return;
      }
      o.cookP += 1;
      ctx.broadcast('cook', {});
    },

    restart(ctx) {
      const s = ctx.state;
      ctx.clearTimer('tick');
      s.phase = 'lobby'; s.served = 0; s.hp = 3; s.order = null; s.queue = [];
      s.result = null; s.feed = [];
      ctx.broadcast('reset', {});
    },
  },
});

function spawn(ctx) {
  const s = ctx.state;
  const dish = DISHES[Math.floor(ctx.random() * DISHES.length)];
  const needChop = 3 + Math.floor(ctx.random() * 3);
  const needCook = 2 + Math.floor(ctx.random() * 2);
  s.queue.push({
    id: s.nextId++,
    dish,
    needChop,
    needCook,
    chopP: 0,
    cookP: 0,
    timeLeft: 15,
    max: 15,
    cooked: false,
  });
  ctx.broadcast('order', { dish });
}

function tick(ctx) {
  const s = ctx.state;
  if (s.phase !== 'playing') return;
  const dt = TICK_MS / 1000;
  s.t += dt;

  // 点单
  s.nextSpawn -= dt;
  if (s.nextSpawn <= 0 && s.served + s.queue.length + (s.order ? 1 : 0) < TOTAL) {
    spawn(ctx);
    s.nextSpawn = 1.2 + ctx.random() * 1.4;
  }

  if (!s.order && s.queue.length) s.order = s.queue.shift();

  const o = s.order;
  if (o) {
    // 出餐条件：切够、炒够
    if (!o.cooked && o.chopP >= o.needChop && o.cookP >= o.needCook) {
      o.cooked = true;
      s.served += 1;
      s.combo += 1;
      ctx.broadcast('serve', { dish: o.dish, combo: s.combo });
      s.order = null;
      if (s.served >= TOTAL) {
        s.phase = 'over'; s.result = 'win';
        ctx.clearTimer('tick');
        ctx.broadcast('over', { result: 'win' });
        return;
      }
    } else if (!o.cooked) {
      o.timeLeft -= dt;
      if (o.timeLeft <= 0) {
        s.hp -= 1; s.combo = 0;
        ctx.broadcast('angry', { dish: o.dish });
        s.order = null;
        if (s.hp <= 0) {
          s.phase = 'over'; s.result = 'lose';
          ctx.clearTimer('tick');
          ctx.broadcast('over', { result: 'lose' });
          return;
        }
      }
    }
  }

  // 搭档自动补位
  if (s.players.buddy && s.order) {
    if (s.order.chopP >= s.order.needChop && s.order.cookP < s.order.needCook && ctx.random() < 0.5) {
      s.order.cookP += 1;
    }
  }

  ctx.setTimer('tick', TICK_MS, () => tick(ctx));
}
