/* Magic: the League. All league data lives in data.json. */
const DRAFT = [
  {packs:3,pts:2.5,budget:10},{packs:2,pts:2,budget:12},{packs:1,pts:1.5,budget:14},
  {packs:0,pts:1,budget:16},{packs:0,pts:.5,budget:18},{packs:0,pts:0,budget:20}];
const TIER_PAY = [5,8,10];           // top, middle, bottom third
const WINDOWS = ["Initial upgrade","After week 2","After week 4","After week 6","After week 8"];
let D, records = [], published = "[]", busy = false, stored = true;
const DRAFT_KEY = "mtl-unpublished-v3";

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
  else if(r.type==="summary") for(const [id,o] of [[a,b],[b,a]]){ s[id]={w:r.wins[id],l:r.wins[o],life:r.life[id]}; }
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
function parseDeck(text){
  const out=[];
  for(let line of String(text||"").split("\n")){
    line=line.trim(); if(!line||line.startsWith("//")) continue;
    if(/^(sideboard|maybeboard|considering)\b/i.test(line)) break;
    if(/^(deck|commander|mainboard)s?:?$/i.test(line)) continue;
    const foil=/\*F\*/i.test(line), etched=/\*E\*/i.test(line);
    line=line.replace(/\s*\*[A-Z]\*/gi,"").trim();
    let n=1; const q=line.match(/^(\d+)\s*x?\s+(.+)$/i); if(q){n=+q[1];line=q[2];}
    const m=line.match(/^(.*?)\s+\(([A-Za-z0-9]{2,6})\)(?:\s+(\S+))?$/);
    out.push({n,name:(m?m[1]:line).trim(),set:m?.[2]?.toLowerCase(),cn:m?.[3],foil,etched});
  }
  return out;
}
const isBasic = n => /^(snow-covered )?(plains|island|swamp|mountain|forest|wastes)$/i.test(n);
const front = n => String(n).toLowerCase().split(/\s+\/{1,2}\s+/)[0];
const cents = n => Math.round(n*100)/100;
function addedValue(cards,before){
  const have={}; before.forEach(c=>{const k=front(c.name); have[k]=(have[k]||0)+c.n;});
  return cents(cards.reduce((sum,c)=>{const k=front(c.name), old=Math.min(c.n,have[k]||0); have[k]=(have[k]||0)-old; return sum+(c.n-old)*(c.price||0);},0));
}
function snapshots(id){
  const list=records.filter(r=>r.key.startsWith(`deck:${id}:`)).map(r=>({week:+r.key.split(":")[2],...r.value})).sort((a,b)=>a.week-b.week);
  const pool=parseDeck(D.pools[id]);
  return list.map((s,i)=>{const before=i?list[i-1].cards:pool.length?pool:null; return {...s,added:before?addedValue(s.cards,before):null};});
}
const latest = id => snapshots(id).at(-1);
const weekName = n => n===0 ? "Before week 1" : `Week ${n}`;

/* ---------- card images (Scryfall) ---------- */
let setCards=[];
const credit = c => `${esc(c.name)}, art by ${esc(c.artist)}. ™ & © Wizards of the Coast. Image via Scryfall.`;
async function loadSetCards(){
  const key="mtl-set-"+D.league.set.code;
  try{ const c=JSON.parse(localStorage.getItem(key)); if(c&&Date.now()-c.t<864e5){setCards=c.cards;repaint();return;} }catch{}
  try{
    const q=encodeURIComponent(`set:${D.league.set.code} t:legendary t:creature`);
    const res=await fetch(`https://api.scryfall.com/cards/search?order=edhrec&q=${q}`); if(!res.ok) return;
    setCards=(await res.json()).data.map(c=>({name:c.name,artist:c.artist||c.card_faces?.[0]?.artist,link:c.scryfall_uri,...pickImg(c)})).filter(c=>c.art&&c.card).slice(0,12);
    try{localStorage.setItem(key,JSON.stringify({t:Date.now(),cards:setCards}))}catch{}
    repaint();
  }catch(e){console.warn("Card images unavailable",e)}
}
function repaint(){ if(!["report","mydeck","manage"].includes(location.hash.slice(1))) render(false); }
function pickImg(c){ const u=c.image_uris||c.card_faces?.[0]?.image_uris; return {art:u?.art_crop,card:u?.normal}; }
function heroArt(){
  const c=setCards.length&&setCards[(currentWeek().week-1)%setCards.length];
  return c?`<figure class="glass"><img src="${esc(c.art)}" alt="Card art for ${esc(c.name)}"><figcaption>${credit(c)}</figcaption></figure>`:`<div class="eclipse" aria-hidden="true"></div>`;
}
const gallery = () => setCards.length ? `<h2>From ${esc(D.league.set.name)}</h2><div class="gallery">${setCards.slice(0,5).map(c=>`<a href="${esc(c.link)}" target="_blank" rel="noopener"><img src="${esc(c.card)}" alt="${esc(c.name)}" loading="lazy"></a>`).join("")}</div>` : "";

/* ---------- pages ---------- */
const page = (title,intro,body) => `<div class="mat"><div class="wrap"><h1>${title}</h1><p>${intro}</p></div></div><div class="wrap">${body}</div>`;
const tableHTML = (head,rows) => `<div class="scroll"><table><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>`;
const longDay = s => new Date(s+"T12:00:00").toLocaleDateString("en-US",{weekday:"long",month:"long",day:"numeric"});

function home(){
  const wk=currentWeek(), rows=standings(), live=started(), t=today(), L=D.league;
  const preDraft=t<=L.draftDate&&!D.draft.some(Boolean), over=t>D.weeks.at(-1).end;
  const title=preDraft?(t===L.draftDate?"Draft Day is today":"Draft Day is "+longDay(L.draftDate).replace(/^\w+, /,"")):over?"Season complete":`Week ${wk.week} pairings`;
  const intro=preDraft?`${esc(L.season)} opens with a ${esc(L.set.name)} draft on ${longDay(L.draftDate)}.`:`${esc(L.season)}, ${esc(L.set.name)}. Play by ${day(wk.end)}; the window opens ${day(wk.start)}.`;
  const seats=wk.matches.map(([a,b])=>{
    const r=D.results[key(wk.week,a,b)], s=r&&score(a,b,r);
    const seat=id=>{ const d=latest(id); return `<a class="seat" href="#players/${id}" style="--c:${esc(P(id).color)}">${d?.art?`<img src="${esc(d.art)}" alt="" title="${esc(d.commander)}, art by ${esc(d.artist)}. © Wizards of the Coast">`:""}<b>${esc(P(id).name)}</b>${s?`<span class="score">${s[id].w}</span>`:""}${d?.art?`<small>${esc(d.commander)}<br>Art: ${esc(d.artist)}, © Wizards</small>`:""}</a>`; };
    return `<div class="match">${seat(a)}<span class="vs">vs</span>${seat(b)}</div>`;
  }).join("");
  const body=rows.map(x=>`<tr class="${live&&x.rank===1?"lead":""}"><td class="l">${live?x.rank:"–"}</td><td class="l">${who(x.id)}</td><td class="pts">${x.pts}</td><td>${x.w}–${x.l}</td><td>${x.life}</td><td>${x.played}</td><td>${x.bonus}</td><td>${money(budget(x.id).left)}</td></tr>`).join("");
  return `<div class="mat"><div class="wrap"><div class="hero"><div><h1>${title}</h1><p>${intro}</p><p class="actions"><a class="btn gold" href="#players">See the decks</a><a class="btn ghost" href="#schedule">Full schedule</a></p></div>${heroArt()}</div>
  ${preDraft?"<h2>Week 1 pairings</h2>":""}<div class="table">${seats}</div></div></div>
  <div class="wrap"><h2>Standings</h2>${tableHTML(`<th class="l">Rank</th><th class="l">Player</th><th>Points</th><th>Games W–L</th><th>Life total</th><th>Matches</th><th>Draft bonus</th><th>Budget left</th>`,body)}
  <p class="note">One point per game won, plus the Draft Day bonus. Ties are broken by total life remaining.</p>${gallery()}</div>`;
}
function schedule(){
  const now=currentWeek().week;
  return page("Schedule","Ten match weeks, with everyone playing each opponent twice. A one-week break follows weeks 2, 4, 6 and 8.",`<h2>All matches</h2><div class="grid">${D.weeks.map(w=>`<section class="panel ${w.week===now?"now":""}"><h3>Week ${w.week}</h3><div class="note">${day(w.start)} to ${day(w.end)}</div>${w.matches.map(([a,b])=>{
    const r=D.results[key(w.week,a,b)], s=r&&score(a,b,r);
    return `<div class="row">${who(a)}<span>${s?`${s[a].w}–${s[b].w}${["missed","forfeit"].includes(r.type)?` (${r.type})`:""}`:"vs"}</span>${who(b)}</div>`;}).join("")}</section>`).join("")}</div>`);
}

function players(id){
  if(!id||!P(id)){
    const rows=D.players.map(p=>({p,d:latest(p.id)})).sort((a,b)=>(b.d?.value??-1)-(a.d?.value??-1)).map(({p,d})=>`<tr><td class="l">${who(p.id)}</td><td class="l">${d?esc(d.commander)||"Not named":"No deck yet"}</td><td class="pts">${d?money(d.value):"–"}</td><td>${d&&d.added!==null?money(d.added):"–"}</td><td class="l">${d?`<a href="${esc(d.url)}" target="_blank" rel="noopener">Open on Moxfield</a>`:""}</td></tr>`).join("");
    return page("Players and decks","See everyone’s deck and what it’s worth.",`<h2>The pod</h2>${tableHTML(`<th class="l">Player</th><th class="l">Commander</th><th>Deck value</th><th>Latest cards added</th><th class="l">Deck link</th>`,rows)}`);
  }
  const x=standings().find(r=>r.id===id), b=budget(id), snaps=snapshots(id), d=snaps.at(-1), pool=parseDeck(D.pools[id]);
  const matches=D.weeks.flatMap(w=>w.matches.filter(m=>m.includes(id)).map(([a,c])=>{
    const o=a===id?c:a, r=D.results[key(w.week,a,c)], s=r&&score(a,c,r);
    return `<tr><td class="l">Week ${w.week}</td><td class="l">${who(o)}</td><td>${s?`${s[id].w}–${s[o].w}`:"Not played"}</td><td>${s?s[id].life:""}</td></tr>`;})).join("");
  const cardList=cards=>`<ul class="cards">${cards.map(c=>`<li>${c.n} <a href="https://scryfall.com/search?q=${encodeURIComponent(`!"${c.name}"`)}" target="_blank" rel="noopener">${esc(c.name)}</a>${c.price===undefined?"":` <span class="note">${c.price===null?"no price":money(c.price)}</span>`}</li>`).join("")}</ul>`;
  let deck=`<p class="note">No deck linked yet.</p>`;
  if(d){
    const total=d.cards.reduce((s,c)=>s+c.n,0), dup=d.cards.filter(c=>c.n>1&&!isBasic(c.name)).map(c=>c.name), missing=d.cards.filter(c=>c.price===null).length;
    const history=snaps.map((s,i)=>`<tr><td class="l">${weekName(s.week)}</td><td class="pts">${money(s.value)}</td><td>${i?money(s.value-snaps[i-1].value):"–"}</td><td>${s.added===null?"–":money(s.added)}</td><td>${s.moxValue===null?"–":money(s.moxValue)}</td></tr>`).join("");
    deck=`<div class="deckhead">${d.art?`<figure class="glass"><img src="${esc(d.art)}" alt="Card art for ${esc(d.commander)}"><figcaption>${credit({name:d.commander,artist:d.artist})}</figcaption></figure>`:""}<div class="panel"><div class="note">Current deck value</div><div class="big">${money(d.value)}</div><div>${esc(d.commander)}</div><p><a class="btn" href="${esc(d.url)}" target="_blank" rel="noopener">Open on Moxfield</a></p></div></div>
    <h3>Value by week</h3>${tableHTML(`<th class="l">Saved</th><th>Deck value</th><th>Change in value</th><th>Cards added</th><th>Moxfield total</th>`,history)}
    <p class="note">Deck value is an estimate using TCGplayer Market Price from Scryfall on the day it was saved. Budgets use the Lightly Played price instead. Change in value includes price swings and removed cards. Cards added counts only cards new since the last saved week. Moxfield total is the figure shown on Moxfield when it was entered.</p>
    <section class="panel"><h3>Card list</h3><div>${total} cards</div>${total!==60?`<div class="bad">A league deck needs exactly 60 cards.</div>`:""}${dup.length?`<div class="bad">Duplicates: ${esc(dup.join(", "))}</div>`:""}${missing?`<div class="note">${missing} without a price, counted as $0.</div>`:""}${cardList(d.cards)}</section>`;
  }
  return page(esc(P(id).name),`${x.pts} points, ${x.w}–${x.l} in games, ${x.life} total life, ${money(b.left)} left to spend.`,
    `<h2>Deck</h2>${deck}${pool.length?`<section class="panel"><h3>Draft pool</h3>${cardList(pool)}</section>`:""}<h2>Matches</h2>${tableHTML(`<th class="l">Week</th><th class="l">Opponent</th><th>Score</th><th>Life</th>`,matches)}`);
}
function budgets(){
  const rows=D.players.map(p=>{const b=budget(p.id);return `<tr><td class="l">${who(p.id)}</td>${b.awards.map(a=>`<td>${a===null?"–":"$"+a}</td>`).join("")}<td>${money(b.spent)}</td><td class="pts ${b.left<0?"bad":""}">${money(b.left)}</td></tr>`}).join("");
  const buys=D.purchases.length?tableHTML(`<th class="l">Player</th><th class="l">Window</th><th class="l">Card</th><th>Price</th>`,D.purchases.map(x=>`<tr><td class="l">${who(x.player)}</td><td class="l">${WINDOWS[x.window]}</td><td class="l">${esc(x.card)}</td><td>${money(x.price)}</td></tr>`).join("")):`<p class="note">No purchases recorded yet.</p>`;
  return page("Upgrade budgets","Cards are charged at the TCGplayer Lightly Played price, without shipping or tax. Unspent money carries over.",`<h2>Balances</h2>${tableHTML(`<th class="l">Player</th>${WINDOWS.map(w=>`<th>${w}</th>`).join("")}<th>Spent</th><th>Left</th>`,rows)}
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
  ${s("Draft Day",["Build a deck of at least 40 cards, only from drafted cards. Everything else is your sideboard.","Up to 4 copies of a card. Unlimited basic lands.","Standard 1v1, 20 life, best 2 of 3. First mulligan is free.","Everyone plays everyone once.","Ranked by win/loss record. Ties go to a one-game sudden-death playoff."])}
  ${s("League matches",["1v1 Commander Brawl: exactly 60 cards including your commander.","Singleton except basic lands. Bracket 2–3. No infinite combos. No tutors, except that land searches are allowed.","Your draft pool may serve as a sideboard, and you may swap cards between games.","25 life. Commander damage is off.","Play all 3 games, even after someone has won two."])}
  ${s("Scoring",["1 point per game won.","Tiebreaker: total life remaining across all games, negatives included. For example, 20, −5 and 4 total 19.","A match not played in its window counts 1–1.","If a player forfeits, the opponent wins 3–0."])}
  ${s("Upgrades",["Upgrades are optional. Every added card is charged at the TCGplayer Lightly Played price, whether you buy it or already own it. Shipping and tax do not count.","Prize pack cards may join your pool if you choose, charged to your improvement budget at the same price.","Unused budget carries over.","A one-week break follows each bi-weekly budget (after weeks 2, 4, 6 and 8) so cards can ship.","Send the commissioner your improvement list. Once a card is bought and listed, you may use it online on Playgroup or as a proxy until it arrives. No other proxies.","Starting budget is $10 to $20, set by Draft Day finish.","Every two weeks: top third gets $5, middle third $8, bottom third $10."])}
  ${s("Prizes",["1st 35%, 2nd 25%, 3rd 10% of the pool. The other 30% goes to weekly prizes and bounties."])}</div>`);
}


/* ---------- forms ---------- */
const opts = (list,sel) => list.map(([v,t])=>`<option value="${esc(v)}" ${String(v)===String(sel)?"selected":""}>${esc(t)}</option>`).join("");
const playerOpts = sel => opts(D.players.map(p=>[p.id,p.name]),sel);
let pick=null, deckFor=null, deckWeek=null;
const submit = text => `<p><button>${text}</button></p>`;
const entryNote = "For the commissioner. Entries stay in this browser until you download data.json and upload it to GitHub.";

function report(){
  const open=D.weeks.flatMap(w=>w.matches.filter(([a,b])=>!D.results[key(w.week,a,b)]).map(([a,b])=>[key(w.week,a,b),`Week ${w.week}: ${P(a).name} vs ${P(b).name}`]));
  let form=`<p class="panel">Every match has a result.</p>`;
  if(open.length){
    if(!open.some(o=>o[0]===pick)) pick=open[0][0];
    const [,a,b]=pick.split("-");
    const types=[["played","Played all 3 games"],["missed","Not played in time (1–1)"],[`f:${a}`,`${P(a).name} forfeited`],[`f:${b}`,`${P(b).name} forfeited`]];
    const games=[0,1,2].map(i=>`<fieldset><legend>Game ${i+1}</legend><div><label for="w${i}">Winner</label><select id="w${i}" name="w${i}"><option value="">Choose</option>${opts([[a,P(a).name],[b,P(b).name]])}</select></div>${[a,b].map((id,n)=>`<div><label for="l${i}${n}">${esc(P(id).name)}’s ending life</label><input id="l${i}${n}" name="l${i}${n}" type="number" step="1"></div>`).join("")}</fieldset>`).join("");
    form=`<form class="panel" id="f-match"><label for="m">Match</label><select id="m">${opts(open,pick)}</select><label for="type">How it ended</label><select id="type" name="type">${opts(types)}</select><div id="games">${games}</div>${submit("Save result")}</form>`;
  }
  const done=records.filter(r=>r.key.startsWith("result:")).sort((x,y)=>parseInt(x.key.slice(7))-parseInt(y.key.slice(7))).map(r=>{const [w,a,b]=r.key.slice(7).split("-"), s=score(a,b,r.value);return `<tr><td class="l">Week ${w}</td><td class="l">${who(a)}</td><td>${s[a].w}–${s[b].w}</td><td class="l">${who(b)}</td><td><button type="button" class="quiet" data-act="remove" data-key="${esc(r.key)}">Remove</button></td></tr>`}).join("");
  return page("Enter results",entryNote,`<h2>New result</h2>${form}<h2>Entered matches</h2><p class="note">To fix a result, remove it and enter it again.</p>${done?tableHTML(`<th class="l">Week</th><th class="l">Player</th><th>Score</th><th class="l">Opponent</th><th></th>`,done):`<p class="note">Nothing entered yet.</p>`}`);
}
function mydeck(){
  deckFor ||= D.players[0].id;
  deckWeek ??= D.weeks.filter(w=>w.start<=today()).length;
  const snaps=snapshots(deckFor), same=snaps.find(s=>s.week===deckWeek), d=same||snaps.filter(s=>s.week<deckWeek).at(-1);
  const text=d?d.cards.map(c=>`${c.n} ${c.name}${c.set?` (${c.set.toUpperCase()}) ${c.cn}`:""}${c.foil?" *F*":""}${c.etched?" *E*":""}`).join("\n"):"";
  const weeks=[0,...D.weeks.map(w=>w.week)].map(n=>[n,weekName(n)]);
  return page("Enter decks",entryNote,`<h2>Deck for the week</h2>
  <form class="panel" id="f-deck"><div class="fields"><div><label for="dp">Player</label><select id="dp">${playerOpts(deckFor)}</select></div><div><label for="dw">Week</label><select id="dw">${opts(weeks,deckWeek)}</select></div></div>
  <label for="url">Moxfield deck link</label><input id="url" name="url" type="url" size="50" placeholder="https://moxfield.com/decks/…" value="${esc(d?.url)}" required>
  <label for="cmd">Commander</label><input id="cmd" name="commander" size="40" value="${esc(d?.commander)}" required>
  <label for="cards">Deck list</label><p class="note">Ask the player to open the deck on Moxfield, choose More, then Export, and text you the copied list. Paste it here, including the commander.</p><textarea id="cards" name="cards" required>${esc(text)}</textarea>
  <label for="mox">Total price shown on Moxfield (optional)</label><input id="mox" name="mox" type="number" min="0" step="0.01" value="${same?.moxValue??""}">${submit("Price and save deck")}</form>
  <h2>Draft pool</h2><form class="panel" id="f-pool"><p class="note">Saved for the player chosen above, one card per line. The first deck’s “cards added” is measured against it.</p><label for="pool">Drafted cards</label><textarea id="pool" name="text">${esc(D.pools[deckFor])}</textarea>${submit("Save draft pool")}</form>`);
}
function manage(){
  const cw=currentWeek();
  const removable=records.filter(r=>/^(buy|bounty|deck):/.test(r.key)).map(r=>{
    const v=r.value; let t;
    if(r.key.startsWith("buy:")) t=`Purchase: ${P(v.player).name}, ${v.card}, ${money(v.price)}`;
    else if(r.key.startsWith("bounty:")) t=`Prize: week ${v.week}, ${P(v.player).name}, ${v.note}, ${money(v.amount)}`;
    else { const [,id,w]=r.key.split(":"); t=`Deck: ${P(id).name}, ${weekName(+w).toLowerCase()}, ${money(v.value)}`; }
    return `<div class="row"><span>${esc(t)}</span><button type="button" class="quiet" data-act="remove" data-key="${esc(r.key)}">Remove</button></div>`;}).join("");
  const form=(id,fields,btn)=>`<form class="panel" id="${id}"><div class="fields">${fields}</div>${submit(btn)}</form>`;
  return page("Draft and money",entryNote,`
  <h2>Draft Day finish</h2>${form("f-draft",DRAFT.map((_,i)=>`<div><label for="d${i}">Place ${i+1}</label><select id="d${i}" name="d${i}"><option value="">Not set</option>${playerOpts(D.draft[i])}</select></div>`).join(""),"Save draft finish")}
  <h2>Card purchase</h2>${form("f-buy",`<div><label for="bp">Player</label><select id="bp" name="player">${playerOpts()}</select></div><div><label for="bw">Window</label><select id="bw" name="window">${opts(WINDOWS.map((t,i)=>[i,t]),Math.min(4,Math.floor((cw.week-1)/2)))}</select></div><div><label for="bc">Card</label><input id="bc" name="card" required></div><div><label for="bx">Price ($)</label><input id="bx" name="price" type="number" min="0" step="0.01" required></div>`,"Add purchase")}
  <h2>Weekly prize or bounty</h2>${form("f-bounty",`<div><label for="yw">Week</label><select id="yw" name="week">${opts(D.weeks.map(w=>[w.week,w.week]),cw.week)}</select></div><div><label for="yp">Winner</label><select id="yp" name="player">${playerOpts()}</select></div><div><label for="yn">What it was for</label><input id="yn" name="note" required></div><div><label for="ya">Amount ($)</label><input id="ya" name="amount" type="number" min="0" step="0.01" required></div>`,"Add prize")}
  <h2>Remove an entry</h2><div class="panel">${removable||"Nothing to remove yet."}</div>`);
}
/* ---------- prices ---------- */
async function priceDeck(cards,commander){
  const front=n=>n.split(/\s+\/{1,2}\s+/)[0], low=n=>front(n).toLowerCase();
  const want=[...cards,{name:commander,lookupOnly:true}];
  const ask=async list=>{
    const found=[];
    for(let i=0;i<list.length;i+=75){
      if(i) await new Promise(r=>setTimeout(r,600));   // Scryfall allows 2 of these per second
      const res=await fetch("https://api.scryfall.com/cards/collection",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({identifiers:list.slice(i,i+75)})});
      if(!res.ok) throw new Error("Card prices could not be loaded. Wait a minute and try again.");
      found.push(...(await res.json()).data);
    }
    return found;
  };
  const first=await ask(want.map(c=>c.set&&c.cn?{set:c.set,collector_number:c.cn}:{name:front(c.name)}));
  const match=(list,c)=>list.find(f=>c.set&&c.cn&&f.set===c.set&&f.collector_number===c.cn&&low(f.name)===low(c.name))||list.find(f=>low(f.name)===low(c.name));
  const retry=want.filter(c=>!match(first,c));
  if(retry.length){ await new Promise(r=>setTimeout(r,600)); first.push(...await ask(retry.map(c=>({name:front(c.name)})))); }
  const unknown=want.filter(c=>!match(first,c)).map(c=>c.name);
  if(unknown.length) throw new Error("These card names were not recognised: "+[...new Set(unknown)].join(", "));
  const priced=cards.map(c=>{
    const p=match(first,c).prices||{}, v=(c.etched&&p.usd_etched)||(c.foil&&p.usd_foil)||p.usd||p.usd_foil||p.usd_etched;
    const f=match(first,c);
    return {n:c.n,name:f.name,price:v?+v:null,set:f.set,cn:f.collector_number,foil:!!c.foil,etched:!!c.etched};
  });
  const cmd=match(first,want.at(-1));
  return {cards:priced,commander:cmd.name,art:pickImg(cmd).art||"",artist:cmd.artist||cmd.card_faces?.[0]?.artist||""};
}

/* ---------- loading and saving ---------- */
function apply(list){
  records=list; D.draft=Array(DRAFT.length).fill(null); D.results={}; D.purchases=[]; D.bounties=[]; D.pools={};
  for(const r of list){
    const [type,id]=r.key.split(":");
    if(type==="draft") D.draft=r.value;
    if(type==="result") D.results[id]=r.value;
    if(type==="buy") D.purchases.push(r.value);
    if(type==="bounty") D.bounties.push(r.value);
    if(type==="pool") D.pools[id]=r.value.text;
  }
}
function say(msg,bad){ const el=$("#banner"); el.hidden=!msg; el.className=bad?"err":""; el.textContent=msg||""; }
const store = {
  get(){ try{return JSON.parse(localStorage.getItem(DRAFT_KEY))}catch{return null} },
  set(v){ try{ v?localStorage.setItem(DRAFT_KEY,JSON.stringify(v)):localStorage.removeItem(DRAFT_KEY); return true }catch{ return false } }
};
function unsaved(){
  const el=$("#unsaved"), dirty=JSON.stringify(records)!==published; el.hidden=!dirty;
  if(!dirty){ el.innerHTML=""; return; }
  const d=store.get(), stale=d&&d.base!==published;
  el.innerHTML=`<span>${stale?"The published data has changed since you made these entries. Discard them and enter them again so nothing is overwritten.":"You have unpublished entries. Only you can see them."}${stored?"":" This browser cannot keep them, so download before closing."}</span><button data-act="download">Download data.json</button><button class="quiet" data-act="discard">Discard</button>`;
}
function commit(list,msg){
  const base=store.get()?.base??published;
  apply(list);
  stored=store.set(JSON.stringify(list)===published?null:{base,records:list});
  render(false); say(msg);
}
const put = (k,value,msg) => commit([...records.filter(r=>r.key!==k),{key:k,value}],msg);
const uid = () => Date.now().toString(36)+Math.random().toString(36).slice(2,7);
function render(scroll=true){
  const [route,arg]=location.hash.slice(1).split("/");
  const pages={home,schedule,players,budgets,prizes,rules,report,mydeck,manage}, name=pages[route]?route:"home";
  $("#app").innerHTML=pages[name](arg);
  document.querySelectorAll("nav a").forEach(a=>a.hash==="#"+name?a.setAttribute("aria-current","page"):a.removeAttribute("aria-current"));
  unsaved(); if(scroll){ say(""); window.scrollTo(0,0); }
}
document.addEventListener("change",e=>{
  if(e.target.id==="m"){pick=e.target.value;render(false);}
  if(e.target.id==="dp"){deckFor=e.target.value;render(false);}
  if(e.target.id==="dw"){deckWeek=+e.target.value;render(false);}
  if(e.target.id==="type") $("#games").hidden=e.target.value!=="played";
});
document.addEventListener("submit",async e=>{
  e.preventDefault(); if(busy) return; const f=Object.fromEntries(new FormData(e.target)), id=e.target.id;
  if(id==="f-match"){
    const [,a,b]=pick.split("-"); let result;
    if(f.type==="missed") result={type:"missed"};
    else if(f.type.startsWith("f:")) result={type:"forfeit",by:f.type.slice(2)};
    else{
      const games=[];
      for(let i=0;i<3;i++){
        const win=f[`w${i}`], x=f[`l${i}0`], y=f[`l${i}1`];
        if(!win||x===""||y==="") return say(`Game ${i+1} needs a winner and both life totals.`,true);
        games.push({winner:win,life:{[a]:+x,[b]:+y}});
      }
      result={type:"played",games};
    }
    const s=score(a,b,result);
    return put("result:"+pick,result,`Saved: ${P(a).name} ${s[a].w}, ${P(b).name} ${s[b].w}.`);
  }
  if(id==="f-deck"){
    const url=f.url.trim().split("?")[0], cards=parseDeck(f.cards), player=deckFor, week=deckWeek;
    if(!/^https:\/\/(www\.)?moxfield\.com\/decks\/[\w-]+\/?$/.test(url)) return say("Paste a Moxfield deck link, like https://moxfield.com/decks/abc123",true);
    if(!cards.length) return say("Paste the deck list.",true);
    if(cards.length>150) return say("That list has more than 150 lines. Paste only the deck.",true);
    busy=true; say("Looking up card prices…");
    try{
      const p=await priceDeck(cards,f.commander.trim());
      const value=cents(p.cards.reduce((s,c)=>s+c.n*(c.price||0),0));
      put(`deck:${player}:${week}`,{url,...p,value,moxValue:f.mox===""?null:+f.mox},`${P(player).name}’s deck saved at ${money(value)}.`);
    }catch(err){ say(err instanceof TypeError?"Card prices could not be reached. Check your connection and try again.":err.message,true); }
    finally{ busy=false; }
    return;
  }
  if(id==="f-pool") return put("pool:"+deckFor,{text:f.text.trim()},"Draft pool saved.");
  if(id==="f-draft"){
    const order=DRAFT.map((_,i)=>f[`d${i}`]||null), set=order.filter(Boolean);
    if(new Set(set).size!==set.length) return say("A player is listed in two places. Give each player one place.",true);
    return put("draft",order,"Draft finish saved.");
  }
  if(id==="f-buy") return put("buy:"+uid(),{player:f.player,window:+f.window,card:f.card.trim(),price:+f.price},"Purchase added.");
  if(id==="f-bounty") return put("bounty:"+uid(),{week:+f.week,player:f.player,note:f.note.trim(),amount:+f.amount},"Prize added.");
});
document.addEventListener("click",e=>{
  const t=e.target.closest("[data-act]"); if(!t) return; const act=t.dataset.act;
  if(act==="remove"&&confirm("Remove this entry?")) commit(records.filter(r=>r.key!==t.dataset.key),"Entry removed.");
  if(act==="discard"&&confirm("Discard all unpublished entries?")){ store.set(null); commit(JSON.parse(published),"Unpublished entries discarded."); }
  if(act==="download"){
    const a=document.createElement("a");
    a.href=URL.createObjectURL(new Blob([JSON.stringify({...D.base,records},null,1)],{type:"application/json"}));
    a.download="data.json"; a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  }
});
window.addEventListener("hashchange",()=>render());
(async()=>{
  try{ D=window.LEAGUE_DATA || await (await fetch("data.json",{cache:"no-store"})).json(); }
  catch(err){ console.error(err); $("#app").innerHTML=`<p class="wrap">The league data could not load. Check that data.json sits next to index.html. Opening the file straight from your computer will not work; view it on GitHub Pages.</p>`; return; }
  D.base={league:D.league,players:D.players,weeks:D.weeks};
  published=JSON.stringify(D.records||[]);
  const d=store.get(); if(d&&JSON.stringify(d.records)===published) store.set(null);
  apply(store.get()?.records||JSON.parse(published)); render(false); loadSetCards();
})();
