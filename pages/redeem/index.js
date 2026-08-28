/**
 * 兑换记录页 — v2.0 云开发版
 * 从云数据库 giftOrders + 用户 redeemLog 读取兑换记录
 * 头像框/皮肤类商品可点击「使用」→ 跳转个人中心装备
 */
var cloudUtil = require('../../utils/cloud')
var storage = require('../../utils/storage')
var skin = require('../../utils/skin')

// 可装备商品判断
function isEquippable(id) {
  return id && (id.indexOf('frame_') === 0 || id.indexOf('skin_') === 0)
}

Page({
  data: {
    logs: [],
    loading: true,
    source: 'local'
  },

  onShow: function () {
    skin.applyToPage(this);
    this.loadOrders()
  },

  loadOrders: function () {
    var that = this

    // 1. 先显示本地记录（即时）
    var userData = cloudUtil.getUserData()
    var localLog = (userData.redeemLog || []).slice().reverse()
    var equippedFrame = userData.equippedFrame || ''
    var equippedSkin = userData.equippedSkin || ''

    // 标记当前装备状态
    localLog = localLog.map(function (item) {
      return {
        id: item.date + '_' + item.id,
        giftId: item.id || '',
        name: item.name,
        icon: item.icon,
        cost: item.cost,
        date: item.date,
        equippable: isEquippable(item.id),
        equipped: (item.id === equippedFrame || item.id === equippedSkin)
      }
    })

    if (localLog.length > 0) {
      that.setData({ logs: localLog, loading: false, source: 'local' })
    }

    // 2. 后台从云读取
    cloudUtil.getOrderList().then(function (orders) {
      if (orders && orders.length > 0) {
        var formatted = orders.map(function (o) {
          return {
            id: o._id,
            giftId: o.giftId,
            name: o.giftName,
            icon: o.giftIcon,
            cost: o.cost,
            date: o.createTime ? new Date(o.createTime).toISOString().slice(0, 10) : '',
            balanceBefore: o.balanceBefore,
            balanceAfter: o.balanceAfter,
            equippable: isEquippable(o.giftId),
            equipped: (o.giftId === equippedFrame || o.giftId === equippedSkin),
            source: 'cloud'
          }
        })
        that.setData({ logs: formatted, loading: false, source: 'cloud' })
      } else {
        that.setData({ loading: false })
      }
    }).catch(function () {
      that.setData({ loading: false })
    })
  },

  /**
   * 装备/使用 头像框或皮肤
   */
  onEquip: function (e) {
    var giftId = e.currentTarget.dataset.giftId
    if (!giftId) return

    // 如果是头像框
    if (giftId.indexOf('frame_') === 0) {
      var D = cloudUtil.getUserData()
      var currentFrame = D.equippedFrame || ''

      // 切换：如果已装备则卸下
      var newFrameId = (giftId === currentFrame) ? '' : giftId

      // 保存（写本地 + 递增版本号 + 异步同步云）
      cloudUtil.saveFields({ equippedFrame: newFrameId })

      wx.showToast({
        title: newFrameId ? '头像框已生效！去首页查看' : '已卸下头像框',
        icon: 'success'
      })

      // 刷新列表
      this.loadOrders()
    }

    // 如果是皮肤
    if (giftId.indexOf('skin_') === 0) {
      var D2 = cloudUtil.getUserData()
      var currentSkin = D2.equippedSkin || ''
      var newSkinId = (giftId === currentSkin) ? '' : giftId

      cloudUtil.saveFields({ equippedSkin: newSkinId })

      // 通知全局皮肤切换
      var app = getApp()
      if (app && app.applySkin) {
        app.applySkin(newSkinId)
      }

      wx.showToast({
        title: newSkinId ? '皮肤已应用！' : '已恢复默认皮肤',
        icon: 'success'
      })
      this.loadOrders()
    }
  },

  onPullDownRefresh: function () {
    var that = this
    cloudUtil.syncFromCloud().then(function () {
      that.loadOrders()
      wx.stopPullDownRefresh()
    }).catch(function () {
      that.loadOrders()
      wx.stopPullDownRefresh()
    })
  },

  onShareAppMessage: function () {
    return { title: '我的兑换记录 — GAN', path: 'pages/redeem/index', imageUrl: '/images/share-cover.png' }
  },
  onShareTimeline: function () {
    return { title: '我的兑换记录 — GAN', query: '', imageUrl: '/images/share-cover.png' }
  }
})
