/* global tf, handPoseDetection */

const video = document.getElementById("webcam");
const hand1InfoEl = document.getElementById("hand1-info");
const hand2InfoEl = document.getElementById("hand2-info");
const canvas = document.getElementById("overlay");
const ctx = canvas ? canvas.getContext("2d") : null;

const sheet = document.getElementById("sheet");
const glyph1 = document.getElementById("glyph-1");
const glyph2 = document.getElementById("glyph-2");

let detector = null;

const handsState = [
  {
    el: glyph1,
    infoEl: hand1InfoEl,
    label: "Hand 1 (Unica)",
    color: "#00ff66",
    restY: -85,
    active: false,
    lastCamPos: null,
    targetAmount: 0,
    currentAmount: 0,
    targetAngle: 0,
    currentAngle: 0,
    targetPos: { x: 0, y: -85 },
    currentPos: { x: 0, y: -85 },
  },
  {
    el: glyph2,
    infoEl: hand2InfoEl,
    label: "Hand 2 (77)",
    color: "#00d8ff",
    restY: 85,
    active: false,
    lastCamPos: null,
    targetAmount: 0,
    currentAmount: 0,
    targetAngle: 0,
    currentAngle: 0,
    targetPos: { x: 0, y: 85 },
    currentPos: { x: 0, y: 85 },
  },
];

function map(v, a, b, c, d) {
  const t = Math.min(Math.max((v - a) / (b - a), 0), 1);
  return c + t * (d - c);
}

function lerp(start, end, amt) {
  return (1 - amt) * start + amt * end;
}

function dist(p, q) {
  return Math.hypot(p.x - q.x, p.y - q.y);
}

const BONES = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [0, 9], [9, 10], [10, 11], [11, 12],
  [0, 13], [13, 14], [14, 15], [15, 16],
  [0, 17], [17, 18], [18, 19], [19, 20],
];

function drawHand(k, color) {
  if (!ctx || !canvas) return;

  ctx.strokeStyle = "rgba(255, 255, 255, 0.5)";
  ctx.lineWidth = 1.5;
  BONES.forEach(([a, b]) => {
    ctx.beginPath();
    ctx.moveTo(k[a].x, k[a].y);
    ctx.lineTo(k[b].x, k[b].y);
    ctx.stroke();
  });

  ctx.fillStyle = "#fff";
  k.forEach((p, i) => {
    if (i === 4 || i === 8) return;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 2, 0, Math.PI * 2);
    ctx.fill();
  });

  ctx.strokeStyle = color;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(k[4].x, k[4].y);
  ctx.lineTo(k[8].x, k[8].y);
  ctx.stroke();

  [k[4], k[8]].forEach((tip) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(tip.x, tip.y, 5, 0, Math.PI * 2);
    ctx.fill();
  });
}

function matchHandsToSlots(detectedHands) {
  const assigned = [null, null];
  const usedHands = new Set();

  const activeIndices = [0, 1].filter((i) => handsState[i].active && handsState[i].lastCamPos);

  activeIndices.forEach((slotIdx) => {
    let bestHandIdx = -1;
    let bestDist = Infinity;

    detectedHands.forEach((hand, hIdx) => {
      if (usedHands.has(hIdx)) return;
      const d = dist(handsState[slotIdx].lastCamPos, hand.keypoints[9]);
      if (d < bestDist) {
        bestDist = d;
        bestHandIdx = hIdx;
      }
    });

    if (bestHandIdx !== -1 && bestDist < canvas.width * 0.45) {
      assigned[slotIdx] = detectedHands[bestHandIdx];
      usedHands.add(bestHandIdx);
    }
  });

  detectedHands.forEach((hand, hIdx) => {
    if (usedHands.has(hIdx)) return;
    const freeSlot = assigned[0] === null ? 0 : assigned[1] === null ? 1 : -1;
    if (freeSlot !== -1) {
      assigned[freeSlot] = hand;
      usedHands.add(hIdx);
    }
  });

  return assigned;
}

function applyGlyphs() {
  handsState.forEach((state) => {
    if (!state.el) return;

    state.currentAmount = lerp(state.currentAmount, state.targetAmount, 0.18);
    state.currentAngle = lerp(state.currentAngle, state.targetAngle, 0.15);
    state.currentPos.x = lerp(state.currentPos.x, state.targetPos.x, 0.16);
    state.currentPos.y = lerp(state.currentPos.y, state.targetPos.y, 0.16);

    const wght = Math.round(map(state.currentAmount, 0, 1, 100, 900));
    const scale = map(state.currentAmount, 0, 1, 0.85, 1.25);

    state.el.style.fontVariationSettings = `"ital" 0, "wdth" 0, "wght" ${wght}`;
    state.el.style.transform = `translate(${state.currentPos.x}px, ${state.currentPos.y}px) rotate(${state.currentAngle}deg) scale(${scale})`;
  });
}

async function detect() {
  if (!detector || !video) return;

  const hands = await detector.estimateHands(video, { flipHorizontal: false });

  if (ctx && canvas) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }

  const assignedHands = matchHandsToSlots(hands);

  const maxOffsetX = sheet ? sheet.clientWidth * 0.34 : 140;
  const maxOffsetY = sheet ? sheet.clientHeight * 0.38 : 210;

  handsState.forEach((state, idx) => {
    const hand = assignedHands[idx];

    if (hand) {
      const k = hand.keypoints;
      const thumbTip = k[4];
      const indexTip = k[8];
      const wrist = k[0];
      const middleBase = k[9];

      state.active = true;
      state.lastCamPos = { x: middleBase.x, y: middleBase.y };

      // distanza dita
      const handSize = dist(wrist, middleBase);
      const distance = dist(thumbTip, indexTip) / handSize;
      state.targetAmount = map(distance, 0.18, 1.15, 0, 1);

      // giro
      const dx = -(indexTip.x - thumbTip.x);
      const dy = indexTip.y - thumbTip.y;
      const rad = Math.atan2(dy, dx);
      let deg = (rad * 180) / Math.PI + 90;
      if (deg > 180) deg -= 360;
      state.targetAngle = Math.max(-45, Math.min(45, deg));

      // posizione mano
      state.targetPos.x = map(middleBase.x, canvas.width * 0.1, canvas.width * 0.9, maxOffsetX, -maxOffsetX);
      state.targetPos.y = map(middleBase.y, canvas.height * 0.1, canvas.height * 0.9, -maxOffsetY, maxOffsetY);

      drawHand(k, state.color);

      if (state.infoEl) {
        const wght = Math.round(map(state.targetAmount, 0, 1, 100, 900));
        state.infoEl.textContent = `${state.label}: W ${wght} / ${Math.round(state.targetAngle)}°`;
      }
    } else {
      state.active = false;
      state.lastCamPos = null;
      if (state.infoEl) state.infoEl.textContent = `${state.label}: -`;
      state.targetAmount = 0;
      state.targetAngle = 0;
      state.targetPos = { x: 0, y: state.restY };
    }
  });

  applyGlyphs();
  requestAnimationFrame(detect);
}

async function init() {
  try {
    await tf.setBackend("webgl");
    await tf.ready();
    detector = await handPoseDetection.createDetector(
      handPoseDetection.SupportedModels.MediaPipeHands,
      {
        runtime: "mediapipe",
        solutionPath: "https://cdn.jsdelivr.net/npm/@mediapipe/hands",
        modelType: "full",
        maxHands: 2,
      }
    );
    video.srcObject = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 480 }, height: { ideal: 360 }, facingMode: "user" },
    });
    video.addEventListener("loadeddata", () => {
      if (canvas) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
      }
      detect();
    });
  } catch (e) {
    if (hand1InfoEl) hand1InfoEl.textContent = "Error: " + e.message;
  }
}

init();