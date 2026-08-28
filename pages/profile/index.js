/**
 * 个人中心 — v2.0 云开发版
 *
 * 新增能力：
 * - 头像自设：点击头像 → 系统相册选图（合规，不调微信头像接口）
 * - 昵称自设：点击昵称 → 键盘输入
 * - 头像框渲染：兑换后点击"使用"，头像外围出现边框/皇冠效果
 * - 背景皮肤：兑换后点击"使用"，全局背景切换
 * - 数据全部存云数据库，换设备不丢
 */
var cloudUtil = require('../../utils/cloud')
var storage = require('../../utils/storage')
var skin = require('../../utils/skin')
var C = require('../../utils/constants')
var ACH = C.ACHIEVEMENTS
var MODULES = C.MODULES

// 头像框配置：id → CSS 渲染参数
var FRAME_STYLES = {
  frame_gold:    { name: '金色皇冠头像框', css: 'frame-gold',    badge: '👑' },
  frame_white:   { name: '纯白极简头像框', css: 'frame-white',   badge: '' },
  frame_candy:   { name: '糖果色头像框',   css: 'frame-candy',   badge: '🍬' }
}

Page({
  data: {
    // 头像 & 昵称
    avatarUrl: '',
    nickName: '',
    avatarFrameId: '',       // 当前装备的头像框 ID
    avatarFrameCss: '',      // CSS class
    frameBadge: '',          // 角标 emoji
    avatarSkin: '',          // 当前装备的皮肤 ID

    // 状态
    editingNickname: false,  // 是否正在编辑昵称
    showFramePicker: false,  // 头像框选择器
    ownedFrames: [],         // 已拥有的头像框
    showSkinPicker: false,   // 皮肤选择器
    ownedSkins: [],          // 已拥有的皮肤

    // 资产
    totalPrincipal: 6000,
    streakDays: 0,
    longestStreak: 0,
    protection: 1,

    // 成就
    achievements: [],
    allAchievements: ACH,
    rankingHidden: false,

    // 彩蛋
    gTapCount: 0,
    showEasterEgg: false,
    gMeanings: [
      { w: 'Girl',  d: '你是独一无二的成长少女' },
      { w: 'Go',    d: '你正在即刻出发，持续前行' },
      { w: 'Gain',  d: '你终将积累复利，收获新生' }
    ],

    // 重置
    showResetConfirm: false,
    showResetDone: false
  },

  onLoad: function () { this.refresh() },

  onShow: function () {
    skin.applyToPage(this);
    // 云迁移：先即时渲染，再后台同步
    this.refresh()
    var that = this
    cloudUtil.syncFromCloud().then(function () { that.refresh() })
  },

  refresh: function () {
    var D = cloudUtil.getUserData()
    var today = storage.getToday()

    // ── 总资产 ──
    var total = 0
    for (var i = 0; i < MODULES.length; i++) {
      total += Number(D[MODULES[i].key + 'Principal']) || 0
    }

    // ── 已拥有的头像框 ──
    var redeemLog = D.redeemLog || []
    var ownedFrames = []
    var ownedSkins = []
    for (var r = 0; r < redeemLog.length; r++) {
      var item = redeemLog[r]
      if (item.id && FRAME_STYLES[item.id]) {
        ownedFrames.push({ id: item.id, name: item.name, icon: item.icon })
      }
      if (item.id && item.id.indexOf('skin_') === 0) {
        ownedSkins.push({ id: item.id, name: item.name, icon: item.icon })
      }
    }

    // ── 当前装备的头像框 ──
    var frameId = D.equippedFrame || ''
    var frameCfg = FRAME_STYLES[frameId] || {}

    // ── 头像 & 昵称 ──
    // 优先读云/本地存储的自设值
    var avatar = D.profileAvatar || ''
    var nickname = D.profileNickname || ''

    this.setData({
      avatarUrl: avatar,
      nickName: nickname,
      avatarFrameId: frameId,
      avatarFrameCss: frameCfg.css || '',
      frameBadge: frameCfg.badge || '',
      avatarSkin: D.equippedSkin || '',
      ownedFrames: ownedFrames,
      ownedSkins: ownedSkins,
      totalPrincipal: this._r(total),
      streakDays: Number(D.streakDays) || 0,
      longestStreak: Number(D.longestStreak) || 0,
      protection: D.streakProtection !== undefined ? Number(D.streakProtection) : 1,
      achievements: D.achievements || [],
      rankingHidden: !!D.rankingHidden
    })
  },

  // ═══════════════ 头像设置 ═══════════════
  /**
   * 点击头像 → 从系统相册选图
   */
  onAvatarTap: function () {
    this._chooseAvatar()
  },

  _chooseAvatar: function () {
    var that = this
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      sizeType: ['compressed'],
      success: function (res) {
        var tempFilePath = res.tempFiles[0].tempFilePath

        // 显示加载
        wx.showLoading({ title: '上传中...', mask: true })

        // 上传到云存储（持久化，换设备不丢）
        var timestamp = Date.now()
        var cloudPath = 'avatars/' + cloudUtil.getOpenId() + '_' + timestamp + '.jpg'

        wx.cloud.uploadFile({
          cloudPath: cloudPath,
          filePath: tempFilePath
        }).then(function (uploadRes) {
          // 获取永久链接
          return wx.cloud.getTempFileURL({
            fileList: [uploadRes.fileID]
          })
        }).then(function (urlRes) {
          var permanentUrl = urlRes.fileList[0].tempFileURL

          // 保存到云数据库
          that._saveProfile({ profileAvatar: permanentUrl, profileAvatarFileID: cloudPath })
          that.setData({ avatarUrl: permanentUrl })
          wx.hideLoading()
          wx.showToast({ title: '头像设置成功', icon: 'success' })
        }).catch(function (err) {
          wx.hideLoading()
          console.error('头像上传失败:', err)

          // 降级：保存本地临时路径（不持久，但能用）
          that._saveProfile({ profileAvatar: tempFilePath })
          that.setData({ avatarUrl: tempFilePath })
          wx.showToast({ title: '已设置（本地）', icon: 'none' })
        })
      }
    })
  },

  // ═══════════════ 昵称设置 ═══════════════
  onNicknameTap: function () {
    var that = this
    this.setData({ editingNickname: true })
  },

  onNicknameInput: function (e) {
    this.setData({ nickName: e.detail.value })
  },

  onNicknameBlur: function (e) {
    var newName = (e.detail.value || '').trim()
    if (newName) {
      this._saveProfile({ profileNickname: newName })
    }
    this.setData({ editingNickname: false })
  },

  onNicknameConfirm: function (e) {
    var newName = (e.detail.value || '').trim()
    if (newName) {
      this._saveProfile({ profileNickname: newName })
      wx.showToast({ title: '昵称已保存', icon: 'success' })
    }
    this.setData({ editingNickname: false })
  },

  // ═══════════════ 头像框 ═══════════════
  /**
   * 点击头像框角标 → 弹出切换面板
   */
  onFrameBadgeTap: function (e) {
    if (this.data.ownedFrames.length === 0) {
      wx.showToast({ title: '还没有头像框，去商城兑换吧', icon: 'none' })
      return
    }
    this.setData({ showFramePicker: true })
  },

  closeFramePicker: function () {
    this.setData({ showFramePicker: false })
  },

  /**
   * 选择并装备头像框
   */
  selectFrame: function (e) {
    var frameId = e.currentTarget.dataset.id
    var frameCfg = FRAME_STYLES[frameId] || {}

    if (frameId === this.data.avatarFrameId) {
      // 点击当前已装备的 → 卸下
      frameId = ''
      frameCfg = {}
    }

    this.setData({
      avatarFrameId: frameId,
      avatarFrameCss: frameCfg.css || '',
      frameBadge: frameCfg.badge || '',
      showFramePicker: false
    })

    this._saveProfile({ equippedFrame: frameId })
    var msg = frameId ? '已装备「' + frameCfg.name + '」' : '已卸下头像框'
    wx.showToast({ title: msg, icon: 'success' })
  },

  // ═══════════════ 背景皮肤 ═══════════════
  onSkinBadgeTap: function () {
    if (this.data.ownedSkins.length === 0) {
      wx.showToast({ title: '还没有皮肤，去商城兑换吧', icon: 'none' })
      return
    }
    this.setData({ showSkinPicker: true })
  },

  closeSkinPicker: function () {
    this.setData({ showSkinPicker: false })
  },

  selectSkin: function (e) {
    var skinId = e.currentTarget.dataset.id

    if (skinId === this.data.avatarSkin) {
      // 卸下当前皮肤
      skinId = ''
    }

    this.setData({ avatarSkin: skinId, showSkinPicker: false })
    this._saveProfile({ equippedSkin: skinId })

    // 通知全局皮肤切换
    var app = getApp()
    if (app && app.applySkin) {
      app.applySkin(skinId)
    }

    var skinNames = {
      skin_star: '星空背景皮肤',
      skin_journal: '手账背景皮肤',
      skin_gradient: '渐变极简皮肤'
    }
    var msg = skinId ? '已应用「' + (skinNames[skinId] || '皮肤') + '」' : '已恢复默认皮肤'
    wx.showToast({ title: msg, icon: 'success' })
  },

  // ═══════════════ 保存用户资料 ═══════════════
  // 统一走 cloudUtil.saveFields：写本地缓存 + 递增版本号 + 异步同步云端
  _saveProfile: function (fields) {
    cloudUtil.saveFields(fields)
  },

  // ═══════════════ 通用逻辑 ═══════════════
  onGetUserInfo: function () {
    // 保留兼容旧按钮，但不再使用
    wx.showToast({ title: '请点击头像和昵称自行设置', icon: 'none' })
  },

  toggleHidden: function (e) {
    var v = e.detail ? e.detail.value : !this.data.rankingHidden
    cloudUtil.saveFields({ rankingHidden: v })
    this.setData({ rankingHidden: v })
  },

  onAchTap: function (e) {
    var a = e.currentTarget.dataset.ach
    var unlocked = this.data.achievements.indexOf(a.id) !== -1
    wx.showToast({
      title: unlocked ? '已解锁：' + a.name + ' (+' + a.reward + ')' : '未解锁 · 连续达标 ' + a.days + ' 天',
      icon: 'none',
      duration: 2000
    })
  },

  goShop:       function () { wx.navigateTo({ url: '/pages/shop/index' }) },
  goRedeem:     function () { wx.navigateTo({ url: '/pages/redeem/index' }) },
  goAnalytics:  function () { wx.navigateTo({ url: '/pages/analytics/index' }) },
  goLeaderboard: function () { wx.navigateTo({ url: '/pages/leaderboard/index' }) },
  goAbout:      function () { wx.navigateTo({ url: '/pages/about/index' }) },
  goHistory:    function () { wx.navigateTo({ url: '/pages/history/index' }) },

  // ═══════════════ 彩蛋 ═══════════════
  onGTap: function () {
    var c = this.data.gTapCount + 1
    if (c >= 3) { this.setData({ gTapCount: 0, showEasterEgg: true }); return }
    this.setData({ gTapCount: c })
    var that = this
    clearTimeout(this._gt)
    this._gt = setTimeout(function () { that.setData({ gTapCount: 0 }) }, 2000)
  },
  closeEgg: function () { this.setData({ showEasterEgg: false }) },

  // ═══════════════ 重置 ═══════════════
  onResetTap:    function () { this.setData({ showResetConfirm: true }) },
  cancelReset:   function () { this.setData({ showResetConfirm: false }) },
  confirmReset:  function () {
    var that = this
    wx.showLoading({ title: '重置中...', mask: true })

    var app = getApp()
    if (app && app.resetAllData) {
      // 等待云端也重置完成再弹窗
      var result = app.resetAllData()
      if (result && typeof result.then === 'function') {
        result.then(function () {
          wx.hideLoading()
          that.setData({ showResetConfirm: false, showResetDone: true })
          that.refresh()
        }).catch(function () {
          wx.hideLoading()
          that.setData({ showResetConfirm: false, showResetDone: true })
          that.refresh()
        })
      } else {
        wx.hideLoading()
        that.setData({ showResetConfirm: false, showResetDone: true })
        that.refresh()
      }
    } else {
      wx.hideLoading()
      that.setData({ showResetConfirm: false, showResetDone: true })
      that.refresh()
    }
  },
  closeResetDone: function () {
    this.setData({ showResetDone: false })
    wx.reLaunch({ url: '/pages/index/index' })
  },

  _r: function (v) { return Math.round(v * 100) / 100 },

  onShareAppMessage: function () {
    return { title: 'GAN — 我的成长账户', path: '/pages/profile/index', imageUrl: '/images/share-cover.png' }
  },
  onShareTimeline: function () {
    return { title: 'GAN — 我的成长账户', query: '', imageUrl: '/images/share-cover.png' }
  }
})
