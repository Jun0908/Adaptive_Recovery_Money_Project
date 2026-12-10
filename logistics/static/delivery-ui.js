import { currentLanguage } from "./language.js";

const $ = id => document.getElementById(id);
const say = (ja, en) => currentLanguage() === "en" ? en : ja;
const runButton = $("run-delivery-agent");
let execution, enabled = false, busy = false, problem;

const reasons = {
  verified_open: ["署名と時刻を検証でき、経路は通行可能", "Signature and timestamp verified. Road is open."],
  stale_report: ["報告が古い", "Report is stale"],
  access_unconfirmed: ["最新報告でも通行可否が未確認", "Latest report does not confirm access"],
  invalid_report: ["報告の署名または対象が不一致", "Report signature or scope did not match"],
  agent_unavailable: ["AIの応答を確認できない", "Agent response unavailable"],
  agent_held: ["Agentが保留を選択", "Agent chose to hold"],
  skill_unavailable: ["公式XRPL Skillを取得できないため資金照会を保留", "Funding check held because the official XRPL skills are unavailable"],
  ledger_check_unavailable: ["Testnet照会結果を確認できない", "Testnet lookup unavailable"],
  insufficient_balance: ["残高不足で保留", "Held for insufficient balance"],
  missing_trust_line: ["Trust Lineが未設定", "Missing Trust Line"],
  frozen_trust_line: ["Trust Lineが凍結中", "Trust Line is frozen"],
  unauthorized_trust_line: ["Trust Lineの承認が必要", "Trust Line authorization required"],
  recipient_limit: ["宛先の受領上限を超える", "Recipient limit would be exceeded"],
  issuer_locking_disabled: ["発行者のEscrow利用設定を確認できない", "Issuer has not enabled token locking"],
  awaiting_approval: ["資金を確認済み・管理者承認待ち", "Funds checked. Awaiting operator approval."],
};

function label(key) {
  return reasons[key] ? say(...reasons[key]) : key;
}

function element(tag, value) {
  const node = document.createElement(tag);
  if (value !== undefined) node.textContent = value;
  return node;
}

function evidence(title, children) {
  const details = element("details");
  details.append(element("summary", title), ...children);
  return details;
}

function reportDetails(tool) {
  const report = tool.report;
  return evidence(say("追加照会の証拠", "Road lookup evidence"), [
    element("p", `${tool.name} → ${tool.provider}`),
    element("p", `${report.id} · ${report.observed_at} · ${label(tool.verification)}`),
    element("p", `SHA-256 · ${tool.record_sha256}`),
    element("pre", JSON.stringify(report, null, 2)),
  ]);
}

function fundingDetails(funding, run) {
  const items = [
    element("p", `${funding.name} · ${funding.methods.join(" / ")}${funding.ledger ? " · #" + funding.ledger : ""}`),
  ];
  if (funding.issuer) items.push(element("p", `${funding.network} · RLUSD issuer · ${funding.issuer}`));
  for (const skill of run.skills) {
    const link = element("a", skill.name);
    link.href = skill.url;
    link.target = "_blank";
    link.rel = "noopener";
    const entry = element("p");
    entry.append(link, ` · SHA-256 ${skill.sha256}`);
    items.push(entry);
  }
  for (const row of funding.rows ?? []) {
    items.push(element("p", say(
      `財団${row.role} · 必要 ${row.amount} / 残高 ${row.balance ?? "取得不可"} RLUSD · ${label(row.status)}`,
      `Foundation ${row.role} · ${row.amount} required / ${row.balance ?? "unavailable"} RLUSD balance · ${label(row.status)}`,
    )));
    if (row.donor_trust_line !== undefined) {
      const flag = yes => yes ? say("あり", "found") : say("なし", "missing");
      items.push(element("p", say(`Trust Line · ドナー ${flag(row.donor_trust_line)} / 宛先 ${flag(row.recipient_trust_line)}`,
        `Trust Line · donor ${flag(row.donor_trust_line)} / recipient ${flag(row.recipient_trust_line)}`)));
    }
  }
  return evidence(say("Testnet照会・署名前のEscrow案", "Testnet preflight and unsigned Escrow previews"), [
    ...items,
    element("p", say("前回のTestnetデモ口座を仮の財団・店舗・配送事業者に割り当てています。解除条件は承認時に設定します。",
      "Testnet accounts from the previous demo stand in for foundations and suppliers. Release conditions are set at approval.")),
    element("pre", JSON.stringify(run.drafts, null, 2)),
  ]);
}

function renderRun(run) {
  const card = element("article");
  card.className = "delivery-run";
  const proposed = run.decision === "propose";
  const heading = element("h3", say("地区内の店舗から配布拠点へ", "Local shop to distribution hub"));
  card.append(heading, element("strong", proposed ? say("配送案 · 水50 L", "Delivery proposal · 50 L water") :
    say("保留", "Hold")), element("p", label(run.reason)));
  const funding = run.tools.find(tool => tool.name === "check_testnet_funding");
  if (funding) {
    const blocked = (funding.rows ?? []).filter(row => row.status !== "awaiting_approval");
    if (blocked.length) card.append(element("p", say(
      `財団${blocked.map(row => row.role).join("・")}の資金枠は保留`,
      `Funding held for foundation ${blocked.map(row => row.role).join(", ")}`,
    )));
  }
  const trace = element("p", `Claude · ${run.run_id}`);
  trace.className = "delivery-run-id";
  card.append(trace, element("p", `${run.initial_report.id} · ${run.initial_report.observed_at} · ${label(run.initial_verification)}`));
  for (const tool of run.tools) {
    card.append(tool.report ? reportDetails(tool) : fundingDetails(tool, run));
  }
  return card;
}

export function paintDelivery() {
  runButton.disabled = !enabled || busy;
  const status = $("delivery-agent-status");
  const run = execution?.runs.find(entry => entry.scenario === "clear");
  if (busy) status.textContent = say("Claudeがこの配送案を確認中…", "Claude is assessing this delivery…");
  else if (problem) status.textContent = say("実行結果を取得できませんでした。", "Could not load the agent result.");
  else if (run) status.textContent = `${execution.delivery.id} · ${execution.executed_at}`;
  else status.textContent = enabled ? "" : say("実行にはAgentを有効にした給付サーバーが必要です。",
    "Running the assessment requires a server with the delivery agent enabled.");
  $("delivery-result").replaceChildren(...(run ? [renderRun(run)] : []));
}

async function load() {
  try {
    const response = await fetch("/api/delivery/latest");
    if (!response.ok) return;
    const state = await response.json();
    enabled = state.enabled;
    execution = state.comparison;
  } catch {
    enabled = false;
  } finally {
    paintDelivery();
  }
}

runButton.onclick = async () => {
  busy = true;
  problem = false;
  paintDelivery();
  try {
    const response = await fetch("/api/delivery/compare", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: "{}",
    });
    if (!response.ok) throw new Error("Agent execution unavailable");
    execution = await response.json();
  } catch {
    problem = true;
  } finally {
    busy = false;
    paintDelivery();
  }
};
load();
