import { nonce, now, openLedger, read, textBytes, unhex, update, verifyPermit } from "./ledger.js";

export const handoverLabels = {
  locked: ["受付停止中 · 台帳を登録してください", "Closed · Register the desk ledger"],
  expired: ["受付停止中 · 台帳の有効期限切れ", "Closed · Desk permit expired"],
  ready: ["受付可能 · スマホからの申請を待っています", "Ready · Waiting for a phone request"],
  eligible: ["仮DIDを確認済み · 引き渡しを開始できます", "Demo DID verified · Ready for handover"],
  rejected: ["受取を確認できません。新しいQRを読み取って再試行してください。", "Could not verify collection. Scan the current QR and retry."],
  inProgress: ["引き渡し中", "Handover in progress"],
  finishGuide: ["水1箱を渡したことを確認し、完了を押してください。", "Confirm that one box of water was handed over, then mark complete."],
  delivered: ["引き渡し済み · 累計1箱", "Already handed over · 1 box total"],
  duplicate: ["同じ受取枠です。追加で渡す物資はありません。", "This entitlement can only be used once. Do not issue another box."],
  household: ["世帯A · 水1箱", "Household A · 1 box of water"],
  start: ["引き渡しを開始", "Start handover"],
  complete: ["引き渡し完了", "Mark handover complete"],
  sync: ["同期する", "Sync receipt"],
  explorer: ["XRPL Testnetの取引を開く ↗", "Open XRPL Testnet transaction ↗"],
  queued: ["同期待ち · 受領記録はこの端末に保存済み", "Waiting to sync · Receipt saved on this device"],
  syncing: ["受領記録の同期中", "Syncing receipt"],
  pending: ["XRPL Testnetの確定待ち", "Waiting for XRPL Testnet validation"],
  validated: ["XRPL Testnetに記録済み", "Recorded on XRPL Testnet"],
  practice: ["練習モード · サーバーに受領記録を保存済み", "Practice mode · Receipt saved on the server"],
  practiceMode: ["練習モード", "Practice mode"],
  syncFailed: ["同期できませんでした。記録は保存済みです。", "Sync failed. The receipt remains saved."],
  storageFailed: ["台帳を読み書きできません。受付を停止しました。", "Ledger storage unavailable. The desk is closed."],
  setup: ["初回の台帳登録", "Initial desk registration"],
  "phone-key": ["Androidアプリでコピーした公開鍵", "Public key copied from the Android app"],
  admin: ["管理者トークン（Testnet）", "Operator token (Testnet)"],
  register: ["台帳を登録する", "Register desk"],
  registering: ["台帳を登録中", "Registering desk"],
  signEnrollment: ["Androidで端末登録の署名を承認してください。", "Approve the desk registration on Android."],
  confirmedLedger: ["受給資格の照合時点 · 台帳", "Eligibility checked at ledger"],
  registerFailed: ["登録できません。公開鍵、管理者トークン、サーバー接続を確認してください。", "Registration failed. Check the public key, operator token and server connection."],
  recovery: ["登録済みの拠点です。台帳を復元するまで受付できません。", "This desk has already been registered. Restore its ledger to reopen."],
  publicPreview: ["閲覧専用", "Read-only preview"],
};

export function createHandover({ get, label, qr, readOnly, send, online = () => navigator.onLine,
                                 ledgerName = "bluetruth-desk" }) {
  let db, permit, entry, approval, challenge;
  let manifest, registrationReply;
  let error = "", setupState = "", syncState = "";
  let enrolling = false, writing = false, syncing = false;
  let retryTimer;
  const changes = new BroadcastChannel(ledgerName);

  const key = () => ["handover", permit.grant, permit.did];
  const fresh = () => permit && permit.expires_at >= now() && !error
    && (permit.mode !== "testnet" || permit.credential_id);

  function paint() {
    if (approval && now() >= approval.expires) approval = undefined;
    const state = readOnly ? "publicPreview" : error || (entry?.completed_at ? "delivered" : entry ? "inProgress" :
      approval ? "eligible" : !permit ? "locked" : !fresh() ? "expired" : "ready");
    get("handover-state").textContent = label(state);
    get("collection").hidden = !entry && !approval;
    get("handover-help").textContent = entry ? label(entry.completed_at ? "duplicate" : "finishGuide") : "";
    get("start").hidden = !approval || Boolean(entry);
    get("complete").hidden = !entry || Boolean(entry.completed_at);
    get("start").disabled = get("complete").disabled = writing || Boolean(error);
    get("sync").hidden = !entry?.completed_at || Boolean(entry.result);
    get("sync").disabled = syncing || !online();
    const status = entry?.result?.status || syncState || (entry?.completed_at ? "queued" : "");
    get("sync-state").textContent = status ? label(status) : permit?.mode === "practice" ? label("practiceMode") : "";
    const hash = entry?.result?.hash;
    get("xrpl").hidden = !hash;
    if (hash) get("xrpl").href = "https://testnet.xrpl.org/transactions/" + hash;
    get("setup").hidden = readOnly || Boolean(fresh());
    const credential = get("credential-evidence");
    credential.hidden = !permit?.credential_ledger;
    if (!credential.hidden) {
      const link = credential.querySelector("a");
      link.textContent = `${label("confirmedLedger")} #${permit.credential_ledger} ↗`;
      link.href = "https://testnet.xrpl.org/transactions/" + permit.credential_hash;
    }
    get("enroll-submit").disabled = !db || enrolling || !online();
    get("setup-state").textContent = setupState ? label(setupState) : "";
  }

  async function refresh() {
    const registration = await read(db, "registration");
    if (registration && registration.manifest !== manifest) {
      permit = await verifyPermit(registration, await read(db, "device"));
      manifest = registration.manifest;
    }
    if (permit) entry = await read(db, key());
    if (entry) approval = undefined;
    paint();
  }

  function storageFailed() {
    error = "storageFailed";
    approval = challenge = undefined;
    paint();
  }

  async function enroll(event) {
    event.preventDefault();
    if (!online() || enrolling || fresh()) return;
    enrolling = true;
    setupState = "registering";
    paint();
    try {
      const device = await update(db, "device", current => current || nonce());
      const options = {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Relief-Admin": get("admin").value.trim() },
      };
      const payload = { device, public_key: get("phone-key").value.trim().toLowerCase() };
      const start = await fetch("/api/bluetruth/enrollment-challenge", { ...options, body: JSON.stringify(payload) });
      if (start.status === 409) {
        setupState = "recovery";
        return;
      }
      if (!start.ok) throw new Error("Could not start registration");
      const { mode, challenge } = await start.json();
      if (mode === "testnet") {
        setupState = "signEnrollment";
        paint();
        const reply = new Promise((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error("Registration timed out")), 90_000);
          registrationReply = (message) => {
            clearTimeout(timer);
            message?.challenge === challenge ? resolve(message.signature) : reject(new Error("Registration interrupted"));
          };
        });
        try {
          [payload.proof] = await Promise.all([reply, send({ type: "bluetruth-enrollment", challenge })]);
        } finally {
          registrationReply?.();
          registrationReply = undefined;
        }
      }
      const response = await fetch("/api/bluetruth/enroll", { ...options, body: JSON.stringify(payload) });
      if (!response.ok) {
        setupState = response.status === 409 ? "recovery" : "registerFailed";
        return;
      }
      const registration = await response.json();
      await verifyPermit(registration, device);
      if (permit) await update(db, key(), current =>
        current && !current.token ? { ...current, token: permit.token } : current);
      await update(db, "registration", () => registration);
      changes.postMessage("updated");
      await refresh();
    } catch {
      setupState = "registerFailed";
    } finally {
      get("admin").value = "";
      enrolling = false;
      paint();
    }
  }

  async function receive(message, reply) {
    if (message.type === "bluetruth-enrollment-proof") {
      registrationReply?.(message);
      return;
    }
    if (message.type === "bluetruth-request") {
      approval = challenge = undefined;
      const active = qr();
      if (!fresh() || message.session !== active.session || now() > active.expires) {
        paint();
        await reply({ type: "bluetruth-status", state: "rejected" });
        return;
      }
      const issued = now();
      const expires = Math.min(active.expires, permit.expires_at, issued + 60);
      const body = ["ARM/bluetruth/v1", permit.desk, permit.grant, permit.did, permit.item, permit.quantity,
        active.session, nonce(), issued, expires].join("\n");
      challenge = { body, expires };
      paint();
      await reply({ type: "bluetruth-challenge", challenge: body });
    }
    if (message.type === "bluetruth-proof") {
      const expected = challenge;
      challenge = undefined;
      if (!fresh() || !expected || now() > expected.expires || message.challenge !== expected.body ||
          !/^[a-f0-9]{128}$/.test(message.signature) ||
          !await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, permit.key,
            unhex(message.signature), textBytes(expected.body))) {
        await reply({ type: "bluetruth-status", state: "rejected" });
        return;
      }
      await refresh();
      if (!entry) approval = { proof: { challenge: expected.body, signature: message.signature }, expires: expected.expires };
      paint();
      await reply({ type: "bluetruth-status", state: entry ? entry.completed_at ? "delivered" : "inProgress" : "eligible" });
    }
  }

  async function record(complete) {
    if (writing || error || !permit) return;
    const accepted = approval;
    writing = true;
    paint();
    try {
      await update(db, key(), existing => {
        const timestamp = now();
        if (complete) return existing && !existing.completed_at ? { ...existing, completed_at: Math.max(timestamp, existing.started_at) } : existing;
        if (existing || !fresh() || !accepted || timestamp >= accepted.expires) return existing;
        return { proof: accepted.proof, started_at: timestamp, token: permit.token };
      });
      approval = undefined;
      changes.postMessage("updated");
      await refresh();
      if (complete) sync();
    } catch {
      storageFailed();
    } finally {
      writing = false;
      paint();
    }
  }

  async function sync() {
    if (!online() || syncing || !entry?.completed_at || entry.result || error) return;
    clearTimeout(retryTimer);
    syncing = true;
    syncState = "syncing";
    paint();
    try {
      const { proof, started_at, completed_at } = entry;
      const response = await fetch("/api/bluetruth/receipt", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-BlueTruth-Desk": entry.token ?? permit.token },
        body: JSON.stringify({ proof, started_at, completed_at }),
        signal: AbortSignal.timeout(20000),
      });
      if (!response.ok) throw new Error("Sync failed");
      const result = await response.json();
      if (response.status === 202 && result.status === "pending") {
        syncState = "pending";
        retryTimer = setTimeout(sync, 5000);
      } else if (result.status === "practice" || (
        result.status === "validated" && /^[a-f0-9]{64}$/i.test(result.hash)
      )) {
        await update(db, key(), existing => ({ ...existing, result }));
        changes.postMessage("updated");
        await refresh();
      } else {
        throw new Error("Invalid sync response");
      }
    } catch {
      syncState = "syncFailed";
    } finally {
      syncing = false;
      paint();
    }
  }

  return {
    paint, receive, sync,
    isReady: () => Boolean(fresh()),
    isComplete: () => Boolean(entry?.completed_at),
    disconnect() { challenge = undefined; registrationReply?.(); },
    async init() {
      if (readOnly) return;
      get("enroll").addEventListener("submit", enroll);
      get("start").addEventListener("click", () => record(false));
      get("complete").addEventListener("click", () => record(true));
      get("sync").addEventListener("click", sync);
      try {
        db = await openLedger(ledgerName);
        db.onversionchange = () => { db.close(); storageFailed(); };
        changes.onmessage = () => refresh().catch(storageFailed);
        await refresh();
        sync();
      } catch {
        storageFailed();
      }
    },
  };
}
