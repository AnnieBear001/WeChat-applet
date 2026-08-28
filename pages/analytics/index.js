/**
 * 高级数据分析 — v2.0 云开发版
 * 需兑换解锁：读取 redeemLog 中是否存在 'unlock_data'
 */
var cloudUtil = require('../../utils/cloud')
var storage = require('../../utils/storage')
var skin = require('../../utils/skin')

var MOD_KEYS = ['sleep','diet','exercise','psychology','study','creation','investment','family','friends','colleagues','defend']
var MOD_NAMES = ['睡眠','饮食','锻炼','心理','认知破局','创造资产','攒钱目标','家人','朋友','同事','自我保护']
var MOD_ICONS = ['🌙','🥗','🏃','🧠','📖','🚀','📊','🏠','👯','🤝','🛡️']

Page({
  data: {
    unlocked: false,
    loading: true,
    trendRange: 30,
    kpi: { streak: 0, totalScore: 0, monthScore: 0, rate: 0 },
    chart1: { labels: [], bars: [], minWidth: 360 },
    chart2: [], chart2Total: 0,
    chart3: [], chart3Labels: []
  },

  onLoad: function () { this.refresh() },
  onShow: function () {
    skin.applyToPage(this);
    this.refresh()
    // 后台同步云端数据（兑换状态可能变了）
    var that = this
    cloudUtil.syncFromCloud().then(function () { that.refresh() })
  },

  refresh: function () {
    var D = cloudUtil.getUserData()

    // 检查是否已解锁
    var redeemLog = D.redeemLog || []
    var unlocked = false
    for (var i = 0; i < redeemLog.length; i++) {
      if (redeemLog[i].id === 'unlock_data') { unlocked = true; break }
    }
    if (!unlocked) { this.setData({ unlocked: false, loading: false }); return }

    var today = storage.getToday()
    var activeDates = this._activeDates(D)

    // ── KPI 核心指标 ──
    var totalScore = 0
    for (var m = 0; m < MOD_KEYS.length; m++) totalScore += Number(D[MOD_KEYS[m] + 'TotalScore']) || 0

    var monthPrefix = today.substring(0, 7)
    var monthScore = 0
    for (var m2 = 0; m2 < MOD_KEYS.length; m2++) {
      var log = D[MOD_KEYS[m2] + 'Log'] || []
      for (var li = 0; li < log.length; li++) {
        if (log[li].date && log[li].date.substring(0, 7) === monthPrefix) monthScore += Number(log[li].score) || 0
      }
    }

    var streak = 0
    var cursor = new Date()
    if (!activeDates[today]) cursor.setDate(cursor.getDate() - 1)
    while (activeDates[this._fmt(cursor)]) { streak++; cursor.setDate(cursor.getDate() - 1) }

    var active30 = 0
    for (var d = 0; d < 30; d++) {
      var dt = new Date(); dt.setDate(dt.getDate() - d)
      if (activeDates[this._fmt(dt)]) active30++
    }
    var rate = Math.round(active30 / 30 * 100)

    // ── 图1: 每日总得分趋势（真实数据） ──
    var range = this.data.trendRange
    var labels = [], bars = [], maxAbs = 1, daily = []
    for (var d1 = 0; d1 < range; d1++) {
      var dt1 = new Date(); dt1.setDate(dt1.getDate() - (range - 1 - d1))
      var ds1 = this._fmt(dt1)
      var v = this._dailyScore(D, ds1)
      daily.push({ label: ds1.substring(5), v: v })
      if (Math.abs(v) > maxAbs) maxAbs = Math.abs(v)
    }
    for (var b = 0; b < daily.length; b++) {
      var val = daily[b].v
      var h = val === 0 ? 2 : Math.max(4, Math.round(Math.abs(val) / maxAbs * 200))
      labels.push(daily[b].label)
      bars.push({ height: h, cls: val < 0 ? 'neg' : '' })
    }

    // ── 图2: 模块余额占比 ──
    var chart2 = [], chart2Total = 0
    for (var j = 0; j < MOD_KEYS.length; j++) {
      var bj = Number(D[MOD_KEYS[j] + 'Principal']) || 0
      chart2.push({ name: MOD_NAMES[j], icon: MOD_ICONS[j], value: this._r(bj) })
      chart2Total += bj
    }
    chart2Total = this._r(chart2Total)

    // ── 图3: 近7天热力（按模块自身最高分归一化分色） ──
    var chart3Labels = []
    for (var k = 6; k >= 0; k--) {
      var dk = new Date(); dk.setDate(dk.getDate() - k)
      chart3Labels.push(this._fmt(dk).substring(5))
    }
    var chart3 = []
    for (var row = 0; row < MOD_KEYS.length; row++) {
      var key = MOD_KEYS[row], raw = [], rowMax = 1
      for (var col = 6; col >= 0; col--) {
        var dc = new Date(); dc.setDate(dc.getDate() - col)
        var sc = this._moduleScore(D, key, this._fmt(dc))
        raw.push(sc)
        if (sc > rowMax) rowMax = sc
      }
      var cells = []
      for (var c = 0; c < raw.length; c++) {
        var sc2 = raw[c], cls = 'h0', text = ''
        if (sc2 > 0) {
          var ratio = sc2 / rowMax
          if (ratio >= 0.66) cls = 'h3'
          else if (ratio >= 0.33) cls = 'h2'
          else cls = 'h1'
          text = String(sc2)
        }
        cells.push({ cls: cls, text: text })
      }
      chart3.push({ name: MOD_NAMES[row], icon: MOD_ICONS[row], cells: cells })
    }

    this.setData({
      unlocked: true, loading: false,
      kpi: { streak: streak, totalScore: this._r(totalScore), monthScore: this._r(monthScore), rate: rate },
      chart1: { labels: labels, bars: bars, minWidth: range * 12 },
      chart2: chart2, chart2Total: chart2Total,
      chart3: chart3, chart3Labels: chart3Labels
    })
  },

  setTrendRange: function (e) {
    var r = Number(e.currentTarget.dataset.range) || 30
    if (r === this.data.trendRange) return
    this.setData({ trendRange: r })
    this.refresh()
  },

  // 所有「有打卡记录」的日期集合（date → true）
  _activeDates: function (D) {
    var set = {}
    for (var m = 0; m < MOD_KEYS.length; m++) {
      var log = D[MOD_KEYS[m] + 'Log'] || []
      for (var i = 0; i < log.length; i++) { if (log[i] && log[i].date) set[log[i].date] = true }
    }
    return set
  },

  // 某模块某天的净得分
  _moduleScore: function (D, key, ds) {
    var log = D[key + 'Log'] || []
    var sum = 0
    for (var i = 0; i < log.length; i++) { if (log[i].date === ds) sum += Number(log[i].score) || 0 }
    return sum
  },

  // 某天全部模块的净得分总和
  _dailyScore: function (D, ds) {
    var sum = 0
    for (var m = 0; m < MOD_KEYS.length; m++) sum += this._moduleScore(D, MOD_KEYS[m], ds)
    return sum
  },

  _fmt: function (d) { var m = String(d.getMonth() + 1), day = String(d.getDate()); if (m.length === 1) m = '0' + m; if (day.length === 1) day = '0' + day; return d.getFullYear() + '-' + m + '-' + day },
  _r: function (v) { return Math.round(v * 100) / 100 }
})
