'use client';
import {useEffect,useState} from 'react';

// iOS may freeze a page without closing its network sockets. Never reuse the
// previous EventSource after a background period, even if it reports OPEN.
export function useForeground(){
 const [state,setState]=useState({phase:'ready',generation:0});
 useEffect(()=>{
  let hidden=document.hidden;
  let probe:AbortController|undefined;
  let retry:number|undefined;
  const stop=()=>{
   probe?.abort();
   window.clearTimeout(retry);
  };
  const pause=()=>{
   hidden=true;
   stop();
   setState(s=>({...s,phase:'hidden'}));
  };
  const resume=async()=>{
   if(document.hidden)return;
   hidden=false;
   stop();
   const controller=new AbortController();
   probe=controller;
   setState(s=>({...s,phase:'connecting'}));
   const timer=window.setTimeout(()=>controller.abort(),5000);
   try{
    const response=await fetch('/api/auth',{cache:'no-store',signal:controller.signal});
    if(!response.ok||!(await response.json()).authenticated)throw Error('Unavailable');
    if(probe===controller&&!hidden)setState(s=>({phase:'ready',generation:s.generation+1}));
   }catch{
    if(probe!==controller||hidden)return;
    setState(s=>({...s,phase:'offline'}));
    retry=window.setTimeout(resume,3000);
   }finally{window.clearTimeout(timer);}
  };
  const visibility=()=>{if(document.hidden)pause();else if(hidden)void resume();};
  const show=(event:PageTransitionEvent)=>{if(hidden||event.persisted)void resume();};
  document.addEventListener('visibilitychange',visibility);
  window.addEventListener('pagehide',pause);
  window.addEventListener('pageshow',show);
  window.addEventListener('online',resume);
  window.addEventListener('offline',resume);
  return ()=>{
   hidden=true;stop();
   document.removeEventListener('visibilitychange',visibility);
   window.removeEventListener('pagehide',pause);
   window.removeEventListener('pageshow',show);
   window.removeEventListener('online',resume);
   window.removeEventListener('offline',resume);
  };
 },[]);
 return state;
}
