import {lcb} from '../shared/campaigns.js';
import {buildVideoPrompt,promptStyles,videoPromptTemplates} from '../shared/video-prompts.js';

export function mountPromptStudio($,{usePrompt}) {
  const form=$('prompt-builder');
  const output=$('prompt-output');
  const result=$('prompt-result');
  const feedback=$('prompt-result-status');
  const settings={
    topic:$('prompt-idea'),look:$('prompt-look'),project:$('prompt-project'),
    ratio:$('prompt-ratio'),duration:$('prompt-duration'),language:$('prompt-language'),
    tone:$('prompt-tone'),audience:$('prompt-audience'),cta:$('prompt-cta'),notes:$('prompt-notes')
  };
  let builtFrom;
  const read=()=>Object.fromEntries(Object.entries(settings).map(([key,field])=>[key,field.value]));
  const updateActions=()=>{
    const hasPrompt=Boolean(output.value.trim());
    $('prompt-result-copy').disabled=!hasPrompt;
    $('prompt-use').disabled=!hasPrompt||!builtFrom;
  };
  const syncFormats=()=>{
    const lcbMascot=settings.project.value==='reel';
    if(lcbMascot)settings.look.value='mascot';
    settings.look.disabled=lcbMascot;
    const portrait=settings.look.value==='mascot';
    if(portrait)settings.ratio.value='9:16';
    settings.ratio.disabled=portrait;
  };
  const showPrompt=values=>{
    builtFrom=values;
    output.value=buildVideoPrompt(values);
    result.hidden=false;
    feedback.textContent='';
    updateActions();
    output.focus();
    output.setSelectionRange(0,0);
    output.scrollTop=0;
  };
  settings.project.addEventListener('change',()=>{
    const project=lcb.presets[settings.project.value];
    if(!project)return;
    settings.look.value=project.style==='ugc'?'mascot':project.style;
    settings.ratio.value=project.ratio;
    settings.duration.value=project.duration;
  });
  function formChanged(){
    syncFormats();
    if(result.hidden)return;
    builtFrom=undefined;
    feedback.textContent='Build the prompt again to apply your new settings.';
    updateActions();
  }
  form.addEventListener('change',formChanged);
  form.addEventListener('input',event=>{
    if(event.target.matches('input,textarea'))formChanged();
  });
  form.onsubmit=event=>{
    event.preventDefault();
    if(!settings.topic.value.trim()){
      settings.topic.setCustomValidity('Enter a video idea.');
      settings.topic.reportValidity();
      return;
    }
    showPrompt(read());
  };
  settings.topic.addEventListener('input',()=>settings.topic.setCustomValidity(''));
  output.oninput=updateActions;

  async function copy(text,notice,fallback){
    try{
      await navigator.clipboard.writeText(text);
      notice.textContent='Copied.';
    }catch{
      fallback();
      feedback.textContent='Clipboard access is unavailable. The prompt is selected for manual copying.';
    }
  }
  $('prompt-result-copy').onclick=()=>{
    void copy(output.value,feedback,()=>{output.focus();output.select();});
  };
  $('prompt-use').onclick=()=>{
    if(!builtFrom||!output.value.trim())return;
    const {style,presenter}=promptStyles[builtFrom.look];
    usePrompt({prompt:output.value.trim(), ...builtFrom, style, presenter});
  };

  for(const template of videoPromptTemplates){
    const root=$('prompt-studio');
    const customize=()=>{
      for(const [key,field] of Object.entries(settings))field.value=template[key]??'';
      settings.topic.setCustomValidity('');
      syncFormats();
      showPrompt(read());
    };
    root.querySelector('[data-prompt-customize="'+template.id+'"]').onclick=customize;
    root.querySelector('[data-prompt-copy="'+template.id+'"]').onclick=()=>{
      const notice=$('prompt-template-'+template.id);
      void copy(buildVideoPrompt(template),notice,()=>{customize();output.select();});
    };
  }
  syncFormats();
}
