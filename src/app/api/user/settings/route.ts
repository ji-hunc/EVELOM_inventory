import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase-admin'
import { requireAuth } from '@/lib/auth-utils'

export async function PUT(request: NextRequest) {
  try {
    // Verify authentication
    const user = requireAuth(request)

    const { alert_threshold } = await request.json()
    console.log('Settings API - Received data:', { userId: user.id, alert_threshold })

    if (alert_threshold === undefined) {
      return NextResponse.json(
        { error: 'Alert threshold is required' },
        { status: 400 }
      )
    }

    if (alert_threshold < 0) {
      return NextResponse.json(
        { error: 'Alert threshold must be 0 or greater' },
        { status: 400 }
      )
    }

    // Update user's alert threshold
    const { data, error } = await supabaseAdmin
      .from('users')
      .update({ alert_threshold })
      .eq('id', user.id)
      .select()
      .single()

    if (error) {
      console.error('Settings update error:', error)
      return NextResponse.json(
        { error: 'Failed to update settings' },
        { status: 500 }
      )
    }

    // 비밀번호 해시는 클라이언트에 반환하지 않음
    const { password_hash, ...userWithoutPassword } = data
    
    return NextResponse.json({
      success: true,
      user: userWithoutPassword
    })

  } catch (error) {
    console.error('Settings API error:', error)

    if (error instanceof Error && error.message === 'Unauthorized') {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      )
    }

    return NextResponse.json(
      { error: 'Internal server error', details: error instanceof Error ? error.message : 'Unknown error' },
      { status: 500 }
    )
  }
}