(function(){
  'use strict';
  const params=new URLSearchParams(location.search);
  const local=params.get('debug')==='1'&&params.get('net')==='local';
  const prefix='chengfa-arena-v1-';
  const scripts={};
  function load(key,path,hash){
    if(window[key]) return Promise.resolve(window[key]);
    if(!scripts[key]) scripts[key]=new Promise((resolve,reject)=>{
      const el=document.createElement('script');
      el.src='https://cdnjs.cloudflare.com/ajax/libs/'+path;
      el.integrity='sha512-'+hash;
      el.crossOrigin='anonymous';
      el.onload=()=>window[key]?resolve(window[key]):reject();
      el.onerror=()=>reject();
      document.head.append(el);
    }).catch(()=>{delete scripts[key];throw Error('載入失敗')});
    return scripts[key];
  }
  async function qr(code){
    if(local||location.protocol==='file:') return '';
    try{
      const make=await load('qrcode','qrcode-generator/1.4.4/qrcode.min.js','ZDSPMa/JM1D+7kdg2x3BsruQ6T/JpJo3jWDWkCZsP+5yVyp1KfESqLI+7RqB5k24F7p2cV7i2YHh/890y6P6Sw==');
      const q=make(0,'M');
      q.addData(location.href.split('#')[0]+'#room='+code);
      q.make();
      return q.createDataURL(5,20);
    }catch{return ''}
  }
  const uid=()=>Array.from(crypto.getRandomValues(new Uint32Array(4)),n=>n.toString(16).padStart(8,'0')).join('');
  function valid(m,host){
    if(!m||typeof m!=='object'||Array.isArray(m)) return false;
    if(host){
      switch(m.type){
        case 'join':return Object.keys(m).length===3&&typeof m.token==='string'&&/^[a-f0-9]{32}$/.test(m.token)&&typeof m.name==='string'&&m.name.length<=64;
        case 'answer':return Object.keys(m).length===4&&[m.round,m.qid,m.index].every(Number.isSafeInteger);
        case 'ping':case 'leave':return Object.keys(m).length===1;
        default:return false;
      }
    }
    if(m.type==='bye') return true;
    if(m.type==='error') return typeof m.message==='string'&&m.message.length<=100;
    const v=m.view;
    return m.type==='state'&&v&&['duel','team'].includes(v.kind)&&['lobby','countdown','play','end'].includes(v.phase)
      &&Number.isSafeInteger(v.round)&&Number.isFinite(v.rope)&&Number.isFinite(v.countdownMs)
      &&Number.isSafeInteger(v.me?.correct)&&(!v.me.feedback||typeof v.me.feedback.ok==='boolean')
      &&(!v.q||Number.isSafeInteger(v.q.qid))
      &&[0,1].includes(v.me?.side)&&typeof v.me.name==='string'&&Number.isFinite(v.remainingMs)
      &&(!v.q||(typeof v.q.text==='string'&&Array.isArray(v.q.options)&&v.q.options.length<=4&&v.q.options.every(o=>typeof o==='string')))
      &&(!v.heights||Array.isArray(v.heights)&&v.heights.length===2&&v.heights.every(n=>Number.isInteger(n)&&n>=0&&n<=6))
      &&(v.phase==='end'?([0,1,null].includes(v.result?.winner)&&Array.isArray(v.result.review)&&
        v.result.review.every(x=>x&&typeof x.equation==='string'&&typeof x.chant==='string'&&Number.isSafeInteger(x.n))):v.result===null);
  }
  // 每條連線獨立計次，先擋過大字串，再解析 JSON。
  function open(host,code,h){
    let closed=false,peer,lobby,release,opened=false,retrying=false,retryTimer,delay=1000;
    function retryService(){
      if(closed||retryTimer!=null) return;
      if(!retrying) h.service?.(false);
      retrying=true;
      retryTimer=setTimeout(()=>{
        retryTimer=null;
        if(closed) return;
        delay=Math.min(delay*2,15000);
        try{
          // 只重啟信令，保留資料連線。
          if(peer.disconnected===false) peer.disconnect();
          peer.reconnect();
        }catch{retryService()}
      },delay);
    }
    const links=new Map();
    const fail=reason=>{if(!closed) h.error(reason)};
    function attach(id,send,dispose){
      if(closed||links.size>=80){dispose();return}
      const times=[];
      const link={last:performance.now(),send(m){
        if(!closed&&links.has(id)) try{send(JSON.stringify(m))}catch{link.close()}
      },close(){
        if(!links.delete(id)) return;
        dispose();
        if(!closed) h.drop(link);
      },receive(raw){
        const t=performance.now();
        while(times.length&&times[0]<=t-1000) times.shift();
        if(times.length>=20||closed||!links.has(id)) return;
        times.push(t);
        if(typeof raw!=='string'||raw.length>(host?512:16384)) return;
        let m;
        try{m=JSON.parse(raw)}catch{return}
        if(!valid(m,host)) return;
        link.last=t;
        h.data(link,m);
      }};
      links.set(id,link);
      return link;
    }
    function channel(id){
      const c=new BroadcastChannel(prefix+code+'-'+id);
      const link=attach(id,s=>c.postMessage(s),()=>c.close());
      if(!link) return;
      c.onmessage=e=>link.receive(e.data);
      if(host) c.postMessage('ready');
      else c.onmessage=e=>{
        if(e.data==='ready') h.ready(link);
        else link.receive(e.data);
      };
    }
    async function start(){
      if(local){
        if(host){
          await navigator.locks.request(prefix+code,{ifAvailable:true},lock=>{
            if(closed) return;
            if(!lock) return fail('collision');
            lobby=new BroadcastChannel(prefix+code);
            lobby.onmessage=({data})=>{
              if(typeof data==='string'&&/^[a-f0-9]{32}$/.test(data)&&!links.has(data)) channel(data);
            };
            return new Promise(resolve=>{release=resolve;h.ready()});
          });
        }else{
          lobby=new BroadcastChannel(prefix+code);
          const id=uid();
          channel(id);
          lobby.postMessage(id);
        }
        return;
      }
      const Peer=await load('Peer','peerjs/1.5.4/peerjs.min.js','iFU+yF1keEaLDC9HEwPfLMSRaS0unBHE14GEgx6pQKJXjp5v0tvX8xpfp2lgJ62XEjbYp/M5C3CAmej/PWXMyA==');
      if(closed) return;
      peer=host?new Peer(prefix+code,{debug:0}):new Peer({debug:0});
      function bind(c){
        let link;
        const drop=()=>link?.close();
        c.on('open',()=>{
          link=attach(uid(),s=>c.send(s),()=>c.close());
          if(!host&&link) h.ready(link);
        });
        c.on('data',s=>link?.receive(s));
        c.on('close',drop);
        c.on('error',drop);
      }
      peer.on('open',()=>{
        if(closed) return;
        if(host&&opened){
          clearTimeout(retryTimer);
          retryTimer=null;
          delay=1000;
          if(retrying) h.service?.(true);
          retrying=false;
          return;
        }
        if(!host&&links.size) return;
        opened=true;
        if(host) h.ready();
        else bind(peer.connect(prefix+code,{reliable:true}));
      });
      peer.on('connection',c=>host?bind(c):c.close());
      peer.on('disconnected',()=>{
        if(closed||(!host&&links.size)) return;
        if(host&&opened) return retryService();
        try{peer.reconnect()}catch{fail('service')}
      });
      peer.on('error',e=>{
        if(host&&['peer-unavailable','webrtc'].includes(e.type)) return;
        if(host&&opened) return retryService();
        if(!host&&links.size) return;
        fail(e.type==='unavailable-id'?'collision':e.type==='peer-unavailable'?'missing':'service');
      });
    }
    start().catch(()=>fail('service'));
    const watch=setInterval(()=>{
      for(const link of links.values()) if(performance.now()-link.last>6500) link.close();
    },1000);
    return {close(){
      closed=true;
      clearInterval(watch);
      clearTimeout(retryTimer);
      lobby?.close();
      release?.();
      for(const l of links.values()) l.close();
      peer?.destroy();
    }};
  }
  window.ArenaNet={open,qr,uid,local};
})();
