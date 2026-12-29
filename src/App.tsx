import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import {
  Bell,
  CalendarDays,
  Home,
  Plus,
  PlusCircle,
  User as UserIcon,
  WifiOff,
} from 'lucide-react';
import './App.css';
import { AuthFlow, BrandLogo, SplashScreen } from './components/AuthFlow';
import { ConfirmDialog } from './components/ConfirmDialog';
import { CustomizePanel } from './components/CustomizePanel';
import { HomeScreen } from './components/HomeScreen';
import { NotificationsScreen } from './components/NotificationsScreen';
import { ProfileScreen } from './components/ProfileScreen';
import { QuickSetupPanel } from './components/QuickSetupPanel';
import { SavedTimetablesScreen } from './components/SavedTimetablesScreen';
import { TimetableView } from './components/TimetableView';
import {
  createNotification,
  deleteNotification,
  deleteTimetable,
  ensureProfile,
  listNotifications,
  listTimetables,
  markAllNotificationsRead,
  markNotificationRead,
  saveTimetable,
  toggleTimetableFavorite,
} from './lib/database';
import {
  checkOnlineStatus,
  exitNativeApp,
  hideNativeSplash,
  initNativeChrome,
  subscribeAppUrlOpen,
  subscribeBackButton,
  subscribeNetwork,
  syncStatusBarTheme,
} from './lib/native';
import { isSupabaseConfigured, supabase } from './lib/supabase';
import type { GenerateResult, QuickSetupInput, TimetableState } from './types';
import type { AppNotification, AppTab, SavedTimetable, ThemeMode, UserProfile } from './types/app';
import { generateTimetable } from './utils/scheduler';
import {
  autoAssignStaffToSubjects,
  buildStateFromQuickSetup,
  createEmptyState,
  getDefaultQuickInput,
} from './utils/time';

type CreateSubTab = 'quick' | 'customize' | 'timetable';

const CACHE_KEY = 'timetable-studio-mobile-cache-v1';

function resolveIsDark(mode: ThemeMode): boolean {
  if (mode === 'dark') return true;
  if (mode === 'light') return false;
  return (
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-color-scheme: dark)').matches
  );
}

function App() {
  const [booting, setBooting] = useState(true);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [online, setOnline] = useState(true);
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => {
    try {
      const saved = localStorage.getItem('ts-theme-mode') as ThemeMode | null;
      return saved === 'dark' || saved === 'light' || saved === 'system' ? saved : 'light';
    } catch {
      return 'light';
    }
  });

  // Main mobile navigation
  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [createSubTab, setCreateSubTab] = useState<CreateSubTab>('quick');

  // Cloud data
  const [savedTimetables, setSavedTimetables] = useState<SavedTimetable[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [loadingCloud, setLoadingCloud] = useState(false);

  // Active timetable editor state (preserves all existing features!)
  const [activeTimetableId, setActiveTimetableId] = useState<string | null>(null);
  const [quickInput, setQuickInput] = useState<QuickSetupInput>(getDefaultQuickInput());
  const [state, setState] = useState<TimetableState>(createEmptyState());
  const [result, setResult] = useState<GenerateResult | null>(null);
  const [quickInputDirty, setQuickInputDirty] = useState(false);
  const [savingToCloud, setSavingToCloud] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  // Toast notice
  const [notice, setNotice] = useState<{
    kind: 'success' | 'info' | 'warning';
    text: string;
  } | null>(null);

  const isDark = resolveIsDark(themeMode);

  const notify = useCallback((kind: 'success' | 'info' | 'warning', text: string) => {
    setNotice({ kind, text });
  }, []);

  // Apply light/dark theme to document & native Android status bar
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
    try {
      localStorage.setItem('ts-theme-mode', themeMode);
    } catch {
      // Ignore storage errors
    }
    void syncStatusBarTheme(isDark);
  }, [isDark, themeMode]);

  // Listen to system theme changes if mode === 'system'
  useEffect(() => {
    if (themeMode !== 'system' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = () => {
      document.documentElement.setAttribute('data-theme', mq.matches ? 'dark' : 'light');
      void syncStatusBarTheme(mq.matches);
    };
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, [themeMode]);

  // Auto-dismiss toast
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 4500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  // Initialize native chrome + network listener + deep link OAuth callback
  useEffect(() => {
    void initNativeChrome(isDark);

    let unsubNet: (() => void) | undefined;
    let unsubUrl: (() => void) | undefined;

    void checkOnlineStatus().then(setOnline);
    void subscribeNetwork((isConnected) => {
      setOnline(isConnected);
      if (!isConnected) {
        notify('warning', 'You are offline. Changes will sync when reconnected.');
      }
    }).then((fn) => {
      unsubNet = fn;
    });

    // Handle OAuth redirect deep link on Android (PKCE code exchange)
    void subscribeAppUrlOpen(async (url) => {
      if (!supabase) return;
      try {
        if (url.includes('code=')) {
          await supabase.auth.exchangeCodeForSession(url);
        }
      } catch (err) {
        notify('warning', err instanceof Error ? err.message : 'Sign-in redirect failed.');
      }
    }).then((fn) => {
      unsubUrl = fn;
    });

    return () => {
      unsubNet?.();
      unsubUrl?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Load user cloud data when session changes
  const refreshUserData = useCallback(
    async (activeSession: Session) => {
      setLoadingCloud(true);
      try {
        const [prof, tts, notifs] = await Promise.all([
          ensureProfile(activeSession.user),
          listTimetables(activeSession.user.id),
          listNotifications(activeSession.user.id),
        ]);
        setProfile(prof);
        setThemeMode(prof.theme_mode);
        setSavedTimetables(tts);
        setNotifications(notifs);
        try {
          localStorage.setItem(
            `${CACHE_KEY}:${activeSession.user.id}`,
            JSON.stringify({ prof, tts, notifs }),
          );
        } catch {
          // Ignore quota
        }
      } catch {
        // Fallback to cached user data when offline
        try {
          const cached = localStorage.getItem(`${CACHE_KEY}:${activeSession.user.id}`);
          if (cached) {
            const parsed = JSON.parse(cached) as {
              prof: UserProfile;
              tts: SavedTimetable[];
              notifs: AppNotification[];
            };
            setProfile(parsed.prof);
            setSavedTimetables(parsed.tts ?? []);
            setNotifications(parsed.notifs ?? []);
          }
        } catch {
          // Ignore parse errors
        }
      } finally {
        setLoadingCloud(false);
      }
    },
    [],
  );

  // Supabase Auth session boot + listener
  useEffect(() => {
    let mounted = true;
    const client = supabase;

    const finishBoot = () => {
      if (mounted) {
        setBooting(false);
        void hideNativeSplash();
      }
    };

    if (!isSupabaseConfigured || !client) {
      const t = window.setTimeout(finishBoot, 650);
      return () => {
        mounted = false;
        window.clearTimeout(t);
      };
    }

    void client.auth
      .getSession()
      .then(async ({ data }) => {
        if (!mounted) return;
        setSession(data.session);
        if (data.session) {
          await refreshUserData(data.session);
        }
      })
      .finally(() => {
        window.setTimeout(finishBoot, 450);
      });

    const { data: sub } = client.auth.onAuthStateChange((event, nextSession) => {
      // Skip INITIAL_SESSION because getSession() above already loads initial user data
      if (event === 'INITIAL_SESSION') return;
      setSession(nextSession);
      if (nextSession) {
        void refreshUserData(nextSession);
      } else {
        setProfile(null);
        setSavedTimetables([]);
        setNotifications([]);
        setActiveTimetableId(null);
        setQuickInput(getDefaultQuickInput());
        setState(createEmptyState());
        setResult(null);
        setActiveTab('home');
      }
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [refreshUserData]);

  // Android hardware back button handling
  const backStateRef = useRef({ activeTab, createSubTab, confirmResetOpen });
  useEffect(() => {
    backStateRef.current = { activeTab, createSubTab, confirmResetOpen };
  }, [activeTab, createSubTab, confirmResetOpen]);

  useEffect(() => {
    let unsub: (() => void) | undefined;
    void subscribeBackButton(() => {
      const cur = backStateRef.current;
      if (cur.confirmResetOpen) {
        setConfirmResetOpen(false);
        return;
      }
      if (cur.activeTab === 'create' && cur.createSubTab !== 'quick') {
        setCreateSubTab(cur.createSubTab === 'timetable' ? 'customize' : 'quick');
        return;
      }
      if (cur.activeTab !== 'home') {
        setActiveTab('home');
        return;
      }
      void exitNativeApp();
    }).then((fn) => {
      unsub = fn;
    });
    return () => unsub?.();
  }, []);

  // Unread notifications count
  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.is_read).length,
    [notifications],
  );

  // =========================
  // TIMETABLE ACTIONS
  // =========================

  const startNewTimetable = () => {
    setActiveTimetableId(null);
    setQuickInput(getDefaultQuickInput());
    setState(createEmptyState());
    setResult(null);
    setQuickInputDirty(false);
    setCreateSubTab('quick');
    setActiveTab('create');
  };

  const openSavedTimetable = (item: SavedTimetable) => {
    setActiveTimetableId(item.id);
    setQuickInput(item.quick_input);
    setState(item.state);
    setResult(item.result);
    setQuickInputDirty(false);
    setCreateSubTab(item.result ? 'timetable' : 'customize');
    setActiveTab('create');
  };

  const runGenerate = (targetState: TimetableState) => {
    const res = generateTimetable(targetState);
    setResult(res);
    if (res.status === 'complete') {
      notify('success', res.message);
      setCreateSubTab('timetable');
    } else if (res.status === 'partial') {
      notify('warning', res.message);
      setCreateSubTab('timetable');
    } else {
      notify('warning', res.message);
    }
  };

  const isQuickInputValid = (inp: QuickSetupInput): boolean => {
    const missing: string[] = [];
    if (inp.workingDays === '' || inp.workingDays < 1) missing.push('Working Days');
    if (inp.periodsPerDay === '' || inp.periodsPerDay < 1) missing.push('Number of Periods / Day');
    if (inp.numSubjects === '' || inp.numSubjects < 1) missing.push('Number of Subjects');
    if (inp.numStaff === '' || inp.numStaff < 1) missing.push('Number of Staff');
    if (inp.numClasses === '' || inp.numClasses < 1) missing.push('Number of Classes');
    if (missing.length > 0) {
      notify('warning', `Please enter: ${missing.join(', ')}.`);
      return false;
    }
    return true;
  };

  const handleQuickInputChange = (next: QuickSetupInput) => {
    setQuickInput(next);
    setQuickInputDirty(true);
  };

  const handleQuickGenerate = () => {
    if (!isQuickInputValid(quickInput)) return;
    const nextState = buildStateFromQuickSetup(quickInput);
    setState(nextState);
    setQuickInputDirty(false);
    runGenerate(nextState);
  };

  const handleQuickApplyOnly = () => {
    if (!isQuickInputValid(quickInput)) return;
    const nextState = buildStateFromQuickSetup(quickInput);
    setState(nextState);
    setQuickInputDirty(false);
    setResult(null);
    setCreateSubTab('customize');
    notify(
      'info',
      `Created ${nextState.classes.length} class(es), ${nextState.subjects.length} subject(s), and ${nextState.staff.length} staff.`,
    );
  };

  const handleCustomizeGenerate = () => {
    setQuickInputDirty(false);
    runGenerate(state);
  };

  const handleAutoBalanceAndRegenerate = () => {
    const balancedStaff = autoAssignStaffToSubjects(state.staff, state.subjects, state.classes);
    const nextState: TimetableState = { ...state, staff: balancedStaff };
    setState(nextState);
    setQuickInputDirty(false);
    runGenerate(nextState);
  };

  const handleSaveToCloud = async () => {
    if (!session) return;
    if (!online) {
      notify('warning', 'Connect to the internet to save to cloud.');
      return;
    }
    setSavingToCloud(true);
    try {
      const title =
        state.config.schoolName.trim() ||
        quickInput.schoolName.trim() ||
        `${state.config.institutionType} Timetable`;
      const saved = await saveTimetable({
        id: activeTimetableId,
        userId: session.user.id,
        title,
        quickInput,
        state,
        result,
      });
      setActiveTimetableId(saved.id);
      setSavedTimetables((prev) => {
        const exists = prev.some((t) => t.id === saved.id);
        return exists
          ? prev.map((t) => (t.id === saved.id ? saved : t))
          : [saved, ...prev];
      });
      notify('success', `"${saved.title}" saved to your account.`);

      if (profile?.notifications_enabled) {
        const hasIssues = (result?.unscheduled?.length ?? 0) > 0;
        if (!hasIssues || profile.timetable_alerts) {
          const notif = await createNotification(
            session.user.id,
            hasIssues
              ? 'Timetable Saved With Unscheduled Periods'
              : activeTimetableId
                ? 'Timetable Updated'
                : 'Timetable Saved',
            hasIssues
              ? `"${saved.title}" saved with ${result?.unscheduled.length} unscheduled period(s). Adjust staff limits or availability to fill them.`
              : `"${saved.title}" (${result?.conflicts.totalScheduled ?? 0} periods scheduled) is synced securely to your account.`,
            hasIssues ? 'warning' : 'success',
          );
          setNotifications((prev) => [notif, ...prev]);
        }
      }
    } catch (err) {
      notify('warning', err instanceof Error ? err.message : 'Failed to save timetable.');
    } finally {
      setSavingToCloud(false);
    }
  };

  const handleToggleFavorite = async (item: SavedTimetable) => {
    if (!session) return;
    try {
      const updated = await toggleTimetableFavorite(
        session.user.id,
        item.id,
        !item.is_favorite,
      );
      setSavedTimetables((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
    } catch (err) {
      notify('warning', err instanceof Error ? err.message : 'Could not update favorite.');
    }
  };

  const handleDeleteSaved = async (item: SavedTimetable) => {
    if (!session) return;
    try {
      await deleteTimetable(session.user.id, item.id);
      setSavedTimetables((prev) => prev.filter((t) => t.id !== item.id));
      if (activeTimetableId === item.id) {
        setActiveTimetableId(null);
      }
      notify('info', `Deleted "${item.title}".`);
    } catch (err) {
      notify('warning', err instanceof Error ? err.message : 'Could not delete timetable.');
    }
  };

  const handleLogout = async () => {
    const uid = session?.user.id;
    try {
      if (supabase) {
        const { error } = await supabase.auth.signOut();
        if (error) throw error;
      }
    } catch {
      // Even if offline, clear local session so user is safely signed out on this device
      if (supabase) {
        await supabase.auth.signOut({ scope: 'local' });
      }
    } finally {
      if (uid) {
        try {
          localStorage.removeItem(`${CACHE_KEY}:${uid}`);
        } catch {
          // Ignore storage errors
        }
      }
      notify('info', 'Signed out successfully.');
    }
  };

  // Notification handlers
  const handleMarkNotifRead = async (id: string) => {
    if (!session) return;
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
    try {
      await markNotificationRead(session.user.id, id);
    } catch {
      // Ignore transient error
    }
  };

  const handleMarkAllNotifRead = async () => {
    if (!session) return;
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    try {
      await markAllNotificationsRead(session.user.id);
    } catch {
      // Ignore
    }
  };

  const handleDeleteNotif = async (id: string) => {
    if (!session) return;
    setNotifications((prev) => prev.filter((n) => n.id !== id));
    try {
      await deleteNotification(session.user.id, id);
    } catch {
      // Ignore
    }
  };

  // =========================
  // RENDER GATES
  // =========================

  if (booting) {
    return <SplashScreen />;
  }

  if (!session || !profile) {
    return (
      <>
        {notice && (
          <div className={`toast toast-floating toast-${notice.kind}`} role="status">
            <span>{notice.text}</span>
            <button type="button" className="toast-close" onClick={() => setNotice(null)}>
              ×
            </button>
          </div>
        )}
        <AuthFlow onAuthNotice={notify} />
      </>
    );
  }

  return (
    <div className="app-shell">
      {/* Top App Bar */}
      <header className="top-nav no-print">
        <div className="nav-inner">
          <button
            type="button"
            className="brand brand-btn"
            onClick={() => setActiveTab('home')}
          >
            <BrandLogo size={36} />
            <div>
              <h1>Timetable Studio</h1>
              <p>
                {activeTab === 'home'
                  ? 'Dashboard'
                  : activeTab === 'create'
                    ? 'Timetable Builder'
                    : activeTab === 'timetables'
                      ? 'Saved Schedules'
                      : activeTab === 'notifications'
                        ? 'Notifications'
                        : 'Profile & Settings'}
              </p>
            </div>
          </button>

          {/* Desktop Navigation Pills */}
          <nav className="desktop-nav" aria-label="Main navigation">
            <button
              type="button"
              className={`main-tab ${activeTab === 'home' ? 'active' : ''}`}
              onClick={() => setActiveTab('home')}
            >
              <Home size={15} />
              <span>Home</span>
            </button>
            <button
              type="button"
              className={`main-tab ${activeTab === 'create' ? 'active' : ''}`}
              onClick={() => setActiveTab('create')}
            >
              <PlusCircle size={15} />
              <span>Create</span>
            </button>
            <button
              type="button"
              className={`main-tab ${activeTab === 'timetables' ? 'active' : ''}`}
              onClick={() => setActiveTab('timetables')}
            >
              <CalendarDays size={15} />
              <span>Saved</span>
            </button>
            <button
              type="button"
              className={`main-tab ${activeTab === 'notifications' ? 'active' : ''}`}
              onClick={() => setActiveTab('notifications')}
            >
              <Bell size={15} />
              <span>Alerts</span>
              {unreadCount > 0 && <span className="nav-count">{unreadCount}</span>}
            </button>
            <button
              type="button"
              className={`main-tab ${activeTab === 'profile' ? 'active' : ''}`}
              onClick={() => setActiveTab('profile')}
            >
              <UserIcon size={15} />
              <span>Profile</span>
            </button>
          </nav>

          {!online && (
            <span className="offline-pill">
              <WifiOff size={13} />
              <span>Offline</span>
            </span>
          )}
        </div>
      </header>

      <main className="main-container">
        {notice && (
          <div className={`toast toast-${notice.kind} no-print`} role="status">
            <span>{notice.text}</span>
            <button
              type="button"
              className="toast-close"
              onClick={() => setNotice(null)}
              aria-label="Dismiss notification"
            >
              ×
            </button>
          </div>
        )}

        {activeTab === 'home' && (
          <HomeScreen
            profile={profile}
            timetables={savedTimetables}
            unreadCount={unreadCount}
            online={online}
            loading={loadingCloud}
            onNewTimetable={startNewTimetable}
            onOpenTimetable={openSavedTimetable}
            onOpenAllTimetables={() => setActiveTab('timetables')}
            onOpenNotifications={() => setActiveTab('notifications')}
          />
        )}

        {activeTab === 'create' && (
          <div>
            <div className="builder-steps no-print">
              <div className="segmented-toggle" role="tablist">
                <button
                  type="button"
                  className={createSubTab === 'quick' ? 'active' : ''}
                  onClick={() => setCreateSubTab('quick')}
                >
                  1. Quick Setup
                </button>
                <button
                  type="button"
                  className={createSubTab === 'customize' ? 'active' : ''}
                  onClick={() => setCreateSubTab('customize')}
                >
                  2. Customize
                </button>
                <button
                  type="button"
                  className={createSubTab === 'timetable' ? 'active' : ''}
                  onClick={() => {
                    if (quickInputDirty) {
                      handleQuickGenerate();
                    } else if (!result) {
                      if (
                        state.classes.length === 0 ||
                        state.subjects.length === 0 ||
                        state.staff.length === 0
                      ) {
                        notify('info', 'Enter your timetable details in Quick Setup first.');
                        setCreateSubTab('quick');
                      } else {
                        runGenerate(state);
                      }
                    } else {
                      setCreateSubTab('timetable');
                    }
                  }}
                >
                  3. Timetable
                </button>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setConfirmResetOpen(true)}
              >
                Clear Form
              </button>
            </div>

            {createSubTab === 'quick' && (
              <QuickSetupPanel
                input={quickInput}
                onChange={handleQuickInputChange}
                onGenerate={handleQuickGenerate}
                onApplyOnly={handleQuickApplyOnly}
              />
            )}

            {createSubTab === 'customize' && (
              <CustomizePanel
                state={state}
                onChange={setState}
                onGenerate={handleCustomizeGenerate}
                onNotify={notify}
              />
            )}

            {createSubTab === 'timetable' && result && (
              <TimetableView
                state={state}
                result={result}
                onRegenerate={handleCustomizeGenerate}
                onAutoBalanceAndRegenerate={handleAutoBalanceAndRegenerate}
                onOpenCustomize={() => setCreateSubTab('customize')}
                onSaveToCloud={handleSaveToCloud}
                saving={savingToCloud}
                isSaved={Boolean(activeTimetableId)}
              />
            )}
          </div>
        )}

        {activeTab === 'timetables' && (
          <SavedTimetablesScreen
            timetables={savedTimetables}
            loading={loadingCloud}
            onNew={startNewTimetable}
            onOpen={openSavedTimetable}
            onToggleFavorite={(item) => void handleToggleFavorite(item)}
            onDelete={handleDeleteSaved}
          />
        )}

        {activeTab === 'notifications' && (
          <NotificationsScreen
            notifications={notifications}
            loading={loadingCloud}
            onMarkRead={(id) => void handleMarkNotifRead(id)}
            onMarkAllRead={() => void handleMarkAllNotifRead()}
            onDelete={(id) => void handleDeleteNotif(id)}
          />
        )}

        {activeTab === 'profile' && (
          <ProfileScreen
            key={`${profile.id}-${profile.updated_at}`}
            profile={profile}
            onProfileChange={setProfile}
            onThemeChange={setThemeMode}
            onLogout={handleLogout}
            onAccountDeleted={() => {
              notify('info', 'Your account has been permanently deleted.');
            }}
            onNotify={notify}
          />
        )}
      </main>

      {/* Floating Action Button on Home & Saved */}
      {(activeTab === 'home' || activeTab === 'timetables') && (
        <button
          type="button"
          className="fab no-print"
          onClick={startNewTimetable}
          aria-label="Create new timetable"
        >
          <Plus size={24} />
        </button>
      )}

      {/* Mobile Bottom Navigation Bar */}
      <nav className="bottom-nav no-print" aria-label="Bottom navigation">
        {(
          [
            { id: 'home', label: 'Home', icon: Home },
            { id: 'create', label: 'Create', icon: PlusCircle },
            { id: 'timetables', label: 'Saved', icon: CalendarDays },
            { id: 'notifications', label: 'Alerts', icon: Bell, badge: unreadCount },
            { id: 'profile', label: 'Profile', icon: UserIcon },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              className={`bottom-nav-item ${active ? 'active' : ''}`}
              onClick={() => setActiveTab(item.id)}
            >
              <span className="bnav-icon-wrap">
                <Icon size={21} strokeWidth={active ? 2.4 : 1.9} />
                {'badge' in item && item.badge > 0 && (
                  <span className="bnav-badge">{item.badge > 9 ? '9+' : item.badge}</span>
                )}
              </span>
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      <ConfirmDialog
        open={confirmResetOpen}
        title="Clear timetable form?"
        description="This clears your current unsaved inputs. Saved timetables in your account are not affected."
        confirmLabel="Clear Form"
        danger
        onCancel={() => setConfirmResetOpen(false)}
        onConfirm={() => {
          startNewTimetable();
          setConfirmResetOpen(false);
          notify('info', 'Form cleared.');
        }}
      />
    </div>
  );
}

export default App;
