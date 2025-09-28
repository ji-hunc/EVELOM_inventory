'use client'

import { useState, useEffect, useRef, useCallback, memo, useMemo } from 'react'
import { InventoryMovement, Product, Location, Category, Inventory, User } from '@/types'
import { ChevronLeft, ChevronRight, Calendar, ArrowUp, ArrowDown, Layout, Grid3X3, Package, CheckCircle, AlertCircle, X } from 'lucide-react'

interface MonthlyViewProps {
  selectedLocation: string
  products: Product[]
  locations: Location[]
  categories: Category[]
  inventory: Inventory[]
  user: User
}

interface DailyMovementData {
  date: string
  inQuantity: number
  outQuantity: number
  movements: InventoryMovement[]
  finalStock: number
}

interface ProductDailyData {
  product: Product & { currentStock?: number }
  dailyData: Record<string, DailyMovementData>
}

// 메모화된 출고량 입력 컴포넌트
interface OutboundInputProps {
  productName: string
  dateStr: string
  currentValue: number
  maxValue: number
  finalStock: number
  onChange: (productName: string, dateStr: string, value: string) => void
  onKeyDown: (e: React.KeyboardEvent, productName: string, dateStr: string) => void
}

const OutboundInput = memo(({ productName, dateStr, currentValue, maxValue, finalStock, onChange, onKeyDown }: OutboundInputProps) => {
  const displayValue = currentValue === 0 ? '' : currentValue.toString()
  const inputId = `input-${productName}-${dateStr}`
  
  return (
    <div className="flex items-center justify-center h-full">
      <input
        id={inputId}
        type="number"
        min="0"
        max={maxValue}
        value={displayValue}
        onChange={(e) => onChange(productName, dateStr, e.target.value)}
        onKeyDown={(e) => onKeyDown(e, productName, dateStr)}
        onBlur={(e) => {
          // 포커스를 잃을 때 빈 값을 0으로 설정
          if (e.target.value === '') {
            onChange(productName, dateStr, '0')
          }
        }}
        className="w-12 px-1 py-1 text-sm text-center border border-gray-300 rounded focus:outline-none focus:ring-1 focus:ring-primary-500 focus:border-primary-500"
        placeholder="0"
      />
    </div>
  )
}, (prevProps, nextProps) => {
  // 커스텀 props 비교 함수로 불필요한 재렌더링 방지
  return (
    prevProps.productName === nextProps.productName &&
    prevProps.dateStr === nextProps.dateStr &&
    prevProps.currentValue === nextProps.currentValue &&
    prevProps.maxValue === nextProps.maxValue &&
    prevProps.finalStock === nextProps.finalStock &&
    prevProps.onChange === nextProps.onChange &&
    prevProps.onKeyDown === nextProps.onKeyDown
  )
})

export default function MonthlyView({ selectedLocation, products, locations, categories, inventory, user }: MonthlyViewProps) {
  const [currentDate, setCurrentDate] = useState(new Date())
  const [productDailyData, setProductDailyData] = useState<ProductDailyData[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [monthDates, setMonthDates] = useState<string[]>([])
  const [viewMode, setViewMode] = useState<'single' | 'category-separated'>('single')
  const [sortBy, setSortBy] = useState<'name' | 'stock' | 'category'>('category')
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc')
  const [categorySortStates, setCategorySortStates] = useState<Record<string, {
    sortBy: 'name' | 'stock'
    sortOrder: 'asc' | 'desc'
  }>>({})
  const [showDatePicker, setShowDatePicker] = useState(false)
  const [isEditMode, setIsEditMode] = useState(false)
  const [editedValues, setEditedValues] = useState<Record<string, Record<string, number>>>({})
  const [notification, setNotification] = useState<{
    show: boolean
    type: 'success' | 'error'
    message: string
  }>({ show: false, type: 'success', message: '' })
  const singleTableRef = useRef<HTMLDivElement>(null)
  const categoryTablesRef = useRef<Record<string, HTMLDivElement>>({})

  // 알림 표시 함수
  const showNotification = (type: 'success' | 'error', message: string) => {
    setNotification({ show: true, type, message })
  }

  // 현재 날짜로 스크롤 함수
  const scrollToCurrentDate = () => {
    const today = new Date()
    const todayStr = today.toISOString().split('T')[0]
    
    // 현재 월의 데이터에 오늘 날짜가 있는지 확인
    const todayIndex = monthDates.findIndex(date => date === todayStr)
    
    if (todayIndex !== -1) {
      // 통합 테이블 스크롤
      const scrollContainer = singleTableRef.current
      if (scrollContainer) {
        // 오늘 날짜 열까지 스크롤 (고정된 카테고리, 제품명, 현재고 컬럼 너비 + 날짜 컬럼들)
        const scrollPosition = 480 + (todayIndex * 80) // 카테고리(120px) + 제품명(240px) + 현재고(120px) = 480px + 날짜컬럼들(80px each)
        scrollContainer.scrollLeft = scrollPosition
      }
      
      // 카테고리별 테이블들도 모두 스크롤
      Object.values(categoryTablesRef.current).forEach((container, index) => {
        if (container) {
          const scrollPosition = 360 + (todayIndex * 80) // 카테고리별 테이블: 제품명(240px) + 현재고(120px) = 360px + 날짜컬럼들(80px each)
          console.log(`카테고리 테이블 ${index} 스크롤 위치:`, scrollPosition)
          container.scrollLeft = scrollPosition
        }
      })
    }
  }

  useEffect(() => {
    loadMonthlyData()
  }, [currentDate, selectedLocation])

  // 데이터 로딩 완료 후 현재 날짜로 스크롤
  useEffect(() => {
    if (!isLoading && monthDates.length > 0) {
      // 약간의 지연을 주고 스크롤 (DOM 렌더링 완료 후)
      setTimeout(scrollToCurrentDate, 100)
    }
  }, [isLoading, monthDates])

  // viewMode 변경 시에도 스크롤 적용
  useEffect(() => {
    if (!isLoading && monthDates.length > 0) {
      // DOM 업데이트 후 스크롤
      setTimeout(scrollToCurrentDate, 200)
    }
  }, [viewMode])

  // 최신 재고 데이터를 가져와서 현재고 업데이트하는 함수
  const refreshInventoryData = async () => {
    try {
      const inventoryParams = new URLSearchParams()
      if (selectedLocation !== 'all') {
        inventoryParams.append('location_id', selectedLocation)
      }
      
      const inventoryResponse = await fetch(`/api/inventory?${inventoryParams}`)
      if (!inventoryResponse.ok) {
        throw new Error('Failed to load inventory data')
      }
      
      const inventoryData = await inventoryResponse.json()
      console.log('API 응답 전체:', inventoryData)
      
      // API 응답 구조: { success: true, data: { inventory: [...] } }
      const currentInventory = inventoryData.data?.inventory || []
      console.log('추출된 inventory:', currentInventory)
      
      if (!Array.isArray(currentInventory)) {
        console.error('Inventory data is not an array:', currentInventory)
        return
      }
      
      // 기존 productDailyData의 현재고만 업데이트
      setProductDailyData(prevData => 
        prevData.map(productData => {
          let updatedStock = 0
          if (selectedLocation === 'all') {
            const productInventory = currentInventory.filter(item => item.product_id === productData.product.name)
            updatedStock = productInventory.reduce((sum, item) => sum + item.current_stock, 0)
          } else {
            const productInventory = currentInventory.filter(item => 
              item.product_id === productData.product.name && item.location_id === selectedLocation
            )
            updatedStock = productInventory.reduce((sum, item) => sum + item.current_stock, 0)
          }
          
          console.log(`제품 ${productData.product.name} 현재고 업데이트: ${productData.product.currentStock} → ${updatedStock}`)
          
          return {
            ...productData,
            product: {
              ...productData.product,
              currentStock: updatedStock
            }
          }
        })
      )
    } catch (error) {
      console.error('Error refreshing inventory data:', error)
    }
  }

  const loadMonthlyData = async () => {
    try {
      setIsLoading(true)
      
      const year = currentDate.getFullYear()
      const month = currentDate.getMonth()
      
      // 전월 마지막 날부터 현재 월 마지막 날까지
      const prevMonthLastDay = new Date(year, month, 0)
      const currentMonthLastDay = new Date(year, month + 1, 0)
      
      const startDate = prevMonthLastDay
      const endDate = currentMonthLastDay
      
      // 로컬 타임존으로 날짜 문자열 생성
      const formatLocalDate = (date: Date) => {
        const year = date.getFullYear()
        const month = String(date.getMonth() + 1).padStart(2, '0')
        const day = String(date.getDate()).padStart(2, '0')
        return `${year}-${month}-${day}`
      }
      
      const startDateStr = formatLocalDate(startDate)
      const endDateStr = formatLocalDate(endDate)

      // 전월 마지막 날부터 현재 월 마지막 날까지의 모든 날짜 생성
      const dates: string[] = []
      for (let d = new Date(startDate); d <= endDate; d.setDate(d.getDate() + 1)) {
        dates.push(formatLocalDate(d))
      }
      setMonthDates(dates)

      // API를 통해 월간 데이터 가져오기
      const params = new URLSearchParams({
        start_date: startDateStr,
        end_date: endDateStr
      })
      
      if (selectedLocation !== 'all') {
        params.append('location_id', selectedLocation)
      }
      
      const response = await fetch(`/api/movements?${params}`)
      if (!response.ok) {
        throw new Error('Failed to load monthly data')
      }
      
      const { movements } = await response.json()

      // 최신 재고 데이터도 가져오기
      const inventoryParams = new URLSearchParams()
      if (selectedLocation !== 'all') {
        inventoryParams.append('location_id', selectedLocation)
      }
      
      const inventoryResponse = await fetch(`/api/inventory?${inventoryParams}`)
      if (!inventoryResponse.ok) {
        throw new Error('Failed to load inventory data')
      }
      
      const inventoryData = await inventoryResponse.json()
      const currentInventory = inventoryData.data?.inventory || []

      // 디버그: inventory 구조 확인
      console.log('최신 Inventory 데이터:', currentInventory)
      console.log('선택된 위치:', selectedLocation)
      console.log('제품 목록:', products)

      // 제품별로 일별 데이터 구성
      const productDataMap: Record<string, ProductDailyData> = {}
      
      // 선택된 위치에 재고가 있는 제품만 필터링
      let filteredProducts = products
      if (selectedLocation !== 'all' && currentInventory && Array.isArray(currentInventory)) {
        console.log('첫 번째 inventory 아이템:', currentInventory[0])
        const productsInLocation = new Set(
          currentInventory
            .filter(item => item.location_id === selectedLocation)
            .map(item => item.product_id)
        )
        console.log('해당 위치의 제품들:', Array.from(productsInLocation))
        filteredProducts = products.filter(product => productsInLocation.has(product.name))
        console.log('필터링된 제품들:', filteredProducts.map(p => p.name))
      }
      
      // 필터링된 제품에 대해 초기화
      filteredProducts.forEach(product => {
        const dailyData: Record<string, DailyMovementData> = {}
        
        // 제품의 현재 재고 계산 (선택된 위치 또는 전체) - 최신 데이터 사용
        let currentStock = 0
        if (currentInventory && Array.isArray(currentInventory)) {
          if (selectedLocation === 'all') {
            const productInventory = currentInventory.filter(item => item.product_id === product.name)
            currentStock = productInventory.reduce((sum, item) => sum + item.current_stock, 0)
          } else {
            const productInventory = currentInventory.filter(item => item.product_id === product.name && item.location_id === selectedLocation)
            currentStock = productInventory.reduce((sum, item) => sum + item.current_stock, 0)
          }
          
          console.log(`제품 ${product.name}, 위치 ${selectedLocation}, 최신 현재고: ${currentStock}`, {
            productInventory: currentInventory.filter(item => 
              selectedLocation === 'all' 
                ? item.product_id === product.name 
                : item.product_id === product.name && item.location_id === selectedLocation
            )
          })
        }
        
        dates.forEach(date => {
          dailyData[date] = {
            date,
            inQuantity: 0,
            outQuantity: 0,
            movements: [],
            finalStock: currentStock // 초기값으로 현재 재고 설정, 나중에 역산으로 계산
          }
        })
        
        productDataMap[product.name] = {
          product: {
            ...product,
            currentStock // 현재고 정보 추가
          },
          dailyData
        }
      })

      // 실제 이동 데이터 매핑
      movements?.forEach((movement: InventoryMovement) => {
        const productName = movement.product_id
        const dateStr = movement.movement_date
        
        if (productDataMap[productName] && productDataMap[productName].dailyData[dateStr]) {
          const dayData = productDataMap[productName].dailyData[dateStr]
          dayData.movements.push(movement)
          
          if (movement.movement_type === 'in') {
            dayData.inQuantity += movement.quantity
          } else if (movement.movement_type === 'out') {
            dayData.outQuantity += movement.quantity
          }
        }
      })

      // 일별 최종 재고 계산 (현재고에서 역산)
      Object.values(productDataMap).forEach(productData => {
        const sortedDates = dates.slice().reverse() // 최신 날짜부터 역순으로
        let runningStock = productData.product.currentStock
        
        // 최신 날짜부터 역순으로 계산
        sortedDates.forEach((date, index) => {
          const dayData = productData.dailyData[date]
          
          if (index === 0) {
            // 가장 최신 날짜는 현재고
            dayData.finalStock = runningStock || 0
          } else {
            // 이전 날짜의 최종 재고 = 다음 날 최종 재고 + 다음 날 출고량 - 다음 날 입고량
            // (역산: 어제 재고 = 오늘 재고 + 오늘 출고한 양 - 오늘 입고한 양)
            const nextDate = sortedDates[index - 1]
            const nextDayData = productData.dailyData[nextDate]
            dayData.finalStock = nextDayData.finalStock + nextDayData.outQuantity - nextDayData.inQuantity
          }
          
          runningStock = dayData.finalStock
        })
      })

      setProductDailyData(Object.values(productDataMap))
      
    } catch (error) {
      console.error('Error loading monthly data:', error)
    } finally {
      setIsLoading(false)
    }
  }

  const navigateMonth = (direction: 'prev' | 'next') => {
    const newDate = new Date(currentDate)
    if (direction === 'prev') {
      newDate.setMonth(newDate.getMonth() - 1)
    } else {
      newDate.setMonth(newDate.getMonth() + 1)
    }
    setCurrentDate(newDate)
  }

  const handleSort = (column: 'name' | 'stock' | 'category') => {
    if (sortBy === column) {
      setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc')
    } else {
      setSortBy(column)
      setSortOrder('asc')
    }
  }

  const handleCategorySort = (categoryName: string, column: 'name' | 'stock') => {
    const currentState = categorySortStates[categoryName] || { sortBy: 'name', sortOrder: 'asc' }
    
    if (currentState.sortBy === column) {
      setCategorySortStates(prev => ({
        ...prev,
        [categoryName]: {
          ...currentState,
          sortOrder: currentState.sortOrder === 'asc' ? 'desc' : 'asc'
        }
      }))
    } else {
      setCategorySortStates(prev => ({
        ...prev,
        [categoryName]: {
          sortBy: column,
          sortOrder: 'asc'
        }
      }))
    }
  }

  // sortedProductData를 useMemo로 메모이제이션하여 성능 최적화
  const sortedProductData = useMemo(() => {
    return [...productDailyData].sort((a, b) => {
      let compareValue = 0
      if (sortBy === 'name') {
        compareValue = a.product.name.localeCompare(b.product.name)
      } else if (sortBy === 'stock') {
        compareValue = (a.product.currentStock || 0) - (b.product.currentStock || 0)
      } else if (sortBy === 'category') {
        // 카테고리 순서 고정: 정제품, 샘플, 사셰, 테스터
        const categoryOrder = ['정제품', '샘플', '사셰', '테스터']
        const aCat = a.product.category?.name || '알 수 없음'
        const bCat = b.product.category?.name || '알 수 없음'
        
        const aIndex = categoryOrder.indexOf(aCat)
        const bIndex = categoryOrder.indexOf(bCat)
        
        // 알려진 카테고리면 순서대로, 모르는 카테고리면 맨 뒤로
        if (aIndex !== -1 && bIndex !== -1) {
          compareValue = aIndex - bIndex
        } else if (aIndex !== -1) {
          compareValue = -1
        } else if (bIndex !== -1) {
          compareValue = 1
        } else {
          compareValue = aCat.localeCompare(bCat)
        }
      }
      return sortOrder === 'desc' ? -compareValue : compareValue
    })
  }, [productDailyData, sortBy, sortOrder])

  const handleDateSelect = (year: number, month: number) => {
    const newDate = new Date(year, month - 1, 1)
    setCurrentDate(newDate)
    setShowDatePicker(false)
  }

  // 일괄수정 모드 토글
  const toggleEditMode = () => {
    if (isEditMode) {
      // 취소 시 편집된 값 초기화
      setEditedValues({})
    } else {
      // 편집 모드 시작 시 현재 출고량을 기본값으로 설정
      const initialValues: Record<string, Record<string, number>> = {}
      productDailyData.forEach(productData => {
        const productKey = productData.product.name
        initialValues[productKey] = {}
        monthDates.forEach(dateStr => {
          const dayData = productData.dailyData[dateStr]
          initialValues[productKey][dateStr] = dayData.outQuantity || 0 // 현재 출고량을 초기값으로
        })
      })
      setEditedValues(initialValues)
    }
    setIsEditMode(!isEditMode)
  }

  // 제품의 현재고를 계산하는 함수 (편집된 값 반영)
  const getAdjustedCurrentStock = useCallback((productData: ProductDailyData) => {
    if (!isEditMode || !editedValues || Object.keys(editedValues).length === 0) {
      return productData.product.currentStock || 0
    }

    const productName = productData.product.name
    const editedProductValues = editedValues[productName]
    
    // 편집된 값이 없으면 원래 현재고 반환
    if (!editedProductValues) {
      return productData.product.currentStock || 0
    }
    
    // 원래 출고량 총합
    const originalTotal = monthDates.reduce((sum, date) => {
      return sum + (productData.dailyData[date]?.outQuantity || 0)
    }, 0)
    
    // 편집된 출고량 총합
    const editedTotal = Object.entries(editedProductValues).reduce((sum, [, qty]) => {
      return sum + (qty || 0)
    }, 0)
    
    // 차이량만큼 현재고에서 차감
    const stockDifference = editedTotal - originalTotal
    return Math.max(0, (productData.product.currentStock || 0) - stockDifference)
  }, [isEditMode, editedValues, monthDates])

  // 출고량 입력 핸들러 - 최적화된 업데이트
  const handleOutboundQuantityChange = useCallback((productName: string, dateStr: string, value: string) => {
    const numValue = value === '' ? 0 : (parseInt(value) || 0)
    
    setEditedValues(prev => {
      const currentValue = prev[productName]?.[dateStr] || 0
      if (currentValue === numValue) {
        return prev
      }
      
      return {
        ...prev,
        [productName]: {
          ...prev[productName],
          [dateStr]: numValue
        }
      }
    })
  }, [])

  // Tab 키로 같은 컬럼의 다음 행으로 이동하는 핸들러 - sortedProductData를 의존성에 추가
  const handleKeyDown = useCallback((e: React.KeyboardEvent, productName: string, dateStr: string) => {
    if (e.key === 'Tab') {
      e.preventDefault()
      
      const currentProductIndex = sortedProductData.findIndex(p => p.product.name === productName)
      
      if (currentProductIndex !== -1) {
        let nextProductIndex = currentProductIndex + 1
        
        // 다음 제품이 없으면 첫 번째 제품으로 순환
        if (nextProductIndex >= sortedProductData.length) {
          nextProductIndex = 0
        }
        
        const nextProductName = sortedProductData[nextProductIndex].product.name
        const nextInputId = `input-${nextProductName}-${dateStr}`
        
        // 다음 입력 필드로 포커스 이동
        setTimeout(() => {
          const nextInput = document.getElementById(nextInputId) as HTMLInputElement
          if (nextInput) {
            nextInput.focus()
            nextInput.select()
          }
        }, 0)
      }
    }
  }, [sortedProductData])

  // 일괄수정 저장
  const handleBulkSave = async () => {
    try {
      // 로딩 상태 설정
      setIsLoading(true)
      
      const updates = []

      for (const [productName, dateValues] of Object.entries(editedValues)) {
        for (const [dateStr, newOutboundQty] of Object.entries(dateValues)) {
          // 기존 출고량과 비교
          const productData = productDailyData.find(p => p.product.name === productName)
          const originalOutboundQty = productData?.dailyData[dateStr]?.outQuantity || 0
          
          // 변경이 있는 경우에만 업데이트
          if (newOutboundQty !== originalOutboundQty) {
            // 'all' 위치인 경우 처리하지 않음 (특정 위치에서만 출고 가능)
            if (selectedLocation === 'all') {
              console.warn('Cannot process outbound for "all" locations')
              continue
            }
            
            updates.push({
              product_name: productName,
              date: dateStr,
              outbound_quantity: newOutboundQty,
              original_outbound_quantity: originalOutboundQty,
              location_id: selectedLocation
            })
          }
        }
      }

      if (updates.length > 0) {
        console.log('Sending bulk outbound updates:', updates)
        const response = await fetch('/api/inventory/bulk-outbound', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ updates, username: user.username })
        })

        if (!response.ok) {
          const errorData = await response.json().catch(() => ({}))
          console.error('API Error Response:', errorData)
          throw new Error(errorData.error || '출고량 저장에 실패했습니다.')
        }

        // 성공 시 편집 모드 먼저 해제
        setIsEditMode(false)
        setEditedValues({})
        
        // 전체 데이터 다시 로드 (새 출고 기록 반영)
        await loadMonthlyData()
        
        showNotification('success', '출고량이 성공적으로 저장되었습니다.')
      } else {
        // 변경된 출고량이 없는 경우
        setIsEditMode(false)
        setEditedValues({})
        showNotification('error', '저장할 출고량이 없습니다.')
      }
    } catch (error) {
      console.error('Bulk save error:', error)
      showNotification('error', error instanceof Error ? error.message : '저장 중 오류가 발생했습니다.')
    } finally {
      // 로딩 상태 해제
      setIsLoading(false)
    }
  }

  // formatDateHeader를 메모이제이션하여 성능 최적화
  const formatDateHeader = useCallback((dateStr: string) => {
    const date = new Date(dateStr)
    const currentMonth = currentDate.getMonth()
    const dateMonth = date.getMonth()
    const isPrevMonth = dateMonth !== currentMonth
    
    return {
      day: date.getDate(),
      weekday: ['일', '월', '화', '수', '목', '금', '토'][date.getDay()],
      isWeekend: date.getDay() === 0 || date.getDay() === 6,
      isPrevMonth
    }
  }, [currentDate])

  // 오늘 날짜를 한 번만 계산하여 성능 최적화
  const todayString = useMemo(() => {
    const now = new Date()
    const year = now.getFullYear()
    const month = String(now.getMonth() + 1).padStart(2, '0')
    const day = String(now.getDate()).padStart(2, '0')
    return `${year}-${month}-${day}`
  }, [])

  // getDayCellContent를 메모이제이션 제거하여 성능 최적화 (의존성 배열이 자주 변경됨)
  const getDayCellContent = (productData: ProductDailyData, dateStr: string) => {
    const dayData = productData.dailyData[dateStr]
    const isFuture = dateStr > todayString

    // 편집 모드일 때는 출고량 입력 필드 표시
    if (isEditMode && !isFuture) {
      const currentValue = editedValues[productData.product.name]?.[dateStr] || 0
      
      return (
        <OutboundInput
          productName={productData.product.name}
          dateStr={dateStr}
          currentValue={currentValue}
          maxValue={dayData.finalStock || 0}
          finalStock={dayData.finalStock}
          onChange={handleOutboundQuantityChange}
          onKeyDown={handleKeyDown}
        />
      )
    }
    
    // 일반 모드: 출고량만 표시 (0이면 빈칸)
    return (
      <div className="flex items-center justify-center h-full">
        {dayData.outQuantity > 0 && (
          <span className="text-sm font-medium text-gray-900">
            {dayData.outQuantity}
          </span>
        )}
      </div>
    )
  }

  const getMonthSummary = () => {
    let totalIn = 0
    let totalOut = 0
    const activeDays = new Set<string>()

    productDailyData.forEach(productData => {
      Object.values(productData.dailyData).forEach(dayData => {
        totalIn += dayData.inQuantity
        totalOut += dayData.outQuantity
        if (dayData.inQuantity > 0 || dayData.outQuantity > 0) {
          activeDays.add(dayData.date)
        }
      })
    })

    return { totalIn, totalOut, activeDays: activeDays.size }
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="text-primary-600">데이터 로딩 중...</div>
      </div>
    )
  }

  const summary = getMonthSummary()

  // 카테고리 정렬 순서 정의
  const categoryOrder = ['정제품', '샘플', '사셰', '테스터']
  
  // 카테고리별로 분리된 데이터
  const productDataByCategory = viewMode === 'category-separated' 
    ? categoryOrder.reduce((acc, categoryName) => {
        const category = categories.find(cat => cat.name === categoryName)
        if (!category) return acc
        
        // 각 카테고리별로 독립적인 정렬 적용
        const categoryProducts = productDailyData.filter(productData => 
          productData.product.category?.name === categoryName
        )
        
        // 해당 카테고리의 정렬 상태 가져오기
        const categorySort = categorySortStates[categoryName] || { sortBy: 'name', sortOrder: 'asc' }
        
        // 카테고리별 정렬 적용
        const sortedCategoryProducts = [...categoryProducts].sort((a, b) => {
          let compareValue = 0
          if (categorySort.sortBy === 'name') {
            compareValue = a.product.name.localeCompare(b.product.name)
          } else if (categorySort.sortBy === 'stock') {
            compareValue = (a.product.currentStock || 0) - (b.product.currentStock || 0)
          }
          return categorySort.sortOrder === 'desc' ? -compareValue : compareValue
        })
        
        if (sortedCategoryProducts.length > 0) {
          acc[categoryName] = {
            category,
            products: sortedCategoryProducts
          }
        }
        return acc
      }, {} as Record<string, { 
        category: Category; 
        products: ProductDailyData[]
      }>)
    : null

  return (
    <div className="space-y-6">
      {/* 월 선택 헤더 */}
      <div className="bg-white p-6 rounded-lg border">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            {/* 통합/카테고리별 보기 토글 - 왼쪽으로 이동 */}
            <div className="flex items-center gap-1 bg-gray-100 rounded-md p-1">
              <button
                onClick={() => setViewMode('single')}
                className={`flex items-center gap-2 px-3 py-2 rounded text-sm font-medium ${
                  viewMode === 'single' 
                    ? 'bg-white text-primary-600 shadow'
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                <Layout className="w-4 h-4" />
                통합보기
              </button>
              <button
                onClick={() => setViewMode('category-separated')}
                className={`flex items-center gap-2 px-3 py-2 rounded text-sm font-medium ${
                  viewMode === 'category-separated' 
                    ? 'bg-white text-primary-600 shadow' 
                    : 'text-gray-600 hover:text-gray-800'
                }`}
              >
                <Grid3X3 className="w-4 h-4" />
                카테고리별
              </button>
            </div>
            
            {/* 월 네비게이션 */}
            <div className="flex items-center gap-2">
              <button
                onClick={() => navigateMonth('prev')}
                className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-md"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              
              <button
                onClick={() => setShowDatePicker(true)}
                className="flex items-center gap-2 px-4 py-2 text-gray-700 hover:text-gray-900 hover:bg-gray-100 rounded-md font-medium"
              >
                <Calendar className="w-4 h-4" />
                {currentDate.getFullYear()}년 {currentDate.getMonth() + 1}월
              </button>
              
              <button
                onClick={() => navigateMonth('next')}
                className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-md"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {/* 현재 날짜로 스크롤 버튼 */}
            <button
              onClick={scrollToCurrentDate}
              className="px-3 py-2 text-sm text-gray-600 hover:text-gray-900 hover:bg-gray-100 rounded-md"
            >
              오늘로 이동
            </button>
            
            {/* 일괄수정 버튼 - 특정 위치가 선택된 경우에만 표시 */}
            {selectedLocation !== 'all' && (
              <div className="flex items-center gap-2">
                <button
                  onClick={toggleEditMode}
                  disabled={isLoading}
                  className={`px-4 py-2 text-sm font-medium rounded-md ${
                    isEditMode
                      ? 'bg-gray-500 text-white hover:bg-gray-600'
                      : 'bg-primary-500 text-white hover:bg-primary-600'
                  } ${isLoading ? 'opacity-50 cursor-not-allowed' : ''}`}
                >
                  {isEditMode ? '취소' : '일괄수정'}
                </button>
                
                {isEditMode && (
                  <button
                    onClick={handleBulkSave}
                    disabled={isLoading}
                    className={`px-4 py-2 text-sm font-medium bg-green-600 text-white hover:bg-green-700 rounded-md ${
                      isLoading ? 'opacity-50 cursor-not-allowed' : ''
                    }`}
                  >
                    {isLoading ? '저장 중...' : '저장'}
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 월간 요약 */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white p-6 rounded-lg border">
          <div className="text-sm font-medium text-gray-500 mb-1">월 총 입고</div>
          <div className="text-2xl font-bold text-green-600">
            +{summary.totalIn.toLocaleString()}
          </div>
        </div>
        <div className="bg-white p-6 rounded-lg border">
          <div className="text-sm font-medium text-gray-500 mb-1">월 총 출고</div>
          <div className="text-2xl font-bold text-red-600">
            -{summary.totalOut.toLocaleString()}
          </div>
        </div>
        <div className="bg-white p-6 rounded-lg border">
          <div className="text-sm font-medium text-gray-500 mb-1">활동 일수</div>
          <div className="text-2xl font-bold text-gray-900">
            {summary.activeDays}일
          </div>
        </div>
      </div>

      {/* 제품별 일별 입출고 테이블 */}
      {viewMode === 'single' ? (
        // 통합 테이블 모드
        <div className="bg-white rounded-lg border overflow-hidden">
          <div className="px-6 py-4 border-b bg-gray-50">
            <h4 className="text-lg font-semibold text-gray-900">제품별 일일 입출고 현황</h4>
            <p className="text-sm text-gray-500 mt-1">가로로 스크롤하여 전체 월간 데이터를 확인하세요</p>
          </div>
          
          <div className="overflow-x-auto border border-gray-300" ref={singleTableRef}>
            <table className="min-w-full divide-y divide-gray-300" style={{ minWidth: `${504 + monthDates.length * 80}px` }}>
              <thead className="bg-gray-50 sticky top-0">
                <tr>
                  <th 
                    className="sticky left-0 z-20 bg-gray-50 border-r border-gray-300 px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider cursor-pointer hover:bg-gray-100"
                    style={{ width: '120px', minWidth: '120px', maxWidth: '120px' }}
                    onClick={() => handleSort('category')}
                  >
                    <div className="flex items-center gap-1">
                      카테고리
                      {sortBy === 'category' && (
                        sortOrder === 'asc' ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />
                      )}
                    </div>
                  </th>
                  <th 
                    className="sticky z-20 bg-gray-50 border-r border-gray-300 px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider cursor-pointer hover:bg-gray-100"
                    style={{ left: '120px', width: '240px', minWidth: '240px', maxWidth: '240px' }}
                    onClick={() => handleSort('name')}
                  >
                    <div className="flex items-center gap-1">
                      제품명
                      {sortBy === 'name' && (
                        sortOrder === 'asc' ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />
                      )}
                    </div>
                  </th>
                  <th 
                    className="sticky z-20 bg-gray-50 border-r border-gray-300 px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider cursor-pointer hover:bg-gray-100"
                    style={{ left: '360px', width: '120px', minWidth: '120px', maxWidth: '120px' }}
                    onClick={() => handleSort('stock')}
                  >
                    <div className="flex items-center gap-1">
                      현재고
                      {sortBy === 'stock' && (
                        sortOrder === 'asc' ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />
                      )}
                    </div>
                  </th>
                  {monthDates.map(dateStr => {
                    const dateInfo = formatDateHeader(dateStr)
                    return (
                      <th 
                        key={dateStr} 
                        className={`px-2 py-3 text-center text-xs font-medium uppercase tracking-wider min-w-20 border-r border-gray-200 ${
                          dateInfo.isPrevMonth 
                            ? 'bg-gray-100 text-gray-400'
                            : dateInfo.isWeekend 
                            ? 'bg-red-50 text-red-600' 
                            : 'text-gray-500'
                        }`}
                      >
                        <div className="flex flex-col">
                          <span className={`font-bold ${dateInfo.isPrevMonth ? 'text-gray-400' : ''}`}>
                            {dateInfo.day}
                          </span>
                          <span className="text-xs">{dateInfo.weekday}</span>
                          {dateInfo.isPrevMonth && (
                            <span className="text-xs text-gray-400">전월</span>
                          )}
                        </div>
                      </th>
                    )
                  })}
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-300">
                {sortedProductData.map((productData, index) => (
                  <tr key={productData.product.name} className={index % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                    <td 
                      className="sticky left-0 z-10 bg-inherit border-r border-gray-300 px-4 py-3"
                      style={{ width: '120px', minWidth: '120px', maxWidth: '120px' }}
                    >
                      <div className="text-sm font-medium text-gray-700">
                        {productData.product.category?.name || '미분류'}
                      </div>
                    </td>
                    <td 
                      className="sticky z-10 bg-inherit border-r border-gray-300 px-4 py-3"
                      style={{ left: '120px', width: '240px', minWidth: '240px', maxWidth: '240px' }}
                    >
                      <div className="text-sm font-medium text-gray-900">
                        {productData.product.name}
                      </div>
                    </td>
                    <td 
                      className="sticky z-10 bg-inherit border-r border-gray-300 px-4 py-3"
                      style={{ left: '360px', width: '120px', minWidth: '120px', maxWidth: '120px' }}
                    >
                      <div className={`text-sm font-semibold ${isEditMode ? 'text-green-600' : 'text-blue-600'}`}>
                        {getAdjustedCurrentStock(productData).toLocaleString()}
                      </div>
                    </td>
                    {monthDates.map(dateStr => {
                      const dateInfo = formatDateHeader(dateStr)
                      const cellContent = getDayCellContent(productData, dateStr)
                      
                      return (
                        <td 
                          key={dateStr} 
                          className={`px-2 py-3 text-center min-w-20 border-r border-gray-200 ${
                            dateInfo.isPrevMonth 
                              ? 'bg-gray-100' 
                              : dateInfo.isWeekend 
                              ? 'bg-red-50' 
                              : ''
                          }`}
                        >
                          {cellContent}
                        </td>
                      )
                    })}
                  </tr>
                ))}
                {productDailyData.length === 0 && (
                  <tr>
                    <td colSpan={monthDates.length + 1} className="px-4 py-12 text-center text-gray-500">
                      해당 월의 제품 데이터가 없습니다.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        // 카테고리별 분리 테이블 모드
        <div className="space-y-6">
          {productDataByCategory && Object.keys(productDataByCategory).length === 0 ? (
            <div className="text-center py-12 bg-white rounded-lg border border-gray-200">
              <Package className="mx-auto h-12 w-12 text-gray-400" />
              <h3 className="mt-4 text-lg font-medium text-gray-900">데이터가 없습니다</h3>
              <p className="mt-2 text-sm text-gray-500">
                해당 월에 입출고 데이터가 없습니다.
              </p>
            </div>
          ) : (
            productDataByCategory && Object.entries(productDataByCategory).map(([categoryName, categoryData]) => (
              <div key={categoryName} className="bg-white rounded-lg border overflow-hidden">
                <div className="px-6 py-4 border-b bg-gray-50">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
                        <Package className="w-5 h-5" />
                        {categoryData.category.name} 
                        <span className="text-sm font-normal text-gray-600">
                          ({categoryData.products.length}개 제품)
                        </span>
                      </h4>
                      <p className="text-sm text-gray-500 mt-1">가로로 스크롤하여 전체 월간 데이터를 확인하세요</p>
                    </div>
                    
                    {/* 카테고리별 일괄수정 상태 표시 */}
                    {selectedLocation !== 'all' && isEditMode && (
                      <div className="text-sm text-green-600 font-medium">
                        일괄수정 모드
                      </div>
                    )}
                  </div>
                </div>
                
                <div 
                  className="overflow-x-auto"
                  ref={(el) => {
                    if (el) {
                      categoryTablesRef.current[categoryName] = el
                    }
                  }}
                >
                  <table className="min-w-full divide-y divide-gray-200" style={{ minWidth: `${384 + monthDates.length * 80}px` }}>
                    <thead className="bg-gray-50 sticky top-0">
                      <tr>
                        <th 
                          className="sticky left-0 z-20 bg-gray-50 border-r border-gray-300 px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider cursor-pointer hover:bg-gray-100"
                          style={{ width: '240px', minWidth: '240px', maxWidth: '240px' }}
                          onClick={() => handleCategorySort(categoryName, 'name')}
                        >
                          <div className="flex items-center gap-1">
                            제품명
                            {(categorySortStates[categoryName]?.sortBy === 'name' || !categorySortStates[categoryName]) && (
                              (categorySortStates[categoryName]?.sortOrder || 'asc') === 'asc' ? 
                              <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />
                            )}
                          </div>
                        </th>
                        <th 
                          className="sticky z-20 bg-gray-50 border-r border-gray-300 px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider cursor-pointer hover:bg-gray-100"
                          style={{ left: '240px', width: '120px', minWidth: '120px', maxWidth: '120px' }}
                          onClick={() => handleCategorySort(categoryName, 'stock')}
                        >
                          <div className="flex items-center gap-1">
                            현재고
                            {categorySortStates[categoryName]?.sortBy === 'stock' && (
                              categorySortStates[categoryName].sortOrder === 'asc' ? 
                              <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />
                            )}
                          </div>
                        </th>
                        {monthDates.map(dateStr => {
                          const dateInfo = formatDateHeader(dateStr)
                          return (
                            <th 
                              key={dateStr} 
                              className={`px-2 py-3 text-center text-xs font-medium uppercase tracking-wider min-w-20 ${
                                dateInfo.isPrevMonth 
                                  ? 'bg-gray-100 text-gray-400'
                                  : dateInfo.isWeekend 
                                  ? 'bg-red-50 text-red-600' 
                                  : 'text-gray-500'
                              }`}
                            >
                              <div className="flex flex-col">
                                <span className={`font-bold ${dateInfo.isPrevMonth ? 'text-gray-400' : ''}`}>
                                  {dateInfo.day}
                                </span>
                                <span className="text-xs">{dateInfo.weekday}</span>
                                {dateInfo.isPrevMonth && (
                                  <span className="text-xs text-gray-400">전월</span>
                                )}
                              </div>
                            </th>
                          )
                        })}
                      </tr>
                    </thead>
                    <tbody className="bg-white divide-y divide-gray-200">
                      {categoryData.products.map((productData, index) => (
                        <tr key={productData.product.name} className={index % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                          <td 
                            className="sticky left-0 z-10 bg-inherit border-r border-gray-300 px-4 py-3"
                            style={{ width: '240px', minWidth: '240px', maxWidth: '240px' }}
                          >
                            <div className="text-sm font-medium text-gray-900">
                              {productData.product.name}
                            </div>
                          </td>
                          <td 
                            className="sticky z-10 bg-inherit border-r border-gray-300 px-4 py-3"
                            style={{ left: '240px', width: '120px', minWidth: '120px', maxWidth: '120px' }}
                          >
                            <div className={`text-sm font-semibold ${isEditMode ? 'text-green-600' : 'text-blue-600'}`}>
                              {getAdjustedCurrentStock(productData).toLocaleString()}
                            </div>
                          </td>
                          {monthDates.map(dateStr => {
                            const dateInfo = formatDateHeader(dateStr)
                            const cellContent = getDayCellContent(productData, dateStr)
                            
                            return (
                              <td 
                                key={dateStr} 
                                className={`px-2 py-3 text-center min-w-20 ${
                                  dateInfo.isPrevMonth 
                                    ? 'bg-gray-100' 
                                    : dateInfo.isWeekend 
                                    ? 'bg-red-50' 
                                    : ''
                                }`}
                              >
                                {cellContent}
                              </td>
                            )
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* 월 선택 모달 */}
      {showDatePicker && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg shadow-xl max-w-sm w-full">
            <div className="p-6">
              <h3 className="text-lg font-semibold text-gray-900 mb-4">
                연월 선택
              </h3>
              
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">연도</label>
                  <select
                    value={currentDate.getFullYear()}
                    onChange={(e) => handleDateSelect(parseInt(e.target.value), currentDate.getMonth() + 1)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
                  >
                    {Array.from({ length: 10 }, (_, i) => {
                      const year = new Date().getFullYear() - 5 + i
                      return (
                        <option key={year} value={year}>
                          {year}년
                        </option>
                      )
                    })}
                  </select>
                </div>
                
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">월</label>
                  <div className="grid grid-cols-3 gap-2">
                    {Array.from({ length: 12 }, (_, i) => {
                      const month = i + 1
                      const isSelected = currentDate.getMonth() + 1 === month
                      return (
                        <button
                          key={month}
                          onClick={() => handleDateSelect(currentDate.getFullYear(), month)}
                          className={`px-3 py-2 text-sm font-medium rounded-md ${
                            isSelected
                              ? 'bg-primary-600 text-white'
                              : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                          }`}
                        >
                          {month}월
                        </button>
                      )
                    })}
                  </div>
                </div>
              </div>
              
              <div className="flex gap-3 mt-6">
                <button
                  onClick={() => setShowDatePicker(false)}
                  className="flex-1 px-4 py-2 text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-md font-medium"
                >
                  취소
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 알림 모달 */}
      {notification.show && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg shadow-xl max-w-md w-full">
            <div className={`flex items-center gap-3 p-6 ${
              notification.type === 'success' ? 'text-green-600' : 'text-red-600'
            }`}>
              <div className="flex-shrink-0">
                {notification.type === 'success' ? (
                  <CheckCircle className="w-8 h-8" />
                ) : (
                  <AlertCircle className="w-8 h-8" />
                )}
              </div>
              <div className="flex-1">
                <p className="text-base font-medium text-gray-900">
                  {notification.message}
                </p>
              </div>
            </div>
            <div className="px-6 pb-6">
              <div className="flex justify-end">
                <button
                  onClick={() => setNotification({ show: false, type: 'success', message: '' })}
                  className="px-4 py-2 bg-green-600 text-white text-sm font-medium rounded-md hover:bg-green-700 focus:outline-none focus:ring-2 focus:ring-green-500 focus:ring-offset-2"
                >
                  확인
                </button>
              </div>
            </div>
            <div className={`h-1 ${
              notification.type === 'success' ? 'bg-green-500' : 'bg-red-500'
            }`} />
          </div>
        </div>
      )}
    </div>
  )
}