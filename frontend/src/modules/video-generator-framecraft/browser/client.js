export function createStudioClient({endpoint='/api/studio',fetcher=globalThis.fetch,signal}={}) {
  async function request(body) {
    signal?.throwIfAborted();
    const response=await fetcher(endpoint,{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal
    });
    if(!response.ok){
      throw new Error((await response.json().catch(()=>null))?.error||'The server returned HTTP '+response.status+'.');
    }
    return response;
  }

  return {
    plan: async input => (await request({...input,action:'plan'})).json(),
    writeScript: async input => (await request({...input,action:'writeScript'})).json(),
    findAssets: async input => (await request({...input,action:'findAssets'})).json(),
    references: async input => (await request({...input,action:'references'})).json(),
    // `video` is an entry from references({operation:'list'}): {path:'folder/name', token?}.
    referenceUrl: video=>endpoint+'?reference='+encodeURIComponent(video.path)+(video.token?'&token='+encodeURIComponent(video.token):''),
    async uploadReference(file,folder) {
      const response=await fetcher(endpoint+'?upload=reference&folder='+encodeURIComponent(folder)+'&name='+encodeURIComponent(file.name),{method:'POST',body:file,signal});
      const result=await response.json();
      if(!response.ok)throw new Error(result.error||'The reference video could not be saved.');
      return result;
    },
    speech: async input => (await request({...input,action:'speech'})).blob(),
    async asset(id,assetSignal=signal) {
      const response=await fetcher(endpoint+'?asset='+encodeURIComponent(id),{signal:assetSignal});
      if(!response.ok)throw new Error('The brand asset could not be loaded.');
      return response.blob();
    },
    workspace: async input => (await request({...input,action:'workspace'})).json(),
    research: async topic => (await request({topic,action:'research'})).json(),
    referenceMetadata: async url => (await request({url,action:'referenceMetadata'})).json(),
    creativeAnalysis: async input => (await request({...input,action:'creativeAnalysis'})).json(),
    extractDocument: async (data,key) => (await request({data,key,action:'extractDocument'})).json(),
    async uploadFootage(file) {
      const response=await fetcher(endpoint+'?upload=footage',{method:'POST',body:file,signal});
      const result=await response.json();
      if(!response.ok)throw new Error(result.error||'The footage could not be uploaded.');
      return result;
    },
    suggestEdit: async input => (await request({...input,action:'suggestEdit'})).json(),
    renderEdit: async (id,edit) => (await request({id,edit,action:'renderEdit'})).json(),
    editStatus: async id => (await request({id,action:'editStatus'})).json(),
    listImages: async () => (await request({action:'listImages'})).json(),
    async uploadImage(file) {
      const response=await fetcher(endpoint+'?upload=image&name='+encodeURIComponent(file.name),{method:'POST',body:file,signal});
      const result=await response.json();
      if(!response.ok)throw new Error(result.error||'The image could not be uploaded.');
      return result;
    },
    async shelfImage(id) {
      const response=await fetcher(endpoint+'?image='+encodeURIComponent(id),{signal});
      if(!response.ok)throw new Error('A selected image could not be loaded.');
      return response.blob();
    },
    reviseScene: async input => (await request({...input,action:'reviseScene'})).json()
  };
}
