import { auth } from "@/auth"
import { NextResponse } from "next/server"

//the Chinese learning pages stay in the code but are closed to users
const HIDDEN_PATHS = ['/words', '/topics', '/learn', '/quiz', '/dev', '/dashboard/product', '/dashboard/topic', '/dashboard/example']

export default auth((req) => {
  const { auth: session, nextUrl } = req

  if (HIDDEN_PATHS.some((path) => nextUrl.pathname === path || nextUrl.pathname.startsWith(`${path}/`))) {
    return NextResponse.redirect(new URL('/', nextUrl))
  }

  if (nextUrl.pathname.startsWith('/dashboard')) {
    if (!session || session.user?.role !== 'ADMIN') {
      return NextResponse.redirect(new URL('/', nextUrl))
    }
  }

  if (nextUrl.pathname.startsWith('/account') && (!session || session.error)) {
    return NextResponse.redirect(new URL('/auth/login', nextUrl))
  }

  const isAuthPage = nextUrl.pathname.startsWith('/auth')
  const isAuthApi =
    nextUrl.pathname === '/api/auth/signin' ||
    nextUrl.pathname.startsWith('/api/auth/callback/')

  if (session && (isAuthPage || isAuthApi)) {
    return NextResponse.redirect(new URL('/', nextUrl))
  }
})

export const config = {
  matcher: [
    '/dashboard/:path*',
    '/account/:path*',
    '/auth/:path*',
    '/api/auth/signin',
    '/api/auth/callback/:path*',
    '/words/:path*',
    '/topics/:path*',
    '/learn/:path*',
    '/quiz/:path*',
    '/dev/:path*',
  ],
}
