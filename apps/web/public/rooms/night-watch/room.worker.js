import { defineRoom } from '@parti/worker-sdk';

/* 《守夜停电》
 * 座位 0 = 打手电：左右移动光圈。
 * 座位 1 = 接线：光罩住保险盒时按住接线，接满就恢复一段。
 * 鬼从右边走廊摸过来；光照到它就停住，照不到就继续走。
 * 三处保险都接好，灯就亮了。
 */

const TICK_MS = 100;
const W = 10;

export default defineRoom({
  meta: { name: '守夜停电', minPlayers: 1, maxPlayers: 2 },

  initialState() {
    return {
      phase: 'lobby',
      t: 0,
      lightX: 2,
      ghostX: 10.5,
      ghostFrozen: false,
      spotX: 4,
      repair: 0,          // 0..3 进度
      done: 0,            // 已完成几处
      hold: {},           // 左右按键
      tapSeq: 0,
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
      s.phase = 'playing'; s.t = 0; s.lightX = 2; s.ghostX = 10.5;
      s.ghostFrozen = false; s.spotX = 4; s.repair = 0; s.done = 0;
      s.hold = {}; s.hp = 100; s.result = null; s.feed = [];
      ctx.setTimer('tick', TICK_MS, () => tick(ctx));
      ctx.broadcast('go', {});
    },

    // 手电左右：{ dir: -1 | 1, on: bool }
    hold(ctx, { player, payload }) {
      const s = ctx.state;
      if (s.phase !== 'playing') return;
      const p = s.players[player.id];
      if (!p || p.seat !== 0) return;
      const dir = payload && payload.dir === -1 ? 'l' : 'r';
      s.hold[dir] = payload && payload.on ? 1 : 0;
    },

    // 接线：点一下
    wire(ctx, { player }) {
      const s = ctx.state;
      if (s.phase !== 'playing') return;
      const p = s.players[player.id];
      if (!p || p.seat !== 1) return;
      if (Math.abs(s.lightX - s.spotX) > 1.4) return;   // 没照着保险盒
      s.repair += 1;
      s.tapSeq += 1;
      ctx.broadcast('wire', { repair: s.repair });
      if (s.repair >= 5) {
        s.repair = 0;
        s.done += 1;
        s.ghostX = Math.min(11, s.ghostX + 2.5);
        s.spotX = 1.5 + ctx.random() * 7;
        ctx.broadcast('fixed', { done: s.done });
        if (s.done >= 3) {
          s.phase = 'over'; s.result = 'win';
          ctx.clearTimer('tick');
          ctx.broadcast('over', { result: 'win', t: Math.round(s.t) });
        }
      }
    },

    restart(ctx) {
      const s = ctx.state;
      ctx.clearTimer('tick');
      s.phase = 'lobby'; s.done = 0; s.repair = 0; s.ghostX = 10.5;
      s.result = null; s.feed = [];
      ctx.broadcast('reset', {});
    },
  },
});

function tick(ctx) {
  const s = ctx.state;
  if (s.phase !== 'playing') return;
  const dt = TICK_MS / 1000;
  s.t += dt;

  // 手电
  const dir = (s.hold.r ? 1 : 0) - (s.hold.l ? 1 : 0);
  s.lightX = Math.max(0.8, Math.min(W - 0.8, s.lightX + dir * 4.2 * dt));

  // 搭档：自动把光往保险盒送
  if (s.players.buddy) {
    const d = s.spotX - s.lightX;
    s.lightX += Math.sign(d) * Math.min(Math.abs(d), 3.2 * dt);
  }

  // 鬼：被光照停住，否则往左走，越往后越快
  const lit = Math.abs(s.ghostX - s.lightX) < 1.5;
  s.ghostFrozen = lit;
  if (!lit) s.ghostX -= (0.35 + s.t * 0.004) * dt;

  if (s.ghostX <= 1.2) {
    s.phase = 'over'; s.result = 'lose';
    ctx.clearTimer('tick');
    ctx.broadcast('over', { result: 'lose', t: Math.round(s.t) });
    return;
  }

  ctx.setTimer('tick', TICK_MS, () => tick(ctx));
}
