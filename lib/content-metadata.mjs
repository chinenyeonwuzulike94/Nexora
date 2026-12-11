const approvedImageHosts=new Set(['image.tmdb.org','lumiere-a.akamaihd.net','images.pexels.com','i.ytimg.com','upload.wikimedia.org','randomuser.me']);
function approvedImageUrl(value){
  if(!value)return true;
  if(value.length>2048)return false;
  try{const url=new URL(value);return url.protocol==='https:'&&approvedImageHosts.has(url.hostname)&&!url.username&&!url.password}catch{return false}
}
export function normalizeContentMetadata(body={}){
  const posterUrl=String(body.posterUrl||'').trim();
  const backdropUrl=String(body.backdropUrl||'').trim();
  const originalLanguage=String(body.originalLanguage||'').trim().toLowerCase();
  const productionCountry=String(body.productionCountry||'').trim().toUpperCase();
  const runtimeMinutes=body.runtimeMinutes==null||body.runtimeMinutes===''?null:Number(body.runtimeMinutes);
  const ageRating=String(body.ageRating||'').trim().toUpperCase();
  const director=String(body.director||'').trim();
  const castNames=[...new Set(String(body.castNames||'').split(',').map(name=>name.trim()).filter(Boolean))];
  const trailerVideoId=String(body.trailerVideoId||'').trim();
  if(!approvedImageUrl(posterUrl)||!approvedImageUrl(backdropUrl))return{ok:false,error:'Poster and backdrop must use HTTPS from an approved image host.'};
  if(originalLanguage&&!/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/.test(originalLanguage))return{ok:false,error:'Use a valid language code such as en or yo.'};
  if(productionCountry&&!/^[A-Z]{2}$/.test(productionCountry))return{ok:false,error:'Use a two-letter country code such as NG.'};
  if(runtimeMinutes!==null&&(!Number.isInteger(runtimeMinutes)||runtimeMinutes<1||runtimeMinutes>1000))return{ok:false,error:'Runtime must be between 1 and 1000 minutes.'};
  if(ageRating.length>16||ageRating&&!/^(?=.*[A-Z0-9])[A-Z0-9+./-]+$/.test(ageRating))return{ok:false,error:'Enter a short age classification such as PG-13, 16, or TV-MA.'};
  if(director.length>180||castNames.length>30||castNames.some(name=>name.length>100))return{ok:false,error:'Director and cast details are too long.'};
  if(trailerVideoId&&!/^[A-Za-z0-9_-]{11}$/.test(trailerVideoId))return{ok:false,error:'Enter an 11-character YouTube video ID for the trailer.'};
  return{ok:true,metadata:{
    posterUrl,backdropUrl,originalLanguage:originalLanguage||null,productionCountry:productionCountry||null,
    runtimeSeconds:runtimeMinutes===null?null:runtimeMinutes*60,ageRating:ageRating||null,director:director||null,
    castNames:castNames.join(', '),trailerVideoId:trailerVideoId||null
  }};
}
