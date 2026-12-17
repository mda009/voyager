/* Voyager platform marks (3.10.2): one small coloured mark that says which platform a viewer joined from, used by every game
   overlay, the raffle, the quiz and the end of stream show. TW purple = Twitch, YT red = YouTube, KI green = Kick; `full` writes
   the platform's name out. Plain lettering, not the platforms' logos. Slipstream draws the same marks on its canvas (race-overlay.js).
     VoyagerPlatform.mark(platform, {full, size})      -> a <span>, or null when the platform is not known
     VoyagerPlatform.name(el, text, platform, opts)    -> fills el with the mark then the name */
(()=>{'use strict';
const P={twitch:['TW','TWITCH','Twitch'],youtube:['YT','YOUTUBE','YouTube'],kick:['KI','KICK','Kick']};
const CSS='.vplat{display:inline-block;flex:none;box-sizing:border-box;font:700 .62em/1 Rajdhani,"Segoe UI",Arial,sans-serif;letter-spacing:.05em;padding:.3em .42em .22em;border-radius:.3em;margin-right:.5em;vertical-align:.2em;white-space:nowrap;text-transform:none;text-shadow:none;color:#fff;-webkit-text-fill-color:#fff;background:#9146ff}'
 +'.vplat.youtube{background:#ff3b3b}.vplat.kick{background:#53fc18;color:#04110a;-webkit-text-fill-color:#04110a}.vplat.full{letter-spacing:.12em}.vplat.solo{margin-right:0}';
const key=p=>{const k=String(p||'').toLowerCase();return P[k]?k:'';};
function css(){if(document.getElementById('vplat-css'))return;const s=document.createElement('style');s.id='vplat-css';s.textContent=CSS;(document.head||document.documentElement).append(s);}
function mark(platform,opt={}){const k=key(platform);if(!k)return null;css();const s=document.createElement('span');s.className='vplat '+k+(opt.full?' full':'')+(opt.solo?' solo':'');s.textContent=P[k][opt.full?1:0];if(opt.size)s.style.fontSize=opt.size+'px';return s;}
function name(el,text,platform,opt){if(!el)return el;const m=mark(platform,opt);el.textContent='';if(m)el.append(m);el.append(document.createTextNode(String(text??'')));return el;}
window.VoyagerPlatform={mark,name,key,label:p=>P[key(p)]?.[2]||'',short:p=>P[key(p)]?.[0]||''};
})();
