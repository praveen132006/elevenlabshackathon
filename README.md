# Vibe System Visualizer

Vibe System Visualizer is a fullscreen browser experience that captures tab or system audio and transforms it into a fast, cinematic visual universe. It combines a bass-reactive central portal, liquid waveform motion, ambient particles, neon color drift, and persistent motion trails to make live audio feel immersive and alive.

## Highlights

- Fullscreen single-page experience built with HTML, CSS, and vanilla JavaScript
- Live tab or system audio capture with `navigator.mediaDevices.getDisplayMedia({ video: true, audio: true })`
- Web Audio API pipeline using `AudioContext`, `createMediaStreamSource`, and `AnalyserNode`
- Bass-driven portal with layered glow, ripple accents, and responsive radius interpolation
- Smooth waveform rendering with organic motion and audio-driven amplitude
- Lightweight particle field and depth gradients for a cosmic, atmospheric feel
- Retry state and fullscreen re-entry handling for a cleaner user experience

## Tech Stack

- HTML
- CSS
- Vanilla JavaScript
- Canvas 2D
- Web Audio API

## Project Structure

```text
.
|-- index.html
|-- style.css
|-- script.js
`-- README.md
```

## How It Works

1. Click `Enter Fullscreen Visualizer`.
2. The app attempts to enter fullscreen mode.
3. The browser opens the display/tab sharing prompt.
4. Select a browser tab and enable audio sharing.
5. The selected audio stream is routed into the Web Audio API analyser.
6. Frequency and waveform data are translated into the portal, waveform, particles, and glow system in real time.

## Running Locally

Because the app relies on browser capture APIs, run it from a local server instead of opening the file directly.

### Option 1: Python

```bash
python -m http.server 8080
```

Then open `http://localhost:8080`.

### Option 2: VS Code Live Server

Open the folder and launch a local static server, then open the served URL in a Chromium-based browser.

## Browser Notes

- Best experience: latest Chromium-based browsers
- Audio tab capture support depends on browser permissions and platform support
- Some browsers allow display capture but do not expose tab audio consistently

## Design Goals

- Fast audio response with minimal perceived lag
- Smooth, non-jittery motion
- Premium neon color treatment without harsh flashing
- Strong bass presence with controlled scaling
- Beautiful idle state even when no music is playing

## Use Cases

- Music listening sessions
- Ambient desktop visuals
- Demo installations
- Browser-based audio-reactive art

## License

Use, modify, and adapt for personal or project needs.
