export function editChunks(segments) {
  return segments.flatMap((cut,cutIndex)=>{
    if(!Number.isFinite(cut?.start)||!Number.isFinite(cut?.end)||cut.start<0||cut.end>180||cut.end-cut.start<.25)return [];
    const chunks=[];
    for(let start=cut.start,index=0;start<cut.end;index++){
      let end=Math.min(start+30,cut.end);
      if(cut.end-end<.25)end=cut.end;
      chunks.push({id:cutIndex+':'+index,cutIndex,start,end});
      start=end;
    }
    return chunks;
  });
}
