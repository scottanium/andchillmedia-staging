// Music search box, Shuffle/Queue buttons and the player bar controls.
// Also: lock-screen / notification controls (Media Session API) and moving to the next/previous track.
$('q').oninput=()=>render();
$('btnShuffle').onclick=()=>{
  // inside a genre (its artist / album / track screens): Shuffle plays random tracks from that whole genre
  if(view.genre && MUSIC.genreShuffle){
    if(shuffleGenre===view.genre){ shuffleGenre=null; shuffle=false; $('btnShuffle').classList.remove('active'); return; }   // second press: stop shuffling
    startGenreShuffle(view.genre); return;
  }
  shuffle=!shuffle; $('btnShuffle').classList.toggle('active',shuffle);
};
$('btnQueue').onclick=()=>{view.level='track'; const root=$('view'); root.innerHTML='';
  if(!queue.length){root.innerHTML='<div class="empty">'+ACM_CONFIG.text.messages.queueEmpty+'</div>'; return;}
  queue.forEach((t,i)=>{
    const row=document.createElement('div'); row.className='row'; if(i===qIndex) row.style.outline='1px solid var(--accent)';
    row.innerHTML=`${artHTML(t.al||t.t, t)}<div class="meta"><div class="title">${esc(t.t)}</div><div class="detail">${esc(t.ar)} · ${esc(t.al)}</div></div>`;
    row.onclick=()=>{qIndex=i; playCurrent();};
    root.appendChild(row);
  });
};

// ---- track navigation (used by the player buttons, the lock-screen buttons and auto-advance) ----
function nextTrack(auto){
  if(shuffleGenre && queue.length){
    if(qIndex<queue.length-1){ qIndex++; playCurrent(); return; }
    // reached the end of the shuffled genre: shuffle it again and keep going
    if(!MUSIC.genreShuffleRepeat) return;
    const last=queue[qIndex];
    let again=shuffledCopy(genreTracks(shuffleGenre)); if(!again.length) again=shuffledCopy(queue);
    if(again.length>1 && again[0]===last){ again.push(again.shift()); }
    playList(again, 0, true); return;
  }
  if(shuffle && queue.length){ qIndex=Math.floor(Math.random()*queue.length); playCurrent(); return; }
  if(qIndex<queue.length-1){ qIndex++; playCurrent(); }
}
function prevTrack(){
  // more than a few seconds in: restart the track (same as most music players); otherwise go back one
  if(audio.currentTime>MUSIC.restartAfterSeconds && qIndex>=0){ audio.currentTime=0; if(audio.paused) audio.play().catch(()=>{}); return; }
  if(qIndex>0){ qIndex--; playCurrent(); }
  else if(qIndex===0){ audio.currentTime=0; }
}
function togglePlay(){
  if(audio.paused){ if(!audio.src && queue[qIndex]) playCurrent(); else audio.play().catch(()=>{}); }
  else audio.pause();
}
$('play').onclick=togglePlay;
$('prev').onclick=()=>prevTrack();
$('next').onclick=()=>nextTrack(false);

// the Play/Pause label follows the real audio state, so lock-screen / headphone buttons keep it correct too
audio.addEventListener('play',()=>{ $('play').textContent=ACM_CONFIG.text.buttons.pause; setPlaybackState('playing'); });
audio.addEventListener('playing',()=>setPlaybackState('playing'));
audio.addEventListener('pause',()=>{ $('play').textContent=ACM_CONFIG.text.buttons.play; setPlaybackState('paused'); });
audio.addEventListener('ended',()=>{
  // auto-advance: start the next track right here, inside the 'ended' event (no timers, no simulated clicks),
  // so phones that allow background playback keep going to the next song.
  setPlaybackState('paused');
  nextTrack(true);
});
// a track that fails to load (dead link, network drop) is skipped so the queue keeps going
let errorSkips=0;
audio.addEventListener('playing',()=>{ errorSkips=0; });
audio.addEventListener('error',()=>{
  if(!audio.getAttribute('src') || !queue.length) return;
  if(errorSkips>=Math.min(MUSIC.maxErrorSkips, queue.length-1)) return;
  errorSkips++;
  nextTrack(true);
});

audio.addEventListener('timeupdate',()=>{ if(audio.duration){ $('seek').value=Math.floor(1000*audio.currentTime/audio.duration); $('time').textContent=fmt(audio.currentTime);} updatePositionState(); });
audio.addEventListener('durationchange',updatePositionState);
audio.addEventListener('ratechange',updatePositionState);
$('seek').oninput=()=>{ if(audio.duration) audio.currentTime = ($('seek').value/1000)*audio.duration; updatePositionState(); };
$('vol').oninput=()=>{ audio.volume=parseFloat($('vol').value); };
document.querySelectorAll('.histtabs [data-hist]').forEach(b=>b.addEventListener('click',e=>{e.stopPropagation(); histKind=b.dataset.hist; renderHistory();}));
$('histClear').onclick=()=>clearHistory();

// ---- lock screen / Control Center / notification (Media Session API) ----
const MUSIC=(ACM_CONFIG.music)||{restartAfterSeconds:3, seekStepSeconds:10, maxErrorSkips:5, lockScreenArtwork:[], genreShuffle:true, genreShuffleRepeat:true};
// Ask the phone to treat this as music playback (iOS 16.4+: keeps the audio session a "playback" session).
try{ if(navigator.audioSession) navigator.audioSession.type='playback'; }catch(e){}

function setPlaybackState(s){
  if(!('mediaSession' in navigator)) return;
  try{ navigator.mediaSession.playbackState=s; }catch(e){}
}
function updatePositionState(){
  if(!('mediaSession' in navigator) || !navigator.mediaSession.setPositionState) return;
  const d=audio.duration;
  if(!isFinite(d) || d<=0) return;
  try{ navigator.mediaSession.setPositionState({duration:d, playbackRate:audio.playbackRate||1, position:Math.min(Math.max(audio.currentTime,0),d)}); }catch(e){}
}
function setAction(name, fn){
  try{ navigator.mediaSession.setActionHandler(name, fn); }catch(e){}   // unsupported actions throw
}
function setupMediaSession(){
  if(!('mediaSession' in navigator)) return;
  setAction('play', ()=>{ if(!audio.src && queue[qIndex]) playCurrent(); else audio.play().catch(()=>{}); });
  setAction('pause', ()=>audio.pause());
  setAction('stop', ()=>audio.pause());
  setAction('nexttrack', ()=>nextTrack(false));
  setAction('previoustrack', ()=>prevTrack());
  setAction('seekto', (d)=>{
    if(!isFinite(audio.duration)) return;
    if(d.fastSeek && audio.fastSeek) audio.fastSeek(d.seekTime); else audio.currentTime=d.seekTime;
    updatePositionState();
  });
  setAction('seekforward', (d)=>{ const step=d.seekOffset||MUSIC.seekStepSeconds; audio.currentTime=Math.min((audio.duration||Infinity), audio.currentTime+step); updatePositionState(); });
  setAction('seekbackward', (d)=>{ const step=d.seekOffset||MUSIC.seekStepSeconds; audio.currentTime=Math.max(0, audio.currentTime-step); updatePositionState(); });
}
setupMediaSession();

// called by playCurrent() for every new track
function updateMediaSession(t){
  if(!('mediaSession' in navigator) || typeof MediaMetadata==='undefined') return;
  const art=artUrl(t);
  const artwork=art?[{src:art, sizes:'512x512', type:'image/jpeg'}]:[];
  (MUSIC.lockScreenArtwork||[]).forEach(a=>artwork.push({src:new URL(a.src, location.href).href, sizes:a.sizes, type:a.type}));
  try{
    navigator.mediaSession.metadata=new MediaMetadata({title:t.t||'', artist:t.ar||'', album:t.al||'', artwork:artwork});
  }catch(e){}
  setupMediaSession();   // re-register: some phones drop handlers when playback stops in the background
  setPlaybackState(audio.paused?'paused':'playing');
}
