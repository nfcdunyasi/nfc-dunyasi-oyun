// Render ve Netlify kullanımından "paketi yükselt / düşür / böyle kalsın" önerisi çıkarır.
// Fiyatlar 2026-12 itibarıyla Render ve Netlify fiyat sayfalarından; değişirse buradan güncellenir.

export const RENDER_PLANLAR = [
  { ad: 'free', etiket: 'Free (ücretsiz)', usd: 0, ramMb: 512, cpu: 0.1 },
  { ad: 'starter', yeni: '0.5c-512mb', etiket: 'Starter', usd: 7, ramMb: 512, cpu: 0.5 },
  { ad: 'standard', yeni: '1c-2g', etiket: 'Standard', usd: 25, ramMb: 2048, cpu: 1 },
  { ad: 'pro', yeni: '2c-4g', etiket: 'Pro', usd: 85, ramMb: 4096, cpu: 2 },
  { ad: 'pro_plus', yeni: '4c-8g', etiket: 'Pro Plus', usd: 175, ramMb: 8192, cpu: 4 },
  { ad: 'pro_max', yeni: '4c-16g', etiket: 'Pro Max', usd: 225, ramMb: 16384, cpu: 4 },
  { ad: 'pro_ultra', yeni: '8c-32g', etiket: 'Pro Ultra', usd: 450, ramMb: 32768, cpu: 8 },
];
export const NETLIFY_PLANLAR = [
  { ad: 'Free', usd: 0, kredi: 300 },
  { ad: 'Personal', usd: 9, kredi: 1000 },
  { ad: 'Pro', usd: 20, kredi: 3000 },
];

const SEVIYE = { tamam: 0, izle: 1, dusur: 1, yukselt: 2, hata: 1 };
const gunSayisi = (t) => new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate();

// d: /api/altyapi yanıtı; m: maliyet ayarı {dahilGb, gbUsd, kur}; yayinda: yayındaki işletme sayısı
export function altyapiYorum(d, m = {}, yayinda = 0, simdi = new Date()) {
  const kur = +m.kur || 50, dahilGb = m.dahilGb ?? 5, gbUsd = m.gbUsd ?? 0.15;
  const R = d?.render || {}, N = d?.netlify || {};
  const out = { render: { maddeler: [] }, netlify: { maddeler: [] }, kur };

  // ---------- Render
  const r = out.render;
  if (R.anahtarYok) { r.seviye = 'hata'; r.baslik = 'Render anahtarı girilmemiş'; r.maddeler.push('Netlify ortam değişkenlerine RENDER_API_KEY eklenince burada canlı veri görünür.'); }
  else if (!R.ok) { r.seviye = 'hata'; r.baslik = 'Render’a ulaşılamadı'; r.maddeler.push(R.hata || 'Bilinmeyen hata'); }
  else {
    const i = RENDER_PLANLAR.findIndex((p) => p.ad === R.plan || p.yeni === R.plan), p = RENDER_PLANLAR[i] || { ad: R.plan, etiket: R.plan, usd: 0, ramMb: 0 };
    r.plan = p; r.planUsd = p.usd;
    // veri trafiği (çalışma alanı kotası)
    const gecen = Math.max(1, simdi.getDate() - 1 + simdi.getHours() / 24), ayGun = gunSayisi(simdi);
    const ayGb = R.bant ? R.bant.ayMb / 1024 : null;
    // ay sonu tahmini: şimdiye kadarki + kalan günler × son 7 günün günlük ortalaması (ay başında abartmasın)
    const gunluk = R.son7Mb != null ? R.son7Mb / 1024 / 7 : (ayGb != null ? ayGb / gecen : 0);
    const tahminGb = ayGb == null ? null : ayGb + gunluk * Math.max(0, ayGun - gecen);
    r.ayGb = ayGb; r.tahminGb = tahminGb; r.dahilGb = dahilGb;
    r.asimUsd = tahminGb == null ? 0 : Math.max(0, tahminGb - dahilGb) * gbUsd;
    r.toplamUsd = p.usd + r.asimUsd;
    const bel = R.bellek, cpu = R.islemci;
    const limitMb = bel?.limitMb || p.ramMb || null;
    r.bellekOran = bel && limitMb ? bel.tepeMb / limitMb : null;
    r.cpuOran = cpu && (cpu.limit || p.cpu) ? cpu.ort / (cpu.limit || p.cpu) : null;
    r.cpuTepeOran = cpu && (cpu.limit || p.cpu) ? cpu.tepe / (cpu.limit || p.cpu) : null;
    const sonraki = RENDER_PLANLAR[i + 1], onceki = i > 1 ? RENDER_PLANLAR[i - 1] : null;

    if (R.askida) { r.seviye = 'yukselt'; r.baslik = 'Sunucu askıya alınmış'; r.maddeler.push('Render panelinden sunucuyu yeniden başlat; oyunlar şu an açılmıyor.'); }
    else if (p.ad === 'free') {
      const yogun = (R.aktifSaat7 || 0) >= 15 || yayinda >= 3;
      r.seviye = yogun ? 'yukselt' : 'tamam';
      r.baslik = yogun ? 'Starter’a geçme zamanı' : 'Ücretsiz plan şimdilik yetiyor';
      r.hedef = yogun ? RENDER_PLANLAR[1] : null;
      r.maddeler.push(`Ücretsiz planda sunucu 15 dk boş kalınca uyuyor; QR’ı okutan ilk müşteri yaklaşık 1 dakika bekliyor.`);
      if (R.aktifSaat7 != null) r.maddeler.push(`Son 7 günde ${R.aktifSaat7} saat oyun oynandı.`);
      if (yogun) r.maddeler.push(`Starter (7 $ ≈ ${tl(7 * kur)}/ay) uyumaz, müşteri beklemez. Yayında ${yayinda} işletme var.`);
      else r.maddeler.push('Satışlar başlayıp işletme sayısı 3’ü geçince Starter’a geç.');
    } else if ((r.bellekOran != null && r.bellekOran >= 0.85) || (r.cpuOran != null && r.cpuOran >= 0.7)) {
      r.seviye = 'yukselt'; r.hedef = sonraki || null;
      r.baslik = sonraki ? `${sonraki.etiket}’a yükselt` : 'En büyük plandasın';
      if (r.bellekOran >= 0.85) r.maddeler.push(`Bellek tepe noktası %${pct(r.bellekOran)}: dolarsa sunucu yeniden başlar ve oyunlar kopar.`);
      if (r.cpuOran >= 0.7) r.maddeler.push(`İşlemci ortalaması %${pct(r.cpuOran)}: oyunlar takılmaya başlar.`);
      if (sonraki) r.maddeler.push(`${sonraki.etiket}: ${sonraki.usd} $ ≈ ${tl(sonraki.usd * kur)}/ay (fark +${tl((sonraki.usd - p.usd) * kur)}).`);
    } else if (onceki && r.bellekOran != null && r.bellekOran < 0.35 && (r.cpuTepeOran ?? 0) < 0.4 && (bel.tepeMb * 1.6) <= onceki.ramMb) {
      r.seviye = 'dusur'; r.hedef = onceki;
      r.baslik = `${onceki.etiket}’a düşürebilirsin`;
      r.maddeler.push(`Son 7 günde bellek en fazla %${pct(r.bellekOran)}, işlemci en fazla %${pct(r.cpuTepeOran || 0)} kullanıldı.`);
      r.maddeler.push(`${onceki.etiket} ile ayda ${tl((p.usd - onceki.usd) * kur)} tasarruf.`);
    } else if ((r.bellekOran ?? 0) >= 0.7 || (r.cpuTepeOran ?? 0) >= 0.9) {
      r.seviye = 'izle'; r.baslik = 'Sınıra yaklaşıyor, takipte kal';
      r.maddeler.push(`Bellek tepe %${pct(r.bellekOran || 0)}, işlemci tepe %${pct(r.cpuTepeOran || 0)}.`);
    } else {
      r.seviye = 'tamam'; r.baslik = 'Paket uygun';
      if (r.bellekOran != null) r.maddeler.push(`Bellek tepe %${pct(r.bellekOran)}, işlemci ortalama %${pct(r.cpuOran || 0)}.`);
      else r.maddeler.push('Bellek ve işlemci verisi henüz gelmedi.');
    }
    if (tahminGb != null && tahminGb > dahilGb) {
      if (SEVIYE[r.seviye] < 1) r.seviye = 'izle';
      r.maddeler.push(`Bu ay tahmini ${gb(tahminGb)} veri; ${gb(dahilGb)} kotayı aşan kısım ≈ ${tl(r.asimUsd * kur)} ek ücret.`);
    }
    if (R.metrikHata) r.maddeler.push('Kullanım verisi alınamadı: ' + R.metrikHata);
  }

  // ---------- Netlify
  const n = out.netlify;
  if (N.anahtarYok) { n.seviye = 'hata'; n.baslik = 'Netlify anahtarı girilmemiş'; n.maddeler.push('Netlify ortam değişkenlerine NETLIFY_TOKEN eklenince burada canlı veri görünür.'); }
  else if (!N.ok) { n.seviye = 'hata'; n.baslik = 'Netlify’a ulaşılamadı'; n.maddeler.push(N.hata || 'Bilinmeyen hata'); }
  else {
    const planAd = N.plan || 'Free', np = NETLIFY_PLANLAR.find((x) => planAd.toLowerCase().startsWith(x.ad.toLowerCase())) || { ad: planAd, usd: N.planUsd || 0 };
    n.plan = np; n.planUsd = N.planUsd || np.usd; n.toplamUsd = n.planUsd;
    const b = N.bant;
    if (b && b.dahil > 0) {
      const bas = b.bas ? Date.parse(b.bas) : null, son = b.son ? Date.parse(b.son) : null;
      const oranZaman = bas && son && son > bas ? Math.min(1, Math.max(0.03, (simdi - bas) / (son - bas))) : null;
      n.oran = b.kullanilan / b.dahil; n.tahminOran = oranZaman ? n.oran / oranZaman : n.oran;
      const erken = oranZaman != null && oranZaman < 0.2; // dönemin ilk günlerinde tahmine güvenme, şimdiki orana bak
      const karar = erken ? n.oran * 2 : n.tahminOran;
      n.kullanilanGb = b.kullanilan / 1e9; n.dahilGb = b.dahil / 1e9; n.donemSon = son;
      const sonraki = NETLIFY_PLANLAR[NETLIFY_PLANLAR.findIndex((x) => x.ad === np.ad) + 1];
      if (karar >= 0.9) {
        n.seviye = 'yukselt'; n.hedef = sonraki || null;
        n.baslik = 'Bu ay kota bitebilir';
        n.maddeler.push(`Kota bitince Netlify’daki bütün siteler (oyun, Düğün Planla, Randevu Vaktim) dönem sonuna kadar durur.`);
        if (sonraki) n.maddeler.push(`${sonraki.ad} planı: ${sonraki.usd} $ ≈ ${tl(sonraki.usd * kur)}/ay, ${sonraki.kredi.toLocaleString('tr-TR')} kredi.`);
      } else if (karar >= 0.6) { n.seviye = 'izle'; n.baslik = 'Kotanın çoğu kullanılacak'; }
      else { n.seviye = 'tamam'; n.baslik = np.usd ? 'Paket uygun' : 'Ücretsiz plan yetiyor'; }
      n.maddeler.unshift(`Bu dönem ${gb(n.kullanilanGb)} / ${gb(n.dahilGb)} kullanıldı (%${pct(n.oran)}); bu hızla dönem sonunda %${pct(n.tahminOran)}.`);
      if (n.seviye !== 'yukselt' && np.usd && !erken && n.tahminOran < 0.25) { n.seviye = 'dusur'; n.baslik = 'Daha küçük plan yeterli olabilir'; }
    } else {
      n.seviye = 'izle'; n.baslik = 'Kullanım bilgisi gelmedi';
      n.maddeler.push(N.bantHata ? 'Netlify kullanım verisi vermedi: ' + N.bantHata : 'Netlify bu plan için kullanım sayısı vermiyor.');
      n.maddeler.push('Kesin değeri Netlify’da Usage & billing sayfasından görebilirsin.');
    }
  }
  out.toplamUsd = (r.toplamUsd || 0) + (n.toplamUsd || 0);
  out.seviye = [r.seviye, n.seviye].reduce((a, s) => (SEVIYE[s] > SEVIYE[a] ? s : a), 'tamam');
  return out;
}

function pct(x) { return Math.round((x || 0) * 100); }
function gb(x) { return x < 1 ? `${Math.round(x * 1024)} MB` : `${x.toLocaleString('tr-TR', { maximumFractionDigits: x < 10 ? 1 : 0 })} GB`; }
export function tl(x) { return new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 }).format(Math.round(x)) + ' ₺'; }
