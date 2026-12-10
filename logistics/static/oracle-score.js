// Render the recorded contributions from the relief API on both dashboards.
export function renderOracleScore(oracle, language, inputs, equation) {
  const ja = language === "ja";
  const replay = oracle.profile === "historical_replay";
  const terms = oracle.observations.filter(row => typeof row.points === "number" &&
    !(replay && row.id === "R-01"));
  const rows = terms.map(row => {
    const li = document.createElement("li");
    let label;
    if (row.indicator === "jma_intensity" || row.indicator === "offshore_tsunami_lower_bound_m") {
      const threshold = row.indicator === "jma_intensity"
        ? (ja ? "震度6弱以上" : "JMA intensity 6 Lower or above")
        : (ja ? "沖合3 m以上" : "offshore wave ≥ 3 m");
      label = (ja ? row.value : row.value_en) + " · " + threshold;
    } else if (row.id === "G-01") {
      const access = oracle.isolated ? (ja ? "到達不能" : "unreachable") : (ja ? "配送可能" : "reachable");
      label = (row.policy ? row.policy.version + (ja ? " 津波想定・配送経路 → " : " tsunami routing → ")
        : ja ? "複合災害で倉庫から経路を再探索 → " : "Route search after compound closures → ") + access;
    } else label = row.id === "S-01" ? (ja ? "模擬震度観測" : "Synthetic shaking report")
      : (ja ? "模擬通行止め報告" : "Synthetic road report");
    li.textContent = label + " → " + row.points + (ja ? "点" : " pts");
    if (row.url?.startsWith("https://")) {
      const link = document.createElement("a");
      link.href = row.url;
      link.textContent = ja ? row.source : row.source_en;
      li.append(" · ", link);
    }
    if (row.policy) {
      const link = document.createElement("a");
      const first = row.affected_route_segments[0];
      link.href = "/logistics.html?scenario=tsunami&district=peninsula" +
        (first ? "&road=" + encodeURIComponent(first.id) : "") + "#road-evidence";
      link.textContent = ja ? "判定に使った道路" : "Inspect route evidence";
      li.append(" · ", link);
    }
    return li;
  });
  inputs.replaceChildren(...rows);
  equation.textContent = (ja ? "被害スコア　" : "Damage score　") +
    terms.map(row => row.points).join(" + ") + " = " + oracle.score + "/100";
}
