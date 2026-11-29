# City Hall and Citizen Deals reference supply pack

Prepared 2026-11-29 for integration into the SimCity BuildIt recreation.

Contents:
- `city_tax_model.json`: community-reconstructed happiness brackets and piecewise population formula, including explicit caveats.
- `city_tax_happiness_brackets.csv`: source table for happiness-to-rate mapping.
- `city_tax_population_bands.csv`: piecewise population formula table.
- `city_tax_examples.csv`: generated examples from that model; not independent captures.
- `citizen_deal_rules.json`: supported Citizen Deal mechanics, one single-player example, and unknown algorithm fields.
- `citizen_deal_capture_template.csv`: template for recording actual in-game offers.
- `DEVIN_HANDOFF.md`: exact integration instructions.

Critical distinction: City Hall numerical data is a community-reconstructed formula, not an official EA-published specification. Citizen Deal amount generation is not publicly documented; no universal multiplier or deterministic price formula is provided here.
