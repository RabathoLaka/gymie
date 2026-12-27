import {it} from 'node:test';
import assert from 'node:assert/strict';
import { challenge, musicSelection, randomOAuthValue, spotifyCommand } from './musicTransport';

it('uses distinct verifier/state and URL-safe PKCE S256',async()=>{
  const verifier=randomOAuthValue();
  assert.match(verifier,/^[a-f0-9]{64}$/);
  assert.notEqual(randomOAuthValue(),verifier);
  assert.match(await challenge(verifier),/^[A-Za-z0-9_-]{43}$/);
});
it('accepts only official URLs, discarding tracking and hidden credentials',()=>{
  assert.equal(musicSelection('https://music.apple.com/za/album/test/123?i=456&x=7')?.embed,'https://embed.music.apple.com/za/album/test/123?i=456');
  for(const value of ['http://music.apple.com/za/song/test/1','https://music.apple.com.example.net/za/song/test/1','https://open.spotify.com/track/test','https://name@music.apple.com/za/album/test/123'])
    assert.equal(musicSelection(value),null);
});
it('sends explicit commands to the active playback device only',()=>{
  const selected=musicSelection('https://open.spotify.com/playlist/'+'a'.repeat(22)+'?si=123')!;
  assert.equal(JSON.parse(spotifyCommand('play',50,selected).body!).context_uri,'spotify:playlist:'+'a'.repeat(22));
  assert.equal(spotifyCommand('play',50).body,undefined);
  assert.equal(spotifyCommand('next',40).method,'POST');
  assert.equal(spotifyCommand('pause',30).method,'PUT');
  assert.match(spotifyCommand('volume',0).url,/volume_percent=0$/);
  assert.throws(()=>spotifyCommand('volume',-1));
});
