-- Servizio Efficientamento Energetico e Transizione Ecologica.
-- Da applicare DOPO 20261223110000_impianti_antincendio.sql: riscrive le policy dei file
-- definite lì e sostituisce il vincolo sulle tipologie.
--
-- 1. Tipologie: opzione "impianto energetico", sei tipologie nuove, caratteristiche mancanti.
-- 2. Tabelle per forniture, consumi, produzione, prestazione energetica, incentivi, iniziative
--    e fattori di conversione.
-- 3. Risorsa 'energia' nella matrice dei privilegi. Le schede degli impianti restano
--    sotto 'impianti' e 'manutenzioni'.
-- 4. File sotto <edificio>/energia/..., registro modifiche, tipi di documento, Dashboard.

-- ---------------------------------------------------------------------------
-- 1. Tipologie e caratteristiche
-- ---------------------------------------------------------------------------
alter table public.tipologie_impianto add column if not exists ambito_energia boolean not null default false;
comment on column public.tipologie_impianto.ambito_energia is 'Mostra gli impianti di questa tipologia nella sezione Efficientamento energetico';

-- Il vincolo elencava le tipologie ammesse una per una: ora vale il catalogo dell'ente.
alter table public.impianti_manutentivi drop constraint if exists impianti_manutentivi_tipo_check;

create or replace function private.verifica_tipo_impianto()
returns trigger language plpgsql security definer set search_path to ''
as $function$
begin
  if new.tipo in ('elettrico','termico','fotovoltaico','accumulo','condizionamento_climatizzazione',
      'antintrusione','videosorveglianza','controllo_accessi','generico','messa_a_terra','idraulico',
      'antincendio','elevatore','antifurto','illuminazione_emergenza','rilevazione_incendi',
      'climatizzazione','pompa_di_calore')
     or new.tipo ~ '^antincendio_[a-z0-9_]+$'
     or exists (select 1 from public.tipologie_impianto t where t.ente_id = new.ente_id and lower(t.codice) = new.tipo)
  then
    return new;
  end if;
  raise exception 'Tipologia di impianto non presente nel catalogo: %', new.tipo using errcode = 'check_violation';
end;
$function$;
revoke all on function private.verifica_tipo_impianto() from public, anon, authenticated;

drop trigger if exists trg_impianti_manutentivi_tipo on public.impianti_manutentivi;
create trigger trg_impianti_manutentivi_tipo before insert or update of tipo, ente_id on public.impianti_manutentivi
  for each row execute function private.verifica_tipo_impianto();

update public.tipologie_impianto set ambito_energia = true
where codice in ('TERMICO','FOTOVOLTAICO','ACCUMULO','CONDIZIONAMENTO_CLIMATIZZAZIONE');

insert into public.tipologie_impianto
  (ente_id,codice,denominazione,categoria,descrizione,attivo,ordinamento,gestione_manutenzione,gestione_scadenze,gestione_documenti,gestione_alert,ambito_energia)
select e.id,t.codice,t.denominazione,t.categoria,t.descrizione,true,t.ordinamento,true,true,true,true,true
from public.enti e cross join (values
  ('SOLARE_TERMICO','Solare termico','Energia','Collettori solari per acqua calda e riscaldamento.',32),
  ('ILLUMINAZIONE_LED','Illuminazione a LED','Energia','Illuminazione efficiente e relativi sistemi di regolazione.',34),
  ('BUILDING_AUTOMATION','Building automation (BACS)','Energia','Automazione, controllo e telegestione degli impianti dell''edificio.',36),
  ('RICARICA_VEICOLI_ELETTRICI','Ricarica veicoli elettrici','Energia','Punti di ricarica per la flotta dell''ente o per il pubblico.',38),
  ('POMPA_DI_CALORE','Pompa di calore','Climatizzazione','Pompe di calore e sistemi ibridi per riscaldamento e acqua calda.',42),
  ('VENTILAZIONE_MECCANICA','Ventilazione meccanica con recupero','Climatizzazione','Ventilazione meccanica controllata con recupero di calore.',44)
) t(codice,denominazione,categoria,descrizione,ordinamento)
on conflict (ente_id,codice) do update set ambito_energia = true;

insert into public.attributi_tipologia_impianto
  (tipologia_id,codice,denominazione,tipo,unita,obbligatorio,ordine,opzioni,attivo)
select t.id,a.codice,a.denominazione,a.tipo,a.unita,false,a.ordine,a.opzioni::jsonb,true
from (values
  ('FOTOVOLTAICO','POD_IMMISSIONE','POD collegato','text',null,50,null),
  ('FOTOVOLTAICO','INVERTER','Inverter (marca, modello, numero)','text',null,60,null),
  ('FOTOVOLTAICO','DATA_ENTRATA_ESERCIZIO','Entrata in esercizio','date',null,70,null),
  ('FOTOVOLTAICO','REGIME_GSE','Regime','select',null,80,'["Autoconsumo","Scambio sul posto","Ritiro dedicato","Autoconsumo diffuso","Cessione totale"]'),
  ('FOTOVOLTAICO','TIPO_SPI','Protezione di interfaccia','select',null,90,'["Relè esterno (bassa tensione)","Integrata nell''inverter (bassa tensione)","Media tensione"]'),
  ('FOTOVOLTAICO','DATA_ULTIMA_VERIFICA_SPI','Ultima verifica protezione di interfaccia','date',null,100,null),
  ('FOTOVOLTAICO','DATA_ULTIMA_DICHIARAZIONE_DOGANE','Ultima dichiarazione alle Dogane','date',null,110,null),
  ('ACCUMULO','TECNOLOGIA','Tecnologia','select',null,30,'["Litio","Piombo","Sale","Altro"]'),
  ('ACCUMULO','POTENZA_SCARICA','Potenza','number','kW',40,null),
  ('ACCUMULO','IMPIANTO_COLLEGATO','Fotovoltaico collegato','text',null,50,null),
  ('TERMICO','COMBUSTIBILE','Combustibile','select',null,10,'["Gas naturale","GPL","Gasolio","Biomassa","Teleriscaldamento"]'),
  ('TERMICO','TIPO_GENERATORE','Tipo di generatore','select',null,20,'["Caldaia a condensazione","Caldaia tradizionale","Sistema ibrido","Generatore a biomassa","Scambiatore di teleriscaldamento","Altro"]'),
  ('TERMICO','RENDIMENTO','Rendimento','number','%',30,null),
  ('TERMICO','CODICE_CATASTO','Codice del catasto impianti','text',null,40,null),
  ('TERMICO','DATA_ULTIMO_CONTROLLO_EFFICIENZA','Ultimo controllo di efficienza','date',null,50,null),
  ('CONDIZIONAMENTO_CLIMATIZZAZIONE','POTENZA_FRIGORIFERA','Potenza frigorifera','number','kW',40,null),
  ('SOLARE_TERMICO','SUPERFICIE_COLLETTORI','Superficie dei collettori','number','m²',10,null),
  ('SOLARE_TERMICO','TIPO_COLLETTORI','Tipo di collettori','select',null,20,'["Piani","Sottovuoto","Altro"]'),
  ('SOLARE_TERMICO','VOLUME_BOLLITORE','Volume del bollitore','number','l',30,null),
  ('SOLARE_TERMICO','USO','Uso','select',null,40,'["Acqua calda","Riscaldamento","Acqua calda e riscaldamento"]'),
  ('ILLUMINAZIONE_LED','PUNTI_LUCE','Punti luce','number','n.',10,null),
  ('ILLUMINAZIONE_LED','POTENZA_PRIMA','Potenza prima dell''intervento','number','kW',20,null),
  ('ILLUMINAZIONE_LED','POTENZA_DOPO','Potenza dopo l''intervento','number','kW',30,null),
  ('ILLUMINAZIONE_LED','SENSORI','Sensori di presenza o di luce','boolean',null,40,null),
  ('ILLUMINAZIONE_LED','AREA_SERVITA','Area servita','text',null,50,null),
  ('BUILDING_AUTOMATION','CLASSE_BACS','Classe UNI EN ISO 52120-1','select',null,10,'["A","B","C","D"]'),
  ('BUILDING_AUTOMATION','IMPIANTI_CONTROLLATI','Impianti controllati','text',null,20,null),
  ('BUILDING_AUTOMATION','TELEGESTIONE','Telegestione','boolean',null,30,null),
  ('BUILDING_AUTOMATION','FORNITORE_SOFTWARE','Fornitore del software','text',null,40,null),
  ('RICARICA_VEICOLI_ELETTRICI','PUNTI_RICARICA','Punti di ricarica','number','n.',10,null),
  ('RICARICA_VEICOLI_ELETTRICI','POTENZA_RICARICA','Potenza complessiva','number','kW',20,null),
  ('RICARICA_VEICOLI_ELETTRICI','USO','Uso','select',null,30,'["Flotta dell''ente","Pubblico","Flotta e pubblico"]'),
  ('RICARICA_VEICOLI_ELETTRICI','POD_COLLEGATO','POD collegato','text',null,40,null),
  ('POMPA_DI_CALORE','POTENZA_TERMICA_NOMINALE','Potenza termica nominale','number','kW',10,null),
  ('POMPA_DI_CALORE','POTENZA_ELETTRICA','Potenza elettrica assorbita','number','kW',20,null),
  ('POMPA_DI_CALORE','COP','COP','number',null,30,null),
  ('POMPA_DI_CALORE','SCOP','SCOP','number',null,40,null),
  ('POMPA_DI_CALORE','SORGENTE','Sorgente','select',null,50,'["Aria-aria","Aria-acqua","Acqua-acqua","Geotermica"]'),
  ('POMPA_DI_CALORE','USO','Uso','select',null,60,'["Riscaldamento","Acqua calda","Riscaldamento e acqua calda"]'),
  ('POMPA_DI_CALORE','SISTEMA_IBRIDO','Sistema ibrido con caldaia','boolean',null,70,null),
  ('VENTILAZIONE_MECCANICA','PORTATA','Portata','number','m³/h',10,null),
  ('VENTILAZIONE_MECCANICA','RENDIMENTO_RECUPERO','Rendimento del recuperatore','number','%',20,null),
  ('VENTILAZIONE_MECCANICA','LOCALI_SERVITI','Locali serviti','text',null,30,null),
  ('VENTILAZIONE_MECCANICA','DATA_CAMBIO_FILTRI','Ultimo cambio filtri','date',null,40,null)
) a(tipologia_codice,codice,denominazione,tipo,unita,ordine,opzioni)
join public.tipologie_impianto t on t.codice = a.tipologia_codice
on conflict (tipologia_id,codice) do nothing;

-- Gas refrigerante e controlli, comuni a climatizzatori e pompe di calore.
insert into public.attributi_tipologia_impianto
  (tipologia_id,codice,denominazione,tipo,unita,obbligatorio,ordine,opzioni,attivo)
select t.id,a.codice,a.denominazione,a.tipo,a.unita,false,a.ordine,null,true
from (values
  ('GAS_REFRIGERANTE','Gas refrigerante','text',null,100),
  ('CARICA_GAS','Carica di gas','number','kg',110),
  ('CARICA_CO2EQ','Carica in CO₂ equivalente','number','t',120),
  ('ERMETICO','Apparecchio ermeticamente sigillato','boolean',null,130),
  ('RILEVATORE_PERDITE','Rilevatore di perdite','boolean',null,140),
  ('DATA_ULTIMO_CONTROLLO_PERDITE','Ultimo controllo perdite','date',null,150),
  ('DATA_ULTIMO_CONTROLLO_EFFICIENZA','Ultimo controllo di efficienza','date',null,160)
) a(codice,denominazione,tipo,unita,ordine)
join public.tipologie_impianto t on t.codice in ('POMPA_DI_CALORE','CONDIZIONAMENTO_CLIMATIZZAZIONE')
on conflict (tipologia_id,codice) do nothing;

-- ---------------------------------------------------------------------------
-- 2. Tabelle
-- ---------------------------------------------------------------------------
create table if not exists public.energia_parametri (
  id uuid primary key default gen_random_uuid(),
  ente_id uuid not null references public.enti(id) on delete cascade,
  vettore text not null check (vettore in ('energia_elettrica','gas_naturale','gasolio','gpl','teleriscaldamento','biomassa')),
  kwh_per_unita numeric check (kwh_per_unita > 0),
  kgco2_per_unita numeric check (kgco2_per_unita >= 0),
  fonte text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (ente_id, vettore)
);
comment on table public.energia_parametri is 'Fattori di conversione per vettore: kWh e kg CO2 per unità di misura (kWh, Smc, litro, kg)';

create table if not exists public.energia_forniture (
  id uuid primary key default gen_random_uuid(),
  ente_id uuid not null references public.enti(id) on delete cascade,
  edificio_id uuid not null references public.edifici(id) on delete cascade,
  vettore text not null check (vettore in ('energia_elettrica','gas_naturale','gasolio','gpl','teleriscaldamento','biomassa','acqua')),
  codice text not null check (codice = upper(btrim(codice)) and codice <> ''),
  denominazione text,
  fornitore text,
  numero_contratto text,
  potenza_impegnata_kw numeric check (potenza_impegnata_kw >= 0),
  data_inizio date,
  data_scadenza date,
  attiva boolean not null default true,
  note text,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (ente_id, vettore, codice)
);

create table if not exists public.energia_consumi (
  id uuid primary key default gen_random_uuid(),
  ente_id uuid not null references public.enti(id) on delete cascade,
  fornitura_id uuid not null references public.energia_forniture(id) on delete cascade,
  periodo date not null check (extract(day from periodo) = 1),
  quantita numeric not null check (quantita >= 0),
  costo numeric check (costo >= 0),
  stimato boolean not null default false,
  numero_fattura text,
  note text,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (fornitura_id, periodo)
);

create table if not exists public.energia_produzione (
  id uuid primary key default gen_random_uuid(),
  ente_id uuid not null references public.enti(id) on delete cascade,
  impianto_id uuid not null references public.impianti_manutentivi(id) on delete cascade,
  periodo date not null check (extract(day from periodo) = 1),
  prodotta_kwh numeric not null check (prodotta_kwh >= 0),
  autoconsumata_kwh numeric not null default 0 check (autoconsumata_kwh >= 0),
  immessa_kwh numeric not null default 0 check (immessa_kwh >= 0),
  note text,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (impianto_id, periodo),
  constraint energia_produzione_bilancio check (autoconsumata_kwh + immessa_kwh <= prodotta_kwh)
);

create table if not exists public.energia_prestazioni (
  id uuid primary key default gen_random_uuid(),
  ente_id uuid not null references public.enti(id) on delete cascade,
  edificio_id uuid not null references public.edifici(id) on delete cascade,
  tipo text not null check (tipo in ('ape','diagnosi')),
  data date not null,
  data_scadenza date,
  codice text,
  classe text check (classe in ('A4','A3','A2','A1','B','C','D','E','F','G')),
  ep_gl_nren numeric check (ep_gl_nren >= 0),
  tecnico text,
  interventi_consigliati text,
  risparmio_stimato_kwh numeric check (risparmio_stimato_kwh >= 0),
  investimento_stimato numeric check (investimento_stimato >= 0),
  nome_file text,
  storage_path text unique,
  note text,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.energia_incentivi (
  id uuid primary key default gen_random_uuid(),
  ente_id uuid not null references public.enti(id) on delete cascade,
  edificio_id uuid not null references public.edifici(id) on delete cascade,
  intervento_id uuid references public.interventi(id) on delete set null,
  titolo text not null,
  meccanismo text not null check (meccanismo in ('conto_termico','autoconsumo_diffuso','fondi_europei','fondi_statali','fondi_regionali','altro')),
  stato text not null default 'da_presentare' check (stato in ('da_presentare','presentata','ammessa','in_erogazione','conclusa','respinta','decaduta')),
  codice_pratica text,
  importo_richiesto numeric check (importo_richiesto >= 0),
  importo_concesso numeric check (importo_concesso >= 0),
  importo_erogato numeric check (importo_erogato >= 0),
  data_presentazione date,
  data_ammissione date,
  termine_presentazione date,
  termine_avvio_lavori date,
  data_avvio_lavori date,
  termine_fine_lavori date,
  data_fine_lavori date,
  note text,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.energia_iniziative (
  id uuid primary key default gen_random_uuid(),
  ente_id uuid not null references public.enti(id) on delete cascade,
  edificio_id uuid references public.edifici(id) on delete cascade,
  tipo text not null check (tipo in ('comunita_energetica','mobilita_elettrica','recupero_acqua','verde','altro')),
  denominazione text not null,
  stato text not null default 'proposta' check (stato in ('proposta','in_corso','attiva','conclusa','annullata')),
  data_avvio date,
  beneficio_annuo numeric check (beneficio_annuo >= 0),
  beneficio_unita text check (beneficio_unita in ('kWh','kg CO₂','m³ acqua','€')),
  descrizione text,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_energia_forniture_edificio on public.energia_forniture(edificio_id);
create index if not exists idx_energia_consumi_ente_periodo on public.energia_consumi(ente_id, periodo);
create index if not exists idx_energia_produzione_ente_periodo on public.energia_produzione(ente_id, periodo);
create index if not exists idx_energia_prestazioni_ente on public.energia_prestazioni(ente_id);
create index if not exists idx_energia_prestazioni_edificio on public.energia_prestazioni(edificio_id);
create index if not exists idx_energia_incentivi_ente on public.energia_incentivi(ente_id);
create index if not exists idx_energia_incentivi_edificio on public.energia_incentivi(edificio_id);
create index if not exists idx_energia_incentivi_intervento on public.energia_incentivi(intervento_id);
create index if not exists idx_energia_iniziative_ente on public.energia_iniziative(ente_id);
create index if not exists idx_energia_iniziative_edificio on public.energia_iniziative(edificio_id);

-- Fonti: energia elettrica ISPRA, Rapporto 430/2026, tab. 1.7 (consumi, anno 2024); combustibili
-- ISPRA, parametri standard nazionali 2020-2022, con densità 0,84 kg/l (gasolio) e 0,56 kg/l (GPL).
-- Dove il valore dipende dal gestore o dal prodotto resta vuoto e va inserito dall'ente.
insert into public.energia_parametri (ente_id,vettore,kwh_per_unita,kgco2_per_unita,fonte)
select e.id,p.vettore,p.kwh::numeric,p.co2::numeric,p.fonte
from public.enti e cross join (values
  ('energia_elettrica','1','0.1926','ISPRA, Rapporto 430/2026: consumi elettrici 2024'),
  ('gas_naturale','9.849','2.004','ISPRA, parametri standard nazionali 2020-2022'),
  ('gasolio','10.004','2.662','ISPRA, parametri standard nazionali 2020-2022; densità 0,84 kg/l'),
  ('gpl','7.133','1.695','ISPRA, parametri standard nazionali 2020-2022; densità 0,56 kg/l'),
  ('teleriscaldamento','1',null,'CO₂ da chiedere al gestore della rete'),
  ('biomassa',null,null,'Valori da inserire in base al prodotto usato')
) p(vettore,kwh,co2,fonte)
on conflict (ente_id,vettore) do nothing;

-- ---------------------------------------------------------------------------
-- 3. Privilegi: risorsa 'energia'
-- ---------------------------------------------------------------------------
insert into public.permessi_ruoli
  (ente_id,ruolo,risorsa,can_view,can_create,can_update,can_delete,can_documents,can_admin)
select e.id,r.ruolo::public.app_role,'energia',r.v,r.c,r.u,r.d,r.o,r.a
from public.enti e cross join (values
  ('admin_ente',true,true,true,true,true,true),
  ('tecnico',true,true,true,false,true,false),
  ('rup',true,false,false,false,true,false),
  ('amministrativo',true,true,true,false,false,false),
  ('direttore_lavori',true,false,false,false,false,false),
  ('auditor',true,false,false,false,false,false),
  ('consultatore',true,false,false,false,false,false),
  ('manutentore',false,false,false,false,false,false),
  ('siservizi',false,false,false,false,false,false)
) r(ruolo,v,c,u,d,o,a)
on conflict (ente_id,ruolo,risorsa) do nothing;

-- Edificio dello stesso ente e, dove configurato, compreso nei permessi per edificio dell'utente.
create or replace function private.energia_edificio_ok(p_ente_id uuid, p_edificio_id uuid, p_azione text)
returns boolean language sql stable security definer set search_path to ''
as $function$
  select p_edificio_id is null or (
    exists (select 1 from public.edifici e where e.id = p_edificio_id and e.ente_id = p_ente_id)
    and private.user_can_building(p_ente_id, p_edificio_id, p_azione));
$function$;

create or replace function private.energia_fornitura_ok(p_ente_id uuid, p_fornitura_id uuid, p_azione text)
returns boolean language sql stable security definer set search_path to ''
as $function$
  select exists (select 1 from public.energia_forniture f
    where f.id = p_fornitura_id and f.ente_id = p_ente_id and private.user_can_building(f.ente_id, f.edificio_id, p_azione));
$function$;

create or replace function private.energia_impianto_ok(p_ente_id uuid, p_impianto_id uuid, p_azione text)
returns boolean language sql stable security definer set search_path to ''
as $function$
  select exists (select 1 from public.impianti_manutentivi i
    where i.id = p_impianto_id and i.ente_id = p_ente_id and private.user_can_building(i.ente_id, i.edificio_id, p_azione));
$function$;

create or replace function private.energia_intervento_ok(p_ente_id uuid, p_intervento_id uuid)
returns boolean language sql stable security definer set search_path to ''
as $function$
  select p_intervento_id is null or exists (select 1 from public.interventi i where i.id = p_intervento_id and i.ente_id = p_ente_id);
$function$;

revoke all on function private.energia_edificio_ok(uuid,uuid,text), private.energia_fornitura_ok(uuid,uuid,text),
  private.energia_impianto_ok(uuid,uuid,text), private.energia_intervento_ok(uuid,uuid) from public, anon;
grant execute on function private.energia_edificio_ok(uuid,uuid,text), private.energia_fornitura_ok(uuid,uuid,text),
  private.energia_impianto_ok(uuid,uuid,text), private.energia_intervento_ok(uuid,uuid) to authenticated;

do $do$
declare
  r record;
begin
  for r in select * from (values
    -- tabella, condizione sull'edificio (%L = azione)
    ('energia_parametri','true'),
    ('energia_forniture','private.energia_edificio_ok(ente_id, edificio_id, %L)'),
    ('energia_consumi','private.energia_fornitura_ok(ente_id, fornitura_id, %L)'),
    ('energia_produzione','private.energia_impianto_ok(ente_id, impianto_id, %L)'),
    ('energia_prestazioni','private.energia_edificio_ok(ente_id, edificio_id, %L)'),
    ('energia_incentivi','private.energia_edificio_ok(ente_id, edificio_id, %L) and private.energia_intervento_ok(ente_id, intervento_id)'),
    ('energia_iniziative','private.energia_edificio_ok(ente_id, edificio_id, %L)')
  ) x(tabella,cond)
  loop
    execute format('alter table public.%I enable row level security', r.tabella);
    execute format('revoke all on public.%I from anon', r.tabella);
    execute format('revoke truncate, references, trigger on public.%I from authenticated', r.tabella);
    execute format('grant select, insert, update, delete on public.%I to authenticated', r.tabella);
    execute format('drop policy if exists %I on public.%I', r.tabella||'_select', r.tabella);
    execute format('drop policy if exists %I on public.%I', r.tabella||'_insert', r.tabella);
    execute format('drop policy if exists %I on public.%I', r.tabella||'_update', r.tabella);
    execute format('drop policy if exists %I on public.%I', r.tabella||'_delete', r.tabella);
    execute format('create policy %I on public.%I for select to authenticated using (private.user_can_resource(ente_id, ''energia'', ''view''))', r.tabella||'_select', r.tabella);
    execute format('create policy %I on public.%I for insert to authenticated with check (private.user_can_resource(ente_id, ''energia'', ''create'') and %s)', r.tabella||'_insert', r.tabella, format(r.cond,'update'));
    execute format('create policy %I on public.%I for update to authenticated using (private.user_can_resource(ente_id, ''energia'', ''update'') and %s) with check (private.user_can_resource(ente_id, ''energia'', ''update'') and %s)', r.tabella||'_update', r.tabella, format(r.cond,'update'), format(r.cond,'update'));
    execute format('create policy %I on public.%I for delete to authenticated using (private.user_can_resource(ente_id, ''energia'', ''delete'') and %s)', r.tabella||'_delete', r.tabella, format(r.cond,'delete'));
    execute format('drop trigger if exists %I on public.%I', 'trg_'||r.tabella||'_updated_at', r.tabella);
    execute format('create trigger %I before update on public.%I for each row execute function public.set_updated_at()', 'trg_'||r.tabella||'_updated_at', r.tabella);
    execute format('drop trigger if exists %I on public.%I', 'trg_'||r.tabella||'_audit', r.tabella);
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.audit_row_change()', 'trg_'||r.tabella||'_audit', r.tabella);
  end loop;
end $do$;

-- ---------------------------------------------------------------------------
-- 4. File, registro modifiche, tipi di documento, Dashboard
-- ---------------------------------------------------------------------------
-- Il secondo livello del percorso <edificio>/<area>/... decide la risorsa competente.
create or replace function private.risorsa_file_edificio(p_area text)
returns text language sql immutable set search_path to ''
as $function$
  select case p_area when 'antincendio' then 'antincendio_manutenzioni' when 'energia' then 'energia' else 'manutenzioni' end;
$function$;
revoke all on function private.risorsa_file_edificio(text) from public, anon;
grant execute on function private.risorsa_file_edificio(text) to authenticated;

drop policy if exists manutenzione_storage_select on storage.objects;
drop policy if exists manutenzione_storage_insert on storage.objects;
drop policy if exists manutenzione_storage_update on storage.objects;
drop policy if exists manutenzione_storage_delete on storage.objects;
create policy manutenzione_storage_select on storage.objects for select to authenticated
using (bucket_id = 'documenti' and exists (select 1 from public.edifici e where e.id::text = (storage.foldername(objects.name))[1]
  and private.user_can_resource(e.ente_id, private.risorsa_file_edificio((storage.foldername(objects.name))[2]), 'view')));
create policy manutenzione_storage_insert on storage.objects for insert to authenticated
with check (bucket_id = 'documenti' and exists (select 1 from public.edifici e where e.id::text = (storage.foldername(objects.name))[1]
  and private.user_can_resource(e.ente_id, private.risorsa_file_edificio((storage.foldername(objects.name))[2]), 'documents')));
create policy manutenzione_storage_update on storage.objects for update to authenticated
using (bucket_id = 'documenti' and exists (select 1 from public.edifici e where e.id::text = (storage.foldername(objects.name))[1]
  and private.user_can_resource(e.ente_id, private.risorsa_file_edificio((storage.foldername(objects.name))[2]), 'documents')))
with check (bucket_id = 'documenti' and exists (select 1 from public.edifici e where e.id::text = (storage.foldername(objects.name))[1]
  and private.user_can_resource(e.ente_id, private.risorsa_file_edificio((storage.foldername(objects.name))[2]), 'documents')));
create policy manutenzione_storage_delete on storage.objects for delete to authenticated
using (bucket_id = 'documenti' and exists (select 1 from public.edifici e where e.id::text = (storage.foldername(objects.name))[1]
  and private.user_can_resource(e.ente_id, private.risorsa_file_edificio((storage.foldername(objects.name))[2]), 'documents')));

-- Registro modifiche: le tabelle energia_* portano l'ente nella riga (unica differenza dalla versione precedente).
create or replace function public.audit_row_change()
returns trigger language plpgsql security definer set search_path to 'public'
as $function$
declare
  v_ente_id uuid;
  v_record_id uuid;
  v_row_new jsonb;
  v_row_old jsonb;
  v_entity_id text;
begin
  v_row_new := case when TG_OP in ('INSERT','UPDATE') then to_jsonb(NEW) else null end;
  v_row_old := case when TG_OP in ('UPDATE','DELETE') then to_jsonb(OLD) else null end;

  if TG_TABLE_NAME = 'enti' then
    v_entity_id := coalesce(v_row_new,v_row_old)->>'id';
    v_ente_id := nullif(v_entity_id,'')::uuid;
  elsif TG_TABLE_NAME in (
    'interventi','edifici','atti','user_roles','permessi_utenti',
    'impianti_manutentivi','manutenzioni','manutenzione_documenti',
    'richieste_intervento','richieste_intervento_sedi',
    'richieste_intervento_ambiti','richiesta_intervento_documenti'
  ) or TG_TABLE_NAME like 'energia\_%' then
    v_ente_id := nullif(coalesce(v_row_new,v_row_old)->>'ente_id','')::uuid;
  elsif TG_TABLE_NAME in (
    'fasi_intervento','progetti','quadri_economici','procedure_affidamento',
    'contratti','atti_intervento','documenti','colluadi'
  ) then
    v_ente_id := (
      select i.ente_id from public.interventi i
      where i.id = coalesce(NEW.intervento_id,OLD.intervento_id)
      limit 1
    );
  elsif TG_TABLE_NAME in ('sal','pagamenti','varianti') then
    v_ente_id := (
      select i.ente_id
      from public.contratti c
      join public.interventi i on i.id=c.intervento_id
      where c.id = coalesce(NEW.contratto_id,OLD.contratto_id)
      limit 1
    );
  end if;

  if coalesce(v_row_new,v_row_old) ? 'id'
     and nullif(coalesce(v_row_new,v_row_old)->>'id','') is not null then
    v_record_id := (coalesce(v_row_new,v_row_old)->>'id')::uuid;
  else
    v_record_id := null;
  end if;

  insert into public.audit_log(
    user_id,ente_id,azione,tabella,record_id,
    valore_precedente,valore_nuovo
  )
  values (
    auth.uid(), v_ente_id, TG_OP, TG_TABLE_NAME, v_record_id,
    case when TG_OP in ('UPDATE','DELETE') then v_row_old else null end,
    case when TG_OP in ('INSERT','UPDATE') then v_row_new else null end
  );

  return coalesce(NEW,OLD);
end;
$function$;

insert into public.tipologie_documenti_immobile (codice,denominazione,categoria,attivo) values
  ('APE','Attestato di prestazione energetica (APE)','Energia',true),
  ('DIAGNOSI_ENERGETICA','Diagnosi energetica','Energia',true),
  ('LIBRETTO_IMPIANTO','Libretto d''impianto','Energia',true),
  ('RAPPORTO_CONTROLLO_EFFICIENZA','Rapporto di controllo di efficienza energetica','Energia',true),
  ('CONVENZIONE_GSE','Convenzione GSE','Energia',true)
on conflict (codice) do nothing;

-- Riquadro della Home, solo per gli enti che hanno già una configurazione.
insert into public.dashboard_config (ente_id,dashboard_key,titolo,ordine,visibile)
select c.ente_id,'energia','Efficientamento energetico',max(c.ordine)+1,true
from public.dashboard_config c group by c.ente_id
on conflict (ente_id,dashboard_key) do nothing;
