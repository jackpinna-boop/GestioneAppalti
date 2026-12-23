// Formattazione condivisa di importi, date ed etichette.
export const money=(n:number|null|undefined)=>new Intl.NumberFormat('it-IT',{style:'currency',currency:'EUR',maximumFractionDigits:0}).format(Number(n||0))
export const date=(s:string|null|undefined)=>{if(!s)return '—';const v=String(s);const d=new Date(/^\d{4}-\d{2}-\d{2}$/.test(v)?v+'T00:00:00':v);return Number.isNaN(d.getTime())?'—':new Intl.DateTimeFormat('it-IT').format(d)}
export const statusLabel=(s:string)=>String(s||'').replaceAll('_',' ').replace(/\b\w/g,c=>c.toUpperCase())
