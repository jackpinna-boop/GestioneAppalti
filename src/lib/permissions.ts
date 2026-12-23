import { useEffect, useState } from 'react'
import { supabase } from './supabase'

export type Access={user_id:string;ente_id:string;ruolo:string;ente:string;logo_path?:string|null;ui_palette?:string}

// Privilegi effettivi su una risorsa: personalizzazione dell'utente, altrimenti matrice del ruolo.
export function useResourcePermissions(access:Access[], resource:string){
 const superadmin=access.some(x=>x.ruolo==='superadmin');
 const roles=[...new Set(access.map(x=>x.ruolo))];
 const userId=access[0]?.user_id||'';
 const enteId=access.find(x=>x.ruolo==='superadmin')?.ente_id||access[0]?.ente_id||'';
 const empty={can_view:false,can_create:false,can_update:false,can_delete:false,can_documents:false,can_admin:false};
 const [perm,setPerm]=useState(empty);
 useEffect(()=>{let cancelled=false;
   if(superadmin){setPerm({can_view:true,can_create:true,can_update:true,can_delete:true,can_documents:true,can_admin:true});return}
   if(!enteId||!roles.length||!userId){setPerm(empty);return}
   (async()=>{
     const [roleResult,userResult]=await Promise.all([
       supabase.from('permessi_ruoli').select('can_view,can_create,can_update,can_delete,can_documents,can_admin').eq('ente_id',enteId).eq('risorsa',resource).in('ruolo',roles),
       supabase.from('permessi_utenti_risorse').select('can_view,can_create,can_update,can_delete,can_documents,can_admin').eq('ente_id',enteId).eq('user_id',userId).eq('risorsa',resource).maybeSingle()
     ]);
     if(cancelled)return;
     if(roleResult.error){console.error('Errore caricamento permessi ruolo:',roleResult.error);setPerm(empty);return}
     if(userResult.error){console.error('Errore caricamento override utente:',userResult.error);setPerm(empty);return}
     if(userResult.data){setPerm(userResult.data);return}
     const rows=roleResult.data||[];
     setPerm({can_view:rows.some(x=>x.can_view),can_create:rows.some(x=>x.can_create),can_update:rows.some(x=>x.can_update),can_delete:rows.some(x=>x.can_delete),can_documents:rows.some(x=>x.can_documents),can_admin:rows.some(x=>x.can_admin)});
   })();
   return()=>{cancelled=true}
 },[enteId,userId,resource,superadmin,roles.join('|')]);
 return perm;
}
