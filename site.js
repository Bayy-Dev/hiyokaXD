(function(){
var de=document.documentElement,rm=matchMedia("(prefers-reduced-motion:reduce)").matches,lenis=null;
var q=function(s){return [].slice.call(document.querySelectorAll(s))};
if(window.Lenis&&!rm){
  lenis=new Lenis({lerp:.09,smoothWheel:true});
  var raf=function(t){lenis.raf(t);requestAnimationFrame(raf)};
  requestAnimationFrame(raf);
  window.lenis=lenis;
}
/* alert kartu: jatuh dari atas layar, hilang otomatis (pakai hyAlert("pesan") dari mana saja) */
window.hyAlert=function(msg,title){
  var old=document.querySelector(".halert");if(old)old.remove();
  var d=document.createElement("div");d.className="halert";d.setAttribute("role","alert");
  d.innerHTML='<span class="hi"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 8v5M12 16.5v.1"/><path d="M10.3 4.3L2.9 17.2A2 2 0 0 0 4.6 20.2h14.8a2 2 0 0 0 1.7-3L13.7 4.3a2 2 0 0 0-3.4 0z"/></svg></span><div class="ht"><b></b><span></span></div><button type="button" class="hx" aria-label="Tutup"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>';
  d.querySelector("b").textContent=title||"Error";
  d.querySelector(".ht span").textContent=msg;
  document.body.appendChild(d);
  var gone=false,t;
  function close(){if(gone)return;gone=true;clearTimeout(t);d.classList.add("out");setTimeout(function(){d.remove()},rm?0:320)}
  d.querySelector(".hx").addEventListener("click",close);
  t=setTimeout(close,3800);
};
/* navbar pill ngambang (hp) + menu tools mekar dari tombol tengah */
var fnavCollapse=null,fnavIntro=null,fnavLeave=null;
(function(){
var sv=function(p){return '<svg viewBox="0 0 24 24" aria-hidden="true">'+p+'</svg>'};
var I={
home:'<path d="M4 11l8-7 8 7v8.5a1.5 1.5 0 0 1-1.5 1.5H15v-6H9v6H5.5A1.5 1.5 0 0 1 4 19.5z"/>',
wrench:'<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>',
x:'<path d="M6 6l12 12M18 6L6 18"/>',
menu:'<path d="M5 7.5h14M5 12h14M5 16.5h14"/>',
info:'<circle cx="12" cy="12" r="9"/><path d="M9.6 9.6a2.6 2.6 0 1 1 3.7 2.4c-.8.4-1.3 1-1.3 1.9M12 17.2v.1"/>'
};
var T=[
{n:"AIO Downloader",h:"/download",c:"var(--blue)",f:"#fff",p:'<path d="M12 4v11m0 0l-4.5-4.5M12 15l4.5-4.5M5 20h14"/>'},
{n:"Upscaler HD",h:"/hd",c:"var(--sky)",p:'<rect x="3" y="4" width="18" height="16" rx="5"/><circle cx="9" cy="10" r="1.6"/><path d="M4.5 18l5-5 3.5 3.5 2.5-2.5 4 4"/>'},
{n:"Kompres Gambar",h:"/kompres",c:"var(--paper)",p:'<path d="M4 9h5V4M20 9h-5V4M4 15h5v5M20 15h-5v5"/>'},
{n:"Hapus Background",h:"/removebg",c:"#cfe3ff",p:'<circle cx="6" cy="6" r="2.5"/><circle cx="6" cy="18" r="2.5"/><path d="M8 7.5L20 18M8 16.5L20 6"/>'},
{n:"Video ke MP3",h:"/video-ke-mp3",c:"var(--sky)",p:'<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>'},
{n:"Media To Url",h:"/foto-ke-link",c:"#ffe28a",p:'<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>'},
{n:"Glass Card IG",h:"/glass",c:"var(--sky)",p:'<rect x="3" y="5" width="18" height="14" rx="4"/><path d="M7 9.5h6M7 13h10"/>'},
{n:"Cari Pinterest",h:"/pinterest",c:"#ffe28a",p:'<path d="M12 21v-7M8.5 4h7l-1 6 3 3.5H6.5l3-3.5z"/>'},
{n:"Gambar ke Prompt",h:"/gambar-ke-prompt",c:"var(--sky)",p:'<rect x="3" y="4" width="14" height="14" rx="3"/><circle cx="8" cy="9" r="1.4"/><path d="M4 16l4-4 3 3 2-2 3 3M19 3v4M17 5h4"/>'},
{n:"Gambar ke XML AM",h:"/gambar-ke-xml",c:"#ffe28a",p:'<path d="M4 18c0-6 4-12 10-12M14 6l-4 .5M14 6l-.5 4M18 20l3-3-3-3M14 17h7"/>'},
{n:"AM Preset Finder",err:1,c:"#cfe3ff",p:'<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5M9 11h4M11 9v4"/>'}
];
/* teks berjalan di beranda: otomatis memuat semua tool yang sudah punya link (h) di daftar T.
   Tool baru cukup ditambahkan ke T, namanya langsung muncul di sini dan di menu. */
(function(){
  var tk=document.querySelector(".tk");if(!tk)return;
  var names=T.filter(function(t){return t.h}).map(function(t){return t.n.toUpperCase()});
  if(!names.length)return;
  var box=tk.parentNode,lastW=0,timer=0;
  function span(k){
    var s=document.createElement("span");
    for(var i=0;i<k;i++)names.forEach(function(x){var b=document.createElement("b");b.textContent=x;s.appendChild(b)});
    return s;
  }
  function build(){
    lastW=window.innerWidth;
    tk.style.animation="none";tk.innerHTML="";
    var probe=span(1);tk.appendChild(probe);
    var w1=Math.max(probe.getBoundingClientRect().width,1),
        need=Math.max(1,Math.ceil((box.clientWidth||lastW)/w1));
    tk.innerHTML="";
    var a=span(need);tk.appendChild(a);tk.appendChild(a.cloneNode(true)); /* dua salinan sama persis: loop -50% mulus */
    tk.style.animation="";
    tk.style.animationDuration=Math.max(12,a.getBoundingClientRect().width/55)+"s"; /* kecepatan tetap ±55px/detik */
  }
  build();
  if(document.fonts&&document.fonts.ready)document.fonts.ready.then(build);
  addEventListener("resize",function(){
    clearTimeout(timer);
    timer=setTimeout(function(){if(window.innerWidth!==lastW)build()},250);
  });
})();
var faq=document.getElementById("faq")?"#faq":document.getElementById("tanya-jawab")?"#tanya-jawab":"/#faq";
var isHome=/^\/(index(\.html)?)?$/.test(location.pathname);
var fan=T.map(function(t,i){
  var a=t.h?'<a class="fi" href="'+t.h+'"':'<button type="button" class="fi"';
  a+=' role="menuitem" style="--c:'+t.c+(t.f?';--fg:'+t.f:'')+';--i:'+i+'" data-n="'+t.n+'"'+(t.h||t.err?'':' data-soon="1"')+(t.err?' data-err="1"':'')+' aria-label="'+t.n+(t.err?' (error)':t.h?'':' (segera hadir)')+'">'+sv(t.p);
  return a+(t.h?'</a>':'</button>');
}).join("");
var box=document.createElement("div");
box.innerHTML='<div class="fscrim"></div>'+
'<nav class="fnav" aria-label="Navigasi bawah">'+
'<a class="fb fl'+(isHome?' on':'')+'" href="/" data-home aria-label="Beranda">'+sv(I.home)+'</a>'+
'<div class="ftool"><div class="fan" id="fan" role="menu" aria-label="Daftar tools">'+fan+'</div>'+
'<button type="button" class="fb big" aria-expanded="false" aria-controls="fan" aria-label="Tools"><span class="w">'+sv(I.wrench)+'</span><span class="x">'+sv(I.x)+'</span><span class="m">'+sv(I.menu)+'</span></button></div>'+
'<a class="fb fr" href="'+faq+'" aria-label="Informasi">'+sv(I.info)+'</a>'+
'</nav><div class="ftoast" role="status"></div>';
while(box.firstChild)de.appendChild(box.firstChild);
var nav=document.querySelector(".fnav"),big=nav.querySelector(".big"),toast=document.querySelector(".ftoast"),items=[].slice.call(nav.querySelectorAll(".fi")),tt;
function place(){
  /* kipas dua lapis: 4 tool pertama di lapis dalam (dekat tombol tengah, tidak menutupi tombol Beranda/Info),
     sisanya di lapis luar. Jari-jari dibatasi lebar layar supaya tidak keluar layar di HP kecil. */
  var n=items.length,n1=Math.min(4,n),A=[[n1,40,140],[n-n1,30,150]];
  var m=(items[0].offsetWidth||44)/2+16; /* jarak aman tombol terluar ke tepi layar: setengah tombol + 16px */
  var r2=Math.min(168,(innerWidth/2-m)/Math.cos(30*Math.PI/180)),r1=Math.min(100,r2-54),R=[r1,r2],k=0;
  A.forEach(function(g,ring){
    for(var j=0;j<g[0];j++,k++){
      var a=(g[0]>1?g[2]-j*(g[2]-g[1])/(g[0]-1):90)*Math.PI/180,el=items[k];
      el.style.setProperty("--x",(R[ring]*Math.cos(a)).toFixed(1)+"px");
      el.style.setProperty("--y",(-R[ring]*Math.sin(a)).toFixed(1)+"px");
    }
  });
}
function setOpen(o){
  de.classList.toggle("fopen",o);
  big.setAttribute("aria-expanded",o?"true":"false");
  if(!o){toast.classList.remove("show")}
}
var mini=false,ref=scrollY,hold=0;
function setMini(m){
  if(m===mini)return;
  mini=m;
  if(m)setOpen(false);
  nav.classList.toggle("mini",m);
  big.setAttribute("aria-label",m?"Buka menu":"Tools");
  if(!m){ref=scrollY;hold=performance.now()+450}
}
addEventListener("scroll",function(){
  if(mini||performance.now()<hold)return;
  if(Math.abs(scrollY-ref)>24)setMini(true);
},{passive:true});
var t1,t2;
function intro(){
  clearTimeout(t1);clearTimeout(t2);
  setOpen(false);
  if(rm)return;
  nav.style.transition="none";
  mini=true;nav.classList.add("mini","fhide");
  big.setAttribute("aria-label","Buka menu");
  void nav.offsetWidth;
  nav.style.transition="";
  t1=setTimeout(function(){
    nav.classList.remove("fhide");
    t2=setTimeout(function(){setMini(false)},1000);
  },300);
}
fnavIntro=intro;
fnavCollapse=function(){clearTimeout(t1);clearTimeout(t2);var was=mini;setMini(true);return !was};
/* pindah halaman lewat tombol tools: kipas menutup -> navbar menciut ke tengah -> turun ke bawah -> pindah halaman */
fnavLeave=function(go){
  clearTimeout(t1);clearTimeout(t2);
  var wasOpen=de.classList.contains("fopen"),wasMini=mini;
  setOpen(false);
  setTimeout(function(){
    setMini(true);
    setTimeout(function(){nav.classList.add("fhide");go()},wasMini?0:520);
  },wasOpen?260:0);
};
intro();
function say(t){toast.textContent=t;toast.classList.add("show");clearTimeout(tt);tt=setTimeout(function(){toast.classList.remove("show")},1800)}
place();addEventListener("resize",place);
big.addEventListener("click",function(){
  if(mini){clearTimeout(t1);clearTimeout(t2);nav.classList.remove("fhide");setMini(false);return}
  setOpen(!de.classList.contains("fopen"));
});
document.querySelector(".fscrim").addEventListener("click",function(){setOpen(false)});
addEventListener("keydown",function(e){if(e.key==="Escape")setOpen(false)});
items.forEach(function(el){el.addEventListener("click",function(){
  if(el.hasAttribute("data-err")){setOpen(false);hyAlert(el.getAttribute("data-n")+" sedang bermasalah")}else if(el.hasAttribute("data-soon")){say(el.getAttribute("data-n")+" segera hadir")}else{setOpen(false)}
})});
nav.querySelectorAll("a.fb").forEach(function(a){a.addEventListener("click",function(e){
  setOpen(false);
  if(a.hasAttribute("data-home")&&isHome){e.preventDefault();if(lenis)lenis.scrollTo(0,{duration:1.1});else scrollTo({top:0,behavior:rm?"auto":"smooth"})}
})});
})();
q('a[href^="#"]').forEach(function(a){
  a.addEventListener("click",function(e){
    var el=document.querySelector(a.getAttribute("href"));
    if(!el)return;
    e.preventDefault();
    if(lenis)lenis.scrollTo(el,{offset:-96,duration:1.2});else el.scrollIntoView({behavior:rm?"auto":"smooth"});
  });
});
addEventListener("pageshow",function(e){if(e.persisted){de.classList.remove("leaving","leaving-back");if(fnavIntro)fnavIntro()}});
document.addEventListener("click",function(e){
  if(rm||e.defaultPrevented||e.button||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
  var a=e.target.closest&&e.target.closest("a[href]");
  if(!a||a.target||a.hasAttribute("download"))return;
  var u=new URL(a.href,location.href);
  if(u.origin!==location.origin||(u.pathname===location.pathname&&u.search===location.search)||u.pathname.indexOf("/api/")===0)return;
  e.preventDefault();
  if(a.classList.contains("fi")&&fnavLeave){
    fnavLeave(function(){
      de.classList.add("leaving");
      setTimeout(function(){location.href=a.href},450);
    });
    return;
  }
  var dp=function(p){return p.replace(/\/+$/,"").split("/").filter(Boolean).length};
  var back=dp(u.pathname)<dp(location.pathname),wait=0;
  if(back&&fnavCollapse&&fnavCollapse())wait=520;
  setTimeout(function(){
    de.classList.add("leaving");
    if(back)de.classList.add("leaving-back");
    setTimeout(function(){location.href=a.href},260);
  },wait);
});
q("img").forEach(function(i){
  if(i.complete)return;
  i.classList.add("sk");
  var off=function(){i.classList.remove("sk")};
  i.addEventListener("load",off,{once:true});i.addEventListener("error",off,{once:true});
});
if(rm||!("IntersectionObserver" in window))return;
q(".grid,.stats,.steps,.chips,.list").forEach(function(g){[].slice.call(g.children).forEach(function(c,i){c.style.setProperty("--d",(i%4)*80+"ms")})});
var els=q("section>h2,section>.wrap>h2,.sub,.platforms p,.card,.stats div,details,.step,.chip");
els.forEach(function(e){e.classList.add("rv")});
var io=new IntersectionObserver(function(es){es.forEach(function(x){var t=x.target;if(x.isIntersecting){t.classList.add("in")}else if(x.boundingClientRect.top>0){t.classList.remove("in")}})},{threshold:.1,rootMargin:"0px 0px -6% 0px"});
els.forEach(function(e){io.observe(e)});
var hero=document.querySelector(".hero>div:first-child");
if(hero)hero.setAttribute("data-p","-.08");
var ps=q("[data-p]"),tick=false;
function u(){var y=window.scrollY;for(var i=0;i<ps.length;i++){ps[i].style.transform="translate3d(0,"+(y*ps[i].getAttribute("data-p")).toFixed(1)+"px,0)"}tick=false}
addEventListener("scroll",function(){if(!tick){tick=true;requestAnimationFrame(u)}},{passive:true});
u();
})();

/* statistik beranda: hitung dari kartu di daftar tools */
(function(){
  var t=document.getElementById("st-tools"),a=document.getElementById("st-active");
  if(!t||!a)return;
  t.textContent=document.querySelectorAll("#tools .card").length;
  a.textContent=document.querySelectorAll("#tools .card .tag.on").length;
})();

/* dropdown tanya jawab: buka dan tutup dengan animasi tinggi */
(function(){
  var rm=matchMedia("(prefers-reduced-motion:reduce)").matches;
  [].slice.call(document.querySelectorAll("details")).forEach(function(d){
    var s=d.querySelector("summary"),anim=null,target=d.open;
    if(!s||rm||!d.animate)return;
    s.addEventListener("click",function(e){
      e.preventDefault();
      var h0=d.offsetHeight,h1;
      if(anim){anim.onfinish=anim.oncancel=null;anim.cancel();anim=null}
      target=!target;
      d.classList.remove("closing");
      if(target){d.open=true;h1=d.offsetHeight}
      else{d.open=false;h1=d.offsetHeight;d.open=true;d.classList.add("closing")}
      d.style.overflow="hidden";
      var a=anim=d.animate({height:[h0+"px",h1+"px"]},{duration:340,easing:"cubic-bezier(.2,.8,.2,1)"});
      a.onfinish=function(){
        if(!target)d.open=false;
        d.classList.remove("closing");d.style.overflow="";anim=null;
      };
    });
  });
})();
