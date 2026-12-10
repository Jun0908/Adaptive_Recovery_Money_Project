import { currentLanguage, setLanguage } from "./language.js";
import { paintFlow } from "./relief-flow.js";
import { paintCase } from "./relief-case.js";
import { paintSupply } from "./supply-story.js";

const $ = id => document.getElementById(id);
const labels = {
  fundLine:["給付","Payout"], signalLine:["観測・請求","Evidence / claim"], returnLine:["返還","Refund"],
  lead: ["世界からの支援で、唐桑に水を届ける。", "Getting water to Karakuwa with overseas aid"],
  supplyMode: ["物資配送シナリオ · 模擬", "Illustrative supply scenario"],
  supplyPlace: ["気仙沼市 ／ 唐桑地区", "Kesennuma City / Karakuwa"],
  waterNeed: ["必要な水", "Water needed"], waterHub: ["拠点に到着（累計）", "Delivered to hub"],
  waterHomes: ["住民に引渡し（累計）", "Received by residents"],
  supplyBasis: ["この場面の根拠・前提", "Evidence and assumptions"],
  supplyFunding: ["ドナー資金（RLUSD）", "Donor funds (RLUSD)"], supplyWater: ["水の配送経路", "Water delivery route"],
  directTitle: ["住民への直接給付", "Direct household grants"],
  promise: ["市と財団が別々に資金を確保し、条件に合う世帯への着金と未使用分の返還を同じ台帳で検証できます。",
    "The city and foundation lock funds separately. Both can verify each household payout and the return of unclaimed funds on one ledger."],
  areaMap: ["唐桑方面の配送地図 ↗", "Karakuwa logistics map ↗"], zoneModel: ["枠線は模擬地区", "Modelled zone boundary"],
  traceTitle: ["給付の根拠をたどる", "Trace a grant"], continuity: ["通信断の受付と地域の供給回復", "Offline claims and supply recovery"],
  offlinePath: ["BlueTruthは署名済み請求を端末に保留し、回線復旧後に中継します。着金はXRPLで確定します。この給付記録にBluetooth経由を証明する記録はありません。",
    "BlueTruth queues a signed claim for relay when connectivity returns. Settlement happens on XRPL. These receipts do not identify the transport used."],
  openLogistics: ["物資の不足と事前配置を地図で見る ↗", "Explore shortages and pre-positioning on the map ↗"],
  place: ["気仙沼", "Kesennuma"], relief: ["災害給付", "Relief payments"],
  flowTitle: ["給付金の行き先", "Where relief money goes"], cityHall: ["市役所", "City hall"],
  vault: ["XRPL 金庫", "XRPL escrow"], loadingStory: ["給付記録を読み込み中…", "Loading payments…"],
  records: ["給付額と取引記録", "Amounts and transaction receipts"],
  oracleDetails: ["被害データと給付条件", "Damage evidence and donor rules"],
  operations: ["管理者操作 · AI / BlueTruth", "Operator controls · AI / BlueTruth"],
  donorRules: ["市は対象地区の登録世帯に各100 RLUSD。財団は地区が孤立し、被害スコアが70以上の場合に世帯Aへ50 RLUSDを加算します。",
    "The city allocates 100 RLUSD per registered household in the affected district. The foundation adds 50 RLUSD for household A if the district is isolated and its damage score reaches 70."],
  map: ["配送地図", "Logistics map"], oracle: ["被害オラクル", "Damage oracle"],
  token: ["管理者トークン", "Operator token"], draft: ["根拠と取引案を確認", "Review evidence and transaction drafts"],
  approve: ["配分を承認", "Approve allocations"], ticket: ["BlueTruth用の署名済み請求を保存", "Download signed BlueTruth claim"],
  status: ["ドナー別の給付状況", "Donor settlement"], relay: ["署名済み請求の手動中継", "Manually relay a signed claim"],
  all: ["全ドナー", "All donors"], city: ["市", "City"], foundation: ["財団", "Foundation"],
  "household-a": ["世帯A", "Household A"], "household-b": ["世帯B", "Household B"],
  allocated: ["配分", "Allocated"], locked: ["拘束中", "Locked"], paid: ["給付済み", "Paid"],
  expired: ["失効・返還待ち", "Expired / awaiting return"], returned: ["返還済み", "Returned"], planned: ["配分処理中", "Preparing"],
  expiredThenReturned: ["失効 → 返還済み", "Expired → returned"],
  household: ["対象世帯", "Household"], amount: ["額", "Amount"], state: ["状態", "State"],
  deadline: ["請求期限", "Deadline"], transaction: ["確定取引", "Validated transactions"],
  create: ["作成", "Created"], finish: ["給付・返還", "Settled"], practice: ["練習モード", "Practice mode"],
  simulated: ["模擬観測", "Simulated observations"], evidence: ["観測根拠", "Evidence"],
  live: ["XRPL Testnet", "XRPL Testnet"], busy: ["処理中…", "Working…"], pending: ["請求受付・未確定", "Claim received / pending"],
  "S-01": ["模擬震度観測", "Synthetic shaking report"], "R-01": ["模擬通行止め報告", "Synthetic road closure report"],
  "G-01": ["配送シミュレーション", "Routing simulation"],
  credential: ["台帳の資格受諾", "Ledger credential acceptance"],
  syntheticId: ["合成ID", "Synthetic ID"], trustLine: ["Trust Lineあり", "Trust Line found"],
  noTrustLine: ["Trust Line未設定", "Trust Line missing"],
  historicalData: ["2011年の実データ", "Historical evidence from 2011"],
  payoutOracle: ["給付デモの判定根拠と合成ID", "Payout decision evidence and synthetic IDs"],
  historicalLimit: ["震度6弱以上を40点、沖合の津波観測3 m以上を30点として集計します。2011年当日の道路別の到達可否は未確認です。",
    "The score assigns 40 points for JMA intensity 6 Lower or higher and 30 for an offshore wave of at least 3 m. Road-by-road access in 2011 is unverified."],
  replay: ["2011年の実観測＋配送シミュレーション", "2011 observations + routing simulation"],
  syntheticPayout: ["この給付デモの判定には模擬観測を使用", "This payout drill used simulated observations"],
  sourceMap: ["国土地理院の浸水地図を開く", "Open the GSI inundation map"],
};
const t = name => labels[name]?.[currentLanguage() === "en" ? 1 : 0] ?? name;
let view, draft, busy = false;

function text(tag, value) {
  const node = document.createElement(tag);
  node.textContent = value;
  return node;
}

function transaction(hash, label) {
  const link = text("a", label);
  link.href = `https://testnet.xrpl.org/transactions/${encodeURIComponent(hash)}`;
  return link;
}

function evidenceLink(url, label) {
  const link = text("a", label);
  link.href = url;
  return link;
}

function paintHistorical(history) {
  if (!history) return;
  $("historical-score").textContent = `${t("historicalData")} · ${history.score}/100`;
  const english = currentLanguage() === "en";
  $("historical-evidence").replaceChildren(...history.observations.map(row => {
    const evidence = text("article", "");
    evidence.className = "oracle-observation";
    evidence.append(text("strong", `${english ? row.station_en : row.station} · ${english ? row.value_en : row.value}`));
    const source = text("small", row.time ? row.time + " · " : "");
    source.append(evidenceLink(row.url, english ? row.source_en : row.source));
    if (row.map_url) source.append(evidenceLink(row.map_url, t("sourceMap")));
    evidence.append(source);
    return evidence;
  }));
}

function paint() {
  document.documentElement.lang = currentLanguage();
  for (const node of document.querySelectorAll("[data-label]")) node.textContent = t(node.dataset.label);
  for (const button of document.querySelectorAll("[data-lang]")) {
    button.setAttribute("aria-pressed", String(button.dataset.lang === currentLanguage()));
  }
  const donor = $("donor").value || "all";
  $("donor").replaceChildren(...["all", "city", "foundation"].map(id => new Option(t(id), id)));
  $("donor").value = donor;
  paintSupply();
  if (!view) return;
  if ($("direct-story").open) paintFlow(view);
  paintCase(view);
  $("decision-rule").textContent = t("donorRules");
  $("relief-mode").textContent = `${t(view.mode === "testnet" ? "live" : "practice")} · ${view.asset}`;
  $("auth-field").hidden = view.mode !== "testnet";
  paintHistorical(view.historical_oracle);
  $("score").textContent = `${view.oracle.score}/100 · ${t(view.oracle.profile === "historical_replay" ? "replay" : "syntheticPayout")}`;
  const drill = view.oracle.observations.filter(row => row.kind !== "recorded" && row.kind !== "mapped");
  $("evidence").replaceChildren(...drill.map(row => text("p",
    `${row.id} · ${t(row.id)} · ${currentLanguage() === "ja" ? row.value + " · " : ""}${row.points}/100 · ${row.time}`)));
  $("credentials").replaceChildren(...(view.households ?? []).map(row => {
    const line = text("p", `${t(row.id)} · ${t("syntheticId")}`);
    if (row.credential_hash) line.append(" · ", transaction(row.credential_hash, t("credential")));
    return line;
  }));
  $("totals").replaceChildren(...Object.entries(view.summary).map(([key, value]) => {
    const tile = text("div", "");
    tile.className = "panel metric";
    tile.append(text("span", t(key)), text("strong", value));
    return tile;
  }));
  const table = document.createElement("table");
  const header = table.createTHead().insertRow();
  for (const name of ["household", "amount", "state", "deadline", "transaction"]) header.append(text("th", t(name)));
  const rows = table.createTBody();
  for (const row of view.rows.filter(row => donor === "all" || row.donor === donor)) {
    const line = rows.insertRow();
    const status = t(row.status === "returned" ? "expiredThenReturned" : row.status);
    for (const value of [`${t(row.donor)} → ${t(row.household)}`, row.amount, status,
      new Date(row.expires_at * 1000).toLocaleTimeString(currentLanguage())]) line.insertCell().textContent = value;
    const tx = line.insertCell();
    if (row.create_hash) tx.append(transaction(row.create_hash, t("create")), " ");
    if (row.settlement_hash) tx.append(transaction(row.settlement_hash, t("finish")));
  }
  $("grants").replaceChildren(table);
  if (draft) {
    const info = [];
    if (draft.tools.length) info.push(text("p", draft.tools.join(", ")));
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
  $("allocate").disabled = busy || !draft || view.rows.length > 0;
  const household = view.rows.filter(row => row.household === "household-a");
  $("ticket").disabled = busy || !household.length || household.some(row => row.status !== "locked");
  $("agent-plan").disabled = busy;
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
  if (busy) return;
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
    if (file.size > 65536) throw new Error("Maximum claim size: 64 KiB");
    const result = await api("/claim", JSON.parse(await file.text()));
    return t(result.status);
  });
};
$("donor").onchange = paint;
$("direct-story").addEventListener("toggle", () => {
  if ($("direct-story").open && view) paintFlow(view);
});
for (const button of document.querySelectorAll("[data-lang]")) {
  button.onclick = () => { setLanguage(button.dataset.lang); paint(); };
}
paint();
refresh().catch(error => { $("operator-status").textContent = error.message; });
setInterval(() => { if (!busy) refresh().catch(() => {}); }, 5000);
