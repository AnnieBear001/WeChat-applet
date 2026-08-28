var storage = require('../../utils/storage')
var skin = require('../../utils/skin')
var cloudUtil = require('../../utils/cloud')

Page({
  data: {
    streakDays: 0,
    longestStreak: 0,
    weeklyGoalCount: 0,
    totalCheckins: 0,
    // 历史连胜记录（最近10条里程碑）
    streakHistory: [],
    // 本月打卡日历
    monthDays: [],
    monthLabel: ''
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

    // 真实数据
    var streakDays = Number(D.streakDays) || 0
    var longestStreak = Number(D.longestStreak) || 0
    var weeklyGoalDays = D.weeklyGoalDays || []
    var weeklyGoalCount = weeklyGoalDays.length

    // 总打卡次数：遍历10个模块log
    var totalCheckins = 0
    var logKeys = ['sleepLog','dietLog','exerciseLog','psychologyLog','studyLog','creationLog','familyLog','friendsLog','colleaguesLog']
    for (var l = 0; l < logKeys.length; l++) {
      var log = D[logKeys[l]] || []
      for (var i = 0; i < log.length; i++) {
        if (log[i].onTime !== false) totalCheckins++
      }
    }

    // 本月达标日历
    var now = new Date(), year = now.getFullYear(), month = now.getMonth() + 1
    var daysInMonth = new Date(year, month, 0).getDate()
    var monthDays = []
    for (var d = 1; d <= daysInMonth; d++) {
      var ds = year + '-' + (month < 10 ? '0' : '') + month + '-' + (d < 10 ? '0' : '') + d
      var isGoalDay = weeklyGoalDays.indexOf(ds) !== -1
      var isPast = ds < today
      monthDays.push({ day: d, isGoalDay: isGoalDay, isToday: ds === today, isPast: isPast })
    }

    this.setData({
      streakDays: streakDays,
      longestStreak: longestStreak,
      weeklyGoalCount: weeklyGoalCount,
      totalCheckins: totalCheckins,
      monthDays: monthDays,
      monthLabel: year + '年' + month + '月'
    })
  },

  onShareAppMessage: function () { return { title: '我的成长数据 — GAN', path: 'pages/leaderboard/index', imageUrl: '/images/share-cover.png' } },
  onShareTimeline: function () { return { title: '我的成长数据 — GAN', query: '', imageUrl: '/images/share-cover.png' } }
})