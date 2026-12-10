import qrcode from "./qrcode.mjs";
import { bindLanguage, localizePage, translation } from "/page-language.js";
import { handoverLabels, createHandover } from "./handover.js";
import { nonce } from "./ledger.js";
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
};

const get = id => document.getElementById(id);
const label = key => translation(labels, key);
const readOnly = document.documentElement.hasAttribute("data-public-demo");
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
  get("network").textContent = label(navigator.onLine ? "online" : "disconnected");
  get("connect").disabled = readOnly || busy || !navigator.serial;
  get("connect").textContent = label(port ? "unlink" : "link");
  get("connection").textContent = label(readOnly ? "previewGuide" : connection);
  get("public-evidence").hidden = !readOnly;
  get("cache").textContent = label(cacheState);
  get("qr").setAttribute("aria-label", label("qrLabel"));
  updateQr();
  handover.paint();
}

const handover = createHandover({ get, label, readOnly, qr: () => ({ session, expires: Math.floor(expires / 1000) }) });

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
setInterval(() => { updateQr(); handover.paint(); }, 1000);
prepareOfflinePage();
handover.init();
