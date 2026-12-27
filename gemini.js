// Panggilan langsung dari iPhone ke Gemini. Kunci hanya disimpan di Safari iPhone ini.
const BASE='https://generativelanguage.googleapis.com/v1beta';
const TTS=['gemini-3.8-flash-tts','gemini-3.8-flash-lite-tts','gemini-3.1-flash-tts-preview','gemini-2.5-flash-preview-tts'],PER_DAY=10,TEXT=['gemini-3.5-flash-lite','gemini-3.1-flash-lite'];
const INLINE=new Set(['gemini-2.5-flash-preview-tts']); // tidak menerima anotasi gaya: gayanya ditulis di teks, dan suaranya datang sekaligus
const VOICES={Sulafat:'Hangat',Charon:'Tenang, informatif',Vindemiatrix:'Lembut',Gacrux:'Dewasa',Achird:'Ramah',Iapetus:'Jernih',Algieba:'Halus',Kore:'Tegas'};
const STYLE='a warm, thoughtful narrator reading an essay aloud to one listener, natural pacing',sleep=ms=>new Promise(r=>setTimeout(r,ms));
const keep={get(k,d=null){try{const v=localStorage.getItem('b:'+k);return v===null?d:JSON.parse(v)}catch{return d}},set(k,v){try{localStorage.setItem('b:'+k,JSON.stringify(v))}catch{}}};
class Cut extends Error{}
function resetAt(){ // tengah malam waktu Pasifik
  const now=Date.now(),h=new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',hour12:false,hour:'2-digit',minute:'2-digit',second:'2-digit'}).format(now).split(':').map(Number);
  return Math.round((now+(86400-(h[0]%24*3600+h[1]*60+h[2]))*1000)/6e4)*6e4;
}
const quota={
  day(){const r=resetAt();let d=keep.get('jatah');if(!d||Math.abs(d.reset-r)>36e5)d={reset:r,pakai:{}};return d},
  add(m,n){const d=this.day();d.pakai[m]=Math.max(0,Math.min(PER_DAY,(d.pakai[m]||0)+n));keep.set('jatah',d);this.onubah()},onubah(){},
  left(){const u=this.day().pakai;return TTS.reduce((s,m)=>s+PER_DAY-(u[m]||0),0)},
  sibuk:{}, // model -> boleh dicoba lagi pada (ms)
  rest(m,s){this.sibuk[m]=Date.now()+s*1000},
  kabar:'',onkabar(){},say(t){if(t!==this.kabar){this.kabar=t;this.onkabar()}}, // keterangan saat pengguna menunggu
  // Urutan: masih ada jatah dan tidak sibuk; lalu yang menurut catatan habis (catatan bisa salah, Google yang menentukan); lalu yang paling cepat longgar
  pick(gone=new Map){const u=this.day().pakai,ok=TTS.filter(m=>!gone.has(m)),b=m=>this.sibuk[m]||0,free=ok.filter(m=>b(m)<=Date.now());
    const m=free.find(m=>(u[m]||0)<PER_DAY)||free[0]||ok.sort((x,y)=>b(x)-b(y))[0];if(m)return m;
    const why=[...gone.values()].find(x=>x);throw Error([...gone.values()].includes('')?'Jatah suara gratis dari Google untuk hari ini habis. Terisi lagi pukul '+clock(resetAt())+'.':'Gemini menolak permintaan suara: '+why)}
};
// catatan tiap permintaan suara hari ini, supaya pemakaian jatah bisa diperiksa di halaman
const log={get(){const r=resetAt(),d=keep.get('catatan');return d&&Math.abs(d.reset-r)<36e5?d.l:[]},onubah(){},
  add(m,chars,what){const l=this.get();l.push([Date.now(),m.replace(/^gemini-|-tts.*$|-preview/g,''),chars,what]);keep.set('catatan',{reset:resetAt(),l:l.slice(-150)});this.onubah()}};
const MAXAUD=630*48000; // Google memotong suara di sekitar 655 detik per permintaan
const clock=t=>new Date(t).toLocaleTimeString('id-ID',{hour:'2-digit',minute:'2-digit'});
const post=(path,body,signal)=>fetch(BASE+path,{method:'POST',signal,headers:{'Content-Type':'application/json','x-goog-api-key':keep.get('kunci','')},body:JSON.stringify(body)});
async function problem(r){const raw=await r.text();const m=raw.match(/"message"\s*:\s*"((?:[^"\\]|\\.)*)"/),d=raw.match(/"retryDelay"\s*:\s*"([\d.]+)s"/),h=raw.match(/retry in (?:(\d+)h)?(?:(\d+)m)?([\d.]+)s/);
  return {msg:(m?m[1]:raw).slice(0,200),wait:d?+d[1]:h?(h[1]||0)*3600+(h[2]||0)*60+ +h[3]:0,daily:/per[_ ]?day|limit: 0\b/i.test(raw),key:r.status===401||r.status===403||/API key/i.test(raw)}}
async function* speak(text,voice,style,signal,patience=12e4){
  const began=Date.now(),late=()=>Date.now()-began>patience,gone=new Map; // model -> '' (jatah habis) atau alasan ditolak
  for(let tries=0;;){
    const model=quota.pick(gone),inline=INLINE.has(model),hold=(quota.sibuk[model]||0)-Date.now();let got=0,r;
    if(hold>0){quota.say('Google sedang penuh. Dicoba lagi otomatis, tunggu saja.');await sleep(Math.min(hold,5000));if(signal.aborted)throw Error('batal');continue}
    quota.add(model,1);quota.say(inline?'Memakai model suara cadangan, bisa sampai satu menit.':'');
    // permintaan yang diam terlalu lama diputus supaya tidak menunggu selamanya
    const ctl=new AbortController,stop=()=>ctl.abort();let dog;const alive=()=>{clearTimeout(dog);dog=setTimeout(stop,inline?3e5:45e3)};signal.addEventListener('abort',stop);alive();
    try{
      r=await post('/interactions',{model,stream:true,response_format:{type:'audio'},input:[{type:'user_input',content:[inline?{type:'text',text:`Read the following text aloud, as ${style}:\n\n${text}`}:{type:'text',text,annotations:[{type:'speech_metadata',style}]}]}],generation_config:{speech_config:[{voice}]}},ctl.signal);
      if(r.ok){
        const rd=r.body.getReader(),dec=new TextDecoder;let bits=[],done=false;
        for(;;){const x=await rd.read();if(x.done)break;alive();const piece=dec.decode(x.value,{stream:true});bits.push(piece);if(!piece.includes('\n'))continue;const lines=bits.join('').split('\n');bits=[lines.pop()];
          let pcm=[],n=0;
          for(const l of lines){if(!l.startsWith('data:'))continue;const s=l.slice(5).trim();if(s==='[DONE]')continue;const ev=JSON.parse(s),de=ev.delta||{};
            if(de.type==='audio'){const b=atob(de.data),u=new Uint8Array(b.length);for(let i=0;i<b.length;i++)u[i]=b.charCodeAt(i);pcm.push(u);n+=u.length}
            else if(ev.event_type==='interaction.completed')done=true;else if(ev.event_type==='error')throw Object.assign(Error('galat suara'),{raw:s})}
          if(n){const u=new Uint8Array(n);let o=0;for(const p of pcm){u.set(p,o);o+=p.length}got+=n;yield new Int16Array(u.buffer,0,n>>1)}}
        if(got&&done){log.add(model,text.length,'jadi '+Math.round(got/48000)+' dtk');if(got>=MAXAUD)throw new Cut;return}throw Error('suara terputus');
      }
    }catch(e){
      if(signal.aborted||e instanceof Cut)throw e;
      // Google kadang menjawab 200 lalu mengirim galatnya di dalam aliran (misalnya jatah harian habis): ditangani seperti jawaban galat biasa
      if(e.raw&&!got)r={status:/rate|quota|too_many|exhaust/i.test(e.raw)?429:500,text:async()=>e.raw};
      else{quota.rest(model,got?20:3);log.add(model,text.length,got?'terputus setelah '+Math.round(got/48000)+' dtk':'gagal: '+e.message);if(got)throw new Cut;
        if(++tries>5&&late())throw Error('Gemini tidak bisa dihubungi ('+e.message+'). Periksa internet iPhone.');await sleep(Math.min(20,2*tries)*1000);continue}
    }finally{clearTimeout(dog);signal.removeEventListener('abort',stop)}
    const p=await problem(r);log.add(model,text.length,p.daily?'jatah harian habis':r.status+': '+p.msg.slice(0,60));if(p.key){quota.add(model,-1);throw Error('Kunci Gemini ditolak. Periksa kuncinya di bagian Pengaturan.')}
    if(p.daily||r.status===404){quota.add(model,PER_DAY);gone.set(model,'');continue}
    quota.add(model,-1);if(r.status===400){console.warn(model,p.msg);gone.set(model,p.msg.slice(0,120)||'400');continue}
    tries++;if(late())throw Error(`Gemini sedang sibuk (${r.status}). Coba lagi beberapa menit lagi.`);
    quota.rest(model,Math.min(60,p.wait?p.wait+1:10+5*tries));
  }
}
async function ask(system,user,signal){
  let last='';
  for(const m of TEXT)for(let k=0;k<2;k++){
    try{const r=await post(`/models/${m}:generateContent`,{systemInstruction:{parts:[{text:system}]},contents:[{role:'user',parts:[{text:user}]}],generationConfig:{temperature:.3}},signal);
      if(r.ok){const t=(await r.json()).candidates[0].content.parts.filter(p=>!p.thought).map(p=>p.text||'').join('').trim();if(t)return t;last='kosong';continue}
      const p=await problem(r);if(p.key)throw Object.assign(Error('Kunci Gemini ditolak. Periksa kuncinya di bagian Pengaturan.'),{stop:1});last=p.msg;if(p.daily||r.status===404)break;await sleep(Math.min(20,p.wait+1)*1000)
    }catch(e){if(e.stop||signal&&signal.aborted)throw e;last=e.message}}
  throw Error('Terjemahan Gemini gagal ('+last.slice(0,100)+')');
}
async function styleFor(title,opening){
  try{const s=(await Promise.race([ask("You direct audiobook narrators. Given an article's title and opening, reply with ONE line of at most 25 words describing how a single narrator should read the whole piece aloud: tone, energy, pacing. Describe delivery only; never mention the topic, sound effects, accents or character voices.",title+'\n\n'+opening.slice(0,1200)),sleep(8000).then(()=>'')])).replace(/\s+/g,' ').replace(/^["' ]+|["' ]+$/g,'');
    return s.length>10&&s.length<260?s:STYLE}catch(e){if(e.stop)throw e;return STYLE}
}
async function toIndonesian(paras,title,signal){
  const n=paras.length,out=await ask(`Translate each item of the JSON array into natural, flowing Indonesian meant to be read aloud. The items are consecutive paragraphs of the article "${title}": keep meaning, tone, humour and terminology consistent. Keep names. Reply with ONLY a JSON array of exactly ${n} strings in the same order.`,JSON.stringify(paras),signal);
  let r=null;try{r=JSON.parse(out.slice(out.indexOf('['),out.lastIndexOf(']')+1))}catch{}
  if(Array.isArray(r)&&r.length===n&&r.every(x=>typeof x==='string'&&x.trim()))return r;
  if(n===1)throw Error('Terjemahan Gemini tidak terbaca.');const h=n>>1;return [...await toIndonesian(paras.slice(0,h),title,signal),...await toIndonesian(paras.slice(h),title,signal)];
}
