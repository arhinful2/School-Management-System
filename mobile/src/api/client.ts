import * as SecureStore from 'expo-secure-store';

const ACCESS_TOKEN_KEY = 'sirbus_access_token';
const REFRESH_TOKEN_KEY = 'sirbus_refresh_token';
const API_BASE_KEY = 'sirbus_cloud_api_url';

export class MobileApiClient {
  private baseUrl: string;
  private accessToken: string | null = null;
  private refreshToken: string | null = null;

  constructor(defaultBaseUrl = 'https://api.sirbuscampus.com') {
    this.baseUrl = defaultBaseUrl;
  }

  async hydrate(): Promise<void> {
    const [savedUrl, at, rt] = await Promise.all([
      SecureStore.getItemAsync(API_BASE_KEY),
      SecureStore.getItemAsync(ACCESS_TOKEN_KEY),
      SecureStore.getItemAsync(REFRESH_TOKEN_KEY),
    ]);
    if (savedUrl) this.baseUrl = savedUrl;
    this.accessToken = at;
    this.refreshToken = rt;
  }

  async setBaseUrl(url: string): Promise<void> {
    this.baseUrl = url.replace(/\/+$/, '');
    await SecureStore.setItemAsync(API_BASE_KEY, this.baseUrl);
  }

  async login(payload: { role: 'admin' | 'staff' | 'student' | 'parent'; school_slug: string; identifier: string; password: string }) {
    const res = await fetch(`${this.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        'X-Device-Id': 'mobile-app',
      },
      body: JSON.stringify({ ...payload, device_id: 'mobile-app' }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Sign in failed.');
    this.accessToken = data.token;
    this.refreshToken = data.refresh_token || null;
    await Promise.all([
      SecureStore.setItemAsync(ACCESS_TOKEN_KEY, data.token),
      data.refresh_token ? SecureStore.setItemAsync(REFRESH_TOKEN_KEY, data.refresh_token) : Promise.resolve(),
    ]);
    return data;
  }

  async logout() {
    if (this.refreshToken) {
      await fetch(`${this.baseUrl}/api/auth/logout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        body: JSON.stringify({ refresh_token: this.refreshToken }),
      }).catch(() => {});
    }
    this.accessToken = null;
    this.refreshToken = null;
    await Promise.all([
      SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY),
      SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY),
    ]);
  }

  private async tryRotateToken(): Promise<boolean> {
    if (!this.refreshToken) return false;
    const res = await fetch(`${this.baseUrl}/api/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({ refresh_token: this.refreshToken, device_id: 'mobile-app' }),
    });
    if (!res.ok) {
      await this.logout();
      return false;
    }
    const data = await res.json();
    this.accessToken = data.token;
    this.refreshToken = data.refresh_token;
    await Promise.all([
      SecureStore.setItemAsync(ACCESS_TOKEN_KEY, data.token),
      SecureStore.setItemAsync(REFRESH_TOKEN_KEY, data.refresh_token),
    ]);
    return true;
  }

  async request<T>(path: string, init?: RequestInit): Promise<T> {
    const exec = () =>
      fetch(`${this.baseUrl}${path}`, {
        ...init,
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          ...(this.accessToken ? { Authorization: `Bearer ${this.accessToken}` } : {}),
          ...(init?.headers || {}),
        },
      });

    let res = await exec();
    if (res.status === 401 && (await this.tryRotateToken())) {
      res = await exec();
    }
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    return data as T;
  }

  getOverview = () => this.request<Record<string, any>>('/api/overview');
  getStudents = () => this.request<Array<Record<string, any>>>('/api/students');
  getInvoices = () => this.request<Array<Record<string, any>>>('/api/invoices');
  getGrades = () => this.request<Array<Record<string, any>>>('/api/grades');
  getCalendar = () => this.request<Record<string, any>>('/api/calendar');
}

export const mobileApi = new MobileApiClient();
