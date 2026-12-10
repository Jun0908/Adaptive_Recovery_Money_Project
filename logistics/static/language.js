const messages = {
  demo: ["デモ", "Demo"],
  logistics: ["物流地図", "Logistics Map"],
  projectNav: ["プロジェクト", "Project pages"],
  relief: ["災害給付", "Relief payments"],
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
  mapHint: ["地図上の道路をクリックして閉鎖・解除できます。", "Select a road on the map to close or reopen it."],
  mapLabel: ["配送経路地図。地区名を選ぶと結果を表示します。道路を選ぶと閉鎖・解除します。",
    "Delivery route map. Select a district for its results. Select a road to close or reopen it."],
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
