import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react'
import { Building2, Upload } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { notify } from '../../Notifications'
import { Panel, Switch } from '../ui'
import type { AdminData } from '../useAdminData'
import './catalog.css'

type Entity = {
  id: string
  denominazione: string
  codice_ipa: string | null
  codice_fiscale: string | null
  tipo_ente: string | null
  pec: string | null
  email: string | null
  telefono: string | null
  attivo: boolean
  logo_path: string | null
  ui_palette: string
}

const COLUMNS = 'id,denominazione,codice_ipa,codice_fiscale,tipo_ente,pec,email,telefono,attivo,logo_path,ui_palette'
const LOGO_PROBLEM = 'Il logo deve essere un’immagine PNG, JPG, WEBP o SVG di dimensione massima 2 MB.'
const PALETTES = [
  { value: 'orange', label: 'Arancione' },
  { value: 'blue', label: 'Blu' },
  { value: 'green', label: 'Verde' },
  { value: 'gray', label: 'Grigio' },
]

const text = (value: unknown) => String(value ?? '').trim()
const isLogoValid = (file: File) => file.type.startsWith('image/') && file.size <= 2 * 1024 * 1024
const logos = () => supabase.storage.from('ente-logos')

export default function EntitySection({ data }: { data: AdminData }) {
  const { enteId, renameEntity } = data
  const [entity, setEntity] = useState<Entity | null>(null)
  const [loadError, setLoadError] = useState('')
  const [saving, setSaving] = useState(false)
  const [logoFile, setLogoFile] = useState<File | null>(null)
  const [logoPreview, setLogoPreview] = useState('')
  const [removeLogo, setRemoveLogo] = useState(false)

  const load = useCallback(async () => {
    setLoadError('')
    setEntity(null)
    if (!enteId) {
      setLoadError('Nessun ente associato all’account.')
      return
    }
    const { data: row, error } = await supabase.from('enti').select(COLUMNS).eq('id', enteId).maybeSingle()
    if (error) {
      console.error('Errore caricamento anagrafica ente:', error)
      setLoadError('Anagrafica ente non disponibile: ' + error.message)
      return
    }
    if (!row) {
      setLoadError('Anagrafica ente non trovata.')
      return
    }
    setEntity(row as Entity)
  }, [enteId])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    if (!logoFile || !isLogoValid(logoFile)) {
      setLogoPreview('')
      return
    }
    const url = URL.createObjectURL(logoFile)
    setLogoPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [logoFile])

  if (!entity) {
    return (
      <Panel id="admin-ente" title="Dati dell’ente">
        {loadError ? (
          <div className="notice error cat-load-error" role="alert">
            <span>{loadError}</span>
            <button type="button" className="btn secondary" onClick={() => void load()}>Riprova</button>
          </div>
        ) : (
          <div className="loader" role="status"><span /><span /><span /><b className="sr-only">Caricamento dell’anagrafica…</b></div>
        )}
      </Panel>
    )
  }

  const setField = <K extends keyof Entity>(name: K, value: Entity[K]) => {
    setEntity((prev) => prev && { ...prev, [name]: value })
  }

  const chooseLogo = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null
    // Azzerato per poter scegliere di nuovo lo stesso file dopo averlo rimosso.
    e.target.value = ''
    if (!file) return
    setLogoFile(file)
    setRemoveLogo(false)
  }

  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (saving) return
    if (!text(entity.denominazione)) {
      notify('Impossibile salvare: denominazione mancante.', 'error')
      return
    }
    if (logoFile && !isLogoValid(logoFile)) {
      notify(LOGO_PROBLEM, 'error')
      return
    }
    setSaving(true)
    const oldLogoPath = entity.logo_path || null
    let uploadedLogoPath: string | null = null
    try {
      if (logoFile) {
        const ext = (logoFile.name.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '')
        const path = enteId + '/logo-' + Date.now() + '.' + (ext || 'png')
        const upload = await logos().upload(path, logoFile, { upsert: false, contentType: logoFile.type || 'image/png' })
        if (upload.error) throw new Error('Caricamento logo non riuscito: ' + upload.error.message)
        uploadedLogoPath = path
      }
      const nextLogoPath = uploadedLogoPath || (removeLogo ? null : oldLogoPath)
      const payload = {
        denominazione: text(entity.denominazione),
        codice_ipa: text(entity.codice_ipa) || null,
        codice_fiscale: text(entity.codice_fiscale) || null,
        tipo_ente: text(entity.tipo_ente) || null,
        pec: text(entity.pec) || null,
        email: text(entity.email) || null,
        telefono: text(entity.telefono) || null,
        attivo: !!entity.attivo,
        logo_path: nextLogoPath,
        ui_palette: entity.ui_palette || 'blue',
      }
      const result = await supabase.from('enti').update(payload).eq('id', enteId).select(COLUMNS).single()
      if (result.error) throw new Error(result.error.message)
      if (!result.data) throw new Error('Il database non ha restituito l’ente aggiornato.')
      if (oldLogoPath && oldLogoPath !== nextLogoPath) await logos().remove([oldLogoPath])
      const saved = result.data as Entity
      setEntity(saved)
      renameEntity(saved.id, saved.denominazione)
      window.dispatchEvent(new CustomEvent('entity-branding-updated', { detail: saved }))
      setLogoFile(null)
      setRemoveLogo(false)
      notify('Anagrafica ente salvata.', 'success')
    } catch (err: any) {
      // Il logo appena caricato non è collegato all'ente: va tolto dallo storage.
      if (uploadedLogoPath) await logos().remove([uploadedLogoPath])
      console.error('Errore salvataggio anagrafica ente:', err)
      notify('Salvataggio non riuscito: ' + (err?.message || String(err)), 'error')
    } finally {
      setSaving(false)
    }
  }

  const logoInvalid = !!logoFile && !isLogoValid(logoFile)
  const savedLogo = !removeLogo && !logoFile && entity.logo_path ? logos().getPublicUrl(entity.logo_path).data.publicUrl : ''
  const palette = entity.ui_palette || 'blue'

  return (
    <Panel id="admin-ente" title="Dati dell’ente" description="Le modifiche a nome, logo e colori sono visibili a tutti gli utenti dopo il salvataggio.">
      <form onSubmit={save}>
        <fieldset className="cat-lock" disabled={saving}>
          <section className="cat-group" aria-labelledby="ente-dati">
            <div className="cat-group-head">
              <h4 id="ente-dati">Dati identificativi</h4>
              <p>Denominazione e codici ufficiali.</p>
            </div>
            <div className="cat-group-body">
              <div className="form-grid">
                <label className="span-2">Denominazione
                  <input value={entity.denominazione} onChange={(e) => setField('denominazione', e.target.value)} required />
                </label>
                <label>Codice IPA
                  <input value={entity.codice_ipa || ''} onChange={(e) => setField('codice_ipa', e.target.value)} />
                </label>
                <label>Codice fiscale
                  <input value={entity.codice_fiscale || ''} onChange={(e) => setField('codice_fiscale', e.target.value)} />
                </label>
                <label className="span-2">Tipo ente
                  <input value={entity.tipo_ente || ''} onChange={(e) => setField('tipo_ente', e.target.value)} />
                </label>
              </div>
              <Switch label="Ente attivo" checked={!!entity.attivo} disabled={saving} onChange={(value) => setField('attivo', value)} />
            </div>
          </section>

          <section className="cat-group" aria-labelledby="ente-recapiti">
            <div className="cat-group-head">
              <h4 id="ente-recapiti">Recapiti</h4>
              <p>Contatti istituzionali dell’ente.</p>
            </div>
            <div className="cat-group-body">
              <div className="form-grid">
                <label className="span-2">PEC
                  <input type="email" value={entity.pec || ''} onChange={(e) => setField('pec', e.target.value)} />
                </label>
                <label>E-mail
                  <input type="email" value={entity.email || ''} onChange={(e) => setField('email', e.target.value)} />
                </label>
                <label>Telefono
                  <input value={entity.telefono || ''} onChange={(e) => setField('telefono', e.target.value)} />
                </label>
              </div>
            </div>
          </section>

          <section className="cat-group" aria-labelledby="ente-aspetto">
            <div className="cat-group-head">
              <h4 id="ente-aspetto">Aspetto</h4>
              <p>Logo nell’intestazione e colori dell’interfaccia.</p>
            </div>
            <div className="cat-group-body">
              <div className="cat-logo">
                <div className="cat-logo-preview">
                  {logoPreview && <img src={logoPreview} alt="Anteprima del nuovo logo" />}
                  {savedLogo && <img src={savedLogo} alt="Logo attuale dell’ente" />}
                  {!logoPreview && !savedLogo && <span><Building2 size={24} aria-hidden="true" />Nessun logo</span>}
                </div>
                <div className="cat-logo-controls">
                  <div className="cat-logo-buttons">
                    <label className="btn secondary cat-upload">
                      <Upload size={16} aria-hidden="true" />
                      {logoFile || savedLogo ? 'Sostituisci logo' : 'Carica logo'}
                      <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" aria-describedby="ente-logo-aiuto" onChange={chooseLogo} />
                    </label>
                    {(savedLogo || logoFile) && (
                      <button type="button" className="btn secondary" onClick={() => { setLogoFile(null); setRemoveLogo(true) }}>Rimuovi logo</button>
                    )}
                  </div>
                  <p id="ente-logo-aiuto">PNG, JPG, WEBP o SVG, massimo 2 MB.</p>
                  {logoFile && !logoInvalid && <p role="status">{logoFile.name}: sarà caricato al salvataggio.</p>}
                  {removeLogo && entity.logo_path && <p role="status">Il logo attuale sarà rimosso al salvataggio.</p>}
                  {logoInvalid && <p className="cat-field-error" role="alert">{LOGO_PROBLEM}</p>}
                </div>
              </div>
              <fieldset className="cat-palettes">
                <legend>Palette interfaccia</legend>
                <div>
                  {PALETTES.map((p) => (
                    <label className={'cat-palette is-' + p.value} key={p.value}>
                      <input type="radio" name="ui_palette" value={p.value} checked={palette === p.value} onChange={() => setField('ui_palette', p.value)} />
                      <span className="cat-swatch" aria-hidden="true"><i /><i /></span>
                      {p.label}
                    </label>
                  ))}
                </div>
              </fieldset>
            </div>
          </section>
        </fieldset>
        <div className="form-actions">
          <button type="submit" className="btn primary" disabled={saving}>{saving ? 'Salvataggio…' : 'Salva anagrafica ente'}</button>
        </div>
      </form>
    </Panel>
  )
}
