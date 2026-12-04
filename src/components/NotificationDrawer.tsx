import React from 'react';
import { Bell, CheckCheck, X } from 'lucide-react';
import type { NotificationItem } from '../types.ts';
import { formatRelativeTime } from '../lib/api.ts';

interface NotificationDrawerProps {
  open: boolean;
  notifications: NotificationItem[];
  onClose: () => void;
  onMarkRead: (id: number) => void;
  onMarkAllRead: () => void;
}

export const NotificationDrawer: React.FC<NotificationDrawerProps> = ({
  open,
  notifications,
  onClose,
  onMarkRead,
  onMarkAllRead,
}) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/40 backdrop-blur-xs">
      <div className="w-full max-w-md bg-white dark:bg-slate-900 h-full border-l border-slate-200 dark:border-slate-800 flex flex-col shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-emerald-600" />
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              Notifications
            </h3>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onMarkAllRead}
              className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              Mark all read
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              aria-label="Close notifications"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
          {notifications.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              No notifications yet.
            </div>
          ) : (
            notifications.map((n) => (
              <div
                key={n.id}
                className={`px-5 py-4 transition-colors ${
                  n.is_read ? 'opacity-70' : 'bg-emerald-50/35 dark:bg-emerald-950/15'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      <span
                        className={
                          n.severity === 'critical'
                            ? 'text-red-600 font-semibold'
                            : n.severity === 'warning'
                            ? 'text-amber-600 font-semibold'
                            : n.severity === 'success'
                            ? 'text-emerald-600 font-semibold'
                            : 'text-slate-600 dark:text-slate-300 font-semibold'
                        }
                      >
                        {n.severity.toUpperCase()}
                      </span>
                      {' · '}
                      {formatRelativeTime(n.created_at)}
                    </p>
                    <h4 className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
                      {n.title}
                    </h4>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {n.message}
                    </p>
                  </div>
                  {!n.is_read && (
                    <button
                      type="button"
                      onClick={() => onMarkRead(n.id)}
                      className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline shrink-0 cursor-pointer"
                    >
                      Mark read
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
