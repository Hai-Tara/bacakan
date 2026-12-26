// Pembungkus fMP4 kecil: satu trek per SourceBuffer (video avc1 atau suara mp4a).
const TS=24000;
const cat=(...a)=>{const p=a.flat(9).map(x=>typeof x==='number'?new Uint8Array([x]):x instanceof Uint8Array?x:new Uint8Array(x));let n=0;for(const x of p)n+=x.length;const o=new Uint8Array(n);n=0;for(const x of p){o.set(x,n);n+=x.length}return o};
const u32=n=>new Uint8Array([n>>>24,n>>>16&255,n>>>8&255,n&255]),u16=n=>new Uint8Array([n>>>8&255,n&255]),u64=n=>cat(u32(Math.floor(n/2**32)),u32(n>>>0));
const str=s=>new TextEncoder().encode(s),box=(t,...a)=>{const b=cat(...a);return cat(u32(b.length+8),str(t),b)},full=(t,v,f,...a)=>box(t,u32(v<<24|f),...a),zero=n=>new Uint8Array(n);
const MATRIX=cat(u32(65536),zero(12),u32(65536),zero(12),u32(0x40000000));
function esds(asc){const d=(t,...a)=>{const b=cat(...a);return cat(t,b.length,b)};return full('esds',0,0,d(3,u16(1),0,d(4,0x40,0x15,zero(3),u32(96000),u32(64000),d(5,asc)),d(6,2)))}
function initSegment(k,cfg){
  const v=k==='video',entry=v?box('avc1',zero(6),u16(1),zero(16),u16(cfg.w),u16(cfg.h),u32(0x480000),u32(0x480000),u32(0),u16(1),zero(32),u16(24),u16(0xffff),box('avcC',cfg.desc))
    :box('mp4a',zero(6),u16(1),zero(8),u16(1),u16(16),u32(0),u32(TS<<16>>>0),esds(ascOf(cfg.desc)));
  return cat(box('ftyp',str('isom'),u32(512),str('isomiso6mp41')),box('moov',full('mvhd',0,0,zero(8),u32(TS),u32(0),u32(65536),u16(256),zero(10),MATRIX,zero(24),u32(2)),
    box('trak',full('tkhd',0,7,zero(8),u32(1),zero(8),zero(8),u16(0),u16(0),u16(v?0:256),u16(0),MATRIX,u32(v?cfg.w<<16:0),u32(v?cfg.h<<16:0)),
      box('mdia',full('mdhd',0,0,zero(8),u32(TS),u32(0),u16(0x55c4),u16(0)),full('hdlr',0,0,u32(0),str(v?'vide':'soun'),zero(12),str('Bacakan'),0),
        box('minf',v?full('vmhd',0,1,zero(8)):full('smhd',0,0,zero(4)),box('dinf',full('dref',0,0,u32(1),full('url ',0,1))),
          box('stbl',full('stsd',0,0,u32(1),entry),full('stts',0,0,u32(0)),full('stsc',0,0,u32(0)),full('stsz',0,0,u32(0),u32(0)),full('stco',0,0,u32(0)))))),
    box('mvex',full('trex',0,0,u32(1),u32(1),u32(0),u32(0),u32(0)))));
}
// Safari memberi ES_Descriptor utuh, Chrome hanya AudioSpecificConfig-nya
function ascOf(d){if(d[0]!==3)return d;let i=0;const len=()=>{let n=0,b;do{b=d[i++];n=n<<7|b&127}while(b&128);return n};
  i=1;len();i+=3;while(i<d.length){const t=d[i++],n=len();if(t===4){i+=13;continue}if(t===5)return d.slice(i,i+n);i+=n}return d}
let seq=0;
// samples: [{data:Uint8Array,dur}] semua keyframe; t = waktu mulai (satuan TS)
function fragment(t,samples){
  const n=samples.length,mk=off=>box('moof',full('mfhd',0,0,u32(seq)),box('traf',full('tfhd',0,0x20020,u32(1),u32(0x02000000)),full('tfdt',1,0,u64(t)),full('trun',0,0x301,u32(n),u32(off),samples.map(s=>[u32(s.dur),u32(s.data.length)]))));
  seq++;const size=mk(0).length;return cat(mk(size+8),box('mdat',samples.map(s=>s.data)));
}
