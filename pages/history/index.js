var storage = require('../../utils/storage')
var skin = require('../../utils/skin')
var cloudUtil = require('../../utils/cloud')

var MODULE_DEFS = [
  { key: 'sleep',     logKey: 'sleepLog',     principalKey: 'sleepPrincipal',     initial: 500,  name: '睡眠', icon: '🌙' },
  { key: 'diet',      logKey: 'dietLog',      principalKey: 'dietPrincipal',      initial: 500,  name: '饮食', icon: '🥗' },
  { key: 'exercise',  logKey: 'exerciseLog',  principalKey: 'exercisePrincipal',  initial: 500,  name: '锻炼', icon: '🏃' },
  { key: 'psychology',logKey:'psychologyLog', principalKey:'psychologyPrincipal', initial: 500,  name: '心理', icon: '🧠' },
  { key: 'study',     logKey: 'studyLog',     principalKey: 'studyPrincipal',     initial: 500,  name: '认知破局', icon: '📖' },
  { key: 'creation',  logKey: 'creationLog',  principalKey: 'creationPrincipal',  initial: 1000, name: '创造资产', icon: '🚀' },
  { key: 'investment',logKey: 'investmentLog', principalKey: 'investmentPrincipal',initial: 500,  name: '攒钱目标', icon: '🎯' },
  { key: 'family',    logKey: 'familyLog',    principalKey: 'familyPrincipal',    initial: 500,  name: '家人', icon: '🏠' },
  { key: 'friends',   logKey: 'friendsLog',   principalKey: 'friendsPrincipal',   initial: 500,  name: '朋友', icon: '👯' },
  { key: 'colleagues',logKey:'colleaguesLog', principalKey:'colleaguesPrincipal', initial: 500,  name: '同事', icon: '🤝' },
  { key: 'defend',   logKey:'defendLog',    principalKey:'defendPrincipal',    initial: 500,  name: '自我保护', icon: '🛡️' }
]

Page({
  data: {
    months: [],
    detail: null,
    allDates: []  // just for month navigation ref
  },

  onLoad: function () { this.refresh() },

  onShow: function () {
    skin.applyToPage(this);
    var that = this
    cloudUtil.syncFromCloud().then(function () { that.refresh() })
  },

  refresh: function () {
    var D = cloudUtil.getUserData()
    var today = storage.getToday()
    var firstDate = today
    var logKeys = MODULE_DEFS.map(function (m) { return m.logKey }).filter(Boolean)
    for (var l = 0; l < logKeys.length; l++) {
      var log = D[logKeys[l]] || []
      for (var i = 0; i < log.length; i++) { if (log[i].date < firstDate) firstDate = log[i].date }
    }
    var months = this._buildMonths(firstDate, today, D)
    this.setData({ months: months })
  },

  _buildMonths: function (firstDate, today, D) {
    var f = new Date(firstDate), t = new Date(today)
    var months = [], cursor = new Date(f.getFullYear(), f.getMonth(), 1)
    while (cursor <= t) {
      var year = cursor.getFullYear(), month = cursor.getMonth() + 1
      var ptr = new Date(year, month - 1, 1)
      ptr.setDate(1 - ptr.getDay())
      var rows = []
      for (var row = 0; row < 6; row++) {
        var r = []
        for (var col = 0; col < 7; col++) {
          var ds = this._fmt(ptr)
          var pm = ptr.getMonth() + 1
          if (pm !== month) { r.push({ isPlaceholder: true }) }
          else if (ds > today) { r.push({ isPlaceholder: true }) }
          else {
            var active = false, dayScore = 0
            for (var m = 0; m < MODULE_DEFS.length; m++) {
              var log = (D[MODULE_DEFS[m].logKey]) || []
              for (var li = 0; li < log.length; li++) { if (log[li].date === ds) { active = true; dayScore += Number(log[li].score) || 0; break } }
            }
            r.push({ date: ds, dateNum: String(ptr.getDate()), active: active, dayScore: dayScore, isToday: ds === today })
          }
          ptr.setDate(ptr.getDate() + 1)
        }
        rows.push(r)
      }
      months.push({ label: year + '年' + month + '月', rows: rows })
      cursor.setMonth(cursor.getMonth() + 1)
    }
    return months
  },

  onDayTap: function (e) {
    var date = e.currentTarget.dataset.date
    if (!date) return
    var D = cloudUtil.getUserData()
    var details = []
    for (var m = 0; m < MODULE_DEFS.length; m++) {
      var mod = MODULE_DEFS[m]
      var score = 0, active = false
      if (mod.logKey) {
        var log = D[mod.logKey] || []
        for (var i = 0; i < log.length; i++) { if (log[i].date === date) { score = log[i].score || 0; active = true; break } }
      }
      // 计算当日利息 = 前一天余额 × 0.004
      var interest = 0
      if (mod.logKey) {
        var log2 = D[mod.logKey] || []
        var sorted = log2.slice().sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0 })
        var bal = mod.initial, isFirst = true
        for (var k = 0; k < sorted.length; k++) {
          var entry = sorted[k]
          if (entry.date >= date) {
            if (entry.date === date) {
              interest = isFirst ? 0 : this._r(bal * 0.004)
            }
            break
          }
          var intv = (isFirst || bal <= 0) ? 0 : this._r(bal * 0.004)
          bal = this._r(Math.max(0, bal + intv + entry.score))
          isFirst = false
        }
      }
      details.push({
        icon: mod.icon, name: mod.name, score: score, active: active,
        interest: interest,
        balance: this._r(Number(D[mod.principalKey]) || mod.initial)
      })
    }
    var parts = date.split('-')
    var dateLabel = Number(parts[0]) + '年' + Number(parts[1]) + '月' + Number(parts[2]) + '日'
    this.setData({ detail: { date: date, dateLabel: dateLabel, details: details } })
  },

  closeDetail: function () { this.setData({ detail: null }) },

  _fmt: function (d) { var m = String(d.getMonth() + 1), day = String(d.getDate()); if (m.length === 1) m = '0' + m; if (day.length === 1) day = '0' + day; return d.getFullYear() + '-' + m + '-' + day },
  _r: function (v) { return Math.round(v * 100) / 100 }
})