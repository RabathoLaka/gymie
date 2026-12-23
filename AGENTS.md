# AGENTS.md — Gymie Shared Workflow (Gemini & Codex)

Follow these rules in every session so work moves cleanly between Gemini and Codex.

## Standing Rules
- Language: **UK English only** (personalised, colour, programme, optimise).
- Writing style: Never use hyphens, dashes, or em-dashes to connect sentences. Write cohesive sentences instead.
- Visual palette: **Midnight Obsidian (`#070B14`), Slate Glass (`#111827` / `#182235`), Signal Cobalt (`#3B82F6`), and Amber accents (`#F59E0B`)**. **NEVER use charcoal and lime** (Siftrow uses that palette).
- Mobile-first iPhone design: Always design as a native-feeling iOS mobile app (centered iPhone shell on desktop, full-bleed edge-to-edge on iPhone) with bottom tabs and bottom sheets. Never regress to a desktop sidebar dashboard.
- In-app media rule: Exercise 3D videos must play inline inside the workout and exercise drawer (powered by MoveKit's open 3D video catalog at `cdn.jsdelivr.net/gh/movekit-dev/exercise-database@main/data/exercises.json`). Never kick the user out to an external site just to check form.
- Real-life data & learning: Keep `localStorage` (`gymie_v2_state`), Apple Health XML/CSV/JSON import, Daily Check-Ins, RIR-based auto-overload (`learnedWeights`), and adaptive calorie tuning intact.
- Self-updating PWA: Keep network-first navigation in `sw.js` and `reg.update()` so pushing to Cloudflare Pages / GitHub Pages updates the iPhone Home Screen app automatically.
