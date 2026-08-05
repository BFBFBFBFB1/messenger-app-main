import type { StarTransaction } from "../types/stars";
import type { PremiumUsernameItem } from "../types/username";
import type { UserSettings } from "../types/settings";
import type { AuthResponse, User } from "../types/user";
import type {
  ConversationDetail,
  ConversationListItem,
  GifSearchResponse,
  Message,
  UploadResult,
} from "../types/chat";

const API_BASE = "";

class ApiClient {
  private refreshPromise: Promise<boolean> | null = null;

  /** Renew access cookie via refresh cookie. Shared so parallel 401s wait once. */
  async refreshSession(): Promise<boolean> {
    if (this.refreshPromise) return this.refreshPromise;
    this.refreshPromise = (async () => {
      try {
        const res = await fetch(`${API_BASE}/api/auth/refresh`, {
          method: "POST",
          credentials: "include",
        });
        return res.ok;
      } catch {
        return false;
      } finally {
        this.refreshPromise = null;
      }
    })();
    return this.refreshPromise;
  }

  private async request<T>(
    path: string,
    options: RequestInit = {},
    retried = false,
  ): Promise<T> {
    const response = await fetch(`${API_BASE}${path}`, {
      ...options,
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        ...options.headers,
      },
    });

    if (response.status === 401 && !retried && !path.includes("/auth/login") && !path.includes("/auth/register") && !path.includes("/auth/refresh")) {
      const refreshed = await this.refreshSession();
      if (refreshed) {
        return this.request<T>(path, options, true);
      }
    }

    if (!response.ok) {
      const body = await response.json().catch(() => ({ detail: "Request failed" }));
      const detail = body.detail;
      const message =
        typeof detail === "string"
          ? detail
          : Array.isArray(detail)
            ? detail.map((e: { msg?: string }) => e.msg).join(", ")
            : `HTTP ${response.status}`;
      throw new Error(message || `HTTP ${response.status}`);
    }

    if (response.status === 204) {
      return undefined as T;
    }

    const contentType = response.headers.get("content-type") || "";
    if (!contentType.includes("application/json")) {
      throw new Error(
        "Сервер вернул не JSON. Откройте сайт по адресу http://IP без порта :5173",
      );
    }

    return response.json();
  }

  register(data: {
    email: string;
    username: string;
    password: string;
    display_name: string;
  }) {
    return this.request<AuthResponse>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  login(data: { email: string; password: string }) {
    return this.request<AuthResponse>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  logout() {
    return this.request<{ message: string }>("/api/auth/logout", {
      method: "POST",
    });
  }

  me(signal?: AbortSignal) {
    return this.request<User>("/api/auth/me", { signal });
  }

  getSettings() {
    return this.request<UserSettings>("/api/users/me/settings");
  }

  updateSettings(data: Partial<UserSettings>) {
    return this.request<UserSettings>("/api/users/me/settings", {
      method: "PATCH",
      body: JSON.stringify(data),
    });
  }

  updateProfile(data: { display_name?: string; avatar_url?: string | null }) {
    return this.request<User>("/api/users/me", {
      method: "PATCH",
      body: JSON.stringify(data),
    });
  }

  checkUsername(username: string) {
    return this.request<{ available: boolean; reason?: string; message?: string }>(
      `/api/users/username/check?username=${encodeURIComponent(username)}`,
    );
  }

  getUsernameCooldown() {
    return this.request<{ can_change: boolean; next_change_at?: string }>(
      "/api/users/username/cooldown",
    );
  }

  changeUsername(username: string) {
    return this.request<User>("/api/users/me/username", {
      method: "PATCH",
      body: JSON.stringify({ username }),
    });
  }

  async uploadAvatar(file: File): Promise<User> {
    const form = new FormData();
    form.append("file", file);
    const response = await fetch(`${API_BASE}/api/users/me/avatar`, {
      method: "POST",
      credentials: "include",
      body: form,
    });
    if (!response.ok) {
      const body = await response.json().catch(() => ({ detail: "Upload failed" }));
      throw new Error(body.detail || `HTTP ${response.status}`);
    }
    return response.json();
  }

  editMessage(messageId: string, content: string) {
    return this.request<Message>(`/api/messages/${messageId}`, {
      method: "PATCH",
      body: JSON.stringify({ content }),
    });
  }

  deleteMessage(messageId: string) {
    return this.request<{ message_id: string; conversation_id: string }>(
      `/api/messages/${messageId}`,
      { method: "DELETE" },
    );
  }

  searchUsers(q: string) {
    return this.request<User[]>(`/api/users/search?q=${encodeURIComponent(q)}`);
  }

  getConversations(includeArchived = false) {
    const params = includeArchived ? "?include_archived=true" : "";
    return this.request<ConversationListItem[]>(`/api/conversations${params}`);
  }

  archiveConversation(conversationId: string) {
    return this.request<{ conversation_id: string; is_archived: boolean }>(
      `/api/conversations/${conversationId}/archive`,
      { method: "POST" },
    );
  }

  unarchiveConversation(conversationId: string) {
    return this.request<{ conversation_id: string; is_archived: boolean }>(
      `/api/conversations/${conversationId}/unarchive`,
      { method: "POST" },
    );
  }

  getPinnedMessages(conversationId: string) {
    return this.request<Message[]>(`/api/conversations/${conversationId}/pins`);
  }

  pinMessage(conversationId: string, messageId: string) {
    return this.request<Message>(`/api/conversations/${conversationId}/pins`, {
      method: "POST",
      body: JSON.stringify({ message_id: messageId }),
    });
  }

  unpinMessage(conversationId: string, messageId: string) {
    return this.request<{ message_id: string; conversation_id: string }>(
      `/api/conversations/${conversationId}/pins/${messageId}`,
      { method: "DELETE" },
    );
  }

  forwardMessage(messageId: string, conversationIds: string[]) {
    return this.request<Message[]>(`/api/messages/${messageId}/forward`, {
      method: "POST",
      body: JSON.stringify({ conversation_ids: conversationIds }),
    });
  }

  getConversation(id: string) {
    return this.request<ConversationDetail>(`/api/conversations/${id}`);
  }

  createDirectChat(userId: string) {
    return this.request<ConversationDetail>("/api/conversations/direct", {
      method: "POST",
      body: JSON.stringify({ user_id: userId }),
    });
  }

  createGroupChat(name: string, memberIds: string[]) {
    return this.request<ConversationDetail>("/api/conversations/group", {
      method: "POST",
      body: JSON.stringify({ name, member_ids: memberIds }),
    });
  }

  addMember(conversationId: string, userId: string) {
    return this.request<ConversationDetail>(
      `/api/conversations/${conversationId}/members`,
      {
        method: "POST",
        body: JSON.stringify({ user_id: userId }),
      },
    );
  }

  removeMember(conversationId: string, userId: string) {
    return this.request<ConversationDetail | { message: string }>(
      `/api/conversations/${conversationId}/members/${userId}`,
      { method: "DELETE" },
    );
  }

  getMessages(conversationId: string, beforeSeq?: number) {
    const params = beforeSeq ? `?before_seq=${beforeSeq}` : "";
    return this.request<Message[]>(`/api/conversations/${conversationId}/messages${params}`);
  }

  async uploadFile(file: File): Promise<UploadResult> {
    const form = new FormData();
    form.append("file", file);
    const response = await fetch(`${API_BASE}/api/upload`, {
      method: "POST",
      credentials: "include",
      body: form,
    });
    if (!response.ok) {
      const body = await response.json().catch(() => ({ detail: "Upload failed" }));
      throw new Error(body.detail || `HTTP ${response.status}`);
    }
    return response.json();
  }

  searchGifs(q: string) {
    return this.request<GifSearchResponse>(
      `/api/gifs/search?q=${encodeURIComponent(q)}`,
    );
  }

  getIceServers() {
    return this.request<
      { urls: string | string[]; username?: string; credential?: string }[]
    >("/api/calls/ice-servers");
  }

  getStarsBalance() {
    return this.request<{ balance: number }>("/api/stars/balance");
  }

  getStarTransactions(limit = 20) {
    return this.request<StarTransaction[]>(`/api/stars/transactions?limit=${limit}`);
  }

  grantStars(amount: number) {
    return this.request<{ balance: number }>("/api/stars/grant", {
      method: "POST",
      body: JSON.stringify({ amount }),
    });
  }

  checkoutStars(pack: string) {
    return this.request<{ checkout_url?: string; message?: string }>("/api/stars/checkout", {
      method: "POST",
      body: JSON.stringify({ pack }),
    });
  }

  getUsernameCatalog() {
    return this.request<PremiumUsernameItem[]>("/api/username/catalog");
  }

  purchaseUsername(catalogId: string) {
    return this.request<User>("/api/username/purchase", {
      method: "POST",
      body: JSON.stringify({ catalog_id: catalogId }),
    });
  }
}

export const api = new ApiClient();
