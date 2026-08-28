/**
 * utils/cloud.js — 云数据层 v2.1
 *
 * 核心职责：
 * 1. 云环境初始化 + 静默登录（无授权弹窗）
 * 2. 本地缓存 → 即时渲染（无闪烁）
 * 3. 版本号驱动的双向同步（updateTime 比对，不用时间窗口）
 * 4. 所有写操作走 saveFields，确保 updateTime 递增
 */
var storage = require('./storage')

// ═══════════════ 模块状态 ═══════════════
var _openid = ''
var _envId = ''
var _initialized = false
var _userDataCache = null

// ═══════════════ 公共 API ═══════════════

function initCloud(envId) {
  if (_initialized) return
  _envId = envId
  if (!wx.cloud) {
    console.error('[cloud] 请在 app.json 中设置 "cloud": true')
    return
  }
  wx.cloud.init({ env: envId, traceUser: true })
  _initialized = true
  console.log('[cloud] 云环境初始化完成: ' + envId)
}

/**
 * 版本号比对：决定用云端还是本地数据
 * 规则：updateTime 大的胜出；相等则优先用本地
 * @returns {Object} { winner: 'cloud'|'local', data: 胜出的数据 }
 */
function _compareVersions(localData, cloudData) {
  var localVer = (localData && localData.updateTime) ? Number(localData.updateTime) : 0
  var cloudVer = (cloudData && cloudData.updateTime) ? Number(cloudData.updateTime) : 0

  if (cloudVer > localVer) {
    console.log('[cloud] 版本比对：云端更新 cloud=' + cloudVer + ' > local=' + localVer)
    return { winner: 'cloud', data: cloudData }
  }
  if (localVer > cloudVer) {
    console.log('[cloud] 版本比对：本地更新 local=' + localVer + ' > cloud=' + cloudVer)
    return { winner: 'local', data: localData }
  }
  console.log('[cloud] 版本比对：一致 ver=' + localVer)
  return { winner: 'equal', data: localData }
}

function login() {
  return new Promise(function (resolve, reject) {
    if (!_initialized) {
      return reject(new Error('请先调用 initCloud'))
    }

    // 先读本地数据用于版本比对
    var localData = getUserData()

    wx.cloud.callFunction({
      name: 'login',
      data: {}
    }).then(function (res) {
      var result = res.result
      if (result.code === 0 && result.data) {
        var cloudData = result.data
        var cmp = _compareVersions(localData, cloudData)

        if (cmp.winner === 'local') {
          // 本地更新 → 使用本地，并推送云端
          console.log('[cloud] 登录：本地数据更新，推送云端')
          _openid = cloudData._id || cloudData._openid
          _userDataCache = localData
          try { wx.setStorageSync('cloudUserData', localData) } catch (e) {}
          _pushToCloud(localData)
          resolve({ code: 0, data: localData, isNew: result.isNew, localIsNewer: true })
        } else {
          // 云端更新或相等 → 使用云端
          _openid = cloudData._id
          _userDataCache = cloudData
          try {
            wx.setStorageSync('cloudUserData', cloudData)
            wx.setStorageSync('userData', cloudData)
          } catch (e) {}
          console.log('[cloud] 登录成功, openid=' + _openid + ', isNew=' + result.isNew)
          resolve(result)
        }
      } else {
        resolve(result)
      }
    }).catch(function (err) {
      console.error('[cloud] 登录失败:', err)
      try {
        var cached = wx.getStorageSync('cloudUserData')
        if (cached) {
          _userDataCache = cached
          _openid = cached._id
          console.log('[cloud] 使用本地缓存（离线模式）')
          resolve({ code: 0, data: cached, isNew: false, offline: true })
        } else {
          reject(err)
        }
      } catch (e) { reject(err) }
    })
  })
}

function getUserData() {
  if (_userDataCache) return _userDataCache
  try {
    var cached = wx.getStorageSync('cloudUserData')
    if (cached) { _userDataCache = cached; return cached }
  } catch (e) {}
  return storage.getData()
}

function syncFromCloud() {
  return new Promise(function (resolve) {
    if (!_openid || !_initialized) return resolve(getUserData())

    var localData = getUserData()

    var db = wx.cloud.database()
    db.collection('users').doc(_openid).get()
      .then(function (res) {
        if (res.data) {
          var cloudData = res.data
          var cmp = _compareVersions(localData, cloudData)

          if (cmp.winner === 'local') {
            // 本地更新 → 推送云端，保持本地
            _userDataCache = localData
            try {
              wx.setStorageSync('cloudUserData', localData)
              wx.setStorageSync('userData', localData)
            } catch (e) {}
            _pushToCloud(localData)
            resolve(localData)
          } else if (cmp.winner === 'cloud') {
            // 云端更新 → 覆盖本地
            _userDataCache = cloudData
            try {
              wx.setStorageSync('cloudUserData', cloudData)
              wx.setStorageSync('userData', cloudData)
            } catch (e) {}
            resolve(cloudData)
          } else {
            // 版本一致，保持本地（本地可能有内存中的最新修改）
            resolve(localData)
          }
        } else { resolve(getUserData()) }
      })
      .catch(function () { resolve(getUserData()) })
  })
}

/**
 * 推送完整本地数据到云端（版本冲突时使用）
 */
function _pushToCloud(data) {
  try {
    var db = getDB()
    var oid = getOpenId()
    if (db && oid && data) {
      // 确保 updateTime 是最新的
      var toPush = {}
      for (var k in data) {
        if (data.hasOwnProperty(k) && k !== '_id' && k !== '_openid') {
          toPush[k] = data[k]
        }
      }
      toPush.updateTime = Date.now()
      db.collection('users').doc(oid).update({ data: toPush }).then(function () {
        console.log('[cloud] 推送云端成功')
      }).catch(function (err) {
        console.warn('[cloud] 推送云端失败:', err)
      })
    }
  } catch (e) {
    console.warn('[cloud] 推送云端异常:', e)
  }
}

function doCheckin(params) {
  return new Promise(function (resolve, reject) {
    wx.cloud.callFunction({
      name: 'checkin',
      data: {
        module: params.module,
        score: params.score,
        date: params.date || storage.getToday(),
        logEntry: params.logEntry,
        extraFields: params.extraFields
      }
    }).then(function (res) {
      var result = res.result
      if (result.code === 0 && result.data && result.data.userData) {
        var cloudData = result.data.userData
        var localData = getUserData()
        var cmp = _compareVersions(localData, cloudData)
        if (cmp.winner === 'cloud') {
          _userDataCache = cloudData
          try {
            wx.setStorageSync('cloudUserData', cloudData)
            wx.setStorageSync('userData', cloudData)
          } catch (e) {}
        }
      }
      resolve(result)
    }).catch(function (err) {
      console.error('[cloud] checkin 失败:', err)
      reject(err)
    })
  })
}

function doExchange(params) {
  return new Promise(function (resolve, reject) {
    wx.showLoading({ title: '兑换中...', mask: true })
    wx.cloud.callFunction({
      name: 'exchange',
      data: { giftId: params.giftId }
    }).then(function (res) {
      wx.hideLoading()
      var result = res.result
      if (result.code === 0 && result.data) {
        if (result.data.newBalances) {
          var cached = getUserData()
          for (var k in result.data.newBalances) {
            if (result.data.newBalances.hasOwnProperty(k)) cached[k] = result.data.newBalances[k]
          }
          if (result.data.giftId) {
            var log = cached.redeemLog || []
            log.push({
              id: result.data.giftId || params.giftId,
              name: result.data.giftName,
              icon: result.data.giftIcon,
              cost: result.data.cost,
              date: storage.getToday()
            })
            cached.redeemLog = log
          }
          cached.updateTime = Date.now()
          _userDataCache = cached
          try {
            wx.setStorageSync('cloudUserData', cached)
            wx.setStorageSync('userData', cached)
          } catch (e) {}
        }
      }
      resolve(result)
    }).catch(function (err) {
      wx.hideLoading()
      console.error('[cloud] exchange 失败:', err)
      reject(err)
    })
  })
}

function getGiftList() {
  return new Promise(function (resolve) {
    if (!_initialized) return resolve([])
    wx.cloud.database().collection('gifts')
      .where({ isActive: true }).orderBy('order', 'asc').get()
      .then(function (res) { resolve(res.data || []) })
      .catch(function () { resolve([]) })
  })
}

function getOrderList() {
  return new Promise(function (resolve) {
    if (!_initialized || !_openid) return resolve([])
    wx.cloud.database().collection('giftOrders')
      .orderBy('createTime', 'desc').limit(50).get()
      .then(function (res) { resolve(res.data || []) })
      .catch(function () { resolve([]) })
  })
}

/**
 * 保存字段 — 写本地 + 异步同步云端
 * 每次调用自动递增 updateTime，确保本地版本始终最新
 * @param {Object} updates - 要更新的字段（合并到当前数据）
 * @returns {Object} 更新后的完整数据
 */
function saveFields(updates) {
  var data = getUserData()
  for (var k in updates) {
    if (updates.hasOwnProperty(k)) data[k] = updates[k]
  }
  // ★ 每次写入递增版本号
  data.updateTime = Date.now()
  _userDataCache = data
  try {
    wx.setStorageSync('userData', data)
    wx.setStorageSync('cloudUserData', data)
  } catch (e) {}

  // 异步同步到云数据库（带上版本号）
  try {
    var db = getDB()
    var oid = getOpenId()
    if (db && oid) {
      var cloudUpdates = {}
      for (var uk in updates) {
        if (updates.hasOwnProperty(uk)) cloudUpdates[uk] = updates[uk]
      }
      cloudUpdates.updateTime = data.updateTime
      db.collection('users').doc(oid).update({ data: cloudUpdates }).catch(function () {})
    }
  } catch (e) {}

  return data
}

/**
 * 仅写本地，不同步云端（用于高频操作或批量操作中的中间步骤）
 * 调用者负责后续调用 saveFields 或 pushToCloud 同步
 */
function saveLocalOnly(updates) {
  var data = getUserData()
  for (var k in updates) {
    if (updates.hasOwnProperty(k)) data[k] = updates[k]
  }
  data.updateTime = Date.now()
  _userDataCache = data
  try {
    wx.setStorageSync('userData', data)
    wx.setStorageSync('cloudUserData', data)
  } catch (e) {}
  return data
}

/**
 * 推送显式指定的字段到云端（用于 app.js 中的批量结算等场景）
 * @param {Object} updates - 要推送到云端的字段
 */
function pushToCloud(updates) {
  if (!updates) return
  // 确保 updateTime 在推送数据中
  if (!updates.updateTime) {
    updates.updateTime = Date.now()
    // 同时更新本地
    var data = getUserData()
    data.updateTime = updates.updateTime
    _userDataCache = data
    try {
      wx.setStorageSync('userData', data)
      wx.setStorageSync('cloudUserData', data)
    } catch (e) {}
  }
  try {
    var db = getDB()
    var oid = getOpenId()
    if (db && oid) {
      db.collection('users').doc(oid).update({ data: updates }).catch(function () {})
    }
  } catch (e) {}
}

function getOpenId() { return _openid }
function getDB() { return _initialized ? wx.cloud.database() : null }

module.exports = {
  initCloud: initCloud,
  login: login,
  getUserData: getUserData,
  saveFields: saveFields,
  saveLocalOnly: saveLocalOnly,
  pushToCloud: pushToCloud,
  syncFromCloud: syncFromCloud,
  doCheckin: doCheckin,
  doExchange: doExchange,
  getGiftList: getGiftList,
  getOrderList: getOrderList,
  getOpenId: getOpenId,
  getDB: getDB
}
