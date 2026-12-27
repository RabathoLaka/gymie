# Gymie 15

[Install Gymie](https://rabatholaka.github.io/gymie/) from Safari using Share → Add to Home Screen. This temporary public host runs locally on each device. Keep private exports in a secure location. Anyone with access to the browser profile can open that device’s local records.

## One app

The Studio and Pages editions use the same React source, catalogue, reporting model and service worker. The Gymie wordmark opens Today. The bottom bar opens Workouts, Food, Routes, Reports and Account. Reopen an unfinished workout to continue from the saved set. Select a report entry for details or corrections. Account contains setup, launch preview, preferences, transfer and device controls.

## Building

Use Node 22.12+ and npm. Install the lockfile with `npm ci`.

* `npm run build` produces the local-only Pages files and `dist`. Publish the repository root from main. The build ignores the private Maps browser key.
* `npm run build:private` produces only the private `dist`. Serve it with `npm start` on an authenticated server. Studio uses `npm run dev` for the same production bundle on its assigned port. Keep the Studio Firebase configuration, host settings, credentials and database outside Git.
* `npm run check` and `npm test` are release checks. See [device and server setup](native/README.md), [product scope](SPEC.md) and [release notes](PROJECT_STATE.md).

## Data and accounts

The legacy storage key stays in place for continuity. Account → Transfer or back up Gymie exports a portable JSON file. Use the original browser for legacy exports. Confirm ownership before restoring, and pause sync during imports. Studio’s previous unscoped browser storage stays intact. A signed-in account gets an isolated workspace. For authorised, profile-specific legacy SQL imports, confirm the original two assignments and configure `GYMIE_STUDIO_ROLES_CONFIRMED=true` on the private host. Existing records are kept. Never put an export in the repository.

## Optional integrations

* Private coaching uses server-side `GEMINI_API_KEY`, `GEMINI_MODEL` and optionally `GEMINI_LIVE_MODEL`. Configure only models available to this project. Personal coaching context needs user consent and `GEMINI_PRIVATE_DATA_APPROVED=true` after a data-use review. The educational trainer does not diagnose injuries.
* The private `VITE_GOOGLE_MAPS_API_KEY` must be restricted to the actual host and Maps JavaScript API. A browser Maps key is visible to visitors. The keyless view uses Leaflet. No Places or Routes API is required. Review provider quotas before enabling APIs.
* Music uses `MUSIC_ORIGIN`, `SPOTIFY_CLIENT_ID` and the exact Spotify callback `/api/music/spotify/callback`, or server-side `APPLE_MUSIC_TEAM_ID`, `APPLE_MUSIC_KEY_ID`, `APPLE_MUSIC_PRIVATE_KEY`. Provider authorisation, entitlement and a compatible playback session are required.
* Weekly article publishing is documented in [JOURNAL.md](JOURNAL.md). The app reads a validated local issue. Any external generation requires configured credentials.
