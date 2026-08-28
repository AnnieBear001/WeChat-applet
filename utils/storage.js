/**
 * 本地存储工具 — 同步读写 + 兜底
 */
var KEY = 'userData'

function getData() {
  try { var d = wx.getStorageSync(KEY); if (d && typeof d === 'object') return d } catch (e) {}
  return {}
}

function setData(data) {
  try { wx.setStorageSync(KEY, data); return true } catch (e) { return false }
}

function getField(k, fb) {
  var d = getData(); return (d[k] !== undefined) ? d[k] : fb
}

function setField(k, v) {
  var d = getData(); d[k] = v; return setData(d)
}

function updateFields(updates) {
  var d = getData()
  for (var k in updates) { if (updates.hasOwnProperty(k)) d[k] = updates[k] }
  return setData(d)
}

function getToday() {
  var d = new Date()
  var m = String(d.getMonth() + 1), day = String(d.getDate())
  if (m.length === 1) m = '0' + m; if (day.length === 1) day = '0' + day
  return d.getFullYear() + '-' + m + '-' + day
}

function getWeekKey() {
  var d = new Date(), start = new Date(d.getFullYear(), 0, 1)
  var days = Math.floor((d - start) / 86400000)
  return d.getFullYear() + '-W' + String(Math.ceil((days + start.getDay() + 1) / 7))
}

module.exports = { getData: getData, setData: setData, getField: getField, setField: setField, updateFields: updateFields, getToday: getToday, getWeekKey: getWeekKey }
