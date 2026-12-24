# Gymie

A phone-first workout diary for two people in Johannesburg. GitHub main is the source for the installed app. The site and repository are temporarily public. Anyone with the address can open them. The noindex tag is a search preference only.

## Start on iPhone

1. In Safari open the Pages site and choose Share → Add to Home Screen. Launch the installed icon while online. Allow the first download to finish.
2. Pick a local profile or choose Personalise. Each device keeps its own data. Both profiles can be viewed on the same device.
3. Check in, select a routine and start. Watch the matching movement above its controls. Open Form & Mistakes for technique cues and optional 3D. Enter the load and reps, time or distance. Tick the set to start rest.
4. Return after an interruption to resume automatically. Choose Finish, review minutes, save, then open View Analytics. Progress also offers Replay Launch Screen and Transfer or back up Gymie.

## Privacy and data

The static build keeps records in browser storage. A profile switch is a convenience on a trusted device. Photos, logs and drafts can disappear if that storage is cleared or evicted. Save a private JSON backup before changing site, browser or device. It can contain both profiles. Never add backups to GitHub.

Existing v13 data on the same origin is read on first launch. The original keys are preserved. A separate Studio preview uses a different origin. Its records stay there until a user transfers a compatible backup. No automatic transfer between origins occurs.

Optional 3D downloads reference data from a pinned GitHub revision when requested. Open Food Facts receives a barcode for a network lookup. Map tiles come from OpenStreetMap or Esri. GPS is for foreground use. Club schedules are personal plans and the membership number is a reference for reception. Use the official club app for entry and bookings. Food, training and points estimates are informational.

## One release

Use Node 24 and run these commands from the repository root.

```sh
npm ci
npm run check
npm run build
npm test
npm run preview
```

Maintain the React and TypeScript source under src, the head in app.html and the worker in scripts/service-worker.js. The build generates the root index.html, sw.js, hashed assets and an equivalent dist folder. Commit source, the lockfile and the generated root outputs together. GitHub Pages serves main from the root. Keep the repository path and manifest identity stable for existing installs.

[Release notes](PROJECT_STATE.md) · [Implementation](SPEC.md) · [Sunday journal](JOURNAL.md) · [Optional Supabase pairing and Web Push](supabase/DUO.md)

## Credits

The supplied [MoveKit](https://movekit.com/) H.264 previews are cropped to 480 × 480. No reuse rights for these clips are granted here. [Exercise metadata](https://github.com/movekit-dev/exercise-database) is credited separately under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The optional viewer adapts [TalkToFit 3D](https://github.com/cihataykas/talktofit-3d-exercises/tree/80680b74a694138bb78b3e05ccd2ad7b6cb7c073) under the [MIT licence](src/components/three/player/LICENSE). See [library and font notices](assets/vendor-licences.txt) and [Open Food Facts terms](https://world.openfoodfacts.org/terms-of-use).
