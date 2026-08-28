var storage = require('../../utils/storage')
var skin = require('../../utils/skin')
var cloudUtil = require('../../utils/cloud')
var C = require('../../utils/constants')
var MODS = ['study','creation','investment']
var MODULES = C.MODULES

Page({
  data: { cards: [], totalPrincipal: 0, totalInterest: 0 },

  onLoad: function () { this.refresh() },
  onShow: function () {
    skin.applyToPage(this);
    var app = getApp(); if (app && app.checkDailySettlement) app.checkDailySettlement()
    this.refresh()
    var that = this
    cloudUtil.syncFromCloud().then(function () { that.refresh() })
  },

  refresh: function () {
    var D = cloudUtil.getUserData(), cards = [], totalP = 0, totalI = 0
    for (var i = 0; i < MODS.length; i++) {
      var k = MODS[i], mod = null
      for (var j = 0; j < MODULES.length; j++) { if (MODULES[j].key === k) { mod = MODULES[j]; break } }
      var p = Number(D[k + 'Principal']) || (mod ? mod.initial : 500)
      var it = Number(D[k + 'Interest']) || 0
      cards.push({ key: k, icon: mod ? mod.icon : '', name: mod ? mod.name : k, principal: this._r(p), interest: this._r(it) })
      totalP += p; totalI += it
    }
    this.setData({ cards: cards, totalPrincipal: this._r(totalP), totalInterest: this._r(totalI) })
  },

  goPage: function (e) {
    var key = e.currentTarget.dataset.key
    // investment key → invest route
    var routeKey = key === 'investment' ? 'invest' : key
    if (routeKey) wx.navigateTo({ url: '/pages/wealth/' + routeKey })
  },

  _r: function (v) { return Math.round(v * 100) / 100 },

  onShareAppMessage: function () { return { title: 'GAN财富 — 睡后收入自由', path: '/pages/wealth/index', imageUrl: '/images/share-cover.png' } },
  onShareTimeline: function () { return { title: 'GAN财富 — 睡后收入自由', query: '', imageUrl: '/images/share-cover.png' } }
})