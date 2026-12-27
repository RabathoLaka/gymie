export type Provider = 'apple' | 'spotify';
export type Transport = 'play' | 'pause' | 'next' | 'previous' | 'volume';
export interface Selection { provider: Provider; href: string; embed: string; uri: string; }

export function musicSelection(input:string): Selection | null {
  try {
    const url = new URL(input.trim());
    if (url.username || url.password || url.protocol!=='https:') return null;
    const spotify = url.pathname.match(/^\/(?:intl-[a-z-]+\/)?(playlist|album|track)\/([a-zA-Z0-9]{22})\/?$/);
    if (url.origin==='https://open.spotify.com' && spotify) {
      const [,type,id] = spotify;
      const path = '/'+type+'/'+id;
      return {provider:'spotify', href:url.origin+path, embed:url.origin+'/embed'+path, uri:'spotify:'+type+':'+id};
    }
    if (url.origin==='https://music.apple.com' && /^\/[a-z]{2}\/(playlist|album|song)\/([^/]+\/)?[A-Za-z0-9._-]+\/?$/.test(url.pathname)) {
      const song = url.searchParams.get('i');
      const path = url.pathname + (song && /^\d+$/.test(song) ? '?i='+song : '');
      return {provider:'apple', href:url.origin+path, embed:'https://embed.music.apple.com'+path, uri:url.origin+path};
    }
  } catch { /* The editor displays an inline correction. */ }
  return null;
}

export function spotifyCommand(action:Transport, volume:number, item?:Selection) {
  if (!Number.isFinite(volume) || volume < 0 || volume > 100) throw Error('Choose volume from 0 to 100.');
  if (item && item.provider!=='spotify') throw Error('Choose a Spotify selection.');
  const method = action==='next' || action==='previous' ? 'POST' : 'PUT';
  const body = action==='play' && item
    ? JSON.stringify(item.uri.startsWith('spotify:track:') ? {uris:[item.uri]} : {context_uri:item.uri})
    : undefined;
  const path = action==='volume' ? 'volume?volume_percent='+Math.round(volume) : action;
  return {url:'https://api.spotify.com/v1/me/player/'+path, method, body};
}

export function randomOAuthValue() {
  return [...crypto.getRandomValues(new Uint8Array(32))].map(x=>x.toString(16).padStart(2,'0')).join('');
}
export async function challenge(verifier:string) {
  const data = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier));
  return btoa(String.fromCharCode(...new Uint8Array(data))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=/g,'');
}
