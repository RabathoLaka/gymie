# Gymie v13 product specification

## Daily use

Today combines the current Johannesburg date, scheduled training, logged sessions this week, a workout shortcut and check-in. Tablet layouts group the same tasks across two columns. Plans include equipment choices, training splits and exclusions. Train offers studio filters, custom exercises, intervals, mobility flows and outdoor tracking.

Starting a workout opens the active movement. Log weight and reps or timed efforts. A completed set starts a rest period. Session state survives reloads. Previous values come from saved sessions. Pause, undo, substitute, add a set, review the summary or discard after confirmation. Timed efforts do not count as lifted kilograms.

Progress shows history, recent muscle activity, logged measurements, local photos and the partner board. Local photos are compressed and can be captioned and removed. Sharing is explicit once connected. Fuel combines South African meals, portion changes, barcode lookup and optional meal photo estimates. The journal covers smoothies, recipes, blood types, gear and walking. Blood type is not used for prescriptions. Coaching personas are software.

## Deployment contract

* Keep index.html, manifest.json, sw.js and the relative asset folders together. Use standalone display, safe areas, reduced motion and native zoom. No web runtime build service is required.
* The gymie-v13 service worker stores a same-origin shell and 36 clips. It supports video byte ranges and leaves unrelated origin caches, authenticated requests and third-party requests alone.
* Exercise IDs map to ./media/exercises/<id>.mp4. Calf extension, ankle mobility and cycling sprint use the three corrected clips. Leg press, wall balls and SkiErg use written cues until exact footage is available. Warm-up and recovery use five timed movements with four 30-second rests. Both previews and sessions share movement IDs. Stretches use written guides where footage is unavailable. See the [NHS cooldown guide](https://www.nhs.uk/live-well/exercise/how-to-stretch-after-exercising/) and [hip stretches](https://www.cuh.nhs.uk/patient-information/stretches-for-the-hip/).
* Preserve gymie_v7_state and migration from gymie_v2_state. Avoid publishing profiles, screenshots, workout exports, personal Drive links or secrets. The standalone AI Studio version has a separate backend and storage.
* Optional publication runs Sundays at 21:17 Johannesburg time when configured. Weekly personalised scores and selected photos require authenticated pair membership. Reminders use opt-in subscriptions and a server scheduler.
