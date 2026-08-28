/**
 * resetUser 云函数 — 重置用户全部数据
 * 由前端「重新开始」调用，云函数有完全写权限
 */
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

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

function buildResetUser(openid) {
  const today = new Date().toISOString().slice(0, 10)
  const user = {
    _openid: openid,
    updateTime: Date.now(),
    lastSettleDate: today,
    lastActiveDate: '',
    streakDays: 0, longestStreak: 0, streakProtection: 1,
    lastProtectionReset: today, weeklyGoalDays: [],
    redeemLog: [], achievements: [], achievementLog: [], rankingHidden: false,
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
    sleepLog: [], dietLog: [], exerciseLog: [], psychologyLog: [],
    studyLog: [], creationLog: [], familyLog: [], friendsLog: [], colleaguesLog: [], defendLog: [],
    investmentRecords: [], creationRecords: [], reviewLog: [],
    studyRecommendations: [], savingsGoals: [],
    defendPersons: [], defendDrainRecords: [], defendBoundaryRecords: [],
    sleepDayPlans: {}, sleepDuration: 8,
    wealthCreationCount: 0, wealthInvestmentCount: 0,
    defendTracePrompted: false,
    profileAvatar: '', profileAvatarFileID: '', profileNickname: '',
    equippedFrame: '', equippedSkin: ''
  }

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
    return { code: -1, msg: '未获取到用户身份' }
  }

  try {
    const fresh = buildResetUser(openid)
    fresh.updateTime = Date.now()  // ★ 重置版本号
    fresh.createTime = Date.now()  // ★ 也记录重置时间

    // 不管文档之前有没有 _openid，云函数有完整写权限
    // 用 set 替换整个文档（不存在则创建）
    await db.collection('users').doc(openid).set({ data: fresh })

    // ★ 同时清空该用户的兑换订单记录（giftOrders 集合）
    // 「重新开始」应连兑换记录一起清空，否则兑换记录页仍会从 giftOrders 读到旧订单
    try {
      await db.collection('giftOrders').where({ _openid: openid }).remove()
    } catch (e) {
      console.warn('[resetUser] 清空 giftOrders 失败:', e)
    }

    return {
      code: 0,
      msg: '已重置',
      data: fresh
    }
  } catch (e) {
    console.error('resetUser 失败:', e)
    return { code: -2, msg: '重置失败', error: e.message }
  }
}
