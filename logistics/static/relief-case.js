import { currentLanguage } from "./language.js";

const $ = id => document.getElementById(id);
const tr = (ja, en) => currentLanguage() === "ja" ? ja : en;
const states = new Map();
let selected = "foundation-a", view, previous, supply, supplyError = false, showReference = false;

function node(tag, value, className) {
  const element = document.createElement(tag);
  if (value !== undefined) element.textContent = value;
  if (className) element.className = className;
  return element;
}

function txLink(hash, title) {
  const link = node("a", title);
  link.href = "https://testnet.xrpl.org/transactions/" + encodeURIComponent(hash);
  link.target = "_blank"; link.rel = "noopener";
  return link;
}

function openEvidence() {
  $("oracle").open = true;
  $("oracle").querySelector("summary").focus();
  $("oracle").scrollIntoView({block:"start"});
}

function panel(title, category) {
  const section = node("article", undefined, "trace-panel");
  section.append(node("p", category, "trace-category"), node("h3", title));
  return section;
}

function evidencePanel() {
  const {oracle} = view;
  const archive = oracle.profile === "historical_replay";
  const reference = showReference && !archive && view.historical_oracle;
  const evidence = reference || oracle;
  const section = panel(tr("唐桑の被害判定", "Karakuwa damage assessment"), tr("被害データ  /  オフチェーン", "Evidence  /  Off-chain"));
  const number = node("div", undefined, "trace-number");
  number.append(node("b",evidence.score),node("small"," / 100"));
  section.append(number,node("span",reference ? tr("2011年の実観測のみ · この取引とは別","2011 observations only · separate from this grant") : archive ? tr("2011年の実測＋経路推定","2011 observations + route model") : tr("この給付は模擬観測","Simulated inputs for this grant"),"origin"));
  const scale = node("div",undefined,"score-scale");
  scale.setAttribute("aria-hidden","true");
  for (const obs of evidence.observations.filter(item=>item.points>0)) {
    const segment = node("i");
    segment.style.width = obs.points + "%";
    scale.append(segment);
  }
  section.append(scale);
  const names = {
    "S-01":tr("揺れ（模擬）","Shaking (drill)"), "R-01":tr("通行止め（模擬）","Closure (drill)"),
    "JMA-2011":tr("唐桑町の計測震度","Instrumental intensity"), "GPS-2011":tr("沖合の津波","Offshore wave"),
    "G-01":tr("配送経路の推定","Modelled access"),
  };
  for (const obs of evidence.observations.filter(r => r.points != null && !(archive && r.id === "R-01"))) {
    const line = node("div",undefined,"signal-row");
    let value = obs.measurement ?? (obs.id === "G-01" ? (oracle.isolated ? tr("孤立","Isolated") : tr("到達可","Reachable")) : obs.id === "S-01" ? tr("震度6弱","JMA 6 lower") : tr("閉鎖","Closed"));
    if (obs.id === "GPS-2011") value = "≥ " + value + " m";
    const source = node(obs.url ? "a" : "span",names[obs.id] || obs.id);
    if (obs.url) { source.href=obs.url; source.target="_blank"; source.rel="noopener"; }
    line.append(source,node("strong",value),node("small","+"+obs.points));
    section.append(line);
  }
  if (!archive && view.historical_oracle) {
    const compare=node("button",reference ? tr("← 給付時の入力に戻る","← Grant inputs") : tr("2011年の実測と比較","Compare 2011 observations"),"compare-input");
    compare.setAttribute("aria-pressed",String(Boolean(reference)));
    compare.onclick=()=>{showReference=!showReference; render(); document.querySelector(".compare-input")?.focus();};
    section.append(compare);
  }
  const sources = node("button",tr("出典と内訳 ↓","Evidence details ↓"),"text-control");
  sources.onclick = openEvidence; section.append(sources);
  return section;
}

function rulePanel(row) {
  const topup = row.rule === "isolated-top-up";
  const section = panel(topup ? tr("財団の孤立加算","Foundation isolation grant") : tr("市の基礎給付","City base grant"),tr("資格と配分  /  オフチェーン","Eligibility & policy  /  Off-chain"));
  const number = node("div",undefined,"trace-number");
  number.append(node("b",row.amount),node("small",view.asset === "Test fixture token" ? " ARM" : " RLUSD"));
  section.append(number,node("p",topup ? tr("対象地区の世帯A・孤立・70点以上で加算。","Top-up for household A in the affected zone when isolated and scoring 70+.") : tr("対象地区の登録世帯に、1世帯1枠。","One allocation per registered household in the affected zone.")));
  const household = view.households.find(h=>h.id===row.household);
  const id = household?.credential_hash;
  section.append(id ? txLink(id,tr("合成IDの資格受諾 ↗","Synthetic-ID credential receipt ↗")) : node("small",tr("受給資格は合成の世帯台帳で照合","Eligibility uses a synthetic household register")));
  section.append(node("p",tr("AIは根拠を要約。配分額はルールで決まり、管理者が承認。","AI summarizes evidence. Rules set the amount. An operator approves allocation."),"trace-note"));
  return section;
}

function ledgerPanel(row) {
  const section = panel(tr("共通台帳で照合","Verify on the shared ledger"),tr("資金の執行  /  XRPL","Execution  /  XRPL"));
  const returned = row.status === "returned", paid = row.status === "paid";
  const endType = returned ? "EscrowCancel" : "EscrowFinish";
  const route = node("div",undefined,"grant-route"+(returned ? " return-route" : ""));
  const funder = row.donor === "city" ? tr("市","City") : tr("財団","Foundation");
  const house = row.household === "household-a" ? tr("世帯A","Home A") : tr("世帯B","Home B");
  const glyphs = {
    bank:"M2 9l10-6 10 6z M5 12v7m5-7v7m4-7v7m5-7v7M2 22h20",
    lock:"M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3m-4 4v3",
    home:"M2 11l10-8 10 8m-3-1v11H5V10m5 11v-7h4v7",
  };
  const stops = [["bank",funder],["lock","Escrow"]];
  if (returned || paid) stops.push([returned ? "bank" : "home",returned ? funder : house]);
  for (const [shape,label] of stops) {
    const station = node("span",undefined,"route-station");
    const icon = document.createElementNS("http://www.w3.org/2000/svg","svg");
    icon.setAttribute("viewBox","0 0 24 24"); icon.setAttribute("aria-hidden","true");
    const path = document.createElementNS(icon.namespaceURI,"path");
    path.setAttribute("d",glyphs[shape]); icon.append(path);
    station.append(icon,node("small",label)); route.append(station);
  }
  if (row.create_hash || view.mode === "practice" && row.status && row.status !== "planned") section.append(route);
  section.append(node("strong",paid ? tr("署名済み請求 → 着金","Signed claim → paid") : returned ? tr("期限超過 → 市へ返還","Expired → returned to city") : row.status === "expired" ? tr("失効・返還待ち","Expired · awaiting return") : row.status === "locked" ? tr("期限付きで拘束中","Locked until settlement") : tr("配分案・未確定","Proposed · unconfirmed"),"settlement-title"));
  for (const [hash,type,ledger] of [[row.create_hash,"EscrowCreate",row.ledger],[row.settlement_hash,endType,row.settlement_ledger]]) {
    if (hash && view.mode === "testnet") section.append(txLink(hash,type + "  #" + ledger + " ↗"));
  }
  if (view.mode === "testnet" && row.settlement_hash && row.create_hash) {
    const status = states.get(row.settlement_hash);
    const control = node("button", status === "verified" ? tr("✓ 公開台帳と一致","✓ Matched public ledger") : status === "loading" ? tr("台帳に照会中…","Querying public ledger…") : tr("公開ノードで照合 ↗","Check public node ↗"),"verify-button");
    control.disabled = status === "loading" || status === "verified";
    control.onclick = () => verify(row);
    section.append(control);
    if (status === "failed") section.append(node("small",tr("照合できませんでした。再試行できます。","Could not verify. Try again.")));
  } else section.append(node("p",tr("台帳で確定した取引には領収記録が付きます。","A ledger receipt appears for each validated Testnet transaction."),"trace-note"));
  return section;
}

// Read both transactions from a public Testnet node, independently of the local snapshot.
async function readPair(hashes) {
  return new Promise((resolve,reject)=>{
    const ws = new WebSocket("wss://s.altnet.rippletest.net:51233");
    const results = new Map();
    const timer = setTimeout(()=>end(false),10000);
    function end(ok) {
      clearTimeout(timer); ws.onclose = ws.onerror = null; ws.close();
      if (ok) resolve([results.get(0),results.get(1)]); else reject(new Error("Ledger unavailable"));
    }
    ws.onerror = ws.onclose = ()=>end(false);
    ws.onopen = ()=>hashes.forEach((hash,id)=>ws.send(JSON.stringify({command:"tx",id,transaction:hash,api_version:2})));
    ws.onmessage = event=>{
      try {
        const {id,result,status} = JSON.parse(event.data);
        if (status !== "success" || !result?.validated || result.meta?.TransactionResult !== "tesSUCCESS" || result.hash !== hashes[id]) {end(false); return;}
        results.set(id,result); if (results.size === hashes.length) end(true);
      } catch {end(false);}
    };
  });
}

async function verify(row) {
  const snapshot = view, key = row.settlement_hash;
  states.set(key,"loading"); render();
  try {
    const [lock,end] = await readPair([row.create_hash,key]);
    const tx = lock.tx_json, settlement = end.tx_json;
    const matchesObject = (receipt,change)=>receipt.meta.AffectedNodes.some(n=>
      n[change]?.LedgerEntryType === "Escrow" && n[change].LedgerIndex === row.escrow_id);
    const token = snapshot.asset !== "RLUSD" || (tx.Amount?.issuer === "rpcFL7MzZvGYFCihoUx9nrhhgAp4nSDdvG" && tx.Amount.currency === "524C555344000000000000000000000000000000");
    const valid = tx.TransactionType === "EscrowCreate" && tx.Account === snapshot.wallets[row.donor] &&
      tx.Destination === snapshot.wallets[row.household] && Number(tx.Amount?.value) === row.amount && token &&
      tx.CancelAfter + 946684800 === row.expires_at && !!tx.Condition &&
      settlement.TransactionType === (row.status === "returned" ? "EscrowCancel" : "EscrowFinish") &&
      settlement.Owner === tx.Account && settlement.OfferSequence === tx.Sequence &&
      lock.ledger_index === row.ledger && end.ledger_index === row.settlement_ledger &&
      matchesObject(lock,"CreatedNode") && matchesObject(end,"DeletedNode");
    states.set(key,valid ? "verified" : "failed");
  } catch {states.set(key,"failed");}
  render();
}

function render() {
  if (!view) return;
  const rows = view.rows.length ? view.rows : view.policy;
  const row = rows.find(r=>r.id===selected) || rows[0];
  const picker = $("case-picker");
  picker.replaceChildren(...rows.map(r=>{
    const name = r.donor === "city" ? tr("市","City") : tr("財団","Foundation");
    const b = node("button",name+" → "+(r.household === "household-a" ? "A" : "B")+" · "+r.amount);
    b.setAttribute("aria-pressed",String(r===row));
    b.onclick=()=>{selected=r.id; render(); picker.children[rows.indexOf(r)]?.focus();};
    return b;
  }));
  $("case-trace").replaceChildren(evidencePanel(),...(row ? [rulePanel(row),ledgerPanel(row)] : [node("p",tr("配分保留・根拠を確認してください。","Allocation on hold pending review."))]));
  renderSupply();
}

function renderSupply() {
  const water = supply?.inventory.find(i=>i.item_id==="water");
  $("supply-scenario").textContent = water ? tr(
    `唐桑の複合災害シナリオでは3日間で水が${water.shortage} L不足する見積もりです。店舗・物流への調達資金は構想段階です。`,
    `The three-day Karakuwa scenario models a ${water.shortage} L water shortage. Supplier and logistics financing is planned.`) :
    supplyError ? tr("物流シナリオを取得できませんでした。","The logistics scenario is unavailable.") : "";
}
$("continuity").addEventListener("toggle",async ()=>{
  if (!$("continuity").open || supply) return;
  try {
    const response=await fetch("/api/prediction/simulate",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({scenario:"compound",days:3,closed_road_ids:[]})});
    if (!response.ok) throw new Error();
    supply=(await response.json()).districts.find(d=>d.id==="peninsula");
    supplyError=!supply;
  } catch {supplyError=true;}
  renderSupply();
});

export function paintCase(next) {
  view=next;
  const key=JSON.stringify([currentLanguage(),view.mode,view.asset,view.rows,view.policy,view.households,view.oracle]);
  if (previous!==key) { previous=key; render(); }
}
