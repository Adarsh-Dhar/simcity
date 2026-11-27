# Camera reference sheet

Reference_Angles for the full-city visual test (`e2e/visual-fullcity.spec.ts`, buildit-mechanics-parity-rebuild Req 25.2, 25.6). Source of truth: `REFERENCE_ANGLES` in `lib/game/city-fixture.ts`; `lib/game/city-fixture.test.ts` checks this table against it. Positions and targets are world units (x, y, z) in the R3F scene; the field of view is vertical, in degrees. A reviewer places the original game's camera at the same view to compare.

The target is the centre of the City_Fixture's built area (tile 16, 22). Every angle lies inside the scene's orbit limits (polar angle 30 to 60 degrees from vertical, orbit distance about 23.8 to 95.3), so the scene does not clamp it.

| Name | Position (x, y, z) | Target (x, y, z) | Field of view (deg) | Orbit (polar, azimuth, distance) |
| --- | --- | --- | --- | --- |
| `top-down` | (-7.5, 51.96, 28.5) | (-7.5, 0, -1.5) | 40 | 30 deg, 0 deg, 60 |
| `isometric` | (20, 38.89, 26) | (-7.5, 0, -1.5) | 40 | 45 deg, 45 deg, 55 |
| `street-level` | (2.89, 12, 16.5) | (-7.5, 0, -1.5) | 40 | 60 deg, 30 deg, 24 |
| `skyline` | (-62.61, 45, -56.61) | (-7.5, 0, -1.5) | 40 | 60 deg, 225 deg, 90 |

`top-down` is the steepest view the camera limits allow (30 degrees from vertical); a true 0 degree view is outside the camera limits of Requirement 24.
