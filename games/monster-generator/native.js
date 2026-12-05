/* Native (iOS) bridge: ads + file saving. Does nothing in a normal browser.
 *
 * The web app is wrapped with Capacitor (the iOS project lives in the dungeon-fps repository, monster-ios-app/). When it runs inside that app, window.Capacitor reports a native platform and this file
 *   - asks for consent (Google UMP) and tracking permission (Apple ATT) and starts the ads SDK (AdMob),
 *   - shows an adaptive banner at the bottom and keeps the page layout clear of it (CSS variable --ad-h),
 *   - shows a full-screen ad now and then, only after a few "big" actions and never right after launch or in the middle of a dialog,
 *   - saves / shares files (JSON, GLB) through the iOS share sheet, because downloads via <a download> do not work in the WebView.
 * Replace the test ids below before release (see monster-ios-app/README.md in the dungeon-fps repository). */
(function () {
  'use strict';
  const CFG = {
    testing: true,                                   // true = Google's test ads. Set to false for the release build.
    banner: 'ca-app-pub-3940256099942544/2934735716',          // Google's iOS test banner unit. Replace with yours.
    interstitial: 'ca-app-pub-3940256099942544/4411468910',    // Google's iOS test interstitial unit. Replace with yours.
    bannerPosition: 'BOTTOM_CENTER',
    interstitialEveryActions: 6,                     // a full-screen ad at most every N counted actions ...
    interstitialMinGapSec: 150,                      // ... and at least this many seconds apart ...
    interstitialFirstAfterSec: 90,                   // ... and not before this many seconds after launch
    tagForChildDirectedTreatment: false,             // set true if the app is aimed at children (limits ad content and tracking)
    maxAdContentRating: 'Teen',                      // General / ParentalGuidance / Teen / MatureAudience
  };
  const cap = window.Capacitor;
  const isNative = !!(cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform());
  const P = () => (cap && cap.Plugins) || {};
  const state = { actions: 0, lastAd: 0, start: Date.now(), lastPrepare: 0, interstitialReady: false, bannerOn: false, ready: false };
  const log = (...a) => { try { console.log('[native]', ...a); } catch (e) {} };
  const root = document.documentElement;
  const setAdHeight = h => {
    h = Math.max(0, Math.round(+h || 0));
    root.style.setProperty('--ad-h', h + 'px'); document.body.classList.toggle('has-ad', h > 0);
    window.dispatchEvent(new Event('resize'));       // the page re-lays itself out (the 3D view re-fits)
  };

  async function startAds() {
    const A = P().AdMob; if (!A) { log('AdMob plugin not found'); return; }
    // 1) consent (EU / UK etc.: Google's UMP form, only when it is required)
    try {
      const info = await A.requestConsentInfo();
      if (info && info.isConsentFormAvailable && info.status === 'REQUIRED') await A.showConsentForm();
    } catch (e) { log('consent', e); }
    // 2) App Tracking Transparency (iOS 14.5+): asks once, the text comes from NSUserTrackingUsageDescription in Info.plist
    try {
      const s = await A.trackingAuthorizationStatus();
      if (s && s.status === 'notDetermined') await A.requestTrackingAuthorization();
    } catch (e) { log('att', e); }
    // 3) start the SDK
    try {
      await A.initialize({ initializeForTesting: CFG.testing, tagForChildDirectedTreatment: CFG.tagForChildDirectedTreatment, maxAdContentRating: CFG.maxAdContentRating });
    } catch (e) { log('init', e); return; }
    state.ready = true;
    A.addListener('bannerAdSizeChanged', s => { if (state.bannerOn) setAdHeight(s && s.height); });
    A.addListener('bannerAdFailedToLoad', () => { state.bannerOn = false; setAdHeight(0); });
    A.addListener('interstitialAdDismissed', () => { state.interstitialReady = false; prepareInterstitial(); });
    A.addListener('interstitialAdFailedToShow', () => { state.interstitialReady = false; prepareInterstitial(); });
    A.addListener('interstitialAdFailedToLoad', () => { state.interstitialReady = false; });
    A.addListener('interstitialAdLoaded', () => { state.interstitialReady = true; });
    showBanner(); prepareInterstitial();
  }
  async function showBanner() {
    const A = P().AdMob; if (!A) return;
    try {
      state.bannerOn = true;
      await A.showBanner({ adId: CFG.banner, adSize: 'ADAPTIVE_BANNER', position: CFG.bannerPosition, margin: 0, isTesting: CFG.testing });
    } catch (e) { state.bannerOn = false; setAdHeight(0); log('banner', e); }
  }
  async function prepareInterstitial() {
    const A = P().AdMob; if (!A) return;
    state.lastPrepare = Date.now();
    try { await A.prepareInterstitial({ adId: CFG.interstitial, isTesting: CFG.testing }); } catch (e) { log('prepare', e); }
  }
  async function maybeInterstitial() {
    const A = P().AdMob, now = Date.now();
    if (!A || !state.ready) return;
    if (!state.interstitialReady) { if (now - state.lastPrepare > 60000) prepareInterstitial(); return; }   // not loaded yet (or a load failed): try again, at most once a minute
    if (document.querySelector('dialog[open]')) return;                                  // never over a dialog
    if (now - state.start < CFG.interstitialFirstAfterSec * 1000) return;
    if (state.lastAd && now - state.lastAd < CFG.interstitialMinGapSec * 1000) return;
    if (state.actions < CFG.interstitialEveryActions) return;
    state.actions = 0; state.lastAd = now; state.interstitialReady = false;
    try { await A.showInterstitial(); } catch (e) { log('show', e); prepareInterstitial(); }
  }

  /* ---------- files: write to the cache folder, then open the iOS share sheet (Save to Files, AirDrop, ...) ---------- */
  function toBase64(buf) {
    const u = buf instanceof Uint8Array ? buf : new Uint8Array(buf); let s = '';
    for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
    return btoa(s);
  }
  async function saveFile(name, data, mime) {
    const F = P().Filesystem, S = P().Share; if (!F || !S) return false;
    try {
      const isText = typeof data === 'string';
      const w = await F.writeFile({ path: name, directory: 'CACHE', data: isText ? data : toBase64(data), ...(isText ? { encoding: 'utf8' } : {}) });
      await S.share({ title: name, url: w.uri, dialogTitle: name });
      return true;
    } catch (e) { if (e && /cancel/i.test(String(e.message || e))) return null; log('save', e); return false; }
  }

  /* ---------- public API (all safe to call in a browser) ---------- */
  window.NativeApp = {
    isNative, cfg: CFG, state,
    onAction() { if (!isNative) return; state.actions++; setTimeout(maybeInterstitial, 900); },   // call after a big action (random, save, export)
    saveFile: (n, d, m) => (isNative ? saveFile(n, d, m) : Promise.resolve(false)),
    setAdHeight,
  };
  if (!isNative) return;
  document.body.classList.add('native');
  try { const SB = P().StatusBar; if (SB) SB.setStyle({ style: 'DARK' }); } catch (e) {}     // light status bar text on the black UI
  startAds();
})();
