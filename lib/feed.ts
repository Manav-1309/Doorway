import { companies, safeUrl, uniqueOpenings, type Board, type Job } from './domain.ts'

const timestamp = (value?: string | null) => value && /T\d{2}:\d{2}/.test(value) && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : null
const plain = (value: string) => value.replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/<[^>]+>/g,' ').replace(/&nbsp;|&#160;/g,' ').replace(/\s+/g,' ')
type Listing = { id: number; title: string; absolute_url: string; location: {name: string}; first_published?: string; content?: string; offices?: {location: string; name: string}[] }

export function classify(company: string, item: Listing, seen: string): Job | null {
  const location = item.location?.name ?? ''
  const description = plain(item.content ?? '')
  const title = item.title
  const url = safeUrl(item.absolute_url)
  if (!url || !/\b(India|Bengaluru|Bangalore|Hyderabad|Mumbai|Pune|Chennai|Gurugram|Gurgaon|Noida|Delhi|Kolkata|Ahmedabad)\b/i.test([location, ...((item.offices ?? []).map(office => office.location || office.name))].join(' '))) return null
  if (!/software|\bswe\b|developer|backend|back.end|frontend|front.end|full.stack|\bsde\b/i.test(title) || /senior|staff|principal|lead|manager|director|architect|\b(II|III|IV|2|3|4)\b/i.test(title)) return null
  const intern = /\bintern(ship)?\b/i.test(title)
  const conversion = description.match(/pre[- ]placement offer|\bPPO\b|(?:opportunity|eligible|potential|considered|convert)[^.]{0,95}(?:full[- ]time offer|full[- ]time conversion|full[- ]time employment|full[- ]time role)/i)
  const junior = title.match(/new grad(?:uate)?|university grad(?:uate)?|entry.level|early career|junior|(?:engineer|developer) I\b/i)
    ?? description.match(/new grad(?:uate)?|entry.level|(?:0\s*[–-]\s*2|1\s*[–-]\s*2|0\s+to\s+2|up to 2) years(?: of)? (?:professional |relevant )?experience/i)
  if (intern ? !conversion : !junior) return null
  const pay = description.match(/(?:annual total compensation|total annual compensation|annual CTC|conversion (?:package|CTC))\s*(?:of|:)?\s*(?:₹|INR\s*)?([\d.]+)(?:\s*[–-]\s*(?:₹|INR\s*)?([\d.]+))?\s*(?:LPA|lakhs? per annum)/i)
  const stipend = intern ? description.match(/stipend\s*(?:of|:)?\s*(?:₹|INR\s*)[\d,]+(?:\s*(?:per month|monthly))?/i)?.[0] : undefined
  return {id:`${company.toLowerCase()}-${item.id}`, company, title, location, track:intern?'Intern + PPO':'Direct FTE', url, seen, published:timestamp(item.first_published), pay:pay ? Number(pay[1]) : undefined, payMax:pay?.[2] ? Number(pay[2]) : undefined, stipend, evidence:(intern ? conversion?.[0] : junior?.[0]) + (pay ? ` · ${pay[0]}` : '')}
}

export async function fetchBoard(company: typeof companies[number]): Promise<Board> {
  const response = await fetch(`https://boards-api.greenhouse.io/v1/boards/${company.board}/jobs?content=true`, {signal:AbortSignal.timeout(12000), next:{revalidate:900}})
  if (!response.ok) throw new Error('Board unavailable')
  const data = await response.json() as {jobs?: Listing[]; meta?: {total?: number}}
  if (!Array.isArray(data.jobs) || (typeof data.meta?.total === 'number' && data.meta.total !== data.jobs.length)) throw new Error('Incomplete job board')
  const synced = new Date().toISOString()
  const jobs = data.jobs.map(item=>classify(company.name,item,synced)).filter(job=>job !== null)
  return {company:company.name, synced, jobs:uniqueOpenings(jobs)}
}
