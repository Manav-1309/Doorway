'use client'

import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import { ArrowUpRight, X } from 'lucide-react'
import { companies, deadline, safeUrl, type Job } from '@/lib/domain'

export function CompanyMark({name}: {name:string}) {
  const company = companies.find(item=>item.name === name)
  const colors = company ? {
    '--company-color': `light-dark(${company.color}, var(--mark-text))`,
    '--company-wash': `light-dark(${company.color}12, var(--mark-surface))`,
  } as CSSProperties : undefined
  return <span className="company-mark" aria-hidden="true" style={colors}>{company?.mark ?? name.slice(0,1).toUpperCase()}</span>
}

export function External({url,children}: {url:string;children:ReactNode}) {
  const href = safeUrl(url)
  return href ? <a className="button" href={href} target="_blank" rel="noopener noreferrer">{children}<ArrowUpRight size={15} aria-hidden="true"/></a> : null
}

export function Clock({job,now}: {job:Job;now:number}) {
  const minutes = Math.ceil((deadline(job) - now) / 60_000)
  const value = minutes > 60 ? `${Math.floor(minutes / 60)}h ${minutes % 60}m left` : `${Math.max(0, minutes)}m left`
  return <span className={'badge ' + (minutes <= 0 || job.closed ? 'quiet' : minutes <= 12 * 60 ? 'amber' : 'lavender')}>{job.closed ? 'Closed' : minutes <= 0 ? 'Target elapsed' : (!job.published ? '≈ ' : '') + value}</span>
}

export function Modal({title,children,close,wide=false}: {title:string;children:ReactNode;close:()=>void;wide?:boolean}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(()=>{
    const dialog = ref.current
    dialog?.showModal()
    return ()=>dialog?.close()
  },[])
  return <dialog ref={ref} className={wide ? 'wide' : ''} aria-labelledby="modal-heading" onCancel={event=>{event.preventDefault();close()}}>
    <div className="modal-head"><h2 id="modal-heading">{title}</h2><button className="icon-button" aria-label="Close dialog" onClick={close}><X size={21}/></button></div>
    <div className="modal-body">{children}</div>
  </dialog>
}

export const field = (data: FormData, name: string) => String(data.get(name) ?? '').trim()
