/* Monster name generator - independent of the part / appearance logic.
 * Word lists and patterns live in assets/names.json, so adding words needs no code change.
 * generate(seed) is deterministic: the same name seed always gives the same name. */
(function () {
  'use strict';
  let DATA = null;
  function rng(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  const pick = (arr, r) => arr[Math.floor(r() * arr.length)];
  function weighted(list, r) { const total = list.reduce((s, x) => s + (x.weight || 1), 0); let v = r() * total; for (const x of list) { v -= x.weight || 1; if (v <= 0) return x; } return list[0]; }
  function generate(seed) {
    if (!DATA) return '';
    const r = rng(seed);
    for (let attempt = 0; attempt < 12; attempt++) {
      const pat = weighted(DATA.patterns, r);
      let name = '', prev = '';
      for (const key of pat.parts) {
        if (!DATA.lists[key]) { name += key; continue; }      // literal text such as a space
        let w = pick(DATA.lists[key], r), guard = 0;
        // avoid stutters like "ガルガル" or the same kana meeting at the join
        while (guard++ < 6 && (w === prev || (name && name.slice(-1) === w[0]))) w = pick(DATA.lists[key], r);
        name += w; prev = w;
      }
      if (name.replace(/\s/g, '').length <= (DATA.maxLength || 12)) return name;
    }
    return pick(DATA.lists.prefix, r) + pick(DATA.lists.suffix, r);
  }
  async function load(url) { DATA = await (await fetch(url)).json(); return DATA; }
  window.MonsterNames = { load, generate, get data() { return DATA; } };
})();
