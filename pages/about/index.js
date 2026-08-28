var skin = require('../../utils/skin')

Page({
  onShow: function () { skin.applyToPage(this) },
  data: {
    letters: [
      { l: 'G', items: [{ w: 'Girl', d: '你是少女本人，这个项目为你而生，专属女性成长体系' },{ w: 'Go', d: '你正在出发，即刻行动是打破内耗的第一要义' },{ w: 'Gain', d: '你会得到复利，所有坚持都会被时间回报、积累沉淀' }] },
      { l: 'A', items: [{ w: 'Action', d: '落地行动、拒绝废话，以实干代替焦虑' },{ w: 'Alive', d: '活出生命力，摆脱麻木内耗，持续鲜活成长' },{ w: 'Account', d: '专属人生复利账户，记录每一份成长积累' }] },
      { l: 'N', items: [{ w: 'New', d: '迭代蜕变，成为全新的自己' },{ w: 'Now', d: '成长从不等待，改变就在当下' },{ w: 'NeverEnd', d: '成长永不止步，复利持续循环' }] }
    ]
  }
})