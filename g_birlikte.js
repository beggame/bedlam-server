// ============================================================================
// BEDLAM Godot — HEP BİRLİKTE: "Büyük Tank" (tüm oyuncuların süresiz ortak asit tankı). server.js: require('./g_birlikte').kur(app)
// Şartname: godot/BUYUK-TANK-PLAN.md; ekonomi gerekçesi godot/EKONOMI.md › HEP BİRLİKTE; sayılar birlikte.json.
//
// TANK: sıralı id (1, 2, ...), süresiz; dolunca aynı anda yeni tank açılır (açılış = önceki tankın dolma anı). Hedef T = hedefCarpan(60) × R_iyi.
//   Tank 1: R_iyi = birlikte.json tank.ilkRiyi (ya da BIRLIKTE_ILK_RIYI). Sonraki: R_iyi = 1,2 × önceki tankın ortalama günlük GERÇEK katkısı; T önceki T'nin
//   0,6–1,8 katı (en az minHedef). Kostüm tank açılışında belgeye SABİTLENİR (kostumSira'da henüz verilmemiş ilk kostüm; liste sonradan değişse de açık tank değişmez).
//   Toplam = gerçek (kişisel = genel) + bot. Bot her gün sabit T/30, saat saat eşit (T·saat/720, saat sınırında artar); son günlerde hızlanma YOK → gerçek 0 ise tank tam
//   30. günde dolar; gerçek katkı R_iyi ise ~20. günde.
// PUAN (katkı başına): maç 1 + galibiyet 1 + (sunucunun gördüğü çevrimiçi maç: gerçek rakip) 1; özel oda ×2.
//   KİŞİSEL = GENEL (EP 2026-12-15, "her puan genel tanka gidecek, katkıyı kaybetme"): kabul edilen her kişisel puan AYNEN genel tanka girer; hesap/IP/saatlik pay/güvenilir hesap
//   hesapları yalnız izleme sayacıdır (istat.guvensiz, hesapTavan, ipTavan, saatlikPay: "olurdu" sayımı; saatlik anomali günlüğü) ve hiçbir puanı düşürmez. Hileye karşı: aşağıdaki sınırlar.
//   DOĞRULAMA (güvenlik denetimi 2, 2026-12-06): istemci /g/sig 'ok' yanıtındaki sinyal jetonunu (sig) POST /g/birlikte/bagla ile Firebase uid'ine bağlar
//   (ilk bağlama kalıcı; başka uid bağlayamaz; server.js jetonVar ile canlı jeton mu bakar). server.js maç başında macBasla(oda, jetonlar, tur), maç bitince
//   macBitir(oda) çağırır: özel oda = kurucunun kilit 1 → 0 geçişi (ya da oda tek kişiye düştü / kurucu çıktı), hızlı arama ve dereceli = odadan ilk ayrılış.
//   Maç ayrılan üye: macAyril (hak almaz). HAK YALNIZ: başlangıç→bitiş ≥ beklemeSn (60) VE odada bitişte en az iki FARKLI, bağlanmış uid varsa; her uid'e kendi
//   (ilk) jetonuyla bir hak (aynı uid'in iki soketi tek sayılır). Hak 3 sa içinde, yalnız bağlı uid tüketir; jeton başına en çok 5 hak birikir (rövanş zinciri).
//   Maç sürerken (jeton aktif, hak yok) gelen çevrimiçi/özel katkıya 'erken' + sn (istemci sonra yeniden dener). Hak yoksa maç DOĞRULANAMAZ: istemci
//   'cevrimici'/'ozel' dese de çevrimdışı sayılır (çevrimiçi +1 ve ×2 yok) ve çevrimdışı tavanına girer (istat.sahteCevrimici).
//   ÇEVRİMDIŞI GÜNLÜK SINIR (kişisel ve genel AYNI sınır, gizli fark yok): doğrulanamayan puan günde anonim hesapta en çok offlineGun (60), bağlı hesapta offlineGunBagli (120);
//   Play Integrity (g_butunluk.js) bu uid'i 'şüpheli' bulduysa sınırın yarısı (puan yine sayılır). Gün = maçın BİTİŞ günü (UTC; istemci `bitis` gönderir): dünden kalan kuyruk dünün
//   sınırına yazılır; son 8 gün u.ogg haritasında tutulur (eski u.gun/u.og kaydı yüklenirken geriye uyumlu taşınır). Doğrulanmış puan günde en çok dogrulanmisGun (0 = tavansız; EP kararı).
//   MAÇ ZAMANI KONTROLÜ: istemci her katkıda `bitis` (maç bitişi, unix SANİYE) ve `sure` (maç süresi sn) gönderir. bitis ≤ şimdi+60 sn ve ≥ şimdi−7 gün (hesabın İLK katkısından sonraki ilkGeriSaat (48) saat boyunca yalnız son 48 saat: toplu geriye doldurma yok); oyuncunun son kabul edilen
//   150 katkısının bitis değerlerinden (u.bitisler) birine 25 sn'den yakınsa 'zaman' (ok:false; istemci düşürür, yeniden denemez). `bitis` yoksa (eski istemci) eski aralık kuralı: iki katkı arası ≥ aralikSn (20),
//   'erken' yanıtına sn eklenir. mid hatırlama sınırı 150 (istemci kuyruğu 100).
//   ÖZEL ODA GALİBİYETİ: +galibiyet (×2) maç başına yalnız TEK uid'e; katkıda hemen verilmez (galibiyetBekliyor). Maçın tüm uid'leri bildirince ya da
//   galibiyetBekleDk (30) dolunca çözülür: "kazandım" diyenlerin sayısı maçtaki oyuncuların yarısını aşmıyorsa hepsine (2v2'de takım arkadaşları), aşıyorsa hiçbirine (1v1'de ikisi de derse; istat.galibiyetCakisma).
//   RAKİP KATKISI: gizli maç kabul edilince rakibin puanı (maç 1 + oyuncu kazanmadıysa galibiyet 1 + çevrimiçi 1) genel tanka eklenir (kişisele değil; günlük en çok oyuncunun kendi çevrimdışı sınırı kadar; istat.gizliRakipKatki);
//   gerçek maçta diğer insanların tahmini puanı yalnız yanıtta bildirilir (rakipler:[{ n, k }]; 1v1'de sonuç tersi). k = maç+uid'den tuzlu kısa özet; akış kaydı aynı k'yı taşır (istemci ikinci kez göstermez).
//   Katkı sunucunun KABUL ANINDAKİ açık tanka sayılır. Kayıp puan geri yükleme: açılışta tank belgesinde `gy` yoksa tank_oy/<uid>_<id> toplamı (Σp) gerçek'ten büyükse taban Σp olur (bir kez; yapımcı özetinde geriYukleme).
// UZATMA (EP 2026-12-26): tank dolunca uzatmaGun (3) gün AÇIK KALIR; katkı onun kişisel sayacına yazılır, ödülleri hemen alınabilir (bekleyenTanklar'da da var). Süre bitince sıradaki tank açılır (açılış = dolma + uzatma).
//   Ayrı durum alanı yok: tank/genel.son[0].id === acik ise uzatmadayız. Bot akışı durur, genel sayaç artmaz (sonraki hedef dolma anındaki gerçek katkıdan).
// SON ÇAĞRI: YALNIZ uzatmasız kapanan tank (tank 1; açılış = dolma): sonCagriGun (3) gün katkı hem açık tanka hem önceki tankın kişisel sayacına yazılır.
// ÖDÜL (tank dolunca, kişisel katkı o tanka; eşik başına bir kez; dolmadan sonra odulGun (14) gün; aynı anda en çok bekleyenEnCok (2) dolmuş tank):
//   10 → büyük kutu (istemci verir); 40 → +5 gem (sunucu cüzdanı; hesap ≥ 7 gün); 80 → +1 büyük kutu; 150 → tankın kostümü (sunucu cüzdanı sahip[], kalıcı) +
//   "tank" işareti (tank_oy/<uid>.rz); şart hesap ≥ 14 gün ve kostumBagliHesap açıkken anonim olmayan giriş. Kostüme zaten sahipse yedek büyük kutu.
//   Hesap yaşı = min(ilk Büyük Tank katkısı, cüzdan kt0). Yaş/bağlı hesap şartı tutmazsa HİÇBİR ŞEY yazılmaz; süre içinde yeniden denenebilir.
//   Hepsi g_cuzdan.sunucuOdul ile: odul/<uid>_bt<id>_<esik> tek sefer (bellek kaybolsa / iki örnek olsa bile çift vermez).
//
// Protokol v1 (gövde JSON; kimlik = Firebase ID jetonu):
//   POST /g/birlikte        { v:1, kimlik, akisT? }
//     → { v:1, ok, akis:[{ t, n }] (diğer oyuncuların isimsiz genel katkıları; akisT (ms) sonrası, en çok 30, en yeni sonda; akisT yoksa son 2 dk), tankId, hedef, toplam, kostum, acilis, botGunluk, kisisel, mac, offlineKalan, esikler:[{ puan, kutu?, kutuMiktar?, gem?, kostum?, yedekKutu?, yasGun?, bagliHesap? }],
//         uzatmaGun, uzatma?: { bitis } (açık tank doldu, yenisi bu anda gelir), sonCagri: { tankId, kostum, kisisel, alinan[], bitis } | null, sonCagriBitis (ms; yoksa 0; uzatmada = uzatma.bitis, eski istemcide geri sayım bandı görünsün),
//         bekleyenTanklar: [{ tankId, kostum, hedef, dolma, odulBitis, kisisel, alinan[] }]  (dolmuş, ödülü hâlâ alınabilir; en yeni önce, en çok 2),
//         satista: [tank kostümü id'leri] (son çağrısı bitmiş, dükkânda YALNIZ gemle satılan; tank/genel.satis),
//         isaret: [kostümü kazanılan tank id'leri], bagli (anonim olmayan giriş), hesapGun, t }
//   POST /g/birlikte/bagla  { v:1, kimlik, sig }  → { ok, durum: 'baglandi'|'zaten' } | { ok:false, durum: 'baska'|'gecersiz' }
//   POST /g/birlikte/katki  { v:1, kimlik, mid, kazandi, tur?: 'offline'|'cevrimici'|'ozel'|'gizli', sig?, bitis? (unix sn), sure? (sn), akisT? }
//     → { ok, durum: 'sayildi'|'zaten'|'tavan'|'zaman' (bitis geçersiz/yakın: düşür)|'erken' (sn?: maç sürüyor ya da eski istemci aralığı, bu kadar sonra yeniden), puan?, dogrulandi?, tur? (sunucunun kabul ettiği), galibiyetBekliyor?, tankId, kisisel, toplam, hedef, offlineKalan,
//         sonCagri?: { tankId, kisisel }, doldu? (bu katkıdan sonra dolan tank id), akis:[{ t, n }], t (sunucu ms) }
//   POST /g/birlikte/katkilar { v:1, kimlik, katkilar:[{ mid, kazandi, tur?, sig?, bitis, sure }] (≤ 50), akisT? }  — her öğe /katki ile AYNI mantıkla sırayla; tek istek (tek hız sayımı)
//     → { ok:true, sonuclar:[{ mid, durum, puan?, dogrulandi?, tur?, sn?, doldu? }], tankId, kisisel, toplam, hedef, offlineKalan, sonCagri?, akis, t }  ('erken' dönen öğede işleme durur, kalanlar işlenmez; istemci sonra yeniden gönderir)
//   POST /g/birlikte/odul   { v:1, kimlik, tankId, esik: 10|40|80|150 }
//     → { ok, durum: 'verildi'|'zaten', tankId, esik, gem, kutu?, kutuMiktar?, kostum?, isaret?: 'tank', cuzdanGem? }   ('zaten'de kutu yalnız ödül ≤ zatenKutuDk (10) dk önce verildiyse)
//     | { ok:false, durum: 'esik_yok' (kisisel, esik) | 'tank_acik' | 'tank_gecti' | 'hesap_yeni' (gerekGun, hesapGun) | 'bagli_hesap' | 'gecersiz' }
//   Hatalar: 401 kimlik, 400 surum/gecersiz, 429 hiz, 502 hata, 503 kapali/kapaniyor/dogrulayici_yok (istemci katkıyı kuyrukta tutar).
//
// Kalıcılık (Firestore REST; iki örnek aynı depoyu paylaşsa da toplam kaybolmaz, tek tank dolar):
//   tank/genel        → veri { acik, son:[{ id, T, kostum, acilis, dolma, gercek }] (en yeni önce, ≤4), verilen:[kostüm] }
//   tank/<id>         → veri { id, T, kostum, acilis, R, durum, dolma?, gercek? } + g (gerçek katkı; increment dönüşümüyle artar; geri yüklemede bir kez doğrudan yazılır) + gy (geri yükleme yapıldı bayrağı)
//   tank_oy/<uid>     → veri { ilk, gun, ogg ({gün: çevrimdışı puan}, son 8 gün), gp, dg, dm, son, mids (≤ 150), bitisler (≤ 150), rz } + uid
//   tank_oy/<uid>_<id>→ veri { p, m, al } + ödül işaretleri a_<esik> (yalnız eklenir; veri yazımı updateMask ile ezmez) + uid
//   DOLMA ANI ATOMİK: sıra kuyruğunda önce bekleyen artışlar yazılır (transformResults → güncel g), sonra TEK commit: tank/genel (updateTime ön koşulu) +
//   eski tank (durum doldu) + yeni tank (exists:false). Ön koşul tutmazsa başka örnek doldurmuştur → yeniden yüklenir (istat.dolmaYaris).
//   Hesap silme: g_hesap.js tank_oy (uid alanı) ve odul belgelerini siler; unut() bellekten düşer, uid ~2 sa reddedilir.
//   Kirli kayıtlar BIRLIKTE_YAZ_DK'da bir toplu yazılır; katkısı olmayan oyuncuya belge yazılmaz. SAHTE_CUZDAN=1: bellek deposu (yalnız yerel).
// Yapımcı özeti: GET /g/birlikte/yapimci?anahtar=<YAPIMCI_ANAHTAR> (ya da X-Yapimci-Anahtar başlığı; ≥ 32 rastgele karakter önerilir) → gerçek (botsuz) katkı, bot payı, saatlik geçmiş, geriYukleme { yapildi, eklenen } (anahtar yok/yanlış → 404). EP 2026-12-08.
// SOSYAL PAKET 1 (Aşama A; EP 2026-12-15): akış öğesi { t, n, k?, id, ad?, tk? } (id = 12 hex opak; ad = katkı gövdesindeki oyuncu adı, filtreli; tk:1 = bağlı hesap, teşekkür edilebilir; bot dolumu akışa 2-4 parça {t,n,id,ad} olarak girer, tk YOK).
//   POST /g/birlikte/tesekkur { v:1, kimlik, id, ad? } → { ok, durum: 'gonderildi'|'zaten'|'kendin'|'giris'|'olmaz'|'tavan' } (hız aşımı 429 'hiz'). Günde en çok 10; teşekkür puan/ödül vermez.
//   Alıcıya: /g/sos bağlıysa canlı { t:'tesekkur', ad, dv } (g_arkadas köprüsü: secenek.sosGonder/sosBagli/sosEngelli), değilse tank_oy/<uid>.tsk [{ad,t,dv}] (≤10, 7 gün) ve sonraki POST /g/birlikte yanıtında tesekkurler:[{ad,t}] (bir kez). dv (120 sn, tek kullanım) bellekte; g_arkadas tdavet doğrulaması dvTuket ile.
//   Jenerik: tank dolunca tank/<id> belgesine jenerik { kostum:[ad…], diger:[ad…] } (≤200; kostum = kostüm eşiği ve üstü, p azalan; diger rastgele, ~60'a bot adıyla tamamlanır); bekleyenTanklar[].jenerik.
// Ortam: BIRLIKTE_FILTRE=1 (ACİL: eski genel filtreleri puan düşürür; varsayılan kapalı), BIRLIKTE_KAPALI=1 (uçlar 503), YAPIMCI_ANAHTAR (yapımcı özeti; yoksa uç kapalı), BIRLIKTE_ILK_RIYI, BIRLIKTE_ARALIK_SN (20; yalnız bitis göndermeyen eski istemci), BIRLIKTE_YAZ_DK (10), BIRLIKTE_KATKI_DK / BIRLIKTE_ODUL_DK / BIRLIKTE_OKU_DK (6 / 10 / 20), BIRLIKTE_IP_DK (120).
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
  puan: VERI.puan, offlineGun: KS.offlineGun ?? 60, offlineGunBagli: KS.offlineGunBagli ?? 120, dogrulanmisGun: KS.dogrulanmisGun ?? 0, aralikSn: Number(process.env.BIRLIKTE_ARALIK_SN ?? KS.aralikSn ?? 20), bitisYakinSn: KS.bitisYakinSn ?? 25, bitisGeriGun: KS.bitisGeriGun ?? 7, bitisIleriSn: KS.bitisIleriSn ?? 60, ilkGeriSaat: KS.ilkGeriSaat ?? 48, midSon: KS.midSon ?? 150, topluEnCok: KS.topluEnCok ?? 50, akisDk: KS.akisDk ?? 15, akisMax: KS.akisMax ?? 200, beklemeSn: KS.beklemeSn ?? 60, gizliGun: KS.gizliGun ?? 0, gizliKuyrukSn: KS.gizliKuyrukSn ?? 6, gizliMac: KS.gizliMac ?? 0,
  galibiyetBekleDk: KS.galibiyetBekleDk ?? 30, zatenKutuDk: KS.zatenKutuDk ?? 10, macBekleSn: KS.macBekleSn ?? 20,
  ilkRiyi: Number(process.env.BIRLIKTE_ILK_RIYI) || TK.ilkRiyi || 150, hedefCarpan: TK.hedefCarpan ?? 60, botGun: TK.botGun ?? 30, riyiCarpan: TK.riyiCarpan ?? 1.2,
  altSinir: TK.altSinir ?? 0.6, ustSinir: TK.ustSinir ?? 1.8, minHedef: TK.minHedef ?? 300, sonCagriGun: TK.sonCagriGun ?? 3, uzatmaGun: TK.uzatmaGun ?? 3, sonCagriEsik: TK.sonCagriEsik ?? 10, odulGun: TK.odulGun ?? 14, bekleyenEnCok: TK.bekleyenEnCok ?? 2,
  kostumBagliHesap: VERI.kostumBagliHesap !== false,
  hesapGun: F.hesapGun ?? 25, ipGun: F.ipGun ?? 150, ipHafta: F.ipHafta ?? 200, guvenSaat: F.guvenSaat ?? 48, guvenMac: F.guvenMac ?? 3, saatlikRiyi: F.saatlikRiyi ?? 0.5, saatlikHesapPay: F.saatlikHesapPay ?? 0.1,
  yazDk: Number(process.env.BIRLIKTE_YAZ_DK) || 10, katkiDk: Number(process.env.BIRLIKTE_KATKI_DK) || 6, odulDk: Number(process.env.BIRLIKTE_ODUL_DK) || 10, okuDk: Number(process.env.BIRLIKTE_OKU_DK) || 20, tesekkurDk: Number(process.env.BIRLIKTE_TESEKKUR_DK) || 30, tesekkurGun: 10, aliciGun: 20, tskOmurGun: 7, tskEnCok: 10, dvSn: 120, teklifSn: Number(process.env.BIRLIKTE_TEKLIF_SN) || 300, teklifGun: 10, jenerikToplam: 60, jenerikEnCok: 200, ipDk: Number(process.env.BIRLIKTE_IP_DK) || 120,
};
const GUN = 864e5, SAAT = 36e5;
const sahte = () => process.env.SAHTE_CUZDAN === '1';
const yeniIstat = () => ({ durum: 0, katki: 0, dogrulanmis: 0, cevrimici: 0, ozel: 0, sahteCevrimici: 0, gizli: 0, gizliGalibiyet: 0, gizliZincirMax: 0, rovans: 0, gizliKayit: 0, gizliBagsiz: 0, gizliTavan: 0, tavan: 0, erken: 0, odul: { 10: 0, 40: 0, 80: 0, 150: 0 }, gem: 0, kostum: 0, kostumYedek: 0, hesapYeni: 0, bagliHesap: 0,
  tankDoldu: [], esikGecen: { tankId: 0, 10: 0, 40: 0, 80: 0, 150: 0 }, dolmaYaris: 0, okuma: 0, yazim: 0, yazimHata: 0, guvensiz: 0, gizliRakipKatki: 0, zaman: 0, toplu: 0, butunlukYari: 0, hesapTavan: 0, ipTavan: 0, anomali: 0, saatlikPay: 0, silinen: 0, kapaniyor: 0,
  bagla: 0, baglaRet: 0, tesekkur: 0, tesekkurCanli: 0, tesekkurBekleyen: 0, tesekkurRet: 0, jenerik: 0, macHak: 0, macKisa: 0, macTekKimlik: 0, macBekle: 0, dogrulanmisTavan: 0, galibiyetBonus: 0, galibiyetCakisma: 0 });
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
/** Toplu yazım (tek commit, atomik): yazimlar [{ yol, veri?, isaret?: [alan], str?: { alan: dize }, say?: { alan: tamsayı }, artir?: { alan: n }, kosul?: { exists:false } | { updateTime } }].
 *  updateMask yalnız veri + işaret + dize alanları (diğer alanlar korunur); artir Firestore increment dönüşümü (eşzamanlı örneklerde toplanır).
 *  Ön koşul tutmazsa hiçbir şey yazılmaz, hata.kosul = true. Dönüş: her yazım için { alan: yeni değer } (artırılan alanlar). */
async function topluYaz(yazimlar) {
  if (!yazimlar.length) return [];
  if (sahte()) {
    for (const y of yazimlar) { const d = bellek.get(y.yol), k = y.kosul || {}; if ((k.exists === false && d) || (k.updateTime && (!d || d._ut !== k.updateTime))) throw kosulHata(); }
    return yazimlar.map(y => { const d = bellek.get(y.yol) || {}; if (y.veri !== undefined) d.veri = JSON.stringify(y.veri); for (const a of y.isaret || []) d[a] = true; Object.assign(d, y.str || {}); Object.assign(d, y.say || {});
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
      for (const [a, v] of Object.entries(y.say || {})) { fields[a] = { integerValue: String(v) }; maske.push(a); }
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
      try { await topluYaz([{ yol: 'tank/genel', veri: { acik: 1, son: [], verilen: ks.verilen }, kosul: { exists: false } }, { yol: 'tank/1', veri: t1, say: { gy: 1 }, kosul: { exists: false } }]); istat.yazim += 2; console.log(`[birlikte] tank 1 açıldı: hedef ${t1.T}, kostüm ${t1.kostum}`); }
      catch (e) { if (!e.kosul) throw e; }
      continue;
    }
    const tb = await belgeOku('tank/' + v.acik), tv = veriCoz(tb); if (!tv) throw new Error('tank belgesi yok ' + v.acik);
    const g = +(tb.g || 0);
    if (tk && tk.id === tv.id) tk.taban = Math.max(tk.taban, g); else { if (tk) farkEkle(tk.id, tk.fark); tk = tankNesne(tv, g); }
    gn = v;
    if (!tb.gy && !gyDeneme.has(tv.id)) { if (gyDeneme.size < 8) { gyDeneme.add(tv.id); geriYukle(tv.id).catch(() => {}); } }   /* kayıp puan geri yükleme: arka planda (istekleri bekletmez), tank başına süreçte bir kez */
    return;
  }
  throw new Error('tank yuklenemedi');
}
/** Kayıp puan geri yükleme (EP 2026-12-15, tek seferlik): tank belgesinde gy yoksa tank_oy/<uid>_<id> belgelerinin kişisel p toplamı (Σp) gerçek katkıdan (g) büyükse g = Σp olur; gy:1 yazılır.
 *  Başarısız olursa günlüğe yazılır ve sunucu düşmez; bir sonraki açılışta yeniden denenir. Çoklu örnek yarışına karşı tank belgesine updateTime ön koşuluyla yazılır (tutmazsa yeniden okur). */
const gyDurum = { yapildi: false, eklenen: 0 }, gyDeneme = new Set();
/** tank_oy koleksiyonunu tarar; adı '_<id>' ile biten belgeler için ekle(ad, veriDizesi). */
async function tankOyTara(id, ekle0) {
  const sonek = '_' + id, ekle = (ad, bv) => { if (ad.endsWith(sonek)) ekle0(ad, bv); };
  if (sahte()) { for (const [yol, d] of bellek) if (yol.startsWith('tank_oy/')) ekle(yol.slice(8), d.veri); return; }
  const t = await cuzdan.erisimJetonu(); let tok = '';
  do {
    const r = await fetch(`${FS}/tank_oy?pageSize=300&mask.fieldPaths=veri${tok ? '&pageToken=' + encodeURIComponent(tok) : ''}`, { headers: { Authorization: 'Bearer ' + t } });
    if (!r.ok) throw new Error('tank_oy listele ' + r.status); const j = await r.json();
    for (const d of j.documents || []) ekle(String(d.name).split('/').pop(), d.fields && d.fields.veri ? d.fields.veri.stringValue : undefined);
    tok = j.nextPageToken || '';
  } while (tok);
}
async function tankOySigma(id) {
  let sp = 0; await tankOyTara(id, (ad, bv) => { const v = veriCoz({ veri: bv }); sp += Math.max(0, Math.floor(+(v && v.p) || 0)); }); return sp;
}
async function geriYukle(id) {
  try {
    const sp = await tankOySigma(id);
    for (let d = 0; d < 3; d++) {
      const b = await belgeOku('tank/' + id); if (!b || b.gy) return;
      const g = +(b.g || 0), yeniG = Math.max(g, sp), eklenen = yeniG - g;
      try { await topluYaz([{ yol: 'tank/' + id, say: { g: yeniG, gy: 1 }, kosul: { updateTime: b._ut } }]); istat.yazim++; }
      catch (e) { if (e.kosul) continue; throw e; }
      if (tk && tk.id === id) tk.taban = Math.max(tk.taban, yeniG);
      gyDurum.yapildi = true; gyDurum.eklenen += eklenen; console.log(`[birlikte] geri yükleme: tank ${id} g ${g} → ${yeniG} (Σp ${sp}, eklenen ${eklenen})`); return;
    }
    console.log('[birlikte] geri yükleme: ön koşul 3 kez tutmadı (sonraki açılışta yeniden denenecek)');
  } catch (e) { console.log('[birlikte] geri yükleme hata (sonraki açılışta yeniden denenecek):', e.message); }
}
async function genelAl(simdi) {
  if (!tk) { if (!yukleniyor) yukleniyor = yukle(simdi).finally(() => { yukleniyor = null; }); await yukleniyor; }
  if (dolmaIsi(simdi)) { try { await sira(() => doldurIc(simdi)); } catch (e) { console.log('[birlikte] dolma hata', e.message); } }
  return tk;
}
/** Açık tank dolmuş, uzatma sürüyor (yeni tank henüz açılmadı): son[0] = açık tank. */
const uzatmada = () => !!(tk && gn && gn.son && gn.son[0] && gn.son[0].id === tk.id);
/* uzatmada katkı yanıtı: istemci ödül düğmesinin baktığı bekleyen tank puanını hemen tazelesin (yalnız yanıt; puan bir kez yazılır) */
const uzatmaPuan = (id, kt) => kt && uzatmada() && tk.id === id ? { sonCagri: { tankId: id, kisisel: kt.p } } : {};
const uzatmaBitis = () => gn.son[0].dolma + AYAR.uzatmaGun * GUN;
/** Yapılacak tank geçişi var mı: dolma (→ uzatma) ya da uzatmanın bitişi (→ yeni tank). */
const dolmaIsi = simdi => uzatmada() ? simdi >= uzatmaBitis() : toplam(tk, simdi) >= tk.T;
/** Tank geçişi: bekleyen artışlar yazılır, sonra tek ön koşullu commit. (1) dolma: tank son[]'a girer, açık kalır; (2) uzatma bittiyse sıradaki tank açılır (ikisi aynı anda da olabilir). Başka örnek önce yaptıysa onun durumu alınır. */
async function doldurIc(simdi) {
  if (!dolmaIsi(simdi)) return false;
  await bosaltIc();
  const b = await belgeOku('tank/genel'), v = veriCoz(b);
  if (!v || v.acik !== tk.id) { istat.dolmaYaris++; await yukle(simdi); return false; }
  const once = (v.son || [])[0], yeniDolan = !(once && once.id === tk.id); let ozet = once, son = v.son || [], satis = satisListe(v);
  if (yeniDolan) {
    const g = gercek(tk); if (g + botAnlik(tk, simdi) < tk.T) return false;
    const dolma = Math.max(tk.acilis, Math.min(simdi, dolmaAni(tk, g)));
    ozet = { id: tk.id, T: tk.T, kostum: tk.kostum, acilis: tk.acilis, dolma, gercek: g }; son = [ozet, ...son].slice(0, 4);
    satis = [...satis.filter(x => x.k !== tk.kostum), { k: tk.kostum, t: dolma + AYAR.odulGun * GUN }];   /* ödül süresi bitince kostüm yalnız gemle satılır; kostüm döngüde tekrar gelirse süre güncellenir */
  }
  const bitis = ozet.dolma + AYAR.uzatmaGun * GUN, ac = simdi >= bitis;
  if (!yeniDolan && !ac) { gn = v; return false; }   /* başka örnek doldurmuş: uzatma sürüyor */
  const g2 = { ...v, son, satis }, yaz = []; let yeni = null;
  if (yeniDolan) yaz.push({ yol: 'tank/' + tk.id, veri: { ...tankVeri(tk), durum: 'doldu', dolma: ozet.dolma, gercek: ozet.gercek } });
  if (ac) {
    const T2 = sonrakiHedef(tk.T, ozet.gercek, ozet.dolma - ozet.acilis), ks = kostumSec(v.verilen || [], tk.kostum);
    yeni = { id: tk.id + 1, T: T2, kostum: ks.kostum, acilis: bitis, R: Math.round(T2 / AYAR.hedefCarpan * 10) / 10, durum: 'acik' };
    g2.acik = yeni.id; g2.verilen = ks.verilen; yaz.push({ yol: 'tank/' + yeni.id, veri: yeni, say: { gy: 1 }, kosul: { exists: false } });
  }
  yaz.unshift({ yol: 'tank/genel', veri: g2, kosul: { updateTime: b._ut } });
  try { await topluYaz(yaz); istat.yazim += yaz.length; }
  catch (e) { if (!e.kosul) throw e; istat.dolmaYaris++; await yukle(simdi); return false; }
  if (yeniDolan) {
    const sure = Math.round((ozet.dolma - tk.acilis) / GUN * 100) / 100, pay = Math.round(ozet.gercek / tk.T * 1000) / 1000;
    istat.tankDoldu = [...istat.tankDoldu, { id: tk.id, sure, gercekPay: pay, T: tk.T, kostum: tk.kostum }].slice(-10);
    console.log(`[birlikte] tank_doldu ${tk.id}: ${sure} gün, gerçek payı ${pay}, uzatma bitişi ${new Date(bitis).toISOString()}`);
  }
  if (yeni) {
    jenerikIs.set(tk.id, jenerikOlustur(tk.id, { ...tankVeri(tk), durum: 'doldu', dolma: ozet.dolma, gercek: ozet.gercek }));   /* isim listesi uzatma BİTİNCE: eksik puanını tamamlayanlar da kostüm listesinde. Arka plan: kuyrukta bosalt'tan sonra çalışır */
    console.log(`[birlikte] tank ${yeni.id} açıldı: hedef ${yeni.T}, kostüm ${yeni.kostum}`); farkEkle(tk.id, tk.fark); tk = tankNesne(yeni, 0); }
  gn = g2;
  return true;
}
/* satış listesi [{ k: kostüm, t: satış başlangıcı ms }]; eski genel belgede yoksa son[]'dan türetilir (ilk dolmada kalıcı yazılır) */
const satisListe = v => Array.isArray(v && v.satis) ? v.satis.filter(x => x && typeof x.k === 'string') : ((v && v.son) || []).filter(o => o && typeof o.kostum === 'string').map(o => ({ k: o.kostum, t: o.dolma + AYAR.odulGun * GUN }));
/* açık tankın, son çağrısı süren ve ödül süresi (odulGun, 14 gün) bitmemiş tankın kostümü satılmaz: ödülünü almamış oyuncu bedava kostüme gem ödemesin (güvenlik denetimi 2026-12-21); (kostumSec 18'den sonra aynı kostümü yeniden verir) */
const satistaKostumlar = simdi => { const yasak = new Set([tk && tk.kostum, (sonCagriTank(simdi) || {}).kostum, ...bekleyenler(simdi).map(o => o.kostum)]); return satisListe(gn).filter(x => x.t <= simdi && !yasak.has(x.k)).map(x => x.k); };
/** Bu tank kostümü şu an dükkânda gemle satılıyor mu (son çağrısı bitmiş). Genel belge yüklenmediyse yükler; hata olursa false (g_cuzdan tembel çağırır; async). */
let saatF = () => Date.now();   /* kur() seçenek.simdi ile değişir (test saati) */
async function kostumSatista(id, simdi = saatF()) {
  if (typeof id !== 'string') return false;
  if (!gn) { try { await genelAl(simdi); } catch (e) { return false; } }
  return satistaKostumlar(simdi).includes(id);
}
const sonCagriTank = t => { const o = gn && gn.son && gn.son[0]; return o && tk && o.id !== tk.id && tk.acilis <= o.dolma && t < o.dolma + AYAR.sonCagriGun * GUN ? o : null; };   /* yalnız uzatmasız kapanan tank; uzatmada katkı zaten o tanka yazılır */
/* son çağrı yalnız önceki tankta ilk eşiği (sonCagriEsik, büyük kutu) geçmiş oyuncuya: kayıt yoksa ya da altındaysa null (EP 2026-12-07) */
const sonCagriKayit = (u, sc) => { const k = sc ? u.t[sc.id] : null; return k && k.p >= AYAR.sonCagriEsik ? k : null; };
const bekleyenler = t => ((gn && gn.son) || []).slice(0, AYAR.bekleyenEnCok).filter(o => t < o.dolma + AYAR.odulGun * GUN);

const bosOy = () => ({ ilk: 0, gun: '', ogg: {}, gp: 0, dg: 0, dm: 0, gz: 0, grp: 0, son: 0, mids: [], bitisler: [], rz: [], ad: '', tsk: [], gy: [], gyT: 0, adG: '' });
/* ilk: ilk katkı (güven + hesap yaşı); ogg: gün → o günün (maç bitiş günü) çevrimdışı kişisel puanı (son 8 gün); gun/gp/dg/gz: bugünkü genel puan (izleme) / doğrulanmış kişisel puan / gizli puan;
   dm: toplam doğrulanmış maç (anonim güven, izleme); bitisler: son kabul edilen katkıların maç bitişleri (unix sn); rz: kostümü kazanılan tanklar ("tank" işareti). hs/hn (saatlik pay) yalnız bellekte. */
const oyVeri = u => ({ ilk: u.ilk, gun: u.gun, ogg: u.ogg, gp: u.gp, dg: u.dg || 0, dm: u.dm || 0, gz: u.gz || 0, grp: u.grp || 0, son: u.son, mids: u.mids, bitisler: u.bitisler, rz: u.rz, ad: u.ad || '', tsk: u.tsk || [], gy: u.gy || [], gyT: u.gyT || 0, adG: u.adG || '' });
/** Eski kayıt (u.gun + u.og) → ogg haritası; son 8 günden eski günleri atar. */
function oyDuzelt(u, simdi) {
  if (!u.ogg || typeof u.ogg !== 'object' || Array.isArray(u.ogg)) u.ogg = {};
  if (u.og > 0 && u.gun && u.ogg[u.gun] === undefined) u.ogg[u.gun] = u.og; delete u.og;
  if (!Array.isArray(u.bitisler)) u.bitisler = []; if (!Array.isArray(u.mids)) u.mids = [];
  u.gy = Array.isArray(u.gy) ? u.gy.filter(x => x && typeof x.bolum === 'string').slice(-5) : []; if (!(u.gyT > 0)) u.gyT = 0;
  if (typeof u.ad !== 'string') u.ad = ''; u.tsk = Array.isArray(u.tsk) ? u.tsk.filter(x => x && typeof x.ad === 'string' && simdi - x.t < AYAR.tskOmurGun * GUN).slice(-AYAR.tskEnCok) : [];
  const esik = gunAnah(simdi - 8 * GUN); for (const k of Object.keys(u.ogg)) if (k < esik || !(u.ogg[k] > 0)) delete u.ogg[k];
}
async function oyAl(uid) {
  let u = oyuncu.get(uid);
  if (!u) {
    const b = await belgeOku('tank_oy/' + uid); u = { ...bosOy(), ...(veriCoz(b) || {}), t: {} }; oyDuzelt(u, Date.now());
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
  const y = [], yt = []; const t0 = tk, f0 = t0 ? t0.fark : 0, eski = [...eskiFark];
  if (t0) yt.push({ yol: 'tank/' + t0.id, artir: { g: f0 } });   /* 0 artış da yazılır: transformResults başka örneklerin katkısını getirir */
  for (const [id, n] of eski) yt.push({ yol: 'tank/' + id, artir: { g: n } });
  eskiFark.clear();
  const uidler = [...kirli];
  for (const uid of uidler) { const u = oyuncu.get(uid); if (!u) continue; y.push({ yol: 'tank_oy/' + uid, veri: oyVeri(u), str: { uid } }); for (const [id, v] of Object.entries(u.t)) if (v.p > 0 || v.al.length) y.push({ yol: `tank_oy/${uid}_${id}`, veri: { p: v.p, m: v.m, al: v.al, ...(u.ad ? { ad: u.ad } : {}) }, str: { uid } }); }
  if (!y.length && !yt.length) return 0;
  for (const u of uidler) kirli.delete(u);
  let tankYazildi = false;
  try {
    /* Tank artışları AYRI ve önce: oyuncu belgeleri (400'lük parçalar) sonradan hata verirse artış ikinci kez yazılıp çift sayılmaz; oyuncu belgeleri mutlak değerdir, yeniden yazılması zararsız */
    const son = yt.length ? await topluYaz(yt) : []; tankYazildi = true; istat.yazim += yt.length;
    if (t0) { const yeni = son[0] && son[0].g; t0.fark -= f0; if (typeof yeni === 'number') t0.taban = yeni; else t0.taban += f0; }
    if (y.length) { await topluYaz(y); istat.yazim += y.length; }
    return y.length + yt.length;
  } catch (e) {
    istat.yazimHata++; console.log('[birlikte] toplu yazım hata', e.message);
    for (const u of uidler) kirli.add(u); if (!tankYazildi) for (const [id, n] of eski) farkEkle(id, n); return 0;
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
const gizliUid = new Map();   // uid → son gizli kayıt jetonu
/** Hızlı arama kuyruğundan iptal/kopma ile çıkış (server.js): kuyrukta ≥ gizliKuyrukSn beklemiş bağlı jeton → gizli rakip maçı adayı. EP 2026-12-07: gizli bot rakip gerçek oyuncu sayılır. */
function gizliKuyruk(j, sureMs, simdi = Date.now()) {
  if (typeof j !== 'string' || !j || sureMs < AYAR.gizliKuyrukSn * 1000) return false; const b = jetonUid.get(j); if (!b) { istat.gizliBagsiz++; return false; }
  /* temizlik: geçerlilik son kullanıma (son) bağlı; tarama her 500 eklemede bir; kesin üst sınır 50000 (Map ekleme sırası = en eski önce) */
  if (gizliKayit.size > 20000 && istat.gizliKayit % 500 === 0) for (const [k, x] of gizliKayit) if (simdi - x.son > 3 * SAAT) gizliKayit.delete(k);
  const eskiJ = gizliUid.get(b.uid); if (eskiJ && eskiJ !== j) gizliKayit.delete(eskiJ); gizliUid.set(b.uid, j); if (gizliUid.size > 60000) gizliUid.clear();   /* uid başına tek gizli kayıt: çok jetonla toplu gizli maç yok */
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

/** Genel tanka girecek puan: HEPSİ girer (EP 2026-12-15: kişisel = genel). Güven/hesap/IP/saatlik pay hesapları yalnız izleme sayacıdır ("olurdu"); anomali günlüğü. */
function genelePuan(t, u, ip, puan, bagli, simdi, uid, k) {
  if (!(puan > 0)) return 0;
  const F1 = process.env.BIRLIKTE_FILTRE === '1';   /* ACİL DURUM ANAHTARI: eski genel tank filtreleri yeniden puan düşürür (kişisel ≠ genel olur); varsayılan KAPALI = yalnız izleme */
  const guvenli = bagli || (u.ilk && simdi - u.ilk >= AYAR.guvenSaat * SAAT && (u.dm || 0) >= AYAR.guvenMac);   /* anonim: 48 sa VE ≥ 3 doğrulanmış maç */
  if (!guvenli) { istat.guvensiz++; if (F1) return 0; }
  let n = puan;
  if (u.gp + puan > AYAR.hesapGun) { istat.hesapTavan++; if (F1) n = Math.min(n, Math.max(0, AYAR.hesapGun - u.gp)); }
  const gun = new Date(simdi).toISOString().slice(0, 10), hf = cuzdan.isoHafta(simdi);
  if (ipSay.size > 50000) for (const kk of ipSay.keys()) if (!kk.endsWith('|' + gun) && !kk.endsWith('#' + hf)) ipSay.delete(kk);
  const ik = ip + '|' + gun, ipn = ipSay.get(ik) || 0, hk = ip + '#' + hf, iph = ipSay.get(hk) || 0;
  if (ipn + puan > AYAR.ipGun || iph + puan > AYAR.ipHafta) { istat.ipTavan++; if (F1) n = Math.min(n, Math.max(0, AYAR.ipGun - ipn), Math.max(0, AYAR.ipHafta - iph)); }
  const saat = new Date(simdi).toISOString().slice(0, 13); if (t.saat !== saat) { if (t.saat && t.saatArtis > 0) saatGecmis = [...saatGecmis, { saat: t.saat, n: t.saatArtis }].slice(-72); t.saat = saat; t.saatArtis = 0; } if (u.hs !== saat) { u.hs = saat; u.hn = 0; }
  const sinir = Math.max(1, Math.floor(t.T / AYAR.hedefCarpan * AYAR.saatlikRiyi)), pay = Math.max(1, Math.floor(sinir * AYAR.saatlikHesapPay));
  if (u.hn + puan > pay) { istat.saatlikPay++; if (F1) n = Math.min(n, Math.max(0, pay - u.hn)); }
  if (n <= 0) return 0;
  if (t.saatArtis + n > sinir) { if (t.anomaliSaat !== saat) { t.anomaliSaat = saat; console.log(`[birlikte] ANOMALİ: ${saat} saatinde genel artış ${sinir} üstünde (engellenmez; izleme)`); } istat.anomali++; }
  u.gp += n; u.hn += n; ipSay.set(ik, ipn + n); ipSay.set(hk, iph + n); if (!uzatmada()) { t.saatArtis += n; t.fark += n; } akisEkle(uid, simdi, n, k, { ad: u.ad, tk: bagli });
  return n;
}
/** Oyuncu adı süzgeci: ortak kural (sunucu/adkural.js ↔ istemci AdFiltre.cs); geçersizse '' (ad yok). */
const adFiltre = require('./adkural').adFiltre;
/** İstemcinin gönderdiği adı (geçerliyse) oyuncuya yazar; ad günde en çok bir kez değişir (adG = son değişiklik günü; ilk ad serbest: şerit ad değiştirerek yazışma yerine dönmesin). Kaydı olan hesap yazım kuyruğuna girer. */
function adAyarla(u, uid, ad, simdi = Date.now()) {
  const a = adFiltre(ad), gun = new Date(simdi).toISOString().slice(0, 10); if (!a || a === u.ad || (u.ad && u.adG === gun)) return;
  if (u.ad) u.adG = gun; u.ad = a; if (u.ilk) kirli.add(uid);
}
/** Hesabın kayıtlı adı (g_hikaye gölge havuzu ve yardım bildirimi AYNI adı kullanır; günlük ad değişimi kuralı burada da geçerli). */
async function adAl(uid, ad, simdi = Date.now()) { if (silinen.has(uid)) return ''; const u = await oyAl(uid); adAyarla(u, uid, ad, simdi); return u.ad || ''; }
/** Akış halkası: genel her artışta { t, n, h, id, ad?, tk?, sahip? } (h = uid'in tuzlu kısa özeti; YALNIZ isteyenin kendi katkısını ayırmak için, yanıta konmaz; sahip = teşekkür için uid, yanıta konmaz). Son akisDk dk, en çok akisMax kayıt. */
const AKIS_TUZ = crypto.randomBytes(8); let akisHalka = [];
/** Rakip katkı anahtarı: maç + uid'den türetilmiş kısa, geri çözülemez; gerçek rakibin kendi katkısı sonradan gelince akış kaydı AYNI k'yı taşır (istemci ikinci kez göstermez). */
const rakipAnahtar = (mac, uid) => crypto.createHash('sha256').update(AKIS_TUZ).update('|' + mac + '|' + uid).digest('hex').slice(0, 10);
const uidOzet = uid => crypto.createHash('sha1').update(AKIS_TUZ).update(String(uid)).digest('hex').slice(0, 10);
function akisEkle(uid, simdi, n, k, ek = {}) {
  const ad = adFiltre(ek.ad), tkOk = ek.tk === true && !!ad && !String(uid).startsWith('gizli:'), h = uidOzet(uid);
  if (!k) for (let i = akisHalka.length - 1; i >= 0 && akisHalka[i].t > simdi - 60000; i--) if (akisHalka[i].h === h && !akisHalka[i].k) { akisHalka[i].n += n; return; }   /* aynı kişi dakikada tek öğe (toplu gönderim şeridi doldurmaz); k'lı maç öğeleri ayrı kalır */
  akisHalka.push({ t: simdi + (ek.gecikme || 0), n, h, id: crypto.randomBytes(6).toString('hex'), ...(k ? { k } : {}), ...(ad ? { ad } : {}), ...(tkOk ? { tk: 1, sahip: uid } : {}) });
  const esik = simdi - AYAR.akisDk * 60000; let i = 0; while (i < akisHalka.length && akisHalka[i].t < esik) i++; if (i) akisHalka = akisHalka.slice(i);
  if (akisHalka.length > AYAR.akisMax) akisHalka = akisHalka.slice(-AYAR.akisMax);
}
/** Bot ad listesi (birlikte.json botAd; ~60 ad). Seçim sıralı + sabit adım (listeyle aralarında asal): aynı ad listenin tamamı dönmeden tekrarlanmaz. */
const BOT_AD = ((VERI.botAd || []).map(adFiltre).filter(Boolean)).filter((a, i, l) => l.indexOf(a) === i);
const NBD = BOT_AD.length || 1, BOT_ADIM = [7, 11, 13, 17, 19, 23].find(a => { let x = a, y = NBD; while (y) [x, y] = [y, x % y]; return x === 1; }) || 1;
const hash32 = s => crypto.createHash('sha1').update(AKIS_TUZ).update(s).digest();
const botTop = (t0, b) => Math.min(t0.T, Math.floor(t0.T * b / botSaat()));
/** Bot dolumunun akış öğeleri: saat sınırı b'de uygulanan artış (botAnlik farkı) tek maç puanı büyüklüğünde (1-3) parçalara bölünür; aynı bot adı aralıklarla 1-3 katkı yapar; parçalar ÖNCEKİ saat içine (b-1 → b) yayılır. Deterministik (aynı id/zaman her istekte). */
function botAkis(since, simdi) {
  if (!tk || !BOT_AD.length || uzatmada()) return [];
  const bas = Math.max(since, simdi - AYAR.akisDk * 60000), cikti = [];
  for (let b = Math.max(1, Math.floor((bas - tk.acilis) / SAAT)); b <= Math.floor((simdi - tk.acilis) / SAAT) + 1; b++) {
    const inc = botTop(tk, b) - botTop(tk, b - 1); if (inc <= 0) continue;
    const d = hash32(`b|${tk.id}|${b}`), nl = []; for (let kalan = inc; kalan > 0;) { const n = Math.min(kalan, 1 + d[nl.length % 20] % 3); nl.push(n); kalan -= n; }
    /* oturumlar: aynı ad 1-3 maç oynar (2-6 dk arayla), gerçek oyuncu gibi; hepsi bu saatin içinde kalır */
    const DK = 60000, tabanT = tk.acilis + (b - 1) * SAAT;
    for (let p = 0, o = 0; p < nl.length; o++) {
      const e = hash32(`o|${tk.id}|${b}|${o}`), k = Math.min(nl.length - p, e[0] < 77 ? 1 : e[0] < 180 ? 2 : 3), ad = BOT_AD[((b * 13 + o) * BOT_ADIM + tk.id * 11) % NBD];
      let t = tabanT + DK + Math.floor((e[1] * 256 + e[2]) / 65536 * (SAAT - DK * (2 + 6 * (k - 1))));
      for (let m = 0; m < k; m++, p++) {
        if (m) t += 2 * DK + 10000 + Math.floor(e[2 + m] / 256 * 3.8 * DK);
        if (t > bas && t <= simdi) cikti.push({ t, n: nl[p], id: hash32(`i|${tk.id}|${b}|${p}`).toString('hex').slice(0, 12), ad });
      }
    }
  }
  return cikti;
}
/** İsteyen uid'in kendi katkıları hariç, akisT (ms; yoksa son 2 dk) sonrası en çok 30 katkı (gerçek + bot dolumu), en yenisi sonda: { t, n, k?, id, ad?, tk? }. */
function akisAl(uid, akisT, simdi) {
  const since = Number.isFinite(akisT) && akisT > 0 ? akisT : simdi - 120000, h = uidOzet(uid), en = simdi - AYAR.akisDk * 60000;
  const gercekL = akisHalka.filter(x => x.t > since && x.t >= en && x.t <= simdi && x.h !== h).map(x => ({ t: x.t, n: x.n, ...(x.k ? { k: x.k } : {}), id: x.id, ...(x.ad ? { ad: x.ad } : {}), ...(x.tk ? { tk: 1 } : {}) }));
  return [...gercekL, ...botAkis(since, simdi)].sort((a, b) => a.t - b.t).slice(-30);
}

const ESIK_TABLO = ESIKLER.map(e => ({ puan: e.puan, ...(e.kutu ? { kutu: e.kutu, kutuMiktar: e.kutuMiktar || 1 } : {}), ...(e.gem ? { gem: e.gem } : {}), ...(e.kostum ? { kostum: true, yedekKutu: e.yedekKutu || 'buyuk' } : {}), ...(e.yasGun ? { yasGun: e.yasGun } : {}), ...(e.bagliHesap && AYAR.kostumBagliHesap ? { bagliHesap: true } : {}) }));
const gunAnah = t => new Date(t).toISOString().slice(0, 10);
/** Günlük çevrimdışı sınır: anonim offlineGun, bağlı hesap offlineGunBagli; Play Integrity 'şüpheli' bulduysa yarısı (g_butunluk.js, yalnız önbellekte karar varsa). */
const offlineSinir = (bagli, uid) => bagli ? AYAR.offlineGunBagli : AYAR.offlineGun;   /* EP 2026-12-15: Play Integrity yalnız ölçüm; sınırı düşürmez (puan kaybı olmasın; karar tek jetona dayanır, ceza için güvenilmez — g_butunluk.js) */
const offlineKalan = (u, simdi, bagli, uid, gun = gunAnah(simdi)) => Math.max(0, offlineSinir(bagli, uid) - (u.ogg[gun] || 0));
function durumYanit(u, simdi, bagli, uid, jen = {}) {
  const kt = u.t[tk.id] || { p: 0, m: 0 }, sc = sonCagriTank(simdi);
  const scK = sonCagriKayit(u, sc);
  return { tankId: tk.id, hedef: tk.T, toplam: toplam(tk, simdi), kostum: tk.kostum, acilis: tk.acilis, botGunluk: Math.round(tk.T / AYAR.botGun * 10) / 10,
    kisisel: kt.p, mac: kt.m, offlineKalan: offlineKalan(u, simdi, bagli, uid), esikler: ESIK_TABLO,
    sonCagri: scK ? { tankId: sc.id, kostum: sc.kostum, kisisel: scK.p, alinan: scK.al, bitis: sc.dolma + AYAR.sonCagriGun * GUN } : null, sonCagriBitis: scK ? sc.dolma + AYAR.sonCagriGun * GUN : uzatmada() ? uzatmaBitis() : 0,
    uzatmaGun: AYAR.uzatmaGun, ...(uzatmada() ? { uzatma: { bitis: uzatmaBitis() } } : {}),
    bekleyenTanklar: bekleyenler(simdi).map(o => { const k = u.t[o.id] || { p: 0, al: [] }; return { tankId: o.id, kostum: o.kostum, hedef: o.T, dolma: o.dolma, odulBitis: o.dolma + AYAR.odulGun * GUN, kisisel: k.p, alinan: k.al, ...(jen[o.id] ? { jenerik: jen[o.id] } : {}) }; }),
    satista: satistaKostumlar(simdi), isaret: u.rz.slice(-20), bagli: !!bagli, hesapGun: u.ilk ? Math.floor((simdi - u.ilk) / GUN) : 0, t: simdi };
}

/** Yapımcı özeti: açık tankın gerçek (botsuz) katkısı ile bot dolumu ayrı; son saat ve saatlik geçmiş; dolan tankların gerçek payı; sayaçlar. */
function yapimciOzet(simdi) {
  const yuz = (a, b) => b > 0 ? Math.round(a / b * 1000) / 10 : 0;
  let tank = null;
  if (tk) {
    const g = gercek(tk), b = botAnlik(tk, simdi), top = toplam(tk, simdi), bEt = Math.max(0, top - g);
    tank = { id: tk.id, ...(uzatmada() ? { uzatmaBitis: new Date(uzatmaBitis()).toISOString() } : {}), hedef: tk.T, kostum: tk.kostum, acilis: new Date(tk.acilis).toISOString(), gun: Math.round((simdi - tk.acilis) / GUN * 100) / 100,
      gercek: g, bot: bEt, botHam: b, toplam: top, yuzde: yuz(top, tk.T), gercekPay: yuz(g, top), gercekHedefPay: yuz(g, tk.T),
      sonSaat: tk.saat === new Date(simdi).toISOString().slice(0, 13) ? tk.saatArtis : 0, saatlikSinir: Math.max(1, Math.floor(tk.T / AYAR.hedefCarpan * AYAR.saatlikRiyi)) };
  }
  const I = istat, son24 = saatGecmis.filter(h => simdi - Date.parse(h.saat + ':00:00Z') <= 24 * SAAT).reduce((x, h) => x + h.n, 0) + (tank ? tank.sonSaat : 0);
  return { v: 1, ok: true, t: new Date(simdi).toISOString(), tank, son24Saat: son24, saatlik: saatGecmis.slice(-48),
    oncekiTanklar: gn && Array.isArray(gn.son) ? gn.son.filter(x => !tk || x.id !== tk.id).map(x => ({ id: x.id, hedef: x.T, kostum: x.kostum, gercek: x.gercek, gercekPay: x.gercek != null ? yuz(x.gercek, x.T) : null, acilis: x.acilis ? new Date(x.acilis).toISOString() : null, dolma: x.dolma ? new Date(x.dolma).toISOString() : null })) : [],
    bellekteOyuncu: oyuncu.size, geriYukleme: { yapildi: gyDurum.yapildi, eklenen: gyDurum.eklenen },
    sayac: { katki: I.katki, dogrulanmis: I.dogrulanmis, cevrimici: I.cevrimici, ozel: I.ozel, gizli: I.gizli, gizliGalibiyet: I.gizliGalibiyet, gizliRakipKatki: I.gizliRakipKatki, gizliGalibiyetPay: yuz(I.gizliGalibiyet, I.gizli), gizliZincirMax: I.gizliZincirMax, rovans: I.rovans, sahteCevrimici: I.sahteCevrimici, tavan: I.tavan,
      guvensiz: I.guvensiz, zaman: I.zaman, erken: I.erken, toplu: I.toplu, butunlukYari: I.butunlukYari, hesapTavan: I.hesapTavan, ipTavan: I.ipTavan, saatlikPay: I.saatlikPay, odul: I.odul, gem: I.gem, kostum: I.kostum, esikGecen: I.esikGecen, tankDoldu: I.tankDoldu },
    not: 'gercek = genel tanka giren botsuz katkı (kişisel = genel; EP 2026-12-15 hiçbir puan düşürülmez, guvensiz/hesapTavan/ipTavan/saatlikPay yalnız "olurdu" izleme sayaçları). Sayaçlar ve saatlik geçmiş sunucu yeniden başlayınca sıfırlanır; gercek kalıcıdır (Firestore).' };
}
/** Gerçek gölgeye teşekkür (g_hikaye): gönderen bağlı hesap; sahibe normal teşekkürle aynı yol (canlı + sıralı teklif / tsk). Dönüş durum: 'gonderildi'|'zaten'|'tavan'|'kendin'|'giris'|'olmaz'. */
async function golgeTesekkur(uid, bagli, sahip, golgeId, ad, simdi = Date.now()) {
  if (!_kopru || !sahip || silinen.has(sahip)) return 'olmaz'; if (!bagli) return 'giris'; if (sahip === uid) return 'kendin';
  return _kopru.tesekkurCek(uid, sahip, 'g' + golgeId, simdi, ad);
}
/** Gölge yardımı (g_hikaye çağırır; k = { ad?, bolum, gonderen? }): gölge sahibine bekleyen bildirim { ad?, bolum, t } (kişi başına günde en çok 1, en çok 5 bekleyen). Durum yanıtında golgeYardim olarak bir kez iletilir. Kaydı olmayan hesaba belge açılmaz; engel varsa düşer. */
async function golgeBildir(uid, k, simdi = Date.now()) {
  if (typeof uid !== 'string' || !uid || silinen.has(uid) || !k || typeof k.bolum !== 'string') return false;
  if (k.gonderen && _kopru && _kopru.engelli(uid, k.gonderen)) return false;
  const u = await oyAl(uid), gun = gunAnah(simdi); if (!u.ilk) return false;
  if (u.gyT > 0 && gunAnah(u.gyT) === gun) return false; if (u.gy.length >= 5) return false;
  u.gy = [...u.gy, { ...(adFiltre(k.ad) ? { ad: adFiltre(k.ad) } : {}), bolum: k.bolum.slice(0, 40), t: simdi }]; u.gyT = simdi; kirli.add(uid); istat.golgeYardim = (istat.golgeYardim || 0) + 1; return true;
}
// ---- Sosyal Paket 1: teşekkür davet izni (dv), günlük teşekkür sayacı, jenerik ----
let _kopru = null;   // kur() içindeki teşekkür çekirdeğine modül düzeyi köprü (g_hikaye gölge teşekkürü)
const dvKayit = new Map();   // dv (12 hex) → { alici, gonderen, ad (alıcının adı), bitis }: teşekkür alana gönderene 120 sn içinde TEK oda daveti hakkı
const ciftTesGun = new Map(), aliciTesGun = new Map();   // 'gonderen>alici' → gün; alici → { gun, n } (teşekkür çift başına günde 1, alıcı başına günde 20)
const tsGun = new Map();     // gönderen uid → { gun, ids:Set } (bellekte; sunucu yeniden başlayınca sıfırlanır)
function dvKur(alici, gonderen, ad, simdi) {
  if (dvKayit.size > 20000) for (const [k, v] of dvKayit) if (v.bitis < simdi) dvKayit.delete(k);
  while (dvKayit.size >= 50000) dvKayit.delete(dvKayit.keys().next().value);
  const dv = crypto.randomBytes(6).toString('hex'); dvKayit.set(dv, { alici, gonderen, ad, bitis: simdi + AYAR.dvSn * 1000 }); return dv;
}
// ---- Karşılıklı teklif (BİRLİKTE OYNA): yalnız teşekkür CANLI iletilir ve iki taraf da /g/sos'ta iken; kabul eşleştirmesi g_arkadas'ta (ciftBul/ciftSil) ----
const ciftler = new Map(), ciftDv = new Map(), ciftAcik = new Map(), ciftGunSay = new Map(), ciftCiftGun = new Map();
/** Teklif çifti: { id, a:{uid,ad,dv} (teşekkürü alan), b:{uid,dv} (teşekkür eden), bitis (görüldü anında yeniden 5 dk), kabul:[], goruldu, durum }. Sıra: tesekkur → alıcı bildirimi görür (tesekkur_goruldu) → teklif YALNIZ alıcıya → alıcı kabul → teşekkür edene teklif → o da kabul → oda (g_arkadas). Oyuncu başına aynı anda 1 açık teklif, günde en çok teklifGun, aynı çifte günde 1. Olmazsa null. */
function ciftKur(aUid, aAd, bUid, simdi) {
  const gun = gunAnah(simdi);
  for (const u of [aUid, bUid]) { const id = ciftAcik.get(u), c = id && ciftler.get(id); if (c && c.bitis >= simdi) return null; const g = ciftGunSay.get(u); if (g && g.gun === gun && g.n >= AYAR.teklifGun) return null; }
  const anahtar = aUid < bUid ? aUid + '|' + bUid : bUid + '|' + aUid; if (ciftCiftGun.get(anahtar) === gun) return null;
  if (ciftler.size > 20000) for (const c of [...ciftler.values()]) if (c.bitis < simdi) ciftSil(c);
  if (ciftCiftGun.size > 100000) { for (const [k, v] of ciftCiftGun) if (v !== gun) ciftCiftGun.delete(k); }
  if (ciftGunSay.size > 100000) { for (const [k, v] of ciftGunSay) if (v.gun !== gun) ciftGunSay.delete(k); }
  const hex = () => crypto.randomBytes(6).toString('hex');
  const c = { id: hex(), a: { uid: aUid, ad: aAd || '', dv: hex() }, b: { uid: bUid, dv: hex() }, bitis: simdi + AYAR.teklifSn * 1000, kabul: [], goruldu: false, durum: 'bekle' };
  ciftler.set(c.id, c); ciftDv.set(c.a.dv, { c, t: 'a' }); ciftDv.set(c.b.dv, { c, t: 'b' }); ciftAcik.set(aUid, c.id); ciftAcik.set(bUid, c.id);
  for (const u of [aUid, bUid]) { let g = ciftGunSay.get(u); if (!g || g.gun !== gun) { g = { gun, n: 0 }; ciftGunSay.set(u, g); } g.n++; }
  ciftCiftGun.set(anahtar, gun); return c;
}
function ciftSil(c) {
  ciftler.delete(c.id); ciftDv.delete(c.a.dv); ciftDv.delete(c.b.dv);
  if (ciftAcik.get(c.a.uid) === c.id) ciftAcik.delete(c.a.uid); if (ciftAcik.get(c.b.uid) === c.id) ciftAcik.delete(c.b.uid);
}
/** dv bu uid'in tarafına aitse ve süresi dolmadıysa { c, ben:'a'|'b', diger:{uid,dv} }; aksi hâlde null (süresi dolmuşsa çift silinir). Silme/tüketme çağıranda. */
function ciftBul(dv, uid, simdi = Date.now()) {
  if (typeof dv !== 'string' || !/^[0-9a-f]{12}$/.test(dv)) return null;
  const k = ciftDv.get(dv); if (!k || k.c[k.t].uid !== uid) return null;
  if (simdi > k.c.bitis) { ciftSil(k.c); return null; }
  return { c: k.c, ben: k.t, diger: k.c[k.t === 'a' ? 'b' : 'a'] };
}
/** g_arkadas tdavet doğrulaması: dv bu alıcıya aitse ve süresi (120 sn) dolmadıysa → { gonderen (teşekkür eden uid), ad (alıcının adı) } ve kayıt silinir (tek kullanım); aksi hâlde null (kayıt alıcı yanlışsa silinmez). */
function dvTuket(dv, alici, simdi = Date.now()) {
  if (typeof dv !== 'string' || !/^[0-9a-f]{12}$/.test(dv)) return null;
  const k = dvKayit.get(dv); if (!k || k.alici !== alici) return null;
  dvKayit.delete(dv);
  return simdi <= k.bitis ? { gonderen: k.gonderen, ad: k.ad } : null;
}
const jenerikOn = new Map(), jenerikIs = new Map();   // tankId → { kostum, diger } | false (yok); tankId → Promise (üretim sürüyor)
/** Dolan tankın jenerik listesi (tank_oy/<uid>_<id> belgelerindeki ad + kişisel p; yalnız adı olanlar). Bot adlarıyla ~jenerikToplam'a tamamlanır. tank/<id> veri.jenerik'e yazılır. */
async function jenerikOlustur(id, tankV) {
  try {
    await bosalt();
    const l = []; await tankOyTara(id, (ad, bv) => { const v = veriCoz({ veri: bv }); const a = adFiltre(v && v.ad); if (a && +v.p > 0) l.push({ ad: a, p: +v.p }); });
    const kEsik = (ESIKLER.find(e => e.kostum) || {}).puan || Infinity, gor = new Set(), kos = [], dig = [];
    l.sort((a, b) => b.p - a.p);
    for (const x of l) { const key = x.ad.toLowerCase(); if (gor.has(key)) continue; gor.add(key); (x.p >= kEsik ? kos : dig).push(x.ad); }
    for (let i = dig.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [dig[i], dig[j]] = [dig[j], dig[i]]; }
    const bot = BOT_AD.filter(a => !gor.has(a.toLowerCase())); for (let i = bot.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [bot[i], bot[j]] = [bot[j], bot[i]]; }
    const kos2 = kos.slice(0, AYAR.jenerikEnCok), dig2 = dig.slice(0, AYAR.jenerikEnCok);
    for (const a of bot) { if (kos2.length + dig2.length >= AYAR.jenerikToplam) break; dig2.push(a); }
    const jen = { kostum: kos2, diger: dig2 }; jenerikOn.set(id, jen);
    await topluYaz([{ yol: 'tank/' + id, veri: { ...tankV, jenerik: jen } }]); istat.yazim++; istat.jenerik++;
  } catch (e) { console.log('[birlikte] jenerik hata', e.message); jenerikIs.delete(id); }
}
/** Dolmuş tankın jenerik listesi (üretim sürüyorsa bekler; bellekte yoksa tank/<id> belgesinden okur ve önbelleğe alır). Yoksa null. */
async function jenerikAl(id) {
  if (jenerikIs.has(id)) await jenerikIs.get(id);
  if (jenerikOn.has(id)) return jenerikOn.get(id) || null;
  let j = null; try { const v = veriCoz(await belgeOku('tank/' + id)); j = v && v.jenerik && Array.isArray(v.jenerik.kostum) && Array.isArray(v.jenerik.diger) ? v.jenerik : null; } catch (e) { return null; }
  jenerikOn.set(id, j || false); if (!j) setTimeout(() => { if (jenerikOn.get(id) === false) jenerikOn.delete(id); }, 5 * 60000).unref?.();   /* 'yok' kalıcı değil: öteki örnek listeyi az sonra yazabilir */
  return j;
}
const jenerikHazir = id => jenerikIs.get(id) || Promise.resolve();

function kur(app, secenek = {}) {
  const saat = secenek.simdi || (() => Date.now()); saatF = saat;
  app.use('/g/birlikte', express.json({ limit: '24kb' }));   /* toplu gönderim: 50 öğe + kimlik jetonu */
  app.use('/g/birlikte', (err, req, res, next) => { res.status(err && err.status === 413 ? 413 : 400).json({ v: 1, ok: false, durum: 'gecersiz' }); });   /* bozuk JSON: yığın izi sızmaz */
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
    try { const simdi = saat(); await genelAl(simdi); await bonusCoz(simdi); const u = await oyAl(o.uid); await hazirla(o.uid, u, simdi); adAyarla(u, o.uid, o.d.ad, simdi);
      const jen = {}; for (const b of bekleyenler(simdi)) { if (b.id === tk.id) continue;   /* uzatmada liste henüz yok */ const j = await jenerikAl(b.id); if (j) jen[b.id] = j; }
      const beklet = x => x.g && secenek.sosBagli && !secenek.sosBagli(o.uid);   /* engel listesi yalnız /g/sos bağlıyken bilinir: bağlanana dek beklet (7 gün) */
      const ts = u.tsk.filter(x => !beklet(x) && simdi - x.t < AYAR.tskOmurGun * GUN && !(x.g && (silinen.has(x.g) || engelli(o.uid, x.g)))).map(x => ({ ad: x.ad, t: x.t })), kalanTs = u.tsk.filter(beklet); if (kalanTs.length !== u.tsk.length) { u.tsk = kalanTs; if (u.ilk) kirli.add(o.uid); }   /* yanıtla birlikte iletildi sayılır */
      const gyl = u.gy.map(x => ({ ...(x.ad ? { ad: x.ad } : {}), bolum: x.bolum })); if (u.gy.length) { u.gy = []; kirli.add(o.uid); }   /* gölge yardımı: bir kez iletilir */
      yanit(res, 200, { ok: true, ...durumYanit(u, simdi, o.bagli, o.uid, jen), tesekkurler: ts, golgeYardim: gyl, akis: akisAl(o.uid, o.d.akisT, simdi) }); }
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
  /** Tek katkıyı işler (/katki ve /katkilar ortak). Dönüş { kod, mid, govde, bonus?: özel oda galibiyeti çözümü gerekir }. Hata fırlatabilir. */
  async function katkiIsle(o, ip, simdi, g) {
    const uid = o.uid, mid = g && typeof g.mid === 'string' && /^[A-Za-z0-9_-]{8,40}$/.test(g.mid) ? g.mid : '';
    if (!mid) return { kod: 400, mid: '', govde: { ok: false, durum: 'gecersiz' } };
    const iddia = g.tur === 'cevrimici' || g.tur === 'ozel' || g.tur === 'gizli' ? g.tur : 'offline', sig = typeof g.sig === 'string' ? g.sig : undefined;
    await genelAl(simdi); const u = await oyAl(uid); await hazirla(uid, u, simdi);
    /* buradan yanıta kadar await yok: katkı kabul anındaki açık tanka */
    const t = tk, uz0 = uzatmada(), kt = u.t[t.id], sc = sonCagriTank(simdi), kp = sonCagriKayit(u, sc); if (!kt) throw new Error('tank kaydi yok'); adAyarla(u, uid, g.ad, simdi);
    const kisa = () => ({ tankId: t.id, kisisel: kt.p, toplam: toplam(t, simdi), hedef: t.T, offlineKalan: offlineKalan(u, simdi, o.bagli, uid) });
    const don = (govde, ek = {}) => ({ kod: 200, mid, govde, ...ek });
    if (u.mids.includes(mid)) return don({ ok: true, durum: 'zaten', ...kisa() });   /* istemci yeniden denedi */
    /* MAÇ ZAMANI: bitis varsa aralık kuralı yerine bitiş denetimi; yoksa (eski istemci) aralikSn (sn ile yeniden deneme önerilir) */
    const bitisVar = g.bitis !== undefined && g.bitis !== null; let bitis = 0;
    if (bitisVar) {
      bitis = g.bitis; const s1 = Math.floor(simdi / 1000);
      if (!Number.isInteger(bitis) || bitis > s1 + AYAR.bitisIleriSn || bitis < s1 - (u.ilk && simdi - u.ilk >= AYAR.ilkGeriSaat * SAAT ? AYAR.bitisGeriGun * 86400 : AYAR.ilkGeriSaat * 3600) || u.bitisler.some(b => Math.abs(b - bitis) < AYAR.bitisYakinSn)) { istat.zaman++; return don({ ok: false, durum: 'zaman', ...kisa() }); }
    } else if (u.son && simdi - u.son < AYAR.aralikSn * 1000) { istat.erken++; return don({ ok: false, durum: 'erken', sn: AYAR.aralikSn, ...kisa() }, { dur: true }); }
    const gun = gunAnah(simdi); if (u.gun !== gun) { u.gun = gun; u.gp = 0; u.dg = 0; u.gz = 0; u.grp = 0; }
    const gunB = bitisVar ? gunAnah(bitis * 1000) : gun;   /* çevrimdışı sınır günü = maç bitiş günü */
    if (!u.dg) u.dg = 0;
    const dKalan = AYAR.dogrulanmisGun > 0 ? AYAR.dogrulanmisGun - (u.dg || 0) - (u.gz || 0) : Infinity;   /* EP 2026-12-15: çevrimiçi (doğrulanmış) ve gizli rakip puanı TEK ortak günlük sınırı paylaşır; ikisi aynı yanıtı alır, gizli rakip ayırt edilemez */
    /* doğrulanmış günlük tavan doluysa hak tüketilmez (yarın da geçerli değil: 3 sa); maç çevrimdışı olarak değerlendirilmez, 'tavan' */
    if (iddia !== 'offline' && dKalan <= 0 && (macKayit.has(sig) || iddia === 'gizli')) { istat.dogrulanmisTavan++; return don({ ok: false, durum: 'tavan', ...kisa() }); }
    if (iddia === 'gizli' && macSuruyor(sig)) { istat.macBekle++; return don({ ok: false, durum: 'erken', sn: AYAR.macBekleSn, ...kisa() }, { dur: true }); }   /* gizli kayıt harcanmadan: oyuncu şimdi başka bir çevrimiçi maçta */
    const hak = iddia === 'gizli' ? null : macTuket(sig, uid, simdi); let dogru = hak ? hak.tur : '';
    if (iddia === 'gizli') { if (gizliTuket(sig, uid, simdi)) dogru = 'gizli'; }   /* gizli rakip: çevrimiçi +1, ayrı günlük tavan; doğrulanamazsa çevrimdışı */
    if (!hak && iddia !== 'offline' && macSuruyor(sig)) { istat.macBekle++; return don({ ok: false, durum: 'erken', sn: AYAR.macBekleSn, ...kisa() }, { dur: true }); }   /* maç bitmedi: hak bitişte doğar */
    if (!dogru && iddia !== 'offline') istat.sahteCevrimici++;
    const ogSinir = offlineSinir(o.bagli, uid), ogKul = u.ogg[gunB] || 0; if (!dogru && cuzdan.butunluk.sinif(uid) === 'supheli') istat.butunlukYari++;
    if (!dogru && ogKul >= ogSinir) { istat.tavan++; return don({ ok: false, durum: 'tavan', ...kisa() }); }
    const P = AYAR.puan, ozelBonus = dogru === 'ozel' && g.kazandi === true;   /* özel oda galibiyeti sonra çözülür (bonusCoz) */
    let puan = P.mac + (g.kazandi === true && !ozelBonus ? P.galibiyet : 0) + (dogru ? P.cevrimici : 0); if (dogru === 'ozel') puan = puan * (P.ozelCarpan ?? 1) + (P.ozelEk || 0);
    if (!dogru) { puan = Math.min(puan, ogSinir - ogKul); u.ogg[gunB] = ogKul + puan; }
    else if (dogru === 'gizli') { if (g.kazandi === true) istat.gizliGalibiyet++; puan = Math.min(puan, dKalan); u.gz = (u.gz || 0) + puan; }   /* gizli maç güven sayacına (dm) girmez */
    else { puan = Math.min(puan, dKalan); u.dg += puan; u.dm = (u.dm || 0) + 1; }
    if (hak && hak.mac.tur === 'ozel') { hak.mac.tuketen.add(uid); if (ozelBonus) hak.mac.kazanan.set(uid, { tankId: t.id, ip, bagli: o.bagli }); }
    if (!u.ilk) u.ilk = simdi;
    genelePuan(t, u, ip, puan, o.bagli, simdi, uid, hak && hak.mac ? rakipAnahtar(hak.mac.id, uid) : '');   /* kişisel = genel: puanın tamamı girer */
    /* RAKİP KATKISI (EP 2026-12-15): oyuncu maç sonunda rakibinin de tanka girdiğini görür; kişisel sayaca KARIŞMAZ. */
    const rakipler = [];
    if (dogru === 'gizli') {   /* gizli rakip gerçek insan sayılır: puanı genel tanka girer (kimsenin kişisel sayacına değil); günlük tavan = oyuncunun kendi çevrimdışı sınırı */
      const rnTam = P.mac + (g.kazandi === true ? 0 : P.galibiyet) + P.cevrimici, rn = Math.min(rnTam, Math.max(0, (AYAR.dogrulanmisGun || Infinity) - (u.grp || 0)));
      const k = rakipAnahtar('g' + mid, uid); rakipler.push({ n: rnTam, k });   /* sınır dolsa da yanıt gerçek maçla aynı görünür; yalnız tanka eklenmez */
      if (rn > 0) { u.grp = (u.grp || 0) + rn; if (!uzatmada()) { t.fark += rn; t.saatArtis += rn; } akisEkle('gizli:' + mid, simdi, rn, k, { ad: BOT_AD.length ? BOT_AD[crypto.randomInt(BOT_AD.length)] : '', gecikme: 20000 + crypto.randomInt(70000) });   /* gerçek rakip gibi: adlı ve 20-90 sn sonra */
         istat.gizliRakipKatki += rn; }
    } else if (hak && hak.mac && hak.mac.uidler) {   /* gerçek maç: diğer insanlar için tahmin (genel tanka EKLENMEZ; kendi katkıları gelince girer). 1v1'de sonuç tersi; çok oyunculuda galibiyet bilinmez (özel odada galibiyet zaten sonradan) */
      for (const ru of hak.mac.uidler) { if (ru === uid) continue;
        let rn = P.mac + P.cevrimici + (hak.mac.uidler.size === 2 && hak.mac.tur !== 'ozel' && g.kazandi !== true ? P.galibiyet : 0); if (hak.mac.tur === 'ozel') rn = rn * (P.ozelCarpan ?? 1) + (P.ozelEk || 0);
        rakipler.push({ n: rn, k: rakipAnahtar(hak.mac.id, ru) }); }
    }
    const once = kt.p; kt.p += puan; kt.m++; if (kp) kp.p += puan;
    if (istat.esikGecen.tankId !== t.id) istat.esikGecen = { tankId: t.id, 10: 0, 40: 0, 80: 0, 150: 0 };
    for (const e of ESIK_PUAN) if (once < e && kt.p >= e) { istat.esikGecen[e] = (istat.esikGecen[e] || 0) + 1; console.log(`[birlikte] tank_katki_esik ${t.id} ${e} ${uid.slice(0, 8)}`); }
    u.son = simdi; u.mids = [...u.mids, mid].slice(-AYAR.midSon); if (bitisVar) u.bitisler = [...u.bitisler, bitis].slice(-AYAR.midSon); oyDuzelt(u, simdi); kirli.add(uid); istat.katki++; if (dogru) { istat.dogrulanmis++; istat[dogru]++; }
    let doldu;
    if (!uz0 && toplam(t, simdi) >= t.T) { await genelAl(simdi); if (tk.id !== t.id || uzatmada()) doldu = t.id; }
    return don({ ok: true, durum: 'sayildi', puan, dogrulandi: !!dogru, tur: dogru || 'offline', ...kisa(), toplam: doldu ? t.T : toplam(t, simdi),
      ...(kp ? { sonCagri: { tankId: sc.id, kisisel: kp.p } } : uzatmaPuan(t.id, kt)), ...(doldu ? { doldu } : {}), ...(rakipler.length ? { rakipler } : {}), ...(ozelBonus ? { galibiyetBekliyor: true } : {}) }, { bonus: !!(hak && hak.mac.tur === 'ozel') });
  }
  app.post('/g/birlikte/katki', async (req, res) => {
    const o = await ortak(req, res, 'katki', AYAR.katkiDk); if (!o) return; const { d } = o;
    try {
      const simdi = saat(), r = await katkiIsle(o, req.ip || '', simdi, d); if (r.kod !== 200) return yanit(res, r.kod, r.govde);
      yanit(res, 200, { ...r.govde, akis: akisAl(o.uid, d.akisT, simdi), t: simdi });
      if (r.bonus) await bonusCoz(simdi);
    } catch (e) { console.log('[birlikte] katki hata', e.message); yanit(res, 502, { ok: false, durum: 'hata' }); }
  });
  /* Toplu gönderim (en çok topluEnCok öğe): kimlik/hız bir kez; her öğe /katki ile aynı mantıkla sırayla. 'erken' dönen öğede dur (kalanlar istemcide kalır, sonra yeniden gönderilir). */
  app.post('/g/birlikte/katkilar', async (req, res) => {
    const o = await ortak(req, res, 'katki', AYAR.katkiDk); if (!o) return; const { d, uid } = o, L = d.katkilar;
    if (!Array.isArray(L) || L.length > AYAR.topluEnCok) return yanit(res, 400, { ok: false, durum: 'gecersiz' });
    try {
      const simdi = saat(), ip = req.ip || '', sonuclar = []; let bonus = false; istat.toplu++;
      for (const g of L) {
        if (!g || typeof g !== 'object') { sonuclar.push({ mid: '', durum: 'gecersiz' }); continue; }
        const r = await katkiIsle(o, ip, simdi, g), b = r.govde;
        sonuclar.push({ mid: r.mid, durum: b.durum, ...(b.puan !== undefined ? { puan: b.puan, dogrulandi: b.dogrulandi, tur: b.tur } : {}), ...(b.sn !== undefined ? { sn: b.sn } : {}), ...(b.doldu ? { doldu: b.doldu } : {}), ...(b.rakipler ? { rakipler: b.rakipler } : {}) });
        if (r.bonus) bonus = true; if (r.dur) break;
      }
      await genelAl(simdi); const u = await oyAl(uid); await hazirla(uid, u, simdi);
      const kt = u.t[tk.id], sc = sonCagriTank(simdi), kp = sonCagriKayit(u, sc);
      yanit(res, 200, { ok: true, sonuclar, tankId: tk.id, kisisel: kt ? kt.p : 0, toplam: toplam(tk, simdi), hedef: tk.T, offlineKalan: offlineKalan(u, simdi, o.bagli, uid), ...(kp ? { sonCagri: { tankId: sc.id, kisisel: kp.p } } : uzatmaPuan(tk.id, kt)), akis: akisAl(uid, d.akisT, simdi), t: simdi });
      if (bonus) await bonusCoz(simdi);
    } catch (e) { console.log('[birlikte] katkilar hata', e.message); yanit(res, 502, { ok: false, durum: 'hata' }); }
  });
  /** İki hesap arasında engel var mı (g_arkadas kaydı; yalnız /g/sos'a bağlı tarafın listesi bilinir). Bekleyen teşekkür iletilirken yeniden bakılır. */
  const engelli = (a, b) => !!(secenek.sosEngelli && secenek.sosEngelli(a, b));
  /** Teşekkür çekirdeği (akış öğesi ve gölge ortak): sınırlar (günde 10, çift başına günde 1, alıcı başına 20), engel, canlı/bekleyen teslim. anahtar = günlük tekrar denetimi için öğe kimliği. Dönüş: durum metni ('gonderildi' | 'zaten' | 'tavan'). */
  async function tesekkurCek(uid, sahip, anahtar, simdi, dAd) {
    const e = { sahip }, d = { id: anahtar, ad: dAd };
      const gun = gunAnah(simdi); let ts = tsGun.get(uid); if (!ts || ts.gun !== gun) { ts = { gun, ids: new Set() }; tsGun.set(uid, ts); if (tsGun.size > 50000) for (const [k, v] of tsGun) if (v.gun !== gun) tsGun.delete(k); }
      if (ts.ids.has(d.id)) return 'zaten';
      if (ts.ids.size >= AYAR.tesekkurGun) return 'tavan';
      const cg = ciftTesGun.get(uid + '>' + e.sahip), aGun = aliciTesGun.get(e.sahip);   /* O1: aynı çifte günde 1, alıcı başına günde en çok 20 */
      if (cg === gun) return 'zaten';
      if (aGun && aGun.gun === gun && aGun.n >= AYAR.aliciGun) return 'tavan';
      ciftTesGun.set(uid + '>' + e.sahip, gun); if (ciftTesGun.size > 100000) for (const [k, v] of ciftTesGun) if (v !== gun) ciftTesGun.delete(k);
      if (aGun && aGun.gun === gun) aGun.n++; else aliciTesGun.set(e.sahip, { gun, n: 1 }); if (aliciTesGun.size > 100000) for (const [k, v] of aliciTesGun) if (v.gun !== gun) aliciTesGun.delete(k);
      ts.ids.add(d.id);
      const gu = await oyAl(uid), su = await oyAl(e.sahip);   /* ad teşekkürle DEĞİŞMEZ (ad yalnız katkıda ayarlanır) */
      const ad = gu.ad || ''; let teslim = false, dv = '';
      if (secenek.sosBagli && secenek.sosBagli(e.sahip)) {
        if (secenek.sosEngelli && secenek.sosEngelli(e.sahip, uid)) teslim = true;   /* engelli: sessizce düşer (gönderene yine 'gonderildi') */
        else {
          /* karşılıklı teklif çifti (dv = alıcının tarafı): teklif sırası g_arkadas'ta (tesekkur_goruldu → alıcıya teklif → alıcı kabul → teşekkür edene teklif) */
          const c = ciftKur(e.sahip, su.ad || '', uid, simdi);
          dv = c ? c.a.dv : dvKur(e.sahip, uid, su.ad || '', simdi);
          if (secenek.sosGonder && secenek.sosGonder(e.sahip, { t: 'tesekkur', ...(ad ? { ad } : {}), dv })) { teslim = true; istat.tesekkurCanli++; }
          else if (c) ciftSil(c);
        }
      }
      if (!teslim) { if (!dv) dv = dvKur(e.sahip, uid, su.ad || '', simdi); su.tsk = [...su.tsk, { ad, t: simdi, dv, g: uid }].slice(-AYAR.tskEnCok); if (su.ilk) kirli.add(e.sahip); istat.tesekkurBekleyen++; }
    istat.tesekkur++; return 'gonderildi';
  }
  _kopru = { tesekkurCek, engelli };
  /* SOSYAL PAKET 1: teşekkür. Gönderen bağlı hesap olmalı; akış öğesi (id) bağlı hesaba aittir (tk); kendine yok; öğe başına bir; günde en çok tesekkurGun. Hiçbir puan/ödül vermez. */
  app.post('/g/birlikte/tesekkur', async (req, res) => {
    const o = await ortak(req, res, 'tesekkur', AYAR.tesekkurDk); if (!o) return; const { d, uid } = o;
    if (typeof d.id !== 'string' || !/^[0-9a-f]{12}$/.test(d.id)) return yanit(res, 400, { ok: false, durum: 'gecersiz' });
    const ret = durum => { istat.tesekkurRet++; return yanit(res, 200, { ok: false, durum }); };
    if (!o.bagli) return ret('giris');
    try {
      const simdi = saat(); await genelAl(simdi);
      const e = akisHalka.find(x => x.id === d.id && x.t >= simdi - AYAR.akisDk * 60000);
      if (!e || !e.tk || !e.sahip || silinen.has(e.sahip)) return ret('olmaz');
      if (e.sahip === uid) return ret('kendin');
      const dur = await tesekkurCek(uid, e.sahip, d.id, simdi, d.ad); if (dur !== 'gonderildi') return ret(dur);
      yanit(res, 200, { ok: true, durum: 'gonderildi' });
    } catch (err) { console.log('[birlikte] tesekkur hata', err.message); yanit(res, 502, { ok: false, durum: 'hata' }); }
  });

  app.post('/g/birlikte/odul', async (req, res) => {
    const o = await ortak(req, res, 'odul', AYAR.odulDk); if (!o) return; const { d, uid } = o;
    const tankId = Number.isInteger(d.tankId) && d.tankId > 0 ? d.tankId : 0, E = ESIKLER.find(e => e.puan === Number(d.esik));
    if (!tankId || !E || typeof d.esik === 'object') return yanit(res, 400, { ok: false, durum: 'gecersiz' });
    try {
      const simdi = saat(); await genelAl(simdi); const u = await oyAl(uid);
      if (tankId > tk.id || (tankId === tk.id && !uzatmada())) return yanit(res, 200, { ok: false, durum: 'tank_acik' });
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
      const rzHak = !!E.kostum && (!!r.oge || r.durum === 'verildi'), rzYeni = rzHak && !u.rz.includes(tankId);   /* işaret: kostüm eşiği ilk kez alınırken (kostüm dükkândan alınmış olsa da) */ if (rzYeni) u.rz = [...u.rz, tankId].slice(-60);
      if (!kt.al.includes(E.puan)) kt.al = [...kt.al, E.puan];
      await topluYaz([{ yol: `tank_oy/${uid}_${tankId}`, veri: { p: kt.p, m: kt.m, al: kt.al, ...(u.ad ? { ad: u.ad } : {}) }, isaret: ['a_' + E.puan], str: { uid } }, ...(rzYeni ? [{ yol: 'tank_oy/' + uid, veri: oyVeri(u), str: { uid } }] : [])]); istat.yazim++;
      if (r.durum === 'verildi') {
        istat.odul[E.puan] = (istat.odul[E.puan] || 0) + 1; istat.gem += r.gem || 0;
        if (E.kostum) { if (r.oge) { istat.kostum++; console.log(`[birlikte] tank_kostum ${tankId} ${r.oge} ${uid.slice(0, 8)}`); } else istat.kostumYedek++; }
      }
      console.log(`[birlikte] ödül${r.durum === 'zaten' ? ' (zaten)' : ''} tank ${tankId} eşik ${E.puan} ${uid.slice(0, 8)}${r.gem ? ' +' + r.gem + ' gem' : ''}${r.oge ? ' +' + r.oge : ''}${kutu ? ' +kutu ' + kutu : ''}`);
      yanit(res, 200, { ok: true, durum: r.durum, tankId, esik: E.puan, gem: r.gem || 0, ...(kutu ? { kutu, kutuMiktar } : {}), ...(r.oge ? { kostum: r.oge } : {}), ...(rzHak ? { isaret: 'tank' } : {}), ...(r.cuzdanGem !== undefined ? { cuzdanGem: r.cuzdanGem } : {}) });
    } catch (e) { console.log('[birlikte] odul hata', e.message); yanit(res, 502, { ok: false, durum: 'hata' }); }
  });
  if (!secenek.zamanlayiciYok) {
    setInterval(() => { bonusCoz(Date.now()).then(() => bosalt()).then(() => tazele()).catch(() => {}); }, AYAR.yazDk * 60000).unref?.();
    process.once('SIGTERM', () => kapat().finally(() => process.exit(0)));   /* Render kapatırken: önce uçlar 503, sonra son katkılar yazılır */
  }
  return { istat, macBasla, macBitir, macAyril, macYenile, jetonBagla, gizliKuyruk, dvTuket, ciftBul, ciftSil, golgeBildir };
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
  if (u.gun !== gun) { u.gun = gun; u.gp = 0; u.dg = 0; u.gz = 0; u.grp = 0; }
  let n = AYAR.puan.galibiyet * (AYAR.puan.ozelCarpan ?? 1); if (AYAR.dogrulanmisGun > 0) n = Math.min(n, Math.max(0, AYAR.dogrulanmisGun - (u.dg || 0)));
  if (n <= 0) return;
  kt.p += n; u.dg = (u.dg || 0) + n;
  const sc = sonCagriTank(simdi), kp = sonCagriKayit(u, sc); if (tk && k.tankId === tk.id && kp) kp.p += n;
  if (tk && k.tankId === tk.id) genelePuan(tk, u, k.ip, n, k.bagli, simdi, uid);
  kirli.add(uid); istat.galibiyetBonus++;
}
/** Kapanış: yeni istekleri 503 ile reddeder (istemci kuyrukta tutar), sürmekte olanlar için kısa bekler, kirlileri yazar (en çok 8 sn). */
async function kapat() {
  kapaniyor = true;
  await new Promise(r => setTimeout(r, 300));
  const hikaye = require('./g_hikaye').bosalt().catch(() => {});   /* hikâye sayaçları ve gölge havuzu da çıkmadan yazılsın */
  await Promise.race([Promise.all([hikaye, bosalt().then(() => kirli.size || (tk && tk.fark) || eskiFark.size ? bosalt() : 0)]), new Promise(r => setTimeout(r, 8000))]);
}
/** Hesap silme (g_hesap.js; silmeden önce ve sonra): bellek kaydı ve bekleyen yazımı düşer; uid ~2 saat reddedilir (araya giren istek belgeyi geri yaratmasın). */
function unut(uid, simdi = Date.now()) {
  oyuncu.delete(uid); kirli.delete(uid); silinen.set(uid, simdi);
  if (silinen.size > 5000) for (const [k, t] of silinen) if (simdi - t > 2 * SAAT) silinen.delete(k);
}
/** Test: bellek durumunu sıfırla (süreç içi testler). */
function _sifirla() { akisHalka = []; dvKayit.clear(); tsGun.clear(); jenerikOn.clear(); jenerikIs.clear(); gyDeneme.clear(); gyDurum.yapildi = false; gyDurum.eklenen = 0; tk = null; gn = null; yukleniyor = null; kapaniyor = false; eskiFark.clear(); oyuncu.clear(); kirli.clear(); macKayit.clear(); jetonUid.clear(); aktif.clear(); ozelMaclar = []; bellek.clear(); ipSay.clear(); silinen.clear(); Object.assign(istat, yeniIstat()); }
module.exports = { uzatmada, kostumSatista, kur, kapat, unut, bosalt, tazele, botAnlik, dolmaAni, sonrakiHedef, hedefT, kostumSec, jetonBagla, macBasla, macBitir, macAyril, macYenile, macTuket, gizliKuyruk, gizliTuket, macSuruyor, bonusCoz, dvTuket, ciftBul, ciftSil, golgeBildir, golgeTesekkur, adAl, adFiltre, jenerikHazir, AYAR, VERI, ESIKLER, istat, _sifirla, _akis: () => akisHalka, _tank: () => tk, _genel: () => gn, _oyuncu: oyuncu, _kirli: kirli, _tesSifirla: () => { ciftTesGun.clear(); aliciTesGun.clear(); } };
