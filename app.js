/**
 * 开干吧少女！ — GAN · Gain A New You
 * 10 个独立子账户模块，各自计息，余额 ≤ 0 不产生利息
 *
 * v2.0 — 云开发集成
 * - 静默登录（无授权弹窗）
 * - 云数据库为唯一真相源，本地存储为读写缓存
 * - 复利结算优先走云函数定时触发器，本地 fallback
 */
var C = require('./utils/constants')
var compound = require('./utils/compound')
var cloudUtil = require('./utils/cloud')

var MODULES = C.MODULES
var PROTECTION_MAX = C.PROTECTION.MAX

App({
  onLaunch: function () {
    // ═══════════════ 云环境初始化 ═══════════════
    // ★★★ 部署时替换为你的云环境 ID ★★★
    var ENV_ID = 'cloud1-d8gmdfkws7dfd4b72'
    cloudUtil.initCloud(ENV_ID)

    // 本地存储初始化（保留兼容，云端数据会覆盖）
    this.initStorage()

    // 静默登录（无授权弹窗，自动获取 openid）
    var that = this
    cloudUtil.login().then(function (result) {
      if (result.code === 0) {
        console.log('[GAN] 云登录成功, openid=' + cloudUtil.getOpenId())
        // 云端数据已写入本地缓存，结算用云端数据
        that.checkDailySettlement()
        that._checkAchievements(cloudUtil.getUserData())
      }
    }).catch(function (err) {
      console.warn('[GAN] 云登录失败，使用本地模式:', err)
      // 降级：纯本地运行
      that.checkDailySettlement()
    })
  },

  // ═══════════════ 初始化存储（保留兼容） ═══════════════
  initStorage: function () {
    var defaults = {}

    // 10 个模块子账户
    for (var i = 0; i < MODULES.length; i++) {
      var k = MODULES[i].key
      defaults[k + 'Principal']     = MODULES[i].initial
      defaults[k + 'Interest']      = 0
      defaults[k + 'MonthInterest'] = 0
      defaults[k + 'Score']         = 0
      defaults[k + 'TotalScore']    = 0
    }

    // 公共字段
    var shared = {
      lastSettleDate: '',
      lastActiveDate: '',
      streakDays: 0, longestStreak: 0, streakProtection: PROTECTION_MAX,
      lastProtectionReset: '', weeklyGoalDays: [],
      sleepDone: false, sleepPlanTime: '23:00', sleepDate: '', sleepActualTime: '',
      dietMeals: [], dietSweetFree: false,
      exerciseItems: [], exerciseModerate: false, _exZeroPenalized: false,
      emotionCompleted: false, emotionOverTime: false,
      wealthStudyCompleted: false, wealthStudyWeek: '',
      wealthCreationWeekGoal: false, wealthCreationWeek: '',
      familyCallCompleted: false, familyCallWeek: '',
      friendDeepTalkCompleted: false, friendDeepTalkWeek: '',
      friendPraiseCompleted: false, colleagueTrustCompleted: false, colleagueFlakeCompleted: false,
      wealthTalentFilled: false, familyRememberCompleted: false,
      wealthCreationCount: 0, wealthInvestmentCount: 0,
      achievements: [], achievementLog: [], rankingHidden: false,
      sleepDayPlans: {}, sleepLog: [], sleepDuration: 8,
      investmentRecords: [], creationRecords: [], reviewLog: [], studyLog: [], studyRecommendations: [], redeemLog: [], savingsGoals: []
    }
    for (var sk in shared) { if (shared.hasOwnProperty(sk)) defaults[sk] = shared[sk] }

    try {
      var stored = wx.getStorageSync('userData')

      if (!stored || typeof stored !== 'object' || Object.keys(stored).length === 0) {
        wx.setStorageSync('userData', defaults); return
      }

      var need = false
      var dk = Object.keys(defaults)
      for (var di = 0; di < dk.length; di++) {
        if (!(dk[di] in stored)) { stored[dk[di]] = defaults[dk[di]]; need = true }
      }
      if ('principal' in stored) { delete stored.principal; need = true }
      if ('totalScore' in stored) { delete stored.totalScore; need = true }

      if (need) wx.setStorageSync('userData', stored)
      this._backfillLogs(stored)
    } catch (e) {
      wx.setStorageSync('userData', defaults)
    }
  },

  _backfillLogs: function (data) {
    var today = this._today()
    var LOG_KEYS = [
      { key: 'diet',        log: 'dietLog' },
      { key: 'exercise',    log: 'exerciseLog' },
      { key: 'psychology',  log: 'psychologyLog' },
      { key: 'study',       log: 'studyLog' },
      { key: 'creation',    log: 'creationLog' },
      { key: 'family',      log: 'familyLog' },
      { key: 'friends',     log: 'friendsLog' },
      { key: 'colleagues',  log: 'colleaguesLog' }
    ]
    var changed = false

    for (var i = 0; i < LOG_KEYS.length; i++) {
      var item = LOG_KEYS[i]
      var pk = item.key + 'Principal'
      var tsk = item.key + 'TotalScore'
      var logKey = item.log
      var initial = 500
      for (var m = 0; m < MODULES.length; m++) {
        if (MODULES[m].key === item.key) { initial = MODULES[m].initial; break }
      }
      var balance = Number(data[pk]) || 0
      var score = Number(data[tsk]) || 0
      var log = data[logKey]
      if (Math.abs(balance - initial) > 0.001 && (!log || !Array.isArray(log) || log.length === 0) && Math.abs(score) > 0.001) {
        data[logKey] = [{ date: today, score: score, onTime: score > 0 }]
        changed = true
      }
    }

    if (changed) {
      try { wx.setStorageSync('userData', data) } catch (e) {}
    }
  },

  // ═══════════════ 每日复利结算 ═══════════════
  /**
   * 优先使用云函数 settleInterest（定时触发器自动执行），
   * 此处作为 fallback：如果云端数据未结算，本地执行并同步
   */
  checkDailySettlement: function () {
    var today = this._today()
    try {
      // 使用云端缓存的数据（如果可用）
      var data = cloudUtil.getUserData()
      if (!data || typeof data !== 'object') {
        data = wx.getStorageSync('userData')
      }
      if (!data || typeof data !== 'object') return

      var lastDate = data.lastSettleDate || ''
      if (lastDate === today) return // 同日幂等

      var missedDays = this._daysBetween(lastDate, today)
      if (missedDays <= 0) missedDays = 1

      var updates = {}
      var totalInterest = 0

      // ── 激活/冻结检查 ──
      var lastActive = data.lastActiveDate || ''
      var isFrozen = false
      if (!lastActive) {
        isFrozen = true
      } else if (this._daysBetween(lastActive, today) > 14) {
        isFrozen = true
      }

      // ── 每个模块独立计息 ──
      for (var i = 0; i < MODULES.length; i++) {
        var k = MODULES[i].key
        var pk = k + 'Principal', ik = k + 'Interest', mk = k + 'MonthInterest'
        var balance = Number(data[pk]) || 0
        var accountInterest = 0

        if (!isFrozen) {
          for (var d = 0; d < missedDays; d++) {
            if (balance > 0) {
              var interest = compound.dailyInterest(balance)
              accountInterest = this._r(accountInterest + interest)
              balance = this._r(balance + interest)
            }
          }
        }

        updates[pk] = balance
        updates[ik] = accountInterest
        var thisM = today.substring(0, 7)
        var lastM = lastDate ? lastDate.substring(0, 7) : ''
        updates[mk] = (thisM === lastM) ? this._r((Number(data[mk]) || 0) + accountInterest) : accountInterest
        totalInterest = this._r(totalInterest + accountInterest)
      }

      // ── 每日重置 ──
      updates.lastSettleDate = today
      updates.updateTime = Date.now()  // ★ 每日结算也更新版本号
      var resetFields = [
        'sleepDate', 'sleepActualTime',
        'dietMeals', 'dietSweetFree',
        'exerciseItems', 'exerciseModerate', '_exZeroPenalized',
        'emotionCompleted', 'emotionOverTime',
        'friendPraiseCompleted', 'colleagueTrustCompleted', 'colleagueFlakeCompleted'
      ]
      for (var ri = 0; ri < resetFields.length; ri++) {
        var rf = resetFields[ri]
        if (rf === 'dietMeals' || rf === 'exerciseItems') updates[rf] = []
        else if (rf === 'dietSweetFree' || rf === 'exerciseModerate' || rf === '_exZeroPenalized' || rf === 'emotionCompleted' || rf === 'emotionOverTime' || rf === 'friendPraiseCompleted' || rf === 'colleagueTrustCompleted' || rf === 'colleagueFlakeCompleted') updates[rf] = false
        else updates[rf] = ''
      }
      for (var si = 0; si < MODULES.length; si++) {
        updates[MODULES[si].key + 'Score'] = 0
      }

      // ── 周一重置 ──
      if (new Date().getDay() === 1) {
        updates.streakProtection = PROTECTION_MAX
        updates.lastProtectionReset = today
        updates.weeklyGoalDays = []
        updates.wealthStudyCompleted = false; updates.wealthStudyWeek = ''
        updates.wealthCreationWeekGoal = false; updates.wealthCreationWeek = ''
        updates.familyCallCompleted = false; updates.familyCallWeek = ''
        updates.friendDeepTalkCompleted = false; updates.friendDeepTalkWeek = ''
      }

      // 写入本地存储（云端数据会通过 syncFromCloud 覆盖）
      for (var uk in updates) { if (updates.hasOwnProperty(uk)) data[uk] = updates[uk] }
      wx.setStorageSync('userData', data)
      try { wx.setStorageSync('cloudUserData', data) } catch (e) {}

      // ── 尝试同步到云端 ──
      this._syncSettlementToCloud(updates)

      // 成就检测
      this._checkAchievements(data)

      // 弹窗
      if (totalInterest > 0) this._showInterestModal(data, totalInterest)

    } catch (e) { console.error('[app] 结算失败:', e) }
  },

  /**
   * 将本地结算结果同步到云端（尽力而为，不阻塞）
   */
  _syncSettlementToCloud: function (updates) {
    cloudUtil.pushToCloud(updates)
  },

  // ═══════════════ 复利弹窗 ═══════════════
  _showInterestModal: function (data, totalInterest) {
    var lines = ['✨叮！你的复利已到账']
    var dims = [
      { key: 'health', label: '💚健康', modules: ['sleep','diet','exercise','psychology'] },
      { key: 'wealth', label: '💛财富', modules: ['study','creation','investment'] },
      { key: 'relations', label: '💗关系', modules: ['family','friends','colleagues','defend'] }
    ]
    for (var d = 0; d < dims.length; d++) {
      var dim = dims[d], dimInterest = 0, dimBalance = 0
      for (var m = 0; m < dim.modules.length; m++) {
        dimInterest += Number(data[dim.modules[m] + 'Interest']) || 0
        dimBalance += Number(data[dim.modules[m] + 'Principal']) || 0
      }
      lines.push(dim.label + ' 今日利息 +' + dimInterest.toFixed(2) + ' 余额 ' + dimBalance.toFixed(2))
    }
    lines.push('总利息 +' + totalInterest.toFixed(2) + ' ·继续开干 ✊')

    var that = this
    setTimeout(function () {
      wx.showModal({ title: '✨ 复利已到账', content: lines.join('\n'), showCancel: false, confirmText: '知道啦', confirmColor: '#000000' })
    }, 600)
  },

  // ═══════════════ 健康达标检查 ═══════════════
  checkHealthStreak: function (triggerModuleKey) {
    var data = cloudUtil.getUserData()
    if (!data || typeof data !== 'object') return { triggered: false }

    var today = this._today()

    var sleepOK   = (data.sleepDate || '') === today && !!data.sleepActualTime
    var meals = data.dietMeals || []
    var dietDone = false
    for (var mdi = 0; mdi < meals.length; mdi++) { if (meals[mdi].status === 'eat') { dietDone = true; break } }
    var dietOK = dietDone && !!data.dietSweetFree
    var exOK      = (data.exerciseItems || []).length > 0 || !!data.exerciseModerate
    var psychOK   = !!data.emotionCompleted

    if (!sleepOK || !dietOK || !exOK || !psychOK) return { triggered: false }

    var goalDays = data.weeklyGoalDays || []
    if (goalDays.indexOf(today) !== -1) return { triggered: false }

    var streakDays = (Number(data.streakDays) || 0) + 1
    var longest = Math.max(streakDays, Number(data.longestStreak) || 0)
    goalDays.push(today)

    var pk  = triggerModuleKey + 'Principal'
    var tsk = triggerModuleKey + 'TotalScore'
    var oldBalance = Number(data[pk]) || 500
    var newBalance = this._r(oldBalance + 50)

    data.streakDays       = streakDays
    data.longestStreak    = longest
    data.weeklyGoalDays   = goalDays
    data[pk]              = newBalance
    data[tsk]             = this._r((Number(data[tsk]) || 0) + 50)

    // 写本地
    wx.setStorageSync('userData', data)
    try { wx.setStorageSync('cloudUserData', data) } catch (e) {}

    // 异步同步云
    this._syncSettlementToCloud({
      streakDays: streakDays, longestStreak: longest, weeklyGoalDays: goalDays,
      [pk]: newBalance, [tsk]: data[tsk], updateTime: Date.now()
    })

    this._checkAchievements(data)

    return { triggered: true, bonus: 50, newBalance: newBalance, streakDays: streakDays }
  },

  // ═══════════════ 连胜中断检查 ═══════════════
  checkHealthStreakBreak: function () {
    var data = cloudUtil.getUserData()
    if (!data || typeof data !== 'object') return { broken: false }

    var today = this._today()
    var streakDays = Number(data.streakDays) || 0
    if (streakDays === 0) return { broken: false }

    var sleepTouched = (data.sleepDate || '') === today && !!data.sleepActualTime
    var dietTouched = (data.dietMeals || []).length > 0 || (data.dietSweetFree !== undefined && data.dietSweetFree !== null)
    var exTouched = (data.exerciseItems || []).length > 0 || !!data.exerciseModerate || !!data._exZeroPenalized
    var psychTouched = !!data.emotionCompleted || !!data.emotionOverTime
    if (!sleepTouched && !dietTouched && !exTouched && !psychTouched) return { broken: false }

    var meals = data.dietMeals || []
    var dietDone = false
    for (var mi = 0; mi < meals.length; mi++) { if (meals[mi].status === 'eat') { dietDone = true; break } }
    var allDone = sleepTouched && dietDone && !!data.dietSweetFree && (exTouched) && !!data.emotionCompleted
    if (allDone) return { broken: false }

    var goalDays = data.weeklyGoalDays || []
    if (goalDays.indexOf(today) !== -1) return { broken: false }

    var protection = data.streakProtection !== undefined ? Number(data.streakProtection) : 1
    if (protection > 0) {
      data.streakProtection = protection - 1
      wx.setStorageSync('userData', data)
      try { wx.setStorageSync('cloudUserData', data) } catch (e) {}
      return { broken: false, usedProtection: true, streakSaved: streakDays }
    }

    data.streakDays = 0
    wx.setStorageSync('userData', data)
    try { wx.setStorageSync('cloudUserData', data) } catch (e) {}
    return { broken: true, streakDays: streakDays }
  },

  // ═══════════════ 连胜成就 ═══════════════
  checkAchievements: function () {
    var data = cloudUtil.getUserData()
    if (data && typeof data === 'object') this._checkAchievements(data)
  },

  _checkAchievements: function (data) {
    var streakDays = Number(data.streakDays) || 0
    var achievements = data.achievements || []
    var achievementLog = data.achievementLog || []
    var today = this._today()

    var newUnlocks = []
    var totalReward = 0

    var ACH = C.ACHIEVEMENTS
    for (var i = 0; i < ACH.length; i++) {
      if (achievements.indexOf(ACH[i].id) !== -1) continue
      if (streakDays >= ACH[i].days) {
        newUnlocks.push(ACH[i])
        achievements.push(ACH[i].id)
        achievementLog.push({ id: ACH[i].id, date: today, streak: streakDays })
        totalReward = this._r(totalReward + ACH[i].reward)
      }
    }

    if (newUnlocks.length === 0) return

    try {
      var s = cloudUtil.getUserData()
      if (s && typeof s === 'object') {
        s.achievements = achievements; s.achievementLog = achievementLog
        s.sleepPrincipal = this._r((Number(s.sleepPrincipal) || 500) + totalReward)
        wx.setStorageSync('userData', s)
        try { wx.setStorageSync('cloudUserData', s) } catch (e) {}
        // 异步同步云
        this._syncSettlementToCloud({
          achievements: achievements, achievementLog: achievementLog,
          sleepPrincipal: s.sleepPrincipal, updateTime: Date.now()
        })
      }
    } catch (e) {}

    this._showAchToasts(newUnlocks, 0)
  },

  _showAchToasts: function (list, idx) {
    if (idx >= list.length) return
    var a = list[idx], that = this
    setTimeout(function () {
      wx.showModal({
        title: '🎉 成就解锁！', showCancel: false, confirmText: '太棒了', confirmColor: '#D4AF37',
        content: '恭喜获得「' + a.name + '」' + a.icon + '\n连续达标 ' + a.days + ' 天\n奖励 +' + a.reward + ' 积分',
        success: function () { that._showAchToasts(list, idx + 1) }
      })
    }, idx === 0 ? 1000 : 400)
  },

  // ═══════════════ 工具 ═══════════════
  _today: function () {
    var d = new Date(), m = String(d.getMonth() + 1), day = String(d.getDate())
    if (m.length === 1) m = '0' + m; if (day.length === 1) day = '0' + day
    return d.getFullYear() + '-' + m + '-' + day
  },

  _daysBetween: function (from, to) {
    if (!from) return 1
    var a = new Date(from).getTime(), b = new Date(to).getTime()
    if (isNaN(a) || isNaN(b)) return 1
    var diff = Math.round((b - a) / 86400000)
    return diff > 0 ? diff : 1
  },

  _r: function (v) { return Math.round(v * 100) / 100 },

  resetAllData: function () {
    var fresh = {}
    for (var i = 0; i < MODULES.length; i++) {
      var k = MODULES[i].key
      fresh[k + 'Principal']     = MODULES[i].initial
      fresh[k + 'Interest']      = 0
      fresh[k + 'MonthInterest'] = 0
      fresh[k + 'Score']         = 0
      fresh[k + 'TotalScore']    = 0
    }
    var today = this._today()
    var resetTime = Date.now()
    var reset = {
      lastSettleDate: today,
      lastActiveDate: '',
      streakDays: 0, longestStreak: 0, streakProtection: PROTECTION_MAX,
      lastProtectionReset: today, weeklyGoalDays: [],
      sleepPlanTime: '23:00', sleepDate: '', sleepActualTime: '', sleepScore: 0,
      dietMeals: [], dietSweetFree: false, dietScore: 0,
      exerciseItems: [], exerciseModerate: false, exerciseScore: 0, _exZeroPenalized: false,
      emotionCompleted: false, emotionOverTime: false, emotionScore: 0,
      wealthStudyCompleted: false, wealthStudyWeek: '',
      wealthCreationWeekGoal: false, wealthCreationWeek: '',
      familyCallCompleted: false, familyCallWeek: '',
      friendDeepTalkCompleted: false, friendDeepTalkWeek: '',
      friendPraiseCompleted: false,
      colleagueTrustCompleted: false, colleagueFlakeCompleted: false,
      wealthTalentFilled: false, familyRememberCompleted: false,
      wealthCreationCount: 0, wealthInvestmentCount: 0,
      achievements: [], achievementLog: [], rankingHidden: false,
      sleepDayPlans: {}, sleepLog: [], sleepDuration: 8,
      investmentRecords: [], creationRecords: [], reviewLog: [], studyLog: [], studyRecommendations: [], redeemLog: [], savingsGoals: [],
      // 清除自定义头像/昵称/装备
      profileAvatar: '', profileAvatarFileID: '', profileNickname: '',
      equippedFrame: '', equippedSkin: '',
      // ★ 核心：版本号设为当前时间，确保比云端旧数据新
      updateTime: resetTime
    }
    for (var rk in reset) { if (reset.hasOwnProperty(rk)) fresh[rk] = reset[rk] }

    // 写入本地
    wx.setStorageSync('userData', fresh)
    try { wx.setStorageSync('cloudUserData', fresh) } catch (e) {}

    // 同步到云数据库 → 调用云函数
    var that = this
    return new Promise(function (resolve) {
      wx.cloud.callFunction({
        name: 'resetUser',
        data: {}
      }).then(function (res) {
        console.log('[GAN] 云端重置结果:', res.result.code === 0 ? '成功' : res.result.msg)
        // 云端重置成功后，确保云端版本也更新
        if (res.result.code === 0) {
          cloudUtil.pushToCloud({ updateTime: resetTime })
        }
        that._refreshAllPages()
        resolve()
      }).catch(function (e) {
        console.error('[GAN] 云端重置云函数调用失败:', e)
        // 即使云端失败，本地也已经重置了，推送一次确保同步
        cloudUtil.pushToCloud({ updateTime: resetTime })
        that._refreshAllPages()
        resolve()
      })
    })
  },

  /**
   * 刷新所有已打开页面的数据
   */
  _refreshAllPages: function () {
    var pages = getCurrentPages()
    for (var i = 0; i < pages.length; i++) {
      try {
        if (pages[i].refresh) pages[i].refresh()
      } catch (e) {}
    }
  },

  // ═══════════════ 全局皮肤系统 ═══════════════
  /**
   * 应用背景皮肤到所有页面
   * 由个人中心 selectSkin 调用
   * @param {string} skinId - 皮肤 ID（'' = 恢复默认）
   */
  applySkin: function (skinId) {
    // 提取 skin key（如 skin_star → star）
    var skinClass = ''
    if (skinId) {
      var parts = skinId.split('_')
      if (parts.length >= 2) {
        skinClass = 'skin-' + parts.slice(1).join('-')
      }
    }

    this.globalData.activeSkin = skinClass

    // 动态设置当前页面和所有已打开页面的背景
    var pages = getCurrentPages()
    for (var i = 0; i < pages.length; i++) {
      try {
        pages[i].setData({ appSkinClass: skinClass })
      } catch (e) {}
    }

    // 持久化到本地缓存
    try {
      var data = wx.getStorageSync('userData')
      if (data && typeof data === 'object') {
        data.equippedSkin = skinId
        wx.setStorageSync('userData', data)
      }
    } catch (e) {}
  },

  // ═══════════════ 分享配置 ═══════════════
  onShareAppMessage: function (options) {
    var pages = getCurrentPages()
    var currentPage = pages[pages.length - 1]
    var path = currentPage ? currentPage.route : 'pages/index/index'
    return {
      title: 'GAN — 开干吧少女！经营健康、财富与爱，时间会给你复利。',
      path: path,
      imageUrl: '/images/share-cover.png'
    }
  },

  onShareTimeline: function () {
    return {
      title: 'GAN — 开干吧少女！经营健康、财富与爱，时间会给你复利。',
      query: '',
      imageUrl: '/images/share-cover.png'
    }
  },

  globalData: {}
})
