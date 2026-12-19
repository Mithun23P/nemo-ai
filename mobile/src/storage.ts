import AsyncStorage from '@react-native-async-storage/async-storage';
import { DashboardSnapshot, FinancialProfile, User } from './types';

const TOKEN_KEY = 'nemo_auth_token_v1';
const USER_KEY = 'nemo_cached_user_v1';
const PROFILE_KEY = 'nemo_cached_profile_v1';
const SNAPSHOT_KEY = 'nemo_cached_snapshot_v1';
const API_URL_KEY = 'nemo_api_url_v1';

export async function getStoredToken(): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export async function setStoredToken(token: string | null): Promise<void> {
  try {
    if (token) await AsyncStorage.setItem(TOKEN_KEY, token);
    else await AsyncStorage.removeItem(TOKEN_KEY);
  } catch {
    // ignore storage write errors
  }
}

export async function getStoredSession(): Promise<{
  token: string | null;
  user: User | null;
  profile: FinancialProfile | null;
  snapshot: DashboardSnapshot | null;
}> {
  try {
    const entries = await AsyncStorage.multiGet([TOKEN_KEY, USER_KEY, PROFILE_KEY, SNAPSHOT_KEY]);
    const map = Object.fromEntries(entries);
    const parse = <T,>(raw?: string | null): T | null => {
      if (!raw) return null;
      try {
        return JSON.parse(raw) as T;
      } catch {
        return null;
      }
    };
    return {
      token: map[TOKEN_KEY] || null,
      user: parse<User>(map[USER_KEY]),
      profile: parse<FinancialProfile>(map[PROFILE_KEY]),
      snapshot: parse<DashboardSnapshot>(map[SNAPSHOT_KEY]),
    };
  } catch {
    return { token: null, user: null, profile: null, snapshot: null };
  }
}

export async function setStoredUserData(
  user: User | null,
  profile: FinancialProfile | null
): Promise<void> {
  try {
    const ops: [string, string][] = [];
    const removals: string[] = [];
    if (user) ops.push([USER_KEY, JSON.stringify(user)]);
    else removals.push(USER_KEY);
    if (profile) ops.push([PROFILE_KEY, JSON.stringify(profile)]);
    else removals.push(PROFILE_KEY);
    if (ops.length) await AsyncStorage.multiSet(ops);
    if (removals.length) await AsyncStorage.multiRemove(removals);
  } catch {
    // ignore
  }
}

export async function setStoredSnapshot(snapshot: DashboardSnapshot | null): Promise<void> {
  try {
    if (snapshot) await AsyncStorage.setItem(SNAPSHOT_KEY, JSON.stringify(snapshot));
    else await AsyncStorage.removeItem(SNAPSHOT_KEY);
  } catch {
    // ignore
  }
}

export async function clearStoredSession(): Promise<void> {
  try {
    await AsyncStorage.multiRemove([TOKEN_KEY, USER_KEY, PROFILE_KEY, SNAPSHOT_KEY]);
  } catch {
    // ignore
  }
}

export async function getStoredApiUrl(): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(API_URL_KEY);
  } catch {
    return null;
  }
}

export async function setStoredApiUrl(url: string): Promise<void> {
  try {
    await AsyncStorage.setItem(API_URL_KEY, url);
  } catch {
    // ignore
  }
}
