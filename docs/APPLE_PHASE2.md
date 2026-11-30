# Native iPhone features (status)

The iPhone app is a Capacitor shell around the live web app (see `docs/APP_STORES.md`), not a separate Expo app as first planned.

| Item from the original Phase 2 list            | Status (2026-11-29)                                                             |
| ---------------------------------------------- | ------------------------------------------------------------------------------- |
| iPhone app                                     | 1.0 live on the App Store                                                       |
| Native push                                    | Built, 1.0.1 in Apple review                                                    |
| Apple Health steps (and weight)                | Built, 1.0.2 tested in TestFlight                                               |
| Community with moderation, reporting, blocking | Built, switched off for now                                                     |
| Universal links (email links open the app)     | Not built                                                                       |
| Apple in-app purchase, Restore Purchases       | Not built; nothing is sold today. `memberships` already has `provider` (`stripe | apple | manual`) |
| Android                                        | Project committed; needs a Google Play account                                  |
