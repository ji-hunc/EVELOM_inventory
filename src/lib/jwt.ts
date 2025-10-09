import jwt from 'jsonwebtoken'
import { User } from '@/types'

const JWT_SECRET: string = process.env.JWT_SECRET || 'your-secret-key-change-in-production'
const JWT_EXPIRES_IN: string = process.env.JWT_EXPIRES_IN || '24h'
const REFRESH_TOKEN_EXPIRES_IN: string = process.env.REFRESH_TOKEN_EXPIRES_IN || '7d'

console.log('[JWT] Initialized with secret:', JWT_SECRET === 'your-secret-key-change-in-production' ? 'using default' : 'using env variable')

export interface JWTPayload {
  userId: string
  username: string
  role: string
  type: 'access' | 'refresh'
}

export function generateTokens(user: User): { accessToken: string; refreshToken: string } {
  const payload: Omit<JWTPayload, 'type'> = {
    userId: user.username,
    username: user.username,
    role: user.role
  }

  // @ts-expect-error - TypeScript has issues with expiresIn type inference
  const accessToken = jwt.sign(
    { ...payload, type: 'access' },
    JWT_SECRET,
    { expiresIn: JWT_EXPIRES_IN }
  )

  // @ts-expect-error - TypeScript has issues with expiresIn type inference
  const refreshToken = jwt.sign(
    { ...payload, type: 'refresh' },
    JWT_SECRET,
    { expiresIn: REFRESH_TOKEN_EXPIRES_IN }
  )

  return { accessToken, refreshToken }
}

export function verifyToken(token: string, tokenType: 'access' | 'refresh' = 'access'): JWTPayload | null {
  try {
    console.log(`[JWT] Verifying ${tokenType} token, secret length: ${JWT_SECRET.length}`)
    const decoded = jwt.verify(token, JWT_SECRET) as JWTPayload

    if (decoded.type !== tokenType) {
      console.log(`[JWT] Token type mismatch: expected ${tokenType}, got ${decoded.type}`)
      return null
    }

    console.log(`[JWT] Token verified successfully for user: ${decoded.username}`)
    return decoded
  } catch (error) {
    console.log(`[JWT] Token verification failed:`, error instanceof Error ? error.message : 'Unknown error')
    return null
  }
}

export function extractTokenFromRequest(request: Request): string | null {
  const authHeader = request.headers.get('authorization')
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.substring(7)
  }
  return null
}