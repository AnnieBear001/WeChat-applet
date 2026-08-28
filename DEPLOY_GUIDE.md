# GAN 商城云开发 部署指南

## 一、前置条件

1. 微信开发者工具版本 ≥ 1.06.xxx（支持云开发）
2. 小程序已开通云开发（小程序管理后台 → 开发 → 云开发 → 开通）
3. 已创建云环境（记录环境 ID，如 `gan-xxxxx`）

## 二、部署步骤

### 第 1 步：填入环境 ID

打开 `app.js` 第 17 行，将 `'YOUR-ENV-ID'` 替换为你的云环境 ID：

```js
var ENV_ID = 'gan-xxxxx' // ← 你的环境 ID
```

### 第 2 步：创建数据库集合

微信开发者工具 → 云开发控制台 → 数据库 → 添加集合：

| 集合名称 | 用途 |
|----------|------|
| `users` | 用户数据 |
| `gifts` | 商品列表 |
| `giftOrders` | 兑换订单 |

### 第 3 步：设置集合权限

点击每个集合 → 权限设置：

| 集合 | 读权限 | 写权限 |
|------|--------|--------|
| `users` | 仅创建者可读 | 仅创建者可写 |
| `gifts` | **所有用户可读** | **仅管理员可写** |
| `giftOrders` | 仅创建者可读 | 仅创建者可写 |

> ⚠️ `gifts` 必须设为"仅管理员可写"，防止用户从前端添加 0 积分商品！

### 第 4 步：导入商品数据

云开发控制台 → 数据库 → `gifts` → 添加记录（逐条添加）：

```json
{ "_id":"frame_gold",    "name":"金色皇冠头像框", "icon":"👑", "cost":3000, "category":"frame",   "stock":-1, "order":1, "isActive":true }
{ "_id":"frame_white",   "name":"纯白极简头像框", "icon":"○",  "cost":1500, "category":"frame",   "stock":-1, "order":2, "isActive":true }
{ "_id":"frame_candy",   "name":"糖果色头像框",   "icon":"🍬", "cost":2000, "category":"frame",   "stock":-1, "order":3, "isActive":true }
{ "_id":"skin_star",     "name":"星空背景皮肤",   "icon":"🌌", "cost":5000, "category":"skin",    "stock":-1, "order":4, "isActive":true }
{ "_id":"skin_journal",  "name":"手账背景皮肤",   "icon":"📖", "cost":4000, "category":"skin",    "stock":-1, "order":5, "isActive":true }
{ "_id":"skin_gradient", "name":"渐变极简皮肤",   "icon":"🌈", "cost":3500, "category":"skin",    "stock":-1, "order":6, "isActive":true }
{ "_id":"unlock_data",   "name":"高级数据分析",   "icon":"📊", "cost":6000, "category":"unlock",  "stock":-1, "order":7, "isActive":true }
```

> 💡 可用云开发控制台的"导入"功能，选 JSON 格式批量导入。

### 第 5 步：上传云函数

在微信开发者工具中，右键点击 `cloudfunctions/` 下的每个云函数文件夹：
- `login` → 上传并部署：云端安装依赖
- `checkin` → 上传并部署：云端安装依赖
- `exchange` → 上传并部署：云端安装依赖
- `settleInterest` → 上传并部署：云端安装依赖

> 每个云函数右键选「上传并部署：云端安装依赖」（不要选「本地安装」）

### 第 6 步：配置定时触发器

云开发控制台 → 云函数 → `settleInterest` → 触发器：
- 确认已存在名为 `dailySettle` 的定时触发器
- cron 表达式：`0 5 0 * * * *`（每天凌晨 00:05 执行）

### 第 7 步：编译测试

1. 微信开发者工具 → 编译
2. 检查控制台输出：`[cloud] 云环境初始化完成` / `[GAN] 云登录成功`
3. 检查云数据库 `users` 集合：应出现一个新文档（`_id` = openid）

## 三、测试流程

| 测试项 | 操作 | 预期结果 |
|--------|------|----------|
| 静默登录 | 打开小程序 | 无弹窗，控制台输出 openid |
| 用户创建 | 首次打开 | `users` 表新增文档 |
| 商品列表 | 进入商城页 | 显示 7 个商品 |
| 积分显示 | 商城页顶部 | 显示可用总积分 |
| 积分不足 | 点击 6000 分商品 | 弹窗提示还差多少分 |
| 兑换成功 | 积分充足时兑换 | 弹出成功弹窗，积分扣减 |
| 兑换记录 | 进入兑换记录页 | 显示历史兑换 |
| 已拥有 | 再次兑换同一商品 | 提示"已拥有" |
| 云订单 | 兑换成功后查云数据库 | `giftOrders` 新增记录 |
| 余额扣减 | 兑换成功后查 `users` | 11 模块 Principal 等比例扣减 |

## 四、文件结构总览

```
开干吧少女小程序/
├── app.js                          ← 云初始化 + 静默登录
├── app.json                        ← 添加 "cloud": true
├── cloudfunctions/
│   ├── login/
│   │   ├── index.js                ← 自动获取 openid，建用户
│   │   └── package.json
│   ├── checkin/
│   │   ├── index.js                ← 通用打卡（幂等校验）
│   │   └── package.json
│   ├── exchange/
│   │   ├── index.js                ← 兑换事务（防超兑）
│   │   └── package.json
│   └── settleInterest/
│       ├── index.js                ← 每日复利结算
│       ├── package.json
│       └── config.json             ← 定时触发器配置
├── utils/
│   ├── cloud.js                    ← 【新】云数据层
│   ├── storage.js                  ← 保留兼容
│   ├── constants.js
│   └── compound.js
└── pages/
    ├── shop/
    │   ├── index.js                ← 【重写】云兑换商城
    │   ├── index.wxml              ← 【重写】加载态+已拥有
    │   └── index.wxss              ← 【重写】新增样式
    ├── redeem/
    │   ├── index.js                ← 【重写】从云读订单
    │   └── index.wxml              ← 【重写】加载态
    ├── index/
    │   └── index.js                ← 【改造】云数据源
    └── health/
        └── sleep.js                ← 【改造示例】云打卡模式
```

## 五、迁移指南：其他页面如何改造

以 `pages/health/diet.js` 为例，分 3 步：

**第 1 步：引入 cloudUtil**
```diff
  var storage = require('../../utils/storage')
+ var cloudUtil = require('../../utils/cloud')
```

**第 2 步：onShow 加后台同步**
```diff
  onShow: function () {
    var app = getApp(); if (app && app.checkDailySettlement) app.checkDailySettlement()
    this.refresh()
+   var that = this
+   cloudUtil.syncFromCloud().then(function () { that.refresh() })
  },
```

**第 3 步：refresh 改数据源**
```diff
  refresh: function () {
-   var D = storage.getData()
+   var D = cloudUtil.getUserData()
```

**第 4 步：打卡改云函数** (参考 `sleep.js` 的 `onCheckIn` 方法)

完成后按模块逐个迁移即可，不影响已有功能。

## 六、安全说明

| 安全点 | 实现方式 |
|--------|----------|
| 积分不可篡改 | 所有写操作走云函数，前端无法直接写云数据库 |
| 防超兑 | `exchange` 云函数使用 `db.runTransaction()` 事务 |
| 库存保护 | 事务中同时校验余额+库存，任一失败则回滚 |
| 重复兑换 | 检查 `redeemLog` 去重 |
| 商品保护 | `gifts` 仅管理员可写，用户无法添加/修改商品 |
| 身份验证 | `cloud.getWXContext().OPENID` 服务端获取，前端不可伪造 |
| 零授权 | 不调用 `wx.getUserInfo`，不弹任何授权窗 |

## 七、常见问题

**Q: 打开小程序没反应？**
A: 检查 `app.js` 的 `ENV_ID` 是否正确；检查云开发控制台是否已开通。

**Q: 商城显示"加载商品中..."一直转？**
A: 检查 `gifts` 集合权限是否为"所有用户可读"；检查是否已导入商品数据。

**Q: 兑换报错"未获取到用户身份"？**
A: 检查 `login` 云函数是否已上传并部署成功。

**Q: 已有本地数据会丢失吗？**
A: 不会。首次云登录后，用户数据仍保留在本地 `userData` 中。云数据库会创建新文档（初始值），后续打卡会同步到云端。建议在后续迭代中添加本地→云端数据迁移工具。
