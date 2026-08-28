/**
 * login 云函数 — 静默登录
 * 通过 cloud.getWXContext().OPENID 获取用户唯一标识
 * 无需 wx.getUserInfo / wx.getUserProfile，零授权弹窗
 * 首次调用自动创建用户文档，后续调用返回已有数据
 */
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

// 11 个模块的初始数据
const MODULES = [
  { key: 'sleep',       initial: 500  },
  { key: 'diet',        initial: 500  },
  { key: 'exercise',    initial: 500  },
  { key: 'psychology',  initial: 500  },
  { key: 'study',       initial: 500  },
  { key: 'creation',    initial: 1000 },
  { key: 'investment',  initial: 500  },
  { key: 'family',      initial: 500  },
  { key: 'friends',     initial: 500  },
  { key: 'colleagues',  initial: 500  },
  { key: 'defend',      initial: 500  }
]

function buildInitialUser(openid) {
  const user = {
    _id: openid,
    _openid: openid,  // ★ 必须写 _openid，否则前端无权修改此文档
    createTime: Date.now(),
    updateTime: Date.now(),
    // 公共字段
    lastSettleDate: '',
    lastActiveDate: '',
    streakDays: 0,
    longestStreak: 0,
    streakProtection: 1,
    lastProtectionReset: '',
    weeklyGoalDays: [],
    redeemLog: [],
    achievements: [],
    achievementLog: [],
    rankingHidden: false,
    // 每日重置字段
    sleepDate: '', sleepActualTime: '', sleepPlanTime: '23:00',
    dietMeals: [], dietSweetFree: false,
    exerciseItems: [], exerciseModerate: false, _exZeroPenalized: false,
    emotionCompleted: false, emotionOverTime: false,
    wealthStudyCompleted: false, wealthStudyWeek: '',
    wealthCreationWeekGoal: false, wealthCreationWeek: '',
    familyCallCompleted: false, familyCallWeek: '',
    friendDeepTalkCompleted: false, friendDeepTalkWeek: '',
    friendPraiseCompleted: false,
    colleagueTrustCompleted: false, colleagueFlakeCompleted: false,
    wealthTalentFilled: false, familyRememberCompleted: false,
    // 日志数组
    sleepLog: [], dietLog: [], exerciseLog: [], psychologyLog: [],
    studyLog: [], creationLog: [], familyLog: [], friendsLog: [],
    colleaguesLog: [], defendLog: [],
    investmentRecords: [], creationRecords: [], reviewLog: [],
    studyRecommendations: [], savingsGoals: [],
    defendPersons: [], defendDrainRecords: [], defendBoundaryRecords: [],
    sleepDayPlans: {}, sleepDuration: 8,
    wealthCreationCount: 0, wealthInvestmentCount: 0,
    defendTracePrompted: false
  }

  // 11 个模块子账户
  for (const m of MODULES) {
    user[m.key + 'Principal']     = m.initial
    user[m.key + 'Interest']      = 0
    user[m.key + 'MonthInterest'] = 0
    user[m.key + 'Score']         = 0
    user[m.key + 'TotalScore']    = 0
  }

  return user
}

exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext()
  const openid = wxContext.OPENID

  if (!openid) {
    return { code: -1, msg: '获取 openid 失败，请检查云环境配置' }
  }

  try {
    // 查询用户是否已存在
    const { data: users } = await db.collection('users').doc(openid).get()

    if (users) {
      // 已有用户：补充 _openid（旧文档可能缺），更新 updateTime
      const updateData = { updateTime: Date.now() }
      if (!users._openid) updateData._openid = openid
      await db.collection('users').doc(openid).update({ data: updateData })
      return {
        code: 0,
        msg: '欢迎回来',
        data: users,
        isNew: false
      }
    }
  } catch (e) {
    // doc.get() 找不到记录会抛异常 → 新用户，走创建逻辑
    if (e.errCode !== -1) {
      // 非预期的数据库错误
      console.error('login 查询用户失败:', e)
      return { code: -2, msg: '数据库查询异常', error: e.message }
    }
  }

  // ── 新用户：创建初始文档 ──
  try {
    const newUser = buildInitialUser(openid)
    newUser.updateTime = Date.now()  // ★ 初始版本号
    newUser.createTime = Date.now()
    await db.collection('users').add({ data: newUser })
    return {
      code: 0,
      msg: '初次见面，请多关照',
      data: newUser,
      isNew: true
    }
  } catch (e) {
    console.error('login 创建用户失败:', e)
    return { code: -3, msg: '创建用户失败', error: e.message }
  }
}
