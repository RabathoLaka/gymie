import { auth, authFetch, observeUser } from './firebase';
import { privateBuild } from '../utils/accountStorage';
import { type Selection, type Transport, type Provider, spotifyCommand, randomOAuthValue, challenge } from '../utils/musicTransport';

interface AppleInstance {
  authorize(): Promise<string>; unauthorize(): Promise<void>;
  setQueue(params:{url:string}): Promise<unknown>;
  play(): Promise<void>; pause(): Promise<void>;
  skipToNextItem(): Promise<void>; skipToPreviousItem(): Promise<void>;
  volume:number;
}
interface AppleSDK {
  configure(options:{developerToken:string;app:{name:string;build:string}}):Promise<unknown>;
  getInstance(): AppleInstance;
}
interface SpotifySession {
  clientId:string; access:string; refresh:string; expires:number;
}
interface State {
  spotifyId?:string; appleAvailable?:boolean; prepared?:boolean;
  spotify?:boolean; apple?:boolean; busy?:boolean; message?:string;
}
let state:State = {};
let owner = '';
let spotify:SpotifySession | undefined;
let apple:AppleInstance | undefined;
let cancelPopup:(()=>void) | undefined;
let observed = false;
let loading = false;
const listeners = new Set<()=>void>();
export const musicSnapshot=()=>state;
export function subscribeMusic(listener:()=>void) {
  listeners.add(listener);
  return ()=>{listeners.delete(listener)};
}
function update(changes:State) {
  state = {...state,...changes};
  for(const fn of listeners) fn();
}
function reset() {
  owner='';
  cancelPopup?.();
  spotify=undefined;
  if (apple && state.apple) {
    const current=apple;
    void Promise.resolve().then(()=>current.pause()).catch(()=>{});
    void Promise.resolve().then(()=>current.unauthorize()).catch(()=>{});
  }
  apple=undefined;
  state={};
  update({});
}
export async function initialiseMusic() {
  if (!privateBuild || !auth?.currentUser || loading) return;
  if (!observed) {
    observeUser(user=>{ if (owner && user?.uid!==owner) reset(); });
    observed=true;
  }
  const uid = auth.currentUser.uid;
  if (owner && owner!==uid) reset();
  owner=uid;
  loading=true;
  try {
    const res=await authFetch('/api/music/config',{signal:AbortSignal.timeout(8000)});
    if(!res.ok) throw Error();
    const config = await res.json();
    if(config.origin !== location.origin) throw Error();
    if(uid===owner) update({spotifyId:config.spotifyId, appleAvailable:config.apple});
  } catch {
    if(uid===owner) update({message:'Account linking is unavailable here. Use an official player below.'});
  } finally { loading=false; }
}

// The popup sends its result to a random, single-use same-origin channel. OAuth
// credentials and the code verifier are never persisted in Gymie backups or storage.
async function getCode(clientId:string) {
  if (!window.BroadcastChannel || !crypto.subtle) throw Error('Use a current browser on HTTPS.');
  const state=randomOAuthValue(), verifier=randomOAuthValue();
  const popup=window.open('about:blank','_blank','popup,width=500,height=700');
  if (!popup) throw Error('Allow the Spotify sign-in window and try again.');
  popup.opener=null;
  const channel=new BroadcastChannel('gymie-music-'+state);
  const redirect_uri=location.origin+'/api/music/spotify/callback';
  const params=new URLSearchParams({client_id:clientId, response_type:'code', redirect_uri, state,
    scope:'user-modify-playback-state', code_challenge_method:'S256', code_challenge:await challenge(verifier)});
  const code=await new Promise<string>((resolve,reject)=>{
    const timeout=setTimeout(()=>cancel(),180000);
    const poll=setInterval(()=>{ if(popup.closed) cancel(); },1000);
    function clear() {
      clearTimeout(timeout);
      clearInterval(poll);
      channel.close();
      cancelPopup=undefined;
      if(popup && !popup.closed)popup.close();
    }
    function cancel() { clear(); reject(Error('Spotify connection cancelled.')); }
    cancelPopup=cancel;
    channel.onmessage=event=>{
      if(event.data?.state!==state) return;
      if(!event.data.code) return cancel();
      clear();
      resolve(event.data.code);
    };
    popup.location.replace('https://accounts.spotify.com/authorize?'+params);
  });
  return exchange(clientId,{grant_type:'authorization_code',code,redirect_uri,code_verifier:verifier});
}
async function exchange(clientId:string, fields:Record<string,string>):Promise<SpotifySession> {
  const res=await fetch('https://accounts.spotify.com/api/token',{
    method:'POST',body:new URLSearchParams({client_id:clientId,...fields}),
    cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(12000)
  });
  if(!res.ok) throw Error('Spotify rejected the connection. Reconnect and approve playback controls.');
  const t=await res.json();
  if(!t.access_token || (t.scope && !t.scope.split(' ').includes('user-modify-playback-state'))) throw Error('Spotify playback permission is missing.');
  return {clientId, access:t.access_token, refresh:t.refresh_token||fields.refresh_token,
    expires:Date.now()+Number(t.expires_in)*1000};
}

async function prepareApple() {
  const res = await authFetch('/api/music/apple',{method:'POST',signal:AbortSignal.timeout(8000)});
  if(!res.ok) throw Error('Apple Music is unavailable on this server.');
  const {developerToken}=await res.json();
  const w=window as Window & {MusicKit?:AppleSDK};
  if(!w.MusicKit) await new Promise<void>((resolve,reject)=>{
    const script=document.createElement('script');
    script.src='https://js-cdn.music.apple.com/musickit/v3/musickit.js';
    script.async=true;
    const cleanup=()=>{clearTimeout(timeout);document.removeEventListener('musickitloaded',ready)};
    const fail=()=>{cleanup();script.remove();reject(Error('MusicKit could not load on this browser.'))};
    const ready=()=>{cleanup();resolve()};
    const timeout=setTimeout(fail,15000);
    document.addEventListener('musickitloaded',ready,{once:true});
    script.onerror=fail;
    document.head.append(script);
  });
  if(!w.MusicKit) throw Error('MusicKit unavailable.');
  await w.MusicKit.configure({developerToken, app:{name:'Gymie',build:'15'}});
  return w.MusicKit.getInstance();
}

async function run(fn:(uid:string)=>Promise<string>) {
  const uid=owner;
  if (!uid || auth?.currentUser?.uid!==uid || state.busy) return;
  update({busy:true,message:'Waiting for the music service…'});
  try {
    const message=await fn(uid);
    if (owner===uid) update({message});
  } catch(error) {
    if (owner===uid) update({message: error instanceof Error && error.constructor===Error && /^(Spotify |Choose |Use |Allow |Open |Apple Music |MusicKit |Reconnect |Start )/.test(error.message)
      ? error.message : 'Control unavailable. Check your sign-in, connection, subscription and device.'});
  } finally {
    if (owner===uid) update({busy:false});
  }
}
export function connectMusic(provider:Provider) {
  return run(async uid=>{
    if(provider==='spotify') {
      if(!state.spotifyId) throw Error('Spotify linking is unavailable.');
      const next=await getCode(state.spotifyId);
      if(uid===owner){spotify=next;update({spotify:true})}
      return 'Spotify linked for this session. Select an active device in Spotify.';
    }
    if(!apple) {
      const next=await prepareApple();
      if(uid===owner){apple=next; update({prepared:true})}
      return 'MusicKit ready. Choose Connect to approve Apple Music.';
    }
    const current=apple;
    const token=await current.authorize();
    if(!token) throw Error('Apple Music authorisation cancelled.');
    if(uid!==owner){await current.unauthorize(); return ''}
    update({apple:true});
    return 'Apple Music linked. Choose a playlist or album link to start.';
  });
}
export function disconnectMusic(provider:Provider) {
  return run(async ()=>{
    if(provider==='spotify') { spotify=undefined; update({spotify:false}); }
    else if(apple) {
      if(state.apple) {
        const current=apple;
        try {await current.pause()} catch { /* An empty queue can already be idle. */ }
        await current.unauthorize();
      }
      update({apple:false});
    }
    return 'Disconnected from Gymie. Manage provider permissions in your music account.';
  });
}

export function transport(provider:Provider, action:Transport, volume:number, item?:Selection) {
  return run(async uid=>{
    if (provider==='apple') {
      if(!apple || !state.apple) throw Error('Reconnect Apple Music.');
      const player=apple;
      if (action==='volume') {
        player.volume=volume/100;
        if(Math.abs(player.volume-volume/100)>0.02) throw Error('Use the device volume buttons.');
      } else if(action==='next') await player.skipToNextItem();
      else if(action==='previous') await player.skipToPreviousItem();
      else if(action==='pause') await player.pause();
      else {
        if(item?.provider==='apple') await player.setQueue({url:item.href});
        if(owner===uid) await player.play();
      }
      return 'Apple Music control sent.';
    }
    if(!spotify) throw Error('Reconnect Spotify.');
    if(spotify.expires<Date.now()+30000){
      const old=spotify;
      try {
        if(!old.refresh) throw Error();
        const next=await exchange(old.clientId,{grant_type:'refresh_token',refresh_token:old.refresh});
        if(uid!==owner)return '';
        spotify=next;
      } catch {
        if(uid===owner){spotify=undefined;update({spotify:false})}
        throw Error('Reconnect Spotify to renew permission.');
      }
    }
    const {url,method,body}=spotifyCommand(action,volume,item);
    const res=await fetch(url,{method,body,headers:{Authorization:'Bearer '+spotify.access,...(body?{'Content-Type':'application/json'}:{})},
      cache:'no-store',referrerPolicy:'no-referrer',redirect:'error', signal:AbortSignal.timeout(10000)});
    if(res.status===401) {
      if(uid===owner){spotify=undefined;update({spotify:false})}
      throw Error('Reconnect Spotify to renew permission.');
    }
    if(res.status===404) throw Error('Open Spotify and start playback on your chosen device first.');
    if(res.status===403) throw Error('Spotify needs Premium, playback permission and a compatible device.');
    if(res.status===429) throw Error('Spotify rate limit reached. Wait before trying again.');
    if(!res.ok) throw Error('Spotify could not apply that control. Try the official app.');
    return 'Control sent to your active Spotify device.';
  });
}
