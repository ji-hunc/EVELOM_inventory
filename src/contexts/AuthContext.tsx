'use client'

import React, { createContext, useContext, useState, useEffect } from 'react'
import { User, AuthState } from '@/types'

interface AuthContextType extends AuthState {
  login: (username: string, password: string) => Promise<boolean>
  logout: () => Promise<void>
  updateUser: (updatedUser: User) => void
  alertEnabled: boolean
  toggleAlert: () => void
  refreshAuth: () => Promise<void>
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [alertEnabled, setAlertEnabled] = useState(true)

  useEffect(() => {
    checkAuth()
  }, [])

  const checkAuth = async () => {
    try {
      setIsLoading(true)
      console.log('[AuthContext] Starting auth check...')

      // First try to get current user info if token exists
      const meResponse = await fetch('/api/auth/me', {
        method: 'GET',
        credentials: 'include',
      })

      console.log('[AuthContext] /api/auth/me response:', meResponse.status)

      if (meResponse.ok) {
        const data = await meResponse.json()
        console.log('[AuthContext] User authenticated via /me:', data.user.username)
        setUser(data.user)

        // Load alert preference from localStorage (this is not sensitive data)
        const storedAlertEnabled = localStorage.getItem('evelom-alert-enabled')
        if (storedAlertEnabled !== null) {
          setAlertEnabled(storedAlertEnabled === 'true')
        }
      } else if (meResponse.status === 401) {
        console.log('[AuthContext] Token expired, trying refresh...')
        // Token might be expired, try to refresh
        const refreshResponse = await fetch('/api/auth/refresh', {
          method: 'POST',
          credentials: 'include',
        })

        console.log('[AuthContext] /api/auth/refresh response:', refreshResponse.status)

        if (refreshResponse.ok) {
          const refreshData = await refreshResponse.json()
          console.log('[AuthContext] User authenticated via refresh:', refreshData.user.username)
          setUser(refreshData.user)

          // Load alert preference from localStorage
          const storedAlertEnabled = localStorage.getItem('evelom-alert-enabled')
          if (storedAlertEnabled !== null) {
            setAlertEnabled(storedAlertEnabled === 'true')
          }
        } else {
          console.log('[AuthContext] Refresh failed, logging out')
          setUser(null)
        }
      } else {
        console.log('[AuthContext] Auth check failed:', meResponse.status)
        setUser(null)
      }
    } catch (error) {
      console.error('[AuthContext] Auth check error:', error)
      setUser(null)
    } finally {
      console.log('[AuthContext] Auth check completed')
      setIsLoading(false)
    }
  }

  const login = async (username: string, password: string): Promise<boolean> => {
    try {
      setIsLoading(true)

      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
        body: JSON.stringify({ username, password }),
      })

      if (response.ok) {
        const userData = await response.json()
        setUser(userData.user)
        return true
      } else {
        return false
      }
    } catch (error) {
      console.error('Login error:', error)
      return false
    } finally {
      setIsLoading(false)
    }
  }

  const logout = async () => {
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'include',
      })
    } catch (error) {
      console.error('Logout error:', error)
    } finally {
      setUser(null)
    }
  }

  const refreshAuth = async () => {
    await checkAuth()
  }

  const updateUser = (updatedUser: User) => {
    setUser(updatedUser)
  }

  const toggleAlert = () => {
    const newAlertEnabled = !alertEnabled
    setAlertEnabled(newAlertEnabled)
    localStorage.setItem('evelom-alert-enabled', newAlertEnabled.toString())
  }

  return (
    <AuthContext.Provider value={{ user, isLoading, login, logout, updateUser, alertEnabled, toggleAlert, refreshAuth }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}