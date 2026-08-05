export interface User {
  id: string;
  email: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  stars_balance: number;
  notify_sound_enabled: boolean;
  notify_toast_enabled: boolean;
  notify_desktop_enabled: boolean;
  notify_call_sound_enabled: boolean;
  username_changed_at: string | null;
  username_change_count: number;
  created_at: string;
}

export interface AuthResponse {
  user: User;
  message: string;
  access_token?: string;
  refresh_token?: string;
}

export interface ApiError {
  detail: string;
}
