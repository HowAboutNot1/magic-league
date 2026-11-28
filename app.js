/* Magic: the League. All league data lives in data.json. */
const DRAFT = [
  {packs:3,pts:2.5,budget:10},{packs:2,pts:2,budget:12},{packs:1,pts:1.5,budget:14},
  {packs:0,pts:1,budget:16},{packs:0,pts:.5,budget:18},{packs:0,pts:0,budget:20}];
const TIER_PAY = [5,8,10];           // top, middle, bottom third
const WINDOWS = ["Initial upgrade","After week 2","After week 4","After week 6","After week 8"];
const KEY = "mtl-draft-v1";
let D, published, baseText;

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const $ = s => document.querySelector(s);
const P = id => D.players.find(p => p.id === id);
const who = id => `<a class="who" style="--c:${esc(P(id).color)}" href="#players/${id}"><i></i>${esc(P(id).name)}</a>`;
const money = n => (n < 0 ? "−$" : "$") + Math.abs(n).toFixed(2);
const key = (w,a,b) => `${w}-${a}-${b}`;
const day = s => new Date(s+"T12:00:00").toLocaleDateString("en-US",{month:"short",day:"numeric"});
const today = () => { const d=new Date(); return new Date(d - d.getTimezoneOffset()*6e4).toISOString().slice(0,10); };
const currentWeek = () => D.weeks.find(w => w.end >= today()) || D.weeks.at(-1);

/* ---------- scoring ---------- */
function score(a,b,r){
  const s = {[a]:{w:0,l:0,life:0},[b]:{w:0,l:0,life:0}};
  if(r.type==="missed"){ s[a].w=s[a].l=s[b].w=s[b].l=1; }
  else if(r.type==="forfeit"){ const win=r.by===a?b:a; s[win].w=3; s[r.by].l=3; }
  else for(const g of r.games){
    s[g.winner].w++; s[g.winner===a?b:a].l++;
    s[a].life+=g.life[a]; s[b].life+=g.life[b];
  }
  return s;
}
function standings(through=99){
  const t = Object.fromEntries(D.players.map(p=>[p.id,{id:p.id,pts:0,w:0,l:0,life:0,played:0,bonus:0}]));
  D.draft.forEach((id,i)=>{ if(id){t[id].bonus=DRAFT[i].pts; t[id].pts+=DRAFT[i].pts;} });
  for(const wk of D.weeks.filter(w=>w.week<=through)) for(const [a,b] of wk.matches){
    const r=D.results[key(wk.week,a,b)]; if(!r) continue;
    const s=score(a,b,r);
    for(const id of [a,b]){ const x=t[id]; x.w+=s[id].w; x.l+=s[id].l; x.pts+=s[id].w; x.life+=s[id].life; x.played++; }
  }
  const rows=Object.values(t).sort((x,y)=>y.pts-x.pts||y.life-x.life||P(x.id).name.localeCompare(P(y.id).name));
  rows.forEach((x,i)=>{ const q=rows[i-1]; x.rank = q&&q.pts===x.pts&&q.life===x.life ? q.rank : i+1; });
  return rows;
}
const started = () => D.draft.some(Boolean) || Object.keys(D.results).length>0;
const weekDone = n => D.weeks.filter(w=>w.week<=n).every(w=>w.matches.every(([a,b])=>D.results[key(w.week,a,b)]));
function budget(id){
  const awards = WINDOWS.map((_,i)=>{
    if(i===0){ const place=D.draft.indexOf(id); return place<0?null:DRAFT[place].budget; }
    if(!weekDone(i*2)) return null;
    const pos=standings(i*2).findIndex(x=>x.id===id);
    return TIER_PAY[Math.floor(pos*3/D.players.length)];
  });
  const mine=D.purchases.map((x,n)=>({...x,n})).filter(x=>x.player===id);
  const earned=awards.reduce((s,a)=>s+(a||0),0), spent=mine.reduce((s,x)=>s+x.price,0);
  return {awards,mine,earned,spent,left:Math.round((earned-spent)*100)/100};
}
function deckInfo(text){
  const cards=String(text||"").split("\n").map(s=>s.trim()).filter(s=>s&&!s.startsWith("//")).map(s=>{
    const m=s.match(/^(\d+)\s*x?\s+(.+)$/i); return m?{n:+m[1],name:m[2]}:{n:1,name:s}; });
  const total=cards.reduce((s,c)=>s+c.n,0), seen={};
  cards.forEach(c=>seen[c.name.toLowerCase()]={name:c.name,n:(seen[c.name.toLowerCase()]?.n||0)+c.n});
  const basic=/^(snow-covered )?(plains|island|swamp|mountain|forest|wastes)\b/i;
  return {cards,total,dupes:Object.values(seen).filter(c=>c.n>1&&!basic.test(c.name)).map(c=>c.name)};
}

/* ---------- pages ---------- */
const page = (title,intro,body) => `<div class="mat"><div class="wrap"><h1>${title}</h1><p>${intro}</p></div></div><div class="wrap">${body}</div>`;
const tableHTML = (head,rows) => `<div class="scroll"><table><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>`;

function home(){
  const wk=currentWeek(), rows=standings(), live=started();
  const over=today()>D.weeks.at(-1).end;
  const title= over?"Season complete":`Week ${wk.week} pairings`;
  const seats=wk.matches.map(([a,b])=>{
    const r=D.results[key(wk.week,a,b)], s=r&&score(a,b,r);
    const seat=id=>`<a class="seat" href="#players/${id}" style="--c:${esc(P(id).color)}"><b>${esc(P(id).name)}</b>${s?`<span class="score">${s[id].w}</span>`:""}</a>`;
    return `<div class="match">${seat(a)}<span class="vs">vs</span>${seat(b)}</div>`;
  }).join("");
  const body=rows.map(x=>`<tr class="${live&&x.rank===1?"lead":""}"><td class="l">${live?x.rank:"–"}</td><td class="l">${who(x.id)}</td><td class="pts">${x.pts}</td><td>${x.w}–${x.l}</td><td>${x.life}</td><td>${x.played}</td><td>${x.bonus}</td><td>${money(budget(x.id).left)}</td></tr>`).join("");
  return `<div class="mat"><div class="wrap"><h1>${title}</h1><p>${esc(D.league.season)}. Play by ${day(wk.end)}; the window opens ${day(wk.start)}. All three games count.</p><div class="table">${seats}</div></div></div>
  <div class="wrap"><h2>Standings</h2>${tableHTML(`<th class="l">Rank</th><th class="l">Player</th><th>Points</th><th>Games W–L</th><th>Life total</th><th>Matches</th><th>Draft bonus</th><th>Budget left</th>`,body)}
  <p class="note">One point per game won, plus the Draft Day bonus. Ties are broken by total life remaining.${live?"":" The race starts on Draft Day."}</p></div>`;
}
function schedule(){
  const now=currentWeek().week;
  return page("Schedule","Ten weeks, and everyone plays each opponent twice.",`<h2>All matches</h2><div class="grid">${D.weeks.map(w=>`<section class="panel ${w.week===now?"now":""}"><h3>Week ${w.week}</h3><div class="note">${day(w.start)} to ${day(w.end)}</div>${w.matches.map(([a,b])=>{
    const r=D.results[key(w.week,a,b)], s=r&&score(a,b,r);
    return `<div class="row">${who(a)}<span>${s?`${s[a].w}–${s[b].w}${r.type!=="played"?` (${r.type})`:""}`:"vs"}</span>${who(b)}</div>`;}).join("")}</section>`).join("")}</div>`);
}
function players(id){
  if(!id||!P(id)) return page("Players and decks","Pick a player to see their record, matches and deck.",`<h2>The pod</h2><div class="grid">${standings().map(x=>`<div class="panel">${who(x.id)}<div class="note">${x.pts} points, ${x.w}–${x.l} in games</div></div>`).join("")}</div>`);
  const x=standings().find(r=>r.id===id), b=budget(id), d=D.decks[id]||{};
  const matches=D.weeks.flatMap(w=>w.matches.filter(m=>m.includes(id)).map(([a,c])=>{
    const o=a===id?c:a, r=D.results[key(w.week,a,c)], s=r&&score(a,c,r);
    return `<tr><td class="l">Week ${w.week}</td><td class="l">${who(o)}</td><td>${s?`${s[id].w}–${s[o].w}`:"Not played"}</td><td>${s?s[id].life:""}</td></tr>`;})).join("");
  const list=(title,text,check)=>{ const i=deckInfo(text); if(!i.total) return `<section class="panel"><h3>${title}</h3><p class="note">No cards listed yet.</p></section>`;
    return `<section class="panel"><h3>${title}</h3><div>${i.total} cards</div>${check&&i.total!==60?`<div class="bad">A league deck needs exactly 60 cards.</div>`:""}${check&&i.dupes.length?`<div class="bad">Duplicates: ${esc(i.dupes.join(", "))}</div>`:""}<ul class="cards">${i.cards.map(c=>`<li>${c.n} <a href="https://www.tcgplayer.com/search/magic/product?q=${encodeURIComponent(c.name)}" target="_blank" rel="noopener">${esc(c.name)}</a></li>`).join("")}</ul></section>`; };
  return page(esc(P(id).name),`${x.pts} points, ${x.w}–${x.l} in games, ${x.life} total life, ${money(b.left)} left to spend.`,
    `<h2>Matches</h2>${tableHTML(`<th class="l">Week</th><th class="l">Opponent</th><th>Score</th><th>Life</th>`,matches)}<h2>Decks</h2><div class="grid">${list("Current deck",d.current,true)}${list("Draft pool",d.draft,false)}</div>`);
}
function budgets(){
  const all=D.players.map(p=>({p,b:budget(p.id)}));
  const rows=all.map(({p,b})=>`<tr><td class="l">${who(p.id)}</td>${b.awards.map(a=>`<td>${a===null?"–":"$"+a}</td>`).join("")}<td>${money(b.spent)}</td><td class="pts ${b.left<0?"bad":""}">${money(b.left)}</td></tr>`).join("");
  const buys=D.purchases.length?tableHTML(`<th class="l">Player</th><th class="l">Window</th><th class="l">Card</th><th>Price</th>`,D.purchases.map(x=>`<tr><td class="l">${who(x.player)}</td><td class="l">${WINDOWS[x.window]}</td><td class="l">${esc(x.card)}</td><td>${money(x.price)}</td></tr>`).join("")):`<p class="note">No purchases yet. Add them under Enter results.</p>`;
  return page("Upgrade budgets","Prices are TCGplayer Market Price. Unspent money carries over.",`<h2>Balances</h2>${tableHTML(`<th class="l">Player</th>${WINDOWS.map(w=>`<th>${w}</th>`).join("")}<th>Spent</th><th>Left</th>`,rows)}
  <p class="note">The initial amount comes from Draft Day finish. Later amounts appear once every match through that week is entered: top two get $5, middle two $8, bottom two $10. A red balance means overspent.</p><h2>Purchases</h2>${buys}`);
}
function prizes(){
  const pool=D.league.entryFee*D.players.length, rows=standings();
  const paid=D.bounties.reduce((s,x)=>s+x.amount,0);
  const final=[.35,.25,.10].map((f,i)=>`<div class="row"><span>${["1st","2nd","3rd"][i]} place (${f*100}%)</span>${started()?who(rows[i].id):"<span></span>"}<b>${money(pool*f)}</b></div>`).join("");
  return page(`${money(pool)} prize pool`,`${D.players.length} players at $${D.league.entryFee} each.`,`<h2>End of season</h2><div class="panel">${final}</div><p class="note">Names show who would be paid if the season ended today.</p>
  <h2>Weekly prizes and bounties</h2><div class="panel">${D.bounties.map(x=>`<div class="row"><span>Week ${x.week}: ${esc(x.note)}</span>${who(x.player)}<b>${money(x.amount)}</b></div>`).join("")||"No bounties awarded yet."}</div><p>${money(pool*.3-paid)} of ${money(pool*.3)} still to award.</p>
  <h2>Draft Day</h2>${tableHTML(`<th class="l">Place</th><th class="l">Player</th><th>Booster packs</th><th>Bonus points</th><th>Starting budget</th>`,DRAFT.map((d,i)=>`<tr><td class="l">${i+1}</td><td class="l">${D.draft[i]?who(D.draft[i]):"To be played"}</td><td>${d.packs}</td><td>${d.pts}</td><td>$${d.budget}</td></tr>`).join(""))}`);
}
function rules(){
  const s=(t,items)=>`<h2>${t}</h2><ul>${items.map(i=>`<li>${i}</li>`).join("")}</ul>`;
  return page("League rules","Fall 2026. One Draft Day, then a 10-week round robin.",`<div class="rules">
  ${s("Logistics",["Coordinate with your opponent and finish your match inside its one-week window.","Play online via Playgroup or in person.","Entry is $15 to the prize pool, plus the cost of your Draft Day booster packs. Expect about $100 over the season."])}
  ${s("Draft Day",["Build a deck of at least 40 cards, only from drafted cards. Everything else is your sideboard.","Up to 4 copies of a card. Unlimited basic lands.","Standard 1v1, 20 life, best 2 of 3. First mulligan is free.","Ranked by win/loss record. Ties go to a one-game sudden-death playoff."])}
  ${s("League matches",["1v1 Commander Brawl: exactly 60 cards including your commander.","Singleton except basic lands. Bracket 2–3. No tutors, no infinite combos, no proxies.","Your draft pool may serve as a sideboard.","25 life. Commander damage is off.","Play all 3 games, even after someone has won two."])}
  ${s("Scoring",["1 point per game won.","Tiebreaker: total life remaining across all games, negatives included. For example, 20, −5 and 4 total 19.","A match not played in its window counts 1–1.","If a player forfeits, the opponent wins 3–0."])}
  ${s("Upgrades",["Upgrades are optional. Prices are checked against TCGplayer Market Price.","Starting budget is $10 to $20, set by Draft Day finish.","Every two weeks: top third gets $5, middle third $8, bottom third $10."])}
  ${s("Prizes",["1st 35%, 2nd 25%, 3rd 10% of the pool. The other 30% goes to weekly prizes and bounties."])}</div>`);
}

/* ---------- commissioner tools ---------- */
const opts = (list,sel) => list.map(([v,t])=>`<option value="${esc(v)}" ${String(v)===String(sel)?"selected":""}>${esc(t)}</option>`).join("");
const playerOpts = sel => opts(D.players.map(p=>[p.id,p.name]),sel);
let pick=null, deckPlayer=null;
function manage(){
  const matches=D.weeks.flatMap(w=>w.matches.map(([a,b])=>[key(w.week,a,b),`Week ${w.week}: ${P(a).name} vs ${P(b).name}${D.results[key(w.week,a,b)]?" (entered)":""}`]));
  const cw=currentWeek(); pick ||= key(cw.week,...cw.matches[0]); deckPlayer ||= D.players[0].id;
  const [w,a,b]=pick.split("-"), r=D.results[pick];
  const games=[0,1,2].map(i=>{ const g=r?.games?.[i];
    return `<fieldset><legend>Game ${i+1}</legend><div><label for="w${i}">Winner</label><select id="w${i}" name="w${i}"><option value="">Choose</option>${opts([[a,P(a).name],[b,P(b).name]],g?.winner)}</select></div>${[a,b].map((id,j)=>`<div><label for="l${i}${j}">${esc(P(id).name)}’s ending life</label><input id="l${i}${j}" name="l${i}${j}" type="number" step="1" value="${g?g.life[id]:""}"></div>`).join("")}</fieldset>`; }).join("");
  const deck=D.decks[deckPlayer]||{draft:"",current:""};
  return page("Enter results","For the commissioner. Changes stay in this browser until you download data.json and upload it to GitHub.",`
  <h2>Match result</h2><form class="panel" id="f-match"><label for="m">Match</label><select id="m">${opts(matches,pick)}</select>
  <label for="type">How it ended</label><select id="type" name="type">${opts([["played","Played all 3 games"],["missed","Not played in time (1–1)"],[`f:${a}`,`${P(a).name} forfeited`],[`f:${b}`,`${P(b).name} forfeited`]],r?.type==="forfeit"?`f:${r.by}`:r?.type||"played")}</select>
  <div id="games">${games}</div><p><button>Save result</button> ${r?`<button type="button" class="quiet" data-act="clear">Remove result</button>`:""}</p></form>
  <h2>Draft Day finish</h2><form class="panel" id="f-draft"><div class="fields">${DRAFT.map((_,i)=>`<div><label for="d${i}">Place ${i+1}</label><select id="d${i}" name="d${i}"><option value="">Not set</option>${playerOpts(D.draft[i])}</select></div>`).join("")}</div><p><button>Save draft finish</button></p></form>
  <h2>Card purchase</h2><form class="panel" id="f-buy"><div class="fields"><div><label for="bp">Player</label><select id="bp" name="player">${playerOpts()}</select></div><div><label for="bw">Window</label><select id="bw" name="window">${opts(WINDOWS.map((t,i)=>[i,t]),Math.min(4,Math.floor((cw.week-1)/2)))}</select></div><div><label for="bc">Card</label><input id="bc" name="card" required></div><div><label for="bx">Price ($)</label><input id="bx" name="price" type="number" min="0" step="0.01" required></div><button>Add purchase</button></div>
  ${D.purchases.map((x,n)=>`<div class="row"><span>${esc(P(x.player).name)}: ${esc(x.card)}, ${money(x.price)}</span><button type="button" class="quiet" data-act="delbuy" data-n="${n}">Remove</button></div>`).join("")}</form>
  <h2>Weekly prize or bounty</h2><form class="panel" id="f-bounty"><div class="fields"><div><label for="yw">Week</label><select id="yw" name="week">${opts(D.weeks.map(w=>[w.week,w.week]),cw.week)}</select></div><div><label for="yp">Winner</label><select id="yp" name="player">${playerOpts()}</select></div><div><label for="yn">What it was for</label><input id="yn" name="note" required></div><div><label for="ya">Amount ($)</label><input id="ya" name="amount" type="number" min="0" step="0.01" required></div><button>Add prize</button></div>
  ${D.bounties.map((x,n)=>`<div class="row"><span>Week ${x.week}: ${esc(P(x.player).name)}, ${esc(x.note)}, ${money(x.amount)}</span><button type="button" class="quiet" data-act="delbounty" data-n="${n}">Remove</button></div>`).join("")}</form>
  <h2>Deck lists</h2><form class="panel" id="f-deck"><label for="dp">Player</label><select id="dp">${playerOpts(deckPlayer)}</select><p class="note">One card per line, such as “1 Llanowar Elves” or “12 Forest”.</p><div class="grid"><div><label for="cur">Current deck</label><textarea id="cur" name="current">${esc(deck.current)}</textarea></div><div><label for="dr">Draft pool</label><textarea id="dr" name="draft">${esc(deck.draft)}</textarea></div></div><p><button>Save deck lists</button></p></form>`);
}

/* ---------- saving ---------- */
const store = { get(){try{return JSON.parse(localStorage.getItem(KEY))}catch{return null}}, set(v){try{v?localStorage.setItem(KEY,JSON.stringify(v)):localStorage.removeItem(KEY);return true}catch{return false}} };
let stored=true;
function save(){ stored=store.set({base:baseText,data:D}); render(false); }
function banner(){
  const el=$("#banner"), dirty=JSON.stringify(D)!==baseText; el.hidden=!dirty; if(!dirty){el.innerHTML="";return;}
  const d=store.get(), stale=d&&d.base!==baseText;
  el.innerHTML=`<span>${stale?"The published data has changed since you started editing. Discard your changes and re-enter them to avoid overwriting it.":"You have unpublished changes. Only you can see them."}${stored?"":" This browser cannot save them, so download before closing."}</span><button data-act="download">Download data.json</button><button class="quiet" data-act="discard">Discard changes</button>`;
}
function render(scroll=true){
  const [route,arg]=location.hash.slice(1).split("/");
  const pages={home,schedule,players,budgets,prizes,rules,manage}, name=pages[route]?route:"home";
  $("#app").innerHTML=pages[name](arg);
  document.querySelectorAll("nav a").forEach(a=>a.hash==="#"+name?a.setAttribute("aria-current","page"):a.removeAttribute("aria-current"));
  if(name==="manage") toggleGames();
  banner(); if(scroll) window.scrollTo(0,0);
}
function toggleGames(){ const on=$("#type").value==="played"; $("#games").hidden=!on; }
document.addEventListener("change",e=>{
  if(e.target.id==="m"){pick=e.target.value;render(false);}
  if(e.target.id==="dp"){deckPlayer=e.target.value;render(false);}
  if(e.target.id==="type")toggleGames();
});
document.addEventListener("submit",e=>{
  e.preventDefault(); const f=Object.fromEntries(new FormData(e.target)), id=e.target.id;
  if(id==="f-match"){
    const [,a,b]=pick.split("-"), t=f.type;
    if(t==="missed") D.results[pick]={type:"missed"};
    else if(t.startsWith("f:")) D.results[pick]={type:"forfeit",by:t.slice(2)};
    else{
      const games=[];
      for(let i=0;i<3;i++){
        const win=f[`w${i}`], x=f[`l${i}0`], y=f[`l${i}1`];
        if(!win||x===""||y==="") return alert(`Game ${i+1} needs a winner and both life totals.`);
        const life={[a]:+x,[b]:+y};
        if(life[win]<life[win===a?b:a] && !confirm(`In game ${i+1} the winner has less life. Save anyway?`)) return;
        games.push({winner:win,life});
      }
      D.results[pick]={type:"played",games};
    }
  }
  if(id==="f-draft"){
    const order=DRAFT.map((_,i)=>f[`d${i}`]||null), set=order.filter(Boolean);
    if(new Set(set).size!==set.length) return alert("A player is listed in two places. Give each player one place.");
    D.draft=order;
  }
  if(id==="f-buy") D.purchases.push({player:f.player,window:+f.window,card:f.card.trim(),price:+f.price});
  if(id==="f-bounty") D.bounties.push({week:+f.week,player:f.player,note:f.note.trim(),amount:+f.amount});
  if(id==="f-deck") D.decks[deckPlayer]={current:f.current,draft:f.draft};
  save();
});
document.addEventListener("click",e=>{
  const t=e.target.closest("[data-act]"); if(!t) return; const act=t.dataset.act;
  if(act==="clear"&&confirm("Remove this result?")){delete D.results[pick];save();}
  if(act==="delbuy"){D.purchases.splice(+t.dataset.n,1);save();}
  if(act==="delbounty"){D.bounties.splice(+t.dataset.n,1);save();}
  if(act==="discard"&&confirm("Discard all unpublished changes?")){store.set(null);D=JSON.parse(published);render(false);}
  if(act==="download"){
    const a=document.createElement("a");
    a.href=URL.createObjectURL(new Blob([JSON.stringify(D,null,1)],{type:"application/json"}));
    a.download="data.json"; a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  }
});
window.addEventListener("hashchange",()=>render());
(async()=>{
  try{
    const data=window.LEAGUE_DATA || await (await fetch("data.json",{cache:"no-store"})).json();
    baseText=published=JSON.stringify(data); D=JSON.parse(published);
    const d=store.get(); if(d){ if(JSON.stringify(d.data)===baseText) store.set(null); else D=d.data; }
    render();
  }catch(err){ console.error(err); $("#app").innerHTML=`<p class="wrap">The league data could not load. Check that data.json sits next to index.html and is valid. Opening the file straight from your computer will not work; view it on GitHub Pages.</p>`; }
})();
