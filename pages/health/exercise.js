/**
 * 锻炼模块 — v2.0 云迁移
 */
var storage = require('../../utils/storage')
var skin = require('../../utils/skin')
var cloudUtil = require('../../utils/cloud')
var SCORE = { MICRO: 8, ZERO: -15, MODERATE: 35 }
var MICRO_LIST = [
  { id: 'neck', name: '肩颈环绕', desc: '顺时针+逆时针各5圈' },
  { id: 'wall', name: '靠墙静蹲1分钟', desc: '背贴墙，大腿与地面平行' },
  { id: 'stairs', name: '爬5层楼梯', desc: '不乘电梯，走楼梯上下' },
  { id: 'squat', name: '10个深蹲', desc: '双脚与肩同宽，缓慢下蹲' },
  { id: 'knee', name: '原地高抬腿1分钟', desc: '膝盖抬至腰部高度' },
  { id: 'stretch', name: '手臂拉伸舒展', desc: '双手交叉上举+侧拉伸' }
]
var MICRO_MAX = 6
var SPORTS = ['羽毛球','网球','慢跑','散步','跳操','瑜伽','骑行','游泳']

Page({
  data: {
    balance: 500, yesterdayInterest: 0, totalEarned: 0,
    expandCalendar: false, monthWeeks: [], monthLabel: '', showLedger: false, ledger: [], showDayDetail: false, dayDetail: {},
    microDone: [], microMax: MICRO_MAX, moderateDone: false, zeroPenalized: false,
    microList: MICRO_LIST, sports: SPORTS
  },
  onLoad: function () { this.refresh() },
  onShow: function () {
    skin.applyToPage(this);
    var app = getApp(); if (app && app.checkDailySettlement) app.checkDailySettlement()
    this.refresh()
    var D = cloudUtil.getUserData(); var today = storage.getToday()
    if ((D.sleepDate || '') === today && !D._exZeroPenalized && (D.exerciseItems || []).length === 0 && !D.exerciseModerate) {
      var that = this
      wx.showModal({ title: '今天还没运动哦', content: '全天无任何锻炼记录，-' + Math.abs(SCORE.ZERO) + '分\n明天可以试试微运动，从5分钟开始 💪', confirmText: '确认', cancelText: '再动一动', success: function (r) { if (r.confirm) that._doZero() } })
    }
    var that = this
    cloudUtil.syncFromCloud().then(function () { that.refresh() })
  },
  refresh: function () {
    var D = cloudUtil.getUserData(); var items = D.exerciseItems || [], ids = []
    for (var i = 0; i < items.length; i++) ids.push(items[i].id)
    this.setData({ balance: this._r(Number(D.exercisePrincipal) || 500), yesterdayInterest: this._r(Number(D.exerciseInterest) || 0), totalEarned: this._r((Number(D.exercisePrincipal) || 500) - 500 - (Number(D.exerciseTotalScore) || 0)), microDone: ids, moderateDone: !!D.exerciseModerate, zeroPenalized: !!D._exZeroPenalized })
  },
  onToggleMicro: function (e) {
    var id = e.currentTarget.dataset.id; var D = cloudUtil.getUserData(), items = D.exerciseItems || [], done = this.data.microDone.slice()
    var idx = done.indexOf(id); var actualDelta = 0
    if (idx !== -1) { items = items.filter(function (x) { return x.id !== id }); done.splice(idx, 1); actualDelta = -SCORE.MICRO }
    else { if (done.length >= MICRO_MAX) { wx.showToast({ title: '今日微运动已达上限（' + MICRO_MAX + '项）', icon: 'none' }); return } items.push({ id: id, doneAt: this._now(), score: SCORE.MICRO }); done.push(id); actualDelta = SCORE.MICRO; if (D._exZeroPenalized) { actualDelta -= SCORE.ZERO } }
    var oldBal = Number(D.exercisePrincipal) || 500; var newBal = Math.max(0, this._r(oldBal + actualDelta))
    var newScore = this._r((Number(D.exerciseScore) || 0) + actualDelta)
    var extra = { exerciseItems: items, exercisePrincipal: newBal, exerciseScore: newScore, exerciseTotalScore: this._r((Number(D.exerciseTotalScore) || 0) + actualDelta), lastActiveDate: storage.getToday(), exerciseLog: this._logScore(newScore, newScore > 0) }
    if (actualDelta > 0 && D._exZeroPenalized) extra._exZeroPenalized = false
    cloudUtil.saveFields(extra)
    var app = getApp(); var sr = { triggered: false }
    if (app && app.checkHealthStreak) { sr = app.checkHealthStreak('exercise'); if (sr.triggered) newBal = sr.newBalance }
    this.setData({ microDone: done, balance: newBal, zeroPenalized: false })
    wx.showToast({ title: (actualDelta > 0 ? '+' : '') + actualDelta + (sr.triggered ? ' +50达标' : ''), icon: 'none', duration: 1000 })
  },
  onZeroExercise: function () { if (this.data.microDone.length > 0 || this.data.moderateDone) { wx.showToast({ title: '已有运动记录', icon: 'none' }); return } if (this.data.zeroPenalized) { wx.showToast({ title: '今日已扣过一次', icon: 'none' }); return } var that = this; wx.showModal({ title: '确认零运动', content: '今天没有任何运动，-' + Math.abs(SCORE.ZERO) + ' 分？', confirmText: '确认', cancelText: '再动一动', success: function (r) { if (r.confirm) that._doZero() } }) },
  _doZero: function () { var D = cloudUtil.getUserData(), oldBal = Number(D.exercisePrincipal) || 500; var newBal = Math.max(0, this._r(oldBal + SCORE.ZERO)); var newScore = this._r((Number(D.exerciseScore) || 0) + SCORE.ZERO); cloudUtil.saveFields({ exerciseLog: this._logScore(newScore, newScore > 0), _exZeroPenalized: true, exercisePrincipal: newBal, exerciseScore: newScore, exerciseTotalScore: this._r((Number(D.exerciseTotalScore) || 0) + SCORE.ZERO), lastActiveDate: storage.getToday() }); this.setData({ zeroPenalized: true, balance: newBal }); wx.showToast({ title: '' + SCORE.ZERO, icon: 'none' }) },
  onModerateExercise: function () { if (this.data.moderateDone) { wx.showToast({ title: '今日已记录', icon: 'none' }); return } var that = this; wx.showActionSheet({ itemList: ['球类运动', '跑跳运动', '身心运动'], success: function (r) { if (r.tapIndex === 0) that._showSportPicker(['羽毛球','网球']); else if (r.tapIndex === 1) that._showSportPicker(['慢跑','散步','骑行','游泳']); else that._showSportPicker(['跳操','瑜伽']) } }) },
  _showSportPicker: function (items) { var that = this; wx.showActionSheet({ itemList: items, success: function (r2) { that._doModerate(items[r2.tapIndex]) } }) },
  _doModerate: function (sport) { var D = cloudUtil.getUserData(), delta = SCORE.MODERATE, extra = {}; if (D._exZeroPenalized) { delta -= SCORE.ZERO; extra._exZeroPenalized = false } var oldBal = Number(D.exercisePrincipal) || 500, newBal = Math.max(0, this._r(oldBal + delta)); var newScore = this._r((Number(D.exerciseScore) || 0) + delta); extra.exerciseModerate = true; extra.exercisePrincipal = newBal; extra.exerciseScore = newScore; extra.exerciseTotalScore = this._r((Number(D.exerciseTotalScore) || 0) + delta); extra.lastActiveDate = storage.getToday(); extra.exerciseLog = this._logScore(newScore, newScore > 0); cloudUtil.saveFields(extra); var app = getApp(); var sr = { triggered: false }; if (app && app.checkHealthStreak) { sr = app.checkHealthStreak('exercise'); if (sr.triggered) newBal = sr.newBalance } this.setData({ moderateDone: true, balance: newBal, zeroPenalized: false }); wx.showToast({ title: sport + ' +' + SCORE.MODERATE + (sr.triggered ? ' +50达标' : ''), icon: 'none' }) },
  _now: function () { var d = new Date(); return (d.getHours() < 10 ? '0' : '') + d.getHours() + ':' + (d.getMinutes() < 10 ? '0' : '') + d.getMinutes() },
  toggleCalendar: function () { if (!this.data.expandCalendar) this._buildCalendar(); this.setData({ expandCalendar: !this.data.expandCalendar }) },
  _buildCalendar: function () { var D = cloudUtil.getUserData(); var today = storage.getToday(); var log = D.exerciseLog || []; var sorted = log.slice().sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0 }); var logIdx = {}; for (var i = 0; i < sorted.length; i++) logIdx[sorted[i].date] = sorted[i]; var firstDate = sorted.length > 0 ? sorted[0].date : today; var balance = 500, isFirst = true; var finIdx = {}; var cursor = new Date(firstDate); while (this._fmtDate(cursor) <= today) { var ds = this._fmtDate(cursor); var entry = logIdx[ds]; var interest = (isFirst || balance <= 0) ? 0 : this._r(balance * 0.004); var score = entry ? (Number(entry.score) || 0) : 0; var before = balance; balance = this._r(Math.max(0, balance + interest + score)); finIdx[ds] = { score: score, interest: interest, balanceBefore: before, balanceAfter: balance, hasCheckin: !!entry }; isFirst = false; cursor.setDate(cursor.getDate() + 1) }; var now = new Date(), year = now.getFullYear(), month = now.getMonth() + 1; var ptr = new Date(year, month - 1, 1); ptr.setDate(1 - ptr.getDay()); var weeks = []; for (var row = 0; row < 6; row++) { var r = []; for (var col = 0; col < 7; col++) { var dateStr = this._fmtDate(ptr); var m = ptr.getMonth() + 1; if (m !== month) { r.push({ date: 'pad_' + row + '_' + col, dateNum: '', isPlaceholder: true, status: 'empty' }) } else { var logE = logIdx[dateStr]; var fin = finIdx[dateStr]; var icon = '', status = 'open'; if (logE) { icon = logE.onTime ? '✓' : '✗'; status = logE.onTime ? 'done' : 'missed' } else if (dateStr > today) { status = 'open' } else { icon = '○'; status = 'missed' } r.push({ date: dateStr, dateNum: String(ptr.getDate()), statusIcon: icon, status: status, isToday: dateStr === today, score: fin ? (Number(fin.score) || 0) : 0, scoreText: (fin && fin.hasCheckin) ? this._scoreText(fin.score) : '', interest: fin ? fin.interest : 0, balanceBefore: fin ? fin.balanceBefore : 500, balanceAfter: fin ? fin.balanceAfter : 500, hasCheckin: fin ? fin.hasCheckin : false }) } ptr.setDate(ptr.getDate() + 1) } weeks.push(r) }; this.setData({ monthWeeks: weeks, monthLabel: year + '年 ' + month + '月' }) },
  onCalendarTap: function (e) { var cell = e.currentTarget.dataset.cell; if (!cell || cell.isPlaceholder || cell.status === 'empty' || cell.status === 'open') return; var d = new Date(cell.date); var labels = ['周日','周一','周二','周三','周四','周五','周六']; var dateLabel = (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + labels[d.getDay()]; this.setData({ showDayDetail: true, dayDetail: { dateLabel: dateLabel, score: (Number(cell.score) || 0), scoreText: this._scoreText(cell.score), interest: cell.interest, balanceBefore: cell.balanceBefore, balanceAfter: cell.balanceAfter, hasCheckin: cell.hasCheckin } }) },
  closeDayDetail: function () { this.setData({ showDayDetail: false }) },
  toggleLedger: function () {
    if (this.data.showLedger) { this.setData({ showLedger: false }); return }
    var D = cloudUtil.getUserData()
    var log = (D.exerciseLog || []).slice().sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0 })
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
  _logScore: function (score, onTime) { var D = cloudUtil.getUserData(); var log = D.exerciseLog || []; log.push({ date: storage.getToday(), score: score, onTime: onTime }); var seen = {}, deduped = []; for (var i = log.length - 1; i >= 0; i--) { if (!seen[log[i].date]) { deduped.push(log[i]); seen[log[i].date] = true } } deduped.reverse(); return deduped },
  _r: function (v) { return Math.round(v * 100) / 100 },
  _scoreText: function (v) { v = Number(v); if (isNaN(v)) v = 0; return v === 0 ? '0分' : (v > 0 ? '+' : '') + v + '分' },
  onShareAppMessage: function () { return { title: '锻炼 — GAN', path: 'pages/health/exercise', imageUrl: '/images/share-cover.png' } },
  onShareTimeline: function () { return { title: '锻炼 — GAN', query: '', imageUrl: '/images/share-cover.png' } }
})