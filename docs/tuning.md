# Tuning values

All invented design values live in `lib/game/tuning.ts`. It imports nothing, so `config.ts`, `port.ts` and `cityWars.ts` can import (and re-export) it without cycles. `lib/game/tuning.test.ts` guards every default below; change both together.

## Regions
| Value | Meaning | Default |
|---|---|---|
| `FIRST_REGION_CAPITAL_LEVEL` | Capital level that unlocks the first region | 25 |
| `REGION_POPULATION_MILESTONES` | Total population needed to found a region | forest 0 (first region, unlocked by Capital level), desert 15000, industrial 250000, tundra 1000000, island 10000000. Ladder order: forest, desert, industrial, tundra, island. `tech` is retired from the ladder (no new foundings) but existing `tech` cities still resolve. |

## Port (`PORT`)
| Value | Meaning | Default |
|---|---|---|
| `minCrates` / `maxCrates` | Crates per arriving ship | 6 / 12 |
| `shipDurationMs` | How long a ship waits before departing | 4 h |
| `baseMaxQty`, `levelsPerQty`, `maxQtyCap` | Max crate quantity = min(cap, base + floor(level / levelsPerQty)) | 3, 10, 12 |
| `rewardMultiplier` | Crate reward = reference price x quantity x this | 1.5 |
| `bonusFraction` | Full-load bonus as a fraction of crate rewards | 0.25 |
| `arrivalWaitMs` | Wait between a departure and the next arrival | 1 h |
| `skipBaseCost` | City Cash base cost to skip the wait | 1 |
| `skipCostPerHour` | City Cash per started hour of remaining wait | 1 |

## Streetcars (`STREETCARS`)
| Value | Meaning | Default |
|---|---|---|
| `stopBuildingId`, `trackBuildingId` | Building ids of stop and track | `streetcar_stop`, `streetcar_track` |
| `demandReductionFactor` | Road demand multiplier for served residential zones | 0.7 |
| `serviceRadius` | Max tiles from zone to nearest stop | 12 |
| `speedTilesPerSecond` | Streetcar speed | 1.5 |

## Mayor's Pass
| Value | Meaning | Default |
|---|---|---|
| `MAYORS_PASS.tiers` | Tiers per track | 48 |
| `MAYORS_PASS.seasonMs` | Season length | 30 days |
| `MAYORS_PASS.price` | City Cash price (simulated) | premium 100, premium_plus 250 |
| `MAYORS_PASS_THRESHOLDS` (`config.ts`) | Explicit cumulative points per tier | 5,000 at tier 1, 799,870 at tier 48 |

## City Wars (`CITY_WARS_CONFIG`)
| Value | Meaning | Default |
|---|---|---|
| `maxMemberDifference` | Max member-count gap between matched clubs | 5 |
| `roundDurationMs` | Round length | 24 h |
| `matchmakingPeriodMs` | Matchmaking window | 15 min |
| `minMembers` | Min members to enter matchmaking | 2 |
| `participationReward` / `winnerReward` | Simoleons for taking part / winning | 200 / 500 |
| `maxRetries`, `retryIntervalMs` | Reward grant retries and spacing | 3, 10 s |
| `defenceReductionPercent` | Share of attack points removed by active defence | 50 |
| `repairCostPerDamagePoint` | Simoleons per damage point repaired | 10 |
| `maxBuildingDamage` | Damage cap per building | 100 |
| `monsterHealth` | Monster hit points | 1000 |
| `monsterAttackIntervalMs` | Time between monster strikes | 10 min |
| `monsterMaxStrikesPerSweep` | Strike cap per sweep | 3 |
| `monsterStrikeDamage` | Damage per strike | 15 |
| `monsterVictoryPool` | Simoleons shared among contributors on defeat | 1000 |

### `ATTACK_ACTIONS`
| Id | Kind | Cost | Points | Cooldown | Hits | Damage | Duration | Monster dmg |
|---|---|---|---|---|---|---|---|---|
| graffiti | attack | 200 simoleons | 10 | 1 min | 1 | 10 | - | - |
| wrecking_crew | attack | 1000 simoleons | 40 | 5 min | 2 | 25 | - | - |
| air_strike | attack | 3 City Cash | 120 | 15 min | 3 | 40 | - | - |
| shield_wall | defence | 500 simoleons | 15 | 10 min | - | - | 1 h | 100 |

### `DISASTER_CARDS`
| Id | Points | Duration | Production x | Income x |
|---|---|---|---|---|
| blackout | 50 | 1 h | 0.5 | 1 |
| recession | 50 | 1 h | 1 | 0.5 |
| earthquake | 100 | 2 h | 0.5 | 0.5 |

Hot spot bonuses are per-building catalog data in `config.ts` (`sb("hot_spots", ...)`), not separate tunables, and stay there.
