import { setupMap } from "./map.js?v=road-decisions-1";
import { renderOracleScore } from "./oracle-score.js?v=road-decisions-1";
import { amount, currentLanguage, displayList, districtStatus, localized, minutes, setLanguage, t } from "./language.js?v=road-decisions-1";

const $ = id => document.getElementById(id);
const API = "/api/prediction";
const closed = new Set();
const districtButtons = new Map();
const roadProperties = new Map();
let inspectedRoad, payoutOracle, verifiedRun, scoreFailed = false;
let geo, map, result, districtId, controller, proposals, notice;
let userSelectedDistrict = false;
let reasonStep = 0, reasonTimer;
let reasonReady = false;
const reasonPanel = $("route-reason");
const reasonButtons = [...$("reason-steps").querySelectorAll("button")];

function stopPlayback() {
  clearTimeout(reasonTimer);
  reasonTimer = undefined;
}

function playStep() {
  stopPlayback();
  if (reasonStep < 2) {
    reasonTimer = setTimeout(() => { reasonStep++; playStep(); }, 3400);
  }
  renderReason();
}

function closureSource() {
  const scenario = result.scenario;
  const rules = [];
  if (["shake", "compound"].includes(scenario)) rules.push(t(geo.mode === "sample" ? "ruleSampleShake" : "ruleShake"));
  if (["tsunami", "compound"].includes(scenario)) rules.push(t(geo.flood_policy ? "publicFlood" : "ruleFlood"));
  if (closed.size) rules.push(t("ruleManual"));
  return rules.join(" · ") || t("ruleNormal");
}

function renderRoadEvidence(district) {
  if (!reasonReady) return;
  const closedIds = new Set(result.closed_road_ids);
  const id = inspectedRoad ?? district.baseline?.road_ids.find(key => closedIds.has(key))
    ?? result.closed_road_ids[0] ?? district.baseline?.road_ids[0] ?? $("road").value;
  const road = roadProperties.get(id);
  if (!road) return;
  $("road").value = id;
  map.highlightRoad(id);
  $("depth-comparison").hidden = true;
  const yesNo = condition => t(condition ? "matchesRule" : "missesRule");
  const checks = [];
  const flags = road.closure ?? [];
  let review = false;
  if (["tsunami", "compound"].includes(result.scenario)) {
    if (geo.flood_policy) {
      const band = road.depth_band_m;
      const depth = band ? (band[1] == null ? t("fromDepth", band[0]) : t("depthRange", ...band)) : t("outsideFlood");
      review = Boolean(band && road.grade_separated);
      $("model-depth").textContent = depth;
      $("fleet-cutoff").textContent = t("fromDepth", geo.flood_policy.threshold_m);
      $("depth-comparison").hidden = false;
      checks.push(t(review ? "separateGrade" : flags.includes("tsunami") ? "groundExcluded" : "groundIncluded"));
    } else checks.push(t(geo.mode === "sample" ? "sampleFloodTest" : "osmFloodTest", yesNo(flags.includes("tsunami"))));
  }
  if (["shake", "compound"].includes(result.scenario)) {
    checks.push(geo.mode === "sample" ? t("sampleBridgeTest", yesNo(flags.includes("shake"))) :
      t("osmBridgeTest", yesNo(road.bridge), yesNo(flags.includes("shake"))));
  }
  if (closed.size || result.scenario === "manual") checks.push(t("manualTest", yesNo(closed.has(id))));
  $("road-outcome").textContent = `${id} · ${localized(road, "name")} · ${t(closedIds.has(id) ? "segmentClosed" : review ? "reviewGrade" : "segmentOpen")}`;
  const relation = district.baseline?.road_ids.includes(id) ? "onNormalRoute" : "offNormalRoute";
  $("road-formula").textContent = (checks.length ? checks.join(" / ") : t("normalRoadRule")) +
    " " + t(relation, localized(district, "name"));
  if (geo.flood_policy) {
    const source = element("a", geo.flood_policy.version);
    source.href = geo.flood_policy.source_url;
    $("road-limits").replaceChildren(t("publicLimits") + " · ", source);
    for (const way of road.osm_way_ids ?? []) {
      const link = element("a", "OSM " + way);
      link.href = "https://www.openstreetmap.org/way/" + way;
      $("road-limits").append(" · ", link);
    }
  }
}

function renderMapScore() {
  $("grant-receipts").replaceChildren();
  $("verified-score").hidden = true;
  $("map-score-context").textContent = "";
  const heading = $("grant-decision");
  if (!reasonReady || !result) { heading.textContent = t("calculating"); return; }
  if (!payoutOracle) { heading.textContent = t(scoreFailed ? "scoreFailed" : "loading"); return; }
  const district = result.districts.find(d => d.id === districtId);
  if (districtId !== payoutOracle.zone) {
    heading.textContent = t("grantOther");
    $("map-score-context").textContent = t("grantOutside");
    return;
  }
  const route = payoutOracle.observations.find(row => row.id === "G-01");
  const grant = verifiedRun?.grants.find(row => row.rule === "isolated-top-up" && row.household === "household-a");
  const matches = result.scenario === "tsunami" && result.days === 3 && !closed.size &&
    geo.flood_policy && route?.policy?.archive_sha256 === geo.flood_policy.archive_sha256 &&
    route.policy.osm_sha256 === geo.flood_policy.osm_sha256 && route.policy.threshold_m === geo.flood_policy.threshold_m &&
    route.policy.policy === geo.flood_policy.policy && route.scenario === result.scenario &&
    route.closed_road_ids.length === result.closed_road_ids.length &&
    route.closed_road_ids.every((id, i) => id === result.closed_road_ids[i]) &&
    JSON.stringify(route.baseline_route?.road_ids) === JSON.stringify(district.baseline?.road_ids) &&
    district.newly_unreachable && route.scenario_route === null &&
    verifiedRun?.event_id === payoutOracle.id && verifiedRun.evidence_sha256 === payoutOracle.evidence_sha256 &&
    grant?.status === "paid" && grant.amount === payoutOracle.grant_amounts?.["isolated-top-up"];
  if (!matches) {
    heading.textContent = t(!district.baseline ? "grantHold" : district.newly_unreachable ? "grantTrial" : "grantOpen");
    $("map-score-context").textContent = t("grantTrialNote");
    return;
  }
  heading.textContent = t("grantAward", grant.amount);
  $("map-score-context").textContent = t("grantBasis", payoutOracle.score);
  for (const [label, hash] of [["escrowRecord", grant.create_hash], ["paidRecord", grant.settlement_hash]]) {
    const link = element("a", t(label));
    link.href = "https://testnet.xrpl.org/transactions/" + encodeURIComponent(hash);
    link.target = "_blank"; link.rel = "noopener";
    $("grant-receipts").append(link);
  }
  renderOracleScore(payoutOracle, currentLanguage(), $("map-score-inputs"), $("map-score"));
  $("score-limits").textContent = t("publicReplay");
  $("verified-score").hidden = false;
}

async function loadMapScore() {
  try {
    const [response, receipts] = await Promise.all([fetch("/api/relief"), fetch("/a40-testnet-receipts.json").catch(() => null)]);
    if (!response.ok) throw new Error(String(response.status));
    payoutOracle = (await response.json()).oracle;
    if (receipts?.ok) verifiedRun = await receipts.json();
  } catch { scoreFailed = true; }
  renderMapScore();
}

function renderReason() {
  if (!result) return;
  const district = result.districts.find(d => d.id === districtId);
  const open = reasonPanel.open && reasonReady;
  $("show-reason").setAttribute("aria-expanded", String(open));
  if (!open) {
    map.update(result, districtId);
    return;
  }
  const name = localized(district, "name");
  const item = district.inventory.find(row => row.shortage > 0);
  const unit = item && localized(item, "unit");
  const proposal = proposals?.proposals.find(row => row.district_id === districtId && row.item === item?.item);
  $("reason-question").textContent = item && district.newly_unreachable
    ? t("supplyQuestion", name, localized(item, "item"), amount(item.shortage, unit))
    : t("reasonQuestion", name);
  reasonButtons.forEach((button, i) => button.setAttribute("aria-pressed", String(i === reasonStep)));
  $("reason-play").textContent = t(reasonTimer ? "pauseReason" : "playReason");
  const roadSource = geo.mode === "sample" ? t("demoRoads") : "© OpenStreetMap";
  let caption, source;
  if (reasonStep === 0) {
    caption = district.baseline ? t("normalAccess", name, minutes(district.baseline.minutes)) : t("normalNoAccess");
    source = roadSource + " · " + t("demoSites");
  } else if (reasonStep === 1) {
    const closedIds = new Set(result.closed_road_ids);
    const affected = district.baseline?.road_ids.filter(id => closedIds.has(id)).length ?? 0;
    const closure = closedIds.size ? t("intersections", closedIds.size, affected) : t("noClosures");
    const route = district.scenario
      ? t(affected ? "detourTime" : "arrival", minutes(district.scenario.minutes))
      : t(district.newly_unreachable ? "noDetour" : "stillIsolated");
    caption = closure + " " + route;
    source = closureSource() + " · " + roadSource;
  } else {
    if (item) {
      caption = t("supplyEquation", result.days, localized(item, "item"), amount(result.days * item.daily_demand, unit),
        amount(item.stock, unit), amount(item.shortage, unit));
      if (proposal) caption += proposal.facility
        ? " " + t("actionSite", localized(proposal, "facility"))
        : " · " + t("actionUnassigned");
    } else if (district.scenario) caption = t("replenished");
    else caption = t(district.inventory.some(row => row.shortage === null) ? "unknownSupply" : "stocked");
    source = t("demoStock");
  }
  $("reason-caption").textContent = caption;
  $("reason-source").textContent = source;
  map.update(result, districtId, reasonStep, proposal?.facility_id, item?.item_id);
}

function renderPeriod() {
  $("day-unit").textContent = t(Number($("days").value) === 1 ? "oneDay" : "days");
}

function showNotice(key, ...values) {
  notice = [key, ...values];
  $("notice").textContent = t(...notice);
}

function renderLanguage() {
  document.documentElement.lang = currentLanguage();
  document.title = t("title");
  for (const node of document.querySelectorAll("[data-i18n]")) node.textContent = t(node.dataset.i18n);
  for (const node of document.querySelectorAll("[data-i18n-label]")) {
    node.setAttribute("aria-label", t(node.dataset.i18nLabel));
  }
  for (const button of document.querySelectorAll("[data-language]")) {
    button.setAttribute("aria-pressed", String(button.dataset.language === currentLanguage()));
  }
  renderPeriod();
  if (notice) $("notice").textContent = t(...notice);
  if (geo) {
    renderSources();
    renderOptions();
  } else $("mode").textContent = t("loading");
  if (result) renderResult();
  else $("district-heading").textContent = t("selectDistrict");
  if (proposals) renderProposals(proposals);
}

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function table(headers, rows) {
  const content = element("table");
  const head = content.createTHead().insertRow();
  headers.forEach(text => {
    const cell = element("th", text);
    cell.scope = "col";
    head.append(cell);
  });
  const body = content.createTBody();
  for (const values of rows) {
    const row = body.insertRow();
    values.forEach(value => row.insertCell().textContent = value);
  }
  return content;
}

async function request(path, options) {
  const response = await fetch(API + path, options);
  if (!response.ok) throw new Error("API request failed", { cause: response.status });
  return response.json();
}

function renderSources() {
  $("mode").textContent = t(geo.mode === "sample" ? "sample" : "mixed");
  $("attribution").hidden = geo.mode === "sample";
  const rows = [];
  for (const source of geo.sources) {
    const row = element("p", `${localized(source, "layer")} · ${localized(source, "kind")} · `);
    if (source.url?.startsWith("https://")) {
      const link = element("a", localized(source, "source"));
      link.href = source.url;
      row.append(link);
    } else row.append(localized(source, "source"));
    if (source.source_crs) row.append(` · ${localized(source, "source_crs")}`);
    if (source.retrieved_at) row.append(` · ${new Date(source.retrieved_at).toLocaleString(currentLanguage())}`);
    rows.push(row);
  }
  $("sources").replaceChildren(...rows);
}

function renderOptions() {
  const scenarios = localized(geo, "scenarios");
  for (const option of $("scenario").options) option.text = scenarios[option.value];
  const roads = geo.features.filter(f => f.properties.kind === "road");
  for (const [i, option] of Array.from($("road").options).entries()) {
    option.text = localized(roads[i].properties, "name");
  }
}

function supplyLabel(row) {
  const quantity = amount(row.quantity, localized(row, "unit"));
  return `${localized(row, "item")} ${quantity}`;
}

function renderAction(district) {
  const panel = $("district-action");
  if (!proposals) {
    panel.replaceChildren(element("p", t(proposals === null ? "placementUnavailable" : "loading")));
    return;
  }
  const [primary, ...others] = proposals.proposals.filter(row => row.district_id === district.id);
  if (!primary) {
    const time = route => route ? minutes(route.minutes) : t("unreachable");
    panel.replaceChildren(element("p", t("noDistrictPlacement")),
      element("p", t("comparison", time(district.baseline), time(district.scenario)), "action-reason"));
    return;
  }
  const site = localized(primary, "facility");
  const action = element("div", undefined, "action-main");
  action.append(element("strong", supplyLabel(primary)),
    element("span", site ? t("actionSite", site) : t("actionUnassigned")));
  const supply = district.inventory.find(i => i.item === primary.item);
  const unit = localized(supply, "unit");
  const demand = Math.round(supply.daily_demand * result.days * 100) / 100;
  panel.replaceChildren(action, element("p",
    t("actionReason", result.days, amount(demand, unit), amount(supply.stock, unit)), "action-reason"));
  if (others.length) {
    const extras = element("p", t("otherSupplies"), "action-extras");
    for (const row of others) extras.append(element("span", supplyLabel(row), "supply-chip"));
    panel.append(extras);
  }
}

function renderDistrict() {
  const district = result.districts.find(d => d.id === districtId);
  renderRoadEvidence(district);
  for (const option of result.districts) {
    const button = districtButtons.get(option.id);
    const status = districtStatus(option);
    const travel = option.scenario ? minutes(option.scenario.minutes) : t("unreachable");
    const delay = option.delay_minutes > 0 ? ` (+${minutes(option.delay_minutes)})` : "";
    button.setAttribute("aria-pressed", String(option.id === districtId));
    button.replaceChildren(document.createTextNode(localized(option, "name")),
      element("span", travel + delay, `district-status ${status.state}`));
  }
  const status = districtStatus(district);
  $("district-heading").textContent = localized(district, "name");
  $("district-status").replaceChildren(element("span", status.text, `district-status ${status.state}`));
  renderAction(district);
  const time = route => route ? minutes(route.minutes) : t("unreachable");
  const comparison = t("comparison", time(district.baseline), time(district.scenario));
  const excluded = new Set(result.closed_road_ids);
  const affected = district.baseline?.road_ids.filter(id => excluded.has(id)).length ?? 0;
  const access = district.scenario && affected ? t("viaDetour", time(district.scenario)) :
    district.newly_unreachable ? t("noAlternative") : time(district.scenario);
  $("route-impact").textContent = t("districtImpactLine", excluded.size, affected, time(district.baseline), access);
  renderMapScore();
  $("route-calculation").textContent = t("routeCalculation", closureSource(), result.closed_road_ids.length,
    time(district.baseline), time(district.scenario));
  $("road-cost").textContent = t(geo.mode === "sample" ? "sampleCost" : "distanceCost");
  const calculation = $("supply-calculation");
  calculation.replaceChildren(element("p", t(district.scenario ? "replenished" : "gapFormula")));
  if (!district.scenario) {
    const list = element("ul");
    for (const row of district.inventory) {
      const unit = localized(row, "unit");
      const name = localized(row, "item");
      list.append(element("li", row.daily_demand == null || row.stock == null
        ? name + " · " + amount(row.shortage, unit)
        : t("gapRow", name, amount(row.daily_demand, unit), result.days, amount(row.stock, unit), amount(row.shortage, unit))));
    }
    calculation.append(list);
  }
  const population = district.population === null ? "" : ` · ${t("population", district.population)}`;
  $("inventory").replaceChildren(element("h3", t("inventory", localized(district, "name"))),
    element("p", comparison + population),
    table(["item", "stock", "demand", "shortage", "shortageDays"].map(key => t(key)), district.inventory.map(item => {
      const unit = localized(item, "unit");
      return [localized(item, "item"), amount(item.stock, unit), amount(item.daily_demand, unit),
        amount(item.shortage, unit), amount(item.shortage_days, t("dayUnit"))];
    })));
  const elevation = geo.features.find(f => f.properties.kind === "elevation" &&
    f.properties.district_id === districtId)?.properties.meters;
  if (elevation != null) $("inventory").append(element("p", t("elevation", elevation)));
  const hazard = geo.features.find(f => f.properties.kind === "hazard" &&
    f.properties.district_ids?.includes(districtId))?.properties.probability_30yr_jma6_lower;
  if (hazard != null) {
    $("inventory").append(element("p", t("hazard", (hazard * 100).toFixed(1))));
  }
  renderReason();
}

function selectDistrict(id) {
  if (!result?.districts.some(d => d.id === id)) return;
  userSelectedDistrict = true;
  if (districtId !== id) { stopPlayback(); reasonStep = 0; }
  districtId = id;
  renderDistrict();
  const card = $("district-card");
  if (card.getBoundingClientRect().bottom > window.innerHeight) card.scrollIntoView({ block: "nearest" });
}

function renderResult() {
  const summary = result.summary;
  $("reachable").textContent = summary.reachable;
  $("unreachable").textContent = summary.newly_unreachable;
  $("delay").textContent = "+" + minutes(summary.max_delay_minutes);
  const assumptions = localized(result, "assumptions").map(note => element("li", note));
  if (result.isolated_facilities.length) {
    assumptions.push(element("li", t("isolatedSites", displayList(result.isolated_facilities.map(f => localized(f, "name"))))));
  }
  for (const road of result.critical_roads) {
    assumptions.push(element("li", t("reopen", localized(road, "name"), displayList(localized(road, "districts")))));
  }
  if (result.blocked_junctions.length) {
    assumptions.push(element("li", t("blockedJunctions", result.blocked_junctions.length)));
  }
  $("assumptions").replaceChildren(...assumptions);
  if (!userSelectedDistrict) {
    const notable = result.districts.find(d => d.newly_unreachable)
      ?? result.districts.find(d => d.delay_minutes > 0) ?? result.districts[0];
    districtId = notable.id;
  }
  renderDistrict();
}

function renderProposals(data) {
  renderAction(result.districts.find(d => d.id === districtId));
  $("agent-mode").textContent = t(data.analysis.mode);
  $("agent").textContent = localized(data.analysis, "text");
  if (!data.proposals.length) {
    $("proposals").textContent = t("noPlacement");
    return;
  }
  $("proposals").replaceChildren(
    element("p", t("review")),
    table(["site", "item", "quantity", "reason"].map(key => t(key)), data.proposals.map(row => [
      localized(row, "district") + " / " + (localized(row, "facility") || t("unassigned")), localized(row, "item"),
      amount(row.quantity, localized(row, "unit")), localized(row, "reason"),
    ])),
  );
}

async function run() {
  if (!$("days").reportValidity()) return;
  controller?.abort();
  controller = new AbortController();
  const { signal } = controller;
  showNotice("calculating");
  stopPlayback();
  reasonStep = 0;
  reasonReady = false;
  renderMapScore();
  $("route-impact").textContent = "";
  $("depth-comparison").hidden = true;
  $("road-outcome").textContent = t("calculating");
  $("road-formula").textContent = "";
  reasonPanel.hidden = $("show-reason").hidden = $("district-calculation").hidden = true;
  if (result) map.update(result, districtId);
  proposals = undefined;
  if (result) renderAction(result.districts.find(d => d.id === districtId));
  $("agent-mode").textContent = "";
  $("agent").textContent = "";
  $("proposals").textContent = "";
  try {
    const next = await request("/simulate", {
      method: "POST", signal, headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ scenario: $("scenario").value, closed_road_ids: [...closed], days: Number($("days").value) }),
    });
    if (signal.aborted) return;
    result = next;
    reasonReady = true;
    reasonPanel.hidden = $("show-reason").hidden = $("district-calculation").hidden = false;
    renderResult();
    showNotice("closureCount", result.closed_road_ids.length);
    const data = next.recommendations ??
      await request("/recommendations?simulation_id=" + result.simulation_id, { signal });
    if (!signal.aborted) {
      proposals = data;
      renderProposals(proposals);
      if (reasonPanel.open && reasonStep === 2) renderReason();
    }
  } catch (error) {
    if (!signal.aborted) {
      proposals = null;
      if (result) renderAction(result.districts.find(d => d.id === districtId));
      showError(error);
    }
  }
}

function showError(error) {
  if (typeof error.cause === "number") showNotice("apiError", error.cause);
  else showNotice("connectionError");
}

function toggleRoad(id) {
  if (!id) return;
  inspectedRoad = id;
  $("road").value = id;
  if (closed.has(id)) closed.delete(id);
  else if (result?.scenario === $("scenario").value && result.closed_road_ids.includes(id)) {
    showNotice("presetClosure");
    renderRoadEvidence(result.districts.find(d => d.id === districtId));
    return;
  } else closed.add(id);
  $("clear").hidden = closed.size === 0;
  run();
}

function inspectRoad(id) {
  inspectedRoad = id;
  if (!reasonReady) return;
  if (reasonPanel.open) {
    stopPlayback();
    reasonStep = 1;
    renderReason();
  }
  renderRoadEvidence(result.districts.find(d => d.id === districtId));
  const evidence = $("road-evidence");
  if (evidence.getBoundingClientRect().top >= window.innerHeight) evidence.scrollIntoView({ block: "nearest" });
}

async function start() {
  $("show-reason").addEventListener("click", () => {
    reasonPanel.open = true;
    reasonPanel.querySelector("summary").focus({ preventScroll: true });
    reasonPanel.scrollIntoView({ block: "start" });
  });
  reasonPanel.addEventListener("toggle", () => {
    stopPlayback();
    reasonStep = 0;
    if (reasonPanel.open && reasonReady && !matchMedia("(prefers-reduced-motion: reduce)").matches) playStep();
    else renderReason();
  });
  reasonButtons.forEach((button, i) => button.addEventListener("click", () => {
    stopPlayback();
    reasonStep = i;
    renderReason();
  }));
  $("reason-play").addEventListener("click", () => {
    if (reasonTimer) { stopPlayback(); renderReason(); }
    else { if (reasonStep === 2) reasonStep = 0; playStep(); }
  });
  for (const button of document.querySelectorAll("[data-language]")) {
    button.addEventListener("click", () => {
      if (button.dataset.language === currentLanguage()) return;
      setLanguage(button.dataset.language);
      renderLanguage();
    });
  }
  renderLanguage();
  void loadMapScore();
  try {
    geo = await request("/map-data");
    renderSources();
    for (const [key, label] of Object.entries(geo.scenarios)) $("scenario").add(new Option(label, key));
    for (const { properties } of geo.features.filter(f => f.properties.kind === "road")) {
      roadProperties.set(properties.id, properties);
      $("road").add(new Option(properties.name, properties.id));
    }
    for (const { properties } of geo.features.filter(f => f.properties.kind === "district")) {
      const button = element("button", localized(properties, "name"));
      button.type = "button";
      button.setAttribute("aria-controls", "district-card");
      button.addEventListener("click", () => selectDistrict(properties.id));
      districtButtons.set(properties.id, button);
      $("districts").append(button);
    }
    const query = new URLSearchParams(location.search);
    const scenario = query.get("scenario") ?? (geo.flood_policy ? "tsunami" : null);
    const district = query.get("district") ?? (geo.flood_policy && !query.has("scenario") ? "peninsula" : null);
    if (roadProperties.has(query.get("road"))) inspectedRoad = query.get("road");
    if (scenario && Object.hasOwn(geo.scenarios, scenario)) $("scenario").value = scenario;
    if (districtButtons.has(district)) {
      districtId = district;
      userSelectedDistrict = true;
    }
    if (geo.mode === "sample") $("road").value = "harbor-road";
    renderOptions();
    map = setupMap($("map"), geo, inspectRoad, selectDistrict);
    $("scenario").addEventListener("change", run);
    $("days").addEventListener("change", run);
    $("days").addEventListener("input", renderPeriod);
    $("controls").addEventListener("submit", event => { event.preventDefault(); run(); });
    $("clear").addEventListener("click", () => { closed.clear(); $("clear").hidden = true; run(); });
    $("toggle-road").addEventListener("click", () => toggleRoad($("road").value));
    $("road").addEventListener("change", () => inspectRoad($("road").value));
    $("plus").addEventListener("click", () => map.zoom(.25));
    $("minus").addEventListener("click", () => map.zoom(-.25));
    $("source-toggle").addEventListener("click", () => {
      $("sources").hidden = !$("sources").hidden;
      $("source-toggle").setAttribute("aria-expanded", String(!$("sources").hidden));
    });
    await run();
  } catch (error) {
    showError(error);
  }
}

start();
