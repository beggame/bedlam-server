// ============================================================================
// BEDLAM Godot — HİKÂYE ORANLARI + GÖLGE (Sosyal Paket 1, Aşama A). server.js: require('./g_hikaye').kur(app)
// Amaç: oyuncuya "bu bölümü oyuncuların ~%25'i 3 yıldızla bitiriyor" gibi KADEMELİ bilgi vermek (mutlak sayı, az oyuncu asla belli olmaz) ve
// Aşama B (gölge rakip) için bölüm başına son 30 kazananın { ad, karakter } havuzunu toplamak.
//
// Protokol v1 (gövde JSON; kimlik = Firebase ID jetonu; uid/ham kimlik hiçbir yanıtta yok):
//   POST /g/hikaye/sonuc { v:1, kimlik, bolum, kazandi, yildiz (0-3), deneme (bu bölümde kaçıncı deneme), karakter, ad?, kostum? (≤40 [a-z0-9_]), golge? (true = bu geçiş bir gölgeyle oynandı → havuza GİRMEZ; havuza yalnız golge === false girer), golgeId? (golge yanıtındaki id; kazandi:true ise gölge sahibine tek seferlik yardım bildirimi) } → { v:1, ok }
//        bolum ≤ 40 karakter [a-z0-9_]; hata: 400 gecersiz/surum, 401 kimlik, 429 hiz, 503 kapali/dogrulayici_yok. Bir uid bir bölüme günde en çok HIKAYE_UID_BOLUM (30) sonuç yazar (fazlası ok:true ama SAYILMAZ).
//   GET  /g/hikaye/oran → { v:1, bolumler: { <bolum>: { y3, y2, deneme } }, t }
//        y3 = 3 yıldızla bitiş yüzdesi, y2 = en az 2 yıldız yüzdesi; kademe ∈ {5,10,25,50,75} (en yakın AŞAĞI; 5'in altı 5). deneme = '1' | '2-4' | '5+' (en sık aralık).
//        Az veri önsel ile yumuşatılır: değer = (sayı + önsel × 50) / (n + 50) (önsel y3 %10, y2 %35, deneme '2-4') → n < 50 iken önsel ağırlıklı. 10 dk önbellek. Mutlak sayı YOK.
//   golge yanıtı → { v:1, golge: { id (12 hex, opak; uid değil), ad, karakter, kostum? } | null }
//        Havuz: son 30 gün, yalnız bölümü gölgesiz geçen adlı kazananlar (kişi başına en yeni kayıt, en çok 200). Ağırlık 3★ ×3, 2★ ×2, 1★ ×1; son 7 gün ×2. Havuzda farklı kişi < 5 ise golge:null (istemci bot adı kullanır). Aynı IP'ye (bölüm başına) üst üste aynı gölge verilmez.
//   POST /g/hikaye/golge { v:1, kimlik, bolum } — GET YOK (kimlik ister; jeton adres satırına konmaz). Verilen gölge id'si isteyen hesaba ve bölüme bağlanır (6 sa): sonuc.golgeId ve golge/tesekkur yalnız o hesaptan kabul edilir. Kendi gölgen gelmez.
//   Bölüm adı izin listesindedir (hikaye_bolum.json = godot/proje/veri/meydan seviye kimlikleri; test_hikaye.js eşitliği sınar); listede olmayan bölüm 400.
// Kalıcılık: Firestore hikaye/<bolum> → tamsayı alanlar n, k (kazanan), y2 (≥2 yıldız), y3, d1, d2 (2-4), d3 (5+) (increment dönüşümüyle; çoklu örnekte toplanır) + veri { golge:[{id,u (yalnız sunucuda; yanıta çıkmaz),ad,karakter,kostum?,y,t}] ≤ 200 }.
//   Yazım 10 dk'da bir toplu (HIKAYE_YAZ_DK), SIGTERM'de son yazım. SAHTE_CUZDAN=1: bellek deposu (yalnız yerel).
// Ortam: HIKAYE_KAPALI=1 (uçlar 503), HIKAYE_GOLGE=0 (yalnız gölge kapanır: havuza yazılmaz, golge null, teşekkür 'olmaz'), HIKAYE_IP_DK (120), HIKAYE_UID_DK (30), HIKAYE_UID_BOLUM (30), HIKAYE_YAZ_DK (10).
// ============================================================================
'use strict';
const express = require('express'), crypto = require('crypto');
const { hizAsildi } = require('./g_magaza');
const cuzdan = require('./g_cuzdan');

const PROJE = process.env.FIREBASE_PROJE || 'bedlam-94bfc';
const FS_AD = `projects/${PROJE}/databases/(default)/documents`, FS = 'https://firestore.googleapis.com/v1/' + FS_AD;
const BOLUM_RE = /^[a-z0-9_]{1,40}$/, KARAKTER_RE = /^[a-z0-9_]{1,40}$/;
const KADEME = [5, 10, 25, 50, 75], ONSEL = { y3: 10, y2: 35 }, ONSEL_AGIRLIK = 50, DENEME_ONSEL = { d1: 15, d2: 30, d3: 5 };
const GOLGE_GUN = 30, GOLGE_YENI_GUN = 7, GOLGE_MIN_KISI = 5, GUN_MS = 864e5;
const ALANLAR = ['n', 'k', 'y2', 'y3', 'd1', 'd2', 'd3'], GOLGE_EN_COK = 200, BOLUM_EN_COK = 200, ONBELLEK_MS = 10 * 60000;
const sahte = () => process.env.SAHTE_CUZDAN === '1';
const istat = { sonuc: 0, sayilmayan: 0, oran: 0, golge: 0, yazim: 0, yazimHata: 0 };

/** Oyuncu adı süzgeci: ortak kural (adkural.js; g_birlikte ve istemci AdFiltre.cs ile aynı). */
const adFiltre = require('./adkural').adFiltre;
/** Yüzdeyi kademeye indirir (en yakın aşağı; 5'in altı 5). */
const kademe = yuzde => { let k = KADEME[0]; for (const x of KADEME) if (yuzde >= x) k = x; return k; };
/** Sayaçlardan gösterilecek özet (önsel yumuşatmalı). c = { n, y2, y3, d1, d2, d3 }. */
function ozetle(c) {
  const n = c.n || 0, yum = (say, onsel) => (say + onsel / 100 * ONSEL_AGIRLIK) / (n + ONSEL_AGIRLIK) * 100;
  const d = { d1: (c.d1 || 0) + DENEME_ONSEL.d1, d2: (c.d2 || 0) + DENEME_ONSEL.d2, d3: (c.d3 || 0) + DENEME_ONSEL.d3 };
  const en = d.d2 >= d.d1 && d.d2 >= d.d3 ? '2-4' : d.d1 >= d.d3 ? '1' : '5+';
  return { y3: kademe(yum(c.y3 || 0, ONSEL.y3)), y2: kademe(yum(c.y2 || 0, ONSEL.y2)), deneme: en };
}

// ---- depo (Firestore REST; g_birlikte ile aynı kalıp) ----
const bellek = new Map();   // SAHTE_CUZDAN: yol → { alan: sayı, veri: dize }
const fsInt = v => v && v.integerValue !== undefined ? +v.integerValue : 0;
function belgeCoz(fields) {
  const c = {}; for (const a of ALANLAR) c[a] = fsInt(fields && fields[a]);
  let golge = []; try { const v = JSON.parse(fields && fields.veri && fields.veri.stringValue || '{}'); if (Array.isArray(v.golge)) golge = v.golge.filter(x => x && adFiltre(x.ad) && KARAKTER_RE.test(x.karakter || '') && /^[0-9a-f]{12}$/.test(x.id || '') && typeof x.u === 'string' && x.u && Number.isFinite(x.t)).slice(-GOLGE_EN_COK).map(x => ({ id: x.id, u: x.u, ad: x.ad, karakter: x.karakter, ...(x.kostum && KARAKTER_RE.test(x.kostum) ? { kostum: x.kostum } : {}), y: x.y >= 1 && x.y <= 3 ? x.y : 1, t: x.t })); } catch (e) {}
  return { c, golge };
}
async function bolumOku(bolum) {
  if (sahte()) { const d = bellek.get(bolum); return d ? { c: { ...d.c }, golge: [...d.golge] } : { c: Object.fromEntries(ALANLAR.map(a => [a, 0])), golge: [] }; }
  const t = await cuzdan.erisimJetonu(); const r = await fetch(`${FS}/hikaye/${bolum}`, { headers: { Authorization: 'Bearer ' + t } });
  if (r.status === 404) return belgeCoz({}); if (!r.ok) throw new Error('hikaye oku ' + r.status);
  return belgeCoz((await r.json()).fields || {});
}
async function bolumListele() {
  const cikti = new Map();
  if (sahte()) { for (const [b, d] of bellek) cikti.set(b, { ...d.c }); return cikti; }
  const t = await cuzdan.erisimJetonu(); let tok = '';
  do {
    const r = await fetch(`${FS}/hikaye?pageSize=300${tok ? '&pageToken=' + encodeURIComponent(tok) : ''}`, { headers: { Authorization: 'Bearer ' + t } });
    if (!r.ok) throw new Error('hikaye listele ' + r.status); const j = await r.json();
    for (const d of j.documents || []) cikti.set(String(d.name).split('/').pop(), belgeCoz(d.fields || {}).c);
    tok = j.nextPageToken || '';
  } while (tok);
  return cikti;
}
/** delta: { alan: artış } artırılır; golge: son 30 (veri alanı, tamamen yazılır). Dönüş: yeni toplamlar { alan: n }. */
async function bolumYaz(bolum, delta, golge) {
  if (sahte()) {
    const d = bellek.get(bolum) || { c: Object.fromEntries(ALANLAR.map(a => [a, 0])), golge: [] };
    for (const [a, n] of Object.entries(delta)) d.c[a] = (d.c[a] || 0) + n; d.golge = golge.slice(-GOLGE_EN_COK); bellek.set(bolum, d); return { ...d.c };
  }
  const t = await cuzdan.erisimJetonu();
  const w = { update: { name: `${FS_AD}/hikaye/${bolum}`, fields: { veri: { stringValue: JSON.stringify({ golge: golge.slice(-GOLGE_EN_COK) }) } } }, updateMask: { fieldPaths: ['veri'] },
    updateTransforms: Object.entries(delta).map(([a, n]) => ({ fieldPath: a, increment: { integerValue: String(n) } })) };
  const r = await fetch(`${FS}:commit`, { method: 'POST', headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, body: JSON.stringify({ writes: [w] }) });
  if (!r.ok) throw new Error('hikaye yaz ' + r.status);
  const j = await r.json().catch(() => ({})), tr = (j.writeResults && j.writeResults[0] && j.writeResults[0].transformResults) || [], sonuc = {};
  Object.keys(delta).forEach((a, i) => { if (tr[i]) sonuc[a] = fsInt(tr[i]); }); return sonuc;
}

// ---- durum (bellek) ----
const bolumler = new Map();   // bolum → { taban: {alan: n} (depodaki bilinen toplam), delta: {alan: n} (yazılmamış), golge: [{ad,karakter}], kirli, yukleniyor }
const BOLUM_IZIN = new Set(require('./hikaye_bolum.json').bolumler);
const verilen = new Map();    // `${uid}|${gölge id}` → { t, bolum, sahip, bildirildi }: gölge kimliği isteyene bağlı
const silinen = new Map();    // hesabı silinen uid → zaman (2 sa; araya giren istek havuza geri yazmasın)
const VERILEN_MS = 6 * 3600e3;
const golgeAcik = () => process.env.HIKAYE_GOLGE !== '0';
const uidSay = new Map();     // `${uid}|${bolum}` → { gun, n }
const sonGolge = new Map();   // `${uid}|${bolum}` → son verilen gölge id (üst üste aynı gölge yok)
let oranIs = null, oranHataT = 0;   // sürmekte olan tek hesap + son hata zamanı (hata sonrası 60 sn yeniden okuma yok)
let oranOnbellek = null;      // { t, govde }
let kapaniyor = false;
const bosSay = () => Object.fromEntries(ALANLAR.map(a => [a, 0]));
const gunAnah = t => new Date(t).toISOString().slice(0, 10);

async function bolumAl(bolum) {
  let b = bolumler.get(bolum); if (b) { if (b.yukleniyor) await b.yukleniyor; return b; }
  if (bolumler.size >= BOLUM_EN_COK) return null;   /* sınırsız bölüm adıyla bellek şişirilemez */
  b = { taban: bosSay(), delta: bosSay(), golge: [], kirli: false, yukleniyor: null };
  bolumler.set(bolum, b);
  b.yukleniyor = bolumOku(bolum).then(d => { b.taban = d.c; b.golge = d.golge; }).catch(e => { bolumler.delete(bolum); throw e; }).finally(() => { b.yukleniyor = null; });
  await b.yukleniyor; return b;
}
/** Kirli bölümleri toplu yazar (increment: çoklu örnekte toplanır). Yazılırken gelen artışlar kaybolmaz (delta yalnız yazılan kadar düşer). */
async function bosalt() {
  for (const [bolum, b] of [...bolumler]) {
    if (!b.kirli) continue;
    const yazilan = { ...b.delta }, golge = [...b.golge]; b.kirli = false;
    const delta = Object.fromEntries(Object.entries(yazilan).filter(([, n]) => n > 0));
    try {
      const yeni = await bolumYaz(bolum, delta, golge); istat.yazim++;
      for (const a of ALANLAR) { b.delta[a] -= yazilan[a]; if (yeni[a] !== undefined) b.taban[a] = yeni[a]; else b.taban[a] += yazilan[a]; }
    } catch (e) { istat.yazimHata++; b.kirli = true; console.log('[hikaye] yazım hata', e.message); }
  }
}
const toplamSay = b => Object.fromEntries(ALANLAR.map(a => [a, b.taban[a] + b.delta[a]]));

function kur(app, secenek = {}) {
  const saat = secenek.simdi || (() => Date.now());
  const ipDk = Number(process.env.HIKAYE_IP_DK) || 120, uidDk = Number(process.env.HIKAYE_UID_DK) || 30, uidBolum = Number(process.env.HIKAYE_UID_BOLUM) || 30, yazDk = Number(process.env.HIKAYE_YAZ_DK) || 10;
  const izinli = b => typeof b === 'string' && BOLUM_RE.test(b) && (secenek.bolumIzin ? secenek.bolumIzin(b) : BOLUM_IZIN.has(b));
  const kendiGolgesi = (uid, id, simdi) => { const v = verilen.get(uid + '|' + id); return v && simdi - v.t < VERILEN_MS ? v : null; };
  app.use('/g/hikaye', express.json({ limit: '4kb' }));
  app.use('/g/hikaye', (err, req, res, next) => { res.status(err && err.status === 413 ? 413 : 400).json({ v: 1, ok: false, durum: 'gecersiz' }); });   /* bozuk JSON: yığın izi sızmaz */
  const yanit = (res, kod, o) => res.status(kod).json({ v: 1, ...o });
  const kapali = res => { if (process.env.HIKAYE_KAPALI === '1') { yanit(res, 503, { ok: false, durum: 'kapali' }); return true; } return false; };

  app.post('/g/hikaye/sonuc', async (req, res) => {
    res.set('Cache-Control', 'no-store'); const d = req.body || {};
    if (kapali(res)) return;
    if (d.v !== 1) return yanit(res, 400, { ok: false, durum: 'surum', destek: [1] });
    if (!process.env.FIREBASE_SERVIS_JSON && !sahte()) return yanit(res, 503, { ok: false, durum: 'dogrulayici_yok' });
    if (hizAsildi(req.ip || '', ipDk, 'hikaye-ip')) return yanit(res, 429, { ok: false, durum: 'hiz' });
    let k; try { k = await cuzdan.kimlikDogrulaAyrinti(d.kimlik); } catch (e) { return yanit(res, 401, { ok: false, durum: 'kimlik' }); }
    if (hizAsildi(k.uid, uidDk, 'hikaye-uid')) return yanit(res, 429, { ok: false, durum: 'hiz' });
    if (!izinli(d.bolum) || typeof d.kazandi !== 'boolean' || !Number.isInteger(d.yildiz) || d.yildiz < 0 || d.yildiz > 3
      || !Number.isInteger(d.deneme) || d.deneme < 1 || d.deneme > 100000 || (d.karakter !== undefined && d.karakter !== null && (typeof d.karakter !== 'string' || !KARAKTER_RE.test(d.karakter)))
      || (d.kostum != null && (typeof d.kostum !== 'string' || !KARAKTER_RE.test(d.kostum))) || (d.golge != null && typeof d.golge !== 'boolean') || (d.golgeId != null && (typeof d.golgeId !== 'string' || !/^[0-9a-f]{12}$/.test(d.golgeId)))) return yanit(res, 400, { ok: false, durum: 'gecersiz' });
    try {
      const simdi = saat(), gun = gunAnah(simdi), sk = k.uid + '|' + d.bolum; let s = uidSay.get(sk);
      if (!s || s.gun !== gun) { if (uidSay.size > 100000) for (const [a, v] of uidSay) if (v.gun !== gun) uidSay.delete(a); s = { gun, n: 0 }; uidSay.set(sk, s); }
      if (++s.n > uidBolum) { istat.sayilmayan++; return yanit(res, 200, { ok: true }); }   /* hile/şişirme: sessizce sayılmaz */
      const b = await bolumAl(d.bolum); if (!b) { istat.sayilmayan++; return yanit(res, 200, { ok: true }); }
      const yildiz = d.kazandi ? d.yildiz : 0, dl = b.delta;
      dl.n++; if (d.kazandi) dl.k++; if (yildiz >= 2) dl.y2++; if (yildiz >= 3) dl.y3++; if (d.deneme === 1) dl.d1++; else if (d.deneme <= 4) dl.d2++; else dl.d3++;
      const ad = !d.kazandi || silinen.has(k.uid) ? '' : secenek.adAl ? await secenek.adAl(k.uid, d.ad, simdi) : adFiltre(d.ad);
      if (golgeAcik() && d.kazandi && ad && typeof d.karakter === 'string' && d.golge === false) {   /* havuza yalnız gölgesiz geçenler; kişi başına tek (en yeni) kayıt */
        const yeni = { id: crypto.randomBytes(6).toString('hex'), u: k.uid, ad, karakter: d.karakter, y: Math.max(1, yildiz), t: simdi };
        b.golge = [...b.golge.filter(x => x.u !== k.uid && simdi - x.t < GOLGE_GUN * GUN_MS), yeni].slice(-GOLGE_EN_COK);
      }
      if (d.kazandi && d.golgeId && typeof secenek.golgeBildir === 'function') {   /* yardım alan: gölge sahibine tek seferlik bildirim (g_birlikte) */
        const v = kendiGolgesi(k.uid, d.golgeId, simdi); if (golgeAcik() && v && !v.bildirildi && v.bolum === d.bolum) { v.bildirildi = true; await Promise.resolve(secenek.golgeBildir(v.sahip, { ad, bolum: d.bolum, gonderen: k.uid }, simdi)).catch(() => {}); }
      }
      b.kirli = true; istat.sonuc++; yanit(res, 200, { ok: true });
    } catch (e) { console.log('[hikaye] sonuc hata', e.message); yanit(res, 502, { ok: false, durum: 'hata' }); }
  });

  app.get('/g/hikaye/oran', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (kapali(res)) return;
    if (hizAsildi(req.ip || '', ipDk, 'hikaye-oran')) return yanit(res, 429, { ok: false, durum: 'hiz' });
    try {
      const simdi = saat();
      if ((!oranOnbellek || simdi - oranOnbellek.t > ONBELLEK_MS) && simdi - oranHataT > 60000) await (oranIs ||= (async () => {
        const liste = await bolumListele(), sayac = new Map(liste);
        for (const [bolum, b] of bolumler) if (!b.yukleniyor) sayac.set(bolum, toplamSay(b));
        const out = {}; for (const [bolum, c] of sayac) if (BOLUM_RE.test(bolum)) out[bolum] = ozetle(c);
        oranOnbellek = { t: simdi, govde: out }; istat.oran++;
      })().catch(e => { oranHataT = simdi; throw e; }).finally(() => { oranIs = null; }));
      if (!oranOnbellek) return yanit(res, 502, { ok: false, durum: 'hata' });
      yanit(res, 200, { ok: true, bolumler: oranOnbellek.govde, t: simdi });
    } catch (e) { console.log('[hikaye] oran hata', e.message); yanit(res, 502, { ok: false, durum: 'hata' }); }
  });

  app.post('/g/hikaye/golge', async (req, res) => {
    res.set('Cache-Control', 'no-store'); const d = req.body || {}, bolum = d.bolum;
    if (kapali(res)) return;
    if (d.v !== 1) return yanit(res, 400, { ok: false, durum: 'surum', destek: [1] });
    if (!izinli(bolum)) return yanit(res, 400, { ok: false, durum: 'gecersiz' });
    if (!process.env.FIREBASE_SERVIS_JSON && !sahte()) return yanit(res, 503, { ok: false, durum: 'dogrulayici_yok' });
    if (hizAsildi(req.ip || '', ipDk, 'hikaye-golge')) return yanit(res, 429, { ok: false, durum: 'hiz' });
    let k; try { k = await cuzdan.kimlikDogrulaAyrinti(d.kimlik); } catch (e) { return yanit(res, 401, { ok: false, durum: 'kimlik' }); }
    if (hizAsildi(k.uid, uidDk, 'hikaye-golge-uid')) return yanit(res, 429, { ok: false, durum: 'hiz' });
    try {
      if (!golgeAcik()) return yanit(res, 200, { ok: true, golge: null });
      const b = await bolumAl(bolum); istat.golge++;
      const simdi = saat(), canli = b ? b.golge.filter(x => simdi - x.t < GOLGE_GUN * GUN_MS && x.u !== k.uid) : [];
      let g = null;
      if (new Set(canli.map(x => x.u)).size >= GOLGE_MIN_KISI) {
        const ak = k.uid + '|' + bolum, son = sonGolge.get(ak), aday = canli.length > 1 ? canli.filter(x => x.id !== son) : canli;
        const w = x => x.y * (simdi - x.t < GOLGE_YENI_GUN * GUN_MS ? 2 : 1), top = aday.reduce((a, x) => a + w(x), 0); let r = crypto.randomInt(top);
        for (const x of aday) { r -= w(x); if (r < 0) { g = x; break; } }
        if (g) { if (sonGolge.size > 50000) sonGolge.clear(); sonGolge.set(ak, g.id);
          if (verilen.size > 50000) for (const [a, v] of verilen) if (simdi - v.t > VERILEN_MS) verilen.delete(a); verilen.set(k.uid + '|' + g.id, { t: simdi, bolum, sahip: g.u, bildirildi: false }); }
      }
      yanit(res, 200, { ok: true, golge: g ? { id: g.id, ad: g.ad, karakter: g.karakter } : null });
    } catch (e) { console.log('[hikaye] golge hata', e.message); yanit(res, 502, { ok: false, durum: 'hata' }); }
  });

  /* Gerçek gölgeye teşekkür: id = /g/hikaye/golge yanıtındaki gölge kimliği. Sahibe normal teşekkürle AYNI yol (g_birlikte.golgeTesekkur: bağlı hesap, çift başına günde 1, günde 10, engel, canlı + sıralı teklif / bekleyen). Yanıt: { ok, durum: 'gonderildi'|'zaten'|'tavan'|'kendin'|'giris'|'olmaz' }; sahip uid'i çıkmaz. */
  app.post('/g/hikaye/golge/tesekkur', async (req, res) => {
    res.set('Cache-Control', 'no-store'); const d = req.body || {};
    if (kapali(res)) return;
    if (d.v !== 1) return yanit(res, 400, { ok: false, durum: 'surum', destek: [1] });
    if (typeof d.id !== 'string' || !/^[0-9a-f]{12}$/.test(d.id)) return yanit(res, 400, { ok: false, durum: 'gecersiz' });
    if (!process.env.FIREBASE_SERVIS_JSON && !sahte()) return yanit(res, 503, { ok: false, durum: 'dogrulayici_yok' });
    if (hizAsildi(req.ip || '', ipDk, 'hikaye-golge-tes')) return yanit(res, 429, { ok: false, durum: 'hiz' });
    let k; try { k = await cuzdan.kimlikDogrulaAyrinti(d.kimlik); } catch (e) { return yanit(res, 401, { ok: false, durum: 'kimlik' }); }
    if (hizAsildi(k.uid, uidDk, 'hikaye-golge-tes')) return yanit(res, 429, { ok: false, durum: 'hiz' });
    try {
      const v = golgeAcik() ? kendiGolgesi(k.uid, d.id, saat()) : null, sahip = v && !silinen.has(v.sahip) ? v.sahip : null;
      if (!sahip) return yanit(res, 200, { ok: false, durum: 'olmaz' });
      const bagli = k.bagli === true || (k.bagli === undefined && !!k.saglayici && k.saglayici !== 'anonymous');
      const dur = await require('./g_birlikte').golgeTesekkur(k.uid, bagli, sahip, d.id, adFiltre(d.ad), saat());
      istat.golgeTes = (istat.golgeTes || 0) + 1; yanit(res, 200, dur === 'gonderildi' ? { ok: true, durum: dur } : { ok: false, durum: dur });
    } catch (e) { console.log('[hikaye] golge tesekkur hata', e.message); yanit(res, 502, { ok: false, durum: 'hata' }); }
  });

  if (!secenek.zamanlayiciYok) {
    setInterval(() => { bosalt().catch(() => {}); }, yazDk * 60000).unref?.();
    process.once('SIGTERM', () => { kapaniyor = true; bosalt().catch(() => {}); });   /* çıkışı g_birlikte.js verir; burada yalnız son yazım başlatılır */
  }
  return { istat, bosalt };
}
/** Hesap silme (g_hesap.js): uid'nin bütün bölümlerdeki gölge kayıtları (ad + uid) bellekten ve depodan düşer. Hata fırlatırsa hesap silme bir sonraki turda yeniden denenir. */
async function unut(uid, simdi = Date.now()) {
  silinen.set(uid, simdi); if (silinen.size > 5000) for (const [k, t] of silinen) if (simdi - t > 2 * 3600e3) silinen.delete(k);
  for (const [a, v] of verilen) if (v.sahip === uid || a.startsWith(uid + '|')) verilen.delete(a);
  let degisti = false;
  for (const bolum of new Set([...BOLUM_IZIN, ...bolumler.keys()])) { const b = await bolumAl(bolum); if (!b || !b.golge.some(x => x.u === uid)) continue; b.golge = b.golge.filter(x => x.u !== uid); b.kirli = true; degisti = true; }
  if (degisti) { await bosalt(); for (const b of bolumler.values()) if (b.kirli) throw new Error('hikaye havuz yazilamadi'); }
}
/** Test: bellek durumunu sıfırla. */
function _sifirla() { verilen.clear(); silinen.clear(); oranIs = null; oranHataT = 0; sonGolge.clear(); bolumler.clear(); uidSay.clear(); oranOnbellek = null; bellek.clear(); Object.assign(istat, { sonuc: 0, sayilmayan: 0, oran: 0, golge: 0, yazim: 0, yazimHata: 0 }); }
module.exports = { kur, unut, bosalt, ozetle, kademe, adFiltre, istat, _sifirla, _bolumler: bolumler };
