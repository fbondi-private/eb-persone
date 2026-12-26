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

  const $ = id => document.getElementById(id);

  // ------------------------------------------------------------ strumenti
  // icona della trasferta (17/12/2026, Franco: «qualcosa di più connesso con un evento» al posto dell'aereo):
  // il badge con il cordino degli eventi, pieno, con la persona e le righe ritagliate
  function iconaBadge() {
    const NS = 'http://www.w3.org/2000/svg';
    const s = document.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'icona-badge'); s.setAttribute('aria-hidden', 'true');
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('fill', 'currentColor'); p.setAttribute('fill-rule', 'evenodd');
    p.setAttribute('d', 'M7 .5h2.6L12 4l2.4-3.5H17l-3.8 5h-2.4ZM10 5.5h4V8h-4Z'
      + 'M5 8h14a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2Z'
      + 'M10.6 13a2.1 2.1 0 1 0-4.2 0a2.1 2.1 0 1 0 4.2 0Z'
      + 'M5.3 20.2c0-2.1 1.5-3.4 3.2-3.4s3.2 1.3 3.2 3.4Z'
      + 'M13.2 11.6h5.6v1.7h-5.6ZM13.2 14.9h5.6v1.7h-5.6ZM13.2 18.2h3.8v1.7h-3.8Z');
    s.appendChild(p);
    return s;
  }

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
  // sostituisce il contenuto di un elemento saltando le parti vuote (con replaceChildren un null
  // diventava la scritta «null» nella pagina)
  const metti = (nodo, ...figli) => nodo.replaceChildren(...figli.flat().filter(x => x != null && x !== false));
  const loc = () => (L === 'it' ? 'it-IT' : 'en-GB');
  const data = d => {
    if (!d) return '';
    const x = new Date(String(d).length === 10 ? d + 'T00:00:00' : d);
    return x.toLocaleDateString(loc(), { day: '2-digit', month: '2-digit', year: 'numeric' });
  };
  const num = n => (n == null || n === '' ? '–'
    : new Intl.NumberFormat(loc(), { maximumFractionDigits: 2 }).format(Number(n)));
  // la data di oggi nel fuso del browser (con toISOString, dopo mezzanotte risultava ancora ieri)
  const oggi = () => { const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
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

  // inCorso: chiamate in volo (il controllo delle novità non ridisegna la pagina a metà di un'azione)
  let inCorso = 0;
  async function rpc(nome, args) {
    const conta = nome !== 'ultima_modifica';
    if (conta) inCorso++;
    try {
      const { data: d, error } = await db.rpc(nome, args || {});
      if (error) throw error;
      return d;
    } finally { if (conta) inCorso--; }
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
    if (/partita_iva_check/.test(m)) return T.err_partita_iva_non_valida;
    if (/persone_numero_avs_key/.test(m)) return T.err_avs_usato;
    if (/persone_numero_ni_key/.test(m)) return T.err_ni_usato;
    if (/persone_numero_ssn_key/.test(m)) return T.err_ssn_usato;
    if (/spese_check/.test(m)) return T.err_spesa_incompleta;
    if (/commesse_codice_check/.test(m)) return T.codice_aiuto;
    if (/commesse_codice_key/.test(m)) return T.err_codice_usato;
    if (/veicoli_.*check/.test(m)) return T.err_veicolo;
    if (/row-level security|permission denied/.test(m)) return T.err_non_autorizzato;
    return T.err_generico;
  }
  let timerAvviso = null;
  // azione: { testo, fai }, un pulsante nell'avviso (per esempio «Annulla»), che allora resta 10 secondi
  function avviso(testo, errore, azione) {
    const a = $('avviso');
    metti(a, el('span', {}, testo), azione ? el('button', { type: 'button', onclick: () => { a.hidden = true; azione.fai(); } }, azione.testo) : null);
    a.className = 'avviso' + (errore ? ' err' : '') + (azione ? ' con-azione' : '');
    a.hidden = false;
    clearTimeout(timerAvviso);
    timerAvviso = setTimeout(() => { a.hidden = true; }, azione ? 10000 : errore ? 7000 : 3500);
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

  // ---------------------------------------------- identificativi fiscali
  // Gli stessi controlli del database (migrazione 17), qui solo per avvisare
  // subito: il database ricontrolla comunque. Ognuno restituisce il codice
  // ripulito, '' se il campo è vuoto, null se il codice è sbagliato.
  const ID = {
    codice_fiscale(v) {
      const x = v.replace(/\s/g, '').toUpperCase();
      if (!x) return '';
      if (!/^[A-Z]{6}[0-9LMNPQRSTUV]{2}[ABCDEHLMPRST][0-9LMNPQRSTUV]{2}[A-Z][0-9LMNPQRSTUV]{3}[A-Z]$/.test(x)) return null;
      const dispari = [1, 0, 5, 7, 9, 13, 15, 17, 19, 21, 2, 4, 18, 20, 11, 3, 6, 8, 12, 14, 16, 10, 22, 25, 24, 23];
      let s = 0;
      for (let i = 0; i < 15; i++) {
        const k = /[0-9]/.test(x[i]) ? Number(x[i]) : x.charCodeAt(i) - 65;
        s += i % 2 === 0 ? dispari[k] : k;
      }
      return String.fromCharCode(65 + s % 26) === x[15] ? x : null;
    },
    numero_avs(v) {
      if (!v.trim()) return '';
      const d = v.replace(/[^0-9]/g, '');
      if (d.length !== 13 || !d.startsWith('756')) return null;
      let s = 0;
      for (let i = 0; i < 12; i++) s += Number(d[i]) * (i % 2 === 0 ? 1 : 3);
      if ((10 - s % 10) % 10 !== Number(d[12])) return null;
      return `${d.slice(0, 3)}.${d.slice(3, 7)}.${d.slice(7, 11)}.${d.slice(11)}`;
    },
    numero_ni(v) {
      const x = v.replace(/[\s-]/g, '').toUpperCase();
      if (!x) return '';
      return /^[A-CEGHJ-PR-TW-Z][A-CEGHJ-NPR-TW-Z][0-9]{6}[A-D]$/.test(x)
        && !['BG', 'GB', 'KN', 'NK', 'NT', 'TN', 'ZZ'].includes(x.slice(0, 2)) ? x : null;
    },
    numero_ssn(v) {
      if (!v.trim()) return '';
      const d = v.replace(/[^0-9]/g, '');
      if (d.length !== 9) return null;
      const a = Number(d.slice(0, 3)), g = Number(d.slice(3, 5)), n = Number(d.slice(5));
      const ok = a >= 900   // ITIN
        ? (g >= 50 && g <= 65) || (g >= 70 && g <= 88) || (g >= 90 && g <= 92) || (g >= 94 && g <= 99)
        : a !== 0 && a !== 666 && g !== 0 && n !== 0;
      return ok ? `${d.slice(0, 3)}-${d.slice(3, 5)}-${d.slice(5)}` : null;
    },
    // partita IVA / VAT: riconosciuta dal formato, non dalla società
    partita_iva(v) {
      const x = v.replace(/[\s.\-/]/g, '').toUpperCase();
      if (!x) return '';
      let m;
      if ((m = /^CHE([0-9]{9})(MWST|TVA|IVA|VAT)?$/.exec(x))) {   // Svizzera, modulo 11
        const d = m[1], pesi = [5, 4, 3, 2, 7, 6, 5, 4];
        let s = 0; for (let i = 0; i < 8; i++) s += Number(d[i]) * pesi[i];
        let c = 11 - s % 11; if (c === 11) c = 0;
        return c !== 10 && c === Number(d[8]) ? `CHE-${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}` : null;
      }
      if (/^(IT)?[0-9]{11}$/.test(x)) {                            // Italia
        const d = x.slice(-11);
        let s = 0;
        for (let i = 0; i < 10; i++) { let p = Number(d[i]); if (i % 2 === 1) { p *= 2; if (p > 9) p -= 9; } s += p; }
        return (10 - s % 10) % 10 === Number(d[10]) ? d : null;
      }
      if (/^GB([0-9]{9}|[0-9]{12})$/.test(x)) {                    // Regno Unito, modulo 97
        const d = x.slice(2, 11);
        let s = 0; for (let i = 0; i < 7; i++) s += Number(d[i]) * (8 - i);
        s += Number(d.slice(7, 9));
        return s % 97 === 0 || (s + 55) % 97 === 0 ? x : null;
      }
      if (/^GB(GD|HA)[0-9]{3}$/.test(x) || /^[0-9]{10}$/.test(x)) return x;   // enti pubblici UK, UTR
      if (/^[0-9]{9}$/.test(x)) {                                   // Stati Uniti, EIN
        return [0, 7, 8, 9, 17, 18, 19, 28, 29, 49, 69, 70, 78, 79, 89, 96, 97].includes(Number(x.slice(0, 2)))
          ? null : `${x.slice(0, 2)}-${x.slice(2)}`;
      }
      if (/^(AT|BE|BG|CY|CZ|DE|DK|EE|EL|ES|FI|FR|HR|HU|IE|LT|LU|LV|MT|NL|PL|PT|RO|SE|SI|SK|XI)[0-9A-Z+*]{2,12}$/.test(x)) return x;
      return v.replace(/\s/g, '').toUpperCase();                    // formato sconosciuto: com'è
    },
  };
  // gli stessi messaggi degli errori del database
  const ERR_ID = { codice_fiscale: 'err_cf_non_valido', numero_avs: 'err_avs_non_valido', numero_ni: 'err_ni_non_valido',
                   numero_ssn: 'err_ssn_non_valido', partita_iva: 'err_partita_iva_non_valida' };
  // il codice da mostrare accanto al nome (l'SSN solo con le ultime quattro cifre)
  const ssnCoperto = s => (s ? '•••-••-' + s.slice(-4) : '');
  const identificativo = p => p.codice_fiscale || p.numero_avs || p.numero_ni || ssnCoperto(p.numero_ssn);
  // un campo con il controllo in diretta: all'uscita il codice si ripulisce o si segnala
  function campoCodice(etichetta, input, chiave, originale, aiuto) {
    const errore = el('span', { class: 'aiuto errore', role: 'alert', hidden: true });
    const controlla = ripulisci => {
      const v = input.value, ok = ID[chiave](v);
      // un codice vecchio non cambiato non si ricontrolla (come nel database)
      const sbagliato = ok === null && v.trim() !== (originale || '');
      input.setCustomValidity(sbagliato ? T[ERR_ID[chiave]] : '');
      errore.textContent = sbagliato ? T[ERR_ID[chiave]] : '';
      errore.hidden = !sbagliato;
      input.classList.toggle('errato', sbagliato);
      if (ripulisci && ok) input.value = ok;
    };
    input.addEventListener('input', () => { if (!errore.hidden) controlla(false); });
    input.addEventListener('change', () => controlla(true));
    const c = campo(etichetta, input, aiuto);
    c.append(errore);
    return c;
  }
  // schede: sul telefono ogni riga diventa una scheda, con i pulsanti sempre visibili (26/12/2026); il nome della
  // colonna passa nella cella (data-t) perché l'intestazione lì non si vede
  function aSchede(intest, righe) {
    for (const tr of righe) {
      if (tr.children.length !== intest.length) continue;
      intest.forEach((h, i) => { const t = typeof h === 'string' ? h : h.nudo ? '' : h.t; if (t && i) tr.children[i].dataset.t = t; });
    }
    return righe;
  }
  const tabellaSchede = (intest, righe, vuoto) => {
    const x = tabella(intest, aSchede(intest, righe), vuoto);
    x.classList.add('a-schede');
    return x;
  };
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
  // sponsor licence UK (migrazione 39): la società lo dice in societa_elenco; la gestiscono l'ufficio personale e il
  // ruolo «sponsor» (il Level 1 user), solo per quella società
  const CAT_SPONSOR = ['immigrazione', 'diritto_lavoro', 'job_description', 'qualifiche', 'selezione', 'pagamenti', 'diritti'];
  const socSponsor = id => !!(societa.find(s => s.id === id) || {}).sponsor;
  const puoSponsor = () => societa.some(s => s.attiva && s.sponsor && (ha('ufficio_personale', s.id) || ha('sponsor', s.id)));
  const mieiDati = () => dipendente() && !!profilo.persona && socSponsor(profilo.persona.societa);
  const societaPer = (...ruoli) => societa.filter(s => s.attiva && profilo.ruoli.some(x =>
    ruoli.includes(x.ruolo) && (x.societa == null || x.societa === s.id)));
  const nomeSocieta = id => (societa.find(s => s.id === id) || {}).nome || id || '–';
  // nome di un tipo di assenza nella lingua della pagina: dal codice, oppure (dove il server
  // manda solo il nome, come nel prospetto presenze) riconoscendo il nome del database
  const nomeTipo = (id, nome) => {
    for (const l of id ? [] : ['it', 'en']) {
      const m = window.TESTI[l].tipi_assenza;
      id = Object.keys(m).find(x => m[x] === nome);
      if (id) break;
    }
    return (id && T.tipi_assenza[id]) || nome || id || '';
  };

  // ------------------------------------------------------------- sezioni
  // Ogni sezione sta in un'area: «mio» (le proprie pagine) o «gestione» (gestire gli altri). Chi le ha
  // entrambe (ufficio personale e direzione che sono anche dipendenti) passa dall'una all'altra con
  // l'interruttore in testata e vede solo le schede dell'area in cui si trova; chi ne ha una sola non vede
  // l'interruttore (chiesto da Franco il 3/12/2026, proposta B).
  const SEZIONI = [
    // ordine dell'area personale deciso da Franco il 19/12/2026
    // «Oggi» (26/12/2026) al posto della timbratura: per tutti, e si apre sempre per prima
    { id: 'oggi', area: 'mio', t: 'sez_oggi', se: () => dipendente() || collaboratore(), vista: vistaOggi },
    { id: 'disponibilita', area: 'mio', t: 'sez_disponibilita', se: collaboratore, vista: vistaDisponibilita },
    // calendario per tutti, dipendenti e collaboratori (Franco, 16/12/2026), con le trasferte (migrazione 50)
    { id: 'colleghi', area: 'mio', t: 'sez_colleghi', se: () => dipendente() || collaboratore(), vista: vistaColleghi },
    // le proprie trasferte (migrazione 50) in una pagina loro, come «Le mie assenze» (Franco, 16/12/2026)
    { id: 'trasferte', area: 'mio', t: 'sez_trasferte', se: () => dipendente() || collaboratore(), vista: vistaTrasferte },
    { id: 'assenze', area: 'mio', t: 'sez_assenze', se: dipendente, vista: vistaAssenze },
    // note spese: le proprie (dipendenti e direzione) e quelle di tutti (ufficio personale, consulente)
    { id: 'spese', area: 'mio', t: 'sez_spese', se: () => puoNoteSpese(), vista: vistaSpese },
    { id: 'documenti', area: 'mio', t: 'sez_documenti', se: () => dipendente() || collaboratore(), vista: vistaDocumenti },
    // le proprie ore: non per chi le ha nascoste dall'ufficio (SA di norma, migrazione 50)
    { id: 'ore', area: 'mio', t: 'sez_ore', se: () => dipendente() && oreVisibili(), vista: vistaOre },
    // sponsor licence UK (migrazione 39): recapiti con lo storico e dati del visto, per i dipendenti della società sponsor
    { id: 'mieidati', area: 'mio', t: 'sez_miei_dati', se: () => mieiDati(), vista: vistaMieiDati },
    // la voce «Altro» della barra in basso, solo sul telefono
    { id: 'altro', area: 'mio', t: 'fondo_altro', telefono: true, se: () => dipendente() || collaboratore(), vista: vistaAltro },
    // area «Gestione» (26/12/2026, dal modello mockup-gestione.html scelto da Franco): poche voci di menu, una per lavoro;
    // le sezioni della stessa voce (gruppo) sono schede in cima alla pagina. Gli indirizzi di prima (#richieste…) valgono ancora.
    { id: 'fare', area: 'gestione', gruppo: 'fare', t: 'sez_fare', se: () => gestore() || puoSponsor(), vista: vistaFare },
    { id: 'calendario', area: 'gestione', gruppo: 'calendario', t: 'sez_calendario', se: () => gestore() || consulente(), vista: vistaCalendario },
    { id: 'richieste', area: 'gestione', gruppo: 'calendario', t: 'sez_richieste', se: () => gestore() || consulente(), vista: vistaRichieste },
    { id: 'indisponibilita', area: 'gestione', gruppo: 'calendario', t: 'sez_indisponibilita', se: gestore, vista: vistaIndisponibilita },
    { id: 'persone', area: 'gestione', gruppo: 'persone', t: 'sez_persone', se: () => gestore() || consulente(), vista: vistaPersone },
    { id: 'archivio', area: 'gestione', gruppo: 'persone', t: 'sez_archivio', se: () => gestore() || consulente(), vista: vistaArchivio },
    { id: 'note', area: 'gestione', gruppo: 'note', t: 'note_da_approvare', se: () => gestore() || consulente(), vista: m => vistaNoteUfficio(m, 'da_approvare') },
    { id: 'rimborsi', area: 'gestione', gruppo: 'note', t: 'note_da_rimborsare', se: gestore, vista: m => vistaNoteUfficio(m, 'da_rimborsare') },
    { id: 'notetutte', area: 'gestione', gruppo: 'note', t: 'note_tutte', se: gestore, vista: m => vistaNoteUfficio(m, 'tutte') },
    { id: 'commesse', area: 'gestione', gruppo: 'note', t: 'sez_commesse', se: () => gestore() || ha('direzione'), vista: vistaCommesse },
    { id: 'preferenze', area: 'gestione', gruppo: 'note', t: 'sez_preferenze', se: gestore, vista: vistaPreferenzeSpese },
    { id: 'presenze', area: 'gestione', gruppo: 'presenze', t: 'sez_presenze', se: () => gestore() || consulente(), vista: vistaPresenze },
    { id: 'sponsor', area: 'gestione', gruppo: 'sponsor', t: 'sez_fare', se: () => puoSponsor(), vista: vistaSponsor },
    { id: 'lavoratori', area: 'gestione', gruppo: 'sponsor', t: 'sez_persone', se: () => puoSponsor(), vista: vistaLavoratori },
    { id: 'licenza', area: 'gestione', gruppo: 'sponsor', t: 'sez_licenza', se: () => puoSponsor(), vista: vistaLicenza },
    { id: 'obblighi', area: 'gestione', gruppo: 'sponsor', t: 'sez_obblighi', se: () => puoSponsor(), vista: vistaObblighi },
    { id: 'riepilogo', area: 'gestione', gruppo: 'riepilogo', t: 'sez_riepilogo', se: () => ha('direzione'), vista: vistaRiepilogo },
    // le voci che non stanno nella barra in basso, solo sul telefono
    { id: 'menu', area: 'gestione', t: 'fondo_altro', telefono: true, se: () => vociGestione().length > 5, vista: vistaMenu },
  ];
  // le voci del menu di Gestione, nell'ordine di chi le usa; ognuna apre la sua prima sezione
  const VOCI = { fare: 'sez_fare', calendario: 'sez_calendario', persone: 'sez_persone', note: 'sez_spese_g', presenze: 'sez_presenze',
    sponsor: 'sez_sponsor', riepilogo: 'sez_riepilogo' };
  const sezioniVoce = g => SEZIONI.filter(s => s.gruppo === g && s.se());
  function vociGestione() {
    const soloSponsor = puoSponsor() && societaPer('ufficio_personale').every(s => s.sponsor);
    const ordine = !gestore() ? ['riepilogo', 'fare', 'sponsor', 'presenze', 'calendario', 'persone', 'note']
      : soloSponsor ? ['fare', 'sponsor', 'persone', 'calendario', 'note', 'presenze', 'riepilogo']
        : ['fare', 'calendario', 'persone', 'note', 'presenze', 'sponsor', 'riepilogo'];
    return ordine.map(g => [g, sezioniVoce(g)]).filter(([, s]) => s.length).map(([g, s]) => {
      const sola = s.length === 1 && s[0].id !== g;   // per la sola direzione, di «Spese» restano le commesse
      return { id: s[0].id, gruppo: g, icona: sola ? s[0].id : g, nome: T[sola ? s[0].t : VOCI[g]] };
    });
  }
  const visibili = () => SEZIONI.filter(s => s.se());
  // si apre sempre su «Oggi»; chi non ce l'ha (solo accesso alla gestione) sulla prima voce del suo menu
  const chiaveUltima = area => 'eb-hr-ultima-' + (profilo.persona ? profilo.persona.id : 'x') + '-' + area;
  const leggiUltima = area => { try { return localStorage.getItem(chiaveUltima(area)); } catch (e) { return null; } };
  const ricordaUltima = s => { try { localStorage.setItem(chiaveUltima(s.area), s.id); } catch (e) { /* comodità */ } };
  function attuale() {
    const v = visibili(), trova = id => v.find(s => s.id === id);
    return trova(location.hash.slice(1)) || trova('oggi') || trova((vociGestione()[0] || {}).id) || v[0];
  }
  // «Gestione» si apre sempre su «Da fare» (o sulla prima voce del menu), «Per me» dove la si era lasciata
  function vaiArea(area) {
    const v = visibili().filter(s => s.area === area);
    const u = area === 'gestione' ? (vociGestione()[0] || {}).id : leggiUltima(area);
    const s = v.find(x => x.id === u) || v[0];
    if (s) location.hash = s.id;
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
    metti(nav, );
    const att = attuale();
    if (att) ricordaUltima(att);
    // interruttore «Per me / Gestione»: solo per chi ha sezioni in tutte e due le aree
    const sw = $('aree');
    const aree = [...new Set(visibili().map(s => s.area))];
    sw.hidden = aree.length < 2;
    sw.setAttribute('aria-label', T.area);
    if (aree.length > 1) {
      const pendenti = quanteCose();
      metti(sw, ['mio', 'gestione'].map(a => {
        const b = el('button', { class: 'area-btn', type: 'button', 'aria-pressed': String(att && att.area === a),
          onclick: () => { if (!att || att.area !== a) vaiArea(a); } }, T['area_' + a]);
        if (a === 'gestione' && pendenti > 0) {
          b.append(el('span', { class: 'conta', title: T.da_decidere_n(pendenti) }, pendenti));
        }
        if (a === 'mio' && oreDaConfermare + noteDaConsegnare > 0) {
          b.append(el('span', { class: 'conta', title: [oreDaConfermare ? T.reg_mancano(oreDaConfermare) : null,
            noteDaConsegnare ? T.da_consegnare_titolo : null].filter(Boolean).join(' · ') }, oreDaConfermare + noteDaConsegnare));
        }
        return b;
      }));
    } else metti(sw, );
    nav.setAttribute('aria-label', aree.length > 1 && att ? T['area_' + att.area] : T.sezioni);
    const gest = !!att && att.area === 'gestione';
    const voci = gest ? vociGestione().map(v => ({ id: v.id, nome: v.nome, qui: v.gruppo === att.gruppo, conta: v.gruppo === 'fare' ? quanteCose() : 0,
      dice: T.da_decidere_n(quanteCose()) }))
      : visibili().filter(s => s.area === 'mio' && !s.telefono).map(s => ({ id: s.id, nome: T[s.t], qui: s === att,
        conta: s.id === 'spese' ? noteDaConsegnare : s.id === 'ore' ? oreDaConfermare : 0,
        dice: s.id === 'spese' ? T.da_consegnare_titolo : T.reg_mancano(oreDaConfermare) }));
    for (const v of voci) {
      const b = el('button', { class: 'scheda-btn', type: 'button', 'aria-current': v.qui ? 'page' : null,
        onclick: () => { location.hash = v.id; } }, v.nome);
      if (v.conta > 0) b.append(el('span', { class: 'conta', title: v.dice }, v.conta));
      nav.append(b);
    }
    // su uno schermo stretto le voci scorrono di lato: quella aperta resta in vista
    const qui = nav.querySelector('[aria-current]');
    if (qui && nav.scrollWidth > nav.clientWidth) nav.scrollLeft = qui.offsetLeft - nav.offsetLeft - (nav.clientWidth - qui.offsetWidth) / 2;
    disegnaFondo(att);
    disegnaPillola();
  }

  // le schede della voce di menu aperta (per esempio Calendario | Assenze | Indisponibilità): il titolo è quello della
  // voce, la spiegazione della sezione resta sotto le schede
  function schedeVoce(main, s) {
    const altre = s.gruppo ? sezioniVoce(s.gruppo) : [];
    if (altre.length < 2) return;
    let testa = main.querySelector('.sezione-testa');
    if (!testa) { testa = el('div', { class: 'sezione-testa' }, el('h1', {})); main.prepend(testa); }
    const h1 = testa.querySelector('h1');
    if (h1) h1.textContent = T[VOCI[s.gruppo]];
    const conta = { note: cose ? cose.voci.filter(v => ['nota', 'tariffa'].includes(v.tipo)).length : 0,
      richieste: cose ? cose.voci.filter(v => ['richiesta', 'rinuncia', 'straordinario', 'certificato'].includes(v.tipo)).length : 0 };
    const barra = el('nav', { class: 'ditte sotto-voci', 'aria-label': T[VOCI[s.gruppo]] }, altre.map(x => el('button', { type: 'button',
      'aria-current': x === s ? 'page' : null, onclick: () => { if (x !== s) location.hash = x.id; } }, T[x.t],
      conta[x.id] ? el('span', { class: 'conta' }, conta[x.id]) : null)));
    const vecchia = main.querySelector('.sotto-voci');
    if (vecchia) vecchia.replaceWith(barra);
    else {
      testa.after(barra);
      const sp = testa.querySelector('.spiega');
      if (sp) barra.after(sp);
    }
    const qui = barra.querySelector('[aria-current]');
    if (qui && barra.scrollWidth > barra.clientWidth) barra.scrollLeft = qui.offsetLeft - barra.offsetLeft - (barra.clientWidth - qui.offsetWidth) / 2;
  }

  // silenzioso: l'aggiornamento automatico, senza «Carico…» e restando allo stesso punto della pagina
  async function mostraSezione(o) {
    const silenzioso = !!(o && o.silenzioso);
    const segno = rpc('ultima_modifica').catch(() => null);
    if (silenzioso) await contaDaDecidere();
    const s = attuale();
    disegnaTestata();
    const main = $('app');
    const y = window.scrollY;
    if (!silenzioso) { metti(main, el('p', { class: 'carica' }, T.carico)); if (s) schedeVoce(main, s); }
    if (!s) { metti(main, el('p', { class: 'vuoto' }, T.motivo_non_autorizzato)); return; }
    try {
      await s.vista(main);
      if (attuale() === s) schedeVoce(main, s);
      if (silenzioso) window.scrollTo(0, y);
      else if (alModulo === s.id) { const m = main.querySelector('form.card'); if (m) m.scrollIntoView({ block: 'start' }); }
      alModulo = null;
      // la testata ha bisogno dello stato di chi timbra anche quando si apre un'altra pagina
      if (timbro() && !mioOggi) leggiOggi().then(ridisegnaStato).catch(() => { /* la testata resta senza */ });
    } catch (e) {
      metti(main, el('p', { class: 'vuoto' }, T.carica_errore));
      errore(e);
    }
    const v = await segno;
    if (v != null) segnoVisto = v;
    toccata = false;
    novita = false;
    striscia(false);
  }

  // ------------------------------------------------- aggiornamento automatico
  // La pagina si ridisegna da sola quando i dati cambiano altrove (un altro dispositivo, un'altra persona,
  // una correzione fatta dal database) e si ricarica quando esce una nuova versione del sito (chiesto da
  // Franco il 5/12/2026). Il segno è l'ultima riga del registro delle modifiche (hr.ultima_modifica,
  // migrazione 27): si controlla ogni 30 secondi, al ritorno sulla scheda e alla chiusura di un pannello.
  // Mai sotto le mani: con un pannello aperto o un'azione in corso si aspetta; se si è già scritto
  // qualcosa nella pagina compare la striscia «Aggiorna ora» e decide la persona.
  let segnoVisto = null, toccata = false, novita = false, nuovaVersione = false, lavori = 0;
  const sottoMano = () => !!document.querySelector('.velo') || inCorso > 0 || lavori > 0
    || !!(document.activeElement && document.activeElement.classList.contains('cerca'));   // sta cercando una persona
  // scrivere o scegliere qualcosa nella pagina (non nei pannelli): i filtri no, il loro valore resta
  ['input', 'change', 'drop'].forEach(t => document.addEventListener(t, e => {
    const x = e.target;
    if (x && x.closest && x.closest('#app') && !(x.classList && x.classList.contains('filtro'))) toccata = true;
  }, true));
  function striscia(mostra) {
    let b = document.querySelector('.striscia-novita');
    if (!mostra) { if (b) b.remove(); return; }
    if (!b) {
      b = el('div', { class: 'striscia-novita', role: 'status' });
      document.body.append(b);
    }
    metti(b, el('span', {}, nuovaVersione ? T.novita_versione : T.novita_dati),
      el('button', { class: 'btn piccolo', type: 'button',
        onclick: () => { if (nuovaVersione) location.reload(); else mostraSezione({ silenzioso: true }); } }, T.aggiorna_ora));
  }
  // con un pannello aperto o un'azione in corso (anche un proprio caricamento, che cambia i dati) si aspetta
  // senza dire niente; se nella pagina si è già scritto qualcosa decide la persona
  function applicaNovita() {
    if ((!novita && !nuovaVersione) || sottoMano()) { striscia(false); return; }
    if (toccata) { striscia(true); return; }
    if (nuovaVersione) { location.reload(); return; }
    mostraSezione({ silenzioso: true });
  }
  const pronta = () => segnoVisto != null && document.visibilityState === 'visible' &&
    !document.body.classList.contains('bloccato') && !$('app').hidden;
  let ultimoSegno = 0;
  async function controllaNovita(subito) {
    if (!pronta() || (!subito && Date.now() - ultimoSegno < 5000)) return;
    ultimoSegno = Date.now();
    let v;
    try { v = await rpc('ultima_modifica'); } catch (e) { return; }
    if (v != null && segnoVisto != null && v > segnoVisto) novita = true;
    applicaNovita();
  }
  // la versione del sito: i ?v= di script e fogli di stile (li mette pubblica.py); nella prova non ci sono
  const versioneDi = d => Array.from(d.querySelectorAll('script[src], link[href]'))
    .map(x => x.getAttribute('src') || x.getAttribute('href') || '').filter(u => u.includes('?v=')).sort().join(' ');
  const versioneQui = versioneDi(document);
  let ultimaVersione = 0;
  async function controllaVersione() {
    if (!versioneQui || nuovaVersione || !pronta() || Date.now() - ultimaVersione < 120000) return;
    ultimaVersione = Date.now();
    try {
      const r = await fetch(location.pathname, { cache: 'no-store' });
      if (!r.ok) return;
      const v = versioneDi(new DOMParser().parseFromString(await r.text(), 'text/html'));
      if (v && v !== versioneQui) { nuovaVersione = true; applicaNovita(); }
    } catch (e) { /* senza rete si riprova dopo */ }
  }
  function avviaControlli() {
    setInterval(() => { controllaNovita(); controllaVersione(); }, 30000);
    const torna = () => { controllaNovita(); controllaVersione(); };
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') torna(); });
    window.addEventListener('focus', torna);
  }
  async function contaDaDecidere() {
    // le settimane del registro delle ore ancora da confermare (SA, migrazione 30)
    if (registroPerMe()) {
      try { registroMio = await rpc('registro_mie'); oreDaConfermare = registroMio.attivo ? registroMio.da_confermare.length : 0; }
      catch (e) { oreDaConfermare = 0; }
    }
    // migrazione 53: le proprie note con spese dei mesi passati, dove la società ha un giorno di consegna
    if (puoNoteSpese()) {
      try { noteDaConsegnare = (await rpc('note_da_consegnare')).filter(x => x.scadenza).length; } catch (e) { noteDaConsegnare = 0; }
    }
    // le cose da fare della gestione arrivano dopo: la pagina non aspetta
    if (gestore() || puoSponsor()) {
      leggiCose(true).then(() => { disegnaTestata(); const s = attuale(); if (s && !$('app').querySelector('.carica')) schedeVoce($('app'), s); })
        .catch(() => { /* resta il conto di prima */ });
    }
  }

  // ======================================================= le mie assenze
  async function vistaAssenze(main) {
    const [d, certificati] = await Promise.all([rpc('le_mie_assenze'),
      rpc('certificati_elenco').catch(() => null)]);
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
    if (certificati) parti.push(cardCertificatiMiei(certificati));

    // In attesa: «Ritira». Approvata e non ancora iniziata: «Chiedi di rinunciare»
    // (decide l'ufficio personale, migrazione 21); intanto resta approvata.
    const righe = [];
    for (const r of d.richieste) {
      let azione = null, rigaRinuncia = null;
      if (r.stato === 'richiesta') {
        azione = conConferma(T.ritira_richiesta, T.conferma_ritira_richiesta, async () => {
          try { await rpc('annulla_richiesta', { rid: r.id }); avviso(T.richiesta_ritirata); mostraSezione(); }
          catch (e) { errore(e); }
        });
      } else if (r.stato === 'approvata' && !r.rinuncia_chiesta_il && r.dal > oggi() && !r.solo_ufficio) {
        const motivo = el('input', { type: 'text', maxlength: '300', placeholder: T.motivo_rinuncia, 'aria-label': T.motivo_rinuncia });
        const invia = el('button', { class: 'btn piccolo', type: 'button' }, T.invia_rinuncia);
        invia.addEventListener('click', async () => {
          invia.disabled = true;
          try {
            await rpc('chiedi_rinuncia', { rid: r.id, motivo: motivo.value.trim() || null });
            avviso(T.rinuncia_inviata); mostraSezione();
          } catch (e) { errore(e); invia.disabled = false; }
        });
        rigaRinuncia = el('tr', { hidden: true }, el('td', { colspan: '6' },
          el('div', { class: 'azioni-modulo' }, el('label', { class: 'campo', style: 'flex:1' }, motivo), invia,
            el('button', { class: 'btn piccolo', type: 'button', onclick: () => { rigaRinuncia.hidden = true; } }, T.chiudi))));
        azione = el('button', { class: 'btn piccolo', type: 'button',
          onclick: () => { rigaRinuncia.hidden = false; motivo.focus(); } }, T.chiedi_rinuncia);
      }
      righe.push(el('tr', {},
        el('td', {}, nomeTipo(r.tipo_id, r.tipo)),
        el('td', {}, periodo(r)),
        el('td', { class: 'num' }, quantita(r.durata, r.unita)),
        el('td', {}, stato(r.stato), r.stato === 'approvata' && r.rinuncia_chiesta_il
          ? el('span', { class: 'sotto' }, T.rinuncia_chiesta(data(r.rinuncia_chiesta_il))) : null),
        el('td', {}, r.nota_ufficio ? el('span', {}, el('span', { class: 'sotto' }, T.nota_ufficio), r.nota_ufficio) : (r.nota || '')),
        el('td', { class: 'azioni' }, azione)));
      if (rigaRinuncia) righe.push(rigaRinuncia);
    }
    parti.push(el('div', { class: 'card' }, el('h2', {}, T.le_mie_richieste),
      tabellaSchede([T.tipo, T.periodo, { t: T.quanto, c: 'num' }, T.stato, { t: T.nota_ufficio, nudo: true }, ''], righe)));
    metti(main, ...parti);
  }

  // modulo per chiedere un'assenza (per sé, o per «persona» se è l'ufficio: Gestione → Richieste → «Registra
  // un'assenza», con anche i tipi riservati all'ufficio come l'assenza ingiustificata, migrazione 33)
  function moduloRichiesta(tipi, persona, dopo, titolo) {
    const selTipo = el('select', {}, tipi.map(t => el('option', { value: t.id }, nomeTipo(t.id, t.nome))));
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
      aiuto.textContent = t.solo_ufficio ? T.solo_ufficio_aiuto
        : t.giustificativo === 'certificato' ? T.certificato_aiuto
        : t.giustificativo === 'fit_note' ? T.fit_note_aiuto
        : t.max_giorni != null || t.max_giorni_anno != null ? T.massimo_aiuto(t.max_giorni != null ? num(t.max_giorni) : null,
            t.max_giorni_anno != null ? num(t.max_giorni_anno) : null) : '';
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
        // migrazione 52: giorni al massimo per richiesta e nell'anno (permessi della SA)
        if (a.massimo != null && Number(a.durata) > Number(a.massimo)) {
          ante.textContent += ' · ' + T.oltre_massimo_ante(num(a.massimo));
          ante.className = 'anteprima attenzione';
        } else if (a.massimo_anno != null && Number(a.usati_anno) + Number(a.durata) > Number(a.massimo_anno)) {
          ante.textContent += ' · ' + T.oltre_anno_ante(num(a.usati_anno), num(a.massimo_anno));
          ante.className = 'anteprima attenzione';
        }
      } catch (e) { /* l'anteprima è solo un aiuto */ }
    }
    selTipo.addEventListener('change', aggiorna);
    dal.addEventListener('change', () => { if (!al.value || al.value < dal.value) al.value = dal.value; aggiorna(); });
    al.addEventListener('change', aggiorna);
    mezza.addEventListener('change', anteprima);
    ore.addEventListener('input', anteprima);

    const form = el('form', { class: titolo === false ? 'modulo-dentro' : 'card', onsubmit: async e => {
      e.preventDefault();
      if (al.value < dal.value) { msg.textContent = T.err_date; msg.className = 'msg err'; return; }
      invia.disabled = true;
      msg.textContent = T.verifico; msg.className = 'msg';
      try {
        const t = tipo();
        await rpc('chiedi_assenza', { tipo: selTipo.value, dal: dal.value, al: al.value,
          ore: ore.value ? Number(ore.value) : null, mezza_giornata: mezza.checked,
          nota: nota.value || null, protocollo: prot.value || null, persona });
        avviso(!t.richiede_approvazione ? T.malattia_registrata : persona ? T.ra_da_approvare : T.richiesta_inviata);
        dopo();
      } catch (x) {
        msg.textContent = messaggioErrore(x); msg.className = 'msg err';
      } finally { invia.disabled = false; }
    } },
      titolo === false ? null : el('h2', {}, titolo || T.nuova_richiesta),
      el('div', { class: 'modulo' },
        campo(T.tipo, selTipo), campo(T.dal, dal), campo(T.al, al), cMezza, cOre,
        cProt, campo(T.nota, nota, null, 'largo')),
      aiuto,
      el('div', { class: 'azioni-modulo' }, invia, ante), msg);
    aggiorna();
    return form;
  }

  // ============================================== certificati di malattia
  // Migrazione 38 e funzione «leggi_certificato» (chiesto da Franco il 6/12/2026). Il dipendente carica il
  // certificato (PDF o foto): si legge da solo (date, protocollo, tipo; mai la diagnosi) e chi l'ha caricato
  // controlla e conferma. Alla conferma il database collega le malattie già registrate nel periodo e registra
  // quelle dei giorni lavorativi scoperti; le altre assenze (ferie…) restano come sono e si segnalano. Se il
  // dipendente non può, lo caricano per lui l'ufficio personale o il consulente del lavoro della sua società
  // (con l'avviso voluto da Franco); la direzione non li vede. In Italia e in Svizzera il datore di lavoro non
  // deve ricevere la diagnosi: se il file la mostra, la funzione lo cancella subito.
  const CERTIFICATI = 'certificati';
  const TIPI_CERT = ['inizio', 'continuazione', 'ricaduta'];
  const testiRitaglioCert = () => ({ rit_titolo: T.cert_rit_titolo, rit_spiega: T.cert_rit_spiega,
    rit_ritagliata: T.cert_rit_ritagliata, rit_trascina: T.cert_rit_trascina, rit_carica: () => T.cert_carica, rit_altra: null });

  // prima il file (le regole del bucket dicono chi può), poi la riga: il database si ferma se il file c'è ancora
  async function eliminaCertificato(c) {
    const { error } = await sb.storage.from(CERTIFICATI).remove([c.percorso]);
    if (error) throw error;
    return rpc('certificato_elimina', { cid: c.id });
  }
  function pannelloCertificato(titolo, chiusura) {
    const corpo = el('div', {});
    apriVelo(el('div', { class: 'pannello', role: 'dialog', 'aria-modal': 'true', 'aria-label': titolo },
      el('div', { class: 'pannello-testa' }, el('h2', {}, titolo),
        el('button', { class: 'btn piccolo', type: 'button', onclick: chiudiPannello }, T.chiudi)),
      corpo), chiusura);
    return corpo;
  }
  // pid: la persona del certificato (sé stessi, o un dipendente per l'ufficio personale e il consulente);
  // nome: il suo nome, se non è sé stessi. Un certificato alla volta.
  async function caricaCertificato(files, pid, nome, dopo) {
    if (!files || !files.length) return;
    if (files.length > 1) avviso(T.cert_uno_alla_volta);
    const pronti = await controllaFoto(files.slice(0, 1), testiRitaglioCert());
    if (!pronti || !pronti.length) return;
    const corpo = pannelloCertificato(nome ? T.cert_di(nome) : T.cert_titolo, dopo);
    const passo = t => metti(corpo, el('p', { class: 'carica' }, t));
    let c;
    lavori++;
    try {
      const f = pronti[0];
      passo(T.preparo);
      if (f.size > 30 * 1024 * 1024) throw new Error('file_troppo_grande');
      const p = await preparaFile(f);
      if (p.blob.size > 10 * 1024 * 1024) throw new Error('file_troppo_grande');
      passo(T.carico_file);
      const percorso = `${pid}/${oggi().replace(/-/g, '')}-${casuale()}.${p.est}`;
      const { error } = await sb.storage.from(CERTIFICATI).upload(percorso, p.blob, { contentType: p.tipo, upsert: false });
      if (error) throw error;
      try { c = await rpc('certificato_carica', { percorso, persona: pid }); }
      catch (e) { await sb.storage.from(CERTIFICATI).remove([percorso]).catch(() => {}); throw e; }
    } catch (e) {
      metti(corpo, el('p', { class: 'msg err' }, messaggioErrore(e)),
        el('div', { class: 'azioni-modulo' }, el('button', { class: 'btn', type: 'button', onclick: chiudiPannello }, T.chiudi)));
      return;
    } finally { lavori--; }
    await compilaCertificato(c, corpo, true);
  }
  // legge il certificato (se serve) e mostra il modulo da controllare
  async function compilaCertificato(c, corpo, leggi) {
    let letto = c.letto || null, problema = null;
    if (leggi || !letto) {
      metti(corpo, el('p', { class: 'carica' }, T.cert_leggo));
      lavori++;
      try { letto = (await funzione('leggi_certificato', { id: c.id })).letto; }
      catch (e) { problema = e.message; letto = null; }
      finally { lavori--; }
    }
    if (problema === 'contiene_diagnosi') {
      // la funzione ha già tolto file e certificato; se non ci fosse riuscita, ci si prova da qui
      await eliminaCertificato(c).catch(() => {});
      if (!corpo.isConnected) return;
      metti(corpo, el('div', { class: 'avviso-legale', role: 'alert' }, el('strong', {}, T.cert_diagnosi_titolo),
          el('p', {}, paeseSocieta(c.societa) === 'IT' ? T.cert_diagnosi_it : T.cert_diagnosi_altro)),
        el('div', { class: 'azioni-modulo' }, el('button', { class: 'btn primary', type: 'button', onclick: chiudiPannello }, T.chiudi)));
      return;
    }
    if (corpo.isConnected) metti(corpo, moduloCertificato(c, letto, problema));
  }
  function moduloCertificato(c, letto, problema) {
    const l = letto || {};
    const paese = paeseSocieta(c.societa), it = paese === 'IT';
    const dal = el('input', { type: 'date', required: true, value: l.dal || '' });
    const al = el('input', { type: 'date', required: true, value: l.al || '' });
    const prot = el('input', { type: 'text', maxlength: '40', value: l.protocollo || '' });
    const tipoC = el('select', {}, el('option', { value: '' }, T.cert_tipo_nd),
      TIPI_CERT.map(v => el('option', { value: v, selected: l.tipo_certificato === v }, T['cert_tipo_' + v])));
    const parz = el('input', { type: 'checkbox', checked: !!l.parziale });
    const perc = el('input', { type: 'number', min: '1', max: '99', step: '1', inputmode: 'numeric',
      value: l.percentuale != null && l.percentuale < 100 ? String(l.percentuale) : '' });
    const nota = el('input', { type: 'text', maxlength: '300' });
    const cPerc = campo(T.cert_percentuale, perc);
    const aiutoParz = el('p', { class: 'spiega' }, T.cert_parziale_aiuto);
    const aggiorna = () => { cPerc.hidden = aiutoParz.hidden = !parz.checked; };
    parz.addEventListener('change', aggiorna);
    dal.addEventListener('change', () => { if (dal.value && (!al.value || al.value < dal.value)) al.value = dal.value; });

    const avvisi = [];
    if (problema) {
      avvisi.push(problema === 'lettura_non_configurata' ? T.cert_lettura_spenta
        : problema === 'limite_letture' ? T.err_limite_letture : T.cert_non_letto);
    } else if (letto) {
      if (!l.leggibile) avvisi.push(T.cert_poco_leggibile);
      else if (l.tipo_documento === 'altro') avvisi.push(T.cert_non_sembra);
      if (l.nome_corrisponde === false) avvisi.push(T.cert_nome_diverso(c.persona));
      if (l.dubbi) avvisi.push(`${T.cert_da_controllare}: ${l.dubbi}`);
    }
    const msg = el('p', { class: 'msg', role: 'status' });
    const conferma = el('button', { class: 'btn primary', type: 'submit' }, T.cert_conferma);
    const box = el('div', {});
    const form = el('form', { class: 'modulo-dentro', onsubmit: async e => {
      e.preventDefault();
      if (!dal.value || !al.value || al.value < dal.value) { msg.textContent = T.err_date; msg.className = 'msg err'; return; }
      conferma.disabled = true;
      msg.textContent = T.verifico; msg.className = 'msg';
      try {
        const r = await rpc('certificato_conferma', { cid: c.id, dal: dal.value, al: al.value,
          protocollo: it ? prot.value.trim() || null : null, tipo_certificato: it ? tipoC.value || null : null,
          parziale: !it && parz.checked, percentuale: !it && parz.checked && perc.value ? Number(perc.value) : null,
          nota: nota.value.trim() || null });
        metti(box, el('p', { class: 'msg ok' }, T.cert_confermato), esitoCertificato(r),
          el('div', { class: 'azioni-modulo' }, el('button', { class: 'btn primary', type: 'button', onclick: chiudiPannello }, T.chiudi)));
      } catch (x) {
        msg.textContent = messaggioErrore(x); msg.className = 'msg err';
        conferma.disabled = false;
      }
    } },
      c.da_altri && c.caricato_da ? el('p', { class: 'spiega', style: 'margin:0 0 8px' }, T.cert_caricato_da(c.caricato_da, data(c.caricato_il))) : null,
      avvisi.length ? avvisi.map(a => el('p', { class: 'attenzione', style: 'margin:0 0 8px;font-size:13.5px' }, a))
        : letto ? el('p', { class: 'spiega', style: 'margin:0 0 8px' }, T.cert_letto_ok) : null,
      el('div', { class: 'modulo' },
        campo(T.cert_dal, dal), campo(T.cert_al, al),
        it ? campo(T.cert_protocollo, prot) : null,
        it ? campo(T.cert_tipo, tipoC) : null,
        it ? null : el('label', { class: 'campo spunta' }, parz, T.cert_parziale),
        it ? null : cPerc,
        campo(T.nota, nota, null, 'largo')),
      it ? null : aiutoParz,
      T['cert_aiuto_' + paese] ? el('p', { class: 'spiega' }, T['cert_aiuto_' + paese]) : null,
      el('div', { class: 'azioni-modulo' }, conferma,
        el('button', { class: 'btn', type: 'button', onclick: () => apriFile(CERTIFICATI, c.percorso, T.cert_titolo) }, T.cert_apri_file),
        el('button', { class: 'btn', type: 'button', onclick: chiudiPannello }, T.cert_piu_tardi),
        conConferma(T.cert_elimina, T.cert_conferma_elimina, async () => {
          try { await eliminaCertificato(c); avviso(T.cert_eliminato); chiudiPannello(); }
          catch (x) { msg.textContent = messaggioErrore(x); msg.className = 'msg err'; }
        }, 'neg')),
      msg);
    aggiorna();
    metti(box, form);
    return box;
  }
  // cosa è successo alla conferma (l'«esito» salvato dal database)
  function esitoCertificato(c) {
    const e = c.esito || {}, create = e.create || [], collegate = e.collegate || [], altre = e.altre_assenze || [];
    const out = [];
    if (e.senza_tipo) out.push(el('p', { class: 'attenzione' }, T.cert_senza_tipo));
    else if (e.parziale) out.push(el('p', {}, T.cert_esito_parziale));
    else {
      if (create.length) out.push(el('p', {}, T.cert_esito_create(create.length)),
        el('ul', {}, create.map(q => el('li', {}, `${T.dal_al(data(q.dal), data(q.al))} · ${quantita(q.durata, 'giorni')}`))));
      if (collegate.length) out.push(el('p', {}, T.cert_esito_collegate(collegate.length)));
      if (!create.length && !collegate.length) out.push(el('p', {}, T.cert_esito_niente));
      if (altre.length) out.push(el('p', { class: 'attenzione' }, T.cert_esito_altre),
        el('ul', {}, altre.map(a => el('li', {}, `${nomeTipo(null, a.tipo)} · ${T.dal_al(data(a.dal), data(a.al))}`))));
    }
    return out;
  }
  function completaCertificato(c, tutti) {
    compilaCertificato(c, pannelloCertificato(tutti ? T.cert_di(c.persona) : T.cert_titolo, () => mostraSezione()), false);
  }
  // una riga dell'elenco; tutti: l'elenco dell'ufficio personale e del consulente
  function rigaCertificato(c, tutti) {
    const it = paeseSocieta(c.societa) === 'IT', e = c.esito || {}, l = c.letto || {};
    const da = c.stato === 'da_confermare';
    const dettagli = [
      it && c.protocollo ? `${T.cert_protocollo_breve} ${c.protocollo}` : null,
      c.tipo_certificato ? T['cert_tipo_' + c.tipo_certificato] : null,
      c.parziale ? (c.percentuale ? T.cert_parziale_n(c.percentuale) : T.cert_parziale_breve) : null].filter(Boolean).join(' · ');
    const segnali = [
      c.da_altri && c.caricato_da ? T.cert_caricato_da(c.caricato_da, data(c.caricato_il)) : null,
      (e.altre_assenze || []).length ? [T.cert_flag_altre, 'attenzione'] : null,
      e.senza_tipo ? [T.cert_flag_senza_tipo, 'attenzione'] : null,
      l.nome_corrisponde === false ? [T.cert_flag_nome, 'attenzione'] : null,
      c.nota].filter(Boolean).map(s => (Array.isArray(s) ? el('span', { class: 'sotto ' + s[1] }, s[0]) : el('span', { class: 'sotto' }, s)));
    return el('tr', {},
      tutti ? el('td', {}, c.persona, el('span', { class: 'sotto' }, nomeSocieta(c.societa))) : null,
      // da confermare: le date lette, se ci sono
      el('td', {}, c.dal || l.dal ? T.dal_al(data(c.dal || l.dal), data(c.al || l.al || l.dal)) : '–',
        el('span', { class: 'sotto' }, T.cert_caricato_il(data(c.caricato_il)))),
      el('td', {}, dettagli, segnali),
      el('td', {}, el('span', { class: 'stato ' + (da ? 'richiesta' : 'approvata') }, T['cert_stato_' + c.stato])),
      el('td', { class: 'azioni' },
        el('button', { class: 'btn piccolo', type: 'button', onclick: () => apriFile(CERTIFICATI, c.percorso, T.cert_titolo) }, T.apri),
        da ? el('button', { class: 'btn piccolo primary', type: 'button', onclick: () => completaCertificato(c, tutti) }, T.cert_completa) : null,
        // confermato: lo elimina solo l'ufficio personale (le assenze registrate restano)
        da || (tutti && gestore()) ? conConferma(T.cert_elimina, T.cert_conferma_elimina, async () => {
          try { await eliminaCertificato(c); avviso(T.cert_eliminato); mostraSezione(); } catch (x) { errore(x); }
        }, 'neg') : null));
  }
  // i pulsanti per caricare (file o foto); i file si possono anche trascinare su «zona»
  function pulsantiCertificato(carica, zona) {
    const scegli = el('input', { type: 'file', accept: 'application/pdf,image/*', hidden: true,
      onchange: e => { const f = Array.from(e.target.files); e.target.value = ''; carica(f); } });
    if (zona) {
      zona.addEventListener('dragover', e => { e.preventDefault(); });
      zona.addEventListener('drop', e => { e.preventDefault(); carica(Array.from(e.dataTransfer.files || [])); });
    }
    return el('div', { class: 'azioni-modulo' },
      el('button', { class: 'btn primary', type: 'button', onclick: () => scegli.click() }, T.cert_scegli),
      el('button', { class: 'btn', type: 'button', onclick: () => apriFotocamera(carica) }, T.scatta), scegli);
  }
  // Le mie assenze: l'avviso, cosa caricare nel proprio paese, i pulsanti, i propri certificati
  function cardCertificatiMiei(elenco) {
    const pid = profilo.persona.id, paese = paeseSocieta(profilo.persona.societa);
    const card = el('div', { class: 'card' });
    metti(card, el('h2', {}, T.cert_titolo_card),
      el('p', { class: 'nota-autonomo' }, T.cert_avviso_dipendente),
      T['cert_paese_' + paese] ? el('p', { class: 'spiega' }, T['cert_paese_' + paese]) : null,
      pulsantiCertificato(f => caricaCertificato(f, pid, null, () => mostraSezione()), card),
      elenco.length ? tabellaSchede([T.periodo, T.cert_dettagli, T.stato, ''], elenco.map(c => rigaCertificato(c, false))) : null);
    return card;
  }
  // Gestione → Richieste: i certificati delle persone che si gestiscono (ufficio personale) o seguono
  // (consulente), e il caricamento per un dipendente che non può farlo da sé
  let certPerAperto = false, certPerPid = '';
  async function cardCertificatiUfficio() {
    let elenco;
    try { elenco = await rpc('certificati_elenco', { tutti: true }); } catch (e) { return null; }
    elenco.sort((a, b) => (b.stato === 'da_confermare') - (a.stato === 'da_confermare'));
    const daConf = elenco.filter(c => c.stato === 'da_confermare').length;
    const scegli = el('select', { 'aria-label': T.persona });
    const msg = el('p', { class: 'msg', role: 'status' });
    let persone = [], caricate = false;
    const box = el('details', { class: 'card', open: certPerAperto || null,
      ontoggle: e => { certPerAperto = e.currentTarget.open; if (certPerAperto) caricaPersone(); } });
    const zona = el('div', { hidden: true }, pulsantiCertificato(f => {
      const p = persone.find(x => x.id === scegli.value);
      if (p) caricaCertificato(f, p.id, `${p.nome} ${p.cognome}`, () => mostraSezione());
    }, box));
    scegli.addEventListener('change', () => { certPerPid = scegli.value; zona.hidden = !scegli.value; });
    async function caricaPersone() {
      if (caricate) return;
      caricate = true;
      try {
        const me = profilo.persona ? profilo.persona.id : null;
        persone = (await rpc('persone_elenco'))
          .filter(p => (p.gestisci || consulente()) && p.dipendente && !p.collaboratore && p.attivo && p.id !== me)
          .sort((x, y) => `${x.cognome} ${x.nome}`.localeCompare(`${y.cognome} ${y.nome}`, loc()));
        metti(scegli, el('option', { value: '' }, T.ra_scegli),
          persone.map(p => el('option', { value: p.id, selected: p.id === certPerPid }, `${p.cognome} ${p.nome} · ${nomeSocieta(p.societa)}`)));
        if (certPerPid && scegli.value === certPerPid) zona.hidden = false; else certPerPid = '';
      } catch (e) { caricate = false; msg.textContent = messaggioErrore(e); msg.className = 'msg err'; }
    }
    metti(box, el('summary', {}, T.cert_per_titolo),
      el('p', { class: 'nota-autonomo', style: 'margin:10px 0' }, T.cert_per_avviso),
      el('div', { class: 'modulo' }, campo(T.persona, scegli)), zona, msg);
    if (certPerAperto) caricaPersone();
    return [
      el('div', { class: 'card' },
        el('h2', {}, T.cert_titolo_ufficio, daConf ? el('span', { class: 'stato richiesta', style: 'margin-left:8px' }, T.cert_n_da_confermare(daConf)) : null),
        el('p', { class: 'spiega', style: 'margin:0 0 10px' }, T.cert_spiega_ufficio),
        tabella([T.persona, T.periodo, T.cert_dettagli, T.stato, ''], elenco.map(c => rigaCertificato(c, true)), T.cert_nessuno)),
      box];
  }

  // ===================================================== i miei documenti
  // la finestra si apre subito, se no il browser la blocca; «aperto» si chiama quando il file è arrivato
  async function apriFile(bucket, percorso, nome, aperto) {
    const w = window.open('', '_blank');
    try {
      const { data: blob, error } = await sb.storage.from(bucket).download(percorso);
      if (error) throw error;
      if (aperto) await aperto();
      const url = URL.createObjectURL(blob);
      if (w) {
        w.location.href = url;
      } else {
        // finestra bloccata dal browser: si scarica il file, senza lasciare la pagina
        const a = el('a', { href: url, download: (nome || 'documento').replace(/[\\/:*?"<>|]+/g, '-') +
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
  const apriDocumento = doc => apriFile(C.BUCKET, doc.percorso, doc.titolo,
    () => rpc('segna_apertura', { doc: doc.id }).catch(() => { /* l'apertura conta comunque */ }));

  async function vistaDocumenti(main) {
    const docs = (await rpc('documenti_elenco', { pid: profilo.persona.id }))
      .sort((a, b) => ORDINE_DOC.indexOf(a.categoria) - ORDINE_DOC.indexOf(b.categoria));
    const righe = docs.map(d => el('tr', {},
      el('td', {}, d.titolo, el('span', { class: 'sotto' }, T['cat_' + d.categoria])),
      el('td', {}, periodoDoc(d)),
      el('td', {}, d.presa_visione_richiesta
        ? (d.presa_visione_il ? el('span', { class: 'stato approvata' }, T.presa_visione_il(data(d.presa_visione_il)))
                              : el('span', { class: 'stato richiesta' }, T.da_leggere)) : ''),
      el('td', { class: 'azioni' },
        el('button', { class: 'btn piccolo', type: 'button', onclick: () => apriDocumento(d) }, T.apri),
        d.presa_visione_richiesta && !d.presa_visione_il
          ? el('button', { class: 'btn piccolo pos', type: 'button', onclick: async () => {
              try { await rpc('prendi_visione', { doc: d.id }); avviso(T.salvato); mostraSezione(); }
              catch (e) { errore(e); } } }, T.presa_visione) : null)));
    metti(main, 
      el('div', { class: 'sezione-testa' }, el('h1', {}, T.sez_documenti)),
      el('div', { class: 'card' }, tabellaSchede([T.titolo_doc, { t: T.mese, nudo: true }, '', ''], righe, T.documenti_vuoto)));
  }

  // ========================================================== le mie ore
  let meseOre = meseCorrente();
  let settimanaOre = null;   // la settimana del registro aperta (null: la più vecchia da confermare, o questa)
  async function vistaOre(main) {
    // chi timbra vede le proprie giornate, settimana per settimana; gli altri il conto semplice del mese
    const timbra = timbro();
    const [o, reg, mese, adesso] = await Promise.all([timbra ? null : rpc('ore_mese', { pid: profilo.persona.id, mese: meseOre }),
      registroPerMe() ? rpc('registro_mie') : null,
      timbra ? rpc('timbrature_mese', { pid: profilo.persona.id, mese: meseOre }) : null, timbra ? leggiOggi() : null]);
    const voci = [['ore_contratto', 'ore_contratto'], ['ore_festivita', 'festivita'], ['ore_ferie', 'ferie'],
      ['ore_permessi', 'permessi'], ['ore_malattia', 'malattia'], ['ore_congedi', 'congedi'],
      ['ore_altre', 'altre'], ['ore_lavorate', 'lavorate']];
    let registro = null;
    if (reg && reg.attivo) {
      registroMio = reg;
      oreDaConfermare = reg.da_confermare.length;
      const questa = lunediDi(oggi());
      if (reg.inizio > questa) registro = el('div', { class: 'card' }, el('h2', {}, T.reg_titolo), el('p', { class: 'spiega' }, T.reg_parte(data(reg.inizio))));
      else {
        registro = await cardRegistro(profilo.persona.id, settimanaOre || reg.da_confermare[0] || questa, {
          spiega: T.reg_spiega,
          cambia: l => { settimanaOre = l; },
          dopo: async conferma => { if (conferma) settimanaOre = null; await contaDaDecidere(); mostraSezione(); } });
      }
    }
    metti(main,
      el('div', { class: 'sezione-testa' },
        el('div', {}, el('h1', {}, T.sez_ore), el('p', { class: 'spiega' }, timbra ? T.og_ore_spiega : registro ? T.ore_spiega_registro : T.ore_spiega),
          registro && oreDaConfermare ? el('p', { class: 'msg err' }, T.reg_mancano(oreDaConfermare)) : null),
        el('div', { class: 'strumenti' }, selectMese(meseOre, e => { meseOre = e.target.value; mostraSezione(); }))),
      registro,
      timbra ? [cardMieOre(mese, adesso), cardAssenzeMese(mese.totali)] : el('div', { class: 'card' }, registro ? el('h2', {}, T.ore_del_mese) : null,
        tabella(['', { t: T.ore_n, c: 'num' }], voci.map(([t, k]) =>
          el('tr', {}, el('td', {}, k === 'lavorate' ? el('strong', {}, T[t]) : T[t]),
            el('td', { class: 'num' }, k === 'lavorate' ? el('strong', {}, num(o[k])) : num(o[k]))))),
        Number(o.giorni_registro) ? el('p', { class: 'spiega' }, T.reg_mese_nota(Number(o.giorni_registro))) : null));
  }

  // Le ore di chi timbra: il totale del mese, poi una riga per settimana che si apre sui giorni. Solo le ore fatte: quelle
  // previste non si scrivono (Franco, 26/12/2026), quelle in più si riconoscono dal colore.
  function cardMieOre(m, t) {
    const fuso = fusoDi(m.societa), limite = piuGiorni(m.oggi, -7);
    const haOre = d => !d.futuro && (d.oggi ? !!(d.giornata && d.giornata.timbrature.length) : ['timbrature', 'registro'].includes(d.fonte));
    const fatte = d => (!haOre(d) ? 0 : d.oggi ? Number(d.giornata.lavorate_ora) : Number(d.lavorate));
    const riga = d => {
      const g = d.giornata, ci = !!(g && g.timbrature.length), previste = Number(d.previste);
      const nota = [d.festivo, ...(d.assenze || []).map(a => `${nomeTipo(null, a.tipo)} ${hm(a.ore)}`),
        d.fonte === 'registro' && !ci ? T.timb_da_registro : null].filter(Boolean).join(' · ');
      const manca = !!(g && g.uscita_mancante);
      const niente = !ci && !nota && previste > 0;
      const aMano = ci ? g.timbrature.filter(x => x.a_mano) : [];
      // per gli ultimi 7 giorni la persona corregge da sé, nella pagina «Oggi»; dopo lo fa l'ufficio personale
      const correggi = (manca || niente) && t.attiva && d.giorno >= limite && (!t.dal || d.giorno >= t.dal);
      return el('li', {}, el('span', { class: 'og-g' }, giornoBreve(d.giorno)),
        el('span', { class: 'og-quando' }, ci ? intervalliDi(g, fuso).split(' · ').map(x => el('span', { class: 'og-pezzo' }, x)) : nota || T.og_niente_segnato,
          ci && nota ? el('small', {}, nota) : null, manca ? el('small', {}, T.timb_manca_uscita) : null,
          aMano.map(x => el('small', {}, `${T['timb_az_' + x.azione]} ${oraDi(x.quando, fuso)}, ${T.timb_a_mano}${x.nota ? ': ' + x.nota : ''}`,
            d.giorno >= limite ? conConferma(T.togli, T.conferma_togli_breve, async () => {
              try { await rpc('timbratura_togli', { tid: x.id }); avviso(T.timb_tolta); await mostraSezione({ silenzioso: true }); } catch (e) { errore(e); }
            }) : null)),
          correggi ? el('button', { class: 'og-testo', type: 'button', onclick: () => {
            if (niente) { dimAperta = true; dimGiorno = d.giorno; } location.hash = 'oggi'; } }, T.og_sistema) : null),
        el('strong', { class: previste >= 0 && fatte(d) > previste + 0.01 ? 'piu' : null }, haOre(d) && (ci || fatte(d) > 0) ? hm(fatte(d)) : ''));
    };
    const settimane = [];
    for (const d of m.giorni) {
      const l = lunediDi(d.giorno);
      let s = settimane[settimane.length - 1];
      if (!s || s.l !== l) settimane.push(s = { l, giorni: [] });
      s.giorni.push(d);
    }
    // si mostrano i giorni con qualcosa da dire: ore, assenze, feste, o un giorno di lavoro senza timbrature
    const conta = d => !d.futuro && (!t.dal || d.giorno >= t.dal || haOre(d))
      && (haOre(d) || d.festivo || (d.assenze || []).length || (Number(d.previste) > 0 && !d.oggi));
    const mese = new Date(m.mese + 'T00:00:00').toLocaleDateString(loc(), { month: 'long' });
    const nomeSett = s => { const a = s.giorni[0].giorno, b = s.giorni[s.giorni.length - 1].giorno;
      return a === b ? `${Number(a.slice(8))} ${mese}` : `${Number(a.slice(8))} – ${Number(b.slice(8))} ${mese}`; };
    const righe = settimane.filter(s => s.giorni.some(conta)).reverse().map((s, i) => el('details', { class: 'og-sett',
      open: i === 0 || s.giorni.some(d => d.giornata && d.giornata.uscita_mancante) || null },
      el('summary', {}, el('span', {}, nomeSett(s)), el('strong', {}, hm(s.giorni.reduce((n, d) => n + fatte(d), 0)))),
      el('ul', {}, s.giorni.filter(conta).map(riga))));
    const tot = m.giorni.reduce((n, d) => n + fatte(d), 0);
    const parziale = t.dal && t.dal > m.mese && t.dal <= m.giorni[m.giorni.length - 1].giorno;
    return el('div', { class: 'card' }, el('div', { class: 'og-ore' }, el('strong', {}, hm(tot)), el('span', {}, T.og_lavorate_mese(mese))),
      parziale ? el('p', { class: 'spiega' }, T.og_ore_dal(data(t.dal))) : null,
      righe.length ? righe : el('p', { class: 'vuoto' }, T.og_ore_vuoto));
  }
  function cardAssenzeMese(tot) {
    const voci = [['ore_festivita', 'festivita'], ['ore_ferie', 'ferie'], ['ore_permessi', 'permessi'], ['ore_malattia', 'malattia'],
      ['ore_congedi', 'congedi'], ['ore_altre', 'altre']].filter(([, k]) => Number(tot[k]) > 0);
    return voci.length ? el('div', { class: 'card' }, el('h2', {}, T.og_assenze_mese),
      tabella(['', { t: T.ore_n, c: 'num' }], voci.map(([n, k]) => el('tr', {}, el('td', {}, T[n]), el('td', { class: 'num' }, hm(tot[k])))))) : null;
  }

  // ========================================================== registro delle ore (SA, migrazione 30)
  // Una settimana del registro: per ogni giorno le ore previste (contratto meno assenze approvate,
  // festività a zero) e le ore lavorate, già scritte uguali alle previste: si cambiano solo i giorni andati
  // diversamente. A settimana finita si conferma; dopo, corregge solo l'ufficio personale. La usano la
  // persona («Le mie ore») e l'ufficio personale («Presenze»).
  let registroMio = null, oreDaConfermare = 0;
  const oreVisibili = () => !!profilo.persona && profilo.persona.ore !== false;
  const registroPerMe = () => dipendente() && oreVisibili()
    && (societa.find(s => s.id === (profilo.persona || {}).societa) || {}).registro_ore === 'giornaliero';
  const piuGiorni = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const lunediDi = iso => piuGiorni(iso, -((new Date(iso + 'T00:00:00Z').getUTCDay() + 6) % 7));
  const giornoBreve = iso => new Date(iso + 'T00:00:00').toLocaleDateString(loc(), { weekday: 'short', day: 'numeric', month: 'numeric' });
  const leggiOre = v => { const s = String(v).trim().replace(',', '.'); const n = Number(s);
    return s === '' || !isFinite(n) || n < 0 || n > 24 ? null : Math.round(n * 100) / 100; };

  async function cardRegistro(pid, lunedi, opz) {
    const s = await rpc('registro_settimana', { pid, lunedi });
    const box = el('div', { class: 'card' });
    const msg = el('p', { class: 'msg', role: 'status' });
    // le ore già scritte, altrimenti quelle timbrate (migrazione 35), altrimenti le previste
    const valore = d => Number(d.ore != null ? d.ore : d.timbrate != null ? d.timbrate : d.previste);
    const vai = async l => {
      try { box.replaceWith(await cardRegistro(pid, l, opz)); if (opz.cambia) opz.cambia(l); } catch (e) { errore(e); }
    };
    const totale = el('strong', {});
    const salva = el('button', { class: 'btn', type: 'button', disabled: true, onclick: () => invia(false) }, T.reg_salva);
    const campi = s.giorni.map(d => {
      const inp = el('input', { type: 'text', inputmode: 'decimal', class: 'ore-giorno', autocomplete: 'off',
        value: d.rapporto ? num(valore(d)) : '', disabled: !s.puoi_modificare || d.futuro || !d.rapporto,
        'aria-label': `${T.reg_lavorate} ${giornoBreve(d.giorno)}` });
      inp.addEventListener('input', aggiorna);
      return inp;
    });
    // le ore cambiate rispetto a quelle già scritte (o previste); null se un campo non va
    function cambiate() {
      const ore = {};
      for (let i = 0; i < s.giorni.length; i++) {
        if (campi[i].disabled) continue;
        const n = leggiOre(campi[i].value);
        if (n == null) return null;
        if (n !== valore(s.giorni[i])) ore[s.giorni[i].giorno] = n;
      }
      return ore;
    }
    function aggiorna() {
      const ore = cambiate();
      campi.forEach(c => c.classList.toggle('errato', !c.disabled && leggiOre(c.value) == null));
      totale.textContent = num(s.giorni.reduce((t, d, i) => t + (d.rapporto ? (leggiOre(campi[i].value) || 0) : 0), 0));
      salva.disabled = !ore || !Object.keys(ore).length;
      metti(msg); msg.className = 'msg';
      if (!ore) { msg.textContent = T.reg_ore_non_valide; msg.className = 'msg err'; }
    }
    async function invia(conferma) {
      const ore = cambiate();
      if (!ore) { msg.textContent = T.reg_ore_non_valide; msg.className = 'msg err'; return; }
      lavori++;
      try {
        await rpc('registro_salva', { pid, lunedi: s.lunedi, ore, conferma });
        avviso(conferma ? T.reg_confermata_ok : T.salvato);
        lavori--;
        if (opz.dopo) await opz.dopo(conferma); else await vai(s.lunedi);
      } catch (e) {
        lavori--;
        msg.textContent = messaggioErrore(e); msg.className = 'msg err';
      }
    }
    const dopoConferma = d => s.confermata && d.modificato_il && new Date(d.modificato_il) > new Date(s.confermata_il);
    const nota = d => [!d.rapporto ? T.reg_fuori : d.festivo ? d.festivo
      : d.assenze.map(a => `${nomeTipo(null, a.tipo)} ${num(a.ore)} h`).join(', '),
      d.rapporto && d.timbrate != null ? T.reg_timbrate(num(d.timbrate)) : ''].filter(Boolean).join(' · ');
    const righe = s.giorni.map((d, i) => el('tr', {},
      el('td', {}, giornoBreve(d.giorno)),
      el('td', { class: 'num' }, d.rapporto ? num(d.previste) : '–'),
      el('td', {}, el('span', { class: 'sotto' }, nota(d)),
        dopoConferma(d) ? el('span', { class: 'sotto attenzione' }, T.reg_corretto(d.modificato_da, data(d.modificato_il))) : null),
      el('td', { class: 'num' }, campi[i])));
    righe.push(el('tr', {}, el('td', {}, el('strong', {}, T.reg_totale)),
      el('td', { class: 'num' }, el('strong', {}, num(s.giorni.reduce((t, d) => t + Number(d.previste), 0)))),
      el('td', {}), el('td', { class: 'num' }, totale)));
    const stato = s.confermata ? el('span', { class: 'stato approvata' }, T.reg_confermata(data(s.confermata_il)))
      : s.puoi_confermare ? el('span', { class: 'stato richiesta' }, T.reg_da_confermare)
        : s.lunedi === lunediDi(s.oggi) ? el('span', { class: 'stato info' }, T.reg_in_corso) : null;
    metti(box,
      el('div', { class: 'registro-testa' },
        el('h2', {}, opz.titolo || T.reg_titolo),
        el('div', { class: 'registro-nav' },
          el('button', { class: 'btn piccolo', type: 'button', disabled: !s.precedente, 'aria-label': T.reg_precedente,
            title: T.reg_precedente, onclick: () => vai(s.precedente) }, '‹'),
          el('strong', {}, T.reg_settimana(data(s.lunedi), data(piuGiorni(s.lunedi, 6)))),
          el('button', { class: 'btn piccolo', type: 'button', disabled: !s.successiva, 'aria-label': T.reg_successiva,
            title: T.reg_successiva, onclick: () => vai(s.successiva) }, '›')),
        stato),
      opz.spiega ? el('p', { class: 'spiega' }, opz.spiega) : null,
      tabella([T.reg_giorno, { t: T.reg_previste, c: 'num' }, '', { t: T.reg_lavorate, c: 'num' }], righe),
      s.puoi_modificare || s.puoi_confermare ? el('div', { class: 'azioni-modulo' },
        s.puoi_confermare ? conConferma(T.reg_conferma, T.reg_conferma_chiedi, () => invia(true), 'primary') : null,
        s.puoi_modificare ? salva : null, msg) : null);
    aggiorna();
    return box;
  }

  // ===================================================== timbratura da remoto (migrazione 35)
  // Chiesta da Franco il 6/12/2026. Chi lavora da remoto segna inizio, pause e fine del lavoro; nel calendario, accanto
  // al nome, un semaforo dice se è al lavoro (verde), in pausa (arancione) o no (spento): solo lo stato di adesso, mai
  // gli orari. Si accende per persona dalla scheda (ufficio personale), non per dirigenti e manager. Per i dipendenti le
  // ore timbrate diventano le ore lavorate del foglio presenze; il conto è per settimana (migrazione 57) e le ore in più le conferma l'ufficio personale (chiesti
  // prima dalla persona o autorizzati dopo dall'ufficio) e da recuperare nel mese. Per i collaboratori esterni solo
  // presenza e assenza: niente ore né straordinari, e si tiene solo la giornata di oggi.
  const AZIONI_TIMB = ['entrata', 'pausa', 'ripresa', 'uscita'];
  // ore in h:mm (7,5 → 7:30)
  const hm = h => { const n = Number(h) || 0, m = Math.round(Math.abs(n) * 60);
    return `${n < 0 ? '−' : ''}${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; };
  const fusoDi = soc => (societa.find(s => s.id === soc) || {}).fuso || undefined;
  const oraDi = (ts, fuso) => new Date(ts).toLocaleTimeString(loc(), { hour: '2-digit', minute: '2-digit', timeZone: fuso });
  const SEM = { al_lavoro: 'sem_al_lavoro', in_pausa: 'sem_in_pausa', fuori: 'sem_fuori' };
  // dei collaboratori esterni il semaforo dice solo se sono raggiungibili (migrazione 56)
  const nomeSem = (s, coll) => T[(coll ? 'og_coll_' : 'sem_') + (SEM[s] ? s : 'fuori')];
  const pallino = (pid, s, grande, coll) => el('i', { class: 'semaforo s-' + (s || 'fuori') + (grande ? ' grande' : ''),
    'data-pid': pid || null, 'data-coll': coll ? '1' : null, role: 'img', title: nomeSem(s, coll), 'aria-label': nomeSem(s, coll) });
  // gli intervalli di lavoro di una giornata: «08:00–12:00 · 12:30–18:00» («…» se ancora aperto)
  const intervalliDi = (g, fuso) => {
    const out = []; let da = null;
    for (const x of g.timbrature) {
      if (x.azione === 'entrata' || x.azione === 'ripresa') da = x;
      else if (da) { out.push(`${oraDi(da.quando, fuso)}–${oraDi(x.quando, fuso)}`); da = null; }
    }
    if (da) out.push(`${oraDi(da.quando, fuso)}–…`);
    return out.join(' · ');
  };
  // ============================================================ «Oggi» (migrazione 56)
  // Chiesta da Franco il 26/12/2026 al posto di «Timbratura»: la prima pagina di tutti, dipendenti e collaboratori.
  // In alto un pulsante grande, quello del momento, con «Annulla» per qualche secondo; poi le cose da fare, le quattro
  // scorciatoie e chi oggi è assente o in trasferta. Le ore previste non si scrivono mai: chi timbra recupera le ore da
  // un giorno all'altro della settimana, e lavorare di più è un bene. Restano solo nei colori (il grigio dietro le ore,
  // l'azzurro per quelle in più). Per i collaboratori esterni solo se sono raggiungibili: niente orari né storico.
  const timbro = () => !!(profilo.persona && profilo.persona.timbratura);
  let mioOggi = null, mioOggiQuando = 0, boxStato = null, giornoPagina = null;
  let premendo = false, dimAperta = false, dimGiorno = null, alModulo = null, fileInAttesa = null;
  const segnaOggi = t => { t.conOre = !!t.dipendente && oreVisibili(); mioOggi = t; mioOggiQuando = Date.now(); return t; };
  const leggiOggi = async () => segnaOggi(await rpc('timbratura_oggi'));
  // quanto si è lavorato oggi, che scorre mentre si è al lavoro
  const lavorateAdesso = t => Number(t.giornata.lavorate_ora) + (t.stato === 'al_lavoro' ? (Date.now() - mioOggiQuando) / 3600000 : 0);
  // il giorno di oggi dove lavora la persona, e un giorno per esteso («venerdì 8»)
  const oggiSede = () => new Date().toLocaleDateString('sv-SE', { timeZone: fusoDi((profilo.persona || {}).societa) });
  const giornoLungo = (iso, conMese) => new Date(iso + 'T00:00:00').toLocaleDateString(loc(),
    Object.assign({ weekday: 'long', day: 'numeric' }, conMese ? { month: 'long' } : null));
  const maiuscola = s => s.charAt(0).toUpperCase() + s.slice(1);

  // icone a tratto delle scorciatoie e della barra in basso
  const TRATTI = {
    oggi: 'M4 11l8-7 8 7v9H4z M10 20v-6h4v6', colleghi: 'M4 6h16v14H4z M4 10h16 M8 3v4 M16 3v4',
    assenze: 'M12 4v2 M12 18v2 M4 12h2 M18 12h2 M6.5 6.5l1.4 1.4 M16.1 16.1l1.4 1.4 M6.5 17.5l1.4-1.4 M16.1 7.9l1.4-1.4 M12 8.5a3.5 3.5 0 1 0 0 7a3.5 3.5 0 1 0 0-7',
    spese: 'M6 3h12v18l-3-2-3 2-3-2-3 2z M9 8h6 M9 12h6', altro: 'M4 7h16 M4 12h16 M4 17h16',
    trasferte: 'M4 8h16v11H4z M9 8V5h6v3 M4 13h16', documenti: 'M7 3h7l4 4v14H7z M14 3v4h4 M10 12h5 M10 16h5',
    // Gestione
    fare: 'M4 6l2 2 3-4 M4 13l2 2 3-4 M4 20l2 2 3-4 M12 6h8 M12 13h8 M12 20h8',
    persone: 'M9 11a3.5 3.5 0 1 0 0-7a3.5 3.5 0 1 0 0 7 M3 20c0-4 3-6 6-6s6 2 6 6 M16 5a3 3 0 0 1 0 6 M17 14c2.5.5 4 2.5 4 6',
    presenze: 'M6 3h9l4 4v14H6z M9 12h7 M9 16h7 M9 8h3', sponsor: 'M12 3l8 3v6c0 5-3.5 8-8 9c-4.5-1-8-4-8-9V6z M9 12l2 2 4-4',
    riepilogo: 'M4 20V10 M10 20V4 M16 20v-7 M21 20H3' };
  Object.assign(TRATTI, { disponibilita: TRATTI.assenze, calendario: TRATTI.colleghi, note: TRATTI.spese, commesse: TRATTI.trasferte });
  function iconaTratto(n) {
    const NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'icona-tratto'); s.setAttribute('aria-hidden', 'true');
    p.setAttribute('d', TRATTI[n]);
    s.append(p);
    return s;
  }

  // le parti della pagina che cambiano da sole col passare dei minuti
  const orologi = new Set();
  const orologio = (nodo, fai) => { fai(); orologi.add({ nodo, fai }); };
  setInterval(() => {
    for (const o of orologi) { if (o.nodo.isConnected) o.fai(); else orologi.delete(o); }
    if (!profilo || !pronta()) return;
    // è cambiato il giorno con la pagina aperta: si riparte da una giornata nuova
    if (giornoPagina && giornoPagina !== oggiSede() && !sottoMano() && !toccata) {
      giornoPagina = oggiSede(); mioOggi = null; mostraSezione({ silenzioso: true }); return;
    }
    // il pulsante può essere stato premuto da un altro dispositivo
    if (timbro() && !premendo && Date.now() - mioOggiQuando > 120000) {
      mioOggiQuando = Date.now();
      leggiOggi().then(ridisegnaStato).catch(() => { /* si riprova dopo */ });
    }
  }, 15000);

  function ridisegnaStato() {
    disegnaPillola();
    if (!boxStato || !boxStato.isConnected || !mioOggi) return;
    const fuoco = boxStato.contains(document.activeElement);
    metti(boxStato, mioOggi.collaboratore ? cardRaggiungibile(mioOggi) : cardGiornata(mioOggi));
    if (fuoco) { const b = boxStato.querySelector('button'); if (b) b.focus({ preventScroll: true }); }
  }

  // un pulsante (inizio, pausa, ripresa, fine), dalla pagina o dalla testata. Un tocco solo: se è sbagliato c'è «Annulla»
  async function premi(azione) {
    if (premendo) return;
    premendo = true;
    document.querySelectorAll('[data-timbra]').forEach(b => { b.disabled = true; });
    try {
      const t = segnaOggi(await rpc(azione === 'annulla' ? 'timbra_annulla' : 'timbra', azione === 'annulla' ? {} : { azione }));
      if (azione === 'annulla') avviso(T.og_annullato);
      else {
        const ultima = t.giornata.timbrature[t.giornata.timbrature.length - 1];
        avviso(T['og_ok_' + azione](oraDi(ultima.quando, t.fuso)), false, { testo: T.og_annulla, fai: () => premi('annulla') });
      }
    } catch (e) {
      avviso(messaggioErrore(e), true);
      // la pagina era rimasta indietro (un altro dispositivo): si rilegge lo stato vero
      try { await leggiOggi(); } catch (x) { /* resta l'avviso */ }
    } finally {
      premendo = false;
      ridisegnaStato();
      document.querySelectorAll('[data-timbra]').forEach(b => { b.disabled = false; });
    }
  }
  const pulsanteTimbra = (azione, testo, classe) => el('button', { class: classe, type: 'button', 'data-timbra': azione,
    onclick: () => premi(azione) }, testo);

  // la giornata di chi timbra
  function cardGiornata(t) {
    const g = t.giornata, s = t.stato, fuso = t.fuso, vuota = !g.timbrature.length;
    const titolo = el('span', {});
    const parti = [el('div', { class: 'og-riga' }, pallino(null, s, true), titolo)];
    if (s === 'in_pausa') {
      orologio(titolo, () => { titolo.textContent = T.og_in_pausa(Math.max(0, Math.round((Date.now() - Date.parse(g.dal)) / 60000))); });
    } else {
      titolo.textContent = s === 'al_lavoro' ? T.og_al_lavoro : !vuota ? T.og_finita : Number(t.previste) > 0 ? T.og_non_iniziato : T.sem_fuori;
    }
    if (t.conOre && !vuota) {
      const h = el('strong', {});
      const barra = el('div', { class: 'og-barra', 'aria-hidden': 'true' });
      orologio(h, () => {
        const l = lavorateAdesso(t), p = Number(t.previste) || 0, tutto = Math.max(l, p, 0.01);
        h.textContent = hm(l);
        metti(barra, el('i', { style: `width:${Math.min(l, p) / tutto * 100}%` }), l > p ? el('i', { class: 'piu', style: `width:${(l - p) / tutto * 100}%` }) : null);
      });
      parti.push(el('div', { class: 'og-ore' }, h, el('span', {}, T.og_lavorate_oggi)), barra);
    }
    const uno = (azione, testo) => pulsanteTimbra(azione, testo, 'btn primary og-uno');
    const due = (azione, testo) => pulsanteTimbra(azione, testo, 'btn og-due');
    parti.push(el('div', { class: 'og-azioni' }, s === 'al_lavoro' ? [due('pausa', T.og_btn_pausa), due('uscita', T.og_btn_uscita)]
      : s === 'in_pausa' ? [uno('ripresa', T.og_btn_ripresa), due('uscita', T.og_btn_uscita)]
        : vuota ? uno('entrata', T.og_btn_entrata) : due('entrata', T.og_btn_di_nuovo)));
    if (vuota) parti.push(el('p', { class: 'spiega' }, T.og_solo_pallino));
    else parti.push(el('p', { class: 'og-tratti' }, T.og_oggi_tratti(intervalliDi(g, fuso).replace(/(\d\d:\d\d)–…$/, (x, o) => T.og_dalle(o)))));
    if (!g.valida) parti.push(el('p', { class: 'msg err' }, T.og_non_valida));
    if (t.conOre && t.settimana) {
      const giorni = t.settimana.map(d => ({ giorno: d.giorno, previste: Number(d.previste), oggi: d.giorno === t.oggi,
        lavorate: d.lavorate == null ? null : Number(d.lavorate) }));
      const tot = el('strong', {}), box = el('div', {});
      orologio(tot, () => {
        const di = giorni.map(d => (d.oggi && !vuota ? Object.assign({}, d, { lavorate: lavorateAdesso(t) }) : d));
        tot.textContent = hm(di.reduce((n, d) => n + (d.lavorate || 0), 0));
        metti(box, strisciaGiorni(di));
      });
      parti.push(el('div', { class: 'og-settimana' }, el('p', {}, T.og_settimana, tot), box));
    }
    // una timbratura dimenticata: chiusa finché non serve
    const dentro = el('div', { hidden: !dimAperta });
    const riempi = () => metti(dentro, dimAperta ? moduloDimenticata(t) : null);
    const apri = el('button', { class: 'og-testo', type: 'button', 'aria-expanded': String(dimAperta), onclick: () => {
      dimAperta = !dimAperta; dentro.hidden = !dimAperta; apri.setAttribute('aria-expanded', String(dimAperta)); riempi(); } }, T.og_dimenticato);
    riempi();
    parti.push(apri, dentro);
    return el('section', { class: 'card og-stato s-' + s, 'aria-label': T.og_giornata }, parti);
  }

  // i giorni come colonnine: dietro, in grigio, la giornata; in verde le ore fatte, in azzurro quelle in più
  function strisciaGiorni(giorni) {
    const max = Math.max(1, ...giorni.map(d => Math.max(d.previste, d.lavorate || 0)));
    const pc = n => `${Math.round(n / max * 1000) / 10}%`;
    return el('ol', { class: 'og-striscia' }, giorni.filter(d => d.previste > 0 || d.lavorate > 0 || d.oggi).map(d => {
      const l = d.lavorate || 0, base = Math.min(l, d.previste);
      return el('li', { class: d.oggi ? 'oggi' : null, 'aria-label': `${giornoLungo(d.giorno)}${d.lavorate == null ? '' : ': ' + hm(l)}` },
        el('span', { class: 'og-colonna', 'aria-hidden': 'true' },
          el('i', { class: 'fondo-g', style: `height:${pc(d.previste)}` }), el('i', { style: `height:${pc(base)}` }),
          l > base ? el('i', { class: 'piu', style: `height:${pc(l - base)};bottom:${pc(base)}` }) : null),
        el('span', { 'aria-hidden': 'true' }, new Date(d.giorno + 'T00:00:00').toLocaleDateString(loc(), { weekday: 'short' })),
        el('small', { 'aria-hidden': 'true' }, d.lavorate == null ? ' ' : hm(l)));
    }));
  }

  // il perché di una timbratura a mano: due motivi pronti, oppure lo si scrive
  function campoMotivo() {
    const scelta = el('select', {}, ['dimenticato', 'problema', 'altro'].map(k => el('option', { value: k }, T['og_motivo_' + k])));
    const testo = el('input', { type: 'text', maxlength: '300' });
    const cTesto = campo(T.og_motivo_quale, testo, null, 'largo');
    cTesto.hidden = true;
    scelta.addEventListener('change', () => { cTesto.hidden = scelta.value !== 'altro'; if (!cTesto.hidden) testo.focus(); });
    return { campi: [campo(T.og_motivo, scelta), cTesto], valore: () => (scelta.value === 'altro' ? testo.value.trim() : T['og_motivo_' + scelta.value]) };
  }

  function moduloDimenticata(t) {
    const giorni = [];
    for (let i = 0; i <= 7; i++) { const g = piuGiorni(t.oggi, -i); if (!t.dal || g >= t.dal) giorni.push(g); }
    if (!giorni.includes(dimGiorno)) dimGiorno = t.oggi;
    const azione = el('select', {}, AZIONI_TIMB.map(a => el('option', { value: a }, T['timb_az_' + a])));
    const giorno = el('select', { onchange: () => { dimGiorno = giorno.value; } },
      giorni.map(g => el('option', { value: g, selected: g === dimGiorno }, g === t.oggi ? T.og_oggi : maiuscola(giornoLungo(g)))));
    const ora = el('input', { type: 'time', required: true });
    const motivo = campoMotivo();
    const msg = el('p', { class: 'msg', role: 'status' });
    const g = t.giornata;
    return el('div', { class: 'og-dimenticato' },
      g.timbrature.length ? listaTimbrature(g, t.fuso, { togli: x => x.a_mano, dopo: () => mostraSezione({ silenzioso: true }) }) : null,
      el('form', { onsubmit: async e => {
        e.preventDefault();
        if (!motivo.valore()) { msg.textContent = T.err_nota_obbligatoria; msg.className = 'msg err'; return; }
        lavori++;
        try {
          await rpc('timbratura_aggiungi', { pid: profilo.persona.id, giorno: giorno.value, ora: ora.value, azione: azione.value, nota: motivo.valore() });
          lavori--; dimAperta = false; dimGiorno = null;
          avviso(T.timb_aggiunta);
          await mostraSezione({ silenzioso: true });
        } catch (x) { lavori--; msg.textContent = messaggioErrore(x); msg.className = 'msg err'; }
      } },
        el('div', { class: 'modulo' }, campo(T.og_cosa, azione), campo(T.reg_giorno, giorno), campo(T.og_a_che_ora, ora), motivo.campi),
        el('div', { class: 'azioni-modulo' }, el('button', { class: 'btn', type: 'submit' }, T.timb_aggiungi), msg)));
  }

  // il collaboratore esterno: un tocco per dire se è raggiungibile (niente entrata e uscita, niente orari)
  function cardRaggiungibile(t) {
    const segna = async stato => {
      if (premendo || stato === t.stato) return;
      premendo = true;
      try { segnaOggi(await rpc('stato_imposta', { stato })); avviso(T.og_ora_vedono(T['og_coll_' + stato])); }
      catch (e) { errore(e); } finally { premendo = false; ridisegnaStato(); }
    };
    return el('section', { class: 'card og-stato', 'aria-labelledby': 'ogTuoStato' }, el('h2', { id: 'ogTuoStato' }, T.og_tuo_stato),
      el('div', { class: 'og-tre' }, ['al_lavoro', 'in_pausa', 'fuori'].map(s => el('button', { type: 'button', 'aria-pressed': String(s === t.stato),
        onclick: () => segna(s) }, el('i', { class: 'semaforo grande s-' + s, 'aria-hidden': 'true' }), T['og_coll_' + s]))),
      el('p', { class: 'spiega' }, T.og_coll_spiega));
  }

  // ---- le cose da fare: solo se ce ne sono
  // manca la fine di una giornata: una domanda sola
  function voceFine(a, fuso) {
    const ora = el('input', { type: 'time', required: true });
    const motivo = campoMotivo();
    const msg = el('p', { class: 'msg', role: 'status' });
    const dalle = oraDi(a.dal, fuso);
    return el('form', { class: 'og-voce', onsubmit: async e => {
      e.preventDefault();
      if (ora.value <= dalle) { msg.textContent = T.og_fine_dopo(dalle); msg.className = 'msg err'; return; }
      if (!motivo.valore()) { msg.textContent = T.err_nota_obbligatoria; msg.className = 'msg err'; return; }
      lavori++;
      try {
        await rpc('timbratura_aggiungi', { pid: profilo.persona.id, giorno: a.giorno, ora: ora.value, azione: 'uscita', nota: motivo.valore() });
        lavori--;
        avviso(T.og_fine_a_posto(maiuscola(giornoLungo(a.giorno))));
        await mostraSezione({ silenzioso: true });
      } catch (x) { lavori--; msg.textContent = messaggioErrore(x); msg.className = 'msg err'; }
    } },
      el('p', {}, T.og_fine_domanda(giornoLungo(a.giorno))),
      el('small', {}, a.stato === 'in_pausa' ? T.og_fine_pausa(dalle) : T.og_fine_manca(oraDi(a.entrata, fuso))),
      el('div', { class: 'modulo' }, campo(T.og_fine_ora, ora), motivo.campi),
      el('div', { class: 'azioni-modulo' }, el('button', { class: 'btn primary', type: 'submit' }, T.salva_btn), msg));
  }
  const voceFila = (titolo, sotto, ...bottoni) => el('div', { class: 'og-voce og-fila' }, el('div', {}, el('p', {}, titolo), el('small', {}, sotto)), bottoni);
  const voceDocumento = d => voceFila(T.og_doc_leggi(d.titolo), T.og_doc_poi,
    el('button', { class: 'btn', type: 'button', onclick: () => apriDocumento(d) }, T.apri),
    el('button', { class: 'btn pos', type: 'button', onclick: async e => {
      e.currentTarget.disabled = true;
      try { await rpc('prendi_visione', { doc: d.id }); avviso(T.salvato); } catch (x) { errore(x); }
      mostraSezione({ silenzioso: true });
    } }, T.presa_visione));
  const voceNota = x => voceFila(T.og_nota_invia(x.titolo || T.nota_n(x.numero)),
    x.scadenza ? (x.in_ritardo ? T.scaduta_il(data(x.scadenza)) : T.entro_il(data(x.scadenza))) : T.og_nota_mese(meseAnno(x.mese)),
    el('button', { class: 'btn', type: 'button', onclick: () => vaiANota(x.id) }, T.apri));

  // si apre una sezione già sul suo modulo
  const vaiAlModulo = id => { alModulo = id; location.hash = id; };
  // lo scontrino: si sceglie subito (il telefono propone fotocamera, foto o file), poi si prosegue nelle note spese
  function scegliScontrino() {
    const inp = el('input', { type: 'file', accept: 'image/*,application/pdf', multiple: true, hidden: true });
    inp.addEventListener('change', () => {
      const f = Array.from(inp.files);
      inp.remove();
      if (f.length) { fileInAttesa = f; location.hash = 'spese'; }
    });
    document.body.append(inp);
    inp.click();
  }
  function cardScelte() {
    const b = (icona, testo, fai) => el('button', { type: 'button', onclick: fai }, iconaTratto(icona), testo);
    const vai = id => () => { location.hash = id; };
    return el('section', { class: 'og-scelte', 'aria-label': T.og_scelte }, collaboratore()
      ? [b('disponibilita', T.og_scelta_disponibilita, () => vaiAlModulo('disponibilita')),
        b('trasferte', T.trasf_nuova, () => vaiAlModulo('trasferte')), b('documenti', T.sez_documenti, vai('documenti'))]
      : [b('assenze', T.og_scelta_ferie, () => vaiAlModulo('assenze')), b('spese', T.og_scelta_scontrino, scegliScontrino),
        b('trasferte', T.trasf_nuova, () => vaiAlModulo('trasferte')), b('documenti', T.og_scelta_cedolini, vai('documenti'))]);
  }
  // chi oggi è assente o in trasferta, con le stesse informazioni del calendario dei colleghi (senza motivi)
  function cardTeam(d, giorno, limite) {
    const nome = {};
    for (const p of d.persone) if (!p.io) nome[p.id] = `${p.nome} ${p.cognome}`;
    const adesso = x => nome[x.persona_id] && x.dal <= giorno && x.al >= giorno;
    const fino = x => (x.al > giorno && x.al < limite ? T.og_fino(giornoBreve(x.al)) : '');
    const righe = [
      ...d.assenze.filter(a => adesso(a) && a.stato === 'approvata').map(a => ['assente', nome[a.persona_id],
        (a.parziale ? T.og_team_parziale : a.indisponibile ? T.og_team_nondisp : T.og_team_assente) + fino(a)]),
      ...d.trasferte.filter(adesso).map(t => ['trasferta', nome[t.persona_id], T.og_team_trasferta(t.luogo) + fino(t)])];
    return el('section', { class: 'card og-team' }, el('h2', {}, T.og_team),
      righe.length ? el('ul', {}, righe.slice(0, 8).map(([tipo, chi, cosa]) => el('li', {}, el('i', { class: tipo, 'aria-hidden': 'true' }),
        el('span', {}, chi), el('span', {}, cosa)))) : el('p', { class: 'vuoto' }, T.og_team_nessuno),
      el('button', { class: 'og-testo', type: 'button', onclick: () => { location.hash = 'colleghi'; } }, T.og_apri_calendario));
  }

  async function vistaOggi(main) {
    const giorno = oggiSede(), limite = piuGiorni(giorno, 60), pid = profilo.persona.id;
    const [t, docs, note, cal] = await Promise.all([timbro() ? leggiOggi() : null,
      rpc('documenti_elenco', { pid }).catch(() => []),
      puoNoteSpese() ? rpc('note_da_consegnare').catch(() => []) : [],
      rpc('calendario_colleghi', { inizio: giorno, fine: limite }).catch(() => null)]);
    giornoPagina = giorno;
    const attiva = !!(t && t.attiva);
    boxStato = attiva ? el('div', { class: 'og-1' }, t.collaboratore ? cardRaggiungibile(t) : cardGiornata(t)) : null;
    const daLeggere = docs.filter(d => d.presa_visione_richiesta && !d.presa_visione_il);
    const voci = [
      ...(attiva ? t.aperte || [] : []).map(a => voceFine(a, t.fuso)),
      ...daLeggere.map(voceDocumento),
      ...note.slice(0, 3).map(voceNota),
      oreDaConfermare ? voceFila(T.og_ore_conferma, T.reg_mancano(oreDaConfermare),
        el('button', { class: 'btn', type: 'button', onclick: () => { location.hash = 'ore'; } }, T.apri)) : null].filter(Boolean);
    const fare = voci.length ? el('section', { class: 'card og-fare og-2' }, el('h2', {}, T.og_da_fare(voci.length)), voci) : null;
    const scelte = el('div', { class: 'og-3' }, cardScelte());
    const team = cal ? el('div', { class: 'og-4' }, cardTeam(cal, giorno, limite)) : null;
    metti(main, el('div', { class: 'og-saluto' }, el('h1', {}, T.og_ciao(profilo.persona.nome)), el('p', {}, maiuscola(giornoLungo(giorno, true)))),
      el('div', { class: 'og' }, el('div', {}, boxStato || scelte, fare), el('div', {}, boxStato ? scelte : null, team)));
    disegnaPillola();
  }

  // sul computer lo stato e i pulsanti stanno in testata, in tutte le pagine; sul telefono c'è la barra in basso
  function disegnaPillola() {
    const box = $('pillola'), t = mioOggi;
    const si = timbro() && !!t && t.attiva && !t.collaboratore;
    box.hidden = !si;
    const punto = $('fondo').querySelector('.semaforo');
    if (punto) punto.className = 'semaforo s-' + (timbro() && t && t.attiva ? t.stato : 'niente');
    if (!si) { metti(box); return; }
    const s = t.stato, vuota = !t.giornata.timbrature.length;
    const testo = el('span', {});
    const nome = s === 'fuori' ? (vuota ? T.sem_fuori : T.og_finito) : T[SEM[s]];
    orologio(testo, () => { testo.textContent = nome + (t.conOre && !vuota ? ' · ' + hm(lavorateAdesso(t)) : ''); });
    const b = (azione, etichetta, primo) => pulsanteTimbra(azione, etichetta, 'btn piccolo' + (primo ? ' primary' : ''));
    metti(box, pallino(null, s), testo, s === 'al_lavoro' ? [b('pausa', T.og_pil_pausa), b('uscita', T.og_pil_uscita)]
      : s === 'in_pausa' ? b('ripresa', T.og_pil_ripresa, true) : b('entrata', vuota ? T.og_pil_entrata : T.og_pil_ripresa, vuota));
  }

  // ---- la barra in basso del telefono. «Per me»: quattro sezioni e «Altro» con il resto; «Gestione»: le voci del menu,
  // e se sono più di cinque le prime quattro e «Altro»
  const IN_FONDO = () => (collaboratore() ? ['oggi', 'colleghi', 'disponibilita', 'trasferte'] : ['oggi', 'colleghi', 'assenze', 'spese']);
  function disegnaFondo(att) {
    const barra = $('fondo');
    let voci = [];
    if (att && att.area === 'mio' && visibili().some(s => s.id === 'oggi')) {
      const conta = { spese: noteDaConsegnare, altro: oreDaConfermare }, qui = IN_FONDO().includes(att.id) ? att.id : 'altro';
      voci = [...IN_FONDO().filter(id => visibili().some(s => s.id === id)), 'altro']
        .map(id => ({ id, icona: id, nome: T['fondo_' + id], conta: conta[id] || 0, qui: id === qui }));
    } else if (att && att.area === 'gestione') {
      const tutte = vociGestione(), prime = tutte.length > 5 ? tutte.slice(0, 4) : tutte;
      voci = prime.map(v => ({ id: v.id, icona: v.icona, nome: v.nome, conta: v.gruppo === 'fare' ? quanteCose() : 0, qui: v.gruppo === att.gruppo }));
      if (tutte.length > 5) voci.push({ id: 'menu', icona: 'altro', nome: T.fondo_altro, conta: 0, qui: !voci.some(v => v.qui) });
      if (voci.length < 2) voci = [];
    }
    const si = voci.length > 0;
    barra.hidden = !si;
    document.body.classList.toggle('con-fondo', si);
    // «Esci» sta in «Altro»: dove «Altro» non c'è resta in testata
    document.body.classList.toggle('con-altro', voci.some(v => v.icona === 'altro'));
    if (!si) { metti(barra); return; }
    barra.setAttribute('aria-label', T.sezioni);
    metti(barra, voci.map(v => el('button', { type: 'button', 'aria-current': v.qui ? 'page' : null,
      onclick: () => { if (location.hash === '#' + v.id) window.scrollTo(0, 0); else location.hash = v.id; } },
      el('span', { class: 'fondo-icona' }, iconaTratto(v.icona), v.id === 'oggi' ? el('i', { class: 'semaforo s-niente', 'aria-hidden': 'true' }) : null,
        v.conta > 0 ? el('span', { class: 'conta' }, v.conta) : null),
      v.nome)));
  }
  // «Altro» di Gestione, sul telefono: le voci di menu che non stanno nella barra
  async function vistaMenu(main) {
    const voce = (testo, fai) => el('li', {}, el('button', { type: 'button', onclick: fai }, testo));
    metti(main, el('div', { class: 'sezione-testa' }, el('h1', {}, T.fondo_altro)),
      el('ul', { class: 'card og-altro' }, vociGestione().slice(4).map(v => voce(v.nome, () => { location.hash = v.id; }))),
      el('ul', { class: 'card og-altro' }, visibili().some(s => s.area === 'mio') ? voce(T.torna_mie, () => vaiArea('mio')) : null,
        voce(L === 'it' ? 'English' : 'Italiano', () => $('lingua').click()), voce(T.esci, () => A.esci())));
  }
  // «Altro»: le sezioni che non stanno nella barra, l'icona sul telefono, la lingua e l'uscita
  async function vistaAltro(main) {
    const resto = visibili().filter(s => s.area === 'mio' && s.id !== 'altro' && !IN_FONDO().includes(s.id));
    const voce = (testo, fai, conta) => el('li', {}, el('button', { type: 'button', onclick: fai }, testo, conta ? el('span', { class: 'conta' }, conta) : null));
    metti(main, el('div', { class: 'sezione-testa' }, el('h1', {}, T.fondo_altro)),
      el('ul', { class: 'card og-altro' }, resto.map(s => voce(T[s.t], () => { location.hash = s.id; }, s.id === 'ore' ? oreDaConfermare : 0))),
      el('details', { class: 'card' }, el('summary', {}, T.og_icona), el('ul', { class: 'og-passi' }, el('li', {}, T.og_icona_iphone), el('li', {}, T.og_icona_android))),
      el('ul', { class: 'card og-altro' }, voce(L === 'it' ? 'English' : 'Italiano', () => $('lingua').click()), voce(T.esci, () => A.esci())));
  }

  // le timbrature di un giorno, con «Togli» dove è permesso (il database ricontrolla)
  function listaTimbrature(g, fuso, opz) {
    return el('ul', { class: 'timb-lista' }, g.timbrature.map(x => el('li', {},
      el('span', { class: 'timb-ora' }, oraDi(x.quando, fuso)),
      el('span', {}, T['timb_az_' + x.azione]),
      x.a_mano ? el('span', { class: 'sotto' }, T.timb_a_mano + (x.nota ? ': ' + x.nota : '')) : null,
      opz.togli && opz.togli(x) ? conConferma(T.togli, T.conferma_togli_breve, async () => {
        try { await rpc('timbratura_togli', { tid: x.id }); avviso(T.timb_tolta); await opz.dopo(); } catch (e) { errore(e); }
      }) : null)));
  }

  // l'ufficio aggiunge una timbratura in un giorno (la persona usa moduloDimenticata, in «Oggi»)
  function moduloTimbratura(opz) {
    const giorno = el('select', {}, opz.giorni.map(g => el('option', { value: g, selected: g === opz.giorno }, giornoBreve(g))));
    const ora = el('input', { type: 'time', required: true });
    const azione = el('select', {}, AZIONI_TIMB.map(a => el('option', { value: a }, T['timb_az_' + a])));
    const nota = el('input', { type: 'text', maxlength: '300', required: !!opz.notaObbligatoria });
    const msg = el('p', { class: 'msg', role: 'status' });
    // se al giorno manca la fine del lavoro si propone «Fine»
    const proponi = () => { azione.value = (opz.manca || []).includes(giorno.value) ? 'uscita' : 'entrata'; };
    giorno.addEventListener('change', proponi);
    proponi();
    return el('form', { class: 'modulo-dentro', onsubmit: async e => {
      e.preventDefault();
      if (opz.notaObbligatoria && !nota.value.trim()) { msg.textContent = T.err_nota_obbligatoria; msg.className = 'msg err'; return; }
      lavori++;
      try {
        await rpc('timbratura_aggiungi', { pid: opz.pid, giorno: giorno.value, ora: ora.value, azione: azione.value,
          nota: nota.value.trim() || null });
        lavori--;
        avviso(T.timb_aggiunta);
        await opz.dopo(giorno.value);
      } catch (x) { lavori--; msg.textContent = messaggioErrore(x); msg.className = 'msg err'; }
    } },
      el('div', { class: 'modulo' },
        opz.giorni.length > 1 ? campo(T.reg_giorno, giorno) : null,
        campo(T.timb_ora, ora), campo(T.timb_azione, azione),
        campo(opz.notaObbligatoria ? T.timb_perche : T.nota, nota, null, 'largo')),
      el('div', { class: 'azioni-modulo' }, el('button', { class: 'btn', type: 'submit' }, T.timb_aggiungi), msg));
  }

  // il mese di un dipendente che timbra, per l'ufficio o il consulente (Presenze); la persona ha «Le mie ore».
  // opz: titolo, strumenti, giorno (aperto), dopo(giorno) dopo una modifica, chiudi
  function cardMeseTimb(m, opz) {
    const fuso = fusoDi(m.societa);
    const corregge = !!m.puoi_correggere;
    const tot = m.totali;
    const dettaglio = el('div', { class: 'timb-dettaglio' });
    let scelto = null;
    const righe = m.giorni.map(d => {
      const g = d.giornata;
      const diff = Number(d.in_piu) - Number(d.in_meno);
      const lavorate = d.futuro ? '' : d.oggi ? (g && g.timbrature.length ? hm(g.lavorate_ora) : '')
        : d.fonte === 'previste' ? '–' : el('strong', {}, hm(d.lavorate));
      const st = d.straordinario;
      const tr = el('tr', { class: d.futuro ? 'futuro' : null },
        el('td', {}, giornoBreve(d.giorno),
          d.festivo ? el('span', { class: 'sotto' }, d.festivo) : null,
          (d.assenze || []).length ? el('span', { class: 'sotto' }, d.assenze.map(a => `${nomeTipo(null, a.tipo)} ${hm(a.ore)}`).join(', ')) : null),
        el('td', { class: 'num' }, hm(d.previste)),
        el('td', {}, g && g.timbrature.length ? el('span', { class: 'timb-intervalli' }, intervalliDi(g, fuso))
          : el('span', { class: 'sotto' }, d.futuro || d.oggi ? '' : d.fonte === 'registro' ? T.timb_da_registro : Number(d.previste) > 0 ? T.timb_senza : ''),
          g && g.uscita_mancante ? el('span', { class: 'sotto attenzione' }, T.timb_manca_uscita) : null),
        el('td', { class: 'num' }, lavorate),
        el('td', { class: 'num diff-giorno' }, d.timbratura && diff ? (diff > 0 ? '+' : '') + hm(diff) : ''),
        el('td', {}, st ? el('span', {}, hm(st.ore), ' ', stato(st.stato)) : null),
        el('td', { class: 'azioni' }, !d.futuro && (g || corregge) ? el('button', { class: 'btn piccolo', type: 'button',
          'aria-expanded': 'false', onclick: e => apri(d, e.currentTarget) }, T.timb_dettaglio) : null));
      return tr;
    });
    // sotto i giorni, il conto della settimana: è quello che vale (i giorni si compensano fra loro)
    const settimanaDi = iso => (m.settimane || []).find(s => s.lunedi === lunediDi(iso)) || null;
    const rigaSettimana = s => {
      const piu = Number(s.in_piu), meno = Number(s.in_meno), conf = Number(s.autorizzate), resta = Number(s.non_autorizzate);
      const nota = !s.chiusa ? T.timb_sett_in_corso : s.mese !== m.mese ? T.timb_sett_conta(new Date(s.mese + 'T00:00:00').toLocaleDateString(loc(), { month: 'long' })) : null;
      return el('tr', { class: 'settimana' },
        el('td', {}, T.timb_sett(data(s.lunedi).slice(0, 5), data(s.domenica).slice(0, 5)), nota ? el('span', { class: 'sotto' }, nota) : null),
        el('td', { class: 'num' }, hm(s.previste)), el('td', {}),
        el('td', { class: 'num' }, hm(s.lavorate)),
        el('td', { class: 'num ' + (piu > 0 ? 'piu' : meno > 0 ? 'meno' : '') }, !s.chiusa ? '' : piu > 0 ? '+' + hm(piu) : meno > 0 ? hm(-meno) : T.timb_sett_pari),
        el('td', {}, conf > 0 ? el('span', {}, T.timb_sett_confermate(hm(conf))) : null,
          resta > 0 ? el('span', { class: 'sotto' }, T.timb_non_autorizzate(hm(resta))) : null),
        el('td', {}));
    };
    const righeTutte = [];
    m.giorni.forEach((d, i) => {
      righeTutte.push(righe[i]);
      const dopo = m.giorni[i + 1];
      if (dopo && lunediDi(dopo.giorno) === lunediDi(d.giorno)) return;
      const s = settimanaDi(d.giorno);
      if (s) righeTutte.push(rigaSettimana(s));
    });
    function apri(d, bottone) {
      box.querySelectorAll('[aria-expanded="true"]').forEach(b => b.setAttribute('aria-expanded', 'false'));
      box.querySelectorAll('tr.scelta').forEach(r => r.classList.remove('scelta'));
      if (scelto === d.giorno) { scelto = null; metti(dettaglio); if (opz.scelto) opz.scelto(null); return; }
      scelto = d.giorno;
      if (opz.scelto) opz.scelto(d.giorno);
      bottone.setAttribute('aria-expanded', 'true');
      bottone.closest('tr').classList.add('scelta');
      const g = d.giornata;
      const limite = piuGiorni(m.oggi, -7);
      const parti = [el('h3', {}, giornoBreve(d.giorno))];
      if (g && g.timbrature.length) {
        parti.push(listaTimbrature(g, fuso, {
          togli: x => corregge || (m.mia && x.a_mano && d.giorno >= limite),
          dopo: () => opz.dopo(d.giorno) }));
        parti.push(el('p', { class: 'sotto' }, T.timb_riepilogo_giorno(hm(g.lavorate), hm(g.pausa))));
      } else parti.push(el('p', { class: 'sotto' }, T.timb_nessuna));
      if (corregge) {
        parti.push(el('h4', {}, T.timb_aggiungi_ufficio),
          moduloTimbratura({ pid: m.persona_id, giorni: [d.giorno], giorno: d.giorno, manca: g && g.uscita_mancante ? [d.giorno] : [], dopo: () => opz.dopo(d.giorno) }));
        parti.push(moduloAutorizza(m, d, settimanaDi(d.giorno), () => opz.dopo(d.giorno)));
      } else if (m.mia && d.giorno >= limite) parti.push(el('p', { class: 'sotto' }, T.timb_correggi_sopra));
      metti(dettaglio, el('div', { class: 'cal-dettaglio' }, parti));
    }
    const voci = [
      [T.timb_tot_lavorate, tot.lavorate, ''],
      [T.timb_tot_straordinari, tot.straordinari, ''],
      [T.timb_tot_non_aut, tot.straordinari_non_autorizzati, ''],
      [T.timb_tot_in_meno, tot.ore_in_meno, ''],
      [T.timb_tot_recuperare, tot.da_recuperare, Number(tot.da_recuperare) > 0 ? 'attenzione' : ''],
      [T.timb_tot_mancanti, tot.ore_mancanti, Number(tot.ore_mancanti) > 0 ? 'attenzione' : ''],
    ];
    const box = el('div', { class: 'card' },
      el('div', { class: 'registro-testa' }, el('h2', {}, opz.titolo),
        el('div', { class: 'strumenti' }, opz.strumenti || null,
          opz.chiudi ? el('button', { class: 'btn piccolo', type: 'button', onclick: opz.chiudi }, T.chiudi) : null)),
      m.attiva ? null : el('p', { class: 'spiega' }, T.timb_spenta_mese),
      el('div', { class: 'timb-totali' }, voci.map(([t, v, c]) => el('div', { class: c || null }, el('span', {}, t), el('strong', {}, hm(v))))),
      el('p', { class: 'spiega' }, T.timb_recupero_spiega(Number(tot.giorni_timbrature) || 0)),
      tabella([T.reg_giorno, { t: T.reg_previste, c: 'num' }, T.timb_col_timbrature, { t: T.reg_lavorate, c: 'num' },
        { t: T.timb_col_diff, c: 'num' }, T.timb_col_straordinario, ''], righeTutte, T.nessuno),
      dettaglio);
    if (opz.giorno) {
      const d = m.giorni.find(x => x.giorno === opz.giorno);
      const b = d && righe[m.giorni.indexOf(d)].querySelector('td.azioni button');
      if (b) apri(d, b);
    }
    return box;
  }

  // l'ufficio conferma le ore in più: si scrivono su un giorno, ma contano per la settimana; si può annullare
  function moduloAutorizza(m, d, s, dopo) {
    const st = d.straordinario;
    const msg = el('p', { class: 'msg', role: 'status' });
    // si propone il quarto d'ora pieno sotto le ore della settimana ancora da confermare (1:08 → 1:00)
    const resta = s && s.chiusa ? Number(s.non_autorizzate) : 0;
    if (!st && resta <= 0) return el('p', { class: 'sotto' }, s && !s.chiusa ? T.timb_sett_aperta : T.timb_nessun_piu);
    const proposte = st ? Number(st.ore) : Math.min(12, Math.max(0.25, Math.floor(resta * 4 + 1e-6) / 4));
    const ore = el('input', { type: 'number', min: '0.25', max: '12', step: '0.25', value: String(proposte), required: true });
    const nota = el('input', { type: 'text', maxlength: '300' });
    const form = el('form', { class: 'modulo-dentro', onsubmit: async e => {
      e.preventDefault();
      lavori++;
      try {
        await rpc('straordinario_registra', { pid: m.persona_id, giorno: d.giorno, ore: Number(ore.value), nota: nota.value.trim() || null });
        lavori--; avviso(T.timb_autorizzato); await contaDaDecidere(); await dopo();
      } catch (x) { lavori--; msg.textContent = messaggioErrore(x); msg.className = 'msg err'; }
    } },
      el('div', { class: 'modulo' }, campo(T.timb_ore_straordinario, ore), campo(T.nota, nota, null, 'largo')),
      el('div', { class: 'azioni-modulo' },
        el('button', { class: 'btn pos', type: 'submit' }, st && st.stato === 'richiesta' ? T.timb_approva_chiesto : st ? T.timb_cambia_autorizzate : T.timb_autorizza),
        st ? conConferma(st.stato === 'richiesta' ? T.rifiuta : T.timb_annulla_autorizzazione, T.conferma_togli_breve, async () => {
          try {
            if (st.stato === 'richiesta') await rpc('straordinario_decidi', { sid: st.id, approva: false, nota: nota.value.trim() || null });
            else await rpc('straordinario_annulla', { sid: st.id });
            avviso(T.salvato); await contaDaDecidere(); await dopo();
          } catch (x) { msg.textContent = messaggioErrore(x); msg.className = 'msg err'; }
        }, 'neg') : null, msg));
    return el('div', {}, el('h4', {}, T.timb_straordinario_giorno),
      el('p', { class: 'sotto' }, st ? T.timb_straordinario_stato(hm(st.ore), T['stato_' + st.stato], st.nota || '')
        : T.timb_in_piu(hm(resta))), form);
  }

  // scheda della persona: accendere e spegnere la timbratura (ufficio personale). Per un collaboratore esterno prima
  // l'avviso legale e una spunta esplicita (chiesto da Franco)
  function cardTimbraturaScheda(p, modifica) {
    const box = el('div', { class: 'card' });
    const disegna = () => {
      const msg = el('p', { class: 'msg', role: 'status' });
      const imposta = async (attiva, conferma) => {
        try {
          const r = await rpc('timbratura_imposta', { pid: p.id, attiva, conferma_collaboratore: !!conferma });
          p.timbratura_dal = attiva ? r.dal : null;
          avviso(T.salvato);
          if (profilo.persona && profilo.persona.id === p.id) { profilo.persona.timbratura = !!r.attiva; disegnaTestata(); }
          rpc('persone_elenco').then(x => { elencoPersone = x; }).catch(() => {});
          disegna();
        } catch (e) { msg.textContent = messaggioErrore(e); msg.className = 'msg err'; }
      };
      const attiva = !!p.timbratura_dal;
      let azioni = null;
      if (modifica && attiva) {
        azioni = el('div', { class: 'azioni-modulo' }, conConferma(T.timb_disattiva,
          p.collaboratore ? T.timb_disattiva_conferma_coll : T.timb_disattiva_conferma, () => imposta(false)), msg);
      } else if (modifica && !p.collaboratore) {
        azioni = el('div', { class: 'azioni-modulo' }, el('button', { class: 'btn', type: 'button',
          onclick: e => { e.currentTarget.disabled = true; imposta(true); } }, T.timb_attiva), msg);
      } else if (modifica) {
        const spunta = el('input', { type: 'checkbox' });
        const conferma = el('button', { class: 'btn', type: 'button', disabled: true, onclick: () => imposta(true, true) }, T.timb_attiva_conferma);
        spunta.addEventListener('change', () => { conferma.disabled = !spunta.checked; });
        const avvisoLegale = el('div', { class: 'avviso-legale', role: 'alert', hidden: true },
          el('strong', {}, T.timb_coll_titolo), el('p', {}, T.timb_coll_avviso),
          el('label', { class: 'campo spunta' }, spunta, T.timb_coll_spunta),
          el('div', { class: 'azioni-modulo' }, conferma, el('button', { class: 'btn piccolo', type: 'button',
            onclick: () => { avvisoLegale.hidden = true; apri.hidden = false; spunta.checked = false; conferma.disabled = true; } }, T.annulla), msg));
        const apri = el('button', { class: 'btn', type: 'button',
          onclick: () => { avvisoLegale.hidden = false; apri.hidden = true; } }, T.timb_attiva);
        azioni = [el('div', { class: 'azioni-modulo' }, apri), avvisoLegale];
      }
      metti(box, el('h3', {}, T.timb_scheda_titolo),
        el('p', {}, attiva ? el('span', { class: 'stato approvata' }, T.timb_attiva_dal(data(p.timbratura_dal)))
          : el('span', { class: 'stato annullata' }, T.timb_non_attiva)),
        el('p', { class: 'spiega' }, p.collaboratore ? T.timb_scheda_spiega_coll : T.timb_scheda_spiega),
        azioni);
    };
    disegna();
    return box;
  }

  // Gestione → Richieste: gli straordinari chiesti prima, da decidere (e, con «Tutte», quelli degli ultimi due mesi)
  async function cardStraordinariUfficio() {
    const lista = await rpc('straordinari_elenco', { solo_stato: filtroRichieste || null });
    if (!lista.length) return null;
    const righe = lista.map(s => {
      const nota = el('input', { type: 'text', maxlength: '300', placeholder: T.motivo_rifiuto, 'aria-label': T.motivo_rifiuto });
      const decidiS = async approva => {
        try {
          await rpc('straordinario_decidi', { sid: s.id, approva, nota: nota.value.trim() || null });
          avviso(T.decisa(T['stato_' + (approva ? 'approvata' : 'rifiutata')]));
          await contaDaDecidere(); mostraSezione();
        } catch (e) { errore(e); }
      };
      return el('tr', {},
        el('td', {}, s.persona, el('span', { class: 'sotto' }, nomeSocieta(s.societa))),
        el('td', {}, giornoBreve(s.giorno), el('span', { class: 'sotto' }, s.chiesto_prima ? T.timb_chiesto_il(data(s.creato_il)) : T.timb_dall_ufficio)),
        el('td', { class: 'num' }, hm(s.ore)),
        el('td', {}, stato(s.stato)),
        el('td', {}, s.nota || '', s.nota_ufficio ? el('span', { class: 'sotto' }, s.nota_ufficio) : null),
        el('td', { class: 'azioni' }, s.puoi_decidere ? [nota,
          el('button', { class: 'btn piccolo pos', type: 'button', onclick: () => decidiS(true) }, T.approva),
          el('button', { class: 'btn piccolo neg', type: 'button', onclick: () => decidiS(false) }, T.rifiuta)] : null));
    });
    return el('div', { class: 'card' }, el('h2', {}, T.timb_straordinari_ufficio),
      el('p', { class: 'spiega' }, T.timb_straordinari_ufficio_spiega),
      tabella([T.persona, T.reg_giorno, { t: T.ore_n, c: 'num' }, T.stato, T.nota, ''], righe));
  }

  // Gestione → Presenze: chi timbra nella società e il conto del mese; si apre il mese di una persona
  let timbAperto = null;   // { soc, pid, giorno }
  async function pannelloTimbrature(elenco) {
    if (!elenco.length) return null;
    const sotto = el('div', {});
    const apri = async (p, giorno) => {
      timbAperto = { soc: socPresenze, pid: p.persona_id, giorno: giorno || null };
      try {
        const m = await rpc('timbrature_mese', { pid: p.persona_id, mese: mesePresenze });
        metti(sotto, cardMeseTimb(m, { titolo: `${T.timb_mese} · ${p.cognome} ${p.nome}`, giorno,
          scelto: g => { if (timbAperto) timbAperto.giorno = g; },
          dopo: g => { if (timbAperto) timbAperto.giorno = g; return mostraSezione({ silenzioso: true }); },
          chiudi: () => { timbAperto = null; metti(sotto); } }));
        if (!giorno && sotto.isConnected) sotto.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      } catch (e) { errore(e); }
    };
    const righe = elenco.map(p => {
      const t = p.totali;
      return el('tr', {},
        el('td', {}, el('strong', {}, `${p.cognome} ${p.nome}`),
          el('span', { class: 'sotto' }, p.attiva ? T.timb_attiva_dal(data(p.dal)) : T.timb_non_attiva),
          Number(p.da_sistemare) ? el('span', { class: 'stato rifiutata' }, T.timb_giorni_da_sistemare(Number(p.da_sistemare))) : null,
          Number(p.straordinari_in_attesa) ? el('span', { class: 'stato richiesta' }, T.timb_in_attesa(Number(p.straordinari_in_attesa))) : null),
        el('td', { class: 'num' }, num(t.giorni_timbrature)),
        el('td', { class: 'num' }, hm(t.lavorate)),
        el('td', { class: 'num' }, hm(t.straordinari)),
        el('td', { class: 'num' }, hm(t.straordinari_non_autorizzati)),
        el('td', { class: 'num' }, hm(t.da_recuperare)),
        el('td', { class: 'num' }, hm(t.ore_mancanti)),
        el('td', { class: 'azioni' }, el('button', { class: 'btn piccolo', type: 'button', onclick: () => apri(p) }, T.reg_apri)));
    });
    const out = [el('div', { class: 'card' }, el('h2', {}, T.timb_presenze_titolo), el('p', { class: 'spiega' }, T.timb_presenze_spiega),
      tabellaSchede([T.persona, { t: T.timb_col_giorni, c: 'num' }, { t: T.reg_lavorate, c: 'num' }, { t: T.timb_tot_straordinari, c: 'num' },
        { t: T.timb_tot_non_aut, c: 'num' }, { t: T.timb_tot_recuperare, c: 'num' }, { t: T.timb_tot_mancanti, c: 'num' }, ''], righe)), sotto];
    if (timbAperto && timbAperto.soc === socPresenze) {
      const p = elenco.find(x => x.persona_id === timbAperto.pid);
      if (p) await apri(p, timbAperto.giorno); else timbAperto = null;
    }
    return out;
  }

  // ============================================================ «Da fare» (Gestione, 26/12/2026)
  // La prima pagina dell'ufficio personale e di chi segue lo sponsor, dal modello mockup-gestione.html scelto da Franco:
  // richieste, note spese, certificati, giornate senza la fine, ore in più, contratti che finiscono e Home Office in un
  // elenco solo, ognuna con il suo pulsante. I numeri nel menu e nelle schede sono questi stessi.
  const giorniA = iso => Math.round((Date.parse(iso + 'T00:00:00Z') - Date.parse(oggi() + 'T00:00:00Z')) / 864e5);
  const elencoNomi = l => new Intl.ListFormat(loc(), { type: 'conjunction' }).format(l);
  const nomeBreve = id => nomeSocieta(id).replace(/\s*\(.*\)$/, '');
  const etichettaDitta = id => (id ? ['\u2002', el('span', { class: 'ditta' }, nomeBreve(id))] : null);
  // un giorno e un periodo a parole: «da lunedì 11 a giovedì 14 gennaio»; l'anno solo se è lontano
  const giornoParole = iso => giornoLungo(iso, true)
    + (iso.slice(0, 4) !== oggi().slice(0, 4) && Math.abs(giorniA(iso)) > 150 ? ' ' + iso.slice(0, 4) : '');
  const aParole = (dal, al) => (!al || dal === al ? giornoParole(dal)
    : T.da_a(dal.slice(0, 7) === al.slice(0, 7) ? giornoLungo(dal) : giornoLungo(dal, true), giornoParole(al)));
  // le aziende da scegliere con un tocco: solo se sono più di una; conTutte: anche «Tutte»
  function ditte(lista, valore, cambia, conTutte) {
    if (lista.length < 2) return null;
    return el('div', { class: 'ditte', role: 'group', 'aria-label': T.societa },
      (conTutte ? [['', T.tutte_aziende_breve]] : []).concat(lista.map(s => [s.id, nomeBreve(s.id)])).map(([id, nome]) =>
        el('button', { type: 'button', 'aria-pressed': String(id === (valore || '')), onclick: () => cambia(id) }, nome)));
  }

  let cose = null, coseInVolo = null;
  const quanteCose = () => (cose ? cose.voci.length : 0);
  // una lettura per volta; nuove: dopo una decisione, quella già partita non basta
  function leggiCose(nuove) {
    if (coseInVolo && !nuove) return coseInVolo;
    const prima = coseInVolo;
    const questa = (prima ? prima.catch(() => null) : Promise.resolve()).then(raccogliCose).then(c => { cose = c; return c; })
      .finally(() => { if (coseInVolo === questa) coseInVolo = null; });
    coseInVolo = questa;
    return questa;
  }
  async function raccogliCose() {
    const uff = gestore(), spo = puoSponsor();
    let mancano = 0;
    const chiedi = (si, nome, args, vuoto) => (si ? rpc(nome, args).catch(() => { mancano++; return vuoto; }) : vuoto);
    const [richieste, straord, cert, note, tariffe, timb, persone, uk, scad, licenze] = await Promise.all([
      chiedi(uff, 'richieste_elenco', { solo_stato: 'richiesta' }, []),
      chiedi(uff, 'straordinari_elenco', { solo_stato: 'richiesta' }, []),
      chiedi(uff, 'certificati_elenco', { tutti: true }, []),
      chiedi(uff, 'note_elenco', { solo: 'da_approvare' }, []),
      chiedi(uff, 'veicoli_da_confermare', null, []),
      chiedi(uff, 'timbrature_da_fare', null, { fini: [], settimane: [] }),
      chiedi(uff, 'persone_elenco', null, []),
      chiedi(spo, 'ukvi_elenco', null, { da_fare: [], persone: [], societa: [] }),
      chiedi(spo, 'sponsor_scadenze', null, []),
      chiedi(spo, 'licenza_elenco', null, [])]);
    const chi = {};
    for (const p of persone) chi[p.id] = p;
    const nome = (pid, altrimenti) => (chi[pid] ? `${chi[pid].nome} ${chi[pid].cognome}` : altrimenti || '');
    const voci = [], scadenze = [];
    const metti1 = (tipo, gruppo, soc, pid, nomePersona, ordine, altro) =>
      voci.push(Object.assign({ tipo, gruppo, soc, pid, nome: nome(pid, nomePersona), ordine }, altro));
    for (const q of richieste) {
      if (q.puoi_decidere) metti1('richiesta', 'approvare', q.societa, q.persona_id, q.persona, '1' + q.dal, { q });
      else if (q.puoi_decidere_rinuncia) metti1('rinuncia', 'approvare', q.societa, q.persona_id, q.persona, '1' + q.dal, { q });
    }
    for (const s of straord) if (s.puoi_decidere) metti1('straordinario', 'approvare', s.societa, s.persona_id, s.persona, '2' + s.giorno, { s });
    for (const n of note) metti1('nota', 'approvare', n.societa, n.persona_id, n.persona, '3' + (n.inviata_il || ''), { n });
    for (const v of tariffe) {   // la tariffa porta solo «Cognome Nome»
      const p = persone.find(x => x.societa === v.societa && `${x.cognome} ${x.nome}` === v.persona);
      metti1('tariffa', 'approvare', v.societa, p ? p.id : null, v.persona, '4' + v.persona, { v });
    }
    for (const c of cert) if (c.stato === 'da_confermare') metti1('certificato', 'controllare', c.societa, c.persona_id, c.persona, '1' + c.caricato_il, { c });
    for (const x of timb.fini) metti1('fine', 'controllare', x.societa, x.persona_id, x.persona, '2' + x.giorno, { x });
    for (const x of timb.settimane) metti1('settimana', 'controllare', x.societa, x.persona_id, x.persona, '3' + x.lunedi, { x });
    // i contratti a termine: gli ultimi 60 giorni; chi ha già la data di fine del rapporto è deciso
    for (const p of persone) {
      if (!p.gestisci || !p.attivo || !p.dipendente || p.data_cessazione || p.tipo_contratto !== 'determinato' || !p.scadenza_contratto) continue;
      const g = giorniA(p.scadenza_contratto);
      if (g <= 30) metti1('contratto', g <= 14 ? 'urgenti' : 'controllare', p.societa, p.id, null, (g <= 14 ? '' : '4') + p.scadenza_contratto, { p, giorni: g });
      else if (g <= 60) scadenze.push({ quando: p.scadenza_contratto, testo: T.fare_scad_contratto(nome(p.id)), soc: p.societa, pid: p.id, scheda: 'dati' });
    }
    for (const u of uk.da_fare) {
      const soc = u.societa || (chi[u.persona_id] || {}).societa || (uk.societa || [])[0] || null;   // per una persona non c'è
      metti1('ukvi', u.livello === 'giallo' ? 'controllare' : 'urgenti', soc, u.persona_id, u.persona || laSocieta(soc),
        (u.livello === 'giallo' ? '5' : '') + u.scade_il, { u });
    }
    const socDi = {};
    for (const s of scad) {
      const soc = (chi[s.persona_id] || {}).societa || (uk.societa || [])[0] || null;
      socDi[s.persona_id] = soc;
      if (['scaduto', 'rosso'].includes(s.livello)) metti1('sponsor', 'urgenti', soc, s.persona_id, s.persona, s.data, { s });
      else scadenze.push({ quando: s.data, testo: T.fare_scad_sponsor(T['scad_breve_' + s.tipo] || s.tipo, s.persona), soc, pid: s.persona_id, scheda: 'sponsor' });
    }
    for (const x of licenze) for (const a of x.avvisi) if (a.livello === 'rosso') metti1('licenza', 'urgenti', x.societa, null, nomeBreve(x.societa), '0', { a });
    voci.sort((a, b) => a.ordine.localeCompare(b.ordine));
    scadenze.sort((a, b) => a.quando.localeCompare(b.quando));
    return { voci, scadenze, uk, persone: chi, mancano };
  }

  // una decisione presa dall'elenco: i pulsanti si spengono, poi l'avviso (con «Annulla» dove si può tornare
  // indietro) e l'elenco aggiornato
  async function decidiVoce(riga, azione, testo, disfa, dopo) {
    const comandi = riga.querySelectorAll('button, input');
    comandi.forEach(x => { x.disabled = true; });
    lavori++;
    let r;
    try { r = await azione(); } catch (e) { comandi.forEach(x => { x.disabled = false; }); errore(e); return; } finally { lavori--; }
    avviso(testo, false, disfa ? { testo: T.og_annulla, fai: async () => {
      try { await disfa(r); avviso(T.og_annullato); } catch (e) { errore(e); }
      dopo();
    } } : null);
    dopo();
  }
  // il lavoratore nella pagina Sponsor: la sua scheda se si può aprire, altrimenti il solo pannello dello sponsor
  const apriLavoratore = pid => { const p = cose && cose.persone[pid]; if (p) apriScheda(p, 'sponsor'); else apriSponsor(pid); };
  function apriComunicazione(u, dopo) {
    const titolo = T.ukvi_registra;
    const corpo = el('div', { class: 'card' });
    metti(corpo, el('p', {}, el('strong', {}, `${nomeMotivo(u.motivo)}${u.persona ? ': ' + u.persona : ''}`)),
      moduloUkvi(u, { persone: cose.uk.persone || [], societa: cose.uk.societa || [], annulla: chiudiPannello,
        dopo: () => { chiudiPannello(); dopo(); } }));
    apriVelo(el('div', { class: 'pannello', role: 'dialog', 'aria-modal': 'true', 'aria-label': titolo },
      el('div', { class: 'pannello-testa' }, el('h2', {}, titolo),
        el('button', { class: 'btn piccolo', type: 'button', onclick: chiudiPannello }, T.chiudi)), corpo));
  }

  // chi altro manca negli stessi giorni, nella stessa società: una riga sotto la richiesta
  function altriAssenti(q, cal) {
    if (!cal) return [];
    const nomi = {};
    for (const p of cal.persone) if (p.societa === q.societa && p.id !== q.persona_id) nomi[p.id] = `${p.nome} ${p.cognome}`;
    const di = stato1 => [...new Set(cal.assenze.filter(a => nomi[a.persona_id] && a.stato === stato1 && a.dal <= q.al && a.al >= q.dal).map(a => nomi[a.persona_id]))];
    const via = di('approvata'), chieste = di('richiesta').filter(n => !via.includes(n));
    return [via.length ? el('small', { class: 'att' }, T.fare_manca_anche(elencoNomi(via), via.length)) : null,
      chieste.length ? el('small', {}, T.fare_chiede_anche(elencoNomi(chieste), chieste.length)) : null];
  }

  // una riga dell'elenco. o: ditta (il nome della società accanto alla persona), cal (il calendario per «manca anche»),
  // dopo (cosa ridisegnare)
  function voceCosa(v, o) {
    const dopo = o.dopo || (() => mostraSezione({ silenzioso: true }));
    const riga = el('div', { class: 'og-voce cosa-riga' });
    const comune = (titolo, righe, bottoni) => {
      metti(riga, el('div', { class: 'cosa-testo' }, el('p', {}, titolo, o.ditta ? etichettaDitta(v.soc) : null),
        righe.map(r => (r == null || r instanceof Node ? r : el('small', {}, r)))),
      el('div', { class: 'cosa-azioni' }, bottoni));
      return riga;
    };
    const b = (testo, fai, classe) => el('button', { class: 'btn' + (classe ? ' ' + classe : ''), type: 'button',
      'aria-label': `${testo}: ${v.nome}`, onclick: fai }, testo);
    // un campo in fondo alla riga (motivo del rifiuto, ora della fine); un secondo tocco lo chiude
    const sotto = (...figli) => {
      const c = riga.querySelector('.cosa-sotto');
      if (c) { c.remove(); return; }
      const f = el('form', { class: 'cosa-sotto', onsubmit: e => e.preventDefault() }, figli);
      riga.append(f);
      toccata = true;   // con un campo aperto l'aggiornamento automatico chiede prima
      const i = f.querySelector('input'); if (i) i.focus();
    };
    const conMotivo = (etichetta, aiuto, serve, fai) => () => {
      const m = el('input', { type: 'text', maxlength: '300', placeholder: aiuto, 'aria-label': aiuto });
      sotto(m, el('button', { class: 'btn neg', type: 'submit', onclick: () => {
        if (serve && !m.value.trim()) { avviso(T.err_motivo_mancante, true); m.focus(); return; }
        fai(m.value.trim() || null);
      } }, etichetta));
    };
    switch (v.tipo) {
      case 'richiesta': {
        const q = v.q, resta = q.disponibile != null ? Number(q.disponibile) - Number(q.durata) : null;
        const decidiQ = (esito, motivo) => decidiVoce(riga, () => rpc('decidi_richiesta', { rid: q.id, esito, motivo: motivo || null }),
          (esito === 'approvata' ? T.fare_approvata : T.fare_rifiutata)(v.nome), () => rpc('richiesta_riapri', { rid: q.id }), dopo);
        return comune(v.nome, [q.mia ? maiuscola(T.richiesta_tua) : null,
          el('span', { class: 'cosa-cosa' }, `${nomeTipo(q.tipo_id, q.tipo)}, ${aParole(q.dal, q.al)}`),
          [q.mezza_giornata ? T.mezza.toLowerCase() : quantita(q.durata, q.unita),
            resta == null || resta < 0 ? null : T.fare_restano(quantita(resta, q.unita), resta === 1)].filter(Boolean).join('. '),
          resta != null && resta < 0 ? el('small', { class: 'att' }, T.fare_supera(quantita(-resta, q.unita))) : null,
          q.nota ? `«${q.nota}»` : null, ...altriAssenti(q, v.cal || o.cal)],
        [b(T.approva, () => decidiQ('approvata'), 'si'), b(T.rifiuta, conMotivo(T.rifiuta, T.motivo_rifiuto, false, m => decidiQ('rifiutata', m)))]);
      }
      case 'rinuncia': {
        const q = v.q, accetta = (si, motivo) => decidiVoce(riga, () => rpc('decidi_rinuncia', { rid: q.id, accetta: si, motivo: motivo || null }),
          si ? T.rinuncia_accettata : T.rinuncia_rifiutata, null, dopo);
        return comune(v.nome, [el('span', { class: 'cosa-cosa' }, T.fare_rinuncia(nomeTipo(q.tipo_id, q.tipo).toLowerCase(), aParole(q.dal, q.al))),
          q.contatore ? T.fare_tornano(quantita(q.durata, q.unita), Number(q.durata)) : null, q.rinuncia_motivo ? `«${q.rinuncia_motivo}»` : null],
        [b(T.accetta, () => accetta(true), 'si'), b(T.rifiuta, conMotivo(T.rifiuta_rinuncia, T.motivo_obbligatorio, true, m => accetta(false, m)))]);
      }
      case 'straordinario': {
        const s = v.s, dec = approva => decidiVoce(riga, () => rpc('straordinario_decidi', { sid: s.id, approva, nota: null }),
          T.decisa(T['stato_' + (approva ? 'approvata' : 'rifiutata')]), null, dopo);
        return comune(v.nome, [el('span', { class: 'cosa-cosa' }, T.fare_straordinario(hm(s.ore), aParole(s.giorno))), s.nota ? `«${s.nota}»` : null],
          [b(T.approva, () => dec(true), 'si'), b(T.rifiuta, () => dec(false))]);
      }
      case 'nota': {
        const n = v.n;
        return comune(T.fare_nota(v.nome, soldi(n.totale, n.valuta)), [n.titolo || null,
          [T.n_spese(Number(n.n_spese)), Number(n.avvisi) ? T.fare_da_guardare(Number(n.avvisi)) : null].filter(Boolean).join(', ')],
        b(T.apri, () => apriNota(n.id)));
      }
      case 'tariffa':
        riga.append(el('div', { class: 'cosa-testo' }, el('p', {}, T.fare_tariffa(v.nome), o.ditta ? etichettaDitta(v.soc) : null),
          confermaTariffa(Object.assign({}, v.v, { persona: null }), async () => dopo())));
        return riga;
      case 'certificato': {
        const c = v.c, l = c.letto || {}, dal = c.dal || l.dal, al = c.al || l.al || dal;
        return comune(T.fare_certificato(v.nome), [dal ? T.fare_cert_date(aParole(dal, al)) : T.fare_cert_vuoto],
          b(T.cert_completa, () => completaCertificato(c, true)));
      }
      case 'fine': {
        const x = v.x, ora = el('input', { type: 'time', required: true, 'aria-label': T.og_fine_ora });
        const salva = () => { if (!ora.value) { ora.focus(); return; }
          decidiVoce(riga, () => rpc('timbratura_aggiungi', { pid: v.pid, giorno: x.giorno, ora: ora.value, azione: 'uscita', nota: null }), T.timb_aggiunta, null, dopo); };
        return comune(T.fare_manca_fine(v.nome, aParole(x.giorno)), [T.fare_manca_fine_nota(oraDi(x.entrata, fusoDi(v.soc)))],
          b(T.fare_scrivila, () => sotto(el('label', { class: 'campo' }, T.og_fine_ora, ora), el('button', { class: 'btn primary', type: 'submit', onclick: salva }, T.salva_btn))));
      }
      case 'settimana': {
        const x = v.x, scorsa = x.lunedi === piuGiorni(lunediDi(oggi()), -7);
        const dec = esito => () => decidiVoce(riga, () => rpc('settimana_ore_decidi', { pid: v.pid, settimana: x.lunedi, esito }),
          esito === 'conferma' ? T.fare_ore_ok(v.nome) : T.fare_ore_lasciate(v.nome),
          async r => { if (esito === 'lascia') await rpc('settimana_ore_decidi', { pid: v.pid, settimana: x.lunedi, esito: 'riapri' });
            else for (const sid of r.straordinari) await rpc('straordinario_annulla', { sid }); }, dopo);
        return comune(T.fare_ore(v.nome, hm(x.ore), scorsa ? null : aParole(x.lunedi, x.domenica)), [T.fare_ore_nota],
          [b(T.conferma_btn, dec('conferma')), b(T.fare_lascia, dec('lascia'))]);
      }
      case 'contratto':
        return comune((v.giorni < 0 ? T.fare_contratto_finito : T.fare_contratto)(v.nome, giornoParole(v.p.scadenza_contratto)),
          [el('small', { class: v.gruppo === 'urgenti' ? 'urg' : null }, v.giorni < 0 ? T.fare_contratto_scaduto : `${maiuscola(T.sp_giorni(v.giorni))}. ${T.fare_contratto_nota}`)],
          b(T.apri_scheda, () => apriScheda(v.p, 'dati')));
      case 'ukvi': {
        const u = v.u;
        return comune(T.fare_ukvi(nomeMotivo(u.motivo).toLowerCase(), v.nome), [infoUkvi(u),
          el('small', { class: v.gruppo === 'urgenti' ? 'urg' : null }, T.fare_entro(giornoParole(u.scade_il), T.sp_giorni(u.giorni)))],
        [b(T.registra_btn, () => apriComunicazione(u, dopo)), u.persona_id && !o.scheda ? b(T.apri_scheda, () => apriLavoratore(u.persona_id)) : null]);
      }
      case 'sponsor': {
        const s = v.s;
        return comune(T.fare_sponsor(T['scad_' + s.tipo] || s.tipo, v.nome), [el('small', { class: 'urg' }, s.tipo === 'rtw_mancante' ? T.fare_rtw_mancante(giornoParole(s.data), s.giorni < 0) : `${maiuscola(giornoParole(s.data))}, ${T.sp_giorni(s.giorni)}`)],
          o.scheda ? null : b(T.apri_scheda, () => apriLavoratore(s.persona_id)));
      }
      case 'licenza':
        return comune(T.fare_licenza, [testoAvvisoLic(v.a)], b(T.apri, () => { location.hash = 'licenza'; }));
    }
    return riga;
  }
  const gruppoCose = (g, lista, o) => (lista.length ? el('section', { class: 'card cose' + (g === 'urgenti' ? ' urgenti' : '') },
    el('h3', {}, T['fare_' + g], ' ', el('span', { class: 'quanti' }, lista.length)), lista.map(v => voceCosa(v, o))) : null);
  const cardScadenze = lista => (lista.length ? el('section', { class: 'card elenco-voci' }, el('h3', {}, T.fare_scadenze),
    lista.map(s => el('button', { class: 'voce-lista', type: 'button', onclick: () => {
      const p = cose.persone[s.pid]; if (p && s.scheda !== 'sponsor') apriScheda(p, s.scheda); else apriLavoratore(s.pid); } },
      el('span', {}, s.testo), el('span', { class: 'quando' }, data(s.quando))))) : null);

  // chi oggi non c'è o è in trasferta, per chi gestisce: con il tipo di assenza
  function cardOggiUfficio(cal, soc) {
    const o = oggi(), nome = {};
    for (const p of cal.persone) if (!soc || p.societa === soc) nome[p.id] = `${p.nome} ${p.cognome}`;
    const adesso = x => nome[x.persona_id] && x.dal <= o && x.al >= o;
    const fino = x => (x.al > o ? T.og_fino(giornoBreve(x.al)) : '');
    const righe = [...cal.assenze.filter(a => adesso(a) && a.stato === 'approvata').map(a => ['assente', nome[a.persona_id],
      (a.indisponibile ? T.cal_nondisp : nomeTipo(a.tipo_id, a.tipo)) + (a.mezza_giornata ? ` (${T.mezza.toLowerCase()})` : a.ore != null ? ` (${quantita(a.ore, 'ore')})` : '') + fino(a)]),
    ...(cal.trasferte || []).filter(adesso).map(t => ['trasferta', nome[t.persona_id], T.og_team_trasferta(t.luogo) + fino(t)])];
    return el('section', { class: 'card og-team' }, el('h3', {}, T.og_oggi),
      righe.length ? el('ul', {}, righe.map(([tipo, chi, cosa]) => el('li', {}, el('i', { class: tipo, 'aria-hidden': 'true' }),
        el('span', {}, chi), el('span', {}, cosa)))) : el('p', { class: 'vuoto' }, T.og_team_nessuno),
      el('button', { class: 'og-testo', type: 'button', onclick: () => { location.hash = 'calendario'; } }, T.og_apri_calendario));
  }

  let socFare = '';
  async function vistaFare(main) {
    const o = oggi(), limite = piuGiorni(o, 91);
    const [c, cal] = await Promise.all([leggiCose(),
      gestore() ? rpc('calendario_assenze', { inizio: o, fine: limite }).catch(() => null) : null]);
    // le richieste per giorni più lontani (o già passati): il calendario di quei giorni
    await Promise.all(c.voci.filter(v => v.tipo === 'richiesta' && (v.q.dal < o || v.q.al > limite)).slice(0, 10).map(async v => {
      const ultimo = piuGiorni(v.q.dal, 91);
      v.cal = await rpc('calendario_assenze', { inizio: v.q.dal, fine: v.q.al < ultimo ? v.q.al : ultimo }).catch(() => null);
    }));
    const mie = societaPer('ufficio_personale', 'sponsor');
    if (socFare && !mie.some(s => s.id === socFare)) socFare = '';
    const lista = c.voci.filter(v => !socFare || v.soc === socFare);
    const opz = { ditta: mie.length > 1 && !socFare, cal };
    const gruppi = ['urgenti', 'approvare', 'controllare'].map(g => gruppoCose(g, lista.filter(v => v.gruppo === g), opz)).filter(Boolean);
    const scad = c.scadenze.filter(s => !socFare || s.soc === socFare).slice(0, 8);
    metti(main, el('div', { class: 'sezione-testa' }, el('div', {}, el('h1', {}, T.sez_fare),
      el('p', { class: 'spiega' }, T.fare_quante(maiuscola(giornoLungo(o, true)), lista.length)))),
    ditte(mie, socFare, id => { socFare = id; mostraSezione({ silenzioso: true }); }, true),
    c.mancano ? el('p', { class: 'avviso-riga' }, T.fare_incompleta, ' ',
      el('button', { class: 'btn piccolo', type: 'button', onclick: () => mostraSezione() }, T.riprova)) : null,
    el('div', { class: 'due' }, el('div', {}, gruppi.length ? gruppi : c.mancano ? null
      : el('section', { class: 'card fatto' }, el('h3', {}, T.fare_tutto), el('p', { class: 'spiega' }, T.fare_tutto_spiega))),
    el('div', {}, cal ? cardOggiUfficio(cal, socFare) : null, cardScadenze(scad))));
  }

  // ========================================================= richieste
  let filtroRichieste = 'richiesta';
  async function vistaRichieste(main) {
    const [r, straord, cert] = await Promise.all([rpc('richieste_elenco', { solo_stato: filtroRichieste || null }),
      cardStraordinariUfficio(), cardCertificatiUfficio()]);
    const leggiSolo = !gestore();
    const righe = [];
    for (const q of r) {
      // una riga sotto per il motivo, usata da «Rifiuta», «Rifiuta la rinuncia» e
      // «Annulla per errore»: cambiano il testo d'aiuto e il pulsante
      const motivo = el('input', { type: 'text', maxlength: '300' });
      const esegui = el('button', { class: 'btn piccolo neg', type: 'button' });
      let azioneMotivo = null;
      esegui.addEventListener('click', () => azioneMotivo && azioneMotivo(motivo.value.trim()));
      const rigaMotivo = el('tr', { hidden: true }, el('td', { colspan: '8' },
        el('div', { class: 'azioni-modulo' }, el('label', { class: 'campo', style: 'flex:1' }, motivo), esegui,
          el('button', { class: 'btn piccolo', type: 'button', onclick: () => { rigaMotivo.hidden = true; } }, T.chiudi))));
      const chiediMotivo = (aiuto, etichetta, azione) => () => {
        motivo.placeholder = aiuto; motivo.setAttribute('aria-label', aiuto);
        esegui.textContent = etichetta; azioneMotivo = azione;
        rigaMotivo.hidden = false; motivo.focus();
      };
      let azioni = null;
      if (q.puoi_decidere) {
        azioni = [
          el('button', { class: 'btn piccolo pos', type: 'button', onclick: () => decidi(q, 'approvata') }, T.approva),
          el('button', { class: 'btn piccolo neg', type: 'button',
            onclick: chiediMotivo(T.motivo_rifiuto, T.rifiuta, m => decidi(q, 'rifiutata', m)) }, T.rifiuta)];
      } else if (q.puoi_decidere_rinuncia) {
        azioni = [
          el('button', { class: 'btn piccolo pos', type: 'button', onclick: () => decidiRinuncia(q, true) }, T.accetta_rinuncia),
          el('button', { class: 'btn piccolo neg', type: 'button',
            onclick: chiediMotivo(T.motivo_obbligatorio, T.rifiuta_rinuncia, m => decidiRinuncia(q, false, m)) }, T.rifiuta_rinuncia)];
      } else if (q.puoi_annullare) {
        azioni = el('button', { class: 'btn piccolo', type: 'button',
          onclick: chiediMotivo(T.motivo_obbligatorio, T.conferma_annullamento, m => annullaApprovata(q, m)) }, T.annulla_errore);
      }
      righe.push(el('tr', {},
        el('td', {}, q.persona, el('span', { class: 'sotto' }, [nomeSocieta(q.societa), q.mia ? T.richiesta_tua : null].filter(Boolean).join(' · '))),
        el('td', {}, nomeTipo(q.tipo_id, q.tipo), q.protocollo ? el('span', { class: 'sotto' }, `${T.protocollo}: ${q.protocollo}`) : null),
        el('td', {}, periodo(q)),
        el('td', { class: 'num' }, quantita(q.durata, q.unita)),
        el('td', { class: 'num' }, q.disponibile != null ? quantita(q.disponibile, q.unita) : ''),
        el('td', {}, stato(q.stato), q.deciso_da ? el('span', { class: 'sotto' }, q.deciso_da) : null,
          q.stato === 'approvata' && q.rinuncia_chiesta_il
            ? el('span', { class: 'sotto attenzione' }, T.rinuncia_chiesta(data(q.rinuncia_chiesta_il))) : null),
        el('td', {}, q.nota || '',
          q.stato === 'approvata' && q.rinuncia_motivo ? el('span', { class: 'sotto' }, `${T.motivo_della_rinuncia}: ${q.rinuncia_motivo}`) : null,
          q.nota_ufficio ? el('span', { class: 'sotto' }, q.nota_ufficio) : null),
        el('td', { class: 'azioni' }, azioni)));
      righe.push(rigaMotivo);
    }
    metti(main, 
      el('div', { class: 'sezione-testa' },
        el('div', {}, el('h1', {}, T.sez_richieste), leggiSolo ? el('p', { class: 'spiega' }, T.solo_lettura) : null),
        el('div', { class: 'strumenti' }, el('select', { class: 'filtro', 'aria-label': T.stato,
          onchange: e => { filtroRichieste = e.target.value; mostraSezione(); } },
          el('option', { value: 'richiesta', selected: filtroRichieste === 'richiesta' }, T.da_decidere),
          el('option', { value: '', selected: !filtroRichieste }, T.tutte_richieste)))),
      el('div', { class: 'card' }, tabellaSchede([T.persona, T.tipo, T.periodo, { t: T.quanto, c: 'num' },
        { t: T.saldo_dopo, c: 'num' }, T.stato, T.nota_ufficio, ''], righe,
        filtroRichieste ? T.nessuna_da_decidere : T.nessuno)),
      cert,
      straord,
      gestore() ? riquadroRegistra() : null);
  }

  // L'ufficio personale registra un'assenza per un dipendente che gestisce: malattia comunicata a voce,
  // ferie da inserire, assenza ingiustificata (solo l'ufficio, migrazione 33). Le persone si leggono
  // quando si apre il riquadro; aperto e persona scelta restano dopo un aggiornamento della pagina.
  let raAperto = false, raPid = '';
  function riquadroRegistra() {
    const scegli = el('select', { 'aria-label': T.persona });
    const corpo = el('div', {});
    const msg = el('p', { class: 'msg', role: 'status' });
    let caricate = false;
    async function mostraModulo() {
      raPid = scegli.value;
      metti(corpo);
      if (!raPid) return;
      try {
        const tipi = await rpc('tipi_per_persona', { pid: raPid });
        if (scegli.value !== raPid) return;
        metti(corpo, moduloRichiesta(tipi, raPid, () => { raPid = ''; raAperto = false; mostraSezione(); }, false));
      } catch (e) { msg.textContent = messaggioErrore(e); msg.className = 'msg err'; }
    }
    async function carica() {
      if (caricate) return;
      caricate = true;
      try {
        const persone = (await rpc('persone_elenco'))
          .filter(p => p.gestisci && p.dipendente && !p.collaboratore && p.attivo)
          .sort((x, y) => `${x.cognome} ${x.nome}`.localeCompare(`${y.cognome} ${y.nome}`, loc()));
        metti(scegli, el('option', { value: '' }, T.ra_scegli),
          persone.map(p => el('option', { value: p.id, selected: p.id === raPid }, `${p.cognome} ${p.nome} · ${nomeSocieta(p.societa)}`)));
        if (raPid && scegli.value === raPid) mostraModulo(); else raPid = '';
      } catch (e) { caricate = false; msg.textContent = messaggioErrore(e); msg.className = 'msg err'; }
    }
    scegli.addEventListener('change', mostraModulo);
    const box = el('details', { class: 'card', open: raAperto || null,
      ontoggle: e => { raAperto = e.currentTarget.open; if (raAperto) carica(); } },
      el('summary', {}, T.ra_titolo),
      el('p', { class: 'spiega' }, T.ra_spiega),
      el('div', { class: 'modulo' }, campo(T.persona, scegli)), msg, corpo);
    if (raAperto) carica();
    return box;
  }
  async function decidi(q, esito, motivo) {
    try {
      await rpc('decidi_richiesta', { rid: q.id, esito, motivo: motivo || null });
      avviso(T.decisa(T['stato_' + esito]));
      await contaDaDecidere();
      mostraSezione();
    } catch (e) { errore(e); }
  }
  // rinuncia a un'assenza approvata: accettata diventa annullata; rifiutata
  // resta approvata, con il motivo (obbligatorio) nella nota dell'ufficio
  async function decidiRinuncia(q, accetta, motivo) {
    if (!accetta && !motivo) { avviso(T.err_motivo_mancante, true); return; }
    try {
      await rpc('decidi_rinuncia', { rid: q.id, accetta, motivo: motivo || null });
      avviso(accetta ? T.rinuncia_accettata : T.rinuncia_rifiutata);
      await contaDaDecidere();
      mostraSezione();
    } catch (e) { errore(e); }
  }
  // l'ufficio personale annulla un'assenza già approvata, per correggere un errore
  async function annullaApprovata(q, motivo) {
    if (!motivo) { avviso(T.err_motivo_mancante, true); return; }
    try {
      await rpc('annulla_richiesta', { rid: q.id, motivo });
      avviso(T.richiesta_annullata);
      mostraSezione();
    } catch (e) { errore(e); }
  }

  // ========================================================= calendario
  // Due viste sulla stessa griglia (una riga per persona, una colonna per giorno):
  // - Gestione → Calendario (chiesto da Franco il 6/12/2026): ferie, permessi e altre assenze dei dipendenti delle
  //   società di cui si è ufficio personale o consulente, una o tutte insieme; colore per tipo, dettaglio con tipo,
  //   durata e stato, avviso delle richieste da decidere. hr.calendario_assenze (migrazione 32): stesse persone e
  //   assenze di «Richieste» e «Presenze».
  // - Per me → Colleghi (proposta di Franco, stesso giorno): chi è assente da oggi in poi, tra i dipendenti di tutte le
  //   società, senza tipo né motivo; le richieste non ancora approvate si vedono a righe. hr.calendario_colleghi
  //   (migrazione 34): niente passato, né date del rapporto, né ore; i giorni prima di oggi restano vuoti e non si torna
  //   ai mesi passati. Dalla migrazione 50 (Franco, 16/12/2026) ci sono tutti, dipendenti e collaboratori, e lo vedono
  //   tutti: dei collaboratori i giorni in cui non sono disponibili (senza nota), di tutti le trasferte con luogo ed
  //   evento. Le assenze sono in rosso (Franco, stesso giorno). In Gestione i collaboratori li vede l'ufficio personale
  //   (migrazione 51), con la nota dell'indisponibilità.
  // Sotto ogni società quante persone mancano ogni giorno e, con tutte le società, il totale. I giorni non lavorativi
  // della persona (fine settimana, part-time) e le festività della sua società sono segnati e non contano, come nel
  // prospetto presenze. Una sola lettura per mese; società e «in attesa» ridisegnano senza rileggere.
  let timerSemafori = null;   // il semaforo si rilegge ogni 30 secondi finché il calendario è aperto
  const calStato = {
    gestione: { soc: '', mese: null, attesa: true, scelta: null },
    colleghi: { soc: '', mese: null, attesa: true, scelta: null },
  };
  const piuMesi = (iso, n) => new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1 + n, 1)).toISOString().slice(0, 10);
  const CATEGORIE_CAL = ['ferie', 'permesso', 'malattia', 'congedo', 'altro'];
  const descrTrasferta = t => [T.cal_trasferta, t.luogo, t.evento, T.dal_al(data(t.dal), data(t.al))].filter(Boolean).join(' · ');
  function vistaCalendario(main) { return calendario(main, false); }
  function vistaColleghi(main) { return calendario(main, true); }
  // la risposta per i colleghi nella forma di quella di Gestione: un solo «tipo» (assente), niente durata né note
  const adattaColleghi = d => ({
    ...d,
    persone: d.persone.map(p => ({ ...p, ore_settimana: p.collaboratore ? null : (p.lavora || []).map(x => (x ? 1 : 0)),
      assunzione: null, cessazione: null })),
    assenze: d.assenze.map(a => ({ ...a, id: 'c' + a.n, categoria: 'assente', mezza_giornata: false, ore: null, durata: null })),
  });

  async function calendario(main, colleghi) {
    const st = calStato[colleghi ? 'colleghi' : 'gestione'];
    const ammesse = colleghi ? [] : societaPer('ufficio_personale', 'consulente');
    if (!colleghi && !ammesse.length) { metti(main, el('p', { class: 'vuoto' }, T.nessuno)); return; }
    if (!st.mese || (colleghi && st.mese < meseCorrente())) st.mese = meseCorrente();
    const inizio = st.mese, fine = piuGiorni(piuMesi(st.mese, 1), -1);
    // il semaforo di chi timbra (migrazione 35): lo leggono i dipendenti e l'ufficio personale; per gli altri non c'è
    const [d, sem] = await Promise.all([
      colleghi ? rpc('calendario_colleghi', { inizio, fine }).then(adattaColleghi) : rpc('calendario_assenze', { inizio, fine }),
      rpc('semafori').catch(() => [])]);
    const semDi = {};
    for (const x of sem) semDi[x.id] = x.stato;
    const trasfDi = {};
    for (const t of d.trasferte || []) (trasfDi[t.persona_id] = trasfDi[t.persona_id] || []).push(t);
    const trasfIl = (p, g) => (trasfDi[p.id] || []).find(t => t.dal <= g && t.al >= g);
    // una trasferta la ritira chi l'ha segnalata per sé o, in Gestione, l'ufficio personale della persona
    const ritiraTrasf = p => p.io || (!colleghi && ha('ufficio_personale', p.societa));
    // società tra cui scegliere: in Gestione quelle di cui si è ufficio o consulente, per i colleghi quelle delle persone
    const scelte = colleghi ? societa.filter(s => d.persone.some(p => p.societa === s.id)) : ammesse;
    if (st.soc && !scelte.some(s => s.id === st.soc)) st.soc = '';
    const da = colleghi ? d.da : inizio;
    const oggiS = oggi();
    const giorni = [];
    for (let g = inizio; g <= fine; g = piuGiorni(g, 1)) giorni.push(g);
    const dow = g => (new Date(g + 'T00:00:00Z').getUTCDay() + 6) % 7;   // 0 = lunedì
    const festa = {};
    for (const f of d.festivita) (festa[f.societa] = festa[f.societa] || {})[f.giorno] = f.nome;
    const nomeMese = new Date(inizio + 'T00:00:00Z').toLocaleDateString(loc(), { month: 'long', year: 'numeric', timeZone: 'UTC' });

    const griglia = el('div', {});
    const dettaglio = el('div', { class: 'cal-dettaglio', 'aria-live': 'polite' });
    const nomeAss = a => a.indisponibile ? T.cal_nondisp
      : colleghi ? (a.parziale ? T.col_parziale : T.col_assente) : nomeTipo(a.tipo_id, a.tipo);
    // un'indisponibilità del collaboratore non si approva: è solo comunicata
    const descr = a => [nomeAss(a), periodo(a),
      a.durata != null ? quantita(a.durata, a.unita) : null, a.indisponibile ? T.comunicata : T['stato_' + a.stato]].filter(Boolean).join(' · ');

    // un giorno di una persona: già passato (colleghi), fuori dal rapporto, in trasferta, festività, giorno non
    // lavorativo, assente o al lavoro. In trasferta si lavora anche nei festivi e nel fine settimana; un'assenza nello
    // stesso giorno prevale (la trasferta resta nel dettaglio). I collaboratori non hanno festività né giorni di riposo.
    function cella(p, g, mostrate) {
      if (g < da) return { cl: 'passato' };
      if ((p.assunzione && g < p.assunzione) || (p.cessazione && g > p.cessazione)) return { cl: 'fuori', titolo: T.cal_fuori };
      const lista = mostrate.filter(a => a.dal <= g && a.al >= g);
      const tr = trasfIl(p, g);
      if (tr && !lista.length) return { cl: 'trasf', tr };
      if (!p.collaboratore) {
        const fest = (festa[p.societa] || {})[g];
        if (fest) return { cl: 'festa', titolo: fest };
        if (!Number((p.ore_settimana || [])[dow(g)] || 0)) return { cl: 'riposo', titolo: T.cal_riposo };
      }
      if (!lista.length) return { cl: '' };
      return { cl: 'ass', lista, tr, a: lista.find(a => a.stato === 'approvata') || lista[0] };
    }

    function mostraDettaglio(p, g, lista, tr) {
      const daDecidere = !colleghi && lista.some(a => a.stato === 'richiesta' || a.rinuncia_chiesta_il);
      metti(dettaglio,
        el('p', { class: 'cal-chi' }, el('strong', {}, `${p.cognome} ${p.nome}`),
          ` · ${p.collaboratore ? T.collaboratore_breve + ' · ' : ''}${nomeSocieta(p.societa)} · ${data(g)}`),
        lista.map(a => el('p', { class: 'cal-ass' },
          el('i', { class: 'cal-segno cat-' + a.categoria + (a.stato === 'richiesta' ? ' attesa' : ''), 'aria-hidden': 'true' }),
          el('span', {}, nomeAss(a), ' · ', periodo(a),
            a.durata != null ? ` · ${quantita(a.durata, a.unita)}` : '', ' '),
          a.indisponibile ? el('span', { class: 'stato info' }, T.comunicata) : stato(a.stato),
          a.stato === 'approvata' && a.rinuncia_chiesta_il ? el('span', { class: 'sotto attenzione' }, T.rinuncia_chiesta(data(a.rinuncia_chiesta_il))) : null,
          a.nota ? el('span', { class: 'sotto' }, a.nota) : null)),
        tr ? el('p', { class: 'cal-ass' }, el('i', { class: 'cal-segno cat-trasferta con-icona', 'aria-hidden': 'true' }, iconaBadge()),
          el('span', {}, descrTrasferta(tr), ' '),
          ritiraTrasf(p) ? conConferma(T.ritira, T.conferma_ritira_trasf, async () => {
            try { await rpc('ritira_trasferta', { tid: tr.id }); avviso(T.trasf_ritirata); st.scelta = null; mostraSezione(); }
            catch (e) { errore(e); }
          }, 'neg') : null) : null,
        daDecidere ? el('button', { class: 'btn piccolo', type: 'button',
          onclick: () => { filtroRichieste = 'richiesta'; location.hash = 'richieste'; } }, T.cal_vai_richieste) : null);
    }

    function disegna() {
      const soc = scelte.filter(s => !st.soc || s.id === st.soc);
      const mostrate = d.assenze.filter(a => a.stato === 'approvata' || (st.attesa && a.stato === 'richiesta'));
      const perPersona = {};
      for (const a of mostrate) (perPersona[a.persona_id] = perPersona[a.persona_id] || []).push(a);
      const gruppi = soc.map(s => ({ s, persone: d.persone.filter(p => p.societa === s.id) })).filter(x => x.persone.length);
      const conGruppi = !st.soc && scelte.length > 1;
      const testa = el('tr', {}, el('th', { class: 'nome', scope: 'col' }, T.persona),
        giorni.map(g => el('th', { scope: 'col', class: ['giorno', dow(g) === 0 ? 'lun' : '', dow(g) >= 5 ? 'fs' : '', g === oggiS ? 'oggi' : '',
          g < da ? 'passato' : ''].join(' '),
          title: data(g) }, el('span', {}, new Date(g + 'T00:00:00Z').toLocaleDateString(loc(), { weekday: 'narrow', timeZone: 'UTC' })),
          el('b', {}, String(+g.slice(8))))));
      const righe = [];
      const totale = giorni.map(() => ({ n: 0, attesa: 0 }));
      const classiConta = (x, i) => ['g', dow(giorni[i]) === 0 ? 'lun' : '', giorni[i] === oggiS ? 'oggi' : '',
        giorni[i] < da ? 'passato' : '', x.n ? 'si' : ''].join(' ');
      for (const { s, persone } of gruppi) {
        if (conGruppi) righe.push(el('tr', { class: 'gruppo' }, el('th', { colspan: String(giorni.length + 1), scope: 'colgroup' },
          el('span', {}, `${s.nome} · ${T.cal_persone(persone.length)}`))));
        const conta = giorni.map(() => ({ n: 0, attesa: 0 }));
        persone.forEach((p, k) => {
          // dopo i dipendenti della società, i suoi collaboratori esterni
          if (p.collaboratore && (k === 0 || !persone[k - 1].collaboratore)) righe.push(el('tr', { class: 'gruppo collab' },
            el('th', { colspan: String(giorni.length + 1), scope: 'colgroup' }, el('span', {}, T.cal_collaboratori))));
          const celle = giorni.map(g => cella(p, g, perPersona[p.id] || []));
          righe.push(el('tr', { class: p.io ? 'io' : null },
            el('th', { class: 'nome', scope: 'row', title: `${p.cognome} ${p.nome}` },
              semDi[p.id] ? pallino(p.id, semDi[p.id], false, p.collaboratore) : null, `${p.cognome} ${p.nome}`),
            celle.map((c, i) => {
              const g = giorni[i];
              const cl = ['g', c.cl, dow(g) === 0 ? 'lun' : '', g === oggiS ? 'oggi' : ''];
              const scegli = (e, lista, tr) => {
                st.scelta = { pid: p.id, g };
                griglia.querySelectorAll('td.scelta').forEach(x => x.classList.remove('scelta'));
                e.currentTarget.parentNode.classList.add('scelta');
                mostraDettaglio(p, g, lista, tr);
              };
              if (c.cl === 'trasf') {
                // una stessa trasferta nei giorni accanto: un'unica striscia, il badge solo all'inizio
                const uguale = j => celle[j] && celle[j].cl === 'trasf' && celle[j].tr.id === c.tr.id;
                cl.push('ass', 'cat-trasferta', uguale(i - 1) ? 'segue' : '', uguale(i + 1) ? 'continua' : '',
                  st.scelta && st.scelta.pid === p.id && st.scelta.g === g ? 'scelta' : '');
                const etichetta = `${p.cognome} ${p.nome}, ${data(g)}: ${descrTrasferta(c.tr)}`;
                return el('td', { class: cl.filter(Boolean).join(' ') }, el('button', { type: 'button', title: etichetta, 'aria-label': etichetta,
                  onclick: e => scegli(e, [], c.tr) }, uguale(i - 1) ? '' : iconaBadge()));
              }
              if (c.cl !== 'ass') return el('td', { class: cl.join(' '), title: c.titolo || null });
              conta[i].n++; if (c.lista.every(a => a.stato === 'richiesta')) conta[i].attesa++;
              const a = c.a;
              // una stessa assenza nei giorni accanto: un'unica striscia
              const uguale = j => celle[j] && celle[j].cl === 'ass' && celle[j].a.id === a.id;
              cl.push('cat-' + a.categoria, a.stato === 'richiesta' ? 'attesa' : '', uguale(i - 1) ? 'segue' : '', uguale(i + 1) ? 'continua' : '',
                c.lista.length > 1 ? 'piu' : '',
                st.scelta && st.scelta.pid === p.id && st.scelta.g === g ? 'scelta' : '');
              const testo = a.mezza_giornata || a.parziale ? '½' : a.ore != null ? num(a.ore) + 'h' : '';
              const etichetta = `${p.cognome} ${p.nome}, ${data(g)}: ` + c.lista.map(descr).join('; ')
                + (c.tr ? '; ' + descrTrasferta(c.tr) : '');
              return el('td', { class: cl.filter(Boolean).join(' ') }, el('button', { type: 'button', title: etichetta, 'aria-label': etichetta,
                onclick: e => scegli(e, c.lista, c.tr) }, testo));
            })));
        });
        conta.forEach((x, i) => { totale[i].n += x.n; totale[i].attesa += x.attesa; });
        righe.push(el('tr', { class: 'conta' }, el('th', { class: 'nome', scope: 'row', title: conGruppi ? T.cal_assenti_soc(s.nome) : null },
          conGruppi ? T.cal_assenti_soc(s.nome) : T.cal_assenti),
          conta.map((x, i) => el('td', { class: classiConta(x, i), title: x.n ? T.cal_assenti_giorno(x.n, x.attesa) : null }, x.n ? String(x.n) : ''))));
      }
      if (conGruppi && gruppi.length > 1) {
        righe.push(el('tr', { class: 'conta totale' }, el('th', { class: 'nome', scope: 'row' }, T.cal_assenti_tutte),
          totale.map((x, i) => el('td', { class: classiConta(x, i), title: x.n ? T.cal_assenti_giorno(x.n, x.attesa) : null }, x.n ? String(x.n) : ''))));
      }
      // richieste da decidere in questo mese, nelle società mostrate (solo in Gestione)
      const visibili = new Set(gruppi.flatMap(x => x.persone.map(p => p.id)));
      const inAttesa = colleghi ? 0 : d.assenze.filter(a => visibili.has(a.persona_id) && (a.stato === 'richiesta' || a.rinuncia_chiesta_il)).length;
      // ridisegnando (società, «in attesa») la griglia resta dov'era; la prima volta, su uno schermo stretto, si parte da oggi
      const prima = griglia.querySelector('.cal-box');
      const scorri = prima ? prima.scrollLeft : null;
      const conCollab = d.persone.some(p => p.collaboratore);
      metti(griglia,
        inAttesa ? el('p', { class: 'cal-avviso' }, T.cal_in_attesa(inAttesa), ' ',
          el('button', { class: 'btn piccolo', type: 'button',
            onclick: () => { filtroRichieste = 'richiesta'; location.hash = 'richieste'; } }, T.cal_vai_richieste)) : null,
        gruppi.length
          ? el('div', { class: 'cal-box' }, el('table', { class: 'cal' }, el('thead', {}, testa), el('tbody', {}, righe)))
          : el('p', { class: 'vuoto' }, T.cal_nessuno),
        el('div', { class: 'cal-legenda' },
          colleghi
            ? el('span', {}, el('i', { class: 'cal-segno cat-assente', 'aria-hidden': 'true' }), conCollab ? T.col_leg_assente : T.col_assente)
            : [...CATEGORIE_CAL.map(c => el('span', {}, el('i', { class: 'cal-segno cat-' + c, 'aria-hidden': 'true' }), T['cal_cat_' + c])),
              conCollab ? el('span', {}, el('i', { class: 'cal-segno cat-nondisp', 'aria-hidden': 'true' }), T.cal_nondisp) : null],
          el('span', {}, el('i', { class: 'cal-segno cat-trasferta con-icona', 'aria-hidden': 'true' }, iconaBadge()), T.cal_trasferta),
          el('span', {}, el('i', { class: 'cal-segno attesa cat-' + (colleghi ? 'assente' : 'ferie'), 'aria-hidden': 'true' }),
            colleghi ? T.col_leg_attesa : T.cal_leg_attesa),
          el('span', {}, el('i', { class: 'cal-segno festa', 'aria-hidden': 'true' }), T.cal_leg_festa),
          el('span', {}, el('i', { class: 'cal-segno riposo', 'aria-hidden': 'true' }), T.cal_riposo),
          el('span', {}, el('span', {}, '½'), colleghi ? T.col_leg_parziale : T.cal_leg_mezza),
          colleghi ? null : el('span', {}, el('span', {}, '2h'), T.cal_leg_ore),
          sem.length ? ['al_lavoro', 'in_pausa', 'fuori'].map(x => el('span', {}, pallino(null, x), T[SEM[x]])) : null));
      const box = griglia.querySelector('.cal-box');
      const colOggi = box && box.querySelector('thead th.oggi');
      if (box && scorri != null) box.scrollLeft = scorri;
      else if (colOggi && box.scrollWidth > box.clientWidth) {
        box.scrollLeft = Math.max(0, colOggi.offsetLeft - box.querySelector('thead th.nome').offsetWidth - 2 * colOggi.offsetWidth);
      }
      if (!st.scelta) metti(dettaglio, el('p', { class: 'sotto' }, T.cal_tocca));
    }

    const vai = n => { st.mese = n; st.scelta = null; mostraSezione(); };
    const attesa = el('input', { type: 'checkbox', class: 'filtro', checked: st.attesa,
      onchange: e => { st.attesa = e.target.checked; st.scelta = null; disegna(); } });
    const primoMese = colleghi && st.mese <= meseCorrente();
    metti(main,
      el('div', { class: 'sezione-testa' },
        el('div', {}, el('h1', {}, colleghi ? T.sez_colleghi : T.sez_calendario),
          el('p', { class: 'spiega' }, colleghi ? T.colleghi_spiega : T.calendario_spiega)),
        el('div', { class: 'strumenti' },
          scelte.length > 1 ? el('select', { class: 'filtro', 'aria-label': T.societa,
            onchange: e => { st.soc = e.target.value; st.scelta = null; disegna(); } },
            el('option', { value: '', selected: !st.soc }, T.cal_tutte),
            scelte.map(s => el('option', { value: s.id, selected: s.id === st.soc }, s.nome))) : null,
          el('div', { class: 'cal-mese', role: 'group', 'aria-label': T.mese },
            el('button', { class: 'btn piccolo', type: 'button', 'aria-label': T.cal_prec, title: T.cal_prec, disabled: primoMese,
              onclick: () => vai(piuMesi(st.mese, -1)) }, '‹'),
            el('strong', {}, nomeMese),
            el('button', { class: 'btn piccolo', type: 'button', 'aria-label': T.cal_succ, title: T.cal_succ, onclick: () => vai(piuMesi(st.mese, 1)) }, '›')),
          st.mese !== meseCorrente() ? el('button', { class: 'btn piccolo', type: 'button', onclick: () => vai(meseCorrente()) }, T.cal_oggi) : null)),
      el('div', { class: 'card' },
        el('label', { class: 'campo spunta cal-spunta' }, attesa, colleghi ? T.col_mostra_attesa : T.cal_mostra_attesa),
        griglia, dettaglio));
    // dopo un aggiornamento automatico il dettaglio scelto resta aperto, se l'assenza c'è ancora
    const scelta = st.scelta && d.persone.find(x => x.id === st.scelta.pid);
    const lista = scelta ? d.assenze.filter(a => a.persona_id === scelta.id && a.dal <= st.scelta.g && a.al >= st.scelta.g &&
      (a.stato === 'approvata' || (st.attesa && a.stato === 'richiesta'))) : [];
    const trScelta = scelta ? trasfIl(scelta, st.scelta.g) : null;
    if (!lista.length && !trScelta) st.scelta = null;
    disegna();
    if (lista.length || trScelta) mostraDettaglio(scelta, st.scelta.g, lista, trScelta);
    clearInterval(timerSemafori);
    if (sem.length) timerSemafori = setInterval(async () => {
      if (!griglia.isConnected) { clearInterval(timerSemafori); return; }
      if (document.visibilityState !== 'visible') return;
      let nuovi;
      try { nuovi = await rpc('semafori'); } catch (e) { return; }
      for (const x of nuovi) semDi[x.id] = x.stato;
      for (const x of sem) if (!nuovi.some(y => y.id === x.id)) semDi[x.id] = 'fuori';
      griglia.querySelectorAll('.semaforo[data-pid]').forEach(i => {
        const s = semDi[i.dataset.pid] || 'fuori';
        i.className = 'semaforo s-' + s; i.title = nomeSem(s, i.dataset.coll); i.setAttribute('aria-label', i.title);
      });
    }, 30000);
  }

  // le proprie trasferte (migrazione 50): solo un'informazione per i colleghi, nessuna approvazione.
  // Dipendenti e collaboratori; date, luogo ed evento; pagina «Le mie trasferte» (Franco, 16/12/2026)
  async function vistaTrasferte(main) {
    const lista = await rpc('trasferte_elenco');
    const dal = el('input', { type: 'date', required: true, min: oggi() });
    const al = el('input', { type: 'date', required: true, min: oggi() });
    dal.addEventListener('change', () => { al.min = dal.value; if (!al.value || al.value < dal.value) al.value = dal.value; });
    const luogo = el('input', { type: 'text', required: true, maxlength: '120', placeholder: T.trasf_luogo_es });
    const evento = el('input', { type: 'text', maxlength: '160', placeholder: T.trasf_evento_es });
    const msg = el('p', { class: 'msg', role: 'status' });
    const invia = el('button', { class: 'btn primary', type: 'submit' }, T.trasf_segnala);
    const oggiS = oggi();
    // migrazione 53: dalla trasferta si apre la sua nota spese (solo chi fa note spese: non i collaboratori)
    const conNote = puoNoteSpese();
    const notaDellaTrasferta = async t => {
      try {
        const ammesse = await rpc('note_societa');
        const soc = ammesse.includes(profilo.persona.societa) ? profilo.persona.societa : ammesse[0];
        if (!soc) throw new Error('societa_non_ammessa');
        const nuova = await notaNuova(soc, T.trasf_nota_titolo(t.luogo, data(t.dal)), t.id);
        vaiANota(nuova.id);
      } catch (e) { errore(e); }
    };
    metti(main,
      el('div', { class: 'sezione-testa' }, el('h1', {}, T.sez_trasferte)),
      el('p', { class: 'spiega' }, T.trasf_spiega),
      conNote ? el('p', { class: 'spiega' }, T.trasf_nota_spiega) : null,
      el('form', { class: 'card', onsubmit: async e => {
        e.preventDefault();
        invia.disabled = true; msg.textContent = T.verifico; msg.className = 'msg';
        try {
          await rpc('segnala_trasferta', { dal: dal.value, al: al.value, luogo: luogo.value, evento: evento.value || null });
          avviso(T.trasf_segnalata);
          mostraSezione();
        } catch (x) { msg.textContent = messaggioErrore(x); msg.className = 'msg err'; } finally { invia.disabled = false; }
      } },
        el('h3', {}, T.trasf_nuova),
        el('div', { class: 'modulo', style: 'margin-top:8px' },
          campo(T.disp_dal, dal), campo(T.disp_al, al), campo(T.trasf_luogo, luogo), campo(T.trasf_evento, evento, null, 'largo')),
        el('div', { class: 'azioni-modulo' }, invia, msg)),
      el('div', { class: 'card' }, el('h3', {}, T.trasf_elenco),
      tabellaSchede([T.periodo, T.trasf_luogo, T.trasf_evento, conNote ? T.trasf_note : null, ''].filter(x => x !== null), lista.map(t => el('tr', {},
        el('td', {}, T.dal_al(data(t.dal), data(t.al))),
        el('td', {}, t.luogo),
        el('td', {}, t.evento || ''),
        conNote ? el('td', {}, (t.note || []).map(x => el('button', { class: 'btn piccolo link', type: 'button', onclick: () => vaiANota(x.id) },
          `${T.nota_n(x.numero)} · ${T['nota_' + x.stato] || x.stato}`)),
          !(t.note || []).length ? el('button', { class: 'btn piccolo', type: 'button', onclick: () => notaDellaTrasferta(t) }, T.trasf_nota_btn) : null) : null,
        el('td', { class: 'azioni' }, t.al >= oggiS
          ? conConferma(T.ritira, T.conferma_ritira_trasf, async () => {
              try { await rpc('ritira_trasferta', { tid: t.id }); avviso(T.trasf_ritirata); mostraSezione(); } catch (e) { errore(e); }
            }, 'neg')
          : el('span', { class: 'stato annullata' }, T.passata)))), T.trasf_nessuna)));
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
    metti(main, 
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
        tabellaSchede(intestIndisponibilita(false), righeIndisponibilita(lista, false, () => mostraSezione()), T.nessuna_comunicazione)));
  }

  // l'ufficio personale: legge le comunicazioni, non c'è niente da approvare
  async function vistaIndisponibilita(main) {
    const lista = await rpc('indisponibilita_elenco', { pid: null });
    metti(main, 
      el('div', { class: 'sezione-testa' },
        el('div', {}, el('h1', {}, T.sez_indisponibilita), el('p', { class: 'spiega' }, T.indisponibilita_spiega))),
      el('div', { class: 'card' }, tabella(intestIndisponibilita(true),
        righeIndisponibilita(lista, true, () => mostraSezione()), T.nessuna_comunicazione)));
  }

  // ============================================================ persone
  let elencoPersone = [];
  // tempo determinato: in evidenza negli ultimi 60 giorni, in rosso se già scaduto
  function contratto(p, breve) {
    if (p.tipo_contratto !== 'determinato' || !p.scadenza_contratto) return null;
    const giorni = (new Date(p.scadenza_contratto + 'T00:00:00') - new Date(oggi() + 'T00:00:00')) / 86400000;
    const classe = giorni < 0 ? 'rifiutata' : giorni <= 60 ? 'richiesta' : 'info';
    const testo = (giorni < 0 ? T.td_scaduto : T.td_fino)(data(p.scadenza_contratto));
    return el('span', { class: 'stato ' + classe, title: testo }, breve ? T.contratto_fino(data(p.scadenza_contratto)) : testo);
  }
  let filtroPersoneSoc = '', cercaPersone = '';
  const senzaAccenti = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const attivitaDi = p => (p.dipendente || p.collaboratore ? p.qualifica || (p.collaboratore ? T.lavoro_autonomo : '')
    : p.ruoli.map(r => T['ruolo_' + r.ruolo]).join(', '));
  const cosePersona = p => (cose ? cose.voci.filter(v => v.pid === p.id) : []);
  async function vistaPersone(main) {
    [elencoPersone] = await Promise.all([rpc('persone_elenco'), gestore() && !cose ? leggiCose().catch(() => null) : null]);
    const mie = societa.filter(s => s.attiva && elencoPersone.some(p => p.societa === s.id));
    if (filtroPersoneSoc && !mie.some(s => s.id === filtroPersoneSoc)) filtroPersoneSoc = '';
    const box = el('div', {});
    const riga = p => {
      const n = cosePersona(p).length;
      return el('button', { class: 'voce-lista' + (p.attivo ? '' : ' spenta'), type: 'button', onclick: () => apriScheda(p) },
        el('span', {}, el('strong', {}, `${p.cognome} ${p.nome}`), mie.length > 1 && !filtroPersoneSoc ? etichettaDitta(p.societa) : null,
          el('small', {}, attivitaDi(p) || p.email)),
        el('span', { class: 'segni' }, n ? el('span', { class: 'stato richiesta' }, T.da_fare_n(n)) : null,
          p.attivo ? contratto(p, true) : el('span', { class: 'stato annullata' }, T.non_attivo),
          p.attivo && p.gestisci && !p.collegato ? el('span', { class: 'stato info' }, T.da_invitare) : null));
    };
    const riempi = () => {
      const parole = senzaAccenti(cercaPersone).split(/\s+/).filter(Boolean);
      const lista = elencoPersone.filter(p => (!filtroPersoneSoc || p.societa === filtroPersoneSoc)
        && parole.every(x => senzaAccenti(`${p.nome} ${p.cognome} ${p.email} ${p.qualifica || ''}`).includes(x)));
      // tre gruppi separati: i collaboratori esterni non si confondono con i dipendenti
      const gruppi = [
        { t: T.gruppo_dipendenti, persone: lista.filter(p => p.dipendente) },
        { t: T.gruppo_collaboratori, spiega: T.collaboratori_spiega, persone: lista.filter(p => p.collaboratore) },
        { t: T.gruppo_accessi, spiega: T.accessi_spiega, persone: lista.filter(p => !p.dipendente && !p.collaboratore) },
      ].filter(g => g.persone.length);
      metti(box, gruppi.length ? gruppi.map(g => el('section', { class: 'card elenco-voci' },
        el('h3', {}, g.t, ' ', el('span', { class: 'quanti' }, g.persone.length)), g.spiega ? el('p', { class: 'spiega' }, g.spiega) : null, g.persone.map(riga)))
        : el('div', { class: 'card' }, el('p', { class: 'vuoto' }, cercaPersone ? T.persone_nessuna(cercaPersone) : T.nessuno)));
    };
    riempi();
    metti(main,
      el('div', { class: 'sezione-testa' }, el('h1', {}, T.sez_persone),
        gestore() ? el('div', { class: 'strumenti' },
          el('button', { class: 'btn primary', type: 'button', onclick: () => apriScheda(null) }, T.nuova_persona)) : null),
      el('input', { type: 'search', class: 'cerca filtro', placeholder: T.persone_cerca, 'aria-label': T.persone_cerca, value: cercaPersone,
        oninput: e => { cercaPersone = e.target.value; riempi(); } }),
      ditte(mie, filtroPersoneSoc, id => { filtroPersoneSoc = id; mostraSezione({ silenzioso: true }); }, true),
      box);
  }

  // alChiudere: cosa fare quando il pannello si chiude (per esempio spegnere la fotocamera)
  let alChiudere = null;
  function chiudiPannello() {
    const v = document.querySelector('.velo');
    if (v) v.remove();
    document.removeEventListener('keydown', escPannello);
    if (alChiudere) { const f = alChiudere; alChiudere = null; f(); }
    // quello che è cambiato mentre il pannello era aperto (anche da qui) si vede appena si chiude
    if (v) setTimeout(() => controllaNovita(true), 400);
  }
  function apriVelo(pannello, chiusura) {
    chiudiPannello();
    striscia(false);
    const velo = el('div', { class: 'velo', onclick: e => { if (e.target === velo) chiudiPannello(); } }, pannello);
    document.body.append(velo);
    document.addEventListener('keydown', escPannello);
    alChiudere = chiusura || null;
  }
  function escPannello(e) { if (e.key === 'Escape') chiudiPannello(); }

  // righe «etichetta: valore» da leggere; quelle vuote non si mostrano
  const dati = (coppie, vuoto) => {
    const righe = coppie.filter(([, v]) => v != null && v !== '' && v !== false);
    return righe.length ? el('div', { class: 'dati' }, righe.map(([k, v]) => el('div', { class: 'dato' }, el('span', {}, k), el('b', {}, v))))
      : el('p', { class: 'vuoto' }, vuoto || T.nessuno);
  };

  // coordinate bancarie per i pagamenti (migrazione 47): IBAN e BIC, oppure numero di conto con sort code
  // (Regno Unito) o routing number (Stati Uniti). Il database ricontrolla tutto, cifre di controllo comprese.
  function cardBanca(p) {
    const box = el('div', { class: 'card' }, el('h3', {}, T.banca_titolo), el('p', { class: 'carica' }, T.carico));
    let scrive = false;
    const disegna = async () => {
      let d;
      try { d = await rpc('banca_leggi', { pid: p.id }); } catch (e) { box.lastChild.textContent = T.carica_errore; return; }
      const b = d.banca || {};
      const etCodice = p.societa === 'UK' ? T.banca_codice_uk : p.societa === 'US' ? T.banca_codice_us : T.banca_codice;
      if (!d.gestisci || !scrive) {
        metti(box, el('h3', {}, T.banca_titolo), dati([[T.banca_intestatario, b.intestatario], [T.banca_nome, b.banca],
          [T.banca_iban, b.iban], [T.banca_bic, b.bic], [T.banca_swift, b.bic_swift], [T.banca_conto, b.numero_conto], [etCodice, b.codice_banca]], T.banca_nessuna),
        d.gestisci ? el('div', { class: 'azioni-modulo' }, el('button', { class: 'btn', type: 'button', onclick: () => { scrive = true; disegna(); } },
          d.banca ? T.modifica : T.banca_inserisci)) : null);
        return;
      }
      const f = {
        intestatario: el('input', { type: 'text', value: b.intestatario || '', maxlength: '120', placeholder: `${p.nome} ${p.cognome}` }),
        banca: el('input', { type: 'text', value: b.banca || '', maxlength: '120' }),
        iban: el('input', { type: 'text', value: b.iban || '', maxlength: '42', autocapitalize: 'characters', autocomplete: 'off' }),
        // niente maxlength a 11: un testo più lungo tagliato poteva diventare un BIC valido ma sbagliato (migrazione 48)
        bic: el('input', { type: 'text', value: b.bic || '', maxlength: '40', autocapitalize: 'characters', autocomplete: 'off' }),
        bic_swift: el('input', { type: 'text', value: b.bic_swift || '', maxlength: '40', autocapitalize: 'characters', autocomplete: 'off' }),
        numero_conto: el('input', { type: 'text', value: b.numero_conto || '', maxlength: '20', inputmode: 'numeric', autocomplete: 'off' }),
        codice_banca: el('input', { type: 'text', value: b.codice_banca || '', maxlength: '11', inputmode: 'numeric', autocomplete: 'off',
          placeholder: p.societa === 'US' ? '123456789' : '12-34-56' }),
      };
      const msg = el('p', { class: 'msg', role: 'status' });
      metti(box, el('h3', {}, T.banca_titolo),
        el('p', { class: 'spiega' }, T.banca_spiega),
        el('form', { onsubmit: async e => {
          e.preventDefault();
          msg.textContent = T.verifico; msg.className = 'msg';
          try {
            await rpc('banca_salva', { pid: p.id, dati: Object.fromEntries(Object.entries(f).map(([k, i]) => [k, i.value])) });
            avviso(T.salvato);
            scrive = false;
            disegna();
          } catch (x) { msg.textContent = messaggioErrore(x); msg.className = 'msg err'; }
        } },
          el('div', { class: 'modulo', style: 'margin-top:10px' },
            campo(T.banca_intestatario, f.intestatario), campo(T.banca_nome, f.banca),
            campo(T.banca_iban, f.iban, null, 'largo'), campo(T.banca_bic, f.bic, T.banca_bic_aiuto),
            campo(T.banca_swift, f.bic_swift, T.banca_swift_aiuto),
            campo(T.banca_conto, f.numero_conto), campo(etCodice, f.codice_banca)),
          b.aggiornato_il ? el('p', { class: 'spiega' }, `${T.banca_aggiornate} ${data(b.aggiornato_il.slice(0, 10))}. ${T.banca_togli_aiuto}`) : null,
          el('div', { class: 'azioni-modulo' }, el('button', { class: 'btn primary', type: 'submit' }, T.salva_btn),
            el('button', { class: 'btn', type: 'button', onclick: () => { scrive = false; disegna(); } }, T.annulla), msg)));
    };
    disegna();
    return box;
  }

  async function apriScheda(p, scheda) {
    chiudiPannello();
    const nuova = !p;
    const modifica = nuova ? gestore() : !!p.gestisci;
    p = p || { nome: '', cognome: '', email: '', societa: (societaPer('ufficio_personale')[0] || {}).id,
               dipendente: true, attivo: true, ore_settimana: [8, 8, 8, 8, 8, 0, 0], ruoli: [] };
    const corpo = el('div', {});
    const barra = el('nav', { class: 'ditte sotto-voci', 'aria-label': T.sezioni });
    const pannello = el('div', { class: 'pannello largo', role: 'dialog', 'aria-modal': 'true', 'aria-label': T.scheda },
      el('div', { class: 'pannello-testa' },
        el('div', {}, el('h2', {}, nuova ? T.nuova_persona : `${p.nome} ${p.cognome}`),
          nuova ? null : el('p', { class: 'spiega' }, [attivitaDi(p), p.societa ? nomeBreve(p.societa) : null, p.attivo ? null : T.non_attivo].filter(Boolean).join(', '))),
        el('button', { class: 'btn piccolo', type: 'button', onclick: chiudiPannello }, T.chiudi)),
      nuova ? null : barra, corpo);
    const velo = el('div', { class: 'velo', onclick: e => { if (e.target === velo) chiudiPannello(); } }, pannello);
    document.body.append(velo);
    document.addEventListener('keydown', escPannello);
    // dopo un salvataggio la scheda si riapre sulla stessa sezione, con i dati nuovi
    const riapri = async (id, quale) => {
      elencoPersone = await rpc('persone_elenco');
      if (attuale() && ['persone', 'fare', 'lavoratori'].includes(attuale().id)) mostraSezione({ silenzioso: true });
      const fresca = elencoPersone.find(x => x.id === id);
      if (!document.body.contains(velo) && !nuova) return;
      if (fresca) apriScheda(fresca, quale); else chiudiPannello();
    };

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
      codice_fiscale: el('input', { type: 'text', value: p.codice_fiscale || '', maxlength: '20',
        autocapitalize: 'characters', disabled: !modifica }),
      numero_avs: el('input', { type: 'text', value: p.numero_avs || '', placeholder: '756.1234.5678.97', disabled: !modifica }),
      numero_ni: el('input', { type: 'text', value: p.numero_ni || '', placeholder: 'AB123456C', maxlength: '13',
        autocapitalize: 'characters', disabled: !modifica }),
      numero_ssn: el('input', { type: 'text', value: p.numero_ssn || '', placeholder: '123-45-6789', maxlength: '11',
        autocomplete: 'off', disabled: !modifica }),
      data_assunzione: el('input', { type: 'date', value: p.data_assunzione || '', disabled: !modifica }),
      data_cessazione: el('input', { type: 'date', value: p.data_cessazione || '', disabled: !modifica }),
      tipo_contratto: el('select', { disabled: !modifica }, el('option', { value: '' }, '–'),
        ['indeterminato', 'determinato'].map(t =>
          el('option', { value: t, selected: t === p.tipo_contratto }, T['tempo_' + t]))),
      scadenza_contratto: el('input', { type: 'date', value: p.scadenza_contratto || '', disabled: !modifica }),
      attivo: el('input', { type: 'checkbox', checked: p.attivo !== false, disabled: !modifica }),
      diritto: el('input', { type: 'number', step: '0.5', min: '0', value: p.diritto_ferie_annuo ?? '', disabled: !modifica }),
      comune_sede: el('input', { type: 'text', value: p.comune_sede || '', maxlength: '80', disabled: !modifica }),
    };
    const ore = (p.ore_settimana || [8, 8, 8, 8, 8, 0, 0]).map((h, i) =>
      el('input', { type: 'number', min: '0', max: '24', step: '0.25', value: String(Number(h)),
        'aria-label': T.giorni_sett[i], disabled: !modifica }));
    // identificativo fiscale: si vede quello del paese della società (o quello già
    // inserito); «altri codici» apre tutti, per chi è di un altro paese
    const codici = [['codice_fiscale', 'IT'], ['numero_avs', 'CH'], ['numero_ni', 'UK'], ['numero_ssn', 'US']]
      .map(([k, soc]) => ({ k, soc, c: campoCodice(T[k], f[k], k, p[k]) }));
    let tuttiCodici = false;
    const altriCodici = el('button', { class: 'btn piccolo link largo', type: 'button',
      onclick: () => { tuttiCodici = true; perSocieta(); } }, T.altri_codici);
    // migrazione 53: il comune della sede di lavoro, per le note spese delle società italiane
    const cComune = campo(T.comune_sede, f.comune_sede, T.comune_sede_aiuto);
    const perSocieta = () => {
      const acc = f.rapporto.value === 'accesso';
      cComune.hidden = f.rapporto.value !== 'dipendente' || ((societa.find(x => x.id === f.societa.value) || {}).paese !== 'IT' && !f.comune_sede.value.trim());
      for (const x of codici) x.c.hidden = acc || !(tuttiCodici || f.societa.value === x.soc || f[x.k].value.trim());
      altriCodici.hidden = !modifica || acc || codici.every(x => !x.c.hidden);
    };
    f.societa.addEventListener('change', perSocieta);
    // la scadenza si vede (ed è obbligatoria) solo per il tempo determinato di un dipendente
    const cScadenza = campo(T.scadenza_contratto, f.scadenza_contratto);
    const perContratto = () => { const td = f.rapporto.value === 'dipendente' && f.tipo_contratto.value === 'determinato';
                                 cScadenza.hidden = !td; f.scadenza_contratto.required = td; };
    f.tipo_contratto.addEventListener('change', perContratto);
    // campi che dipendono dal rapporto: per il collaboratore esterno niente contratto da
    // dipendente, orario o ferie, e la nota che non c'è vincolo di subordinazione
    const cQualifica = campo(T.qualifica, f.qualifica);
    const cPiva = campoCodice(T.partita_iva, f.partita_iva, 'partita_iva', p.partita_iva, T.partita_iva_aiuto);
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
          numero_ni: f.numero_ni.value, numero_ssn: f.numero_ssn.value,
          data_assunzione: f.data_assunzione.value, data_cessazione: f.data_cessazione.value,
          tipo_contratto: f.rapporto.value === 'dipendente' ? f.tipo_contratto.value : '',
          scadenza_contratto: f.rapporto.value === 'dipendente' && f.tipo_contratto.value === 'determinato'
            ? f.scadenza_contratto.value : '',
          attivo: f.attivo.checked, diritto_ferie_annuo: f.diritto.value,
          comune_sede: f.rapporto.value === 'dipendente' ? f.comune_sede.value : '',
          ore_settimana: ore.map(i => Number(i.value || 0)) } });
        avviso(T.salvato);
        await riapri(id, 'dati');
      } catch (x) { msg.textContent = messaggioErrore(x); msg.className = 'msg err'; }
    } },
      el('h3', {}, T.scheda),
      el('div', { class: 'modulo', style: 'margin-top:10px' },
        campo(T.cognome, f.cognome), campo(T.nome, f.nome), campo(T.email, f.email),
        campo(T.rapporto, f.rapporto, null, 'largo'), notaAutonomo,
        cQualifica,
        campo(T.societa, f.societa), cPiva,
        ...codici.map(x => x.c), altriCodici, cComune, cAss,
        cContratto, cScadenza,
        cCess,
        el('label', { class: 'campo spunta' }, f.attivo, T.attivo),
        cDiritto,
        cOrario),
      modifica ? el('p', { class: 'spiega' }, T.disattiva_aiuto) : null,
      el('div', { class: 'azioni-modulo' }, el('button', { class: 'btn primary', type: 'submit' }, T.salva_btn),
        nuova ? null : el('button', { class: 'btn', type: 'button', onclick: () => { formScheda.replaceWith(cardDati); } }, T.annulla), msg));
    if (nuova) { corpo.append(formScheda); f.cognome.focus(); return; }

    // --- i dati da leggere; «Modifica» apre il modulo al loro posto
    const orario = (p.ore_settimana || []).map(Number), somma = orario.reduce((a, b) => a + b, 0);
    const cardDati = el('div', { class: 'card' }, el('h3', {}, T.scheda), dati([
      [T.nome, p.nome], [T.cognome, p.cognome], [T.email, p.email],
      [T.rapporto, T['rapporto_' + (p.collaboratore ? 'collaboratore' : p.dipendente ? 'dipendente' : 'accesso')]],
      [p.collaboratore ? T.attivita : T.qualifica, p.qualifica], [T.societa, p.societa ? nomeSocieta(p.societa) : null],
      [T.partita_iva, p.partita_iva], [T.codice_fiscale, p.codice_fiscale], [T.numero_avs, p.numero_avs], [T.numero_ni, p.numero_ni],
      [T.numero_ssn, ssnCoperto(p.numero_ssn)], [T.comune_sede, p.comune_sede],
      [p.collaboratore ? T.inizio_collaborazione : T.assunzione, data(p.data_assunzione)],
      [T.contratto, p.dipendente && p.tipo_contratto ? T['tempo_' + p.tipo_contratto] : null],
      [T.scadenza_contratto, p.tipo_contratto === 'determinato' ? data(p.scadenza_contratto) : null],
      [p.collaboratore ? T.fine_collaborazione : T.cessazione, data(p.data_cessazione)],
      [T.diritto, p.dipendente && p.diritto_ferie_annuo != null ? num(p.diritto_ferie_annuo) : null],
      [T.orario, p.dipendente && somma ? [T.ore_settimana_n(num(somma)), el('small', {}, orario.map((h, i) => (h ? `${T.giorni_sett[i]} ${num(h)}` : null)).filter(Boolean).join(' · '))] : null],
      [T.attivo, p.attivo ? T.si : T.no]]),
    p.collaboratore ? el('p', { class: 'nota-autonomo' }, T.autonomo_spiega) : null,
    modifica ? el('div', { class: 'azioni-modulo' }, el('button', { class: 'btn', type: 'button',
      onclick: () => { cardDati.replaceWith(formScheda); f.cognome.focus(); } }, T.modifica)) : null);

    // --- accesso e ruoli
    const esitoInvito = el('p', { class: 'msg', role: 'status' });
    const cardAccesso = () => el('div', { class: 'card' },
      el('h3', {}, T.accesso),
      el('p', {}, p.collegato ? el('span', { class: 'stato approvata' }, T.collegato) : el('span', { class: 'stato info' }, T.da_invitare)),
      // una scheda «solo accesso» senza ruolo, all'accesso, non vedrebbe niente
      modifica && !p.dipendente && !p.collaboratore && !p.ruoli.length ? el('p', { class: 'avviso-riga' }, T.accesso_senza_ruoli) : null,
      boxRuoli(p),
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
        } }, T.invita), esitoInvito) : null);

    const persona = p.dipendente || p.collaboratore;
    // --- in breve: le cose da fare e quello che si cerca più spesso
    const inBreve = () => {
      const fare = el('div', {}), breve = el('section', { class: 'card' }, el('h3', {}, T.breve_titolo), el('p', { class: 'carica' }, T.carico));
      const disegnaFare = async nuove => {
        if (!gestore() && !puoSponsor()) return;
        let c;
        try { c = await (nuove || !cose ? leggiCose(nuove) : cose); } catch (e) { return; }
        const mie = c.voci.filter(v => v.pid === p.id);
        metti(fare, mie.length ? el('section', { class: 'card cose' }, el('h3', {}, T.sez_fare, ' ', el('span', { class: 'quanti' }, mie.length)),
          mie.map(v => voceCosa(v, { scheda: true, dopo: () => { disegnaFare(true); disegnaBreve(); disegnaTestata(); } }))) : null);
      };
      const disegnaBreve = async () => {
        const o = oggi(), spo = puoSponsor() && p.dipendente && socSponsor(p.societa);
        const [cal, saldi, sp] = await Promise.all([persona ? rpc('calendario_assenze', { inizio: o, fine: piuGiorni(o, 60) }).catch(() => null) : null,
          p.dipendente ? rpc('saldi_persona', { pid: p.id }).catch(() => null) : null,
          spo ? rpc('sponsor_scheda', { pid: p.id }).catch(() => null) : null]);
        const sue = cal ? cal.assenze.filter(a => a.persona_id === p.id && a.stato === 'approvata') : [];
        const nomeA = a => (a.indisponibile ? T.cal_nondisp : nomeTipo(a.tipo_id, a.tipo));
        const adesso = sue.find(a => a.dal <= o && a.al >= o), prossima = sue.find(a => a.dal > o);
        const tr = cal ? (cal.trasferte || []).find(x => x.persona_id === p.id && x.dal <= o && x.al >= o) : null;
        const u = c => { const s = saldi && saldi.ultimi.find(x => x.contatore === c); return s ? quantita(s.disponibile, s.unita) : null; };
        const z = sp && sp.sponsorizzazioni.find(x => !x.terminata_il);
        metti(breve, el('h3', {}, T.breve_titolo), dati([
          [T.og_oggi, !cal ? null : adesso ? nomeA(adesso) + (adesso.al > o ? T.og_fino(giornoBreve(adesso.al)) : '')
            : tr ? T.og_team_trasferta(tr.luogo) : T.breve_presente],
          [T.breve_prossima, prossima ? `${nomeA(prossima)}, ${aParole(prossima.dal, prossima.al)}` : null],
          [p.collaboratore ? T.rapporto : T.contratto, p.collaboratore ? T.rapporto_collaboratore : p.dipendente ? contratto(p) || (p.tipo_contratto ? T['tempo_' + p.tipo_contratto] : null) : null],
          [p.collaboratore ? T.inizio_collaborazione : T.assunzione, data(p.data_assunzione)],
          [T.breve_ferie, u('ferie')], [T.breve_permessi, u('rol')],
          [T.breve_visto, !sp ? null : z ? (z.permesso_al ? T.sp_fino_al(data(z.permesso_al)) : T.sp_non_indicato) : T.sp_non_sponsorizzato],
          [T.email, el('a', { href: 'mailto:' + p.email }, p.email)],
          [T.accesso, el('span', { class: 'stato ' + (p.collegato ? 'approvata' : 'info') }, p.collegato ? T.collegato : T.da_invitare)]]));
      };
      disegnaFare(false); disegnaBreve();
      return [fare, breve];
    };
    // --- assenze, saldi e timbratura (dipendenti) oppure indisponibilità comunicate (collaboratori esterni)
    const assenzeOre = () => {
      const out = [];
      if (p.dipendente) {
        const boxSaldi = el('div', { class: 'card' }, el('h3', {}, T.saldi), el('p', { class: 'carica' }, T.carico));
        const boxAss = el('div', { class: 'card' }, el('h3', {}, T.breve_assenze), el('p', { class: 'carica' }, T.carico));
        out.push(boxAss, boxSaldi);
        disegnaSaldi(p, boxSaldi, modifica);
        rpc('richieste_elenco', { solo_stato: null }).then(tutte => {
          const sue = tutte.filter(q => q.persona_id === p.id).sort((a, b) => b.dal.localeCompare(a.dal));
          metti(boxAss, el('h3', {}, T.breve_assenze), tabellaSchede([T.periodo, T.tipo, { t: T.quanto, c: 'num' }, T.stato, T.nota_col_breve], sue.map(q => el('tr', {},
            el('td', {}, periodo(q)), el('td', {}, nomeTipo(q.tipo_id, q.tipo)), el('td', { class: 'num' }, quantita(q.durata, q.unita)), el('td', {}, stato(q.stato)),
            el('td', {}, q.nota || '', q.nota_ufficio ? el('span', { class: 'sotto' }, q.nota_ufficio) : null))), T.breve_nessuna_assenza));
        }).catch(() => { boxAss.lastChild.textContent = T.carica_errore; });
      } else {
        const boxInd = el('div', { class: 'card' }, el('h3', {}, T.indisponibilita_persona), el('p', { class: 'carica' }, T.carico));
        out.push(boxInd);
        const disegna = async () => {
          let lista;
          try { lista = await rpc('indisponibilita_elenco', { pid: p.id }); } catch (e) { boxInd.lastChild.textContent = T.carica_errore; return; }
          metti(boxInd, el('h3', {}, T.indisponibilita_persona),
            tabella(intestIndisponibilita(false), righeIndisponibilita(lista, false, disegna), T.nessuna_comunicazione));
        };
        disegna();
      }
      // timbratura da remoto (migrazione 35)
      out.push(cardTimbraturaScheda(p, modifica));
      return out;
    };
    const documenti = () => {
      const boxDoc = el('div', { class: 'card' }, el('h3', {}, T.documenti_persona), el('p', { class: 'carica' }, T.carico));
      disegnaDocumentiPersona(p, boxDoc);
      return [boxDoc];
    };
    const sponsor = () => { const box = el('div', {}, el('p', { class: 'carica' }, T.carico)); corpoSponsor(p.id, box); return [box]; };

    const sezioni = [persona ? ['breve', T.breve_titolo, inBreve] : null,
      // coordinate bancarie (migrazione 47): solo l'ufficio del personale della società
      ['dati', T.scheda_dati, () => [cardDati, modifica && persona ? cardBanca(p) : null]],
      persona ? ['ore', p.dipendente ? T.scheda_ore : T.sez_indisponibilita, assenzeOre] : null,
      ['documenti', T.documenti_persona, documenti],
      p.dipendente && socSponsor(p.societa) && puoSponsor() ? ['sponsor', T.sez_sponsor, sponsor] : null,
      modifica || p.ruoli.length ? ['accesso', T.accesso, () => [cardAccesso()]] : null].filter(Boolean);
    // ogni sezione si costruisce la prima volta che si apre e poi resta: quello che si è scritto non si perde
    const fatte = {};
    const mostra = id => {
      if (!sezioni.some(s => s[0] === id)) id = sezioni[0][0];
      metti(barra, sezioni.map(([x, nome]) => el('button', { type: 'button', 'aria-current': x === id ? 'page' : null, onclick: () => mostra(x) }, nome)));
      if (!fatte[id]) { fatte[id] = el('div', {}, sezioni.find(s => s[0] === id)[2]()); corpo.append(fatte[id]); }
      for (const [k, n] of Object.entries(fatte)) n.hidden = k !== id;
      const qui = barra.querySelector('[aria-current]');
      if (barra.scrollWidth > barra.clientWidth) barra.scrollLeft = qui.offsetLeft - barra.offsetLeft - (barra.clientWidth - qui.offsetWidth) / 2;
    };
    mostra(scheda);
  }

  // ruoli dalla scheda (migrazione 28): chi è ufficio personale di una società li assegna e li toglie per
  // quella società; per «tutte le società» bisogna esserlo per tutte. Il proprio ufficio personale non si
  // toglie (lo toglie un altro). La società proposta è quella della scheda, mai «tutte» per prima.
  function boxRuoli(p) {
    // chi non gestisce la scheda non riceve i ruoli degli altri: «nessun ruolo» sarebbe falso
    if (!p.gestisci && !p.ruoli.length) return null;
    const box = el('div', { class: 'ruoli-scheda' });
    const msg = el('p', { class: 'msg', role: 'status' });
    const ricarica = async () => {
      elencoPersone = await rpc('persone_elenco');
      if (attuale() && attuale().id === 'persone') mostraSezione({ silenzioso: true });
      const fresca = elencoPersone.find(x => x.id === p.id);
      if (fresca) apriScheda(fresca, 'accesso'); else chiudiPannello();
    };
    box.append(el('h4', {}, T.ruoli), p.ruoli.length
      ? el('ul', { class: 'elenco-ruoli' }, p.ruoli.map(r => el('li', {},
          el('span', {}, el('strong', {}, T['ruolo_' + r.ruolo]), ' · ', r.societa ? nomeSocieta(r.societa) : T.tutte_le_societa),
          r.puoi_togliere ? conConferma(T.togli_ruolo, T.conferma_togli_ruolo, async () => {
            try { await rpc('ruolo_togli', { rid: r.id }); avviso(T.ruolo_tolto); await ricarica(); }
            catch (e) { msg.textContent = messaggioErrore(e); msg.className = 'msg err'; }
          }, 'neg') : null)))
      : el('p', { class: 'spiega' }, T.nessun_ruolo));
    const socs = societaPer('ufficio_personale');
    const globale = profilo.ruoli.some(x => x.ruolo === 'ufficio_personale' && x.societa == null);
    if (p.gestisci && socs.length) {
      // sponsor (migrazione 39): solo per un dipendente di una società con la sponsor licence, e solo per quella
      const conSponsor = p.dipendente && !p.collaboratore && socs.some(s => s.sponsor && s.id === p.societa);
      const quale = el('select', { 'aria-label': T.ruolo },
        ['consulente', 'direzione', 'ufficio_personale'].concat(conSponsor ? ['sponsor'] : []).map(v => el('option', { value: v }, T['ruolo_' + v])));
      const soc = el('select', { 'aria-label': T.societa });
      const riempiSoc = () => {
        const sp = quale.value === 'sponsor';
        metti(soc, ...socs.filter(s => !sp || s.sponsor).map(s => el('option', { value: s.id, selected: s.id === p.societa }, s.nome)),
          globale && !sp ? el('option', { value: '' }, T.tutte_le_societa) : null);
      };
      riempiSoc();
      quale.addEventListener('change', riempiSoc);
      const spiega = el('p', { class: 'spiega' });
      const perRuolo = () => { spiega.textContent = T['ruolo_spiega_' + quale.value]; };
      quale.addEventListener('change', perRuolo);
      perRuolo();
      box.append(el('form', { class: 'azioni-modulo', onsubmit: async e => {
        e.preventDefault();
        try {
          await rpc('ruolo_assegna', { pid: p.id, quale: quale.value, soc: soc.value || null });
          avviso(T.ruolo_aggiunto);
          await ricarica();
        } catch (x) { msg.textContent = messaggioErrore(x); msg.className = 'msg err'; }
      } }, quale, soc, el('button', { class: 'btn', type: 'submit' }, T.aggiungi_ruolo)), spiega);
    }
    box.append(msg);
    return box;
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
    metti(box, ...parti.filter(Boolean));
  }

  // nella scheda i documenti si raggruppano per tipo: contratti e Unilav in cima, i cedolini (tanti) in fondo
  const ORDINE_DOC = ['contratto', 'immigrazione', 'diritto_lavoro', 'job_description', 'qualifiche', 'selezione', 'diritti',
    'policy', 'altro', 'fattura', 'cu', 'pagamenti', 'cedolino'];
  const gruppiDocumenti = docs => ORDINE_DOC.map(c => [c, docs.filter(d => d.categoria === c)])
    .concat([['', docs.filter(d => !ORDINE_DOC.includes(d.categoria))]]).filter(([, l]) => l.length);
  async function disegnaDocumentiPersona(p, box) {
    let docs;
    try { docs = await rpc('documenti_elenco', { pid: p.id }); } catch (e) { box.lastChild.textContent = T.carica_errore; return; }
    const dopo = () => disegnaDocumentiPersona(p, box);
    metti(box, el('h3', {}, T.documenti_persona),
      ...(docs.length ? gruppiDocumenti(docs).map(([c, l]) => el('div', { class: 'gruppo-doc' },
        el('h4', {}, `${T['gruppo_doc_' + c] || T.cat_altro} (${l.length})`), elencoDocumenti(l, false, dopo)))
        : [el('p', { class: 'vuoto' }, T.documenti_vuoto)]),
      moduloCarica([p], dopo));
  }

  // ========================================================== documenti
  // puoTogliere: per il ruolo sponsor, solo le categorie dell'Appendix D (di norma: l'ufficio personale)
  function elencoDocumenti(docs, conPersona, dopo, puoTogliere) {
    const togli = puoTogliere || (() => gestore());
    const righe = docs.map(d => el('tr', {},
      conPersona ? el('td', {}, d.persona) : null,
      el('td', {}, d.titolo, el('span', { class: 'sotto' }, T['cat_' + d.categoria] +
        (d.visibile_dipendente ? '' : ' · ' + T.nascosto))),
      el('td', {}, periodoDoc(d)),
      el('td', {}, d.visibile_dipendente ? (d.prima_apertura ? T.aperto_il(data(d.prima_apertura)) : T.mai_aperto) : '',
        d.presa_visione_richiesta ? el('span', { class: 'sotto' }, d.presa_visione_il ? T.presa_visione_il(data(d.presa_visione_il)) : T.da_leggere) : null),
      el('td', { class: 'azioni' },
        el('button', { class: 'btn piccolo', type: 'button', onclick: () => apriDocumento(d) }, T.apri),
        togli(d) ? conConferma(T.togli, T.conferma_togli, async () => {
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
  // opz.categorie: solo queste (la scheda Sponsorship carica le carte dell'Appendix D, anche per il ruolo sponsor)
  function moduloCarica(persone, dopo, opz) {
    opz = opz || {};
    const scelte = persone.filter(x => x.gestisci || (consulente() && ha('consulente', x.societa) && x.dipendente));
    if (!scelte.length) return null;
    // collaboratore esterno: contratto, fatture, altro (mai cedolini, CU o regolamenti aziendali); dipendenti della
    // società sponsor: anche le categorie dell'Appendix D (migrazione 39)
    const categoriePer = x => opz.categorie ? opz.categorie : x && x.collaboratore ? ['contratto', 'fattura', 'altro']
      : gestore() ? ['cedolino', 'cu', 'contratto', 'policy', 'altro'].concat(x && x.dipendente && socSponsor(x.societa) ? CAT_SPONSOR : [])
      : ['cedolino', 'cu'];
    const selP = el('select', {}, scelte.map(x => el('option', { value: x.id }, `${x.cognome} ${x.nome}`)));
    const cat = el('select', {});
    const riempiCategorie = () => {
      const prima = cat.value;
      metti(cat, ...categoriePer(scelte.find(x => x.id === selP.value)).map(c =>
        el('option', { value: c, selected: c === prima }, T['cat_' + c])));
    };
    riempiCategorie();
    const mese = el('select', {}, el('option', { value: '' }, '–'),
      mesi().map(m => el('option', { value: m.v, selected: m.v === mesi(14, 2)[3].v }, m.t)));
    const titolo = el('input', { type: 'text', maxlength: '120', required: true });
    // i documenti della selezione (anche di altri candidati) di norma non li vede il dipendente
    const vis = el('input', { type: 'checkbox', checked: true, disabled: !(gestore() || opz.categorie) });
    const visPerCategoria = () => { vis.checked = cat.value !== 'selezione'; };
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
    cat.addEventListener('change', visPerCategoria);
    mese.addEventListener('change', proponiTitolo);
    selP.addEventListener('change', () => { riempiCategorie(); proponiTitolo(); visPerCategoria(); });
    proponiTitolo();
    visPerCategoria();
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

  // ========================================================== sponsor licence UK (migrazioni 39-40)
  // Per la società con la sponsor licence (Eduversal Ltd): l'ufficio personale e il ruolo «sponsor» (il Level 1
  // user) tengono i dati del visto, i controlli del diritto al lavoro, i recapiti con lo storico e i documenti
  // dell'Appendix D; la persona vede i suoi in «I miei dati». Le comunicazioni all'Home Office si fanno a mano nel
  // Sponsor Management System: qui ci sono gli avvisi, il registro delle comunicazioni (fase 2, migrazioni 42-43) e la
  // guida agli obblighi. Chiesto da Franco il 6/12/2026.
  const LIVELLO_STATO = { scaduto: 'rifiutata', rosso: 'rifiutata', arancio: 'richiesta', giallo: 'info' };
  const VISTI = ['skilled_worker', 'senior_specialist', 'scale_up', 'altro'];
  // [chiave, testo, tipo del campo, attributi, classe]
  const CAMPI_SP = [
    ['tipo_visto', 'sp_tipo_visto', 'visto'],
    ['cos_numero', 'sp_cos_numero', 'text', { required: true, maxlength: '24', autocapitalize: 'characters' }],
    ['cos_assegnato_il', 'sp_cos_assegnato', 'date'],
    ['cos_inizio', 'sp_cos_inizio', 'date', { required: true }],
    ['cos_fine', 'sp_cos_fine', 'date'],
    ['codice_soc', 'sp_soc', 'text', { maxlength: '4', inputmode: 'numeric', pattern: '[0-9]{4}' }],
    ['mansione', 'sp_mansione', 'text', { maxlength: '120' }],
    ['stipendio_annuo', 'sp_stipendio', 'number', { step: '0.01', min: '0' }],
    ['ore_settimana', 'sp_ore', 'number', { step: '0.5', min: '0', max: '60' }],
    ['sede', 'sp_sede', 'text', { maxlength: '300' }, 'largo'],
    ['permesso_dal', 'sp_permesso_dal', 'date'],
    ['permesso_al', 'sp_permesso_al', 'date'],
    ['iniziato_il', 'sp_iniziato', 'date'],
    ['terminata_il', 'sp_terminata', 'date'],
    ['motivo_fine', 'sp_motivo_fine', 'text', { maxlength: '300' }, 'largo'],
    ['note', 'sp_note', 'text', { maxlength: '500' }, 'largo'],
  ];
  const valoreSp = (k, v) => (v == null || v === '' ? '–'
    : k === 'tipo_visto' ? (T['visto_' + v] || v)
    : k === 'stipendio_annuo' ? num(v)   // la sterlina è già nell'etichetta
    : /_il$|_inizio$|_fine$|_dal$|_al$|scadenza$/.test(k) ? data(v) : String(v));
  // righe etichetta / valore per le parti in sola lettura
  const righeLettura = coppie => coppie.filter(([, v]) => v != null && v !== '' && v !== '–')
    .map(([t, v]) => el('tr', {}, el('td', {}, t), el('td', {}, v)));
  const tabellaLettura = (coppie, vuoto) => tabella(['', ''], righeLettura(coppie), vuoto);
  const nomeVoce = v => T['voce_' + v] || v;

  // la voce «Sponsor»: quattro schede, da fare | persone | licenza | guida (26/12/2026; prima tutto in una pagina)
  async function vistaSponsor(main) {
    const [scad, elenco, uk, lic] = await Promise.all([rpc('sponsor_scadenze'), rpc('sponsor_elenco'), rpc('ukvi_elenco'),
      rpc('licenza_elenco')]);
    // i punti urgenti della licenza (rischio di revoca) si vedono in cima, con il rimando
    const urgenti = lic.flatMap(x => x.avvisi.filter(a => a.livello === 'rosso'));
    const mancanti = elenco.filter(p => p.mancanti.length || !p.rtw);
    metti(main,
      el('div', { class: 'sezione-testa' }, el('div', {}, el('h1', {}, T.sez_sponsor), el('p', { class: 'spiega' }, T.sp_spiega))),
      urgenti.length ? el('div', { class: 'card urgenti' }, urgenti.map(a => el('p', { class: 'attenzione' }, testoAvvisoLic(a))),
        el('div', { class: 'azioni-modulo' }, el('button', { class: 'btn', type: 'button', onclick: () => { location.hash = 'licenza'; } }, T.sp_apri_licenza))) : null,
      cardUkvi(uk, () => mostraSezione()),
      el('div', { class: 'due' },
        el('section', { class: 'card elenco-voci' }, el('h2', {}, T.sp_scadenze), scad.length ? scad.map(s => el('button', { class: 'voce-lista', type: 'button',
          onclick: () => apriLavoratore(s.persona_id) },
          el('span', {}, el('strong', {}, s.persona), el('small', {}, s.tipo === 'rtw_mancante' ? T.scad_rtw_mancante : `${T['scad_' + s.tipo] || s.tipo}, ${data(s.data)}`)),
          el('span', { class: 'segni' }, el('span', { class: 'stato ' + (LIVELLO_STATO[s.livello] || 'info') }, s.tipo === 'rtw_mancante' ? T.sez_fare : T.sp_giorni(s.giorni)))))
          : el('p', { class: 'vuoto' }, T.sp_nessuna_scadenza)),
        el('section', { class: 'card elenco-voci' }, el('h2', {}, T.sp_da_completare), mancanti.length ? mancanti.map(p => el('button', { class: 'voce-lista', type: 'button',
          onclick: () => apriLavoratore(p.id) },
          el('span', {}, el('strong', {}, `${p.nome} ${p.cognome}`),
            el('small', {}, [p.rtw ? null : T.sp_controllo_mancante, p.mancanti.map(nomeVoce).join(', ')].filter(Boolean).join('. '))),
          p.mancanti.length ? el('span', { class: 'segni' }, el('span', { class: 'stato richiesta' }, T.sp_mancano_n(p.mancanti.length))) : null))
          : el('p', { class: 'vuoto' }, T.sp_tutti_completi))));
  }

  async function vistaLavoratori(main) {
    const elenco = await rpc('sponsor_elenco');
    metti(main,
      el('div', { class: 'sezione-testa' }, el('div', {}, el('h1', {}, T.sez_sponsor), el('p', { class: 'spiega' }, T.sp_persone_spiega))),
      el('section', { class: 'card elenco-voci' }, elenco.length ? elenco.map(p => {
        const z = p.sponsorizzazione, c = p.rtw;
        return el('button', { class: 'voce-lista', type: 'button', onclick: () => apriLavoratore(p.id) },
          el('span', {}, el('strong', {}, `${p.cognome} ${p.nome}`),
            el('small', {}, [z ? `${T['visto_' + z.tipo_visto] || z.tipo_visto}, CoS ${z.cos_numero}` : T.sp_non_sponsorizzato,
              z && z.permesso_al ? `${T.sp_permesso_al}: ${data(z.permesso_al)}` : null, p.data_cessazione ? T.sp_cessato(data(p.data_cessazione)) : null].filter(Boolean).join(' · ')),
            el('small', {}, [c ? `${T.sp_ultimo_controllo}: ${data(c.eseguito_il)} (${[T['rtw_esito_' + c.esito], c.valido_al ? T.sp_fino_al(data(c.valido_al)) : '', c.con_prova ? '' : T.rtw_senza_prova].filter(Boolean).join(', ')})` : null,
              p.passaporto_scadenza ? `${T.sp_passaporto}: ${data(p.passaporto_scadenza)}` : null].filter(Boolean).join(' · '))),
          el('span', { class: 'segni' }, c ? null : el('span', { class: 'stato rifiutata' }, T.sp_controllo_mancante),
            p.mancanti.length ? el('span', { class: 'stato richiesta', title: p.mancanti.map(nomeVoce).join(', ') }, T.sp_mancano_n(p.mancanti.length))
              : el('span', { class: 'stato approvata' }, T.sp_completo)));
      }) : el('p', { class: 'vuoto' }, T.nessuno)));
  }

  // fase 3: licenza e persone chiave di ogni società sponsor che si gestisce, la conservazione dei documenti
  async function vistaLicenza(main) {
    const [elenco, lic, cons] = await Promise.all([rpc('sponsor_elenco'), rpc('licenza_elenco'), rpc('conservazione_elenco')]);
    const ricarica = async () => { await contaDaDecidere(); await mostraSezione(); };
    metti(main,
      el('div', { class: 'sezione-testa' }, el('h1', {}, T.sez_sponsor),
        lic.length ? el('div', { class: 'strumenti' },
          el('button', { class: 'btn', type: 'button', title: T.fas_aiuto, onclick: stampaFascicolo }, T.fas_btn)) : null),
      lic.map(x => cardLicenza(x, elenco.filter(p => p.societa === x.societa), ricarica, lic.length > 1)),
      lic.length ? cardConservazione(cons, ricarica) : null);
  }

  // la parte sponsor di un dipendente: si ridisegna dopo ogni salvataggio. Sta nella sua scheda (ufficio personale)
  // o in un pannello a sé, per chi ha solo il ruolo sponsor; alTitolo riceve i dati della persona
  async function corpoSponsor(pid, corpo, alTitolo) {
    const disegna = async () => {
      let s, docs;
      try { [s, docs] = await Promise.all([rpc('sponsor_scheda', { pid }), rpc('documenti_elenco', { pid })]); }
      catch (e) { metti(corpo, el('p', { class: 'msg err' }, messaggioErrore(e))); return; }
      if (alTitolo) alTitolo(s.persona);
      metti(corpo,
        s.gestisci ? null : el('p', { class: 'spiega' }, T.sp_sola_lettura),
        boxSponsorizzazione(s, disegna),
        boxUkvi(s, disegna),
        boxPassaporto(s, disegna),
        boxControlli(s, docs, disegna),
        boxRecapiti(s, disegna),
        boxDocumentiSponsor(s, docs, disegna));
    };
    await disegna();
  }
  function apriSponsor(pid) {
    const corpo = el('div', {}, el('p', { class: 'carica' }, T.carico));
    const titolo = el('h2', {}, T.sez_sponsor);
    apriVelo(el('div', { class: 'pannello largo', role: 'dialog', 'aria-modal': 'true', 'aria-label': T.sez_sponsor },
      el('div', { class: 'pannello-testa' }, titolo,
        el('button', { class: 'btn piccolo', type: 'button', onclick: chiudiPannello }, T.chiudi)),
      corpo));
    corpoSponsor(pid, corpo, p => { titolo.textContent = `${p.nome} ${p.cognome}`; });
  }

  function boxSponsorizzazione(s, dopo) {
    const box = el('div', { class: 'card' }, el('h3', {}, T.sp_sez_cos));
    const corrente = s.sponsorizzazioni.find(z => !z.terminata_il);
    const passate = s.sponsorizzazioni.filter(z => z.terminata_il);
    const lettura = z => tabellaLettura(CAMPI_SP.map(([k, t]) => [T[t], valoreSp(k, z[k])]));
    if (!s.gestisci) {
      box.append(corrente ? lettura(corrente) : el('p', { class: 'vuoto' }, T.sp_nessuna));
    } else if (corrente) {
      box.append(moduloSponsorizzazione(s.persona.id, corrente, dopo));
    } else {
      const zona = el('div', {}, el('p', { class: 'vuoto' }, T.sp_nessuna),
        el('button', { class: 'btn', type: 'button', onclick: () => metti(zona, moduloSponsorizzazione(s.persona.id, {}, dopo)) },
          T.sp_nuova));
      box.append(zona);
    }
    if (passate.length) {
      box.append(el('h4', {}, T.sp_passate), ...passate.map(z => el('details', {},
        el('summary', {}, `CoS ${z.cos_numero} · ${data(z.cos_inizio)} – ${data(z.terminata_il)}`), lettura(z))));
    }
    return box;
  }
  function moduloSponsorizzazione(pid, z, dopo) {
    const ctl = {};
    // fine e motivo solo per una sponsorizzazione già registrata
    const campi = CAMPI_SP.filter(([k]) => z.id || !['terminata_il', 'motivo_fine'].includes(k)).map(([k, t, tipo, extra, cl]) => {
      const c = tipo === 'visto'
        ? el('select', {}, VISTI.map(v => el('option', { value: v, selected: v === (z[k] || 'skilled_worker') }, T['visto_' + v])))
        : el('input', Object.assign({ type: tipo, value: z[k] == null ? '' : z[k] }, extra || {}));
      ctl[k] = c;
      return campo(T[t], c, T[t + '_aiuto'] || null, cl);
    });
    const msg = el('p', { class: 'msg', role: 'status' });
    const invia = el('button', { class: 'btn primary', type: 'submit' }, T.salva_btn);
    return el('form', { onsubmit: async e => {
      e.preventDefault();
      const dati = {};
      for (const k of Object.keys(ctl)) dati[k] = ctl[k].value === '' ? null : ctl[k].value;
      invia.disabled = true;
      try {
        const r = await rpc('sponsorizzazione_salva', { pid, dati, sid: z.id || null });
        // una variazione da comunicare (mansione, sede, stipendio più basso) finisce tra le comunicazioni da fare
        avviso(r && r.comunicazioni ? T.ukvi_variazioni(r.comunicazioni) : T.salvato);
        dopo();
      }
      catch (x) { msg.textContent = messaggioErrore(x); msg.className = 'msg err'; }
      finally { invia.disabled = false; }
    } }, el('div', { class: 'modulo' }, campi), el('div', { class: 'azioni-modulo' }, invia, msg));
  }

  function boxPassaporto(s, dopo) {
    const i = s.identita || {};
    const box = el('div', { class: 'card' }, el('h3', {}, T.sp_sez_passaporto));
    if (!s.gestisci) {
      box.append(tabellaLettura([[T.sp_nazionalita, i.nazionalita], [T.sp_pass_numero, i.passaporto_numero],
        [T.sp_pass_paese, i.passaporto_paese], [T.sp_pass_scadenza, data(i.passaporto_scadenza)]], T.sp_nessun_dato));
      return box;
    }
    const sigla = v => el('input', { type: 'text', value: v || '', maxlength: '2', pattern: '[A-Za-z]{2}', autocapitalize: 'characters' });
    const naz = sigla(i.nazionalita), paese = sigla(i.passaporto_paese);
    const numero = el('input', { type: 'text', value: i.passaporto_numero || '', maxlength: '24', autocapitalize: 'characters' });
    const scad = el('input', { type: 'date', value: i.passaporto_scadenza || '' });
    const msg = el('p', { class: 'msg', role: 'status' });
    box.append(el('form', { onsubmit: async e => {
      e.preventDefault();
      try {
        await rpc('identita_salva', { pid: s.persona.id, naz: naz.value || null, numero: numero.value || null,
          paese: paese.value || null, scadenza: scad.value || null });
        avviso(T.salvato); dopo();
      } catch (x) { msg.textContent = messaggioErrore(x); msg.className = 'msg err'; }
    } }, el('div', { class: 'modulo' }, campo(T.sp_nazionalita, naz, T.sp_sigla_aiuto), campo(T.sp_pass_numero, numero),
        campo(T.sp_pass_paese, paese, T.sp_sigla_aiuto), campo(T.sp_pass_scadenza, scad)),
      el('div', { class: 'azioni-modulo' }, el('button', { class: 'btn primary', type: 'submit' }, T.salva_btn), msg)));
    return box;
  }

  function boxControlli(s, docs, dopo) {
    const box = el('div', { class: 'card' }, el('h3', {}, T.sp_sez_rtw), el('p', { class: 'spiega' }, T.sp_rtw_spiega));
    const righe = s.controlli.map(c => el('tr', {},
      el('td', {}, data(c.eseguito_il)),
      el('td', {}, T['rtw_tipo_' + c.tipo] || c.tipo, c.verifica_foto ? el('span', { class: 'sotto' }, T.rtw_foto + ': ' + T['rtw_foto_' + c.verifica_foto]) : null),
      el('td', {}, T['rtw_esito_' + c.esito], c.valido_al ? el('span', { class: 'sotto' }, T.sp_fino_al(data(c.valido_al))) : null),
      el('td', {}, c.eseguito_da || '–', c.note ? el('span', { class: 'sotto' }, c.note) : null),
      el('td', { class: 'azioni' },
        c.documento ? el('button', { class: 'btn piccolo', type: 'button', onclick: () => apriDocumento(c.documento) }, T.apri)
          : el('span', { class: 'stato richiesta' }, T.rtw_senza_prova),
        s.gestisci ? conConferma(T.togli, T.conferma_togli, async () => {
          try { await rpc('rtw_togli', { cid: c.id }); avviso(T.salvato); dopo(); } catch (x) { errore(x); }
        }, 'neg') : null)));
    box.append(tabella([T.rtw_data, T.rtw_tipo, T.rtw_esito, T.rtw_chi, ''], righe, T.rtw_nessuno));
    const i = s.identita || {};
    if (s.gestisci) box.append(moduloControllo(s.persona.id, docs, dopo, i.nazionalita || i.passaporto_paese));
    return box;
  }
  // nuovo controllo: la prova si carica qui (categoria «diritto_lavoro») oppure si sceglie tra i documenti già caricati
  // naz: nazionalità (o, se manca, paese del passaporto) per precompilare il caso dei cittadini britannici e irlandesi
  function moduloControllo(pid, docs, dopo, naz) {
    const il = el('input', { type: 'date', value: oggi(), max: oggi(), required: true });
    const tipo = el('select', {}, ['online', 'manuale', 'idvt', 'ecs'].map(v => el('option', { value: v }, T['rtw_tipo_' + v])));
    const esito = el('select', {}, ['limitato', 'illimitato'].map(v => el('option', { value: v }, T['rtw_esito_' + v])));
    const fino = el('input', { type: 'date' });
    const foto = el('select', {}, el('option', { value: '' }, '–'),
      ['di_persona', 'video', 'idvt'].map(v => el('option', { value: v }, T['rtw_foto_' + v])));
    const chi = el('input', { type: 'text', maxlength: '120', placeholder: profilo.persona ? [profilo.persona.nome, profilo.persona.cognome].join(' ') : '' });
    const nota = el('input', { type: 'text', maxlength: '500' });
    const gia = docs.filter(d => d.persona_id === pid && ['diritto_lavoro', 'immigrazione'].includes(d.categoria));
    const prova = el('select', {}, el('option', { value: '' }, T.rtw_prova_nuova),
      gia.map(d => el('option', { value: d.id }, `${d.titolo} · ${data(d.caricato_il)}`)));
    const file = el('input', { type: 'file', accept: 'application/pdf,image/jpeg,image/png' });
    const campoFile = campo(T.rtw_file, file, T.rtw_file_aiuto, 'largo');
    const msg = el('p', { class: 'msg', role: 'status' });
    const invia = el('button', { class: 'btn primary', type: 'submit' }, T.rtw_registra);
    const aggiorna = () => {
      const ecs = tipo.value === 'ecs';
      esito.disabled = ecs;
      if (ecs) esito.value = 'limitato';
      fino.disabled = !ecs && esito.value === 'illimitato';
      if (fino.disabled) fino.value = '';
      // diritto a tempo: serve la data entro cui rifarlo (con l'ECS, se manca, il database mette sei mesi)
      fino.required = !ecs && esito.value === 'limitato';
      foto.required = tipo.value === 'online';
      campoFile.hidden = !!prova.value;
    };
    // britannici e irlandesi (lista A): passaporto anche scaduto, diritto senza scadenza, il controllo non si rifà mai
    const listaA = ['GB', 'IE'].includes(naz);
    if (listaA) { tipo.value = 'manuale'; esito.value = 'illimitato'; }
    [tipo, esito, prova].forEach(x => x.addEventListener('change', aggiorna));
    aggiorna();
    return el('form', { onsubmit: async e => {
      e.preventDefault();
      const fl = file.files[0];
      if (fl && fl.size > 10 * 1024 * 1024) { msg.textContent = T.file_troppo; msg.className = 'msg err'; return; }
      if (fl && !['application/pdf', 'image/jpeg', 'image/png'].includes(fl.type)) { msg.textContent = T.file_tipo; msg.className = 'msg err'; return; }
      invia.disabled = true;
      msg.textContent = T.verifico; msg.className = 'msg';
      let doc = prova.value || null, percorso = null;
      try {
        if (!doc && fl) {
          const est = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png' }[fl.type];
          const caso = Array.from(crypto.getRandomValues(new Uint8Array(4)), b => b.toString(16).padStart(2, '0')).join('');
          percorso = `${pid}/${il.value.slice(0, 7)}-diritto_lavoro-${caso}.${est}`;
          const { error } = await sb.storage.from(C.BUCKET).upload(percorso, fl, { contentType: fl.type, upsert: false });
          if (error) throw error;
          doc = await rpc('registra_documento', { pid, categoria_doc: 'diritto_lavoro', titolo_doc: T.rtw_titolo_prova(data(il.value)),
            percorso_file: percorso, mese_doc: null, visibile: true, presa_visione: false });
        }
        await rpc('rtw_registra', { pid, il: il.value, tipo_ctrl: tipo.value, esito_ctrl: esito.value, fino_al: fino.value || null,
          foto: foto.value || null, chi: chi.value || null, doc, nota: nota.value || null });
        avviso(T.salvato);
        dopo();
      } catch (x) {
        // la prova appena caricata non resta senza controllo: prima il file (si vede finché c'è il documento), poi il documento
        if (percorso) {
          await sb.storage.from(C.BUCKET).remove([percorso]).catch(() => {});
          if (doc && !prova.value) await rpc('togli_documento', { doc }).catch(() => {});
        }
        msg.textContent = messaggioErrore(x); msg.className = 'msg err';
      } finally { invia.disabled = false; }
    } },
      el('h4', { style: 'margin-top:16px' }, T.rtw_nuovo),
      listaA ? el('p', { class: 'spiega' }, T.rtw_lista_a(naz)) : null,
      el('div', { class: 'modulo', style: 'margin-top:8px' },
        campo(T.rtw_data, il), campo(T.rtw_tipo, tipo), campo(T.rtw_esito, esito, T.rtw_aiuto_ecs), campo(T.rtw_valido_al, fino),
        campo(T.rtw_foto, foto), campo(T.rtw_chi, chi, T.rtw_chi_aiuto), campo(T.rtw_prova, prova), campoFile,
        campo(T.rtw_nota, nota, null, 'largo')),
      el('div', { class: 'azioni-modulo' }, invia, msg));
  }

  // recapiti con lo storico: l'ufficio e lo sponsor per i dipendenti, la persona per sé («I miei dati»)
  function boxRecapiti(s, dopo, mio) {
    const box = el('div', { class: 'card' }, el('h3', {}, T.sp_sez_recapiti), el('p', { class: 'spiega' }, T.sp_recapiti_spiega));
    const [ultimo] = s.recapiti;
    const righe = s.recapiti.map((r, k) => el('tr', {},
      el('td', {}, data(r.valido_dal), k === 0 ? el('span', { class: 'sotto' }, T.rec_attuale) : null),
      el('td', {}, [r.indirizzo, [r.cap, r.citta].filter(Boolean).join(' '), r.paese].filter(Boolean).join(', ')),
      el('td', {}, r.email_personale || '–', r.telefono ? el('span', { class: 'sotto' }, r.telefono) : null),
      el('td', {}, r.inserito_da || '–')));
    box.append(tabella([T.rec_dal, T.rec_indirizzo, T.rec_contatti, T.rec_da], righe, T.rec_nessuno));
    if (!mio && !s.gestisci) return box;
    const u = ultimo || {};
    const ind = el('input', { type: 'text', value: u.indirizzo || '', maxlength: '200', required: true, autocomplete: 'street-address' });
    const citta = el('input', { type: 'text', value: u.citta || '', maxlength: '100', autocomplete: 'address-level2' });
    const cap = el('input', { type: 'text', value: u.cap || '', maxlength: '12', autocapitalize: 'characters', autocomplete: 'postal-code' });
    const paese = el('input', { type: 'text', value: u.paese || 'GB', maxlength: '2', pattern: '[A-Za-z]{2}', autocapitalize: 'characters' });
    const email = el('input', { type: 'email', value: u.email_personale || '', maxlength: '200', autocomplete: 'email' });
    const tel = el('input', { type: 'tel', value: u.telefono || '', maxlength: '40', autocomplete: 'tel' });
    const msg = el('p', { class: 'msg', role: 'status' });
    box.append(el('form', { onsubmit: async e => {
      e.preventDefault();
      try {
        await rpc('recapito_aggiungi', { indirizzo: ind.value, citta: citta.value || null, cap: cap.value || null,
          paese: paese.value || 'GB', email_personale: email.value || null, telefono: tel.value || null,
          persona: mio ? null : s.persona.id });
        avviso(T.salvato); dopo();
      } catch (x) { msg.textContent = messaggioErrore(x); msg.className = 'msg err'; }
    } }, el('h4', { style: 'margin-top:16px' }, ultimo ? T.rec_cambia : T.rec_primo),
      el('div', { class: 'modulo', style: 'margin-top:8px' }, campo(T.rec_indirizzo, ind, null, 'largo'), campo(T.rec_citta, citta),
        campo(T.rec_cap, cap), campo(T.rec_paese, paese, T.sp_sigla_aiuto), campo(T.rec_email, email), campo(T.rec_telefono, tel)),
      el('div', { class: 'azioni-modulo' }, el('button', { class: 'btn primary', type: 'submit' }, T.rec_salva), msg)));
    return box;
  }

  // la lista dell'Appendix D e i documenti delle sue categorie, con il caricamento
  function boxDocumentiSponsor(s, docs, dopo) {
    const box = el('div', { class: 'card' }, el('h3', {}, T.sp_sez_documenti), el('p', { class: 'spiega' }, T.sp_lista_spiega));
    box.append(el('ul', { class: 'elenco-ruoli' }, s.checklist.map(v => el('li', {},
      el('span', {}, nomeVoce(v.voce), v.voce === 'numero_ni' && !v.presente ? el('span', { class: 'sotto' }, T.sp_ni_dove) : null),
      el('span', { class: 'stato ' + (!v.serve ? 'annullata' : v.presente ? 'approvata' : 'rifiutata') },
        !v.serve ? T.sp_c_non_serve : v.presente ? T.sp_c_si : T.sp_c_no)))));
    const mostrati = docs.filter(d => d.persona_id === s.persona.id && (CAT_SPONSOR.includes(d.categoria) || ['contratto', 'cedolino'].includes(d.categoria)));
    const togliere = d => gestore() || CAT_SPONSOR.includes(d.categoria);
    box.append(...(mostrati.length ? gruppiDocumenti(mostrati).map(([c, l]) => el('div', { class: 'gruppo-doc' },
      el('h4', {}, `${T['gruppo_doc_' + c] || T.cat_altro} (${l.length})`), elencoDocumenti(l, false, dopo, s.gestisci ? togliere : () => false)))
      : [el('p', { class: 'vuoto' }, T.documenti_vuoto)]));
    if (s.gestisci) {
      box.append(moduloCarica([{ id: s.persona.id, nome: s.persona.nome, cognome: s.persona.cognome, societa: s.persona.societa,
        dipendente: true, gestisci: true }], dopo, { categorie: CAT_SPONSOR }));
    }
    return box;
  }

  // ----- comunicazioni all'Home Office (migrazioni 42-43, fase 2)
  // L'applicativo trova i fatti da comunicare (mancato inizio, assenze, fine) e mette tra le cose da fare le variazioni
  // salvate su una sponsorizzazione in corso; la comunicazione si fa a mano nello SMS e qui si registra (data,
  // riferimento, ricevuta) oppure si segna che non era dovuta. Il termine lo calcola il database in giorni lavorativi.
  const MOTIVI_UKVI = ['mancato_inizio', 'assenza_non_autorizzata', 'assenza_non_retribuita', 'fine_sponsorizzazione',
    'cambio_mansione', 'cambio_stipendio', 'cambio_sede', 'violazione', 'altro'];
  const nomeMotivo = m => T['ukvi_m_' + m] || m;
  const laSocieta = id => T.ukvi_la_societa((societa.find(x => x.id === id) || {}).nome || id);
  // la riga sotto il motivo: i dettagli scritti o quello che ha trovato l'applicativo
  const infoUkvi = v => {
    const i = v.info || {};
    return v.dettagli || (i.previsto ? T.ukvi_info_previsto(data(i.previsto))
      : i.dal ? T.ukvi_info_dal(data(i.dal))
      : i.anno ? T.ukvi_info_anno(i.anno, i.soglia)
      : i.motivo_fine || null);
  };
  const scadenzaUkvi = v => [data(v.scade_il), el('span', { class: 'sotto' },
    el('span', { class: 'stato ' + (LIVELLO_STATO[v.livello] || 'info') }, T.sp_giorni(v.giorni)))];
  const righeDaFare = (elenco, chi, registra) => elenco.map(v => el('tr', {},
    chi ? el('td', {}, chi(v)) : null,
    el('td', {}, nomeMotivo(v.motivo), infoUkvi(v) ? el('span', { class: 'sotto' }, infoUkvi(v)) : null),
    el('td', {}, data(v.evento_il)),
    el('td', {}, scadenzaUkvi(v)),
    el('td', { class: 'azioni' }, el('button', { class: 'btn piccolo', type: 'button', onclick: () => registra(v) }, T.ukvi_registra))));
  const esitoUkvi = c => c.stato === 'inviata'
    ? [el('span', { class: 'stato approvata' }, T.ukvi_inviata_il(data(c.inviata_il))),
       ...(c.in_ritardo ? [' ', el('span', { class: 'stato rifiutata' }, T.ukvi_in_ritardo)] : []),
       el('span', { class: 'sotto' }, [c.riferimento, c.inviata_da].filter(Boolean).join(' · '))]
    : [el('span', { class: 'stato annullata' }, T.ukvi_non_dovuta), el('span', { class: 'sotto' }, c.perche_no || '')];
  const righeRegistro = (elenco, chi, modifica, dopo) => elenco.map(c => el('tr', {},
    chi ? el('td', {}, chi(c)) : null,
    el('td', {}, nomeMotivo(c.motivo), c.dettagli ? el('span', { class: 'sotto' }, c.dettagli) : null),
    el('td', {}, data(c.evento_il), el('span', { class: 'sotto' }, T.ukvi_entro(data(c.scade_il)))),
    el('td', {}, esitoUkvi(c)),
    el('td', { class: 'azioni' },
      c.documento ? el('button', { class: 'btn piccolo', type: 'button', onclick: () => apriDocumento(c.documento) }, T.ukvi_ricevuta) : null,
      el('button', { class: 'btn piccolo', type: 'button', onclick: () => modifica(c) }, T.modifica),
      conConferma(T.togli, T.ukvi_conferma_togli, async () => {
        try { await rpc('ukvi_togli', { cid: c.id }); avviso(T.salvato); dopo(); } catch (x) { errore(x); }
      }, 'neg'))));

  // la pagina «Sponsorship»: tutte le comunicazioni da fare, le assenze senza paga indicata, il registro
  function cardUkvi(uk, dopo) {
    const zona = el('div', {});
    const apri = (pid, testo) => el('button', { class: 'btn link', type: 'button', onclick: () => apriLavoratore(pid) }, testo);
    const modulo = v => {
      metti(zona, moduloUkvi(v, { persone: uk.persone, societa: uk.societa, dopo, annulla: () => metti(zona) }));
      zona.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    };
    const chi = v => (v.persona_id ? apri(v.persona_id, v.persona) : laSocieta(v.societa_id || v.societa));
    return el('div', { class: 'card' },
      el('h2', {}, T.ukvi_titolo), el('p', { class: 'spiega' }, T.ukvi_spiega),
      uk.senza_paga.length ? el('p', { class: 'attenzione' }, T.ukvi_senza_paga + ' ',
        uk.senza_paga.flatMap((x, k) => [k ? ', ' : '', apri(x.persona_id, x.persona), ` (${x.n})`])) : null,
      tabellaSchede([T.persona, T.sp_cosa, T.ukvi_fatto_il, T.ukvi_scade, ''], righeDaFare(uk.da_fare, chi, modulo), T.ukvi_niente),
      el('div', { class: 'azioni-modulo' },
        el('button', { class: 'btn', type: 'button', onclick: () => modulo({}) }, T.ukvi_nuova)),
      zona,
      uk.registro.length ? el('details', {}, el('summary', {}, T.ukvi_registro_n(uk.registro.length)),
        tabellaSchede([T.persona, T.sp_cosa, T.ukvi_fatto_il, T.ukvi_esito, ''], righeRegistro(uk.registro, chi, modulo, dopo))) : null);
  }

  // la scheda del lavoratore: contatori, assenze con la paga, comunicazioni sue
  function boxUkvi(s, dopo) {
    if (!s.contatori) return null;
    const k = s.contatori, cm = s.comunicazioni;
    const zona = el('div', {});
    const persone = [{ id: s.persona.id, nome: s.persona.nome, cognome: s.persona.cognome }];
    const modulo = v => {
      metti(zona, moduloUkvi(Object.assign({ persona_id: s.persona.id }, v), { persone, societa: [], dopo, annulla: () => metti(zona) }));
      zona.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    };
    const tessera = (etichetta, valore, su, nota, allarme) => el('div', { class: 'saldo' },
      el('div', { class: 'etichetta' }, etichetta),
      el('div', { class: 'valore' + (allarme ? ' attenzione' : '') }, valore, su != null ? el('small', {}, '/ ' + su) : null),
      nota ? el('div', { class: 'nota' }, nota) : null);
    const righeAss = s.assenze.map(a => {
      // se il tipo ha già una paga (Unpaid leave: nessuna) non c'è «da indicare»: si cambia solo per eccezione
      const sel = el('select', { class: 'filtro', 'aria-label': T.ukvi_paga },
        a.paga_tipo ? null : el('option', { value: '' }, T.ukvi_paga_non_indicata),
        ['piena', 'ridotta', 'nessuna'].map(v => el('option', { value: v, selected: a.paga === v }, T['ukvi_paga_' + v])));
      sel.addEventListener('change', async () => {
        sel.disabled = true;
        try { await rpc('assenza_paga', { rid: a.id, quale: sel.value || null }); avviso(T.salvato); dopo(); }
        catch (x) { errore(x); sel.disabled = false; }
      });
      return el('tr', {},
        el('td', {}, a.dal === a.al ? data(a.dal) : `${data(a.dal)} – ${data(a.al)}`),
        el('td', {}, nomeTipo(a.tipo_id, a.tipo)),
        el('td', {}, num(a.giorni), a.mezza_giornata ? ' (½)' : '', a.ore ? ` (${num(a.ore)} h)` : ''),
        el('td', {}, sel, a.paga ? null : el('span', { class: 'sotto attenzione' }, T.ukvi_paga_manca)));
    });
    return el('div', { class: 'card' },
      el('h3', {}, T.ukvi_sez), el('p', { class: 'spiega' }, T.ukvi_sez_spiega),
      el('div', { class: 'griglia-saldi' },
        tessera(T.ukvi_c_retribuite(k.anno), num(k.non_retribuite), k.soglia,
          k.previste ? T.ukvi_c_previste(num(k.previste)) : T.ukvi_c_soglia, k.non_retribuite > k.soglia),
        tessera(T.ukvi_c_fila, k.di_fila_ora, 10, T.ukvi_c_fila_max(k.di_fila_max), k.di_fila_ora > 10),
        k.senza_paga ? tessera(T.ukvi_c_senza_paga, k.senza_paga, null, T.ukvi_c_senza_paga_nota, true) : null),
      el('h4', {}, T.ukvi_da_fare),
      tabella([T.sp_cosa, T.ukvi_fatto_il, T.ukvi_scade, ''], righeDaFare(cm.da_fare, null, modulo), T.ukvi_niente),
      el('div', { class: 'azioni-modulo' },
        el('button', { class: 'btn', type: 'button', onclick: () => modulo({}) }, T.ukvi_nuova)),
      zona,
      el('h4', { style: 'margin-top:16px' }, T.ukvi_assenze),
      el('p', { class: 'spiega' }, T.ukvi_assenze_spiega),
      tabella([T.ukvi_periodo, T.ukvi_tipo, T.ukvi_giorni, T.ukvi_paga], righeAss, T.ukvi_nessuna_assenza),
      cm.registro.length ? el('details', {}, el('summary', {}, T.ukvi_registro_n(cm.registro.length)),
        tabella([T.sp_cosa, T.ukvi_fatto_il, T.ukvi_esito, ''], righeRegistro(cm.registro, null, modulo, dopo))) : null);
  }

  // registrare una comunicazione: un fatto trovato (chiave), una riga da fare o del registro (id), una nuova ({})
  function moduloUkvi(v, opz) {
    const nuova = !v.id && !v.chiave;
    const pidFisso = v.persona_id || null;
    const chi = el('select', { required: true },
      nuova && !pidFisso && opz.persone.length + opz.societa.length > 1 ? el('option', { value: '' }, '–') : null,
      opz.persone.map(p => el('option', { value: p.id, selected: p.id === pidFisso }, `${p.cognome} ${p.nome}`)),
      pidFisso ? null : opz.societa.map(sc => el('option', { value: 'soc:' + sc }, laSocieta(sc))));
    const mot = el('select', { required: true });
    const ev = el('input', { type: 'date', value: v.evento_il || oggi(), required: true });
    const esito = el('select', {}, ['da_fare', 'inviata', 'non_dovuta'].map(x =>
      el('option', { value: x, selected: x === (v.stato && v.stato !== 'da_fare' ? v.stato : nuova ? 'da_fare' : 'inviata') }, T['ukvi_esito_' + x])));
    const il = el('input', { type: 'date', value: v.inviata_il || oggi(), max: oggi() });
    const rif = el('input', { type: 'text', value: v.riferimento || '', maxlength: '60' });
    const da = el('input', { type: 'text', value: v.inviata_da || '', maxlength: '120',
      placeholder: profilo.persona ? [profilo.persona.nome, profilo.persona.cognome].join(' ') : '' });
    const perche = el('textarea', { maxlength: '500' }); perche.value = v.perche_no || '';
    const det = el('textarea', { maxlength: '1000' }); det.value = v.dettagli || '';
    const ricevuta = el('select', {}, el('option', { value: '' }, T.ukvi_ricevuta_nessuna),
      el('option', { value: 'nuovo' }, T.rtw_prova_nuova),
      v.documento ? el('option', { value: v.documento.id, selected: true }, v.documento.titolo) : null);
    const file = el('input', { type: 'file', accept: 'application/pdf,image/jpeg,image/png' });
    const aiutoDet = el('span', { class: 'aiuto' });
    const cChi = campo(T.persona, chi), cMot = campo(T.sp_cosa, mot), cEv = campo(T.ukvi_fatto_il, ev, T.ukvi_fatto_aiuto);
    const cIl = campo(T.ukvi_inviata_il_campo, il), cRif = campo(T.ukvi_riferimento, rif, T.ukvi_riferimento_aiuto);
    const cDa = campo(T.ukvi_inviata_da, da, T.rtw_chi_aiuto), cRic = campo(T.ukvi_ricevuta, ricevuta);
    const cFile = campo(T.rtw_file, file, T.rtw_file_aiuto, 'largo');
    const cPerche = campo(T.ukvi_perche_no, perche, T.ukvi_perche_no_aiuto, 'largo');
    const cDet = el('label', { class: 'campo largo' }, T.ukvi_dettagli, det, aiutoDet);
    const pid = () => (!nuova ? v.persona_id || null : chi.value && !chi.value.startsWith('soc:') ? chi.value : null);
    // il motivo: per la società solo «società» o «altro»; per una persona tutti gli altri
    const motivi = () => {
      const prima = mot.value;
      metti(mot, (pid() ? MOTIVI_UKVI : ['societa', 'altro']).map(m => el('option', { value: m }, nomeMotivo(m))));
      if ([...mot.options].some(o => o.value === prima)) mot.value = prima;
    };
    // le ricevute già caricate (Visto e immigrazione) della persona
    const ricevute = async () => {
      const p = pid();
      [...ricevuta.options].filter(o => o.dataset.gia).forEach(o => o.remove());
      if (!p) return;
      try {
        const docs = await rpc('documenti_elenco', { pid: p });
        if (p !== pid()) return;
        docs.filter(d => d.persona_id === p && d.categoria === 'immigrazione' && !(v.documento && v.documento.id === d.id))
          .forEach(d => { const o = el('option', { value: d.id }, `${d.titolo} · ${data(d.caricato_il)}`); o.dataset.gia = '1'; ricevuta.append(o); });
      } catch (x) { /* resta la scelta di caricarla ora */ }
    };
    const aggiorna = () => {
      const m = nuova ? mot.value : v.motivo, st = esito.value;
      cChi.hidden = !nuova || !!pidFisso; cMot.hidden = !nuova;
      // la data del fatto si scrive solo per le comunicazioni a mano
      cEv.hidden = !(nuova || (v.id && !v.chiave));
      [cIl, cRif, cDa].forEach(c => { c.hidden = st !== 'inviata'; });
      cRic.hidden = st !== 'inviata' || !pid();
      cFile.hidden = cRic.hidden || ricevuta.value !== 'nuovo';
      cPerche.hidden = st !== 'non_dovuta';
      il.required = st === 'inviata'; perche.required = st === 'non_dovuta';
      aiutoDet.textContent = T['ukvi_cosa_' + m] || '';
    };
    chi.addEventListener('change', () => { motivi(); ricevute(); aggiorna(); });
    [mot, esito, ricevuta].forEach(x => x.addEventListener('change', aggiorna));
    motivi(); ricevute(); aggiorna();
    const msg = el('p', { class: 'msg', role: 'status' });
    const invia = el('button', { class: 'btn primary', type: 'submit' }, T.salva_btn);
    return el('form', { onsubmit: async e => {
      e.preventDefault();
      const st = esito.value, p = pid(), fl = file.files[0], carica = st === 'inviata' && p && ricevuta.value === 'nuovo';
      if (carica && !fl) { msg.textContent = T.ukvi_manca_file; msg.className = 'msg err'; return; }
      if (carica && fl.size > 10 * 1024 * 1024) { msg.textContent = T.file_troppo; msg.className = 'msg err'; return; }
      if (carica && !['application/pdf', 'image/jpeg', 'image/png'].includes(fl.type)) { msg.textContent = T.file_tipo; msg.className = 'msg err'; return; }
      const dati = { stato: st, dettagli: det.value.trim() || null };
      if (nuova) {
        if (p) dati.persona_id = p; else dati.societa = chi.value.slice(4);
        dati.motivo = mot.value; dati.evento_il = ev.value;
      } else if (!v.id) {
        dati.persona_id = v.persona_id; dati.chiave = v.chiave;
      } else if (!v.chiave) {
        dati.evento_il = ev.value;
      }
      if (st === 'inviata') Object.assign(dati, { inviata_il: il.value, riferimento: rif.value.trim() || null, inviata_da: da.value.trim() || null });
      if (st === 'non_dovuta') dati.perche_no = perche.value.trim();
      invia.disabled = true;
      msg.textContent = T.verifico; msg.className = 'msg';
      let doc = st === 'inviata' && p && ricevuta.value !== 'nuovo' ? ricevuta.value || null : null, percorso = null;
      try {
        if (carica) {
          const est = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png' }[fl.type];
          const caso = Array.from(crypto.getRandomValues(new Uint8Array(4)), b => b.toString(16).padStart(2, '0')).join('');
          percorso = `${p}/${il.value.slice(0, 7)}-immigrazione-${caso}.${est}`;
          const { error } = await sb.storage.from(C.BUCKET).upload(percorso, fl, { contentType: fl.type, upsert: false });
          if (error) throw error;
          doc = await rpc('registra_documento', { pid: p, categoria_doc: 'immigrazione',
            titolo_doc: T.ukvi_titolo_ricevuta(nomeMotivo(nuova ? mot.value : v.motivo), data(il.value)),
            percorso_file: percorso, mese_doc: null, visibile: false, presa_visione: false });
        }
        dati.documento_id = doc;
        await rpc('ukvi_registra', { dati, cid: v.id || null });
        avviso(T.salvato);
        opz.dopo();
      } catch (x) {
        // la ricevuta appena caricata non resta senza comunicazione
        if (percorso) {
          await sb.storage.from(C.BUCKET).remove([percorso]).catch(() => {});
          if (doc) await rpc('togli_documento', { doc }).catch(() => {});
        }
        msg.textContent = messaggioErrore(x); msg.className = 'msg err';
      } finally { invia.disabled = false; }
    } },
      el('h4', { style: 'margin-top:16px' }, nuova ? T.ukvi_nuova
        : `${nomeMotivo(v.motivo)}${v.persona ? ' · ' + v.persona : ''} · ${data(v.evento_il)}`),
      nuova ? el('p', { class: 'spiega' }, T.ukvi_nuova_spiega) : null,
      el('div', { class: 'modulo', style: 'margin-top:8px' },
        cChi, cMot, cEv, campo(T.ukvi_esito, esito), cIl, cRif, cDa, cRic, cFile, cPerche, cDet),
      el('div', { class: 'azioni-modulo' }, invia,
        el('button', { class: 'btn', type: 'button', onclick: opz.annulla }, T.annulla), msg));
  }

  // ----- licenza, persone chiave, conservazione e fascicolo per l'ispezione (migrazione 46, fase 3)
  // Le persone chiave sono quelle dello SMS; un cambio salvato con «da comunicare» finisce tra le comunicazioni da
  // fare (20 giorni lavorativi). I documenti si distruggono solo a mano, uno per uno, e ne resta traccia.
  const RUOLI_CHIAVE = ['authorising_officer', 'key_contact', 'level1', 'level2'];
  const nomeRuoloChiave = r => T['lic_r_' + r] || r;
  const testoAvvisoLic = a => {
    const t = T['lic_a_' + a.tipo];
    return typeof t === 'function' ? t(Object.assign({}, a, { data: a.data ? data(a.data) : null })) : t || a.tipo;
  };
  const periodoChiave = c => (c.al ? T.lic_dal_al(data(c.dal), data(c.al)) : T.lic_dal(data(c.dal)));
  const accessoSms = c => (['level1', 'level2'].includes(c.ruolo) ? data(c.ultimo_accesso_sms) || '–' : '');

  // x: una società di licenza_elenco; dip: i suoi dipendenti (per collegare una persona chiave all'applicativo)
  function cardLicenza(x, dip, dopo, conNome) {
    const l = x.licenza, o = x.oggi;
    const zona = el('div', {});
    const chiudi = () => metti(zona);
    const mostra = f => { metti(zona, f); zona.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); };
    const attuali = x.persone_chiave.filter(c => !c.al || c.al >= o);
    const passate = x.persone_chiave.filter(c => c.al && c.al < o);
    const intest = [T.lic_ruolo, T.persona, T.lic_periodo, T.lic_accesso_sms, ''];
    const righe = lista => lista.map(c => {
      const togli = conConferma(T.togli, T.ukvi_conferma_togli, async () => {
        try { await rpc('persona_chiave_togli', { kid: c.id }); avviso(T.salvato); dopo(); } catch (e) { errore(e); }
      }, 'neg');
      togli.title = T.lic_togli_title;
      return el('tr', {},
        el('td', {}, nomeRuoloChiave(c.ruolo)),
        el('td', {}, c.nome, c.email ? el('span', { class: 'sotto' }, c.email) : null),
        el('td', {}, periodoChiave(c)),
        el('td', {}, accessoSms(c)),
        el('td', { class: 'azioni' },
          el('button', { class: 'btn piccolo', type: 'button', onclick: () => mostra(moduloChiave(x, dip, c, dopo, chiudi)) },
            T.lic_modifica_persona), togli));
    });
    const datiLic = l ? [
      tabellaLettura([[T.lic_numero, l.numero], [T.lic_rating, T['lic_rating_' + l.rating]],
        [T.lic_piano, l.rating === 'B' ? data(l.piano_azione_al) : ''], [T.lic_rilasciata, data(l.rilasciata_il)],
        [T.lic_scade, data(l.scade_il)], [T.lic_percorsi, l.percorsi],
        [T.lic_cos, l.cos_anno_dal ? T.lic_cos_usati(x.cos_usati, l.cos_assegnati, data(l.cos_anno_dal)) : ''],
        [T.lic_note, l.note]]),
      el('p', { class: 'sotto' }, T.lic_aggiornata(data(l.aggiornato_il), l.aggiornato_da)),
      el('div', { class: 'azioni-modulo' },
        el('button', { class: 'btn', type: 'button', onclick: () => mostra(moduloLicenza(x, dopo, chiudi)) }, T.lic_modifica))]
      : moduloLicenza(x, dopo, null);
    return el('div', { class: 'card', id: 'card-licenza-' + x.societa },
      el('h2', {}, conNome ? `${T.lic_titolo} · ${x.nome}` : T.lic_titolo), el('p', { class: 'spiega' }, T.lic_spiega),
      x.avvisi.length ? [el('h4', {}, T.lic_avvisi), el('ul', { class: 'elenco-ruoli' }, x.avvisi.map(a => el('li', {},
        el('span', {}, testoAvvisoLic(a)),
        el('span', { class: 'stato ' + (LIVELLO_STATO[a.livello] || 'info') }, T['lic_livello_' + a.livello] || a.livello))))] : null,
      el('h4', { style: 'margin-top:16px' }, T.fas_licenza), datiLic,
      el('h4', { style: 'margin-top:16px' }, T.lic_persone),
      tabella(intest, righe(attuali), T.lic_nessuna_persona),
      el('div', { class: 'azioni-modulo' },
        el('button', { class: 'btn', type: 'button', onclick: () => mostra(moduloChiave(x, dip, {}, dopo, chiudi)) }, T.lic_aggiungi)),
      zona,
      passate.length ? el('details', {}, el('summary', {}, T.lic_passate_n(passate.length)), tabella(intest, righe(passate))) : null);
  }

  function moduloLicenza(x, dopo, annulla) {
    const l = x.licenza || {};
    const inp = (k, tipo, extra) => el('input', Object.assign({ type: tipo, value: l[k] == null ? '' : l[k] }, extra || {}));
    const numero = inp('numero', 'text', { maxlength: '24', autocapitalize: 'characters' });
    const rating = el('select', {}, ['A', 'B'].map(v => el('option', { value: v, selected: v === (l.rating || 'A') }, T['lic_rating_' + v])));
    const piano = inp('piano_azione_al', 'date'), ril = inp('rilasciata_il', 'date'), scade = inp('scade_il', 'date');
    const perc = inp('percorsi', 'text', { maxlength: '200' });
    const cosDal = inp('cos_anno_dal', 'date'), cosN = inp('cos_assegnati', 'number', { min: '0', step: '1' });
    const note = el('textarea', { maxlength: '1000' }); note.value = l.note || '';
    const cPiano = campo(T.lic_piano, piano);
    const aggiorna = () => { cPiano.hidden = rating.value !== 'B'; };
    rating.addEventListener('change', aggiorna);
    aggiorna();
    const msg = el('p', { class: 'msg', role: 'status' });
    const invia = el('button', { class: 'btn primary', type: 'submit' }, T.lic_salva);
    const v = c => (c.value === '' ? null : c.value);
    return el('form', { onsubmit: async e => {
      e.preventDefault();
      invia.disabled = true;
      try {
        await rpc('licenza_salva', { soc: x.societa, dati: { numero: v(numero), rating: rating.value,
          piano_azione_al: rating.value === 'B' ? v(piano) : null, rilasciata_il: v(ril), scade_il: v(scade),
          percorsi: perc.value.trim() || null, cos_anno_dal: v(cosDal), cos_assegnati: v(cosN), note: note.value.trim() || null } });
        avviso(T.salvato);
        dopo();
      } catch (er) { msg.textContent = messaggioErrore(er); msg.className = 'msg err'; }
      finally { invia.disabled = false; }
    } },
      x.licenza ? el('h4', { style: 'margin-top:16px' }, T.lic_modifica) : null,
      el('div', { class: 'modulo', style: 'margin-top:8px' },
        campo(T.lic_numero, numero, T.lic_numero_aiuto), campo(T.lic_rating, rating), cPiano,
        campo(T.lic_rilasciata, ril), campo(T.lic_scade, scade, T.lic_scade_aiuto),
        campo(T.lic_percorsi, perc, T.lic_percorsi_aiuto, 'largo'),
        campo(T.lic_cos_dal, cosDal, T.lic_cos_dal_aiuto), campo(T.lic_cos_assegnati, cosN),
        el('label', { class: 'campo largo' }, T.lic_note, note)),
      el('div', { class: 'azioni-modulo' }, invia,
        annulla ? el('button', { class: 'btn', type: 'button', onclick: annulla }, T.annulla) : null, msg));
  }

  // nuova persona chiave (c = {}) o modifica di una registrata; il ruolo non cambia (si chiude e se ne aggiunge una)
  function moduloChiave(x, dip, c, dopo, annulla) {
    const nuova = !c.id, o = x.oggi;
    const ruolo = el('select', {}, RUOLI_CHIAVE.filter(r => r !== 'level2').map(r => el('option', { value: r }, nomeRuoloChiave(r))));
    const collega = el('select', {}, el('option', { value: '' }, T.lic_collega_nessuno),
      dip.map(p => el('option', { value: p.id, selected: p.id === c.persona_id }, `${p.cognome} ${p.nome}`)));
    const nome = el('input', { type: 'text', value: c.persona_id ? '' : c.nome || '', maxlength: '120' });
    const email = el('input', { type: 'email', value: c.email || '', maxlength: '200' });
    const dal = el('input', { type: 'date', value: c.dal || o, required: true });
    const al = el('input', { type: 'date', value: c.al || '' });
    const acc = el('input', { type: 'date', value: c.ultimo_accesso_sms || '', max: o });
    const note = el('input', { type: 'text', value: c.note || '', maxlength: '500' });
    const comunica = el('input', { type: 'checkbox', checked: true });
    const cNome = campo(T.lic_nome, nome, T.lic_nome_aiuto), cAl = campo(T.lic_al_campo, al, T.lic_al_aiuto);
    const cAcc = campo(T.lic_accesso_sms, acc, T.lic_accesso_aiuto);
    const testoCom = el('span', {});
    const cCom = el('label', { class: 'campo largo' }, el('span', {}, comunica, ' ', testoCom),
      nuova ? el('span', { class: 'aiuto' }, T.lic_comunica_aiuto) : null);
    const sostituisce = el('p', { class: 'spiega' });
    const aggiorna = () => {
      const r = nuova ? ruolo.value : c.ruolo;
      cAcc.hidden = !['level1', 'level2'].includes(r);
      cNome.hidden = !!collega.value;
      nome.required = !collega.value;
      cAl.hidden = nuova;
      // un nuovo AO o Key Contact chiude quello in carica il giorno prima
      const vecchio = nuova && ['authorising_officer', 'key_contact'].includes(r) && x.persone_chiave.find(k => k.ruolo === r && !k.al);
      sostituisce.textContent = vecchio ? T.lic_sostituisce(vecchio.nome) : '';
      sostituisce.hidden = !vecchio;
      // modificando, si comunica solo l'uscita dal ruolo (la data «Fino al» messa ora)
      testoCom.textContent = nuova ? T.lic_comunica : T.lic_comunica_fine;
      cCom.hidden = !nuova && !(al.value && !c.al);
    };
    [ruolo, collega, al].forEach(k => k.addEventListener('change', aggiorna));
    al.addEventListener('input', aggiorna);
    aggiorna();
    const msg = el('p', { class: 'msg', role: 'status' });
    const invia = el('button', { class: 'btn primary', type: 'submit' }, T.salva_btn);
    return el('form', { onsubmit: async e => {
      e.preventDefault();
      const dati = { persona_id: collega.value || null, nome: collega.value ? '' : nome.value.trim(), email: email.value.trim() || null,
        dal: dal.value, al: nuova ? null : al.value || null, ultimo_accesso_sms: cAcc.hidden ? null : acc.value || null,
        note: note.value.trim() || null };
      if (nuova) Object.assign(dati, { societa: x.societa, ruolo: ruolo.value });
      invia.disabled = true;
      try {
        const r = await rpc('persona_chiave_salva', { dati, kid: c.id || null, comunica: !cCom.hidden && comunica.checked });
        avviso(r && r.comunicazioni ? T.lic_salvata_com : T.salvato);
        dopo();
      } catch (er) { msg.textContent = messaggioErrore(er); msg.className = 'msg err'; }
      finally { invia.disabled = false; }
    } },
      el('h4', { style: 'margin-top:16px' }, nuova ? T.lic_aggiungi : `${nomeRuoloChiave(c.ruolo)} · ${c.nome}`),
      el('div', { class: 'modulo', style: 'margin-top:8px' },
        nuova ? campo(T.lic_ruolo, ruolo, T.lic_level2_spiega) : null, campo(T.lic_collega, collega), cNome,
        campo(T.lic_email, email), campo(T.lic_dal_campo, dal), cAl, cAcc, campo(T.lic_note, note, null, 'largo'), cCom),
      sostituisce,
      el('div', { class: 'azioni-modulo' }, invia, el('button', { class: 'btn', type: 'button', onclick: annulla }, T.annulla), msg));
  }

  // i documenti con una data di conservazione: quelli oltre la data si possono distruggere (con conferma)
  function cardConservazione(cons, dopo) {
    const scaduti = cons.documenti.filter(d => d.scaduto), altri = cons.documenti.filter(d => !d.scaduto);
    const apri = (pid, testo) => el('button', { class: 'btn link', type: 'button', onclick: () => apriLavoratore(pid) }, testo);
    const regola = d => T['cons_regola_' + d.regola] || d.regola;
    const categoria = c => T['cat_' + c] || c;
    const intest = [T.persona, T.titolo_doc, T.cons_fino, ''];
    const riga = (d, distruggi) => el('tr', {},
      el('td', {}, apri(d.persona_id, d.persona)),
      el('td', {}, d.titolo, el('span', { class: 'sotto' }, [categoria(d.categoria), data(d.caricato_il)].filter(Boolean).join(' · '))),
      el('td', {}, data(d.fino_al), el('span', { class: 'sotto' }, regola(d))),
      el('td', { class: 'azioni' },
        el('button', { class: 'btn piccolo', type: 'button', onclick: () => apriDocumento(d) }, T.apri),
        distruggi ? conConferma(T.cons_distruggi, T.cons_conferma, async () => {
          try {
            const perc = await rpc('documento_distruggi', { did: d.id });
            // il documento non c'è più: si toglie anche il file (se non riesce resta un file orfano, che si toglie dopo)
            if (perc) await sb.storage.from(C.BUCKET).remove([perc]).catch(() => {});
            avviso(T.cons_distrutto);
            dopo();
          } catch (e) { errore(e); }
        }, 'neg') : null));
    const righeDistrutti = cons.distrutti.map(t => el('tr', {},
      el('td', {}, data(t.distrutto_il)),
      el('td', {}, t.persona),
      el('td', {}, t.titolo, el('span', { class: 'sotto' }, categoria(t.categoria))),
      el('td', {}, data(t.fino_al), el('span', { class: 'sotto' }, regola(t))),
      el('td', {}, t.da_nome || '–')));
    return el('div', { class: 'card' },
      el('h2', {}, T.cons_titolo), el('p', { class: 'spiega' }, T.cons_spiega),
      el('h4', {}, T.cons_da_distruggere),
      tabella(intest, scaduti.map(d => riga(d, true)), T.cons_niente),
      altri.length ? el('details', {}, el('summary', {}, T.cons_altri_n(altri.length)), tabella(intest, altri.map(d => riga(d, false)))) : null,
      righeDistrutti.length ? el('details', {}, el('summary', {}, T.cons_distrutti_n(righeDistrutti.length)),
        tabella([T.cons_il, T.persona, T.titolo_doc, T.cons_fino, T.cons_da], righeDistrutti)) : null);
  }

  // il fascicolo per l'ispezione: un foglio A4 con licenza, persone chiave e l'elenco dei lavoratori sponsorizzati,
  // poi una pagina per ogni lavoratore con i dati, i controlli, i recapiti, la lista dell'Appendix D, le comunicazioni
  // fatte e i documenti tenuti. Solo fatti: le cose da sistemare restano nella pagina.
  async function stampaFascicolo() {
    const w = window.open('', '_blank');
    if (!w) return;
    w.document.write(`<p style="font:14px -apple-system,Helvetica,sans-serif;color:#626a76;padding:24px">${escH(T.fas_carico)}</p>`);
    let lic, persone;
    try {
      const [l, elenco] = await Promise.all([rpc('licenza_elenco'), rpc('sponsor_elenco')]);
      const schede = await Promise.all(elenco.map(p => Promise.all([rpc('sponsor_scheda', { pid: p.id }), rpc('documenti_elenco', { pid: p.id })])));
      lic = l;
      persone = schede.filter(([s]) => s.sponsorizzazioni.length).map(([s, docs]) => ({ s, docs: docs.filter(d => d.persona_id === s.persona.id) }));
    } catch (e) { w.close(); errore(e); return; }
    if (w.closed) return;
    w.document.open();
    const tab = (intest, righe) => (righe.length ? `<table><thead><tr>${intest.map(h => `<th>${escH(h)}</th>`).join('')}</tr></thead>
      <tbody>${righe.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>` : '<p class="nessuno">–</p>');
    const due = (a, b) => `${escH(a)}${b ? `<span class="pic">${escH(b)}</span>` : ''}`;
    const corrente = s => s.sponsorizzazioni.find(z => !z.terminata_il) || s.sponsorizzazioni[0];
    const nomeP = s => `${s.persona.nome} ${s.persona.cognome}`;
    let html = '';
    lic.forEach((x, k) => {
      const l = x.licenza || {};
      const suoi = persone.filter(p => p.s.persona.societa === x.societa);
      html += (k ? '<div style="break-before:page;page-break-before:always"></div>' : '')
        + testaFoglio({ tipo: T.fas_tipo, titolo: T.fas_titolo, sotto: T.fas_sotto(data(x.oggi)), soc: x.societa })
        + `<h2>${escH(T.fas_licenza)}</h2>` + infoFoglio([[T.lic_numero, l.numero], [T.lic_rating, l.rating ? T['lic_rating_' + l.rating] : ''],
          [T.lic_piano, l.rating === 'B' ? data(l.piano_azione_al) : ''], [T.lic_rilasciata, data(l.rilasciata_il)],
          [T.lic_scade, data(l.scade_il)], [T.lic_percorsi, l.percorsi],
          [T.lic_cos, l.cos_anno_dal ? T.lic_cos_usati(x.cos_usati, l.cos_assegnati, data(l.cos_anno_dal)) : '']])
        + `<h2>${escH(T.lic_persone)}</h2>` + tab([T.lic_ruolo, T.persona, T.lic_periodo, T.lic_accesso_sms],
          x.persone_chiave.map(c => [escH(nomeRuoloChiave(c.ruolo)), due(c.nome, c.email), escH(periodoChiave(c)), escH(accessoSms(c))]))
        + `<h2>${escH(T.fas_lavoratori)}</h2>` + (suoi.length ? tab([' ', T.persona, T.sp_sponsorizzazione, T.sp_permesso_al, T.sp_ultimo_controllo],
          suoi.map(({ s }, i) => { const z = corrente(s), c = s.controlli[0];
            return [`<span class="rif">W${i + 1}</span>`, due(nomeP(s), s.persona.data_cessazione ? T.sp_cessato(data(s.persona.data_cessazione)) : null),
              due(T['visto_' + z.tipo_visto] || z.tipo_visto, `CoS ${z.cos_numero}`), escH(data(z.permesso_al) || '–'),
              c ? due(data(c.eseguito_il), T['rtw_esito_' + c.esito]) : '–']; }))
          : `<p class="nessuno">${escH(T.fas_nessun_lavoratore)}</p>`);
    });
    scriviFoglio(w, T.fas_titolo, T.fas_piede, html);
    const box = w.document.getElementById('ricevute');
    let n = 0;
    for (const x of lic) {
      for (const { s, docs } of persone.filter(p => p.s.persona.societa === x.societa)) {
        n++;
        const i = s.identita || {}, k = s.contatori;
        const cedolini = docs.filter(d => d.categoria === 'cedolino').map(d => d.mese || d.caricato_il).sort();
        const altriDoc = docs.filter(d => d.categoria !== 'cedolino' && (CAT_SPONSOR.includes(d.categoria) || d.categoria === 'contratto'));
        let h = `<div class="barra"><div><b>W${n}</b>${escH(nomeP(s))}</div><span class="pic">${escH(T.fas_lavoratore)}</span></div>`
          + infoFoglio([[T.fas_assunto, data(s.persona.data_assunzione)], [T.fas_cessato, data(s.persona.data_cessazione)],
            [T.numero_ni, s.persona.numero_ni], [T.sp_nazionalita, i.nazionalita], [T.sp_pass_numero, i.passaporto_numero],
            [T.sp_pass_paese, i.passaporto_paese], [T.sp_pass_scadenza, data(i.passaporto_scadenza)]]);
        for (const z of s.sponsorizzazioni) {
          h += `<h2>${escH(T.sp_sez_cos)} · CoS ${escH(z.cos_numero)}</h2>`
            + infoFoglio(CAMPI_SP.map(([c, t]) => [T[t], valoreSp(c, z[c]) === '–' ? '' : valoreSp(c, z[c])]));
        }
        h += `<h2>${escH(T.sp_sez_rtw)}</h2>` + tab([T.rtw_data, T.rtw_tipo, T.rtw_esito, T.rtw_chi, T.rtw_prova],
          s.controlli.map(c => [escH(data(c.eseguito_il)), due(T['rtw_tipo_' + c.tipo] || c.tipo, c.verifica_foto ? `${T.rtw_foto}: ${T['rtw_foto_' + c.verifica_foto]}` : null),
            due(T['rtw_esito_' + c.esito], c.valido_al ? T.sp_fino_al(data(c.valido_al)) : null), due(c.eseguito_da || '–', c.note),
            escH(c.documento ? c.documento.titolo : T.rtw_senza_prova)]))
          + `<h2>${escH(T.sp_sez_recapiti)}</h2>` + tab([T.rec_dal, T.rec_indirizzo, T.rec_contatti],
            s.recapiti.map(r => [escH(data(r.valido_dal)), escH([r.indirizzo, [r.cap, r.citta].filter(Boolean).join(' '), r.paese].filter(Boolean).join(', ')),
              due(r.email_personale || '–', r.telefono)]))
          + `<h2>${escH(T.sp_sez_documenti)}</h2>` + tab([T.titolo_doc, ' '], s.checklist.filter(v => v.serve)
            .map(v => [escH(nomeVoce(v.voce)), escH(v.presente ? T.sp_c_si : T.sp_c_no)]));
        if (k) {
          h += `<h2>${escH(T.fas_assenze)}</h2>` + infoFoglio([[T.ukvi_c_retribuite(k.anno), `${num(k.non_retribuite)} / ${k.soglia}`],
            [T.ukvi_c_fila, `${k.di_fila_ora} (${T.ukvi_c_fila_max(k.di_fila_max)})`]]);
        }
        if (s.comunicazioni) {
          h += `<h2>${escH(T.ukvi_titolo)}</h2>` + tab([T.sp_cosa, T.ukvi_fatto_il, T.ukvi_esito],
            s.comunicazioni.registro.map(c => [due(nomeMotivo(c.motivo), c.dettagli), due(data(c.evento_il), T.ukvi_entro(data(c.scade_il))),
              c.stato === 'inviata' ? due(T.ukvi_inviata_il(data(c.inviata_il)), [c.riferimento, c.inviata_da].filter(Boolean).join(' · '))
                : due(T.ukvi_non_dovuta, c.perche_no)]));
        }
        h += `<h2>${escH(T.fas_documenti)}</h2>` + tab([T.titolo_doc, T.categoria, T.fas_caricato],
          altriDoc.map(d => [escH(d.titolo), escH(T['cat_' + d.categoria] || d.categoria), escH(data(d.caricato_il))])
            .concat(cedolini.length ? [[escH(`${T.voce_cedolino} (${cedolini.length})`), escH(T.cat_cedolino),
              escH(cedolini.length > 1 ? `${data(cedolini[0])} – ${data(cedolini[cedolini.length - 1])}` : data(cedolini[0]))]] : []))
          + `<p class="spiega">${escH(T.fas_doc_nota)}</p>`;
        const sez = w.document.createElement('section');
        sez.className = 'allegato';
        sez.innerHTML = h;
        box.append(sez);
      }
    }
    // il logo si carica dal sito: si aspetta un momento prima della stampa
    const logo = w.document.querySelector('.marchio img');
    if (logo && !logo.complete) await Promise.race([new Promise(ok => { logo.onload = logo.onerror = ok; }), new Promise(r => setTimeout(r, 5000))]);
    await new Promise(r => setTimeout(r, 300));
    if (!w.closed) w.print();
  }

  // ----- I miei dati (dipendenti della società sponsor): recapiti da aggiornare, il resto in sola lettura
  async function vistaMieiDati(main) {
    const s = await rpc('sponsor_scheda', { pid: profilo.persona.id });
    const z = s.sponsorizzazioni.find(x => !x.terminata_il);
    const c = s.controlli[0];
    const i = s.identita || {};
    metti(main,
      el('div', { class: 'sezione-testa' }, el('div', {}, el('h1', {}, T.sez_miei_dati), el('p', { class: 'spiega' }, T.md_spiega))),
      boxRecapiti(s, () => mostraSezione(), true),
      el('div', { class: 'card' }, el('h3', {}, T.md_visto),
        z ? tabellaLettura([[T.sp_tipo_visto, valoreSp('tipo_visto', z.tipo_visto)], [T.sp_cos_numero, z.cos_numero],
          [T.sp_mansione, z.mansione], [T.sp_stipendio, valoreSp('stipendio_annuo', z.stipendio_annuo)],
          [T.sp_ore, z.ore_settimana != null ? num(z.ore_settimana) : null], [T.sp_sede, z.sede],
          [T.sp_permesso_dal, valoreSp('permesso_dal', z.permesso_dal)], [T.sp_permesso_al, valoreSp('permesso_al', z.permesso_al)],
          [T.sp_pass_scadenza, valoreSp('passaporto_scadenza', i.passaporto_scadenza)]])
          : el('p', { class: 'vuoto' }, T.md_non_sponsorizzato),
        el('h4', { style: 'margin-top:16px' }, T.md_ultimo_controllo),
        c ? tabellaLettura([[T.rtw_data, data(c.eseguito_il)], [T.rtw_tipo, T['rtw_tipo_' + c.tipo]],
          [T.rtw_esito, T['rtw_esito_' + c.esito]], [T.rtw_valido_al, data(c.valido_al)]])
          : el('p', { class: 'vuoto' }, T.rtw_nessuno),
        el('p', { class: 'spiega' }, T.md_correzioni)));
  }

  // ----- la guida agli obblighi dello sponsor (testi in guida_sponsor.js)
  function vistaObblighi(main) {
    const g = (window.GUIDA_SPONSOR || {})[L] || (window.GUIDA_SPONSOR || {}).it;
    if (!g) { metti(main, el('p', { class: 'msg err' }, T.carica_errore)); return; }
    metti(main,
      el('div', { class: 'sezione-testa' }, el('h1', {}, T.sez_sponsor)),
      el('div', { class: 'card guida' }, el('h2', {}, g.titolo), g.intro.map(p => el('p', {}, p))),
      g.sezioni.map(x => el('div', { class: 'card guida' },
        el('h2', {}, x.t),
        (x.p || []).map(p => el('p', {}, p)),
        x.l ? el('ul', {}, x.l.map(v => el('li', {}, v))) : null,
        x.app ? el('p', { class: 'guida-app' }, el('strong', {}, T.ob_app + ' '), x.app) : null,
        x.f ? el('p', { class: 'sotto' }, T.ob_rif + ' ' + x.f) : null)),
      el('div', { class: 'card guida' }, el('h2', {}, g.fonti_t), el('ul', {}, g.fonti.map(v => el('li', {}, v)))));
  }

  // ----- buste paga del mese da un solo PDF (migrazione 29, chiesto da Franco il 5/12/2026; Eduversal Ltd
  // dal 7/12/2026, migrazione 45: due buste per pagina, abbinate dal National Insurance number, ognuna
  // ridisegnata come immagine con la sola sua metà della pagina, vedi cedolini.js)
  // Il consulente del lavoro della SRL manda ogni mese un PDF con tutte le buste (più riepiloghi e F24).
  // Qui si sceglie il file: la pagina trova la busta di ogni dipendente (cedolini.js, dal codice fiscale),
  // mostra cosa ha trovato e, alla conferma, carica ogni busta nella scheda del dipendente (solo le sue
  // pagine, divise con pdf-lib) con i saldi di ferie e permessi. Il PDF intero non si carica.
  const PDFLIB = 'vendor/pdf-lib-1.17.1/pdf-lib.min.js';
  let pdfLibPronto = null;
  function caricaPdfLib() {
    if (!pdfLibPronto) {
      pdfLibPronto = new Promise((ok, ko) => {
        if (window.PDFLib) { ok(window.PDFLib); return; }
        const s = document.createElement('script');
        s.src = PDFLIB;
        s.onload = () => (window.PDFLib ? ok(window.PDFLib) : ko(new Error('pdflib')));
        s.onerror = () => ko(new Error('pdflib'));
        document.head.append(s);
      });
      pdfLibPronto.catch(() => { pdfLibPronto = null; });
    }
    return pdfLibPronto;
  }
  // i titoli delle buste sono sempre in italiano (la SRL), qualunque sia la lingua della pagina:
  // così la stessa busta caricata due volte si riconosce
  // (le buste inglesi sempre in inglese)
  const titoloBusta = (mese, aggiuntiva, formato) => formato === 'uk'
    ? `Payslip ${new Date(mese + '-01T00:00:00').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}`
    : aggiuntiva
      ? `Cedolino ${aggiuntiva} ${mese.slice(0, 4)}`
      : `Cedolino ${new Date(mese + '-01T00:00:00').toLocaleDateString('it-IT', { month: 'long', year: 'numeric' })}`;
  const sterline = v => (v == null ? '–'
    : '£ ' + new Intl.NumberFormat(loc(), { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v));

  function moduloBuste(persone, docs, dopo, soc) {
    const socs = societaPer('ufficio_personale', 'consulente').filter(s => s.buste_paga === 'lettura' && (!soc || s.id === soc));
    if (!socs.length) return null;
    const dip = persone.filter(p => p.dipendente && socs.some(s => s.id === p.societa)
      && (p.gestisci || (consulente() && ha('consulente', p.societa))));
    if (!dip.length) return null;
    const perCf = new Map(dip.filter(p => p.codice_fiscale).map(p => [p.codice_fiscale.toUpperCase(), p]));
    const perNi = new Map(dip.filter(p => p.numero_ni).map(p => [p.numero_ni.toUpperCase(), p]));
    const file = el('input', { type: 'file', accept: 'application/pdf' });
    const msg = el('p', { class: 'msg', role: 'status' });
    const esito = el('div', {});
    let lettura = null;   // { byte, nome, buste: [...] }

    const saldoTesto = (s, u) => !s ? '–' : (s.quadra ? `${num(s.saldo)} ${u}` : T.bu_non_torna);
    function mostra() {
      if (!lettura) { metti(esito); return; }
      const { buste } = lettura;
      if (!buste.length) { metti(esito, el('p', { class: 'msg err' }, T.bu_nessuna)); return; }
      const uk = buste.some(b => b.formato === 'uk');
      const righe = buste.map(b => {
        const sel = el('select', { 'aria-label': T.persona, onchange: () => { b.pid = sel.value || null; aggiorna(); } },
          el('option', { value: '' }, T.bu_scegli),
          // le buste inglesi solo ai dipendenti della società inglese, le altre a quelli delle altre
          dip.filter(p => (p.societa === 'UK') === (b.formato === 'uk'))
            .map(p => el('option', { value: p.id, selected: p.id === b.pid }, `${p.cognome} ${p.nome}`)));
        const prendi = el('input', { type: 'checkbox', checked: b.prendi, 'aria-label': T.bu_carica_questa,
          onchange: () => { b.prendi = prendi.checked; aggiorna(); } });
        const sost = el('input', { type: 'checkbox', checked: b.sostituisci, onchange: () => { b.sostituisci = sost.checked; aggiorna(); } });
        b.nodoStato = el('td', {});
        b.aggiornaRiga = () => {
          const g = b.pid && dip.find(p => p.id === b.pid);
          b.esiste = !!g && docs.some(d => d.persona_id === b.pid && d.categoria === 'cedolino'
            && (d.mese || '').slice(0, 7) === b.mese && (d.titolo || '').trim().toLowerCase() === b.titolo.toLowerCase());
          prendi.disabled = !b.pid || b.fatto;
          if (!b.pid) prendi.checked = b.prendi = false;
          metti(b.nodoStato,
            b.fatto ? el('span', { class: 'stato approvata' }, T.bu_fatto)
              : b.errore ? el('span', { class: 'msg err' }, b.errore)
                : !b.pid ? el('span', { class: 'sotto' }, b.cf ? T.bu_non_trovato(b.nome || b.cf)
                  : b.ni ? T.bu_non_trovato_ni(b.ni) : T.bu_scegli)
                  : b.esiste ? el('label', { class: 'spunta' }, sost, T.bu_sostituisci) : el('span', { class: 'sotto' }, T.bu_nuova));
        };
        return el('tr', {},
          el('td', {}, prendi),
          el('td', {}, b.zona ? T.bu_zona(b.zona.pagina + 1, b.zona.n) : T.bu_pagine(b.pagine.map(i => i + 1).join(', '))),
          el('td', {}, sel, b.nome ? el('div', { class: 'sotto' },
            T.bu_nel_pdf([b.titolo_persona, b.nome].filter(Boolean).join(' '))) : null),
          el('td', {}, b.titolo, b.incerto ? el('div', { class: 'msg err' }, T.bu_mese_incerto) : null),
          ...(uk ? [el('td', { class: 'num', style: 'white-space:nowrap' }, sterline(b.lordo)),
            el('td', { class: 'num', style: 'white-space:nowrap' }, sterline(b.netto))]
            : [el('td', { class: 'num', style: 'white-space:nowrap' }, saldoTesto(b.ferie, T.bu_gg)),
              el('td', { class: 'num', style: 'white-space:nowrap' }, saldoTesto(b.rol, T.bu_ore))]),
          b.nodoStato);
      });
      const quante = () => buste.filter(b => b.prendi && b.pid && !b.fatto && (!b.esiste || b.sostituisci)).length;
      const vai = el('button', { class: 'btn primary', type: 'button', onclick: () => carica() }, '');
      const via = el('button', { class: 'btn', type: 'button', onclick: () => { lettura = null; file.value = ''; metti(msg); mostra(); } }, T.annulla);
      const esitoMsg = el('p', { class: 'msg', role: 'status' });
      const azioni = el('div', { class: 'azioni-modulo' }, vai, via, esitoMsg);
      function aggiorna() {
        buste.forEach(b => b.aggiornaRiga());
        const n = quante();
        vai.textContent = T.bu_carica(n);
        vai.disabled = n === 0;
      }
      async function carica() {
        vai.disabled = true; via.disabled = true;
        lavori++;
        let disegno = null;   // pdf.js, per ridisegnare le buste UK (mezza pagina ciascuna)
        try {
          const PDFLib = await caricaPdfLib();
          const sorgente = await PDFLib.PDFDocument.load(lettura.byte.slice());
          const da = buste.filter(b => b.prendi && b.pid && !b.fatto && (!b.esiste || b.sostituisci));
          if (da.some(b => b.zona)) {
            const pdfjs = await caricaPdfjs();
            disegno = pdfjs.getDocument({ data: lettura.byte.slice(), wasmUrl: new URL(PDFJS + 'wasm/', location.href).href,
              enableXfa: false, isEvalSupported: false });
          }
          const docJs = disegno ? await disegno.promise : null;
          let fatte = 0;
          for (const b of da) {
            esitoMsg.textContent = T.bu_in_corso(fatte + 1, da.length); esitoMsg.className = 'msg';
            const caso = Array.from(crypto.getRandomValues(new Uint8Array(4)), x => x.toString(16).padStart(2, '0')).join('');
            const percorso = `${b.pid}/${b.mese}-cedolino-${caso}.pdf`;
            let caricato = false;
            try {
              const byte = b.zona ? await Cedolini.ritaglia(PDFLib, docJs, b.zona) : await Cedolini.dividi(PDFLib, sorgente, b.pagine);
              const { error } = await sb.storage.from(C.BUCKET).upload(percorso, new Blob([byte], { type: 'application/pdf' }),
                { contentType: 'application/pdf', upsert: false });
              if (error) throw error;
              caricato = true;
              const saldi = {};
              if (b.ferie && b.ferie.quadra) saldi.ferie = b.ferie;
              if (b.rol && b.rol.quadra) saldi.rol = b.rol;
              const r = await rpc('cedolino_registra', { pid: b.pid, mese_busta: b.mese + '-01', percorso_file: percorso,
                titolo_doc: b.titolo, saldi_letti: saldi, sostituisci: !!b.sostituisci });
              // i file della busta sostituita (li toglie chi può; per gli altri restano senza documento, illeggibili)
              if (r && r.vecchi && r.vecchi.length) await sb.storage.from(C.BUCKET).remove(r.vecchi).catch(() => {});
              b.fatto = true; b.errore = null; fatte++;
              // se poi si sceglie un altro PDF senza ridisegnare la pagina, questa busta risulta già caricata
              docs.push({ persona_id: b.pid, categoria: 'cedolino', mese: b.mese + '-01', titolo: b.titolo });
            } catch (x) {
              if (caricato) await sb.storage.from(C.BUCKET).remove([percorso]).catch(() => {});
              b.errore = messaggioErrore(x);
            }
            b.aggiornaRiga();
          }
          const ko = da.length - fatte;
          esitoMsg.textContent = ko ? T.bu_esito_ko(fatte, ko) : T.bu_esito(fatte);
          esitoMsg.className = 'msg ' + (ko ? 'err' : 'ok');
          if (fatte) avviso(T.bu_esito(fatte));
        } catch (x) {
          esitoMsg.textContent = messaggioErrore(x); esitoMsg.className = 'msg err';
        } finally {
          if (disegno) disegno.destroy();
          lavori--;
          via.disabled = false;
          aggiorna();
          // dopo un caricamento «Annulla» non ha più senso: «Fine» chiude e ridisegna la pagina con le buste
          // nuove nell'elenco (le altre righe si possono ancora caricare prima)
          if (buste.some(b => b.fatto) && via.isConnected) {
            via.replaceWith(el('button', { class: 'btn' + (quante() ? '' : ' primary'), type: 'button',
              onclick: () => { lettura = null; file.value = ''; metti(msg); dopo(); } }, T.bu_fine));
          }
        }
      }
      metti(esito,
        tabella(['', uk ? T.bu_col_dove : T.bu_col_pagine, T.persona, T.titolo_doc,
          ...(uk ? [{ c: 'num', t: T.bu_col_lordo }, { c: 'num', t: T.bu_col_netto }]
            : [{ c: 'num', t: T.bu_col_ferie }, { c: 'num', t: T.bu_col_rol }]), T.bu_col_stato], righe),
        el('p', { class: 'spiega' }, uk ? T.bu_spiega_uk : T.bu_spiega_saldi),
        azioni);
      aggiorna();
    }

    file.addEventListener('change', async () => {
      const fl = file.files[0];
      lettura = null; mostra();
      if (!fl) return;
      if (!(fl.type === 'application/pdf' || /\.pdf$/i.test(fl.name))) { msg.textContent = T.bu_solo_pdf; msg.className = 'msg err'; return; }
      if (fl.size > 30 * 1024 * 1024) { msg.textContent = T.bu_troppo; msg.className = 'msg err'; return; }
      msg.textContent = T.bu_leggo; msg.className = 'msg';
      try {
        const byte = new Uint8Array(await fl.arrayBuffer());
        const pdfjs = await caricaPdfjs();
        // pdf.js si prende il buffer che riceve: gli si passa una copia, l'originale serve per dividere
        const caricamento = pdfjs.getDocument({ data: byte.slice(), wasmUrl: new URL(PDFJS + 'wasm/', location.href).href,
          enableXfa: false, isEvalSupported: false });
        let pagine;
        try { pagine = await Cedolini.testo(await caricamento.promise); } finally { caricamento.destroy(); }
        const meseFile = Cedolini.meseDaNome(fl.name);
        const buste = Cedolini.buste(pagine).map(b => {
          const p = b.cf ? perCf.get(b.cf) : b.ni ? perNi.get(b.ni) : null;
          const mese = b.mese || meseFile || oggi().slice(0, 7);
          // il mese non letto sulla busta è un'ipotesi (nome del file): si avvisa, la busta non è già spuntata
          // e i saldi non si salvano, perché non si sa a che data valgono
          const incerto = !b.mese;
          return { ...b, mese, incerto, ferie: incerto ? null : b.ferie, rol: incerto ? null : b.rol,
            pid: p ? p.id : null, prendi: !!p && !incerto, sostituisci: false,
            titolo: titoloBusta(mese, b.aggiuntiva, b.formato) };
        });
        lettura = { byte, nome: fl.name, buste };
        msg.textContent = T.bu_trovate(buste.length, buste.filter(b => b.pid).length); msg.className = 'msg';
        caricaPdfLib().catch(() => {});
      } catch (x) {
        msg.textContent = T.bu_non_leggo; msg.className = 'msg err';
      }
      mostra();
    });

    return el('div', {},
      el('h3', { style: 'margin-top:0' }, T.bu_titolo),
      el('p', { class: 'spiega' }, T.bu_spiega(socs.map(s => s.nome).join(', '))),
      el('div', { class: 'modulo' }, campo(T.bu_file, file, null, 'largo')),
      msg, esito);
  }

  // filtri della pagina Documenti: azienda, persona, anno e mese (restano finché la pagina è aperta)
  const filtriArchivio = { societa: '', persona: '', anno: '', mese: '' };
  // il periodo di un documento nelle tabelle: il mese, ma per la mensilità aggiuntiva «Tredicesima 2026» (sta in
  // dicembre solo per l'ordine e i filtri: segnalato da Franco il 23/12/2026)
  function periodoDoc(d) {
    if (!d.mese) return data(d.caricato_il);
    const agg = d.categoria === 'cedolino' && /tredicesima|quattordicesima/i.exec(d.titolo || '');
    return agg ? `${T['mens_' + agg[0].toLowerCase()]} ${d.mese.slice(0, 4)}`
      : new Date(d.mese + 'T00:00:00').toLocaleDateString(loc(), { month: 'long', year: 'numeric' });
  }
  const nomeMese = i => new Date(2026, i, 1).toLocaleDateString(loc(), { month: 'long' });
  function selectFiltro(etichetta, tutti, valore, opzioni, cambia) {
    return el('select', { class: 'filtro', 'aria-label': etichetta, onchange: e => cambia(e.target.value) },
      el('option', { value: '' }, tutti),
      opzioni.map(([v, t]) => el('option', { value: v, selected: v === valore }, t)));
  }
  async function vistaArchivio(main) {
    const [docs, persone] = await Promise.all([rpc('documenti_elenco', { pid: null }), rpc('persone_elenco')]);
    elencoPersone = persone;
    // dipendenti e collaboratori esterni; dei collaboratori i documenti li vede solo chi gestisce la scheda
    // (il consulente del lavoro no, migrazione 09)
    const conDocumenti = persone.filter(p => p.dipendente || (p.collaboratore && p.gestisci));
    const f = filtriArchivio;
    const imposta = (k, v) => { f[k] = v; if (k === 'societa') f.persona = ''; mostraSezione(); };
    const personeSoc = conDocumenti.filter(p => !f.societa || p.societa === f.societa);
    const anni = [...new Set(docs.map(d => (d.mese || '').slice(0, 4)).filter(Boolean))].sort().reverse();
    // i documenti senza mese (documenti d'identità, contratti vecchi) spariscono solo se si filtra per anno o mese
    const visibili = docs.filter(d => (!f.societa || d.societa === f.societa) && (!f.persona || d.persona_id === f.persona)
      && (!f.anno || (d.mese || '').startsWith(f.anno)) && (!f.mese || (d.mese || '').slice(5, 7) === f.mese));
    // i filtri stanno sopra l'elenco, sotto il box per caricare (chiesto da Franco)
    metti(main, 
      el('div', { class: 'sezione-testa' }, el('h1', {}, T.sez_archivio)),
      el('div', { class: 'card' }, moduloCarica(conDocumenti, () => mostraSezione()) || el('p', { class: 'spiega' }, T.solo_lettura),
        societaPer('ufficio_personale', 'consulente').some(s => s.buste_paga === 'lettura') ? el('p', { class: 'spiega' }, T.buste_in_paghe, ' ',
          el('button', { class: 'btn link', type: 'button', onclick: () => { location.hash = 'presenze'; } }, T.apri_paghe)) : null),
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
  let regAperto = null;   // la settimana del registro aperta in Paghe: { soc, pid, lunedi }
  // cosa manca per chiudere il mese di una società: ogni riga è a posto (ok) o dice cosa c'è da fare e dove
  function cardChiusura(soc, mese, d) {
    const uff = ha('ufficio_personale', soc), nome = new Date(mese + 'T00:00:00').toLocaleDateString(loc(), { month: 'long' });
    const passi = [];
    const passo = (ok, titolo, testo, dove) => passi.push({ ok, titolo, testo, dove });
    const attese = d.pr.righe.reduce((n, r) => n + Number(r.in_attesa || 0), 0);
    passo(!attese, T.ferie_e_permessi, attese ? T.paghe_ferie_no(attese, nome) : T.paghe_ferie_ok(nome), uff ? 'fare' : 'richieste');
    if (d.timb.length) {
      const n = d.timb.reduce((x, p) => x + Number(p.da_sistemare || 0), 0);
      passo(!n, T.paghe_giornate, n ? T.paghe_giornate_no(n) : T.paghe_giornate_ok, uff ? 'fare' : null);
      const ore = d.daFare.settimane.filter(x => x.societa === soc && x.mese === mese).length;
      if (ore) passo(false, T.paghe_ore, T.paghe_ore_no(ore), 'fare');
    }
    const settimane = d.registro.filter(p => p.attivo && p.al_dipendente)
      .reduce((n, p) => n + (p.da_confermare || []).filter(l => l.slice(0, 7) === mese.slice(0, 7)).length, 0);
    if (settimane) passo(false, T.reg_titolo, T.paghe_registro_no(settimane), null);
    const certMese = d.cert.filter(c => c.societa === soc && (c.dal || (c.letto || {}).dal || c.caricato_il).slice(0, 7) === mese.slice(0, 7));
    const daConf = certMese.filter(c => c.stato === 'da_confermare').length;
    passo(!daConf, T.paghe_certificati, daConf ? T.paghe_cert_no(daConf) : certMese.length ? T.paghe_cert_ok(certMese.length) : T.paghe_cert_nessuno, uff ? 'fare' : 'richieste');
    if (uff) {
      const n = d.note.filter(x => x.societa === soc).length;
      passo(!n, T.sez_note, n ? T.paghe_note_no(n) : T.paghe_note_ok, 'note');
    }
    const mancano = passi.filter(x => !x.ok).length;
    return el('section', { class: 'card' }, el('h2', {}, mese >= meseCorrente() ? T.paghe_in_corso(maiuscola(nome)) : mancano ? T.paghe_mancano(mancano) : T.paghe_pronto(maiuscola(nome))),
      passi.map(x => el('div', { class: 'passo' }, el('i', { class: x.ok ? 'ok' : 'no', 'aria-hidden': 'true' }),
        el('div', {}, el('b', {}, x.titolo), el('small', {}, x.testo)),
        !x.ok && x.dove ? el('button', { class: 'btn piccolo', type: 'button', 'aria-label': `${T.apri}: ${x.titolo}`,
          onclick: () => { if (x.dove === 'fare') socFare = soc; if (x.dove === 'richieste') filtroRichieste = 'richiesta'; location.hash = x.dove; } }, T.apri) : null)));
  }
  // le buste paga del mese: quante ce ne sono già e, dove il PDF si legge da solo, il caricamento
  function cardBuste(soc, mese, persone, docs) {
    const s = societa.find(x => x.id === soc) || {};
    if (s.buste_paga === 'no') return null;
    const dip = persone.filter(p => p.societa === soc && p.dipendente && (p.attivo || (p.data_cessazione || '') >= mese) && (p.data_assunzione || mese) <= piuGiorni(piuMesi(mese, 1), -1));
    const conBusta = new Set(docs.filter(x => x.categoria === 'cedolino' && (x.mese || '').slice(0, 7) === mese.slice(0, 7)
      && !/tredicesima|quattordicesima/i.test(x.titolo || '')).map(x => x.persona_id));
    const modulo = moduloBuste(persone.filter(p => p.societa === soc), docs, () => mostraSezione(), soc);
    return el('section', { class: 'card' }, modulo ? null : el('h2', {}, T.paghe_buste),
      modulo, el('p', { class: 'spiega' }, T.paghe_buste_n(dip.filter(p => conBusta.has(p.id)).length, dip.length, maiuscola(meseAnno(mese.slice(0, 7))))),
        el('div', {}, el('button', { class: 'btn link', type: 'button', onclick: () => {
          Object.assign(filtriArchivio, { societa: soc, persona: '', anno: mese.slice(0, 4), mese: mese.slice(5, 7) }); location.hash = 'archivio'; } }, T.paghe_vedi_buste)));
  }
  async function vistaPresenze(main) {
    const ammesse = societaPer('ufficio_personale', 'consulente');
    if (!ammesse.length) { metti(main, el('p', { class: 'vuoto' }, T.nessuno)); return; }
    if (!ammesse.some(s => s.id === socPresenze)) {
      const mia = profilo.persona && ammesse.find(s => s.id === profilo.persona.societa);
      socPresenze = (mia || ammesse[0]).id;
    }
    if (!mesePresenze) {
      const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1);
      mesePresenze = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
    }
    const conRegistro = (societa.find(x => x.id === socPresenze) || {}).registro_ore === 'giornaliero';
    const [pr, timb, cert, note, daFare, registro, persone, docs] = await Promise.all([
      rpc('prospetto_presenze', { soc: socPresenze, mese: mesePresenze }),
      rpc('timbrature_elenco', { soc: socPresenze, mese: mesePresenze }),
      rpc('certificati_elenco', { tutti: true }).catch(() => []),
      gestore() ? rpc('note_elenco', { solo: 'da_approvare' }).catch(() => []) : [],
      gestore() ? rpc('timbrature_da_fare').catch(() => ({ fini: [], settimane: [] })) : { fini: [], settimane: [] },
      conRegistro ? rpc('registro_elenco', { soc: socPresenze }) : [],
      rpc('persone_elenco'), rpc('documenti_elenco', { pid: null })]);
    elencoPersone = persone;
    const ident = r => r.codice_fiscale || r.numero_avs || r.numero_ni || r.numero_ssn || '';
    const dettaglio = r => r.assenze.map(a => `${nomeTipo(a.tipo_id, a.tipo)} ${T.dal_al(data(a.dal), data(a.al))}` +
      (a.ore ? ` (${quantita(a.ore, 'ore')})` : a.mezza_giornata ? ` (${T.mezza.toLowerCase()})` : '') +
      (a.protocollo ? ` · ${a.protocollo}` : '')).join('; ');
    const colonne = [['ore_contratto', 'ore_contratto'], ['ore_festivita', 'festivita'], ['ore_ferie', 'ferie'],
      ['ore_permessi', 'permessi'], ['ore_malattia', 'malattia'], ['ore_congedi', 'congedi'], ['ore_altre', 'altre'],
      ['ore_lavorate', 'lavorate']];
    // con le timbrature (migrazione 35) le ore lavorate sono quelle timbrate; in più straordinari autorizzati,
    // da recuperare e mancanti, solo se qualcuno nel mese ha timbrato
    if (pr.righe.some(r => Number(r.giorni_timbrature) > 0)) {
      colonne.push(['ore_straordinari', 'straordinari'], ['ore_da_recuperare', 'da_recuperare'], ['ore_mancanti', 'ore_mancanti']);
    }
    // a video solo le colonne che nel mese hanno qualcosa, e niente zeri; nel file per Excel ci sono tutte
    const aVideo = colonne.filter(([, k]) => ['ore_contratto', 'lavorate'].includes(k) || pr.righe.some(r => Number(r[k])));
    const righe = pr.righe.map(r => el('tr', {},
      el('td', {}, el('strong', {}, `${r.cognome} ${r.nome}`),
        Number(r.in_attesa) ? el('span', { class: 'stato richiesta' }, T.in_attesa(Number(r.in_attesa))) : null),
      aVideo.map(([, k]) => el('td', { class: 'num' }, Number(r[k]) || ['ore_contratto', 'lavorate'].includes(k) ? num(r[k]) : '')),
      el('td', {}, r.assenze.length ? el('span', { class: 'sotto' }, dettaglio(r)) : null)));
    const esporta = () => {
      const n = v => (v == null ? '' : (L === 'it' ? String(Number(v)).replace('.', ',') : String(Number(v))));
      const csv = [[T.cognome, T.nome,
        { CH: T.numero_avs, UK: T.numero_ni, US: T.numero_ssn }[socPresenze] || T.codice_fiscale,
        ...colonne.map(([t]) => T[t]), T.dettaglio]];
      for (const r of pr.righe) csv.push([r.cognome, r.nome, ident(r), ...colonne.map(([, k]) => n(r[k])), dettaglio(r)]);
      scaricaCsv(`presenze-${socPresenze}-${mesePresenze.slice(0, 7)}.csv`, csv);
    };
    // registro delle ore (SA, migrazione 30): per chi vale, quali settimane mancano; si apre la settimana
    // di una persona per vederla o correggerla
    let pannelloRegistro = null;
    if (conRegistro) {
      const elenco = registro;
      const sotto = el('div', {});
      const questa = lunediDi(oggi());
      const apri = async (p, l) => {
        regAperto = { soc: socPresenze, pid: p.persona_id, lunedi: l };
        try {
          metti(sotto, await cardRegistro(p.persona_id, l, { titolo: `${T.reg_titolo} · ${p.cognome} ${p.nome}`,
            spiega: T.reg_spiega_ufficio, cambia: x => { regAperto.lunedi = x; }, dopo: () => mostraSezione() }));
          if (sotto.isConnected) sotto.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        } catch (e) { errore(e); }
      };
      const righeReg = elenco.map(p => {
        const acceso = el('input', { type: 'checkbox', checked: p.attivo, disabled: !p.puoi_cambiare,
          'aria-label': `${T.reg_col_attivo}: ${p.cognome} ${p.nome}`,
          onchange: async () => {
            try { await rpc('registro_imposta', { pid: p.persona_id, acceso: acceso.checked }); avviso(T.salvato); mostraSezione(); }
            catch (e) { acceso.checked = !acceso.checked; errore(e); }
          } });
        // le ore visibili al dipendente (migrazione 50): per la SA di norma no, si accendono per persona (per esempio
        // in caso di contestazione); chi non le vede non conferma le settimane, il registro lo tiene l'ufficio
        const vede = el('input', { type: 'checkbox', checked: !!p.al_dipendente, disabled: !p.puoi_cambiare,
          'aria-label': `${T.reg_col_vede}: ${p.cognome} ${p.nome}`,
          onchange: async () => {
            try { await rpc('ore_al_dipendente_imposta', { pid: p.persona_id, visibili: vede.checked }); avviso(T.salvato); mostraSezione(); }
            catch (e) { vede.checked = !vede.checked; errore(e); }
          } });
        const mancano = p.da_confermare || [];
        return el('tr', {},
          el('td', {}, el('strong', {}, `${p.cognome} ${p.nome}`)),
          el('td', {}, el('label', { class: 'spunta' }, acceso, ' ', p.attivo ? T.reg_acceso : T.reg_spento)),
          el('td', {}, el('label', { class: 'spunta' }, vede, ' ', p.al_dipendente ? T.reg_vede_si : T.reg_vede_no)),
          el('td', {}, !p.attivo ? '–' : !p.al_dipendente ? el('span', { class: 'sotto' }, T.reg_tiene_ufficio) : mancano.length
            ? el('div', { class: 'registro-settimane' }, mancano.slice(0, 6).map(l =>
              el('button', { class: 'btn piccolo', type: 'button', title: T.reg_settimana(data(l), data(piuGiorni(l, 6))),
                onclick: () => apri(p, l) }, data(l))),
              mancano.length > 6 ? el('span', { class: 'sotto' }, T.reg_altre(mancano.length - 6)) : null)
            : el('span', { class: 'sotto' }, T.reg_nessuna)),
          el('td', {}, p.attivo ? el('button', { class: 'btn piccolo', type: 'button',
            onclick: () => apri(p, mancano[0] || (p.inizio > questa ? p.inizio : questa)) }, T.reg_apri) : null));
      });
      pannelloRegistro = [el('div', { class: 'card' }, el('h2', {}, T.reg_titolo), el('p', { class: 'spiega' }, T.reg_elenco_spiega),
        tabellaSchede([T.persona, T.reg_col_attivo, T.reg_col_vede, T.reg_col_mancano, ''], righeReg)), sotto];
      if (regAperto && regAperto.soc === socPresenze) {
        const p = elenco.find(x => x.persona_id === regAperto.pid);
        if (p && p.attivo) await apri(p, regAperto.lunedi); else regAperto = null;
      }
    }
    const pannelloTimb = await pannelloTimbrature(timb);
    metti(main,
      el('div', { class: 'sezione-testa' },
        el('div', {}, el('h1', {}, T.sez_presenze), el('p', { class: 'spiega' }, T.presenze_spiega)),
        el('div', { class: 'strumenti' }, selectMese(mesePresenze, e => { mesePresenze = e.target.value; mostraSezione(); }))),
      ditte(ammesse, socPresenze, id => { socPresenze = id; mostraSezione(); }),
      el('div', { class: 'due' }, cardChiusura(socPresenze, mesePresenze, { pr, timb, cert, note, daFare, registro }),
        cardBuste(socPresenze, mesePresenze, persone, docs)),
      el('div', { class: 'card' }, el('div', { class: 'testa-card' }, el('h2', {}, T.paghe_ore_persona(meseAnno(mesePresenze.slice(0, 7)))),
        el('button', { class: 'btn', type: 'button', onclick: esporta, disabled: !pr.righe.length }, T.paghe_scarica)),
      tabellaSchede([T.persona, ...aVideo.map(([t]) => ({ t: T[t], c: 'num' })), T.dettaglio], righe)),
      pannelloTimb,
      pannelloRegistro);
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
  const ditteAperte = new Set();
  async function vistaRiepilogo(main) {
    if (!meseRiepilogo) meseRiepilogo = meseCorrente();
    const r = await rpc('riepilogo_direzione', { mese: meseRiepilogo });
    const somma = (lista, k) => lista.reduce((n, x) => n + Number(x[k] || 0), 0);
    const mie = societa.filter(s => r.persone.some(x => x.societa === s.id));
    const numero = (valore, testo) => el('div', { class: 'card' }, el('strong', {}, valore), el('span', {}, testo));
    const intest = [T.persona, { t: T.ore_contratto, c: 'num' }, { t: T.ore_lavorate, c: 'num' }, { t: T.ferie_permessi, c: 'num' },
      { t: T.altre_assenze, c: 'num' }, { t: T.ferie_residue, c: 'num' }, { t: T.permessi_residui, c: 'num' }];
    metti(main,
      el('div', { class: 'sezione-testa' },
        el('div', {}, el('h1', {}, T.sez_riepilogo), el('p', { class: 'spiega' }, T.riepilogo_spiega)),
        el('div', { class: 'strumenti' }, selectMese(meseRiepilogo, e => { meseRiepilogo = e.target.value; mostraSezione(); }))),
      el('div', { class: 'numeri' }, numero(num(r.persone.length), T.rie_persone),
        numero(num(Math.round(somma(r.persone, 'ore_lavorate'))), T.rie_lavorate(num(Math.round(somma(r.persone, 'ore_contratto'))))),
        numero(num(Math.round(somma(r.persone, 'ferie_permessi') + somma(r.persone, 'altre_assenze'))), T.rie_assenze),
        numero(num(Math.round(somma(r.persone, 'ferie_residue'))), T.rie_ferie)),
      mie.map(s => {
        const sue = r.persone.filter(x => x.societa === s.id);
        return el('details', { class: 'card ditta-card', open: mie.length === 1 || ditteAperte.has(s.id) || null,
          ontoggle: e => { if (e.currentTarget.open) ditteAperte.add(s.id); else ditteAperte.delete(s.id); } },
        el('summary', {}, el('span', {}, s.nome, el('small', {}, T.rie_societa(sue.length, num(Math.round(somma(sue, 'ore_lavorate'))), num(Math.round(somma(sue, 'ore_contratto'))))))),
        tabellaSchede(intest, sue.map(x => el('tr', {}, el('td', {}, x.persona),
          el('td', { class: 'num' }, num(x.ore_contratto)), el('td', { class: 'num' }, num(x.ore_lavorate)),
          ['ferie_permessi', 'altre_assenze'].map(k => el('td', { class: 'num' }, Number(x[k]) ? num(x[k]) : '')),
          ['ferie_residue', 'permessi_residui'].map(k => el('td', { class: 'num' }, x[k] == null ? '' : num(x[k])))))));
      }));
  }

  // ========================================================= note spese
  // Migrazione 11 e funzione «leggi_ricevuta». Il percorso:
  // ricevute (file, trascinate o fotocamera) → lettura automatica con Claude →
  // spesa «da confermare» → la persona controlla e conferma → nota inviata →
  // approvata dall'ufficio personale → rimborsata (busta paga per i dipendenti
  // della SRL, bonifico per gli altri). La bozza della società si crea da sola.
  const RICEVUTE = 'ricevute';
  // gli stessi codici di hr.categorie_spesa
  const CATEGORIE_SPESA = ['ristorante', 'hotel', 'aereo', 'treno', 'trasporto_pubblico', 'taxi', 'noleggio_auto',
    'carburante', 'pedaggio', 'parcheggio', 'chilometri', 'telefono', 'materiali', 'altro'];
  // Italia: esenti per il dipendente solo se pagate in modo tracciabile (art. 51 c. 5 TUIR). Dal 2025 solo vitto,
  // alloggio e taxi/NCC; treni, aerei e bus no (circolare 15/E del 22/12/2025; hr.categorie_spesa.tracciabile_it, migrazione 53)
  const TRACCIABILI_IT = ['ristorante', 'hotel', 'taxi'];
  // spese di trasferta (hr.categorie_spesa.fisco_it = 'trasferta'): in Italia serve la città, perché nel comune
  // della sede di lavoro sono imponibili (migrazione 53)
  const TRASFERTA_IT = ['ristorante', 'hotel', 'noleggio_auto', 'carburante', 'pedaggio', 'parcheggio'];
  const VALUTA_SOCIETA = { IT: 'EUR', CH: 'CHF', UK: 'GBP', US: 'USD' };
  const VALUTE = ['EUR', 'CHF', 'GBP', 'USD', 'DKK', 'SEK', 'NOK', 'PLN', 'CZK', 'HUF', 'RON', 'JPY', 'CAD', 'AUD', 'AED'];
  const PAESI = ['IT', 'CH', 'GB', 'US', 'FR', 'DE', 'ES', 'PT', 'NL', 'BE', 'AT', 'IE', 'DK', 'SE', 'NO', 'PL', 'CZ', 'GR', 'AE'];
  const PAGAMENTI = ['carta_personale', 'contanti', 'bonifico', 'carta_aziendale', 'altro'];
  // tariffe chilometriche di riferimento per un veicolo nuovo (in Italia: costo ACI del modello)
  const TARIFFA_PAESE = { CH: [0.70, 'CHF', 'km'], GB: [0.45, 'GBP', 'mi'], US: [0.725, 'USD', 'mi'], IT: [null, 'EUR', 'km'] };
  const puoNoteSpese = () => !collaboratore() && !!profilo.persona && (dipendente() || ha('direzione') || gestore());
  const soldi = (n, v) => (n == null || n === '' ? '–'
    : new Intl.NumberFormat(loc(), { style: 'currency', currency: v || 'EUR' }).format(Number(n)));
  const nomeCategoria = c => (c ? T['spesa_' + c] || c : '–');
  // le tariffe chilometriche hanno fino a quattro decimali (ACI: 0,5673 €/km)
  const num4 = n => new Intl.NumberFormat(loc(), { maximumFractionDigits: 4 }).format(Number(n));
  const statoNota = s => el('span', { class: 'stato nota-' + s }, T['nota_' + s] || s);
  const paeseSocieta = id => (societa.find(s => s.id === id) || {}).paese;
  const casuale = () => Array.from(crypto.getRandomValues(new Uint8Array(4)), b => b.toString(16).padStart(2, '0')).join('');
  let elencoNote = [];
  let socSpese = null;
  // l'ultima società scelta per le note spese resta nel browser (solo comodità: se manca si usa la propria)
  const chiaveSoc = () => 'eb-hr-societa-spese-' + (profilo.persona ? profilo.persona.id : '');
  const leggiSoc = () => { try { return localStorage.getItem(chiaveSoc()); } catch (e) { return null; } };
  const ricordaSoc = v => { try { localStorage.setItem(chiaveSoc(), v); } catch (e) { /* solo comodità */ } };
  const ivaTesto = (righe, valuta, esente) => [...(righe || []).map(r =>
    `${r.aliquota != null ? num4(r.aliquota) + '%' : '?'}: ${r.imposta != null ? soldi(r.imposta, valuta) : '–'}`),
    esente ? `${T.esente_breve} ${soldi(esente, valuta)}` : null].filter(Boolean).join(' · ');
  // migrazione 53: le proprie note da consegnare
  let noteDaConsegnare = 0;
  // una nota da aprire appena si arriva alle note spese (dalla pagina delle trasferte)
  let notaDaAprire = null;
  const vaiANota = id => { notaDaAprire = id; if (location.hash === '#spese') mostraSezione(); else location.hash = 'spese'; };

  // funzione sul server (Edge Function): l'errore arriva come { errore: '...' }
  async function funzione(nome, corpo) {
    const { data: d, error } = await sb.functions.invoke(nome, { body: corpo });
    if (error) {
      let m = error.message || 'errore', dettagli = null;
      try { const j = await error.context.json(); if (j && j.errore) { m = j.errore; dettagli = j; } } catch (e) { /* resta il messaggio */ }
      // la sessione è stata chiusa altrove (il database la accetta ancora per poco, le funzioni no)
      if (m === 'non_autenticato') A.sessioneChiusa();
      throw Object.assign(new Error(m), { dettagli });
    }
    return d;
  }

  // le foto si rimpiccioliscono (lato lungo 2200 px, JPEG) prima di caricarle:
  // restano leggibili, pesano meno, e i formati del telefono (HEIC) diventano JPEG
  async function immagine(f) {
    try { return await createImageBitmap(f); } catch (e) { /* si prova con <img> (Safari e HEIC) */ }
    const url = URL.createObjectURL(f);
    try { const im = new Image(); im.src = url; await im.decode(); return im; }
    catch (e) { throw new Error('formato_non_supportato'); }
    finally { setTimeout(() => URL.revokeObjectURL(url), 2000); }
  }
  async function preparaFile(f) {
    if (f.pronta) return { blob: f, tipo: 'image/jpeg', est: 'jpg' };   // già ritagliata (controllaFoto)
    if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name || '')) return { blob: f, tipo: 'application/pdf', est: 'pdf' };
    const img = await immagine(f);
    const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
    const k = Math.min(1, 2200 / Math.max(w, h));
    const c = document.createElement('canvas');
    c.width = Math.round(w * k); c.height = Math.round(h * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.85));
    if (!blob) throw new Error('formato_non_supportato');
    return { blob, tipo: 'image/jpeg', est: 'jpg' };
  }
  async function impronta(blob) {
    const h = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
    return Array.from(new Uint8Array(h), b => b.toString(16).padStart(2, '0')).join('');
  }

  // Più note aperte per la stessa società (migrazione 23, chiesto da Franco il 3/12/2026):
  // si sceglie in quale vanno le ricevute, o se ne crea una nuova con il titolo voluto.
  const titoloNota = soc => `${nomeSocieta(soc)} · ${new Date().toLocaleDateString(loc(), { month: 'long', year: 'numeric' })}`;
  const aperta = n => n.mia && (n.stato === 'bozza' || n.stato === 'da_correggere');
  const etichettaNota = n => `${n.titolo || nomeSocieta(n.societa)} · ${T.nota_n(n.numero)}` + (n.stato === 'bozza' ? '' : ` (${T['nota_' + n.stato] || n.stato})`);
  // la nota scelta per le ricevute resta nel browser, per società (solo comodità)
  const chiaveNota = soc => `eb-hr-nota-spese-${profilo.persona ? profilo.persona.id : ''}-${soc}`;
  const leggiNota = soc => { try { return localStorage.getItem(chiaveNota(soc)); } catch (e) { return null; } };
  const ricordaNota = (soc, id) => { try { localStorage.setItem(chiaveNota(soc), id); } catch (e) { /* solo comodità */ } };
  async function notaNuova(soc, titolo, trasferta) {
    // la trasferta (migrazione 53) si manda solo se c'è: senza, la chiamata è quella di prima
    const id = await rpc('nota_crea', Object.assign({ soc, titolo: (titolo || '').trim() || titoloNota(soc), valuta: VALUTA_SOCIETA[soc] || 'EUR' },
      trasferta ? { trasferta } : {}));
    elencoNote = await rpc('note_elenco', { solo: 'mie' });
    return elencoNote.find(n => n.id === id) || { id, valuta: VALUTA_SOCIETA[soc] || 'EUR', societa: soc, titolo: titolo || titoloNota(soc) };
  }
  // la nota per le ricevute: quella scelta (se è ancora aperta), altrimenti la bozza più recente, altrimenti una nuova
  async function notaPer(soc, id) {
    const aperte = elencoNote.filter(n => aperta(n) && n.societa === soc);
    const n = aperte.find(x => x.id === (id || leggiNota(soc))) || aperte.find(x => x.stato === 'bozza');
    if (n) return n;
    const nuova = await notaNuova(soc);
    ricordaNota(soc, nuova.id);
    return nuova;
  }

  async function cambioBce(giorno, da, a) {
    if (!da || !a || da === a) return { cambio: 1, fonte: null };
    try { return await funzione('leggi_ricevuta', { azione: 'cambio', data: giorno || oggi(), da, a }); }
    catch (e) { return null; }
  }

  // per i pasti, colazione, pranzo o cena dall'ora stampata sullo scontrino (5:00–10:59, 11:00–15:59,
  // 18:00–4:59); senza ora, o tra le 16 e le 18 (un caffè, un aperitivo), resta la descrizione letta
  function pastoDaOra(ora) {
    const m = /^(\d{2}):(\d{2})$/.exec(ora || '');
    if (!m) return null;
    const min = +m[1] * 60 + +m[2];
    if (min >= 300 && min < 660) return T.pasto_colazione;
    if (min >= 660 && min < 960) return T.pasto_pranzo;
    if (min >= 1080 || min < 300) return T.pasto_cena;
    return null;
  }
  const descrizioneLetta = l => (l.categoria === 'ristorante' && pastoDaOra(l.ora)) || l.descrizione;

  // quello che ha letto Claude diventa una spesa ancora da confermare
  async function applicaLettura(sid, nota, l) {
    const dati = { id: sid, nota_id: nota.id, letta: l, confermata: false };
    if (l.leggibile) {
      Object.assign(dati, { data: l.data, categoria: l.categoria, descrizione: descrizioneLetta(l), esercente: l.esercente,
        citta: l.citta || null, paese: l.paese, importo: l.totale, valuta: l.valuta || nota.valuta, iva: l.iva,
        pagato_con: l.pagamento === 'contanti' ? 'contanti' : l.pagamento === 'carta' ? 'carta_personale' : null,
        iva_righe: l.righe_iva && l.righe_iva.length ? l.righe_iva : null, importo_esente: l.esente ?? null });
      if (dati.valuta !== nota.valuta) {
        const c = await cambioBce(l.data, dati.valuta, nota.valuta);
        if (c) { dati.cambio = c.cambio; dati.cambio_fonte = c.fonte; }
      }
    }
    await rpc('spesa_salva', { dati });
  }

  // carica una o più ricevute nella nota data da «prendiNota» e le fa leggere
  // lavori: finché le ricevute si caricano la pagina non si ridisegna da sola (sparirebbe la coda)
  async function caricaRicevute(...a) {
    lavori++;
    try { return await caricaRicevuteDentro(...a); } finally { lavori--; }
  }
  async function caricaRicevuteDentro(files, prendiNota, box, dopo, commessa) {
    if (!files.length) return;
    const lista = el('ul', { class: 'coda' });
    metti(box, lista);
    box.hidden = false;
    let nota;
    try { nota = await prendiNota(); } catch (e) { errore(e); return; }
    for (const f of files) {
      const stato_ = el('span', { class: 'esito' }, T.preparo);
      lista.append(el('li', {}, el('span', { class: 'nome-file' }, f.name || T.foto), stato_));
      const esito = (t, cls) => { stato_.textContent = t; stato_.className = 'esito ' + (cls || ''); };
      try {
        if (f.size > 30 * 1024 * 1024) throw new Error('file_troppo_grande');
        const p = await preparaFile(f);
        if (p.blob.size > 10 * 1024 * 1024) throw new Error('file_troppo_grande');
        const imp = await impronta(p.blob);
        // la stessa ricevuta già caricata: non si carica due volte
        const stessa = (await rpc('spese_doppie', { impronta: imp })).find(x => x.stessa_ricevuta);
        if (stessa) { esito(T.gia_caricata(stessa.numero), 'attenzione'); continue; }
        esito(T.carico_file);
        const percorso = `${profilo.persona.id}/${oggi().replace(/-/g, '')}-${casuale()}.${p.est}`;
        const { error } = await sb.storage.from(RICEVUTE).upload(percorso, p.blob, { contentType: p.tipo, upsert: false });
        if (error) throw error;
        const sid = await rpc('spesa_salva', { dati: { nota_id: nota.id, ricevuta: percorso, impronta: imp, commessa_id: commessa || null } });
        esito(T.leggo);
        try {
          const r = await funzione('leggi_ricevuta', { azione: 'leggi', percorso });
          await applicaLettura(sid, nota, r.letta);
          const l = r.letta;
          const simili = l.leggibile && l.data && l.totale != null
            ? await rpc('spese_doppie', { impronta: null, data: l.data, importo: l.totale, valuta: l.valuta || nota.valuta, escludi: sid })
            : [];
          if (simili.length) esito(T.forse_doppia(simili[0].numero), 'attenzione');
          else esito(l.leggibile ? T.letta_ok : T.letta_no, l.leggibile ? 'ok' : 'attenzione');
        } catch (e) {
          // sessione chiusa altrove: la ricevuta è caricata, si rilegge dopo il nuovo accesso
          if (e.message === 'non_autenticato') { esito(T.letta_sessione, 'err'); return; }
          esito(e.message === 'lettura_non_configurata' ? T.lettura_spenta : T.letta_no, 'attenzione');
        }
      } catch (e) {
        esito(messaggioErrore(e), 'err');
      }
    }
    dopo(nota.id);
  }

  // fotocamera: sul telefono si apre quella del telefono; sul Mac la webcam o
  // l'iPhone (Continuity Camera). Si scattano più ricevute di fila.
  const telefono = () => window.matchMedia('(pointer:coarse)').matches;
  function apriFotocamera(fatto) {
    if (telefono() || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      const inp = el('input', { type: 'file', accept: 'image/*', capture: 'environment', hidden: true });
      inp.addEventListener('change', () => { const f = Array.from(inp.files); inp.remove(); fatto(f); });
      document.body.append(inp);
      inp.click();
      return;
    }
    const video = el('video', { class: 'camera-video', autoplay: true, playsinline: true, muted: true });
    const scatti = [];
    const miniature = el('div', { class: 'scatti' });
    const scelta = el('select', { class: 'filtro', 'aria-label': T.fotocamera, hidden: true });
    const msg = el('p', { class: 'msg', role: 'status' });
    let flusso = null;
    const ferma = () => { if (flusso) flusso.getTracks().forEach(t => t.stop()); flusso = null; };
    const avvia = async id => {
      ferma();
      try {
        flusso = await navigator.mediaDevices.getUserMedia({ audio: false,
          video: id ? { deviceId: { exact: id }, width: { ideal: 1920 } } : { facingMode: 'environment', width: { ideal: 1920 } } });
        video.srcObject = flusso;
        const dev = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput');
        const att = flusso.getVideoTracks()[0].getSettings().deviceId;
        metti(scelta, ...dev.map((d, i) => el('option', { value: d.deviceId, selected: d.deviceId === att },
          d.label || `${T.fotocamera} ${i + 1}`)));
        scelta.hidden = dev.length < 2;
        msg.textContent = '';
      } catch (e) { msg.textContent = T.camera_negata; msg.className = 'msg err'; }
    };
    scelta.addEventListener('change', () => avvia(scelta.value));
    const fine = el('button', { class: 'btn primary', type: 'button', disabled: true,
      onclick: () => { chiudiPannello(); fatto(scatti); } }, T.usa_foto(0));
    const scatta = async () => {
      if (!flusso || !video.videoWidth) return;
      const c = document.createElement('canvas');
      c.width = video.videoWidth; c.height = video.videoHeight;
      c.getContext('2d').drawImage(video, 0, 0);
      const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.9));
      if (!blob) return;
      scatti.push(new File([blob], `foto-${scatti.length + 1}.jpg`, { type: 'image/jpeg' }));
      miniature.append(el('img', { src: URL.createObjectURL(blob), alt: '' }));
      fine.textContent = T.usa_foto(scatti.length);
      fine.disabled = false;
    };
    const pannello = el('div', { class: 'pannello', role: 'dialog', 'aria-modal': 'true', 'aria-label': T.scatta },
      el('div', { class: 'pannello-testa' }, el('h2', {}, T.scatta),
        el('button', { class: 'btn piccolo', type: 'button', onclick: chiudiPannello }, T.chiudi)),
      el('div', { class: 'card' }, el('p', { class: 'spiega', style: 'margin:0 0 10px' }, T.camera_spiega), video,
        el('div', { class: 'azioni-modulo' },
          el('button', { class: 'btn primary', type: 'button', onclick: scatta }, T.scatta_ora), scelta, fine),
        msg, miniature));
    apriVelo(pannello, ferma);
    avvia();
  }

  // ---------------------------------------------- ritaglio delle foto
  // Prima del caricamento le foto (JPEG, HEIC…; non i PDF né le schermate PNG) si
  // ritagliano da sole sul bordo della ricevuta e si raddrizzano (ritaglio.js,
  // tutto nel browser). Si vede il risultato: si possono correggere i bordi a
  // mano, girare la ricevuta o tenere la foto intera. Restituisce i file da
  // caricare (le foto ritagliate al posto delle originali), o null se si annulla.
  const daRitagliare = f => (f.type ? /^image\/(jpe?g|heic|heif|webp)$/i.test(f.type) : /\.(jpe?g|heic|heif|webp)$/i.test(f.name || ''));
  const intere = b => [[0, 0], [b.width, 0], [b.width, b.height], [0, b.height]];
  // un quarto di giro in senso orario: l'angolo in basso a sinistra va in alto a sinistra
  const gira = (q, n) => { for (let i = 0; i < n % 4; i++) q = [q[3], q[0], q[1], q[2]]; return q; };

  // altriTesti: le scritte per un altro documento (i certificati di malattia) al posto di quelle delle ricevute
  const testiPagina = () => T;
  function controllaFoto(files, altriTesti) {
    const T = Object.assign({}, testiPagina(), altriTesti || {});
    if (!window.Ritaglio || !files.some(daRitagliare)) return Promise.resolve(files);
    return new Promise(fine => {
      let deciso = false, chiuso = false;
      const voci = [];
      const griglia = el('div', { class: 'ritagli' });
      const corpo = el('div', {});
      const carica = el('button', { class: 'btn primary', type: 'button', onclick: () => conferma() }, '');
      const conta = () => { carica.textContent = T.rit_carica(files.length); };
      const altra = telefono() && T.rit_altra ? el('button', { class: 'btn', type: 'button', onclick: () => apriFotocamera(f => aggiungi(f)) }, T.rit_altra) : null;
      const vista = el('div', {}, el('p', { class: 'spiega', style: 'margin:0 0 12px' }, T.rit_spiega), griglia,
        el('div', { class: 'azioni-modulo' }, carica, altra,
          el('button', { class: 'btn', type: 'button', onclick: chiudiPannello }, T.annulla)));
      metti(corpo, vista);
      const pannello = el('div', { class: 'pannello', role: 'dialog', 'aria-modal': 'true', 'aria-label': T.rit_titolo },
        el('div', { class: 'pannello-testa' }, el('h2', {}, T.rit_titolo),
          el('button', { class: 'btn piccolo', type: 'button', onclick: chiudiPannello }, T.chiudi)),
        corpo);
      apriVelo(pannello, () => { chiuso = true; if (!deciso) fine(null); });

      // la scheda di una foto: anteprima, cosa è successo, pulsanti
      function mostra(v) {
        const anteprima = el('div', { class: 'ritaglio-anteprima' });
        let stato, azioni = [];
        if (v.errore) stato = T.rit_non_si_apre;
        else if (!v.base) stato = T.rit_cerco;
        else {
          const taglia = v.angoli && !v.intera;
          try {
            anteprima.append(taglia || v.giri ? Ritaglio.raddrizza(v.base, gira(taglia ? v.angoli : intere(v.base), v.giri), 600)
              : Ritaglio.raddrizza(v.base, intere(v.base), 600));
          } catch (e) { /* resta senza anteprima */ }
          stato = v.intera ? T.rit_intera : v.manuale ? T.rit_a_mano : v.angoli ? T.rit_ritagliata : T.rit_non_trovata;
          azioni = [
            el('button', { class: 'btn piccolo', type: 'button', onclick: () => correggi(v) }, T.rit_correggi),
            el('button', { class: 'btn piccolo', type: 'button', onclick: () => { v.giri = (v.giri + 1) % 4; mostra(v); } }, T.rit_ruota),
            v.angoli ? el('button', { class: 'btn piccolo', type: 'button', onclick: () => { v.intera = !v.intera; mostra(v); } },
              v.intera ? T.rit_ritaglia : T.rit_usa_intera) : null];
        }
        metti(v.scheda, anteprima, el('p', { class: 'sotto', style: 'margin:0' }, stato),
          azioni.length ? el('div', { class: 'azioni-modulo', style: 'margin:0' }, azioni) : null);
      }

      async function aggiungi(nuovi) {
        if (chiuso) return;
        for (const f of nuovi) files.push(f);
        conta();
        const foto = nuovi.filter(daRitagliare).map(f => ({ f, base: null, angoli: null, intera: false, manuale: false, giri: 0,
          scheda: el('div', { class: 'ritaglio-voce' }) }));
        for (const v of foto) { voci.push(v); griglia.append(v.scheda); mostra(v); }
        for (const v of foto) {
          if (chiuso) return;
          try {
            const img = await immagine(v.f);
            const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
            const k = Math.min(1, 1400 / Math.max(w, h));
            const b = document.createElement('canvas');
            b.width = Math.round(w * k); b.height = Math.round(h * k);
            b.getContext('2d').drawImage(img, 0, 0, b.width, b.height);
            if (img.close) img.close();
            v.base = b;
            v.angoli = Ritaglio.trova(b);
          } catch (e) { v.errore = true; }
          mostra(v);
        }
      }

      // i bordi a mano: si trascinano i quattro angoli; durante il trascinamento una
      // lente ingrandisce il punto sotto il dito
      function correggi(v) {
        const b = v.base;
        const rientro = Math.round(Math.min(b.width, b.height) * 0.06);
        let q = (v.angoli || [[rientro, rientro], [b.width - rientro, rientro], [b.width - rientro, b.height - rientro],
          [rientro, b.height - rientro]]).map(p => p.slice());
        const tela = el('canvas', { class: 'ritaglio-tela', 'aria-label': T.rit_trascina });
        tela.width = b.width; tela.height = b.height;
        const x = tela.getContext('2d');
        let presa = -1;
        const scala = () => tela.width / (tela.getBoundingClientRect().width || tela.width);
        const disegna = () => {
          const r = scala();
          x.drawImage(b, 0, 0);
          x.beginPath(); x.rect(0, 0, tela.width, tela.height);
          x.moveTo(q[0][0], q[0][1]); for (const p of q.slice(1)) x.lineTo(p[0], p[1]); x.closePath();
          x.fillStyle = 'rgba(0,0,0,.45)'; x.fill('evenodd');
          x.beginPath(); x.moveTo(q[0][0], q[0][1]); for (const p of q.slice(1)) x.lineTo(p[0], p[1]); x.closePath();
          x.lineWidth = 2 * r; x.strokeStyle = '#3b82f6'; x.stroke();
          q.forEach((p, i) => {
            x.beginPath(); x.arc(p[0], p[1], (i === presa ? 14 : 11) * r, 0, 2 * Math.PI);
            x.fillStyle = 'rgba(255,255,255,.9)'; x.fill(); x.lineWidth = 3 * r; x.strokeStyle = '#3b82f6'; x.stroke();
          });
          if (presa >= 0) {
            const p = q[presa], R_ = 60 * r, z = 3;
            const cx = p[0] < tela.width / 2 ? tela.width - R_ - 10 * r : R_ + 10 * r, cy = R_ + 10 * r;
            x.save(); x.beginPath(); x.arc(cx, cy, R_, 0, 2 * Math.PI); x.clip();
            x.drawImage(b, p[0] - R_ / z, p[1] - R_ / z, 2 * R_ / z, 2 * R_ / z, cx - R_, cy - R_, 2 * R_, 2 * R_);
            x.restore();
            x.beginPath(); x.arc(cx, cy, R_, 0, 2 * Math.PI); x.lineWidth = 2 * r; x.strokeStyle = '#fff'; x.stroke();
            x.beginPath(); x.moveTo(cx - 10 * r, cy); x.lineTo(cx + 10 * r, cy); x.moveTo(cx, cy - 10 * r); x.lineTo(cx, cy + 10 * r);
            x.strokeStyle = '#3b82f6'; x.stroke();
          }
        };
        const punto = e => { const r = tela.getBoundingClientRect();
          return [(e.clientX - r.left) * tela.width / r.width, (e.clientY - r.top) * tela.height / r.height]; };
        tela.addEventListener('pointerdown', e => {
          const p = punto(e);
          let k = -1, d = 30 * scala();
          q.forEach((c, i) => { const di = Math.hypot(c[0] - p[0], c[1] - p[1]); if (di < d) { d = di; k = i; } });
          if (k < 0) return;
          presa = k; tela.setPointerCapture(e.pointerId); e.preventDefault(); disegna();
        });
        tela.addEventListener('pointermove', e => {
          if (presa < 0) return;
          const p = punto(e);
          q[presa] = [Math.min(tela.width, Math.max(0, p[0])), Math.min(tela.height, Math.max(0, p[1]))];
          disegna();
        });
        const lascia = () => { if (presa >= 0) { presa = -1; disegna(); } };
        tela.addEventListener('pointerup', lascia);
        tela.addEventListener('pointercancel', lascia);
        const torna = () => { metti(corpo, vista); mostra(v); };
        metti(corpo, el('p', { class: 'spiega', style: 'margin:0 0 10px' }, T.rit_trascina), tela,
          el('div', { class: 'azioni-modulo' },
            el('button', { class: 'btn primary', type: 'button', onclick: () => {
              v.angoli = Ritaglio.ordina(q); v.intera = false; v.manuale = true; torna(); } }, T.rit_fatto),
            el('button', { class: 'btn', type: 'button', onclick: () => { q = intere(b); disegna(); } }, T.rit_tutta),
            el('button', { class: 'btn', type: 'button', onclick: torna }, T.annulla)));
        requestAnimationFrame(disegna);
      }

      // le foto si ritagliano dall'originale (non dall'anteprima), lato lungo 2200 punti
      async function conferma() {
        carica.disabled = true;
        carica.textContent = T.preparo;
        const pronti = new Map();
        for (const v of voci) {
          const taglia = v.base && v.angoli && !v.intera;
          if (v.errore || !v.base || (!taglia && !v.giri)) continue;   // si carica così com'è
          try {
            const img = await immagine(v.f);
            const kx = v.base.width / (img.naturalWidth || img.width), ky = v.base.height / (img.naturalHeight || img.height);
            const q = gira(taglia ? v.angoli : intere(v.base), v.giri).map(([a, c]) => [a / kx, c / ky]);
            const c = Ritaglio.raddrizza(img, q, 2200);
            if (img.close) img.close();
            const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.85));
            c.width = c.height = 0;
            if (!blob) continue;
            const nuovo = new File([blob], (v.f.name || T.foto).replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' });
            nuovo.pronta = true;
            pronti.set(v.f, nuovo);
          } catch (e) { /* si carica la foto com'è */ }
        }
        deciso = true;
        chiudiPannello();
        fine(files.map(f => pronti.get(f) || f));
      }

      files = files.slice();
      const prime = files.splice(0);
      aggiungi(prime);
    });
  }

  // ------------------------------------------------------ le mie note
  function tabellaNote(note, ufficio) {
    const righe = note.map(n => el('tr', { class: 'cliccabile', onclick: () => apriNota(n.id) },
      el('td', {}, el('strong', {}, n.titolo), el('span', { class: 'sotto' },
        [T.nota_n(n.numero), ufficio ? n.persona : null, nomeSocieta(n.societa)].filter(Boolean).join(' · '))),
      el('td', {}, T.n_spese(Number(n.n_spese)),
        Number(n.da_confermare) ? el('span', { class: 'sotto attenzione' }, T.da_confermare_n(Number(n.da_confermare))) : null),
      el('td', { class: 'num' }, soldi(n.totale, n.valuta)),
      el('td', { class: 'num' }, soldi(n.rimborsabile, n.valuta)),
      el('td', {}, statoNota(n.stato),
        ufficio && Number(n.avvisi) ? el('span', { class: 'sotto attenzione' }, T.avvisi_n(Number(n.avvisi))) : null,
        n.inviata_il ? el('span', { class: 'sotto' }, T.inviata_il_d(data(n.inviata_il))) : null),
      el('td', { class: 'azioni' }, el('button', { class: 'btn piccolo', type: 'button',
        onclick: e => { e.stopPropagation(); apriNota(n.id); } }, T.apri))));
    return tabellaSchede([T.nota_col, T.spese_col, { t: T.totale, c: 'num' }, { t: T.rimborsabile, c: 'num' }, T.stato, ''],
      righe, T.nessuna_nota);
  }

  async function vistaSpese(main) {
    // estratti_elenco dice anche dove l'estratto conto della carta vale come giustificativo (migrazione 24)
    // migrazione 53: le proprie note da consegnare e le proprie trasferte (per legarle a una nota nuova)
    const [note, ammesse, veicoli, est, daConsegnare, trasferte] = await Promise.all([rpc('note_elenco', { solo: 'mie' }), rpc('note_societa'),
      rpc('veicoli_elenco'), rpc('estratti_elenco').catch(() => null), rpc('note_da_consegnare').catch(() => []),
      rpc('trasferte_elenco').catch(() => [])]);
    elencoNote = note;
    if (!ammesse.length) { metti(main, el('p', { class: 'vuoto' }, T.motivo_non_autorizzato)); return; }
    if (!ammesse.includes(socSpese)) {
      const ricordata = leggiSoc();
      socSpese = ammesse.includes(ricordata) ? ricordata : ammesse.includes(profilo.persona.societa) ? profilo.persona.societa : ammesse[0];
    }
    const coda = el('div', { hidden: true });
    const dopo = id => mostraSezione().then(() => apriNota(id));
    elencoCommesse = await rpc('commesse_elenco');
    const commessaRicevute = selectCommessa('', T.nessuna_commessa);
    commessaRicevute.setAttribute('aria-label', T.commessa_per_ricevute);
    // in quale nota vanno le ricevute: una delle note aperte della società, o una nuova
    const aperte = note.filter(n => aperta(n) && n.societa === socSpese);
    const predefinita = aperte.find(n => n.id === leggiNota(socSpese)) || aperte.find(n => n.stato === 'bozza');
    const sceltaNota = el('select', { class: 'filtro', 'aria-label': T.nota_destinazione,
      onchange: e => ricordaNota(socSpese, e.target.value) },
      aperte.map(n => el('option', { value: n.id, selected: !!predefinita && n.id === predefinita.id }, etichettaNota(n))));
    const destinazione = () => notaPer(socSpese, sceltaNota.value);
    const titoloNuova = el('input', { type: 'text', maxlength: '120', required: true, value: titoloNota(socSpese),
      'aria-label': T.titolo_nuova_nota });
    // la società della nota nuova (con la sua valuta): di partenza quella scelta in alto; il titolo
    // proposto segue la società finché non lo si cambia a mano
    const socNuova = el('select', { 'aria-label': T.societa_nuova_nota, onchange: () => {
      if (titoloNuova.value === titoloNuova.dataset.proposto) titoloNuova.value = titoloNuova.dataset.proposto = titoloNota(socNuova.value);
    } }, ammesse.map(x => el('option', { value: x, selected: x === socSpese }, `${nomeSocieta(x)} · ${VALUTA_SOCIETA[x] || 'EUR'}`)));
    titoloNuova.dataset.proposto = titoloNuova.value;
    // la trasferta della nota (migrazione 53): il titolo proposto diventa quello della trasferta
    const trasfNuova = el('select', { 'aria-label': T.trasferta_nota, onchange: () => {
      const t = trasferte.find(x => x.id === trasfNuova.value);
      const proposto = t ? T.trasf_nota_titolo(t.luogo, data(t.dal)) : titoloNota(ammesse.length > 1 ? socNuova.value : socSpese);
      if (titoloNuova.value === titoloNuova.dataset.proposto) titoloNuova.value = titoloNuova.dataset.proposto = proposto;
    } }, el('option', { value: '' }, T.nessuna_trasferta),
      trasferte.map(t => el('option', { value: t.id }, `${t.luogo} · ${T.dal_al(data(t.dal), data(t.al))}`)));
    const formNuova = el('form', { class: 'azioni-modulo', hidden: true, style: 'justify-content:center;align-items:flex-end;margin:10px 0 0',
      onsubmit: async e => {
        e.preventDefault();
        try {
          const soc = ammesse.length > 1 ? socNuova.value : socSpese;
          const n = await notaNuova(soc, titoloNuova.value, trasfNuova.value || null);
          // la pagina passa alla società della nota nuova, che diventa la nota delle ricevute
          socSpese = soc; ricordaSoc(soc); ricordaNota(soc, n.id);
          avviso(T.nota_creata(n.titolo || titoloNuova.value));
          await mostraSezione();
        } catch (x) { errore(x); }
      } },
      ammesse.length > 1 ? el('label', { class: 'campo', style: 'flex:0 1 auto;margin:0' }, T.societa, socNuova) : null,
      el('label', { class: 'campo', style: 'flex:1;min-width:200px;max-width:360px;margin:0' }, T.titolo_campo, titoloNuova),
      trasferte.length ? el('label', { class: 'campo', style: 'flex:0 1 auto;margin:0' }, T.trasferta_nota, trasfNuova) : null,
      el('button', { class: 'btn primary', type: 'submit' }, T.crea_nota),
      el('button', { class: 'btn', type: 'button', onclick: () => { formNuova.hidden = true; } }, T.annulla));
    // le foto passano prima dal ritaglio (controllaFoto); i PDF e le schermate no
    const carica = async f => {
      const pronti = await controllaFoto(f);
      if (pronti && pronti.length) caricaRicevute(pronti, destinazione, coda, dopo, commessaRicevute.value);
    };
    const scegli = el('input', { type: 'file', accept: 'application/pdf,image/*', multiple: true, hidden: true,
      onchange: e => { const f = Array.from(e.target.files); e.target.value = ''; carica(f); } });
    const nuovaSpesa = async tipo => {
      try { const n = await destinazione(); apriNota(n.id, { nuova: tipo, commessa: commessaRicevute.value || null }); } catch (e) { errore(e); }
    };
    const zona = el('div', { class: 'zona-ricevute' },
      el('h2', {}, T.aggiungi_ricevute),
      el('p', { class: 'spiega', style: 'margin:0 auto 12px' }, T.trascina),
      el('div', { class: 'azioni-modulo', style: 'justify-content:center;margin:0' },
        el('button', { class: 'btn primary', type: 'button', onclick: () => scegli.click() }, T.scegli_file),
        el('button', { class: 'btn primary', type: 'button', onclick: () => apriFotocamera(carica) }, T.scatta),
        el('button', { class: 'btn', type: 'button', onclick: () => nuovaSpesa('chilometri') }, T.rimborso_km),
        el('button', { class: 'btn', type: 'button', onclick: () => nuovaSpesa('manuale') }, T.senza_ricevuta),
        est && est.societa && est.societa[socSpese] != null
          ? el('button', { class: 'btn', type: 'button', onclick: () => apriEstratti(sceltaNota.value) }, T.carica_estratto) : null),
      scegli);
    zona.addEventListener('dragover', e => { e.preventDefault(); zona.classList.add('sopra'); });
    zona.addEventListener('dragleave', () => zona.classList.remove('sopra'));
    zona.addEventListener('drop', e => {
      e.preventDefault(); zona.classList.remove('sopra');
      carica(Array.from(e.dataTransfer.files || []));
    });
    metti(main, 
      el('div', { class: 'sezione-testa' },
        el('div', {}, el('h1', {}, T.sez_spese), el('p', { class: 'spiega' }, T.spese_spiega)),
        el('div', { class: 'strumenti' },
          ammesse.length > 1 ? el('select', { class: 'filtro', 'aria-label': T.societa,
            onchange: e => { socSpese = e.target.value; ricordaSoc(socSpese); mostraSezione(); } },
            ammesse.map(s => el('option', { value: s, selected: s === socSpese }, nomeSocieta(s)))) : null)),
      el('div', { class: 'card' }, zona,
        el('div', { class: 'filtri', style: 'justify-content:center;margin:12px 0 0' },
          el('span', { class: 'spiega', style: 'margin:0' }, aperte.length ? T.nota_destinazione : T.nuova_bozza(nomeSocieta(socSpese))),
          aperte.length ? sceltaNota : null,
          el('button', { class: 'btn piccolo', type: 'button', onclick: () => {
            formNuova.hidden = false; (ammesse.length > 1 ? socNuova : titoloNuova).focus(); } }, T.nuova_nota)),
        formNuova,
        elencoCommesse.some(c => c.attiva) ? el('div', { class: 'filtri', style: 'justify-content:center;margin:10px 0 0' },
          el('span', { class: 'spiega', style: 'margin:0' }, T.commessa_per_ricevute), commessaRicevute) : null,
        coda),
      el('div', { class: 'card' }, el('h2', {}, T.mie_note), tabellaNote(note, false)),
      el('div', { class: 'card' }, el('h2', {}, T.miei_veicoli), elencoVeicoli(veicoli)));
    // migrazione 53: note con spese dei mesi passati ancora da inviare, con la scadenza se la società ha un
    // giorno di consegna
    if (daConsegnare.length) {
      main.querySelector('.sezione-testa').after(el('div', { class: 'card evidenza' }, el('h3', { style: 'margin-top:0' }, T.da_consegnare_titolo),
        // le prime tre (prima quelle con la scadenza più vicina); le altre sono comunque nell'elenco delle note
        daConsegnare.slice(0, 3).map(x => el('div', { class: 'azioni-modulo', style: 'margin:6px 0' },
          el('span', { style: 'flex:1' }, T.da_consegnare_mie(x.titolo || T.nota_n(x.numero), meseAnno(x.mese)),
            x.scadenza ? el('span', { class: 'sotto' + (x.in_ritardo ? ' attenzione' : '') },
              x.in_ritardo ? T.scaduta_il(data(x.scadenza)) : T.entro_il(data(x.scadenza))) : null),
          el('button', { class: 'btn piccolo primary', type: 'button', onclick: () => apriNota(x.id) }, T.apri))),
        daConsegnare.length > 3 ? el('p', { class: 'spiega', style: 'margin:4px 0 0' }, T.altre_da_consegnare(daConsegnare.length - 3)) : null));
    }
    if (notaDaAprire) { const x = notaDaAprire; notaDaAprire = null; apriNota(x); }
    // lo scontrino scelto dalla pagina «Oggi»
    if (fileInAttesa) { const f = fileInAttesa; fileInAttesa = null; carica(f); }
  }
  const meseAnno = m => (m ? new Date(m + '-01T00:00:00').toLocaleDateString(loc(), { month: 'long', year: 'numeric' }) : '');

  // ---------------------------------------------------------- veicoli
  function moduloVeicolo(dopo) {
    const rif = TARIFFA_PAESE[paeseSocieta(profilo.persona.societa)] || TARIFFA_PAESE.IT;
    const f = {
      descrizione: el('input', { type: 'text', maxlength: '80', required: true, placeholder: 'Tesla Model 3' }),
      targa: el('input', { type: 'text', maxlength: '15', autocapitalize: 'characters' }),
      tariffa: el('input', { type: 'number', step: '0.0001', min: '0.0001', max: '9.9999', required: true, value: rif[0] ?? '' }),
      unita: el('select', {}, ['km', 'mi'].map(u => el('option', { value: u, selected: u === rif[2] }, u))),
      valuta: el('select', {}, VALUTE.slice(0, 4).map(v => el('option', { value: v, selected: v === rif[1] }, v))),
    };
    const msg = el('p', { class: 'msg', role: 'status' });
    return el('form', { onsubmit: async e => {
      e.preventDefault();
      try {
        await rpc('veicolo_salva', { dati: { descrizione: f.descrizione.value, targa: f.targa.value, tariffa: f.tariffa.value,
          unita: f.unita.value, valuta: f.valuta.value } });
        avviso(T.veicolo_salvato);
        dopo();
      } catch (x) { msg.textContent = messaggioErrore(x); msg.className = 'msg err'; }
    } },
      el('h3', { style: 'margin-top:14px' }, T.aggiungi_veicolo),
      el('div', { class: 'modulo', style: 'margin-top:8px' },
        campo(T.veicolo_descr, f.descrizione), campo(T.targa, f.targa), campo(T.tariffa, f.tariffa),
        campo(T.unita, f.unita), campo(T.valuta, f.valuta),
        el('p', { class: 'spiega largo', style: 'margin:0' }, T.tariffa_aiuto)),
      el('div', { class: 'azioni-modulo' }, el('button', { class: 'btn primary', type: 'submit' }, T.salva_btn), msg));
  }
  function elencoVeicoli(veicoli) {
    const box = el('div', {});
    // migrazione 53: la tariffa proposta vale (provvisoria) finché l'ufficio personale non la conferma
    const righe = veicoli.filter(v => v.attivo).map(v => el('tr', {},
      el('td', {}, v.descrizione, v.targa ? el('span', { class: 'sotto' }, v.targa) : null),
      el('td', { class: 'num' }, `${num4(v.tariffa_effettiva ?? v.tariffa)} ${v.valuta}/${v.unita}`,
        v.da_confermare ? el('span', { class: 'sotto attenzione' }, T.tariffa_in_attesa)
          : v.confermata_il ? el('span', { class: 'sotto' }, T.tariffa_confermata_d(data(v.confermata_il))) : null),
      el('td', { class: 'azioni' }, conConferma(T.disattiva, T.conferma_disattiva, async () => {
        try {
          await rpc('veicolo_salva', { dati: { id: v.id, attivo: false } });
          mostraSezione();
        } catch (e) { errore(e); }
      }))));
    const aggiungi = el('button', { class: 'btn', type: 'button', onclick: () => { aggiungi.replaceWith(moduloVeicolo(() => mostraSezione())); } },
      T.aggiungi_veicolo);
    box.append(tabellaSchede([T.veicolo, { t: T.tariffa, c: 'num' }, ''], righe, T.nessun_veicolo), el('div', { class: 'azioni-modulo' }, aggiungi));
    return box;
  }

  // ---------------------------------------------- estratto conto della carta
  // Migrazioni 24-25 e funzione «leggi_estratto» (chiesto da Franco il 3/12/2026). Solo per le società
  // dove la legge lo ammette (hr.societa.estratto_soglia: Eventboost Inc, 75 $, 26 CFR 1.274-5): si carica
  // l'estratto, Claude ne legge i movimenti, la persona spunta le righe di lavoro e scrive il motivo;
  // ogni riga diventa una spesa confermata. Albergo e importi dalla soglia in su: «serve la ricevuta»,
  // che si aggiunge poi alla spesa (più file per una spesa).
  async function apriEstratti(notaPreferita) {
    let est;
    try { est = await rpc('estratti_elenco'); } catch (e) { errore(e); return; }
    const soglie = est.societa || {};
    const socs = Object.keys(soglie);
    const corpo = el('div', {});
    const pannello = el('div', { class: 'pannello largo', role: 'dialog', 'aria-modal': 'true', 'aria-label': T.ec_titolo },
      el('div', { class: 'pannello-testa' }, el('h2', {}, T.ec_titolo),
        el('button', { class: 'btn piccolo', type: 'button', onclick: chiudiPannello }, T.chiudi)),
      corpo);
    apriVelo(pannello);
    const periodoEstratto = e => (e.dal || e.al ? T.dal_al(data(e.dal || e.al), data(e.al || e.dal)) : '–');
    const coda = el('ul', { class: 'coda', hidden: true });
    const scegli = el('input', { type: 'file', accept: 'application/pdf,image/*', multiple: true, hidden: true,
      onchange: e => { const f = Array.from(e.target.files); e.target.value = ''; carica(f); } });

    // un file per estratto: si carica nella propria cartella e lo legge «leggi_estratto»
    async function carica(files) {
      if (!files.length) return;
      coda.hidden = false;
      for (const f of files) {
        const stato_ = el('span', { class: 'esito' }, T.preparo);
        coda.append(el('li', {}, el('span', { class: 'nome-file' }, f.name || T.foto), stato_));
        const esito = (t, cls) => { stato_.textContent = t; stato_.className = 'esito ' + (cls || ''); };
        let percorso = null;
        try {
          if (f.size > 30 * 1024 * 1024) throw new Error('file_troppo_grande');
          const p = await preparaFile(f);
          if (p.blob.size > 10 * 1024 * 1024) throw new Error('file_troppo_grande');
          esito(T.carico_file);
          const nome = `${profilo.persona.id}/${oggi().replace(/-/g, '')}-${casuale()}-estratto.${p.est}`;
          const { error } = await sb.storage.from(RICEVUTE).upload(nome, p.blob, { contentType: p.tipo, upsert: false });
          if (error) throw error;
          percorso = nome;
          esito(T.ec_leggo);
          const r = await funzione('leggi_estratto', { percorso });
          if (r.gia_caricato) {
            // lo stesso file era già stato caricato: la copia appena caricata non serve
            await sb.storage.from(RICEVUTE).remove([percorso]).catch(() => {});
            esito(T.ec_gia, 'attenzione');
          } else {
            esito(T.ec_letto(r.movimenti) + (r.dubbi ? ` · ${T.dubbi}: ${r.dubbi}` : ''), r.dubbi ? 'attenzione' : 'ok');
          }
          percorso = null;
        } catch (e) {
          // il file non letto non resta nella cartella (se invece l'estratto è stato salvato, il
          // database non lascia cancellare il suo file)
          if (percorso) await sb.storage.from(RICEVUTE).remove([percorso]).catch(() => {});
          esito(messaggioErrore(e), 'err');
        }
      }
      try { est = await rpc('estratti_elenco'); disegnaElenco(); } catch (e) { errore(e); }
    }

    function disegnaElenco() {
      const righe = (est.estratti || []).map(e => {
        const fatte = (e.importate || []).length;
        return el('tr', {},
          el('td', {}, el('strong', {}, e.emittente || T.ec_estratto), e.titolare ? el('span', { class: 'sotto' }, e.titolare) : null,
            e.dubbi ? el('span', { class: 'sotto attenzione' }, `${T.dubbi}: ${e.dubbi}`) : null),
          el('td', {}, periodoEstratto(e)),
          el('td', {}, T.ec_conta((e.movimenti || []).length, fatte)),
          el('td', { class: 'azioni' },
            el('button', { class: 'btn piccolo primary', type: 'button', onclick: () => righeEstratto(e) }, T.ec_scegli),
            el('button', { class: 'btn piccolo', type: 'button', onclick: () => apriRicevuta(e.file) }, T.apri),
            // con righe già in una nota l'estratto resta: è il giustificativo di quelle spese
            fatte ? null : conConferma(T.togli, T.ec_conferma_togli, async () => {
              try {
                const file = await rpc('estratto_elimina', { eid: e.id });
                if (file) await sb.storage.from(RICEVUTE).remove([file]);
                est = await rpc('estratti_elenco');
                disegnaElenco();
              } catch (x) { errore(x); }
            }, 'neg')));
      });
      metti(corpo,
        socs.map(soc => el('p', { class: 'spiega', style: 'margin:0 0 8px' },
          T.ec_spiega(nomeSocieta(soc), soldi(soglie[soc], VALUTA_SOCIETA[soc] || 'USD')))),
        el('p', { class: 'avviso-riga info', style: 'margin:0 0 12px' }, T.ec_privacy),
        el('div', { class: 'azioni-modulo', style: 'margin:0' },
          el('button', { class: 'btn primary', type: 'button', onclick: () => scegli.click() }, T.ec_scegli_file),
          el('span', { class: 'spiega', style: 'margin:0' }, T.ec_formati), scegli),
        coda,
        el('h3', { style: 'margin-top:18px' }, T.ec_elenco),
        tabella([T.ec_estratto, T.ec_periodo, T.ec_movimenti, ''], righe, T.ec_nessuno));
    }

    // le righe di un estratto: si spuntano quelle di lavoro, con categoria e motivo
    async function righeEstratto(e) {
      try { elencoNote = await rpc('note_elenco', { solo: 'mie' }); } catch (x) { errore(x); return; }
      const aperte = elencoNote.filter(x => aperta(x) && socs.includes(x.societa));
      const pred = aperte.find(x => x.id === notaPreferita) || aperte.find(x => leggiNota(x.societa) === x.id)
        || aperte.find(x => x.stato === 'bozza') || null;
      const sceltaNota = el('select', {},
        aperte.length ? el('optgroup', { label: T.note_aperte }, aperte.map(x =>
          el('option', { value: x.id, selected: !!pred && x.id === pred.id }, etichettaNota(x)))) : null,
        el('optgroup', { label: T.nuova_nota }, socs.map((s, i) =>
          el('option', { value: 'nuova:' + s, selected: !pred && i === 0 }, T.nuova_nota_in(nomeSocieta(s))))));
      const notaScelta = () => {
        const v = sceltaNota.value;
        if (v.startsWith('nuova:')) return { societa: v.slice(6), valuta: VALUTA_SOCIETA[v.slice(6)] || 'USD' };
        return aperte.find(x => x.id === v);
      };
      const pagamento = el('select', {}, ['carta_personale', 'carta_aziendale'].map(p => el('option', { value: p }, T['pag_' + p])));
      const commessa = elencoCommesse.some(c => c.attiva) ? selectCommessa('') : null;
      const fatte = new Map((e.importate || []).map(i => [Number(i.riga), i]));
      const valutaDi = m => String(m.valuta || e.valuta || '').toUpperCase();
      // importo e valuta che avrà la spesa, come in hr.spese_da_estratto: l'importo originale se è già
      // nella valuta della nota (carta in euro, spesa in dollari), altrimenti l'addebito col cambio
      const importoPer = (m, vn) => (String(m.valuta_originale || '').toUpperCase() === vn && Number(m.importo_originale) > 0
        ? { imp: Number(m.importo_originale), val: vn } : { imp: Number(m.importo), val: valutaDi(m) || vn });
      const cambiStimati = {};   // per l'etichetta «servirà la ricevuta» basta un cambio per valuta
      const msg = el('p', { class: 'msg', role: 'status' });
      const voci = (e.movimenti || []).map(m => {
        const fatta = fatte.get(Number(m.riga));
        const valida = !m.accredito && Number(m.importo) > 0 && /^\d{4}-\d{2}-\d{2}$/.test(m.data || '');
        const spenta = !!fatta || !valida;
        const v = { m, fatta, valida,
          spunta: el('input', { type: 'checkbox', disabled: spenta, 'aria-label': `${data(m.data)} ${m.descrizione || ''}` }),
          cat: el('select', { disabled: spenta, 'aria-label': T.categoria },
            CATEGORIE_SPESA.filter(c => c !== 'chilometri').map(c =>
              el('option', { value: c, selected: c === (CATEGORIE_SPESA.includes(m.categoria) && m.categoria !== 'chilometri' ? m.categoria : 'altro') },
                nomeCategoria(c)))),
          motivo: el('input', { type: 'text', maxlength: '300', disabled: spenta, placeholder: T.ec_motivo_ph, 'aria-label': T.motivo }),
          stato: el('span', { class: 'ec-stato' }) };
        const orig = m.valuta_originale && Number(m.importo_originale) > 0 && String(m.valuta_originale).toUpperCase() !== valutaDi(m)
          ? T.ec_pagati(soldi(m.importo_originale, String(m.valuta_originale).toUpperCase())) : null;
        v.riga = el('div', { class: 'ec-mov' + (spenta ? ' spenta' : '') },
          el('label', { class: 'ec-spunta' }, v.spunta),
          el('div', { class: 'ec-desc' }, el('strong', {}, m.descrizione || '–'),
            el('span', { class: 'sotto' }, [data(m.data), m.luogo, m.paese].filter(Boolean).join(' · '))),
          el('div', { class: 'ec-importo' }, el('div', { class: 'importo' }, m.importo != null ? soldi(m.importo, valutaDi(m) || 'USD') : '–'),
            orig ? el('span', { class: 'sotto' }, orig) : null),
          el('div', { class: 'ec-campi' }, v.cat, v.motivo, v.stato));
        // scrivere il motivo spunta la riga; spuntarla porta sul motivo
        v.motivo.addEventListener('input', () => { if (v.motivo.value.trim()) v.spunta.checked = true; v.motivo.classList.remove('manca'); conta(); });
        v.spunta.addEventListener('change', () => { conta(); if (v.spunta.checked && !v.motivo.value) v.motivo.focus(); });
        v.cat.addEventListener('change', etichette);
        return v;
      });
      async function etichette() {
        const n = notaScelta();
        const vn = n.valuta, soglia = Number(soglie[n.societa]);
        for (const v of voci) {
          if (v.fatta) { metti(v.stato, el('span', { class: 'chip info' }, T.ec_importata(v.fatta.numero))); continue; }
          if (!v.valida) { metti(v.stato, v.m.accredito ? el('span', { class: 'chip info' }, T.ec_accredito) : null); continue; }
          const { imp, val } = importoPer(v.m, vn);
          let inNota = val === vn ? imp : null;
          if (inNota == null) {
            const k = val + '>' + vn;
            if (!(k in cambiStimati)) cambiStimati[k] = cambioBce(e.al || oggi(), val, vn);
            const c = await cambiStimati[k];
            if (c && c.cambio) inNota = imp * c.cambio;
          }
          const serve = v.cat.value === 'hotel' || (inNota != null && inNota >= soglia);
          metti(v.stato, serve ? el('span', { class: 'chip neg' }, T.ec_serve) : null);
        }
      }
      const invia = el('button', { class: 'btn primary', type: 'button', disabled: true, onclick: () => aggiungi() }, T.ec_aggiungi(0));
      function conta() {
        const k = voci.filter(v => v.spunta.checked).length;
        invia.textContent = T.ec_aggiungi(k);
        invia.disabled = !k;
      }
      async function aggiungi() {
        const scelte = voci.filter(v => v.spunta.checked);
        voci.forEach(v => v.motivo.classList.remove('manca'));
        if (!scelte.length) { msg.textContent = T.ec_nessuna_scelta; msg.className = 'msg err'; return; }
        const senza = scelte.filter(v => !v.motivo.value.trim());
        if (senza.length) {
          senza.forEach(v => v.motivo.classList.add('manca'));
          senza[0].motivo.focus();
          msg.textContent = T.ec_mancano_motivi; msg.className = 'msg err';
          return;
        }
        invia.disabled = true; msg.textContent = T.verifico; msg.className = 'msg';
        try {
          let n = notaScelta();
          const righe = [];
          for (const v of scelte) {
            const r = { riga: v.m.riga, categoria: v.cat.value, descrizione: v.motivo.value.trim(),
              commessa_id: (commessa && commessa.value) || null };
            // il cambio del giorno della spesa, prima di creare la nota: se manca non resta una nota vuota
            const { val } = importoPer(v.m, n.valuta);
            if (val !== n.valuta) {
              const c = await cambioBce(v.m.data, val, n.valuta);
              if (!c || !(c.cambio > 0)) {
                v.motivo.classList.add('manca');
                throw Object.assign(new Error('cambio_mancante'), { testo: T.ec_cambio_riga(data(v.m.data), val) });
              }
              r.cambio = c.cambio; r.cambio_fonte = c.fonte;
            }
            righe.push(r);
          }
          if (!n.id) n = await notaNuova(n.societa);
          await rpc('spese_da_estratto', { nid: n.id, eid: e.id, righe, pagamento: pagamento.value });
          ricordaNota(n.societa, n.id);
          avviso(T.ec_aggiunte(righe.length));
          chiudiPannello();
          await mostraSezione();
          await apriNota(n.id);
        } catch (x) {
          msg.textContent = x.testo || messaggioErrore(x); msg.className = 'msg err';
          invia.disabled = false;
        }
      }
      const tutte = valore => () => {
        voci.forEach(v => { if (!v.spunta.disabled) v.spunta.checked = valore; });
        conta();
      };
      sceltaNota.addEventListener('change', etichette);
      metti(corpo,
        el('div', { style: 'margin:0 0 10px' }, el('button', { class: 'btn piccolo', type: 'button', onclick: disegnaElenco }, T.ec_torna)),
        el('p', { style: 'margin:0' }, el('strong', {}, e.emittente || T.ec_estratto),
          ' · ' + [periodoEstratto(e), e.titolare].filter(Boolean).join(' · ')),
        e.dubbi ? el('p', { class: 'avviso-riga' }, `${T.dubbi}: ${e.dubbi}`) : null,
        el('div', { class: 'modulo', style: 'margin-top:10px' }, campo(T.ec_in_nota, sceltaNota), campo(T.pagato_con, pagamento),
          commessa ? campo(T.commessa, commessa) : null),
        el('p', { class: 'spiega', style: 'margin:12px 0 6px' }, T.ec_scegli_spiega),
        el('div', { class: 'azioni-modulo', style: 'margin:0 0 4px' },
          el('button', { class: 'btn piccolo', type: 'button', onclick: tutte(true) }, T.ec_tutte),
          el('button', { class: 'btn piccolo', type: 'button', onclick: tutte(false) }, T.ec_nessuna)),
        el('div', { class: 'ec-movimenti' }, voci.map(v => v.riga)),
        el('div', { class: 'azioni-modulo' }, invia, msg));
      pannello.scrollTop = 0;
      etichette();
    }

    disegnaElenco();
  }

  // -------------------------------------------------------- una nota
  async function apriRicevuta(percorso) {
    const w = window.open('', '_blank');
    try {
      const { data: blob, error } = await sb.storage.from(RICEVUTE).download(percorso);
      if (error) throw error;
      const url = URL.createObjectURL(blob);
      if (w) w.location.href = url;
      setTimeout(() => URL.revokeObjectURL(url), 120000);
    } catch (e) { if (w) w.close(); errore(e); }
  }
  // miniatura della ricevuta (solo immagini; i PDF hanno un'etichetta)
  // (una spesa dall'estratto conto senza ricevuta apre l'estratto; «+n» = altri file della spesa)
  function miniatura(s) {
    if (!s.ricevuta) {
      if (s.estratto) return el('button', { class: 'mini estratto', type: 'button', title: T.apri_estratto, 'aria-label': T.apri_estratto,
        onclick: () => apriRicevuta(s.estratto.file) }, T.estratto_breve);
      return el('div', { class: 'mini vuota' }, s.categoria === 'chilometri' ? 'km' : T.senza_ricevuta_txt);
    }
    const altri = (s.allegati || []).length;
    const piu = () => (altri ? el('span', { class: 'piu' }, '+' + altri) : null);
    const b = el('button', { class: 'mini', type: 'button', title: T.apri_ricevuta, 'aria-label': T.apri_ricevuta,
      onclick: () => apriRicevuta(s.ricevuta) }, /\.pdf$/i.test(s.ricevuta) ? 'PDF' : '…', piu());
    if (!/\.pdf$/i.test(s.ricevuta)) {
      sb.storage.from(RICEVUTE).download(s.ricevuta).then(({ data: blob }) => {
        if (blob) metti(b, el('img', { src: URL.createObjectURL(blob), alt: '' }), piu());
      }).catch(() => {});
    }
    return b;
  }
  // tutti i file di una spesa: la ricevuta e gli altri (in commessa_estratto «allegati» sono solo i nomi)
  const fileDi = s => [s.ricevuta, ...(s.allegati || []).map(a => (a && a.file) || a)].filter(Boolean);
  // pasto con clienti o fornitori pagato in contanti: per il dipendente resta rappresentanza (esente), ma dal 2025
  // l'azienda non può dedurlo (art. 108 TUIR); il testo lo dice al posto di «non esente»
  const testoAvviso = (a, s) => (a === 'diversa_da_ricevuta' && s && s.letta && s.letta.fonte === 'estratto' ? T.avv_diversa_da_estratto
    : a === 'contanti_italia' && s && s.ospiti_esterni ? T.avv_contanti_rappresentanza : T['avv_' + a]) || a;
  const chipAvviso = (a, s) => el('span', { class: 'chip ' + (a === 'da_confermare' ? 'info'
    : a === 'doppia' || a === 'contanti_italia' || a === 'serve_ricevuta' ? 'neg' : '') }, testoAvviso(a, s));
  // trattamento fiscale delle spese nelle note della SRL (hr._fisco_spesa, migrazione 53): esente, imponibile,
  // da verificare o non rimborsata, con i motivi
  const motiviFisco = f => (f && f.motivi || []).map(m => T['fm_' + m] || m).join(', ');
  const fiscoChip = f => (f ? el('span', { class: 'chip fisco-' + f.esito, title: motiviFisco(f) || null },
    `${T['fisco_' + f.esito] || f.esito}${f.motivi && f.motivi.length ? ': ' + motiviFisco(f) : ''}`) : null);
  const fiscoTesto = f => (f ? `${T['fisco_' + f.esito] || f.esito}${f.motivi && f.motivi.length ? ' · ' + motiviFisco(f) : ''}` : '');
  // come hr._comune_norm: minuscole, senza accenti né apostrofi, senza la provincia tra parentesi
  const comuneNorm = x => String(x || '').toLowerCase().replace(/[àáâä]/g, 'a').replace(/[èéêë]/g, 'e').replace(/[ìíîï]/g, 'i')
    .replace(/[òóôö]/g, 'o').replace(/[ùúûü]/g, 'u').replace(/['’]/g, ' ').replace(/\s*\(.*\)\s*/g, ' ').replace(/\s+/g, ' ').trim();

  // Percorso in auto per il rimborso chilometrico (funzione «percorso», migrazione 53): se il servizio è attivo
  // (chiave di OpenRouteService nei segreti), una volta per sessione; altrimenti i km si scrivono a mano
  let statoPercorso = null;
  const percorsoAttivo = () => (statoPercorso = statoPercorso || funzione('percorso', { azione: 'stato' })
    .then(r => !!(r && r.attivo)).catch(() => { statoPercorso = null; return false; }));
  const KM_MI = 1.609344;
  // il viaggio di una spesa chilometrica: partenza, tappe (migrazione 54) e arrivo, in ordine
  const itinerario = x => [x.partenza, ...(x.tappe || []).map(t => (typeof t === 'string' ? t : t.nome)), x.arrivo].map(y => y || '').join(' → ');
  // la piantina: tessere di OpenStreetMap e la linea del percorso in un SVG che si adatta alla larghezza
  // (nessuna libreria). Le tessere arrivano da tile.openstreetmap.org, con l'attribuzione richiesta.
  function mappaPercorso(p) {
    const W = 640, H = 300, MARGINE = 30, TS = 256, NS = 'http://www.w3.org/2000/svg';
    const sv = (tag, attrs) => { const x = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) x.setAttribute(k, v); return x; };
    const punti = (p.linea && p.linea.length > 1 ? p.linea : [p.da, p.a]).filter(x => Array.isArray(x) && x.length === 2);
    const px = (lat, lon, z) => {
      const n = TS * 2 ** z, sn = Math.sin(Math.max(-85, Math.min(85, lat)) * Math.PI / 180);
      return [(lon + 180) / 360 * n, (0.5 - Math.log((1 + sn) / (1 - sn)) / (4 * Math.PI)) * n];
    };
    const ambito = z => { const xy = punti.map(([la, lo]) => px(la, lo, z)), xs = xy.map(q => q[0]), ys = xy.map(q => q[1]);
      return { xy, x1: Math.min(...xs), x2: Math.max(...xs), y1: Math.min(...ys), y2: Math.max(...ys) }; };
    let z = 16, b = ambito(z);
    while (z > 2 && (b.x2 - b.x1 > W - 2 * MARGINE || b.y2 - b.y1 > H - 2 * MARGINE)) b = ambito(--z);
    const x0 = (b.x1 + b.x2) / 2 - W / 2, y0 = (b.y1 + b.y2) / 2 - H / 2, giro = 2 ** z;
    const svg = sv('svg', { viewBox: `0 0 ${W} ${H}`, class: 'mappa', role: 'img', 'aria-label': T.mappa_titolo(itinerario(p)) });
    for (let tx = Math.floor(x0 / TS); tx <= Math.floor((x0 + W) / TS); tx++) {
      for (let ty = Math.max(0, Math.floor(y0 / TS)); ty <= Math.min(giro - 1, Math.floor((y0 + H) / TS)); ty++) {
        svg.append(sv('image', { href: `https://tile.openstreetmap.org/${z}/${((tx % giro) + giro) % giro}/${ty}.png`,
          x: tx * TS - x0, y: ty * TS - y0, width: TS, height: TS }));
      }
    }
    const linea = b.xy.map(q => `${(q[0] - x0).toFixed(1)},${(q[1] - y0).toFixed(1)}`).join(' ');
    svg.append(sv('polyline', { points: linea, class: 'mappa-alone' }), sv('polyline', { points: linea, class: 'mappa-linea' }));
    const segno = (q, c) => sv('circle', { cx: (q[0] - x0).toFixed(1), cy: (q[1] - y0).toFixed(1), r: 7, class: c });
    // le tappe con il loro numero; se il giro si chiude dove è partito, la partenza si vede dentro l'arrivo
    (p.tappe || []).forEach((x, i) => {
      const q = px(Number(x.lat), Number(x.lon), z), num_ = sv('text', { x: (q[0] - x0).toFixed(1), y: (q[1] - y0 + 3.7).toFixed(1), class: 'mappa-num' });
      num_.textContent = String(i + 1);
      const c = segno(q, 'mappa-tappa');
      c.setAttribute('r', 8.5);
      svg.append(c, num_);
    });
    const qa = b.xy[0], qb = b.xy[b.xy.length - 1], da = segno(qa, 'mappa-da'), a = segno(qb, 'mappa-a');
    if (Math.hypot(qa[0] - qb[0], qa[1] - qb[1]) < 8) { a.setAttribute('r', 10); da.setAttribute('r', 4.5); }
    svg.append(a, da);
    return el('figure', { class: 'mappa-box' }, svg,
      el('figcaption', {}, '© ', el('a', { href: 'https://www.openstreetmap.org/copyright', target: '_blank', rel: 'noopener' }, 'OpenStreetMap'),
        ' · OpenRouteService'));
  }
  // conferma della tariffa chilometrica di un veicolo (ufficio personale, migrazione 53)
  function confermaTariffa(v, dopo) {
    const t = el('input', { type: 'number', step: '0.0001', min: '0.0001', max: '9.9999', value: v.tariffa_proposta ?? v.tariffa ?? '',
      'aria-label': T.tariffa_proposta_lbl });
    return el('div', { class: 'azioni-modulo riga-tariffa', style: 'margin:4px 0' },
      el('span', {}, el('strong', {}, `${v.persona ? v.persona + ' · ' : ''}${v.descrizione}${v.targa ? ' · ' + v.targa : ''}`),
        el('span', { class: 'sotto' }, [v.tariffa != null && v.tariffa_proposta != null ? T.tariffa_attuale(`${num4(v.tariffa)} ${v.valuta}/${v.unita}`) : null,
          Number(v.spese_in_attesa) ? T.spese_in_attesa_n(Number(v.spese_in_attesa)) : null].filter(Boolean).join(' · '))),
      t, el('span', {}, `${v.valuta}/${v.unita}`),
      el('button', { class: 'btn piccolo primary', type: 'button', onclick: async e => {
        e.target.disabled = true;
        try {
          const r = await rpc('veicolo_conferma', { vid: v.id, tariffa: t.value });
          avviso(T.tariffa_confermata_ok(Number(r && r.ricalcolate) || 0));
          await contaDaDecidere();
          await dopo();
        } catch (x) { errore(x); e.target.disabled = false; }
      } }, T.conferma_tariffa));
  }

  async function apriNota(id, opz) {
    opz = opz || {};
    let n, veicoli = [], ammesseNote = [], trasferte = [], tariffeNota = [];
    try {
      n = await rpc('nota_dettaglio', { nid: id });
      // migrazione 53: le proprie trasferte (per legare la nota) e, per chi approva, le tariffe da confermare
      if (n.modificabile) trasferte = await rpc('trasferte_elenco').catch(() => []);
      if (n.puoi_decidere && n.spese.some(s => s.categoria === 'chilometri' && !s.tariffa_confermata)) {
        tariffeNota = (await rpc('veicoli_da_confermare').catch(() => [])).filter(v => n.spese.some(s => s.veicolo_id === v.id));
      }
      // l'elenco dei colleghi serve solo a scegliere i «Colleghi presenti»: se manca, si scrivono a mano
      if (n.modificabile) [veicoli, ammesseNote, elencoColleghi] = await Promise.all([rpc('veicoli_elenco'), rpc('note_societa'),
        rpc('colleghi_elenco').catch(() => [])]);
      if (n.modificabile || gestore()) elencoCommesse = await rpc('commesse_elenco');
    } catch (e) { errore(e); return; }
    // sposta una spesa in un'altra nota aperta (anche della stessa società) o in una nuova,
    // con il cambio verso la valuta di quella nota (migrazione 23); si resta in questa nota
    const sposta = async (s, dove) => {
      try {
        const nuova = dove.startsWith('nuova:') ? dove.slice(6) : null;
        let arrivo = nuova ? null : (await rpc('note_elenco', { solo: 'mie' })).find(x => x.id === dove);
        if (!nuova && !arrivo) throw new Error('non_autorizzato');
        // il cambio prima di creare la nota: se manca per una spesa confermata non resta una nota vuota
        const valuta = arrivo ? arrivo.valuta : VALUTA_SOCIETA[nuova] || 'EUR';
        const c = s.valuta && s.valuta !== valuta ? (await cambioBce(s.data, s.valuta, valuta)) || {} : {};
        if (s.confermata && s.valuta && s.valuta !== valuta && !(c.cambio > 0)) throw new Error('cambio_mancante');
        if (nuova) arrivo = await notaNuova(nuova);
        await rpc('spesa_sposta_in', { sid: s.id, nid: arrivo.id, cambio: c.cambio || null, cambio_fonte: c.fonte || null });
        avviso(T.spostata(arrivo.titolo || nomeSocieta(arrivo.societa)));
        await aggiorna();
      } catch (e) { errore(e); }
    };
    // ricevute aggiunte da qui vanno in questa nota: le foto passano dal ritaglio (che chiude
    // questo pannello), poi la nota si riapre e mostra il caricamento
    const caricaQui = async f => {
      const pronti = await controllaFoto(f);
      if (pronti && pronti.length) apriNota(id, { carica: pronti });
      else if (!document.body.contains(pannello)) apriNota(id);
    };
    const aggiorna = async o => {
      await contaDaDecidere();
      await mostraSezione();
      if (o !== false) await apriNota(id, o);
    };
    const tot = n.spese.reduce((a, s) => a + Number(s.importo_nota || 0), 0);
    const rimb = n.spese.filter(s => s.rimborsabile).reduce((a, s) => a + Number(s.importo_nota || 0), 0);
    const daConfermare = n.spese.filter(s => !s.confermata).length;
    // note della SRL: quanto del rimborso è imponibile per il dipendente (migrazione 53)
    const conFisco = n.societa_paese === 'IT' && n.spese.some(s => s.fisco);
    const imponibile = n.spese.reduce((a, s) => a + Number((s.fisco && s.fisco.imponibile) || 0), 0);
    const corpo = el('div', {});
    const pannello = el('div', { class: 'pannello largo', role: 'dialog', 'aria-modal': 'true', 'aria-label': n.titolo },
      el('div', { class: 'pannello-testa' },
        el('div', {}, el('h2', {}, n.titolo), el('span', { class: 'sotto' },
          [T.nota_n(n.numero), n.mia ? null : n.persona, nomeSocieta(n.societa_id)].filter(Boolean).join(' · '))),
        el('button', { class: 'btn piccolo', type: 'button', onclick: chiudiPannello }, T.chiudi)),
      corpo);
    apriVelo(pannello);

    // --- riepilogo e azioni
    const azioni = el('div', { class: 'azioni-modulo' });
    const msg = el('p', { class: 'msg', role: 'status' });
    const esegui = (fn, ok) => async () => {
      try { await fn(); if (ok) avviso(ok); await aggiorna(); } catch (e) { msg.textContent = messaggioErrore(e); msg.className = 'msg err'; }
    };
    const codaNota = el('div', { hidden: true });
    if (n.modificabile) {
      const scegliQui = el('input', { type: 'file', accept: 'application/pdf,image/*', multiple: true, hidden: true,
        onchange: e => { const f = Array.from(e.target.files); e.target.value = ''; caricaQui(f); } });
      azioni.append(
        el('button', { class: 'btn', type: 'button', onclick: () => scegliQui.click() }, T.aggiungi_ricevute), scegliQui,
        el('button', { class: 'btn', type: 'button', onclick: () => apriFotocamera(caricaQui) }, T.scatta),
        el('button', { class: 'btn', type: 'button', onclick: () => apriNota(id, { nuova: 'manuale' }) }, T.aggiungi_spesa),
        el('button', { class: 'btn', type: 'button', onclick: () => apriNota(id, { nuova: 'chilometri' }) }, T.rimborso_km),
        el('button', { class: 'btn primary', type: 'button', disabled: !n.spese.length || daConfermare > 0,
          title: daConfermare ? T.invia_aiuto : null,
          onclick: esegui(() => rpc('nota_invia', { nid: id }), T.nota_inviata_ok) }, T.invia_nota));
      if (n.stato === 'bozza' && !n.inviata_il) {
        azioni.append(conConferma(T.elimina_bozza, T.conferma_elimina, async () => {
          try {
            const ric = await rpc('nota_elimina', { nid: id });
            if (ric.length) await sb.storage.from(RICEVUTE).remove(ric);
            chiudiPannello();
            avviso(T.salvato);
            elencoNote = [];
            await aggiorna(false);
          } catch (e) { msg.textContent = messaggioErrore(e); msg.className = 'msg err'; }
        }, 'neg'));
      }
    }
    if (n.mia && n.stato === 'inviata') {
      azioni.append(el('button', { class: 'btn', type: 'button', onclick: esegui(() => rpc('nota_ritira', { nid: id }), T.salvato) }, T.ritira_nota));
    }
    azioni.append(
      el('button', { class: 'btn', type: 'button', disabled: !n.spese.length, onclick: () => csvNota(n) }, T.scarica_csv),
      el('button', { class: 'btn', type: 'button', disabled: !n.spese.length, onclick: () => stampaNota(n) }, T.stampa));
    const titolo = el('input', { type: 'text', value: n.titolo, maxlength: '120', disabled: !n.modificabile, 'aria-label': T.titolo_doc });
    // la trasferta della nota (migrazione 53): le spese fuori dalle sue date vengono segnalate
    const trasfOpz = [...trasferte];
    if (n.trasferta && !trasfOpz.some(t => t.id === n.trasferta.id)) trasfOpz.unshift(n.trasferta);
    const trasfTesto = t => `${t.luogo} · ${T.dal_al(data(t.dal), data(t.al))}${t.evento ? ' · ' + t.evento : ''}`;
    const sceltaTrasf = n.modificabile && trasfOpz.length ? el('select', { onchange: e => rpc('nota_trasferta', { nid: id, trasferta: e.target.value || null })
      .then(() => { avviso(T.trasferta_salvata); return aggiorna(); }).catch(errore) },
      el('option', { value: '' }, T.nessuna_trasferta),
      trasfOpz.map(t => el('option', { value: t.id, selected: !!n.trasferta && t.id === n.trasferta.id }, trasfTesto(t)))) : null;
    if (n.modificabile) titolo.addEventListener('change', () => rpc('nota_salva', { nid: id, titolo: titolo.value })
      .then(() => avviso(T.salvato)).catch(errore));
    corpo.append(el('div', { class: 'card' },
      el('div', { class: 'riepilogo-nota' },
        el('div', {}, statoNota(n.stato),
          n.inviata_il ? el('span', { class: 'sotto' }, T.inviata_il_d(data(n.inviata_il))) : null),
        el('div', { class: 'cifra' }, el('span', { class: 'sotto' }, T.totale), soldi(tot, n.valuta)),
        el('div', { class: 'cifra' }, el('span', { class: 'sotto' }, T.rimborsabile), soldi(rimb, n.valuta)),
        conFisco ? el('div', { class: 'cifra' }, el('span', { class: 'sotto' }, T.imponibile_busta), soldi(imponibile, n.valuta)) : null,
        el('div', { class: 'cifra' }, el('span', { class: 'sotto' }, T.spese_col), String(n.spese.length))),
      n.modificabile ? campo(T.titolo_doc, titolo) : null,
      sceltaTrasf ? campo(T.trasferta_nota, sceltaTrasf) : n.trasferta ? el('p', { class: 'spiega', style: 'margin:10px 0 0' },
        el('strong', {}, T.trasferta_nota + ': '), trasfTesto(n.trasferta)) : null,
      conFisco ? el('p', { class: 'spiega', style: 'margin:10px 0 0' }, T.fisco_spiega) : null,
      n.nota_decisione || n.decisa_il ? el('p', { class: 'letto', style: 'margin-top:12px' },
        n.decisa_il ? el('strong', {}, T.decisione_di(n.decisa_da_nome || '', data(n.decisa_il))) : null,
        n.nota_decisione ? ' — ' + n.nota_decisione : null) : null,
      n.stato === 'rimborsata' ? el('p', { class: 'spiega' },
        T.rimborsata_d(data(n.rimborsata_il), T['modo_' + n.rimborso_modo] || n.rimborso_modo, n.rimborso_nota || '')) : null,
      n.stato === 'approvata' && n.rimborso_modo ? el('p', { class: 'spiega' }, T.rimborso_previsto(T['modo_' + n.rimborso_modo])) : null,
      n.tornata_il ? el('p', { class: 'spiega' }, T.tornata_d(data(n.tornata_il), n.tornata_da_nome || '', n.tornata_motivo || '')) : null,
      azioni, msg, codaNota));
    if (opz.carica) caricaRicevute(opz.carica, async () => ({ id, valuta: n.valuta, societa: n.societa_id }), codaNota, () => aggiorna(), null);

    // --- chi approva
    if (n.puoi_decidere) {
      const motivo = el('textarea', { maxlength: '500', 'aria-label': T.motivo_nota });
      const decidiNota = esito => esegui(() => rpc('nota_decidi', { nid: id, esito, motivo: motivo.value || null }),
        T.nota_decisa(T['nota_' + esito]));
      corpo.append(el('div', { class: 'card' }, el('h3', {}, T.decisione),
        el('p', { class: 'spiega', style: 'margin:2px 0 8px' }, n.mia ? T.decidi_propria : T.decidi_spiega),
        tariffeNota.length ? el('div', { class: 'avviso-riga' }, el('p', { style: 'margin:0 0 4px' }, T.tariffa_prima_di_approvare),
          tariffeNota.map(v => confermaTariffa(v, () => aggiorna()))) : null,
        campo(T.motivo_nota, motivo),
        el('div', { class: 'azioni-modulo' },
          el('button', { class: 'btn pos', type: 'button', onclick: decidiNota('approvata') }, T.approva_nota),
          el('button', { class: 'btn', type: 'button', onclick: decidiNota('da_correggere') }, T.correggi_nota),
          el('button', { class: 'btn neg', type: 'button', onclick: decidiNota('respinta') }, T.respingi_nota))));
    }
    if (n.puoi_rimborsare) {
      const quando = el('input', { type: 'date', value: oggi(), required: true });
      const modo = el('select', {}, ['busta_paga', 'bonifico', 'altro'].map(m =>
        el('option', { value: m, selected: m === n.rimborso_modo }, T['modo_' + m])));
      const nota = el('input', { type: 'text', maxlength: '200' });
      corpo.append(el('div', { class: 'card' }, el('h3', {}, T.rimborso),
        el('div', { class: 'modulo', style: 'margin-top:8px' }, campo(T.rimborsata_il, quando), campo(T.modo, modo),
          campo(T.nota_rimborso, nota, null, 'largo')),
        el('div', { class: 'azioni-modulo' }, el('button', { class: 'btn primary', type: 'button',
          onclick: esegui(() => rpc('nota_rimborsata', { nid: id, quando: quando.value, modo: modo.value, nota: nota.value || null }),
            T.salvato) }, T.segna_rimborsata))));
    }

    // --- tornare indietro su un passaggio fatto per errore (migrazione 14), sempre con un motivo
    if (n.puoi_tornare) {
      const motivo = el('input', { type: 'text', maxlength: '500', placeholder: T.motivo_ritorno, 'aria-label': T.motivo_ritorno });
      const busta = n.rimborso_modo === 'busta_paga' && ['approvata', 'rimborsata'].includes(n.stato);
      corpo.append(el('details', { class: 'card torna' }, el('summary', {}, T.torna_indietro),
        el('p', { class: 'spiega', style: 'margin:8px 0' }, T['torna_' + n.stato]),
        busta ? el('p', { class: 'avviso-riga neg' }, T.avvisa_consulente) : null,
        el('div', { class: 'azioni-modulo' }, el('label', { class: 'campo', style: 'flex:1' }, motivo),
          conConferma(T.torna_indietro, T.conferma_ritorno, async () => {
            if (!motivo.value.trim()) { avviso(T.err_motivo_mancante, true); motivo.focus(); return; }
            await esegui(() => rpc('nota_torna_indietro', { nid: id, motivo: motivo.value }), T.nota_tornata)();
          }, 'neg'))));
    }

    // --- spese
    const boxModulo = el('div', {});
    const spese = el('div', { class: 'card' }, el('h3', {}, T.spese_col),
      n.spese.length ? null : el('p', { class: 'vuoto' }, T.nessuna_spesa),
      n.spese.map(s => {
        const importi = [soldi(s.importo, s.valuta)];
        if (s.valuta && s.valuta !== n.valuta && s.importo_nota != null) importi.push(soldi(s.importo_nota, n.valuta));
        const riga = el('div', { class: 'spesa' + (s.da_correggere ? ' segnata' : '') },
          miniatura(s),
          el('div', {},
            el('strong', {}, s.descrizione || s.esercente || T.da_completare),
            el('span', { class: 'sotto' }, [data(s.data), nomeCategoria(s.categoria),
              s.categoria === 'chilometri' ? `${num(s.km)} ${s.unita || 'km'}${s.andata_ritorno ? ' (' + T.andata_ritorno.toLowerCase() + ')' : ''}`
                + ` · ${itinerario(s)}` : [s.esercente, s.citta].filter(Boolean).join(', '),
              s.paese, s.pagato_con && s.categoria !== 'chilometri' ? T['pag_' + s.pagato_con] : null].filter(Boolean).join(' · ')),
            s.estratto ? el('span', { class: 'sotto' }, T.da_estratto(s.estratto.emittente, s.estratto.riga)) : null,
            (s.ospiti_interni || s.ospiti_esterni || s.cliente) ? el('span', { class: 'sotto' },
              [s.ospiti_interni ? `${T.ospiti_interni}: ${s.ospiti_interni}` : null,
               s.ospiti_esterni ? `${T.ospiti_esterni}: ${s.ospiti_esterni}` : null,
               s.cliente ? `${T.cliente}: ${s.cliente}` : null].filter(Boolean).join(' · ')) : null,
            s.commessa ? el('span', { class: 'sotto' }, `${T.commessa}: ${s.commessa}` + (s.rifatturabile ? '' : ` · ${T.non_rifatturabile}`)) : null,
            s.iva_righe || s.importo_esente ? el('span', { class: 'sotto' }, `${T.iva_col} ${ivaTesto(s.iva_righe, s.valuta, s.importo_esente)}`)
              : s.iva != null ? el('span', { class: 'sotto' }, `${T.iva_col} ${soldi(s.iva, s.valuta)}`) : null,
            el('div', {}, (s.avvisi || []).map(a => chipAvviso(a, s)), fiscoChip(s.fisco)),
            s.commento ? el('p', { class: 'commento' }, (s.da_correggere ? T.da_correggere_txt + ': ' : '') + s.commento) : null),
          el('div', { class: 'destra' },
            el('div', { class: 'importo' }, importi[0]), importi[1] ? el('span', { class: 'sotto' }, '= ' + importi[1]) : null,
            s.rimborsabile ? null : el('span', { class: 'sotto' }, T.non_rimborsabile),
            el('div', { class: 'bottoni' },
              n.modificabile ? el('button', { class: 'btn piccolo' + (s.confermata ? '' : ' primary'), type: 'button',
                onclick: () => apriNota(id, { spesa: s.id }) }, s.confermata ? T.modifica : T.controlla) : null,
              !n.modificabile && gestore() && elencoCommesse.length ? el('button', { class: 'btn piccolo', type: 'button', onclick: () => {
                const sc = selectCommessa(s.commessa_id || '');
                const rf = el('input', { type: 'checkbox', checked: s.rifatturabile !== false });
                riga.append(el('div', { class: 'azioni-modulo', style: 'grid-column:1 / -1;margin-top:4px' }, sc,
                  el('label', { class: 'campo spunta' }, rf, T.rifatturabile_lbl),
                  el('button', { class: 'btn piccolo primary', type: 'button',
                    onclick: esegui(() => rpc('spesa_commessa', { sid: s.id, cid: sc.value || null, rifatturabile: rf.checked }), T.salvato) },
                    T.salva_btn)));
              } }, T.commessa) : null,
              n.modificabile ? el('button', { class: 'btn piccolo', type: 'button', onclick: async () => {
                if (riga.querySelector('.sposta-riga')) return;
                let mie;
                try { mie = (await rpc('note_elenco', { solo: 'mie' })).filter(x => aperta(x) && x.id !== id); } catch (e) { errore(e); return; }
                const piu = ammesseNote.length > 1;
                const scelta = el('select', { class: 'filtro', 'aria-label': T.sposta_in },
                  mie.length ? el('optgroup', { label: T.note_aperte }, mie.map(x =>
                    el('option', { value: x.id }, (piu && !(x.titolo || '').includes(nomeSocieta(x.societa)) ? nomeSocieta(x.societa) + ' · ' : '') + etichettaNota(x)))) : null,
                  el('optgroup', { label: T.nuova_nota }, ammesseNote.map(x => el('option', { value: 'nuova:' + x }, T.nuova_nota_in(nomeSocieta(x))))));
                riga.append(el('div', { class: 'azioni-modulo sposta-riga', style: 'grid-column:1 / -1;margin-top:4px' },
                  el('span', { class: 'spiega', style: 'margin:0' }, T.sposta_in), scelta,
                  el('button', { class: 'btn piccolo primary', type: 'button', onclick: () => sposta(s, scelta.value) }, T.sposta)));
              } }, T.sposta) : null,
              n.modificabile ? conConferma(T.togli_spesa, T.conferma_togli_spesa, async () => {
                try {
                  const ric = await rpc('spesa_togli', { sid: s.id });
                  const via = [ric, ...fileDi(s).slice(1)].filter(Boolean);
                  if (via.length) await sb.storage.from(RICEVUTE).remove(via);
                  await aggiorna();
                } catch (e) { errore(e); }
              }, 'neg') : null,
              n.puoi_decidere ? el('button', { class: 'btn piccolo', type: 'button', onclick: () => {
                if (s.da_correggere) { esegui(() => rpc('spesa_segnala', { sid: s.id, da_correggere: false, commento: null }))(); return; }
                const c = el('input', { type: 'text', maxlength: '500', placeholder: T.commento_ph, 'aria-label': T.commento_ph });
                const box = el('div', { class: 'azioni-modulo' }, el('label', { class: 'campo', style: 'flex:1' }, c),
                  el('button', { class: 'btn piccolo', type: 'button',
                    onclick: esegui(() => rpc('spesa_segnala', { sid: s.id, da_correggere: true, commento: c.value })) }, T.segnala));
                riga.append(box); c.focus();
              } }, s.da_correggere ? T.togli_segno : T.segnala) : null)));
        return riga;
      }));
    corpo.append(boxModulo, spese);

    // --- modulo di una spesa (nuova o da controllare)
    const daAprire = opz.spesa ? n.spese.find(s => s.id === opz.spesa)
      : opz.nuova ? { categoria: opz.nuova === 'chilometri' ? 'chilometri' : '', valuta: n.valuta, commessa_id: opz.commessa || null } : null;
    if (daAprire && n.modificabile) {
      const prossima = n.spese.find(x => !x.confermata && x.id !== daAprire.id);
      boxModulo.append(moduloSpesa(n, daAprire, veicoli, () => aggiorna(prossima ? { spesa: prossima.id } : undefined),
        () => metti(boxModulo, )));
      boxModulo.scrollIntoView({ block: 'start' });
    } else if (!daAprire && n.modificabile && daConfermare) {
      // si parte dalla prima spesa da controllare
      const prima = n.spese.find(s => !s.confermata);
      boxModulo.append(el('div', { class: 'card evidenza' }, el('p', { style: 'margin:0 0 8px' }, T.da_controllare_spiega(daConfermare)),
        el('button', { class: 'btn primary', type: 'button', onclick: () => apriNota(id, { spesa: prima.id }) }, T.controlla_prima)));
    }
  }

  // «Colleghi presenti»: si scelgono da un elenco (migrazione 19). Il campo resta testo, nomi separati da
  // virgola come prima; chi non è in elenco si aggiunge con «Un altro nome…». Chi compila la nota non è in elenco.
  let elencoColleghi = [];
  function sceltaColleghi(nascosto) {
    const mio = profilo.persona && profilo.persona.id;
    let scelti = (nascosto.value || '').split(',').map(x => x.trim()).filter(Boolean);
    const box = el('div', { class: 'colleghi' });
    const msg = el('span', { class: 'aiuto errore', role: 'alert' });
    const sel = el('select', { 'aria-label': T.aggiungi_collega });
    const altro = el('input', { type: 'text', maxlength: '80', placeholder: T.altro_collega_ph, 'aria-label': T.altro_collega });
    altro.hidden = true;
    const salva = nuovi => {
      const testo = nuovi.join(', ');
      if (testo.length > 300) { msg.textContent = T.colleghi_troppi; return false; }
      scelti = nuovi; nascosto.value = testo; msg.textContent = '';
      nascosto.dispatchEvent(new Event('input'));
      disegna();
      return true;
    };
    const aggiungiAltro = () => {
      const v = altro.value.replace(/,/g, ' ').replace(/\s+/g, ' ').trim();
      if (!v) { altro.hidden = true; return; }
      if (scelti.includes(v) || salva([...scelti, v])) { altro.value = ''; altro.hidden = true; }
    };
    altro.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); aggiungiAltro(); sel.focus(); } });
    altro.addEventListener('blur', aggiungiAltro);
    sel.addEventListener('change', () => {
      const v = sel.value;
      sel.value = '';
      if (v === '*') { altro.hidden = false; altro.focus(); } else if (v) salva([...scelti, v]);
    });
    function disegna() {
      const liberi = elencoColleghi.filter(c => c.id !== mio && !scelti.includes(`${c.nome} ${c.cognome}`));
      metti(sel, el('option', { value: '' }, T.aggiungi_collega),
        liberi.map(c => el('option', { value: `${c.nome} ${c.cognome}` }, `${c.cognome} ${c.nome}`)),
        el('option', { value: '*' }, T.altro_collega));
      metti(box, scelti.map((nome, i) => el('span', { class: 'collega' }, nome,
        el('button', { type: 'button', 'aria-label': `${T.togli} ${nome}`,
          onclick: () => salva(scelti.filter((_, j) => j !== i)) }, '×'))), sel, altro);
    }
    disegna();
    return el('div', { class: 'campo' }, el('span', {}, T.ospiti_interni), box, msg, nascosto);
  }

  // le tappe tra partenza e arrivo di un rimborso chilometrico (come hr._tappe e la funzione «percorso»)
  const MAX_TAPPE = 8;
  let nLuogo = 0;
  function moduloSpesa(n, s, veicoli, dopo, chiudi) {
    let l = s.letta || null, lettaNuova = null;
    let fileSpesa = fileDi(s), fileCambiati = false;
    // IVA per aliquota: una riga per aliquota (imponibile e imposta); l'IVA totale ne è la somma
    let righe = (s.iva_righe || []).map(r => Object.assign({}, r));
    const campoIndirizzo = v => el('input', { type: 'text', id: 'luogo-' + (++nLuogo), value: v || '', maxlength: '200',
      placeholder: T.indirizzo_ph, list: `luogo-${nLuogo}-lista`, autocomplete: 'off' });
    const boxIva = el('div', { class: 'iva-righe largo' });
    const f = {
      data: el('input', { type: 'date', value: s.data || '', required: true, max: oggi() }),
      categoria: el('select', { required: true }, el('option', { value: '' }, '–'),
        CATEGORIE_SPESA.map(c => el('option', { value: c, selected: c === s.categoria }, nomeCategoria(c)))),
      descrizione: el('input', { type: 'text', value: s.descrizione || '', maxlength: '300', required: true, placeholder: T.motivo_ph }),
      esercente: el('input', { type: 'text', value: s.esercente || '', maxlength: '120' }),
      // la città: quella della spesa, altrimenti il luogo del movimento dell'estratto conto (se la spesa viene da lì)
      citta: el('input', { type: 'text', maxlength: '80',
        value: s.citta || (s.estratto && s.estratto.movimento && s.estratto.movimento.luogo) || '' }),
      paese: el('input', { type: 'text', value: s.paese || paeseSocieta(n.societa_id) || '', maxlength: '2', list: 'lista-paesi',
        autocapitalize: 'characters', pattern: '[A-Za-z]{2}' }),
      importo: el('input', { type: 'number', step: '0.01', value: s.importo ?? '' }),
      valuta: el('input', { type: 'text', value: s.valuta || n.valuta, maxlength: '3', list: 'lista-valute',
        autocapitalize: 'characters', pattern: '[A-Za-z]{3}' }),
      cambio: el('input', { type: 'number', step: '0.000001', min: '0', value: s.cambio && Number(s.cambio) !== 1 ? s.cambio : '' }),
      iva: el('input', { type: 'number', step: '0.01', value: s.iva ?? '' }),
      esente: el('input', { type: 'number', step: '0.01', min: '0', value: s.importo_esente ?? '', placeholder: T.esente_ph }),
      pagato: el('select', {}, el('option', { value: '' }, '–'),
        PAGAMENTI.map(p => el('option', { value: p, selected: p === s.pagato_con }, T['pag_' + p]))),
      interni: el('input', { type: 'hidden', value: s.ospiti_interni || '' }),
      esterni: el('input', { type: 'text', value: s.ospiti_esterni || '', maxlength: '300' }),
      cliente: el('input', { type: 'text', value: s.cliente || '', maxlength: '120' }),
      commessa: selectCommessa(s.commessa_id || ''),
      rifatt: el('input', { type: 'checkbox', checked: s.rifatturabile !== false }),
      veicolo: el('select', {}, veicoli.filter(v => v.attivo || v.id === s.veicolo_id).map(v =>
        el('option', { value: v.id, selected: v.id === s.veicolo_id }, `${v.descrizione}${v.targa ? ' · ' + v.targa : ''}`))),
      partenza: campoIndirizzo(s.partenza),
      arrivo: campoIndirizzo(s.arrivo),
      // la distanza di sola andata; con «Andata e ritorno» la spesa vale il doppio (migrazione 53). Con le tappe
      // è quella di tutto il viaggio e «Andata e ritorno» non c'è (migrazione 54)
      km: el('input', { type: 'number', step: '0.1', min: '0.1',
        value: s.km != null ? (s.andata_ritorno ? Math.round(Number(s.km) / 2 * 100) / 100 : s.km) : '' }),
      ar: el('input', { type: 'checkbox', checked: !!s.andata_ritorno }),
    };
    let fonte = s.cambio_fonte || null;
    const cCambio = campo('', f.cambio);
    const cOspiti = [sceltaColleghi(f.interni), campo(T.ospiti_esterni, f.esterni)];
    const normali = [campo(T.esercente, f.esercente), campo(T.citta, f.citta), campo(T.paese, f.paese), campo(T.importo, f.importo),
      campo(T.valuta, f.valuta), cCambio, campo(T.iva, f.iva), campo(T.pagato_con, f.pagato)];
    // percorso in auto (funzione «percorso», migrazione 53): indirizzi con i suggerimenti, «Calcola il percorso»
    // riempie i km e mostra la piantina; senza il servizio i km si scrivono a mano.
    // Migrazione 54: più destinazioni nello stesso viaggio. I luoghi sono in ordine: partenza, tappe, arrivo.
    const veicolo = () => veicoli.find(v => v.id === f.veicolo.value);
    let tappe = (s.tappe || []).map(campoIndirizzo);
    const luoghi = () => [f.partenza, ...tappe, f.arrivo];
    const nomi = () => luoghi().map(i => i.value.trim());
    let percorso = s.percorso || null;
    let percorsoDi = percorso ? JSON.stringify([s.partenza, ...(s.tappe || []), s.arrivo].map(x => (x || '').trim())) : null;
    let conPercorso = false;
    // le coordinate degli indirizzi già trovati (un suggerimento scelto, un percorso calcolato): non si ricercano
    const trovati = new Map();
    const ricorda = p => [{ nome: p.partenza, punto: p.da }, ...(p.tappe || []).map(x => ({ nome: x.nome, punto: [Number(x.lat), Number(x.lon)] })),
      { nome: p.arrivo, punto: p.a }].forEach(x => trovati.set((x.nome || '').trim(), x.punto));
    if (percorso) ricorda(percorso);
    const punto = i => trovati.get(i.value.trim()) || null;
    const percorsoValido = () => !!percorso && percorsoDi === JSON.stringify(nomi());
    const inUnita = km => { const v = veicolo(); return v && v.unita === 'mi' ? km / KM_MI : km; };
    const kmPercorso = () => Math.round(inUnita(Number(percorso.km)) * 10) / 10;
    const unitaV = () => (veicolo() || {}).unita || 'km';
    const statoP = el('span', { class: 'aiuto', role: 'status' });
    const boxTratte = el('ol', { class: 'tratte', hidden: true });
    const boxMappa = el('div', {});
    const boxLuoghi = el('div', { class: 'itinerario largo' });
    const bCalcola = el('button', { class: 'btn', type: 'button', hidden: true }, T.calcola_percorso);
    const cKm = campo(T.km_tratta, f.km);
    const cAr = el('label', { class: 'campo spunta' }, f.ar, T.andata_ritorno);
    const disegnaPercorso = () => {
      bCalcola.hidden = !conPercorso;
      const ok = percorsoValido(), tratte = (ok && tappe.length && percorso.tratte) || [];
      if (ok) { statoP.textContent = (tappe.length ? T.percorso_giro : T.percorso_calcolato)(num(inUnita(Number(percorso.km))), unitaV()); statoP.className = 'aiuto'; }
      else if (percorso) { statoP.textContent = T.percorso_cambiato; statoP.className = 'aiuto attenzione'; }
      else { statoP.textContent = conPercorso ? '' : T.percorso_manuale; statoP.className = 'aiuto'; }
      // i km di ogni tratto: da un luogo al successivo
      const v = nomi();
      boxTratte.hidden = !tratte.length;
      metti(boxTratte, ...tratte.map((k, i) => el('li', {}, el('span', {}, `${v[i]} → ${v[i + 1]}`), el('strong', {}, `${num(inUnita(Number(k)))} ${unitaV()}`))));
      if (!ok) { metti(boxMappa, ); delete boxMappa.dataset.id; }
      else if (boxMappa.dataset.id !== percorso.id) { metti(boxMappa, mappaPercorso(percorso)); boxMappa.dataset.id = percorso.id; }
    };
    // cambiati i luoghi, i km calcolati prima non valgono più: si svuotano (quelli scritti a mano restano) e
    // tornano se tornano gli stessi luoghi
    let kmCalcolati = percorso ? kmPercorso() : null;
    const luoghiCambiati = () => {
      const ok = percorsoValido();
      if (!ok && kmCalcolati != null && f.km.value !== '' && Number(f.km.value) === kmCalcolati) f.km.value = '';
      else if (ok && f.km.value === '' && kmCalcolati != null) f.km.value = kmCalcolati;
      disegnaPercorso();
    };
    const suggerisci = (input, lista) => {
      let attesa = null;
      input.addEventListener('input', () => {
        luoghiCambiati();
        clearTimeout(attesa);
        if (!conPercorso || punto(input) || input.value.trim().length < 4) return;
        attesa = setTimeout(async () => {
          try {
            const r = await funzione('percorso', { azione: 'cerca', testo: input.value.trim() });
            const ris = (r && r.risultati) || [];
            ris.forEach(x => { trovati.set(x.etichetta, [x.lat, x.lon]); });
            metti(lista, ...ris.map(x => el('option', { value: x.etichetta })));
          } catch (e) { /* senza suggerimenti si scrive l'indirizzo intero */ }
        }, 450);
      });
    };
    // ogni indirizzo ha il suo elenco di suggerimenti; si prepara una volta sola
    const liste = new Map();
    const lista = input => {
      if (!liste.has(input)) {
        const l_ = el('datalist', { id: input.id + '-lista' });
        liste.set(input, l_);
        suggerisci(input, l_);
        // partenza e arrivo stanno in «f», che ha già «aggiorna» su ogni campo
        if (input !== f.partenza && input !== f.arrivo) input.addEventListener('input', () => aggiorna());
      }
      return liste.get(input);
    };
    const disegnaLuoghi = () => {
      const tutti = luoghi(), ultimo = tutti.length - 1;
      // togliere un luogo o scambiarlo con quello prima: si lavora sui valori, la partenza e l'arrivo restano i primi e gli ultimi
      const cambia = (come, fuoco) => { const v = luoghi().map(i => i.value); come(v); imposta(v); const i = luoghi()[fuoco]; if (i) i.focus(); };
      metti(boxLuoghi, ...tutti.map((input, i) => {
        const nome = i === 0 ? T.partenza : i === ultimo ? T.arrivo : T.tappa_n(i);
        return el('div', { class: 'campo luogo' },
          el('label', { for: input.id }, el('span', { class: 'segno ' + (i === 0 ? 'da' : i === ultimo ? 'a' : 't'), 'aria-hidden': 'true' },
            i > 0 && i < ultimo ? String(i) : ''), nome),
          // con le tappe i pulsanti hanno un posto fisso, così i campi restano larghi uguali
          el('div', { class: 'luogo-riga' }, input, tappe.length ? el('div', { class: 'luogo-pulsanti' },
            i > 1 ? el('button', { class: 'btn piccolo', type: 'button', title: T.sposta_prima, 'aria-label': `${T.sposta_prima}: ${nome}`,
              onclick: () => cambia(v => { [v[i - 1], v[i]] = [v[i], v[i - 1]]; }, i - 1) }, '↑') : null,
            i > 0 ? el('button', { class: 'btn piccolo', type: 'button', title: T.togli, 'aria-label': `${T.togli}: ${nome}`,
              onclick: () => cambia(v => { v.splice(i, 1); }, Math.min(i, ultimo - 1)) }, '×') : null) : null),
          lista(input),
          i === 0 ? el('span', { class: 'aiuto' }, T.casa_senza_civico) : null);
      }), el('div', { class: 'azioni-modulo', style: 'margin:0' }, bAggiungi, bTorna));
      bAggiungi.hidden = tappe.length >= MAX_TAPPE;
      // con le tappe non c'è «Andata e ritorno»: si torna alla partenza scrivendola come arrivo
      if (tappe.length) f.ar.checked = false;
      cKm.firstChild.textContent = tappe.length ? T.km_giro : T.km_tratta;
      mostraTorna();
    };
    const imposta = v => {
      f.partenza.value = v[0]; f.arrivo.value = v[v.length - 1];
      const mezzo = v.slice(1, -1);
      tappe = mezzo.map((x, i) => { const c = tappe[i] || campoIndirizzo(''); c.value = x; return c; });
      disegnaLuoghi(); luoghiCambiati(); aggiorna();
    };
    const chiuso = () => !!f.partenza.value.trim() && f.partenza.value.trim() === f.arrivo.value.trim();
    // «Aggiungi destinazione»: l'arrivo diventa una tappa e si scrive il nuovo arrivo. Se il viaggio torna alla
    // partenza (o è «andata e ritorno») la nuova destinazione va prima del ritorno
    const bAggiungi = el('button', { class: 'btn piccolo', type: 'button', onclick: () => {
      const v = luoghi().map(i => i.value), ar = f.ar.checked;
      if (ar) { v.push(v[0]); f.km.value = ''; }
      if (ar || chiuso()) v.splice(v.length - 1, 0, ''); else v.push('');
      imposta(v);
      const vuoto = luoghi().find(i => !i.value.trim());
      if (vuoto) vuoto.focus();
    } }, T.aggiungi_destinazione);
    const bTorna = el('button', { class: 'btn piccolo', type: 'button', onclick: () => {
      const v = luoghi().map(i => i.value);
      if (v[v.length - 1].trim()) v.push(v[0]); else v[v.length - 1] = v[0];
      imposta(v);
    } }, T.torna_partenza);
    const mostraTorna = () => {
      bTorna.hidden = !tappe.length || !f.partenza.value.trim() || chiuso() || (!!f.arrivo.value.trim() && tappe.length >= MAX_TAPPE);
    };
    bCalcola.addEventListener('click', async () => {
      const tutti = luoghi(), v = nomi(), vuoti = tutti.filter(i => !i.value.trim());
      if (vuoti.length) { vuoti.forEach(c => c.closest('.campo').classList.add('manca')); vuoti[0].focus(); return; }
      bCalcola.disabled = true; statoP.textContent = T.calcolo_percorso; statoP.className = 'aiuto';
      try {
        const p = await funzione('percorso', { azione: 'percorso', partenza: v[0], arrivo: v[v.length - 1], da: punto(f.partenza), a: punto(f.arrivo),
          tappe: tappe.map(i => ({ nome: i.value.trim(), punto: punto(i) })) });
        percorso = p; percorsoDi = JSON.stringify(v); kmCalcolati = kmPercorso();
        ricorda(p);
        if (percorsoValido()) f.km.value = kmCalcolati;
        disegnaPercorso(); aggiorna();
      } catch (x) {
        const quale = x.dettagli && x.dettagli.indirizzo;
        statoP.textContent = quale ? T.indirizzo_non_trovato_quale(quale) : messaggioErrore(x);
        statoP.className = 'aiuto errore';
        if (quale) luoghi().filter(i => i.value.trim() === quale).forEach(i => i.closest('.campo').classList.add('manca'));
      } finally { bCalcola.disabled = false; }
    });
    const chilometri = [campo(T.veicolo, f.veicolo, null, 'in-alto'), boxLuoghi,
      el('div', { class: 'campo largo percorso' }, el('div', { class: 'azioni-modulo', style: 'margin:0' }, bCalcola, statoP), boxTratte, boxMappa),
      cKm, cAr,
      el('p', { class: 'spiega largo', style: 'margin:0' }, T.casa_lavoro)];
    const risultato = el('p', { class: 'anteprima largo' });
    const cCommessa = campo(T.commessa, f.commessa);
    const cRifatt = el('label', { class: 'campo spunta' }, f.rifatt, T.rifatturabile_lbl);
    cCommessa.hidden = !elencoCommesse.some(c => c.attiva || c.id === s.commessa_id);
    const perCommessa = () => { cRifatt.hidden = cCommessa.hidden || !f.commessa.value; };
    f.commessa.addEventListener('change', perCommessa);
    perCommessa();
    const avvisi = el('div', { class: 'largo' });
    const msg = el('p', { class: 'msg', role: 'status' });
    const piene = () => righe.filter(r => r.aliquota != null || r.imponibile != null || r.imposta != null);
    const aggiorna = () => {
      const cat = f.categoria.value, km = cat === 'chilometri';
      boxIva.hidden = km;
      const conImposta = piene().filter(r => r.imposta != null);
      f.iva.readOnly = conImposta.length > 0;
      if (conImposta.length) f.iva.value = Math.round(conImposta.reduce((t, r) => t + Number(r.imposta), 0) * 100) / 100;
      normali.forEach(c => { c.hidden = km; });
      chilometri.forEach(c => { c.hidden = !km; });
      cAr.hidden = !km || tappe.length > 0;
      mostraTorna();
      cOspiti.forEach(c => { c.hidden = cat !== 'ristorante'; });
      const val = (f.valuta.value || '').toUpperCase();
      cCambio.hidden = km || !val || val === n.valuta;
      cCambio.firstChild.textContent = T.cambio_etichetta(val, n.valuta);
      risultato.textContent = '';
      if (km) {
        const v = veicolo(), tratta = Number(f.km.value || 0), tot = f.ar.checked ? tratta * 2 : tratta;
        const tar = v ? Number(v.tariffa_effettiva ?? v.tariffa) : null;
        if (v && f.km.value && tar) risultato.textContent = (f.ar.checked ? `${num(tratta)} ${v.unita} × 2 · ` : '')
          + T.km_per_tariffa(num(tot), v.unita, num4(tar), soldi(Math.round(tot * tar * 100) / 100, v.valuta));
      } else if (!cCambio.hidden && f.importo.value && f.cambio.value) {
        risultato.textContent = T.in_nota(soldi(Math.round(Number(f.importo.value) * Number(f.cambio.value) * 100) / 100, n.valuta))
          + (fonte ? ` (${T.cambio_di(fonte)})` : '');
      }
      // gli stessi controlli che vedrà chi approva, mentre si compila
      const a = [];
      const diversa = l && l.fonte === 'estratto' ? T.diversa_estratto_spiega : T.diversa_spiega;
      if (km && !veicoli.length) a.push(['neg', T.serve_veicolo]);
      // migrazione 53: come hr._avvisi_spesa
      if (km && veicolo() && veicolo().da_confermare) a.push(['info', T.tariffa_da_confermare_spiega]);
      if (km && f.km.value && percorsoValido()) {
        const molt = f.ar.checked ? 2 : 1, pk = inUnita(Number(percorso.km));
        if (Number(f.km.value) * molt > pk * molt * 1.1 + 1) a.push(['', T.km_oltre_spiega(`${num(pk)} ${(veicolo() || {}).unita || 'km'}`)]);
      }
      if (!km && n.societa_paese === 'IT' && ['ristorante', 'hotel'].includes(cat) && !(cat === 'ristorante' && f.esterni.value.trim())
          && (f.paese.value || 'IT').toUpperCase() === 'IT' && n.comune_sede && f.citta.value.trim()
          && comuneNorm(f.citta.value) === comuneNorm(n.comune_sede)) a.push(['neg', T.comune_sede_spiega(n.comune_sede)]);
      if (n.trasferta && f.data.value && (f.data.value < piuGiorni(n.trasferta.dal, -1) || f.data.value > piuGiorni(n.trasferta.al, 1))) {
        a.push(['', T.fuori_trasferta_spiega(data(n.trasferta.dal), data(n.trasferta.al))]);
      }
      if (!km && f.pagato.value === 'contanti' && paeseSocieta(n.societa_id) === 'IT'
          && (f.paese.value || '').toUpperCase() === 'IT' && TRACCIABILI_IT.includes(cat)) {
        a.push(['neg', cat === 'ristorante' && f.esterni.value.trim() ? T.contanti_rappresentanza_spiega : T.contanti_italia_spiega]);
      }
      if (f.pagato.value === 'carta_aziendale') a.push(['info', T.carta_aziendale_spiega]);
      if (!km && !fileSpesa.length) {
        if (s.estratto && s.soglia_ricevuta != null) {
          // Stati Uniti: sotto la soglia basta la riga dell'estratto; albergo e dalla soglia in su serve la ricevuta
          const soglia = Number(s.soglia_ricevuta), x = soldi(soglia, n.valuta);
          const cam = val === n.valuta ? 1 : Number(f.cambio.value || 0);
          const inNota = f.importo.value !== '' && cam > 0 ? Number(f.importo.value) * cam : null;
          if (cat === 'hotel' || (inNota != null && inNota >= soglia)) a.push(['neg', T.serve_ricevuta_spiega(x)]);
          else if (inNota != null) a.push(['info', T.estratto_basta(x)]);
        } else a.push(['info', T.senza_ricevuta_spiega]);
      }
      if (l && l.leggibile && l.totale != null && !km && f.importo.value !== '' && Number(f.importo.value) !== l.totale) {
        a.push(['', diversa(soldi(l.totale, l.valuta || n.valuta))]);
      }
      if (l && l.leggibile && l.data && f.data.value && f.data.value !== l.data) a.push(['', diversa(data(l.data))]);
      // come hr._avvisi_spesa (migrazione 49): a più di 60 giorni da tutte le altre spese della nota, di solito
      // giorno e mese scambiati
      const altre = (n.spese || []).filter(x => x.id !== s.id && x.data).map(x => x.data);
      if (f.data.value && altre.length) {
        const gg = d => Math.abs(Date.parse(d) - Date.parse(f.data.value)) / 864e5;
        const vicina = altre.reduce((x, y) => (gg(y) < gg(x) ? y : x));
        if (gg(vicina) > 60) a.push(['', T.data_lontana_spiega(data(vicina))]);
      }
      // i conti tornano in uno dei due modi: imponibili diversi per aliquota (IVA europea), oppure più imposte
      // sulla stessa base (Stati Uniti: lo stesso imponibile ripetuto si conta una volta); più la parte esente
      const complete = piene();
      if (!km && complete.length && complete.every(r => r.imponibile != null && r.imposta != null) && f.importo.value !== '') {
        const tot = Number(f.importo.value), es = Number(f.esente.value || 0);
        const imposte = complete.reduce((t, r) => t + Number(r.imposta), 0);
        const sep = Math.round((complete.reduce((t, r) => t + Number(r.imponibile), 0) + imposte + es) * 100) / 100;
        const base = Math.round(([...new Set(complete.map(r => Number(r.imponibile)))].reduce((t, x) => t + x, 0) + imposte + es) * 100) / 100;
        if (Math.abs(sep - tot) > 0.02 && Math.abs(base - tot) > 0.02) {
          a.push(['neg', T.iva_non_quadra_spiega(soldi(Math.abs(base - tot) < Math.abs(sep - tot) ? base : sep, f.valuta.value || n.valuta))]);
        }
      }
      metti(avvisi, ...a.map(([c, t]) => el('p', { class: 'avviso-riga ' + c }, t)));
    };
    const chiediCambio = async () => {
      const val = (f.valuta.value || '').toUpperCase();
      if (!/^[A-Z]{3}$/.test(val) || val === n.valuta || f.categoria.value === 'chilometri') { aggiorna(); return; }
      const c = await cambioBce(f.data.value, val, n.valuta);
      // se la BCE non risponde, il cambio va scritto a mano: mai lasciare quello di un'altra valuta
      if (c && c.cambio) { f.cambio.value = c.cambio; fonte = c.fonte; } else { f.cambio.value = ''; fonte = null; }
      aggiorna();
    };
    Object.values(f).forEach(x => x.addEventListener('input', aggiorna));
    f.categoria.addEventListener('change', aggiorna);
    f.ar.addEventListener('change', aggiorna);
    // un veicolo in miglia invece che in km (o viceversa): i km calcolati si riscrivono nella sua unità
    f.veicolo.addEventListener('change', () => {
      if (percorsoValido() && f.km.value !== '' && Number(f.km.value) === kmCalcolati) f.km.value = kmPercorso();
      if (percorso) kmCalcolati = kmPercorso();
      disegnaPercorso(); aggiorna();
    });
    f.valuta.addEventListener('change', chiediCambio);
    f.data.addEventListener('change', () => { if (!cCambio.hidden) chiediCambio(); });
    f.cambio.addEventListener('input', () => { fonte = null; });
    // righe IVA: si aggiungono, si correggono, si tolgono
    const casella = (r, k) => {
      const i = el('input', { type: 'number', step: k === 'aliquota' ? '0.001' : '0.01', value: r[k] ?? '', 'aria-label': T['iva_' + k] });
      i.addEventListener('input', () => { r[k] = i.value === '' ? null : Number(i.value); aggiorna(); });
      return i;
    };
    const disegnaIva = () => {
      metti(boxIva, 
        el('div', { class: 'iva-testa' }, el('span', {}, T.iva_per_aliquota),
          el('button', { class: 'btn piccolo', type: 'button',
            onclick: () => { righe.push({ aliquota: null, imponibile: null, imposta: null }); disegnaIva(); aggiorna(); } }, T.aggiungi_aliquota)),
        righe.length ? el('table', { class: 'tab-iva' },
          el('thead', {}, el('tr', {}, el('th', {}, T.iva_aliquota), el('th', {}, T.iva_imponibile), el('th', {}, T.iva_imposta), el('th', {}, ''))),
          el('tbody', {}, righe.map((r, i) => el('tr', {},
            el('td', {}, casella(r, 'aliquota')), el('td', {}, casella(r, 'imponibile')), el('td', {}, casella(r, 'imposta')),
            el('td', {}, el('button', { class: 'btn piccolo', type: 'button', 'aria-label': T.togli,
              onclick: () => { righe.splice(i, 1); disegnaIva(); aggiorna(); } }, '×')))))) : null,
        el('label', { class: 'campo iva-esente' }, el('span', {}, T.importo_esente), f.esente));
    };
    // la lettura automatica: quello che ha letto, e i dubbi
    const letto = el('div', { class: 'letto largo' });
    const disegnaLetto = () => {
      letto.hidden = !l;
      if (!l) return;
      if (l.fonte === 'estratto') {
        metti(letto, el('strong', {}, T.letto_estratto), ' ' + [data(l.data), l.esercente,
          l.totale != null ? soldi(l.totale, l.valuta || n.valuta) : null].filter(Boolean).join(' · '));
        return;
      }
      metti(letto, ...[el('strong', {}, l.leggibile ? T.letto : T.non_letto),
        l.leggibile ? ' ' + [data(l.data), l.ora, l.esercente, l.totale != null ? soldi(l.totale, l.valuta || n.valuta) : null,
          (l.righe_iva && l.righe_iva.length) || l.esente ? `${T.iva_col} ${ivaTesto(l.righe_iva, l.valuta || n.valuta, l.esente)}` : null]
          .filter(Boolean).join(' · ') : null,
        l.dubbi ? el('span', { class: 'sotto attenzione' }, `${T.dubbi}: ${l.dubbi}`) : null].filter(Boolean));
    };
    // rileggere la ricevuta (dopo un miglioramento della lettura, o se la prima volta è andata male)
    const rileggi = s.id ? el('button', { class: 'btn', type: 'button', hidden: !s.ricevuta, onclick: async () => {
      if (!fileSpesa.length) return;
      rileggi.disabled = true; msg.textContent = T.leggo; msg.className = 'msg';
      try {
        const r = await funzione('leggi_ricevuta', { azione: 'leggi', percorso: fileSpesa[0] });
        l = lettaNuova = r.letta;
        if (l.leggibile) {
          const metti = (campo_, v) => { if (v != null && v !== '') campo_.value = v; };
          metti(f.data, l.data); metti(f.categoria, l.categoria); metti(f.descrizione, descrizioneLetta(l));
          metti(f.esercente, l.esercente); metti(f.citta, l.citta); metti(f.paese, l.paese); metti(f.importo, l.totale); metti(f.valuta, l.valuta);
          if (l.pagamento === 'contanti') f.pagato.value = 'contanti';
          else if (l.pagamento === 'carta' && f.pagato.value !== 'carta_aziendale') f.pagato.value = 'carta_personale';
          righe = (l.righe_iva || []).map(x => Object.assign({}, x));
          if (!righe.length) f.iva.value = l.iva ?? '';
          f.esente.value = l.esente ?? '';
          disegnaIva();
        }
        disegnaLetto();
        await chiediCambio();
        msg.textContent = l.leggibile ? T.riletta : T.letta_no; msg.className = 'msg ' + (l.leggibile ? 'ok' : 'err');
      } catch (x) { msg.textContent = messaggioErrore(x); msg.className = 'msg err'; }
      finally { rileggi.disabled = false; }
    } }, T.rileggi) : null;
    // i file della spesa: la ricevuta e gli altri (più pagine o foglietti, migrazione 24). Si aggiungono e
    // si tolgono subito, senza «Conferma la spesa»; il primo è la ricevuta (togliendolo, il secondo ne
    // prende il posto, come in hr.spesa_file_togli)
    const anteprima = el('div', { class: 'anteprima-box' });
    const scegliFile = el('input', { type: 'file', accept: 'application/pdf,image/*', multiple: true, hidden: true,
      onchange: e => { const x = Array.from(e.target.files); e.target.value = ''; aggiungiFile(x); } });
    const disegnaFile = () => {
      if (rileggi) rileggi.hidden = !fileSpesa.length;
      const voci = fileSpesa.map((file, i) => {
        const nome = i ? T.file_n(i + 1) : T.ricevuta;
        let vista;
        if (/\.pdf$/i.test(file)) {
          vista = el('button', { class: 'btn', type: 'button', onclick: () => apriRicevuta(file) }, i ? `PDF · ${nome}` : T.apri_ricevuta);
        } else {
          vista = el('img', { class: 'anteprima-ricevuta', alt: nome, title: nome, onclick: () => apriRicevuta(file) });
          sb.storage.from(RICEVUTE).download(file).then(({ data: blob }) => { if (blob) vista.src = URL.createObjectURL(blob); }).catch(() => {});
        }
        return el('div', { class: 'file-spesa' }, vista,
          s.id ? conConferma(T.togli, T.conferma_togli_file, async () => {
            try {
              const via = await rpc('spesa_file_togli', { sid: s.id, percorso: file });
              if (via) await sb.storage.from(RICEVUTE).remove([via]).catch(() => {});
              fileSpesa = fileSpesa.filter(x => x !== file);
              fileCambiati = true;
              disegnaFile(); aggiorna();
            } catch (x) { msg.textContent = messaggioErrore(x); msg.className = 'msg err'; }
          }, 'neg') : null);
      });
      metti(anteprima, voci,
        s.estratto && !fileSpesa.length ? el('button', { class: 'btn', type: 'button', onclick: () => apriRicevuta(s.estratto.file) }, T.apri_estratto) : null,
        s.id && f.categoria.value !== 'chilometri' && fileSpesa.length < 10 ? el('div', { class: 'file-aggiungi' },
          el('div', { class: 'azioni-modulo', style: 'margin:0' },
            el('button', { class: 'btn piccolo', type: 'button', onclick: () => scegliFile.click() }, T.aggiungi_file),
            el('button', { class: 'btn piccolo', type: 'button', onclick: () => apriFotocamera(aggiungiFile) }, T.scatta)),
          el('span', { class: 'aiuto' }, T.file_spiega), scegliFile) : null);
    };
    // le foto passano dal ritaglio, che chiude questo pannello: in quel caso la nota si riapre su questa spesa
    const aggiungiFile = async files => {
      if (!files || !files.length) return;
      const pronti = await controllaFoto(files);
      const aperto = () => document.body.contains(form);
      if (!pronti || !pronti.length) { if (!aperto()) apriNota(n.id, { spesa: s.id }); return; }
      msg.textContent = T.carico_file; msg.className = 'msg';
      let sbaglio = null;
      for (const file of pronti) {
        let percorso = null;
        try {
          if (file.size > 30 * 1024 * 1024) throw new Error('file_troppo_grande');
          const p = await preparaFile(file);
          if (p.blob.size > 10 * 1024 * 1024) throw new Error('file_troppo_grande');
          const imp = await impronta(p.blob);
          const nome = `${profilo.persona.id}/${oggi().replace(/-/g, '')}-${casuale()}.${p.est}`;
          const { error } = await sb.storage.from(RICEVUTE).upload(nome, p.blob, { contentType: p.tipo, upsert: false });
          if (error) throw error;
          percorso = nome;
          await rpc('spesa_allega', { sid: s.id, percorso, imp });
          fileSpesa.push(percorso);
          fileCambiati = true;
          percorso = null;
        } catch (x) {
          if (percorso) await sb.storage.from(RICEVUTE).remove([percorso]).catch(() => {});
          sbaglio = x;
          if (x.message === 'troppi_file') break;
        }
      }
      if (!aperto()) {
        await apriNota(n.id, { spesa: s.id });
        if (sbaglio) errore(sbaglio); else avviso(T.file_aggiunto);
        return;
      }
      disegnaFile(); aggiorna();
      msg.textContent = sbaglio ? messaggioErrore(sbaglio) : T.file_aggiunto;
      msg.className = 'msg ' + (sbaglio ? 'err' : 'ok');
    };
    const invia = el('button', { class: 'btn primary', type: 'submit' }, T.conferma_spesa);
    const form = el('form', { class: 'card evidenza', onsubmit: async e => {
      e.preventDefault();
      const km = f.categoria.value === 'chilometri';
      const val = (f.valuta.value || '').toUpperCase();
      const dati = { id: s.id || null, nota_id: n.id, confermata: true, data: f.data.value, categoria: f.categoria.value,
        descrizione: f.descrizione.value, cliente: f.cliente.value,
        commessa_id: f.commessa.value || null, rifatturabile: f.rifatt.checked };
      // migrazione 53: km di sola andata, andata e ritorno e il percorso calcolato (se vale ancora per questi indirizzi)
      if (km) Object.assign(dati, { veicolo_id: f.veicolo.value, km_tratta: f.km.value, andata_ritorno: f.ar.checked,
        km: f.km.value === '' ? '' : String(Number(f.km.value) * (f.ar.checked ? 2 : 1)),
        percorso_id: percorsoValido() ? percorso.id : null, partenza: f.partenza.value.trim(), arrivo: f.arrivo.value.trim(),
        tappe: tappe.map(i => i.value.trim()) });
      else Object.assign(dati, { esercente: f.esercente.value, citta: f.citta.value, paese: f.paese.value, importo: f.importo.value, valuta: val,
        cambio: val !== n.valuta ? f.cambio.value : null, cambio_fonte: fonte, iva: f.iva.value, pagato_con: f.pagato.value,
        ospiti_interni: f.categoria.value === 'ristorante' ? f.interni.value : null,
        ospiti_esterni: f.categoria.value === 'ristorante' ? f.esterni.value : null,
        iva_righe: piene().length ? piene() : null, importo_esente: f.esente.value === '' ? null : f.esente.value });
      if (lettaNuova) dati.letta = lettaNuova;
      // i campi che mancano, per nome e in rosso (prima diceva solo «completa…»)
      const obbligatori = [[f.data, T.data_spesa], [f.categoria, T.categoria], [f.descrizione, T.motivo]].concat(km
        ? [[f.veicolo, T.veicolo], [f.partenza, T.partenza], ...tappe.map((c, i) => [c, T.tappa_n(i + 1)]), [f.arrivo, T.arrivo],
          [f.km, tappe.length ? T.km_giro : T.km_tratta]]
        : [[f.importo, T.importo], [f.valuta, T.valuta], [f.pagato, T.pagato_con]]);
      // note della SRL, spese di trasferta in Italia: la città (nel comune della sede sono imponibili)
      if (!km && n.societa_paese === 'IT' && TRASFERTA_IT.includes(f.categoria.value)
          && (f.paese.value || 'IT').toUpperCase() === 'IT') obbligatori.push([f.citta, T.citta]);
      if (!km && val && val !== n.valuta) obbligatori.push([f.cambio, T.cambio_etichetta(val, n.valuta)]);
      form.querySelectorAll('.campo.manca').forEach(x => x.classList.remove('manca'));
      const vuoti = obbligatori.filter(([c]) => !String(c.value || '').trim());
      if (vuoti.length) {
        vuoti.forEach(([c]) => c.closest('.campo').classList.add('manca'));
        msg.textContent = T.mancano(vuoti.map(([, t]) => t)); msg.className = 'msg err';
        vuoti[0][0].focus();
        return;
      }
      invia.disabled = true; msg.textContent = T.verifico; msg.className = 'msg';
      try {
        await rpc('spesa_salva', { dati });
        avviso(T.spesa_salvata);
        // dopo una spesa letta si passa alla prossima da controllare
        await dopo();
      } catch (x) { msg.textContent = messaggioErrore(x); msg.className = 'msg err'; invia.disabled = false; }
    } },
      el('h3', {}, s.id ? (s.confermata ? T.modifica_spesa : T.controlla_spesa) : (s.categoria === 'chilometri' ? T.rimborso_km : T.nuova_spesa)),
      s.commento ? el('p', { class: 'commento' }, `${T.da_correggere_txt}: ${s.commento}`) : null,
      el('div', { class: 'modulo-spesa' },
        el('div', { class: 'modulo', style: 'margin-top:8px' },
          letto, campo(T.data_spesa, f.data), campo(T.categoria, f.categoria),
          campo(T.motivo, f.descrizione, null, 'largo'),
          ...normali, boxIva, ...chilometri, ...cOspiti, campo(T.cliente, f.cliente), cCommessa, cRifatt,
          risultato, avvisi),
        anteprima),
      el('datalist', { id: 'lista-paesi' }, PAESI.map(p => el('option', { value: p }))),
      el('datalist', { id: 'lista-valute' }, VALUTE.map(v => el('option', { value: v }))),
      el('div', { class: 'azioni-modulo' }, invia, rileggi,
        el('button', { class: 'btn', type: 'button', onclick: () => (fileCambiati ? apriNota(n.id) : chiudi()) }, T.annulla), msg));
    disegnaIva();
    disegnaLetto();
    disegnaFile();
    f.categoria.addEventListener('change', disegnaFile);
    form.addEventListener('input', e => { const c = e.target.closest('.campo'); if (c) c.classList.remove('manca'); });
    form.addEventListener('change', e => { const c = e.target.closest('.campo'); if (c) c.classList.remove('manca'); });
    disegnaLuoghi();
    aggiorna();
    disegnaPercorso();
    if (f.categoria.value === 'chilometri' || !s.id) percorsoAttivo().then(x => { conPercorso = x; disegnaPercorso(); });
    f.categoria.addEventListener('change', () => { if (f.categoria.value === 'chilometri') percorsoAttivo().then(x => { conPercorso = x; disegnaPercorso(); }); });
    if (!cCambio.hidden && !f.cambio.value) chiediCambio();
    return form;
  }

  // ------------------------------------------------- esportare e stampare
  function righeCsvSpese(spese, conPersona) {
    const n2 = v => (v == null || v === '' ? '' : (L === 'it' ? String(Number(v)).replace('.', ',') : String(Number(v))));
    const intest = [...(conPersona ? [T.cognome, T.nome, T.identificativo, T.nota_col, T.approvata_il, T.rimborso] : []),
      T.data_spesa, T.categoria, T.motivo, T.esercente, T.citta, T.paese, T.importo, T.valuta, T.iva_col, T.iva_per_aliquota, T.importo_esente,
      T.cambio_col, T.importo_nota, T.valuta_nota,
      T.rimborsabile, T.pagato_con, T.km, T.andata_ritorno, T.tariffa, T.partenza, T.tappe, T.arrivo, T.ospiti_interni, T.ospiti_esterni, T.cliente, T.commessa,
      T.rifatturabile_lbl, T.trasferta_nota, T.fisco_col, T.imponibile_col, T.fisco_motivo, T.avvisi];
    const righe = [intest];
    for (const s of spese) {
      righe.push([...(conPersona ? [s.cognome, s.nome, s.codice_fiscale || s.numero_avs || s.numero_ni || s.numero_ssn || '',
        `${s.numero} ${s.titolo}`,
        s.approvata_il ? data(s.approvata_il) : '', T['modo_' + s.rimborso_modo] || ''] : []),
        data(s.data), L === 'it' ? (s.categoria_it || s.categoria) : (s.categoria_en || s.categoria), s.descrizione, s.esercente, s.citta || '', s.paese,
        n2(s.importo), s.valuta, n2(s.iva),
        (s.iva_righe || []).map(r => `${n2(r.aliquota)}%: ${n2(r.imponibile)} + ${n2(r.imposta)}`).join('; '), n2(s.importo_esente),
        n2(s.cambio), n2(s.importo_nota), s.valuta_nota, s.rimborsabile ? T.si : T.no,
        s.pagato_con && s.km == null ? T['pag_' + s.pagato_con] : '', n2(s.km), s.km != null ? (s.andata_ritorno ? T.si : T.no) : '',
        n2(s.tariffa), s.partenza, (s.tappe || []).join(' → '), s.arrivo, s.ospiti_interni,
        s.ospiti_esterni, s.cliente, s.commessa || '', s.commessa ? (s.rifatturabile === false ? T.no : T.si) : '',
        s.trasferta || '', s.fisco ? T['fisco_' + s.fisco.esito] || s.fisco.esito : '', s.fisco ? n2(s.fisco.imponibile) : '',
        s.fisco ? motiviFisco(s.fisco) : '',
        (s.avvisi || []).map(a => testoAvviso(a, s)).join(', ')]);
    }
    return righe;
  }
  function csvNota(n) {
    const trasf = n.trasferta ? `${n.trasferta.luogo} ${data(n.trasferta.dal)}–${data(n.trasferta.al)}` : '';
    const spese = n.spese.map(s => Object.assign({}, s, { valuta_nota: n.valuta, trasferta: trasf }));
    scaricaCsv(`nota-spese-${n.numero}.csv`, righeCsvSpese(spese, false));
  }
  // ------------------------------------------------- stampe
  // La nota spese (stampaNota) e la nota per il cliente (stampaEstratto) sono un foglio A4 da stampare o
  // salvare in PDF: intestazione con il logo, dati e totali, la tabella con i riferimenti agli allegati
  // (A1, A2…; E1… gli estratti conto), poi ogni ricevuta su una pagina sua. Foto e pagine dei PDF entrano
  // nel foglio già pronte come immagini (data URL, le foto ridotte): così il PDF salvato le contiene sempre.
  const escH = t => String(t == null ? '' : t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const cssTesto = t => '"' + String(t).replace(/["\\]/g, '\\$&') + '"';
  function scriviFoglio(w, titolo, piede, html) {
    const pie = 'font:7.5pt Helvetica,Arial,sans-serif;color:#8a929d';
    w.document.write(`<!doctype html><html lang="${L}"><head><meta charset="utf-8"><title>${escH(titolo)}</title><style>
@page{size:A4;margin:13mm 13mm 15mm;
  @bottom-left{content:${cssTesto(piede)};${pie}}
  @bottom-right{content:${cssTesto(T.st_pagina + ' ')} counter(page) " / " counter(pages);${pie}}}
*{box-sizing:border-box}
html{-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{margin:0;font:9.5pt/1.45 -apple-system,"Segoe UI",Helvetica,Arial,sans-serif;color:#1f2328}
@media screen{body{background:#e9ecf0;padding:20px 0}
  .foglio,.allegato{width:210mm;min-height:297mm;margin:0 auto 16px;padding:13mm;background:#fff;box-shadow:0 2px 14px rgba(16,24,40,.12)}}
.testa{display:flex;justify-content:space-between;align-items:flex-start;gap:20px;padding-bottom:12px;border-bottom:2.5px solid #1f2328}
.marchio img{display:block;height:15mm}
.marchio .soc{margin-top:5px;font-size:8.5pt;font-weight:600;color:#3d4450}
.doc{text-align:right}
.doc .tipo{font-size:7.5pt;font-weight:600;letter-spacing:.14em;text-transform:uppercase;color:#2453c7}
.doc h1{margin:3px 0 0;font-size:19pt;line-height:1.15;font-weight:700}
.doc .sotto{margin-top:2px;font-size:10pt;color:#3d4450}
.stato{display:inline-block;margin-top:6px;padding:2px 9px;border-radius:20px;font-size:7.5pt;font-weight:600;letter-spacing:.06em;text-transform:uppercase;background:#e8eefc;color:#1d47ad}
.stato.approvata,.stato.rimborsata{background:#e5f4ec;color:#1a7a48}
.stato.respinta,.stato.da_correggere{background:#fbecea;color:#b8322a}
.stato.bozza{background:#eef0f3;color:#626a76}
.info{display:grid;grid-template-columns:repeat(4,1fr);gap:10px 16px;margin:14px 0 12px}
.info div{min-width:0;padding-left:8px;border-left:2px solid #e2e5e9}
.info span,.cifre span{display:block;font-size:7pt;font-weight:600;letter-spacing:.09em;text-transform:uppercase;color:#626a76}
.info b{font-weight:600;overflow-wrap:anywhere}
.cifre{display:grid;gap:10px;margin:0 0 6px}
.cifre div{padding:8px 11px;border:1px solid #e2e5e9;border-radius:6px}
.cifre b{display:block;margin-top:2px;font-size:14pt;font-variant-numeric:tabular-nums}
.cifre .forte{background:#1f2328;border-color:#1f2328;color:#fff}
.cifre .forte span{color:#c9cdd3}
.nota-decisione{margin:8px 0 0;padding:7px 10px;border-radius:6px;background:#f5f6f8;color:#3d4450}
h2{margin:18px 0 6px;font-size:8pt;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:#3d4450}
table{width:100%;border-collapse:collapse}
thead{display:table-header-group}
th{padding:5px 6px;border-bottom:1.5px solid #1f2328;text-align:left;font-size:7pt;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:#626a76}
td{padding:6px;border-bottom:1px solid #e2e5e9;vertical-align:top}
tr{break-inside:avoid;page-break-inside:avoid}
tfoot td{border-top:1.5px solid #1f2328;border-bottom:0;font-weight:700}
.n{width:1%;white-space:nowrap;color:#8a929d}
.motivo{width:40%}
.d{white-space:nowrap}
.num{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
.pic{display:block;font-size:8pt;color:#626a76}
.rif{white-space:nowrap;font-weight:700;color:#2453c7}
.nessuno{color:#8a929d}
.due{display:grid;grid-template-columns:1fr 1fr;gap:22px;break-inside:avoid;page-break-inside:avoid}
.spiega{margin:6px 0 0;font-size:8pt;color:#626a76}
.firme{display:grid;grid-template-columns:1fr 1fr;gap:30px;margin-top:34px;break-inside:avoid;page-break-inside:avoid}
.firme div{min-height:16mm;padding-top:5px;border-top:1px solid #1f2328;font-size:8pt;color:#626a76}
.firme b{display:block;font-size:9pt;color:#1f2328}
.allegato{break-before:page;page-break-before:always}
.barra{display:flex;justify-content:space-between;align-items:baseline;gap:12px;margin-bottom:10px;padding-bottom:6px;border-bottom:2px solid #1f2328}
.barra b{margin-right:8px;font-size:12pt;color:#2453c7}
.barra .pic{text-align:right;white-space:nowrap}
.allegato img{display:block;max-width:100%;max-height:242mm;margin:0 auto;border:1px solid #e2e5e9}
.pagine{box-sizing:content-box;max-width:100%;margin:0 auto;border:1px solid #e2e5e9}
.allegato .pagine img{max-height:none;border:0}
.pagine .salto{height:0;margin:3mm 0;border-top:1px dashed #b9bfc7}
.manca{padding:30px;border:1px dashed #e2e5e9;border-radius:6px;text-align:center;color:#b8322a}
.attesa{max-width:210mm;margin:0 auto;color:#626a76}
@media print{.attesa{display:none}}
</style></head><body><main class="foglio">${html}</main><div id="ricevute"></div></body></html>`);
    w.document.close();
  }
  const testaFoglio = ({ tipo, titolo, sotto, soc, stato }) => `<header class="testa">
    <div class="marchio"><img src="${escH(new URL('logo-eb-sl.png', location.href).href)}" alt="Eventboost · Shocklogic">
      ${soc ? `<div class="soc">${escH(nomeSocieta(soc))}</div>` : ''}</div>
    <div class="doc"><div class="tipo">${escH(tipo)}</div><h1>${escH(titolo)}</h1>
      ${sotto ? `<div class="sotto">${escH(sotto)}</div>` : ''}
      ${stato ? `<span class="stato ${escH(stato)}">${escH(T['nota_' + stato] || stato)}</span>` : ''}</div></header>`;
  const infoFoglio = coppie => `<section class="info">${coppie.filter(([, v]) => v != null && v !== '')
    .map(([k, v]) => `<div><span>${escH(k)}</span><b>${escH(v)}</b></div>`).join('')}</section>`;
  const cifreFoglio = cifre => `<section class="cifre" style="grid-template-columns:repeat(${cifre.length},1fr)">${cifre
    .map(([k, v, forte]) => `<div${forte ? ' class="forte"' : ''}><span>${escH(k)}</span><b>${escH(v)}</b></div>`).join('')}</section>`;
  const rifTesto = l => (!l.length ? '<span class="nessuno">–</span>'
    : `<span class="rif">${escH(l.length > 2 ? `${l[0]}–${l[l.length - 1]}` : l.join(', '))}</span>`);
  const periodoDi = righe => {
    const d = righe.map(r => r.data).filter(Boolean).sort();
    return !d.length ? '' : d[0] === d[d.length - 1] ? data(d[0]) : `${data(d[0])} – ${data(d[d.length - 1])}`;
  };
  // i file di ogni riga (ricevuta e altri), numerati A1, A2…; per ogni riga i suoi riferimenti
  function allegatiNumerati(righe, voce) {
    const voci = [], rif = new Map();
    for (const r of righe) {
      const files = fileDi(r), v = voce(r);
      rif.set(r, files.map((f, i) => {
        const id = 'A' + (voci.length + 1);
        voci.push({ rif: id, ricevuta: f, titolo: v.titolo,
          dettaglio: [v.dettaglio, files.length > 1 ? T.st_file_di(i + 1, files.length) : null].filter(Boolean).join(' · ') });
        return id;
      }));
    }
    return { voci, rif };
  }

  async function stampaNota(n) {
    const w = window.open('', '_blank');
    if (!w) return;
    const spese = n.spese;
    const tot = spese.reduce((a, s) => a + Number(s.importo_nota || 0), 0);
    const rimb = spese.filter(s => s.rimborsabile).reduce((a, s) => a + Number(s.importo_nota || 0), 0);
    const estere = spese.some(s => s.valuta !== n.valuta);
    const { voci, rif } = allegatiNumerati(spese, s => ({
      titolo: [data(s.data), s.descrizione || nomeCategoria(s.categoria)].filter(Boolean).join(' · '),
      dettaglio: [s.esercente, soldi(s.importo, s.valuta)].filter(Boolean).join(' · ') }));
    // gli estratti conto da cui vengono delle spese: una volta ciascuno, E1, E2…
    const estratti = new Map();
    for (const s of spese) {
      const e = s.estratto;
      if (!e || estratti.has(e.file)) continue;
      estratti.set(e.file, 'E' + (estratti.size + 1));
      voci.push({ rif: estratti.get(e.file), ricevuta: e.file, titolo: [T.ec_titolo, e.emittente].filter(Boolean).join(' · '),
        dettaglio: e.dal || e.al ? T.dal_al(data(e.dal || e.al), data(e.al || e.dal)) : '' });
    }
    const righe = spese.map((s, i) => {
      const km = s.categoria === 'chilometri', u = s.unita || 'km';
      const sotto = [
        km ? `${num(s.km)} ${u}${s.andata_ritorno ? ' (' + T.andata_ritorno.toLowerCase() + ')' : ''} × ${num4(s.tariffa)} ${s.valuta}/${u}`
          + ` · ${itinerario(s)}` : [s.esercente, s.citta, s.paese].filter(Boolean).join(', '),
        s.fisco ? `${T.fisco_col}: ${fiscoTesto(s.fisco)}` : null,
        s.iva_righe || s.importo_esente ? `${T.iva_col} ${ivaTesto(s.iva_righe, s.valuta, s.importo_esente)}` : null,
        s.ospiti_interni ? `${T.st_colleghi}: ${s.ospiti_interni}` : null,
        s.ospiti_esterni ? `${T.st_ospiti}: ${s.ospiti_esterni}` : null,
        s.cliente ? `${T.cliente}: ${s.cliente}` : null,
        s.commessa ? `${T.commessa}: ${s.commessa}` : null,
        s.estratto ? T.da_estratto(s.estratto.emittente, s.estratto.riga) : null].filter(Boolean);
      const refs = [...rif.get(s), ...(s.estratto ? [estratti.get(s.estratto.file)] : [])];
      return `<tr><td class="n">${i + 1}</td><td class="d">${escH(data(s.data))}</td><td>${escH(nomeCategoria(s.categoria))}</td>
        <td>${escH(s.descrizione || '')}${sotto.map(x => `<span class="pic">${escH(x)}</span>`).join('')}</td>
        <td>${escH(s.pagato_con && !km ? T['pag_' + s.pagato_con] : '')}</td>
        <td class="num">${escH(soldi(s.importo, s.valuta))}</td>
        ${estere ? `<td class="num">${escH(soldi(s.importo_nota, n.valuta))}</td>` : ''}
        <td>${rifTesto(refs)}</td></tr>`;
    }).join('');
    const perCat = new Map();
    for (const s of spese) {
      const x = perCat.get(s.categoria) || { n: 0, t: 0 };
      x.n++; x.t += Number(s.importo_nota || 0);
      perCat.set(s.categoria, x);
    }
    const categorie = [...perCat].sort((a, b) => b[1].t - a[1].t).map(([c, x]) =>
      `<tr><td>${escH(nomeCategoria(c))}</td><td class="num">${x.n}</td><td class="num">${escH(soldi(x.t, n.valuta))}</td></tr>`).join('');
    const cambi = [...new Map(spese.filter(s => s.valuta !== n.valuta && s.cambio)
      .map(s => [`${s.valuta}|${s.cambio}|${s.cambio_fonte || ''}`, s])).values()]
      .map(s => `<tr><td class="d">1 ${escH(s.valuta)} = ${escH(num4(s.cambio))} ${escH(n.valuta)}</td><td>${escH(s.cambio_fonte || '')}</td></tr>`).join('');
    const decisione = n.decisa_il ? [n.decisa_da_nome, data(n.decisa_il)].filter(Boolean).join(' · ') : '';
    const rimborso = n.rimborso_modo ? [T['modo_' + n.rimborso_modo] || n.rimborso_modo,
      n.rimborsata_il ? data(n.rimborsata_il) : null].filter(Boolean).join(' · ') : '';
    const approvata = ['approvata', 'rimborsata'].includes(n.stato);
    const titolo = T.nota_n(n.numero);
    const conFisco = n.societa_paese === 'IT' && spese.some(s => s.fisco);
    const imponibile = spese.reduce((a, s) => a + Number((s.fisco && s.fisco.imponibile) || 0), 0);
    scriviFoglio(w, `${titolo} · ${n.titolo}`, `${T.st_generato(data(oggi()))} · ${titolo} · ${n.persona}`, `
      ${testaFoglio({ tipo: T.st_nota_spese, titolo, sotto: n.titolo, soc: n.societa_id, stato: n.stato })}
      ${infoFoglio([[T.st_richiedente, n.persona], [T.societa, nomeSocieta(n.societa_id)], [T.st_periodo, periodoDi(spese)],
        [T.st_valuta, n.valuta], [T.st_inviata, n.inviata_il ? data(n.inviata_il) : ''], [T.st_decisione, decisione],
        [T.st_rimborso, rimborso], [T.st_spese, String(spese.length)],
        [T.trasferta_nota, n.trasferta ? `${n.trasferta.luogo} · ${T.dal_al(data(n.trasferta.dal), data(n.trasferta.al))}` : '']])}
      ${cifreFoglio([[T.st_totale, soldi(tot, n.valuta)], [T.st_azienda, soldi(tot - rimb, n.valuta)],
        ...(conFisco ? [[T.imponibile_busta, soldi(imponibile, n.valuta)]] : []),
        [T.st_da_rimborsare, soldi(rimb, n.valuta), true]])}
      ${n.nota_decisione ? `<p class="nota-decisione">${escH(n.nota_decisione)}</p>` : ''}
      <h2>${escH(T.st_dettaglio)}</h2>
      <table><thead><tr><th class="n">#</th><th>${escH(T.data_spesa)}</th><th>${escH(T.categoria)}</th><th class="motivo">${escH(T.motivo)}</th>
        <th>${escH(T.pagato_con)}</th><th class="num">${escH(T.st_importo)}</th>${estere ? `<th class="num">${escH(T.importo_in(n.valuta))}</th>` : ''}
        <th>${escH(T.st_rif)}</th></tr></thead>
        <tbody>${righe}</tbody>
        <tfoot><tr><td colspan="${estere ? 6 : 5}">${escH(T.totale)}</td><td class="num">${escH(soldi(tot, n.valuta))}</td><td></td></tr></tfoot></table>
      <div class="due">
        <div><h2>${escH(T.st_per_categoria)}</h2><table><thead><tr><th>${escH(T.categoria)}</th><th class="num">${escH(T.st_n)}</th>
          <th class="num">${escH(T.importo_in(n.valuta))}</th></tr></thead><tbody>${categorie}</tbody></table></div>
        <div>${cambi ? `<h2>${escH(T.st_cambi)}</h2><table><tbody>${cambi}</tbody></table>` : ''}
          ${voci.length ? `<h2>${escH(T.st_allegati)}</h2><p class="spiega">${escH(T.st_allegati_spiega(voci.length))}</p>` : ''}</div></div>
      <section class="firme"><div><b>${escH(n.persona)}</b>${escH(T.st_firma_richiedente)}</div>
        <div><b>${escH(approvata ? n.decisa_da_nome || '' : '')}&nbsp;</b>${escH(T.st_firma_approva)}${approvata && n.decisa_il ? ' · ' + escH(data(n.decisa_il)) : ''}</div></section>`);
    await ricevuteNelFoglio(w, voci);
  }

  // I PDF delle ricevute pagina per pagina, come immagini (pdf.js di Mozilla, in vendor/, caricato solo qui)
  const PDFJS = 'vendor/pdfjs-6.5.438/';
  const MAX_PAGINE_RICEVUTA = 10;
  let pdfjsPronto = null;
  function caricaPdfjs() {
    if (!pdfjsPronto) {
      pdfjsPronto = import(new URL(PDFJS + 'pdf.min.js', location.href).href).then(m => {
        m.GlobalWorkerOptions.workerSrc = new URL(PDFJS + 'pdf.worker.min.js', location.href).href;
        return m;
      });
      pdfjsPronto.catch(() => { pdfjsPronto = null; });
    }
    return pdfjsPronto;
  }
  // le pagine di un PDF disegnate una alla volta, ognuna passata a perPagina(canvas, numero)
  async function paginePdf(blob, perPagina) {
    const pdfjs = await caricaPdfjs();
    const caricamento = pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()),
      wasmUrl: new URL(PDFJS + 'wasm/', location.href).href, enableXfa: false });
    try {
      const doc = await caricamento.promise;
      const lette = Math.min(doc.numPages, MAX_PAGINE_RICEVUTA);
      for (let i = 1; i <= lette; i++) {
        const pg = await doc.getPage(i);
        const base = pg.getViewport({ scale: 1 });
        const vp = pg.getViewport({ scale: Math.min(2.5, 1600 / Math.max(base.width, 1)) });
        const cv = document.createElement('canvas');
        cv.width = Math.ceil(vp.width); cv.height = Math.ceil(vp.height);
        const ctx = cv.getContext('2d');
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
        // canvasContext: la pagina si disegna qui (non nel worker), così diventa un'immagine.
        // intent 'print': con 'display' pdf.js aspetta i fotogrammi del browser, che nella scheda rimasta
        // dietro la finestra di stampa si fermano, e la stampa restava ferma alla prima ricevuta in PDF
        await pg.render({ canvasContext: ctx, viewport: vp, intent: 'print' }).promise;
        pg.cleanup();
        perPagina(cv, i);
        cv.width = cv.height = 0;   // libera subito la memoria della pagina
      }
      return { lette, totale: doc.numPages };
    } finally { caricamento.destroy(); }
  }

  // Le pagine di una ricevuta in PDF non vanno una per foglio: si toglie il bianco sopra e sotto e si
  // mettono una dopo l'altra finché ci stanno, divise da una riga tratteggiata. Una pagina che non ci sta
  // si spezza in una striscia bianca fra due blocchi (mai in mezzo al testo) e continua sul foglio dopo;
  // se non c'è un punto buono va intera sul foglio dopo. Le pagine bianche non si stampano.
  // Misure in mm: lo spazio per le immagini in un foglio A4 sotto la barra, e il distacco fra due pagine.
  // Se a un foglio mancano pochi mm (fino al 6%) per la pagina che segue, tutto il foglio si rimpicciolisce un poco.
  const FOGLIO_LARGO = 183, FOGLIO_ALTO = 242, STACCO = 7, PEZZO_MINIMO = 40, STRETTA = 0.06;
  // per ogni riga di pixel: 1 se è bianca (i PDF disegnati hanno il bianco puro; le scansioni no, e
  // allora non si taglia niente e la pagina resta com'è)
  function righeBianche(cv) {
    const w = cv.width, h = cv.height, px = cv.getContext('2d').getImageData(0, 0, w, h).data;
    const bianca = new Uint8Array(h);
    for (let y = 0; y < h; y++) {
      let ok = 1;
      for (let i = y * w * 4, fine = i + w * 4; i < fine; i += 8)
        if (px[i] < 250 || px[i + 1] < 250 || px[i + 2] < 250) { ok = 0; break; }
      bianca[y] = ok;
    }
    return bianca;
  }
  // il punto dove spezzare: la striscia bianca (almeno 10 righe) più in basso fra «da» e «fino»
  function puntoDiTaglio(bianca, da, fino) {
    let n = 0;
    for (let y = Math.min(fino, bianca.length) - 1; y > da; y--) {
      if (!bianca[y]) { n = 0; continue; }
      if (++n >= 10) return y + 5;
    }
    return null;
  }
  function impaginaPdf() {
    const fogli = [];
    let foglio = null, resta = 0;
    const nuovo = () => { foglio = { pezzi: [] }; fogli.push(foglio); resta = FOGLIO_ALTO; };
    function aggiungi(cv, numero) {
      const bianca = righeBianche(cv);
      let su = bianca.indexOf(0);
      if (su < 0) return;
      const bordo = Math.round(cv.width / 100);
      let giu = Math.min(cv.height, bianca.lastIndexOf(0) + 1 + bordo);
      su = Math.max(0, su - bordo);
      let k = FOGLIO_LARGO / cv.width;   // mm per pixel
      // una pagina più alta del foglio si rimpicciolisce finché ci sta, come le foto (anche uno screenshot
      // salvato in PDF); si spezza solo una pagina lunga, oltre due fogli, che ha strisce bianche dove tagliarla
      const lunga = (giu - su) * k > 2 * FOGLIO_ALTO && puntoDiTaglio(bianca, su + bordo, giu - bordo);
      if ((giu - su) * k > FOGLIO_ALTO && !lunga) k = FOGLIO_ALTO / (giu - su);
      if (!foglio) nuovo();
      let y = su, segue = false;
      const metti = (a, b, stacco) => {
        const c = document.createElement('canvas');
        c.width = cv.width; c.height = b - a;
        c.getContext('2d').drawImage(cv, 0, a, cv.width, b - a, 0, 0, cv.width, b - a);
        foglio.pezzi.push({ src: c.toDataURL('image/jpeg', 0.88), largo: cv.width * k, alto: (b - a) * k, numero, segue });
        resta -= (b - a) * k + stacco;
      };
      while (y < giu) {
        const vuoto = !foglio.pezzi.length, stacco = vuoto ? 0 : STACCO, spazio = resta - stacco;
        if ((giu - y) * k <= spazio + (vuoto ? 0.01 : FOGLIO_ALTO * STRETTA)) { metti(y, giu, stacco); break; }
        // su un foglio già iniziato si spezza solo se qui resta un pezzo che si legge; su un foglio
        // vuoto solo oltre metà foglio, e senza strisce bianche con un taglio netto
        const minimo = vuoto ? FOGLIO_ALTO / 2 : PEZZO_MINIMO;
        let taglio = spazio >= minimo ? puntoDiTaglio(bianca, y + Math.ceil(minimo / k), y + Math.floor(spazio / k)) : null;
        if (!taglio && vuoto) taglio = y + Math.floor(spazio / k);
        if (taglio) {
          metti(y, taglio, stacco);
          let dopo = taglio;
          while (dopo < giu && bianca[dopo]) dopo++;
          if (dopo >= giu) break;   // sotto il taglio c'era solo il margine bianco: la pagina è finita
          y = Math.max(taglio, dopo - bordo);
          segue = true;
        }
        nuovo();
      }
      // l'ultimo «nuovo()» dopo un taglio in fondo alla pagina può restare vuoto: lo toglie fine()
    }
    // i fogli pieni; quelli che sforano un poco si stringono: le pagine rimpicciolite tutte della stessa misura
    function fine() {
      const pieni = fogli.filter(f => f.pezzi.length);
      for (const f of pieni) {
        const stacchi = (f.pezzi.length - 1) * STACCO, alto = f.pezzi.reduce((t, p) => t + p.alto, 0);
        if (alto + stacchi > FOGLIO_ALTO) f.pezzi.forEach(p => { p.largo *= (FOGLIO_ALTO - stacchi) / alto; });
      }
      return pieni;
    }
    return { aggiungi, fine };
  }
  // una foto pronta per il foglio: girata come va (EXIF) e ridotta, il lato lungo a 2000 px
  async function immagineStampa(blob) {
    try {
      const bmp = await createImageBitmap(blob);
      const k = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
      const cv = document.createElement('canvas');
      cv.width = Math.max(1, Math.round(bmp.width * k)); cv.height = Math.max(1, Math.round(bmp.height * k));
      const ctx = cv.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
      ctx.drawImage(bmp, 0, 0, cv.width, cv.height);
      if (bmp.close) bmp.close();
      return cv.toDataURL('image/jpeg', 0.86);
    } catch (e) {
      // un formato che il browser non ridisegna: entra com'è
      return new Promise((ok, ko) => {
        const r = new FileReader();
        r.onload = () => ok(r.result); r.onerror = () => ko(r.error);
        r.readAsDataURL(blob);
      });
    }
  }
  // ogni voce (foto, o pagina di un PDF) su una pagina sua, con la barra del riferimento; una ricevuta
  // che non si legge ha la sua pagina con l'avviso. Poi si apre la finestra di stampa.
  async function ricevuteNelFoglio(w, voci) {
    const box = w.document.getElementById('ricevute');
    const attesa = w.document.createElement('p');
    attesa.className = 'attesa';
    if (voci.length) box.append(attesa);
    const immagini = [];
    const pagina = (v, destra, contenuto) => {
      const sez = w.document.createElement('section');
      sez.className = 'allegato';
      sez.innerHTML = `<div class="barra"><div><b>${escH(v.rif)}</b>${escH(v.titolo)}</div><span class="pic">${escH(destra)}</span></div>`;
      sez.append(contenuto);
      box.insertBefore(sez, attesa);
    };
    for (const [i, v] of voci.entries()) {
      attesa.textContent = `${T.preparo_ricevute} ${i + 1}/${voci.length}`;
      let fogli = [], foto = null, lette = 0, totale = 0;
      try {
        const { data: blob, error } = await sb.storage.from(RICEVUTE).download(v.ricevuta);
        if (error || !blob) throw error || new Error('ricevuta_vuota');
        if (/\.pdf$/i.test(v.ricevuta)) {
          const imp = impaginaPdf();
          ({ lette, totale } = await paginePdf(blob, imp.aggiungi));
          fogli = imp.fine();
        } else foto = await immagineStampa(blob);
      } catch (e) { console.warn('ricevuta non inclusa', e); fogli = []; foto = null; }
      if (w.closed) return;
      if (foto) {
        const img = w.document.createElement('img');
        img.src = foto; img.alt = v.titolo;
        immagini.push(img);
        pagina(v, v.dettaglio, img);
        continue;
      }
      if (!fogli.length) {
        const p = w.document.createElement('p');
        p.className = 'manca'; p.textContent = T.ricevuta_non_inclusa;
        pagina(v, v.dettaglio, p);
        continue;
      }
      // un foglio per volta: i pezzi di pagina nella cornice, con la riga tratteggiata dove cambia pagina
      fogli.forEach((f, k) => {
        const cornice = w.document.createElement('div');
        cornice.className = 'pagine';
        cornice.style.width = Math.max(...f.pezzi.map(p => p.largo)).toFixed(2) + 'mm';
        f.pezzi.forEach((p, j) => {
          if (j) cornice.append(Object.assign(w.document.createElement('div'), { className: 'salto' }));
          const img = w.document.createElement('img');
          img.src = p.src; img.alt = v.titolo; img.style.width = p.largo.toFixed(2) + 'mm';
          immagini.push(img);
          cornice.append(img);
        });
        const n = [...new Set(f.pezzi.map(p => p.numero))];
        const quali = totale < 2 ? null : n.length === 1 ? T.st_pagina_di(n[0], totale) : T.st_pagine_di(n[0], n[n.length - 1], totale);
        const destra = [v.dettaglio, quali, f.pezzi[0].segue ? T.st_segue : null,
          k === fogli.length - 1 && totale > lette ? T.ricevuta_pagine(lette, totale) : null];
        pagina(v, destra.filter(Boolean).join(' · '), cornice);
      });
    }
    attesa.remove();
    // le immagini sono data URL: si caricano subito; decode() no, in una scheda che il browser tiene dietro
    // può non finire mai. Al massimo 15 secondi, poi si stampa comunque
    const caricata = x => (x.complete ? Promise.resolve() : new Promise(ok => { x.onload = x.onerror = ok; }));
    await Promise.race([Promise.all(immagini.map(caricata)), new Promise(r => setTimeout(r, 15000))]);
    await new Promise(r => setTimeout(r, 300));
    if (!w.closed) w.print();
  }

  // ------------------------------------------------------------ commesse
  // Migrazione 15. Una commessa (o gruppo di spese) raccoglie spese di persone e
  // note diverse: l'estratto converte tutto nella valuta della commessa (cambio
  // BCE del giorno della spesa) e diventa la nota spese da mandare al cliente.
  let elencoCommesse = [];
  const etichettaCommessa = c => `${c.codice} · ${c.nome}`;
  const selectCommessa = (valore, vuoto) => el('select', {},
    el('option', { value: '' }, vuoto || T.nessuna_commessa),
    elencoCommesse.filter(c => c.attiva || c.id === valore).map(c =>
      el('option', { value: c.id, selected: c.id === valore }, etichettaCommessa(c) + (c.attiva ? '' : ` (${T.chiusa})`))));

  async function vistaCommesse(main) {
    elencoCommesse = await rpc('commesse_elenco');
    const ammesse = societaPer('ufficio_personale', 'direzione');
    const f = {
      codice: el('input', { type: 'text', maxlength: '30', required: true, placeholder: 'DELTA-26', autocapitalize: 'characters' }),
      nome: el('input', { type: 'text', maxlength: '120', required: true, placeholder: T.nome_commessa_ph }),
      cliente: el('input', { type: 'text', maxlength: '120' }),
      societa: el('select', {}, ammesse.map(s => el('option', { value: s.id }, s.nome))),
      valuta: el('select', {}, VALUTE.map(v => el('option', { value: v }, v))),
    };
    const vSoc = () => { f.valuta.value = VALUTA_SOCIETA[f.societa.value] || 'EUR'; };
    f.societa.addEventListener('change', vSoc); vSoc();
    const msg = el('p', { class: 'msg', role: 'status' });
    const nuova = el('details', { class: 'card' }, el('summary', {}, T.nuova_commessa),
      el('form', { onsubmit: async e => {
        e.preventDefault();
        try {
          const id = await rpc('commessa_salva', { dati: { codice: f.codice.value, nome: f.nome.value, cliente: f.cliente.value,
            societa: f.societa.value, valuta: f.valuta.value } });
          avviso(T.commessa_salvata);
          await mostraSezione();
          apriCommessa(id);
        } catch (x) { msg.textContent = messaggioErrore(x); msg.className = 'msg err'; }
      } },
        el('div', { class: 'modulo', style: 'margin-top:10px' },
          campo(T.codice_commessa, f.codice, T.codice_aiuto), campo(T.nome_commessa, f.nome), campo(T.cliente_commessa, f.cliente),
          campo(T.societa_fattura, f.societa), campo(T.valuta_estratto, f.valuta)),
        el('div', { class: 'azioni-modulo' }, el('button', { class: 'btn primary', type: 'submit' }, T.salva_btn), msg)));
    const righe = elencoCommesse.map(c => el('tr', { class: 'cliccabile', onclick: () => apriCommessa(c.id) },
      el('td', {}, el('strong', {}, c.codice), el('span', { class: 'sotto' }, [c.nome, c.cliente].filter(Boolean).join(' · '))),
      el('td', {}, nomeSocieta(c.societa)),
      el('td', {}, c.valuta),
      el('td', { class: 'num' }, String(c.n_spese), Number(c.n_spese) !== Number(c.n_rifatturabili)
        ? el('span', { class: 'sotto' }, T.di_cui_rifatturabili(Number(c.n_rifatturabili))) : null),
      el('td', {}, el('span', { class: 'stato ' + (c.attiva ? 'approvata' : 'annullata') }, c.attiva ? T.attiva_commessa_breve : T.chiusa)),
      el('td', { class: 'azioni' }, el('button', { class: 'btn piccolo', type: 'button',
        onclick: e => { e.stopPropagation(); apriCommessa(c.id); } }, T.apri))));
    metti(main, 
      el('div', { class: 'sezione-testa' }, el('div', {}, el('h1', {}, T.sez_commesse), el('p', { class: 'spiega' }, T.commesse_spiega))),
      ammesse.length ? nuova : null,
      el('div', { class: 'card' }, tabella([T.commessa, T.societa_fattura, T.valuta, { t: T.spese_col, c: 'num' }, T.stato, ''], righe,
        T.nessuna_commessa_ancora)));
  }

  const filtriEstratto = { dal: '', al: '', daApprovare: false, bozze: false, persone: true, vista: 'interno' };
  async function apriCommessa(id) {
    let c;
    try { elencoCommesse = await rpc('commesse_elenco'); c = elencoCommesse.find(x => x.id === id); } catch (e) { errore(e); return; }
    if (!c) return;
    const corpo = el('div', {});
    apriVelo(el('div', { class: 'pannello largo', role: 'dialog', 'aria-modal': 'true', 'aria-label': c.nome },
      el('div', { class: 'pannello-testa' },
        el('div', {}, el('h2', {}, etichettaCommessa(c)), el('span', { class: 'sotto' },
          [c.cliente, nomeSocieta(c.societa), c.valuta, c.attiva ? null : T.chiusa].filter(Boolean).join(' · '))),
        el('button', { class: 'btn piccolo', type: 'button', onclick: chiudiPannello }, T.chiudi)),
      corpo));
    // --- dati della commessa
    if (c.gestisci) {
      const f = {
        codice: el('input', { type: 'text', value: c.codice, maxlength: '30', required: true }),
        nome: el('input', { type: 'text', value: c.nome, maxlength: '120', required: true }),
        cliente: el('input', { type: 'text', value: c.cliente || '', maxlength: '120' }),
        societa: el('select', {}, societaPer('ufficio_personale', 'direzione').map(s =>
          el('option', { value: s.id, selected: s.id === c.societa }, s.nome))),
        valuta: el('select', {}, VALUTE.map(v => el('option', { value: v, selected: v === c.valuta }, v))),
        attiva: el('input', { type: 'checkbox', checked: c.attiva }),
      };
      const msg = el('p', { class: 'msg', role: 'status' });
      corpo.append(el('details', { class: 'card' }, el('summary', {}, T.dati_commessa),
        el('form', { onsubmit: async e => {
          e.preventDefault();
          try {
            await rpc('commessa_salva', { dati: { id: c.id, codice: f.codice.value, nome: f.nome.value, cliente: f.cliente.value,
              societa: f.societa.value, valuta: f.valuta.value, attiva: f.attiva.checked } });
            avviso(T.commessa_salvata);
            await mostraSezione();
            apriCommessa(c.id);
          } catch (x) { msg.textContent = messaggioErrore(x); msg.className = 'msg err'; }
        } },
          el('div', { class: 'modulo', style: 'margin-top:10px' },
            campo(T.codice_commessa, f.codice), campo(T.nome_commessa, f.nome), campo(T.cliente_commessa, f.cliente),
            campo(T.societa_fattura, f.societa), campo(T.valuta_estratto, f.valuta),
            el('label', { class: 'campo spunta' }, f.attiva, T.attiva_commessa)),
          el('div', { class: 'azioni-modulo' }, el('button', { class: 'btn primary', type: 'submit' }, T.salva_btn), msg))));
    }
    // --- spese della commessa: report interno (tutte le spese imputate alla
    // commessa) ed estratto per il cliente (solo quelle da rifatturare). Chiesto da
    // Franco il 6/12/2026: «da rifatturare» non decide se una spesa si vede, decide
    // solo se va al cliente. Nel report interno chi approva la segna o la toglie.
    const fe = filtriEstratto;
    const dal = el('input', { type: 'date', value: fe.dal }), al = el('input', { type: 'date', value: fe.al });
    const daApprovare = el('input', { type: 'checkbox', checked: fe.daApprovare });
    const bozze = el('input', { type: 'checkbox', checked: fe.bozze });
    const persone = el('input', { type: 'checkbox', checked: fe.persone });
    // le due spunte sugli stati servono solo all'estratto per il cliente
    const spuntaInviate = el('label', { class: 'campo spunta', hidden: fe.vista !== 'cliente' }, daApprovare, T.includi_da_approvare);
    const spuntaBozze = el('label', { class: 'campo spunta', hidden: fe.vista !== 'cliente' }, bozze, T.includi_bozze);
    const vista = el('div', { class: 'aree vista-report', role: 'group', 'aria-label': T.vista_report });
    const box = el('div', {}, el('p', { class: 'carica' }, T.carico));
    let tutte = [];
    const cambi = {};
    const converti = async r => {
      if (r.importo == null) return null;
      if (r.valuta === c.valuta) return Number(r.importo);
      if (r.valuta_nota === c.valuta && r.importo_nota != null) return Number(r.importo_nota);
      const k = `${r.data}|${r.valuta}`;
      if (!(k in cambi)) cambi[k] = await cambioBce(r.data, r.valuta, c.valuta);
      const t = cambi[k];
      return t && t.cambio ? Math.round(Number(r.importo) * Number(t.cambio) * 100) / 100 : null;
    };
    const somma = l => Math.round(l.reduce((t, r) => t + (r.in_commessa || 0), 0) * 100) / 100;
    // tutte le spese della commessa nel periodo, in qualunque stato (note respinte escluse)
    const carica = async () => {
      Object.assign(fe, { dal: dal.value, al: al.value });
      metti(box, el('p', { class: 'carica' }, T.carico));
      try {
        tutte = (await rpc('commessa_estratto', { cid: c.id, dal: dal.value || null, al: al.value || null,
          stati: ['bozza', 'da_correggere', 'inviata', 'approvata', 'rimborsata'], solo_rifatturabili: false })).righe;
      } catch (e) { metti(box, el('p', { class: 'vuoto' }, T.carica_errore)); errore(e); return; }
      for (const r of tutte) r.in_commessa = await converti(r);
      mostra();
    };
    const mostra = () => {
      Object.assign(fe, { daApprovare: daApprovare.checked, bozze: bozze.checked, persone: persone.checked });
      const interno = fe.vista !== 'cliente';
      const stati = ['approvata', 'rimborsata', ...(daApprovare.checked ? ['inviata'] : []),
        ...(bozze.checked ? ['bozza', 'da_correggere'] : [])];
      const daRif = tutte.filter(r => r.rifatturabile);
      const perCliente = daRif.filter(r => stati.includes(r.stato));
      const righe = interno ? tutte : perCliente;
      metti(vista, [['interno', T.report_interno, tutte.length], ['cliente', T.estratto, perCliente.length]].map(([v, t, n]) =>
        el('button', { class: 'area-btn', type: 'button', 'aria-pressed': String(interno ? v === 'interno' : v === 'cliente'),
          onclick: () => { fe.vista = v; mostra(); } }, t, el('span', { class: 'conta' }, String(n)))));
      spuntaInviate.hidden = spuntaBozze.hidden = interno;
      // per il cliente: le spese da rifatturare che restano fuori e la spunta che le fa
      // entrare; quelle non da rifatturare restano nel report interno
      const inBozza = interno || bozze.checked ? [] : daRif.filter(r => r.stato === 'bozza' || r.stato === 'da_correggere');
      const daApprov = interno || daApprovare.checked ? [] : daRif.filter(r => r.stato === 'inviata');
      const nonRif = interno ? 0 : tutte.length - daRif.length;
      const noteBozza = [...new Set(inBozza.map(r => r.numero))].sort((a, b) => a - b).map(n => T.nota_n(n)).join(', ');
      const mancanti = righe.filter(r => r.in_commessa == null).length;
      const totale = somma(righe);
      const tr = righe.map(r => el('tr', {},
        el('td', {}, data(r.data)),
        persone.checked ? el('td', {}, r.persona) : null,
        el('td', {}, r.descrizione || '', el('span', { class: 'sotto' }, [nomeCategoria(r.categoria), r.esercente,
          r.km != null ? `${num(r.km)} ${r.unita || 'km'} · ${itinerario(r)}` : null].filter(Boolean).join(' · '))),
        el('td', { class: 'num' }, soldi(r.importo, r.valuta)),
        el('td', { class: 'num' }, r.in_commessa != null ? soldi(r.in_commessa, c.valuta) : el('span', { class: 'attenzione' }, T.cambio_mancante_riga)),
        el('td', {}, T.nota_n(r.numero), el('span', { class: 'sotto' }, T['nota_' + r.stato] || r.stato)),
        interno ? el('td', {}, r.gestisci
          ? el('input', { type: 'checkbox', checked: !!r.rifatturabile,
              'aria-label': `${T.rifatturabile_lbl}: ${data(r.data)} ${r.descrizione || ''}`.trim(),
              onchange: async e => {
                const si = e.target.checked;
                try { await rpc('spesa_commessa', { sid: r.id, cid: c.id, rifatturabile: si }); r.rifatturabile = si; avviso(T.salvato); mostra(); }
                catch (x) { e.target.checked = !si; errore(x); }
              } })
          : (r.rifatturabile ? T.si : T.no)) : null,
        el('td', { class: 'azioni' }, r.gestisci ? conConferma(T.togli_da_commessa, T.conferma_togli_commessa, async () => {
          try { await rpc('spesa_commessa', { sid: r.id, cid: null, rifatturabile: true }); avviso(T.salvato); carica(); }
          catch (e) { errore(e); }
        }, 'neg') : null)));
      const intest = [T.data_spesa, persone.checked ? T.persona : null, T.motivo, { t: T.importo, c: 'num' },
        { t: T.importo_in(c.valuta), c: 'num' }, T.nota_col, interno ? T.col_da_rifatturare : null, ''].filter(Boolean);
      metti(box,
        inBozza.length ? el('p', { class: 'attenzione', role: 'note' }, T.estratto_in_bozza(inBozza.length, noteBozza)) : null,
        daApprov.length ? el('p', { class: 'attenzione', role: 'note' }, T.estratto_da_approvare(daApprov.length)) : null,
        nonRif ? el('p', { class: 'spiega', role: 'note' }, T.estratto_non_rifatturabili(nonRif)) : null,
        tabella(intest, tr, interno ? T.nessuna_spesa_interna : T.nessuna_spesa_commessa),
        righe.length ? el('p', { class: 'totale-estratto' }, `${T.totale}: `, el('strong', {}, soldi(totale, c.valuta)),
          interno ? ' · ' + T.di_cui_rifatturare(soldi(somma(daRif), c.valuta)) : null,
          mancanti ? el('span', { class: 'attenzione' }, ' · ' + T.righe_senza_cambio(mancanti)) : null) : null,
        el('div', { class: 'azioni-modulo' },
          el('button', { class: 'btn primary', type: 'button', disabled: !righe.length,
            onclick: () => stampaEstratto(c, righe, totale, persone.checked, interno) }, interno ? T.stampa_interno : T.pdf_cliente),
          el('button', { class: 'btn', type: 'button', disabled: !righe.length, onclick: () => csvEstratto(c, righe, interno) }, T.scarica_csv)));
    };
    [dal, al].forEach(x => x.addEventListener('change', carica));
    [daApprovare, bozze, persone].forEach(x => x.addEventListener('change', mostra));
    corpo.append(el('div', { class: 'card' }, el('h3', {}, T.spese_commessa),
      el('p', { class: 'spiega', style: 'margin:2px 0 10px' }, T.spese_commessa_spiega(c.valuta)),
      vista,
      el('div', { class: 'filtri' }, campo(T.disp_dal, dal), campo(T.disp_al, al), spuntaInviate, spuntaBozze,
        el('label', { class: 'campo spunta' }, persone, T.mostra_persone)),
      box));
    carica();
  }

  function csvEstratto(c, righe, interno) {
    const n2 = v => (v == null || v === '' ? '' : (L === 'it' ? String(Number(v)).replace('.', ',') : String(Number(v))));
    const out = [[T.data_spesa, T.persona, T.categoria, T.motivo, T.esercente, T.paese, T.importo, T.valuta, T.importo_in(c.valuta),
      T.iva_col, T.iva_per_aliquota, T.importo_esente, T.nota_col, T.stato, T.rifatturabile_lbl]];
    for (const r of righe) out.push([data(r.data), r.persona, L === 'it' ? r.categoria_it : r.categoria_en, r.descrizione, r.esercente,
      r.paese, n2(r.importo), r.valuta, n2(r.in_commessa), n2(r.iva),
      (r.iva_righe || []).map(x => `${n2(x.aliquota)}%: ${n2(x.imponibile)} + ${n2(x.imposta)}`).join('; '), n2(r.importo_esente),
      r.numero, T['nota_' + r.stato] || r.stato, r.rifatturabile ? T.si : T.no]);
    scaricaCsv(`commessa-${c.codice}-${interno ? 'interno' : 'cliente'}.csv`, out);
  }

  // la nota spese per il cliente: intestazione, spese convertite nella valuta della commessa, totale e ricevute
  // (l'estratto conto della carta no: ha anche righe che al cliente non vanno mostrate). Con «interno» è il
  // report interno: tutte le spese, con la nota, il suo stato e se sono da rifatturare.
  async function stampaEstratto(c, righe, totale, conPersone, interno) {
    const w = window.open('', '_blank');
    if (!w) return;
    const { voci, rif } = allegatiNumerati(righe, r => ({
      titolo: [data(r.data), r.descrizione || nomeCategoria(r.categoria)].filter(Boolean).join(' · '),
      dettaglio: [conPersone ? r.persona : null, soldi(r.importo, r.valuta)].filter(Boolean).join(' · ') }));
    const estere = righe.some(r => r.valuta !== c.valuta);
    const tr = righe.map((r, i) => `<tr><td class="n">${i + 1}</td><td class="d">${escH(data(r.data))}</td>
      ${conPersone ? `<td>${escH(r.persona)}</td>` : ''}
      <td>${escH(r.descrizione || '')}<span class="pic">${escH([nomeCategoria(r.categoria), r.esercente,
        r.km != null ? `${num(r.km)} ${r.unita || 'km'} · ${itinerario(r)}` : null].filter(Boolean).join(' · '))}</span></td>
      ${estere ? `<td class="num">${escH(soldi(r.importo, r.valuta))}</td>` : ''}
      <td class="num">${escH(r.in_commessa != null ? soldi(r.in_commessa, c.valuta) : T.cambio_mancante_riga)}</td>
      ${interno ? `<td>${escH(T.nota_n(r.numero))}<span class="pic">${escH(T['nota_' + r.stato] || r.stato)}</span></td>
      <td>${escH(r.rifatturabile ? T.si : T.no)}</td>` : ''}
      <td>${rifTesto(rif.get(r))}</td></tr>`).join('');
    const prima = 3 + (conPersone ? 1 : 0) + (estere ? 1 : 0);
    const daRif = Math.round(righe.filter(r => r.rifatturabile).reduce((t, r) => t + (r.in_commessa || 0), 0) * 100) / 100;
    scriviFoglio(w, interno ? T.report_interno_titolo(c.codice) : T.nota_cliente_titolo(c.codice),
      `${T.st_generato(data(oggi()))} · ${T.commessa} ${c.codice}`, `
      ${testaFoglio({ tipo: interno ? T.st_report_interno : T.st_nota_cliente, titolo: c.nome,
        sotto: c.cliente ? T.per_cliente(c.cliente) : '', soc: c.societa })}
      ${infoFoglio([[T.cliente, c.cliente], [T.commessa, c.codice], [T.st_periodo, periodoDi(righe)], [T.st_valuta, c.valuta]])}
      ${cifreFoglio([[T.st_spese, String(righe.length)], [T.st_allegati, String(voci.length)],
        ...(interno ? [[T.col_da_rifatturare, soldi(daRif, c.valuta)]] : []), [T.totale, soldi(totale, c.valuta), true]])}
      <h2>${escH(T.st_dettaglio)}</h2>
      <table><thead><tr><th class="n">#</th><th>${escH(T.data_spesa)}</th>${conPersone ? `<th>${escH(T.persona)}</th>` : ''}
        <th class="motivo">${escH(T.motivo)}</th>${estere ? `<th class="num">${escH(T.importo_originale)}</th>` : ''}
        <th class="num">${escH(T.importo_in(c.valuta))}</th>${interno ? `<th>${escH(T.nota_col)}</th><th>${escH(T.col_da_rifatturare)}</th>` : ''}
        <th>${escH(T.st_rif)}</th></tr></thead>
        <tbody>${tr}</tbody>
        <tfoot><tr><td colspan="${prima}">${escH(T.totale)}</td><td class="num">${escH(soldi(totale, c.valuta))}</td>
          <td colspan="${interno ? 3 : 1}"></td></tr></tfoot></table>
      <p class="spiega">${escH(estere ? T.cambi_nota : voci.length ? T.st_allegati_spiega(voci.length) : '')}</p>`);
    await ricevuteNelFoglio(w, voci);
  }

  // ---------------------------------------------- note di tutti (ufficio)
  // la voce «Spese» di Gestione: da approvare | da rimborsare | tutte | commesse | impostazioni (26/12/2026). Il
  // consulente ha una pagina sola: le note rimborsate in busta paga e il file per Excel
  let socNote = '', meseNote = null, socExport = null;
  async function vistaNoteUfficio(main, quale) {
    const soloConsulente = !gestore();
    // migrazione 53: tariffe da confermare e note non ancora consegnate, insieme a quelle da approvare
    const [tariffe, daConsegnare] = soloConsulente || quale !== 'da_approvare' ? [[], []]
      : await Promise.all([rpc('veicoli_da_confermare').catch(() => []), rpc('note_da_consegnare', { tutti: true }).catch(() => [])]);
    let note = await rpc('note_elenco', { solo: soloConsulente ? 'busta_paga' : quale === 'da_approvare' ? 'da_approvare' : null });
    // le bozze degli altri non si guardano: sono ancora in lavorazione
    note = note.filter(n => n.stato !== 'bozza' || n.mia);
    if (quale === 'da_rimborsare') note = note.filter(n => n.stato === 'approvata');
    const ammesse = societaPer('ufficio_personale', 'consulente');
    if (socNote && !ammesse.some(s => s.id === socNote)) socNote = '';
    const diSoc = x => !socNote || x.societa === socNote;
    const consegna = daConsegnare.filter(diSoc), attese = tariffe.filter(diSoc);
    metti(main,
      el('div', { class: 'sezione-testa' }, el('div', {}, el('h1', {}, T.sez_spese_g),
        el('p', { class: 'spiega' }, soloConsulente ? T.note_spiega_consulente : quale === 'da_rimborsare' ? T.note_spiega_rimborsi : T.note_spiega_ufficio))),
      ditte(ammesse, socNote, id => { socNote = id; mostraSezione({ silenzioso: true }); }, true),
      attese.length ? el('div', { class: 'card evidenza' }, el('h3', { style: 'margin-top:0' }, T.tariffe_da_confermare),
        el('p', { class: 'spiega', style: 'margin:2px 0 8px' }, T.tariffe_spiega),
        attese.map(v => confermaTariffa(v, () => mostraSezione()))) : null,
      el('div', { class: 'card' }, tabellaNote(note.filter(diSoc), true)),
      consegna.length ? el('div', { class: 'card' }, el('h3', {}, `${T.da_consegnare_titolo} (${consegna.length})`),
        el('p', { class: 'spiega', style: 'margin:2px 0 10px' }, T.da_consegnare_spiega),
        tabellaSchede([T.persona, T.nota_col, T.mese_col, T.scadenza_col], consegna.map(x => el('tr', {},
          el('td', {}, el('strong', {}, x.persona), el('span', { class: 'sotto' }, nomeSocieta(x.societa))),
          el('td', {}, x.titolo || '', el('span', { class: 'sotto' }, `${T.nota_n(x.numero)} · ${T['nota_' + x.stato] || x.stato}`)),
          el('td', {}, meseAnno(x.mese), el('span', { class: 'sotto' }, T.n_spese(Number(x.spese)))),
          el('td', {}, x.scadenza ? data(x.scadenza) : '–',
            x.in_ritardo ? el('span', { class: 'sotto attenzione' }, T.in_ritardo) : null))), T.nessuna_da_consegnare)) : null,
      (soloConsulente || quale === 'tutte') && ammesse.length ? cardEsportaSpese(ammesse) : null);
  }
  function cardEsportaSpese(ammesse) {
    if (!meseNote) meseNote = meseCorrente();
    if (!ammesse.some(s => s.id === socExport)) socExport = (ammesse.find(s => s.id === (socNote || 'IT')) || ammesse[0]).id;
    const esporta = async () => {
      try {
        const d = new Date(meseNote + 'T00:00:00'); d.setMonth(d.getMonth() + 1); d.setDate(0);
        const fine = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        const righe = await rpc('spese_export', { soc: socExport, dal: meseNote, al: fine });
        if (!righe.length) { avviso(T.niente_da_esportare); return; }
        scaricaCsv(`note-spese-${socExport}-${meseNote.slice(0, 7)}.csv`, righeCsvSpese(righe, true));
      } catch (e) { errore(e); }
    };
    return el('div', { class: 'card' }, el('h3', {}, T.esporta_spese),
      el('p', { class: 'spiega', style: 'margin:2px 0 10px' }, T.esporta_spiega),
      el('div', { class: 'filtri' },
        ammesse.length > 1 ? el('select', { class: 'filtro', 'aria-label': T.societa, onchange: e => { socExport = e.target.value; } },
          ammesse.map(s => el('option', { value: s.id, selected: s.id === socExport }, s.nome))) : null,
        selectMese(meseNote, e => { meseNote = e.target.value; }),
        el('button', { class: 'btn', type: 'button', onclick: esporta }, T.esporta)));
  }
  // il giorno di consegna delle note spese, società per società (migrazione 53)
  function vistaPreferenzeSpese(main) {
    metti(main, el('div', { class: 'sezione-testa' }, el('h1', {}, T.sez_spese_g)),
      el('div', { class: 'card' }, el('h3', {}, T.consegna_giorno),
        el('p', { class: 'spiega', style: 'margin:2px 0 10px' }, T.consegna_spiega),
        el('div', { class: 'dati' }, societaPer('ufficio_personale').map(x => el('label', { class: 'dato' }, el('span', {}, x.nome),
          el('select', { class: 'filtro', 'aria-label': `${T.consegna_giorno} · ${x.nome}`, onchange: async e => {
            try {
              await rpc('note_consegna_imposta', { soc: x.id, giorno: e.target.value ? Number(e.target.value) : null });
              societa = await rpc('societa_elenco');
              avviso(T.consegna_salvato);
              await contaDaDecidere();
              mostraSezione();
            } catch (y) { errore(y); }
          } }, el('option', { value: '' }, T.consegna_nessuno),
            Array.from({ length: 28 }, (_, i) => el('option', { value: String(i + 1), selected: x.note_consegna_giorno === i + 1 }, T.giorno_n(i + 1)))))))));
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
    if (!avviata) {
      window.addEventListener('hashchange', () => { chiudiPannello(); mostraSezione(); });
      avviaControlli();
    }
    avviata = true;
    await contaDaDecidere();
    mostraSezione();
  };
})();
