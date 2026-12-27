// Isi artikel -> paragraf, potongan permintaan, dan kalimat yang ditampilkan.
const NOISE=new Set(['share','subscribe','subscribe now','leave a comment','read more','share this post','upgrade to paid','get more from substack','refer a friend','give a gift subscription','thanks for reading']);
const SKIP=new Set('SCRIPT STYLE FIGURE FIGCAPTION BUTTON FORM NAV FOOTER HEADER ASIDE SVG NOSCRIPT IFRAME TABLE PRE SUP SELECT TEMPLATE'.split(' '));
const SKIP_CLASS=/subscription-widget|subscribe|button-wrapper|share|footnote|captioned|image-link|embed|paywall|poll|comments|digest/i;
const BLOCK=new Set('P H1 H2 H3 H4 H5 H6 LI BLOCKQUOTE'.split(' '));
const clean=t=>t.replace(/https?:\/\/\S+/g,'').replace(/\s+/g,' ').trim();
const useful=t=>(t.match(/[\p{L}\p{N}]/gu)||[]).length>=2&&!NOISE.has(t.toLowerCase().replace(/^[ .!]+|[ .!]+$/g,''));
function paragraphs(root){
  const out=[];let buf='';const flush=()=>{const t=clean(buf);buf='';if(useful(t))out.push(t)};
  (function walk(n){for(const c of n.childNodes){
    if(c.nodeType===3){buf+=c.data;continue}
    if(c.nodeType!==1)continue;const tag=c.tagName.toUpperCase();
    if(tag==='BR'){buf+=' ';continue}
    if(SKIP.has(tag)||(/^(DIV|A|SPAN|SECTION)$/.test(tag)&&SKIP_CLASS.test(c.getAttribute('class')||'')))continue;
    if(BLOCK.has(tag)){flush();walk(c);flush()}else walk(c);
  }})(root);flush();return out;
}
function fromHtml(html,url=''){
  const d=new DOMParser().parseFromString(html,'text/html'),meta=n=>(d.querySelector(`meta[property="${n}"],meta[name="${n}"]`)||{}).content||'';
  let post=null;const pre=d.querySelector('script#preloads-json');if(pre)try{post=JSON.parse(pre.textContent).post}catch{}
  const m=!post&&html.match(/window\._preloads\s*=\s*JSON\.parse\(("(?:[^"\\]|\\.)*")\)/);
  if(m)try{post=JSON.parse(JSON.parse(m[1])).post}catch{}
  if(post&&post.body_html){
    const p=paragraphs(new DOMParser().parseFromString(post.body_html,'text/html').body),words=p.join(' ').split(/\s+/).length;
    if(post.subtitle)p.unshift(post.subtitle.trim());
    return {title:post.title||'Tanpa judul',author:(post.publishedBylines||[]).map(b=>b.name).filter(Boolean).join(', '),url:post.canonical_url||url,paras:p,
      preview:post.audience!=='everyone'&&words<.75*(post.wordcount||0)};
  }
  const root=d.querySelector('.available-content')||d.querySelector('article')||d.querySelector('main')||d.body;
  return {title:meta('og:title')||d.title||'Tanpa judul',author:meta('author'),url:meta('og:url')||url,paras:paragraphs(root),preview:!!d.querySelector('.paywall')};
}
function fromText(text){
  const p=text.split(/\n+/).map(clean).filter(useful);if(!p.length)throw Error('Teksnya kosong.');
  const short=p[0].length<=120&&p.length>1;return {title:short?p[0]:p[0].slice(0,70)+'…',author:'',url:'',paras:short?p.slice(1):p,preview:false,noTitle:!short};
}
// Isi berkas terbesar di dalam zip. Ukurannya dibaca dari daftar isi di ujung berkas (zip buatan iPhone tidak mengisinya di depan).
async function unzip(u){
  const d=new DataView(u.buffer,u.byteOffset,u.length);let e=u.length-22;while(e>=0&&d.getUint32(e,true)!==0x06054b50)e--;
  if(e<0)throw Error('Artikelnya terpotong di jalan. Coba sekali lagi.');
  let p=d.getUint32(e+16,true),best=null;
  for(let n=d.getUint16(e+10,true);n--;){const x={how:d.getUint16(p+10,true),size:d.getUint32(p+20,true),full:d.getUint32(p+24,true),at:d.getUint32(p+42,true)};if(!best||x.full>best.full)best=x;
    p+=46+d.getUint16(p+28,true)+d.getUint16(p+30,true)+d.getUint16(p+32,true)}
  const a=best.at+30+d.getUint16(best.at+26,true)+d.getUint16(best.at+28,true),z=u.slice(a,a+best.size);
  return best.how?new Uint8Array(await new Response(new Blob([z]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()):z;
}
const FIRST=1200,PART=6000; // tiap bagian = satu permintaan dari jatah harian; 6000 huruf sekitar 6 sampai 8 menit suara, di bawah batas Google 655 detik
function splitLong(t,limit){
  const out=[];while(t.length>limit){let cut=0;for(const m of t.slice(0,limit).matchAll(/[.!?…]["'”’)]*\s/g))cut=m.index+m[0].length;
    cut=cut||t.lastIndexOf(' ',limit-1)+1||limit;out.push(t.slice(0,cut).trim());t=t.slice(cut).trim()}
  return t?[...out,t]:out;
}
function makeParts(paras,first=FIRST){
  const parts=[];let cur='';
  for(const p of paras)for(const s of splitLong(p,PART)){
    if(cur&&cur.length+s.length+2>(parts.length?PART:first)){parts.push(cur);cur=''}
    cur=cur?cur+'\n\n'+s:s}
  return cur?[...parts,cur]:parts;
}
function phrases(text,width=82){
  const out=[];
  for(const m of text.matchAll(/[^\n]+?(?:[.!?…]+["'”’)]*(?=\s|$)|(?=\n|$))/g)){
    let a=m.index,b=a+m[0].length;while(a<b&&/\s/.test(text[a]))a++;
    while(b-a>width){const s=text.slice(a,a+width);let c=Math.max(...[', ','; ',' – ',' — ',': '].map(x=>s.lastIndexOf(x)));
      c=c>width*.4?c+1:s.lastIndexOf(' ');if(c<=0)c=width;out.push([a,a+c]);a+=c;while(/\s/.test(text[a]||'x'))a++}
    if(b>a)out.push([a,b])}
  return out.length?out:[[0,text.length]];
}
// Lama ucap relatif: angka dan simbol diucapkan jauh lebih panjang daripada ditulis
function weights(t){
  const w=new Float64Array(t.length+1);
  for(let i=0;i<t.length;i++){const c=t[i],n=t[i+1]||'';let x=1;
    if(/\d/.test(c))x=4.2;else if('%$€£<>=+&#@'.includes(c))x=7;else if(',;:–—'.includes(c)&&/\s/.test(n))x=3;
    else if('.!?…'.includes(c)&&(!n||/[\s"'”’)]/.test(n)))x=6;else if(c==='\n')x=2.5;
    else if(/\p{Lu}/u.test(c)&&(/\p{Lu}/u.test(t[i-1]||'')||/\p{Lu}/u.test(n)))x=2.5;
    w[i+1]=w[i]+x}
  return w;
}
const lower=(a,x)=>{let l=0,h=a.length;while(l<h){const m=l+h>>1;a[m]<x?l=m+1:h=m}return l},upper=(a,x)=>{let l=0,h=a.length;while(l<h){const m=l+h>>1;a[m]<=x?l=m+1:h=m}return l};
// Kalimat yang sedang dibacakan: jeda di suara dijodohkan dengan tanda baca (pemrograman dinamis, sama dengan versi PC)
class Follower{
  constructor(text,cps){
    this.text=text;this.cps=cps;this.w=weights(text);this.ph=phrases(text);const M=new Map;
    for(const m of text.matchAll(/[,;:–—](?=\s)|[.!?…]+["'”’)]*(?=\s|$)/g))M.set(m.index+m[0].length,'.!?…'.includes(m[0][0])?1:0);
    this.marks=[[0,1],...[...M].sort((a,b)=>a[0]-b[0])];if(this.marks.at(-1)[0]<text.length)this.marks.push([text.length,1]);
    this.ends=this.marks.slice(1).filter(m=>m[1]).map(m=>m[0]);this.pauses=[];this.t=this.quiet=0;this.rest=[];this.lt=[0];this.lw=[0];this.solved=-1;
  }
  feed(x){ // Int16Array
    if(this.rest.length){const j=new Int16Array(this.rest.length+x.length);j.set(this.rest);j.set(x,this.rest.length);x=j}
    const S=480,n=Math.floor(x.length/S);this.rest=x.slice(n*S);
    for(let k=0;k<n;k++){let e=0;for(let i=k*S;i<k*S+S;i++)e+=x[i]*x[i];
      if(Math.sqrt(e/S)<=220)this.quiet+=.02;else{if(this.quiet>=.14&&this.t>.5)this.pauses.push([this.t,this.quiet]);this.quiet=0}
      this.t+=.02}
  }
  solve(final=false){
    const P=[[0,1],...this.pauses];if(final)P.push([this.t,1]);const M=this.marks,mw=M.map(m=>this.w[m[0]]),B=M.length,strong=[0],lp=[0];
    for(const m of M)strong.push(strong.at(-1)+m[1]);for(const p of P)lp.push(lp.at(-1)+Math.min(1,Math.max(0,(p[1]-.3)*2.5)));
    const cost=P.map(()=>new Float64Array(B).fill(Infinity)),back=P.map(()=>new Array(B));cost[0][0]=0;
    for(let i=1;i<P.length;i++){const [t,d]=P[i];
      for(let i0=Math.max(0,i-14);i0<i;i0++){const dt=t-P[i0][0];if(dt<.25)continue;const row=cost[i0],want=dt*this.cps,sig=.1*dt+.35;
        for(let j0=0;j0<B;j0++){if(row[j0]===Infinity)continue;
          for(let j=Math.max(j0+1,lower(mw,mw[j0]+.55*want-8)),hi=Math.min(B,lower(mw,mw[j0]+1.6*want+8));j<hi;j++){
            const f=(dt-(mw[j]-mw[j0])/this.cps)/sig,c=row[j0]+f*f+1.3*(strong[j]-strong[j0+1])+1.2*(lp[i]-lp[i0+1])+(M[j][1]?Math.max(0,.42-d)*5:Math.max(0,d-.45)*2.5);
            if(c<cost[i][j]){cost[i][j]=c;back[i][j]=[i0,j0]}}}}}
    let best=null;const L=P.length-1;
    if(final&&cost[L][B-1]<Infinity)best=[L,B-1];
    else for(let i=L;i>Math.max(-1,L-8);i--){let j=0;for(let k=1;k<B;k++)if(cost[i][k]<cost[i][j])j=k;
      if(cost[i][j]<Infinity){const c=cost[i][j]+1.2*(lp.at(-1)-lp[i+1])+.05*(P[L][0]-P[i][0]);if(!best||c<best[2])best=[i,j,c]}}
    if(!best)return;const path=[];for(let n=best;n;n=back[n[0]][n[1]])path.unshift(n);
    this.lt=path.map(n=>P[n[0]][0]);this.lw=path.map(n=>mw[n[1]]);const T=this.lt.at(-1);
    if(T>12)this.cps=Math.min(30,Math.max(9,.5*this.cps+.5*this.lw.at(-1)/T));this.solved=this.t;
  }
  pos(t=this.t){
    let w;const n=this.lt.length-1;if(t>this.lt[n])w=this.lw[n]+(t-this.lt[n])*this.cps;
    else{const i=Math.max(1,lower(this.lt,t));w=n?this.lw[i-1]+(this.lw[i]-this.lw[i-1])*(t-this.lt[i-1])/(this.lt[i]-this.lt[i-1]):0}
    return Math.max(0,Math.min(this.text.length,upper(this.w,w)-1));
  }
  phrase(t){const p=this.pos(t);return this.ph.find(x=>p<x[1])||this.ph.at(-1)}
}
