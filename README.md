# Shooter Design Expert

**English** | [繁體中文](README_ZH.md) | [简体中文](README_CN.md) | [日本語](README_JP.md) | [한국어](README_KR.md)

> **Note on language availability:** READMEs are provided in five languages. Steering files
> (the domain knowledge) are written in Traditional Chinese with an English summary header at the
> top of each file, so non-Chinese readers can navigate to the right file. The Power responds in
> whatever language the developer uses.

Turn your IDE into an FPS/TPS design consultant. This Power covers hit detection architecture,
weapon stats and TTK, recoil and spread, weapon balance, enemy/bot AI, and shooting feedback —
as **engine-agnostic models and formulas**, not engine API calls.

`kiro-shooter-expert` · Kiro Power · **Knowledge Base** type · no MCP server

---

## Why this exists

Two properties of shooters drive everything in this Power.

**1. Hit detection architecture is a decision you must get right at the start.** The difference
between hitscan and projectile is not visual. It determines leading mechanics, network
synchronisation strategy, and which axes are even available for differentiating weapons. Changing
it later means rewriting the combat core, and it simultaneously invalidates your weapon distance
assumptions, your level's engagement distances, your tuned gunfeel, and your netcode.

**2. TTK is the common metric for all weapon balance, and it is quantised.** `ceil(HP/damage)`
creates cliffs:

```
HP = 100, RPM = 600

damage 34 → ceil(100/34) = 3 shots → TTK = 2 × 0.100 = 0.200 s
damage 33 → ceil(100/33) = 4 shots → TTK = 3 × 0.100 = 0.300 s
```

**One point of damage — 3% — moves TTK by 50%.** Meanwhile 33 → 30 → 28 → 25 changes nothing at
all. Damage's effect on TTK is concentrated entirely on the boundaries; the interior of each band
is flat. So "tuning damage slightly" is not a thing that exists in shooters.

This Power's job is to make those boundaries visible before you commit numbers to a table.

---

## Consultant, not accelerator

This distinction changes the actual responses you get:

| You ask | An accelerator says | This Power says |
|---------|--------------------|-----------------|
| "What damage for the rifle?" | `30` | Asks your HP and target TTK first, then gives the **damage breakpoint list** — which values cross a `ceil` boundary. Points out there is a cliff between 25 and 24 but none between 30 and 28. |
| "How should I tune this recoil?" | A parameter set | Asks whether you want **deterministic recoil** (learnable, high skill ceiling, necessarily scriptable) or **random spread** (fair, but players cannot improve). Explains that the costs differ and you cannot have both. |
| "Does this feel good?" | An opinion | States plainly that **this Power cannot judge gunfeel**, then delivers what is measurable (input-to-feedback latency, required compensation angular velocity) and what requires human playtesting. |

**Success is not "the table is filled in".** Success is that you know which `ceil` boundary each
number sits on, which numbers were derived, and which are still awaiting human calibration.

---

## Features

- **Premise-first consulting** — establishes camera perspective, PvP/PvE, networked or not, input
  method, and HP model before giving numbers, because the same question has different answers under
  different premises
- **Hit detection architecture** — hitscan vs projectile trade-offs and irreversibility, quantified
  lead/drop angles, hitbox design and the "free headshot" area-ratio effect, penetration resolution
  order, projectile determinism requirements
- **Weapon stats and TTK** — the `ceil` cliff, damage breakpoint lists, why DPS is invalid as a
  balance metric, magazine kill-count as a second cliff, burst and shotgun derivations
- **Recoil and spread** — parameterised curves and recovery, required compensation angular velocity,
  spread-to-hit-probability conversion across three distributions, the determinism/randomness
  trade-off and each side's cost
- **Weapon balance** — effective TTK including hit rate, distance bands, dominance and
  differentiation tests, damage-decay step positions, the cost axes TTK does not capture
- **Enemy and bot AI** — perception and reaction parameterisation, aim error models, the player
  counter-window calculation, why enemy HP is the worst difficulty knob
- **Gunfeel decomposition** — four feedback layers, the critical split between feedback that
  displaces the crosshair (gameplay, must enter the balance ledger) and feedback that does not
- **Executable verification** — every `HIGH` formula is implemented and tested; a CLI audits a
  weapon table against the delivery checklists

---

## What makes this different: the maths is executable

Most knowledge bases assert. This one lets you check.

Every formula tagged `HIGH` in the steering files exists as a pure function in
`tools/shooter-math.mjs`, and `tests/` pins **the actual worked examples from the documents**, each
test citing its source section. The test suite is a regression harness for the documentation.

This found two real errors, both in the documents rather than the code:

- `weapon-balance.md` §2.3 labelled a step distance `d_step(5)` while substituting `HP/4`
- `verification-policy.md` §3.2 used `100/(100/3)` as a floating-point `ceil` trap example, but that
  expression evaluates to exactly `3.0` in IEEE 754. The trap is real, but that case does not
  trigger it. A case that does: `150/(150/7)` = `7.000000000000001` → `ceil` = 8.

```bash
npm test           # 100+ tests, zero dependencies
npm run check      # cross-references + templates + tests
```

---

## Installation

**Step 1 — Install the Power**

Open Kiro → left panel → Powers icon → **+** → **Add Custom Power** → select this project's root
directory.

There is no MCP server to configure. This is a pure knowledge Power.

**Step 2 — Install the auto-guidance hook (recommended)**

The hook reminds the AI to activate the Power and load the matching steering file on every request.

```bash
mkdir -p .kiro/hooks
cp hooks/pre-shooter-task.kiro.hook .kiro/hooks/
```

> ⚠️ **Hooks do not fire inside subagents.** If your setup delegates through subagent pipelines,
> Steering-First behaviour relies on the rules in `POWER.md` rather than hook enforcement.

**Step 3 — Verify**

Ask something shooter-specific, e.g. *"HP is 100 and I want a 3-shot kill at 600 RPM — what damage
do I need, and where are the boundaries?"* A correct response shows `ceil(100/3) = 33.34 → 34` and
gives the surrounding breakpoints.

---

## Usage

Describe what you are designing in plain language.

```
"HP is 100. I want an AR that kills in 4 shots with TTK around 0.3 s."
"This DMR feels too strong — check whether it dominates every distance band."
"I raised enemy HP from 100 to 150. What did that do to my weapon table?"
"Design a recoil pattern where players can improve with practice."
"Is my bot difficulty fair at the hardest setting?"
"Check this weapon table before I hand it to engineering."
```

### Auditing a weapon table from the CLI

```bash
npm run audit templates/weapon-tables/pvp-symmetric.json
```

Runs the single-weapon health check (`weapon-stats.md` §7.1), builds the effective-TTK matrix,
then runs the dominance and differentiation tests. Exits non-zero on `error`-level findings.

```bash
# Recompute the whole table for an HP change — the most commonly missed knock-on effect
npm run audit templates/weapon-tables/pvp-symmetric.json -- --hp 110
```

```
── HP change impact (100 → 110) ── weapon-stats.md §5
  SMG   dmg=  20  TTK 0.267 → 0.333    +25%  crossed 5→6 shots
  AR    dmg=  30  TTK 0.300 → 0.300     +0%  no crossing
  DMR   dmg=  50  TTK 0.400 → 0.800   +100%  crossed 2→3 shots
```

**The same +10% HP change nerfs three weapons by +25%, +0%, and +100%.** An HP adjustment is not a
uniform global nerf — it is an operation that reorders which weapons are strong.

---

## Demo: from zero to an audited weapon table

Full walkthrough with copy-pasteable prompts: [`workshop/first-weapon-table.md`](workshop/first-weapon-table.md)

**Phase 1 — Settle the premises.** The Power asks about perspective, PvP/PvE, networking, input
method, and HP model. The networking question comes first because it determines hit detection
architecture, which is the irreversible one.

**Phase 2 — Fix the architecture.** Fill in
[`templates/decision-records/hit-detection-architecture.md`](templates/decision-records/hit-detection-architecture.md)
before writing any numbers.

**Phase 3 — Derive the numbers.** Kill-shot count first, then solve RPM from target TTK, then take
damage from the middle of the band. Not the other way round: damage is continuous and `n` is an
integer, so choosing damage first lets `ceil` make the design decision for you.

**Phase 4 — Audit.** Run `npm run audit`, then work through the human-playtest protocol for
everything the maths cannot reach.

---

## Project structure

```
kiro-shooter-expert/
├── POWER.md                    # Main document for the AI assistant
├── steering/                   # Domain knowledge (10 files, ~3,100 lines)
│   ├── advisory-engagement.md  #   consulting entry point — premises to establish
│   ├── shooter-general.md      #   baseline, design order, formula master table
│   ├── hit-detection.md        #   hitscan vs projectile, hitbox, penetration
│   ├── weapon-stats.md         #   TTK, ceil cliffs, breakpoints, burst, shotgun
│   ├── recoil-and-spread.md    #   recoil model, spread → P(hit), aim assist
│   ├── weapon-balance.md       #   effective TTK, dominance & differentiation tests
│   ├── enemy-and-bot-ai.md     #   perception, difficulty knobs, counter-window
│   ├── gunfeel.md              #   feedback layers, what enters the balance ledger
│   ├── verification-policy.md  #   source hierarchy, sample sizes, playtest list
│   └── language-zh-tw.md       #   language conventions
├── tools/                      # Executable form of every HIGH formula
│   ├── shooter-math.mjs        #   pure functions, engine-agnostic, no deps
│   ├── weapon-table.mjs        #   table-level audits and balance tests
│   ├── audit.mjs               #   CLI
│   ├── check-crossrefs.mjs     #   section reference integrity
│   └── validate-templates.mjs  #   keeps templates loadable by the tooling
├── tests/                      # Pins the documents' worked examples
├── templates/
│   ├── weapon-tables/          #   3 tables, incl. a deliberate failure example
│   ├── recoil-profiles/        #   full parameter sets, 3 curve shapes
│   ├── bot-difficulty/         #   difficulty tiers with counter-window constraints
│   ├── checklists/             #   human playtest protocol
│   └── decision-records/       #   hit detection ADR
├── workshop/                   # Hands-on walkthrough
├── hooks/                      # Auto-activation hook
├── package.json
├── CONTRIBUTING.md
├── CODE_OF_CONDUCT.md
└── LICENSE
```

---

## Capability boundaries

Stated plainly, because the calling agent relays these to users verbatim.

- **Cannot judge gunfeel.** "How does this gun feel", "is this TTK satisfying", "is this recoil
  pattern pleasant" — no specification, formula, or checklist substitutes for a human holding the
  real input device on the target platform. This Power decomposes gunfeel, identifies which
  components affect gameplay (and therefore must enter the balance ledger), and provides the one
  measurable part: input-to-feedback latency.
- **No engine implementation.** No `Physics.Raycast` / `LineTraceByChannel` / `RayCast3D`
  parameters, no Blueprint or C#. Models and formulas are engine-neutral; landing them in a specific
  engine belongs to that engine's accelerator Power, and **the engine's actual behaviour is
  authoritative over anything here**.
- **No multiplayer networking architecture.** Server authority, state sync, prediction and
  reconciliation, lag compensation, time sync, anti-cheat — all `kiro-mmo-netcode-expert`. This
  Power covers only the shooter-specific seam: the cost difference between hitscan and projectile
  under networking, and the trust boundary for hit reporting.
- **Industry benchmarks are always `UNVERIFIED`.** "Typical TTK", "normal rifle DPS", "average
  reaction time", "usual reload time" — these come from training data, are not verified, and drift
  across game generations and player populations. Tagged `UNVERIFIED` and paired with a request to
  calibrate against your own data.
- **Cannot play your game.** Hit-rate statistics, real TTK distributions, whether players can learn
  a recoil pattern, whether bot difficulty is fair — all need real play data. This Power provides
  **measurement methods and sample-size calculations**, not the data. Any "I calculated it so it
  should work" is a hypothesis until humans test it.
- **No level geometry or engagement-distance distributions.** Distance bands must come from your
  level's actual sightline distribution, which is a level design output. Ask `level-designer`.

---

## Troubleshooting

| Problem | Resolution |
|---------|-----------|
| The Power gives a TTK without showing the derivation | It is not following `POWER.md`'s Core Behaviors. Install the hook (Step 2), or ask explicitly: "show `ceil(HP/dmg)` and the `(n-1) × 60/RPM` arithmetic". |
| Told to change damage but the effect was far larger than intended | You crossed a `ceil` boundary. Ask for the breakpoint list for your HP, then use RPM for fine adjustment — it is the continuous axis. |
| Weapon table looked balanced on paper, one weapon dominates in play | Paper TTK assumes every shot hits, which systematically overrates high-spread weapons. Run `npm run audit` for the effective-TTK matrix. |
| Recoil pattern seems to have no effect | Check `t_delay ≥ t_shot`. If recovery runs during a burst it eats the accumulation. Same parameters, wrong delay: 3.5° becomes 0.54°. See `recoil-and-spread.md` §2.4. |
| `npm run check:crossrefs` reports broken references | Sections were renumbered without updating referrers. The output names the file, line, and which sections actually exist. |
| Tests fail after editing a steering file | Intended. A worked example changed. Determine whether the code or the document is wrong — both happen. |

---

## Related

- Upstream project: [kiro-multi-agent-game-studio](https://github.com/hoycdanny/kiro-multi-agent-game-studio)
- Quality/structure reference: [kiro-unity-accelerator](https://github.com/hoycdanny/kiro-unity-accelerator)
- Networking companion Power: `kiro-mmo-netcode-expert`

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). The most important convention: anything tagged `HIGH` must
be covered by a test that cites its source section.

## License

MIT. See [LICENSE](LICENSE).
