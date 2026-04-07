const TAU = Math.PI * 2;
const MAX_DPR = 2;
const WAVE_SMOOTHING_WINDOW = 5;
const FREQ_ATTACK = 0.46;
const FREQ_RELEASE = 0.18;
const TIME_ATTACK = 0.42;
const TIME_RELEASE = 0.24;
const TRAIL_ALPHA_MIN = 0.072;
const TRAIL_ALPHA_MAX = 0.09;
const PARTICLE_MIN_COUNT = 24;
const PARTICLE_MAX_COUNT = 44;
const RIPPLE_LIMIT = 5;
const RIPPLE_INTERVAL = 145;
const LOW_BIN_COUNT = 20;
const PORTAL_RESPONSE = 0.4;
const WAVE_RESPONSE = 0.42;
const START_LABEL = "Enter Fullscreen Visualizer";
const RETRY_LABEL = "Try Again";
const DEFAULT_HELPER_TEXT = "Choose a browser tab and enable audio sharing";

const appShell = document.getElementById("appShell");
const canvas = document.getElementById("visualizer");
const ctx = canvas.getContext("2d", { alpha: true, desynchronized: true });
const startButton = document.getElementById("startButton");
const fullscreenButton = document.getElementById("fullscreenButton");
const helperText = document.getElementById("helperText");
const statusText = document.getElementById("statusText");
const srStatus = document.getElementById("srStatus");

const state = {
  animationFrame: 0,
  renderLoopStarted: false,
  lastFrameTime: 0,
  starting: false,
  running: false,
  stream: null,
  audioContext: null,
  sourceNode: null,
  analyser: null,
  frequencyData: null,
  timeData: null,
  frequencySmooth: null,
  timeSmooth: null,
  audioTargets: {
    bass: 0,
    mid: 0,
    treble: 0,
    energy: 0,
    volume: 0
  },
  wavePoints: [],
  particles: [],
  ripples: [],
  lastRippleAt: 0,
  dimensions: {
    width: 0,
    height: 0,
    dpr: 1,
    centerX: 0,
    centerY: 0,
    minSide: 0
  },
  visuals: {
    bassSmooth: 0,
    midSmooth: 0,
    trebleSmooth: 0,
    energySmooth: 0,
    volumeSmooth: 0,
    bassPeak: 0,
    treblePeak: 0,
    bassLag: 0,
    colorEnergy: 0,
    hueDrift: 0,
    idleBreath: 0,
    idleWeight: 1,
    colorSaturation: 82,
    colorLightness: 56,
    waveDrift: 0,
    highlightPulse: 0,
    voidPulse: 0,
    portalRadius: 0
  }
};

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function lerp(start, end, factor) {
  return start + (end - start) * factor;
}

function frameBlend(amount, delta = 1) {
  return 1 - Math.pow(1 - amount, delta);
}

function easeValue(current, target, attack, release, delta = 1) {
  return lerp(current, target, frameBlend(target > current ? attack : release, delta));
}

function hsl(hue, saturation, lightness, alpha = 1) {
  return `hsla(${hue} ${saturation}% ${lightness}% / ${alpha})`;
}

function randomBetween(min, max) {
  return min + Math.random() * (max - min);
}

function setLiveStatus(message) {
  srStatus.textContent = message;
}

function setStatus(message = "", tone = "info") {
  statusText.textContent = message;
  statusText.dataset.tone = message ? tone : "";
  setLiveStatus(message);
}

function setHelperText(message = DEFAULT_HELPER_TEXT) {
  helperText.textContent = message;
}

function setStartButton(label = START_LABEL, disabled = false) {
  startButton.textContent = label;
  startButton.disabled = disabled;
}

function updateUiState() {
  document.body.classList.toggle("is-running", state.running);
}

function updateFullscreenUi() {
  const isFullscreen = Boolean(document.fullscreenElement);
  const showHint = state.running && !state.starting && !isFullscreen;

  document.body.classList.toggle("is-fullscreen", isFullscreen);
  document.body.classList.toggle("show-fullscreen-cta", showHint);
  fullscreenButton.hidden = !showHint;
}

function showReadyState(message = "") {
  state.starting = false;
  state.running = false;
  setStartButton(START_LABEL, false);
  setHelperText(DEFAULT_HELPER_TEXT);
  setStatus(message, "info");
  updateUiState();
  updateFullscreenUi();
}

function showRetryState(message) {
  state.starting = false;
  state.running = false;
  setStartButton(RETRY_LABEL, false);
  setHelperText(DEFAULT_HELPER_TEXT);
  setStatus(message, "error");
  updateUiState();
  updateFullscreenUi();
}

function resetReactiveState() {
  state.lastFrameTime = 0;
  state.lastRippleAt = 0;
  state.ripples.length = 0;
  state.audioTargets.bass = 0;
  state.audioTargets.mid = 0;
  state.audioTargets.treble = 0;
  state.audioTargets.energy = 0;
  state.audioTargets.volume = 0;

  state.visuals.bassSmooth = 0;
  state.visuals.midSmooth = 0;
  state.visuals.trebleSmooth = 0;
  state.visuals.energySmooth = 0;
  state.visuals.volumeSmooth = 0;
  state.visuals.bassPeak = 0;
  state.visuals.treblePeak = 0;
  state.visuals.bassLag = 0;
  state.visuals.colorEnergy = 0;
  state.visuals.hueDrift = 0;
  state.visuals.idleBreath = 0;
  state.visuals.idleWeight = 1;
  state.visuals.colorSaturation = 82;
  state.visuals.colorLightness = 56;
  state.visuals.waveDrift = 0;
  state.visuals.highlightPulse = 0;
  state.visuals.voidPulse = 0;
  state.visuals.portalRadius = 0;

  if (state.frequencySmooth) {
    state.frequencySmooth.fill(0);
  }

  if (state.timeSmooth) {
    state.timeSmooth.fill(128);
  }
}

function setupCanvas() {
  if (!ctx) {
    setStatus("Canvas 2D rendering is not available in this browser.", "error");
    startButton.disabled = true;
    fullscreenButton.disabled = true;
    return;
  }

  handleResize();

  if (!state.renderLoopStarted) {
    state.renderLoopStarted = true;
    state.animationFrame = window.requestAnimationFrame(renderFrame);
  }
}

function handleResize() {
  const width = window.innerWidth;
  const height = window.innerHeight;
  const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
  const previousHeight = state.dimensions.height || height;
  const previousCenterY = state.dimensions.centerY || height * 0.5;

  canvas.width = Math.floor(width * dpr);
  canvas.height = Math.floor(height * dpr);
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);

  state.dimensions.width = width;
  state.dimensions.height = height;
  state.dimensions.dpr = dpr;
  state.dimensions.centerX = Math.round(width * 0.5 * dpr) / dpr;
  state.dimensions.centerY = Math.round(height * 0.5 * dpr) / dpr;
  state.dimensions.minSide = Math.min(width, height);

  configureWavePoints(previousCenterY, height / previousHeight);
  configureParticles();
}

function configureWavePoints(previousCenterY = state.dimensions.centerY, heightRatio = 1) {
  const count = clamp(Math.round(state.dimensions.width / 15), 80, 144);
  const sidePadding = state.dimensions.width * 0.06;
  const usableWidth = state.dimensions.width - sidePadding * 2;
  const baseline = state.dimensions.centerY;
  const shouldRebuild = state.wavePoints.length !== count;

  if (shouldRebuild) {
    state.wavePoints = Array.from({ length: count }, () => ({
      x: 0,
      y: baseline
    }));
  }

  for (let index = 0; index < count; index += 1) {
    const progress = count === 1 ? 0 : index / (count - 1);
    const point = state.wavePoints[index];

    point.x = sidePadding + usableWidth * progress;

    if (shouldRebuild || !state.running) {
      point.y = baseline;
      continue;
    }

    const relativeOffset = point.y - previousCenterY;
    point.y = baseline + relativeOffset * heightRatio;
  }
}

function seedParticle(particle, initial = false) {
  const { width, height } = state.dimensions;

  particle.depth = randomBetween(0.55, 1.5);
  particle.size = randomBetween(0.8, 2.8) * particle.depth;
  particle.opacity = randomBetween(0.08, 0.2);
  particle.phase = randomBetween(0, TAU);
  particle.twinkle = randomBetween(0.65, 1.35);
  particle.vx = randomBetween(-0.085, 0.085) * particle.depth;
  particle.vy = -randomBetween(0.03, 0.085) * particle.depth;
  particle.hueOffset = randomBetween(-34, 34);
  particle.layer = Math.random() > 0.72 ? 1 : 0;
  particle.alpha = 0;
  particle.x = initial ? randomBetween(0, width) : randomBetween(-width * 0.05, width * 1.05);
  particle.y = initial ? randomBetween(0, height) : height + randomBetween(10, height * 0.22);
}

function configureParticles() {
  const count = clamp(Math.round(state.dimensions.width / 42), PARTICLE_MIN_COUNT, PARTICLE_MAX_COUNT);

  if (state.particles.length !== count) {
    state.particles = Array.from({ length: count }, () => {
      const particle = {};
      seedParticle(particle, true);
      return particle;
    });
  }
}

function getBaseHue() {
  return 250 + state.visuals.hueDrift;
}

function getDynamicColor(hueOffset, saturationOffset = 0, lightnessOffset = 0, alpha = 1) {
  return hsl(
    getBaseHue() + hueOffset,
    clamp(state.visuals.colorSaturation + saturationOffset, 38, 100),
    clamp(state.visuals.colorLightness + lightnessOffset, 24, 86),
    alpha
  );
}

function averageRange(data, start, end) {
  const safeStart = Math.max(0, Math.floor(start));
  const safeEnd = Math.min(data.length, Math.ceil(end));

  if (safeEnd <= safeStart) {
    return 0;
  }

  let total = 0;

  for (let index = safeStart; index < safeEnd; index += 1) {
    total += data[index];
  }

  return total / (safeEnd - safeStart) / 255;
}

function smoothSignalArray(rawData, smoothData, attack, release, delta) {
  for (let index = 0; index < rawData.length; index += 1) {
    smoothData[index] = easeValue(smoothData[index], rawData[index], attack, release, delta);
  }
}

function boostFrequencyValue(rawValue) {
  const normalized = rawValue / 255;
  const shaped = Math.pow(normalized, 1.5) * 1.85;
  const floor = normalized * 0.9;
  return clamp(Math.max(floor, shaped), 0, 1) * 255;
}

function getWeightedBassEnergy(data) {
  const limit = Math.min(LOW_BIN_COUNT, data.length);
  let lowTotal = 0;
  let peak = 0;

  for (let index = 0; index < limit; index += 1) {
    const normalized = data[index] / 255;
    lowTotal += normalized;
    peak = Math.max(peak, normalized);
  }

  const average = limit ? lowTotal / limit : 0;
  return clamp(average * 2.5 + Math.pow(peak, 0.92) * 0.3, 0, 1);
}

async function enterFullscreen() {
  if (document.fullscreenElement) {
    updateFullscreenUi();
    return true;
  }

  if (!appShell.requestFullscreen) {
    updateFullscreenUi();
    return false;
  }

  try {
    await appShell.requestFullscreen();
    updateFullscreenUi();
    return true;
  } catch (error) {
    console.warn("Fullscreen request failed.", error);
    updateFullscreenUi();
    setLiveStatus("Fullscreen was not available. Continuing in immersive windowed mode.");
    return false;
  }
}

async function initAudioCapture() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
    throw new Error("This browser does not support screen audio capture.");
  }

  return navigator.mediaDevices.getDisplayMedia({
    video: true,
    audio: true
  });
}

async function initAudioPipeline(stream) {
  const audioTracks = stream.getAudioTracks();

  if (!audioTracks.length) {
    stream.getTracks().forEach((track) => track.stop());
    throw new Error("No audio was shared. Choose a browser tab and enable audio.");
  }

  const AudioContextClass = window.AudioContext || window.webkitAudioContext;

  if (!AudioContextClass) {
    stream.getTracks().forEach((track) => track.stop());
    throw new Error("Web Audio API is not available in this browser.");
  }

  const audioContext = new AudioContextClass();
  const analyser = audioContext.createAnalyser();
  const sourceNode = audioContext.createMediaStreamSource(stream);

  analyser.fftSize = 2048;
  analyser.smoothingTimeConstant = 0.48;
  analyser.minDecibels = -92;
  analyser.maxDecibels = -10;

  sourceNode.connect(analyser);

  if (audioContext.state === "suspended") {
    await audioContext.resume();
  }

  state.stream = stream;
  state.audioContext = audioContext;
  state.sourceNode = sourceNode;
  state.analyser = analyser;
  state.frequencyData = new Uint8Array(analyser.frequencyBinCount);
  state.timeData = new Uint8Array(analyser.fftSize);
  state.frequencySmooth = new Float32Array(analyser.frequencyBinCount);
  state.timeSmooth = new Float32Array(analyser.fftSize);
  state.timeSmooth.fill(128);
}

async function teardownAudio(stopTracks = true) {
  if (state.sourceNode) {
    try {
      state.sourceNode.disconnect();
    } catch (error) {
      console.debug("Source disconnect skipped.", error);
    }
  }

  if (state.analyser) {
    try {
      state.analyser.disconnect();
    } catch (error) {
      console.debug("Analyser disconnect skipped.", error);
    }
  }

  if (stopTracks && state.stream) {
    state.stream.getTracks().forEach((track) => track.stop());
  }

  if (state.audioContext && state.audioContext.state !== "closed") {
    try {
      await state.audioContext.close();
    } catch (error) {
      console.debug("Audio context close skipped.", error);
    }
  }

  state.stream = null;
  state.audioContext = null;
  state.sourceNode = null;
  state.analyser = null;
  state.frequencyData = null;
  state.timeData = null;
  state.frequencySmooth = null;
  state.timeSmooth = null;
}

function bindCaptureLifecycle(stream) {
  const stopHandler = () => {
    void stopExperience("Sharing ended. Choose a browser tab with audio to continue.");
  };

  stream.getTracks().forEach((track) => {
    track.addEventListener("ended", stopHandler, { once: true });
  });
}

function getUserFacingError(error) {
  if (!error) {
    return "Unable to start the visualizer. Please try again.";
  }

  if (error.name === "AbortError" || error.name === "NotAllowedError") {
    return "Capture canceled. Choose a browser tab with audio enabled to try again.";
  }

  if (error.name === "NotReadableError") {
    return "Audio capture is currently unavailable. Close other sharing sessions and try again.";
  }

  return error.message || "Unable to start the visualizer. Please try again.";
}

function processAudioData(delta = 1) {
  state.audioTargets.bass = 0;
  state.audioTargets.mid = 0;
  state.audioTargets.treble = 0;
  state.audioTargets.energy = 0;
  state.audioTargets.volume = 0;

  if (!state.analyser) {
    return;
  }

  state.analyser.getByteFrequencyData(state.frequencyData);
  state.analyser.getByteTimeDomainData(state.timeData);

  for (let index = 0; index < state.frequencyData.length; index += 1) {
    const boostedValue = boostFrequencyValue(state.frequencyData[index]);
    state.frequencySmooth[index] = easeValue(
      state.frequencySmooth[index],
      boostedValue,
      FREQ_ATTACK,
      FREQ_RELEASE,
      delta
    );
  }

  smoothSignalArray(state.timeData, state.timeSmooth, TIME_ATTACK, TIME_RELEASE, delta);

  state.audioTargets.bass = getWeightedBassEnergy(state.frequencySmooth);
  state.audioTargets.mid = clamp(
    averageRange(
      state.frequencySmooth,
      state.frequencySmooth.length * 0.18,
      state.frequencySmooth.length * 0.52
    ) * 1.16,
    0,
    1
  );
  state.audioTargets.treble = clamp(
    averageRange(
      state.frequencySmooth,
      state.frequencySmooth.length * 0.62,
      state.frequencySmooth.length
    ) * 1.2,
    0,
    1
  );
  state.audioTargets.energy = clamp(
    averageRange(state.frequencySmooth, 0, state.frequencySmooth.length) * 1.12,
    0,
    1
  );

  let rmsSum = 0;

  for (let index = 0; index < state.timeSmooth.length; index += 1) {
    const centered = (state.timeSmooth[index] - 128) / 128;
    rmsSum += centered * centered;
  }

  state.audioTargets.volume = Math.sqrt(rmsSum / state.timeSmooth.length);
}

function spawnRipple(time) {
  const ripple = {
    radius: state.dimensions.minSide * (0.13 + state.visuals.bassLag * 0.06),
    alpha: 0.24 + state.visuals.bassPeak * 0.22,
    lineWidth: 1.2 + state.visuals.colorEnergy * 2.4,
    speed: state.dimensions.minSide * (0.0072 + state.visuals.bassPeak * 0.0042),
    blur: 6 + state.visuals.colorEnergy * 10,
    hueOffset: randomBetween(-12, 14)
  };

  if (state.ripples.length >= RIPPLE_LIMIT) {
    state.ripples.shift();
  }

  state.ripples.push(ripple);
  state.lastRippleAt = time;
}

function updateRipples(delta = 1) {
  const maxRadius = state.dimensions.minSide * 0.78;

  for (let index = state.ripples.length - 1; index >= 0; index -= 1) {
    const ripple = state.ripples[index];
    ripple.radius += ripple.speed * delta;
    ripple.alpha *= Math.pow(0.948, delta);
    ripple.lineWidth *= Math.pow(0.995, delta);

    if (ripple.alpha < 0.016 || ripple.radius > maxRadius) {
      state.ripples.splice(index, 1);
    }
  }
}

function updateParticles(delta = 1, time = performance.now()) {
  const { width, height } = state.dimensions;
  const energyLift =
    0.018 + state.visuals.colorEnergy * 0.08 + state.visuals.idleWeight * 0.014;
  const driftBias = state.visuals.waveDrift * 0.024;

  for (let index = 0; index < state.particles.length; index += 1) {
    const particle = state.particles[index];
    const wobble = Math.sin(time * 0.00048 * particle.twinkle + particle.phase);
    const orbit = Math.cos(time * 0.00032 * particle.twinkle + particle.phase * 1.3);
    const twinkle = (Math.sin(time * 0.0011 * particle.twinkle + particle.phase) + 1) * 0.5;

    particle.x += (particle.vx + wobble * 0.17 * particle.depth + driftBias) * delta;
    particle.y += (particle.vy - energyLift * (0.8 + particle.depth * 0.6) + orbit * 0.04) * delta;
    particle.alpha = clamp(
      particle.opacity *
        (0.4 +
          twinkle * 0.48 +
          state.visuals.colorEnergy * 0.34 +
          state.visuals.idleWeight * 0.1),
      0.02,
      0.34
    );

    if (
      particle.y < -height * 0.14 ||
      particle.x < -width * 0.12 ||
      particle.x > width * 1.12
    ) {
      seedParticle(particle);
    }
  }
}

function updateWaveformPoints(delta = 1) {
  const pointCount = state.wavePoints.length;
  const sampleStep = state.timeSmooth ? state.timeSmooth.length / pointCount : 0;
  const baseline = state.dimensions.centerY;
  const idlePulse = state.visuals.idleBreath * state.visuals.idleWeight;
  const amplitude =
    state.dimensions.height *
    (0.075 +
      state.visuals.volumeSmooth * 0.15 +
      state.visuals.trebleSmooth * 0.11 +
      state.visuals.colorEnergy * 0.03 +
      idlePulse * 0.012);
  const interpolation = frameBlend(WAVE_RESPONSE + state.visuals.energySmooth * 0.12, delta);

  for (let index = 0; index < pointCount; index += 1) {
    const centerSample = Math.floor(index * sampleStep);
    let sampleTotal = 0;
    let sampleCount = 0;

    for (
      let offset = -Math.floor(WAVE_SMOOTHING_WINDOW / 2);
      offset <= Math.floor(WAVE_SMOOTHING_WINDOW / 2);
      offset += 1
    ) {
      const sampleIndex = state.timeSmooth
        ? clamp(centerSample + offset, 0, state.timeSmooth.length - 1)
        : 0;
      const centeredValue = state.timeSmooth
        ? (state.timeSmooth[sampleIndex] - 128) / 128
        : Math.sin(index * 0.16 + performance.now() * 0.0011) * 0.03;

      sampleTotal += centeredValue;
      sampleCount += 1;
    }

    const waveformValue = sampleTotal / sampleCount;
    const progress = pointCount === 1 ? 0 : index / (pointCount - 1);
    const edgeFade = Math.pow(Math.sin(progress * Math.PI), 0.92);
    const targetY = baseline + waveformValue * amplitude * (0.72 + edgeFade * 0.56);

    state.wavePoints[index].y = lerp(state.wavePoints[index].y, targetY, interpolation);
  }
}

function updateVisualState(delta = 1, time = performance.now()) {
  const bass = state.audioTargets.bass;
  const mid = state.audioTargets.mid;
  const treble = state.audioTargets.treble;
  const energy = state.audioTargets.energy;
  const volume = state.audioTargets.volume;
  const idleTarget = clamp(1 - volume * 8.6 - energy * 2.25, 0, 1);
  const hueTarget =
    Math.sin(time * 0.00019) * 16 +
    Math.sin(time * 0.00007 + 1.3) * 9 +
    energy * 12 +
    bass * 10 -
    treble * 4;
  const colorTarget = clamp(
    0.34 + mid * 0.18 + energy * 0.34 + volume * 0.28 + bass * 0.16,
    0.34,
    1
  );
  const saturationTarget = 78 + colorTarget * 18 + state.visuals.idleBreath * 4;
  const lightnessTarget = 50 + energy * 11 + volume * 8 + state.visuals.idleBreath * 4;
  const waveDriftTarget =
    Math.sin(time * 0.00023 + state.visuals.hueDrift * 0.02) *
    (4 + state.visuals.trebleSmooth * 12 + idleTarget * 2);
  const highlightTarget = clamp(bass * 0.46 + treble * 0.32 + mid * 0.14 + energy * 0.08, 0, 1);

  state.visuals.bassSmooth = easeValue(state.visuals.bassSmooth, bass, 0.4, 0.18, delta);
  state.visuals.midSmooth = easeValue(state.visuals.midSmooth, mid, 0.26, 0.14, delta);
  state.visuals.trebleSmooth = easeValue(state.visuals.trebleSmooth, treble, 0.32, 0.16, delta);
  state.visuals.energySmooth = easeValue(state.visuals.energySmooth, energy, 0.28, 0.16, delta);
  state.visuals.volumeSmooth = easeValue(state.visuals.volumeSmooth, volume, 0.32, 0.18, delta);
  state.visuals.bassLag = easeValue(state.visuals.bassLag, state.visuals.bassSmooth, 0.22, 0.16, delta);
  state.visuals.colorEnergy = easeValue(state.visuals.colorEnergy, colorTarget, 0.18, 0.1, delta);
  state.visuals.hueDrift = easeValue(state.visuals.hueDrift, hueTarget, 0.08, 0.05, delta);
  state.visuals.idleWeight = easeValue(state.visuals.idleWeight, idleTarget, 0.1, 0.08, delta);
  state.visuals.idleBreath = (Math.sin(time * 0.00118) + 1) * 0.5;
  state.visuals.colorSaturation = easeValue(
    state.visuals.colorSaturation,
    saturationTarget,
    0.16,
    0.08,
    delta
  );
  state.visuals.colorLightness = easeValue(
    state.visuals.colorLightness,
    lightnessTarget,
    0.14,
    0.08,
    delta
  );
  state.visuals.waveDrift = easeValue(
    state.visuals.waveDrift,
    waveDriftTarget,
    0.16,
    0.08,
    delta
  );
  state.visuals.highlightPulse = easeValue(
    state.visuals.highlightPulse,
    highlightTarget,
    0.22,
    0.14,
    delta
  );
  state.visuals.voidPulse = easeValue(
    state.visuals.voidPulse,
    bass * 0.56 + energy * 0.18 + state.visuals.idleBreath * state.visuals.idleWeight * 0.08,
    0.2,
    0.14,
    delta
  );

  const basePortalRadius = state.dimensions.minSide * 0.118;
  const targetPortalRadius =
    basePortalRadius *
    (1 + bass * 1.52 + volume * 0.34 + energy * 0.12 + state.visuals.highlightPulse * 0.12);
  const currentPortalRadius = state.visuals.portalRadius || basePortalRadius;
  state.visuals.portalRadius = lerp(
    currentPortalRadius,
    targetPortalRadius,
    frameBlend(PORTAL_RESPONSE + bass * 0.08, delta)
  );

  state.visuals.bassPeak = Math.max(
    state.visuals.bassSmooth,
    state.visuals.bassPeak * Math.pow(0.9, delta)
  );
  state.visuals.treblePeak = Math.max(
    state.visuals.trebleSmooth,
    state.visuals.treblePeak * Math.pow(0.895, delta)
  );

  updateWaveformPoints(delta);
  updateParticles(delta, time);
  updateRipples(delta);

  if (
    time - state.lastRippleAt > RIPPLE_INTERVAL &&
    state.visuals.bassPeak > 0.23 &&
    state.visuals.bassSmooth - state.visuals.bassLag > 0.02
  ) {
    spawnRipple(time);
  }
}

function clearWithTrail() {
  const { width, height } = state.dimensions;
  const fadeStrength = clamp(
    0.082 - state.visuals.colorEnergy * 0.012,
    TRAIL_ALPHA_MIN,
    TRAIL_ALPHA_MAX
  );

  ctx.save();
  ctx.globalCompositeOperation = "source-over";
  ctx.fillStyle = `rgba(0, 0, 0, ${fadeStrength})`;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();
}

function drawVoidDepth(time) {
  const { centerX, centerY, width, height, minSide } = state.dimensions;
  const idlePulse = state.visuals.idleBreath * state.visuals.idleWeight;
  const ambientRadius = minSide * (0.36 + state.visuals.colorEnergy * 0.18 + idlePulse * 0.04);
  const ambient = ctx.createRadialGradient(
    centerX,
    centerY,
    ambientRadius * 0.08,
    centerX,
    centerY,
    ambientRadius * 1.86
  );
  const driftX = Math.sin(time * 0.00017) * minSide * 0.08;
  const driftY = Math.cos(time * 0.00013) * minSide * 0.06;
  const sideField = ctx.createRadialGradient(
    centerX + driftX,
    centerY - driftY,
    minSide * 0.03,
    centerX + driftX,
    centerY - driftY,
    minSide * 0.72
  );

  ambient.addColorStop(0, getDynamicColor(24, 8, 6, 0.18 + state.visuals.colorEnergy * 0.16));
  ambient.addColorStop(0.34, getDynamicColor(-34, 10, 2, 0.14));
  ambient.addColorStop(0.74, getDynamicColor(78, 8, 8, 0.07));
  ambient.addColorStop(1, "rgba(0, 0, 0, 0)");

  sideField.addColorStop(0, getDynamicColor(-20, 6, 2, 0.07 + state.visuals.idleWeight * 0.04));
  sideField.addColorStop(0.52, getDynamicColor(48, 8, 6, 0.05));
  sideField.addColorStop(1, "rgba(0, 0, 0, 0)");

  ctx.save();
  ctx.globalCompositeOperation = "screen";
  ctx.fillStyle = ambient;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = sideField;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();
}

function drawParticles(frontLayer, time) {
  ctx.save();
  ctx.globalCompositeOperation = "screen";

  for (let index = 0; index < state.particles.length; index += 1) {
    const particle = state.particles[index];

    if ((frontLayer && particle.layer !== 1) || (!frontLayer && particle.layer !== 0)) {
      continue;
    }

    const twinkle = (Math.sin(time * 0.0012 * particle.twinkle + particle.phase) + 1) * 0.5;
    const alpha = particle.alpha * (frontLayer ? 1.06 : 0.58) * (0.7 + twinkle * 0.3);
    const radius =
      particle.size *
      (frontLayer ? 1.08 : 0.82) *
      (1 + state.visuals.colorEnergy * 0.16 + state.visuals.idleWeight * 0.06);

    ctx.fillStyle = getDynamicColor(
      particle.hueOffset + (frontLayer ? 18 : -12),
      frontLayer ? 10 : -4,
      frontLayer ? 8 : 2,
      alpha
    );
    ctx.shadowBlur = radius * (frontLayer ? 4.4 : 2.6);
    ctx.shadowColor = getDynamicColor(particle.hueOffset, 8, 6, alpha * 0.8);
    ctx.beginPath();
    ctx.arc(particle.x, particle.y, radius, 0, TAU);
    ctx.fill();
  }

  ctx.restore();
}

function getWaveX(point, index, total, drift) {
  const progress = total <= 0 ? 0 : index / total;
  const envelope = Math.sin(progress * Math.PI);
  const microDrift =
    drift * envelope +
    Math.sin(progress * TAU * 1.45 + state.visuals.hueDrift * 0.05) * drift * 0.24 * envelope;

  return point.x + microDrift;
}

function traceWaveformPath(driftMultiplier = 1) {
  const points = state.wavePoints;
  const lastIndex = points.length - 1;
  const drift = state.visuals.waveDrift * driftMultiplier;

  if (points.length < 2) {
    return;
  }

  if (points.length === 2) {
    ctx.beginPath();
    ctx.moveTo(getWaveX(points[0], 0, 1, drift), points[0].y);
    ctx.lineTo(getWaveX(points[1], 1, 1, drift), points[1].y);
    return;
  }

  ctx.beginPath();
  ctx.moveTo(getWaveX(points[0], 0, lastIndex, drift), points[0].y);

  for (let index = 1; index < points.length - 2; index += 1) {
    const current = points[index];
    const next = points[index + 1];
    const currentX = getWaveX(current, index, lastIndex, drift);
    const nextX = getWaveX(next, index + 1, lastIndex, drift);
    const midX = (currentX + nextX) * 0.5;
    const midY = (current.y + next.y) * 0.5;

    ctx.quadraticCurveTo(currentX, current.y, midX, midY);
  }

  const penultimate = points[points.length - 2];
  const last = points[points.length - 1];

  ctx.quadraticCurveTo(
    getWaveX(penultimate, lastIndex - 1, lastIndex, drift),
    penultimate.y,
    getWaveX(last, lastIndex, lastIndex, drift),
    last.y
  );
}

function drawWaveform() {
  const { width, centerY } = state.dimensions;
  const thicknessBase =
    2.45 +
    state.visuals.volumeSmooth * 7.8 +
    state.visuals.trebleSmooth * 5.6 +
    state.visuals.treblePeak * 2.5 +
    state.visuals.highlightPulse * 2.4;
  const glowWidth = thicknessBase * 2.6;
  const accentWidth = Math.max(1.05, thicknessBase * 0.42);
  const bandGlow = ctx.createLinearGradient(0, centerY, width, centerY);
  const waveformGradient = ctx.createLinearGradient(0, centerY, width, centerY);
  const bloomGradient = ctx.createLinearGradient(0, centerY, width, centerY);
  const accentGradient = ctx.createLinearGradient(0, centerY, width, centerY);

  bandGlow.addColorStop(0, getDynamicColor(-8, 8, 4, 0));
  bandGlow.addColorStop(0.5, getDynamicColor(-8, 10, 10, 0.08 + state.visuals.colorEnergy * 0.06));
  bandGlow.addColorStop(1, getDynamicColor(-8, 8, 4, 0));

  waveformGradient.addColorStop(0, getDynamicColor(22, 12, 4, 0));
  waveformGradient.addColorStop(0.16, getDynamicColor(22, 12, 8, 0.68));
  waveformGradient.addColorStop(0.5, getDynamicColor(-30, 14, 18, 1));
  waveformGradient.addColorStop(0.84, getDynamicColor(74, 12, 14, 0.72));
  waveformGradient.addColorStop(1, getDynamicColor(74, 10, 8, 0));

  bloomGradient.addColorStop(0, getDynamicColor(22, 12, 2, 0));
  bloomGradient.addColorStop(0.26, getDynamicColor(22, 12, 6, 0.18));
  bloomGradient.addColorStop(0.5, getDynamicColor(-30, 14, 10, 0.38));
  bloomGradient.addColorStop(0.74, getDynamicColor(74, 12, 10, 0.2));
  bloomGradient.addColorStop(1, getDynamicColor(74, 10, 4, 0));

  accentGradient.addColorStop(0, "rgba(255, 255, 255, 0)");
  accentGradient.addColorStop(0.5, `rgba(255, 255, 255, ${0.52 + state.visuals.colorEnergy * 0.14})`);
  accentGradient.addColorStop(1, "rgba(255, 255, 255, 0)");

  ctx.save();
  ctx.globalCompositeOperation = "screen";
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  ctx.strokeStyle = bandGlow;
  ctx.lineWidth = thicknessBase * 4.6;
  ctx.shadowBlur = 18 + state.visuals.colorEnergy * 10;
  ctx.shadowColor = getDynamicColor(-16, 10, 8, 0.26);
  traceWaveformPath(0.26);
  ctx.stroke();

  ctx.strokeStyle = bloomGradient;
  ctx.lineWidth = glowWidth;
  ctx.shadowBlur = 24 + state.visuals.trebleSmooth * 28 + state.visuals.treblePeak * 12;
  ctx.shadowColor = getDynamicColor(-30, 12, 12, 0.54);
  traceWaveformPath(0.82);
  ctx.stroke();

  ctx.strokeStyle = waveformGradient;
  ctx.lineWidth = thicknessBase;
  ctx.shadowBlur = 12 + state.visuals.trebleSmooth * 16 + state.visuals.colorEnergy * 5;
  ctx.shadowColor = getDynamicColor(-28, 12, 16, 0.78);
  traceWaveformPath(1);
  ctx.stroke();

  ctx.strokeStyle = accentGradient;
  ctx.lineWidth = accentWidth;
  ctx.shadowBlur = 4 + state.visuals.colorEnergy * 6;
  ctx.shadowColor = "rgba(255, 255, 255, 0.48)";
  traceWaveformPath(1.16);
  ctx.stroke();
  ctx.restore();
}

function drawPortalCore() {
  const { centerX, centerY, minSide } = state.dimensions;
  const idlePulse = state.visuals.idleBreath * state.visuals.idleWeight;
  const bassImpact = Math.pow(clamp(state.visuals.bassSmooth * 1.24, 0, 1), 0.74);
  const laggedImpact = Math.pow(clamp(state.visuals.bassLag * 1.16, 0, 1), 0.82) * 0.45;
  const impulse = Math.max(0, bassImpact - laggedImpact);
  const baseRadius = minSide * 0.118;
  const radius = state.visuals.portalRadius || baseRadius;
  const innerRadius = radius * 0.88;
  const voidRadius = radius * (0.42 + state.visuals.voidPulse * 0.12);
  const softAuraRadius = radius * (1.82 + state.visuals.colorEnergy * 0.68 + impulse * 0.18);

  const softAura = ctx.createRadialGradient(
    centerX,
    centerY,
    radius * 0.14,
    centerX,
    centerY,
    softAuraRadius
  );
  const coreFill = ctx.createLinearGradient(
    centerX - radius,
    centerY - radius,
    centerX + radius,
    centerY + radius
  );
  const innerGlow = ctx.createRadialGradient(
    centerX,
    centerY,
    innerRadius * 0.04,
    centerX,
    centerY,
    innerRadius
  );
  const voidFill = ctx.createRadialGradient(
    centerX,
    centerY,
    voidRadius * 0.04,
    centerX,
    centerY,
    voidRadius
  );

  softAura.addColorStop(0, getDynamicColor(26, 12, 4, 0.16 + state.visuals.colorEnergy * 0.08));
  softAura.addColorStop(0.38, getDynamicColor(-32, 10, 2, 0.12 + state.visuals.colorEnergy * 0.1));
  softAura.addColorStop(0.68, getDynamicColor(78, 8, 8, 0.08 + state.visuals.bassPeak * 0.06));
  softAura.addColorStop(1, "rgba(0, 0, 0, 0)");

  coreFill.addColorStop(0, getDynamicColor(30, 12, 3, 0.96));
  coreFill.addColorStop(0.48, getDynamicColor(-34, 14, 2, 0.99));
  coreFill.addColorStop(1, getDynamicColor(78, 10, 8, 0.98));

  innerGlow.addColorStop(0, `rgba(255, 255, 255, ${0.44 + state.visuals.colorEnergy * 0.16})`);
  innerGlow.addColorStop(0.16, getDynamicColor(-32, 12, 18, 0.34 + state.visuals.colorEnergy * 0.12));
  innerGlow.addColorStop(0.5, getDynamicColor(24, 10, 10, 0.1 + state.visuals.colorEnergy * 0.06));
  innerGlow.addColorStop(1, "rgba(255, 255, 255, 0)");

  voidFill.addColorStop(0, "rgba(1, 2, 8, 0.96)");
  voidFill.addColorStop(0.45, "rgba(2, 3, 14, 0.92)");
  voidFill.addColorStop(1, "rgba(12, 14, 30, 0)");

  ctx.save();
  ctx.globalCompositeOperation = "screen";

  ctx.fillStyle = softAura;
  ctx.beginPath();
  ctx.arc(centerX, centerY, softAuraRadius, 0, TAU);
  ctx.fill();

  for (let index = 0; index < state.ripples.length; index += 1) {
    const ripple = state.ripples[index];
    ctx.globalAlpha = ripple.alpha;
    ctx.lineWidth = ripple.lineWidth;
    ctx.strokeStyle = getDynamicColor(ripple.hueOffset + 52, 12, 10, ripple.alpha);
    ctx.shadowBlur = ripple.blur;
    ctx.shadowColor = getDynamicColor(ripple.hueOffset + 18, 10, 10, ripple.alpha * 0.92);
    ctx.beginPath();
    ctx.arc(centerX, centerY, ripple.radius, 0, TAU);
    ctx.stroke();
  }

  ctx.globalAlpha = 1;
  ctx.shadowBlur = 40 + state.visuals.colorEnergy * 34 + state.visuals.bassPeak * 18;
  ctx.shadowColor = getDynamicColor(18, 12, 10, 0.3 + state.visuals.colorEnergy * 0.14);
  ctx.fillStyle = getDynamicColor(-20, 10, 5, 0.12);
  ctx.beginPath();
  ctx.arc(centerX, centerY, radius * 1.08, 0, TAU);
  ctx.fill();

  ctx.shadowBlur = 18 + state.visuals.colorEnergy * 22 + state.visuals.bassSmooth * 16;
  ctx.shadowColor = getDynamicColor(72, 10, 10, 0.42 + state.visuals.bassPeak * 0.12);
  ctx.fillStyle = coreFill;
  ctx.beginPath();
  ctx.arc(centerX, centerY, radius, 0, TAU);
  ctx.fill();

  ctx.shadowBlur = 0;
  ctx.fillStyle = innerGlow;
  ctx.beginPath();
  ctx.arc(centerX, centerY, innerRadius, 0, TAU);
  ctx.fill();

  ctx.globalCompositeOperation = "source-over";
  ctx.fillStyle = voidFill;
  ctx.beginPath();
  ctx.arc(centerX, centerY, voidRadius, 0, TAU);
  ctx.fill();

  ctx.globalCompositeOperation = "screen";
  ctx.lineWidth = 2 + state.visuals.colorEnergy * 3.8;
  ctx.strokeStyle = getDynamicColor(-28, 12, 18, 0.76 + state.visuals.colorEnergy * 0.12);
  ctx.shadowBlur = 10 + state.visuals.colorEnergy * 14;
  ctx.shadowColor = getDynamicColor(-18, 10, 12, 0.56);
  ctx.beginPath();
  ctx.arc(centerX, centerY, radius * (1.045 + state.visuals.bassSmooth * 0.035), 0, TAU);
  ctx.stroke();

  ctx.globalAlpha = 0.24 + state.visuals.bassPeak * 0.14 + idlePulse * 0.04;
  ctx.lineWidth = 1.5 + state.visuals.colorEnergy * 2.4 + impulse * 1.2;
  ctx.strokeStyle = getDynamicColor(74, 12, 14, 0.78);
  ctx.shadowBlur = 20 + state.visuals.bassPeak * 18;
  ctx.shadowColor = getDynamicColor(70, 10, 10, 0.42);
  ctx.beginPath();
  ctx.arc(centerX, centerY, radius * (1.25 + state.visuals.bassPeak * 0.28), 0, TAU);
  ctx.stroke();

  ctx.globalAlpha = 0.3 + state.visuals.highlightPulse * 0.16;
  ctx.lineWidth = 1 + state.visuals.colorEnergy * 1.8;
  ctx.strokeStyle = getDynamicColor(-8, 10, 16, 0.7);
  ctx.shadowBlur = 9 + state.visuals.colorEnergy * 12;
  ctx.shadowColor = getDynamicColor(-8, 8, 14, 0.4);
  ctx.beginPath();
  ctx.arc(centerX, centerY, radius * (0.72 + laggedImpact * 0.08), 0, TAU);
  ctx.stroke();
  ctx.restore();
}

function drawHighlightAccents(time) {
  const { width, height, centerX, centerY, minSide } = state.dimensions;
  const shimmer = (Math.sin(time * 0.00135) + 1) * 0.5;
  const beamHeight = minSide * 0.03;
  const beam = ctx.createLinearGradient(0, centerY, width, centerY);
  const specular = ctx.createRadialGradient(
    centerX - minSide * 0.04,
    centerY - minSide * 0.05,
    minSide * 0.01,
    centerX - minSide * 0.04,
    centerY - minSide * 0.05,
    minSide * 0.18
  );
  const halo = ctx.createRadialGradient(
    centerX,
    centerY,
    minSide * 0.02,
    centerX,
    centerY,
    minSide * 0.44
  );

  beam.addColorStop(0, getDynamicColor(-10, 8, 10, 0));
  beam.addColorStop(0.5, getDynamicColor(-10, 10, 16, 0.05 + state.visuals.highlightPulse * 0.04));
  beam.addColorStop(1, getDynamicColor(-10, 8, 10, 0));

  specular.addColorStop(
    0,
    `rgba(255, 255, 255, ${0.16 + shimmer * 0.18 + state.visuals.highlightPulse * 0.08})`
  );
  specular.addColorStop(0.28, getDynamicColor(-28, 10, 18, 0.18 + state.visuals.colorEnergy * 0.08));
  specular.addColorStop(1, "rgba(255, 255, 255, 0)");

  halo.addColorStop(0, getDynamicColor(18, 10, 12, 0.05 + state.visuals.colorEnergy * 0.05));
  halo.addColorStop(0.55, getDynamicColor(72, 8, 10, 0.03 + state.visuals.highlightPulse * 0.04));
  halo.addColorStop(1, "rgba(0, 0, 0, 0)");

  ctx.save();
  ctx.globalCompositeOperation = "screen";
  ctx.fillStyle = beam;
  ctx.fillRect(0, centerY - beamHeight * 0.5, width, beamHeight);
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = specular;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();
}

function drawVignette() {
  const { width, height } = state.dimensions;
  const vignette = ctx.createRadialGradient(
    width * 0.5,
    height * 0.5,
    Math.min(width, height) * 0.22,
    width * 0.5,
    height * 0.5,
    Math.max(width, height) * 0.78
  );

  vignette.addColorStop(0, "rgba(0, 0, 0, 0)");
  vignette.addColorStop(0.72, "rgba(0, 0, 0, 0.04)");
  vignette.addColorStop(1, "rgba(0, 0, 0, 0.28)");

  ctx.save();
  ctx.globalCompositeOperation = "source-over";
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();
}

function drawScene(time = performance.now()) {
  clearWithTrail();
  drawVoidDepth(time);
  drawParticles(false, time);
  drawWaveform();
  drawPortalCore();
  drawParticles(true, time);
  drawHighlightAccents(time);
  drawVignette();
}

function renderFrame(time = performance.now()) {
  if (!ctx) {
    return;
  }

  const delta = state.lastFrameTime
    ? clamp((time - state.lastFrameTime) / 16.667, 0.7, 1.85)
    : 1;
  state.lastFrameTime = time;

  processAudioData(delta);
  updateVisualState(delta, time);
  drawScene(time);

  state.animationFrame = window.requestAnimationFrame(renderFrame);
}

async function stopExperience(message = "Visualizer stopped.") {
  if (!state.running && !state.starting && !state.stream) {
    return;
  }

  state.running = false;
  state.starting = false;
  await teardownAudio();
  showRetryState(message);
}

async function startExperience() {
  if (state.starting || state.running) {
    return;
  }

  state.starting = true;
  setStartButton("Preparing...", true);
  setStatus("Requesting immersive mode...", "info");
  updateFullscreenUi();

  try {
    await enterFullscreen();
    setStatus("Choose a browser tab and enable audio sharing.", "info");

    const stream = await initAudioCapture();

    setStatus("Connecting audio universe...", "info");
    await initAudioPipeline(stream);
    bindCaptureLifecycle(stream);
    resetReactiveState();

    state.running = true;
    state.starting = false;
    setHelperText(DEFAULT_HELPER_TEXT);
    setStartButton(START_LABEL, false);
    setStatus("", "info");
    updateUiState();
    updateFullscreenUi();
    setLiveStatus("Visualizer running.");
  } catch (error) {
    console.error(error);
    await teardownAudio();
    showRetryState(getUserFacingError(error));
  }
}

function wireUi() {
  startButton.addEventListener("click", () => {
    void startExperience();
  });

  fullscreenButton.addEventListener("click", async () => {
    fullscreenButton.disabled = true;

    try {
      await enterFullscreen();
    } finally {
      fullscreenButton.disabled = false;
      updateFullscreenUi();
    }
  });

  window.addEventListener("resize", handleResize);
  document.addEventListener("fullscreenchange", updateFullscreenUi);
  document.addEventListener("fullscreenerror", updateFullscreenUi);
}

function initApp() {
  setupCanvas();
  wireUi();
  showReadyState("");
}

initApp();
