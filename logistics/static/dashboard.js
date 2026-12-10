import { setupMap } from "./map.js";
import { amount, currentLanguage, displayList, districtStatus, localized, minutes, setLanguage, t } from "./language.js";

const $ = id => document.getElementById(id);
const API = "/api/prediction";
const closed = new Set();
const districtButtons = new Map();
let geo, map, result, districtId, controller, proposals, notice;
let userSelectedDistrict = false;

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
  $("relief-district").hidden = district.id !== "peninsula";
  $("district-status").replaceChildren(element("span", status.text, `district-status ${status.state}`));
  renderAction(district);
  const time = route => route ? minutes(route.minutes) : t("unreachable");
  const comparison = t("comparison", time(district.baseline), time(district.scenario));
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
  map.update(result, districtId);
}

function selectDistrict(id) {
  if (!result?.districts.some(d => d.id === id)) return;
  userSelectedDistrict = true;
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
    renderResult();
    showNotice("closureCount", result.closed_road_ids.length);
    const data = next.recommendations ??
      await request("/recommendations?simulation_id=" + result.simulation_id, { signal });
    if (!signal.aborted) {
      proposals = data;
      renderProposals(proposals);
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
  $("road").value = id;
  if (closed.has(id)) closed.delete(id);
  else if (result?.scenario === $("scenario").value && result.closed_road_ids.includes(id)) {
    showNotice("presetClosure");
    return;
  } else closed.add(id);
  $("clear").hidden = closed.size === 0;
  run();
}

async function start() {
  for (const button of document.querySelectorAll("[data-language]")) {
    button.addEventListener("click", () => {
      if (button.dataset.language === currentLanguage()) return;
      setLanguage(button.dataset.language);
      renderLanguage();
    });
  }
  renderLanguage();
  try {
    geo = await request("/map-data");
    renderSources();
    for (const [key, label] of Object.entries(geo.scenarios)) $("scenario").add(new Option(label, key));
    for (const { properties } of geo.features.filter(f => f.properties.kind === "road")) {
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
    const scenario = query.get("scenario");
    const district = query.get("district");
    if (scenario && Object.hasOwn(geo.scenarios, scenario)) $("scenario").value = scenario;
    if (districtButtons.has(district)) {
      districtId = district;
      userSelectedDistrict = true;
    }
    if (geo.mode === "sample") $("road").value = "harbor-road";
    renderOptions();
    map = setupMap($("map"), geo, toggleRoad, selectDistrict);
    $("scenario").addEventListener("change", run);
    $("days").addEventListener("change", run);
    $("days").addEventListener("input", renderPeriod);
    $("controls").addEventListener("submit", event => { event.preventDefault(); run(); });
    $("clear").addEventListener("click", () => { closed.clear(); $("clear").hidden = true; run(); });
    $("toggle-road").addEventListener("click", () => toggleRoad($("road").value));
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
