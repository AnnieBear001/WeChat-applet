/**
 * 全局常量 —— 所有规则数值单点维护
 * 对照 PRD 03_核心玩法与账户系统 + 各模块 PRD
 */

// ═══════════════ 10 个独立子账户模块 ═══════════════
var MODULES = [
  { key: 'sleep',       name: '睡眠',     dim: 'health',    initial: 500,  icon: '🌙' },
  { key: 'diet',        name: '饮食',     dim: 'health',    initial: 500,  icon: '🥗' },
  { key: 'exercise',    name: '锻炼',     dim: 'health',    initial: 500,  icon: '🏃' },
  { key: 'psychology',  name: '心理',     dim: 'health',    initial: 500,  icon: '🧠' },
  { key: 'study',       name: '认知破局', dim: 'wealth',    initial: 500,  icon: '📖' },
  { key: 'creation',    name: '创造资产', dim: 'wealth',    initial: 1000, icon: '🚀' },
  { key: 'investment',  name: '攒钱目标', dim: 'wealth',    initial: 500,  icon: '🎯' },
  { key: 'family',      name: '家人',     dim: 'relations', initial: 500,  icon: '🏠' },
  { key: 'friends',     name: '朋友',     dim: 'relations', initial: 500,  icon: '👯' },
  { key: 'colleagues',  name: '同事',     dim: 'relations', initial: 500,  icon: '🤝' },
  { key: 'defend',      name: '自我保护', dim: 'relations', initial: 500,  icon: '🛡️' }
]

// 维度汇总
var DIMENSIONS = [
  { key: 'health',    name: 'GAN健康', subtitle: '身体是第一本金', icon: '💚', totalInitial: 2000 },
  { key: 'wealth',    name: 'GAN财富', subtitle: '睡后收入自由',   icon: '💛', totalInitial: 2000 },
  { key: 'relations', name: 'GAN关系', subtitle: '不成为孤岛',     icon: '💗', totalInitial: 2000 }
]

// ═══════════════ 计分规则（对照各模块 PRD） ═══════════════
var SCORE = {
  // 睡眠
  SLEEP_ON_TIME:   30,
  SLEEP_LATE:     -15,
  SLEEP_SKIP:     -15,
  // 饮食
  DIET_MEAL:       25,
  DIET_MISS:      -15,
  DIET_SWEET_OK:   20,
  DIET_SWEET_FAIL:-15,
  // 锻炼
  EXERCISE_MICRO:   8,
  EXERCISE_ZERO:  -15,
  EXERCISE_MODERATE:35,
  // 心理
  PSYCH_PRACTICE:  25,
  PSYCH_OVERTIME: -10,
  // 认知破局
  STUDY_WEEKLY:    20,
  TALENT_ONCE:     15,
  // 创造资产
  CREATION_DONE:   30,
  CREATION_MISS:  -10,
  // 攒钱目标
  SAVINGS_CREATE:  10,
  SAVINGS_DEPOSIT: 5,
  SAVINGS_DONE:    25,
  // 家人
  FAMILY_CALL:     15,
  FAMILY_REMEMBER: 20,
  // 朋友
  FRIEND_PRAISE:    5,
  FRIEND_DEEP:     12,
  // 同事
  COLLEAGUE_TRUST:  5,
  COLLEAGUE_FLAKE: -8,
  // 自我保护
  DEFEND_SCALE:     5,
  DEFEND_DRAIN:    10,
  DEFEND_BOUNDARY: 20,
  DEFEND_TRACE:    15
}

// ═══════════════ 复利账户 ═══════════════
var ACCOUNT = {
  DAILY_RATE: 0.004,
  DECIMALS: 2,
  FLOOR: 0          // 余额≤0 不产生利息
}

// ═══════════════ 连胜成就 ═══════════════
var ACHIEVEMENTS = [
  { id: 'streak_3',   days: 3,   name: '发芽少女', icon: '🌱', reward: 50  },
  { id: 'streak_7',   days: 7,   name: '向阳而生', icon: '🌻', reward: 100 },
  { id: 'streak_14',  days: 14,  name: '钢铁意志', icon: '🛡️', reward: 200 },
  { id: 'streak_30',  days: 30,  name: '复利女神', icon: '👑', reward: 500 },
  { id: 'streak_60',  days: 60,  name: '不灭之火', icon: '🔥', reward: 800 },
  { id: 'streak_100', days: 100, name: '传奇少女', icon: '✨', reward: 1500 }
]

var PROTECTION = { MAX: 1, RESET_DAY: 1 }

// ═══════════════ 品牌 ═══════════════
var BRAND = {
  CN: '开干吧少女！', EN: 'GAN', MOTTO: 'GAN就完了',
  VISION: 'Gain A New You',
  SLOGAN: '经营健康、财富与爱，时间会给你复利。',
  LAUNCH: 'GAN — 开干吧少女',
  CHECKIN: '今天，GAN了吗？',
  SUCCESS: 'GAN得漂亮！',
  STREAK: 'GAN到底！连续',
  EMPTY: '别等，现在就GAN'
}

module.exports = {
  MODULES: MODULES,
  DIMENSIONS: DIMENSIONS,
  SCORE: SCORE,
  ACCOUNT: ACCOUNT,
  ACHIEVEMENTS: ACHIEVEMENTS,
  PROTECTION: PROTECTION,
  BRAND: BRAND
}
