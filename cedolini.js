// EB_HR · lettura del PDF mensile delle buste paga della SRL (quello che manda il consulente del
// lavoro, con tutte le buste in un file solo, più riepiloghi, F24 e prospetti).
//
// Per ogni pagina si cerca il codice fiscale del dipendente: le buste ne hanno uno solo, i riepiloghi
// nessuno o tanti (e si lasciano stare). Pagine di fila con lo stesso codice fiscale sono la stessa
// busta. Dalla busta si leggono:
//  - il mese, sotto «PERIODO LIQUIDAZIONE» (es. «OTTOBRE 2026»; la tredicesima a parte);
//  - le ferie, nella colonna sotto «_FERIE_»: residuo dell'anno prima, maturate, godute, saldo;
//  - i permessi, sotto «ROL/PAR.»: gli stessi quattro numeri, in ore.
// Un saldo vale solo se torna: anno prima + maturato − goduto = saldo. Se non torna non si salva.
//
// Tutto nel browser: il PDF non esce dal computer prima del caricamento, e ogni dipendente riceve
// solo le sue pagine (divise con pdf-lib).
//
// Nel browser: window.Cedolini; in Node (prove in strumenti/): require('../web/cedolini.js').
(function (radice) {
  'use strict';

  const CF = /\b[A-Z]{6}[0-9LMNPQRSTUV]{2}[A-Z][0-9LMNPQRSTUV]{2}[A-Z][0-9LMNPQRSTUV]{3}[A-Z]\b/g;
  const NUMERO = /^-?\d{1,3}(?:\.\d{3})*,\d{2}$/;
  const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto',
    'settembre', 'ottobre', 'novembre', 'dicembre'];
  const AGGIUNTIVE = { tredicesima: 'tredicesima', quattordicesima: 'quattordicesima' };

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
    // il mese: la prima parola che è un mese (o la tredicesima) sotto «PERIODO», seguita dall'anno
    const per = pp.find(w => /^PERIODO$/i.test(w.s));
    if (per) {
      const sotto = pp.filter(w => w.y > per.y && w.y < per.y + 40 && w.x < per.x + 120).sort((a, b) => a.y - b.y || a.x - b.x);
      for (let i = 0; i < sotto.length; i++) {
        const k = sotto[i].s.toLowerCase();
        const anno = sotto.slice(i + 1, i + 3).map(w => w.s).find(s => /^20\d\d$/.test(s));
        if (!anno) continue;
        if (MESI.includes(k)) { r.mese = `${anno}-${String(MESI.indexOf(k) + 1).padStart(2, '0')}`; break; }
        if (AGGIUNTIVE[k]) { r.aggiuntiva = AGGIUNTIVE[k]; r.mese = `${anno}-${k === 'tredicesima' ? '12' : '06'}`; break; }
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

  // Le buste del file: pagine di fila con lo stesso codice fiscale. Mese, ferie e permessi dalla
  // pagina che li ha (di solito l'ultima della busta).
  function buste(pagine) {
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

  const api = { leggiPagina, buste, meseDaNome, testo, dividi, parole, numero };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else radice.Cedolini = api;
})(typeof window !== 'undefined' ? window : globalThis);
