import { githubSyncService } from './services/githubSyncService';
import React, { useState, useEffect, useRef } from 'react';
import { Navbar } from './components/Navbar';
import { BottomNav } from './components/BottomNav';
import type { ActiveTab } from './components/BottomNav';
import { HomeView } from './views/HomeView';
import { BloodHubView } from './views/BloodHubView';
import { HealthAlarmView } from './views/HealthAlarmView';
import { StudyHubView } from './views/StudyHubView';
import { AiToolsView } from './views/AiToolsView';
import { AdminDashboardView } from './views/AdminDashboardView';
import { LandingPageView } from './views/LandingPageView';
import { EmergencyModal } from './components/EmergencyModal';
import { AuthModal } from './components/AuthModal';
import { CompleteProfileModal } from './components/CompleteProfileModal';
import { UserProfileModal } from './components/UserProfileModal';
import { AdminLoginModal } from './components/AdminLoginModal';
import type { BloodDonor, PersonalEmergencyContact, MedicineReminder } from './types';
import { 
  getSavedBloodDonors, 
  saveBloodDonors, 
  getMyDonorProfile, 
  setMyDonorProfile, 
  getPersonalEmergencyContacts, 
  savePersonalEmergencyContacts, 
  getMedicineReminders, 
  saveMedicineReminders 
} from './utils/storage';
import { authService, type UserProfile } from './services/authService';
import { appUpdateService, type AppUpdateConfig } from './services/appUpdateService';
import { notificationService } from './services/notificationService';
import { AppUpdateModal } from './components/AppUpdateModal';
import { NotificationPermissionModal } from './components/NotificationPermissionModal';
import { alarmSoundManager } from './utils/audioAlarm';
import { normalizeToMinutes } from './utils/timeUtils';
import { Browser } from '@capacitor/browser';
import { BellRing, Square } from 'lucide-react';

export const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<ActiveTab>('home');
  const [isEmergencyModalOpen, setIsEmergencyModalOpen] = useState<boolean>(false);
  const [isLandingViewOpen, setIsLandingViewOpen] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('app') === '1' || window.location.hash === '#app') return false;
      if (params.get('landing') === '1' || window.location.hash === '#landing') return true;
      // If running inside native Android/iOS Capacitor wrapper, open App directly; otherwise on Web/Vercel show Landing Page
      const isNative = (window as any).Capacitor?.isNativePlatform?.();
      return !isNative;
    }
    return true;
  });

  // User Auth & Modals
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(() =>
    typeof window !== 'undefined' ? authService.getCurrentUser() : null
  );
  const [isAuthModalOpen, setIsAuthModalOpen] = useState<boolean>(false);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState<boolean>(false);
  const [isCompleteProfileModalOpen, setIsCompleteProfileModalOpen] = useState<boolean>(false);
  const [isAdminLoginModalOpen, setIsAdminLoginModalOpen] = useState<boolean>(false);
  const [isAdminViewOpen, setIsAdminViewOpen] = useState<boolean>(false);
  // Notification & Alarm Permission Prompt state (determined asynchronously via real OS check)
  const [isPermissionModalOpen, setIsPermissionModalOpen] = useState<boolean>(false);


  // Core Data States (initialized lazily from localStorage to avoid redundant mount renders)
  const [donors, setDonors] = useState<BloodDonor[]>(() =>
    typeof window !== 'undefined' ? getSavedBloodDonors() : []
  );
  const [myProfile, setMyProfileState] = useState<BloodDonor | null>(() =>
    typeof window !== 'undefined' ? getMyDonorProfile() : null
  );
  const [emergencyContacts, setEmergencyContacts] = useState<PersonalEmergencyContact[]>(() => {
    if (typeof window === 'undefined') return [];
    const u = authService.getCurrentUser();
    return getPersonalEmergencyContacts(u?.id);
  });
  const [medicines, setMedicines] = useState<MedicineReminder[]>(() =>
    typeof window !== 'undefined' ? getMedicineReminders() : []
  );

  // Active Ringing Alarm Notification state (supports multiple medicines at the same time)
  const [ringingMedicines, setRingingMedicines] = useState<MedicineReminder[]>([]);

  // In-App Auto Update state
  const [updateInfo, setUpdateInfo] = useState<{ hasUpdate: boolean; updateConfig: AppUpdateConfig }>({
    hasUpdate: false,
    updateConfig: appUpdateService.getConfig(),
  });

  // Load Initial Data & Cloud Sync
  useEffect(() => {
    githubSyncService.pullFromCloud();

    // Check real OS notification permission & sync native alarms
    const checkAndSyncNotifications = async () => {
      await notificationService.ensureChannels();
      const granted = await notificationService.checkPermissionAsync();
      if (granted) {
        setIsPermissionModalOpen(false);
        await notificationService.syncMedicineAlarms(getMedicineReminders());
      } else if (!notificationService.isRemindLaterActive()) {
        setIsPermissionModalOpen(true);
      }
    };
    checkAndSyncNotifications();

    // Subscribe for App Updates
    const unsubUpdate = appUpdateService.subscribe((info) => {
      setUpdateInfo(info);
    });

    const handleCloudSync = () => {
      setDonors(getSavedBloodDonors());
      setMyProfileState(getMyDonorProfile());
      setCurrentUser(authService.getCurrentUser());
      setUpdateInfo(appUpdateService.checkForUpdates());
    };

    window.addEventListener('ql_cloud_data_synced', handleCloudSync);

    // Real-time Cloud Sync & Permission Re-check on App Open, Visibility Change & Focus
    const handleFocusSync = () => {
      githubSyncService.pullFromCloud();
      setUpdateInfo(appUpdateService.checkForUpdates());
      checkAndSyncNotifications();
    };

    const handleVisibilityChange = () => {
      if (!document.hidden) {
        githubSyncService.pullFromCloud();
        setUpdateInfo(appUpdateService.checkForUpdates());
        checkAndSyncNotifications();
      }
    };

    window.addEventListener('focus', handleFocusSync);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    // Periodic Background Cloud Sync (Every 20 seconds)
    const syncInterval = setInterval(() => {
      githubSyncService.pullFromCloud();
    }, 20000);

    return () => {
      unsubUpdate();
      window.removeEventListener('ql_cloud_data_synced', handleCloudSync);
      window.removeEventListener('focus', handleFocusSync);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      clearInterval(syncInterval);
    };
  }, []);

  // Audio context warmup on first user interaction
  useEffect(() => {
    const unlockAudioAndNotification = () => {
      alarmSoundManager.initContext();
      if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'default') {
        Notification.requestPermission().catch(() => {});
      }
      window.removeEventListener('click', unlockAudioAndNotification);
      window.removeEventListener('touchstart', unlockAudioAndNotification);
    };

    window.addEventListener('click', unlockAudioAndNotification, { once: true });
    window.addEventListener('touchstart', unlockAudioAndNotification, { once: true });

    return () => {
      window.removeEventListener('click', unlockAudioAndNotification);
      window.removeEventListener('touchstart', unlockAudioAndNotification);
    };
  }, []);

  // Minute tracker refs to guarantee alarms fire exactly once per target minute without skipping
  const lastAlarmMinuteChecked = useRef<number | null>(null);
  const lastPreReminderMinuteChecked = useRef<number | null>(null);

  // Background Alarm Clock & 10-Minute Pre-Reminder Checker
  useEffect(() => {
    const checkAlarms = () => {
      const now = new Date();
      const currentMinuteOfDay = now.getHours() * 60 + now.getMinutes();

      // 1. Check 10-Minute Advance Pre-Reminder Notification
      const preTargetMinute = (currentMinuteOfDay + 10) % 1440;
      if (lastPreReminderMinuteChecked.current !== currentMinuteOfDay) {
        medicines.forEach(m => {
          if (!m.isEnabled) return;
          const allTimes = m.times && m.times.length > 0 ? m.times : (m.time ? [m.time] : []);
          const hasPreMatch = allTimes.some(t => {
            const parsed = normalizeToMinutes(t);
            return parsed !== null && parsed === preTargetMinute;
          });

          if (hasPreMatch) {
            notificationService.showPreAlarmNotification(
              m.medicineName,
              m.dosage || '১ ডোজ',
              m.mealTime,
              m.id
            );
          }
        });
        lastPreReminderMinuteChecked.current = currentMinuteOfDay;
      }

      // 2. Exact-Time Main Alarm Trigger (Supports multiple medicines scheduled at the same minute)
      if (lastAlarmMinuteChecked.current !== currentMinuteOfDay) {
        const matches = medicines.filter(m => {
          if (!m.isEnabled) return false;
          const allTimes = m.times && m.times.length > 0 ? m.times : (m.time ? [m.time] : []);
          return allTimes.some(t => {
            const parsed = normalizeToMinutes(t);
            return parsed !== null && parsed === currentMinuteOfDay;
          });
        });

        if (matches.length > 0 && ringingMedicines.length === 0) {
          setRingingMedicines(matches);

          // Native vibration and push notification for every matched medicine
          matches.forEach(m => {
            notificationService.showAlarmNotification(
              m.medicineName,
              m.dosage || '১ ডোজ',
              m.mealTime,
              m.id
            );
          });

          const primary = matches[0];
          const mode = primary.soundMode ?? ((primary as any).soundType === 'custom' ? 'custom' : 'default');
          if (mode === 'voice') {
            const combinedNames = matches.map(m => m.medicineName).join(' এবং ');
            alarmSoundManager.playVoiceAlarm(
              combinedNames,
              matches.length > 1 ? 'নির্ধারিত ডোজ' : primary.dosage,
              primary.mealTime,
              'bn',
              primary.voiceNote
            );
          } else if (mode === 'custom' && primary.customAudioData) {
            alarmSoundManager.playCustomAudio(primary.customAudioData);
          } else {
            alarmSoundManager.playDefaultAlarm();
          }
        }
        lastAlarmMinuteChecked.current = currentMinuteOfDay;
      }
    };

    // Run immediately and every 1000ms
    checkAlarms();
    const timer = setInterval(checkAlarms, 1000);

    return () => clearInterval(timer);
  }, [medicines, ringingMedicines]);

  // Stop Ringing Alarm
  const handleDismissAlarm = () => {
    alarmSoundManager.stopAlarm();
    setRingingMedicines([]);
  };

  // Handlers for Blood Donors
  const handleSaveMyProfile = (profile: BloodDonor) => {
    setMyProfileState(profile);
    setMyDonorProfile(profile);

    const updated = donors.filter(d => d.id !== profile.id && d.phone !== profile.phone);
    const newList = [profile, ...updated];
    setDonors(newList);
    saveBloodDonors(newList);

    if (currentUser) {
      const updatedUser = authService.updateProfile({
        name: profile.name,
        phone: profile.phone,
        bloodGroup: profile.bloodGroup,
        district: profile.district,
        upazila: profile.thana,
        isAvailableDonor: true,
        lastDonationDate: profile.lastDonationDate,
      });
      if (updatedUser) setCurrentUser(updatedUser);
    }
  };

  const handleDeleteMyProfile = () => {
    if (myProfile) {
      const updated = donors.filter(d => d.id !== myProfile.id && d.phone !== myProfile.phone);
      setDonors(updated);
      saveBloodDonors(updated);
    }
    setMyProfileState(null);
    setMyDonorProfile(null);

    if (currentUser) {
      const updatedUser = authService.updateProfile({
        isAvailableDonor: false,
      });
      if (updatedUser) setCurrentUser(updatedUser);
    }
  };

  // Handlers for Emergency Contacts
  const handleSaveEmergencyContacts = (contacts: PersonalEmergencyContact[]) => {
    setEmergencyContacts(contacts);
    savePersonalEmergencyContacts(contacts, currentUser?.id);
  };

  // Handlers for Medicines
  const handleSaveMedicines = (list: MedicineReminder[]) => {
    setMedicines(list);
    saveMedicineReminders(list);
    notificationService.syncMedicineAlarms(list);
  };

  // Auth Callbacks
  const handleLoginSuccess = (user: UserProfile) => {
    setCurrentUser(user);
    setEmergencyContacts(getPersonalEmergencyContacts(user.id));
    if (user.role === 'admin') {
      setIsAdminViewOpen(true);
    }
  };

  const handleAdminLoginSuccess = (adminUser: UserProfile) => {
    setCurrentUser(adminUser);
    setEmergencyContacts(getPersonalEmergencyContacts(adminUser.id));
    setIsAdminViewOpen(true);
  };

  const handleLogout = () => {
    authService.logout();
    setCurrentUser(null);
    setEmergencyContacts(getPersonalEmergencyContacts());
    setIsAdminViewOpen(false);
  };

  const handleOpenLandingPage = async () => {
    const isNative = typeof window !== 'undefined' && ((window as any).Capacitor?.isNativePlatform?.() || window.location.protocol === 'capacitor:');
    if (isNative) {
      // In native Android APK: open official link in phone's default external browser (Chrome, etc.)
      try {
        await Browser.open({ url: 'https://quicklife99.vercel.app' });
      } catch {
        window.open('https://quicklife99.vercel.app', '_system');
      }
    } else {
      setIsLandingViewOpen(true);
    }
  };

  if (isLandingViewOpen) {
    return (
      <div className="w-full min-h-screen overflow-y-auto overflow-x-hidden bg-slate-950 text-slate-100">
        <LandingPageView onLaunchWebApp={() => setIsLandingViewOpen(false)} />
      </div>
    );
  }

  return (
    <div className="h-screen h-[100dvh] w-full bg-slate-950 text-slate-100 overflow-hidden flex flex-col justify-between selection:bg-rose-500 selection:text-white">
      {/* Mobile Frame Container */}
      <div className="w-full max-w-md mx-auto flex-1 flex flex-col bg-slate-950 border-x border-slate-800/80 shadow-2xl relative h-full overflow-hidden">
        
        {/* Fixed Top Header (Takes exact height, never overlaps content) */}
        <header className="shrink-0 z-40 bg-slate-950">
          <Navbar
            currentUser={currentUser}
            onOpenAuthModal={() => setIsAuthModalOpen(true)}
            onOpenProfileModal={() => setIsProfileModalOpen(true)}
            onOpenEmergencyModal={() => setIsEmergencyModalOpen(true)}
            onOpenAdminLogin={() => setIsAdminLoginModalOpen(true)}
            onOpenLandingPage={handleOpenLandingPage}
          />
        </header>

        {/* Live Ringing Alarm Notification Overlay Banner */}
        {ringingMedicines.length > 0 && (
          <div className="fixed top-16 left-4 right-4 z-50 max-w-md mx-auto animate-bounce">
            <div className="rounded-2xl bg-gradient-to-r from-red-600 via-rose-600 to-amber-600 p-4 text-white shadow-2xl border-2 border-white/40 flex items-center justify-between gap-3">
              <div className="flex items-center space-x-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
                  <BellRing className="w-6 h-6 text-white animate-spin" />
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-amber-200">
                    ওষুধ খাওয়ার অ্যালার্ম বাজছে!
                  </div>
                  <div className="text-sm font-black truncate">
                    {ringingMedicines.map(m => m.medicineName).join(' + ')}
                  </div>
                  <div className="text-xs text-rose-100 truncate">
                    {ringingMedicines.length > 1
                      ? `${ringingMedicines.length}টি ওষুধ একসাথে নির্ধারিত`
                      : `${ringingMedicines[0].dosage} • ${ringingMedicines[0].times && ringingMedicines[0].times.length > 0 ? ringingMedicines[0].times.join(', ') : (ringingMedicines[0].time || '')}`}
                  </div>
                </div>
              </div>

              <button
                onClick={handleDismissAlarm}
                className="shrink-0 bg-white text-rose-700 hover:bg-slate-100 px-3.5 py-2 rounded-xl text-xs font-black shadow-lg flex items-center space-x-1 active:scale-95 transition"
              >
                <Square className="w-3.5 h-3.5 fill-rose-700" />
                <span>অ্যালার্ম বন্ধ</span>
              </button>
            </div>
          </div>
        )}

        {/* Main Content Area based on Active Tab or Admin View */}
        <main className="flex-1 overflow-y-auto px-4 pt-4 pb-8 text-left">
          {isAdminViewOpen ? (
            <AdminDashboardView onBackToApp={() => setIsAdminViewOpen(false)} />
          ) : (
            <>
              {activeTab === 'home' && (
                <HomeView
                  setActiveTab={setActiveTab}
                  medicines={medicines}
                  onOpenEmergencyModal={() => setIsEmergencyModalOpen(true)}
                  donorsCount={donors.length}
                  onOpenLandingPage={handleOpenLandingPage}
                />
              )}

              {activeTab === 'blood' && (
                <BloodHubView
                  donors={donors}
                  myProfile={myProfile}
                  currentUser={currentUser}
                  onRequireLogin={() => setIsAuthModalOpen(true)}
                  onSaveMyProfile={handleSaveMyProfile}
                  onDeleteMyProfile={handleDeleteMyProfile}
                />
              )}

              {activeTab === 'health' && (
                <HealthAlarmView
                  medicines={medicines}
                  onSaveMedicines={handleSaveMedicines}
                  emergencyContacts={emergencyContacts}
                  onSaveEmergencyContacts={handleSaveEmergencyContacts}
                  currentUser={currentUser}
                  onRequireLogin={() => setIsAuthModalOpen(true)}
                />
              )}


              {activeTab === 'study' && <StudyHubView currentUser={currentUser} onRequireLogin={() => setIsAuthModalOpen(true)} />}

              {activeTab === 'tools' && <AiToolsView currentUser={currentUser} onRequireLogin={() => setIsAuthModalOpen(true)} />}
            </>
          )}
        </main>

        {/* Fixed Bottom Navigation Dock (Always visible, elevated above system buttons) */}
        {!isAdminViewOpen && (
          <footer className="shrink-0 z-40 bg-slate-950">
            <BottomNav activeTab={activeTab} setActiveTab={setActiveTab} />
          </footer>
        )}

        {/* Modals */}
        <EmergencyModal
          isOpen={isEmergencyModalOpen}
          onClose={() => setIsEmergencyModalOpen(false)}
          personalContacts={emergencyContacts}
          currentUser={currentUser}
          onRequireLogin={() => setIsAuthModalOpen(true)}
          onOpenHealthTab={() => setActiveTab('health')}
        />

        <AuthModal
          isOpen={isAuthModalOpen}
          onClose={() => setIsAuthModalOpen(false)}
          onLoginSuccess={handleLoginSuccess}
        />


        {currentUser && (
          <CompleteProfileModal
            isOpen={isCompleteProfileModalOpen}
            user={currentUser as any}
            onCompleted={(updated) => {
              setCurrentUser(updated);
              setIsCompleteProfileModalOpen(false);

              if (updated.isAvailableDonor && updated.bloodGroup) {
                const donorEntry: BloodDonor = {
                  id: updated.id,
                  name: updated.name,
                  age: 25,
                  phone: updated.phone || '',
                  bloodGroup: updated.bloodGroup as any,
                  district: updated.district || 'ঢাকা',
                  thana: updated.upazila || 'গুলশান',
                  socialType: 'facebook',
                  socialLink: '',
                  lastDonationDate: updated.lastDonationDate || '',
                  notes: 'QuickLife রেজিস্টার্ড রক্তদাতা'
                };
                handleSaveMyProfile(donorEntry);
              }
            }}
            onSkip={() => setIsCompleteProfileModalOpen(false)}
          />
        )}

        {currentUser && (
          <UserProfileModal
            isOpen={isProfileModalOpen}
            onClose={() => setIsProfileModalOpen(false)}
            currentUser={currentUser}
            onProfileUpdated={(updated) => {
              setCurrentUser(updated);
              if (updated.isAvailableDonor && updated.bloodGroup) {
                const donorEntry: BloodDonor = {
                  id: updated.id,
                  name: updated.name,
                  age: myProfile?.age || 25,
                  phone: updated.phone || myProfile?.phone || '',
                  bloodGroup: updated.bloodGroup as any,
                  district: updated.district || 'ঢাকা',
                  thana: updated.upazila || 'গুলশান',
                  socialType: myProfile?.socialType || 'facebook',
                  socialLink: myProfile?.socialLink || '',
                  lastDonationDate: updated.lastDonationDate || '',
                  notes: myProfile?.notes || 'QuickLife রেজিস্টার্ড রক্তদাতা'
                };
                handleSaveMyProfile(donorEntry);
              } else if (!updated.isAvailableDonor && myProfile) {
                handleDeleteMyProfile();
              }
            }}
            onLogout={handleLogout}
          />
        )}

        <AdminLoginModal
          isOpen={isAdminLoginModalOpen}
          onClose={() => setIsAdminLoginModalOpen(false)}
          onAdminLoginSuccess={handleAdminLoginSuccess}
        />

        {/* In-App Auto Update Modal Popup */}
        <AppUpdateModal
          isOpen={updateInfo.hasUpdate && !appUpdateService.isDismissed(updateInfo.updateConfig.latestVersion)}
          updateConfig={updateInfo.updateConfig}
          onClose={() => setUpdateInfo(prev => ({ ...prev, hasUpdate: false }))}
          onOpenLandingPage={handleOpenLandingPage}
        />

        {/* First-Launch / 2-Hour Recurring Notification & Alarm Permission Modal */}
        <NotificationPermissionModal
          isOpen={isPermissionModalOpen}
          onClose={() => setIsPermissionModalOpen(false)}
          onPermissionGranted={() => {
            setIsPermissionModalOpen(false);
            notificationService.syncMedicineAlarms(medicines);
          }}
        />
      </div>
    </div>
  );
};

export default App;
