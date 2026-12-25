const workspaceTabs = new Set(['overview','openings','companies','watches','referrals','applications','settings'])

export const returnCookie = 'first48-sign-in-return'

export function workspaceDestination(value: unknown) {
  if (typeof value !== 'string' || value.length > 1800 || !/^\/($|\?)/.test(value)) return '/'
  const incoming = new URL(value,'https://first48.invalid')
  const selection = new URLSearchParams()
  const tab = incoming.searchParams.get('tab')
  const job = incoming.searchParams.get('job')
  if (tab && workspaceTabs.has(tab)) selection.set('tab',tab)
  if (job && job.length <= 1500 && !/[\u0000-\u001f\u007f]/.test(job)) selection.set('job',job)
  return selection.size ? '/?' + selection.toString() : '/'
}
