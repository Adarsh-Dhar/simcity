# Devin correction: resident sale price is not a static item attribute

Baseline: `simcity-main (8).zip`; reference date: 2026-11-29.

## Decision

Do **not** invent resident sale prices. The current `ITEM_SALE_PRICES` plus `CRAFTING.salesPerResidentPerHour` and `customerRadius` implement a continuous radius-based shop-to-resident sales simulator. That is not the documented SimCity BuildIt economy. The supplied EA beginner guide says factory/commercial outputs are collected into City Storage and identifies selling routes as Trade Depot, Global Trade HQ purchases, citizen deal bubbles and cargo shipments. HubsInfo describes the city deal bubbles as offers which the player accepts or refuses.

There is no fixed published per-item `residentSalePricePerUnit` table for the 89 commercial products. Citizen deal offers are per-offer records: item, quantity, currency and total amount. Community descriptions say offers can be unattractive or sometimes exceed a Trade Depot maximum; regional offers may use regional currency. This means a single static unit price per product is incorrect.

## Required code changes

1. Remove `ITEM_SALE_PRICES` as a resident-sales price table from `lib/game/config.ts`. Do not populate it with Trade Depot max prices.
2. Remove `CRAFTING.salesBatchUnits`, `CRAFTING.salesPerResidentPerHour` and `CRAFTING.customerRadius` from the runtime simulation.
3. Remove or retire `craftSalePrice()`, `settleCraftSales()` and the resident-radius sale accrual logic in `lib/game/engine.ts`. Keep migration code for old `salesCarry` state, but do not continue granting recurring income from it.
4. Commercial production must complete into a ready/collectable output on the shop. When collected, items go into City Storage, subject to capacity.
5. Implement a distinct City Citizen Deal offer loop. Each generated offer is a persisted instance with `itemId`, `quantity`, `currency`, `offeredAmount`, `status`, timestamps, and an optional regional currency ID. The player can accept, decline, or leave it for later. Accepting atomically removes the offered quantity and credits the exact offered amount. Declining does not change inventory or currency. Prevent duplicate accept/decline actions with transaction/idempotency protection.
6. Do not hardcode a per-item price formula until the offer generation formula is measured. Capture multiple offers for each item/region, at known app version, including item, quantity, currency and total offered amount. Store the captured offer total, not a fabricated universal unit price. If the algorithm is not established, mark generation as unverified and keep generated test fixtures isolated from production parity data.
7. Keep `maxTradeDepotPricePerUnit` in its own field. The seller chooses a Trade Depot listing price; the maximum is a ceiling, not a guaranteed sale price. Keep default listing price, maximum listing price, citizen deal offer amount and shipment rewards as separate concepts.
8. Do not describe commercial goods as purely trade-only: they are collected into City Storage and also consumed by building upgrades, tasks, shipments and other game systems.
9. Keep OMEGA items separate: EA says OMEGA items cannot be sold in the Trade Depot or NeoMall, and are sold to neighboring Mayors via OMEGA advisor bubbles.
10. Add data validation asserting every commercial recipe output has `residentSalePricePerUnit = null` or no such field, and that no runtime function adds automatic recurring revenue from nearby residents.

## Data file

`resident_sale_price_policy.csv` has all 89 commercial recipe outputs. The resident sale price is intentionally blank because it is not a fixed source-defined field. The existing Trade Depot maximum is retained separately where supplied. Rows inherit any uncertainty/conflict status from the original supply pack.

## Evidence

- EA beginner guide: factories and commercial buildings produce items which are collected; buying/selling routes include Trade Depot, Global Trade HQ, city citizen deals and cargo shipments: https://help.ea.com/en/articles/simcity/simcity-buildit/beginner-guide/
- HubsInfo dealing guide: explains Trade Depot listings and citizen Simoleon deal bubbles; users accept, refuse or leave offers: https://scbuildit.hubsinfo.net/dealing-in-simcity-buildit/
- Fandom Business Deal page: describes BuildIt deals as random-quantity offers for Simoleons, NeoSimoleons or regional currency; offers may vary and can exceed Trade Depot max for some products: https://simcity.fandom.com/wiki/Business_deal
- EA OMEGA guide: OMEGA items cannot be sold in Trade Depot or NeoMall; they can be sold to neighboring Mayors through advisor bubbles: https://help.ea.com/en/articles/simcity/simcity-buildit/future-cities-simcity-buildit/

Community references are not official game specification. Capture the target app version to promote a deal-generation rule to measured/verified.
