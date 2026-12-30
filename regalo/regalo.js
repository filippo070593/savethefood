// La pagina di un regalo: chi ha il link vede una cosa sola, e può dire «lo prendo io». Senza account e senza app.
// Il codice sta dopo il #, così non arriva a chi serve la pagina. Quello che dice il server si scrive come testo, mai come HTML: sotto lo stesso indirizzo c'è il sito, con la dispensa di chi è entrato.
const { server, chiave } = document.currentScript.dataset
const $ = (id) => document.getElementById(id)
const codice = location.hash.slice(1)
// Quello che questo browser si ricorda. Se non può, la pagina funziona lo stesso: riaprendola dirà che è già preso
const memoria = {
  leggi(nome) { try { return localStorage.getItem(`regalo ${nome}`) } catch { return null } },
  scrivi(nome, che) { try { localStorage.setItem(`regalo ${nome}`, che) } catch {} },
}
const aCaso = () => '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) => (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16)) // crypto.randomUUID manca sui telefoni di prima del 2022
// Dice al server che a rispondere sono stato io. Si rilegge ogni volta: con lo stesso link posso aver già risposto in un'altra scheda
const nuova = aCaso(), ricevuta = () => memoria.leggi(codice) ?? nuova

const giorno = (piu) => new Date(Date.now() + piu * 864e5).toLocaleDateString('sv') // AAAA-MM-GG
const PRIMA = { entro: 'Da consumare entro', preferibilmente: 'Preferibilmente entro', stimata: 'Meglio entro' }
// «oggi», «domani», «sabato 26 dicembre»; oltre i dodici mesi anche l'anno, come nell'app
function quando(data) {
  const oggi = giorno(0), traUnAnno = `${+oggi.slice(0, 4) + 1}${oggi.slice(4)}`
  if (data === oggi) return 'oggi'
  return data === giorno(1) ? 'domani' : new Date(`${data}T12:00`).toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long', year: data > traUnAnno ? 'numeric' : undefined })
}
const scadenza = ({ scade, tipo }) => (scade ? `${PRIMA[tipo] ?? 'Entro'} ${quando(scade)}` : 'Non scade')
// Il link dura al massimo una settimana: se finisce prima della data, si dice
const finoA = ({ scade, fino }) => (fino === scade ? '' : fino === giorno(0) ? 'Puoi rispondere solo oggi.' : `Puoi rispondere fino a ${quando(fino)}.`)

// Che cosa si legge, stato per stato
const DETTO = {
  libero: (r) => ({ titolo: scadenza(r), riga: finoA(r), nota: r.tipo === 'stimata' ? `Allergie? Chiedi a ${r.da}.` : 'Allergie? Guarda l’etichetta quando lo ritiri.' }), // lo sfuso un'etichetta non ce l'ha
  tuo: (r) => ({ titolo: `È per te${memoria.leggi('nome') ? `, ${memoria.leggi('nome')}` : ''}!`, riga: `${scadenza(r)}. Per metterti d’accordo scrivi a ${r.da}: da qui non parte nessun avviso.` }),
  dato: (r) => ({ titolo: 'Ce l’hai già tu', riga: `${scadenza(r)}.` }),
  saltato: (r) => ({ titolo: `${r.da} non può più dartelo`, riga: 'Può averlo finito, o è passata la data.' }),
  preso: () => ({ titolo: 'L’ha già preso qualcuno', riga: 'Se sei tu, da un altro telefono o da un altro browser, è tutto a posto.' }),
  niente: () => ({ titolo: 'Questo link non vale più', riga: 'Chiedi a chi te l’ha mandato.' }),
  rete: () => ({ titolo: 'Non riesco a collegarmi', riga: 'Guarda se c’è rete, e riprova.' }),
}
let ultimo = ''
function mostra(r) {
  if (JSON.stringify(r) === ultimo) return // richiesto e uguale: chi sta scrivendo il nome non se ne accorge
  ultimo = JSON.stringify(r)
  const { titolo, riga = '', nota = '' } = DETTO[r.stato](r)
  document.body.className = `${r.stato} ${r.scade === giorno(0) ? 'oggi' : r.scade === giorno(1) ? 'domani' : ''}`
  $('da').textContent = r.da && r.stato !== 'saltato' ? `${r.da} regala` : ''
  $('cosa').textContent = r.cosa ?? ''
  $('cosa').className = r.cosa?.length > 26 ? 'lungo' : ''
  $('quanto').textContent = [r.quanto, r.n > 1 && `${r.n} confezioni`].filter(Boolean).join(', ')
  $('disegno').hidden = !r.disegno
  if (r.disegno) $('disegno').src = `data:image/svg+xml,${encodeURIComponent(r.disegno)}`
  $('titolo').textContent = titolo
  $('riga').textContent = riga
  $('nota').textContent = nota
  $('chiede').hidden = r.stato !== 'libero'
  $('scrive').hidden = r.stato !== 'tuo'
  $('riprova').hidden = r.stato !== 'rete'
  $('messaggio').textContent = `${r.cosa}: lo prendo io! Quando passo?`
  $('scrivi').textContent = navigator.share ? `Scrivi a ${r.da}` : 'Copia il messaggio'
}

async function chiedi(che, altro) {
  const basta = new AbortController(), tardi = setTimeout(() => basta.abort(), 12_000)
  try {
    const r = await fetch(`${server}/rest/v1/rpc/${che}`, { method: 'POST', headers: { apikey: chiave, 'Content-Type': 'application/json' }, body: JSON.stringify({ codice, ricevuta: ricevuta(), ...altro }), signal: basta.signal })
    if (r.status === 400) return { stato: 'niente' } // il link è arrivato tagliato: quello non è un codice
    if (!r.ok) throw new Error(r.status)
    return await r.json()
  } catch {
    return { stato: 'rete' }
  } finally {
    clearTimeout(tardi)
  }
}
let volta = 0
// Si mostra solo l'ultima cosa chiesta: chi risponde in ritardo non copre quella dopo
async function aggiorna(che, altro) {
  const mia = ++volta, r = await chiedi(che, altro)
  if (mia === volta && !(ultimo && che === 'regalo' && r.stato === 'rete')) mostra(r) // guardando di nuovo, se la rete non c'è resta quello che si leggeva
}
const guarda = () => (codice ? aggiorna('regalo') : mostra({ stato: 'niente' }))

$('nome').value = memoria.leggi('nome') ?? ''
$('chiede').onsubmit = async (e) => {
  e.preventDefault()
  const nome = $('nome').value.trim()
  if (!nome) return $('nome').focus()
  memoria.scrivi('nome', nome); memoria.scrivi(codice, ricevuta()) // prima di chiedere: se la risposta si perde per strada, ricaricando so che ero io
  $('prendo').disabled = true
  await aggiorna('prendi', { nome })
  $('prendo').disabled = false
}
$('scrivi').onclick = async () => {
  const text = $('messaggio').textContent
  if (navigator.share) return navigator.share({ text }).catch(() => {}) // chiuso senza scegliere
  try { await navigator.clipboard.writeText(text); $('scrivi').textContent = 'Copiato: incollalo nella chat' } catch { getSelection().selectAllChildren($('messaggio')) }
}
$('riprova').onclick = guarda
document.onvisibilitychange = () => { if (!document.hidden && !$('prendo').disabled) void guarda() } // tornando dalla chat
onhashchange = () => location.reload()
void guarda()
