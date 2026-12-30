(function (Q, R) {
  'use strict';
  const $ = id => document.getElementById(id);
  const games = { tug: '拔河', tree: '種果樹', bomb: '傳炸彈' };
  const teams = ['海星隊', '貝殼隊'], art = ['star', 'shell'], keys = ['1234', '7890'];
  const delays = [0, 5000, 3000, 2000];
  const teamsUI = [...document.querySelectorAll('.team')];
  let game = 'tug', opponent = 0, state = null, offset = 0;
  let freeGame = game, freeOpponent = opponent, entrants = null;
  let audio, master, muted = false, lastTick, lastRound, lastScene, lastPlayers;
  let matchId = 0;
  const time = () => performance.now() + offset;
  const use = (name, x=0, y=0, scale=1) =>
    `<use href="#${name}" transform="translate(${x} ${y}) scale(${scale})"/>`;
  const svg = (body, box='-55 -55 110 110') => `<svg viewBox="${box}" aria-hidden="true">${body}</svg>`;
  const icon = name => svg(use(name), '-27 -27 54 54');
  const lineIcon = d => svg(`<path d="${d}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>`, '0 0 24 24');
  const icons = {
    sound: 'M3 9h4l5-5v16l-5-5H3zM16 8q4 4 0 8M19 5q7 7 0 14',
    mute: 'M3 9h4l5-5v16l-5-5H3zM16 9l6 6m0-6-6 6',
    gear: 'M9 2h6l1 3 3 1 3 5-2 2v3l-3 4-3-1-2 3-5-2-1-3-3-1-1-6 3-2 1-3h3zM16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
    help: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4 3q-1 0-1 2m0 3v.1',
    pause: 'M9 5v14M15 5v14', exit: 'M14 4h6v16h-6M4 12h12M9 7l-5 5 5 5'
  };
  const sand = `<ellipse cy="43" rx="113" ry="15" fill="#fff"/><ellipse cy="40" rx="108" ry="14" fill="#ffe195"/><ellipse cy="35" rx="97" ry="10" fill="#fff2b8"/>`;
  function preview(type) {
    const sea = use('cloud',-83,-19,.42) + use('cloud',89,-7,.33) + use('bird',40,-36,.44) + sand;
    const drawings = {
      tug: use('star',-61,1,.81) + use('shell',61,0,.81) + use('rope',0,15,.52) + use('ribbon',0,15,.75) +
        '<g fill="#ffd475" stroke="#ad642f" stroke-width="2"><circle cx="-39" cy="15" r="8"/><circle cx="39" cy="15" r="8" fill="#ffaf9e"/></g>',
      tree: `<path d="M-10 36L-5-8H6L11 36Z" fill="#b36c36"/><path stroke="#834322" stroke-width="3" d="M-8 15H8M-9 27H9"/>` +
        use('crown',0,-1,.97) + use('star',-50,17,.45) + use('shell',49,17,.45),
      bomb: `<path d="M0-21Q-4-55 29-35" fill="none" stroke="#945829" stroke-width="5"/>` +
        use('bomb',0,4,.82) + use('spark',30,-36,.83) + use('glint',-53,-9) + use('glint',51,16,.75)
    };
    return svg(sea + drawings[type], '-114 -61 228 122');
  }
  function choices(id, labels, onSelect) {
    const row = $(id);
    row.innerHTML = labels.map((label,i)=>`<button aria-pressed="${i===0}">${label}</button>`).join('');
    [...row.children].forEach((button,i) => button.onclick = () => {
      for (const child of row.children) child.setAttribute('aria-pressed', child === button);
      onSelect(i);
    });
  }
  choices('games', Object.entries(games).map(([key,name])=> preview(key) + name),
    i => { freeGame = Object.keys(games)[i]; });
  choices('opponents', ['兩人玩','電腦慢','電腦中','電腦快'].map((name,i)=>icon(i ? 'bot':'friends') + name),
    i => { freeOpponent = i; });

  const ranges = [[2,4,5,8],[],[]];
  $('sides').innerHTML = teams.map((team,i)=>`
    <section class="${i ? 'right':'left'}">
      <div class="settingsRow"><b>${team}</b>
      <label>選項數<select id="choices${i}"><option>2</option><option selected>3</option><option>4</option></select></label>
      <label>起跑優惠<select id="bonus${i}"><option>0</option><option>1</option><option>2</option></select></label></div>
      <div class="row tables" id="range${i}"></div>
    </section>`).join('');
  function rangesUI() {
    const split = $('split').checked;
    $('common').hidden = split;
    $('splitSummary').hidden = !split;
    $('splitSummary').innerHTML = teams.map((team,i)=>`<button>${team}　${ranges[i+1].join('、')}</button>`).join('');
    ['common','range0','range1'].forEach((id,i) => {
      const row = $(id);
      row.hidden = i ? !split : split;
      const selected = ranges[i];
      if (!row.children.length) {
        for (let n=2; n<=9; n++) {
          const b = document.createElement('button');
          b.type = 'button';
          b.textContent = n;
          b.onclick = () => {
            if (selected.includes(n)) {
              if (selected.length === 1) return;
              selected.splice(selected.indexOf(n),1);
            } else selected.push(n);
            selected.sort((a,b)=>a-b);
            rangesUI();
          };
          row.append(b);
        }
      }
      for (const b of row.children) {
        const active = selected.includes(+b.textContent);
        b.setAttribute('aria-pressed',active);
        b.setAttribute('aria-disabled',active && selected.length===1);
      }
    });
  }
  $('split').onchange = () => {
    if ($('split').checked) for (const a of ranges.slice(1)) a.splice(0,a.length,...ranges[0]);
    rangesUI();
  };
  rangesUI();
  for (const [id, name] of [['settings','gear'],['help','help'],['pause','pause'],['leave','exit']]) {
    $(id).insertAdjacentHTML('afterbegin',lineIcon(icons[name]));
  }
  $('splitSummary').onclick = $('settings').onclick = () => $('teacher').showModal();
  $('help').onclick = () => $('guide').showModal();

  // 所有聲音通過同一個音量節點，靜音時連正在播放的聲音一起切掉。
  function enableSound() {
    if (muted) return;
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    if (!audio) {
      audio = new Audio();
      master = audio.createGain();
      master.connect(audio.destination);
    }
    if (audio.state === 'suspended') audio.resume().catch(()=>{});
  }
  function tone(hz, length=.13) {
    if (muted || !audio || state?.paused) return;
    const t = audio.currentTime, wave = audio.createOscillator(), volume = audio.createGain();
    wave.frequency.value = hz;
    volume.gain.setValueAtTime(.001,t);
    volume.gain.exponentialRampToValueAtTime(.12,t+.012);
    volume.gain.exponentialRampToValueAtTime(.001,t+length);
    wave.connect(volume).connect(master);
    wave.start(t);
    wave.stop(t+length);
  }
  function soundUI() {
    $('mute').innerHTML = lineIcon(muted ? icons.mute : icons.sound) + (muted ? '開聲音':'靜音');
    $('mute').setAttribute('aria-label', muted ? '開聲音':'靜音');
    $('quietNow').textContent = '安靜模式　' + ($('quiet').checked ? '開':'關');
  }
  $('mute').onclick = () => {
    muted = !muted;
    enableSound();
    if (master) master.gain.value = muted ? 0 : 1;
    soundUI();
  };
  $('quietNow').onclick = () => { $('quiet').checked = !$('quiet').checked; soundUI(); };
  $('quiet').onchange = soundUI;
  soundUI();

  function show(id) {
    for (const name of ['menu','match','results','cupPage']) $(name).hidden = id !== name;
    $('onlineOpen').hidden = $('cupOpen').hidden = id !== 'menu';
    $('mute').hidden = id === 'cupPage';
    $('pause').hidden = $('leave').hidden = id !== 'match';
    window.scrollTo(0,0);
  }
  const cupUI = ArenaCupUI({$,show,svg,use,art,start,home:()=>$('back').click()});
  function start(config=null, names=null) {
    entrants=names;
    game=names ? config.game : freeGame;
    opponent=names ? 0 : freeOpponent;
    teamsUI.forEach((panel,i)=>panel.querySelector('h2').lastChild.textContent=(names||teams)[i]);
    enableSound();
    matchId++;
    $('summary').replaceChildren();
    $('winner').textContent = '';
    const players = teams.map((_,i)=>({
      tables: ranges[$('split').checked ? i+1 : 0],
      count: +$('choices'+i).value, bonus: +$('bonus'+i).value
    }));
    state = R.create(names ? config : { game, players, mode:$('mode').value, shrink:$('shrink').checked }, time());
    lastTick = lastScene = null;
    lastRound = 1;
    lastPlayers = [];
    show('match');
    buildScene();
    render();
  }

  // 電腦和玩家走同一條提交路徑。跨越多個截止點時，逐一處理到期事件。
  function advance(t) {
    const s = state;
    if (!s || s.phase === 'end') return;
    if (opponent && !s.paused) {
      while (s.phase !== 'end') {
        const p = s.players[1];
        const due = game !== 'bomb' || s.holder === 1 ? p.readyAt + delays[opponent] : Infinity;
        const limit = game === 'bomb' ? Math.min(s.fuseEnd,s.deadline) : s.deadline;
        const event = Math.min(due,limit);
        // 浮點毫秒加減可能差一個極小量。向上取到下一微秒，避免卡在同一截止點。
        const at = Math.max(s.wall, Math.ceil((s.wall + event - s.now)*1e3)/1e3);
        if (at > t) break;
        const before = s.now;
        R.tick(s, at);
        if (event < limit && R.canAnswer(s,1)) {
          const ok = Math.random() < .8;
          const k = p.q.options.findIndex((_,j)=>Q.grade(p.q,j) === ok);
          R.answer(s,1,p.q.id,k,at);
        }
        if (at >= t || before === s.now) break;
      }
    }
    R.tick(s,t);
  }

  function submit(i,id,k) {
    if (!state || (opponent && i===1) || !R.canAnswer(state,i)) return;
    const t = time();
    advance(t);
    if (R.answer(state,i,id,k,t)) tone(state.players[i].feedback.ok ? 740:260);
    render();
  }
  const pointers = new Set();
  for (const type of ['pointerup','pointercancel']) {
    window.addEventListener(type, e => pointers.delete(e.pointerId), true);
  }
  window.addEventListener('blur',()=>{
    pointers.clear();
    if (!document.hasFocus()) pause();
  });
  teamsUI.forEach((panel,i) => {
    panel.innerHTML = `<h2>${svg(use(art[i]))}${teams[i]}</h2><div class="stats"></div>
      <div class="prompt" aria-live="polite"></div><div class="answers"></div>`;
    panel.oncontextmenu = e => e.preventDefault();
    const choose = e => {
      const b = e.target.closest('button[data-id]');
      if (!b || b.disabled) return;
      submit(i,+b.dataset.id,+b.dataset.index);
    };
    panel.onpointerdown = e => {
      if (e.button !== 0 || pointers.has(e.pointerId)) return;
      e.preventDefault();
      pointers.add(e.pointerId);
      choose(e);
    };
    panel.onclick = e => { if (e.detail === 0) choose(e); };
  });
  document.addEventListener('keydown', e => {
    if (!state || state.phase !== 'play' || state.paused || e.repeat || e.altKey || e.ctrlKey || e.metaKey) return;
    keys.forEach((row,i) => {
      const j = row.indexOf(e.key);
      const b = teamsUI[i].querySelector(`button[data-index="${j}"]`);
      if (b && !b.disabled) {
        e.preventDefault();
        submit(i,+b.dataset.id,j);
      }
    });
  });

  function pause(leaving=false) {
    if (!state || state.phase === 'end') return;
    const t = time();
    advance(t);
    R.pause(state,t);
    $('break').querySelector('h2').textContent = leaving ? '要結束這一局嗎？':'先休息一下';
    render();
  }
  $('pause').onclick = () => pause();
  $('leave').onclick = () => pause(true);
  $('resume').onclick = () => {
    if (document.hidden) return;
    R.resume(state,time());
    render();
  };
  $('end').onclick = () => { R.stop(state,time()); render(); };
  document.addEventListener('visibilitychange',()=>{ if (document.hidden) pause(); });
  document.addEventListener('freeze',()=>pause());
  window.addEventListener('pagehide',()=>pause());
  $('start').onclick = $('again').onclick = () => start();
  $('back').onclick = () => {
    state = null;
    $('summary').replaceChildren();
    for (const panel of teamsUI) {
      for (const node of panel.querySelectorAll('.answers,.prompt,.stats')) node.replaceChildren();
    }
    show('menu');
  };

  function playerUI(p,i) {
    const s = state, q = p.q, f = p.feedback, cpu = i===1 && opponent;
    const waiting = game==='bomb' && s.holder !== i;
    const tag = [q?.id,f?.index,waiting,s.phase,s.paused].join('/');
    if (tag === lastPlayers[i]) return;
    lastPlayers[i] = tag;
    const [,stats,prompt,answers] = teamsUI[i].children;
    stats.textContent = (cpu ? '電腦・':'') + `答對 ${p.correct} 題　連對 ${p.streak} 題`;
    const wrong = f && !f.ok;
    const equation = item => item.a + '×' + item.b;
    if (wrong) {
      prompt.innerHTML = `<span class="equation">${f.equation}</span><span class="chant">念一次：${f.chant}</span>`;
    } else if (waiting) {
      prompt.innerHTML = `<small>${f ? '✓ 答對了！':'等一下'}</small><span class="equation">換${teams[1-i]}</span>`;
    } else {
      const instruction = f ? '✓ 答對了！' : q.direction==='forward' ? '選答案':'選算式';
      prompt.innerHTML = `<small>${instruction}</small>${q.direction==='forward' ? equation(q)+'＝？' : q.product}`;
    }
    if (waiting) {
      answers.dataset.n = 0;
      answers.innerHTML = `<div class="waiting">${svg(use(art[i]))}準備接住！</div>`;
      return;
    }
    answers.dataset.n = q.options.length;
    answers.classList.toggle('reverse',q.direction==='reverse');
    const disabled = cpu || !R.canAnswer(s,i);
    if (answers.firstElementChild?.dataset.id !== String(q.id) || answers.dataset.match !== String(matchId)) {
      answers.dataset.match = matchId;
      answers.innerHTML = q.options.map((item,k)=>`<button data-id="${q.id}" data-index="${k}">${cpu ? '' : '<kbd>'+keys[i][k]+'</kbd>'}${q.direction==='forward'?item:equation(item)}</button>`).join('');
    }
    [...answers.children].forEach((b,k)=>{
      b.disabled = !!disabled;
      b.className = f && Q.grade(q,k) ? 'correct' : f?.index===k ? 'chosen' : '';
    });
  }

  function buildScene() {
    $('gameName').textContent = game==='extra' ? '30 秒加賽' : games[game];
    const beach = `<ellipse cy="95" rx="196" ry="37" fill="#f3ffff"/>
      <ellipse cy="91" rx="190" ry="34" fill="#f8bf65"/><ellipse cy="84" rx="188" ry="31" fill="#ffebad"/>
      <g fill="#ecb463"><ellipse cx="-99" cy="97" rx="6" ry="3"/><ellipse cx="-113" cy="96" rx="3" ry="2"/><ellipse cx="138" cy="80" rx="5" ry="3"/></g>`;
    const players = art.map((name,i) => {
      const x = i ? 104 : -104;
      return `<g transform="translate(${x} 31)"><ellipse cy="49" rx="46" ry="9" fill="#dca655"/>
        <g class="pull">${use(name)}</g></g>`;
    }).join('');
    let body;
    if (game==='extra') {
      body=beach+players+use('glint',0,-55,2);
    } else if (game==='tug') {
      const marks = Array.from({length:13},(_,i)=>`<circle cx="${(i-6)*23}" cy="-103" r="${i===6?7:5}" fill="${i<6?'#287cca':i===6?'#344563':'#ef6974'}"/>`).join('');
      body = `<path d="M-138-103H138" stroke="white" stroke-width="16" stroke-linecap="round"/>${marks}
        <g id="marker" class="move">${use('ribbon',0,-103,.88)}</g>
        ${beach}<path d="M0 53V105" stroke="#d98f40" stroke-width="5" stroke-dasharray="8 6"/>
        <g id="pullers" class="move">${players}${use('rope',0,51,1.04)}
          <circle cx="-73" cy="51" r="13" fill="#ffca42" stroke="#ab5728" stroke-width="4"/>
          <circle cx="73" cy="51" r="13" fill="#ffaca7" stroke="#ac4855" stroke-width="4"/>${use('ribbon',0,51,1.17)}
        </g>`;
    } else if (game==='tree') {
      body = beach + art.map((name,i)=>`<g transform="translate(${i?85:-85} 80)">
        <ellipse rx="50" ry="9" fill="#e0ac60"/>
        ${Array.from({length:6},(_,j)=>`<g id="wood${i}-${j}" transform="translate(0 ${-j*25})">
          <rect x="-14" y="-29" width="28" height="29" rx="6" fill="#cc7838" stroke="#8d4826" stroke-width="3"/>
          <path d="M-7-23v13" stroke="#f6b553" stroke-width="5" stroke-linecap="round"/></g>`).join('')}
        <g class="move" id="top${i}">${use('crown',0,-7,1.16)}</g>
        ${use(name,i?50:-50,1,.52)}</g>`).join('');
    } else {
      body = beach + players + `<g class="move" id="ball"><g class="bob">
        <path id="fuse" stroke="#9b5428" stroke-width="7" stroke-linecap="round" fill="none"/>
        <g id="fire">${use('spark',0,0,.8)}</g>${use('bomb',0,0,.90)}</g></g>
        <g id="pop">${use('spark',0,0,2.3)}</g>`;
    }
    $('scene').innerHTML = svg(body,'-208 -155 416 300');
  }
  function move(id,x,y) { $(id).style.transform = `translate(${x}px,${y}px)`; }
  const seconds = ms => Math.ceil(Math.max(0,ms)/1000);
  function sceneUI(s) {
    const score = $('score'), notice = $('notice');
    if (game==='extra') {
      const tag=s.players.map(p=>p.correct).join('　比　');
      if (tag!==lastScene) {
        score.textContent=lastScene=tag;
        notice.textContent='答對多的贏！';
      }
      return;
    }
    const tag = [s.rope,...s.heights,s.holder,s.round,s.passes].join('/');
    if (tag!==lastScene) {
      lastScene = tag;
      if (game==='tug') {
        move('marker',s.rope*23,0);
        move('pullers',s.rope*7,0);
        score.textContent = s.rope===0 ? '繩結在中間' : (entrants||teams)[+(s.rope>0)]+'領先 '+Math.abs(s.rope)+' 格';
        notice.textContent = '先拉到 6 格就贏！';
      } else if (game==='tree') {
        s.heights.forEach((n,i)=>{
          move('top'+i,0,-25*n);
          for(let j=0;j<6;j++) $('wood'+i+'-'+j).style.visibility = j<n?'visible':'hidden';
        });
        score.textContent = `左 ${s.heights[0]} 節　右 ${s.heights[1]} 節`;
        notice.textContent = '先長到 6 節就贏！';
      } else {
        score.textContent = `★ ${s.stars[0]}　第 ${s.round} 回合　${s.stars[1]} ★`;
        move('ball',s.holder ? 102:-102,-58);
      }
    }
    if (game!=='bomb') return;
    const left = Math.min(s.fuse,s.fuseEnd-s.now), portion=left/s.fuse;
    const x=(s.holder?-1:1)*portion*79, y=-45-30*portion;
    $('fuse').setAttribute('d',`M0-44Q${x*.23} ${-44-55*portion} ${x} ${y}`);
    move('fire',x,y);
    const prev = s.lastRound, elapsed = prev ? s.now-prev.at : Infinity;
    const pop = $('pop');
    const gentle = $('quiet').checked || matchMedia('(prefers-reduced-motion: reduce)').matches;
    pop.style.opacity = prev?.scorer!=null && elapsed<700 ? .85*(1-elapsed/700) : 0;
    if (prev) pop.style.transform = `translate(${prev.holder?102:-102}px,-58px) scale(${gentle ? .65 : 1+Math.min(1,elapsed/450)})`;
    const info = teams[s.holder]+'拿著　'+seconds(left)+' 秒';
    const result = elapsed<1400 ? (prev.scorer===null ? '沒爆開，沒得星' : teams[prev.scorer]+'得 1 星') : '';
    const message = (result ? `<div>${result}</div>` : '') + info;
    if (notice.innerHTML !== message) notice.innerHTML = message;
    if (lastRound!==s.round) {
      lastRound=s.round;
      if (prev.scorer!==null && !$('quiet').checked) tone(145,.26);
    }
  }

  function results(s) {
    if (entrants && s.reason==='stopped') {
      state=null;
      cupUI.board();
      return;
    }
    show('results');
    const winner = s.reason==='stopped' ? '這一局結束了' : s.winner===null ? '平手！' : (entrants||teams)[s.winner]+'贏了！';
    $('winner').textContent = winner;
    $('summary').innerHTML = s.players.map((p,i)=>`
      <section class="${i?'right':'left'}">
        <h3>${svg(use(art[i]))}${teams[i]}${opponent && i?'（電腦）':''}</h3>
        <div>答對 ${p.correct} 題 ／ 作答 ${p.attempts} 題</div>
        ${game==='bomb'?'<p>★ '+s.stars[i]+' 顆星</p>':''}
        ${p.errors.length ? '<p>再念一次口訣</p><ul>'+p.errors.map(f=>`<li><span>${f.equation}</span>　<span>${f.chant}</span></li>`).join('')+'</ul>'
          : '<p>'+(p.attempts?'全部答對！':'還沒作答')+'</p>'}
      </section>`).join('');
    $('again').parentElement.hidden=!!entrants;
    $('cupActions').hidden=!entrants;
    if (entrants) {
      $('summary').querySelectorAll('h3').forEach((h,i)=>h.lastChild.textContent=entrants[i]);
      cupUI.finish(s);
    }
    if (s.reason!=='stopped') tone(880,.28);
  }

  function render() {
    const s = state;
    if (s.phase==='end') { results(s); return; }
    const count = seconds(s.start-s.now);
    $('veil').hidden = !count && !s.paused;
    $('countdown').hidden = s.paused;
    if ($('countdown').textContent !== String(count)) $('countdown').textContent = count;
    $('break').hidden = !s.paused;
    $('field').inert = !!count || s.paused;
    const remaining = seconds(s.deadline - Math.max(s.start,s.now));
    const clock = Math.floor(remaining/60)+':'+String(remaining%60).padStart(2,'0');
    if ($('clock').textContent !== clock) $('clock').textContent = clock;
    const tick = count ? 'start'+count : game==='bomb'?seconds(s.fuseEnd-s.now):remaining;
    if (lastTick!==tick && !$('quiet').checked && (count || tick<=3)) tone(480,.09);
    lastTick=tick;
    s.players.forEach(playerUI);
    sceneUI(s);
  }

  function frame() {
    if (state && state.phase!=='end' && !state.paused) {
      advance(time());
      render();
    }
    requestAnimationFrame(frame);
  }
  if (new URLSearchParams(location.search).get('debug')==='1') {
    window.__arena = {
      get state() { return state; },
      get cup() { return cupUI.cup; },
      advance(ms) {
        if (!Number.isFinite(ms) || ms<0) throw new RangeError('請輸入非負毫秒數');
        offset+=ms;
        if (state && state.phase!=='end') { advance(time()); render(); }
        return state;
      }
    };
  }
  $('start').disabled=false;
  requestAnimationFrame(frame);
})(ArenaQuestions, ArenaRules);
