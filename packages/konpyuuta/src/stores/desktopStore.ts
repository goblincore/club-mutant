import { create } from 'zustand'
import type { NotificationItem } from '../types'

type BootStatus = 'booting' | 'ready'

interface DesktopStoreState {
  bootStatus: BootStatus
  notifications: NotificationItem[]

  setBootStatus: (status: BootStatus) => void
  addNotification: (n: Omit<NotificationItem, 'id' | 'createdAt'>) => void
  dismissNotification: (id: string) => void
  clearNotifications: () => void
}

export const useDesktopStore = create<DesktopStoreState>((set) => ({
  bootStatus: 'booting',
  notifications: [],

  setBootStatus: (status) => set({ bootStatus: status }),

  addNotification: (n) => {
    const item: NotificationItem = { ...n, id: crypto.randomUUID(), createdAt: Date.now() }
    set((state) => ({ notifications: [...state.notifications, item] }))
  },

  dismissNotification: (id) => {
    set((state) => ({ notifications: state.notifications.filter((n) => n.id !== id) }))
  },

  clearNotifications: () => set({ notifications: [] }),
}))
