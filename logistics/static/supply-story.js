import { currentLanguage } from "./language.js";
import { advanceTotal, paintSupplyRecords, supplyBudget, supplyDonors, unusedTotal } from "./supply-records.js";

// This storyboard runs locally. It never submits a claim or a ledger transaction.
const frames = [
  { title: ["幹線が寸断すると、水が50 L不足する見込み", "A main road closure could leave a 50 L water shortage"],
    chapter: ["不足予測", "Prediction"], hold: 1500, callout: ["不足見込み 50 L","Projected shortage · 50 L"],
    note: ["気仙沼市・唐桑地区の災害シナリオで、幹線が寸断した場合に生じる物流停止と水の不足を見積もります。50 Lはデモの想定値です。",
      "This simulated disaster scenario estimates the impact of a possible main road closure in Karakuwa. The 50 L shortage is an illustrative estimate."] },
  { title: ["市が水50 Lの事前配置を承認", "The city approves pre-positioning 50 L of water"],
    chapter: ["配送判断", "Route decision"], assessment: true, hold: 3400,
    note: ["幹線が寸断される想定と水の不足見込みをもとに、Agentが地域の店舗での仕入れと地区内の道路を使った事前配置を提案します。市が計画と先払いを承認します。",
      "The agent uses the road closure scenario and projected shortage to propose buying water through the local shop and staging it via a local route. The city approves the plan and the advances."] },
  { title: ["海外の2財団が、120 RLUSDの準備資金を確保", "Two overseas foundations reserve 120 RLUSD for preparation"],
    chapter: ["資金確保", "Funding"], ledger: "reserve", hold: 1600,
    note: ["財団Aは調達の先払い80 RLUSDと追加発注用の予備枠20 RLUSD、財団Bは配送の先払い20 RLUSDを用意します。予備枠は独立したXRPLエスクローです。",
      "Foundation A earmarks 80 RLUSD for procurement and 20 for contingencies. Foundation B earmarks 20 for transport. The contingency has its own XRPL escrow."] },
  { title: ["店舗と配送業者に計100 RLUSDを先払い", "The shop and carrier receive 100 RLUSD in advances"],
    chapter: ["先払い", "Advances"], ledger: "advance", advanceReleased: true, hold: 2050,
    note: ["承認後、店舗に調達費80 RLUSD、配送業者に車両手配費20 RLUSDが着金します。追加発注の予備枠20 RLUSDはエスクローに残ります。",
      "Once approved, the shop receives 80 RLUSD to buy water and the carrier receives 20 RLUSD to book a vehicle. The 20 RLUSD contingency remains in escrow."] },
  { title: ["着金後、店舗が水を仕入れ、配送業者が車両を手配", "The advance pays for water and a delivery vehicle"],
    chapter: ["物資の準備", "Preparation"], advanceReleased: true, delivery: 1, hold: 1800,
    callout: ["水50 L・配送車を確保","50 L and a vehicle secured"],
    note: ["店舗が仕入れた水50 Lを、手配した車両に積み込みます。",
      "The carrier loads the 50 L of water purchased by the shop onto the booked vehicle."] },
  { title: ["発災前に、配布拠点へ水50 Lを事前配置", "All 50 L reach the hub before the disaster"],
    chapter: ["事前配置", "Pre-positioning"], advanceReleased: true, delivery: 2, hub: 50, hold: 1750,
    note: ["配送業者が地区内の利用可能な道を使い、発災前に水を配布拠点へ運びます。",
      "The carrier uses an accessible local route to stage the water at the distribution hub before the disaster."] },
  { title: ["発災後、拠点から住民へ水を配布", "After the disaster, the hub distributes water to residents"],
    callout: ["BlueTruthで受領記録を保留","BlueTruth queues receipts"],
    chapter: ["配布・受領", "Distribution"], advanceReleased: true, delivery: 3, hub: 50, homes: 30, hold: 1500,
    note: ["住民が受け取った数量に署名します。通信断の間はBlueTruthが受領記録を保留し、通信復旧後に中継する想定です。",
      "Residents sign for the quantity received. During an outage, BlueTruth would queue the signed receipt for relay after reconnection."] },
  { title: ["住民が受け取った水50 Lを確認", "Signed receipts confirm residents received 50 L"],
    chapter: ["受領確認", "Receipt check"], advanceReleased: true, delivery: 3, hub: 50, homes: 50, hold: 2200,
    decision: [
      [["根拠", "Evidence"], ["住民の署名付き受領記録 30＋20 L", "Signed resident receipts · 30 + 20 L"]],
      [["照合", "Verification"], ["署名が有効・納品量50 Lと一致", "Signatures valid · 50 L matches the delivery"]],
      [["結果", "Outcome"], ["先払いで確保した水の到着を確認", "Water funded in advance reached residents"]],
    ],
    note: ["住民の署名と数量を台帳外で照合し、先行支払いの成果として記録します。",
      "Signatures and quantities are verified off-chain as evidence of what the advances delivered."] },
  { title: ["使わなかった予備枠20 RLUSDを財団Aへ返還", "The unused 20 RLUSD contingency returns to Foundation A"],
    chapter: ["未使用分の返還", "Refund"], ledger: "refund", advanceReleased: true, delivery: 3, hub: 50, homes: 50, hold: 2100,
    note: ["追加発注が不要だったため、期限後に予備枠のエスクローだけを取り消します。120 RLUSDのうち店舗と配送業者への先払いは計100、財団Aへの返還は20です。",
      "No additional order was needed. After the deadline, the contingency escrow is canceled. Of the initial 120 RLUSD, 100 went to the shop and carrier and 20 returned to Foundation A."] },
];
const icons = {
  shop: "M-14 -5l3-8h22l3 8 M-14 -5q2 6 7 0q3 6 7 0q3 6 7 0q4 6 7 0 M-12 -1v13h24V-1 M-6 12V4h5v8 M3 3h5v4H3z",
  truck: "M-15 -9H3V7h-18z M3 -4h7l5 6v5H3 M-6 9a3 3 0 1 1-6 0a3 3 0 1 1 6 0 M12 9a3 3 0 1 1-6 0a3 3 0 1 1 6 0",
  hub: "M-15 -2l15-11 15 11 M-12 -3v16h24V-3 M-6 13V2H6v11 M-6 6H6",
  homes: "M-16 0l9-8 8 7 M-14 0v11h12V0 M-1 -5l8-8 10 9 M2 -4v15h12V-3 M6 11V4h4v7",
  fund: "M-13 -6l13-7 13 7z M-10 -2V8 M0 -2V8 M10 -2V8 M-14 12h28",
  box: "M-9 -5l9-5 9 5v11l-9 5-9-5z M-9 -5l9 5 9-5 M0 0v11",
};
const $ = id => document.getElementById(id);
const tr = pair => pair[currentLanguage() === "en" ? 1 : 0];
const mobile = matchMedia("(max-width: 640px)");
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const sceneDuration = () => frames[index].hold ?? 1500;
let index = 0, elapsed = null, start = 0, request, playing = false, lastLanguage, recordKey;
let travellers = [];

function svg(parent, tag, attrs, value) {
  const child = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [name, attr] of Object.entries(attrs)) child.setAttribute(name, attr);
  if (value !== undefined) child.textContent = value;
  parent.append(child);
  return child;
}
function glyph(parent, icon, x, y) {
  return svg(parent, "path", { d: icons[icon], transform: 'translate(' + x + ' ' + y + ')', class: "supply-glyph" });
}
function station(map, [x,y], icon, name, active) {
  const group = svg(map, "g", { class: "supply-stop" + (active ? " lit" : "") });
  svg(group, "circle", { cx:x, cy:y, r:22 });
  glyph(group, icon, x, y);
  const label = svg(group, "text", { x, y:y+42, "text-anchor":"middle" });
  name.forEach((line, i) => svg(label, "tspan", { x, dy:i ? 16 : 0 }, tr(line)));
}
function donor(map, [x, y], width, name, purpose, amount) {
  const group = svg(map, "g", { class: "supply-donor" });
  svg(group, "rect", { x, y, width, height:64, rx:9 });
  svg(group, "text", { x:x+12, y:y+20, class:"donor-name" }, tr(name));
  svg(group, "text", { x:x+12, y:y+43, class:"donor-purpose" }, tr(purpose));
  svg(group, "text", { x:x+width-12, y:y+43, class:"donor-amount", "text-anchor":"end" }, amount+" RLUSD");
}
const fundStatuses = {
  planned: ["調達と配送の予算案", "Proposed budget"],
  reserved: ["調達費・配送費を確保", "Funds reserved"],
  holding: ["追加発注用の予備枠", "Contingency held"],
  refund: ["未使用分を財団Aへ返還", "Returned to Foundation A"],
};

function fund(map, [x, y], width, phase) {
  const group = svg(map, "g", { class:`supply-fund ${phase}` });
  svg(group, "rect", { x, y, width, height:78, rx:12 });
  svg(group, "circle", { cx:x+29, cy:y+39, r:19 });
  glyph(group, "fund", x+29, y+39);
  svg(group, "text", { x:x+57, y:y+24, class:"fund-name" }, tr(["支援基金", "Relief fund"]));
  const amount = phase === "holding" || phase === "refund" ? unusedTotal : supplyBudget;
  svg(group, "text", { x:x+57, y:y+47, class:"fund-amount" }, `${amount} RLUSD`);
  svg(group, "text", { x:x+57, y:y+65, class:"fund-status" }, tr(fundStatuses[phase]));
}
function route(map, pathData, type, marker) {
  const arrow = type.replace(" ", "-");
  const path = svg(map, "path", { d:pathData, class:"supply-line "+type, "marker-end":`url(#supply-${arrow})` });
  if (!marker) return;
  const group = svg(map, "g", { class:"supply-parcel "+type });
  svg(group, "circle", { r:13 });
  if (marker === "box") glyph(group, "box", 0, 0);
  else svg(group, "text", { y:4, "text-anchor":"middle" }, marker);
  travellers.push({ path, group, length:path.getTotalLength() });
}
const layouts = {
  desktop: {
    size: [960, 328], donors: [[38,33],[716,33]], donorWidth: 206, fund: [371,26], fundWidth: 218,
    stops: [110,350,610,850], stopY: 248,
    contributions: ["M245 65 C288 65 321 65 365 65", "M715 65 C672 65 639 65 595 65"],
    payments: ["M452 104 C452 159 110 123 110 220", "M503 104 C503 168 350 144 350 220"],
    refunds: ["M369 65 H250", "M591 65 H710"],
    status: [758,172,244],
  },
  mobile: {
    size: [380, 370], donors: [[10,16],[195,16]], donorWidth: 175, fund: [93,115], fundWidth: 194,
    stops: [49,142,235,328], stopY: 292,
    contributions: ["M96 81 Q96 102 145 110", "M284 81 Q284 102 235 110"],
    payments: ["M132 193 C132 231 49 220 49 264", "M182 193 C182 231 142 220 142 264"],
    refunds: ["M146 113 Q96 102 96 86", "M234 113 Q284 102 284 86"],
    status: [251,229,232],
  },
};

const assessmentLayouts = {
  desktop: {
    cards: [[40,42,178], [320,42,218], [107,204,232], [453,204,218], [738,139,208]],
    road: ["M219 71 H260", "M284 71 H319"], cross: [269,71],
    signals: [
      "M429 101 C429 157 562 151 562 200",
      "M340 233 H449",
      "M672 233 C709 233 697 168 734 168",
    ],
  },
  mobile: {
    cards: [[12,27,133], [208,27,160], [12,164,169], [209,164,159], [197,286,171]],
    road: ["M146 56 H168", "M188 56 H207"], cross: [176,56],
    signals: ["M288 86 V160", "M182 193 H205", "M288 223 V282"],
  },
};
const assessmentCards = [
  { label: ["地区外の倉庫", "Outside depot"], value: ["通常の調達元", "Usual water source"] },
  { label: ["幹線の寸断シナリオ", "Main road scenario"], value: ["寸断すると搬入が止まる", "Closure blocks supply"], tone: "blocked" },
  { label: ["不足予測と調達候補", "Forecast and local supplier"], value: ["水50 L不足・地域の店舗", "50 L gap · local shop"], tone: "evidence" },
  { label: ["Agentの提案", "Agent proposal"], value: ["地域で仕入れ、事前配置", "Buy locally and stage"], tone: "evidence" },
  { label: ["市の担当者", "City coordinator"], value: ["事前配置と先払いを承認", "Approve plan + advances"], tone: "approved" },
];

function assessmentPulse(map, path, timing, tone) {
  const group = svg(map, "g", { class:`supply-assessment-pulse ${tone}` });
  svg(group, "path", { d:"M-6 -5 L2 0 L-6 5" });
  travellers.push({ path, group, length:path.getTotalLength(), timing });
}

function drawAssessment(map, layout) {
  const { cards, road, cross: [x,y], signals } = layout;
  const outbound = svg(map, "path", { d:road[0], class:"supply-assessment-road" });
  svg(map, "path", { d:road[1], class:"supply-assessment-road" });
  assessmentPulse(map, outbound, [0, .29], "blocked");
  svg(map, "path", { d:`M${x-6} ${y-7} l12 14 m-12 0 l12 -14`, class:"supply-assessment-cross" });
  const defs = svg(map, "defs", {});
  const arrow = svg(defs, "marker", {
    id:"supply-assessment-arrow", markerWidth:9, markerHeight:9,
    refX:7, refY:4, orient:"auto", markerUnits:"userSpaceOnUse",
  });
  svg(arrow, "path", { d:"M0 0 L8 4 L0 8 Z", class:"supply-assessment-tip" });
  signals.forEach((d, i) => {
    const path = svg(map, "path", { d, class:"supply-assessment-signal", "marker-end":"url(#supply-assessment-arrow)" });
    assessmentPulse(map, path, i === 2 ? [.68, .95] : [.31, .67], "evidence");
  });
  assessmentCards.forEach(({label,value,tone = ""}, i) => {
    const [x,y,width] = cards[i];
    const card = svg(map, "g", { class:`supply-assessment-card ${tone}` });
    svg(card, "rect", { x, y, width, height:58, rx:9 });
    svg(card, "text", { x:x+12, y:y+21, class:"assessment-label" }, tr(label));
    svg(card, "text", { x:x+12, y:y+43, class:"assessment-value" }, tr(value));
  });
}

function drawMap() {
  const frame = frames[index];
  const advancing = frame.ledger === "advance", refunded = frame.ledger === "refund";
  const layout = mobile.matches ? layouts.mobile : layouts.desktop;
  const [width, height] = layout.size;
  $("supply-map").setAttribute("viewBox", `0 0 ${width} ${height}`);
  const background = $("supply-map-background");
  background.setAttribute("width", width);
  background.setAttribute("height", height);
  const map = $("supply-diagram");
  map.replaceChildren();
  travellers = [];
  $("supply-map-title").textContent = tr(frame.title);
  $("supply-map-description").textContent = tr(frame.assessment ? frame.note : [
    "物流停止を予測し、市の承認後に店舗と配送業者に先払いして水を事前配置します。住民の受領を追跡し、未使用の予備枠を財団Aに返還します。",
    "A disruption forecast prompts city-approved advances to the shop and carrier to stage water. Resident receipts are tracked and the unused contingency is returned to Foundation A.",
  ]);
  if (frame.assessment) {
    drawAssessment(map, mobile.matches ? assessmentLayouts.mobile : assessmentLayouts.desktop);
    positionMarkers();
    return;
  }
  const defs = svg(map, "defs", {});
  for (const type of ["money-reserved","money-active","money-released","money-refunded","water-planned","water-active"]) {
    const arrow = svg(defs, "marker", {
      id:`supply-${type}`, class:`supply-arrow ${type}`, markerWidth:9, markerHeight:9,
      refX:7, refY:4, orient:"auto", markerUnits:"userSpaceOnUse",
    });
    svg(arrow, "path", { d:"M0 0 L8 4 L0 8 Z" });
  }

  const [shop, carrier, hub, homes] = layout.stops;
  const y = layout.stopY;
  const reserving = frame.ledger === "reserve";
  supplyDonors.forEach((donor, i) => {
    if (refunded && donor.contingency) {
      route(map, layout.refunds[i], "money refunded", donor.contingency);
    } else {
      route(map, layout.contributions[i], reserving ? "money active" : "money reserved", reserving ? donor.advance + donor.contingency : null);
    }
    if (advancing) route(map, layout.payments[i], "money released", donor.advance);
  });
  const delivery = frame.delivery ?? 0;
  [[shop, carrier], [carrier, hub], [hub, homes]].forEach(([origin, destination], segment) => {
    const step = segment + 1;
    const cargo = delivery === step && !frame.decision && !frame.ledger ? "box" : null;
    route(map, `M${origin+23} ${y} H${destination-27}`, delivery >= step ? "water active" : "water planned", cargo);
  });

  supplyDonors.forEach((entry, i) => {
    donor(map, layout.donors[i], layout.donorWidth, entry.donor, entry.purpose, entry.advance + entry.contingency);
  });
  const phase = refunded ? "refund" : frame.advanceReleased ? "holding" : reserving ? "reserved" : "planned";
  fund(map, layout.fund, layout.fundWidth, phase);
  station(map, [shop,y], "shop", [["地域の店舗","Local shop"]], delivery === 1 || advancing);
  station(map, [carrier,y], "truck", [["配送業者","Carrier"]], delivery === 1 || delivery === 2 || advancing);
  station(map, [hub,y], "hub", [["配布拠点","Distribution"],["","hub"]], delivery >= 2);
  station(map, [homes,y], "homes", [["物資を受け取る","Residents"],["住民",""]], index === 0 || delivery === 3);

  if (frame.callout) {
    const [x, y, width] = layout.status;
    svg(map,"rect",{ x:x-width/2, y:y-15, width, height:30, rx:15, class:"supply-callout" });
    svg(map,"text",{ x, y:y+4, "text-anchor":"middle", class:"supply-callout-text" },tr(frame.callout));
  }
  positionMarkers();
}
function positionMarkers() {
  const staticView = reduced.matches || elapsed === null;
  const phase = staticView ? .5 : Math.max(0, Math.min(1, elapsed / sceneDuration()));
  for (const {path,group,length,timing} of travellers) {
    const fraction = timing && !staticView ? (phase - timing[0]) / (timing[1] - timing[0]) : phase;
    const visible = !timing || (!staticView && fraction >= 0 && (fraction <= 1 || timing[0] === 0));
    if (timing) group.setAttribute("visibility", visible ? "visible" : "hidden");
    if (!visible) continue;
    const t = Math.max(0, Math.min(1, fraction));
    const progress = t * t * (3 - 2 * t);
    const inset = Math.min(timing ? 2 : 10, length / 4);
    const distance = inset + (length - 2 * inset) * progress;
    const point = path.getPointAtLength(distance);
    let transform = `translate(${point.x} ${point.y})`;
    if (timing) {
      const ahead = path.getPointAtLength(Math.min(length, distance + 1));
      const angle = Math.atan2(ahead.y - point.y, ahead.x - point.x) * 180 / Math.PI;
      transform += ` rotate(${angle})`;
    }
    group.setAttribute("transform", transform);
  }
}
function paintDecision(decision) {
  const panel = $("supply-decision");
  panel.hidden = !decision;
  panel.replaceChildren();
  for (const [label, value] of decision ?? []) {
    const row = document.createElement("div");
    const term = document.createElement("dt");
    const detail = document.createElement("dd");
    term.textContent = tr(label);
    detail.textContent = tr(value);
    row.append(term, detail);
    panel.append(row);
  }
}

const canReplay = () => index === frames.length - 1 && (elapsed === null || elapsed >= sceneDuration());

function paintPlayback() {
  const label = playing ? ["Ⅱ 一時停止", "Ⅱ Pause"] :
    canReplay() ? ["↻ 最初から", "↻ Replay"] :
    elapsed !== null ? ["▶ 続ける", "▶ Resume"] : ["▶ 再生", "▶ Play"];
  $("supply-play").textContent = tr(label);
}

let chapters;
function buildChapters() {
  const steps = $("supply-steps");
  steps.replaceChildren();
  chapters = [];
  frames.forEach((frame, start) => {
    if (!frame.chapter) return;
    const button = document.createElement("button");
    button.type = "button";
    button.onclick = () => go(start);
    steps.append(button);
    chapters.push({ start, label: frame.chapter, button });
  });
}

function render() {
  const frame = frames[index];
  $("supply-caption").textContent = tr(frame.title);
  $("supply-note").textContent = tr(frame.note);
  $("water-hub").textContent = (frame.hub ?? 0)+" L";
  $("water-homes").textContent = (frame.homes ?? 0)+" L";
  $("supply-money-readout").hidden = frame.ledger !== "refund";
  paintPlayback();
  paintDecision(frame.decision);
  $("supply-flow-key").hidden = Boolean(frame.assessment);
  $("supply-assessment-key").hidden = !frame.assessment;
  const nextRecordKey = `${frame.ledger ?? ""}/${currentLanguage()}`;
  if (nextRecordKey !== recordKey) {
    paintSupplyRecords($("supply-records"), frame.ledger, tr);
    recordKey = nextRecordKey;
  }
  $("demo-next").hidden = index !== frames.length-1;
  $("supply-agent-link").hidden = !frame.assessment;
  $("supply-back").disabled = index === 0;
  $("supply-next").disabled = index === frames.length-1;
  $("supply-back").setAttribute("aria-label",tr(["前の場面","Previous scene"]));
  $("supply-next").setAttribute("aria-label",tr(["次の場面","Next scene"]));
  chapters.forEach(({ start, label, button }, i) => {
    button.textContent = tr(label);
    button.setAttribute("aria-pressed", String(index >= start && index < (chapters[i+1]?.start ?? frames.length)));
  });
  drawMap();
}
function stop() {
  playing = false;
  cancelAnimationFrame(request);
  paintPlayback();
}
function go(next) {
  playing = false;
  cancelAnimationFrame(request);
  index = next;
  elapsed = null;
  render();
}
function tick(time) {
  elapsed = time - start;
  if (elapsed >= sceneDuration()) {
    if (index === frames.length - 1) {
      elapsed = sceneDuration();
      positionMarkers();
      stop();
      return;
    }
    index++;
    elapsed = 0;
    start = time;
    render();
  }
  if (!reduced.matches && travellers.length) positionMarkers();
  request = requestAnimationFrame(tick);
}
$("supply-reserved").textContent = `${supplyBudget} RLUSD`;
$("supply-advanced").textContent = `${advanceTotal} RLUSD`;
$("supply-refunded").textContent = `${unusedTotal} RLUSD`;
buildChapters();
$("supply-story").addEventListener("click", event => {
  if (!playing || !event.target.closest("summary")) return;
  stop();
});
$("supply-play").onclick = () => {
  if (playing) {
    stop();
    return;
  }
  if (canReplay()) go(0);
  elapsed ??= 0;
  playing = true;
  start = performance.now() - elapsed;
  paintPlayback();
  positionMarkers();
  request = requestAnimationFrame(tick);
};
$("supply-back").onclick=()=>go(Math.max(0,index-1));
$("supply-next").onclick=()=>go(Math.min(frames.length-1,index+1));
mobile.addEventListener("change",drawMap);
reduced.addEventListener("change",positionMarkers);
document.addEventListener("visibilitychange", () => { if (document.hidden && playing) stop(); });
export function paintSupply() {
  if (lastLanguage === currentLanguage()) return;
  lastLanguage=currentLanguage(); render();
}
