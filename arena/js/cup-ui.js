'use strict';
function ArenaCupUI({$,show,svg,use,art,start,home}) {
  const C=ArenaCup, key='chengfa-arena-cup-v1', page=$('cupPage'), dialog=$('cupDialog');
  const actions=document.createElement('div');
  actions.id='cupActions';
  actions.className='cupBar';
  $('results').append(actions);
  let cup=null, warning='', active=null;
  const escape=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  const name=i=>escape(cup.players[i]);
  const pair=m=>m.slots.map(name).join(' 對 ');
  const find=id=>cup.matches.find(m=>m.id===id);
  const hint=()=>warning?'<p role="alert" class="cupWarning">'+warning+'</p>':'';
  function save() {
    try {
      localStorage.setItem(key,JSON.stringify(cup));
      warning='';
    } catch { warning='無法存檔，重新整理可能遺失進度。請留在本頁完成比賽。'; }
  }
  function open() {
    if(!cup) {
      try {
        const raw=localStorage.getItem(key);
        cup=C.restore(raw);
        if(raw!==null&&!cup) warning='存檔損壞，重新抽籤會取代舊存檔。';
      } catch { warning='無法讀取存檔，請留在本頁完成比賽。'; }
    }
    if(cup) board();
    else setup();
  }
  $('cupOpen').onclick=open;
  function cupAgain() {
    if(confirm('帶入本次名單和設定再辦一次？重新抽籤後才會取代原比賽。')) setup(cup);
  }
  function setup(previous) {
    show('cupPage');
    page.innerHTML=`<section class="board cupPanel cupSetup">
      <h2>🏆 班級比賽</h2>${hint()}
      <div class="cupBar"><label>人數 <input id="cupSize" type="number" min="2" max="16" value="8"></label>
      <label>遊戲 <select id="cupGame"><option value="tug">拔河</option><option value="tree">種果樹</option></select></label>
      <label>題型 <select id="cupMode">${$('mode').innerHTML}</select></label>
      <label>選項數 <select id="cupCount"><option>2</option><option selected>3</option><option>4</option></select></label></div>
      <p>乘法範圍（雙方相同，沒有起跑優惠）</p>
      <div class="row tables" id="cupTables">${Array.from({length:8},(_,i)=>`<button aria-pressed="${[2,4,5,8].includes(i+2)}">${i+2}</button>`).join('')}</div>
      <p>請用座號或綽號，不要寫全名。每人最多 6 字。</p>
      <div id="roster"></div><p id="estimate"></p><p id="cupError" role="alert"></p>
      <div class="cupBar"><button id="cupHome">回選單</button><button class="primary" id="draw">抽籤</button></div></section>`;
    $('cupHome').onclick=home;
    const size=$('cupSize'), roster=$('roster'), error=$('cupError');
    if(previous) {
      const {game,mode,count,tables}=previous.settings;
      size.value=previous.players.length;
      $('cupGame').value=game;
      $('cupMode').value=mode;
      $('cupCount').value=count;
      for(const b of $('cupTables').children) b.setAttribute('aria-pressed',tables.includes(+b.textContent));
    }
    const fields=Array.from({length:16},(_,i)=>{
      const input=document.createElement('input');
      input.value=previous?.players[i] ?? (i+1)+'號';
      input.setAttribute('aria-label','選手 '+(i+1));
      input.autocomplete='off';
      return input;
    });
    function resize() {
      const n=size.valueAsNumber;
      error.textContent='';
      if(!Number.isInteger(n)||n<2||n>16) {
        error.textContent='請輸入 2～16 的整數人數';
        $('estimate').textContent='';
        return false;
      }
      roster.replaceChildren(...fields.slice(0,n));
      $('estimate').textContent=`${n-1} 場 × 最多 2 分鐘，預估 ${2*(n-1)} 分鐘內（不含換人和加賽）`;
      return true;
    }
    size.oninput=resize;
    resize();
    const selected=()=>[...$('cupTables').querySelectorAll('[aria-pressed=true]')].map(b=>+b.textContent);
    for(const b of $('cupTables').children) b.onclick=()=>{
      const on=b.getAttribute('aria-pressed')==='true';
      if(!on || selected().length>1) b.setAttribute('aria-pressed',!on);
    };
    $('draw').onclick=()=>{
      if(!resize()) return;
      try {
        cup=C.create({names:[...roster.children].map(i=>i.value),settings:{
          game:$('cupGame').value,mode:$('cupMode').value,count:+$('cupCount').value,tables:selected()}});
      } catch(e) { error.textContent=e.message; return; }
      save();
      board();
    };
  }

  function card(m,next) {
    const label={bye:'輪空',play:'勝',judge:'裁定',extra:'加賽',absent:'晉級'};
    const rows=m.slots.map(i=>{
      const win=i!==null&&i===m.winner;
      return `<div class="cupSlot ${win?'won':''}"><b>${i===null?(m.bye?'—':'待定'):name(i)}</b>
        ${win?'<small>✓ '+label[m.how]+'</small>':''}</div>`;
    }).join('');
    return `<div class="branch"><article class="duel ${m.id===next?'upNext':''}">
      <span>${m.id}</span><div>${rows}</div></article></div>`;
  }
  function board() {
    active=null;
    show('cupPage');
    const next=C.next(cup), last=cup.matches.at(-1).round;
    const rounds=Array.from({length:last},(_,i)=>{
      const title=i===last-1?'決賽':i===last-2?'準決賽':'第 '+(i+1)+' 輪';
      return `<section class="cupRound"><h3>${title}</h3><div>${cup.matches.filter(m=>m.round===i+1).map(m=>card(m,next)).join('')}</div></section>`;
    });
    const played=cup.matches.filter(m=>!m.bye&&m.winner!==null).length;
    page.innerHTML=`<div id="bracket">
      <div class="cupBar cupNav"><strong>🏆 小島盃</strong><span>${cup.settings.game==='tree'?'種果樹':'拔河'}　${played} / ${cup.players.length-1} 場</span>
      <button id="cupHome">回選單</button>${cup.locked?'':'<button id="redraw">重抽</button>'}<button id="manage">老師處理</button>${next?'':'<button id="cupAgain">再辦一次</button>'}</div>
      ${hint()}<div class="cupBar callout">${svg(use('star'))}<strong>${next?'下一場：'+pair(find(next)):'冠軍：'+name(C.result(cup).champion)}</strong>${svg(use('shell'))}
      <button class="primary" id="beginCup">${next?'開始比賽':'看頒獎'}</button></div>
      <div id="rounds">${rounds.join('')}</div></div>`;
    $('cupHome').onclick=home;
    if(!cup.locked) $('redraw').onclick=()=>{
      cup=C.create({names:cup.players,settings:cup.settings});
      save();
      board();
    };
    if(!next) $('cupAgain').onclick=cupAgain;
    $('manage').onclick=()=>manage(next||cup.matches.at(-1).id);
    $('beginCup').onclick=()=>next?ready(find(next)):podium();
  }
  function ready(m) {
    active=m;
    page.innerHTML=`<section class="board cupPanel"><h2>第 ${m.id} 場・請就位</h2>
      <div class="cupSides">${art.map((a,i)=>`<div>${svg(use(a))}${i?'右邊・貝殼':'左邊・海星'}<strong>${name(m.slots[i])}</strong></div>`).join('')}</div>
      <div class="cupBar"><button id="cancelCup">回對戰表</button><button id="ready" class="primary">準備好了</button></div></section>`;
    $('cancelCup').onclick=board;
    $('ready').onclick=()=>play(false);
  }
  function play(extra) {
    if(!cup.locked) {
      cup.locked=true;
      save();
    }
    const {game,mode,tables,count}=cup.settings;
    start({game:extra?'extra':game,mode,players:[0,1].map(()=>({tables:[...tables],count,bonus:0}))},
      active.slots.map(i=>cup.players[i]));
  }
  function finish(s) {
    const m=active;
    actions.replaceChildren();
    function button(label,fn) {
      const b=document.createElement('button');
      b.className='primary';
      b.textContent=label;
      b.onclick=()=>{
        if(active!==m||b.parentNode!==actions) return;
        actions.replaceChildren();
        fn();
      };
      actions.append(b);
    }
    function advance(side,how) {
      C.report(cup,m.id,side,how);
      save();
      board();
      if(C.result(cup)) podium();
    }
    if(s.winner!==null) button('回對戰表',()=>advance(s.winner,s.game==='extra'?'extra':'play'));
    else if(s.game!=='extra') button('開始 30 秒加賽',()=>play(true));
    else {
      $('winner').textContent='再度平手，請老師選擇晉級者';
      m.slots.forEach((i,side)=>button(cup.players[i]+' 晉級',()=>advance(side,'judge')));
    }
  }
  function podium() {
    const r=C.result(cup);
    page.innerHTML=`<section class="board cupPanel podium"><h2>🏆 小島盃・頒獎典禮</h2>${hint()}
      <div class="cupBar">${svg(use('star'))}<strong>冠軍　${name(r.champion)}</strong>${svg(use('shell'))}</div>
      <p>亞軍　${name(r.second)}</p>
      ${r.third.length?`<p>${r.third.length===2?'並列':''}第三　${r.third.map(name).join('、')}</p>`:''}
      <p>謝謝每一位選手，大家都辛苦了！</p><button id="seeBoard" class="primary">回對戰表</button> <button id="cupAgain">再辦一次</button></section>`;
    $('cupAgain').onclick=cupAgain;
    $('seeBoard').onclick=board;
  }
  function manage(id) {
    const m=find(id), next=C.next(cup);
    const options=cup.matches.filter(x=>!x.bye&&(x.winner!==null||x.id===next));
    dialog.innerHTML=`<h2>老師處理</h2><label>場次<select id="pickMatch">${options.map(x=>
      `<option value="${x.id}" ${x.id===id?'selected':''}>第 ${x.id} 場　${pair(x)}</option>`).join('')}</select></label>
      <div class="cupBar">${m.winner===null?m.slots.map((i,j)=>`<button id="abs${j}">${name(i)} 缺席</button>`).join(''):
        `<button id="judge">改判 ${name(m.slots.find(i=>i!==m.winner))} 晉級</button><button id="replay">重打</button>`}</div>
      <hr><div class="cupBar"><button id="clearCup">清除比賽</button><button id="closeCup">關閉</button></div>`;
    if(!dialog.open) dialog.showModal();
    $('pickMatch').onchange=e=>manage(+e.target.value);
    $('closeCup').onclick=()=>dialog.close();
    $('clearCup').onclick=()=>{
      if(!confirm('清除本次比賽的名單、籤表與所有賽果？')) return;
      try { localStorage.removeItem(key); warning=''; }
      catch { warning='無法清除裝置存檔，舊比賽可能仍在。'; }
      cup=null;
      dialog.close();
      setup();
    };
    function change(side,how) {
      const list=C.affected(cup,id).map(k=>'第 '+k+' 場 '+find(k).slots.map(i=>cup.players[i]).join(' 對 '));
      const action=how?'讓 '+cup.players[m.slots[side]]+' 晉級':'重打';
      if(!confirm('第 '+id+' 場確定'+action+'？'+(list.length?'\n將清除以下賽果：\n'+list.join('\n'):''))) return;
      if(m.winner!==null) C.reset(cup,id);
      if(how) C.report(cup,id,side,how);
      save();
      dialog.close();
      board();
    }
    if(m.winner===null) [0,1].forEach(i=>$('abs'+i).onclick=()=>change(1-i,'absent'));
    else {
      $('judge').onclick=()=>change(1-m.slots.indexOf(m.winner),'judge');
      $('replay').onclick=()=>change(null,null);
    }
  }
  return {get cup(){return cup;},board,finish};
}
