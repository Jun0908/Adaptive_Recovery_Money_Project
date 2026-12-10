const messages = {
  demo: ["デモ", "Demo"],
  logistics: ["物流地図", "Logistics Map"],
  projectNav: ["プロジェクト", "Project pages"],
  relief: ["災害給付", "Relief payments"],
  offlineDesk: ["オフライン受付", "Offline desk"],
  reliefDistrict: ["給付案と被害根拠を見る", "View aid proposals and evidence"],
  title: ["気仙沼 災害物流シミュレーション", "Kesennuma Disaster Logistics Simulator"],
  place: ["気仙沼", "Kesennuma"],
  brand: ["災害物流", "Disaster Logistics"],
  language: ["表示言語", "Display language"],
  sources: ["データの出典", "Data sources"],
  heading: ["災害物流シミュレーション", "Disaster Logistics Simulator"],
  loading: ["読込中", "Loading"],
  sample: ["模擬データ", "Simulated data"],
  mixed: ["実データと模擬データ", "Real and simulated data"],
  scenario: ["災害シナリオ", "Disaster scenario"],
  duration: ["想定期間", "Planning period"],
  days: ["日間", "days"],
  oneDay: ["日間", "day"],
  clear: ["手動閉鎖を解除", "Clear manual closures"],
  impact: ["配送への影響", "Delivery impact"],
  reachable: ["配送可能地区", "Reachable districts"],
  isolated: ["新たに孤立", "Newly isolated"],
  delay: ["最大遅延", "Longest delay"],
  network: ["配送ネットワーク", "Delivery network"],
  mapHint: ["道路を選ぶと、その区間の判定根拠を表示します。", "Select a road to inspect its access decision."],
  mapLabel: ["配送経路地図。道路を選ぶと判定根拠、地区を選ぶと配送への影響を表示します。",
    "Delivery map. Select a road to inspect its evidence or a district to see its delivery impact."],
  selectedSegment: ["選択区間", "Selected segment"],
  modelDepth: ["県の想定浸水深", "Modelled depth (Miyagi)"],
  fleetCutoff: ["デモ車両の除外基準", "Demo fleet cutoff"],
  fromDepth: ["{0} m以上", "≥ {0} m"],
  depthRange: ["{0} m以上・{1} m未満", "{0} m to under {1} m"],
  onNormalRoute: ["{0}への平常時の配送経路上です。", "On the normal route to {0}."],
  offNormalRoute: ["{0}への平常時の配送経路外です。", "Outside the normal route to {0}."],
  districtImpactLine: ["全体で{0}区間を除外（平常時の経路上に{1}区間）。倉庫から再探索：{2} → {3}。", "Excluded {0} segments network-wide, including {1} on the normal route. Warehouse access: {2} → {3}."],
  noAlternative: ["迂回路なし", "No alternative route"],
  viaDetour: ["迂回で{0}", "{0} via detour"],
  fundImpact: ["財団の孤立加算", "Foundation isolation grant"],
  grantAward: ["検証済み · 世帯Aへ {0} RLUSD 加算", "Verified · {0} RLUSD top-up for Household A"],
  grantBasis: ["唐桑方面は迂回路なし。被害スコア{0}点が財団の条件（70点以上）を満たしました。", "No alternative route to Karakuwa. The damage score of {0} meets the foundation’s 70-point threshold."],
  grantOther: ["試算 · 対象地区外", "Simulation · Outside the eligible district"],
  grantOutside: ["この財団の対象は唐桑方面の登録世帯Aです。", "This foundation rule applies to registered Household A in Karakuwa."],
  grantTrial: ["試算 · 迂回路なし／孤立条件に該当", "Simulation · Isolation condition met"],
  grantOpen: ["試算 · 孤立加算の対象外", "Simulation · No isolation top-up"],
  grantTrialNote: ["この設定での経路判定です。給付には対象世帯・被害スコア70点以上の確認が必要です。", "Route result for this simulation. A grant requires a registered household and a damage score of at least 70."],
  grantHold: ["試算 · 孤立を判定できません", "Simulation · Isolation undetermined"],
  escrowRecord: ["資金確保 ↗", "Escrow creation ↗"],
  paidRecord: ["給付の確定取引 ↗", "Validated payment ↗"],
  north: ["上方向が北", "North is up"],
  zoomIn: ["地図を拡大", "Zoom in"],
  zoomOut: ["地図を縮小", "Zoom out"],
  currentRoute: ["適用後の経路", "Scenario route"],
  normalRoute: ["平常時の経路", "Normal route"],
  closedRoads: ["閉鎖道路", "Closed roads"],
  isolatedAreas: ["孤立地区", "Isolated districts"],
  selectRoad: ["道路を選択", "Select a road"],
  toggleRoad: ["閉鎖 / 解除", "Close / reopen"],
  selectDistrict: ["地区を選択", "Select a district"],
  districts: ["地区別の影響", "District impact"],
  districtIsolated: ["⚠ 孤立", "⚠ Isolated"],
  districtDetour: ["迂回 ＋{0}", "Detour +{0}"],
  districtReachable: ["配送可", "Reachable"],
  placement: ["物資の事前配置案", "Supply pre-positioning"],
  assumptions: ["シナリオと計算の前提", "Scenario and model assumptions"],
  apiError: ["APIエラー（{0}）", "API error ({0})"],
  connectionError: ["サーバーに接続できません。", "Could not connect to the server."],
  unreachable: ["到達不能", "Unreachable"],
  unavailable: ["算出不可", "Unavailable"],
  comparison: ["平常時 {0} → 適用後 {1}", "Normal {0} → Scenario {1}"],
  inventory: ["{0}の在庫と不足", "{0}: inventory and shortages"],
  population: ["人口 {0}人", "Population: {0}"],
  item: ["物資", "Supply"],
  stock: ["在庫", "Stock"],
  demand: ["日次需要", "Daily demand"],
  shortage: ["不足量", "Shortage"],
  shortageDays: ["不足日数", "Days short"],
  dayUnit: ["日", "days"],
  elevation: ["代表点の標高 {0} m（国土地理院）", "Reference elevation: {0} m (GSI)"],
  hazard: ["代表点の30年超過確率（震度6弱以上） {0}%（J-SHIS）",
    "30-year probability of JMA intensity 6 Lower or higher: {0}% (J-SHIS)"],
  isolatedSites: ["到達不能施設　{0}", "Unreachable facilities: {0}"],
  reopen: ["{0}を再開すると {1} へ配送可能。", "Reopening {0} restores deliveries to {1}."],
  blockedJunctions: ["全ての退出方向が閉じた交差点・接続点 {0}か所。", "Junctions with no open exits: {0}."],
  ai: ["AIで構成", "AI-organized"],
  template: ["定型説明", "Template summary"],
  noPlacement: ["このシナリオでは事前配置の提案はありません。", "No pre-positioning is proposed for this scenario."],
  noDistrictPlacement: ["この地区の事前配置案はありません。", "No pre-positioning is proposed for this district."],
  placementUnavailable: ["配置案を取得できませんでした。", "Could not load pre-positioning proposals."],
  actionSite: ["→ {0}へ事前配置", "→ Pre-position at {0}"],
  actionUnassigned: ["配置先は未割当", "Site unassigned"],
  actionReason: ["{0}日分の需要 {1} − 在庫 {2}", "{0}-day demand {1} − stock {2}"],
  otherSupplies: ["ほか", "Also needed"],
  details: ["詳細を見る", "View details"],
  reasonSummary: ["詳細を見る · 判定の理由", "View details · Decision evidence"],
  showReason: ["判定の理由を見る", "See why"],
  roadEvidence: ["この道路の判定根拠", "Why this road is open or closed"],
  publicFlood: ["宮城県の浸水想定と配送車の運行ルール", "Miyagi flood-depth scenario and fleet policy"],
  depthRule: ["{0}と交差する最も深い区分：{1}。地上道路は区分の下限が{2} m以上なら配送から除外。", "{0}, deepest band crossed: {1}. Exclude ground roads when the band starts at {2} m or above."],
  outsideFlood: ["対象区分との重なりなし", "no overlapping band"],
  separateGrade: ["橋・高架・トンネル等は路面高が不明。浸水深だけでは除外せず要確認。", "Grade-separated segment; deck elevation unknown. Retained for routing, pending verification."],
  groundExcluded: ["この区間は浸水ルールに該当。", "Segment meets the flood exclusion rule."],
  groundIncluded: ["この区間は浸水ルールの対象外。", "Segment does not meet the flood exclusion rule."],
  reviewGrade: ["要確認（経路計算には含む）", "Review needed (retained for routing)"],
  publicLimits: ["宮城県2022年の想定最大浸水深を加工。0.5 mはデモ車両の運行基準です。地区・倉庫はデモ代表点です。", "Derived from Miyagi’s 2022 modelled maximum depths. The 0.5 m cutoff is a demo fleet rule. District and warehouse locations are demo points."],
  publicReplay: ["2011年の実観測＋宮城県2022年想定の津波配送計算による給付案。道路閉鎖にはこのスコアを使いません。", "Grant replay using 2011 observations and Miyagi’s 2022 tsunami routing scenario. Road exclusions are independent of this score."],
  roadLimits: ["シナリオ上の通行可否です。個別道路の実測浸水深・通行止め記録は判定に使っていません。", "Scenario assumption. The road test uses no measured road-level flood depth or closure records."],
  matchesRule: ["該当", "yes"], missesRule: ["非該当", "no"],
  segmentClosed: ["閉鎖扱い", "Assumed closed"], segmentOpen: ["通行可", "Open in scenario"],
  osmFloodTest: ["津波：OpenStreetMapの道路線とデモ浸水域が1点以上で交差・接触（Shapely intersects）＝ {0}", "Tsunami: OpenStreetMap road line intersects or touches the demo flood polygon (Shapely intersects) = {0}"],
  osmBridgeTest: ["揺れ：OSMの橋属性 ＝ {0}、港湾地区の代表点から道路線までの距離が橋の中で上位3区間以内 ＝ {1}", "Shaking: OSM bridge tag = {0}; among three bridge segments closest to the demo harbor point = {1}"],
  sampleBridgeTest: ["揺れ：デモ道路に揺れシナリオの閉鎖指定あり ＝ {0}", "Shaking: demo road tagged for shaking closure = {0}"],
  sampleFloodTest: ["津波：デモ道路に津波シナリオの閉鎖指定あり ＝ {0}", "Tsunami: demo road tagged for flood closure = {0}"],
  manualTest: ["手動閉鎖リストに含まれる ＝ {0}", "Included in the manual closure list = {0}"],
  closureLogic: ["適用中の閉鎖条件が一つでも成立すれば閉鎖。", "Close the road if any active closure rule matches."],
  normalRoadRule: ["平常時の設定ではシナリオによる道路閉鎖は0区間です。", "The normal scenario applies no preset road closures."],
  mapOracle: ["唐桑方面の給付判定", "Karakuwa relief decision"],
  followGrant: ["ドナー条件と給付記録を見る ↗", "Inspect donor rules and grant records ↗"],
  scoreInputs: ["観測値・配点・出典", "Measurements, points and sources"],
  scoreFailed: ["給付スコアを取得できませんでした。", "Could not load the relief score."],
  replayUse: ["2011年の実観測＋複合災害の配送判定。給付に使うスコアで、道路閉鎖を決める式には入りません。", "2011 observations plus the compound routing result. This fixed replay score informs grants. Road closure rules do not use it."],
  drillUse: ["模擬観測＋配送判定による給付スコア。道路閉鎖を決める式には入りません。", "Grant score from simulated observations and routing. Road closure rules do not use it."],
  replayLimits: ["国土地理院の2011年浸水図は参考資料、R-01は模擬報告で加点0。2011年当日の各道路の通行可否は未確認です。", "The 2011 GSI inundation map is contextual. Synthetic report R-01 contributes zero. Individual road closures in 2011 are unverified."],
  drillLimits: ["この給付記録の模擬観測に基づく配点です。", "Points come from the simulated observations recorded for this grant."],
  calculationInputs: ["計算式と入力値を見る", "Show calculation and inputs"],
  routeCalculation: ["{0}。道路網全体で{1}区間を除外し、ダイクストラ法で倉庫から地区代表点までの最短経路を再計算。平常時 {2} → 適用後 {3}。", "{0}. Exclude {1} segments from the road network and use Dijkstra’s algorithm to recalculate the fastest route from the warehouse to the district. Normal: {2}. Scenario: {3}."],
  distanceCost: ["各道路の所要時間（分）＝ 道路の長さ（m）÷ 500。時速30 kmを仮定し、経路上の時間を合計します。", "Segment time in minutes = length in metres ÷ 500, assuming 30 km/h. Route time is the sum of segment times."],
  sampleCost: ["模擬道路に設定された所要時間を経路に沿って合計します。", "Route time is the sum of the travel times assigned to the demo road segments."],
  gapFormula: ["孤立時の不足量 ＝ 日次需要 × 想定日数 − 在庫（下限0）。在庫と需要はデモ値です。", "When isolated, shortage = daily demand × days − stock, with a minimum of zero. Stock and demand are demo inputs."],
  gapRow: ["{0}：{1}/日 × {2}日 − {3} → {4}", "{0}: {1}/day × {2} days − {3} → {4}"],
  modelDetails: ["在庫・データと計算方法", "Inventory, data and methods"],
  reasonStages: ["判定の流れ", "Decision steps"],
  stageNormal: ["平常時", "Normal route"],
  stageScenario: ["閉鎖後の経路", "Check access"],
  stageSupply: ["事前配置", "Supplies"],
  playReason: ["▶ 再生", "▶ Play"],
  pauseReason: ["Ⅱ 一時停止", "Ⅱ Pause"],
  reasonQuestion: ["{0}への配送はどう変わる？", "How does delivery to {0} change?"],
  supplyQuestion: ["なぜ{0}に{1}を{2}、先に運ぶ？", "Why pre-position {2} of {1} in {0}?"],
  normalAccess: ["倉庫から{0}の代表点まで {1}。", "The normal route from the warehouse to {0} takes {1}."],
  normalNoAccess: ["平常時から倉庫と地区の代表点を結ぶ経路がありません。", "There is no route to the district even under normal conditions."],
  ruleNormal: ["平常時の道路網", "Normal road network"],
  ruleFlood: ["模擬浸水域に接する道路を閉鎖", "Roads touching the demo flood zone close"],
  ruleShake: ["港に近い橋を最大3区間閉鎖", "Up to three bridge segments nearest the harbor close"],
  ruleSampleShake: ["模擬の港湾連絡道路を閉鎖", "The demo harbor road closes"],
  ruleManual: ["手動で指定した道路を閉鎖", "Manually selected roads close"],
  intersections: ["全体で{0}区間を閉鎖。うち{1}区間が普段の経路上にあります。", "Closed segments: {0} across the map, {1} on the normal route."],
  noClosures: ["閉鎖区間はありません。", "All roads remain open."],
  noDetour: ["迂回路を探しても到達できません。", "No alternative route reaches the district."],
  stillIsolated: ["地区へは引き続き到達できません。", "The district remains unreachable."],
  arrival: ["適用後も配送可能です（{0}）。", "The district is still reachable in {0}."],
  detourTime: ["迂回路で到達できます（{0}）。", "An alternative route reaches the district in {0}."],
  supplyEquation: ["{0}日分の{1} {2} − 在庫 {3} ＝ 不足 {4}", "{0}-day {1} demand {2} − stock {3} = shortage {4}"],
  replenished: ["倉庫から補給できるため、この想定では追加の事前配置は不要です。", "The warehouse can resupply this district. No extra stock is proposed."],
  stocked: ["想定期間の需要を現地の在庫で賄えます。", "Local stock covers demand over the planning period."],
  unknownSupply: ["在庫・需要が未入力の物資は、不足量を算出できません。", "Missing stock or demand prevents a complete shortage estimate."],
  demoStock: ["デモの在庫・日次需要", "Demo stock and daily demand"],
  demoSites: ["デモの地区・拠点", "Demo districts and sites"],
  demoRoads: ["デモの道路網", "Demo road network"],
  review: ["配置先と数量は担当者が確認してください。", "Have a coordinator review the proposed sites and quantities."],
  site: ["地区・候補地", "District / site"],
  quantity: ["配置量", "Quantity"],
  reason: ["根拠", "Reason"],
  unassigned: ["未割当", "Unassigned"],
  calculating: ["計算中…", "Calculating…"],
  closureCount: ["閉鎖 {0}区間", "Closed segments: {0}"],
  presetClosure: ["シナリオによる閉鎖です。シナリオを切り替えると解除できます。",
    "This road is closed by the scenario. Change scenarios to reopen it."],
};

const preferenceKey = "kesennuma-language";
let language = "ja";
try {
  if (localStorage.getItem(preferenceKey) === "en") language = "en";
} catch {
  // The switch also works when storage is unavailable.
}

export function setLanguage(value) {
  language = value;
  try {
    localStorage.setItem(preferenceKey, language);
  } catch {
    // Keep the current selection for this page.
  }
}

export function currentLanguage() {
  return language;
}

export function t(key, ...values) {
  return messages[key][language === "en" ? 1 : 0].replace(/\{(\d+)\}/g, (_, index) => values[index]);
}

export function localized(object, key) {
  return language === "en" ? (object[key + "_en"] ?? object[key]) : object[key];
}

export function minutes(value) {
  return language === "en" ? `${value} min` : `${value}分`;
}

export function districtStatus(district) {
  if (!district.scenario) return { state: "isolated", text: t("districtIsolated") };
  if (district.delay_minutes > 0) return { state: "delayed", text: t("districtDetour", minutes(district.delay_minutes)) };
  return { state: "reachable", text: t("districtReachable") };
}

export function amount(number, unit) {
  if (number === null) return t("unavailable");
  if (language === "en" && number === 1 && ["days", "kits", "meals"].includes(unit)) unit = unit.slice(0, -1);
  return `${number} ${unit}`;
}

export function displayList(values) {
  return values.join(language === "en" ? ", " : "、");
}
