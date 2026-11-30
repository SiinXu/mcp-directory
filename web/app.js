(function(){
"use strict";
var d=document,root=d.documentElement,loc=root.dataset.loc||"en";
var ev=function(n,p){try{window.ievt&&window.ievt(n,p||{})}catch(e){}};
// theme
var tb=d.querySelector(".theme");
tb&&tb.addEventListener("click",function(){var dark=root.dataset.theme?root.dataset.theme==="dark":matchMedia("(prefers-color-scheme: dark)").matches;var n=dark?"light":"dark";root.dataset.theme=n;try{localStorage.setItem("mcp_theme",n)}catch(e){}ev("theme_switch",{to:n})});
// language: remember choice
d.querySelectorAll("[data-lang]").forEach(function(a){a.addEventListener("click",function(){d.cookie="mcp_lang="+a.dataset.lang+";path=/;max-age=31536000;samesite=lax";ev("lang_switch",{to:a.dataset.lang})})});
d.addEventListener("click",function(e){var dt=d.querySelector("details.lang[open]");if(dt&&!dt.contains(e.target))dt.removeAttribute("open")});
// relative times
var rtf=window.Intl&&Intl.RelativeTimeFormat?new Intl.RelativeTimeFormat(loc==="zh-cn"?"zh-CN":loc==="zh-tw"?"zh-TW":loc,{numeric:"auto"}):null;
function ago(iso){var s=(Date.parse(iso)-Date.now())/1000,a=Math.abs(s);if(!rtf)return iso;if(a<3600)return rtf.format(Math.round(s/60),"minute");if(a<86400)return rtf.format(Math.round(s/3600),"hour");if(a<86400*45)return rtf.format(Math.round(s/86400),"day");if(a<86400*500)return rtf.format(Math.round(s/2592000),"month");return rtf.format(Math.round(s/31536000),"year")}
function tick(){d.querySelectorAll("time[data-ago]").forEach(function(t){t.textContent=ago(t.getAttribute("datetime"));t.title=new Date(t.getAttribute("datetime")).toLocaleString()})}
tick();setInterval(tick,60000);
// reveal on scroll
if("IntersectionObserver" in window&&!matchMedia("(prefers-reduced-motion: reduce)").matches){var io=new IntersectionObserver(function(es){es.forEach(function(x){if(x.isIntersecting){x.target.classList.add("in");io.unobserve(x.target)}})},{rootMargin:"0px 0px -40px"});
d.querySelectorAll(".bento>.card,.ctile,.h-sec").forEach(function(el){if(el.getBoundingClientRect().top<innerHeight)return;el.classList.add("reveal");io.observe(el)})}
// filters (URL state)
var form=d.querySelector("form.tools"),grid=d.getElementById("grid"),cnt=d.querySelector(".count b"),T;
function q(){var u=new URLSearchParams(new FormData(form));[...u.keys()].forEach(function(k){if(!u.get(k)||(k==="sort"&&u.get(k)==="total"))u.delete(k)});return u}
function load(page,append){var u=q();var s=new URLSearchParams(location.search).get("s");var url=new URL(location.href);url.search=u.toString();if(page>1)url.searchParams.set("page",page);if(s)url.searchParams.set("s",s);history.replaceState(history.state,"",url);
 var a=new URLSearchParams(u);a.set("loc",loc);a.set("page",page);
 return fetch("/api/list?"+a,{headers:{accept:"application/json"}}).then(function(r){return r.json()}).then(function(j){if(!j.ok)return;
  if(append)grid.insertAdjacentHTML("beforeend",j.html);else grid.innerHTML=j.html||'<p class="none">—</p>';
  cnt&&(cnt.textContent=cnt.textContent.replace(/[\d.,\s\u00a0KkMm万萬천]+/,function(){return " "+new Intl.NumberFormat(loc).format(j.total)+" "}).trim());
  var m=d.getElementById("more");if(m){if(j.page<j.pages){m.dataset.page=j.page+1;m.hidden=false;var nu=new URL(location.href);nu.searchParams.set("page",j.page+1);m.href=nu.search}else m.hidden=true}tick()})}
if(form){form.addEventListener("change",function(e){ev("filter",{kind:e.target.name,label:e.target.value});load(1)});
 var inp=form.querySelector("input[name=q]");inp.addEventListener("input",function(){clearTimeout(T);T=setTimeout(function(){ev("search",{len:inp.value.length});load(1)},280)});
 form.addEventListener("submit",function(e){e.preventDefault();load(1)});
 d.addEventListener("keydown",function(e){if(e.key==="/"&&d.activeElement.tagName!=="INPUT"&&modal.hidden){e.preventDefault();inp.focus()}})}
var more=d.getElementById("more");more&&more.addEventListener("click",function(e){e.preventDefault();load(+more.dataset.page,true)});
// modal
var modal=d.getElementById("modal"),box=modal.querySelector(".m-box"),body=d.getElementById("m-body"),last=null,openId=null;
function focusables(){return [].slice.call(box.querySelectorAll('a[href],button,input,select,textarea,[tabindex]:not([tabindex="-1"])')).filter(function(x){return x.offsetParent!==null})}
function open(id,push,from){if(!id)return;last=from||d.activeElement;openId=id;body.innerHTML='<div class="m-load" aria-busy="true" style="min-height:40vh"></div>';modal.hidden=false;d.body.classList.add("lock");box.focus();
 fetch("/api/s/"+encodeURIComponent(id)+"?loc="+loc).then(function(r){return r.json()}).then(function(j){if(openId!==id)return;body.innerHTML=j.ok?j.html:'<p class="none">404</p>';tick();var h=box.querySelector("h2");h&&h.setAttribute("tabindex","-1");(box.querySelector(".m-x")).focus()});
 if(push){var u=new URL(location.href);u.searchParams.set("s",id);history.pushState({s:id},"",u)}ev("preview_open",{id:id});}
function close(fromPop){if(modal.hidden)return;modal.hidden=true;d.body.classList.remove("lock");body.innerHTML="";openId=null;
 if(!fromPop){if(history.state&&history.state.s&&!history.state.deep)history.back();else{var u=new URL(location.href);u.searchParams.delete("s");history.replaceState(null,"",u)}}
 if(last&&last.focus)last.focus()}
d.addEventListener("click",function(e){var a=e.target.closest("a.card-link[data-open]");if(a&&!e.metaKey&&!e.ctrlKey&&!e.shiftKey&&e.button===0){e.preventDefault();ev("card_click",{id:a.dataset.open});open(a.dataset.open,true,a);return}
 var row=e.target.closest(".rrow");if(row&&!e.target.closest("a")){var l=row.querySelector("a.card-link");l&&l.click();return}
 if(e.target.closest("[data-close]")){close()}
 var o=e.target.closest("a[data-out],.src-desc a,.c-by a");if(o)ev("outbound_click",{href:o.href});
 var c=e.target.closest("[data-copy]");if(c){var code=c.parentNode.querySelector("code").textContent;(navigator.clipboard?navigator.clipboard.writeText(code):Promise.reject()).then(function(){var t=c.textContent;c.textContent=c.dataset.done;setTimeout(function(){c.textContent=t},1600)}).catch(function(){});ev("copy",{what:"install"})}});
d.addEventListener("keydown",function(e){var a=e.target.closest&&e.target.closest("a.card-link[data-open]");if(a&&e.key===" "){e.preventDefault();a.click()}
 if(modal.hidden)return;if(e.key==="Escape"){e.preventDefault();close()}
 if(e.key==="Tab"){var f=focusables();if(!f.length)return;var first=f[0],lastE=f[f.length-1];if(e.shiftKey&&d.activeElement===first){e.preventDefault();lastE.focus()}else if(!e.shiftKey&&d.activeElement===lastE){e.preventDefault();first.focus()}}});
window.addEventListener("popstate",function(){var s=new URLSearchParams(location.search).get("s");if(s&&s!==openId)open(s,false);else if(!s)close(true)});
var s0=new URLSearchParams(location.search).get("s");if(s0){history.replaceState({s:s0,deep:true},"",location.href);open(s0,false)}
})();
