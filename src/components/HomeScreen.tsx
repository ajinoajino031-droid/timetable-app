import { useMemo, useState } from 'react';
import {
  Bell,
  CalendarDays,
  ChevronRight,
  Clock,
  Plus,
  Search,
  Sparkles,
  Star,
  Users,
  WifiOff,
} from 'lucide-react';
import type { SavedTimetable, UserProfile } from '../types/app';

interface HomeScreenProps {
  profile: UserProfile;
  timetables: SavedTimetable[];
  unreadCount: number;
  online: boolean;
  loading: boolean;
  onNewTimetable: () => void;
  onOpenTimetable: (item: SavedTimetable) => void;
  onOpenAllTimetables: () => void;
  onOpenNotifications: () => void;
}

export function HomeScreen({
  profile,
  timetables,
  unreadCount,
  online,
  loading,
  onNewTimetable,
  onOpenTimetable,
  onOpenAllTimetables,
  onOpenNotifications,
}: HomeScreenProps) {
  const [search, setSearch] = useState('');

  const greeting = useMemo(() => {
    const h = new Date().getHours();
    if (h < 12) return 'Good morning';
    if (h < 17) return 'Good afternoon';
    return 'Good evening';
  }, []);

  const firstName = (profile.full_name || profile.email.split('@')[0] || 'there').split(' ')[0];

  const stats = useMemo(() => {
    const totalSaved = timetables.length;
    const favorites = timetables.filter((t) => t.is_favorite).length;
    const totalClasses = timetables.reduce((sum, t) => sum + (t.state?.classes?.length ?? 0), 0);
    const totalStaff = timetables.reduce((sum, t) => sum + (t.state?.staff?.length ?? 0), 0);
    return { totalSaved, favorites, totalClasses, totalStaff };
  }, [timetables]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = q
      ? timetables.filter(
          (t) =>
            t.title.toLowerCase().includes(q) ||
            t.institution_type.toLowerCase().includes(q) ||
            (t.state?.config?.schoolName ?? '').toLowerCase().includes(q),
        )
      : timetables;
    return list.slice(0, 5);
  }, [timetables, search]);

  return (
    <div className="mobile-page">
      <div className="home-hero-card">
        <div className="home-hero-top">
          <div>
            <span className="home-greeting">{greeting},</span>
            <h2>{firstName}</h2>
            <p>{profile.institution_name || 'Ready to build conflict-free schedules?'}</p>
          </div>
          <button
            type="button"
            className="hero-bell-btn"
            onClick={onOpenNotifications}
            aria-label="Open notifications"
          >
            <Bell size={20} />
            {unreadCount > 0 && <span className="bell-badge">{unreadCount}</span>}
          </button>
        </div>

        <button type="button" className="home-cta-btn" onClick={onNewTimetable}>
          <Plus size={18} />
          <span>Create New Timetable</span>
        </button>
      </div>

      {!online && (
        <div className="inline-offline-banner">
          <WifiOff size={16} />
          <span>You are offline. Viewing cached schedules; cloud sync resumes when online.</span>
        </div>
      )}

      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-icon kpi-blue">
            <CalendarDays size={18} />
          </div>
          <strong>{stats.totalSaved}</strong>
          <span>Saved Timetables</span>
        </div>
        <div className="kpi-card">
          <div className="kpi-icon kpi-amber">
            <Star size={18} />
          </div>
          <strong>{stats.favorites}</strong>
          <span>Favorites</span>
        </div>
        <div className="kpi-card">
          <div className="kpi-icon kpi-green">
            <Sparkles size={18} />
          </div>
          <strong>{stats.totalClasses}</strong>
          <span>Total Classes</span>
        </div>
        <div className="kpi-card">
          <div className="kpi-icon kpi-purple">
            <Users size={18} />
          </div>
          <strong>{stats.totalStaff}</strong>
          <span>Total Staff</span>
        </div>
      </div>

      <div className="search-box">
        <Search size={18} className="search-icon" />
        <input
          type="search"
          placeholder="Search saved timetables..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <div className="section-row-head">
        <h3>Recent Timetables</h3>
        {timetables.length > 0 && (
          <button type="button" className="link-btn" onClick={onOpenAllTimetables}>
            See all
          </button>
        )}
      </div>

      {loading ? (
        <div className="skeleton-list">
          <div className="skeleton-card" />
          <div className="skeleton-card" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="empty-card">
          <div className="empty-card-icon">
            <CalendarDays size={28} />
          </div>
          <h4>{search ? 'No matching timetables' : 'No timetables saved yet'}</h4>
          <p>
            {search
              ? 'Try searching with a different school name or keyword.'
              : 'Tap the button below to enter your periods, subjects, and staff to generate a conflict-free timetable.'}
          </p>
          {!search && (
            <button type="button" className="btn btn-primary btn-sm" onClick={onNewTimetable}>
              <Plus size={16} />
              <span>Create First Timetable</span>
            </button>
          )}
        </div>
      ) : (
        <div className="tt-item-list">
          {filtered.map((item) => {
            const periods = item.state?.config?.periodsPerDay ?? 0;
            const days = item.state?.config?.workingDays ?? 0;
            const staffCount = item.state?.staff?.length ?? 0;
            const scheduled = item.result?.conflicts?.totalScheduled ?? 0;
            const totalReq = item.result?.conflicts?.totalRequired ?? 0;
            return (
              <button
                key={item.id}
                type="button"
                className="tt-item-card"
                onClick={() => onOpenTimetable(item)}
              >
                <div className="tt-item-main">
                  <div className="tt-item-icon">
                    <CalendarDays size={20} />
                  </div>
                  <div className="tt-item-info">
                    <div className="tt-item-title-row">
                      <strong>{item.title}</strong>
                      {item.is_favorite && <Star size={14} className="star-filled" />}
                    </div>
                    <span className="tt-item-meta">
                      {item.institution_type} • {days}d × {periods}p • {staffCount} staff
                    </span>
                    <span className="tt-item-sub">
                      <Clock size={12} />
                      <span>
                        {new Date(item.updated_at).toLocaleDateString()}
                        {totalReq > 0 ? ` • ${scheduled}/${totalReq} scheduled` : ''}
                      </span>
                    </span>
                  </div>
                </div>
                <ChevronRight size={18} className="tt-item-chevron" />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
