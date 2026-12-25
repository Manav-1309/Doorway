import { NextResponse } from 'next/server'
import { returnCookie, workspaceDestination } from '@/lib/auth-return'
import { limitedJson, siteOrigin } from '@/lib/request'
import { session } from '@/lib/server'

export async function POST(request: Request) {
  const origin = siteOrigin(request)
  if (request.headers.get('origin') !== origin) return NextResponse.json({error:'Invalid request origin.'},{status:403})
  const client = await session()
  if (!client) return NextResponse.json({error:'Google sign-in is unavailable.'},{status:503})

  const input = await limitedJson(request,8_192).catch(()=>null)
  const form = input && typeof input==='object' ? input as {provider?:unknown;signout?:unknown;next?:unknown} : null
  if (form?.signout===true) {
    const {error} = await client.auth.signOut()
    return NextResponse.json({error:error?.message},{status:error ? 400 : 200})
  }
  if (form?.provider!=='google') {
    return NextResponse.json({error:'Choose Google to sign in.'},{status:400})
  }

  try {
    const {data,error} = await client.auth.signInWithOAuth({
      provider:'google',
      options:{redirectTo:new URL('/auth/callback',origin).href,skipBrowserRedirect:true},
    })
    if (error || !data.url) {
      return NextResponse.json({error:'Could not start Google sign-in.'},{status:503})
    }
    const response = NextResponse.json({url:data.url},{headers:{'Cache-Control':'no-store'}})
    response.cookies.set(returnCookie,workspaceDestination(form.next),{
      httpOnly:true, sameSite:'lax', secure:origin.startsWith('https:'), path:'/auth/callback', maxAge:3600,
    })
    return response
  } catch {
    return NextResponse.json({error:'Google sign-in is temporarily unavailable.'},{status:503})
  }
}
