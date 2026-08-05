import { create } from "zustand";

export interface ToastItem {
  id: string;
  conversationId: string;
  senderName: string;
  avatarUrl: string | null;
  preview: string;
}

interface NotificationState {
  toasts: ToastItem[];
  onToastClick: ((conversationId: string) => void) | null;
  setOnToastClick: (fn: (conversationId: string) => void) => void;
  pushToast: (toast: ToastItem) => void;
  removeToast: (id: string) => void;
}

const DISMISS_MS = 4500;

export const useNotificationStore = create<NotificationState>((set, get) => ({
  toasts: [],
  onToastClick: null,

  setOnToastClick: (fn) => set({ onToastClick: fn }),

  pushToast: (toast) => {
    set((state) => ({
      toasts: [...state.toasts, toast].slice(-3),
    }));
    setTimeout(() => get().removeToast(toast.id), DISMISS_MS);
  },

  removeToast: (id) =>
    set((state) => ({
      toasts: state.toasts.filter((t) => t.id !== id),
    })),
}));
