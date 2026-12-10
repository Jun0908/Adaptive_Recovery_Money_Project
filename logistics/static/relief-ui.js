import { currentLanguage } from "./language.js";
import { renderOracleScore } from "./oracle-score.js?v=a40-1";
import { paintFlow } from "./relief-flow.js";
import { paintCase } from "./relief-case.js?v=a40-1";
import { bindLanguage, localizePage, translation } from "./page-language.js";

const $ = id => document.getElementById(id);
const labels = {
  fundLine:["給付","Payout"], signalLine:["観測・請求","Evidence / claim"], returnLine:["返還","Refund"],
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
  shakeThreshold: ["震度6弱以上", "JMA intensity 6 Lower or above"],
  waveThreshold: ["沖合の津波が3 m以上", "Offshore tsunami of at least 3 m"],
  routeThreshold: ["複合災害の道路閉鎖を適用して倉庫から再探索", "Search from the warehouse after compound-scenario closures"],
  blocked: ["到達不能", "Unreachable"], connected: ["配送可能", "Reachable"],
  pointsUnit: ["点", " pts"],
  scoreSum: ["被害スコア", "Damage score"],
  donorRules: ["市は対象地区の登録世帯に各{base} RLUSD。財団は地区が孤立し、被害スコアが70以上の場合に世帯Aへ{extra} RLUSDを加算します。",
    "The city allocates {base} RLUSD per registered household in the affected district. The foundation adds {extra} RLUSD for household A if the district is isolated and its damage score reaches 70."],
  status: ["ドナー別の給付状況", "Donor settlement"],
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
  credentialExpiry: ["資格の有効期限", "Credential expires"],
  syntheticId: ["合成ID", "Synthetic ID"], trustLine: ["Trust Lineあり", "Trust Line found"],
  noTrustLine: ["Trust Line未設定", "Trust Line missing"],
  historicalData: ["2011年の実データ", "Historical evidence from 2011"],
  payoutOracle: ["給付デモの判定根拠と合成ID", "Payout decision evidence and synthetic IDs"],
  historicalLimit: ["震度6弱以上を40点、沖合の津波観測3 m以上を30点として集計します。2011年当日の道路別の到達可否は未確認です。",
    "The score assigns 40 points for JMA intensity 6 Lower or higher and 30 for an offshore wave of at least 3 m. Road-by-road access in 2011 is unverified."],
  replay: ["2011年の実観測＋配送シミュレーション", "2011 observations + routing simulation"],
  syntheticPayout: ["この給付デモの判定には模擬観測を使用", "This payout drill used simulated observations"],
  operatorLink: ["管理者用", "Operator controls"],
  sourceMap: ["国土地理院の浸水地図を開く", "Open the GSI inundation map"],
  verifiedReceipts: ["同じ判定の過去のTestnet取引6件（JSON）", "Archived Testnet receipts for the same decision (JSON)"],
};
const t = name => translation(labels, name);
let view;
let archivedRun;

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
  localizePage(labels);
  const donor = $("donor").value || "all";
  $("donor").replaceChildren(...["all", "city", "foundation"].map(id => new Option(t(id), id)));
  $("donor").value = donor;
  if (!view) return;
  $("verified-receipts").hidden = !archivedRun || archivedRun.evidence_sha256 !== view.oracle.evidence_sha256 ||
    !view.policy.every(row => archivedRun.grants.some(grant => grant.id === row.id && grant.amount === row.amount));
  paintFlow(view);
  paintCase(view);
  $("decision-rule").textContent = view.oracle.review_required
    ? (currentLanguage() === "ja" ? "道路報告の確認待ち。配分は保留です。" : "Road reports require review. Allocation is on hold.")
    : t("donorRules").replace("{base}", view.oracle.grant_amounts?.base ?? 100)
      .replace("{extra}", view.oracle.grant_amounts?.["isolated-top-up"] ?? 50);
  $("relief-mode").textContent = `${t(view.mode === "testnet" ? "live" : "practice")} · ${view.asset}`;
  paintHistorical(view.historical_oracle);
  $("score").textContent = `${view.oracle.score}/100 · ${t(view.oracle.profile === "historical_replay" ? "replay" : "syntheticPayout")}`;
  renderOracleScore(view.oracle, currentLanguage(), $("score-inputs"), $("score-equation"));
  const drill = view.oracle.observations.filter(row => row.time && row.kind !== "recorded" && row.kind !== "mapped");
  $("evidence").replaceChildren(...drill.map(row => text("p",
    `${row.id} · ${t(row.id)} · ${currentLanguage() === "ja" ? row.value + " · " : ""}${row.points}/100 · ${row.time}`)));
  if (view.oracle.evidence_sha256) {
    const hash = text("p", "EscrowCreate Memo · SHA-256 · " + view.oracle.evidence_sha256);
    hash.style.overflowWrap = "anywhere";
    $("evidence").append(hash);
  }
  $("credentials").replaceChildren(...(view.households ?? []).map(row => {
    const line = text("p", `${t(row.id)} · ${t("syntheticId")}`);
    if (row.credential_hash) {
      line.append(" · ", transaction(row.credential_hash, t("credential")));
      if (row.credential_expires_at) {
        const expiry = new Intl.DateTimeFormat(currentLanguage(), {
          dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Tokyo",
        }).format(new Date(row.credential_expires_at * 1000));
        line.append(" · ", `${t("credentialExpiry")} ${expiry} JST`);
      }
    }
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
}

async function refresh() {
  const result = await fetch("/api/relief");
  if (!result.ok) throw new Error(`HTTP ${result.status}`);
  view = await result.json();
  $("payment-status").textContent = "";
  paint();
}
$("donor").onchange = paint;
if (location.hash === "#oracle") $("oracle").open = true;
bindLanguage(paint);
fetch("/a40-testnet-receipts.json").then(response => response.ok ? response.json() : null)
  .then(record => { archivedRun = record; if (view) paint(); }).catch(() => {});
refresh().catch(error => { $("payment-status").textContent = error.message; });
setInterval(() => refresh().catch(() => {}), 5000);
