# Gymie 15 product scope

## Account and onboarding · 01–04

Private operation uses Firebase identity and invitation checks before the five illustrated setup stages. Account recovery, verification and sign-out are distinct from onboarding. Local profiles live inside one account. Invitations and groups can span multiple accounts. Preferences, goals, experience, available equipment and entered measurements inform planning. Signed native Apple Health reads are optional. Standalone Watch training is future work.

## Daily activity · 05–10

Food includes exact barcode lookup, manual foods, meal ingredients, portions, fibre, macros, water, coffee and reusable plans. Routes supports hiking, walking, running and cycling. Foreground GPS, manual records, saved traces, pause, resumption and location-sharing choices are separate. Session estimates and device totals are kept distinct. Reports connect saved records to source views. Account groups device, appearance, audio, reminder, backup and privacy controls. Authorised playback and closed-app push require their private services.

## Workouts and goals · 11–18

Keep checkout and subscriptions out of this personal installation. Count recorded training and recovery towards Momentum. Track actual goals, streaks, challenges and explicitly shared milestones. Training combines routines, a movement library, warm-up, recovery, equipment instructions, timed sets, effort, plate entry, swaps, rest, voice controls, undo and summaries. Four specialist roles support reviewed actions, scheduling, calendar reminders and opt-in conversations. The movement library uses 36 local square videos and 34 optional interactive models. The two calf demonstrations retain their video. Unmatched movement variations keep their own guidance.

## Access and interaction · 19–28

Provide visible alternatives to voice, confirmation before saving, accessible labels, semantic buttons, status announcements, text cues, captions when available, read-aloud speed, larger text, high contrast, reduced motion and configurable feedback. UK English is the default. Regional formatting options are English variants. Keyboard and assistive-technology support require real platform acceptance.

## Coaching and health · 29–35

Optional on-device camera analysis supports selected movements. A demonstration or 3D model alone never measures form. Camera guidance needs a visible person, adequate confidence and downloaded model files. Coaching and adaptive guidance should show sources and let the user approve changes. Preserve educational guidance offline. Defer AR and VR until a safe, accessible use case exists. Any future subscription, ad-supported or ad-free offering needs an owner decision, privacy review and an established payment provider.

## Interface and implementation · 36–49

Use the compact royal blue, white and slate Studio shell, responsive controls, paired typefaces and a dark appearance. Retain startup screens, current task shortcut, day plan, overview, activity history, editable and repeatable records, badges, charts and private exports. The single source builds a public device-only PWA and a server-connected installation. The private service uses Firebase, Express and PostgreSQL with UID-based snapshots and revision checks. Device recovery works separately from opt-in sync. The active exercise, route, meal, trainer and report must have a return path. Keep existing data until its owner confirms transfer.
