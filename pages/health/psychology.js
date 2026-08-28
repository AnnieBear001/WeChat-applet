/**
 * 心理模块 — v2.0 云迁移
 */
var storage = require('../../utils/storage')
var skin = require('../../utils/skin')
var cloudUtil = require('../../utils/cloud')
var SCORE = { PRACTICE: 25, OVERTIME: -10 }
var TOOLKIT = [
  { scene: '被老板批评', steps: ['深呼吸10次','拆分事实与情绪','制定事实改进计划','默念：我的价值不由一次批评定义'] },
  { scene: '亲友吵架', steps: ['物理离场冷静','梳理自我与对方需求','换位思考','用「我感觉到...因为我需要...」句式沟通'] },
  { scene: '感到焦虑', steps: ['写下担心的事','区分可控和不可控','针对可控部分写一个行动步骤','放下不可控的部分'] }
]
var BOOKS = ['《被讨厌的勇气》', '《当下的力量》', '《情绪急救》']

Page({
  data: { balance: 500, yesterdayInterest: 0, totalEarned: 0, expandCalendar: false, monthWeeks: [], monthLabel: '', showLedger: false, ledger: [], showDayDetail: false, dayDetail: {}, practiceDone: false, overTimeDone: false, toolkit: TOOLKIT, books: BOOKS, expandToolkit: false },
  onLoad: function () { this.refresh() },
  onShow: function () {
    skin.applyToPage(this);
    var app = getApp(); if (app && app.checkDailySettlement) app.checkDailySettlement()
    this.refresh()
    var D = cloudUtil.getUserData()
    if (!!D.emotionOverTime && !D.defendTracePrompted) {
      var that = this; var storageRef = storage
      wx.showModal({ title: '这个情绪和某段关系有关吗？', content: '检测到你在心理模块记录了情绪波动', confirmText: '是的，去记录', cancelText: '不是', success: function (r) { if (r.confirm) wx.navigateTo({ url: '/pages/relations/defend?trace=1' }); else cloudUtil.saveFields({ defendTracePrompted: true }) } })
    }
    var that = this
    cloudUtil.syncFromCloud().then(function () { that.refresh() })
  },
  refresh: function () {
    var D = cloudUtil.getUserData()
    this.setData({ balance: this._r(Number(D.psychologyPrincipal) || 500), yesterdayInterest: this._r(Number(D.psychologyInterest) || 0), totalEarned: this._r((Number(D.psychologyPrincipal) || 500) - 500 - (Number(D.psychologyTotalScore) || 0)), practiceDone: !!D.emotionCompleted, overTimeDone: !!D.emotionOverTime })
  },
  onPractice: function () { if (this.data.practiceDone) { wx.showToast({ title: '今日已完成', icon: 'none' }); return } this._applyScore(SCORE.PRACTICE, { emotionCompleted: true }); this.setData({ practiceDone: true }); wx.showToast({ title: '+' + SCORE.PRACTICE + ' 分', icon: 'none' }) },
  onOverTime: function () { if (this.data.overTimeDone) { wx.showToast({ title: '今日已记录', icon: 'none' }); return } var that = this; wx.showModal({ title: '情绪超时', content: '确认情绪超出截止时间、未完成自我调节？每日仅扣1次（-' + Math.abs(SCORE.OVERTIME) + '分）', confirmText: '确认', cancelText: '再想想', success: function (r) { if (r.confirm) { that._applyScore(SCORE.OVERTIME, { emotionOverTime: true }); that.setData({ overTimeDone: true }); wx.showToast({ title: '' + SCORE.OVERTIME, icon: 'none' }) } } }) },
  _applyScore: function (delta, fields) {
    var D = cloudUtil.getUserData(); var oldBal = Number(D.psychologyPrincipal) || 500; var newBal = Math.max(0, this._r(oldBal + delta))
    var newScore = this._r((Number(D.psychologyScore) || 0) + delta)
    var updates = { psychologyPrincipal: newBal, psychologyScore: newScore, psychologyTotalScore: this._r((Number(D.psychologyTotalScore) || 0) + delta) }
    for (var k in fields) { if (fields.hasOwnProperty(k)) updates[k] = fields[k] }
    updates.lastActiveDate = storage.getToday(); updates.psychologyLog = this._logScore(newScore, newScore > 0)
    cloudUtil.saveFields(updates)
    var app = getApp(); var sr = { triggered: false }
    if (app && app.checkHealthStreak) { sr = app.checkHealthStreak('psychology'); if (sr.triggered) newBal = sr.newBalance }
    this.setData({ balance: newBal })
    if (sr.triggered) wx.showToast({ title: '四合一达标！+50', icon: 'none' })
  },
  toggleToolkit: function () { this.setData({ expandToolkit: !this.data.expandToolkit }) },
  toggleCalendar: function () { if (!this.data.expandCalendar) this._buildCalendar(); this.setData({ expandCalendar: !this.data.expandCalendar }) },
  _buildCalendar: function () { var D = cloudUtil.getUserData(); var today = storage.getToday(); var log = D.psychologyLog || []; var sorted = log.slice().sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0 }); var logIdx = {}; for (var i = 0; i < sorted.length; i++) logIdx[sorted[i].date] = sorted[i]; var firstDate = sorted.length > 0 ? sorted[0].date : today; var balance = 500, isFirst = true; var finIdx = {}; var cursor = new Date(firstDate); while (this._fmtDate(cursor) <= today) { var ds = this._fmtDate(cursor); var entry = logIdx[ds]; var interest = (isFirst || balance <= 0) ? 0 : this._r(balance * 0.004); var score = entry ? (Number(entry.score) || 0) : 0; var before = balance; balance = this._r(Math.max(0, balance + interest + score)); finIdx[ds] = { score: score, interest: interest, balanceBefore: before, balanceAfter: balance, hasCheckin: !!entry }; isFirst = false; cursor.setDate(cursor.getDate() + 1) } var now = new Date(), year = now.getFullYear(), month = now.getMonth() + 1; var ptr = new Date(year, month - 1, 1); ptr.setDate(1 - ptr.getDay()); var weeks = []; for (var row = 0; row < 6; row++) { var r = []; for (var col = 0; col < 7; col++) { var dateStr = this._fmtDate(ptr); var m = ptr.getMonth() + 1; if (m !== month) { r.push({ date: 'pad_' + row + '_' + col, dateNum: '', isPlaceholder: true, status: 'empty' }) } else { var logE = logIdx[dateStr]; var fin = finIdx[dateStr]; var icon = '', status = 'open'; if (logE) { icon = logE.onTime ? '✓' : '✗'; status = logE.onTime ? 'done' : 'missed' } else if (dateStr > today) { status = 'open' } else { icon = '○'; status = 'missed' } r.push({ date: dateStr, dateNum: String(ptr.getDate()), statusIcon: icon, status: status, isToday: dateStr === today, score: fin ? (Number(fin.score) || 0) : 0, scoreText: (fin && fin.hasCheckin) ? this._scoreText(fin.score) : '', interest: fin ? fin.interest : 0, balanceBefore: fin ? fin.balanceBefore : 500, balanceAfter: fin ? fin.balanceAfter : 500, hasCheckin: fin ? fin.hasCheckin : false }) } ptr.setDate(ptr.getDate() + 1) } weeks.push(r) } this.setData({ monthWeeks: weeks, monthLabel: year + '年 ' + month + '月' }) },
  onCalendarTap: function (e) { var cell = e.currentTarget.dataset.cell; if (!cell || cell.isPlaceholder || cell.status === 'empty' || cell.status === 'open') return; var d = new Date(cell.date); var labels = ['周日','周一','周二','周三','周四','周五','周六']; var dateLabel = (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + labels[d.getDay()]; this.setData({ showDayDetail: true, dayDetail: { dateLabel: dateLabel, score: (Number(cell.score) || 0), scoreText: this._scoreText(cell.score), interest: cell.interest, balanceBefore: cell.balanceBefore, balanceAfter: cell.balanceAfter, hasCheckin: cell.hasCheckin } }) },
  closeDayDetail: function () { this.setData({ showDayDetail: false }) },
  toggleLedger: function () {
    if (this.data.showLedger) { this.setData({ showLedger: false }); return }
    var D = cloudUtil.getUserData()
    var log = (D.psychologyLog || []).slice().sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0 })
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
  _logScore: function (score, onTime) { var D = cloudUtil.getUserData(); var log = D.psychologyLog || []; log.push({ date: storage.getToday(), score: score, onTime: onTime }); var seen = {}, deduped = []; for (var i = log.length - 1; i >= 0; i--) { if (!seen[log[i].date]) { deduped.push(log[i]); seen[log[i].date] = true } } deduped.reverse(); return deduped },
  _r: function (v) { return Math.round(v * 100) / 100 },
  _scoreText: function (v) { v = Number(v); if (isNaN(v)) v = 0; return v === 0 ? '0分' : (v > 0 ? '+' : '') + v + '分' },
  onShareAppMessage: function () { return { title: '心理 — GAN', path: 'pages/health/psychology', imageUrl: '/images/share-cover.png' } },
  onShareTimeline: function () { return { title: '心理 — GAN', query: '', imageUrl: '/images/share-cover.png' } }
})