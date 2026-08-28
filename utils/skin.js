/**
 * utils/skin.js — 全局背景皮肤工具
 *
 * 皮肤 ID（如 skin_star）→ CSS class（skin-star）
 * 页面在 onShow 时调用 applyToPage(this)，从当前 equippedSkin 恢复皮肤 class，
 * 与 app.js 的 applySkin（用户主动切换皮肤时即时生效）保持同一套命名规则。
 */
var cloudUtil = require('./cloud')

function getSkinClass(skinId) {
  if (!skinId) return ''
  var parts = String(skinId).split('_')
  if (parts.length >= 2) return 'skin-' + parts.slice(1).join('-')
  return ''
}

function currentClass() {
  var D = cloudUtil.getUserData()
  return getSkinClass(D.equippedSkin || '')
}

function applyToPage(page) {
  if (page && page.setData) {
    page.setData({ appSkinClass: currentClass() })
  }
}

module.exports = { getSkinClass: getSkinClass, currentClass: currentClass, applyToPage: applyToPage }
