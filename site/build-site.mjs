// Builds the GitHub Pages site: node site/build-site.mjs owner/repo outDir
//   /            viewer website (giveaways, winners, goals, leaderboards) reading the public feed
//   /download/   Voyager app download page
import {readFile,writeFile,mkdir,copyFile} from 'node:fs/promises';
import {join,resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
export const FEED_BRANCH='public-data';
const ASSETS=[['brand-assets/voyager.png','voyager.png'],['brand-assets/Rajdhani-600.ttf','Rajdhani-600.ttf'],['brand-assets/Rajdhani-700.ttf','Rajdhani-700.ttf'],['brand-assets/SpaceGrotesk-var.woff2','SpaceGrotesk-var.woff2'],['brand-assets/Inter-var.woff2','Inter-var.woff2'],['desktop/build/icon.png','icon.png'],['site/viewer/icon-192.png','icon-192.png'],['site/viewer/icon-180.png','icon-180.png'],['site/viewer/icon-maskable.png','icon-maskable.png']];
export async function buildSite(repo,out){
  if(!/^[A-Za-z0-9-]+\/[A-Za-z0-9_.-]+$/.test(repo||''))throw new Error('Pass the GitHub repository as owner/name.');
  const feed=`https://raw.githubusercontent.com/${repo}/${FEED_BRANCH}/feed.json`;
  for(const dir of [out,join(out,'download')]){
    await mkdir(join(dir,'assets'),{recursive:true});
    for(const [from,to] of ASSETS)await copyFile(join(root,from),join(dir,'assets',to));
  }
  const viewer=(await readFile(join(root,'site','viewer','index.html'),'utf8')).replace('<meta name="voyager-feed" content="feed.json">',`<meta name="voyager-feed" content="${feed}">`);
  if(!viewer.includes(feed))throw new Error('Viewer page is missing its feed placeholder.');
  await writeFile(join(out,'index.html'),viewer);
  await copyFile(join(root,'site','viewer','fair-draw.js'),join(out,'fair-draw.js'));
  // 2.20.17 stream companion: tabs, Dreadnought, ranks, medals and find-your-card, installable as an app.
  // 2.21.8: the card template import is stamped with this build's version, so a new template is never served from an old cached copy.
  const version=JSON.parse(await readFile(join(root,'package.json'),'utf8')).version||'0';
  await writeFile(join(out,'companion.js'),(await readFile(join(root,'site','viewer','companion.js'),'utf8')).replace(/card-template\.js\?v=[0-9.]+/,'card-template.js?v='+version));
  // Voyager Freight: the hauling planner shared with the Voyager app (voyager-freight.js / .css in the repository root).
  await copyFile(join(root,'voyager-freight.js'),join(out,'freight.js'));await copyFile(join(root,'voyager-freight.css'),join(out,'freight.css'));
  // Voyager Operations: the org operations board (website only; its server side is site/ops.mjs).
  await copyFile(join(root,'voyager-ops.js'),join(out,'ops.js'));await copyFile(join(root,'voyager-ops.css'),join(out,'ops.css'));
  // Voyager Hangar: a member's own fleet and which ship to take for a job.
  await copyFile(join(root,'voyager-hangar.js'),join(out,'hangar.js'));await copyFile(join(root,'voyager-hangar.css'),join(out,'hangar.css'));
  // Voyager player tools: Salvage, Route, Loadout, Bounty and Wikelo.
  await copyFile(join(root,'voyager-tools.js'),join(out,'tools.js'));await copyFile(join(root,'voyager-tools.css'),join(out,'tools.css'));
  // Voyager Mining: the mining planner, also shared with the Voyager app.
  await copyFile(join(root,'voyager-mining.js'),join(out,'mining.js'));await copyFile(join(root,'voyager-mining.css'),join(out,'mining.css'));
  for(const f of ['manifest.webmanifest','sw.js'])await copyFile(join(root,'site','viewer',f),join(out,f));
  // 2.20.20: the membership card template the stream overlay uses, so My card shows the very same front.
  await copyFile(join(root,'Voyager_Versus','dist','card-template.mjs'),join(out,'card-template.js'));
  // The member manual (PDF) at /manual.pdf, with its cover for the Guide tab.
  await copyFile(join(root,'site','manual','manual.pdf'),join(out,'manual.pdf'));
  await copyFile(join(root,'site','manual','cover.jpg'),join(out,'assets','manual-cover.jpg'));
  await mkdir(join(out,'brand'),{recursive:true});await copyFile(join(root,'brand-assets','voyager.png'),join(out,'brand','voyager.png'));
  await writeFile(join(out,'download','index.html'),(await readFile(join(root,'site','download.html'),'utf8')).replaceAll('__REPO__',repo));
  await writeFile(join(out,'.nojekyll'),'');
  return {out,feed};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{const r=await buildSite(process.argv[2],resolve(process.argv[3]||'_site'));console.log('Site written to '+r.out+'\nViewer feed: '+r.feed);}
  catch(e){console.error(e.message);process.exitCode=1;}
}
