/**
 * exchange 云函数 — 积分兑换
 *
 * 核心安全设计：
 * 1. 使用 db.runTransaction() 保证原子性，防止超兑
 * 2. 多层校验：商品存在 → 库存充足 → 余额足够 → 未重复拥有
 * 3. 等比例从 11 个模块扣减积分，永不为负
 * 4. 所有修改在事务中一次性完成
 */
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

// 11 个模块（与前端 constants.js 保持一致）
const MODULE_KEYS = [
  'sleep', 'diet', 'exercise', 'psychology',
  'study', 'creation', 'investment',
  'family', 'friends', 'colleagues', 'defend'
]

/**
 * 等比例扣减：将总扣减额度按各模块 Principal 占比分配
 * 确保每个模块扣减 >= 0，总和 >= cost，余额不出现负数
 */
function proportionalDeduct(user, totalCost) {
  // 第一步：计算各模块当前余额
  const balances = {}
  let totalBalance = 0
  for (const key of MODULE_KEYS) {
    const bal = Math.max(0, Number(user[key + 'Principal']) || 0)
    balances[key] = bal
    totalBalance += bal
  }

  // 保底：如果总余额为 0，不应该走到这里（前面已校验），但防御性处理
  if (totalBalance <= 0) {
    return { success: false, msg: '账户余额为零' }
  }

  // 第二步：按比例分配扣减
  const deductions = {}
  let deductedTotal = 0

  for (const key of MODULE_KEYS) {
    const ratio = balances[key] / totalBalance
    // Math.floor 确保整数扣减，最后一个模块兜底凑整
    const deduct = Math.floor(totalCost * ratio * 100) / 100
    deductions[key] = Math.min(deduct, balances[key]) // 不超过该模块余额
    deductedTotal += deductions[key]
  }

  // 第三步：如果由于取整导致扣减总额不足，从余额最高的模块补扣
  let remaining = Math.round((totalCost - deductedTotal) * 100) / 100
  if (remaining > 0) {
    // 按余额降序排列，从最富的模块补扣
    const sorted = MODULE_KEYS.slice().sort((a, b) => balances[b] - balances[a])
    for (const key of sorted) {
      if (remaining <= 0) break
      const canDeduct = balances[key] - (deductions[key] || 0)
      if (canDeduct > 0) {
        const extra = Math.min(remaining, canDeduct)
        deductions[key] = Math.round(((deductions[key] || 0) + extra) * 100) / 100
        remaining = Math.round((remaining - extra) * 100) / 100
      }
    }
  }

  // 第四步：构建更新后的 Principal
  const updates = {}
  for (const key of MODULE_KEYS) {
    updates[key + 'Principal'] = Math.round(Math.max(0, balances[key] - (deductions[key] || 0)) * 100) / 100
  }

  return { success: true, updates, deductions, balanceAfter: Math.round((totalBalance - totalCost) * 100) / 100 }
}

exports.main = async (event, context) => {
  const { giftId } = event
  const wxContext = cloud.getWXContext()
  const openid = wxContext.OPENID

  if (!openid) {
    return { code: -1, msg: '未获取到用户身份，请重新打开小程序' }
  }
  if (!giftId) {
    return { code: -2, msg: '请选择要兑换的商品' }
  }

  try {
    // ═══════════════ 事务执行 ═══════════════
    const result = await db.runTransaction(async (transaction) => {
      // ── 第 1 层：读取商品 ──
      const giftRes = await transaction.collection('gifts').doc(giftId).get()
      const gift = giftRes.data

      if (!gift || !gift.isActive) {
        throw new Error('商品不存在或已下架')
      }

      // ── 第 2 层：校验库存 ──
      if (gift.stock === 0) {
        throw new Error('「' + gift.name + '」已被兑换完了')
      }
      // stock === -1 表示无限库存

      // ── 第 3 层：读取用户 ──
      const userRes = await transaction.collection('users').doc(openid).get()
      const user = userRes.data

      if (!user) {
        throw new Error('用户数据异常，请重新进入小程序')
      }

      // ── 第 4 层：校验是否已拥有（头像框/皮肤不可重复兑换） ──
      const redeemLog = user.redeemLog || []
      const alreadyOwned = redeemLog.some(r => r.id === giftId)
      if (alreadyOwned && gift.category !== 'unlock') {
        // unlock 类（高级数据分析）理论上也只能换一次，统一拦截
        throw new Error('你已经拥有「' + gift.name + '」了')
      }
      if (alreadyOwned) {
        throw new Error('你已经兑换过「' + gift.name + '」了')
      }

      // ── 第 5 层：校验总积分是否足够 ──
      let totalBalance = 0
      for (const key of MODULE_KEYS) {
        totalBalance += Number(user[key + 'Principal']) || 0
      }
      totalBalance = Math.round(totalBalance * 100) / 100

      if (totalBalance < gift.cost) {
        const diff = Math.round((gift.cost - totalBalance) * 100) / 100
        throw new Error('积分不足！当前可用 ' + totalBalance + '，还需 ' + diff + ' 分')
      }

      // ── 第 6 层：按比例扣减积分 ──
      const deductResult = proportionalDeduct(user, gift.cost)
      if (!deductResult.success) {
        throw new Error(deductResult.msg || '积分扣减失败')
      }

      // ── 第 7 层：更新用户文档（积分 + 兑换记录） ──
      const newRedeemLog = redeemLog.concat([{
        id: giftId,
        name: gift.name,
        icon: gift.icon,
        cost: gift.cost,
        date: new Date().toISOString().slice(0, 10)
      }])

      await transaction.collection('users').doc(openid).update({
        data: {
          ...deductResult.updates,
          redeemLog: newRedeemLog,
          updateTime: Date.now()
        }
      })

      // ── 第 8 层：扣减库存（非无限库存） ──
      if (gift.stock > 0) {
        await transaction.collection('gifts').doc(giftId).update({
          data: { stock: gift.stock - 1 }
        })
      }

      // ── 第 9 层：创建订单记录 ──
      const orderData = {
        _openid: openid,
        giftId: giftId,
        giftName: gift.name,
        giftIcon: gift.icon,
        cost: gift.cost,
        balanceBefore: totalBalance,
        balanceAfter: deductResult.balanceAfter,
        createTime: Date.now()
      }

      const orderRes = await transaction.collection('giftOrders').add({ data: orderData })

      return {
        orderId: orderRes._id,
        giftName: gift.name,
        giftIcon: gift.icon,
        cost: gift.cost,
        balanceAfter: deductResult.balanceAfter,
        newBalances: deductResult.updates
      }
    })

    return {
      code: 0,
      msg: '兑换成功！',
      data: result
    }

  } catch (e) {
    // 事务中 throw 的 Error 会在这里捕获
    console.error('exchange 兑换失败:', e)

    // 区分业务错误和系统错误
    const bizErrors = ['商品不存在', '已被兑换', '积分不足', '库存', '已经拥有', '余额']
    const isBizError = bizErrors.some(kw => e.message && e.message.includes(kw))

    return {
      code: isBizError ? -4 : -5,
      msg: isBizError ? e.message : '系统繁忙，请稍后再试',
      error: e.message
    }
  }
}
