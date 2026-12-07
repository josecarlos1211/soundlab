
// ==========================================
// SOUNDLAB 2.0 — AUDIO ENGINE
// ==========================================

const audio = document.getElementById("audioPlayer");
const fileInput = document.getElementById("audioFile");
const dropZone = document.getElementById("dropZone");
const canvas = document.getElementById("visualizer");
const ctx = canvas.getContext("2d");

// Elementos da interface
const playBtn = document.getElementById("playBtn");
const stopBtn = document.getElementById("stopBtn");
const restartBtn = document.getElementById("restartBtn");
const seekBar = document.getElementById("seekBar");
const volumeBar = document.getElementById("volumeBar");
const muteBtn = document.getElementById("muteBtn");

const trackName = document.getElementById("trackName");
const trackDetails = document.getElementById("trackDetails");
const trackFormat = document.getElementById("trackFormat");
const currentTime = document.getElementById("currentTime");
const duration = document.getElementById("duration");

const systemStatus = document.getElementById("systemStatus");
const playState = document.getElementById("playState");
const visualizerStatus = document.getElementById("visualizerStatus");
const visualizerModeLabel = document.getElementById("visualizerModeLabel");

const eqBands = document.getElementById("eqBands");
const presetSelect = document.getElementById("presetSelect");

// ==========================================
// CONFIGURAÇÕES
// ==========================================

const frequencies = [
  31, 62, 125, 250, 500,
  1000, 2000, 4000, 8000, 16000
];

const frequencyLabels = [
  "31", "62", "125", "250", "500",
  "1K", "2K", "4K", "8K", "16K"
];

const presets = {
  flat:       [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  bass:       [8, 7, 5, 3, 0, -1, 0, 1, 2, 2],
  electronic: [5, 4, 1, -2, -1, 1, 3, 4, 5, 5],
  vocal:      [-3, -2, 0, 2, 4, 5, 4, 2, 0, -1],
  rock:       [5, 3, -2, -3, 1, 3, 5, 5, 3, 3],
  treble:     [-2, -2, -1, 0, 0, 1, 3, 5, 7, 8],
  night:      [3, 2, 1, 0, 1, 2, 1, 0, -1, -2]
};

let audioContext = null;
let analyser = null;
let filters = [];
let compressor = null;

let mediaSource = null;
let microphoneSource = null;
let microphoneStream = null;

let currentMode = "file";
let visualMode = "circular";
let currentFileURL = null;

let audioReady = false;
let enhanced = false;
let isMuted = false;
let previousVolume = 0.8;

let animationId = null;
let frequencyData = null;
let timeData = null;

// ==========================================
// UTILITÁRIOS
// ==========================================

function showToast(message) {
  const toast = document.getElementById("toast");

  toast.textContent = message;
  toast.classList.add("show");

  clearTimeout(showToast.timeout);

  showToast.timeout = setTimeout(() => {
    toast.classList.remove("show");
  }, 2600);
}

function formatTime(seconds) {
  if (!Number.isFinite(seconds)) return "00:00";

  const minutes = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);

  return (
    String(minutes).padStart(2, "0") +
    ":" +
    String(secs).padStart(2, "0")
  );
}

function setStatus(message) {
  systemStatus.textContent = message;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

// ==========================================
// INICIALIZAÇÃO DO AUDIO ENGINE
// ==========================================

async function initAudio() {
  if (audioContext) {
    if (audioContext.state === "suspended") {
      await audioContext.resume();
    }
    return;
  }

  const AudioContextClass =
    window.AudioContext || window.webkitAudioContext;

  if (!AudioContextClass) {
    showToast("Seu navegador não suporta Web Audio API.");
    throw new Error("Web Audio API não disponível.");
  }

  audioContext = new AudioContextClass();

  analyser = audioContext.createAnalyser();
  analyser.fftSize = 2048;
  analyser.smoothingTimeConstant = 0.82;

  compressor = audioContext.createDynamicsCompressor();
  compressor.threshold.value = 0;
  compressor.knee.value = 20;
  compressor.ratio.value = 4;
  compressor.attack.value = 0.01;
  compressor.release.value = 0.2;

  // Criar as 10 bandas do equalizador
  filters = frequencies.map((frequency, index) => {
    const filter = audioContext.createBiquadFilter();

    filter.type = "peaking";
    filter.frequency.value = frequency;
    filter.Q.value = 1.0;
    filter.gain.value = 0;

    return filter;
  });

  // Conectar filtros em sequência
  for (let i = 0; i < filters.length - 1; i++) {
    filters[i].connect(filters[i + 1]);
  }

  filters[filters.length - 1].connect(compressor);
  compressor.connect(analyser);

  frequencyData = new Uint8Array(analyser.frequencyBinCount);
  timeData = new Uint8Array(analyser.fftSize);

  audioReady = true;

  document.getElementById("sampleRate").textContent =
    (audioContext.sampleRate / 1000).toFixed(1) + " kHz";

  setStatus("AUDIO ENGINE ONLINE");

  resizeCanvas();
  startVisualizer();
}

// ==========================================
// CONEXÃO DAS FONTES DE ÁUDIO
// ==========================================

function disconnectSources() {
  if (mediaSource) {
    try {
      mediaSource.disconnect();
    } catch (error) {}
  }

  if (microphoneSource) {
    try {
      microphoneSource.disconnect();
    } catch (error) {}
  }

  if (analyser) {
    try {
      analyser.disconnect();
    } catch (error) {}
  }
}

function connectFileSource() {
  if (!audioReady) return;

  if (!mediaSource) {
    mediaSource = audioContext.createMediaElementSource(audio);
  }

  disconnectSources();

  mediaSource.connect(filters[0]);
  analyser.connect(audioContext.destination);

  currentMode = "file";

  document.getElementById("audioSource").textContent = "FILE";
  document.getElementById("fileModeBtn").classList.add("active");
  document.getElementById("micModeBtn").classList.remove("active");

  visualizerStatus.textContent = "FILE AUDIO";
}

async function connectMicrophone() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    throw new Error(
      "Microfone indisponível. Use HTTPS ou localhost."
    );
  }

  await initAudio();

  if (microphoneStream) {
    stopMicrophone();
  }

  microphoneStream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false
    }
  });

  microphoneSource =
    audioContext.createMediaStreamSource(microphoneStream);

  audio.pause();
  disconnectSources();

  // IMPORTANTE:
  // O microfone vai para o equalizador e analisador,
  // mas NÃO será conectado aos alto-falantes.
  // Isso evita realimentação de áudio.
  microphoneSource.connect(filters[0]);

  currentMode = "mic";

  document.getElementById("audioSource").textContent = "MIC INPUT";
  document.getElementById("fileModeBtn").classList.remove("active");
  document.getElementById("micModeBtn").classList.add("active");

  document.getElementById("micNote").textContent =
    "Microfone ativo. O áudio está sendo analisado sem retorno aos alto-falantes.";

  playState.textContent = "● LIVE INPUT";
  playState.classList.add("playing");

  visualizerStatus.textContent = "LIVE MICROPHONE";
  setStatus("MICROPHONE ACTIVE");

  showToast("Microfone conectado!");
  startVisualizer();
}

function stopMicrophone() {
  if (microphoneStream) {
    microphoneStream.getTracks().forEach(track => track.stop());
    microphoneStream = null;
  }

  if (microphoneSource) {
    try {
      microphoneSource.disconnect();
    } catch (error) {}

    microphoneSource = null;
  }

  if (analyser) {
    try {
      analyser.disconnect();
    } catch (error) {}
  }

  currentMode = "file";

  document.getElementById("micNote").textContent =
    "O microfone solicitará permissão do navegador.";

  document.getElementById("audioSource").textContent =
    audio.src ? "FILE" : "NONE";

  document.getElementById("fileModeBtn").classList.add("active");
  document.getElementById("micModeBtn").classList.remove("active");

  if (mediaSource && audio.src) {
    mediaSource.connect(filters[0]);
    analyser.connect(audioContext.destination);
  }

  playState.classList.remove("playing");
  playState.textContent = audio.src ? "● FILE MODE" : "● STANDBY";

  visualizerStatus.textContent = "WAITING FOR AUDIO";

  setStatus("SYSTEM READY");
}

// ==========================================
// CARREGAR ARQUIVO
// ==========================================

function loadAudio(file) {
  if (!file) return;

  if (!file.type.startsWith("audio/")) {
    showToast("Selecione um arquivo de áudio válido.");
    return;
  }

  if (currentFileURL) {
    URL.revokeObjectURL(currentFileURL);
  }

  stopMicrophone();

  audio.pause();

  currentFileURL = URL.createObjectURL(file);
  audio.src = currentFileURL;
  audio.load();

  const name = file.name;
  const extension = name.includes(".")
    ? name.split(".").pop().toUpperCase()
    : "AUDIO";

  trackName.textContent = name;
  trackDetails.textContent =
    "Arquivo local · " + (file.size / (1024 * 1024)).toFixed(2) + " MB";

  trackFormat.textContent = extension;

  document.getElementById("trackArt").classList.add("loaded");

  setStatus("FILE LOADED");
  showToast("Áudio carregado com sucesso!");

  initAudio().then(() => {
    connectFileSource();
  }).catch(error => {
    console.error(error);
  });
}

fileInput.addEventListener("change", event => {
  loadAudio(event.target.files[0]);
  fileInput.value = "";
});

// Arrastar e soltar
dropZone.addEventListener("dragover", event => {
  event.preventDefault();
  dropZone.classList.add("dragover");
});

dropZone.addEventListener("dragleave", () => {
  dropZone.classList.remove("dragover");
});

dropZone.addEventListener("drop", event => {
  event.preventDefault();
  dropZone.classList.remove("dragover");

  const file = event.dataTransfer.files[0];
  loadAudio(file);
});

// ==========================================
// PLAYER
// ==========================================

async function playAudio() {
  if (currentMode === "mic") {
    showToast("O microfone já está em modo ao vivo.");
    return;
  }

  if (!audio.src) {
    showToast("Primeiro importe um arquivo de áudio.");
    return;
  }

  try {
    await initAudio();
    connectFileSource();

    await audio.play();

    playBtn.textContent = "Ⅱ";
    playState.textContent = "● PLAYING";
    playState.classList.add("playing");

    visualizerStatus.textContent = "AUDIO PLAYING";
    setStatus("PLAYBACK ACTIVE");

  } catch (error) {
    console.error(error);
    showToast("Não foi possível reproduzir o áudio.");
  }
}

function pauseAudio() {
  audio.pause();

  playBtn.textContent = "▶";
  playState.textContent = "● PAUSED";
  playState.classList.remove("playing");

  setStatus("PLAYBACK PAUSED");
}

playBtn.addEventListener("click", () => {
  if (audio.paused) {
    playAudio();
  } else {
    pauseAudio();
  }
});

stopBtn.addEventListener("click", () => {
  audio.pause();
  audio.currentTime = 0;

  playBtn.textContent = "▶";
  playState.textContent = "● STOPPED";
  playState.classList.remove("playing");

  updatePlayer();
});

restartBtn.addEventListener("click", () => {
  if (!audio.src) return;

  audio.currentTime = 0;
  playAudio();
});

audio.addEventListener("ended", () => {
  playBtn.textContent = "▶";
  playState.textContent = "● FINISHED";
  playState.classList.remove("playing");
});

audio.addEventListener("loadedmetadata", updatePlayer);

audio.addEventListener("timeupdate", updatePlayer);

function updatePlayer() {
  const current = audio.currentTime || 0;
  const total = audio.duration || 0;

  currentTime.textContent = formatTime(current);
  duration.textContent = formatTime(total);

  if (total > 0) {
    seekBar.value = (current / total) * 1000;
  } else {
    seekBar.value = 0;
  }
}

seekBar.addEventListener("input", () => {
  if (audio.duration && currentMode === "file") {
    audio.currentTime =
      (Number(seekBar.value) / 1000) * audio.duration;
  }
});

// Volume
audio.volume = 0.8;

volumeBar.addEventListener("input", () => {
  audio.volume = Number(volumeBar.value) / 100;

  if (audio.volume > 0) {
    isMuted = false;
    muteBtn.textContent = "🔊";
  }
});

muteBtn.addEventListener("click", () => {
  if (isMuted) {
    audio.volume = previousVolume;
    volumeBar.value = previousVolume * 100;
    muteBtn.textContent = "🔊";
    isMuted = false;
  } else {
    previousVolume = audio.volume;
    audio.volume = 0;
    volumeBar.value = 0;
    muteBtn.textContent = "🔇";
    isMuted = true;
  }
});

// ==========================================
// MICROFONE
// ==========================================

document.getElementById("micModeBtn").addEventListener("click", async () => {
  if (currentMode === "mic") {
    stopMicrophone();
    return;
  }

  try {
    await connectMicrophone();
  } catch (error) {
    console.error(error);
    showToast("Não foi possível acessar o microfone: " + error.message);
    stopMicrophone();
  }
});

document.getElementById("fileModeBtn").addEventListener("click", () => {
  if (currentMode === "mic") {
    stopMicrophone();
  }

  if (audio.src) {
    connectFileSource();
  } else {
    currentMode = "file";
    document.getElementById("fileModeBtn").classList.add("active");
    document.getElementById("micModeBtn").classList.remove("active");
  }
});

document.getElementById("micShortcut").addEventListener("click", async () => {
  if (currentMode === "mic") {
    stopMicrophone();
    return;
  }

  try {
    await connectMicrophone();
  } catch (error) {
    console.error(error);
    showToast("Não foi possível acessar o microfone.");
    stopMicrophone();
  }
});

// ==========================================
// EQUALIZADOR
// ==========================================

function createEqualizer() {
  eqBands.innerHTML = "";

  frequencies.forEach((frequency, index) => {
    const band = document.createElement("div");
    band.className = "eq-band";

    const value = document.createElement("span");
    value.className = "eq-value";
    value.textContent = "0 dB";

    const sliderWrap = document.createElement("div");
    sliderWrap.className = "eq-slider-wrap";

    const slider = document.createElement("input");
    slider.type = "range";
    slider.className = "eq-slider";
    slider.min = -12;
    slider.max = 12;
    slider.step = 0.5;
    slider.value = 0;
    slider.setAttribute("aria-label", "Equalizador " + frequency + " Hz");

    slider.addEventListener("input", () => {
      const gain = Number(slider.value);

      if (filters[index]) {
        filters[index].gain.setTargetAtTime(
          gain,
          audioContext.currentTime,
          0.015
        );
      }

      value.textContent =
        (gain > 0 ? "+" : "") + gain.toFixed(1) + " dB";

      presetSelect.value = "flat";
      updatePresetSelection();
    });

    sliderWrap.appendChild(slider);

    const label = document.createElement("span");
    label.className = "eq-frequency";
    label.textContent = frequencyLabels[index];

    band.appendChild(value);
    band.appendChild(sliderWrap);
    band.appendChild(label);

    eqBands.appendChild(band);
  });
}

function setEqualizer(values) {
  const sliders = document.querySelectorAll(".eq-slider");
  const labels = document.querySelectorAll(".eq-value");

  values.forEach((gain, index) => {
    if (filters[index] && audioContext) {
      filters[index].gain.setTargetAtTime(
        gain,
        audioContext.currentTime,
        0.03
      );
    }

    sliders[index].value = gain;

    labels[index].textContent =
      (gain > 0 ? "+" : "") + gain.toFixed(1) + " dB";
  });
}

function updatePresetSelection() {
  const selected = presetSelect.value;

  presetSelect.style.borderColor =
    selected === "flat"
      ? "rgba(145,165,210,.12)"
      : "rgba(55,232,224,.45)";
}

presetSelect.addEventListener("change", () => {
  const preset = presets[presetSelect.value];

  if (preset) {
    if (!audioReady) {
      initAudio().then(() => setEqualizer(preset));
    } else {
      setEqualizer(preset);
    }

    updatePresetSelection();
    showToast("Preset aplicado: " + presetSelect.options[presetSelect.selectedIndex].text);
  }
});

document.getElementById("resetEq").addEventListener("click", () => {
  presetSelect.value = "flat";

  if (!audioReady) {
    initAudio().then(() => setEqualizer(presets.flat));
  } else {
    setEqualizer(presets.flat);
  }

  updatePresetSelection();
  showToast("Equalizador reiniciado.");
});

// ==========================================
// SOUND ENHANCE
// ==========================================

document.getElementById("enhanceBtn").addEventListener("click", async () => {
  await initAudio();

  enhanced = !enhanced;

  const toggle = document.getElementById("enhanceToggle");
  toggle.classList.toggle("active", enhanced);

  if (enhanced) {
    compressor.threshold.setTargetAtTime(
      -24, audioContext.currentTime, 0.05
    );
    compressor.ratio.setTargetAtTime(
      5, audioContext.currentTime, 0.05
    );

    showToast("Sound Enhance ativado!");
  } else {
    compressor.threshold.setTargetAtTime(
      0, audioContext.currentTime, 0.05
    );
    compressor.ratio.setTargetAtTime(
      4, audioContext.currentTime, 0.05
    );

    showToast("Sound Enhance desativado.");
  }
});

document.getElementById("monoBtn").addEventListener("click", () => {
  presetSelect.value = "flat";

  if (!audioReady) {
    initAudio().then(() => setEqualizer(presets.flat));
  } else {
    setEqualizer(presets.flat);
  }

  updatePresetSelection();
  showToast("Equalizador restaurado.");
});

document.getElementById("themeInfo").addEventListener("click", () => {
  showToast("SoundLab 2.0 — Your personal audio studio.");
});

// ==========================================
// VISUALIZER — MODOS
// ==========================================

document.querySelectorAll(".mode-button").forEach(button => {
  button.addEventListener("click", () => {
    document.querySelectorAll(".mode-button").forEach(item => {
      item.classList.remove("active");
    });

    button.classList.add("active");
    visualMode = button.dataset.mode;

    const labels = {
      circular: "SPECTRUM / CIRCULAR",
      bars: "SPECTRUM / BARS",
      wave: "SIGNAL / WAVEFORM"
    };

    visualizerModeLabel.textContent = labels[visualMode];
  });
});

// ==========================================
// CANVAS RESPONSIVO
// ==========================================

let canvasWidth = 0;
let canvasHeight = 0;

function resizeCanvas() {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  canvasWidth = rect.width;
  canvasHeight = rect.height;

  canvas.width = Math.floor(rect.width * dpr);
  canvas.height = Math.floor(rect.height * dpr);

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

window.addEventListener("resize", resizeCanvas);

const particles = Array.from({ length: 35 }, () => ({
  x: Math.random(),
  y: Math.random(),
  size: Math.random() * 2 + 0.5,
  speed: Math.random() * 0.0008 + 0.0002,
  phase: Math.random() * Math.PI * 2
}));

function drawParticles(intensity) {
  particles.forEach(particle => {
    particle.phase += particle.speed * 10;

    const x = particle.x * canvasWidth;
    const y =
      (particle.y + Math.sin(particle.phase) * 0.012) *
      canvasHeight;

    const alpha = 0.15 + intensity * 0.55;

    ctx.beginPath();
    ctx.arc(
      x,
      y,
      particle.size + intensity * 1.2,
      0,
      Math.PI * 2
    );

    ctx.fillStyle = `rgba(55, 232, 224, ${alpha})`;
    ctx.fill();
  });
}

// ==========================================
// VISUALIZER PRINCIPAL
// ==========================================

function startVisualizer() {
  if (animationId) {
    cancelAnimationFrame(animationId);
  }

  function render() {
    animationId = requestAnimationFrame(render);

    if (!canvasWidth || !canvasHeight) return;

    ctx.clearRect(0, 0, canvasWidth, canvasHeight);

    let intensity = 0;

    if (analyser && frequencyData && timeData) {
      analyser.getByteFrequencyData(frequencyData);
      analyser.getByteTimeDomainData(timeData);

      let sum = 0;

      for (let i = 0; i < frequencyData.length; i++) {
        sum += frequencyData[i];
      }

      intensity = sum / frequencyData.length / 255;
    }

    drawParticles(intensity);

    if (visualMode === "circular") {
      drawCircular(intensity);
    } else if (visualMode === "bars") {
      drawBars(intensity);
    } else {
      drawWave(intensity);
    }

    updateMetrics();
  }

  render();
}

// ==========================================
// MODO CIRCULAR
// ==========================================

function drawCircular(intensity) {
  const cx = canvasWidth / 2;
  const cy = canvasHeight / 2;

  const baseRadius = Math.min(canvasWidth, canvasHeight) * 0.19;

  // Anel externo
  ctx.beginPath();
  ctx.arc(cx, cy, baseRadius, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(55,232,224,.15)";
  ctx.lineWidth = 1;
  ctx.stroke();

  // Anel interno
  ctx.beginPath();
  ctx.arc(cx, cy, baseRadius * 0.67, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(155,120,255,.2)";
  ctx.lineWidth = 1;
  ctx.stroke();

  // Barras circulares
  const count = 100;

  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 - Math.PI / 2;

    const dataIndex = Math.floor(
      (i / count) * (frequencyData?.length || 1)
    );

    const value = frequencyData ? frequencyData[dataIndex] / 255 : 0;

    const length = 5 + value * 75;
    const inner = baseRadius;
    const outer = inner + length;

    const x1 = cx + Math.cos(angle) * inner;
    const y1 = cy + Math.sin(angle) * inner;
    const x2 = cx + Math.cos(angle) * outer;
    const y2 = cy + Math.sin(angle) * outer;

    const gradient = ctx.createLinearGradient(x1, y1, x2, y2);
    gradient.addColorStop(0, "#37e8e0");
    gradient.addColorStop(1, "#9b78ff");

    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);

    ctx.strokeStyle = gradient;
    ctx.lineWidth = 2;
    ctx.lineCap = "round";
    ctx.stroke();
  }

  // Centro luminoso
  const glow = ctx.createRadialGradient(
    cx, cy, 2, cx, cy, baseRadius * 0.65
  );

  glow.addColorStop(0, "rgba(55,232,224,.15)");
  glow.addColorStop(1, "rgba(55,232,224,0)");

  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, baseRadius * 0.65, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#e9ffff";
  ctx.font = "bold 22px Inter";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("SL", cx, cy);

  ctx.fillStyle = "rgba(55,232,224,.7)";
  ctx.font = "9px monospace";
  ctx.fillText("SOUNDLAB", cx, cy + 23);
}

// ==========================================
// MODO BARRAS
// ==========================================

function drawBars(intensity) {
  const count = 72;
  const gap = 3;
  const barWidth = Math.max(
    2,
    (canvasWidth - gap * (count - 1)) / count
  );

  const centerY = canvasHeight * 0.52;

  for (let i = 0; i < count; i++) {
    const dataIndex = Math.floor(
      (i / count) * (frequencyData?.length || 1)
    );

    const value = frequencyData ? frequencyData[dataIndex] / 255 : 0;

    const height = 5 + value * canvasHeight * 0.72;
    const x = i * (barWidth + gap);
    const y = centerY - height / 2;

    const gradient = ctx.createLinearGradient(
      0, y, 0, y + height
    );

    gradient.addColorStop(0, "#9b78ff");
    gradient.addColorStop(.5, "#37e8e0");
    gradient.addColorStop(1, "#9b78ff");

    ctx.fillStyle = gradient;

    ctx.beginPath();
    ctx.roundRect(
      x,
      y,
      barWidth,
      height,
      4
    );
    ctx.fill();
  }

  ctx.strokeStyle = "rgba(55,232,224,.12)";
  ctx.beginPath();
  ctx.moveTo(0, centerY);
  ctx.lineTo(canvasWidth, centerY);
  ctx.stroke();
}

// ==========================================
// MODO ONDA
// ==========================================

function drawWave(intensity) {
  if (!timeData) return;

  const middle = canvasHeight / 2;

  ctx.beginPath();

  for (let i = 0; i < timeData.length; i++) {
    const x = (i / (timeData.length - 1)) * canvasWidth;

    const value = (timeData[i] - 128) / 128;
    const y = middle + value * canvasHeight * 0.38;

    if (i === 0) {
      ctx.moveTo(x, y);
    } else {
      ctx.lineTo(x, y);
    }
  }

  const gradient = ctx.createLinearGradient(
    0, 0, canvasWidth, 0
  );

  gradient.addColorStop(0, "#9b78ff");
  gradient.addColorStop(.5, "#37e8e0");
  gradient.addColorStop(1, "#ff5cc8");

  ctx.strokeStyle = gradient;
  ctx.lineWidth = 2.2;
  ctx.shadowColor = "#37e8e0";
  ctx.shadowBlur = 12;
  ctx.stroke();
  ctx.shadowBlur = 0;

  // Linha central
  ctx.beginPath();
  ctx.moveTo(0, middle);
  ctx.lineTo(canvasWidth, middle);
  ctx.strokeStyle = "rgba(55,232,224,.13)";
  ctx.lineWidth = 1;
  ctx.stroke();
}

// ==========================================
// ANÁLISE DE FREQUÊNCIAS
// ==========================================

function getAverage(start, end) {
  if (!frequencyData || !analyser) return 0;

  const nyquist = audioContext.sampleRate / 2;

  const startIndex = Math.floor(
    (start / nyquist) * frequencyData.length
  );

  const endIndex = Math.min(
    frequencyData.length - 1,
    Math.ceil((end / nyquist) * frequencyData.length)
  );

  let total = 0;
  let count = 0;

  for (let i = startIndex; i <= endIndex; i++) {
    total += frequencyData[i];
    count++;
  }

  return count ? total / count / 255 : 0;
}

function updateMetric(valueId, meterId, value) {
  const percentage = Math.round(value * 100);

  document.getElementById(valueId).textContent =
    percentage + "%";

  document.getElementById(meterId).style.width =
    percentage + "%";
}

function updateMetrics() {
  if (!analyser || !frequencyData) return;

  const low = getAverage(20, 250);
  const mid = getAverage(250, 4000);
  const high = getAverage(4000, 16000);

  updateMetric("lowValue", "lowMeter", low);
  updateMetric("midValue", "midMeter", mid);
  updateMetric("highValue", "highMeter", high);

  const peak = Math.max(...frequencyData) / 255;

  document.getElementById("peakValue").textContent =
    Math.round(peak * 100) + "%";

  // Frequência dominante aproximada
  let maxIndex = 0;

  for (let i = 1; i < frequencyData.length; i++) {
    if (frequencyData[i] > frequencyData[maxIndex]) {
      maxIndex = i;
    }
  }

  const frequency =
    maxIndex * audioContext.sampleRate / analyser.fftSize;

  document.getElementById("visualizerFrequency").textContent =
    frequency >= 1000
      ? (frequency / 1000).toFixed(1) + " kHz"
      : Math.round(frequency) + " Hz";
}

// ==========================================
// INICIALIZAÇÃO DA INTERFACE
// ==========================================

createEqualizer();
resizeCanvas();

audio.addEventListener("play", () => {
  if (currentMode === "file") {
    playBtn.textContent = "Ⅱ";
    playState.textContent = "● PLAYING";
    playState.classList.add("playing");
  }
});

audio.addEventListener("pause", () => {
  if (currentMode === "file" && !audio.ended) {
    playBtn.textContent = "▶";
    playState.textContent = "● PAUSED";
    playState.classList.remove("playing");
  }
});

window.addEventListener("beforeunload", () => {
  if (currentFileURL) {
    URL.revokeObjectURL(currentFileURL);
  }

  if (microphoneStream) {
    microphoneStream.getTracks().forEach(track => track.stop());
  }
});

// Iniciar animação visual mesmo sem áudio
startVisualizer();

console.log("SoundLab 2.0 carregado com sucesso.");
