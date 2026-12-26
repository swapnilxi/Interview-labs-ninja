import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {handleStudioRequest} from '../../../../fe-apis/framecraft/server/studio.js';
import {importStory} from '../shared/story.js';

const sample=JSON.parse(await readFile(new URL('../examples/ugc.json',import.meta.url)));

for(const style of ['ugc','flat']){
  test(style+' planner and storyboard round trip',async t=>{
    let system;
    t.mock.method(globalThis,'fetch',async (_,init)=>{
      system=JSON.parse(init.body).messages[0].content;
      return Response.json({choices:[{message:{content:JSON.stringify(sample)}}]});
    });
    const response=await handleStudioRequest(new Request('http://localhost/api/studio',{
      method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({action:'plan',mode:'brief',prompt:'Show a cable tidy trick',provider:'openai',
        key:'test',style,ratio:'9:16',duration:15,language:'en-IN'})
    }));
    const data=await response.json();
    assert.equal(response.status,200,data.error);
    assert.equal(system.includes('casual creator video'),style==='ugc');
    const story=importStory(data);
    assert.equal(story.style,style);
    assert.equal(story.ratio,'9:16');
    assert.deepEqual(story.scenes.map(s=>s.narration),sample.scenes.map(s=>s.narration));
  });
}
