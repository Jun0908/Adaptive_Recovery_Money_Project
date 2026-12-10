import { bindLanguage, localizePage } from "./page-language.js";
import { paintSupply } from "./supply-story.js";

const labels = {
  lead: ["世界からの支援で、唐桑に水を届ける。", "Getting water to Karakuwa with overseas aid"],
  supplyMode: ["物資配送シナリオ · 模擬", "Illustrative supply scenario"],
  supplyPlace: ["気仙沼市 ／ 唐桑地区", "Kesennuma City / Karakuwa"],
  waterNeed: ["必要な水", "Water needed"], waterHub: ["拠点に到着（累計）", "Delivered to hub"],
  waterHomes: ["住民に引渡し（累計）", "Received by residents"],
  supplyBasis: ["この場面の根拠・前提", "Evidence and assumptions"],
  supplyFunding: ["ドナー資金（RLUSD）", "Donor funds (RLUSD)"], supplyWater: ["水の配送経路", "Water delivery route"],
  areaMap: ["地図で根拠を見る ↗", "Explore the logistics evidence ↗"],
  demoIntro: ["道路と在庫から届け方を決め、財団ごとの資金と住民の受領をひも付けます。",
    "Road access and stock guide the delivery. Donors can trace how their funds relate to residents' receipts."],
  showPayments: ["直接給付のTestnet実績を見る", "View direct grants on Testnet"],
};

function paint() {
  localizePage(labels);
  paintSupply();
}
bindLanguage(paint);
