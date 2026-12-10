// camera.js · 카메라, 얼굴 인식, 화면 흐름, 결과 제출 (손대지 않는 파일)
import { APP, EXERCISES } from "./exercises.js";
import { RepJudge } from "./judge.js";

// ---------------- 강사 설정 ----------------
// 익명 요약 수치를 받을 주소(Google Apps Script 웹 앱 URL). 비워 두면 제출 버튼이 꺼집니다.
const SUBMIT_URL = "https://script.google.com/macros/s/AKfycbyMjfxxXEFOHSAp_kvS-mz5wYjF3qxXCna3QTMrEz0gl9sYQi_9t1QwffovQi2GH8J9vA/exec";
// ------------------------------------------

const MP_VERSION = "0.10.21";
const MP_BASE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}`;
// 인식 모델 파일. 저장소에 face_landmarker.task를 함께 올렸다면 "./face_landmarker.task"로 바꿔도 됩니다.
const MODEL_URL = "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";
const FACE_GRACE_MS = 500;      // 얼굴이 0.5초 넘게 안 보이면 유지 시간을 0으로
const COUNTDOWN_MS = 3000;      // 운동 시작 전 준비 시간
const BETWEEN_MS = 3000;        // 다음 운동으로 넘어가기 전 쉬는 시간

const $ = (id) => document.getElementById(id);
const showError = (msg) => window.__showError(msg);

// ---------------- 설정 확인 ----------------
function checkSettings() {
  if (!Array.isArray(EXERCISES) || EXERCISES.length === 0) {
    throw new Error("exercises.js에 운동이 하나도 없어요.");
  }
  EXERCISES.forEach((ex, i) => {
    const n = `${i + 1}번째 운동`;
    for (const f of ["name", "key", "target", "holdSec", "reps"]) {
      if (ex[f] === undefined || ex[f] === null || ex[f] === "") throw new Error(`${n}에 ${f} 값이 없어요.`);
    }
    if (!(ex.target > 0 && ex.target <= 1)) throw new Error(`${n}의 target은 0보다 크고 1 이하인 숫자여야 해요.`);
    if (ex.relax != null && !(ex.relax >= 0 && ex.relax < ex.target)) throw new Error(`${n}의 relax는 target보다 작은 숫자여야 해요.`);
    if (!(ex.holdSec > 0)) throw new Error(`${n}의 holdSec은 0보다 큰 숫자여야 해요.`);
    if (!(Number.isInteger(ex.reps) && ex.reps >= 1)) throw new Error(`${n}의 reps는 1 이상의 정수여야 해요.`);
  });
}

function applyApp() {
  document.title = APP.title || "구강안면운동 코치";
  $("appTitle").textContent = APP.title || "구강안면운동 코치";
  $("cheer").textContent = APP.encourage || "오늘도 해내셨어요";
  if (APP.fontSize) document.documentElement.style.setProperty("--base", `${Number(APP.fontSize)}px`);
  if (APP.successColor) document.documentElement.style.setProperty("--green", APP.successColor);
}

// ---------------- 상태 ----------------
let video, canvas, ctx, stream, landmarker, audioCtx;
let lastVideoTime = -1;
let idx = 0;
let cfg = null;
let judge = null;
let phase = "idle";             // idle | countdown | active | between | finished
let phaseUntil = 0;
let lastFaceT = -1e9;
let msgUntil = 0;
const results = [];
let keyChecked = false;

// ---------------- 시작 ----------------
async function start() {
  $("startBtn").disabled = true;
  $("loading").hidden = false;
  try {
    checkSettings();
    try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); } catch (_) { /* 소리 없이 진행 */ }
    await openCamera();
    await loadModel();
    try { await navigator.wakeLock?.request("screen"); } catch (_) { /* 화면 꺼짐 방지는 선택 */ }
    $("loading").hidden = true;
    show("exercise");
    startExercise(0);
    requestAnimationFrame(loop);
  } catch (err) {
    $("loading").hidden = true;
    $("startBtn").disabled = false;
    showError(explain(err));
  }
}

function explain(err) {
  const name = err && err.name;
  if (!window.isSecureContext) return "카메라는 https 주소에서만 켜집니다. Netlify 주소(https://…)로 여세요.";
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return "이 브라우저에서는 카메라를 쓸 수 없어요. 크롬이나 사파리로 여세요.";
  if (name === "NotAllowedError") return "카메라 권한이 거부됐어요. 주소창 옆 자물쇠(또는 카메라) 아이콘에서 허용한 뒤 새로고침하세요.";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "카메라를 찾을 수 없어요. 실습 PC에는 카메라가 없으니 폰에서 테스트하세요.";
  if (name === "NotReadableError") return "다른 앱이 카메라를 쓰고 있어요. 다른 앱을 닫고 새로고침하세요.";
  if (err && err.isModelError) return "인식 모델을 불러오지 못했어요. 와이파이 연결을 확인하고 새로고침하세요.";
  return (err && err.message) || String(err);
}

async function openCamera() {
  video = $("video");
  stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
    audio: false,
  });
  video.srcObject = stream;
  await video.play();
  canvas = $("overlay");
  ctx = canvas.getContext("2d");
}

async function loadModel() {
  try {
    const { FaceLandmarker, FilesetResolver } = await import(`${MP_BASE}/vision_bundle.mjs`);
    const vision = await FilesetResolver.forVisionTasks(`${MP_BASE}/wasm`);
    const options = (delegate) => ({
      baseOptions: { modelAssetPath: MODEL_URL, delegate },
      runningMode: "VIDEO",
      numFaces: 1,
      outputFaceBlendshapes: true,
    });
    try {
      landmarker = await FaceLandmarker.createFromOptions(vision, options("GPU"));
    } catch (_) {
      landmarker = await FaceLandmarker.createFromOptions(vision, options("CPU"));
    }
  } catch (err) {
    err.isModelError = true;
    throw err;
  }
}

// ---------------- 운동 진행 ----------------
function startExercise(i) {
  idx = i;
  const ex = EXERCISES[i];
  cfg = { ...ex, relax: ex.relax ?? ex.target * 0.5 };
  judge = new RepJudge(cfg);
  $("exStep").textContent = `운동 ${i + 1} / ${EXERCISES.length}`;
  $("exName").textContent = ex.name;
  $("exGuide").textContent = ex.guide || "";
  $("targetSlider").value = cfg.target;
  $("holdSlider").value = cfg.holdSec;
  updateTunerText();
  updateCount();
  setHoldText("목표에 닿으면 유지 시간을 셉니다");
  phase = "countdown";
  phaseUntil = performance.now() + COUNTDOWN_MS;
}

function finishExercise(t) {
  results.push({
    name: cfg.name,
    key: Array.isArray(cfg.key) ? cfg.key.join("+") : cfg.key,
    target: round2(cfg.target),
    holdSec: cfg.holdSec,
    reps: cfg.reps,
    ...judge.summary(),
  });
  const next = EXERCISES[idx + 1];
  bigMsg(next ? `다음 운동: ${next.name}` : "모두 끝났어요!", BETWEEN_MS, t);
  phase = "between";
  phaseUntil = t + BETWEEN_MS;
}

function tickPhase(t) {
  if (phase === "countdown") {
    const left = Math.ceil((phaseUntil - t) / 1000);
    if (left > 0) {
      $("bigMsg").textContent = `준비 ${left}`;
      $("bigMsg").hidden = false;
    } else {
      $("bigMsg").hidden = true;
      phase = "active";
    }
  } else if (phase === "between" && t >= phaseUntil) {
    if (idx + 1 < EXERCISES.length) startExercise(idx + 1);
    else showResult();
  }
  if (phase === "active" && msgUntil && t >= msgUntil) {
    $("bigMsg").hidden = true;
    msgUntil = 0;
  }
}

function loop() {
  if (phase === "finished") return;
  requestAnimationFrame(loop);
  const t = performance.now();
  if (landmarker && video.readyState >= 2 && video.currentTime !== lastVideoTime) {
    lastVideoTime = video.currentTime;
    try {
      handleFrame(landmarker.detectForVideo(video, t), t);
    } catch (err) {
      showError(`인식 중 오류: ${err.message || err}`);
    }
  }
  tickPhase(t);
}

function handleFrame(res, t) {
  const points = res.faceLandmarks && res.faceLandmarks[0];
  const shapes = res.faceBlendshapes && res.faceBlendshapes[0] && res.faceBlendshapes[0].categories;
  drawPoints(points);

  let value = null;
  if (points && shapes) {
    lastFaceT = t;
    const scores = {};
    shapes.forEach((c) => { scores[c.categoryName] = c.score; });
    if (!keyChecked) checkKeys(scores);
    value = readValue(scores, cfg.key);
  }
  const visible = t - lastFaceT < FACE_GRACE_MS;
  $("facePrompt").hidden = visible || phase !== "active";

  if (value !== null) updateMeter(value);

  if (phase !== "active") return;
  let r = null;
  if (value !== null) r = judge.update(value, true, t);
  else if (!visible) r = judge.update(0, false, t);
  if (!r) return;

  for (const e of r.events) {
    if (e === "success") onSuccess(t);
    if (e === "dropped") setHoldText(APP.almostText || "조금만 더 버텨 보세요");
    if (e === "lost") setHoldText("얼굴이 안 보여 유지 시간을 0으로 돌렸어요");
    if (e === "done") finishExercise(t);
  }
  if (r.holdMs > 0) setHoldText(`유지 ${(r.holdMs / 1000).toFixed(1)} / ${cfg.holdSec}초`);
  $("maxVal").textContent = judge.max.toFixed(2);
  $("max70").textContent = (judge.max * 0.7).toFixed(2);
}

function readValue(scores, key) {
  const keys = Array.isArray(key) ? key : [key];
  const vals = keys.map((k) => scores[k] ?? 0);
  return vals.reduce((a, b) => a + b, 0) / vals.length;
}

function checkKeys(scores) {
  keyChecked = true;
  for (const ex of EXERCISES) {
    const keys = Array.isArray(ex.key) ? ex.key : [ex.key];
    for (const k of keys) {
      if (!(k in scores)) showError(`'${k}'라는 표정 수치가 없어요. exercises.js의 '${ex.name}' 철자를 확인하세요.`);
    }
  }
}

function onSuccess(t) {
  updateCount();
  bigMsg(APP.successText || "잘하셨어요!", 900, t);
  const stage = $("stage");
  stage.classList.add("success");
  setTimeout(() => stage.classList.remove("success"), 600);
  if (APP.successSound !== false) beep();
  setHoldText("좋아요! 힘을 풀었다가 다시 해 보세요");
}

// ---------------- 화면 표시 ----------------
function show(id) {
  document.querySelectorAll(".screen").forEach((s) => s.classList.toggle("active", s.id === id));
  window.scrollTo(0, 0);
}

function bigMsg(text, ms, t) {
  $("bigMsg").textContent = text;
  $("bigMsg").hidden = false;
  msgUntil = (t || performance.now()) + ms;
}

function setHoldText(text) { $("holdText").textContent = text; }

function updateCount() { $("countText").textContent = `성공 ${judge.count} / ${cfg.reps}`; }

function updateMeter(value) {
  const fill = $("meterFill");
  fill.style.width = `${Math.min(value, 1) * 100}%`;
  fill.classList.toggle("reached", value >= cfg.target);
  $("targetLine").style.left = `calc(${cfg.target * 100}% - 2px)`;
  const label = Array.isArray(cfg.key) ? cfg.key.join(" + ") : cfg.key;
  $("panel").innerHTML = `${label} <b>${value.toFixed(2)}</b><br>목표 ${cfg.target.toFixed(2)}`;
}

function drawPoints(points) {
  if (!canvas.width || canvas.width !== video.videoWidth) {
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
  }
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!points) return;
  ctx.fillStyle = "rgba(127, 214, 158, 0.9)";
  for (let i = 0; i < points.length; i += 3) {
    const p = points[i];
    ctx.beginPath();
    ctx.arc(p.x * canvas.width, p.y * canvas.height, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }
}

function beep() {
  if (!audioCtx) return;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.frequency.value = 880;
  gain.gain.setValueAtTime(0.2, audioCtx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.25);
  osc.connect(gain).connect(audioCtx.destination);
  osc.start();
  osc.stop(audioCtx.currentTime + 0.25);
}

// ---------------- 목표치 조절 (값 찾기용) ----------------
function updateTunerText() {
  $("targetVal").textContent = Number(cfg.target).toFixed(2);
  $("holdVal").textContent = cfg.holdSec;
  $("fileLine").textContent = `target: ${round2(cfg.target)}, holdSec: ${cfg.holdSec}`;
  $("targetLine").style.left = `calc(${cfg.target * 100}% - 2px)`;
}

function onTune() {
  cfg.target = Number($("targetSlider").value);
  cfg.holdSec = Number($("holdSlider").value);
  if (cfg.relax >= cfg.target) cfg.relax = round2(cfg.target * 0.5);
  judge.setConfig(cfg);
  updateTunerText();
}

// ---------------- 결과와 제출 ----------------
function showResult() {
  phase = "finished";
  $("bigMsg").hidden = true;
  if (stream) stream.getTracks().forEach((tr) => tr.stop());
  const list = $("resultList");
  list.innerHTML = "";
  results.forEach((r) => {
    const li = document.createElement("li");
    li.innerHTML = `<span></span><b></b>`;
    li.querySelector("span").textContent = r.name;
    li.querySelector("b").textContent = `${r.success}회`;
    list.appendChild(li);
  });
  show("result");
  if (!SUBMIT_URL) $("submitMsg").textContent = "제출 주소가 아직 설정되지 않아 제출 기능은 꺼져 있어요.";
}

function participantId() {
  try {
    let id = localStorage.getItem("fc_pid");
    if (!id) {
      id = "P" + String(Math.floor(1000 + Math.random() * 9000));
      localStorage.setItem("fc_pid", id);
    }
    return id;
  } catch (_) {
    return "P" + String(Math.floor(1000 + Math.random() * 9000));
  }
}

function payload() {
  const d = new Date();
  const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return {
    pid: participantId(),
    date,
    exercises: results.map((r) => ({
      name: r.name, key: r.key, target: r.target, holdSec: r.holdSec, reps: r.reps,
      max: r.max, success: r.success, avgHoldSec: r.avgHoldSec,
    })),
  };
}

function onAgree() {
  const on = $("agree").checked;
  $("preview").hidden = !on;
  if (on) $("preview").textContent = JSON.stringify(payload(), null, 1);
  $("submitBtn").disabled = !(on && SUBMIT_URL);
}

async function submit() {
  $("submitBtn").disabled = true;
  $("submitMsg").textContent = "보내는 중…";
  try {
    await fetch(SUBMIT_URL, {
      method: "POST",
      mode: "no-cors",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload()),
    });
    $("submitMsg").textContent = "제출 완료. 고맙습니다!";
  } catch (_) {
    $("submitMsg").textContent = "전송하지 못했어요. 와이파이를 확인하고 다시 눌러 주세요.";
    $("submitBtn").disabled = false;
  }
}

const round2 = (v) => Math.round(Number(v) * 100) / 100;

// ---------------- 연결 ----------------
try {
  checkSettings();
} catch (err) {
  showError(err.message);
}
applyApp();
$("startBtn").addEventListener("click", start);
$("targetSlider").addEventListener("input", onTune);
$("holdSlider").addEventListener("input", onTune);
$("skipBtn").addEventListener("click", () => { if (phase === "active" || phase === "countdown") finishExercise(performance.now()); });
$("agree").addEventListener("change", onAgree);
$("submitBtn").addEventListener("click", submit);
$("againBtn").addEventListener("click", () => location.reload());
