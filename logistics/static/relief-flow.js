import { currentLanguage } from "./language.js";

const $ = id => document.getElementById(id);
const say = (ja, en) => currentLanguage() === "en" ? en : ja;
const compact = matchMedia("(max-width: 640px)");
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const duration = 3700;
const steps = {
  reserve:["資金を確保","Reserve funds"], assess:["孤立を判定","Assess isolation"],
  claim:["請求・給付","Claim & pay"], return:["失効・返還","Expire & return"],
};
const glyph = {
  city:"M2 9l10-6 10 6H2zm3 3v7m5-7v7m4-7v7m5-7v7M2 21h20",
  foundation:"M12 21C8 17 2 13 2 8a5 5 0 0 1 10-1 5 5 0 0 1 10 1c0 5-6 9-10 13z",
  home:"M2 11l10-8 10 8m-3-1v11H5V10m5 11v-7h4v7",
  lock:"M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3m-4 4v3",
  clock:"M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M12 6v6l4 2",
  phone:"M6 2h12v20H6z M10 18h4", warehouse:"M2 10l10-7 10 7v11H2z M7 21V11h10v10m-10-6h10",
  sensor:"M2 13h5l3-8 4 14 3-8h5", check:"M3 12l6 6 12-13",
};
const wide = {city:[100,113],foundation:[100,245],a:[854,113],b:[854,245],locks:[[470,77],[470,172],[470,267]]};
const narrow = {city:[93,64],foundation:[267,64],a:[92,338],b:[267,338],locks:[[62,198],[180,198],[298,198]]};
const partyName = id => ({city:say("市","City"),foundation:say("財団","Foundation"),a:say("世帯 A","Home A"),b:say("世帯 B","Home B")})[id];
const partyOf = row => row.household === "household-a" ? "a" : "b";
const unit = () => view.asset === "Test fixture token" ? "ARM" : "RLUSD";
const sum = rows => rows.reduce((a,r)=>a+r.amount,0);
const active = () => phases[index];
let view, rows=[], phases=[], index=-1, playing=false, elapsed=0, start=0, raf, lastKey, lastLang;
let motionItems=[], milestone="";

function svg(tag, attrs, value) {
  const el=document.createElementNS("http://www.w3.org/2000/svg",tag);
  for (const [k,v] of Object.entries(attrs)) el.setAttribute(k,v);
  if (value !== undefined) el.textContent=value;
  return el;
}
function card([x,y], width, icon, title, value, tone="", height=58) {
  const group=svg("g",{class:"replay-card "+tone,transform:`translate(${x-width/2} ${y-height/2})`});
  group.append(svg("rect",{width,height,rx:10}),
    svg("path",{d:glyph[icon],transform:"translate(8 8) scale(.72)"}),
    svg("text",{x:30,y:21,class:"card-title"},title),svg("text",{x:10,y:height-11,class:"card-value"},value));
  $("flow-nodes").append(group);
}
function travel(d, style, label, from=0,to=1,receipt) {
  const path=svg("path",{d,class:"replay-wire "+style});
  $("flow-paths").append(path);
  if(receipt && view.mode==="testnet" && receipt.settlement_hash) {
    const a=svg("a",{href:"https://testnet.xrpl.org/transactions/"+encodeURIComponent(receipt.settlement_hash),target:"_blank",rel:"noopener","aria-label":partyName(receipt.donor)+" · "+receipt.amount+" · #"+receipt.settlement_ledger});
    a.append(svg("title",{},"#"+receipt.settlement_ledger),svg("path",{d,class:"wire-hit"}));
    $("flow-paths").append(a);
  }
  const len=path.getTotalLength(), tip=path.getPointAtLength(len), near=path.getPointAtLength(Math.max(0,len-2));
  const angle=Math.atan2(tip.y-near.y,tip.x-near.x)*180/Math.PI;
  $("flow-paths").append(svg("path",{d:"M-7 -4L0 0l-7 4",class:"wire-arrow "+style,transform:`translate(${tip.x} ${tip.y}) rotate(${angle})`}));
  if (label === undefined) return;
  const chip=svg("g",{class:"flow-chip "+style});
  chip.append(svg("rect",{x:-16,y:-10,width:32,height:20,rx:6}),svg("text",{y:4,"text-anchor":"middle"},label));
  $("flow-markers").append(chip);
  motionItems.push({chip,path,len,from,to});
}
function linkCurve(p,q,vertical=compact.matches) {
  const [x,y]=p,[xx,yy]=q;
  return vertical ? `M${p} C${x} ${(y+yy)/2} ${xx} ${(y+yy)/2} ${q}` :
    `M${p} C${(x+xx)/2} ${y} ${(x+xx)/2} ${yy} ${q}`;
}
function wire(kind,row,lock) {
  const small=compact.matches, layout=small?narrow:wide;
  const [dx,dy]=layout[row.donor], [hx,hy]=layout[partyOf(row)], [x,y]=lock;
  if (kind==="refund") {
    if (small) {
      const edge=x>180?350:10;
      return `M${x} ${y-29} Q${edge} ${y-58} ${edge} 40 Q${edge} 16 ${edge>180?326:34} 16 H${dx} Q${dx} 16 ${dx} ${dy-29}`;
    }
    return `M${x-78} ${y+8} C${x-140} ${y+8} ${x-145} 326 ${x-230} 326 S25 326 25 232 V${dy+47} Q25 ${dy+15} ${dx-70} ${dy+14}`;
  }
  const p=small?[x,y+29]:[x+78,y], q=small?[hx,hy-29]:[hx-70,hy];
  if (kind==="claim") return linkCurve(q,p);
  if (kind==="pay") return linkCurve(p,q);
  return small ? linkCurve([dx,dy+29],[x,y-29]) : linkCurve([dx+70,dy],[x-78,y]);
}
function drawAssessment() {
  const small=compact.matches, pass=view.policy.some(r=>r.rule==="isolated-top-up");
  const store=small?[77,64]:[110,93], district=small?[276,64]:[420,93];
  const evidence=small?[77,209]:[250,244], decision=small?[272,209]:[580,244];
  const award=small?[272,334]:[844,160];
  const mid=(store[0]+district[0])/2, y=store[1];
  const left=store[0]+(small?53:67), right=district[0]-(small?58:73);
  const road=svg("path",{d:view.oracle.isolated?`M${left} ${y}H${mid-14} M${mid+14} ${y}H${right}`:`M${left} ${y}H${right}`,class:"model-road"});
  $("flow-paths").append(road);
  if(view.oracle.isolated) $("flow-markers").append(svg("path",{d:`M${mid-6} ${y-8}l12 16m-12 0l12-16`,class:"road-break"}));
  travel(linkCurve([district[0],district[1]+29],[decision[0],decision[1]-29],true),"info");
  travel(linkCurve([evidence[0]+(small?58:73),evidence[1]],[decision[0]-(small?60:78),decision[1]],false),"info","•",.03,.65);
  travel(small?linkCurve([decision[0],decision[1]+29],[award[0],award[1]-29],true):linkCurve([decision[0]+78,decision[1]],[award[0]-77,award[1]],false),"info");
  card(store,small?106:134,"warehouse",say("倉庫","Depot"),say("配送経路","Supply route"));
  card(district,small?116:146,"home",say("唐桑方面","Karakuwa"),view.oracle.isolated?say("到達不能","Cut off"):say("到達可能","Reachable"),"warn");
  card(evidence,small?116:146,"sensor",say("被害観測","Observations"),view.oracle.score+" / 100","info");
  card(decision,small?120:156,"check",say("財団の条件","Grant rule"),say("孤立 ＋ 70点以上","Cut off + 70 pts"),"info");
  const grant=view.policy.find(r=>r.rule==="isolated-top-up");
  card(award,small?136:154,"lock",say("財団の加算枠","Foundation grant"),pass?say("適格 ","Eligible ")+grant.amount:say("対象外","Ineligible"),pass?"eligible":"");
}
function transferred(row, fraction) {
  if (!active()) return row.status==="paid" || row.status==="returned";
  if (row.status==="paid") return active()==="return" || (active()==="claim" && fraction>=.89);
  return row.status==="returned" && active()==="return" && fraction>=.89;
}
function drawAccounts(fraction) {
  const layout=compact.matches?narrow:wide, phase=active(), preview=!view.rows.length;
  for (const id of ["city","foundation","a","b"]) {
    const donor=id==="city" || id==="foundation";
    const related=rows.filter(r=>donor?r.donor===id:partyOf(r)===id);
    const paid=sum(related.filter(r=>r.status==="paid" && transferred(r,fraction)));
    const refunded=sum(related.filter(r=>r.status==="returned" && transferred(r,fraction)));
    const expired=related.some(r=>["expired","returned"].includes(r.status)) && (!phase || phase==="return");
    let value;
    if(donor) value=refunded?say("返還 ","Returned ")+refunded:(preview?say("予定 ","Plan "):say("配分 ","Allocated "))+sum(related);
    else value=paid?say("受領 ","Received ")+paid:expired?say("未請求・失効","Unclaimed"):say("未受領","Awaiting");
    const phone=phase==="claim" && id==="a" && fraction<.50;
    card(layout[id],compact.matches?123:140,phone?"phone":donor?id:expired?"clock":"home",partyName(id),phone?say("請求保留","Claim queued"):value,refunded||expired?"warn":paid?"eligible":"");
  }
  rows.forEach((r,i)=>{
    const closed=transferred(r,fraction);
    const headline=partyName(r.donor)+" → "+partyOf(r).toUpperCase();
    card(layout.locks[i],compact.matches?108:156,"lock",headline,preview||r.status==="planned"?say("予定 ","Plan ")+r.amount:
      closed ? r.amount+" "+(r.status==="returned"?say("返還","returned"):say("給付","paid")) :
      (phase==="reserve" && fraction<.85?"…":r.amount)+" "+unit(),closed?(r.status==="returned"?"warn":"eligible"):"escrow");
  });
}
function detailText(phase) {
  const historical=view.oracle.profile==="historical_replay";
  if (phase==="assess") return historical?say("実測と経路推定を基に、アプリが配分案を計算。資金はまだ動きません。","The app applies donor rules to recorded evidence and modelled access. Funds stay locked."):
    say("この取引の判定は模擬観測＋配送シミュレーション。配分は管理者が承認しました。","This run used simulated observations and routing. An operator approved the allocations.");
  if (phase==="claim") return say("点線は署名済み請求。端末での保留はBlueTruthの仕組みを示す例です。受領は台帳確定後です。","The dotted line carries the signed claim. The offline queue illustrates BlueTruth. Payment settles on ledger.");
  if (phase==="return") return say("期限に達すると未請求枠が失効し、取消取引の確定でドナーへ戻ります。","Unclaimed grants expire at the deadline. The donor receives funds when cancellation validates.");
  if (phase==="reserve") return say("受取先・金額・期限を給付枠ごとに設定。既存デモは管理者承認後に拘束しています。","Each escrow fixes a recipient, amount and deadline. In this run the operator approved funding before lockup.");
  return view.rows.length?say("枠ごとの作成・給付・返還を記録から再生します。判定・通信断の場面は仕組みの説明です。","Replay recorded escrow outcomes. Assessment and offline relay illustrate the workflow."):
    say("現在は配分案です。金額は予定額を示します。","Proposed allocations. Amounts shown are planned.");
}
function receipts() {
  const panel=$("flow-proofs"); panel.replaceChildren();
  if(view.mode!=="testnet") return;
  for(const r of rows) {
    const phase=active(), create=phase==="reserve";
    if (phase==="assess" || (phase==="claim" && r.status!=="paid") || (phase==="return" && r.status!=="returned")) continue;
    const hash=create?r.create_hash:r.settlement_hash, ledger=create?r.ledger:r.settlement_ledger;
    if(!hash || !ledger) continue;
    const a=document.createElement("a");
    a.href="https://testnet.xrpl.org/transactions/"+encodeURIComponent(hash); a.target="_blank";a.rel="noopener";
    a.textContent=partyName(r.donor)+" "+r.amount+" · #"+ledger+" ↗";panel.append(a);
  }
}
function render() {
  const phase=active(),layout=compact.matches?narrow:wide;
  $("flow-map").setAttribute("viewBox",compact.matches?"0 0 360 384":"0 0 960 354");
  for(const id of ["flow-paths","flow-nodes","flow-markers"]) $(id).replaceChildren();
  motionItems=[];milestone="";
  if(phase==="assess") drawAssessment();
  else {
    rows.forEach((r,i)=>{
      const lock=layout.locks[i];
      if(!phase || phase==="reserve") travel(wire("lock",r,lock),"deposit",phase?r.amount:undefined,.05,.84);
      if(r.status==="paid" && (!phase || phase==="claim")) {
        if(phase) travel(wire("claim",r,lock),"info","✓",.20,.5);
        travel(wire("pay",r,lock),"pay",r.amount,.53,.88,r);
      }
      if(r.status==="returned" && (!phase || phase==="return")) travel(wire("refund",r,lock),"refund",r.amount,.40,.88,r);
    });
  }
  updateTime(elapsed/duration);
  const totals=view.summary;
  const summary=Object.entries({paid:say("給付","paid"),returned:say("返還","returned"),locked:say("拘束中","locked")})
    .filter(([k])=>totals[k]).map(([k,v])=>totals[k]+" "+v).join("  /  ");
  const titles={reserve:say("給付枠ごとに資金をロック","Reserve each grant separately"),assess:say("孤立すると、財団の加算条件は成立するか？","Does isolation trigger the foundation grant?"),
    claim:say("請求が届くと、給付枠を解放","A signed claim releases each grant"),return:say("未請求の枠は、期限後にドナーへ","Unclaimed funds return after expiry")};
  $("flow-caption").textContent=phase?titles[phase]:summary?summary+"  ·  "+unit():say("配分案・未実行","Proposed allocations");
  const profile=view.oracle.profile==="historical_replay"?say("2011年の観測＋経路推定","2011 observations + routing model"):say("模擬観測","Simulated observations");
  $("flow-context").textContent=[say("気仙沼・唐桑","Karakuwa, Kesennuma"),profile,view.mode==="testnet"?"XRPL Testnet":say("練習","Practice")].join(" · ");
  $("flow-note").textContent=detailText(phase);
  $("flow-description").textContent=$("flow-caption").textContent+" · "+detailText(phase);
  $("flow-play").hidden=!phases.length;
  $("flow-play").textContent=playing?say("Ⅱ 一時停止","Ⅱ Pause"):reduced.matches && phase?say("次へ →","Next →"):say("▶ 再生","▶ Play");
  $("flow-steps").replaceChildren(...phases.map((s,i)=>{
    const b=document.createElement("button"); b.type="button"; b.className="step "+s;b.textContent=say(...steps[s]);
    b.setAttribute("aria-pressed",String(i===index)); b.onclick=()=>{stop();index=i;elapsed=duration;render();$("flow-steps").children[i].focus();};return b;
  }));
  receipts();
}
function updateTime(t) {
  for(const item of motionItems) {
    const q=active()?Math.min(1,Math.max(0,(t-item.from)/(item.to-item.from))):.5;
    const p=item.path.getPointAtLength(item.len*q);
    item.chip.setAttribute("transform",`translate(${p.x} ${p.y})`);
    item.chip.style.opacity=active() && (q===0||q===1)?"0":"1";
  }
  if(active()==="assess") return;
  const key=[t>=.5,t>=.85,t>=.89].join("/");
  if(milestone!==key) {milestone=key;$("flow-nodes").replaceChildren();drawAccounts(t);}
}
function stop(){cancelAnimationFrame(raf);playing=false;}
function tick(now){
  elapsed=now-start;
  if(elapsed>=duration) {
    elapsed=0;
    if(++index>=phases.length){stop();index=-1;render();return;}
    start=now;render();
  }
  updateTime(elapsed/duration); raf=requestAnimationFrame(tick);
}
$("flow-play").onclick=()=>{
  if(playing){stop();render();return;}
  if(reduced.matches){index=index+1<phases.length?index+1:-1;elapsed=duration;render();return;}
  if(index<0) index=0;
  if(elapsed>=duration) elapsed=0;
  playing=true;start=performance.now()-elapsed;render();raf=requestAnimationFrame(tick);
};
compact.addEventListener("change",()=>{if(view)render();});
reduced.addEventListener("change",()=>{if(view){stop();index=-1;elapsed=0;render();}});
export function paintFlow(next) {
  view=next;
  const firstLoad=lastKey===undefined;
  const k=JSON.stringify([view.mode,view.asset,view.oracle,view.rows,view.policy]);
  if(k!==lastKey) {
    lastKey=k;stop();index=-1;elapsed=0;
    const grants=view.rows.length?view.rows:view.policy;
    rows=["city-a","foundation-a","city-b"].map(id=>grants.find(r=>r.id===id)).filter(Boolean);
    phases=[];
    if(rows.some(r=>["locked","paid","expired","returned"].includes(r.status))) phases.push("reserve");
    phases.push("assess");
    if(rows.some(r=>r.status==="paid")) phases.push("claim");
    if(rows.some(r=>["expired","returned"].includes(r.status))) phases.push("return");
  } else if(lastLang===currentLanguage()) return;
  lastLang=currentLanguage();
  if(firstLoad && view.rows.length && !document.hidden && !reduced.matches) {
    index=0; playing=true; start=performance.now(); raf=requestAnimationFrame(tick);
  }
  render();
}
