# Privacy data map

All user health/profile records are private by default (RLS: own rows only).
Staff see only what their role needs; support does not see body measurements or safety answers.

| Data                                           | Table                    | Who can read                                 |
| ---------------------------------------------- | ------------------------ | -------------------------------------------- |
| Name, birth date, preferences                  | profiles                 | The user                                     |
| Staff roles                                    | staff_roles              | The user (own); changed by service role only |
| Height, starting weight, goals, safety answers | onboarding_profiles      | The user only (support staff never)          |
| Reminder and channel consent                   | notification_preferences | The user                                     |
| Settings/flags (non-secret)                    | app_settings             | Everyone read; owner/admin write             |
| Admin changes                                  | admin_audit_log          | Owner/admin read; append-only                |

Updated as each milestone adds tables.
| Weigh-ins, measurements, check-ins, water, steps, workouts | weigh_ins, body_measurements, weekly_checkins, habit_logs, scheduled_actions | The user only (staff never, including support and coaches) |
| Lesson and program progress | lesson_progress, program_enrollments | The user; staff see summaries in Admin -> Users |
| Membership state | memberships | The user; written only by the server |
| Notifications | notifications | The user |
| Support messages | support_requests | The user; support, coach, admin, owner |
| Inactivity state | risk_states | The user; admin portal (server) |
| CRM queue and analytics | crm_sync_events, analytics_events | Server only. Never contains weight, measurements or health answers |

Staff cross-member reads (Admin) go through server routes after a role check and are limited to name, email, plan, activity and progress summaries.
Account deletion removes all of the above by cascade; export gives the member a copy (Profile).
| Progress photos (if enabled) | progress_photos + private `progress-photos` bucket | The member only. No staff policy of any kind; deleted with the account |
| Daily check-in answers | daily_checkins | The member only |
| Apple Health (app 1.0.2+, only if the member taps Connect) | habit_logs (steps), weigh_ins | Same as steps and weigh-ins she types. Read only from Apple Health: daily step totals for the last 7 days and the latest body weight; nothing is written to Health; never used for ads |
| iPhone push token (app 1.0.1+) | native_push_tokens | Server only (no member or staff policy). Moves to whoever signs in on that phone; removed on sign-out, when Apple says it is gone, and with the account. Sent only to Apple (APNs) with the notification title and text |

## Leads and consultation bookings (own CRM, 2026-11-27)

| Data                                                                                         | Table                                                    | Who can read                                                                  |
| -------------------------------------------------------------------------------------------- | -------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Leads: name, email, phone, source, stage, goal, ad tags (UTM), email permission, unsubscribe | crm_contacts                                             | Server only; staff with owner/admin/coach role through Admin -> Leads         |
| Lead tags, notes and activity, follow-ups                                                    | crm_contact_tags, crm_activities, crm_tasks              | Server only (owner/admin/coach)                                               |
| Consultation bookings (time, name, email, phone, goal, private team note)                    | bookings                                                 | Server only (owner/admin/coach); the person through their private manage link |
| Opening hours, days off, booking settings                                                    | booking_availability, booking_blocks, booking_settings   | Server only                                                                   |
| Lead email sends and automations                                                             | crm_campaign_sends, crm_automations, crm_automation_runs | Server only                                                                   |
| Google Calendar connection (encrypted refresh token)                                         | google_calendar_link                                     | Server only; the token is sealed with the server key                          |

Leads are kept when a linked app account is deleted (the link is removed); deleting a lead in Admin removes its notes, tags,
follow-ups and email history. Marketing email to leads needs recorded permission (CASL) and every email has an unsubscribe link.

## Staff access to member records (changed 2026-10-17)

Database rules `staff_can_view_client()` / `staff_can_view_photos()` / `staff_can_view_nutrition()` let owners, admins and coaches **read** onboarding answers, check-ins, weigh-ins, measurements, activity, photos and nutrition for every member; members no longer choose. `profiles.coach_access_at` and `photo_coach_access_at` are kept only as the historical record of what each member once chose and are no longer used for access. Support and content roles never match. Staff notes live in `client_notes` (staff only). Views are logged in `admin_audit_log`. Phone numbers are stored on `profiles.phone` (optional).

## Sent to outside analytics and ad tools (website in a browser only, never the store apps)

| Data                                                                                                                                  | Sent to                                                                            | Notes                                                                            |
| ------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Page views, button clicks, key actions (sign-up, onboarding done, training started, consultation/WhatsApp clicks, checkout, purchase) | Google Analytics 4 (G-GV1Q50JX1X), Meta Pixel + Conversions API (3281655158675256) | Never health data, names, photos, messages or meal logs. IP anonymised in GA4.   |
| Email address, user id                                                                                                                | Meta Conversions API only                                                          | SHA-256 hashed on our server before sending (sign-up and onboarding events only) |
| Consultation booking: email (hashed) and the booking event                                                                            | Meta Conversions API (Schedule)                                                    | Only when a booking is confirmed on /consult                                     |
| Consultation time, name, phone, email, goal                                                                                           | Google Calendar of the connected coach (Admin -> Calendar)                         | Only after the coach connects Google; removed from it when cancelled             |
| Browser cookies `_ga`, `_fbp`, `_fbc`, our `ck_ev` (10-minute event hand-off)                                                         | Set in the browser                                                                 | Explained in the Privacy Policy (Cookies)                                        |
