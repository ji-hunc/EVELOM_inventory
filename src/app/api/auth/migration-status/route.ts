import { NextRequest, NextResponse } from 'next/server'
import { requireRole } from '@/lib/auth-utils'
import { checkMigrationStatus } from '@/lib/migration-utils'

export async function GET(request: NextRequest) {
  try {
    // 마스터 권한만 허용
    requireRole(request, ['master'])

    const status = await checkMigrationStatus()

    return NextResponse.json({
      success: true,
      ...status
    })
  } catch (error) {
    console.error('Migration status API error:', error)

    if (error instanceof Error && (error.message === 'Unauthorized' || error.message === 'Forbidden')) {
      return NextResponse.json(
        { error: error.message },
        { status: error.message === 'Unauthorized' ? 401 : 403 }
      )
    }

    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}