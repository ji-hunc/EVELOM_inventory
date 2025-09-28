import { NextRequest } from 'next/server'

export interface RequestUser {
  id: string
  username: string
  role: string
}

export function getUserFromRequest(request: NextRequest): RequestUser | null {
  const userId = request.headers.get('x-user-id')
  const username = request.headers.get('x-username')
  const role = request.headers.get('x-user-role')

  if (!userId || !username || !role) {
    return null
  }

  return {
    id: userId,
    username,
    role
  }
}

export function requireAuth(request: NextRequest): RequestUser {
  const user = getUserFromRequest(request)
  if (!user) {
    throw new Error('Unauthorized')
  }
  return user
}

export function requireRole(request: NextRequest, allowedRoles: string[]): RequestUser {
  const user = requireAuth(request)
  if (!allowedRoles.includes(user.role)) {
    throw new Error('Forbidden')
  }
  return user
}

export function isReadOnlyUser(user: { role: string } | null): boolean {
  return user?.role === 'readonly'
}

export function canWrite(user: { role: string } | null): boolean {
  return user?.role === 'master' || user?.role === 'general'
}

export function isMaster(user: { role: string } | null): boolean {
  return user?.role === 'master'
}