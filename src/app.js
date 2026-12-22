import {CONFIG} from './config.js';
const BUILD_ID='CA-1221-03';

const players=['Blue','Red','Yellow','White'].map((name,i)=>({name,cash:CONFIG.startCash,tokens:CONFIG.tokens,owned:[],i,bot:i!==2}));
let turn=0,actions=CONFIG.actions,mode='trade',selected=null,population=2,jobs=2,setupDraft=true,draftPick=0,pendingBuilding=null,roadSegments=0,actionStart=null,pendingCouncil=null,tradeSalePending=false,municipalQueue=[],municipalUnlocked=0,municipalShiftRows=[],gameOver=false;
const draftOrder=[0,1,2,3,3,2,1,0], rows=Array.from({length:CONFIG.height},(_,i)=>String.fromCharCode(65+i));
const parcels=[], roads=new Set(), history=[];
const gameLog=[];
const botPlans=[null,null,null,null],botFailedZones=[new Set(),new Set(),new Set(),new Set()],botLastSold=[null,null,null,null];
function logEvent(msg){gameLog.push(msg);if(gameLog.length>50)gameLog.shift();}
for(let r=0;r<CONFIG.height;r++)for(let c=0;c<CONFIG.width;c++)parcels.push({id:rows[r]+(c+1),r,c,owner:null,zone:'greenfield',density:0,building:null,water:r===CONFIG.height-1,municipal:false});
const plaza={r:3,c:3};
function seed(r,c,zone,building,municipal=false){const p=at(r,c);p.zone=zone;p.density=1;p.building=building;p.buildingUse=zone;p.buildingDensity=1;p.municipal=municipal;}
seed(2,3,'residential','Casa'); seed(4,3,'residential','Casa'); seed(3,2,'commercial','Café'); seed(3,4,'commercial','Café'); seed(3,3,'municipal','Plaza Mayor',true);
seed(CONFIG.height-1,plaza.c,'residential','Surf Shack'); // directly south of Plaza on the coast
['H:3:3','H:4:3','V:3:3','V:3:4'].forEach(k=>roads.add(k));

const municipalDefs=[
 {name:'Mercado Municipal',use:'municipal',density:1,coins:0,municipalCard:true},
 {name:'Ayuntamiento',use:'municipal',density:2,coins:0,municipalCard:true},
 {name:'Edificio Municipal',use:'municipal',density:3,coins:0,municipalCard:true,final:true}
];
const defs=[['Casa','residential',1],['Café','commercial',1],['Casa','residential',1],['Apartamentos','residential',2],['Tiendas','commercial',2],['Café','commercial',1],['Casa','residential',1],['Hotel','commercial',3],['Apartamentos','residential',2],['Tiendas','commercial',2]];
let nextCardId=defs.length;
function makeCard(d){return {id:nextCardId++,name:d[0],use:d[1],density:d[2],coins:0}}
let market=defs.map((d,i)=>({id:i,name:d[0],use:d[1],density:d[2],coins:0}));
function refillDef(){return defs[Math.floor(Math.random()*defs.length)]}
function refreshMarket(){
 for(const start of [0,5]){
  const row=market.slice(start,start+5),kept=row.filter(Boolean);let municipalInserted=false;
  while(kept.length<5){
   if(!municipalInserted&&municipalShiftRows.includes(start)&&municipalQueue.length){kept.push({...municipalQueue.shift(),id:nextCardId++});municipalInserted=true;}
   else kept.push(makeCard(refillDef()));
  }
  municipalShiftRows=municipalShiftRows.filter(x=>x!==start);
  for(let j=0;j<5;j++)market[start+j]=kept[j]
 }
}

function at(r,c){return parcels.find(x=>x.r===r&&x.c===c)}
function value(p){let v=p.density;[[1,0],[-1,0],[0,1],[0,-1]].forEach(([dr,dc])=>{const n=at(p.r+dr,p.c+dc);if(n)v+=n.density});if(p.water)v+=p.density;return v}
function state(){return JSON.stringify({players,turn,actions,mode,selected,population,jobs,setupDraft,draftPick,parcels,roads:[...roads],market,municipalQueue,municipalUnlocked,municipalShiftRows,gameOver})}
function restore(raw){const q=JSON.parse(raw);players.splice(0,players.length,...q.players);turn=q.turn;actions=q.actions;mode=q.mode;selected=q.selected;population=q.population;jobs=q.jobs;setupDraft=q.setupDraft;draftPick=q.draftPick;parcels.splice(0,parcels.length,...q.parcels);roads.clear();q.roads.forEach(x=>roads.add(x));market=q.market;municipalQueue=q.municipalQueue||[];municipalUnlocked=q.municipalUnlocked||0;municipalShiftRows=q.municipalShiftRows||[];gameOver=!!q.gameOver;pendingBuilding=null;pendingCouncil=null;roadSegments=0}
function snap(){try{history.push(state())}catch(e){console.error('Snapshot failed',e)}}
function undo(){if(actionStart){restore(actionStart);actionStart=null;if(history.length)history.pop();render();return}if(!history.length)return;restore(history.pop());render()}
function spendAction(){actions--}
function setMode(m){if(gameOver||setupDraft||actions<=0)return;actionStart=null;tradeSalePending=false;mode=m;selected=null;pendingBuilding=null;pendingCouncil=null;roadSegments=0;render()}
function edgeKey(r,c,side){if(side==='N')return 'H:'+r+':'+c;if(side==='S')return 'H:'+(r+1)+':'+c;if(side==='W')return 'V:'+r+':'+c;return 'V:'+r+':'+(c+1)}
function edgeConnected(key){if(!roads.size)return true;const [o,a,b]=key.split(':'),r=+a,c=+b;const ends=o==='H'?[[r,c],[r,c+1]]:[[r,c],[r+1,c]];for(const k of roads){const [oo,aa,bb]=k.split(':'),rr=+aa,cc=+bb;const ee=oo==='H'?[[rr,cc],[rr,cc+1]]:[[rr,cc],[rr+1,cc]];if(ends.some(e=>ee.some(q=>q[0]===e[0]&&q[1]===e[1])))return true}return false}
function parcelEdges(x){return ['N','W',...(x.r===CONFIG.height-1?['S']:[]),...(x.c===CONFIG.width-1?['E']:[])].map(side=>{const key=edgeKey(x.r,x.c,side),built=roads.has(key);return `<span class="parcelroad ${side} ${built?'built':mode==='road'?'available':'hiddenedge'}" data-edge="${key}" title="${built?'Road':'Build road'}"></span>`}).join('')}
const PIP_CODES={greenfield:[3],residential:{1:[1,2,3],2:[1,2,4],3:[1,4,5]},commercial:{1:[2,3,6],2:[2,4,6],3:[4,5,6]},municipal:{1:[2,3],2:[2,4],3:[4,5]}};
function pipCode(use,density){if(use==='greenfield'||!density)return PIP_CODES.greenfield;return PIP_CODES[use]?.[density]||[]}
function parcelPips(x){
 const own=pipCode(x.zone,x.density),rails=[];
 // Render each shared boundary only once: north and west sides.
 // Each boundary contains both neighbours' pip codes separated across the seam.
 const boundaries=[['N',at(x.r-1,x.c)],['W',at(x.r,x.c-1)]];
 for(const [side,n] of boundaries){
  const other=n?pipCode(n.zone,n.density):PIP_CODES.greenfield;
  rails.push(`<span class="pipboundary ${side}"><span class="piphalf other">${[1,2,3,4,5,6].map(i=>`<i class="${other.includes(i)?'on':''}"></i>`).join('')}</span><span class="piphalf own">${[1,2,3,4,5,6].map(i=>`<i class="${own.includes(i)?'on':''}"></i>`).join('')}</span></span>`);
 }
 return rails.join('')
}
function pipSupport(x,use,density){const code=pipCode(use,density);let total=0;[[1,0],[-1,0],[0,1],[0,-1]].forEach(([dr,dc])=>{const n=at(x.r+dr,x.c+dc);const nc=n?pipCode(n.zone,n.density):PIP_CODES.greenfield;total+=code.filter(p=>nc.includes(p)).length});if(x.water)total+=code.length-code.filter(p=>PIP_CODES.greenfield.includes(p)).length;return total}
function rulesContent(){return `
<h2>Civic Arbitrage — Playas de México</h2>
<p>Each player is a private developer shaping one shared growing city, but everyone is pursuing their own profit. Roads, zoning and buildings created by one player can increase the value and development potential of somebody else's land. Read where the city is going, secure the right parcels, and profit from the city your opponents create.</p>
<p>There is no visible victory-point score. Cash is hidden. At the end of the game, hidden cash plus the current value of property you still own is your total wealth. Highest wealth wins.</p>
<h3>Your Turn</h3><p>Take <b>${CONFIG.actions} actions</b>. Actions may be repeated.</p>
<h3>1. Sell / Buy Parcel</h3>
<p>As one action, you may sell one parcel and then buy one parcel. You may also only buy or only sell. Buy and sell at current land value; selling recovers the ownership token. Zoning, buildings and roads remain.</p>
<p><b>Land value</b> = the parcel's own zoning value + the zoning values of its orthogonal neighbours. Low ● = $1, Medium ●● = $2, High ●●● = $3. Greenfield = $0. A waterfront edge mirrors the parcel's own zoning value. Buildings themselves add no land value.</p>
<p>During setup, drafted starting parcels are purchased at their current land value.</p>
<h3>2. Build Road</h3>
<p>Build up to <b>2 connected road segments</b> for $1 each. New roads must connect to the existing network. Roads are public and each road edge provides 1 frontage. Water does not count as frontage.</p>
<h3>3. Zone / Rezone</h3>
<p>Choose one of your parcels and propose Residential, Commercial or Municipal zoning at Low ●, Medium ●● or High ●●● density. Municipal zoning is always available.</p>
<p><b>Border support:</b> zoning tiles have six possible pip positions around their edges. Compare the proposed tile with its four orthogonal neighbours and count the pips that align. Same use + same density gives 3 matches; different use + same density gives 2; same use one density apart gives 2; different use one apart gives 1; same use two apart gives 1; different use two apart gives 0. Greenfield matches Low once and Medium/High zero times.</p>
<p>A beachfront parcel treats its ocean boundary as <b>all six pip positions</b>, so the ocean fully supports any proposed private zoning pattern on that edge.</p>
<p>Add all four borders. <b>6 or more matching pips permits the rezoning.</b> There is no Council draw or redraw.</p>
<h3>4. Take Building</h3>
<p>Choose a card from the building market. Pay $1 onto each occupied card you pass. When you take a card, you collect the subsidy already on it.</p>
<p><b>Place:</b> construct it on a legal parcel and receive the $${CONFIG.buildPayout} building payout plus its subsidy. <b>Discard:</b> construct nothing and collect only its subsidy. Cancel before confirming to leave the market unchanged.</p>
<p>The parcel needs the correct use, sufficient zoning density and frontage. Residential frontage is 2 / 2 / 3 and Commercial is 2 / 3 / 4 for Low / Medium / High.</p>
<p>Low buildings have no neighbourhood prerequisite. Medium requires a built Low building of the opposite private use within the surrounding 8 parcels. High requires a built Medium building of the opposite private use within those 8 parcels. Redevelopment must increase building density; a change of use is allowed after rezoning.</p>
<h3>Growth & Municipal Development</h3>
<p>Residential buildings increase Population and Commercial buildings increase Jobs by density: Low +1, Medium +2, High +3. Growth thresholds are ${CONFIG.growth.join(' → ')} and unlock Municipal development as the city grows.</p>
<h3>End Game & Scoring</h3>
<p>The final Municipal building ends the game immediately. Add each player's hidden cash to the current land value of all property they still own. Highest total wealth wins.</p>
<p>When one growth track reaches the current threshold first, further construction of that use is blocked until the other catches up. Unlocked Municipal cards enter staging and join a market row when it shifts. Municipal construction requires matching zoning and frontage of 2 / 3 / 4; the city buys the parcel at its current land value and returns the ownership token.</p>`}
function buildingArt(name,use,density){
 const palettes={residential:['#edbd80','#c88749','#98572f'],commercial:['#a9c8ae','#649b91','#326d63'],municipal:['#dec3cd','#b18a9c','#856079']};
 const [wall,side,trim]=palettes[use]||palettes.residential;
 const n=Math.max(1,Math.min(3,density||1)), top=84-n*22;
 if(name==='Plaza Mayor')return '<svg class="architecture" viewBox="0 0 100 100" aria-hidden="true"><path d="M8 65 50 38 92 65 50 88Z" fill="#cbb6c0"/><ellipse cx="50" cy="63" rx="20" ry="10" fill="#856079"/><path d="M50 63V35" stroke="#856079" stroke-width="4"/><circle cx="50" cy="35" r="5" fill="#dec3cd"/><path d="M18 58V36M82 58V36" stroke="#856079" stroke-width="4"/><circle cx="18" cy="32" r="11" fill="#b18a9c"/><circle cx="82" cy="32" r="11" fill="#b18a9c"/></svg>';
 let details='';
 for(let f=0;f<n;f++){
  const y=84-(f+1)*22;
  if(f>0)details+='<path d="M14 '+(y+22)+'H65L86 '+(y+12)+'" fill="none" stroke="'+trim+'" stroke-width="1.4"/>';
  if(use==='residential'){
   for(const x of [22,38,53])details+='<rect x="'+x+'" y="'+(y+6)+'" width="8" height="10" rx="1" fill="'+trim+'"/>';
   if(f>0)details+='<path d="M19 '+(y+18)+'H62" stroke="'+trim+'" stroke-width="3"/><path d="M23 '+(y+13)+'V'+(y+18)+'M38 '+(y+13)+'V'+(y+18)+'M56 '+(y+13)+'V'+(y+18)+'" stroke="'+trim+'"/>';
  }else if(use==='commercial'){
   for(const x of [20,35,50])details+='<rect x="'+x+'" y="'+(y+5)+'" width="12" height="12" fill="'+trim+'"/><path d="M'+(x+6)+' '+(y+5)+'v12" stroke="'+wall+'"/>';
  }else{
   for(const x of [22,38,54])details+='<path d="M'+x+' '+(y+17)+'v-7a4 4 0 0 1 8 0v7Z" fill="'+trim+'"/>';
  }
 }
 if(use==='residential')details+='<rect x="38" y="68" width="10" height="16" fill="'+trim+'"/><path d="M14 '+top+'L39 '+(top-12)+' 65 '+top+'Z" fill="'+trim+'"/>';
 if(use==='commercial')details+='<path d="M12 65H66L62 71H16Z" fill="'+side+'"/><path d="M23 65V70M39 65V70M55 65V70" stroke="'+wall+'" stroke-width="4"/><rect x="35" y="72" width="12" height="12" fill="'+trim+'"/>';
 if(use==='municipal')details+='<path d="M30 84V70a10 10 0 0 1 20 0v14Z" fill="'+trim+'"/><path d="M25 84H55V88H25Z" fill="'+side+'"/><path d="M14 '+top+'H65" stroke="'+trim+'" stroke-width="4"/>';
 return '<svg class="architecture" viewBox="0 0 100 100" aria-hidden="true"><ellipse cx="50" cy="88" rx="42" ry="6" fill="#514638" opacity=".16"/><path d="M14 '+top+'H65V84H14Z" fill="'+wall+'" stroke="'+trim+'"/><path d="M65 '+top+'L86 '+(top-10)+'V74L65 84Z" fill="'+side+'" stroke="'+trim+'"/><path d="M14 '+top+'L35 '+(top-10)+'H86L65 '+top+'Z" fill="'+trim+'"/>'+details+'</svg>';
}
function render(){
 const draftPlayer=setupDraft?draftOrder[Math.min(draftPick,draftOrder.length-1)]:turn;
 const p=players[draftPlayer];
 document.querySelector('#app').innerHTML=`
 <header><div><h1>Civic Arbitrage</h1><p>Playas de México · edición prototipo · <b>Build ${BUILD_ID}</b></p></div><div class="turn"><button id="rulesBtn" type="button">Rules</button> <span class="playerdisc p${p.i}"></span><b>${p.name}</b> · <strong>${setupDraft?`Starting draft — pick ${draftPick+1}/8`:`${actions}/${CONFIG.actions} actions`}</strong></div></header>
 <div class="actionbar ${setupDraft?'disabled':''}">${[['trade','Sell / Buy'],['road','Build Road'],['zone','Zone / Rezone'],['building','Take Building']].map(([m,l])=>`<button class="${mode===m?'active':''}" data-mode="${m}">${l}</button>`).join('')}<button id="undo" class="undo" ${history.length?'':'disabled'}>↶ Undo</button></div>
 <main><section><div class="boardwrap"><div class="board">${parcels.map(x=>`<button class="parcel ${x.zone} ${x.water?'water':''} ${x.municipal?'civic':''} ${selected===x.id?'selected':''} ${pendingBuilding!==null&&legalBuild(x,market[pendingBuilding])?'legalbuild':''}" data-id="${x.id}"><span>${x.id}</span>${x.building?`${buildingArt(x.building,x.buildingUse||x.zone,x.buildingDensity||1)}<b class="building">${x.building}</b>`:''}${Number.isInteger(x.owner)?`<i class="ownerdisc p${x.owner}"></i>`:''}${x.density?`<em>${'●'.repeat(x.density)}</em>`:''}<small>${value(x)}</small>${parcelPips(x)}${!setupDraft?parcelEdges(x):''}</button>`).join('')}</div></div>
 <div class="sea">COSTA DEL PACÍFICO</div>
 <div class="market"><h2>Building Market</h2>${[0,1].map(row=>`<div class="marketrow">${market.slice(row*5,row*5+5).map((c,j)=>c?`<button class="card card-${c.use}" data-card="${row*5+j}"><b>${c.name}</b>${buildingArt(c.name,c.use,c.density)}<span>${c.use}</span><strong>${'●'.repeat(c.density)}</strong><small>Subsidy ${c.coins} · Skip ${j}</small></button>`:`<div class="card card-empty" aria-label="Empty market slot"></div>`).join('')}</div>`).join('')}<div class="municipal-staging">Municipal staging — ${municipalQueue.length?municipalQueue.map(c=>c.name+' '+('●'.repeat(c.density))).join(' · '):'empty'}</div></div></section>
 <aside>${gameOver?'<h2>GAME OVER</h2>':''}<h2><span class="playerdisc p${p.i}"></span>${p.name}</h2><div class="money">Hidden cash: $<b>${p.cash}</b></div><p>Tokens available: ${p.tokens}</p><h3>${setupDraft?'Starting parcel draft':'Action: '+modeLabel()}</h3><p>${setupDraft?'Choose any parcel except Municipal land. Existing private buildings may be acquired; pay its current land value during the starting draft.':help()}</p>${mode==='zone'&&selected&&!pendingCouncil?zoneControls():''}${pendingCouncil?councilControls():''}${pendingBuilding!==null?buildingControls():''}${actions<=0&&!setupDraft?'<div class="noactions"><b>No more actions.</b> End your turn.</div>':''}<button id="end" ${setupDraft?'disabled':''}>${actions<=0?'End Turn':'End turn early'}</button><hr><h3>Growth</h3><p>Population ${population} / Jobs ${jobs}</p><p>Thresholds: ${CONFIG.growth.join(' → ')}</p><p>${currentGrowthThreshold()?'Current gate: '+currentGrowthThreshold()+' / '+currentGrowthThreshold():(gameOver?'Final Municipal completed':'All growth thresholds reached')}</p><hr><h3>Game Log</h3><div class="gamelog">${gameLog.length?gameLog.slice().reverse().map(msg=>'<div>'+msg+'</div>').join(''):'<div>No actions yet.</div>'}</div></aside></main><div id="rulesModal" class="rulesmodal" hidden><div class="rulespanel"><button id="rulesClose" class="rulesclose" type="button">×</button>${rulesContent()}</div></div>`;
 document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>setMode(b.dataset.mode));document.querySelectorAll('.parcel').forEach(el=>el.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();parcelClick(el.dataset.id)}));document.querySelectorAll('.card').forEach(e=>e.onclick=()=>takeCard(+e.dataset.card));document.querySelectorAll('[data-edge]').forEach(e=>e.onclick=ev=>{ev.stopPropagation();buildRoad(e.dataset.edge)});document.querySelectorAll('[data-zone]').forEach(e=>e.onclick=()=>applyZone(e.dataset.zone,+e.dataset.density));document.querySelectorAll('[data-buildchoice]').forEach(e=>e.onclick=()=>buildingChoice(e.dataset.buildchoice));document.querySelectorAll('[data-council]').forEach(e=>e.onclick=()=>councilChoice(e.dataset.council));document.querySelector('#end').onclick=endTurn;document.querySelector('#undo').onclick=undo;document.querySelector('#rulesBtn').onclick=()=>{document.querySelector('#rulesModal').hidden=false};document.querySelector('#rulesClose').onclick=()=>{document.querySelector('#rulesModal').hidden=true};document.querySelector('#rulesModal').onclick=e=>{if(e.target.id==='rulesModal')e.currentTarget.hidden=true};
}
function modeLabel(){return {trade:'Sell / Buy',road:'Build Road',zone:'Zone / Rezone',building:'Take Building'}[mode]}
function help(){return {trade:'Sell a parcel and then buy another as one action, or simply buy or sell once. Parcels trade at current land value; zoning and buildings remain.',road:'Place up to 2 connected public road segments for 1 action. Each segment costs $1. New roads must connect to the road network.',zone:'Click one of your parcels, then choose proposed zoning.',building:'Choose a card from either market row. Skip payments are automatic.'}[mode]}
function zoneControls(){const x=parcels.find(q=>q.id===selected);return `<div class="zonecontrols"><p><b>Proposed zoning — border support</b></p>${['residential','commercial','municipal'].map(z=>`<div><b>${z}</b> ${[1,2,3].map(d=>{const support=pipSupport(x,z,d);return `<button data-zone="${z}" data-density="${d}" class="${support>=6?'zonepass':'zonefail'}">${'●'.repeat(d)} · ${support}/12 ${support>=6?'✓':'×'}</button>`}).join('')}</div>`).join('')}<p class="zonerule">6+ matching border pips = permitted.</p></div>`}
function frontage(x){return ['N','S','E','W'].reduce((n,side)=>n+(roads.has(edgeKey(x.r,x.c,side))?1:0),0)}
function currentGrowthThreshold(){return CONFIG.growth.find(t=>population<t||jobs<t)||null}
function growthBlocked(use){
 const t=currentGrowthThreshold();if(!t)return false;
 if(use==='residential')return population>=t&&jobs<t;
 if(use==='commercial')return jobs>=t&&population<t;
 return false
}
function checkGrowthUnlocks(){
 while(municipalUnlocked<CONFIG.growth.length&&population>=CONFIG.growth[municipalUnlocked]&&jobs>=CONFIG.growth[municipalUnlocked]){
  const card={...municipalDefs[municipalUnlocked]};
  municipalQueue.push(card);
  logEvent(card.name+' unlocked at '+CONFIG.growth[municipalUnlocked]+' Population / '+CONFIG.growth[municipalUnlocked]+' Jobs');
  municipalUnlocked++;
 }
}
function buildProblem(x,c){if(x.owner!==turn)return 'You do not own this parcel.';if(x.municipal)return 'This parcel is already permanent Municipal land.';if(c.municipalCard){if(x.zone!=='municipal')return 'Municipal zoning is required.';if(x.density<c.density)return 'Municipal zoning density is too low.';if(frontage(x)<CONFIG.frontage.municipal[c.density])return 'Not enough frontage for this Municipal building.';return null;}if(growthBlocked(c.use))return 'City growth is imbalanced: the other growth track must reach the current threshold before more '+c.use+' buildings can be constructed.';if(x.building){const oldDensity=x.buildingDensity||1;if(c.density<=oldDensity)return `Redevelopment must increase density above the existing ${x.building} (${'●'.repeat(oldDensity)}).`;}if(x.zone!==c.use)return `Wrong zoning: this building requires ${c.use}.`;if(x.density<c.density)return `Zoning is too low: this building requires ${'●'.repeat(c.density)} density.`;if(frontage(x)<CONFIG.frontage[c.use][c.density])return `Not enough frontage: requires ${CONFIG.frontage[c.use][c.density]}, but this parcel has ${frontage(x)}.`;if(c.density>1){const needUse=c.use==='residential'?'commercial':'residential',needDensity=c.density-1;let found=false;for(let dr=-1;dr<=1;dr++)for(let dc=-1;dc<=1;dc++){if(!dr&&!dc)continue;const n=at(x.r+dr,x.c+dc);if(n&&n.building&&(n.buildingUse||n.zone)===needUse&&(n.buildingDensity||1)>=needDensity)found=true}if(!found)return `Missing nearby prerequisite: needs a built ${needUse} ${'●'.repeat(needDensity)} within the 8 surrounding parcels.`;}return null}
function legalBuild(x,c){return !buildProblem(x,c)}
function buildingControls(){const c=market[pendingBuilding];const legal=parcels.filter(x=>legalBuild(x,c));return `<div class="buildcontrols"><h3>Place ${c.name}</h3><p>${c.use} ${'●'.repeat(c.density)} · choose one of your parcels with matching zoning.</p><p>${legal.length?legal.map(x=>x.id).join(', ')+' highlighted on board.':'No legal parcel is currently available.'}</p>${c.municipalCard?'':'<button data-buildchoice="discard">Discard for subsidy</button> '}<button data-buildchoice="cancel">Cancel</button></div>`}
function parcelClick(id){
 if(gameOver)return;
 const x=parcels.find(q=>q.id===id);
 if(setupDraft){
  const pi=draftOrder[draftPick],p=players[pi];
  if(!x)return alert('Draft error: parcel not found.');
  if(x.municipal)return alert('Municipal parcels cannot be privately owned.');
  if(Number.isInteger(x.owner))return alert('That parcel is already owned by a player.');
  const cost=value(x);if(p.cash<cost)return alert('Not enough cash for that starting parcel.');
  snap();x.owner=pi;p.tokens=Math.max(0,p.tokens-1);p.cash-=cost;if(!p.owned.includes(id))p.owned.push(id);
  logEvent(p.name+' drafted '+id+' for '+cost+' dollars');
  draftPick+=1;
  if(draftPick>=draftOrder.length){setupDraft=false;turn=0;actions=CONFIG.actions;mode='trade';selected=null;pendingBuilding=null;}
  render();
  if(setupDraft&&players[draftOrder[draftPick]].bot)setTimeout(botDraft,350);
  else if(!setupDraft&&players[turn].bot)setTimeout(botTurn,500);
  return
 }
 if(mode==='building'&&pendingBuilding!==null){
  if(legalBuild(x,market[pendingBuilding]))return placeBuilding(x);
  return alert(buildProblem(x,market[pendingBuilding])||'That parcel is not a legal location for this building.');
 }
 if(x.municipal)return alert('Municipal parcels cannot be privately owned.');
 if(actions<=0&&!(mode==='trade'&&tradeSalePending&&!Number.isInteger(x.owner)))return;
 const p=players[turn];
 if(mode==='trade'&&!Number.isInteger(x.owner)){
  const cost=value(x);if(p.tokens<1||p.cash<cost)return alert('Not enough cash or ownership tokens.');
  snap();x.owner=turn;p.tokens--;p.cash-=cost;p.owned.push(id);
  if(tradeSalePending)tradeSalePending=false;else spendAction();
  logEvent(p.name+' bought '+id+' for '+cost+' dollars');render();return
 }
 if(mode==='trade'&&x.owner===turn){
  const sale=value(x);snap();p.cash+=sale;p.tokens++;p.owned=p.owned.filter(q=>q!==id);x.owner=null;spendAction();tradeSalePending=true;
  logEvent(p.name+' sold '+id+' for '+sale+' dollars');render();return
 }
 if(mode==='zone'&&x.owner===turn){selected=id;render()}
}
function buildRoad(key){
 if(gameOver||mode!=='road'||setupDraft||roads.has(key)||roadSegments>=2||(actions<=0&&roadSegments===0))return;
 const p=players[turn];
 if(p.cash<CONFIG.roadCost)return alert('Not enough cash.');
 if(!edgeConnected(key))return alert('New road must connect to the existing road network.');
 if(roadSegments===0){actionStart=state();history.push(actionStart);spendAction()}
 p.cash-=CONFIG.roadCost;roads.add(key);roadSegments++;
 logEvent(p.name+' built road '+key+' for $'+CONFIG.roadCost);
 if(roadSegments>=2)actionStart=null;
 render()
}
function applyZone(use,density){if(gameOver||actions<=0)return;const x=parcels.find(q=>q.id===selected);if(!x)return;const support=pipSupport(x,use,density);if(support<6)return alert('Not permitted: '+support+'/12 border support. 6 is required.');snap();x.zone=use;x.density=density;spendAction();logEvent(players[turn].name+' rezoned '+x.id+' to '+use+' '+('●'.repeat(density))+' — '+support+'/12 border support');selected=null;pendingCouncil=null;actionStart=null;render()}
function councilControls(){return ''}
function takeCard(i){if(gameOver||mode!=='building'||actions<=0||setupDraft||pendingBuilding!==null||!market[i])return;const p=players[turn],rowStart=i<5?0:5,pos=i-rowStart;if(p.cash<pos)return alert('Not enough cash to pay the market skip cost.');pendingBuilding=i;render()}
function commitMarket(i){const p=players[turn],rowStart=i<5?0:5,pos=i-rowStart,c=market[i];snap();for(let j=rowStart;j<i;j++){const recipient=market[j]||market[j<5?j+5:j-5];if(recipient)recipient.coins++;}p.cash-=pos;p.cash+=c.coins;market[i]=null;if(!c.municipalCard&&!municipalShiftRows.includes(rowStart))municipalShiftRows.push(rowStart);return c}
function finishGame(){
 gameOver=true;actions=0;
 const totals=players.map(p=>({name:p.name,total:p.cash+parcels.filter(x=>x.owner===p.i).reduce((s,x)=>s+value(x),0)})).sort((a,b)=>b.total-a.total);
 logEvent('GAME OVER — '+totals.map(x=>x.name+' '+x.total+' dollars').join(' · '));
}
function placeBuilding(x){
 const i=pendingBuilding,c=commitMarket(i),p=players[turn],subsidy=c.coins;
 if(c.municipalCard){
  const buyout=value(x);
  p.cash+=buyout;
  p.tokens++;
  p.owned=p.owned.filter(id=>id!==x.id);
  x.owner=null;x.zone='municipal';x.density=c.density;x.building=c.name;x.buildingUse='municipal';x.buildingDensity=c.density;x.municipal=true;
  logEvent(p.name+' built '+c.name+' on '+x.id+' — city bought parcel for '+buyout+' dollars');
  c.coins=0;pendingBuilding=null;spendAction();
  if(c.final)finishGame();
  render();return
 }
 if(x.building)x.building=null;
 x.building=c.name;x.buildingUse=c.use;x.buildingDensity=c.density;p.cash+=CONFIG.buildPayout;
 if(c.use==='residential')population+=c.density;else if(c.use==='commercial')jobs+=c.density;
 logEvent(p.name+' built '+c.name+' on '+x.id+' (+'+CONFIG.buildPayout+' dollars'+(subsidy?' + '+subsidy+' subsidy':'')+')');
 checkGrowthUnlocks();
 c.coins=0;pendingBuilding=null;spendAction();render()
}
function buildingChoice(choice){
 if(gameOver||pendingBuilding===null)return;
 if(choice==='cancel'){pendingBuilding=null;render();return}
 if(choice==='discard'){
  if(market[pendingBuilding]?.municipalCard)return alert('Municipal buildings cannot be discarded.');
  const i=pendingBuilding,card=market[i],subsidy=card.coins,c=commitMarket(i);
  logEvent(players[turn].name+' discarded '+c.name+' for $'+subsidy+' subsidy');
  c.coins=0;pendingBuilding=null;spendAction();render()
 }
}
function endTurn(){tradeSalePending=false;
 if(setupDraft||gameOver)return;
 botPlans[turn]=null;botFailedZones[turn].clear();botLastSold[turn]=null;
 const ending=players[turn].name;
 if(actionStart)actionStart=null;
 snap();pendingCouncil=null;roadSegments=0;refreshMarket();turn=(turn+1)%players.length;actions=CONFIG.actions;mode='trade';selected=null;pendingBuilding=null;
 logEvent(ending+' ended turn → '+players[turn].name);
 render();
 if(players[turn].bot)setTimeout(botTurn,500)
}

function roadNetworkVertices(){
 const vertices=new Set();
 for(const key of roads){
  const [o,a,b]=key.split(':'),r=+a,c=+b;
  const ends=o==='H'?[[r,c],[r,c+1]]:[[r,c],[r+1,c]];
  ends.forEach(([rr,cc])=>vertices.add(rr+':'+cc));
 }
 return [...vertices].map(s=>s.split(':').map(Number))
}
function botRoadDistance(x){
 if(frontage(x)>0)return 0;
 const vertices=roadNetworkVertices();if(!vertices.length)return 99;
 // Approximate number of new road segments needed to reach an edge of this parcel.
 const corners=[[x.r,x.c],[x.r,x.c+1],[x.r+1,x.c],[x.r+1,x.c+1]];
 return Math.min(...corners.flatMap(([r,c])=>vertices.map(([rr,cc])=>Math.abs(r-rr)+Math.abs(c-cc))));
}
function botScoreParcel(x,pi){
 const roadDist=botRoadDistance(x);
 // Waterfront is valuable, but bots should develop TOWARD it rather than
 // teleport ownership tokens onto an isolated beach.
 let score=value(x)*3+(x.water?7:0);
 if(roadDist===0)score+=9;
 else if(roadDist===1)score+=6;
 else if(roadDist===2)score+=3;
 else score-=(roadDist-2)*2;
 // Parcels on the southward development frontier get some of the coast's
 // future value. This makes intermediate land useful as a corridor.
 const coastSteps=Math.max(0,(CONFIG.height-1)-x.r);
 score+=Math.max(0,4-coastSteps);
 for(let dr=-1;dr<=1;dr++)for(let dc=-1;dc<=1;dc++){
  if(!dr&&!dc)continue;
  const n=at(x.r+dr,x.c+dc);if(n&&n.building)score+=2
 }
 if(pi===0)score+=value(x)*2+(x.water?3:0);
 return score
}
function botDraft(){
 if(!setupDraft)return;
 const pi=draftOrder[draftPick];if(!players[pi].bot)return;
 const choices=parcels.filter(x=>!x.municipal&&!Number.isInteger(x.owner)).sort((a,b)=>botScoreParcel(b,pi)-botScoreParcel(a,pi));
 if(!choices.length)return;
 parcelClick(choices[0].id)
}
function botPlanKey(x,use,density){return x.id+'|'+use+'|'+density}
function chooseBotPlan(pi){
 const p=players[pi];let best=null;
 market.forEach((c,i)=>{
  if(!c)return;
  if(!c.municipalCard&&growthBlocked(c.use))return;
  const skip=i-(i<5?0:5);if(p.cash<skip)return;
  parcels.filter(x=>x.owner===pi&&!x.municipal).forEach(x=>{
   if(x.building&&!c.municipalCard){
    const oldDensity=x.buildingDensity||1;
    if(c.density<=oldDensity)return;
   }
   if(botFailedZones[pi].has(botPlanKey(x,c.use,c.density)))return;
   // Higher-density buildings still need their opposite-use neighbour prerequisite.
   if(c.density>1&&!c.municipalCard){
    const needUse=c.use==='residential'?'commercial':'residential',needDensity=c.density-1;
    let found=false;
    for(let dr=-1;dr<=1;dr++)for(let dc=-1;dc<=1;dc++){
     if(!dr&&!dc)continue;const n=at(x.r+dr,x.c+dc);
     if(n&&n.building&&(n.buildingUse||n.zone)===needUse&&(n.buildingDensity||1)>=needDensity)found=true
    }
    if(!found)return;
   }
   const roadNeed=Math.max(0,CONFIG.frontage[c.use][c.density]-frontage(x));
   const zoneNeeded=x.zone!==c.use||x.density<c.density;
   const yes=zoneNeeded?pipSupport(x,c.use,c.density):12;
   if(zoneNeeded&&yes<6)return;
   const coastEquity=x.water&&!c.municipalCard?c.density*2:0;
   const coastSupport=x.water&&zoneNeeded?2:0;
   const score=(c.municipalCard?value(x):CONFIG.buildPayout)+c.coins-skip+c.density*3-roadNeed*CONFIG.roadCost+coastEquity+coastSupport+(pi===0?value(x):0);
   if(!best||score>best.score)best={parcelId:x.id,cardId:c.id,use:c.use,density:c.density,score}
  })
 });
 botPlans[pi]=best;return best
}
function getBotPlanCard(plan){return market.find((c)=>c&&c.id===plan.cardId)}
function botBuildPlan(pi,plan){
 const x=parcels.find(q=>q.id===plan.parcelId),c=getBotPlanCard(plan);
 if(!x||!c)return false;
 const oldTurn=turn;turn=pi;const ok=legalBuild(x,c);turn=oldTurn;
 if(!ok)return false;
 const i=market.indexOf(c);mode='building';pendingBuilding=i;placeBuilding(x);botPlans[pi]=null;return true
}
function botZonePlan(pi,plan){
 const x=parcels.find(q=>q.id===plan.parcelId),c=getBotPlanCard(plan);
 if(!x||!c)return false;
 if(x.zone===plan.use&&x.density>=plan.density)return false;
 // Only ask Council once the planned building would be legal after the zoning change.
 const oldTurn=turn,oldZone=x.zone,oldDensity=x.density;
 turn=pi;x.zone=plan.use;x.density=plan.density;
 const buildable=legalBuild(x,c);
 x.zone=oldZone;x.density=oldDensity;turn=oldTurn;
 if(!buildable)return false;
 const support=pipSupport(x,plan.use,plan.density);if(support<6)return false;
 snap();x.zone=plan.use;x.density=plan.density;
 logEvent(players[pi].name+' rezoned '+x.id+' to '+plan.use+' '+('●'.repeat(plan.density))+' — '+support+'/12 border support');
 spendAction();render();return true
}
function botRoadPlan(pi,plan){
 const p=players[pi],x=parcels.find(q=>q.id===plan.parcelId);
 if(!x||p.cash<CONFIG.roadCost)return false;
 const target=CONFIG.frontage[plan.use][plan.density];
 if(frontage(x)>=target)return false;
 function edges(){
  return ['N','S','W','E'].map(side=>edgeKey(x.r,x.c,side))
   .filter(key=>!roads.has(key)&&edgeConnected(key))
 }
 let e=edges();if(!e.length)return false;
 mode='road';roadSegments=0;buildRoad(e[0]);
 // Second segment is used only while THIS planned parcel still needs frontage.
 if(roadSegments===1&&p.cash>=CONFIG.roadCost&&frontage(x)<target){
  e=edges();if(e.length)buildRoad(e[0])
 }
 return true
}
function botSpeculativeZone(pi){
 let best=null;
 parcels.filter(x=>x.owner===pi&&!x.municipal).forEach(x=>{
  for(const use of ['residential','commercial'])for(let density=1;density<=3;density++){
   if(x.zone===use&&x.density>=density)continue;
   if(density<=x.density)continue;
   const support=pipSupport(x,use,density);if(support<6)continue;
   const score=support*3+density*2+value(x);
   if(!best||score>best.score)best={x,use,density,support,score};
  }
 });
 if(!best)return false;
 snap();best.x.zone=best.use;best.x.density=best.density;
 logEvent(players[pi].name+' speculatively rezoned '+best.x.id+' to '+best.use+' '+('●'.repeat(best.density))+' — '+best.support+'/12 border support');
 spendAction();render();return true
}
function botDiscard(pi){
 let best=-1,bestScore=0;
 market.forEach((c,i)=>{
  if(!c||c.municipalCard)return;
  const skip=i-(i<5?0:5);if(players[pi].cash<skip)return;
  const net=c.coins-skip,blocked=growthBlocked(c.use);
  // Normally discard only for a profitable subsidy. During a growth freeze,
  // clear blocked cards even at zero net value so the market cannot stall.
  const score=blocked?(100-skip*5+c.coins):net;
  if((blocked||net>0)&&score>bestScore){best=i;bestScore=score}
 });
 if(best<0)return false;
 mode='building';pendingBuilding=best;buildingChoice('discard');return true
}
function botRoadTowardOwned(pi){
 const p=players[pi];if(p.cash<CONFIG.roadCost)return false;
 const targets=parcels.filter(x=>x.owner===pi&&!x.municipal&&frontage(x)===0);
 if(!targets.length)return false;
 let best=null;
 for(const x of targets){
  for(let r=0;r<=CONFIG.height;r++)for(let c=0;c<=CONFIG.width;c++){
   for(const o of ['H','V']){
    if(o==='H'&&c>=CONFIG.width)continue;
    if(o==='V'&&r>=CONFIG.height)continue;
    const key=o+':'+r+':'+c;if(roads.has(key)||!edgeConnected(key))continue;
    const [_,aa,bb]=key.split(':'),rr=+aa,cc=+bb;
    const ends=o==='H'?[[rr,cc],[rr,cc+1]]:[[rr,cc],[rr+1,cc]];
    const dist=Math.min(...ends.map(e=>Math.abs(e[0]-x.r)+Math.abs(e[1]-x.c)));
    if(!best||dist<best.dist)best={key,dist,target:x}
   }
  }
 }
 if(!best)return false;
 mode='road';roadSegments=0;buildRoad(best.key);
 // Continue the same road action toward the stranded ownership token.
 if(roadSegments===1&&p.cash>=CONFIG.roadCost&&frontage(best.target)===0){
  let next=null;
  for(let r=0;r<=CONFIG.height;r++)for(let c=0;c<=CONFIG.width;c++)for(const o of ['H','V']){
   if(o==='H'&&c>=CONFIG.width)continue;if(o==='V'&&r>=CONFIG.height)continue;
   const key=o+':'+r+':'+c;if(roads.has(key)||!edgeConnected(key))continue;
   const [_,aa,bb]=key.split(':'),rr=+aa,cc=+bb;
   const ends=o==='H'?[[rr,cc],[rr,cc+1]]:[[rr,cc],[rr+1,cc]];
   const dist=Math.min(...ends.map(e=>Math.abs(e[0]-best.target.r)+Math.abs(e[1]-best.target.c)));
   if(!next||dist<next.dist)next={key,dist}
  }
  if(next)buildRoad(next.key)
 }
 return true
}
function botAcquire(pi){
 const p=players[pi];if(p.tokens<1)return false;
 let choices=parcels.filter(x=>!x.municipal&&!Number.isInteger(x.owner)&&value(x)<=p.cash&&x.id!==botLastSold[pi]);
 if(!choices.length)return false;
 // Prefer fresh land first, then zoned parcels that do not already contain a private building.
 // Buying an already-built parcel is only a fallback when there is no better land to develop.
 const tier=x=>x.zone==='greenfield'&&!x.building?2:(!x.building?1:0);
 choices.sort((a,b)=>tier(b)-tier(a)||botScoreParcel(b,pi)-botScoreParcel(a,pi));
 mode='trade';parcelClick(choices[0].id);return true
}
function botStrategicSwap(pi){
 const p=players[pi];
 if(p.tokens>0||actions<1)return false;
 const owned=parcels.filter(x=>x.owner===pi&&!x.municipal);
 if(!owned.length)return false;
 let best=null;
 // Evaluate a swap by the DEVELOPMENT it unlocks, not just raw parcel value.
 // A mature holding can be worth selling when a new parcel creates a legal
 // zoning/building path from the current market.
 for(const target of parcels.filter(x=>!x.municipal&&!Number.isInteger(x.owner))){
  const targetValue=value(target);
  for(const sold of owned){
   if(target.id===botLastSold[pi])continue;
   const saleValue=value(sold);
   if(p.cash+saleValue<targetValue)continue;
   for(const c of market){
    if(!c||(!c.municipalCard&&growthBlocked(c.use)))continue;
    const i=market.indexOf(c),skip=i-(i<5?0:5);
    if(p.cash+saleValue-targetValue<skip)continue;
    if(target.building&&!c.municipalCard&&(c.density<=(target.buildingDensity||1)))continue;
    if(c.density>1&&!c.municipalCard){
     const needUse=c.use==='residential'?'commercial':'residential',needDensity=c.density-1;
     let found=false;
     for(let dr=-1;dr<=1;dr++)for(let dc=-1;dc<=1;dc++){
      if(!dr&&!dc)continue;const n=at(target.r+dr,target.c+dc);
      if(n&&n.building&&(n.buildingUse||n.zone)===needUse&&(n.buildingDensity||1)>=needDensity)found=true
     }
     if(!found)continue;
    }
    const zoneNeeded=target.zone!==c.use||target.density<c.density;
    const support=zoneNeeded?pipSupport(target,c.use,c.density):12;
    if(zoneNeeded&&support<6)continue;
    const roadNeed=Math.max(0,CONFIG.frontage[c.use][c.density]-frontage(target));
    if(p.cash+saleValue-targetValue<skip+roadNeed*CONFIG.roadCost)continue;
    const development=(c.municipalCard?value(target):CONFIG.buildPayout)+c.coins-skip+c.density*3-roadNeed*CONFIG.roadCost+(target.water&&!c.municipalCard?c.density*2:0);
    // Keep some respect for the value being surrendered, but don't require
    // the empty destination parcel itself to be +4 better.
    const score=development+botScoreParcel(target,pi)*0.15-botScoreParcel(sold,pi)*0.1;
    if(!best||score>best.score)best={sold,target,score};
   }
  }
 }
 // If no market-driven development path exists, retain the old conservative
 // parcel-for-parcel swap test.
 if(!best){
  for(const target of parcels.filter(x=>!x.municipal&&!Number.isInteger(x.owner))){
   const targetValue=value(target),targetScore=botScoreParcel(target,pi);
   for(const sold of owned){
    if(target.id===botLastSold[pi])continue;
    const saleValue=value(sold);if(p.cash+saleValue<targetValue)continue;
    const soldScore=botScoreParcel(sold,pi);if(targetScore<soldScore+4)continue;
    const score=targetScore-soldScore;if(!best||score>best.score)best={sold,target,score};
   }
  }
 }
 if(!best)return false;
 botLastSold[pi]=best.sold.id;
 mode='trade';parcelClick(best.sold.id);
 if(tradeSalePending&&p.tokens>0&&value(best.target)<=p.cash&&!Number.isInteger(best.target.owner))parcelClick(best.target.id);
 return true
}
function botAct(){
 const pi=turn;
 let plan=botPlans[pi];
 if(plan&&!getBotPlanCard(plan))plan=botPlans[pi]=null;
 if(!plan)plan=chooseBotPlan(pi);
 if(plan){
  if(botBuildPlan(pi,plan))return true;
  if(botRoadPlan(pi,plan))return true;
  if(botZonePlan(pi,plan))return true;
  // Plan became impossible; abandon it rather than wasting the turn.
  botPlans[pi]=null;
 }
 // If normal development is blocked, infrastructure should grow toward
 // ownership tokens that are stranded away from the road network.
 if(botSpeculativeZone(pi))return true;
 if(botRoadTowardOwned(pi))return true;
 // If a token is still available, claim land rather than ending an empty turn.
 if(botAcquire(pi))return true;
 // A profitable discard is useful if it can raise cash.
 if(botDiscard(pi))return true;
 // With all tokens committed, relocate one only when a clearly better parcel is available.
 if(botStrategicSwap(pi))return true;
 // Holding land is better than meaningless buy/sell churn. Log the state
 // when a bot has no productive action so playtests can distinguish a rational
 // pass from an AI blind spot without changing strategy.
 const bp=players[pi],ownedCount=parcels.filter(x=>x.owner===pi).length;
 const legalMarket=market.filter(c=>c&&parcels.some(x=>{const oldTurn=turn;turn=pi;const ok=legalBuild(x,c);turn=oldTurn;return ok})).length;
 const affordableLand=parcels.filter(x=>!x.municipal&&!Number.isInteger(x.owner)&&value(x)<=bp.cash).length;
 logEvent(bp.name+' PASS — '+ownedCount+'/'+CONFIG.tokens+' tokens used · '+bp.cash+' dollars cash · '+legalMarket+' legal market cards · '+affordableLand+' affordable open parcels · no productive AI action');
 return false
}
function botTurn(){
 if(setupDraft||gameOver||!players[turn].bot)return;
 let guard=0;
 function step(){
  if(!players[turn].bot)return;
  if(actions<=0||guard++>3){endTurn();return}
  const before=actions;
  if(!botAct()||actions===before){endTurn();return}
  setTimeout(step,450)
 }
 step()
}
render();
if(setupDraft&&players[draftOrder[draftPick]].bot)setTimeout(botDraft,400);
