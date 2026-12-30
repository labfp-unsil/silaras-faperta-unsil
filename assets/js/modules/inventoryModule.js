export function createInventoryModule() {
  return {
    invCache: { Alat: [], Bahan: [], 'Bahan Kimia': [] },

    inventoryList: [],

    invLocationFilter: 'ALL',

    invSearch: '',

    invSortOrder: 'asc',

    invViewMode: 'grid',

    invDetailModal: { open: false, item: null },

    quickBorrowModal: { open: false, item: null, qty: 1 },

    invFormModal: { open: false, is_edit: false, data: {} },

    invFormSuggestions: [],

    // State Menu Alat Perbaikan & Rusak
        damagedEquipmentList: [],

    damagedLocationFilter: 'ALL',

    damagedConditionFilter: 'ALL',

    damagedSearch: '',

    damagedViewMode: 'grid',

    damagedDetailModal: { open: false, item: null, nextCondition: 'Baik', processQty: 1, notes: '' },

    // Riwayat isian Maker/Type/Spek, Satuan, Mata Kuliah, Grade & GHS
    savedMakerHistory: [],
    savedUnitHistory: [],
    savedCourseHistory: [],
    savedGradeHistory: [],
    savedGhsHistory: [],

    masterFormModal: { open: false, is_edit: false, data: {} },

    masterItemsList: [],

    masterCategoryFilter: 'ALL',

    masterSearch: '',

    masterSortOrder: 'asc',

    loadLocalInputHistories() {
          try {
            const makers = JSON.parse(localStorage.getItem('SILARAS_MAKER_HISTORY') || '[]');
            const units = JSON.parse(localStorage.getItem('SILARAS_UNIT_HISTORY') || '[]');
            const courses = JSON.parse(localStorage.getItem('SILARAS_COURSE_HISTORY') || '[]');
            const grades = JSON.parse(localStorage.getItem('SILARAS_GRADE_HISTORY') || '[]');
            const ghsList = JSON.parse(localStorage.getItem('SILARAS_GHS_HISTORY') || '[]');
            if (Array.isArray(makers)) this.savedMakerHistory = makers;
            if (Array.isArray(units)) this.savedUnitHistory = units;
            if (Array.isArray(courses)) this.savedCourseHistory = courses;
            if (Array.isArray(grades)) this.savedGradeHistory = grades;
            if (Array.isArray(ghsList)) this.savedGhsHistory = ghsList;
          } catch (e) {}
        },

    recordInputHistory(maker, unit, course = '', grade = '', ghs = '') {
          const saveUnique = (val, arr, storageKey) => {
            const clean = String(val || '').trim();
            if (clean && clean !== '-' && !arr.some(x => x.toLowerCase() === clean.toLowerCase())) {
              arr.push(clean);
              localStorage.setItem(storageKey, JSON.stringify(arr));
            }
          };
          saveUnique(maker, this.savedMakerHistory, 'SILARAS_MAKER_HISTORY');
          saveUnique(unit, this.savedUnitHistory, 'SILARAS_UNIT_HISTORY');
          saveUnique(course, this.savedCourseHistory, 'SILARAS_COURSE_HISTORY');
          saveUnique(grade, this.savedGradeHistory, 'SILARAS_GRADE_HISTORY');
          saveUnique(ghs, this.savedGhsHistory, 'SILARAS_GHS_HISTORY');
        },

    getMakerHistoryOptions() {
          const set = new Set(this.savedMakerHistory || []);
          (this.masterItemsList || []).forEach(m => {
            const v = String(m.maker_type_spec || '').trim();
            if (v && v !== '-') set.add(v);
          });
          return Array.from(set).sort((a, b) => a.localeCompare(b, 'id', { sensitivity: 'base' }));
        },

    getUnitHistoryOptions() {
          const defaults = ['Unit', 'Buah', 'Set', 'Gram', 'Kg', 'mL', 'Liter', 'Botol', 'Pack', 'Lembar'];
          const set = new Set([...defaults, ...(this.savedUnitHistory || [])]);
          (this.masterItemsList || []).forEach(m => {
            const v = String(m.unit || '').trim();
            if (v && v !== '-') set.add(v);
          });
          return Array.from(set).sort((a, b) => a.localeCompare(b, 'id', { sensitivity: 'base' }));
        },

    getCourseHistoryOptions() {
          const set = new Set(this.savedCourseHistory || []);
          (this.warehouseData?.courses || []).forEach(c => {
            const v = String(c || '').trim();
            if (v && v !== '-') set.add(v);
          });
          return Array.from(set).sort((a, b) => a.localeCompare(b, 'id', { sensitivity: 'base' }));
        },

    getGradeHistoryOptions() {
          const defaults = ['PA (Pro Analis)', 'Teknis', 'HPLC Grade', 'GC Grade', 'Food Grade', 'Pharmaceutical Grade'];
          const set = new Set([...defaults, ...(this.savedGradeHistory || [])]);
          (this.masterItemsList || []).forEach(m => {
            const g = String(m.grade || '').trim();
            const mod = String(m.model || '').trim();
            if (g && g !== '-') set.add(g);
            if (mod && mod !== '-') set.add(mod);
          });
          return Array.from(set).sort((a, b) => a.localeCompare(b, 'id', { sensitivity: 'base' }));
        },

    getGhsHistoryOptions() {
          const defaults = [
            'Flammable (Mudah Terbakar)',
            'Corrosive (Korosif)',
            'Toxic (Beracun)',
            'Oxidizer (Pengoksidasi)',
            'Irritant / Harmful (Iritan)',
            'Health Hazard (Bahaya Kesehatan)',
            'Environmental Hazard (Bahaya Lingkungan)',
            'Compressed Gas (Gas Bertekanan)',
            'Explosive (Mudah Meledak)',
            'Non-Hazardous (Aman)'
          ];
          const set = new Set([...defaults, ...(this.savedGhsHistory || [])]);
          (this.masterItemsList || []).forEach(m => {
            const ghs = String(m.ghs_symbol || '').trim();
            const haz = String(m.hazard_class || '').trim();
            if (ghs && ghs !== '-') set.add(ghs);
            if (haz && haz !== '-') set.add(haz);
          });
          return Array.from(set).sort((a, b) => a.localeCompare(b, 'id', { sensitivity: 'base' }));
        },

    onLocationFilterChange(newLabId, source) {
          if (!this.session) return;
          this.session.active_lab_id = newLabId || 'ALL';
          this.invLocationFilter = this.session.active_lab_id;
          this.damagedLocationFilter = this.session.active_lab_id;
          localStorage.setItem('SILARAS_SESSION', JSON.stringify(this.session));

          if (source === 'inv') {
            this.loadInventory();
          } else if (source === 'damaged') {
            if ((this.damagedEquipmentList || []).length === 0) {
              this.loadDamagedEquipment(false);
            }
          }
        },

    getActiveLabLabel() {
          if (!this.session || !this.session.active_lab_id || this.session.active_lab_id === 'ALL') {
            return 'Semua Lokasi Akses';
          }
          if (this.session.active_lab_id === 'GUDANG') {
			const gudang = (this.session.accessible_labs || []).find(l => l.lab_id === 'GUDANG');
			return gudang ? gudang.lab_name : 'Gudang Utama Fakultas';
		  }
          const found = (this.session.accessible_labs || []).find(l => l.lab_id === this.session.active_lab_id);
          return found ? found.lab_name : this.session.active_lab_id;
        },

    currentInvCategory() {
          if (this.activeMenu === 'inv_bahan') return 'Bahan';
          if (this.activeMenu === 'inv_kimia') return 'Bahan Kimia';
          return 'Alat';
        },

    async loadInventory() {
          try {
            const cat = this.currentInvCategory();
            const res = await this.runGas('apiGetInventory', this.session.token, cat, this.invLocationFilter);
            this.inventoryList = res.items || [];
            if (this.invLocationFilter === 'ALL') {
              this.invCache[cat] = this.inventoryList;
            }
          } catch (e) {
            this.showToast(e.message, 'error');
          }
        },

    filteredInventory() {
          const q = this.invSearch.toLowerCase().trim();
          const base = (this.inventoryList || []).filter(r =>
            !q ||
            (r.item_name || '').toLowerCase().includes(q) ||
            (r.item_id || '').toLowerCase().includes(q) ||
            (r.maker_type_spec || '').toLowerCase().includes(q) ||
            (r.condition_status || '').toLowerCase().includes(q)
          );
          return this.sortByItemName(base, this.invSortOrder);
        },

    getConditionBadgeClass(status) {
          const s = String(status || 'Baik').trim();
          if (s === 'Rusak Berat') return 'bg-red-600 text-white';
          if (s === 'Rusak Ringan') return 'bg-amber-500 text-white';
          return 'bg-emerald-600 text-white';
        },

    damagedCount() {
          return (this.damagedEquipmentList || []).filter(r => {
            const cond = String(r.condition_status || '');
            return cond === 'Rusak Ringan' || cond === 'Rusak Berat';
          }).length;
        },

    async loadDamagedEquipment(forceRefresh = false, silent = false) {
      try {
        const runner = silent ? this.runGasSilent.bind(this) : this.runGas.bind(this);
            if (!forceRefresh && this.bundleLoaded && (this.invCache['Alat'] || []).length > 0) {
              this.damagedEquipmentList = (this.invCache['Alat'] || []).filter(r =>
                r.condition_status === 'Rusak Ringan' || r.condition_status === 'Rusak Berat'
              );
              return;
            }
            const res = await runner('apiGetInventory', this.session.token, 'Alat', 'ALL');
            const allAlat = res.items || [];
            this.invCache['Alat'] = allAlat;
            this.damagedEquipmentList = allAlat.filter(r =>
              r.condition_status === 'Rusak Ringan' || r.condition_status === 'Rusak Berat'
            );
          } catch (e) {
            this.showToast(e.message, 'error');
          }
        },

    filteredDamagedEquipment() {
          const q = this.damagedSearch.toLowerCase().trim();
          const list = (this.damagedEquipmentList || []).filter(r => {
            const cond = String(r.condition_status || '');
            if (cond !== 'Rusak Ringan' && cond !== 'Rusak Berat') return false;
            if (this.damagedLocationFilter && this.damagedLocationFilter !== 'ALL' && r.location_id !== this.damagedLocationFilter) {
              return false;
            }
            if (this.damagedConditionFilter && this.damagedConditionFilter !== 'ALL' && cond !== this.damagedConditionFilter) {
              return false;
            }
            if (q) {
              const hay = `${r.item_name || ''} ${r.item_id || ''} ${r.location_name || ''} ${r.maker_type_spec || ''} ${r.damage_notes || ''}`.toLowerCase();
              if (!hay.includes(q)) return false;
            }
            return true;
          });
          return this.sortByItemName(list, 'asc');
        },

    openDamagedDetailModal(row) {
          if (!row) return;
          const maxQty = Number(row.qty_total || row.qty_available || 1);
          this.damagedDetailModal = {
            open: true,
            item: { ...row },
            nextCondition: row.condition_status === 'Rusak Berat' ? 'Rusak Ringan' : 'Baik',
            processQty: maxQty,
            notes: row.damage_notes || ''
          };
        },

    async submitQuickConditionUpdate() {
          const item = this.damagedDetailModal.item;
          if (!item) return;
          const maxQty = Number(item.qty_total || item.qty_available || 0);
          const procQty = Number(this.damagedDetailModal.processQty || 0);

          if (!procQty || procQty < 1 || procQty > maxQty) {
            this.showToast(`Jumlah unit diproses harus antara 1 s.d. ${maxQty}`, 'error');
            return;
          }

          try {
            const payload = {
              ...item,
              condition_status: this.damagedDetailModal.nextCondition,
              original_condition_status: item.condition_status,
              split_qty: procQty,
              max_split_qty: maxQty,
              damage_notes: this.damagedDetailModal.notes
            };
            const res = await this.runGas('apiSaveInventoryItem', this.session.token, 'Alat', payload);
            this.damagedDetailModal.open = false;
            this.showToast(res.message || 'Status kondisi alat berhasil diperbarui');
            await this.loadDamagedEquipment(true);
            if (this.activeMenu === 'inv_alat') {
              await this.loadInventory();
            }
          } catch (e) {
            this.showToast(e.message, 'error');
          }
        },

    isWarehouseLocation(itemOrLocId) {
          if (!itemOrLocId) return false;
          const locId = typeof itemOrLocId === 'string'
            ? itemOrLocId
            : (itemOrLocId.location_id || itemOrLocId.lab_id || '');
          const locName = typeof itemOrLocId === 'object'
            ? (itemOrLocId.location_name || itemOrLocId.lab_name || '')
            : '';
          const normId = String(locId).trim().toUpperCase();
          const normName = String(locName).trim().toLowerCase();
          return normId === 'GUDANG' || normId.startsWith('GUDANG-') || normName.includes('gudang');
        },

    openInvDetailModal(row) {
          if (row && this.isWarehouseLocation(row) && row.is_public_catalog !== false) {
            row.is_public_catalog = false;
          }
          this.invDetailModal = { open: true, item: row };
        },

	getInvItemHistory(item) {
      if (!item) return [];
      const itemId = String(item.item_id || '').trim().toLowerCase();
      const itemName = String(item.item_name || '').trim().toLowerCase();
      const isEquipment = this.currentInvCategory() === 'Alat' || String(item.category || '').trim().toLowerCase() === 'alat';

      if (isEquipment) {
        // Riwayat Peminjaman Peralatan (Siapa saja yang pakai)
        const loans = Array.isArray(this.dashData?.loans) ? this.dashData.loans : [];
        const rows = [];
        loans.forEach((loan) => {
          const items = Array.isArray(loan.items) ? loan.items : [];
          items.forEach((it) => {
            const matchId = itemId && String(it.item_id || '').trim().toLowerCase() === itemId;
            const matchName = itemName && String(it.item_name || '').trim().toLowerCase() === itemName;
            if (matchId || matchName) {
              rows.push({
                person: loan.borrower_name || '-',
                id_num: loan.borrower_nim_nip || '-',
                qty: `${it.qty_requested ?? it.qty ?? 0} ${it.unit || item.unit || ''}`.trim(),
                date: `${loan.loan_date || '-'} s/d ${loan.due_date || '-'}`,
                note: loan.purpose || '-',
                status: loan.status || '-'
              });
            }
          });
        });
        return rows;
      }

      // Riwayat Pengambilan Bahan / Bahan Kimia (Siapa saja yang mengambil)
      const usages = Array.isArray(this.dashData?.usages) ? this.dashData.usages : [];
      const rows = [];
      usages.forEach((usage) => {
        const items = Array.isArray(usage.items) ? usage.items : [];
        items.forEach((it) => {
          const matchId = itemId && String(it.item_id || '').trim().toLowerCase() === itemId;
          const matchName = itemName && String(it.item_name || '').trim().toLowerCase() === itemName;
          if (matchId || matchName) {
            rows.push({
              person: usage.requester_name || '-',
              id_num: usage.requester_nim_nip || '-',
              qty: `${it.qty_used ?? it.qty_requested ?? it.qty ?? 0} ${it.unit || item.stock_unit || item.unit || ''}`.trim(),
              date: String(usage.usage_date || usage.created_at || '-').slice(0, 10),
              note: usage.purpose || '-',
              status: usage.status || '-'
            });
          }
        });
      });
      return rows;
    },

    async toggleEquipmentPublic(item, isPublic) {
          if (!item || !item.item_id) return;
          if (this.isWarehouseLocation(item)) {
            item.is_public_catalog = false;
            this.showToast('Peralatan di lokasi gudang otomatis tidak ditampilkan di publik.', 'error');
            return;
          }
          const prevVal = item.is_public_catalog !== false;
          item.is_public_catalog = !!isPublic;
          try {
            const res = await this.runGas('apiToggleEquipmentPublic', this.session.token, item.item_id, !!isPublic);
            (this.inventoryList || []).forEach(r => {
              if (r.item_id === item.item_id) r.is_public_catalog = !!isPublic;
            });
            (this.invCache['Alat'] || []).forEach(r => {
              if (r.item_id === item.item_id) r.is_public_catalog = !!isPublic;
            });
            (this.masterItemsList || []).forEach(m => {
              if (m.item_id === item.item_id) m.is_public_catalog = !!isPublic;
            });
            this.loadPublicHome();
            this.showToast(res.message || (isPublic ? 'Peralatan ditampilkan di katalog publik' : 'Peralatan disembunyikan dari katalog publik'));
          } catch (e) {
            item.is_public_catalog = prevVal;
            this.showToast(e.message, 'error');
          }
        },

    openInvFormModal(row) {
          this.invFormSuggestions = [];
          if (!this.masterItemsList || this.masterItemsList.length === 0) {
            this.runGasSilent('apiGetMasterItems', this.session.token)
              .then(res => { this.masterItemsList = res.items || []; })
              .catch(() => {});
          }
          if (row) {
            const currentCond = row.condition_status || 'Baik';
            const totalStock = Number(row.qty_total || row.qty_available || 0);
            this.invFormModal = {
              open: true,
              is_edit: true,
              data: {
				...row,
				expiry_date: row.expiry_date ? String(row.expiry_date).slice(0, 10) : '',
				grade: row.grade || row.model || '',
				ghs_symbol: row.ghs_symbol || row.hazard_class || '',
				qty_unit: row.qty_unit || 'Botol',
				stock_qty: Number(row.stock_qty ?? row.qty_available ?? 0),
				stock_unit: row.stock_unit || row.unit || 'mL',
				condition_status: currentCond,
				original_condition_status: currentCond,
				split_qty: totalStock > 0 ? totalStock : 1,
				max_split_qty: totalStock,
				damage_notes: row.damage_notes || '',
				photo_base64: ''
			  }
            };
          } else {
            this.invFormModal = {
              open: true,
              is_edit: false,
              data: {
				location_id: '',
				item_id: '',
				item_name: '',
				maker_type_spec: '',
				unit: '',
				acquisition_year: new Date().getFullYear(),
				bmn_category: '',
				condition_status: 'Baik',
				original_condition_status: 'Baik',
				split_qty: 1,
				max_split_qty: 1,
				damage_notes: '',
				qty_available: '',
				qty_unit: '',
				stock_qty: '',
				stock_unit: '',
				batch_lot: '',
				expiry_date: '',
				cas_number: '',
				grade: '',
				ghs_symbol: '',
				storage_position: '',
				photo_base64: '',
				photo_url: ''
			  }
            };
          }
        },

    searchMasterForInvForm() {
          const q = (this.invFormModal.data.item_name || '').toLowerCase().trim();
          const cat = this.currentInvCategory();
          if (!q) {
            this.invFormSuggestions = [];
            if (!this.invFormModal.is_edit) {
              this.invFormModal.data.item_id = '';
            }
            return;
          }

          const matches = (this.masterItemsList || []).filter(m =>
            m.category === cat &&
            ((m.item_name || '').toLowerCase().includes(q) || (m.item_id || '').toLowerCase().includes(q))
          );

          if (!this.invFormModal.is_edit) {
            const exact = matches.find(m => (m.item_name || '').toLowerCase() === q);
            if (!exact) {
              this.invFormModal.data.item_id = '';
            }
          }

          this.invFormSuggestions = matches.slice(0, 8);
        },

    selectInvFormSuggestion(m) {
      this.invFormModal.data.item_id = m.item_id || '';
      this.invFormModal.data.item_name = m.item_name || '';
      this.invFormModal.data.maker_type_spec = m.maker_type_spec || '';
      this.invFormModal.data.unit = m.unit || '';
      this.invFormModal.data.qty_unit = m.qty_unit || 'Botol';
      this.invFormModal.data.stock_unit = m.stock_unit || m.unit || 'mL';
      this.invFormModal.data.cas_number = m.cas_number || '';
      this.invFormModal.data.grade = m.grade || m.model || '';
      this.invFormModal.data.ghs_symbol = m.ghs_symbol || m.hazard_class || '';
      if (m.acquisition_year) this.invFormModal.data.acquisition_year = m.acquisition_year;
      if (m.bmn_category) this.invFormModal.data.bmn_category = m.bmn_category;
      if (!this.invFormModal.data.photo_base64) {
        this.invFormModal.data.photo_url = m.photo_url || '';
      }
      this.invFormSuggestions = [];
    },

    async submitInventoryForm() {
          try {
            const cat = this.currentInvCategory();
            const d = this.invFormModal.data;
            if (cat === 'Alat' && this.invFormModal.is_edit && d.condition_status !== d.original_condition_status) {
              const maxSplit = Number(d.max_split_qty || d.qty_available || 0);
              const splitVal = Number(d.split_qty || 0);
              if (!splitVal || splitVal < 1 || splitVal > maxSplit) {
                this.showToast(`Jumlah unit dipisahkan harus antara 1 s.d. ${maxSplit}`, 'error');
                return;
              }
            }
            const res = await this.runGas('apiSaveInventoryItem', this.session.token, cat, d);
            this.recordInputHistory(d.maker_type_spec, d.unit, d.course_name, d.grade, d.ghs_symbol);
            if (['Bahan', 'Bahan Kimia'].includes(cat) && d.qty_unit) {
              this.recordInputHistory('', d.qty_unit);
            }
            this.invFormModal.open = false;
            this.invFormSuggestions = [];
            this.showToast(res.message);

            // Segarkan inventaris aktif, masterItemsList, cache gudang, dan katalog publik
            const refreshTasks = [
              this.loadInventory(),
              this.runGasSilent('apiGetMasterItems', this.session.token)
                .then(mRes => { this.masterItemsList = mRes?.items || []; })
                .catch(() => {})
            ];
            if (cat === 'Alat') {
              refreshTasks.push(this.loadDamagedEquipment(true));
            }
            if ((this.warehouseData?.stock || []).length > 0 && typeof this.loadWarehouse === 'function') {
              refreshTasks.push(this.loadWarehouse());
            }
            await Promise.all(refreshTasks);
            if (typeof this.loadPublicHome === 'function') {
              this.loadPublicHome();
            }
          } catch (e) {
            this.showToast(e.message, 'error');
          }
        },

    async deleteInventoryItem(item) {
          const ok = await this.askConfirm('Yakin ingin menghapus data inventaris ini? (Dibatalkan otomatis jika masih dipinjam/dipesan)', 'Hapus Inventaris');
          if (!ok) return;
          try {
            const invId = item.eq_inv_id || item.mat_inv_id || item.chem_inv_id;
            const res = await this.runGas('apiDeleteInventoryItem', this.session.token, this.currentInvCategory(), invId);
            this.invDetailModal.open = false;
            this.showToast(res.message);
            await this.loadInventory();
            if (this.currentInvCategory() === 'Alat') {
              await this.loadDamagedEquipment(true);
            }
          } catch (e) {
            this.showToast(e.message, 'error');
          }
        },

    async clearBorrowedEquipment(item) {
      if (!this.session?.is_super_admin) {
        this.showToast('Hanya Super Admin yang dapat mengnolkan jumlah alat dipinjam.', 'error');
        return;
      }
      const borrowed = Number(item?.qty_borrowed || 0);
      if (borrowed <= 0) {
        this.showToast('Jumlah alat dipinjam sudah 0.', 'error');
        return;
      }
      const ok = await this.askConfirm(
        `Yakin ingin mengnolkan ${borrowed} unit "${item.item_name}" yang tercatat dipinjam? Unit akan dikembalikan ke stok tersedia.`,
        'Clear Alat Dipinjam (Super Admin)'
      );
      if (!ok) return;
      try {
        const res = await this.runGas('apiSaveInventoryItem', this.session.token, 'Alat', {
          eq_inv_id: item.eq_inv_id,
          location_id: item.location_id,
          reset_borrowed: true
        });
        this.showToast(res.message || 'Jumlah alat dipinjam berhasil dinolkan.');
        if (this.invDetailModal?.open && res.record) {
          this.invDetailModal.item = { ...this.invDetailModal.item, ...res.record };
        }
        await this.loadInventory();
        if (typeof this.loadWorkspaceBundle === 'function') {
          await this.loadWorkspaceBundle(true);
        }
      } catch (e) {
        this.showToast(e.message, 'error');
      }
    },

    quickRequestFromDetail(item) {
          if (!item) return;
          if (this.currentInvCategory() === 'Alat') {
            this.quickBorrowModal = {
              open: true,
              item: { ...item },
              qty: 1
            };
          } else {
            this.invDetailModal.open = false;
            const cat = this.currentInvCategory();
            this.usageForm.category = cat;
            this.usageForm.lab_id = item.location_id;
            this.usageForm.items = [{
              inv_id: item.mat_inv_id || item.chem_inv_id,
              item_id: item.item_id,
              item_name: item.item_name,
              expiry_date: item.expiry_date || '',
              qty: 1,
              unit: cat === 'Bahan Kimia' ? (item.stock_unit || item.unit || 'mL') : (item.unit || '')
            }];
            this.navigate('guna_bahan');
          }
        },

    confirmQuickBorrowModal() {
          const item = this.quickBorrowModal.item;
          if (!item) return;
          const maxAvail = Number(item.qty_available || 0);
          const qtyReq = Math.round(Number(this.quickBorrowModal.qty || 0));

          if (qtyReq <= 0) {
            this.showToast('Jumlah alat yang dipinjam minimal 1 unit.', 'error');
            return;
          }
          if (qtyReq > maxAvail) {
            this.showToast(`Jumlah pinjam (${qtyReq}) melebihi stok tersedia (${maxAvail} ${item.unit || 'Unit'}).`, 'error');
            return;
          }

          this.quickBorrowModal.open = false;
          this.invDetailModal.open = false;
          this.loanForm.lab_id = item.location_id;
          this.loanForm.items = [{
            eq_inv_id: item.eq_inv_id,
            item_id: item.item_id,
            item_name: item.item_name,
            qty: qtyReq,
            unit: item.unit || 'Unit'
          }];
          this.navigate('pinjam_alat');
        },

    async loadMasterItems() {
          try {
            const res = await this.runGas('apiGetMasterItems', this.session.token);
            this.masterItemsList = res.items || [];
          } catch (e) { this.showToast(e.message, 'error'); }
        },

    filteredMasterItems() {
          const q = (this.masterSearch || '').toLowerCase().trim();
          const filtered = (this.masterItemsList || []).filter(m => {
            if (this.masterCategoryFilter && this.masterCategoryFilter !== 'ALL' && m.category !== this.masterCategoryFilter) {
              return false;
            }
            if (!q) return true;
            return (
              (m.item_name || '').toLowerCase().includes(q) ||
              (m.item_id || '').toLowerCase().includes(q) ||
              (m.maker_type_spec || '').toLowerCase().includes(q) ||
              (m.cas_number || '').toLowerCase().includes(q)
            );
          });
          return this.sortByItemName(filtered, this.masterSortOrder);
        },

    openMasterFormModal(item) {
          if (item) {
            this.masterFormModal = {
              open: true,
              is_edit: true,
              data: { ...item, photo_base64: '' }
            };
          } else {
            this.masterFormModal = {
              open: true,
              is_edit: false,
              data: {
                category: 'Alat',
                item_name: '',
                maker_type_spec: '',
                unit: 'Unit',
                cas_number: '',
                grade: '',
                ghs_symbol: '',
                is_public_catalog: true,
                photo_url: '',
                photo_base64: ''
              }
            };
          }
        },

    async submitMasterFormModal() {
          try {
            const d = this.masterFormModal.data;
            const res = await this.runGas('apiSaveMasterItem', this.session.token, d);
            this.recordInputHistory(d.maker_type_spec, d.unit, d.course_name, d.grade, d.ghs_symbol);
            if (d.category === 'Bahan Kimia') {
              this.recordInputHistory('', d.qty_unit);
            }
            this.masterFormModal.open = false;
            this.showToast(res.message || 'Master barang berhasil disimpan');

            // Segarkan Master Data sekaligus seluruh cache Inventaris, Gudang & Katalog Publik
            await this.loadMasterItems();
            if (typeof this.loadWorkspaceBundle === 'function') {
              await this.loadWorkspaceBundle(true);
            }
            if ((this.warehouseData?.stock || []).length > 0 && typeof this.loadWarehouse === 'function') {
              await this.loadWarehouse();
            }
            if (typeof this.loadPublicHome === 'function') {
              this.loadPublicHome();
            }
          } catch (e) {
            this.showToast(e.message, 'error');
          }
        },

    async deleteMasterItem(item) {
          const ok = await this.askConfirm(`Yakin ingin menghapus "${item.item_name}" (${item.item_id}) dari Master Data Barang?`, 'Hapus Master Barang');
          if (!ok) return;
          try {
            const res = await this.runGas('apiDeleteMasterItem', this.session.token, item.item_id);
            this.showToast(res.message || 'Master barang dihapus');
            await this.loadMasterItems();
          } catch (e) {
            this.showToast(e.message, 'error');
          }
        }
  };
}
