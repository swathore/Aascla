const sheet = document.getElementById("sheet");
const letters = Array.from(document.querySelectorAll("#word span"));
const statusEl = document.getElementById("weightValue");

let audioStarted = false;
let analyserLeft, analyserRight;
let dataLeft, dataRight;

// Livello audio smussato per i due lati
let smoothLeft = 0;
let smoothRight = 0;

// Stato fisico a molla per ciascuna lettera (come se fosse appesa a un filo)
const letterStates = letters.map((_, index) => ({
  y: 0,           // altezza attuale (0 = in basso, 1 = in alto)
  vy: 0,          // velocità verticale
  // Leggera variazione di tensione del filo per ogni lettera
  stiffness: 0.035 + index * 0.003,
  damping: 0.82
}));

function getRMS(analyser, buffer) {
  analyser.getFloatTimeDomainData(buffer);
  let sum = 0;
  for (let i = 0; i < buffer.length; i++) {
    sum += buffer[i] * buffer[i];
  }
  return Math.sqrt(sum / buffer.length);
}

async function initAudio() {
  if (audioStarted) return;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 2,
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false
      }
    });

    const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const source = audioCtx.createMediaStreamSource(stream);
    const splitter = audioCtx.createChannelSplitter(2);

    analyserLeft = audioCtx.createAnalyser();
    analyserRight = audioCtx.createAnalyser();
    analyserLeft.fftSize = 512;
    analyserRight.fftSize = 512;

    source.connect(splitter);
    splitter.connect(analyserLeft, 0);
    splitter.connect(analyserRight, source.channelCount > 1 ? 1 : 0);

    dataLeft = new Float32Array(analyserLeft.fftSize);
    dataRight = new Float32Array(analyserRight.fftSize);

    audioStarted = true;
    animate();
  } catch (err) {
    statusEl.textContent = "Errore microfono: consenti l'accesso";
    console.error(err);
  }
}

window.addEventListener("pointerdown", initAudio, { once: true });
initAudio();

function animate() {
  requestAnimationFrame(animate);
  if (!audioStarted) return;

  const rawLeft = Math.min(1, getRMS(analyserLeft, dataLeft) * 6.5);
  const rawRight = Math.min(1, getRMS(analyserRight, dataRight) * 6.5);

  // Filtro morbido sul segnale audio in ingresso
  smoothLeft += (rawLeft - smoothLeft) * 0.14;
  smoothRight += (rawRight - smoothRight) * 0.14;

  statusEl.textContent = `Vol SX: ${Math.round(smoothLeft * 100)}% | DX: ${Math.round(smoothRight * 100)}%`;

  // Escursione verticale massima (80% dell'altezza del foglio)
  const maxLift = sheet.clientHeight * 0.80;
  const count = letters.length;

  letters.forEach((span, index) => {
    const state = letterStates[index];

    // t = 0 (C a sinistra) -> t = 1 (O a destra)
    const t = count > 1 ? index / (count - 1) : 0.5;

    // Altezza bersaglio tirata dal filo sinistro e dal filo destro
    const targetY = smoothLeft * (1 - t) + smoothRight * t;

    // Fisica della molla: accelera verso targetY e smorza l'oscillazione
    const force = (targetY - state.y) * state.stiffness;
    state.vy = (state.vy + force) * state.damping;
    state.y += state.vy;

    // L'inclinazione della lettera dipende dalla differenza tra i due fili vicini
    const prevY = index > 0 ? letterStates[index - 1].y : state.y;
    const nextY = index < count - 1 ? letterStates[index + 1].y : state.y;
    const slope = (prevY - nextY) * 28;

    const liftPx = -state.y * maxLift;
    const clampedEnergy = Math.max(0, Math.min(1, state.y));

    const wght = Math.round(750 - clampedEnergy * 620);
    const wdth = Math.round(75 + clampedEnergy * 25);

    span.style.transform = `translateY(${liftPx.toFixed(2)}px) rotate(${slope.toFixed(2)}deg)`;
    span.style.fontVariationSettings = `"ital" 0, "wdth" ${wdth}, "wght" ${wght}`;
  });
}