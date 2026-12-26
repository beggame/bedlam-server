// Kural seçimi (klasik + tren). 2026-11-03: GÜNÜN KURALI kapatıldı (bugunKural/istanbulGun duruyor, sec kullanmıyor); yerine FARKLI KURALLAR: gruptaki HERKES kurallar:1 ise
// ağırlıklı rastgele. EP kararı 2026-12-26: klasik normal, tren normal ve zirve eş ağırlık (3), diğer her kural 1; hayatta ve kopan eşleşmede çıkmaz. Saf işlevler: server.js ve test_kural.js kullanır.
'use strict';
const fs = require('fs'), path = require('path');
const KURALLAR = ['zincir', 'ganimet', 'tac', 'fitil', 'hayatta'];   // klasik; 'can' = normal (alanda hiç gönderilmez)
const TREN_KURALLARI = ['soygun', 'hakimiyet'];   // istemci KuralId adlarıyla aynı
const DIZME = 'dizme', DIZME_PV = 28;   // VAGON DİZME: sim kuralı değil, maç öncesi vagon seçimi (g_dizme.js); yalnız gruptaki herkes pv ≥ 28 ise
const ESLESME_KLASIK = ['zincir', 'ganimet', 'tac', 'fitil'];   // KURALLAR (hayatta dahil) yalnız günün kuralı tablosu için duruyor
const HAVUZ = { classic: ESLESME_KLASIK, train: TREN_KURALLARI };
const havuz = (mod, dizme) => mod === 'train' && dizme ? [...TREN_KURALLARI, DIZME] : HAVUZ[mod];
const CAN_AGIRLIK = 3;
const VARSAYILAN = { gunler: { 1: 'zincir', 2: 'zincir', 3: 'fitil', 4: 'tac', 5: 'hayatta', 6: 'ganimet', 0: 'ganimet' }, oran: 0.25, saatDilimi: 'Europe/Istanbul' };
function yukle(dosya) {
  try { return Object.assign({}, VARSAYILAN, JSON.parse(fs.readFileSync(dosya || process.env.KURALLAR_DOSYA || path.join(__dirname, 'kurallar.json'), 'utf8'))); }
  catch (e) { return VARSAYILAN; }
}
/** İstanbul takvim günü (UTC+3 sabit, Türkiye'de yaz saati yok): {gun:'YYYY-MM-DD', hafta:0..6 (0=Pazar)} */
function istanbulGun(nowMs) {
  const d = new Date(nowMs + 3 * 3600 * 1000);
  return { gun: d.toISOString().slice(0, 10), hafta: d.getUTCDay() };
}
function bugunKural(cfg, nowMs) {
  const g = istanbulGun(nowMs); const k = cfg.gunler && cfg.gunler[g.hafta];
  return { gun: g.gun, kural: KURALLAR.includes(k) ? k : 'can' };
}
/** Kural seçimi: mod classic|train + gruptaki HERKES bayrak=1 (eski istemci/kapalı = 0 → can) → ağırlıklı: can 3, havuzdaki her kural 1. cfg/nowMs eski imza için duruyor. */
function sec(cfg, mod, bayraklar, nowMs, rng, dizme = false) {
  const h = havuz(mod, dizme);
  if (!h || !bayraklar.length || !bayraklar.every(b => b === 1)) return 'can';
  const r = Math.floor(rng() * (CAN_AGIRLIK + h.length));
  return r < CAN_AGIRLIK ? 'can' : h[Math.min(r - CAN_AGIRLIK, h.length - 1)];
}
/** Mod seçimi: mod ağırlığı = normal (3) + (gruptaki HERKES bayrak=1 ise) havuzundaki kural sayısı; ardından sec() modun içinde seçer. Bayraksız grupta modlar eşit. */
function modSec(modlar, bayraklar, rng, dizme = false) {
  const arr = [...modlar], farkli = bayraklar.length > 0 && bayraklar.every(b => b === 1);
  const w = arr.map(m => CAN_AGIRLIK + (farkli && havuz(m, dizme) ? havuz(m, dizme).length : 0));
  let r = rng() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < arr.length; i++) { r -= w[i]; if (r < 0) return arr[i]; }
  return arr[arr.length - 1];
}
module.exports = { yukle, istanbulGun, bugunKural, sec, modSec, KURALLAR, ESLESME_KLASIK, TREN_KURALLARI, DIZME, DIZME_PV };
