async function sampleImage(blob) {
  const image=await createImageBitmap(blob);
  try {
    const scale=Math.min(1,480/Math.max(image.width,image.height));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(image.width*scale));
    canvas.height=Math.max(1,Math.round(image.height*scale));
    const context=canvas.getContext('2d');
    context.fillStyle='#ffffff';
    context.fillRect(0,0,canvas.width,canvas.height);
    context.drawImage(image,0,0,canvas.width,canvas.height);
    return canvas.toDataURL('image/jpeg',.72);
  }finally{image.close();}
}

export function mountImageShelf($,client,{endpoint='/api/studio',generate}) {
  const storageKey='framecraft:image-order:'+endpoint;
  let images=[],selected=[],busy=false;
  try {
    const order=JSON.parse(localStorage.getItem(storageKey));
    if(Array.isArray(order))selected=order.filter(id=>typeof id==='string').slice(0,8);
  }catch{}
  const status=message=>{$('shelf-status').textContent=message;};
  function persist(){
    try{localStorage.setItem(storageKey,JSON.stringify(selected));}catch{}
  }
  function controls() {
    $('shelf-files').disabled=busy;
    $('shelf-generate').disabled=busy||!selected.length;
  }
  function render() {
    selected=selected.filter(id=>images.some(image=>image.id===id));
    const order=[...selected,...images.map(image=>image.id).filter(id=>!selected.includes(id))];
    $('shelf-cards').replaceChildren(...order.map(id=>{
      const entry=images.find(image=>image.id===id);
      const index=selected.indexOf(id);
      const article=document.createElement('article');
      article.className='brand-tile';
      const image=new Image();
      image.src=endpoint+'?image='+encodeURIComponent(id);
      image.alt=entry.name;image.loading='lazy';
      const label=document.createElement('label');
      const checkbox=document.createElement('input');
      checkbox.type='checkbox';checkbox.checked=index>=0;
      checkbox.disabled=busy||(index<0&&selected.length>=8);
      const title=document.createTextNode(' '+(index>=0?(index+1)+'. ':'')+entry.name);
      checkbox.onchange=()=>{
        if(checkbox.checked&&selected.length<8)selected.push(id);
        else selected=selected.filter(item=>item!==id);
        persist();render();
      };
      label.append(checkbox,title);article.append(image,label);
      if(index>=0){
        const actions=document.createElement('div');
        actions.className='scene-tools';
        for(const [change,text] of [[-1,'Earlier'],[1,'Later']]){
          const destination=index+change;
          const button=document.createElement('button');
          button.type='button';button.textContent=text;button.className='text-button';
          button.setAttribute('aria-label',text+' in sequence: '+entry.name);
          button.disabled=busy||destination<0||destination>=selected.length;
          button.onclick=()=>{
            [selected[index],selected[destination]]=[selected[destination],selected[index]];
            persist();render();
          };
          actions.append(button);
        }
        article.append(actions);
      }
      return article;
    }));
    controls();
  }
  const refresh=async()=>{
    try {images=await client.listImages();render();}
    catch(error){status(error.message);}
  };
  async function upload(files) {
    if(busy||!files.length)return;
    busy=true;render();
    const problems=[];
    for(const file of files) {
      try{
        if(file.size>8*1024*1024)throw new Error('File exceeds 8 MiB.');
        status('Saving '+file.name+'…');
        const preview=await createImageBitmap(file);
        preview.close();
        const saved=await client.uploadImage(file);
        if(!selected.includes(saved.id)&&selected.length<8)selected.push(saved.id);
      }catch(error){problems.push(file.name+' — '+error.message);}
    }
    busy=false;
    persist();await refresh();
    status(problems.length?problems.join(' '):'Images saved to your shelf.');
  }
  $('shelf-files').onchange=event=>{
    const files=Array.from(event.target.files);
    event.target.value='';upload(files);
  };
  $('shelf-drop').ondragover=event=>event.preventDefault();
  $('shelf-drop').ondrop=event=>{event.preventDefault();upload(Array.from(event.dataTransfer.files));};
  $('shelf-form').onsubmit=async event=>{
    event.preventDefault();
    if(busy||!selected.length)return;
    busy=true;render();
    try{
      const imageIds=selected.slice();
      const sampleCount=Math.min(4,imageIds.length);
      const indexes=Array.from({length:sampleCount},(_,index)=>sampleCount===1?0:Math.round(index*(imageIds.length-1)/(sampleCount-1)));
      status('Preparing images for the planner…');
      const frames=await Promise.all(indexes.map(async index=>sampleImage(await client.shelfImage(imageIds[index]))));
      await generate({
        style:$('shelf-style').value,avatar:$('shelf-avatar').checked,
        imageIds,imageSampleIndices:indexes.map(index=>index+1),frames,
        provider:$('shelf-provider').value,language:$('shelf-language').value,
        speech:$('shelf-speech').value,duration:Number($('shelf-duration').value),ratio:$('shelf-ratio').value,
        prompt:$('shelf-prompt').value,additionalContext:$('shelf-context').value
      },status);
    }catch(error){status(error.message);}
    finally{busy=false;render();}
  };
  return {refresh};
}
