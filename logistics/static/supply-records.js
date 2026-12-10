export const supplyDonors = [
  { donor: ["海外財団 A", "Overseas foundation A"], purpose: ["水の調達", "Water"],
    recipient: ["地域の店舗", "Local shop"], advance: 80, contingency: 20 },
  { donor: ["海外財団 B", "Overseas foundation B"], purpose: ["配送費", "Transport"],
    recipient: ["配送業者", "Carrier"], advance: 20, contingency: 0 },
];
export const advanceTotal = supplyDonors.reduce((total, donor) => total + donor.advance, 0);
export const unusedTotal = supplyDonors.reduce((total, donor) => total + donor.contingency, 0);
export const supplyBudget = advanceTotal + unusedTotal;

const advanceEscrows = supplyDonors.map(donor => ({
  ...donor, amount: donor.advance,
  condition: ["自治体が事前配置計画と先払いを承認", "City approval of the pre-positioning plan and advance"],
}));
const contingencyEscrows = supplyDonors.filter(donor => donor.contingency).map(donor => ({
  ...donor, amount: donor.contingency,
  condition: ["自治体が追加発注を承認", "City approval of an additional order"],
}));

const escrowReference = [
  ["Owner", ["資金をロックした財団のアドレス", "Address of the foundation that locked the funds"]],
  ["OfferSequence", ["対応する EscrowCreate の Sequence", "Sequence of the corresponding EscrowCreate"]],
];
const operations = {
  reserve: {
    type: "EscrowCreate",
    description: ["先払い2件と追加発注用の予備枠を、3件のエスクローで確保します。",
      "Three escrows reserve the two advances and the contingency for additional orders."],
    escrows: [...advanceEscrows, ...contingencyEscrows],
    fields: [
      ["Sequence", ["財団ごとの作成取引の番号", "Creation transaction sequence for each foundation"]],
      ["Amount", ["RLUSDの額・通貨コード・発行元アドレス", "Amount, currency code and issuer address for RLUSD"]],
      ["CancelAfter", ["資金確保から48時間後を期限に設定", "Deadline set to 48 hours after funding"]],
      ["Condition", ["解放に必要な暗号条件", "Cryptographic condition required for release"]],
    ],
  },
  advance: {
    type: "EscrowFinish",
    description: ["市の承認に基づく解除証明をXRPLが検証し、調達費と配送費を物資の準備前に着金させます。",
      "XRPL checks the fulfillment supplied after city approval and releases the two advances before supplies are prepared."],
    escrows: advanceEscrows,
    fields: [
      ...escrowReference,
      ["Condition / Fulfillment", ["作成時の暗号条件と、それを満たす証明", "Original cryptographic condition and its fulfillment"]],
      ["Memos", ["設計上は事前配置計画のIDを添付", "The design attaches the pre-positioning plan ID"]],
    ],
  },
  refund: {
    type: "EscrowCancel",
    description: ["追加発注に使わなかった予備枠を、期限後に取り消して拠出元の財団へ戻します。",
      "After the deadline, cancellation returns the unused contingency escrow to its original funder."],
    escrows: contingencyEscrows,
    fields: escrowReference,
  },
};

function append(parent, tag, content) {
  const node = document.createElement(tag);
  if (content) node.textContent = content;
  parent.append(node);
  return node;
}

const address = ([ja, en]) => [`${ja}のアドレス（役割名で表示）`, `${en} address (role shown)`];

export function paintSupplyRecords(panel, action, tr) {
  panel.hidden = !action;
  panel.replaceChildren();
  if (!action) return;

  const operation = operations[action];
  append(panel, "h3", tr(["XRPLに残る記録", "What XRPL records"])).id = "supply-records-title";
  append(panel, "p", tr(operation.description));
  append(panel, "p", tr(["取引の表示例 · 配送デモは模擬", "Illustrative transactions · simulated delivery"])).className = "supply-record-mode";
  const records = append(panel, "div");
  records.className = "supply-record-list";

  for (const escrow of operation.escrows) {
    const details = append(records, "details");
    const summary = append(details, "summary");
    const beneficiary = tr(action === "refund" ? escrow.donor : escrow.recipient);
    const effect = {
      reserve: [`${beneficiary}向けに確保`, `Reserved for ${beneficiary}`],
      advance: [`${beneficiary}に先払い`, `Advanced to ${beneficiary}`],
      refund: [`${beneficiary}に返還`, `Returned to ${beneficiary}`],
    };
    append(summary, "strong", `${escrow.amount} RLUSD`);
    const label = contingencyEscrows.includes(escrow) && action === "reserve" ?
      ["追加発注用の予備枠", "Contingency for additional orders"] : effect[action];
    append(summary, "span", tr(label));
    append(summary, "code", operation.type);

    const fields = [["Account", action === "reserve" ? address(escrow.donor) :
      ["取引を送信する運用サービスのアドレス", "Address of the service submitting the transaction"]]];
    if (action === "reserve") fields.push(["Destination", address(escrow.recipient)]);
    fields.push(...operation.fields);
    if (action !== "refund") fields.push(["運用条件 / Policy", escrow.condition]);
    fields.push(
      ["Transaction hash", ["未発行 · 模擬", "Unissued · simulation"]],
      ["Validated ledger", ["未確定 · 模擬", "Unvalidated · simulation"]]);
    const list = append(details, "dl");
    for (const [field, value] of fields) {
      const row = append(list, "div");
      append(row, "dt", field);
      const display = field === "Owner" ? address(escrow.donor) : value;
      append(row, "dd", tr(display));
    }
  }
}
