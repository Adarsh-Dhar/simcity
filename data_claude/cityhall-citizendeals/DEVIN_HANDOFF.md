# Devin handoff — City Hall tax and Citizen Deals reference data

Target: current SimCity BuildIt recreation. Prepared 2026-11-29.

## Important evidence classification

This pack contains community-reconstructed data and community observations, not an EA-published source-code specification. Do not call it EA-verified or measured from the user's live game. The tax formula is corroborated by a Japanese community wiki last modified 2025-03-28 and old EA Forum player observations. There is one material conflicting tax data point: an EA Forum player with 336,710 population and 99% happiness reported 8,153 Simoleons, while the piecewise model predicts approximately 16,261. Investigate this conflict before claiming exact current-version parity.

## 1. City Hall tax model

Use `city_tax_model.json` as the data source and `city_tax_happiness_brackets.csv` / `city_tax_population_bands.csv` as audit tables.

Published community formula:

```
rate = happinessTaxRate(happinessPercent) / 100
base(pop) =
  (5995 + 1.68 * pop)       when 0 <= pop < 5,000
  (10665 + 0.7465 * pop)   when 5,000 <= pop < 50,000
  (35740 + 0.2432 * pop)   when 50,000 <= pop < 100,000
  (51000 + 0.09 * pop)     when 100,000 <= pop < 500,000
  (84000 + 0.024 * pop)    when pop >= 500,000

dailyTax = base(pop) * rate
```

Happiness to tax-rate lookup:

| Happiness | Rate |
|---|---:|
| 0-9 | 0% |
| 10-19 | 1% |
| 20-29 | 2% |
| 30-39 | 3% |
| 40-49 | 4% |
| 50-59 | 6% |
| 60-69 | 8% |
| 70-79 | 10% |
| 80-89 | 14% |
| 90-100 | 20% |

Collection scope: EA Forum support-answer states City Hall tax is based on Capital City population and happiness and is collected in the Capital City. A community article also says taxes accumulate daily and are collected at City Hall. Do not award ordinary City Hall Simoleon taxes to satellite regions unless target-game captures show that behaviour.

Implementation requirements:

1. Ensure happiness is clamped to 0..100 and population to a non-negative integer.
2. Use the exact piecewise population band. Use `ratePercent / 100`.
3. Keep the internal value unrounded until the final display/collection boundary.
4. Do not invent floor/round/ceil: capture the in-game displayed amount and resolve the 336,710 anomaly.
5. Model the 24-hour collection window as the documented daily interval, but confirm whether accrual is continuously prorated or a fixed daily claim. The data pack deliberately does not prescribe partial-window prorating.
6. Keep this function standalone until the target game capture validates the formula and collection semantics. Then wire the City Hall claim into settlement/claim handling with idempotent `lastTaxCollectedAt` and daily cap/elapsed-time validation.
7. Add tests at every happiness boundary, every population boundary, and just below/at/above each boundary.
8. Add explicit regression test for population 336,710 because sources conflict at this point.

## 2. Citizen Deals

There is no reliable public deterministic reward-generation formula in the researched sources. Specifically, there is no supported universal `itemValue * rewardMultiplier` formula. Do not promote that formula to verified data.

Supported mechanics from community references:

- Deal bubbles can ask for a random quantity of an item in exchange for Simoleons, NeoSimoleons or a region's Regional Simoleons.
- Offers can be bad or good: some intermediate components are poor deals; some finished products can exceed their Global Trade HQ maximum sale value; regional goods are often comparatively profitable.
- Accepting immediately consumes the requested items and credits the offered currency.
- Refusing removes the offer; another appears after a cooldown (exact duration not verified).
- Tapping outside the deal window keeps the offer available.
- A community wiki says citizen deals are inactive during an Epic Project.
- A single 2023 player report gives one example: 5 Tropical Drinks for 453 Wave Simoleons. It is one observation, not a general formula.
- A single Reddit report says regional offers select only items currently held and one offer may be active per region, with another arriving in about 5-10 minutes. Keep these as low-confidence observations pending captures.

Implementation requirements:

1. Keep `rewardMultiplier` explicitly `unverified`; do not use it as an authoritative mechanic.
2. Store captured offers as individual records: item ID, quantity, currency, offered amount, city/region, population, level, date, game version and screenshot path.
3. Use `citizen_deal_capture_template.csv` for in-game captures.
4. Implement the known accept/refuse/keep lifecycle and inventory/currency transaction semantics.
5. Support regional currency offers with the exact currency ID for the region.
6. Keep Simoleon, NeoSimoleon and regional Simoleon offer types distinct.
7. Do not infer offer amount from Trade Depot max price, crafting cost or item sale price.
8. Do not fit a universal formula until a sufficiently large, stratified capture set demonstrates one. Track sample counts by item, currency type, city type and game version.
9. Where the generator needs a placeholder during development, use a clearly named simulation fixture and mark it `approximation`; never store it as measured/verified production data.

## 3. Required updated audit labels

- Tax brackets and piecewise formula: `community_reference`, with a conflict note.
- 24-hour City Hall collection window: `community_reference`, target-version verification still required.
- Deal lifecycle: `community_reference`.
- Regional offer filtering/cooldown: `single_player_observation`.
- Citizen Deal reward-generation formula: `unknown`.
- Any captured deal row: `measured` only when the screenshot/record includes the visible offer and game version.

## 4. Source URLs

- Tax brackets/formula: https://wikiwiki.jp/simcitybuild/%E7%A8%8E%E7%8E%87%E3%81%A8%E5%8F%8E%E5%85%A5
- EA Forum tax discussion and conflicting observation: https://forums.ea.com/discussions/simcity-buildit-en/tax-is-a-percentage-of-what-simcity-buildit/10363910
- Daily collection / Capital City scope: https://forums.ea.com/discussions/simcity-buildit-en/daily-income/10472062
- Citizen Deal behaviour: https://simcity.fandom.com/wiki/Business_deal
- Sell/deal lifecycle guide: https://scbuildit.hubsinfo.net/dealing-in-simcity-buildit/
- Regional currency: https://simcity-buildit.fandom.com/wiki/Regional_Simoleons
- Regional offer example: https://www.reddit.com/r/SCBuildIt/comments/15gellg/

## 5. Before claiming completion

- Resolve the 336,710 population tax discrepancy with current-version capture(s).
- Confirm current tax rounding and exact daily collection semantics.
- Obtain real citizen-deal screenshots across Capital, OMEGA and each region.
- Keep the Citizen Deal reward formula unverified until these records show a repeatable rule.
