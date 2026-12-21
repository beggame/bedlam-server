// ============================================================================
// BEDLAM Godot — oyuncu SORUN BİLDİR kanalı (EP 2026-12-21). server.js: require('./g_bildir').kur(app)
// POST /g/bildir { kat, not?, ekran?, surum, pv, cihaz?, android?, dil?, coz?, fps?, ag?, etiket?, gorsel? } → { ok:true } | { ok:false, hata }
//   kat: kasma | kontrol | baglanti | gorunum | odul | diger (zorunlu). not ≤ 300. gorsel: küçük JPEG (base64, ≤ 160 000 karakter, "/9j/" ile başlar).
//   Hesap/e-posta/ad YOK; yalnız oyuncu etiketi (aynı kişinin bildirimlerini birleştirmek için, [A-Z0-9] ≤ 12).
//   IP başına saatte en çok BILDIR_IP_SAAT (6). Gövde ≤ 220 KB. Firestore bildirim/<otomatik id>; 90 günden eskiler günde bir silinir.
// GET /g/bildir (başlık x-anahtar = BILDIR_ANAHTAR, ≥16 karakter) → bellekteki son 50 bildirim (görselsiz); değilse 404. Günlük Firestore tavanı BILDIR_GUN_YAZ (300), görselli BILDIR_GUN_GORSEL (100).
// ============================================================================
'use strict';
const express = require('express'), crypto = require('crypto');
const { erisimJetonu } = require('./g_cuzdan');

const PROJE = process.env.FIREBASE_PROJE || 'bedlam-94bfc';
const FS_AD = `projects/${PROJE}/databases/(default)/documents`, FS = 'https://firestore.googleapis.com/v1/' + FS_AD;
const KATLAR = new Set(['kasma', 'kontrol', 'baglanti', 'gorunum', 'odul', 'diger']);
const HALKA = 50, SAAT_MS = 3600 * 1000, SAKLAMA_MS = 90 * 24 * 3600 * 1000, GORSEL_EN = 160000;
const istat = { bildirim: 0, red: 0, sinir: 0, gorsel: 0, fsHata: 0, fsKota: 0, tavan: 0, kat: {} };
const gunluk = { gun: '', yaz: 0, gorsel: 0 };   /* güvenlik denetimi Ö1: Firestore kotası cüzdanla ortak; günlük toplam tavan */
const bellek = [];          // son bildirimler (görselsiz), eskiden yeniye
const ipSayac = new Map();  // ip → { bas, n }

const kirp = (v, n) => typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u202a-\u202e\u2066-\u2069]/g, '').slice(0, n) : '';
const tek = (v, n) => kirp(v, n).replace(/\s+/g, ' ');   /* tek satırlık alanlar: günlüğe sahte satır eklenmesin */
const tamsayi = v => Number.isFinite(+v) ? Math.min(1000000, Math.max(0, Math.trunc(+v))) : 0;
/** IPv6 /64 önekine indirger (aynı bloktan adres değiştirerek sınırı aşmasın). */
const ipAnahtar = ip => { const v = String(ip || '?').replace(/^::ffff:/, ''); if (!v.includes(':')) return v; const p = v.split('::')[0].split(':'); return p.slice(0, 4).join(':') + '::/64'; };
function ipSinir(ip, simdi) {
  const limit = Number(process.env.BILDIR_IP_SAAT) || 6, a = ipAnahtar(ip); let k = ipSayac.get(a);
  if (!k || simdi - k.bas >= SAAT_MS) { ipSayac.delete(a); k = { bas: simdi, n: 0 }; ipSayac.set(a, k); while (ipSayac.size > 20000) ipSayac.delete(ipSayac.keys().next().value); }   /* taşınca en eskiyi at (herkesin sayacı sıfırlanmasın) */
  return ++k.n > limit;
}
/** Günlük Firestore tavanı: aşılırsa bildirim yalnız belleğe gider. → yazılabilir mi, görsel dahil edilsin mi */
function gunlukIzin(gorselVar, simdi) {
  const g = new Date(simdi).toISOString().slice(0, 10); if (gunluk.gun !== g) { gunluk.gun = g; gunluk.yaz = 0; gunluk.gorsel = 0; }
  const tavan = Number(process.env.BILDIR_GUN_YAZ) || 300, gTavan = Number(process.env.BILDIR_GUN_GORSEL) || 100;
  if (gunluk.yaz >= tavan) return { yaz: false, gorsel: false };
  gunluk.yaz++; const gorsel = gorselVar && gunluk.gorsel < gTavan; if (gorsel) gunluk.gorsel++; return { yaz: true, gorsel };
}

/** Gövdeyi süzer; geçersizse null. */
function suz(d, simdi = Date.now()) {
  if (!d || typeof d !== 'object' || typeof d.kat !== 'string' || !KATLAR.has(d.kat)) return null;
  const et = typeof d.etiket === 'string' ? d.etiket.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12) : '';
  let g = typeof d.gorsel === 'string' ? d.gorsel : '';
  if (g && (g.length > GORSEL_EN || !g.startsWith('/9j/') || !/^[A-Za-z0-9+/=]+$/.test(g))) g = '';   /* yalnız küçük JPEG; değilse görselsiz kaydedilir */
  return { kat: d.kat, not: kirp(d.not, 300), ekran: tek(d.ekran, 60), surum: tek(d.surum, 32), pv: tamsayi(d.pv), cihaz: tek(d.cihaz, 60), android: tek(d.android, 20),
    dil: tek(d.dil, 8), coz: tek(d.coz, 16), fps: tek(d.fps, 160), ag: tek(d.ag, 60), etiket: et, gorsel: g, t: simdi };
}

async function firestoreYaz(k) {
  const tk = await erisimJetonu(), sv = v => typeof v === 'number' ? { integerValue: String(v) } : { stringValue: v };
  const fields = {}; for (const [a, v] of Object.entries(k)) if (v !== '' && v !== undefined) fields[a] = sv(v);
  const r = await fetch(`${FS}/bildirim`, { method: 'POST', headers: { Authorization: 'Bearer ' + tk, 'Content-Type': 'application/json' }, body: JSON.stringify({ fields }) });
  if (r.status === 429) istat.fsKota++;
  if (!r.ok) throw new Error('yaz ' + r.status);
}

/** `t` alanı 90 günden eski bildirim/* belgelerini siler (günde bir). → silinen sayısı */
async function eskiTemizle(simdi = Date.now()) {
  if (!process.env.FIREBASE_SERVIS_JSON) return 0;
  const tk = await erisimJetonu(), H = { Authorization: 'Bearer ' + tk, 'Content-Type': 'application/json' };
  const q = { structuredQuery: { from: [{ collectionId: 'bildirim' }], where: { fieldFilter: { field: { fieldPath: 't' }, op: 'LESS_THAN', value: { integerValue: String(simdi - SAKLAMA_MS) } } }, limit: 500 } };
  let toplam = 0;
  for (let tur = 0; tur < 20; tur++) {
    const r = await fetch(FS + ':runQuery', { method: 'POST', headers: H, body: JSON.stringify(q) });
    if (!r.ok) throw new Error('bildirim sorgu ' + r.status);
    const l = (await r.json()).filter(e => e.document).map(e => e.document.name); if (!l.length) break;
    for (const ad of l) { const s = await fetch('https://firestore.googleapis.com/v1/' + ad, { method: 'DELETE', headers: H }); if (!s.ok && s.status !== 404) throw new Error('bildirim sil ' + s.status); toplam++; }
    if (l.length < 500) break;
  }
  if (toplam) console.log(`[bildir] ${toplam} eski bildirim silindi (>90 gün)`);
  return toplam;
}

function kur(app) {
  app.use('/g/bildir', express.json({ limit: '220kb' }));
  app.post('/g/bildir', (req, res) => {
    res.set('Cache-Control', 'no-store'); const k = suz(req.body);
    if (!k) { istat.red++; return res.status(400).json({ ok: false, hata: 'gecersiz' }); }
    if (ipSinir(req.ip || (req.socket && req.socket.remoteAddress) || '?', Date.now())) { istat.sinir++; return res.status(429).json({ ok: false, hata: 'sinir' }); }
    istat.bildirim++; istat.kat[k.kat] = (istat.kat[k.kat] || 0) + 1; if (k.gorsel) istat.gorsel++;
    const { gorsel, ...ozet } = k; bellek.push({ ...ozet, gorselVar: !!gorsel }); if (bellek.length > HALKA) bellek.shift();
    console.log(`[bildir] ${k.kat} ${k.surum} pv${k.pv} ${k.cihaz} ${k.ekran} ${k.not.slice(0, 100).replace(/\s+/g, ' ')}`);
    res.json({ ok: true });
    const iz = gunlukIzin(!!gorsel, k.t); if (!iz.yaz) { istat.tavan++; return; }
    if (process.env.FIREBASE_SERVIS_JSON) firestoreYaz(iz.gorsel ? k : ozet).catch(e => { istat.fsHata++; console.log('[bildir] firestore hatası', e.message); });
  });
  if (process.env.NODE_ENV !== 'test' && process.env.FIREBASE_SERVIS_JSON) {
    const dongu = () => eskiTemizle().catch(e => console.log('[bildir] temizlik hatası', e.message));
    setTimeout(dongu, 15 * 60 * 1000).unref(); setInterval(dongu, 24 * 3600 * 1000).unref();
  }
  const listeIp = new Map();
  app.get('/g/bildir', (req, res) => {   /* güvenlik denetimi Ö3: yalnız ayrı BILDIR_ANAHTAR, başlıkta (x-anahtar), sabit süreli karşılaştırma, IP başına dakikada 10 */
    const ip = ipAnahtar(req.ip), simdi = Date.now(); let l = listeIp.get(ip); if (!l || simdi - l.bas >= 60000) { l = { bas: simdi, n: 0 }; listeIp.set(ip, l); if (listeIp.size > 5000) listeIp.clear(); }
    if (++l.n > 10) return res.status(404).end();
    const a = process.env.BILDIR_ANAHTAR, g = req.get('x-anahtar');
    if (!a || a.length < 16 || typeof g !== 'string' || g.length !== a.length || !crypto.timingSafeEqual(Buffer.from(g), Buffer.from(a))) return res.status(404).end();
    res.set('Cache-Control', 'no-store'); res.json({ v: 1, liste: [...bellek].reverse() });
  });
  return { istat };
}

module.exports = { kur, suz, eskiTemizle, istat, KATLAR, ipAnahtar, _bellek: bellek, _ipSayac: ipSayac, _gunluk: gunluk };
