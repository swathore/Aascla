import {
  FaceLandmarker,
  FilesetResolver
} from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14";

const sheet = document.getElementById("sheet");
const circleContainer = document.getElementById("circleText");
const statusEl = document.getElementById("statusValue");
const video = document.getElementById("video");
const canvas = document.getElementById("overlay");
const ctx = canvas.getContext("2d");

// Frase scritta lungo il perimetro del cerchio (con bullet separatore)
const PHRASE = "APRI LA BOCCA PER ESPANDERE IL CERCHIO • ";
const chars = PHRASE.split("");

// Crea gli span per ogni carattere della frase
const letterNodes = chars.map((ch, i) => {
  const span = document.createElement("span");
  span.textContent = ch;
  circleContainer.appendChild(span);
  return {
    el: span,
    baseAngle: (i / chars.length) * Math.PI * 2 - Math.PI / 2,
    jitter: 0.88 + ((i * 7) % 5) * 0.06
  };
});

let faceLandmarker;
let targetOpenness = 0;
let currentOpenness = 0;
let velocity = 0;
let rotationOffset = 0;

async function initFaceTracking() {
  try {
    const vision = await FilesetResolver.forVisionTasks(
      "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm"
    );

    faceLandmarker = await FaceLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath:
          "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",
        delegate: "GPU"
      },
      runningMode: "VIDEO",
      numFaces: 1
    });

    const stream = await navigator.mediaDevices.getUserMedia({
      video: { width: 640, height: 480, facingMode: "user" },
      audio: false
    });

    video.srcObject = stream;
    video.addEventListener("loadeddata", () => {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      statusEl.textContent = "Bocca: 0% (Chiusa)";
      loop();
    });
  } catch (err) {
    statusEl.textContent = "Errore webcam: consenti l'accesso";
    console.error(err);
  }
}

initFaceTracking();

function detectMouth() {
  if (!faceLandmarker || video.readyState < 2) return;

  const results = faceLandmarker.detectForVideo(video, performance.now());
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  if (results.faceLandmarks && results.faceLandmarks.length > 0) {
    const lm = results.faceLandmarks[0];

    const topLip = lm[13];
    const bottomLip = lm[14];
    const leftCorner = lm[61];
    const rightCorner = lm[291];

    const mouthHeight = Math.hypot(
      (bottomLip.x - topLip.x) * canvas.width,
      (bottomLip.y - topLip.y) * canvas.height
    );
    const mouthWidth = Math.hypot(
      (rightCorner.x - leftCorner.x) * canvas.width,
      (rightCorner.y - leftCorner.y) * canvas.height
    );

    const ratio = mouthWidth > 0 ? mouthHeight / mouthWidth : 0;
    const normalized = Math.max(0, Math.min(1, (ratio - 0.06) / 0.49));
    targetOpenness = normalized;

    ctx.fillStyle = "#ffffff";
    [13, 14, 61, 291].forEach((idx) => {
      ctx.beginPath();
      ctx.arc(lm[idx].x * canvas.width, lm[idx].y * canvas.height, 3, 0, Math.PI * 2);
      ctx.fill();
    });
  } else {
    targetOpenness = 0;
  }
}

function loop() {
  requestAnimationFrame(loop);
  detectMouth();

  const stiffness = targetOpenness > currentOpenness ? 0.14 : 0.07;
  const damping = 0.76;

  const force = (targetOpenness - currentOpenness) * stiffness;
  velocity = (velocity + force) * damping;
  currentOpenness = Math.max(0, currentOpenness + velocity);

  statusEl.textContent = `Bocca: ${Math.round(currentOpenness * 100)}%`;

  const maxRadius = Math.min(sheet.clientWidth, sheet.clientHeight) * 0.46;

  // Rotazione molto più rapida quando la bocca è spalancata e il cerchio esplode
  const clamped = Math.min(1.2, currentOpenness);
  rotationOffset += Math.pow(clamped, 1.8) * 0.045;

  // Il peso rimane sempre massimo (900 = Extra Bold), cambia solo l'ampiezza
  const wght = 900;
  const wdth = Math.round(70 + Math.min(1, currentOpenness) * 30);

  letterNodes.forEach((node) => {
    const angle = node.baseAngle + rotationOffset;

    const explosionBoost = currentOpenness > 0.75 ? node.jitter : 1;
    const radius = currentOpenness * maxRadius * explosionBoost;

    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    const deg = (angle * 180) / Math.PI + 90;

    node.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%) rotate(${deg.toFixed(1)}deg)`;
    node.el.style.fontVariationSettings = `"ital" 0, "wdth" ${wdth}, "wght" ${wght}`;
  });
}