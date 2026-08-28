/**
 * GAN 商城 — 积分兑换（云开发版）
 *
 * 流程：
 * 1. onLoad: 从云数据库拉取商品列表 + 用户数据
 * 2. 浏览: 游客可自由浏览商品（无需登录）
 * 3. 兑换: 点击兑换 → 云函数 exchange 事务校验 → 成功/失败
 *
 * 安全保证：
 * - 积分/库存校验全部在云函数 exchange 中完成
 * - 前端只做展示和确认，无法篡改任何数据
 * - 使用 db.runTransaction() 防止超兑
 */
var cloudUtil = require('../../utils/cloud')
var storage = require('../../utils/storage')
var skin = require('../../utils/skin')

// 硬编码商品列表 — 作为云端加载失败时的 fallback
var DEFAULT_ITEMS = [
  { _id: 'frame_gold',    name: '金色皇冠头像框', icon: '👑', cost: 3000, category: 'frame' },
  { _id: 'frame_white',   name: '纯白极简头像框', icon: '○',  cost: 1500, category: 'frame' },
  { _id: 'frame_candy',   name: '糖果色头像框',   icon: '🍬', cost: 2000, category: 'frame' },
  { _id: 'skin_star',     name: '星空背景皮肤',   icon: '🌌', cost: 5000, category: 'skin' },
  { _id: 'skin_journal',  name: '手账背景皮肤',   icon: '📖', cost: 4000, category: 'skin' },
  { _id: 'skin_gradient', name: '渐变极简皮肤',   icon: '🌈', cost: 3500, category: 'skin' },
  { _id: 'unlock_data',   name: '高级数据分析',   icon: '📊', cost: 6000, category: 'unlock' }
]

var MODULE_KEYS = [
  'sleep','diet','exercise','psychology',
  'study','creation','investment',
  'family','friends','colleagues','defend'
]

Page({
  data: {
    // 商品
    items: [],
    loading: true,

    // 用户积分
    totalAvailable: 0,
    ownedIds: [],

    // 弹窗状态
    showConfirm: false,   // 确认兑换
    confirmItem: null,
    showSuccess: false,   // 兑换成功
    successItem: null,
    showFail: false,      // 兑换失败
    failMsg: ''
  },

  onLoad: function () {
    this.loadData()
  },

  onShow: function () {
    skin.applyToPage(this);
    // 每次显示时刷新积分（可能在其他页面打了卡）
    this.refreshPoints()
  },

  /**
   * 初始加载：从云端拉取商品 + 用户数据
   */
  loadData: function () {
    var that = this
    this.setData({ loading: true })

    // 先立即显示本地缓存数据（无闪烁）
    this.refreshPoints()

    // 并行从云端拉取商品和用户数据
    Promise.all([
      cloudUtil.getGiftList(),
      cloudUtil.syncFromCloud()
    ]).then(function (results) {
      var gifts = results[0]
      var userData = results[1]

      // 如果云端商品为空，使用默认列表
      if (!gifts || gifts.length === 0) {
        gifts = DEFAULT_ITEMS
      }

      // 计算已拥有（过滤无效条目，防止旧缓存脏数据）
      var redeemLog = userData ? (userData.redeemLog || []) : []
      var ownedIds = []
      for (var ri = 0; ri < redeemLog.length; ri++) {
        var rid = redeemLog[ri].id
        if (rid && typeof rid === 'string') ownedIds.push(rid)
      }
      console.log('[shop] redeemLog条目:', redeemLog.length, '有效ownedIds:', ownedIds)

      // 计算总积分
      var total = 0
      for (var i = 0; i < MODULE_KEYS.length; i++) {
        total += Number(userData[MODULE_KEYS[i] + 'Principal']) || 0
      }

      // 已拥有排到末尾
      var sorted = gifts.slice().sort(function (a, b) {
        var ao = ownedIds.indexOf(a._id || a.id) !== -1 ? 1 : 0
        var bo = ownedIds.indexOf(b._id || b.id) !== -1 ? 1 : 0
        return ao - bo
      })

      that.setData({
        items: sorted,
        ownedIds: ownedIds,
        totalAvailable: that._r(total),
        loading: false
      })
    }).catch(function () {
      // 网络失败 → 使用默认商品 + 本地数据
      var D = cloudUtil.getUserData()
      var redeemLog = D.redeemLog || []
      var ownedIds = []
      for (var ri = 0; ri < redeemLog.length; ri++) {
        var rid = redeemLog[ri].id
        if (rid && typeof rid === 'string') ownedIds.push(rid)
      }

      var total = 0
      for (var i = 0; i < MODULE_KEYS.length; i++) {
        total += Number(D[MODULE_KEYS[i] + 'Principal']) || 0
      }

      var sorted = DEFAULT_ITEMS.slice().sort(function (a, b) {
        var ao = ownedIds.indexOf(a._id) !== -1 ? 1 : 0
        var bo = ownedIds.indexOf(b._id) !== -1 ? 1 : 0
        return ao - bo
      })

      that.setData({
        items: sorted,
        ownedIds: ownedIds,
        totalAvailable: that._r(total),
        loading: false
      })
    })
  },

  /**
   * 刷新积分（不重新拉商品列表）
   */
  refreshPoints: function () {
    var D = cloudUtil.getUserData()
    var redeemLog = D.redeemLog || []
    var ownedIds = []
    for (var ri = 0; ri < redeemLog.length; ri++) {
      var rid = redeemLog[ri].id
      if (rid && typeof rid === 'string') ownedIds.push(rid)
    }

    var total = 0
    for (var i = 0; i < MODULE_KEYS.length; i++) {
      total += Number(D[MODULE_KEYS[i] + 'Principal']) || 0
    }

    this.setData({
      totalAvailable: this._r(total),
      ownedIds: ownedIds
    })
  },

  // ═══════════════ 点击商品 ═══════════════
  onTap: function (e) {
    var item = e.currentTarget.dataset.item
    if (!item) return

    var itemId = item._id || item.id

    // 检查是否已拥有
    if (this.data.ownedIds.indexOf(itemId) !== -1) {
      wx.showToast({ title: '已拥有', icon: 'none' })
      return
    }

    // 检查积分是否足够
    if (this.data.totalAvailable < item.cost) {
      var shortage = this._r(item.cost - this.data.totalAvailable)
      this.setData({
        showFail: true,
        failMsg: '当前可用积分：' + this._r(this.data.totalAvailable) +
                 '\n还差 ' + shortage + ' 分\n继续打卡积累吧 💪'
      })
      return
    }

    // 弹出确认弹窗
    this.setData({
      showConfirm: true,
      confirmItem: item
    })
  },

  // ═══════════════ 确认兑换（走云函数） ═══════════════
  confirm: function () {
    var item = this.data.confirmItem
    if (!item) return

    var itemId = item._id || item.id
    var that = this

    // 关闭确认弹窗
    this.setData({ showConfirm: false })

    // 调用云函数 exchange（事务保证）
    cloudUtil.doExchange({ giftId: itemId }).then(function (res) {
      if (res.code === 0) {
        // ══ 兑换成功 → 自动装备 ══
        that._autoEquip(itemId)

        // 弹出成功弹窗
        that.setData({
          showSuccess: true,
          successItem: {
            icon: item.icon,
            name: item.name,
            cost: item.cost
          }
        })

        // 刷新页面数据
        setTimeout(function () {
          that.refreshPoints()
        }, 300)
      } else {
        // 业务失败（积分不足、已拥有等）
        that.setData({
          showFail: true,
          failMsg: res.msg || '兑换失败，请重试'
        })
      }
    }).catch(function (err) {
      console.error('兑换异常:', err)
      // 网络异常
      wx.showToast({ title: '网络异常，请稍后重试', icon: 'none' })
    })
  },

  /**
   * 自动装备：头像框/皮肤兑换后立即生效，无需用户再点"使用"
   */
  _autoEquip: function (giftId) {
    if (!giftId) return
    var fields = {}

    // 头像框自动装备
    if (giftId.indexOf('frame_') === 0) {
      fields.equippedFrame = giftId
    }
    // 皮肤自动装备
    if (giftId.indexOf('skin_') === 0) {
      fields.equippedSkin = giftId
      // 通知全局皮肤切换
      var app = getApp()
      if (app && app.applySkin) app.applySkin(giftId)
    }

    // 持久化（写本地 + 递增版本号 + 异步同步云）
    cloudUtil.saveFields(fields)
  },

  // ═══════════════ 关闭弹窗 ═══════════════
  closeConfirm: function () {
    this.setData({ showConfirm: false, confirmItem: null })
  },
  closeSuccess: function () {
    this.setData({ showSuccess: false, successItem: null })
  },
  closeFail: function () {
    this.setData({ showFail: false, failMsg: '' })
  },

  // ═══════════════ 下拉刷新 ═══════════════
  onPullDownRefresh: function () {
    var that = this
    cloudUtil.syncFromCloud().then(function () {
      that.loadData()
      wx.stopPullDownRefresh()
    }).catch(function () {
      that.loadData()
      wx.stopPullDownRefresh()
    })
  },

  _r: function (v) { return Math.round(v * 100) / 100 },

  onShareAppMessage: function () {
    return {
      title: 'GAN商城 — 兑换专属虚拟礼品',
      path: 'pages/shop/index',
      imageUrl: '/images/share-cover.png'
    }
  },
  onShareTimeline: function () {
    return {
      title: 'GAN商城 — 兑换专属虚拟礼品',
      query: '',
      imageUrl: '/images/share-cover.png'
    }
  }
})
