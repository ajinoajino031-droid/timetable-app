import { useMemo, useState } from 'react';
import { Bell, CheckCheck, CheckCircle2, Info, Search, Trash2, AlertCircle } from 'lucide-react';
import type { AppNotification } from '../types/app';

interface NotificationsScreenProps {
  notifications: AppNotification[];
  loading: boolean;
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
  onDelete: (id: string) => void;
}

export function NotificationsScreen({
  notifications,
  loading,
  onMarkRead,
  onMarkAllRead,
  onDelete,
}: NotificationsScreenProps) {
  const [search, setSearch] = useState('');

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.is_read).length,
    [notifications],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return notifications;
    return notifications.filter(
      (n) => n.title.toLowerCase().includes(q) || n.body.toLowerCase().includes(q),
    );
  }, [notifications, search]);

  const iconFor = (kind: AppNotification['kind']) => {
    if (kind === 'success') return <CheckCircle2 size={18} className="notif-ok" />;
    if (kind === 'warning') return <AlertCircle size={18} className="notif-warn" />;
    return <Info size={18} className="notif-info" />;
  };

  return (
    <div className="mobile-page">
      <div className="page-title-row">
        <div>
          <h2>Notifications</h2>
          <p>{unreadCount > 0 ? `${unreadCount} unread update(s)` : 'All caught up'}</p>
        </div>
        {unreadCount > 0 && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={onMarkAllRead}>
            <CheckCheck size={16} />
            <span>Mark all read</span>
          </button>
        )}
      </div>

      {notifications.length > 0 && (
        <div className="search-box">
          <Search size={18} className="search-icon" />
          <input
            type="search"
            placeholder="Search notifications..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      )}

      {loading ? (
        <div className="skeleton-list">
          <div className="skeleton-card" />
          <div className="skeleton-card" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="empty-card">
          <div className="empty-card-icon">
            <Bell size={28} />
          </div>
          <h4>No notifications</h4>
          <p>Activity updates such as saved timetables and schedule alerts will appear here.</p>
        </div>
      ) : (
        <div className="notif-list">
          {filtered.map((n) => (
            <div
              key={n.id}
              className={`notif-card ${n.is_read ? '' : 'notif-unread'}`}
              onClick={() => {
                if (!n.is_read) onMarkRead(n.id);
              }}
            >
              <div className="notif-icon">{iconFor(n.kind)}</div>
              <div className="notif-body">
                <div className="notif-top">
                  <strong>{n.title}</strong>
                  {!n.is_read && <span className="unread-dot" />}
                </div>
                <p>{n.body}</p>
                <span className="notif-time">{new Date(n.created_at).toLocaleString()}</span>
              </div>
              <button
                type="button"
                className="icon-btn icon-btn-danger"
                onClick={(e) => {
                  e.stopPropagation();
                  onDelete(n.id);
                }}
                aria-label="Delete notification"
              >
                <Trash2 size={16} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
