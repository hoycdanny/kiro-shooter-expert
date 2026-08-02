# 射击游戏设计专家

[English](README.md) | [繁體中文](README_ZH.md) | **简体中文** | [日本語](README_JP.md) | [한국어](README_KR.md)

把你的 IDE 变成 FPS／TPS 的设计顾问。本 Power 涵盖命中判定架构、武器数值与 TTK、后坐力与散布、
武器平衡、敌人与 Bot AI、射击反馈 —— 全部是**引擎中立的模型与公式**，不是引擎 API。

`kiro-shooter-expert` · Kiro Power · **Knowledge Base** 类型 · 无 MCP server

> **关于语言**：README 提供五种语言。steering 文件（领域知识）以繁体中文撰写，每份文件顶部有英文
> 摘要标头，方便非中文读者定位到正确的文件。Power 会用开发者使用的语言回应。

---

## 为什么需要这个 Power

射击游戏有两个特征决定了本 Power 的全部内容取向。

**一、命中判定架构是一开始就要定对的决策。** hitscan 与 projectile 的差异不只是视觉，它决定了预瞄
机制、联网同步策略、以及武器差异化的可用维度。后期改动等于重写战斗核心，而且会同时作废你的武器
距离假设、关卡的交战距离设计、已调好的手感、以及联网架构。

**二、TTK 是所有武器平衡的共同度量，而它是量化的。** `ceil(HP/伤害)` 造成断崖：

```
HP = 100、RPM = 600

伤害 34 → ceil(100/34) = 3 发 → TTK = 2 × 0.100 = 0.200 s
伤害 33 → ceil(100/33) = 4 发 → TTK = 3 × 0.100 = 0.300 s
```

**伤害差 1 点（3%），TTK 差 50%。** 而 33 → 30 → 28 → 25 完全没有变化。伤害对 TTK 的影响完全集中
在边界上，区间内部是平的。**所以「稍微调一下伤害」在射击游戏里是不存在的概念。**

本 Power 的工作，就是在你把数字填进表格之前，先让这些边界可见。

---

## 顾问，不是加速器

这个差别会实际改变你得到的回应：

| 你问 | 加速器会说 | 本 Power 会说 |
|------|-----------|--------------|
| 「步枪伤害设多少？」 | `30` | 先问玩家 HP 与目标 TTK，再给出**伤害临界点清单** —— 哪些值会跨过 `ceil` 边界。指出 25 与 24 之间有断崖，但 30 与 28 之间没有。 |
| 「这把枪后坐力怎么调？」 | 一组参数 | 先问你要**确定性后坐力**（可练习、技巧天花板高、但必然可被脚本补偿）还是**随机散布**（公平，但玩家无法通过练习进步）。说明两者代价不同，且不可兼得。 |
| 「这样手感好吗？」 | 一个评价 | 明说**本 Power 无法判断手感好坏**，改为交付可测量的部分（输入到反馈的延迟、后坐力所需补偿角速度）与必须真人试玩的部分。 |

**成功标准不是「表格填完了」。** 成功是你知道每个数字踩在哪个 `ceil` 边界上、哪些数字是推导来的、
哪些还等着真人校准。

---

## 功能

- **前提优先的顾问流程** —— 在给任何数字之前先确认视角、PvP／PvE、是否联网、输入方式、HP 模型
- **命中判定架构** —— hitscan vs projectile 的取舍与不可逆性、可量化的预瞄角与下坠角、hitbox 设计
  与「免费爆头」的面积比效应、穿透判定顺序、projectile 的确定性要求
- **武器数值与 TTK** —— `ceil` 断崖、伤害临界点清单、DPS 为何不可作为平衡度量、弹匣击杀数这第二个
  断崖、连发与霰弹的推导
- **后坐力与散布** —— 参数化曲线与恢复、所需补偿角速度、散布到命中概率在三种分布下的换算、
  确定性与随机性的取舍与各自代价
- **武器平衡** —— 含命中率的有效 TTK、距离带、支配性与分化检定、伤害衰减的阶梯位置、TTK 之外必须
  入账的成本轴
- **敌人与 Bot AI** —— 感知与反应的参数化、瞄准误差模型、玩家反制窗口的计算、敌人 HP 为何是最糟的
  难度旋钮
- **手感拆解** —— 四层反馈清单，以及最关键的区分：会位移准心的反馈（属玩法，要入平衡账）与不会的
- **可执行的验证** —— 每个标 `HIGH` 的公式都有实现与测试；CLI 可对武器表跑完整套交付前检查

---

## 与一般知识库的差别：数学是可执行的

多数知识库只是断言，这一份可以让你验算。

steering 里每个标 `HIGH` 的公式，在 `tools/shooter-math.mjs` 都有对应的纯函数；`tests/` 则**钉住
文件里的实际数值范例**，每个测试都注明来源章节。这套测试同时是**文件的回归测试**。

用这个方式抓到两个真实错误，而且两个都在文件而不在程序：

- `weapon-balance.md` §2.3 把阶梯距离标为 `d_step(5)`，但代入的是 `HP/4`
- `verification-policy.md` §3.2 用 `100/(100/3)` 当浮点 `ceil` 陷阱的例子，但该式在 IEEE 754 下
  刚好等于 `3.0`。陷阱真实存在，但那个案例不会触发。真的会触发的是 `150/(150/7)` =
  `7.000000000000001` → `ceil` = 8。

```bash
npm test           # 100+ 个测试，零依赖
npm run check      # 交叉引用 + templates + 测试
```

---

## 安装

**Step 1 — 安装 Power**

Kiro → 左侧面板 → Powers 图标 → **+** → **Add Custom Power** → 选择本项目根目录。

没有 MCP server 需要配置，这是纯知识型 Power。

**Step 2 — 安装自动引导 hook（建议）**

```bash
mkdir -p .kiro/hooks
cp hooks/pre-shooter-task.kiro.hook .kiro/hooks/
```

> ⚠️ **Hooks 在 subagent 不生效。** 若你的流程走 subagent 委派，Steering-First 要靠 `POWER.md` 的
> 行为规范自律，不能依赖 hook 强制。

**Step 3 — 验证**

问一个射击游戏特有的问题，例如：*「HP 100、600 RPM，我要三发击杀，伤害要设多少？边界在哪？」*
正确的回应会写出 `ceil(100/3) = 33.34 → 34` 并给出相邻的临界点。

---

## 使用

用自然语言描述你在设计什么。

```
「HP 是 100，我要一把 4 发击杀、TTK 约 0.3 秒的步枪」
「这把 DMR 好像太强，帮我检查它是不是在所有距离带都最优」
「我把敌人 HP 从 100 调到 150，这对我的武器表做了什么？」
「设计一组玩家可以靠练习进步的后坐力模式」
「我最高难度的 Bot 公平吗？」
「这张武器表交给工程之前帮我检查一遍」
```

### 用 CLI 稽核武器表

```bash
npm run audit templates/weapon-tables/pvp-symmetric.json
```

会跑单把武器的体检（`weapon-stats.md` §7.1）、建立有效 TTK 矩阵，然后跑支配性与分化检定。
有 `error` 级发现时以非零退出码结束。

```bash
# HP 有变动时重算全表 —— 这是最常被忽略的连动
npm run audit templates/weapon-tables/pvp-symmetric.json -- --hp 110
```

```
── HP 变动连动（100 → 110）── weapon-stats.md §5
  SMG   dmg=  20 TTK 0.267 → 0.333    +25%  跨界 5→6 发
  AR    dmg=  30 TTK 0.300 → 0.300     +0%  未跨界
  DMR   dmg=  50 TTK 0.400 → 0.800   +100%  跨界 2→3 发
```

**同一个 +10% 的 HP 调整，对三把武器的削弱幅度是 +25%、+0%、+100%。** HP 调整不是均匀的全局
nerf —— 它是一次重排武器强弱顺序的操作。

---

## 示范：从零到一张稽核过的武器表

完整流程与可直接粘贴的提问：[`workshop/first-weapon-table.md`](workshop/first-weapon-table.md)

**阶段一 —— 先定前提。** Power 会问视角、PvP／PvE、是否联网、输入方式、HP 模型。联网问题排在最前
面，因为它决定命中判定架构，而那是不可逆的那一个。

**阶段二 —— 定架构。** 在写任何数值之前先填完
[`templates/decision-records/hit-detection-architecture.md`](templates/decision-records/hit-detection-architecture.md)。

**阶段三 —— 推导数值。** 先定击杀弹数，再由目标 TTK 反解射速，最后从区间中间取伤害。**不要反过
来**：伤害是连续的而 `n` 是整数，先定伤害等于让 `ceil` 替你做设计决策。

**阶段四 —— 稽核。** 跑 `npm run audit`，然后照真人试玩协定处理数学到不了的部分。

---

## 项目结构

```
kiro-shooter-expert/
├── POWER.md                    # 给 AI 的主文件
├── steering/                   # 领域知识（10 份，约 3,100 行）
│   ├── advisory-engagement.md  #   顾问入口 —— 必问的前提
│   ├── shooter-general.md      #   基准、设计顺序、公式总表
│   ├── hit-detection.md        #   hitscan vs projectile、hitbox、穿透
│   ├── weapon-stats.md         #   TTK、ceil 断崖、临界点、连发、霰弹
│   ├── recoil-and-spread.md    #   后坐力模型、散布 → P(hit)、瞄准辅助
│   ├── weapon-balance.md       #   有效 TTK、支配性与分化检定
│   ├── enemy-and-bot-ai.md     #   感知、难度旋钮、反制窗口
│   ├── gunfeel.md              #   反馈分层、哪些要入平衡账
│   ├── verification-policy.md  #   来源层级、样本量、试玩清单
│   └── language-zh-tw.md       #   语言惯例
├── tools/                      # 每个 HIGH 公式的可执行版本
├── tests/                      # 钉住文件的数值范例
├── templates/                  # 武器表、后坐力档案、Bot 难度、检查清单、决策记录
├── workshop/                   # 实作教学
├── hooks/                      # 自动启用 hook
├── package.json
├── CONTRIBUTING.md
├── CODE_OF_CONDUCT.md
└── LICENSE
```

---

## 能力边界

明确写出来，因为调用端的 agent 会照实转述给使用者。

- **不判断手感好坏。** 没有任何规格、公式或检查清单可以替代真人握着实际输入设备在目标平台上试打。
  本 Power 能做的是拆解手感的组成、指出哪些组成会影响玩法（因此要入平衡账）、以及提供唯一可测量的
  部分：输入到反馈的延迟。
- **不做引擎实现。** 不提供 `Physics.Raycast`／`LineTraceByChannel`／`RayCast3D` 的参数写法。本
  Power 给引擎中立的模型与公式；落地到具体引擎交该引擎的 accelerator Power，且**引擎的实际行为永远
  优先于本 Power 的任何描述**。
- **不涵盖多人联网架构。** 服务器权威、状态同步、客户端预测与和解、延迟补偿、时间同步、反作弊 ——
  全部属 `kiro-mmo-netcode-expert`。本 Power 只处理射击游戏特有的衔接。
- **产业基准值一律 `UNVERIFIED`。** 「常见的 TTK」「一般步枪的 DPS」「玩家平均反应时间」—— 这些来自
  训练数据、未经查证，且会随游戏世代与玩家群变动。
- **不能替你玩游戏。** 命中率统计、实际 TTK 分布、玩家是否能学会某个后坐力模式、Bot 难度是否公平
  —— 本 Power 提供**测量方法与样本量计算**，不是数据本身。
- **不涵盖关卡几何与交战距离分布。** 距离带必须来自关卡的实际视线长度分布，问 `level-designer`。

---

## 疑难排解

| 问题 | 处理方式 |
|------|---------|
| Power 给了 TTK 但没附推导 | 它没遵守 `POWER.md` 的 Core Behaviors。安装 hook（Step 2），或明确要求把算式写出来。 |
| 照建议调了伤害，效果远大于预期 | 你跨过了 `ceil` 边界。要求该 HP 下的临界点清单，然后改用射速做精细调整。 |
| 武器表纸面上平衡，实战却有一把独大 | 纸面 TTK 假设每发都命中，会系统性高估高散布武器。跑 `npm run audit` 看有效 TTK 矩阵。 |
| 后坐力模式好像没作用 | 检查 `t_delay ≥ t_shot`。同一组参数、延迟设错：3.5° 变成 0.54°。见 `recoil-and-spread.md` §2.4。 |
| `npm run check:crossrefs` 报断掉的引用 | 章节被重新编号但引用方没更新。输出会指出文件、行号与实际章节。 |
| 改了 steering 之后测试失败 | 这是设计如此。判断是程序错还是文件错 —— 两者都有可能。 |

---

## 相关

- 上游项目：[kiro-multi-agent-game-studio](https://github.com/hoycdanny/kiro-multi-agent-game-studio)
- 质量与结构参考：[kiro-unity-accelerator](https://github.com/hoycdanny/kiro-unity-accelerator)
- 联网相关的搭配 Power：`kiro-mmo-netcode-expert`

## 贡献

见 [CONTRIBUTING.md](CONTRIBUTING.md)。最重要的惯例：任何标 `HIGH` 的内容都必须有一个注明来源
章节的测试覆盖。

## 授权

MIT。见 [LICENSE](LICENSE)。
