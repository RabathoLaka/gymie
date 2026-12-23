# Gymie v13

An installable, mobile-first training log for two people. It runs from static files, with optional services for sharing and AI. The website and repository are temporarily public. Anyone with the address can open them. The app asks search engines to skip indexing. That setting provides no access control.

## First session

1. Open the HTTPS site in Safari and choose Share → Add to Home Screen. Open the installed app and stay online until the first download completes.
2. Select a profile and enter your own details under Settings → Profile. Defaults are examples. Set equipment, goals and exclusions in Plan.
3. Start from Today. Enter the actual load and repetitions, complete a set, and adjust or skip rest. Use Finish to review and save. Resume after reopening the app.
4. Review logged work in Progress. Export workouts as CSV before clearing browser data, changing devices or moving the site.

## Data and boundaries

* Logs, daily meals, measurements and local photos stay in browser storage. Both local profiles are accessible on that device. Switching profiles does not authenticate a person. Browser data can be cleared or evicted.
* GPS uses foreground location permission and retains totals. Keep Gymie visible while recording. Check trail access and conditions independently. Online map tiles come from Esri.
* Class planning saves intentions on this phone. Use the club’s official app for access credentials, confirmed bookings and waitlists. Points are internal Gymie scores.
* Open Food Facts searches, map tiles, music embeds and optional Gemini requests need a network connection. Nutrition numbers are estimates. For personal health concerns, consult a qualified professional.
* Gemini access for coach and meal requests is optional and lasts only for the current session. Never commit credentials. The [weekly journal](JOURNAL.md) separately uses a repository secret. It keeps the previous edition if generation fails.
* [Partner sharing and Web Push](supabase/DUO.md) require a dedicated Supabase project, two authorised users and server configuration. Keep these integrations disabled until configured. The local journal, logs, photos and calendar export work independently.
* Health and Garmin imports use a workout CSV with Date (YYYY-MM-DD), Activity Type, Duration (minutes or HH:MM:SS) and optional Distance (km). Review before saving. Native HealthKit, Apple Watch and music SDK control need a separate signed iOS build.

## Development

Serve the directory over localhost or HTTPS. GitHub Pages serves main from the root. The checked-in browser libraries and styles run without Node. To regenerate after edits use Node 22 or later and run the following commands.

```sh
npm ci
npm run build
npm test
python3 -m http.server 8080 --bind 127.0.0.1
```

Update the release revision in sw.js with every shell or video change. Exercise media uses relative paths for deployment under a project subdirectory. See [the specification](SPEC.md) and [release notes](PROJECT_STATE.md).

## Credits

The 36 supplied square H.264 exercise clips are credited to [MoveKit](https://movekit.com/). They were cropped to 480 × 480 in the supplied build. Media rights are separate from the [exercise metadata](https://github.com/movekit-dev/exercise-database) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). No rights to reuse the clips are granted here. See [browser library notices](assets/vendor-licences.txt). Food lookup uses [Open Food Facts](https://world.openfoodfacts.org/terms-of-use).
