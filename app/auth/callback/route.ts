import { NextResponse, type NextRequest } from 'next/server'
import { returnCookie, workspaceDestination } from '@/lib/auth-return'
import { siteOrigin } from '@/lib/request'
import { session } from '@/lib/server'

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get('code')
  const destination = new URL(workspaceDestination(request.cookies.get(returnCookie)?.value),siteOrigin(request))
  const client = await session()
  const result = code && client ? await client.auth.exchangeCodeForSession(code).catch(()=>null) : null
  if (!result || result.error) destination.searchParams.set('auth','failed')
  const response = NextResponse.redirect(destination)
  response.cookies.set(returnCookie,'',{httpOnly:true,sameSite:'lax',secure:destination.protocol==='https:',path:'/auth/callback',maxAge:0})
  return response
}
