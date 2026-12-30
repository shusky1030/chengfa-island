(function(root) {
  'use strict';
  function check(ok, message='賽程資料有誤') {
    if (!ok) throw new Error(message);
  }
  function build(names, settings, draw) {
    check(Array.isArray(names) && names.length>=2 && names.length<=16, '請輸入 2～16 人');
    const players = Array.from(names, name=>{
      check(typeof name==='string' && name.trim() && !/[\x00-\x1f\u202a-\u202e]/.test(name), '名字不可空白或含控制字元');
      check([...name.trim()].length<=6,'每個名字最多 6 個字');
      return name.trim();
    });
    check(new Set(players).size===players.length,'名字重複了，請換個綽號');
    const {game,tables,count,mode} = settings;
    check(['tug','tree'].includes(game) && [2,3,4].includes(count) &&
      ['forward','reverse','mixed'].includes(mode) && Array.isArray(tables) &&
      tables.length && new Set(tables).size===tables.length &&
      Array.from(tables).every(n=>Number.isInteger(n)&&n>=2&&n<=9),'請檢查遊戲設定與乘法範圍');
    const size = 2**Math.ceil(Math.log2(players.length));
    const slots = draw(size,players.length);
    const indices = slots.filter(i=>i!==null);
    check(slots.length===size && indices.length===players.length &&
      new Set(indices).size===players.length && indices.every(i=>Number.isInteger(i)&&i>=0&&i<players.length));
    const matches=[];
    for(let width=size/2, round=1;width>=1;width/=2,round++) {
      const start=matches.length+1;
      for(let j=0;j<width;j++) {
        const pair=round===1 ? slots.slice(j*2,j*2+2) : [null,null];
        const bye=round===1 && pair.includes(null);
        check(!bye || pair.some(x=>x!==null));
        matches.push({id:start+j,round,slots:pair,bye,winner:bye ? pair[0]??pair[1] : null,
          how:bye?'bye':null,to:width===1?null:{id:start+width+Math.floor(j/2),side:j%2}});
      }
    }
    const s={players,settings:{game,tables:[...tables],count,mode},matches,locked:false};
    for(const m of matches) if(m.bye) propagate(s,m);
    return s;
  }
  function create({names,settings={game:'tug',tables:[2,4,5,8],count:3,mode:'forward'},rng=Math.random}) {
    return build(names,settings,(size,n)=>{
      const pool=Array.from({length:n},(_,i)=>i);
      for(let i=n-1;i>0;i--) {
        const j=Math.floor(rng()*(i+1));
        [pool[i],pool[j]]=[pool[j],pool[i]];
      }
      // 等距分配輪空，每組至少一人。
      const slots=[], step=(size-n)/(size/2);
      for(let i=0;i<size/2;i++) {
        slots.push(pool.pop(), Math.floor((i+1)*step)>Math.floor(i*step)?null:pool.pop());
      }
      return slots;
    });
  }
  function match(s,id) {
    const m=s.matches.find(x=>x.id===id);
    check(m);
    return m;
  }
  function propagate(s,m) {
    if(m.to) match(s,m.to.id).slots[m.to.side]=m.winner;
  }
  function next(s) {
    return s.matches.find(m=>m.winner===null)?.id ?? null;
  }
  function report(s,id,side,how) {
    const m=match(s,id);
    check(m.winner===null && !m.slots.includes(null) && [0,1].includes(side) &&
      ['play','extra','judge','absent'].includes(how),'這場無法登記');
    s.locked=true;
    m.winner=m.slots[side];
    m.how=how;
    propagate(s,m);
  }
  function affected(s,id) {
    const ids=[];
    let m=match(s,id);
    while(m.to) {
      m=match(s,m.to.id);
      if(m.winner!==null && !m.bye) ids.push(m.id);
    }
    return ids;
  }
  function reset(s,id) {
    check(!match(s,id).bye,'輪空不可重打');
    for(const k of [id,...affected(s,id)]) {
      const m=match(s,k);
      m.winner=m.how=null;
      propagate(s,m);
    }
  }
  function result(s) {
    const final=s.matches.at(-1);
    if(final.winner===null) return null;
    const loser=m=>m.slots.find(i=>i!==m.winner);
    return {champion:final.winner,second:loser(final),
      third:s.matches.filter(m=>m.round===final.round-1&&!m.bye).map(loser)};
  }
  // 以首輪名單重建整棵樹，再逐場重播。不得直接採信存檔的晉級路徑。
  function equal(a,b) {
    if(a===b) return true;
    if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b)) return false;
    return Object.keys(a).length===Object.keys(b).length && Object.keys(a).every(k=>equal(a[k],b[k]));
  }
  function restore(json) {
    try {
      const raw=typeof json==='string'?JSON.parse(json):json;
      check(Array.isArray(raw.matches)&&raw.matches.length<=15);
      const s=build(raw.players,raw.settings,size=>raw.matches.slice(0,size/2).flatMap(m=>m.slots));
      if(raw.locked===true) s.locked=true;
      for(const m of s.matches) {
        const old=raw.matches[m.id-1];
        if(!m.bye && old.winner!==null) report(s,m.id,m.slots.indexOf(old.winner),old.how);
      }
      return equal(s,raw)?s:null;
    } catch { return null; }
  }
  const api={create,next,report,affected,reset,result,restore};
  if(typeof module==='object' && module.exports) module.exports=api;
  else root.ArenaCup=api;
})(globalThis);
