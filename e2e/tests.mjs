// Definizione dei test E2E. Ogni test riceve { page, base, expect, notes }.
// Il runner (run.mjs) fa fallire il test in presenza di pageerror o errori di console.

import { installSupabaseMock, STORAGE_KEY, USERS } from './mocks/supabase.mjs'
import { ROLE_MATRIX, interventi, edifici } from './mocks/fixtures.mjs'

const PASSWORD = 'Password-Demo-1'

// Voci di menu del gestionale -> risorsa della matrice permessi_ruoli.
const MENU = [
  ['Dashboard', 'dashboard'], ['Edifici', 'edifici'], ['Richieste di intervento', 'richieste'], ['Lavori e servizi', 'interventi'],
  ['Fascicoli', 'fascicoli'], ['Report', 'report'], ['Manutenzioni', 'manutenzioni'], ['Impianti antincendio', 'antincendio'], ['Efficientamento energetico', 'energia'], ['Amministrazione', 'amministrazione'],
  ['Importazione impianti', 'import_impianti'], ['Importazione interventi', 'import_impianti'],
]
const expectedMenu = (ruolo) => MENU.filter(([, r]) => ROLE_MATRIX[ruolo]?.[r]?.includes('v')).map(([l]) => l)

async function settle(page) {
  await page.waitForLoadState('networkidle').catch(() => {})
  await page.waitForTimeout(250)
}

async function open(page, base, hash = '') {
  await page.goto(base + (hash ? '#/' + hash : ''))
  await settle(page)
}

async function menuLabels(page) {
  await page.locator('aside.sidebar nav .nav-item').first().waitFor()
  return (await page.locator('aside.sidebar nav .nav-item span').allInnerTexts()).map((s) => s.trim())
}

async function mainHeading(page) {
  const h = page.locator('main.main h1').first()
  await h.waitFor()
  return (await h.innerText()).trim()
}

// Sottosezioni di Amministrazione nell'ordine del menu interno -> indirizzo (#/amministrazione/<id>).
const ADMIN_SECTIONS = [
  ['Panoramica', ''], ['Anagrafica ente', 'ente'], ['Dashboard della Home', 'dashboard'],
  ['Utenti e ruoli', 'utenti'], ['Privilegi per ruolo', 'privilegi-ruolo'], ['Privilegi per utente', 'privilegi-utente'], ['Permessi per edificio', 'permessi-edificio'],
  ['Tipologie di impianto', 'impianti'], ['Ambiti delle richieste', 'ambiti'], ['Scuole e delegati', 'scuole'],
  ['Registro modifiche', 'registro'], ['Accesso e sistema', 'sistema'],
]

async function adminTitle(page) {
  const h = page.locator('main.main .adm-content h2').first()
  await h.waitFor()
  return (await h.innerText()).trim()
}

// Testo della sottosezione aperta, esclusa la testata comune (titolo e descrizione).
async function adminBody(page) {
  return page.locator('main.main .adm-content').evaluate((root) => [...root.children].filter((x) => !x.matches('.adm-section-head')).map((x) => x.innerText).join('\n').trim())
}

async function login(page, email, password = PASSWORD) {
  await page.getByPlaceholder('nome@ente.it').fill(email)
  await page.locator('input[type=password]').fill(password)
  await page.getByRole('button', { name: 'Accedi' }).click()
}

// Pulsanti di scrittura visibili nell'area principale (testo o title).
async function writeControls(page) {
  return page.locator('main.main').evaluate((root) => {
    const re = /^(\s*)(nuov[oa]|modifica|elimina|aggiungi|carica|risolvi|salva|importa)/i
    return [...root.querySelectorAll('button, a.btn')]
      .filter((b) => b.offsetParent !== null)
      .map((b) => (b.innerText || '').trim() || b.getAttribute('title') || b.getAttribute('aria-label') || '')
      .filter((t) => re.test(t) || /^(Modifica|Elimina|Risolvi|Risoluzione rapida)/.test(t))
  })
}

const t = (name, run, extra = {}) => ({ name, run, ...extra })

export const tests = [
  // ---------------- A. Accesso ----------------
  t('A1 login: credenziali errate mostrano errore', async ({ page, base, expect }) => {
    await installSupabaseMock(page, { user: USERS.superadmin, roles: ['superadmin'], loggedIn: false })
    await open(page, base)
    await page.getByRole('heading', { name: 'Accesso al sistema' }).waitFor()
    await login(page, USERS.superadmin.email, 'password-sbagliata')
    const err = page.locator('.notice.error')
    await err.waitFor()
    expect(/(Invalid login credentials|Email o password non corrett)/i.test(await err.innerText()), 'Messaggio di errore credenziali non mostrato: ' + await err.innerText())
    expect(await page.getByRole('heading', { name: 'Accesso al sistema' }).isVisible(), 'Dopo errore si deve restare sulla schermata di login')
  }),

  t('A2 login: utente senza ruoli applicativi non accede al gestionale', async ({ page, base, expect }) => {
    const log = await installSupabaseMock(page, { user: USERS.senza_ruolo, roles: [], loggedIn: false })
    await open(page, base)
    await login(page, USERS.senza_ruolo.email)
    await settle(page)
    await page.waitForTimeout(800)
    await page.getByRole('heading', { name: 'Accesso al sistema' }).waitFor()
    expect(!(await page.locator('aside.sidebar').count()), 'Utente senza ruoli non deve vedere il gestionale')
    expect(log.calls.some((c) => c.path.startsWith('/auth/v1/logout')), 'La sessione dell\'utente senza ruoli deve essere chiusa (logout)')
  }),

  t('A3 login: messaggio esplicativo per utente senza ruoli (regressione B-03)', async ({ page, base, expect }) => {
    await installSupabaseMock(page, { user: USERS.senza_ruolo, roles: [], loggedIn: false })
    await open(page, base)
    await login(page, USERS.senza_ruolo.email)
    await settle(page)
    await page.waitForTimeout(800)
    const err = page.locator('.notice.error')
    const msg = (await err.count()) ? await err.innerText() : '(nessun messaggio)'
    expect(/nessun ruolo applicativo/i.test(msg), 'Atteso messaggio "nessun ruolo applicativo", ottenuto: ' + msg)
  }),

  t('A4 informativa privacy raggiungibile senza login', async ({ page, base, expect }) => {
    await installSupabaseMock(page, { user: USERS.superadmin, roles: ['superadmin'], loggedIn: false })
    await open(page, base)
    await page.getByRole('link', { name: 'Informativa privacy' }).click()
    await page.getByRole('heading', { name: /Informativa sul trattamento dei dati personali/ }).waitFor()
    const text = await page.locator('main').innerText()
    for (const s of ['Titolare del trattamento', 'Responsabile della protezione dei dati', 'Diritti dell\'interessato', 'Periodo di conservazione']) expect(text.includes(s), 'Sezione mancante nell\'informativa: ' + s)
    await page.getByRole('button', { name: 'Torna indietro' }).click()
    await page.getByRole('heading', { name: 'Accesso al sistema' }).waitFor()
  }),

  t('A5 MFA: registrazione TOTP obbligatoria al primo accesso', async ({ page, base, expect }) => {
    await installSupabaseMock(page, { user: USERS.admin_ente, roles: ['admin_ente'], mfa: 'enroll' })
    await open(page, base)
    await page.getByRole('heading', { name: 'Attiva la verifica in due passaggi' }).waitFor()
    expect(await page.getByAltText(/Codice QR/).isVisible(), 'QR code non visibile')
    expect((await page.locator('code').innerText()).length >= 16, 'Chiave segreta manuale non visibile')
    const btn = page.getByRole('button', { name: 'Verifica e accedi' })
    expect(await btn.isDisabled(), 'Il pulsante deve essere disabilitato senza 6 cifre')
    await page.getByPlaceholder('123456').fill('000000')
    await btn.click()
    await page.getByText('Codice non valido o scaduto').waitFor()
    await page.getByPlaceholder('123456').fill('123456')
    await btn.click()
    await page.locator('aside.sidebar').waitFor()
    expect((await menuLabels(page)).includes('Amministrazione'), 'Dopo la registrazione MFA l\'admin ente deve vedere il gestionale')
  }, { allowConsoleErrors: false }),

  t('A8 utenza di prova esente dalla verifica in due passaggi (app_metadata.mfa_exempt)', async ({ page, base, expect }) => {
    await installSupabaseMock(page, { user: { ...USERS.tecnico, app_metadata: { demo: true, mfa_exempt: true } }, roles: ['tecnico'], mfa: 'enroll' })
    await open(page, base)
    await page.locator('aside.sidebar').waitFor()
    expect(!(await page.getByRole('heading', { name: 'Attiva la verifica in due passaggi' }).count()), 'L\'utenza di prova non deve passare dalla verifica in due passaggi')
  }),

  t('A9 l\'esenzione in user_metadata (modificabile dall\'utente) non vale', async ({ page, base, expect }) => {
    await installSupabaseMock(page, { user: { ...USERS.tecnico, user_metadata: { mfa_exempt: true } }, roles: ['tecnico'], mfa: 'enroll' })
    await open(page, base)
    await page.getByRole('heading', { name: 'Attiva la verifica in due passaggi' }).waitFor()
  }),

  t('A6 login completo con verifica MFA (fattore già registrato)', async ({ page, base, expect }) => {
    await installSupabaseMock(page, { user: USERS.superadmin, roles: ['superadmin'], loggedIn: false, mfa: 'challenge' })
    await open(page, base)
    await login(page, USERS.superadmin.email)
    await page.getByRole('heading', { name: 'Verifica in due passaggi' }).waitFor()
    expect(!(await page.locator('aside.sidebar').count()), 'Il gestionale non deve essere visibile prima del secondo fattore')
    await page.getByPlaceholder('123456').fill('123456')
    await page.getByRole('button', { name: 'Verifica e accedi' }).click()
    await page.locator('aside.sidebar').waitFor()
    expect(await mainHeading(page) === 'Dashboard', 'Dopo MFA atteso atterraggio sulla Dashboard')
  }),

  t('A7 MFA: "Esci" dalla schermata di verifica torna al login', async ({ page, base }) => {
    await installSupabaseMock(page, { user: USERS.tecnico, roles: ['tecnico'], mfa: 'challenge' })
    await open(page, base)
    await page.getByRole('heading', { name: 'Verifica in due passaggi' }).waitFor()
    await page.getByRole('button', { name: 'Esci' }).click()
    await page.getByRole('heading', { name: 'Accesso al sistema' }).waitFor()
  }),

  // ---------------- Gestionale: superadmin ----------------
  t('B1 superadmin: tutte le voci di menu senza errori', async ({ page, base, expect }) => {
    await installSupabaseMock(page, { user: USERS.superadmin, roles: ['superadmin'], dashboardConfig: 'frontend' })
    await open(page, base)
    const labels = await menuLabels(page)
    expect(JSON.stringify(labels) === JSON.stringify(MENU.map(([l]) => l)), 'Menu superadmin inatteso: ' + labels.join(', '))
    for (const label of labels) {
      await page.locator('aside.sidebar nav .nav-item', { hasText: label }).first().click()
      await settle(page)
      const h = await mainHeading(page)
      expect(h.length > 0, 'Pagina senza titolo: ' + label)
    }
    // sottomenu manutenzioni
    await page.locator('aside.sidebar .nav-item', { hasText: 'Manutenzioni' }).click()
    await page.locator('.nav-subitem', { hasText: 'Elenco manutenzioni' }).click()
    await settle(page)
    await page.locator('.nav-subitem', { hasText: 'Scadenze e alert' }).click()
    await settle(page)
  }),

  t('B2 superadmin: dashboard con KPI lavori, richieste e manutenzioni', async ({ page, base, expect }) => {
    await installSupabaseMock(page, { user: USERS.superadmin, roles: ['superadmin'], dashboardConfig: 'frontend' })
    await open(page, base, 'dashboard')
    await page.getByText('Riepilogo manutenzioni').waitFor()
    const text = await page.locator('main.main').innerText()
    expect(text.includes('Lavori e servizi'), 'KPI lavori assenti')
    expect(/1\.668\.000/.test(text), 'Importo programmato non formattato in euro: atteso 1.668.000')
  }),

  t('B7 dashboard con la configurazione presente nel database (regressione B-01)', async ({ page, base, expect }) => {
    // dashboard_config reale: chiavi interventi/finanziamenti/scadenze/richieste
    await installSupabaseMock(page, { user: USERS.superadmin, roles: ['superadmin'], dashboardConfig: 'db' })
    await open(page, base, 'dashboard')
    await page.locator('.dashboard-block').first().waitFor()
    const empty = await page.locator('.dashboard-block').evaluateAll((els) => els.filter((e) => e.children.length <= 1).map((e) => e.innerText.trim()))
    expect(!empty.length, 'Sezioni della dashboard con titolo ma senza contenuto: ' + empty.join(', '))
  }),

  t('B3 superadmin: elenco e scheda edificio, impianti', async ({ page, base, expect }) => {
    await installSupabaseMock(page, { user: USERS.superadmin, roles: ['superadmin'] })
    await open(page, base, 'edifici')
    await page.getByText(edifici[0].denominazione).first().waitFor()
    expect(await page.getByRole('button', { name: /Nuovo edificio/ }).isVisible(), 'Superadmin deve poter creare edifici')
    await page.getByPlaceholder('Cerca edificio…').fill('Volta')
    await page.waitForTimeout(200)
    expect(!(await page.getByText(edifici[0].denominazione).first().isVisible().catch(() => false)), 'Filtro di ricerca edifici non applicato')
    await open(page, base, 'fascicolo/' + edifici[0].id)
    await page.getByText(edifici[0].denominazione).first().waitFor()
    for (const tab of await page.locator('main.main .tabs button, main.main [role=tab]').all()) { await tab.click(); await settle(page) }
  }),

  t('B12 superadmin: impianti in elenco e scheda affiancati, filtri e cambio edificio', async ({ page, base, expect }) => {
    await installSupabaseMock(page, { user: USERS.superadmin, roles: ['superadmin'] })
    await open(page, base, 'manutenzioni/' + edifici[0].id)
    const items = page.locator('.system-browser-items button')
    const detail = page.locator('.system-detail')
    await items.first().waitFor()
    expect(await items.count() === 3, 'Attesi 3 impianti nell\'elenco')
    await page.getByRole('heading', { name: '3 impianti presenti' }).waitFor()
    expect(/Elettrico\s*2/.test(await page.locator('.system-browser-summary').innerText()), 'Riepilogo per categoria errato')
    await items.filter({ hasText: 'Centrale termica' }).click()
    await detail.getByRole('heading', { name: 'Centrale termica' }).waitFor()
    await detail.getByText('Manutenzione periodica semestrale della centrale termica').waitFor()
    await page.getByLabel('Categoria').selectOption('Elettrico')
    expect(await items.count() === 2, 'Filtro per categoria non applicato')
    await detail.getByRole('heading', { name: 'Impianto di terra' }).waitFor()
    await page.getByLabel('Cerca impianto o ubicazione').fill('inesistente')
    await page.getByText('Nessun impianto trovato').waitFor()
    await page.getByRole('button', { name: 'Azzera filtri' }).click()
    expect(await items.count() === 3, 'Azzera filtri non ripristina l\'elenco')
    await page.getByRole('button', { name: 'Cambia edificio' }).click()
    await page.getByRole('dialog').getByRole('button', { name: new RegExp(edifici[1].codice_edificio) }).click()
    await detail.getByRole('heading', { name: 'Rete idranti' }).waitFor()
    expect(await items.count() === 2, 'Cambio edificio non applicato')
  }),

  t('F1 impianti antincendio: presìdi di tutti gli edifici, filtri, controlli e documenti', async ({ page, base, expect }) => {
    const log = await installSupabaseMock(page, { user: USERS.superadmin, roles: ['superadmin'] })
    await open(page, base, 'dashboard')
    await page.locator('aside.sidebar').getByRole('button', { name: 'Impianti antincendio' }).click()
    const items = page.locator('.system-browser-items button')
    const detail = page.locator('.system-detail')
    await items.first().waitFor()
    expect(await items.count() === 2, 'Attesi i soli 2 presìdi antincendio')
    await page.getByLabel('Tipologia').selectOption({ label: 'Estintori' })
    await detail.getByRole('heading', { name: 'Estintori piano terra' }).waitFor()
    await detail.getByText('12', { exact: true }).waitFor()
    await detail.getByText('Controllo semestrale estintori').waitFor()
    // Registrazione di un controllo: edificio ricavato dal presidio.
    await detail.getByRole('button', { name: 'Registra controllo' }).click()
    const dlg = page.getByRole('dialog')
    await dlg.getByLabel('Descrizione').fill('Sostituzione estintore')
    await dlg.getByRole('button', { name: 'Registra manutenzione' }).click()
    await dlg.waitFor({ state: 'detached' })
    const ev = JSON.parse(log.writes.find((w) => w.table === 'manutenzioni').body)
    expect(ev.edificio_id === edifici[2].id && ev.impianto_id, 'Controllo non collegato a presidio ed edificio')
    // Documento: il percorso determina i privilegi applicati dal database.
    await detail.getByRole('button', { name: 'Carica documento' }).click()
    await dlg.locator('input[type=file]').setInputFiles({ name: 'rapporto.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') })
    await dlg.getByRole('button', { name: 'Carica documento' }).click()
    await dlg.waitFor({ state: 'detached' })
    const doc = JSON.parse(log.writes.find((w) => w.table === 'manutenzione_documenti').body)
    expect(doc.url.startsWith(edifici[2].id + '/antincendio/'), 'Percorso del documento errato: ' + doc.url)
    await page.getByRole('button', { name: /^Controlli e manutenzioni/ }).click()
    await page.getByRole('cell', { name: 'Estintori piano terra' }).waitFor()
    await page.getByRole('button', { name: /^Documenti/ }).click()
    await page.getByText('Nessun documento', { exact: true }).waitFor()
  }),

  t('F2 impianti antincendio: stesse caratteristiche modificabili dalle due sezioni, tipologia invariata', async ({ page, base, expect }) => {
    const log = await installSupabaseMock(page, { user: USERS.superadmin, roles: ['superadmin'] })
    const detail = page.locator('.system-detail')
    const dlg = page.getByRole('dialog')
    for (const hash of ['antincendio', 'manutenzioni/' + edifici[2].id]) {
      log.writes.length = 0
      await open(page, base, hash)
      await page.locator('.system-browser-items button').filter({ hasText: 'Estintori piano terra' }).click()
      await detail.getByRole('button', { name: 'Modifica' }).click()
      await page.waitForTimeout(300)
      await dlg.getByLabel('Numero di estintori').fill('14')
      await dlg.getByRole('button', { name: 'Salva modifiche' }).click()
      await dlg.waitFor({ state: 'detached' })
      const system = JSON.parse(log.writes.find((w) => w.table === 'impianti_manutentivi').body)
      expect(system.tipo === 'antincendio_estintori', `Tipologia cambiata da ${hash}: ${system.tipo}`)
      expect(system.conformita === true, 'Conformità azzerata dal salvataggio da ' + hash)
      expect(log.writes.some((w) => w.table === 'valori_attributi_impianto' && JSON.parse(w.body).valore === '14'), 'Caratteristica non salvata da ' + hash)
    }
    await detail.getByRole('button', { name: 'Apri in Impianti antincendio' }).click()
    await page.getByRole('heading', { level: 1, name: 'Impianti antincendio' }).waitFor()
    await detail.getByRole('heading', { name: 'Estintori piano terra' }).waitFor()
    // Eliminazione: serve la password, come in tutto il gestionale.
    log.writes.length = 0
    await detail.getByRole('button', { name: 'Elimina' }).click()
    const del = page.getByRole('dialog', { name: 'Conferma cancellazione' })
    await del.getByRole('button', { name: 'Annulla' }).click()
    expect(!log.writes.length, 'Eliminazione eseguita senza password')
    await detail.getByRole('button', { name: 'Elimina' }).click()
    await del.locator('input[type=password]').fill(PASSWORD)
    await del.getByRole('button', { name: 'Conferma cancellazione' }).click()
    await del.waitFor({ state: 'detached' })
    await settle(page)
    expect(log.writes.some((w) => w.method === 'DELETE' && w.table === 'impianti_manutentivi'), 'Presidio non eliminato')
  }),

  t('F6 matricole di estintori e idranti: inserimento dalle due sezioni e ricerca', async ({ page, base, expect }) => {
    const log = await installSupabaseMock(page, { user: USERS.superadmin, roles: ['superadmin'] })
    const detail = page.locator('.system-detail')
    const dlg = page.getByRole('dialog')
    for (const hash of ['antincendio', 'manutenzioni/' + edifici[2].id]) {
      log.writes.length = 0
      await open(page, base, hash)
      await page.locator('.system-browser-items button').filter({ hasText: 'Estintori piano terra' }).click()
      await detail.getByText(/EST-0452/).first().waitFor({ state: 'attached' })
      await detail.getByRole('button', { name: 'Modifica' }).click()
      await dlg.getByLabel('Matricola 2', { exact: true }).waitFor()
      await dlg.getByRole('button', { name: 'Rimuovi riga 1' }).click()
      await dlg.getByRole('button', { name: 'Aggiungi matricola' }).click()
      await dlg.getByLabel('Matricola 2', { exact: true }).fill(' EST-0999 ')
      await dlg.getByRole('button', { name: 'Aggiungi matricola' }).click()
      await dlg.getByRole('button', { name: 'Salva modifiche' }).click()
      await dlg.waitFor({ state: 'detached' })
      const saved = log.writes.filter((w) => w.table === 'valori_attributi_impianto').map((w) => JSON.parse(w.body).valore)
      expect(saved.includes('EST-0452\tAula 3\nEST-0999\t'), `Matricole non salvate da ${hash}: ${JSON.stringify(saved)}`)
    }
    await open(page, base, 'antincendio')
    await page.locator('.system-browser-items button').first().waitFor()
    await page.getByLabel('Cerca').fill('est-0452')
    await detail.getByRole('heading', { name: 'Estintori piano terra' }).waitFor()
    expect(await page.locator('.system-browser-items button').count() === 1, 'Ricerca per matricola non applicata')
  }),

  t('F3 privilegi antincendio: valgono in entrambe le sezioni, separati dagli altri impianti', async ({ page, base, expect }) => {
    const names = async () => (await page.locator('.system-detail-actions button').allInnerTexts()).map((x) => x.trim())
    // Tecnico con gli impianti in modifica ma i presìdi in sola lettura.
    await installSupabaseMock(page, { user: USERS.tecnico, roles: ['tecnico'], matrix: { tecnico: { antincendio: 'v', antincendio_manutenzioni: 'v' } } })
    await open(page, base, 'antincendio')
    await page.locator('.system-browser-items button').first().waitFor()
    expect(!(await names()).some((x) => /Modifica|Registra|Carica|Elimina/.test(x)), 'Azioni non consentite nella sezione antincendio')
    expect(!(await page.getByRole('button', { name: 'Nuovo presidio' }).count()), 'Nuovo presidio non deve comparire')
    await open(page, base, 'manutenzioni/' + edifici[1].id)
    await page.locator('.system-browser-items button').filter({ hasText: 'Rete idranti' }).click()
    expect(!(await names()).some((x) => /Modifica|Inserisci/.test(x)), 'In Manutenzioni il presidio deve restare in sola lettura')
    await page.locator('.system-browser-items button').filter({ hasText: 'Impianto FV' }).click()
    expect((await names()).includes('Modifica'), 'Gli altri impianti devono restare modificabili')
    await page.getByRole('button', { name: 'Nuovo impianto' }).click()
    const options = await page.getByRole('dialog').getByLabel('Tipologia').locator('option').allInnerTexts()
    expect(!options.some((x) => /Antincendio/.test(x)), 'Tipologie antincendio proposte senza privilegio')
  }),

  t('F4 privilegi antincendio: sezione nascosta e non raggiungibile senza Visualizza', async ({ page, base, expect }) => {
    await installSupabaseMock(page, { user: USERS.tecnico, roles: ['tecnico'], matrix: { tecnico: { antincendio: '', antincendio_manutenzioni: '' } } })
    await open(page, base, 'antincendio')
    expect(!(await menuLabels(page)).includes('Impianti antincendio'), 'Voce di menu visibile senza privilegio')
    expect(await mainHeading(page) === 'Dashboard', 'Pagina raggiungibile senza privilegio')
  }),

  t('F5 amministrazione: risorse antincendio nella matrice dei privilegi', async ({ page, base, expect }) => {
    const log = await installSupabaseMock(page, { user: USERS.admin_ente, roles: ['admin_ente'] })
    await open(page, base, 'amministrazione/privilegi-ruolo')
    await page.getByRole('button', { name: 'Manutentore', exact: true }).click()
    await page.locator('#admin-permessi').getByLabel('Impianti antincendio: Inserisci').click()
    await settle(page)
    const w = JSON.parse(log.writes.find((x) => x.table === 'permessi_ruoli').body)
    expect(w.risorsa === 'antincendio' && w.ruolo === 'manutentore' && w.can_create === true, 'Privilegio antincendio non salvato')
  }),

  t('H1 energia: indicatori, scadenze di legge e scheda impianto', async ({ page, base, expect }) => {
    await installSupabaseMock(page, { user: USERS.superadmin, roles: ['superadmin'] })
    await open(page, base, 'dashboard')
    await page.locator('aside.sidebar').getByRole('button', { name: 'Efficientamento energetico' }).click()
    const items = page.locator('.system-browser-items button')
    await items.first().waitFor()
    expect(await items.count() === 2, 'Attesi i soli 2 impianti energetici')
    const stat = (label) => page.locator('.stat-card').filter({ hasText: label }).locator('strong').innerText()
    // 80.400 + 27.300 Smc × 9,849 + 116.400 + 18.000 autoconsumati, su 12.600 m².
    expect(await stat('Consumo per m²') === '38,4 kWh', 'Consumo per m² errato: ' + await stat('Consumo per m²'))
    expect(await stat('Quota rinnovabile') === '3,7%', 'Quota rinnovabile errata: ' + await stat('Quota rinnovabile'))
    expect(await stat('CO₂ evitata') === '4,6 t', 'CO₂ evitata errata: ' + await stat('CO₂ evitata'))
    await page.getByRole('button', { name: 'Scadenze', exact: true }).click()
    const spi = page.getByRole('row').filter({ hasText: 'Verifica della protezione di interfaccia' })
    await spi.getByText('10/04/2025').waitFor()
    await page.getByRole('row').filter({ hasText: 'Rinnovo dell’APE' }).getByText('10/05/2034').waitFor()
    const missing = page.getByRole('row').filter({ hasText: 'data dell’ultimo controllo di efficienza' })
    await missing.getByRole('button', { name: 'Centrale termica' }).click()
    await page.locator('.system-detail').getByRole('heading', { name: 'Centrale termica' }).waitFor()
    await page.locator('.system-detail').getByText('116 kW').waitFor()
  }),

  t('H2 energia: importazione dei consumi con controllo di errori, doppioni e sostituzioni', async ({ page, base, expect }) => {
    const log = await installSupabaseMock(page, { user: USERS.tecnico, roles: ['tecnico'] })
    await open(page, base, 'energia/consumi')
    await page.getByRole('button', { name: 'Importa da Excel' }).click()
    const dlg = page.getByRole('dialog')
    const csv = ['POD/PDR;Periodo;Consumo;Costo;Stimato;Fattura', 'it001e00000001;01/02/2026;1.234,5;300,10;Sì;A1', 'IT001E00000001;febbraio 2026;10;;;', 'IT001E00000002;dic-25;9000;;No;', 'SCONOSCIUTO;03/2026;5;;;', '00000000000001;2026-03;-4;;;', 'IT001E00000002;boh;abc;;;'].join('\n')
    await dlg.locator('input[type=file]').setInputFiles({ name: 'consumi.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) })
    await dlg.getByText('2 righe pronte').waitFor()
    for (const text of ['Mese ripetuto nel file', 'Fornitura non registrata', 'Consumo negativo', 'Periodo non riconosciuto']) await dlg.getByText(text).waitFor()
    await dlg.getByRole('button', { name: 'Importa 2 righe' }).click()
    await dlg.waitFor({ state: 'detached' })
    const rows = JSON.parse(log.writes.find((w) => w.table === 'energia_consumi').body)
    expect(rows.length === 2, 'Attese 2 righe')
    expect(rows[0].periodo === '2026-02-01' && rows[0].quantita === 1234.5 && rows[0].costo === 300.1 && rows[0].stimato === true, 'Prima riga letta male: ' + JSON.stringify(rows[0]))
    expect(rows[1].periodo === '2025-12-01' && rows[1].costo === null, 'Seconda riga letta male: ' + JSON.stringify(rows[1]))
  }),

  t('H3 energia: inserimento, modifica con file ed eliminazione con password', async ({ page, base, expect }) => {
    const log = await installSupabaseMock(page, { user: USERS.superadmin, roles: ['superadmin'] })
    const dlg = page.getByRole('dialog')
    await open(page, base, 'energia/prestazione')
    await page.getByText('Senza APE registrato').waitFor()
    await page.getByRole('button', { name: 'Nuovo documento' }).click()
    await dlg.getByLabel('Edificio').selectOption(edifici[1].id)
    await dlg.getByLabel('Data', { exact: true }).fill('2026-03-01')
    await dlg.getByLabel('Classe energetica').selectOption('D')
    await dlg.locator('input[type=file]').setInputFiles({ name: 'ape.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') })
    await dlg.getByRole('button', { name: 'Salva' }).click()
    await dlg.waitFor({ state: 'detached' })
    const ape = JSON.parse(log.writes.find((w) => w.table === 'energia_prestazioni').body)
    expect(ape.storage_path.startsWith(edifici[1].id + '/energia/') && ape.classe === 'D' && ape.nome_file === 'ape.pdf', 'APE salvato male: ' + JSON.stringify(ape))
    await open(page, base, 'energia/incentivi')
    log.writes.length = 0
    await page.getByRole('button', { name: 'Elimina Conto Termico Istituto Volta' }).click()
    const del = page.getByRole('dialog', { name: 'Conferma cancellazione' })
    await del.getByRole('button', { name: 'Annulla' }).click()
    expect(!log.writes.length, 'Eliminazione eseguita senza password')
    await page.getByRole('button', { name: 'Elimina Conto Termico Istituto Volta' }).click()
    await del.locator('input[type=password]').fill(PASSWORD)
    await del.getByRole('button', { name: 'Conferma cancellazione' }).click()
    await del.waitFor({ state: 'detached' })
    await settle(page)
    expect(log.writes.some((w) => w.method === 'DELETE' && w.table === 'energia_incentivi'), 'Pratica non eliminata')
  }),

  t('H4 energia: sola lettura per il consultatore', async ({ page, base, expect }) => {
    await installSupabaseMock(page, { user: USERS.consultatore, roles: ['consultatore'] })
    for (const tab of ['impianti', 'consumi', 'prestazione', 'incentivi', 'transizione']) {
      await open(page, base, 'energia/' + tab)
      await page.locator('.fire-bar .tabs .active').waitFor()
      const names = (await page.locator('main.main button').evaluateAll((b) => b.map((x) => x.getAttribute('aria-label') || x.innerText))).filter((x) => /^(Nuov|Modifica|Elimina|Registra|Importa)/.test(x.trim()))
      expect(!names.length, `Azioni non consentite in ${tab}: ${names.join(', ')}`)
    }
  }),

  t('H6 energia: sezione assente per il manutentore', async ({ page, base, expect }) => {
    await installSupabaseMock(page, { user: USERS.manutentore, roles: ['manutentore'] })
    await open(page, base, 'energia')
    expect(!(await menuLabels(page)).includes('Efficientamento energetico'), 'Voce di menu visibile senza privilegio')
    expect(await mainHeading(page) === 'Dashboard', 'Pagina raggiungibile senza privilegio')
  }),

  t('H5 energia: riepiloghi in Dashboard, fascicolo, report e scadenze', async ({ page, base, expect }) => {
    await installSupabaseMock(page, { user: USERS.superadmin, roles: ['superadmin'] })
    await open(page, base, 'dashboard')
    await page.getByRole('heading', { name: 'Riepilogo energetico' }).waitFor()
    await open(page, base, 'fascicolo/' + edifici[0].id)
    await page.getByRole('button', { name: 'Energia', exact: true }).click()
    await page.getByRole('heading', { name: 'Consumo mensile nel 2025' }).waitFor()
    await open(page, base, 'report')
    const row = page.locator('.energy-comparison tbody tr').first()
    await row.waitFor()
    expect((await row.innerText()).includes('24 di 24'), 'Copertura dei mesi errata: ' + await row.innerText())
    await open(page, base, 'manutenzioni-scadenze')
    await page.getByRole('row').filter({ hasText: 'Verifica della protezione di interfaccia' }).first().click()
    await page.getByRole('button', { name: 'Apri efficientamento energetico' }).click()
    await page.getByRole('heading', { level: 1, name: /Transizione Ecologica/ }).waitFor()
    expect(await page.locator('.fire-bar .tabs .active').innerText() === 'Scadenze', 'Deve aprirsi la scheda Scadenze')
  }),

  t('B4 superadmin: elenco e scheda intervento con tutte le schede', async ({ page, base, expect }) => {
    await installSupabaseMock(page, { user: USERS.superadmin, roles: ['superadmin'] })
    await open(page, base, 'interventi')
    await page.getByText(interventi[0].codice_intervento).first().waitFor()
    await open(page, base, 'intervento/' + interventi[0].id)
    await page.getByText(interventi[0].titolo).first().waitFor()
    const tabs = await page.locator('main.main .tabs button, main.main [role=tab]').all()
    for (const tab of tabs) { await tab.click(); await settle(page) }
    expect(tabs.length > 0, 'Schede del fascicolo intervento non trovate')
  }),

  t('B5 superadmin: richieste di intervento, dettaglio e notifiche', async ({ page, base, expect }) => {
    await installSupabaseMock(page, { user: USERS.superadmin, roles: ['superadmin'] })
    await open(page, base, 'richieste')
    await page.getByText('Infiltrazione dal solaio aula 12').first().waitFor()
    await page.getByRole('button', { name: 'Notifiche' }).click()
    await page.locator('.notification-menu').waitFor()
    expect((await page.locator('.notification-item').count()) === 4, 'Attese 4 notifiche')
    await page.locator('.notification-open').first().click()
    await settle(page)
  }),

  t('B10 tecnico: nel dettaglio richiesta vede gli allegati inviati dalla scuola', async ({ page, base, expect }) => {
    await installSupabaseMock(page, { user: USERS.tecnico, roles: ['tecnico'] })
    await open(page, base, 'richieste')
    await page.getByText('Infiltrazione dal solaio aula 12').first().click()
    await page.locator('.modal').waitFor()
    await page.locator('.modal button', { hasText: 'Documenti' }).first().click()
    await page.getByRole('heading', { name: 'Allegati inviati dalla scuola' }).waitFor()
    expect(await page.getByText('foto-infiltrazione.jpg').isVisible(), 'Allegato della scuola non visibile')
  }),

  t('A10 recupero password: schermata per la nuova password dopo il link', async ({ page, base, expect }) => {
    const log = await installSupabaseMock(page, { user: USERS.tecnico, roles: ['tecnico'] })
    await page.goto(base + '#type=recovery')
    await page.getByRole('heading', { name: 'Imposta una nuova password' }).waitFor()
    await page.getByLabel('Nuova password').fill('NuovaPassword-2026')
    await page.getByLabel('Conferma password').fill('Diversa-2026')
    await page.getByRole('button', { name: 'Salva la nuova password' }).click()
    await page.getByText('Le due password non coincidono.').waitFor()
    await page.getByLabel('Conferma password').fill('NuovaPassword-2026')
    await page.getByRole('button', { name: 'Salva la nuova password' }).click()
    await page.getByText('Password aggiornata correttamente.').waitFor()
    expect(log.calls.some((c) => c.path === '/auth/v1/user' && c.method === 'PUT'), 'Nessuna chiamata di aggiornamento password')
    await page.getByRole('button', { name: 'Continua' }).click()
    await page.locator('aside.sidebar').waitFor()
  }),

  t('B6 superadmin: amministrazione apre tutte le sezioni', async ({ page, base, expect }) => {
    await installSupabaseMock(page, { user: USERS.superadmin, roles: ['superadmin'] })
    await open(page, base, 'amministrazione')
    expect(await mainHeading(page) === 'Amministrazione', 'Titolo della pagina inatteso')
    const items = page.getByRole('navigation', { name: 'Sezioni di Amministrazione' }).getByRole('button')
    const labels = (await items.allInnerTexts()).map((s) => s.trim())
    expect(JSON.stringify(labels) === JSON.stringify(ADMIN_SECTIONS.map(([l]) => l)), 'Sottosezioni nel menu interno: attese ' + ADMIN_SECTIONS.map(([l]) => l).join(', ') + '; ottenute ' + labels.join(', '))
    const problems = []
    // La prima voce (Panoramica) è già aperta: la si visita per ultima, così ogni voce comporta un cambio di sezione.
    for (const [label, id] of [...ADMIN_SECTIONS.slice(1), ADMIN_SECTIONS[0]]) {
      await items.filter({ hasText: label }).click()
      await settle(page)
      const title = await adminTitle(page)
      if (title !== label) problems.push(`${label}: titolo "${title}"`)
      if (!new URL(page.url()).hash.endsWith('#/amministrazione' + (id ? '/' + id : ''))) problems.push(`${label}: indirizzo ${page.url()}`)
      // Alcune sottosezioni sono caricate a richiesta: si attende il contenuto prima di giudicarlo vuoto.
      let body = await adminBody(page)
      for (let i = 0; i < 20 && body.length < 40; i++) { await page.waitForTimeout(100); body = await adminBody(page) }
      if (body.length < 40) problems.push(`${label}: contenuto vuoto ("${body}")`)
    }
    expect(!problems.length, 'Sottosezioni non corrette: ' + problems.join(' | '))
  }),

  t('B13 amministrazione: indirizzo diretto a una sottosezione, ricarica e Indietro', async ({ page, base, expect }) => {
    await installSupabaseMock(page, { user: USERS.superadmin, roles: ['superadmin'] })
    await open(page, base, 'amministrazione/registro')
    expect(await adminTitle(page) === 'Registro modifiche', 'Indirizzo diretto alla sottosezione non rispettato')
    await page.locator('#admin-audit').getByRole('button', { name: /Modifica.*Interventi/ }).click()
    const details = await page.locator('#admin-audit').innerText()
    expect(details.includes('programmato') && details.includes('esecuzione'), 'Valori precedente e nuovo non mostrati')
    await page.reload(); await settle(page)
    expect(await adminTitle(page) === 'Registro modifiche', 'La ricarica deve mantenere la sottosezione')
    await page.getByRole('navigation', { name: 'Sezioni di Amministrazione' }).getByRole('button', { name: 'Accesso e sistema' }).click()
    await settle(page)
    expect(await adminTitle(page) === 'Accesso e sistema', 'Il menu interno non cambia sottosezione')
    await page.goBack(); await settle(page)
    expect(await adminTitle(page) === 'Registro modifiche', 'Indietro deve riportare alla sottosezione precedente')
    expect(page.url().endsWith('#/amministrazione/registro'), 'Indirizzo dopo Indietro: ' + page.url())
  }),

  t('B14 amministrazione su smartphone: menu a tendina e nessuno scorrimento orizzontale', async ({ page, base, expect }) => {
    await installSupabaseMock(page, { user: USERS.superadmin, roles: ['superadmin'] })
    await open(page, base, 'amministrazione')
    expect(!(await page.getByRole('navigation', { name: 'Sezioni di Amministrazione' }).count()), 'Su smartphone il menu laterale interno non deve essere visibile')
    const select = page.getByRole('combobox', { name: 'Sezione', exact: true })
    const problems = []
    for (const [label] of [...ADMIN_SECTIONS.slice(1), ADMIN_SECTIONS[0]]) {
      await select.selectOption({ label })
      await settle(page)
      const title = await adminTitle(page)
      if (title !== label) problems.push(`${label}: titolo "${title}"`)
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      if (overflow > 0) problems.push(`${label}: scorrimento orizzontale di ${overflow}px`)
    }
    expect(!problems.length, problems.join(' | '))
  }, { viewport: { width: 390, height: 844 } }),

  t('B9 Scuole e delegati: elenco istituti con gli edifici non ancora associati', async ({ page, base, expect }) => {
    await installSupabaseMock(page, { user: USERS.superadmin, roles: ['superadmin'] })
    await open(page, base, 'amministrazione/scuole')
    expect(await adminTitle(page) === 'Scuole e delegati', 'Sottosezione Scuole e delegati non aperta')
    const select = page.locator('label', { hasText: 'Istituto disponibile nella sezione Edifici' }).locator('select')
    await select.waitFor()
    const opts = (await select.locator('option').allInnerTexts()).slice(1)
    expect(opts.some((o) => o.includes('Olivetti')), 'L\'edificio non associato (Olivetti) deve essere proposto, opzioni: ' + opts.join(' | '))
    expect(!opts.some((o) => o.includes('Volta')), 'Un edificio già associato a un istituto non deve essere proposto: ' + opts.join(' | '))
  }),

  t('B11 permessi per edificio: assegnazione a un tecnico', async ({ page, base, expect }) => {
    const log = await installSupabaseMock(page, { user: USERS.superadmin, roles: ['superadmin'] })
    await open(page, base, 'amministrazione/permessi-edificio')
    const panel = page.locator('#admin-permessi-edifici')
    await panel.getByRole('heading', { name: 'Permessi per edificio' }).waitFor()
    const userSelect = panel.locator('label', { hasText: 'Utente' }).locator('select')
    const options = await userSelect.locator('option').allInnerTexts()
    expect(!options.some((o) => /Admin ente|Superadmin/.test(o)), 'Superadmin e admin ente non devono essere proposti: ' + options.join(' | '))
    expect(!options.some((o) => /Dirigente scolastico/.test(o)), 'Gli utenti del Portale Scuola non devono essere proposti: ' + options.join(' | '))
    const tecnico = options.findIndex((o) => /Tecnico/.test(o))
    expect(tecnico > 0, 'Il tecnico deve essere proposto: ' + options.join(' | '))
    await userSelect.selectOption({ index: tecnico })
    await panel.getByText('Nessuna limitazione').waitFor()
    await panel.locator('label', { hasText: 'Edificio' }).locator('select').selectOption({ index: 1 })
    await panel.getByLabel('Può eliminare').check()
    await panel.getByRole('button', { name: 'Aggiungi permesso' }).click()
    await settle(page)
    const w = log.writes.find((x) => x.table === 'edifici_permessi')
    expect(w, 'Nessuna scrittura su edifici_permessi')
    const body = JSON.parse(w.body)
    expect(body.edificio_id && body.all_buildings === false && body.can_update === true && body.can_delete === true, 'Payload inatteso: ' + w.body)
  }),

  t('G1 navigazione: refresh, avanti/indietro e URL diretti', async ({ page, base, expect }) => {
    await installSupabaseMock(page, { user: USERS.superadmin, roles: ['superadmin'] })
    await open(page, base, 'edifici')
    expect(await mainHeading(page) === 'Edifici', 'URL diretto #/edifici non rispettato')
    await page.locator('aside.sidebar .nav-item', { hasText: 'Report' }).click(); await settle(page)
    await page.goBack(); await settle(page)
    expect(await mainHeading(page) === 'Edifici', 'Indietro non riporta a Edifici')
    await page.goForward(); await settle(page)
    expect(await mainHeading(page) === 'Report', 'Avanti non riporta a Report')
    await page.reload(); await settle(page)
    expect(await mainHeading(page) === 'Report', 'Il refresh deve mantenere la pagina corrente')
  }),

  t('G2 viewport ridotto (smartphone): nessuno scorrimento orizzontale (regressione B-05)', async ({ page, base, expect }) => {
    await installSupabaseMock(page, { user: USERS.superadmin, roles: ['superadmin'] })
    await open(page, base)
    await page.locator('button.mobile-menu').click()
    await page.locator('aside.sidebar.open').waitFor()
    await page.locator('aside.sidebar .nav-item', { hasText: 'Richieste di intervento' }).click()
    await settle(page)
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    if (overflow > 2) throw new Error(`Scorrimento orizzontale della pagina su smartphone: ${overflow}px`)
    expect(await mainHeading(page), 'Titolo pagina assente')
  }, { viewport: { width: 390, height: 844 } }),

  t('G3 logout dal gestionale', async ({ page, base }) => {
    await installSupabaseMock(page, { user: USERS.superadmin, roles: ['superadmin'] })
    await open(page, base)
    await page.getByRole('button', { name: 'Esci' }).click()
    await page.getByRole('heading', { name: 'Accesso al sistema' }).waitFor()
  }),

  // ---------------- Ruoli ridotti ----------------
  t('C1 consultatore: menu secondo matrice e nessun comando di modifica', async ({ page, base, expect }) => {
    await installSupabaseMock(page, { user: USERS.consultatore, roles: ['consultatore'] })
    await open(page, base)
    const labels = await menuLabels(page)
    expect(JSON.stringify(labels) === JSON.stringify(expectedMenu('consultatore')), `Menu consultatore: atteso ${expectedMenu('consultatore').join(', ')}; ottenuto ${labels.join(', ')}`)
    const found = []
    for (const label of labels) {
      await page.locator('aside.sidebar nav .nav-item', { hasText: label }).first().click()
      await settle(page)
      const w = await writeControls(page)
      if (w.length) found.push(`${label}: ${w.join(', ')}`)
    }
    expect(!found.length, 'Comandi di scrittura visibili al consultatore: ' + found.join(' | '))
  }),

  t('C2 consultatore: URL diretto a pagina non autorizzata reindirizza alla dashboard', async ({ page, base, expect }) => {
    await installSupabaseMock(page, { user: USERS.consultatore, roles: ['consultatore'] })
    await open(page, base, 'amministrazione')
    expect(await mainHeading(page) === 'Dashboard', 'Il consultatore non deve aprire Amministrazione via URL')
    await open(page, base, 'import-impianti')
    expect(await mainHeading(page) === 'Dashboard', 'Il consultatore non deve aprire Importazione via URL')
  }),

  t('C3 consultatore: scheda intervento senza comandi di modifica (regressione B-02)', async ({ page, base, expect }) => {
    await installSupabaseMock(page, { user: USERS.consultatore, roles: ['consultatore'] })
    await open(page, base, 'intervento/' + interventi[0].id)
    await page.getByText(interventi[0].titolo).first().waitFor()
    const w = await writeControls(page)
    expect(!w.length, 'Comandi di scrittura visibili al consultatore nella scheda intervento: ' + [...new Set(w)].join(', '))
  }),

  t('C4 manutentore: menu ridotto e dashboard richieste', async ({ page, base, expect }) => {
    await installSupabaseMock(page, { user: USERS.manutentore, roles: ['manutentore'] })
    await open(page, base)
    const labels = await menuLabels(page)
    expect(JSON.stringify(labels) === JSON.stringify(expectedMenu('manutentore')), `Menu manutentore: atteso ${expectedMenu('manutentore').join(', ')}; ottenuto ${labels.join(', ')}`)
    expect((await page.locator('main.main').innerText()).includes('Quadro delle richieste di intervento'), 'Dashboard del manutentore non mostra il quadro richieste')
    for (const label of labels) {
      await page.locator('aside.sidebar nav .nav-item', { hasText: label }).first().click()
      await settle(page)
      await mainHeading(page)
    }
    await page.locator('aside.sidebar .nav-item', { hasText: 'Edifici' }).click(); await settle(page)
    expect(!(await page.getByRole('button', { name: /Nuovo edificio/ }).count()), 'Il manutentore non deve poter creare edifici')
  }),

  t('C5 tecnico: menu secondo matrice', async ({ page, base, expect }) => {
    await installSupabaseMock(page, { user: USERS.tecnico, roles: ['tecnico'] })
    await open(page, base)
    const labels = await menuLabels(page)
    expect(JSON.stringify(labels) === JSON.stringify(expectedMenu('tecnico')), `Menu tecnico: atteso ${expectedMenu('tecnico').join(', ')}; ottenuto ${labels.join(', ')}`)
    await page.locator('aside.sidebar .nav-item', { hasText: 'Lavori e servizi' }).click(); await settle(page)
    expect(await page.getByRole('button', { name: /Nuovo lavoro/ }).isVisible(), 'Il tecnico deve poter creare lavori (can_create)')
  }),

  // ---------------- E. Portale Scuola ----------------
  t('E1 dirigente scolastico: Portale Scuola limitato al proprio perimetro', async ({ page, base, expect }) => {
    await installSupabaseMock(page, { user: USERS.dirigente_scolastico, roles: ['dirigente_scolastico'] })
    await open(page, base)
    await page.getByRole('heading', { name: 'Gestione segnalazioni' }).waitFor()
    expect(!(await page.locator('aside.sidebar').count()), 'Il dirigente non deve vedere il gestionale')
    const info = await page.locator('.school-portal-actions span').innerText()
    expect(/1 istitut(o|\/i) · 1 edifici(o|\/i)/.test(info), 'Perimetro atteso 1 istituto e 1 edificio, ottenuto: ' + info)
    const opts = await page.locator('.school-filters select').first().locator('option').allInnerTexts()
    expect(opts.length === 2 && opts[1].includes('Galileo'), 'Filtro istituti: atteso solo Liceo Galileo, ottenuto ' + opts.join(', '))
    await page.getByRole('button', { name: 'Segnala intervento' }).click()
    const schoolOpts = await page.locator('select[name=scuola] option').allInnerTexts()
    expect(schoolOpts.length === 2 && !schoolOpts.join().includes('Volta'), 'Nuova segnalazione: scuole proposte ' + schoolOpts.join(', '))
    await page.locator('select[name=scuola]').selectOption({ index: 1 })
    const ed = await page.locator('select[name=edificio] option').allInnerTexts()
    expect(ed.join().includes('Galileo') && !ed.join().includes('Volta'), 'Edifici proposti fuori perimetro: ' + ed.join(', '))
    await page.locator('.modal .modal-head button').click()
  }),

  t('E3 dirigente scolastico: apertura del portale registrata nel log accessi (regressione B-04)', async ({ page, base, expect }) => {
    const log = await installSupabaseMock(page, { user: USERS.dirigente_scolastico, roles: ['dirigente_scolastico'] })
    await open(page, base)
    await page.getByRole('heading', { name: 'Gestione segnalazioni' }).waitFor()
    await settle(page)
    expect(log.writes.some((w) => w.table === 'scuola_access_log' && String(w.body).includes('APERTURA_PORTALE')), 'Nessuna INSERT su scuola_access_log con azione APERTURA_PORTALE')
  }),

  t('E4 dirigente scolastico: nuova segnalazione accettata dai vincoli del database', async ({ page, base, expect }) => {
    const log = await installSupabaseMock(page, { user: USERS.dirigente_scolastico, roles: ['dirigente_scolastico'] })
    await open(page, base)
    await page.getByRole('heading', { name: 'Gestione segnalazioni' }).waitFor()
    await page.getByRole('button', { name: 'Segnala intervento' }).click()
    await page.locator('select[name=scuola]').selectOption({ index: 1 })
    const edificio = page.locator('select[name=edificio]')
    const values = await edificio.locator('option').evaluateAll((o) => o.map((x) => x.value).filter(Boolean))
    await edificio.selectOption(values.slice(0, 1))
    await page.locator('input[name=titolo]').fill('Perdita d\'acqua nei bagni')
    await page.locator('textarea[name=descrizione]').fill('Perdita visibile sotto i lavabi del primo piano.')
    await page.getByRole('button', { name: 'Registra segnalazione' }).click()
    await settle(page)
    const call = log.writes.find((w) => String(w.path || '').includes('school_create_request_multi_school'))
    expect(call, 'Nessuna chiamata a school_create_request_multi_school')
    expect(!call.rejected, 'Segnalazione rifiutata dai vincoli del database: ' + call.body)
  }),

  t('E2 dirigente scolastico: dettaglio richiesta e annullamento', async ({ page, base, expect }) => {
    const log = await installSupabaseMock(page, { user: USERS.dirigente_scolastico, roles: ['dirigente_scolastico'] })
    await open(page, base)
    await page.getByRole('heading', { name: 'Gestione segnalazioni' }).waitFor()
    await page.getByRole('button', { name: 'Apri' }).first().click()
    await page.locator('.modal').waitFor()
    await page.locator('.modal .modal-head button').click()
    await page.getByRole('button', { name: 'Annulla' }).first().click()
    const conferma = page.getByRole('button', { name: 'Conferma annullamento' })
    expect(await conferma.isDisabled(), 'Annullamento senza motivazione deve essere disabilitato')
    await page.locator('.modal textarea').fill('Segnalazione inserita per errore')
    await conferma.click()
    await settle(page)
    expect(log.writes.some((w) => String(w.path).includes('school_cancel_request')), 'RPC school_cancel_request non invocata')
  }),

  t('E5 dirigente scolastico: sezione Delegati, aggiunta con password temporanea mostrata una volta', async ({ page, base, expect }) => {
    const log = await installSupabaseMock(page, { user: USERS.dirigente_scolastico, roles: ['dirigente_scolastico'] })
    await open(page, base)
    const section = page.locator('section.school-delegates')
    await section.getByRole('heading', { name: 'Delegati' }).waitFor()
    await section.getByText('Delegato Davide').waitFor()
    expect((await section.innerText()).includes('30/06/2027'), 'Data di fine della delega non mostrata')
    await section.getByRole('button', { name: 'Aggiungi delegato' }).click()
    const dlg = page.getByRole('dialog', { name: 'Aggiungi delegato' })
    await dlg.waitFor()
    // l'unico istituto e l'unico edificio del dirigente sono preselezionati; nessun edificio fuori perimetro
    const labels = await dlg.locator('fieldset label').allInnerTexts()
    expect(labels.length === 1 && labels[0].includes('Galileo'), 'Edifici proposti: ' + labels.join(' | '))
    await dlg.getByLabel('E-mail').fill('nuovo.delegato@scuola-demo.invalid')
    await dlg.getByLabel('Nome', { exact: true }).fill('Nadia')
    await dlg.getByLabel('Cognome').fill('Nuova')
    await dlg.getByLabel('Fine delega (facoltativa)').fill('2027-08-31')
    await dlg.getByRole('button', { name: 'Aggiungi delegato' }).click()
    const pwd = page.getByRole('dialog', { name: 'Password temporanea' })
    await pwd.waitFor()
    expect((await pwd.innerText()).includes('Tmp4-Demo-Pass-w0rd'), 'Password temporanea non mostrata')
    const call = log.functions.find((b) => b.action === 'school_delegate_save')
    expect(call && call.scuola_id === '00000000-0000-4000-8000-000000150001' && JSON.stringify(call.edificio_ids) === JSON.stringify(['00000000-0000-4000-8000-0000000b0001']) && call.data_fine === '2027-08-31', 'Chiamata school_delegate_save inattesa: ' + JSON.stringify(call))
    await pwd.getByRole('button', { name: 'Ho preso nota' }).click()
    await section.getByText('Nuova Nadia').waitFor()
    expect(!(await page.getByText('Tmp4-Demo-Pass-w0rd').count()), 'La password temporanea non deve restare visibile')
  }),

  t('E6 dirigente scolastico: sospensione, revoca e azzeramento della verifica in due passaggi di un delegato', async ({ page, base, expect }) => {
    const log = await installSupabaseMock(page, { user: USERS.dirigente_scolastico, roles: ['dirigente_scolastico'] })
    await open(page, base)
    const section = page.locator('section.school-delegates')
    await section.getByText('Delegato Davide').waitFor()
    await section.getByRole('button', { name: 'Azzera la verifica in due passaggi di Delegato Davide' }).click()
    const mfa = page.getByRole('dialog', { name: 'Azzera verifica in due passaggi' })
    expect((await mfa.innerText()).includes('registrare di nuovo'), 'La conferma deve spiegare la nuova registrazione al prossimo accesso')
    await mfa.getByRole('button', { name: 'Azzera verifica' }).click()
    await mfa.waitFor({ state: 'detached' })
    const reset = log.functions.find((b) => b.action === 'mfa_reset')
    expect(reset && reset.user_id === USERS.delegato_scolastico.id && reset.scuola_id, 'mfa_reset non invocata correttamente: ' + JSON.stringify(reset))
    await section.getByRole('button', { name: 'Sospendi la delega di Delegato Davide' }).click()
    await section.getByText('Sospesa').waitFor()
    expect(log.functions.some((b) => b.action === 'school_delegate_status' && b.attivo === false), 'Sospensione non inviata')
    await section.getByRole('button', { name: 'Revoca la delega di Delegato Davide' }).click()
    await page.getByRole('dialog', { name: 'Revoca delega' }).getByRole('button', { name: 'Revoca delega' }).click()
    await section.getByText('Mostra le deleghe revocate (1)').waitFor()
    expect(log.functions.some((b) => b.action === 'school_delegate_revoke' && b.user_id === USERS.delegato_scolastico.id), 'Revoca non inviata')
  }),

  t('E7 delegato scolastico: nessuna sezione Delegati', async ({ page, base, expect }) => {
    const log = await installSupabaseMock(page, { user: USERS.delegato_scolastico, roles: ['delegato_scolastico'] })
    await open(page, base)
    await page.getByRole('heading', { name: 'Gestione segnalazioni' }).waitFor()
    await settle(page)
    expect(!(await page.getByRole('heading', { name: 'Delegati' }).count()), 'Il delegato non deve vedere la sezione Delegati')
    expect(!log.functions.some((b) => String(b.action).startsWith('school_delegate')), 'Il portale del delegato non deve invocare le azioni sui delegati')
  }),

  t('B8 amministrazione: azzeramento della verifica in due passaggi di un utente', async ({ page, base, expect }) => {
    const log = await installSupabaseMock(page, { user: USERS.admin_ente, roles: ['admin_ente'] })
    await open(page, base, 'amministrazione/utenti')
    const row = page.locator('#admin-utenti tr', { hasText: USERS.tecnico.email })
    await row.waitFor()
    expect((await row.innerText()).includes('Verifica in due passaggi: attiva'), 'Stato della verifica in due passaggi non mostrato')
    expect((await page.locator('#admin-utenti tr').filter({ has: page.getByRole('cell', { name: USERS.admin_ente.email, exact: true }) }).count()) === 1, 'Riga dell\'utente corrente non trovata')
    expect(!(await page.locator('#admin-utenti tr').filter({ has: page.getByRole('cell', { name: USERS.admin_ente.email, exact: true }) }).getByRole('button', { name: /Azzera verifica/ }).count()), 'Non deve essere possibile azzerare il proprio fattore')
    await row.getByRole('button', { name: 'Azzera verifica in due passaggi di ' + USERS.tecnico.email }).click()
    const dlg = page.getByRole('dialog', { name: 'Azzera verifica in due passaggi' })
    expect((await dlg.innerText()).includes('prossimo accesso'), 'La conferma deve spiegare cosa succede')
    await dlg.getByRole('button', { name: 'Azzera verifica' }).click()
    await dlg.waitFor({ state: 'detached' })
    const call = log.functions.find((b) => b.action === 'mfa_reset')
    expect(call && call.user_id === USERS.tecnico.id && !call.scuola_id, 'mfa_reset non invocata correttamente: ' + JSON.stringify(call))
    await page.getByText(/Verifica in due passaggi azzerata/).waitFor()
  }),

  // ---------------- D. Cancellazioni con password ----------------
  t('D1 cancellazione: password obbligatoria, errata rifiutata, corretta accettata', async ({ page, base, expect }) => {
    const log = await installSupabaseMock(page, { user: USERS.superadmin, roles: ['superadmin'] })
    await open(page, base, 'edifici')
    const token = () => page.evaluate((k) => localStorage.getItem(k), STORAGE_KEY)
    const before = await token()
    const deletes = () => log.writes.filter((w) => w.method === 'DELETE')
    const dlg = page.getByRole('dialog', { name: 'Conferma cancellazione' })
    const openDialog = async () => { await page.getByRole('button', { name: 'Elimina edificio' }).first().click(); await dlg.waitFor() }

    await openDialog()
    const submit = dlg.getByRole('button', { name: 'Conferma cancellazione' })
    expect(await submit.isDisabled(), 'Senza password la conferma deve essere disabilitata')
    await dlg.getByRole('button', { name: 'Annulla' }).click()
    await dlg.waitFor({ state: 'detached' })
    await settle(page)
    expect(!deletes().length, 'Annullando non si deve cancellare nulla')

    await openDialog()
    await dlg.locator('input[type=password]').fill('password-sbagliata')
    await submit.click()
    await dlg.getByText('Password non corretta.').waitFor()
    expect(!deletes().length, 'Con password errata non si deve cancellare nulla')

    await dlg.locator('input[type=password]').fill(PASSWORD)
    await submit.click()
    await dlg.waitFor({ state: 'detached' })
    await page.getByText('Edificio eliminato correttamente.').waitFor()
    expect(deletes().length === 1 && deletes()[0].table === 'edifici', 'Attesa una sola cancellazione su edifici: ' + JSON.stringify(deletes()))
    expect(await token() === before, 'La verifica della password non deve sostituire la sessione in uso')
    expect(log.calls.filter((c) => c.path.startsWith('/auth/v1/logout')).every((c) => c.path.includes('scope=local')), 'Va chiusa solo la sessione temporanea')

    await openDialog()
    expect(await dlg.locator('input[type=password]').inputValue() === '', 'La password va richiesta di nuovo a ogni cancellazione')
  }),

  t('D2 cancellazione: password richiesta per lavori, richieste e utenti', async ({ page, base, expect }) => {
    const log = await installSupabaseMock(page, { user: USERS.superadmin, roles: ['superadmin'] })
    const dlg = page.getByRole('dialog', { name: 'Conferma cancellazione' })
    const removed = () => log.writes.filter((w) => w.method === 'DELETE').map((w) => w.table)
    const confirm = async (button) => {
      const count = removed().length + log.functions.filter((b) => b.action === 'delete').length
      await button.click()
      await dlg.waitFor()
      expect(removed().length + log.functions.filter((b) => b.action === 'delete').length === count, 'Cancellazione eseguita prima della password')
      await dlg.locator('input[type=password]').fill(PASSWORD)
      await dlg.locator('input[type=password]').press('Enter')
      await dlg.waitFor({ state: 'detached' })
      await settle(page)
    }
    await open(page, base, 'interventi')
    await confirm(page.locator('main.main').getByRole('button', { name: 'Elimina', exact: true }).first())
    expect(removed().includes('interventi'), 'Intervento non cancellato')
    await open(page, base, 'richieste')
    await confirm(page.locator('main.main').getByRole('button', { name: 'Elimina', exact: true }).first())
    expect(removed().includes('richieste_intervento'), 'Richiesta non cancellata')
    await open(page, base, 'amministrazione/utenti')
    await confirm(page.locator('#admin-utenti tr', { hasText: USERS.tecnico.email }).getByTitle('Elimina utente'))
    expect(log.functions.some((b) => b.action === 'delete' && b.user_id === USERS.tecnico.id), 'Utente non cancellato')
  }),
]
