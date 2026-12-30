-- Impianti antincendio: tipologie, caratteristiche e privilegi dedicati.
--
-- 1. Nuove tipologie (estintori, porte tagliafuoco, spegnimento automatico) e
--    caratteristiche per tutte le tipologie antincendio. Le configurazioni già
--    presenti non vengono sovrascritte.
-- 2. Due nuove risorse nella matrice dei privilegi:
--      * antincendio               -> schede e caratteristiche dei presidi,
--                                     visibilità della voce di menu
--      * antincendio_manutenzioni  -> controlli, manutenzioni e documenti
--    Valgono ovunque i presidi compaiano (sezione dedicata e Manutenzioni):
--    le risorse impianti e manutenzioni governano gli impianti restanti.
-- 3. Valori iniziali copiati da impianti e manutenzioni: nessun ruolo o utente
--    guadagna o perde privilegi con questa migrazione.

-- ---------------------------------------------------------------------------
-- 1. Tipologie e caratteristiche
-- ---------------------------------------------------------------------------
alter table public.impianti_manutentivi drop constraint if exists impianti_manutentivi_tipo_check;
alter table public.impianti_manutentivi add constraint impianti_manutentivi_tipo_check check (
  tipo in (
    'elettrico','termico','fotovoltaico','accumulo','condizionamento_climatizzazione',
    'antintrusione','videosorveglianza','controllo_accessi','generico','messa_a_terra',
    'idraulico','antincendio','elevatore','antifurto','illuminazione_emergenza',
    'rilevazione_incendi','climatizzazione','pompa_di_calore'
  )
  -- Ogni tipologia del catalogo con codice ANTINCENDIO_... è ammessa.
  or tipo ~ '^antincendio_[a-z0-9_]+$'
);

insert into public.tipologie_impianto
  (ente_id,codice,denominazione,categoria,descrizione,attivo,ordinamento,gestione_manutenzione,gestione_scadenze,gestione_documenti,gestione_alert)
select e.id,t.codice,t.denominazione,'Antincendio',t.descrizione,true,t.ordinamento,true,true,true,true
from public.enti e cross join (values
  ('ANTINCENDIO_ESTINTORI','Impianti Antincendio - Estintori','Estintori portatili e carrellati.',58),
  ('ANTINCENDIO_PORTE_TAGLIAFUOCO','Impianti Antincendio - Porte tagliafuoco e uscite di emergenza','Porte resistenti al fuoco, uscite di emergenza e relativi dispositivi.',82),
  ('ANTINCENDIO_SPEGNIMENTO_AUTOMATICO','Impianti Antincendio - Spegnimento automatico','Impianti sprinkler, a gas o ad altro agente estinguente.',84)
) t(codice,denominazione,descrizione,ordinamento)
on conflict (ente_id,codice) do nothing;

insert into public.attributi_tipologia_impianto
  (tipologia_id,codice,denominazione,tipo,unita,obbligatorio,ordine,opzioni,attivo)
select t.id,a.codice,a.denominazione,a.tipo,a.unita,false,a.ordine,a.opzioni::jsonb,true
from (values
  ('ANTINCENDIO_ESTINTORI','NUMERO_ESTINTORI','Numero di estintori','number','n.',10,null),
  ('ANTINCENDIO_ESTINTORI','AGENTE_ESTINGUENTE','Agente estinguente','select',null,20,'["Polvere","CO2","Schiuma","Idrico","Altro"]'),
  ('ANTINCENDIO_ESTINTORI','CARICA','Carica nominale','number','kg/l',30,null),
  ('ANTINCENDIO_ESTINTORI','CLASSE_FUOCO','Classe di fuoco / capacità estinguente','text',null,40,null),
  ('ANTINCENDIO_ESTINTORI','MODELLO_ESTINTORE','Modello','select',null,50,'["Portatile","Carrellato"]'),
  ('ANTINCENDIO_ESTINTORI','DATA_ULTIMA_REVISIONE','Ultima revisione','date',null,60,null),
  ('ANTINCENDIO_ESTINTORI','DATA_PROSSIMA_REVISIONE','Prossima revisione','date',null,70,null),
  -- Una riga per elemento: matricola, tabulazione, posizione (src/lib/antincendio.ts).
  ('ANTINCENDIO_ESTINTORI','ELENCO_MATRICOLE','Matricole degli estintori','text',null,80,null),
  ('ANTINCENDIO_NASPI_IDRANTI','ELENCO_MATRICOLE','Matricole di naspi e idranti','text',null,60,null),
  ('ANTINCENDIO_NASPI_IDRANTI','TIPO_EROGATORE','Tipo','select',null,20,'["Naspo DN 20","Naspo DN 25","Idrante a muro UNI 45","Idrante UNI 70","Idrante soprasuolo","Idrante sottosuolo","Attacco motopompa"]'),
  ('ANTINCENDIO_NASPI_IDRANTI','LUNGHEZZA_TUBAZIONE','Lunghezza tubazione','number','m',30,null),
  ('ANTINCENDIO_NASPI_IDRANTI','PRESSIONE_RILEVATA','Pressione rilevata','number','bar',40,null),
  ('ANTINCENDIO_NASPI_IDRANTI','DATA_COLLAUDO_TUBAZIONI','Ultimo collaudo tubazioni','date',null,50,null),
  ('ANTINCENDIO_GRUPPI_PRESSURIZZAZIONE','TIPO_ALIMENTAZIONE','Alimentazione','select',null,10,'["Elettropompa","Motopompa","Elettropompa e motopompa"]'),
  ('ANTINCENDIO_GRUPPI_PRESSURIZZAZIONE','PORTATA','Portata','number','l/min',20,null),
  ('ANTINCENDIO_GRUPPI_PRESSURIZZAZIONE','PREVALENZA','Prevalenza','number','m',30,null),
  ('ANTINCENDIO_GRUPPI_PRESSURIZZAZIONE','RISERVA_IDRICA','Riserva idrica','number','m³',40,null),
  ('ANTINCENDIO_SEGNALAZIONE_RILEVAZIONE','CENTRALE','Centrale','text',null,20,null),
  ('ANTINCENDIO_SEGNALAZIONE_RILEVAZIONE','NUMERO_RIVELATORI','Numero di rivelatori','number','n.',30,null),
  ('ANTINCENDIO_SEGNALAZIONE_RILEVAZIONE','NUMERO_PULSANTI','Numero di pulsanti di allarme','number','n.',40,null),
  ('ANTINCENDIO_SEGNALAZIONE_RILEVAZIONE','NUMERO_SEGNALATORI','Numero di segnalatori ottico-acustici','number','n.',50,null),
  ('ANTINCENDIO_PORTE_TAGLIAFUOCO','NUMERO_PORTE','Numero di porte','number','n.',10,null),
  ('ANTINCENDIO_PORTE_TAGLIAFUOCO','CLASSE_RESISTENZA','Classe di resistenza al fuoco','select',null,20,'["EI 30","EI 60","EI 90","EI 120","Non classificata"]'),
  ('ANTINCENDIO_PORTE_TAGLIAFUOCO','MANIGLIONE_ANTIPANICO','Maniglione antipanico','boolean',null,30,null),
  ('ANTINCENDIO_SPEGNIMENTO_AUTOMATICO','TIPO_SPEGNIMENTO','Tipo','select',null,10,'["Sprinkler a umido","Sprinkler a secco","Gas inerte","Aerosol","Schiuma","Altro"]'),
  ('ANTINCENDIO_SPEGNIMENTO_AUTOMATICO','AREA_PROTETTA','Area protetta','text',null,20,null),
  ('ANTINCENDIO_SPEGNIMENTO_AUTOMATICO','NUMERO_EROGATORI','Numero di erogatori','number','n.',30,null)
) a(tipologia_codice,codice,denominazione,tipo,unita,ordine,opzioni)
join public.tipologie_impianto t on t.codice=a.tipologia_codice
on conflict (tipologia_id,codice) do nothing;

-- ---------------------------------------------------------------------------
-- 2. Risorsa competente. La regola sul tipo coincide con src/lib/antincendio.ts
-- ---------------------------------------------------------------------------
create or replace function private.risorsa_impianto(p_tipo text)
returns text language sql immutable set search_path to ''
as $function$
  select case when p_tipo like 'antincendio%' or p_tipo = 'rilevazione_incendi'
              then 'antincendio' else 'impianti' end;
$function$;

create or replace function private.risorsa_manutenzione(p_impianto_id uuid, p_manutenzione_id uuid default null)
returns text language sql stable security definer set search_path to ''
as $function$
  select case when exists (
    select 1 from public.impianti_manutentivi i
    where i.id = coalesce(p_impianto_id, (select m.impianto_id from public.manutenzioni m where m.id = p_manutenzione_id))
      and private.risorsa_impianto(i.tipo) = 'antincendio'
  ) then 'antincendio_manutenzioni' else 'manutenzioni' end;
$function$;

revoke all on function private.risorsa_impianto(text) from public, anon;
revoke all on function private.risorsa_manutenzione(uuid, uuid) from public, anon;
grant execute on function private.risorsa_impianto(text) to authenticated;
grant execute on function private.risorsa_manutenzione(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Valori iniziali (prima delle policy, così nessuno resta senza accesso)
-- ---------------------------------------------------------------------------
insert into public.permessi_ruoli
  (ente_id,ruolo,risorsa,can_view,can_create,can_update,can_delete,can_documents,can_admin)
select p.ente_id,p.ruolo,m.nuova,p.can_view,p.can_create,p.can_update,p.can_delete,p.can_documents,p.can_admin
from public.permessi_ruoli p
join (values ('impianti','antincendio'),('manutenzioni','antincendio_manutenzioni')) m(origine,nuova) on m.origine=p.risorsa
on conflict (ente_id,ruolo,risorsa) do nothing;

insert into public.permessi_utenti_risorse
  (ente_id,user_id,risorsa,can_view,can_create,can_update,can_delete,can_documents,can_admin)
select p.ente_id,p.user_id,m.nuova,p.can_view,p.can_create,p.can_update,p.can_delete,p.can_documents,p.can_admin
from public.permessi_utenti_risorse p
join (values ('impianti','antincendio'),('manutenzioni','antincendio_manutenzioni')) m(origine,nuova) on m.origine=p.risorsa
on conflict (ente_id,user_id,risorsa) do nothing;

-- ---------------------------------------------------------------------------
-- 4. Policy
-- ---------------------------------------------------------------------------
drop policy if exists impianti_manutentivi_select on public.impianti_manutentivi;
drop policy if exists impianti_manutentivi_insert on public.impianti_manutentivi;
drop policy if exists impianti_manutentivi_update on public.impianti_manutentivi;
drop policy if exists impianti_manutentivi_delete on public.impianti_manutentivi;
create policy impianti_manutentivi_select on public.impianti_manutentivi for select to authenticated
  using (private.user_can_resource(ente_id, private.risorsa_impianto(tipo), 'view'));
create policy impianti_manutentivi_insert on public.impianti_manutentivi for insert to authenticated
  with check (private.user_can_resource(ente_id, private.risorsa_impianto(tipo), 'create'));
create policy impianti_manutentivi_update on public.impianti_manutentivi for update to authenticated
  using (private.user_can_resource(ente_id, private.risorsa_impianto(tipo), 'update') and private.user_can_building(ente_id, edificio_id, 'update'))
  with check (private.user_can_resource(ente_id, private.risorsa_impianto(tipo), 'update') and private.user_can_building(ente_id, edificio_id, 'update'));
create policy impianti_manutentivi_delete on public.impianti_manutentivi for delete to authenticated
  using (private.user_can_resource(ente_id, private.risorsa_impianto(tipo), 'delete') and private.user_can_building(ente_id, edificio_id, 'delete'));

-- Le caratteristiche si salvano con un upsert: chi può modificare la scheda deve
-- poter anche inserire un valore mancante (prima serviva il privilegio Inserisci).
drop policy if exists valori_attributi_impianto_select on public.valori_attributi_impianto;
drop policy if exists valori_attributi_impianto_insert on public.valori_attributi_impianto;
drop policy if exists valori_attributi_impianto_update on public.valori_attributi_impianto;
drop policy if exists valori_attributi_impianto_delete on public.valori_attributi_impianto;
create policy valori_attributi_impianto_select on public.valori_attributi_impianto for select to authenticated
  using (exists (select 1 from public.impianti_manutentivi i where i.id = impianto_id
    and private.user_can_resource(i.ente_id, private.risorsa_impianto(i.tipo), 'view')));
create policy valori_attributi_impianto_insert on public.valori_attributi_impianto for insert to authenticated
  with check (exists (select 1 from public.impianti_manutentivi i where i.id = impianto_id
    and (private.user_can_resource(i.ente_id, private.risorsa_impianto(i.tipo), 'create')
      or (private.user_can_resource(i.ente_id, private.risorsa_impianto(i.tipo), 'update')
          and private.user_can_building(i.ente_id, i.edificio_id, 'update')))));
create policy valori_attributi_impianto_update on public.valori_attributi_impianto for update to authenticated
  using (exists (select 1 from public.impianti_manutentivi i where i.id = impianto_id
    and private.user_can_resource(i.ente_id, private.risorsa_impianto(i.tipo), 'update')))
  with check (exists (select 1 from public.impianti_manutentivi i where i.id = impianto_id
    and private.user_can_resource(i.ente_id, private.risorsa_impianto(i.tipo), 'update')));
create policy valori_attributi_impianto_delete on public.valori_attributi_impianto for delete to authenticated
  using (exists (select 1 from public.impianti_manutentivi i where i.id = impianto_id
    and private.user_can_resource(i.ente_id, private.risorsa_impianto(i.tipo), 'delete')));

drop policy if exists manutenzioni_select on public.manutenzioni;
drop policy if exists manutenzioni_insert on public.manutenzioni;
drop policy if exists manutenzioni_update on public.manutenzioni;
drop policy if exists manutenzioni_delete on public.manutenzioni;
create policy manutenzioni_select on public.manutenzioni for select to authenticated
  using (private.user_can_resource(ente_id, private.risorsa_manutenzione(impianto_id), 'view'));
create policy manutenzioni_insert on public.manutenzioni for insert to authenticated
  with check (private.user_can_resource(ente_id, private.risorsa_manutenzione(impianto_id), 'create'));
create policy manutenzioni_update on public.manutenzioni for update to authenticated
  using (private.user_can_resource(ente_id, private.risorsa_manutenzione(impianto_id), 'update') and private.user_can_building(ente_id, edificio_id, 'update'))
  with check (private.user_can_resource(ente_id, private.risorsa_manutenzione(impianto_id), 'update') and private.user_can_building(ente_id, edificio_id, 'update'));
create policy manutenzioni_delete on public.manutenzioni for delete to authenticated
  using (private.user_can_resource(ente_id, private.risorsa_manutenzione(impianto_id), 'delete') and private.user_can_building(ente_id, edificio_id, 'delete'));

drop policy if exists manutenzione_documenti_select on public.manutenzione_documenti;
drop policy if exists manutenzione_documenti_insert on public.manutenzione_documenti;
drop policy if exists manutenzione_documenti_update on public.manutenzione_documenti;
drop policy if exists manutenzione_documenti_delete on public.manutenzione_documenti;
create policy manutenzione_documenti_select on public.manutenzione_documenti for select to authenticated
  using (private.user_can_resource(ente_id, private.risorsa_manutenzione(impianto_id, manutenzione_id), 'view'));
create policy manutenzione_documenti_insert on public.manutenzione_documenti for insert to authenticated
  with check (private.user_can_resource(ente_id, private.risorsa_manutenzione(impianto_id, manutenzione_id), 'documents'));
create policy manutenzione_documenti_update on public.manutenzione_documenti for update to authenticated
  using (private.user_can_resource(ente_id, private.risorsa_manutenzione(impianto_id, manutenzione_id), 'documents'))
  with check (private.user_can_resource(ente_id, private.risorsa_manutenzione(impianto_id, manutenzione_id), 'documents'));
create policy manutenzione_documenti_delete on public.manutenzione_documenti for delete to authenticated
  using (private.user_can_resource(ente_id, private.risorsa_manutenzione(impianto_id, manutenzione_id), 'documents'));

-- File: <edificio>/antincendio/... segue antincendio_manutenzioni, il resto manutenzioni.
drop policy if exists manutenzione_storage_select on storage.objects;
drop policy if exists manutenzione_storage_insert on storage.objects;
drop policy if exists manutenzione_storage_update on storage.objects;
drop policy if exists manutenzione_storage_delete on storage.objects;
create policy manutenzione_storage_select on storage.objects for select to authenticated
using (bucket_id = 'documenti' and exists (
  select 1 from public.edifici e where e.id::text = (storage.foldername(objects.name))[1]
    and private.user_can_resource(e.ente_id, case when (storage.foldername(objects.name))[2] = 'antincendio' then 'antincendio_manutenzioni' else 'manutenzioni' end, 'view')));
create policy manutenzione_storage_insert on storage.objects for insert to authenticated
with check (bucket_id = 'documenti' and exists (
  select 1 from public.edifici e where e.id::text = (storage.foldername(objects.name))[1]
    and private.user_can_resource(e.ente_id, case when (storage.foldername(objects.name))[2] = 'antincendio' then 'antincendio_manutenzioni' else 'manutenzioni' end, 'documents')));
create policy manutenzione_storage_update on storage.objects for update to authenticated
using (bucket_id = 'documenti' and exists (
  select 1 from public.edifici e where e.id::text = (storage.foldername(objects.name))[1]
    and private.user_can_resource(e.ente_id, case when (storage.foldername(objects.name))[2] = 'antincendio' then 'antincendio_manutenzioni' else 'manutenzioni' end, 'documents')))
with check (bucket_id = 'documenti' and exists (
  select 1 from public.edifici e where e.id::text = (storage.foldername(objects.name))[1]
    and private.user_can_resource(e.ente_id, case when (storage.foldername(objects.name))[2] = 'antincendio' then 'antincendio_manutenzioni' else 'manutenzioni' end, 'documents')));
create policy manutenzione_storage_delete on storage.objects for delete to authenticated
using (bucket_id = 'documenti' and exists (
  select 1 from public.edifici e where e.id::text = (storage.foldername(objects.name))[1]
    and private.user_can_resource(e.ente_id, case when (storage.foldername(objects.name))[2] = 'antincendio' then 'antincendio_manutenzioni' else 'manutenzioni' end, 'documents')));
