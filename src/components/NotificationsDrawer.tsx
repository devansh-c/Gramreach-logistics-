import { useState } from 'react';
import { Bell, CheckCheck, Package, Truck, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  markAllNotificationsRead,
  markNotificationRead,
  upsertCustomerProfile,
} from '../lib/firestoreService';

export function NotificationsDrawer() {
  const {
    user,
    profile,
    notifications,
    unreadNotificationsCount,
    showNotificationsDrawer,
    setShowNotificationsDrawer,
    openTrackShipment,
    showToast,
    refreshProfile,
  } = useApp();

  const [permissionState, setPermissionState] = useState<string>(
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  );

  if (!showNotificationsDrawer) return null;

  const handleEnableBrowserAlerts = async () => {
    if (typeof Notification === 'undefined') {
      showToast('Browser push notifications are not supported in this browser.', 'info');
      return;
    }
    const result = await Notification.requestPermission();
    setPermissionState(result);
    if (result === 'granted' && user && profile) {
      await upsertCustomerProfile(user.uid, {
        fullName: profile.fullName,
        mobile: profile.mobile,
        email: profile.email,
        photoUrl: profile.photoUrl,
        notificationsEnabled: true,
      });
      await refreshProfile();
      showToast('Shipment notifications enabled.', 'success');
    } else if (result === 'denied') {
      showToast('Notifications blocked in browser settings.', 'info');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-[#022C22]/45 backdrop-blur-sm">
      <div
        className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl"
        role="dialog"
        aria-label="Notifications"
      >
        <div className="flex items-center justify-between border-b border-[#E2EAE5] px-5 py-4">
          <div>
            <h2 className="font-display text-lg font-bold text-[#0F1F18]">Notifications</h2>
            <p className="text-xs text-[#52685D]">
              {unreadNotificationsCount > 0
                ? `${unreadNotificationsCount} unread update${unreadNotificationsCount > 1 ? 's' : ''}`
                : 'All caught up'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {unreadNotificationsCount > 0 && (
              <button
                type="button"
                onClick={() => markAllNotificationsRead(notifications)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-[#16A34A] hover:bg-[#ECFDF5]"
              >
                <CheckCheck className="h-4 w-4" />
                Mark all read
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowNotificationsDrawer(false)}
              aria-label="Close notifications"
              className="flex h-10 w-10 items-center justify-center rounded-xl text-[#4A6156] hover:bg-[#EEF3F0]"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Browser Push Opt-In Bar */}
        {permissionState === 'default' && (
          <div className="flex items-center justify-between gap-3 border-b border-[#E2EAE5] bg-[#ECFDF5] px-5 py-3">
            <div className="text-xs text-[#064E3B]">
              <p className="font-semibold">Instant delivery alerts</p>
              <p className="text-[#2D5A47]">Get notified when pickup is assigned or out for delivery.</p>
            </div>
            <button
              type="button"
              onClick={handleEnableBrowserAlerts}
              className="min-h-[38px] shrink-0 rounded-lg bg-[#064E3B] px-3 text-xs font-semibold text-white hover:bg-[#022C22]"
            >
              Enable
            </button>
          </div>
        )}

        <div className="flex-1 overflow-y-auto divide-y divide-[#EEF3F0]">
          {notifications.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EEF3F0] text-[#064E3B]">
                <Bell className="h-5 w-5" />
              </div>
              <p className="mt-4 font-display text-sm font-bold text-[#0F1F18]">
                No notifications yet
              </p>
              <p className="mt-1 text-xs text-[#52685D]">
                Booking confirmations, pickup alerts, hub scans, and delivery updates will appear here.
              </p>
            </div>
          ) : (
            notifications.map((n) => {
              const timeStr = n.createdAt?.toDate
                ? n.createdAt.toDate().toLocaleString('en-IN', {
                    day: 'numeric',
                    month: 'short',
                    hour: '2-digit',
                    minute: '2-digit',
                  })
                : 'Just now';

              return (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => {
                    if (!n.isRead) markNotificationRead(n.id);
                    if (n.awbNumber) {
                      openTrackShipment(n.awbNumber);
                      setShowNotificationsDrawer(false);
                    }
                  }}
                  className={`flex w-full items-start gap-3.5 px-5 py-4 text-left transition-colors hover:bg-[#F7F9F8] ${
                    !n.isRead ? 'bg-[#F4FBF7]' : 'bg-white'
                  }`}
                >
                  <div
                    className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                      !n.isRead ? 'bg-[#16A34A] text-white' : 'bg-[#EEF3F0] text-[#064E3B]'
                    }`}
                  >
                    {n.eventType === 'out_for_delivery' || n.eventType === 'in_transit' ? (
                      <Truck className="h-4 w-4" />
                    ) : (
                      <Package className="h-4 w-4" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="truncate text-sm font-semibold text-[#0F1F18]">{n.title}</p>
                      <span className="shrink-0 text-[11px] text-[#6C8277]">{timeStr}</span>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-[#4A6156]">{n.message}</p>
                    {n.awbNumber && (
                      <p className="mt-1.5 font-mono text-[11px] font-medium text-[#064E3B]">
                        AWB {n.awbNumber} · Tap to track
                      </p>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
