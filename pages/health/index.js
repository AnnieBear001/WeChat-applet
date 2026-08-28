var storage = require('../../utils/storage')
var skin = require('../../utils/skin')
var cloudUtil = require('../../utils/cloud')
var C = require('../../utils/constants')
var HEALTH_MODS = ['sleep','diet','exercise','psychology']
var MODULES = C.MODULES

Page({
  data: { cards: [], totalPrincipal: 0, totalInterest: 0, weeklyGoalCount: 0 },

  onLoad: function () { this.refresh() },
  onShow: function () {
    skin.applyToPage(this);
    var app = getApp(); if (app && app.checkDailySettlement) app.checkDailySettlement()
    this.refresh()
    var that = this
    cloudUtil.syncFromCloud().then(function () { that.refresh() })
    // 连胜中断检查
    if (app && app.checkHealthStreakBreak) {
      var result = app.checkHealthStreakBreak()
      if (result.broken) {
        var that = this
        wx.showModal({
          title: '连胜中断',
          content: '你的 ' + result.streakDays + ' 天连胜中断了。没关系，重新出发的每一步都算数。',
          confirmText: '重新开始',
          cancelText: '查看历史',
          success: function (r) {
            if (r.cancel) wx.navigateTo({ url: '/pages/history/index' })
          }
        })
      } else if (result.usedProtection) {
        var remaining = result.streakSaved
        wx.showToast({ title: '已自动使用免死金牌，连胜不中断', icon: 'none', duration: 2500 })
      }
    }
  },

  refresh: function () {
    var D = cloudUtil.getUserData(), cards = [], totalP = 0, totalI = 0
    for (var i = 0; i < HEALTH_MODS.length; i++) {
      var k = HEALTH_MODS[i], mod = null
      for (var j = 0; j < MODULES.length; j++) { if (MODULES[j].key === k) { mod = MODULES[j]; break } }
      var principal = Number(D[k + 'Principal']) || (mod ? mod.initial : 500)
      var interest  = Number(D[k + 'Interest']) || 0
      cards.push({ key: k, icon: mod ? mod.icon : '', name: mod ? mod.name : k, principal: this._r(principal), interest: this._r(interest) })
      totalP += principal; totalI += interest
    }
    this.setData({ cards: cards, totalPrincipal: this._r(totalP), totalInterest: this._r(totalI), weeklyGoalCount: (D.weeklyGoalDays || []).length })
  },

  goPage: function (e) {
    var key = e.currentTarget.dataset.key
    if (key) wx.navigateTo({ url: '/pages/health/' + key })
  },

  _r: function (v) { return Math.round(v * 100) / 100 },

  onShareAppMessage: function () { return { title: 'GAN健康 — 身体是第一本金', path: '/pages/health/index', imageUrl: '/images/share-cover.png' } },
  onShareTimeline: function () { return { title: 'GAN健康 — 身体是第一本金', query: '', imageUrl: '/images/share-cover.png' } }
})