# Contributing

Thanks for considering a contribution. This is a **Knowledge Base Power** — the deliverable is
domain knowledge, not a running application. That changes what "correct" means here, so please
read the conventions below before opening a PR.

繁體中文版在下方（[跳至中文](#貢獻指引繁體中文)）。

---

## What this Power is and is not

| | |
|---|---|
| **Is** | Engine-agnostic models, formulas, and design consequences for FPS/TPS |
| **Is not** | Engine API guidance (Unity/Unreal/Godot/Cocos), netcode implementation, or gunfeel judgement |

If a change would make the content engine-specific, it belongs in the corresponding engine
accelerator Power instead. Keep this repository neutral: formulas, not API calls.

---

## The three rules that matter most

### 1. Every claim carries a confidence level

| Level | Criterion | What you must include |
|-------|-----------|----------------------|
| `HIGH` | Derivable with arithmetic, `ceil`/`floor`, basic trigonometry, or standard statistics | **The formula**, so a reader can re-derive it |
| `MEDIUM` | Widely-used design convention with a clear rationale but no unique answer | The **rationale**, plus **what premise would change it** |
| `UNVERIFIED` | Industry numbers from training data, not verified and subject to change | An explicit `UNVERIFIED` tag and a request that the reader calibrate with their own data |

**Not allowed:** "generally it's around X". That phrasing carries no level and will be consumed as
if it were `MEDIUM` or `HIGH`. Either give the formula or tag it `UNVERIFIED`.

### 2. Anything `HIGH` must be covered by a test

This is the convention that makes this repository different from a document collection.

`tools/shooter-math.mjs` is the executable form of every `HIGH` formula in the steering files, and
`tests/` pins **the actual worked examples from the documents**, with the source section cited in
each test name. So:

- Adding a `HIGH` formula → add it to `tools/shooter-math.mjs` and add a test citing the section
- Changing a worked example in a steering file → update the corresponding test
- A failing test means **either the code or the document is wrong**. Both happen. Check which.

Two real bugs were found this way, and both were in the documents rather than the code:

- `weapon-balance.md` §2.3 labelled a step distance `d_step(5)` while substituting `HP/4`
- `verification-policy.md` §3.2 used `100/(100/3)` as a floating-point `ceil` trap example, but that
  expression evaluates to exactly `3.0` in IEEE 754 and does not trigger the bug

### 3. Anything that could go stale carries a check date

Record it in `verification-policy.md` §7. Engine behaviour, platform latency, industry conventions,
and cross-references to other Powers all expire. Formulas do not.

---

## Cross-references

Steering files reference each other by section number (`` `weapon-stats.md` §2.3 ``). Section
numbers change; references go stale silently and send readers nowhere.

```bash
npm run check:crossrefs            # verify every reference resolves
npm run check:crossrefs -- --verbose   # also print each file's section index
```

If you renumber sections, run this before committing. References to other Powers
(`latency-compensation.md` etc.) cannot be validated locally and are reported separately.

---

## Local checks

No dependencies, no build step. Node 18+ only.

```bash
npm test                  # 100+ tests pinning the documents' worked examples
npm run check:crossrefs   # section reference integrity
npm run check:templates   # templates stay loadable by the tooling
npm run check             # all of the above

npm run audit templates/weapon-tables/pvp-symmetric.json
npm run audit templates/weapon-tables/pvp-symmetric.json -- --hp 110
```

Please run `npm run check` before opening a PR.

---

## Steering file conventions

- **Frontmatter**: `inclusion: auto`
- **English summary header** immediately after the frontmatter, in this form:

  ```
  <!--
  File Purpose / 本檔案用途:
  Two to six lines in English describing what the file covers AND its boundary.
  -->
  ```

  Content is Traditional Chinese; the header exists so non-Chinese readers can navigate to the
  right file. State the boundary, not just the topic.

- **Numbered sections** (`## 1.`, `### 2.3`) so other files can reference them
- **A final "這份指引做不到什麼" section.** Every guide ends by stating its own limits. This is
  load-bearing, not boilerplate — the calling agent relays these limits to the user verbatim.
- **Worked examples over prose.** "Damage 34 to 33 moves kill shots from 3 to 4, so at 600 RPM
  TTK goes 0.200 to 0.300 — a 50% change, not 3%" beats "small damage changes can have large
  effects".

---

## Templates

`templates/` must stay **loadable by the tooling**, not decorative. `npm run check:templates`
enforces:

- Valid JSON
- Weapon tables carry the required fields and survive a full audit run
- **Every spread value declares its distribution.** An unqualified "1.5° spread" is an incomplete
  specification — the same number yields hit rates differing by 3.3x across the three distributions
- Templates named `*failure*` or flagged `isNegativeExample` must actually fail their test, or they
  have lost their demonstration value
- `excludeFromMatrix` requires an `excludeReason`

---

## Scope handoffs

Please do not add content that belongs elsewhere:

| Topic | Belongs to |
|-------|-----------|
| Server authority, prediction, reconciliation, rewind, anti-cheat | `kiro-mmo-netcode-expert` |
| Engine APIs, raycast behaviour, physics determinism guarantees | the engine's accelerator Power |
| Weapon unlocks, monetisation, paid power in PvP | `kiro-economy-balancing-expert` |
| Engagement-distance distributions, cover layout, encounter placement | `level-designer` |
| Playtest execution and usability method | `kiro-usability-expert` |
| Large-scale match simulation and win-rate statistics | `balance-tester` |

---

## What will be rejected

- Industry benchmark numbers presented as design guidance without an `UNVERIFIED` tag
- Any judgement of gunfeel, "how a TTK feels", or whether a recoil pattern is pleasant. This Power
  cannot evaluate those. It can decompose them and say what must be human-tested.
- A `HIGH` claim with no formula shown
- Engine-specific API names or code
- Restating another Power's content from memory instead of citing its file and section

---
---

# 貢獻指引（繁體中文）

## 這個 Power 是什麼、不是什麼

這是 **Knowledge Base Power** —— 交付物是領域知識，不是可執行的應用程式。內容必須**引擎中立**：
給模型與公式，不給引擎 API。會讓內容變成引擎專屬的改動，應該進對應引擎的 accelerator Power。

## 三條最重要的規則

### 一、每個斷言都要標信心等級

| 等級 | 判準 | 必須附上 |
|------|------|---------|
| `HIGH` | 可用四則運算、`ceil`／`floor`、基本三角或標準統計推導 | **算式**，讓讀者能自行驗算 |
| `MEDIUM` | 廣泛採用的設計慣例，理由明確但非唯一解 | **理由** + **什麼前提改了它就會變** |
| `UNVERIFIED` | 來自訓練資料的產業數字，未查證且會變動 | 明確標註，並要求讀者用自己的數據校準 |

**不允許的措辭**：「一般來說大概是 X」。這句話沒有標等級，會被當成 `MEDIUM` 甚至 `HIGH` 使用。

### 二、標 `HIGH` 的東西必須有測試覆蓋

這是本 repo 與一般文件集的差別。

`tools/shooter-math.mjs` 是 steering 裡所有 `HIGH` 公式的可執行版本，`tests/` 則**釘住文件裡的
實際數值範例**，每個測試名稱都註明來源章節。所以：

- 新增 `HIGH` 公式 → 同時加進 `tools/shooter-math.mjs` 並補一個註明章節的測試
- 改動 steering 的數值範例 → 一併更新對應測試
- 測試失敗代表**程式錯了或文件錯了**，兩者都有可能，要先判斷是哪一邊

用這個方式抓到過兩個真實錯誤，而且兩個都在文件而不在程式：

- `weapon-balance.md` §2.3 把階梯距離標為 `d_step(5)`，但代入的是 `HP/4`
- `verification-policy.md` §3.2 用 `100/(100/3)` 當浮點 `ceil` 陷阱的例子，但該式在 IEEE 754 下
  剛好等於 `3.0`，不會觸發那個 bug

### 三、可能過期的斷言都要標查核日期

記錄在 `verification-policy.md` §7。引擎行為、平台延遲、產業慣例、對其他 Power 的引用都會過期；
公式不會。

## 本地檢查

零依賴、無 build step，只需 Node 18+。

```bash
npm test                  # 100+ 個測試，釘住文件的數值範例
npm run check:crossrefs   # 章節引用完整性
npm run check:templates   # 確保 templates 仍能被工具載入
npm run check             # 以上全部

npm run audit templates/weapon-tables/pvp-symmetric.json
npm run audit templates/weapon-tables/pvp-symmetric.json -- --hp 110
```

送 PR 前請跑過 `npm run check`。

## steering 檔案慣例

- frontmatter 用 `inclusion: auto`
- frontmatter 之後緊接**英文 File Purpose 標頭**（內容是繁中，標頭讓非中文讀者能找到對的檔案）。
  標頭要寫出**邊界**，不只寫主題。
- 章節要編號（`## 1.`、`### 2.3`），其他檔案才能引用
- **結尾一定有「這份指引做不到什麼」**。這不是樣板，呼叫端的 agent 會照實轉述給使用者。
- **用試算取代形容**。「傷害 34 降到 33，擊殺彈數從 3 變 4，600 RPM 下 TTK 從 0.200 變 0.300，
  是 50% 而不是 3%」勝過「小幅調整傷害可能有很大影響」。

## templates 慣例

`templates/` 必須**能被工具實際載入**，不是裝飾品。`npm run check:templates` 會強制：

- JSON 語法合法
- 武器表有必要欄位且能跑完整套稽核
- **每個擴散數值都標明分佈型態**。沒標的「擴散 1.5°」是不完整的規格 —— 三種分佈下命中率差 3.3 倍
- 命名含 `failure` 或標了 `isNegativeExample` 的範本必須真的檢定失敗，否則已失去示範價值
- `excludeFromMatrix` 必須附 `excludeReason`

## 範圍轉交

以下主題請不要加進本 repo：伺服器權威／預測／回溯／防作弊歸 `kiro-mmo-netcode-expert`；引擎 API
與物理確定性歸各引擎的 accelerator Power；武器解鎖與付費強度歸 `kiro-economy-balancing-expert`；
交戰距離分佈與掩體佈局歸 `level-designer`；試玩執行歸 `kiro-usability-expert`；大量對戰模擬歸
`balance-tester`。

## 會被退回的內容

- 產業基準數字沒標 `UNVERIFIED` 就當成設計依據
- 任何對手感、TTK 爽度、後座力順手程度的評價 —— 本 Power 無法判斷這些
- 標了 `HIGH` 卻沒附算式
- 引擎專屬的 API 名稱或程式碼
- 憑印象重述其他 Power 的內容，而不是引用其檔名與節號

---

## Security

If you find a security issue, please do not open a public issue. See the repository owner's
preferred private disclosure channel.

## License

Contributions are accepted under the same MIT license as the project. See [LICENSE](LICENSE).
