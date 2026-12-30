export function createTransactionModule() {
  return {
    loanForm: {
      lab_id: '',
      loan_date: new Date().toISOString().slice(0,10),
      due_date: new Date().toISOString().slice(0,10),
      purpose: '',
      research_topic: '',
      supervisor_mode: 'registered',
      supervisor_name: '',
      supervisor_is_manual: false,
      items: []
    },

    uniqueLoanItems(items) {
          const map = new Map();
          for (const it of items || []) {
            const key = String(it.item_name || it.item_id || it.loan_item_id || '').trim().toLowerCase();
            if (!key) continue;
            if (!map.has(key)) {
              map.set(key, { ...it });
            } else if (it.loan_item_id !== map.get(key).loan_item_id) {
              const existing = map.get(key);
              existing.qty_requested = Number(existing.qty_requested || 0) + Number(it.qty_requested || 0);
            }
          }
          return Array.from(map.values());
        },

    isPracticumLoan(loan) {
          if (!loan) return false;
          return (
            String(loan.activity_type || '').trim() === 'Praktikum' ||
            Boolean(loan.linked_booking_id) ||
            String(loan.purpose || '').includes('[Paket Praktikum')
          );
        },

    usageForm: { category: 'Bahan', lab_id: '', usage_date: new Date().toISOString().slice(0,10), purpose: '', items: [] },

    // 1. FORM KHUSUS PEMINJAMAN RUANGAN (Hanya Penelitian & Kegiatan Lainnya)
    bookingForm: {
      lab_id: '',
      pic_name: '',
      unit_prodi: '',
      activity_type: '', // 'Penelitian' | 'Kegiatan Lainnya'
      activity_title: '',
      supervisor_name: '',
      booking_date: new Date().toISOString().slice(0, 10),
      start_time: '08:00',
      end_time: '10:00',
      participant_count: 1,
      notes: '',
      equipment_items: []
    },

    // Helper hitung tanggal minimal H+N hari kerja (Senin-Jumat)
    addBusinessDaysYMD(baseYmd, businessDays = 2) {
      const d = new Date(String(baseYmd).slice(0, 10) + 'T00:00:00');
      let added = 0;
      while (added < businessDays) {
        d.setDate(d.getDate() + 1);
        const day = d.getDay();
        if (day !== 0 && day !== 6) added++;
      }
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const dayStr = String(d.getDate()).padStart(2, '0');
      return `${y}-${m}-${dayStr}`;
    },

    getMinLandStartDate() {
      const now = new Date();
      const todayLocal = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      return this.addBusinessDaysYMD(todayLocal, 2);
    },

    // 1B. FORM PENYEWAAN LAHAN PER METER PERSEGI (Lahan Kering 3.047 m², Lahan Basah 3.488 m², Rumah Kaca 64 m²)
    landRentalForm: (() => {
      const d = new Date();
      let added = 0;
      while (added < 2) {
        d.setDate(d.getDate() + 1);
        if (d.getDay() !== 0 && d.getDay() !== 6) added++;
      }
      const minStart = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      return {
        land_id: '',
        renter_name: '',
        unit_prodi: '',
        rental_scope: 'Internal',
        activity_type: 'Penelitian',
        activity_title: '',
        supervisor_name: '', // Dosen Pembimbing (Mengetahui)
        area_m2: 10,
        start_date: minStart,
        end_date: minStart,
        notes: ''
      };
    })(),

    onLandStartDateChange() {
      const minStart = this.getMinLandStartDate();
      let sDate = String(this.landRentalForm.start_date || '').slice(0, 10);
      if (sDate && sDate < minStart) {
        this.landRentalForm.start_date = minStart;
        sDate = minStart;
        this.showToast('Penggunaan lahan diajukan minimal H-2 hari kerja (Senin–Jumat).', 'error');
      }
      const eDate = String(this.landRentalForm.end_date || '').slice(0, 10);
      if (sDate && (!eDate || eDate < sDate)) {
        this.landRentalForm.end_date = sDate;
      }
    },

    onLandEndDateChange() {
      const sDate = String(this.landRentalForm.start_date || '').slice(0, 10);
      const eDate = String(this.landRentalForm.end_date || '').slice(0, 10);
      if (sDate && eDate && eDate < sDate) {
        this.landRentalForm.end_date = sDate;
        this.showToast('Tanggal selesai sewa disesuaikan agar tidak sebelum tanggal mulai sewa.', 'error');
      }
    },

    landAreaModal: {
      open: false,
      is_edit: false,
      data: {
        land_id: '',
        land_type: 'Lahan Kering',
        land_name: '',
        location_desc: '',
        total_area_m2: 100,
        pic_name: '',
        laboran_name: '',
        status: 'active'
      }
    },

    getLandAreasList() {
      const defaults = [
        { land_id: 'LND-KERING', land_type: 'Lahan Kering', land_name: 'Lahan Kering Percobaan Faperta', location_desc: 'Kebun Percobaan Kampus 2 Mugarsari', total_area_m2: 3047, status: 'active' },
        { land_id: 'LND-BASAH', land_type: 'Lahan Basah', land_name: 'Lahan Basah / Sawah Percobaan Faperta', location_desc: 'Area Persawahan Kampus 2 Mugarsari', total_area_m2: 3488, status: 'active' },
        { land_id: 'LND-GH', land_type: 'Rumah Kaca', land_name: 'Rumah Kaca (Greenhouse) Faperta', location_desc: 'Kompleks Greenhouse Kampus 2 Mugarsari', total_area_m2: 64, status: 'active' },
      ];
      return (this.dashData?.land_areas || []).length > 0 ? this.dashData.land_areas : defaults;
    },

    getSelectedLandInfo() {
      const list = this.getLandAreasList();
      return list.find((l) => l.land_id === this.landRentalForm.land_id) || null;
    },

    openLandAreaModal(land) {
      if (land) {
        this.landAreaModal = {
          open: true,
          is_edit: true,
          data: {
            land_id: land.land_id,
            land_type: land.land_type || 'Lahan Kering',
            land_name: land.land_name || '',
            location_desc: land.location_desc || '',
            total_area_m2: Number(land.total_area_m2 || 0),
            pic_name: land.pic_name || '',
            laboran_name: land.laboran_name || '',
            status: land.status || 'active'
          }
        };
      } else {
        this.landAreaModal = {
          open: true,
          is_edit: false,
          data: {
            land_id: '',
            land_type: 'Lahan Kering',
            land_name: '',
            location_desc: '',
            total_area_m2: 100,
            pic_name: '',
            laboran_name: '',
            status: 'active'
          }
        };
      }
    },

    async submitLandAreaModal() {
      try {
        const res = await this.runGas('apiSaveLandArea', this.session.token, this.landAreaModal.data);
        this.landAreaModal.open = false;
        this.showToast(res.message || 'Data unit lahan berhasil disimpan.');
        if (Array.isArray(res.land_areas)) {
          this.dashData.land_areas = res.land_areas;
        }
        await this.loadWorkspaceBundle(true);
      } catch (e) {
        this.showToast(e.message, 'error');
      }
    },

    getLandQuotaStats() {
      const info = this.getSelectedLandInfo();
      if (!info) return { total: 0, used: 0, remaining: 0 };
      const total = Number(info.total_area_m2 || 0);
      const sDate = String(this.landRentalForm.start_date || '').slice(0, 10);
      const eDate = String(this.landRentalForm.end_date || '').slice(0, 10);
      if (!sDate || !eDate || sDate > eDate) return { total, used: 0, remaining: total };

      const used = (this.dashData?.land_rentals || [])
        .filter((r) =>
          r.land_id === info.land_id &&
          ['pending_verification', 'verified_laboran', 'approved'].includes(r.status) &&
          String(r.start_date || '').slice(0, 10) <= eDate &&
          String(r.end_date || '').slice(0, 10) >= sDate
        )
        .reduce((acc, r) => acc + Number(r.area_m2 || 0), 0);

      return {
        total,
        used: Number(used.toFixed(2)),
        remaining: Math.max(0, Number((total - used).toFixed(2)))
      };
    },

    // 2. FORM KHUSUS PENGAJUAN PRAKTIKUM TERPADU (1 Dokumen & 1 Jalur Persetujuan)
    practicumForm: {
      lab_id: '',
      pic_name: '',
      unit_prodi: '',
      activity_type: 'Praktikum',
      activity_title: '', // Nama Mata Kuliah
      acara: '',          // Acara / Modul Praktikum
      supervisor_name: '', // Dosen Pengampu / Koordinator Praktikum
      booking_date: new Date().toISOString().slice(0, 10),
      start_time: '08:00',
      end_time: '10:00',
      participant_count: 40,
      notes: '',
      equipment_items: [], // Seksi 2: Peminjaman Alat Lab
      material_items: [],  // Seksi 3A: Penggunaan Bahan Lab
      chemical_items: [],  // Seksi 3B: Penggunaan Bahan Kimia Lab
      warehouse_items: []  // Seksi 4: Pengambilan Barang Gudang & PO Bahan Segar
    },

    // Modal Rincian Paket Praktikum Terpadu (Untuk Pemohon, Laboran, Kepala Lab)
    practicumDetailModal: { open: false, data: null },

    openPracticumDetailModal(pkg) {
      if (!pkg) return;
      let cleanNotes = String(pkg.notes || '').trim();
      if (cleanNotes.startsWith('{')) {
        try {
          const parsed = JSON.parse(cleanNotes);
          cleanNotes = String(parsed?.user_notes || '').trim();
        } catch (_) {
          cleanNotes = '';
        }
      }
      this.practicumDetailModal = {
        open: true,
        data: {
          ...pkg,
          notes: cleanNotes
        }
      };
    },

    // Filter daftar transaksi Ruangan (Non-Praktikum) vs Praktikum Terpadu
    nonPracticumBookings() {
      return this.filteredApprovalList(this.dashData?.bookings || []).filter(
        (b) => String(b.activity_type || '').trim() !== 'Praktikum'
      );
    },

    practicumPackages() {
      return this.filteredApprovalList(this.dashData?.bookings || []).filter(
        (b) => String(b.activity_type || '').trim() === 'Praktikum'
      );
    },

    canVerifyLaboran() {
      return this.hasRole('Laboran') || this.isSuperAdmin();
    },

    isPracticumLoanRecord(loan) {
      if (!loan) return false;
      return Boolean(
        loan.linked_booking_id ||
        String(loan.activity_type || '').toLowerCase() === 'praktikum' ||
        String(loan.purpose || '').includes('[Paket Praktikum')
      );
    },

    isPracticumUsageRecord(usage) {
      if (!usage) return false;
      return Boolean(
        usage.linked_booking_id ||
        String(usage.activity_type || '').toLowerCase() === 'praktikum' ||
        String(usage.purpose || '').includes('[Paket Praktikum')
      );
    },

    openAddPracticumLoanItemModal(loan) {
      if (!loan) return;
      if (typeof this.openEditLoanItemsModal === 'function') {
        this.openEditLoanItemsModal(loan);
      }
    },

    onBookingActivityTypeChange() {
      if (this.bookingForm.activity_type === 'Praktikum') {
        this.bookingForm.activity_type = '';
      }
      if (Number(this.bookingForm.participant_count) <= 0) {
        this.bookingForm.participant_count = 1;
      }
    },

    setPracticumTimePart(field, part, value) {
      const current = String(this.practicumForm[field] || '08:00');
      const [curH = '08', curM = '00'] = current.split(':');
      const pad2 = (v) => String(v ?? '00').padStart(2, '0');
      const nextH = part === 'hour' ? pad2(value) : pad2(curH);
      const nextM = part === 'minute' ? pad2(value) : pad2(curM);
      this.practicumForm[field] = `${nextH}:${nextM}`;
    },

	// Helper sumber data dropdown barang gudang berdasarkan kategori
	getWarehouseDropdownItems(category) {
	  if (category === 'Bahan Segar') {
		// Ambil langsung dari master_items walau stok 0 + opsi input manual
		const freshList = (this.masterItems || []).filter(m => m.category === 'Bahan Segar');
		return [...freshList, { item_id: '__MANUAL__', item_name: '+ Bahan Segar Lainnya (Ketik Manual)', unit: 'kg', is_manual_fresh: true }];
	  }
	  // Kategori Alat / Bahan / Bahan Kimia: ambil dari stok gudang aktif (qty > 0)
	  return (this.warehouseStock || []).filter(s => s.category === category && Number(s.qty_available || 0) > 0);
	},

	// Tombol eksekusi Laboran Hari-H
	async executeLabHandover(trxCat, trxId, actualItems = null) {
	  try {
		const normCat = String(trxCat || '').trim().toUpperCase();
		const cleanId = String(trxId || '').trim();
		const res = await this.runGas('apiExecuteLabHandover', this.session.token, normCat, cleanId, actualItems);
		if (res?.success) {
		  this.showToast(res.message || 'Serah terima Hari-H berhasil dicatat.', 'success');
		  await this.loadWorkspaceBundle(true);
		  await this.loadPublicHome();
		  // Catatan: Dokumen PDF tidak di-generate saat Serah Terima Hari-H.
		  // - LOAN: dokumen dibuat & diunggah saat Pengembalian / Dikembalikan.
		  // - USAGE: dokumen dibuat & diunggah saat tombol Selesai diklik.
		} else {
		  this.showToast(res?.message || 'Gagal mencatat serah terima.', 'error');
		}
	  } catch (e) {
		this.showToast(e?.message || 'Gagal mencatat serah terima.', 'error');
	  }
	},

	// Selesaikan Penggunaan Bahan & Bahan Kimia (Sekaligus Generate & Upload PDF ke Drive)
	async completeMaterialUsage(usageId) {
	  if (!confirm('Tandai penggunaan bahan & bahan kimia ini sebagai Selesai dan buat dokumen arsip PDF?')) return;
	  try {
		const res = await this.runGas('apiCompleteMaterialUsage', this.session.token, usageId);
		if (res?.success) {
		  this.showToast(res.message || 'Penggunaan bahan telah diselesaikan.', 'success');
		  await this.loadWorkspaceBundle(true);
		  await this.loadPublicHome();

		  if (typeof this.buildMaterialUsageDocPayload === 'function') {
			try {
			  const usageObj = (this.dashData?.usages || []).find((x) => x.usage_id === usageId);
			  if (usageObj) {
				const docPayload = await this.buildMaterialUsageDocPayload({
				  ...usageObj,
				  status: res?.status || 'completed'
				});
				if (docPayload?.base64DataUrl) {
				  const uploadRes = await this.runGas(
					'apiAttachUsageDocument',
					this.session.token,
					usageId,
					docPayload.base64DataUrl,
					docPayload.fileName
				  );
				  if (uploadRes?.success) {
					this.showToast('Dokumen PDF Penggunaan Bahan berhasil diarsipkan ke Google Drive.', 'success');
					await this.loadWorkspaceBundle(true);
				  } else {
					this.showToast(uploadRes?.message || 'Gagal mengunggah dokumen PDF ke Google Drive.', 'error');
				  }
				} else {
				  this.showToast('Gagal membuat file PDF Penggunaan Bahan.', 'error');
				}
			  }
			} catch (docErr) {
			  console.warn('Auto-upload PDF Penggunaan Bahan saat Selesai gagal:', docErr);
			  this.showToast(docErr?.message || 'Gagal membuat/mengunggah PDF Penggunaan Bahan ke Drive.', 'error');
			}
		  }
		} else {
		  this.showToast(res?.message || 'Gagal menyelesaikan penggunaan bahan.', 'error');
		}
	  } catch (e) {
		this.showToast(e?.message || 'Gagal menyelesaikan penggunaan bahan.', 'error');
	  }
	},

    setBookingTimePart(field, part, value) {
          const current = String(this.bookingForm[field] || '08:00');
          const [curH = '08', curM = '00'] = current.split(':');
          const pad2 = (v) => String(v ?? '00').padStart(2, '0');
          const nextH = part === 'hour' ? pad2(value) : pad2(curH);
          const nextM = part === 'minute' ? pad2(value) : pad2(curM);
          this.bookingForm[field] = `${nextH}:${nextM}`;
        },

    catalogPickerModal: { open: false, category: 'Alat', categoryFilter: 'ALL', target: '', search: '', items: [] },

    borrowerDetailModal: {
      open: false,
      title: 'Detail Informasi Peminjam',
      data: { full_name: '-', email: '-', nim_nip: '-', unit_prodi: '-', phone: '-' }
    },

    openBorrowerDetailModal(record, title = 'Detail Informasi Peminjam') {
      const prof = record?.borrower_profile || record?.requester_profile || record?.pic_profile || {};
      const fallbackName = record?.borrower_name || record?.requester_name || record?.pic_name || '-';
      const fallbackUser = (this.adminData?.users || []).find(
        (u) => u.user_id === record?.user_id || (u.full_name && u.full_name === fallbackName)
      ) || {};

      this.borrowerDetailModal = {
        open: true,
        title,
        data: {
          full_name: prof.full_name || fallbackUser.full_name || fallbackName || '-',
          email: prof.email || fallbackUser.email || '-',
          nim_nip: prof.nim_nip || fallbackUser.nim_nip || record?.pic_nim_nip || '-',
          unit_prodi: prof.unit_prodi || fallbackUser.unit_prodi || record?.unit_prodi || '-',
          phone: prof.phone || fallbackUser.phone || '-'
        }
      };
    },

    filteredApprovalList(list) {
          const items = list || [];
          if (this.isSuperAdmin()) return items;
          const assigned = Array.isArray(this.session?.assigned_labs) ? this.session.assigned_labs : [];
          if (assigned.length === 0 || assigned.includes('ALL')) return items;
          return items.filter(item => assigned.includes(item.lab_id));
        },

    filteredLandRentals() {
          const items = this.dashData?.land_rentals || [];
          if (this.isSuperAdmin()) return items;
          const assigned = Array.isArray(this.session?.assigned_labs) ? this.session.assigned_labs : [];
          const assignedLands = assigned.filter((id) => String(id).startsWith('LND-'));
          if (assignedLands.length === 0 || assigned.includes('ALL')) return items;
          return items.filter((r) => assignedLands.includes(r.land_id) || r.user_id === this.session?.user_id);
        },

    canApproveKalab() {
          return this.hasRole('Kepala Laboratorium') || this.isSuperAdmin();
        },

    isApplicantLecturer() {
      const activeRole = String(this.session?.active_role || '').trim().toLowerCase();
      if (['dosen / pj', 'dosen/pj', 'dosen', 'pj'].includes(activeRole)) return true;
      const roles = Array.isArray(this.session?.roles) ? this.session.roles : [];
      return roles.some((r) => ['dosen / pj', 'dosen/pj', 'dosen', 'pj'].includes(String(r).trim().toLowerCase()));
    },

    canSignSupervisor(item) {
      const currentName = String(this.session?.full_name || '').trim().toLowerCase();
      const supervisorName = String(item?.supervisor_name || item?.pic_name || '').trim().toLowerCase();
      const isMatchedSupervisor = Boolean(currentName && supervisorName && supervisorName.includes(currentName));
      return this.hasRole('Dosen') || this.hasRole('Kepala Laboratorium') || isMatchedSupervisor;
    },

    async openCatalogPickerModal(category, labId, target) {
          if (!labId) {
            this.showToast('Silakan pilih lokasi laboratorium/gudang terlebih dahulu', 'error');
            return;
          }
          try {
            let items = [];
            if (labId === 'GUDANG') {
              let stockList = this.warehouseData?.stock || [];
              if (stockList.length === 0) {
                const whRes = await this.runGas('apiGetWarehouseData', this.session.token);
                this.warehouseData = whRes;
                stockList = whRes.stock || [];
              }
              const reservedWhMap = new Map();
              for (const req of (this.dashData?.warehouse_requests || [])) {
                if (!['pending_verification', 'verified_laboran', 'approved_kalab', 'approved'].includes(String(req.status || ''))) continue;
                for (const wi of (req.items || [])) {
                  if (wi.is_manual_fresh || !wi.item_id) continue;
                  const k = String(wi.item_id).trim();
                  reservedWhMap.set(k, (reservedWhMap.get(k) || 0) + Number(wi.qty_approved ?? wi.qty_requested ?? 0));
                }
              }

              items = stockList
                .filter(s => (category === 'ALL' || s.category === category))
                .map(s => {
                  const isChem = s.category === 'Bahan Kimia';
                  const physAvail = Number(s.qty_available || 0);
                  const reserved = reservedWhMap.get(String(s.item_id || '').trim()) || 0;
                  const avail = Math.max(0, Number((physAvail - reserved).toFixed(4)));
                  const displayUnit = isChem ? (s.qty_unit || 'Botol') : (s.unit || '');
                  return {
                    ...s,
                    qty_available: avail,
                    base_qty_available: avail,
                    picker_unit: displayUnit,
                    pickQty: 1
                  };
                })
                .filter(s => s.base_qty_available > 0);

              // Khusus permintaan barang gudang praktikum: tambahkan katalog Bahan Segar (PO H-5) dari master_items + opsi input manual
              if (target === 'prac_wh' || target === 'booking_wh') {
                const masters = this.masterItems || this.workspaceData?.masterItems || this.publicData?.master_items || [];
                const freshCatalog = masters
                  .filter(m => m.category === 'Bahan Segar')
                  .map(m => ({
                    ...m,
                    inv_id: 'FRESH-' + m.item_id,
                    base_qty_available: 999999,
                    picker_unit: m.unit || 'kg',
                    is_fresh_po: true,
                    is_manual_fresh: false,
                    pickQty: 1
                  }));
                items.push(...freshCatalog, {
                  inv_id: '__MANUAL_FRESH__',
                  item_id: 'PO-MANUAL',
                  category: 'Bahan Segar',
                  item_name: '+ Bahan Segar Lainnya (Ketik Manual)',
                  maker_type_spec: 'Klik Tambahkan, lalu ketik nama, jumlah, dan satuan bahan segar pada formulir',
                  unit: '',
                  picker_unit: '',
                  base_qty_available: 999999,
                  is_fresh_po: true,
                  is_manual_fresh: true,
                  pickQty: 1
                });
              }
            } else {
              const res = await this.runGas('apiGetInventory', this.session.token, category, labId);

              // Hitung reservasi aktif dari pengajuan praktikum & peminjaman lain
              const reservedEqByInv = new Map();
              const reservedEqByItem = new Map();
              const reservedMatByItem = new Map();

              if (category === 'Alat') {
                const targetDate = target === 'prac_eq'
                  ? String(this.practicumForm?.booking_date || '').trim()
                  : target === 'booking_eq'
                    ? String(this.bookingForm?.booking_date || '').trim()
                    : target === 'loan'
                      ? String(this.loanForm?.loan_date || '').trim()
                      : '';
                const targetDue = target === 'loan'
                  ? String(this.loanForm?.due_date || targetDate).trim()
                  : targetDate;
                const reqStart = target === 'prac_eq'
                  ? String(this.practicumForm?.start_time || '').trim()
                  : target === 'booking_eq'
                    ? String(this.bookingForm?.start_time || '').trim()
                    : '';
                const reqEnd = target === 'prac_eq'
                  ? String(this.practicumForm?.end_time || '').trim()
                  : target === 'booking_eq'
                    ? String(this.bookingForm?.end_time || '').trim()
                    : '';

                const overlapBookingIds = new Set(
                  (this.dashData?.bookings || [])
                    .filter(b => b.lab_id === labId && b.booking_date === targetDate &&
                      ['pending_verification', 'verified_laboran', 'approved_kalab', 'approved', 'in_progress'].includes(String(b.status || '')))
                    .filter(b => (!reqStart || !reqEnd) ? true : (reqStart < String(b.end_time || '') && reqEnd > String(b.start_time || '')))
                    .map(b => String(b.booking_id))
                );

                for (const ln of (this.dashData?.loans || [])) {
                  if (ln.lab_id !== labId) continue;
                  if (!['pending_verification', 'verified_laboran', 'approved_kalab', 'approved', 'booked', 'booking'].includes(String(ln.status || ''))) continue;
                  if (targetDate) {
                    const lStart = String(ln.loan_date || '');
                    const lEnd = String(ln.due_date || lStart);
                    if (!(lStart <= targetDue && lEnd >= targetDate)) continue;
                    const linkedId = String(ln.linked_booking_id || '').trim();
                    if (linkedId && (target === 'prac_eq' || target === 'booking_eq') && !overlapBookingIds.has(linkedId)) continue;
                  }
                  for (const li of (ln.items || [])) {
                    const q = Number(li.qty_requested || 0);
                    if (li.eq_inv_id) reservedEqByInv.set(li.eq_inv_id, (reservedEqByInv.get(li.eq_inv_id) || 0) + q);
                    if (li.item_id) reservedEqByItem.set(li.item_id, (reservedEqByItem.get(li.item_id) || 0) + q);
                  }
                }
              } else {
                for (const usg of (this.dashData?.usages || [])) {
                  if (usg.lab_id !== labId) continue;
                  if (!['pending_verification', 'verified_laboran', 'approved_kalab', 'approved', 'booked', 'booking'].includes(String(usg.status || ''))) continue;
                  for (const ui of (usg.items || [])) {
                    const k = String(ui.item_id || '').trim();
                    if (k) reservedMatByItem.set(k, (reservedMatByItem.get(k) || 0) + Number(ui.qty_requested || 0));
                  }
                }
              }

              items = (res.items || [])
                .filter(x => x.location_id === labId)
                .map(x => {
                  const isChem = category === 'Bahan Kimia' || x.category === 'Bahan Kimia';
                  const physAvail = isChem ? Number(x.stock_qty ?? x.qty_available ?? 0) : Number(x.qty_available || 0);
                  let reserved = 0;
                  if (category === 'Alat') {
                    reserved = x.eq_inv_id
                      ? (reservedEqByInv.get(x.eq_inv_id) || 0)
                      : (reservedEqByItem.get(x.item_id) || 0);
                  } else {
                    reserved = reservedMatByItem.get(String(x.item_id || '').trim()) || 0;
                  }
                  const avail = Math.max(0, Number((physAvail - reserved).toFixed(4)));
                  const displayUnit = isChem ? (x.stock_unit || x.unit || 'mL') : (x.unit || '');
                  return {
                    ...x,
                    qty_available: avail,
                    stock_qty: isChem ? avail : x.stock_qty,
                    base_qty_available: avail,
                    picker_unit: displayUnit,
                    pickQty: 1
                  };
                })
                .filter(x => x.base_qty_available > 0);
            }
            this.catalogPickerModal = { open: true, category, categoryFilter: 'ALL', target, search: '', items };
          } catch (e) {
            this.showToast(e.message, 'error');
          }
        },

    getActivePickerTargetList() {
      const t = this.catalogPickerModal?.target;
      if (t === 'whOut') return this.whOutForm?.items || [];
      if (t === 'loan') return this.loanForm?.items || [];
      if (t === 'edit_loan') return this.editLoanModal?.items || [];
      if (t === 'edit_usage') return this.editUsageModal?.items || [];
      if (t === 'usage') return this.usageForm?.items || [];
      if (t === 'booking_eq') return this.bookingForm?.equipment_items || [];
      if (t === 'prac_eq') return this.practicumForm?.equipment_items || [];
      if (t === 'prac_mat') return this.practicumForm?.material_items || [];
      if (t === 'prac_chem') return this.practicumForm?.chemical_items || [];
      if (t === 'prac_wh' || t === 'booking_wh') return this.practicumForm?.warehouse_items || [];
      return [];
    },

    getRemainingPickerQty(c) {
          if (c?.is_fresh_po) return 999999; // PO Bahan Segar tidak dibatasi stok fisik gudang
          const base = Number(c?.base_qty_available ?? c?.qty_available ?? 0);
          const list = this.getActivePickerTargetList();
          const cInvId = c?.eq_inv_id || c?.inv_id;
          const normName = String(c?.item_name || '').trim().toLowerCase();
          const picked = list.reduce((sum, x) => {
            const xInvId = x.eq_inv_id || x.inv_id;
            const isSameRecord = (cInvId && xInvId)
              ? (cInvId === xInvId)
              : (normName && String(x.item_name || '').trim().toLowerCase() === normName);
            return isSameRecord ? sum + Number(x.qty || x.qty_requested || 0) : sum;
          }, 0);
          const rem = base - picked;
          return rem > 0 ? Number(rem.toFixed(4)) : 0;
        },

    filteredPickerCatalog() {
          const q = (this.catalogPickerModal.search || '').toLowerCase().trim();
          const catFilter = this.catalogPickerModal.categoryFilter || 'ALL';
          const list = (this.catalogPickerModal.items || []).filter(i => {
            const matchCat = catFilter === 'ALL' || i.category === catFilter;
            const matchSearch = !q ||
              (i.item_name || '').toLowerCase().includes(q) ||
              (i.item_id || '').toLowerCase().includes(q) ||
              (i.category || '').toLowerCase().includes(q) ||
              (i.maker_type_spec || '').toLowerCase().includes(q);
            return matchCat && matchSearch;
          });

          const toDateVal = (v) => {
            if (!v) return '9999-12-31';
            const s = String(v).trim().slice(0, 10);
            return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '9999-12-31';
          };

          const sorted = [...list].sort((a, b) => {
            const nameCmp = String(a.item_name || '').localeCompare(String(b.item_name || ''), 'id', { sensitivity: 'base' });
            if (nameCmp !== 0) return nameCmp;

            // 1. FEFO: Kedaluwarsa paling dekat didahulukan
            const expCmp = toDateVal(a.expiry_date).localeCompare(toDateVal(b.expiry_date));
            if (expCmp !== 0) return expCmp;

            // 2. FIFO: Tanggal masuk gudang paling lama didahulukan
            const entryA = toDateVal(a.entry_date || a.updated_at);
            const entryB = toDateVal(b.entry_date || b.updated_at);
            return entryA.localeCompare(entryB);
          });

          // Tandai batch pertama sebagai Prioritas Keluar jika ada >1 stok untuk nama barang yang sama
          const nameCounts = {};
          for (const it of sorted) {
            const k = String(it.item_name || '').trim().toLowerCase();
            nameCounts[k] = (nameCounts[k] || 0) + 1;
          }
          const seen = new Set();
          for (const it of sorted) {
            const k = String(it.item_name || '').trim().toLowerCase();
            it._isPriorityOut = nameCounts[k] > 1 && !seen.has(k);
            seen.add(k);
          }

          return sorted;
        },

    confirmPickItem(c, ev) {
          const now = Date.now();
          if (this._lastPickKey === (c.inv_id || c.item_id) && (now - (this._lastPickTime || 0)) < 350) {
            return;
          }
          this._lastPickKey = c.inv_id || c.item_id;
          this._lastPickTime = now;

          const baseAvail = Number(c.base_qty_available ?? c.qty_available ?? 0);
          const remainingAvail = this.getRemainingPickerQty(c);
          if (remainingAvail <= 0) {
            this.showToast('Stok tersedia 0, tidak dapat dipilih.', 'error');
            return;
          }

          // Baca langsung dari elemen <input> di sebelah tombol jika ada agar nilai selalu akurat
          let domQty = c.pickQty;
          if (ev && ev.currentTarget && ev.currentTarget.parentElement) {
            const inp = ev.currentTarget.parentElement.querySelector('input[type="number"]');
            if (inp && inp.value !== '') domQty = inp.value;
          }

          const t = this.catalogPickerModal.target;
          const isEquipment = this.catalogPickerModal.category === 'Alat' || c.category === 'Alat' || t === 'loan' || t === 'edit_loan' || t === 'booking_eq' || t === 'prac_eq';
          const rawQty = Number(domQty || 1);
          const qty = isEquipment ? Math.round(rawQty) : rawQty;

          const dispUnit = c.picker_unit || c.unit || 'Unit';
          if (qty <= 0 || qty > remainingAvail) {
            this.showToast('Kuantitas tidak valid atau melebihi sisa stok tersedia (' + remainingAvail + ' ' + dispUnit + ')', 'error');
            return;
          }

          const mergeOrPush = (list, newItem) => {
            const cInvId = c.eq_inv_id || c.inv_id;
            const normName = String(c.item_name || '').trim().toLowerCase();
            const existingIdx = list.findIndex(x => {
              const xInvId = x.eq_inv_id || x.inv_id;
              if (cInvId && xInvId) return cInvId === xInvId;
              return normName && String(x.item_name || '').trim().toLowerCase() === normName;
            });
            if (existingIdx >= 0) {
              const combined = Number(list[existingIdx].qty ?? list[existingIdx].qty_requested ?? 0) + qty;
              if (combined > baseAvail) {
                this.showToast('Total kuantitas melebihi stok tersedia (' + baseAvail + ' ' + dispUnit + ')', 'error');
                return false;
              }
              list[existingIdx].qty = combined;
              if ('qty_requested' in list[existingIdx]) list[existingIdx].qty_requested = combined;
            } else {
              list.push(newItem);
            }
            return true;
          };

          let ok = false;
          if (t === 'whOut') {
            ok = mergeOrPush(this.whOutForm.items, {
              inv_id: c.inv_id,
              item_id: c.item_id,
              category: c.category,
              item_name: c.item_name,
              expiry_date: c.expiry_date || '',
              qty,
              max_qty: baseAvail,
              unit: c.category === 'Bahan Kimia' ? (c.qty_unit || 'Botol') : (c.unit || ''),
              qty_unit: c.qty_unit || 'Botol',
              stock_unit: c.stock_unit || c.unit || 'mL'
            });
          } else if (t === 'loan') {
            ok = mergeOrPush(this.loanForm.items, {
              eq_inv_id: c.eq_inv_id || c.inv_id,
              item_id: c.item_id,
              item_name: c.item_name,
              qty,
              qty_requested: qty,
              max_qty: baseAvail,
              unit: c.unit || 'Unit'
            });
          } else if (t === 'usage') {
            const isChem = this.usageForm.category === 'Bahan Kimia' || c.category === 'Bahan Kimia';
            ok = mergeOrPush(this.usageForm.items, {
              inv_id: c.inv_id,
              item_id: c.item_id,
              item_name: c.item_name,
              expiry_date: c.expiry_date || '',
              qty,
              unit: isChem ? (c.stock_unit || c.unit || 'mL') : (c.unit || '')
            });
          } else if (t === 'booking_eq') {
            ok = mergeOrPush(this.bookingForm.equipment_items, {
              eq_inv_id: c.eq_inv_id || c.inv_id,
              item_id: c.item_id,
              item_name: c.item_name,
              qty,
              max_qty: baseAvail,
              unit: c.unit || 'Unit'
            });
          } else if (t === 'prac_eq') {
            ok = mergeOrPush(this.practicumForm.equipment_items, {
              eq_inv_id: c.eq_inv_id || c.inv_id,
              item_id: c.item_id,
              item_name: c.item_name,
              qty,
              max_qty: baseAvail,
              unit: c.unit || 'Unit'
            });
          } else if (t === 'prac_mat' || t === 'booking_mat') {
            ok = mergeOrPush(this.practicumForm.material_items, {
              inv_id: c.inv_id,
              item_id: c.item_id,
              item_name: c.item_name,
              qty,
              max_qty: baseAvail,
              unit: c.unit || 'Satuan'
            });
          } else if (t === 'prac_chem' || t === 'booking_chem') {
            ok = mergeOrPush(this.practicumForm.chemical_items, {
              inv_id: c.inv_id,
              item_id: c.item_id,
              item_name: c.item_name,
              expiry_date: c.expiry_date || '',
              qty,
              max_qty: baseAvail,
              unit: c.stock_unit || c.unit || 'mL'
            });
          } else if (t === 'prac_wh' || t === 'booking_wh') {
            if (c.is_manual_fresh) {
              this.practicumForm.warehouse_items.push({
                inv_id: 'MANUAL-' + Date.now(),
                item_id: '',
                category: 'Bahan Segar',
                item_name: '',
                qty: 1,
                qty_requested: 1,
                unit: '',
                is_fresh_po: true,
                is_manual_fresh: true
              });
              ok = true;
            } else {
              ok = mergeOrPush(this.practicumForm.warehouse_items, {
                inv_id: c.inv_id || c.item_id,
                item_id: c.item_id,
                category: c.category,
                item_name: c.item_name,
                qty,
                qty_requested: qty,
                max_qty: baseAvail,
                unit: c.picker_unit || c.unit || '',
                is_fresh_po: Boolean(c.is_fresh_po),
                is_manual_fresh: false
              });
            }
          } else if (t === 'edit_loan') {
            ok = mergeOrPush(this.editLoanModal.items, {
              eq_inv_id: c.eq_inv_id || c.inv_id,
              item_id: c.item_id,
              item_name: c.item_name,
              search_text: c.item_name + ' (Sisa: ' + baseAvail + ')',
              dropdown_open: false,
              qty,
              qty_requested: qty,
              initial_condition: 'Baik'
            });
          } else if (t === 'edit_usage') {
            ok = mergeOrPush(this.editUsageModal.items, {
              usage_item_id: '',
              item_id: c.item_id,
              item_name: c.item_name,
              category: this.catalogPickerModal.category || c.category || (String(c.item_id || '').toUpperCase().startsWith('KIM-') ? 'Bahan Kimia' : 'Bahan'),
              unit: c.unit || '',
              qty,
              qty_requested: qty
            });
          }

          if (ok) {
            c.pickQty = 1;
            if (ev && ev.currentTarget && ev.currentTarget.parentElement) {
              const inp = ev.currentTarget.parentElement.querySelector('input[type="number"]');
              if (inp) inp.value = '1';
            }
            this.catalogPickerModal.open = false;
            this.showToast(c.item_name + ' ditambahkan');
          }
        },
		
	updateLoanItemQty(targetItem, rawVal) {
          if (!targetItem) return;
          const maxQty = Number(targetItem.max_qty || 0);
          let val = Math.max(1, Math.round(Number(rawVal || 1)));
          if (maxQty > 0 && val > maxQty) {
            val = maxQty;
            this.showToast('Jumlah maksimal tersedia untuk ' + targetItem.item_name + ' adalah ' + maxQty + ' ' + targetItem.unit, 'error');
          }
          targetItem.qty = val;
          targetItem.qty_requested = val;
        },

    removeLoanItem(targetItem) {
          if (!targetItem) return;
          const key = targetItem.eq_inv_id || targetItem.item_id;
          this.loanForm.items = this.loanForm.items.filter(
            (x) => (x.eq_inv_id || x.item_id) !== key
          );
          this.showToast(targetItem.item_name + ' dihapus dari daftar');
        },
		
	formatLoanStatusLabel(status) {
          const st = String(status || '').trim();
          if (st === 'borrowed') return 'borrowed (disetujui Ka. Lab.)';
          return st;
        },	

    async submitLoan() {
          if (!this.loanForm.lab_id) {
            this.showToast('Silakan pilih laboratorium terlebih dahulu.', 'error');
            return;
          }
          if (!this.loanForm.loan_date || !this.loanForm.due_date) {
            this.showToast('Tanggal pinjam dan tanggal kembali wajib diisi.', 'error');
            return;
          }
          if (String(this.loanForm.due_date) < String(this.loanForm.loan_date)) {
            this.showToast('Tanggal kembali tidak boleh lebih awal dari tanggal pinjam.', 'error');
            return;
          }
          if (!this.loanForm.purpose || !String(this.loanForm.purpose).trim()) {
            this.showToast('Tujuan peminjaman wajib diisi.', 'error');
            return;
          }
          if (!this.loanForm.items || this.loanForm.items.length === 0) {
            this.showToast('Pilih minimal 1 alat sebelum mengirim permohonan.', 'error');
            return;
          }
          const invalidItem = this.loanForm.items.find(it => Number(it.qty || 0) <= 0);
          if (invalidItem) {
            this.showToast(`Jumlah pinjam untuk "${invalidItem.item_name}" tidak valid.`, 'error');
            return;
          }
          try {
            const loanPayload = {
              ...this.loanForm,
              research_topic: String(this.loanForm.research_topic || '').trim(),
              supervisor_name: this.isApplicantLecturer() ? '' : String(this.loanForm.supervisor_name || '').trim(),
              supervisor_is_manual: this.isApplicantLecturer() ? false : Boolean(this.loanForm.supervisor_is_manual)
            };
            const res = await this.runGas('apiCreateEquipmentLoan', this.session.token, loanPayload);
            const createdLoanId = res?.loan_id || res?.loan?.loan_id;
            if (createdLoanId && typeof this.generateEquipmentLoanDoc === 'function') {
              try {
                const labObj = (this.publicData?.labs || []).find((l) => l.lab_id === this.loanForm.lab_id);
                const generated = await this.generateEquipmentLoanDoc({
                  ...loanPayload,
                  loan_id: createdLoanId,
                  lab_name: labObj?.lab_name || this.loanForm.lab_id,
                  borrower_name: this.session?.full_name || '-',
                  borrower_nim_nip: this.session?.nim_nip || '-',
                  unit_prodi: this.session?.unit_prodi || '-',
                  status: res?.status || 'pending_verification',
                  created_at: new Date().toISOString(),
                  items: (this.loanForm.items || []).map((it) => ({ ...it, qty_requested: it.qty })),
                  _skipDownload: true
                });
                if (generated?.base64DataUrl) {
                  await this.runGas('apiAttachLoanDocument', this.session.token, createdLoanId, generated.base64DataUrl, generated.fileName);
                }
              } catch (upErr) {
                console.warn('Auto-upload PDF Peminjaman Alat:', upErr);
              }
            }
            this.showToast(res.message || 'Permohonan peminjaman alat berhasil dikirim');
            this.loanForm.items = [];
            this.loanForm.purpose = '';
            this.loanForm.research_topic = '';
            this.loanForm.supervisor_name = '';
            await this.loadDashboard();
          } catch (e) {
            this.showToast(e.message, 'error');
          }
        },

    async submitUsage() {
          try {
            const res = await this.runGas('apiCreateMaterialUsage', this.session.token, this.usageForm);
            const createdUsageId = res?.usage_id || res?.usage?.usage_id;
            if (createdUsageId && typeof this.generateMaterialUsageDoc === 'function') {
              try {
                const labObj = (this.publicData?.labs || []).find((l) => l.lab_id === this.usageForm.lab_id);
                const generated = await this.generateMaterialUsageDoc({
                  ...this.usageForm,
                  usage_id: createdUsageId,
                  lab_name: labObj?.lab_name || this.usageForm.lab_id,
                  requester_name: this.session?.full_name || '-',
                  requester_nim_nip: this.session?.nim_nip || '-',
                  unit_prodi: this.session?.unit_prodi || '-',
                  status: res?.status || 'pending_verification',
                  created_at: new Date().toISOString(),
                  items: (this.usageForm.items || []).map((it) => ({ ...it, qty_requested: it.qty })),
                  _skipDownload: true
                });
                if (generated?.base64DataUrl) {
                  await this.runGas('apiAttachUsageDocument', this.session.token, createdUsageId, generated.base64DataUrl, generated.fileName);
                }
              } catch (upErr) {
                console.warn('Auto-upload PDF Penggunaan Bahan:', upErr);
              }
            }
            this.showToast(res.message);
            this.usageForm.items = [];
            await this.loadDashboard();
          } catch (e) { this.showToast(e.message, 'error'); }
        },

    getSelectedBookingLabMaxCapacity() {
          const found = (this.publicData?.labs || []).find((l) => l.lab_id === this.bookingForm?.lab_id);
          const cap = Number(found?.max_capacity || 40);
          return cap > 0 ? cap : 40;
        },

    // SUBMIT 1: PEMINJAMAN RUANGAN (Khusus Penelitian & Kegiatan Lainnya)
    async submitBooking() {
      if (!this.bookingForm.lab_id) {
        this.showToast('Silakan pilih lokasi laboratorium terlebih dahulu.', 'error');
        return;
      }
      const unitProdiVal = String(this.bookingForm.unit_prodi || '').trim();
      if (!unitProdiVal || unitProdiVal === '-') {
        this.showToast('Unit / Program Studi wajib diisi.', 'error');
        return;
      }
      if (!['Penelitian', 'Kegiatan Lainnya'].includes(String(this.bookingForm.activity_type || '').trim())) {
        this.showToast('Pilih jenis kegiatan: Penelitian atau Kegiatan Lainnya.', 'error');
        return;
      }
      if (!this.bookingForm.activity_title || !String(this.bookingForm.activity_title).trim()) {
        this.showToast('Judul / Tujuan Kegiatan wajib diisi.', 'error');
        return;
      }
      const maxCap = this.getSelectedBookingLabMaxCapacity();
      if (Number(this.bookingForm.participant_count || 0) > maxCap) {
        this.showToast(`Jumlah peserta maksimal untuk laboratorium ini adalah ${maxCap} orang.`, 'error');
        return;
      }
      try {
        const res = await this.runGas('apiCreateRoomBooking', this.session.token, {
          ...this.bookingForm,
          supervisor_name: this.isApplicantLecturer() ? '' : this.bookingForm.supervisor_name,
          unified_practicum: false
        });
        const createdBookingId = res?.booking_id || res?.booking?.booking_id;
        if (createdBookingId && typeof this.generateRoomBookingDoc === 'function') {
          try {
            const labObj = (this.publicData?.labs || []).find((l) => l.lab_id === this.bookingForm.lab_id);
            const generated = await this.generateRoomBookingDoc({
              ...this.bookingForm,
              booking_id: createdBookingId,
              lab_name: labObj?.lab_name || this.bookingForm.lab_id,
              pic_name: this.bookingForm.pic_name || this.session?.full_name || '-',
              pic_nim_nip: this.session?.nim_nip || '-',
              status: res?.status || 'pending_verification',
              created_at: new Date().toISOString(),
              _skipDownload: true
            });
            if (generated?.base64DataUrl) {
              await this.runGas('apiAttachBookingDocument', this.session.token, createdBookingId, generated.base64DataUrl, generated.fileName);
            }
          } catch (upErr) {
            console.warn('Auto-upload PDF Peminjaman Ruangan:', upErr);
          }
        }
        this.showToast(res.message || 'Permohonan peminjaman ruangan berhasil dikirim');
        const cleanUnitProdi = String(this.session?.unit_prodi || '').trim();
        this.bookingForm = {
          lab_id: '',
          pic_name: this.session?.full_name || '',
          unit_prodi: cleanUnitProdi === '-' ? '' : cleanUnitProdi,
          activity_type: '',
          activity_title: '',
          supervisor_name: '',
          booking_date: new Date().toISOString().slice(0, 10),
          start_time: '08:00',
          end_time: '10:00',
          participant_count: 1,
          notes: '',
          equipment_items: []
        };
        await this.loadDashboard();
        await this.loadPublicHome();
      } catch (e) {
        this.showToast(e.message, 'error');
      }
    },

    // SUBMIT 1B: PENYEWAAN LAHAN PER METER PERSEGI
    async submitLandRental() {
      const landInfo = this.getSelectedLandInfo();
      if (!landInfo) {
        this.showToast('Silakan pilih jenis lahan terlebih dahulu (Lahan Kering / Lahan Basah / Rumah Kaca).', 'error');
        return;
      }
      const minStart = this.getMinLandStartDate();
      const sDate = String(this.landRentalForm.start_date || '').slice(0, 10);
      const eDate = String(this.landRentalForm.end_date || '').slice(0, 10);
      if (!sDate || !eDate) {
        this.showToast('Tanggal mulai dan tanggal selesai sewa wajib diisi.', 'error');
        return;
      }
      if (sDate < minStart) {
        this.landRentalForm.start_date = minStart;
        if (this.landRentalForm.end_date < minStart) this.landRentalForm.end_date = minStart;
        this.showToast('Penggunaan lahan wajib diajukan minimal H-2 hari kerja (Senin–Jumat) sebelum tanggal mulai.', 'error');
        return;
      }
      if (eDate < sDate) {
        this.landRentalForm.end_date = sDate;
        this.showToast('Tanggal selesai sewa tidak boleh lebih awal dari tanggal mulai sewa.', 'error');
        return;
      }
      const reqArea = Number(this.landRentalForm.area_m2 || 0);
      const quota = this.getLandQuotaStats();
      if (!Number.isFinite(reqArea) || reqArea <= 0) {
        this.showToast('Luas lahan yang disewa harus lebih besar dari 0 m².', 'error');
        return;
      }
      if (reqArea > quota.remaining) {
        this.showToast(`Luas diminta (${reqArea} m²) melebihi sisa kuota tersedia (${quota.remaining} m² dari total ${quota.total} m²).`, 'error');
        return;
      }

      try {
        const res = await this.runGas('apiCreateLandRental', this.session.token, {
          ...this.landRentalForm,
          supervisor_name: this.isApplicantLecturer() ? '' : this.landRentalForm.supervisor_name,
          land_id: String(landInfo.land_id || this.landRentalForm.land_id).trim(),
          land_type: landInfo.land_type || '',
          land_name: landInfo.land_name || '',
          renter_name: this.landRentalForm.renter_name || this.session?.full_name || '-',
          renter_nim_nip: this.session?.nim_nip || '-',
          unit_prodi: this.landRentalForm.unit_prodi || this.session?.unit_prodi || '-',
        });
        // Dokumen Bukti Penyewaan Lahan hanya dibuat & ditandatangani setelah disetujui Kepala Laboratorium (approve_kalab)
        this.showToast(res.message || 'Permohonan penyewaan lahan berhasil dikirim.');
        const nextMinStart = this.getMinLandStartDate();
        this.landRentalForm = {
          land_id: '',
          renter_name: this.session?.full_name || '',
          unit_prodi: String(this.session?.unit_prodi || '').trim() === '-' ? '' : String(this.session?.unit_prodi || '').trim(),
          rental_scope: 'Internal',
          activity_type: 'Penelitian',
          activity_title: '',
          supervisor_name: '',
          area_m2: 10,
          start_date: nextMinStart,
          end_date: nextMinStart,
          notes: ''
        };
        await this.loadWorkspaceBundle(true);
      } catch (e) {
        this.showToast(e.message, 'error');
      }
    },

    // SUBMIT 2: PENGAJUAN PRAKTIKUM TERPADU (1 Dokumen & 1 Antrean Persetujuan)
    async submitPracticum() {
      if (!this.practicumForm.lab_id) {
        this.showToast('Silakan pilih laboratorium pelaksanaan praktikum.', 'error');
        return;
      }
      const unitProdiVal = String(this.practicumForm.unit_prodi || '').trim();
      if (!unitProdiVal || unitProdiVal === '-') {
        this.showToast('Unit / Program Studi wajib diisi.', 'error');
        return;
      }
      if (!String(this.practicumForm.activity_title || '').trim()) {
        this.showToast('Nama Mata Kuliah wajib diisi.', 'error');
        return;
      }
      if (!String(this.practicumForm.acara || '').trim()) {
        this.showToast('Acara / Modul Praktikum wajib diisi.', 'error');
        return;
      }
      const emptyManual = (this.practicumForm.warehouse_items || []).find(
        (w) => w.is_manual_fresh && !String(w.item_name || '').trim()
      );
      if (emptyManual) {
        this.showToast('Nama & spesifikasi Bahan Segar (Input Manual) wajib diisi.', 'error');
        return;
      }
      try {
        const payload = {
          ...this.practicumForm,
          activity_type: 'Praktikum',
          unified_practicum: true
        };
        const res = await this.runGas('apiCreatePracticumPackage', this.session.token, payload);
        const createdBooking = res?.booking || res?.data?.booking || res?.data || {};
        const createdPkgId =
          res?.booking_id ||
          res?.data?.booking_id ||
          res?.package_id ||
          createdBooking?.booking_id ||
          createdBooking?.id ||
          res?.id;
		  
        // Otomatis generate PDF Penggunaan Ruangan / Praktikum Terpadu & unggah ke Google Drive
        let driveArchived = false;
        if (createdPkgId) {
          try {
            const labObj = (this.publicData?.labs || this.labs || []).find((l) => l.lab_id === payload.lab_id);
            const nowIso = new Date().toISOString();
            const docRecord = {
              ...createdBooking,
              ...payload,
              booking_id: createdPkgId,
              lab_name: labObj?.lab_name || createdBooking?.lab_name || payload.lab_id,
              pic_name: payload.pic_name || createdBooking?.pic_name || this.session?.full_name || '-',
              pic_email: this.session?.email || createdBooking?.pic_email || '',
              pic_nim_nip: payload.pic_nim_nip || createdBooking?.pic_nim_nip || this.session?.nim_nip || '-',
              created_at: createdBooking?.created_at || nowIso,
              approved_by: createdBooking?.approved_by || `${this.session?.full_name || 'Pemohon'} (Pemohon)`,
              approved_at: createdBooking?.approved_at || nowIso,
              status: res?.status || createdBooking?.status || 'booked',
              is_unified_practicum: true
            };

            let roomArchived = false;
            let practicumArchived = false;

            // 1. Generate & unggah Formulir Penggunaan Ruangan (kode BKG) ke folder Booking Documents
            if (typeof this.buildRoomBookingDocPayload === 'function') {
              const roomDoc = await this.buildRoomBookingDocPayload(docRecord);
              if (roomDoc?.base64DataUrl) {
                const roomAttachRes = await this.runGas(
                  'apiAttachBookingDocument',
                  this.session.token,
                  createdPkgId,
                  roomDoc.base64DataUrl,
                  roomDoc.fileName || `Formulir_Penggunaan_Ruangan_${createdPkgId}.pdf`
                );
                roomArchived = Boolean(roomAttachRes?.booking_doc_url);
              }
            }

            // 2. Generate & unggah Formulir Pengajuan Praktikum Terpadu ke folder Practicum Documents
            if (typeof this.generateUnifiedPraktikumPdf === 'function') {
              const pracPdfDataUrl = await this.generateUnifiedPraktikumPdf(docRecord, { returnDataUrl: true });
              if (pracPdfDataUrl) {
                const pracAttachRes = await this.runGas(
                  'apiAttachPracticumDocument',
                  this.session.token,
                  createdPkgId,
                  pracPdfDataUrl,
                  `Formulir_Praktikum_Terpadu_${createdPkgId}.pdf`
                );
                practicumArchived = Boolean(pracAttachRes?.practicum_doc_url || pracAttachRes?.booking_doc_url);
              }
            }

            driveArchived = Boolean(roomArchived || practicumArchived);
            if (!driveArchived) {
              console.warn('PDF Penggunaan Ruangan & Pengajuan Praktikum tidak terbentuk.');
            }
          } catch (docErr) {
            console.error('Gagal mengunggah otomatis PDF praktikum ke Drive:', docErr);
            this.showToast('Pengajuan tersimpan, namun arsip otomatis ke Google Drive gagal: ' + (docErr?.message || docErr), 'error');
          }
        } else {
          console.warn('booking_id tidak ditemukan pada respons apiCreatePracticumPackage:', res);
        }

        if (driveArchived) {
          this.showToast('Pengajuan praktikum terpadu berhasil dibuat & dokumen terarsip ke Google Drive!');
        } else {
          this.showToast(res.message || 'Pengajuan praktikum terpadu berhasil dibuat.');
        }
        const cleanUnitProdi = String(this.session?.unit_prodi || '').trim();
        this.practicumForm = {
          lab_id: '',
          pic_name: this.session?.full_name || '',
          unit_prodi: cleanUnitProdi === '-' ? '' : cleanUnitProdi,
          activity_type: 'Praktikum',
          activity_title: '',
          acara: '',
          supervisor_name: '',
          booking_date: new Date().toISOString().slice(0, 10),
          start_time: '08:00',
          end_time: '10:00',
          participant_count: 40,
          notes: '',
          equipment_items: [],
          material_items: [],
          chemical_items: [],
          warehouse_items: []
        };
        await this.loadWorkspaceBundle(true);
        await this.loadPublicHome();
      } catch (e) {
        this.showToast(e.message, 'error');
      }
    },

    getBookingSlotConflictInfo() {
          const labId = this.bookingForm?.lab_id;
          const date = this.bookingForm?.booking_date;
          const start = this.bookingForm?.start_time;
          const end = this.bookingForm?.end_time;
          if (!labId || !date || !start || !end || start >= end) return null;
          const maxCap = this.getSelectedBookingLabMaxCapacity();
          const reqCount = this.bookingForm?.activity_type === 'Praktikum'
            ? maxCap
            : Math.max(1, Number(this.bookingForm?.participant_count || 1));
          const activeStatuses = ['pending_verification', 'verified_laboran', 'approved_kalab', 'approved'];
          const list = (this.dashboardData?.bookings || []).filter(b =>
            b.lab_id === labId &&
            String(b.booking_date || '').slice(0, 10) === date &&
            activeStatuses.includes(b.status) &&
            start < b.end_time &&
            end > b.start_time
          );
          const used = list.reduce((sum, b) => sum + Number(b.participant_count || 0), 0);
          if (used + reqCount > maxCap) {
            const names = list.map(b => `${b.activity_title || b.activity_type} (${b.start_time}-${b.end_time})`).join(', ');
            return `Slot ${start}-${end} pada ${date} sudah penuh (${used}/${maxCap} orang terpakai oleh: ${names}). Silakan pilih jam atau tanggal lain.`;
          }
          return null;
        },

    async processStep(type, id, step) {
          let reason = '';
          if (step === 'reject') {
            const input = await this.askPrompt('Masukkan alasan penolakan permohonan ini:', '', 'Alasan Penolakan', 'Tulis alasan penolakan...');
            if (input === null) return;
            reason = input;
          } else if (step === 'sign_supervisor') {
            const ok = await this.askConfirm(
              'Bubuhkan Tanda Tangan Mengetahui (Dosen / Penanggung Jawab) pada permohonan ini?',
              'Konfirmasi TTD Mengetahui'
            );
            if (!ok) return;
          } else if (step === 'approve_kalab') {
            const confirmMsg = this.isSuperAdmin()
              ? 'Setujui langsung permohonan ini atas nama Kepala Laboratorium / Super Admin?'
              : 'Setujui permohonan ini sebagai Kepala Laboratorium?';
            const ok = await this.askConfirm(confirmMsg, 'Konfirmasi Persetujuan');
            if (!ok) return;
          }
          try {
            const fn = type === 'land_rental'
              ? 'apiProcessLandRentalStep'
              : (type === 'booking' ? 'apiProcessRoomBookingStep' : (type === 'loan' ? 'apiProcessLoanStep' : 'apiProcessUsageStep'));
            const res = await this.runGas(fn, this.session.token, id, step, reason);

            if (type === 'land_rental' && step === 'approve_kalab') {
              try {
                const rentalObj = (this.dashData?.land_rentals || []).find((x) => x.rental_id === id);
                if (rentalObj && typeof this.buildLandRentalDocPayload === 'function') {
                  const nowIso = new Date().toISOString();
                  const enrichedRental = {
                    ...rentalObj,
                    status: res.status || 'approved',
                    approved_by: this.session?.full_name || rentalObj.approved_by,
                    approved_at: nowIso,
                    verified_by: rentalObj.verified_by || this.session?.full_name,
                    verified_at: rentalObj.verified_at || nowIso,
                  };
                  const docPayload = await this.buildLandRentalDocPayload(enrichedRental);
                  if (docPayload?.base64DataUrl) {
                    const signedUrl = await this.signGeneratedPdfDataUrl(
                      docPayload.base64DataUrl,
                      `Formulir Penggunaan Lahan / Rumah Kaca #${id}`
                    );
                    const attachRes = await this.runGas(
                      'apiAttachLandRentalDocument',
                      this.session.token,
                      id,
                      signedUrl,
                      docPayload.fileName
                    );
                    if (attachRes?.rental_doc_url) {
                      rentalObj.rental_doc_url = attachRes.rental_doc_url;
                      this.showToast('Formulir Penggunaan Lahan berhasil disetujui & otomatis diarsipkan ke Google Drive.');
                    }
                  }
                }
              } catch (docErr) {
                console.warn('Arsip otomatis Formulir Penggunaan Lahan ke Google Drive gagal:', docErr);
                this.showToast('Penyewaan lahan disetujui, namun arsip otomatis ke Google Drive gagal: ' + docErr.message, 'error');
              }
            } else if (type === 'loan' && step === 'approve_kalab') {
              try {
                const loanObj = (this.dashData?.loans || []).find((x) => x.loan_id === id);
                if (loanObj && typeof this.buildEquipmentLoanDocPayload === 'function') {
                  const nowIso = new Date().toISOString();
                  const enrichedLoanForDoc = {
                    ...loanObj,
                    status: res.status || 'borrowed',
                    handover_role: this.session?.active_role || (Array.isArray(this.session?.roles) ? this.session.roles.join(', ') : (this.session?.roles || '')),
                    approved_by: this.session?.full_name || loanObj.approved_by,
                    approved_at: nowIso,
                    verified_by: loanObj.verified_by || this.session?.full_name,
                    verified_at: loanObj.verified_at || nowIso,
                  };
                  const docPayload = await this.buildEquipmentLoanDocPayload(enrichedLoanForDoc);
                  if (docPayload?.base64DataUrl) {
                    await this.runGas('apiAttachLoanDocument', this.session.token, id, docPayload.base64DataUrl, docPayload.fileName);
                  }
                }
              } catch (docErr) {
                console.warn('Arsip otomatis ke Google Drive gagal:', docErr);
                this.showToast('Peminjaman disetujui, namun arsip otomatis ke Google Drive gagal: ' + docErr.message, 'error');
              }
            } else if (type === 'booking' && step === 'approve_kalab') {
              try {
                const bookingObj = (this.dashData?.bookings || []).find((x) => x.booking_id === id);
                if (bookingObj && typeof this.buildRoomBookingDocPayload === 'function') {
                  const nowIso = new Date().toISOString();
                  const enrichedBookingForDoc = {
                    ...bookingObj,
                    status: res.status || 'approved',
                    approved_by: this.session?.full_name || bookingObj.approved_by,
                    approved_at: nowIso,
                    verified_by: bookingObj.verified_by || this.session?.full_name,
                    verified_at: bookingObj.verified_at || nowIso,
                  };
                  const docPayload = await this.buildRoomBookingDocPayload(enrichedBookingForDoc);
                  if (docPayload?.base64DataUrl) {
                    await this.runGas('apiAttachBookingDocument', this.session.token, id, docPayload.base64DataUrl, docPayload.fileName);
                  }
                }
              } catch (docErr) {
                console.warn('Arsip otomatis dokumen ruangan ke Google Drive gagal:', docErr);
                this.showToast('Penggunaan ruangan disetujui, namun arsip otomatis ke Google Drive gagal: ' + docErr.message, 'error');
              }
            } else if (type === 'usage' && step === 'approve_kalab') {
              try {
                const usageObj = (this.dashData?.usages || []).find((x) => x.usage_id === id);
                if (usageObj && typeof this.buildMaterialUsageDocPayload === 'function') {
                  const nowIso = new Date().toISOString();
                  const enrichedUsageForDoc = {
                    ...usageObj,
                    status: res.status || 'approved',
                    approved_by: this.session?.full_name || usageObj.approved_by,
                    approved_at: nowIso,
                    verified_by: usageObj.verified_by || this.session?.full_name,
                    verified_at: usageObj.verified_at || nowIso,
                  };
                  const docPayload = await this.buildMaterialUsageDocPayload(enrichedUsageForDoc);
                  if (docPayload?.base64DataUrl) {
                    await this.runGas('apiAttachUsageDocument', this.session.token, id, docPayload.base64DataUrl, docPayload.fileName);
                  }
                }
              } catch (docErr) {
                console.warn('Arsip otomatis dokumen bahan/kimia ke Google Drive gagal:', docErr);
                this.showToast('Penggunaan bahan disetujui, namun arsip otomatis ke Google Drive gagal: ' + docErr.message, 'error');
              }
            }

            this.showToast(res.message || 'Status permohonan berhasil diperbarui');
            await this.loadWorkspaceBundle(true);
            await this.loadPublicHome();
          } catch (e) { this.showToast(e.message, 'error'); }
        },

    editLoanModal: { open: false, loanId: '', labId: '', status: '', isPracticum: false, items: [], labEquipments: [] },

    async cancelTransaction(type, id) {
          const reason = await this.askPrompt(
            'Masukkan alasan pembatalan permohonan ini:',
            '',
            'Batalkan Permohonan',
            'Tulis alasan pembatalan...'
          );
          if (reason === null) return;
          try {
            const res = await this.runGas('apiCancelTransaction', this.session.token, type, id, reason);
            this.showToast(res.message || 'Permohonan berhasil dibatalkan');
            await this.loadWorkspaceBundle(true);
            await this.loadPublicHome();
          } catch (e) {
            this.showToast(e.message, 'error');
          }
        },

    async deleteTransaction(type, id) {
          const ok = await this.askConfirm(
            `Hapus permanen data transaksi ${id}? Jika stok masih tertahan/dipinjam, stok akan otomatis dikembalikan ke inventaris.`,
            'Hapus Data Transaksi (Super Admin)'
          );
          if (!ok) return;
          try {
            const res = await this.runGas('apiDeleteTransaction', this.session.token, type, id);
            this.showToast(res.message || 'Data transaksi berhasil dihapus');
            await this.loadWorkspaceBundle(true);
            await this.loadPublicHome();
          } catch (e) {
            this.showToast(e.message, 'error');
          }
        },

    async saveEditedLoanItems() {
          if (!this.editLoanModal.items || this.editLoanModal.items.length === 0) {
            this.showToast('Minimal harus terdapat 1 item alat.', 'error');
            return;
          }
          const invalidItem = this.editLoanModal.items.find(
            (it) => !String(it.item_id || '').trim() || Number(it.qty_requested || 0) <= 0
          );
          if (invalidItem) {
            this.showToast('Pastikan setiap baris alat sudah dipilih dan jumlah minimal 1 unit.', 'error');
            return;
          }
          try {
            const targetLoanId = this.editLoanModal.loanId;
            const res = await this.runGas(
              'apiUpdateEquipmentLoanItems',
              this.session.token,
              targetLoanId,
              this.editLoanModal.items
            );
            this.showToast(res.message || 'Daftar alat peminjaman berhasil diperbarui');
            this.editLoanModal.open = false;
            await this.loadWorkspaceBundle(true);
            await this.loadPublicHome();

            // Perbarui arsip PDF di Google Drive jika transaksi sudah disetujui / pasca serah terima
            const updatedLoan = (this.dashData?.loans || []).find((x) => x.loan_id === targetLoanId);
            if (
              updatedLoan &&
              ['approved', 'approved_kalab', 'borrowed', 'return_requested', 'returned_partial', 'returned'].includes(String(updatedLoan.status || '')) &&
              typeof this.buildEquipmentLoanDocPayload === 'function'
            ) {
              try {
                const docPayload = await this.buildEquipmentLoanDocPayload(updatedLoan);
                if (docPayload?.base64DataUrl) {
                  await this.runGas(
                    'apiAttachLoanDocument',
                    this.session.token,
                    updatedLoan.loan_id,
                    docPayload.base64DataUrl,
                    docPayload.fileName
                  );
                }
              } catch (docErr) {
                console.warn('Pembaruan arsip PDF pasca edit/tambah alat gagal:', docErr);
              }
            }
          } catch (e) {
            this.showToast(e.message, 'error');
          }
        },

    openUserReturnModal(loan) {
          const items = this.uniqueLoanItems(loan.items || []);
          const unreturned = items.filter((it) => it.return_status !== 'returned');
          if (unreturned.length === 0) {
            this.showToast('Seluruh item pada transaksi ini sudah dikembalikan.', 'error');
            return;
          }
          this.returnAssessmentModal = {
            open: true,
            mode: 'user_request',
            loanId: loan.loan_id,
            borrowerName: loan.borrower_name || '',
            labName: loan.lab_name || '',
            notes: '',
            items: items.map((it) => {
              const qtyReq = Number(it.qty_requested || 1);
              const qtyDone = Number(it.qty_returned_good || 0) + Number(it.qty_returned_minor_dmg || 0) + Number(it.qty_returned_damaged || 0);
              const qtyRem = Math.max(0, qtyReq - qtyDone);
              const alreadyReturned = it.return_status === 'returned' || qtyRem <= 0;
              return {
                loan_item_id: it.loan_item_id,
                eq_inv_id: it.eq_inv_id,
                item_id: it.item_id,
                item_name: it.item_name,
                qty_requested: qtyReq,
                qty_already_returned: qtyDone,
                qty_remaining: qtyRem,
                qty_to_return: qtyRem > 0 ? qtyRem : 0, // Default seluruh sisa unit, bisa disesuaikan (misal 3 dari 6)
                already_returned: alreadyReturned,
                return_status: it.return_status || '',
                selected: !alreadyReturned,
                return_condition: it.return_condition || 'Baik',
                condition_notes: '',
              };
            }),
          };
        },

    canManageReturn() {
          return this.isSuperAdmin() || this.hasRole('Kepala Laboratorium') || this.hasRole('Laboran');
        },

    renderLoanItemsHtml(items) {
          const unique = this.uniqueLoanItems(items);
          if (unique.length === 0) return '<span class="text-slate-400">-</span>';
          const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
          return unique
            .map((it) => {
              const qtyReq = Number(it.qty_requested || 0);
              const qtyDone = Number(it.qty_returned_good || 0) + Number(it.qty_returned_minor_dmg || 0) + Number(it.qty_returned_damaged || 0);
              const cond = it.return_condition || it.initial_condition || 'Baik';
              let badge = '';
              if (it.return_status === 'returned' || (qtyReq > 0 && qtyDone >= qtyReq)) {
                badge = ' <span class="text-[10px] font-bold text-emerald-700">(Sudah Kembali)</span>';
              } else if (qtyDone > 0) {
                badge = ` <span class="text-[10px] font-bold text-amber-700">(Kembali ${qtyDone}/${qtyReq})</span>`;
              } else if (it.return_status === 'return_requested') {
                badge = ' <span class="text-[10px] font-bold text-indigo-700">(Diajukan Kembali)</span>';
              }
              return `<div>${esc(it.item_name)} (${qtyReq}) [${esc(cond)}]${badge}</div>`;
            })
            .join('');
        },

    getTransactionNotes(row) {
          if (!row) return '-';
          const parts = [];
          if (row.rejection_reason) {
            const prefix = row.status === 'cancelled' ? 'Alasan Batal: ' : 'Alasan Tolak: ';
            parts.push(prefix + row.rejection_reason);
          }
          if (row.return_notes) parts.push('Catatan Kembali: ' + row.return_notes);
          if (row.notes && !parts.includes(row.notes)) parts.push(row.notes);
          if (Array.isArray(row.items)) {
            row.items.forEach((it) => {
              if (it.condition_notes) parts.push(`${it.item_name}: ${it.condition_notes}`);
            });
          }
          return parts.length > 0 ? parts.join(' | ') : '-';
        },

   returnAssessmentModal: { open: false, mode: 'staff_assess', loanId: '', borrowerName: '', labName: '', items: [], notes: '' },

    getUniqueUsageItems(items) {
      const list = Array.isArray(items) ? items : [];
      const seen = new Set();
      const result = [];
      for (const it of list) {
        const key = String(it?.item_id || it?.item_name || '').trim().toUpperCase();
        if (!key || seen.has(key)) continue;
        seen.add(key);
        result.push(it);
      }
      return result;
    },

    formatUniqueUsageItems(items) {
      const unique = this.getUniqueUsageItems(items);
      if (unique.length === 0) return '-';
      return unique
        .map((it) => `${it.item_name || it.item_id} (${it.qty_requested} ${it.unit || ''})`.trim())
        .join('\n');
    },

    editUsageModal: { open: false, saving: false, usageId: '', labId: '', items: [] },

    openEditUsageItemsModal(usage) {
      if (!usage) return;
      this.editUsageModal = {
        open: true,
        saving: false,
        usageId: usage.usage_id,
        labId: usage.lab_id || '',
        items: (usage.items || []).map((it) => ({
          usage_item_id: it.usage_item_id || '',
          item_id: it.item_id,
          item_name: it.item_name || it.item_id,
          category: it.category || (String(it.item_id || '').toUpperCase().startsWith('KIM-') ? 'Bahan Kimia' : 'Bahan'),
          unit: it.unit || '',
          qty_requested: Number(it.qty_requested || 1)
        }))
      };
    },

    async saveEditUsageItems() {
      if (!this.editUsageModal.usageId) return;
      this.editUsageModal.saving = true;
      try {
        const payloadItems = (this.editUsageModal.items || [])
          .filter((it) => Number(it.qty_requested) > 0)
          .map((it) => ({
            item_id: it.item_id,
            category: it.category,
            qty_requested: Number(it.qty_requested)
          }));
        const res = await this.runGas(
          'apiUpdateMaterialUsageItems',
          this.session.token,
          this.editUsageModal.usageId,
          payloadItems
        );
        if (res?.success) {
          this.showToast(res.message || 'Item penggunaan bahan berhasil diperbarui.', 'success');
          this.editUsageModal.open = false;
          await this.loadWorkspaceBundle(true);
        } else {
          this.showToast(res?.message || 'Gagal memperbarui item bahan.', 'error');
        }
      } catch (e) {
        this.showToast(e?.message || 'Gagal memperbarui item bahan.', 'error');
      } finally {
        this.editUsageModal.saving = false;
      }
    },

	async openEditLoanItemsModal(loan) {
          let allEqs = Array.isArray(this.invCache?.Alat) && this.invCache.Alat.length > 0
            ? this.invCache.Alat
            : [];
          if (allEqs.length === 0) {
            try {
              const res = await this.runGas('apiGetInventory', this.session.token, 'Alat', loan.lab_id);
              allEqs = res?.items || [];
            } catch (e) {}
          }
          const labEqs = allEqs.filter((e) => e.location_id === loan.lab_id);
          const uniqueItems = this.uniqueLoanItems(loan.items || []);
          const clonedItems = uniqueItems.map((it) => {
            const matchedEq = labEqs.find((e) => e.eq_inv_id === it.eq_inv_id) ||
                              labEqs.find((e) => e.item_id === it.item_id);
            const displayName = matchedEq
              ? `${matchedEq.item_name} (Sisa: ${matchedEq.qty_available})`
              : `${it.item_name}`;
            const qtyDone =
              Number(it.qty_returned_good || 0) +
              Number(it.qty_returned_minor_dmg || 0) +
              Number(it.qty_returned_damaged || 0);
            return {
              loan_item_id: it.loan_item_id || '',
              eq_inv_id: matchedEq ? matchedEq.eq_inv_id : it.eq_inv_id,
              item_id: it.item_id,
              item_name: matchedEq ? matchedEq.item_name : it.item_name,
              search_text: displayName,
              dropdown_open: false,
              qty_requested: Number(it.qty_requested || 1),
              qty_returned_done: qtyDone,
              is_locked_returned: it.return_status === 'returned' || qtyDone > 0,
              initial_condition: ['Baik', 'Rusak Ringan', 'Rusak Berat'].includes(it.initial_condition)
                ? it.initial_condition
                : 'Baik',
            };
          });
          this.editLoanModal = {
            open: true,
            loanId: loan.loan_id,
            labId: loan.lab_id,
            status: String(loan.status || ''),
            isPracticum: this.isPracticumLoan(loan),
            items: clonedItems,
            labEquipments: labEqs,
          };
        },

    filterEditModalEquipments(query) {
          const list = Array.isArray(this.editLoanModal?.labEquipments) ? this.editLoanModal.labEquipments : [];
          const raw = String(query || '').trim().toLowerCase();
          // Abaikan akhiran "(Sisa: X)" saat memfilter agar seluruh daftar tetap terlihat ketika kolom baru diklik
          const cleanQuery = raw.replace(/\s*\(sisa:\s*\d+\)\s*$/i, '').trim();
          if (!cleanQuery) return list;
          return list.filter((eq) =>
            String(eq.item_name || '').toLowerCase().includes(cleanQuery) ||
            String(eq.item_id || '').toLowerCase().includes(cleanQuery)
          );
        },

    toggleAllReturnItems(checked) {
          (this.returnAssessmentModal.items || []).forEach((it) => {
            if (!it.already_returned) it.selected = Boolean(checked);
          });
        },

    openReturnAssessmentModal(loan) {
          const items = this.uniqueLoanItems(loan.items || []);
          if (items.length === 0) return;
          const hasRequestedItems = items.some((it) => it.return_status === 'return_requested');
          this.returnAssessmentModal = {
            open: true,
            mode: 'staff_assess',
            loanId: loan.loan_id,
            borrowerName: loan.borrower_name || '',
            labName: loan.lab_name || '',
            notes: loan.return_notes || '',
            items: items.map((it) => {
              const qtyReq = Number(it.qty_requested || 1);
              const qtyDone = Number(it.qty_returned_good || 0) + Number(it.qty_returned_minor_dmg || 0) + Number(it.qty_returned_damaged || 0);
              const qtyRem = Math.max(0, qtyReq - qtyDone);
              const alreadyReturned = it.return_status === 'returned' || qtyRem <= 0;
              const defaultChecked = !alreadyReturned && (hasRequestedItems ? it.return_status === 'return_requested' : true);

              // Baca jumlah ajuan user dari catatan "[Ajuan Kembali: X unit]" bila ada
              const noteStr = String(it.condition_notes || '');
              const reqMatch = noteStr.match(/\[Ajuan Kembali:\s*(\d+)\s*unit\]/i);
              const parsedReqQty = reqMatch ? Math.min(qtyRem, Math.max(1, Number(reqMatch[1]))) : qtyRem;

              return {
                loan_item_id: it.loan_item_id,
                eq_inv_id: it.eq_inv_id,
                item_id: it.item_id,
                item_name: it.item_name,
                qty_requested: qtyReq,
                qty_already_returned: qtyDone,
                qty_remaining: qtyRem,
                qty_to_return: qtyRem > 0 ? parsedReqQty : 0,
                already_returned: alreadyReturned,
                return_status: it.return_status || '',
                selected: defaultChecked,
                return_condition: it.return_condition || 'Baik',
                condition_notes: noteStr,
              };
            }),
          };
        },

    async submitReturnAssessmentModal() {
          const modal = this.returnAssessmentModal;
          if (!modal.loanId || modal.items.length === 0) return;
          const selectedItems = modal.items.filter((it) => !it.already_returned && it.selected);
          if (selectedItems.length === 0) {
            this.showToast('Pilih minimal 1 item alat yang akan dikembalikan.', 'error');
            return;
          }

          for (const it of selectedItems) {
            const q = Number(it.qty_to_return || 0);
            if (!Number.isFinite(q) || q < 1 || q > Number(it.qty_remaining || 1)) {
              this.showToast(`Jumlah kembali untuk "${it.item_name}" harus antara 1 s.d. ${it.qty_remaining} unit.`, 'error');
              return;
            }
          }

          try {
            if (modal.mode === 'user_request') {
              const reqItems = selectedItems.map((it) => ({
                loan_item_id: it.loan_item_id,
                item_id: it.item_id,
                qty_returned: Math.round(Number(it.qty_to_return || it.qty_remaining)),
              }));
              const res = await this.runGas(
                'apiUserRequestReturn',
                this.session.token,
                modal.loanId,
                reqItems,
                modal.notes || ''
              );
              this.showToast(res.message || 'Permintaan pengembalian alat berhasil dikirim');
              this.returnAssessmentModal.open = false;
              await this.loadWorkspaceBundle(true);
              return;
            }

            const payloadItems = selectedItems.map((it) => ({
              loan_item_id: it.loan_item_id,
              eq_inv_id: it.eq_inv_id,
              item_id: it.item_id,
              qty_returned: Math.round(Number(it.qty_to_return || it.qty_remaining)),
              return_condition: it.return_condition || 'Baik',
              condition_notes: it.condition_notes || modal.notes || '',
            }));
            const res = await this.runGas(
              'apiProcessLoanReturnAssessment',
              this.session.token,
              modal.loanId,
              payloadItems,
              modal.notes || ''
            );
            this.showToast(res.message || 'Pengembalian alat diterima dan stok diperbarui');
            this.returnAssessmentModal.open = false;
            await this.loadWorkspaceBundle(true);
            await this.loadPublicHome();

            // Buat & unggah otomatis dokumen PDF peminjaman terbaru (status returned / returned_partial) ke Google Drive
            try {
              const refreshedLoan = (this.dashData?.loans || []).find((x) => x.loan_id === modal.loanId);
              if (refreshedLoan && typeof this.buildEquipmentLoanDocPayload === 'function') {
                const nowIso = new Date().toISOString();
                const enrichedReturnedLoan = {
                  ...refreshedLoan,
                  status: res?.status || refreshedLoan.status || 'returned',
                  handover_by: refreshedLoan.handover_by || this.session?.full_name || '',
                  handover_role: this.session?.active_role || (Array.isArray(this.session?.roles) ? this.session.roles.join(', ') : (this.session?.roles || '')),
                  returned_at: refreshedLoan.returned_at || nowIso,
                  return_notes: modal.notes || refreshedLoan.return_notes || '',
                };
                const docPayload = await this.buildEquipmentLoanDocPayload(enrichedReturnedLoan);
                if (docPayload?.base64DataUrl) {
                  await this.runGas(
                    'apiAttachLoanDocument',
                    this.session.token,
                    modal.loanId,
                    docPayload.base64DataUrl,
                    docPayload.fileName
                  );
                  await this.loadWorkspaceBundle(true);
                }
              }
            } catch (docErr) {
              console.warn('Pembuatan/unggah otomatis PDF saat pengembalian gagal:', docErr);
            }
          } catch (e) {
            this.showToast(e.message, 'error');
          }
        }
  };
}