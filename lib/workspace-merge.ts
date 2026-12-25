import type { Workspace } from './domain.ts'

function equalJson(left: unknown,right: unknown): boolean {
  if (left===right) return true
  if (!left || !right || typeof left!=='object' || typeof right!=='object') return false
  if (Array.isArray(left) || Array.isArray(right)) {
    return Array.isArray(left) && Array.isArray(right) && left.length===right.length
      && left.every((value,index)=>equalJson(value,right[index]))
  }
  const a=left as Record<string,unknown>
  const b=right as Record<string,unknown>
  return Object.keys(a).filter(key=>a[key]!==undefined).length===Object.keys(b).filter(key=>b[key]!==undefined).length
    && Object.keys(a).every(key=>equalJson(a[key],b[key]))
}

export function mergeAddedApplications(before: Workspace, latest: Workspace, edited: Workspace): Workspace | null {
  const {applications: prior, ...priorSettings}=before
  const {applications: server, ...serverSettings}=latest
  if (!equalJson(priorSettings,serverSettings)) return null
  const priorIds=new Set(prior.map(app=>app.job.id))
  if (!equalJson(prior,server.filter(app=>priorIds.has(app.job.id)))) return null

  const editedIds=new Set(edited.applications.map(app=>app.job.id))
  const additions=server.filter(app=>!priorIds.has(app.job.id))
  if (additions.some(app=>app.stage!=='Tracking'||app.submitted||app.primary||app.alternate
    ||app.outreach?.length||app.searchComplete||app.direct||editedIds.has(app.job.id))) return null
  if (additions.length+edited.applications.length > 1500) return null
  return {...edited,applications:[...additions,...edited.applications]}
}
