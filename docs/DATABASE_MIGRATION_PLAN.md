# Database changes

One file per change in `supabase/migrations`, never edited after it has run; each is safe to run twice. Check what a database has with
`supabase/check-migrations.sql`. Live database on 2026-12-01: all applied.

| Migration | What it adds                                                                                                 |
| --------- | ------------------------------------------------------------------------------------------------------------ |
| 0001      | profiles, staff_roles, app_settings, admin_audit_log                                                         |
| 0002      | onboarding answers, notification preferences, auto-created profile                                           |
| 0003      | accountability plans, scheduled actions, habits, weigh-ins, measurements, check-ins, milestones, risk states |
| 0004      | memberships, programs, sections, lessons, enrollments, progress, tags                                        |
| 0005      | storage buckets and rules                                                                                    |
| 0006      | notifications, CRM sync queue, support requests, analytics events                                            |
| 0007      | admin search, notification de-duplication, support replies                                                   |
| 0008      | daily check-ins                                                                                              |
| 0009      | progress photos                                                                                              |
| 0010      | terms acceptance                                                                                             |
| 0011      | client records for coaches                                                                                   |
| 0012      | sharing decision (historical)                                                                                |
| 0013      | client activity and watch tracking                                                                           |
| 0014      | community                                                                                                    |
| 0015      | community feed, reactions, photo posts                                                                       |
| 0016      | web push subscriptions                                                                                       |
| 0017      | R2 video key and lesson thumbnails                                                                           |
| 0018      | training settings and instructor                                                                             |
| 0019      | sign-up name and phone                                                                                       |
| 0020      | referrals                                                                                                    |
| 0021      | 3-day grace on failed renewals                                                                               |
| 0022      | member tags                                                                                                  |
| 0023      | marketing email campaigns                                                                                    |
| 0024      | home banners                                                                                                 |
| 0025      | meal plans                                                                                                   |
| 0026      | CK Nutrition                                                                                                 |
| 0027      | staff see everything members enter                                                                           |
| 0028      | nutrition AI consent                                                                                         |
| 0029      | video streaming versions                                                                                     |
| 0030      | CK Food Scan: barcode product cache and member scan history                                                  |
| 0031      | text messages (Twilio)                                                                                       |
| 0032      | call log and missed-workout texts                                                                            |
| 0033      | one-training access                                                                                          |
| 0034      | visible to all members switch                                                                                |
| 0035      | training emails                                                                                              |
| 0036      | own CRM and consultation calendar                                                                            |
| 0037      | lead import, email permission, automations, Google Calendar link                                             |
| 0038      | iPhone push tokens                                                                                           |
| 0039      | lead email tracking, daily sending pause, who has used the iPhone app                                        |
| 0040      | email pictures may be GIFs (storage setting)                                                                 |
| 0041      | grams per food in a logged meal                                                                              |
| 0042      | per-member AI scan allowance (owners/admins)                                                                 |

Every table gets row-level security in the same migration that creates it.
