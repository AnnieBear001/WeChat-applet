/**
 * 饮食模块 — v2.0 云迁移
 */
var storage = require('../../utils/storage')
var skin = require('../../utils/skin')
var cloudUtil = require('../../utils/cloud')
var SCORE = { EAT: 25, MISS: -15, GATHERING: 0, SWEET_OK: 20, SWEET_FAIL: -15 }
var MEALS = [
  { key: 'breakfast', label: '早餐', icon: '🌅' },
  { key: 'lunch',     label: '午餐', icon: '☀️' },
  { key: 'dinner',    label: '晚餐', icon: '🌇' }
]
var SWEET_TARGETS = ['奶茶','蛋糕','炸鸡','薯片','冰淇淋','巧克力','饼干','烧烤','火锅','其他']

Page({
  data: {
    balance: 500, yesterdayInterest: 0, totalEarned: 0,
    expandCalendar: false, monthWeeks: [], monthLabel: '', showLedger: false, ledger: [], showDayDetail: false, dayDetail: {},
    meals: [], mealTypes: MEALS, sweetFree: false,
    sweetTargets: SWEET_TARGETS,
    showSweetPicker: false, sweetPicked: '',
    foodItems: [
      { icon: '🥑', name: '牛油果', desc: '健康脂肪，有益心脏，延缓衰老' },
      { icon: '🫐', name: '蓝莓', desc: '花青素抗氧化，保护视力，增强记忆力' },
      { icon: '🥜', name: '坚果', desc: '优质蛋白+不饱和脂肪酸，每日一小把' },
      { icon: '🥬', name: '深绿色蔬菜', desc: '富含叶酸、铁和纤维素，菠菜/西兰花/羽衣甘蓝' },
      { icon: '🐟', name: '三文鱼', desc: 'Omega-3脂肪酸，抗炎护脑，优质蛋白来源' },
      { icon: '🥛', name: '酸奶', desc: '益生菌调节肠道，钙质强化骨骼' }
    ]
  },

  onLoad: function () { this.refresh() },
  onShow: function () {
    skin.applyToPage(this);
    var app = getApp(); if (app && app.checkDailySettlement) app.checkDailySettlement()
    this.refresh()
    var that = this
    cloudUtil.syncFromCloud().then(function () { that.refresh() })
  },

  refresh: function () {
    var D = cloudUtil.getUserData()
    this.setData({
      balance: this._r(Number(D.dietPrincipal) || 500),
      yesterdayInterest: this._r(Number(D.dietInterest) || 0),
      totalEarned: this._r((Number(D.dietPrincipal) || 500) - 500 - (Number(D.dietTotalScore) || 0)),
      meals: D.dietMeals || [],
      sweetFree: !!D.dietSweetFree
    })
  },

  onMealAction: function (e) {
    var type = e.currentTarget.dataset.type
    var action = e.currentTarget.dataset.action
    var D = cloudUtil.getUserData(), meals = D.dietMeals || []
    for (var i = 0; i < meals.length; i++) {
      if (meals[i].key === type) { wx.showToast({ title: '已记录过了', icon: 'none' }); return }
    }
    var score = 0, label = ''
    if (action === 'eat')       { score = SCORE.EAT;        label = '吃了' }
    else if (action === 'miss')  { score = SCORE.MISS;       label = '没吃' }
    else if (action === 'gather'){ score = SCORE.GATHERING;  label = '有聚餐' }
    meals.push({ key: type, status: action, score: score, label: label, time: this._now() })
    var oldBal = Number(D.dietPrincipal) || 500
    var newBal = Math.max(0, this._r(oldBal + score))
    var newScore = this._r((Number(D.dietScore) || 0) + score)
    cloudUtil.saveFields({ dietLog: this._logScore(newScore, newScore > 0), dietMeals: meals, dietPrincipal: newBal, dietScore: newScore, dietTotalScore: this._r((Number(D.dietTotalScore) || 0) + score), lastActiveDate: storage.getToday() })
    var app = getApp(); var sr = { triggered: false }
    if (app && app.checkHealthStreak) { sr = app.checkHealthStreak('diet'); if (sr.triggered) newBal = sr.newBalance }
    this.setData({ meals: meals, balance: newBal })
    wx.showToast({ title: label + (score !== 0 ? ' ' + (score > 0 ? '+' : '') + score : '') + (sr.triggered ? ' +50达标' : ''), icon: 'none' })
  },

  onToggleSweet: function () {
    if (this.data.sweetFree) { this.setData({ showSweetPicker: true, sweetPicked: '' }) }
    else { this._applySweet(true, SCORE.SWEET_OK, '') }
  },
  onPickSweetTarget: function (e) { this.setData({ sweetPicked: e.currentTarget.dataset.target }) },
  confirmSweetFail: function () {
    if (!this.data.sweetPicked) { wx.showToast({ title: '请选择一个狙击对象', icon: 'none' }); return }
    this._applySweet(false, SCORE.SWEET_FAIL, this.data.sweetPicked)
    this.setData({ showSweetPicker: false })
  },
  cancelSweetFail: function () {
    this._applySweet(true, SCORE.SWEET_OK, '')
    this.setData({ showSweetPicker: false })
  },
  _applySweet: function (isFree, delta, target) {
    var D = cloudUtil.getUserData()
    var oldBal = Number(D.dietPrincipal) || 500
    var newBal = Math.max(0, this._r(oldBal + delta))
    var newScore = this._r((Number(D.dietScore) || 0) + delta)
    var updates = { dietSweetFree: isFree, dietPrincipal: newBal, dietScore: newScore, dietTotalScore: this._r((Number(D.dietTotalScore) || 0) + delta), lastActiveDate: storage.getToday() }
    if (target) updates.dietSweetTarget = target; else updates.dietSweetTarget = ''
    updates.dietLog = this._logScore(newScore, newScore > 0)
    cloudUtil.saveFields(updates)
    var app = getApp(); var sr = { triggered: false }
    if (app && app.checkHealthStreak) { sr = app.checkHealthStreak('diet'); if (sr.triggered) newBal = sr.newBalance }
    this.setData({ sweetFree: isFree, balance: newBal })
    wx.showToast({ title: (isFree ? '控糖成功 +' + Math.abs(delta) : '摄入' + target + ' ' + delta) + (sr.triggered ? ' +50达标' : ''), icon: 'none' })
  },

  _now: function () { var d = new Date(); return (d.getHours() < 10 ? '0' : '') + d.getHours() + ':' + (d.getMinutes() < 10 ? '0' : '') + d.getMinutes() },
  toggleCalendar: function () { if (!this.data.expandCalendar) this._buildCalendar(); this.setData({ expandCalendar: !this.data.expandCalendar }) },
  _buildCalendar: function () {
    var D = cloudUtil.getUserData(); var today = storage.getToday(); var log = D.dietLog || []
    var sorted = log.slice().sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0 })
    var logIdx = {}; for (var i = 0; i < sorted.length; i++) logIdx[sorted[i].date] = sorted[i]
    var firstDate = sorted.length > 0 ? sorted[0].date : today; var balance = 500, isFirst = true; var finIdx = {}; var cursor = new Date(firstDate)
    while (this._fmtDate(cursor) <= today) { var ds = this._fmtDate(cursor); var entry = logIdx[ds]; var interest = (isFirst || balance <= 0) ? 0 : this._r(balance * 0.004); var score = entry ? (Number(entry.score) || 0) : 0; var before = balance; balance = this._r(Math.max(0, balance + interest + score)); finIdx[ds] = { score: score, interest: interest, balanceBefore: before, balanceAfter: balance, hasCheckin: !!entry }; isFirst = false; cursor.setDate(cursor.getDate() + 1) }
    var now = new Date(), year = now.getFullYear(), month = now.getMonth() + 1; var ptr = new Date(year, month - 1, 1); ptr.setDate(1 - ptr.getDay()); var weeks = []
    for (var row = 0; row < 6; row++) { var r = []; for (var col = 0; col < 7; col++) { var dateStr = this._fmtDate(ptr); var m = ptr.getMonth() + 1; if (m !== month) { r.push({ date: 'pad_' + row + '_' + col, dateNum: '', isPlaceholder: true, status: 'empty' }) } else { var logE = logIdx[dateStr]; var fin = finIdx[dateStr]; var icon = '', status = 'open'; if (logE) { icon = logE.onTime ? '✓' : '✗'; status = logE.onTime ? 'done' : 'missed' } else if (dateStr > today) { status = 'open' } else { icon = '○'; status = 'missed' } r.push({ date: dateStr, dateNum: String(ptr.getDate()), statusIcon: icon, status: status, isToday: dateStr === today, score: fin ? (Number(fin.score) || 0) : 0, scoreText: (fin && fin.hasCheckin) ? this._scoreText(fin.score) : '', interest: fin ? fin.interest : 0, balanceBefore: fin ? fin.balanceBefore : 500, balanceAfter: fin ? fin.balanceAfter : 500, hasCheckin: fin ? fin.hasCheckin : false }) } ptr.setDate(ptr.getDate() + 1) } weeks.push(r) }
    this.setData({ monthWeeks: weeks, monthLabel: year + '年 ' + month + '月' })
  },
  onCalendarTap: function (e) { var cell = e.currentTarget.dataset.cell; if (!cell || cell.isPlaceholder || cell.status === 'empty' || cell.status === 'open') return; var d = new Date(cell.date); var labels = ['周日','周一','周二','周三','周四','周五','周六']; var dateLabel = (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + labels[d.getDay()]; var sc = Number(cell.score) || 0; this.setData({ showDayDetail: true, dayDetail: { dateLabel: dateLabel, score: sc, scoreText: this._scoreText(sc), interest: cell.interest, balanceBefore: cell.balanceBefore, balanceAfter: cell.balanceAfter, hasCheckin: cell.hasCheckin } }) },
  closeDayDetail: function () { this.setData({ showDayDetail: false }) },
  toggleLedger: function () {
    if (this.data.showLedger) { this.setData({ showLedger: false }); return }
    var D = cloudUtil.getUserData()
    var log = (D.dietLog || []).slice().sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0 })
    var balance = 500, isFirst = true, ledger = []
    for (var i = 0; i < log.length; i++) {
      var entry = log[i]
      var sc = Number(entry.score) || 0
      var interest = (isFirst || balance <= 0) ? 0 : this._r(balance * 0.004)
      balance = this._r(Math.max(0, balance + interest + sc))
      ledger.push({ date: entry.date, score: sc, scoreText: this._scoreText(sc), interest: interest, balance: balance, hasCheckin: true })
      isFirst = false
    }
    ledger.reverse()
    this.setData({ showLedger: true, ledger: ledger })
  },
  _fmtDate: function (d) { var m = String(d.getMonth() + 1), day = String(d.getDate()); if (m.length === 1) m = '0' + m; if (day.length === 1) day = '0' + day; return d.getFullYear() + '-' + m + '-' + day },
  _logScore: function (score, onTime) { var D = cloudUtil.getUserData(); var log = D.dietLog || []; log.push({ date: storage.getToday(), score: score, onTime: onTime }); var seen = {}, deduped = []; for (var i = log.length - 1; i >= 0; i--) { if (!seen[log[i].date]) { deduped.push(log[i]); seen[log[i].date] = true } } deduped.reverse(); return deduped },
  _r: function (v) { return Math.round(v * 100) / 100 },
  _scoreText: function (v) { v = Number(v); if (isNaN(v)) v = 0; return v === 0 ? '0分' : (v > 0 ? '+' : '') + v + '分' },
  onShareAppMessage: function () { return { title: '饮食 — GAN', path: 'pages/health/diet', imageUrl: '/images/share-cover.png' } },
  onShareTimeline: function () { return { title: '饮食 — GAN', query: '', imageUrl: '/images/share-cover.png' } }
})