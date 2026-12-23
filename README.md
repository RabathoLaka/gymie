# Gymie

Private personal fitness PWA built for iPhone (Add to Home Screen) with dual Male/Female profiles, South African nutrition and supermarket search, Virgin Active and Planet Fitness SA studio programmes, equipment-filtered workout plans, inline 3D exercise demos, live HIIT and boxing interval timer, and Supabase cloud sync readiness.

## Architecture
- `index.html`: Current standalone PWA shell (v5) ready for immediate deploy to Vercel or Cloudflare Pages.
- `manifest.json` & `sw.js`: iPhone Home Screen install manifest and network-first self-updating service worker.
- `supabase/schema.sql`: PostgreSQL schema for persistent cross-device sync (profiles, workouts, sets, daily check-ins, nutrition logs, and custom goals).
- `AGENTS.md`, `SPEC.md`, `PROJECT_STATE.md`: Shared Gemini + Codex workflow contract.
