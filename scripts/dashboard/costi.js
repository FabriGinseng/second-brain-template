// Scheda Smistatore dentro Consumi: quanto costa il lavoro dello smistatore e quanto sarebbe costato con Opus.
// Parla solo con /api/orchestratore/attivo e /api/orchestratore/statistiche (il server lancia lo smistatore). Il DOM si
// costruisce con createElement e textContent: nessun HTML da stringhe.
(function () {
  const STATO = { giorni: 30, richiesta: 0, larghezza: 0, dati: null, periodo: null };
  const GIORNI = [7, 30, 90];
  const TETTO_MENSILE = 20;  // dollari: circa il prezzo del piano Claude Pro; la spesa dello smistatore non dovrebbe superarlo
  const $ = id => document.getElementById(id);
  const SVG = 'http://www.w3.org/2000/svg';
  const euro = new Intl.NumberFormat('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const dollari = v => (v > 0 && v < 0.01 ? 'meno di 0,01' : euro.format(v)) + ' $';  // il classificatore costa frazioni di centesimo
  const dataBreve = g => new Date(g + 'T12:00').toLocaleDateString('it-IT', { day: 'numeric', month: 'short' });
  const dataLunga = g => new Date(g + 'T12:00').toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' });
  const CODICI = { assente: 'lo smistatore non è raggiungibile', timeout: 'ci ha messo troppo', uscita: 'ha risposto in modo inatteso', smistatore: 'ha dato un errore' };

  function nodo(tag, classe, figli) {
    const n = document.createElement(tag);
    if (classe) n.className = classe;
    (figli || []).forEach(f => n.appendChild(typeof f === 'string' ? document.createTextNode(f) : f));
    return n;
  }
  function sv(tag, attributi) {
    const n = document.createElementNS(SVG, tag);
    for (const k in attributi || {}) n.setAttribute(k, attributi[k]);
    return n;
  }
  function testo(x, y, classe, valore, ancora) {
    const t = sv('text', { x, y, class: classe, 'text-anchor': ancora || 'middle' });
    t.textContent = valore;
    return t;
  }

  function riepilogo(d) {
    const confronto = (d.giornaliero || []).some(g => g.costo_opus != null);
    const voce = (valore, etichetta, classe) => {
      const b = nodo('b', classe || '', [valore]);
      return nodo('li', '', [b, nodo('span', '', [etichetta])]);
    };
    return nodo('ul', 'riepilogo', [
      voce(dollari(d.costo_reale), 'speso sui modelli aperti'),
      voce(confronto ? dollari(d.costo_opus.valore) : '–', 'con Opus, stesso lavoro'),
      voce(confronto ? dollari(d.risparmio) : '–', 'risparmio', confronto && d.risparmio < 0 ? 'attenzione' : '')
    ]);
  }

  // Spesa del mese in corso contro il tetto. Si calcola solo se il periodo scelto copre tutto il mese (altrimenti sarebbe parziale).
  function tetto(d) {
    const g = d.giornaliero || [];
    if (!g.length) return null;
    const ultimo = g[g.length - 1].giorno, mese = ultimo.slice(0, 7);
    if (g.length < Number(ultimo.slice(8))) return nodo('p', 'sub', ['Per il tetto mensile scegli 30 o 90 giorni: con questo periodo il mese in corso non è tutto compreso.']);
    const speso = g.filter(x => x.giorno.startsWith(mese)).reduce((s, x) => s + x.costo, 0);
    const parte = Math.round((speso / TETTO_MENSILE) * 100);
    const p = nodo('p', 'sub', ['Questo mese: ' + dollari(speso) + ' di ' + dollari(TETTO_MENSILE) + ' (' + parte + '%).' + (speso > TETTO_MENSILE ? ' Tetto superato.' : '')]);
    if (speso > TETTO_MENSILE) p.classList.add('errore');
    return p;
  }

  // Il confronto con Opus vale solo per i tentativi con costo e token: gli altri lo dicono qui, accanto ai numeri.
  function avviso(d) {
    const senza = d.costo_opus.righe_senza_stima, stimate = d.costo_opus.righe_stimate;
    const frasi = [];
    if (senza) frasi.push(senza + (senza === 1 ? ' tentativo senza token non entra' : ' tentativi senza token non entrano') + ' nel confronto con Opus.');
    if (stimate) frasi.push(stimate + (stimate === 1 ? ' riga usa' : ' righe usano') + ' una stima (80% input, 20% output): sono tentativi vecchi, senza il dettaglio dei token.');
    return frasi.length ? nodo('p', 'sub', [frasi.join(' ')]) : null;
  }

  // Costo per giorno: una serie, una tinta, il tratto dell'Opus solo dove i token ci sono. Stesso disegno del grafico di Claude.
  function grafico(giorni) {
    const alti = giorni.map(g => Math.max(g.costo, g.costo_opus || 0));
    const max = Math.max(0.01, ...alti);
    const passo = [1, 2, 2.5, 5, 10].map(m => m * 10 ** Math.floor(Math.log10(max / 4))).find(v => v >= max / 4) || max;
    const alto = Math.ceil(max / passo) * passo;
    const W = STATO.larghezza = Math.max(560, Math.round($('costi-contenuto').clientWidth) || 900), H = 240, sx = 56, bx = 28, by = 190;
    const larg = (W - sx - bx) / giorni.length;
    const ogni = Math.max(giorni.length <= 8 ? 1 : W < 700 ? 3 : 2, Math.ceil(48 / larg));
    const svg = sv('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Costo dello smistatore in ciascuno degli ultimi ' + giorni.length + ' giorni' });
    for (let v = 0; v <= alto + 1e-9; v += passo) {
      const y = by - (v / alto) * (by - 14);
      svg.append(sv('line', { x1: sx, x2: W - bx, y1: y, y2: y, class: 'griglia' }), testo(sx - 8, y + 4, 'asse-testo', euro.format(v), 'end'));
    }
    giorni.forEach((g, i) => {
      const h = (g.costo / alto) * (by - 14), x = sx + i * larg + larg * 0.16, w = larg * 0.68;
      const ultima = i === giorni.length - 1;
      const r = sv('rect', { x, y: by - h, width: w, height: Math.max(h, g.costo ? 2 : 0), rx: 3, class: 'colonna' + (ultima ? ' ultima' : '') });
      const tip = sv('title');
      tip.textContent = dataLunga(g.giorno) + ': ' + dollari(g.costo) + (g.costo_opus != null ? ', con Opus ' + dollari(g.costo_opus) : ', senza stima su Opus');
      r.append(tip);
      svg.append(r);
      if (g.costo_opus != null) {
        const y = by - (g.costo_opus / alto) * (by - 14);
        svg.append(sv('line', { x1: x - 2, x2: x + w + 2, y1: y, y2: y, class: 'segno-opus' }));
      }
      if (ultima && g.costo) svg.append(testo(x + w / 2, by - h - 6, 'asse-testo valore', euro.format(g.costo)));
      if ((giorni.length - i) % ogni === 0) svg.append(testo(x + w / 2, by + 20, 'asse-testo', dataBreve(g.giorno)));
    });
    const scorri = nodo('div', 'scorri', [svg]);
    scorri.tabIndex = 0;
    scorri.setAttribute('role', 'region');
    scorri.setAttribute('aria-label', 'Grafico del costo al giorno (scorre di lato)');
    setTimeout(() => { scorri.scrollLeft = scorri.scrollWidth; }, 0);  // stretto: si parte dai giorni più recenti
    return scorri;
  }

  const ORDINE = { basso: 0, medio: 1, alto: 2 };
  function tabellaLivelli(tentativi) {
    const livelli = Object.keys(tentativi).sort((a, b) => (ORDINE[a] ?? 9) - (ORDINE[b] ?? 9));
    const testa = nodo('tr', '', [nodo('th', '', ['Livello']), ...['Tentativi', 'Accettati', 'Costo'].map(t => nodo('th', 'num', [t]))]);
    const righe = livelli.map(l => {
      const t = tentativi[l];
      return nodo('tr', '', [nodo('td', '', [l === '?' ? 'senza livello' : l]), nodo('td', 'num', [String(t.n)]), nodo('td', 'num', [String(t.accettati)]), nodo('td', 'num', [dollari(t.costo)])]);
    });
    return nodo('div', '', [nodo('table', '', [nodo('thead', '', [testa]), nodo('tbody', '', righe)])]);
  }

  function sezione(titolo, corpo) {
    return nodo('section', '', [nodo('h2', '', [titolo]), corpo]);
  }

  function pagina(d) {
    const vuoto = !Object.keys(d.tentativi).length && !d.task_classificati;
    if (vuoto) {
      return [nodo('p', 'sub', ['Nessun tentativo in questo periodo. Lo smistatore scrive qui quando esegue un task (`smistatore esegui`) o una richiesta (`smistatore chiedi`).'])];
    }
    const parti = [riepilogo(d), tetto(d), avviso(d)];
    parti.push(sezione('Costo al giorno', nodo('div', '', [grafico(d.giornaliero), nodo('p', 'sub', ['Colonna: speso. Tratto: quanto sarebbe costato con Opus; manca nei giorni senza token.'])])));
    if (Object.keys(d.tentativi).length) parti.push(sezione('Per livello', tabellaLivelli(d.tentativi)));
    const classificati = d.task_classificati, etichettati = d.task_etichettati;
    parti.push(nodo('p', 'sub', [
      'Salite di livello: ' + d.salite_di_livello + '. Task classificati dal modello: ' + classificati + ' (' + dollari(d.costo_classificazione) + '); con l\'etichetta nel piano: ' + etichettati + '.']));
    parti.push(nodo('p', 'sub', ['Il lavoro dei task alti, fatto in sessione con Claude Code, non passa dal registro dello smistatore: si vede nella scheda Claude.']));
    return parti.filter(Boolean);
  }

  function selettore() {
    const host = $('costi-periodo');
    Comp.schede(host, GIORNI.map(g => ({ id: String(g), etichetta: g + ' giorni' })), String(STATO.giorni), id => {
      STATO.giorni = Number(id);
      for (const b of host.children) { b.setAttribute('aria-pressed', String(b.dataset.id === id)); b.tabIndex = b.dataset.id === id ? 0 : -1; }
      carica();
    }, 'Periodo');
    STATO.periodo = host;
  }

  function messaggio(frase) {
    $('costi-contenuto').replaceChildren(nodo('p', 'sub', [frase]));
  }

  async function carica() {
    if (!STATO.periodo) selettore();
    const questa = ++STATO.richiesta;
    if (!STATO.dati) messaggio('caricamento…');  // la prima volta: poi si tiene il vecchio finché non arriva il nuovo
    let d;
    try {
      const r = await fetch('/api/orchestratore/statistiche?giorni=' + STATO.giorni, { cache: 'no-store' });
      d = await r.json();
      if (!r.ok) d = { attivo: true, errore: 'uscita' };
    } catch (e) { d = { attivo: true, errore: 'assente' }; }
    if (questa !== STATO.richiesta) return;  // è arrivata prima una risposta più recente
    if (!d.attivo) return messaggio('Lo smistatore non è collegato: serve la chiave «smistatore» in config.json.');
    if (d.errore) { STATO.dati = null; return messaggio('Lo smistatore non risponde (' + (CODICI[d.errore] || d.errore) + ').'); }
    STATO.dati = d;
    $('costi-contenuto').replaceChildren(...pagina(d));
  }

  // La scheda compare solo se config.json ha la chiave «smistatore»: stessa rotta leggera della scheda Orchestratore.
  async function inizializza() {
    let attivo = false;
    try { attivo = !!(await (await fetch('/api/orchestratore/attivo', { cache: 'no-store' })).json()).attivo; } catch (e) { /* senza risposta la scheda resta nascosta */ }
    $('consumi-smistatore').hidden = !attivo;
    return attivo;
  }

  new ResizeObserver(() => {
    const c = $('costi-contenuto');
    if (STATO.dati && c.clientWidth && Math.max(560, Math.round(c.clientWidth)) !== STATO.larghezza) c.replaceChildren(...pagina(STATO.dati));
  }).observe(document.body);

  window.Costi = { carica, inizializza };
})();
