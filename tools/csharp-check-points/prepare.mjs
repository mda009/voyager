// Copies the Points Ledger into generated/ with the stand-in base class (tests only).
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {join,dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const here=dirname(fileURLToPath(import.meta.url)),root=resolve(here,'../..');
await mkdir(join(here,'generated'),{recursive:true});
const file='Voyager_Points_Engine.cs',src=await readFile(join(root,file),'utf8');
if(!src.includes('public class CPHInline'))throw new Error(file+': no CPHInline class');
await writeFile(join(here,'generated',file),src.replace('public class CPHInline','public class CPHInline : CphBase'));
