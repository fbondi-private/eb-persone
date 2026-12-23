// EB_HR · lettura del PDF mensile delle buste paga della SRL (quello che manda il consulente del
// lavoro, con tutte le buste in un file solo, più riepiloghi, F24 e prospetti).
//
// Per ogni pagina si cerca il codice fiscale del dipendente: le buste ne hanno uno solo, i riepiloghi
// nessuno o tanti (e si lasciano stare). Pagine di fila con lo stesso codice fiscale sono la stessa
// busta. Dalla busta si leggono:
//  - il mese, sotto «PERIODO LIQUIDAZIONE» (es. «OTTOBRE 2026»); la tredicesima e la quattordicesima sono
//    scritte «13 MENSILITA'2026» (o «TREDICESIMA 2026»);
//  - le ferie, nella colonna sotto «_FERIE_»: residuo dell'anno prima, maturate, godute, saldo;
//  - i permessi, sotto «ROL/PAR.»: gli stessi quattro numeri, in ore.
// Un saldo vale solo se torna: anno prima + maturato − goduto = saldo. Se non torna non si salva.
// Dalla tredicesima (e quattordicesima) i saldi non si prendono: ripete quelli del mese prima, e salvati al
// 31/12 nascondevano le ferie di dicembre (corretto il 23/12/2026).
//
// Tutto nel browser: il PDF non esce dal computer prima del caricamento, e ogni dipendente riceve
// solo le sue pagine (divise con pdf-lib).
//
// Eduversal Ltd (UK, chiesto da Franco il 7/12/2026): il programma paghe inglese mette due buste per pagina,
// una sopra e una sotto. Ogni busta si riconosce da «Department» in alto a sinistra e finisce con la riga in
// fondo (periodo fiscale, data del pagamento, codice fiscale, numero, nome, netto); il dipendente si abbina
// dal National Insurance number. Una mezza pagina non si può dividere con pdf-lib senza portarsi dietro il
// testo dell'altra busta (resterebbe nel file, solo nascosto): così ogni busta si ridisegna con pdf.js come
// immagine e diventa un PDF a sé, con dentro soltanto la sua metà (ritaglia).
//
// Nel browser: window.Cedolini; in Node (prove in strumenti/): require('../web/cedolini.js').
(function (radice) {
  'use strict';

  const CF = /\b[A-Z]{6}[0-9LMNPQRSTUV]{2}[A-Z][0-9LMNPQRSTUV]{2}[A-Z][0-9LMNPQRSTUV]{3}[A-Z]\b/g;
  const NUMERO = /^-?\d{1,3}(?:\.\d{3})*,\d{2}$/;
  const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto',
    'settembre', 'ottobre', 'novembre', 'dicembre'];
  // «13 MENSILITA'2026», «13^ MENSILITA' 2026», «TREDICESIMA 2026», «TREDICESIMA MENSILITA' 2026»; idem la 14ª
  const AGGIUNTIVA = /(?:^|\s)(?:(13|14)\s*(?:\^|°|ª|A|MA|ESIMA)?\s*MENSILIT\S*?|(TREDICESIMA|QUATTORDICESIMA)(?:\s+MENSILIT\S*?)?)\s*(20\d\d)(?!\d)/i;

  const numero = s => Number(String(s).replace(/\./g, '').replace(',', '.'));

  // Le parole di una pagina, con la posizione: { s, x, y } (y dall'alto). pdf.js dà pezzi di testo
  // che possono contenere più parole: si dividono, con la x stimata in proporzione ai caratteri.
  function parole(pezzi) {
    const out = [];
    for (const p of pezzi) {
      const s = String(p.s || '');
      if (!s.trim()) continue;
      const passo = p.w && s.length ? p.w / s.length : 5;
      const re = /\S+/g;
      let m;
      while ((m = re.exec(s))) out.push({ s: m[0], x: p.x + m.index * passo, y: p.y });
    }
    return out;
  }

  // i numeri della colonna che parte dall'etichetta, fra le righe da y1 a y2
  function colonna(pp, et, y2, quanti) {
    return pp.filter(w => w.y > et.y + 1 && w.y < y2 && w.x >= et.x - 12 && w.x <= et.x + 150 && NUMERO.test(w.s))
      .sort((a, b) => a.y - b.y || a.x - b.x).slice(0, quanti).map(w => numero(w.s));
  }

  function quattro(v) {
    if (v.length < 4) return null;
    const [anno_prec, maturato, goduto, saldo] = v;
    return { anno_prec, maturato, goduto, saldo,
      quadra: Math.abs(anno_prec + maturato - goduto - saldo) < 0.015 };
  }

  // una pagina: codici fiscali, mese, ferie, permessi, nome del dipendente
  function leggiPagina(pezzi) {
    const pp = parole(pezzi);
    const testo = pp.map(w => w.s).join(' ');
    const cf = [...new Set(testo.match(CF) || [])];
    const r = { cf, mese: null, aggiuntiva: null, ferie: null, rol: null, nome: '' };
    if (cf.length !== 1) return r;
    // il mese: la prima parola che è un mese sotto «PERIODO», seguita dall'anno; prima si guarda se è una
    // mensilità aggiuntiva
    const per = pp.find(w => /^PERIODO$/i.test(w.s));
    if (per) {
      const sotto = pp.filter(w => w.y > per.y && w.y < per.y + 40 && w.x < per.x + 120).sort((a, b) => a.y - b.y || a.x - b.x);
      const agg = sotto.map(w => w.s).join(' ').match(AGGIUNTIVA);
      if (agg) {
        r.aggiuntiva = agg[1] === '13' || /^TRED/i.test(agg[2] || '') ? 'tredicesima' : 'quattordicesima';
        r.mese = `${agg[3]}-${r.aggiuntiva === 'tredicesima' ? '12' : '06'}`;
      }
      for (let i = 0; !agg && i < sotto.length; i++) {
        const k = sotto[i].s.toLowerCase();
        const anno = sotto.slice(i + 1, i + 3).map(w => w.s).find(s => /^20\d\d$/.test(s));
        if (!anno) continue;
        if (MESI.includes(k)) { r.mese = `${anno}-${String(MESI.indexOf(k) + 1).padStart(2, '0')}`; break; }
      }
    }
    // ferie e permessi
    const fe = pp.find(w => w.s === '_FERIE_') || pp.find(w => /^_?FERIE_?$/.test(w.s));
    const rol = pp.find(w => /^ROL\/PAR/.test(w.s) && (!fe || w.y > fe.y));
    if (fe && rol) r.ferie = quattro(colonna(pp, fe, rol.y, 4));
    if (rol) r.rol = quattro(colonna(pp, rol, rol.y + 70, 4));
    // il nome: sulla riga di «DIPENDENTE», dopo la matricola e prima degli elementi paga
    const dip = pp.find(w => /^DIPENDENTE$/.test(w.s));
    if (dip) {
      const fine = (pp.find(w => /^ELEMENTI/.test(w.s) && Math.abs(w.y - dip.y) < 4) || { x: Infinity }).x;
      r.nome = pp.filter(w => Math.abs(w.y - dip.y) < 4 && w.x > dip.x + 20 && w.x < fine - 5 && !/^\d+$/.test(w.s))
        .sort((a, b) => a.x - b.x).map(w => w.s).join(' ');
    }
    return r;
  }

  // ------------------------------------------------------------ buste UK (Eduversal Ltd)
  const NI = /^[A-CEGHJ-PR-TW-Z][A-CEGHJ-NPR-TW-Z]\d{6}[A-D]$/;
  const DATA_UK = /^(0[1-9]|[12]\d|3[01])\/(0[1-9]|1[0-2])\/(20\d\d)$/;
  const IMPORTO_UK = /^-?\d{1,3}(?:,?\d{3})*\.\d{2}$/;
  // il codice fiscale inglese (tax code) sulla riga in fondo: 1257L, BR, D0, NT, 0T, K475, S1257L, C1257L, … W1/M1/X
  const TAX_CODE = /^[SC]?(\d{1,5}[LMNT]|BR|D[0-2]|NT|0T|K\d{1,5})(W1|M1|X)?$/i;
  const TITOLI = /^(Mr|Mrs|Miss|Ms|Mx|Dr)\.?$/i;
  const importoUk = s => Number(String(s).replace(/,/g, ''));
  const SOPRA = 55, SOTTO = 20;   // margini della busta: dal titolo sopra «Department», sotto la riga in fondo

  // il formato della pagina: UK se ha «Department» e «Nat. Insurance No»
  const paginaUk = pp => pp.some(w => w.s === 'Department') && pp.some(w => w.s === 'Insurance')
    && pp.some(w => w.s === 'Nat.');

  // le buste di una pagina UK: [{ ni, nome, titolo_persona, periodo, pagato_il, mese, lordo, netto, y0, y1 }]
  function leggiPaginaUk(pezzi) {
    const pp = parole(pezzi);
    const dep = pp.filter(w => w.s === 'Department' && w.x < 120).sort((a, b) => a.y - b.y);
    const out = [];
    dep.forEach((d, k) => {
      const lim = k + 1 < dep.length ? dep[k + 1].y - SOPRA : Infinity;
      const dentro = pp.filter(w => w.y > d.y - 1 && w.y < lim);
      const ni = [...new Set(dentro.filter(w => NI.test(w.s)).map(w => w.s))];
      // la riga in fondo: la prima data a sinistra sotto il numero NI
      const dt = dentro.filter(w => DATA_UK.test(w.s) && w.x < 200).sort((a, b) => a.y - b.y)[0];
      const b = { ni: ni.length === 1 ? ni[0] : null, nome: '', titolo_persona: '', periodo: null, pagato_il: null,
        mese: null, lordo: null, netto: null, y0: Math.max(0, d.y - SOPRA), y1: lim };
      if (dt) {
        b.y1 = Math.min(lim - 1, dt.y + SOTTO);
        const riga = dentro.filter(w => Math.abs(w.y - dt.y) < 3).sort((a, z) => a.x - z.x);
        const [, gg, mm, aa] = dt.s.match(DATA_UK);
        b.pagato_il = `${aa}-${mm}-${gg}`;
        const per = riga.find(w => w.x < dt.x && /^\d{1,2}$/.test(w.s));
        b.periodo = per ? Number(per.s) : null;
        const soldi = riga.filter(w => w.x > dt.x && IMPORTO_UK.test(w.s));
        if (soldi.length) b.netto = importoUk(soldi[soldi.length - 1].s);
        // il nome: le parole con lettere dopo la data, tranne il tax code e il netto
        const nome = riga.filter(w => w.x > dt.x && /[A-Za-z]/.test(w.s) && !TAX_CODE.test(w.s));
        const tit = nome.length && TITOLI.test(nome[0].s) ? nome.shift() : null;
        b.titolo_persona = tit ? tit.s : '';
        b.nome = nome.map(w => w.s).join(' ');
        // il mese: dal periodo fiscale (1 = aprile … 12 = marzo), l'anno dalla data del pagamento
        let m = Number(mm), a = Number(aa);
        if (b.periodo >= 1 && b.periodo <= 12) {
          const mf = ((b.periodo + 2) % 12) + 1;
          if (mf - m > 6) a -= 1; else if (m - mf > 6) a += 1;
          m = mf;
        }
        b.mese = `${a}-${String(m).padStart(2, '0')}`;
      }
      // il lordo del periodo: «Total Gross Pay» senza «TD» (quello è il totale dall'inizio dell'anno fiscale)
      const tg = dentro.filter(w => w.s === 'Total').find(t => {
        const r = dentro.filter(w => Math.abs(w.y - t.y) < 3 && w.x > t.x && w.x < t.x + 90).map(w => w.s);
        return r[0] === 'Gross' && r[1] === 'Pay' && !r.includes('TD');
      });
      if (tg) {
        const v = dentro.filter(w => Math.abs(w.y - tg.y) < 3 && w.x > tg.x + 60 && IMPORTO_UK.test(w.s)).sort((a, z) => z.x - a.x)[0];
        if (v) b.lordo = importoUk(v.s);
      }
      out.push(b);
    });
    return out;
  }

  // Le buste del file: pagine di fila con lo stesso codice fiscale. Mese, ferie e permessi dalla
  // pagina che li ha (di solito l'ultima della busta). Le pagine nel formato UK danno una busta per
  // metà pagina, con la zona da ritagliare (zona: { pagina, y0, y1, n }).
  function buste(pagine) {
    if (pagine.some(p => paginaUk(parole(p)))) {
      const out = [];
      pagine.forEach((p, i) => {
        if (!paginaUk(parole(p))) return;
        leggiPaginaUk(p).forEach((b, k) => out.push({ formato: 'uk', cf: null, ni: b.ni, pagine: [i],
          zona: { pagina: i, y0: b.y0, y1: b.y1, n: k + 1 }, nome: b.nome, titolo_persona: b.titolo_persona,
          mese: b.mese, periodo: b.periodo, pagato_il: b.pagato_il, lordo: b.lordo, netto: b.netto,
          aggiuntiva: null, ferie: null, rol: null }));
      });
      return out;
    }
    const lette = pagine.map(leggiPagina);
    const out = [];
    lette.forEach((p, i) => {
      if (p.cf.length !== 1) return;
      const ult = out[out.length - 1];
      if (ult && ult.cf === p.cf[0] && ult.pagine[ult.pagine.length - 1] === i - 1) ult.pagine.push(i);
      else out.push({ cf: p.cf[0], pagine: [i], nome: '', mese: null, aggiuntiva: null, ferie: null, rol: null });
      const b = out[out.length - 1];
      b.nome = b.nome || p.nome;
      b.mese = b.mese || p.mese;
      b.aggiuntiva = b.aggiuntiva || p.aggiuntiva;
      if (p.ferie) b.ferie = p.ferie;
      if (p.rol) b.rol = p.rol;
    });
    // la mensilità aggiuntiva ripete i saldi del mese prima: non sono quelli di fine dicembre (o giugno)
    out.forEach(b => { if (b.aggiuntiva) b.ferie = b.rol = null; });
    return out;
  }

  // il mese dal nome del file, se nella busta non si trova (es. «10)2026-10 … .PDF»)
  function meseDaNome(nome) {
    const m = String(nome || '').match(/(20\d\d)[-_.](0[1-9]|1[0-2])/);
    return m ? `${m[1]}-${m[2]}` : null;
  }

  // ------------------------------------------------------------ nel browser
  // il testo di ogni pagina di un documento pdf.js, come pezzi { s, x, y, w }
  async function testo(doc) {
    const pagine = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const pg = await doc.getPage(i);
      const alto = pg.getViewport({ scale: 1 }).height;
      const tc = await pg.getTextContent();
      pagine.push(tc.items.filter(it => it.str != null).map(it => ({
        s: it.str, x: it.transform[4], y: alto - it.transform[5], w: it.width })));
      pg.cleanup();
    }
    return pagine;
  }

  // un PDF nuovo con solo le pagine date (indici da 0), con pdf-lib (window.PDFLib)
  async function dividi(PDFLib, sorgente, indici) {
    const nuovo = await PDFLib.PDFDocument.create();
    const copiate = await nuovo.copyPages(sorgente, indici);
    copiate.forEach(p => nuovo.addPage(p));
    nuovo.setProducer('Eventboost HR');
    nuovo.setCreator('Eventboost HR');
    return nuovo.save({ useObjectStreams: true });
  }

  // una busta UK come PDF a sé: la sua zona della pagina ridisegnata da pdf.js (doc) come immagine PNG,
  // in alto su una pagina della stessa larghezza. Nel file non c'è altro: né testo né l'altra busta.
  async function ritaglia(PDFLib, doc, zona, scala = 3) {
    const pg = await doc.getPage(zona.pagina + 1);
    try {
      const base = pg.getViewport({ scale: 1 });
      const y0 = Math.max(0, zona.y0), y1 = Math.min(base.height, zona.y1);
      if (!(y1 - y0 > 20)) throw new Error('zona');
      const vp = pg.getViewport({ scale: scala, offsetY: -y0 * scala });
      const cv = document.createElement('canvas');
      cv.width = Math.ceil(base.width * scala); cv.height = Math.ceil((y1 - y0) * scala);
      const ctx = cv.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
      await pg.render({ canvasContext: ctx, viewport: vp, intent: 'print' }).promise;
      const png = await new Promise((ok, ko) => cv.toBlob(b => (b ? ok(b) : ko(new Error('png'))), 'image/png'));
      cv.width = cv.height = 0;
      const nuovo = await PDFLib.PDFDocument.create();
      const img = await nuovo.embedPng(new Uint8Array(await png.arrayBuffer()));
      const alta = y1 - y0, pagina = nuovo.addPage([base.width, Math.max(base.height, alta + 72)]);
      pagina.drawImage(img, { x: 0, y: pagina.getHeight() - alta - 36, width: base.width, height: alta });
      nuovo.setProducer('Eventboost HR');
      nuovo.setCreator('Eventboost HR');
      return nuovo.save({ useObjectStreams: true });
    } finally { pg.cleanup(); }
  }

  const api = { leggiPagina, leggiPaginaUk, buste, meseDaNome, testo, dividi, ritaglia, parole, numero };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else radice.Cedolini = api;
})(typeof window !== 'undefined' ? window : globalThis);
