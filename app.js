// Eventboost HR (EB_HR) — l'applicazione dopo l'accesso.
// Parla col database solo con le funzioni dello schema «hr» (rpc) e con il
// bucket dei documenti. Chi vede cosa lo decide il database: le sezioni qui
// sotto sono solo presentazione, scelte in base ai ruoli che il database
// restituisce.
(function () {
  const C = window.CONFIG;
  let A, sb, db;
  let L = 'it', T = window.TESTI.it;
  let profilo = null;           // { persona, ruoli } da hr.chi_sono()
  let societa = [];             // hr.societa_elenco()
  let daDecidere = 0;

  const $ = id => document.getElementById(id);

  // ------------------------------------------------------------ strumenti
  function el(tag, attrs, ...figli) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') n.className = v;
      else if (k === 'text') n.textContent = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else if (k === 'value') n.value = v;
      else if (v === true) n.setAttribute(k, '');
      else n.setAttribute(k, v);
    }
    for (const f of figli.flat()) {
      if (f == null || f === false) continue;
      n.append(f instanceof Node ? f : document.createTextNode(String(f)));
    }
    return n;
  }
  const loc = () => (L === 'it' ? 'it-IT' : 'en-GB');
  const data = d => {
    if (!d) return '';
    const x = new Date(String(d).length === 10 ? d + 'T00:00:00' : d);
    return x.toLocaleDateString(loc(), { day: '2-digit', month: '2-digit', year: 'numeric' });
  };
  const num = n => (n == null || n === '' ? '–'
    : new Intl.NumberFormat(loc(), { maximumFractionDigits: 2 }).format(Number(n)));
  const oggi = () => new Date().toISOString().slice(0, 10);
  const meseCorrente = () => oggi().slice(0, 8) + '01';
  function mesi(indietro = 14, avanti = 2) {
    const out = [];
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() + avanti);
    for (let i = 0; i <= indietro + avanti; i++) {
      const v = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
      out.push({ v, t: d.toLocaleDateString(loc(), { month: 'long', year: 'numeric' }) });
      d.setMonth(d.getMonth() - 1);
    }
    return out;
  }
  const selectMese = (valore, onchange) => el('select', { class: 'filtro', 'aria-label': T.mese, onchange },
    mesi().map(m => el('option', { value: m.v, selected: m.v === valore }, m.t)));
  const quantita = (n, u) => T.quantita(Number(n), u).replace(String(Number(n)), num(n));
  const stato = s => el('span', { class: 'stato ' + s }, T['stato_' + s] || s);
  const periodo = r => {
    const p = T.dal_al(data(r.dal), data(r.al));
    if (r.mezza_giornata) return `${p} · ${T.mezza.toLowerCase()}`;
    return p;
  };

  async function rpc(nome, args) {
    const { data: d, error } = await db.rpc(nome, args || {});
    if (error) throw error;
    return d;
  }

  function messaggioErrore(e) {
    const m = (e && (e.message || e.error_description)) || '';
    if (T['err_' + m]) return T['err_' + m];
    if (/persone_email_key/.test(m)) return T.err_email_usata;
    if (/persone_codice_fiscale_key/.test(m)) return T.err_cf_usato;
    if (/persone_codice_fiscale_check/.test(m)) return T.err_cf_non_valido;
    if (/persone_numero_avs_check/.test(m)) return T.err_avs_non_valido;
    if (/persone_scadenza_contratto_check/.test(m)) return T.err_scadenza_prima;
    if (/persone_collaboratore_check/.test(m)) return T.err_collaboratore_societa;
    if (/partita_iva_check/.test(m)) return T.err_partita_iva;
    if (/row-level security|permission denied/.test(m)) return T.err_non_autorizzato;
    return T.err_generico;
  }
  let timerAvviso = null;
  function avviso(testo, errore) {
    const a = $('avviso');
    a.textContent = testo;
    a.className = 'avviso' + (errore ? ' err' : '');
    a.hidden = false;
    clearTimeout(timerAvviso);
    timerAvviso = setTimeout(() => { a.hidden = true; }, errore ? 7000 : 3500);
  }
  // un rifiuto può voler dire che il codice dell'app è scaduto: si ricontrolla
  async function errore(e) {
    avviso(messaggioErrore(e), true);
    const m = (e && e.message) || '';
    if (m === 'non_autorizzato' || /row-level security/.test(m)) {
      try {
        const p = await rpc('chi_sono');
        if (p && p.motivo) A.ricontrolla();
      } catch (x) { /* resta l'avviso */ }
    }
  }
  // pulsante che chiede conferma con un secondo clic, senza finestre
  function conConferma(etichetta, conferma, azione, classe) {
    let armato = false, t = null;
    const b = el('button', { class: 'btn piccolo ' + (classe || ''), type: 'button' }, etichetta);
    b.addEventListener('click', async () => {
      if (!armato) {
        armato = true;
        b.textContent = conferma;
        t = setTimeout(() => { armato = false; b.textContent = etichetta; }, 4000);
        return;
      }
      clearTimeout(t);
      b.disabled = true;
      try { await azione(); } finally { b.disabled = false; armato = false; b.textContent = etichetta; }
    });
    return b;
  }
  const campo = (etichetta, controllo, aiuto, classe) =>
    el('label', { class: 'campo ' + (classe || '') }, etichetta, controllo, aiuto ? el('span', { class: 'aiuto' }, aiuto) : null);
  const tabella = (intest, righe, vuoto) => righe.length
    ? el('div', { class: 'tabella-box' }, el('table', {},
        el('thead', {}, el('tr', {}, intest.map(h => typeof h === 'string'
          ? el('th', {}, h) : el('th', { class: h.c }, h.t)))),
        el('tbody', {}, righe)))
    : el('p', { class: 'vuoto' }, vuoto || T.nessuno);

  // ------------------------------------------------------------- ruoli
  const ha = (r, soc) => profilo.ruoli.some(x => x.ruolo === r &&
    (soc == null || x.societa == null || x.societa === soc));
  const dipendente = () => !!(profilo.persona && profilo.persona.dipendente);
  // collaboratore esterno: lavoro autonomo, nessun vincolo di subordinazione (migrazioni 09-10)
  const collaboratore = () => !!(profilo.persona && profilo.persona.collaboratore);
  const gestore = () => ha('ufficio_personale');
  const consulente = () => ha('consulente');
  const societaPer = (...ruoli) => societa.filter(s => s.attiva && profilo.ruoli.some(x =>
    ruoli.includes(x.ruolo) && (x.societa == null || x.societa === s.id)));
  const nomeSocieta = id => (societa.find(s => s.id === id) || {}).nome || id || '–';

  // ------------------------------------------------------------- sezioni
  const SEZIONI = [
    { id: 'assenze', t: 'sez_assenze', se: dipendente, vista: vistaAssenze },
    { id: 'disponibilita', t: 'sez_disponibilita', se: collaboratore, vista: vistaDisponibilita },
    { id: 'documenti', t: 'sez_documenti', se: () => dipendente() || collaboratore(), vista: vistaDocumenti },
    { id: 'ore', t: 'sez_ore', se: dipendente, vista: vistaOre },
    { id: 'richieste', t: 'sez_richieste', se: () => gestore() || consulente(), vista: vistaRichieste },
    { id: 'indisponibilita', t: 'sez_indisponibilita', se: gestore, vista: vistaIndisponibilita },
    { id: 'persone', t: 'sez_persone', se: () => gestore() || consulente(), vista: vistaPersone },
    { id: 'archivio', t: 'sez_archivio', se: () => gestore() || consulente(), vista: vistaArchivio },
    { id: 'presenze', t: 'sez_presenze', se: () => gestore() || consulente(), vista: vistaPresenze },
    { id: 'riepilogo', t: 'sez_riepilogo', se: () => ha('direzione'), vista: vistaRiepilogo },
  ];
  const visibili = () => SEZIONI.filter(s => s.se());
  function attuale() {
    const v = visibili();
    const h = location.hash.slice(1);
    return v.find(s => s.id === h) || v[0];
  }

  function disegnaTestata() {
    T = window.TESTI[L];
    document.documentElement.lang = L;
    document.title = `${T.titolo} · Eventboost`;
    $('appTitolo').textContent = T.titolo;
    $('lingua').textContent = T.altra_lingua;
    $('lingua').setAttribute('aria-label', L === 'it' ? 'English' : 'Italiano');
    $('esci').textContent = T.esci;
    const p = profilo.persona || {};
    $('chiSono').textContent = [p.nome, p.cognome].filter(Boolean).join(' ');
    const nav = $('schede');
    nav.replaceChildren();
    const att = attuale();
    for (const s of visibili()) {
      const b = el('button', { class: 'scheda-btn', type: 'button', 'aria-current': s === att ? 'page' : null,
        onclick: () => { location.hash = s.id; } }, T[s.t]);
      if (s.id === 'richieste' && daDecidere > 0 && gestore()) b.append(el('span', { class: 'conta' }, daDecidere));
      nav.append(b);
    }
  }

  async function mostraSezione() {
    const s = attuale();
    disegnaTestata();
    const main = $('app');
    main.replaceChildren(el('p', { class: 'carica' }, T.carico));
    if (!s) { main.replaceChildren(el('p', { class: 'vuoto' }, T.motivo_non_autorizzato)); return; }
    try {
      await s.vista(main);
    } catch (e) {
      main.replaceChildren(el('p', { class: 'vuoto' }, T.carica_errore));
      errore(e);
    }
  }
  async function contaDaDecidere() {
    if (!gestore()) return;
    try {
      const r = await rpc('richieste_elenco', { solo_stato: 'richiesta' });
      daDecidere = r.filter(x => x.puoi_decidere).length;
    } catch (e) { daDecidere = 0; }
  }

  // ======================================================= le mie assenze
  async function vistaAssenze(main) {
    const d = await rpc('le_mie_assenze');
    const soc = societa.find(s => s.id === (profilo.persona || {}).societa) || {};
    const parti = [];

    parti.push(el('div', { class: 'sezione-testa' }, el('h1', {}, T.sez_assenze)));
    if (d.saldi.length) {
      parti.push(el('div', { class: 'griglia-saldi' }, d.saldi.map(s => el('div', { class: 'saldo' },
        el('div', { class: 'etichetta' }, s.contatore === 'rol' ? T.saldo_rol : T.saldo_ferie),
        el('div', { class: 'valore' }, num(s.disponibile), el('small', {}, `${s.unita === 'ore' ? T.ore_n.toLowerCase() : (L === 'it' ? 'giorni' : 'days')} ${T.disponibili}`)),
        el('div', { class: 'nota' }, (soc.saldi_da === 'cedolino' ? T.saldo_nota_cedolino : T.saldo_nota_app)(data(s.al)))))));
    } else {
      parti.push(el('p', { class: 'spiega' }, T.nessun_saldo));
    }
    parti.push(moduloRichiesta(d.tipi, null, () => mostraSezione()));

    const righe = d.richieste.map(r => el('tr', {},
      el('td', {}, r.tipo),
      el('td', {}, periodo(r)),
      el('td', { class: 'num' }, quantita(r.durata, r.unita)),
      el('td', {}, stato(r.stato)),
      el('td', {}, r.nota_ufficio ? el('span', {}, el('span', { class: 'sotto' }, T.nota_ufficio), r.nota_ufficio) : (r.nota || '')),
      el('td', { class: 'azioni' }, r.stato === 'richiesta'
        ? conConferma(T.annulla_richiesta, T.conferma_annulla, async () => {
            try { await rpc('annulla_richiesta', { rid: r.id }); avviso(T.salvato); mostraSezione(); }
            catch (e) { errore(e); }
          }) : null)));
    parti.push(el('div', { class: 'card' }, el('h2', {}, T.le_mie_richieste),
      tabella([T.tipo, T.periodo, { t: T.quanto, c: 'num' }, T.stato, T.nota_ufficio, ''], righe)));
    main.replaceChildren(...parti);
  }

  // modulo per chiedere un'assenza (per sé, o per «persona» se è l'ufficio)
  function moduloRichiesta(tipi, persona, dopo) {
    const selTipo = el('select', {}, tipi.map(t => el('option', { value: t.id }, t.nome)));
    const dal = el('input', { type: 'date', required: true });
    const al = el('input', { type: 'date', required: true });
    const mezza = el('input', { type: 'checkbox' });
    const ore = el('input', { type: 'number', min: '0.5', max: '24', step: '0.5', inputmode: 'decimal' });
    const nota = el('input', { type: 'text', maxlength: '300' });
    const prot = el('input', { type: 'text', maxlength: '40' });
    const cMezza = el('label', { class: 'campo spunta' }, mezza, T.mezza);
    const cOre = campo(T.ore_n, ore);
    const cProt = campo(T.protocollo, prot, T.protocollo_aiuto);
    const aiuto = el('p', { class: 'spiega' });
    const ante = el('p', { class: 'anteprima', 'aria-live': 'polite' });
    const msg = el('p', { class: 'msg', role: 'status' });
    const invia = el('button', { class: 'btn primary', type: 'submit' }, T.invia);
    const tipo = () => tipi.find(t => t.id === selTipo.value) || {};

    function aggiorna() {
      const t = tipo();
      const unGiorno = dal.value && (!al.value || al.value === dal.value);
      cMezza.hidden = !(t.unita === 'giorni' && unGiorno);
      if (cMezza.hidden) mezza.checked = false;
      cOre.hidden = !(t.unita === 'ore' && unGiorno);
      if (cOre.hidden) ore.value = '';
      cProt.hidden = t.giustificativo !== 'protocollo_inps';
      aiuto.textContent = t.giustificativo === 'certificato' ? T.certificato_aiuto
        : t.giustificativo === 'fit_note' ? T.fit_note_aiuto : '';
      aiuto.hidden = !aiuto.textContent;
      anteprima();
    }
    let giro = 0;
    async function anteprima() {
      ante.textContent = '';
      ante.className = 'anteprima';
      if (!dal.value || !al.value || al.value < dal.value) return;
      const mio = ++giro;
      try {
        const a = await rpc('anteprima_assenza', { tipo: selTipo.value, dal: dal.value, al: al.value,
          ore: ore.value ? Number(ore.value) : null, mezza_giornata: mezza.checked, persona });
        if (mio !== giro) return;
        if (Number(a.durata) <= 0) { ante.textContent = T.anteprima_zero; ante.className = 'anteprima attenzione'; return; }
        const dopoSaldo = a.dopo != null ? quantita(a.dopo, a.unita) : null;
        ante.textContent = T.anteprima(quantita(a.durata, a.unita), a.unita, dopoSaldo);
        if (a.dopo != null && Number(a.dopo) < 0) {
          ante.textContent += ' · ' + T.oltre_saldo;
          ante.className = 'anteprima attenzione';
        }
      } catch (e) { /* l'anteprima è solo un aiuto */ }
    }
    selTipo.addEventListener('change', aggiorna);
    dal.addEventListener('change', () => { if (!al.value || al.value < dal.value) al.value = dal.value; aggiorna(); });
    al.addEventListener('change', aggiorna);
    mezza.addEventListener('change', anteprima);
    ore.addEventListener('input', anteprima);

    const form = el('form', { class: 'card', onsubmit: async e => {
      e.preventDefault();
      if (al.value < dal.value) { msg.textContent = T.err_date; msg.className = 'msg err'; return; }
      invia.disabled = true;
      msg.textContent = T.verifico; msg.className = 'msg';
      try {
        const t = tipo();
        await rpc('chiedi_assenza', { tipo: selTipo.value, dal: dal.value, al: al.value,
          ore: ore.value ? Number(ore.value) : null, mezza_giornata: mezza.checked,
          nota: nota.value || null, protocollo: prot.value || null, persona });
        avviso(t.richiede_approvazione ? T.richiesta_inviata : T.malattia_registrata);
        dopo();
      } catch (x) {
        msg.textContent = messaggioErrore(x); msg.className = 'msg err';
      } finally { invia.disabled = false; }
    } },
      el('h2', {}, T.nuova_richiesta),
      el('div', { class: 'modulo' },
        campo(T.tipo, selTipo), campo(T.dal, dal), campo(T.al, al), cMezza, cOre,
        cProt, campo(T.nota, nota, null, 'largo')),
      aiuto,
      el('div', { class: 'azioni-modulo' }, invia, ante), msg);
    aggiorna();
    return form;
  }

  // ===================================================== i miei documenti
  async function apriDocumento(doc) {
    // la finestra si apre subito, se no il browser la blocca
    const w = window.open('', '_blank');
    try {
      const { data: blob, error } = await sb.storage.from(C.BUCKET).download(doc.percorso);
      if (error) throw error;
      try { await rpc('segna_apertura', { doc: doc.id }); } catch (e) { /* l'apertura conta comunque */ }
      const url = URL.createObjectURL(blob);
      if (w) {
        w.location.href = url;
      } else {
        // finestra bloccata dal browser: si scarica il file, senza lasciare la pagina
        const a = el('a', { href: url, download: (doc.titolo || 'documento').replace(/[\\/:*?"<>|]+/g, '-') +
          '.' + ((blob.type || '').includes('pdf') ? 'pdf' : (blob.type || '').includes('png') ? 'png' : 'jpg') });
        document.body.append(a);
        a.click();
        a.remove();
      }
      setTimeout(() => URL.revokeObjectURL(url), 120000);
    } catch (e) {
      if (w) w.close();
      errore(e);
    }
  }

  async function vistaDocumenti(main) {
    const docs = await rpc('documenti_elenco', { pid: profilo.persona.id });
    const righe = docs.map(d => el('tr', {},
      el('td', {}, d.titolo, el('span', { class: 'sotto' }, T['cat_' + d.categoria])),
      el('td', {}, d.mese ? new Date(d.mese + 'T00:00:00').toLocaleDateString(loc(), { month: 'long', year: 'numeric' }) : data(d.caricato_il)),
      el('td', {}, d.presa_visione_richiesta
        ? (d.presa_visione_il ? el('span', { class: 'stato approvata' }, T.presa_visione_il(data(d.presa_visione_il)))
                              : el('span', { class: 'stato richiesta' }, T.da_leggere)) : ''),
      el('td', { class: 'azioni' },
        el('button', { class: 'btn piccolo', type: 'button', onclick: () => apriDocumento(d) }, T.apri),
        d.presa_visione_richiesta && !d.presa_visione_il
          ? el('button', { class: 'btn piccolo pos', type: 'button', onclick: async () => {
              try { await rpc('prendi_visione', { doc: d.id }); avviso(T.salvato); mostraSezione(); }
              catch (e) { errore(e); } } }, T.presa_visione) : null)));
    main.replaceChildren(
      el('div', { class: 'sezione-testa' }, el('h1', {}, T.sez_documenti)),
      el('div', { class: 'card' }, tabella([T.titolo_doc, T.mese, '', ''], righe, T.documenti_vuoto)));
  }

  // ========================================================== le mie ore
  let meseOre = meseCorrente();
  async function vistaOre(main) {
    const o = await rpc('ore_mese', { pid: profilo.persona.id, mese: meseOre });
    const voci = [['ore_contratto', 'ore_contratto'], ['ore_festivita', 'festivita'], ['ore_ferie', 'ferie'],
      ['ore_permessi', 'permessi'], ['ore_malattia', 'malattia'], ['ore_congedi', 'congedi'],
      ['ore_altre', 'altre'], ['ore_lavorate', 'lavorate']];
    main.replaceChildren(
      el('div', { class: 'sezione-testa' },
        el('div', {}, el('h1', {}, T.sez_ore), el('p', { class: 'spiega' }, T.ore_spiega)),
        el('div', { class: 'strumenti' }, selectMese(meseOre, e => { meseOre = e.target.value; mostraSezione(); }))),
      el('div', { class: 'card' }, tabella(['', { t: T.ore_n, c: 'num' }], voci.map(([t, k]) =>
        el('tr', {}, el('td', {}, k === 'lavorate' ? el('strong', {}, T[t]) : T[t]),
          el('td', { class: 'num' }, k === 'lavorate' ? el('strong', {}, num(o[k])) : num(o[k])))))));
  }

  // ========================================================= richieste
  let filtroRichieste = 'richiesta';
  async function vistaRichieste(main) {
    const r = await rpc('richieste_elenco', { solo_stato: filtroRichieste || null });
    const leggiSolo = !gestore();
    const righe = [];
    for (const q of r) {
      const motivo = el('input', { type: 'text', maxlength: '300', placeholder: T.motivo_rifiuto, 'aria-label': T.motivo_rifiuto });
      const rigaMotivo = el('tr', { hidden: true }, el('td', { colspan: '8' },
        el('div', { class: 'azioni-modulo' }, el('label', { class: 'campo', style: 'flex:1' }, motivo),
          el('button', { class: 'btn piccolo neg', type: 'button', onclick: () => decidi(q, 'rifiutata', motivo.value) }, T.rifiuta),
          el('button', { class: 'btn piccolo', type: 'button', onclick: () => { rigaMotivo.hidden = true; } }, T.annulla))));
      righe.push(el('tr', {},
        el('td', {}, q.persona, el('span', { class: 'sotto' }, nomeSocieta(q.societa))),
        el('td', {}, q.tipo, q.protocollo ? el('span', { class: 'sotto' }, `${T.protocollo}: ${q.protocollo}`) : null),
        el('td', {}, periodo(q)),
        el('td', { class: 'num' }, quantita(q.durata, q.unita)),
        el('td', { class: 'num' }, q.disponibile != null ? quantita(q.disponibile, q.unita) : ''),
        el('td', {}, stato(q.stato), q.deciso_da ? el('span', { class: 'sotto' }, q.deciso_da) : null),
        el('td', {}, q.nota || '', q.nota_ufficio ? el('span', { class: 'sotto' }, q.nota_ufficio) : null),
        el('td', { class: 'azioni' }, q.puoi_decidere ? [
          el('button', { class: 'btn piccolo pos', type: 'button', onclick: () => decidi(q, 'approvata') }, T.approva),
          el('button', { class: 'btn piccolo neg', type: 'button', onclick: () => { rigaMotivo.hidden = false; motivo.focus(); } }, T.rifiuta),
        ] : null)));
      righe.push(rigaMotivo);
    }
    main.replaceChildren(
      el('div', { class: 'sezione-testa' },
        el('div', {}, el('h1', {}, T.sez_richieste), leggiSolo ? el('p', { class: 'spiega' }, T.solo_lettura) : null),
        el('div', { class: 'strumenti' }, el('select', { class: 'filtro', 'aria-label': T.stato,
          onchange: e => { filtroRichieste = e.target.value; mostraSezione(); } },
          el('option', { value: 'richiesta', selected: filtroRichieste === 'richiesta' }, T.da_decidere),
          el('option', { value: '', selected: !filtroRichieste }, T.tutte_richieste)))),
      el('div', { class: 'card' }, tabella([T.persona, T.tipo, T.periodo, { t: T.quanto, c: 'num' },
        { t: T.saldo_dopo, c: 'num' }, T.stato, T.nota_ufficio, ''], righe,
        filtroRichieste ? T.nessuna_da_decidere : T.nessuno)));
  }
  async function decidi(q, esito, motivo) {
    try {
      await rpc('decidi_richiesta', { rid: q.id, esito, motivo: motivo || null });
      avviso(T.decisa(T['stato_' + esito]));
      await contaDaDecidere();
      mostraSezione();
    } catch (e) { errore(e); }
  }

  // ============================================== collaboratori esterni
  // Lavoro autonomo: nessuna richiesta né approvazione. Il collaboratore comunica
  // soltanto i periodi in cui non è disponibile (hr.indisponibilita).
  function righeIndisponibilita(lista, conPersona, dopo) {
    const oggiS = oggi();
    return lista.map(i => el('tr', {},
      conPersona ? el('td', {}, el('strong', {}, i.persona), el('span', { class: 'sotto' }, nomeSocieta(i.societa))) : null,
      el('td', {}, i.dal === i.al ? data(i.dal) : `${data(i.dal)} – ${data(i.al)}`),
      el('td', {}, i.nota || ''),
      el('td', {}, data(i.comunicata_il)),
      el('td', {}, i.ritirata_il ? el('span', { class: 'stato annullata' }, T.ritirata)
        : i.al < oggiS ? el('span', { class: 'stato annullata' }, T.passata)
        : el('span', { class: 'stato info' }, T.comunicata)),
      el('td', { class: 'azioni' }, !i.ritirata_il && i.al >= oggiS
        ? conConferma(T.ritira, T.conferma_ritira, async () => {
            try { await rpc('ritira_indisponibilita', { iid: i.id }); avviso(T.salvato); dopo(); } catch (e) { errore(e); }
          }, 'neg') : null)));
  }
  const intestIndisponibilita = conPersona =>
    [conPersona ? T.persona : null, T.periodo, T.nota_col, T.comunicata_il, T.stato_col, ''].filter(x => x !== null);

  // il collaboratore: comunica quando non è disponibile
  async function vistaDisponibilita(main) {
    const lista = await rpc('indisponibilita_elenco', { pid: profilo.persona.id });
    const dal = el('input', { type: 'date', required: true, min: oggi() });
    const al = el('input', { type: 'date', required: true, min: oggi() });
    dal.addEventListener('change', () => { al.min = dal.value; if (!al.value || al.value < dal.value) al.value = dal.value; });
    const nota = el('input', { type: 'text', maxlength: '300' });
    const msg = el('p', { class: 'msg', role: 'status' });
    const invia = el('button', { class: 'btn primary', type: 'submit' }, T.comunica);
    main.replaceChildren(
      el('div', { class: 'sezione-testa' }, el('h1', {}, T.sez_disponibilita)),
      el('div', { class: 'card' }, el('p', { class: 'nota-autonomo' }, T.autonomo_spiega_io)),
      el('form', { class: 'card', onsubmit: async e => {
        e.preventDefault();
        invia.disabled = true; msg.textContent = T.verifico; msg.className = 'msg';
        try {
          await rpc('comunica_indisponibilita', { dal: dal.value, al: al.value, nota: nota.value || null });
          avviso(T.comunicata_ok);
          mostraSezione();
        } catch (x) { msg.textContent = messaggioErrore(x); msg.className = 'msg err'; } finally { invia.disabled = false; }
      } },
        el('h3', {}, T.comunica_titolo),
        el('div', { class: 'modulo', style: 'margin-top:8px' },
          campo(T.disp_dal, dal), campo(T.disp_al, al), campo(T.nota_facoltativa, nota, null, 'largo')),
        el('div', { class: 'azioni-modulo' }, invia, msg)),
      el('div', { class: 'card' }, el('h3', {}, T.mie_comunicazioni),
        tabella(intestIndisponibilita(false), righeIndisponibilita(lista, false, () => mostraSezione()), T.nessuna_comunicazione)));
  }

  // l'ufficio personale: legge le comunicazioni, non c'è niente da approvare
  async function vistaIndisponibilita(main) {
    const lista = await rpc('indisponibilita_elenco', { pid: null });
    main.replaceChildren(
      el('div', { class: 'sezione-testa' },
        el('div', {}, el('h1', {}, T.sez_indisponibilita), el('p', { class: 'spiega' }, T.indisponibilita_spiega))),
      el('div', { class: 'card' }, tabella(intestIndisponibilita(true),
        righeIndisponibilita(lista, true, () => mostraSezione()), T.nessuna_comunicazione)));
  }

  // ============================================================ persone
  let elencoPersone = [];
  // tempo determinato: in evidenza negli ultimi 60 giorni, in rosso se già scaduto
  function contratto(p) {
    if (p.tipo_contratto !== 'determinato' || !p.scadenza_contratto) return null;
    const giorni = (new Date(p.scadenza_contratto + 'T00:00:00') - new Date(oggi() + 'T00:00:00')) / 86400000;
    const classe = giorni < 0 ? 'rifiutata' : giorni <= 60 ? 'richiesta' : 'info';
    return el('span', { class: 'stato ' + classe },
      (giorni < 0 ? T.td_scaduto : T.td_fino)(data(p.scadenza_contratto)));
  }
  let filtroPersoneSoc = '';
  async function vistaPersone(main) {
    elencoPersone = await rpc('persone_elenco');
    const lista = elencoPersone.filter(p => !filtroPersoneSoc || p.societa === filtroPersoneSoc);
    const riga = p => el('tr', { class: 'cliccabile', tabindex: '0',
      onclick: () => apriScheda(p), onkeydown: e => { if (e.key === 'Enter') apriScheda(p); } },
      el('td', {}, el('strong', {}, `${p.cognome} ${p.nome}`),
        p.collaboratore ? el('span', { class: 'sotto' },
            [p.qualifica, p.partita_iva ? `${T.partita_iva} ${p.partita_iva}` : null].filter(Boolean).join(' · ') || T.lavoro_autonomo)
        : p.qualifica ? el('span', { class: 'sotto' }, p.qualifica)
          : p.dipendente ? null : el('span', { class: 'sotto' }, p.ruoli.map(r => T['ruolo_' + r.ruolo]).join(', '))),
      el('td', {}, nomeSocieta(p.societa)),
      el('td', {}, p.email),
      el('td', {}, p.collegato ? el('span', { class: 'stato approvata' }, T.collegato)
                               : el('span', { class: 'stato info' }, T.da_invitare)),
      el('td', {}, p.attivo ? contratto(p) : el('span', { class: 'stato annullata' }, T.non_attivo)));
    // tre gruppi separati: i collaboratori esterni non si confondono con i dipendenti
    const gruppi = [
      { t: T.gruppo_dipendenti, persone: lista.filter(p => p.dipendente) },
      { t: T.gruppo_collaboratori, spiega: T.collaboratori_spiega, persone: lista.filter(p => p.collaboratore) },
      { t: T.gruppo_accessi, spiega: T.accessi_spiega, persone: lista.filter(p => !p.dipendente && !p.collaboratore) },
    ].filter(g => g.persone.length);
    main.replaceChildren(
      el('div', { class: 'sezione-testa' }, el('h1', {}, T.sez_persone),
        el('div', { class: 'strumenti' },
          selectFiltro(T.societa, T.tutte_aziende, filtroPersoneSoc, societa.filter(s => s.attiva).map(s => [s.id, s.nome]),
            v => { filtroPersoneSoc = v; mostraSezione(); }),
          gestore() ? el('button', { class: 'btn primary', type: 'button', onclick: () => apriScheda(null) }, T.nuova_persona) : null)),
      ...(gruppi.length ? gruppi.map(g => el('div', { class: 'card' },
        el('h3', {}, g.t), g.spiega ? el('p', { class: 'spiega' }, g.spiega) : null,
        tabella([T.persona, T.societa, T.email, T.accesso, g.persone[0].dipendente ? T.contratto : ''], g.persone.map(riga))))
        : [el('div', { class: 'card' }, el('p', { class: 'vuoto' }, T.nessuno))]));
  }

  function chiudiPannello() {
    const v = document.querySelector('.velo');
    if (v) v.remove();
    document.removeEventListener('keydown', escPannello);
  }
  function escPannello(e) { if (e.key === 'Escape') chiudiPannello(); }

  async function apriScheda(p) {
    chiudiPannello();
    const nuova = !p;
    const modifica = nuova ? gestore() : !!p.gestisci;
    p = p || { nome: '', cognome: '', email: '', societa: (societaPer('ufficio_personale')[0] || {}).id,
               dipendente: true, attivo: true, ore_settimana: [8, 8, 8, 8, 8, 0, 0], ruoli: [] };
    const corpo = el('div', {});
    const pannello = el('div', { class: 'pannello', role: 'dialog', 'aria-modal': 'true', 'aria-label': T.scheda },
      el('div', { class: 'pannello-testa' },
        el('h2', {}, nuova ? T.nuova_persona : `${p.cognome} ${p.nome}`),
        el('button', { class: 'btn piccolo', type: 'button', onclick: chiudiPannello }, T.chiudi)),
      corpo);
    const velo = el('div', { class: 'velo', onclick: e => { if (e.target === velo) chiudiPannello(); } }, pannello);
    document.body.append(velo);
    document.addEventListener('keydown', escPannello);

    // --- anagrafica
    const f = {
      cognome: el('input', { type: 'text', value: p.cognome, required: true, disabled: !modifica }),
      nome: el('input', { type: 'text', value: p.nome, required: true, disabled: !modifica }),
      email: el('input', { type: 'email', value: p.email, required: true, disabled: !modifica }),
      qualifica: el('input', { type: 'text', value: p.qualifica || '', maxlength: '80', disabled: !modifica }),
      societa: el('select', { disabled: !modifica }, el('option', { value: '' }, '–'),
        (modifica ? societaPer('ufficio_personale') : societa)
          .map(s => el('option', { value: s.id, selected: s.id === p.societa }, s.nome))),
      // dipendente / collaboratore esterno (lavoro autonomo) / solo accesso (consulente, direzione)
      rapporto: el('select', { disabled: !modifica }, ['dipendente', 'collaboratore', 'accesso'].map(v =>
        el('option', { value: v, selected: v === (p.collaboratore ? 'collaboratore' : p.dipendente ? 'dipendente' : 'accesso') },
          T['rapporto_' + v]))),
      partita_iva: el('input', { type: 'text', value: p.partita_iva || '', maxlength: '30',
        autocapitalize: 'characters', disabled: !modifica }),
      codice_fiscale: el('input', { type: 'text', value: p.codice_fiscale || '', maxlength: '16',
        autocapitalize: 'characters', disabled: !modifica }),
      numero_avs: el('input', { type: 'text', value: p.numero_avs || '', placeholder: '756.1234.5678.97', disabled: !modifica }),
      data_assunzione: el('input', { type: 'date', value: p.data_assunzione || '', disabled: !modifica }),
      data_cessazione: el('input', { type: 'date', value: p.data_cessazione || '', disabled: !modifica }),
      tipo_contratto: el('select', { disabled: !modifica }, el('option', { value: '' }, '–'),
        ['indeterminato', 'determinato'].map(t =>
          el('option', { value: t, selected: t === p.tipo_contratto }, T['tempo_' + t]))),
      scadenza_contratto: el('input', { type: 'date', value: p.scadenza_contratto || '', disabled: !modifica }),
      attivo: el('input', { type: 'checkbox', checked: p.attivo !== false, disabled: !modifica }),
      diritto: el('input', { type: 'number', step: '0.5', min: '0', value: p.diritto_ferie_annuo ?? '', disabled: !modifica }),
    };
    const ore = (p.ore_settimana || [8, 8, 8, 8, 8, 0, 0]).map((h, i) =>
      el('input', { type: 'number', min: '0', max: '24', step: '0.25', value: String(Number(h)),
        'aria-label': T.giorni_sett[i], disabled: !modifica }));
    const cCf = campo(T.codice_fiscale, f.codice_fiscale);
    const cAvs = campo(T.numero_avs, f.numero_avs);
    const perSocieta = () => { const acc = f.rapporto.value === 'accesso';
                               cCf.hidden = acc || (f.societa.value !== 'IT' && !f.codice_fiscale.value);
                               cAvs.hidden = acc || (f.societa.value !== 'CH' && !f.numero_avs.value); };
    f.societa.addEventListener('change', perSocieta);
    // la scadenza si vede (ed è obbligatoria) solo per il tempo determinato di un dipendente
    const cScadenza = campo(T.scadenza_contratto, f.scadenza_contratto);
    const perContratto = () => { const td = f.rapporto.value === 'dipendente' && f.tipo_contratto.value === 'determinato';
                                 cScadenza.hidden = !td; f.scadenza_contratto.required = td; };
    f.tipo_contratto.addEventListener('change', perContratto);
    // campi che dipendono dal rapporto: per il collaboratore esterno niente contratto da
    // dipendente, orario o ferie, e la nota che non c'è vincolo di subordinazione
    const cQualifica = campo(T.qualifica, f.qualifica);
    const cPiva = campo(T.partita_iva, f.partita_iva);
    const cAss = campo(T.assunzione, f.data_assunzione);
    const cCess = campo(T.cessazione, f.data_cessazione);
    const cContratto = campo(T.contratto, f.tipo_contratto);
    const cDiritto = campo(T.diritto, f.diritto);
    const cOrario = el('div', { class: 'campo largo' }, T.orario, el('div', { class: 'orario' },
      ore.map((i, k) => el('label', {}, T.giorni_sett[k], i))));
    const notaAutonomo = el('p', { class: 'nota-autonomo campo largo' }, T.autonomo_spiega);
    const perRapporto = () => {
      const r = f.rapporto.value, col = r === 'collaboratore', dip = r === 'dipendente';
      cQualifica.firstChild.textContent = col ? T.attivita : T.qualifica;
      cAss.firstChild.textContent = col ? T.inizio_collaborazione : T.assunzione;
      cCess.firstChild.textContent = col ? T.fine_collaborazione : T.cessazione;
      cPiva.hidden = !col; notaAutonomo.hidden = !col;
      cContratto.hidden = cDiritto.hidden = cOrario.hidden = !dip;
      cAss.hidden = cCess.hidden = r === 'accesso';
      perSocieta(); perContratto();
    };
    f.rapporto.addEventListener('change', perRapporto);
    perRapporto();
    const msg = el('p', { class: 'msg', role: 'status' });
    const formScheda = el('form', { class: 'card', onsubmit: async e => {
      e.preventDefault();
      msg.textContent = T.verifico; msg.className = 'msg';
      try {
        const id = await rpc('salva_persona', { dati: {
          id: p.id || null, cognome: f.cognome.value, nome: f.nome.value, email: f.email.value,
          qualifica: f.qualifica.value,
          societa: f.societa.value,
          dipendente: f.rapporto.value === 'dipendente', collaboratore: f.rapporto.value === 'collaboratore',
          partita_iva: f.rapporto.value === 'collaboratore' ? f.partita_iva.value : '',
          codice_fiscale: f.codice_fiscale.value, numero_avs: f.numero_avs.value,
          data_assunzione: f.data_assunzione.value, data_cessazione: f.data_cessazione.value,
          tipo_contratto: f.rapporto.value === 'dipendente' ? f.tipo_contratto.value : '',
          scadenza_contratto: f.rapporto.value === 'dipendente' && f.tipo_contratto.value === 'determinato'
            ? f.scadenza_contratto.value : '',
          attivo: f.attivo.checked, diritto_ferie_annuo: f.diritto.value,
          ore_settimana: ore.map(i => Number(i.value || 0)) } });
        avviso(T.salvato);
        elencoPersone = await rpc('persone_elenco');
        if (attuale() && attuale().id === 'persone') mostraSezione();
        const fresca = elencoPersone.find(x => x.id === id);
        if (fresca) apriScheda(fresca); else chiudiPannello();
      } catch (x) { msg.textContent = messaggioErrore(x); msg.className = 'msg err'; }
    } },
      el('h3', {}, T.scheda),
      el('div', { class: 'modulo', style: 'margin-top:10px' },
        campo(T.cognome, f.cognome), campo(T.nome, f.nome), campo(T.email, f.email),
        campo(T.rapporto, f.rapporto, null, 'largo'), notaAutonomo,
        cQualifica,
        campo(T.societa, f.societa), cPiva,
        cCf, cAvs, cAss,
        cContratto, cScadenza,
        cCess,
        el('label', { class: 'campo spunta' }, f.attivo, T.attivo),
        cDiritto,
        cOrario),
      modifica ? el('p', { class: 'spiega' }, T.disattiva_aiuto) : null,
      modifica ? el('div', { class: 'azioni-modulo' }, el('button', { class: 'btn primary', type: 'submit' }, T.salva_btn), msg) : null);
    corpo.append(formScheda);
    if (nuova) { f.cognome.focus(); return; }

    // --- accesso e ruoli
    const esitoInvito = el('p', { class: 'msg', role: 'status' });
    corpo.append(el('div', { class: 'card' },
      el('h3', {}, T.accesso),
      el('p', {}, p.collegato ? el('span', { class: 'stato approvata' }, T.collegato) : el('span', { class: 'stato info' }, T.da_invitare)),
      p.ruoli.length ? el('p', { class: 'spiega' }, `${T.ruoli}: ` + p.ruoli.map(r =>
        `${T['ruolo_' + r.ruolo]} (${r.societa ? nomeSocieta(r.societa) : T.tutte_societa})`).join(', ')) : null,
      modifica && !p.collegato && p.attivo ? el('div', { class: 'azioni-modulo' },
        el('button', { class: 'btn', type: 'button', onclick: async ev => {
          ev.target.disabled = true;
          esitoInvito.textContent = T.verifico; esitoInvito.className = 'msg';
          try {
            const { data: r, error } = await sb.functions.invoke('invita_personale',
              { body: { persona_id: p.id, redirectTo: location.origin + location.pathname } });
            if (error) throw error;
            esitoInvito.textContent = T['invito_' + r.esito] || T.invito_errore;
            esitoInvito.className = 'msg ' + (r.ok ? 'ok' : 'err');
          } catch (x) {
            esitoInvito.textContent = T.invito_errore; esitoInvito.className = 'msg err';
          } finally { ev.target.disabled = false; }
        } }, T.invita), esitoInvito) : null));

    // --- saldi (solo dipendenti) oppure indisponibilità comunicate (collaboratori esterni)
    if (p.dipendente) {
      const boxSaldi = el('div', { class: 'card' }, el('h3', {}, T.saldi), el('p', { class: 'carica' }, T.carico));
      corpo.append(boxSaldi);
      disegnaSaldi(p, boxSaldi, modifica);
    } else if (p.collaboratore) {
      const boxInd = el('div', { class: 'card' }, el('h3', {}, T.indisponibilita_persona), el('p', { class: 'carica' }, T.carico));
      corpo.append(boxInd);
      const disegna = async () => {
        let lista;
        try { lista = await rpc('indisponibilita_elenco', { pid: p.id }); } catch (e) { boxInd.lastChild.textContent = T.carica_errore; return; }
        boxInd.replaceChildren(el('h3', {}, T.indisponibilita_persona),
          tabella(intestIndisponibilita(false), righeIndisponibilita(lista, false, disegna), T.nessuna_comunicazione));
      };
      disegna();
    }
    // --- documenti
    const boxDoc = el('div', { class: 'card' }, el('h3', {}, T.documenti_persona), el('p', { class: 'carica' }, T.carico));
    corpo.append(boxDoc);
    disegnaDocumentiPersona(p, boxDoc);
  }

  async function disegnaSaldi(p, box, modifica) {
    let s;
    try { s = await rpc('saldi_persona', { pid: p.id }); } catch (e) { box.lastChild.textContent = T.carica_errore; return; }
    const soc = societa.find(x => x.id === p.societa) || {};
    const righe = s.storico.map(x => el('tr', {},
      el('td', {}, x.contatore === 'rol' ? T.saldo_rol : T.saldo_ferie),
      el('td', {}, data(x.al)),
      el('td', { class: 'num' }, num(x.anno_prec)), el('td', { class: 'num' }, num(x.maturato)),
      el('td', { class: 'num' }, num(x.goduto)), el('td', { class: 'num' }, el('strong', {}, num(x.saldo))),
      el('td', {}, T['fonte_' + x.fonte] || x.fonte, x.quadra === false ? el('span', { class: 'sotto', style: 'color:var(--neg)' }, T.non_quadra) : null)));
    const ultimi = s.ultimi.map(u => `${u.contatore === 'rol' ? T.saldo_rol : T.saldo_ferie}: ${quantita(u.disponibile, u.unita)} ${T.disponibili}`).join(' · ');
    const parti = [el('h3', {}, T.saldi), ultimi ? el('p', {}, el('strong', {}, ultimi)) : null,
      tabella([T.contatore, T.al_giorno, { t: T.anno_prec, c: 'num' }, { t: T.maturato, c: 'num' },
        { t: T.goduto, c: 'num' }, { t: T.valore, c: 'num' }, T.fonte], righe, T.nessun_saldo)];
    if (modifica) {
      const cont = el('select', {}, el('option', { value: 'ferie' }, T.saldo_ferie),
        soc.id === 'IT' ? el('option', { value: 'rol' }, T.saldo_rol) : null);
      const al = el('input', { type: 'date', value: oggi(), required: true });
      const val = el('input', { type: 'number', step: '0.01', required: true });
      const fonte = el('select', {}, ['iniziale', 'manuale', 'cedolino'].map(x => el('option', { value: x }, T['fonte_' + x])));
      const prec = el('input', { type: 'number', step: '0.01' });
      const mat = el('input', { type: 'number', step: '0.01' });
      const god = el('input', { type: 'number', step: '0.01' });
      const msg = el('p', { class: 'msg', role: 'status' });
      parti.push(el('form', { onsubmit: async e => {
        e.preventDefault();
        try {
          await rpc('salva_saldo', { pid: p.id, cont: cont.value, data_saldo: al.value, valore: Number(val.value),
            prec: prec.value === '' ? null : Number(prec.value), mat: mat.value === '' ? null : Number(mat.value),
            god: god.value === '' ? null : Number(god.value), origine: fonte.value, doc: null });
          avviso(T.salvato);
          disegnaSaldi(p, box, modifica);
        } catch (x) { msg.textContent = messaggioErrore(x); msg.className = 'msg err'; }
      } },
        el('h3', { style: 'margin-top:16px' }, T.nuovo_saldo),
        el('div', { class: 'modulo', style: 'margin-top:8px' },
          campo(T.contatore, cont), campo(T.al_giorno, al), campo(T.valore, val), campo(T.fonte, fonte),
          campo(T.anno_prec, prec), campo(T.maturato, mat), campo(T.goduto, god)),
        el('div', { class: 'azioni-modulo' }, el('button', { class: 'btn', type: 'submit' }, T.salva_btn), msg)));
    }
    box.replaceChildren(...parti.filter(Boolean));
  }

  async function disegnaDocumentiPersona(p, box) {
    let docs;
    try { docs = await rpc('documenti_elenco', { pid: p.id }); } catch (e) { box.lastChild.textContent = T.carica_errore; return; }
    box.replaceChildren(el('h3', {}, T.documenti_persona), elencoDocumenti(docs, false, () => disegnaDocumentiPersona(p, box)),
      moduloCarica([p], () => disegnaDocumentiPersona(p, box)));
  }

  // ========================================================== documenti
  function elencoDocumenti(docs, conPersona, dopo) {
    const righe = docs.map(d => el('tr', {},
      conPersona ? el('td', {}, d.persona) : null,
      el('td', {}, d.titolo, el('span', { class: 'sotto' }, T['cat_' + d.categoria] +
        (d.visibile_dipendente ? '' : ' · ' + T.nascosto))),
      el('td', {}, d.mese ? new Date(d.mese + 'T00:00:00').toLocaleDateString(loc(), { month: 'long', year: 'numeric' }) : data(d.caricato_il)),
      el('td', {}, d.visibile_dipendente ? (d.prima_apertura ? T.aperto_il(data(d.prima_apertura)) : T.mai_aperto) : '',
        d.presa_visione_richiesta ? el('span', { class: 'sotto' }, d.presa_visione_il ? T.presa_visione_il(data(d.presa_visione_il)) : T.da_leggere) : null),
      el('td', { class: 'azioni' },
        el('button', { class: 'btn piccolo', type: 'button', onclick: () => apriDocumento(d) }, T.apri),
        gestore() ? conConferma(T.togli, T.conferma_togli, async () => {
          try {
            const perc = await rpc('togli_documento', { doc: d.id });
            await sb.storage.from(C.BUCKET).remove([perc]);
            avviso(T.salvato);
            dopo();
          } catch (e) { errore(e); }
        }, 'neg') : null)));
    const intest = [T.titolo_doc, T.mese, '', ''];
    if (conPersona) intest.unshift(T.persona);
    return tabella(intest, righe, T.documenti_vuoto);
  }

  // carica un file per una delle persone elencate
  function moduloCarica(persone, dopo) {
    const scelte = persone.filter(x => x.gestisci || (consulente() && ha('consulente', x.societa) && x.dipendente));
    if (!scelte.length) return null;
    // collaboratore esterno: contratto, fatture, altro (mai cedolini, CU o regolamenti aziendali)
    const categoriePer = x => x && x.collaboratore ? ['contratto', 'fattura', 'altro']
      : gestore() ? ['cedolino', 'cu', 'contratto', 'policy', 'altro'] : ['cedolino', 'cu'];
    const selP = el('select', {}, scelte.map(x => el('option', { value: x.id }, `${x.cognome} ${x.nome}`)));
    const cat = el('select', {});
    const riempiCategorie = () => {
      const prima = cat.value;
      cat.replaceChildren(...categoriePer(scelte.find(x => x.id === selP.value)).map(c =>
        el('option', { value: c, selected: c === prima }, T['cat_' + c])));
    };
    riempiCategorie();
    const mese = el('select', {}, el('option', { value: '' }, '–'),
      mesi().map(m => el('option', { value: m.v, selected: m.v === mesi(14, 2)[3].v }, m.t)));
    const titolo = el('input', { type: 'text', maxlength: '120', required: true });
    const vis = el('input', { type: 'checkbox', checked: true, disabled: !gestore() });
    const visione = el('input', { type: 'checkbox', disabled: !gestore() });
    const file = el('input', { type: 'file', accept: 'application/pdf,image/jpeg,image/png', required: true });
    const msg = el('p', { class: 'msg', role: 'status' });
    let titoloToccato = false;
    titolo.addEventListener('input', () => { titoloToccato = true; });
    const proponiTitolo = () => {
      if (titoloToccato) return;
      const m = mese.value ? new Date(mese.value + 'T00:00:00').toLocaleDateString(loc(), { month: 'long', year: 'numeric' }) : '';
      titolo.value = [T['cat_' + cat.value], m].filter(Boolean).join(' ');
    };
    cat.addEventListener('change', proponiTitolo);
    mese.addEventListener('change', proponiTitolo);
    selP.addEventListener('change', () => { riempiCategorie(); proponiTitolo(); });
    proponiTitolo();
    const invia = el('button', { class: 'btn primary', type: 'submit' }, T.carica);
    return el('form', { onsubmit: async e => {
      e.preventDefault();
      const fl = file.files[0];
      if (!fl) return;
      if (fl.size > 10 * 1024 * 1024) { msg.textContent = T.file_troppo; msg.className = 'msg err'; return; }
      if (!['application/pdf', 'image/jpeg', 'image/png'].includes(fl.type)) { msg.textContent = T.file_tipo; msg.className = 'msg err'; return; }
      invia.disabled = true;
      msg.textContent = T.verifico; msg.className = 'msg';
      const est = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png' }[fl.type];
      const caso = Array.from(crypto.getRandomValues(new Uint8Array(4)), b => b.toString(16).padStart(2, '0')).join('');
      const percorso = `${selP.value}/${(mese.value || oggi()).slice(0, 7)}-${cat.value}-${caso}.${est}`;
      try {
        const { error } = await sb.storage.from(C.BUCKET).upload(percorso, fl, { contentType: fl.type, upsert: false });
        if (error) throw error;
        try {
          await rpc('registra_documento', { pid: selP.value, categoria_doc: cat.value, titolo_doc: titolo.value,
            percorso_file: percorso, mese_doc: mese.value || null, visibile: vis.checked, presa_visione: visione.checked });
        } catch (x) {
          await sb.storage.from(C.BUCKET).remove([percorso]);
          throw x;
        }
        avviso(T.caricato);
        dopo();
      } catch (x) {
        msg.textContent = messaggioErrore(x); msg.className = 'msg err';
      } finally { invia.disabled = false; }
    } },
      el('h3', { style: 'margin-top:16px' }, T.carica_documento),
      el('div', { class: 'modulo', style: 'margin-top:8px' },
        scelte.length > 1 ? campo(T.persona, selP) : null,
        campo(T.categoria, cat), campo(T.mese, mese), campo(T.titolo_doc, titolo),
        campo(T.file, file, null, 'largo'),
        el('label', { class: 'campo spunta' }, vis, T.visibile_dip),
        el('label', { class: 'campo spunta' }, visione, T.chiedi_visione)),
      el('div', { class: 'azioni-modulo' }, invia, msg));
  }

  // filtri della pagina Documenti: azienda, persona, anno e mese (restano finché la pagina è aperta)
  const filtriArchivio = { societa: '', persona: '', anno: '', mese: '' };
  const nomeMese = i => new Date(2026, i, 1).toLocaleDateString(loc(), { month: 'long' });
  function selectFiltro(etichetta, tutti, valore, opzioni, cambia) {
    return el('select', { class: 'filtro', 'aria-label': etichetta, onchange: e => cambia(e.target.value) },
      el('option', { value: '' }, tutti),
      opzioni.map(([v, t]) => el('option', { value: v, selected: v === valore }, t)));
  }
  async function vistaArchivio(main) {
    const [docs, persone] = await Promise.all([rpc('documenti_elenco', { pid: null }), rpc('persone_elenco')]);
    elencoPersone = persone;
    const conDocumenti = persone.filter(p => p.dipendente);
    const f = filtriArchivio;
    const imposta = (k, v) => { f[k] = v; if (k === 'societa') f.persona = ''; mostraSezione(); };
    const personeSoc = conDocumenti.filter(p => !f.societa || p.societa === f.societa);
    const anni = [...new Set(docs.map(d => (d.mese || '').slice(0, 4)).filter(Boolean))].sort().reverse();
    // i documenti senza mese (documenti d'identità, contratti vecchi) spariscono solo se si filtra per anno o mese
    const visibili = docs.filter(d => (!f.societa || d.societa === f.societa) && (!f.persona || d.persona_id === f.persona)
      && (!f.anno || (d.mese || '').startsWith(f.anno)) && (!f.mese || (d.mese || '').slice(5, 7) === f.mese));
    // i filtri stanno sopra l'elenco, sotto il box per caricare (chiesto da Franco)
    main.replaceChildren(
      el('div', { class: 'sezione-testa' }, el('h1', {}, T.sez_archivio)),
      el('div', { class: 'card' }, moduloCarica(conDocumenti, () => mostraSezione()) || el('p', { class: 'spiega' }, T.solo_lettura)),
      el('div', { class: 'card' },
        el('div', { class: 'filtri' },
          selectFiltro(T.societa, T.tutte_aziende, f.societa, societa.filter(s => s.attiva).map(s => [s.id, s.nome]), v => imposta('societa', v)),
          selectFiltro(T.persona, T.tutte_persone, f.persona, personeSoc.map(p => [p.id, `${p.cognome} ${p.nome}`]), v => imposta('persona', v)),
          selectFiltro(T.anno, T.tutti_anni, f.anno, anni.map(a => [a, a]), v => imposta('anno', v)),
          selectFiltro(T.mese, T.tutti_mesi, f.mese, Array.from({ length: 12 }, (_, i) => [String(i + 1).padStart(2, '0'), nomeMese(i)]),
            v => imposta('mese', v)),
          el('span', { class: 'spiega' }, T.n_documenti(visibili.length, docs.length))),
        elencoDocumenti(visibili, true, () => mostraSezione())));
  }

  // ========================================================== presenze
  let socPresenze = null, mesePresenze = null;
  async function vistaPresenze(main) {
    const ammesse = societaPer('ufficio_personale', 'consulente');
    if (!ammesse.length) { main.replaceChildren(el('p', { class: 'vuoto' }, T.nessuno)); return; }
    if (!ammesse.some(s => s.id === socPresenze)) {
      const mia = profilo.persona && ammesse.find(s => s.id === profilo.persona.societa);
      socPresenze = (mia || ammesse[0]).id;
    }
    if (!mesePresenze) {
      const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1);
      mesePresenze = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
    }
    const pr = await rpc('prospetto_presenze', { soc: socPresenze, mese: mesePresenze });
    const ident = r => r.codice_fiscale || r.numero_avs || '';
    const dettaglio = r => r.assenze.map(a => `${a.tipo} ${T.dal_al(data(a.dal), data(a.al))}` +
      (a.ore ? ` (${quantita(a.ore, 'ore')})` : a.mezza_giornata ? ` (${T.mezza.toLowerCase()})` : '') +
      (a.protocollo ? ` · ${a.protocollo}` : '')).join('; ');
    const colonne = [['ore_contratto', 'ore_contratto'], ['ore_festivita', 'festivita'], ['ore_ferie', 'ferie'],
      ['ore_permessi', 'permessi'], ['ore_malattia', 'malattia'], ['ore_congedi', 'congedi'], ['ore_altre', 'altre'],
      ['ore_lavorate', 'lavorate']];
    const righe = pr.righe.map(r => el('tr', {},
      el('td', {}, el('strong', {}, `${r.cognome} ${r.nome}`), el('span', { class: 'sotto' }, ident(r)),
        Number(r.in_attesa) ? el('span', { class: 'stato richiesta' }, T.in_attesa(Number(r.in_attesa))) : null),
      colonne.map(([, k]) => el('td', { class: 'num' }, num(r[k]))),
      el('td', {}, el('span', { class: 'sotto' }, dettaglio(r)))));
    const esporta = () => {
      const n = v => (v == null ? '' : (L === 'it' ? String(Number(v)).replace('.', ',') : String(Number(v))));
      const csv = [[T.cognome, T.nome, socPresenze === 'CH' ? T.numero_avs : T.codice_fiscale,
        ...colonne.map(([t]) => T[t]), T.dettaglio]];
      for (const r of pr.righe) csv.push([r.cognome, r.nome, ident(r), ...colonne.map(([, k]) => n(r[k])), dettaglio(r)]);
      scaricaCsv(`presenze-${socPresenze}-${mesePresenze.slice(0, 7)}.csv`, csv);
    };
    main.replaceChildren(
      el('div', { class: 'sezione-testa' },
        el('div', {}, el('h1', {}, T.sez_presenze), el('p', { class: 'spiega' }, T.presenze_spiega)),
        el('div', { class: 'strumenti' },
          ammesse.length > 1 ? el('select', { class: 'filtro', 'aria-label': T.societa,
            onchange: e => { socPresenze = e.target.value; mostraSezione(); } },
            ammesse.map(s => el('option', { value: s.id, selected: s.id === socPresenze }, s.nome))) : null,
          selectMese(mesePresenze, e => { mesePresenze = e.target.value; mostraSezione(); }),
          el('button', { class: 'btn', type: 'button', onclick: esporta, disabled: !pr.righe.length }, T.esporta))),
      el('div', { class: 'card' }, tabella([T.persona, ...colonne.map(([t]) => ({ t: T[t], c: 'num' })), T.dettaglio], righe)));
  }
  function scaricaCsv(nome, righe) {
    const cella = c => { const s = c == null ? '' : String(c); return /[;"\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const testo = '﻿' + righe.map(r => r.map(cella).join(';')).join('\r\n');
    const url = URL.createObjectURL(new Blob([testo], { type: 'text/csv;charset=utf-8' }));
    const a = el('a', { href: url, download: nome });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  // ========================================================= riepilogo
  let meseRiepilogo = null;
  async function vistaRiepilogo(main) {
    if (!meseRiepilogo) meseRiepilogo = meseCorrente();
    const r = await rpc('riepilogo_direzione', { mese: meseRiepilogo });
    const righe = r.persone.map(x => el('tr', {},
      el('td', {}, nomeSocieta(x.societa)), el('td', {}, x.persona),
      el('td', { class: 'num' }, num(x.ore_contratto)), el('td', { class: 'num' }, num(x.ore_lavorate)),
      el('td', { class: 'num' }, num(x.ferie_permessi)), el('td', { class: 'num' }, num(x.altre_assenze)),
      el('td', { class: 'num' }, num(x.ferie_residue)), el('td', { class: 'num' }, num(x.permessi_residui))));
    main.replaceChildren(
      el('div', { class: 'sezione-testa' },
        el('div', {}, el('h1', {}, T.sez_riepilogo), el('p', { class: 'spiega' }, T.riepilogo_spiega)),
        el('div', { class: 'strumenti' }, selectMese(meseRiepilogo, e => { meseRiepilogo = e.target.value; mostraSezione(); }))),
      el('div', { class: 'card' }, tabella([T.societa, T.persona, { t: T.ore_contratto, c: 'num' }, { t: T.ore_lavorate, c: 'num' },
        { t: T.ferie_permessi, c: 'num' }, { t: T.altre_assenze, c: 'num' }, { t: T.ferie_residue, c: 'num' },
        { t: T.permessi_residui, c: 'num' }], righe)));
  }

  // ============================================================ avvio
  let avviata = false;
  window.avviaApp = async function (p) {
    A = window.ACCESSO;
    sb = A.sb;
    db = sb.schema('hr');
    profilo = { persona: p.persona || null, ruoli: p.ruoli || [] };
    try { societa = await rpc('societa_elenco'); } catch (e) { societa = []; }
    // lingua: quella scelta, se no quella della società della persona
    L = A.lingua();
    if (!A.linguaScelta() && profilo.persona) {
      const s = societa.find(x => x.id === profilo.persona.societa);
      if (s && (s.lingua === 'it' || s.lingua === 'en')) L = s.lingua;
    }
    T = window.TESTI[L];
    $('testata').hidden = false;
    $('app').hidden = false;
    $('lingua').onclick = () => {
      L = L === 'it' ? 'en' : 'it';
      A.impostaLingua(L);
      mostraSezione();
    };
    $('esci').onclick = () => A.esci();
    if (!avviata) window.addEventListener('hashchange', () => { chiudiPannello(); mostraSezione(); });
    avviata = true;
    await contaDaDecidere();
    mostraSezione();
  };
})();
