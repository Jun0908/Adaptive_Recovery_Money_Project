import qrcode from "./qrcode.mjs";
import { bindLanguage, localizePage, translation } from "/page-language.js";
import { handoverLabels, createHandover } from "./handover.js";
import { hex, nonce, openLedger, textBytes, update } from "./ledger.js";
import { receiveFrames, sendFrame, serviceId } from "./serial.js";

const labels = {
  ...handoverLabels,
  station: ["気仙沼市 · 唐桑配布拠点", "Kesennuma · Karakuwa distribution desk"],
  title: ["受付端末を接続", "Connect the Android phone"],
  guide: ["ペアリング済みのAndroidで受付QRを読み取り、接続待ちにします。", "Scan the desk QR on the paired Android phone, then start listening."],
  readiness: ["受付の準備状況", "Desk readiness"],
  offline: ["ページのオフライン保存", "Offline page storage"],
  handover: ["物資の引き渡し", "Supply handover"],
  online: ["ネットワーク接続あり", "Network connected"],
  disconnected: ["オフライン", "Offline"],
  checking: ["保存を確認中", "Checking storage"],
  saved: ["保存済み · オフラインで開けます", "Saved · Available offline"],
  saveFailed: ["未保存 · オンラインでこのページを開き直してください", "Not saved · Reopen this page online"],
  link: ["スマホに接続", "Connect phone"],
  unlink: ["切断する", "Disconnect"],
  idle: ["Bluetooth未接続", "Bluetooth disconnected"],
  opening: ["Android端末を選択してください", "Select the Android phone"],
  linked: ["Bluetooth接続済み", "Bluetooth connected"],
  cancelled: ["端末が選択されませんでした", "No device selected"],
  failed: ["接続できません。ペアリングとAndroid側の接続待ちを確認してください。", "Could not connect. Check pairing and make sure the Android app is listening."],
  unsupported: ["Bluetooth接続テストにはデスクトップ版Chromeを使ってください。", "Use desktop Chrome for the Bluetooth connection test."],
  qrLabel: ["唐桑配布拠点の受付QRコード", "Reception QR code for the Karakuwa desk"],
  expiry: ["拠点QR · 更新まで", "Desk QR · Refreshes in"],
  previewGuide: ["公開デモ · 実機での受付には給付サーバーを起動します。", "Public demo · Start the relief server to receive requests from a phone."],
  recordingMode: ["録画用デモ · 模擬スマホ", "Recording demo · Simulated phone"],
  recordingTitle: ["回線が切れても、水を1箱届ける", "Hand over one box of water during an outage"],
  recordingOffline: ["回線断（模擬）", "Simulated outage"],
  recordingSetup: ["受付台帳を登録すると、模擬スマホから申請できます。", "Register the desk ledger to send a claim from the simulated phone."],
  recordingReady: ["世帯Aの模擬スマホから、窓口へ申請を送ります。", "Send a claim to the desk from Household A’s simulated phone."],
  recordingCut: ["回線を止める（模擬）", "Simulate outage"],
  recordingRestore: ["回線を復旧する", "Restore connection"],
  recordingClaim: ["スマホで受け取る", "Claim on simulated phone"],
  recordingReplay: ["同じ世帯から再申請", "Claim again as the same household"],
  recordingEligible: ["署名を確認しました。窓口で水1箱を渡せます。", "Signature verified. The desk can hand over one box of water."],
  recordingDuplicate: ["二重受取を拒否しました。配布済みは水1箱です。", "Duplicate claim rejected. One box has already been handed over."],
  recordingInProgress: ["窓口で引き渡し手続き中です。", "The handover is already in progress."],
  recordingFailed: ["申請を確認できませんでした。受付台帳の状態を確認してください。", "Claim not verified. Check the desk ledger."],
};

const get = id => document.getElementById(id);
const label = key => translation(labels, key);
const readOnly = document.documentElement.hasAttribute("data-public-demo");
const recording = !readOnly && ["127.0.0.1", "localhost", "[::1]"].includes(location.hostname)
  && new URLSearchParams(location.search).get("recording") === "1";
const ledgerName = recording ? "bluetruth-recording" : "bluetruth-desk";
let outage = recording && sessionStorage.getItem("bluetruth-recording-outage") === "1";
let recordingKeys, recordingStatus;
let recordingBusy = false;
const online = () => navigator.onLine && !outage;
let expires = 0;
let session = "";
let port = null;
let reader = null;
let receiving = null;
let busy = false;
let cacheState = "checking";
let connection = navigator.serial ? "idle" : "unsupported";

function updateQr() {
  const now = Date.now();
  if (now >= expires) {
    expires = now + 120_000;
    session = nonce();
    const qr = qrcode(0, "M");
    qr.addData(JSON.stringify({ v: 1, desk: "karakuwa-01", session, exp: Math.floor(expires / 1000) }));
    qr.make();
    get("qr").innerHTML = qr.createSvgTag({ scalable: true });
  }
  const seconds = Math.ceil((expires - now) / 1000);
  get("expires").textContent = label("expiry") + " " + Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
}

function paint() {
  localizePage(labels);
  document.title = document.querySelector("h1").textContent + " · BlueTruth";
  get("network").textContent = label(outage ? "recordingOffline" : online() ? "online" : "disconnected");
  get("connect").disabled = readOnly || busy || !navigator.serial;
  get("connect").textContent = label(port ? "unlink" : "link");
  get("connection").textContent = label(readOnly ? "previewGuide" : connection);
  get("public-evidence").hidden = !readOnly;
  get("cache").textContent = label(cacheState);
  get("qr").setAttribute("aria-label", label("qrLabel"));
  updateQr();
  handover.paint();
  if (recording) paintRecording();
}

const handover = createHandover({
  get, label, readOnly, online, ledgerName, qr: () => ({ session, expires: Math.floor(expires / 1000) }),
  send: async message => {
    if (recording && message.type === "bluetruth-enrollment") {
      const signature = await signRecordingChallenge(message.challenge);
      await handover.receive({ type: "bluetruth-enrollment-proof", challenge: message.challenge, signature });
      return;
    }
    if (!port) throw new Error("Bluetooth is disconnected");
    await sendFrame(port, message);
  },
});

function paintRecording() {
  const ready = handover.isReady();
  const completed = handover.isComplete();
  if (completed && recordingStatus === "recordingEligible") recordingStatus = null;
  get("desk-title").textContent = label("recordingTitle");
  get("phone-guide").hidden = true;
  get("connection").textContent = label(ready ? "recordingReady" : "recordingSetup");
  get("connect").hidden = true;
  get("recording-controls").hidden = false;
  get("recording-network").textContent = label(outage ? "recordingRestore" : "recordingCut");
  get("recording-claim").textContent = label(completed ? "recordingReplay" : "recordingClaim");
  get("recording-network").disabled = !ready || recordingBusy;
  get("recording-claim").disabled = !ready || !recordingKeys || recordingBusy;
  get("recording-status").hidden = !recordingStatus;
  if (recordingStatus) get("recording-status").textContent = label(recordingStatus);
  if (!recordingKeys) get("enroll-submit").disabled = true;
}

async function signRecordingChallenge(challenge) {
  const signature = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" },
    recordingKeys.privateKey, textBytes(challenge));
  return hex(signature);
}

async function recordClaim() {
  if (recordingBusy || !handover.isReady()) return;
  recordingBusy = true;
  recordingStatus = null;
  paint();
  const showStatus = message => {
    recordingStatus = {
      eligible: "recordingEligible", delivered: "recordingDuplicate", inProgress: "recordingInProgress",
    }[message.state] || "recordingFailed";
  };
  try {
    await handover.receive({ type: "bluetruth-request", session }, async challenge => {
      if (challenge.type !== "bluetruth-challenge") return showStatus(challenge);
      const signature = await signRecordingChallenge(challenge.challenge);
      await handover.receive({ type: "bluetruth-proof", challenge: challenge.challenge, signature }, showStatus);
    });
  } catch {
    recordingStatus = "recordingFailed";
  } finally {
    recordingBusy = false;
    paint();
  }
}

async function prepareRecording() {
  const field = get("phone-key");
  field.readOnly = true;
  field.closest("label").hidden = true;
  const db = await openLedger(ledgerName);
  try {
    const generated = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, false, ["sign", "verify"]);
    recordingKeys = await update(db, "recording-phone", existing => existing || generated);
    field.value = hex(await crypto.subtle.exportKey("spki", recordingKeys.publicKey));
  } finally {
    db.close();
  }
  get("setup").open = true;
  get("recording-network").addEventListener("click", () => {
    outage = !outage;
    sessionStorage.setItem("bluetruth-recording-outage", outage ? "1" : "0");
    paint();
    if (online()) handover.sync();
  });
  get("recording-claim").addEventListener("click", recordClaim);
  paint();
}

async function toggleConnection() {
  if (busy) return;
  busy = true;
  connection = port ? "linked" : "opening";
  paint();
  try {
    if (port) {
      await reader.cancel();
      await receiving;
    } else {
      const selected = await navigator.serial.requestPort({
        filters: [{ bluetoothServiceClassId: serviceId }],
        allowedBluetoothServiceClassIds: [serviceId],
      });
      await selected.open({ baudRate: 9600 });
      port = selected;
      reader = port.readable.getReader();
      connection = "linked";
      receiving = receiveFrames(reader, message => handover.receive(message, result => sendFrame(selected, result)))
        .catch(() => { connection = "failed"; })
        .finally(async () => {
          await selected.close().catch(() => {});
          port = null;
          reader = null;
          if (connection !== "failed") connection = "idle";
          handover.disconnect();
          paint();
        });
    }
  } catch (error) {
    connection = error.name === "NotFoundError" ? "cancelled" : "failed";
  } finally {
    busy = false;
    paint();
  }
}

async function prepareOfflinePage() {
  try {
    const registration = await navigator.serviceWorker.register("./worker.js");
    if (!registration.active) {
      const worker = registration.installing ?? registration.waiting;
      await new Promise((resolve, reject) => {
        function check() {
          if (worker?.state === "activated") resolve();
          if (!worker || worker.state === "redundant") reject(new Error("Offline installation failed"));
        }
        worker?.addEventListener("statechange", check);
        check();
      });
    }
    cacheState = "saved";
  } catch {
    cacheState = "saveFailed";
  }
  paint();
}

get("connect").addEventListener("click", toggleConnection);
window.addEventListener("online", () => { paint(); handover.sync(); });
window.addEventListener("offline", paint);
bindLanguage(paint);
setInterval(() => { updateQr(); handover.paint(); if (recording) paintRecording(); }, 1000);
prepareOfflinePage();
handover.init();
if (recording) prepareRecording().catch(() => { recordingStatus = "recordingFailed"; paint(); });
