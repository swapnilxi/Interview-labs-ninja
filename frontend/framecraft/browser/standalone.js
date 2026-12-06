import {mountStudio} from './mount.js';
import {packageProject} from './project-export.js';

const app=document.getElementById('app');
const studio=mountStudio(app);

if(import.meta.env.DEV && new URLSearchParams(location.search).has('render')) {
  window.planFramecraft=studio.plan;
  window.framecraftReferenceReady=()=>!app.firstElementChild.shadowRoot.getElementById('generate').disabled;
  window.renderFramecraft=async (story,options)=>{
    const result=await studio.exportVideo(story,{...options,includeSound:true});
    const project=await packageProject(result.story,result);
    const url=URL.createObjectURL(project.blob);
    const link=document.createElement('a');
    link.href=url;
    link.download=project.name+'.zip';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
    return result.story;
  };
}
