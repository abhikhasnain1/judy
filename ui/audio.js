'use strict';
/* Audio clips: one shared player, drawn the same way wherever a clip appears. */
const clipAudio = new Audio();
clipAudio.preload = 'auto';
let clipPlaying = null;

const clipClock = seconds => {
  const total = Math.round(seconds || 0), hours = Math.floor(total / 3600), minutes = Math.floor(total % 3600 / 60);
  return (hours ? hours + ':' : '') + String(minutes).padStart(2, '0') + ':' + String(total % 60).padStart(2, '0');
};
const clipRange = c => `${clipClock(c.clip_start)}–${clipClock(c.clip_end)}`;

function waveBars(peaks, height = 36) {
  const list = peaks?.length ? peaks : Array(48).fill(12), width = 100 / list.length;
  return list.map((p, i) => {
    const bar = Math.max(1.5, p / 100 * height);
    return `<rect x="${(i * width + width * .16).toFixed(2)}" y="${((height - bar) / 2).toFixed(2)}" width="${(width * .68).toFixed(2)}" height="${bar.toFixed(2)}" rx=".35"/>`;
  }).join('');
}
function clipMarkup(c) {
  const wave = `<svg viewBox="0 0 100 36" preserveAspectRatio="none" aria-hidden="true">${waveBars(c.peaks)}</svg>`;
  return `<div class="audio-clip" data-clip-src="${esc(c.audio)}" data-clip-start="${c.clip_start}" data-clip-end="${c.clip_end}">
    <button class="audio-play" aria-label="Play ${esc(clipRange(c))}" title="Play">${icon('play')}</button>
    <div class="audio-wave" role="slider" tabindex="0" aria-label="Position in this clip" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">${wave}<div class="audio-fill">${wave}</div></div>
    <span class="audio-time">${esc(clipRange(c))}</span></div>`;
}
function paintClip(host, share, playing) {
  host.style.setProperty('--played', Math.max(0, Math.min(1, share)) * 100 + '%');
  host.classList.toggle('playing', playing);
  host.querySelector('.audio-wave')?.setAttribute('aria-valuenow', Math.round(share * 100));
  const button = host.querySelector('.audio-play');
  if (button) { button.innerHTML = icon(playing ? 'pause' : 'play'); button.title = playing ? 'Pause' : 'Play'; }
}
function stopClip(reset = true) {
  clipAudio.pause();
  if (clipPlaying?.isConnected) paintClip(clipPlaying, reset ? 0 : (clipAudio.currentTime - +clipPlaying.dataset.clipStart) / (+clipPlaying.dataset.clipEnd - +clipPlaying.dataset.clipStart), false);
  clipPlaying = null;
}
async function playClip(host, share = 0) {
  const start = +host.dataset.clipStart, end = +host.dataset.clipEnd, url = state.status.media_base + host.dataset.clipSrc;
  if (clipPlaying && clipPlaying !== host) stopClip();
  clipPlaying = host;
  if (clipAudio.src !== url) {
    clipAudio.src = url;
    await new Promise((ok, no) => { clipAudio.onloadedmetadata = ok; clipAudio.onerror = () => no(Error('This audio could not be played.')); });
  }
  clipAudio.currentTime = start + (end - start) * share;
  await clipAudio.play();
  paintClip(host, share, true);
}
clipAudio.addEventListener('timeupdate', () => {
  if (!clipPlaying) return;
  if (!clipPlaying.isConnected) { stopClip(); return; }
  const start = +clipPlaying.dataset.clipStart, end = +clipPlaying.dataset.clipEnd;
  if (clipAudio.currentTime >= end) stopClip();
  else paintClip(clipPlaying, (clipAudio.currentTime - start) / (end - start), !clipAudio.paused);
});
clipAudio.addEventListener('ended', () => stopClip());
document.addEventListener('click', event => {
  const host = event.target.closest('.audio-clip');
  if (!host) return;
  event.stopPropagation();
  const wave = event.target.closest('.audio-wave');
  if (wave) {
    const box = wave.getBoundingClientRect();
    guarded(() => playClip(host, (event.clientX - box.left) / box.width));
  } else if (event.target.closest('.audio-play')) {
    if (clipPlaying === host && !clipAudio.paused) { clipAudio.pause(); paintClip(host, (clipAudio.currentTime - +host.dataset.clipStart) / (+host.dataset.clipEnd - +host.dataset.clipStart), false); }
    else guarded(() => playClip(host, clipPlaying === host ? Math.max(0, (clipAudio.currentTime - +host.dataset.clipStart) / (+host.dataset.clipEnd - +host.dataset.clipStart)) : 0));
  }
}, true);
document.addEventListener('keydown', event => {
  const wave = event.target.closest?.('.audio-wave');
  if (!wave || ![' ', 'Enter'].includes(event.key)) return;
  event.preventDefault();
  wave.closest('.audio-clip').querySelector('.audio-play').click();
});

// Show a player wherever a clip's source would appear.
const audioInspectBase = inspect;
inspect = function (index) {
  audioInspectBase(index);
  const c = state.job?.chunks[index];
  if (!c?.audio) return;
  $('inspectTitle').textContent = c.name;
  $('inspectText').hidden = false;
  $('inspectText').innerHTML = clipMarkup(c);
};
const audioDetailBase = renderChunkDetail;
renderChunkDetail = function () {
  audioDetailBase();
  const c = chunkPreview[chunkSelection];
  if (!c?.audio) return;
  $('liveChunkMeta').textContent = clipClock(c.clip_end - c.clip_start);
  $('liveChunkText').innerHTML = clipMarkup(c);
};
