/**
 * 睡眠模块 — 云开发迁移示例
 *
 * 迁移要点：
 * 1. refresh() 从 cloudUtil.getUserData() 读本地缓存（即时渲染）
 * 2. onShow 时调用 cloudUtil.syncFromCloud() 后台拉取最新数据
 * 3. 打卡走 cloudUtil.doCheckin() 云函数 → 成功后更新本地缓存
 * 4. 月历/收益明细等只读展示仍可直接读本地数据
 *
 * 其他模块迁移时复制此模式即可。
 */
var storage = require('../../utils/storage')
var skin = require('../../utils/skin')
var cloudUtil = require('../../utils/cloud')
var compound = require('../../utils/compound')

var SCORE_ON = 30, SCORE_LATE = -15, SCORE_SKIP = -15

Page({
  data: {
    // 余额宝卡片
    balance: 500, yesterdayInterest: 0, totalEarned: 0,

    // 今晚计划
    planTime: '23:00', wakeTime: '07:00', duration: 8,
    sleepDone: false, sleepScore: 0,

    // 打卡弹窗
    showCheckModal: false, checkTitle: '', checkDesc: '', checkScore: 0, checkOld: 0, checkNew: 0,

    // 月历
    monthWeeks: [], monthLabel: '', expandCalendar: false,

    // 日详情弹窗
    showDayDetail: false, dayDetail: {},

    // 收益明细
    showLedger: false, ledger: [],

    // 提醒自动弹窗
    showRemindModal: false, remindType: ''
  },

  onLoad: function () { this.refresh() },

  onShow: function () {
    skin.applyToPage(this);
    var app = getApp()
    if (app && app.checkDailySettlement) app.checkDailySettlement()

    // ── 云迁移：先即时渲染缓存，再后台拉最新 ──
    this.refresh()
    var that = this
    cloudUtil.syncFromCloud().then(function () {
      that.refresh() // 云端数据到达后再次刷新
    }).catch(function () {
      // 网络失败，缓存数据已够用
    })
  },

  /**
   * refresh — 从本地缓存读取数据（即时渲染）
   * 数据已在 cloudUtil.syncFromCloud() 中与云端同步
   */
  refresh: function () {
    var D = cloudUtil.getUserData()
    var today = storage.getToday()

    var balance = Number(D.sleepPrincipal) || 500
    var yesterdayInterest = Number(D.sleepInterest) || 0
    var totalScore = Number(D.sleepTotalScore) || 0
    var totalEarned = this._r(balance - 500 - totalScore)

    var sleepDate = D.sleepDate || ''
    var sleepDone = sleepDate === today && !!D.sleepActualTime
    var sleepScore = sleepDone ? (Number(D.sleepScore) || 0) : 0

    var dayPlans = D.sleepDayPlans || {}
    var planTime = dayPlans[today]
      ? (typeof dayPlans[today] === 'object' ? (dayPlans[today].time || '23:00') : dayPlans[today])
      : (D.sleepPlanTime || '23:00')
    var dur = (dayPlans[today] && typeof dayPlans[today] === 'object')
      ? (Number(dayPlans[today].duration) || 8)
      : (Number(D.sleepDuration) || 8)
    var wake = this._calcWake(planTime, dur)

    this.setData({
      balance: this._r(balance), yesterdayInterest: this._r(yesterdayInterest),
      totalEarned: this._r(totalEarned),
      planTime: planTime, wakeTime: wake, duration: dur,
      sleepDone: sleepDone, sleepScore: sleepScore
    })
  },

  // ═══════════════ 打卡（云函数版） ═══════════════
  onCheckIn: function (type) {
    if (this.data.sleepDone) {
      wx.showToast({ title: '今晚已经记录过啦', icon: 'none' })
      return
    }

    var now = new Date()
    var nowTime = this._pad(now.getHours()) + ':' + this._pad(now.getMinutes())
    var planMin = this._timeToMin(this.data.planTime)
    var nowMin = now.getHours() * 60 + now.getMinutes()
    var diffMin = nowMin - planMin

    var score, title, desc
    if (type === 'skip') {
      score = SCORE_SKIP
      title = '理解你有事要处理'
      desc = '-15分 睡眠账户\n📝 记得设置明晚的补觉计划'
    } else if (diffMin <= 0) {
      score = SCORE_ON
      title = '太棒了！准时入睡'
      desc = '+30分 睡眠账户\n🌙 好梦，明天见'
    } else {
      score = SCORE_LATE
      title = '比计划晚了 ' + diffMin + ' 分钟'
      desc = '-15分 睡眠账户\n💪 明天可以提前准备哦'
    }

    var today = storage.getToday()
    var that = this

    var D = cloudUtil.getUserData()
    var oldBalance = Number(D.sleepPrincipal) || 500

    // ══ 构建打卡参数 ══
    var logEntry = {
      date: today,
      time: nowTime,
      score: score,
      onTime: score > 0,
      planTime: this.data.planTime
    }
    var extraFields = {
      sleepDate: today,
      sleepActualTime: nowTime,
      lastActiveDate: today
    }

    // ══ 调用云函数打卡 ══
    cloudUtil.doCheckin({
      module: 'sleep',
      score: score,
      date: today,
      logEntry: logEntry,
      extraFields: extraFields
    }).then(function (res) {
      if (res.code !== 0 && res.code !== 1) {
        // 打卡失败（非幂等）
        wx.showToast({ title: res.msg || '打卡失败，请重试', icon: 'none' })
        return
      }

      // ── 打卡成功 / 幂等 ──
      var newBalance = that._r(Math.max(0, oldBalance + score))

      // 健康四合一达标检查（仍然走本地逻辑，会异步同步到云）
      var app = getApp()
      var streakResult = { triggered: false }
      if (app && app.checkHealthStreak) {
        streakResult = app.checkHealthStreak('sleep')
      }

      var finalBalance = newBalance
      var extraMsg = ''
      if (streakResult.triggered) {
        finalBalance = streakResult.newBalance
        extraMsg = '\n🎯 四合一达标！+50 分'
      }

      that.setData({
        sleepDone: true, sleepScore: score,
        balance: finalBalance,
        showCheckModal: true, checkTitle: title,
        checkDesc: desc + extraMsg, checkScore: score,
        checkOld: oldBalance, checkNew: finalBalance
      })
    }).catch(function (err) {
      console.error('睡眠打卡失败:', err)

      // ── 降级：网络失败时走本地存储 ──
      var D2 = cloudUtil.getUserData()
      var newBalance = that._r(Math.max(0, oldBalance + score))
      var sleepLog = (D2.sleepLog || []).slice()
      sleepLog.push(logEntry)

      // 去重
      var seen = {}, deduped = []
      for (var i = sleepLog.length - 1; i >= 0; i--) {
        if (!seen[sleepLog[i].date]) { deduped.push(sleepLog[i]); seen[sleepLog[i].date] = true }
      }
      deduped.reverse()

      var updates = {
        sleepPrincipal: newBalance, sleepScore: score,
        sleepDate: today, sleepActualTime: nowTime,
        sleepLog: deduped,
        sleepTotalScore: that._r((Number(D2.sleepTotalScore) || 0) + score),
        lastActiveDate: today
      }

      // 写本地（下次 syncFromCloud 会上传）
      for (var k in updates) { if (updates.hasOwnProperty(k)) D2[k] = updates[k] }
      try { wx.setStorageSync('userData', D2); wx.setStorageSync('cloudUserData', D2) } catch (e) {}

      var app = getApp()
      var streakResult = { triggered: false }
      if (app && app.checkHealthStreak) {
        streakResult = app.checkHealthStreak('sleep')
      }

      var finalBalance = newBalance
      var extraMsg = ''
      if (streakResult.triggered) {
        finalBalance = streakResult.newBalance
        extraMsg = '\n🎯 四合一达标！+50 分'
      }

      that.setData({
        sleepDone: true, sleepScore: score,
        balance: finalBalance,
        showCheckModal: true, checkTitle: title,
        checkDesc: desc + extraMsg + '\n\n⚠️ 离线打卡，重连后自动同步', checkScore: score,
        checkOld: oldBalance, checkNew: finalBalance
      })
    })
  },

  closeCheckModal: function () { this.setData({ showCheckModal: false }) },

  // ═══════════════ 月历 ═══════════════
  toggleCalendar: function () {
    if (!this.data.expandCalendar) this._buildCalendar()
    this.setData({ expandCalendar: !this.data.expandCalendar })
  },

  _buildCalendar: function () {
    var D = cloudUtil.getUserData()
    var today = storage.getToday()
    var sleepLog = D.sleepLog || []
    var sorted = sleepLog.slice().sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0 })
    var logIdx = {}
    for (var i = 0; i < sorted.length; i++) logIdx[sorted[i].date] = sorted[i]

    var firstDate = sorted.length > 0 ? sorted[0].date : today
    var balance = 500, isFirst = true
    var finIdx = {}
    var cursor = new Date(firstDate)
    while (this._fmtDate(cursor) <= today) {
      var ds = this._fmtDate(cursor)
      var entry = logIdx[ds]
      var interest = (isFirst || balance <= 0) ? 0 : this._r(balance * 0.004)
      var score = entry ? (Number(entry.score) || 0) : 0
      var before = balance
      balance = this._r(Math.max(0, balance + interest + score))
      finIdx[ds] = { score: score, interest: interest, balanceBefore: before, balanceAfter: balance, hasCheckin: !!entry }
      isFirst = false
      cursor.setDate(cursor.getDate() + 1)
    }

    var now = new Date(), year = now.getFullYear(), month = now.getMonth() + 1
    var ptr = new Date(year, month - 1, 1)
    ptr.setDate(1 - ptr.getDay())
    var weeks = []
    for (var row = 0; row < 6; row++) {
      var r = []
      for (var col = 0; col < 7; col++) {
        var dateStr = this._fmtDate(ptr)
        var m = ptr.getMonth() + 1
        if (m !== month) {
          r.push({ date: 'pad_' + row + '_' + col, dateNum: '', isPlaceholder: true, status: 'empty' })
        } else {
          var log = logIdx[dateStr]
          var fin = finIdx[dateStr]
          var icon = '', status = 'open'
          if (log) { icon = log.onTime ? '✅' : '✗'; status = log.onTime ? 'done' : 'missed' }
          else if (dateStr > today) { status = 'open' }
          else { icon = '○'; status = 'missed' }
          r.push({
            date: dateStr, dateNum: String(ptr.getDate()), statusIcon: icon, status: status,
            isToday: dateStr === today,
            score: fin ? (Number(fin.score) || 0) : 0, scoreText: (fin && fin.hasCheckin) ? this._scoreText(fin.score) : '', interest: fin ? fin.interest : 0,
            balanceBefore: fin ? fin.balanceBefore : 500, balanceAfter: fin ? fin.balanceAfter : 500,
            hasCheckin: fin ? fin.hasCheckin : false
          })
        }
        ptr.setDate(ptr.getDate() + 1)
      }
      weeks.push(r)
    }
    this.setData({ monthWeeks: weeks, monthLabel: year + '年 ' + month + '月' })
  },

  onCalendarTap: function (e) {
    var cell = e.currentTarget.dataset.cell
    if (!cell || cell.isPlaceholder || cell.status === 'empty' || cell.status === 'open') return
    var parts = cell.date.split('-')
    var d = new Date(cell.date)
    var labels = ['周日','周一','周二','周三','周四','周五','周六']
    var dateLabel = parseInt(parts[1], 10) + '月' + parseInt(parts[2], 10) + '日 ' + labels[d.getDay()]
    this.setData({
      showDayDetail: true,
      dayDetail: {
        dateLabel: dateLabel, score: (Number(cell.score) || 0), scoreText: this._scoreText(cell.score), interest: cell.interest,
        balanceBefore: cell.balanceBefore, balanceAfter: cell.balanceAfter,
        hasCheckin: cell.hasCheckin
      }
    })
  },
  closeDayDetail: function () { this.setData({ showDayDetail: false }) },

  // ═══════════════ 收益明细 ═══════════════
  toggleLedger: function () {
    var D = cloudUtil.getUserData()
    var today = storage.getToday()
    var sleepLog = D.sleepLog || []
    var sorted = sleepLog.slice().sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0 })
    var logIdx = {}
    for (var i = 0; i < sorted.length; i++) { logIdx[sorted[i].date] = sorted[i] }

    var firstDate = sorted.length > 0 ? sorted[0].date : today
    var balance = 500, isFirstDay = true
    var ledger = []
    var cursor = new Date(firstDate)

    while (this._fmtDate(cursor) <= today) {
      var dateStr = this._fmtDate(cursor)
      var entry = logIdx[dateStr]
      var interest = (isFirstDay || balance <= 0) ? 0 : this._r(balance * 0.004)
      var score = entry ? (Number(entry.score) || 0) : 0
      var hasCheckin = !!entry

      balance = this._r(Math.max(0, balance + interest + score))

      ledger.push({
        date: dateStr, score: score, scoreText: hasCheckin ? this._scoreText(score) : '', interest: interest, balance: balance,
        hasCheckin: hasCheckin,
        suffix: hasCheckin ? '利息计入次日' : '利息滚动（无打卡）'
      })

      isFirstDay = false
      cursor.setDate(cursor.getDate() + 1)
    }

    ledger.reverse()
    this.setData({ showLedger: !this.data.showLedger, ledger: ledger })
  },

  goPlan: function () { wx.navigateTo({ url: '/pages/sleep/index' }) },

  // ═══════════════ 工具 ═══════════════
  _calcWake: function (st, dur) {
    var t = (Number(st.split(':')[0]) || 23) * 60 + (Number(st.split(':')[1]) || 0) + (dur || 8) * 60
    t = t % (24 * 60)
    return (Math.floor(t / 60) < 10 ? '0' : '') + Math.floor(t / 60) + ':' + (t % 60 < 10 ? '0' : '') + (t % 60)
  },
  _timeToMin: function (t) { var p = t.split(':'); return (Number(p[0]) || 0) * 60 + (Number(p[1]) || 0) },
  _pad: function (n) { return n < 10 ? '0' + n : '' + n },
  _fmtDate: function (d) { var m = String(d.getMonth() + 1), day = String(d.getDate()); if (m.length === 1) m = '0' + m; if (day.length === 1) day = '0' + day; return d.getFullYear() + '-' + m + '-' + day },
  _r: function (v) { return Math.round(v * 100) / 100 },
  _scoreText: function (v) { v = Number(v); if (isNaN(v)) v = 0; return v === 0 ? '0分' : (v > 0 ? '+' : '') + v + '分' },

  onShareAppMessage: function () {
    return { title: '我的睡眠账户 — 每次按时入睡，都是复利', path: '/pages/health/sleep', imageUrl: '/images/share-cover.png' }
  },
  onShareTimeline: function () {
    return { title: 'GAN — 睡后收入 +30！按时入睡的力量', query: '', imageUrl: '/images/share-cover.png' }
  }
})
