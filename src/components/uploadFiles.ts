async function samples(file:File){
 const video=document.createElement('video'),canvas=document.createElement('canvas');
 const url=URL.createObjectURL(file);
 video.muted=true;video.playsInline=true;video.preload='auto';
 const wait=(event:string)=>new Promise<void>((resolve,reject)=>{
  const timeout=setTimeout(()=>done(false),8000);
  const success=()=>done(true),failure=()=>done(false);
  function done(ok:boolean){
   clearTimeout(timeout);video.removeEventListener(event,success);video.removeEventListener('error',failure);
   if(ok)resolve();else reject(Error('無法解碼影片'));
  }
  video.addEventListener(event,success);video.addEventListener('error',failure);
 });
 try{
  const ready=wait('loadedmetadata');video.src=url;await ready;
  if(!Number.isFinite(video.duration)||!video.duration||!video.videoWidth)return [];
  const scale=Math.min(1,960/Math.max(video.videoWidth,video.videoHeight));
  canvas.width=Math.round(video.videoWidth*scale);canvas.height=Math.round(video.videoHeight*scale);
  const ctx=canvas.getContext('2d');if(!ctx)return [];
  const frames:File[]=[];
  for(const fraction of [.1,.5,.9]){
   const seek=wait('seeked');video.currentTime=video.duration*fraction;await seek;
   ctx.drawImage(video,0,0,canvas.width,canvas.height);
   const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/jpeg',.78));
   if(blob)frames.push(new File([blob],file.name+'.'+video.currentTime.toFixed(2)+'s.jpg',{type:'image/jpeg'}));
  }
  return frames;
 }finally{video.removeAttribute('src');video.load();URL.revokeObjectURL(url);}
}

export async function uploadFiles(thread:string,files:File[],progress:(text:string)=>void,warn:(message:string)=>void){
 const ids:string[]=[];
 async function send(file:File){
  const response=await fetch('/api/threads/'+thread+'/attachments?name='+encodeURIComponent(file.name),{method:'POST',body:file,signal:AbortSignal.timeout(180000)});
  if(!response.ok){
   const detail=await response.json().catch(()=>null);
   throw Error(file.name+'：'+(detail?.error||'上傳失敗 HTTP '+response.status));
  }
  ids.push((await response.json()).id);
 }
 for(const [index,file] of files.entries()){
  progress('上傳 '+(index+1)+'/'+files.length+' · '+file.name);
  await send(file);
  if(file.type.startsWith('video/')){
   progress('擷取影片畫面…');
   const frames=await samples(file).catch(()=>[]);
   if(!frames.length)warn('瀏覽器無法擷取畫面，僅附上影片原檔');
   for(const frame of frames)await send(frame);
  }
 }
 return ids;
}
