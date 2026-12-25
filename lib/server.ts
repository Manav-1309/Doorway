import 'server-only'
import { createServerClient } from '@supabase/ssr'
import { createClient } from '@supabase/supabase-js'
import { cookies } from 'next/headers'

export const authConfigured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
export async function session() {
  if (!authConfigured) return null
  const jar = await cookies()
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    cookies: {
      getAll:()=>jar.getAll(),
      setAll:(values)=>{for (const {name,value,options} of values) jar.set(name,value,options)},
    },
  })
}

export function workerClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!authConfigured || !key) return null
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,key,{auth:{autoRefreshToken:false,persistSession:false}})
}
