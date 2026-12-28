/* Voyager stream style (3.19.0). One setting, saved by the Support alerts page (/api/fleet/look → look.style), decides how
   the on-stream pieces are drawn: "glass" (frosted capsules, round badges, soft edges) or "classic" (the cut-corner look).
   This file reads it every few seconds and sets <html data-style="…">; voyager-glass-overlay.css does the rest.
   ?style=glass or ?style=classic on a source's address pins that source whatever is saved. */
(()=>{'use strict';
const forced=new URLSearchParams(location.search).get('style'),root=document.documentElement,subs=[];let style='';
function set(s){s=s==='classic'?'classic':'glass';if(s===style)return;style=s;root.dataset.style=s;try{localStorage.setItem('voyagerStyle',s);}catch{}for(const f of subs)try{f(s);}catch{}}
async function poll(){if(forced||!/^https?:$/.test(location.protocol))return;try{const r=await fetch('/api/fleet/look',{cache:'no-store'});if(r.ok){const j=await r.json();set(j&&j.look&&j.look.style);}}catch{}}
window.VoyagerStyle={get style(){return style;},on(f){subs.push(f);if(style)try{f(style);}catch{}},set};
let first='glass';try{first=localStorage.getItem('voyagerStyle')||'glass';}catch{}
set(forced==='classic'||forced==='glass'?forced:first);poll();setInterval(poll,6000);
})();
