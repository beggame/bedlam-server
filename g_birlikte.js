// ============================================================================
// BEDLAM Godot — HEP BİRLİKTE: "Büyük Tank" (tüm oyuncuların süresiz ortak asit tankı). server.js: require('./g_birlikte').kur(app)
// Şartname: godot/BUYUK-TANK-PLAN.md; ekonomi gerekçesi godot/EKONOMI.md › HEP BİRLİKTE; sayılar birlikte.json.
//
// TANK: sıralı id (1, 2, ...), süresiz; dolunca aynı anda yeni tank açılır (açılış = önceki tankın dolma anı). Hedef T = hedefCarpan(60) × R_iyi.
//   Tank 1: R_iyi = birlikte.json tank.ilkRiyi (ya da BIRLIKTE_ILK_RIYI). Sonraki: R_iyi = 1,2 × önceki tankın ortalama günlük GERÇEK katkısı; T önceki T'nin
//   0,6–1,8 katı (en az minHedef). Kostüm tank açılışında belgeye SABİTLENİR (kostumSira'da henüz verilmemiş ilk kostüm; liste sonradan değişse de açık tank değişmez).
//   Toplam = gerçek (filtreli) + bot. Bot her gün sabit T/30, saat saat eşit (T·saat/720, saat sınırında artar); son günlerde hızlanma YOK → gerçek 0 ise tank tam
//   30. günde dolar; gerçek katkı R_iyi ise ~20. günde.
// PUAN (katkı başına): maç 1 + galibiyet 1 + (sunucunun gördüğü çevrimiçi maç: gerçek rakip) 1; özel oda ×2.
//   DOĞRULAMA (güvenlik denetimi 2, 2026-12-06): istemci /g/sig 'ok' yanıtındaki sinyal jetonunu (sig) POST /g/birlikte/bagla ile Firebase uid'ine bağlar
//   (ilk bağlama kalıcı; başka uid bağlayamaz; server.js jetonVar ile canlı jeton mu bakar). server.js maç başında macBasla(oda, jetonlar, tur), maç bitince
//   macBitir(oda) çağırır: özel oda = kurucunun kilit 1 → 0 geçişi (ya da oda tek kişiye düştü / kurucu çıktı), hızlı arama ve dereceli = odadan ilk ayrılış.
//   Maç ayrılan üye: macAyril (hak almaz). HAK YALNIZ: başlangıç→bitiş ≥ beklemeSn (60) VE odada bitişte en az iki FARKLI, bağlanmış uid varsa; her uid'e kendi
//   (ilk) jetonuyla bir hak (aynı uid'in iki soketi tek sayılır). Hak 3 sa içinde, yalnız bağlı uid tüketir; jeton başına en çok 5 hak birikir (rövanş zinciri).
//   Maç sürerken (jeton aktif, hak yok) gelen çevrimiçi/özel katkıya 'erken' + sn (istemci sonra yeniden dener). Hak yoksa maç DOĞRULANAMAZ: istemci
//   'cevrimici'/'ozel' dese de çevrimdışı sayılır (çevrimiçi +1 ve ×2 yok) ve çevrimdışı tavanına girer (istat.sahteCevrimici).
//   Kişisel: doğrulanamayan puan günde en çok offlineGun (40); doğrulanmış puan günde en çok dogrulanmisGun (0 = tavansız; EP kararı). İki katkı arası ≥ aralikSn (90).
//   ÖZEL ODA GALİBİYETİ: +galibiyet (×2) maç başına yalnız TEK uid'e; katkıda hemen verilmez (galibiyetBekliyor). Maçın tüm uid'leri bildirince ya da
//   galibiyetBekleDk (30) dolunca çözülür: "kazandım" diyenlerin sayısı maçtaki oyuncuların yarısını aşmıyorsa hepsine (2v2'de takım arkadaşları), aşıyorsa hiçbirine (1v1'de ikisi de derse; istat.galibiyetCakisma).
// GENEL TANKA GİRİŞ FİLTRESİ (güvenlik denetimi 2026-12-06; görünmez): güvenilir hesap (bağlı hesap — identities — ya da anonimse ilk katkıdan ≥ 48 sa VE
//   ≥ guvenMac (3) doğrulanmış maç), hesap başına günde 25, IP başına günde 150 / ISO haftada 200 (bellekte; yeniden başlatmada sıfırlanır), saatlik adil pay:
//   bir hesap saatte en çok R_iyi × 0,5 × saatlikHesapPay (%10) (istat.saatlikPay); küresel saatlik R_iyi × 0,5 aşımı yalnız günlüğe yazılır (istat.anomali), engellemez.
//   Filtrelenen puan kişisel sayaca yine yazılır.
//   Katkı sunucunun KABUL ANINDAKİ açık tanka sayılır.
// SON ÇAĞRI: tank dolduktan sonra sonCagriGun (7) gün katkı hem açık tanka hem bir önceki tankın kişisel sayacına yazılır (önceki tankın eşikleri, kostüm dahil).
// ÖDÜL (tank dolunca, kişisel katkı o tanka; eşik başına bir kez; dolmadan sonra odulGun (14) gün; aynı anda en çok bekleyenEnCok (2) dolmuş tank):
//   10 → büyük kutu (istemci verir); 40 → +5 gem (sunucu cüzdanı; hesap ≥ 7 gün); 80 → +1 büyük kutu; 150 → tankın kostümü (sunucu cüzdanı sahip[], kalıcı) +
//   "tank" işareti (tank_oy/<uid>.rz); şart hesap ≥ 14 gün ve kostumBagliHesap açıkken anonim olmayan giriş. Kostüme zaten sahipse yedek büyük kutu.
//   Hesap yaşı = min(ilk Büyük Tank katkısı, cüzdan kt0). Yaş/bağlı hesap şartı tutmazsa HİÇBİR ŞEY yazılmaz; süre içinde yeniden denenebilir.
//   Hepsi g_cuzdan.sunucuOdul ile: odul/<uid>_bt<id>_<esik> tek sefer (bellek kaybolsa / iki örnek olsa bile çift vermez).
//
// Protokol v1 (gövde JSON; kimlik = Firebase ID jetonu):
//   POST /g/birlikte        { v:1, kimlik }
//     → { v:1, ok, tankId, hedef, toplam, kostum, acilis, botGunluk, kisisel, mac, offlineKalan, esikler:[{ puan, kutu?, kutuMiktar?, gem?, kostum?, yedekKutu?, yasGun?, bagliHesap? }],
//         sonCagri: { tankId, kostum, kisisel, alinan[], bitis } | null, sonCagriBitis (ms; yoksa 0),
//         bekleyenTanklar: [{ tankId, kostum, hedef, dolma, odulBitis, kisisel, alinan[] }]  (dolmuş, ödülü hâlâ alınabilir; en yeni önce, en çok 2),
//         isaret: [kostümü kazanılan tank id'leri], bagli (anonim olmayan giriş), hesapGun, t }
//   POST /g/birlikte/bagla  { v:1, kimlik, sig }  → { ok, durum: 'baglandi'|'zaten' } | { ok:false, durum: 'baska'|'gecersiz' }
//   POST /g/birlikte/katki  { v:1, kimlik, mid, kazandi, tur?: 'offline'|'cevrimici'|'ozel', sig? }
//     → { ok, durum: 'sayildi'|'zaten'|'tavan'|'erken' (sn?: maç sürüyor, bu kadar sonra yeniden), puan?, dogrulandi?, tur? (sunucunun kabul ettiği), galibiyetBekliyor?, tankId, kisisel, toplam, hedef, offlineKalan,
//         sonCagri?: { tankId, kisisel }, genel? (genele giren < puan ise), doldu? (bu katkıdan sonra dolan tank id) }
//   POST /g/birlikte/odul   { v:1, kimlik, tankId, esik: 10|40|80|150 }
//     → { ok, durum: 'verildi'|'zaten', tankId, esik, gem, kutu?, kutuMiktar?, kostum?, isaret?: 'tank', cuzdanGem? }   ('zaten'de kutu yalnız ödül ≤ zatenKutuDk (10) dk önce verildiyse)
//     | { ok:false, durum: 'esik_yok' (kisisel, esik) | 'tank_acik' | 'tank_gecti' | 'hesap_yeni' (gerekGun, hesapGun) | 'bagli_hesap' | 'gecersiz' }
//   Hatalar: 401 kimlik, 400 surum/gecersiz, 429 hiz, 502 hata, 503 kapali/kapaniyor/dogrulayici_yok (istemci katkıyı kuyrukta tutar).
//
// Kalıcılık (Firestore REST; iki örnek aynı depoyu paylaşsa da toplam kaybolmaz, tek tank dolar):
//   tank/genel        → veri { acik, son:[{ id, T, kostum, acilis, dolma, gercek }] (en yeni önce, ≤4), verilen:[kostüm] }
//   tank/<id>         → veri { id, T, kostum, acilis, R, durum, dolma?, gercek? } + g (gerçek filtreli katkı; YALNIZ increment dönüşümüyle artar)
//   tank_oy/<uid>     → veri { ilk, gun, og, gp, dg, dm, son, mids, rz } + uid
//   tank_oy/<uid>_<id>→ veri { p, m, al } + ödül işaretleri a_<esik> (yalnız eklenir; veri yazımı updateMask ile ezmez) + uid
//   DOLMA ANI ATOMİK: sıra kuyruğunda önce bekleyen artışlar yazılır (transformResults → güncel g), sonra TEK commit: tank/genel (updateTime ön koşulu) +
//   eski tank (durum doldu) + yeni tank (exists:false). Ön koşul tutmazsa başka örnek doldurmuştur → yeniden yüklenir (istat.dolmaYaris).
//   Hesap silme: g_hesap.js tank_oy (uid alanı) ve odul belgelerini siler; unut() bellekten düşer, uid ~2 sa reddedilir.
//   Kirli kayıtlar BIRLIKTE_YAZ_DK'da bir toplu yazılır; katkısı olmayan oyuncuya belge yazılmaz. SAHTE_CUZDAN=1: bellek deposu (yalnız yerel).
// Yapımcı özeti: GET /g/birlikte/yapimci?anahtar=<YAPIMCI_ANAHTAR> (ya da X-Yapimci-Anahtar başlığı; ≥ 32 rastgele karakter önerilir) → gerçek (botsuz) katkı, bot payı, saatlik geçmiş (anahtar yok/yanlış → 404). EP 2026-12-08.
// Ortam: BIRLIKTE_KAPALI=1 (uçlar 503), YAPIMCI_ANAHTAR (yapımcı özeti; yoksa uç kapalı), BIRLIKTE_ILK_RIYI, BIRLIKTE_ARALIK_SN (90), BIRLIKTE_YAZ_DK (10), BIRLIKTE_KATKI_DK / BIRLIKTE_ODUL_DK / BIRLIKTE_OKU_DK (6 / 10 / 20), BIRLIKTE_IP_DK (120).
// ============================================================================
'use strict';
const express = require('express'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const { hizAsildi } = require('./g_magaza');
const cuzdan = require('./g_cuzdan');

const PROJE = process.env.FIREBASE_PROJE || 'bedlam-94bfc';
const FS_AD = `projects/${PROJE}/databases/(default)/documents`, FS = 'https://firestore.googleapis.com/v1/' + FS_AD;
const VERI = JSON.parse(fs.readFileSync(path.join(__dirname, 'birlikte.json'), 'utf8'));   /* puan, eşikler, tank ayarı, kostüm sırası (veri; kolay değişsin) */
const TK = VERI.tank || {}, F = VERI.filtre || {}, KS = VERI.kisisel || {};
const ESIKLER = [...VERI.esikler].sort((a, b) => a.puan - b.puan), ESIK_PUAN = ESIKLER.map(e => e.puan);
const AYAR = {
  puan: VERI.puan, offlineGun: KS.offlineGun ?? 40, dogrulanmisGun: KS.dogrulanmisGun ?? 0, aralikSn: Number(process.env.BIRLIKTE_ARALIK_SN ?? KS.aralikSn ?? 90), beklemeSn: KS.beklemeSn ?? 60, gizliGun: KS.gizliGun ?? 0, gizliKuyrukSn: KS.gizliKuyrukSn ?? 6, gizliMac: KS.gizliMac ?? 0,
  galibiyetBekleDk: KS.galibiyetBekleDk ?? 30, zatenKutuDk: KS.zatenKutuDk ?? 10, macBekleSn: KS.macBekleSn ?? 20,
  ilkRiyi: Number(process.env.BIRLIKTE_ILK_RIYI) || TK.ilkRiyi || 150, hedefCarpan: TK.hedefCarpan ?? 60, botGun: TK.botGun ?? 30, riyiCarpan: TK.riyiCarpan ?? 1.2,
  altSinir: TK.altSinir ?? 0.6, ustSinir: TK.ustSinir ?? 1.8, minHedef: TK.minHedef ?? 300, sonCagriGun: TK.sonCagriGun ?? 7, sonCagriEsik: TK.sonCagriEsik ?? 10, odulGun: TK.odulGun ?? 14, bekleyenEnCok: TK.bekleyenEnCok ?? 2,
  kostumBagliHesap: VERI.kostumBagliHesap !== false,
  hesapGun: F.hesapGun ?? 25, ipGun: F.ipGun ?? 150, ipHafta: F.ipHafta ?? 200, guvenSaat: F.guvenSaat ?? 48, guvenMac: F.guvenMac ?? 3, saatlikRiyi: F.saatlikRiyi ?? 0.5, saatlikHesapPay: F.saatlikHesapPay ?? 0.1,
  yazDk: Number(process.env.BIRLIKTE_YAZ_DK) || 10, katkiDk: Number(process.env.BIRLIKTE_KATKI_DK) || 6, odulDk: Number(process.env.BIRLIKTE_ODUL_DK) || 10, okuDk: Number(process.env.BIRLIKTE_OKU_DK) || 20, ipDk: Number(process.env.BIRLIKTE_IP_DK) || 120,
};
const GUN = 864e5, SAAT = 36e5;
const sahte = () => process.env.SAHTE_CUZDAN === '1';
const yeniIstat = () => ({ durum: 0, katki: 0, dogrulanmis: 0, cevrimici: 0, ozel: 0, sahteCevrimici: 0, gizli: 0, gizliGalibiyet: 0, gizliZincirMax: 0, rovans: 0, gizliKayit: 0, gizliBagsiz: 0, gizliTavan: 0, tavan: 0, erken: 0, odul: { 10: 0, 40: 0, 80: 0, 150: 0 }, gem: 0, kostum: 0, kostumYedek: 0, hesapYeni: 0, bagliHesap: 0,
  tankDoldu: [], esikGecen: { tankId: 0, 10: 0, 40: 0, 80: 0, 150: 0 }, dolmaYaris: 0, okuma: 0, yazim: 0, yazimHata: 0, guvensiz: 0, hesapTavan: 0, ipTavan: 0, anomali: 0, saatlikPay: 0, silinen: 0, kapaniyor: 0,
  bagla: 0, baglaRet: 0, macHak: 0, macKisa: 0, macTekKimlik: 0, macBekle: 0, dogrulanmisTavan: 0, galibiyetBonus: 0, galibiyetCakisma: 0 });
const istat = yeniIstat();

// ---- tank hesabı ----
const hedefT = R => Math.max(AYAR.minHedef, Math.round(AYAR.hedefCarpan * R));
const botSaat = () => AYAR.botGun * 24;
/** Bu anda bot katkısı: her saat başı T/(30·24); 0 → T (30. gün). */
function botAnlik(tk, t) { const h = Math.max(0, Math.floor((t - tk.acilis) / SAAT)); return Math.min(tk.T, Math.floor(tk.T * h / botSaat())); }
const gercek = tk => tk.taban + tk.fark;
const toplam = (tk, t) => Math.min(tk.T, gercek(tk) + botAnlik(tk, t));
/** Gerçek katkı g iken bot + g'nin T'ye ulaştığı ilk saat sınırı. */
const dolmaAni = (tk, g) => tk.acilis + Math.ceil(Math.max(0, tk.T - g) * botSaat() / tk.T) * SAAT;
/** Sonraki tank hedefi: R_iyi = riyiCarpan × ortalama günlük gerçek; önceki T'nin altSinir–ustSinir katı, en az minHedef. */
function sonrakiHedef(T, g, sureMs) { const R = AYAR.riyiCarpan * g / Math.max(1 / 24, sureMs / GUN); return Math.max(AYAR.minHedef, Math.round(Math.min(T * AYAR.ustSinir, Math.max(T * AYAR.altSinir, AYAR.hedefCarpan * R)))); }
/** kostumSira'da henüz verilmemiş ilk kostüm; hepsi verildiyse sıra baştan (şimdiki hariç). */
function kostumSec(verilen, simdiki) {
  const sira = VERI.kostumSira || []; const l = sira.filter(k => !verilen.includes(k));
  if (l.length) return { kostum: l[0], verilen: [...verilen, l[0]] };
  const k = sira.find(x => x !== simdiki) || simdiki || ''; return { kostum: k, verilen: [k] };
}

// ---- depo: belge = { veri (JSON dizesi), tamsayı/boole/dize alanlar, _ut (updateTime) } ----
const bellek = new Map(); let bellekSurum = 0;   // SAHTE_CUZDAN: yol → { alan: değer, _ut }
const fsDeger = v => v.integerValue !== undefined ? +v.integerValue : v.booleanValue !== undefined ? v.booleanValue : v.stringValue !== undefined ? v.stringValue : null;
async function belgeOku(yol) {
  istat.okuma++;
  if (sahte()) { const d = bellek.get(yol); return d ? { ...d } : null; }
  const t = await cuzdan.erisimJetonu(); const r = await fetch(`${FS}/${yol}`, { headers: { Authorization: 'Bearer ' + t } });
  if (r.status === 404) return null; if (!r.ok) throw new Error('birlikte oku ' + r.status);
  const j = await r.json(); return { ...Object.fromEntries(Object.entries(j.fields || {}).map(([k, v]) => [k, fsDeger(v)])), _ut: j.updateTime };
}
const veriCoz = b => { try { return b && typeof b.veri === 'string' ? JSON.parse(b.veri) : null; } catch (e) { return null; } };
const kosulHata = () => Object.assign(new Error('birlikte kosul'), { kosul: true });
/** Toplu yazım (tek commit, atomik): yazimlar [{ yol, veri?, isaret?: [alan], str?: { alan: dize }, artir?: { alan: n }, kosul?: { exists:false } | { updateTime } }].
 *  updateMask yalnız veri + işaret + dize alanları (diğer alanlar korunur); artir Firestore increment dönüşümü (eşzamanlı örneklerde toplanır).
 *  Ön koşul tutmazsa hiçbir şey yazılmaz, hata.kosul = true. Dönüş: her yazım için { alan: yeni değer } (artırılan alanlar). */
async function topluYaz(yazimlar) {
  if (!yazimlar.length) return [];
  if (sahte()) {
    for (const y of yazimlar) { const d = bellek.get(y.yol), k = y.kosul || {}; if ((k.exists === false && d) || (k.updateTime && (!d || d._ut !== k.updateTime))) throw kosulHata(); }
    return yazimlar.map(y => { const d = bellek.get(y.yol) || {}; if (y.veri !== undefined) d.veri = JSON.stringify(y.veri); for (const a of y.isaret || []) d[a] = true; Object.assign(d, y.str || {});
      const son = {}; for (const [a, n] of Object.entries(y.artir || {})) { d[a] = (d[a] || 0) + n; son[a] = d[a]; } d._ut = 's' + (++bellekSurum); bellek.set(y.yol, d); return son; });
  }
  if (yazimlar.some(y => y.kosul) && yazimlar.length > 400) throw new Error('kosullu yazim tek parca olmali');
  const t = await cuzdan.erisimJetonu(), sonuc = [];
  for (let i = 0; i < yazimlar.length; i += 400) {
    const parca = yazimlar.slice(i, i + 400);
    const writes = parca.map(y => {
      const fields = {}, maske = []; if (y.veri !== undefined) { fields.veri = { stringValue: JSON.stringify(y.veri) }; maske.push('veri'); }
      for (const a of y.isaret || []) { fields[a] = { booleanValue: true }; maske.push(a); }
      for (const [a, v] of Object.entries(y.str || {})) { fields[a] = { stringValue: String(v) }; maske.push(a); }
      const w = { update: { name: `${FS_AD}/${y.yol}`, fields }, updateMask: { fieldPaths: maske } };
      const ar = Object.entries(y.artir || {}); if (ar.length) w.updateTransforms = ar.map(([a, n]) => ({ fieldPath: a, increment: { integerValue: String(n) } }));
      if (y.kosul) w.currentDocument = y.kosul;
      return w;
    });
    const r = await fetch(`${FS}:commit`, { method: 'POST', headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, body: JSON.stringify({ writes }) });
    if (!r.ok) { if (parca.some(y => y.kosul) && [400, 409, 412].includes(r.status)) throw kosulHata(); throw new Error('birlikte yaz ' + r.status); }
    const j = await r.json().catch(() => ({})); const wr = j.writeResults || [];
    parca.forEach((y, k) => { const son = {}; Object.keys(y.artir || {}).forEach((a, m) => { const v = wr[k]?.transformResults?.[m]; if (v) son[a] = fsDeger(v); }); sonuc.push(son); });
  }
  return sonuc;
}

// ---- durum (bellek) ----
let tk = null, gn = null, yukleniyor = null, kapaniyor = false;
const eskiFark = new Map();   /* dolmuş tanka yazılmamış gerçek artış: id → n */
const oyuncu = new Map(), kirli = new Set(), ipSay = new Map(), silinen = new Map();
let saatGecmis = [];   /* yapımcı özeti: kapanan saatlerin genel tanka giren gerçek katkısı [{ saat, n }] (bellekte, ≤ 72; yeniden başlayınca sıfırlanır) */
/** Sıra kuyruğu: toplu yazım ve dolma aynı anda çalışmaz (yolda olan artış iki kez sayılmaz). */
let zincir = Promise.resolve();
const sira = f => { const p = zincir.then(f, f); zincir = p.catch(() => {}); return p; };
const tankNesne = (v, g) => ({ id: v.id, T: v.T, kostum: v.kostum, acilis: v.acilis, R: v.R, taban: g || 0, fark: 0, saat: '', saatArtis: 0, anomaliSaat: '' });
const tankVeri = t => ({ id: t.id, T: t.T, kostum: t.kostum, acilis: t.acilis, R: t.R, durum: 'acik' });
const farkEkle = (id, n) => { if (n) eskiFark.set(id, (eskiFark.get(id) || 0) + n); };

/** tank/genel + açık tankı depodan yükler; ilk çalışmada tank 1'i kurar (exists:false; iki örnek yarışırsa biri kazanır). */
async function yukle(simdi) {
  for (let d = 0; d < 4; d++) {
    const b = await belgeOku('tank/genel'), v = veriCoz(b);
    if (!v) {
      const R = AYAR.ilkRiyi, ks = kostumSec([], ''), t1 = { id: 1, T: hedefT(R), kostum: ks.kostum, acilis: simdi, R, durum: 'acik' };
      try { await topluYaz([{ yol: 'tank/genel', veri: { acik: 1, son: [], verilen: ks.verilen }, kosul: { exists: false } }, { yol: 'tank/1', veri: t1, kosul: { exists: false } }]); istat.yazim += 2; console.log(`[birlikte] tank 1 açıldı: hedef ${t1.T}, kostüm ${t1.kostum}`); }
      catch (e) { if (!e.kosul) throw e; }
      continue;
    }
    const tb = await belgeOku('tank/' + v.acik), tv = veriCoz(tb); if (!tv) throw new Error('tank belgesi yok ' + v.acik);
    const g = +(tb.g || 0);
    if (tk && tk.id === tv.id) tk.taban = Math.max(tk.taban, g); else { if (tk) farkEkle(tk.id, tk.fark); tk = tankNesne(tv, g); }
    gn = v; return;
  }
  throw new Error('tank yuklenemedi');
}
async function genelAl(simdi) {
  if (!tk) { if (!yukleniyor) yukleniyor = yukle(simdi).finally(() => { yukleniyor = null; }); await yukleniyor; }
  if (toplam(tk, simdi) >= tk.T) { try { await sira(() => doldurIc(simdi)); } catch (e) { console.log('[birlikte] dolma hata', e.message); } }
  return tk;
}
/** Tank doldu mu: bekleyen artışlar yazılır, sonra tek ön koşullu commit. Başka örnek önce doldurduysa yeniden yükler. */
async function doldurIc(simdi) {
  if (toplam(tk, simdi) < tk.T) return false;
  await bosaltIc();
  const b = await belgeOku('tank/genel'), v = veriCoz(b);
  if (!v || v.acik !== tk.id) { istat.dolmaYaris++; await yukle(simdi); return false; }
  const g = gercek(tk); if (g + botAnlik(tk, simdi) < tk.T) return false;
  const dolma = Math.max(tk.acilis, Math.min(simdi, dolmaAni(tk, g)));
  const T2 = sonrakiHedef(tk.T, g, dolma - tk.acilis), ks = kostumSec(v.verilen || [], tk.kostum);
  const ozet = { id: tk.id, T: tk.T, kostum: tk.kostum, acilis: tk.acilis, dolma, gercek: g };
  const yeni = { id: tk.id + 1, T: T2, kostum: ks.kostum, acilis: dolma, R: Math.round(T2 / AYAR.hedefCarpan * 10) / 10, durum: 'acik' };
  const g2 = { acik: yeni.id, son: [ozet, ...(v.son || [])].slice(0, 4), verilen: ks.verilen };
  try {
    await topluYaz([{ yol: 'tank/genel', veri: g2, kosul: { updateTime: b._ut } }, { yol: 'tank/' + tk.id, veri: { ...tankVeri(tk), durum: 'doldu', dolma, gercek: g } }, { yol: 'tank/' + yeni.id, veri: yeni, kosul: { exists: false } }]);
    istat.yazim += 3;
  } catch (e) { if (!e.kosul) throw e; istat.dolmaYaris++; await yukle(simdi); return false; }
  const sure = Math.round((dolma - tk.acilis) / GUN * 100) / 100, pay = Math.round(g / tk.T * 1000) / 1000;
  istat.tankDoldu = [...istat.tankDoldu, { id: tk.id, sure, gercekPay: pay, T: tk.T, kostum: tk.kostum }].slice(-10);
  console.log(`[birlikte] tank_doldu ${tk.id}: ${sure} gün, gerçek payı ${pay}, sonraki tank ${yeni.id} hedef ${T2} kostüm ${yeni.kostum}`);
  farkEkle(tk.id, tk.fark); tk = tankNesne(yeni, 0); gn = g2;
  return true;
}
const sonCagriTank = t => { const o = gn && gn.son && gn.son[0]; return o && t < o.dolma + AYAR.sonCagriGun * GUN ? o : null; };
/* son çağrı yalnız önceki tankta ilk eşiği (sonCagriEsik, büyük kutu) geçmiş oyuncuya: kayıt yoksa ya da altındaysa null (EP 2026-12-07) */
const sonCagriKayit = (u, sc) => { const k = sc ? u.t[sc.id] : null; return k && k.p >= AYAR.sonCagriEsik ? k : null; };
const bekleyenler = t => ((gn && gn.son) || []).slice(0, AYAR.bekleyenEnCok).filter(o => t < o.dolma + AYAR.odulGun * GUN);

const bosOy = () => ({ ilk: 0, gun: '', og: 0, gp: 0, dg: 0, dm: 0, gz: 0, son: 0, mids: [], rz: [] });
/* ilk: ilk katkı (güven + hesap yaşı); gun/og/gp/dg: bugünkü çevrimdışı kişisel puan / genele giren puan / doğrulanmış kişisel puan; dm: toplam doğrulanmış maç (anonim güven);
   rz: kostümü kazanılan tanklar ("tank" işareti). hs/hn (saatlik genel pay) yalnız bellekte. */
const oyVeri = u => ({ ilk: u.ilk, gun: u.gun, og: u.og, gp: u.gp, dg: u.dg || 0, dm: u.dm || 0, gz: u.gz || 0, son: u.son, mids: u.mids, rz: u.rz });
async function oyAl(uid) {
  let u = oyuncu.get(uid);
  if (!u) {
    const b = await belgeOku('tank_oy/' + uid); u = { ...bosOy(), ...(veriCoz(b) || {}), t: {} };
    if (oyuncu.has(uid)) u = oyuncu.get(uid); else oyuncu.set(uid, u); oyBuda();
  }
  return u;
}
/** Oyuncunun bir tanktaki kişisel kaydı { p, m, al } (tembel yükleme; başka örneğin verdiği ödüller a_<esik> işaretinden). */
async function tAl(uid, u, id) {
  if (u.t[id]) return u.t[id];
  const b = await belgeOku(`tank_oy/${uid}_${id}`); const v = { p: 0, m: 0, al: [], ...(veriCoz(b) || {}) }; v.al = [...(v.al || [])];
  for (const k of Object.keys(b || {})) { const m = /^a_([0-9]+)$/.exec(k); if (m && !v.al.includes(+m[1])) v.al.push(+m[1]); }
  if (!u.t[id]) { u.t[id] = v; const gerekli = new Set([tk && tk.id, ...((gn && gn.son) || []).slice(0, 3).map(o => o.id)]); for (const k of Object.keys(u.t)) if (!gerekli.has(+k) && +k !== id && !kirli.has(uid)) delete u.t[k]; }
  return u.t[id];
}
/** Açık tankın, son çağrı tankının ve bekleyen tankların kişisel kayıtları bellekte olsun (bekleme sırasında tank değişirse yeniden). */
async function hazirla(uid, u, simdi) {
  for (let d = 0; d < 3; d++) {
    const ids = [tk.id, ...bekleyenler(simdi).map(o => o.id)]; const sc = sonCagriTank(simdi); if (sc) ids.push(sc.id);
    const eksik = ids.filter(id => !u.t[id]); if (!eksik.length) return;
    for (const id of eksik) await tAl(uid, u, id);
  }
}
function oyBuda() { if (oyuncu.size <= 20000) return; for (const k of oyuncu.keys()) { if (oyuncu.size <= 15000) break; if (!kirli.has(k)) oyuncu.delete(k); } }

/** Kirli kayıtları ve tank sayaç farklarını toplu yazar (sıra içinde). Yazım sürerken gelen katkılar kaybolmaz. */
async function bosaltIc() {
  const y = []; const t0 = tk, f0 = t0 ? t0.fark : 0, eski = [...eskiFark];
  if (t0) y.push({ yol: 'tank/' + t0.id, artir: { g: f0 } });   /* 0 artış da yazılır: transformResults başka örneklerin katkısını getirir */
  for (const [id, n] of eski) y.push({ yol: 'tank/' + id, artir: { g: n } });
  eskiFark.clear();
  const uidler = [...kirli];
  for (const uid of uidler) { const u = oyuncu.get(uid); if (!u) continue; y.push({ yol: 'tank_oy/' + uid, veri: oyVeri(u), str: { uid } }); for (const [id, v] of Object.entries(u.t)) if (v.p > 0 || v.al.length) y.push({ yol: `tank_oy/${uid}_${id}`, veri: { p: v.p, m: v.m, al: v.al }, str: { uid } }); }
  if (!y.length) return 0;
  for (const u of uidler) kirli.delete(u);
  try {
    const son = await topluYaz(y); istat.yazim += y.length;
    if (t0) { const yeni = son[0] && son[0].g; t0.fark -= f0; if (typeof yeni === 'number') t0.taban = yeni; else t0.taban += f0; }
    return y.length;
  } catch (e) {
    istat.yazimHata++; console.log('[birlikte] toplu yazım hata', e.message);
    for (const u of uidler) kirli.add(u); for (const [id, n] of eski) farkEkle(id, n); return 0;
  }
}
const bosalt = () => sira(bosaltIc);
/** Başka örnek tankı doldurduysa (tank/genel.acik değişti) yeniden yükler. */
const tazele = () => sira(async () => { if (!tk) return; const v = veriCoz(await belgeOku('tank/genel')); if (v && v.acik !== tk.id) await yukle(Date.now()); });

// ---- sunucunun gördüğü maçlar (server.js çağırır): sinyal jetonu ↔ uid, maç başı/sonu → uid başına hak ----
const jetonUid = new Map();   // sinyal jetonu → { uid, t } (POST /g/birlikte/bagla; ilk bağlama kalıcı)
const gizliKayit = new Map();   // jeton → { uid, t, son, n } hızlı aramada ≥ gizliKuyrukSn bekleyip istemcinin GİZLİ RAKİBE geçtiği kuyruk çıkışı (server.js); son kullanımdan 3 sa geçerli (gizliMac 0 = sınırsız rövanş)
const macKayit = new Map();   // jeton → [{ t (maç sonu), uid, tur, mac }] (en eski önce tüketilir; en çok 5)
const odaMac = new WeakMap(); // oda nesnesi → { t0, tur, jetonlar: Set } (maç sürüyor)
const rovansOy = new WeakMap(); // oda nesnesi → Map(jeton → t): rövanş bildirimleri (hepsi ROVANS_PENCERE içinde gerekir)
const ROVANS_PENCERE = 10e3;
const aktif = new Map();      // jeton → oda durumu (maç sürüyor; hak henüz yok)
let ozelMaclar = [], macSay = 0;   // galibiyeti çözülmemiş özel oda maçları
const JETON_RE = /^[A-Za-z0-9]{8,64}$/;
/** Sinyal jetonunu uid'e bağlar (ilk bağlama kalıcı). → 'baglandi' | 'zaten' | 'baska' | 'gecersiz' */
function jetonBagla(j, uid, simdi = Date.now()) {
  if (typeof j !== 'string' || !JETON_RE.test(j) || typeof uid !== 'string' || !uid) return 'gecersiz';
  const v = jetonUid.get(j); if (v) return v.uid === uid ? 'zaten' : 'baska';
  if (jetonUid.size > 50000) for (const [k, x] of jetonUid) if (simdi - x.t > 6 * SAAT) jetonUid.delete(k);
  jetonUid.set(j, { uid, t: simdi }); return 'baglandi';
}
/** Maç başladı (özel oda kilit 0 → 1; hızlı arama / dereceli oda kuruldu). Oda zaten maçtaysa yok sayılır. tur: 'ozel' | 'cevrimici'. */
function macBasla(oda, jetonlar, tur = 'ozel', simdi = Date.now()) {
  if (!oda || typeof oda !== 'object' || odaMac.has(oda)) return false;
  const s = { t0: simdi, tur: tur === 'cevrimici' ? 'cevrimici' : 'ozel', jetonlar: new Set((jetonlar || []).filter(j => typeof j === 'string' && j)) };
  odaMac.set(oda, s); for (const j of s.jetonlar) aktif.set(j, s);
  if (aktif.size > 50000) for (const [k, x] of aktif) if (simdi - x.t0 > 6 * SAAT) aktif.delete(k);
  return true;
}
/** Hızlı arama rövanşı (server.js 'rovans_mac'; iki telefon arasında başlar, sunucu ancak istemci bildirince görür. EP 2026-12-07). j: bildiren üyenin jetonu.
 *  Rövanş ancak odadaki TÜM üyeler ROVANS_PENCERE içinde bildirince sayılır (güvenlik: tek kurcalanmış istemci maçı 60 sn'lik dilimlere bölemez).
 *  Sayılınca süren maç ≥ beklemeSn ise bitirilir (hakları yazılır) ve aynı odada yeni maç başlar; daha genç maç yok sayılır (kısa maç sonrakiyle birleşir). */
function macYenile(oda, jetonlar, j, simdi = Date.now()) {
  if (!oda || typeof oda !== 'object' || typeof j !== 'string' || !j) return false;
  const ol = (jetonlar || []).filter(x => typeof x === 'string' && x); if (ol.length < 2 || !ol.includes(j)) return false;
  let oy = rovansOy.get(oda); if (!oy) { oy = new Map(); rovansOy.set(oda, oy); }
  for (const [k, t] of oy) if (simdi - t > ROVANS_PENCERE || !ol.includes(k)) oy.delete(k);
  oy.set(j, simdi); if (!ol.every(x => oy.has(x))) return false;
  oy.clear();
  const s = odaMac.get(oda); if (s && simdi - s.t0 < AYAR.beklemeSn * 1000) return false;
  if (s) macBitir(oda, simdi); istat.rovans++; return macBasla(oda, ol, 'cevrimici', simdi);
}
/** Üye maç bitmeden ayrıldı (oda sürüyor): hak almaz. */
function macAyril(oda, j) { const s = oda && odaMac.get(oda); if (!s) return; s.jetonlar.delete(j); if (aktif.get(j) === s) aktif.delete(j); }
/** Maç bitti: süre ≥ beklemeSn ve ≥ 2 farklı bağlı uid → her uid'e kendi (ilk) jetonuyla bir hak. Dönüş: hak yazılan uid sayısı. */
function macBitir(oda, simdi = Date.now()) {
  const s = oda && odaMac.get(oda); if (!s) return 0; odaMac.delete(oda);
  for (const j of s.jetonlar) if (aktif.get(j) === s) aktif.delete(j);
  if (simdi - s.t0 < AYAR.beklemeSn * 1000) { istat.macKisa++; return 0; }
  const uidJeton = new Map(); for (const j of s.jetonlar) { const b = jetonUid.get(j); if (b && !uidJeton.has(b.uid)) uidJeton.set(b.uid, j); }
  if (uidJeton.size < 2) { istat.macTekKimlik++; return 0; }
  if (macKayit.size > 20000) for (const [k, l] of macKayit) if (!l.some(h => simdi - h.t <= 3 * SAAT)) macKayit.delete(k);
  const mac = { id: ++macSay, t: simdi, tur: s.tur, uidler: new Set(uidJeton.keys()), tuketen: new Set(), kazanan: new Map(), cozuldu: false };
  if (s.tur === 'ozel') { ozelMaclar.push(mac); if (ozelMaclar.length > 5000) ozelMaclar = ozelMaclar.slice(-4000); }
  for (const [uid, j] of uidJeton) macKayit.set(j, [...(macKayit.get(j) || []), { t: simdi, uid, tur: s.tur, mac }].slice(-5));
  istat.macHak += uidJeton.size; return uidJeton.size;
}
/** Hak tüket: jetona bağlı uid'in 3 sa içindeki en eski hakkı. → hak { tur, mac } | null */
function macTuket(j, uid, simdi = Date.now()) {
  if (typeof j !== 'string' || !j) return null; const l = macKayit.get(j); if (!l) return null;
  const gecerli = l.filter(h => simdi - h.t <= 3 * SAAT); const i = gecerli.findIndex(h => h.uid === uid);
  if (i < 0) { if (gecerli.length !== l.length) { if (gecerli.length) macKayit.set(j, gecerli); else macKayit.delete(j); } return null; }
  const h = gecerli.splice(i, 1)[0]; if (gecerli.length) macKayit.set(j, gecerli); else macKayit.delete(j);
  return h;
}
/** Hızlı arama kuyruğundan iptal/kopma ile çıkış (server.js): kuyrukta ≥ gizliKuyrukSn beklemiş bağlı jeton → gizli rakip maçı adayı. EP 2026-12-07: gizli bot rakip gerçek oyuncu sayılır. */
function gizliKuyruk(j, sureMs, simdi = Date.now()) {
  if (typeof j !== 'string' || !j || sureMs < AYAR.gizliKuyrukSn * 1000) return false; const b = jetonUid.get(j); if (!b) { istat.gizliBagsiz++; return false; }
  /* temizlik: geçerlilik son kullanıma (son) bağlı; tarama her 500 eklemede bir; kesin üst sınır 50000 (Map ekleme sırası = en eski önce) */
  if (gizliKayit.size > 20000 && istat.gizliKayit % 500 === 0) for (const [k, x] of gizliKayit) if (simdi - x.son > 3 * SAAT) gizliKayit.delete(k);
  gizliKayit.delete(j); while (gizliKayit.size >= 50000) gizliKayit.delete(gizliKayit.keys().next().value);
  gizliKayit.set(j, { uid: b.uid, t: simdi, son: simdi, n: 0 }); istat.gizliKayit++; return true;
}
/** Gizli maç hakkı: aynı uid, kuyruk çıkışından ≤ 3 sa; her kullanım bir öncekinden (ilkinde kuyruk çıkışından) ≥ beklemeSn (maç süresi) sonra;
 *  bir arama en çok gizliMac maç (0 = sınırsız; ilk maç + rövanşlar). EP 2026-12-08: gizli bot rakip HER ZAMAN gerçek insan gibi sayılır: gizliGun/gizliMac 0 (sınırsız), yalnız acil ayar.
 *  Kayıt son kullanımdan 3 sa geçerli (uzun rövanş zinciri kesilmez). */
function gizliTuket(j, uid, simdi = Date.now()) {
  const g = typeof j === 'string' ? gizliKayit.get(j) : null; if (!g || g.uid !== uid || simdi - g.son > 3 * SAAT || simdi - g.son < AYAR.beklemeSn * 1000) return false;
  g.n++; g.son = simdi; if (g.n > istat.gizliZincirMax) istat.gizliZincirMax = g.n; if (AYAR.gizliMac > 0 && g.n >= AYAR.gizliMac) gizliKayit.delete(j); return true;
}
const macSuruyor = j => typeof j === 'string' && aktif.has(j);

/** Genel tanka girecek puan (filtreler). Yan etkileri (sayaçlar) yalnız giren kısım için. */
function genelePuan(t, u, ip, puan, bagli, simdi) {
  const guvenli = bagli || (u.ilk && simdi - u.ilk >= AYAR.guvenSaat * SAAT && (u.dm || 0) >= AYAR.guvenMac);   /* anonim: 48 sa VE ≥ 3 doğrulanmış maç */
  if (!guvenli) { istat.guvensiz++; return 0; }
  let n = Math.min(puan, Math.max(0, AYAR.hesapGun - u.gp)); if (n < puan) istat.hesapTavan++;
  const gun = new Date(simdi).toISOString().slice(0, 10), hf = cuzdan.isoHafta(simdi);
  if (ipSay.size > 50000) for (const k of ipSay.keys()) if (!k.endsWith('|' + gun) && !k.endsWith('#' + hf)) ipSay.delete(k);
  const ik = ip + '|' + gun, ipn = ipSay.get(ik) || 0, ipk = Math.min(n, Math.max(0, AYAR.ipGun - ipn)); if (ipk < n) istat.ipTavan++; n = ipk;
  const hk = ip + '#' + hf, iph = ipSay.get(hk) || 0, iphk = Math.min(n, Math.max(0, AYAR.ipHafta - iph)); if (iphk < n) istat.ipTavan++; n = iphk;
  /* saatlik adil pay: hesap başına saatlik genel sınırın en çok saatlikHesapPay'i (küresel ilk-gelen yok: bir hesap kotayı tüketip diğerlerini kesemez) */
  const saat = new Date(simdi).toISOString().slice(0, 13); if (t.saat !== saat) { if (t.saat && t.saatArtis > 0) saatGecmis = [...saatGecmis, { saat: t.saat, n: t.saatArtis }].slice(-72); t.saat = saat; t.saatArtis = 0; } if (u.hs !== saat) { u.hs = saat; u.hn = 0; }
  const sinir = Math.max(1, Math.floor(t.T / AYAR.hedefCarpan * AYAR.saatlikRiyi)), pay = Math.max(1, Math.floor(sinir * AYAR.saatlikHesapPay));
  const sk = Math.min(n, Math.max(0, pay - u.hn)); if (sk < n) istat.saatlikPay++; n = sk;
  if (n > 0 && t.saatArtis + n > sinir) { if (t.anomaliSaat !== saat) { t.anomaliSaat = saat; console.log(`[birlikte] ANOMALİ: ${saat} saatinde genel artış ${sinir} üstünde (engellenmez; izleme)`); } istat.anomali++; }
  if (n > 0) { u.gp += n; u.hn += n; ipSay.set(ik, ipn + n); ipSay.set(hk, iph + n); t.saatArtis += n; t.fark += n; }
  return n;
}

const ESIK_TABLO = ESIKLER.map(e => ({ puan: e.puan, ...(e.kutu ? { kutu: e.kutu, kutuMiktar: e.kutuMiktar || 1 } : {}), ...(e.gem ? { gem: e.gem } : {}), ...(e.kostum ? { kostum: true, yedekKutu: e.yedekKutu || 'buyuk' } : {}), ...(e.yasGun ? { yasGun: e.yasGun } : {}), ...(e.bagliHesap && AYAR.kostumBagliHesap ? { bagliHesap: true } : {}) }));
const gunAnah = t => new Date(t).toISOString().slice(0, 10);
const offlineKalan = (u, simdi) => Math.max(0, AYAR.offlineGun - (u.gun === gunAnah(simdi) ? u.og : 0));
function durumYanit(u, simdi, bagli) {
  const kt = u.t[tk.id] || { p: 0, m: 0 }, sc = sonCagriTank(simdi);
  const scK = sonCagriKayit(u, sc);
  return { tankId: tk.id, hedef: tk.T, toplam: toplam(tk, simdi), kostum: tk.kostum, acilis: tk.acilis, botGunluk: Math.round(tk.T / AYAR.botGun * 10) / 10,
    kisisel: kt.p, mac: kt.m, offlineKalan: offlineKalan(u, simdi), esikler: ESIK_TABLO,
    sonCagri: scK ? { tankId: sc.id, kostum: sc.kostum, kisisel: scK.p, alinan: scK.al, bitis: sc.dolma + AYAR.sonCagriGun * GUN } : null, sonCagriBitis: scK ? sc.dolma + AYAR.sonCagriGun * GUN : 0,
    bekleyenTanklar: bekleyenler(simdi).map(o => { const k = u.t[o.id] || { p: 0, al: [] }; return { tankId: o.id, kostum: o.kostum, hedef: o.T, dolma: o.dolma, odulBitis: o.dolma + AYAR.odulGun * GUN, kisisel: k.p, alinan: k.al }; }),
    isaret: u.rz.slice(-20), bagli: !!bagli, hesapGun: u.ilk ? Math.floor((simdi - u.ilk) / GUN) : 0, t: simdi };
}

/** Yapımcı özeti: açık tankın gerçek (botsuz, genel filtrelerden geçmiş) katkısı ile bot dolumu ayrı; son saat ve saatlik geçmiş; dolan tankların gerçek payı; sayaçlar. */
function yapimciOzet(simdi) {
  const yuz = (a, b) => b > 0 ? Math.round(a / b * 1000) / 10 : 0;
  let tank = null;
  if (tk) {
    const g = gercek(tk), b = botAnlik(tk, simdi), top = toplam(tk, simdi), bEt = Math.max(0, top - g);
    tank = { id: tk.id, hedef: tk.T, kostum: tk.kostum, acilis: new Date(tk.acilis).toISOString(), gun: Math.round((simdi - tk.acilis) / GUN * 100) / 100,
      gercek: g, bot: bEt, botHam: b, toplam: top, yuzde: yuz(top, tk.T), gercekPay: yuz(g, top), gercekHedefPay: yuz(g, tk.T),
      sonSaat: tk.saat === new Date(simdi).toISOString().slice(0, 13) ? tk.saatArtis : 0, saatlikSinir: Math.max(1, Math.floor(tk.T / AYAR.hedefCarpan * AYAR.saatlikRiyi)) };
  }
  const I = istat, son24 = saatGecmis.filter(h => simdi - Date.parse(h.saat + ':00:00Z') <= 24 * SAAT).reduce((x, h) => x + h.n, 0) + (tank ? tank.sonSaat : 0);
  return { v: 1, ok: true, t: new Date(simdi).toISOString(), tank, son24Saat: son24, saatlik: saatGecmis.slice(-48),
    oncekiTanklar: gn && Array.isArray(gn.son) ? gn.son.filter(x => !tk || x.id !== tk.id).map(x => ({ id: x.id, hedef: x.T, kostum: x.kostum, gercek: x.gercek, gercekPay: x.gercek != null ? yuz(x.gercek, x.T) : null, acilis: x.acilis ? new Date(x.acilis).toISOString() : null, dolma: x.dolma ? new Date(x.dolma).toISOString() : null })) : [],
    bellekteOyuncu: oyuncu.size,
    sayac: { katki: I.katki, dogrulanmis: I.dogrulanmis, cevrimici: I.cevrimici, ozel: I.ozel, gizli: I.gizli, gizliGalibiyet: I.gizliGalibiyet, gizliGalibiyetPay: yuz(I.gizliGalibiyet, I.gizli), gizliZincirMax: I.gizliZincirMax, rovans: I.rovans, sahteCevrimici: I.sahteCevrimici, tavan: I.tavan,
      guvensiz: I.guvensiz, hesapTavan: I.hesapTavan, ipTavan: I.ipTavan, saatlikPay: I.saatlikPay, odul: I.odul, gem: I.gem, kostum: I.kostum, esikGecen: I.esikGecen, tankDoldu: I.tankDoldu },
    not: 'gercek = genel tanka giren botsuz katkı (güven, hesap/IP tavanı ve saatlik pay filtrelerinden sonra). Sayaçlar ve saatlik geçmiş sunucu yeniden başlayınca sıfırlanır; gercek kalıcıdır (Firestore).' };
}
function kur(app, secenek = {}) {
  const saat = secenek.simdi || (() => Date.now());
  app.use('/g/birlikte', express.json({ limit: '4kb' }));
  const yanit = (res, kod, o) => res.status(kod).json({ v: 1, ...o });
  async function ortak(req, res, ad, uidDk) {
    res.set('Cache-Control', 'no-store'); const d = req.body || {};
    if (process.env.BIRLIKTE_KAPALI === '1') { yanit(res, 503, { ok: false, durum: 'kapali' }); return null; }
    if (kapaniyor) { istat.kapaniyor++; yanit(res, 503, { ok: false, durum: 'kapaniyor' }); return null; }
    if (d.v !== 1) { yanit(res, 400, { ok: false, durum: 'surum', destek: [1] }); return null; }
    if (!process.env.FIREBASE_SERVIS_JSON && !sahte()) { yanit(res, 503, { ok: false, durum: 'dogrulayici_yok' }); return null; }
    if (hizAsildi(req.ip || '', AYAR.ipDk, 'birlikte-ip')) { yanit(res, 429, { ok: false, durum: 'hiz' }); return null; }
    let k; try { k = await cuzdan.kimlikDogrulaAyrinti(d.kimlik); } catch (e) { yanit(res, 401, { ok: false, durum: 'kimlik' }); return null; }
    const sil = silinen.get(k.uid); if (sil && Date.now() - sil < 2 * SAAT) { istat.silinen++; yanit(res, 401, { ok: false, durum: 'kimlik' }); return null; }
    if (hizAsildi(k.uid, uidDk, 'birlikte-' + ad)) { yanit(res, 429, { ok: false, durum: 'hiz' }); return null; }
    return { d, uid: k.uid, saglayici: k.saglayici || '', bagli: k.bagli === true || (k.bagli === undefined && !!k.saglayici && k.saglayici !== 'anonymous') };
  }
  app.post('/g/birlikte', async (req, res) => {
    const o = await ortak(req, res, 'oku', AYAR.okuDk); if (!o) return; istat.durum++;
    try { const simdi = saat(); await genelAl(simdi); await bonusCoz(simdi); const u = await oyAl(o.uid); await hazirla(o.uid, u, simdi); yanit(res, 200, { ok: true, ...durumYanit(u, simdi, o.bagli) }); }
    catch (e) { console.log('[birlikte] durum hata', e.message); yanit(res, 502, { ok: false, durum: 'hata' }); }
  });
  /* Yapımcı özeti (yalnız YAPIMCI_ANAHTAR ile; oyuncu verisi yok, yalnız toplamlar). Anahtar yoksa/yanlışsa 404: uç var olduğu bile belli olmaz. */
  app.get('/g/birlikte/yapimci', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (hizAsildi(req.ip || '', 30, 'birlikte-yapimci')) return res.status(429).end();   /* önce: yanlış denemeler de sayılır (tahmin yavaşlar) */
    const a = process.env.YAPIMCI_ANAHTAR || '', h = req.get('x-yapimci-anahtar'), q = typeof h === 'string' && h ? h : typeof req.query.anahtar === 'string' ? req.query.anahtar : '';
    const ozet = x => crypto.createHash('sha256').update(String(x), 'utf8').digest();   /* özet üzerinde sabit süreli karşılaştırma: uzunluk sızmaz, hata yolu yok */
    if (a.length < 16 || !q || !crypto.timingSafeEqual(ozet(q), ozet(a))) return res.status(404).end();
    try { const simdi = saat(); await genelAl(simdi); res.json(yapimciOzet(simdi)); }
    catch (e) { console.log('[birlikte] yapımcı özeti hata', e.message); res.status(502).json({ v: 1, ok: false }); }
  });
  /* sinyal jetonu → uid (maç doğrulaması bitişte iki farklı bağlı uid ister) */
  app.post('/g/birlikte/bagla', async (req, res) => {
    const o = await ortak(req, res, 'bagla', AYAR.okuDk); if (!o) return;
    const j = o.d.sig; if (typeof j !== 'string' || !JETON_RE.test(j) || (secenek.jetonVar && !secenek.jetonVar(j))) { istat.baglaRet++; return yanit(res, 400, { ok: false, durum: 'gecersiz' }); }
    const r = jetonBagla(j, o.uid, saat()); if (r === 'baglandi') istat.bagla++; else if (r !== 'zaten') istat.baglaRet++;
    yanit(res, 200, { ok: r === 'baglandi' || r === 'zaten', durum: r });
  });
  app.post('/g/birlikte/katki', async (req, res) => {
    const o = await ortak(req, res, 'katki', AYAR.katkiDk); if (!o) return; const { d, uid } = o;
    const mid = typeof d.mid === 'string' && /^[A-Za-z0-9_-]{8,40}$/.test(d.mid) ? d.mid : ''; if (!mid) return yanit(res, 400, { ok: false, durum: 'gecersiz' });
    const iddia = d.tur === 'cevrimici' || d.tur === 'ozel' || d.tur === 'gizli' ? d.tur : 'offline';
    try {
      const simdi = saat(); await genelAl(simdi); const u = await oyAl(uid); await hazirla(uid, u, simdi);
      /* buradan yanıta kadar await yok: katkı kabul anındaki açık tanka */
      const t = tk, kt = u.t[t.id], sc = sonCagriTank(simdi), kp = sonCagriKayit(u, sc); if (!kt) throw new Error('tank kaydi yok');
      const kisa = () => ({ tankId: t.id, kisisel: kt.p, toplam: toplam(t, simdi), hedef: t.T, offlineKalan: offlineKalan(u, simdi) });
      if (u.mids.includes(mid)) return yanit(res, 200, { ok: true, durum: 'zaten', ...kisa() });   /* istemci yeniden denedi */
      if (u.son && simdi - u.son < AYAR.aralikSn * 1000) { istat.erken++; return yanit(res, 200, { ok: false, durum: 'erken', ...kisa() }); }
      const gun = gunAnah(simdi); if (u.gun !== gun) { u.gun = gun; u.og = 0; u.gp = 0; u.dg = 0; u.gz = 0; }
      if (!u.dg) u.dg = 0;
      const dKalan = AYAR.dogrulanmisGun > 0 ? AYAR.dogrulanmisGun - u.dg : Infinity;
      /* doğrulanmış günlük tavan doluysa hak tüketilmez (yarın da geçerli değil: 3 sa); maç çevrimdışı olarak değerlendirilmez, 'tavan' */
      if (iddia !== 'offline' && dKalan <= 0 && macKayit.has(d.sig)) { istat.dogrulanmisTavan++; return yanit(res, 200, { ok: false, durum: 'tavan', ...kisa() }); }
      if (iddia === 'gizli' && macSuruyor(d.sig)) { istat.macBekle++; return yanit(res, 200, { ok: false, durum: 'erken', sn: AYAR.macBekleSn, ...kisa() }); }   /* gizli kayıt harcanmadan: oyuncu şimdi başka bir çevrimiçi maçta */
      const hak = iddia === 'gizli' ? null : macTuket(d.sig, uid, simdi); let dogru = hak ? hak.tur : '';
      if (iddia === 'gizli') { if (AYAR.gizliGun > 0 && (u.gz || 0) >= AYAR.gizliGun) istat.gizliTavan++; else if (gizliTuket(d.sig, uid, simdi)) dogru = 'gizli'; }   /* gizli rakip: çevrimiçi +1, ayrı günlük tavan; doğrulanamazsa çevrimdışı */
      if (!hak && iddia !== 'offline' && macSuruyor(d.sig)) { istat.macBekle++; return yanit(res, 200, { ok: false, durum: 'erken', sn: AYAR.macBekleSn, ...kisa() }); }   /* maç bitmedi: hak bitişte doğar */
      if (!dogru && iddia !== 'offline') istat.sahteCevrimici++;
      if (!dogru && u.og >= AYAR.offlineGun) { istat.tavan++; return yanit(res, 200, { ok: false, durum: 'tavan', ...kisa() }); }
      const P = AYAR.puan, ozelBonus = dogru === 'ozel' && d.kazandi === true;   /* özel oda galibiyeti sonra çözülür (bonusCoz) */
      let puan = P.mac + (d.kazandi === true && !ozelBonus ? P.galibiyet : 0) + (dogru ? P.cevrimici : 0); if (dogru === 'ozel') puan = puan * (P.ozelCarpan ?? 1) + (P.ozelEk || 0);
      if (!dogru) { puan = Math.min(puan, AYAR.offlineGun - u.og); u.og += puan; }
      else if (dogru === 'gizli') { if (d.kazandi === true) istat.gizliGalibiyet++; if (AYAR.gizliGun > 0) puan = Math.min(puan, AYAR.gizliGun - (u.gz || 0)); u.gz = (u.gz || 0) + puan; }   /* gizli maç güven sayacına (dm) girmez */
      else { puan = Math.min(puan, dKalan); u.dg += puan; u.dm = (u.dm || 0) + 1; }
      if (hak && hak.mac.tur === 'ozel') { hak.mac.tuketen.add(uid); if (ozelBonus) hak.mac.kazanan.set(uid, { tankId: t.id, ip: req.ip || '', bagli: o.bagli }); }
      if (!u.ilk) u.ilk = simdi;
      const giren = genelePuan(t, u, req.ip || '', puan, o.bagli, simdi);
      const once = kt.p; kt.p += puan; kt.m++; if (kp) kp.p += puan;
      if (istat.esikGecen.tankId !== t.id) istat.esikGecen = { tankId: t.id, 10: 0, 40: 0, 80: 0, 150: 0 };
      for (const e of ESIK_PUAN) if (once < e && kt.p >= e) { istat.esikGecen[e] = (istat.esikGecen[e] || 0) + 1; console.log(`[birlikte] tank_katki_esik ${t.id} ${e} ${uid.slice(0, 8)}`); }
      u.son = simdi; u.mids = [...u.mids, mid].slice(-30); kirli.add(uid); istat.katki++; if (dogru) { istat.dogrulanmis++; istat[dogru]++; }
      let doldu;
      if (toplam(t, simdi) >= t.T) { await genelAl(simdi); if (tk.id !== t.id) doldu = t.id; }
      yanit(res, 200, { ok: true, durum: 'sayildi', puan, dogrulandi: !!dogru, tur: dogru || 'offline', ...kisa(), toplam: doldu ? t.T : toplam(t, simdi),
        ...(kp ? { sonCagri: { tankId: sc.id, kisisel: kp.p } } : {}), ...(giren < puan ? { genel: giren } : {}), ...(doldu ? { doldu } : {}), ...(ozelBonus ? { galibiyetBekliyor: true } : {}) });
      if (hak && hak.mac.tur === 'ozel') await bonusCoz(simdi);
    } catch (e) { console.log('[birlikte] katki hata', e.message); yanit(res, 502, { ok: false, durum: 'hata' }); }
  });
  app.post('/g/birlikte/odul', async (req, res) => {
    const o = await ortak(req, res, 'odul', AYAR.odulDk); if (!o) return; const { d, uid } = o;
    const tankId = Number.isInteger(d.tankId) && d.tankId > 0 ? d.tankId : 0, E = ESIKLER.find(e => e.puan === Number(d.esik));
    if (!tankId || !E || typeof d.esik === 'object') return yanit(res, 400, { ok: false, durum: 'gecersiz' });
    try {
      const simdi = saat(); await genelAl(simdi); const u = await oyAl(uid);
      if (tankId >= tk.id) return yanit(res, 200, { ok: false, durum: 'tank_acik' });
      const tank = bekleyenler(simdi).find(x => x.id === tankId); if (!tank) return yanit(res, 200, { ok: false, durum: 'tank_gecti' });
      const kt = await tAl(uid, u, tankId);
      if (kt.p < E.puan) return yanit(res, 200, { ok: false, durum: 'esik_yok', kisisel: kt.p, esik: E.puan });
      if (E.kostum && E.bagliHesap && AYAR.kostumBagliHesap && !o.bagli && !kt.al.includes(E.puan)) { istat.bagliHesap++; return yanit(res, 200, { ok: false, durum: 'bagli_hesap' }); }
      let yasGun = 0; const yasOk = c => { const t0 = Math.min(u.ilk || simdi, c.kt0 || simdi); yasGun = Math.floor((simdi - t0) / GUN); return simdi - t0 >= E.yasGun * GUN; };
      const r = await cuzdan.sunucuOdul(uid, `bt${tankId}_${E.puan}`, 'tank', `bt${tankId}:${E.puan}`, { gem: E.gem || 0, ogeSec: E.kostum ? (sahip => sahip.includes(tank.kostum) ? '' : tank.kostum) : null, kosul: E.yasGun ? yasOk : null });
      if (r.durum === 'kosul') { istat.hesapYeni++; return yanit(res, 200, { ok: false, durum: 'hesap_yeni', gerekGun: E.yasGun, hesapGun: yasGun }); }
      /* 'zaten': kutu yalnız ödül yakın zamanda verildiyse (kaybolan yanıtı kurtarmak için); eski ödülde kutu alanı yok (başka cihazda yeniden kutu açılmasın) */
      const kutuDon = r.durum !== 'zaten' || (r.t > 0 && Date.now() - r.t <= AYAR.zatenKutuDk * 60000);
      const kutu = !kutuDon ? '' : E.kutu || (E.kostum && !r.oge ? (E.yedekKutu || 'buyuk') : ''), kutuMiktar = kutu ? (E.kutu ? E.kutuMiktar || 1 : 1) : 0;
      const rzYeni = r.oge && !u.rz.includes(tankId); if (rzYeni) u.rz = [...u.rz, tankId].slice(-60);
      if (!kt.al.includes(E.puan)) kt.al = [...kt.al, E.puan];
      await topluYaz([{ yol: `tank_oy/${uid}_${tankId}`, veri: { p: kt.p, m: kt.m, al: kt.al }, isaret: ['a_' + E.puan], str: { uid } }, ...(rzYeni ? [{ yol: 'tank_oy/' + uid, veri: oyVeri(u), str: { uid } }] : [])]); istat.yazim++;
      if (r.durum === 'verildi') {
        istat.odul[E.puan] = (istat.odul[E.puan] || 0) + 1; istat.gem += r.gem || 0;
        if (E.kostum) { if (r.oge) { istat.kostum++; console.log(`[birlikte] tank_kostum ${tankId} ${r.oge} ${uid.slice(0, 8)}`); } else istat.kostumYedek++; }
      }
      console.log(`[birlikte] ödül${r.durum === 'zaten' ? ' (zaten)' : ''} tank ${tankId} eşik ${E.puan} ${uid.slice(0, 8)}${r.gem ? ' +' + r.gem + ' gem' : ''}${r.oge ? ' +' + r.oge : ''}${kutu ? ' +kutu ' + kutu : ''}`);
      yanit(res, 200, { ok: true, durum: r.durum, tankId, esik: E.puan, gem: r.gem || 0, ...(kutu ? { kutu, kutuMiktar } : {}), ...(r.oge ? { kostum: r.oge, isaret: 'tank' } : {}), ...(r.cuzdanGem !== undefined ? { cuzdanGem: r.cuzdanGem } : {}) });
    } catch (e) { console.log('[birlikte] odul hata', e.message); yanit(res, 502, { ok: false, durum: 'hata' }); }
  });
  if (!secenek.zamanlayiciYok) {
    setInterval(() => { bonusCoz(Date.now()).then(() => bosalt()).then(() => tazele()).catch(() => {}); }, AYAR.yazDk * 60000).unref?.();
    process.once('SIGTERM', () => kapat().finally(() => process.exit(0)));   /* Render kapatırken: önce uçlar 503, sonra son katkılar yazılır */
  }
  return { istat, macBasla, macBitir, macAyril, macYenile, jetonBagla, gizliKuyruk };
}
/** Özel oda galibiyet çözümü: maçın tüm uid'leri bildirdiyse ya da galibiyetBekleDk dolduysa; iddia edenler oyuncuların yarısını aşmıyorsa hepsine +galibiyet × ozelCarpan (2v2: takım arkadaşları), aşıyorsa kimseye. */
async function bonusCoz(simdi) {
  if (!ozelMaclar.length) return;
  const hazir = ozelMaclar.filter(m => !m.cozuldu && (m.tuketen.size >= m.uidler.size || simdi - m.t >= AYAR.galibiyetBekleDk * 60000));
  if (!hazir.length) return;
  for (const m of hazir) m.cozuldu = true; ozelMaclar = ozelMaclar.filter(m => !m.cozuldu);
  for (const m of hazir) {
    if (m.kazanan.size * 2 > m.uidler.size) { istat.galibiyetCakisma++; console.log(`[birlikte] galibiyet çakışması: özel maç ${m.id} (${m.uidler.size} oyuncudan ${m.kazanan.size} kişi kazandım dedi) → bonus yok`); continue; }
    for (const [uid, k] of m.kazanan) { try { await bonusVer(uid, k, simdi); } catch (e) { console.log('[birlikte] bonus hata', e.message); } }
  }
}
async function bonusVer(uid, k, simdi) {
  if (silinen.has(uid)) return;
  const u = await oyAl(uid), kt = await tAl(uid, u, k.tankId), gun = gunAnah(simdi);
  if (u.gun !== gun) { u.gun = gun; u.og = 0; u.gp = 0; u.dg = 0; u.gz = 0; }
  let n = AYAR.puan.galibiyet * (AYAR.puan.ozelCarpan ?? 1); if (AYAR.dogrulanmisGun > 0) n = Math.min(n, Math.max(0, AYAR.dogrulanmisGun - (u.dg || 0)));
  if (n <= 0) return;
  kt.p += n; u.dg = (u.dg || 0) + n;
  const sc = sonCagriTank(simdi), kp = sonCagriKayit(u, sc); if (tk && k.tankId === tk.id && kp) kp.p += n;
  if (tk && k.tankId === tk.id) genelePuan(tk, u, k.ip, n, k.bagli, simdi);
  kirli.add(uid); istat.galibiyetBonus++;
}
/** Kapanış: yeni istekleri 503 ile reddeder (istemci kuyrukta tutar), sürmekte olanlar için kısa bekler, kirlileri yazar (en çok 8 sn). */
async function kapat() {
  kapaniyor = true;
  await new Promise(r => setTimeout(r, 300));
  await Promise.race([bosalt().then(() => kirli.size || (tk && tk.fark) || eskiFark.size ? bosalt() : 0), new Promise(r => setTimeout(r, 8000))]);
}
/** Hesap silme (g_hesap.js; silmeden önce ve sonra): bellek kaydı ve bekleyen yazımı düşer; uid ~2 saat reddedilir (araya giren istek belgeyi geri yaratmasın). */
function unut(uid, simdi = Date.now()) {
  oyuncu.delete(uid); kirli.delete(uid); silinen.set(uid, simdi);
  if (silinen.size > 5000) for (const [k, t] of silinen) if (simdi - t > 2 * SAAT) silinen.delete(k);
}
/** Test: bellek durumunu sıfırla (süreç içi testler). */
function _sifirla() { tk = null; gn = null; yukleniyor = null; kapaniyor = false; eskiFark.clear(); oyuncu.clear(); kirli.clear(); macKayit.clear(); jetonUid.clear(); aktif.clear(); ozelMaclar = []; bellek.clear(); ipSay.clear(); silinen.clear(); Object.assign(istat, yeniIstat()); }
module.exports = { kur, kapat, unut, bosalt, tazele, botAnlik, dolmaAni, sonrakiHedef, hedefT, kostumSec, jetonBagla, macBasla, macBitir, macAyril, macYenile, macTuket, gizliKuyruk, gizliTuket, macSuruyor, bonusCoz, AYAR, VERI, ESIKLER, istat, _sifirla, _tank: () => tk, _genel: () => gn, _oyuncu: oyuncu, _kirli: kirli };
