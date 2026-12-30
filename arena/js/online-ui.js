(()=>{
  'use strict';
  const R=ArenaRoom,N=ArenaNet,$=id=>document.getElementById(id),box=$('online');
  const now=()=>Math.floor(performance.now());
  const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
  const button=(id,label,cls='')=>`<button id="on-${id}" class="${cls}">${label}</button>`;
  const home=button('home','回到同機對戰'),back=button('back','返回');
  const notice='會用外部連線服務讓裝置互相找到，只傳綽號和作答。';
  const service='連不上服務，可能是學校網路擋住。請確認網路後再試。';
  const ended='房間結束了，這局不算';
  const sides=kind=>kind==='team'?['紅隊','藍隊']:['海星隊','貝殼隊'];
  const animals=['海豚','小貓','小熊','海獺','小鹿','企鵝'];
  const pick=n=>Math.floor(Math.random()*n);
  let name=animals[pick(animals.length)]+(10+pick(90)),code='',token,room,owner,net,uplink,qr='',last='',timer,limit,retry,until=0,joined=false;
  const clients=new Map();
  function identity(){
    if(token) return token;
    token=N.uid();
    try{
      token=sessionStorage.getItem('arena-tab')||token;
      sessionStorage.setItem('arena-tab',token);
    }catch{}
    return token;
  }
  // 計時、繩結與平均分數會持續更新，保留手指正在按的按鈕。
  function update(parent,next){
    for(let i=0;i<next.childNodes.length;i++){
      const old=parent.childNodes[i],fresh=next.childNodes[i];
      if(!old) parent.append(fresh.cloneNode(true));
      else if(old.nodeName!==fresh.nodeName||old.id!==fresh.id||
        old.dataset?.qid!==fresh.dataset?.qid||old.dataset?.switch!==fresh.dataset?.switch||
        old.dataset?.kick!==fresh.dataset?.kick) old.replaceWith(fresh.cloneNode(true));
      else if(old.nodeType===3){
        if(old.data!==fresh.data) old.data=fresh.data;
      }else if(!old.isEqualNode(fresh)){
        for(const attr of [...old.attributes]) if(!fresh.hasAttribute(attr.name)) old.removeAttribute(attr.name);
        for(const attr of fresh.attributes) if(old.getAttribute(attr.name)!==attr.value) old.setAttribute(attr.name,attr.value);
        update(old,fresh);
      }
    }
    while(parent.childNodes.length>next.childNodes.length) parent.lastChild.remove();
  }
  function show(html,mode=''){
    if(room?.serviceDown) html+='<div role="status" class="on-service">連線服務中斷，已加入的人可以繼續，新加入可能要等一下</div>';
    box.hidden=false;
    $('tools').hidden=$('menu').hidden=true;
    if(html===last) return;
    last=html;
    if(mode&&mode===box.className){
      const template=document.createElement('template');
      template.innerHTML=html;
      update(box,template.content);
    }else{
      box.className=mode;
      box.innerHTML=html;
    }
  }
  function disconnect(){
    clearTimeout(limit);
    clearTimeout(retry);
    clearInterval(timer);
    net?.close();
    net=uplink=null;
  }
  function leave(){
    if(room) for(const c of clients.values()) c.send({type:'bye'});
    else uplink?.send({type:'leave'});
    const old=net;
    net=null;
    disconnect();
    setTimeout(()=>old?.close(),200);
    clients.clear();
    room=owner=null;
    joined=false;
    until=0;
    qr='';
  }
  function menu(){
    leave();
    show(`<h2>🌐 線上挑戰</h2><p>${notice}</p><div class="on-stack">
      ${button('join','加入房間','primary')}${button('duel','開一對一')}${button('team','開全班拔河（老師）')}</div>${home}`);
  }
  function form(){
    show(`<h2>加入房間</h2><p>${notice}</p>
      <label>房號 <input id="on-code" inputmode="numeric" maxlength="4" placeholder="4 位數" value="${code}" autocomplete="off"></label>
      <label>綽號 <input id="on-name" maxlength="6" value="${esc(name)}" autocomplete="off"></label>
      <p id="on-hint">不要寫全名，直接用小動物也可以！</p>${back}${button('enter','加入','primary')}`);
    $('on-code').oninput=e=>e.target.value=e.target.value.replace(/\D/g,'').slice(0,4);
    $('on-name').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing) $('on-enter').click()};
  }
  function setup(kind){
    show(`<h2>${kind==='team'?'全班紅藍拔河':'一對一'}</h2>
      ${kind==='duel'?'<label>遊戲 <select id="on-game"><option value="tug">拔河</option><option value="tree">種果樹</option></select></label>':
      '<label>時間 <select id="on-seconds"><option>120</option><option>180</option></select> 秒</label><p>比每人平均得分，領先 6 分就贏！</p>'}
      <fieldset><legend>選乘法範圍</legend>${[2,3,4,5,6,7,8,9].map(n=>`<label><input type="checkbox" value="${n}" ${[2,4,5,8].includes(n)?'checked':''}>${n}</label>`).join('')}</fieldset>
      <label>題型 <select id="on-mode"><option value="forward">選答案</option><option value="reverse">選算式</option><option value="mixed">混合</option></select></label>
      <label>選項數 <select id="on-count"><option>2</option><option selected>3</option><option>4</option></select></label>
      <p id="on-hint"></p>${back}${button('create','開房間','primary')}`);
    $('on-create').onclick=()=>{
      const tables=[...box.querySelectorAll(':checked')].filter(e=>e.tagName==='INPUT').map(e=>+e.value);
      if(!tables.length){$('on-hint').textContent='請至少選一個數字';return}
      const settings={tables,game:$('on-game')?.value,seconds:Number($('on-seconds')?.value)||120,
        count:+$('on-count').value,mode:$('on-mode').value};
      room=R.create({kind,settings},now());
      if(kind==='duel') owner=R.join(room,{name,token:identity()},now()).id;
      host();
    };
  }
  function failure(message,again=false){
    leave();
    show(`<h2>${esc(message)}</h2>${again?button('retry','再試一次'):button('join','重新輸入房號')}${back}${home}`);
  }
  function host(attempt=0){
    disconnect();
    if(attempt>=10) return failure(service);
    const active=room;
    code=String(1000+pick(9000));
    show('<h2>正在開房間…</h2>'+back);
    limit=setTimeout(()=>failure(service),15000);
    const current=N.open(true,code,{
      ready(){
        if(net!==current) return;
        clearTimeout(limit);
        if(active.ready) return;
        active.ready=true;
        sync();
        timer=setInterval(sync,100);
        N.qr(code).then(src=>{if(net===current){qr=src;sync()}});
      },
      service(online){
        if(net!==current) return;
        active.serviceDown=!online;
        sync();
      },
      error(reason){
        if(net!==current) return;
        if(reason==='collision'&&!room.ready) host(attempt+1);
        else failure(service);
      },
      drop(c){
        if(net!==current||clients.get(c.id)!==c) return;
        clients.delete(c.id);
        R.offline(room,c.id,now());
        sync();
      },
      data(c,m){
        if(net!==current) return;
        const t=now();
        if(m.type==='join'&&!c.id){
          const result=R.join(room,m,t);
          if(!result.ok){reject(c,result.reason);return}
          c.id=result.id;
          const prior=clients.get(c.id);
          clients.set(c.id,c);
          if(prior) reject(prior,'已在另一個分頁加入');
        }else if(clients.get(c.id)!==c) return;
        else if(m.type==='leave'){c.close();return}
        else if(m.type==='answer'){
          const {round,qid,index}=m;
          R.answer(room,c.id,{round,qid,index},t);
        }else return;
        sync();
      }
    });
    net=current;
  }
  function reject(c,message){
    c.send({type:'error',message});
    setTimeout(()=>c.close(),200);
  }
  function sync(){
    if(!room) return;
    const t=now();
    R.tick(room,t);
    for(const [id,c] of clients){
      const v=R.view(room,id,t);
      if(!v) continue;
      const key=[v.phase,v.round,v.paused,v.waiting,v.me.side,v.me.attempts,v.q?.qid,Math.ceil(v.countdownMs/1000)].join('/');
      if(key!==c.key||t-c.sent>=(v.phase==='play'?250:1500)){
        c.send({type:'state',view:v});
        c.sent=t;c.key=key;
      }
    }
    if(room.phase==='lobby') lobby();
    else if(owner) play(R.view(room,owner,t));
    else teacher(R.board(room,t));
  }
  function connect(){
    disconnect();
    show(`<h2>${until?'重新連線中…':'正在加入房間…'}</h2>${back}`);
    function lost(reason){
      if(net!==current) return;
      disconnect();
      if(!joined&&!until) return failure(reason==='missing'?'找不到房間 '+code+'，請確認房號。':service);
      if(!until) until=now()+30000;
      if(now()>=until) return failure(ended+'。30 秒內無法重新連線，請確認房主還在。',true);
      show('<h2>重新連線中…</h2>'+back);
      retry=setTimeout(connect,Math.min(1000,until-now()));
    }
    const current=N.open(false,code,{
      ready(c){
        if(net!==current) return;
        uplink=c;
        c.send({type:'join',token:identity(),name});
        clearInterval(timer);
        timer=setInterval(()=>c.send({type:'ping'}),1500);
      },
      data(c,m){
        if(net!==current||c!==uplink) return;
        clearTimeout(limit);
        if(m.type==='bye') return failure(ended);
        if(m.type==='error') return failure(m.message);
        joined=true;until=0;
        play(m.view);
      },
      error:lost,drop:()=>lost('missing')
    });
    net=current;
    limit=setTimeout(()=>lost(N.local?'missing':'service'),Math.min(N.local?1300:12000,until?Math.max(1,until-now()):Infinity));
  }
  const exit=button('back','離開房間');
  function lobby(){
    const all=Object.values(room.players),team=room.kind==='team';
    const missing=R.missingSides(room),ready=!missing.length;
    const reason=missing.map(i=>sides(room.kind)[i]).join('、');
    show(`<div class="on-invite"><div>房號 <strong id="on-number">${code}</strong></div>
      ${qr?`<img alt="掃碼加入" src="${qr}">`:''}</div>
      <p>${team?'點綽號可換隊，每隊至少 1 人':'等待兩位玩家到齊'} ・ ${all.length} / ${team?40:2} 人</p>
      <div class="on-lists">${sides(room.kind).map((label,i)=>{
        const group=all.filter(p=>p.side===i);
        return `<section><h3>${label} · ${group.length} 人</h3><div class="on-roster">${group.map(p=>
          `<div><button data-switch="${p.id}" ${team?'':'disabled'}>${esc(p.name)}${p.off===null?'':' (離線)'}</button>
          ${p.id===owner?'':`<button data-kick="${p.id}" aria-label="移出 ${esc(p.name)}">×</button>`}</div>`).join('')}</div></section>`
      }).join('')}</div>
      ${exit}<button id="on-start" class="primary" ${ready?'':'disabled'}>開始比賽</button>
      ${ready?'':`<small role="status">${reason}還沒有人在線</small>`}`,'on-lobby');
  }
  function scene(v,team=v.kind==='team'){
    if(v.heights) return `<div class="on-trees">${v.heights.map((n,i)=>`<div>${sides('duel')[i]} <span>${'🌴'.repeat(n)}</span> ${n} / 6</div>`).join('')}</div>`;
    const x=300+Math.max(-6,Math.min(6,v.rope))*35;
    return `<svg class="on-sea" viewBox="0 0 600 110" role="img" aria-label="繩結位置">
      <path d="M0 95Q45 60 136 95T320 95T490 95T660 95V110H0Z" fill="#64d9e7"/>
      ${team?`<path d="M80 58H${x}" stroke="#dc2438" stroke-width="14"/>
      <path d="M${x} 58H520" stroke="#1266d6" stroke-width="14"/>`:`<path d="M80 58H520" stroke="#915329" stroke-width="12" stroke-linecap="round"/>
      <path d="M80 56H520" stroke="#ffd480" stroke-width="6" stroke-dasharray="9 3"/>`}
      <path d="M300 18V99" stroke="#154764" stroke-width="4" stroke-dasharray="6"/>
      ${team?['#dc2438','#1266d6'].map((color,i)=>`<g transform="translate(${i?550:50} 53)">
        <circle r="44" fill="${color}" stroke="#183954" stroke-width="3"/>
        <ellipse cy="5" rx="32" ry="26" fill="white"/><use href="#face" y="5"/>
      </g>`).join(''):'<use href="#star" x="50" y="53"/><use href="#shell" x="550" y="53"/>'}
      <path transform="translate(${x},58)" d="M-10 -14H10V36L0 27L-10 36Z" fill="${team?'#ffdf57':'#f74552'}" stroke="#963452" stroke-width="3"/>
    </svg>`;
  }
  function controls(v){
    if(!room) return exit;
    if(v.phase==='end') return exit+button('again','再玩一次','primary');
    return button('pause',v.paused?'繼續':'暫停')+button('stop','結束這局')+exit;
  }
  const clock=v=>`<time>${Math.ceil(v.remainingMs/1000)} 秒</time>`;
  function waiting(v){
    if(v.waiting==='duel') return '對方離線，等候重新連線（30 秒）';
    if(v.waiting==='team') return room?(v.sides.every(s=>s.active)?'隊員已回來，按繼續比賽':'整隊離線已暫停，等人回來按繼續，或結束這局'):'比賽暫停，等老師繼續';
    if(v.paused) return '比賽暫停';
    return v.phase==='countdown'?'準備好！ '+Math.ceil(v.countdownMs/1000):'';
  }
  const title=(v,kind)=>['offline','stopped'].includes(v.reason)?'這局不算':v.winner===null?'平手！':sides(kind)[v.winner]+'獲勝！';
  const review=rows=>rows.map(x=>`<p>${esc(x.equation)}　${esc(x.chant)}（${x.n} 次）</p>`).join('');
  function teacher(v){
    const end=v.phase==='end';
    show(`<h2>${end?title(v,'team'):waiting(v)||'全班紅藍拔河'}　${end?'':clock(v)}</h2>
      <div class="on-stats">${v.sides.map((s,i)=>`<div>${sides('team')[i]}　${s.active} / ${s.total} 人<br>平均 ${s.average.toFixed(2)} 分</div>`).join('')}</div>
      ${end?`<h3>全班答對 ${v.totalCorrect} 題</h3>${v.review.length?'<h3>一起念口訣</h3>'+review(v.review):''}`:scene(v,true)+'<p>平均領先 6 分獲勝</p>'}
      ${controls(v)}`,'on-teacher');
  }
  function play(v){
    const m=v.me,who=`<b class="on-side${m.side}">${sides(v.kind)[m.side]} · ${esc(m.name)}</b>`;
    if(v.phase==='lobby') return show(`<h2>${who}</h2><p>已加入房間 ${code}，等房主開始！</p>${exit}`);
    if(v.result) return show(`<h2>${v.kind==='duel'?title(v.result,v.kind):v.result.reason==='stopped'?'這局不算':'挑戰完成！'}</h2>
      <p>${who}　答對 ${m.correct} 題</p>${v.result.review.length?(v.kind==='team'?'<h3>我的錯題</h3>':'我的錯題')+review(v.result.review):''}${controls(v)}`);
    const q=v.q,f=m.feedback,msg=waiting(v);
    const actions=q?q.options.map((o,i)=>`<button data-choice="${i}" data-round="${v.round}" data-qid="${q.qid}">${esc(o)}</button>`).join(''):'';
    show(`<div class="on-line">${who}<span>答對 ${m.correct} 題</span>${clock(v)}</div>
      ${scene(v)}
      ${msg?`<h2>${msg}</h2>`:f?`<h2>${f.ok?'答對了！':'一起念'} ${esc(f.equation)}</h2><p>${esc(f.chant)}</p>`:
        `<h2>${esc(q?.text||'')}</h2><div class="on-options">${actions}</div>`}
      <footer>${controls(v)}</footer>`,'on-play');
  }
  box.addEventListener('click',e=>{
    const b=e.target.closest('button');
    if(!b||b.disabled||!box.contains(b)) return;
    const d=b.dataset,t=now();
    if(d.choice!==undefined){
      const answer={round:+d.round,qid:+d.qid,index:+d.choice};
      if(room){R.answer(room,owner,answer,t);sync()}
      else uplink?.send({type:'answer',...answer});
      return;
    }
    if(d.kick){
      const c=clients.get(d.kick);
      if(c) reject(c,'已被房主移出');
      clients.delete(d.kick);
      R.kick(room,d.kick,t);
      sync();return;
    }
    if(d.switch){
      R.setSide(room,d.switch,1-room.players[d.switch].side,t);sync();return;
    }
    switch(b.id.slice(3)){
      case 'back':menu();break;
      case 'home':
        leave();box.hidden=true;last='';$('tools').hidden=$('menu').hidden=false;
        if(/^#room=/.test(location.hash)) history.replaceState(null,'',location.href.split('#')[0]);
        break;
      case 'join':form();break;
      case 'enter':
        code=$('on-code').value;
        if(!/^\d{4}$/.test(code)){$('on-hint').textContent='請輸入 4 位數房號';return}
        name=$('on-name').value.trim()||name;
        connect();break;
      case 'retry':connect();break;
      case 'duel':setup('duel');break;
      case 'team':setup('team');break;
      case 'start':R.start(room,t);sync();break;
      case 'pause':R[room.paused?'resume':'pause'](room,t);sync();break;
      case 'stop':R.stop(room,t);sync();break;
      case 'again':R.again(room,t);sync();break;
    }
  });
  $('onlineOpen').onclick=menu;
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden&&room){R.pause(room,now());sync()}
  });
  window.addEventListener('pagehide',leave);
  window.addEventListener('pageshow',e=>{if(e.persisted&&!box.hidden) menu()});
  const match=location.hash.match(/^#room=(\d{4})$/);
  if(match){code=match[1];form()}
})();

