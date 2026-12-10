// phone.html initial chunk: only the Start screen. The three.js scene is a separate lazy chunk
// loaded after the tap (SPEC §3: the monkey's scene code is lazy-loaded), so its size and load
// time are measured apart from the page. In the build this starts when the monkey is picked.
import '../common/style.css';

const start = document.createElement('div');
start.className = 'start';
start.innerHTML = `
  <div class="start-card">
    <div class="start-face" aria-hidden="true"></div>
    <h1>Catch That Monkey!</h1>
    <p>3D spike · you are the monkey</p>
    <button type="button">Start</button>
    <p class="start-hint">Turn your phone sideways. Left thumb: run. Right: CLIMB.</p>
    <p class="start-status"></p>
  </div>`;
document.body.appendChild(start);
const status = start.querySelector<HTMLParagraphElement>('.start-status')!;
const button = start.querySelector<HTMLButtonElement>('button')!;

button.addEventListener('click', async () => {
  button.disabled = true;
  status.textContent = 'Loading the zoo…';
  // Full screen and landscape lock are optional; failures are silent (PLATFORM §3).
  try {
    await document.documentElement.requestFullscreen?.({ navigationUI: 'hide' });
  } catch {
    /* not available */
  }
  try {
    await (
      screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }
    ).lock?.('landscape');
  } catch {
    /* not available */
  }
  const t0 = performance.now();
  try {
    const scene = await import('./scene');
    start.remove();
    scene.start(performance.now() - t0);
  } catch (err) {
    status.textContent = `Could not load the scene: ${String(err)}`;
    button.disabled = false;
  }
});

// `?autostart=1` skips the tap (smoke test, bench from a link).
if (new URLSearchParams(location.search).get('autostart') === '1') button.click();
