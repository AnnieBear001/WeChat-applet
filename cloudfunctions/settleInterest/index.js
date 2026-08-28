/**
 * settleInterest 云函数 — 每日复利结算
 *
 * 定时触发器：每天凌晨 00:05 自动执行
 * 在 cloudfunctions/settleInterest/config.json 中配置：
 *   { "triggers": [{ "name": "dailySettle", "type": "timer",
 *     "config": "0 5 0 * * * *" }] }
 *
 * 逻辑与 app.js checkDailySettlement() 完全一致：
 * - 对每个用户的 11 个模块分别计 0.4% 日复利
 * - 余额 ≤ 0 不产生利息
 * - 超过 14 天无打卡 → 冻结，不产生利息
 * - 跨月重置 MonthInterest
 */
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command

const DAILY_RATE = 0.004
const MODULE_KEYS = [
  'sleep', 'diet', 'exercise', 'psychology',
  'study', 'creation', 'investment',
  'family', 'friends', 'colleagues', 'defend'
]
const FREEZE_DAYS = 14

function r(v) {
  return Math.round(v * 100) / 100
}

function today() {
  const d = new Date()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return d.getFullYear() + '-' + m + '-' + day
}

function daysBetween(from, to) {
  if (!from) return 1
  const a = new Date(from).getTime()
  const b = new Date(to).getTime()
  if (isNaN(a) || isNaN(b)) return 1
  const diff = Math.round((b - a) / 86400000)
  return diff > 0 ? diff : 1
}

/**
 * 对单个用户执行复利结算
 * @returns {Object|null} 更新数据，无需结算返回 null
 */
function settleUser(user) {
  const todayStr = today()
  const lastDate = user.lastSettleDate || ''

  // 同日幂等
  if (lastDate === todayStr) return null

  // ── 冻结检查 ──
  const lastActive = user.lastActiveDate || ''
  let isFrozen = false
  if (!lastActive) {
    isFrozen = true // 从未激活
  } else if (daysBetween(lastActive, todayStr) > FREEZE_DAYS) {
    isFrozen = true // 超过 14 天无打卡
  }

  let missedDays = daysBetween(lastDate, todayStr)
  if (missedDays <= 0) missedDays = 1

  const updates = {}
  let totalInterest = 0

  for (const key of MODULE_KEYS) {
    const pk = key + 'Principal'
    const ik = key + 'Interest'
    const mk = key + 'MonthInterest'

    let balance = Number(user[pk]) || 0
    let accountInterest = 0

    if (!isFrozen) {
      // 逐日计息
      for (let d = 0; d < missedDays; d++) {
        if (balance > 0) {
          const interest = r(balance * DAILY_RATE)
          accountInterest = r(accountInterest + interest)
          balance = r(balance + interest)
        }
      }
    }

    updates[pk] = balance
    updates[ik] = accountInterest

    // 跨月重置 MonthInterest
    const thisM = todayStr.substring(0, 7)
    const lastM = lastDate ? lastDate.substring(0, 7) : ''
    updates[mk] = (thisM === lastM)
      ? r((Number(user[mk]) || 0) + accountInterest)
      : accountInterest

    totalInterest = r(totalInterest + accountInterest)
  }

  // ── 每日重置 ──
  updates.lastSettleDate = todayStr
  updates.updateTime = Date.now()

  // 重置每日标记字段
  const resetFields = [
    'sleepDate', 'sleepActualTime',
    'dietMeals', 'dietSweetFree',
    'exerciseItems', 'exerciseModerate', '_exZeroPenalized',
    'emotionCompleted', 'emotionOverTime',
    'friendPraiseCompleted', 'colleagueTrustCompleted', 'colleagueFlakeCompleted'
  ]
  for (const rf of resetFields) {
    if (rf === 'dietMeals' || rf === 'exerciseItems') updates[rf] = []
    else updates[rf] = rf.endsWith('Date') || rf.endsWith('Time') ? '' : false
  }

  // 各模块当日 Score 归零
  for (const key of MODULE_KEYS) {
    updates[key + 'Score'] = 0
  }

  // 周一重置
  if (new Date().getDay() === 1) {
    updates.streakProtection = 1
    updates.lastProtectionReset = todayStr
    updates.weeklyGoalDays = []
    updates.wealthStudyCompleted = false
    updates.wealthStudyWeek = ''
    updates.wealthCreationWeekGoal = false
    updates.wealthCreationWeek = ''
    updates.familyCallCompleted = false
    updates.familyCallWeek = ''
    updates.friendDeepTalkCompleted = false
    updates.friendDeepTalkWeek = ''
  }

  return { updates, totalInterest }
}

exports.main = async (event, context) => {
  const todayStr = today()
  console.log('═══ 每日复利结算开始: ' + todayStr + ' ═══')

  let totalUsers = 0
  let settledUsers = 0
  let totalInterestSum = 0

  // ══ 分页遍历所有用户 ══
  const PAGE_SIZE = 100
  let lastId = null

  try {
    while (true) {
      // 构建查询条件
      let query = db.collection('users')
      if (lastId) {
        query = query.where({ _id: _.gt(lastId) })
      }
      query = query.orderBy('_id', 'asc').limit(PAGE_SIZE)

      const { data: users } = await query.get()
      if (!users || users.length === 0) break

      totalUsers += users.length

      for (const user of users) {
        try {
          const result = settleUser(user)
          if (!result) continue // 同日已结算，跳过

          // 写入数据库
          await db.collection('users').doc(user._id).update({
            data: result.updates
          })

          settledUsers++
          totalInterestSum = r(totalInterestSum + result.totalInterest)
        } catch (e) {
          console.error('结算用户 ' + user._id + ' 失败:', e.message)
          // 单个用户失败不影响其他用户
        }
      }

      lastId = users[users.length - 1]._id

      // 如果返回数量少于 PAGE_SIZE，说明已是最后一页
      if (users.length < PAGE_SIZE) break
    }

    console.log('═══ 复利结算完成: ' + todayStr +
      ' | 总用户: ' + totalUsers +
      ' | 结算: ' + settledUsers +
      ' | 总利息: ' + totalInterestSum + ' ═══')

    return {
      code: 0,
      msg: '结算完成',
      data: {
        date: todayStr,
        totalUsers: totalUsers,
        settledUsers: settledUsers,
        totalInterest: totalInterestSum
      }
    }

  } catch (e) {
    console.error('settleInterest 全局失败:', e)
    return { code: -1, msg: '结算异常', error: e.message }
  }
}
