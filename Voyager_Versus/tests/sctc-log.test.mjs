import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {SctcLog} from '../local/sctc-log.mjs';

test('only the SCTC bot\'s lines are kept, with the command word before them and no viewer name',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'sctc-')),log=new SctcLog({dataDir:dir,now:()=>1000});
  assert.equal(log.chat({name:'NebulaKnight',text:'!hauling risky'}),false);
  assert.equal(log.chat({name:'SCTC_ATC',text:'  NebulaKnight   takes a hauling job. '}),true);
  assert.equal(log.chat({login:'auroraFox',text:'hello everyone'}),false);
  assert.equal(log.chat({login:'sctc_atc',text:'Cross Stream Event in 5 minutes'}),true);
  assert.equal(log.chat({login:'sctc_atc',text:''}),false);
  await log.writing;const lines=(await readFile(join(dir,'sctc-lines.jsonl'),'utf8')).trim().split('\n').map(l=>JSON.parse(l));
  assert.deepEqual(lines,[{at:1000,text:'NebulaKnight takes a hauling job.',after:'!hauling'},{at:1000,text:'Cross Stream Event in 5 minutes',after:''}]);
});
