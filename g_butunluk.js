// BEDLAM — Play Integrity "yalnız ölçüm" (karar verir, sayar, günlüğe yazar; ödülü ASLA reddetmez/azaltmaz). g_cuzdan.js /g/cuzdan/odul isteğindeki isteğe bağlı "bt" jetonunu arka planda çözdürür.
// SINIR (denetim 2026-12-06): karar uid başına 24 sa önbelleklenir ve tek bir jetona dayanır; aynı uid için dürüst cihazdan alınmış bir jeton önbelleği "iyi" ile doldurabilir, "yok" (jeton gelmedi) Play Hizmetleri olmayan dürüst cihazdan ayırt edilemez. Bu yüzden CEZA İÇİN KULLANILMAZ; ceza aşaması istek başına karar + sunucu tek kullanımlık değeri ister.
// Hash sözleşmesi (istemciyle ortak): sha256 hex küçük harf of `${uid}|${tur}|${id}`. Kapatma: BUTUNLUK_KAPALI=1. Env: BUTUNLUK_PAKET, BUTUNLUK_GUNLUK (günlük çözme üst sınırı, varsayılan 8000).
'use strict';
const crypto = require('crypto');
const b64url = b => Buffer.from(b).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
const SAAT24 = 864e5, EN_COK = 50000, UID_GUNLUK = 3;   /* uid başına günde en çok 3 çözme denemesi */
const NEDENLER = ['paket', 'hash', 'zaman', 'uygulama', 'cihaz', 'lisans'];
let erisim = null, erisimBekle = null;
/** Kendi OAuth önbelleği (g_cuzdan'dakinden ayrı, scope playintegrity). Eşzamanlı çağrılar tek isteği paylaşır; 5 sn zaman aşımı. */
async function erisimJetonu() {
  if (erisim && erisim.bitis > Date.now() + 60000) return erisim.jeton;
  if (erisimBekle) return erisimBekle;
  erisimBekle = erisimAl(); try { return await erisimBekle; } finally { erisimBekle = null; }
}
async function erisimAl() {
  const sa = JSON.parse(process.env.FIREBASE_SERVIS_JSON); const t = Math.floor(Date.now() / 1000);
  const bas = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' })), iddia = b64url(JSON.stringify({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/playintegrity', aud: 'https://oauth2.googleapis.com/token', iat: t, exp: t + 3600 }));
  const imza = b64url(crypto.createSign('RSA-SHA256').update(bas + '.' + iddia).sign(sa.private_key));
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'grant_type=' + encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer') + '&assertion=' + bas + '.' + iddia + '.' + imza, signal: AbortSignal.timeout(5000) });
  if (!r.ok) throw new Error('oauth ' + r.status); const j = await r.json(); erisim = { jeton: j.access_token, bitis: Date.now() + (j.expires_in || 3600) * 1000 }; return erisim.jeton;
}
const paket = () => process.env.BUTUNLUK_PAKET || 'com.beg.bedlam';
const beklenenHash = (uid, tur, id) => crypto.createHash('sha256').update(`${uid}|${tur}|${id}`).digest('hex');
/** Çözülmüş tokenPayloadExternal → { karar:'iyi'|'supheli', nedenler }. */
function _karar(p, uid, tur, id, simdi = Date.now()) {
  const n = [], rd = (p && p.requestDetails) || {}, ai = (p && p.appIntegrity) || {}, di = (p && p.deviceIntegrity) || {}, ad = (p && p.accountDetails) || {};
  if (rd.requestPackageName !== paket()) n.push('paket');
  if (rd.requestHash !== beklenenHash(uid, tur, id)) n.push('hash');
  const ts = Number(rd.timestampMillis); if (!Number.isFinite(ts) || simdi - ts > 10 * 60000 || ts - simdi > 60000) n.push('zaman');
  if (ai.appRecognitionVerdict !== 'PLAY_RECOGNIZED') n.push('uygulama');
  if (!Array.isArray(di.deviceRecognitionVerdict) || !di.deviceRecognitionVerdict.includes('MEETS_DEVICE_INTEGRITY')) n.push('cihaz');
  if (ad.appLicensingVerdict !== 'LICENSED') n.push('lisans');
  return { karar: n.length ? 'supheli' : 'iyi', nedenler: n };
}
const biçimOk = j => typeof j === 'string' && j.length >= 200 && j.length <= 8192 && /^[A-Za-z0-9_\-.]+$/.test(j);
function kur() {
  const istat = { iyi: 0, supheli: 0, yok: 0, hata: 0, kota: 0, uidSinir: 0, cozme: 0, yapilandirma_yok: 0, nedenler: Object.fromEntries(NEDENLER.map(k => [k, 0])), gem: { iyi: 0, supheli: 0, yok: 0 } };
  const onbellek = new Map(), devam = new Map(), gunlukSatir = new Map(), deneme = new Map();   /* deneme: uid → bugünkü çözme denemesi (hata dahil; kota tüketimine karşı) */ let gun = '', gunSayac = 0;
  const kapali = () => process.env.BUTUNLUK_KAPALI === '1';
  function onbellekYaz(uid, k) { onbellek.delete(uid); onbellek.set(uid, { ...k, t: Date.now() }); while (onbellek.size > EN_COK) onbellek.delete(onbellek.keys().next().value); }
  function gecerli(uid) { const k = onbellek.get(uid); if (!k) return null; if (Date.now() - k.t >= SAAT24) { onbellek.delete(uid); return null; } return k; }
  async function coz(uid, jeton, tur, id) {
    const p = paket(); const ac = new AbortController(), zt = setTimeout(() => ac.abort(), 5000);
    try {
      const a = await erisimJetonu();
      const r = await fetch(`https://playintegrity.googleapis.com/v1/${p}:decodeIntegrityToken`, { method: 'POST', headers: { Authorization: 'Bearer ' + a, 'Content-Type': 'application/json' }, body: JSON.stringify({ integrity_token: jeton }), signal: ac.signal });
      if (!r.ok) throw new Error('http ' + r.status); const j = await r.json(); if (!j || !j.tokenPayloadExternal) throw new Error('bos');
      return _karar(j.tokenPayloadExternal, uid, tur, id);
    } finally { clearTimeout(zt); }
  }
  /** await edilmeden çağrılır; asla reject etmez. */
  async function isle(uid, jeton, tur, id) {
    try {
      if (kapali() || typeof uid !== 'string' || !uid) return;
      if (!biçimOk(jeton)) { istat.yok++; return; }
      if (!process.env.FIREBASE_SERVIS_JSON) { istat.yapilandirma_yok++; return; }
      if (gecerli(uid) || devam.has(uid)) return;
      const bugun = new Date().toISOString().slice(0, 10); if (bugun !== gun) { gun = bugun; gunSayac = 0; gunlukSatir.clear(); deneme.clear(); }
      const dn = deneme.get(uid) || 0; if (dn >= UID_GUNLUK) { istat.uidSinir++; return; } if (deneme.size > 50000) deneme.clear(); deneme.set(uid, dn + 1);
      if (gunSayac >= (Number(process.env.BUTUNLUK_GUNLUK) || 8000)) { istat.kota++; return; }
      gunSayac++; istat.cozme++;
      const is = (async () => {
        try {
          const k = await coz(uid, jeton, String(tur), String(id)); onbellekYaz(uid, k); istat[k.karar]++;
          if (k.karar === 'supheli') { for (const n of k.nedenler) istat.nedenler[n]++; if (!gunlukSatir.has(uid)) { if (gunlukSatir.size > 20000) gunlukSatir.clear(); gunlukSatir.set(uid, 1); console.log(`[butunluk] supheli ${uid.slice(0, 8)} ${k.nedenler.join(',')}`); } }
        } catch (e) { istat.hata++; }   /* hata önbelleğe alınmaz */
      })();
      devam.set(uid, is); try { await is; } finally { devam.delete(uid); }
    } catch (e) { /* sessiz */ }
  }
  const sinif = uid => { if (kapali()) return 'yok'; const k = gecerli(uid); return k ? k.karar : 'yok'; };
  function gemSay(uid, gem) { if (kapali() || !(gem > 0)) return; istat.gem[sinif(uid)] += gem; }
  const _sifirla = () => { onbellek.clear(); devam.clear(); gunlukSatir.clear(); deneme.clear(); gun = ''; gunSayac = 0; erisim = null; istat.iyi = istat.supheli = istat.yok = istat.hata = istat.kota = istat.uidSinir = istat.cozme = istat.yapilandirma_yok = 0; for (const k of NEDENLER) istat.nedenler[k] = 0; istat.gem = { iyi: 0, supheli: 0, yok: 0 }; };
  return { istat, isle, sinif, gemSay, _karar, _sifirla, _onbellek: onbellek, _beklenenHash: beklenenHash };
}
module.exports = { kur, _karar, _beklenenHash: beklenenHash };
