import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase-admin'
import { getKoreanTime } from '@/lib/date-utils'

interface BulkOutboundUpdate {
  product_name: string
  date: string
  outbound_quantity: number
  original_outbound_quantity: number
  location_id: string
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    console.log('Received bulk outbound request:', body)
    
    const { updates, username }: { updates: BulkOutboundUpdate[]; username?: string } = body

    if (!updates || !Array.isArray(updates) || updates.length === 0) {
      console.log('Invalid updates data:', updates)
      return NextResponse.json(
        { error: '업데이트할 데이터가 없습니다.' },
        { status: 400 }
      )
    }

    const results = []
    
    for (const update of updates) {
      const { product_name, date, outbound_quantity, original_outbound_quantity, location_id } = update
      
      console.log(`Processing update:`, update)

      if (!product_name || !date || !location_id) {
        console.error('Missing required fields:', update)
        return NextResponse.json(
          { error: `필수 필드가 누락되었습니다: ${JSON.stringify(update)}` },
          { status: 400 }
        )
      }

      // 차이량 계산
      const quantityDifference = outbound_quantity - original_outbound_quantity
      
      if (quantityDifference === 0) continue // 변경 없음

      // 재고 확인
      const { data: inventoryItems, error: inventoryError } = await supabaseAdmin
        .from('inventory')
        .select('*')
        .eq('product_id', product_name)
        .eq('location_id', location_id)
        .order('batch_code', { ascending: true })

      if (inventoryError) {
        console.error('Inventory fetch error:', inventoryError)
        return NextResponse.json(
          { error: '재고 정보 조회 실패' },
          { status: 500 }
        )
      }

      if (!inventoryItems || inventoryItems.length === 0) {
        return NextResponse.json(
          { error: `${product_name}의 재고가 없습니다.` },
          { status: 400 }
        )
      }

      // 출고량 증가인 경우 재고 확인
      if (quantityDifference > 0) {
        const totalStock = inventoryItems.reduce((sum, item) => sum + item.current_stock, 0)
        if (totalStock < quantityDifference) {
          return NextResponse.json(
            { error: `${product_name}의 재고(${totalStock})가 추가 출고량(${quantityDifference})보다 부족합니다.` },
            { status: 400 }
          )
        }
      }

      // 재고 조정 처리
      if (quantityDifference > 0) {
        // 출고량 증가 - 재고에서 차감
        await adjustInventoryOut(inventoryItems, quantityDifference, product_name, location_id, date, username)
      } else {
        // 출고량 감소 - 재고에 반환
        await adjustInventoryIn(inventoryItems, Math.abs(quantityDifference), product_name, location_id, date, username)
      }

      results.push({
        product_name,
        date,
        new_outbound_quantity: outbound_quantity,
        original_outbound_quantity,
        quantity_difference: quantityDifference,
        processed: true
      })
    }

    return NextResponse.json({
      success: true,
      message: `${results.length}건의 출고량이 수정되었습니다.`,
      results
    })

  } catch (error) {
    console.error('Bulk outbound API error:', error)
    return NextResponse.json(
      {
        error: 'Internal server error',
        details: error instanceof Error ? error.message : 'Unknown error'
      },
      { status: 500 }
    )
  }
}

// 출고 증가 처리 (재고에서 차감)
async function adjustInventoryOut(inventoryItems: Array<{
  product_id: string;
  location_id: string;
  batch_code: string;
  current_stock: number;
}>, quantity: number, product_name: string, location_id: string, date: string, username?: string) {
  let remainingQuantity = quantity
  const movementInserts = []

  for (const item of inventoryItems) {
    if (remainingQuantity <= 0) break

    const deductFromThisBatch = Math.min(remainingQuantity, item.current_stock)
    const newStock = item.current_stock - deductFromThisBatch

    // 재고 업데이트
    const { error: updateError } = await supabaseAdmin
      .from('inventory')
      .update({ 
        current_stock: newStock,
        last_updated: getKoreanTime(),
        last_modified_by: username || 'system'
      })
      .eq('product_id', item.product_id)
      .eq('location_id', item.location_id)
      .eq('batch_code', item.batch_code)

    if (updateError) {
      throw new Error(`재고 업데이트 실패: ${updateError.message}`)
    }

    // 이동 기록 추가
    movementInserts.push({
      product_id: item.product_id,
      location_id: item.location_id,
      batch_code: item.batch_code,
      movement_type: 'out',
      quantity: deductFromThisBatch,
      previous_stock: item.current_stock,
      new_stock: newStock,
      movement_date: date,
      notes: `월간 출고량 수정 - ${date}`
    })

    remainingQuantity -= deductFromThisBatch
  }

  // 이동 기록 일괄 삽입
  if (movementInserts.length > 0) {
    const { error: movementError } = await supabaseAdmin
      .from('inventory_movements')
      .insert(movementInserts)

    if (movementError) {
      throw new Error(`출고 기록 저장 실패: ${movementError.message}`)
    }
  }
}

// 출고 감소 처리 (재고에 반환)
async function adjustInventoryIn(inventoryItems: Array<{
  product_id: string;
  location_id: string;
  batch_code: string;
  current_stock: number;
}>, quantity: number, product_name: string, location_id: string, date: string, username?: string) {
  // 첫 번째 배치에 모든 반환량 추가 (간단한 구현)
  const firstItem = inventoryItems[0]
  if (!firstItem) return

  const newStock = firstItem.current_stock + quantity

  // 재고 업데이트
  const { error: updateError } = await supabaseAdmin
    .from('inventory')
    .update({ 
        current_stock: newStock,
        last_updated: getKoreanTime(),
        last_modified_by: username || 'system'
      })
    .eq('product_id', firstItem.product_id)
    .eq('location_id', firstItem.location_id)
    .eq('batch_code', firstItem.batch_code)

  if (updateError) {
    throw new Error(`재고 업데이트 실패: ${updateError.message}`)
  }

  // 이동 기록 추가
  const { error: movementError } = await supabaseAdmin
    .from('inventory_movements')
    .insert([{
      product_id: firstItem.product_id,
      location_id: firstItem.location_id,
      batch_code: firstItem.batch_code,
      movement_type: 'in',
      quantity: quantity,
      previous_stock: firstItem.current_stock,
      new_stock: newStock,
      movement_date: date,
      notes: `월간 출고량 수정 반환 - ${date}`
    }])

  if (movementError) {
    throw new Error(`입고 기록 저장 실패: ${movementError.message}`)
  }
}