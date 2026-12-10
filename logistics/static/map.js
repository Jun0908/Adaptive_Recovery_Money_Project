import { localized } from "./language.js?v=road-decisions-1";

const colors = { mint: "#58dfc5", orange: "#ff9382", gold: "#f4c77a" };

function trace(ctx, coords, project) {
  const [start, ...rest] = coords.map(project);
  ctx.moveTo(...start);
  for (const point of rest) ctx.lineTo(...point);
}

function drawPolygons(ctx, geometry, project, fill, border) {
  const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
  for (const polygon of polygons) {
    ctx.beginPath();
    for (const ring of polygon) {
      trace(ctx, ring, project);
      ctx.closePath();
    }
    ctx.fillStyle = fill;
    ctx.fill("evenodd");
    ctx.strokeStyle = border;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

function distance(point, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const length = dx * dx + dy * dy;
  const t = length ? Math.min(1, Math.max(0, ((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / length)) : 0;
  return Math.hypot(point[0] - a[0] - t * dx, point[1] - a[1] - t * dy);
}

export function setupMap(canvas, geo, onRoad, onDistrict) {
  const ctx = canvas.getContext("2d");
  const roads = geo.features.filter(f => f.properties.kind === "road");
  const areas = geo.features.filter(f => f.properties.kind === "district");
  const facilities = geo.features.filter(f => f.properties.kind === "facility");
  const overlay = document.getElementById("reason-overlay");
  const routeTrace = document.getElementById("reason-route");
  const siteMarker = document.getElementById("reason-site");
  const [west, south, east, north] = geo.bbox;
  const longitudeFactor = Math.cos((north + south) / 2 * Math.PI / 180);
  let hitLines = [];
  let hitAreas = [];
  let zoom = 1;
  let state = {};
  let selectedRoad;
  function highlightRoad(id) {
    selectedRoad = id;
    const line = hitLines.find(hit => hit.id === id);
    const path = document.getElementById("selected-road-line");
    if (line) path.setAttribute("d", "M" + line.points.map(point => point.join(",")).join(" L"));
    else path.removeAttribute("d");
  }

  function draw() {
    const { width, height } = canvas.getBoundingClientRect();
    if (!width || !height) return;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    ctx.scale(ratio, ratio);
    ctx.fillStyle = geo.mode === "sample" ? "#17384d" : "#1e3540";
    ctx.fillRect(0, 0, width, height);
    const scale = Math.min((width - 26) / ((east - west) * longitudeFactor), (height - 60) / (north - south)) * zoom;
    const project = ([x, y]) => [width / 2 + (x - (east + west) / 2) * longitudeFactor * scale,
      height / 2 + ((north + south) / 2 - y) * scale];
    const selected = state.result?.districts.find(d => d.id === state.districtId);
    const normalView = state.step === 0;
    const active = new Set(normalView ? [] : selected?.scenario?.road_ids);
    const baseline = new Set(selected?.baseline?.road_ids);
    const closed = new Set(normalView ? [] : state.result?.closed_road_ids);
    const districts = new Map(state.result?.districts.map(d => [d.id, d]));
    const isolated = new Set(state.result?.isolated_facilities.map(f => f.id));
    hitAreas = [];
    for (const kind of ["land", "building", "district", "hazard", "inundation"]) {
      for (const { geometry, properties } of geo.features.filter(f => f.properties.kind === kind)) {
        if (!["Polygon", "MultiPolygon"].includes(geometry.type)) continue;
        const district = districts.get(properties.id);
        if (kind === "land") drawPolygons(ctx, geometry, project, "#223b42", "#365563");
        if (kind === "building") drawPolygons(ctx, geometry, project, "#253f48", "#35515b");
        if (kind === "district") {
          const available = normalView ? district?.baseline : district?.scenario;
          const fill = !district || available ? (!normalView && district?.delay_minutes ? "#8060315e" : "#318b7954") : "#c65f6073";
          drawPolygons(ctx, geometry, project, fill, properties.id === state.districtId ? "#accbc5" : "#688a8f");
          const path = new Path2D();
          const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
          for (const polygon of polygons) for (const ring of polygon) {
            trace(path, ring, project);
            path.closePath();
          }
          hitAreas.push({ path, id: properties.id });
        }
        if (!normalView && kind === "inundation" && ["tsunami", "compound"].includes(state.result?.scenario)) {
          drawPolygons(ctx, geometry, project, "#4c87aa70", "#75a9d0");
        }
        if (kind === "hazard" && state.step == null) drawPolygons(ctx, geometry, project, "#e6c06334", "#e6c06372");
      }
    }
    const hits = roads.map(({ geometry, properties }) => ({ points: geometry.coordinates.map(project), id: properties.id }));
    const layers = [
      [() => true, "#779095", geo.mode === "sample" ? 3 : 1.15, []],
      [id => closed.has(id), colors.orange, 2, [7, 4]],
      [id => baseline.has(id) && !active.has(id), "#a2afff", 4, [5, 5]],
      [id => active.has(id), colors.mint, 4, []],
    ];
    for (const [filter, color, lineWidth, dash] of layers) {
      ctx.beginPath();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.lineWidth = lineWidth;
      ctx.strokeStyle = color;
      ctx.setLineDash(dash);
      for (const hit of hits) if (filter(hit.id)) trace(ctx, hit.points, point => point);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    hitLines = hits;
    highlightRoad(selectedRoad);

    for (const { geometry, properties } of geo.features.filter(f => ["facility", "osm_store", "reference_facility"].includes(f.properties.kind))) {
      const [x, y] = project(geometry.coordinates);
      const reference = properties.kind !== "facility";
      ctx.fillStyle = !normalView && isolated.has(properties.id) ? colors.orange : (
        reference ? "#9cc0d0" : properties.type === "warehouse" ? "#a2afff" : colors.mint
      );
      if (properties.type === "warehouse") ctx.fillRect(x - 5, y - 5, 10, 10);
      else {
        ctx.beginPath();
        ctx.arc(x, y, reference ? 1.5 : 4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.font = "600 12px 'Yu Gothic UI', sans-serif";
    ctx.textAlign = "center";
    for (const { geometry, properties } of areas) {
      const ring = geometry.type === "Polygon" ? geometry.coordinates[0] : geometry.coordinates[0][0];
      const center = [0, 1].map(i => ring.reduce((sum, p) => sum + p[i], 0) / ring.length);
      const [x, y] = project(center);
      const name = localized(properties, "name");
      ctx.strokeStyle = "#132334";
      ctx.lineWidth = 3;
      ctx.strokeText(name, x, y - 13);
      ctx.fillStyle = "#eff6fc";
      ctx.fillText(name, x, y - 13);
    }
    overlay.setAttribute("viewBox", `0 0 ${width} ${height}`);
    if (normalView && selected?.baseline) {
      // Walk backwards from the district to orient two-way segments for the trace.
      let node = areas.find(area => area.properties.id === selected.id).properties.node;
      const byId = new Map(roads.map((road, i) => [road.properties.id, i]));
      const segments = selected.baseline.road_ids.slice().reverse().map(id => {
        const i = byId.get(id);
        const props = roads[i].properties;
        const forward = props.to === node;
        node = forward ? props.from : props.to;
        const points = forward ? hits[i].points : hits[i].points.slice().reverse();
        return points.map(p => p.join(",")).join(" L");
      });
      if (segments.length) routeTrace.setAttribute("d", "M" + segments.reverse().join(" L"));
      else routeTrace.removeAttribute("d");
    } else routeTrace.removeAttribute("d");
    if (state.step === 1) {
      for (const hit of hits) {
        if (!closed.has(hit.id) || !baseline.has(hit.id)) continue;
        const mid = Math.floor(hit.points.length / 2);
        const [x, y] = hit.points[mid].map((v, axis) => (v + hit.points[Math.max(0, mid - 1)][axis]) / 2);
        ctx.beginPath();
        ctx.fillStyle = "#321f28";
        ctx.arc(x, y, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(x - 3.5, y - 3.5); ctx.lineTo(x + 3.5, y + 3.5);
        ctx.moveTo(x - 3.5, y + 3.5); ctx.lineTo(x + 3.5, y - 3.5);
        ctx.strokeStyle = colors.orange; ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
    const site = state.step === 2 && facilities.find(f => f.properties.id === state.siteId);
    siteMarker.setAttribute("visibility", site ? "visible" : "hidden");
    if (site) {
      const [x, y] = project(site.geometry.coordinates);
      siteMarker.setAttribute("transform", `translate(${x},${y})`);
      document.getElementById("reason-symbol").setAttribute("d", state.itemId === "water"
        ? "M0 -8 Q7 0 6 3 A6 6 0 0 1 -6 3 Q-7 0 0 -8Z"
        : "M-7 -4 L0 -7 L7 -4 V4 L0 8 L-7 4Z M-7 -4 L0 0 L7 -4 M0 0 V8");
    }
  }

  function roadAt(event) {
    let closest = 10;
    let id;
    for (const hit of hitLines) {
      for (let i = 1; i < hit.points.length; i++) {
        const d = distance([event.offsetX, event.offsetY], hit.points[i - 1], hit.points[i]);
        if (d < closest) {
          closest = d;
          id = hit.id;
        }
      }
    }
    return id;
  }
  function districtAt(event) {
    const x = event.offsetX * (canvas.width / canvas.clientWidth);
    const y = event.offsetY * (canvas.height / canvas.clientHeight);
    return hitAreas.find(area => ctx.isPointInPath(area.path, x, y, "evenodd"))?.id;
  }
  canvas.addEventListener("pointermove", event => {
    canvas.style.cursor = roadAt(event) || districtAt(event) ? "pointer" : "default";
  });
  canvas.addEventListener("click", event => {
    const id = roadAt(event);
    if (id) onRoad(id);
    else {
      const districtId = districtAt(event);
      if (districtId) onDistrict(districtId);
    }
  });
  new ResizeObserver(draw).observe(canvas);
  return {
    highlightRoad,
    update(result, districtId, step, siteId, itemId) {
      state = { result, districtId, step, siteId, itemId };
      draw();
    },
    zoom(amount) {
      zoom = Math.min(2.2, Math.max(1, zoom + amount));
      draw();
    },
  };
}
