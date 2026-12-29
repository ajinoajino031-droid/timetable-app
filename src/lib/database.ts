import type { GenerateResult, QuickSetupInput, TimetableState } from '../types';
import type { AppNotification, SavedTimetable, UserProfile } from '../types/app';
import { supabase } from './supabase';

function requireClient() {
  if (!supabase) {
    throw new Error(
      'Supabase is not configured. Please add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to your .env file.',
    );
  }
  return supabase;
}

// =========================
// PROFILES
// =========================

export async function fetchProfile(userId: string): Promise<UserProfile | null> {
  const client = requireClient();
  const { data, error } = await client
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .maybeSingle();

  if (error) throw error;
  return data as UserProfile | null;
}

export async function ensureProfile(user: {
  id: string;
  email?: string | null;
  user_metadata?: Record<string, unknown>;
}): Promise<UserProfile> {
  const existing = await fetchProfile(user.id);
  if (existing) return existing;

  const client = requireClient();
  const fullName =
    typeof user.user_metadata?.full_name === 'string' && user.user_metadata.full_name.trim()
      ? user.user_metadata.full_name.trim()
      : (user.email ?? '').split('@')[0] || 'User';

  const { data, error } = await client
    .from('profiles')
    .upsert({
      id: user.id,
      full_name: fullName,
      email: user.email ?? '',
      avatar_url:
        typeof user.user_metadata?.avatar_url === 'string'
          ? user.user_metadata.avatar_url
          : null,
    })
    .select('*')
    .single();

  if (error) throw error;
  return data as UserProfile;
}

export async function updateProfile(
  userId: string,
  patch: Partial<
    Pick<
      UserProfile,
      | 'full_name'
      | 'institution_name'
      | 'avatar_url'
      | 'theme_mode'
      | 'notifications_enabled'
      | 'timetable_alerts'
    >
  >,
): Promise<UserProfile> {
  const client = requireClient();
  const { data, error } = await client
    .from('profiles')
    .update(patch)
    .eq('id', userId)
    .select('*')
    .single();

  if (error) throw error;
  return data as UserProfile;
}

export async function uploadAvatarBlob(
  userId: string,
  blob: Blob,
  ext = 'jpg',
): Promise<string> {
  const client = requireClient();
  const safeExt = ext.toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
  const filePath = `${userId}/avatar-${Date.now()}.${safeExt}`;

  const { error: uploadError } = await client.storage
    .from('avatars')
    .upload(filePath, blob, {
      upsert: true,
      contentType: blob.type || `image/${safeExt === 'jpg' ? 'jpeg' : safeExt}`,
    });

  if (uploadError) throw uploadError;

  const { data } = client.storage.from('avatars').getPublicUrl(filePath);
  const publicUrl = data.publicUrl;
  await updateProfile(userId, { avatar_url: publicUrl });
  return publicUrl;
}

export async function deleteMyAccount(): Promise<void> {
  const client = requireClient();
  const { error } = await client.rpc('delete_my_account');
  if (error) throw error;
  // Local sign-out avoids a 401/403 after the auth.users row is already deleted server-side
  await client.auth.signOut({ scope: 'local' });
}

// =========================
// TIMETABLES CRUD
// =========================

export async function listTimetables(userId: string): Promise<SavedTimetable[]> {
  const client = requireClient();
  const { data, error } = await client
    .from('timetables')
    .select('*')
    .eq('user_id', userId)
    .order('updated_at', { ascending: false });

  if (error) throw error;
  return (data ?? []) as SavedTimetable[];
}

export async function saveTimetable(params: {
  id?: string | null;
  userId: string;
  title: string;
  quickInput: QuickSetupInput;
  state: TimetableState;
  result: GenerateResult | null;
  isFavorite?: boolean;
}): Promise<SavedTimetable> {
  const client = requireClient();
  const payload = {
    user_id: params.userId,
    title: params.title.trim() || params.state.config.schoolName || 'Untitled Timetable',
    institution_type: params.state.config.institutionType,
    quick_input: params.quickInput,
    state: params.state,
    result: params.result,
    ...(params.isFavorite !== undefined ? { is_favorite: params.isFavorite } : {}),
  };

  if (params.id) {
    const { data, error } = await client
      .from('timetables')
      .update(payload)
      .eq('id', params.id)
      .eq('user_id', params.userId)
      .select('*')
      .single();
    if (error) throw error;
    return data as SavedTimetable;
  }

  const { data, error } = await client
    .from('timetables')
    .insert(payload)
    .select('*')
    .single();
  if (error) throw error;
  return data as SavedTimetable;
}

export async function toggleTimetableFavorite(
  userId: string,
  timetableId: string,
  isFavorite: boolean,
): Promise<SavedTimetable> {
  const client = requireClient();
  const { data, error } = await client
    .from('timetables')
    .update({ is_favorite: isFavorite })
    .eq('id', timetableId)
    .eq('user_id', userId)
    .select('*')
    .single();
  if (error) throw error;
  return data as SavedTimetable;
}

export async function deleteTimetable(userId: string, timetableId: string): Promise<void> {
  const client = requireClient();
  const { error } = await client
    .from('timetables')
    .delete()
    .eq('id', timetableId)
    .eq('user_id', userId);
  if (error) throw error;
}

// =========================
// NOTIFICATIONS
// =========================

export async function listNotifications(userId: string): Promise<AppNotification[]> {
  const client = requireClient();
  const { data, error } = await client
    .from('notifications')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(60);

  if (error) throw error;
  return (data ?? []) as AppNotification[];
}

export async function createNotification(
  userId: string,
  title: string,
  body: string,
  kind: AppNotification['kind'] = 'info',
): Promise<AppNotification> {
  const client = requireClient();
  const { data, error } = await client
    .from('notifications')
    .insert({ user_id: userId, title, body, kind })
    .select('*')
    .single();
  if (error) throw error;
  return data as AppNotification;
}

export async function markNotificationRead(userId: string, id: string): Promise<void> {
  const client = requireClient();
  const { error } = await client
    .from('notifications')
    .update({ is_read: true })
    .eq('id', id)
    .eq('user_id', userId);
  if (error) throw error;
}

export async function markAllNotificationsRead(userId: string): Promise<void> {
  const client = requireClient();
  const { error } = await client
    .from('notifications')
    .update({ is_read: true })
    .eq('user_id', userId)
    .eq('is_read', false);
  if (error) throw error;
}

export async function deleteNotification(userId: string, id: string): Promise<void> {
  const client = requireClient();
  const { error } = await client
    .from('notifications')
    .delete()
    .eq('id', id)
    .eq('user_id', userId);
  if (error) throw error;
}
