import type { GenerateResult, InstitutionType, QuickSetupInput, TimetableState } from '../types';

export type ThemeMode = 'light' | 'dark' | 'system';

export type AppTab = 'home' | 'create' | 'timetables' | 'notifications' | 'profile';

export type AuthScreen = 'welcome' | 'login' | 'register' | 'forgot';

export interface UserProfile {
  id: string;
  full_name: string;
  email: string;
  institution_name: string;
  avatar_url: string | null;
  theme_mode: ThemeMode;
  notifications_enabled: boolean;
  timetable_alerts: boolean;
  created_at: string;
  updated_at: string;
}

export interface SavedTimetable {
  id: string;
  user_id: string;
  title: string;
  institution_type: InstitutionType;
  quick_input: QuickSetupInput;
  state: TimetableState;
  result: GenerateResult | null;
  is_favorite: boolean;
  created_at: string;
  updated_at: string;
}

export interface AppNotification {
  id: string;
  user_id: string;
  title: string;
  body: string;
  kind: 'info' | 'success' | 'warning';
  is_read: boolean;
  created_at: string;
}
