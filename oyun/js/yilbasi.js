// Yılbaşı modu: yönetici panelinden açılıp kapanır (/api/sezon). Açıkken ana menü ve lobi yılbaşı süsleriyle
// ve yılbaşı müziğiyle açılır; oyunların kendi ekranları değişmez. Süsler her temanın kendi renklerine göre seçilir.
// Önizleme: adrese ?yilbasi=1 (ya da 0) eklenirse yalnız o açılışta geçerli olur, telefona kaydedilmez.
const ANAHTAR = 'oyun-yilbasi';
const kok = document.documentElement;
const zorla = ((q) => (q === '1' ? true : q === '0' ? false : null))(new URLSearchParams(location.search).get('yilbasi'));
let acikMi = zorla ?? (() => { try { return localStorage.getItem(ANAHTAR) === '1'; } catch { return false; } })();
kok.toggleAttribute('data-yilbasi', acikMi);

export const acik = () => acikMi;

// Panelin son ayarını al; değiştiyse sayfayı yeniden çizdir
export function baslat(degisti) {
  if (zorla !== null) return;
  fetch('/api/sezon', { cache: 'no-cache' })
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => {
      if (!d || typeof d.yilbasi !== 'boolean') return;
      try { localStorage.setItem(ANAHTAR, d.yilbasi ? '1' : '0'); } catch { /* gizli sekme */ }
      if (d.yilbasi === acikMi) return;
      acikMi = d.yilbasi;
      kok.toggleAttribute('data-yilbasi', acikMi);
      degisti?.();
    })
    .catch(() => {});
}

// Ekim-Aralık: gelen yıl; Ocak'tan sonra: içinde bulunulan yıl
const bugun = new Date();
export const yil = bugun.getMonth() >= 9 ? bugun.getFullYear() + 1 : bugun.getFullYear();
const yeniYilaGirildi = bugun.getMonth() < 9;
export const baslik = () => (yeniYilaGirildi ? 'Yeni yıl,<br><b>yeni oyunlar!</b>' : 'Yeni yıla<br><b>oyunla gir!</b>');

/* ---------------- Temaya göre renkler ---------------- */
const rgb = (s) => String(s || '').split(' ').map(Number);
function hsl([r, g, b]) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, s, l];
}
const AMPUL = [['#ff3b47', 356], ['#ffd23f', 46], ['#35d07f', 146], ['#4fc3ff', 199], ['#ff7ad9', 318], ['#fff3c4', -1]];
const fark = (a, b) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));
// Kurdele rengi arka planla çakışmasın (kırmızı/turuncu temada yeşil, diğerlerinde kırmızı); ampullerden arka plana benzeyen çıkar
export function renkler(vars) {
  const [h, s] = hsl(rgb(vars?.gece || '108 71 255'));
  const sicak = s > 0.25 && (h >= 300 || h <= 48);
  const ampul = AMPUL.filter(([, ah]) => ah < 0 || s < 0.25 || fark(ah, h) > 28).map(([c]) => c);
  return { vurgu: sicak ? '#16a34a' : '#e3262f', ampul: ampul.length >= 4 ? ampul : AMPUL.map(([c]) => c) };
}

/* ---------------- Arka planda süzülenler: işletmenin yiyecekleri yılbaşı süsleriyle karışık ---------------- */
const SUS = ['❄️', '🎄', '🎁', '⭐', '☃️', '🎅', '✨', '🔔'];
export function karisik(yemek) {
  const y = (yemek || []).filter(Boolean);
  if (!y.length) return SUS;
  return ['❄️', y[0], '🎄', '🎁', y[1] || y[0], '⭐', '☃️', y[2] || y[0], '🎅', '✨'];
}
let sonYemek = null;
export function ucusanlar(yemek) {
  sonYemek = yemek;
  const liste = karisik(yemek);
  document.querySelectorAll('#bgfx i').forEach((n, k) => {
    const v = liste[k % liste.length];
    if (acikMi) {
      if (n.dataset.ybV !== n.textContent) n.dataset.ybEski = n.textContent; // başkası (parti.js, tema) değiştirdiyse onu sakla
      if (n.textContent !== v) n.textContent = v;
      n.dataset.ybV = v;
    } else if (n.dataset.ybV !== undefined) {
      n.textContent = n.dataset.ybEski || '';
      delete n.dataset.ybV;
      delete n.dataset.ybEski;
    }
  });
}
// parti.js işletmenin yiyeceklerini sayfa yüklenince koyar; yılbaşı karışımı ondan sonra da geçerli kalsın
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => ucusanlar(sonYemek));

/* ---------------- Süsler (HTML) ---------------- */
// Noel Baba şapkası: logonun sol üstüne, çıkartma çizgisiyle
export const sapka = (cls = '') => `<svg class="yb-sapka ${cls}" viewBox="0 0 120 100" aria-hidden="true">
  <path class="yb-c" d="M14 72C15 38 37 9 66 8c25-1 41 15 45 38l-11 5c-2-11-9-18-17-19 9 13 16 26 20 40z" fill="#e3262f"/>
  <path d="M27 63c1-19 13-37 30-44" fill="none" stroke="#ff7d7d" stroke-width="5" stroke-linecap="round" opacity=".8"/>
  <rect class="yb-c" x="6" y="62" width="108" height="28" rx="14" fill="#fff"/>
  <path d="M20 82q40 7 80 0" fill="none" stroke="#dbe4ee" stroke-width="4" stroke-linecap="round"/>
  <circle class="yb-c" cx="107" cy="50" r="12" fill="#fff"/></svg>`;

// Logoyu şapkalı sarmalayıcıya al (yuvarlak, geniş ya da standart Okut ve Oyna logosu)
export const logo = (html, tur) => (acikMi ? `<span class="yb-logo yb-${tur}">${html}${sapka()}</span>` : html);

// Işık zinciri: dalgalı tel, temaya göre renkli ampuller, sırayla yanıp söner
export function isiklar(vars) {
  const { ampul } = renkler(vars), n = 4, w = 100;
  let tel = 'M0 6', amp = '', k = 0;
  for (let i = 0; i < n; i++) {
    const x0 = i * w;
    tel += ` Q${x0 + w / 2} 44 ${x0 + w} 6`;
    for (const t of [0.17, 0.5, 0.83]) {
      const x = (1 - t) ** 2 * x0 + 2 * (1 - t) * t * (x0 + w / 2) + t * t * (x0 + w);
      const y = 6 + 2 * (1 - t) * t * 38, egim = Math.atan2(76 * (1 - 2 * t), 100) * 57.3 * 0.55, c = ampul[k % ampul.length];
      amp += `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${egim.toFixed(1)})"><g class="yb-amp" style="animation-delay:${(-(k * 0.37) % 2.4).toFixed(2)}s">
        <circle class="yb-isil" cx="0" cy="17" r="14" fill="url(#yb-p${k % ampul.length})"/><rect class="yb-c" x="-4.5" y="-1" width="9" height="8" rx="2"/>
        <path class="yb-c" d="M-6 7c-1.5 9 2 16 6 19 4-3 7.5-10 6-19z" fill="${c}"/><path d="M-2.5 10c-.6 4 .3 7 1.6 9" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" opacity=".7"/></g></g>`;
      k += 1;
    }
  }
  return `<div class="yb-isik" aria-hidden="true"><svg viewBox="0 0 400 58" preserveAspectRatio="xMidYMin meet">
    <defs>${ampul.map((c, i) => `<radialGradient id="yb-p${i}"><stop offset="0" stop-color="${c}" stop-opacity=".95"/><stop offset=".45" stop-color="${c}" stop-opacity=".45"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`).join('')}</defs>
    <path class="yb-tel" d="${tel}" fill="none"/>${amp}</svg></div>`;
}

// Kartların üstünde birikmiş kar
export const karBirikintisi = () => `<svg class="yb-kar" viewBox="0 0 300 32" preserveAspectRatio="none" aria-hidden="true"><path d="M0 20V13C8 4 22 2 34 7c10-6 28-7 40-1 12-6 30-5 40 1 12-5 32-5 42 1 12-7 32-7 42-1 12-5 32-5 42 1 12-6 32-6 42 0 8-4 16-2 18 6v7q-15 4-30 0h-6c0 10-10 10-10 2q-20-4-40 1c2 11-12 11-12 1q-28-4-58 0c4 8-6 8-6 0q-25-3-52 0c4 10-8 10-6 0q-26-3-48 0z"/></svg>`;

export const kurdele = (vars) => `<p class="yb-kurdele" style="--yb-vurgu:${renkler(vars).vurgu}"><span aria-hidden="true">❄</span> Mutlu Yıllar ${yil} <span aria-hidden="true">❄</span></p>`;

/* ---------------- Kar yağışı (arka plan ile içerik arasında, yalnız ana menü ve lobide) ---------------- */
let kar = null;
export function karYagsin(on) {
  if (!on) {
    if (kar) { cancelAnimationFrame(kar.raf); removeEventListener('resize', kar.boyut); kar.cv.remove(); kar = null; }
    return;
  }
  if (kar) return;
  const cv = document.createElement('canvas');
  cv.id = 'yb-yagis';
  cv.setAttribute('aria-hidden', 'true');
  const bg = document.getElementById('bgfx');
  if (bg) bg.after(cv); else document.body.prepend(cv);
  const g = cv.getContext('2d');
  const sakin = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let W = 0, H = 0, taneler = [];
  const yeni = (ust) => {
    const r = 1.1 + Math.random() ** 2 * 2.6;
    return { x: Math.random() * W, y: ust ? -10 - Math.random() * 40 : Math.random() * H, r, a: 0.45 + r / 7, vy: 16 + r * 13 + Math.random() * 10, s: Math.random() * 6.28, sx: 8 + Math.random() * 18 };
  };
  const boyut = () => {
    const d = Math.min(2, devicePixelRatio || 1);
    W = innerWidth; H = innerHeight;
    cv.width = Math.round(W * d); cv.height = Math.round(H * d);
    g.setTransform(d, 0, 0, d, 0, 0);
    const n = Math.max(28, Math.min(90, Math.round((W * H) / 7500)));
    while (taneler.length < n) taneler.push(yeni(false));
    taneler.length = n;
    if (sakin) ciz(0);
  };
  const ciz = (dt) => {
    g.clearRect(0, 0, W, H);
    g.fillStyle = '#fff';
    for (const p of taneler) {
      p.y += p.vy * dt;
      p.s += dt * 0.9;
      if (p.y > H + 8) Object.assign(p, yeni(true));
      g.globalAlpha = p.a;
      g.beginPath();
      g.arc(p.x + Math.sin(p.s) * p.sx * 0.5, p.y, p.r, 0, 6.283);
      g.fill();
    }
    g.globalAlpha = 1;
  };
  let son = performance.now();
  const dongu = (t) => {
    const dt = Math.min(0.05, (t - son) / 1000);
    son = t;
    ciz(dt);
    kar.raf = requestAnimationFrame(dongu);
  };
  kar = { cv, raf: 0, boyut };
  addEventListener('resize', boyut);
  boyut();
  if (!sakin) kar.raf = requestAnimationFrame(dongu);
}
