/**
 * checkin 云函数 — 通用打卡
 *
 * 所有模块的积分变更统一入口。
 * 前端不可直接修改云端积分，必须通过本函数。
 *
 * 输入：
 *   module    - 模块 key（sleep/diet/exercise/...）
 *   score     - 分数变化（正数加分，负数扣分）
 *   date      - 打卡日期 'YYYY-MM-DD'
 *   logEntry  - 日志条目对象 { date, score, onTime, ... }
 *   extraFields - 额外需要更新的字段（如 sleepDate, dietMeals 等）
 */
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

// 有效模块白名单（防止注入）
const VALID_MODULES = [
  'sleep', 'diet', 'exercise', 'psychology',
  'study', 'creation', 'investment',
  'family', 'friends', 'colleagues', 'defend'
]

exports.main = async (event, context) => {
  const { module, score, date, logEntry, extraFields } = event
  const wxContext = cloud.getWXContext()
  const openid = wxContext.OPENID

  // ══ 参数校验 ══
  if (!openid) {
    return { code: -1, msg: '未获取到用户身份' }
  }
  if (!module || VALID_MODULES.indexOf(module) === -1) {
    return { code: -2, msg: '无效的模块: ' + module }
  }
  if (typeof score !== 'number' || isNaN(score)) {
    return { code: -3, msg: '无效的分数' }
  }

  try {
    // 读取用户
    const userRes = await db.collection('users').doc(openid).get()
    const user = userRes.data
    if (!user) {
      return { code: -4, msg: '用户不存在，请重新进入小程序' }
    }

    // ══ 幂等校验：当日是否已打卡 ══
    const logKey = module + 'Log'
    const existingLog = user[logKey] || []
    if (date) {
      const todayEntry = existingLog.find(e => e.date === date)
      if (todayEntry) {
        return {
          code: 1,
          msg: '今日已打卡，请勿重复操作',
          data: { alreadyDone: true }
        }
      }
    }

    // ══ 计算新值 ══
    const principalKey = module + 'Principal'
    const scoreKey = module + 'Score'
    const totalScoreKey = module + 'TotalScore'
    const interestKey = module + 'Interest'

    const oldPrincipal = Number(user[principalKey]) || 500
    const newPrincipal = Math.round(Math.max(0, oldPrincipal + score) * 100) / 100

    const oldScore = Number(user[scoreKey]) || 0
    const newScore = Math.round((oldScore + score) * 100) / 100

    const oldTotalScore = Number(user[totalScoreKey]) || 0
    const newTotalScore = Math.round((oldTotalScore + score) * 100) / 100

    // ══ 构建更新对象 ══
    const updateData = {
      [principalKey]: newPrincipal,
      [scoreKey]: newScore,
      [totalScoreKey]: newTotalScore,
      lastActiveDate: date || user.lastActiveDate,
      updateTime: Date.now()
    }

    // 追加日志（去重同日）
    if (logEntry) {
      const log = existingLog.slice()
      log.push(logEntry)
      // 按日期去重（保留最新）
      const seen = {}, deduped = []
      for (let i = log.length - 1; i >= 0; i--) {
        if (!seen[log[i].date]) { deduped.push(log[i]); seen[log[i].date] = true }
      }
      deduped.reverse()
      updateData[logKey] = deduped
    }

    // 合并额外字段
    if (extraFields && typeof extraFields === 'object') {
      Object.assign(updateData, extraFields)
    }

    // ══ 写入数据库 ══
    await db.collection('users').doc(openid).update({ data: updateData })

    // 返回完整用户数据（用于更新本地缓存）
    const updatedUser = { ...user, ...updateData }

    return {
      code: 0,
      msg: '打卡成功',
      data: {
        module: module,
        score: score,
        oldPrincipal: oldPrincipal,
        newPrincipal: newPrincipal,
        userData: updatedUser
      }
    }

  } catch (e) {
    console.error('checkin 失败:', e)
    return { code: -5, msg: '打卡失败，请重试', error: e.message }
  }
}
