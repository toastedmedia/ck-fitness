# QA checklist (Milestone 1G)

Run on **staging** with the four test accounts from `scripts/create-test-users.mjs` (free, member, premium, owner),
on a real iPhone (Safari), a real Android phone (Chrome) and a desktop browser. Tick every box before beta.

## Accounts and onboarding

- [ ] Sign up with a new email, confirm the email, land on onboarding
- [ ] Under-18 date of birth is rejected
- [ ] All 5 onboarding steps save; close the browser mid-way and log back in, answers are kept
- [ ] Injury or pregnancy answer shows the safety note on Home
- [ ] Forgot password: email arrives, new password works
- [ ] Log out, then open /home: sent to Log in
- [ ] Sign up with an email that already exists: no error leak, no crash

## Home, tracking and accountability

- [ ] Home shows name, today's date, ring, workout, water, steps, weight, BMI, week
- [ ] +250 / +500 mL, Undo, and steps entry change the ring correctly
- [ ] Weight reminder appears from day 5, Log weight clears it, countdown resets
- [ ] BMI card: number, colour band, healthy range for her height, first goal, tapping the colour scale explains each range, What should I do? opens 3 steps
- [ ] This week card: tap each day; Start opens today's workout; a missed day offers Move it
- [ ] Progress: weight tabs 1M / 3M / All, tap the weight and water charts, pick a measurement, switch check-in metrics
- [ ] My Week: change days and workouts with the plan editor and Save; milestone badges show earned ones in colour
- [ ] A missed day shows Needs Attention: Do it today, Move on and Need help all work
- [ ] Weekly check-in saves and appears in Progress history
- [ ] Changing training days re-plans the current week
- [ ] Milestone card appears after the first completed workout

- [ ] "Still want to train today?" shows a few hours after the reminder time when the session is not done
- [ ] Weekly summary shows after a check-in; member extras appear only for members
- [ ] Free account sees the membership card on Home; member account does not

## Programs and video

- [ ] Free account sees Free programs open and Member programs locked with the offer
- [ ] Free account **cannot** open a member lesson by typing its URL (shows the offer, no text, no video)
- [ ] Free account calling `/api/video-token` for a member lesson gets 403
- [ ] Member account plays video; position resumes after leaving and returning
- [ ] Complete lesson moves to the next lesson and counts as today's workout
- [ ] Finishing the last lesson marks the program complete
- [ ] PDF download works for members and is refused for free accounts

## Membership and payments (Stripe test mode, card 4242 4242 4242 4242)

- [ ] Checkout completes and the member is unlocked within a minute
- [ ] Cancel in the portal: access continues until period end, Membership page says so
- [ ] Failed payment (card 4000 0000 0000 0341): "Payment problem" shows, access continues for the grace window
- [ ] Expired membership loses member content but keeps their progress
- [ ] Delete account cancels the subscription first

## Admin

- [ ] Non-staff visiting /admin gets a 404
- [ ] Owner creates a program, adds a section and a lesson with a video ID, previews as Free and Member, publishes
- [ ] Publishing an incomplete program lists what is missing
- [ ] Unpublish hides it from members immediately
- [ ] Support request from the app appears, a reply notifies the member
- [ ] Announcement reaches only the chosen audience
- [ ] CRM page shows queued events; Retry and Run sync work once CRM keys are set
- [ ] Audit log records the changes above
- [ ] Support role cannot see weight, measurements or safety answers anywhere

## Leads, calendar and lead emails

- [ ] Admin -> Calendar: weekly hours saved; a day off hides its times on chardikalafitness.com/consult
- [ ] Book on /consult (phone width): confirmation email arrives; the lead appears in Leads as Consult booked; the team email arrives
- [ ] Manage link: move to another time (email), cancel (email); the time is free again
- [ ] Google Calendar connected: the booking appears in the coach's calendar; a busy event there hides that time on /consult
- [ ] Reminder emails the day before and about an hour before (booking made more than 36 h / 3 h ahead)
- [ ] Leads -> Import CSV with a small Go High Level file: tags, permission, phone-only people, do-not-disturb = unsubscribed; re-import updates, no doubles
- [ ] Bulk add/remove tag and move stage (ticked, and all in the filter); Export CSV opens in Excel/Sheets
- [ ] Emails -> Create email -> Leads by tag: count matches; test send; unsubscribe link marks the lead unsubscribed
- [ ] Automation on a test tag: tag a test lead, the first email arrives within 15 minutes; Stop works

- [ ] A leads email with daily numbers: only today's number goes out, inside 9 am to 7 pm Vancouver; Pause and
      Resume work; a tapped link shows as Clicked; "NOT joined" leaves out people with an account

## iPhone app (TestFlight, real phone)

- [ ] The app opens (no crash) and sign-up, login and a training video work
- [ ] After sign-in: Apple's notifications question appears first, then the "Connect Apple Health?" popup (never on top of each other)
- [ ] Allow notifications, send yourself a coach message from Admin: it arrives on the lock screen and tapping it opens the message
- [ ] Sign out: that phone stops getting notifications
- [ ] Connect Apple Health: today's steps match the Health app; Profile -> Apple Health shows Update now and Stop updating
- [ ] Leads board (desktop): drag a card to another stage; click a name, save a note, book a time inside the popup

## Ask Coach

- [ ] Admin -> Ask Coach -> Staff only: a member sees no bar; staff see it. Staff and listed people: a listed member sees it. Every CK Member: members chat, free accounts see the locked bar
- [ ] The bar opens a window over the page (no new page); the message box stays at the bottom; long answers scroll inside the window
- [ ] First open shows the one-time notice; after Let's start, starter questions and the photo button appear
- [ ] An answer greets her by name and uses her real weight, BMI and plan; quick-reply buttons appear; no "Aww", no "chardi kala"
- [ ] Send a progress photo: kind posture and progress feedback; the photo is not kept after closing
- [ ] Ask "move my workouts to Monday and Wednesday and email me at 8 am": Coach asks first, then changes My Week and lists the check-in under What Coach remembers; the check-in arrives at 8 am
- [ ] Thumbs down with a note shows in Admin -> Ask Coach -> Answers marked not helpful
- [ ] "Ask Coach about my BMI" on the BMI card opens Coach and sends the question

## Android test app (real Android phone)

- [ ] Admin -> Android test app -> Download installs; the app opens on the welcome screen with navy bars and readable clock
- [ ] Sign in, open a training video, Ask Coach, back button goes back a page

## Privacy and safety

- [ ] Download my data returns only the member's own records
- [ ] Delete account removes the member and signs out
- [ ] Privacy, Terms and Support links work from every public page and Profile
- [ ] Two members cannot see each other's data (try changing IDs in URLs)
- [ ] No service-role key, Stripe secret, Cloudflare key or CRM token appears in browser network traffic or page source

## KPIs

- [ ] Admin -> KPIs loads, shows "Not enough data yet" with no division errors on an empty database
- [ ] Enter this month's minutes watched and see minutes per paying member

## Quality

- [ ] Lighthouse accessibility 90+ on Home, Programs, Profile
- [ ] Keyboard only: every screen usable, focus always visible
- [ ] VoiceOver/TalkBack: buttons and rings announce sensible labels
- [ ] Text zoom 200%: nothing is cut off
- [ ] Slow 3G: pages show loading states, no blank screens
- [ ] Installed to home screen (PWA) opens full screen with the CK icon
