// Ortak oyuncu adı kuralı (sunucu). İstemci karşılığı: godot/proje/betik/AdFiltre.cs (aynı kural, aynı liste: adkural.json ↔ godot/proje/veri/adkural.json).
// Kural: NFC, boşluklar tek boşluk, 2-12 kod noktası; izinli: Latin (A-Z a-z + Türkçe ÇĞİÖŞÜçğıöşü), Arapça/Farsça/Urduca (U+0600–06FF, 0750–077F), Devanagari (0900–097F), Bengalce (0980–09FF),
// Tayca (0E00–0E7F), Birmanca (1000–109F) harf/işaret/rakamları + rakam, boşluk, _ - . ; en az bir harf; ardışık birleşik işaret ≤ 2; Latin + en çok bir Latin dışı alfabe;
// görünmez/dolgu karakterleri, alan adına benzeyen (.xx sonu, www, http), ayrılmış ad ve küfür listesi (Sade eşlemesiyle) reddedilir.
'use strict';
const fs = require('fs'), path = require('path');
const L = JSON.parse(fs.readFileSync(path.join(__dirname, 'adkural.json'), 'utf8'));
const MIN = L.min || 2, MAX = L.max || 12;
const GIZLI = /[\u00AD\u034F\u115F\u1160\u17B4\u17B5\u180B-\u180E\u200B-\u200F\u202A-\u202E\u2060-\u206F\u2800\u3164\uFDFA\uFE00-\uFE0F\uFEFF\uFFA0\uFFF9-\uFFFB]/u;
const BETIK = [['ARB', 0x0600, 0x06FF], ['ARB', 0x0750, 0x077F], ['DEV', 0x0900, 0x097F], ['BEN', 0x0980, 0x09FF], ['THA', 0x0E00, 0x0E7F], ['MYA', 0x1000, 0x109F]];
const TR_HARF = 'ÇĞİÖŞÜçğıöşü';
const trKucuk = s => s.replace(/I/g, 'ı').replace(/İ/g, 'i').toLowerCase();
function sade(s) {
  let o = ''; const e = { 'ç': 'c', 'ğ': 'g', 'ı': 'i', 'ö': 'o', 'ş': 's', 'ü': 'u', '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '$': 's' };
  for (const c of trKucuk(s)) { const d = e[c] || c; if (d >= 'a' && d <= 'z') o += d; }
  return o;
}
/** Karakterin alfabesi: 'LAT' | 'ARB' | ... | 'ORT' (rakam/boşluk/_-.) | null (izinsiz). */
function betik(c) {
  if (/[A-Za-z]/.test(c) || TR_HARF.includes(c)) return 'LAT';
  if (/[0-9 _.\-]/.test(c)) return 'ORT';
  const cp = c.codePointAt(0);
  for (const [b, a, z] of BETIK) if (cp >= a && cp <= z) return /[\p{L}\p{M}\p{N}]/u.test(c) ? b : null;
  return null;
}
/** { ok, ad } — ad temizlenmiş (NFC, tek boşluk). */
function kontrol(ham) {
  const bos = { ok: false, ad: '' };
  if (typeof ham !== 'string' || ham.length > 64) return bos;
  const s = ham.normalize('NFC').replace(/\s+/g, ' ').trim(), cps = Array.from(s);
  if (cps.length < MIN || cps.length > MAX || GIZLI.test(s)) return bos;
  const bet = new Set(); let harf = false, isaret = 0;
  for (const c of cps) {
    const b = betik(c); if (b === null) return bos;
    if (b !== 'ORT') bet.add(b);
    if (/\p{M}/u.test(c)) { if (++isaret > 2) return bos; } else isaret = 0;
    if (/\p{L}/u.test(c)) harf = true;
  }
  if (!harf) return bos;
  const dis = [...bet].filter(b => b !== 'LAT'); if (dis.length > 1) return bos;
  const k = s.toLowerCase();
  if (/\.[a-z]{2,}$/i.test(s) || k.includes('www') || k.includes('http')) return bos;
  const d = sade(s), ham2 = trKucuk(s).replace(/[\s_.\-]/g, '');
  if ((L.ayrilmis || []).some(w => new RegExp('^' + w + '\\d*$').test(ham2))) return bos;
  if ((L.icinde || []).some(w => d.includes(w)) || (L.tam || []).includes(d)) return bos;
  return { ok: true, ad: s };
}
const adFiltre = ham => kontrol(ham).ad;
module.exports = { kontrol, adFiltre, sade, MIN, MAX, LISTE: L };
