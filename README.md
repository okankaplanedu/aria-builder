# Aria Builder — Generative Chamber Orchestra & 3D Space Visualizer

**Okan Kaplan Sound Lab**

A zero-dependency, standalone desktop HTML/JS generative music engine and 3D WebGL space visualizer built with **Web Audio API**, **Three.js**, and **Cannon.js** — using **zero oscillators** and **7 embedded real instrument samples** (`oboe`, `flute`, `harp`, `horn`, `cello`, `celloPizz`, `contrabass`).

## Features

- **Zero-Oscillator Sample Engine:** Pure `AudioBufferSourceNode` playback from embedded Base64 instrument recordings.
- **Harmonic & Diatonic Lock:** Zero-detune chord/scale architecture (`curRoot`, `chordRoot`), Fifth/Fourth modulations (`+7` / `+5`), and `RECENT_PIECES` uniqueness memory.
- **Expressive Chamber Phrasing:**
  - Dynamic `genMotif()` *rubato* oboe/horn solos
  - `1.5`-beat delayed diatonic 2nd-voice canons
  - Throaty, dramatic `cello` bow-swell envelopes & `950→1450→900 Hz` bow-pressure filtering
  - Peak–valley staircase codas with `±2` diatonic surprise leaps
- **Mastering DSP Chain:** `42 Hz` sub-rumble high-pass, `0.38s` darkening low-pass echo, `2.8s` convolution hall reverb, soft-knee compressor (`-18 dB`), `-1.5 dB` brick-wall limiter, and mono-compatible 3D stereo panning.
- **Three.js + Cannon.js 3D Space:** 4,000-star 3-arm spiral galaxy, 180 nebula clouds, 180 tumbling 3D asteroids, 7 audio-reactive cosmic light orbs, and a free-roaming universe camera.

## Quick Start

1. Clone the repository:
   ```bash
   git clone https://github.com/okankaplanedu/aria-builder.git
   ```
2. Open `index.html` in any modern browser and click **Play**.

## Project Structure

- `index.html` — Clean HTML entry point & HUD
- `style.css` — Full-screen space & HUD styling
- `samples.js` — Embedded Base64 instrument samples
- `aria-builder.js` — Web Audio composition engine & Three.js/Cannon.js 3D scene

## License

MIT License — Copyright (c) 2026 Okan Kaplan
