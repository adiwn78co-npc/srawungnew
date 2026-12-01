import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../../context/AuthContext.js';
import { useOrganizationSettings } from '../../lib/organizationSettings.js';
import { api } from '../../lib/api.js';
import { AttendanceSystemBundle } from '../../types/index.js';
import {
  LayoutDashboard,
  Layers,
  CheckSquare,
  Calendar,
  Users,
  History,
  ClipboardCheck,
  ContactRound,
  Clock,
  Smartphone,
  Wallet,
  Package,
  ChevronDown,
  ChevronRight,
  X,
} from 'lucide-react';

function formatClockTimeHMS(isoOrTime?: string): string {
  if (!isoOrTime) return '--:--:--';
  if (/^\d{2}:\d{2}:\d{2}/.test(isoOrTime)) return isoOrTime;
  const d = new Date(isoOrTime);
  if (isNaN(d.getTime())) return isoOrTime;
  return d.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

function formatLiveDurationHMS(startIso?: string, endIso?: string, nowMs?: number): string {
  if (!startIso) return '00:00:00';
  const startMs = new Date(startIso).getTime();
  const targetEndMs = endIso ? new Date(endIso).getTime() : nowMs || Date.now();
  if (isNaN(startMs) || isNaN(targetEndMs) || targetEndMs <= startMs) {
    return '00:00:00';
  }
  const totalSeconds = Math.floor((targetEndMs - startMs) / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
}

export type NavTab =
  | 'dashboard'
  | 'calendar'
  | 'attendance'
  | 'employee-profile'
  | 'work-recap'
  | 'programs'
  | 'participants'
  | 'monitoring-tools'
  | 'my-tors'
  | 'finance'
  | 'inventory-overview'
  | 'inventory-register'
  | 'inventory-reports'
  | 'approvals'
  | 'users'
  | 'audit';

interface SidebarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  pendingApprovalsCount: number;
  monitoringFollowUpCount?: number;
  canAccessApprovalMenu?: boolean;
  approvalMenuLabel?: string;
  isMobileDrawerOpen?: boolean;
  onCloseMobileDrawer?: () => void;
  showBackToMobileQuickMode?: boolean;
  onBackToMobileQuickMode?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  pendingApprovalsCount,
  monitoringFollowUpCount = 0,
  canAccessApprovalMenu = false,
  approvalMenuLabel = 'Your Next Steps',
  isMobileDrawerOpen = false,
  onCloseMobileDrawer,
  showBackToMobileQuickMode = false,
  onBackToMobileQuickMode,
}) => {
  const { currentUser, isAdmin, isSystemAdmin } = useAuth();
  const { sidebarBrandName, sidebarSubtitle } = useOrganizationSettings();

  const [attendanceBundle, setAttendanceBundle] = useState<AttendanceSystemBundle | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const lockedTodayDate = new Date(nowMs).toISOString().slice(0, 10);

  const isInventoryActive =
    activeTab === 'inventory-overview' ||
    activeTab === 'inventory-register' ||
    activeTab === 'inventory-reports';
  const [inventoryExpanded, setInventoryExpanded] = useState<boolean>(isInventoryActive);

  useEffect(() => {
    if (isInventoryActive) {
      setInventoryExpanded(true);
    }
  }, [isInventoryActive]);

  // Real-time 1-second ticker connected to Your Contribution (display-only; never auto-clocks out)
  useEffect(() => {
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Load authoritative attendance state from backend & keep synced across navigation/focus/events
  useEffect(() => {
    if (!currentUser?.id) {
      setAttendanceBundle(null);
      return;
    }

    let mounted = true;
    const fetchLatestBundle = () => {
      api
        .getAttendanceSystem()
        .then((data) => {
          if (mounted && data) setAttendanceBundle(data);
        })
        .catch(() => {
          // ignore silent background fetch error
        });
    };

    fetchLatestBundle();

    const handleBundleUpdate = (e: Event) => {
      const customEvt = e as CustomEvent<AttendanceSystemBundle>;
      if (customEvt.detail) {
        setAttendanceBundle(customEvt.detail);
      }
    };

    const handleVisibilityOrOnline = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        fetchLatestBundle();
      }
    };

    window.addEventListener('wijna-attendance-bundle-updated', handleBundleUpdate);
    window.addEventListener('online', handleVisibilityOrOnline);
    document.addEventListener('visibilitychange', handleVisibilityOrOnline);
    return () => {
      mounted = false;
      window.removeEventListener('wijna-attendance-bundle-updated', handleBundleUpdate);
      window.removeEventListener('online', handleVisibilityOrOnline);
      document.removeEventListener('visibilitychange', handleVisibilityOrOnline);
    };
  }, [currentUser?.id, activeTab]);

  // Prioritaskan sesi Clock In yang masih AKTIF (belum Clock Out) lintas tanggal/midnight
  const myActiveClockSession = useMemo(() => {
    if (!attendanceBundle || !Array.isArray(attendanceBundle.records) || !currentUser) {
      return undefined;
    }
    const openSessions = attendanceBundle.records.filter(
      (r) =>
        r &&
        r.userId === currentUser.id &&
        Boolean(r.clockInTime) &&
        !String(r.clockInTime).startsWith('0000-00-00') &&
        (!r.clockOutTime || String(r.clockOutTime).startsWith('0000-00-00'))
    );
    if (openSessions.length === 0) return undefined;
    return [...openSessions].sort((a, b) =>
      String(b.clockInTime || '').localeCompare(String(a.clockInTime || ''))
    )[0];
  }, [attendanceBundle, currentUser]);

  const myTodayRecord = useMemo(() => {
    if (myActiveClockSession) return myActiveClockSession;
    if (!attendanceBundle || !Array.isArray(attendanceBundle.records) || !currentUser) {
      return undefined;
    }
    return attendanceBundle.records.find(
      (r) => r.userId === currentUser.id && r.date === lockedTodayDate
    );
  }, [myActiveClockSession, attendanceBundle, currentUser, lockedTodayDate]);

  const hasClockedIn = Boolean(myTodayRecord?.clockInTime);
  const hasClockedOut = Boolean(myTodayRecord?.clockOutTime);
  const liveClockNowStr = useMemo(
    () =>
      new Date(nowMs).toLocaleTimeString('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      }),
    [nowMs]
  );
  const liveDurationHms = useMemo(
    () =>
      formatLiveDurationHMS(
        myTodayRecord?.clockInTime,
        myTodayRecord?.clockOutTime,
        nowMs
      ),
    [myTodayRecord?.clockInTime, myTodayRecord?.clockOutTime, nowMs]
  );

  const navItems = [
    {
      id: 'dashboard' as NavTab,
      label: 'Your Progress',
      icon: LayoutDashboard,
      show: true,
    },
    {
      id: 'programs' as NavTab,
      label: 'Our Intervention',
      icon: Layers,
      show: true,
    },
    {
      id: 'participants' as NavTab,
      label: 'People We Reach & Serve',
      icon: ContactRound,
      show: true,
    },
    {
      id: 'monitoring-tools' as NavTab,
      label: 'Your Missions',
      icon: ClipboardCheck,
      badge: monitoringFollowUpCount > 0 ? monitoringFollowUpCount : undefined,
      show: true,
    },
    {
      id: 'finance' as NavTab,
      label: 'Finance & Budget',
      icon: Wallet,
      show:
        isSystemAdmin ||
        currentUser?.role === 'finance' ||
        currentUser?.role === 'director' ||
        currentUser?.role === 'program_manager' ||
        currentUser?.role === 'meal',
    },
    {
      id: 'approvals' as NavTab,
      label: approvalMenuLabel || 'Your Next Steps',
      icon: CheckSquare,
      badge: pendingApprovalsCount > 0 ? pendingApprovalsCount : undefined,
      show: canAccessApprovalMenu,
    },
    {
      id: 'calendar' as NavTab,
      label: 'Calendar',
      icon: Calendar,
      show: true,
    },
    {
      id: 'users' as NavTab,
      label: 'System Organisator',
      icon: Users,
      show: isAdmin || isSystemAdmin || Boolean(currentUser?.permissions?.canManageUsers),
    },
    {
      id: 'audit' as NavTab,
      label: 'Our Journey',
      icon: History,
      show: true,
    },
  ];

  const isAttendanceActive = activeTab === 'attendance';

  const sidebarContent = (
    <aside className="w-60 shrink-0 bg-[#F7F7F5] text-[#37352F] h-full sm:h-screen overflow-y-auto flex flex-col border-r border-[#EAEAEA] select-none print:hidden">
      {/* Brand & Organization Header - Centralized via System Organisator */}
      <div className="p-4 border-b border-[#EAEAEA] flex items-center justify-between gap-2">
        <div className="overflow-hidden min-w-0">
          <h1
            className="font-semibold text-sm text-[#252525] tracking-tight leading-snug"
            title={sidebarBrandName}
          >
            {sidebarBrandName}
          </h1>
          {sidebarSubtitle && (
            <p
              className="text-[11px] font-medium text-[#787774] truncate mt-0.5"
              title={sidebarSubtitle}
            >
              {sidebarSubtitle}
            </p>
          )}
        </div>
        {onCloseMobileDrawer && (
          <button
            type="button"
            onClick={onCloseMobileDrawer}
            className="sm:hidden p-1.5 rounded-md text-[#787774] hover:text-[#252525] hover:bg-[#EAEAE8] cursor-pointer"
            title="Tutup Menu"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Quick Switch back to Simplified Mobile View when in Full Web Version on Mobile */}
      {showBackToMobileQuickMode && onBackToMobileQuickMode && (
        <div className="px-2.5 pt-2.5 sm:hidden">
          <button
            type="button"
            onClick={() => {
              onBackToMobileQuickMode();
              if (onCloseMobileDrawer) onCloseMobileDrawer();
            }}
            className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg bg-[#1F7A63] hover:bg-[#17614E] text-white text-xs font-semibold shadow-2xs transition-colors cursor-pointer"
          >
            <Smartphone className="w-3.5 h-3.5 shrink-0" />
            <span>Tampilan Ringkas Mobile</span>
          </button>
        </div>
      )}

      {/* Navigation Links */}
      <nav className="flex-1 px-2.5 py-3 space-y-0.5">
        {navItems
          .filter((item) => item.show)
          .map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <React.Fragment key={item.id}>
                <button
                  onClick={() => {
                    onSelectTab(item.id);
                    if (onCloseMobileDrawer) onCloseMobileDrawer();
                  }}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-md text-[14px] font-medium transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-[#EAEAE8] text-[#252525] font-semibold'
                      : 'text-[#5A5A58] hover:text-[#252525] hover:bg-[#EFEFEA]'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        isActive ? 'text-[#3867F5]' : 'text-[#787774]'
                      }`}
                    />
                    <span>{item.label}</span>
                  </div>
                  {item.badge !== undefined && (
                    <span
                      className={`text-xs px-2 py-0.5 rounded-full font-bold ${
                        isActive
                          ? 'bg-[#3867F5] text-white'
                          : 'bg-[#F28B24] text-white'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>

                {/* Inventory Collapsible Menu (placed after Finance & Budget or Monitoring Tools) */}
                {item.id === 'monitoring-tools' && (
                  <div className="pt-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        if (!inventoryExpanded) {
                          setInventoryExpanded(true);
                          if (!isInventoryActive) {
                            onSelectTab('inventory-overview');
                            if (onCloseMobileDrawer) onCloseMobileDrawer();
                          }
                        } else {
                          setInventoryExpanded(false);
                        }
                      }}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-md text-[14px] font-medium transition-colors cursor-pointer ${
                        isInventoryActive
                          ? 'bg-[#EAEAE8] text-[#252525] font-semibold'
                          : 'text-[#5A5A58] hover:text-[#252525] hover:bg-[#EFEFEA]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <Package
                          className={`w-4 h-4 shrink-0 ${
                            isInventoryActive ? 'text-[#3867F5]' : 'text-[#787774]'
                          }`}
                        />
                        <span>Inventory</span>
                      </div>
                      {inventoryExpanded ? (
                        <ChevronDown className="w-3.5 h-3.5 text-[#787774]" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5 text-[#787774]" />
                      )}
                    </button>

                    {inventoryExpanded && (
                      <div className="mt-0.5 ml-4 pl-2.5 border-l border-[#E2E2DE] space-y-0.5">
                        {(
                          [
                            { id: 'inventory-overview' as NavTab, label: 'Overview' },
                            { id: 'inventory-register' as NavTab, label: 'Asset Register' },
                            { id: 'inventory-reports' as NavTab, label: 'Reports' },
                          ] as const
                        ).map((sub) => {
                          const subActive = activeTab === sub.id;
                          return (
                            <button
                              key={sub.id}
                              type="button"
                              onClick={() => {
                                onSelectTab(sub.id);
                                if (onCloseMobileDrawer) onCloseMobileDrawer();
                              }}
                              className={`w-full text-left px-2.5 py-1.5 rounded-md text-[13px] transition-colors cursor-pointer ${
                                subActive
                                  ? 'bg-[#EAEAE8] text-[#252525] font-semibold'
                                  : 'text-[#5A5A58] hover:text-[#252525] hover:bg-[#EFEFEA]'
                              }`}
                            >
                              {sub.label}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </React.Fragment>
            );
          })}
      </nav>

      {/* Bottom Section: Your Contribution + Same-Tone Clock-In Notification & Real-Time Clock-In */}
      <div className="mt-auto p-2.5 border-t border-[#EAEAEA] space-y-1.5 bg-[#F7F7F5]">
        {/* Notification / Real-Time Clock-In Status with the Same Sidebar Tone */}
        <div
          onClick={() => {
            onSelectTab('attendance');
            if (onCloseMobileDrawer) onCloseMobileDrawer();
          }}
          className="px-3 py-2 rounded-md bg-[#EAEAE8] border border-[#E0E0DC] text-[#37352F] cursor-pointer hover:bg-[#E4E4E1] transition-colors"
        >
          {!hasClockedIn ? (
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-[11px] font-semibold text-[#252525]">
                  Silakan Clock In dahulu
                </span>
                <span className="w-1.5 h-1.5 rounded-full bg-[#3867F5] shrink-0" />
              </div>
              <div className="flex items-center justify-between text-[11px] text-[#5A5A58]">
                <span>Waktu Real-Time</span>
                <span className="font-mono font-semibold text-[#252525] tabular-nums">
                  {liveClockNowStr}
                </span>
              </div>
            </div>
          ) : (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-[#5A5A58]">
                <span>Waktu Clock In</span>
                <span className="font-mono font-semibold text-[#252525] tabular-nums">
                  {formatClockTimeHMS(myTodayRecord?.clockInTime)}
                </span>
              </div>
              <div className="flex items-center justify-between text-[11px] text-[#5A5A58]">
                <span>{hasClockedOut ? 'Durasi Selesai' : 'Durasi Real-Time'}</span>
                <span className="font-mono font-semibold text-[#3867F5] tabular-nums">
                  {liveDurationHms}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Your Contribution Button at the Bottom */}
        <button
          type="button"
          onClick={() => {
            onSelectTab('attendance');
            if (onCloseMobileDrawer) onCloseMobileDrawer();
          }}
          className={`w-full flex items-center justify-between px-3 py-2 rounded-md text-[14px] font-medium transition-colors cursor-pointer ${
            isAttendanceActive
              ? 'bg-[#EAEAE8] text-[#252525] font-semibold'
              : 'text-[#5A5A58] hover:text-[#252525] hover:bg-[#EFEFEA]'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <Clock
              className={`w-4 h-4 shrink-0 ${
                isAttendanceActive ? 'text-[#3867F5]' : 'text-[#787774]'
              }`}
            />
            <span>Your Contribution</span>
          </div>
          {!hasClockedIn && (
            <span className="w-2 h-2 rounded-full bg-[#3867F5] shrink-0" title="Belum Clock In" />
          )}
        </button>
      </div>
    </aside>
  );

  return (
    <>
      {/* Persistent Sidebar on PC / Desktop Web (sm and up) */}
      <div className="hidden sm:block sticky top-0 h-screen shrink-0">
        {sidebarContent}
      </div>

      {/* Responsive Slide-Over Drawer on Small Phone Screens (< sm) */}
      {isMobileDrawerOpen && (
        <div className="fixed inset-0 z-50 sm:hidden flex">
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-[1px]"
            onClick={onCloseMobileDrawer}
          />
          <div className="relative z-10 h-full flex">{sidebarContent}</div>
        </div>
      )}
    </>
  );
};

