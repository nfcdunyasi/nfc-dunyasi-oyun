// NFC Dünyası — Okut ve Oyna yönetici paneli arka ucu (Netlify Functions + Netlify Blobs, ücretsiz plan)
// Veriler Netlify Blobs'ta "yonetim" deposunda durur: işletmeler (tema, takip, ödemeler), soru düzenlemeleri, şifre.
import { getStore } from '@netlify/blobs';
import crypto from 'node:crypto';

const KULLANICI = 'admin';
// Varsayılan şifrenin özeti (şifrenin kendisi burada yazmaz). Panelden şifre değiştirilince bu kullanılmaz.
const VARSAYILAN = { salt: 'nfc-yonetim-2026', hash: '619e541893e202b7517c5423405f1ebad3ba17f5438792ad99328bfa6f3b6c1c', it: 150000, pv: 0 };
const GUN = 864e5;
const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/;
const RGB_RE = /^\d{1,3} \d{1,3} \d{1,3}$/;
const VARS = ['gece', 'morarti', 'murekkep', 'ortu', 'limon', 'cay'];
const DURUMLAR = ['gorusme', 'tasarim', 'onay', 'qr', 'yayinda', 'durdu'];
const ARKA_ID = /^[a-f0-9]{12}$/;
const ARKA_EN_COK = 1_500_000; // bayt; panel görseli küçültüp webp'ye çevirerek yükler (genelde 150-300 KB)

const store = () => getStore({ name: 'yonetim', consistency: 'strong' });
const json = (d, st = 200, h = {}) => new Response(JSON.stringify(d), { status: st, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...h } });
const hata = (m, st = 400) => json({ hata: m }, st);
const b64u = (b) => Buffer.from(b).toString('base64url');
const pbkdf = (s, salt, it) => crypto.pbkdf2Sync(String(s), salt, it, 32, 'sha256').toString('hex');
const esit = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };

async function gizli(st) {
  let g = await st.get('gizli', { type: 'json' });
  if (!g?.k) { g = { k: crypto.randomBytes(32).toString('hex') }; await st.setJSON('gizli', g); }
  return g.k;
}
// TEK SEFERLİK şifre sıfırlama (2026-12-05-b): ilk çağrıda uygular, sonra işaret kaydı bırakır. Şifre yalnız özet olarak yazılı; girişten sonra panelden değiştirilir.
const SIFIRLA = { id: '2026-12-05-b', salt: 'a59d8c1209de8b1a', hash: 'aceebd8fb077fea4fa22accac49149588432b04fe7fa1abaad8665f6f694af84', it: 150000 };
async function sifreBilgi(st) {
  if ((await st.get('sifirla-isareti')) !== SIFIRLA.id) {
    const eski = (await st.get('sifre', { type: 'json' })) || VARSAYILAN;
    await st.setJSON('sifre', { salt: SIFIRLA.salt, it: SIFIRLA.it, hash: SIFIRLA.hash, pv: (eski.pv || 0) + 1 });
    await st.set('sifirla-isareti', SIFIRLA.id);
  }
  return (await st.get('sifre', { type: 'json' })) || VARSAYILAN;
}
function imzala(k, p) { const b = b64u(JSON.stringify(p)); return b + '.' + crypto.createHmac('sha256', k).update(b).digest('base64url'); }
async function yetki(req, st) {
  const t = (req.headers.get('authorization') || '').replace(/^Bearer /, '');
  const [b, s] = t.split('.');
  if (!b || !s) return null;
  const k = await gizli(st);
  if (!esit(crypto.createHmac('sha256', k).update(b).digest('base64url'), s)) return null;
  let p; try { p = JSON.parse(Buffer.from(b, 'base64url').toString()); } catch { return null; }
  if (!p || p.exp < Date.now()) return null;
  if (p.pv !== (await sifreBilgi(st)).pv) return null;
  return p;
}

const str = (v, n = 200) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
const sayi = (v, min, max, d = 0) => { const n = Number(v); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d; };
const tarih = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '');
function temizTema(t) {
  if (!t || typeof t !== 'object') return null;
  const vars = {};
  for (const k of VARS) { const v = str(t.vars?.[k], 11); if (!RGB_RE.test(v) || v.split(' ').some((x) => +x > 255)) throw new Error('Renk eksik: ' + k); vars[k] = v; }
  const logo = typeof t.logo === 'string' ? t.logo : '';
  if (logo && (!/^data:image\/(png|webp|jpeg);base64,[A-Za-z0-9+/=]+$/.test(logo) || logo.length > 900000)) throw new Error('Logo görseli geçersiz ya da çok büyük');
  const ig = str(t.links?.instagram, 60).replace(/^@/, '');
  const rv = str(t.links?.review, 1500);
  if (ig && !/^[A-Za-z0-9._]{1,30}$/.test(ig)) throw new Error('Instagram kullanıcı adı geçersiz');
  if (rv && !/^https:\/\/[^\s"'<>]+$/.test(rv)) throw new Error('Google yorum linki https:// ile başlamalı');
  const deco = (Array.isArray(t.deco) ? t.deco : []).map((x) => str(x, 16)).filter(Boolean).slice(0, 8);
  const sure = t.sure == null || t.sure === '' ? undefined : Math.round(sayi(t.sure, 5, 180, 30)); // masa süresi (dakika); yoksa sunucunun varsayılanı (30)
  const bekle = t.bekle == null || t.bekle === '' ? undefined : Math.round(sayi(t.bekle, 0, 720, 0)) || undefined; // süre dolunca tekrar girmeden önce beklenecek dakika
  const arka = typeof t.arka === 'string' && ARKA_ID.test(t.arka) ? t.arka : ''; // /api/arka/<kod>?v=<arka> görseli
  return { name: str(t.name, 40), tagline: str(t.tagline, 60) || 'Okut ve Oyna', shape: t.shape === 'wide' ? 'wide' : undefined, logo, links: { instagram: ig, review: rv }, vars, deco, sure, bekle, arka };
}
function temizIsletme(slug, x, eski) {
  const o = {
    slug,
    ad: str(x.ad, 60),
    yerlesik: !!(eski?.yerlesik ?? x.yerlesik),
    aktif: x.aktif !== false,
    durum: DURUMLAR.includes(x.durum) ? x.durum : 'gorusme',
    notlar: str(x.notlar, 4000),
    kisi: str(x.kisi, 80), telefon: str(x.telefon, 30), adres: str(x.adres, 200),
    odeme: { tutar: sayi(x.odeme?.tutar, 0, 1e7), gun: Math.round(sayi(x.odeme?.gun, 1, 28, 1)), baslangic: tarih(x.odeme?.baslangic), periyot: x.odeme?.periyot === 'yok' ? 'yok' : 'aylik' },
    odemeler: (Array.isArray(x.odemeler) ? x.odemeler : []).slice(0, 600).map((p) => ({ id: str(p.id, 24) || crypto.randomBytes(6).toString('hex'), tarih: tarih(p.tarih), donem: /^\d{4}-\d{2}$/.test(p.donem || '') ? p.donem : '', tutar: sayi(p.tutar, 0, 1e7), not: str(p.not, 200) })),
    tema: x.tema ? temizTema(x.tema) : null,
    olusturma: eski?.olusturma || Date.now(),
    guncelleme: Date.now(),
  };
  if (!o.ad) o.ad = o.tema?.name || slug;
  if (o.tema && !o.tema.name) o.tema.name = o.ad;
  return o;
}

// ---- istatistik (oyun sunucusu gönderir, panel okur) ----
const GUN_RE = /^\d{4}-\d{2}-\d{2}$/;
const KAYNAK_RE = /^[a-z0-9_-]{1,40}$/;
const ALANLAR = ['z', 'zt', 'zy', 'oda', 'botOda', 'oyuncu', 'pms', 'rms', 'bayt', 'g', 'i'];
const n0 = (v) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.min(n, 1e13) : 0; };
function istKat(hedef, y) { // y'yi hedefe ekle (temizleyerek)
  if (!y || typeof y !== 'object') return hedef;
  const x = hedef || { oyun: {}, saat: [] };
  for (const f of ALANLAR) if (y[f] != null) x[f] = (x[f] || 0) + n0(y[f]);
  for (const f of ['tepe', 'tepeOda']) if (y[f] != null) x[f] = Math.max(x[f] || 0, n0(y[f]));
  x.oyun ||= {}; x.saat ||= [];
  if (y.oyun && typeof y.oyun === 'object') for (const [k, v] of Object.entries(y.oyun).slice(0, 80)) if (/^[a-z0-9-]{1,40}$/.test(k)) x.oyun[k] = (x.oyun[k] || 0) + n0(v);
  if (Array.isArray(y.saat)) for (let i = 0; i < 24; i++) if (y.saat[i]) x.saat[i] = (x.saat[i] || 0) + n0(y.saat[i]);
  return x;
}
const MALIYET_VARSAYILAN = { aylikUsd: 0, dahilGb: 5, gbUsd: 0.15, kur: 50, plan: 'Free (ücretsiz)' };
function temizAyar(a) {
  const m = a?.maliyet || {};
  return { maliyet: { aylikUsd: sayi(m.aylikUsd, 0, 10000, 0), dahilGb: sayi(m.dahilGb, 0, 100000, 5), gbUsd: sayi(m.gbUsd, 0, 100, 0.15), kur: sayi(m.kur, 1, 100000, 50), plan: str(m.plan, 40) || 'Free (ücretsiz)' } };
}
async function ayarAl(st) { const a = await st.get('ayar', { type: 'json' }); return a ? temizAyar(a) : { maliyet: { ...MALIYET_VARSAYILAN } }; }

// ---- altyapı: Render ve Netlify'dan plan ve kullanım (anahtarlar yalnız ortam değişkeninde durur) ----
// RENDER_API_KEY, NETLIFY_TOKEN (Netlify ortam değişkeni, 2026-12-05 eklendi) zorunlu; RENDER_SERVIS ve NETLIFY_TAKIM verilmezse aşağıdakiler kullanılır.
const RENDER_SERVIS0 = 'srv-darromjbc2fs7389l61g', NETLIFY_TAKIM0 = 'beratsiyar04';
async function dis(url, anahtar) {
  const r = await fetch(url, { headers: { authorization: 'Bearer ' + anahtar, accept: 'application/json' }, signal: AbortSignal.timeout(12000) });
  const d = await r.json().catch(() => null);
  if (!r.ok) throw new Error((d && (d.message || d.error)) || ('HTTP ' + r.status));
  return d;
}
function seriler(d) { // Render metrik yanıtı: [{labels, unit, values:[{timestamp,value}]}]
  const a = Array.isArray(d) ? d : Array.isArray(d?.data) ? d.data : [];
  return a.map((s) => ({ birim: String(s.unit || '').toLowerCase(), v: (s.values || []).map((x) => ({ t: Date.parse(x.timestamp), v: +x.value || 0 })) }));
}
async function renderMetrik(anahtar, servis, ad, bas, son, coz) {
  const q = new URLSearchParams({ resource: servis, startTime: new Date(bas).toISOString(), endTime: new Date(son).toISOString(), resolutionSeconds: String(coz) });
  return seriler(await dis(`https://api.render.com/v1/metrics/${ad}?${q}`, anahtar));
}
async function renderBilgi() {
  const anahtar = process.env.RENDER_API_KEY || '', servis = process.env.RENDER_SERVIS || RENDER_SERVIS0;
  if (!anahtar) return { ok: false, anahtarYok: true };
  const o = { ok: true, servis };
  const s = await dis(`https://api.render.com/v1/services/${encodeURIComponent(servis)}`, anahtar);
  o.ad = s.name || servis; o.plan = s.serviceDetails?.plan || 'bilinmiyor'; o.askida = s.suspended === 'suspended'; o.bolge = s.serviceDetails?.region || '';
  const simdi = Date.now(), ayBas = Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1), h7 = simdi - 7 * GUN;
  const toplaMb = (ss) => ss.reduce((a, s) => a + s.v.reduce((b, x) => b + x.v, 0) * (s.birim.startsWith('gb') ? 1024 : s.birim.startsWith('kb') ? 1 / 1024 : s.birim === 'b' || s.birim.startsWith('byte') ? 1 / 1048576 : 1), 0);
  const tepe = (ss) => ss.reduce((a, s) => Math.max(a, ...s.v.map((x) => x.v), 0), 0);
  const ort = (ss) => { const v = ss.flatMap((s) => s.v.map((x) => x.v)); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0; };
  const mbYap = (ss) => ss.map((s) => ({ ...s, v: s.v.map((x) => ({ ...x, v: s.birim.startsWith('gb') ? x.v * 1024 : s.birim === 'b' || s.birim.startsWith('byte') ? x.v / 1048576 : s.birim.startsWith('kb') ? x.v / 1024 : x.v })) }));
  const [bAy, b7, bel, belL, cpu, cpuL] = await Promise.allSettled([
    renderMetrik(anahtar, servis, 'bandwidth', ayBas, simdi, 3600),
    renderMetrik(anahtar, servis, 'bandwidth', h7, simdi, 3600),
    renderMetrik(anahtar, servis, 'memory', h7, simdi, 3600),
    renderMetrik(anahtar, servis, 'memory-limit', h7, simdi, 3600),
    renderMetrik(anahtar, servis, 'cpu', h7, simdi, 3600),
    renderMetrik(anahtar, servis, 'cpu-limit', h7, simdi, 3600),
  ]);
  const d = (x) => (x.status === 'fulfilled' ? x.value : null);
  o.bant = d(bAy) ? { ayMb: toplaMb(d(bAy)), ayBas } : null;
  o.son7Mb = d(b7) ? toplaMb(d(b7)) : null;
  o.aktifSaat7 = d(b7) ? new Set(d(b7).flatMap((s) => s.v.filter((x) => x.v > 0.05).map((x) => Math.floor(x.t / 36e5)))).size : null;
  o.bellek = d(bel) && d(bel).length ? { tepeMb: tepe(mbYap(d(bel))), ortMb: ort(mbYap(d(bel))), limitMb: d(belL) && d(belL).length ? tepe(mbYap(d(belL))) : null } : null;
  o.islemci = d(cpu) && d(cpu).length ? { tepe: tepe(d(cpu)), ort: ort(d(cpu)), limit: d(cpuL) && d(cpuL).length ? tepe(d(cpuL)) : null } : null;
  const ilkHata = [bAy, bel, cpu].find((x) => x.status === 'rejected');
  if (ilkHata && !o.bant) o.metrikHata = String(ilkHata.reason?.message || ilkHata.reason).slice(0, 160);
  return o;
}
async function netlifyBilgi() {
  const anahtar = process.env.NETLIFY_TOKEN || '', takim = process.env.NETLIFY_TAKIM || NETLIFY_TAKIM0;
  if (!anahtar) return { ok: false, anahtarYok: true };
  const o = { ok: true, takim };
  const [hes, bw] = await Promise.allSettled([
    dis(`https://api.netlify.com/api/v1/accounts/${encodeURIComponent(takim)}`, anahtar),
    dis(`https://api.netlify.com/api/v1/accounts/${encodeURIComponent(takim)}/bandwidth`, anahtar),
  ]);
  if (hes.status === 'fulfilled') { o.plan = hes.value.type_name || hes.value.type || ''; o.planUsd = +hes.value.type_monthly_price || 0; }
  if (bw.status === 'fulfilled' && bw.value) {
    const b = bw.value; o.bant = { kullanilan: +b.used || 0, dahil: +b.included || 0, ek: +b.additional || 0, bas: b.period_start_date || null, son: b.period_end_date || null, guncel: b.last_updated_at || null };
  } else if (bw.status === 'rejected') o.bantHata = String(bw.reason?.message || bw.reason).slice(0, 160);
  if (hes.status === 'rejected' && bw.status === 'rejected') throw new Error(o.bantHata || 'Netlify yanıt vermedi');
  return o;
}
async function altyapi(st, yenile) {
  const eski = await st.get('altyapi-onbellek', { type: 'json' });
  if (!yenile && eski && Date.now() - eski.t < 10 * 60e3) return { ...eski, onbellek: true };
  const sar = async (f) => { try { return await f(); } catch (e) { return { ok: false, hata: String(e.message || e).slice(0, 200) }; } };
  const [render, netlify] = await Promise.all([sar(renderBilgi), sar(netlifyBilgi)]);
  const o = { t: Date.now(), render, netlify };
  await st.setJSON('altyapi-onbellek', o);
  return o;
}

// TEK SEFERLİK (2026-12-05-f): panelde kayıtlı Cajun Corner temasının renklerini amber palete çevirir; logo, emoji ve linkler korunur.
const CAJUN_GOC = { id: '2026-12-05-f', vars: { gece: '196 112 10', morarti: '140 72 8', murekkep: '44 24 6', ortu: '255 251 238', limon: '255 205 40', cay: '100 42 6' } };
async function cajunGoc(st) {
  if ((await st.get('goc-cajun')) === CAJUN_GOC.id) return;
  const x = await st.get('isletme/cajun-corner', { type: 'json' });
  if (x?.tema) { x.tema.vars = { ...(x.tema.vars || {}), ...CAJUN_GOC.vars }; await st.setJSON('isletme/cajun-corner', x); }
  await st.set('goc-cajun', CAJUN_GOC.id);
}
async function hepsi(st) {
  const { blobs } = await st.list({ prefix: 'isletme/' });
  const out = await Promise.all(blobs.map((b) => st.get(b.key, { type: 'json' })));
  return out.filter(Boolean);
}

export default async (req, context) => {
  const url = new URL(req.url);
  const yol = url.pathname.replace(/^\/api\/?/, '').replace(/\/+$/, '').split('/');
  const st = store();
  const m = req.method;
  try {
    // ---- herkese açık: oyun sayfası ve oyun sunucusu okur ----
    if (m === 'GET' && yol[0] === 'tema' && yol[1]) {
      const slug = decodeURIComponent(yol[1]).toLowerCase();
      if (!SLUG_RE.test(slug)) return hata('yok', 404);
      if (slug === 'cajun-corner') await cajunGoc(st);
      const x = await st.get('isletme/' + slug, { type: 'json' });
      const ch = { 'cache-control': 'public, max-age=0, must-revalidate', 'netlify-cdn-cache-control': 'public, s-maxage=60, stale-while-revalidate=600' };
      if (!x || (!x.tema && x.aktif !== false)) return json({ slug, yok: true }, 404, ch);
      return json({ slug, aktif: x.aktif !== false, tema: x.aktif !== false ? x.tema : null }, 200, ch);
    }
    if (m === 'GET' && yol[0] === 'arka' && yol[1]) {
      const slug = decodeURIComponent(yol[1]).toLowerCase(), id = url.searchParams.get('v') || '';
      if (!SLUG_RE.test(slug) || !ARKA_ID.test(id)) return hata('yok', 404);
      const g = await st.getWithMetadata(`arka/${slug}/${id}`, { type: 'arrayBuffer' });
      if (!g?.data) return hata('yok', 404);
      const tip = /^image\/(webp|jpeg|png)$/.test(g.metadata?.tip || '') ? g.metadata.tip : 'image/webp';
      const uzun = 'public, max-age=31536000, immutable'; // adres görsel değişince değişir (?v=)
      return new Response(g.data, { status: 200, headers: { 'content-type': tip, 'cache-control': uzun, 'netlify-cdn-cache-control': uzun } });
    }
    if (m === 'GET' && yol[0] === 'sezon') {
      const x = (await st.get('sezon', { type: 'json' })) || {};
      return json({ yilbasi: !!x.yilbasi }, 200, { 'cache-control': 'public, max-age=0, must-revalidate', 'netlify-cdn-cache-control': 'public, s-maxage=30, stale-while-revalidate=60' });
    }
    if (m === 'GET' && yol[0] === 'sorular') {
      const s = (await st.get('sorular', { type: 'json' })) || {};
      return json({ banks: s });
    }
    if (m === 'POST' && yol[0] === 'istat') {
      const beklenen = process.env.ISTAT_ANAHTAR || '';
      if (!beklenen) return hata('istatistik anahtarı tanımlı değil', 503);
      if (!esit(req.headers.get('x-istat-anahtar') || '', beklenen)) return hata('yetkisiz', 401);
      const b = await req.json().catch(() => null);
      if (!b || typeof b.gun !== 'object') return hata('veri yok');
      const gunler = Object.keys(b.gun).filter((g) => GUN_RE.test(g)).slice(0, 4);
      for (const g of gunler) {
        const k = 'istat/' + g, eski = (await st.get(k, { type: 'json' })) || {};
        for (const [src, y] of Object.entries(b.gun[g] || {}).slice(0, 300)) {
          if (!KAYNAK_RE.test(src)) continue;
          eski[src] = istKat(eski[src], y);
        }
        await st.setJSON(k, eski);
      }
      const a = b.anlik && typeof b.anlik === 'object' ? { t: n0(b.anlik.t), oyuncu: n0(b.anlik.oyuncu), oda: n0(b.anlik.oda), kaynak: Object.fromEntries(Object.entries(b.anlik.kaynak || {}).filter(([k]) => KAYNAK_RE.test(k)).slice(0, 300).map(([k, v]) => [k, n0(v)])) } : null;
      await st.setJSON('istat-son', { t: Date.now(), surum: str(b.surum, 40), anlik: a });
      return json({ ok: true });
    }
    // ---- giriş ----
    if (m === 'POST' && yol[0] === 'giris') {
      const ip = crypto.createHash('sha256').update(String(context?.ip || req.headers.get('x-nf-client-connection-ip') || '?')).digest('hex').slice(0, 16);
      const dk = 'deneme/' + ip, d = (await st.get(dk, { type: 'json' })) || { n: 0, t: Date.now() };
      if (Date.now() - d.t > 15 * 60e3) { d.n = 0; d.t = Date.now(); }
      if (d.n >= 8) return hata('Çok fazla hatalı deneme. 15 dakika sonra tekrar dene.', 429);
      const b = await req.json().catch(() => ({}));
      const sb = await sifreBilgi(st);
      const ok = str(b.kullanici, 40).toLowerCase() === KULLANICI && esit(pbkdf(b.sifre ?? '', sb.salt, sb.it), sb.hash);
      if (!ok) { d.n++; await st.setJSON(dk, d); return hata('Kullanıcı adı ya da şifre yanlış', 401); }
      await st.delete(dk);
      return json({ token: imzala(await gizli(st), { u: KULLANICI, exp: Date.now() + 30 * GUN, pv: sb.pv }) });
    }
    // ---- buradan sonrası giriş ister ----
    if (!(await yetki(req, st))) return hata('Oturum süresi doldu, tekrar giriş yap', 401);

    if (m === 'GET' && yol[0] === 'yonetim') {
      await cajunGoc(st);
      return json({ isletmeler: await hepsi(st), sorular: (await st.get('sorular', { type: 'json' })) || {}, ayar: await ayarAl(st), sezon: { yilbasi: !!(await st.get('sezon', { type: 'json' }))?.yilbasi } });
    }
    if (m === 'GET' && yol[0] === 'altyapi') return json(await altyapi(st, url.searchParams.get('yenile') === '1'));
    if (m === 'GET' && yol[0] === 'istat') {
      const bas = url.searchParams.get('bas') || '', son = url.searchParams.get('son') || '';
      if (!GUN_RE.test(bas) || !GUN_RE.test(son) || bas > son) return hata('tarih aralığı geçersiz');
      const { blobs } = await st.list({ prefix: 'istat/' });
      const keys = blobs.map((b) => b.key).filter((k) => { const g = k.slice(6); return g >= bas && g <= son; }).sort().slice(-400);
      const vals = await Promise.all(keys.map((k) => st.get(k, { type: 'json' })));
      const gunler = {}; keys.forEach((k, i) => { if (vals[i]) gunler[k.slice(6)] = vals[i]; });
      return json({ gunler, son: (await st.get('istat-son', { type: 'json' })) || null });
    }
    if (m === 'PUT' && yol[0] === 'sezon') {
      const b = await req.json().catch(() => ({}));
      const x = { yilbasi: b.yilbasi === true, t: Date.now() };
      await st.setJSON('sezon', x);
      return json({ yilbasi: x.yilbasi });
    }
    if (m === 'PUT' && yol[0] === 'ayar') {
      const b = await req.json().catch(() => ({}));
      const a = temizAyar(b);
      await st.setJSON('ayar', a);
      return json(a);
    }
    if (m === 'PUT' && yol[0] === 'arka' && yol[1]) {
      const slug = decodeURIComponent(yol[1]).toLowerCase();
      if (!SLUG_RE.test(slug)) return hata('QR kodu geçersiz');
      const b = await req.json().catch(() => ({}));
      const mm = /^data:(image\/(?:webp|jpeg|png));base64,([A-Za-z0-9+/=]+)$/.exec(typeof b.gorsel === 'string' ? b.gorsel : '');
      if (!mm) return hata('Görsel okunamadı');
      const veri = Buffer.from(mm[2], 'base64');
      if (veri.length > ARKA_EN_COK) return hata('Görsel çok büyük');
      const id = crypto.createHash('sha256').update(veri).digest('hex').slice(0, 12);
      await st.set(`arka/${slug}/${id}`, veri, { metadata: { tip: mm[1], t: Date.now() } });
      // bu işletmenin eski, kullanılmayan görsellerini sil (kayıtlı olan ve yeni yüklenen kalır)
      const kayitli = (await st.get('isletme/' + slug, { type: 'json' }))?.tema?.arka;
      const { blobs } = await st.list({ prefix: `arka/${slug}/` });
      await Promise.all(blobs.map((x) => x.key.split('/').pop()).filter((k) => k !== id && k !== kayitli).map((k) => st.delete(`arka/${slug}/${k}`)));
      return json({ arka: id, bayt: veri.length });
    }
    if (yol[0] === 'isletme' && yol[1]) {
      const slug = decodeURIComponent(yol[1]).toLowerCase();
      if (!SLUG_RE.test(slug)) return hata('QR kodu sadece küçük harf, rakam ve tire içerebilir');
      const k = 'isletme/' + slug, eski = await st.get(k, { type: 'json' });
      if (m === 'DELETE') { await st.delete(k); return json({ ok: true }); }
      if (m === 'PUT') {
        const b = await req.json();
        if (b.yeni && eski) return hata('Bu QR kodu başka bir işletmede kullanılıyor, başka bir kod seç');
        let o; try { o = temizIsletme(slug, b, eski); } catch (e) { return hata(e.message); }
        await st.setJSON(k, o);
        return json(o);
      }
    }
    if (m === 'PUT' && yol[0] === 'sorular') {
      const b = await req.json();
      const id = str(b.id, 80);
      if (!/^[a-z-]+\/[A-Z_]+$/.test(id)) return hata('banka geçersiz');
      const s = (await st.get('sorular', { type: 'json' })) || {};
      const hide = (Array.isArray(b.hide) ? b.hide : []).map((x) => str(x, 16)).filter(Boolean).slice(0, 5000);
      const add = (Array.isArray(b.add) ? b.add : []).slice(0, 2000);
      if (JSON.stringify(add).length > 400000) return hata('Çok fazla eklenen soru var');
      if (!hide.length && !add.length) delete s[id]; else s[id] = { hide, add, t: Date.now() };
      await st.setJSON('sorular', s);
      return json({ ok: true, [id]: s[id] || null });
    }
    if (m === 'POST' && yol[0] === 'sifre') {
      const b = await req.json();
      const sb = await sifreBilgi(st);
      if (!esit(pbkdf(b.eski ?? '', sb.salt, sb.it), sb.hash)) return hata('Mevcut şifre yanlış');
      const y = String(b.yeni ?? '');
      if (y.length < 8) return hata('Yeni şifre en az 8 karakter olmalı');
      const salt = crypto.randomBytes(16).toString('hex'), it = 150000, pv = (sb.pv || 0) + 1;
      await st.setJSON('sifre', { salt, it, hash: pbkdf(y, salt, it), pv });
      return json({ token: imzala(await gizli(st), { u: KULLANICI, exp: Date.now() + 30 * GUN, pv }) });
    }
    return hata('Bulunamadı', 404);
  } catch (e) {
    return hata('Sunucu hatası: ' + (e?.message || e), 500);
  }
};

export const config = { path: '/api/*' };
