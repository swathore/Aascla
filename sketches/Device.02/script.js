const video = document.getElementById("webcam");
const canvas = document.getElementById("overlay");
const ctx = canvas ? canvas.getContext("2d") : null;

const armsInfoEl = document.getElementById("arms-info");
const legsInfoEl = document.getElementById("legs-info");

const gridH = document.getElementById("grid-h");
const gridV = document.getElementById("grid-v");

const vLines = document.querySelectorAll(".v-line");
const hLines = document.querySelectorAll(".h-line");

let detector = null;

// braccia
let targetArmY = 0.5;
let currentArmY = 0.5;

let targetArmX = 0.8;
let currentArmX = 0.8;

// gambe
let targetLegSpread = 0;
let currentLegSpread = 0;

function map(v, a, b, c, d) {
  const t = Math.min(Math.max((v - a) / (b - a), 0), 1);
  return c + t * (d - c);
}

function lerp(start, end, amt) {
  return (1 - amt) * start + amt * end;
}

const SKELETON = [
  ["left_shoulder", "right_shoulder"],
  ["left_shoulder", "left_elbow"],
  ["left_elbow", "left_wrist"],
  ["right_shoulder", "right_elbow"],
  ["right_elbow", "right_wrist"],
  ["left_shoulder", "left_hip"],
  ["right_shoulder", "right_hip"],
  ["left_hip", "right_hip"],
  ["left_hip", "left_knee"],
  ["left_knee", "left_ankle"],
  ["right_hip", "right_knee"],
  ["right_knee", "right_ankle"],
];

function drawBody(keypoints) {
  if (!ctx || !canvas) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const byName = {};
  keypoints.forEach((kp) => {
    byName[kp.name] = kp;
  });

  ctx.strokeStyle = "rgba(255, 255, 255, 0.75)";
  ctx.lineWidth = 2;
  SKELETON.forEach(([a, b]) => {
    const p1 = byName[a];
    const p2 = byName[b];
    if (p1 && p2 && p1.score > 0.3 && p2.score > 0.3) {
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
    }
  });

  // polsi
  ["left_wrist", "right_wrist"].forEach((name) => {
    const wrist = byName[name];
    if (wrist && wrist.score > 0.3) {
      ctx.fillStyle = "#00ff66";
      ctx.beginPath();
      ctx.arc(wrist.x, wrist.y, 5, 0, Math.PI * 2);
      ctx.fill();
    }
  });

  // caviglie
  ["left_ankle", "right_ankle"].forEach((name) => {
    const ankle = byName[name];
    if (ankle && ankle.score > 0.3) {
      ctx.fillStyle = "#00d8ff";
      ctx.beginPath();
      ctx.arc(ankle.x, ankle.y, 5, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

function applyGrid() {
  currentArmY = lerp(currentArmY, targetArmY, 0.16);
  currentArmX = lerp(currentArmX, targetArmX, 0.16);
  currentLegSpread = lerp(currentLegSpread, targetLegSpread, 0.16);

  // 1. BRACCIA -> POSIZIONE DELLA GRIGLIA
  if (gridH) {
    const padTop = map(currentArmY, 0, 1, 3, 62);
    const padBottom = map(currentArmY, 0, 1, 62, 3);
    gridH.style.paddingTop = `${padTop.toFixed(1)}%`;
    gridH.style.paddingBottom = `${padBottom.toFixed(1)}%`;
  }

  if (gridV) {
    const padSide = map(currentArmX, 0, 1, 24, 5);
    gridV.style.paddingLeft = `${padSide.toFixed(1)}%`;
    gridV.style.paddingRight = `${padSide.toFixed(1)}%`;
  }

  // 2. GAMBE -> STROKE GERARCHICO
  const thinStroke = map(currentLegSpread, 0, 1, 0.8, 4.5);
  const majorStroke = map(currentLegSpread, 0, 1, 2, 16);

  vLines.forEach((line) => {
    const isMajor = line.classList.contains("major");
    line.style.width = `${(isMajor ? majorStroke : thinStroke).toFixed(1)}px`;
  });

  hLines.forEach((line) => {
    const isMajor = line.classList.contains("major");
    line.style.height = `${(isMajor ? majorStroke : thinStroke).toFixed(1)}px`;
  });
}

async function detect() {
  if (!detector || !video) return;

  const poses = await detector.estimatePoses(video, { flipHorizontal: false });

  if (poses.length > 0) {
    const keypoints = poses[0].keypoints;
    const byName = {};
    keypoints.forEach((kp) => {
      byName[kp.name] = kp;
    });

    const lw = byName["left_wrist"];
    const rw = byName["right_wrist"];
    const ls = byName["left_shoulder"];
    const rs = byName["right_shoulder"];
    const lh = byName["left_hip"];
    const rh = byName["right_hip"];
    const la = byName["left_ankle"];
    const ra = byName["right_ankle"];
    const lk = byName["left_knee"];
    const rk = byName["right_knee"];

    const shoulderWidth =
      ls && rs && ls.score > 0.3 && rs.score > 0.3
        ? Math.max(Math.abs(ls.x - rs.x), 30)
        : canvas.width * 0.22;

    // BRACCIA (POSIZIONE)
    let wristY = null;
    if (lw && lw.score > 0.3 && rw && rw.score > 0.3) {
      wristY = (lw.y + rw.y) / 2;
    } else if (lw && lw.score > 0.3) {
      wristY = lw.y;
    } else if (rw && rw.score > 0.3) {
      wristY = rw.y;
    }

    if (wristY !== null) {
      if (ls && rs && lh && rh && ls.score > 0.3 && lh.score > 0.3) {
        const shoulderY = (ls.y + rs.y) / 2;
        const hipY = (lh.y + rh.y) / 2;
        const torsoHeight = Math.max(hipY - shoulderY, 40);

        const topLimit = shoulderY - torsoHeight * 0.65;
        const bottomLimit = hipY + torsoHeight * 0.15;
        targetArmY = map(wristY, topLimit, bottomLimit, 0, 1);
      } else {
        targetArmY = map(wristY, canvas.height * 0.15, canvas.height * 0.85, 0, 1);
      }
    }

    if (lw && rw && lw.score > 0.3 && rw.score > 0.3) {
      const wristDist = Math.abs(lw.x - rw.x);
      targetArmX = map(wristDist / shoulderWidth, 0.4, 2.4, 0, 1);
    }

    if (armsInfoEl) {
      const hPct = Math.round((1 - targetArmY) * 100);
      const wPct = Math.round(targetArmX * 100);
      armsInfoEl.textContent = `Arms (Pos): Y ${hPct}% / X ${wPct}%`;
    }

    // GAMBE (STROKE)
    let legDist = null;
    if (la && ra && la.score > 0.3 && ra.score > 0.3) {
      legDist = Math.abs(la.x - ra.x);
    } else if (lk && rk && lk.score > 0.3 && rk.score > 0.3) {
      legDist = Math.abs(lk.x - rk.x);
    }

    if (legDist !== null) {
      targetLegSpread = map(legDist / shoulderWidth, 0.45, 2.0, 0, 1);
      if (legsInfoEl) {
        legsInfoEl.textContent = `Legs (Stroke): ${Math.round(targetLegSpread * 100)}%`;
      }
    } else if (legsInfoEl) {
      legsInfoEl.textContent = "Legs (Stroke): non visibili";
    }

    drawBody(keypoints);
  } else {
    if (ctx && canvas) ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (armsInfoEl) armsInfoEl.textContent = "Arms (Pos): -";
    if (legsInfoEl) legsInfoEl.textContent = "Legs (Stroke): -";
  }

  applyGrid();
  requestAnimationFrame(detect);
}

async function init() {
  try {
    await tf.setBackend("webgl");
    await tf.ready();

    detector = await poseDetection.createDetector(
      poseDetection.SupportedModels.MoveNet,
      {
        modelType: poseDetection.movenet.modelType.SINGLEPOSE_LIGHTNING,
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
    if (armsInfoEl) armsInfoEl.textContent = "Error: " + e.message;
  }
}

init();