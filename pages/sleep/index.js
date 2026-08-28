/**
 * 要睡了吗？— 深色主题快速打卡
 *
 * 数据层与 pages/health/sleep 保持一致：
 * - 读取走 cloudUtil.getUserData()（本地缓存即时渲染）
 * - 打卡走 cloudUtil.doCheckin() 云函数 → 成功后更新本地缓存
 * - 离线降级：本地写入 userData + cloudUserData，下次 syncFromCloud 上传
 */
var storage = require('../../utils/storage')
var cloudUtil = require('../../utils/cloud')

var SCORE_ON = 30, SCORE_LATE = -15, SCORE_SKIP = -15

Page({
  data: {
    planTime: '23:00', planHour: 23, planMinute: 0,
    sleepDone: false, sleepScore: 0,
    showResult: false, resultTitle: '', resultDesc: '', resultScore: 0, resultOld: 0, resultNew: 0,
    expandTips: false
  },

  onLoad: function () { this.init() },
  onShow: function () {
    var app = getApp(); if (app && app.checkDailySettlement) app.checkDailySettlement()
    this.init()
    var that = this
    cloudUtil.syncFromCloud().then(function () { that.init() }).catch(function () {})
  },

  init: function () {
    var D = cloudUtil.getUserData(), today = storage.getToday()
    var planTime = (D.sleepDayPlans || {})[today] || D.sleepPlanTime || '23:00'
    if (typeof planTime === 'object') planTime = planTime.time || '23:00'
    var parts = planTime.split(':')
    var sleepDone = (D.sleepDate || '') === today && !!D.sleepActualTime
    this.setData({
      planTime: planTime, planHour: Number(parts[0]) || 23, planMinute: Number(parts[1]) || 0,
      sleepDone: sleepDone, sleepScore: sleepDone ? (Number(D.sleepScore) || 0) : 0
    })
  },

  onTimeChange: function (e) {
    var v = String(e.detail.value), p = v.split(':')
    this.setData({ planTime: v, planHour: Number(p[0]) || 23, planMinute: Number(p[1]) || 0 })
    cloudUtil.saveFields({ sleepPlanTime: v })
  },

  onSleepNow: function () {
    if (this.data.sleepDone) { wx.showToast({ title: '今晚已记录', icon: 'none' }); return }
    var now = new Date(), nowMin = now.getHours() * 60 + now.getMinutes()
    var planMin = this.data.planHour * 60 + this.data.planMinute
    var diff = nowMin - planMin
    this._record(diff <= 0 ? SCORE_ON : SCORE_LATE,
      diff <= 0 ? '太棒了！准时入睡' : ('比计划晚了 ' + diff + ' 分钟'),
      diff <= 0 ? '+30分 · 好梦，明天见' : '-15分 · 明天可以提前准备哦')
  },

  onSkipSleep: function () {
    if (this.data.sleepDone) { wx.showToast({ title: '今晚已记录', icon: 'none' }); return }
    this._record(SCORE_SKIP, '理解你有事要处理', '-15分 · 记得设置明晚补觉计划')
  },

  _record: function (score, title, desc) {
    var today = storage.getToday()
    var now = new Date()
    var nowTime = this._pad(now.getHours()) + ':' + this._pad(now.getMinutes())

    var D = cloudUtil.getUserData()
    var oldBal = Number(D.sleepPrincipal) || 500

    // ══ 构建打卡参数（与健康-睡眠页一致） ══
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

    var that = this

    cloudUtil.doCheckin({
      module: 'sleep',
      score: score,
      date: today,
      logEntry: logEntry,
      extraFields: extraFields
    }).then(function (res) {
      if (res.code !== 0 && res.code !== 1) {
        wx.showToast({ title: res.msg || '打卡失败，请重试', icon: 'none' })
        return
      }

      var newBal = that._r(Math.max(0, oldBal + score))

      // 健康四合一达标检查
      var app = getApp()
      var streakResult = { triggered: false }
      if (app && app.checkHealthStreak) streakResult = app.checkHealthStreak('sleep')

      var finalBal = newBal
      var extraMsg = ''
      if (streakResult.triggered) {
        finalBal = streakResult.newBalance
        extraMsg = '\n🎯 四合一达标！+50 分'
      }

      that.setData({
        sleepDone: true, sleepScore: score,
        showResult: true, resultTitle: title, resultDesc: desc + extraMsg, resultScore: score,
        resultOld: oldBal, resultNew: finalBal
      })
    }).catch(function (err) {
      console.error('睡眠打卡失败:', err)

      // ══ 降级：离线本地写入（下次 syncFromCloud 会上传） ══
      var D2 = cloudUtil.getUserData()
      var newBal = that._r(Math.max(0, oldBal + score))
      var sleepLog = (D2.sleepLog || []).slice()
      sleepLog.push(logEntry)

      var seen = {}, deduped = []
      for (var i = sleepLog.length - 1; i >= 0; i--) {
        if (!seen[sleepLog[i].date]) { deduped.push(sleepLog[i]); seen[sleepLog[i].date] = true }
      }
      deduped.reverse()

      var updates = {
        sleepPrincipal: newBal, sleepScore: score,
        sleepDate: today, sleepActualTime: nowTime,
        sleepLog: deduped,
        sleepTotalScore: that._r((Number(D2.sleepTotalScore) || 0) + score),
        lastActiveDate: today
      }

      for (var k in updates) { if (updates.hasOwnProperty(k)) D2[k] = updates[k] }
      try { wx.setStorageSync('userData', D2); wx.setStorageSync('cloudUserData', D2) } catch (e) {}

      var app = getApp()
      var streakResult = { triggered: false }
      if (app && app.checkHealthStreak) streakResult = app.checkHealthStreak('sleep')

      var finalBal = newBal
      var extraMsg = ''
      if (streakResult.triggered) {
        finalBal = streakResult.newBalance
        extraMsg = '\n🎯 四合一达标！+50 分'
      }

      that.setData({
        sleepDone: true, sleepScore: score,
        showResult: true, resultTitle: title, resultDesc: desc + extraMsg + '\n\n⚠️ 离线打卡，重连后自动同步', resultScore: score,
        resultOld: oldBal, resultNew: finalBal
      })
    })
  },

  closeResult: function () { this.setData({ showResult: false }); wx.navigateBack() },
  toggleTips: function () { this.setData({ expandTips: !this.data.expandTips }) },

  _pad: function (n) { return n < 10 ? '0' + n : '' + n },
  _r: function (v) { return Math.round(v * 100) / 100 },

  onShareAppMessage: function () {
    return { title: '要睡了吗？别熬夜，是对明天最大的投资', path: '/pages/sleep/index', imageUrl: '/images/share-cover.png' }
  },
  onShareTimeline: function () {
    return { title: '要睡了吗？今天按时睡了，睡后收入 +30', query: '', imageUrl: '/images/share-cover.png' }
  }
})
