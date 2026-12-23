# Gymie v13 release notes

This repository contains the mobile PWA, all 36 supplied MP4s, app icons, precompiled styles, local JavaScript libraries, a service worker and setup files for optional services.

## Changes from the supplied package

* Deduplicated photography, embedded compressed WebP assets, added the missing manifest and service worker registration, and removed network catalogues from startup.
* Replaced sample activity with real logs, saved set details, timestamp-based timers, workout resumption, actual GPS tracking and reviewable CSV imports.
* Replaced the nonfunctional turnstile graphic with club links and an eight-day personal planner. The partner wall starts empty. The weekly board uses local activity until connected.
* Three video IDs now describe the supplied footage. All 36 supplied video files retain their original binary contents.
* Kept the lightweight static app and AI Studio implementation separate. No account, billing details, backend secret or native signing material is part of this repository.

## Operational checks

Open the installed app online once, then test offline launch and workout video playback. Before relying on sharing, configure an isolated project and test the pair and an unrelated account. Check the first scheduled issue, push permission and notification delivery independently. Real-device GPS, iPhone installation, club systems and external services require verification in their own environments.
