// ============================================================================
// BEDLAM Godot — ekonomi sayıları (istemci uzaktan ayar). server.js: require('./g_ekonomi').kur(app)
// GET /g/ekonomi → { v:1, surum, veri:{ coin, reklamOdul, reklamKat, hediye, turSeviye, turAdim, kasma, gunlukSayi, coinFiyat:{öğe:coin}, acikDalga, akis:{reklam,eslesme} (beyaz liste: akisSec) } }
//   dukkan.json'ın yalnız genel alt kümesi; GEM FİYATI, gemPaket, gemSet ve kupaYolu ASLA dahil değildir (gem değerleri yalnız sunucuda).
//   Cache-Control public max-age=300 + ETag (sha1); If-None-Match → 304. IP başına dakikada 30 istek.
// ============================================================================
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { hizAsildi } = require('./g_magaza');

/* akis: yalnız bilinen alt alanlar kopyalanır (ileride akis altına eklenen gizli bir alan herkese açık uca sızmasın) */
function akisSec(A) {
  if (!A || typeof A !== 'object') return undefined; const o = {};
  if (A.reklam && typeof A.reklam === 'object') { o.reklam = {}; for (const k of ['ilkMac', 'arayaMac', 'yeniMac', 'yeniDk', 'acilisDk', 'aradaDk']) if (typeof A.reklam[k] === 'number') o.reklam[k] = A.reklam[k]; }
  if (A.eslesme && typeof A.eslesme === 'object') { o.eslesme = {}; for (const k of ['p', 'a', 'b']) if (typeof A.eslesme[k] === 'number') o.eslesme[k] = A.eslesme[k]; if ((o.eslesme.b || 0) >= 15) console.warn('UYARI dukkan.json akis.eslesme.b >= 15 sn: sunucunun bot önerisi (G_BOT_FILL_MS) gizli eşleşmeden önce gelir'); }
  return o;
}
function govde(D = JSON.parse(fs.readFileSync(path.join(__dirname, 'dukkan.json'), 'utf8'))) {
  const coinFiyat = {}; for (const [k, f] of Object.entries(D.fiyat || {})) if (f && typeof f.coin === 'number' && f.coin > 0) coinFiyat[k] = f.coin;
  const veri = { coin: D.coin, reklamOdul: D.reklamOdul, reklamKat: D.reklamKat, hediye: D.hediye, turSeviye: D.turSeviye, turAdim: D.turAdim, kasma: D.kasma, gunlukSayi: D.gunlukSayi, coinFiyat, acikDalga: D.acikDalga, akis: akisSec(D.akis) };
  const metin = JSON.stringify({ v: 1, surum: D.surum, veri }); return { metin, etag: '"' + crypto.createHash('sha1').update(metin).digest('hex') + '"' };
}
function kur(app) {
  const G = govde();
  app.get('/g/ekonomi', (req, res) => {
    if (hizAsildi(req.ip || '', Number(process.env.EKONOMI_IP_DK) || 30, 'ekonomi')) return res.status(429).json({ v: 1, ok: false, durum: 'hata', hata: 'hiz' });
    res.set('Cache-Control', 'public, max-age=300'); res.set('ETag', G.etag);
    if ((req.headers['if-none-match'] || '').split(',').map(x => x.trim()).includes(G.etag)) return res.status(304).end();
    res.type('application/json').send(G.metin);
  });
}
module.exports = { kur, govde };
