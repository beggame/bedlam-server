// VAGON DİZME seçimi (tren): insanlı maçta tarafsız karar sunucuda. Sırayı, süreyi ve bot / süre dolması seçimlerini sunucu yürütür; istemci yalnız kendi kartını bildirir.
// Kartların NE olduğunu sunucu bilmez (istemcide maç tohumundan çıkar, herkeste aynı): burada kart = 0..3. Her elde 4 kart açılır, 2 seçim yapılır; toplam 4 vagon.
// 2 oyuncu: ikişer vagon (A B B A). 3 oyuncu: birer + dördüncüyü bot. 4 oyuncu: birer.
// istemci → {t:'dizme', e: etiket (maç tohumundan, 31 bit), bot: kadrodaki bot sayısı}   hazırım; seçim bitene dek yineler; odadaki herkes aynı etiketi bildirince başlar
//         → {t:'dizme_sec', e, n, k}   n. seçimim k. kart
// sunucu  → {t:'dizme', e, sira:[gid | -1 bot] ×4, k:[seçilen kartlar]}   her değişimde herkese; liste yalnız uzar
'use strict';
const crypto = require('crypto');
const VAGON = 4, EL = 2, KART = 4;
const SURE = { ilk: 500, ara: 900, sec: 6000, pay: 900, botMin: 900, botEk: 900 };   // istemci TrenDizmeSecim ile aynı (ARA_MS, SURE_MS); pay: gecikme payı
/** Seçim sırası: insanlar rastgele başlangıçla döner, botlar sonda; -1 = bot. */
function siraKur(gidler, bot, rng = n => crypto.randomInt(n)) {
  const r = rng(gidler.length), h = gidler.map((_, i) => gidler[(i + r) % gidler.length]);
  if (h.length + bot === 2) return h.length === 2 ? [h[0], h[1], h[1], h[0]] : [h[0], -1, -1, h[0]];
  const s = h.slice(0, VAGON); while (s.length < VAGON) s.push(-1); return s;
}
/** Bu elde açık kartlar. */
function acik(k) { const el = k.slice(k.length - k.length % EL); return [0, 1, 2, 3].filter(x => !el.includes(x)); }
function kur(gonder, sure = SURE) {
  const yay = oda => { const z = oda.dizme; for (const w of oda.uyeler) gonder(w, { t: 'dizme', e: z.e, sira: z.sira, k: z.k }); };
  const dur = z => { if (z && z.zam) { clearTimeout(z.zam); z.zam = null; } };
  const kos = (oda, z, f, ms) => { dur(z); z.zam = setTimeout(() => { z.zam = null; if (oda.dizme !== z || !oda.uyeler.length) return; try { f(); } catch (e) { console.log('[HATA] dizme', e && e.stack || e); } }, ms); if (z.zam.unref) z.zam.unref(); };
  function siradaki(oda, z, ara) {
    if (z.k.length >= VAGON) return dur(z);
    const g = z.sira[z.k.length], var_ = g >= 0 && oda.uyeler.some(w => w._gid === g);
    z.acildi = Date.now() + ara;
    kos(oda, z, () => { const a = acik(z.k); sec(oda, z, a[crypto.randomInt(a.length)]); }, ara + (var_ ? sure.sec + sure.pay : sure.botMin + crypto.randomInt(sure.botEk)));   /* bot, giden oyuncu ya da süresi dolan: rastgele açık kart */
  }
  function sec(oda, z, kart) { z.k.push(kart); siradaki(oda, z, sure.ara); yay(oda); }
  const durum = (w, z) => gonder(w, { t: 'dizme', e: z.e, sira: z.sira, k: z.k });
  /** Seçim yalnız odadaki HERKES aynı (yeni) etiketi bildirince başlar: tek üye yanlış ya da erken etiketle başlatamaz, kilitleyemez, süren seçimi bozamaz. */
  function uzlas(oda) {
    const u = oda.uyeler, ist = oda.dizmeIst; if (!u.length || !ist) return; const ilk = ist.get(u[0]._gid); if (!ilk || oda.dizme && oda.dizme.e === ilk.e || !u.every(w => ist.has(w._gid) && ist.get(w._gid).e === ilk.e)) return;
    dur(oda.dizme); const bot = oda.ozel ? Math.max(0, Math.min(VAGON - u.length, ilk.bot)) : Math.max(0, Math.min(VAGON, oda.kisi || 2) - u.length);   /* özel odada botları kurucunun lobisi belirler */
    const z = oda.dizme = { e: ilk.e, bot, k: [], sira: siraKur(u.map(w => w._gid), bot), zam: null, acildi: 0 };
    siradaki(oda, z, sure.ilk); yay(oda); console.log(`[g] dizme: oda ${oda.kod}, ${u.length} insan + ${bot} bot`);
  }
  /** Mesaj bu modülünse true. */
  function mesaj(ws, d) {
    if (d.t !== 'dizme' && d.t !== 'dizme_sec') return false;
    const oda = ws._goda, e = d.e; if (!oda || oda.dereceli || !oda.uyeler.includes(ws) || !Number.isInteger(e) || e < 0 || e > 0x7fffffff) return true;
    const z = oda.dizme, ist = oda.dizmeIst || (oda.dizmeIst = new Map());
    if (d.t === 'dizme') {
      ist.set(ws._gid, { e, bot: d.bot | 0 });
      if (z && z.e === e) durum(ws, z);   /* yeniden bağlanan / kaçıran: güncel durum */
      else uzlas(oda);
      return true;
    }
    const n = d.n, k = d.k;
    if (!z || z.e !== e) return true;
    if (n !== z.k.length || n >= VAGON || z.sira[n] !== ws._gid || !Number.isInteger(k) || k < 0 || k >= KART || !acik(z.k).includes(k) || Date.now() < z.acildi - 400) { durum(ws, z); return true; }   /* reddedilen seçim: güncel durum (kopup dönen, sırası sunucuca doldurulmuş olabilir) */
    sec(oda, z, k); return true;
  }
  /** Üye odadan çıktı: sıra ondaysa beklenmez. */
  function cikti(oda, gid) {
    if (oda.dizmeIst) oda.dizmeIst.delete(gid);
    const z = oda.dizme; if (!oda.uyeler.length) { dur(z); return; }
    if (z && z.k.length < VAGON && z.sira[z.k.length] === gid) siradaki(oda, z, 0);
    uzlas(oda);
  }
  return { mesaj, cikti };
}
module.exports = { kur, siraKur, acik, VAGON, SURE };
