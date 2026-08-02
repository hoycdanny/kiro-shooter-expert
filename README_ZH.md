# 射擊遊戲設計專家

[English](README.md) | **繁體中文** | [简体中文](README_CN.md) | [日本語](README_JP.md) | [한국어](README_KR.md)

把你的 IDE 變成 FPS／TPS 的設計顧問。本 Power 涵蓋命中判定架構、武器數值與 TTK、後座力與擴散、
武器平衡、敵人與 Bot AI、射擊回饋 —— 全部是**引擎中立的模型與公式**，不是引擎 API。

`kiro-shooter-expert` · Kiro Power · **Knowledge Base** 型態 · 無 MCP server

---

## 為什麼需要這個 Power

射擊遊戲有兩個特徵決定了本 Power 的全部內容取向。

**一、命中判定架構是一開始就要定對的決策。** hitscan 與 projectile 的差異不只是視覺，它決定了預瞄
機制、連線同步策略、以及武器差異化的可用維度。後期改動等於重寫戰鬥核心，而且會同時作廢你的武器
距離假設、關卡的交戰距離設計、已調好的手感、以及連線架構。

**二、TTK 是所有武器平衡的共同度量，而它是量化的。** `ceil(HP/傷害)` 造成斷崖：

```
HP = 100、RPM = 600

傷害 34 → ceil(100/34) = 3 發 → TTK = 2 × 0.100 = 0.200 s
傷害 33 → ceil(100/33) = 4 發 → TTK = 3 × 0.100 = 0.300 s
```

**傷害差 1 點（3%），TTK 差 50%。** 而 33 → 30 → 28 → 25 完全沒有變化。傷害對 TTK 的影響完全集中
在邊界上，區間內部是平的。**所以「稍微調一下傷害」在射擊遊戲裡是不存在的概念。**

本 Power 的工作，就是在你把數字填進表格之前，先讓這些邊界可見。

---

## 顧問，不是加速器

這個差別會實際改變你得到的回應：

| 你問 | 加速器會說 | 本 Power 會說 |
|------|-----------|--------------|
| 「步槍傷害設多少？」 | `30` | 先問玩家 HP 與目標 TTK，再給出**傷害臨界點清單** —— 哪些值會跨過 `ceil` 邊界。指出 25 與 24 之間有斷崖，但 30 與 28 之間沒有。 |
| 「這把槍後座力怎麼調？」 | 一組參數 | 先問你要**確定性後座力**（可練習、技巧天花板高、但必然可被腳本補償）還是**隨機擴散**（公平，但玩家無法透過練習進步）。說明兩者代價不同，且不可兼得。 |
| 「這樣手感好嗎？」 | 一個評價 | 明說**本 Power 無法判斷手感好壞**，改為交付可量測的部分（輸入到回饋的延遲、後座力所需補償角速度）與必須真人試玩的部分。 |

**成功標準不是「表格填完了」。** 成功是你知道每個數字踩在哪個 `ceil` 邊界上、哪些數字是推導來的、
哪些還等著真人校準。

---

## 功能

- **前提優先的顧問流程** —— 在給任何數字之前先確認視角、PvP／PvE、是否連線、輸入方式、HP 模型，
  因為同一個問題在不同前提下的答案完全不同
- **命中判定架構** —— hitscan vs projectile 的取捨與不可逆性、可量化的預瞄角與下墜角、hitbox 設計
  與「免費爆頭」的面積比效應、穿透判定順序、projectile 的確定性要求
- **武器數值與 TTK** —— `ceil` 斷崖、傷害臨界點清單、DPS 為何不可作為平衡度量、彈匣擊殺數這第二個
  斷崖、連發與霰彈的推導
- **後座力與擴散** —— 參數化曲線與恢復、所需補償角速度、擴散到命中機率在三種分佈下的換算、
  確定性與隨機性的取捨與各自代價
- **武器平衡** —— 含命中率的有效 TTK、距離帶、支配性與分化檢定、傷害衰減的階梯位置、TTK 之外必須
  入帳的成本軸
- **敵人與 Bot AI** —— 感知與反應的參數化、瞄準誤差模型、玩家反制窗口的計算、敵人 HP 為何是最糟的
  難度旋鈕
- **手感拆解** —— 四層回饋清單，以及最關鍵的區分：會位移準心的回饋（屬玩法，要入平衡帳）與不會的
- **可執行的驗證** —— 每個標 `HIGH` 的公式都有實作與測試；CLI 可對武器表跑完整套交付前檢查

---

## 與一般知識庫的差別：數學是可執行的

多數知識庫只是斷言，這一份可以讓你驗算。

steering 裡每個標 `HIGH` 的公式，在 `tools/shooter-math.mjs` 都有對應的純函式；`tests/` 則**釘住
文件裡的實際數值範例**，每個測試都註明來源章節。這套測試同時是**文件的回歸測試**。

用這個方式抓到兩個真實錯誤，而且兩個都在文件而不在程式：

- `weapon-balance.md` §2.3 把階梯距離標為 `d_step(5)`，但代入的是 `HP/4`
- `verification-policy.md` §3.2 用 `100/(100/3)` 當浮點 `ceil` 陷阱的例子，但該式在 IEEE 754 下
  剛好等於 `3.0`。陷阱真實存在，但那個案例不會觸發。真的會觸發的是 `150/(150/7)` =
  `7.000000000000001` → `ceil` = 8。

```bash
npm test           # 100+ 個測試，零依賴
npm run check      # 交叉引用 + templates + 測試
```

---

## 安裝

**Step 1 — 安裝 Power**

Kiro → 左側面板 → Powers 圖示 → **+** → **Add Custom Power** → 選擇本專案根目錄。

沒有 MCP server 需要設定，這是純知識型 Power。

**Step 2 — 安裝自動導引 hook（建議）**

這個 hook 會在每次請求時提醒 AI 先 activate Power 並載入對應的 steering。

```bash
mkdir -p .kiro/hooks
cp hooks/pre-shooter-task.kiro.hook .kiro/hooks/
```

> ⚠️ **Hooks 在 subagent 不生效。** 若你的流程走 subagent 委派，Steering-First 要靠 `POWER.md` 的
> 行為規範自律，不能依賴 hook 強制。

**Step 3 — 驗證**

問一個射擊遊戲特有的問題，例如：*「HP 100、600 RPM，我要三發擊殺，傷害要設多少？邊界在哪？」*
正確的回應會寫出 `ceil(100/3) = 33.34 → 34` 並給出相鄰的臨界點。

---

## 使用

用自然語言描述你在設計什麼。

```
「HP 是 100，我要一把 4 發擊殺、TTK 約 0.3 秒的步槍」
「這把 DMR 好像太強，幫我檢查它是不是在所有距離帶都最優」
「我把敵人 HP 從 100 調到 150，這對我的武器表做了什麼？」
「設計一組玩家可以靠練習進步的後座力模式」
「我最高難度的 Bot 公平嗎？」
「這張武器表交給工程之前幫我檢查一遍」
```

### 用 CLI 稽核武器表

```bash
npm run audit templates/weapon-tables/pvp-symmetric.json
```

會跑單把武器的體檢（`weapon-stats.md` §7.1）、建立有效 TTK 矩陣，然後跑支配性與分化檢定。
有 `error` 級發現時以非零退出碼結束。

```bash
# HP 有變動時重算全表 —— 這是最常被忽略的連動
npm run audit templates/weapon-tables/pvp-symmetric.json -- --hp 110
```

```
── HP 變動連動（100 → 110）── weapon-stats.md §5
  SMG   dmg=  20 TTK 0.267 → 0.333    +25%  跨界 5→6 發
  AR    dmg=  30 TTK 0.300 → 0.300     +0%  未跨界
  DMR   dmg=  50 TTK 0.400 → 0.800   +100%  跨界 2→3 發
```

**同一個 +10% 的 HP 調整，對三把武器的削弱幅度是 +25%、+0%、+100%。** HP 調整不是均勻的全域
nerf —— 它是一次重排武器強弱順序的操作。

---

## 示範：從零到一張稽核過的武器表

完整流程與可直接貼上的提問：[`workshop/first-weapon-table.md`](workshop/first-weapon-table.md)

**階段一 —— 先定前提。** Power 會問視角、PvP／PvE、是否連線、輸入方式、HP 模型。連線問題排在最前
面，因為它決定命中判定架構，而那是不可逆的那一個。

**階段二 —— 定架構。** 在寫任何數值之前先填完
[`templates/decision-records/hit-detection-architecture.md`](templates/decision-records/hit-detection-architecture.md)。

**階段三 —— 推導數值。** 先定擊殺彈數，再由目標 TTK 反解射速，最後從區間中間取傷害。**不要反過
來**：傷害是連續的而 `n` 是整數，先定傷害等於讓 `ceil` 替你做設計決策。

**階段四 —— 稽核。** 跑 `npm run audit`，然後照真人試玩協定處理數學到不了的部分。

---

## 專案結構

```
kiro-shooter-expert/
├── POWER.md                    # 給 AI 的主文件
├── steering/                   # 領域知識（10 份，約 3,100 行）
│   ├── advisory-engagement.md  #   顧問入口 —— 必問的前提
│   ├── shooter-general.md      #   基準、設計順序、公式總表
│   ├── hit-detection.md        #   hitscan vs projectile、hitbox、穿透
│   ├── weapon-stats.md         #   TTK、ceil 斷崖、臨界點、連發、霰彈
│   ├── recoil-and-spread.md    #   後座力模型、擴散 → P(hit)、瞄準輔助
│   ├── weapon-balance.md       #   有效 TTK、支配性與分化檢定
│   ├── enemy-and-bot-ai.md     #   感知、難度旋鈕、反制窗口
│   ├── gunfeel.md              #   回饋分層、哪些要入平衡帳
│   ├── verification-policy.md  #   來源層級、樣本量、試玩清單
│   └── language-zh-tw.md       #   語言慣例
├── tools/                      # 每個 HIGH 公式的可執行版本
│   ├── shooter-math.mjs        #   純函式、引擎中立、零依賴
│   ├── weapon-table.mjs        #   表層級稽核與平衡檢定
│   ├── audit.mjs               #   CLI
│   ├── check-crossrefs.mjs     #   章節引用完整性
│   └── validate-templates.mjs  #   確保 templates 仍能被工具載入
├── tests/                      # 釘住文件的數值範例
├── templates/
│   ├── weapon-tables/          #   3 張表，含一張刻意的失敗範例
│   ├── recoil-profiles/        #   完整參數組，3 種曲線形態
│   ├── bot-difficulty/         #   難度階層與反制窗口約束
│   ├── checklists/             #   真人試玩協定
│   └── decision-records/       #   命中判定架構決策記錄
├── workshop/                   # 實作教學
├── hooks/                      # 自動啟用 hook
├── package.json
├── CONTRIBUTING.md
├── CODE_OF_CONDUCT.md
└── LICENSE
```

---

## 能力邊界

明確寫出來，因為呼叫端的 agent 會照實轉述給使用者。

- **不判斷手感好壞。** 「這把槍手感如何」「這個 TTK 爽不爽」「這個後座力模式順不順」—— 沒有任何
  規格、公式或檢查清單可以替代真人握著實際輸入裝置在目標平台上試打。本 Power 能做的是拆解手感的
  組成、指出哪些組成會影響玩法（因此要入平衡帳）、以及提供唯一可量測的部分：輸入到回饋的延遲。
- **不做引擎實作。** 不提供 `Physics.Raycast`／`LineTraceByChannel`／`RayCast3D` 的參數寫法，不給
  Blueprint 或 C#。本 Power 給引擎中立的模型與公式；落地到具體引擎交該引擎的 accelerator Power，
  且**引擎的實際行為永遠優先於本 Power 的任何描述**。
- **不涵蓋多人連線架構。** 伺服器權威、狀態同步、客戶端預測與和解、延遲補償、時間同步、防作弊 ——
  全部屬 `kiro-mmo-netcode-expert`。本 Power 只處理射擊遊戲特有的銜接：hitscan 與 projectile 在
  連線下的成本差異，以及命中回報的信任邊界。
- **產業基準值一律 `UNVERIFIED`。** 「常見的 TTK」「一般步槍的 DPS」「玩家平均反應時間」「典型換彈
  時間」—— 這些來自訓練資料、未經查證，且會隨遊戲世代與玩家群變動。本 Power 會標 `UNVERIFIED` 並
  要求用自己的數據校準。
- **不能替你玩遊戲。** 命中率統計、實際 TTK 分佈、玩家是否能學會某個後座力模式、Bot 難度是否公平
  —— 這些都需要真實遊玩資料。本 Power 提供**量測方法與樣本量計算**，不是資料本身。任何「我算過所
  以應該可行」在真人測試前都只是假設。
- **不涵蓋關卡幾何與交戰距離分佈。** 距離帶必須來自關卡的實際視線長度分佈，那是關卡設計的產出。
  問 `level-designer`。

---

## 疑難排解

| 問題 | 處理方式 |
|------|---------|
| Power 給了 TTK 但沒附推導 | 它沒遵守 `POWER.md` 的 Core Behaviors。安裝 hook（Step 2），或明確要求：「把 `ceil(HP/dmg)` 與 `(n-1) × 60/RPM` 的算式寫出來」。 |
| 照建議調了傷害，效果遠大於預期 | 你跨過了 `ceil` 邊界。要求該 HP 下的臨界點清單，然後改用射速做精細調整 —— 它是連續軸。 |
| 武器表紙面上平衡，實戰卻有一把獨大 | 紙面 TTK 假設每發都命中，會系統性高估高擴散武器。跑 `npm run audit` 看有效 TTK 矩陣。 |
| 後座力模式好像沒作用 | 檢查 `t_delay ≥ t_shot`。連發期間若在恢復，會吃掉累積。同一組參數、延遲設錯：3.5° 變成 0.54°。見 `recoil-and-spread.md` §2.4。 |
| `npm run check:crossrefs` 報斷掉的引用 | 章節被重新編號但引用方沒更新。輸出會指出檔案、行號，以及目標檔案實際有哪些章節。 |
| 改了 steering 之後測試失敗 | 這是設計如此。某個數值範例變了。判斷是程式錯還是文件錯 —— 兩者都有可能。 |

---

## 相關

- 上游專案：[kiro-multi-agent-game-studio](https://github.com/hoycdanny/kiro-multi-agent-game-studio)
- 品質與結構參考：[kiro-unity-accelerator](https://github.com/hoycdanny/kiro-unity-accelerator)
- 連線相關的搭配 Power：`kiro-mmo-netcode-expert`

## 貢獻

見 [CONTRIBUTING.md](CONTRIBUTING.md)。最重要的慣例：任何標 `HIGH` 的內容都必須有一個註明來源
章節的測試覆蓋。

## 授權

MIT。見 [LICENSE](LICENSE)。
