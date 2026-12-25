// Native Android (Capacitor LocalNotifications) + Web Dual-Mode Notification & Alarm Service
import { LocalNotifications } from '@capacitor/local-notifications';
import type { MedicineReminder } from '../types';
import { normalizeToMinutes } from '../utils/timeUtils';

const REMIND_LATER_KEY = 'quicklife_notification_remind_later';

const CHANNEL_MAIN_ALARM = 'quicklife_medicine_alarms_v1';
const CHANNEL_PRE_REMINDER = 'quicklife_pre_reminders_v1';

class NotificationService {
  private lastKnownPermission: boolean = false;
  private channelsInitialized: boolean = false;

  constructor() {
    if (typeof window !== 'undefined' && !this.isNativePlatform() && 'Notification' in window) {
      this.lastKnownPermission = Notification.permission === 'granted';
    }
  }

  public isNativePlatform(): boolean {
    if (typeof window === 'undefined') return false;
    return Boolean(
      (window as any).Capacitor?.isNativePlatform?.() ||
        window.location.protocol === 'capacitor:'
    );
  }

  /**
   * Synchronous cached check (use checkPermissionAsync for live OS-accurate status)
   */
  public checkPermission(): boolean {
    if (typeof window === 'undefined') return false;
    if (!this.isNativePlatform() && 'Notification' in window) {
      this.lastKnownPermission = Notification.permission === 'granted';
    }
    return this.lastKnownPermission;
  }

  /**
   * Live OS-accurate permission check for both Android APK and Web Browser
   */
  public async checkPermissionAsync(): Promise<boolean> {
    if (typeof window === 'undefined') return false;

    if (this.isNativePlatform()) {
      try {
        const status = await LocalNotifications.checkPermissions();
        const granted = status.display === 'granted';
        this.lastKnownPermission = granted;
        if (granted) {
          localStorage.removeItem(REMIND_LATER_KEY);
        }
        return granted;
      } catch (err) {
        console.warn('Native checkPermissions failed:', err);
        return this.lastKnownPermission;
      }
    }

    if ('Notification' in window) {
      const granted = Notification.permission === 'granted';
      this.lastKnownPermission = granted;
      if (granted) {
        localStorage.removeItem(REMIND_LATER_KEY);
      }
      return granted;
    }

    return false;
  }

  public async getPermissionStatusAsync(): Promise<'granted' | 'denied' | 'prompt' | 'unsupported'> {
    if (typeof window === 'undefined') return 'unsupported';

    if (this.isNativePlatform()) {
      try {
        const status = await LocalNotifications.checkPermissions();
        if (status.display === 'granted') return 'granted';
        if (status.display === 'denied') return 'denied';
        return 'prompt';
      } catch {
        return 'unsupported';
      }
    }

    if (!('Notification' in window)) return 'unsupported';
    if (Notification.permission === 'granted') return 'granted';
    if (Notification.permission === 'denied') return 'denied';
    return 'prompt';
  }

  public getPermissionStatus(): NotificationPermission | 'unsupported' {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return 'unsupported';
    }
    return Notification.permission;
  }

  public markPermissionGranted(): void {
    this.lastKnownPermission = true;
    if (typeof window !== 'undefined') {
      localStorage.removeItem(REMIND_LATER_KEY);
    }
  }

  /**
   * Create high-priority Android Notification Channels so alarms ring and show on Lock Screen
   */
  public async ensureChannels(): Promise<void> {
    if (!this.isNativePlatform() || this.channelsInitialized) return;

    try {
      await LocalNotifications.createChannel({
        id: CHANNEL_MAIN_ALARM,
        name: 'ওষুধের অ্যালার্ম (Medicine Alarms)',
        description: 'সঠিক সময়ে ওষুধ খাওয়ার জরুরি অ্যালার্ম ও রিংটোন',
        importance: 5, // MAX importance (heads-up + sound + lockscreen)
        visibility: 1, // PUBLIC on lock screen
        vibration: true,
        lights: true,
        lightColor: '#E11D48',
      });

      await LocalNotifications.createChannel({
        id: CHANNEL_PRE_REMINDER,
        name: 'আগাম রিমাইন্ডার (10-Min Pre-Alerts)',
        description: 'ওষুধ খাওয়ার ১০ মিনিট আগে আগাম সতর্কবার্তা',
        importance: 4, // HIGH importance
        visibility: 1,
        vibration: true,
        lights: true,
        lightColor: '#F59E0B',
      });

      this.channelsInitialized = true;
    } catch (err) {
      console.warn('Create notification channels error:', err);
    }
  }

  public async requestPermission(): Promise<boolean> {
    if (typeof window === 'undefined') return false;

    if (this.isNativePlatform()) {
      try {
        await this.ensureChannels();
        const result = await LocalNotifications.requestPermissions();
        const granted = result.display === 'granted';
        this.lastKnownPermission = granted;
        if (granted) {
          localStorage.removeItem(REMIND_LATER_KEY);
        }
        return granted;
      } catch (err) {
        console.warn('Native requestPermissions error:', err);
        return false;
      }
    }

    if ('Notification' in window && typeof Notification.requestPermission === 'function') {
      try {
        const permission = await Notification.requestPermission();
        const granted = permission === 'granted';
        this.lastKnownPermission = granted;
        if (granted) {
          localStorage.removeItem(REMIND_LATER_KEY);
        }
        return granted;
      } catch (err) {
        console.warn('Web Notification permission request error:', err);
        return false;
      }
    }

    return false;
  }

  /**
   * Check if user asked to be reminded later and 2 hours haven't passed yet
   */
  public isRemindLaterActive(): boolean {
    try {
      const stored = localStorage.getItem(REMIND_LATER_KEY);
      if (!stored) return false;
      const expireTime = parseInt(stored, 10);
      if (isNaN(expireTime)) return false;
      if (Date.now() < expireTime) {
        return true;
      }
      localStorage.removeItem(REMIND_LATER_KEY);
      return false;
    } catch {
      return false;
    }
  }

  /**
   * Postpone permission reminder popup for 2 hours
   */
  public setRemindLater(hours: number = 2) {
    try {
      const expireTime = Date.now() + hours * 60 * 60 * 1000;
      localStorage.setItem(REMIND_LATER_KEY, expireTime.toString());
    } catch (e) {
      console.warn('Could not store remind later preference:', e);
    }
  }

  private getMealLabel(mealTime: string): string {
    if (mealTime === 'before') return 'খাওয়ার আগে';
    if (mealTime === 'after') return 'খাওয়ার পরে';
    if (mealTime === 'with') return 'খাবারের সাথে';
    return mealTime || '';
  }

  /**
   * Schedule all enabled medicine alarms natively on Android OS so they fire even when app is closed or phone is locked.
   */
  public async syncMedicineAlarms(medicines: MedicineReminder[]): Promise<void> {
    if (!this.isNativePlatform()) return;

    try {
      const granted = await this.checkPermissionAsync();
      if (!granted) return;

      await this.ensureChannels();

      // Cancel previously scheduled QuickLife medicine notifications
      const pending = await LocalNotifications.getPending();
      if (pending.notifications && pending.notifications.length > 0) {
        const toCancel = pending.notifications
          .filter((n) => n.id >= 10000 && n.id < 99999)
          .map((n) => ({ id: n.id }));
        if (toCancel.length > 0) {
          await LocalNotifications.cancel({ notifications: toCancel });
        }
      }

      const notificationsToSchedule: any[] = [];
      let idxCounter = 0;

      for (const med of medicines) {
        if (!med.isEnabled) continue;
        const allTimes = med.times && med.times.length > 0 ? med.times : med.time ? [med.time] : [];
        const mealLabel = this.getMealLabel(med.mealTime);

        for (const timeStr of allTimes) {
          const totalMinutes = normalizeToMinutes(timeStr);
          if (totalMinutes === null) continue;

          idxCounter++;
          const mainId = 10000 + idxCounter;
          const preId = 50000 + idxCounter;

          const mainHour = Math.floor(totalMinutes / 60);
          const mainMinute = totalMinutes % 60;

          const preTotalMinutes = (totalMinutes - 10 + 1440) % 1440;
          const preHour = Math.floor(preTotalMinutes / 60);
          const preMinute = preTotalMinutes % 60;

          // 1. 10-Minute Pre-Reminder
          notificationsToSchedule.push({
            id: preId,
            title: `⏰ আর ১০ মিনিট পর ওষুধ খাওয়ার সময়!`,
            body: `${med.medicineName} (${med.dosage || '১ ডোজ'})${mealLabel ? ` • ${mealLabel}` : ''}। পানি ও ওষুধ প্রস্তুত রাখুন।`,
            channelId: CHANNEL_PRE_REMINDER,
            schedule: {
              on: { hour: preHour, minute: preMinute },
              allowWhileIdle: true,
            },
            autoCancel: true,
          });

          // 2. Exact-Time Main Alarm
          notificationsToSchedule.push({
            id: mainId,
            title: `🔔 ওষুধ খাওয়ার সময় হয়েছে!`,
            body: `এখনই ${med.medicineName} (${med.dosage || '১ ডোজ'})${mealLabel ? ` • ${mealLabel}` : ''} সেবন করুন।`,
            channelId: CHANNEL_MAIN_ALARM,
            schedule: {
              on: { hour: mainHour, minute: mainMinute },
              allowWhileIdle: true,
            },
            autoCancel: true,
          });
        }
      }

      if (notificationsToSchedule.length > 0) {
        await LocalNotifications.schedule({ notifications: notificationsToSchedule });
      }
    } catch (err) {
      console.warn('Failed to sync native medicine alarms:', err);
    }
  }

  // Immediate 10-Minute Advance Pre-Reminder Notification (Foreground / Web)
  public async showPreAlarmNotification(medicineName: string, dosage: string, mealTime: string, medicineId?: string) {
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      try {
        navigator.vibrate([250, 100, 250]);
      } catch {
        // ignore
      }
    }

    const mealLabel = this.getMealLabel(mealTime);
    const title = `⏰ আর ১০ মিনিট পর ওষুধ খাওয়ার সময়!`;
    const body = `${medicineName} (${dosage || '১ ডোজ'})${mealLabel ? ` • ${mealLabel}` : ''}। অনুগ্রহ করে পানি ও ওষুধ প্রস্তুত রাখুন।`;

    if (this.isNativePlatform()) {
      try {
        const granted = await this.checkPermissionAsync();
        if (!granted) return;
        await this.ensureChannels();
        await LocalNotifications.schedule({
          notifications: [
            {
              id: Math.floor(100000 + Math.random() * 800000),
              title,
              body,
              channelId: CHANNEL_PRE_REMINDER,
              schedule: { at: new Date(Date.now() + 200), allowWhileIdle: true },
              autoCancel: true,
            },
          ],
        });
      } catch (err) {
        console.warn('Native pre-alarm notification failed:', err);
      }
      return;
    }

    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
      try {
        const notification = new Notification(title, {
          body,
          icon: '/favicon.svg',
          badge: '/favicon.svg',
          tag: medicineId ? `med_pre_alarm_${medicineId}` : 'quicklife_pre_alarm',
          requireInteraction: false,
          silent: false,
        });

        notification.onclick = () => {
          window.focus();
          notification.close();
        };
      } catch (err) {
        console.warn('Pre-alarm notification failed:', err);
      }
    }
  }

  // Immediate Exact-Time Main Alarm Notification (Foreground / Web)
  public async showAlarmNotification(medicineName: string, dosage: string, mealTime: string, medicineId?: string) {
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      try {
        navigator.vibrate([800, 300, 800, 300, 1500]);
      } catch {
        // ignore
      }
    }

    const mealLabel = this.getMealLabel(mealTime);
    const title = `🔔 ওষুধ খাওয়ার সময় হয়েছে!`;
    const body = `এখনই ${medicineName} (${dosage || '১ ডোজ'})${mealLabel ? ` • ${mealLabel}` : ''} সেবন করুন।`;

    if (this.isNativePlatform()) {
      try {
        const granted = await this.checkPermissionAsync();
        if (!granted) return;
        await this.ensureChannels();
        await LocalNotifications.schedule({
          notifications: [
            {
              id: Math.floor(100000 + Math.random() * 800000),
              title,
              body,
              channelId: CHANNEL_MAIN_ALARM,
              schedule: { at: new Date(Date.now() + 200), allowWhileIdle: true },
              autoCancel: true,
            },
          ],
        });
      } catch (err) {
        console.warn('Native alarm notification failed:', err);
      }
      return;
    }

    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
      try {
        const notification = new Notification(title, {
          body,
          icon: '/favicon.svg',
          badge: '/favicon.svg',
          tag: medicineId ? `med_alarm_${medicineId}` : 'quicklife_alarm',
          requireInteraction: true,
          silent: false,
        });

        notification.onclick = () => {
          window.focus();
          notification.close();
        };
      } catch (err) {
        console.warn('Native notification failed:', err);
      }
    }
  }
}

export const notificationService = new NotificationService();
