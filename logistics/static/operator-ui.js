import { currentLanguage } from "./language.js";
import { bindLanguage, localizePage, translation } from "./page-language.js";

const $ = id => document.getElementById(id);
const labels = {
  operations: ["管理者操作 · AI / BlueTruth", "Operator controls · AI / BlueTruth"],
  token: ["管理者トークン", "Operator token"], draft: ["根拠と取引案を確認", "Review evidence and transaction drafts"],
  approve: ["配分を承認", "Approve allocations"], ticket: ["BlueTruth用の署名済み請求を保存", "Download signed BlueTruth claim"],
  relay: ["署名済み請求の手動中継", "Manually relay a signed claim"],
  city: ["市", "City"], foundation: ["財団", "Foundation"],
  live: ["XRPL Testnet", "XRPL Testnet"], practice: ["練習モード", "Practice mode"],
  busy: ["処理中…", "Working…"], pending: ["請求受付・未確定", "Claim received / pending"],
  paid: ["給付済み", "Paid"], trustLine: ["Trust Lineあり", "Trust Line found"],
  noTrustLine: ["Trust Line未設定", "Trust Line missing"],
  docsUsed: ["公式XRPL資料をAIの説明に使用", "Official XRPL documentation included in the AI analysis"],
  readOnly: ["公開デモは閲覧専用です。管理者操作には給付APIへ接続した環境を使用します。",
    "The public demo is read-only. Operator actions require a server connected to the relief API."],
  allocationHeading: ["給付案の確認と承認", "Review and approve allocations"],
  relayGuide: ["署名済み請求をAndroidに渡します。受付端末は通信が戻った後、同じ請求を中継します。",
    "Transfer the signed claim to Android. The receiving device relays the same claim when connectivity returns."],
};
const t = key => translation(labels, key);
let view, draft, claimReceipt, busy = false;

function text(tag, value) {
  const node = document.createElement(tag);
  node.textContent = value;
  return node;
}

function paint() {
  localizePage(labels);
  const ready = view && !view.read_only && !busy;
  $("operator-read-only").hidden = !view?.read_only;
  $("agent-plan").disabled = !ready;
  $("relay-file").disabled = !ready;
  $("allocate").disabled = !ready || !draft || view.rows.length > 0;
  $("ticket").disabled = true;
  if (claimReceipt) {
    const { claim_id, mode, status, settlements } = claimReceipt;
    const links = (settlements ?? []).map(row => {
      const link = text("a", `${t(row.donor)} · #${row.ledger} ↗`);
      link.href = `https://testnet.xrpl.org/transactions/${encodeURIComponent(row.hash)}`;
      const line = document.createElement("p");
      line.append(link);
      return line;
    });
    $("claim-receipt").replaceChildren(
      text("p", `${t(status)} · ${t(mode === "testnet" ? "live" : "practice")}`),
      text("code", claim_id), ...links,
    );
  } else $("claim-receipt").replaceChildren();
  if (!view) return;
  $("relief-mode").textContent = `${t(view.mode === "testnet" ? "live" : "practice")} · ${view.asset}`;
  $("auth-field").hidden = view.mode !== "testnet" || view.read_only;
  if (draft) {
    const info = [];
    if (draft.tools.length) info.push(text("p", draft.tools.join(", ")));
    if (draft.documentation_used) info.push(text("p", t("docsUsed")));
    if (draft.analysis) {
      info.push(text("p", draft.analysis[currentLanguage() === "en" ? "summary_en" : "summary_ja"]));
      info.push(text("p", [draft.analysis.report_id, draft.analysis.location ?? draft.analysis.road,
        draft.analysis.observed_at].join(" · ")));
    }
    if (draft.issues.length) info.push(text("p", draft.issues.join(", ")));
    for (const [donorId, check] of Object.entries(draft.preflight)) {
      info.push(text("p", `${t(donorId)} · ${check.error || t(check.trust_line ? "trustLine" : "noTrustLine")} · ${check.balance ?? "—"} ${view.asset}`));
    }
    info.push(text("pre", JSON.stringify(draft.proposals.map(row => row.draft), null, 2)));
    $("agent-output").replaceChildren(...info);
  }
  const household = view.rows.filter(row => row.household === "household-a");
  $("ticket").disabled = !ready || !household.length || household.some(row => row.status !== "locked");
}

async function api(path = "", body) {
  const headers = {};
  if ($("admin-token").value) headers["X-Relief-Admin"] = $("admin-token").value;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const result = await fetch("/api/relief" + path, { method: path ? "POST" : "GET", headers,
    body: body === undefined ? undefined : JSON.stringify(body) });
  const data = await result.json();
  if (!result.ok) throw new Error(typeof data.detail === "string" ? data.detail : `HTTP ${result.status}`);
  return data;
}

async function refresh() {
  view = await api();
  paint();
}

async function action(job) {
  if (busy || !view || view.read_only) return;
  busy = true;
  $("operator-status").textContent = t("busy");
  paint();
  try {
    const notice = await job();
    await refresh();
    $("operator-status").textContent = notice || "";
  } catch (error) {
    $("operator-status").textContent = error.message;
  } finally {
    busy = false;
    paint();
  }
}

$("agent-plan").onclick = () => action(async () => { draft = await api("/agent"); });
$("allocate").onclick = () => action(() => api("/allocate").then(() => ""));
$("ticket").onclick = () => action(async () => {
  const claim = await api("/ticket");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([JSON.stringify(claim)], { type: "application/json" }));
  link.download = `blue-truth-${claim.claim_id}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
});
$("relay-file").onchange = event => {
  const file = event.target.files[0];
  event.target.value = "";
  if (file) action(async () => {
    claimReceipt = undefined;
    paint();
    if (file.size > 65536) throw new Error("Maximum claim size: 64 KiB");
    claimReceipt = await api("/claim", JSON.parse(await file.text()));
  });
};
bindLanguage(paint);
refresh().catch(error => { $("operator-status").textContent = error.message; });
setInterval(() => { if (!busy) refresh().catch(() => {}); }, 5000);
