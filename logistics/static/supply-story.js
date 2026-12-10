import { currentLanguage } from "./language.js";

// This storyboard runs locally. It never submits a claim or a ledger transaction.
const frames = [
  { title: ["唐桑で、水が50 L足りない", "Karakuwa needs 50 L of water"],
    note: ["想定の不足量。道路・地区別の在庫と不足の計算は物流地図で確認できる。", "This is a modelled shortage. The Logistics Map shows road access, stock and shortages by district."] },
  { title: ["海外の2財団が、調達費と配送費を確保", "Two overseas foundations reserve funds for water and transport"],
    note: ["財団Aの100 RLUSDは水の調達、財団Bの20 RLUSDは配送に使う想定。別々のEscrowで使途を保ったまま、一件の配送を支える。金額・地点・経路は説明用。", "Foundation A reserves 100 RLUSD for water and Foundation B reserves 20 for transport. Separate escrows fund one delivery. Amounts, locations and routes are illustrative."] },
  { title: ["道路報告と在庫から、Agentが水50 Lの配送を提案", "The agent checks road access and stock, then proposes a 50 L delivery"],
    note: ["模擬Oracle入力は幹線の通行止めと地区の不足量。Agentが地区内の在庫と利用可能な経路を照合し、市の担当者が配送案を確認する想定。", "The illustrative oracle reports a blocked main road and a shortage. The agent identifies local stock and an accessible route for the city coordinator to review."] },
  { title: ["承認後、店舗から配布拠点へ水を運ぶ", "After approval, the carrier takes water to the distribution hub"],
    note: ["閉鎖区間の手前から無理に運び込まず、地区内にある在庫を使う想定。出荷しても住民の受領数は増えない。", "This scenario uses stock already inside the district. Dispatch does not count as a resident handover."] },
  { title: ["配布拠点に50 Lが到着。住民への引渡しはこれから", "All 50 L have arrived at the hub. Resident handovers can begin"],
    hub: 50, note: ["拠点担当者の納品確認と住民への引渡しは別の出来事。ここでは50 Lを拠点で保管している。", "The hub's delivery receipt and resident receipts are separate events. The hub holds all 50 L."] },
  { title: ["住民が30 Lを受領。拠点には残り20 L", "Residents receive 30 L. The hub holds the remaining 20 L"],
    hub: 50, homes: 30, note: ["受領者が引渡し数量に署名する想定。通信断の間はBlueTruthで署名を保留し、通信復旧後に中継する。", "Residents sign for the quantity received. During an outage, BlueTruth would queue the signed receipt for relay after reconnection."] },
  { title: ["残り20 Lを引渡し、住民の受領が50 Lに到達", "The last 20 L reach residents, bringing the total to 50 L"],
    hub: 50, homes: 50, note: ["住民の受領合計は30＋20 L。拠点の納品数50 Lと突合する。実運用では署名の検証と重複排除が必要。", "Resident receipts total 30 + 20 L and reconcile to the hub's 50 L delivery. A live service would verify signatures and reject duplicates."] },
  { title: ["受領記録に基づき、店舗と配送事業者に精算", "Signed receipts support settlement with the shop and carrier"],
    hub: 50, homes: 50, note: ["復旧後、受領記録を検証し、そのハッシュをドナー別のXRPL精算取引に結び付ける設計。直接給付ページでは、世帯給付のTestnet取引を確認できる。", "After reconnection, the service would verify the receipts and link their hashes to each donor's XRPL settlement. Relief Payments shows the recorded Testnet household grants."] },
];
const chapters = [
  { start: 0, label: ["水の不足", "Shortage"] }, { start: 1, label: ["資金確保", "Funding"] },
  { start: 2, label: ["Agent判断", "Assessment"] }, { start: 3, label: ["配送・引渡し", "Delivery"] },
  { start: 7, label: ["精算", "Settlement"] },
];
const icons = {
  shop: "M-14 -5l3-8h22l3 8 M-14 -5q2 6 7 0q3 6 7 0q3 6 7 0q4 6 7 0 M-12 -1v13h24V-1 M-6 12V4h5v8 M3 3h5v4H3z",
  truck: "M-15 -9H3V7h-18z M3 -4h7l5 6v5H3 M-6 9a3 3 0 1 1-6 0a3 3 0 1 1 6 0 M12 9a3 3 0 1 1-6 0a3 3 0 1 1 6 0",
  hub: "M-15 -2l15-11 15 11 M-12 -3v16h24V-3 M-6 13V2H6v11 M-6 6H6",
  homes: "M-16 0l9-8 8 7 M-14 0v11h12V0 M-1 -5l8-8 10 9 M2 -4v15h12V-3 M6 11V4h4v7",
  lock: "M-6 -1H6v9H-6z M-4 -1v-3a4 4 0 0 1 8 0v3",
  check: "M-7 0l5 5L8-6",
  box: "M-9 -5l9-5 9 5v11l-9 5-9-5z M-9 -5l9 5 9-5 M0 0v11",
};
const $ = id => document.getElementById(id);
const tr = pair => pair[currentLanguage() === "en" ? 1 : 0];
const mobile = matchMedia("(max-width: 640px)");
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const duration = 3600;
let index = 0, elapsed = 0, start = 0, request, playing = false, lastLanguage;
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
  svg(group, "text", { x, y:y+41, "text-anchor":"middle" }, tr(name));
}
function donor(map, x, y, width, name, purpose, amount) {
  const group = svg(map, "g", { class: "supply-donor" });
  svg(group, "rect", { x, y, width, height:68, rx:9 });
  svg(group, "text", { x:x+11, y:y+18, class:"donor-name" }, tr(name));
  svg(group, "text", { x:x+11, y:y+38 }, tr(purpose));
  svg(group, "text", { x:x+11, y:y+57, class:"donor-amount" }, amount+" RLUSD");
  glyph(group, index === frames.length-1 ? "check" : "lock", x+width-16, y+50);
}
function route(map, pathData, type, marker) {
  const path = svg(map, "path", { d:pathData, class:"supply-line "+type });
  if (!marker) return;
  const group = svg(map, "g", { class:"supply-parcel "+type });
  svg(group, "circle", { r:13 });
  if (marker === "box") glyph(group, "box", 0, 0);
  else svg(group, "text", { y:4, "text-anchor":"middle" }, marker);
  travellers.push({ path, group, length:path.getTotalLength() });
}
function drawMap() {
  const stage = index - 1;
  const map = $("supply-map"), small = mobile.matches;
  const width = small ? 380 : 960, height = small ? 398 : 316;
  const shop = small ? [64,205] : [377,100], carrier = small ? [66,318] : [378,232];
  const hub = small ? [190,260] : [606,150], homes = small ? [304,328] : [831,210];
  map.setAttribute("viewBox", "0 0 "+width+" "+height);
  map.replaceChildren();
  travellers = [];
  svg(map, "title", {id:"supply-map-title"}, tr(frames[index].title));
  svg(map, "image", { href:"/karakuwa-roads.webp", width, height, preserveAspectRatio:"xMidYMid slice" });
  const settled = stage === 6, fundTone = settled ? "money released" : "money reserved";
  const shopFunds = small ? "M93 88 Q93 148 64 183" : "M216 84 Q293 84 352 100";
  const carrierFunds = small ? "M280 88 V123 Q280 138 252 138 H26 Q13 138 13 164 V289 Q13 318 44 318" : "M216 219 Q295 219 354 232";
  if (stage >= 0) {
    route(map, shopFunds, fundTone, settled ? "100" : null);
    route(map, carrierFunds, fundTone, settled ? "20" : null);
  }
  route(map, small ? "M84 206 Q133 206 149 239 T169 258" : "M400 100 C496 103 490 60 545 107 S562 140 584 149",
    "water"+(stage>=2 ? " active" : ""), stage===2 ? "box" : null);
  route(map, small ? "M211 263 Q259 265 265 292 T283 325" : "M628 151 Q685 147 713 186 T808 210",
    "water"+(stage>=4 ? " active" : ""), stage===4 || stage===5 ? "box" : null);
  if (stage === 1) {
    const x = small ? 203 : 617, y = small ? 176 : 57;
    svg(map, "text", {x, y, class:"road-alert", "text-anchor":"middle"}, tr(["× 幹線通行止め","× Main road closed"]));
  }
  const callouts = [
    ["水 50 L 不足","Water gap · 50 L"], ["Agent案 · 地区内在庫を使用","Agent plan · local stock"],
    ["水 50 L 輸送中","50 L in transit"], ["拠点で納品確認","Hub receipt"],
    ["BlueTruth · 受領を保留","BlueTruth · Receipt queued"], ["受領署名 · ＋20 L","Signed receipt · +20 L"],
    ["復旧後にXRPL精算","Settlement after reconnect"],
  ];
  const calloutX=small?277:814, calloutY=small?220:94;
  const target = stage===1 ? shop : stage===2 || stage===3 ? hub : homes;
  if (!settled) {
    svg(map,"path",{ d:"M"+calloutX+" "+calloutY+" Q"+target[0]+" "+calloutY+" "+target[0]+" "+(target[1]-23), class:"supply-signal" });
  }
  svg(map,"rect",{ x:calloutX-(small?91:105), y:calloutY-17, width:small?182:210, height:30, rx:15, class:"supply-callout" });
  svg(map,"text",{ x:calloutX, y:calloutY+3, "text-anchor":"middle", class:"supply-callout-text" },tr(callouts[Math.max(0,stage)]));
  const donorWidth = small ? 164 : 175;
  if (stage >= 0) {
    donor(map, small?14:41, small?20:50, donorWidth, ["海外財団 A","Overseas foundation A"], ["水の調達費","Water procurement"],100);
    donor(map, small?202:41, small?20:185, donorWidth, ["海外財団 B","Overseas foundation B"], ["配送費","Transport costs"],20);
  }
  station(map, shop, "shop", ["地域の店舗","Local shop"], stage===1 || stage===2 || settled);
  station(map, carrier, "truck", ["配送事業者","Carrier"], stage===2 || settled);
  station(map, hub, "hub", ["配布拠点","Distribution hub"], stage>=2 && stage<=5);
  station(map, homes, "homes", ["唐桑の住民","Residents"], stage<0 || stage>=4);
  positionMarkers();
}
function positionMarkers() {
  const progress = reduced.matches || (!playing && !elapsed) ? .5 : Math.min(.96, .06 + elapsed/duration*.90);
  for (const {path,group,length} of travellers) {
    const point = path.getPointAtLength(length*progress);
    group.setAttribute("transform", "translate("+point.x+" "+point.y+")");
  }
}
function render() {
  const frame = frames[index];
  $("supply-caption").textContent = tr(frame.title);
  $("supply-note").textContent = tr(frame.note);
  $("water-hub").textContent = (frame.hub ?? 0)+" L";
  $("water-homes").textContent = (frame.homes ?? 0)+" L";
  $("supply-play").textContent = playing ? tr(["Ⅱ 一時停止","Ⅱ Pause"]) :
    index === 0 ? tr(["▶ 水が届くまでを見る","▶ See how water reaches residents"]) : tr(["▶ 再生","▶ Play"]);
  $("demo-next").hidden = index !== frames.length-1;
  $("supply-back").disabled = index === 0;
  $("supply-next").disabled = index === frames.length-1;
  $("supply-back").setAttribute("aria-label",tr(["前の場面","Previous scene"]));
  $("supply-next").setAttribute("aria-label",tr(["次の場面","Next scene"]));
  chapters.forEach((chapter,i) => {
    const button = $("supply-steps").children[i];
    button.textContent = tr(chapter.label);
    button.setAttribute("aria-pressed", String(index >= chapter.start && index < (chapters[i+1]?.start ?? frames.length)));
  });
  drawMap();
}
function stop() {
  playing = false;
  cancelAnimationFrame(request);
}
function go(next) {
  stop(); index = next; elapsed = 0; render();
}
function tick(time) {
  elapsed = time-start;
  if (elapsed >= duration) {
    if (index === frames.length-1) { go(index); return; }
    index++; elapsed=0; start=time; render();
  }
  if (!reduced.matches) positionMarkers();
  request=requestAnimationFrame(tick);
}
for (const chapter of chapters) {
  const button = document.createElement("button");
  button.type="button";
  button.onclick=()=>go(chapter.start);
  $("supply-steps").append(button);
}
$("supply-play").onclick=()=>{
  if (playing) { stop(); render(); return; }
  if (index===frames.length-1) { index=0; elapsed=0; }
  playing=true; start=performance.now()-elapsed; render(); request=requestAnimationFrame(tick);
};
$("supply-back").onclick=()=>go(Math.max(0,index-1));
$("supply-next").onclick=()=>go(Math.min(frames.length-1,index+1));
mobile.addEventListener("change",drawMap);
document.addEventListener("visibilitychange",()=>{ if (document.hidden && playing) { stop(); render(); } });
export function paintSupply() {
  if (lastLanguage === currentLanguage()) return;
  lastLanguage=currentLanguage(); render();
}
