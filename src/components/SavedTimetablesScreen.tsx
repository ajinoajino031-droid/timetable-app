import { useMemo, useState } from 'react';
import { CalendarDays, Clock, Plus, Search, Star, Trash2 } from 'lucide-react';
import type { SavedTimetable } from '../types/app';
import { ConfirmDialog } from './ConfirmDialog';

type FilterKind = 'all' | 'favorites' | 'School' | 'College';

interface SavedTimetablesScreenProps {
  timetables: SavedTimetable[];
  loading: boolean;
  onNew: () => void;
  onOpen: (item: SavedTimetable) => void;
  onToggleFavorite: (item: SavedTimetable) => void;
  onDelete: (item: SavedTimetable) => Promise<void>;
}

export function SavedTimetablesScreen({
  timetables,
  loading,
  onNew,
  onOpen,
  onToggleFavorite,
  onDelete,
}: SavedTimetablesScreenProps) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterKind>('all');
  const [pendingDelete, setPendingDelete] = useState<SavedTimetable | null>(null);
  const [deleting, setDeleting] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return timetables.filter((item) => {
      if (filter === 'favorites' && !item.is_favorite) return false;
      if ((filter === 'School' || filter === 'College') && item.institution_type !== filter) {
        return false;
      }
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.institution_type.toLowerCase().includes(q) ||
        (item.state?.config?.schoolName ?? '').toLowerCase().includes(q)
      );
    });
  }, [timetables, search, filter]);

  const handleConfirmDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      await onDelete(pendingDelete);
      setPendingDelete(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="mobile-page">
      <div className="page-title-row">
        <div>
          <h2>My Timetables</h2>
          <p>{timetables.length} saved in your private cloud</p>
        </div>
        <button type="button" className="btn btn-primary btn-sm" onClick={onNew}>
          <Plus size={16} />
          <span>New</span>
        </button>
      </div>

      <div className="search-box">
        <Search size={18} className="search-icon" />
        <input
          type="search"
          placeholder="Search by title, school, or type..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <div className="filter-chips">
        {(
          [
            { id: 'all', label: 'All' },
            { id: 'favorites', label: 'Favorites' },
            { id: 'School', label: 'School' },
            { id: 'College', label: 'College' },
          ] as { id: FilterKind; label: string }[]
        ).map((chip) => (
          <button
            key={chip.id}
            type="button"
            className={`filter-chip ${filter === chip.id ? 'active' : ''}`}
            onClick={() => setFilter(chip.id)}
          >
            {chip.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="skeleton-list">
          <div className="skeleton-card" />
          <div className="skeleton-card" />
          <div className="skeleton-card" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="empty-card">
          <div className="empty-card-icon">
            <CalendarDays size={28} />
          </div>
          <h4>No timetables found</h4>
          <p>
            {search || filter !== 'all'
              ? 'Try clearing your search or switching filters.'
              : 'Generate a timetable and save it here for instant access anytime.'}
          </p>
          {!search && filter === 'all' && (
            <button type="button" className="btn btn-primary btn-sm" onClick={onNew}>
              <Plus size={16} />
              <span>Create Timetable</span>
            </button>
          )}
        </div>
      ) : (
        <div className="tt-item-list">
          {filtered.map((item) => {
            const periods = item.state?.config?.periodsPerDay ?? 0;
            const days = item.state?.config?.workingDays ?? 0;
            const classes = item.state?.classes?.length ?? 0;
            const staffCount = item.state?.staff?.length ?? 0;
            const scheduled = item.result?.conflicts?.totalScheduled ?? 0;
            const totalReq = item.result?.conflicts?.totalRequired ?? 0;
            return (
              <div key={item.id} className="tt-item-card-wrap">
                <button
                  type="button"
                  className="tt-item-main-btn"
                  onClick={() => onOpen(item)}
                >
                  <div className="tt-item-icon">
                    <CalendarDays size={20} />
                  </div>
                  <div className="tt-item-info">
                    <strong>{item.title}</strong>
                    <span className="tt-item-meta">
                      {item.institution_type} • {classes} classes • {days}d × {periods}p •{' '}
                      {staffCount} staff
                    </span>
                    <span className="tt-item-sub">
                      <Clock size={12} />
                      <span>
                        Updated {new Date(item.updated_at).toLocaleDateString()}
                        {totalReq > 0 ? ` • ${scheduled}/${totalReq} scheduled` : ''}
                      </span>
                    </span>
                  </div>
                </button>
                <div className="tt-item-actions">
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => onToggleFavorite(item)}
                    aria-label={item.is_favorite ? 'Remove from favorites' : 'Add to favorites'}
                  >
                    <Star size={18} className={item.is_favorite ? 'star-filled' : ''} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn icon-btn-danger"
                    onClick={() => setPendingDelete(item)}
                    aria-label={`Delete ${item.title}`}
                  >
                    <Trash2 size={18} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Delete timetable?"
        description={`"${pendingDelete?.title ?? ''}" will be permanently removed from your account.`}
        confirmLabel="Delete"
        danger
        busy={deleting}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          void handleConfirmDelete();
        }}
      />
    </div>
  );
}
