import { NextRequest, NextResponse } from 'next/server'
import { verifyToken, extractTokenFromRequest } from '@/lib/jwt'

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl

  // Public routes that don't require authentication
  const publicPaths = ['/', '/api/auth/login', '/api/auth/refresh']

  if (publicPaths.includes(pathname)) {
    return NextResponse.next()
  }

  // Check for authentication on protected routes
  if (pathname.startsWith('/dashboard') || pathname.startsWith('/api/')) {
    const token = request.cookies.get('access_token')?.value

    console.log(`[Middleware] ${pathname}: token=${token ? 'exists' : 'missing'}`)

    if (!token) {
      console.log(`[Middleware] No token found for ${pathname}`)
      if (pathname.startsWith('/api/')) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
      }
      return NextResponse.redirect(new URL('/', request.url))
    }

    const payload = verifyToken(token, 'access')
    if (!payload) {
      console.log(`[Middleware] Invalid token for ${pathname}`)
      if (pathname.startsWith('/api/')) {
        return NextResponse.json({ error: 'Invalid token' }, { status: 401 })
      }
      return NextResponse.redirect(new URL('/', request.url))
    }

    console.log(`[Middleware] Valid token for ${pathname}, user: ${payload.username}`)

    // Add user info to headers for API routes
    if (pathname.startsWith('/api/')) {
      const requestHeaders = new Headers(request.headers)
      requestHeaders.set('x-user-id', payload.userId)
      requestHeaders.set('x-user-role', payload.role)
      requestHeaders.set('x-username', payload.username)

      return NextResponse.next({
        request: {
          headers: requestHeaders,
        },
      })
    }
  }

  return NextResponse.next()
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|public/).*)',
  ],
}