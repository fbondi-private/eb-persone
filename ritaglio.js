// EB_HR · ritaglio automatico delle ricevute fotografate.
// Trova i quattro angoli del foglio nella foto e lo raddrizza, anche se la foto
// è storta o presa di sbieco. Tutto nel browser e senza librerie: la foto non
// esce dal telefono o dal computer prima del caricamento.
//
// Come trova il foglio. La foto si rimpicciolisce (lato lungo 480 punti) e per
// ogni punto si calcola quanto «sembra carta»: chiaro e poco colorato. Poi si
// cercano due tipi di zone:
//  - zone di carta: i punti sopra una soglia (metodo di Otsu, a due livelli);
//  - zone chiuse da bordi netti (serve quando la carta è su un fondo chiaro).
// Di ogni zona grande si prende il contorno esterno e lo si riduce a quattro
// lati. Un quadrilatero vale solo se ognuno dei suoi lati sta su un bordo vero
// (luce diversa tra dentro e fuori, sempre nello stesso verso) oppure sul bordo
// della foto (ricevuta tagliata dall'inquadratura). Vince il più grande. Se
// nessuno convince, o se il foglio riempie già quasi tutta la foto, non si
// ritaglia e la foto resta intera.
//
// Nel browser: window.Ritaglio.trova(immagine) e window.Ritaglio.raddrizza(...).
// In Node (per le prove in strumenti/): require('../web/ritaglio.js').
(function (radice) {
  'use strict';

  const LATO = 480;          // lato lungo dell'immagine su cui si cercano i bordi
  const DISTANZA = 4;        // dentro/fuori dal lato, in punti dell'immagine piccola
  const SALTO = 10;          // differenza minima di luce per dire che lì c'è un bordo
  const BUONI = 0.5;         // quota minima del lato che deve stare su un bordo

  // ------------------------------------------------------------ immagine
  // quanto un punto «sembra carta»: chiaro e poco colorato (0-255)
  function carta(img) {
    const { w, h, data } = img;
    const s = new Float32Array(w * h);
    for (let i = 0, j = 0; i < s.length; i++, j += 4) {
      const r = data[j], g = data[j + 1], b = data[j + 2];
      const mx = r > g ? (r > b ? r : b) : (g > b ? g : b);
      const mn = r < g ? (r < b ? r : b) : (g < b ? g : b);
      const v = 0.299 * r + 0.587 * g + 0.114 * b - 0.6 * (mx - mn);
      s[i] = v < 0 ? 0 : v;
    }
    return s;
  }

  // sfocatura a scatola, prima per righe e poi per colonne
  function sfoca(a, w, h, r) {
    const t = new Float32Array(a.length), o = new Float32Array(a.length);
    const n = 2 * r + 1;
    for (let y = 0; y < h; y++) {
      const b = y * w;
      let s = 0;
      for (let x = -r; x <= r; x++) s += a[b + (x < 0 ? 0 : x >= w ? w - 1 : x)];
      for (let x = 0; x < w; x++) {
        t[b + x] = s / n;
        const e = x + r + 1, u = x - r;
        s += a[b + (e >= w ? w - 1 : e)] - a[b + (u < 0 ? 0 : u)];
      }
    }
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let y = -r; y <= r; y++) s += t[(y < 0 ? 0 : y >= h ? h - 1 : y) * w + x];
      for (let y = 0; y < h; y++) {
        o[y * w + x] = s / n;
        const e = y + r + 1, u = y - r;
        s += t[(e >= h ? h - 1 : e) * w + x] - t[(u < 0 ? 0 : u) * w + x];
      }
    }
    return o;
  }

  // soglia di Otsu sui valori da «sopra» in su (null se i valori sono troppo pochi)
  function otsu(v, sopra) {
    const ist = new Float64Array(256);
    let n = 0, tot = 0;
    for (let i = 0; i < v.length; i++) {
      const x = v[i];
      if (x < sopra) continue;
      const k = x > 255 ? 255 : x | 0;
      ist[k]++; n++; tot += k;
    }
    if (n < 100) return null;
    let wB = 0, sB = 0, meglio = -1, soglia = null;
    for (let t = 0; t < 255; t++) {
      wB += ist[t];
      if (!wB) continue;
      const wF = n - wB;
      if (!wF) break;
      sB += t * ist[t];
      const d = sB / wB - (tot - sB) / wF;
      const tra = wB * wF * d * d;
      if (tra > meglio) { meglio = tra; soglia = t; }
    }
    return soglia;
  }

  function sopraSoglia(v, t) {
    const m = new Uint8Array(v.length);
    for (let i = 0; i < v.length; i++) m[i] = v[i] > t ? 1 : 0;
    return m;
  }

  // dilatazione o erosione con un quadrato di lato 2r+1. Per l'erosione, fuori
  // dalla foto conta come pieno: un foglio tagliato dall'inquadratura non si
  // consuma dal bordo della foto.
  function morfo(m, w, h, r, dilata) {
    const t = new Uint8Array(m.length), o = new Uint8Array(m.length);
    const pieno = 2 * r + 1, fuori = dilata ? 0 : 1;
    for (let y = 0; y < h; y++) {
      const b = y * w;
      let s = 0;
      for (let x = -r; x <= r; x++) s += x < 0 || x >= w ? fuori : m[b + x];
      for (let x = 0; x < w; x++) {
        t[b + x] = dilata ? (s > 0 ? 1 : 0) : (s === pieno ? 1 : 0);
        const e = x + r + 1, u = x - r;
        s += (e >= w ? fuori : m[b + e]) - (u < 0 ? fuori : m[b + u]);
      }
    }
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let y = -r; y <= r; y++) s += y < 0 || y >= h ? fuori : t[y * w + x];
      for (let y = 0; y < h; y++) {
        o[y * w + x] = dilata ? (s > 0 ? 1 : 0) : (s === pieno ? 1 : 0);
        const e = y + r + 1, u = y - r;
        s += (e >= h ? fuori : t[e * w + x]) - (u < 0 ? fuori : t[u * w + x]);
      }
    }
    return o;
  }
  const chiudi = (m, w, h, r) => morfo(morfo(m, w, h, r, true), w, h, r, false);
  const apri = (m, w, h, r) => morfo(morfo(m, w, h, r, false), w, h, r, true);

  // pendenza della luce (Sobel), in livelli per punto
  function pendenza(s, w, h) {
    const g = new Float32Array(w * h);
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        const gx = s[i - w + 1] + 2 * s[i + 1] + s[i + w + 1] - s[i - w - 1] - 2 * s[i - 1] - s[i + w - 1];
        const gy = s[i + w - 1] + 2 * s[i + w] + s[i + w + 1] - s[i - w - 1] - 2 * s[i - w] - s[i - w + 1];
        g[i] = Math.sqrt(gx * gx + gy * gy) / 8;
      }
    }
    return g;
  }

  // i punti racchiusi da bordi: tutto ciò che non si raggiunge dal bordo della
  // foto senza attraversare un bordo (i bordi stessi compresi; le linee sottili
  // si tolgono dopo, con l'apertura)
  function racchiusi(g, w, h, soglia) {
    const bordo = morfo(sopraSoglia(g, soglia), w, h, 1, true);
    const fuori = new Uint8Array(w * h);
    const pila = new Int32Array(w * h);
    let sp = 0;
    const semina = i => { if (!bordo[i] && !fuori[i]) { fuori[i] = 1; pila[sp++] = i; } };
    for (let x = 0; x < w; x++) { semina(x); semina((h - 1) * w + x); }
    for (let y = 0; y < h; y++) { semina(y * w); semina(y * w + w - 1); }
    while (sp) {
      const p = pila[--sp], x = p % w;
      if (x > 0) semina(p - 1);
      if (x < w - 1) semina(p + 1);
      if (p >= w) semina(p - w);
      if (p < w * (h - 1)) semina(p + w);
    }
    for (let i = 0; i < fuori.length; i++) fuori[i] = fuori[i] ? 0 : 1;
    return fuori;
  }

  // zone collegate (4 vicini): etichette e aree
  function zone(m, w, h) {
    const lab = new Int32Array(m.length);
    const pila = new Int32Array(m.length);
    const aree = [0];
    let id = 0;
    for (let i = 0; i < m.length; i++) {
      if (!m[i] || lab[i]) continue;
      id++;
      let sp = 0, area = 0;
      pila[sp++] = i; lab[i] = id;
      while (sp) {
        const p = pila[--sp], x = p % w;
        area++;
        if (x > 0 && m[p - 1] && !lab[p - 1]) { lab[p - 1] = id; pila[sp++] = p - 1; }
        if (x < w - 1 && m[p + 1] && !lab[p + 1]) { lab[p + 1] = id; pila[sp++] = p + 1; }
        if (p >= w && m[p - w] && !lab[p - w]) { lab[p - w] = id; pila[sp++] = p - w; }
        if (p < w * (h - 1) && m[p + w] && !lab[p + w]) { lab[p + w] = id; pila[sp++] = p + w; }
      }
      aree.push(area);
    }
    return { lab, aree };
  }

  // per ogni zona scelta, i punti estremi di ogni riga (bastano per il contorno esterno)
  function estremi(lab, w, h, ids, nZone) {
    const quale = new Int32Array(nZone + 1).fill(-1);
    ids.forEach((id, k) => { quale[id] = k; });
    const sx = ids.map(() => new Int32Array(h).fill(w)), dx = ids.map(() => new Int32Array(h).fill(-1));
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const k = quale[lab[y * w + x]];
        if (k < 0) continue;
        if (x < sx[k][y]) sx[k][y] = x;
        if (x > dx[k][y]) dx[k][y] = x;
      }
    }
    return ids.map((_, k) => {
      const p = [];
      for (let y = 0; y < h; y++) {
        if (dx[k][y] < 0) continue;
        p.push([sx[k][y], y], [sx[k][y], y + 1], [dx[k][y] + 1, y], [dx[k][y] + 1, y + 1]);
      }
      return p;
    });
  }

  // ------------------------------------------------------------- geometria
  const vett = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);

  // contorno convesso (catena monotona di Andrew)
  function involucro(p) {
    p = p.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    if (p.length < 3) return p;
    const giu = [], su = [];
    for (const q of p) {
      while (giu.length >= 2 && vett(giu[giu.length - 2], giu[giu.length - 1], q) <= 0) giu.pop();
      giu.push(q);
    }
    for (let i = p.length - 1; i >= 0; i--) {
      const q = p[i];
      while (su.length >= 2 && vett(su[su.length - 2], su[su.length - 1], q) <= 0) su.pop();
      su.push(q);
    }
    giu.pop(); su.pop();
    return giu.concat(su);
  }

  // dove si incontrano la retta per a,b e quella per c,d
  function incrocio(a, b, c, d) {
    const rx = b[0] - a[0], ry = b[1] - a[1], sx = d[0] - c[0], sy = d[1] - c[1];
    const den = rx * sy - ry * sx;
    if (Math.abs(den) < 1e-9) return null;
    const t = ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / den;
    return [a[0] + t * rx, a[1] + t * ry];
  }

  // riduce un poligono convesso a quattro lati che lo contengono: ogni volta un
  // lato sparisce, e i due vicini si allungano fino a incontrarsi, scegliendo il
  // lato che aggiunge meno area
  function aQuattro(p) {
    p = p.slice();
    while (p.length > 4) {
      const n = p.length;
      let scelto = -1, minima = Infinity, punto = null;
      for (let i = 0; i < n; i++) {
        const a = p[(i - 1 + n) % n], b = p[i], c = p[(i + 1) % n], d = p[(i + 2) % n];
        const x = incrocio(a, b, c, d);
        if (!x) continue;
        // il punto nuovo deve stare oltre b (verso a→b) e prima di c (verso c→d)
        if ((x[0] - b[0]) * (b[0] - a[0]) + (x[1] - b[1]) * (b[1] - a[1]) < -1e-6) continue;
        if ((x[0] - c[0]) * (d[0] - c[0]) + (x[1] - c[1]) * (d[1] - c[1]) > 1e-6) continue;
        const area = Math.abs(vett(b, x, c)) / 2;
        if (area < minima) { minima = area; scelto = i; punto = x; }
      }
      if (scelto < 0) return null;
      if (scelto === n - 1) { p[n - 1] = punto; p.splice(0, 1); }
      else p.splice(scelto, 2, punto);
    }
    return p.length === 4 ? p : null;
  }

  // in ordine: in alto a sinistra, in alto a destra, in basso a destra, in basso a
  // sinistra. Il primo lato è quello più vicino all'orizzontale, così la ricevuta
  // esce girata come nella foto.
  function ordina(q) {
    const cx = (q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4, cy = (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4;
    const s = q.slice().sort((a, b) => Math.atan2(a[1] - cy, a[0] - cx) - Math.atan2(b[1] - cy, b[0] - cx));
    let primo = 0, meglio = -Infinity;
    for (let k = 0; k < 4; k++) {
      const a = s[k], b = s[(k + 1) % 4];
      const v = (b[0] - a[0]) / (dist(a, b) || 1);
      if (v > meglio) { meglio = v; primo = k; }
    }
    return [0, 1, 2, 3].map(k => s[(primo + k) % 4]);
  }

  function area(q) {
    let a = 0;
    for (let i = 0; i < q.length; i++) {
      const p = q[i], r = q[(i + 1) % q.length];
      a += p[0] * r[1] - r[0] * p[1];
    }
    return Math.abs(a) / 2;
  }

  // un quadrilatero ragionevole: convesso, angoli tra 35° e 145°, lati non minuscoli
  function forma(q, w, h) {
    const corto = 0.04 * Math.max(w, h);
    let segno = 0;
    for (let i = 0; i < 4; i++) {
      const a = q[i], b = q[(i + 1) % 4], c = q[(i + 2) % 4];
      const v = vett(a, b, c);
      if (!v) return false;
      if (!segno) segno = Math.sign(v);
      else if (Math.sign(v) !== segno) return false;
      if (dist(a, b) < corto) return false;
      const ux = a[0] - b[0], uy = a[1] - b[1], vx = c[0] - b[0], vy = c[1] - b[1];
      const cos = (ux * vx + uy * vy) / (Math.hypot(ux, uy) * Math.hypot(vx, vy));
      const gradi = Math.acos(Math.max(-1, Math.min(1, cos))) * 180 / Math.PI;
      if (gradi < 35 || gradi > 145) return false;
    }
    return true;
  }

  // per ogni lato: null se sta sul bordo della foto, altrimenti la quota di punti
  // con un bordo vero (luce diversa tra dentro e fuori, nel verso prevalente)
  function sostegno(q, s, w, h) {
    const cx = (q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4, cy = (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4;
    const vicino = 3;
    return q.map((a, i) => {
      const b = q[(i + 1) % 4];
      const suBordo = (a[0] < vicino && b[0] < vicino) || (a[0] > w - vicino && b[0] > w - vicino)
        || (a[1] < vicino && b[1] < vicino) || (a[1] > h - vicino && b[1] > h - vicino);
      if (suBordo) return null;
      const lx = b[0] - a[0], ly = b[1] - a[1], len = Math.hypot(lx, ly);
      let nx = ly / len, ny = -lx / len;
      if (((a[0] + b[0]) / 2 - cx) * nx + ((a[1] + b[1]) / 2 - cy) * ny < 0) { nx = -nx; ny = -ny; }
      const diff = [];
      const n = Math.max(12, Math.round(len / 2));
      for (let k = 0; k <= n; k++) {
        const t = 0.08 + 0.84 * k / n;
        const px = a[0] + t * lx, py = a[1] + t * ly;
        const ix = Math.round(px - nx * DISTANZA), iy = Math.round(py - ny * DISTANZA);
        const ox = Math.round(px + nx * DISTANZA), oy = Math.round(py + ny * DISTANZA);
        if (ix < 0 || iy < 0 || ix >= w || iy >= h || ox < 0 || oy < 0 || ox >= w || oy >= h) continue;
        diff.push(s[iy * w + ix] - s[oy * w + ox]);
      }
      if (diff.length < 6) return null;   // lato quasi tutto fuori dalla foto
      const ord = diff.slice().sort((x, y) => x - y);
      const segno = ord[ord.length >> 1] >= 0 ? 1 : -1;
      let buoni = 0;
      for (const d of diff) if (d * segno >= SALTO) buoni++;
      return buoni / diff.length;
    });
  }

  // valore di s in un punto qualsiasi (interpolato tra i quattro vicini)
  function campiona(s, w, h, x, y) {
    if (x < 0) x = 0; else if (x > w - 1) x = w - 1;
    if (y < 0) y = 0; else if (y > h - 1) y = h - 1;
    const x0 = x | 0, y0 = y | 0, x1 = x0 < w - 1 ? x0 + 1 : x0, y1 = y0 < h - 1 ? y0 + 1 : y0;
    const fx = x - x0, fy = y - y0;
    return (s[y0 * w + x0] * (1 - fx) + s[y0 * w + x1] * fx) * (1 - fy)
      + (s[y1 * w + x0] * (1 - fx) + s[y1 * w + x1] * fx) * fy;
  }

  // la retta che passa meglio per dei punti (componente principale)
  function retta(p) {
    let mx = 0, my = 0;
    for (const [x, y] of p) { mx += x; my += y; }
    mx /= p.length; my /= p.length;
    let sxx = 0, sxy = 0, syy = 0;
    for (const [x, y] of p) { sxx += (x - mx) * (x - mx); sxy += (x - mx) * (y - my); syy += (y - my) * (y - my); }
    const t = 0.5 * Math.atan2(2 * sxy, sxx - syy);
    return { p: [mx, my], d: [Math.cos(t), Math.sin(t)] };
  }
  const scarto = (r, [x, y]) => Math.abs((x - r.p[0]) * r.d[1] - (y - r.p[1]) * r.d[0]);

  // Ogni lato si sposta sul bordo vero più vicino. Lungo la perpendicolare, entro
  // CERCA punti, si cerca dove la luce cambia di più (nello stesso verso per tutto
  // il lato); per quei punti passa una retta, scartando quelli lontani; gli angoli
  // nuovi sono gli incroci delle rette. Il contorno delle zone è un poco largo
  // (sfocatura, bordi ingrossati): così torna sul bordo del foglio.
  const CERCA = 8;
  function affina(q, s, w, h) {
    const cx = (q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4, cy = (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4;
    const vicino = 3;
    const rette = q.map((a, i) => {
      const b = q[(i + 1) % 4];
      const lx = b[0] - a[0], ly = b[1] - a[1], len = Math.hypot(lx, ly);
      const originale = { p: a, d: [lx / len, ly / len] };
      const suBordo = (a[0] < vicino && b[0] < vicino) || (a[0] > w - vicino && b[0] > w - vicino)
        || (a[1] < vicino && b[1] < vicino) || (a[1] > h - vicino && b[1] > h - vicino);
      if (suBordo) return originale;
      let nx = ly / len, ny = -lx / len;
      if (((a[0] + b[0]) / 2 - cx) * nx + ((a[1] + b[1]) / 2 - cy) * ny < 0) { nx = -nx; ny = -ny; }
      const piu = [], meno = [];
      let sPiu = 0, sMeno = 0;
      const n = Math.max(12, Math.round(len / 2));
      const V = new Float32Array(2 * CERCA + 3), G = new Float32Array(2 * CERCA + 3);
      for (let k = 0; k <= n; k++) {
        const t = 0.1 + 0.8 * k / n;
        const px = a[0] + t * lx, py = a[1] + t * ly;
        for (let j = 0; j < V.length; j++) {
          const o = j - CERCA - 1;
          V[j] = campiona(s, w, h, px + nx * o, py + ny * o);
        }
        // G: quanto è più chiaro dentro che fuori, in ogni posizione
        let jp = -1, jm = -1;
        for (let j = 1; j < V.length - 1; j++) {
          G[j] = V[j - 1] - V[j + 1];
          if (jp < 0 || G[j] > G[jp]) jp = j;
          if (jm < 0 || G[j] < G[jm]) jm = j;
        }
        const posa = (j, segno) => {
          let o = j - CERCA - 1;
          if (j > 1 && j < V.length - 2) {
            const g0 = segno * G[j - 1], g1 = segno * G[j], g2 = segno * G[j + 1], den = g0 - 2 * g1 + g2;
            if (den < 0) o += 0.5 * (g0 - g2) / den;
          }
          return [px + nx * o, py + ny * o];
        };
        if (G[jp] >= 4) { piu.push(posa(jp, 1)); sPiu += G[jp]; }
        if (-G[jm] >= 4) { meno.push(posa(jm, -1)); sMeno -= G[jm]; }
      }
      let p = sPiu >= sMeno ? piu : meno;
      if (p.length < 0.4 * (n + 1)) return originale;
      let r = retta(p);
      p = p.filter(x => scarto(r, x) <= 1.5);
      if (p.length < 0.4 * (n + 1)) return originale;
      r = retta(p);
      // la retta nuova non deve girare troppo rispetto al lato di partenza
      if (Math.abs(r.d[0] * originale.d[1] - r.d[1] * originale.d[0]) > 0.26) return originale;
      return r;
    });
    const nuovo = [];
    for (let i = 0; i < 4; i++) {
      const r1 = rette[(i + 3) % 4], r2 = rette[i];
      const x = incrocio(r1.p, [r1.p[0] + r1.d[0], r1.p[1] + r1.d[1]], r2.p, [r2.p[0] + r2.d[0], r2.p[1] + r2.d[1]]);
      if (!x || dist(x, q[i]) > 3 * CERCA) return null;
      nuovo.push([Math.min(w, Math.max(0, x[0])), Math.min(h, Math.max(0, x[1]))]);
    }
    return nuovo;
  }

  // --------------------------------------------------------------- ricerca
  // img: { w, h, data } (RGBA). Restituisce i quattro angoli nelle stesse unità,
  // o null se non c'è una ricevuta da ritagliare.
  function trovaAngoli(img) {
    const { w, h } = img;
    const tutta = w * h;
    const s = sfoca(sfoca(carta(img), w, h, 1), w, h, 1);
    const maschere = [];
    // zone di carta: la soglia di Otsu, e la stessa sulla parte più chiara
    const t1 = otsu(s, 0);
    if (t1 != null) {
      maschere.push(chiudi(sopraSoglia(s, t1), w, h, 2));
      const t2 = otsu(s, t1 + 1);
      if (t2 != null && t2 > t1 + 8) maschere.push(chiudi(sopraSoglia(s, t2), w, h, 2));
    }
    // zone chiuse da bordi, con bordi più o meno netti
    const g = pendenza(s, w, h);
    for (const soglia of [2.5, 5, 10]) maschere.push(racchiusi(g, w, h, soglia));

    let meglio = null;
    for (const m0 of maschere) {
      const m = apri(m0, w, h, 3);
      const { lab, aree } = zone(m, w, h);
      const ids = [];
      for (let id = 1; id < aree.length; id++) if (aree[id] >= tutta * 0.02) ids.push(id);
      ids.sort((a, b) => aree[b] - aree[a]);
      ids.length = Math.min(ids.length, 4);
      if (!ids.length) continue;
      for (const punti of estremi(lab, w, h, ids, aree.length - 1)) {
        const r = aQuattro(involucro(punti));
        if (!r) continue;
        // gli angoli possono uscire un poco dalla foto; troppo no
        const margine = 0.04 * Math.max(w, h);
        if (r.some(([x, y]) => x < -margine || y < -margine || x > w + margine || y > h + margine)) continue;
        let q = ordina(r.map(([x, y]) => [Math.min(w, Math.max(0, x)), Math.min(h, Math.max(0, y))]));
        if (!forma(q, w, h)) continue;
        const qa = affina(q, s, w, h);
        if (qa && forma(qa, w, h)) q = qa;
        const quota = area(q) / tutta;
        if (quota < 0.03) continue;
        const lati = sostegno(q, s, w, h);
        const veri = lati.filter(x => x != null);
        if (veri.length < 2 || veri.some(x => x < BUONI)) continue;
        const media = veri.reduce((a, b) => a + b, 0) / veri.length;
        const punti_ = quota * (0.6 + 0.4 * media);
        if (!meglio || punti_ > meglio.punti) meglio = { q, quota, punti: punti_ };
      }
    }
    if (!meglio || meglio.quota > 0.9) return null;
    return meglio.q;
  }

  // ------------------------------------------------------------ raddrizzare
  // omografia dal rettangolo W×H ai quattro angoli (in ordine come da «ordina»)
  function omografia(W, H, q) {
    const da = [[0, 0], [W, 0], [W, H], [0, H]];
    const A = [];
    for (let i = 0; i < 4; i++) {
      const [x, y] = da[i], [u, v] = q[i];
      A.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u]);
      A.push([0, 0, 0, x, y, 1, -v * x, -v * y, v]);
    }
    for (let c = 0; c < 8; c++) {
      let piv = c;
      for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
      [A[c], A[piv]] = [A[piv], A[c]];
      const d = A[c][c];
      if (Math.abs(d) < 1e-12) return null;
      for (let k = c; k < 9; k++) A[c][k] /= d;
      for (let r = 0; r < 8; r++) {
        if (r === c || !A[r][c]) continue;
        const f = A[r][c];
        for (let k = c; k < 9; k++) A[r][k] -= f * A[c][k];
      }
    }
    return A.map(r => r[8]);
  }

  // src: { w, h, data }. Restituisce i punti RGBA del foglio raddrizzato W×H.
  function deforma(src, q, W, H) {
    const m = omografia(W, H, q);
    const out = new Uint8ClampedArray(W * H * 4);
    if (!m) return out;
    const { w, h, data } = src;
    for (let y = 0; y < H; y++) {
      const Y = y + 0.5;
      let nu = m[0] * 0.5 + m[1] * Y + m[2], nv = m[3] * 0.5 + m[4] * Y + m[5], dd = m[6] * 0.5 + m[7] * Y + 1;
      let o = y * W * 4;
      for (let x = 0; x < W; x++, nu += m[0], nv += m[3], dd += m[6], o += 4) {
        let u = nu / dd - 0.5, v = nv / dd - 0.5;
        if (u < 0) u = 0; else if (u > w - 1) u = w - 1;
        if (v < 0) v = 0; else if (v > h - 1) v = h - 1;
        const x0 = u | 0, y0 = v | 0, x1 = x0 < w - 1 ? x0 + 1 : x0, y1 = y0 < h - 1 ? y0 + 1 : y0;
        const fx = u - x0, fy = v - y0;
        const p00 = (y0 * w + x0) * 4, p10 = (y0 * w + x1) * 4, p01 = (y1 * w + x0) * 4, p11 = (y1 * w + x1) * 4;
        const a = (1 - fx) * (1 - fy), b = fx * (1 - fy), c = (1 - fx) * fy, d = fx * fy;
        out[o] = data[p00] * a + data[p10] * b + data[p01] * c + data[p11] * d;
        out[o + 1] = data[p00 + 1] * a + data[p10 + 1] * b + data[p01 + 1] * c + data[p11 + 1] * d;
        out[o + 2] = data[p00 + 2] * a + data[p10 + 2] * b + data[p01 + 2] * c + data[p11 + 2] * d;
        out[o + 3] = 255;
      }
    }
    return out;
  }

  // larghezza e altezza del foglio raddrizzato (i lati più lunghi)
  function misure(q) {
    return [Math.max(dist(q[0], q[1]), dist(q[3], q[2])), Math.max(dist(q[0], q[3]), dist(q[1], q[2]))];
  }

  // ------------------------------------------------------------ nel browser
  // i punti di un'immagine (ImageBitmap, <img>, <canvas>) con il lato lungo al massimo «lato»
  function pixel(sorgente, lato) {
    const w0 = sorgente.naturalWidth || sorgente.width, h0 = sorgente.naturalHeight || sorgente.height;
    const k = Math.min(1, lato / Math.max(w0, h0));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w0 * k));
    c.height = Math.max(1, Math.round(h0 * k));
    const x = c.getContext('2d', { willReadFrequently: true });
    x.imageSmoothingQuality = 'high';
    x.drawImage(sorgente, 0, 0, c.width, c.height);
    const r = { w: c.width, h: c.height, data: x.getImageData(0, 0, c.width, c.height).data, kx: c.width / w0, ky: c.height / h0 };
    c.width = c.height = 0;   // libera subito la memoria (Safari sul telefono ne ha poca per i canvas)
    return r;
  }

  // gli angoli della ricevuta, in punti dell'immagine data; null se non si trova
  function trova(sorgente) {
    const p = pixel(sorgente, LATO);
    const q = trovaAngoli(p);
    return q && q.map(([x, y]) => [x / p.kx, y / p.ky]);
  }

  // la ricevuta raddrizzata in un canvas, con il lato lungo al massimo «massimo»
  function raddrizza(sorgente, angoli, massimo) {
    const p = pixel(sorgente, Math.max(massimo, 3000));
    const q = angoli.map(([x, y]) => [x * p.kx, y * p.ky]);
    let [W, H] = misure(q);
    const k = Math.min(1, massimo / Math.max(W, H));
    W = Math.max(1, Math.round(W * k)); H = Math.max(1, Math.round(H * k));
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    c.getContext('2d').putImageData(new ImageData(deforma(p, q, W, H), W, H), 0, 0);
    return c;
  }

  const api = { trova, raddrizza, trovaAngoli, deforma, omografia, misure, ordina, LATO };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else radice.Ritaglio = api;
})(typeof window !== 'undefined' ? window : globalThis);
