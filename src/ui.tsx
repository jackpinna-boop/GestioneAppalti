// Componenti di base condivisi dalle pagine.
import { FolderOpen } from 'lucide-react'

export function Info({label,value}:{label:string;value:any}){return <div className="info-row"><span>{label}</span><strong>{value===null||value===undefined||value===''?'—':String(value)}</strong></div>}
export function Stat({icon,label,value,meta}:{icon:any;label:string;value:any;meta:string}){return <div className="stat-card"><div className="stat-icon">{icon}</div><div><span>{label}</span><strong>{value}</strong><small>{meta}</small></div></div>}
export function Empty({title,text}:{title:string;text:string}){return <div className="empty"><FolderOpen size={26}/><strong>{title}</strong><span>{text}</span></div>}
export function Loader(){return <div className="loader"><span></span><span></span><span></span></div>}
export function PageHead({title,subtitle,children}:{title:string;subtitle:string;children:any}){return <><div className="page-head"><div><h1>{title}</h1><p>{subtitle}</p></div></div>{children}</>}
