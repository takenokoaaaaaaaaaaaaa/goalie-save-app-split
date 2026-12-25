"use strict";
/* ================= データ ================= */
const STORAGE_KEY = "goalie-shots-v1";
const SITUATIONS = ["セット","速攻","マンダウン","クリース際","まくり","その他"];
let shots = load();
let form = { result:null, pos:null, course:null, situation:null };
let editingId = null;
let heatMode = "pct";

function load(){
  try {
    const data = JSON.parse(localStorage.getItem(STORAGE_KEY)) || [];
    // 旧タグ名を移行（マン少→マンダウン、リバウンド→その他）
    data.forEach(s=>{
      if (s.situation === "マン少") s.situation = "マンダウン";
      if (s.situation === "リバウンド") s.situation = "その他";
    });
    return data;
  } catch(e){ return []; }
}
function persist(){ localStorage.setItem(STORAGE_KEY, JSON.stringify(shots)); }
function uid(){ return Date.now().toString(36) + Math.random().toString(36).slice(2,7); }

/* ================= 図の描画 ================= */
// フィールド図: viewBox 0 0 100 80、ゴールは下寄り (50,58)、下側がゴール裏（裏）
function fieldSVG(marker){
  let dots = "";
  if (marker) dots = `<circle cx="${marker.x*100}" cy="${marker.y*80}" r="2.6" fill="#ffc94d" stroke="#111" stroke-width="0.7"/>`;
  return `<svg viewBox="0 0 100 80" xmlns="http://www.w3.org/2000/svg">
    <rect x="0" y="0" width="100" height="80" fill="#1e4630"/>
    <rect x="14" y="4" width="72" height="72" fill="none" stroke="#cfe8d4" stroke-width="0.7" opacity="0.8"/>
    <line x1="14" y1="26" x2="86" y2="26" stroke="#cfe8d4" stroke-width="0.5" opacity="0.55"/>
    <circle cx="50" cy="58" r="9" fill="none" stroke="#ffffff" stroke-width="0.8"/>
    <rect x="46.5" y="56.2" width="7" height="3.6" fill="none" stroke="#ff5a5a" stroke-width="1"/>
    <text x="50" y="71" text-anchor="middle" font-size="3.6" fill="#cfe8d4">裏</text>
    ${dots}
  </svg>`;
}
// ゴール正面図: viewBox 0 0 100 100
function goalSVG(marker){
  let net = "";
  for (let i=1;i<6;i++){
    net += `<line x1="${i*100/6}" y1="0" x2="${i*100/6}" y2="100" stroke="#3d5a46" stroke-width="0.5"/>`;
    net += `<line x1="0" y1="${i*100/6}" x2="100" y2="${i*100/6}" stroke="#3d5a46" stroke-width="0.5"/>`;
  }
  let dot = "";
  if (marker) dot = `<circle cx="${marker.x*100}" cy="${marker.y*100}" r="3.2" fill="#ffc94d" stroke="#111" stroke-width="0.8"/>`;
  return `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
    <rect x="0" y="0" width="100" height="100" fill="#12241a"/>
    ${net}
    <rect x="2" y="2" width="96" height="96" fill="none" stroke="#ff8c42" stroke-width="2.4"/>
    <line x1="33.3" y1="0" x2="33.3" y2="100" stroke="#ffffff" stroke-width="0.4" stroke-dasharray="2 2" opacity="0.5"/>
    <line x1="66.6" y1="0" x2="66.6" y2="100" stroke="#ffffff" stroke-width="0.4" stroke-dasharray="2 2" opacity="0.5"/>
    <line x1="0" y1="33.3" x2="100" y2="33.3" stroke="#ffffff" stroke-width="0.4" stroke-dasharray="2 2" opacity="0.5"/>
    <line x1="0" y1="66.6" x2="100" y2="66.6" stroke="#ffffff" stroke-width="0.4" stroke-dasharray="2 2" opacity="0.5"/>
    ${dot}
  </svg>`;
}
function posMapSVG(){
  let dots = shots.map(s=>{
    const c = s.result==="save" ? "#37d67a" : "#ff5a5a";
    return `<circle cx="${s.pos.x*100}" cy="${s.pos.y*80}" r="1.9" fill="${c}" fill-opacity="0.85" stroke="#0d1512" stroke-width="0.4"/>`;
  }).join("");
  return `<svg viewBox="0 0 100 80" xmlns="http://www.w3.org/2000/svg">
    <rect x="0" y="0" width="100" height="80" fill="#1e4630"/>
    <rect x="14" y="4" width="72" height="72" fill="none" stroke="#cfe8d4" stroke-width="0.7" opacity="0.8"/>
    <circle cx="50" cy="58" r="9" fill="none" stroke="#ffffff" stroke-width="0.8"/>
    <rect x="46.5" y="56.2" width="7" height="3.6" fill="none" stroke="#ff5a5a" stroke-width="1"/>
    <text x="50" y="71" text-anchor="middle" font-size="3.6" fill="#cfe8d4">裏</text>
    ${dots}
  </svg>`;
}

/* ================= ラベル付け ================= */
function courseName(c){
  const col = c.x < 1/3 ? "左" : (c.x < 2/3 ? "中" : "右");
  const row = c.y < 1/3 ? "上" : (c.y < 2/3 ? "中" : "下");
  return (row==="中" && col==="中") ? "真ん中" : row+col;
}
function zoneName(p){
  // ゴールより下（裏側）は「裏」
  if (p.y > 58/80 + 0.06) return "裏";
  // ゴール (0.5, 58/80) からの距離で近・中・遠、左右で分ける
  const dx = p.x - 0.5, dy = (58/80) - p.y;
  const d = Math.sqrt(dx*dx + dy*dy);
  const dist = d < 0.16 ? "近距離" : (d < 0.34 ? "中距離" : "遠距離");
  const side = p.x < 0.38 ? "左" : (p.x > 0.62 ? "右" : "正面");
  return dist + "・" + side;
}

/* ================= 記録フォーム ================= */
function setResult(r){
  form.result = r;
  document.getElementById("btnSave").className = r==="save" ? "sel-save" : "";
  document.getElementById("btnGoal").className = r==="goal" ? "sel-goal" : "";
  validate();
}
function renderDiagrams(){
  document.getElementById("fieldDiagram").innerHTML = fieldSVG(form.pos);
  document.getElementById("goalDiagram").innerHTML = goalSVG(form.course);
  document.getElementById("posLabel").textContent = form.pos ? "位置: " + zoneName(form.pos) : "";
  document.getElementById("courseLabel").textContent = form.course ? "コース: " + courseName(form.course) : "";
}
function tapPoint(ev, el){
  const rect = el.getBoundingClientRect();
  const x = (ev.clientX - rect.left) / rect.width;
  const y = (ev.clientY - rect.top) / rect.height;
  return { x: Math.min(1, Math.max(0, x)), y: Math.min(1, Math.max(0, y)) };
}
document.getElementById("fieldDiagram").addEventListener("click", ev=>{
  form.pos = tapPoint(ev, ev.currentTarget); renderDiagrams(); validate();
});
document.getElementById("goalDiagram").addEventListener("click", ev=>{
  form.course = tapPoint(ev, ev.currentTarget); renderDiagrams(); validate();
});
function renderChips(){
  document.getElementById("situationChips").innerHTML = SITUATIONS.map(s=>
    `<button class="${form.situation===s?'sel':''}" onclick="setSituation('${s}')">${s}</button>`).join("");
}
function setSituation(s){ form.situation = s; renderChips(); validate(); }
function validate(){
  const ok = form.result && form.pos && form.course && form.situation;
  document.getElementById("saveBtn").disabled = !ok;
}
function saveShot(){
  const date = document.getElementById("dateInput").value || new Date().toISOString().slice(0,10);
  const match = document.getElementById("matchInput").value.trim() || "（名称なし）";
  const rec = { id: editingId || uid(), date, match,
    result: form.result, pos: form.pos, course: form.course, situation: form.situation };
  if (editingId){
    shots = shots.map(s => s.id===editingId ? rec : s);
  } else {
    shots.push(rec);
  }
  persist();
  editingId = null;
  form = { result:null, pos:null, course:null, situation:null };
  document.getElementById("btnSave").className = "";
  document.getElementById("btnGoal").className = "";
  document.getElementById("editHint").textContent = "";
  renderDiagrams(); renderChips(); validate();
  renderAnalysis(); renderHistory();
}
function editShot(id){
  const s = shots.find(x=>x.id===id); if(!s) return;
  editingId = id;
  form = { result:s.result, pos:{...s.pos}, course:{...s.course}, situation:s.situation };
  document.getElementById("dateInput").value = s.date;
  document.getElementById("matchInput").value = s.match;
  setResult(s.result);
  document.getElementById("editHint").textContent = "編集中：内容を直して「記録する」で上書きされます";
  renderDiagrams(); renderChips(); validate();
  showTab("record");
  window.scrollTo({top:0, behavior:"smooth"});
}
function deleteShot(id){
  if(!confirm("この記録を削除しますか？")) return;
  shots = shots.filter(s=>s.id!==id);
  persist(); renderAnalysis(); renderHistory();
}

/* ================= 分析 ================= */
function pct(saves, total){ return total ? Math.round(saves/total*100) : null; }
function heatColor(p){
  if (p===null) return "#223128";
  // 0% = 赤, 50% = 黄, 100% = 緑
  const hue = Math.round(p * 1.3);
  return `hsl(${hue}, 55%, 30%)`;
}
function setHeatMode(m){
  heatMode = m;
  document.getElementById("heatPctBtn").className = m==="pct" ? "sel" : "";
  document.getElementById("heatGoalBtn").className = m==="goals" ? "sel" : "";
  renderAnalysis();
}
function breakdownTable(keyFn, order){
  const groups = {};
  shots.forEach(s=>{
    const k = keyFn(s);
    groups[k] = groups[k] || {shots:0, saves:0, goals:0};
    groups[k].shots++;
    if (s.result==="save") groups[k].saves++; else groups[k].goals++;
  });
  const keys = order ? order.filter(k=>groups[k]) : Object.keys(groups);
  if (!keys.length) return `<div class="empty">まだ記録がありません</div>`;
  let html = `<table><tr><th></th><th>本数</th><th>失点</th><th>セーブ率</th><th></th></tr>`;
  keys.forEach(k=>{
    const g = groups[k], p = pct(g.saves, g.shots);
    html += `<tr><td>${k}</td><td>${g.shots}</td><td>${g.goals}</td><td><b>${p}%</b></td>
      <td><div class="bar-wrap"><div class="bar" style="width:${p}%"></div></div></td></tr>`;
  });
  return html + "</table>";
}
function renderAnalysis(){
  const total = shots.length;
  const saves = shots.filter(s=>s.result==="save").length;
  const goals = total - saves;
  document.getElementById("stShots").textContent = total;
  document.getElementById("stSaves").textContent = saves;
  document.getElementById("stGoals").textContent = goals;
  const p = pct(saves, total);
  document.getElementById("stPct").textContent = p===null ? "-" : p + "%";

  // ヒートマップ 3x3（上段左→右、中段、下段）
  let heat = "";
  const cells = [];
  for (let r=0;r<3;r++) for (let c=0;c<3;c++){
    const inCell = shots.filter(s =>
      Math.min(2, Math.floor(s.course.x*3))===c &&
      Math.min(2, Math.floor(s.course.y*3))===r);
    const sv = inCell.filter(s=>s.result==="save").length;
    const gl = inCell.length - sv;
    const cp = pct(sv, inCell.length);
    cells.push({r, c, total:inCell.length, saves:sv, goals:gl, pct:cp,
      name: courseName({x:(c+0.5)/3, y:(r+0.5)/3})});
    const main = heatMode==="pct" ? (cp===null ? "-" : cp+"%") : gl;
    heat += `<div class="cell" style="background:${heatColor(cp)}">
      <div class="pct">${main}</div>
      <div class="cnt">${inCell.length}本 / 失点${gl}</div></div>`;
  }
  document.getElementById("heatmap").innerHTML = heat;
  document.getElementById("posMap").innerHTML = posMapSVG();
  document.getElementById("situationTable").innerHTML =
    breakdownTable(s=>s.situation, SITUATIONS);
  document.getElementById("zoneTable").innerHTML =
    breakdownTable(s=>zoneName(s.pos),
      ["近距離・左","近距離・正面","近距離・右","中距離・左","中距離・正面","中距離・右","遠距離・左","遠距離・正面","遠距離・右","裏"]);

  // 試合ごとの推移（日付＋試合名）
  const byMatch = {};
  shots.forEach(s=>{
    const k = s.date + " " + s.match;
    byMatch[k] = byMatch[k] || {shots:0, saves:0, goals:0};
    byMatch[k].shots++;
    if (s.result==="save") byMatch[k].saves++; else byMatch[k].goals++;
  });
  document.getElementById("trendTable").innerHTML =
    breakdownTable(s=>s.date + " " + s.match, Object.keys(byMatch).sort());

  // 弱点メモ
  const memo = [];
  const weakCells = cells.filter(c=>c.total>=3 && c.pct!==null)
                         .sort((a,b)=>a.pct-b.pct);
  if (weakCells.length)
    memo.push(`一番弱いコースは<b>${weakCells[0].name}</b>（セーブ率${weakCells[0].pct}%・${weakCells[0].total}本中${weakCells[0].goals}失点）。`);
  const sitGroups = {};
  shots.forEach(s=>{
    sitGroups[s.situation] = sitGroups[s.situation] || {shots:0, saves:0};
    sitGroups[s.situation].shots++;
    if (s.result==="save") sitGroups[s.situation].saves++;
  });
  const weakSit = Object.entries(sitGroups)
    .filter(([,g])=>g.shots>=3)
    .map(([k,g])=>({k, p:pct(g.saves,g.shots), n:g.shots}))
    .sort((a,b)=>a.p-b.p);
  if (weakSit.length)
    memo.push(`状況では<b>${weakSit[0].k}</b>が一番苦手（セーブ率${weakSit[0].p}%・${weakSit[0].n}本）。`);
  if (total>0 && total<10)
    memo.push(`まだ${total}本。10本を超えると傾向が見えやすくなります。`);
  document.getElementById("weakMemo").innerHTML =
    memo.length ? memo.join("<br>") : "記録がたまると、ここに弱点の傾向が出ます。";
}

/* ================= 履歴 ================= */
function renderHistory(){
  const el = document.getElementById("historyList");
  if (!shots.length){
    el.innerHTML = `<div class="card"><div class="empty">まだ記録がありません。<br>「記録」タブから1本目を入れてみましょう。</div></div>`;
    return;
  }
  const groups = {};
  [...shots].sort((a,b)=>b.date.localeCompare(a.date)).forEach(s=>{
    const k = s.date + " " + s.match;
    (groups[k] = groups[k] || []).push(s);
  });
  el.innerHTML = Object.entries(groups).map(([k, list])=>{
    const sv = list.filter(s=>s.result==="save").length;
    const p = pct(sv, list.length);
    const rows = list.map(s=>`
      <div class="shot">
        <span class="badge ${s.result}">${s.result==="save"?"セーブ":"失点"}</span>
        <span class="meta">${s.situation} / ${zoneName(s.pos)} / ${courseName(s.course)}コース</span>
        <button onclick="editShot('${s.id}')">編集</button>
        <button onclick="deleteShot('${s.id}')">削除</button>
      </div>`).join("");
    return `<div class="match-group"><h3>${k}（${list.length}本・セーブ率${p}%）</h3>${rows}</div>`;
  }).join("");
}

/* ================= タブ ================= */
function showTab(name){
  ["record","analysis","history"].forEach(t=>{
    document.getElementById("sec-"+t).classList.toggle("active", t===name);
    document.getElementById("tab-"+t).classList.toggle("active", t===name);
  });
  if (name==="analysis") renderAnalysis();
  if (name==="history") renderHistory();
}

/* ================= 初期化 ================= */
document.getElementById("dateInput").value = new Date().toISOString().slice(0,10);
renderDiagrams();
renderChips();
renderAnalysis();
renderHistory();
