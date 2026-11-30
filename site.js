(function(){
var de=document.documentElement,rm=matchMedia("(prefers-reduced-motion:reduce)").matches,lenis=null;
var q=function(s){return [].slice.call(document.querySelectorAll(s))};
if(window.Lenis&&!rm){
  lenis=new Lenis({lerp:.09,smoothWheel:true});
  var raf=function(t){lenis.raf(t);requestAnimationFrame(raf)};
  requestAnimationFrame(raf);
  window.lenis=lenis;
}
q('a[href^="#"]').forEach(function(a){
  a.addEventListener("click",function(e){
    var el=document.querySelector(a.getAttribute("href"));
    if(!el)return;
    e.preventDefault();
    if(lenis)lenis.scrollTo(el,{offset:-96,duration:1.2});else el.scrollIntoView({behavior:rm?"auto":"smooth"});
  });
});
addEventListener("pageshow",function(e){if(e.persisted)de.classList.remove("leaving","leaving-back")});
document.addEventListener("click",function(e){
  if(rm||e.defaultPrevented||e.button||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
  var a=e.target.closest&&e.target.closest("a[href]");
  if(!a||a.target||a.hasAttribute("download"))return;
  var u=new URL(a.href,location.href);
  if(u.origin!==location.origin||(u.pathname===location.pathname&&u.search===location.search))return;
  e.preventDefault();
  var dp=function(p){return p.replace(/\/+$/,"").split("/").filter(Boolean).length};
  de.classList.add("leaving");
  if(dp(u.pathname)<dp(location.pathname))de.classList.add("leaving-back");
  setTimeout(function(){location.href=a.href},260);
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
var hero=document.querySelector(".hero>div:first-child"),art=document.querySelector(".art");
if(art)art.setAttribute("data-p",".2");
if(hero)hero.setAttribute("data-p","-.08");
var ps=q("[data-p]"),tick=false;
function u(){var y=window.scrollY;for(var i=0;i<ps.length;i++){ps[i].style.transform="translate3d(0,"+(y*ps[i].getAttribute("data-p")).toFixed(1)+"px,0)"}tick=false}
addEventListener("scroll",function(){if(!tick){tick=true;requestAnimationFrame(u)}},{passive:true});
u();
})();
