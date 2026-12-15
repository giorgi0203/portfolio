export function shell({
  number,
  title,
  description,
  tags,
  instructions,
  note,
  other,
  otherURL,
  action,
  label,
  bestLabel,
}) {
  document.querySelector('#app').innerHTML = `
    <header class="topbar"><a class="brand" href="https://giorgi.app/">giorgi<span>.app / pocket arcade</span></a><span class="edition">Small games. Big just-one-more.</span></header>
    <main><section class="intro" aria-labelledby="title"><p class="eyebrow"><span>NO. ${number}</span> A LITTLE TASTE OF TBILISI</p><h1 id="title">${title}</h1><p class="lede">${description}</p><div class="tags">${tags.map((tag) => `<span class="tag">${tag}</span>`).join('')}</div><div class="instructions">${instructions.map((text, i) => `<div class="instruction"><span class="step">${i + 1}</span><div>${text}</div></div>`).join('')}</div><p class="little-note">${note}</p></section>
    <section class="cabinet" aria-label="${label} game"><div class="cabinet-head"><span class="cabinet-label">${label.toUpperCase()} / ${number}</span><div class="tools"><button id="sound" class="tool" aria-pressed="false" aria-label="Sound">Sound off</button><button id="pause" class="tool" disabled>Pause</button></div></div><div class="screen"><canvas id="game" width="800" height="1040" tabindex="0" aria-label="${label} play area. ${action}. Use the button below or Space."></canvas><div class="hud"><div class="stat"><small id="score-label">${label === 'Khinkali Stack' ? 'Dumplings' : 'Passengers'}</small><strong id="score">0</strong></div><div class="stat"><small>${bestLabel}</small><strong id="best">0</strong></div></div><div id="message" class="message" role="status" aria-live="polite"></div><div id="overlay" class="overlay"><div class="seal" aria-hidden="true">${number === '01' ? 'ხ' : 'ა'}</div><h2 id="overlay-title"></h2><p id="overlay-copy"></p><button id="start" class="primary"></button><p class="tiny">NO LOGIN. NO ADS. JUST ONE MORE.</p></div></div><button id="action" class="play-control" disabled>${action}</button><div class="cabinet-foot">${number === '01' ? 'TAP / SPACE TO DROP' : 'HOLD / SPACE TO GO · RELEASE TO BRAKE'} &nbsp; · &nbsp; P TO PAUSE</div></section></main>
    <footer class="page-footer"><span>Made with a little homesickness. <a href="https://giorgi.app/">More from Giorgi ↗</a></span><a class="other-game" href="${otherURL}">Try ${other} →</a><span>Best scores stay on this device.</span></footer>`;
  return Object.fromEntries(
    [
      'game',
      'score',
      'best',
      'message',
      'overlay',
      'overlay-title',
      'overlay-copy',
      'start',
      'action',
      'pause',
      'sound',
    ].map((id) => [
      id.replace(/-([a-z])/g, (_, c) => c.toUpperCase()),
      document.getElementById(id),
    ]),
  );
}
export function bindLifecycle({
  el,
  active,
  pause,
  release,
  action,
  start,
  sound,
}) {
  el.sound.addEventListener('click', () => {
    const on = sound.toggle();
    el.sound.textContent = on ? 'Sound on' : 'Sound off';
    el.sound.setAttribute('aria-pressed', String(on));
    if (on) sound.play();
  });
  el.pause.addEventListener('click', () => pause());
  el.start.addEventListener('click', start);
  window.addEventListener('keydown', (event) => {
    if (event.code === 'KeyP' && !event.repeat) {
      event.preventDefault();
      if (active()) pause();
      return;
    }
    if (
      event.code !== 'Space' ||
      event.repeat ||
      event.target.closest?.('a,button')
    )
      return;
    event.preventDefault();
    if (active()) action();
  });
  window.addEventListener('keyup', (event) => {
    if (event.code === 'Space') release();
  });
  window.addEventListener('blur', () => {
    release();
    if (active()) pause(true);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      release();
      if (active()) pause(true);
    }
  });
}
