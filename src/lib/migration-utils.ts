import { supabaseAdmin } from './supabase-admin'
import { hashPassword, verifyLegacyPassword } from './auth'

export interface MigrationStatus {
  totalUsers: number
  migratedUsers: number
  legacyUsers: number
  migrationProgress: number
}

export async function checkMigrationStatus(): Promise<MigrationStatus> {
  try {
    // 모든 사용자 조회
    const { data: users, error } = await supabaseAdmin
      .from('users')
      .select('id, username, password_hash')

    if (error || !users) {
      throw new Error('Failed to fetch users')
    }

    const totalUsers = users.length
    let legacyUsers = 0

    // bcryptjs 해시는 $2로 시작하고, SHA256은 길이가 64자
    for (const user of users) {
      if (user.password_hash && user.password_hash.length === 64) {
        legacyUsers++
      }
    }

    const migratedUsers = totalUsers - legacyUsers
    const migrationProgress = totalUsers > 0 ? (migratedUsers / totalUsers) * 100 : 0

    return {
      totalUsers,
      migratedUsers,
      legacyUsers,
      migrationProgress: Math.round(migrationProgress * 100) / 100
    }
  } catch (error) {
    console.error('Migration status check failed:', error)
    return {
      totalUsers: 0,
      migratedUsers: 0,
      legacyUsers: 0,
      migrationProgress: 0
    }
  }
}

export async function forcePasswordMigration(username: string, newPassword: string): Promise<boolean> {
  try {
    const newHash = await hashPassword(newPassword)

    const { error } = await supabaseAdmin
      .from('users')
      .update({
        password_hash: newHash,
        updated_at: new Date().toISOString()
      })
      .eq('username', username)

    if (error) {
      console.error('Force password migration failed:', error)
      return false
    }

    console.log(`Force password migration successful for user: ${username}`)
    return true
  } catch (error) {
    console.error('Force password migration error:', error)
    return false
  }
}