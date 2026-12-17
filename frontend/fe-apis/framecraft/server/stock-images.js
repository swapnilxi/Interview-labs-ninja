import {assetQuery,getJson,publicUrl} from './research.js';

export const stockProviders={
  pexels:{name:'Pexels',host:'www.pexels.com',key:'PEXELS_API_KEY',license:'https://www.pexels.com/license/'},
  unsplash:{name:'Unsplash',host:'unsplash.com',key:'UNSPLASH_ACCESS_KEY',license:'https://unsplash.com/license'},
  pixabay:{name:'Pixabay',host:'pixabay.com',key:'PIXABAY_API_KEY',license:'https://pixabay.com/service/license-summary/'}
};

export function stockAvailability() {
  return Object.fromEntries(Object.entries(stockProviders).map(([id,provider])=>[id,Boolean(process.env[provider.key]?.trim())]));
}

function referral(value) {
  const safe=publicUrl(value,['unsplash.com']);
  if(!safe)return;
  const url=new URL(safe);
  url.searchParams.set('utm_source','framecraft');
  url.searchParams.set('utm_medium','referral');
  return url.href;
}

function normalized(row,id) {
  switch(id){
    case 'pexels':return {
      title:row.alt,creator:row.photographer,creatorUrl:publicUrl(row.photographer_url,['www.pexels.com','pexels.com']),
      source:publicUrl(row.url,['www.pexels.com','pexels.com']),preview:publicUrl(row.src?.medium,['images.pexels.com'])
    };
    case 'unsplash':return {
      title:row.alt_description||row.description,creator:row.user?.name,creatorUrl:referral(row.user?.links?.html),
      source:referral(row.links?.html),preview:publicUrl(row.urls?.small,['images.unsplash.com','plus.unsplash.com'])
    };
    case 'pixabay':return {
      title:row.tags,creator:row.user,source:publicUrl(row.pageURL,['pixabay.com','www.pixabay.com']),
      preview:publicUrl(row.webformatURL||row.previewURL,['pixabay.com','cdn.pixabay.com']),
      previewExpires:Date.now()+86400000
    };
  }
}

export async function stockImages(id,query,workspace) {
  const provider=stockProviders[id];
  const key=process.env[provider.key]?.trim();
  if(!key)return [];
  const text=assetQuery(query);
  if(!text)return [];
  const cacheKey=id+':'+text.toLowerCase();
  const cached=await workspace.cachedStock(cacheKey);
  if(cached)return cached;
  let url,headers={};
  if(id==='pexels'){
    url=new URL('https://api.pexels.com/v1/search');
    url.search=new URLSearchParams({query:text,per_page:'5'});
    headers.Authorization=key;
  }else if(id==='unsplash'){
    url=new URL('https://api.unsplash.com/search/photos');
    url.search=new URLSearchParams({query:text,per_page:'5',content_filter:'high'});
    headers.Authorization='Client-ID '+key;
    headers['Accept-Version']='v1';
  }else{
    url=new URL('https://pixabay.com/api/');
    url.search=new URLSearchParams({key,q:text,per_page:'5',image_type:'photo',safesearch:'true'});
  }
  const response=await getJson(url,{headers,cacheResponse:false});
  const rows=id==='pexels'?response.photos:id==='unsplash'?response.results:response.hits;
  if(!Array.isArray(rows))throw new Error('The stock provider returned an invalid result.');
  const assets=rows.slice(0,5).flatMap(row=>{
    const asset=normalized(row,id);
    if(!asset.source||!asset.preview)return [];
    return [{...asset,title:String(asset.title||provider.name+' photo').slice(0,180),creator:String(asset.creator||'').slice(0,120),
      id:asset.source,kind:'images',provider:provider.name,providerUrl:'https://'+provider.host,
      license:provider.name+' licence',licenceUrl:provider.license}];
  });
  await workspace.cacheStock(cacheKey,assets,id==='pixabay'?86400000:600000);
  return assets;
}
