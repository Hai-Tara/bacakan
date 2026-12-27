const $=id=>document.getElementById(id),v=$('v');
let job=null,player=null,art=null;
const mins=s=>s<60?Math.round(s)+' dtk':Math.round(s/60)+' mnt';
const pip=()=>v.webkitPresentationMode==='picture-in-picture'||document.pictureInPictureElement===v;

function view(){
  const k=!!keep.get('kunci','');
  $('setup').hidden=k;$('play').hidden=!k||!job;$('start').hidden=!k||!!job;$('rest').hidden=!k;
}
function button(){
  if(!job)return;
  const g=$('go'),dead=job.state==='gagal';g.disabled=!job.ready&&!dead;
  g.textContent=dead?(job.ready&&!job.over?'Lanjutkan':'Coba lagi'):!job.ready?(job.state==='menerjemahkan'?'Menerjemahkan…':'Menyiapkan suara…')
    :v.paused?'Putar melayang':pip()?'Jeda':'Melayangkan';
}
function draw(){
  if(!job)return;
  $('title').textContent=job.title;
  $('by').textContent=[job.author,mins(job.estimate||job.seconds)].filter(Boolean).join(' · ');
  $('err').textContent=job.error||'';
  $('note').textContent=job.preview?'Artikel ini khusus pelanggan, jadi yang terbaca hanya pratinjaunya. Untuk versi penuh, salin teksnya dari Substack lalu tempel di sini.'
    :job.ready?'Setelah melayang, kembali ke Substack. Suaranya tetap jalan.':job.state==='gagal'?'':quota.kabar||'Biasanya sekitar 15 detik.';
  if(job.ready&&!player)try{
    player=new Player(v,()=>job);
    const at=keep.get('at:'+job.id,0);
    if(at>5)v.addEventListener('loadedmetadata',()=>{try{v.currentTime=at}catch{}},{once:true});
    if('mediaSession'in navigator)navigator.mediaSession.metadata=new MediaMetadata({title:job.title,artist:job.author||'Bacakan',artwork:[{src:'icon.png',sizes:'512x512',type:'image/png'}]});
  }catch(e){$('err').textContent=e.message}
  if(player)player.pump();
  button();showQuota();
}
function clear(){
  v.pause();if(job&&job.stop)job.stop();
  if(player){player.destroy();player=null}
  v.removeAttribute('src');v.load();job=null;
}
function idOf(a,voice,lang){
  let h=5381n;for(const c of JSON.stringify([a.title,a.paras,voice,lang]))h=(h*33n^BigInt(c.codePointAt(0)))&0xffffffffffffffffn;
  return h.toString(16);
}
async function make(a){
  const voice=$('voice').value||'Sulafat',lang=$('lang').value,id=idOf(a,voice,lang);
  clear();art=a;$('err').textContent='';
  if((await shelf.list()).some(x=>x.id===id))return replay(id);
  const j=job=new Job(a,voice,lang);j.id=id;j.onchange=()=>{if(job===j)draw()};
  view();draw();scrollTo(0,0);
  await work(j);
}
async function work(j){
  await j.run();home();const id=j.id;
  if(j.state==='selesai'&&job===j){try{await shelf.put(j,id)}catch(e){console.warn(e)}home()}
}
async function replay(id){
  const m=(await shelf.list()).find(x=>x.id===id),d=await shelf.get(id);
  clear();if(!m||!d){view();return home()}
  job={...m,id,state:'selesai',error:'',ready:true,estimate:m.seconds,tr:d.tr};view();draw();scrollTo(0,0);
}
function float(){
  try{
    if(v.webkitSupportsPresentationMode&&v.webkitSupportsPresentationMode('picture-in-picture'))v.webkitSetPresentationMode('picture-in-picture');
    else if(document.pictureInPictureEnabled)v.requestPictureInPicture().catch(()=>{});
  }catch{}
}
$('go').onclick=()=>{
  if(job.state==='gagal'){
    if(!job.ready||job.over)return make(art);
    work(job);if(v.paused)v.play().catch(()=>{});float();return}
  if(!v.paused){pip()?v.pause():float();return}
  v.play().then(float).catch(e=>{$('err').textContent='Tidak bisa diputar: '+e.message});float();
};
// Substack menolak diambil langsung oleh halaman lain, jadi Pintasan iPhone yang mengambil artikelnya
function viaShortcut(link){
  const u=new URL(link);for(const k of [...u.searchParams.keys()])if(/^(utm_|r$|triedRedirect|showWelcome)/.test(k))u.searchParams.delete(k);
  $('err').textContent='';$('startnote').textContent='Mengambil artikel lewat Pintasan…';
  setTimeout(()=>{$('startnote').textContent='';if(!document.hidden&&!job)$('err').textContent='Pintasan "Bacakan tanpa PC" tidak terbuka. Ketuk Bacakan lagi lalu pilih Buka, atau tempel teks artikelnya.'},15000);
  location.href='shortcuts://run-shortcut?name='+encodeURIComponent('Bacakan tanpa PC')+'&input=text&text='+encodeURIComponent(u.href);
}
$('make').onclick=()=>{
  try{
    const t=$('what').value.trim();
    const link=t.match(/https?:\/\/\S+/);if(link&&t.length-link[0].length<200&&!/\n\s*\n/.test(t))return viaShortcut(link[0]);
    make(fromText(t));
  }catch(e){$('err').textContent=e.message}
};
$('other').onclick=()=>{clear();art=null;$('err').textContent='';view();home()};

const speeds=[1,1.15,1.3,1.5,.9];
function speed(x){v.defaultPlaybackRate=v.playbackRate=x;$('speed').textContent='Kecepatan '+String(x).replace('.',',')+'×';keep.set('speed',x)}
$('speed').onclick=()=>speed(speeds[(speeds.indexOf(v.defaultPlaybackRate)+1)%speeds.length]);
for(const k of ['voice','lang'])$(k).onchange=()=>{keep.set(k,$(k).value);if(art)make(art)};
for(const e of ['play','pause','webkitpresentationmodechanged','enterpictureinpicture','leavepictureinpicture'])v.addEventListener(e,button);
let mark=0;
v.addEventListener('timeupdate',()=>{if(job&&v.currentTime>.5&&Math.abs(v.currentTime-mark)>3){mark=v.currentTime;keep.set('at:'+job.id,mark|0)}});
v.addEventListener('ended',()=>{if(job)keep.set('at:'+job.id,0)});
// iOS bisa membuang video yang lama dijeda: pasang lagi dan lanjut dari posisi terakhir
function revive(){
  if(!job||!player||!(v.error||player.ms.readyState==='closed'&&player.sb.a))return;
  player.destroy();player=null;draw();
}
v.addEventListener('error',()=>setTimeout(revive,300));
document.addEventListener('visibilitychange',()=>{if(!document.hidden)setTimeout(revive,300)});
if('mediaSession'in navigator)for(const [a,d] of [['seekbackward',-15],['seekforward',15]])
  try{navigator.mediaSession.setActionHandler(a,()=>{v.currentTime=Math.max(0,v.currentTime+d)})}catch{}

$('keyform').onsubmit=e=>{
  e.preventDefault();
  const k=$('key').value.replace(/\s+/g,'');$('key').value='';
  if(k.length<20){$('err').textContent='Kuncinya belum lengkap. Salin ulang dari Google AI Studio.';return}
  keep.set('kunci',k);$('err').textContent='';view();home();incoming();
};
$('forget').onclick=()=>{if(confirm('Hapus kunci Gemini dari iPhone ini?')){clear();keep.set('kunci','');view()}};

function showQuota(){
  const n=quota.left(),need=job&&job.total&&job.state!=='selesai'?1+Math.ceil(Math.max(0,job.total*(job.lang==='id'?1.1:1)-FIRST)/PART):0;
  $('quota').textContent=`Perkiraan sisa jatah suara hari ini: ${n} dari ${PER_DAY*TTS.length} bagian, kira-kira ${n*7} menit suara (1 bagian sekitar 7 menit). `+
    (need?`Artikel ini perlu sekitar ${need} bagian. `:'')+`Terisi lagi pukul ${clock(resetAt())}.`;
  const l=log.get();$('logbox').hidden=!l.length;
  $('log').replaceChildren(...l.slice().reverse().map(([t,m,c,w])=>{const li=document.createElement('li');li.textContent=`${clock(t)} · ${m} · ${c} huruf · ${w}`;return li}));
}
async function home(){
  showQuota();
  const l=await shelf.list();
  $('items').replaceChildren(...l.map(a=>{
    const b=document.createElement('button');b.className='item';b.textContent=a.title;
    const s=document.createElement('span');s.textContent=[a.author,mins(a.seconds),a.lang==='id'?'Indonesia':''].filter(Boolean).join(' · ');
    b.append(s);b.onclick=()=>{art=null;replay(a.id)};return b}));
  $('lib').hidden=!l.length;
}

// Dari Pintasan iPhone: #z=<zip berisi HTML, base64>, #b=<HTML base64> atau #t=<teks>. Zip karena Safari membuang alamat di atas sekitar 500 ribu huruf. Bagian setelah # tidak dikirim ke server tempat halaman ini berada.
quota.onubah=log.onubah=showQuota;quota.onkabar=()=>{if(job&&!job.ready)draw()};
let pending=location.hash;
async function readHash(h){
  let raw=h.slice(3);try{raw=decodeURIComponent(raw)}catch{}
  if(/^#[bz]=/.test(h)){
    raw=raw.replace(/-/g,'+').replace(/_/g,'/').replace(/[^A-Za-z0-9+/=]/g,'');
    let u=Uint8Array.from(atob(raw),c=>c.charCodeAt(0));if(h[1]==='z')u=await unzip(u);raw=new TextDecoder().decode(u);
  }else if(!h.startsWith('#t='))return null;
  const a=/<(html|body|article|p|div)\b/i.test(raw)?fromHtml(raw):fromText(raw);
  if(a.paras.join('').length<40)throw Error('Tidak ada tulisan yang bisa dibaca dari halaman ini. Coba tempel teksnya.');
  return a;
}
async function incoming(){
  if(!pending)return;const mine=pending;
  $('err').textContent=$('waiting').textContent='';
  let a=null;try{a=await readHash(mine)}catch(e){$('err').textContent=e.message||'Artikelnya tidak terbaca.'}
  if(mine!==pending)return;
  if(a&&!keep.get('kunci','')){                      // kunci belum ada: artikelnya tetap menunggu
    $('waiting').textContent=`Artikel siap: ${a.title} (${a.paras.join(' ').split(/\s+/).length} kata). Langsung dibacakan setelah kunci disimpan.`;return}
  pending='';history.replaceState(null,'',location.pathname);if(a)make(a);
}
addEventListener('hashchange',()=>{pending=location.hash;incoming()});

for(const [n,d] of Object.entries(VOICES))$('voice').add(new Option(d+' ('+n+')',n));
$('voice').value=keep.get('voice','Sulafat');if(!$('voice').value)$('voice').value='Sulafat';
$('lang').value=keep.get('lang','id');
speed(keep.get('speed',1));view();home();incoming();
