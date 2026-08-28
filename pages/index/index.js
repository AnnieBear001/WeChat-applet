/**
 * 首页 — 余额宝式资产卡片 + 今日待办 + 快捷打卡
 * 对照 PRD §09
 *
 * v2.0 云迁移：数据层从 storage.getData() 切换为 cloudUtil.getUserData()
 * 读：本地缓存即时渲染 → 后台 syncFromCloud 更新
 */
var storage = require('../../utils/storage')
var skin = require('../../utils/skin')
var cloudUtil = require('../../utils/cloud')
var C = require('../../utils/constants')

var MODULES = C.MODULES
var DIMENSIONS = C.DIMENSIONS

Page({
  data: {
    // ══ 资产 ══
    totalAssets: 0,
    yesterdayEarned: 0,
    cumulativeEarned: 0,
    dims: [],

    // ══ 待办 ══
    todoList: [],
    todoDone: 0,
    todoTotal: 0,
    todoPercent: 0,
    allDone: false,
    isNewUser: false,

    // ══ 摘要 ══
    streakDays: 0,

    // ══ 彩蛋 ══
    gTapCount: 0,
    showEasterEgg: false,
    gMeanings: [
      { w: 'Girl',  d: '你是独一无二的成长少女' },
      { w: 'Go',    d: '你正在即刻出发，持续前行' },
      { w: 'Gain',  d: '你终将积累复利，收获新生' }
    ],
    // ══ 月历 + 收益明细 ══
    expandCalendar: false, monthWeeks: [], monthLabel: '',
    showLedger: false, ledger: [],
    showDayDetail: false, dayDetail: {}
  },

  onLoad: function () { this.refresh() },

  onShow: function () {
    skin.applyToPage(this);
    var app = getApp()
    if (app && app.checkDailySettlement) app.checkDailySettlement()
    this.setData({ gTapCount: 0 })
    this.refresh()

    // 云迁移：后台拉取最新数据
    var that = this
    cloudUtil.syncFromCloud().then(function () {
      that.refresh()
    }).catch(function () {
      // 网络失败，缓存数据已够用
    })
  },

  onPullDownRefresh: function () {
    this.refresh()
    wx.stopPullDownRefresh()
  },

  refresh: function () {
    var D = cloudUtil.getUserData()
    var today = storage.getToday()

    // ── 资产计算 ──
    var dims = []
    var totalYestI = 0, totalCumulative = 0

    for (var i = 0; i < DIMENSIONS.length; i++) {
      var dim = DIMENSIONS[i]
      var principal = 0, interest = 0
      var mods = this._modsOf(dim.key)
      for (var j = 0; j < mods.length; j++) {
        var pk = mods[j].key + 'Principal'
        principal += Number(D[pk]) || 0
        interest  += Number(D[mods[j].key + 'Interest']) || 0
        // 累计收益 = 仅利息（扣掉打卡得分）
        var sk = mods[j].key + 'TotalScore'
        totalCumulative += this._r(Math.max(0, (Number(D[pk]) || 0) - mods[j].initial - (Number(D[sk]) || 0)))
      }
      totalYestI += interest
      dims.push({
        key: dim.key, name: dim.name, subtitle: dim.subtitle, icon: dim.icon,
        principal: this._r(principal), interest: this._r(interest)
      })
    }

    var totalP = 0
    for (var k = 0; k < dims.length; k++) { totalP += dims[k].principal }

    // ── 待办列表 ──
    var todoList = this._buildTodo(D, today)
    var todoDone = 0
    for (var t = 0; t < todoList.length; t++) { if (todoList[t].done) todoDone++ }
    var todoTotal = todoList.length
    var todoPercent = todoTotal > 0 ? Math.round(todoDone / todoTotal * 100) : 0
    var allDone = todoTotal > 0 && todoDone === todoTotal && totalP > 0

    // 新用户判断：没有任何模块有历史记录
    var isNewUser = true
    for (var m = 0; m < MODULES.length; m++) {
      if ((Number(D[MODULES[m].key + 'Principal']) || 0) !== MODULES[m].initial) { isNewUser = false; break }
    }

    this.setData({
      totalAssets: this._r(totalP),
      yesterdayEarned: this._r(totalYestI),
      cumulativeEarned: this._r(totalCumulative),
      dims: dims,
      todoList: todoList,
      todoDone: todoDone,
      todoTotal: todoTotal,
      todoPercent: todoPercent,
      allDone: allDone,
      isNewUser: isNewUser,
      streakDays: Number(D.streakDays) || 0
    })
  },

  /** 构建待办列表 */
  _buildTodo: function (D, today) {
    var sleepDone = (D.sleepDate || '') === today && !!D.sleepActualTime
    var meals = D.dietMeals || []
    // 餐食全部完成 + 甜蜜狙击完成 = 饮食done
    var sweetDone = D.dietSweetFree !== undefined ? !!D.dietSweetFree : false
    var dietDone = meals.length >= 3 && sweetDone
    var exItems = D.exerciseItems || [], exDone = exItems.length > 0 || !!D.exerciseModerate

    var list = [
      { key: 'sleep',   icon: '😴', name: '睡眠打卡',  done: sleepDone, btn: sleepDone ? '已打卡' : '去打卡', url: '/pages/sleep/index',       dim: 'health' },
      { key: 'diet',    icon: '🥗', name: '饮食',      done: dietDone,  btn: dietDone ? '已完成' : '去记录', url: '/pages/health/diet', dim: 'health' },
      { key: 'ex',      icon: '🏃', name: '锻炼',      done: exDone,    btn: exDone ? '已运动' : '去运动', url: '/pages/health/exercise', dim: 'health' },
      { key: 'psych',   icon: '🧠', name: '转念练习',  done: !!D.emotionCompleted, btn: D.emotionCompleted ? '已完成' : '去练习', url: '/pages/health/psychology', dim: 'health' }
    ]

    return list
  },

  /** 获取某维度下的模块列表 */
  _modsOf: function (dimKey) {
    var result = []
    for (var i = 0; i < MODULES.length; i++) { if (MODULES[i].dim === dimKey) result.push(MODULES[i]) }
    return result
  },

  /** 待办按钮点击 */
  onTodoTap: function (e) {
    var url = e.currentTarget.dataset.url
    if (url) wx.navigateTo({ url: url })
  },

  // ═══════════ G 彩蛋 ═══════════
  onGTap: function () {
    var c = this.data.gTapCount + 1
    if (c >= 3) { this.setData({ gTapCount: 0, showEasterEgg: true }); return }
    this.setData({ gTapCount: c })
    var that = this
    clearTimeout(this._gt)
    this._gt = setTimeout(function () { that.setData({ gTapCount: 0 }) }, 2000)
  },
  closeEasterEgg: function () { this.setData({ showEasterEgg: false }) },

  // ═══════════ 导航 ═══════════
  goHealth:    function () { wx.switchTab({ url: '/pages/health/index' }) },
  goWealth:    function () { wx.switchTab({ url: '/pages/wealth/index' }) },
  goRelations: function () { wx.switchTab({ url: '/pages/relations/index' }) },
  goSleep:     function () { wx.navigateTo({ url: '/pages/sleep/index' }) },
  goLeaderboard: function () { wx.navigateTo({ url: '/pages/leaderboard/index' }) },

  _r: function (v) { return Math.round(v * 100) / 100 },

  // ═══════════ 月历（汇总全部模块） ═══════════
  toggleCalendar: function () {
    if (!this.data.expandCalendar) this._buildCalendar()
    this.setData({ expandCalendar: !this.data.expandCalendar })
  },

  _buildCalendar: function () {
    var D = cloudUtil.getUserData()
    var today = storage.getToday()
    var logKeys = ['sleepLog','dietLog','exerciseLog','psychologyLog','studyLog','creationLog','familyLog','friendsLog','colleaguesLog','defendLog']
    // 合并所有模块日志，按日期汇总当天活动总数
    var dayMap = {}
    for (var l = 0; l < logKeys.length; l++) {
      var log = D[logKeys[l]] || []
      for (var i = 0; i < log.length; i++) {
        var date = log[i].date
        if (!dayMap[date]) dayMap[date] = 0
        dayMap[date]++
      }
    }
    var dates = Object.keys(dayMap).sort()
    if (dates.length === 0) { this.setData({ monthWeeks: [], monthLabel: '' }); return }
    var firstDate = dates[0]

    // 计算每日累计余额（所有10个模块合计）
    var modules = MODULES
    var cursor = new Date(firstDate)
    var finIdx = {}
    var cumBalance = 6000 // 初始总本金（10×500 + 1×1000 = 6000）
    while (this._fmtDate(cursor) <= today) {
      var ds = this._fmtDate(cursor)
      // 当日总利息 = 前一日每个模块利息之和
      var dayInterest = 0
      for (var m = 0; m < modules.length; m++) {
        var pk = modules[m].key + 'Principal'
        var bal = Number(D[pk]) || modules[m].initial
        // 用当前累计余额近似计算当日利息
        // T+1: 当日利息基于昨日累计余额
      }
      // 简化：每日利息 = 累计余额 × 0.004
      var isFirst = ds === firstDate
      var interest = isFirst ? 0 : this._r(cumBalance * 0.004)
      var dayScore = 0
      var hasActivity = !!dayMap[ds]
      var before = cumBalance
      cumBalance = this._r(Math.max(0, cumBalance + interest))
      finIdx[ds] = { score: hasActivity ? (dayMap[ds] || 0) : 0, interest: interest, balanceBefore: before, balanceAfter: cumBalance, hasActivity: hasActivity }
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
        if (m !== month) { r.push({ date: 'pad_' + row + '_' + col, dateNum: '', isPlaceholder: true, status: 'empty' }) }
        else {
          var fin = finIdx[dateStr]
          var icon = '', status = 'open'
          if (fin) { icon = fin.hasActivity ? '✓' : '○'; status = fin.hasActivity ? 'done' : 'missed' }
          else if (dateStr > today) { status = 'open' }
          else { icon = '○'; status = 'missed' }
          r.push({ date: dateStr, dateNum: String(ptr.getDate()), statusIcon: icon, status: status, isToday: dateStr === today, score: fin ? fin.score : 0, interest: fin ? fin.interest : 0, balanceBefore: fin ? fin.balanceBefore : 6000, balanceAfter: fin ? fin.balanceAfter : 6000, hasActivity: fin ? fin.hasActivity : false })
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
    var d = new Date(cell.date)
    var labels = ['周日','周一','周二','周三','周四','周五','周六']
    var dateLabel = (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + labels[d.getDay()]
    this.setData({ showDayDetail: true, dayDetail: { dateLabel: dateLabel, score: cell.score, interest: cell.interest, balanceBefore: cell.balanceBefore, balanceAfter: cell.balanceAfter, hasActivity: cell.hasActivity } })
  },
  closeDayDetail: function () { this.setData({ showDayDetail: false }) },

  toggleLedger: function () {
    if (this.data.showLedger) { this.setData({ showLedger: false }); return }
    var D = cloudUtil.getUserData()
    // 合并所有模块日志，按日期排序去重
    var logKeys = ['sleepLog','dietLog','exerciseLog','psychologyLog','studyLog','creationLog','familyLog','friendsLog','colleaguesLog','defendLog']
    var allEntries = []
    for (var l = 0; l < logKeys.length; l++) {
      var log = D[logKeys[l]] || []
      for (var i = 0; i < log.length; i++) {
        allEntries.push(log[i])
      }
    }
    allEntries.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0 })
    // 去重同日
    var deduped = [], seen = {}
    for (var k = 0; k < allEntries.length; k++) {
      if (!seen[allEntries[k].date]) { deduped.push({ date: allEntries[k].date, score: 0, onTime: true, hasActivity: true }); seen[allEntries[k].date] = true }
    }

    var balance = 6000, isFirst = true
    var ledger = []
    for (var j = 0; j < deduped.length; j++) {
      var entry = deduped[j]
      var interest = (isFirst || balance <= 0) ? 0 : this._r(balance * 0.004)
      balance = this._r(Math.max(0, balance + interest))
      ledger.push({ date: entry.date, score: 0, interest: interest, balance: balance, hasActivity: true })
      isFirst = false
    }
    // 补充今天之前的利息日
    var today = storage.getToday()
    if (ledger.length === 0) return
    var lastDate = ledger[0].date
    var fullLedger = []
    var curBal = 6000
    var cur = new Date(lastDate)
    var isFst = true
    while (this._fmtDate(cur) <= today) {
      var ds2 = this._fmtDate(cur)
      var found = false
      for (var fi = 0; fi < deduped.length; fi++) { if (deduped[fi].date === ds2) { found = true; break } }
      var interest2 = (isFst || curBal <= 0) ? 0 : this._r(curBal * 0.004)
      curBal = this._r(Math.max(0, curBal + interest2))
      fullLedger.push({ date: ds2, score: 0, interest: interest2, balance: curBal, hasActivity: found })
      isFst = false
      cur.setDate(cur.getDate() + 1)
    }
    fullLedger.reverse()
    this.setData({ showLedger: true, ledger: fullLedger })
  },

  _fmtDate: function (d) { var m = String(d.getMonth() + 1), day = String(d.getDate()); if (m.length === 1) m = '0' + m; if (day.length === 1) day = '0' + day; return d.getFullYear() + '-' + m + '-' + day },

  onShareAppMessage: function () {
    return { title: 'GAN — 开干吧少女！经营健康、财富与爱，时间会给你复利。', path: '/pages/index/index', imageUrl: '/images/share-cover.png' }
  },
  onShareTimeline: function () {
    return { title: 'GAN — 开干吧少女！', query: '', imageUrl: '/images/share-cover.png' }
  }
})
