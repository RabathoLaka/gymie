# Gymie v14 implementation

## Application

React, TypeScript and Vite produce one static app. The default build does not require a server runtime. Home shows the selected partner, a week checklist, suggested working weights, readiness, equipment choices, exclusions, five-minute flows and an expandable journal. The published app uses the same relative project scope as v13. Four supplied Apple startup images are linked. A cold launch displays the emblem. An active draft skips that transition. Progress can replay it.

Train uses a single recoverable session with an explicit owner. Complete or discard it before using another profile for training. Last performance and the next target are distinct. The app records local time, paused intervals, rest deadlines and individual set data. Only completed sets count towards volume. Club planning is separate from club services.

Fuel includes portions and barcode lookup. Trails supports GPS and manual totals. Progress includes time filters, strength trends, the local partner board, image cards, calendar export, workout CSV import and private JSON transfer. Generated story images stay on the device until shared by the user.

## Media and offline operation

The service worker installs the public shell together and caches 36 complete MP4 files, serving byte ranges from those full responses. Navigation and the journal prefer fresh network copies. The worker skips authenticated and out-of-scope requests. Exercise identifiers are reviewed in src/utils/exerciseMedia.ts. A missing match displays text cues. The optional 3D module loads after an explicit tap, uses a pinned data source and supports 34 mapped movements. It requires WebGL and network access. It cannot measure the person training or assess the load.

## Optional services

The default build has no cloud accounts or AI credentials in it. The Google AI Studio project and its saved secrets are a separate environment. For a private deployment, use the same source with VITE_HOUSEHOLD_SERVER=true during the build. Serve dist and the API together behind private HTTPS with npm start. Keep that build outside the public release tree. The server listens on loopback unless BIND_ADDRESS is set.

The server expects Firebase Admin application default credentials, FIREBASE_PROJECT_ID, FIREBASE_AUTH_DOMAIN, FIREBASE_WEB_API_KEY, verified Google sign-in for the private origin, PostgreSQL and the schema in src/db/schema.ts. Supply SQL_HOST, SQL_DB_NAME, SQL_USER and SQL_PASSWORD via the host. Use a private database connection. Configure HOUSEHOLD_MALE_EMAIL and HOUSEHOLD_FEMALE_EMAIL for distinct accounts. HOUSEHOLD_ALLOWED_EMAILS is a comma-separated fallback. Keep the same order. Each verified account writes to its own profile. The two profiles share one household. Existing local records require a deliberate upload. Use a server-only GEMINI_API_KEY and GEMINI_MODEL for optional AI requests. A separate Supabase implementation covers selective sharing and notifications. Use one provider at a time.

No build step provisions services, deploys database migrations or publishes credentials. The static page cannot run server.ts. A privately hosted origin needs its own access controls and a planned data transfer.
