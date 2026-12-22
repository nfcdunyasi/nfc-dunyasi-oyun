// Halı Saha — 3D halı saha maçı (NFC Dünyası Oyun)
// Kurye Yarışı'nın küçük WebGL motorunu ve masa karakterlerini kullanır: oyuncu her oyunda aynı görünür (burada formayla).
// Top yolu çekirdekte deterministik: sunucu vuruşu onaylar, telefon topu kendi hesaplar. Kendi futbolcunu telefon yürütür,
// diğerleri (insan, bot, kaleci) sunucudan gelen durumdan yumuşatılarak çizilir.
import { _eng } from './kuryeYarisi.js?v=2026-12-05-d';
import { _masa } from './masa3d.js?v=2026-12-05-d';
const { limb, brandInfo, ctx2d, placeLabels, EmoteUI, aoOn, detailOn, drawToon, postFX, KIT, shadowBegin, shadowCast, shadowEnd, autoRes, sfx, clamp, lerp, esc, hexRGB, C, shade, M, makeGL, MB, freeMesh, makeTexture, useProg, drawMesh, drawSky, drawDynamic, emitSoft, TOD, Res, Snd, pcol, vibrate, ONE3, injectStyle, medal } = _eng();
let MA = null;
const masa = () => MA || (MA = _masa());

// ==HS== Halı Saha çekirdeği. Sunucu ve telefon AYNI kodu çalıştırır (w/hs/core.js'ten iki dosyaya kopyalanır).
// Saha: x boyuna (−x: Kırmızı kalesi, +x: Mavi kalesi), z enine, y yukarı. Halı saha kafesi: kenarlar duvar, top seker,
// taç ve korner yok. Top fiziği sabit adımla (1/120 sn) ilerler ve adımda yalnız + − × ÷ ile Math.sqrt kullanılır:
// her tarayıcıda bit bit aynı sonuç çıkar. Vuruş anındaki durum (t0, konum, hız) gönderilir, herkes topun yolunu kendi hesaplar.
const HS = (() => {
  const HX = 20, HZ = 12.5;                 // duvarların iç yüzü (yarı boy / yarı en, m)
  const GW = 5, GH = 2.1, GD = 1.5;         // kale ağzı eni, yüksekliği, derinliği
  const PR = 0.065;                         // direk / üst direk yarıçapı
  const CR = 3;                             // köşe kavisi yarıçapı
  const BR = 0.17;                          // top yarıçapı (okunaklı olsun diye gerçeğinden biraz iri)
  const GRAV = 11.5;
  const DT = 1 / 120, STEP_MS = 1000 / 120;
  const ROOF = 13;                          // kafesin tavanı
  const E_WALL = 0.58, E_POST = 0.62, E_GND = 0.52, ROLL = 2.4;
  const REACH = 0.7, REACH_Y = 1.25, CTRL_V = 17.5;  // topu kontrol: yatay erim, en yüksek, en hızlı top
  const KREACH = 0.95;                      // kalecinin erimi
  const PRAD = 0.42, FOOT = 0.5;            // oyuncu gövde yarıçapı; sürerken topun ayaktan uzaklığı
  const RUN = 6.6, RUN_B = 5.9, ACC = 34;   // koşu, topla koşu (m/s), ivme (m/s²)
  const SLIDE_V = 9.5, SLIDE_DEC = 14, SLIDE_T = 0.5, SLIDE_REC = 0.42;
  const BOX_D = 6, BOX_W = 7.5, CC = 3.2;   // kaleci alanı derinliği ve yarı eni; orta yuvarlak
  const KEEP_X = HX - 0.85;                 // kalecinin çizgi önündeki yeri
  const r4 = (v) => Math.round(v * 1e4) / 1e4;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  // Topun bir adımı. b = [x, y, z, vx, vy, vz, falso]. Dönen: olay bitleri (1 duvar, 2 direk, 4 file, 8 zıplama)
  // Zemin maç başında sabitlenir. 0 eski istemciler, 1 kuru, 2 ıslak, 3 karlı.
  const TURF = [
    { roll: ROLL, bounce: E_GND, skid: 0.9 },
    { roll: 2.4, bounce: 0.53, skid: 0.92 },
    { roll: 1.85, bounce: 0.43, skid: 0.97 },
    { roll: 3.25, bounce: 0.32, skid: 0.82 },
  ];
  function surfaceOf(wx, startAt) {
    if (wx >= 1 && wx <= 3) return wx;
    const k = Math.floor(startAt / 1000) % 20;
    return k < 5 ? 2 : k < 8 ? 3 : 1;
  }
  function step(b, surface = 0) {
    const turf = TURF[surface];
    let x = b[0], y = b[1], z = b[2], vx = b[3], vy = b[4], vz = b[5], sp = b[6];
    let ev = 0;
    const ground = y === BR && vy === 0;
    const v = Math.sqrt(vx * vx + vy * vy + vz * vz);
    const kd = 1 - DT * (0.05 + 0.011 * v);
    vx *= kd; vy *= kd; vz *= kd;
    if (ground) {
      const hv = Math.sqrt(vx * vx + vz * vz);
      if (hv > 0) {
        const nv = hv - turf.roll * DT;
        if (nv > 0) { const k = nv / hv; vx *= k; vz *= k; } else { vx = 0; vz = 0; }
      }
      sp *= 1 - 4 * DT;
    } else {
      vy -= GRAV * DT;
      sp *= 1 - 0.8 * DT;
    }
    if (sp !== 0) {
      // falso: yatay hıza dik ivme (kavisli şut); yerde zayıf
      const k = (ground ? 0.25 : 1) * sp * DT;
      const ax = -vz * k, az = vx * k;
      vx += ax; vz += az;
      if (sp < 1e-4 && sp > -1e-4) sp = 0;
    }
    x += vx * DT; y += vy * DT; z += vz * DT;
    if (y < BR) {
      y = BR;
      if (vy < -1.5) {
        // Sert inişlerde daha çok enerji kaybı. Yan falso zemine değince yönü de etkiler.
        const impact = surface ? clamp((-vy - 1.5) / 10, 0, 1) : 0;
        const turn = sp * impact * 0.12, keep = turf.skid - 0.065 * impact;
        const oldX = vx;
        vx = (vx - vz * turn) * keep;
        vz = (vz + oldX * turn) * keep;
        vy = -vy * (turf.bounce - 0.09 * impact);
        sp *= 0.5; ev |= 8;
      } else vy = 0;
    }
    if (y > ROOF - BR) { y = ROOF - BR; if (vy > 0) vy = -vy * 0.4; ev |= 1; }
    const sx = x < 0 ? -1 : 1, sz = z < 0 ? -1 : 1;
    let ax = x * sx, az = z * sz;
    if (ax > HX - CR && az > HZ - CR) {
      const cx = sx * (HX - CR), cz = sz * (HZ - CR);
      const dx = x - cx, dz = z - cz;
      const d = Math.sqrt(dx * dx + dz * dz);
      if (d > CR - BR) {
        const nx = dx / d, nz = dz / d;
        x = cx + nx * (CR - BR); z = cz + nz * (CR - BR);
        const vn = vx * nx + vz * nz;
        if (vn > 0) { vx -= (1 + E_WALL) * vn * nx; vz -= (1 + E_WALL) * vn * nz; vx *= 0.94; vz *= 0.94; sp *= 0.5; ev |= 1; }
        ax = x * sx; az = z * sz;
      }
    } else {
      if (az > HZ - BR) { z = sz * (HZ - BR); az = HZ - BR; if (vz * sz > 0) { vz = -vz * E_WALL; vx *= 0.92; sp *= 0.5; ev |= 1; } }
      if (ax <= HX) {
        // uç duvar (kale ağzı hariç)
        if (ax > HX - BR && !(az < GW / 2 && y < GH)) { x = sx * (HX - BR); ax = HX - BR; if (vx * sx > 0) { vx = -vx * E_WALL; vz *= 0.92; sp *= 0.5; ev |= 1; } }
      } else {
        // kalenin içi: arka, yan ve üst file topu yutar
        if (ax > HX + GD - BR) { x = sx * (HX + GD - BR); ax = HX + GD - BR; if (vx * sx > 0) { vx = -vx * 0.05; vy *= 0.45; vz *= 0.45; sp = 0; ev |= 4; } }
        if (az > GW / 2 - BR) { z = sz * (GW / 2 - BR); az = GW / 2 - BR; if (vz * sz > 0) { vz = -vz * 0.08; vx *= 0.55; sp = 0; ev |= 4; } }
        if (y > GH - BR) { y = GH - BR; if (vy > 0) { vy = -vy * 0.14; vx *= 0.7; ev |= 4; } }
      }
    }
    // direkler ve üst direk
    if (ax > HX - BR - PR - 0.05 && ax < HX + BR + PR + 0.05) {
      const px = sx * HX;
      if (y < GH + PR) {
        for (let k = -1; k <= 1; k += 2) {
          const pz = k * GW / 2;
          const dx = x - px, dz = z - pz;
          const d2 = dx * dx + dz * dz, R = BR + PR;
          if (d2 < R * R && d2 > 1e-12) {
            const d = Math.sqrt(d2), nx = dx / d, nz = dz / d;
            x = px + nx * R; z = pz + nz * R;
            const vn = vx * nx + vz * nz;
            if (vn < 0) { vx -= (1 + E_POST) * vn * nx; vz -= (1 + E_POST) * vn * nz; sp *= 0.3; ev |= 2; }
          }
        }
      }
      if ((z < 0 ? -z : z) < GW / 2) {
        const dx = x - px, dy = y - GH;
        const d2 = dx * dx + dy * dy, R = BR + PR;
        if (d2 < R * R && d2 > 1e-12) {
          const d = Math.sqrt(d2), nx = dx / d, ny = dy / d;
          x = px + nx * R; y = GH + ny * R;
          const vn = vx * nx + vy * ny;
          if (vn < 0) { vx -= (1 + E_POST) * vn * nx; vy -= (1 + E_POST) * vn * ny; sp *= 0.3; ev |= 2; }
        }
      }
    }
    b[0] = x; b[1] = y; b[2] = z; b[3] = vx; b[4] = vy; b[5] = vz; b[6] = sp;
    return ev;
  }
  const atRest = (b) => b[3] === 0 && b[4] === 0 && b[5] === 0 && b[1] === BR;
  // gol: topun tamamı çizgiyi geçti (−1: −x kalesi = Kırmızı'nın kalesi → Mavi'ye gol; +1 tersi)
  function goalSide(b) {
    const ax = b[0] < 0 ? -b[0] : b[0], az = b[2] < 0 ? -b[2] : b[2];
    if (ax > HX + BR && az < GW / 2 && b[1] < GH) return b[0] < 0 ? -1 : 1;
    return 0;
  }

  // Bir top yolunun (segment) üzerinde gezinme: istenen adıma ilerler; geri gitmek gerekirse 32 adımda bir alınan kayıttan başlar.
  class Track {
    constructor() { this.seg = null; this.n = 0; this.b = [0, BR, 0, 0, 0, 0, 0]; this.cps = []; this.ev = 0; }
    set(seg, surface = 0) { this.surface = surface; this.seg = seg; this.n = 0; this.b = seg.s.slice(); this.cps = [this.b.slice()]; this.ev = 0; }
    nAt(t) { const n = Math.floor((t - this.seg.t0) * 0.12); return n > 0 ? n : 0; }
    to(N) {
      if (N > 120 * 90) N = 120 * 90;
      if (N < this.n) { const k = Math.min(this.cps.length - 1, N >> 5); this.b = this.cps[k].slice(); this.n = k << 5; }
      let ev = 0;
      while (this.n < N) {
        if (atRest(this.b)) { this.n = N; break; }
        ev |= step(this.b, this.surface);
        this.n += 1;
        if ((this.n & 31) === 0 && (this.n >> 5) === this.cps.length) this.cps.push(this.b.slice());
      }
      this.ev |= ev;
      return this.b;
    }
    // t anı (ms, sunucu saati) için iki adım arası yumuşak konum: out = [x, y, z, vx, vy, vz]
    at(t, out) {
      const f = (t - this.seg.t0) * 0.12;
      const N = f > 0 ? Math.floor(f) : 0, fr = f > 0 ? f - N : 0;
      const a = this.to(N);
      out[0] = a[0]; out[1] = a[1]; out[2] = a[2]; out[3] = a[3]; out[4] = a[4]; out[5] = a[5];
      if (fr > 0 && !atRest(a)) {
        const c = a.slice();
        step(c, this.surface);
        out[0] += (c[0] - a[0]) * fr; out[1] += (c[1] - a[1]) * fr; out[2] += (c[2] - a[2]) * fr;
      }
      return out;
    }
  }

  // Dizilişler (Kırmızı için, −x kendi yarı alanı; Mavi aynalanır). [x / HX, z / HZ]
  const FORM = {
    3: [[-0.62, 0], [-0.3, -0.48], [-0.3, 0.48]],
    4: [[-0.64, -0.36], [-0.64, 0.36], [-0.36, 0], [-0.16, 0.12]],
    5: [[-0.66, -0.42], [-0.66, 0.42], [-0.44, 0], [-0.2, -0.5], [-0.2, 0.5]],
    6: [[-0.68, -0.48], [-0.68, 0.48], [-0.5, 0], [-0.3, -0.5], [-0.3, 0.5], [-0.14, 0.08]],
  };
  const dirOf = (team) => (team ? -1 : 1);               // hücum yönü (x)
  const slotOf = (team, n, k) => {
    const F = FORM[clamp(n, 3, 6)], s = F[k % F.length], d = dirOf(team);
    return [s[0] * HX * d, s[1] * HZ * 0.82 * (team ? -1 : 1)];
  };

  // Yerden pas: d metre öteye en az vEnd hızla varacak ilk hız ve varış süresi (topun kendi fiziğiyle hesaplanmış tablo)
  // Yalnız oynanan zeminlerin tablolarını oluştur. Farklı odaların zemini bağımsızdır.
  const passTables = [];
  function passTable(surface) {
    if (passTables[surface]) return passTables[surface];
    const L = [];
    for (let v = 3; v <= 30.01; v += 0.5) {
      const x0 = -HX + BR + 0.01, b = [x0, BR, 0, v, 0, 0, 0], pts = [];
      for (let i = 1; i <= 1500; i++) { step(b, surface); if (i % 4 === 0) pts.push([b[0] - x0, b[3], i * DT]); if (b[3] <= 0.02 || b[0] > HX - 1) break; }
      L.push({ v, pts });
    }
    passTables[surface] = L;
    return L;
  }
  function passV(d, vEnd = 4.5, surface = 0) {
    const table = passTable(surface);
    for (const row of table) {
      const pts = row.pts;
      if (!pts.length || pts[pts.length - 1][0] < d) continue;
      let lo = 0, hi = pts.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (pts[mid][0] < d) lo = mid + 1; else hi = mid;
      }
      const p = pts[lo], prev = pts[lo - 1];
      const x0 = prev ? prev[0] : 0;
      const k = clamp((d - x0) / Math.max(1e-6, p[0] - x0), 0, 1);
      if (lerpN(prev ? prev[1] : row.v, p[1], k) >= vEnd) {
        return { v: row.v, t: lerpN(prev ? prev[2] : 0, p[2], k) };
      }
    }
    const last = table[table.length - 1];
    return { v: last.v, t: d / last.v };
  }
  // Havadan pası alıcının önüne indir. Uçuş, yatay sürüklenme ve yerçekimi
  // step ile aynı sırada hesaplanır. Deneme sırasında saha kenarlarını yok say.
  function loft(d, time) {
    const frames = Math.round(clamp(time, 0.55, 1.78) / DT), t = frames * DT;
    let vh = d / t, vy = GRAV * t * 0.5;
    for (let i = 0; i < 4; i++) {
      let x = 0, h = 0, vx = vh, up = vy;
      for (let j = 0; j < frames; j++) {
        const drag = 1 - DT * (0.05 + 0.011 * Math.sqrt(vx * vx + up * up));
        vx *= drag; up = up * drag - GRAV * DT;
        x += vx * DT; h += up * DT;
      }
      vh = clamp(vh + (d - x) / t, 0, 27);
      vy = clamp(vy + (0.12 - h) / t, 0, 11.8);
    }
    return { vh, vy, t };
  }

  // Hedef noktaya (yükseklik dahil) giden vuruşun dikey hızını iki denemede ayarlar (botların şutu, aşırtma pas)
  function aimVy(x0, z0, tx, ty, tz, vh, sp = 0, vyGuess = 2, surface = 0) {
    const dx = tx - x0, dz = tz - z0, d = Math.sqrt(dx * dx + dz * dz) || 1;
    const ux = dx / d, uz = dz / d;
    let vy = vyGuess;
    for (let it = 0; it < 3; it++) {
      const b = [x0, BR, z0, ux * vh, vy, uz * vh, sp];
      let yAt = null;
      for (let i = 0; i < 600; i++) {
        step(b, surface);
        const p = (b[0] - x0) * ux + (b[2] - z0) * uz;
        if (p >= d) { yAt = b[1]; break; }
        if (atRest(b)) break;
      }
      if (yAt === null) { vy += 1.5; continue; }
      vy += (ty - yAt) * (vh / d) * 0.9;
      vy = clamp(vy, 0, 14);
    }
    return vy;
  }

  // Çalım hareketleri (sunucu botlar için, telefon kendi oyuncusu ve topun görüntüsü için aynı betiği kullanır).
  // k: step makas (aldatıp çaprazdan çıkış), roll topu yana çekip o yana çıkış, drag topu tabanla geri çekip dönüş.
  // out = [koşu açısı, hız, bakış açısı, topun f0'a göre ilerisi, sağı]
  const SKILL = { step: 0.6, roll: 0.56, drag: 0.62 };
  const ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const angW = (a) => { let d = a % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
  function skillAt(k, ts, f0, ex, side, out) {
    const dE = k === 'drag' ? (Math.abs(angW(ex - f0)) > 3.1 ? side * Math.PI : angW(ex - f0)) : angW(ex - f0);
    let mv, v, fc, ba, bs;
    if (k === 'step') {
      if (ts < 0.3) { mv = f0; v = 1.3; fc = f0; ba = 0.42; bs = 0; }
      else {
        const u = ss(0.3, 0.42, ts), r = 0.42 + 0.5 * u, q = dE * u;
        mv = ex; v = 1.3 + (RUN_B * 1.2 - 1.3) * ss(0.3, 0.4, ts); fc = f0 + q; ba = Math.cos(q) * r; bs = Math.sin(q) * r;
      }
    } else if (k === 'roll') {
      if (ts < 0.08) { mv = f0; v = 2; fc = f0; ba = 0.42; bs = 0; }
      else if (ts < 0.38) { const u = ss(0.08, 0.2, ts); mv = f0 + side * Math.PI / 2; v = 3.4; fc = f0; ba = 0.42 - 0.12 * u; bs = side * 0.4 * u * (1 - 0.5 * ss(0.24, 0.38, ts)); }
      else { const u = ss(0.38, 0.48, ts), r = 0.3 + 0.25 * u, q = dE * u; mv = ex; v = RUN_B * 1.12; fc = f0 + q; ba = lerpN(0.3, Math.cos(q) * r, u); bs = lerpN(side * 0.2, Math.sin(q) * r, u); }
    } else {
      const u = ss(0.05, 0.34, ts), w = ss(0.3, 0.44, ts);
      mv = ts < 0.38 ? f0 : f0 + dE; v = ts < 0.38 ? 1.4 * (1 - ss(0, 0.15, ts)) : RUN_B * 1.05 * ss(0.38, 0.5, ts);
      fc = f0 + dE * ss(0.1, 0.38, ts);
      const da = 0.42 - 0.95 * u, ds = side * 0.14 * Math.sin(Math.PI * u);
      ba = lerpN(da, Math.cos(dE) * 0.5, w); bs = lerpN(ds, Math.sin(dE) * 0.5, w);
    }
    out[0] = mv; out[1] = v; out[2] = fc; out[3] = ba; out[4] = bs;
    return out;
  }
  const lerpN = (a, b, t) => a + (b - a) * t;

  // Hedefe (x, y, z) varan vuruş: topun gerçek fiziğiyle (sürtünme, falso, sekme) deneme atışları, sapmayı düzelt
  function solveKick(P, T, vh, sp = 0, surface = 0) {
    const dx = T[0] - P[0], dz = T[2] - P[2], d = Math.sqrt(dx * dx + dz * dz) || 1, ux = dx / d, uz = dz / d;
    let a = Math.atan2(dz, dx);
    const tt = d / vh;
    let vy = (T[1] - P[1]) / tt + 0.5 * GRAV * tt;
    const b = [0, 0, 0, 0, 0, 0, 0], vh0 = vh;
    for (let it = 0; it < 6; it++) {
      b[0] = P[0]; b[1] = P[1]; b[2] = P[2]; b[3] = Math.cos(a) * vh; b[4] = vy; b[5] = Math.sin(a) * vh; b[6] = sp;
      let n = 0, hit = false, best = -1e9, qx = 0, qy = 0, qz = 0;
      while (n < 480) {
        step(b, surface); n++;
        const al = (b[0] - P[0]) * ux + (b[2] - P[2]) * uz;
        if (al > best) { best = al; qx = b[0]; qy = b[1]; qz = b[2]; }
        if (al >= d) { hit = true; break; }
        if (al < best - 0.4) break;   // direğe / fileye / duvara çarpıp döndü: en ileri noktayla düzelt
      }
      if (!hit && best < d * 0.6) { if (vh < vh0 * 1.25) { vh *= 1.08; continue; } break; }
      if (!hit) { b[0] = qx; b[1] = qy; b[2] = qz; }
      const ey = T[1] - b[1], el = (T[0] - b[0]) * -uz + (T[2] - b[2]) * ux;
      if (Math.abs(ey) < 0.03 && Math.abs(el) < 0.03) break;
      vy = clamp(vy + ey / Math.max(0.12, n * DT), -8, 11.5);
      a += Math.atan2(el, d);
    }
    return [P[0], P[1], P[2], Math.cos(a) * vh, vy, Math.sin(a) * vh, sp];
  }

  // Oyuncu ivmesi (ağırlık): istenen hıza yaklaşırken hızlanma, fren ve dönüş ayrı sınırlanır.
  // Yavaşken her yöne çevik; depar hızında dönüş yayı genişler, ters yöne fren anlık değildir (FIFA/PES "momentum").
  // e: { vx, vz } yerinde güncellenir; k: ivme çarpanı (sendeleme 0,3)
  function steer(e, wx, wz, dt, k = 1) {
    const vx = e.vx, vz = e.vz, v = Math.sqrt(vx * vx + vz * vz);
    const ax = wx - vx, az = wz - vz, al = Math.sqrt(ax * ax + az * az);
    if (al < 1e-6) { e.vx = wx; e.vz = wz; return; }
    if (v < 1.2) {
      const amax = ACC * dt * k;
      if (al > amax) { e.vx = vx + (ax / al) * amax; e.vz = vz + (az / al) * amax; } else { e.vx = wx; e.vz = wz; }
      return;
    }
    const ux = vx / v, uz = vz / v, q = v / RUN, q2 = q > 1 ? 1 : q * q;
    let at = ax * ux + az * uz, an = az * ux - ax * uz;
    const tUp = ACC * 0.9 * dt * k, tDn = ACC * (1 - 0.24 * q2) * dt * k, nM = ACC * (1 - 0.5 * q2) * dt * k;
    if ((at >= 0 ? at <= tUp : -at <= tDn) && (an < 0 ? -an : an) <= nM) { e.vx = wx; e.vz = wz; return; }
    at = at >= 0 ? (at > tUp ? tUp : at) : (at < -tDn ? -tDn : at);
    an = an > nM ? nM : an < -nM ? -nM : an;
    e.vx = vx + ux * at - uz * an;
    e.vz = vz + uz * at + ux * an;
  }

  // Aşırtma: top ~3 m tepe yapıp hedefte (kale çizgisinde yt yüksekliğinde) aşağı iner; yakından kısa "kaşık"
  function chip(bx, bz, tx, tz, yt, surface = 0) {
    const dx = tx - bx, dz = tz - bz, d = Math.sqrt(dx * dx + dz * dz);
    const vh = clamp(d / 1.18, 6, 16.5);
    return solveKick([bx, BR, bz], [tx, yt, tz], vh, 0, surface);
  }

  // Topu süren oyuncunun ayağındaki top
  const feet = (x, z, f, out) => { out[0] = x + Math.cos(f) * FOOT; out[1] = BR; out[2] = z + Math.sin(f) * FOOT; return out; };
  // kayma: t sn sonra başlangıçtan uzaklık
  const slideS = (t) => { const q = clamp(t, 0, SLIDE_T); return SLIDE_V * q - 0.5 * SLIDE_DEC * q * q; };
  // oyuncunun girebileceği alan (duvarların içi; kale ağzına biraz girebilir)
  function clampP(p) {
    const lim = HX - 0.35, limZ = HZ - 0.35;
    if (p[2] > limZ) p[2] = limZ; else if (p[2] < -limZ) p[2] = -limZ;
    const ax = Math.abs(p[0]), az = Math.abs(p[2]);
    if (az < GW / 2 - 0.3) { if (ax > HX + 0.6) p[0] = Math.sign(p[0]) * (HX + 0.6); }
    else if (ax > lim) p[0] = Math.sign(p[0]) * lim;
    // köşe kavisi
    const sx = Math.sign(p[0]) || 1, sz = Math.sign(p[2]) || 1;
    if (Math.abs(p[0]) > HX - CR && Math.abs(p[2]) > HZ - CR) {
      const cx = sx * (HX - CR), cz = sz * (HZ - CR), dx = p[0] - cx, dz = p[2] - cz, d = Math.hypot(dx, dz), R = CR - 0.35;
      if (d > R) { p[0] = cx + (dx / d) * R; p[2] = cz + (dz / d) * R; }
    }
    return p;
  }

  return {
    HX, HZ, GW, GH, GD, PR, CR, BR, GRAV, DT, STEP_MS, ROOF, REACH, REACH_Y, CTRL_V, KREACH, PRAD, FOOT, RUN, RUN_B, ACC,
    SLIDE_V, SLIDE_DEC, SLIDE_T, SLIDE_REC, BOX_D, BOX_W, CC, KEEP_X,
    r4, clamp, step, surfaceOf, loft, atRest, goalSide, Track, FORM, dirOf, slotOf, passV, aimVy, feet, slideS, clampP, SKILL, skillAt, solveKick, steer, chip,
  };
})();
// ==/HS==

const TAU = Math.PI * 2;
const INTERP = 105;                  // uzaktaki oyuncular bu kadar ms geriden (yumuşak) çizilir
const AV_S = 1.06;                   // futbolcu ölçeği
const WIND = { shot: 150, lob: 120, pass: 90, thru: 95, clear: 150, throw: 300 };   // vuruş öncesi geri çekiş (ms)
const TEAM = [
  { n: 'Kırmızı', ns: 'Kırmızılar', hex: '#e8463c', dark: '#a52219', trim: '#ffffff', short: '#f4f4f2', sock: '#e8463c', css: '#ff5a4e' },
  { n: 'Mavi', ns: 'Maviler', hex: '#2f74ea', dark: '#173d93', trim: '#dff1ff', short: '#15265c', sock: '#2f74ea', css: '#4b8dff' },
];
const KEEPER = [{ hex: '#c7f03c', dark: '#6f9a12', trim: '#1e2a10', short: '#1e2a10', sock: '#c7f03c', glove: '#f6f6f0' }, { hex: '#ffae2e', dark: '#b0620a', trim: '#2a1a08', short: '#2a1a08', sock: '#ffae2e', glove: '#f6f6f0' }];
const HAIR_FIX = { cap: 'short', beanie: 'short' };
// krampon: [ana, şerit, taban] — oyuncuya göre değişir (marka yok)
const BOOTS = [['#15161b', '#f2f2ee', '#f2f2ee'], ['#f4f4f0', '#15161b', '#1c1d22'], ['#e9f53a', '#15161b', '#15161b'], ['#ff6a2a', '#15161b', '#f4f4f0'], ['#2457ff', '#f4f4f0', '#f4f4f0'], ['#15161b', '#ff3b5c', '#ff3b5c'], ['#c9ccd2', '#2457ff', '#1c1d22']];
const bootsOf = (look, c, num) => BOOTS[(look & 7) - 1] || BOOTS[(c * 5 + num) % BOOTS.length];
const angLerp = (a, b, t) => { let d = ((b - a + Math.PI) % TAU + TAU) % TAU - Math.PI; return a + d * t; };
const sst = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const hsh = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
const mixh = (a, b, t) => { const A = hexRGB(a), B = hexRGB(b); return [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t]; };
const rgba = (rgb, e = 0) => [rgb[0], rgb[1], rgb[2], e];

/* ============================ ışık ve gökyüzü ============================ */
// Gece maçı: projektörler "güneş" yerine geçer (yukarıdan, güçlü, beyaz), gökyüzü koyu lacivert ve yıldızlı.
// Akşam maçı: ufukta son turuncu ışık, projektörler yine açık.
const SKY = [
  Object.assign({}, TOD[2], { name: 'Gece', top: '#04081a', hor: '#182650', fog: '#0f1734', sunC: [0.98, 0.96, 0.9], sunD: [0.3, 0.9, 0.32], sky: [0.27, 0.3, 0.42], gnd: [0.12, 0.12, 0.15], night: 1, fogR: [60, 190], stars: 1, glowS: 0.2, lampC: [0, 0, 0], warm: [1.0, 0.74, 0.42] }),
  Object.assign({}, TOD[1], { name: 'Akşam', top: '#1d2563', hor: '#f08a5a', fog: '#6a4a62', sunC: [0.98, 0.9, 0.8], sunD: [-0.28, 0.9, 0.34], sky: [0.42, 0.38, 0.5], gnd: [0.22, 0.18, 0.2], night: 0.7, fogR: [70, 200], stars: 0, glowS: 1.2, lampC: [0, 0, 0], warm: [1.0, 0.74, 0.42] }),
];

/* ============================ dokular ============================ */
const FONT = "'Bricolage Grotesque', 'Arial Black', system-ui, sans-serif";
function repTex(X, cv, repeat = true, format = X.gl.RGBA) {
  const gl = X.gl, t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.texImage2D(gl.TEXTURE_2D, 0, format, format, gl.UNSIGNED_BYTE, cv);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  const w = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, w);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, w);
  if (X.aniso) gl.texParameterf(gl.TEXTURE_2D, X.aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(X.aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 1));
  return t;
}
// file dokusu: ince düğümlü kare ağ (saydam zemin)
function netCanvas(a = 1, n = 128, cells = 6, w = 2.2) {
  const cv = document.createElement('canvas');
  cv.width = n; cv.height = n;
  const g = cv.getContext('2d');
  g.clearRect(0, 0, n, n);
  g.strokeStyle = '#fff'; g.globalAlpha = a; g.lineWidth = w;
  const st = n / cells;
  for (let i = 0; i <= cells; i++) {
    g.beginPath(); g.moveTo(i * st, 0); g.lineTo(i * st, n); g.stroke();
    g.beginPath(); g.moveTo(0, i * st); g.lineTo(n, i * st); g.stroke();
  }
  g.globalAlpha = Math.min(1, a * 1.2);
  g.fillStyle = '#fff';
  for (let i = 0; i <= cells; i++) for (let j = 0; j <= cells; j++) { g.beginPath(); g.arc(i * st, j * st, w * 0.9, 0, TAU); g.fill(); }
  return cv;
}
// reklam panoları (8 pano: 4 sütun × 2 satır, her biri 512×128)
function adsCanvas(brand, logoCv, img) {
  const cv = document.createElement('canvas');
  cv.width = 2048; cv.height = 256;
  const g = cv.getContext('2d');
  const W = 512, H = 128;
  const fit = (t, mw, s, wgt = 800) => { do { g.font = `${wgt} ${s}px ${FONT}`; s -= 2; } while (g.measureText(t).width > mw && s > 12); };
  const panel = (i, bg, fn) => {
    const x = (i % 4) * W, y = Math.floor(i / 4) * H;
    g.save(); g.beginPath(); g.rect(x, y, W, H); g.clip();
    if (Array.isArray(bg)) { const gr = g.createLinearGradient(x, y, x + W, y + H); gr.addColorStop(0, bg[0]); gr.addColorStop(1, bg[1]); g.fillStyle = gr; } else g.fillStyle = bg;
    g.fillRect(x, y, W, H);
    fn(x, y);
    g.restore();
  };
  const txt = (x, y, t, col, s, dy = 0, mw = 440) => { g.fillStyle = col; g.textAlign = 'center'; g.textBaseline = 'middle'; fit(t, mw, s); g.fillText(t, x + W / 2, y + H / 2 + dy); };
  // LED panoların kenarlarında metin yerine takım renklerinde yön çizgileri.
  const ribbon = (i, label, accent) => panel(i, ['#112744', '#081327'], (x, y) => {
    g.translate(x + W / 2, y + H / 2);
    for (const d of [-1, 1]) {
      g.save(); g.scale(d, 1);
      for (let k = 0; k < 3; k++) {
        const u = 200 + k * 23;
        g.strokeStyle = accent; g.lineWidth = 14; g.globalAlpha = 1 - 0.26 * k;
        g.beginPath(); g.moveTo(u + 25, -64); g.lineTo(u, 0); g.lineTo(u + 25, 64); g.stroke();
      }
      g.restore();
    }
    txt(-W / 2, -H / 2, label, '#f4fbff', 71, 3, 350);
  });
  ribbon(0, 'OKUT VE OYNA', '#50efcb');
  ribbon(1, 'HALI SAHA', '#71afff');
  panel(2, brand.box, (x, y) => {
    if (img || brand.logo) {
      g.drawImage(logoCv, x + 10, y + 4, 120, 120);
      txt(x + 70, y, brand.name.toLocaleUpperCase('tr'), brand.ink, 60, 2, 330);
    } else txt(x, y, 'NFC DÜNYASI', brand.ink, 72, 4);
  });
  ribbon(3, 'FAIR PLAY', '#ff5465');
  ribbon(4, 'GOL GOL GOL!', '#ffd23f');
  panel(5, '#0a162a', (x, y) => { txt(x, y, 'nfcdunyasi.com', '#ffd23f', 64, 4); });
  ribbon(6, 'MASADA OYNA', '#50efcb');
  panel(7, brand.box, (x, y) => {
    g.drawImage(logoCv, x + W / 2 - 60, y + 4, 120, 120);
    g.drawImage(logoCv, x + 24, y + 24, 80, 80);
    g.drawImage(logoCv, x + W - 104, y + 24, 80, 80);
  });
  return cv;
}
// Maç saati hem HUD'da hem kale üstlerindeki tek ortak dokuda aynı kuralla ilerler.
function matchSeconds(v, now) {
  const run = v.sub === 'live' || v.sub === 'ko' || v.sub === 'fk';
  const ms = v.cl || 0;
  return Math.ceil(clamp(ms - (run ? now - (v.ct || now) : 0), 0, ms) / 1000);
}
const matchTime = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

// Saat şeridi ortalanır. Aynı üst ve alt boşluk WebGL'deki Y dönüşünü de karşılar.
function paintScore(cv, a, b, time, golden, full) {
  const g = cv.getContext('2d');
  g.fillStyle = '#071326'; g.fillRect(0, 0, cv.width, cv.height);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  if (full) {
    for (let i = 0; i < 2; i++) {
      const x = i ? 422 : 0;
      g.fillStyle = TEAM[i].hex; g.fillRect(x, 0, 90, 128);
      g.fillStyle = TEAM[i].css; g.fillRect(i ? 506 : 0, 0, 6, 128);
      g.fillStyle = '#ffffff'; g.font = `900 36px ${FONT}`;
      g.fillText(i ? 'MAV' : 'KIR', x + 45, 66, 80);
      g.font = `900 96px ${FONT}`; g.fillText(i ? b : a, i ? 372 : 140, 67, 86);
    }
  }
  g.fillStyle = golden ? '#ffc537' : '#77f4d2';
  g.font = `800 50px ${FONT}`; g.fillText(time, cv.width / 2, cv.height / 2 + 2, 135);
  if (full) {
    g.fillRect(202, 12, 108, 4); g.fillRect(202, 112, 108, 4);
  }
}

function updateScore(gl, board, v, sec) {
  const a = v.sc?.[0] ?? 0, b = v.sc?.[1] ?? 0, golden = !!v.gg;
  const prev = board.scoreState;
  const full = !prev || prev.a !== a || prev.b !== b || prev.golden !== golden;
  if (!full && prev.sec === sec) return;
  const cv = full ? board.scoreCv : board.clockCv;
  const x = (board.scoreCv.width - cv.width) / 2, y = (board.scoreCv.height - cv.height) / 2;
  paintScore(cv, a, b, matchTime(sec), golden, full);
  gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, gl.RGBA, gl.UNSIGNED_BYTE, cv);
  gl.generateMipmap(gl.TEXTURE_2D);
  board.scoreState = { a, b, golden, sec };
}

/* ============================ saha modelleri ============================ */
const { HX, HZ, GW, GH, GD, PR, CR, BR, BOX_D, CC } = HS;
// saha sınırı (köşeleri yuvarlak dikdörtgen) üzerinde ilerleyen yol: [x, z, nx, nz] (n: içe bakan normal), uzunluk
function rimPath(inset = 0, step = 0.5) {
  const pts = [];
  const hx = HX - inset, hz = HZ - inset, r = Math.max(0.2, CR - inset);
  const seg = (x0, z0, x1, z1, nx, nz) => {
    const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(L / step));
    for (let i = 0; i < n; i++) { const t = i / n; pts.push([x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, nx, nz]); }
  };
  const arc = (cx, cz, a0) => { const n = 10; for (let i = 0; i < n; i++) { const a = a0 + (i / n) * (Math.PI / 2); pts.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r, -Math.cos(a), -Math.sin(a)]); } };
  seg(-hx + r, -hz, hx - r, -hz, 0, 1); arc(hx - r, -hz + r, -Math.PI / 2);
  seg(hx, -hz + r, hx, hz - r, -1, 0); arc(hx - r, hz - r, 0);
  seg(hx - r, hz, -hx + r, hz, 0, -1); arc(-hx + r, hz - r, Math.PI / 2);
  seg(-hx, hz - r, -hx, -hz + r, 1, 0); arc(-hx + r, -hz + r, Math.PI);
  pts.push(pts[0].slice());
  return pts;
}
const inMouth = (x, z, tol = 0.05) => Math.abs(Math.abs(x) - HX) < tol && Math.abs(z) < GW / 2 + PR * 0.5;

function turfGrid(seed, perRow = false, coarse = false) {
  const C0 = hexRGB('#227c48'), C1 = hexRGB('#1a683e'), W = hexRGB('#638648'), D = hexRGB('#0b352d');
  const wear = (x, z) => {
    // kale önleri ve orta nokta biraz aşınmış (açık), kenarlar koyu
    let w = 0;
    for (const s of [-1, 1]) { const d = Math.hypot(x - s * (HX - 2.5), z * 0.8); w += Math.max(0, 1 - d / 5) * 0.55; }
    w += Math.max(0, 1 - Math.hypot(x, z) / 3) * 0.3;
    const edge = Math.max(0, 1 - Math.min(HX - Math.abs(x), HZ - Math.abs(z)) / 1.6);
    return [w, edge];
  };
  const col = (x, z, base) => {
    const [w, e] = wear(x, z);
    const n = (hsh(Math.floor(x * 0.7) + seed, Math.floor(z * 0.7)) - 0.5) * 0.05;
    // projektör havuzları: köşe direklerinin baktığı yerler biraz daha aydınlık, orta ve kenarlar hafif loş
    let L = 0.9;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) L += 0.085 * Math.exp(-((x - sx * 9) ** 2 + (z - sz * 4.5) ** 2) / 70);
    L -= 0.06 * e;
    const mix = (q) => (base[q] * (1 + n) + (W[q] - base[q]) * w * 0.55 + (D[q] - base[q]) * e * 0.35) * L;
    return rgba([mix(0), mix(1), mix(2)], -0.16);
  };
  // yuvarlak köşelere oturan nokta
  const fitP = (x, z) => {
    const ax = Math.abs(x), az = Math.abs(z);
    if (ax > HX - CR && az > HZ - CR) {
      const cx = Math.sign(x) * (HX - CR), cz = Math.sign(z) * (HZ - CR), dx = x - cx, dz = z - cz, d = Math.hypot(dx, dz);
      if (d > CR) return [cx + dx / d * CR, cz + dz / d * CR];
    }
    return [x, z];
  };
  // Şerit içinde komşu karelerin ışığı ve rengi aynı köşeyi paylaşır.
  // İki şerit arasındaki keskin renk geçişi için sınır köşelerini ayrı tut.
  const mb = new MB(), ix = [], parts = [], up = [0, 1, 0], SW = 4;
  // Aralıklar aynı indeks tamponuna bakar. Kavisli köşelerde de gerçek
  // konumları kapsayacak sınırları yalnız saha kurulurken hesapla.
  function split() {
    const first = parts.length ? parts[parts.length - 1].end : 0;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = first; i < ix.length; i++) {
      const k = ix[i] * 10, x = mb.d[k], z = mb.d[k + 2];
      x0 = Math.min(x0, x); x1 = Math.max(x1, x);
      z0 = Math.min(z0, z); z1 = Math.max(z1, z);
    }
    parts.push({ first, end: ix.length, lo: [x0, 0, z0], hi: [x1, 0, z1] });
  }
  const quad = (a, b, c, d) => ix.push(a, b, c, a, c, d);
  // Kale tabanlarını komşu şeridin yanına koy. Çoklu çizim olmasa da
  // solda ve sağda görünmeyen çim tek komutta atlanabilir.
  function goal(s) {
    const k = mb.d.length / 10, z = GW / 2 + 0.05;
    for (const x of [s * HX, s * (HX + GD + 0.05)]) {
      mb.vtx([x, 0, -z], up, rgba(D, -0.1));
      mb.vtx([x, 0, z], up, rgba(D, -0.1));
    }
    if (s > 0) quad(k, k + 1, k + 3, k + 2);
    else quad(k + 2, k + 3, k + 1, k);
    split();
  }
  goal(-1);
  for (let s = 0; s < (2 * HX) / SW; s++) {
    const x0 = -HX + s * SW, base = s % 2 ? C1 : C0;
    // Uzak kamera için içte iki metrelik kareler kullan. Kavisli uçlarda
    // tüm sütunları, her şeritte aynı satırları tutarak boşluk bırakma.
    const step = coarse && Math.abs(x0 + SW / 2) < HX - CR ? 2 : 1;
    const stride = SW / step + 1;
    for (let j = 0; j <= 2 * HZ; j++) {
      const edge = Math.min(j, 2 * HZ - j);
      if (coarse && edge > CR && edge < HZ - 1 && (edge - CR) % 2) continue;
      for (let i = 0; i <= SW; i += step) {
        const [x, z] = fitP(x0 + i, -HZ + j);
        const k = mb.d.length / 10;
        mb.vtx([x, 0, z], up, col(x, z, base));
        if (i && j) quad(k - stride - 1, k - 1, k, k - stride);
      }
      if (j && (perRow || j % 5 === 0 || j === 2 * HZ)) split();
    }
  }
  goal(1);
  return { mb, ix: new Uint16Array(ix), parts };
}

function turfMesh(X, seed, coarse = false) {
  const multi = !!X.surfaceDraw;
  const grid = turfGrid(seed, multi, coarse), parts = grid.parts;
  if (multi) {
    // Kale kamerasında şeridin yalnız bir ucu görünebilir. Önce beş
    // sırayı birlikte ele, sınırda kalanları birer metre olarak sına.
    // İlk ve son parça kale tabanlarıdır, kendi sınırlarını korurlar.
    for (let i = 1; i < parts.length - 1; i += 5) {
      parts[i].block = blockBounds(parts, i, Math.min(i + 5, parts.length - 1));
    }
  }
  return staticRanges(X, buildIndexed(X, grid), parts, multi ? 0 : Infinity);
}

function buildIndexed(X, { mb, ix }) {
  return addIndices(X, mb.build(X), ix);
}

function addIndices(X, mesh, ix) {
  const gl = X.gl;
  mesh.ib = gl.createBuffer();
  mesh.count = ix.length;
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.ib);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ix, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
  return mesh;
}

function bindSurface(X, mesh, model, glow, alpha = 1, tint) {
  const gl = X.gl;
  gl.bindBuffer(gl.ARRAY_BUFFER, mesh.b);
  // Konum ve normalden sonra dokulu panoda iki UV, diğerlerinde dört renk bileşeni.
  const tex = mesh.kind === 'tex';
  for (let i = 0; i < 3; i++) {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, i === 2 ? (tex ? 2 : 4) : 3, gl.FLOAT, false, tex ? 32 : 40, i * 12);
  }
  X.lastBuf = mesh.b;
  const u = X.cur.u;
  gl.uniformMatrix4fv(u.uM, false, model);
  if (u.uAlpha) gl.uniform1f(u.uAlpha, alpha);
  if (u.uTint) gl.uniform3fv(u.uTint, tint || ONE3);
  if (u.uGlow) gl.uniform1f(u.uGlow, glow);
  if (mesh.ib) gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.ib);
}

function drawIndexed(X, mesh, model = ONE_M, alpha = 1, tint, range) {
  const gl = X.gl;
  bindSurface(X, mesh, model, 1, alpha, tint);
  gl.drawElements(gl.TRIANGLES, range ? range.n : mesh.count, gl.UNSIGNED_SHORT,
    range ? range.o * Uint16Array.BYTES_PER_ELEMENT : 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
}
// saha çizgileri (beyaz şerit): futsal tarzı ceza yayı, orta yuvarlak, noktalar
function linesModel(mb, split) {
  const Wc = C('#f3f6f0', -0.2), w = 0.07, y = 0.006;
  const up = [0, 1, 0];
  // Yaylarda komşu parçalar aynı kesiti paylaşır. Kapalı çizginin
  // son kesitinde de ilk noktaları kullan ki birleşim açık kalmasın.
  const ribbon = (pts, closed = false) => {
    const n = pts.length - 1;
    const normals = pts.slice(0, n).map(([x, z], i) => {
      const dx = pts[i + 1][0] - x, dz = pts[i + 1][1] - z;
      const len = Math.hypot(dx, dz) || 1;
      return [-dz / len, dx / len];
    });
    const cuts = pts.map(([x, z], i) => {
      const a = normals[i - 1] || normals[closed ? n - 1 : 0];
      const b = normals[i] || normals[closed ? 0 : n - 1];
      const nx = a[0] + b[0], nz = a[1] + b[1];
      const k = w / Math.hypot(nx, nz);
      return [[x - nx * k, y, z - nz * k], [x + nx * k, y, z + nz * k]];
    });
    if (closed) cuts[n] = cuts[0];
    for (let i = 0; i < n; i++) {
      mb.quadN(cuts[i][0], cuts[i][1], cuts[i + 1][1], cuts[i + 1][0], up, up, up, up, Wc);
    }
  };
  const arcP = (cx, cz, r, a0, a1, n = 24) => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + (a1 - a0) * (i / n); return [cx + Math.cos(a) * r, cz + Math.sin(a) * r]; });
  // dış çizgi (duvardan 0,35 m içeride)
  ribbon(rimPath(0.35, 1), true);
  split(12);
  ribbon([[0, -HZ + 0.35], [0, HZ - 0.35]]);
  ribbon(arcP(0, 0, CC, 0, TAU, 48), true);
  mb.disc(0, y + 0.001, 0, 0.16, 0.16, 16, Wc);
  split(16);
  for (const s of [-1, 1]) {
    const gx = s * (HX - 0.35);
    // ceza yayı: direklerden çeyrek daireler + düz çizgi
    const r = BOX_D - 0.35, cz = GW / 2 - 0.2, sg = -s, pts = [];
    for (let i = 0; i <= 16; i++) { const th = (i / 16) * Math.PI / 2; pts.push([gx + sg * r * Math.sin(th), -cz - r * Math.cos(th)]); }
    for (let i = 0; i <= 16; i++) { const th = Math.PI / 2 + (i / 16) * Math.PI / 2; pts.push([gx + sg * r * Math.sin(th), cz - r * Math.cos(th)]); }
    ribbon(pts);
    mb.disc(s * (HX - 6), y + 0.001, 0, 0.13, 0.13, 14, Wc);
    mb.disc(s * (HX - 10), y + 0.001, 0, 0.11, 0.11, 14, Wc);
    split(16);
  }
}
// kenar panoları: iç yüz reklam (dokulu), üst kapak ve dış yüz (düz)
const BOARD_H = 1.0, BOARD_T = 0.14;
function boardsModel(mbL, mbT) {
  const top = C('#142439', -0.2), back = C('#222c3b'), trim = C('#64c9dd', 1);
  // Her düz bölüm tam pano ile biter. Köşelerde tek görseli yay boyunca böl,
  // yalnızca atlas hücresinin iki ucuna taşma payı bırak.
  const face = (a, b, idx, t0 = 0, t1 = 1) => {
    const [x0, z0, nx0, nz0] = a, [x1, z1, nx1, nz1] = b;
    const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
    const ox0 = x0 - nx0 * BOARD_T, oz0 = z0 - nz0 * BOARD_T, ox1 = x1 - nx1 * BOARD_T, oz1 = z1 - nz1 * BOARD_T;
    const u = (idx % 4) / 4 + 0.002, v = Math.floor(idx / 4) / 2;
    const cen = [x0 - nx0, 0.5, z0 - nz0], h = BOARD_H - 0.045;
    mbT.tquad([x0, 0.01, z0], [x1, 0.01, z1], [x1, h, z1], [x0, h, z0], u + t0 * 0.246, v + 0.01, u + t1 * 0.246, v + 0.49, cen);
    mbL.quad([x0, h, z0], [x1, h, z1], [x1, BOARD_H, z1], [x0, BOARD_H, z0], trim, cen);
    mbL.quad([x0, BOARD_H, z0], [x1, BOARD_H, z1], [ox1, BOARD_H, oz1], [ox0, BOARD_H, oz0], top, [mx, -1, mz]);
    mbL.quad([ox0, 0, oz0], [ox1, 0, oz1], [ox1, BOARD_H, oz1], [ox0, BOARD_H, oz0], back, [mx, BOARD_H / 2, mz]);
  };
  const row = (point, ids) => ids.forEach((id, i) => face(point(i / ids.length), point((i + 1) / ids.length), id));
  const dx = HX - CR, dz = HZ - CR, post = GW / 2;
  for (const s of [-1, 1]) {
    row(t => [s * dx * (2 * t - 1), -s * HZ, 0, s], [3, 0, 7, 1, 2, 5, 6, 4]);
    row(t => [s * HX, s * (-dz + t * (dz - post)), -s, 0], [5, 1]);
    row(t => [s * HX, s * (post + t * (dz - post)), -s, 0], [2, 6]);
    for (const end of [-1, 1]) {
      const arc = (t) => {
        const a = (t + Math.min(end, 0)) * Math.PI / 2;
        const x = s * Math.cos(a), z = s * Math.sin(a);
        return [s * dx + CR * x, s * end * dz + CR * z, -x, -z];
      };
      for (let i = 0; i < 10; i++) face(arc(i / 10), arc((i + 1) / 10), end < 0 ? 0 : 1, i / 10, (i + 1) / 10);
    }
  }
}
// kafes: direkler, korkuluklar; file ayrı (saydam doku). Kale üstünde file devam eder.
const FENCE_H = 6.2;
function fenceModel(mb, mbN, side, split, layered = false) {
  // side: 0 = uzun kenarlar hariç her şey (uçlar ve köşeler), ±1 = o uzun kenar (z işaretine göre)
  const P = rimPath(-0.08, 0.5);
  const post = C('#22382c', -0.35), rail = C('#2a4535', -0.35);
  // Direk zemine oturur. Yalnız üst kapak ve yan yüzler görünür.
  const addPost = (x, z) => mb.cyl(x, 0, z, 0.06, FENCE_H, 0.05, 8, post, post, 't');
  const heights = [FENCE_H - 0.04, 3.6];
  const addRail = (i, y) => {
    const [x0, z0] = P[i], [x1, z1, nx, nz] = P[i + 1];
    mb.quad([x0, y - 0.04, z0], [x1, y - 0.04, z1], [x1, y + 0.04, z1], [x0, y + 0.04, z0],
      rail, [(x0 + x1) / 2 - nx, y, (z0 + z1) / 2 - nz]);
  };
  // Çoklu çizimde her kenarın raylarını yüksekliklerine göre grupla.
  // Böylece direğin altı görünse bile üst ray kadrajdan çıkabilir.
  let railStart = -1;
  const finishRails = end => {
    if (railStart < 0) return;
    for (const y of heights) {
      for (let i = railStart; i < end; i++) addRail(i, y);
      split(12);
    }
    railStart = -1;
  };
  let acc = 0, last = -99, nextBlock = 0;
  for (let i = 0; i < P.length - 1; i++) {
    const [x0, z0] = P[i], [x1, z1] = P[i + 1];
    const L = Math.hypot(x1 - x0, z1 - z0);
    const mz0 = (z0 + z1) / 2, mx0 = (x0 + x1) / 2;
    const long = Math.abs(mz0) > HZ - 0.5 && Math.abs(mx0) < HX - CR + 0.01;
    const mine = side === 0 ? !long : long && Math.sign(mz0) === side;
    if (!mine) { finishRails(i); acc += L; continue; }
    if (layered) {
      if (railStart < 0) railStart = i;
    } else if (acc >= nextBlock) { split(12); nextBlock = acc + 8; }
    // kale ağzına (ve direklerin hemen yanına) kafes direği dikilmez; ağzın iki yanına ayrıca dikilir
    const nearMouth = Math.abs(Math.abs(x0) - HX) < 0.4 && Math.abs(z0) < GW / 2 + 0.5;
    if ((acc - last >= 3.4 || i === 0) && !nearMouth) {
      last = acc;
      addPost(x0, z0);
      if (layered) split();
    }
    // Tekli çizimde ek komut açmamak için eski çevre sırasını koru.
    if (!layered) for (const y of heights) addRail(i, y);
    // file: panonun üstünden tepeye; kale ağzının üstünde üst direkten tepeye
    const y0 = inMouth(mx0, mz0, 0.2) ? GH + 0.04 : BOARD_H;
    const u0 = acc / 0.9, u1 = (acc + L) / 0.9;
    mbN.tquad([x0, y0, z0], [x1, y0, z1], [x1, FENCE_H, z1], [x0, FENCE_H, z0], u0, 0, u1, (FENCE_H - y0) / 0.9);
    acc += L;
  }
  finishRails(P.length - 1);
  if (side === 0) for (const s of [-1, 1]) {
    split(12);
    for (const zs of [-1, 1]) addPost(s * (HX + 0.08), zs * (GW / 2 + 0.55));
  }
}
// kale: direkler + üst direk (beyaz, parlak), arka çerçeve; file ayrı (saydam doku)
function goalFrameModel(mb, s, split) {
  // Her direk ve çubuk kendi sınırını taşır. İki ucu da kadraj dışında
  // kalan üst direğin ortası görünüyorsa çubuğun tamamını çiz.
  const Wc = C('#ebf1f5', 1), G = C('#c9ccd2', -0.5);
  const x0 = s * HX, x1 = s * (HX + GD);
  for (const z of [-GW / 2, GW / 2]) {
    // Kafes direkleri gibi zemine oturur. Alt kapak görünmez.
    mb.cyl(x0, 0, z, PR, GH, PR, 12, Wc, Wc, 't');
    split();
    // arka direkler ve yan alt çubuk
    mb.cyl(x1, 0, z, 0.03, GH * 0.82, 0.03, 8, G, G, 't');
    split();
    limbBar(mb, [x0, GH, z], [x1, GH * 0.82, z], 0.03, G);
    split();
    limbBar(mb, [x0, 0.03, z], [x1, 0.03, z], 0.03, G);
    split();
  }
  limbBar(mb, [x0, GH, -GW / 2 - PR], [x0, GH, GW / 2 + PR], PR, Wc);
  split();
  limbBar(mb, [x1, GH * 0.82, -GW / 2], [x1, GH * 0.82, GW / 2], 0.03, G);
  split();
  limbBar(mb, [x1, 0.03, -GW / 2], [x1, 0.03, GW / 2], 0.03, G);
  split();
}
function limbBar(mb, a, b, r, col) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], L = Math.hypot(dx, dy, dz) || 1e-6;
  mb.push().T(a[0], a[1], a[2], Math.atan2(dx, dz), Math.acos(clamp(dy / L, -1, 1)));
  const d = mb.d, start = d.length;
  mb.lathe(0, 0, 0, [[0, -r * 0.2], [r, 0], [r, L], [0, L + r * 0.2]], 10, col);
  mb.pop();
  // Profilin iki ucunda bir kenar tek noktaya kapanır. Aynı konumlu
  // iki köşesi olan üçgenleri indeks ve gölge tamponlarına göndermeyelim.
  const same = (i, j) => d[i] === d[j] && d[i + 1] === d[j + 1] && d[i + 2] === d[j + 2];
  let end = start;
  for (let i = start; i < d.length; i += 30) {
    if (same(i, i + 10) || same(i + 10, i + 20)) continue;
    if (i !== end) d.copyWithin(end, i, i + 30);
    end += 30;
  }
  d.length = end;

}
// Topun dalgalandırdığı file her iki yönde en fazla 0,84 m esner.
const GOAL_NET_BOUNDS = [-1, 1].map(s => {
  const x = s * (HX + GD / 2), r = GD / 2 + 1;
  return { lo: [x - r, 0, -GW / 2], hi: [x + r, GH, GW / 2] };
});

// kale filesi (kaleye göre yerel: x = derinlik 0..GD, kalenin iç tarafı +x yönünde değil; s ile aynalanır)
// Arka file x = GD'de sarkık, yan fileler ve tavan. Dokulu (tex) ağ: doku başına dört adet 16 cm göz
function goalNetModel(mb, s) {
  const eye = 4 * 0.16, N = 12;
  const back = (z, y) => { const k = (1 - (z / (GW / 2)) ** 2) * (1 - ((y - GH * 0.45) / (GH * 0.6)) ** 2); return GD + Math.max(0, k) * 0.12; };
  // File programı konumu ve UV'yi okur. Dikişlerdeki farklı UV'leri ayrı,
  // her yüzün içindeki ortak köşeleri tek tut. Saydam üçgen sırası değişmez.
  const ix = [];
  function vertex(x, y, z, u, v) {
    mb.d.push(s * (HX + x), y, z, 0, 0, 0, u / eye, v / eye);
  }
  function panel(cols, rows, point) {
    const stride = rows + 1;
    for (let i = 0; i <= cols; i++) for (let j = 0; j <= rows; j++) {
      const k = mb.d.length / 8;
      point(i / cols, j / rows);
      if (i && j) ix.push(k - stride - 1, k - 1, k, k - stride - 1, k, k - stride);
    }
  }
  panel(N, N, (u, v) => {
    const z = -GW / 2 + u * GW, y = v * GH * 0.82;
    vertex(back(z, y), y, z, z, y);
  });
  const backCount = ix.length;
  panel(N, 1, (u, v) => {
    const z = -GW / 2 + u * GW;
    if (v) vertex(back(z, GH * 0.82), GH * 0.82, z, z, 0);
    else vertex(0.02, GH, z, z, GD);
  });
  // Yan file sabit bir düzlem. Arka yüzün bittiği yükseklikte
  // tavanla birleşsin, eğimde de file gözleri aynı ölçüde kalsın.
  for (const side of [-1, 1]) {
    const k = mb.d.length / 8, z = side * GW / 2;
    const front = 0.02, shoulder = GH * 0.82;
    vertex(front, 0, z, 0, 0);
    vertex(GD, 0, z, GD - front, 0);
    vertex(GD, shoulder, z, GD - front, shoulder);
    vertex(front, shoulder, z, 0, shoulder);
    vertex(front, GH, z, 0, GH);
    ix.push(k, k + 1, k + 2, k, k + 2, k + 3, k + 3, k + 2, k + 4);
  }
  return { mb, ix: new Uint16Array(ix), backCount };
}
// projektör direği: köşelerde, sahaya dönük lamba bankı (parlayan lambalar)
function lightMastModel(mb, x, z, glow, split) {
  const pole = C('#3b4350', -0.4), frame = C('#2a303a', -0.4);
  const H = 15;
  mb.cyl(x, 0, z, 0.22, H, 0.13, 10, pole);
  mb.cyl(x, 0, z, 0.42, 0.5, 0.42, 10, C('#59606b'));
  // Direğin tabanı kadraja girse bile tepedeki lambalar çoğunlukla görünmez.
  split();
  const yaw = Math.atan2(-x, -z), tilt = 2.2;
  const Mt = M.set(new Float32Array(16), x, H, z, yaw, tilt);
  mb.push().T(x, H, z, yaw, tilt);
  mb.rbox(-1.75, -0.28, -1.0, 1.75, 0.04, 1.0, 0.08, frame, 2);
  mb.box(-0.12, -1.2, -0.12, 0.12, -0.2, 0.12, frame);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) {
    const lx = -1.3 + i * 0.866, lz = -0.47 + j * 0.94;
    mb.cyl(lx, 0.0, lz, 0.38, 0.16, 0.34, 14, frame);
    mb.disc(lx, 0.165, lz, 0.31, 0.31, 16, C('#fffbea', 1));
    const p = [lx, 0.3, lz];
    glow.push([Mt[0] * p[0] + Mt[4] * p[1] + Mt[8] * p[2] + Mt[12], Mt[1] * p[0] + Mt[5] * p[1] + Mt[9] * p[2] + Mt[13], Mt[2] * p[0] + Mt[6] * p[1] + Mt[10] * p[2] + Mt[14]]);
  }
  mb.pop();
}
// Uzak kamerada aynı direkteki iki ışık hüzmesini ortada birleştir.
// Katkılı karışımda toplam ışığı koru. Yakın çekimde lambalar ayrıdır.
function floodBeams(mb, lamps, wide) {
  function beam(x, y, z, alpha) {
    const len = Math.hypot(x, z);
    const ring = a => [x * 0.25 + z / len * Math.cos(a) * 7,
      3.3 + Math.sin(a) * 3.15, z * 0.25 - x / len * Math.cos(a) * 7];
    for (let k = 0; k < 12; k++) {
      const a = ring(k / 12 * TAU), b = ring((k + 1) / 12 * TAU);
      mb.d.push(x, y, z, 1, 0.97, 0.85, alpha, ...a, 1, 0.97, 0.85, 0, ...b, 1, 0.97, 0.85, 0);
    }
  }
  for (let i = 0; i < lamps.length; i += 8) {
    const a = lamps[i], b = lamps[i + 5];
    if (wide) beam((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, 0.09);
    else { beam(...a, 0.045); beam(...b, 0.045); }
  }
}

// çevre: asfalt, kaldırım, kulüp binası, ağaçlar, uzak apartmanlar, banklar
// Yan yana üçgenler ortak köşenin ışığını bir kez hesaplayabilsin.
// Konum, normal ve renk veya doku koordinatlarının tamamı eşleşmeli.
function indexStatic(mb, reuse = 12) {
  const stride = mb.kind === 'tex' ? 8 : 10;
  const n = mb.d.length / stride;
  if (n > 65535) return null;
  const data = new Float32Array(mb.d), ix = new Uint16Array(n);
  let end = 0;
  for (let i = 0; i < n; i++) {
    const src = i * stride;
    let dst = end;
    // Dörtgenlerin ortak iki köşesi ve komşu yüzler için kısa bir pencere yeterli.
    for (let j = end - stride; j >= 0 && j >= end - reuse * stride; j -= stride) {
      let k = 0;
      while (k < stride && data[j + k] === data[src + k]) k++;
      if (k === stride) { dst = j; break; }
    }
    if (dst === end) {
      if (dst !== src) data.copyWithin(dst, src, src + stride);
      end += stride;
    }
    ix[i] = dst / stride;
  }
  mb.d = data.subarray(0, end);
  return { mb, ix };
}

// Sabit, aydınlatılan nesneler aynı WebGL tamponunda kalır. Dünya konumundaki
// köşelerden her grubun sınırlarını sadece saha oluşturulurken hesapla.
function staticMesh(X, fill, indexed = false, gapTriangles = 0, blockSize = 0, reuse = 12) {
  const { mb, parts } = staticGeometry(fill, blockSize);
  const packed = indexed && indexStatic(mb, reuse);
  const mesh = packed ? buildIndexed(X, packed) : mb.build(X);
  return staticRanges(X, mesh, parts, gapTriangles);
}

function staticGeometry(fill, blockSize) {
  const mb = new MB(), parts = [];
  let start = 0;
  function bounds(first, end) {
    const d = mb.d;
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    // MB lit düzeni her köşe için konum, normal ve renk içerir.
    for (let i = first; i < end; i += 10) {
      for (let k = 0; k < 3; k++) {
        lo[k] = Math.min(lo[k], d[i + k]);
        hi[k] = Math.max(hi[k], d[i + k]);
      }
    }
    return { lo, hi, first: first / 10, end: end / 10 };
  }
  // Uzun şeritleri ve tribün sıralarını, görünen aralığı daraltabilmek
  // için küçük üçgen gruplarına ayır. Tampon ve üçgen sırası değişmez.
  function split(triangles) {
    const end = mb.d.length;
    if (end === start) return;
    const stride = triangles > 0 ? triangles * 3 * 10 : end - start;
    for (let i = start; i < end; i += stride) parts.push(bounds(i, Math.min(i + stride, end)));
    start = end;
  }
  fill(mb, split);
  split();
  // Aynı yöndeki koltuk ve bina gruplarını önce tek kutuyla sına.
  // Uzaktaki blok elenirse içindeki parçaları tek tek gezmeye gerek kalmaz.
  if (blockSize > 1) {
    for (let i = 0; i < parts.length; i += blockSize) {
      parts[i].block = blockBounds(parts, i, Math.min(i + blockSize, parts.length));
    }
  }
  return { mb, parts };
}

function staticRanges(X, mesh, parts, gapTriangles) {
  mesh.parts = parts;
  // İki ayrı çizim arasında en az bir görünmeyen parça vardır.
  // En çok gereken aralıkları saha kurulurken bir kez ayır.
  if (X?.surfaceDraw && parts.length > 2) {
    const size = Math.ceil(parts.length / 2);
    mesh.starts = new Int32Array(size);
    mesh.counts = new Int32Array(size);
  }
  mesh.maxGap = gapTriangles * 3;
  mesh.range = { b: mesh.b, kind: mesh.kind, o: 0, n: 0 };
  return mesh;
}

function blockBounds(parts, start = 0, end = parts.length) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = start; i < end; i++) {
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k], parts[i].lo[k]);
      hi[k] = Math.max(hi[k], parts[i].hi[k]);
    }
  }
  return { lo, hi, size: end - start };
}

function boxInFrame({ lo, hi }, m) {
  // ±x + w ve ±y + w düzlemleri. Kutunun en içteki köşesi bile dışarıdaysa ele.
  for (let axis = 0; axis < 2; axis++) {
    for (let s = -1; s <= 1; s += 2) {
      const x = m[3] + s * m[axis], y = m[7] + s * m[4 + axis], z = m[11] + s * m[8 + axis];
      const w = m[15] + s * m[12 + axis];
      if (w + x * (x < 0 ? lo : hi)[0] + y * (y < 0 ? lo : hi)[1] + z * (z < 0 ? lo : hi)[2] < -0.01) return false;
    }
  }
  return true;
}

// Pano, kafes ağı ve seyirci dörtgenlerinin sırasını koruyarak sabit bloklar oluştur.
// Seyirciler kameraya döner, zıplar. Bayraklar 2,05 m yana ve 0,41 m öne dalgalanır.
function quadBlocks(data, stride, crowd = false, group = 16, indices) {
  const step = group * 6;
  const parts = [], count = indices ? indices.length : data.length / stride;
  for (let first = 0; first < count;) {
    let end = Math.min(first + step, count);
    // Sıra değişince x tribünün öbür ucuna döner. Aynı kutuya iki
    // sırayı alırsak dar kamerada bile tribünün tamamı görünür sayılır.
    const flag = crowd && data[first * stride + 8] < 0;
    if (crowd) {
      const y = data[first * stride + 1];
      for (let j = first + 6; j < end; j += 6) {
        if (data[j * stride + 1] !== y || (data[j * stride + 8] < 0) !== flag) {
          end = j;
          break;
        }
      }
    }
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let j = first; j < end; j++) {
      const i = (indices ? indices[j] : j) * stride;
      for (let k = 0; k < 3; k++) {
        lo[k] = Math.min(lo[k], data[i + k]);
        hi[k] = Math.max(hi[k], data[i + k]);
      }
    }
    if (crowd) {
      lo[0] -= 0.51; hi[0] += flag ? 2.06 : 0.51;
      lo[1] -= 0.36; hi[1] += 2.33;
      lo[2] -= 0.51; hi[2] += 0.51;
    }
    parts.push({ first, end, lo, hi });
    first = end;
  }
  return parts;
}

function quadMesh(X, mb, stride, group, gapTriangles = 0, indexed = false) {
  const parts = quadBlocks(mb.d, stride, false, group);
  const packed = indexed && indexStatic(mb);
  const mesh = packed ? buildIndexed(X, packed) : mb.build(X);
  return staticRanges(X, mesh, parts, gapTriangles);
}

// Bayrak şeritleri ve seyirciler A-B-C, A-C-D düzeninde. Başlangıçlar
// indeks cinsinde kalır, aynı köşe iki kere hareket ettirilmez.
function crowdMesh(X, sd, seed) {
  const { data, low } = crowdVerts(sd, seed);
  const gl = X.gl, count = data.length / 9;
  const parts = quadBlocks(data, 9, true, 8);
  // 8 sıra ve altı bayrak şeridiyle tribün başına en çok 2160 köşe.
  const ix = new Uint16Array(count);
  for (let i = 0, v = 0; i < count; i += 6, v += 4) {
    data.copyWithin(v * 9, i * 9, (i + 3) * 9);
    data.copyWithin((v + 3) * 9, (i + 5) * 9, (i + 6) * 9);
    ix[i] = ix[i + 3] = v;
    ix[i + 1] = v + 1;
    ix[i + 2] = ix[i + 4] = v + 2;
    ix[i + 5] = v + 3;
  }
  const b = gl.createBuffer(), ib = gl.createBuffer(), n = count / 6 * 4;
  gl.bindBuffer(gl.ARRAY_BUFFER, b);
  gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, n * 9), gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ix, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
  // Uzantı yoksa görünür ilk ve son grup arasında tek çizim yap.
  const mesh = staticRanges(X, { sd, b, ib, n, count }, parts, X.surfaceDraw ? 16 : Infinity);
  // Düşük kalitede son grup yarım kalabilir. İki görünüm tamponları paylaşır.
  const prefix = parts.filter(p => p.first < low);
  if (prefix.length && prefix[prefix.length - 1].end > low) {
    prefix[prefix.length - 1] = { ...prefix[prefix.length - 1], end: low };
  }
  // Dalgalanan bayraklar ve zıplayan seyircilerin hareket payı parçalara dahildir.
  mesh.bounds = blockBounds(parts);
  mesh.low = { ...mesh, parts: prefix, count: low, bounds: blockBounds(prefix) };
  return mesh;
}

// İki tribünün görünürlüğünü ayrı bitlerde sakla. Gol kamerasında
// bir taraf görünürken diğer tarafın bütün bloklarını tarama.
function crowdMask(crowd, vp, hiddenSide, low) {
  let mask = 0;
  for (let i = 0; i < crowd.length; i++) {
    const cw = crowd[i];
    if (cw.sd !== hiddenSide && boxInFrame((low ? cw.low : cw).bounds, vp)) mask |= 1 << i;
  }
  return mask;
}

function bindCrowd(X, mesh) {
  const gl = X.gl;
  gl.bindBuffer(gl.ARRAY_BUFFER, mesh.b);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 36, 0);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 36, 12);
  gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 36, 28);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.ib);
}

// Saydam ağda karışım sırası değişmesin.
// İki görünür blok arasındaki küçük boşluklar için ek çizim çağrısı açma.
function visibleQuads(mesh, vp, limit = mesh.count ?? mesh.n) {
  let first = -1, end = 0;
  for (const part of mesh.parts) {
    if (part.first >= limit) break;
    if (!boxInFrame(part, vp)) continue;
    if (first < 0) first = part.first;
    end = Math.min(limit, part.end);
  }
  if (first < 0) return false;
  mesh.range.o = first;
  mesh.range.n = end - first;
  return true;
}

// Geniş kamerada aynı düzlemdeki tel dilimlerini tek dörtgen olarak çiz.
// Virajda ve kale ağzında yükseklik değişirken dilimleri olduğu gibi bırak.
function fieldFenceIndices(ix, parts) {
  const indices = new Uint16Array(ix.length * 2);
  indices.set(ix);
  let next = ix.length;
  const field = parts.map(({ first, end, lo, hi }) => {
    const start = next;
    let flat = lo[0] === hi[0] || lo[2] === hi[2];
    // Komşu dilimler aynı alt ve üst köşeyi (XYZ ve UV) paylaşmalı.
    for (let i = first + 6; flat && i < end; i += 6) {
      flat = ix[i - 5] === ix[i] && ix[i - 4] === ix[i + 5];
    }
    if (flat) {
      const a = ix[first], b = ix[end - 5], c = ix[end - 4], d = ix[first + 5];
      indices.set([a, b, c, a, c, d], next);
      next += 6;
    } else {
      indices.set(ix.subarray(first, end), next);
      next += end - first;
    }
    return { first: start, end: next, lo, hi };
  });
  return { indices: indices.subarray(0, next), parts: field };
}

// En küçük saha görünümünde duran arka filede her üç sırayı birleştir.
// Aynı sütunun alt ve üst köşeleri UV'leriyle birlikte korunur. Tavan
// ve yan panelleri değiştirme. Eski kutular iki görünümü de kapsar.
function fieldGoalIndices(ix, parts, backCount) {
  const indices = new Uint16Array(ix.length * 2);
  indices.set(ix);
  let next = ix.length;
  const field = parts.map(({ first, end, lo, hi }) => {
    const start = next;
    if (end <= backCount) {
      for (let i = first; i < end; i += 18) {
        const top = Math.min(i + 18, end);
        const a = ix[i], b = ix[i + 1], c = ix[top - 2], d = ix[top - 1];
        indices.set([a, b, c, a, c, d], next);
        next += 6;
      }
    } else {
      indices.set(ix.subarray(first, end), next);
      next += end - first;
    }
    return { first: start, end: next, lo, hi };
  });
  return { indices: indices.subarray(0, next), parts: field };
}

// Fileler dünya konumunda ve ışıksız. Yalnız XYZ ve UV yükle.
// Çitte kutular, saydam üçgenlerin özgün sırasına göre hesaplanır.
function buildNet(X, { mb, ix, backCount }, group, withField = false) {
  const parts = group && quadBlocks(mb.d, 8, false, group, ix);
  if (!ix) ix = indexStatic(mb)?.ix;
  const gl = X.gl, src = mb.d;
  const n = src.length / 8;
  const data = new Float32Array(n * 5);
  for (let i = 0, j = 0; i < src.length; i += 8, j += 5) {
    data[j] = src[i]; data[j + 1] = src[i + 1]; data[j + 2] = src[i + 2];
    data[j + 3] = src[i + 6]; data[j + 4] = src[i + 7];
  }
  const mesh = { b: gl.createBuffer(), n, count: n };
  gl.bindBuffer(gl.ARRAY_BUFFER, mesh.b);
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  if (ix && withField && parts) {
    // İki görünüm de aynı tamponları kullanır. Yakın çekim ilk aralıkta kalır.
    const field = backCount ? fieldGoalIndices(ix, parts, backCount) : fieldFenceIndices(ix, parts);
    addIndices(X, mesh, field.indices);
    mesh.field = { ...mesh, parts: field.parts, range: { o: ix.length, n: mesh.count - ix.length } };
    mesh.count = ix.length;
  } else if (ix) addIndices(X, mesh, ix);
  if (parts) { mesh.parts = parts; mesh.range = { o: 0, n: mesh.count }; }
  return mesh;
}

function drawNet(X, mesh, alpha, tint) {
  const gl = X.gl, u = X.cur.u, range = mesh.range;
  gl.bindBuffer(gl.ARRAY_BUFFER, mesh.b);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0);
  gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12);
  gl.uniform1f(u.uAlpha, alpha);
  gl.uniform3fv(u.uTint, tint);
  const first = range ? range.o : 0, count = range ? range.n : mesh.count;
  if (mesh.ib) {
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.ib);
    gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, first * Uint16Array.BYTES_PER_ELEMENT);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
  } else gl.drawArrays(gl.TRIANGLES, first, count);
}

const FENCE_TINT = [12 / 255 * 0.85, 31 / 255, 21 / 255 * 0.9];
function visibleGoalNet(net, vp, k, moving) {
  if (!boxInFrame(GOAL_NET_BOUNDS[k], vp)) return false;
  // Duran filede 12 arka sütun, tavan ve yan yüz çifti ayrı sınanır.
  // Darbe boyunca köşeler yer değiştirir. Tekrarda da tam ağı kullan.
  if (!moving) return visibleQuads(net, vp);
  net.range.o = 0;
  net.range.n = net.count;
  return true;
}

// Her disk için merkezi ve 17 çevre noktasını bir kez gönder. Kapanış
// noktasını ayrı tutarak eski diskin sin(2π) değerini de koru.
class ContactShadows {
  constructor() {
    this.rim = new Float32Array(17 * 2);
    for (let i = 0; i <= 16; i++) {
      const angle = i / 16 * TAU;
      this.rim[2 * i] = Math.cos(angle);
      this.rim[2 * i + 1] = Math.sin(angle);
    }
    this.bounds = { lo: [0, 0, 0], hi: [0, 0, 0] };
    this.data = new Float32Array(0);
  }
  begin(capacity, vp) {
    this.vp = vp;
    this.count = 0;
    this.used = 0;
    if (this.data.length >= capacity * 18 * 7) return;
    this.data = new Float32Array(capacity * 18 * 7);
    this.indices = new Uint16Array(capacity * 48);
    for (let disk = 0, j = 0; disk < capacity; disk++) {
      const center = disk * 18;
      for (let i = 1; i <= 16; i++) {
        this.indices[j++] = center;
        this.indices[j++] = center + i;
        this.indices[j++] = center + i + 1;
      }
    }
    this.upload = true;
  }
  add(x, y, z, radius, opacity) {
    // Oyuncunun yerine diskin tamamını sına. Merkez ekran dışında
    // olsa bile gölgenin kenarı sahada görünebilir.
    const { lo, hi } = this.bounds;
    lo[0] = x - radius; hi[0] = x + radius;
    lo[1] = hi[1] = y;
    lo[2] = z - radius; hi[2] = z + radius;
    if (this.vp && !boxInFrame(this.bounds, this.vp)) return;

    const { rim, data } = this;
    let j = this.used;
    data[j] = x; data[j + 1] = y; data[j + 2] = z;
    data[j + 6] = Math.fround(0.42) * opacity;
    j += 7;
    for (let i = 0; i < rim.length; i += 2, j += 7) {
      data[j] = x + radius * rim[i];
      data[j + 1] = y;
      data[j + 2] = z + radius * rim[i + 1];
    }
    this.used = j;
    this.count += 48;
  }
  draw(X) {
    if (!this.count) return;
    const gl = X.gl, u = X.cur.u;
    this.ib ||= gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ib);
    if (this.upload) {
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, this.indices, gl.STATIC_DRAW);
      this.upload = false;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, X.dyn2);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.subarray(0, this.used), gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 28, 12);
    gl.disableVertexAttribArray(2);
    X.lastBuf = X.dyn2;
    gl.uniformMatrix4fv(u.uM, false, ONE_M);
    gl.uniform1f(u.uAdd, 0);
    gl.uniform1f(u.uAlpha, 1);
    gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
  }
}

// Merkez ekran dışında olsa bile halkanın kenarı veya okun ucu görünebilir.
// Dönen işareti her yönden kapsayan kutuyu aynı karede tekrar kullan.
function markerInFrame(mt, x, y, z, radius, height = 0) {
  const bounds = mt.markerBounds ||= { lo: [0, 0, 0], hi: [0, 0, 0] };
  const { lo, hi } = bounds;
  lo[0] = x - radius; hi[0] = x + radius;
  lo[1] = y; hi[1] = y + height;
  lo[2] = z - radius; hi[2] = z + radius;
  return boxInFrame(bounds, mt.VP);
}

// Oyuncu, pas ve şut halkalarında aynı 40 dilimi tek şeritle çiz.
// Dış kenardan başlayınca her dörtgenin köşegeni ve yüz yönü korunur.
function markerStrip(mb) {
  for (let i = 0; i <= 40; i++) {
    const a = (i / 40) * TAU, x = Math.cos(a), z = Math.sin(a);
    for (const r of [0.9, 0.72]) mb.d.push(x * r, 0, z * r, 1, 1, 1, 0.9);
  }
}

function ballGlowFan(mb) {
  mb.d.push(0, 0, 0, 1, 1, 1, 0.5);
  for (let i = 0; i <= 28; i++) {
    const a = i / 28 * TAU;
    mb.d.push(Math.cos(a), 0, Math.sin(a), 1, 1, 1, 0);
  }
}

function drawMarker(X, ring, matrix, color, alpha, mode = X.gl.TRIANGLE_STRIP) {
  const gl = X.gl, u = X.cur.u;
  if (X.lastBuf !== ring.b) {
    gl.bindBuffer(gl.ARRAY_BUFFER, ring.b);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 28, 12);
    gl.disableVertexAttribArray(2);
    X.lastBuf = ring.b;
  }
  gl.uniformMatrix4fv(u.uM, false, matrix);
  gl.uniform3fv(u.uTint, color);
  gl.uniform1f(u.uAlpha, alpha);
  gl.drawArrays(mode, 0, ring.n);
}

function surfaceDrawExtension(gl) {
  const ext = gl.getExtension?.('WEBGL_multi_draw');
  return ext?.multiDrawArraysWEBGL && ext.multiDrawElementsWEBGL ? ext : null;
}

function drawStatic(X, mesh, vp, glow = 1, bind) {
  // Küçük boşluklarda ek çağrı açma. Sınır, indeksli ve düz tamponlarda
  // ilk köşeden itibaren sayılır. Saydam yüzler bu yolu kullanmaz.
  const { parts, range, maxGap = 0, starts, counts } = mesh;
  const ext = starts && X.surfaceDraw;
  let gl = null, n = 0;
  range.n = 0;
  for (let i = 0; i <= parts.length; i++) {
    const part = parts[i];
    // Alan görünümü ilk grubu atlar. Parça sayısıyla ilerle, mutlak
    // indeks kullanma. Döngünün son adımı bekleyen aralığı yine çizer.
    if (part?.block && !boxInFrame(part.block, vp)) {
      i += part.block.size - 1;
      continue;
    }
    if (part && !boxInFrame(part, vp)) continue;
    if (range.n && (!part || part.first > range.o + range.n + maxGap)) {
      if (mesh.ib || ext) {
        if (!gl) { (bind || bindSurface)(X, mesh, mesh.model || ONE_M, glow); gl = X.gl; }
        // İndeksli başlangıç bayt, düz başlangıç köşe cinsindendir.
        const offset = mesh.ib ? range.o * Uint16Array.BYTES_PER_ELEMENT : range.o;
        if (ext) {
          starts[n] = offset;
          counts[n++] = range.n;
        } else gl.drawElements(gl.TRIANGLES, range.n, gl.UNSIGNED_SHORT, offset);
      } else drawMesh(X, range, ONE_M, ONE, 1, glow);
      range.n = 0;
    }
    if (part) {
      if (!range.n) range.o = part.first;
      range.n = part.end - range.o;
    }
  }
  if (n === 1) {
    if (mesh.ib) gl.drawElements(gl.TRIANGLES, counts[0], gl.UNSIGNED_SHORT, starts[0]);
    else gl.drawArrays(gl.TRIANGLES, starts[0], counts[0]);
  } else if (n > 1) {
    if (mesh.ib) ext.multiDrawElementsWEBGL(gl.TRIANGLES, counts, 0, gl.UNSIGNED_SHORT, starts, 0, n);
    else ext.multiDrawArraysWEBGL(gl.TRIANGLES, starts, 0, counts, 0, n);
  }
  if (gl && mesh.ib) gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
}

// Uzak kaleyi tek kutuyla ele. Geniş kamerada kapalı boruların dış
// yüzleri saat yönünde. File, yakın çekim ve gölge geçişi çift taraflı.
function drawGoalFrame(X, frame, vp, wide) {
  if (!boxInFrame(frame.bounds, vp)) return;
  if (!wide) return drawStatic(X, frame, vp);
  const gl = X.gl;
  gl.enable(gl.CULL_FACE);
  gl.cullFace(gl.FRONT);
  try {
    drawStatic(X, frame, vp);
  } finally {
    gl.cullFace(gl.BACK);
    gl.disable(gl.CULL_FACE);
  }
}

function drawPitchLines(X, mesh, vp) {
  const gl = X.gl;
  gl.enable(gl.POLYGON_OFFSET_FILL);
  gl.polygonOffset(-1, -3);
  drawStatic(X, mesh, vp);
  gl.disable(gl.POLYGON_OFFSET_FILL);
}

// detailOn yüzey dokusunu 2. birime bağlar. Yalnız düşük çözünürlüklü
// uzak çekimde en yakın mip düzeyini seç. Sonraki nesnenin filtresini koru.
function drawPitchDetail(X, compact, draw, mesh, matrix) {
  if (!compact || !X.detT) return draw(X, mesh, matrix);
  const gl = X.gl;
  gl.activeTexture(gl.TEXTURE2);
  try {
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_NEAREST);
    draw(X, mesh, matrix);
  } finally {
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.activeTexture(gl.TEXTURE0);
  }
}

function environmentMesh(X, sign, seed) {
  // Ağaçlarda komşu halka köşeleri 12 noktadan daha uzakta olabilir.
  // Yalnız çevre kurulurken son 20 köşede tam eşleşme ara.
  // Çoklu çizimde kısa boşluklar da atlanabilir. Uzantı yoksa
  // birbirine yakın parçaları tek WebGL çağrısında tut.
  const multi = !!X?.surfaceDraw;
  const mesh = staticMesh(X, (mb, split) => envModel(mb, sign, seed, split, multi), true, multi ? 12 : 48, 4, 20);
  // İlk grup iki binanın dış duvarları. İki görünüm aynı tamponları kullanır.
  mesh.field = { ...mesh, parts: mesh.parts.slice(1) };
  return mesh;
}

function drawEnvironment(X, mesh, vp, compact = false, camera, wideLive = false) {
  // Çatı 6,5 m. Yakın ve dış çekimlerde tüm yüzleri koru.
  if (camera && Math.abs(camera.cx) < HX - 0.6 && camera.cy > 7) mesh = mesh.field;
  // Geniş oyun kamerasında asfalt ve binaların ince dokusu piksel
  // altında kalır. Geometri, yansıma ve renk aynı programda korunur.
  if (plainEnvironment(compact, camera, wideLive)) {
    detailOn(X, 0);
    return drawStatic(X, mesh, vp);
  }
  detailOn(X, 0.18, 0.5, 0.5);
  drawPitchDetail(X, compact, drawStatic, mesh, vp);
  detailOn(X, 0);
}

function plainEnvironment(compact, camera, wideLive) {
  return compact && wideLive && camera?.cy > 7;
}

// Opak geçişten sonra derinlik testi açık, derinlik yazımı kapalı.
// Uzak düzlemde çizerek yalnızca boş kalan pikselleri renklendir.
function drawDistantSky(X, F, tod) {
  const gl = X.gl;
  gl.depthRange(1, 1);
  try {
    drawSky(X, F, tod);
  } finally {
    gl.depthRange(0, 1);
  }
}

const ASPHALT_HALF = 120, ASPHALT_Y = -0.02;
// Dört köşe ışını da asfalt ve çimin kapladığı alan içindeyse aradaki
// bütün pikseller zemine düşer. Dikey kamera kayması P[9]'a dahildir.
function groundFillsView(V, P, x, y, z) {
  for (let i = 0; i < 4; i++) {
    const u = ((i & 1 ? 1 : -1) + P[8]) / P[0];
    const v = ((i & 2 ? 1 : -1) + P[9]) / P[5];
    const dx = V[0] * u + V[1] * v - V[2];
    const dy = V[4] * u + V[5] * v - V[6];
    const dz = V[8] * u + V[9] * v - V[10];
    // Yatay bakışta, kırpma düzlemlerinde ve dış kenarda pay bırak.
    if (!(dy < 0 && dx * dx + dz * dz < 36 * dy * dy)) return false;
    const t = (ASPHALT_Y - y) / dy;
    if (!(t > 1 && t < 400 && Math.abs(x + t * dx) < ASPHALT_HALF - 1 &&
          Math.abs(z + t * dz) < ASPHALT_HALF - 1)) return false;
  }
  return true;
}

function envModel(mb, mbT, seed, split, multi = false) {
  const R = KY_R(seed);
  const asph = C('#2c3038'), curb = C('#8e96a1'), pave = C('#4a4f58');
  const up = [0, 1, 0];
  // Yalnız iki binanın dış duvarlarını ayır. Taban, saçak ve pano kenarlarını
  // yakın ve yüksek kamerada aynı sırayla çizerek renk geçişlerini koru.
  const steel = C('#243249', -0.25), dark = C('#0e192b'), led = C('#cdf8ff', 0.85);
  function club(s, outside) {
    const front = s * (HX + 5.6);
    // MB.box solda l, sağda r yüzünü kullanır. İlk geçişte yalnız
    // dış yüzü, ikinci geçişte kutunun kalan beş yüzünü ekle.
    const skip = outside ? (s > 0 ? 'tbfkl' : 'tbfkr') : (s > 0 ? 'r' : 'l');
    mb.box(front + s * 3 - 3, 0, -11, front + s * 3 + 3, 6.5, 11, steel, skip);
  }
  club(-1, true);
  club(1, true);
  split();
  // kafesin dibinde beton bant
  const P = rimPath(-0.08, 1);
  for (let i = 0; i < P.length - 1; i++) {
    const [x0, z0, nx0, nz0] = P[i], [x1, z1, nx1, nz1] = P[i + 1];
    mb.quadN([x0, 0.01, z0], [x1, 0.01, z1], [x1 - nx1 * 2.6, 0.01, z1 - nz1 * 2.6], [x0 - nx0 * 2.6, 0.01, z0 - nz0 * 2.6], up, up, up, up, pave);
  }
  // Çoklu çizimde her beton dilimini ayrı sına, tekli çizimde çiftleri koru.
  split(multi ? 2 : 4);
  // Cephe önce derinlik yazsın. Pencere ve panoların örttüğü
  // taşıyıcı duvarı daha sonra çizerek piksel yükünü azalt.
  // Kale arkasındaki camlı kulüp katı, oyuncu tüneli ve kafese asılı skor ekranı.
  for (const s of [-1, 1]) {
    const front = s * (HX + 5.6), accent = C(TEAM[s > 0 ? 1 : 0].hex, 1);
    // Pano cepheden önce derinlik yazsın. İki yüzeyi ayrı ele.
    const x = s * (HX + 0.04);
    mb.box(x - 0.13, 3.98, -3.88, x + 0.13, 6.10, 3.88, dark);
    split();
    const facade = (d, y, z, h, w, col) => {
      const x = front - s * d;
      mb.quad([x, y, z], [x, y, z + w], [x, y + h, z + w], [x, y + h, z], col, [x + s, y, z]);
    };
    for (let k = -8; k < 8; k++) {
      const z = k * 1.34;
      facade(0.04, 5.52, z, 0.09, 1.26, led);
      facade(0.03, 3.55, z, 2.36, 1.26, C(k % 3 ? '#436b92' : '#82afca', -0.25));
      if (k < -2 || k >= 2) facade(0.03, 0.1, z, 2.68, 1.26, dark);
      // Pencere ile altındaki duvar birlikte, bitişik bölümden bağımsız.
      split();
    }
    facade(0.04, 0, -2.54, 2.68, 5.08, C('#050910'));
    facade(0.05, 2.82, -10.93, 0.22, 21.86, accent);
    split(2);
    // Çatı saçağı duvarla aynı yükseklikte, en üstte kalmalı.
    club(s, false);
    facade(1.81, 6.11, -11.25, 0.1, 22.5, led);
    mb.box(front - s * 0.8 - 1, 6.02, -11.3, front - s * 0.8 + 1, 6.5, 11.3, dark);
    split(6);
    const face = x - s * 0.17;
    mbT.tquad([face, 4.1, -s * 3.76], [face, 4.1, s * 3.76], [face, 5.98, s * 3.76], [face, 5.98, -s * 3.76], 0, 0, 1, 1, [x, 4, 0]);
  }
  // uzak apartmanlar (ışıklı pencereler)
  for (let i = 0; i < 46; i++) {
    const a = (i / 46) * TAU + R() * 0.08, d = 72 + R() * 26;
    const x = Math.cos(a) * d * 1.25, z = Math.sin(a) * d;
    const w = 9 + R() * 9, dd = 8 + R() * 6, h = 10 + R() * 26;
    const fc = ['#c9b8a2', '#a8b4c2', '#d6c6b0', '#9ea8b8', '#c4a99a'][Math.floor(R() * 5)];
    mb.push().T(x, 0, z, Math.PI / 2 - a);
    mb.box(-w / 2, 0, -dd / 2, w / 2, h, dd / 2, C(fc));
    mb.box(-w / 2 - 0.2, h, -dd / 2 - 0.2, w / 2 + 0.2, h + 0.5, dd / 2 + 0.2, C('#5d5248'));
    const rows = Math.floor(h / 3.1), cols = Math.floor(w / 2.4);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      if (R() < 0.42) continue;
      const wx = -w / 2 + 1.2 + c * 2.4, wy = 1.6 + r * 3.1, wc = R() < 0.8 ? C('#ffd38a', 0.5) : C('#9fd0ff', 0.5);
      mb.quad([wx - 0.55, wy, -dd / 2 - 0.03], [wx + 0.55, wy, -dd / 2 - 0.03], [wx + 0.55, wy + 1.3, -dd / 2 - 0.03], [wx - 0.55, wy + 1.3, -dd / 2 - 0.03], wc, [wx, wy, 0]);
    }
    mb.pop();
    split();
  }
  // ağaçlar
  for (let i = 0; i < 30; i++) {
    const a = R() * TAU, d = 34 + R() * 22;
    const x = Math.cos(a) * d * 1.15, z = Math.sin(a) * d * 0.95;
    if (Math.abs(x) < HX + 16 && Math.abs(z) < HZ + 8) continue;
    const h = 4 + R() * 3, gc = ['#24552e', '#2c6236', '#1f4a2a'][i % 3];
    mb.cyl(x, 0, z, 0.22, h * 0.45, 0.16, 7, C('#4a3426'));
    // Kadraja yalnız gövde girerse yaprakları, yalnız tepe girerse gövdeyi ele.
    split();
    mb.sphereS(x, h * 0.62, z, h * 0.32, h * 0.38, h * 0.32, C(gc), 10, 7);
    // Uzak kanada bakarken kadraja yalnızca ağacın tepesi girebilir.
    // Kutuplar onar, aradaki her kuşak yirmişer üçgenden oluşuyor.
    split(multi ? 10 : 0);
  }
  // yedek kulübesi bankları (uzun kenarların dışında)
  for (const s of [-1, 1]) {
    for (const bx of [-7, 7]) {
      const z = s * (HZ + 1.6);
      mb.box(bx - 2.2, 0.42, z - 0.25, bx + 2.2, 0.5, z + 0.25, C('#c46a2b', -0.2));
      mb.box(bx - 2.2, 0.5, z + s * 0.2, bx + 2.2, 0.95, z + s * 0.28, C('#c46a2b', -0.2));
      for (const lx of [-1.9, 1.9]) mb.box(bx + lx - 0.04, 0, z - 0.2, bx + lx + 0.04, 0.42, z + 0.2, C('#555555'));
      // Oturak, sırtlık ve iki ayak ayrı kutular.
      split(12);
    }
  }
  // En geniş yüzeyi sona bırak. Bina ve kaldırımın arkasındaki asfaltı derinlik testi eler.
  // Çimin altını boyama. İç köşeler kavisli sınırın içinde kalsın.
  // Ortak köşeli dört yamuk, asfaltın dış çevresini boşluksuz kaplar.
  const rect = (a, b) => [[-a, ASPHALT_Y, -b], [-a, ASPHALT_Y, b], [a, ASPHALT_Y, b], [a, ASPHALT_Y, -b]];
  const outside = rect(ASPHALT_HALF, ASPHALT_HALF), inside = rect(HX - CR * 0.4, HZ - CR * 0.4);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    mb.quadN(outside[i], outside[j], inside[j], inside[i], up, up, up, up, asph);
    split();
  }
}
// tribün (uzun kenarın dışında, kafesin arkasında): basamaklar, koltuklar, ön korkuluk + bayraklar, arka duvar, çatı ve çatı lambaları
const ST_X = 17.4, ST_Z0 = HZ + 2.35, ST_ROW = 0.82, ST_RISE = 0.48, ST_N = 8, ST_Y0 = 0.95;
const stRow = (r) => ({ z0: ST_Z0 + r * ST_ROW, z1: ST_Z0 + (r + 1) * ST_ROW, y: ST_Y0 + r * ST_RISE });
const ST_AISLE = [-11.6, 0, 11.6];
// Direk ve kumaş aynı sıra ve ankrajı paylaşır.
const ST_FLAGS = [[-15.8, 3], [-9.6, 5], [-5.4, 1], [3.2, 1], [7.6, 5], [13.8, 3]];
const flagBase = (x, r, s) => [x, stRow(r).y + 2.05, s * stRow(r).z0];
// İki tribünün basamakları ve koltukları simetrik. İkinci tarafı z
// ekseninde yansıt, farklı bayrak ve direk köşelerini tamponun sonuna ekle.
// Görüş sınırları ve indeks dizileri iki taraf için ayrı kalır.
function standMeshes(X, seed) {
  // Çoklu çizimde ayrı bir WebGL çağrısı açmadan kadraj dışındaki
  // bayrak ve direkleri atla. Uzantı yoksa yakın aralıkları birleştir.
  const gap = X?.surfaceDraw ? 12 : 48;
  const stands = [-1, 1].map(sd => {
    const { mb, parts } = staticGeometry((buf, split) => standModel(buf, sd, seed, split), 16);
    return { sd, mb, parts, packed: indexStatic(mb) };
  });
  const [a, b] = stands;
  const left = a.mb.d, right = b.mb.d;
  // Model ileride 16 bit sınırını aşarsa ayrı tamponlarla çiz.
  if (!a.packed || !b.packed || left.length + right.length > 65535 * 10) {
    return stands.map(({sd, mb, parts, packed}) => ({
      sd, m: staticRanges(X, packed ? buildIndexed(X, packed) : mb.build(X), parts, gap)
    }));
  }
  // indexStatic sıkıştırmayı yerinde yapar. Boşalan alan ikinci
  // tribünün benzersiz köşelerine yettiği sürece yeniden ayırma.
  let data = new Float32Array(left.buffer);
  let end = left.length;
  const remap = new Uint16Array(right.length / 10);
  for (let i = 0; i < right.length; i += 10) {
    right[i + 2] *= -1;
    right[i + 5] *= -1;
    let k = 0;
    while (k < 10 && left[i + k] === right[i + k]) k++;
    if (k === 10) remap[i / 10] = i / 10;
    else {
      if (end === data.length) {
        data = new Float32Array(left.length + right.length);
        data.set(new Float32Array(left.buffer));
      }
      remap[i / 10] = end / 10;
      for (let j = 0; j < 10; j++) data[end++] = right[i + j];
    }
  }
  const indices = b.packed.ix;
  for (let i = 0; i < indices.length; i++) indices[i] = remap[indices[i]];
  a.mb.d = data.subarray(0, end);
  const shared = a.mb.build(X);
  const model = new Float32Array([1,0,0,0, 0,1,0,0, 0,0,-1,0, 0,0,0,1]);
  const mirror = { ...shared, model, sharedVertices: true };
  return [
    { sd: -1, m: staticRanges(X, addIndices(X, shared, a.packed.ix), a.parts, gap) },
    { sd: 1, m: staticRanges(X, addIndices(X, mirror, indices), b.parts, gap) }
  ];
}

function standModel(mb, s, seed, split) {
  const R = KY_R(seed * 7 + (s > 0 ? 3 : 9));
  const con = C('#8d939c', 0), conD = C('#6e747d', 0), wall = C('#202d45'), roofC = C('#324566', -0.2), trim = C('#ffcf56', 1);
  const zf = (z) => s * z;
  const cenB = [0, -5, zf(HZ + 30)];
  // Her sıranın iki yüzü aynı kutuda kalsın. Korkuluğu, bayrakları
  // ve direkleri komşu parçanın sınırlarına katma.
  // basamaklar: basma yüzü + rıht (her sıra)
  for (let r = 0; r < ST_N; r++) {
    const { z0, z1, y } = stRow(r);
    mb.quad([-ST_X, y, zf(z0)], [ST_X, y, zf(z0)], [ST_X, y, zf(z1)], [-ST_X, y, zf(z1)], r % 2 ? con : C('#959ba4', 0), [0, y - 5, zf((z0 + z1) / 2)]);
    mb.quad([-ST_X, y - ST_RISE, zf(z0)], [ST_X, y - ST_RISE, zf(z0)], [ST_X, y, zf(z0)], [-ST_X, y, zf(z0)], conD, [0, y, zf(z0 + 3)]);
  }
  split(4);
  // ön duvar (korkuluk) ve üstünde ince boru
  const zF = ST_Z0 - 0.02, hF = ST_Y0 + 0.42;
  mb.quad([-ST_X, 0, zf(zF)], [ST_X, 0, zf(zF)], [ST_X, hF, zf(zF)], [-ST_X, hF, zf(zF)], wall, [0, hF / 2, zf(zF + 3)]);
  mb.quad([-ST_X, hF, zf(zF)], [ST_X, hF, zf(zF)], [ST_X, hF, zf(zF + 0.25)], [-ST_X, hF, zf(zF + 0.25)], trim, [0, hF - 2, zf(zF)]);
  split();
  // takım bayrakları (ön duvarda): şeritli kumaş, sol yarı kırmızı tribün, sağ yarı mavi tribün
  for (let i = 0; i < 9; i++) {
    const x = -ST_X + 2.2 + i * 3.9 + (R() - 0.5) * 0.6, w = 1.5 + R() * 1.4, team = x < -4 ? 0 : x > 4 ? 1 : (R() < 0.5 ? 0 : 1);
    const cA = team ? C('#2a64e0', 0) : C('#e0322b', 0), cB = C('#f4f4ef', 0), st = 5;
    for (let k = 0; k < st; k++) {
      const xa = x - w / 2 + (k / st) * w, xb = x - w / 2 + ((k + 1) / st) * w;
      mb.quad([xa, 0.18, zf(zF - 0.03)], [xb, 0.18, zf(zF - 0.03)], [xb, hF - 0.1, zf(zF - 0.03)], [xa, hF - 0.1, zf(zF - 0.03)], k % 2 ? cB : cA, [x, 0.5, zf(zF + 2)]);
    }
    split();
  }
  // koltuklar: her sırada 0,58 m arayla, merdiven boşlukları hariç; tribün yarısına göre renk blokları
  const SEAT = [C('#d8382e', -0.35), C('#2f6fe3', -0.35), C('#e9e9e4', -0.35), C('#f2c230', -0.35)];
  // Kamera alt basamakları görürken üst sıralar kadraj dışında kalabilir.
  // Bir sıra soldan sağa, sonraki sağdan sola. Kamera kaleye gidince
  // kadraj dışında kalan iki sıra ucu aynı boşlukta birleşir.
  const seats = [[]];
  for (let x = -ST_X + 0.45; x < ST_X - 0.3; x += 0.58) {
    const block = seats[seats.length - 1];
    if (ST_AISLE.some(a => Math.abs(x - a) < 0.75)) {
      if (block.length) seats.push([]);
    } else block.push(x);
  }
  const reversed = seats.slice().reverse().map(block => block.slice().reverse());
  for (let r = 0; r < ST_N; r++) for (const block of r % 2 ? reversed : seats) {
    split(8);
    const { z1, y } = stRow(r), zb = z1 - 0.16;
    for (const x of block) {
      const col = x < -4 ? SEAT[(r + 7) % 9 === 0 ? 2 : 0] : x > 4 ? SEAT[(r + 3) % 9 === 0 ? 2 : 1] : SEAT[r % 3 === 0 ? 3 : 2];
      const xa = x - 0.21, xb = x + 0.21;
      mb.quad([xa, y + 0.4, zf(zb)], [xb, y + 0.4, zf(zb)], [xb, y + 0.82, zf(zb)], [xa, y + 0.82, zf(zb)], col, [x, y + 0.6, zf(zb + 2)]);
      mb.quad([xa, y + 0.42, zf(zb - 0.36)], [xb, y + 0.42, zf(zb - 0.36)], [xb, y + 0.42, zf(zb)], [xa, y + 0.42, zf(zb)], shade(col, 0.85), [x, y - 2, zf(zb)]);
    }
  }
  split(8);
  // merdiven boşlukları: sarı kenarlı açık şerit
  for (const ax of ST_AISLE) for (let r = 0; r < ST_N; r++) {
    const { z0, z1, y } = stRow(r);
    mb.quad([ax - 0.6, y + 0.004, zf(z0)], [ax + 0.6, y + 0.004, zf(z0)], [ax + 0.6, y + 0.004, zf(z0 + 0.1)], [ax - 0.6, y + 0.004, zf(z0 + 0.1)], trim, [ax, y - 2, zf(z0)]);
  }
  split(4);
  const zB = ST_Z0 + ST_N * ST_ROW, yTop = ST_Y0 + ST_N * ST_RISE;
  // arka duvar (çatıya kadar) + yan duvarlar (eğimli)
  const yR = yTop + 3.1;
  mb.quad([-ST_X - 0.3, 0, zf(zB)], [ST_X + 0.3, 0, zf(zB)], [ST_X + 0.3, yR, zf(zB)], [-ST_X - 0.3, yR, zf(zB)], wall, [0, yR / 2, zf(zB + 3)]);
  for (const sx of [-1, 1]) {
    const x = sx * (ST_X + 0.3), P0 = [x, 0, zf(ST_Z0 - 0.05)], P1 = [x, hF + 0.2, zf(ST_Z0 - 0.05)], P2 = [x, yR, zf(zB)], P3 = [x, 0, zf(zB)];
    mb.quad(P0, P3, P2, P1, wall, [x - sx * 3, 2, zf((ST_Z0 + zB) / 2)]);
    mb.quad(P0, P3, P2, P1, wall, [x + sx * 3, 2, zf((ST_Z0 + zB) / 2)]);
  }
  split(2);
  for (const [x, r] of ST_FLAGS) {
    const [, y, z] = flagBase(x, r, s);
    mb.cyl(x, y - 1.25, z, 0.035, 2.58, 0.026, 5, C('#d0deef', 0));
    split();
  }
  // Öne yükselen çatı, takım renklerinde alın, kafes kiriş ve projektör sıraları.
  const zR0 = ST_Z0 + 0.9, yF = yR + 0.55, th = 0.32;
  mb.quad([-ST_X - 0.6, yR, zf(zB + 0.2)], [ST_X + 0.6, yR, zf(zB + 0.2)], [ST_X + 0.6, yF, zf(zR0)], [-ST_X - 0.6, yF, zf(zR0)], roofC, [0, yR - 5, zf((zB + zR0) / 2)]);
  mb.quad([-ST_X - 0.6, yR + th, zf(zB + 0.2)], [ST_X + 0.6, yR + th, zf(zB + 0.2)], [ST_X + 0.6, yF + th, zf(zR0)], [-ST_X - 0.6, yF + th, zf(zR0)], C('#4a525e', 0), [0, yR - 5, zf((zB + zR0) / 2)]);
  const span = ST_X + 0.6, light = C('#b9deff', 1), metal = C('#7c91ae', -0.35);
  const beam = (x0, x1, y0, y1, h, depth, color) => {
    const z = zf(zR0 + depth);
    mb.quad([x0, y0, z], [x1, y1, z], [x1, y1 + h, z], [x0, y0 + h, z], color, [0, yF, zf(zB)]);
  };
  beam(-span, span, yF, yF, th, -0.01, wall);
  beam(-span, span, yF - 0.78, yF - 0.78, 0.11, 0.03, metal);
  for (const side of [-1, 1]) {
    const team = C(TEAM[side < 0 ? 0 : 1].hex, 1);
    beam(side * span, 0, yF + 0.08, yF + 0.08, 0.16, -0.03, team);
    for (let k = 0; k < 10; k++) {
      const x = k * span / 10, a = yF - 0.7;
      beam(side * x, side * (x + 0.9), a, yF, 0.09, 0.04, metal);
      beam(side * (x + 0.9), side * (x + 1.8), yF, a, 0.09, 0.04, metal);
      if (k % 2) continue;
      beam(side * x, side * (x + 1.8), a + 0.14, a + 0.14, 0.42, -0.05, wall);
      for (let j = 0; j < 4; j++) {
        const u = x + 0.09 + j * 0.42;
        beam(side * u, side * (u + 0.35), a + 0.21, a + 0.21, 0.27, -0.08, light);
      }
    }
  }
  split();
  // çatı taşıyıcıları (arka duvarda, ince)
  for (let x = -ST_X; x <= ST_X + 0.01; x += ST_X / 2) {
    mb.box(x - 0.12, 0, zf(zB) - 0.12, x + 0.12, yR, zf(zB) + 0.12, C('#2c323b', -0.2));
    split();
  }
  void cenB;
}
// tribün seyircileri: 64×128 hücrelik doku atlası (16 tip × 2 duruş: kollar aşağı / kollar havada, atkı)
function crowdAtlas(seed) {
  const cv = document.createElement('canvas');
  cv.width = 512; cv.height = 512;
  const g = cv.getContext('2d'), R = KY_R(seed * 13 + 1);
  const SK = ['#f2c39a', '#e6b08a', '#c68a5e', '#f6d3b2', '#a56c46', '#efbd92', '#d79f78', '#8c5a3c', '#ebbb96'];
  const HC = ['#2a1a12', '#141011', '#5b3520', '#1f1612', '#8a5a34', '#c9a04e', '#3b2416'];
  const PANT = ['#1f2a44', '#2b2d33', '#3d4250', '#25324a', '#1a1b20', '#4a4237'];
  const NEU = ['#f2f2f0', '#2b2f38', '#7a8290', '#3b5d3a', '#7a2433', '#d9c49a', '#40507a', '#e0a030'];
  for (let v = 0; v < 16; v++) {
    const team = v < 6 ? 0 : v < 12 ? 1 : 2;
    const shirt = team === 0 ? ['#e0322b', '#c9241f', '#f04a3e', '#f2f2f0', '#e0322b', '#b81e1a'][v % 6] : team === 1 ? ['#2a64e0', '#1d4fc4', '#3b78f0', '#f2f2f0', '#2a64e0', '#173f9e'][v % 6] : NEU[v % NEU.length];
    const tc = team === 0 ? '#e0322b' : team === 1 ? '#2a64e0' : null;
    const o = { skin: SK[Math.floor(R() * SK.length)], hair: HC[Math.floor(R() * HC.length)], shirt, pant: PANT[Math.floor(R() * PANT.length)], scarf: tc && R() < 0.75 ? tc : null, cap: R() < 0.2, wide: 0.9 + R() * 0.25, R };
    for (const pose of [0, 1]) drawFan(g, (v % 8) * 64, (Math.floor(v / 8) + pose * 2) * 128, o, pose);
  }
  return cv;
}
function drawFan(g, x0, y0, o, pose) {
  const cx = x0 + 32, sk = o.skin, sh = o.shirt, w = 15 * o.wide;
  const shd = (hex, f) => { const c = hexRGB(hex); return `rgb(${Math.round(Math.min(255, c[0] * 255 * f))},${Math.round(Math.min(255, c[1] * 255 * f))},${Math.round(Math.min(255, c[2] * 255 * f))})`; };
  g.save();
  g.beginPath(); g.rect(x0, y0, 64, 128); g.clip();
  // bacaklar + ayakkabı
  g.fillStyle = o.pant; g.fillRect(cx - 11, y0 + 86, 9.5, 38); g.fillRect(cx + 1.5, y0 + 86, 9.5, 38);
  g.fillStyle = '#1a1a1c'; g.fillRect(cx - 12, y0 + 121, 11, 6); g.fillRect(cx + 1, y0 + 121, 11, 6);
  // gövde (soldan ışık)
  const gr = g.createLinearGradient(cx - w, 0, cx + w, 0); gr.addColorStop(0, shd(sh, 1.08)); gr.addColorStop(0.6, shd(sh, 0.92)); gr.addColorStop(1, shd(sh, 0.68));
  g.fillStyle = gr;
  g.beginPath(); g.moveTo(cx - w, y0 + 50); g.quadraticCurveTo(cx - w - 1, y0 + 44, cx - w + 6, y0 + 43); g.lineTo(cx + w - 6, y0 + 43); g.quadraticCurveTo(cx + w + 1, y0 + 44, cx + w, y0 + 50); g.lineTo(cx + w - 2, y0 + 92); g.lineTo(cx - w + 2, y0 + 92); g.closePath(); g.fill();
  // kollar
  const arm = (sx) => {
    g.strokeStyle = shd(sh, sx < 0 ? 1.0 : 0.75); g.lineWidth = 7.5; g.lineCap = 'round';
    g.beginPath();
    if (pose === 0) { g.moveTo(cx + sx * (w - 2), y0 + 48); g.lineTo(cx + sx * (w + 1), y0 + 74); }
    else { g.moveTo(cx + sx * (w - 3), y0 + 49); g.lineTo(cx + sx * (w + 5), y0 + 22); }
    g.stroke();
    g.strokeStyle = shd(sk, sx < 0 ? 1.0 : 0.8); g.lineWidth = 6;
    g.beginPath();
    if (pose === 0) { g.moveTo(cx + sx * (w + 1), y0 + 74); g.lineTo(cx + sx * (w - 1), y0 + 88); }
    else { g.moveTo(cx + sx * (w + 5), y0 + 22); g.lineTo(cx + sx * (w + 9), y0 + 6); }
    g.stroke();
  };
  arm(-1); arm(1);
  // atkı: boyunda ya da iki elle havada gerili
  if (o.scarf) {
    const st = (x, y, wd, h, vert) => { for (let i = 0; i < 5; i++) { g.fillStyle = i % 2 ? '#f4f4ef' : o.scarf; if (vert) g.fillRect(x, y + (i * h) / 5, wd, h / 5 + 0.5); else g.fillRect(x + (i * wd) / 5, y, wd / 5 + 0.5, h); } };
    if (pose === 1) st(cx - w - 9, y0 + 2, 2 * w + 18, 7, false);
    else { st(cx - 9, y0 + 42, 18, 6, false); st(cx + 3, y0 + 46, 6, 24, true); }
  }
  // boyun + baş + saç
  g.fillStyle = shd(sk, 0.85); g.fillRect(cx - 3.5, y0 + 36, 7, 9);
  const hg = g.createRadialGradient(cx - 3, y0 + 26, 2, cx, y0 + 30, 11); hg.addColorStop(0, shd(sk, 1.08)); hg.addColorStop(1, shd(sk, 0.78));
  g.fillStyle = hg; g.beginPath(); g.ellipse(cx, y0 + 29, 8.5, 10, 0, 0, TAU); g.fill();
  g.fillStyle = o.cap ? (o.scarf || '#22262e') : o.hair;
  g.beginPath(); g.ellipse(cx, y0 + 24, 9, 7.5, 0, Math.PI, TAU); g.fill();
  if (o.cap) { g.fillRect(cx - 9, y0 + 23, 18, 3); g.fillRect(cx - 2, y0 + 23, 13, 2.5); }
  else { g.fillRect(cx - 9, y0 + 23, 2.5, 7); g.fillRect(cx + 6.5, y0 + 23, 2.5, 7); }
  // yüz: gözler, ağız (kollar havadaysa açık)
  g.fillStyle = 'rgba(25,15,10,0.85)'; g.fillRect(cx - 4.2, y0 + 29, 2, 1.6); g.fillRect(cx + 2.2, y0 + 29, 2, 1.6);
  if (pose === 1) { g.beginPath(); g.ellipse(cx, y0 + 34.5, 2.2, 2.4, 0, 0, TAU); g.fillStyle = 'rgba(40,12,10,0.9)'; g.fill(); }
  else { g.fillStyle = 'rgba(90,40,30,0.6)'; g.fillRect(cx - 2, y0 + 34.5, 4, 1); }
  g.restore();
}
// seyirci yerleşimi: tribün sırası başına ~0,6 m; %80 dolu; sol yarı kırmızı, sağ yarı mavi taraftar, orta karışık
// tepe dizisi (köşe başına): [x, y, z, köşeX(-0,5..0,5), köşeY(0..1), tip, evre, takım, ölçek]
function crowdVerts(s, seed) {
  const R = KY_R(seed * 17 + (s > 0 ? 5 : 11)), out = [], extra = [];
  // Negatif ölçek dalgalanan kumaşı belirtir. Seyircilerle aynı çizim çağrısında.
  for (const [x, r] of ST_FLAGS) {
    const p = flagBase(x, r, s), phase = hsh(x, s);
    for (let i = 0; i < 10; i++) {
      for (const [dx, y] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) {
        out.push(...p, (i + dx) / 10, y, 0, phase, x < 0 ? 0 : 1, -1);
      }
    }
  }
  for (let r = 0; r < ST_N; r++) {
    const { z0, z1, y } = stRow(r);
    for (let x = -ST_X + 0.5; x < ST_X - 0.4; x += 0.6) {
      if (ST_AISLE.some((a) => Math.abs(x - a) < 0.8)) continue;
      if (R() > 0.8) continue;
      // Düşük kalitede bütün sıralardan seyirci kalsın, tampon yeniden kurulmasın.
      const dst = hsh(x, r + seed) < 0.66 ? out : extra;
      const xs = x + (R() - 0.5) * 0.18, zs = s * (z1 - 0.34 + (R() - 0.5) * 0.12);
      const team = xs < -4 ? (R() < 0.9 ? 0 : 2) : xs > 4 ? (R() < 0.9 ? 1 : 2) : (R() < 0.4 ? 0 : R() < 0.67 ? 1 : 2);
      const v = team === 0 ? Math.floor(R() * 6) : team === 1 ? 6 + Math.floor(R() * 6) : 12 + Math.floor(R() * 4);
      const ph = R(), sc = 0.9 + R() * 0.16;
      const C4 = [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 0], [0.5, 1], [-0.5, 1]];
      for (const [qx, qy] of C4) dst.push(xs, y, zs, qx, qy, v, ph, team, sc);
    }
  }
  return { data: new Float32Array(out.concat(extra)), low: out.length / 9 };
}
// sabit tohumlu rastgele
const KY_R = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

/* ============================ top ============================ */
// Klasik siyah-beyaz top: 12 beşgen (ikosahedron köşe yönleri) koyu, dikişler hafif gri
const ICO = (() => {
  const p = (1 + Math.sqrt(5)) / 2, L = [];
  for (const a of [-1, 1]) for (const b of [-1, 1]) { L.push([0, a, b * p], [a, b * p, 0], [b * p, 0, a]); }
  return L.map((v) => { const l = Math.hypot(...v); return v.map((x) => x / l); });
})();
function ballColors(snow) {
  return [
    C(snow ? '#ff7417' : '#f7f7f3', -0.55),
    C(snow ? '#1a1b22' : '#16171c', -0.55),
    C(snow ? '#d9561a' : '#b9bcc4', -0.4)
  ];
}
// Küre üreticisi aynı noktayı komşu üçgenlere aynı nesneyle verir.
// Konuma göre yuvarlama yapma, kutupların ve dikişlerin sırası korunsun.
class BallGrid extends MB {
  constructor() {
    super('lit');
    this.ids = new Map();
    this.indices = [];
    this.snow = new MB('lit');
    this.normalColors = ballColors(false);
    this.snowColors = ballColors(true);
  }
  vtx(p, normal, panel) {
    let id = this.ids.get(p);
    if (id === undefined) {
      id = this.ids.size;
      this.ids.set(p, id);
      super.vtx(p, normal, this.normalColors[panel]);
      this.snow.vtx(p, normal, this.snowColors[panel]);
    }
    this.indices.push(id);
    return this;
  }
}
function ballGrid() {
  const mb = new BallGrid();
  // Yüz, beşgen ve dikiş için renk seçimini iki topa birden uygula.
  ballModel(mb, [0, 1, 2]);
  return { mb, ix: new Uint16Array(mb.indices) };
}
function buildBalls(X) {
  const grid = ballGrid();
  const normal = buildIndexed(X, grid);
  const snow = grid.mb.snow.build(X);
  snow.ib = normal.ib;
  snow.count = normal.count;
  return [normal, snow];
}
// top: klasik beyaz-siyah; karda turuncu (karlı zeminde görünsün)
function ballModel(mb, [Wt, Bk, Sm]) {
  mb.sphereS(0, 0, 0, 1, 1, 1, Wt, 34, 22, (x, y, z) => {
    let best = -1;
    for (const v of ICO) { const d = x * v[0] + y * v[1] + z * v[2]; if (d > best) best = d; }
    if (best > 0.925) return Bk;
    if (best > 0.905) return Sm;
    return Wt;
  });
}


/* ============================ ses ============================ */
// Tribün: synth.py ile sentezlenmiş kalabalık kayıtları (haliSahaSes.js, oyun açılınca ayrıca yüklenir; önizlemede window.__HS_SES)
// + anlık sentez: davul, toplu el çırpma, tek tük ıslık, top / direk / file / düdük. Hepsi stadyum yankısından geçer.
const kickSound = (kind) => kind === 'pass' || kind === 'lob' ? kind : 'kick';
const HS_SES = { c: null, p: null, out: null };
const SES_SIRA = ['bed', 'hype', 'goal', 'ooh', 'clap', 'boo', 'hey'];
const sesLead = (b) => { const d = b.getChannelData(0); for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i]) > 0.003) return Math.max(0, i / b.sampleRate - 0.004); return 0; };
function hsSesLoad(c) {
  if (HS_SES.c === c && HS_SES.p) return HS_SES.p;
  HS_SES.c = c;
  const out = HS_SES.out = {};
  const src = window.__HS_SES ? Promise.resolve(window.__HS_SES) : import('./haliSahaSes.js').then((m) => m.SES);
  HS_SES.p = src.then(async (S) => {
    for (const k of SES_SIRA.filter((q) => S && S[q]).concat(Object.keys(S || {}).filter((q) => !SES_SIRA.includes(q)))) {
      try {
        const bin = atob(S[k].d), u = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
        const b = await new Promise((res, rej) => { const r = c.decodeAudioData(u.buffer, res, rej); if (r && r.then) r.then(res, rej); });
        out[k] = { b, L: S[k].L, s0: S[k].L ? 0.1 : sesLead(b) };
      } catch (e) { console.warn('[halisaha ses]', k, e && e.message); }
    }
    return out;
  }).catch((e) => { console.warn('[halisaha ses] yüklenemedi', e && e.message); return {}; });
  return HS_SES.p;
}
class HSnd extends Snd {
  constructor() { super(); this.cr = null; this.crEx = 0; this.crLvl = 1; this.crVol = 0.78; this.vb = null; }
  // Halısaha'nın efekt çıkışı. Ortak ses ve müzik kanallarındaki ayarlara dokunma.
  kit() {
    const k = super.kit();
    if (!k || this.output) return k;
    const bus = k.ctx.createGain();
    bus.connect(k.bus);
    this.output = bus;
    this.k = { ...k, bus };
    this.syncMute();
    return this.k;
  }
  syncMute() {
    if (!this.output) return;
    const silent = sfx.isMuted() || document.hidden;
    if (this.silent === silent) return;
    this.silent = silent;
    const g = this.output.gain, t = this.k.ctx.currentTime;
    g.cancelScheduledValues(t);
    if (silent) g.setValueAtTime(0, t);
    else g.setTargetAtTime(1, t, 0.012);
  }
  on() { return !document.hidden && super.on(); }
  fx(name, power = 0, pan = 0) {
    this.syncMute();
    this.pan = pan;
    try { super.fx(name, power); } finally { this.pan = 0; }
  }
  // ---- yankı (stadyum): ConvolverNode, üretilmiş stereo darbe yanıtı ----
  verb() {
    if (this.vb && this.vb.c === this.k.ctx) return this.vb;
    const c = this.k.ctx, sr = c.sampleRate, n = Math.floor(sr * 1.9), b = c.createBuffer(2, n, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      let lp = 0, lp2 = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr, w = Math.random() * 2 - 1, a = Math.min(0.93, 0.18 + t * 0.55);
        lp += (1 - a) * (w - lp); lp2 += 0.5 * (lp - lp2);
        d[i] = t < 0.011 ? 0 : (lp * 0.6 + lp2 * 0.6) * Math.pow(1 - t / 1.9, 2.2) * Math.exp(-t * 1.6) * (t < 0.06 ? 1.6 : 1);
      }
      // erken yansımalar: panolar ve kafes
      for (const [dl, g] of [[0.013, 0.5], [0.021, -0.38], [0.034, 0.3], [0.047, -0.22], [0.066, 0.16]]) d[Math.floor((dl + ch * 0.003) * sr)] += g;
    }
    const cv = c.createConvolver(); cv.normalize = true; cv.buffer = b;
    const wet = c.createGain(); wet.gain.value = 0.42;
    cv.connect(wet).connect(this.k.bus);
    this.vb = { c, cv, wet };
    return this.vb;
  }
  // olay çıkışı: kuru (yana kaydırılmış) + yankı payı
  ev(rv = 0.2, pan = this.pan || 0) {
    const c = this.k.ctx, g = c.createGain();
    g.gain.value = 1;
    g.connect(this.out(pan));
    if (rv > 0) { const s = c.createGain(); s.gain.value = rv; g.connect(s).connect(this.verb().cv); }
    setTimeout(() => { try { g.disconnect(); } catch { /* yok */ } }, 4000);
    return g;
  }
  whistle(t, dur, vol = 0.2) {
    const c = this.k.ctx, o = this.ev(0.45);
    const f0 = 3020 + Math.random() * 140;
    const car = c.createOscillator(), h2 = c.createOscillator(), lfo = c.createOscillator();
    car.type = 'sine'; h2.type = 'sine'; lfo.type = 'triangle';
    car.frequency.setValueAtTime(f0 * 0.965, t); car.frequency.linearRampToValueAtTime(f0, t + 0.035);
    h2.frequency.setValueAtTime(f0 * 1.93, t); h2.frequency.linearRampToValueAtTime(f0 * 2, t + 0.035);
    lfo.frequency.setValueAtTime(27 + Math.random() * 5, t);
    // bilye: frekans ve genlik titreşimi (düdüğün "trrr" sesi)
    const fm = c.createGain(); fm.gain.value = 120; lfo.connect(fm); fm.connect(car.frequency);
    const am = c.createGain(); am.gain.value = 0.62; const ad = c.createGain(); ad.gain.value = 0.38; lfo.connect(ad).connect(am.gain);
    const hg = c.createGain(); hg.gain.value = 0.14;
    const g = c.createGain();
    g.gain.value = 0.0001; g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.018);
    g.gain.setValueAtTime(vol, t + Math.max(0.03, dur - 0.05));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    car.connect(am); h2.connect(hg).connect(am); am.connect(g).connect(o);
    [car, h2, lfo].forEach((x) => { x.start(t); x.stop(t + dur + 0.05); });
    this.noise(t, dur, vol * 0.18, { type: 'bandpass', freq: 3100, q: 2.5, attack: 0.012 }, 0, o);
    this.noise(t, 0.05, vol * 0.25, { type: 'bandpass', freq: 1800, q: 0.8, attack: 0.003 }, 0, o);
  }
  ooh(t, vol = 1) {
    if (this.crowdFx('ooh', 0.85 * vol, t - this.k.ctx.currentTime)) return;
    for (let i = 0; i < 5; i++) this.tone(180 + i * 37 + Math.random() * 20, t + i * 0.02, 0.9, 'sawtooth', 0.018 * vol, 150 + i * 30, 0.25);
    this.noise(t, 1.0, 0.16 * vol, { type: 'bandpass', freq: 620, to: 420, q: 1.1, attack: 0.25 });
  }
  // ---- top sesleri ----
  kick(t, v, kind) {
    const o = this.ev(0.1 + 0.3 * v);
    if (kind === 'pass' || kind === 'lob') {
      const high = kind === 'lob';
      this.tone(high ? 178 : 208, t, high ? 0.085 : 0.052, 'sine', 0.22 + 0.34 * v, 90, 0.0015, 0, o);
      this.noise(t, 0.036, 0.17 + 0.28 * v, { type: 'bandpass', freq: high ? 720 : 1100, q: 1.4, attack: 0.001 }, 0, o);
      if (high) this.noise(t + 0.01, 0.24, 0.095, { type: 'bandpass', freq: 2100, to: 680, q: 0.8, attack: 0.012 }, 0, o);
      return;
    }
    this.tone(118 + 50 * v, t, 0.06 + 0.04 * v, 'sine', 0.42 + 0.5 * v, 52, 0.0012, 0, o);          // tok gövde
    this.noise(t, 0.04 + 0.015 * v, 0.4 + 0.5 * v, { type: 'bandpass', freq: 400 + 140 * v, q: 2.4, attack: 0.0007 }, 0, o);   // top derisi
    this.noise(t, 0.012, 0.14 + 0.4 * v, { type: 'highpass', freq: 2600, q: 0.7, attack: 0.0004 }, 0, o);   // krampon şaklaması
    if (v > 0.55) this.noise(t + 0.006, 0.2, 0.05 + 0.08 * v, { type: 'bandpass', freq: 1500, to: 520, q: 0.9, attack: 0.004 }, 0, o);   // hava
  }
  // ---- tribün ----
  crowd(on) {
    if (!on) { this.crWant = false; this.crowdStop(); return; }
    this.crWant = true;
    if (this.cr) return;
    if (!this.live()) {
      if (!this.crWait) this.crWait = setInterval(() => { if (this.live() && this.crWant) { clearInterval(this.crWait); this.crWait = null; this.crowd(true); } }, 400);
      return;
    }
    const k = this.k, c = k.ctx;
    const out = c.createGain(); out.gain.value = 0.0001; out.connect(k.bus);
    // tok ve yumuşak: alçak frekans biraz kalkık, tiz biraz kısık
    const lo = c.createBiquadFilter(); lo.type = 'lowshelf'; lo.frequency.value = 240; lo.gain.value = 5;
    const hi = c.createBiquadFilter(); hi.type = 'highshelf'; hi.frequency.value = 3800; hi.gain.value = -4;
    lo.connect(hi).connect(out);
    const bedG = c.createGain(), hypeG = c.createGain(), chG = c.createGain();
    bedG.gain.value = 0.0001; hypeG.gain.value = 0.0001; chG.gain.value = 1;
    bedG.connect(lo); hypeG.connect(lo); chG.connect(out);
    const cr = this.cr = { c, out, lo, bedG, hypeG, chG, srcs: [], buf: null, ex: 0, nextWh: c.currentTime + 2, nextCh: c.currentTime + 14 + Math.random() * 12, chEnd: 0 };
    this.verb();
    hsSesLoad(c);
    cr.buf = HS_SES.out;
    cr.timer = setInterval(() => this.crowdTick(), 100);
    this.prepareDrum(cr);
  }
  crowdLoops() {
    const cr = this.cr, c = cr.c, B = cr.buf;
    const loop = (nm, g, pan, off) => {
      const s = B[nm];
      if (!s || !s.L) return;
      const src = c.createBufferSource();
      src.buffer = s.b; src.loop = true; src.loopStart = s.s0; src.loopEnd = s.s0 + s.L;
      if (c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = pan; src.connect(p).connect(g); } else src.connect(g);
      src.start(c.currentTime + 0.03, s.s0 + off * s.L);
      cr.srcs.push(src);
    };
    // aynı kaydın iki farklı yerinden sol/sağ: ilişkisiz, geniş stereo uğultu
    loop('bed', cr.bedG, -0.7, 0); loop('bed', cr.bedG, 0.7, 0.5);
    loop('hype', cr.hypeG, -0.6, 0.15); loop('hype', cr.hypeG, 0.6, 0.65);
  }
  crowdStop() {
    if (this.crWait) { clearInterval(this.crWait); this.crWait = null; }
    const cr = this.cr;
    if (!cr) return;
    this.cr = null;
    clearInterval(cr.timer);
    clearTimeout(cr.drumTimer);
    try {
      const t = cr.c.currentTime;
      cr.out.gain.cancelScheduledValues(t); cr.out.gain.setValueAtTime(Math.max(0.0001, cr.out.gain.value), t);
      cr.out.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
      setTimeout(() => { cr.srcs.forEach((s) => { try { s.stop(); } catch { /* yok */ } }); try { cr.out.disconnect(); } catch { /* yok */ } }, 800);
    } catch { /* yok say */ }
  }
  crowdTick() {
    this.syncMute();
    const cr = this.cr;
    if (!cr || !this.live()) return;
    const t = cr.c.currentTime;
    const muted = this.silent;
    const level = this.replaying ? 0.45 : t < this.focusUntil ? 0.66 : 1;
    if (cr.level !== level) {
      cr.level = level;
      cr.out.gain.setTargetAtTime(this.crVol * level, t, level < 1 ? 0.035 : 0.3);
    }
    if (!cr.loops && cr.buf.bed && cr.buf.hype) { cr.loops = true; this.crowdLoops(); }
    if (muted || !cr.loops) return;
    const ex = clamp(this.crEx || 0, 0, 1), L = this.crLvl;
    cr.bedG.gain.setTargetAtTime(Math.max(0.0001, (0.95 - 0.35 * ex) * L), t, 0.6);
    cr.hypeG.gain.setTargetAtTime(Math.max(0.0001, (0.035 + 0.85 * ex * ex) * L), t, ex > cr.ex ? 0.3 : 1.1);
    cr.ex = ex;
    if (t > cr.nextWh) { cr.nextWh = t + 2 + Math.random() * 6 - 1.5 * ex; if (L > 0.5) this.fanWhistle(t + Math.random() * 0.2, 0.5 + 0.7 * ex); }
    // tezahürat: oyun sakinken arada bir davul + el + "HEY"
    if (this.crChant && L > 0.5 && ex < 0.3 && t > cr.nextCh) { cr.chEnd = this.chant(t + 0.05); cr.nextCh = cr.chEnd + 22 + Math.random() * 26; }
    if (cr.chEnd > t && ex > 0.55) this.chantStop();
  }
  // tek kalabalık kaydı (bir kez): ad, ses, gecikme (sn), hız
  crowdFx(nm, vol = 1, delay = 0, rate = 1) {
    const cr = this.cr, s = cr && cr.buf && cr.buf[nm];
    if (!s || !this.on()) return false;
    const c = cr.c, src = c.createBufferSource(), g = c.createGain();
    src.buffer = s.b; src.playbackRate.value = rate; g.gain.value = vol;
    src.connect(g).connect(cr.lo);
    src.start(c.currentTime + Math.max(0, delay), s.s0);
    return true;
  }
  fanWhistle(t, v = 1) {
    const c = this.k.ctx, o = this.ev(0.6, (Math.random() - 0.5) * 1.4), d = 0.3 + Math.random() * 0.7, f = 2100 + Math.random() * 1300;
    const os = c.createOscillator(), g = c.createGain();
    os.type = 'sine'; os.frequency.setValueAtTime(f, t);
    if (Math.random() < 0.5) { os.frequency.linearRampToValueAtTime(f * 1.18, t + d * 0.5); os.frequency.linearRampToValueAtTime(f * 0.96, t + d); }
    else os.frequency.exponentialRampToValueAtTime(f * (1.15 + Math.random() * 0.2), t + d);
    this.env(g, t, 0.03, 0.012 * v, d);
    os.connect(g).connect(o); os.start(t); os.stop(t + d + 0.1);
  }
  // Henüz tamamlanmamış bir tamponu çalma. Erken golde drumBuf kalanını
  // aynı faz ve filtre durumuyla bitirir. Sesin başlama saati değişmez.
  prepareDrum(cr) {
    if (this.drum?.c === cr.c && this.drum.ready) return;
    const step = () => {
      if (this.cr !== cr || this.k?.ctx !== cr.c) return;
      try {
        if (!this.drumBuf(4096)) cr.drumTimer = setTimeout(step, 16);
      } catch { /* Gerekirse ilk vuruşta tekrar dene. */ }
    };
    cr.drumTimer = setTimeout(step, 16);
  }
  normalizeBuffer(d) {
    let pk = 0; for (let i = 0; i < d.length; i++) pk = Math.max(pk, Math.abs(d[i]));
    if (pk > 0) for (let i = 0; i < d.length; i++) d[i] /= pk;
  }
  bufOf(key, sec, fn) {
    const c = this.k.ctx;
    this.bufs = this.bufs && this.bufs.c === c ? this.bufs : { c };
    if (this.bufs[key]) return this.bufs[key];
    const sr = c.sampleRate, n = Math.floor(sr * sec), b = c.createBuffer(1, n, sr), d = b.getChannelData(0);
    fn(d, sr, n);
    this.normalizeBuffer(d);
    return (this.bufs[key] = b);
  }
  drumBuf(limit = Infinity) {
    const c = this.k.ctx, sr = c.sampleRate, n = Math.floor(sr * 1.1);
    if (this.drum?.c !== c) {
      this.drum = { c, b: c.createBuffer(1, n, sr), pos: 0, ph: 0, lp: 0, ready: false };
    }
    const drum = this.drum;
    if (drum.ready) return drum.b;
    const d = drum.b.getChannelData(0), end = Math.min(n, drum.pos + limit);
    let { ph, lp } = drum;
    for (let i = drum.pos; i < end; i++) {
      const t = i / sr, f = 54 + 62 * Math.exp(-t * 32);
      ph += (TAU * f) / sr;
      lp += 0.12 * ((Math.random() * 2 - 1) - lp);
      d[i] = Math.sin(ph) * Math.exp(-t * 4.2) + 0.34 * Math.sin(ph * 1.59 + 0.4) * Math.exp(-t * 8) + 0.16 * Math.sin(ph * 2.14) * Math.exp(-t * 14) + lp * 1.6 * Math.exp(-t * 55);
    }
    drum.ph = ph; drum.lp = lp; drum.pos = end;
    if (end < n) return null;
    this.normalizeBuffer(d);
    drum.ready = true;
    return drum.b;
  }
  clapBuf() {
    // 70 kişi aynı anda (±25 ms) el çırpar
    return this.bufOf('clap', 0.32, (d, sr, n) => {
      for (let p = 0; p < 70; p++) {
        const t0 = 0.03 + (Math.random() + Math.random() - 1) * 0.022, i0 = Math.floor(t0 * sr), L = Math.floor(sr * 0.03);
        const f = 900 + Math.random() * 1500, r = Math.exp(-Math.PI * (f / 4) / sr), cs = 2 * r * Math.cos((TAU * f) / sr), a = 0.3 + Math.random() * 0.7, dec = 0.003 + Math.random() * 0.004;
        let y1 = 0, y2 = 0;
        for (let i = 0; i < L && i0 + i < n; i++) { const x = (Math.random() * 2 - 1) * Math.exp(-i / (dec * sr)); const y = x + cs * y1 - r * r * y2; y2 = y1; y1 = y; d[i0 + i] += (y * 0.25 + x * 0.6) * a; }
      }
    });
  }
  playBuf(b, t, vol, dest, rate = 1) {
    const c = this.k.ctx, s = c.createBufferSource(), g = c.createGain();
    s.buffer = b; s.playbackRate.value = rate; g.gain.value = vol;
    s.connect(g).connect(dest); s.start(t);
    return s;
  }
  // tezahürat: güm . güm . güm güm güm . | güm+el+HEY . . . güm . . . (3 kez, giderek güçlenir)
  chant(t0) {
    const cr = this.cr;
    if (!cr) return t0;
    const c = cr.c, e = 60 / 128 / 2, dr = this.drumBuf(), cl = this.clapBuf();
    cr.chG.gain.cancelScheduledValues(t0); cr.chG.gain.setValueAtTime(1, t0);
    const vOut = c.createGain(); vOut.gain.value = 1; vOut.connect(cr.chG);
    const sv = c.createGain(); sv.gain.value = 0.55; vOut.connect(sv).connect(this.verb().cv);
    const P = [[0, 1], [2, 1], [4, 1], [5, 1], [6, 1], [8, 2], [12, 3]];
    const R = 3 + (Math.random() < 0.4 ? 1 : 0);
    cr.chSrc = [];
    for (let r = 0; r < R; r++) {
      const v = 0.55 + 0.15 * r;
      for (const [s, k] of P) {
        const t = t0 + (r * 16 + s) * e;
        cr.chSrc.push(this.playBuf(dr, t, 0.75 * v * (k === 2 ? 1.15 : 1), vOut, 0.98 + Math.random() * 0.04));
        if (k !== 3) cr.chSrc.push(this.playBuf(cl, t + 0.012, 0.32 * v, vOut));
        if (k === 2 && cr.buf.hey) { const s2 = c.createBufferSource(), g = c.createGain(); s2.buffer = cr.buf.hey.b; g.gain.value = 0.85 * v; s2.connect(g).connect(vOut); s2.start(t - 0.02, cr.buf.hey.s0); cr.chSrc.push(s2); }
      }
    }
    return t0 + R * 16 * e;
  }
  chantStop() {
    const cr = this.cr;
    if (!cr) return;
    const t = cr.c.currentTime;
    cr.chG.gain.cancelScheduledValues(t); cr.chG.gain.setValueAtTime(Math.max(0.0001, cr.chG.gain.value), t); cr.chG.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
    (cr.chSrc || []).forEach((s) => { try { s.stop(t + 0.55); } catch { /* yok */ } });
    cr.chSrc = []; cr.chEnd = 0;
    cr.nextCh = Math.max(cr.nextCh, t + 18 + Math.random() * 14);
  }
  stopAll() {
    super.stopAll();
    this.crowd(false);
    // Planlanmış davul, düdük ve uzun yankı oyunlar menüsüne taşmasın.
    if (this.output) {
      this.output.gain.cancelScheduledValues(this.k.ctx.currentTime);
      this.output.gain.setTargetAtTime(0, this.k.ctx.currentTime, 0.008);
      const out = this.output;
      setTimeout(() => out.disconnect(), 60);
    }
  }
  _fx(name, a = 0) {
    const t = this.k.ctx.currentTime;
    switch (name) {
      case 'pass': case 'lob': case 'kick':
        this.focusUntil = t + (name === 'kick' ? 0.38 : 0.2);
        this.kick(t, clamp(a, 0, 1), name);
        break;
      case 'replay': {
        const o = this.ev(0.16);
        this.noise(t, 0.26, 0.12, { type: 'bandpass', freq: 420, to: 2600, q: 0.8, attack: 0.05 }, 0, o);
        this.tone(392, t + 0.025, 0.16, 'sine', 0.11, 392, 0.008, 0, o);
        this.tone(587, t + 0.11, 0.25, 'sine', 0.085, 587, 0.01, 0, o);
        break;
      }
      case 'tap': { const o = this.ev(0.06); this.tone(170, t, 0.045, 'sine', 0.07 + 0.06 * a, 85, 0.0015, 0, o); this.noise(t, 0.02, 0.04 + 0.05 * a, { type: 'bandpass', freq: 700, q: 1.4, attack: 0.0008 }, 0, o); break; }
      case 'head': { const o = this.ev(0.25); this.tone(190, t, 0.08, 'sine', 0.22 + 0.15 * a, 105, 0.0015, 0, o); this.noise(t, 0.05, 0.14 + 0.08 * a, { type: 'bandpass', freq: 560, q: 1.6, attack: 0.0008 }, 0, o); this.noise(t, 0.01, 0.05, { type: 'highpass', freq: 2200, attack: 0.0005 }, 0, o); break; }
      case 'touch': { const o = this.ev(0.12); this.tone(150, t, 0.06, 'sine', 0.22, 80, 0.0015, 0, o); this.noise(t, 0.028, 0.12, { type: 'bandpass', freq: 520, q: 1.8, attack: 0.0008 }, 0, o); break; }
      case 'bounce': { const v = clamp(a, 0, 1), o = this.ev(0.15 * v); this.tone(105, t, 0.07, 'sine', 0.06 + 0.24 * v, 64, 0.0015, 0, o); this.noise(t, 0.025, 0.04 + 0.1 * v, { type: 'bandpass', freq: 380, q: 1.5, attack: 0.001 }, 0, o); break; }
      case 'wall': {
        // pano (tok) + kafes teli şıngırtısı
        const v = clamp(a || 0.7, 0.15, 1), o = this.ev(0.4);
        this.tone(100, t, 0.12, 'sine', 0.36 * v, 58, 0.002, 0, o);
        this.noise(t, 0.08, 0.3 * v, { type: 'bandpass', freq: 360, q: 1.5, attack: 0.001 }, 0, o);
        for (let i = 0; i < 9; i++) this.noise(t + 0.012 + i * 0.026 + Math.random() * 0.008, 0.02, 0.07 * v * Math.exp(-i * 0.32), { type: 'bandpass', freq: 2600 + Math.random() * 1800, q: 4, attack: 0.0008 }, 0, o);
        break;
      }
      case 'post': {
        // alüminyum direk: serbest kiriş kipleri (1 : 2,76 : 5,40 : 8,93), uzun çınlama
        const o = this.ev(0.55), f = 540 * (0.94 + Math.random() * 0.12);
        [[1, 0.2, 1.4], [2.76, 0.13, 0.95], [5.4, 0.07, 0.6], [8.93, 0.035, 0.35]].forEach(([r, v, d]) => this.tone(f * r, t, d, 'sine', v, f * r * 0.997, 0.0008, 0, o));
        this.tone(160, t, 0.09, 'sine', 0.38, 72, 0.001, 0, o);
        this.noise(t, 0.025, 0.28, { type: 'bandpass', freq: 2600, q: 1.1, attack: 0.0005 }, 0, o);
        this.ooh(t + 0.12, 1.1);
        this.crowdBoost(0.9, 2.5);
        break;
      }
      case 'net': {
        const v = clamp(a || 1, 0.2, 1), o = this.ev(0.3);
        this.noise(t, 0.5, 0.32 * v, { type: 'bandpass', freq: 850, to: 2600, q: 0.6, attack: 0.012 }, 0, o);
        this.noise(t, 0.22, 0.24 * v, { type: 'lowpass', freq: 420, q: 0.7, attack: 0.004 }, 0, o);
        for (let i = 0; i < 6; i++) this.noise(t + 0.025 + i * 0.04, 0.03, 0.05 * v * Math.exp(-i * 0.3), { type: 'bandpass', freq: 3000 + Math.random() * 1600, q: 3, attack: 0.001 }, 0, o);
        break;
      }
      case 'whistle': this.whistle(t, a || 0.3); break;
      case 'whistleEnd': this.whistle(t, 0.3); this.whistle(t + 0.45, 0.3); this.whistle(t + 0.9, 1.05); this.crowdFx('clap', 1, 1.7); this.crowdBoost(0.6, 4); break;
      case 'goal':
        this.duck(0.2, 4);
        this.chantStop();
        if (!this.crowdFx('goal', 1.0)) { this.cheer(t, 3.0); this.cheer(t + 0.5, 2.4); this.noise(t, 2.6, 0.5, { type: 'bandpass', freq: 900, to: 700, q: 0.6, attack: 0.15 }); }
        this.crowdBoost(1, 7);
        { const dr = this.cr && this.drumBuf(); if (dr) { const o = this.ev(0.5); [0, 0.235, 0.47, 0.705, 0.82, 0.94, 1.18].forEach((d, i) => this.playBuf(dr, t + 1.3 + d, i === 6 ? 0.62 : 0.48, o)); } }
        break;
      case 'save': {
        const o = this.ev(0.3);
        this.tone(210, t, 0.09, 'sine', 0.38, 105, 0.0015, 0, o);
        this.noise(t, 0.06, 0.22, { type: 'bandpass', freq: 820, q: 1.2, attack: 0.0008 }, 0, o);
        this.ooh(t + 0.06, 0.9);
        this.crowdFx('clap', 0.55, 1.0);
        this.crowdBoost(0.8, 2);
        break;
      }
      case 'miss': this.ooh(t, 0.9); this.crowdBoost(0.7, 1.6); break;
      case 'foul': this.crowdFx('boo', 0.3 + 0.5 * clamp(a, 0, 1), 0.15); break;
      case 'kickoff': this.crowdFx('clap', 0.8, 0.05); this.crowdBoost(0.55, 2.5); break;
      case 'intro': {
        // Kısa açılış motifi davulla birlikte girer, başlama düdüğüne yer bırakır.
        const out = this.ev(0.44);
        [294, 440, 587, 740, 659, 587].forEach((f, i) => {
          const start = t + [0.4, 0.87, 1.34, 1.57, 1.81, 2.28][i];
          this.tone(f, start, i === 5 ? 0.7 : 0.25, 'triangle', 0.095, f, 0.018, 0, out);
          this.tone(f / 2, start, 0.35, 'sine', 0.1, f / 2, 0.01, 0, out);
        });
        this.crowdFx('clap', 0.95, 0.15); this.crowdFx('hey', 0.6, 1.4); this.crowdFx('hey', 0.6, 2.35); this.crowdBoost(0.8, 4.8);
        const dr = this.cr && this.drumBuf();
        if (dr) { const o = this.ev(0.5); [0.4, 0.87, 1.34, 1.57, 1.81, 2.28, 2.75, 3.22, 3.45, 3.69].forEach((d, i) => this.playBuf(dr, t + d, i % 5 === 4 ? 0.6 : 0.45, o)); }
        break;
      }
      case 'tackle': { const o = this.ev(0.25); this.noise(t, 0.26, 0.26, { type: 'bandpass', freq: 620, to: 260, q: 0.8, attack: 0.008 }, 0, o); this.tone(125, t, 0.1, 'sine', 0.32, 66, 0.0015, 0, o); break; }
      case 'slide': { const o = this.ev(0.15); this.noise(t, 0.4, 0.2, { type: 'bandpass', freq: 1700, to: 480, q: 0.7, attack: 0.02 }, 0, o); break; }
      case 'call': this.tone(880, t, 0.08, 'sine', 0.14, 1180, 0.004); this.tone(1180, t + 0.08, 0.1, 'sine', 0.12); break;
      default: super._fx(name, a);
    }
  }
  // tribünü bir süre coşkulu tut (gol, direk, kurtarış)
  crowdBoost(v, sec) { this.crB = { v, until: performance.now() + sec * 1000 }; }
  crowdSet(ex, lvl, chant) {
    const b = this.crB;
    if (b && performance.now() < b.until) ex = Math.max(ex, b.v * Math.min(1, (b.until - performance.now()) / 1500));
    this.crEx = ex; this.crLvl = lvl; this.crChant = chant;
  }
}

/* ============================ stil ============================ */
const STYLE_HS = `
/* Ekran dönerken düğme odağı sahayı kaydırmasın. Paneller kendi içinde kayar. */
#ky.hs{background:#071022;overflow:clip;touch-action:none}
#ky.hs .lt2{position:absolute;inset:0 0 36%;pointer-events:none;opacity:0;background:radial-gradient(ellipse 76% 106% at 38% -12%,#e6f4ffab,#a4d3ff59 41%,transparent 88%)}
#ky.hs .hud .r1{gap:6px}
#ky.hs .em-b:not(.side) b{width:36px;height:36px;font-size:23px;border-width:2px}
#ky.hs .sb{position:absolute;left:50%;top:calc(env(safe-area-inset-top,0px) + 8px);transform:translateX(-50%);display:flex;align-items:stretch;border-radius:14px;overflow:hidden;box-shadow:0 4px 14px rgba(0,0,0,.45);font-weight:800;pointer-events:none;border:2px solid rgba(255,255,255,.85)}
#ky.hs .sb .tn{display:flex;align-items:center;gap:6px;padding:4px 10px;font-size:13px;letter-spacing:.04em;color:#fff;text-shadow:0 1px 0 rgba(0,0,0,.35)}
#ky.hs .sb .t0{background:linear-gradient(180deg,#ff5a4e,#c9281f)}#ky.hs .sb .t1{background:linear-gradient(180deg,#4b8dff,#1f4fc4)}
#ky.hs .sb .t0.me,#ky.hs .sb .t1.me{box-shadow:inset 0 -3px 0 rgba(255,255,255,.9)}
#ky.hs .sb .sc{display:grid;place-items:center;min-width:30px;padding:0 6px;font-size:22px;background:#0c1428;color:#fff;font-variant-numeric:tabular-nums}
#ky.hs .sb .clk{display:grid;place-items:center;padding:0 9px;font-size:15px;background:#ffd23f;color:#1c1633;font-variant-numeric:tabular-nums;min-width:52px}
#ky.hs .sb .clk.gg{background:#ff8a00;color:#fff;animation:hsgg .8s ease-in-out infinite alternate}
@keyframes hsgg{to{background:#ffd23f;color:#1c1633}}
#ky.hs .sb .sc.pop,#ky.hs .sb .sc.popAlt{animation:hspop .5s cubic-bezier(.2,1.6,.4,1)}
@keyframes hspop{0%{transform:scale(1.9)}100%{transform:scale(1)}}
#ky.hs .sb .sc.popAlt{animation-name:hspopAlt}
@keyframes hspopAlt{0%{transform:scale(1.9)}100%{transform:scale(1)}}
#ky.hs .ctlL{position:absolute;inset:0;pointer-events:none}
#ky.hs .joy{position:absolute;left:0;top:0;width:124px;height:124px;margin:-62px 0 0 -62px;border-radius:50%;background:radial-gradient(circle,rgba(255,255,255,.12),rgba(255,255,255,.04) 70%);border:3px solid rgba(255,255,255,.55);display:none;pointer-events:none}
#ky.hs .joy i{position:absolute;left:50%;top:50%;width:54px;height:54px;margin:-27px 0 0 -27px;border-radius:50%;background:rgba(255,255,255,.88);box-shadow:0 3px 10px rgba(0,0,0,.35)}
#ky.hs .joyh{position:absolute;left:calc(env(safe-area-inset-left,0px) + 46px);bottom:calc(env(safe-area-inset-bottom,0px) + 40px);width:104px;height:104px;border-radius:50%;border:3px dashed rgba(255,255,255,.4);display:grid;place-items:center;font-size:12px;font-weight:800;letter-spacing:.08em;color:rgba(255,255,255,.75);text-align:center;line-height:1.1;pointer-events:none;transition:opacity .3s}
#ky.hs .joyh.off{opacity:0}
#ky.hs .btns{position:absolute;right:calc(env(safe-area-inset-right,0px) + 16px);bottom:calc(env(safe-area-inset-bottom,0px) + 16px);width:206px;height:190px;pointer-events:none}
#ky.hs .ab{position:absolute;pointer-events:auto;border-radius:50%;display:grid;place-items:center;font-weight:900;color:#fff;letter-spacing:.04em;text-shadow:0 2px 0 rgba(0,0,0,.35);-webkit-tap-highlight-color:transparent;border:3px solid rgba(255,255,255,.9);box-shadow:0 5px 0 rgba(0,0,0,.35),0 8px 18px rgba(0,0,0,.35);transition:transform .08s,filter .2s,opacity .2s;padding:0}
#ky.hs .ab.p{right:0;bottom:0;width:102px;height:102px;font-size:15px;--accent:#ff775e}
#ky.hs .ab.p.tk{font-size:12px;letter-spacing:0;--accent:#ffbb4d}
#ky.hs .ab.s{right:113px;bottom:6px;width:78px;height:78px;font-size:12px;--accent:#62adff}
#ky.hs .ab.s.lob{font-size:10.5px}
#ky.hs .ab.s.call{--accent:#55efa2}
#ky.hs .ab.s.press{--accent:#ffd36b}
#ky.hs .ab.t{right:10px;bottom:113px;width:65px;height:65px;font-size:10px;--accent:#d3acff}
#ky.hs .ab.t.kay{--accent:#ffab62}
#ky.hs .ab.u{right:93px;bottom:96px;width:68px;height:68px;font-size:10px;--accent:#5aefe3}
#ky.hs .ab.dim{opacity:.36;filter:grayscale(.7)}
#ky.hs .ab.u.off{opacity:0;pointer-events:none}
#ky.hs .ab .tap-light{position:absolute;inset:0;border-radius:inherit;box-shadow:inset 0 0 14px var(--accent);opacity:0;pointer-events:none}
#ky.hs .ab.on{transform:scale(.94);background:rgba(6,20,37,.94);box-shadow:inset 0 0 18px var(--accent)}
#ky.hs .ab svg{position:absolute;inset:-9px;width:calc(100% + 18px);height:calc(100% + 18px);transform:rotate(-90deg);pointer-events:none;overflow:visible}
#ky.hs .ab svg circle{fill:none;stroke-width:7;stroke-linecap:round}
#ky.hs .ab svg .tr{stroke:rgba(0,0,0,.35)}
#ky.hs .ab svg .zn{stroke:rgba(60,240,130,.9)}
#ky.hs .ab svg .pw{stroke:#fff;stroke-linecap:butt;transition:stroke .1s}
#ky.hs .ab svg .pw.hot{stroke:#ff3b30}
#ky.hs .ab svg .pw.ok{stroke:#3cf082}
#ky.hs canvas.radar{position:absolute;inset:auto;left:calc(env(safe-area-inset-left,0px) + 10px);top:calc(env(safe-area-inset-top,0px) + 10px);width:120px;height:76px;border-radius:12px;background:rgba(6,40,20,.5);border:2px solid rgba(255,255,255,.55);pointer-events:none}
#ky.hs .gmsg{position:absolute;left:0;right:0;top:24%;text-align:center;pointer-events:none}

#ky.hs .lbl{font-size:11px;padding:1px 7px 1px 5px;border-width:1.5px}
#ky.hs .lbl.t0{border-color:#ff8a80}#ky.hs .lbl.t1{border-color:#8ab6ff}
#ky.hs .lbl.me{background:#ffd23f;color:#1c1633;border-color:#1c1633}
#ky.hs .lbl.call::after{content:'⚽?';margin-left:3px}
#ky.hs .lbl.call{background:#16a35a;color:#fff;border-color:#0d6b3a}
#ky.hs .lbl.me::before{content:'';position:absolute;left:4px;right:4px;bottom:-6px;height:3px;border-radius:2px;background:linear-gradient(90deg,#3cf082 calc(var(--st,1)*100%),rgba(0,0,0,.5) 0)}
#ky.hs .lbl.me.lo::before{background:linear-gradient(90deg,#ff8a3c calc(var(--st,1)*100%),rgba(0,0,0,.5) 0)}

#ky.hs .card.hsr{max-width:780px;padding:14px 16px 12px}
#ky.hs .hsr .top{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap}
#ky.hs .hsr .grid{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:12px;margin-top:10px}
@media (max-aspect-ratio:1/1){#ky.hs .hsr .grid{grid-template-columns:minmax(0,1fr)}}
#ky.hs .teams{display:grid;grid-template-columns:1fr 1fr;gap:8px}
#ky.hs .tm{border-radius:16px;padding:8px 9px;border:3px solid var(--ink);min-width:0}
#ky.hs .tm.t0{background:#ffe3e0}#ky.hs .tm.t1{background:#e0ebff}
#ky.hs .tm b{display:flex;align-items:center;gap:6px;font-size:15px}
#ky.hs .tm b i{width:14px;height:14px;border-radius:4px;border:2px solid var(--ink)}
#ky.hs .tm.t0 b i{background:#e8463c}#ky.hs .tm.t1 b i{background:#2f74ea}
#ky.hs .tm ul{list-style:none;margin:6px 0 0;padding:0;display:grid;gap:3px}
#ky.hs .tm li{display:flex;align-items:center;gap:5px;font-size:13px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#ky.hs .tm li em{font-style:normal;font-size:11px;font-weight:800;min-width:20px;height:18px;border-radius:6px;display:inline-grid;place-items:center;background:rgba(0,0,0,.08)}
#ky.hs .tm li.bot{opacity:.55}#ky.hs .tm li.me{color:#000;background:#ffd23f;border-radius:8px;padding:0 4px}
#ky.hs .swap{display:block;width:100%;margin-top:8px;border-radius:14px;border:3px solid var(--ink);background:#fff;font-weight:800;font-size:14px;padding:7px 10px;color:var(--ink)}
#ky.hs .how{margin-top:0;gap:5px}
#ky.hs .how div{font-size:13px}#ky.hs .how .k{flex:0 0 40px;height:30px;font-size:15px}
#ky.hs .opt{margin-top:8px;display:grid;gap:5px}
#ky.hs .opt .r{display:flex;align-items:center;gap:5px;font-size:12px;font-weight:800}
#ky.hs .opt .r .cs{display:flex;flex-wrap:wrap;gap:5px;min-width:0}
#ky.hs .opt .r>span{opacity:.7;min-width:44px}
#ky.hs .opt button{border:2px solid var(--ink);border-radius:99px;background:#fff;color:var(--ink);font:inherit;font-weight:800;padding:3px 9px}
#ky.hs .opt button.on{background:var(--ink);color:#fff}
#ky.hs .hsr .cd{margin-top:8px}
#ky.hs .fin .score{display:flex;align-items:center;justify-content:center;gap:12px;margin-top:6px;font-weight:900;font-size:40px}
#ky.hs .fin .score i{font-style:normal;font-size:14px;padding:4px 10px;border-radius:99px;color:#fff;border:2px solid var(--ink)}
#ky.hs .fin .score i.t0{background:#e8463c}#ky.hs .fin .score i.t1{background:#2f74ea}
#ky.hs .gls{margin:8px 0 0;padding:0;list-style:none;display:flex;flex-wrap:wrap;gap:5px;justify-content:center}
#ky.hs .gls li{font-size:12px;font-weight:800;border-radius:99px;padding:3px 9px;border:2px solid var(--ink)}
#ky.hs .gls li.t0{background:#ffe3e0}#ky.hs .gls li.t1{background:#e0ebff}
/* ---- yayın görünümü (TV): köşe skor tabelası, cam düğmeler, alt bant ---- */
#ky.hs .sb{left:calc(env(safe-area-inset-left,0px) + 14px);top:calc(env(safe-area-inset-top,0px) + 12px);transform:none;height:30px;border:0;border-radius:5px;box-shadow:0 6px 18px rgba(0,0,0,.45);background:rgba(10,13,22,.88);font-weight:800}
#ky.hs .sb .tn{order:1;gap:7px;padding:0 9px 0 7px;font-size:13.5px;letter-spacing:.08em;background:none;text-shadow:none}
#ky.hs .sb .tn::before{content:'';width:4px;height:18px;border-radius:2px;display:block}
#ky.hs .sb .t0::before{background:#ff5246}#ky.hs .sb .t1::before{background:#3d86ff}
#ky.hs .sb .t1{order:4;padding:0 10px 0 7px}
#ky.hs .sb .s0{order:2}#ky.hs .sb .s1{order:3}
#ky.hs .sb .sc{min-width:24px;padding:0 6px;font-size:18px;background:rgba(255,255,255,.07)}
#ky.hs .sb .s0{border-right:1px solid rgba(255,255,255,.16)}
#ky.hs .sb .clk{order:5;min-width:50px;padding:0 9px;font-size:14px;background:#f2f3f5;color:#0b0f18}
#ky.hs .sb .clk.gg{background:#ffb020;color:#0b0f18}
#ky.hs .sb .t0.me,#ky.hs .sb .t1.me{box-shadow:inset 0 -2px 0 #ffd23f}
#ky.hs canvas.radar{left:50%;top:auto;bottom:calc(env(safe-area-inset-bottom,0px) + 10px);transform:translateX(-50%);width:112px;height:70px;border-radius:6px;background:rgba(6,20,12,.42);border:1px solid rgba(255,255,255,.32)}
#ky.hs .ab{background:linear-gradient(150deg,rgba(30,49,68,.78),rgba(5,16,32,.88));border:2px solid var(--accent);box-shadow:0 3px 12px #00132a55,inset 0 0 0 3px #ffffff14;text-shadow:0 1px 3px #000;align-content:center;gap:3px;touch-action:none}
#ky.hs .ab span{position:relative}
#ky.hs .ab .tap-retry{position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);pointer-events:none;background:#ffe29b;color:#132235;text-shadow:none;font:900 10px/24px sans-serif;letter-spacing:0;border-radius:8px;width:48px;text-align:center}
#ky.hs .ab span svg{position:static;display:block;width:24px;height:24px;transform:none;color:var(--accent)}
#ky.hs .ab.p span svg{width:30px;height:30px}
#ky.hs .ab span svg circle{stroke-width:2}
#ky.hs .joyh{border:2px solid #ffffff75;font-size:11px;color:#fff;background:#071e324d}
#ky.hs .joy{border:2px solid #ffffffa6;background:#06182955;box-shadow:inset 0 0 0 7px #ffffff12}
#ky.hs .joy.fast{border-color:#62ffbd}
#ky.hs .joy.fast i{background:#b9ffe1}
#ky.hs .btns{transform-origin:right bottom;transform:scale(var(--pad,1))}
#ky.hs.lefty .btns{right:auto;left:calc(env(safe-area-inset-left,0px) + 16px);transform-origin:left bottom;transform:scale(calc(-1 * var(--pad,1)),var(--pad,1)) translateX(-100%)}
#ky.hs.lefty .ab{transform:scaleX(-1)}
#ky.hs.lefty .ab.on{transform:scale(-.94,.94)}
#ky.hs.lefty .joyh{left:auto;right:calc(env(safe-area-inset-right,0px) + 46px)}
#ky.hs .ball-focus{position:absolute;top:0;left:0;width:18px;height:18px;box-sizing:border-box;pointer-events:none;border:1.5px solid #fffde2;border-radius:50%;box-shadow:0 0 2px 1px #041c2aac,inset 0 0 2px #041c2a88;opacity:0;transition:opacity 90ms linear}
#ky.hs.playbreak .ball-focus,#ky.hs.rpl .ball-focus{display:none}
#ky.hs .edge{position:absolute;pointer-events:none;display:none;background:#ffda5a;color:#101728;border:1px solid #101728;border-radius:12px;padding:2px 6px;font-size:10px;font-weight:900;align-items:center;gap:4px}
#ky.hs .edge i{font-size:14px;line-height:1}
#ky.hs .gmsg{top:auto;bottom:calc(env(safe-area-inset-bottom,0px) + 104px);transition:bottom .45s ease}
#ky.hs .lt{display:inline-flex;align-items:stretch;border-radius:4px;overflow:hidden;box-shadow:0 10px 30px rgba(0,0,0,.5);animation:hslt 3.1s cubic-bezier(.2,.9,.25,1) forwards;text-align:left}
#ky.hs .lt .a{display:grid;place-items:center;padding:0 16px;font-size:30px;font-weight:900;letter-spacing:.06em;color:#fff;font-style:italic}
#ky.hs .lt.t0 .a{background:linear-gradient(180deg,#ff5a4c,#c92a20)}#ky.hs .lt.t1 .a{background:linear-gradient(180deg,#4a8fff,#1d4fc2)}
#ky.hs .lt.yc .a{background:#141821;padding:0 14px}
#ky.hs .lt .card{display:block;width:17px;height:24px;border-radius:3px;background:linear-gradient(160deg,#ffe45c,#f2b800);box-shadow:0 2px 0 rgba(0,0,0,.35);transform:rotate(9deg)}
#ky.hs .lt .b{display:flex;flex-direction:column;justify-content:center;background:#07162bf5;color:#fff;padding:7px 16px 7px 12px;min-width:0}
#ky.hs .lt .b b{font-size:17px;letter-spacing:.02em;white-space:nowrap}
#ky.hs .lt .b small{font-size:12px;font-weight:700;color:#cbdcf0}
#ky.hs .gfx{position:absolute;inset:0;pointer-events:none}
/* Maç açılışı ve yayın grafikleri. Üstteki ses, ayar ve çıkış tuşları serbest kalır. */
#ky.hs .intro{position:absolute;inset:0;z-index:3;pointer-events:none;color:#fff;background:linear-gradient(180deg,#04132999,transparent 50%,#05132bcc);padding:calc(env(safe-area-inset-top,0px) + 51px) calc(env(safe-area-inset-right,0px) + 4vw) calc(env(safe-area-inset-bottom,0px) + 16px) calc(env(safe-area-inset-left,0px) + 4vw);display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-content:center;gap:clamp(6px,3vh,18px) 12vw}
#ky.hs .intro:empty{display:none}

#ky.hs .ihd{grid-column:1/-1;display:flex;align-items:center;justify-content:center;gap:10px;justify-self:center;border-radius:5px;padding:6px 13px;background:#07192eed;box-shadow:0 4px 12px #00122b66;font-size:clamp(11px,3.2vh,14px);font-weight:800;line-height:1.3;white-space:nowrap}
#ky.hs .ihd b{color:#7af4d5;letter-spacing:.09em}
#ky.hs .ihd span{padding-left:10px;border-left:1px solid #ffffff4d}
#ky.hs .lineup{width:min(100%,clamp(152px,31vw,278px));border-radius:7px;overflow:hidden;box-shadow:0 9px 24px #00122b55;--team:#ed423b;--deep:#b41930;animation:hsroster .42s ease-out both}
#ky.hs .lineup.t1{justify-self:end;--team:#337eff;--deep:#1646ae}
#ky.hs .lineup h3{margin:0;display:flex;gap:10px;align-items:center;min-height:clamp(28px,10vh,48px);padding:0 10px;background:linear-gradient(119deg,var(--deep),var(--team) 70%,#ffffff44 70% 74%,var(--team) 74% 78%,#ffffff44 78% 82%,var(--team) 82%),var(--team);font-weight:900;font-size:clamp(13px,3.6vh,20px);color:white;letter-spacing:.02em}
#ky.hs .lineup h3 i{width:18px;height:21px;background:linear-gradient(90deg,white 30%,transparent 30% 43%,white 43% 57%,transparent 57% 70%,white 70%);clip-path:polygon(0 6%,100% 6%,94% 72%,50% 100%,6% 72%)}
#ky.hs .ilu{padding:0;margin:0;list-style:none;background:#07162be8}
#ky.hs .ilu li{display:flex;align-items:center;gap:7px;padding:0 9px 0 3px;height:clamp(20px,7.7vh,36px);font-size:clamp(12px,3.4vh,16px);font-weight:700;border-top:1px solid #ffffff1f}
#ky.hs .ilu b{width:26px;text-align:center;font-size:.92em;color:#bdd2eb;font-variant-numeric:tabular-nums}
#ky.hs .ilu span,#ky.hs .lt .b>*,#ky.hs .rpb b{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#ky.hs .ilu i{font:inherit;font-weight:900;font-size:10px;letter-spacing:.04em;color:#87f5d7}
#ky.hs .ilu li.me{background:#ffda59;color:#09182a}
#ky.hs .ilu .me b,#ky.hs .ilu .me i{color:inherit}
#ky.hs .intro.instant .lineup{animation:none}
@media (min-aspect-ratio:6/5) and (max-height:300px){
 #ky.hs .intro{gap:5px 10vw;padding-top:calc(env(safe-area-inset-top,0px) + 42px);padding-bottom:calc(env(safe-area-inset-bottom,0px) + 9vh)}
 #ky.hs .ihd{padding:3px 9px}
 #ky.hs .lineup h3{min-height:24px}
 #ky.hs .ilu li{height:clamp(16px,7.5vh,21px)}
}
@keyframes hsroster{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
@media (max-aspect-ratio:6/5){
 #ky.hs .intro{gap:14px 10px;align-content:end;padding-bottom:calc(10vh + env(safe-area-inset-bottom,0px))}
 #ky.hs .ihd{flex-wrap:wrap;gap:4px 10px;font-size:12px}
 #ky.hs .ihd b{width:100%;text-align:center}
 #ky.hs .ihd span:first-of-type{border:0;padding:0}
 #ky.hs .lineup{width:100%}
 #ky.hs .lineup h3{font-size:13px;min-height:32px;gap:6px}
 #ky.hs .ilu li{height:clamp(20px,5vh,34px);font-size:13px;gap:4px}
}
#ky.hs.playbreak .btns,#ky.hs.playbreak .ctlL,#ky.hs.playbreak .joyh,#ky.hs.playbreak canvas.radar,#ky.hs.playbreak .lbls,#ky.hs.intro .feed,#ky.hs.celebration .feed,#ky.hs.playbreak .edge,#ky.hs.intro .sb{opacity:0!important;pointer-events:none}
#ky.hs.intro .vig,#ky.hs.rpl .vig{opacity:1;box-shadow:inset 0 9vh 0 #051224,inset 0 -9vh 0 #051224}
#ky.hs.playbreak .gmsg{bottom:calc(env(safe-area-inset-bottom,0px) + 16px)}
#ky.hs .lt{max-width:calc(100% - 36px);vertical-align:bottom}

#ky.hs .lt .b>*{flex:none;line-height:1.35}

#ky.hs .lt .a{font-size:22px;min-width:78px;padding:4px 12px;line-height:1.2}
#ky.hs .lt .a small{font-size:11px;letter-spacing:.03em;font-style:normal}
#ky.hs .lt .result{display:flex;align-items:center;gap:7px;padding:0 14px;font-size:24px;background:#0f2844;color:#fff;font-weight:900;font-variant-numeric:tabular-nums;white-space:nowrap}
#ky.hs .lt .result b{border-bottom:3px solid #ff6058}
#ky.hs .lt .result b:last-child{border-color:#519aff}
#ky.hs .gflash{position:absolute;inset:0;box-shadow:inset 0 0 8vh var(--flash);animation:hsglow 1.1s ease-out forwards}
#ky.hs .gflash.t0{--flash:#ff494d}
#ky.hs .gflash.t1{--flash:#3e8aff}
@keyframes hsglow{from{opacity:.9}to{opacity:0}}
#ky.hs .rpb{position:absolute;bottom:env(safe-area-inset-bottom,0px);left:0;right:0;z-index:3;display:none;align-items:center;gap:12px;background:#051224eb;min-height:44px;padding:0 calc(10px + env(safe-area-inset-right,0px)) 0 calc(16px + env(safe-area-inset-left,0px));color:#fff;font-weight:800;font-size:13px}
#ky.hs.rpl .rpb{display:flex}
#ky.hs .rpb span{color:#79f2d3;letter-spacing:.1em;font-size:11px}
#ky.hs .rpb button{flex:none;height:44px;padding:0 8px;color:white;background:none;border:0;font:inherit;cursor:pointer}
#ky.hs .rpb i{position:absolute;top:0;left:0;width:100%;height:3px;background:#71f9d6;transform-origin:0 0}
#ky.hs .next-ko,#ky.hs .skip-goal{display:none}
#ky.hs.celebration .skip-goal:not([hidden]){display:block;position:absolute;z-index:4;top:calc(env(safe-area-inset-top,0px) + 58px);right:calc(env(safe-area-inset-right,0px) + 16px);height:44px;padding:0 16px;background:#07162bef;border:1px solid #ffffff70;color:#fff;font:inherit;font-weight:800;border-radius:22px}
#ky.hs.celebration:not(.rpl) .next-ko:not(:empty){display:block;position:absolute;bottom:calc(env(safe-area-inset-bottom,0px) + 16px);left:50%;transform:translateX(-50%);border-radius:5px;background:#07162bf2;color:#eef7ff;font-weight:800;font-size:13px;padding:6px 12px;pointer-events:none;white-space:nowrap}
#ky.hs .sb .clk[data-mode]{font-size:13px;line-height:1;padding:2px 6px}
#ky.hs .sb .clk[data-mode]::before{content:attr(data-mode);font-size:10px;font-weight:800}
#ky.hs .sb .clk.urgent{color:#fff;background:#bc2836}
/* Tek bilgi şeridi. Başlama düdüğü ve ipuçları topun üzerini kapatmaz. */
#ky.hs .feed{position:absolute;top:calc(49px + env(safe-area-inset-top,0px));left:calc(12px + env(safe-area-inset-left,0px));right:calc(12px + env(safe-area-inset-right,0px));display:flex;justify-content:center;align-items:center;pointer-events:none;color:#fff;text-align:center}
#ky.hs .feed>*{display:none;max-width:100%;padding:6px 12px;border-radius:5px;background:#06162bea;box-shadow:0 3px 9px #0013293d;font-size:clamp(11px,3vh,14px);font-weight:750;line-height:1.25;overflow-wrap:anywhere}
#ky.hs .feed>.on{display:block;animation:hsroster .14s ease-out}
#ky.hs .feed>.on~.on{display:none}
#ky.hs .feed .hs-take:not([hidden]){display:flex;align-items:center;gap:12px;pointer-events:auto;min-height:44px;border:1px solid #7fffd44a;border-radius:24px;color:#fff;padding:5px 6px 5px 15px;background:#081c31f5;touch-action:manipulation}
#ky.hs .hs-take b{background:#78f7d4;color:#041a32;font-size:13px;padding:7px 14px;border-radius:20px}
#ky.hs .hs-take:disabled b{background:#ffe18a}
#ky.hs .feed .hs-take:not([hidden])~.on,#ky.hs.stalled .feed .hs-take:not([hidden]){display:none}
#ky.hs .feed .headline{color:#fff;letter-spacing:.08em;border-left:4px solid #78f7d4}
#ky.hs .feed .headline.gold{background:#ffda59;color:#041a32;border:0}
#ky.hs .feed .ptag{background:#78f7d4;color:#041a32}
@media(max-aspect-ratio:1/1){#ky.hs .feed{top:calc(94px + env(safe-area-inset-top,0px))}}
@media(prefers-reduced-motion:reduce){
 #ky.hs .lineup,#ky.hs .feed>.on,#ky.hs .lt,#ky.hs .sb .sc.pop,#ky.hs .sb .sc.popAlt,#ky.hs .sb .clk.gg{animation:none}
 #ky.hs .gflash{display:none}
}
@keyframes hslt{0%{transform:translateX(-40px);opacity:0}10%{transform:none;opacity:1}88%{opacity:1}100%{opacity:0}}


#ky.hs .stx{margin:10px auto 4px;max-width:440px;border:2px solid var(--ink);border-radius:14px;padding:8px 12px 4px;background:rgba(255,255,255,.6)}
#ky.hs .stx .sh{display:flex;justify-content:space-between;align-items:center;font-size:10.5px;font-weight:900;letter-spacing:.08em;margin-bottom:2px}
#ky.hs .stx .sh .t0{color:#d23a30}#ky.hs .stx .sh .t1{color:#2560d0}#ky.hs .stx .sh span:nth-child(2){opacity:.55}
#ky.hs .stx .sr{display:grid;grid-template-columns:48px 1fr 48px;align-items:center;margin:3px 0 6px}
#ky.hs .stx .sr b{font-size:15px;font-weight:900;font-variant-numeric:tabular-nums}
#ky.hs .stx .sr b.r{text-align:right}
#ky.hs .stx .sr span{text-align:center;font-size:11.5px;font-weight:800;opacity:.72}
#ky.hs .stx .bar{grid-column:1/-1;display:flex;gap:3px;height:6px;margin-top:3px}
#ky.hs .stx .bar i{display:block;height:100%;border-radius:99px;min-width:3px}
#ky.hs .stx .bar .t0{background:#e8463c}#ky.hs .stx .bar .t1{background:#2f74ea}
#ky.hs table.st{width:100%;border-collapse:collapse;margin-top:8px;font-size:13px}
#ky.hs table.st .rt{display:inline-block;min-width:34px;padding:1px 6px;border-radius:6px;font-weight:900;font-variant-numeric:tabular-nums;background:#e9edf2;color:#1c2430}
#ky.hs table.st .rt.hi{background:#1f9d55;color:#fff}#ky.hs table.st .rt.lo{background:#f3d9d6;color:#8a2a20}
#ky.hs table.st i.yc{display:inline-block;width:8px;height:11px;border-radius:1.5px;background:#f2c200;vertical-align:-1px;margin-left:3px}
#ky.hs table.st th{font-size:11px;opacity:.6;font-weight:800;padding:2px 4px}
#ky.hs table.st td{padding:3px 4px;text-align:center;font-weight:700;border-top:1px solid rgba(0,0,0,.08)}
#ky.hs table.st td.n{text-align:left;white-space:nowrap;max-width:140px;overflow:hidden;text-overflow:ellipsis}
#ky.hs table.st tr.t0 td.n{box-shadow:inset 4px 0 0 #e8463c}#ky.hs table.st tr.t1 td.n{box-shadow:inset 4px 0 0 #2f74ea}
#ky.hs table.st tr.me td{background:#ffd23f}
#ky.hs .best{margin-top:8px;font-weight:800;text-align:center}
#ky.hs .hint{margin-top:8px;text-align:center;font-weight:700;opacity:.7}
@media (max-aspect-ratio:1/1){#ky.hs .sb{top:calc(env(safe-area-inset-top,0px) + 58px)}#ky.hs canvas.radar{display:none!important}}
@media (max-height:360px){#ky.hs .ab.p{width:90px;height:90px}#ky.hs .ab.s{width:68px;height:68px;right:98px}#ky.hs .ab.t{width:56px;height:56px;bottom:100px;right:8px}#ky.hs .ab.u{width:56px;height:56px;bottom:82px;right:84px}#ky.hs .btns{height:166px}#ky.hs canvas.radar{width:110px;height:70px}#ky.hs .gmsg .gl{font-size:70px}}
#ky.hs .hs-link{position:absolute;z-index:22;top:calc(env(safe-area-inset-top,0px) + 54px);left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:9px;width:max-content;max-width:90%;padding:9px 14px;box-sizing:border-box;border-radius:14px;color:#fff;background:#091a2df2;border:1px solid #ffffff33;box-shadow:0 3px 12px #02142744;font-size:13px;font-weight:800;pointer-events:none}
#ky.hs .hs-link::before{content:'';width:9px;height:9px;border-radius:50%;background:#ffcb62;box-shadow:0 0 0 4px #ffcb6224}
#ky.hs .hs-link button{flex:none;pointer-events:auto;touch-action:manipulation;font:inherit;min-height:44px;border:0;border-radius:10px;padding:6px 12px;color:#072332;background:#8cf0ca}
#ky.hs .hs-link button:active{background:#dcf9ed}
#ky.hs .hs-link[hidden],#ky.hs .hs-link button[hidden]{display:none}
#ky.hs.no-field :is(.lbls,.ball-focus,.edge,.radar,.fx){visibility:hidden}
#ky.hs.stalled :is(.btns,.joyh,.feed,.drill){opacity:.38;pointer-events:none}
@media(max-aspect-ratio:1/1){#ky.hs .hs-link{top:calc(env(safe-area-inset-top,0px) + 108px)}}
#ky.hs .hs-foot .train{font:inherit;font-size:14px;font-weight:900;border:2px solid var(--ink);border-radius:13px;background:#dcf9ed;min-height:42px;padding:5px 12px;color:#075844}
#ky.hs .hs-foot:has(.train) .kb{width:auto;flex:1}
#ky.hs .drill{position:absolute;top:calc(8px + env(safe-area-inset-top));left:50%;transform:translateX(-50%);display:flex;max-width:760px;width:calc(100% - 28px - env(safe-area-inset-left) - env(safe-area-inset-right));gap:7px;align-items:center;border-radius:15px;box-sizing:border-box;padding:7px 9px;background:#091a2df2;color:#fff;z-index:19;text-align:left;box-shadow:0 3px 12px #02142744}
#ky.hs .drill[hidden],#ky.hs.training :is(.sb,.hud,.feed,.radar,.ab.u,.ab.t),#ky.hs.training.done .btns{display:none!important}
#ky.hs .drill div{flex:1;line-height:1.25;font-size:13px;font-weight:700}
#ky.hs .drill strong{display:block;color:#72efd1;font-size:14px;font-weight:900}
#ky.hs .drill.miss strong{color:#ffcd78}
#ky.hs .drill button{font:inherit;font-size:13px;line-height:1.1;color:white;border:1px solid #ffffff54;background:#203852;border-radius:10px;min-height:39px;padding:5px 10px;font-weight:800;pointer-events:auto}
#ky.hs .drill button:last-child{background:#72efd1;border-color:#72efd1;color:#061d28}
#ky.hs.training .ab.cue{outline:3px solid #80ffcb;outline-offset:4px}
@media(max-width:600px){
 #ky.hs .drill{gap:5px;width:calc(100% - 16px);padding:6px}
 #ky.hs .drill div,#ky.hs .drill button{font-size:12px}
 #ky.hs .drill button{padding:4px 7px}
 #ky.hs .hs-foot:has(.train){gap:6px}
 #ky.hs .hs-foot .train{font-size:12px;padding-inline:6px}
 #ky.hs .hs-foot:has(.train) .cd span{display:none}
}
@media(max-width:450px){#ky.hs .drill{flex-wrap:wrap}#ky.hs .drill div{flex-basis:100%;order:-1}}
/* Sabit alt satır, kısa ekranlarda yalnızca kadro ve ayarlar kayar. */
#ky.hs .card.hsr{display:flex;flex-direction:column;overflow:hidden;padding:12px 14px;gap:10px}
#ky.hs .hsr .grid{margin:0;overflow:auto;overscroll-behavior:contain;touch-action:pan-y;align-items:start;grid-template-columns:minmax(0,1fr) minmax(0,1fr)}
#ky.hs .hsr .top{align-items:center}
#ky.hs .hsr .top .ex{box-shadow:none}
#ky.hs .hsr .top .ex.arm{font-size:12px;padding:0 6px}
@media(max-width:730px){
 #ky.hs .hsr .top{gap:5px}
 #ky.hs .hsr .top .ex{height:35px;min-width:35px}
 #ky.hs .hsr .top .rule{max-width:44%}
 #ky.hs .top .sub{display:none}
}
@media(max-width:560px){
 #ky.hs .hsr .top .tune{padding:5px 7px}
}
#ky.hs .top .sub{margin:0;font-size:12px}
#ky.hs .tune{margin-left:auto;font-size:13px;font-weight:800;border:2px solid var(--ink);padding:7px 12px;border-radius:14px;background:white}
#ky.hs .hsr .opt{margin:0;gap:7px}
#ky.hs .opt .r>span{min-width:42px}
#ky.hs .opt .cs{flex:1}
#ky.hs .opt button{flex:1;min-height:35px;padding:4px 6px;white-space:nowrap;border-radius:12px}
#ky.hs .opt .weather .cs{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:4px}
#ky.hs .opt .weather button{font-size:11px;padding:2px 0}
#ky.hs .hsr .rule{font-size:12px;line-height:1.32;max-width:47%;font-weight:700}
@media(max-width:780px){
 #ky.hs .opt .weather button{font-size:16px}
 #ky.hs .weather .wx-word{display:none}
}
@media(max-width:540px){
 #ky.hs .hsr .top .rule{order:3;max-width:100%}
}
#ky.hs .tm li.bot{opacity:.76}
#ky.hs .tm ul{grid-template-columns:minmax(0,1fr)}
@media(max-height:410px){
 #ky.hs .hsr .tm ul{gap:1px;margin-top:3px}
 #ky.hs .hsr .tm{padding-block:5px}
 #ky.hs .hsr .swap{margin-top:4px}
}
#ky.hs .tm li span{overflow:hidden;text-overflow:ellipsis}
/* Küçük ekranda sonuçlar kayarken skor ve maç sonu düğmeleri sabit kalır. */
#ky.hs .panel.hs-results{z-index:10}
#ky.hs .fin-head{display:flex;justify-content:space-between;gap:8px;align-items:center;flex-shrink:0}
#ky.hs .fin-head .score{margin:0;font-size:30px;white-space:nowrap}
#ky.hs .fin-body{min-height:0;overflow:auto;touch-action:pan-y pan-x;overscroll-behavior:contain;padding:2px 3px 7px}
#ky.hs .fin-summary{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.16fr);gap:12px;align-items:start}
#ky.hs .fin-summary .stx{margin:0;width:100%;max-width:none;padding:8px 9px}
#ky.hs .fin-body table.st th{position:sticky;top:-2px;z-index:1;background:#f2e6d9;color:#443f4f;opacity:1;padding-block:5px}
#ky.hs .fin-body table.st td.n{padding-left:8px}
#ky.hs .fin-summary .sh{gap:7px;letter-spacing:.02em;text-align:center}
#ky.hs .fin-summary .best{overflow-wrap:anywhere}
#ky.hs .fin .hs-foot .kb{flex:1}
@media(max-width:620px){
 #ky.hs .fin-head .score{font-size:22px;gap:6px}
 #ky.hs .fin-head .score i{font-size:12px;padding:3px 7px}
 #ky.hs .fin-summary{grid-template-columns:minmax(0,1fr);gap:6px}
}
@media(max-width:470px){
 #ky.hs .fin-head{flex-direction:column;gap:2px}
 #ky.hs .fin .hs-foot .kb{font-size:13px}
}
#ky.hs .hs-foot{display:flex;gap:12px;align-items:center;justify-content:space-between;flex-shrink:0;border-top:1px solid #18203530;padding-top:8px}
#ky.hs .hs-foot .cd{margin:0;justify-content:start;font-size:14px}
#ky.hs .hs-foot .kb{margin:0;width:46%;min-height:44px;padding:6px;border-width:3px;font-size:16px}
#ky.hs .hs-controls{margin:auto;padding:14px;width:min(520px,94vw);max-height:90%;background:#101c30;color:white;border:1px solid #526079;border-radius:20px;touch-action:pan-y;overscroll-behavior:contain}
#ky.hs .hs-controls::backdrop{background:#041221aa}
#ky.hs .hs-controls header{display:flex;align-items:center;justify-content:space-between;font-weight:900;font-size:18px;margin-bottom:10px}
#ky.hs .hs-controls button{padding:9px 14px;font-size:14px;font-weight:800;border-radius:12px;background:#ffda5a;color:#101c30}
#ky.hs .hs-controls label{display:flex;align-items:center;justify-content:space-between;gap:8px;font-weight:700;font-size:14px;border-top:1px solid #ffffff26;padding:5px 0}
#ky.hs .hs-controls select{color-scheme:dark;background:#263750;color:#fff;font:inherit;border-radius:10px;padding:8px;min-width:44%}
#ky.hs .hs-controls p{font-size:13px;line-height:1.45;color:#cfdbea;margin:8px 0 0}
#ky.hs .hs-controls b{color:#ffda5a}
#ky.hs .hs-perf{margin:5px 0;background:#071323;border-radius:12px;padding:0 10px;font-size:14px}
#ky.hs .hs-perf summary{padding:12px 0;color:#acebd8;font-weight:800;cursor:pointer}
#ky.hs .hs-perf output{display:block;color:#fff;line-height:1.6;white-space:pre-line;font-variant-numeric:tabular-nums}
#ky.hs .hs-perf div{display:flex;align-items:center;gap:12px;justify-content:space-between}
#ky.hs .hs-perf p{margin:0;font-size:12px}
#ky.hs .hs-perf button{margin:10px 0;background:#263750;color:#fff;min-height:42px}
#ky.hs .fin-body .perf-open{margin:8px 0;padding:10px 14px;border-radius:12px;background:#263750;color:#fff;font-weight:700}
#ky.hs .hs-controls header{position:sticky;top:-14px;z-index:1;background:#101c30;padding:6px 0}
#ky.hs .hs-controls .gear:not([hidden]){display:grid;grid-template-columns:72px 1fr;align-items:center;gap:12px;background:#071323;border-radius:14px;padding:8px 12px;margin-bottom:8px}
#ky.hs .gear label:first-child{border:0}
#ky.hs .gear select{min-width:58%;max-width:65%}
#ky.hs .kit-sample{display:grid;gap:5px;justify-items:center}
#ky.hs .kit-sample strong{display:grid;place-items:center;width:66px;height:62px;color:white;font-size:25px;font-weight:900;text-shadow:0 1px 4px #000a;clip-path:polygon(0 16%,34% 0,40% 9%,60% 9%,66% 0,100% 16%,90% 40%,78% 35%,78% 100%,22% 100%,22% 35%,10% 40%)}
#ky.hs .kit-sample i{width:44px;height:15px;border-radius:4px 100% 5px 3px;border-bottom:3px solid;box-shadow:0 0 0 1px #fff6}
@media(max-width:400px){#ky.hs .hs-controls .gear:not([hidden]){gap:4px;padding:6px}#ky.hs .gear select{font-size:12px;padding:6px 2px}}
@media(max-width:720px),(max-height:360px){
 #ky.hs .card.hsr{padding:8px 10px;gap:6px;border-radius:18px}
 #ky.hs .hsr .grid{gap:7px}
 #ky.hs .hsr .opt{gap:4px}
 #ky.hs .opt button{min-height:32px;font-size:12px}
 #ky.hs .tm{padding:5px;border-width:2px}
 #ky.hs .tm b{font-size:13px}
 #ky.hs .tm li{font-size:12px}
 #ky.hs .swap{font-size:13px;padding:5px}
 #ky.hs .hs-foot{padding-top:5px}
 #ky.hs .ab.p.tk{font-size:11px}
 #ky.hs .top .sub{display:none}
 #ky.hs .hsr .tt{font-size:18px}
 #ky.hs canvas.radar{width:86px;height:55px}
}
@media(max-height:335px){
 #ky.hs .panel{padding-block:6px}
 #ky.hs .opt button{min-height:30px}
 #ky.hs .hsr .opt{gap:3px}
 #ky.hs .hsr .tune{padding:5px 12px}
 #ky.hs .hsr .rule{font-size:11px;line-height:1.2}
 #ky.hs .tm li{line-height:16px}
 #ky.hs .tm li em{height:16px}
}
@media(max-width:540px){
 #ky.hs .hsr .grid{grid-template-columns:minmax(0,1fr)}
 #ky.hs .hs-foot .kb{font-size:13px}
 #ky.hs .hs-foot .cd{font-size:12px;gap:4px}
 #ky.hs .joyh{left:14px;width:clamp(58px,calc(100% - 38px - 191px * var(--pad,1)),84px);height:auto;aspect-ratio:1}
 #ky.hs.lefty .joyh{right:14px;left:auto}
}
`;
const HS_ICONS = {
  shot: 'M3 9l6-6h6l6 6v6l-6 6H9l-6-6z M8 11l4-3 4 3-1.5 5h-5z M12 8V3M8 11L3 9m13 2 5-2M9.5 16 7 19m7.5-3 2.5 3',
  tk: 'M12 2l9 4v6q-1 6-9 10-8-4-9-10V6z M8 12l3 3 5-6',
  pass: 'M3 12h17m-6-6 6 6-6 6M3 7h4M3 17h4',
  lob: 'M3 18Q10-5 21 15m-7-2 7 2-1-7',
  mark: 'M3 8V3h5m8 0h5v5m0 8v5h-5m-8 0H3v-5M9 9a3 3 0 1 0 6 0 3 3 0 1 0-6 0M7 17q5-6 10 0',
  thru: 'M3 19Q6 7 20 6m-5-4 6 4-4 6M8 20l2-3m3-3 3-1',
  sk: 'M5 21l12-7-10-4 11-6m-7-1 8 1-2 7',
  kay: 'M3 18h18M3 14h7l7-9m-7 9 9 1 2-4',
  press: 'M3 6l6 6-6 6m10-12 6 6-6 6',
  call: 'M4 9l5 5V4m4 7V2m4 10V5m4 5v5q-1 7-8 7-4 0-7-5l-4-5z',
};
const hsIcon = key => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${HS_ICONS[key]}"/></svg>`;
const modeName = target => target === 1 ? 'İlk gol' : target === 3 ? '3 gol' : 'Klasik';
const HS_PREFS = 'nfcd:hali-saha:controls:v1';
function injectHS() {
  if (document.getElementById('hs-style')) return;
  const st = document.createElement('style');
  st.id = 'hs-style';
  st.textContent = STYLE_HS;
  document.head.appendChild(st);
}

/* ============================ gerçekçi futbolcu: iskelet + tek parça deri ağı ============================ */
// Kemikler arası geçişler (diz, dirsek, bel, boyun, omuz) iki kemik arasında doğrusal karışımla yumuşak bükülür.
// Bağlama pozu: ayakta, yüzü +z, kollar aşağıda. Bağlama pozunda kemik çerçeveleri eksenlere hizalı (yalnız konum):
// deri matrisi = kemiğin dünya matrisi × öteleme(−eklem). j = 0: −x yanı (sağ taraf), j = 1: +x yanı (sol taraf).
const BN = { pel: 0, spi: 1, che: 2, head: 3, ua: [4, 7], fa: [5, 8], hd: [6, 9], th: [10, 13], sh: [11, 14], ft: [12, 15] };
const NBONE = 16;
const BPAR = [-1, 0, 1, 2, 2, 4, 5, 2, 7, 8, 0, 10, 11, 0, 13, 14];
const JB = [[0, 0.97, 0], [0, 1.07, 0], [0, 1.25, 0], [0, 1.5, -0.012]];
for (let j = 0; j < 2; j++) {
  const s = j ? 1 : -1;
  JB[BN.ua[j]] = [s * 0.185, 1.44, -0.015]; JB[BN.fa[j]] = [s * 0.185, 1.155, -0.015]; JB[BN.hd[j]] = [s * 0.185, 0.895, -0.015];
  JB[BN.th[j]] = [s * 0.095, 0.97, 0]; JB[BN.sh[j]] = [s * 0.095, 0.53, 0.004]; JB[BN.ft[j]] = [s * 0.095, 0.085, -0.012];
}
const BOFF = JB.map((p, i) => (BPAR[i] < 0 ? p.slice() : p.map((v, q) => v - JB[BPAR[i]][q])));
const UVW = [250 / 256, 250 / 256];   // dokudaki beyaz köşe: dokusuz parçalar
const b1 = (b) => [b, b, 0];
const hexOf = (rgb) => '#' + rgb.map((v) => Math.round(clamp(v, 0, 1) * 255).toString(16).padStart(2, '0')).join('');

// ---------- iskeletli ağ üretici (indisli) ----------
// Halka kapanırken aynı noktaya dönen iki köşe GPU'ya aynı Float32
// değerleriyle gidiyorsa ortak indis kullanabilir.
function sameSkinValues(a, b) {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let j = 0; j < a.length; j++) {
    if (Math.fround(a[j]) !== Math.fround(b[j])) return false;
  }
  return true;
}
class SkinMB {
  constructor() { this.v = []; this.ix = []; this.slots = []; this.n = 0; }
  add(p, nn, c, uv, b) {
    this.slots.push(c.slot);
    this.v.push(p[0], p[1], p[2], nn[0], nn[1], nn[2], c[0], c[1], c[2], c[3] || 0, uv[0], uv[1], b[0], b[1], b[2]);
    return this.n++;
  }
  // G[i][k] = { p, c, uv, b }: i halka, k = 0..S (k = S dikiş kopyası). keep(i, k): dörtgen çizilsin mi
  grid(G, cen, keep = null, N = null, uvOf = null, bandIndices = null) {
    const R = G.length, S = G[0].length - 1;
    N = N || gridN(G, cen);
    const id = G.map((r) => r.map(() => -1));
    // Yalnızca konum ve kemik ağırlıkları bütün halkada aynıysa bu
    // nokta animasyonun her karesinde tek bir kutup olarak kalır.
    const pole = G.map(row => row.every(q =>
      sameSkinValues(q.p, row[0].p) && sameSkinValues(q.b, row[0].b)));
    const vi = (i, k) => {
      if (id[i][k] >= 0) return id[i][k];
      const q = G[i][k], n = N[i][k], uv = uvOf ? uvOf(i, k, q) : q.uv;
      // Kapanışta ilk örnekle, kutupta ise komşuyla karşılaştır.
      // Forma ve yüzde doku dikişini, kramponda renk sınırını koru.
      const j = k === S && id[i][0] >= 0 ? 0 : pole[i] ? k - 1 : -1;
      if (j >= 0 && id[i][j] >= 0) {
        const other = G[i][j];
        if ((pole[i] || (sameSkinValues(q.p, other.p) && sameSkinValues(q.b, other.b))) &&
            sameSkinValues(n, N[i][j]) && q.c.slot === other.c.slot && sameSkinValues(q.c, other.c) &&
            sameSkinValues(uv, uvOf ? uvOf(i, j, other) : other.uv)) return (id[i][k] = id[i][j]);
      }
      return (id[i][k] = this.add(q.p, n, q.c, uv, q.b));
    };
    for (let i = 0; i < R - 1; i++) {
      const ix = bandIndices ? bandIndices(i) : this.ix;
      for (let k = 0; k < S; k++) {
        if (keep && !keep(i, k)) continue;
        // Kapanan kutupta yalnız alanı olan üçgenin köşelerini yükle.
        if (pole[i] && pole[i + 1]) continue;
        const a = vi(i, k), b = pole[i] ? -1 : vi(i, k + 1);
        const d = pole[i + 1] ? -1 : vi(i + 1, k), c = vi(i + 1, k + 1);
        if (b >= 0) ix.push(a, b, c);
        if (d >= 0) ix.push(a, c, d);
      }
    }
    return N;
  }
}
// Oyuncunun köşelerini büyüyen bir sayı dizisine yazıp sonra
// kopyalamak yerine çizicinin kullandığı hassasiyette tek tampon doldur.
class FloatSkinMB extends SkinMB {
  constructor(capacity) {
    super();
    this.v = new Float32Array(capacity * 15);
  }
  add(p, nn, c, uv, b) {
    const i = this.n * 15;
    if (i === this.v.length) {
      const grown = new Float32Array(i * 2);
      grown.set(this.v);
      this.v = grown;
    }
    const v = this.v;
    v[i] = p[0]; v[i+1] = p[1]; v[i+2] = p[2];
    v[i+3] = nn[0]; v[i+4] = nn[1]; v[i+5] = nn[2];
    v[i+6] = c[0]; v[i+7] = c[1]; v[i+8] = c[2]; v[i+9] = c[3] || 0;
    v[i+10] = uv[0]; v[i+11] = uv[1];
    v[i+12] = b[0]; v[i+13] = b[1]; v[i+14] = b[2];
    this.slots.push(c.slot);
    return this.n++;
  }
}
function gridN(G, cen) {
  const R = G.length, S = G[0].length - 1;
  const P = (i, k) => G[Math.max(0, Math.min(R - 1, i))][((k % S) + S) % S].p;
  return G.map((row, i) => row.map((q, k) => {
    const a = P(i, k + 1), b = P(i, k - 1), c = P(i + 1, k), d = P(i - 1, k);
    const tx = a[0] - b[0], ty = a[1] - b[1], tz = a[2] - b[2], sx = c[0] - d[0], sy = c[1] - d[1], sz = c[2] - d[2];
    let nx = ty * sz - tz * sy, ny = tz * sx - tx * sz, nz = tx * sy - ty * sx;
    let l = Math.hypot(nx, ny, nz);
    if (l < 1e-12) {   // kutup: komşu halkanın merkezinden dışa
      const o = cen[i === 0 ? 1 : i - 1];
      nx = q.p[0] - o[0]; ny = q.p[1] - o[1]; nz = q.p[2] - o[2]; l = Math.hypot(nx, ny, nz) || 1;
      return [nx / l, ny / l, nz / l];
    }
    nx /= l; ny /= l; nz /= l;
    const ce = cen[i];
    if (nx * (q.p[0] - ce[0]) + ny * (q.p[1] - ce[1]) + nz * (q.p[2] - ce[2]) < 0) { nx = -nx; ny = -ny; nz = -nz; }
    return [nx, ny, nz];
  }));
}
// halka: θ = π − 2πk/S → k = 0: −x yanı, S/4: ön (+z), S/2: +x yanı, 3S/4: arka (−z). Önden de arkadan da doku soldan sağa okunur.
// Dairesel kesitlerde açıları oyuncular arasında paylaş. Konumlar ve
// kapanış noktası her halka için ayrı kalır.
const ringProfiles = [];
function ringPts(S, e, f) {
  const out = [];
  if (e === 1) {
    let unit = ringProfiles[S];
    if (!unit) {
      unit = new Float64Array(2 * S);
      for (let k = 0; k < S; k++) {
        const th = Math.PI - (TAU * k) / S;
        unit[2 * k] = Math.cos(th);
        unit[2 * k + 1] = Math.sin(th);
      }
      ringProfiles[S] = unit;
    }
    for (let k = 0; k < S; k++) out.push(f(unit[2 * k], unit[2 * k + 1], k));
  } else {
    for (let k = 0; k < S; k++) {
      const th = Math.PI - (TAU * k) / S, c = Math.cos(th), s = Math.sin(th);
      out.push(f(Math.sign(c) * Math.pow(Math.abs(c), e), Math.sign(s) * Math.pow(Math.abs(s), e), k));
    }
  }
  out[S] = out[0].slice();
  return out;
}
function loftY(R, S, attr) {
  const G = [], cen = [];
  R.forEach((r, i) => {
    G.push(ringPts(S, r.e ?? 1, (cu, su) => [r.cx + cu * r.ax, r.y, r.cz + su * (su > 0 ? r.af : r.ab)]).map((p, k) => Object.assign({ p }, attr(i, k, p, r))));
    cen.push([r.cx, r.y, r.cz]);
  });
  return { G, cen };
}
function loftZ(R, S, attr) {
  const G = [], cen = [];
  R.forEach((r, i) => {
    G.push(ringPts(S, r.e ?? 1, (cu, su) => [r.cx + cu * r.ax, r.cy + su * (su > 0 ? r.au : r.ad), r.z, cu, su]).map((q, k) => Object.assign({ p: [q[0], q[1], q[2]] }, attr(i, k, q, r, q[3], q[4]))));
    cen.push([r.cx, r.cy, r.z]);
  });
  return { G, cen };
}
function ellip(mb, c, r, rot, col, b, S = 12, V = 8) {
  const m = M.set(new Float32Array(16), 0, 0, 0, rot[0], rot[1], rot[2]);
  const xf = (x, y, z) => [c[0] + m[0] * x + m[4] * y + m[8] * z, c[1] + m[1] * x + m[5] * y + m[9] * z, c[2] + m[2] * x + m[6] * y + m[10] * z];
  const G = [], cen = [];
  for (let i = 0; i <= V; i++) {
    const a = Math.PI * (1 - i / V), cy = Math.cos(a), sy = Math.sin(a);
    G.push(ringPts(S, 1, (cu, su) => xf(cu * sy * r[0], cy * r[1], su * sy * r[2])).map((p) => ({ p, c: col, uv: UVW, b })));
    cen.push(xf(0, cy * r[1], 0));
  }
  mb.grid(G, cen);
}
// halka çevresinde yay uzunluğuna göre u: ön yarı 0..0,5, arka yarı 0,5..1 (ön orta 0,25, sırt orta 0,75)
function arcU(P, S) {
  const h = S / 2, u = new Array(S + 1);
  const run = (a, b) => { let L = 0; const acc = [0]; for (let k = a; k < b; k++) { L += Math.hypot(P[k + 1][0] - P[k][0], P[k + 1][2] - P[k][2]); acc.push(L); } return { L, acc }; };
  const f = run(0, h), r = run(h, S);
  for (let k = 0; k <= h; k++) u[k] = 0.5 * (f.acc[k] / (f.L || 1));
  for (let k = h; k <= S; k++) u[k] = 0.5 + 0.5 * (r.acc[k - h] / (r.L || 1));
  return u;
}

// ---------- vücut ----------
const HEADR = [[1.553, 0, 0, 0, 0.064, 1], [1.557, 0.016, 0.01, 0.008, 0.062, 1], [1.566, 0.034, 0.02, 0.03, 0.05, 1], [1.582, 0.052, 0.034, 0.062, 0.036, 1],
  [1.605, 0.064, 0.048, 0.086, 0.026, 0.95], [1.632, 0.071, 0.06, 0.094, 0.02, 0.92], [1.66, 0.075, 0.068, 0.097, 0.016, 0.9], [1.688, 0.077, 0.073, 0.099, 0.012, 0.9],
  [1.716, 0.076, 0.074, 0.099, 0.01, 0.92], [1.742, 0.071, 0.071, 0.094, 0.008, 0.95], [1.765, 0.06, 0.061, 0.082, 0.005, 1], [1.782, 0.044, 0.045, 0.062, 0.003, 1],
  [1.793, 0.024, 0.025, 0.034, 0.002, 1], [1.798, 0, 0, 0, 0.002, 1]].map(([y, ax, af, ab, cz, e]) => ({ y, cx: 0, cz, ax, af, ab, e }));
const HAIR_MAP = { short: 'short', cap: 'short', beanie: 'short', bob: 'bob', curly: 'curly', bun: 'bun', spiky: 'spiky', long: 'long', buzz: 'buzz' };
// HEADR profilini n halkaya Catmull-Rom ile yeniden örnekler (uçlar kutup)
function headRings(n) {
  const T = HEADR, y0 = T[0].y, y1 = T[T.length - 1].y, keys = ['ax', 'af', 'ab', 'cz', 'e'];
  const at = (y) => {
    let i = 0;
    while (i < T.length - 2 && T[i + 1].y < y) i++;
    const a = T[Math.max(0, i - 1)], b = T[i], c = T[i + 1], d = T[Math.min(T.length - 1, i + 2)], t = clamp((y - b.y) / (c.y - b.y), 0, 1);
    const r = { y, cx: 0 };
    for (const k of keys) { const p0 = a[k], p1 = b[k], p2 = c[k], p3 = d[k]; r[k] = 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t); }
    for (const k of ['ax', 'af', 'ab']) r[k] = Math.max(0, r[k]);
    return r;
  };
  const out = [];
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1), y = y0 + (y1 - y0) * (0.5 - 0.5 * Math.cos(Math.PI * u)) * 0.35 + (y1 - y0) * u * 0.65;
    out.push(i === 0 || i === n - 1 ? Object.assign(at(y), { ax: 0, af: 0, ab: 0 }) : at(y));
  }
  return out;
}
// yüz yontusu: halka merkezinden yatay dışa doğru kaydırma (önde: çene ucu, elmacık, kaş kemeri, dudak; yanda: köşeli çene)
function sculptHead(G, cen, S) {
  const g2 = (a, s) => Math.exp(-(a * a) / (2 * s * s));
  G.forEach((row, i) => {
    const c = cen[i];
    row.forEach((q, k) => {
      const p = q.p, dx = p[0] - c[0], dz = p[2] - c[2], L = Math.hypot(dx, dz);
      if (L < 1e-5) return;
      const th = Math.PI - (TAU * k) / S, cu = Math.cos(th), su = Math.sin(th), fr = Math.max(0, su), x = p[0], y = p[1];
      let d = 0;
      d += 0.0065 * g2(x, 0.017) * g2(y - 1.566, 0.009) * fr;                          // çene ucu
      d += 0.0075 * g2(y - 1.595, 0.016) * Math.pow(Math.abs(cu), 1.4) * (su > -0.35 ? 1 : 0.5);   // çene köşesi
      for (const sg of [-1, 1]) d += 0.0045 * g2(x - sg * 0.05, 0.015) * g2(y - 1.654, 0.012) * fr;   // elmacık
      d += 0.0042 * g2(x, 0.042) * g2(y - 1.704, 0.0075) * fr;                         // kaş kemeri
      for (const sg of [-1, 1]) d -= 0.004 * g2(x - sg * 0.033, 0.011) * g2(y - 1.678, 0.0085) * fr;  // göz çukuru
      d += 0.0026 * g2(x, 0.017) * g2(y - 1.598, 0.0048) * fr;                         // dudaklar
      d -= 0.0016 * g2(x, 0.02) * g2(y - 1.583, 0.004) * fr;                           // dudak altı
      for (const sg of [-1, 1]) d -= 0.0015 * g2(x - sg * 0.074, 0.018) * g2(y - 1.705, 0.022) * Math.abs(cu);   // şakak
      p[0] += (dx / L) * d; p[2] += (dz / L) * d;
    });
  });
}
// yontulmuş başın ön orta çizgisi: y → z (burun yerleşimi)
function frontZ(G, S) {
  const k = Math.round(S / 4), P = G.map((r) => r[k].p).filter((p) => p[2] > 0.01);
  return (y) => {
    for (let i = 0; i < P.length - 1; i++) { const a = P[i], b = P[i + 1]; if ((y - a[1]) * (y - b[1]) <= 0) { const t = (y - a[1]) / ((b[1] - a[1]) || 1); return a[2] + (b[2] - a[2]) * t; } }
    return P.length ? P[0][2] : 0.07;
  };
}
// Aynı kalıbı giyen oyuncularda yalnız renkler farklı. Malzemeyi
// rengiyle eşleştirme: iki ayrı şerit aynı takımda aynı renkte olabilir.
function athPaint(o) {
  const K = C(o.skin, -2.06), K2 = rgba(mixh(o.skin, '#5a3020', 0.14), -2.03), KW = [1, 1, 1, -2.06], KTIP = rgba(mixh(o.skin, '#d0605a', 0.08), -2.1);
  const kit = o.kit;
  const WT = [1, 1, 1, -0.03];
  const J = C(kit.hex, -0.03), JT = C(kit.trim, -0.03);
  const SH = C(kit.short, -0.12), SHT = C(kit.shortT || kit.trim, -0.12);
  const SO = C(kit.sock, -0.02), SOT = C(kit.sockT || kit.trim, -0.02);
  const BO = C(o.boot[0], -0.62), BOT = C(o.boot[1], -0.55), SOLE = C(o.boot[2] || '#1c1d22', -0.25);
  const HA = rgba(mixh(o.hairC, '#ffffff', 0.08), 2.45);
  const GL = C(o.glove || '#f2f2ee', -0.15), GLT = C(kit.hex, -0.12);
  const KN = rgba(mixh(o.skin, '#3a1a10', 0.42), -2.04);
  const paint = { K, K2, KW, KTIP, WT, J, JT, SH, SHT, SO, SOT, BO, BOT, SOLE, HA, GL, GLT, KN };
  for (const key of Object.keys(paint)) paint[key].slot = key;
  // Saç çizgisindeki geçiş katsayıları aynı halkada sıkça tekrarlanır.
  const tones = new Map();
  paint.hair = m => {
    if (tones.has(m)) return tones.get(m);
    const hm = sst(0.12, 0.8, m), hc = m < 0.45 ? rgba(mixh(o.skin, o.hairC, hm * 0.8), -2.06) : rgba([HA[0] * (0.82 + 0.18 * hm), HA[1] * (0.82 + 0.18 * hm), HA[2] * (0.82 + 0.18 * hm)], HA[3]);
    hc.slot = m;
    tones.set(m, hc);
    return hc;
  };
  return paint;
}

// o: { skin, hairS, hairC, kit: { hex, trim, short, shortT, sock, sockT }, keeper, glove, boot: [ana, şerit], q, casual }
function athGeo(o, detail = 'near', paint = athPaint(o), direct = false, cache = null) {
  const micro = detail === 'micro';
  const replay = detail === 'replay', distant = micro || detail === 'distant', far = distant || detail === 'far';
  const q = o.q || 1, ST = distant ? 8 : far ? 12 : replay ? 16 : q >= 1 ? 32 : 24, SL = far ? 8 : q >= 1 ? 16 : 12;
  // Tüm saç biçimleri ve kaleciler için ölçülen en büyük köşe sayısını
  // yukarı yuvarla. Profil genişlerse tampon gerektiğinde büyür.
  const capacity = micro ? 540 : distant ? 620 : far ? 980 :
    replay ? (q >= 1 ? 2600 : 2200) : (q >= 1 ? 5500 : 3400);
  const mb = direct ? new FloatSkinMB(capacity) : new SkinMB();
  // Düşük kalitedeki hakem ve saha oyuncularının saçtan önceki ağı aynı.
  // Çizici başına tek kalıp tut. Forma ve ten renkleri prepare'da atanır.
  const shared = cache && direct && detail === 'near' && q < 1 && !o.keeper && !o.casual;
  if (shared && cache.nearBody) {
    const body = cache.nearBody;
    mb.v.set(body.v);
    mb.n = body.slots.length;
    mb.slots = body.slots.slice();
    mb.ix = Array.from(body.ix);
    return finishHair(mb, o, paint, far, body.hd, body.HN);
  }
  // Küçük tekrar görüntüsünde tüm eklem halkalarını ve kramponu koru.
  // Yalnız kesit çevresindeki örnekleri seyrekleştir.
  const sides = distant ? 6 : replay ? 8 : SL;
  const limbSides = micro ? 4 : sides;
  // Uzakta yalnız silueti, eklem ağırlıklarını ve renk sınırlarını belirleyen halkalar.
  // Gövdenin UV dikişi, kramponun tabanı ve eldivenin ucu her ölçekte aynı yerde.
  const profile = (rings, indices) => far ? indices.map(i => rings[i]) : rings;
  const keeper = !!o.keeper;
  const { K, K2, KW, KTIP, WT, J, JT, SH, SHT, SO, SOT, BO, BOT, SOLE, GL, GLT, KN } = paint;
  // gövde (forma, dokulu): bel altı kalçaya, göğüs göğüs kemiğine bağlı
  const TOR = [[0.93, 0.206, 0.132, 0.138, 0.92, -0.004], [0.975, 0.19, 0.124, 0.128, 0.92, -0.003], [1.035, 0.174, 0.115, 0.116, 0.94, 0], [1.1, 0.166, 0.111, 0.109, 0.92, 0.002],
    [1.17, 0.172, 0.116, 0.108, 0.88, 0.004], [1.24, 0.183, 0.123, 0.11, 0.86, 0.004], [1.31, 0.19, 0.125, 0.11, 0.84, 0.002], [1.37, 0.193, 0.12, 0.106, 0.84, 0],
    [1.415, 0.19, 0.11, 0.1, 0.86, -0.004], [1.45, 0.176, 0.096, 0.09, 0.9, -0.008], [1.478, 0.143, 0.08, 0.079, 0.95, -0.012], [1.5, 0.099, 0.07, 0.07, 1, -0.015],
    [1.515, 0.075, 0.064, 0.069, 1, -0.016], [1.526, 0.069, 0.061, 0.068, 1, -0.016]].map(([y, ax, af, ab, e, cz]) => ({ y, cx: 0, cz, ax, af, ab, e }));
  const yT = 1.526, yB = 0.93;
  const tl = loftY(profile(TOR, distant ? [0, 2, 4, 6, 9, 13] : [0, 2, 4, 6, 8, 10, 12, 13]), ST, (i, k, p, r) => ({ c: WT, uv: UVW, b: r.y < 1.07 ? [BN.pel, BN.spi, sst(0.95, 1.09, r.y)] : [BN.spi, BN.che, sst(1.1, 1.34, r.y)] }));
  tl.G.forEach((row, i) => { const us = arcU(row.map((qq) => qq.p), ST); row.forEach((qq, k) => { qq.uv = [us[k], ((yT - qq.p[1]) / (yT - yB)) * 0.5]; }); });
  if (!far) mb.grid(tl.G, tl.cen);
  // şort gövdesi (kalça)
  const SHR = [[1.06, 0.134, 0.087, 0.09, 0.95, 0], [1.02, 0.145, 0.094, 0.1, 0.95, -0.002], [0.97, 0.157, 0.1, 0.11, 0.92, -0.004], [0.925, 0.152, 0.088, 0.104, 0.92, -0.006],
    [0.9, 0.11, 0.062, 0.075, 0.95, -0.006], [0.89, 0.05, 0.028, 0.034, 1, -0.006], [0.888, 0, 0, 0, 1, -0.006]].map(([y, ax, af, ab, e, cz]) => ({ y, cx: 0, cz, ax, af, ab, e }));
  const sh = loftY(profile(SHR, distant ? [0, 2, 3, 6] : [0, 2, 3, 4, 6]), far ? 8 : replay ? 16 : 24, (i, k, p, r) => ({ c: Math.abs(p[0]) > r.ax * 0.95 && r.y < 1.05 && r.y > 0.84 ? SHT : SH, uv: UVW, b: r.y > 0.95 ? [BN.pel, BN.spi, sst(0.95, 1.09, r.y)] : b1(BN.pel) }));
  mb.grid(sh.G, sh.cen);
  // bacaklar: şort paçası (şeritli), ten, diz, tozluk (üst bant), tekmelik çıkıntısı, bilek
  const LEG = [[0.99, 0.078, 1, 1.05, -0.006, 'S'], [0.95, 0.096, 1, 1.05, -0.006, 'S'], [0.88, 0.108, 1, 1.03, -0.005, 'S'], [0.8, 0.111, 1, 1.01, -0.003, 'S'], [0.738, 0.113, 1, 1, -0.002, 'S'],
    [0.736, 0.113, 1, 1, -0.002, 'Q'], [0.726, 0.113, 1, 1, -0.002, 'Q'], [0.724, 0.104, 1, 1, 0, 'S'], [0.721, 0.084, 1, 1, 0.002, 'K'], [0.68, 0.081, 1, 1, 0.004, 'K'],
    [0.62, 0.074, 1.02, 0.98, 0.006, 'K'], [0.565, 0.062, 1.05, 0.95, 0.008, 'K'], [0.53, 0.058, 1.08, 0.92, 0.01, 'K'], [0.5, 0.058, 1, 1, 0.006, 'K'], [0.482, 0.0605, 1, 1.04, 0.002, 'K'],
    [0.48, 0.0612, 1, 1.05, 0.002, 'T'], [0.458, 0.0632, 1, 1.1, -0.003, 'T'], [0.456, 0.0634, 1, 1.1, -0.003, 'O'], [0.4, 0.066, 1.06, 1.16, -0.008, 'O'], [0.33, 0.062, 1.08, 1.12, -0.008, 'O'],
    [0.26, 0.054, 1.08, 1.02, -0.004, 'O'], [0.19, 0.046, 1.05, 0.98, 0, 'O'], [0.13, 0.04, 1, 1, 0, 'O'], [0.09, 0.038, 1, 1, -0.006, 'O'], [0.055, 0.036, 1, 1, -0.008, 'O']];
  const LC = o.casual ? { S: SH, Q: SH, K: SH, T: SH, O: SH } : { S: SH, Q: SHT, K, T: SOT, O: SO };
  for (let j = 0; j < 2; j++) {
    const s = j ? 1 : -1;
    const rings = profile(LEG, distant ? [0, 2, 4, 6, 8, 12, 14, 16, 17, 19, 22, 24] : [0, 2, 4, 5, 6, 8, 10, 12, 14, 15, 16, 17, 18, 20, 22, 24]).map(([y, r, ff, fb, dz, cc]) => ({ y, cx: s * (y > 0.72 ? 0.092 + 0.012 * sst(0.99, 0.74, y) : 0.095), cz: dz, ax: r, af: r * ff, ab: r * fb, e: 1, cc }));
    const lg = loftY(rings, limbSides, (i, k, p, r) => {
      const y = r.y;
      const b = y > 0.86 ? [BN.pel, BN.th[j], sst(0.995, 0.84, y)] : y > 0.6 ? b1(BN.th[j]) : y >= 0.46 ? [BN.th[j], BN.sh[j], sst(0.6, 0.47, y)] : y > 0.11 ? b1(BN.sh[j]) : [BN.sh[j], BN.ft[j], sst(0.11, 0.05, y)];
      return { c: LC[r.cc], uv: UVW, b };
    });
    mb.grid(lg.G, lg.cen);
    // krampon: topuk → burun; taban ayrı renk, dış yanda şerit
    const BOOT = [[-0.072, 0.05, 0, 0, 0], [-0.066, 0.052, 0.024, 0.04, 0.04], [-0.052, 0.058, 0.04, 0.06, 0.052], [-0.025, 0.062, 0.046, 0.068, 0.058], [0.01, 0.05, 0.049, 0.046, 0.046],
      [0.055, 0.042, 0.052, 0.034, 0.038], [0.1, 0.038, 0.051, 0.03, 0.034], [0.145, 0.034, 0.046, 0.026, 0.031], [0.18, 0.032, 0.038, 0.022, 0.029], [0.203, 0.031, 0.026, 0.016, 0.027], [0.214, 0.031, 0, 0, 0]]
      .map(([z, cy, ax, au, ad]) => ({ z: z - 0.012, cy, cx: s * 0.095, ax, au, ad, e: 0.85 }));
    const bt = loftZ(profile(BOOT, distant ? [0, 2, 3, 5, 8, 10] : [0, 2, 3, 5, 7, 8, 10]), SL, (i, k, p, r, cu, su) => {
      let c = BO;
      if (su < -0.62) c = SOLE;
      else if (cu * s > 0.55 && su > -0.4 && su < 0.55 && r.z > -0.03 && r.z < 0.12) c = BOT;
      else if (r.z < -0.04 && su > -0.55) c = BOT;   // topuk
      return { c, uv: UVW, b: b1(BN.ft[j]) };
    });
    mb.grid(bt.G, bt.cen);
  }
  const openBands = far ? [] : null;
  const twoSided = far ? () => openBands : null;
  if (far) {
    mb.lowerCount = mb.ix.length;
    mb.grid(tl.G, tl.cen, null, null, null, twoSided);
  }
  // kollar: omuz başı (forma), kol ağzı şeridi, ten; kaleci uzun kollu
  const ARM = [[1.478, 0.01, -0.03, 'J'], [1.474, 0.036, -0.026, 'J'], [1.462, 0.054, -0.016, 'J'], [1.44, 0.063, -0.008, 'J'], [1.4, 0.065, -0.004, 'J'], [1.35, 0.063, -0.003, 'J'],
    [1.315, 0.0625, -0.002, 'J'], [1.313, 0.0625, -0.002, 'R'], [1.3, 0.062, -0.002, 'R'], [1.297, 0.06, -0.002, 'J'], [1.293, 0.054, 0, 'K'], [1.24, 0.053, 0, 'K'], [1.195, 0.046, 0, 'K'],
    [1.16, 0.041, 0, 'K'], [1.12, 0.044, 0, 'K'], [1.06, 0.043, 0, 'K'], [1.0, 0.037, 0, 'K'], [0.94, 0.03, 0, 'K'], [0.905, 0.028, 0, 'K']];
  const AC = { J, R: JT, K };
  for (let j = 0; j < 2; j++) {
    const s = j ? 1 : -1;
    const rings = profile(ARM, distant ? [0, 3, 4, 6, 8, 10, 13, 14, 17, 18] : [0, 2, 4, 6, 7, 8, 10, 12, 13, 14, 17, 18]).map(([y, r, dx, cc]) => {
      let col = cc, rr = r;
      if (keeper && y < 1.3) { col = y < 0.945 && y > 0.925 ? 'R' : 'J'; rr = r + 0.006; }
      return { y, cx: s * (0.185 + dx), cz: -0.015 + (y < 1.25 ? 0.003 : 0), ax: rr * 0.93, af: rr, ab: rr * 1.02, e: 1, cc: col };
    });
    const ar = loftY(rings, limbSides, (i, k, p, r) => {
      const y = r.y;
      const b = y > 1.4 ? [BN.che, BN.ua[j], sst(1.49, 1.4, y)] : y > 1.215 ? b1(BN.ua[j]) : y >= 1.1 ? [BN.ua[j], BN.fa[j], sst(1.215, 1.1, y)] : y > 0.94 ? b1(BN.fa[j]) : [BN.fa[j], BN.hd[j], sst(0.94, 0.89, y)];
      return { c: AC[r.cc], uv: UVW, b };
    });
    // Omuz ve bilek açık uçlu. Bu halkaları ikinci çizime ayırırken
    // sınırdaki köşeleri ve normalleri kolun geri kalanıyla paylaş.
    const band = distant ? i => (rings[i].y > 1.315 || i === rings.length - 2 ? openBands : mb.ix) : twoSided;
    mb.grid(ar.G, ar.cen, null, null, null, band);
    // el (avuç içeri bakar, parmaklar hafif kıvrık) ya da kaleci eldiveni
    const gs = keeper ? 1.32 : 1;
    const HAND = [[0.912, 0.021, 0.029, 0.029, 0], [0.885, 0.023, 0.038, 0.035, 0], [0.85, 0.022, 0.043, 0.038, -0.002], [0.812, 0.02, 0.043, 0.037, -0.005],
      [0.785, 0.018, 0.04, 0.033, -0.009], [0.76, 0.015, 0.033, 0.027, -0.013], [0.744, 0.009, 0.018, 0.015, -0.016], [0.738, 0, 0, 0, -0.017]];
    const hc = keeper ? GL : K;
    const hr = HAND.map(([y, ax, af, ab, dx]) => ({ y: 0.912 - (0.912 - y) * gs, cx: s * (0.185 + dx * gs), cz: -0.012, ax: ax * gs, af: af * gs, ab: ab * gs, e: 0.9 }));
    const hn = loftY(profile(hr, [0, 1, 3, 5, 7]), far ? 6 : replay ? 8 : 12, (i, k, p, r) => ({ c: keeper && i <= 1 ? GLT : hc, uv: UVW, b: i === 0 ? [BN.fa[j], BN.hd[j], 0.6] : b1(BN.hd[j]) }));
    mb.grid(hn.G, hn.cen, null, null, null, distant ? null : twoSided);
    if (!far) ellip(mb, [s * (0.185 - 0.007 * gs), 0.868 - 0.01 * (gs - 1), -0.012 + 0.03 * gs], [0.011 * gs, 0.027 * gs, 0.012 * gs], [0, -0.5, s * 0.3], hc, b1(BN.hd[j]), 8, replay ? 4 : 6);
  }
  if (far) {
    // Şort, bacak, krampon, kolun kapalı bölümü ve el aynı yönde
    // örüldü. Dış yüzleri tek çizim için saat yönünün tersine çevir.
    for (let i = 0; i < mb.ix.length; i += 3) {
      const b = mb.ix[i + 1];
      mb.ix[i + 1] = mb.ix[i + 2];
      mb.ix[i + 2] = b;
    }
  }
  // boyun: biraz kalın, arkası enseye doğru dolgun
  const NECK = [[1.455, 0.063, -0.021], [1.49, 0.061, -0.02], [1.53, 0.0585, -0.017], [1.57, 0.057, -0.013], [1.605, 0.056, -0.009], [1.632, 0.052, -0.005]]
    .map(([y, r, cz]) => ({ y, cx: 0, cz, ax: r, af: r * 0.9, ab: r * 1.07, e: 1 }));
  const nk = loftY(profile(NECK, [0, 2, 5]), sides, (i, k, p, r) => ({ c: K, uv: UVW, b: [BN.che, BN.head, sst(1.49, 1.6, r.y)] }));
  mb.grid(nk.G, nk.cen, null, null, null, twoSided);
  // baş: profil tablosu sık halkalara yeniden örneklenir, yüz hatları yer değiştirmeyle yontulur (çene, elmacık, kaş, dudak)
  const HST = distant ? 8 : far ? 12 : replay ? 16 : q >= 1 ? 48 : 32;
  const HR = headRings(distant ? 7 : far ? 9 : q >= 1 ? 30 : 17);
  const hd = loftY(HR, HST, () => ({ c: K, uv: UVW, b: b1(BN.head) }));
  sculptHead(hd.G, hd.cen, HST);
  const HN = gridN(hd.G, hd.cen);
  const isF = (qq) => qq.p[2] > 0.018 && qq.p[1] > 1.557 && qq.p[1] < 1.75 && Math.abs(qq.p[0]) < 0.0735;
  const inFace = (i, k) => isF(hd.G[i][k]) && isF(hd.G[i][k + 1]) && isF(hd.G[i + 1][k]) && isF(hd.G[i + 1][k + 1]);
  mb.grid(hd.G, hd.cen, (i, k) => !inFace(i, k), HN);
  mb.grid(hd.G.map((row) => row.map((qq) => Object.assign({}, qq, { c: KW }))), hd.cen, inFace, HN, (i, k, qq) => {
    const u = clamp(0.5 + qq.p[0] / 0.155, 0, 1), v = clamp((1.752 - qq.p[1]) / 0.2, 0, 1);
    return [(u * 64) / 256, (136 + v * 64) / 256];
  });
  if (far) {
    // Baş çeneden tepeye örüldüğü için zaten dışa bakar. Kapalı yüzeyi
    // ilk çizime kat, açık boyun ve saç ikinci çizimde kalsın.
    mb.cullCount = mb.ix.length;
    mb.ix.push(...openBands);
  } else {
    // kulaklar
    for (let j = 0; j < 2; j++) { const s = j ? 1 : -1; ellip(mb, [s * 0.0785, 1.662, -0.008], [0.012, 0.03, 0.019], [s * -0.22, 0.18, 0], K2, b1(BN.head), replay ? 6 : 10, replay ? 4 : 7); }
    // burun: ayrı loft (köprü → uç → kanatlar), yüzün önüne gömülü; alt yüzü (burun delikleri) koyu
    const fz = frontZ(hd.G, HST);
    const NOSE = [[1.702, 0.0055, 0.0015], [1.688, 0.006, 0.0045], [1.668, 0.0068, 0.008], [1.65, 0.0082, 0.0113], [1.637, 0.0104, 0.0138], [1.6275, 0.0138, 0.0132], [1.62, 0.0134, 0.0096], [1.6155, 0.0082, 0.004], [1.6135, 0, 0]]
      .map(([y, ax, af]) => ({ y, cx: 0, cz: fz(y) - 0.0035, ax, af: af + 0.0035, ab: 0.006, e: 1.08 }));
    const sides = replay ? 8 : 16;
    const ns = loftY(NOSE, sides, (i, k) => { const th = Math.PI - (TAU * k) / sides, cu = Math.abs(Math.cos(th)), su = Math.sin(th); return { c: i >= 7 && su > 0 && cu > 0.2 && cu < 0.85 ? KN : i <= 1 ? K : KTIP, uv: UVW, b: b1(BN.head) }; });
    mb.grid(ns.G, ns.cen);
  }
  if (shared) {
    cache.nearBody = {
      v: mb.v.slice(0, mb.n * 15), ix: new Uint16Array(mb.ix), slots: mb.slots.slice(),
      hd: { G: hd.G.map(row => row.map(({ p }) => ({ p }))), cen: hd.cen }, HN
    };
  }
  return finishHair(mb, o, paint, far, hd, HN);
}
function finishHair(mb, o, paint, far, hd, HN) {
  const HST = hd.G[0].length - 1, rows = hd.G.length, HA = paint.HA;
  // saç: baş yüzeyinin dışa kaydırılmış kabuğu; saç çizgisinde derinin altına dalar (temiz sınır). Doku: tel tel (saç bölgesi)
  const hs = HAIR_MAP[o.hairS] || 'short';
  const nz = (i, k) => { const s = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return s - Math.floor(s); };
  const HG = hd.G.map((row, i) => row.map((qq, k) => {
    const th = Math.PI - (TAU * k) / HST, f = Math.sin(th), y = qq.p[1];
    let yl = f > 0 ? lerp(1.703, 1.744, Math.pow(f, 1.6)) : lerp(1.703, 1.598, Math.pow(-f, 0.85));
    if (hs === 'short' || hs === 'spiky' || hs === 'buzz') yl -= 0.03 * Math.exp(-Math.pow((f - 0.3) / 0.09, 2));   // favori
    let T;
    if (hs === 'bob') { yl = f > 0.55 ? lerp(1.66, 1.735, sst(0.55, 1, f)) : f > -0.5 ? 1.628 : lerp(1.628, 1.585, sst(-0.5, -1, f)); T = 0.013 + 0.01 * sst(1.7, 1.8, y) + 0.008 * sst(1.67, 1.62, y) * (1 - Math.max(0, f)); }
    else if (hs === 'curly') { yl -= 0.004; T = 0.021 + 0.007 * sst(1.7, 1.8, y) + 0.0055 * Math.sin(k * 2.3 * 32 / HST + i * 1.7 * 14 / rows) * Math.sin(k * 1.1 * 32 / HST - i * 2.9 * 14 / rows); }
    else if (hs === 'spiky') T = 0.008 + 0.03 * sst(1.735, 1.795, y) * (0.65 + 0.35 * Math.max(0, f)) + 0.006 * nz(Math.round(i * 14 / rows), Math.round(k * 32 / HST)) * sst(1.73, 1.79, y);
    else if (hs === 'bun' || hs === 'long') T = 0.0075 + 0.004 * sst(1.72, 1.8, y);
    else if (hs === 'buzz') T = 0.0035;
    else T = 0.0075 + 0.009 * sst(1.72, 1.8, y) - 0.0035 * (1 - f * f) * sst(1.76, 1.66, y);
    const m = sst(yl - 0.003, yl + 0.006, y);
    const off = Math.max(0.002, T) * m - 0.005 * (1 - m), n = HN[i][k];
    const hc = paint.hair(m);
    return { p: [qq.p[0] + n[0] * off, qq.p[1] + n[1] * off, qq.p[2] + n[2] * off], c: hc, uv: [(122 + (k / HST) * 112) / 256, (134 + clamp((1.805 - y) / 0.25, 0, 1) * 100) / 256], b: b1(BN.head), m };
  }));
  mb.grid(HG, hd.cen, (i, k) => HG[i][k].m > 0.01 || HG[i][k + 1].m > 0.01 || HG[i + 1][k].m > 0.01 || HG[i + 1][k + 1].m > 0.01);
  if (hs === 'bun') { ellip(mb, [0, 1.772, -0.083], [0.034, 0.03, 0.032], [0, 0.4, 0], HA, b1(BN.head), far ? 6 : 12, far ? 4 : 8); }
  if (hs === 'long') {
    const PT = [[1.742, 0.0, -0.096, 0.012], [1.735, 0.02, -0.103, 0.024], [1.7, 0.022, -0.112, 0.024], [1.64, 0.02, -0.12, 0.021], [1.58, 0.017, -0.122, 0.017], [1.53, 0.012, -0.118, 0.012], [1.505, 0.0, -0.112, 0.004]]
      .map(([y, r, cz]) => ({ y, cx: 0, cz, ax: r, af: r * 0.9, ab: r * 0.9, e: 1 }));
    const pt = loftY(PT, far ? 6 : 10, () => ({ c: HA, uv: UVW, b: b1(BN.head) }));
    mb.grid(pt.G, pt.cen);
  }
  if (mb instanceof FloatSkinMB) mb.v = mb.v.subarray(0, mb.n * 15);
  return mb;
}

// ---------- doku: forma (numara, isim, sponsor, arma) + yüz ----------
const IRIS = ['#3b2617', '#2a1d14', '#5b3a1e', '#3e5a3a', '#3f5f86', '#4a3020'];
function clothGrain(d, width, seed) {
  // 256 ve 512 pikselde aynı örgü aralığını ve aynı tohum sırasını koru.
  const shift = width === 512 ? 1 : 0, rand = KY_R(seed);
  let i = 0;
  for (let y = 0; y < width / 2; y++) {
    const row = y >> shift;
    for (let x = 0; x < width; x++, i += 4) {
      const f = 0.955 + rand() * 0.06 + (((x >> (shift + 1)) + row) & 1 ? 0.014 : -0.014);
      d[i] *= f; d[i + 1] *= f; d[i + 2] *= f;
    }
  }
}
function athCanvas(o) {
  const cv = document.createElement('canvas');
  const RS = o.hi ? 2 : 1;   // yüksek kalite: 512 px doku (yakın planda keskin yüz ve numara)
  cv.width = 256 * RS; cv.height = 256 * RS;
  const g = cv.getContext('2d');
  g.scale(RS, RS);
  const K = o.kit;
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, 256, 256);
  // forma: u = çevre (0 sağ yan, ,25 ön orta, ,5 sol yan, ,75 sırt orta), v = yaka (0) → etek (128)
  g.fillStyle = K.hex; g.fillRect(0, 0, 256, 128);
  g.save();
  if (o.casual) { g.globalAlpha = 0.12; g.fillStyle = K.dark; g.fillRect(0, 118, 256, 10); }
  else if (o.keeper) { g.globalAlpha = 0.18; g.strokeStyle = K.dark; g.lineWidth = 4; for (let x = -140; x < 400; x += 12) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 64, 128); g.stroke(); } }
  else if (o.ref) { g.globalAlpha = 0.5; g.fillStyle = K.trim; g.fillRect(0, 100, 256, 3); }
  else if (o.pattern === 1) {
    g.globalAlpha = 0.72; g.fillStyle = K.dark;
    for (let x = 8; x < 256; x += 32) g.fillRect(x, 0, 16, 128);
  } else if (o.pattern === 2) {
    g.globalAlpha = 0.78; g.fillStyle = K.dark;
    for (let y = 10; y < 128; y += 24) g.fillRect(0, y, 256, 11);
  } else if (o.pattern === 3) {
    g.globalAlpha = 0.86; g.fillStyle = K.dark;
    for (let x = -64; x < 256; x += 128) {
      g.beginPath(); g.moveTo(x - 12, 0); g.lineTo(x + 16, 0);
      g.lineTo(x + 144, 128); g.lineTo(x + 116, 128); g.fill();
    }
  } else if (o.team === 1) { g.globalAlpha = 0.3; g.fillStyle = K.trim; for (let x = 2; x < 256; x += 8) g.fillRect(x, 0, 1, 128); }
  else { g.globalAlpha = 0.2; g.fillStyle = K.dark; for (let y = 12; y < 128; y += 14) g.fillRect(0, y, 256, 6); }
  g.restore();
  if (!o.casual) {
    // yan paneller (koltuk altından aşağı), ince şeritli
    g.fillStyle = K.dark;
    for (const cx of [0, 128, 256]) g.fillRect(cx - 6, 14, 12, 114);
    g.fillStyle = K.trim;
    for (const cx of [0, 128, 256]) { g.fillRect(cx - 7.5, 14, 1.5, 114); g.fillRect(cx + 6, 14, 1.5, 114); }
    // yaka: ribana + önde V
    g.fillStyle = K.trim; g.fillRect(0, 0, 256, 4);
    g.beginPath(); g.moveTo(51, 0); g.lineTo(77, 0); g.lineTo(64, 14); g.closePath(); g.fill();
    g.fillStyle = o.skin; g.beginPath(); g.moveTo(55.5, 0); g.lineTo(72.5, 0); g.lineTo(64, 9.5); g.closePath(); g.fill();
  } else {
    // tişört: yuvarlak yaka, göğüste sade baskı
    g.fillStyle = K.dark; g.fillRect(0, 0, 256, 3);
    if (o.print) { g.fillStyle = o.print; g.globalAlpha = 0.85; g.beginPath(); g.arc(64, 40, 11, 0, TAU); g.fill(); g.globalAlpha = 1; }
  }
  g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(0, 124, 256, 4);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const ns = String(o.num);
  if (!o.casual) {
    // sırt: isim + büyük numara (kenarlı)
    const nm = String(o.name || '').toLocaleUpperCase('tr-TR').slice(0, 12);
    g.fillStyle = K.trim;
    if (nm) { g.save(); g.translate(192, 20); g.font = `800 11px ${FONT}`; const w = g.measureText(nm).width; if (w > 66) g.scale(66 / w, 1); g.fillText(nm, 0, 0); g.restore(); }
    g.save(); g.translate(192, 56); g.font = `900 62px ${FONT}`; const nw = g.measureText(ns).width; g.scale(Math.min(0.84, 66 / nw), 1);
    g.lineJoin = 'round'; g.lineWidth = 4; g.strokeStyle = K.dark; g.strokeText(ns, 0, 0); g.fillStyle = K.trim; g.fillText(ns, 0, 0); g.restore();
    // ön: sponsor (göğüs ortası), arma (sol göğüs), küçük numara (sağ göğüs)
    const sp = String(o.sponsor || '').toLocaleUpperCase('tr-TR');
    if (sp) { g.save(); g.translate(64, 52); g.font = `800 12px ${FONT}`; const w = g.measureText(sp).width; g.scale(Math.min(1, 60 / w), 1); g.fillStyle = K.trim; g.fillText(sp, 0, 0); g.restore(); }
    g.save(); g.translate(86, 30); g.fillStyle = K.trim;
    g.beginPath(); g.moveTo(-5, -6); g.lineTo(5, -6); g.lineTo(5, 1); g.quadraticCurveTo(5, 5, 0, 7.5); g.quadraticCurveTo(-5, 5, -5, 1); g.closePath(); g.fill();
    g.fillStyle = K.dark; g.beginPath(); g.moveTo(-3, -4); g.lineTo(3, -4); g.lineTo(3, 0.5); g.quadraticCurveTo(3, 3.5, 0, 5.3); g.quadraticCurveTo(-3, 3.5, -3, 0.5); g.closePath(); g.fill();
    g.restore();
    g.save(); g.translate(42, 30); g.font = `900 12px ${FONT}`; g.fillStyle = K.trim; g.fillText(ns, 0, 0); g.restore();
  }
  // kumaş dokusu: örgü + hafif tane
  try {
    const W = 256 * RS, id = g.getImageData(0, 0, W, W / 2);
    clothGrain(id.data, W, o.seed || 7);
    g.putImageData(id, 0, 0);
  } catch { /* yok say */ }
  // yüz (0..64 × 136..200): ten zemini geniş (küçültmede taşma olmasın)
  g.fillStyle = o.skin; g.fillRect(0, 128, 116, 116);
  const fx = (x) => (0.5 + x / 0.155) * 64, fy = (y) => 136 + ((1.752 - y) / 0.2) * 64;
  const sk = hexRGB(o.skin), lum = 0.3 * sk[0] + 0.59 * sk[1] + 0.11 * sk[2];
  const dk = (a) => `rgba(46,24,14,${a})`;
  const rg = (cx, cy, r, c0, c1) => { const gr = g.createRadialGradient(cx, cy, 0, cx, cy, r); gr.addColorStop(0, c0); gr.addColorStop(1, c1); g.fillStyle = gr; g.fillRect(cx - r, cy - r, 2 * r, 2 * r); };
  // yanaklarda hafif kızarıklık, alın ve çenede hafif ışık, yüz kenarı hafif koyu
  for (const s of [-1, 1]) rg(fx(s * 0.043), fy(1.637), 7.5, `rgba(214,96,80,${lum > 0.55 ? 0.085 : 0.05})`, 'rgba(214,96,80,0)');
  rg(fx(0), fy(1.725), 14, 'rgba(255,240,225,0.1)', 'rgba(255,240,225,0)');
  for (const s of [-1, 1]) rg(fx(s * 0.033), fy(1.68), 9, dk(0.2), dk(0));   // göz çukuru gölgesi
  rg(fx(0), fy(1.611), 6, dk(0.16), dk(0));   // burun altı gölge
  const eye = o.eye || IRIS[(o.seed || 0) % IRIS.length];
  for (const s of [-1, 1]) {
    const cx = fx(s * 0.033), cy = fy(1.676);
    g.save(); g.translate(cx, cy);
    g.beginPath(); g.moveTo(-5.6, 0.2); g.quadraticCurveTo(-1.5, -3.1, 5.4, -0.4); g.quadraticCurveTo(1.5, 2.5, -5.6, 0.2); g.closePath();
    g.fillStyle = '#efe8df'; g.fill();
    g.save(); g.clip();
    const ix = -s * 0.2, iy = -0.2;
    const gi = g.createRadialGradient(ix, iy, 0.3, ix, iy, 2.35); gi.addColorStop(0, hexOf(mixh(eye, '#ffffff', 0.25))); gi.addColorStop(0.7, eye); gi.addColorStop(1, hexOf(mixh(eye, '#000000', 0.5)));
    g.beginPath(); g.arc(ix, iy, 2.35, 0, TAU); g.fillStyle = gi; g.fill();
    g.beginPath(); g.arc(ix, iy, 1.0, 0, TAU); g.fillStyle = '#080605'; g.fill();
    g.beginPath(); g.arc(ix + 0.7, iy - 0.75, 0.42, 0, TAU); g.fillStyle = 'rgba(255,255,255,0.9)'; g.fill();
    g.fillStyle = 'rgba(40,20,10,0.32)'; g.fillRect(-6, -3.2, 12, 1.5);   // üst kapak gölgesi
    g.restore();
    // üst kapak çizgisi (kirpikli), alt kapak ince
    g.beginPath(); g.moveTo(-5.8, 0.35); g.quadraticCurveTo(-1.5, -3.3, 5.6, -0.45); g.strokeStyle = 'rgba(16,9,7,0.95)'; g.lineWidth = 1.05; g.stroke();
    g.beginPath(); g.moveTo(-4.6, 0.75); g.quadraticCurveTo(0, 2.3, 4.8, 0.2); g.strokeStyle = 'rgba(60,30,20,0.35)'; g.lineWidth = 0.5; g.stroke();
    g.beginPath(); g.moveTo(-4.8, -2.4); g.quadraticCurveTo(-0.5, -5.2, 5.2, -2.6); g.strokeStyle = dk(0.18); g.lineWidth = 0.6; g.stroke();   // göz kapağı kıvrımı
    g.restore();
  }
  const brow = hexOf(mixh(o.hairC, '#120c0a', 0.35));
  g.lineCap = 'round';
  for (const s of [-1, 1]) {
    g.save(); g.fillStyle = brow; g.globalAlpha = 0.9;
    g.beginPath();
    g.moveTo(fx(s * 0.011), fy(1.697)); g.quadraticCurveTo(fx(s * 0.03), fy(1.7125), fx(s * 0.058), fy(1.703));
    g.quadraticCurveTo(fx(s * 0.034), fy(1.705), fx(s * 0.012), fy(1.692)); g.closePath(); g.fill();
    g.restore();
  }
  const lip = lum > 0.55 ? hexOf(mixh(o.skin, '#b04a44', 0.38)) : hexOf(mixh(o.skin, '#4a1c16', 0.32));
  g.fillStyle = lip;
  g.globalAlpha = 0.75;
  g.beginPath(); g.moveTo(fx(-0.021), fy(1.5965)); g.quadraticCurveTo(fx(-0.008), fy(1.6035), fx(0), fy(1.6005)); g.quadraticCurveTo(fx(0.008), fy(1.6035), fx(0.021), fy(1.5965)); g.quadraticCurveTo(fx(0), fy(1.5955), fx(-0.021), fy(1.5965)); g.fill();   // üst dudak
  g.globalAlpha = 0.55;
  g.beginPath(); g.moveTo(fx(-0.019), fy(1.596)); g.quadraticCurveTo(fx(0), fy(1.586), fx(0.019), fy(1.596)); g.quadraticCurveTo(fx(0), fy(1.5948), fx(-0.019), fy(1.596)); g.fill();   // alt dudak
  g.globalAlpha = 1;
  rg(fx(0.004), fy(1.5915), 2.2, 'rgba(255,235,220,0.25)', 'rgba(255,235,220,0)');
  g.beginPath(); g.moveTo(fx(-0.022), fy(1.5966)); g.quadraticCurveTo(fx(0), fy(1.5948), fx(0.022), fy(1.5966)); g.strokeStyle = dk(0.62); g.lineWidth = 0.8; g.stroke();
  // saç dokusu (122..234 × 134..234): açık zemin üstüne teller; köşe rengiyle çarpılır
  {
    const x0 = 120, y0 = 132, w = 116, h = 104, R = KY_R((o.seed || 7) * 3 + 11);
    g.fillStyle = '#f2f2f2'; g.fillRect(x0, y0, w, h);
    g.save(); g.beginPath(); g.rect(x0, y0, w, h); g.clip();
    const curly = o.hairS === 'curly';
    if (curly) {
      for (let i = 0; i < 520; i++) { const x = x0 + R() * w, y = y0 + R() * h, r = 1.2 + R() * 2.2; g.beginPath(); g.arc(x, y, r, R() * TAU, R() * TAU + 4); g.strokeStyle = R() < 0.5 ? 'rgba(0,0,0,0.3)' : 'rgba(255,255,255,0.35)'; g.lineWidth = 0.6 + R() * 0.6; g.stroke(); }
    } else {
      for (let i = 0; i < 300; i++) {
        const x = x0 + R() * w, yA = y0 - 4 + R() * h * 0.3, L = h * (0.4 + R() * 0.8), bend = (R() - 0.5) * 6;
        g.beginPath(); g.moveTo(x, yA); g.quadraticCurveTo(x + bend, yA + L * 0.5, x + bend * 0.4, yA + L);
        const dkS = R() < 0.62;
        g.strokeStyle = dkS ? `rgba(0,0,0,${0.12 + R() * 0.22})` : `rgba(255,255,255,${0.2 + R() * 0.3})`;
        g.lineWidth = 0.4 + R() * 0.9; g.stroke();
      }
    }
    const gr = g.createLinearGradient(0, y0, 0, y0 + h); gr.addColorStop(0, 'rgba(255,255,255,0.1)'); gr.addColorStop(1, 'rgba(0,0,0,0.12)');
    g.fillStyle = gr; g.fillRect(x0, y0, w, h);
    g.restore();
  }
  return cv;
}

// ---------- çizici: iskeletli ışıklı program + gölge derinliği ----------
// Her kemikte üç sütunun xyz bileşenleri dönüş, w bileşenleri öteleme.
// Renk ve gölge geçişleri aynı 12 sayıyı kullanır.
const ATH_SKIN = `attribute vec3 aB;
uniform vec4 uB[${NBONE * 3}];
void skin(out mat3 basis,out vec3 offset){
int i=int(aB.x);
vec4 x=uB[i],y=uB[i+1],z=uB[i+2];
if(aB.z>0.0){
  int j=int(aB.y);
  x=x*(1.0-aB.z)+uB[j]*aB.z;
  y=y*(1.0-aB.z)+uB[j+1]*aB.z;
  z=z*(1.0-aB.z)+uB[j+2]*aB.z;
}
basis=mat3(x.xyz,y.xyz,z.xyz);
offset=vec3(x.w,y.w,z.w);
}`;
const ATH_VS = ATH_SKIN + `
attribute vec3 aP;attribute vec3 aN;attribute vec4 aC;attribute vec2 aT;
uniform mat4 uVP;uniform vec3 uCam;uniform mat4 uLVP;
varying vec3 vN;varying vec4 vC;varying vec2 vT;varying vec3 vR;varying vec4 vS;
void main(){
mat3 basis;vec3 offset;skin(basis,offset);
vec4 w=vec4(basis*aP+offset,1.0);
vN=basis*aN;vC=aC;vT=aT;vR=w.xyz-uCam;
#ifndef ATH_FAST
vS=uLVP*w;
#endif
gl_Position=uVP*w;}`;
const ATH_FS = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec3 vN;varying vec4 vC;varying vec2 vT;varying vec3 vR;varying vec4 vS;
uniform sampler2D uTex;uniform sampler2D uShd;uniform vec3 uShdK;
uniform vec3 uSun;uniform vec3 uSunC;uniform vec3 uSky;uniform vec3 uGnd;uniform vec3 uFog;uniform vec2 uFogR;
uniform vec3 uL1;uniform vec3 uL2;uniform vec3 uL3;uniform vec3 uLC;uniform vec4 uRim;
#ifdef ATH_FAST
uniform bool uClose;
float shd(vec3 n){return 1.0;}
#else
const bool uClose=true;
float unpk(vec4 c){return dot(c,vec4(1.0,1.0/255.0,1.0/65025.0,1.0/16581375.0));}
float shd(vec3 n){if(uShdK.z<0.5)return 1.0;vec3 p=vS.xyz*0.5+0.5;vec2 e=min(p.xy,1.0-p.xy);
if(e.x<0.0||e.y<0.0||p.z>1.0)return 1.0;
float nl=clamp(dot(n,uSun),0.0,1.0);float d=p.z-uShdK.y*(1.0+2.5*sqrt(1.0-nl*nl)/max(nl,0.2));
float t=uShdK.x;vec2 g=p.xy/t-0.5;vec2 f=fract(g);vec2 b=(floor(g)+0.5)*t;
float a0=step(d,unpk(texture2D(uShd,b)));float a1=step(d,unpk(texture2D(uShd,b+vec2(t,0.0))));
float a2=step(d,unpk(texture2D(uShd,b+vec2(0.0,t))));float a3=step(d,unpk(texture2D(uShd,b+vec2(t,t))));
float s=mix(mix(a0,a1,f.x),mix(a2,a3,f.x),f.y);return mix(1.0,s,smoothstep(0.0,0.06,min(e.x,e.y)));}
#endif
void main(){vec3 n=normalize(vN);vec3 v=-normalize(vR);
float ma=vC.a;float sk=step(1.5,-ma);float hr=step(1.5,ma);
vec3 b=vC.rgb*texture2D(uTex,vT).rgb;float sh=shd(n);
float wr=0.24*sk;
float ds=dot(n,uSun), l1=dot(n,uL1);
vec3 fill=max(vec3(l1,dot(n,uL2),dot(n,uL3))+wr,0.0);
vec3 direct=uSunC*max(ds+wr,0.0)*sh+uLC*(fill.x+fill.y+fill.z);
vec3 c=b*(mix(uGnd,uSky,n.y*0.5+0.5)+direct/(1.0+wr));
c+=b*sk*vec3(0.17,0.05,0.022)*(uSunC*clamp(1.0-abs(ds)*1.5,0.0,1.0)*(0.4+0.6*sh)+uLC*0.35*clamp(1.0-abs(l1)*1.4,0.0,1.0));
if(uClose && hr>0.5){
// Arkadan ışıkta nokta çarpımı negatif olabilir. GLSL pow bu tabanda tanımsızdır.
float h=dot(n,normalize(uL1+v)), s=dot(n,normalize(uSun+v));
float tb=sqrt(max(1.0-h*h,0.0)), ts=sqrt(max(1.0-s*s,0.0));
c+=(uLC*pow(max(1.0-tb,0.0),5.0)*0.9+uSunC*pow(max(1.0-ts,0.0),5.0)*sh*0.7)*(ma-2.0)*(b*0.6+0.12);}
float sp=max(-ma-2.0*sk,0.0)*(1.0-hr);
if(sp>0.0){float e=mix(6.0+80.0*sp*sp,22.0,sk);float st=mix(0.18+0.82*sp,0.1,sk);
c+=uSunC*pow(max(dot(n,normalize(uSun+v)),0.0),e)*st*sh;
if(uClose)c+=uLC*(pow(max(dot(n,normalize(uL1+v)),0.0),e)+pow(max(dot(n,normalize(uL2+v)),0.0),e)+pow(max(dot(n,normalize(uL3+v)),0.0),e))*st*0.75;
}
c+=uRim.rgb*pow(1.0-clamp(dot(n,v),0.0,1.0),2.6)*uRim.a;
float f=clamp((length(vR)-uFogR.x)/(uFogR.y-uFogR.x),0.0,1.0);
gl_FragColor=vec4(mix(c,uFog,f*f*(3.0-2.0*f)),1.0);}`;
const ATHD_VS = ATH_SKIN + `
attribute vec3 aP;uniform mat4 uLVP;
void main(){
mat3 basis;vec3 offset;skin(basis,offset);
gl_Position=uLVP*vec4(basis*aP+offset,1.0);
}`;
const ATHD_FS = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
void main(){vec4 e=fract(vec4(1.0,255.0,65025.0,16581375.0)*gl_FragCoord.z);e-=e.yzww*vec4(1.0/255.0,1.0/255.0,1.0/255.0,0.0);gl_FragColor=e;}`;
const IDM = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
// Bir kemik bir köşeyi kısmen bile taşıyorsa o köşeyi kutusuna kat.
// İki kemiğin ağırlıklı ortalaması da bu iki kutunun ortak dış sınırında kalır.
function skinBounds(vertices) {
  const boxes = new Float32Array(NBONE * 6);
  for (let j = 0; j < boxes.length; j += 6) {
    boxes.fill(Infinity, j, j + 3);
    boxes.fill(-Infinity, j + 3, j + 6);
  }
  for (let i = 0; i < vertices.length; i += 15) {
    for (let bone = 0; bone <= 1; bone++) {
      if (bone && !vertices[i + 14]) continue;
      const j = vertices[i + 12 + bone] * 6;
      for (let k = 0; k < 3; k++) {
        const x = vertices[i + k];
        if (x < boxes[j + k]) boxes[j + k] = x;
        if (x > boxes[j + k + 3]) boxes[j + k + 3] = x;
      }
    }
  }
  return boxes;
}

// Kaba küreyi geçen, kalçası kadraj dışında kalan oyuncularda eldiven,
// ayak veya kafa görünüyorsa modeli koru. Her geçiş kendi matrisini kullanır.
function skinInFrame(a, vp, boxes, padding = 0) {
  const hip = a.W[0], m = a.S;
  for (let axis = 0; axis < 2; axis++) {
    for (let s = -1; s <= 1; s += 2) {
      const x = vp[3] + s * vp[axis], y = vp[7] + s * vp[4 + axis], z = vp[11] + s * vp[8 + axis];
      const w = vp[15] + s * vp[12 + axis] + 0.01;
      if (x * hip[12] + y * hip[13] + z * hip[14] + w >= 0) continue;
      let inside = false;
      for (let j = 0, i = 0; j < boxes.length; j += 6, i += 12) {
        if (boxes[j] > boxes[j + 3]) continue;
        const dx = x * m[i] + y * m[i + 1] + z * m[i + 2];
        const dy = x * m[i + 4] + y * m[i + 5] + z * m[i + 6];
        const dz = x * m[i + 8] + y * m[i + 9] + z * m[i + 10];
        const d = x * m[i + 3] + y * m[i + 7] + z * m[i + 11] + w;
        const extra = padding ? padding * (Math.abs(dx) + Math.abs(dy) + Math.abs(dz)) : 0;
        if (d + extra + dx * boxes[j + (dx < 0 ? 0 : 3)] + dy * boxes[j + (dy < 0 ? 1 : 4)] +
            dz * boxes[j + (dz < 0 ? 2 : 5)] >= 0) { inside = true; break; }
      }
      if (!inside) return false;
    }
  }
  return true;
}

const fullDetailAt = (field, small) => field ? (small ? 128 : 108) : (small ? 96 : 78);
const replayDetailAt = (active) => active ? 192 : 168;

class AthR {
  constructor(X) {
    this.X = X;
    this.vao = X.gl.getExtension?.('OES_vertex_array_object');
    const attrs = ['aP', 'aN', 'aC', 'aT', 'aB'];
    this.P = X.mkProg(ATH_VS, ATH_FS, attrs);
    // Gölgesiz sahada iki mesafeyi aynı programla çiz. İlk golde kamera
    // yaklaşırken sürücünün ayrı bir ışık programı hazırlaması gerekmez.
    const fast = '#define ATH_FAST\n';
    try { this.fast = X.mkProg(fast + ATH_VS, fast + ATH_FS, attrs); }
    catch (err) { this.fast = null; console.warn('[hs] uzak oyuncu gölgelendiricisi', err && err.message); }
    this.D = X.mkProg(ATHD_VS, ATHD_FS, ['aP', 'aB']);
    this.wt = null;
  }
  white() {
    if (this.wt) return this.wt;
    const cv = document.createElement('canvas'); cv.width = cv.height = 4;
    const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 4, 4);
    return (this.wt = makeTexture(this.X, cv));
  }
  make(model, cv) {
    // Forma dokusu ve iskelet ortak. Her ayrıntı düzeyini ilk ihtiyaçta bir kez yükle.
    return { model, tex: cv ? makeTexture(this.X, cv) : null, near: null, replay: null, far: null, distant: null, micro: null, small: false, tiny: false, useMicro: false };
  }
  mesh(actor, a, clip = false, goalBackground = false) {
    const p = a.W[0], m = this.vp;
    const depth = m[3] * p[12] + m[7] * p[13] + m[11] * p[14] + m[15];
    // Ölçü, 3B tamponda oyuncunun yaklaşık boyu. Saha görünümünde küçük
    // kalan yüzleri yakın çekim ağıyla çizme. İki yönde ayrı eşikler
    // kullanarak kamera sınırda gezinirken modelin titremesini önle.
    const low = actor.model.q < 1 && this.X.shdOff;
    const field = low && (this.fieldView || goalBackground || a.replayBackground === true);
    if (actor.field !== field) {
      actor.field = field;
      actor.small = actor.tiny = false;
    }
    const fullAt = fullDetailAt(field, actor.small);
    const mediumAt = field ? (actor.tiny ? 68 : 58) : (actor.tiny ? 54 : 44);
    actor.small = depth <= 0 || this.playerPixels < depth * fullAt;
    actor.tiny = actor.small && low && depth > 0 && this.playerPixels < depth * mediumAt;
    // Kameraya çok yaklaşan oyuncuda tam ayrıntı kullan. Sınırda kamera
    // gidip gelirken ağlar arasında sürekli geçiş yapma.
    actor.useReplay = low && this.compactReplay && !actor.small &&
      this.playerPixels < depth * replayDetailAt(actor.useReplay);
    // Kutlamada arka plandaki saha oyuncularını tekrar eşikleriyle
    // sadeleştir. Yakın plan ışığını ve ayrı geçiş durumunu koru.
    actor.goalLite = goalBackground && low && !actor.small &&
      this.playerPixels < depth * replayDetailAt(actor.goalLite);
    // Doğrudan çizilen küçük sahada kol ve bacak kesitlerini biraz
    // daha erken sadeleştir. Krampon ve eldiven temas yüzeyleri aynı.
    const microAt = this.X.directPitch ? 44 : 34;
    // Kutlamaya geçerken uzaktaki saha oyuncusunun hazır ağını koru.
    // Kamera yaklaşırken yeni bir mikro ağ yükleme.
    const keepMicro = goalBackground && !!actor.micro;
    actor.useMicro = (this.microField || keepMicro) && actor.tiny && this.playerPixels < depth * (microAt + (actor.useMicro ? 5 : 0));
    const key = actor.useMicro ? 'micro' : actor.tiny ? 'distant' : actor.small ? 'far' : (actor.useReplay || actor.goalLite) ? 'replay' : 'near';
    // Tekrar ağı henüz yoksa aynı iskeletin ayrıntılı modelini kullan.
    // Kesitlerin örnekleme farkına her eksende bir cm pay bırak.
    if (clip && key === 'replay' && !actor.replay && actor.near?.bounds &&
        !skinInFrame(a, this.vp, actor.near.bounds, 0.01)) return null;
    return this.prepare(actor, key);
  }
  // Konum, normal, doku koordinatı ve kemik ağırlıkları kalıba ait.
  // Poz, forma dokusu, renk tamponu ve çizim dizileri her oyuncuda ayrı.
  makeShape(model, key, paint) {
    const geo = athGeo(model, key, paint, true, this);
    const gl = this.X.gl, source = geo.v instanceof Float32Array ? geo.v : new Float32Array(geo.v);
    const bounds = skinBounds(source);
    const vertices = new Float32Array(geo.n * 11);
    for (let i = 0, j = 0; i < source.length; i += 15, j += 11) {
      for (let k = 0; k < 6; k++) vertices[j + k] = source[i + k];
      vertices[j + 6] = source[i + 10];
      vertices[j + 7] = source[i + 11];
      // Tam ağırlıkta tek kemik yeterli. Önceden matris satırına çevir.
      const full = source[i + 14] === 1;
      vertices[j + 8] = source[i + (full ? 13 : 12)] * 3;
      vertices[j + 9] = source[i + 13] * 3;
      vertices[j + 10] = full ? 0 : source[i + 14];
    }
    const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
    const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(geo.ix), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
    return { vb, ib, n: geo.ix.length, lowerCount: geo.lowerCount, cullCount: geo.cullCount, bounds, slots: geo.slots, users: 0 };
  }
  prepare(actor, key) {
    if (actor[key]) return actor[key];
    const o = actor.model, gl = this.X.gl;
    const id = [key, (o.q || 1) >= 1, !!o.keeper, !!o.casual, HAIR_MAP[o.hairS] || 'short'].join('|');
    const paint = athPaint(o);
    this.shapes ||= new Map();
    let shape = this.shapes.get(id);
    if (!shape) {
      shape = this.makeShape(o, key, paint);
      this.shapes.set(id, shape);
    }
    const colors = new Float32Array(shape.slots.length * 4);
    for (let i = 0; i < shape.slots.length; i++) {
      const slot = shape.slots[i];
      colors.set(typeof slot === 'number' ? paint.hair(slot) : paint[slot], i * 4);
    }
    const cb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, cb);
    gl.bufferData(gl.ARRAY_BUFFER, colors, gl.STATIC_DRAW);
    this.X.lastBuf = null;
    shape.users++;
    const { vb, ib, n, lowerCount, cullCount, bounds } = shape;
    return (actor[key] = { shape, id, vb, ib, cb, n, lowerCount, cullCount, bounds });
  }
  free(m) {
    if (!m) return;
    const gl = this.X.gl;
    if (gl.isContextLost()) return;
    for (const mesh of [m.near, m.replay, m.far, m.distant, m.micro]) {
      if (!mesh) continue;
      if (mesh.colorLayout) this.vao.deleteVertexArrayOES(mesh.colorLayout);
      if (mesh.shadowLayout) this.vao.deleteVertexArrayOES(mesh.shadowLayout);
      if (mesh.cb) gl.deleteBuffer(mesh.cb);
      if (mesh.shape && --mesh.shape.users > 0) continue;
      if (mesh.shape) this.shapes.delete(mesh.id);
      gl.deleteBuffer(mesh.vb); gl.deleteBuffer(mesh.ib);
    }
    if (m.tex) gl.deleteTexture(m.tex);
  }
  // Renk ve gölge programlarında kemik verisi farklı konumlarda.
  // Model değiştiğinde önceki dizinin indis tamponuna dokunma.
  drawMesh(m, depth) {
    const gl = this.X.gl, vao = this.vao;
    const key = depth ? 'shadowLayout' : 'colorLayout';
    const first = vao && m[key] === undefined;
    if (first) m[key] = vao.createVertexArrayOES();
    const layout = vao && m[key];
    if (layout) vao.bindVertexArrayOES(layout);
    try {
      if (!layout || first) this.bind(m, depth);
      // Doğrudan çoklu örneklenen ekranda kol kenarlarının iki yüzünü koru.
      const range = (this.X.directPitch || this.X.surface?.fb) ? m.cullCount : m.lowerCount;
      const culled = this.fieldView && !depth ? range || 0 : 0;
      if (culled) {
        gl.enable(gl.CULL_FACE);
        try { gl.drawElements(gl.TRIANGLES, culled, gl.UNSIGNED_SHORT, 0); }
        finally { gl.disable(gl.CULL_FACE); }
      }
      gl.drawElements(gl.TRIANGLES, m.n - culled, gl.UNSIGNED_SHORT, culled * Uint16Array.BYTES_PER_ELEMENT);
    } finally {
      if (layout) {
        vao.bindVertexArrayOES(null);
        this.X.lastBuf = null;
      }
    }
  }
  bind(m, depth) {
    const gl = this.X.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, m.vb);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 44, 0);
    if (depth) {
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 44, 32);
      gl.disableVertexAttribArray(2);
    } else {
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 44, 12);
      gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 2, gl.FLOAT, false, 44, 24);
      gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 3, gl.FLOAT, false, 44, 32);
      gl.bindBuffer(gl.ARRAY_BUFFER, m.cb);
      gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 16, 0);
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.ib);
    this.X.lastBuf = depth ? m.vb : m.cb;
  }
  // L: { l: [üç dolgu ışığı yönü], lc: dolgu rengi, rim: [r,g,b,güç], fogR, sunC }
  begin(F, tod, L) {
    this.frame = F; this.tod = tod; this.lights = L;
    this.readyFull = this.readyFast = false;
  }
  use(program) {
    const X = this.X, gl = X.gl, u = program.u;
    if (X.cur !== program) {
      gl.useProgram(program.p); X.cur = program; X.lastBuf = null;
    }
    // Yakın ve uzak oyuncular iç içeyken aynı ışıkları program başına bir kez gönder.
    const fast = program === this.fast;
    if (fast ? this.readyFast : this.readyFull) return;
    if (fast) this.readyFast = true;
    else this.readyFull = true;
    const F = this.frame, tod = this.tod, L = this.lights;
    gl.uniformMatrix4fv(u.uVP, false, F.VP);
    gl.uniform3f(u.uCam, F.cx, F.cy, F.cz);
    gl.uniform3fv(u.uSun, F.sun); gl.uniform3fv(u.uSunC, L.sunC || tod.sunC); gl.uniform3fv(u.uSky, tod.sky); gl.uniform3fv(u.uGnd, tod.gnd);
    gl.uniform3fv(u.uFog, F.fog); gl.uniform2f(u.uFogR, L.fogR[0], L.fogR[1]);
    gl.uniform3fv(u.uL1, L.l[0]); gl.uniform3fv(u.uL2, L.l[1]); gl.uniform3fv(u.uL3, L.l[2]); gl.uniform3fv(u.uLC, L.lc);
    gl.uniform4fv(u.uRim, L.rim);
    if (!fast) {
      const S = X.shd;
      gl.activeTexture(gl.TEXTURE1);
      if (S && S.on && !X.shdOff) { gl.bindTexture(gl.TEXTURE_2D, S.tex); gl.uniformMatrix4fv(u.uLVP, false, S.VP); gl.uniform3fv(u.uShdK, S.K); }
      else { gl.uniform3f(u.uShdK, 0, 0, 0); gl.uniformMatrix4fv(u.uLVP, false, IDM); }
      gl.uniform1i(u.uShd, 1);
    }
    gl.activeTexture(gl.TEXTURE0); gl.uniform1i(u.uTex, 0);
  }
  // İlk kullanımda sürücü iskeletli çizimi hazırlayabilir. Lobi görüntüsü
  // ekrana aktarıldıktan sonra, boşta kalan saha tamponunu bir kez kullan.
  // Geri sayımın sonuna yetişmeye çalışma. Yeni bağlamda AthR da yenilenir.
  primeField(actor, timeLeft) {
    const { gl, surface } = this.X;
    if (!(timeLeft > 5000) || this.closeLight !== undefined || !this.fast ||
        !this.frame || !surface?.fb || !actor?.distant || !actor.tex) return;
    const pose = new Ath();
    pose.solve(0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, surface.fb);
    try {
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      this.use(this.fast);
      gl.uniform1i(this.fast.u.uClose, 0);
      gl.bindTexture(gl.TEXTURE_2D, actor.tex);
      gl.uniform4fv(this.fast.u.uB, pose.S);
      this.drawMesh(actor.distant, false);
      // Bazı sürücüler ara tampondaki çizimi bir sonraki lobi karesine
      // kadar erteliyor. Tek piksellik GPU kopyasıyla bu geçişi bitirip
      // komutları gönder. Sonucu işlemciye okumak menüyü bekletir.
      const pixel = gl.createTexture();
      if (pixel) {
        try {
          gl.bindTexture(gl.TEXTURE_2D, pixel);
          gl.copyTexImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 0, 0, 1, 1, 0);
        } finally {
          gl.bindTexture(gl.TEXTURE_2D, actor.tex);
          gl.deleteTexture(pixel);
        }
        gl.flush();
      }
      this.closeLight = false;
    } finally {
      this.end();
      gl.disable(gl.DEPTH_TEST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
  }
  draw(actor, a, goalBackground = false) {
    const m = this.mesh(actor, a, true, goalBackground);
    if (!m || (m.bounds && !skinInFrame(a, this.vp, m.bounds))) return;
    const program = this.X.shdOff && this.fast ? this.fast : this.P;
    this.use(program);
    const gl = this.X.gl, u = program.u;
    if (program === this.fast) {
      // Uzak modelde ana ışık yeterli. Yakında saç ve forma yansımalarını
      // geri aç. Uniform programda kaldığından yalnız geçişte güncelle.
      const close = !(actor.small || actor.useReplay);
      if (close !== this.closeLight) {
        gl.uniform1i(u.uClose, close ? 1 : 0);
        this.closeLight = close;
      }
    }
    gl.bindTexture(gl.TEXTURE_2D, actor.tex || this.white());
    gl.uniform4fv(u.uB, a.S);
    this.drawMesh(m, false);
  }
  end() {
    const X = this.X, gl = X.gl;
    gl.disableVertexAttribArray(3); gl.disableVertexAttribArray(4);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
    X.lastBuf = null; X.cur = null;
  }
  castBegin() { const X = this.X, gl = X.gl; gl.useProgram(this.D.p); gl.uniformMatrix4fv(this.D.u.uLVP, false, X.shd.VP); X.lastBuf = null; }
  cast(actor, a) {
    const m = this.mesh(actor, a);
    // Ekran dışındaki futbolcu da gölge bırakabilir. Yalnızca ışığın
    // haritasının tümüyle dışında kalan iskeleti atla.
    if (m.bounds && !skinInFrame(a, this.X.shd.VP, m.bounds)) return;
    const gl = this.X.gl;
    gl.uniform4fv(this.D.u.uB, a.S);
    this.drawMesh(m, true);
  }
  castEnd() {
    const X = this.X, gl = X.gl;
    gl.disableVertexAttribArray(1);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
    gl.useProgram(X.dep.p); X.cur = X.dep; X.lastBuf = null;
  }
}

// ---------- iskelet pozu ve hareketler ----------
// Poz dizisi: kalça (pt eğim, pr yana, pw dönüş), bel (st, sr, sw), göğüs (ct, cr, cw), baş (ht, hw, hr), tüm gövde (rp, rr), lift (kalça yüksekliği farkı), ox/oz (yerel kayma)
// kol j: p (omuz: − öne), a (yana açılma), w (dönüş), e (dirsek bükümü), h (bilek); bacak j: p (kalça: − öne), a (yana), w (dışa dönüş), k (diz), f (bilek: + parmak ucu aşağı)
const NQ = 37;
const Q = { pt: 0, pr: 1, pw: 2, st: 3, sr: 4, sw: 5, ct: 6, cr: 7, cw: 8, ht: 9, hw: 10, hr: 11, rp: 12, rr: 13, lift: 14, ox: 15, oz: 16 };
const SOLE = [[-0.058, -0.081], [0.1, -0.081], [0.19, -0.075]];   // ayak kemiğine göre [z, y]
class Ath {
  constructor(seed = 0) {
    this.W = Array.from({ length: NBONE }, () => new Float32Array(16));
    this.S = new Float32Array(NBONE * 12);
    this.p = new Float32Array(NQ); this.g = new Float32Array(NQ); this.tA = new Float32Array(NQ);
    this.x = 0; this.z = 0; this.yaw = 0;
    this.seed = seed; this.ph = (seed * 2.399) % TAU;
    this.gait = this.ph; this.kk = 16; this.ground = 1; this.air = 0; this.fresh = true; this.dy = 0;
    this.T = new Float32Array(16);
    this.rest();
  }
  arm(j, p, a, w, e, h = 0) { const g = this.g, o = 17 + j * 5; g[o] = p; g[o + 1] = a; g[o + 2] = w; g[o + 3] = e; g[o + 4] = h; }
  leg(j, p, a, w, k, f) { const g = this.g, o = 27 + j * 5; g[o] = p; g[o + 1] = a; g[o + 2] = w; g[o + 3] = k; g[o + 4] = f; }
  rest() {
    this.g.fill(0);
    for (let j = 0; j < 2; j++) { this.arm(j, 0.04, 0.13, 0, 0.22, 0.05); this.leg(j, -0.02, 0.035, 0.06, 0.06, 0); }
    this.ground = 1; this.air = 0;
  }
  mixTo(A, t) { const g = this.g; for (let i = 0; i < NQ; i++) g[i] += (A[i] - g[i]) * t; }
  ch(b, par, ry, rx, rz) { const o = BOFF[b]; M.set(this.T, o[0], o[1], o[2], ry, rx, rz); M.mul(this.W[b], this.W[par], this.T); }
  // yumuşatma + ileri kinematik + ayak basma (yerdeyken en alçak taban/diz noktası y = 0) + deri matrisleri
  solve(dt, impact = 0) {
    const p = this.p, g = this.g;
    if (this.fresh) { p.set(g); this.fresh = false; }
    else { const k = 1 - (1 - impact) * Math.exp(-this.kk * Math.min(dt, 0.1)); for (let i = 0; i < NQ; i++) p[i] += (g[i] - p[i]) * k; }
    this.fk();
  }
  // ileri kinematik + ayak basma + deri matrisleri (p olduğu gibi kullanılır: tekrar oynatımı da bunu çağırır)
  fk() {
    const p = this.p, W = this.W;
    const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
    const X0 = this.x + cy * p[Q.ox] + sy * p[Q.oz], Z0 = this.z - sy * p[Q.ox] + cy * p[Q.oz];
    M.set(W[0], X0, JB[0][1] + p[Q.lift], Z0, this.yaw, p[Q.rp] + p[Q.pt], p[Q.rr] + p[Q.pr]);
    if (p[Q.pw]) { M.set(this.T, 0, 0, 0, p[Q.pw]); M.mul(W[0], W[0], this.T); }
    this.ch(1, 0, p[Q.sw], p[Q.st], p[Q.sr]);
    this.ch(2, 1, p[Q.cw], p[Q.ct], p[Q.cr]);
    this.ch(3, 2, p[Q.hw], p[Q.ht], p[Q.hr]);
    for (let j = 0; j < 2; j++) {
      const s = j ? 1 : -1, a = 17 + j * 5, l = 27 + j * 5;
      this.ch(BN.ua[j], 2, p[a + 2] * s, p[a], p[a + 1] * s);
      this.ch(BN.fa[j], BN.ua[j], 0, -p[a + 3], 0);
      this.ch(BN.hd[j], BN.fa[j], 0, p[a + 4], 0);
      this.ch(BN.th[j], 0, p[l + 2] * s, p[l], p[l + 1] * s);
      this.ch(BN.sh[j], BN.th[j], 0, p[l + 3], 0);
      this.ch(BN.ft[j], BN.sh[j], 0, p[l + 4], 0);
    }
    let dy = this.air;
    if (this.ground) {
      let mn = 1e9;
      for (let j = 0; j < 2; j++) {
        const w = W[BN.ft[j]];
        for (const [zz, yy] of SOLE) { const y = w[13] + w[5] * yy + w[9] * zz; if (y < mn) mn = y; }
        const kn = W[BN.sh[j]][13] - 0.055;
        if (kn < mn) mn = kn;
      }
      dy -= mn;
    }
    this.dy = dy;
    if (dy) for (let b = 0; b < NBONE; b++) W[b][13] += dy;
    const Sm = this.S;
    for (let b = 0; b < NBONE; b++) {
      const w = W[b], j = JB[b], o = b * 12;
      for (let k = 0; k < 3; k++) {
        Sm[o + k] = w[k];
        Sm[o + 4 + k] = w[4 + k];
        Sm[o + 8 + k] = w[8 + k];
        Sm[o + 3 + 4 * k] = w[12 + k] - (w[k] * j[0] + w[4 + k] * j[1] + w[8 + k] * j[2]);
      }
    }
  }
  // Pozu topun dış yüzeyine yaklaştır. Yalnız çizim iskeleti ve tekrar kaydı etkilenir.
  reachBall(x, y, z, bones, h, d, weight) {
    let best = Infinity, dx, dy, dz;
    for (const i of bones) {
      const w = this.W[i];
      const a = x - (w[12] + h * w[4] + d * w[8]);
      const b = y - (w[13] + h * w[5] + d * w[9]);
      const c = z - (w[14] + h * w[6] + d * w[10]);
      const dist = Math.hypot(a, b, c);
      if (dist < best) { best = dist; dx = a; dy = b; dz = c; }
    }
    if (best <= BR) return;
    const k = weight * Math.min(0.34, best - BR) / best;
    this.x += dx * k; this.z += dz * k;
    this.air = Math.max(this.ground ? 0 : -0.06, this.air + dy * k);
    this.fk();
  }
  headPos() { const w = this.W[3]; return [w[12] + w[4] * 0.2, w[13] + w[5] * 0.2, w[14] + w[6] * 0.2]; }
  // başı hedefe çevir (dünya yönü); boyun sınırları içinde
  look(dx, dy, dz, k = 1) {
    const g = this.g;
    const want = Math.atan2(dx, dz);
    let d = ((want - this.yaw + Math.PI) % TAU + TAU) % TAU - Math.PI;
    d -= g[Q.pw] + g[Q.sw] + g[Q.cw];
    g[Q.hw] += clamp(d, -1.05, 1.05) * 0.85 * k;
    const h = Math.hypot(dx, dz);
    g[Q.ht] += clamp(Math.atan2(-dy, Math.max(0.5, h)) * 0.7, -0.45, 0.55) * k;
  }
  // İki parçalı bacak: kramponun hedef konumundan kalça ve diz açılarını bul.
  // Bağlama pozunda diz 4 mm önde, ayak bileği dizin 16 mm arkasında.
  plantLeg(j, z, drop, lateral, toe) {
    const side = j ? 1 : -1;
    const roll = Math.asin(clamp(lateral / 0.44, -0.65, 0.65));
    const thigh = 0.44 * Math.cos(roll), shin = 0.445;
    const r = clamp(Math.hypot(drop, z), 0.18, thigh + shin - 0.002);
    const hip = -Math.atan2(z, drop) - Math.acos(clamp((r * r + thigh * thigh - shin * shin) / (2 * thigh * r), -1, 1));
    const knee = Math.acos(clamp((r * r - thigh * thigh - shin * shin) / (2 * thigh * shin), -1, 1));
    const pitch = hip + 0.009, bend = Math.max(0.03, knee - 0.045);
    this.leg(j, pitch, side * roll, 0, bend, toe - pitch - bend);
  }
  // Her adımda önce taban yerde sabit kalır, sonra diz bükülür ve ayak ileri taşınır.
  loco(v, dt, o = {}) {
    this.rest();
    const g = this.g, walk = sst(0.1, 1.05, v), run = sst(1.65, 4.6, v), sprint = sst(5.9, 7.8, v);
    const lateral = o.lateral || 0, forward = o.forward ?? 1;
    const stride = (o.ball ? 0.86 : 1) * clamp(0.95 + v * 0.44, 1, 4.35) * (1 - 0.34 * Math.abs(lateral));
    this.gait = (this.gait + TAU * (o.distance ?? v * dt) / stride) % TAU;
    const stance = clamp((0.64 + 0.1 * run) / stride, 0.17, 0.52);
    const reach = 0.5 * stride * stance * walk;
    const brake = clamp(-(o.acc || 0) / 19, 0, 1);
    const bank = clamp(-(o.turn || 0) * v * 0.014, -0.26, 0.26);
    const phase = this.gait / TAU;
    const step = (phase % 0.5) * 2;
    const rise = stance < 0.5 ? run * Math.sin(Math.PI * clamp((step - 2 * stance) / (1 - 2 * stance), 0, 1)) : 0;
    const hipDrop = 0.865 - 0.045 * walk - 0.043 * run - 0.052 * brake - 0.035 * Math.abs(lateral);
    for (let j = 0; j < 2; j++) {
      const p = (phase + j * 0.5) % 1, side = j ? 1 : -1;
      const swing = clamp((p - stance) / (1 - stance), 0, 1);
      const arc = Math.sin(Math.PI * swing);
      const recovery = arc * (1 + 0.45 * Math.cos(Math.PI * swing));
      // Yerden kalkış ve inişte ayak geriye doğru saha hızıyla hareket eder.
      const travel = p < stance ? reach - p * stride * walk :
        reach * (2 * sst(0, 1, swing) - 1) - stride * (1 - stance) * swing * (1 - swing) * (1 - 2 * swing) * walk;
      const height = walk * (0.09 + 0.22 * run + 0.09 * sprint) * recovery;
      const toe = walk * (0.28 + 0.5 * run) * arc * Math.cos(Math.PI * swing);
      const across = side * (0.02 + 0.035 * Math.abs(lateral)) + clamp(lateral * travel, -0.13, 0.13);
      this.plantLeg(j, travel * forward, hipDrop - height, across, toe);
      const pump = Math.cos(TAU * p) * walk;
      const arm = lerp(0.28, 0.54 + 0.17 * sprint, run) * pump * forward;
      this.arm(j, arm + 0.12 * run, 0.14 + (o.ball ? 0.11 : 0) + Math.max(0, side * bank),
        0.24 * run, 0.34 + run * (0.9 - 0.19 * pump) + 0.13 * sprint, 0.08);
    }
    const lean = 0.05 + 0.13 * run + 0.08 * sprint + clamp((o.acc || 0) * 0.012, -0.19, 0.18) + (o.ball ? 0.045 : 0);
    const twist = 0.09 * walk * Math.cos(this.gait);
    g[Q.pw] = twist; g[Q.cw] = -1.9 * twist; g[Q.hw] = 0.9 * twist;
    g[Q.st] = lean * 0.57; g[Q.ct] = lean * 0.43;
    g[Q.rr] = bank * 0.32; g[Q.sr] = bank * 0.68; g[Q.hr] = -0.6 * bank;
    g[Q.ox] = -0.019 * walk * Math.sin(this.gait) - bank * 0.25;
    g[Q.ht] = -lean * 0.6 + (o.ball ? 0.23 : 0);
    this.air = rise * (0.082 + sprint * 0.042);
    this.kk = 42;
  }
  // bekleme: alert 0..1 (top yakınken hazır duruş, parmak ucunda)
  idle(t, alert = 0) {
    const g = this.g, ph = this.ph;
    this.rest();
    const br = Math.sin(t * 1.7 + ph) * 0.018, sw = Math.sin(t * 0.6 + ph);
    for (let j = 0; j < 2; j++) {
      const s = j ? 1 : -1, wt = 0.5 + 0.5 * sw * s;
      this.leg(j, -0.04 - 0.22 * alert, 0.05 + 0.05 * alert, 0.1, 0.07 + 0.09 * (1 - wt) + 0.34 * alert, -0.02 - 0.1 * alert);
      this.arm(j, 0.04 - 0.25 * alert, 0.14 + 0.08 * alert, 0.1, 0.3 + 0.5 * alert, 0.05);
    }
    g[Q.st] = 0.03 + 0.15 * alert; g[Q.ct] = 0.02 + br + 0.05 * alert;
    g[Q.pr] = 0.03 * sw; g[Q.sr] = -0.02 * sw;
    g[Q.ht] = -0.04 - 0.1 * alert;
    this.air = alert * 0.012 * Math.max(0, Math.sin(t * 9 + ph));
    this.kk = 9;
  }
  // vuruş: tr = vuruş anına göre zaman (sn; − önce), W geri çekiş süresi, pw 0..1, kind pass/shot/lob, j vuran ayak
  // Destek kramponunu dünya koordinatında tut. Gövde ilerlerken diz ve kalça açılır.
  plantKick(j, tr, vx, vz) {
    if (tr < -0.075 || tr >= 0.16) { this.plant = null; return; }
    const side = j ? 1 : -1, yaw = this.yaw + this.g[Q.pw];
    const c = Math.cos(yaw), s = Math.sin(yaw);
    let p = this.plant;
    if (!p || p.j !== j || tr < p.tr - 0.04) {
      const lead = clamp(-tr, 0, 0.065);
      p = this.plant = { j, x: this.x + vx * lead + 0.19 * side * c + 0.09 * s,
        z: this.z + vz * lead - 0.19 * side * s + 0.09 * c };
    }
    p.tr = tr;
    const dx = p.x - this.x, dz = p.z - this.z;
    const reach = clamp(s * dx + c * dz, -0.42, 0.42);
    const lateral = clamp(c * dx - s * dz - 0.095 * side, -0.24, 0.24);
    const drop = Math.min(0.854, Math.sqrt(0.87 ** 2 - reach ** 2 - lateral ** 2));
    const w = 1 - sst(0.055, 0.16, tr);
    this.tA.set(this.g);
    this.plantLeg(j, reach, drop, lateral * 0.51, 0);
    this.mixTo(this.tA, 1 - w);
  }
  kick(tr, W, pw, kind, j = 0) {
    const g = this.g, o = 1 - j, s = j ? 1 : -1;
    this.rest();
    if (kind === 'heel') {
      const tap = sst(-0.09, 0.035, tr) * (1 - sst(0.06, 0.24, tr));
      this.leg(j, -0.49 + 0.68 * tap, 0.08, 0.2, 0.24 + 0.94 * tap, -0.26);
      this.leg(o, -0.22, 0.07, 0.1, 0.39, -0.12);
      this.arm(o, -0.4, 0.7, 0.16, 0.58);
      g[Q.st] = 0.19; g[Q.cw] = 0.28 * s; this.kk = 40;
      return;
    }
    const pass = kind === 'pass', lob = kind === 'lob';
    const back = (pass ? 0.4 : 0.55) + 0.35 * pw, kn = pass ? 1.0 : lob ? 1.3 : 1.45 + 0.4 * pw;
    const thru = pass ? -0.6 : lob ? -1.2 : -(0.95 + 0.45 * pw);
    const fx = pass ? -0.08 : 0.1;
    let hp, hk, hf, ct, lean = pass ? 0.08 : lob ? -0.1 : 0.06;
    if (tr < -0.075) { const u = sst(-W, -0.075, tr); hp = lerp(0.05, back, u); hk = lerp(0.3, kn, u); hf = lerp(0, fx, u); ct = 0.25 * u; }
    else if (tr < 0) { const u = sst(-0.075, 0, tr); hp = lerp(back, -0.64, u); hk = lerp(kn, 0.67, u); hf = fx - 0.38 * Math.sin(u * Math.PI); ct = lerp(0.25, -0.05, u); }
    else { const u = sst(0, 0.12, tr), u2 = sst(0.16, 0.45, tr); hp = lerp(lerp(-0.64, thru, u), -0.08, u2); hk = lerp(lerp(0.67, 0.12, u), 0.25, u2); hf = lerp(fx, 0, u2); ct = lerp(-0.05, -0.3 * pw - 0.08, u) * (1 - u2); lean += 0.05 * (1 - u2); }
    const tw = pass ? 0.54 * (1 - sst(0.1, 0.3, tr)) : 0.06;
    this.leg(j, hp, pass ? -0.26 : -0.095, tw, hk, hf);
    this.leg(o, -0.3, 0.07, 0.12, 0.42, -0.06);
    this.arm(o, -0.25, 0.75 + 0.45 * pw, 0.2, 0.45, 0.1);
    this.arm(j, 0.35 - 0.6 * sst(-0.04, 0.14, tr), 0.3 + 0.2 * pw, 0, 0.5, 0.1);
    g[Q.st] = lean; g[Q.ct] = lean * 0.6 + 0.04;
    g[Q.cw] = -ct * s; g[Q.pw] = -ct * 0.45 * s;
    g[Q.ht] = 0.28;
    this.kk = 40;
  }
  // kafa vuruşu: ts temasa göre zaman (sn; − önce), hy topun yüksekliği. Top yüksekse çömelip sıçrar;
  // gövde önce geriye yay gibi gerilir, temasta öne kırbaç gibi kapanır, boyun topu aşağı vurur
  header(ts, hy) {
    const g = this.g;
    this.rest();
    const J = clamp(hy - 1.53, 0, 0.87);                        // gereken sıçrama (m)
    const fl = (ts + 0.02) / 0.27, air = J * Math.max(0, 1 - fl * fl);       // kalkış −0.29, tepe −0.02, iniş +0.25
    const inAir = J > 0.02 ? sst(-0.31, -0.25, ts) * (1 - sst(0.2, 0.27, ts)) : 0;
    const crouch = J > 0.02 ? Math.max(sst(-0.45, -0.33, ts) * (1 - sst(-0.31, -0.26, ts)), sst(0.22, 0.27, ts) * (1 - sst(0.34, 0.5, ts))) : 0.35 * sst(-0.3, -0.1, ts) * (1 - sst(0.1, 0.35, ts));
    const bow = sst(-0.3, -0.09, ts) * (1 - sst(-0.08, 0, ts));         // geriye gerilme
    const snap = sst(-0.07, 0, ts) * (1 - sst(0.16, 0.42, ts));          // öne kapanma
    this.air = air;
    for (let j = 0; j < 2; j++) {
      const up = j === 0 ? 1 : 0.55;
      this.leg(j, -0.04 - 0.5 * crouch - inAir * (0.55 * up + 0.1), 0.05 + 0.04 * inAir, 0.08, 0.08 + 0.9 * crouch + inAir * (0.55 + 0.5 * up), -0.05 - 0.2 * crouch + 0.35 * inAir);
      const X = Math.max(inAir, bow * 0.7);
      this.arm(j, -0.2 - 0.7 * X + 0.35 * snap, 0.3 + 0.5 * X, 0.15, 0.6 + 0.85 * X, 0);
    }
    g[Q.st] = 0.08 * crouch - 0.24 * bow + 0.3 * snap;
    g[Q.ct] = -0.2 * bow + 0.22 * snap;
    g[Q.ht] = -0.38 * bow + 0.35 * snap;
    g[Q.pt] = 0.055 * snap;
    this.kk = 34;
  }
  // vole: tr temasa göre zaman (sn), hy topun yüksekliği, pw güç, j vuran ayak.
  // Diz hizasındaki topa önden (bacak dizden kırbaç), bel hizasındakine yandan (gövde yana yatar, bacak yana açılıp savrulur)
  volley(tr, hy, pw, j = 0) {
    const g = this.g, o = 1 - j, s = j ? 1 : -1;
    this.rest();
    const sd = sst(0.68, 1.05, hy);                                          // 0 önden, 1 yandan
    const env = sst(-0.28, -0.16, tr) * (1 - sst(0.28, 0.52, tr));
    const A = [0.3, 0.25 + 0.55 * sd, 0, 1.75, 0.55];                        // geri çekiş: kalça geride, diz kırık
    // Dizin açılma açısını top yüksekliği belirler, güç savrulmayı değiştirir.
    const height = clamp((hy - 0.45) / 0.8, 0, 1);
    const B = [-1.38 - 0.56 * height, 0.05 + 0.17 * sd, 0.08 * sd, 0.77 - 0.36 * height, 0.7];
    const C = [-(1.25 + 0.3 * pw) * (1 - 0.35 * sd), 0.15 + 0.75 * sd, 0.55 * sd, 0.45, 0.4];  // savrulma
    let L;
    if (tr < -0.08) L = A;
    else if (tr < 0) { const u = sst(-0.08, 0, tr); L = A.map((v, k) => lerp(v, B[k], u)); }
    else { const u = sst(0, 0.18, tr); L = B.map((v, k) => lerp(v, C[k], u)); }
    this.leg(j, L[0] * env, L[1] * env + 0.04, L[2] * env, 0.08 + (L[3] - 0.08) * env, L[4] * env);
    this.leg(o, -0.18 - 0.12 * env, 0.06 + 0.12 * sd * env, 0.1, 0.12 + 0.42 * env, -0.08);
    this.arm(o, -0.3 * env, 0.25 + 1.0 * env, 0.1, 0.4, 0.05);
    this.arm(j, 0.15 * env, 0.25 + (0.7 + 0.3 * sd) * env, 0, 0.55, 0.05);
    const hit = sst(-0.05, 0.04, tr) * (1 - sst(0.2, 0.45, tr));
    g[Q.rr] = s * 0.24 * sd * env;                                           // gövde vuran ayağın tersine yatar
    g[Q.st] = (-0.12 - 0.08 * sd) * env + 0.1 * hit; g[Q.ct] = -0.05 * env + 0.08 * hit;
    g[Q.cw] = -s * 0.3 * hit; g[Q.pw] = -s * 0.2 * hit;
    g[Q.ht] = 0.3 * env;
    this.air = 0.05 * sd * hit;
    this.kk = 40;
  }
  // Yere basmadan hemen önce bilek içeri döner, destek bacağı sabit kalır.
  touch() {
    const j = Math.cos(this.gait) >= 0 ? 0 : 1;
    const k = sst(0.64, 1, Math.abs(Math.cos(this.gait + 0.26)));
    const b = 27 + j * 5;
    this.g[b] -= 0.055 * k;
    this.g[b + 2] += 0.27 * k;
    this.g[b + 4] += 0.14 * k;
  }
  // hakem kart gösterir: sağ kol dimdik yukarıda, sol kol yanda, gövde dik; k 0..1 kalkış
  refCard(k) {
    const g = this.g;
    this.rest();
    this.arm(1, -3.0 * k, 0.12 * k, 0, 0.05, 0);
    this.arm(0, 0.08, 0.32 + 0.2 * k, 0, 0.35, 0);
    for (let q = 0; q < 2; q++) this.leg(q, -0.03, 0.07, 0.06, 0.06, 0);
    g[Q.st] = -0.04 * k; g[Q.ht] = -0.12 * k;
    this.kk = 18;
  }
  // ilk dokunuş: alçak topu ayağın içiyle yumuşatır, diz hizasındakini uylukla, göğüs hizasındakini göğüsle karşılar.
  // ts temasa göre (sn), h topun yüksekliği, side topun geldiği yan (+1 sağ), sp koşu hızı
  receive(ts, h, side, sp, dt) {
    this.loco(sp, dt, { ball: true });
    const air0 = this.air;
    const B = this.tB || (this.tB = new Float32Array(NQ));
    this.tA.set(this.g);
    const g = this.g, j = side > 0 ? 1 : 0, o = 1 - j;
    const env = sst(-0.1, 0.0, ts) * (1 - sst(0.16, 0.34, ts)), cush = sst(-0.03, 0.12, ts);
    this.rest();
    if (h < 0.42) {
      this.leg(j, -0.42 + 0.34 * cush, 0.2, 0.55, 0.24 + 0.16 * cush, 0.05);
      this.leg(o, -0.06, 0.05, 0.05, 0.4, -0.05);
      for (let q = 0; q < 2; q++) this.arm(q, -0.12, 0.34, 0, 0.62, 0.05);
      g[Q.st] = 0.13; g[Q.ht] = 0.42;
    } else if (h < 0.95) {
      this.leg(j, -1.02 + 0.58 * cush, 0.1, 0.12, 1.38 - 0.55 * cush, 0.22);
      this.leg(o, -0.05, 0.06, 0.05, 0.32, -0.05);
      for (let q = 0; q < 2; q++) this.arm(q, -0.1, 0.48, 0, 0.55, 0.05);
      g[Q.st] = 0.07; g[Q.ht] = 0.46;
    } else {
      for (let q = 0; q < 2; q++) { this.leg(q, -0.12, 0.06, 0.05, 0.44, -0.08); this.arm(q, 0.12, 0.72, 0.1, 0.5, 0.05); }
      g[Q.st] = -0.24 + 0.28 * cush; g[Q.ct] = -0.2 + 0.22 * cush; g[Q.ht] = 0.36 + 0.1 * cush;
    }
    B.set(g); g.set(this.tA); this.mixTo(B, env);
    this.air = air0;
    this.kk = 26;
  }
  // çalım: koşunun üstüne bindirilir. k step makas, roll topu tabanla yana çekme, drag tabanla geri çekip dönme;
  // ts başlangıçtan (sn), side çıkış yanı (+1 sağ), v hız
  skill(k, ts, side, v, dt) {
    this.loco(v, dt, { ball: true });
    const air0 = this.air;
    const B = this.tB || (this.tB = new Float32Array(NQ));
    this.tA.set(this.g);
    const g = this.g;
    let env;
    if (k === 'step') {
      // aldatılan yandaki bacak topun üstünden içten dışa döner, gövde o yana yatar; sonra öbür ayağın dışıyla çıkış
      const j = side > 0 ? 0 : 1, o = 1 - j, s = j ? 1 : -1, u = sst(0.04, 0.26, ts);
      env = sst(0.0, 0.08, ts) * (1 - sst(0.27, 0.37, ts));
      this.rest();
      this.leg(j, -0.62 + 0.15 * u, lerp(-0.4, 0.6, u), 0.25 * u, 1.05, 0.25);
      this.leg(o, -0.12, 0.06, 0.08, 0.45, -0.1);
      this.arm(j, -0.15, 0.38 + 0.25 * u, 0, 0.75, 0.05);
      this.arm(o, 0.2, 0.3, 0, 0.8, 0.05);
      g[Q.rr] = -s * 0.24 * u; g[Q.pw] = s * 0.18 * u; g[Q.cw] = -s * 0.12 * u;
      g[Q.st] = 0.14; g[Q.ct] = 0.08; g[Q.ht] = 0.32;
      B.set(g); g.set(this.tA); this.mixTo(B, env);
      // çıkışta öbür ayağın dışıyla vuruş
      const e2 = sst(0.27, 0.32, ts) * (1 - sst(0.38, 0.48, ts));
      if (e2 > 0.01) { this.tA.set(g); this.leg(o, -0.5, 0.38, -0.15, 0.4, 0.3); B.set(g); g.set(this.tA); this.mixTo(B, e2); }
      this.kk = 30;
    } else if (k === 'roll') {
      // top tabanın altında yana yuvarlanır; küçük sekmelerle yana kayar
      const j = side > 0 ? 1 : 0, o = 1 - j, s = j ? 1 : -1, u = sst(0.08, 0.26, ts);
      env = sst(0.02, 0.09, ts) * (1 - sst(0.3, 0.42, ts));
      this.rest();
      this.leg(j, -0.45, 0.05 + 0.42 * u, 0.1, 0.22, -0.45);
      this.leg(o, 0.04, 0.05, 0.06, 0.42, -0.05);
      for (let q = 0; q < 2; q++) this.arm(q, -0.1, 0.48, 0, 0.75, 0.05);
      g[Q.rr] = -s * 0.12 * u; g[Q.st] = 0.12; g[Q.ct] = 0.06; g[Q.ht] = 0.34;
      B.set(g); g.set(this.tA); this.mixTo(B, env);
      this.air = Math.max(this.air, 0.05 * Math.sin(Math.PI * sst(0.08, 0.38, ts)) * env);
      this.kk = 26;
    } else {
      // taban topun üstünde: önden geriye çekilir, kalça döner
      const j = side > 0 ? 1 : 0, o = 1 - j, s = j ? 1 : -1, u = sst(0.05, 0.34, ts);
      env = sst(0.0, 0.07, ts) * (1 - sst(0.36, 0.48, ts));
      this.rest();
      this.leg(j, lerp(-0.62, 0.22, u), 0.1, 0.1, 0.14 + 0.3 * u, -0.55);
      this.leg(o, -0.18, 0.06, 0.1, 0.58, -0.1);
      this.arm(j, -0.35, 0.45, 0, 0.8, 0.05);
      this.arm(o, 0.25, 0.48, 0, 0.7, 0.05);
      g[Q.pw] = s * 0.35 * u; g[Q.cw] = -s * 0.15 * u; g[Q.st] = 0.16; g[Q.ct] = 0.08; g[Q.ht] = 0.36;
      B.set(g); g.set(this.tA); this.mixTo(B, env);
      this.kk = 26;
    }
    if (k !== 'roll') this.air = air0 * (1 - env);
    else this.air = Math.max(air0 * (1 - env), this.air);
  }
  // kayarak müdahale: ts kaymanın başından beri (sn), j öne uzanan bacak; base: üstüne karışacak duruş hazır olmalı
  slide(ts, j = 1) {
    const T = HS.SLIDE_T, R = HS.SLIDE_REC;
    const k = sst(0, 0.1, ts) * (1 - sst(T, T + R, ts));
    if (k <= 0.001) return;
    this.tA.set(this.g);
    const g = this.g, o = 1 - j, s = j ? 1 : -1;
    this.rest();
    g[Q.lift] = -0.73; g[Q.rp] = -0.98; g[Q.rr] = -s * 0.1;
    this.leg(j, -0.42, 0.06, 0.1, 0.06, 0.15);
    this.leg(o, 0.15, 0.45, 0.6, 2.05, 0.3);
    g[Q.st] = 0.3; g[Q.ct] = 0.18; g[Q.ht] = 0.35;
    this.arm(o, 0.75, 0.42, 0, 0.15, 0.3);
    this.arm(j, -1.15, 0.55, 0, 0.75, 0);
    const sl = new Float32Array(this.g);
    this.g.set(this.tA);
    this.mixTo(sl, k);
    this.ground = k > 0.5 ? 0 : 1;
    if (!this.ground) this.air = 0;
    this.kk = 18;
  }
  // kaleci hazır duruşu: r 0..1, hold: top elde
  keeper(r, hold, t) {
    const g = this.g;
    this.rest();
    for (let j = 0; j < 2; j++) {
      this.leg(j, -(0.12 + 0.45 * r), 0.05 + 0.13 * r, 0.22, 0.18 + 0.8 * r, -0.1 - 0.15 * r);
      if (hold) this.arm(j, -0.85, 0.2, -0.25, 1.95, 0.2);
      else this.arm(j, -(0.25 + 0.55 * r), 0.28 + 0.2 * r, 0.35, 0.45 + 0.55 * r, -0.2);
    }
    g[Q.st] = 0.04 + 0.22 * r; g[Q.ct] = 0.03 + 0.1 * r;
    g[Q.ht] = -0.1 - 0.12 * r;
    this.air = 0.012 * r * Math.max(0, Math.sin(t * 7 + this.ph));
    this.kk = 12;
  }
  // Üstüne gelen top: yerde diz kırıp kapatır, yüksekte iki elini birlikte kaldırır.
  blockShot(k, hy, t) {
    this.keeper(1, false, t);
    const high = sst(1.15, 1.95, hy), low = 1 - sst(BR, 1.04, hy);
    const bend = low * k, stretch = high * k;
    for (let j = 0; j < 2; j++) {
      this.leg(j, -0.57 - bend * 0.56 + stretch * 0.44, 0.18 + bend * 0.14,
        0.22, 0.98 + bend * 0.96 - stretch * 0.78, -0.25 - bend * 0.27);
      this.arm(j, -0.8 - k * (0.42 + 1.47 * high - 0.16 * low),
        0.48 - k * 0.35, 0.35 - k * 0.47, 1 - k * (0.52 + high * 0.32), -0.2);
    }
    this.g[Q.st] += bend * 0.5 - stretch * 0.23;
    this.g[Q.ht] -= bend * 0.22;
    this.g[Q.oz] -= k * (0.46 - 0.22 * high - 0.08 * low);
    this.air = Math.max(0, hy - 2.02) * stretch;
    this.kk = 28;
  }
  // Yan kurtarışta uzanma, iniş ve toparlanma aynı top saatine bağlı.
  dive(sx, k, hy, recovery) {
    this.rest();
    const land = sst(0, 0.45, recovery), up = sst(0.42, 1, recovery);
    const high = clamp((hy - 0.6) / 1.4, 0, 1);
    const roll = lerp((1.4 - 0.55 * high) * k, 1.48, land);
    const L = 1.12;
    const py = lerp(Math.max(0.22, hy - L * Math.cos(roll)), 0.2, land);
    const g = this.g;
    this.ground = 0;
    g[Q.rr] = -sx * roll;
    g[Q.lift] = (py - 0.97) * k;
    g[Q.ox] = -sx * L * Math.sin(roll) * 0.8 * k;
    for (let j = 0; j < 2; j++) {
      this.arm(j, -2.75 * k + land * 0.65, 0.3, 0, 0.12 + land * 0.42, 0);
      this.leg(j, 0.08 - land * 0.28, 0.05, 0.1, (j ? 0.18 : 0.45) + land * 0.38, 0.3);
    }
    g[Q.st] = 0.06; g[Q.sr] = -sx * 0.12 * k;
    g[Q.ht] = -0.08;
    if (up > 0) {
      this.tA.set(g);
      this.keeper(1, false, 0);
      this.mixTo(this.tA, 1 - up);
      this.ground = up > 0.96 ? 1 : 0;
      this.air = 0;
    }
    this.kk = 24;
  }
  // Tek sıçrayış, havada yumruk, iki dizle iniş. Zaman gol anına bağlı.
  fistPump(t) {
    this.rest();
    const u = clamp(t / 0.46, 0, 1);
    const load = sst(-0.22, -0.1, t) * (1 - sst(-0.1, 0, t));
    const land = sst(0.41, 0.53, t) * (1 - sst(0.53, 0.78, t));
    const up = sst(-0.12, 0.17, t) * (1 - sst(0.34, 0.7, t));
    this.air = 0.26 * 4 * u * (1 - u);
    for (let j = 0; j < 2; j++) {
      const flex = 0.22 + 0.83 * (load + land) + up * (j ? 0.35 : 0.95);
      this.leg(j, -0.52 * flex, 0.11, 0.07, flex, -0.42 * flex + 0.35 * up);
    }
    this.arm(0, -0.46 - 2.4 * up, 0.33, 0.15, 1.44 - 1.06 * up);
    this.arm(1, 0.26, 0.38, 0.18, 1.2);
    this.g[Q.st] = 0.27 * (load + land) - 0.14 * up;
    this.g[Q.cw] = 0.31 * up;
    this.g[Q.ht] = -0.16;
    this.kk = 24;
  }
  // gol sevinci (v türü) ve üzüntü
  cheer(t, v) {
    const g = this.g, ph = this.ph;
    this.rest();
    const b = Math.abs(Math.sin(t * 6.5 + ph));
    if (v === 0) {
      this.air = 0.18 * b;
      for (let j = 0; j < 2; j++) this.leg(j, -0.15 - 0.2 * b, 0.05, 0.1, 0.3 + 0.5 * (1 - b), 0.3 * b);
      this.arm(0, -2.6 + 0.3 * Math.sin(t * 13), 0.35, 0, 1.0 + 0.6 * Math.sin(t * 13), 0);
      this.arm(1, -0.2, 0.3, 0, 1.5, 0);
    } else if (v === 1) {
      this.air = 0.22 * b;
      for (let j = 0; j < 2; j++) { this.leg(j, -0.2 * b, 0.06, 0.1, 0.25 + 0.6 * (1 - b), 0.35 * b); this.arm(j, -2.75, 0.45, 0, 0.25, 0); }
    } else if (v === 2) {
      g[Q.rp] = -0.28;
      for (let j = 0; j < 2; j++) { this.leg(j, 0.3, 0.12, 0.15, 2.15, 0.65); this.arm(j, -1.7, 1.15, 0, 0.25, 0); }
      g[Q.ht] = -0.35; g[Q.st] = -0.1;
    } else {
      for (let j = 0; j < 2; j++) { this.leg(j, -0.05, 0.06, 0.1, 0.1, 0); this.arm(j, -1.15, 0.1 + 0.12 * Math.max(0, Math.sin(t * 12)), -0.5, 1.2, 0); }
    }
    if (v !== 2) g[Q.ht] = -0.2;
    this.kk = 18;
  }
  // kaleci topu yerden yuvarlar: sol bacak öne, gövde eğik, sağ kol geriden öne süpürür (tr: bırakış anına göre sn)
  throwB(tr, W) {
    const g = this.g;
    this.rest();
    const back = sst(-W, -W * 0.45, tr), fw = sst(-W * 0.45, 0, tr), fo = sst(0, 0.35, tr), rec = sst(0.25, 0.5, tr);
    const low = (back * (1 - fo * 0.6)) * (1 - rec);
    this.leg(0, -0.75 * low, 0.08, 0.1, 0.95 * low + 0.1, -0.1);
    this.leg(1, 0.25 * low, 0.07, 0.15, 0.65 * low + 0.1, 0.25 * low);
    const a1 = lerp(lerp(0.2, 1.05, back), -0.45, fw) - 0.85 * fo;
    this.arm(1, a1 * (1 - rec) - 0.1 * rec, 0.18, 0.1, 0.18 + 0.25 * rec, 0);
    this.arm(0, -0.55 * low, 0.55 * low + 0.15, 0.2, 0.6, 0);
    g[Q.st] = 0.55 * low; g[Q.ct] = 0.12 * low; g[Q.ht] = -0.35 * low;
    g[Q.sw] = 0.18 * low * (1 - fw) - 0.12 * fw * (1 - rec);
    this.kk = 20;
  }
  // diz üstü kayış (gol sevinci): dizler yerde, gövde geride, kollar iki yana açık
  kneeSlide(t) {
    const g = this.g;
    this.rest();
    g[Q.rp] = -0.42;
    for (let j = 0; j < 2; j++) { this.leg(j, 0.42, 0.14, 0.12, 2.3, 0.7); this.arm(j, -1.35, 1.5, 0, 0.18, 0); }
    g[Q.ht] = -0.45; g[Q.st] = -0.16;
    this.kk = 14;
  }
  sad(t, v) {
    const g = this.g;
    this.rest();
    if (v % 2 === 0) { for (let j = 0; j < 2; j++) { this.arm(j, -2.45, 0.9, 0.3, 2.15, 0); this.leg(j, -0.03, 0.05, 0.1, 0.08, 0); } g[Q.ht] = 0.2; }
    else { for (let j = 0; j < 2; j++) { this.arm(j, 0.15, 0.62, -0.9, 1.75, 0.3); this.leg(j, -0.03, 0.06, 0.12, 0.1, 0); } g[Q.ht] = 0.45; g[Q.st] = 0.12; }
    g[Q.ct] += Math.sin(t * 1.2 + this.ph) * 0.02;
    this.kk = 6;
  }
  // bankta oturma (seyirci): kalça bank yüksekliğinde, eller dizlerde
  sit(t) {
    const g = this.g;
    this.rest();
    this.ground = 0;
    g[Q.lift] = -0.4; g[Q.rp] = -0.06;
    for (let j = 0; j < 2; j++) { this.leg(j, -1.5, 0.1 + 0.04 * j, 0.12, 1.45, -0.05); this.arm(j, -0.55, 0.12, 0.25, 1.05, 0.1); }
    g[Q.st] = 0.08; g[Q.ct] = 0.06 + Math.sin(t * 1.4 + this.ph) * 0.015;
    this.kk = 6;
  }
  // ayakta müdahale: basan bacak bükük, diğer bacak topa doğru uzanır (iç taraf topa)
  tackle(ts, j = 0) {
    const g = this.g, o = 1 - j, s = j ? 1 : -1;
    this.rest();
    const k = sst(0, 0.07, ts) * (1 - sst(0.24, 0.38, ts));
    this.leg(j, -1.0 * k, 0.12 + 0.25 * k, 0.55 * k, 0.15 + 0.1 * (1 - k), -0.1);
    this.leg(o, -0.25 - 0.2 * k, 0.06, 0.1, 0.55 + 0.35 * k, -0.1);
    this.arm(o, -0.35 * k, 0.15 + 0.6 * k, 0.2, 0.5, 0);
    this.arm(j, 0.25 * k, 0.15 + 0.45 * k, 0, 0.5, 0);
    g[Q.st] = 0.1 + 0.18 * k; g[Q.ct] = 0.05; g[Q.ht] = 0.3; g[Q.cw] = -s * 0.25 * k;
    this.kk = 30;
  }
  // Düşüşten sonra öndeki bacağı toplayıp el desteğiyle kalk.
  recover(t) {
    const k = sst(0, 0.23, t);
    this.rest();
    this.leg(0, -1.13 + 0.86 * k, 0.16, 0.13, 1.38 - 0.98 * k, -0.2);
    this.leg(1, -0.05 - 0.19 * k, 0.1, 0.06, 1.98 - 1.55 * k, 0.36 - 0.51 * k);
    this.arm(0, -0.15, 0.56 - 0.27 * k, 0.1, 0.85, 0);
    this.arm(1, -0.64 + 0.6 * k, 0.3, 0, 0.2 + k * 0.4, 0);
    this.g[Q.st] = 0.64 - 0.48 * k;
    this.g[Q.ct] = 0.22 - 0.16 * k;
    this.g[Q.ht] = -0.4 + 0.25 * k;
    this.kk = 21;
  }
  // tökezleyip düşme (dizler yerde, eller önde)
  fall() {
    const g = this.g;
    this.rest();
    for (let j = 0; j < 2; j++) { this.leg(j, -0.1, 0.08, 0.15, 1.95, 0.55); this.arm(j, -1.0, 0.25, 0, 0.35, 0); }
    g[Q.st] = 0.55; g[Q.ct] = 0.2; g[Q.ht] = -0.4;
    this.kk = 10;
  }
}

/* ============================ oyun ============================ */
// Oturuma özgü 0,1 ms aralıklı histogram. Uzun takılmalar son kovada,
// gerçek süreleri ortalamada kalır. Yüzdelik yalnız panel açılırken hesaplanır.
class FrameStats {
  constructor() {
    this.bins = new Uint32Array(2502);
    this.reset();
  }
  reset() {
    this.bins.fill(0);
    this.count = this.total = this.onTime = 0;
    this.goalCount = this.goalOnTime = 0;
    this.firstPeriod = this.lastPeriod = null;
    this.periodTime = this.periodCount = 0;
    this.nextPeriod = 30000;
    this.touchCount = this.touchTotal = this.deliveryTotal = this.maxTouch = 0;
    this.pause();
  }
  pause() {
    this.last = null;
    this.lastAtGoal = false;
    this.pending = this.stamps = this.delivery = 0;
    this.earliest = Infinity;
  }
  // Tarayıcının dokunma olayından ilk çizim komutlarının bitimine kadar.
  // Aynı karede iki parmak da sayılır. Panelin fiziksel gecikmesini içermez.
  touch(e) {
    if (this.last == null || e.pointerType !== 'touch' || e.isTrusted === false) return;
    const received = performance.now();
    if (!(e.timeStamp > 0 && e.timeStamp <= received)) return;
    this.earliest = Math.min(this.earliest, e.timeStamp);
    this.delivery += received - e.timeStamp;
    this.pending++;
    this.stamps += e.timeStamp;
  }
  sample(now, active, cameraX) {
    if (!active) { this.pause(); return; }
    if (this.pending) {
      this.touchCount += this.pending;
      this.deliveryTotal += this.delivery;
      const finished = performance.now();
      this.touchTotal += finished * this.pending - this.stamps;
      this.maxTouch = Math.max(this.maxTouch, finished - this.earliest);
      this.earliest = Infinity;
      this.pending = this.stamps = this.delivery = 0;
    }
    // Ölçülen aralık, ekranda o süre boyunca kalan önceki kareye aittir.
    const last = this.last, atGoal = this.lastAtGoal;
    this.last = now;
    this.lastAtGoal = Number.isFinite(cameraX) && Math.abs(cameraX) >= 10;
    if (last == null || now <= last) return;
    const ms = now - last;
    this.count++;
    this.total += ms;
    // Yalnız etkin oyun süresini karşılaştır. Sınırı aşan karenin
    // tamamını bir kez say, sonraki sınırı toplam süreden hesapla.
    if (this.total >= this.nextPeriod) {
      const end = Math.floor(this.total / 30000) * 30;
      const fps = (this.count - this.periodCount) * 1000 / (this.total - this.periodTime);
      this.lastPeriod = { start: this.lastPeriod?.end || 0, end, fps };
      if (!this.firstPeriod) this.firstPeriod = this.lastPeriod;
      this.periodCount = this.count;
      this.periodTime = this.total;
      this.nextPeriod = (end + 30) * 1000;
    }
    const onTime = ms <= 33.3 + 1e-6;
    if (onTime) this.onTime++;
    if (atGoal) {
      this.goalCount++;
      if (onTime) this.goalOnTime++;
    }
    this.bins[Math.min(this.bins.length - 1, Math.round(ms * 10))]++;
  }
  rateText(pct) {
    // Sınırın hemen altındaki oran iki basamakta bile %95'e yuvarlanabilir.
    const rounded = pct.toFixed(2);
    return pct < 95 && rounded === '95.00' ? '%95’in altında' : '%' + rounded.replace('.', ',');
  }
  goalText() {
    if (!this.goalCount) return '';
    const rate = this.rateText(this.goalOnTime * 100 / this.goalCount);
    return 'Kale önü · 33,3 ms içinde ' + rate + ' (' + this.goalOnTime + '/' + this.goalCount + ')';
  }
  targetText() {
    const missing = Math.ceil(this.count * 0.95) - this.onTime;
    const status = missing > 0 ? '%95 için ' + missing + ' kare eksik' : '%95 hedefine ulaşıldı';
    return this.onTime + '/' + this.count + ' kare · ' + status;
  }
  summary() {
    if (!this.count) return null;
    let left = Math.ceil(this.count * 0.95), i = 0;
    while (left > this.bins[i]) left -= this.bins[i++];
    return {
      seconds: Math.floor(this.total / 1000), fps: this.count * 1000 / this.total,
      pct: this.onTime * 100 / this.count, p95: i === this.bins.length - 1 ? Infinity : i / 10
    };
  }
}

// Önce lobi açılırken kısa bir ölçüm yap. Ardından yalnız etkin maç
// karelerini kullan. Tekrarlar ve kopmalar saha çözünürlüğünü etkilemez.
class PitchDensity {
  constructor() {
    this.level = 0;
    this.goalFrames = this.goalDrops = 0;
    this.goalSlow = false;
    this.fromMid = this.waitForStable = this.midStep = this.canStep = false;
    this.canReduceLow = false;
    this.holdDetail = false;
    this.sampleField(0, false);
    this.resetSamples();
    this.opening = true;
    this.introLate = this.probes = this.late = this.probeTime = 0;
    this.previewIntro = this.introChecked = false;
    this.introFrames = this.introDrops = 0;
  }
  // Son kadro ve hava durumu ilk lobi ölçümünden ağır olabilir. Geri
  // sayımda bir kez daha ölç ki gerekirse maç tamponu tanıtımdan önce kurulsun.
  countdown(startAt, now) {
    const left = startAt - now;
    if (!(left > 1700 && left <= 3800) || this.checkedStart === startAt) return;
    this.checkedStart = startAt;
    if (this.opening) return;
    this.opening = true;
    this.probes = this.late = this.probeTime = 0;
  }
  // İlk yüklemenin ardından aynı boyutta ardışık kareler ölç. Lobi 10 FPS'ye
  // döndükten sonra bekleme aralıklarını ekran kartı maliyeti sanma.
  probe(ms, sameSize) {
    if (!this.opening) return false;
    if (!sameSize || !(ms > 0 && ms <= 500)) {
      this.probes = this.late = this.probeTime = 0;
      return false;
    }
    if (++this.probes <= 2) return false;
    this.probeTime += Math.min(ms, 50);
    if (ms > 42) this.late++;
    if (this.probes < 12) return false;
    this.opening = false;
    // Kadro sahaya çıkmadan bile 10 aralıkta en az üç takılma ve
    // ortalama 36 ms ağır yüktür. Tek bir derleme beklemesi baskın olmasın.
    return this.late >= 6 || (this.checkedStart != null && this.late >= 3 && this.probeTime >= 360);
  }
  // Lobideki sınırlı tamponu tanıtımın ilk birkaç karesinde koru.
  // İlk program ve forma yüklemesini atla. En fazla beş aralık içinde
  // üç hızlı veya üç yavaş kare görünce bu tanıtım için ölçümü bitir.
  checkIntro(ms, enabled, continuous) {
    if (!enabled) {
      this.previewIntro = this.introChecked = false;
      return false;
    }
    if (this.introChecked) return false;
    if (!this.previewIntro || !continuous || !(ms > 0 && ms < 1500)) {
      this.previewIntro = true;
      this.introFrames = this.introDrops = 0;
      return false;
    }
    if (++this.introFrames === 1) return false;
    if (ms > 42) this.introDrops++;
    const slow = this.introDrops >= 3;
    if (!slow && this.introFrames - 1 - this.introDrops < 3) return false;
    this.previewIntro = this.opening = false;
    this.introChecked = true;
    return slow;
  }
  // Lobi düşük çözünürlüktedir. Tam ekran maç tanıtımı art arda
  // takılırsa santraya kadar bekleme. İlk yükleme ve sekme dönüşünü ayır.
  introSlow(ms, continuous) {
    if (!continuous || !(ms > 150 && ms < 1500)) {
      this.introLate = 0;
      return false;
    }
    if (++this.introLate < 3) return false;
    this.introLate = 0;
    this.opening = false;
    return true;
  }
  // Yalnız bu oyunun otomatik seviyesini değiştir. Ortak ayarlara yazma.
  lowerResolution(game, now) {
    Object.assign(game.q, { lv: 6, post: 0, shd: 0, act: 0 });
    game.scale = 0.55;
    this.startLow();
    game.fastFor = game.slowFor = 0;
    game.lastDown = now;
  }
  startLow() {
    // Santra, kale önünden daha ucuz. Açılışta zorlanan cihazda artış
    // için üç iyi ölçüm bekle, tek iyi ölçümle tekrar yükseltme.
    this.level = 2;
    this.midStep = this.midRecovery = false;
    this.holdDetail = false;
    this.resetSamples();
    this.waitForStable = true;
  }
  resetSamples() {
    this.riseChecks = this.riseNearLimit = 0;
    this.midDeferred = false;
    this.riseMissRate = 0;
    this.busyRise = this.riseStall = this.fieldStall = this.midRecovery = this.wasBusy = this.detailTrial = this.combinedRise = false;
    this.fieldPressure = this.midOverBudget = this.lowPressure = false;
    this.midGoalSide = this.lowGoalSide = this.fieldGoalSide = 0;
    this.slow = this.fast = 0;
    this.resetWindow();
  }
  resetWindow() {
    this.approachX = null;
    this.approachTime = 0;
    this.windowGoalSide = 0;
    this.goalRunMs = this.infieldFrames = 0;
    this.elapsed = this.frames = this.shortFrames = this.nearLimit = this.overBudget = this.drops = 0;
    this.firstMissEnd = this.lastMissStart = 0;
    this.firstDropStart = this.firstDropEnd = this.lastDropStart = 0;
    this.missPeriods = this.riseMisses = 0;
    this.firstSliceFrames = this.firstSliceLong = 0;
    this.sliceBalance = this.busySlices = 0;
    this.resumedMid = false;
    this.steady30 = true;
  }
  // Küçük sahada 6 → 5 geçişinde önce çözünürlük artsın. Üç yarım
  // saniye boyunca uzak ayrıntıları sabit tutarken yeni yükü ölç.
  wideField(lowest, eligible) {
    if (eligible && this.wasLowest) this.fieldTrial = 3;
    this.wasLowest = lowest;
    return lowest || (eligible && this.lightField);
  }
  get lightField() {
    return this.fieldTrial > 0 || this.fieldBusy;
  }
  // Geçiş süresi tek başına yük kanıtı sayılmaz. Süre bitiminde ancak
  // üst üste iki ağır ölçüm görüldüyse azaltılmış ayrıntıyı koru.
  sampleField(ms, enabled, direct = false, cameraX = null) {
    const valid = enabled && ms > 0 && ms <= 500;
    if (!direct || !valid) {
      this.fieldRetry = 0;
      this.fieldRecovery = 3;
    }
    if (!valid) {
      this.fieldBusy = false;
      this.fieldTrial = this.previousDrops = this.dropAge = 0;
      this.fieldChecks = this.fieldTime = this.fieldFrames = this.fieldQuick = this.fieldLate = this.fieldSlow = this.fieldDrops = 0;
      return;
    }
    if (!this.fieldFrames) this.fieldStartX = cameraX;
    this.fieldTime += Math.min(ms, 80);
    this.fieldFrames++;
    if (ms <= 20) this.fieldQuick++;
    if (ms >= 33) {
      if (!this.fieldSlow) this.firstSlowEnd = this.fieldTime;
      this.lastSlowStart = this.fieldTime - Math.min(ms, 80);
      this.fieldSlow++;
    }
    if (ms > 33.3 + 1e-6) this.fieldLate++;
    if (ms > 42) {
      if (!this.fieldDrops) this.firstFieldDrop = this.fieldTime;
      this.lastFieldDrop = this.fieldTime - Math.min(ms, 80);
      this.fieldDrops++;
    }
    if (this.fieldTime + 1e-6 < 500) return;
    // Doğrudan çizimde 42 ms aşılmadan art arda iki ölçümde
    // 16 ve 33 ms arasında gidip gelen çizim yük belirtisi olabilir.
    // Hızlı kare koşulu, sabit 30 Hz ekranın yuvarlama payını dışarıda tutar.
    const mean = this.fieldTime / this.fieldFrames;
    const uneven = (direct || this.fieldTrial > 0) && mean > 20.5 && this.fieldQuick * 4 >= this.fieldFrames;
    // Tam ayrıntı yeniden denenirken 33,3 ve 33,4 ms aynı yenileme
    // aralığı olabilir. Yalnız hızlı karelerle sık karışıyorsa yük say.
    const retryLoad = this.fieldRetry > 0 && uneven && this.fieldSlow * 4 >= this.fieldFrames;
    const busy = retryLoad || (this.fieldLate * 10 > this.fieldFrames && (uneven || (mean > 23 && this.fieldDrops > 0)));
    // Ayrıntı geri geldikten sonra da yük artabilir. Sabit yenileme
    // hızını ve iki ölçüme taşan tek takılma kümesini ayır.
    const pressure = busy && mean > 23 && this.fieldQuick >= 2 && this.fieldDrops > 0;
    const sustained = pressure && this.previousDrops > 0 &&
      this.previousDrops + this.fieldDrops >= 3 && this.dropAge + this.lastFieldDrop >= 400;
    const lower = this.lightField && sustained;
    this.previousDrops = pressure ? this.fieldDrops : 0;
    this.dropAge = pressure ? this.fieldTime - this.firstFieldDrop : 0;
    if (this.fieldTrial > 0) this.fieldTrial--;
    const clear = mean <= 20.5 && !this.fieldDrops && this.fieldLate * 20 <= this.fieldFrames;
    this.fieldChecks = (this.fieldBusy ? clear : busy) ? this.fieldChecks + 1 : 0;
    // Aynı yarım saniyede birbirinden uzak iki takılma varsa önce
    // oyuncu ve çim ayrıntısını hafiflet. Boyut için ikinci ölçümü bekle.
    const early = pressure && this.lastFieldDrop - this.firstFieldDrop >= 200;
    // Tam ayrıntı üç saniye içinde tekrar yük oluşturuyorsa sırasıyla
    // 6 ve 12 saniye akıcı çizim bekle. İlk deneme 1,5 saniyede kalır.
    // Hızlı yatay takip sırasında tam ayrıntıyı açmak yerine kameranın
    // yavaşlamasını en fazla iki yarım saniyelik ölçüm daha bekle.
    const tracked = direct && Number.isFinite(cameraX) && Number.isFinite(this.fieldStartX);
    const fastPan = tracked && Math.abs(cameraX - this.fieldStartX) * 1000 >= 2 * this.fieldTime;
    // Tam ayrıntıyı açar açmaz yavaş takipte yük geri dönerse ikinci
    // ölçümü bekleme. Tek bir kısa takılma kümesini dışarıda tut.
    const failedRetry = this.fieldRetry === 6 && retryLoad && tracked && !fastPan &&
      this.lastSlowStart - this.firstSlowEnd >= 250;
    const recovered = this.fieldChecks >= this.fieldRecovery + (fastPan ? 2 : 0);
    if (this.fieldBusy ? recovered : early || failedRetry || this.fieldChecks >= 2) {
      if (this.fieldBusy) {
        this.fieldRetry = direct ? 6 : 0;
      } else {
        this.fieldRecovery = this.fieldRetry > 0 ? (this.fieldRecovery === 3 ? 12 : 24) : 3;
        this.fieldRetry = 0;
      }
      this.fieldBusy = !this.fieldBusy;
      this.fieldChecks = 0;
    } else if (this.fieldRetry > 0) {
      this.fieldRetry--;
    }
    this.fieldTime = this.fieldFrames = this.fieldQuick = this.fieldLate = this.fieldSlow = this.fieldDrops = 0;
    return lower;
  }
  // Orta çizgi geçişinde iki yarıdaki kamera hızlarını birleştirme.
  approachingGoal(x, horizonMs = 750) {
    const dt = this.elapsed - this.approachTime;
    if (!Number.isFinite(x) || !Number.isFinite(this.approachX) || dt < 250 || Math.abs(x) >= 10) return false;
    if (this.approachX * x < 0) return false;
    const advance = Math.abs(x) - Math.abs(this.approachX);
    return Math.abs(x) + advance * horizonMs / dt >= 10;
  }
  step(ms, active, lowest, cameraX = null) {
    if (!lowest) { this.level = 0; this.midStep = this.waitForStable = this.holdDetail = false; }
    if (!lowest || !active || ms <= 0 || ms > 500) {
      this.resetSamples();
      this.resumedMid = this.midStep;
      return;
    }
    this.elapsed += ms;
    this.frames++;
    // Santrayı izleyen ölçüm yalnız kamera orta sahada kaldıkça geçerli.
    if (this.resumedMid && (!Number.isFinite(cameraX) || Math.abs(cameraX) >= 10)) this.resumedMid = false;
    // Son girişi izle. Eksik kamera veya karşı kaleye sıçrama bu ölçümü geçersiz kılar.
    const testingRise = this.holdDetail && this.riseChecks === 2;
    const directRise = this.level === 1 && !this.fromMid && this.canStep && this.riseChecks === 2;
    const testingField = this.holdDetail && this.riseChecks === 1 && this.fieldGoalSide !== 0;
    const testingMid = this.midStep && (this.riseChecks > 0 || this.midRecovery) && !this.waitForStable;
    const testingLow = this.waitForStable && this.level === 2 && !this.midStep;
    if ((testingMid || testingRise || testingField || testingLow) && this.windowGoalSide !== null) {
      const distance = Math.abs(cameraX);
      if (!Number.isFinite(cameraX) || (distance > 10 && this.windowGoalSide * cameraX < 0)) {
        this.windowGoalSide = null;
        this.goalRunMs = 0;
      } else if (distance > 10) {
        this.windowGoalSide = Math.sign(cameraX);
        this.goalRunMs += ms;
      } else {
        this.goalRunMs = 0;
        if (distance < 10) this.infieldFrames++;
      }
    }
    if (this.elapsed + 1e-6 >= 1000 && !this.approachTime) {
      this.approachTime = this.elapsed;
      this.approachX = cameraX;
    }
    if (ms < 33.1 || ms > 33.6) this.steady30 = false;
    if (ms <= 20) this.shortFrames++;
    else if (ms > 25) this.nearLimit++;
    // Sınırı geçen aralık, başladığı dilime aittir.
    if ((testingMid || testingField) && !this.firstSliceFrames && this.elapsed + 1e-6 >= 500) {
      this.firstSliceFrames = this.frames;
      this.firstSliceLong = this.nearLimit;
    }
    // Her yarım saniyede 25–42 ms aralıkların payını ölç. Eşik hafif
    // süzmede 1/2, yükselişte 1/3, santra sonrası ara boyutta 1/4.
    const testingBuffer = testingRise || directRise || this.combinedRise;
    const start = this.elapsed - ms + 1e-6;
    if (directRise || (testingBuffer && start >= 100) || ((this.holdDetail || this.resumedMid) && !this.riseChecks)) {
      const divisor = testingBuffer ? 3 : this.resumedMid ? 4 : 2;
      this.sliceBalance += ms > 25 && ms <= 42 ? divisor - 1 : -1;
      if (Math.floor(start / 500) < Math.floor((this.elapsed + 1e-6) / 500)) {
        this.busySlices = this.sliceBalance > 0 ? this.busySlices + 1 : 0;
        this.sliceBalance = 0;
      }
    }
    if (ms > 33.3 + 1e-6) {
      this.overBudget++;
      // Her yarım saniye için bir bit. Aralığın başladığı dilimi say
      // ki tek gecikme iki dilime yazılmasın.
      // 760 denemesinde ilk 100 ms tampon değişimine ait olabilir.
      // Ham istatistikleri koru, yayılımı ve sonraki aşımları ayrı say.
      if ((this.level === 1 || this.level === 2) && (!testingBuffer || start >= 100)) {
        if (!this.missPeriods) this.firstMissEnd = this.elapsed;
        this.lastMissStart = start;
        this.missPeriods |= 1 << Math.floor(start / 500);
        if (testingBuffer) this.riseMisses++;
      }
    }
    if (ms > 42) {
      this.lastDropStart = this.elapsed - ms;
      if (!this.drops) {
        this.firstDropStart = this.lastDropStart;
        this.firstDropEnd = this.elapsed;
      }
      this.drops++;
    }
    if (this.frames < 10) return;
    const mean = this.elapsed / this.frames;
    const saturated = (this.level < 2 || this.midStep) && mean > 25 && this.nearLimit * 2 > this.frames;
    // Yeni boyutta bir takılmaya sık bütçe aşımı da eşlik ediyorsa
    // tam ölçümü bekleme. Tek gecikme veya 33,4 ms yuvarlaması yetmez.
    const frequentMiss = this.overBudget * 10 > this.frames;
    const stalling = saturated && this.drops > 0 && frequentMiss;
    // Doğrudan yükselişte tampon değişiminin tek seferlik maliyetini ayır.
    const directStall = this.level === 1 && !this.fromMid && this.canStep && this.drops >= 2;
    // İlk iki yarım saniyeye yayılan yükü ayır. Tek küme
    // iki dilime taşsa bile aşımlar arasında en az 250 ms olmalı.
    const trialPressure = this.elapsed + 1e-6 >= 750 && this.missPeriods === 0b11 &&
      frequentMiss && this.shortFrames * 4 > this.frames;
    const midLoad = this.midStep && trialPressure;
    const halfway = this.elapsed - ms + 1e-6 < 750;
    // 675 → 760 denemesinde 42 ms üstü takılma olmasa da karelerin
    // çoğu uzayabilir. İlk 100 ms dışındaki aşımlar tek küme olmasın.
    const saturatedRise = testingRise && this.canStep && halfway && trialPressure && saturated &&
      !this.drops && this.riseMisses * 10 > this.frames && this.lastMissStart - this.firstMissEnd >= 250;
    const early = saturatedRise || ((this.holdDetail || directStall) && this.riseChecks > 0 && stalling && this.elapsed + 1e-6 >= 500);
    // 760'tan inerken toparlanmaya fırsat ver. Ancak ortalama 25 ms'yi
    // aşıyor ve karelerin çoğu uzunsa süre dolmadan 608'e dön.
    // Tampon değişiminin ilk 100 ms'sindeki takılmayı sayma.
    // 608 → 675 geçişinde ilk 100 ms'den sonra iki dilime yayılmış
    // üç takılma varsa dörtte bir uzun kare yeter. Tek kümeyi dışla.
    const scatteredDrops = testingMid && this.riseChecks === 2 && halfway && this.drops >= 3 &&
      this.firstDropStart >= 100 && this.firstDropEnd <= 250 && this.lastDropStart >= 500;
    const trialLoad = this.waitForStable ? saturated : this.nearLimit * (scatteredDrops ? 4 : 3) > this.frames;
    const stalledTrial = this.drops > 0 && this.lastDropStart >= 100 &&
      (halfway ? this.firstMissEnd <= 250 : ms > 42 && this.firstMissEnd <= 500);
    // 608 → 675 denemesinde kale önünde uzun kareler iki dilime de
    // yayılmalı. İlk ölçümde %20 aşım ve dörtte bir uzun kare ara.
    // Aynı kalede ilk ölçüm zaten yoğunsa %15 aşım yeter, ancak iki
    // dilimin her birinde karelerin üçte birinden fazlası uzamalı.
    const sameGoal = testingMid && this.riseChecks === 1 && this.slow > 0 && this.midGoalSide !== 0 &&
      this.midGoalSide === this.windowGoalSide;
    const divisor = sameGoal ? 3 : 4;
    const crowdedGoal = halfway && trialPressure && !this.drops &&
      this.goalRunMs === this.elapsed && this.firstMissEnd <= 250 &&
      this.firstSliceLong * divisor > this.firstSliceFrames &&
      (this.nearLimit - this.firstSliceLong) * divisor > this.frames - this.firstSliceFrames;
    const crowdedTrial = testingMid && crowdedGoal && (this.riseChecks === 2 || sameGoal) &&
      this.overBudget * 20 >= this.frames * (sameGoal ? 3 : 4);
    const failedTrial = midLoad && trialLoad && ((this.riseChecks === 2 && stalledTrial) || crowdedTrial);
    // İlk ölçümde takılan ara boyut henüz toparlanmadıysa deneme
    // sonrasında da aynı kalede iki yoğun dilim ve %20 aşım ara.
    const recoveryGoal = testingMid && !this.riseChecks && crowdedGoal && this.overBudget * 5 >= this.frames;
    // 675 → 760 denemesinde önceki üç dilim de yüklüyse aynı kalede
    // iki yoğun dilim daha yeter. İlk 100 ms riseMissRate'e dahil değil.
    const mixedLoad = this.riseChecks === 1 && this.holdDetail && this.canStep &&
      this.riseMissRate > 0.05 && (this.riseMissRate + this.overBudget / this.frames) / 2 > 0.1;
    const earlyField = mixedLoad && testingField && this.fieldGoalSide === this.windowGoalSide &&
      crowdedGoal && this.nearLimit * 3 > this.frames;
    // 675'te ilk ölçümdeki takılmadan sonra yaygın yük yeter. 675 → 760
    // denemesinde ikinci ölçümde de gerçek bir takılma ara. İlk 100 ms
    // içindeki tek takılmayı ve ara boyutu kaybeden ekranı dışarıda tut.
    const repeatedTrial = this.riseChecks === 1 && trialPressure && halfway &&
      this.firstMissEnd <= 250 && this.nearLimit * 4 > this.frames &&
      ((this.midStep && this.midRecovery) ||
       (this.holdDetail && this.canStep && this.riseStall && this.lastDropStart >= 100));
    // Üç dilime yayılan yük takılmayla sürerse aynı kale önünde dört
    // kareden birinin uzaması yeterli. Diğer konumlarda önceki ölçüm de
    // yavaş olmalı ve yeni karelerin üçte birinden fazlası uzamalı.
    const midStall = halfway && midLoad && stalledTrial &&
      ((this.midGoalSide * cameraX >= 10 && this.nearLimit * 4 > this.frames) ||
       (this.midOverBudget && this.slow > 0 && this.nearLimit * 3 > this.frames));
    // Önceki 760 ölçümü de yoğunsa kale önündeki yeni takılmada
    // ara boyuta geç. İki dilime yayılan yük ve hızlı kareler arayarak
    // tek seferlik yığılmayı ve sabit 30 Hz yenilemeyi dışarıda tut.
    const fieldGoalStall = this.fieldStall && this.level === 1 && this.holdDetail && !this.riseChecks &&
      this.canStep && !this.slow && Number.isFinite(cameraX) && Math.abs(cameraX) >= 10 && ms > 42 && stalling && mean <= 37.5 &&
      this.shortFrames * 4 > this.frames && this.elapsed + 1e-6 >= 750 &&
      this.missPeriods === 0b11 && this.firstMissEnd <= 250;
    // Aynı kalede iki ölçümde de takılma varsa artan yükü yarıda denetle.
    // Tek küme veya 30 Hz yuvarlaması son kademeyi açmasın.
    const lowGoalStall = testingLow && this.canReduceLow && this.lowGoalSide !== 0 &&
      this.lowGoalSide === this.windowGoalSide && this.goalRunMs === this.elapsed &&
      halfway && trialPressure && this.drops > 0 && this.firstMissEnd <= 250 &&
      this.nearLimit * 4 > this.frames && this.overBudget * 20 >= this.frames * 3;
    // 608 → 675 denemesinin ikinci ölçümünde kamera kaleye girdiyse
    // iki dilime yayılan ve hâlâ süren yükte son yarım saniyeyi bekleme.
    const enteringGoal = testingMid && this.riseChecks === 1 && this.wasBusy &&
      this.infieldFrames >= 2 && this.goalRunMs >= 600 && trialPressure && !this.drops &&
      this.elapsed + 1e-6 >= 1000 && start < 1000 && this.firstMissEnd <= 250 &&
      this.lastMissStart >= 900 && this.nearLimit * 4 >= this.frames &&
      this.overBudget * 8 > this.frames;
    if (this.elapsed + 1e-6 < 1500 && !enteringGoal && !early && !earlyField && !failedTrial && !repeatedTrial &&
        !recoveryGoal && !midStall && !fieldGoalStall && !lowGoalStall) return;
    // Bütün ölçüm 30 Hz çevresindeyse yalnız zaman damgası yuvarlaması
    // nedeniyle çözünürlüğü düşürme. Süre istatistikleri ham değerleri kullanır.
    if (this.steady30) {
      this.resetSamples();
      return;
    }
    // Ortalama iyi görünse de 60 Hz'de üç yenileme süren kareleri yakala.
    // 30 FPS sınırındaki 33,3 / 33,4 ms farkı kaliteyi düşürmesin.
    const uneven = this.drops >= 3 && this.drops * 20 >= this.frames;
    // Ara boyutta %95 hedefi kaçıyorsa 42 ms üstü bir takılma veya
    // sık uzun kareler ilk uyarıdır. Ancak bir sonraki ölçüm de hedefi
    // kaçırırsa geri dön. Tek ölçümle sahayı bulanıklaştırma.
    const over = this.overBudget * 20 > this.frames;
    const underLoad = over && this.nearLimit * 4 > this.frames;
    const midBusy = this.midStep && underLoad;
    const midPressure = this.midStep && over && (this.drops > 0 || this.slow > 0);
    this.slow = mean > 37.5 || uneven || midBusy || midPressure ? this.slow + 1 : 0;
    // Yalnız ortalamaya bakıldığında kare süreleri 16,7 ve 33,4 ms arasında
    // gidip gelirken de daha ağır çizime geçebiliyor. Bütçe aşımı tek başına
    // kaliteyi düşürmez, yalnızca çözünürlüğün erken yükselmesini önler.
    // 0,72 → 0,90 geçişi piksel sayısını %56 artırır. 25 ms'yi aşan
    // kareler %10'un üstüne çıkınca önceki hızlı ölçümlere güvenme.
    // Yük bu düzeyde sabitlenirse üç iyi ölçümle yine yükselebilir.
    const busy = this.level !== 3 && this.nearLimit * 10 > this.frames;
    const heavier = this.fast > 0 && busy && !this.wasBusy;
    // 760'a çıktıktan sonra iki ölçüm de ağırsa takılma ilkinde de
    // olabilir. Sadece 33,4 ms yuvarlamalarıyla geri dönme.
    const worsening = this.riseChecks === 1 && this.wasBusy && underLoad &&
      (this.midStep || this.level === 1) && (this.drops > 0 || this.riseStall);
    // Ara boyutun ilk ölçümünde hem takılma hem bütçe aşımı varsa
    // ağır açılıştaki gibi büyütmeden önce üç takılmasız ölçüm bekle.
    if (this.midStep && this.riseChecks === 2 && !this.waitForStable && over && this.drops > 0) {
      this.midRecovery = true;
    }
    const retry = this.midRecovery || (this.level === 2 && !this.midStep && this.waitForStable);
    const headroom = !heavier && !uneven && !over && !(retry && this.drops > 0);
    // Üç ekran yenilemesi süren tek kare bile varsa bir ölçüme güvenme.
    // Üç iyi pencereyle kademeli dönüş seçeneği açık kalır.
    // Yükseltmenin ilk ölçümü sınırdaysa bir ölçüm daha izle. Tek bir
    // uzun kareyle geri dönme, akıcı bir ölçümde denemeyi hemen bitir.
    // Geri döndüğümüz ara boyutta da dört kareden biri iki yenileme
    // sürüyor ve zaman bütçesi aşılıyorsa ikinci kez aynı boyutu seçme.
    // Sık gecikmeler iki takılmayla birlikteyse veya kısa ve uzun
    // kareler üç dilim boyunca karışıyorsa ikinci ölçümü bekleme.
    const spread = this.missPeriods === 0b111 && this.shortFrames * 4 > this.frames;
    const stillBusy = midBusy && (this.waitForStable || (frequentMiss && (this.drops >= 2 || spread)));
    // İlk ölçümde de yük varsa dört kareden birinin uzaması ikinci
    // uyarı için yeterli. Tek bir yığılmada veya sabit hızda geri dönme.
    const repeatedMid = enteringGoal || (this.midStep && this.riseChecks === 1 && this.wasBusy &&
      this.nearLimit * 4 >= this.frames && frequentMiss && spread);
    // 675 → 760 geçişinde ilk 100 ms dışındaki aşımlar üç dilime
    // yayılıyorsa ve karelerin beşte birinden fazlası 25–42 ms ise izle.
    // Sonraki ölçümde uzun kareler üçte biri, iki ölçümün ortalama
    // aşım oranı %10'u geçerse üçüncü ölçümü bekleme.
    // İki ölçümde de takılma varsa kale önünde uzun karelerin üçte
    // biri bulmasını bekleme. Takılmalar hariç beşte bir uzun kare
    // ve kameranın aynı yarıda kalması gerekir.
    const goalStalls = this.riseStall && this.drops > 0 && (this.nearLimit - this.drops) * 5 >= this.frames &&
      (this.approachingGoal(cameraX, 1500) || (Number.isFinite(cameraX) && Math.sign(this.approachX) * cameraX >= 10));
    // İki ölçüm de ayrı ayrı %10'u aştıysa ikinci ölçümde dörtte
    // birden fazla 25–42 ms aralık yeter. İlk 100 ms riseMissRate'e girmez.
    const repeatedMisses = this.riseMissRate > 0.1 && frequentMiss && (this.nearLimit - this.drops) * 4 > this.frames;
    // İlk ölçümde sekizde birden fazla aşımın ardından ikinci ölçümde gecikmeler
    // azalsa da 25–42 ms aralıkların payı %30'u geçerse yük sürüyor.
    const sustainedRise = this.busyRise && this.riseMissRate > 0.125 &&
      (this.nearLimit - this.drops) * 10 > this.frames * 3;
    const mixedRise = earlyField || (mixedLoad && spread && over &&
      (this.nearLimit * 3 > this.frames || goalStalls || repeatedMisses || sustainedRise));
    this.riseStall = this.level === 1 && this.riseChecks === 2 && underLoad && this.drops > 0 &&
      (!testingRise || this.lastDropStart >= 100);
    this.riseMissRate = testingRise && spread && (this.nearLimit - this.drops) * 5 > this.frames
      ? this.riseMisses / this.frames : 0;
    // Süzmeyi geri açtığımız ilk ölçümde, üç dilime de yayılan yükle
    // birlikte gerçek bir takılma varsa son akıcı ara boyuta dön.
    const detailBusy = this.detailTrial && underLoad && frequentMiss && spread && this.drops > 0;
    // Kale önüne yaklaşırken yeni boyutta üç dilimde de yük sürüyorsa
    // ilk 100 ms sonrasında da bir takılma ara. Sonraki karar 1,5 sn
    // sonra verileceğinden bu süre içinde kaleye varacak hücumu da kapsa.
    // Kamera zaten kale önündeyse yaklaşma hesabı geçersiz. Son
    // dilimde yeni bir takılma ve aynı kalede en az yarım saniye ara.
    const risePressure = spread && this.riseMisses * 10 > this.frames;
    const approachBusy = testingRise && this.canStep && underLoad && risePressure && this.lastDropStart >= 100 &&
      (this.approachingGoal(cameraX, 1500) || (this.goalRunMs >= 500 && this.lastDropStart >= 1000));
    // 608 → 760 geçişinde son iki yoğun dilim yeter. 675'ten çıkarken
    // üç yoğun dilim ve ilk ile son aşım arasında bir saniye ara.
    // Süzme de arttıysa tampon geçişinden sonra gerçek takılma,
    // hafif kaldıysa ölçümün tamamında en az %15 aşım gerekir.
    const midRiseLoad = this.combinedRise ? this.lastDropStart >= 100 :
      testingRise && this.riseMisses * 20 >= this.frames * 3;
    const busyTrial = risePressure && (directRise ? this.busySlices >= 2 :
      midRiseLoad && this.canStep && this.busySlices === 3 && this.lastMissStart - this.firstMissEnd >= 1000);
    this.detailTrial = this.combinedRise = false;
    const rollback = this.riseChecks > 0 &&
      (uneven || saturated || failedTrial || stillBusy || repeatedMid || mixedRise || worsening || detailBusy || approachBusy || busyTrial);
    // Santradan sonra 16,7 ve 33,4 ms aralıkları ortalamayı 25 ms altında
    // tutabilir. İki tam ölçümde de sık bütçe aşımıyla birlikte takılma
    // veya belirgin hız farkı ara boyutu denemek için yeterli. Sabit
    // 30 FPS'teki yuvarlama farklarını ve tek ağır ölçümü dışarıda tut.
    // Ara boyuttan sonra süzme hâlâ hafifse ikinci ölçümdeki yükü
    // kaybetme. İlk ölçümü atla, boyut değişiminin maliyetini sayma.
    // Önceki tam ölçümde hem takılma hem üç dilime yayılan sık aşım
    // varsa ikinci ölçümde %5 sınırını kullan. Yeni aşımlar da üç
    // dilime yayılmalı ve ilkinden sonuncusuna en az bir saniye kalmalı.
    const lingeringLoad = this.holdDetail && !this.riseChecks && this.fieldStall && this.fieldPressure &&
      spread && this.lastMissStart - this.firstMissEnd >= 1000;
    const fieldStall = this.level === 1 && this.canStep &&
      (!this.riseChecks || (this.holdDetail && this.riseChecks === 1)) &&
      (frequentMiss || lingeringLoad) && underLoad && this.nearLimit * 10 <= this.frames * 9 &&
      (this.drops > 0 || this.shortFrames * 4 > this.frames);
    // Tekrar ve santra yükseliş denemesini sıfırlar. Sonraki tam ölçümde
    // üç dilime yayılan sık gecikmeler ve yoğun takılma birlikteyse bir
    // kademe in. Tek bir gecikme kümesi için ikinci ölçümü bekle.
    // Hafif süzmede uzun kareler azınlıkta kalsa da ayrı takılmalar
    // ortalamayı bozabilir. Arayı ölçerken iki takılmanın süresini çıkar.
    const spacedStalls = this.holdDetail && mean > 25 && this.lastDropStart - this.firstDropEnd >= 500;
    const sustained = !this.riseChecks && uneven && frequentMiss && spread && (saturated || spacedStalls);
    // 760'ta ilk ölçüm %10'u aşmasa da üç dilimde de gecikme ve
    // en az bir takılma varsa hatırla. İkinci ölçümde hem sık aşım
    // hem de iki takılma ara. Boyut değişiminin maliyetini sayma.
    const fieldPressure = this.holdDetail && !this.riseChecks && underLoad && spread && this.drops > 0;
    const repeatedField = this.fieldPressure && fieldPressure && this.drops >= 2;
    this.fieldPressure = fieldPressure;
    const goalSide = Number.isFinite(this.approachX) && Math.abs(this.approachX) >= 10 &&
      Number.isFinite(cameraX) && Math.sign(this.approachX) * cameraX >= 10 ? Math.sign(cameraX) : 0;
    // 675 → 760 denemesinin iki ölçümü de yoğunsa kaleyi bir ölçüm hatırla.
    // Aynı kalede yaygın aşım ve aralarında en az 400 ms olan takılmalar
    // birlikte görülmeli. Bitişik iki gecikme tek başına yeterli değil.
    const stalledFinish = goalSide && this.fieldGoalSide === goalSide && fieldPressure &&
      this.drops >= 2 && this.lastDropStart - this.firstDropEnd >= 400 &&
      this.nearLimit * 3 > this.frames && this.overBudget * 20 >= this.frames * 3;
    // Erken karar için ilk ölçümde takılmalar hariç dörtte birden
    // fazla uzun kare ara. Tampon değişimi bu oranı yükseltmesin.
    this.busyRise = this.riseMissRate > 0.05 && (this.nearLimit - this.drops) * 4 > this.frames;
    this.fieldGoalSide = this.busyRise || (this.riseChecks === 1 && this.holdDetail && this.wasBusy && underLoad)
      ? goalSide : 0;
    this.wasBusy = busy;
    // Kale önüne girerken ilk dilim daha hafif olabilir. Son iki dilimde
    // uzun kareler baskınsa, aynı kalede ve en az %20 aşımda bekleme.
    const crowdedFinish = goalSide && this.busySlices === 2 && saturated && this.overBudget * 5 >= this.frames;
    const persistentLoad = this.holdDetail && (sustained || stalledFinish ||
      (!this.riseChecks && (this.busySlices === 3 || crowdedFinish) && this.drops > 0 && spread));
    const returnToMid = (this.fieldStall || persistentLoad || repeatedField) && fieldStall && this.slow < 2 && mean <= 37.5;
    // Ara boyutta ilk ölçümde uzun kareler dörtte birin hemen altında
    // kalabilir. Altı yarım saniyeye de yayılan aşım, ikinci ölçümde
    // sık gecikme ve gerçek takılmayla ağırlaşırsa bir ölçüm daha bekleme.
    const midOverBudget = this.midStep && this.riseChecks < 2 && busy && over && spread;
    const growingMidLoad = this.midOverBudget && midOverBudget && frequentMiss &&
      this.nearLimit * 3 > this.frames && this.drops > 0;
    this.midOverBudget = midOverBudget;
    // Kale önünde ara boyut denemesi bittikten sonra da üç dilime yayılan
    // sık gecikmelere hemen yanıt ver. Tek küme ve sabit 30 Hz sayılmaz.
    const goalLoad = midBusy && frequentMiss && spread && Math.abs(cameraX) >= 10;
    // Santra veya tekrar denemeyi kesince ikinci ölçümü beklemeden
    // inmek için ilk 1,5 sn boyunca her dilimde yük ara. Son dilimde
    // toparlanan sahayı veya tek takılmayı bu karara katma.
    const restartLoad = this.resumedMid && midBusy && frequentMiss && spread && !this.drops &&
      this.busySlices === 3 && this.nearLimit * 3 > this.frames;
    this.midGoalSide = this.midStep && over && busy && spread && Math.abs(cameraX) >= 10 ? Math.sign(cameraX) : 0;
    const leaveMid = midStall || recoveryGoal || goalLoad || restartLoad || (this.midStep && (sustained || growingMidLoad));
    // 0,72'de ağır yük ölçümün tamamına yayılıyorsa 1,5 sn daha bekleme.
    // İlk ve son takılmanın kendi sürelerini aralığa katma. Sabit düşük
    // FPS ile karıştırmamak için en az %10 hızlı kare de arıyoruz.
    const sustainedDrops = this.level === 2 && !this.midStep && mean > 27 &&
      this.nearLimit * 2 > this.frames && this.nearLimit * 10 <= this.frames * 9 &&
      this.drops >= 5 && this.drops * 10 >= this.frames &&
      this.lastDropStart - this.firstDropEnd >= 750;
    // Ağır takılma eşiğine ulaşmadan da kale önünde yük sürebilir.
    // İki tam ölçümün altı diliminde de aşım ve her ölçümde gerçek
    // takılma ara. İkinci ölçümde tek takılma çözünürlüğü düşürmesin.
    const lowPressure = this.level === 2 && !this.midStep && this.waitForStable && this.canReduceLow &&
      underLoad && frequentMiss && spread && this.drops > 0;
    const repeatedLow = lowGoalStall || (this.lowPressure && lowPressure && this.drops >= 2);
    this.lowPressure = lowPressure;
    // İlk ölçümün başı ve sonu ağırsa kale yönünü bir ölçüm sakla.
    this.lowGoalSide = testingLow && this.canReduceLow && this.goalRunMs === this.elapsed &&
      over && this.nearLimit * 5 > this.frames && this.drops > 0 && (this.missPeriods & 0b101) === 0b101
      ? this.windowGoalSide : 0;
    this.riseChecks = headroom ? 0 : Math.max(0, this.riseChecks - 1);
    // 760 pikselde yük bir ölçüm boyunca ağırsa 928 için ikinci
    // iyi ölçümü bekle. Tek hızlı aralık boyutun gidip gelmesine yetmesin.
    const quickRise = !this.fieldStall && !busy && mean <= 20 && this.drops === 0 && !this.waitForStable && !this.midRecovery;
    this.fieldStall = fieldStall;
    // Ara boyutta kısa ve uzun kareler karışırken aşım en az iki ayrı
    // yarım saniyeye yayıldıysa bu ölçümde yükseltme. Tek bir kümeyi
    // veya sabit 30 Hz'yi yük sayma. İyi ölçümleri toparlanma için sakla.
    const deferRise = this.midStep && busy && this.shortFrames * 4 > this.frames &&
      (this.missPeriods & (this.missPeriods - 1)) !== 0;
    this.fast = mean < 25 && headroom ? Math.min(3, this.fast + 1) : 0;
    // Son ölçüm temiz olsa da önceki iki ölçümde birden fazla uzun kare
    // varsa ara boyutu dene. Yeni seriye eski gecikmeleri taşıma.
    this.riseNearLimit = !this.midStep && this.fast > 1 ? this.riseNearLimit + this.nearLimit : this.nearLimit;
    const nextMid = !this.midStep && this.level === 2 && this.canStep && this.waitForStable &&
      (this.nearLimit > 0 || this.riseNearLimit >= 2 || this.midDeferred);
    // Tek karelik sapmayı sahadan yeni bir giriş sayma.
    const atGoal = this.windowGoalSide !== null && this.goalRunMs > 0 &&
      (this.goalRunMs === this.elapsed || this.infieldFrames >= 2);
    // Kaleye yaklaşırken ve kale önünde aynı erteleme hakkını kullan.
    // Sonraki ölçüm de iyiyse kamera orada kalsa bile ara boyutu dene.
    this.midDeferred = nextMid && this.fast >= 3 && !this.midDeferred &&
      (atGoal || this.approachingGoal(cameraX));
    if (this.level < 3 && (returnToMid || leaveMid || rollback || sustainedDrops || repeatedLow || mean > (this.level < 2 ? 42 : 50) || this.slow >= 2)) {
      this.fieldStall = this.fieldPressure = false;
      this.fieldGoalSide = 0;
      this.lowPressure = false;
      this.lowGoalSide = 0;
      this.waitForStable = returnToMid || rollback || this.midStep;
      this.holdDetail = false;
      if (!this.midStep) this.level++;
      // Son akıcı boyut ara kademeyse onu koru. Ağır takılmada veya
      // kısa kenar artık izin vermiyorsa doğrudan alt kademeye in.
      this.midStep = returnToMid || (rollback && !this.midStep && this.fromMid && this.canStep && !uneven && mean <= 37.5);
      this.riseChecks = this.midStep ? 2 : 0;
      this.slow = this.fast = 0;
    } else if (this.level > 0 && headroom && !deferRise && !this.midDeferred && (quickRise || this.fast >= 3)) {
      // Ağır açılış veya geri dönüşte %56 daha fazla piksele tek adımda
      // geçme. Ara boyutta 2. kademenin doku ve model ayarları korunur.
      // Temiz ölçümde ya da ekran sınırı ara boyutu zaten eliyorsa bekleme.
      if (this.holdDetail) {
        // Yeni boyut akıcıysa önce saha dokularının süzmesini geri aç.
        // Bir sonraki boyuta aynı karede geçme.
        this.holdDetail = false;
        this.detailTrial = true;
      } else {
        this.fromMid = this.midStep;
        this.holdDetail = this.fromMid && this.nearLimit > 0;
        // Ara ölçüm tamamen hızlıysa boyut ve süzme birlikte artar.
        this.combinedRise = this.fromMid && !this.holdDetail;
        this.midStep = nextMid;
        if (!this.midStep) this.level--;
      }
      this.riseChecks = 2;
      this.waitForStable = false;
      this.fast = 0;
    }
    if (!this.midStep) {
      this.midRecovery = this.midOverBudget = false;
      this.midGoalSide = 0;
    }
    this.resetWindow();
  }
  // Yakın çekimlerde sürekli düşüş varsa yalnız o golün kalanında bir alt
  // çözünürlüğü kullan. Tekrarın yükü canlı maç kademesine yazılmaz.
  goalSample(ms, goal) {
    if (!goal || this.level !== 2) {
      this.goalFrames = this.goalDrops = 0;
      this.goalSlow = false;
      return;
    }
    if (this.goalSlow || !(ms > 0 && ms <= 250)) return;
    if (ms > 42) this.goalDrops++;
    if (++this.goalFrames === 16) {
      this.goalSlow = this.goalDrops >= 5;
      this.goalFrames = this.goalDrops = 0;
    }
  }
  fit(dpr, w, h, goal = false) {
    const floor = 240 / Math.min(w, h);
    this.canStep = floor < 0.8 && dpr > 0.8;
    this.canReduceLow = Math.max(floor, 0.61) < Math.min(dpr, 0.72);
    if (!this.canStep) {
      this.midStep = this.midRecovery = this.midOverBudget = this.midDeferred = false;
      this.midGoalSide = 0;
      this.holdDetail = this.detailTrial = this.combinedRise = this.fieldStall = this.fieldPressure = false;
      this.fieldGoalSide = 0;
    }
    if (!this.level) return dpr;
    // Gol kamerası ölçümü canlı oyundaki denemeden bağımsızdır.
    const level = goal && this.goalSlow && this.level === 2 ? 3 : this.level;
    const cap = level === 1 ? 0.9 : level === 2 ? (this.midStep && !goal ? 0.8 : 0.72) : 0.61;
    return Math.min(dpr, Math.max(cap, floor));
  }
}

const LINK_TIMEOUT = 1200;
// Son istekten bir yanıt süresi sonra elle yenilemeyi aç.
const SYNC_DELAYS = [LINK_TIMEOUT, 2 * LINK_TIMEOUT, 4 * LINK_TIMEOUT, LINK_TIMEOUT];
const REPLAY_RATE = 0.6;
const KICKS = { shot: 1, pass: 0.45, lob: 0.7, clear: 0.8, parry: 0, catch: 0 };
// İlk getContext çağrısı tuvalin örnekleme biçimini belirler. Küçük
// dokunmatik ekranda sahayı doğrudan çiz, son kopyayı ve MSAA'yı atla.
// Bağlam açılamazsa makeGL kendi uyumluluk seçeneklerini deneyecek.
function preparePitchCanvas(canvas, viewport) {
  const shortSide = Math.min(viewport.innerWidth, viewport.innerHeight);
  if (!(viewport.navigator?.maxTouchPoints > 0 && shortSide > 0 && shortSide <= 540 &&
        viewport.devicePixelRatio > 0 && viewport.devicePixelRatio <= 1)) return false;
  try {
    const gl = canvas.getContext('webgl', {
      antialias: false, alpha: false, depth: true, stencil: true,
      premultipliedAlpha: false, preserveDrawingBuffer: false, powerPreference: 'high-performance'
    });
    return gl?.getContextAttributes()?.antialias === false;
  } catch { return false; }
}

class Game {
  constructor(ctx) {
    injectStyle();
    injectHS();
    this.ctx = ctx;
    this.brand = brandInfo(ctx);
    this.dead = false;
    this.view = null;
    this.time = 0;
    this.off = ctx.serverNow() - Date.now();
    this.rttMin = 1e9;
    this.snaps = [];
    this.ents = [];
    this.rKey = '';
    this.meI = -1;
    this.myTeam = 0;
    this.me = { x: 0, z: 0, vx: 0, vz: 0, f: 0, slide: null, trip: 0, noTouch: 0, slideCd: 0, kickAt: -1e9, kickPw: 0, ctl: 0, wind: null, stam: 1, spr: false };
    this.seg = null;
    this.trk = new HS.Track();
    this.contactTrack = new HS.Track();
    this.ptrk = new HS.Track();
    this.ntrk = new HS.Track();
    this.pred = null;
    this.kp = [null, null];
    this.ball = { x: 0, y: BR, z: 0, vx: 0, vy: 0, vz: 0, ox: 0, oy: 0, oz: 0, key: '', R: [1, 0, 0, 0, 1, 0, 0, 0, 1], spin: 0, trail: [] };
    this.B6 = [0, 0, 0, 0, 0, 0];
    this.evSeen = -1;
    this.contactEvents = [];
    this.parts = [];
    this.flashes = [];
    this.netHits = [null, null];
    this.shake = 0;
    this.cam = { tx: 0, tz: 0, ex: 0, ey: 14, ez: 20, lx: 0, ly: 0, lz: 0, d: 17, side: 1, init: false };
    this.fov = 0.72;
    this.scale = 1;
    this.frameAvg = 16;
    this.perf = new FrameStats();
    this.pitchDensity = new PitchDensity();
    this.panelKey = '';
    this.sendT = 0;
    this.stalled = false;
    this.lastStateAt = 0;
    this.lastBeep = 99;
    this.snd = new HSnd();
    this.mats = { a: M.make(), b: M.make(), c: M.make(), V: M.make(), P: M.make(), VP: M.make() };
    this.keys = new Set();
    this.joy = null;
    this.charge = null;
    this.passHold = null;
    this.passTgt = -1;
    this.ptAt = -1e9;
    this.claimAt = -1e9; this.claimSeg = -1;
    this.lastCall = -1e9;
    this.buildDom();
    try { this.snd.crowd(true); } catch { /* yok say */ }
    this.emo = new EmoteUI(this.el.wrap, (e) => { const c = this.ctx; try { c.sendQuiet ? c.sendQuiet('emote', { e }) : c.send('emote', { e }); } catch { /* yok say */ } }, () => this.snd && this.snd.fx('emote'));
    this.X = null;
    this.directPitch = preparePitchCanvas(this.el.cv, window);
    try { this.X = makeGL(this.el.cv); } catch (e) { console.warn('[halisaha] WebGL açılamadı', e); this.X = null; }
    if (this.X) {
      try { this.res = new Res(this.X, this.brand); this.initGL(); } catch (e) {
        console.warn('[halisaha] kaynak', e);
        this.X = null;
        const cv = document.createElement('canvas');
        this.el.cv.replaceWith(cv);
        this.el.cv = cv;
      }
    }
    if (this.X) {
      this.pA = new Float32Array(900 * 126);
      this.pB = new Float32Array(900 * 126);
      this.onLost = e => {
        e.preventDefault();
        this.lost = true;
        this.syncInterruption();
      };
      this.el.cv.addEventListener('webglcontextlost', this.onLost);
      this.el.cv.addEventListener('webglcontextrestored', this.onRestore = () => this.restore(), false);
    } else this.g2 = ctx2d(this.el);
    this.watchViewport();
    this.bindInput();
    this.lastT = performance.now();
    this.frameB = (t) => this.frame(t);
    this.raf = requestAnimationFrame(this.frameB);
  }
  srvNow() { return Date.now() + this.off; }

  /* ---------- DOM ---------- */
  buildDom() {
    const w = document.createElement('div');
    w.id = 'ky';
    w.className = 'hs';
    w.innerHTML = `
      <canvas aria-label="Halı Saha 3D sahnesi"></canvas>
      <div class="lt2" aria-hidden="true"></div>
      <div class="ball-focus" aria-hidden="true"></div>
      <div class="lbls"></div><div class="fx"></div><div class="vig"></div>
      <div class="hud"><div class="r1"><div class="sp"></div>
        <button class="ib tune-live" aria-label="Kontroller">⚙</button>
        <button class="ib mu ${sfx.isMusicOn() ? '' : 'opacity-50'}" data-act="music" aria-label="Müziği aç/kapat">🎵</button>
        <button class="ib so" data-act="sound" aria-label="Efektleri aç/kapat">${sfx.isMuted() ? '🔇' : '🔊'}</button>
        <button class="ib ex" aria-label="Oyunlara dön" style="display:none">✕</button></div></div>
      <div class="sb" style="visibility:hidden"><div class="tn t0"><span>KIR</span></div><div class="sc s0">0</div><div class="clk">0:00</div><div class="sc s1">0</div><div class="tn t1"><span>MAV</span></div></div>
      <div class="feed" role="status" aria-live="polite">
        <button type="button" class="hs-take" hidden>Bot oynuyor <b>Devral</b></button>
        <div class="headline"></div><div class="ptag">PAS GELİYOR</div>
        <div class="event-text"></div><div class="tip2"></div>
      </div>
      <div class="edge"><i>➜</i>SEN</div>
      <canvas class="radar" width="264" height="168"></canvas>
      <div class="ctlL"><div class="joy"><i></i></div></div>
      <div class="joyh">SÜRÜKLE<br>KOŞ</div>
      <div class="btns">
        <button class="ab u dim" aria-label="Ara pas"><i class="tap-light" aria-hidden="true"></i><span>${hsIcon("thru")}</span>ARA PAS</button>
        <button class="ab t dim" aria-label="Çalım"><i class="tap-light" aria-hidden="true"></i><span>${hsIcon("sk")}</span>ÇALIM</button>
        <button class="ab s dim" aria-label="Pas"><i class="tap-light" aria-hidden="true"></i><svg viewBox="0 0 100 100"><circle class="pw" cx="50" cy="50" r="46" stroke-dasharray="0 290"/></svg><span>${hsIcon("pass")}</span>PAS</button>
        <button class="ab p" aria-label="Şut"><i class="tap-light" aria-hidden="true"></i><svg viewBox="0 0 100 100"><circle class="tr" cx="50" cy="50" r="46"/><circle class="zn" cx="50" cy="50" r="46"/><circle class="pw" cx="50" cy="50" r="46"/></svg><span>${hsIcon("shot")}</span>ŞUT</button>
      </div>
      <div class="gfx"></div>
      <div class="gmsg"></div>
      <div class="intro"></div>
      <div class="rpb"><i></i><span>TEKRAR</span><b></b>
        <button type="button" aria-label="Tekrarı geç">Geç ▸▸</button></div>
      <button type="button" class="skip-goal" aria-label="Gol sevincini ve tekrarı geç" hidden>Geç ▸▸</button>
      <div class="next-ko"></div>
      <div class="hs-link" hidden>
        <span role="status">Bağlantı bekleniyor…</span>
        <button type="button" hidden>Tekrar dene</button>
      </div>
      <div class="drill" hidden>
        <button data-train="exit">Maça dön</button>
        <div role="status" aria-live="polite"><strong></strong><span></span></div>
        <button data-train="retry">Tekrar</button><button data-train="next">Sonraki</button>
      </div>
      <div class="panel"></div>
      <dialog class="hs-controls" aria-label="Halı Saha ayarları">
        <header>Halı Saha ayarları<button type="button">Tamam</button></header>
        <div class="gear" hidden>
          <div class="kit-sample" aria-hidden="true"><strong></strong><i></i></div>
          <div>
            <label>Forma<select name="pattern"><option value="0">Takım</option><option value="1">Çubuklu</option><option value="2">Enine</option><option value="3">Çapraz</option></select></label>
            <label>Krampon<select name="boot">${['Otomatik','Siyah','Beyaz','Limon','Turuncu','Mavi','Mercan','Gümüş'].map((n, i) => `<option value="${i}">${n}</option>`).join('')}</select></label>
          </div>
        </div>
        <label>Görüntü<select name="quality"><option value="auto">Otomatik</option><option value="eco">Pil tasarrufu</option></select></label>
        <label>Hareket kolu<select name="hand"><option value="right">Solda</option><option value="left">Sağda (solak)</option></select></label>
        <label>Hassasiyet<select name="sensitivity"><option value="0.8">Düşük</option><option value="1" selected>Normal</option><option value="1.25">Yüksek</option></select></label>
        <label>Tuş boyutu<select name="size"><option value="0.88">Küçük</option><option value="1" selected>Normal</option><option value="1.14">Büyük</option></select></label>
        <details class="hs-perf">
          <summary>Akıcılık ölçümü</summary>
          <output></output>
          <div><p>Top oyundayken ölçülür. Ekranın yenilenme süresi hariçtir. Veriler bu oturumda cihazında kalır.</p>
          <button type="button">Sıfırla</button></div>
        </details>
        <p><b>Koşu</b> Hafifçe sürükle, yürümeye başla. Sonuna kadar itince depar atarsın.</p>
        <p><b>Şut</b> Plase için dokun. Güçlü şut için yeşilde bırak. Yukarı kaydırarak aşırt, aşağı kaydırarak yerden vur. Sağa veya sola kaydırarak falso ver.</p>
        <p><b>Pas</b> Yerden pas için dokun, havadan pas için basılı tut. Yana kaydırarak sert pas, aşağı kaydırarak topuk pası, yukarı kaydırarak verkaç iste. Top gelirken Tek Pas’a dokun.</p>
        <p><b>Ara pas</b> Koşu yoluna oynamak için dokun. Yüksek yazınca bırakırsan top savunmanın üzerinden gider.</p>
        <p><b>Çalım</b> İleri iterek makas at, yana çek veya geri dön.</p>
        <p><b>Savunma</b> Baskı ile topu takip et. Markajı basılı tutarak topsuz rakibi savun. Müdahale ile topa yaklaş veya Kay ile hamle yap.</p>
      </dialog>`;
    document.body.appendChild(w);
    const q = (s) => w.querySelector(s);
    this.el = {
      link: q('.hs-link'), linkText: q('.hs-link span'), retry: q('.hs-link button'),
      take: q('.hs-take'), drill: q('.drill'), edge: q('.edge'), settings: q('.hs-controls'), passRing: q('.s .pw'),
      wrap: w, cv: q('canvas'), focus: q('.ball-focus'), lbls: q('.lbls'), fx: q('.fx'), vig: q('.vig'), hud: q('.hud'), ex: q('.ex'), sb: q('.sb'), s0: q('.sc.s0'), s1: q('.sc.s1'), clk: q('.clk'),
      t0: q('.tn.t0'), t1: q('.tn.t1'), tip: q('.tip2'), radar: q('.radar'), ctlL: q('.ctlL'), joy: q('.joy'), knob: q('.joy i'), joyh: q('.joyh'), btns: q('.btns'),
      pb: q('.ab.p'), sbt: q('.ab.s'), tbt: q('.ab.t'), ubt: q('.ab.u'), gfx: q('.gfx'), pw: q('.ab.p .pw'), zn: q('.ab.p .zn'), ptag: q('.ptag'), gmsg: q('.gmsg'), intro: q('.intro'), lt2: q('.lt2'), msg: q('.headline'), replayName: q('.rpb b'), progress: q('.rpb i'), nextKO: q('.next-ko'), toastk: q('.event-text'), panel: q('.panel'),
    };
    // şut halkası: yeşil bölge %55–%88
    const CIRC = 2 * Math.PI * 46;
    this.CIRC = CIRC;
    this.el.zn.setAttribute('stroke-dasharray', `${CIRC * 0.33} ${CIRC}`);
    this.el.zn.setAttribute('stroke-dashoffset', `${-CIRC * 0.55}`);
    this.el.pw.setAttribute('stroke-dasharray', `0 ${CIRC}`);
    this.el.zn.style.display = 'none';
    this.rctx = this.el.radar.getContext('2d');
    this.prevOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    this.el.skipGoal = q('.skip-goal');
    this.el.skipGoal.addEventListener('click', () => this.skipReplay());
    this.el.replaySkip = q('.rpb button');
    this.el.replaySkip.addEventListener('click', () => { if (this.rpOn) this.skipReplay(); });
    let armT = 0;
    // Site ses düğmesinin mevcut işleyicisi tamamlandıktan sonra yerel kanalı eşle.
    q('.so').addEventListener('click', () => setTimeout(() => { if (!this.dead) this.snd.syncMute(); }, 0));
    this.el.ex.addEventListener('click', () => {
      const b = this.el.ex;
      if (b.dataset.act) return;
      b.classList.add('arm');
      b.textContent = 'Çık?';
      setTimeout(() => { if (!this.dead) b.dataset.act = 'exit-game'; }, 0);
      clearTimeout(armT);
      armT = setTimeout(() => { if (this.dead) return; delete b.dataset.act; b.classList.remove('arm'); b.textContent = '✕'; }, 2600);
    });
    const settings = this.el.settings;
    const selects = [...settings.querySelectorAll('select')];
    const apply = () => {
      const prefs = Object.fromEntries(selects.map(el => [el.name, el.value]));
      this.look = (Number(prefs.pattern) << 3) | Number(prefs.boot);
      this.eco = prefs.quality === 'eco';
      this.padScale = Number(prefs.size);
      this.lefty = prefs.hand === 'left';
      this.sensitivity = Number(prefs.sensitivity);
      w.classList.toggle('lefty', this.lefty);
      w.style.setProperty('--pad', prefs.size);
      return prefs;
    };
    try {
      const prefs = JSON.parse(localStorage.getItem(HS_PREFS) || '{}');
      for (const el of selects) if ([...el.options].some(o => o.value === prefs[el.name])) el.value = prefs[el.name];
    } catch { /* gizli sekmede varsayılanlar */ }
    apply();
    const gear = settings.querySelector('.gear');
    this.previewLook = () => {
      const e = this.ents[this.meI];
      gear.hidden = !(this.view?.phase === 'ready' && this.view.opt?.target != null && e && !e.bot);
      if (gear.hidden) return;
      const team = TEAM[e.team], shirt = gear.querySelector('strong'), boot = gear.querySelector('i');
      const pattern = this.look >> 3;
      const angle = [e.team ? 90 : 0, 90, 0, 135][pattern], width = pattern === 3 ? 30 : pattern ? 7 : 2;
      shirt.textContent = e.num;
      shirt.style.background = `repeating-linear-gradient(${angle}deg, ${team.hex} 0 ${width}px, ${team.dark} ${width}px ${width * 2}px)`;
      const [base, stripe, sole] = bootsOf(this.look, e.c, e.num);
      boot.style.background = `linear-gradient(115deg, ${base} 32%, ${stripe} 32% 42%, ${base} 42%)`;
      boot.style.borderColor = sole;
    };
    settings.addEventListener('change', () => {
      const oldLook = this.look;
      const prefs = apply();
      this.previewLook();
      if (!gear.hidden && this.look !== oldLook) this.sendQ('look', { code: this.look });
      try { localStorage.setItem(HS_PREFS, JSON.stringify(prefs)); } catch { /* yalnız bu maç */ }
    });
    const perf = q('.hs-perf');
    const showPerf = () => {
      const r = this.perf.summary();
      const num = n => n.toFixed(1).replace('.', ',');
      const line = perf.querySelector('output');
      if (r) {
        const p95 = Number.isFinite(r.p95) ? num(r.p95) : '>250';
        const touches = this.perf.touchCount;
        const average = total => num(total / touches) + ' ms';
        const latency = touches
          ? average(this.perf.touchTotal) + ' (' + touches + ' dokunuş)' +
            '\nGiriş → oyun ' + average(this.perf.deliveryTotal) +
            ' · Oyun → çizim ' + average(this.perf.touchTotal - this.perf.deliveryTotal) +
            '\nEn uzun dokunuş gecikmesi ' + num(this.perf.maxTouch) + ' ms'
          : '—';
        const { firstPeriod: first, lastPeriod: last } = this.perf;
        const period = p => matchTime(p.start) + '–' + matchTime(p.end) + ' ' + num(p.fps) + ' FPS';
        const trend = first && first !== last ? '\n' + period(first) + ' · ' + period(last) : '';
        const rate = this.perf.rateText(r.pct);
        const goal = this.perf.goalText();
        line.textContent = matchTime(r.seconds) + ' · ' + num(r.fps) +
          ' FPS · P95 ' + p95 + ' ms\n33,3 ms içinde ' + rate + '\n' + this.perf.targetText() +
          (goal ? '\n' + goal : '') + trend + '\nDokunma → çizim komutu ort. ' + latency;
      } else line.textContent = 'Ölçüm maçta top oyuna girince başlar.';
      perf.querySelector('button').disabled = !r;
    };
    perf.querySelector('button').addEventListener('click', () => {
      this.perf.reset();
      showPerf();
    });
    const revealPerf = () => {
      if (settings.open && perf.open) settings.scrollTop = perf.offsetTop - settings.querySelector('header').offsetHeight;
    };
    perf.addEventListener('toggle', revealPerf);
    const openSettings = (showStats = false) => {
      this.onBlur();
      this.previewLook();
      showPerf();
      settings.showModal();
      perf.open = showStats;
      settings.scrollTop = 0;
      if (showStats) revealPerf();
    };
    q('.tune-live').addEventListener('click', () => openSettings());
    settings.querySelector('button').addEventListener('click', () => settings.close());
    this.el.drill.addEventListener('click', e => {
      const action = e.target.closest('[data-train]')?.dataset.train, d = this.view?.drill;
      if (!d || !action) return;
      const next = { pass: 'curl', curl: 'defend', defend: 'pass' };
      this.send('train', { kind: action === 'retry' ? d.kind : action === 'next' ? next[d.kind] : 'exit' });
    });
    this.el.panel.addEventListener('click', (e) => {
      if (e.target.closest('[data-train="pass"]')) this.send('train', { kind: 'pass' });
      if (e.target.closest('[data-hs="controls"]')) openSettings();
      if (e.target.closest('[data-hs="performance"]')) openSettings(true);
    });
  }
  send(action, payload = {}) { try { this.ctx.send(action, payload); } catch { /* yok say */ } }
  sendQ(action, payload = {}) {
    const v = this.view;
    if (v?.phase === 'play' && action !== 'sync') {
      if (this.stalled || this.lost || document.hidden) return;
      // Sunucu, bağlantı kuyruğunda kalan eski hamleyi maç ve kadro bilgisiyle ayırır.
      if (v.srv != null && v.rs != null) payload = { ...payload, seen: v.srv, rs: v.rs, rv: v.rv };
      if (v.drill) payload.drill = v.rs;
    }
    try { if (this.ctx.sendQuiet) this.ctx.sendQuiet(action, payload); else this.ctx.send(action, payload); } catch { /* yok say */ }
  }

  /* ---------- giriş ---------- */
  watchViewport() {
    // Kapsayıcı, tam ekran ve tarayıcı çubuğu dışında da boyut değiştirebilir.
    // Art arda gelen değişiklikleri ilk çizimde bir kez ölç.
    if (!window.ResizeObserver) return;
    this.sizeDirty = true;
    this.sizeObserver = new window.ResizeObserver(() => { this.sizeDirty = true; });
    this.sizeObserver.observe(this.el.wrap);
  }
  bindInput() {
    this.inputSince = performance.now();
    const w = this.el.wrap, pb = this.el.pb, sb = this.el.sbt;
    this.el.take.addEventListener('click', () => this.takeControl());
    this.onRetry = e => this.retrySync(performance.now(), e.type === 'online');
    this.el.retry.addEventListener('click', this.onRetry);
    window.addEventListener('online', this.onRetry);
    // Her tuş yalnız kendi parmağını dinler. İptal edilen bir dokunuş vuruş üretmez.
    const active = new Map();
    this.buttonSince = new Map();
    // Yakalama desteklenmezse parmak düğmeden sahaya kayabilir.
    // Aynı parmağın kalan hareketlerini oyun alanından takip et.
    const uncaptured = new Map();
    // Hızlı dokunuş iki çizim arasında bitebilir. Yalnızca ışığı sürdür,
    // basılı durumunu veya vuruş zamanını uzatma.
    const flashes = new Map();
    const stopFlash = btn => {
      flashes.get(btn)?.cancel();
      flashes.delete(btn);
    };
    // Simge yenilenince uyarı da onunla silinir. Eylem adı ve güç halkası açık kalır.
    const showRetry = btn => {
      const icon = btn.querySelector?.('span');
      if (!icon?.animate || icon.querySelector('.tap-retry')) return;
      stopFlash(btn);
      const hint = document.createElement('i');
      hint.className = 'tap-retry';
      hint.setAttribute('aria-hidden', 'true');
      hint.textContent = 'TEKRAR';
      icon.append(hint);
      const flash = hint.animate([{ opacity: 1 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }],
        { duration: 650, id: 'hs-retry' });
      flashes.set(btn, flash);
      flash.onfinish = flash.oncancel = () => {
        hint.remove();
        if (flashes.get(btn) === flash) flashes.delete(btn);
      };
    };
    const bind = (btn, start, release, cancel, move) => {
      const light = btn.querySelector?.('.tap-light');
      btn.addEventListener('pointerdown', e => {
        e.preventDefault();
        e.stopPropagation();
        // Önce eski ekrandaki parmakları bırak. Yeni basış aynı tuşta olabilir.
        this.syncInputSize();
        if (active.has(btn) || !this.canAct() || this.rpOn) return;
        // Son çizilen simge ile sunucudan gelen yeni sahiplik çelişirse başka eylem başlatma.
        // Dokunuş kuyruktayken hem sahiplik hem simge değişmiş olabilir.
        if (e.isTrusted && e.pointerType === 'touch' && e.timeStamp > 0 &&
            e.timeStamp < this.buttonSince.get(btn)) {
          if (this.buttonMatches(btn)) showRetry(btn);
          return;
        }
        if (!this.buttonMatches(btn)) return;
        this.takeControl();
        this.perf.touch(e);
        active.set(btn, { id: e.pointerId, height: window.innerHeight });
        btn.classList.add('on');
        stopFlash(btn);
        if (e.pointerType === 'touch' && light?.animate) {
          const flash = light.animate([
            { opacity: 1 },
            { opacity: 1, offset: 0.45 },
            { opacity: 0 }
          ], { id: 'hs-tap', duration: 130 });
          flashes.set(btn, flash);
        }
        try {
          btn.setPointerCapture(e.pointerId);
          if (btn.hasPointerCapture?.(e.pointerId) === false) uncaptured.set(e.pointerId, fallback);
        } catch { uncaptured.set(e.pointerId, fallback); }
        start(e);
      });
      if (move) btn.addEventListener('pointermove', move);
      const finish = e => {
        if (active.get(btn)?.id !== e.pointerId) return;
        if (e.type === 'pointerup' && !this.syncInputSize()) return;
        // Hızlı kaydırmada bazı tarayıcılar ara hareketi iletmeden parmağı kaldırır.
        if (e.type === 'pointerup') move?.(e);
        active.delete(btn);
        uncaptured.delete(e.pointerId);
        btn.classList.remove('on');
        if (e.type === 'pointerup') release?.(e);
        else { stopFlash(btn); cancel?.(); }
      };
      const fallback = { move, finish };
      for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) btn.addEventListener(type, finish);
    };
    // Ara noktaları aynı parmak ve zaman sırasıyla işle. İlk seçimde durulabilir.
    const visitMoves = (e, since, visit, state) => {
      // Gecikmiş bir paketin son noktası da yönü geriye almamalı.
      if (e.pointerType === 'touch' && e.timeStamp > 0 && e.timeStamp < since) return;
      if (e.type === 'pointermove' && e.isTrusted && e.pointerType === 'touch' && e.getCoalescedEvents) {
        const samples = e.getCoalescedEvents();
        // Zaman damgaları yuvarlanabilir. Yalnızca son nokta asıl
        // olayla aynıysa onu aşağıda tek kez uygula.
        let count = samples.length;
        const last = samples[count - 1];
        if (last && last.timeStamp === e.timeStamp && last.clientX === e.clientX && last.clientY === e.clientY) count--;
        for (let i = 0; i < count; i++) {
          const p = samples[i];
          if (p.pointerId !== e.pointerId || !p.isTrusted || p.pointerType !== 'touch' ||
              !(p.timeStamp >= since && p.timeStamp <= e.timeStamp) ||
              !Number.isFinite(p.clientX) || !Number.isFinite(p.clientY)) continue;
          since = p.timeStamp;
          if (visit(p, state)) return;
        }
      }
      if (Number.isFinite(e.clientX) && Number.isFinite(e.clientY)) visit(e, state);
    };
    // Parmağın geri döndüğü karede bile eşiği geçtiği ilk yönü kilitle.
    const swipe = (btn, press, state, choose) => {
      const h = state();
      if (!h || h.mode || h.x == null || !this.iOwn() || active.get(btn)?.id !== press.pointerId) return;
      const since = h.lastMove ?? h.t0;
      visitMoves(press, since, p => {
        if (p.timeStamp >= since) h.lastMove = p.timeStamp;
        const dx = p.clientX - h.x, dy = p.clientY - h.y;
        if (!(Math.max(Math.abs(dx), Math.abs(dy)) >= 25)) return false;
        h.mode = choose(dx, dy);
        vibrate(8);
        return true;
      });
    };
    bind(pb, e => this.primaryDown(e), e => this.primaryUp(e), () => this.cancelShot(),
      e => swipe(pb, e, () => this.charge, (x,y) =>
      Math.abs(x) > Math.abs(y) ? (x > 0 ? 'curlR' : 'curlL') : y < 0 ? 'chip' : 'low'));
    bind(sb, e => this.secondaryDown(e), e => this.secondaryUp(e), () => { this.quickPass = null; this.cancelPass(); },
      e => swipe(sb, e, () => this.passHold, (x,y) =>
      Math.abs(x) > Math.abs(y) ? 'driven' : y < 0 ? 'wall' : 'heel'));
    bind(this.el.tbt, () => this.thirdDown());
    const unmark = () => { this.mark = null; this.thruAt = null; };
    bind(this.el.ubt, e => this.fourthDown(e), e => this.fourthUp(e), unmark);
    this.onDown = (e) => {
      if (e.target.closest('.panel.on, button, a, .em-pal, dialog')) return;
      if (this.rpOn) { this.skipReplay(); return; }
      this.syncInputSize();
      if (this.stalled || this.lost || document.hidden || this.joy || !this.playing() || this.view.drill?.result || (this.view.sub !== 'live' && !this.setP())) return;
      const area = this.el.ctlL.getBoundingClientRect();
      const x = e.clientX - area.left, y = e.clientY - area.top;
      if ((this.lefty ? area.width - x : x) > area.width * 0.55) return;
      this.perf.touch(e);
      this.takeControl();
      this.joy = { id: e.pointerId, at: e.timeStamp, height: window.innerHeight, bx: x, by: y, left: area.left, top: area.top, x: 0, y: 0 };
      this.el.joy.style.display = 'block';
      this.el.joyh.classList.add('off');
      this.el.joy.style.transform = `translate(${x}px, ${y}px)`;
      this.el.knob.style.transform = 'translate(0px, 0px)';
      this.usedJoy = true;
      try { w.setPointerCapture(e.pointerId); } catch { /* yok say */ }
    };
    // Geç gelen karede yeni yönü dokunuştan önceki adımlara uygulama.
    // 125 ms'de 480 Hz dokunma örneklerine ve bırakmaya yer ayır.
    const changes = this.joyChanges = new Float64Array(64 * 3);
    this.joyUsed = 0;
    const rememberJoy = (e, j) => {
      const t = e.timeStamp;
      let i = this.joyUsed;
      if (!e.isTrusted || e.pointerType !== 'touch' || this.keys.size ||
          !(t > 0 && t >= this.inputSince && t <= performance.now()) ||
          (i && t < changes[i - 3])) {
        this.joyUsed = 0;
        return;
      }
      // Her kayıt önceki yönün bitiş zamanını tutar. Sabit deparın
      // tekrarlanan örnekleri ilk yön değişimini tampondan atmasın.
      if (i && changes[i - 2] === j.x && changes[i - 1] === j.y) {
        changes[i - 3] = t;
        return;
      }
      if (i === changes.length) { changes.copyWithin(0, 3); i -= 3; }
      changes[i] = t;
      changes[i + 1] = j.x; changes[i + 2] = j.y;
      this.joyUsed = i + 3;
    };
    const moveJoy = (e, j) => {
      const R = 52 / this.sensitivity;
      const x = e.clientX - j.left, y = e.clientY - j.top;
      let dx = x - j.bx, dy = y - j.by;
      const len = Math.hypot(dx, dy);
      // Büyük sürüklemelerde merkezi takip ettir, küçük titremelerde sabit tut.
      if (len > R * 1.35) {
        const k = 1 - R * 1.35 / len;
        j.bx += dx * k; j.by += dy * k;
        dx = x - j.bx; dy = y - j.by;
      }
      const l2 = Math.hypot(dx, dy);
      const m = clamp((l2 - 5) / (R - 5), 0, 1);
      rememberJoy(e, j);
      j.at = e.timeStamp;
      j.x = l2 ? (dx / l2) * m : 0;
      j.y = l2 ? (dy / l2) * m : 0;
    };
    this.onMove = (e) => {
      uncaptured.get(e.pointerId)?.move?.(e);
      const j = this.joy;
      if (!j || j.id !== e.pointerId) return;
      const bx = j.bx, by = j.by, x = j.x, y = j.y;
      // Tarayıcı tek olayda birden çok yön gönderebilir. Kayan merkez
      // parmağın yolunu izlesin, kumandayı yalnız son konumda çiz.
      visitMoves(e, j.at, moveJoy, j);
      if (j.bx !== bx || j.by !== by) this.el.joy.style.transform = `translate(${j.bx}px, ${j.by}px)`;
      if (j.x !== x || j.y !== y) this.el.knob.style.transform = `translate(${j.x * 40}px, ${j.y * 40}px)`;
    };
    this.onUp = (e) => {
      if (e.type !== 'lostpointercapture') uncaptured.get(e.pointerId)?.finish(e);
      if (this.joy && this.joy.id === e.pointerId) {
        const q = this.airQ, j = this.joy;
        const aiming = q && q.id === this.seg?.id && q.until > performance.now() &&
          this.view.sub === 'live' && !this.view.drill;
        if (e.type === 'pointerup') {
          // Son yön değişikliği ayrı bir pointermove olmadan gelebilir.
          // moveJoy önceki yönün bitişini de kaydeder.
          if (aiming && e.timeStamp >= j.at && Number.isFinite(e.clientX) && Number.isFinite(e.clientY)) {
            moveJoy(e, j);
          } else rememberJoy(e, j);
        } else this.joyUsed = 0;
        // Kesilen dokunuşta eski nişanı geri yükleme.
        if (aiming) q.aim = e.type === 'pointerup' ? this.manualAim() : null;
        this.joy = null;
        this.el.joy.style.display = 'none';
      }
    };
    w.addEventListener('pointerdown', this.onDown);
    w.addEventListener('pointermove', this.onMove);
    w.addEventListener('pointerup', this.onUp);
    w.addEventListener('pointercancel', this.onUp);
    w.addEventListener('lostpointercapture', this.onUp);
    // Saha hareketlerini Pointer Events işler. Destekleyen tarayıcıda
    // her sürükleme için ikinci bir iptal edilebilir olay bekletme.
    if (!window.PointerEvent || !window.CSS?.supports?.('touch-action', 'none')) {
      this.onTouch = e => { if (!e.target.closest('.card, dialog')) e.preventDefault(); };
      w.addEventListener('touchmove', this.onTouch, { passive: false });
    }
    const KM = { ArrowLeft: 'l', a: 'l', A: 'l', ArrowRight: 'r', d: 'r', D: 'r', ArrowUp: 'u', w: 'u', W: 'u', ArrowDown: 'd', s: 'd', S: 'd' };
    this.onKey = (e) => {
      if (this.lost || document.hidden || this.el.settings.open || e.target?.tagName === 'INPUT' || e.target?.tagName === 'TEXTAREA') return;
      const k = KM[e.key];
      if (k) { e.preventDefault(); this.keys.add(k); return; }
      if (e.repeat) return;
      if (e.key === ' ' || e.key === 'j' || e.key === 'J') { e.preventDefault(); this.primaryDown(); }
      else if (e.key === 'Shift' || e.key === 'k' || e.key === 'K' || e.key === 'e' || e.key === 'E') { e.preventDefault(); this.secondaryDown(); }
      else if (e.key === 'l' || e.key === 'L' || e.key === 'q' || e.key === 'Q') { e.preventDefault(); this.thirdDown(); }
      else if (e.key === 'i' || e.key === 'I' || e.key === 'r' || e.key === 'R') { e.preventDefault(); this.fourthDown(); }
      else if (e.key === 'u' || e.key === 'U') { e.preventDefault(); this.primaryDown(); if (this.charge && this.iOwn()) this.charge.mode = 'chip'; }
    };
    this.onKeyUp = (e) => {
      if (['i', 'I', 'r', 'R'].includes(e.key)) this.fourthUp();
      const k = KM[e.key];
      if (k) { this.keys.delete(k); return; }
      if (e.key === ' ' || e.key === 'j' || e.key === 'J' || e.key === 'u' || e.key === 'U') this.primaryUp();
      else if (e.key === 'Shift' || e.key === 'k' || e.key === 'K' || e.key === 'e' || e.key === 'E') this.secondaryUp();
    };
    this.onBlur = (since) => {
      // Odağın gerçekten kaybolması önceki tüm dokunma sürelerini geçersiz kılar.
      if (this.storm) this.clearLightning();
      this.inputSince = Number.isFinite(since) ? Math.max(this.inputSince, since) : performance.now();
      this.perf.pause();
      this.resetMotionClock = true;
      // Parmağın kalkması ile temas arasında odak kaybolursa vuruşu
      // dönüşte uygulama. Tamamlanmış vuruşların animasyonunu koru.
      if (this.me.wind) {
        this.me.wind = null;
        this.me.kickAt = -1e9;
      }
      this.snd.syncMute();
      this.contactEvents.length = 0;
      this.keys.clear();
      this.quickPass = null;
      unmark();
      this.tkQ = 0;
      this.joy = null;
      this.joyUsed = 0;
      this.el.joy.style.display = 'none';
      for (const btn of flashes.keys()) stopFlash(btn);
      for (const btn of active.keys()) btn.classList.remove('on');
      active.clear();
      uncaptured.clear();
      this.cancelShot();
      this.cancelPass();
      sb.classList.remove('on');
    };
    this.onVisibility = () => {
      this.sizeDirty = true;
      this.onBlur();
      // Sekme askıdayken geçen süre hız ve kalite ölçümüne girmesin.
      this.lastT = performance.now();
      if (!document.hidden) this.retrySync(this.lastT, true);
    };
    document.addEventListener('visibilitychange', this.onVisibility);
    window.addEventListener('pagehide', this.onBlur);
    // Adres çubuğu açılıp kapanırken parmak hâlâ ekranda olabilir.
    // Yön, genişlik veya kullanılabilir alan büyük ölçüde değişirse iptal et.
    let width = window.innerWidth, height = window.innerHeight;
    this.onResize = () => {
      this.sizeDirty = true;
      const w = window.innerWidth, h = window.innerHeight;
      const smallChange = from => Math.abs(h - from) <= Math.min(120, Math.max(h, from) * 0.25);
      // Her parmağı kendi başlangıcına göre denetle. Bırakılan parmağın
      // eski ölçüsü devam eden pası veya koşuyu etkilemesin.
      let bar = w === width && (w > h) === (width > height) &&
        smallChange(height) && (this.joy?.height == null || smallChange(this.joy.height));
      for (const press of active.values()) {
        if (!smallChange(press.height)) { bar = false; break; }
      }
      width = w;
      height = h;
      if (!bar) this.onBlur();
      return bar;
    };
    // Yeni boyut resize bildiriminden önce okunabilir. Eski basış sürüyorsa
    // true döner. Yeni basışlar güncellenen ölçülerle her durumda başlayabilir.
    this.syncInputSize = () => (window.innerWidth === width && window.innerHeight === height) || this.onResize();
    window.addEventListener('resize', this.onResize);
    window.addEventListener('keydown', this.onKey);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
  }
  // ekran yönünde girdi → saha yönü (kamera tarafına göre)
  inputVec() {
    let x = 0, y = 0;
    if (this.joy && (this.joy.x || this.joy.y)) { x = this.joy.x; y = this.joy.y; }
    else if (this.keys.size) {
      const k = this.keys;
      x = (k.has('r') ? 1 : 0) - (k.has('l') ? 1 : 0); y = (k.has('d') ? 1 : 0) - (k.has('u') ? 1 : 0);
      const l = Math.hypot(x, y); if (l > 0) { x /= l; y /= l; }
    }
    const s = this.cam.side;
    return [x * s, y * s];
  }
  mySlot() {
    const v = this.view, i = this.meI, T = v && v.T;
    if (!T || !T[i]) return null;
    const team = T[i][2];
    if (T[i][5]) return [-HS.dirOf(team) * (HX - 0.85), 0];
    let k = 0;
    for (let j = 0; j < i; j++) if (T[j][2] === team && !T[j][5]) k++;
    return HS.slotOf(team, v.N, k);
  }
  playing() {
    const v = this.view;
    return !!(v && v.phase === 'play' && this.meI >= 0 && this.ents[this.meI]);
  }
  setP() { const v = this.view; return !!v && (v.sub === 'ko' || v.sub === 'fk' || v.sub === 'pen'); }
  canAct() {
    const v = this.view;
    if (this.stalled || this.lost || document.hidden || !this.playing() || v.drill?.result || (v.sub !== 'live' && !this.setP())) return false;
    const now = this.srvNow();
    return !(this.me.trip > now) && !this.me.slide;
  }
  iOwn() {
    if (this.pred) return this.pred.kind === 'own';
    return !!(this.seg && this.seg.own === this.meI && this.meI >= 0);
  }
  cancelAirPrep() {
    const m = this.me;
    if (!m.airPending) return;
    m.airPending = false;
    m.airAt = -1e9;
    m.airK = m.contactPoint = null;
  }
  cancelShot(keepAir = false) {
    if (!keepAir) this.cancelAirPrep();
    this.charge = this.airQ = null;
    this.el.zn.style.display = 'none';
    this.el.pw.setAttribute('stroke-dasharray', `0 ${this.CIRC}`);
  }
  cancelPass() {
    this.press = false;
    this.passHold = null;
    this.el.passRing.setAttribute('stroke-dasharray', `0 ${this.CIRC}`);
  }
  buttonMatches(btn) {
    const own = this.iOwn(), mate = this.mateOwns();
    if (btn === this.el.pb) {
      if (this.pKey === 'tk') return !own && !!this.oppOwner();
      return this.pKey !== 'off' && this.pKey !== 'dim' && (own || this.seg?.own < 0);
    }
    if (btn === this.el.sbt) {
      if (this.sKey === 'call') return !own && mate;
      if (this.sKey === 'quick') return !own && this.incomingPass();
      if (this.sKey === 'press') return !own && !mate && !this.incomingPass();
      return this.sKey !== 'dim' && own;
    }
    if (btn === this.el.tbt) return own ? this.tKey === 'sk' : !mate && this.tKey === 'kay';
    return own ? this.uKey === 'thru' || this.uKey === 'high' : !mate && this.uKey === 'mark';
  }
  // Uzaktaki her pası şut olarak gösterme. Yaklaşan top için ilk vuruşu erkenden aç.
  primaryKey(can, own, mate, loose) {
    if (!can) return 'dim';
    if (own) return this.charge?.mode || 'shot';
    if (!loose) return mate ? 'dim' : 'tk';
    const now = this.srvNow();
    const queued = this.charge || (this.airQ && this.airQ.until > performance.now());
    // Kendi vuruşumuz ayağımızdan ayrılırken tekrar şut önermeyelim.
    if (!queued && this.seg?.by === this.meI && now - this.seg.t0 < 300) return 'dim';
    const I = this.icptMe(now, 2.4);
    const ready = this.pKey === 'shot' || this.pKey === 'hd' || this.pKey === 'vo';
    if (!I || I[2] > (ready ? 0.85 : 0.55)) return queued ? 'shot' : 'dim';
    if (!queued && !ready && I[2] > 0.15) {
      // Rakip veya bir takım arkadaşı topa bizden önce varacaksa şut önerme.
      // Oyuncunun topun yoluna doğru attığı adımı da hesaba kat.
      const lead = I[2] * HS.RUN * 0.95 + HS.REACH;
      for (const e of this.ents) {
        if (e.i === this.meI || e.i === this.seg?.by || e.rx == null) continue;
        const step = Math.min(0.18, I[2]);
        const dx = I[0] - e.rx - (e.vx || 0) * step;
        const dz = I[1] - e.rz - (e.vz || 0) * step;
        if (dx * dx + dz * dz < lead * lead) return 'dim';
      }
      // Çok yakın temasları bekletme. Daha uzak toplarda iki ardışık tahmin iste.
      if (I[2] > 0.28) {
        if (this.shotCandidate !== this.seg.id) {
          this.shotCandidate = this.seg.id;
          this.shotCandidateAt = now;
        }
        if (now - this.shotCandidateAt < 85) return 'dim';
      }
    }
    // Yükseklik sınırındaki küçük tahmin farkları simgeyi titreştirmesin.
    const band = I[2] > 0.15 ? 0.08 : 0;
    if (I[3] > HS.REACH_Y - (this.pKey === 'hd' ? band : 0)) return 'hd';
    if (I[3] >= 0.45 - (this.pKey === 'vo' ? band : 0)) return 'vo';
    return 'shot';
  }
  // Basma bir saniyeden uzun süre kuyrukta kalsa da bırakma ile aynı
  // saati kullan. Son giriş sıfırlamasından önceki süreyi hesaba katma.
  pressTime(e, start = 0) {
    const now = performance.now(), t = e?.timeStamp;
    return e?.isTrusted && e.pointerType === 'touch' && t > 0 && t >= (this.inputSince || 0) && t >= start && t <= now
      ? t : now;
  }
  primaryDown(e) {
    if (!this.canAct() || this.me.wind) return;
    if (this.iOwn() || !(this.seg && this.seg.own >= 0)) {
      // Gücü dokunuş saatinden hesapla. Otomatik vuruşun bekleme süresi
      // ise geç gelen basma olayı işlenmeden başlamasın.
      this.charge = {
        t0: this.pressTime(e), received: performance.now(), x: e?.clientX, y: e?.clientY,
        waitForTouchEnd: e?.pointerType === 'touch'
      };
      this.airQ = this.quickPass = null;
      this.el.zn.style.display = '';
      return;
    }
    this.doTackle();
  }
  releaseLongShot() {
    const c = this.charge;
    if (!c) return;
    const now = performance.now();
    if (now - c.received <= 1150) return;
    if (!this.iOwn()) {
      c.autoAt = null;
      return;
    }
    if (!this.syncInputSize()) return;
    // Hızlı ekranlarda tek kare birkaç ms sürer. Bırakma ve iptal için
    // top ayağa geldikten sonra ekran hızından bağımsız süre tanı.
    if (c.waitForTouchEnd) {
      c.autoAt ??= now + 32;
      if (now < c.autoAt) return;
    }
    this.primaryUp();
  }
  primaryUp(e) {
    const c = this.charge;
    if (!c) return;
    // Top bu sırada ayağa gelse de eski bırakma yeni bir şuta dönüşmesin.
    const released = this.pressTime(e, c.t0), until = released + 1300;
    const can = performance.now() < until && this.canAct();
    const own = can && this.iOwn();
    const queue = can && !own && !(this.seg && this.seg.own >= 0);
    this.cancelShot(queue);
    if (!own && !queue) return;
    const held = released - c.t0, p = clamp(held / 900, 0.12, 1);
    // dokunup bırakmak: plase (köşeye kavisli, isabetli); basılı tutmak: sert şut (halka)
    if (own) { this.windUp('shot', p, held < 200 && !c.mode, c.mode); return; }
    // top serbestse (gelen pas, orta, sekme): bırakınca da bekler; top ayağına / kafana gelince ilk dokunuşta vurur
    if (queue) {
      // ŞUT bırakıldıktan sonra kolu kaldırmak seçilen yönü silmesin.
      const aim = this.view.sub === 'live' && !this.view.drill ? this.manualAim() : null;
      this.airQ = { p, until, aim, id: this.seg?.id };
    }
  }
  // ilk dokunuşta vuruş isteği: ŞUT basılı ya da az önce bırakıldı (güç 0..1) — yoksa null
  wantFirst() {
    if (this.charge) return clamp((performance.now() - this.charge.t0) / 900, 0.12, 1);
    const q = this.airQ;
    if (q && performance.now() < q.until) return q.p;
    if (q) this.cancelAirPrep();
    this.airQ = null;
    return null;
  }
  teammatePass(s) {
    return s && s.own < 0 && s.by !== this.meI && this.ents[s.by]?.team === this.myTeam &&
      (s.k === 'pass' || s.k === 'lob' || s.k === 'throw');
  }
  incomingPass() {
    if (!this.teammatePass(this.seg) || !this.canAct() || this.pred) return false;
    const b = this.ball, dx = this.me.x - b.x, dz = this.me.z - b.z;
    return dx * dx + dz * dz < 64 && dx * b.vx + dz * b.vz > 0 && (this.icptMe(this.srvNow())?.[2] ?? 9) < 0.78;
  }
  secondaryDown(e) {
    if (!this.canAct() || this.me.wind) return;
    if (this.iOwn()) { this.passHold = { t0: this.pressTime(e), x: e?.clientX, y: e?.clientY }; return; }
    if (this.incomingPass()) {
      this.cancelShot();
      this.quickPass = { until: this.srvNow() + 850, id: this.seg.id, target: this.pickMate() };
      this.toastK('Tek pas', 500);
      return;
    }
    if (this.mateOwns()) { this.doCall(); return; }
    this.press = true;   // BASKI: basılı tuttukça topa / topçuya kendiliğinden koşar
  }
  secondaryUp(e) {
    const h = this.passHold;
    this.cancelPass();
    if (!h || !this.canAct() || !this.iOwn()) return;
    const power = clamp((this.pressTime(e, h.t0) - h.t0) / 320, 0, 1);
    const lob = !h.mode && power === 1;
    const target = this.pickMate(h.mode || (lob ? 'lob' : ''));
    this.windUp(lob ? 'lob' : 'pass', power, false, h.mode, target);
  }
  // ÇALIM (topun bendeyse) / KAY (savunmada: topun birazdan olacağı yere kayar)
  thirdDown() {
    if (!this.canAct() || this.me.wind) return;
    if (this.iOwn()) { this.doSkill(); return; }
    const o = this.oppOwner(), B = this.ball, m = this.me;
    if (!o && this.seg && this.seg.own >= 0) return;
    const t = clamp(Math.hypot(B.x - m.x, B.z - m.z) / 9, 0.12, 0.45);
    const px = B.x + (B.vx || 0) * t, pz = B.z + (B.vz || 0) * t;
    this.doSlide(Math.atan2(pz - m.z, px - m.x));
  }
  // Aynı tuş hücumda ara pas, savunmada basılı tutulduğu sürece markaj.
  fourthDown(e) {
    if (!this.canAct() || this.me.wind) return;
    if (this.iOwn()) { this.thruAt = this.pressTime(e); return; }
    if (this.mateOwns()) return;
    let best = Infinity;
    this.mark = null;
    for (const e of this.ents) {
      if (e.kp || e.team === this.myTeam || e.rx == null || e === this.oppOwner()) continue;
      const d = Math.hypot(e.rx - this.me.x, e.rz - this.me.z);
      if (d < best) { this.mark = e; best = d; }
    }
  }
  fourthUp(e) {
    const t = this.thruAt;
    this.mark = this.thruAt = null;
    if (t == null || !this.canAct() || !this.iOwn()) return;
    const high = this.pressTime(e, t) - t >= 320;
    this.windUp('thru', high ? 0.8 : 0.5, false, high ? 'high' : '');
  }
  mateOwns() { const s = this.seg; return !!(s && s.own >= 0 && s.own !== this.meI && this.ents[s.own] && this.ents[s.own].team === this.myTeam); }
  oppOwner() { const s = this.seg, e = s && s.own >= 0 ? this.ents[s.own] : null; return e && e.team !== this.myTeam ? e : null; }
  // MÜDAHALE (yardımlı): topçuya yakınsan ayakta hamle (top temiz alınmaya çalışılır);
  // biraz uzaksa topun birazdan olacağı yere doğru kayar; menzilde top yoksa bir şey yapmaz
  doTackle() {
    const m = this.me, now = this.srvNow();
    if (now < m.slideCd || now < (m.tkCd || 0) || (this.view && this.view.sub !== 'live')) return;
    const B = this.ball, o = this.oppOwner();
    if (!o && this.seg && this.seg.own >= 0) return;
    const dB = Math.hypot(B.x - m.x, B.z - m.z);
    if (o && dB < 1.9) {
      const f = Math.atan2(B.z - m.z, B.x - m.x);
      m.f = f; m.tkAt = now; m.tkCd = now + 650;
      m.vx = Math.cos(f) * 4.6; m.vz = Math.sin(f) * 4.6;
      this.sendQ('tk', { t: Math.round(now), x: HS.r4(m.x), z: HS.r4(m.z) });
      this.snd.fx('tackle');
      vibrate(12);
      return;
    }
    // uzaktaysa: topçuya kendiliğinden yaklaşır, menzile girince ayakta müdahale eder
    if (o && dB < 7) this.tkQ = performance.now() + 900;
  }
  // yardımlı koşu: BASKI basılıyken rakip topçuya kale tarafından yaklaşır / serbest topa koşar;
  // takım arkadaşından gelen pası (dokunmasan da) karşılamaya gider
  assistMove(now) {
    const m = this.me, v = this.view;
    if (!v || (v.sub !== 'live' && v.sub !== 'ko') || this.iOwn() || m.slide || m.trip > now) return null;
    const B = this.ball;
    if (this.press || (this.tkQ && performance.now() < this.tkQ && this.oppOwner())) {
      const o = this.oppOwner();
      if (o) {
        const gx = -HS.dirOf(this.myTeam) * HX, gdx = gx - B.x, gdz = -B.z, gl = Math.hypot(gdx, gdz) || 1;
        const k = Math.hypot(B.x - m.x, B.z - m.z) > 2.4 ? 1.1 : 0.45;
        return [B.x + (gdx / gl) * k - m.x, B.z + (gdz / gl) * k - m.z, 1];
      }
      const I = this.icptMe(now);
      return I ? [I[0] - m.x, I[1] - m.z, 1] : [B.x - m.x, B.z - m.z, 1];
    }
    if (this.mark) {
      const e = this.mark;
      if (this.mateOwns() || !this.ents.includes(e)) this.mark = null;
      else {
        // Pas alabilecek rakibin kale tarafında dur. Joystick ile pozisyon düzeltilebilir.
        const gx = -HS.dirOf(this.myTeam) * HX - e.rx;
        const k = 1.35 / (Math.hypot(gx, e.rz) || 1);
        return [e.rx + gx * k - m.x, e.rz * (1 - k) - m.z, 0.85];
      }
    }
    const A = this.actSeg;
    // ilk dokunuşta vuruş istendiyse topun karşılanacağı yere kendiliğinden koşar (joystick yalnız nişan alır)
    if (A && A.own < 0 && this.wantFirst() != null) {
      const I = this.icptMe(now, 2.4);
      if (I && I[2] < 1.7) return [I[0] - m.x, I[1] - m.z, 1];
    }
    if (A && A.own < 0 && A.by >= 0 && A.by !== this.meI && this.ents[A.by] && this.ents[A.by].team === this.myTeam && (A.k === 'pass' || A.k === 'lob' || A.k === 'clear')) {
      const I = this.icptMe(now);
      if (I && I[2] < 2.4) {
        const [ix, iz] = this.inputVec(), il = Math.hypot(ix, iz), tx = I[0] - m.x, tz = I[1] - m.z, tl = Math.hypot(tx, tz) || 1;
        if (il < 0.3) return [tx, tz, 1];
        if ((ix * tx + iz * tz) / (il * tl) > 0.3) return [tx, tz, 0.45];   // başka yöne koşuyorsan karışmaz
      }
    }
    if (A && A.own < 0 && A.id > 0) {
      const I = this.icptMe(now);
      if (I && I[2] < 1.4) {
        const [ix, iz] = this.inputVec(), il = Math.hypot(ix, iz), tx = I[0] - m.x, tz = I[1] - m.z, tl = Math.hypot(tx, tz) || 1;
        let first = true;
        for (const e of this.ents) {
          if (e === this.ents[this.meI] || e.team !== this.myTeam || e.kp || e.rx === undefined) continue;
          if (Math.hypot(I[0] - e.rx, I[1] - e.rz) / HS.RUN < I[2] * 0.85) { first = false; break; }
        }
        if (first && il < 0.3) return [tx, tz, 1];
        if (il >= 0.3 && (ix * tx + iz * tz) / (il * tl) > 0.64) return [tx, tz, 0.4];
      }
    }
    return null;
  }
  // topu en erken nerede karşılarım: [x, z, t (sn)]
  icptMe(now, maxY = HS.REACH_Y + 0.15) {
    const A = this.activeSeg(now);
    if (!A || !A.trk || A.seg.own >= 0) return null;
    const m = this.me, b = this.B7 || (this.B7 = new Array(7).fill(0));
    for (let t = 0.05; t <= 2.6; t += 0.05) {
      A.trk.at(now + t * 1000, b);
      if (b[1] > maxY) continue;
      if (Math.hypot(b[0] - m.x, b[2] - m.z) - HS.REACH * 0.8 <= HS.RUN * t * 0.92) return [b[0], b[2], t, b[1]];
    }
    return null;
  }
  // vuruştan önce bacak geri çekilir: top ayakta kalır, oyuncu yavaşlar; vuruş anında top hâlâ sendeyse çıkar
  windUp(kind, p = 0.5, plase = false, mode = '', target = -1) {
    const m = this.me, now = this.srvNow();
    if (m.wind) return;
    if (m.skill) { m.skill = null; this.drib = null; }
    const chip = mode === 'chip';
    const W = mode === 'quick' ? 35 : chip ? WIND.lob : WIND[kind] || 100;
    const aim = this.aimDir(kind);
    const stick = kind === 'thru' ? this.inputVec() : null;
    if (mode !== 'heel') m.f = Math.atan2(aim[1], aim[0]);
    m.wind = { at: now + W, kind, p, plase, chip, mode, aim, target, stick };
    m.contactPoint = null;
    m.kickAt = now + W; m.kickK = chip ? 'lob' : kind === 'thru' ? 'pass' : kind; m.kickPw = chip ? 0.62 : kind === 'shot' ? (plase ? 0.6 : clamp(0.4 + p * 0.6, 0.45, 1)) : kind === 'lob' ? 0.7 : 0.45;
  }
  manualAim() {
    const [x, z] = this.inputVec(), length = Math.hypot(x, z);
    return length > 0.3 ? [x / length, z / length] : null;
  }
  aimDir(kind, fallback = null) {
    const manual = this.manualAim();
    if (manual || fallback) return manual || fallback;
    const m = this.me;
    const fx = Math.cos(m.f);
    // Devralınan oyuncu kendi kalesine bakabilir. Yalnız yönsüz
    // şutta rakip kaleyi hedefle. Pas ve elle verilen yön değişmez.
    if (kind === 'shot' && this.view.sub === 'live' && !this.view.drill) {
      const dir = HS.dirOf(this.myTeam);
      // cos(±π/2) sıfırdan çok az büyük olabilir.
      if (fx * dir < -1e-9) {
        const dx = dir * HX - m.x, d = Math.hypot(dx, m.z);
        return dx * dir > 0 ? [dx / d, -m.z / d] : [dir, 0];
      }
    }
    return [fx, Math.sin(m.f)];
  }
  // Tahmin ve sunucu aynı hız sınırlarıyla aynı yuvarlanmış vektörden başlar.
  kickVector(S, first = false) {
    const speed = Math.hypot(S[3], S[4], S[5]);
    const k = Math.min(1, (first ? 28.999 : 30.999) / (speed || 1));
    S[3] *= k; S[5] *= k;
    S[4] = clamp(S[4] * k, first ? -8 : 0, 12);
    S[6] = clamp(S[6], -0.5, 0.5);
    return S.map(HS.r4);
  }
  startKick(S, kind, pw, to = -1, mode = '') {
    const m = this.me, now = this.srvNow();
    const t = Math.round(now);
    const shot = this.kickVector(S);
    this.sendQ('k', { t, s: shot, kd: kind, g: this.seg ? this.seg.id : 0, to, wall: mode === 'wall' });
    const seg = { id: -1, t0: t, s: shot, own: -1, by: this.meI, k: kind };
    this.pred = { kind: 'kick', k: kind, seg, base: this.seg ? this.seg.id : 0, at: performance.now() };
    this.ptrk.set(seg, this.surface);
    m.contactPoint = shot; m.airK = null;
    m.kickAt = now; m.kickPw = pw; m.kickK = kind === 'clear' ? 'shot' : kind; m.noTouch = now + 320;
    m.f = Math.atan2(S[5], S[3]);
    const sp = Math.hypot(S[3], S[4], S[5]);
    this.pitchFx(kickSound(kind), clamp(sp / 28, 0, 1));
    vibrate(kind === 'shot' ? 18 : 9);
    if (kind === 'shot' && sp > 23) this.shake = Math.max(this.shake, 0.25);
  }
  feetOf(m) { return [m.x + Math.cos(m.f) * HS.FOOT, m.z + Math.sin(m.f) * HS.FOOT]; }
  shotPath(p, plase, mode, aim, preview = false) {
    const m = this.me, dir = HS.dirOf(this.myTeam), gx = dir * HX;
    const [ax, az] = aim;
    const bx = m.x + ax * HS.FOOT, bz = m.z + az * HS.FOOT;
    const dx = gx - bx, d = Math.hypot(dx, bz);
    const low = mode === 'low', curl = mode === 'curlR' ? 1 : mode === 'curlL' ? -1 : 0;
    const speed = Math.hypot(m.vx, m.vz);
    const balance = clamp((speed - m.vx * ax - m.vz * az) / (2 * HS.RUN), 0, 1);
    const excess = clamp((p - 0.88) / 0.12, 0, 1);
    const spread = (0.035 + 0.24 * balance + 0.36 * excess + 0.07 * (1 - m.stam)) * (0.55 + d / 18);
    const noise = () => preview ? 0 : (Math.random() + Math.random() - 1) * spread;
    const spin = curl * (0.29 + 0.19 * p);
    const vh = plase ? clamp(15 + d * 0.24, 16, 21) : curl ? 16 + 8 * p : low ? 18 + 11 * p : 14 + 15 * p;
    const onGoal = ax * dir > 0 && dx * dir > 0 && (ax * dx - az * bz) > 0.53 * d;
    if (onGoal && d < 28) {
      const line = bz + az * dx / ax;
      const keeper = this.ents.find(e => e.kp && e.team !== this.myTeam);
      const corner = Math.abs(line) > 0.65 ? Math.sign(line) : (keeper?.rz > 0 ? -1 : 1);
      const side = plase ? corner : curl ? -curl * dir : 0;
      const target = side ? side * (GW / 2 - 0.55) : Math.abs(line) < GW / 2 + 0.7 ?
        clamp(line, -GW / 2 + 0.34, GW / 2 - 0.34) : line;
      if (Math.abs(target) < GW / 2 + 1) {
        const z = target + noise();
        const y = plase ? 0.68 : curl ? 0.7 + 0.8 * p : 0.29 + 1.26 * p * p + 0.72 * excess;
        const path = this.solveKick([bx, BR, bz], [gx, low ? BR : Math.max(BR, y + noise()), z],
          vh, side ? -side * dir * (plase ? 0.28 : Math.abs(spin)) : 0);
        if (low) path[4] = 0;
        return path;
      }
    }
    const angle = Math.atan2(az, ax) + noise() * 0.06;
    return [bx, BR, bz, Math.cos(angle) * vh, low ? 0 : 0.8 + 5.9 * p * p, Math.sin(angle) * vh, spin];
  }
  doShot(p, plase = false, mode = '', aim = this.aimDir('shot')) {
    const S = this.shotPath(p, plase, mode, aim);
    this.startKick(S, 'shot', plase ? 0.6 : 0.45 + p * 0.55);
    const label = plase ? 'Plase' : mode === 'low' ? 'Yerden sert şut' : mode ? 'Falsolu şut' : '';
    if (label) this.toastK(label, 650);
  }
  // aşırtma: kaleye dönüksen nişan çizgisinin kaleyi kestiği yere, top kalecinin üstünden tepe yapıp kale ağzına iner;
  // kaleye dönük değilsen önündeki adamın üstünden nişan yönüne kaşıkla (uzaklık basma süresiyle)
  doChip(p, aim = this.aimDir()) {
    const m = this.me, dir = HS.dirOf(this.myTeam), gx = dir * HX;
    const [ax, az] = aim;
    m.f = Math.atan2(az, ax);
    const [bx, bz] = this.feetOf(m);
    const toGoal = Math.abs(gx - bx);
    const da = Math.abs(angLerp(0, Math.atan2(-bz, gx - bx) - Math.atan2(az, ax), 1));
    let S;
    if (da < 1.15 && Math.sign(ax) === dir && toGoal < 30) {
      const zl = clamp(bz + (az / (ax || 1e-6)) * (gx - bx), -(GW / 2 - 0.4), GW / 2 - 0.4);
      const err = 0.1 + toGoal * 0.017 + 0.25 * p * p;
      const zt = zl + (Math.random() - 0.5) * 2 * err, yt = 1.5 + (p - 0.35) * 0.5 + (Math.random() - 0.5) * (0.16 + toGoal * 0.016);
      S = HS.chip(bx, bz, gx, zt, yt, this.surface);
    } else {
      const L = 8 + 8 * p;
      const P = HS.clampP([bx + ax * L, 0, bz + az * L]);
      S = HS.chip(bx, bz, P[0], P[2], 0.5, this.surface);
    }
    S[3] += m.vx * 0.05; S[5] += m.vz * 0.05;
    this.startKick(S, 'shot', 0.6);
    m.kickK = 'lob'; m.kickPw = 0.62;
    this.toastK('🎈 Aşırtma', 650);
  }
  // ÇALIM: joystick'e göre — ileri ya da boş: makas (savunmacıyı bir yana yemleyip öbür çaprazdan çıkar),
  // yana: topu tabanla o yana çekip çıkar, geri: topu tabanla geri çekip döner
  doSkill() {
    const m = this.me, now = this.srvNow();
    if (!this.iOwn() || m.wind || m.skill || now < (m.skCd || 0) || !this.view || this.view.sub !== 'live') return;
    const f0 = m.f, fx = Math.cos(f0), fz = Math.sin(f0), rx = -fz, rz = fx;
    const [ix, iz] = this.inputVec(), il = Math.hypot(ix, iz);
    let lat = 0, best = 9;
    for (const e of this.ents) {
      if (e.team === this.myTeam || e.kp || e.rx === undefined) continue;
      const dx = e.rx - m.x, dz = e.rz - m.z, d = Math.hypot(dx, dz);
      if (d < best && (dx * fx + dz * fz) / (d || 1) > -0.2) { best = d; lat = dx * rx + dz * rz; }
    }
    let k = 'step', side = best < 9 ? (lat > 0 ? -1 : 1) : (Math.random() < 0.5 ? -1 : 1), ex;
    if (il > 0.3) {
      const c = (ix * fx + iz * fz) / il, sd = (ix * rx + iz * rz) / il;
      if (c < -0.4) { k = 'drag'; if (Math.abs(sd) > 0.1) side = sd > 0 ? 1 : -1; }
      else if (c < 0.6) { k = 'roll'; side = sd >= 0 ? 1 : -1; }
      else if (Math.abs(sd) > 0.15) side = sd > 0 ? 1 : -1;
    }
    if (k === 'step') ex = f0 + side * 0.85;
    else if (k === 'roll') ex = f0 + side * 0.6;
    else ex = il > 0.3 && (ix * fx + iz * fz) / il < -0.4 ? Math.atan2(iz, ix) : f0 + side * Math.PI;
    m.skill = { k, t0: now, f0, ex, side };
    m.skCd = now + HS.SKILL[k] * 1000 + 260;
    this.drib = null;
    this.sendQ('sk', { t: Math.round(now), k, sd: side, f: HS.r4(f0), ex: HS.r4(ex) });
    this.pitchFx('tap', 0.9);
    vibrate(8);
  }
  // ara pas: koşan arkadaşın önündeki boşluğa (kaleye doğru); top oraya, arkadaş tam yetiştiğinde varır
  doThru(high = false, aim = this.aimDir(), inp = this.inputVec()) {
    const m = this.me, dir = HS.dirOf(this.myTeam), [bx, bz] = this.feetOf(m);
    const il = Math.hypot(inp[0], inp[1]);
    let best = -1, bv = -1e9, bt = null;
    this.ents.forEach((e, i) => {
      if (i === this.meI || e.team !== this.myTeam || e.kp || e.rx === undefined) return;
      const ahead = (high ? 5.2 : 3.6) + Math.max(0, e.vx * dir) * 0.35;
      let tx = clamp(e.rx + dir * ahead + e.vx * 0.35, -HX + 1.5, HX - 1.2), tz = clamp(e.rz + e.vz * 0.35 - e.rz * 0.12, -HZ + 1.2, HZ - 1.2);
      if (Math.abs(dir * HX - tx) < 2.4 && Math.abs(tz) < HS.BOX_W) tx = dir * (HX - 2.4);
      const dx = tx - bx, dz = tz - bz, d = Math.hypot(dx, dz);
      if (d < 4 || d > 30) return;
      const ci = il > 0.3 ? (dx * inp[0] + dz * inp[1]) / (d * il) : 0;
      if (il > 0.3 && ci < 0.3) return;
      let lane = 3, near = 9;
      for (const o of this.ents) {
        if (o.team === this.myTeam || o.rx === undefined) continue;
        const t = clamp(((o.rx - bx) * dx + (o.rz - bz) * dz) / (d * d), 0, 1);
        if (t > 0.06 && t < 0.97) lane = Math.min(lane, Math.hypot(o.rx - (bx + dx * t), o.rz - (bz + dz * t)) / (0.5 + t * d * 0.09));
        if (!o.kp) near = Math.min(near, Math.hypot(o.rx - tx, o.rz - tz) - Math.hypot(e.rx - tx, e.rz - tz) * 0.8);
      }
      const v = Math.min(lane, 2) * (high ? 0.35 : 1.2) + clamp(near, -2, 3) * 0.6 + ((dx * dir) / d) * 1.2 - d / 25 + ci * 2 + (e.bot ? 0 : 0.3);
      if (v > bv) { bv = v; best = i; bt = [tx, tz]; }
    });
    if (best < 0) { this.doPass(high, 0.5, this.pickMate(high ? 'lob' : '', inp), '', aim); return; }
    const [tx, tz] = bt, d = Math.hypot(tx - bx, tz - bz) || 1, ux = (tx - bx) / d, uz = (tz - bz) / d;
    const e = this.ents[best], tr = Math.hypot(tx - e.rx, tz - e.rz) / (HS.RUN * 0.95) + 0.12;
    if (high) {
      const { vh, vy } = HS.loft(d, Math.max(tr, 0.65 + 0.041 * d));
      this.startKick([bx, BR, bz, ux * vh, vy, uz * vh, 0], 'lob', 0.78, best);
      this.toastK('Havadan ara pas', 650);
      return;
    }
    // topun yolculuk süresi arkadaşın koşusuna denk: bitiş hızını ikiye bölerek ara
    let lo = 1.2, hi = 10, pv = HS.passV(d, 4, this.surface);
    for (let k = 0; k < 9; k++) { const mid = (lo + hi) / 2; pv = HS.passV(d, mid, this.surface); if (pv.t > tr) lo = mid; else hi = mid; }
    m.f = Math.atan2(uz, ux);
    this.startKick([bx, BR, bz, ux * pv.v, 0, uz * pv.v, 0], 'pass', 0.5, best);
    this.toastK('➶ Ara pas', 700);
  }
  solveKick(P, T, vh, sp = 0) { return HS.solveKick(P, T, vh, sp, this.surface); }
  // ilk dokunuşta vuruş: kafa (top başı hizasında), vole (bel / diz hizasında) ya da yerden direkt şut.
  // Kaleye dönüksen nişan kale ağzına yardımlı; gelen top ne kadar hızlı ve vuruş ne kadar sertse sapma o kadar artar
  doFirst(p, b) {
    const m = this.me, dir = HS.dirOf(this.myTeam), gx = dir * HX;
    const hy = b[1], head = hy > HS.REACH_Y, vol = !head && hy >= 0.45;
    const q = this.airQ;
    const queued = q?.aim && q.id === this.seg?.id && q.until > performance.now() ? q.aim : null;
    const [ax, az] = this.aimDir('shot', queued);
    const bx = b[0], bz = b[2], toGoal = Math.abs(gx - bx);
    const tg = Math.atan2(-bz, gx - bx), da = Math.abs(angLerp(0, tg - Math.atan2(az, ax), 1));
    const vin = Math.hypot(b[3], b[5]);
    let S;
    if (da < 1.15 && Math.sign(ax) === dir && toGoal < (head ? 15 : 26)) {
      let zt = bz + (az / (ax || 1e-6)) * (gx - bx);
      zt = Math.abs(zt) < GW / 2 + 0.8 ? clamp(zt, -(GW / 2 - 0.35), GW / 2 - 0.35) : clamp(zt, -(GW / 2 + 1.6), GW / 2 + 1.6);
      const yt = head ? 0.3 + 0.55 * (1 - p) : vol ? 0.4 + 1.15 * p * p : 0.3 + 1.25 * p * p;
      const vh = head ? 10.5 + 6.5 * p : vol ? 15 + 10 * p : 14.5 + 12.5 * p;
      const diff = (head ? 0.05 : vol ? 0.045 : 0.025) + 0.065 * p * p * p + clamp((vin - 7) / 70, 0, 0.12);
      const ez = (Math.random() - 0.5) * 2 * diff * toGoal, ey = (Math.random() - 0.5) * 1.2 * diff * toGoal + (vol && p > 0.85 ? 0.5 * Math.random() : 0);
      S = this.solveKick([bx, hy, bz], [gx, Math.max(0.2, yt + ey), zt + ez], vh, 0);
      if (head && S[4] > 5.5) S[4] = 5.5;   // kafayla uzaktan kavis olmaz: kısa düşer
    } else {
      // kaleye dönük değil: nişan yönüne uzaklaştır (kafayla / voleyle)
      const a = Math.atan2(az, ax), vh = head ? 8 + 5 * p : 12 + 9 * p, vy = head ? 2.2 + 2.2 * p : vol ? 3 + 4 * p : 1 + 5 * p * p;
      S = [bx, hy, bz, Math.cos(a) * vh, vy, Math.sin(a) * vh, 0];
    }
    const kind = head ? 'hd' : vol ? 'vo' : 'ft';
    const now = this.srvNow(), t = Math.round(now);
    const first = this.kickVector(S, true);
    this.sendQ('v', { t, s: first, x: HS.r4(m.x), z: HS.r4(m.z) });
    const seg = { id: -1, t0: t, s: first, own: -1, by: this.meI, k: 'shot' };
    this.pred = { kind: 'kick', k: 'shot', seg, base: this.seg ? this.seg.id : 0, at: performance.now() };
    this.ptrk.set(seg, this.surface);
    const lat = Math.cos(m.f) * (bz - m.z) - Math.sin(m.f) * (bx - m.x);
    m.airPending = false;
    m.contactPoint = first;
    m.airAt = now; m.airK = kind; m.airY = hy; m.airPw = p; m.airJ = lat > 0 ? 0 : 1;
    if (kind === 'ft') { m.airK = null; m.kickAt = now; m.kickK = 'shot'; m.kickPw = clamp(0.5 + p * 0.5, 0.5, 1); } else m.kickAt = -1e9;
    m.noTouch = now + 320;
    m.f = Math.atan2(S[5], S[3]);
    this.cancelShot();
    const sp = Math.hypot(S[3], S[4], S[5]);
    this.pitchFx(head ? 'head' : 'kick', clamp(sp / 28, 0, 1));
    vibrate(head ? 14 : 18);
    if (sp > 22) this.shake = Math.max(this.shake, 0.22);
    if (kind !== 'ft') this.toastK(head ? '🎯 Kafa!' : '💥 Vole!', 900);
  }
  // topa şu an (ya da birazdan, kafa için sıçrama payı) ilk dokunuşla vurulabilir mi: [vur, tür]
  firstReach(b, mx, mz) {
    const hy = b[1], dh = Math.hypot(b[0] - mx, b[2] - mz);
    if (hy > 2.45) return 0;
    if (hy > HS.REACH_Y) return dh < 0.82 ? 1 : 0;
    if (hy >= 0.45) return dh < 0.98 ? 1 : 0;
    return dh < HS.REACH * 1.12 ? 1 : 0;
  }
  // pas yardımı: yön verdiysen o yöndeki, vermediysen en uygun arkadaş; arasında rakip olan yolu sevmez, ileriyi sever
  pickMate(mode = '', inp = this.inputVec()) {
    const m = this.me, [bx, bz] = this.feetOf(m);
    const il = Math.hypot(inp[0], inp[1]), hasDir = il > 0.3;
    const heel = mode === 'heel';
    const ax = heel ? -Math.cos(m.f) : hasDir ? inp[0] / il : Math.cos(m.f);
    const az = heel ? -Math.sin(m.f) : hasDir ? inp[1] / il : Math.sin(m.f);
    const dir = HS.dirOf(this.myTeam);
    let best = -1, bv = -1e9;
    this.ents.forEach((e, i) => {
      if (i === this.meI || e.team !== this.myTeam || e.rx === undefined) return;
      const ex = e.rx + e.vx * 0.15, ez = e.rz + e.vz * 0.15;
      const dx = ex - bx, dz = ez - bz, d = Math.hypot(dx, dz);
      if (d < 2 || d > 32) return;
      const c = (dx * ax + dz * az) / d;
      if (heel ? c < 0.56 || d > 12 : hasDir && c < 0.25) return;
      let lane = 3;
      for (const o of this.ents) {
        if (o.team === this.myTeam || o.rx === undefined) continue;
        const t = clamp(((o.rx - bx) * dx + (o.rz - bz) * dz) / (d * d), 0, 1);
        if (t < 0.06 || t > 0.97) continue;
        // Savunmacı pas çizgisine doğru koşuyorsa anlık boşluk yanıltıcı olabilir.
        const lead = Math.min(t * d / (mode === 'driven' ? 16 : 11), 0.55);
        const ox = o.rx + o.vx * lead, oz = o.rz + o.vz * lead;
        lane = Math.min(lane, Math.hypot(ox - (bx + dx * t), oz - (bz + dz * t)) / (0.5 + t * d * 0.09));
      }
      const v = c * (hasDir || heel ? 3.6 : 0.8) + Math.min(lane, 2) * (mode === 'lob' ? 0.35 : 1.1) + ((dx * dir) / d) * 0.5 - d / 24 - (e.kp ? 1.6 : 0) + (e.bot ? 0 : 0.3);
      if (v > bv) { bv = v; best = i; }
    });
    return best;
  }
  doPass(lob, power = 0.5, target = this.pickMate(), mode = '', aim = this.aimDir()) {
    const m = this.me, heel = mode === 'heel', hard = mode === 'driven';
    const endSpeed = d => hard ? clamp(10.5 + d * 0.14, 11, 14) : heel ? 4.2 : clamp(4.5 + d * 0.2 + (power - 0.5) * 3, 4, 10);
    const [bx, bz] = this.feetOf(m);
    const e = this.ents[target];
    const i = e && e.team === this.myTeam && e.rx !== undefined && target !== this.meI ? target : -1;
    let tx, tz;
    const flight = d => clamp(0.64 + 0.04 * d, 0.65, 1.78);
    if (i >= 0) {
      tx = e.rx; tz = e.rz;
      for (let k = 0; k < 3; k++) {
        const d = Math.hypot(tx - bx, tz - bz);
        const t = lob ? flight(d) : HS.passV(d, endSpeed(d), this.surface).t;
        const lead = Math.min(t, 1.55) * (lob ? 0.95 : 0.88);
        const pt = HS.clampP([e.rx + e.vx * lead, 0, e.rz + e.vz * lead]);
        tx = pt[0]; tz = pt[2];
      }
    } else {
      const length = hard ? 16 : lob ? 14 : 9;
      tx = bx + (heel ? -Math.cos(m.f) * 5 : aim[0] * length);
      tz = bz + (heel ? -Math.sin(m.f) * 5 : aim[1] * length);
    }
    const d = Math.hypot(tx - bx, tz - bz) || 1, ux = (tx - bx) / d, uz = (tz - bz) / d;
    const facing = m.f;
    const speed = lob ? HS.loft(d, flight(d)) : { vh: HS.passV(d, endSpeed(d), this.surface).v, vy: 0 };
    this.startKick([bx, BR, bz, ux * speed.vh, speed.vy, uz * speed.vh, 0],
      lob ? 'lob' : 'pass', lob || hard ? 0.75 : 0.45, i, mode);
    if (heel) { m.f = facing; m.kickK = 'heel'; }
    if (mode === 'wall' && i >= 0) this.toastK('Verkaç · boşluğa koş', 800);
    else if (heel || hard) this.toastK(heel ? 'Topuk pası' : 'Sert pas', 500);
  }
  doSlide(fAim) {
    const m = this.me, now = this.srvNow();
    if (now < m.slideCd || (this.view && this.view.sub !== 'live')) return;
    const [ax, az] = this.aimDir();
    const f = fAim != null ? fAim : Math.atan2(az, ax);
    m.slide = { t0: now, x0: m.x, z0: m.z, dx: Math.cos(f), dz: Math.sin(f) };
    m.f = f;
    m.slideCd = now + (HS.SLIDE_T + HS.SLIDE_REC) * 1000 + 260;
    this.sendQ('s', { t: Math.round(now), x: HS.r4(m.x), z: HS.r4(m.z), f: HS.r4(f) });
    this.snd.fx('slide');
    vibrate(10);
  }
  doCall() {
    const now = performance.now();
    if (now - this.lastCall < 800) return;
    this.lastCall = now;
    this.sendQ('call', {});
    this.snd.fx('call');
  }

  /* ---------- sunucudan gelen durum ---------- */
  emoIdx(pid) { return this.ents.findIndex((e) => e.id === pid); }
  emoAnchor(pid) {
    const i = this.emoIdx(pid), e = this.ents[i];
    if (!e || !this.X) return null;
    const pose = this.rpOn ? this.drawPose(e, this.rp) : null;
    if (this.rpOn && !pose) return null;
    const x = pose ? pose.x : e.rx, z = pose ? pose.z : e.rz;
    if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
    const p = this.project(x, 2.12, z);
    if (!p || p[0] < 0 || p[0] > this.vw || p[1] < 30 || p[1] > this.vh) return null;
    // Etiketin yanında kal, kamera ortadan geçerken yön değiştirme.
    const gap = Math.ceil((e.lblW || 60) * 0.53) + 28;
    let side = e.emoSide || (e.team === 0 ? -1 : 1);
    if (p[0] + side * gap < 32 || p[0] + side * gap > this.vw - 32) side = -side;
    e.emoSide = side;
    // Ortak animasyon 2,7 sn boyunca 22 px/sn yükselir. Skorun altında yer bırak.
    const minY = (this.vw > this.vh ? 46 : 92) + 46 + 60;
    return [p[0] + side * gap, clamp(p[1], minY, this.vh - 10)];
  }
  emoName(pid) {
    const e = this.ents.find((x) => x.id === pid);
    if (e) return e.n;
    const sb = (this.view?.scoreboard || []).find((x) => x.id === pid);
    return sb ? sb.nickname || '' : '';
  }
  update(root, ctx) {
    this.ctx = ctx;
    if (root && root.dataset.hs !== '1') { root.dataset.hs = '1'; root.innerHTML = '<p class="py-16 text-center">⚽</p>'; }
    let v = ctx.view;
    const prev = this.view;
    // Geç gelen bir görüntü skoru ve top yolunu geriye sarmasın.
    if (v?.srv < prev?.srv && (v.phase === 'play' || prev?.phase === 'play')) return;
    // Kadrosuz paket yalnızca aynı maçın doğrulanmış kadrosuyla işlenir.
    if (v?.phase === 'play' && !v.T && v.rv != null) {
      if (!prev?.T || prev.rv !== v.rv || prev.startAt !== v.startAt) return;
      v = { ...v, T: prev.T };
    }
    this.view = v;
    if (v && this.emo) this.emo.sync(v.emo, ctx.serverNow());
    if (!v) return;
    this.el.ex.style.display = ctx.isHost && v.phase !== 'final' ? '' : 'none';
    if (v.T && (v.T !== prev?.T || v.me !== prev?.me)) this.syncRoster(v);
    if (prev && prev.phase !== 'play' && v.phase === 'play') this.evSeen = 0;
    this.surface = v.surface || 0;
    if (v.drill || prev?.drill) this.syncDrill(v, prev);
    // Oda bilgisi güncellenirken son oyun paketi tekrar çizilebilir.
    // Bu çizim tek başına bağlantının geri geldiğini göstermez.
    if (v.phase === 'play' && this.lastPacket !== ctx.view) this.ingest(v);
    this.lastPacket = ctx.view;
    if (!prev || prev.phase !== v.phase) this.onPhase(prev, v);
    const intro = v.phase === 'play' && v.sub === 'intro';
    const goal = v.phase === 'play' && v.sub === 'goal';
    this.el.wrap.classList.toggle('playbreak', intro || goal || (v.phase === 'play' && v.sub === 'end'));
    this.el.wrap.classList.toggle('celebration', goal);
    // Tek kişilik maçta sevinçten tekrara geçerken düğme parmağın altından kaymasın.
    const soloGoal = goal && v.skipGoal != null && this.meI >= 0;
    if (this.el.skipGoal.hidden === soloGoal) this.el.skipGoal.hidden = !soloGoal;
    if (this.el.replaySkip.hidden !== soloGoal) this.el.replaySkip.hidden = soloGoal;
    if (!goal && prev?.sub === 'goal') {
      clearTimeout(this.gmT);
      this.el.gmsg.textContent = this.el.gfx.textContent = this.el.nextKO.textContent = '';
      this.endReplay();
    }
    if (intro !== !!this.introOn) {
      this.showIntro(intro, v);
      this.lineupPending = intro && prev?.phase === 'ready';
    }
    this.panel();
    // Rastgele hava için lobi sayacı yerine gerçek maç başlangıcını bekle.
    if (this.X && !this.lost && (v.phase !== prev?.phase || v.opt?.wx !== prev?.opt?.wx ||
        (v.phase === 'play' && v.startAt !== prev?.startAt))) {
      this.primeWeather();
    }
    if (v.phase === 'play' && v.sub === 'live' && v.B && v.B.id !== prev?.B?.id && this.meI >= 0) this.queueButtons();
  }
  syncDrill(v, prev) {
    const d = v.drill, el = this.el, bar = el.drill;
    const reset = v.rs !== prev?.rs || !d;
    if (!reset && d.result === prev?.drill?.result && d.move === prev?.drill?.move) return;
    el.wrap.classList.toggle('training', !!d);
    el.wrap.classList.toggle('done', !!d?.result);
    bar.hidden = !d;
    el.pb.classList.toggle('cue', !!d && d.kind !== 'pass');
    el.sbt.classList.toggle('cue', d?.kind === 'pass');
    if (reset) {
      this.onBlur();
      this.snaps.length = 0;
      this.seg = this.pred = this.drib = this.actSeg = null;
      this.me.wind = this.me.slide = this.me.skill = this.me.airK = null;
      Object.assign(this.me, { kickAt: -1e9, tkAt: 0, tkCd: 0, slideCd: 0, trip: 0, noTouch: 0, stam: 1 });
      this.ball.key = ''; this.ball.trail.length = 0;
      if (d) {
        const owner = v.P[v.B.own] || v.P[v.me];
        this.ball.x = owner[0] + HS.FOOT * Math.cos(owner[2]);
        this.ball.z = owner[1] + HS.FOOT * Math.sin(owner[2]);
        this.ball.y = BR;
      }
      this.ball.ox = this.ball.oy = this.ball.oz = 0;
      this.cam.init = false;
      this.ents.forEach(e => {
        e.rx = undefined; e.av = null; e.kickAt = e.rcvAt = e.airAt = -1e9;
      });
      el.toastk.classList.remove('on');
    }
    if (!d) return;
    const steps = {
      pass: ['1/3 · Yerden pas', 'Takım arkadaşına pas ver. PAS’a kısa dokun.'],
      curl: ['2/3 · Falsolu gol', 'ŞUT’tan sağa veya sola kaydırıp bırak.'],
      defend: ['3/3 · Bire bir savunma', 'Rakip yaklaşınca MÜDAHALE’ye dokun.']
    };
    const tips = {
      received: 'Takım arkadaşına ulaştı.', ground: 'Topu yerden gönder. PAS’a kısa dokun.',
      missPass: 'Pas hedefi bulmadı. Çubuğu arkadaşına yönelt.',
      goal: 'Gol oldu.', straight: 'Gol oldu. Bu kez ŞUT’tan yana kaydır.',
      wide: 'Kale dışına gitti. Çubuğu bırakıp yana kaydır.',
      won: 'Topu rakibin ayağından aldın.', past: 'Rakip geçti. Bir adım önce müdahale et.',
      late: 'Rakibin önüne geçip yakınken dokun.'
    };
    const moves = { pass: 'Pas', lob: 'Havadan pas', shot: 'Şut', curl: 'Falsolu şut', tackle: 'Müdahale' };
    const [title, hint] = steps[d.kind];
    const move = moves[d.move] || '';
    if (d.result) { this.onBlur(); this.me.vx = this.me.vz = 0; }
    bar.classList.toggle('miss', !!d.result && !d.ok);
    bar.querySelector('strong').textContent = title + (d.result ? d.ok ? '  ✓' : ' · Tekrar dene' : '');
    bar.querySelector('span').textContent = d.result ? (move ? move + ' · ' : '') + tips[d.result] : move || hint;
    bar.querySelector('[data-train="next"]').textContent = d.kind === 'defend' ? 'Başa dön' : 'Sonraki';
  }
  syncRoster(v) {
    const key = JSON.stringify(v.T) + '|' + v.me;
    if (key === this.rKey) return;
    this.rKey = key;
    const old = new Map(this.ents.map((e) => [e.id + '|' + e.team + '|' + e.c + '|' + e.num + '|' + e.kp, e]));
    const used = new Set();
    this.ents = v.T.map(([id, n, team, c, num, kp, bot, look = 0], i) => {
      const k = id + '|' + team + '|' + c + '|' + num + '|' + kp;
      const e = old.get(k) || { id, team, c, num, kp, av: null, mm: null, x: 0, z: 0, f: team ? Math.PI : 0, vx: 0, vz: 0, st: 0, kickAt: -1e9, kickPw: 0, slide: null, lblN: '' };
      used.add(e);
      if (e.mm && (e.look !== look || e.n !== n)) this.freeEnt(e);
      e.look = look;
      e.n = n; e.bot = !!bot; e.i = i;
      return e;
    });
    // Ad ve dayanıklılık son değerleriyle birlikte aynı etikette kalmalı.
    // Antrenman geçişinde yalnız sahadan ayrılanların etiketini kaldır.
    old.forEach((e) => {
      if (used.has(e)) { e.lblDy = null; e.ballLift = 0; e.duelLabel = false; return; }
      e.lbl?.remove();
      this.freeEnt(e);
    });
    this.meI = v.me;
    const me = this.ents[this.meI];
    this.myTeam = me ? me.team : 0;
    if (this.el.settings.open) this.previewLook();
    this.cam.side = this.myTeam === 1 ? -1 : 1;
  }
  syncClock(v) {
    if (!v.pg || !v.srv) return;
    const r = Date.now(), [c, rcv] = v.pg;
    if (this.pgLast === c) return;
    this.pgLast = c;
    const rtt = (r - c) - (v.srv - rcv);
    if (!(rtt >= 0 && rtt < 3000)) return;
    this.rttMin = Math.min(this.rttMin + 2, rtt);
    const sample = ((rcv - c) + (v.srv - r)) / 2;
    if (rtt <= this.rttMin * 1.3 + 8) {
      if (!this.clkOk) { this.off = sample; this.clkOk = true; }
      else this.off += (sample - this.off) * 0.2;
    }
    this.rtt = rtt;
  }
  setStalled(value) {
    if (this.stalled === value) return;
    this.stalled = value;
    this.syncTries = 0;
    this.syncNext = 0;
    this.syncEarliest = 0;
    this.syncWake = false;
    this.syncInterruption();
  }
  // Ağ döndüğünde görüntü hâlâ kapalı olabilir. İki durum da
  // düzelmeden dokunmayı açma veya eski vuruşu uygulama.
  syncInterruption() {
    const blocked = !!(this.stalled || this.lost);
    this.el.link.hidden = !blocked;
    this.el.retry.hidden = true;
    this.el.wrap.classList.toggle('stalled', blocked);
    this.el.wrap.classList.toggle('no-field', !!this.lost);
    if (blocked) {
      this.el.linkText.textContent = this.lost ? 'Saha görüntüsü yenileniyor…' : 'Bağlantı bekleniyor…';
      this.onBlur(this.lost ? undefined : this.lastStateAt);
      this.me.wind = this.pred = null;
      this.me.vx = this.me.vz = 0;
    }
  }
  checkLink(now) {
    const v = this.view;
    if (v?.phase !== 'play' || v.drill?.result || now - this.lastStateAt < LINK_TIMEOUT) return;
    this.setStalled(true);
    // Sonuçta sunucu döngüsü durur. Son paket kaçtıysa durumu yeniden iste.
    if (now < this.syncNext) return;
    if (this.syncTries < SYNC_DELAYS.length) {
      this.syncWake = false;
      this.syncEarliest = now + LINK_TIMEOUT;
      this.syncNext = now + SYNC_DELAYS[this.syncTries++];
      this.sendQ('sync');
    } else if (this.syncWake) {
      this.retrySync(now);
    } else if (!this.lost && this.el.retry.hidden) {
      this.el.linkText.textContent = 'Yanıt alınamadı';
      this.el.retry.hidden = false;
    }
  }
  // Sonuç kaybolduysa maç saati artık yeni paket üretmez. Otomatik
  // denemeler bitince dokunuş ve ağ dönüşü aynı bekleme süresini paylaşır.
  retrySync(now, resumed = false) {
    if (!this.stalled || this.dead || this.view?.phase !== 'play' || this.view.drill?.result) return;
    // Ağ veya sekme geri geldiğinde uzun beklemeyi kısalt. Son otomatik
    // isteğin yanıt süresi dolmadıysa dönüşü bir kez hatırla. Yeni durum
    // gelirse setStalled(false) bu isteği gönderilmeden iptal eder.
    if (resumed && this.syncEarliest) {
      this.syncNext = this.syncEarliest;
      this.syncWake = true;
    }
    // Ağ görüntüden önce dönebilir. Bekleyen isteği saha açılınca tüket.
    if (this.lost || document.hidden || this.syncTries < SYNC_DELAYS.length || now < this.syncNext) return;
    this.syncNext = now + LINK_TIMEOUT;
    // Elle gönderim çevrimdışı kalmışsa dönüşte bir şans daha ver.
    // Aynı dönüşün ikinci bildirimi yeniden deneme zinciri başlatmasın.
    this.syncEarliest = this.syncWake ? 0 : this.syncNext;
    this.syncWake = false;
    this.el.retry.hidden = true;
    this.el.linkText.textContent = 'Maç bilgisi alınıyor…';
    this.sendQ('sync');
  }
  ingest(v) {
    const now = performance.now();
    const gap = this.stalled || (this.lastStateAt && now - this.lastStateAt >= LINK_TIMEOUT);
    // Uzun bir kare hem paketleri hem de ilk dokunuşu bekletebilir. Basılı
    // tuşları yine iptal et. Kontrol ve top aynı kaldıysa henüz işlenmemiş
    // hareketlerin süresini son paketten itibaren ölçmeye izin ver.
    const queuedSince = gap && !this.lost && this.me.ctl && v.ctl && this.rs === v.rs &&
      v.B && this.seg?.id === v.B.id && this.seg.own === this.meI ? this.lastStateAt : undefined;
    this.setStalled(false);
    this.syncClock(v);
    this.lastStateAt = now;
    // Bağlantı kesildiğinde yapay zekâ hareket etmiş olabilir. Eski konumu geri gönderme.
    // Gönderim tek başına kontrol onayı değildir. Paket ulaşmazsa yeni konumdan tekrar denensin.
    const pending = this.takeAt != null;
    const expired = pending && v.ctl === 0 && now - this.takeAt >= LINK_TIMEOUT;
    if (gap || expired || (this.me.ctl && v.ctl === 0)) {
      this.takeAt = null;
      this.sentOnce = false; this.lastMove = null; this.tipShown = false;
      this.onBlur(queuedSince);
      this.me.slide = this.me.wind = this.me.skill = this.pred = null;
      this.me.trip = this.me.noTouch = 0;
      this.me.kickAt = this.me.airAt = -1e9;
      const p = v.P?.[this.meI];
      if (p) Object.assign(this.me, { x: p[0], z: p[1], f: p[2], vx: 0, vz: 0 });
      this.snaps.length = 0;
      this.sendT = 0;
      if (gap) {
        this.endReplay();
        this.ballT = this.leadIn = this.actSeg = this.drib = null;
        this.ball.key = '';
        this.ball.ox = this.ball.oy = this.ball.oz = 0;
        this.ball.trail.length = 0;
        this.evSeen = -1;
        this.cam.init = false;
        for (const e of this.ents) { e.rx = undefined; e.dive = e.savePlan = null; }
      }
    }
    if (v.P) {
      // Duran top yeni bir dizilişle başlar. Faul konumundan işarete
      // kaydırmak hem ilk vuruşu hem de kaydın başını yanlış gösterir.
      if (v.rs !== this.rs && v.sp && (v.sub === 'pen' || v.sub === 'fk')) {
        this.snaps.length = 0;
        for (const e of this.ents) e.rx = undefined;
        Object.assign(this.ball, { key: '', x: v.sp.x, y: BR, z: v.sp.z, ox: 0, oy: 0, oz: 0 });
        this.ball.trail.length = 0;
      }
      this.snaps.push({ t: v.srv || this.srvNow(), P: v.P, sl: v.sl });
      if (this.snaps.length > 24) this.snaps.shift();
    }
    if (v.rs !== this.rs) {
      this.rs = v.rs;
      this.ballT = this.leadIn = this.saveSound = null;
      const p = v.P && v.P[this.meI];
      if (p) { Object.assign(this.me, { x: p[0], z: p[1], f: p[2], vx: 0, vz: 0, slide: null }); }
      this.pred = null;
      this.onBlur();
    }
    if (v.tr && v.tr > this.srvNow()) this.me.trip = v.tr;
    if (this.takeAt != null && v.ctl === 1) {
      this.takeAt = null;
      this.tipShown = true;
      if (v.sub === 'live' && !this.rpOn) this.tip('Kontrol sende', 1300);
    }
    this.me.ctl = v.ctl ? 1 : 0;
    if (v.B && (!this.seg || v.B.id !== this.seg.id)) this.onSeg(v.B);
    else if (v.B) this.seg.nx = v.B.nx;
    this.kp = v.kp || [null, null];
    this.events(v.ev || []);
  }
  onSeg(B) {
    const prev = this.seg;
    // İki çizim arasında top kaybedilip geri alınsa bile eski dokunuşu taşıma.
    if (prev && B.id !== prev.id) {
      // Bot vuruştan önce haber verir. Uyarı yalnız aynı oyuncunun
      // hazırlıktan pasa geçişinde sürer, ilk temasta sona erer.
      if (prev.own !== B.by || !this.teammatePass(B)) this.ptAt = -1e9;
      this.tkQ = 0;
      this.shotCandidate = null;
      this.cancelAirPrep();
      if (B.own !== this.meI) {
        this.cancelShot();
        this.quickPass = this.thruAt = this.me.wind = null;
        if (this.passHold) this.cancelPass();
      }
      if (B.own >= 0 && this.ents[B.own]?.team === this.myTeam) {
        this.mark = null;
        this.press = false;
      }
    }
    // başkası topu aldı: gelen topun o andaki yüksekliğine göre ilk dokunuş hareketi
    if (B.own >= 0 && B.own !== this.meI && prev && prev.own < 0 && prev.s && this.trk) {
      const e = this.ents[B.own];
      if (e && !e.kp && e.rx !== undefined) {
        const b = this.trk.at(B.t0, this.B9 || (this.B9 = new Array(7).fill(0)));
        if (Math.hypot(b[3], b[5]) > 2.2 || b[1] > 0.45) { e.rcvAt = B.t0; e.rcvH = b[1]; e.rcvS = Math.cos(e.rf) * (b[2] - e.rz) - Math.sin(e.rf) * (b[0] - e.rx) > 0 ? 1 : -1; }
      }
    }
    // Paket görüntüden önce gelirse önceki yol temas karesine kadar sürer.
    // Giriş ve müdahale tahmini her zaman en yeni sunucu yolunu kullanır.
    const save = B.k === 'parry' || B.k === 'catch';
    this.leadIn = null;
    if (prev && B.t0 > prev.t0 && (save || (B.by !== this.meI && KICKS[B.k] > 0))) {
      this.leadIn = { seg: prev, trk: prev.s ? this.trk : null };
      if (prev.s && B.s) this.trk = new HS.Track();
    }
    if (save) {
      const e = this.ents[B.by], pl = this.kp[e?.team];
      if (e && pl?.t1 === B.t0 && pl.seg === prev?.id) e.savePlan = pl;
    }
    this.seg = B;
    this.controlSoundAt = 0;
    // Sekme anı 300 ms geriye alınabilir. Sunucu yeniden kontrolü işlemi
    // yaptığı andan itibaren 280 ms kilitler. İlk paketi esas al, eski
    // bir sekmeyi yeniden bağlanınca baştan kilitleme.
    this.reclaimAt = B.k === 'defl' && B.by === this.meI
      ? Math.min(this.view.srv ?? B.t0, B.t0 + 300) + 280 : 0;
    // Müdahalede top boşa çıkar. Sunucunun iki oyuncu için uyguladığı
    // beklemeyi temas anından başlat. Arada paket kaybolduysa önceki
    // sahibin topu kaybeden oyuncu olduğunu varsayma.
    if (B.k === 'poke' || B.k === 'tackle') {
      const slide = B.k === 'tackle';
      if (B.by === this.meI) this.reclaimAt = B.t0 + (slide ? 150 : 120);
      else if (prev?.own === this.meI && B.id === prev.id + 1) this.reclaimAt = B.t0 + (slide ? 750 : 350);
    }
    if (B.s) this.trk.set(B, this.surface);
    if (B.s && B.by >= 0 && B.by !== this.meI && KICKS[B.k] > 0) {
      const e = this.ents[B.by];
      if (e) {
        e.contactAt = B.t0;
        e.contactPoint = B.s;
        const pw = B.k === 'shot' ? clamp(Math.hypot(B.s[3], B.s[4], B.s[5]) / 27, 0.45, 1) : KICKS[B.k];
        if (B.s[1] >= 0.45 && !e.kp) {
          // havadan vuruş (kafa / vole): temas anı yolun başı
          const lat = Math.cos(e.rf) * (B.s[2] - e.rz) - Math.sin(e.rf) * (B.s[0] - e.rx);
          e.airAt = B.t0; e.airK = B.s[1] > HS.REACH_Y ? 'hd' : 'vo'; e.airY = B.s[1]; e.airPw = pw; e.airJ = lat > 0 ? 0 : 1; e.kickAt = -1e9;
        } else {
          e.airK = null;
          const chip = B.k === 'shot' && B.s[4] > 5 && Math.hypot(B.s[3], B.s[5]) < 16.8;   // aşırtma: kaşıkla vurur
          e.kickAt = B.t0; e.kickK = B.k === 'clear' ? 'shot' : chip ? 'lob' : B.k; e.kickPw = chip ? 0.62 : pw;
        }
      }
    }
    const p = this.pred;
    if (p) {
      if (p.kind === 'kick') {
        if (B.by === this.meI && B.k === p.k && B.s) this.pred = null;
        else if (B.own === this.meI) { /* önce sahiplik onaylandı: vuruş yolda */ }
        else if (B.id > p.base) this.pred = null;
      } else if (p.kind === 'own') {
        if (B.own === this.meI || B.id > p.base) this.pred = null;
      }
    }
  }
  events(L) {
    const first = this.evSeen < 0;
    for (const e of L) {
      const [seq, type] = e;
      if (seq <= this.evSeen) continue;
      this.evSeen = seq;
      if (first) continue;
      this.onEvent(type, e.slice(2));
    }
    if (first && !L.length) this.evSeen = 0;
  }
  // Kamera yönü değiştiğinde de soldaki darbe soldan duyulsun.
  pitchFx(name, power = 1, x = this.ball.x, z = this.ball.z) {
    const pos = this.X && this.vw && this.project(x, 0.5, z);
    const pan = pos ? (2 * pos[0] / this.vw - 1) : this.cam.side * x / HX;
    this.snd.fx(name, power, clamp(pan * 0.84, -0.84, 0.84));
  }
  // Yerel vuruş anında duyulur. Uzak ses ve tepkiyi topun gösterildiği kareye sakla.
  onEvent(type, a, ready = false) {
    const seg = this.seg, save = type === 'sv';
    if (!ready && seg && seg.by === a[0] && (save ? seg.k === a[1] :
        a[0] !== this.meI && KICKS[seg.k] > 0 && ['k', 'vo', 'hd', 'ft'].includes(type))) {
      this.contactEvents.push({ type, a, at: seg.t0 });
      return;
    }
    const me = this.meI, nm = (i) => (this.ents[i] ? this.ents[i].n.replace(/\s*[\u{1F916}\u{1F9E4}]\s*$/u, '') : '');
    if (type === 'k') {
      const [i, kind, sp] = a;
      const fx = kickSound(kind), power = clamp((sp || 10) / 28, 0, 1);
      this.lastStrike = { fx, power, at: performance.now() };
      if (i !== me) this.pitchFx(fx, power * (this.near(i) ? 1 : 0.6), this.ents[i]?.rx, this.ents[i]?.rz);
      if (kind === 'shot') { this.shotAt = performance.now(); this.shotBy = i; }
    } else if (type === 'g') {
      const [team, sc, as, own, s0, s1] = a;
      clearTimeout(this.tkT); this.el.toastk.classList.remove('on');
      this.goalFx(team, sc, as, own, s0, s1);
    } else if (type === 'sv') {
      const [i, r] = a;
      this.saveAt = performance.now();
      if (performance.now() - (this.shotAt || -1e9) < 2400) this.react = { i: this.shotBy ?? -1, at: performance.now() + 200 };
      if (this.saveSound !== seg?.id || seg?.by !== i) this.pitchFx('save');
      if (r !== 'smother') this.toastK(r === 'catch' ? `🧤 ${esc(nm(i))} tuttu!` : `🧤 Kurtarış! ${esc(nm(i))}`);
      this.shake = Math.max(this.shake, 0.18);
    } else if (type === 'fo') {
      const [i, j, k, card] = a;
      this.snd.fx('whistle', 0.75);
      this.snd.fx('foul', card ? 1 : k === 'pen' ? 0.75 : 0.15);
      vibrate([30, 40, 30]);
      this.shake = Math.max(this.shake, 0.1);
      this.msg('FAUL', 'big');
      if (j === me) this.toastK(k === 'pen' ? '🎯 Penaltı kazandın!' : '🙌 Faul aldın: serbest vuruş senin', 1600);
      else if (i === me) this.toastK(k === 'pen' ? '😱 Ceza alanında faul: penaltı!' : '🛑 Faul yaptın', 1500);
      const e = this.ents[i];
      if (card && this.ref) this.ref.card = performance.now() + 900;
      if (card && e) {
        const nm = esc(e.n.replace(/\s*[\u{1F916}\u{1F9E4}]\s*$/u, ''));
        clearTimeout(this.gmT);
        this.el.gmsg.innerHTML = `<div class="lt yc"><div class="a"><i class="card"></i></div><div class="b"><b>${e.num} ${nm}</b><small>SARI KART · ${e.team ? 'MAVİLER' : 'KIRMIZILAR'}</small></div></div>`;
        this.gmT = setTimeout(() => { if (!this.dead) this.el.gmsg.innerHTML = ''; }, 3000);
      }
    } else if (type === 'sk') {
      const [i, k, side, f0, ex, t0, nf] = a, e = this.ents[i];
      if (e && i !== me) e.sk = { k, side, f0, ex, t0: t0 || this.srvNow() - 60 };
      if (i === me && nf > 0) this.toastK(k === 'step' ? '🌀 Makas! Rakip ters yöne yattı' : k === 'drag' ? '🌀 Topu çekip döndün, rakip boşa geçti' : '🌀 Yana çektin, rakip geçildi', 1100);
      if (i !== me && this.near(i)) this.pitchFx('tap', 0.7);
    } else if (type === 'hd' || type === 'vo' || type === 'ft') {
      const [i] = a;
      this.shotAt = performance.now(); this.shotBy = i;
      this.lastStrike = { fx: type === 'hd' ? 'head' : 'kick', power: 0.8, at: performance.now() };
      if (i !== me) {
        this.pitchFx(this.lastStrike.fx, this.near(i) ? 0.8 : 0.45);
        if (type !== 'ft' && this.near(i)) this.toastK(`${type === 'hd' ? '🎯 Kafa' : '💥 Vole'} · ${esc(nm(i))}`, 900);
      }
    } else if (type === 'd') this.pitchFx('touch');
    else if (type === 'sl') { if (a[0] !== me && this.near(a[0])) this.snd.fx('slide'); }
    else if (type === 'st') { const e = this.ents[a[0]]; if (e && a[0] !== me) e.tkAt = this.srvNow() - INTERP; if (a[0] !== me && this.near(a[0])) this.snd.fx('tackle'); }
    else if (type === 'stw') {
      const [i, j] = a;
      if (j === me) { this.toastK('😬 Topu kaptırdın'); vibrate([20, 30, 20]); }
      else if (i === me) { this.toastK('🦶 Temiz müdahale!'); vibrate(15); }
    } else if (type === 'tk' || type === 'pk') {
      const [i, j] = a;
      this.pitchFx(type === 'tk' ? 'tackle' : 'touch');
      // Geç ulaşan müdahale ile ilk kontrol bir kareye sığarsa aynı
      // temas sesini iki kez çalma. Topu alma isteğini geciktirme.
      if (type === 'pk' && i === me && seg?.k === 'poke' && seg.by === me) {
        this.controlSoundAt = this.srvNow() + 1000 / 30;
      }
      if (j === me) { this.toastK(type === 'tk' ? '😵 Kayarak topu aldılar!' : '😬 Topu kaptırdın'); vibrate([20, 30, 20]); }
      else if (i === me) { this.toastK(this.seg?.own === me ? '🦵 Topu kaptın!' : '🦵 Müdahale başarılı!'); vibrate(15); }
    } else if (type === 'w') {
      const [k] = a;
      if (k === 'start') { this.snd.fx('whistle', 0.55); this.snd.fx('kickoff'); this.msg('BAŞLAMA VURUŞU', 'gold'); vibrate(30); }
      else if (k === 'ko') this.snd.fx('whistle', 0.3);
      else if (k === 'gg') { this.snd.fx('whistle', 0.7); this.msg('ALTIN GOL!', 'big gold'); this.tip('İlk golü atan kazanır', 2600); }
      else if (k === 'end') { this.snd.fx('whistleEnd'); this.msg('MAÇ BİTTİ', 'big'); }
      else if (k === 'fk' || k === 'pen') {
        this.snd.fx('whistle', 0.35);
        const mine = this.seg && this.seg.own === me, sp = this.view && this.view.sp;
        this.msg(k === 'pen' ? 'PENALTI' : 'SERBEST VURUŞ', k === 'pen' ? 'big gold' : 'mid');
        if (mine) this.tip(k === 'pen' ? '🎯 Köşeyi seç: joystick ile nişan al · ŞUT (dokun: plase, basılı tut: sert)' : '🎯 Nişan al: ŞUT (dokun: plase) · PAS · ARA PAS', 3600);
        else if (sp && sp.t !== this.myTeam && k === 'fk' && Math.hypot(-HS.dirOf(this.myTeam) * HX - sp.x, sp.z) < 18) this.tip('Kalene yakın serbest vuruş: baraj kuruldu', 2200);
      }
    } else if (type === 'pt') {
      if (a[0] === me && (this.mateOwns() || this.teammatePass(seg))) {
        this.ptAt = performance.now();
        this.snd.fx('up');
      }
    }
  }
  near(i) {
    const e = this.ents[i];
    if (!e) return false;
    return Math.hypot(e.rx - this.cam.tx, e.rz - this.cam.tz) < 22;
  }
  goalFx(team, sc, as, own, s0, s1) {
    const mine = team === this.myTeam;
    const nm = (i) => (this.ents[i] ? esc(this.ents[i].n.replace(/\s*[\u{1F916}\u{1F9E4}]\s*$/u, '')) : '');
    const v = this.view, player = this.ents[sc];
    const teamName = team ? 'MAVİLER' : 'KIRMIZILAR';
    this.el.nextKO.textContent = '';
    const minute = v.gg ? 'ALTIN GOL' : `${clamp(Math.floor(v.opt.dur - (v.cl || 0) / 60000) + 1, 1, v.opt.dur)}′`;
    const who = player ? `${own ? '' : player.num + ' · '}${nm(sc)}${sc === this.meI ? ' (Sen)' : ''}` : teamName;
    const detail = own ? 'Kendi kalesine' : this.ents[as] ? `Asist · ${nm(as)}` : teamName;
    this.el.replayName.innerHTML = own ? `${who} · Kendi kalesine` : who;
    this.el.gfx.innerHTML = `<div class="gflash t${team}"></div>`;
    this.el.gmsg.innerHTML = `<div class="lt t${team}" role="status">
      <div class="a">GOL<small>${minute}</small></div>
      <div class="b"><b>${who}</b><small>${detail}</small></div>
      <div class="result"><b>${s0 ?? v.sc[0]}</b>–<b>${s1 ?? v.sc[1]}</b></div></div>`;
    clearTimeout(this.gmT);
    this.gmT = setTimeout(() => {
      if (this.dead) return;
      this.el.gmsg.textContent = ''; this.el.gfx.textContent = '';
      if (v.gg || (v.opt.target && v.sc[team] >= v.opt.target)) this.el.nextKO.textContent = 'Galibiyet golü';
      else if (v.cl > 0) this.el.nextKO.textContent = `Santra · ${TEAM[1 - team].ns}`;
    }, 3200);
    this.snd.fx('goal');
    vibrate(mine ? [40, 40, 80] : 30);
    this.shake = 0.6;
    const gx = (team === 0 ? 1 : -1) * (HX + 0.6);
    this.confetti(gx, 1.2, 0, team);
    // Aynı takım tekrar gol attığında ölçüm yapmadan animasyonu yeniden başlat.
    const score = team === 0 ? this.el.s0 : this.el.s1;
    const pop = score.classList.contains('pop') ? 'popAlt' : 'pop';
    for (const el of [this.el.s0, this.el.s1]) el.classList.remove('pop', 'popAlt');
    score.classList.add(pop);
    this.goalAt = performance.now();
    this.goalTeam = team;
    this.startReplay(team);
  }
  onPhase(prev, v) {
    // bekleme ve sonuç ekranında hafif müzik; maç sırasında yalnız saha sesi (düdük, top, seyirci)
    try { this.snd.music(v.phase === 'ready' || v.phase === 'final' ? 'idle' : null); } catch { /* yok say */ }
    if (v.phase !== 'play') {
      this.setStalled(false);
      this.lastStateAt = 0;
      this.takeAt = null;
    }
    if (v.phase === 'ready') {
      this.sendQ('physics', { version: 3 });
      if (v.opt?.target != null && (v.T?.[v.me]?.[7] || 0) !== this.look) this.sendQ('look', { code: this.look });
      this.lastMove = null; this.sentOnce = false;
      this.evSeen = -1; this.snaps = []; this.seg = null; this.pred = null;
      this.contactEvents.length = 0;
      this.ballT = this.leadIn = this.saveSound = null;
      this.el.gmsg.innerHTML = ''; this.el.gfx.innerHTML = ''; this.endReplay();
      clearTimeout(this.gmT);
      this.el.nextKO.textContent = '';
      this.lastBeep = 0; this.ptAt = -1e9; this.lastStrike = null;
      this.netHits = [null, null]; this.netSeen = null; this.netSoundAt = null;
      for (const e of [this.el.msg, this.el.tip, this.el.toastk]) e.classList.remove('on');
    }
    if (v.phase === 'play' && (!prev || prev.phase !== 'play')) { this.cam.init = false; this.usedJoy = false; this.tipShown = false; }
    if (v.phase === 'final') { this.snd.fx(v.win === this.myTeam ? 'win' : 'down'); this.onBlur(); }
  }
  msg(text, cls = '') {
    const el = this.el.msg;
    el.textContent = text;
    el.classList.toggle('gold', cls.includes('gold'));
    el.classList.add('on');
    clearTimeout(this.msgT);
    this.msgT = setTimeout(() => el.classList.remove('on'), 1150);
  }
  showIntro(on, v) {
    this.introOn = on;
    this.el.wrap.classList.toggle('intro', on);
    const el = this.el.intro;
    // İlk 3B kare uzun sürse bile iki kadro ilk boyamada okunabilsin.
    el.classList.toggle('instant', on && this.q?.lv >= 4);
    if (!on) { el.textContent = ''; return; }
    const side = (t) => {
      const players = this.ents.filter((e) => e.team === t).sort((a, b) => (a.kp - b.kp) || a.num - b.num);
      const rows = players.map((e) => {
        const me = e.i === this.meI, name = esc(e.n.replace(/\s*[\u{1F916}\u{1F9E4}]\s*$/u, ''));
        return `<li class="${me ? 'me' : ''}"><b>${e.num}</b><span>${name}</span>${e.kp ? '<i>KL</i>' : me ? '<i>SEN</i>' : ''}</li>`;
      }).join('');
      return `<section class="lineup t${t}"><h3><i></i>${TEAM[t].ns.toLocaleUpperCase('tr')}</h3><ol class="ilu">${rows}</ol></section>`;
    };
    const sky = ['Açık', 'Yağmur', 'Kar'][this.weather()];
    el.innerHTML = `<div class="ihd"><b>NFC DÜNYASI ARENA</b><span>${v.N}’e ${v.N}</span><span>${v.opt.dur} dk${v.opt.target ? " · " + modeName(v.opt.target) : ""}</span><span>${sky}</span></div>${side(0)}${side(1)}`;
    this.snd.fx('intro');
  }
  toastK(text, ms = 1500) {
    const el = this.el.toastk;
    if (this.view && this.view.sub === 'goal') return;
    el.innerHTML = text;
    el.classList.add('on');
    clearTimeout(this.tkT);
    this.tkT = setTimeout(() => el.classList.remove('on'), ms);
  }
  tip(text, ms = 2200, needsBall = false) {
    const el = this.el.tip;
    el.textContent = text;
    el.classList.add('on');
    clearTimeout(this.tipT);
    this.tipNeedsBall = needsBall;
    this.tipT = setTimeout(() => {
      this.tipNeedsBall = false;
      el.classList.remove('on');
    }, ms);
  }
  updateChipTip(own) {
    // Düğmelerle aynı sahiplik tahminini kullan. Sonradan gelen başka
    // bir ipucunun süresine dokunma.
    if (!own || this.view.sub !== 'live' || this.view.drill || this.rpOn) {
      if (this.tipNeedsBall) {
        clearTimeout(this.tipT);
        this.tipNeedsBall = false;
        this.el.tip.classList.remove('on');
        this.el.tip.textContent = '';
      }
      return;
    }
    if (this.chipTip) return;
    const gx = HS.dirOf(this.myTeam) * HX, m = this.me;
    if (Math.abs(gx - m.x) >= 17) return;
    const kp = this.ents.find(e => e.kp && e.team !== this.myTeam && e.rx !== undefined);
    if (kp && Math.abs(gx - kp.rx) > 2.2 && Math.hypot(kp.rx - m.x, kp.rz - m.z) > 3) {
      this.chipTip = true;
      this.tip('🎈 Kaleci önde: ŞUT’a bas, parmağını yukarı kaydır → aşırtma', 2600, true);
    }
  }

  /* ---------- kendi futbolcun ---------- */
  runStep(dt, ix, iz, inMag, own, tripped, cel) {
    const m = this.me, sub = this.view.sub;
    // depar: joystick sonuna kadar itilince, dayanıklılık bitene dek
    m.spr = inMag > (m.spr ? 0.85 : 0.92) && m.stam > (m.spr ? 0.04 : 0.15) && !this.charge && !m.wind && !tripped && (sub === 'live' || sub === 'ko');
    let spd = (own ? HS.RUN_B : HS.RUN) * (this.charge ? 0.7 : 1) * (m.wind ? 0.4 : 1) * (m.spr ? (own ? 1.1 : 1.18) : 1);
    if (sub === 'end' || (sub === 'goal' && !(cel && cel.i === this.meI))) spd *= 0.8;
    m.stam = clamp(m.stam + (m.spr && Math.hypot(m.vx, m.vz) > 5 ? -dt / 4.2 : dt / (inMag > 0.5 ? 9 : 5)), 0, 1);
    let wx = 0, wz = 0;
    if (!tripped && inMag > 0.02) { const k = inMag; wx = (ix / inMag) * spd * k; wz = (iz / inMag) * spd * k; }
    // İlk adım hızlı, tam ters yöne depar atarken önce ağırlık aktarılır.
    const speed = Math.hypot(m.vx, m.vz);
    const reverse = inMag > 0.1 && m.vx * wx + m.vz * wz < 0;
    const traction = reverse ? 0.95 : 1 - sst(1.2, 6, speed) * (own ? 0.18 : 0.1);
    HS.steer(m, wx, wz, dt, tripped ? 0.3 : traction);
    m.x += m.vx * dt; m.z += m.vz * dt;
    const sp = Math.hypot(m.vx, m.vz);
    if (sp > 0.4 && !tripped && !m.wind) m.f = angLerp(m.f, Math.atan2(m.vz, m.vx), 1 - Math.exp(-(own ? 13 : 16) * dt));
  }
  bodyContact(own, ix, iz) {
    const m = this.me;
    // başkasının içinden geçme; önündeki rakibe doğru koşarken gövde teması hızı keser (topla adamın içinden geçilmez: çalım ya da yön değişikliği gerekir)
    for (let i = 0; i < this.ents.length; i++) {
      if (i === this.meI) continue;
      const e = this.ents[i], dx = m.x - e.rx, dz = m.z - e.rz, d2 = dx * dx + dz * dz;
      if (d2 < 0.9 && d2 > 1e-6 && e.team !== this.myTeam && !e.kp && !m.slide) {
        const d = Math.sqrt(d2), nx = -dx / d, nz = -dz / d, vn = m.vx * nx + m.vz * nz;
        if (vn > 0) { const k = (own ? 0.9 : 0.6) * clamp((0.95 - d) / 0.35, 0, 1); m.vx -= nx * vn * k; m.vz -= nz * vn * k; }
      }
      if (d2 < 0.62 && d2 > 1e-6) {
        const d = Math.sqrt(d2), nx = -dx / d, nz = -dz / d, push = (0.79 - d) * 0.5;
        m.x -= nx * push; m.z -= nz * push;
        if (this.view.sub !== 'live' || m.slide || m.skill) continue;
        // Temasta yalnız öndeki oyuncuya yetişen hız bileşenini kes.
        // Birlikte aynı yöne koşan iki oyuncu birbirini durdurmasın.
        const ahead = Math.max(0, nx * (e.vx || 0) + nz * (e.vz || 0));
        const blocked = nx * m.vx + nz * m.vz - ahead;
        if (blocked <= 0) continue;
        m.vx -= nx * blocked; m.vz -= nz * blocked;
        // Elle yön verilen koşuda takım arkadaşı tam önümüzdeyse
        // kapalı yöndeki hızın bir bölümünü yan adıma aktar.
        if (e.team === this.myTeam && !e.kp && ix * nx + iz * nz > 0.55) {
          const lateral = nx * m.vz - nz * m.vx;
          const intent = nx * iz - nz * ix;
          const side = Math.sign(lateral) || Math.sign(intent) || (nx * m.z > nz * m.x ? -1 : 1);
          const step = Math.hypot(lateral, blocked * 0.75) - Math.abs(lateral);
          m.vx -= nz * side * step; m.vz += nx * side * step;
        }
      }
    }
  }
  stepMe(dt) {
    const v = this.view, m = this.me;
    const used = this.joyUsed;
    this.joyUsed = 0;
    if (!this.playing() || v.drill?.result) return;
    const now = this.srvNow();
    let [ix, iz] = this.inputVec();
    const am = this.assistMove(now);
    if (am) { const l = Math.hypot(am[0], am[1]); if (l > 0.05) { const w = am[2], q = clamp(l / 0.6, 0.35, l > 6 ? 1 : 0.88); ix = lerp(ix, (am[0] / l) * q, w); iz = lerp(iz, (am[1] / l) * q, w); } else if (am[2] >= 1) { ix *= 0.2; iz *= 0.2; } }
    let inMag = Math.min(1, Math.hypot(ix, iz));
    // sunucu senin yerine oynuyorsa (bağlantı / bekleme) konumu sunucudan al; dokununca geri devral
    if (!m.ctl && !this.sentOnce) {
      const p = v.P?.[this.meI];
      if (p) { m.x = p[0]; m.z = p[1]; m.f = p[2]; m.vx = 0; m.vz = 0; }
      if (inMag < 0.05 && !this.press && !this.mark && !m.wind && !m.slide && !this.passHold && !this.charge) return;
    }
    const sub = v.sub;
    if (sub === 'intro') { m.vx = 0; m.vz = 0; return; }
    // gol sevinci: atan sensen köşeye koşarsın (diz üstü kayış / uçak / zıplama), takım arkadaşıysan atana;
    // tekrardan sonra başlama yerine yürürsün. Bu bölüm sinematik: joystick (şut anından basılı kalsa da) yok sayılır.
    const cel = sub === 'goal' ? v.cel : null;
    m.ks = false;
    if (cel) {
      const tg = (now - cel.at) / 1000, mine = cel.i === this.meI;
      ix = 0; iz = 0; inMag = 0;
      {
        let tx = null, tz = null, run = 1;
        if (tg > 6.3) { const sl = this.mySlot(); if (sl) { tx = sl[0]; tz = sl[1]; run = 0.42; } }
        else if (mine && tg < 3.8) { tx = cel.x; tz = cel.z; }
        else if (!mine && cel.t === this.myTeam && tg > 0.45 && tg < 5.6) { const o = this.ents[cel.i]; if (o && o.rx !== undefined) { const a = (this.meI * 2.399) % TAU; tx = o.rx + Math.cos(a) * 1.25; tz = o.rz + Math.sin(a) * 1.25; } }
        if (tx != null) { const dx = tx - m.x, dz = tz - m.z, d = Math.hypot(dx, dz); if (d > 0.45) { const q = run * Math.min(1, d / 1.5); ix = (dx / d) * q; iz = (dz / d) * q; inMag = Math.min(1, Math.hypot(ix, iz)); } }
        if (mine && cel.k === 0 && tg < 3.8 && !this.ksAt && tg > 0.6 && Math.hypot(cel.x - m.x, cel.z - m.z) < 3.4 && Math.hypot(m.vx, m.vz) > 4.0) this.ksAt = now;
      }
      if (mine && this.ksAt && now - this.ksAt < 2600) {
        const k = Math.exp(-dt * 1.5);
        m.vx *= k; m.vz *= k; m.x += m.vx * dt; m.z += m.vz * dt;
        const P = HS.clampP([m.x, 0, m.z]); m.x = P[0]; m.z = P[2];
        m.ks = Math.hypot(m.vx, m.vz) > 0.12 || now - this.ksAt < 2600;
        return;
      }
    } else this.ksAt = 0;
    if (this.quickPass) {
      const q = this.quickPass;
      if (now > q.until || !this.canAct() || (this.seg?.id !== q.id && !this.iOwn())) this.quickPass = null;
      else if (this.iOwn() && !m.wind) {
        this.quickPass = null;
        this.windUp('pass', 0.52, false, 'quick', q.target);
      }
    }
    if (m.wind && now >= m.wind.at) {
      const w = m.wind;
      m.wind = null;
      if (this.iOwn() && this.canAct()) {
        if (w.chip) this.doChip(w.p, w.aim);
        else if (w.kind === 'shot') this.doShot(w.p, w.plase, w.mode, w.aim);
        else if (w.kind === 'thru') this.doThru(w.mode === 'high', w.aim, w.stick);
        else this.doPass(w.kind === 'lob', w.p, w.target, w.mode, w.aim);
      } else m.kickAt = -1e9;
    }
    const own = this.iOwn();
    if (m.slide) {
      const ts = (now - m.slide.t0) / 1000;
      if (ts > HS.SLIDE_T + HS.SLIDE_REC) m.slide = null;
      else {
        const d = HS.slideS(ts), P = HS.clampP([m.slide.x0 + m.slide.dx * d, 0, m.slide.z0 + m.slide.dz * d]);
        const vv = ts < HS.SLIDE_T ? HS.SLIDE_V - HS.SLIDE_DEC * ts : 0;
        m.x = P[0]; m.z = P[2]; m.vx = m.slide.dx * vv; m.vz = m.slide.dz * vv;
      }
    }
    const SKO = this.SKO || (this.SKO = [0, 0, 0, 0, 0]);
    if (m.skill) {
      const k = m.skill, ts = (now - k.t0) / 1000;
      if (ts > HS.SKILL[k.k] || !own || m.trip > now) { m.skill = null; this.drib = null; }
      else {
        HS.skillAt(k.k, ts, k.f0, k.ex, k.side, SKO);
        const wx = Math.cos(SKO[0]) * SKO[1], wz = Math.sin(SKO[0]) * SKO[1];
        const ax = wx - m.vx, az = wz - m.vz, al = Math.hypot(ax, az), amax = HS.ACC * 1.5 * dt;
        if (al > amax) { m.vx += (ax / al) * amax; m.vz += (az / al) * amax; } else { m.vx = wx; m.vz = wz; }
        m.x += m.vx * dt; m.z += m.vz * dt; m.f = SKO[2];
        m.spr = false;
      }
    }
    const manual = !am && !m.wind && !this.charge && !(m.trip > now);
    if (!m.slide && !m.skill) {
      // Geciken karede de ivmeyi ve savunmacıyla teması küçük adımlarla çöz.
      // Şut, topa ilk dokunuş ve ağ iletileri kare başına bir kez değerlendirilir.
      const steps = Math.max(1, Math.ceil(dt * 60 - 0.01));
      // Normal karede ve son adımda güncel yönü kullan. Yardımlı koşu,
      // duran top ve otomatik hareketler kendi yönlerini belirler.
      const history = used && dt > 0.042 && sub === 'live' && !am && !this.keys.size
        ? this.joyChanges : null;
      let cursor = 0;
      for (let i = 0; i < steps; i++) {
        let x = ix, z = iz, mag = inMag;
        if (history && i + 1 < steps) {
          const end = this.lastT - (steps - i - 1) * dt * 1000 / steps;
          while (cursor < used && history[cursor] <= end) cursor += 3;
          if (cursor < used) {
            x = history[cursor + 1] * this.cam.side;
            z = history[cursor + 2] * this.cam.side;
            mag = Math.min(1, Math.hypot(x, z));
          }
        }
        this.runStep(dt / steps, x, z, mag, own, m.trip > now, cel);
        if (i + 1 < steps) this.bodyContact(own, manual ? x : 0, manual ? z : 0);
      }
    }
    if (this.tkQ && performance.now() < this.tkQ) {
      const o = this.oppOwner();
      if (!o) this.tkQ = 0;
      else if (Math.hypot(this.ball.x - m.x, this.ball.z - m.z) < 1.75) { this.tkQ = 0; this.doTackle(); }
    }
    this.bodyContact(own, manual ? ix : 0, manual ? iz : 0);
    // duran top: vurucu topun etrafında döner (nişan), top yerinde kalır; savunma uzak durur; penaltıda herkes yerinde
    const sp = v.sp;
    if ((sub === 'fk' || sub === 'pen') && sp) {
      if (own) {
        const [jx, jz] = this.inputVec();
        if (Math.hypot(jx, jz) > 0.3) m.f = angLerp(m.f, Math.atan2(jz, jx), 1 - Math.exp(-dt * 10));
        m.x = sp.x - Math.cos(m.f) * HS.FOOT; m.z = sp.z - Math.sin(m.f) * HS.FOOT; m.vx = 0; m.vz = 0;
      } else if (sub === 'pen') { m.x -= m.vx * dt; m.z -= m.vz * dt; m.vx = 0; m.vz = 0; }
      else {
        const R = this.myTeam !== sp.t ? 3.5 : 2, dx = m.x - sp.x, dz = m.z - sp.z, d = Math.hypot(dx, dz);
        if (d < R) { m.x = sp.x + (dx / Math.max(0.1, d)) * R; m.z = sp.z + (dz / Math.max(0.1, d)) * R; }
      }
    }
    // başlama vuruşu: rakip yuvarlağın dışında, herkes kendi yarısında
    if (sub === 'ko' && !own) {
      const dir = HS.dirOf(this.myTeam);
      if (m.x * dir > -0.25) m.x = -dir * 0.25;
      if (this.myTeam !== v.kt) { const d = Math.hypot(m.x, m.z), R = CC + 0.45; if (d < R) { m.x = (m.x / Math.max(0.1, d)) * R; m.z = (m.z / Math.max(0.1, d)) * R; } }
    }
    const P = HS.clampP([m.x, 0, m.z]);
    // Kafese yaslanırken dışarı doğru hız birikmesin. Kavisli
    // köşede de duvar boyunca koşuyu ve içeri dönüşü koru.
    if (sub === 'live' && !m.slide && !m.skill) {
      const dx = m.x - P[0], dz = m.z - P[2];
      const outward = m.vx * dx + m.vz * dz;
      if (outward > 0) {
        const k = outward / (dx * dx + dz * dz);
        m.vx -= dx * k; m.vz -= dz * k;
      }
    }
    m.x = P[0]; m.z = P[2];
    // serbest topa değme: kontrol et (ya da hızlıysa sekme) — sunucu onaylar
    const A = (sub === 'live' || sub === 'ko') && !this.pred && now > m.noTouch && !(m.trip > now) ? this.activeSeg(now) : null;
    // ŞUT istendiyse ilk dokunuşta vur (kafa / vole / direkt); kafa için top gelmeden sıçramaya başlar
    const fp = A && A.trk && A.seg.own < 0 && A.seg.id > 0 && !m.slide ? this.wantFirst() : null;
    if (fp != null) {
      const tn = Math.round(now), b = A.trk.at(tn, this.B6);
      if (this.firstReach(b, m.x, m.z)) { this.doFirst(fp, b.slice(0, 7)); return; }
      if (!(m.airAt > now - 600)) {
        const q = this.B8 || (this.B8 = new Array(7).fill(0));
        for (let t = 0.03; t <= 0.33; t += 0.03) {
          A.trk.at(now + t * 1000, q);
          if (q[1] < 0.45 || (q[1] <= HS.REACH_Y && t > 0.22)) continue;
          const px = m.x + m.vx * t, pz = m.z + m.vz * t;
          if (this.firstReach(q, px, pz)) {
            m.airPending = true;
            m.contactPoint = q.slice(0, 3);
            m.airAt = now + t * 1000; m.airK = q[1] > HS.REACH_Y ? 'hd' : 'vo'; m.airY = q[1]; m.airPw = fp;
            m.airJ = Math.cos(m.f) * (q[2] - pz) - Math.sin(m.f) * (q[0] - px) > 0 ? 0 : 1;
            break;
          }
        }
      }
      return;
    }
    if (A && A.trk && A.seg.own < 0 && A.seg.id > 0) {
      // İlk vuruş serbest. Kilit yalnızca topu ayağa alma isteği için.
      if (now < this.reclaimAt) return;
      const b = A.trk.at(now, this.B6);
      const dx = b[0] - m.x, dz = b[2] - m.z;
      const fromMate = A.seg.by >= 0 && A.seg.by !== this.meI && this.ents[A.seg.by] && this.ents[A.seg.by].team === this.myTeam;
      const R = HS.REACH * (fromMate ? 1.22 : 0.98);
      const sid = A.seg.id;
      if (dx * dx + dz * dz < R * R && b[1] < HS.REACH_Y && (this.claimSeg !== sid || performance.now() - this.claimAt > 160)) {
        this.claimSeg = sid; this.claimAt = performance.now();
        this.sendQ('c', { g: sid, t: Math.round(now), x: HS.r4(m.x), z: HS.r4(m.z) });
        const sp = Math.hypot(b[3], b[4], b[5]);
        if (sp <= HS.CTRL_V) {
          this.pred = { kind: 'own', base: sid, at: performance.now() };
          if (now >= (this.controlSoundAt || 0)) this.pitchFx('touch');
          // ilk dokunuş hareketi: topun yüksekliğine ve geldiği yana göre
          m.rcvAt = now; m.rcvH = b[1]; m.rcvS = Math.cos(m.f) * dz - Math.sin(m.f) * dx > 0 ? 1 : -1;
        }
      }
    }
  }
  // tahminler: sunucu yanıt vermediyse vazgeç
  stepPred() {
    const p = this.pred;
    if (p && performance.now() - p.at > (p.kind === 'kick' ? 900 : 600)) this.pred = null;
  }
  canTakeControl() {
    const v = this.view;
    return v?.ctl === 0 && this.playing() && !this.stalled && !this.lost && !this.rpOn && !v.drill &&
      (v.sub === 'live' || this.setP());
  }
  takeControl() {
    if (!this.canTakeControl() || this.sentOnce || document.hidden ||
        performance.now() - this.lastStateAt >= LINK_TIMEOUT) return;
    // İlk dokunuşu iki çizim arasında kaybetme. Eski konumu veya vuruşu yeniden gönderme.
    const p = this.view.P?.[this.meI];
    if (!p) return;
    Object.assign(this.me, { x: p[0], z: p[1], f: p[2], vx: 0, vz: 0 });
    this.net(0, true);
  }
  net(dt, taking = false) {
    if (!this.playing() || document.hidden) return;
    const m = this.me;
    const [ix, iz] = this.inputVec();
    const active = m.ctl || this.sentOnce || Math.hypot(ix, iz) > 0.05 || this.press || this.mark || m.wind || m.slide || this.passHold || this.charge;
    if ((!active && !taking) || this.stalled || performance.now() - this.lastStateAt >= LINK_TIMEOUT) return;
    // Saniyede 15 konum. Örneğin 16 FPS'de iki kare 125 ms sürer.
    // Artan süreyi silmek gönderimi saniyede 8 konuma düşürürdü.
    const period = 1 / 15;
    const waiting = this.sendT >= period;
    this.sendT += dt;
    if (!taking && this.sendT + 1e-9 < period) return;
    const r2 = (x) => Math.round(x * 100) / 100;
    const flags = taking ? 0 : (m.slide ? 1 : 0) | (m.wind ? 2 | (m.wind.kind !== 'pass' ? 4 : 0) : 0) | (m.ks ? 8 : 0);
    const d = [r2(m.x), r2(m.z), r2(m.f), r2(m.vx), r2(m.vz), flags];
    const c = Date.now(), rv = this.view.rv, prev = this.lastMove;
    // Hareketsizken bağlantıyı ve saat ölçümünü canlı tut. İlk hareketi geciktirme.
    if (!taking && !flags && !d[3] && !d[4] && prev && prev.rv === rv && prev.rs === this.view.rs &&
        c >= prev.c && c - prev.c < 400 && d.every((x, i) => x === prev.d[i])) return;
    // Hareketsiz beklemeyi, uzun kareyi veya kontrol devrini telafi etme.
    // Her karede en fazla bir kez, yalnız güncel konumu gönder.
    this.sendT = taking || waiting || dt >= period ? 0 : Math.max(0, this.sendT - period);
    if (!m.ctl && !this.sentOnce) this.takeAt = performance.now();
    this.sentOnce = true;
    this.lastMove = { d, c, rv, rs: this.view.rs };
    this.sendQ('p', { d, c, rv });
  }

  /* ---------- diğerleri (yumuşatılmış) ---------- */
  // Top, vuran oyuncu, kaleci ve ses aynı görüntü zamanını kullanır.
  stepContact(dt) {
    const now = this.srvNow(), B = this.ball;
    const d = this.playing() ? Math.hypot(B.x - this.me.x, B.z - this.me.z) : 99;
    const t = now - INTERP * sst(3, 11, d);
    let tb = Math.max(t, Math.min(this.ballT ?? t, now));
    if (this.leadIn && tb >= this.seg.t0) this.leadIn = null;
    const A = this.leadIn && !this.pred ? this.leadIn : this.activeSeg(tb);
    // İki kare arasındaki teması bir kez tam başlangıç konumunda göster.
    // Kalan birkaç milisaniyeyi sonraki 100 ms içinde geri kazan.
    const path = A?.seg;
    if (path && this.actSeg?.id !== path.id) {
      const age = tb - path.t0;
      const hit = KICKS[path.k] > 0 || path.k === 'parry' || path.k === 'catch';
      this.hitDelay = hit && age > 0 && age < dt * 1000 ? age : 0;
    }
    if (path && this.hitDelay) {
      tb -= this.hitDelay * (1 - sst(this.hitDelay, this.hitDelay + 100, tb - path.t0));
    }
    this.ballT = tb = Math.max(tb, Math.min(this.ballT ?? tb, now));
    this.actSeg = path;
    this.stepEnts(dt, now);
    if (A) this.stepBall(dt, now, A);
    // Sunucu çelmeyi önceden bildirmişse ikinci paket için bekleme.
    const s = this.seg;
    if (s?.nx && s.nx.id === A?.seg.id && s.k === 'shot' && this.saveSound !== s.nx.id &&
        this.ents[s.by]?.team !== this.ents[s.nx.by]?.team && tb - s.nx.t < 200) {
      this.saveSound = s.nx.id;
      this.pitchFx('save');
    }
    while (this.contactEvents.length && this.contactEvents[0].at <= tb) {
      const ev = this.contactEvents.shift();
      if (tb - ev.at < 200) this.onEvent(ev.type, ev.a, true);
    }
  }
  stepEnts(dt, now) {
    const S = this.snaps;
    if (!S.length) return;
    const rt = now - INTERP;
    let a = S[0], b = null;
    for (let k = S.length - 1; k >= 0; k--) { if (S[k].t <= rt) { a = S[k]; b = S[k + 1] || null; break; } }
    const u = b ? clamp((rt - a.t) / Math.max(1, b.t - a.t), 0, 1) : 0;
    const ext = b ? 0 : clamp((rt - a.t) / 1000, 0, 0.14);
    const tb = this.ballT;
    for (let i = 0; i < this.ents.length; i++) {
      const e = this.ents[i], pa = a.P[i], pb = b ? b.P[i] : null;
      if (!pa) continue;
      if (i === this.meI && this.playing() && (this.me.ctl || this.sentOnce)) {
        const m = this.me;
        e.rx = m.x; e.rz = m.z; e.rf = m.f; e.vx = m.vx; e.vz = m.vz; e.st = (m.slide ? 1 : 0) | (m.trip > now ? 4 : 0);
        e.contactPoint = m.contactPoint;
        e.slide = m.slide; e.kickAt = m.kickAt; e.kickPw = m.kickPw; e.kickK = m.kickK; e.tkAt = m.tkAt || 0;
        e.airAt = m.airAt || -1e9; e.airK = m.airK; e.airY = m.airY; e.airPw = m.airPw; e.airJ = m.airJ; e.sk = m.skill;
        e.rcvAt = m.rcvAt || -1e9; e.rcvH = m.rcvH; e.rcvS = m.rcvS;
        continue;
      }
      let x, z, f, vx, vz;
      if (pb) { x = lerp(pa[0], pb[0], u); z = lerp(pa[1], pb[1], u); f = angLerp(pa[2], pb[2], u); vx = lerp(pa[3], pb[3], u); vz = lerp(pa[4], pb[4], u); }
      else { x = pa[0] + pa[3] * ext; z = pa[1] + pa[4] * ext; f = pa[2]; vx = pa[3]; vz = pa[4]; }
      e.st = (pb || pa)[5] | 0;
      if (e.st & 8) {
        if (!e.wasW && !(e.contactAt >= rt - 100)) { e.wasW = true; const sh = !!(e.st & 16); e.kickAt = rt + (sh ? 125 : 70); e.kickK = sh ? 'shot' : 'pass'; e.kickPw = sh ? 0.85 : 0.45; }
      } else e.wasW = false;
      if (e.st & 128) { if (!e.wasT) { e.wasT = true; e.kickAt = rt + 290; e.kickK = 'throw'; e.kickPw = 0.4; } } else e.wasT = false;
      // kayma: başlangıç bilgisi gelir, yol hesaplanır
      const sl = (b || a).sl && (b || a).sl[i];
      e.slide = null;
      if (sl) {
        const ts = (rt - sl[0]) / 1000;
        if (ts >= 0 && ts <= HS.SLIDE_T + HS.SLIDE_REC) {
          const d = HS.slideS(ts), dx = Math.cos(sl[3]), dz = Math.sin(sl[3]);
          const P = HS.clampP([sl[1] + dx * d, 0, sl[2] + dz * d]);
          x = P[0]; z = P[2]; f = sl[3];
          e.slide = { t0: sl[0] };
        }
      }
      // kaleci uçuşu: plan topla aynı saatte çizilir (eller topa tam değsin)
      if (e.kp) {
        const act = this.actSeg;
        let pl = this.kp[e.team];
        // Onay paketinde plan silinse de iki yolun birleştiği anda eller topa yetişmeli.
        const last = e.savePlan || e.dive?.pl || pl;
        const landing = (act?.k === 'parry' || act?.k === 'catch') && act.by === i && last?.t1 === act.t0;
        if (landing || (!pl && last?.seg === act?.id)) pl = last;
        else if (e.savePlan && tb >= e.savePlan.t1) e.savePlan = null;
        const duration = pl?.recovery ?? 280;
        if (pl && (landing || pl.seg === act?.id) && tb >= pl.t0 - 30 && tb <= pl.t1 + duration) {
          const k = clamp((tb - pl.t0) / Math.max(1, pl.t1 - pl.t0), 0, 1), q = k * k * (3 - 2 * k);
          x = pl.x0 + (clamp(pl.x, -HX, HX) - pl.x0) * q * 0.6;
          z = pl.z0 + (pl.z - pl.z0) * q;
          e.dive = { pl, k, recovery: clamp((tb - pl.t1) / Math.max(1, duration), 0, 1) };
        } else e.dive = null;
      }
      const sm = 1 - Math.exp(-dt * 22);
      const gap = e.rx === undefined ? Infinity : Math.hypot(x - e.rx, z - e.rz);
      if (e.dive || gap > 4) { e.rx = x; e.rz = z; e.rf = f; }
      else {
        // Eksik konumun ardından uzaktaki oyuncu farkı birkaç karede kapatsın.
        // Vuruş, kayma, kaleci ve yeniden bağlanma kendi zamanlamasını korur.
        const running = !e.bot && !e.kp && !e.slide && !e.sk && this.view.sub === 'live' &&
          !(e.st & (8 | 32 | 128)) && !(e.kickAt > rt - 240);
        const k = running && gap > 0 ? Math.min(sm, HS.RUN * 1.5 * dt / gap) : sm;
        e.rx += (x - e.rx) * k; e.rz += (z - e.rz) * k; e.rf = angLerp(e.rf, f, sm);
      }
      e.vx = vx; e.vz = vz;
    }
  }

  /* ---------- top ---------- */
  // etkin top yolu: kendi vuruş tahminin, sunucunun yolu, kaleci planındaki bir sonraki yol
  activeSeg(tb) {
    if (this.pred && this.pred.kind === 'kick') return { seg: this.pred.seg, trk: this.ptrk };
    if (this.pred && this.pred.kind === 'own') return { seg: { id: -2, own: this.meI }, trk: null };
    const s = this.seg;
    if (!s) return null;
    if (s.nx && tb >= s.nx.t) {
      const nx = s.nx;
      if (this.ntrkId !== nx.id) { this.ntrkId = nx.id; if (nx.s) this.ntrk.set({ t0: nx.t, s: nx.s }, this.surface); }
      return { seg: { id: nx.id, t0: nx.t, s: nx.s, own: nx.own != null ? nx.own : -1, by: nx.by, k: nx.k }, trk: nx.s ? this.ntrk : null };
    }
    return { seg: s, trk: s.s ? this.trk : null };
  }
  stepBall(dt, now, A) {
    const B = this.ball, tb = this.ballT, s = A.seg;
    let bounced = false;
    let x, y, z, vx = 0, vy = 0, vz = 0;
    if (s.own >= 0) {
      const o = s.own === this.meI && this.playing() ? { x: this.me.x, z: this.me.z, f: this.me.f, vx: this.me.vx, vz: this.me.vz } : (() => { const e = this.ents[s.own]; return e ? { x: e.rx, z: e.rz, f: e.rf, vx: e.vx, vz: e.vz } : null; })();
      if (!o) return;
      const sp = Math.hypot(o.vx, o.vz);
      const e = this.ents[s.own];
      const hold = e && e.kp;
      const sk = e && e.sk, skT = sk ? ((s.own === this.meI && this.playing() ? now : now - INTERP) - sk.t0) / 1000 : -1;
      const vw = this.view, spB = vw && (vw.sub === 'fk' || vw.sub === 'pen') && vw.sp;
      let mode = 'dr';
      if (hold) {
        x = o.x + Math.cos(o.f) * 0.28; z = o.z + Math.sin(o.f) * 0.28; y = 1.05; vx = o.vx; vz = o.vz; this.drib = null; mode = 'hold';
        if (s.k === 'catch' && e.dive) {
          const { pl, recovery } = e.dive, u = sst(0, 0.85, recovery);
          x = lerp(pl.x, x, u); y = lerp(pl.y, y, u); z = lerp(pl.z, z, u);
        }
        const tk = (now - INTERP - e.kickAt) / 1000;
        if (e.kickK === 'throw' && e.av && e.av.W && tk > -0.32 && tk < 0.02) { const W = e.av.W[BN.hd[1]]; x = W[12] + W[4] * -0.09; y = Math.max(BR, W[13] + W[5] * -0.09); z = W[14] + W[6] * -0.09; }
      }
      else if (spB) { x = spB.x; z = spB.z; y = BR; vx = 0; vz = 0; this.drib = null; mode = 'sp'; }
      else if (sk && skT >= 0 && skT <= HS.SKILL[sk.k]) {
        // çalım: top betiğe göre ayakta (başlangıç yönüne göre ileri / sağ)
        const SB = this.SKB || (this.SKB = [0, 0, 0, 0, 0]);
        HS.skillAt(sk.k, skT, sk.f0, sk.ex, sk.side, SB);
        const c0 = Math.cos(sk.f0), s0 = Math.sin(sk.f0);
        x = o.x + c0 * SB[3] - s0 * SB[4]; z = o.z + s0 * SB[3] + c0 * SB[4]; y = BR;
        vx = o.vx; vz = o.vz;
        this.drib = null; mode = 'sk';
      } else {
        // top sürme (oyuncuya göre): ayak dokunur, top biraz önde yuvarlanır, oyuncu yetişir, tekrar dokunur;
        // dönüşte top hemen dönmez, yana kayar, ayak onu yeniden önüne alır; durunca biraz kaçar, tabanla geri çekilir
        const fx = Math.cos(o.f), fz = Math.sin(o.f), n0 = -fz, n1 = fx;
        let D = this.drib;
        if (!D || D.own !== s.own) {
          const bx0 = Number.isFinite(B.x) ? B.x - o.x : fx * 0.45, bz0 = Number.isFinite(B.z) ? B.z - o.z : fz * 0.45;
          const a0 = bx0 * fx + bz0 * fz, s0 = bx0 * n0 + bz0 * n1, r0 = Math.hypot(a0, s0), k0 = r0 > 1.1 ? 1.1 / r0 : 1;
          D = this.drib = { own: s.own, a: a0 * k0, s: s0 * k0, f: o.f, speed: sp };
        }
        const df = angLerp(0, o.f - D.f, 1); D.f = o.f;
        const a1 = D.a * Math.cos(df) + D.s * Math.sin(df), s1 = -D.a * Math.sin(df) + D.s * Math.cos(df);
        D.a = a1; D.s = s1;
        // Topun yalnızca sahiplik sırasındaki görünümü değişir. Serbest topu sunucu belirler.
        const run = sst(0.35, 6.5, sp), gait = e?.av?.gait ?? 0;
        const push = Math.sin(gait + 0.34);
        const foot = Math.cos(gait);
        const shield = e?.shieldK || 0;
        const lead = 0.44 + 0.06 * run + (0.06 + 0.16 * run) * push * push * sst(0.5, 2, sp);
        const side = foot * 0.115 * (1 - shield) - (e?.shield || 0) * 0.22 * shield;
        // Frenlemede top kısa bir mesafe daha gider. Dönüşlerde ayağın önüne yumuşak gelir.
        const overrun = clamp((D.speed - sp) * 0.045, 0, 0.24);
        D.speed = lerp(D.speed, sp, 1 - Math.exp(-dt * 6));
        const prevA = D.a, prevS = D.s;
        D.a = lerp(D.a, lead + overrun, 1 - Math.exp(-dt * (14 + run * 12)));
        D.s = lerp(D.s, side, 1 - Math.exp(-dt * 18));
        const contact = foot >= 0 ? 0 : 1;
        if (s.own === this.meI && sp > 2.5 && D.lastFoot !== contact && Math.abs(foot) > 0.88) {
          D.lastFoot = contact;
          this.pitchFx('tap', clamp(sp / 7, 0, 1));
        }
        x = o.x + fx * D.a + n0 * D.s; z = o.z + fz * D.a + n1 * D.s; y = BR;
        vx = o.vx + (fx * (D.a - prevA) + n0 * (D.s - prevS)) / dt;
        vz = o.vz + (fz * (D.a - prevA) + n1 * (D.s - prevS)) / dt;
      }
      this.bModeN = mode;
    } else {
      this.bModeN = 'free';
      this.drib = null;
      // Müdahale tahmini A.trk ile geleceğe bakar. Yalnız görüntülenen
      // zamana kadar ilerleyen iz, henüz gerçekleşmemiş temasları duyurmaz.
      const track = this.contactTrack;
      if (track.seg !== A.trk.seg) track.set(A.trk.seg, A.trk.surface);
      const b = track.at(tb, this.B6);
      x = b[0]; y = b[1]; z = b[2]; vx = b[3]; vy = b[4]; vz = b[5];
      const ev = track.ev; track.ev = 0;
      bounced = !!ev;
      if (ev) {
        const speed = Math.max(Math.hypot(vx, vy, vz), Number.isFinite(B.vx) ? Math.hypot(B.vx, B.vy || 0, B.vz) : 0);
        if ((ev & 4) && this.netSeen !== track.seg) {
          this.netSeen = track.seg;
          this.hitNet(Math.sign(x), y, z, clamp(speed / 14, 0.3, 1));
        }
        this.ballSounds(ev, speed, x, y, z);
      }
    }
    const key = s.id + '|' + s.own;
    if (B.key === key && s.own >= 0 && this.bMode !== this.bModeN && Number.isFinite(B.x)) {
      // aynı sahiplikte görüntü kipi değişti (çalım başı / sonu): top sıçramasın, yumuşak geçsin
      B.ox = B.x - x; B.oy = 0; B.oz = B.z - z;
      if (Math.hypot(B.ox, B.oz) > 2) { B.ox = 0; B.oz = 0; }
    }
    this.bMode = this.bModeN;
    if (B.key !== key) {
      if (B.key) { B.ox = B.x - x; B.oy = B.y - y; B.oz = B.z - z; if (Math.hypot(B.ox, B.oy, B.oz) > 6) { B.ox = 0; B.oy = 0; B.oz = 0; } }
      // Temasta önceki top yolunun artığı vuruşu geriye çekmesin.
      if ((KICKS[s.k] || s.k === 'parry' || s.k === 'catch') && Math.abs(tb - s.t0) < 60) {
        B.ox = B.oy = B.oz = 0;
      }
      B.key = key;
    }
    const k = Math.exp(-dt * 14);
    B.ox *= k; B.oy *= k; B.oz *= k;
    const px = B.x, pz = B.z;
    B.x = x + B.ox; B.y = Math.max(BR, y + B.oy); B.z = z + B.oz;
    B.vx = vx; B.vy = vy; B.vz = vz;
    // dönüş: yuvarlanma ekseni hareketin dik yönü
    const mx = B.x - px, mz = B.z - pz, dist = Math.hypot(mx, mz);
    if (dist > 1e-4 && dist < 3) {
      const ang = dist / BR, ax = mz / dist, az = -mx / dist;
      rotMul(B.R, ax, 0, az, -ang);
    }
    // iz: hızlı topta
    const sp = Math.hypot(vx, vy, vz);
    B.fast = s.own < 0 && sp > 17 ? Math.min(1, (sp - 17) / 8) : 0;
    // Görüntülenen top saatini kullan. Sekme ve kurtarışın iki yanını
    // birleştirme, uzun karede tek uçuşun arasını yaklaşık 60 Hz doldur.
    const trail = B.trail;
    if (!B.fast) { trail.length = 0; return; }
    const prev = trail[0], elapsed = prev ? tb - prev[3] : 0;
    if (bounced || B.trailKey !== key || elapsed > 150 || elapsed < 0) trail.length = 0;
    B.trailKey = key;
    while (trail.length && tb - trail[trail.length - 1][3] > 150) trail.pop();
    if (trail.length && elapsed === 0) return;
    const steps = trail.length ? Math.min(8, Math.max(1, Math.round(elapsed * 60 / 1000))) : 1;
    for (let i = 1; i <= steps; i++) {
      const q = trail.length === 9 ? trail.pop() : [];
      const f = i / steps;
      q[0] = i === steps ? B.x : lerp(prev[0], B.x, f);
      q[1] = i === steps ? B.y : lerp(prev[1], B.y, f);
      q[2] = i === steps ? B.z : lerp(prev[2], B.z, f);
      q[3] = tb - (1 - f) * elapsed;
      trail.unshift(q);
    }
  }
  hitNet(side, y, z, power) {
    const k = side > 0 ? 1 : 0, prev = this.netHits[k];
    const at = prev && this.time - prev.at < 0.25 ? prev.at : this.time;
    this.netHits[k] = { y: clamp(y, 0.25, GH * 0.7), z: clamp(z, -GW * 0.43, GW * 0.43), power: side * power, at };
  }
  // tribün coşkusu (0..1): top kaleye yaklaştıkça, şutta, penaltıda yükselir; yavaş söner
  crowdMood(dt) {
    const v = this.view;
    if (!v || !this.snd) return;
    let lvl = 1, tgt = 0, chant = false;
    if (v.phase !== 'play') lvl = v.phase === 'final' ? 0.6 : 0.62;
    else {
      const B = this.ball, A = this.actSeg, sub = v.sub;
      for (const sx of [-1, 1]) {
        let w = clamp(1 - (Math.hypot(sx * HX - B.x, B.z * 0.75) - 3.5) / 13, 0, 1);
        if (A && A.own >= 0) { const e = this.ents[A.own]; if (e && HS.dirOf(e.team) !== sx) w *= 0.35; }
        else if (B.vx * sx < 2) w *= 0.6;
        tgt = Math.max(tgt, w * 0.8);
      }
      if (A && A.own < 0 && (A.k === 'shot' || A.k === 'pen') && this.srvNow() - (A.t0 || 0) < 1400) tgt = 1;
      if (performance.now() - (this.shotAt || -1e9) < 1200) tgt = Math.max(tgt, 0.95);
      if (sub === 'pen') tgt = Math.max(tgt, 0.45);
      if (sub === 'ko' || sub === 'end') tgt *= 0.4;
      chant = sub === 'live' || sub === 'ko';
    }
    const m = this.crMood || 0;
    this.crMood = m + (tgt - m) * (1 - Math.exp(-dt / (tgt > m ? 0.35 : 1.6)));
    this.snd.crowdSet(this.crMood, lvl, chant);
  }
  // çarpma sesleri: hız (çarpmadan önceki) eşiği ve türe göre bekleme; filede / köşede sürtünen top ses yağdırmaz
  netSound(power, x, z) {
    const now = performance.now();
    if (now - (this.netSoundAt ?? -1000) < 600) return;
    this.netSoundAt = now;
    this.pitchFx('net', power, x, z);
  }
  ballSounds(ev, sp, x, y, z) {
    const nowP = performance.now(), T = this.sndT || (this.sndT = {});
    const ok = (k, ms) => { if (nowP - (T[k] || -1e9) < ms) return false; T[k] = nowP; return true; };
    const vol = clamp(sp / 18, 0.15, 1);
    if (ev & 2) { if (ok('post', 900)) { this.pitchFx('post', 1, x, z); if (nowP - (this.shotAt || -1e9) < 2400) this.react = { i: this.shotBy ?? -1, at: nowP + 250 }; this.toastK('😱 Direk!', 1100); this.shake = Math.max(this.shake, 0.22); this.spark(x, y, z); } }
    else if (ev & 4) { if (sp > 3.5) this.netSound(clamp(sp / 16, 0.25, 1), x, z); }
    else if (ev & 1) {
      if (sp > 3.5 && ok('wall', 140)) this.pitchFx('wall', clamp(sp / 15, 0.2, 1), x, z);
      // kaleyi az farkla ıskalayan şut: tribün "ooh"
      if (Math.abs(x) > HX - 1.6 && Math.abs(z) < GW / 2 + 3.2 && nowP - (this.shotAt || -1e9) < 2400 && nowP - (this.missAt || -1e9) > 3000 && nowP - (this.saveAt || -1e9) > 1500) { this.missAt = nowP; this.snd.fx('miss'); this.react = { i: this.shotBy ?? -1, at: nowP }; }
    }
    else if (ev & 8) { if (ok('bnc', 90)) this.pitchFx('bounce', vol, x, z); }
  }
}
// 3×3 dönüş matrisi (satır sırası) üstüne eksen-açı dönüşü uygular
function rotMul(R, ax, ay, az, a) {
  const c = Math.cos(a), s = Math.sin(a), t = 1 - c;
  const m = [t * ax * ax + c, t * ax * ay - s * az, t * ax * az + s * ay, t * ax * ay + s * az, t * ay * ay + c, t * ay * az - s * ax, t * ax * az - s * ay, t * ay * az + s * ax, t * az * az + c];
  const r = R.slice();
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) R[i * 3 + j] = m[i * 3] * r[j] + m[i * 3 + 1] * r[3 + j] + m[i * 3 + 2] * r[6 + j];
  // sapmayı önle: satırları dikleştir
  const n = (o) => { const l = Math.hypot(R[o], R[o + 1], R[o + 2]) || 1; R[o] /= l; R[o + 1] /= l; R[o + 2] /= l; };
  n(0); n(3); n(6);
}

/* ============================ çizim ============================ */
// floodBeams tek renkte, katkılı çizilir. Sis mesafesinin doğrusal kısmını
// köşelerde hesapla. Sınırdan geçen üçgenlerde kırpmayı pikselde tut.
const BEAM_VS = `attribute vec3 aP;attribute vec4 aC;
uniform mat4 uVP,uM;
uniform vec3 uCam;
uniform vec2 uFogR;
uniform float uAlpha;
varying vec2 vBeam;
void main(){
  vec4 w=uM*vec4(aP,1.0);
  vBeam=vec2(aC.a*uAlpha,(length(w.xyz-uCam)-uFogR.x)/(uFogR.y-uFogR.x));
  gl_Position=uVP*w;
}`;
const BEAM_FS = `precision mediump float;
varying vec2 vBeam;
void main(){
  float light=vBeam.x*(1.0-clamp(vBeam.y,0.0,1.0));
  gl_FragColor=vec4(vec3(1.0,0.97,0.85)*light,1.0);
}`;

function drawBeams(X, beamProg, F, tod, fogA, fogB, mesh) {
  const gl = X.gl;
  gl.blendFunc(gl.ONE, gl.ONE);
  if (beamProg) {
    useProg(X, beamProg, F, tod);
    gl.uniform2f(beamProg.u.uFogR, fogA, fogB);
    drawMesh(X, mesh, ONE_M, ONE3, tod.stars ? 1 : 0.6);
  }
  // Ok, parıltılar ve izler her iki yolda da ortak programı bekler.
  useProg(X, X.un, F, tod);
  if (X.un.u.uFogR) gl.uniform2f(X.un.u.uFogR, fogA, fogB);
  gl.uniform1f(X.un.u.uAdd, 1);
  if (!beamProg) drawMesh(X, mesh, ONE_M, ONE3, tod.stars ? 1 : 0.6);
}

const NET_VS = `attribute vec3 aP;attribute vec2 aT;uniform mat4 uVP;uniform vec3 uCam;varying vec2 vT;varying float vD;
uniform vec4 uHit;
void main(){vec4 w=vec4(aP,1.0);
if(uHit.w!=0.0){
  // Darbe arka filede yayılır. Yan, üst ve alt bağlantılar sabit kalır.
  float d=distance(w.yz,uHit.xy);
  float edge=min(${(GW/2).toFixed(2)}-abs(w.z),min(w.y,${(GH*0.82).toFixed(3)}-w.y));
  float t=max(0.0,uHit.z-0.055*d);
  float wave=sin(19.0*t)*exp(-5.6*t-0.92*d);
  w.x+=uHit.w*0.84*smoothstep(0.0,0.34,edge)*wave;
}
vT=aT;vD=length(w.xyz-uCam);gl_Position=uVP*w;}`;
const NET_FS = `precision mediump float;varying vec2 vT;varying float vD;uniform sampler2D uTex;uniform vec3 uTint;uniform float uAlpha;uniform vec3 uFog;uniform vec2 uFogR;
void main(){float a=texture2D(uTex,vT).a*uAlpha;float f=clamp((vD-uFogR.x)/(uFogR.y-uFogR.x),0.0,1.0);if(a<0.01)discard;gl_FragColor=vec4(mix(uTint,uFog,f),a*(1.0-f*0.6));}`;
// tribün seyircileri: kameraya dönük dörtgenler (atlas dokusu, alfa testi); gollerde zıplar, kollar havaya kalkar
const CROWD_VS = `attribute vec3 aP;attribute vec4 aQ;attribute vec2 aR;
uniform mat4 uVP;uniform vec3 uRt;uniform vec3 uCam;uniform float uT;uniform vec3 uJ;uniform vec3 uA;
varying vec2 vT;varying float vD;varying float vSh;
void main(){float tm=aR.x;float j=tm<0.5?uJ.x:(tm<1.5?uJ.y:uJ.z);float a=tm<0.5?uA.x:(tm<1.5?uA.y:uA.z);
float ph=aQ.w*6.2832;
if(aR.y<0.0){
  float u=aQ.x,phase=4.1*uT+ph-6.0*u;
  float wave=sin(phase),amp=u*(1.0+0.45*j);
  vec3 p=aP+vec3(2.05*u,1.21*aQ.y+amp*(0.14*wave-0.1),0.28*amp*wave);
  vT=vec2(tm,aQ.y);vD=length(p-uCam);vSh=-(0.87+0.13*cos(phase));
  gl_Position=uVP*vec4(p,1.0);return;
}
float hop=max(0.0,sin(uT*(8.0+aQ.w*3.0)+ph));
float bob=j*hop*hop*0.3+0.02*sin(uT*1.7+ph*3.0);
float up=step(fract(aQ.w*7.31+0.13),a);float sc=aR.y;
vec3 p=aP+uRt*(aQ.x*0.94*sc)+vec3(0.0,aQ.y*1.88*sc+bob,0.0);
float col=mod(aQ.z,8.0);float row=floor(aQ.z/8.0+0.01)+up*2.0;
vT=vec2((col+aQ.x+0.5)/8.0,(row+1.0-aQ.y)/4.0);vD=length(p-uCam);vSh=(0.8+0.2*fract(aQ.w*13.7))*(1.0-0.045*max(aP.y-1.0,0.0));
gl_Position=uVP*vec4(p,1.0);}`;
const CROWD_FS = `precision mediump float;varying vec2 vT;varying float vD;varying float vSh;
uniform sampler2D uTex;uniform vec3 uLit;uniform vec3 uFog;uniform vec2 uFogR;
void main(){float f=clamp((vD-uFogR.x)/(uFogR.y-uFogR.x),0.0,1.0);
if(vSh<0.0){
  vec3 team=mix(vec3(1.0,0.18,0.2),vec3(0.1,0.44,1.0),vT.x);
  vec3 col=mix(team,vec3(1.0),1.0-smoothstep(0.08,0.13,abs(vT.y-0.5)));
  gl_FragColor=vec4(mix(col*(-vSh),uFog,f*f*(3.0-2.0*f)),1.0);return;
}
vec4 t=texture2D(uTex,vT);if(t.a<0.45)discard;
gl_FragColor=vec4(mix(t.rgb*uLit*vSh,uFog,f*f*(3.0-2.0*f)),1.0);}`;
// yağmur: tamamı ekran kartında; tohumlu damlalar kamera hedefi çevresindeki kutuda düşer ve sarar (her damla: kameraya dönük ince dörtgen, başı parlak kuyruğu sönük)
// Hızı başlangıç yüksekliğinden bağımsız seç. Aynı tohumla 13 m boyunca
// dağılan damlalar 13 / 2,5 = 5,2 saniye sonra tek düzleme toplanır.
const RAIN_VS = `attribute vec4 aS;uniform mat4 uVP;uniform vec3 uCam;uniform vec3 uC;uniform float uT;varying float vA;
void main(){vec3 B=vec3(44.0,13.0,32.0);vec3 v=vec3(1.4,-10.5-aS.x*2.5,0.5);
vec3 o=uC-vec3(B.x*0.5,0.0,B.z*0.5);vec3 p=mod(aS.xyz*B+v*uT-o,B)+o;
float top=step(1.5,aS.w);float sd=mod(aS.w,2.0)*2.0-1.0;vec3 d=normalize(v);
vec3 q=p-d*0.55*top;vec3 w=q-uCam;float dist=length(w);
q+=normalize(cross(d,w))*(0.011+0.0008*dist)*sd;
vA=(1.0-top)*0.36*clamp((dist-1.2)/3.0,0.0,1.0)*clamp(1.0-dist/52.0,0.0,1.0)*smoothstep(0.0,0.6,p.y);
gl_Position=uVP*vec4(q,1.0);}`;
const RAIN_FS = `precision mediump float;varying float vA;uniform vec3 uCol;void main(){gl_FragColor=vec4(uCol,vA);}`;
// zemine düşen damla halkaları: her biri kendi zamanında büyüyüp söner
const SPL_VS = `attribute vec4 aS;uniform mat4 uVP;uniform vec3 uC;uniform float uT;varying vec2 vU;varying float vA;
void main(){vec2 B=vec2(40.0,28.0);vec2 o=uC.xz-B*0.5;vec2 c=mod(aS.xy*B+vec2(0.0,0.0)-o,B)+o;
float lf=fract(uT*(1.6+aS.z)+aS.z*7.3);float r=0.03+0.13*lf;vec2 k=vec2(mod(aS.w,2.0),step(1.5,aS.w))*2.0-1.0;
vU=k;vA=0.55*(1.0-lf)*(1.0-lf);gl_Position=uVP*vec4(c.x+k.x*r,0.025,c.y+k.y*r,1.0);}`;
const SPL_FS = `precision mediump float;varying vec2 vU;varying float vA;uniform vec3 uCol;void main(){float r=length(vU);float a=smoothstep(0.55,0.85,r)*(1.0-smoothstep(0.85,1.0,r))*vA;gl_FragColor=vec4(uCol,a);}`;
// kar: kameraya dönük yumuşak tanecikler yavaşça süzülür, rüzgârda salınır (yağmurun kutusu ve tohumları)
const SNOW_VS = `uniform float uPixels;
attribute vec4 aS;uniform mat4 uVP;uniform vec3 uCam;uniform vec3 uC;uniform float uT;uniform vec3 uRt;uniform vec3 uUp;varying float vA;varying vec2 vU;
void main(){vec3 B=vec3(44.0,13.0,32.0);vec3 v=vec3(0.45,-1.05-aS.y*0.55,0.2);
vec3 o=uC-vec3(B.x*0.5,0.0,B.z*0.5);vec3 p=mod(aS.xyz*B+v*uT-o,B)+o;
p.x+=0.32*sin(uT*1.3+aS.z*31.0);p.z+=0.26*cos(uT*1.1+aS.x*27.0);
vec2 k=vec2(mod(aS.w,2.0),step(1.5,aS.w))*2.0-1.0;vU=k;
float dist=length(p-uCam);float r=0.028+0.02*fract(aS.x*91.7)+0.0019*dist;
vA=0.95*clamp((dist-0.8)/2.5,0.0,1.0)*clamp(1.0-dist/58.0,0.0,1.0)*smoothstep(0.0,0.4,p.y);
#ifdef SNOW_POINTS
gl_Position=uVP*vec4(p,1.0);
float size=r*uPixels/max(0.4,gl_Position.w);
gl_PointSize=max(1.0,size);
vA*=min(1.0,size*size);
#else
gl_Position=uVP*vec4(p+(uRt*k.x+uUp*k.y)*r,1.0);
#endif
}`;
const SNOW_FS = `precision mediump float;varying float vA;varying vec2 vU;uniform vec3 uCol;void main(){
#ifdef SNOW_POINTS
vec2 uv=gl_PointCoord*2.0-1.0;
#else
vec2 uv=vU;
#endif
float r=dot(uv,uv);if(r>1.0)discard;gl_FragColor=vec4(uCol,vA*(1.0-r)*(1.0-r));}`;
// Sabit yüzeylerin doku ekseni ve yayınık ışığı köşelerde hesaplanır.
// Islak zemin ve camdaki yansıma ise bakış açısıyla her pikselde değişir.
const ARENA_REFLECTION = `uniform vec3 uSun,uSunC,uSky,uGnd;
vec3 reflection(vec3 n,vec3 ray,float gloss){
  vec3 v=-normalize(ray);
  float weight=0.25+0.75*gloss;
  float shine=pow(max(dot(n,normalize(uSun+v)),0.0),8.0+110.0*gloss*gloss);
  float nv=dot(n,v);
  float f=1.0-clamp(nv,0.0,1.0);
  float fresnel=(f*f)*(f*f);
  vec3 reflected=mix(uGnd,uSky,clamp(nv*n.y-0.5*v.y+0.5,0.0,1.0));
  return (uSunC*shine+reflected*fresnel*0.55)*weight;
}`;
// Emisyonlu pencereler parlak yüzey değildir. Normal ve pencere ışığı
// aynı üç bileşeni paylaşır, son bileşen yansıma ağırlığıdır.
// Saha çizgileri ve çevrede yansıyan her üçgenin üç köşesinde
// aynı birim normal var. Köşelerdeki normalizasyon yeterli.
const ARENA_VS = `attribute vec3 aP,aN;
attribute vec4 aC;
uniform mat4 uVP,uM;
uniform vec3 uCam,uWarm;
uniform float uWet,uGlow,uNight;
uniform vec4 uDetK;
varying vec3 vR,diffuse;
#ifndef ENV_PER_PIXEL
varying vec3 spec;
#endif
varying vec4 vUV;
#ifdef ENV_PER_PIXEL
varying vec4 vGloss;
#endif
${ARENA_REFLECTION}
void main(){
  vec4 w=uM*vec4(aP,1.0);
  gl_Position=uVP*w;
  vR=w.xyz-uCam;
  vec3 n=normalize(mat3(uM)*aN);
  vUV=vec4(0.0);
  if(uDetK.w>0.5){
    vec3 a=abs(n);
    vUV.xy=(a.y>max(a.x,a.z)?w.xz:(a.x>a.z?w.zy:w.xy))*uDetK.yz;
    vUV.zw=vUV.xy*0.21+0.37;
  }
  float wet=uWet*smoothstep(0.82,0.97,n.y)*step(aC.a,0.25)*(1.0-smoothstep(0.35,1.2,w.y));
  vec3 base=aC.rgb*(1.0-0.42*wet);
  diffuse=base*(mix(uGnd,uSky,n.y*0.5+0.5)+uSunC*max(dot(n,uSun),0.0));
  float gloss=max(-aC.a,wet*0.92);
#ifdef ENV_PER_PIXEL
  vec3 spec=vec3(0.0);
#else
  spec=vec3(0.0);
  if(gloss>0.0)spec=reflection(n,vR,gloss);
#endif
  if(aC.a>0.75)diffuse=base*uGlow;
  else if(aC.a>0.25){diffuse*=1.0-uNight;spec=uWarm*(0.7+0.6*aC.r)*uNight;}
#ifdef ENV_PER_PIXEL
  vGloss=vec4(gloss>0.0?n:spec,gloss);
#endif
}`;
const ARENA_FS = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2 uFogR;
uniform vec3 uFog;
uniform sampler2D uDet;
uniform vec4 uDetK;
varying vec3 vR,diffuse;
#ifndef ENV_PER_PIXEL
varying vec3 spec;
#endif
varying vec4 vUV;
#ifdef ENV_PER_PIXEL
varying vec4 vGloss;
${ARENA_REFLECTION}
#endif
void main(){
#ifdef ENV_PER_PIXEL
  vec3 shine=vGloss.xyz;
  if(vGloss.w>0.0)shine=reflection(vGloss.xyz,vR,vGloss.w);
#else
  vec3 shine=spec;
#endif
  float detail=1.0;
  if(uDetK.w>0.5){
    vec2 q=texture2D(uDet,vUV.xy).rg;
    float q2=texture2D(uDet,vUV.zw).g;
    detail+=dot(vec3(q,q2)-0.5,vec3(0.75,0.25,0.55))*uDetK.x;
  }
  float f=smoothstep(uFogR.x,uFogR.y,length(vR));
  gl_FragColor=vec4(mix(diffuse*detail+shine,uFog,f),1.0);
}`;

// Halı saha zemini: motorun ışıklı gölgelendiricisinin sahaya özel kopyası. Çok ölçekli lif dokusu ve renk dalgası,
// bakış yönüne göre değişen tarama şeritleri, dört projektörün sentetik liflerdeki parlaması (ıslakken keskinleşir), gölge, sis.
// Orta kademede geniş projektör parlamaları köşelerden enterpole edilir.
// Dört gölge örneği, ıslak çim ve güneş yansıması piksel başına kalır.
const TURF_LAMPS = `float lob(vec3 L,vec3 p,vec3 v,float e){
  vec3 h=normalize(normalize(L-p)+v);
  return pow(max(h.y,0.0),e);
}
float lampSum(vec3 p,vec3 v,float wt){
  float ex=22.0+70.0*wt;
  return lob(vec3(23.6,15.3,15.9),p,v,ex)+lob(vec3(-23.6,15.3,15.9),p,v,ex)
          +lob(vec3(23.6,15.3,-15.9),p,v,ex)+lob(vec3(-23.6,15.3,-15.9),p,v,ex);
}`;
const TURF_VS = `attribute vec3 aP;attribute vec3 aN;attribute vec4 aC;
uniform mat4 uVP;uniform mat4 uM;uniform vec3 uCam;uniform mat4 uLVP;
varying vec4 vC;varying vec3 vR;varying vec4 vS;varying vec3 vW;
#ifdef TURF_MID
uniform float uWet;
varying float vLamps;
${TURF_LAMPS}
#endif
void main(){vec4 w=uM*vec4(aP,1.0);vC=aC;vR=w.xyz-uCam;vS=uLVP*w;vW=w.xyz;gl_Position=uVP*w;
#ifdef TURF_MID
vLamps=lampSum(vW,-normalize(vR),uWet*step(vC.a,0.25));
#endif
}`;
// Gölgesiz modda pahalı yansımaları saha ağının köşelerinde hesapla.
// Liflere bağlı parlaklık, biçim izleri ve kar deseni piksel başına kalır.
const TURF_LIGHT = `#ifdef TURF_MID
varying float vLamps;
#else
${TURF_LAMPS}
#endif
// RGB: güneş ve gökyüzü yansıması. A: dört projektörün toplamı.
vec4 turfLight(vec3 p,vec3 v,float alpha,float wt,float sh){
#ifdef TURF_MID
  float fl=vLamps;
#else
  float fl=lampSum(p,v,wt);
#endif
  float sp=max(-alpha,wt*0.92);
  vec3 spec=vec3(0.0);
  if(sp>0.0){
    float st=0.25+0.75*sp;
    spec=uSunC*pow(max(normalize(uSun+v).y,0.0),8.0+110.0*sp*sp)*st*sh;
    float fr=pow(1.0-max(v.y,0.0),4.0);
    spec+=mix(uGnd,uSky,clamp(v.y*0.5+0.5,0.0,1.0))*fr*st*0.55;
  }
  return vec4(spec,fl);
}`;
// En uzak mobil kamera için biçim yönü ve sis değişimi metre başına
// örneklenir. Şerit kenarları ve sentetik lif dokusu piksel başına kalır.
const TURF_WIDE_VS = `attribute vec3 aP;attribute vec4 aC;
uniform mat4 uVP,uM;
uniform vec3 uCam,uSun,uSunC,uSky,uGnd,uFog;
uniform vec2 uFogR;
uniform vec4 uTurf;
#ifdef FIELD_TINT
uniform sampler2D uDet;
uniform vec4 uDetK;
#endif
uniform float uWet;
varying vec4 vBase,vLight;
varying vec4 vUV;
${TURF_LIGHT}
void main(){
  vec4 w=uM*vec4(aP,1.0);
  vec3 ray=w.xyz-uCam,v=-normalize(ray);
  gl_Position=uVP*w;
  vUV=vec4(w.xz,w.xz*0.07+0.71);
  float fog=smoothstep(uFogR.x,uFogR.y,length(ray));
  vBase.rgb=aC.rgb*(1.0-0.32*uWet)*(uSky+uSunC*max(uSun.y,0.0));
#ifdef FIELD_TINT
  // Uzak sahada geniş renk değişimini ağ üzerinde süz. Lifler ve
  // biçim şeritlerinin sınırları piksel başına çizilmeye devam eder.
  vec2 tone=texture2DLod(uDet,vUV.zw,3.0).rg;
  vBase.rgb*=mix(vec3(1.04,1.02,0.91),vec3(0.96,0.99,1.06),tone.r);
  vBase.rgb*=1.0+(tone.g-0.5)*0.11*uDetK.w;
#endif
  vBase.a=uTurf.x*v.z*uTurf.z*clamp(1.0-v.y*1.2,0.0,1.0);
  vLight=turfLight(w.xyz,v,aC.a,uWet,1.0);
  // Sabit yansımayı ve sisi köşede birleştir. Lif parlaklığı pikselde kalır.
  vLight.rgb+=uSunC*vLight.a*(uTurf.y*0.25+uWet*0.24);
  vLight.a*=uTurf.y*1.5*(1.0-fog);
  vBase.rgb*=1.0-fog;
  vLight.rgb=mix(vLight.rgb,uFog,fog);
}`;
const TURF_WIDE_FS = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform sampler2D uGrass,uDet;
uniform vec4 uTurf,uDetK;
uniform vec3 uSunC;
varying vec4 vBase,vLight;
varying vec4 vUV;
void main(){
  vec2 p=vUV.xy;
  float g=texture2D(uGrass,p).r;
  float dt=1.0+(g-0.5)*0.62*uTurf.w;
  vec3 base=vBase.rgb;
#ifndef FIELD_TINT
  vec2 tone=texture2D(uDet,vUV.zw).rg;
  dt+=(tone.g-0.5)*0.11*uDetK.w;
  base*=mix(vec3(1.04,1.02,0.91),vec3(0.96,0.99,1.06),tone.r);
#endif
  float sb=step(0.5,fract((p.x+20.0)*0.125))*2.0-1.0;
  float cut=smoothstep(-0.045,0.045,abs(fract(p.y*0.125+0.25)-0.5)-0.25);
  dt*=(1.0-vBase.a*sb*step(abs(p.x),20.0))*mix(0.947,1.053,cut);
  vec3 c=base*dt;
  c+=uSunC*(vLight.a*g*g)+vLight.rgb;
  gl_FragColor=vec4(c,1.0);
}`;
// Kar kenarlarda birikir, kale önünde ve merkezde aşınır.
// Uzak saha ve yakın çekim aynı dağılımı farklı çözünürlükte hesaplar.
const SNOW_COVER = `float snowCover(vec2 p){
  float edge=min(20.0-abs(p.x),12.5-abs(p.y));
  float goal=length(vec2(abs(p.x)-17.5,p.y*0.8));
  return 0.26+0.51*(1.0-smoothstep(0.0,2.8,edge))
    -0.28*(1.0-smoothstep(2.0,7.0,goal))
    -0.18*(1.0-smoothstep(3.0,11.0,length(p)));
}`;
const TURF_FAST_VS = `attribute vec3 aP;attribute vec3 aN;attribute vec4 aC;
uniform mat4 uVP;uniform mat4 uM;uniform vec3 uCam;
varying vec4 vC;varying vec3 vR;varying vec3 vW;
uniform vec3 uSun,uSunC,uSky,uGnd;
uniform float uWet;
varying vec4 vLight;
#ifdef DISTANT_SNOW
varying vec3 vSnow;
#else
varying float vCover;
#endif
uniform vec2 uFogR;
#ifdef FIELD_TINT
varying vec2 vSnowTone;
uniform sampler2D uDet;
#ifdef DISTANT_SNOW
const float uWide=1.0;
#else
uniform float uWide;
#endif
#endif
${SNOW_COVER}
${TURF_LIGHT}
void main(){
  vec4 w=uM*vec4(aP,1.0);
  vC=aC;vR=w.xyz-uCam;vW=w.xyz;gl_Position=uVP*w;
  vec3 viewDir=-normalize(vR);
#ifdef DISTANT_SNOW
  // Örtü, biçim ışığı ve sis yumuşak değişir. Şerit kenarı pikselde kalır.
  vSnow=vec3(snowCover(vW.xz),viewDir.z*clamp(1.0-viewDir.y*1.2,0.0,1.0),
             smoothstep(uFogR.x,uFogR.y,length(vR)));
#else
  vCover=snowCover(vW.xz);
#endif
#ifdef FIELD_TINT
  vSnowTone=vec2(0.5);
  if(uWide>0.5) vSnowTone=texture2DLod(uDet,w.xz*0.07+0.71,3.0).rg;
#endif
  vLight=turfLight(vW,viewDir,vC.a,uWet*step(vC.a,0.25),1.0);
}`;
const TURF_FS = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec4 vC;varying vec3 vR;varying vec4 vS;varying vec3 vW;
uniform sampler2D uDet;uniform vec4 uDetK;uniform vec3 uSun;uniform vec3 uSunC;uniform vec3 uSky;uniform vec3 uGnd;uniform vec3 uFog;uniform vec2 uFogR;uniform float uWet;
uniform sampler2D uShd;uniform vec3 uShdK;uniform vec4 uTurf;uniform sampler2D uGrass;
#ifdef DISTANT_SNOW
const float uSnow=1.0;
#else
uniform float uSnow;
#endif
#ifdef TURF_FAST
#ifdef DISTANT_SNOW
const float uWide=1.0;
#else
uniform float uWide;
#endif
varying vec4 vLight;
#ifdef DISTANT_SNOW
varying vec3 vSnow;
#else
varying float vCover;
#endif
#ifdef FIELD_TINT
varying vec2 vSnowTone;
#endif
#else
float unpk(vec4 c){return dot(c,vec4(1.0,1.0/255.0,1.0/65025.0,1.0/16581375.0));}
float shd(){if(uShdK.z<0.5)return 1.0;vec3 p=vS.xyz*0.5+0.5;vec2 e=min(p.xy,1.0-p.xy);
if(e.x<0.0||e.y<0.0||p.z>1.0)return 1.0;
float nl=clamp(uSun.y,0.0,1.0);float d=p.z-uShdK.y*(1.0+2.5*sqrt(1.0-nl*nl)/max(nl,0.2));
float t=uShdK.x;vec2 g=p.xy/t-0.5;vec2 f=fract(g);vec2 b=(floor(g)+0.5)*t;
float a0=step(d,unpk(texture2D(uShd,b)));float a1=step(d,unpk(texture2D(uShd,b+vec2(t,0.0))));
float a2=step(d,unpk(texture2D(uShd,b+vec2(0.0,t))));float a3=step(d,unpk(texture2D(uShd,b+vec2(t,t))));
float s=mix(mix(a0,a1,f.x),mix(a2,a3,f.x),f.y);return mix(1.0,s,smoothstep(0.0,0.06,min(e.x,e.y)));}
${TURF_LIGHT}
#endif
${SNOW_COVER}
void main(){
vec2 p=vW.xz;
float stripe,fog;
#ifdef DISTANT_SNOW
  stripe=vSnow.y;
  fog=vSnow.z;
#else
  vec3 ray=-normalize(vR);
  stripe=ray.z*clamp(1.0-ray.y*1.2,0.0,1.0);
  fog=smoothstep(uFogR.x,uFogR.y,length(vR));
#endif
#ifdef TURF_FAST
// Uzakta bir pikselin altında kalan ince granülleri ortalama renkle temsil et.
vec2 q=vec2(0.5);
if(uWide<0.5)q=texture2D(uDet,p*uDetK.y).rg;
else if(uSnow>0.0){
  // Doku tekrarını saha şeritlerinden ayır.
  vec2 diagonal=vec2(p.x*0.8-p.y*0.6,p.x*0.6+p.y*0.8);
  q=texture2D(uDet,diagonal*0.27+0.13).rg;
}
#else
vec2 q=texture2D(uDet,p*uDetK.y).rg;
#endif
#ifdef FIELD_TINT
vec2 macroColor=uWide>0.5?vSnowTone:texture2D(uDet,p*0.07+0.71).rg;
#else
vec2 macroColor=texture2D(uDet,p*0.07+0.71).rg;
#endif
float m2=macroColor.r;
float g1=texture2D(uGrass,p).r;
float m1=macroColor.g;
float g2=q.g;
#ifdef TURF_FAST
// Uzak karlı zeminde kar dağılımı için mevcut iki dokunun yeşil
// kanallarını kullan. Parıltı için granül örneğini koru.
bool fullDetail=uSnow>0.0 && uWide<0.5;
#else
const bool fullDetail=true;
#endif
if(fullDetail){
  m1=texture2D(uDet,p*0.55+0.37).g;
  g2=texture2D(uGrass,vec2(p.x*0.8-p.y*0.6,p.x*0.6+p.y*0.8)*0.27+0.13).r;
}
float dt=1.0+((q.r-0.5)*0.75+(q.g-0.5)*0.3)*uDetK.x+(m1-0.5)*0.11+((g1*0.62+g2*0.38)-0.5)*uTurf.w;
vec3 b=vC.rgb*dt*mix(vec3(1.04,1.02,0.91),vec3(0.96,0.99,1.06),m2);
float sb=mod(floor((p.x+20.0)*0.25),2.0)*2.0-1.0;
b*=1.0-uTurf.x*sb*stripe*uTurf.z*step(abs(p.x),20.0);
// Enine ikinci biçim yönü, nemli çimde lifler arasındaki ışık farkı.
float crossCut=smoothstep(-0.045,0.045,abs(fract(p.y*0.125+0.25)-0.5)-0.25);
b*=mix(0.947,1.053,crossCut);
float wt=uWet*step(vC.a,0.25);b*=1.0-0.32*wt;
float sm=0.0;
if(uSnow>0.0){
#ifdef DISTANT_SNOW
float cover=vSnow.x;
#elif defined(TURF_FAST)
float cover=uWide>0.5?vCover:snowCover(p);
#else
float cover=snowCover(p);
#endif
sm=uSnow*clamp(cover+(m2-0.5)*0.56+(g2-0.5)*0.39+(m1-0.5)*0.24,0.0,1.0);
b=mix(b,vec3(0.8,0.84,0.9)*(0.92+0.16*g1),sm*0.70);}
#ifdef TURF_FAST
float sh=1.0;
vec4 light=vLight;
#else
float sh=shd();
vec4 light=turfLight(vW,-normalize(vR),vC.a,wt,sh);
#endif
vec3 c=b*(uSky+uSunC*max(uSun.y,0.0)*sh);
if(sm>0.0)c+=uSunC*step(0.86,g1)*step(0.6,q.r)*sm*0.45*(0.4+0.6*sh);
c+=uSunC*light.a*(uTurf.y*(0.25+1.5*g1*g1)+wt*(0.08+0.32*g2))*(0.55+0.45*sh)+light.rgb;
gl_FragColor=vec4(mix(c,uFog,fog),1.0);}`;
// sentetik çim dokusu (döşenebilir, 1 m): taranmış lifler, küme lekeleri, kauçuk granül; ortalaması 0,5'e çekilir
function grassCanvas() {
  const N = 256, cv = document.createElement('canvas');
  cv.width = N; cv.height = N;
  const g = cv.getContext('2d');
  g.fillStyle = 'rgb(128,128,128)'; g.fillRect(0, 0, N, N);
  let sd = 90217;
  const rnd = () => { sd = (sd * 16807) % 2147483647; return (sd - 1) / 2147483646; };
  const wrap = (x, y, m, fn) => { for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) { const X = x + ox, Y = y + oy; if (X > -m && X < N + m && Y > -m && Y < N + m) fn(X, Y); } };
  for (let i = 0; i < 70; i++) {
    const x = rnd() * N, y = rnd() * N, r = 12 + rnd() * 34, l = (100 + rnd() * 56) | 0;
    wrap(x, y, r, (X, Y) => { const gr = g.createRadialGradient(X, Y, 0, X, Y, r); gr.addColorStop(0, `rgba(${l},${l},${l},0.32)`); gr.addColorStop(1, `rgba(${l},${l},${l},0)`); g.fillStyle = gr; g.fillRect(X - r, Y - r, 2 * r, 2 * r); });
  }
  g.lineCap = 'round';
  for (let i = 0; i < 7000; i++) {
    const x = rnd() * N, y = rnd() * N, a = -Math.PI / 2 + (rnd() - 0.5) * 1.4, L = 3 + rnd() * 8, l = (60 + rnd() * 170) | 0;
    const dx = Math.cos(a) * L, dy = Math.sin(a) * L;
    g.strokeStyle = `rgba(${l},${l},${l},${(0.3 + rnd() * 0.45).toFixed(2)})`; g.lineWidth = 0.6 + rnd() * 1.0;
    wrap(x, y, 12, (X, Y) => { g.beginPath(); g.moveTo(X, Y); g.lineTo(X + dx, Y + dy); g.stroke(); });
  }
  for (let i = 0; i < 1100; i++) {
    const x = rnd() * N, y = rnd() * N, r = 0.5 + rnd() * 0.9, l = (24 + rnd() * 40) | 0;
    g.fillStyle = `rgba(${l},${l},${l},0.85)`;
    wrap(x, y, 3, (X, Y) => { g.beginPath(); g.arc(X, Y, r, 0, 6.2832); g.fill(); });
  }
  const im = g.getImageData(0, 0, N, N), d = im.data;
  let sum = 0;
  for (let i = 0; i < d.length; i += 4) sum += d[i];
  const k = 128 / (sum / (N * N));
  for (let i = 0; i < d.length; i += 4) { const v = Math.min(255, Math.round(d[i] * k)); d[i] = v; d[i + 1] = v; d[i + 2] = v; d[i + 3] = 255; }
  g.putImageData(im, 0, 0);
  return cv;
}
// Yağmur ve kar aynı anda görünmez. Her damlanın dört köşesini sakla,
// kalite değiştiğinde aynı dizinin yalnızca çizilen bölümünü değiştir.
// Yağmurda ilk 1500 tohum damlalara, sonraki 360 tohum halkalara ait.
function weatherMesh(gl) {
  const n = 2600, vertices = new Float32Array(n * 16), indices = new Uint16Array(n * 6);
  const seed = KY_R(731), order = [0, 1, 3, 0, 3, 2];
  for (let i = 0, j = 0; i < n; i++) {
    const x = seed(), y = seed(), z = seed(), k = i * 4;
    for (let corner = 0; corner < 4; corner++) {
      vertices[j++] = x; vertices[j++] = y; vertices[j++] = z; vertices[j++] = corner;
    }
    for (let c = 0; c < 6; c++) indices[i * 6 + c] = k + order[c];
  }
  const b = gl.createBuffer(), ib = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, b);
  gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
  return { b, ib };
}

function bindWeather(X, points = false) {
  const gl = X.gl, mesh = X.weatherMesh || (X.weatherMesh = weatherMesh(gl));
  gl.bindBuffer(gl.ARRAY_BUFFER, mesh.b);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.ib);
  gl.enableVertexAttribArray(0);
  // Nokta başına aynı tanenin dört köşesinden yalnız ilkini oku.
  gl.vertexAttribPointer(0, 4, gl.FLOAT, false, points ? 64 : 16, 0);
  for (let k = 1; k < 4; k++) gl.disableVertexAttribArray(k);
}
// WebGL bağlamı açıldıktan sonra çoklu örnekleme kapatılamıyor. Ağır
// sahnelerde dünyayı tek örnekle çiz, ekrana bir üçgenle aktar.
class MatchSurface {
  constructor(X) {
    this.X = X;
    // Örneklerin uzaklığı tüm ekranda sabit. İki konumu her pikselde
    // yeniden hesaplamak yerine ekran üçgeninin köşelerinden aktar.
    const gl = X.gl;
    const precision = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT)?.precision ? 'highp' : 'mediump';
    const coords = `varying ${precision} vec4 uv;`;
    this.blit = X.mkProg(
      `attribute vec2 aP;
       uniform vec2 pixel;
       ${coords}
       void main() {
         gl_Position = vec4(aP, 0., 1.);
         vec2 v = aP * .5 + .5;
         vec2 d = .20 * pixel;
         uv = vec4(v+d, v-d);
       }`,
      `precision mediump float;
       ${coords}
       uniform sampler2D image;
       uniform bool stretch;
       void main() {
         if (stretch) {
           gl_FragColor = vec4(texture2D(image, (uv.xy + uv.zw) * .5).rgb, 1.);
           return;
         }
         gl_FragColor = vec4(.5 * (texture2D(image, uv.xy).rgb + texture2D(image, uv.zw).rgb), 1.);
       }`,
      ['aP']);
  }
  release() {
    const gl = this.X.gl;
    if (this.fb) gl.deleteFramebuffer(this.fb);
    if (this.color) gl.deleteTexture(this.color);
    if (this.depth) gl.deleteRenderbuffer(this.depth);
    this.fb = this.color = this.depth = null;
  }
  begin(w, h) {
    const gl = this.X.gl;
    if (this.fb && (w !== this.w || h !== this.h)) this.release();
    if (!this.fb) {
      this.w = w; this.h = h;
      this.fb = gl.createFramebuffer();
      this.depth = gl.createRenderbuffer();
      this.color = gl.createTexture();
      if (!this.fb || !this.depth || !this.color) return false;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.color);
      for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
      for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.bindRenderbuffer(gl.RENDERBUFFER, this.depth);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_STENCIL, w, h);
      gl.bindRenderbuffer(gl.RENDERBUFFER, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.color, 0);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.RENDERBUFFER, this.depth);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        return false;
      }
    } else gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
    return true;
  }
  end(width, height) {
    const X = this.X, gl = X.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    // Büyütürken doğrusal süzme komşu pikselleri zaten birleştirir.
    const stretch = width !== this.w || height !== this.h;
    if (stretch) gl.viewport(0, 0, width, height);
    gl.disable(gl.DEPTH_TEST);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.color);
    gl.useProgram(this.blit.p);
    gl.uniform1i(this.blit.u.image, 0);
    gl.uniform1i(this.blit.u.stretch, stretch ? 1 : 0);
    gl.uniform2f(this.blit.u.pixel, 1 / this.w, 1 / this.h);
    gl.bindBuffer(gl.ARRAY_BUFFER, X.skyBuf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    gl.disableVertexAttribArray(1);
    gl.disableVertexAttribArray(2);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindTexture(gl.TEXTURE_2D, null);
    X.lastBuf = X.cur = null;
  }
}

const ONE = new Float32Array([1, 1, 1]);
Object.assign(Game.prototype, {
  beginSurface(w, h) {
    const X = this.X;
    // Yüksek piksel yoğunluğunda orta kademelerin de çoklu örnekleme
    // maliyetini azalt. Gölge haritasının kendi derinlik tamponu ayrı.
    const lv = this.q?.lv;
    const heavy = lv >= 3 && lv <= 5 && this.view?.phase === 'play' &&
      w >= 1.2 * this.vw && w * h <= 1250000;
    // Düşük DPR'de 6 → 5 geçişi piksel sayısını zaten %35 artırıyor.
    // Küçük sahada aynı anda çoklu örneklemeye de geçme. Çim ve oyuncu
    // ayrıntısı yeni kademeyi izlesin, yakın çekimler kendi ayarında kalsın.
    const smallField = lv === 5 && this.view?.phase === 'play' && !this.rpOn &&
      (this.view.sub === 'live' || this.view.sub === 'ko') && w <= Math.round(this.vw * 0.72);
    const keepSurface = lv === 6 && (X.surface?.fb || X.resumeSurface);
    X.resumeSurface = false;
    const low = X.shdOff && (smallField || this.compactPitch(w) || keepSurface);
    if ((!low && !heavy) || !X.postOff) {
      if (X.surface?.fb) X.surface.release();
      return false;
    }
    if (X.surface === null) return false;
    try {
      if (!X.surface && X.gl.getContextAttributes()?.antialias) X.surface = new MatchSurface(X);
      if (X.surface?.begin(w, h)) return true;
    } catch { /* Gölgelendirici derlenemiyorsa normal çizime dön. */ }
    X.gl.bindFramebuffer(X.gl.FRAMEBUFFER, null);
    X.surface?.release();
    X.surface = null;
    return false;
  },
  // Düşük piksel yoğunluğunda kademe değişirken gerçek tampon aynı
  // kalabilir. Canlı saha ve tekrar aynı çizim genişliğini esas alsın.
  compactPitch(width = this.el.cv?.width) {
    return this.q?.lv === 6 && (this.pitchDensity?.level >= 2 ||
      (this.vw > 0 && width > 0 && width <= Math.round(this.vw * 0.72)));
  },
  canTrimField(width, distance) {
    // Dördüncü kademede yalnız düşük piksel yoğunluklu doğrudan
    // çizimde uzak ayrıntıları azalt. Ara tampon ve yakın çekim değişmez.
    const fourth = this.q?.lv === 4 && this.X?.directPitch === true;
    return (fourth || this.q?.lv === 5) && window.__qKilit == null &&
      width <= Math.round(this.vw * (fourth ? 0.76 : 0.72)) &&
      this.view.phase === 'play' && this.view.sub === 'live' && !this.view.drill && !this.rpOn &&
      !this.stalled && this.perf.last != null && this.drawWidth === this.vw && this.drawHeight === this.vh &&
      !(this.cam.pk > 0.02 || this.cam.ce > 0.02) && distance >= 13;
  },
  // Ara boyuttan çıkarken ve yükün sürüp sürmediğini ölçerken önce
  // çim ve çevre süzmesini hafiflet. Tekrar ve yakın çekimi koru.
  compactField() {
    const density = this.pitchDensity;
    if (this.q?.lv === 4 || this.q?.lv === 5) return !!this.measureField && density.lightField;
    return this.compactPitch() || (this.q?.lv === 6 && !this.rpOn && this.view?.sub === 'live' &&
      (density?.holdDetail === true || density?.fieldStall === true));
  },
  // Lobi açılırken kullanılmayan yağış programlarını derleme. Başarısız
  // bir sürücüde aynı programı her karede yeniden deneme.
  primeWeather() {
    this.primePrecipitation(this.weather());
  },
  primePrecipitation(wx) {
    if (!wx) return;
    this.prepareWeather(wx);
    // İlk yağış karesinde 2600 tanenin köşe ve indislerini üretme.
    const X = this.X, gl = X.gl;
    if (X.weatherMesh || !(wx === 1 ? this.rainProg && this.splProg : this.snowProg || this.snowPoints)) return;
    X.weatherMesh = weatherMesh(gl);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
    X.lastBuf = null;
  },
  prepareWeather(wx) {
    if (wx === 1 && !this.rainReady) this.prepareRain();
    if (wx === 2 && !this.snowReady) this.prepareSnow();
  },
  prepareRain() {
    const X = this.X;
    this.rainReady = true;
    try {
      this.rainProg = X.mkProg(RAIN_VS, RAIN_FS, ['aS']);
      this.splProg = X.mkProg(SPL_VS, SPL_FS, ['aS']);
    } catch (err) { console.warn('[hs] yağmur çizimi kapatıldı', err); }
  },
  prepareSnow() {
    const X = this.X;
    this.snowReady = true;
    if (this.fastTurf && X.directPitch && X.gl.getParameter(X.gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS) > 0) {
      const snow = '#define FIELD_TINT\n#define DISTANT_SNOW\n';
      try { this.snowTurf = X.mkProg(snow + TURF_FAST_VS, snow + '#define TURF_FAST\n' + TURF_FS, ['aP', 'aN', 'aC']); }
      catch (err) { console.warn('[hs] standart kar zeminine dönüldü', err && err.message); }
    }
    try { this.snowProg = X.mkProg(SNOW_VS, SNOW_FS, ['aS']); }
    catch (err) { console.warn('[hs] kar üçgenleri kullanılamıyor', err); }
    if (X.directPitch && X.gl.getParameter(X.gl.ALIASED_POINT_SIZE_RANGE)?.[1] >= 64) {
      const points = '#define SNOW_POINTS\n';
      try { this.snowPoints = X.mkProg(points + SNOW_VS, points + SNOW_FS, ['aS']); }
      catch { /* Üçgenlerle devam et. */ }
    }
  },
  initGL() {
    const X = this.X;
    X.directPitch = this.directPitch && X.gl.getContextAttributes()?.antialias === false;
    X.surfaceDraw = surfaceDrawExtension(X.gl);
    const mk = (fn, kind = 'lit') => { const mb = new MB(kind); fn(mb); return mb.build(X); };
    this.mk = mk;
    this.athR = new AthR(X);
    this.netProg = X.mkProg(NET_VS, NET_FS, ['aP', 'aT']);
    try { this.beamProg = X.mkProg(BEAM_VS, BEAM_FS, ['aP', 'aC']); }
    catch (err) { this.beamProg = null; console.warn('[hs] projektör', err && err.message); }
    this.crowdProg = X.mkProg(CROWD_VS, CROWD_FS, ['aP', 'aQ', 'aR']);
    this.rainProg = this.splProg = this.snowProg = this.snowPoints = null;
    this.rainReady = this.snowReady = false;
    try { this.turfProg = X.mkProg(TURF_VS, TURF_FS, ['aP', 'aN', 'aC']); } catch (err) { this.turfProg = null; console.warn('[hs] zemin gölgelendiricisi', err && err.message); }
    this.envProg = null;
    try {
      const env = '#define ENV_PER_PIXEL\n';
      this.envProg = X.mkProg(env + ARENA_VS, env + ARENA_FS, ['aP', 'aN', 'aC']);
    }
    catch (err) { console.warn('[hs] standart çevre ışığına dönüldü', err && err.message); }
    this.arenaProg = null;
    try { this.arenaProg = X.mkProg(ARENA_VS, ARENA_FS, ['aP', 'aN', 'aC']); }
    catch (err) { console.warn('[hs] standart tribün ışığına dönüldü', err && err.message); }
    this.snowTurf = this.wideTurf = this.fastTurf = this.midTurf = null;
    if (this.turfProg) {
      const tint = X.directPitch && X.gl.getParameter(X.gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS) > 0
        ? '#define FIELD_TINT\n' : '';
      try { this.wideTurf = X.mkProg(tint + TURF_WIDE_VS, tint + TURF_WIDE_FS, ['aP', 'aN', 'aC']); }
      catch (err) { console.warn('[hs] uzak zeminde standart çizim', err && err.message); }
      const mid = '#define TURF_MID\n';
      try { this.midTurf = X.mkProg(mid + TURF_VS, mid + TURF_FS, ['aP', 'aN', 'aC']); }
      catch (err) { console.warn('[hs] standart gölgeli zemine dönüldü', err && err.message); }
      try { this.fastTurf = X.mkProg(tint + TURF_FAST_VS, tint + '#define TURF_FAST\n' + TURF_FS, ['aP', 'aN', 'aC']); }
      catch (err) { console.warn('[hs] hızlı zemin kullanılamıyor', err && err.message); }
    }
    this.crowdJ = new Float32Array(3); this.crowdA = new Float32Array(3);
    this.scoreCv = document.createElement('canvas');
    this.scoreCv.width = 512; this.scoreCv.height = 128;
    this.clockCv = document.createElement('canvas');
    this.clockCv.width = 144; this.clockCv.height = 80;
    this.scoreState = null;
    this.tex = {
      // Tek renkli filede yalnız örtücülüğü süz. Saydam gözler ipi karartmasın.
      fence: repTex(X, netCanvas(0.9, 128, 6, 2.4), true, X.gl.ALPHA),
      gnet: repTex(X, netCanvas(0.95, 128, 4, 3.2), true, X.gl.ALPHA),
      ads: null, sign: repTex(X, this.scoreCv, false),
      grass: this.turfProg ? repTex(X, grassCanvas()) : null,
    };
    this.adsImg = null;
    this.grassFilter = null;
    this.compactGrass = false;
    this.compactFence = false;
    this.textureAniso = X.aniso ? Math.min(8, X.gl.getParameter(X.aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 1) : 1;
    this.makeAds();
    this.W = null;
    this.sh = null;
    [this.ballM, this.ballMS] = buildBalls(X);
  },
  makeAds() {
    const X = this.X;
    const cv = adsCanvas(this.brand, this.res.logoCv, this.res.img);
    if (this.tex.ads) X.gl.deleteTexture(this.tex.ads);
    this.tex.ads = repTex(X, cv, false);
    this.adsImg = this.res.img;
  },
  buildWorld(seed) {
    const X = this.X, mk = this.mk;
    if (this.W && this.W.seed === seed) return;
    this.freeWorld();
    const glow = [];
    const W = { seed };
    W.turf = turfMesh(X, seed);
    if (X.directPitch && this.wideTurf) W.coarseTurf = turfMesh(X, seed, true);
    // Görünmeyen aralıklar zeminde 42, tribün ve çevre panolarında 48
    // üçgene kadar tek çağrıda kalır. Daha geniş boşlukları atla.
    W.lines = staticMesh(X, linesModel, true, 42);
    {
      const a = new MB(), t = new MB('tex');
      boardsModel(a, t);
      W.boardsL = quadMesh(X, a, 10, 6, 48, true); // iki pano, her birinde üç kaplama yüzü
      W.boardsT = quadMesh(X, t, 8, 2, 16, true);
    }
    W.fence = [-1, 0, 1].map(sd => {
      const net = new MB('tex');
      const layered = !!X.surfaceDraw;
      const L = staticMesh(X, (mb, split) => fenceModel(mb, net, sd, split, layered), true, layered ? 12 : 48);
      // Her kale arkasında 58 file dilimi var. İkişer dilimlik kutular
      // bir kalenin sonuyla diğerinin başını aynı sınıra almaz.
      return { L, N: buildNet(X, { mb: net }, sd ? 4 : 2, true), sd };
    });
    W.fieldFence = W.fence.map(({ sd, N }) => ({ sd, N: N.field || N }));
    // Çoklu çizim yoksa görünen ilk ve son çubuk arasını tek çağrıda tut.
    W.goalF = [-1, 1].map(s => {
      const frame = staticMesh(X, (mb, split) => goalFrameModel(mb, s, split), true, X.surfaceDraw ? 24 : Infinity);
      frame.bounds = blockBounds(frame.parts);
      return frame;
    });
    W.goalN = [-1, 1].map(s => buildNet(X, goalNetModel(new MB('tex'), s), 12, true));
    W.fieldGoalN = W.goalN.map(net => net.field || net);
    W.masts = staticMesh(X, (mb, split) => {
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        lightMastModel(mb, sx * (HX + 3.6), sz * (HZ + 3.4), glow, split);
        split();
      }
    }, true);
    const sign = new MB('tex');
    W.env = environmentMesh(X, sign, seed);
    W.sign = quadMesh(X, sign, 8, 1);
    // tribünler (iki uzun kenar; yalnız kameranın karşısındaki çizilir) + seyirciler
    W.stand = standMeshes(X, seed);
    {
      const gl = X.gl;
      W.crowd = [-1, 1].map(sd => crowdMesh(X, sd, seed));
      X.lastBuf = null;
      if (this.tex.crowd) gl.deleteTexture(this.tex.crowd);
      this.tex.crowd = makeTexture(X, crowdAtlas(seed));
    }
    W.glow = glow;
    W.cones = mk(mb => floodBeams(mb, glow, false), 'un');
    W.wideCones = mk(mb => floodBeams(mb, glow, true), 'un');
    // işaretler
    W.ring = mk(markerStrip, 'un');
    W.disk = mk(ballGlowFan, 'un');
    W.ballHint = mk(mb => {
      // Açık ve koyu formalar için iki ince, iç içe kenar.
      mb.disc(0, 0, 0, 0.68, 0.68, 24, [1, 1, 0.9, 0.34], [1, 1, 0.9, 0.14]);
      const point = (i, r) => [r * Math.cos(i * TAU / 24), 0, r * Math.sin(i * TAU / 24)];
      for (const [a, b, color] of [[0.68, 0.91, [1, 1, 0.87, 0.94]], [0.91, 1.08, [0.02, 0.09, 0.14, 0.82]]]) {
        for (let i = 0; i < 24; i++) mb.quad(point(i, a), point(i + 1, a), point(i + 1, b), point(i, b), color);
      }
    }, 'un');
    W.chev = mk((mb) => { mb.tri([-0.34, 0.42, 0], [0.34, 0.42, 0], [0, 0, 0], [1, 1, 1, 1]); }, 'un');
    W.card = mk((mb) => { mb.tri([-0.045, 0, 0], [0.045, 0, 0], [0.045, 0.125, 0], [1, 1, 1, 1]); mb.tri([-0.045, 0, 0], [0.045, 0.125, 0], [-0.045, 0.125, 0], [1, 1, 1, 1]); }, 'un');
    W.arrow = mk((mb) => { mb.quad([-0.07, 0, 0], [0.07, 0, 0], [0.07, 0, 1], [-0.07, 0, 1], [1, 1, 1, 0.85]); mb.tri([-0.22, 0, 1], [0.22, 0, 1], [0, 0, 1.38], [1, 1, 1, 0.95]); }, 'un');
    this.W = W;
  },
  // seyirciler: uzun kenarların dışında birkaç kişi (bankta oturan, file önünde ayakta); gollerde tepki verir
  buildFans(seed) {
    this.fans = [];
    if (this.q && this.q.lv >= 3) return;
    const R = KY_R(seed * 31 + 5), TEE = ['#f2f2f0', '#16181d', '#8a8f98', '#e8463c', '#2f74ea', '#d9c49a', '#3b5d3a', '#7a2433'], PANT = ['#1f2a44', '#2b2d33', '#5b6068', '#384a63', '#1a1b20'];
    const SPOT = [[-8.2, 'sit'], [-6.9, 'sit'], [6.1, 'sit'], [7.6, 'sit']];
    for (const s of [-1, 1]) {
      SPOT.forEach(([x, kind], i) => {
        const c = Math.floor(R() * 12), st = masa().styleOf(c), team = R() < 0.5 ? 0 : 1;
        const tee = i % 3 === 0 ? TEAM[team].hex : TEE[Math.floor(R() * TEE.length)];
        const kit = { hex: tee, dark: hexOf(mixh(tee, '#000000', 0.25)), trim: tee, short: PANT[Math.floor(R() * PANT.length)], sock: '#111' };
        const model = { skin: st.skin, hairS: st.hairS, hairC: st.hairC, kit, casual: true, boot: R() < 0.5 ? ['#f3f3f0', '#d8d8d4', '#e9e9e6'] : ['#1b1c21', '#f3f3f0', '#f3f3f0'], q: 0.7 };
        const cv = athCanvas({ kit, casual: true, team, num: 0, skin: st.skin, hairC: st.hairC, hairS: st.hairS, seed: c * 7 + i, print: R() < 0.4 ? '#ffd23f' : null });
        const a = new Ath(c * 5 + i + (s > 0 ? 40 : 0));
        const z = s * (kind === 'sit' ? HZ + 1.68 : HZ + 2.5 + R() * 0.6);
        this.fans.push({ a, mm: this.athR.make(model, cv), x: x + (R() - 0.5) * 0.5, z, s, kind, team });
      });
    }
  },
  stepFans(dt) {
    this.stepCrowd(dt);
    if (this.W && !this.fans && !this.eco && this.q?.lv < 3 &&
        (this.view?.phase === 'play' || !this.pitchDensity.opening)) this.buildFans(this.W.seed);
    if (!this.fans || !this.fans.length || this.eco || this.q?.lv >= 3) return;
    const t = this.time, B = this.ball, gA = (performance.now() - (this.goalAt || -1e9)) / 1000, v = this.view;
    const goal = v && v.phase === 'play' && v.sub === 'goal' && gA < 5;
    for (const f of this.fans) {
      if (f.s === (this.cam.side || 1)) continue;   // kameranın arkasındakiler görünmez
      const a = f.a;
      a.x = f.x; a.z = f.z; a.yaw = f.s > 0 ? Math.PI : 0;
      if (goal && f.team === this.goalTeam) a.cheer(t, (f.a.seed % 2) ? 1 : 0);
      else if (goal) a.sad(t, f.a.seed);
      else if (f.kind === 'sit') a.sit(t);
      else a.idle(t, 0);
      a.look(B.x - f.x, B.y - 1.6, B.z - f.z, 0.8);
      a.solve(dt);
    }
  },
  // tribün: takım başına zıplama (J) ve kol kaldırma oranı (A); 2 = tarafsız
  stepCrowd(dt) {
    const J = this.crowdJ, A = this.crowdA, v = this.view;
    if (!J) return;
    const tJ = [0, 0, 0], tA = [0.05, 0.05, 0.04];
    const gA = (performance.now() - (this.goalAt || -1e9)) / 1000, mood = this.crMood || 0;
    if (v && v.phase === 'play' && v.sub === 'intro') { tJ[0] = tJ[1] = 0.25; tA[0] = tA[1] = 0.65; tA[2] = 0.45; }
    else if (v && v.phase === 'play' && gA < 7.5 && this.goalTeam >= 0) {
      const k = gA < 4.5 ? 1 : 1 - (gA - 4.5) / 3, t = this.goalTeam;
      tJ[t] = k; tA[t] = 0.9 * k; tJ[2] = 0.35 * k; tA[2] = 0.4 * k; tA[1 - t] = 0.02;
    } else if (v && v.phase === 'final' && v.win >= 0) { tJ[v.win] = 0.8; tA[v.win] = 0.75; tA[2] = 0.3; }
    else {
      const m = Math.max(0, mood - 0.45) / 0.55;
      for (let i = 0; i < 3; i++) tA[i] += 0.32 * m;
      const cr = this.snd && this.snd.cr;
      if (cr && cr.chEnd > cr.c.currentTime) for (let i = 0; i < 3; i++) tA[i] = Math.max(tA[i], 0.22 + 0.2 * (0.5 + 0.5 * Math.sin(this.time * 6.6)));
    }
    const k = 1 - Math.exp(-dt * 4);
    for (let i = 0; i < 3; i++) { J[i] += (tJ[i] - J[i]) * k; A[i] += (tA[i] - A[i]) * k; }
  },
  freeWorld() {
    if (this.fans) { this.fans.forEach((f) => this.athR.free(f.mm)); this.fans = null; }
    if (this.ref) { this.athR.free(this.ref.mm); this.ref = null; }
    const W = this.W;
    if (!W || !this.X || this.X.gl.isContextLost()) { this.W = null; return; }
    const X = this.X;
    // Her modelin köşe ve varsa indeks tamponunu birlikte bırak.
    const meshes = [
      W.turf, W.coarseTurf, W.lines, W.boardsL, W.boardsT, ...W.goalF, ...W.goalN, W.masts,
      W.env, W.sign, W.cones, W.wideCones, W.ring, W.disk, W.ballHint, W.chev, W.arrow, W.card,
      ...W.fence.map(f => f.L), ...W.fence.map(f => f.N), ...(W.stand || []).map(st => st.m), ...(W.crowd || [])
    ];
    for (const mesh of meshes) {
      if (mesh?.ib) X.gl.deleteBuffer(mesh.ib);
      if (!mesh?.sharedVertices) freeMesh(X, mesh);
    }
    this.W = null;
  },
  // hakem: siyah forma; oyunu çaprazdan izler, faulde yerine koşar, gerekirse kart gösterir (yalnız görüntü)
  makeRef() {
    if (this.ref || !this.athR) return;
    const st = masa().styleOf(4), lowQ = !!(this.q && this.q.lv >= 4);
    const kit = { hex: '#1b1d24', dark: '#0c0d11', trim: '#f2d21b', short: '#121318', shortT: '#f2d21b', sock: '#121318', sockT: '#f2d21b' };
    const model = { skin: st.skin, hairS: st.hairS, hairC: st.hairC, kit, boot: ['#15161a', '#3a3b40', '#15161a'], q: lowQ ? 0.7 : 1 };
    const cv = athCanvas({ kit, ref: true, team: 2, num: '', name: 'HAKEM', sponsor: '', skin: st.skin, hairC: st.hairC, hairS: st.hairS, seed: 77, hi: !lowQ });
    this.ref = { a: new Ath(991), mm: this.athR.make(model, cv), x: -2, z: -HZ * 0.45, vx: 0, vz: 0, f: Math.PI / 2, card: 0 };
  },
  stepRef(dt) {
    const v = this.view;
    if (!v || v.phase !== 'play' || !this.X || this.lost) return;
    if (!this.ref) this.makeRef();
    const r = this.ref, B = this.ball, sub = v.sub, sp = v.sp, now = performance.now();
    let tx, tz;
    if ((sub === 'foul' || sub === 'fk' || sub === 'pen') && sp) {
      // faul yerinin yanı; penaltıda ceza alanı çizgisinin köşesi
      const da = HS.dirOf(sp.t);
      if (sub === 'pen') { tx = sp.x - da * 1.8; tz = -4.6; }
      else { tx = sp.x - da * 2.2; tz = sp.z + (sp.z > 0 ? -3.2 : 3.2); }
    } else if (sub === 'goal' || sub === 'end') { tx = 0; tz = -3.6; }
    else if (sub === 'ko' || sub === 'intro') { tx = -2.5; tz = -HZ * 0.42; }
    else {
      // çapraz sistem: top sağ yarıdaysa alt kenara yakın, sol yarıdaysa üst kenara yakın; oyunun biraz gerisinde
      const side = B.x >= 0 ? -1 : 1;
      tx = B.x * 0.72; tz = B.z * 0.35 + side * 6.2;
    }
    // topun yolundan ve oyuncuların içinden çekil
    const bdx = tx - B.x, bdz = tz - B.z, bd = Math.hypot(bdx, bdz);
    if (bd < 4.5 && sub === 'live') { const k = (4.5 - bd) / Math.max(0.5, bd); tx += bdx * k; tz += bdz * k; }
    for (const e of this.ents) {
      if (e.rx === undefined) continue;
      const dx = tx - e.rx, dz = tz - e.rz, d = Math.hypot(dx, dz);
      if (d < 1.4) { const k = (1.4 - d) / Math.max(0.3, d); tx += dx * k; tz += dz * k; }
    }
    tx = clamp(tx, -HX + 2, HX - 2); tz = clamp(tz, -HZ + 1.2, HZ - 1.2);
    const dx = tx - r.x, dz = tz - r.z, d = Math.hypot(dx, dz);
    const want = d < 0.6 ? 0 : d < 3 ? 1.6 : d < 8 ? 4.2 : 6.6;
    const wx = d > 1e-3 ? (dx / d) * want : 0, wz = d > 1e-3 ? (dz / d) * want : 0, k = 1 - Math.exp(-dt * 3.2);
    r.vx += (wx - r.vx) * k; r.vz += (wz - r.vz) * k;
    r.x += r.vx * dt; r.z += r.vz * dt;
    const s = Math.hypot(r.vx, r.vz);
    const lookF = Math.atan2(B.z - r.z, B.x - r.x);
    r.f = angLerp(r.f, s > 3.5 ? Math.atan2(r.vz, r.vx) : lookF, 1 - Math.exp(-dt * 6));
    const a = r.a;
    a.x = r.x; a.z = r.z; a.yaw = Math.PI / 2 - r.f;
    const ck = r.card ? (now - r.card) / 1000 : -1;
    r.show = ck > 0.2 && ck < 2.2 && s < 1.2;
    if (ck > 0 && ck < 2.4 && s < 1.2) a.refCard(sst(0, 0.25, ck) * (1 - sst(2.0, 2.4, ck)));
    else if (s > 0.3) a.loco(s, dt, {});
    else a.idle(this.time, 3);
    a.look(B.x - r.x, B.y - 1.62, B.z - r.z, 0.9);
    a.solve(dt);
  },
  entMesh(e) {
    const lowQ = this.eco || this.q?.lv >= 4;
    // İlk çizimden sonra kalite düşerse eski ayrıntılı modelleri tek karede yenileme.
    if (e.mm) {
      if (e.lowQ === lowQ || this.time < this.nextMeshAt) return e.mm;
      // Geçici bir kalite artışında gölge haritası ve yeni formaları aynı kareye
      // yığma. Düşüşte bellek boşaltmayı ve forma değişikliğini bekletme.
      if (!lowQ && this.time < this.upgradeAt) return e.mm;
      this.freeEnt(e);
      this.nextMeshAt = this.time + 0.15;
    }
    e.lowQ = lowQ;
    const kit0 = e.kp ? KEEPER[e.team] : TEAM[e.team];
    const st = masa().styleOf(e.c);
    const kit = Object.assign({}, kit0, { shortT: kit0.trim, sockT: kit0.trim });
    const model = { skin: st.skin, hairS: st.hairS, hairC: st.hairC, kit, keeper: e.kp, glove: kit0.glove, boot: bootsOf(e.look, e.c, e.num), q: lowQ ? 0.7 : 1 };
    const cv = athCanvas({ kit, pattern: e.look >> 3, keeper: e.kp, team: e.team, num: e.num, name: String(e.n || '').replace(/\s*[\u{1F916}\u{1F9E4}]\s*$/u, ''), sponsor: (this.brand && this.brand.name) || 'NFC DÜNYASI', skin: st.skin, hairC: st.hairC, hairS: st.hairS, seed: e.c * 13 + e.num, hi: !lowQ });
    e.mm = this.athR.make(model, cv);
    return e.mm;
  },
  freeEnt(e) {
    if (!e.mm || !this.X || this.X.gl.isContextLost()) { e.mm = null; return; }
    this.athR.free(e.mm);
    e.mm = null;
  },

  // Arka planın çizilmediği lobi karelerinde birer futbolcu hazırla.
  // Sıra bekleyen eski oyuncuları tutmamak için güncel kadroya bak.
  prepareRoster() {
    if (!this.X || this.lost || (this.pitchDensity.opening && window.__qKilit == null) || this.el.settings.open || document.hidden) return;
    if (this.q?.lv === 6 && this.X.surface?.fb && this.athR.closeLight === undefined &&
        this.ents[0]?.mm?.distant && this.lastT - this.lastDraw < 34) {
      this.athR.primeField(this.ents[0].mm, this.view.startAt - this.srvNow());
    }
    // Ölçümden sonra kalite düşmüşse eski kadroyu da karelere yay.
    const downgrade = this.q?.lv === 6 && this.view.startAt && !(this.time < this.nextMeshAt);
    const e = this.ents.find(e => !e.mm) || (downgrade && this.ents.find(e => e.lowQ === false));
    if (e) {
      const actor = this.entMesh(e);
      this.athR.prepare(actor, e.lowQ && this.pitchDensity.level >= 2 ? 'distant' : 'far');
      return;
    }
    // Geri sayım sonradan kısalabilir. Tahmin sadece çizim kaynaklarını
    // hazırlar, maçın zeminini ve hava durumunu başlangıç paketi belirler.
    const start = this.view.startAt;
    if (start && this.view.opt?.wx === 0 && this.X.forecastAt !== start) {
      const left = start - this.srvNow();
      if (left > 1000 && left <= 3500) {
        this.X.forecastAt = start;
        const wx = HS.surfaceOf(0, start) - 1;
        if (wx) { this.primePrecipitation(wx); return; }
      }
    }
    // İlk geniş kamera geçişinde tüm uzak modelleri aynı anda yükleme.
    // Önce normal kadroyu tamamla, sonra boş kare başına bir model hazırla.
    if ((this.q?.lv === 4 || this.q?.lv === 5) && this.X.directPitch && (window.devicePixelRatio || 1) <= 1 &&
        this.view.startAt && !this.view.drill) {
      const next = this.ents.find(e => e.lowQ && !e.mm.distant);
      if (next) this.athR.prepare(next.mm, 'distant');
      else if (this.q.lv === 5 && this.el.cv?.width <= 540) {
        const small = this.ents.find(e => e.lowQ && !e.mm.micro);
        if (small) this.athR.prepare(small.mm, 'micro');
      }
      return;
    }
    // En düşük kademede açılışta yalnızca uzak modeller görünür. İlk golde
    // yakın plan için tüm takımı aynı anda yüklemek yerine geri sayıma yay.
    if (this.q?.lv !== 6 || !this.view?.startAt) return;
    if (!this.ref) { this.makeRef(); return; }
    // Tanıtım kamerası hakemi de uzaktan gösterir. Sahaya çıkarken
    // ilk kez ağ üretmek yerine ona da bir boş kare ayır.
    if (!this.ref.mm.distant) { this.athR.prepare(this.ref.mm, 'distant'); return; }
    // Doğrudan çizimde ara tampon yokken de küçük saha modeli kullanılır.
    // Lobi sırasında çözünürlük düşmüşse eksik uzak
    // modelleri tamamla. Her boş karede en fazla bir model hazırla.
    const warmSmall = this.el.cv?.width <= 540 && this.compactPitch() &&
      (this.X.directPitch || this.X.surface !== null);
    for (const key of warmSmall ? ['distant', 'micro', 'far', 'near'] : ['distant', 'far', 'near']) {
      // Küçük sahada kutlama kamerası saha oyuncularından yalnızca
      // golcüyü izler. Kaleciler ve hakem arka planda da yakın ağ kullanır.
      const keepersOnly = warmSmall && key === 'near';
      const next = this.ents.find(p => p.lowQ && (!keepersOnly || p.kp) && !p.mm[key]);
      if (next) { this.athR.prepare(next.mm, key); return; }
      if (!this.ref.mm[key]) { this.athR.prepare(this.ref.mm, key); return; }
    }
    // Gol kamerası yaklaşırken birkaç saha oyuncusu aynı karede tekrar
    // ağına geçebilir. Önce açılış modellerini bitir, sonra boş kare başına
    // bir oyuncu hazırla. Kaleciler ve hakem bu geçişi kullanmıyor.
    if (warmSmall && !this.view.drill) {
      const next = this.ents.find(e => e.lowQ && !e.kp && !e.mm.replay);
      if (next) this.athR.prepare(next.mm, 'replay');
    }
  },

  replayEye(c, gx, w) {
    c.ex = gx * (HX - lerp(5.5, 3, w));
    c.ey = lerp(2.6, 2, w);
    c.ez = (c.side || 1) * (HZ - 1.6);
  },
  replayFov(aspect) {
    return aspect < 1.2 ? 0.9 : 0.6;
  },
  // Kayıt ve oynatım aynı takip hızını kullansın. Süre ağır çekimde geçen ms.
  trackReplayBall(target, x, y, z, ms) {
    const k = 1 - Math.pow(0.8, ms * 0.03);
    target[0] += (x - target[0]) * k;
    target[1] += (Math.max(0.6, y) - target[1]) * k;
    target[2] += (z - target[2]) * k;
  },
  // Klip boyunca topa bakan kamerada kalçanın derinliğinden boyu kestir.
  // Tahmin yalnız ön yükleme içindir. Çizimde son sözü kemik matrisi söyler.
  replayCandidates(rp, width, height) {
    const aspect = width / height, tan = Math.tan(this.replayFov(aspect) / 2);
    const pixels = 0.9 * height / tan, ids = new Set(), eye = { side: rp.cam.side };
    // Uzaktan yaklaşan oyuncuda ilk karedeki eşiği tekrar kullanma.
    // Hakem için ilk yuva, futbolcular için sonraki yuvalar ayrılır.
    const small = new Uint8Array(rp.poses.length + 1), last = new Uint16Array(small.length);
    const span = Math.max(1, rp.t1 - rp.t0);
    const first = rp.frames[0].b, target = [first[0], first[1], first[2]];
    for (let k = 0; k < rp.frames.length; k++) {
      const { t, b, E, rf } = rp.frames[k];
      this.replayEye(eye, rp.gx, (t - rp.t0) / span);
      this.trackReplayBall(target, b[0], b[1], b[2], k ? (t - rp.frames[k - 1].t) / REPLAY_RATE : 1000 / 30);
      const vx = target[0] - eye.ex, vy = target[1] - eye.ey, vz = target[2] - eye.ez;
      const length = Math.hypot(vx, vy, vz), flat = Math.hypot(vx, vz);
      for (let i = rf && rp.ref ? -1 : 0; i < rp.poses.length; i++) {
        if (ids.has(i)) continue;
        const pose = i < 0 ? rf : E, o = i < 0 ? 0 : i * 44;
        if (i >= 0 && !pose[o + 43]) continue;
        const dx = pose[o] - eye.ex, dz = pose[o + 1] - eye.ez;
        const depth = (dx * vx + (0.95 - eye.ey) * vy + dz * vz) / length;
        const min = fullDetailAt(rp.poses[i]?.replayBackground, small[i + 1]);
        small[i + 1] = depth <= 0 || pixels < depth * min;
        if (small[i + 1] || pixels >= depth * replayDetailAt(false)) continue;
        if (Math.abs(dx * vz - dz * vx) > flat * (depth * aspect * tan + 0.5)) continue;
        // Tek örneklik sınır geçişini önceden yükleme. Çizim gerekirse yine hazırlar.
        if (k && last[i + 1] === k) ids.add(i);
        last[i + 1] = k + 1;
      }
    }
    return { width, height, ids };
  },
  // Gol sevincinde kare başına en fazla bir model. Ekran dönerse
  // kalan oyuncuları yeni tampon boyutuna göre yeniden değerlendir.
  prepareReplay() {
    const rp = this.rp;
    if (!rp || this.rpOn || !this.compactPitch()) return;
    const { width, height } = this.el.cv;
    // Kamera yaklaşmadan golcüyü hazırla. O karede tekrar ağını beklet.
    if (width <= 540 && this.view?.sub === 'goal' && this.view.cel) {
      const scorer = this.ents[this.view.cel.i];
      const needsScorer = scorer?.lowQ && scorer.mm && !scorer.mm.near;
      // Yoğun karelerde boş zaman bildirimi tekrar başlayana kadar gelmeyebilir.
      // Kamera yarı yoldaysa golcüyü arka plan modellerinden önce yükle.
      const goalOnly = !rp.frames && this.cam.ce < 0.8 && window.requestIdleCallback;
      if (needsScorer && (!goalOnly || this.cam.ce >= 0.5)) {
        this.athR.prepare(scorer.mm, 'near');
        return;
      }
      if (goalOnly && rp.nearPending) return;
      const next = needsScorer ? scorer :
        goalOnly && this.ents.find(e => !e.kp && e.lowQ && e.mm && !e.mm.near);
      if (next) {
        const renderer = this.athR, actor = next.mm;
        rp.nearPending = true;
        window.requestIdleCallback(deadline => {
          rp.nearPending = false;
          if (deadline.timeRemaining() < 6 || this.dead || this.lost || document.hidden ||
              this.rp !== rp || rp.frames || this.view?.sub !== 'goal' || this.athR !== renderer ||
              next.mm !== actor || actor.near || this.el.cv.width > 540 || !this.compactPitch()) return;
          renderer.prepare(actor, 'near');
        });
        return;
      }
    }
    if (!rp.frames) return;
    if (rp.warm?.width !== width || rp.warm?.height !== height) {
      rp.warm = this.replayCandidates(rp, width, height);
    }
    for (const i of rp.warm.ids) {
      const e = i < 0 ? this.ref : this.ents[i];
      if (!e?.mm || e.mm.replay || e.mm.model.q >= 1) continue;
      this.athR.prepare(e.mm, 'replay');
      break;
    }
  },

  /* ---------- karakter pozları ---------- */
  stepAvs(dt) {
    const v = this.view;
    if (!v || !this.ents.length) return;
    const B = this.ball, t = this.time, now = this.srvNow(), rt = now - INTERP;
    const sub = v.phase === 'play' ? v.sub : v.phase;
    const carrier = this.actSeg?.own ?? -1;
    const duel = sub === 'live' && carrier >= 0 ? this.shieldOf(carrier) : null;
    const goalT = this.goalTeam, gAge = (performance.now() - (this.goalAt || -1e9)) / 1000;
    const won = v.phase === 'final' ? v.win : sub === 'end' ? (v.sc ? (v.sc[0] === v.sc[1] ? -1 : v.sc[0] > v.sc[1] ? 0 : 1) : -1) : -2;
    this.ents.forEach((e, i) => {
      if (e.rx === undefined) return;
      let a = e.av;
      if (!a) a = e.av = new Ath(e.c * 7 + i * 3 + 1);
      const me = i === this.meI && this.playing();
      const sp = Math.hypot(e.vx, e.vz);
      const yaw = Math.PI / 2 - e.rf;
      // Pozisyon düzeltmesi ve tekrar kamerası adım sayılmaz.
      const dx = e.rx - (e.lastX ?? e.rx), dz = e.rz - (e.lastZ ?? e.rz);
      e.lastX = e.rx; e.lastZ = e.rz;
      const dist = Math.hypot(dx, dz);
      const reset = a.fresh || dist > 1.5;
      const dyaw = reset ? 0 : angLerp(0, yaw - a.yaw, 1);
      e.turn = reset ? 0 : lerp(e.turn || 0, clamp(dyaw / dt, -8, 8), 1 - Math.exp(-dt * 17));
      e.acc = reset ? 0 : lerp(e.acc || 0, clamp((sp - (e.spP ?? sp)) / dt, -20, 20), 1 - Math.exp(-dt * 13));
      e.spP = sp;
      a.x = e.rx; a.z = e.rz; a.yaw = yaw;
      const tNow = me ? now : rt;
      const hitTime = !me && (e.wasW || e.contactAt === e.kickAt) ? this.ballT : tNow;
      const airTime = !me && e.contactAt === e.airAt ? this.ballT : tNow;
      const tk = (hitTime - e.kickAt) / 1000;
      const kind = e.kickK || 'pass';
      const WD = (WIND[kind] || 100) / 1000;
      const owner = !!(this.actSeg && this.actSeg.own === i);
      const dBall = Math.hypot(B.x - e.rx, B.z - e.rz);
      if (reset || sub !== 'live') e.getUpAt = null;
      else if (e.st & 4) e.getUpAt = tNow;
      const distance = reset ? 0 : Math.min(dist, (sp + 1.2) * dt);
      const cf = Math.cos(e.rf), sf = Math.sin(e.rf);
      const forward = sp > 0.15 ? (cf * e.vx + sf * e.vz) / sp : 1;
      const lateral = sp > 0.15 ? (sf * e.vx - cf * e.vz) / sp : 0;
      let look = 1, onFeet = false, impact = 0, plant = false, airStrike = false;
      if (e.kp && e.dive) {
        const { pl, recovery } = e.dive;
        const k = sst(0, 1, e.dive.k);
        if (pl.r !== 'miss') impact = sst(0.68, 1, k) * (1 - sst(0.1, 0.38, recovery));
        if (Math.abs(pl.z - pl.z0) > 0.7) {
          const side = Math.sign(pl.z - pl.z0) * -Math.sign(Math.cos(e.rf) || 1);
          a.dive(side, k, pl.y, recovery); look = 0.4;
        } else {
          const response = pl.t1 <= pl.t0 && pl.r === 'miss' ? 0 : k * (1 - sst(0, 1, recovery));
          a.blockShot(response, pl.y, t);
        }
      } else if (e.airK && (airTime - e.airAt) > -450 && (airTime - e.airAt) < 560) {
        // havadan vuruş: kafa (sıçrayarak) ya da vole
        const ta = (airTime - e.airAt) / 1000;
        airStrike = true;
        impact = sst(-0.06, 0, ta) * (1 - sst(0.035, 0.12, ta));
        if (e.airK === 'hd') { a.header(ta, e.airY || 1.6); look = ta < 0.04 ? 1 : 0.35; }
        else { a.volley(ta, e.airY || 0.8, e.airPw || 0.7, e.airJ || 0); look = 0.6; }
      } else if (e.kickAt > 0 && tk > -WD && tk < 0.5 && kind === 'throw') { a.throwB(tk, WD); look = 0.5; }
      else if (e.kickAt > 0 && tk > -WD && tk < 0.5) {
        // Vuruş boyunca aynı ayak kullanılır. Öncelik topun bulunduğu tarafındır.
        if (e.kickStamp == null || Math.abs(e.kickStamp - e.kickAt) > 200) {
          const side = (B.z - e.rz) * Math.cos(e.rf) - (B.x - e.rx) * Math.sin(e.rf);
          e.kickJ = Math.abs(side) > 0.045 && dBall < 1.1 ? (side > 0 ? 0 : 1) : (Math.cos(a.gait) < 0 ? 0 : 1);
        }
        e.kickStamp = e.kickAt;
        impact = sst(-0.085, -0.04, tk) * (1 - sst(0.055, 0.15, tk));
        // Yakında top gecikmesizdir. Koşanın vuruşunu eski konumunda bırakma.
        if (!me && e.contactAt === e.kickAt && impact && !e.kp) {
          const ux = e.contactPoint[0] - cf * HS.FOOT - e.rx;
          const uz = e.contactPoint[2] - sf * HS.FOOT - e.rz;
          const w = impact * Math.min(1, 0.48 / (Math.hypot(ux, uz) || 1));
          a.x += ux * w; a.z += uz * w;
        }
        a.kick(tk, WD, e.kickPw || 0.5, kind, e.kickJ);
        plant = !e.kp && !(e.st & 1) && !e.slide;
        // Pas sonrası koşu sürüyorsa vuruş pozunda yarım saniye kayma.
        if (tk > 0.09 && sp > 0.15) {
          const follow = sst(0.09, kind === 'pass' ? 0.27 : 0.38, tk);
          a.tA.set(a.g);
          a.loco(sp, dt, { distance, forward, lateral, turn: e.turn, acc: e.acc });
          a.mixTo(a.tA, 1 - follow);
          a.air *= follow;
        }
        if (tk >= 0 && tk < 0.1 && e.kickFx !== e.kickAt) {
          e.kickFx = e.kickAt;
          this.turf(e.rx + cf * HS.FOOT, e.rz + sf * HS.FOOT, e.kickPw);
        }
      } else if (e.tkAt && tNow - e.tkAt < 380 && tNow >= e.tkAt) { a.tackle((tNow - e.tkAt) / 1000, 0); }
      else if (e.st & 4) { a.fall(); look = 0; }
      else if (e.getUpAt != null && tNow - e.getUpAt < 230 && sp < 2.8) { a.recover((tNow - e.getUpAt) / 1000); look = 0.55; }
      else if (e.sk && tNow >= e.sk.t0 && tNow - e.sk.t0 <= HS.SKILL[e.sk.k] * 1000 + 40) { a.skill(e.sk.k, (tNow - e.sk.t0) / 1000, e.sk.side, sp, dt); look = 0.5; }
      else if (!e.kp && e.rcvAt && tNow - e.rcvAt > -100 && tNow - e.rcvAt < 360) { a.receive((tNow - e.rcvAt) / 1000, e.rcvH || 0.2, e.rcvS || 1, sp, dt); look = 0.8; }
      else if (sub === 'goal' || sub === 'end' || v.phase === 'final') {
        const happy = sub === 'goal' ? goalT === e.team : won === e.team;
        const sad = sub === 'goal' ? goalT !== e.team : won >= 0 && won !== e.team;
        const cel = sub === 'goal' ? v.cel : null, isCel = !!cel && cel.i === i;
        const ksl = isCel && (me ? !!this.me.ks : !!(e.st & 32));
        if (!isCel) e.celYaw = null;
        if (ksl) { a.kneeSlide(t); look = 0; }
        else if (sp > 1.2) {
          a.loco(sp, dt, { turn: e.turn });
          if (happy) {
            if (isCel && cel.k === 2) a.arm(0, -2.7, 0.3, 0, 0.3, 0);   // koşarken tek yumruk havada
            else for (let j = 0; j < 2; j++) a.arm(j, -0.12, 1.45, 0, 0.12, 0);   // uçak sevinci
          }
        } else if (happy && isCel) {
          const tgc = (now - cel.at) / 1000;
          if (cel.k === 2) a.fistPump(tgc - 2.45);
          else a.cheer(t, cel.k === 0 ? 2 : 0);
          // kameraya dönük sevinir
          if (tgc > 0.8 && tgc < 6.3) { const cy = Math.PI / 2 - Math.atan2(this.cam.ez - e.rz, this.cam.ex - e.rx); e.celYaw = e.celYaw == null ? a.yaw : angLerp(e.celYaw, cy, Math.min(1, dt * 4)); a.yaw = e.celYaw; }
          look = 0;
        } else if (happy && (sub !== 'goal' || gAge > 0.3)) a.cheer(t, (i + e.num) % 4);
        else if (sad) a.sad(t, i);
        else a.idle(t, 0);
        look = happy ? 0 : 0.3;
      } else if (!e.kp && !owner && sp < 3.2 && this.react && this.react.i === i && performance.now() > this.react.at && performance.now() - this.react.at < 1800) {
        // kaçan şuttan sonra: eller başta
        if (sp > 0.6) { a.loco(sp, dt, { turn: e.turn }); for (let j = 0; j < 2; j++) a.arm(j, -2.45, 0.9, 0.3, 2.15, 0); }
        else a.sad(t, 0);
        look = 0.2;
      } else if (e.kp) {
        const r = clamp(1.4 - dBall / 14, 0.2, 1);
        if (sp > 1) { a.loco(sp, dt, { distance, forward, lateral, turn: e.turn }); for (let j = 0; j < 2; j++) a.arm(j, -(0.25 + 0.5 * r), 0.3 + 0.2 * r, 0.35, 0.5 + 0.5 * r, -0.2); }
        else a.keeper(r, owner, t);
      } else {
        onFeet = !e.slide && !(e.st & 1);
        if (sp > 0.15 && (distance > 0.0001 || reset)) {
          a.loco(sp, dt, { ball: owner, distance, forward, lateral, turn: e.turn, acc: e.acc });
          if (owner && sp > 1.3) a.touch();
        } else a.idle(t, sub === 'ko' ? 0.6 : clamp(1.2 - dBall / 10, 0, 1) * 0.7);
      }
      // Omuz omuza koşarken iki taraf da diz kırıp dengesini korur.
      // Temas ağırlığını yumuşat, topu rakibin uzağındaki ayakta tut.
      const contact = onFeet && duel && (owner || duel.o === e);
      const weight = contact ? 1 - sst(0.8, owner ? 1.52 : 1.24, duel.d) : 0;
      e.brace = lerp(e.brace || 0, weight, 1 - Math.exp(-dt * 16));
      if (contact) {
        const opponent = owner ? duel.o : this.ents[carrier];
        const lat = cf * (opponent.rz - e.rz) - sf * (opponent.rx - e.rx);
        if (Math.abs(lat) > 0.06 || !e.shield) e.shield = lat >= 0 ? 1 : -1;
      }
      const k = onFeet && e.shield ? e.brace : 0;
      e.shieldK = owner ? k : 0;
      if (k > 0.01) {
        const j = e.shield > 0 ? 0 : 1;
        const arm = 17 + j * 5;
        a.g[arm] = lerp(a.g[arm], 0.14, k);
        a.g[arm + 1] = lerp(a.g[arm + 1], owner ? 0.91 : 0.53, k);
        a.g[arm + 3] = lerp(a.g[arm + 3], 0.76, k);
        a.g[Q.st] += 0.11 * k;
        a.g[Q.sr] += e.shield * 0.16 * k;
        a.g[Q.cw] += e.shield * 0.21 * k;
        for (const leg of [27, 32]) {
          a.g[leg] -= 0.085 * k;
          a.g[leg + 3] += 0.17 * k;
          a.g[leg + 4] -= 0.085 * k;
        }
      }
      // topu isteyen arkadaş: koşarken bir kolunu kaldırır
      if ((e.st & 64) && !e.kp && !owner && sub === 'live') a.arm(1, -2.55, 0.28, 0, 0.35, 0);
      if (plant) a.plantKick(1 - e.kickJ, tk, e.vx, e.vz);
      else a.plant = null;
      if (e.slide || (e.st & 1)) {
        const t0 = e.slide ? e.slide.t0 : tNow, ts = (tNow - t0) / 1000;
        a.slide(ts, 1); look = 0.3;
        if (ts < HS.SLIDE_T && Math.random() < 0.6) this.dust(e.rx + Math.cos(e.rf) * 0.6, e.rz + Math.sin(e.rf) * 0.6, 1);
      }
      if (look > 0) a.look(B.x - e.rx, B.y - 1.62, B.z - e.rz, look);
      a.solve(dt, impact);
      if (impact && e.dive) {
        const pl = e.dive.pl;
        a.reachBall(pl.x, pl.y, pl.z, BN.hd, -0.09, 0, impact);
      } else if (impact && airStrike && e.contactPoint) {
        const [x, y, z] = e.contactPoint, head = e.airK === 'hd';
        a.reachBall(x, y, z, [head ? BN.head : BN.ft[e.airJ || 0]], head ? 0.18 : -0.025, head ? 0.1 : 0.16, impact);
      }
    });
  },

  // Topu taşıyanın arkasında veya yanında koşan en yakın rakip.
  shieldOf(i) {
    const e = this.ents[i];
    if (!e || e.kp || e.rx === undefined) return null;
    const fx = Math.cos(e.rf), fz = Math.sin(e.rf);
    let best = null, bd = 1.55;
    for (const o of this.ents) {
      if (o === e || o.team === e.team || o.kp || o.rx === undefined) continue;
      const dx = o.rx - e.rx, dz = o.rz - e.rz, d = Math.hypot(dx, dz);
      if (d < bd && (dx * fx + dz * fz) / (d || 1) < 0.4) { bd = d; best = { o, d }; }
    }
    return best;
  },

  /* ---------- gol tekrarı: son anlar kaydedilir, golden sonra ağır çekimde köşe kamerasından oynatılır ---------- */
  recFrame() {
    const v = this.view, now = performance.now();
    if ((this.rp && this.rp.frames) || !v || v.phase !== 'play') return;
    // Yakın duran toplarda uçuş tek başına tekrar için çok kısa kalabilir.
    if (!(v.sub === 'live' || this.setP() || (v.sub === 'goal' && now - (this.goalAt || 0) < 700))) return;
    const R = this.rec || (this.rec = []);
    // Yeni dizilişe geçildiğinde faul öncesinin pozlarını araya karıştırma.
    if (this.recRs !== v.rs) {
      this.recRs = v.rs;
      R.length = 0;
    }
    if (R.length && now - R[R.length - 1].t < 26) return;
    // Bağlantı sonradan geldiyse kısa bir parçayı tam vuruş sayma.
    const fromSpot = !R.length && (v.sub === 'pen' || v.sub === 'fk') &&
      this.seg?.k === v.sub && Math.abs(this.srvNow() - this.seg.t0) <= 250;
    // Süresi geçen örneği yeniden kullan. Oynatılan kayıt bu kuyruktan ayrıdır.
    const n = this.ents.length;
    const old = R.length && now - R[0].t > 3600 ? R.shift() : null;
    const E = old?.E.length === n * 44 ? old.E : new Float32Array(n * 44);
    for (let i = 0; i < n; i++) {
      const e = this.ents[i], a = e.av, o = i * 44;
      if (!a || e.rx === undefined) { E[o + 43] = 0; continue; }
      E[o] = a.x; E[o + 1] = a.z; E[o + 2] = a.yaw; E[o + 3] = a.ground; E[o + 4] = a.air;
      E.set(a.p, o + 5); E[o + 43] = 1;
    }
    const B = this.ball;
    let rf = null;
    if (this.ref) { const a = this.ref.a; rf = old?.rf || new Float32Array(42); rf[0] = a.x; rf[1] = a.z; rf[2] = a.yaw; rf[3] = a.ground; rf[4] = a.air; rf.set(a.p, 5); }
    const b = old?.b || new Float32Array(12);
    b[0] = B.x; b[1] = B.y; b[2] = B.z; b.set(B.R, 3);
    const path = this.actSeg || this.seg, prev = R[R.length - 1];
    const frame = { t: now, time: this.time, E, rf, b, fromSpot, penalty: path?.k === 'pen' };
    // Geç kalan ses canlıda atlanabilir. Tekrar için topun noktadan
    // ayrıldığı anı sadece kesintisiz, doğrulanmış şut yolundan al.
    if (prev?.penalty && now - prev.t <= 180 && path?.k === 'shot' && path.s) {
      const [x, y, z, vx, vy, vz] = path.s;
      const speed = Math.hypot(vx, vy, vz);
      if (speed > 0 && Math.hypot(prev.b[0] - x, prev.b[2] - z) < 0.25) {
        const elapsed = 1000 * Math.hypot(B.x - x, B.y - y, B.z - z) / speed;
        frame.penaltyStrike = { at: Math.max(prev.t, now - elapsed), fx: 'kick', power: Math.min(1, speed / 28) };
      }
    }
    R.push(frame);
    while (R.length > 2 && now - R[0].t > 3600) R.shift();
  },
  startReplay(team) {
    if (window.__hsNoReplay || !this.rec || this.rec.length < 5) return;
    const g = performance.now();
    this.rp = { team, g, at: g + 3900, frames: null, k: 0, strike: this.lastStrike };
  },
  skipReplay() {
    const v = this.view;
    if (v?.sub !== 'goal') return;
    if (v.skipGoal != null && this.meI >= 0) this.sendQ('skipGoal', { at: v.skipGoal });
    this.endReplay();
  },
  endReplay() { this.rp = null; this.rec = []; this.snd.replaying = false; },
  replayPose(a, from, to, offset, u) {
    a.x = lerp(from[offset], to[offset], u);
    a.z = lerp(from[offset + 1], to[offset + 1], u);
    const yaw = from[offset + 2];
    a.yaw = yaw + angLerp(0, to[offset + 2] - yaw, 1) * u;
    a.ground = from[offset + 3];
    a.air = lerp(from[offset + 4], to[offset + 4], u);
    for (let q = 0; q < NQ; q++) a.p[q] = lerp(from[offset + 5 + q], to[offset + 5 + q], u);
    a.fk();
  },
  stepReplay() {
    const rp = this.rp;
    if (!rp) return false;
    const now = performance.now(), v = this.view;
    if (!v || v.phase !== 'play' || v.sub !== 'goal') { this.endReplay(); return false; }
    if (!rp.frames) {
      if (now < rp.g + 600) return false;
      const F = (this.rec || []).filter((f) => f.t >= rp.g - 2100 && f.t <= rp.g + 500);
      this.rec = [];
      if (!rp.strike || rp.strike.at < F[0]?.t) {
        rp.strike = F.find(f => f.penaltyStrike)?.penaltyStrike;
      }
      // Düşük kare hızında da ara pozları hesapla. Uzun kesinti veya eksik gol anını gösterme.
      // İlk dokunuşla atılan penaltı 800 ms'den kısa sürebilir. Yalnız
      // hazırlığı, vuruşu ve golü kapsayan kesintisiz kısa kaydı oynat.
      const brief = F.length > 0 && F[0].t > rp.g - 800;
      // Seyrek kayıtta şutun bütün uçuşu iki poz arasına sığabilir.
      // Yalnız doğrulanmış penaltı hazırlığından aynı kalenin içine
      // geçişte, tekrarın topu hareket ettirdiği ilk ana ses bağla.
      if (!brief && !rp.strike) {
        for (let i = 2; i < F.length; i++) {
          const prev = F[i - 1], next = F[i];
          if (!prev.penalty || !F[i - 2].penalty || next.penalty || prev.t > rp.g) continue;
          const [x, y, z] = next.b, dt = next.t - prev.t;
          if (dt > 180 && dt <= 650 && Math.abs(x) >= HX && Math.abs(x) <= HX + GD + BR &&
              Math.abs(z) <= GW / 2 && y <= GH && x * prev.b[0] > 0 &&
              Math.hypot(prev.b[0] - F[i - 2].b[0], prev.b[2] - F[i - 2].b[2]) < 0.25) {
            rp.strike = { at: prev.t, fx: 'kick', power: Math.min(1, Math.hypot(x - prev.b[0], z - prev.b[2]) * 1000 / (28 * dt)) };
            break;
          }
        }
      }
      const complete = !brief || (F[0].fromSpot && rp.strike?.at > F[0].t &&
        rp.strike.at <= rp.g && F[F.length - 1].t >= rp.g);
      if (F.length < 6 || !complete || F[F.length - 1].t < rp.g - 150 ||
          F.some((f, i) => i > 0 && f.t - F[i - 1].t > (brief ? 180 : 650))) { this.rp = null; return false; }
      rp.frames = F; rp.t0 = F[0].t; rp.t1 = F[F.length - 1].t;
      rp.gx = Math.sign(F[F.length - 1].b[0]) || 1;
      // Canlı animasyonun eklem açıları ve kamera takibi tekrar sırasında da sürer.
      // Yalnızca pozlar ayrıdır. Aynı forma dokuları ve ağlar çizimde kullanılır.
      // Kaleciler, golcü ve klibin herhangi bir anında topa üç metre
      // yaklaşanlar yakın çekim eşiklerini korur. Ayrımı bir kere yap,
      // kamera hareket ederken mücadeleye giren oyuncunun yüzü değişmesin.
      const compact = this.compactPitch();
      rp.poses = this.ents.map((e, i) => {
        const pose = new Ath(i + 1), o = i * 44;
        pose.replayBackground = compact && !e.kp && i !== v.cel?.i && !F.some(({ E, b }) =>
          E[o + 43] && (E[o] - b[0]) ** 2 + (E[o + 1] - b[2]) ** 2 <= 9);
        return pose;
      });
      rp.ref = this.ref ? new Ath(991) : null;
      rp.ball = { R: new Float32Array(9) };
      rp.cam = { side: this.cam.side };
    }
    if (now < rp.at) return false;
    const tt = rp.t0 + (now - rp.at) * REPLAY_RATE;
    if (tt >= rp.t1) { this.endReplay(); return false; }
    const F = rp.frames;
    let k = rp.k;
    while (k < F.length - 2 && F[k + 1].t <= tt) k++;
    rp.k = k;
    const A = F[k], Bf = F[k + 1], u = clamp((tt - A.t) / Math.max(1, Bf.t - A.t), 0, 1);
    for (let i = 0; i < rp.poses.length; i++) {
      const a = rp.poses[i], o = i * 44;
      a.visible = !!(A.E[o + 43] && Bf.E[o + 43]);
      if (a.visible) this.replayPose(a, A.E, Bf.E, o, u);
    }
    if (rp.ref) {
      rp.ref.visible = !!(A.rf && Bf.rf);
      if (rp.ref.visible) this.replayPose(rp.ref, A.rf, Bf.rf, 0, u);
    }
    const B = rp.ball;
    // Ağın salınımı da tekrardaki top ile aynı yavaşlatılmış zamanı izler.
    rp.time = lerp(A.time, Bf.time, u);
    B.x = lerp(A.b[0], Bf.b[0], u); B.y = lerp(A.b[1], Bf.b[1], u); B.z = lerp(A.b[2], Bf.b[2], u);
    for (let q = 0; q < 9; q++) B.R[q] = A.b[3 + q];
    // köşe kamerası: kale çizgisinin önünde, alçaktan; topu izler, hafifçe yaklaşır
    const c = rp.cam, gx = rp.gx * HX, w = (tt - rp.t0) / Math.max(1, rp.t1 - rp.t0);
    if (!this.rpOn) {
      this.snd.replaying = true;
      this.snd.fx('replay');
    }
    // Sesleri ağır çekimin zamanına bağla. Atlanan kareleri ve eski vuruşları çalma.
    if (rp.strike && tt >= rp.strike.at) {
      if (rp.strike.at >= rp.t0 && tt - rp.strike.at < 250) this.pitchFx(rp.strike.fx, rp.strike.power * 0.7, B.x, B.z);
      rp.strike = null;
    }
    const hit = this.netHits[rp.gx > 0 ? 1 : 0];
    if (!rp.netPlayed && hit && rp.time >= hit.at && rp.time - hit.at < 0.25) {
      rp.netPlayed = true;
      this.pitchFx('net', 0.65, gx, hit.z);
    }
    this.el.progress.style.transform = `scaleX(${w.toFixed(4)})`;
    this.replayEye(c, rp.gx, w);
    const lk = rp.lk || (rp.lk = [B.x, B.y, B.z]);
    this.trackReplayBall(lk, B.x, B.y, B.z, now - (rp.lastCamera ?? now - 1000 / 30));
    rp.lastCamera = now;
    c.lx = lk[0]; c.ly = lk[1]; c.lz = lk[2];
    c.tx = lk[0]; c.tz = lk[2];
    return true;
  },
  drawPose(e, replay) {
    if (!replay) return e.rx === undefined ? null : e.av;
    const pose = replay.poses[e.i];
    return pose?.visible ? pose : null;
  },

  /* ---------- efektler ---------- */
  turf(x, z, pw) {
    const n = 4 + Math.round(pw * 6);
    for (let k = 0; k < n; k++) this.parts.push({ x, y: 0.08, z, vx: (Math.random() - 0.5) * 2.5, vy: 1.5 + Math.random() * 2.5 * (0.5 + pw), vz: (Math.random() - 0.5) * 2.5, t: 0, life: 0.5 + Math.random() * 0.3, s: 0.06 + Math.random() * 0.05, c: Math.random() < 0.5 ? [0.2, 0.55, 0.25] : [0.75, 0.8, 0.7], a: 0.9, g: 9, add: false });
  },
  dust(x, z, k) {
    this.parts.push({ x: x + (Math.random() - 0.5) * 0.3, y: 0.1, z: z + (Math.random() - 0.5) * 0.3, vx: (Math.random() - 0.5) * 1.2, vy: 0.5 + Math.random(), vz: (Math.random() - 0.5) * 1.2, t: 0, life: 0.5, s: 0.18 * k, c: [0.55, 0.7, 0.55], a: 0.35, g: 1, add: false, grow: 1.4 });
  },
  spark(x, y, z) {
    for (let k = 0; k < 14; k++) this.parts.push({ x, y, z, vx: (Math.random() - 0.5) * 7, vy: Math.random() * 5, vz: (Math.random() - 0.5) * 7, t: 0, life: 0.35 + Math.random() * 0.25, s: 0.06, c: [1, 0.9, 0.6], a: 1, g: 10, add: true });
  },
  confetti(x, y, z, team) {
    const cols = team === 0 ? [[1, 0.35, 0.3], [1, 1, 1], [1, 0.82, 0.25]] : [[0.3, 0.55, 1], [1, 1, 1], [1, 0.82, 0.25]];
    for (let k = 0; k < 90; k++) {
      const a = Math.random() * TAU, sp = 2 + Math.random() * 6;
      this.parts.push({ x: x - Math.sign(x) * Math.random() * 3, y: y + Math.random() * 2, z: z + (Math.random() - 0.5) * 6, vx: Math.cos(a) * sp * 0.6 - Math.sign(x) * 2, vy: 4 + Math.random() * 7, vz: Math.sin(a) * sp, t: 0, life: 2.2 + Math.random() * 1.4, s: 0.07 + Math.random() * 0.05, c: cols[k % 3], a: 1, g: 5, drag: 1.6, add: false, flick: Math.random() * 10 });
    }
  },
  stepFx(dt) {
    const P = this.parts;
    for (let i = P.length - 1; i >= 0; i--) {
      const p = P[i];
      p.t += dt;
      if (p.t >= p.life) { P.splice(i, 1); continue; }
      p.vy -= (p.g || 0) * dt;
      if (p.drag) { const k = Math.exp(-p.drag * dt); p.vx *= k; p.vz *= k; if (p.vy < -2.5) p.vy = -2.5; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.y < 0.03) { p.y = 0.03; p.vy *= -0.2; p.vx *= 0.6; p.vz *= 0.6; }
    }
    if (P.length > 700) P.splice(0, P.length - 700);
    this.shake = Math.max(0, this.shake - dt * 1.6);
  },
  fillParts(V) {
    const rx = V[0], ry = V[4], rz = V[8], ux = V[1], uy = V[5], uz = V[9];
    let a = 0, b = 0;
    const A = this.pA, Bf = this.pB;
    const W = this.W;
    // emitSoft kameraya dönük bir altıgen çizer. Merkez kadrajdan
    // çıksa bile ışığın kenarı görünürken parıltıyı koru.
    if (W) {
      const { VP: m, P } = this.mats;
      const size = 1.25, radius = size * 1.45 + 0.001;
      const padX = radius * Math.abs(P[0]), padY = radius * Math.abs(P[5]);
      for (const g of W.glow) {
        const x = g[0], y = g[1], z = g[2];
        const w = m[3]*x + m[7]*y + m[11]*z + m[15];
        if (w <= 0 || Math.abs(m[0]*x + m[4]*y + m[8]*z + m[12]) > w + padX ||
            Math.abs(m[1]*x + m[5]*y + m[9]*z + m[13]) > w + padY) continue;
        if (b < Bf.length - 130) b = emitSoft(Bf, b, x, y, z, size, 1, 0.96, 0.85, 0.55, rx, ry, rz, ux, uy, uz);
      }
    }
    // Canlı topun izi ve gol sevinci, kaydın önceki pozisyonuna ait değil.
    if (this.rpOn) return [0, b / 7];
    // topun izi (sert şut)
    const B = this.ball;
    if (B.fast > 0) for (let k = 1; k < B.trail.length; k++) { const q = B.trail[k], f = 1 - k / B.trail.length; if (b < Bf.length - 130) b = emitSoft(Bf, b, q[0], q[1], q[2], BR * (1.1 * f + 0.3), 1, 0.95, 0.8, 0.28 * f * B.fast, rx, ry, rz, ux, uy, uz); }
    const { VP: m, P } = this.mats;
    const sx = Math.abs(P[0]), sy = Math.abs(P[5]);
    for (const p of this.parts) {
      const k = p.t / p.life;
      const s = p.s * (p.grow ? 1 + k * p.grow : 1);
      // Parçacık simülasyonda kalır. Yalnız büyümüş altıgenin tamamı
      // kadraj dışındaysa renk hesabını ve 18 köşe yazımını atla.
      const { x, y, z, c } = p;
      const w = m[3]*x + m[7]*y + m[11]*z + m[15], radius = s * 1.45 + 0.001;
      if (w <= 0 || Math.abs(m[0]*x + m[4]*y + m[8]*z + m[12]) > w + radius * sx ||
          Math.abs(m[1]*x + m[5]*y + m[9]*z + m[13]) > w + radius * sy) continue;
      const al = p.a * (1 - k * k);
      if (p.add) { if (b < Bf.length - 130) b = emitSoft(Bf, b, x, y, z, s, c[0], c[1], c[2], al, rx, ry, rz, ux, uy, uz); }
      else if (a < A.length - 130) {
        const f = p.flick == null ? 1 : 0.6 + 0.4 * Math.abs(Math.sin(p.t * 9 + p.flick));
        a = emitSoft(A, a, x, y, z, s, c[0] * f, c[1] * f, c[2] * f, al, rx, ry, rz, ux, uy, uz);
      }
    }
    return [a / 7, b / 7];
  },

  /* ---------- kamera ---------- */
  stepCam(dt) {
    const c = this.cam, B = this.ball, v0 = this.view, s = c.side;
    const asp = (this.vw || 1) / (this.vh || 1), narrow = asp < 1.2;
    const pl = this.playing(), m = pl ? this.me : B;
    const dx = B.x - m.x, dz = B.z - m.z, spread = Math.hypot(dx, dz);
    const wide = clamp((spread - 3) / 14, 0, 1);
    const attack = pl && this.iOwn() ? clamp((s * B.x - 2) / 10, 0, 1) : 0;
    // Yakın kanat perspektifte daha çok yer kaplar. Uzak pasta orta noktaya dön.
    const near = clamp(s * dz / 65, -0.15, 0.15);
    let tx = m.x + dx * (0.62 - 0.12 * wide + near) + s * attack * 2;
    let tz = m.z + dz * (0.6 - 0.1 * wide + near);
    tx = clamp(tx, -HX + 3, HX - 3);
    tz = clamp(tz, -HZ + 2, HZ - 2);
    const pitch = narrow ? 0.92 : 0.56;
    const sn = Math.sin(pitch), cs = Math.cos(pitch), ly = 1;
    // Dikey görüş açısı çizimle aynı olmalı. Yaklaşma yavaş, açılma hızlı.
    c.fov = narrow ? 0.95 : 0.56;
    let want = (narrow ? 15 : 20) + wide * 3 - attack * 1.6;
    if (v0 && v0.sub === 'goal') want *= 0.86;
    // Tuşların kapladığı alanı ekran ve solak tercihine göre hesapla.
    // Kamerayı hafifçe tuşlara doğru çevirerek sahayı karşı tarafa kaydır.
    const hand = this.lefty ? -1 : 1;
    const pad = (this.padScale || 1) * (this.vh <= 360 ? 166 : 191);
    const clearX = clamp(1 - 2 * (pad + 26) / this.vw, 0.23, 0.78);
    if (pl && !narrow && v0.sub !== 'goal' && v0.sub !== 'pen') {
      const half = want * Math.tan(c.fov / 2) * asp;
      const edge = Math.max((m.x - tx) * s * hand, (B.x - tx) * s * hand);
      const bias = clamp(edge / half - clearX + 0.12, 0, 0.24);
      tx += hand * s * Math.max(half * bias, Math.abs(dx) * (0.84 - clearX) / (2 * (0.84 + clearX)));
    }
    // Dikey ekranda top henüz ayaktayken pas alıcısı veya rakip de görünmeli.
    const drill = v0?.drill?.kind;
    const partner = narrow && (drill === 'pass' || drill === 'defend') ? v0.P?.[this.meI === 0 ? 1 : 0] : null;
    if (partner) {
      tx = (m.x + partner[0]) * 0.5;
      tz = (m.z + partner[1]) * 0.5;
    } else if (drill === 'curl') {
      tx = s * 15.4; tz = s * 0.7;
      want = Math.max(19, want);
    }
    const debug = window.__hsCam;
    if (debug) { want = debug.d || want; if (debug.tx != null) { tx = debug.tx; tz = debug.tz; } }
    if (!c.init) { c.tx = tx; c.tz = tz; c.d = want; c.init = true; }
    const k = 1 - Math.exp(-dt * (4 + wide * 1.5));
    c.tx += (tx - c.tx) * k; c.tz += (tz - c.tz) * k;
    let minimum = 0, hudMin = 0;
    // Gol ve penaltı kamerasına geçişte kaymayı da açıyla birlikte söndür.
    if (asp > 1 || !pl || debug) c.shiftY = 0;
    if (pl && !debug && v0.sub !== 'goal' && v0.sub !== 'pen') {
      // Kamera uzayında bir noktanın yatay ve düşey sınırlar için gerektirdiği mesafe.
      const tan = Math.tan(c.fov / 2);
      const top = 2 * (pad + 20) / this.vh - 1;
      // Radarın güvenli alan payını yalnızca ekran boyutu değiştiğinde oku.
      const radar = this.el?.radar;
      if (asp <= 1 || drill || radar?.style?.display === 'none') {
        // Gizli radarın boyutunu okumak her tanıtım karesinde düzen hesabı
        // gerektirebilir. Görünür olunca güncel güvenli alanı yeniden ölç.
        c.rw = c.rh = c.radarDepth = 0;
      } else if (radar && (c.rw !== this.vw || c.rh !== this.vh) && radar.offsetHeight) {
        c.rw = this.vw; c.rh = this.vh;
        c.radarDepth = this.vh - radar.offsetTop;
      }
      const reserved = c.radarDepth || (this.vh <= 360 || this.vw <= 720 ? 65 : 80);
      let upper = 0.69, bottom = narrow ? 0.62 : clamp(1 - 2 * (reserved + 8) / this.vh, 0.38, 0.62);
      // Dikey ekranda oyun alanının merkezi, skor ile dokunmatik tuşlar arasındadır.
      // CSS güvenli alanlarını yalnız boyut değiştiğinde oku. Solak düzende de yükseklik aynı.
      if (asp <= 1) {
        if (c.safeW !== this.vw || c.safeH !== this.vh) {
          c.safeW = this.vw; c.safeH = this.vh;
          c.padBase = this.el?.btns ? parseFloat(getComputedStyle(this.el.btns).bottom) || 16 : 16;
          c.scoreTop = this.el?.sb ? parseFloat(getComputedStyle(this.el.sb).top) || 58 : 58;
        }
        const padHeight = (drill ? 102 : this.vh <= 360 ? 156 : 178) * (this.padScale || 1);
        const foot = c.padBase + Math.max(padHeight, 128) + 12;
        const head = c.scoreTop + 70;
        c.shiftY = clamp((foot - head) / this.vh, 0, 0.28);
        upper = clamp(1 - 2 * head / this.vh - c.shiftY, 0.28, upper);
        bottom = clamp(1 - 2 * foot / this.vh + c.shiftY, 0.28, 0.72);
      }
      const fit = (x, y, z) => {
        const u = s * (x - c.tx), v = s * (z - c.tz), h = y - ly;
        const up = cs * h - sn * v;
        const depth = cs * v + sn * h;
        // Açılmayı yumuşatırken yatayda radarı, dikeyde skoru ve tuşları geçme.
        const vertical = depth + Math.abs(up) / (tan * (up > 0 ? upper : bottom));
        if (asp <= 1 || (!narrow && up < 0)) hudMin = Math.max(hudMin, vertical);
        // Tuşların üstündeki boş alanda eski genişliği koru. Radarın üstünde pay bırak.
        const rise = up / (Math.max(1, Math.max(want, c.d) - depth) * tan);
        const risk = clamp(1 + (top - rise) / 0.26, 0, 1);
        const side = hand * u > 0 && !narrow ? lerp(0.84, clearX, risk) : 0.84;
        return Math.max(depth + Math.abs(u) / (asp * side * tan), vertical);
      };
      minimum = Math.max(fit(m.x, 0, m.z), fit(m.x, 2.25, m.z), fit(B.x, B.y, B.z));
      if (partner) {
        minimum = Math.max(minimum, fit(partner[0], 0, partner[1]), fit(partner[0], 2.25, partner[1]));
      } else if (narrow && drill === 'curl') {
        const back = s * (HX + HS.GD), post = s * HS.GW * 0.5;
        minimum = Math.max(minimum, fit(back, HS.GH, post), fit(back, HS.GH, -post));
      }
      want = Math.max(want, minimum);
    }
    c.d += (want - c.d) * (1 - Math.exp(-dt * (want > c.d ? 7 : 1.8)));
    // Hareketli hedef kenara ulaşmadan son güvenlik payını kullan.
    c.d = Math.max(c.d, minimum * 0.93, hudMin);
    c.ex = c.lx = c.tx;
    c.ly = ly; c.ey = ly + c.d * sn;
    c.lz = c.tz; c.ez = c.tz + s * c.d * cs;
    // penaltı: vurucunun arkasından kaleye bakan yayın açısı (vuruştan sonra da kısa süre)
    if (v0 && v0.sub === 'pen' && v0.sp) { this.penSp = v0.sp; this.penT = performance.now(); }
    const penOn = !!this.penSp && v0 && v0.phase === 'play' && (v0.sub === 'pen' || (performance.now() - (this.penT || 0) < 2200 && v0.sub !== 'ko'));
    c.pk = (c.pk || 0) + ((penOn ? 1 : 0) - (c.pk || 0)) * (1 - Math.exp(-dt * (penOn ? 2.2 : 1.6)));
    if (c.pk > 0.005 && this.penSp) {
      const sp = this.penSp, da = HS.dirOf(sp.t), q = c.pk * c.pk * (3 - 2 * c.pk);
      c.ex = lerp(c.ex, sp.x - da * (asp < 1.2 ? 9 : 7.2), q); c.ey = lerp(c.ey, asp < 1.2 ? 3.4 : 2.6, q); c.ez = lerp(c.ez, sp.z * 0.4, q);
      c.lx = lerp(c.lx, da * HX, q); c.ly = lerp(c.ly, 0.95, q); c.lz = lerp(c.lz, 0, q);
    }
    // maç önü: stadyumu yukarıdan, köşeden süzülerek dolaşır ve yayın açısına iner
    if (v0 && v0.phase === 'play' && v0.sub === 'intro') {
      const u = clamp((this.srvNow() - (v0.startAt || 0)) / 4300, 0, 1), e = u * u * (3 - 2 * u);
      // Tanıtımda kalite kademesi değişse de aynı yay üzerinde kal.
      // Düşük kademede daha dik bir açıyla santra noktasını kartların
      // arasında tut. Zemin dört köşeyi kapladığında gök geçişi gerekmez.
      if (c.introLight == null) c.introLight = this.q?.lv >= 4;
      const high = c.introLight && !narrow;
      const a1 = Math.atan2(c.ex, s * c.ez), r1 = Math.hypot(c.ex, c.ez);
      const a = lerp(high ? -0.35 * s : -0.7, a1, e), r = lerp(high ? 29 : 30, r1, e);
      c.ex = Math.sin(a) * r; c.ez = s * Math.cos(a) * r; c.ey = lerp(high ? 20 : 14, c.ey, e);
      c.lx = lerp(0, c.lx, e); c.ly = lerp(0, c.ly, e); c.lz = lerp(-s * 2, c.lz, e);
    } else c.introLight = null;
    const cel = v0 && v0.phase === 'play' && v0.sub === 'goal' ? v0.cel : null, ce = cel && this.ents[cel.i];
    const celOn = !!(ce && ce.rx !== undefined && !this.rpOn && (this.srvNow() - cel.at) < 3850);
    c.ce = (c.ce || 0) + ((celOn ? 1 : 0) - (c.ce || 0)) * (1 - Math.exp(-dt * (celOn ? 2.6 : 3)));

    if (c.ce > 0.005 && ce) {
      const q = c.ce * c.ce * (3 - 2 * c.ce), px = ce.rx, pz = ce.rz;
      c.cx2 = c.cx2 == null || !celOn ? px : lerp(c.cx2, px, 1 - Math.exp(-dt * 5)); c.cz2 = c.cz2 == null || !celOn ? pz : lerp(c.cz2, pz, 1 - Math.exp(-dt * 5));
      // sahanın içinden atana bakar: arkasında tribün ve taraftar görünür
      const dd = asp < 1.2 ? 7.2 : 6.4, nx0 = -c.cx2 * 0.45, nz0 = -c.cz2 || -s, nl = Math.hypot(nx0, nz0) || 1;
      const cxw = clamp(c.cx2 + (nx0 / nl) * dd, -HX + 0.6, HX - 0.6), czw = clamp(c.cz2 + (nz0 / nl) * dd, -HZ + 0.6, HZ - 0.6);
      c.ex = lerp(c.ex, cxw, q); c.ey = lerp(c.ey, asp < 1.2 ? 3.2 : 2.3, q); c.ez = lerp(c.ez, czw, q);
      c.lx = lerp(c.lx, c.cx2, q); c.ly = lerp(c.ly, 1.05, q); c.lz = lerp(c.lz, c.cz2, q);
    } else { c.cx2 = null; c.cz2 = null; }
    const hc = window.__hsCam;
    if (hc && hc.ey != null) { c.ey = hc.ey; c.ez = c.tz + s * hc.ez; c.ly = hc.ly ?? 0.9; c.lz = c.tz; if (hc.ex != null) c.ex = c.tx + hc.ex; }
  },
  project(x, y, z) {
    const m = this.mats.VP;
    const cx = m[0] * x + m[4] * y + m[8] * z + m[12], cy = m[1] * x + m[5] * y + m[9] * z + m[13], cw = m[3] * x + m[7] * y + m[11] * z + m[15];
    if (cw <= 0.1) return null;
    return [((cx / cw) * 0.5 + 0.5) * (this.vw || 1), (1 - ((cy / cw) * 0.5 + 0.5)) * (this.vh || 1)];
  },
  // İki atama da tamponu yenileyebilir. Dönüşte önce küçülen kenarı
  // değiştir. Örneğin dikeyden yataya geçerken geçici dev kare oluşmasın.
  fitCanvas(w, h) {
    const cv = this.el.cv;
    if (cv.width === w && cv.height === h) return;
    const heightFirst = cv.width * h < w * cv.height;
    if (heightFirst && cv.height !== h) cv.height = h;
    if (cv.width !== w) cv.width = w;
    if (!heightFirst && cv.height !== h) cv.height = h;
  },
  resize() {
    const w = this.vw || 1, h = this.vh || 1;
    const density = Math.min(window.devicePixelRatio || 1, 2);
    const target = this.eco ? Math.min(1.2, density * Math.min(this.scale, 0.8)) : density * this.scale;
    // Yavaş cihazda geri sayımla maç aynı tamponu kullansın.
    const field = this.q?.lv === 6 ? this.pitchDensity.fit(target, w, h, this.view?.sub === 'goal') : target;
    const dpr = this.view?.phase !== 'play' || this.pitchDensity.previewIntro
      ? Math.min(field, 0.9, Math.sqrt(300000 / (w * h))) : field;
    const W = Math.max(2, Math.round(w * dpr)), H = Math.max(2, Math.round(h * dpr));
    // Eski çözünürlüğe dönmeden üst kaliteye atlama. DPR düşükse
    // kademe değişmiş olsa da gerçek tampon boyu zaten hedefte olabilir.
    this.pitchDensity.limited = this.view?.phase === 'play' && this.q?.lv === 6 &&
      (W < Math.round(w * target) || H < Math.round(h * target));
    // Üst kademeden ara boyuta dönerken yalnız saha tamponunu küçült.
    // Sabit ekranda son kopya için mevcut tuvali koru. Dönüşte, büyük
    // ekranlarda ve doğrudan çizimde iki boyut yine birebir eşleşsin.
    const cv = this.el.cv;
    const keepCanvas = this.q?.lv === 6 && this.pitchDensity.midStep &&
      this.view?.sub === 'live' && !this.rpOn && this.drawWidth === w && this.drawHeight === h &&
      this.X?.surface?.fb && this.X.shdOff && this.X.postOff && cv.width * cv.height <= 300000 &&
      cv.width === Math.round(w * 0.9) && cv.height === Math.round(h * 0.9);
    if (!keepCanvas) this.fitCanvas(W, H);
    return [W, H, w / h];
  },
  skyOf() {
    const v = this.view, sa = (v && v.startAt) || 0, base = SKY[Math.floor(sa / 1000) % 4 === 1 ? 1 : 0];
    const wx = this.weather();
    if (wx === 2) {
      // kar: kurşuni-beyaz gökyüzü, yakın açık sis; karın yansımasıyla ortam ışığı daha aydınlık
      if (!this.snowSky || this.snowSky.b !== base) this.snowSky = { b: base, t: Object.assign({}, base, { stars: 0, top: base.night >= 1 ? '#121a2a' : '#59616f', hor: base.night >= 1 ? '#3d475b' : '#a9aeb8', fog: base.night >= 1 ? '#2c3547' : '#8f949f', sky: [base.sky[0] * 1.2 + 0.07, base.sky[1] * 1.2 + 0.08, base.sky[2] * 1.15 + 0.1], gnd: [base.gnd[0] + 0.1, base.gnd[1] + 0.1, base.gnd[2] + 0.12], glowS: base.glowS * 0.75 }) };
      return this.snowSky.t;
    }
    if (wx !== 1) return base;
    if (!this.rainSky || this.rainSky.b !== base) this.rainSky = { b: base, t: Object.assign({}, base, { stars: 0, top: base.night >= 1 ? '#0a0e18' : '#2a3044', hor: base.night >= 1 ? '#273042' : '#6a6470', fog: base.night >= 1 ? '#1a2130' : '#4e4c58', sky: [base.sky[0] * 0.85, base.sky[1] * 0.88, base.sky[2] * 0.95], glowS: base.glowS * 0.6 }) };
    return this.rainSky.t;
  },
  // hava (0 açık, 1 yağmur, 2 kar): lobide seçilir; rastgelede maç zamanına göre dörtte bir yağmur, yaklaşık yedide bir kar; herkeste aynı
  weather() {
    const v = this.view, o = (v && v.opt) || {};
    const fixed = o.wx === 2 ? 1 : o.wx === 3 ? 2 : o.wx === 1 ? 0 : -1;
    if (!v || (v.phase !== 'play' && v.phase !== 'final')) return Math.max(0, fixed);
    if (fixed >= 0) return fixed;
    return HS.surfaceOf(o.wx, v.startAt || 0) - 1;
  },
  rainy() { return this.weather() === 1; },
  snowy() { return this.weather() === 2; },
  ballMat(m, B = this.ball) {
    const R = B.R, s = BR * 1.22;
    m[0] = R[0] * s; m[1] = R[3] * s; m[2] = R[6] * s; m[3] = 0;
    m[4] = R[1] * s; m[5] = R[4] * s; m[6] = R[7] * s; m[7] = 0;
    m[8] = R[2] * s; m[9] = R[5] * s; m[10] = R[8] * s; m[11] = 0;
    m[12] = B.x; m[13] = Math.max(s, B.y); m[14] = B.z; m[15] = 1;
    return m;
  },
  replayBallHint({ ball: b, cam }) {
    // Topun ön yüzüne teğet, kameraya dönük bir işaret. Göz doğrultusunda
    // yaklaştırırken yarıçapı da küçült ki merkez ve çap yer değiştirmesin.
    const { V, a: m } = this.mats, gl = this.X.gl;
    const radius = BR * 1.22, y = Math.max(radius, b.y);
    const depth = -(V[2] * b.x + V[6] * y + V[10] * b.z + V[14]);
    if (depth <= radius + 0.4) return;
    const t = radius / depth, size = radius * (1 - t);
    for (let i = 0; i < 3; i++) {
      m[i] = V[i * 4] * size;
      m[i + 8] = V[i * 4 + 1] * size;
    }
    m[3] = m[4] = m[5] = m[6] = m[7] = m[11] = 0;
    m[12] = lerp(b.x, cam.ex, t);
    m[13] = lerp(y, cam.ey, t);
    m[14] = lerp(b.z, cam.ez, t);
    m[15] = 1;
    // Yalnızca önünde opak bir yüzey olan pikselleri renklendir.
    // Saydam geçişte derinlik yazımı zaten kapalı.
    gl.depthFunc(gl.GREATER);
    try { drawMesh(this.X, this.W.ballHint, m); }
    finally { gl.depthFunc(gl.LEQUAL); }
  },
  // Kalça merkezli küre, sıçrama ve kaleci uzanışında da tüm iskeleti kapsar.
  // Yalnız renk geçişini ele. Dışarıdaki oyuncunun gölgesi sahaya düşebilir.
  inFrame(a, m, padX, padY) {
    const p = a.W[0], x = p[12], y = p[13], z = p[14];
    const w = m[3] * x + m[7] * y + m[11] * z + m[15];
    return Math.abs(m[0] * x + m[4] * y + m[8] * z + m[12]) <= w + padX &&
      Math.abs(m[1] * x + m[5] * y + m[9] * z + m[13]) <= w + padY;
  },
  // gölge geçişi ve ana çizimde ortak: karakterler + top + kaleler
  casters(replay) {
    drawIndexed(this.X, this.snowy() ? this.ballMS : this.ballM, this.ballMat(this.mats.c, replay?.ball));
    // Gölge haritasına kameranın dışında kalan kale de düşebilir.
    // İndeksli modelin tamamını çiz. 16 bit sınırı aşılırsa düz yol geçerli.
    for (const goal of this.W.goalF) {
      if (goal.ib) drawIndexed(this.X, goal);
      else shadowCast(this.X, goal, ONE_M);
    }
    const R = this.athR;
    R.castBegin();
    for (const e of this.ents) {
      const a = this.drawPose(e, replay);
      if (a) R.cast(this.entMesh(e), a);
    }
    const ref = replay ? replay.ref : this.ref?.a;
    if (this.ref && ref && ref.visible !== false && this.view.phase === 'play') R.cast(this.ref.mm, ref);
    R.castEnd();
  },
  drawGrass(turf, F, tod, fogA, fogB, side, snow, distant, mid, warmWide = false) {
    const X = this.X, gl = X.gl;
    // Sadece en uzak, düşük çözünürlüklü sahada tek mip düzeyi seç.
    // İki doku da kendi düzeyinde doğrusal süzülür.
    // Karlı sahada kar örtüsünü hesaplayan programı ve tüm taneleri koru.
    // Santra ve serbest vuruştan sonra ilk pasta kar dokusunu değiştirme.
    const sub = this.view?.sub;
    const restart = this.snowTurf && !this.view?.drill && (sub === 'ko' || sub === 'fk');
    const compactSnow = snow && turf === this.fastTurf && this.athR?.fieldView &&
      (sub === 'live' || restart) && !this.rpOn && this.compactField();
    if (compactSnow && this.snowTurf) turf = this.snowTurf;
    useProg(X, turf, F, tod);
    const tu = turf.u;
    // Geri sayımda geniş kameranın ağını ve doku süzmesini de hazırla.
    const compact = compactSnow || (turf === this.wideTurf && (warmWide || this.compactField()));
    if (tu.uFogR) gl.uniform2f(tu.uFogR, fogA, fogB);
    if (tu.uTurf) gl.uniform4f(tu.uTurf, 0.08, tod.stars ? 0.085 : 0.055, side || 1, 0.55);
    if (tu.uSnow) gl.uniform1f(tu.uSnow, snow ? 1 : 0);
    if (tu.uGrass && this.tex.grass) {
      const wide = compactSnow || (distant && (turf === this.wideTurf || !!tu.uWide));
      if (tu.uWide) gl.uniform1f(tu.uWide, wide ? 1 : 0);
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, this.tex.grass);
      // Gol sevinci ve tekrarda kamera çime yaklaşır. Küçük tamponda
      // lif dokusunu koru, eğik açıdaki ek örnekleri azalt.
      const compactCloseUp = turf === this.fastTurf && (this.rpOn
        ? this.athR.compactReplay
        : this.view?.sub === 'goal' && this.cam.ce > 0.02 && this.compactPitch());
      const filter = wide || compactCloseUp ? 1 : mid ? Math.min(2, this.textureAniso) : this.textureAniso;
      if (X.aniso && this.grassFilter !== filter) {
        gl.texParameterf(gl.TEXTURE_2D, X.aniso.TEXTURE_MAX_ANISOTROPY_EXT, filter);
        this.grassFilter = filter;
      }
      if (compact !== this.compactGrass) {
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, compact ? gl.LINEAR_MIPMAP_NEAREST : gl.LINEAR_MIPMAP_LINEAR);
        this.compactGrass = compact;
      }
      gl.uniform1i(tu.uGrass, 3);
      gl.activeTexture(gl.TEXTURE0);
    }
    detailOn(X, 0.24, 3.2, 3.2);
    const mesh = (compact && this.W.coarseTurf) || this.W.turf;
    drawPitchDetail(X, compact && tu.uDetK, drawStatic, mesh, F.VP);
  },
  draw() {
    const X = this.X;
    const v = this.view;
    const replay = this.rpOn ? this.rp : null;
    if (!X || this.lost) { if (!X) this.draw2d(replay); return; }
    if (!v || !v.T) return;
    const seed = 7 + (((v.startAt || 0) / 1000) | 0) % 97;
    if (!this.W) this.buildWorld(seed);
    if (this.res.img && this.adsImg !== this.res.img) this.makeAds();
    const gl = X.gl, W = this.W;
    // Yalnız 3B sahnenin maliyetini düşür. Arayüz ve dokunma alanları CSS pikselinde kalır.
    // Lobi ve sonuç kartlarının örttüğü sahneye gölge ve son işlem çizme.
    if (this.eco || this.q?.lv >= 4) this.upgradeAt = this.time + 0.7;
    const behindPanel = v.phase !== 'play' || this.pitchDensity.previewIntro;
    X.shdOff = behindPanel || this.eco || this.q?.shd === 0;
    X.postOff = behindPanel || this.eco || this.q?.post === 0;
    const [Wp, Hp, asp] = this.resize();
    if (this.rp && !replay) this.prepareReplay();
    const tod = this.skyOf();
    const c = replay?.cam || this.cam, mt = this.mats;
    const sh = this.rpOn ? 0 : this.shake * this.shake * 0.6;
    const jx = (Math.random() - 0.5) * sh, jy = (Math.random() - 0.5) * sh;
    this.fov = this.rpOn ? this.replayFov(asp) : c.fov;
    M.persp(mt.P, this.fov, asp, 0.4, 420);
    // Dünya, gölgeler ve oyuncu etiketleri aynı izdüşümde kalsın.
    if (!this.rpOn && c.shiftY) mt.P[9] = -c.shiftY * (1 - (c.pk || 0)) * (1 - (c.ce || 0));
    M.look(mt.V, c.ex + jx, c.ey + jy, c.ez, c.lx + jx * 0.4, c.ly + jy * 0.4, c.lz);
    M.mul(mt.VP, mt.P, mt.V);
    // Renk ve gölge geçişinde aynı kamerayı ve gerçek çizim çözünürlüğünü kullan.
    this.athR.vp = mt.VP;
    this.athR.playerPixels = 1.8 * Hp * mt.P[5] * 0.5;
    this.athR.compactReplay = !!replay && this.compactPitch();
    const distance = Math.hypot(c.ex - c.lx, c.ey - c.ly, c.ez - c.lz);
    this.measureField = this.canTrimField(Wp, distance);
    const wide = this.pitchDensity.wideField(this.q?.lv === 6, this.measureField);
    this.athR.fieldView = wide && v.phase === 'play' && !this.rpOn &&
      v.sub !== 'pen' && v.sub !== 'goal' && !(c.pk > 0.02 || c.ce > 0.02) &&
      distance >= 10;
    const sun = norm3c(tod.sunD);
    const moon = tod.stars ? norm3c([-0.35 * c.side, 0.42, -0.85 * c.side]) : [0, -1, 0];
    const wx = this.weather(), rain = wx === 1, snow = wx === 2;
    if (wx) this.prepareWeather(wx);
    const F = { VP: mt.VP, V: mt.V, fov: this.fov, asp, shift: 0, cx: c.ex, cy: c.ey, cz: c.ez, sun, fog: hexRGB(tod.fog), top: hexRGB(tod.top), hor: hexRGB(tod.hor), sunVis: moon, lx: 0, ly: -50, lz: 0, lampC: tod.lampC, wet: rain ? 0.62 : snow ? 0.16 : 0 };
    this.Fr = F;
    // Boyut değiştiğinde tamponun uygunluğunu gölge komutlarından önce sına.
    // Aksi halde WebGL, ilk gölge çiziminin bitmesini burada bekleyebilir.
    const surface = this.beginSurface(Wp, Hp);
    // Ara tampon oluşturulamadıysa doğrudan çizim tüm ekranı kaplasın.
    const cv = this.el.cv;
    if (!surface && (cv.width !== Wp || cv.height !== Hp)) this.fitCanvas(Wp, Hp);
    const compactSurface = (surface || X.directPitch) && this.athR.fieldView && (this.measureField || this.compactPitch(Wp));
    this.athR.microField = compactSurface && Wp <= 540;
    if (shadowBegin(X, sun, c.tx, 0, c.tz, 25, 25 * 2.2 + 10, 0.55)) this.casters(replay);
    shadowEnd(X, Wp, Hp);
    if (surface && !X.shdOff) gl.bindFramebuffer(gl.FRAMEBUFFER, X.surface.fb);
    gl.viewport(0, 0, Wp, Hp);
    gl.clearColor(F.fog[0], F.fog[1], F.fog[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.depthMask(false);
    const sky = !(this.q?.lv >= 3) || !groundFillsView(mt.V, mt.P, c.ex + jx, c.ey + jy, c.ez);
    const lateSky = sky && X.shdOff && this.q?.lv >= 4;
    if (sky && !lateSky) drawSky(X, F, tod);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true);
    const fogA = rain ? 48 : snow ? 38 : 70, fogB = rain ? 160 : snow ? 150 : 210;
    const mid = !X.shdOff && this.q?.lv === 3 && this.midTurf;
    const distant = X.shdOff && !snow && !this.rpOn && wide && distance >= 13;
    // Sürücü ilk çizimde programı derleyebilir. Geniş çim programını
    // maçın ortasında ilk kez kullanmak yerine geri sayımda çalıştır.
    const warmWide = v.phase === 'ready' && !v.drill && !snow && X.directPitch &&
      (this.q?.lv === 4 || this.q?.lv === 5) && Wp <= Math.round(this.vw * (this.q.lv === 4 ? 0.76 : 0.72));
    const turf = ((distant || warmWide) && this.wideTurf) || (X.shdOff && this.fastTurf) || mid || this.turfProg;
    const env = X.shdOff && this.envProg;
    // Uzak kamerada kaleler ve oyuncular çimden önce derinlik yazsın.
    // Örtülen pikseller için lif ve projektör hesabı böylece atlanabilir.
    // Geri sayımda da aynı derinlik sırasını ve direklerin tek taraflı
    // çizimini kullan. İlk geniş saha karesinde yeni çizim durumu açılmasın.
    const lateGrass = env && (distant || warmWide) && this.wideTurf;
    if (turf && !lateGrass) this.drawGrass(turf, F, tod, fogA, fogB, c.side, snow, distant || warmWide, mid, warmWide);
    useProg(X, X.lit, F, tod);
    if (X.lit.u.uFogR) gl.uniform2f(X.lit.u.uFogR, fogA, fogB);
    if (!turf) {
      detailOn(X, 0.2, 3.2, 3.2);
      drawStatic(X, W.turf, mt.VP);
      detailOn(X, 0);
    }
    if (!env) {
      drawPitchLines(X, W.lines, mt.VP);
      drawEnvironment(X, W.env, mt.VP, false, F);
    }
    drawIndexed(X, snow ? this.ballMS : this.ballM, this.ballMat(mt.c, replay?.ball));
    if (X.shdOff && this.arenaProg) {
      useProg(X, this.arenaProg, F, tod);
      gl.uniform2f(this.arenaProg.u.uFogR, fogA, fogB);
    }
    drawStatic(X, W.boardsL, mt.VP);
    const both = (c.ce || 0) > 0.02;
    detailOn(X, 0.16, 0.7, 0.7);
    for (const st of W.stand) if (both || st.sd !== c.side) drawStatic(X, st.m, mt.VP, 1.4);
    detailOn(X, 0);
    for (const f of W.fence) if (both || f.sd !== c.side) drawStatic(X, f.L, mt.VP);
    drawStatic(X, W.masts, mt.VP, 1.6);
    for (const goal of W.goalF) drawGoalFrame(X, goal, mt.VP, this.athR.fieldView || warmWide);
    // futbolcular: iskeletli tek ağ; dört projektör (biri gölgeli ana ışık, üçü dolgu) + soğuk kenar ışığı
    {
      const R = this.athR, sc = tod.sunC, sd = tod.sunD;
      const fl = [[-sd[0], sd[1], sd[2]], [sd[0], sd[1], -sd[2]], [-sd[0], sd[1], -sd[2]]].map(norm3c);
      R.begin(F, tod, { l: fl, lc: [sc[0] * 0.3, sc[1] * 0.3, sc[2] * 0.3], rim: [0.55, 0.62, 0.78, 0.26], fogR: [fogA, fogB], sunC: [sc[0] * 0.82, sc[1] * 0.82, sc[2] * 0.82] });
      const padX = 1.65 * Math.hypot(1, mt.P[0]), padY = 1.65 * Math.hypot(1 + Math.abs(mt.P[9]), mt.P[5]);
      const scorer = !replay && v.sub === 'goal' && v.cel && c.ce > 0.02 && this.compactPitch()
        ? this.ents[v.cel.i] : null;
      for (const e of this.ents) {
        const a = this.drawPose(e, replay);
        if (a && this.inFrame(a, mt.VP, padX, padY)) {
          R.draw(this.entMesh(e), a, !!scorer && e !== scorer && !e.kp);
        }
      }
      const ref = replay ? replay.ref : this.ref?.a;
      if (this.ref && ref && ref.visible !== false && v.phase === 'play' && this.inFrame(ref, mt.VP, padX, padY)) R.draw(this.ref.mm, ref);
      if (this.fans && !this.eco && (this.q?.lv ?? 0) < 3) {
        for (const f of this.fans) {
          if ((both || f.s !== (c.side || 1)) && !f.a.fresh && this.inFrame(f.a, mt.VP, padX, padY)) R.draw(f.mm, f.a);
        }
      }
      R.end();
    }
    const lowCrowd = this.eco || this.q?.lv >= 3;
    const visibleStands = this.tex.crowd && crowdMask(W.crowd, mt.VP, both ? 0 : c.side, lowCrowd);
    if (visibleStands) {
      const P = this.crowdProg, u = P.u, V = F.V, rl = Math.hypot(V[0], V[8]) || 1;
      gl.useProgram(P.p); X.cur = P; X.lastBuf = null;
      gl.uniformMatrix4fv(u.uVP, false, F.VP);
      gl.uniform3f(u.uCam, F.cx, F.cy, F.cz);
      gl.uniform3f(u.uRt, V[0] / rl, 0, V[8] / rl);
      gl.uniform1f(u.uT, this.time);
      gl.uniform3fv(u.uJ, this.crowdJ); gl.uniform3fv(u.uA, this.crowdA);
      const sc = tod.sunC, sk = tod.sky, gd = tod.gnd;
      const ln = tod.stars ? 0.72 : 0.86;
      gl.uniform3f(u.uLit, clamp((sk[0] * 0.5 + gd[0] * 0.3 + sc[0] * 0.55) * ln, 0.28, 0.95), clamp((sk[1] * 0.5 + gd[1] * 0.3 + sc[1] * 0.55) * ln, 0.28, 0.95), clamp((sk[2] * 0.5 + gd[2] * 0.3 + sc[2] * 0.55) * ln, 0.28, 0.95));
      gl.uniform3fv(u.uFog, F.fog); gl.uniform2f(u.uFogR, fogA, fogB);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tex.crowd); gl.uniform1i(u.uTex, 0);
      for (let i = 0; i < W.crowd.length; i++) {
        if (!(visibleStands & (1 << i))) continue;
        const cw = W.crowd[i];
        const crowd = lowCrowd ? cw.low : cw;
        drawStatic(X, crowd, mt.VP, 1, bindCrowd);
      }
      X.lastBuf = null; X.cur = null;
    }
    // reklam panoları ve tabela (dokulu, hafif kendinden ışıklı)
    const adsVisible = visibleQuads(W.boardsT, mt.VP), signVisible = visibleQuads(W.sign, mt.VP);
    if (adsVisible || signVisible) {
      useProg(X, X.tex, F, tod);
      if (X.tex.u.uFogR) gl.uniform2f(X.tex.u.uFogR, fogA, fogB);
      gl.activeTexture(gl.TEXTURE0);
      gl.uniform1i(X.tex.u.uTex, 0);
      if (adsVisible) {
        gl.uniform1f(X.tex.u.uSelf, 0.55);
        gl.bindTexture(gl.TEXTURE_2D, this.tex.ads);
        drawStatic(X, W.boardsT, mt.VP);
      }
      // Pano kadraja döndüğü ilk karede saati yakalar.
      if (signVisible) {
        gl.uniform1f(X.tex.u.uSelf, 0.85);
        gl.bindTexture(gl.TEXTURE_2D, this.tex.sign);
        this.boardSeconds = matchSeconds(v, this.srvNow());
        updateScore(gl, this, v, this.boardSeconds);
        drawMesh(X, W.sign.range, ONE_M);
      }
    }
    // Önce opak yakın nesneler derinlik yazsın. Çevre, ağ ve yağmurdan önce tamamlanmalı.
    if (env) {
      if (lateGrass) this.drawGrass(turf, F, tod, fogA, fogB, c.side, snow, distant || warmWide, mid, warmWide);
      // Karlı zeminin çizim sırası farklı olsa da uzaktaki çevre aynı sadelikte kalabilir.
      const snowField = snow && this.athR.fieldView && !replay && !both && !v.drill &&
        (v.sub === 'live' || v.sub === 'ko' || v.sub === 'fk') && this.compactPitch(Wp);
      const wideLive = snowField || (lateGrass && !replay && v.sub === 'live' && !v.drill && !both);
      const compact = snowField || ((replay || lateGrass) && this.compactField());
      // Santrada yeni bir programı ilk kez çalıştırma. Saha çizgileri ve
      // çevre aynı programı kullanır. Doku hesabını uDetK.w açıp kapatır.
      useProg(X, env, F, tod);
      gl.uniform2f(env.u.uFogR, fogA, fogB);
      drawPitchLines(X, W.lines, mt.VP);
      drawEnvironment(X, W.env, mt.VP, compact, F, wideLive);
    }
    gl.depthMask(false);
    if (lateSky) drawDistantSky(X, F, tod);
    // saydamlar
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    useProg(X, X.un, F, tod);
    if (X.un.u.uFogR) gl.uniform2f(X.un.u.uFogR, fogA, fogB);
    gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-1, -4);
    const m = mt.a;
    const batchContacts = this.eco || this.q?.lv >= 4;
    if (batchContacts) {
      const shadows = X.contacts ||= new ContactShadows();
      shadows.begin(this.ents.length + 1, mt.VP);
      this.ents.forEach(e => {
        const a = this.drawPose(e, replay);
        if (a) shadows.add(a.x, 0.012, a.z, 0.5, 0.42);
      });
    } else {
      // Dört yönlü projektör gölgelerinin karışım sırasını koru.
      const sd = tod.sunD, FL = [[-sd[0], sd[1], sd[2]], [sd[0], sd[1], -sd[2]], [-sd[0], sd[1], -sd[2]]];
      this.ents.forEach((e) => {
        const a = this.drawPose(e, replay);
        if (!a) return;
        const h = clamp(a.headPos()[1], 0.5, 2), px = a.x, pz = a.z;
        M.set(m, px, 0.012, pz, 0, 0, 0, 0.5, 1, 0.5); drawMesh(X, this.res.shadow, m, ONE3, 0.42);
        for (const L of FL) {
          const hl = Math.hypot(L[0], L[2]), len = (h * hl) / L[1], dx = -L[0] / hl, dz = -L[2] / hl;
          M.set(m, px + dx * len * 0.5, 0.013, pz + dz * len * 0.5, Math.atan2(-dz, dx), 0, 0, len * 0.55 + 0.25, 1, 0.26);
          drawMesh(X, this.res.shadow, m, ONE3, 0.3);
        }
      });
    }
    // Top yükseldikçe temas gölgesi genişleyip yumuşar.
    {
      const B = replay?.ball || this.ball, close = clamp(1 - (B.y - BR) / 3, 0, 1);
      const radius = 0.56 - 0.17 * close;
      const opacity = 0.24 + 0.54 * close;
      if (batchContacts) {
        const shadows = X.contacts;
        shadows.add(B.x, 0.014, B.z, radius, opacity);
        gl.uniform3fv(X.un.u.uTint, ONE3);
        shadows.draw(X);
      } else {
        M.set(m, B.x, 0.014, B.z, 0, 0, 0, radius, 1, radius);
        drawMesh(X, this.res.shadow, m, ONE3, opacity);
      }
      if (close > 0 && markerInFrame(mt, B.x, 0.016, B.z, 0.6)) {
        M.set(m, B.x, 0.016, B.z, 0, 0, 0, 0.6, 1, 0.6);
        drawMarker(X, W.disk, m, [1, 1, 0.85], 0.13 * close, gl.TRIANGLE_FAN);
      }
      if (replay) this.replayBallHint(replay);
    }
    // oyuncu halkaları: insanlar takım renginde; sen parlak ve büyük
    if (!this.rpOn) this.ents.forEach((e, i) => {
      if (e.rx === undefined || e.kp) return;
      const me = i === this.meI;
      if (e.bot && !me) return;
      const sc = me ? 0.78 + 0.05 * Math.sin(this.time * 5) : 0.62;
      if (!markerInFrame(mt, e.rx, 0.02, e.rz, 0.9 * sc)) return;
      const col = hexRGB(TEAM[e.team].css);
      M.set(m, e.rx, 0.02, e.rz, this.time * 0.8, 0, 0, sc);
      drawMarker(X, W.ring, m, me ? [1, 0.86, 0.25] : col, me ? 0.95 : 0.7);
    });
    // pas hedefi
    if (!this.rpOn && this.passTgt >= 0 && this.ents[this.passTgt]) {
      const e = this.ents[this.passTgt], sc = 0.7 + 0.08 * Math.sin(this.time * 9);
      if (markerInFrame(mt, e.rx, 0.025, e.rz, 0.9 * sc)) {
        M.set(m, e.rx, 0.025, e.rz, -this.time, 0, 0, sc);
        drawMarker(X, W.ring, m, [0.25, 1, 0.5], 0.95);
      }
    }
    const guide = this.shotGuide();
    if (guide) {
      const { power, dots, aim, color } = guide;
      if (dots) {
        for (const [dx, dz] of dots) {
          M.set(m, this.me.x + dx, 0.035, this.me.z + dz, 0, 0, 0, 0.28);
          drawMarker(X, W.ring, m, color, 0.85);
        }
      } else {
        const [bx, bz] = this.feetOf(this.me), size = 1.2 + power * 3.2;
        M.set(m, bx, 0.03, bz, Math.atan2(aim[0], aim[1]), 0, 0, size, 1, size);
        drawMesh(X, W.arrow, m, color, 0.85);
      }
    }
    gl.disable(gl.POLYGON_OFFSET_FILL);
    // Kadrajda file yoksa ayrı programa ve dokulara geçme.
    const fieldFence = this.athR.fieldView && v.sub === 'live' && !v.drill && this.compactPitch(Wp);
    this.drawNets(F, tod, fogA, fogB, both ? null : c.side, fieldFence ? W.fieldFence : W.fence);
    // katkılı: ışık konileri, projektör parıltıları, iz, parçacıklar
    drawBeams(X, this.beamProg, F, tod, fogA, fogB, distant ? W.wideCones : W.cones);
    // sen oku
    if (this.ref && this.ref.show && v.phase === 'play' && !this.rpOn) {
      {
        const w = this.ref.a.W[BN.hd[1]];
        M.set(m, w[12] + w[4] * 0.1, w[13] + w[5] * 0.1, w[14] + w[6] * 0.1, Math.atan2(c.ex - w[12], c.ez - w[14]), 0, 0, 1);
        drawMesh(X, W.card, m, [1, 0.84, 0.05], 1);
      }
    }
    if (this.playing() && !this.rpOn && (c.pk || 0) < 0.3) {
      const e = this.ents[this.meI];
      if (e && e.rx !== undefined) {
        const y = 2.38 + Math.sin(this.time * 4) * 0.1;
        if (markerInFrame(mt, e.rx, y, e.rz, 0.34 * 0.75, 0.42 * 0.75)) {
          M.set(m, e.rx, y, e.rz, Math.atan2(c.ex - e.rx, c.ez - e.rz), 0, 0, 0.75);
          drawMesh(X, W.chev, m, [1, 0.82, 0.2], 0.95);
        }
      }
    }
    const [na, nb] = this.fillParts(mt.V);
    gl.uniform3fv(X.un.u.uTint, ONE3);
    drawDynamic(X, X.dyn, this.pB, nb, true);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    drawDynamic(X, X.dyn2, this.pA, na, false);
    if (rain && this.rainProg && this.splProg) this.drawRain(F, tod, c, Wp * Hp);
    else if (snow) this.drawSnow(F, tod, c, Hp * mt.P[5]);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    if (surface) { X.surface.end(cv.width, cv.height); return; }
    postFX(X, Wp, Hp, snow ? { bloom: 0.62, th: 0.8, white: 0.2, sat: 0.8, con: 0.17, vig: 0.85 } : rain ? { bloom: 0.66, th: 0.8, white: 0.18, sat: 0.84, con: 0.22, vig: 0.9 } : tod.stars ? { bloom: 0.62, th: 0.82, white: 0.16, sat: 0.94, con: 0.2, vig: 0.85 } : { bloom: 0.48, th: 0.84, white: 0.22, sat: 0.96, con: 0.17, vig: 0.75 });
  },
  drawNets(F, tod, fogA, fogB, hiddenSide, fence = this.W.fence) {
    const { X, W, netProg } = this, gl = X.gl;
    let fences = 0, goals = 0, moving = 0;
    for (let i = 0; i < fence.length; i++) {
      const f = fence[i];
      if (f.sd !== hiddenSide && visibleQuads(f.N, F.VP)) fences |= 1 << i;
    }
    const time = this.rpOn && this.rp ? this.rp.time : this.time;
    const resting = this.athR?.microField && !this.rpOn && this.view?.sub === 'live' ? W.fieldGoalN : W.goalN;
    for (let k = 0; k < W.goalN.length; k++) {
      const hit = this.netHits[k], age = hit ? time - hit.at : -1;
      const active = age >= 0 && age < 0.9;
      if (visibleGoalNet(active ? W.goalN[k] : resting[k], F.VP, k, active)) {
        goals |= 1 << k;
        if (active) moving |= 1 << k;
      }
    }
    if (!fences && !goals) return;
    useProg(X, netProg, F, tod);
    gl.uniform2f(netProg.u.uFogR, fogA, fogB);
    gl.enableVertexAttribArray(0); gl.enableVertexAttribArray(1);
    gl.disableVertexAttribArray(2);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(netProg.u.uTex, 0);
    const uHit = netProg.u.uHit;
    if (fences) {
      gl.uniform4f(uHit, 0, 0, 0, 0);
      gl.bindTexture(gl.TEXTURE_2D, this.tex.fence);
      // Yalnız geniş saha çitinde tek mip düzeyi yeterli. Yakın kamera
      // döndüğünde bu dokuya ait başlangıç ayarlarını geri yükle.
      const compact = fence === W.fieldFence;
      if (compact !== this.compactFence) {
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, compact ? gl.LINEAR_MIPMAP_NEAREST : gl.LINEAR_MIPMAP_LINEAR);
        if (X.aniso) gl.texParameterf(gl.TEXTURE_2D, X.aniso.TEXTURE_MAX_ANISOTROPY_EXT, compact ? 1 : this.textureAniso);
        this.compactFence = compact;
      }
      for (let i = 0; i < fence.length; i++) {
        if (fences & (1 << i)) drawNet(X, fence[i].N, 0.55, FENCE_TINT);
      }
    }
    if (!goals) return;
    gl.bindTexture(gl.TEXTURE_2D, this.tex.gnet);
    for (let k = 0; k < W.goalN.length; k++) {
      if (!(goals & (1 << k))) continue;
      const hit = this.netHits[k];
      if (moving & (1 << k)) gl.uniform4f(uHit, hit.y, hit.z, time - hit.at, hit.power);
      else gl.uniform4f(uHit, 0, 0, 0, 0);
      drawNet(X, (moving & (1 << k)) ? W.goalN[k] : resting[k], 0.85, ONE3);
    }
  },
  // yağmur çizgileri + zemin halkaları (alfa harmanlı, derinlik yazmaz)
  drawRain(F, tod, c, pixels) {
    const X = this.X, gl = X.gl, lv = Math.max(this.eco ? 4 : 0, this.q?.lv || 0);
    bindWeather(X);
    const tt = this.time % 600, lt = this.ltK || 0;
    const col = tod.night >= 1 ? [0.72 + lt, 0.8 + lt, 0.95 + lt] : [0.85, 0.88, 0.95];
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    const draw = (P, first, count) => {
      const u = P.u;
      gl.useProgram(P.p); X.cur = P; X.lastBuf = null;
      gl.uniformMatrix4fv(u.uVP, false, F.VP);
      if (u.uCam) gl.uniform3f(u.uCam, F.cx, F.cy, F.cz);
      gl.uniform3f(u.uC, c.lx, 0, c.lz); gl.uniform1f(u.uT, tt); gl.uniform3fv(u.uCol, col);
      gl.drawElements(gl.TRIANGLES, count * 6, gl.UNSIGNED_SHORT, first * 6 * Uint16Array.BYTES_PER_ELEMENT);
    };
    // Küçük tamponun geniş açısında aynı tohum dizisini kısalt.
    // Yakın kamera ve tekrarlar bütün damlaları korur.
    const sparse = lv === 6 && this.athR.fieldView && pixels <= 540 * 260;
    draw(this.splProg, 1500, sparse ? 80 : lv >= 3 ? 160 : 360);
    draw(this.rainProg, 0, sparse ? 350 : lv >= 3 ? 700 : 1500);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
    X.lastBuf = null; X.cur = null;
  },
  // kar taneleri (alfa harmanlı, derinlik yazmaz): kamera hedefi çevresindeki kutuda süzülür
  drawSnow(F, tod, c, pixels) {
    const X = this.X, gl = X.gl, lv = Math.max(this.eco ? 4 : 0, this.q?.lv || 0);
    const points = !!this.snowPoints && (this.athR.fieldView || this.view?.sub === 'goal') &&
      this.compactPitch() && !this.rpOn;
    if (!points && !this.snowProg) return;
    bindWeather(X, points);
    const V = F.V, P = points ? this.snowPoints : this.snowProg, u = P.u;
    const col = tod.night >= 1 ? [0.86, 0.9, 0.98] : [0.95, 0.96, 0.99];
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    gl.useProgram(P.p); X.cur = P; X.lastBuf = null;
    gl.uniformMatrix4fv(u.uVP, false, F.VP);
    gl.uniform3f(u.uCam, F.cx, F.cy, F.cz);
    gl.uniform3f(u.uC, c.lx, 0, c.lz); gl.uniform1f(u.uT, this.time % 600); gl.uniform3fv(u.uCol, col);
    const count = lv >= 3 ? 1100 : 2600;
    if (points) {
      gl.uniform1f(u.uPixels, pixels);
      gl.drawArrays(gl.POINTS, 0, count);
    } else {
      gl.uniform3f(u.uRt, V[0], V[4], V[8]); gl.uniform3f(u.uUp, V[1], V[5], V[9]);
      gl.drawElements(gl.TRIANGLES, count * 6, gl.UNSIGNED_SHORT, 0);
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
    X.lastBuf = null; X.cur = null;
  },
  // hava sesi: yağmurda yağmur, karda rüzgâr; yağmurlu gecede şimşek: parlama, ardından gecikmeli gök gürültüsü
  stepRain(dt) {
    const v = this.view, live = !!v && (v.phase === 'play' || v.phase === 'final'), wx = live ? this.weather() : 0;
    const kind = wx === 1 ? 'rain' : wx === 2 ? 'wind' : null;
    if (kind !== (this.ambK || null)) { this.ambK = kind; try { this.snd.amb(kind, kind === 'wind' ? 0.42 : 0.5); } catch { /* yok say */ } }
    if (wx !== 1 || v.phase !== 'play' || v.drill || this.rpOn) {
      if (this.storm) this.clearLightning();
      this.ltT = null;
      return;
    }
    if (this.storm && this.storm.match !== v.startAt) this.clearLightning();
    this.ltT = (this.ltT ?? 8 + Math.random() * 8) - dt;
    if (this.ltT <= 0) {
      this.ltT = 14 + Math.random() * 16;
      if (this.skyOf().night >= 1) {
        this.storm = {
          match: v.startAt, at: this.time, power: 0.45 + Math.random() * 0.5,
          delay: 0.6 + Math.random() * 1.4,
          reduced: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
        };
      }
    }
    // Işık ve ses maçın zamanını paylaşır. Sekme veya bağlantı kaybında
    // onBlur bekleyen sesi iptal eder, geri dönüşte eski şimşek çalmaz.
    const storm = this.storm;
    if (!storm) return;
    const t = this.time - storm.at;
    if (t >= storm.delay) {
      this.clearLightning();
      this.snd.fx('thunder', storm.power);
      return;
    }
    // Tek, yumuşak aydınlanma. Arayüz ve top işareti ışığın önünde kalır.
    const k = storm.reduced ? 0 : Math.max(0, Math.min(t / 0.1, (0.6 - t) / 0.5));
    this.ltK = storm.power * k * k * (3 - 2 * k);
    const opacity = this.ltK * 0.42;
    if (Math.abs(opacity - (this.ltO || 0)) > 0.01 || (!opacity && this.ltO)) {
      this.ltO = opacity;
      this.el.lt2.style.opacity = opacity.toFixed(3);
    }
  },
  clearLightning() {
    this.storm = null;
    this.ltK = this.ltO = 0;
    this.el.lt2.style.opacity = '0';
  },
  // Her iki saha görünümünde de ilk yarım saniyeyi vuruşla aynı fizikle örnekle.
  shotGuide() {
    const c = this.charge;
    if (!c || this.rpOn) return null;
    const own = this.iOwn();
    if (!own && this.seg && this.seg.own >= 0) return null;
    const now = performance.now(), power = clamp((now - c.t0) / 900, 0.12, 1);
    const aim = this.aimDir('shot');
    const color = power > 0.88 ? [1, 0.3, 0.25] : power > 0.55 ? [0.3, 1, 0.5] : [1, 1, 1];
    if (!own || c.mode === 'chip') return { power, aim, color };
    const plase = !c.mode && now - c.t0 < 200;
    const steering = !!this.joy && Math.hypot(this.joy.x, this.joy.y) > 0.3;
    if (!c.dots || c.lastMode !== c.mode || now - c.previewAt > 65 ||
        c.previewPlase !== plase || c.previewSteering !== steering ||
        c.previewX * aim[0] + c.previewZ * aim[1] < 0.98) {
      c.previewPlase = plase; c.previewSteering = steering;
      c.previewX = aim[0]; c.previewZ = aim[1];
      c.dots = []; c.previewAt = now; c.lastMode = c.mode;
      const b = this.kickVector(this.shotPath(power, plase, c.mode, aim, true));
      for (let n = 1; n <= 60; n++) {
        if (HS.step(b, this.surface) & 7 || HS.goalSide(b)) break;
        if (n % 10 === 0) c.dots.push([b[0] - this.me.x, b[2] - this.me.z]);
      }
    }
    return { power, aim, color, dots:c.dots };
  },
  // WebGL yoksa: üstten saha
  draw2d(replay) {
    const g = this.g2;
    if (!g) return;
    const w = this.vw || 1, h = this.vh || 1, dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.fitCanvas(Math.round(w * dpr), Math.round(h * dpr));
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = '#0d1a2a'; g.fillRect(0, 0, w, h);
    // Yatayda iki başparmağın arasında, dikeyde kontrol sırasının üstünde.
    const wide = w > h * 1.4, pad = (h <= 360 ? 166 : 191) * (this.padScale || 1);
    const buttons = wide ? Math.min(pad + 16, w * 0.32) : 0;
    const stick = wide ? Math.min(150, w * 0.21) : 0;
    const top = wide ? 78 : Math.min(140, h * 0.25);
    const bottom = wide ? 12 : Math.min(pad + 24, h * 0.36);
    const sc = Math.max(1, Math.min((w - buttons - stick - 12) / (2 * (HX + GD) + 1), (h - top - bottom) / (2 * HZ + 1)));
    const cx = w / 2 + (stick - buttons) / 2 * (this.lefty ? -1 : 1), cy = (h + top - bottom) / 2;
    const side = replay?.cam.side || this.cam.side || 1;
    const circle = (x, y, r, color) => {
      g.beginPath(); g.arc(x, y, r, 0, TAU); g.fillStyle = color; g.fill();
    };
    if (!this.pitchOutline) {
      const line = new Path2D();
      for (const [x, z] of rimPath(0.35, 1)) line.lineTo(x, z);
      line.closePath();
      this.pitchOutline = line;
    }
    g.save();
    g.translate(cx, cy); g.scale(sc, sc);
    g.save(); g.clip(this.pitchOutline);
    for (let i = 0; i < 10; i++) {
      g.fillStyle = i % 2 ? '#13764d' : '#168553';
      g.fillRect(-HX + i * HX / 5, -HZ, HX / 5 + 0.1, 2 * HZ);
    }
    g.restore();
    const white = '#ddfff0';
    g.strokeStyle = white; g.lineWidth = Math.max(1 / sc, 0.12);
    g.stroke(this.pitchOutline);
    g.beginPath(); g.moveTo(0, -HZ + 0.35); g.lineTo(0, HZ - 0.35); g.stroke();
    g.beginPath(); g.arc(0, 0, CC, 0, TAU); g.stroke();
    circle(0, 0, 0.17, white);
    for (const sign of [-1, 1]) {
      g.save(); g.scale(sign, 1); g.translate(HX - 0.35, 0);
      const r = BOX_D - 0.35, d = GW / 2 - 0.2;
      g.beginPath(); g.arc(0, -d, r, -Math.PI / 2, -Math.PI, true);
      g.arc(0, d, r, Math.PI, Math.PI / 2, true); g.stroke();
      circle(-r, 0, 0.16, white);
      g.fillStyle = '#254661'; g.fillRect(0, -GW / 2, GD + 0.35, GW);
      g.strokeRect(0, -GW / 2, GD + 0.35, GW);
      g.globalAlpha = 0.35; g.beginPath();
      for (let j = 1; j < 7; j++) {
        const z = GW * (j / 7 - 0.5);
        g.moveTo(0, z); g.lineTo(GD + 0.35, z);
      }
      g.stroke(); g.restore();
    }
    g.restore();
    const X2 = x => cx + x * sc * side, Y2 = z => cy + z * sc * side;
    const guide = this.shotGuide();
    if (guide) {
      const { power, aim, dots, color } = guide;
      const tint = 'rgb(' + color.map(x => Math.round(x * 255)).join(',') + ')';
      const points = dots || [1, 2, 3].map(n => aim.map(x => x * n * (0.65 + power)));
      for (const [dx, dz] of points) {
        circle(X2(this.me.x + dx), Y2(this.me.z + dz), Math.max(1.8, sc * 0.2), tint);
      }
    }
    const radius = clamp(sc * 0.68, 5.2, 13);
    g.font = `800 ${radius * 1.27}px system-ui`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    this.ents.forEach((e, i) => {
      const a = this.drawPose(e, replay);
      if (!a) return;
      const x = X2(a.x), y = Y2(a.z), mine = i === this.meI;
      const kit = e.kp ? KEEPER[e.team] : TEAM[e.team];
      if (mine) {
        g.fillStyle = '#ffe34a'; g.beginPath();
        g.moveTo(x, y - radius - 4);
        g.lineTo(x - 5, y - radius - 11); g.lineTo(x + 5, y - radius - 11); g.fill();
      }
      if (!replay && this.passTgt === i) circle(x, y, radius + 4, '#6affd6');
      circle(x, y, radius + (mine ? 2.5 : 1), mine ? '#ffe34a' : '#e4f5ff');
      circle(x, y, radius, e.kp ? kit.hex : kit.dark);
      if (e.num != null) {
        g.fillStyle = e.kp ? '#12263a' : '#fff';
        g.fillText(String(e.num), x, y + 0.3, radius * 1.7);
      }
    });
    const B = replay?.ball || this.ball, x = X2(B.x), y = Y2(B.z);
    const lift = clamp((B.y - BR) * sc * 0.5, 0, 15), r = Math.max(3.3, BR * sc * 2) + lift * 0.1;
    circle(x, y + 1, r + 1.5, '#0417278c');
    circle(x, y - lift, r + 1, '#081d2f');
    circle(x, y - lift, r, '#fff');
    circle(x, y - lift, r * 0.37, '#162333');
  },

  /* ---------- HUD ---------- */
  // Ağ paketi iki saha çizimi arasına düşebilir. Görünen simge değişmeden
  // yeni eylemi açma. Bir kareye gelen paketlerden yalnız sonuncusunu göster.
  queueButtons() {
    if (this.buttonFrame != null || this.dead || document.hidden) return;
    this.buttonFrame = requestAnimationFrame(() => {
      this.buttonFrame = null;
      if (!this.dead && !this.rpOn && this.canAct()) this.actionButtons(true);
    });
  },
  noteButtonChange(btn, oldKey, key) {
    // Güç ve kaydırma çeşitleri aynı basışı kullanır (pas / havadan pas gibi).
    // Başka düğmenin değişmesi de sıradaki dokunuşu geçersiz kılmasın.
    const action = k => {
      if (btn === this.el.pb && !['off', 'dim', 'tk'].includes(k)) return 'shot';
      if (btn === this.el.sbt && !['dim', 'press', 'call', 'quick'].includes(k)) return 'pass';
      return k === 'high' ? 'thru' : k;
    };
    if (oldKey != null && action(oldKey) !== action(key)) this.buttonSince?.set(btn, performance.now());
  },
  actionButtons(play) {
    if (this.buttonFrame != null) {
      cancelAnimationFrame(this.buttonFrame);
      this.buttonFrame = null;
    }
    const el = this.el;
    // düğmeler
    const can = this.canAct(), own = can && this.iOwn();
    const mateOwn = this.seg && this.seg.own >= 0 && this.ents[this.seg.own] && this.ents[this.seg.own].team === this.myTeam && this.seg.own !== this.meI;
    const loose = !(this.seg && this.seg.own >= 0);
    const pKey = !play || this.meI < 0 ? 'off' : this.primaryKey(can, own, mateOwn, loose);
    if (pKey !== this.pKey) {
      this.noteButtonChange(el.pb, this.pKey, pKey);
      this.pKey = pKey;
      el.btns.style.display = pKey === 'off' ? 'none' : '';
      el.pb.classList.toggle('tk', pKey === 'tk' || pKey === 'dim');
      el.pb.classList.toggle('dim', pKey === 'dim');
      el.pb.lastChild.textContent = pKey === 'shot' ? 'ŞUT' : pKey === 'chip' ? 'AŞIRT' : pKey === 'low' ? 'YERDEN' : pKey === 'curlR' ? 'FALSO ↻' : pKey === 'curlL' ? 'FALSO ↺' : pKey === 'hd' ? 'KAFA' : pKey === 'vo' ? 'VOLE' : 'MÜDAHALE';
      el.pb.setAttribute('aria-label', el.pb.lastChild.textContent);
      el.pb.querySelector('span').innerHTML = hsIcon(pKey === 'tk' || pKey === 'dim' ? 'tk' : 'shot');
    }
    if ((this.passHold && !own) || (this.press && (own || mateOwn || !can))) this.cancelPass();
    if (this.charge && (!can || (!own && !loose))) this.cancelShot();
    const passPower = this.passHold ? clamp((performance.now() - this.passHold.t0) / 320, 0, 1) : 0;
    if (this.passHold) el.passRing.setAttribute('stroke-dasharray', `${passPower * this.CIRC} ${this.CIRC}`);
    const sKey = own ? (this.passHold?.mode || (passPower === 1 ? 'lob' : 'pass')) :
      !can ? 'dim' : mateOwn ? 'call' : this.incomingPass() ? 'quick' : 'press';
    if (sKey !== this.sKey) {
      this.noteButtonChange(el.sbt, this.sKey, sKey);
      this.sKey = sKey;
      el.sbt.classList.toggle('call', sKey === 'call');
      el.sbt.classList.toggle('lob', ['lob','wall','quick'].includes(sKey));
      el.sbt.classList.toggle('press', sKey === 'press');
      el.sbt.classList.toggle('dim', sKey === 'dim');
      el.sbt.lastChild.textContent = ({ call:'İSTE', press:'BASKI', lob:'HAVADAN', wall:'VERKAÇ', driven:'SERT', heel:'TOPUK', quick:'TEK PAS' })[sKey] || 'PAS';
      el.sbt.setAttribute('aria-label', el.sbt.lastChild.textContent);
      el.sbt.querySelector('span').innerHTML = hsIcon(HS_ICONS[sKey] ? sKey : 'pass');
    }
    el.sbt.classList.toggle('on', !!(this.press || this.passHold));
    el.joy.classList.toggle('fast', !!this.me.spr);
    // ÇALIM / KAY ve ARA PAS / MARKAJ
    const tKey = !play || this.meI < 0 ? 'off' : own ? 'sk' : can && !mateOwn ? 'kay' : 'dim';
    if (tKey !== this.tKey) {
      this.noteButtonChange(el.tbt, this.tKey, tKey);
      this.tKey = tKey;
      el.tbt.classList.toggle('kay', tKey === 'kay');
      el.tbt.classList.toggle('dim', tKey === 'dim' || tKey === 'off');
      el.tbt.lastChild.textContent = tKey === 'kay' ? 'KAY' : 'ÇALIM';
      el.tbt.setAttribute('aria-label', el.tbt.lastChild.textContent);
      el.tbt.querySelector('span').innerHTML = hsIcon(tKey === 'kay' ? 'kay' : 'sk');
    }
    if (!own) this.thruAt = null;
    const uKey = own ? (this.thruAt != null && performance.now() - this.thruAt >= 320 ? 'high' : 'thru') : can && !mateOwn ? 'mark' : 'off';
    if (uKey !== 'mark') this.mark = null;
    if (uKey !== this.uKey) {
      this.noteButtonChange(el.ubt, this.uKey, uKey);
      this.uKey = uKey;
      el.ubt.classList.toggle('off', uKey === 'off');
      el.ubt.classList.remove('dim');
      el.ubt.lastChild.textContent = uKey === 'mark' ? 'MARKAJ' : uKey === 'high' ? 'YÜKSEK' : 'ARA PAS';
      el.ubt.setAttribute('aria-label', el.ubt.lastChild.textContent);
      el.ubt.querySelector('span').innerHTML = hsIcon(uKey === 'mark' ? 'mark' : 'thru');
    }
    return own;
  },
  hud(dt) {
    const v = this.view;
    if (!v) return;
    const el = this.el, play = v.phase === 'play';
    el.sb.style.visibility = play || v.phase === 'final' ? 'visible' : 'hidden';
    const sc = v.sc || [0, 0];
    if (el.s0.textContent !== String(sc[0])) el.s0.textContent = String(sc[0]);
    if (el.s1.textContent !== String(sc[1])) el.s1.textContent = String(sc[1]);
    el.t0.classList.toggle('me', this.myTeam === 0 && this.meI >= 0);
    el.t1.classList.toggle('me', this.myTeam === 1 && this.meI >= 0);
    if (play) {
      const run = v.sub === 'live' || v.sub === 'ko' || v.sub === 'fk';
      const s = this.boardSeconds ?? matchSeconds(v, this.srvNow()), txt = (v.gg ? '⚡ ' : '') + matchTime(s);
      if (el.clk.textContent !== txt) el.clk.textContent = txt;
      const mode = !v.gg && v.opt.target ? modeName(v.opt.target) : '';
      if (mode && el.clk.dataset.mode !== mode) el.clk.dataset.mode = mode;
      else if (!mode && el.clk.dataset.mode) delete el.clk.dataset.mode;
      el.clk.classList.toggle('gg', !!v.gg);
      el.clk.classList.toggle('urgent', !v.gg && s > 0 && s <= 10);
      if (run && s <= 5 && s > 0 && s !== this.lastBeep && !v.gg) { this.lastBeep = s; this.snd.fx('beep'); }
    }
    const own = this.actionButtons(play), sKey = this.sKey;
    if (this.charge) {
      const p = clamp((performance.now() - this.charge.t0) / 900, 0, 1);
      el.pw.setAttribute('stroke-dasharray', `${(p * this.CIRC).toFixed(1)} ${this.CIRC}`);
      el.pw.classList.toggle('ok', p >= 0.55 && p <= 0.88);
      el.pw.classList.toggle('hot', p > 0.88);
      this.releaseLongShot();
    }
    // pas hedefi göstergesi
    this.passTgt = own && (this.passHold || this.joy || this.keys.size) ?
      (this.me.wind?.target ?? this.pickMate(sKey)) : -1;
    el.joyh.classList.toggle('off', !play || this.meI < 0 || !!this.usedJoy || v.sub === 'goal');
    // pas geliyor
    const pt = performance.now() - this.ptAt < 1600 && play && v.sub === 'live' && !this.stalled && !this.rpOn && !this.iOwn();
    el.ptag.classList.toggle('on', !!pt);
    const takeover = this.canTakeControl();
    if (el.take.hidden === takeover) el.take.hidden = !takeover;
    if (takeover && el.take.disabled !== (this.takeAt != null)) {
      el.take.disabled = this.takeAt != null;
      el.take.lastElementChild.textContent = el.take.disabled ? 'Bekleniyor…' : 'Devral';
    }
    if (play && !takeover && !v.drill && !this.tipShown && this.meI >= 0 && v.sub === 'live') {
      this.tipShown = true; this.chipTip = false;
      this.tip('Depar için tam sürükle · Şutu yeşilde bırak', 3200);
    }
    this.updateChipTip(own && !takeover);
    if (play && v.sub === 'ko' && own && this.koTip !== v.rs) { this.koTip = v.rs; this.tip('Başlama vuruşu sende · Pas ver veya şut çek', 3000); }
    // radar
    const radarOn = play && this.X && this.vw > this.vh && !v.drill && !this.rpOn && !el.wrap.classList.contains('playbreak');
    el.radar.style.display = radarOn ? '' : 'none';
    // Görünür ilk kareyi bekletme. Uzun karede yalnız güncel konumu
    // çiz ve 80 ms aralığından artan süreyi sonraki kareye taşı.
    if (!radarOn) this.radT = null;
    else {
      const elapsed = this.radT == null ? 0.08 : this.radT + dt;
      this.radT = elapsed % 0.08;
      if (elapsed >= 0.08) this.radar();
    }
    // geri sayım (hazır ekranı)
    if (this.cdEl && v.phase === 'ready') {
      const left = Math.max(0, Math.ceil((v.startAt - this.srvNow()) / 1000));
      if (this.cdEl.textContent !== String(left)) this.cdEl.textContent = String(left);
      if (left <= 3 && left > 0 && left !== this.lastBeep) { this.lastBeep = left; this.snd.fx('beep'); }
      if (this.goBtn) this.goBtn.style.display = v.startAt - this.srvNow() > 3800 ? '' : 'none';
    }
  },
  radar() {
    const g = this.rctx, W = 264, H = 168, s = this.cam.side;
    g.clearRect(0, 0, W, H);
    const sx = (W - 20) / (2 * HX), sz = (H - 16) / (2 * HZ);
    const X2 = (x) => W / 2 + x * sx * s, Y2 = (z) => H / 2 + z * sz * s;
    g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 2;
    g.strokeRect(10, 8, W - 20, H - 16);
    g.beginPath(); g.moveTo(W / 2, 8); g.lineTo(W / 2, H - 8); g.stroke();
    g.beginPath(); g.arc(W / 2, H / 2, CC * sx, 0, TAU); g.stroke();
    g.lineWidth = 4;
    for (const k of [-1, 1]) { g.strokeStyle = 'rgba(255,255,255,.9)'; g.beginPath(); g.moveTo(X2(k * HX), Y2(-GW / 2)); g.lineTo(X2(k * HX), Y2(GW / 2)); g.stroke(); }
    this.ents.forEach((e, i) => {
      if (e.rx === undefined) return;
      g.fillStyle = e.kp ? KEEPER[e.team].hex : TEAM[e.team].css;
      const r = i === this.meI ? 7 : 5;
      g.beginPath(); g.arc(X2(e.rx), Y2(e.rz), r, 0, TAU); g.fill();
      if (i === this.meI) { g.strokeStyle = '#ffd23f'; g.lineWidth = 3; g.stroke(); }
      else if (!e.bot) { g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.stroke(); }
    });
    const B = this.ball;
    g.fillStyle = '#fff'; g.strokeStyle = '#111'; g.lineWidth = 1.5;
    g.beginPath(); g.arc(X2(B.x), Y2(B.z), 4, 0, TAU); g.fill(); g.stroke();
  },
  // Top ile kamera arasındaki görüş çizgisi gövdeyi kesiyor mu?
  blocksBall(x, z, dx, dz, len2) {
    const u = (x * dx + z * dz) / len2;
    const y = this.ball.y;
    if (u <= 0 || u >= 1 || y + (this.cam.ey - y) * u > 1.9) return false;
    const ox = x - u * dx, oz = z - u * dz;
    return ox * ox + oz * oz < 0.34 * 0.34;
  },
  ballObscured() {
    const b = this.ball, c = this.cam;
    if (b.y > 2.1) return false;
    const dx = c.ex - b.x, dz = c.ez - b.z;
    const len2 = dx * dx + dz * dz;
    if (len2 < 0.01) return false;
    let near = 0;
    for (const e of this.ents) {
      if (e.rx == null) continue;
      const x = e.rx - b.x, z = e.rz - b.z;
      if (b.y < 1.25 && x * x + z * z < 1.45 * 1.45 && ++near >= 2) return true;
      if (this.blocksBall(x, z, dx, dz, len2)) return true;
    }
    // Hakem topu örtebilir ama yakın markaj yapan oyuncu sayılmaz.
    const ref = this.ref?.a;
    return !!ref && ref.visible !== false && this.blocksBall(ref.x - b.x, ref.z - b.z, dx, dz, len2);
  },
  ballFocus() {
    const el = this.el.focus, b = this.ball;
    const live = this.X && this.view?.phase === 'play' && this.view.sub === 'live' && !this.rpOn;
    const y = Math.max(BR * 1.22, b.y);
    const p = live && this.project(b.x, y, b.z);
    if (p) {
      // İşaret ve etiketler aynı ekran konumunu ve yarıçapı kullanır.
      const m = this.mats.VP;
      const depth = m[3] * b.x + m[7] * y + m[11] * b.z + m[15];
      p[2] = clamp(BR * 1.22 * this.vh / (2 * depth * Math.tan(this.fov / 2)) + 3, 7, 15);
    }
    if (!p || !this.ballObscured()) {
      if (this.focusOn) { el.style.opacity = '0'; this.focusOn = false; }
      return p;
    }
    const size = p[2] * 2;
    el.style.transform = 'translate3d(' + (p[0] - 9) + 'px,' + (p[1] - 9) + 'px,0) scale(' + size / 18 + ')';
    if (!this.focusOn) { this.focusOn = true; el.style.opacity = '0.94'; }
    return p;
  },
  clearBallLabels(L, ball) {
    // Etiketi ve altındaki dayanıklılık çubuğunu hemen kaldır. Top
    // uzaklaşınca konumuna kademeli dön. Yeni DOM ölçümü yapma.
    for (const q of L) {
      const o = q.o;
      let lift = (o.ballLift || 0) * 0.72;
      if (ball && Math.abs(q.x - ball[0]) < (o.lblW || 70) * q.sc / 2 + ball[2] &&
          q.y - 24 + (o.lblDy || 0) < ball[1] + ball[2]) {
        const bottom = q.y + (o.i === this.meI ? 9 : 4);
        lift = Math.max(lift, bottom - (ball[1] - ball[2]));
      }
      o.ballLift = lift < 0.5 ? 0 : lift;
      q.y -= o.ballLift;
    }
  },
  clearPlayerLabels(L, mine, ball) {
    if (!mine || L.length < 2) return;
    // SEN ile ayak arasındaki mesafe kameraya göre değişir. İzdüşümü
    // yalnız bir kez al, genişlik için etiketin kayıtlı ölçüsünü kullan.
    const foot = this.project(mine.o.rx, 0, mine.o.rz);
    for (const q of L) {
      if (q === mine) continue;
      const o = q.o, half = (o.lblW || 110) * q.sc / 2;
      const dx = Math.abs(q.x - mine.x), dy = q.y - mine.y;
      // Sınırda ileri geri geçen bir ad hemen gövdeye dönmesin.
      const margin = o.duelLabel ? 6 : 0;
      const covers = foot && dy >= 0 && q.y + (o.lblDy || 0) <= foot[1] + 24 + margin &&
        q.x + half >= Math.min(mine.x, foot[0]) - 12 - margin &&
        q.x - half <= Math.max(mine.x, foot[0]) + 12 + margin;
      o.duelLabel = !!covers;
      if (!covers && !(dx <= 75 && Math.abs(dy) <= 25)) continue;
      let y = mine.y - 25;
      if (ball && Math.abs(q.x - ball[0]) < half + ball[2] && y - 24 < ball[1] + ball[2]) {
        y = Math.min(y, ball[1] - ball[2] - 4);
      }
      if (y >= 24) q.y = y;
      else {
        // Üst kenarda ikinci satır sığmıyorsa boş tarafta göster.
        const gap = half + (mine.o.lblW || 40) * mine.sc / 2 + 4;
        q.y = Math.max(24, q.y);
        const free = x => x >= half + 2 && x <= this.vw - half - 2 &&
          (!ball || Math.abs(x - ball[0]) > half + ball[2] ||
            q.y + 4 < ball[1] - ball[2] || q.y - 24 > ball[1] + ball[2]);
        const side = mine.x < this.vw / 2 ? gap : -gap;
        if (free(mine.x + side)) q.x = mine.x + side;
        else if (free(mine.x - side)) q.x = mine.x - side;
        else q.op = 0;
      }
      o.lblDy = mine.o.lblDy = 0;
    }
  },
  labels() {
    const ball = this.ballFocus();
    const v = this.view, edge = this.el.edge;
    let showEdge = false;
    if (this.X && this.playing() && !this.rpOn && (v.sub === 'live' || v.sub === 'fk' || v.sub === 'ko')) {
      const p = this.project(this.me.x, 1, this.me.z);
      const w = this.vw, h = this.vh;
      if (p && (p[0] < 12 || p[0] > w - 12 || p[1] < 12 || p[1] > h - 12)) {
        const dx = p[0] - w / 2, dy = p[1] - h / 2;
        const t = Math.min((w / 2 - 38) / Math.abs(dx), (h / 2 - 54) / Math.abs(dy));
        edge.style.transform = `translate(${w / 2 + t * dx}px,${h / 2 + t * dy}px) translate(-50%,-50%)`;
        edge.firstChild.style.transform = `rotate(${Math.atan2(dy, dx)}rad)`;
        showEdge = true;
      }
    }
    edge.style.display = showEdge ? 'flex' : 'none';
    if (!v || v.phase !== 'play' || !this.X || this.rpOn || (this.cam.pk || 0) > 0.3 ||
        this.el.wrap.classList.contains('playbreak')) {
      if (this.lblOn) { this.el.lbls.style.display = 'none'; this.lblOn = false; }
      return;
    }
    if (!this.lblOn) { this.el.lbls.style.display = ''; this.lblOn = true; }
    const L = [], own = this.actSeg ? this.actSeg.own : -1;
    let mine;
    this.ents.forEach((e, i) => {
      if (e.rx === undefined) return;
      const show = e === this.mark || !e.bot || i === own || i === this.meI || ((e.st & 64) && e.team === this.myTeam);
      if (!show) { if (e.lbl) e.lbl.style.display = 'none'; e.duelLabel = false; return; }
      if (!e.lbl) { e.lbl = document.createElement('div'); this.el.lbls.appendChild(e.lbl); }
      const call = (e.st & 64) && e.team === this.myTeam;
      const meL = i === this.meI, st = meL ? this.me.stam : 1;
      const cls = `lbl t${e.team}${meL ? ' me' : ''}${call ? ' call' : ''}${meL && st < 0.3 ? ' lo' : ''}`;
      if (e.lbl.className !== cls) {
        if (e.lbl.classList.contains('call') !== !!call) e.lblW = 0;
        e.lbl.className = cls;
      }
      if (meL && Math.abs((e.lblSt ?? -1) - st) > 0.02) { e.lblSt = st; e.lbl.style.setProperty('--st', st.toFixed(2)); }
      const nm = i === this.meI ? 'SEN' : e === this.mark ? 'MARKAJ' : `${e.num} · ${e.n.replace(/\s*[\u{1F916}\u{1F9E4}]\s*$/u, '')}`;
      if (e.lblN !== nm) { e.lblN = nm; e.lbl.textContent = nm; e.lblW = 0; }
      const p = this.project(e.rx, 2.12, e.rz);
      if (!p) { e.lbl.style.display = 'none'; return; }
      const d = Math.hypot(e.rx - this.cam.ex, e.rz - this.cam.ez);
      L.push({ o: e, x: p[0], y: p[1], op: i === this.meI || call ? 1 : 0.85, sc: clamp(22 / d, 0.75, 1.05) });
      if (meL) mine = L[L.length - 1];
    });
    this.clearBallLabels(L, ball);
    this.clearPlayerLabels(L, mine, ball);
    placeLabels(L, 1);
  },

  /* ---------- paneller ---------- */
  panel() {
    const v = this.view;
    if (!v) return;
    const ctx = this.ctx, o = v.opt || {};
    let key = v.phase, html = '';
    const name = (n) => esc(String(n || '').replace(/\s*[\u{1F916}\u{1F9E4}]\s*$/u, ''));
    if (v.phase === 'loading') html = '<div class="card"><div class="tt">⚽ Saha hazırlanıyor…</div></div>';
    else if (v.phase === 'ready') {
      const T = v.T || [];
      key = `ready|${!!v.canTrain}|${JSON.stringify([o.dur, o.size, o.diff, o.wx, o.target, v.N])}|${JSON.stringify(T)}|${v.me}|${ctx.isHost}`;
      const chip = (k, val, lab) => `<button class="${o[k] === val ? 'on' : ''}" aria-pressed="${o[k] === val}" aria-label="${lab}" data-game-action="opt" data-payload='${JSON.stringify({ k, v: val })}'>${k === 'wx' ? lab.replace(' ', '<span class="wx-word"> ') + '</span>' : lab}</button>`;
      const col = (t) => `<div class="tm t${t}"><b><i></i>${TEAM[t].ns}</b><ul>${T.map((p, i) => [p, i]).filter(([p]) => p[2] === t).map(([p, i]) => `<li class="${p[6] ? 'bot' : ''}${i === v.me ? ' me' : ''}"><em>${p[4]}</em><span>${p[5] ? '🧤 ' : ''}${name(p[1])}${p[6] && !p[5] ? ' 🤖' : ''}</span></li>`).join('')}</ul></div>`;
      const meRow = T[v.me];
      const DIFF = ['Kolay', 'Orta', 'Zor'];
      html = `<div class="card hsr">
        <div class="top"><div class="tt">⚽ Halı Saha</div>${o.target ? `<div class="rule">${o.target === 1 ? 'İlk golü atan kazanır. Süre golsüz biterse altın gol oynanır.' : '3 gole ulaşan ya da süre bitince önde olan kazanır. Eşitlikte altın gol oynanır.'}</div>` : `<div class="sub">${o.dur} dk · ${v.N}'e ${v.N} + kaleciler · botlar ${DIFF[o.diff] || ''}</div>`}<button class="tune" data-hs="controls">⚙ Ayarlar</button></div>
        <div class="grid">
          <div>
            <div class="teams">${col(0)}${col(1)}</div>
            ${meRow && !meRow[6] ? `<button class="swap" data-game-action="team">⇄ Takımımı değiştir</button>` : ''}
          </div>
          <div>
            ${ctx.isHost ? `<div class="opt">
              <div class="r"><span>Süre</span><div class="cs">${(o.durs || [2, 3, 5]).map((d) => chip('dur', d, d + ' dk')).join('')}</div></div>
              <div class="r"><span>Kadro</span><div class="cs">${(o.sizes || [3, 4, 5]).map((d) => chip('size', d, d + '’e ' + d)).join('')}</div></div>
              <div class="r"><span>Botlar</span><div class="cs">${[0, 1, 2].map((d) => chip('diff', d, DIFF[d])).join('')}</div></div>
              <div class="r weather"><span>Hava</span><div class="cs">${[[1, '☀️ Açık'], [2, '🌧️ Yağmur'], [3, '❄️ Kar'], [0, '🎲 Rastgele']].map(([d, l]) => chip('wx', d, l)).join('')}</div></div>
              ${o.target != null ? `<div class="r"><span>Mod</span><div class="cs">${[0, 1, 3].map(d => chip('target', d, modeName(d))).join('')}</div></div>` : ''}
            </div>` : `<p><b>${modeName(o.target)} · ${o.dur} dk</b><br>Maç ayarlarını oda sahibi belirler.</p>`}
          </div>
        </div>
        <div class="hs-foot"><div class="cd"><span>Maç başlıyor</span><b data-cd></b></div>
        ${ctx.isHost && v.canTrain ? '<button class="train" data-train="pass">Antrenman</button>' : ''}
        ${ctx.isHost ? '<button class="kb btn" data-game-action="go">Hemen başla ▶</button>' : ''}</div>
      </div>`;
    } else if (v.phase === 'play') key = 'play';
    else if (v.phase === 'final') {
      const rs = v.results || [], sc = v.sc || [0, 0];
      key = `final|${JSON.stringify(sc)}|${rs.length}|${ctx.isHost}|${v.me}`;
      const title = v.win < 0 ? '🤝 Berabere!' : `🏆 ${TEAM[v.win].ns} kazandı!`;
      const gl = (v.goals || []).map((g) => `<li class="t${g.t}">⚽ ${g.gg ? 'Altın gol · ' : `${g.m + 1}. dk · `}${g.i >= 0 && rs[g.i] ? name(rs[g.i].nickname) : ''}${g.own ? ' (kendi kalesine)' : ''}${g.a >= 0 && rs[g.a] ? ` <span style="opacity:.6">· ${name(rs[g.a].nickname)}</span>` : ''}</li>`).join('');
      const rows = rs.map((r, i) => [r, i]).filter(([r]) => !r.kp || r.sv).sort((a, b) => (b[0].g * 3 + b[0].a * 2) - (a[0].g * 3 + a[0].a * 2) || a[0].team - b[0].team);
      const meId = this.ents[this.meI] ? this.ents[this.meI].id : null;
      // FIFA usulü takım karşılaştırması
      const S = v.stats;
      let stx = '';
      if (S) {
        const pct = (a, b) => (b > 0 ? Math.round((a / b) * 100) : 0), P = (x) => x + '%';
        const R = [['Topa sahip olma', S.poss[0], S.poss[1], P], ['Şut', S.sh[0], S.sh[1]], ['İsabetli şut', S.ot[0], S.ot[1]], ['Pas isabeti', pct(S.pc[0], S.pa[0]), pct(S.pc[1], S.pa[1]), P], ['Top kapma', S.tk[0], S.tk[1]], ['Faul', S.fo[0], S.fo[1]], ['Sarı kart', S.yc[0], S.yc[1]], ['Kurtarış', S.sv[0], S.sv[1]]];
        stx = `<div class="stx"><div class="sh"><span class="t0">${TEAM[0].ns}</span><span>MAÇ İSTATİSTİKLERİ</span><span class="t1">${TEAM[1].ns}</span></div>${R.map(([l, a, b, f]) => { const t = a + b, w0 = t > 0 ? (a / t) * 100 : 50; return `<div class="sr"><b>${f ? f(a) : a}</b><span>${l}</span><b class="r">${f ? f(b) : b}</b><div class="bar"><i class="t0" style="width:${w0.toFixed(1)}%"></i><i class="t1" style="width:${(100 - w0).toFixed(1)}%"></i></div></div>`; }).join('')}</div>`;
      }
      html = `<div class="card hsr fin">
        <div class="fin-head"><div class="tt">${title}</div>
        <div class="score"><i class="t0">${TEAM[0].ns}</i>${sc[0]} – ${sc[1]}<i class="t1">${TEAM[1].ns}</i></div></div>
        <div class="fin-body">
        ${o.target ? `<div class="hint">${modeName(o.target)} · ${sc.includes(o.target) ? 'Hedefe ulaşıldı' : o.dur + ' dk'}</div>` : ''}
        <div class="fin-summary"><div>
        ${gl ? `<ul class="gls">${gl}</ul>` : '<div class="hint">Gol çıkmadı</div>'}
        ${v.mvp ? `<div class="best">⭐ Maçın yıldızı: <b>${name(v.mvp.n)}</b>${v.mvp.rt ? ` · puan <b>${v.mvp.rt.toFixed(1)}</b>` : ''} · ${v.mvp.g} gol, ${v.mvp.a} asist</div>` : ''}
          <button type="button" class="perf-open" data-hs="performance">Akıcılık ölçümü</button>
        </div>${stx}</div>
        <table class="st"><tr><th style="text-align:left">Oyuncu</th><th>Puan</th><th>Gol</th><th>Asist</th><th>Şut</th><th>Pas</th><th>Top kapma</th><th>Kurtarış</th></tr>
        ${rows.map(([r]) => `<tr class="t${r.team}${r.id === meId ? ' me' : ''}"><td class="n">${r.num ? `<b style="opacity:.6">${r.num}</b> ` : ''}${name(r.nickname)}${r.bot ? ' 🤖' : ''}${r.yc ? ' <i class="yc"></i>' : ''}</td><td>${r.rt != null ? `<span class="rt${r.rt >= 8 ? ' hi' : r.rt < 6 ? ' lo' : ''}">${r.rt.toFixed(1)}</span>` : ''}</td><td>${r.g}</td><td>${r.a}</td><td>${r.sh}</td><td>${r.pa ? `${r.pc}/${r.pa}` : ''}</td><td>${r.tk}</td><td>${r.sv || ''}</td></tr>`).join('')}</table>
        </div>
        <div class="hs-foot">${ctx.isHost ? '<button class="kb btn" data-game-action="restart">Tekrar oyna 🔁</button><button class="kb alt btn" data-act="exit-game">← Oyunlara dön</button>' : `<p class="hint">Yeni maçı ${esc(ctx.hostName)} başlatacak.</p>`}</div>
      </div>`;
    }
    if (key !== this.panelKey) {
      this.panelKey = key;
      const p = this.el.panel;
      const sc = p.querySelector('.grid')?.scrollTop || 0;
      if (this.el.settings.open && v.phase !== 'ready') this.el.settings.close();
      p.innerHTML = html;
      // Hazırlık panelinin arkasında kalan çıkış düğmesini başlığa taşı.
      const ready = v.phase === 'ready';
      this.el.hud.style.visibility = v.phase === 'play' ? '' : 'hidden';
      (ready ? p.querySelector('.top') : this.el.hud.querySelector('.r1')).append(this.el.ex);
      p.classList.toggle('on', !!html);
      p.classList.toggle('hs-results', v.phase === 'final');
      if (v.phase === 'final') this.emo?.toggle(false);
      if (p.querySelector('.grid')) p.querySelector('.grid').scrollTop = sc;
      this.cdEl = p.querySelector('[data-cd]');
      this.goBtn = p.querySelector('[data-game-action="go"]');
    }
  },

  /* ---------- ana döngü ---------- */
  frame(now) {
    if (this.dead) return;
    this.raf = requestAnimationFrame(this.frameB);
    // Bazı tarayıcılar gizli sekmeye de kare verir. Sunucudan gelen
    // durumlar alınır, yerel hareket ve çizim yalnız görünürken ilerler.
    if (document.hidden) { this.lastT = now; return; }
    const afterProbe = this.lastProbe === this.lastT, afterIntro = this.lastIntro === this.lastT;
    let dt = (now - this.lastT) / 1000;
    this.lastT = now;
    if (!(dt > 0)) dt = 0.016;
    const raw = dt;
    dt = Math.min(dt, 0.05);
    try {
      if (!this.sizeObserver || this.sizeDirty) {
        const w = this.el.wrap.clientWidth, h = this.el.wrap.clientHeight;
        // Kapsayıcı pencerenin resize olayından önce dönebilir. Eski
        // yönü yeni sahada yürütmeden ve sunucuya göndermeden önce denetle.
        if (w !== this.vw || h !== this.vh) this.syncInputSize?.();
        this.vw = w;
        this.vh = h;
        this.sizeDirty = false;
      }
      this.checkLink(performance.now());
      if (this.lost) return;
      if (this.stalled) {
        // Boyut değişince eski kareyi esnetme. Son pozu yeni kamerayla
        // bir kez çiz, hareketi ve maç ölçümlerini paket gelene dek durdur.
        if (!window.__hsNoDraw && this.lastDraw && this.vw > 0 && this.vh > 0 &&
            (this.drawWidth !== this.vw || this.drawHeight !== this.vh)) {
          this.stepCam(0);
          this.draw();
          this.labels();
          this.drawWidth = this.vw; this.drawHeight = this.vh;
        }
        return;
      }
      this.time += dt;
      // Efektlerin 50 ms sınırı düşük FPS'de futbolcuyu yavaşlatmasın.
      // Sekmeden veya bağlantı kesintisinden dönüşte eski girdiyi biriktirme.
      const motionDt = this.resetMotionClock || raw > 0.25
        ? Math.min(raw, 1 / 60) : Math.min(raw, 0.125);
      this.resetMotionClock = false;
      this.stepPred();
      this.stepMe(motionDt);
      this.stepContact(motionDt);
      this.stepCam(motionDt);
      this.stepAvs(motionDt);
      this.stepRef(motionDt);
      this.stepFx(dt);
      // Fizik uzun kareleri sınırlar, bağlantı gerçek geçen süreyi kullanır.
      // Donma sonrasında birikmiş hamleler yerine yalnız son konumu yolla.
      this.net(raw);
      this.stepFans(dt);
      this.stepRain(dt);
      this.crowdMood(dt);
      this.recFrame();
      const rpOn = this.stepReplay();
      if (rpOn !== this.rpOn) { this.rpOn = rpOn; this.el.wrap.classList.toggle('rpl', rpOn); }
      // Lobi ve sonuç panelinin ardındaki sahne için tam maç hızında çizim gerekmez.
      const automatic = this.X && !this.lost && window.__qKilit == null && !document.hidden && !this.el.settings.open;
      // Görünür pano, üst saat ve son beş saniye sesi aynı zaman örneğini kullanır.
      this.boardSeconds = null;
      // Kontroller açıkken maç ve ağ işlemeye devam eder. Örtülü
      // sahayı lobi hızında, dönüşte ve boyut değişiminde hemen çiz.
      const covered = this.view?.phase === 'play' && this.el.settings?.open;
      let pauseRecovery = false;
      if (automatic && this.view?.phase === 'ready' && this.q?.lv < 6) {
        this.pitchDensity.countdown(this.view.startAt, this.srvNow());
      }
      const probe = automatic && this.pitchDensity.opening && (this.view?.phase === 'ready' || this.view?.sub === 'intro');
      // İlk 3B çizim sürücüde bekleyebilir. En düşük kademede güncel lobi
      // görüntüsünün üstüne kadroları bir kare önce boya. Maç saati ilerler.
      const lineupOnly = this.lineupPending && automatic && this.q?.lv === 6 && this.view?.sub === 'intro' &&
        this.lastDraw && now - this.lastDraw < 180 && this.drawWidth === this.vw && this.drawHeight === this.vh;
      this.lineupPending = false;
      if (!lineupOnly && !window.__hsNoDraw && (probe || (this.view?.phase === 'play' && !covered) || !this.lastDraw || now - this.lastDraw >= 100 ||
          this.drawWidth !== this.vw || this.drawHeight !== this.vh)) {
        if (probe) this.lastProbe = now;
        const sameSize = this.drawWidth === this.vw && this.drawHeight === this.vh;
        // Antrenman tanıtımı atlayıp doğrudan sahayı açar. İlk dokunuşun
        // tam çözünürlükteki yükleme sırasında kesilmemesi için orada da ölç.
        const training = this.view?.phase === 'play' && !!this.view.drill;
        const intro = automatic && this.q?.lv < 6 && (this.view?.sub === 'intro' || training);
        const continuous = sameSize && afterIntro;
        const slowIntro = this.pitchDensity.checkIntro(raw * 1000, intro, continuous) ||
          this.pitchDensity.introSlow(raw * 1000, intro && continuous && !this.pitchDensity.previewIntro);
        this.lastIntro = intro ? now : null;
        if (slowIntro || (probe && !intro && this.q && this.pitchDensity.probe(raw * 1000, afterProbe && sameSize))) {
          this.pitchDensity.lowerResolution(this, now);
        }
        this.draw();
        const v = this.view;
        const match = v?.phase === 'play' && !v.drill &&
          !document.hidden && !this.lost && !this.el.settings.open;
        const active = match && !rpOn && v.sub === 'live';
        const lowest = this.q?.lv === 6 && window.__qKilit == null;
        // Aynı antrenmanda ardışık karelerle çözünürlüğü toparla. Sonuç
        // kartını, yeniden başlatmayı ve antrenmanı maç sayacından ayrı tut.
        const drillRun = training && automatic && sameSize && !this.stalled &&
          !v.drill.result && v.sub === 'live' ? v.rs : null;
        const sample = training ? drillRun != null && drillRun === this.lastDrillRun : active && sameSize && this.perf.last != null;
        pauseRecovery = lowest && !sample;
        this.lastDrillRun = drillRun;
        this.pitchDensity.step(raw * 1000, sample, lowest, active ? this.cam?.lx : null);
        // Dördüncü kademede çözünürlük kararını autoRes versin.
        // Beşinci kademeyi atlayarak doğrudan en alta inme.
        if (this.pitchDensity.sampleField(raw * 1000, automatic && sample && this.measureField,
          this.X?.directPitch === true, this.q?.lv === 4 ? this.cam?.lx : null) && this.q?.lv === 5) {
          this.pitchDensity.lowerResolution(this, now);
        }
        this.pitchDensity.goalSample(raw * 1000, lowest && match && v.sub === 'goal');
        this.perf.sample(now, active, this.cam?.lx);
        this.lastDraw = now; this.drawWidth = this.vw; this.drawHeight = this.vh;
      } else if (!window.__hsNoDraw && this.view?.phase === 'ready') this.prepareRoster();
      // Balon çizimi ekran boyutunu okur. Etiketleri oynatmadan önce,
      // yalnızca görünür veya süresi dolmak üzere olan tepki varsa çalıştır.
      if (this.emo.live?.length) this.emo.frame((pid) => this.emoAnchor(pid), (pid) => this.emoName(pid));
      if (!covered || this.lastDraw === now) this.labels();
      this.hud(raw);
      // Uzun bir duraklama sekme değişimi olabilir. Sürekli 250 ms'yi aşan
      // çizimler ise kalite ayarından tümüyle kaçmasın.
      this.slowFrames = !document.hidden && raw > 0.25 && raw < 1.5 ? (this.slowFrames || 0) + 1 : 0;
      // Son kademede yalnız ardışık oyun kareleri yükseltmeye kanıt olsun.
      // Santra, tekrar veya kesinti önceki düşüşün maliyetiyle kıyaslanamaz.
      if (pauseRecovery || (covered && this.q)) {
        this.fastFor = this.slowFor = this.frameAvg = 0;
        this.q.act = 0;
      } else if (!this.q || this.view?.phase === 'play' || window.__qKilit != null) {
        if ((this.pitchDensity?.limited && this.q?.lv === 6) || this.pitchDensity?.lightField) this.fastFor = 0;
        autoRes(this, this.slowFrames >= 3 ? 0.24 : raw);
      }
    } catch (e) {
      if (!this.errLogged) { this.errLogged = true; console.error('[halisaha]', e); }
    }
  },
  restore() {
    try {
      // Eski WebGL nesneleri kullanılamaz. İlk çizimde yalnızca önceki
      // tek örnekli saha seçimini koru ve tamponu yeni bağlamda oluştur.
      const resumeSurface = !!(this.X?.surface?.fb || this.X?.resumeSurface);
      this.X = makeGL(this.el.cv);
      this.X.resumeSurface = resumeSurface;
      this.res = new Res(this.X, this.brand);
      this.lost = false;
      this.W = null; this.sh = null;
      this.fans = null; this.ref = null;
      this.ents.forEach((e) => { e.mm = null; });
      this.initGL();
      this.syncInterruption();
    } catch (e) {
      this.lost = true;
      this.syncInterruption();
      this.el.linkText.textContent = 'Saha açılamadı. Oyuna yeniden gir.';
      console.warn('[halisaha] geri yükleme', e);
    }
  },
  dispose() {
    if (this.dead) return;
    this.dead = true;
    // Geri yükleme olayı maçtan çıkıldıktan sonra da gelebilir.
    this.el.cv.removeEventListener('webglcontextlost', this.onLost);
    this.el.cv.removeEventListener('webglcontextrestored', this.onRestore);
    try { this.emo && this.emo.dispose(); } catch { /* yok say */ }
    cancelAnimationFrame(this.raf);
    if (this.buttonFrame != null) cancelAnimationFrame(this.buttonFrame);
    this.snd.stopAll();
    window.removeEventListener('keydown', this.onKey);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    window.removeEventListener('online', this.onRetry);
    document.removeEventListener('visibilitychange', this.onVisibility);
    window.removeEventListener('pagehide', this.onBlur);
    window.removeEventListener('resize', this.onResize);
    this.sizeObserver?.disconnect();
    clearTimeout(this.tipT);
    clearTimeout(this.msgT);
    clearTimeout(this.gmT);
    clearTimeout(this.tkT);
    try {
      if (this.X && !this.X.gl.isContextLost()) {
        this.freeWorld();
        this.ents.forEach((e) => this.freeEnt(e));
        if (this.sh) [this.sh.upper, this.sh.fore, this.sh.lids, ...this.sh.all()].forEach((mm) => freeMesh(this.X, mm));
        freeMesh(this.X, this.ballM);
        freeMesh(this.X, this.ballMS);
        if (this.ballM?.ib) this.X.gl.deleteBuffer(this.ballM.ib);
        Object.values(this.tex || {}).forEach((t) => t && this.X.gl.deleteTexture(t));
        if (this.X.weatherMesh) {
          this.X.gl.deleteBuffer(this.X.weatherMesh.b);
          this.X.gl.deleteBuffer(this.X.weatherMesh.ib);
        }
        if (this.X.contacts?.ib) this.X.gl.deleteBuffer(this.X.contacts.ib);
        this.X.surface?.release();
        this.res?.dispose();
        this.X.gl.getExtension('WEBGL_lose_context')?.loseContext();
      }
    } catch { /* yok say */ }
    if (this.el.settings.open) this.el.settings.close();
    this.el.wrap.remove();
    document.documentElement.style.overflow = this.prevOverflow || '';
  },
});
const ONE_M = M.set(new Float32Array(16), 0, 0, 0);
const norm3c = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };

let G = null;
export function render(root, ctx) {
  try {
    if (!G || G.dead) G = new Game(ctx);
    G.update(root, ctx);
  } catch (e) {
    console.error('[halisaha]', e);
    if (root) root.innerHTML = '<p class="py-16 text-center">Oyun açılırken bir sorun oldu. Sayfayı yenile.</p>';
  }
}
export function destroy() {
  if (G) { G.dispose(); G = null; }
}
// Test ve hata ayıklama için (oyunda kullanılmaz)
export const _dbg = () => ({ G, HS, Ath, Q, athCanvas, athGeo });
