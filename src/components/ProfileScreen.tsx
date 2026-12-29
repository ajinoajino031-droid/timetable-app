import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Capacitor } from '@capacitor/core';
import {
  Bell,
  Camera,
  KeyRound,
  Loader2,
  LogOut,
  Monitor,
  Moon,
  Save,
  Sun,
  Trash2,
  User as UserIcon,
} from 'lucide-react';
import { deleteMyAccount, updateProfile, uploadAvatarBlob } from '../lib/database';
import { pickNativeAvatar } from '../lib/native';
import { supabase } from '../lib/supabase';
import type { ThemeMode, UserProfile } from '../types/app';
import { ConfirmDialog } from './ConfirmDialog';

interface ProfileScreenProps {
  profile: UserProfile;
  onProfileChange: (next: UserProfile) => void;
  onThemeChange: (mode: ThemeMode) => void;
  onLogout: () => Promise<void>;
  onAccountDeleted: () => void;
  onNotify: (kind: 'success' | 'info' | 'warning', text: string) => void;
}

export function ProfileScreen({
  profile,
  onProfileChange,
  onThemeChange,
  onLogout,
  onAccountDeleted,
  onNotify,
}: ProfileScreenProps) {
  const [fullName, setFullName] = useState(profile.full_name);
  const [institutionName, setInstitutionName] = useState(profile.institution_name);
  const [savingProfile, setSavingProfile] = useState(false);

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busyAction, setBusyAction] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const initials = (profile.full_name || profile.email || 'U')
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (fullName.trim().length < 2) {
      onNotify('warning', 'Name must be at least 2 characters.');
      return;
    }
    setSavingProfile(true);
    try {
      const updated = await updateProfile(profile.id, {
        full_name: fullName.trim(),
        institution_name: institutionName.trim(),
      });
      onProfileChange(updated);
      onNotify('success', 'Profile updated successfully.');
    } catch (err) {
      onNotify('warning', err instanceof Error ? err.message : 'Failed to update profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      onNotify('warning', 'New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      onNotify('warning', 'Passwords do not match.');
      return;
    }
    if (!supabase) return;
    setSavingPassword(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      setNewPassword('');
      setConfirmPassword('');
      onNotify('success', 'Password changed successfully.');
    } catch (err) {
      onNotify('warning', err instanceof Error ? err.message : 'Failed to change password.');
    } finally {
      setSavingPassword(false);
    }
  };

  const handleAvatarClick = async () => {
    if (Capacitor.isNativePlatform()) {
      try {
        setUploadingAvatar(true);
        const picked = await pickNativeAvatar();
        if (!picked) return;
        const url = await uploadAvatarBlob(profile.id, picked.blob, picked.ext);
        onProfileChange({ ...profile, avatar_url: url });
        onNotify('success', 'Profile picture updated.');
      } catch (err) {
        onNotify('warning', err instanceof Error ? err.message : 'Could not update picture.');
      } finally {
        setUploadingAvatar(false);
      }
      return;
    }
    fileInputRef.current?.click();
  };

  const handleWebFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onNotify('warning', 'Please select an image file.');
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      onNotify('warning', 'Image size must be under 3 MB.');
      return;
    }
    setUploadingAvatar(true);
    try {
      const ext = file.name.split('.').pop() || 'jpg';
      const url = await uploadAvatarBlob(profile.id, file, ext);
      onProfileChange({ ...profile, avatar_url: url });
      onNotify('success', 'Profile picture updated.');
    } catch (err) {
      onNotify('warning', err instanceof Error ? err.message : 'Failed to upload image.');
    } finally {
      setUploadingAvatar(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleTogglePref = async (
    key: 'notifications_enabled' | 'timetable_alerts',
    value: boolean,
  ) => {
    try {
      const updated = await updateProfile(profile.id, { [key]: value });
      onProfileChange(updated);
    } catch (err) {
      onNotify('warning', err instanceof Error ? err.message : 'Could not save preference.');
    }
  };

  const handleThemeSelect = async (mode: ThemeMode) => {
    onThemeChange(mode);
    try {
      const updated = await updateProfile(profile.id, { theme_mode: mode });
      onProfileChange(updated);
    } catch {
      // Keep local theme applied even if offline
    }
  };

  const handleConfirmLogout = async () => {
    setBusyAction(true);
    try {
      await onLogout();
    } finally {
      setBusyAction(false);
      setConfirmLogout(false);
    }
  };

  const handleConfirmDeleteAccount = async () => {
    setBusyAction(true);
    try {
      await deleteMyAccount();
      setConfirmDelete(false);
      onAccountDeleted();
    } catch (err) {
      onNotify(
        'warning',
        err instanceof Error ? err.message : 'Could not delete account. Please try again.',
      );
    } finally {
      setBusyAction(false);
    }
  };

  return (
    <div className="mobile-page">
      <div className="profile-hero-card">
        <div className="avatar-wrap">
          {profile.avatar_url ? (
            <img src={profile.avatar_url} alt={profile.full_name} className="avatar-img" />
          ) : (
            <div className="avatar-fallback">{initials}</div>
          )}
          <button
            type="button"
            className="avatar-edit-btn"
            onClick={() => void handleAvatarClick()}
            disabled={uploadingAvatar}
            aria-label="Change profile picture"
          >
            {uploadingAvatar ? <Loader2 size={15} className="spin" /> : <Camera size={15} />}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => void handleWebFileChange(e)}
          />
        </div>
        <div className="profile-hero-meta">
          <h2>{profile.full_name || 'Your Profile'}</h2>
          <p>{profile.email}</p>
          {profile.institution_name && (
            <span className="pill-subtle">{profile.institution_name}</span>
          )}
        </div>
      </div>

      {/* Edit Profile */}
      <section className="card">
        <div className="card-heading-icon">
          <UserIcon size={18} />
          <h3>Edit Profile</h3>
        </div>
        <form className="stack-form" onSubmit={(e) => void handleSaveProfile(e)}>
          <div className="form-group">
            <label htmlFor="prof-name">Full Name</label>
            <input
              id="prof-name"
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />
          </div>
          <div className="form-group">
            <label htmlFor="prof-inst">School / College Name</label>
            <input
              id="prof-inst"
              type="text"
              placeholder="Optional"
              value={institutionName}
              onChange={(e) => setInstitutionName(e.target.value)}
            />
          </div>
          <button type="submit" className="btn btn-primary" disabled={savingProfile}>
            {savingProfile ? <Loader2 size={16} className="spin" /> : <Save size={16} />}
            <span>{savingProfile ? 'Saving...' : 'Save Changes'}</span>
          </button>
        </form>
      </section>

      {/* Appearance */}
      <section className="card">
        <div className="card-heading-icon">
          <Sun size={18} />
          <h3>Appearance</h3>
        </div>
        <div className="theme-grid">
          {(
            [
              { id: 'light', label: 'Light', icon: Sun },
              { id: 'dark', label: 'Dark', icon: Moon },
              { id: 'system', label: 'System', icon: Monitor },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = profile.theme_mode === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className={`theme-option ${active ? 'active' : ''}`}
                onClick={() => void handleThemeSelect(item.id)}
              >
                <Icon size={18} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Notification Preferences */}
      <section className="card">
        <div className="card-heading-icon">
          <Bell size={18} />
          <h3>Notification Preferences</h3>
        </div>
        <label className="pref-row">
          <div>
            <strong>In-App Notifications</strong>
            <span>Receive confirmation when timetables are saved or updated</span>
          </div>
          <input
            type="checkbox"
            checked={profile.notifications_enabled}
            onChange={(e) => void handleTogglePref('notifications_enabled', e.target.checked)}
          />
        </label>
        <label className="pref-row">
          <div>
            <strong>Schedule Conflict Alerts</strong>
            <span>Notify about unscheduled slots or min/max workload warnings</span>
          </div>
          <input
            type="checkbox"
            checked={profile.timetable_alerts}
            onChange={(e) => void handleTogglePref('timetable_alerts', e.target.checked)}
          />
        </label>
      </section>

      {/* Change Password */}
      <section className="card">
        <div className="card-heading-icon">
          <KeyRound size={18} />
          <h3>Change Password</h3>
        </div>
        <form className="stack-form" onSubmit={(e) => void handleChangePassword(e)}>
          <div className="form-group">
            <label htmlFor="prof-new-pw">New Password</label>
            <input
              id="prof-new-pw"
              type="password"
              placeholder="Minimum 8 characters"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
          </div>
          <div className="form-group">
            <label htmlFor="prof-confirm-pw">Confirm New Password</label>
            <input
              id="prof-confirm-pw"
              type="password"
              placeholder="Re-enter new password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
            />
          </div>
          <button type="submit" className="btn btn-secondary" disabled={savingPassword}>
            {savingPassword ? 'Updating...' : 'Update Password'}
          </button>
        </form>
      </section>

      {/* Account Actions */}
      <section className="card danger-zone-card">
        <button
          type="button"
          className="btn btn-secondary btn-block"
          onClick={() => setConfirmLogout(true)}
        >
          <LogOut size={17} />
          <span>Sign Out</span>
        </button>
        <button
          type="button"
          className="btn btn-danger-soft btn-block"
          onClick={() => setConfirmDelete(true)}
        >
          <Trash2 size={17} />
          <span>Delete Account</span>
        </button>
      </section>

      <ConfirmDialog
        open={confirmLogout}
        title="Sign out?"
        description="Your saved timetables stay safely synced in your account. You can sign back in anytime."
        confirmLabel="Sign Out"
        busy={busyAction}
        onCancel={() => setConfirmLogout(false)}
        onConfirm={() => void handleConfirmLogout()}
      />

      <ConfirmDialog
        open={confirmDelete}
        title="Delete your account?"
        description="This permanently deletes your profile, saved timetables, and notifications. This action cannot be undone."
        confirmLabel="Delete Forever"
        danger
        busy={busyAction}
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => void handleConfirmDeleteAccount()}
      />
    </div>
  );
}
