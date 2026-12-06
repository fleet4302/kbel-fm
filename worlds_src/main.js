// Page entry: builds the engine and exposes the window API the Android WebView calls.
// Bundled to app/src/main/assets/worlds.bundle.js as a classic script (no runtime modules).
import * as THREE from 'three';
import { createEngine, TIERS } from './engine.js';
import * as Intro from './intro.js';
import * as modules from './worlds/index.js';
import { resolveTheme } from './resolve.js';

const WORLDS = Object.values(modules).flat();

/** Without WebGL2 (or when the engine cannot start) the page still answers every call the app makes. */
function startFallback(err) {
  if (window.console) console.warn('worlds: no engine, showing a still backdrop: ' + (err && err.message ? err.message : err));
  document.body.style.background = 'radial-gradient(120% 80% at 50% 28%, #2a1c2e 0%, #120d18 55%, #050507 100%)';
  const noop = () => {};
  [
    'setVisualTheme',
    'setRadioVisualState',
    'setAcceleratedCycle',
    'onDialSwipe',
    'skipIntro',
    'setIntroLanding',
    'handoverPulse',
    'setSystemDark',
    '__frame',
    '__setEnv',
  ].forEach((n) => (window[n] = noop));
  window.KbelWorlds.engine = null;
  window.KbelWorlds.info = () => ({ world: null, error: String(err && err.message ? err.message : err) });
  window.KbelWorlds.setQuality = noop;
  // no intro cues are sent: the app ends its intro by itself after 4.5 s without one
  window.__done = true;
  return null;
}

function start() {
  const params = new URLSearchParams(window.location.search);
  let engine;
  try {
    engine = createEngine({ container: document.body, worlds: WORLDS, params, intro: Intro, resolve: resolveTheme });
  } catch (e) {
    return startFallback(e);
  }

  // ---- entry points used by the app (Ps3WaveBackground.kt). Names and arguments are a contract.
  window.setVisualTheme = (themeId) => engine.showTheme(themeId);
  window.setRadioVisualState = (mode) => engine.setMode(mode || 'idle');
  window.setAcceleratedCycle = (enabled) => engine.setAccelerated(enabled);
  window.onDialSwipe = (delta) => engine.swipe(delta);
  window.skipIntro = () => engine.skipIntro();
  window.setIntroLanding = (xCss, yCss, sizeCss) => engine.setIntroLanding(xCss, yCss, sizeCss);
  // ---- new in worlds v2
  window.handoverPulse = () => engine.pulse(); // ENV.pulse 1 -> 0 over ~2.5 s
  window.setSystemDark = (dark) => engine.setDark(dark === true || dark === 1 || dark === '1' || dark === 'true'); // lounge_auto follows it live
  // ---- dev / tests
  window.__frame = (t) => engine.renderAt(Number(t) || 0);
  window.__setEnv = (e) => {
    if (!e) return;
    if ('music' in e || 'mode' in e) engine.setMode(e.mode || (e.music ? 'music' : 'talk'));
    if ('pulse' in e && e.pulse > 0) engine.pulse();
    if ('hour' in e) engine.setHour(e.hour); // null follows the clock again
  };
  window.KbelWorlds.engine = engine;
  window.KbelWorlds.info = () => engine.info();
  window.KbelWorlds.setQuality = (name) => engine.setQuality(name);
  return engine;
}

window.KbelWorlds = { THREE, Intro, TIERS, ids: WORLDS.map((w) => w.id), resolveTheme, start };
// Legacy name kept for anything that read the pure intro timing off the page.
window.KuntBoomboxIntro = { timeline: Intro.timeline, cuesBetween: Intro.cuesBetween };
if (!window.KBEL_WORLDS_NO_AUTOSTART) start();
