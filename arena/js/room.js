(function(root,factory){
  if(typeof module==='object' && module.exports) module.exports=factory(require('./questions'),require('./rules'));
  else root.ArenaRoom=factory(root.ArenaQuestions,root.ArenaRules);
})(globalThis,function(Q,G){
  'use strict';
  const list=r=>Object.values(r.players);
  const player=(r,id)=>typeof id==='string' && r.players[id];
  const live=r=>r.phase==='play'||r.phase==='countdown';
  const valid=(r,t)=>Number.isFinite(t)&&t>=r.wall;
  function create({kind,settings={},rng=Math.random},t=0){
    return {kind,settings,rng,wall:t,phase:'lobby',players:Object.create(null),serial:0,
      banned:new Set(),round:0,now:0,paused:false,winner:null,reason:null,rope:0,
      deadline:3000+(kind==='team'&&settings.seconds===180?180000:120000)};
  }
  function nickname(name,all){
    const base=[...(typeof name==='string'?name.slice(0,128):'').normalize('NFKC')
      .replace(/[\p{C}\p{Z}<>&"'`]/gu,'')].slice(0,6);
    if(!base.length) base.push('小','魚');
    let s=base.join('');
    for(let i=2;all.some(p=>p.name===s);i++) s=base.slice(0,6-String(i).length).join('')+i;
    return s;
  }
  function join(r,data,t){
    const token=data?.token;
    if(!valid(r,t)||typeof token!=='string'||!token.trim()||token.length>128) return {ok:false,reason:'加入資料有誤'};
    tick(r,t);
    if(r.banned.has(token)) return {ok:false,reason:'已被房主移出'};
    const all=list(r), old=all.find(p=>p.token===token);
    if(old){
      old.off=null;
      if(r.waiting==='duel'&&all.every(p=>p.off===null)){
        r.waiting=null;
        if(!r.manual) resume(r,t);
      }
      evaluate(r);
      return {ok:true,id:old.id};
    }
    if(r.phase!=='lobby') return {ok:false,reason:'比賽已開始，請等下一局'};
    if(all.length>=(r.kind==='team'?40:2)) return {ok:false,reason:'房間已滿'};
    const id='p'+(++r.serial);
    const side=Number(all.filter(p=>!p.side).length>all.length/2);
    r.players[id]={id,token,name:nickname(data.name,all),side,off:null};
    return {ok:true,id};
  }
  function kick(r,id,t){
    const p=player(r,id);
    if(!p||!valid(r,t)) return false;
    tick(r,t);
    if(live(r)&&r.kind==='duel') stop(r,t);
    r.banned.add(p.token);
    delete r.players[id];
    evaluate(r);
    return true;
  }
  function setSide(r,id,side,t){
    if(!valid(r,t)||r.phase!=='lobby'||r.kind!=='team'||!player(r,id)||![0,1].includes(side)) return false;
    r.players[id].side=side;
    return true;
  }
  function offline(r,id,t){
    const p=player(r,id);
    if(!p||p.off!==null||!valid(r,t)) return false;
    tick(r,t);
    p.off=t;
    if(live(r)&&r.kind==='duel'){
      r.waiting='duel';
      r.paused=true;
      G.pause(r.game,t);
    }
    return true;
  }
  function missingSides(r){
    const online=list(r).filter(p=>p.off===null);
    return [0,1].filter(i=>!online.some(p=>p.side===i));
  }
  function start(r,t){
    if(!valid(r,t)||r.phase!=='lobby'||missingSides(r).length) return false;
    if(r.kind==='team') for(const p of list(r)) if(p.off!==null) delete r.players[p.id];
    const all=list(r);
    const s=r.settings;
    if(r.kind==='duel') r.game=G.create({game:s.game==='tree'?'tree':'tug',players:[s,s],mode:s.mode,rng:r.rng},t);
    for(const p of all){
      if(r.game) p.state=r.game.players[p.side];
      else{
        const deck=Q.deck(s,r.rng);
        p.state={deck,q:Q.next(deck),feedback:null,errors:[],readyAt:3000,correct:0,attempts:0,streak:0,points:0};
      }
    }
    r.round++;
    r.phase='countdown';
    r.wall=t;
    return true;
  }
  function sides(r){
    const a=[0,1].map(()=>({average:0,active:0,total:0}));
    for(const p of list(r)){
      const s=a[p.side];
      s.total++;
      if(p.off!==null&&(r.phase==='lobby'||r.wall-p.off>10000)) continue;
      s.active++;
      s.average+=p.state?.points??p.state?.correct??0;
    }
    for(const s of a) s.average/=s.active||1;
    return a;
  }
  function finish(r,reason,winner=null){
    Object.assign(r,{phase:'end',reason,winner,paused:false,waiting:null});
    r.finalSides=sides(r);
  }
  function evaluate(r){
    if(!live(r)||r.kind!=='team') return;
    const a=sides(r);
    r.rope=a[1].average-a[0].average;
    if(a.some(s=>!s.active)){
      r.paused=true;
      r.waiting='team';
    }else if(!r.paused&&(Math.abs(r.rope)>=6||r.now>=r.deadline)){
      finish(r,r.now>=r.deadline?'time':'goal',r.rope===0?null:Number(r.rope>0));
    }
  }
  function tick(r,t){
    if(!valid(r,t)||!live(r)) return;
    if(r.game){
      r.wall=t;
      if(list(r).some(p=>p.off!==null&&t-p.off>=30000)) return finish(r,'offline');
      G.tick(r.game,t);
      const {now,phase,rope,winner,reason}=r.game;
      Object.assign(r,{now,phase,rope});
      if(phase==='end') finish(r,reason,winner);
      return;
    }
    // 跨過離線寬限期時，先結算當時的平均與剩餘時間。
    const all=list(r);
    const edges=all.filter(p=>p.off!==null).map(p=>p.off+10001).filter(x=>x>r.wall&&x<t).sort((a,b)=>a-b);
    for(const at of [...edges,t]){
      if(!r.paused){
        if(r.now+at-r.wall>=r.deadline){
          r.wall+=r.deadline-r.now;
          r.now=r.deadline;
          evaluate(r);
          return;
        }
        r.now+=at-r.wall;
        if(r.now>=3000) r.phase='play';
        for(const {state:s} of all) if(s.feedback&&r.now>=s.readyAt){
          s.feedback=null;
          s.q=Q.next(s.deck);
        }
      }
      r.wall=at;
      evaluate(r);
      if(!live(r)) break;
    }
  }
  function pause(r,t){
    tick(r,t);
    if(!live(r)||!valid(r,t)) return false;
    r.manual=r.paused=true;
    if(r.game) G.pause(r.game,t);
    return true;
  }
  function resume(r,t){
    tick(r,t);
    if(!live(r)||!valid(r,t)||sides(r).some(s=>!s.active)||r.waiting==='duel') return false;
    r.manual=r.paused=false;
    r.waiting=null;
    if(r.game) G.resume(r.game,t);
    evaluate(r);
    return true;
  }
  function stop(r,t){
    tick(r,t);
    if(live(r)&&valid(r,t)) finish(r,'stopped');
  }
  function again(r,t){
    if(r.phase!=='end'||!valid(r,t)) return false;
    for(const p of list(r)) delete p.state;
    Object.assign(r,{phase:'lobby',wall:t,now:0,rope:0,game:null,winner:null,reason:null,manual:false,finalSides:null});
    return true;
  }
  const ticket=(r,p)=>p.state.q.id*(r.serial+1)+Number(p.id.slice(1));
  function answer(r,id,msg,t){
    const p=player(r,id);
    if(!p||p.off!==null||!valid(r,t)||!msg||typeof msg!=='object'||Array.isArray(msg)||
      Object.keys(msg).length!==3||!['qid','round','index'].every(k=>Object.hasOwn(msg,k))) return false;
    const {round,qid,index}=msg;
    if(round!==r.round||!Number.isSafeInteger(index)||index<0||!Number.isSafeInteger(qid)) return false;
    tick(r,t);
    const s=p.state;
    if(r.phase!=='play'||r.paused||s.feedback||qid!==ticket(r,p)||index>=s.q.options.length) return false;
    if(r.game) return G.answer(r.game,p.side,s.q.id,index,t);
    const q=s.q, ok=Q.grade(q,index);
    s.attempts++;
    s.feedback={ok,index,equation:q.a+' × '+q.b+' = '+q.product,chant:Q.chant(q.a,q.b)};
    s.readyAt=r.now+(ok?320:1500);
    if(ok){
      s.correct++;
      s.points+=++s.streak%3===0?2:1;
      evaluate(r);
    }else{
      s.streak=0;
      s.errors.push(s.feedback);
      Q.miss(s.deck,q);
    }
    return true;
  }
  function review(errors){
    const m=new Map();
    for(const {equation,chant} of errors){
      if(!m.has(equation)) m.set(equation,{equation,chant,n:0});
      m.get(equation).n++;
    }
    return [...m.values()].sort((a,b)=>b.n-a.n);
  }
  function common(r){
    return {phase:r.phase,paused:r.paused,waiting:r.waiting||null,rope:r.rope,
      remainingMs:r.deadline-Math.max(3000,r.now),countdownMs:Math.max(0,3000-r.now)};
  }
  function view(r,id,t){
    const p=player(r,id);
    if(!p) return null;
    const s=p.state, q=s?.q;
    const {correct=0,attempts=0,streak=0,feedback=null}=s||{};
    return {...common(r),round:r.round,kind:r.kind,
      me:{side:p.side,name:p.name,correct,attempts,streak,lockedMs:Math.max(0,(s?.readyAt||0)-r.now),feedback:feedback&&{...feedback}},
      q:r.phase==='play'&&q&&!feedback?{qid:ticket(r,p),text:q.direction==='forward'?q.a+' × '+q.b+' = ?':q.product+' = ?',
        options:q.options.map(o=>typeof o==='number'?String(o):o.a+' × '+o.b)}:null,
      ...(r.game?.game==='tree'?{heights:[...r.game.heights]}:{}),
      result:r.phase==='end'?{winner:r.winner,reason:r.reason,review:review(s?.errors||[])}:null};
  }
  function board(r,t){
    const states=list(r).map(p=>p.state).filter(Boolean);
    return {...common(r),sides:r.finalSides||sides(r),winner:r.winner,reason:r.reason,
      totalCorrect:states.reduce((n,s)=>n+s.correct,0),review:review(states.flatMap(s=>s.errors)).slice(0,5)};
  }
  return {create,join,offline,kick,setSide,missingSides,start,tick,pause,resume,stop,again,answer,view,board};
});
