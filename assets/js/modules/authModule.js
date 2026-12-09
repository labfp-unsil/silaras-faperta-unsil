import { CONFIG } from '../config/constants.js';

export function createAuthModule() {
  return {
    session: null,
    sessionCheckTimer: null,
    isHandlingSessionExpiry: false,
    authModal: { open: false, mode: 'login' },
    showLoginPassword: false,
    loginForm: { email: '', password: '' },
    forgotForm: { step: 1, email: '', otp: '', new_password: '', confirm_password: '' },
    regForm: { full_name: '', nim_nip: '', unit_prodi: '', phone: '', email: '', password: '' },
    profileForm: { full_name: '', nim_nip: '', unit_prodi: '', phone: '' },

    isSessionExpiredError(msg) {
      const text = String(msg || '').toLowerCase();
      return (
        text.includes('session_expired') ||
        text.includes('sesi anda telah berakhir') ||
        text.includes('belum login') ||
        text.includes('akun tidak aktif')
      );
    },

    handleSessionExpired(customMessage) {
      if (this.isHandlingSessionExpiry) return;
      if (!this.session && !localStorage.getItem('SILARAS_SESSION')) return;

      this.isHandlingSessionExpiry = true;
      try {
        this.closeCameraModal();
        this.session = null;
        this.activeMenu = 'dashboard';
        this.bundleLoaded = false;
        this.mobileSidebarOpen = false;
        this.invCache = { Alat: [], Bahan: [], 'Bahan Kimia': [] };
        this.damagedEquipmentList = [];
        this.dashData = { stats: {}, bookings: [], loans: [], usages: [], notifications: [] };
        this.warehouseData = { stock: [], transactions: [], labs: [], takers: [], courses: [] };
        this.adminData = { users: [], labs: [], role_permissions: null };
        this.masterItemsList = [];
        this.auditLogsList = [];

        this.invDetailModal.open = false;
        this.invFormModal.open = false;
        this.whDetailModal.open = false;
        this.whEditModal.open = false;
        this.masterFormModal.open = false;
        this.catalogPickerModal.open = false;
        this.userModal.open = false;
        this.labModal.open = false;
        this.damagedDetailModal.open = false;

        localStorage.removeItem('SILARAS_SESSION');

        this.loadPublicHome();
        this.openAuthModal('login');
        this.showToast(
          customMessage || 'Sesi Anda telah berakhir. Silakan login kembali.',
          'error'
        );
      } finally {
        setTimeout(() => { this.isHandlingSessionExpiry = false; }, 1500);
      }
    },

    startSessionWatcher() {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && this.session?.token) {
          this.runGasSilent('apiCheckSession', this.session.token);
        }
      });

      if (this.sessionCheckTimer) clearInterval(this.sessionCheckTimer);
      this.sessionCheckTimer = setInterval(() => {
        if (this.session?.token) {
          this.runGasSilent('apiCheckSession', this.session.token);
        }
      }, 5 * 60 * 1000);
    },

    // SINKRONISASI OTOMATIS SELURUH LOKASI PENUGASAN & NORMALISASI PERAN PENGGUNA
    syncActiveLabContext() {
      if (!this.session) return;
      if (typeof this.normalizeRoleList === 'function') {
        const cleanRoles = this.normalizeRoleList(this.session.roles);
        if (cleanRoles.length > 0) {
          this.session.roles = cleanRoles;
          if (!cleanRoles.includes(this.session.active_role)) {
            this.session.active_role = cleanRoles[0];
          }
          if (cleanRoles.includes('Super Admin')) {
            this.session.is_super_admin = true;
          }
        }
        if (Array.isArray(this.session.assigned_labs)) {
          this.session.assigned_labs = this.normalizeRoleList(this.session.assigned_labs);
        }
      }
      this.session.active_lab_id = 'ALL';
      this.invLocationFilter = 'ALL';
      this.damagedLocationFilter = 'ALL';

      const labs = (this.session.accessible_labs || []).filter(l => l.lab_id !== 'GUDANG');
      if (labs.length === 1) {
        if (!this.loanForm.lab_id) this.loanForm.lab_id = labs[0].lab_id;
        if (!this.usageForm.lab_id) this.usageForm.lab_id = labs[0].lab_id;
        if (!this.bookingForm.lab_id) this.bookingForm.lab_id = labs[0].lab_id;
      }
    },

    openAuthModal(mode = 'login') {
      this.showLoginPassword = false;
      this.authModal.open = true;
      this.switchAuthMode(mode);
    },

    switchAuthMode(mode) {
      this.showLoginPassword = false;
      this.authModal.mode = mode;
      if (mode === 'register') {
        this.regForm = { full_name: '', nim_nip: '', unit_prodi: '', phone: '', email: '', password: '' };
      } else if (mode === 'forgot') {
        this.forgotForm = {
          step: 1,
          email: this.loginForm.email || '',
          otp: '',
          new_password: '',
          confirm_password: ''
        };
      }
    },

    triggerGoogleLogin() {
      if (!window.google?.accounts?.id) {
        this.showToast('Layanan Google Sign-In belum termuat. Silakan muat ulang halaman.', 'error');
        return;
      }
      window.google.accounts.id.initialize({
        client_id: CONFIG.GOOGLE_CLIENT_ID,
        callback: async (response) => {
          try {
            const res = await this.runGas('apiLoginWithGoogle', response.credential);
            const sessionObj = (res && res.session) ? res.session : res;
            if (!sessionObj || !sessionObj.token) {
              throw new Error(res?.message || 'Gagal masuk menggunakan akun Google.');
            }
            const needsCompletion = Boolean(
              res?.needsProfileCompletion ||
              sessionObj.needs_profile_completion ||
              !sessionObj.nim_nip ||
              !sessionObj.unit_prodi ||
              !sessionObj.phone
            );
            sessionObj.needs_profile_completion = needsCompletion;

            this.session = sessionObj;
            this.syncActiveLabContext();
            localStorage.setItem('SILARAS_SESSION', JSON.stringify(this.session));
            this.authModal.open = false;

            this.profileForm = {
              full_name: this.session.full_name || '',
              nim_nip: this.session.nim_nip || '',
              unit_prodi: this.session.unit_prodi || '',
              phone: this.session.phone || ''
            };
            const cleanUnitProdi = String(this.session.unit_prodi || '').trim();
            this.bookingForm.pic_name = this.session.full_name || '';
            this.bookingForm.unit_prodi = cleanUnitProdi === '-' ? '' : cleanUnitProdi;

            this.showToast('Selamat datang di SILARAS, ' + this.session.full_name);
            await this.loadWorkspaceBundle(false);
          } catch (e) {
            this.showToast(e.message, 'error');
          }
        }
      });
      window.google.accounts.id.prompt();
    },

    async submitRequestResetOtp() {
      const cleanEmail = String(this.forgotForm.email || '').trim().toLowerCase();
      if (!cleanEmail) {
        this.showToast('Masukkan alamat email terdaftar terlebih dahulu.', 'error');
        return;
      }
      this.forgotForm.email = cleanEmail;
      try {
        const res = await this.runGas('apiRequestPasswordResetOtp', cleanEmail);
        this.forgotForm.otp = '';
        this.forgotForm.step = 2;
        this.showToast(res.message || 'Kode OTP telah dikirim ke email Anda');
      } catch (e) {
        this.showToast(e.message, 'error');
      }
    },

    async submitConfirmResetPassword() {
      const cleanEmail = String(this.forgotForm.email || '').trim().toLowerCase();
      const cleanOtp = String(this.forgotForm.otp || '').trim();
      const newPwd = String(this.forgotForm.new_password || '');
      const confirmPwd = String(this.forgotForm.confirm_password || '');

      if (!cleanOtp || cleanOtp.length !== 6) {
        this.showToast('Masukkan 6 digit kode OTP dengan benar.', 'error');
        return;
      }
      if (newPwd.length < 6) {
        this.showToast('Kata sandi baru minimal 6 karakter.', 'error');
        return;
      }
      if (newPwd !== confirmPwd) {
        this.showToast('Konfirmasi kata sandi baru tidak cocok.', 'error');
        return;
      }

      try {
        const res = await this.runGas(
          'apiResetPasswordWithOtp',
          cleanEmail,
          cleanOtp,
          newPwd
        );
        this.loginForm.email = cleanEmail;
        this.loginForm.password = '';
        this.forgotForm = { step: 1, email: '', otp: '', new_password: '', confirm_password: '' };
        this.switchAuthMode('login');
        this.showToast(res.message || 'Kata sandi berhasil diperbarui. Silakan login.');
      } catch (e) {
        this.showToast(e.message, 'error');
      }
    },

    async submitLogin() {
      try {
        const res = await this.runGas('apiLogin', this.loginForm.email, this.loginForm.password);
        const sessionObj = (res && res.session) ? res.session : res;
        if (!sessionObj || !sessionObj.token) {
          throw new Error('Respons sesi login tidak valid dari server.');
        }
        this.session = sessionObj;
        this.syncActiveLabContext();
        localStorage.setItem('SILARAS_SESSION', JSON.stringify(this.session));
        this.authModal.open = false;
        this.profileForm.full_name = this.session.full_name;
        const cleanUnitProdi = String(this.session.unit_prodi || '').trim();
        this.bookingForm.pic_name = this.session.full_name || '';
        this.bookingForm.unit_prodi = cleanUnitProdi === '-' ? '' : cleanUnitProdi;
        this.showToast('Selamat datang di SILARAS, ' + this.session.full_name);
        await this.loadWorkspaceBundle(false);
      } catch (e) {
        this.showToast(e.message, 'error');
      }
    },

    async submitRegister() {
      try {
        const res = await this.runGas('apiRegisterSelf', this.regForm);
        this.showToast(res.message);
        this.switchAuthMode('login');
        this.loginForm.email = this.regForm.email;
        this.loginForm.password = '';
      } catch (e) {
        this.showToast(e.message, 'error');
      }
    },

    async submitCompleteProfile() {
      if (!this.profileForm.nim_nip?.trim() || !this.profileForm.unit_prodi?.trim() || !this.profileForm.phone?.trim()) {
        this.showToast('NIM/NIP, Program Studi/Unit Kerja, dan Nomor WhatsApp wajib diisi.', 'error');
        return;
      }
      try {
        const res = await this.runGas('apiCompleteProfile', this.session.token, this.profileForm);
        const updated = res?.session || {};
        this.session.needs_profile_completion = false;
        this.session.full_name = updated.full_name || this.profileForm.full_name.trim();
        this.session.nim_nip = updated.nim_nip || this.profileForm.nim_nip.trim();
        this.session.unit_prodi = updated.unit_prodi || this.profileForm.unit_prodi.trim();
        this.session.phone = updated.phone || this.profileForm.phone.trim();

        this.bookingForm.pic_name = this.session.full_name;
        this.bookingForm.unit_prodi = this.session.unit_prodi;
        localStorage.setItem('SILARAS_SESSION', JSON.stringify(this.session));
        this.showToast('Profil dasar berhasil disimpan');
      } catch (e) {
        this.showToast(e.message, 'error');
      }
    },

    async switchContext() {
      try {
        const res = await this.runGas(
          'apiSwitchContext',
          this.session.token,
          this.session.active_lab_id,
          this.session.active_role
        );
        this.session = res.session;
        this.syncActiveLabContext();
        localStorage.setItem('SILARAS_SESSION', JSON.stringify(this.session));

        if (!this.canView(this.activeMenu)) {
          this.activeMenu = 'dashboard';
        }

        if (this.activeMenu === 'dashboard') {
          await this.loadDashboard(true);
        } else if (['inv_alat', 'inv_bahan', 'inv_kimia'].includes(this.activeMenu)) {
          await this.loadInventory();
        } else if (this.activeMenu === 'alat_rusak') {
          await this.loadDamagedEquipment(true);
        } else if (this.activeMenu === 'gudang') {
          await this.loadWarehouse();
        } else if (['pinjam_alat', 'guna_bahan', 'booking_ruang', 'verifikasi'].includes(this.activeMenu)) {
          await this.loadDashboard(true);
        } else if (this.activeMenu === 'master_data') {
          await this.loadMasterItems();
        } else if (this.activeMenu === 'audit') {
          await this.loadAuditLogs();
        } else if (this.activeMenu === 'settings') {
          await this.loadAdminSettings();
        }

        this.showToast('Konteks peran & lokasi aktif diperbarui');
      } catch (e) {
        this.showToast(e.message, 'error');
      }
    },

    logout() {
      if (this.session?.token) this.runGas('apiLogout', this.session.token).catch(() => {});
      this.session = null;
      this.activeMenu = 'dashboard';
      this.bundleLoaded = false;
      this.invCache = { Alat: [], Bahan: [], 'Bahan Kimia': [] };
      this.damagedEquipmentList = [];
      localStorage.removeItem('SILARAS_SESSION');
      this.loadPublicHome();
    }
  };
}