import { bindLanguage, localizePage } from "./page-language.js";
import { paintSupply } from "./supply-story.js?v=small-1";
import { paintDelivery } from "./delivery-ui.js";

const labels = {
  lead: ["物流が止まる前に、水と資金を届ける", "Move funds and water before supply routes fail"],
  supplyMode: ["物資配送シナリオ · 模擬", "Illustrative supply scenario"],
  supplyPlace: ["宮城県気仙沼市・唐桑地区", "Karakuwa district, Kesennuma, Miyagi"],
  waterNeed: ["水の不足見込み", "Projected water shortage"], waterHub: ["拠点に到着（累計）", "Delivered to hub"],
  waterHomes: ["住民の受領記録（累計）", "Recorded resident receipts"],
  supplyBasis: ["この場面の根拠・前提", "Evidence and assumptions"],
  supplyFunding: ["支援金（RLUSD）", "Relief funds (RLUSD)"], supplyWater: ["水の移動", "Water delivery"],
  supplyReturn: ["財団への返還", "Refund to funders"],
  supplyMainRoad: ["幹線の配送経路", "Main supply route"],
  supplyDecisionInput: ["判断に使った情報", "Decision evidence"],
  supplyReserved: ["確保額", "Reserved"],
  supplyAdvanced: ["先払い", "Advanced"],
  supplyRefunded: ["返還", "Refunded"],
  areaMap: ["地図で根拠を見る ↗", "Explore the logistics evidence ↗"],
  demoIntro: ["物流停止の予測をもとに準備資金を先払いし、水を事前配置します。使わなかった予備枠は財団へ戻ります。",
    "A disruption forecast triggers advance funding so water can be staged ahead of disaster. Unused contingency funds go back to the foundation."],
  showPayments: ["世帯への直接給付を見る", "View direct household grants"],
  agentEvidence: ["実行したAgentの判断を見る ↘", "Inspect the agent run ↘"],
  deliveryTitle: ["デモの配送案をAgentで確認", "Check the demo delivery with the agent"],
  deliveryContext: ["地区内の道路を確認し、水50 Lを届けられる場合はXRPL Testnetで準備資金を照会します。",
    "The agent verifies a simulated local road report and checks preparation funds on XRPL Testnet if the 50 L delivery is feasible."],
  deliveryButton: ["この配送案を実行", "Run this delivery assessment"],
};

function paint() {
  localizePage(labels);
  paintSupply();
  paintDelivery();
}
bindLanguage(paint);
