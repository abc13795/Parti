import { defineRoom } from '@parti/worker-sdk';

/* 《拆弹二人组》
 * 座位 0 = 拆弹手：看得见四个转盘的数字，看不见规则。
 * 座位 1 = 副手：看得见每位要做的运算，看不见转盘数字。
 * 副手把规则念出来，拆弹手算出目标值拨好、按下确认。
 * 规则只通过 ctx.send 私发给副手，不进 state。
 */

const TICK_MS = 100;
const ROUNDS = 3;
const TIME = [80, 65, 55];      // 每颗炸弹的时间
const PENALTY = 8;              // 剪错扣的时间

const OPS = [
  { k: 'add', label: (n) => `加 ${n}` },
  { k: 'sub', label: (n) => `减 ${n}` },
  { k: 'mul', label: (n) => `乘 ${n}，取个位` },
  { k: 'hold', label: () => '保持不动' },
];

function makeRules(rand) {
  // 每位一个运算；结果 0..9
  return [0, 1, 2, 3].map(() => {
    const r = rand();
    if (r < 0.34) return { k: 'add', n: 1 + Math.floor(rand() * 8) };
    if (r < 0.62) return { k: 'sub', n: 1 + Math.floor(rand() * 8) };
    if (r < 0.82) return { k: 'mul', n: [2, 3][Math.floor(rand() * 2)] };
    return { k: 'hold', n: 0 };
  });
}

function apply(op, v) {
  if (op.k === 'add') return (v + op.n) % 10;
  if (op.k === 'sub') return (v - op.n + 10) % 10;
  if (op.k === 'mul') return (v * op.n) % 10;
  return v;
}

function ruleText(rules) {
  return rules.map((op, i) => {
    if (op.k === 'add') return `${i + 1} 号：加 ${op.n}`;
    if (op.k === 'sub') return `${i + 1} 号：减 ${op.n}`;
    if (op.k === 'mul') return `${i + 1} 号：乘 ${op.n} 取个位`;
    return `${i + 1} 号：不动`;
  });
}

function targetOf(dials, rules) {
  return dials.map((v, i) => apply(rules[i], v));
}

export default defineRoom({
  meta: { name: '拆弹二人组', minPlayers: 1, maxPlayers: 2 },

  initialState() {
    return {
      phase: 'lobby',
      round: 0,
      dials: [0, 0, 0, 0],
      dials0: [0, 0, 0, 0],
      rules: [],
      time: 0,
      mistakes: 0,
      total: 0,
      roles: {},       // id -> 'defuse' | 'expert'
      players: {},
      solo: false,
      feed: [],
      result: null,
    };
  },

  onJoin(ctx, player) {
    const s = ctx.state;
    if (Object.keys(s.players).length >= 2) return;
    const seat = Object.values(s.players).filter((p) => !p.isNpc).length;
    s.players[player.id] = { id: player.id, name: player.name || '同学', seat };
    if (s.phase !== 'lobby') return;
    if (seat === 0) s.roles[player.id] = 'defuse';
    else s.roles[player.id] = 'expert';
  },

  onLeave(ctx, player) {
    const s = ctx.state;
    delete s.players[player.id];
    delete s.roles[player.id];
  },

  onReconnect(ctx, player) {
    const s = ctx.state;
    if (s.phase === 'playing' && s.roles[player.id] === 'expert' && s.rules) {
      ctx.send(player.id, 'brief', { round: s.round, rules: ruleText(s.rules) });
    }
  },

  onRestore(ctx) {
    if (ctx.state.phase === 'playing') ctx.setTimer('tick', TICK_MS, () => tick(ctx));
  },

  actions: {
    start(ctx) {
      const s = ctx.state;
      if (s.phase === 'playing') return;
      s.phase = 'playing';
      s.round = 0;
      s.mistakes = 0;
      s.total = 0;
      s.solo = Object.keys(s.players).length < 2;
      nextRound(ctx);
      ctx.setTimer('tick', TICK_MS, () => tick(ctx));
    },

    // 拨转盘：{ i: 0..3, d: +1 | -1 }
    dial(ctx, { player, payload }) {
      const s = ctx.state;
      if (s.phase !== 'playing') return;
      if (s.roles[player.id] !== 'defuse') return;
      const i = Number(payload && payload.i);
      const d = Number(payload && payload.d) > 0 ? 1 : -1;
      if (!Number.isInteger(i) || i < 0 || i > 3) return;
      if (s.time <= 0) return;
      s.dials[i] = (s.dials[i] + d + 10) % 10;
    },

    submit(ctx, { player }) {
      const s = ctx.state;
      if (s.phase !== 'playing') return;
      if (s.roles[player.id] !== 'defuse') return;
      const target = targetOf(s.dials0, s.rules);
      const ok = s.dials.every((v, i) => v === target[i]);
      if (ok) {
        s.total += Math.round(TIME[s.round] - s.time);
        s.round += 1;
        ctx.broadcast('click', { ok: true });
        if (s.round >= ROUNDS) {
          s.phase = 'over';
          s.result = 'win';
          ctx.clearTimer('tick');
          ctx.broadcast('over', { result: 'win', total: s.total, mistakes: s.mistakes });
        } else {
          nextRound(ctx);
        }
      } else {
        s.time = Math.max(0, s.time - PENALTY);
        s.mistakes += 1;
        ctx.broadcast('click', { ok: false });
      }
    },

    restart(ctx) {
      const s = ctx.state;
      ctx.clearTimer('tick');
      s.phase = 'lobby'; s.round = 0; s.time = 0; s.mistakes = 0;
      s.total = 0; s.feed = []; s.result = null;
      ctx.broadcast('reset', {});
    },
  },
});

function nextRound(ctx) {
  const s = ctx.state;
  const rand = () => ctx.random();
  s.dials0 = [0, 1, 2, 3].map(() => Math.floor(rand() * 10));
  s.rules = makeRules(rand);
  s.dials = s.dials0.slice();
  s.time = TIME[s.round] || 55;
  ctx.broadcast('round', { round: s.round + 1 });
  sendBrief(ctx);
}

function sendBrief(ctx) {
  const s = ctx.state;
  const text = ruleText(s.rules);
  for (const [id, role] of Object.entries(s.roles)) {
    if (role === 'expert') ctx.send(id, 'brief', { round: s.round + 1, rules: text });
  }
  // 单人：规则直接给自己看，不然没法玩
  if (s.solo) {
    for (const id of Object.keys(s.players)) ctx.send(id, 'brief', { round: s.round + 1, rules: text });
  }
}

function tick(ctx) {
  const s = ctx.state;
  if (s.phase !== 'playing') return;
  s.time -= TICK_MS / 1000;
  if (s.time <= 0) {
    s.time = 0;
    s.phase = 'over';
    s.result = 'boom';
    ctx.clearTimer('tick');
    ctx.broadcast('over', { result: 'boom', round: s.round + 1 });
    return;
  }
  ctx.setTimer('tick', TICK_MS, () => tick(ctx));
}
