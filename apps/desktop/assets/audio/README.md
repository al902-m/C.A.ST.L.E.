# Desktop audio assets (Phase 10)

Bundled into the Windows build (`assets/**/*`). electron-builder **asarUnpack**s
`**/assets/audio/**` so cues also exist under `app.asar.unpacked`. The mixer
reads bytes via `fs` (asar-safe) and plays them as `data:` URLs — Chromium
`Audio()` cannot reliably load `file://` paths inside `app.asar`.

| File | Cue |
| --- | --- |
| `welcome.wav` / `.ogg` | Cold-start line: “Welcome to Castle.” |
| `affirm.wav` | CMD GO success / panel spawn |
| `tick.wav` | Watchlist price flash (opt-in) |
| `alert.wav` | RISK high severity / HAZ critical |
| `error.wav` | Panel provider hard fail |
| `update-ready.wav` | Auto-updater download complete |

## Welcome voice provenance

- **Engine:** Microsoft Edge neural TTS via `edge-tts` (`en-US-MichelleNeural`)
- **Line:** “Welcome to Castle.”
- **Tuning:** rate −8%, pitch −2 Hz (calm / unhurried)
- **Rights:** Generated offline for this product; bundled as a static asset (no runtime cloud TTS).
- **Not** classic SAPI / espeak robotic voices.

UI cues are synthesized sine envelopes (ffmpeg lavfi), not licensed music.
