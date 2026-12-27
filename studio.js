// Suara Gemini -> AAC + gambar teks berjalan -> potongan fMP4, dibuat di iPhone sambil diputar.
const W=880,H=400,UNITS=16.5,LOOK=18;
const cv=document.createElement('canvas');cv.width=W;cv.height=H;const g2=cv.getContext('2d',{alpha:false});
function wrap(t,font,w){g2.font=font;const out=[];let c='';for(const x of t.split(/\s+/)){const n=c?c+' '+x:x;if(c&&g2.measureText(n).width>w){out.push(c);c=x}else c=n}return [...out,c]}
function card(title,text,frac){
  g2.fillStyle='#1b1714';g2.fillRect(0,0,W,H);g2.textBaseline='top';g2.fillStyle='#b7a894';g2.font='600 26px -apple-system,sans-serif';
  let t=title;while(g2.measureText(t).width>W-80&&t.length>4)t=t.slice(0,-2).replace(/[… ]+$/,'')+'…';g2.fillText(t,40,30);
  let font='60px Georgia,serif',lh=76,l=wrap(text,font,W-80);if(l.length>3){font='48px Georgia,serif';lh=62;l=wrap(text,font,W-80).slice(0,4)}
  let y=78+(H-122-lh*l.length)/2;g2.font=font;g2.fillStyle='#f7efe3';for(const x of l){g2.fillText(x,40,y);y+=lh}
  g2.fillStyle='#3a322b';g2.fillRect(40,H-26,W-80,6);g2.fillStyle='#ff7a3d';g2.fillRect(40,H-26,Math.max(6,(W-80)*Math.min(1,frac)),6);
}
// Dua trek; tiap potongan {t0,t1,data} disimpan supaya bisa diputar ulang dan dimundurkan
class Tracks{
  constructor(){
    this.a=[];this.v=[];this.n=0;this.at=0;this.ab=[];this.held=null;this.error=null;this.onfrag=()=>{};
    const fail=e=>this.error=e;
    this.ae=new AudioEncoder({error:fail,output:(c,m)=>{const d=m?.decoderConfig?.description;if(d&&!this.ai)this.ai=initSegment('audio',{desc:new Uint8Array(d.slice?d.slice(0):d)});
      const u=new Uint8Array(c.byteLength);c.copyTo(u);this.ab.push({data:u,dur:1024});if(this.ab.length>=24)this.cutAudio()}});
    this.ae.configure({codec:'mp4a.40.2',sampleRate:TS,numberOfChannels:1,bitrate:64000});
    this.ve=new VideoEncoder({error:fail,output:(c,m)=>{const d=m?.decoderConfig?.description;if(d&&!this.vi)this.vi=initSegment('video',{w:W,h:H,desc:new Uint8Array(d.slice?d.slice(0):d)});
      const u=new Uint8Array(c.byteLength);c.copyTo(u);this.putFrame(u,Math.round(c.timestamp*TS/1e6))}});
    this.ve.configure({codec:'avc1.42E01F',width:W,height:H,bitrate:500000,framerate:2,avc:{format:'avc'},latencyMode:'realtime'});
  }
  get seconds(){return this.n/TS}
  cutAudio(){if(!this.ab.length||!this.ai)return;const n=this.ab.length*1024;this.a.push({t0:this.at/TS,t1:(this.at+n)/TS,data:fragment(this.at,this.ab)});this.at+=n;this.ab=[];this.onfrag()}
  putFrame(data,t){const h=this.held;if(h&&t>h.t)this.v.push({t0:h.t/TS,t1:t/TS,data:fragment(h.t,[{data:h.data,dur:t-h.t}])});if(data)this.held={data,t};this.onfrag()}
  sound(x){const f=new Float32Array(x.length);for(let i=0;i<x.length;i++)f[i]=x[i]/32768;const a=new AudioData({format:'f32-planar',sampleRate:TS,numberOfFrames:x.length,numberOfChannels:1,timestamp:Math.round(this.n*1e6/TS),data:f});this.ae.encode(a);a.close();this.n+=x.length}
  picture(){const f=new VideoFrame(cv,{timestamp:Math.round(this.n*1e6/TS)});this.ve.encode(f,{keyFrame:true});f.close()}
  // Berhenti sementara: tampilkan semua yang sudah ada, trek tetap bisa disambung
  settle(){this.cutAudio();const h=this.held;if(h&&this.at>h.t)this.putFrame(h.data,this.at)}
  async end(){await this.ae.flush();await this.ve.flush();this.cutAudio();this.putFrame(null,Math.max(this.at,(this.held?.t||0)+TS/2));this.close()}
  close(){for(const e of [this.ae,this.ve])try{e.close()}catch{}}
}
class Job{
  constructor(art,voice,lang,done=null){
    Object.assign(this,{title:art.title,author:art.author,url:art.url,preview:art.preview,voice,lang,state:'menyiapkan',error:'',parts:null,total:0,doneChars:0,ctl:new AbortController,onchange(){}});
    this.paras=art.paras.slice();if(!art.noTitle)this.paras.unshift(art.title+(/[.!?…]$/.test(art.title)?'':'.')+(art.author?`\n\n${lang==='id'?'Oleh':'By'} ${art.author}.`:''));
    this.total=this.paras.reduce((s,p)=>s+p.length,0);this.tr=null;
  }
  get ready(){return !!(this.tr&&this.tr.a.length&&this.tr.v.length&&(this.tr.a.at(-1).t1>=5||this.state==='selesai'))}
  get seconds(){return this.tr?this.tr.seconds:0}
  get estimate(){const s=this.seconds;return this.state==='selesai'?s:Math.max(s,this.total/(s>20&&this.doneChars>400?this.doneChars/s:14))}
  stop(){this.ctl.abort();if(this.tr)this.tr.close()}
  async run(){
    const sig=this.ctl.signal;
    try{
      if(!this.tr){let paras=this.paras;const style=styleFor(this.title,paras.slice(1,5).join('\n'));
      if(this.lang==='id'){this.state='menerjemahkan';this.onchange();const groups=[[]];let size=0;
        for(const p of paras){if(groups.at(-1).length&&size+p.length>(groups.length===1?1100:9000)){groups.push([]);size=0}groups.at(-1).push(p);size+=p.length}
        // kelompok pertama kecil supaya cepat mulai; sisanya diterjemahkan sambil bagian pertama dibacakan
        this.more=groups.slice(1);this.translate();paras=await toIndonesian(groups[0],this.title,sig)}
      const sty=await style;if(sig.aborted)return;
      this.tr=new Tracks;this.tr.onfrag=()=>this.onchange();this.cps=UNITS;this.shown='';this.last=-9;this.began=Date.now();
      this.sty=sty;this.queue=makeParts(paras)}
      this.state='membuat';this.error='';this.onchange();
      for(;;){
        if(!this.queue.length){if(!this.more?.length)break;if(!this.later)this.translate();
          let more;try{more=(await Promise.all(this.later)).flat()}catch(e){this.later=null;throw e}
          this.more=this.later=null;this.queue=makeParts(more,PART);this.total=this.doneChars+this.queue.reduce((s,p)=>s+p.length,0);if(!this.queue.length)break}
        await this.part(this.queue[0],this.sty,sig);if(sig.aborted)return;this.queue.shift();
      }
      await this.tr.end();if(this.tr.error)throw this.tr.error;this.state='selesai';
    }catch(e){if(sig.aborted)return;this.error=e.message||String(e);
      // sisanya bisa disambung lewat run() lagi, kecuali penyandinya sendiri yang rusak
      if(this.tr?.error){this.over=true;try{await this.tr.end()}catch{}}else if(this.tr){await sleep(300);this.tr.settle()}
      this.state='gagal'}
    this.onchange();
  }
  translate(){const sig=this.ctl.signal;this.later=this.more.map((x,i)=>sleep(i*1200).then(()=>toIndonesian(x,this.title,sig)));this.later.forEach(p=>p.catch(()=>{}))}
  async part(text,style,sig){
    let start=0,ok=false;const keepRest=()=>{this.doneChars+=start;this.queue[0]=text.slice(start)};
    for(let a=0;a<8&&!ok;a++){
      const f=new Follower(text.slice(start),this.cps),wait=[];let out=0,left=0;
      const emit=upto=>{
        while(left&&out<upto){const x=wait[0],n=Math.min(x.length,6000);const seg=x.subarray(0,n);if(n===x.length)wait.shift();else wait[0]=x.subarray(n);left-=n;
          const [i,j]=f.phrase(out+.1),frac=(this.doneChars+start+f.pos(out))/Math.max(1,this.total),key=start+':'+i+':'+this.doneChars;
          if(key!==this.shown||this.tr.seconds-this.last>=2){card(this.title,f.text.slice(i,j),frac);this.tr.picture();this.shown=key;this.last=this.tr.seconds}
          this.tr.sound(seg);out+=n/TS}
        if(this.tr.error)throw this.tr.error};
      try{
        for await(const x of speak(text.slice(start),this.voice,style,sig,this.tr.seconds?6e5:12e4)){
          if(sig.aborted)return;f.feed(x);wait.push(x);left+=x.length;
          if(f.t-f.solved>=(f.t<20?1.5:5)){f.solve();
            if(this.tr.seconds<14){emit(f.t);this.began=Date.now()}
            else emit(Math.min(f.t-LOOK,out+Math.max(0,25+1.5*(Date.now()-this.began)/1000-this.tr.seconds)))}
        }
        f.solve(true);emit(f.t+1);this.cps=f.cps;start=text.length;ok=true;
      }catch(e){
        if(!(e instanceof Cut)){keepRest();throw e}f.solve();emit(f.t+1);this.cps=f.cps;
        const p=f.pos(),next=f.ends.find(x=>x>=p-10);if(next===undefined){ok=true;continue}start+=next;while(/\s/.test(text[start]||'x'))start++;ok=start>=text.length;
      }
    }
    if(!ok){keepRest();throw Error('Suara dari Gemini terputus berkali-kali.')}
    this.doneChars+=text.length;this.tr.sound(new Int16Array(TS*.45));
  }
}
// Memberi makan <video>: hanya sekitar posisi putar, dan mengisi ulang bila pengguna mundur
class Player{
  constructor(v,src){
    this.v=v;this.src=src;this.i={a:0,v:0};this.sb={};const M=window.ManagedMediaSource||window.MediaSource;if(!M)throw Error('Perlu iOS 17.1 atau lebih baru.');
    this.ms=new M;v.disableRemotePlayback=true;v.src=this.obj=URL.createObjectURL(this.ms);
    this.ms.addEventListener('sourceopen',()=>{if(this.sb.a)return;try{this.ms.duration=Math.max(5,src().estimate);
      for(const [k,t] of [['v','video/mp4; codecs="avc1.42E01F"'],['a','audio/mp4; codecs="mp4a.40.2"']]){const s=this.sb[k]=this.ms.addSourceBuffer(t);s.addEventListener('updateend',()=>this.pump());this[k+'init']=false}}catch(e){this.err=e}this.pump()},{once:true});
    this.on=()=>this.pump();for(const e of ['timeupdate','seeking','waiting'])v.addEventListener(e,this.on);this.timer=setInterval(this.on,2000);
  }
  pump(){
    const s=this.src(),now=this.v.currentTime;if(!s||!this.sb.a||this.ms.readyState==='closed')return;let all=true;
    for(const k of ['v','a']){const sb=this.sb[k],F=s.tr[k];if(sb.updating){all=false;continue}
      try{
        if(!this[k+'init']){sb.appendBuffer(s.tr[k+'i']);this[k+'init']=true;all=false;continue}
        let end=now,ok=false;for(let i=0;i<sb.buffered.length;i++)if(sb.buffered.start(i)<=now+.3&&sb.buffered.end(i)>now)end=sb.buffered.end(i),ok=true;
        if(!ok){const j=F.findIndex(x=>x.t1>now);this.i[k]=j<0?F.length:j}else{const j=F.findIndex(x=>x.t1>end+.05);this.i[k]=j<0?F.length:j}
        if(this.i[k]<F.length){all=false;if(end<now+90)sb.appendBuffer(F[this.i[k]].data)}
      }catch(e){if(e.name==='QuotaExceededError'){try{if(now>30)sb.remove(0,now-20)}catch{}}else this.err=e}}
    if(this.ms.readyState==='open'&&!this.sb.a.updating&&!this.sb.v.updating){
      if(s.state==='selesai'||s.over){const end=Math.max(s.tr.a.at(-1)?.t1||0,s.tr.v.at(-1)?.t1||0);if(Math.abs(this.ms.duration-end)>.2)try{this.ms.duration=end}catch{}if(all)try{this.ms.endOfStream()}catch{}}
      else if(s.estimate>this.ms.duration+5)try{this.ms.duration=s.estimate}catch{}}
  }
  destroy(){clearInterval(this.timer);for(const e of ['timeupdate','seeking','waiting'])this.v.removeEventListener(e,this.on);URL.revokeObjectURL(this.obj)}
}
// Artikel yang sudah jadi, disimpan di iPhone (12 terakhir)
const shelf={
  open(){return this.db||(this.db=new Promise((ok,no)=>{const r=indexedDB.open('bacakan',1);r.onupgradeneeded=()=>{r.result.createObjectStore('isi',{keyPath:'id'});r.result.createObjectStore('daftar',{keyPath:'id'})};r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)}))},
  async tx(mode,fn){const db=await this.open();return new Promise((ok,no)=>{const t=db.transaction(['isi','daftar'],mode),r=fn(t.objectStore('daftar'),t.objectStore('isi'));t.oncomplete=()=>ok(r&&r.result);t.onerror=()=>no(t.error)})},
  list(){return this.tx('readonly',d=>d.getAll()).then(x=>x.sort((a,b)=>b.at-a.at)).catch(()=>[])},
  get(id){return this.tx('readonly',(d,i)=>i.get(id))},
  async put(j,id){const {a,v,ai,vi}=j.tr;await this.tx('readwrite',(d,i)=>{d.put({id,at:Date.now(),title:j.title,author:j.author,url:j.url,lang:j.lang,voice:j.voice,preview:j.preview,seconds:j.seconds});return i.put({id,tr:{a,v,ai,vi}})});
    for(const x of (await this.list()).slice(12))await this.tx('readwrite',(d,i)=>{d.delete(x.id);return i.delete(x.id)})}
};
