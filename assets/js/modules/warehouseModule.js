export function createWarehouseModule() {
  return {
    warehouseData: { stock: [], transactions: [], labs: [], takers: [], courses: [] },

    warehouseTab: 'stock',

    whViewMode: 'grid',

    whCategoryFilter: 'ALL',

    whMonthFilter: 'ALL',

    whYearFilter: 'ALL',

    whStockSearch: '',

    whSortOrder: 'asc',

    whLogSearch: '',

    whStockOpnameModal: {
      open: false,
      period_type: 'MONTHLY',
      month: String(new Date().getMonth() + 1).padStart(2, '0'),
      year: String(new Date().getFullYear()),
      category: 'ALL',
      officer_name: '',
      officer_nip: '',
      kasubag_name: '',
      kasubag_nip: ''
    },

    whLogReportModal: {
      open: false,
      log_type: 'IN',
      period_type: 'MONTHLY',
      month: String(new Date().getMonth() + 1).padStart(2, '0'),
      year: String(new Date().getFullYear()),
      category: 'ALL',
      officer_name: '',
      officer_nip: '',
      kasubag_name: '',
      kasubag_nip: ''
    },

    whInForm: { category: 'Alat', trx_date: new Date().toISOString().slice(0,10), item_id: '', item_name: '', course_name: '', maker_type_spec: '', unit: '', acquisition_year: '', bmn_category: '', batch_lot: '', expiry_date: '', cas_number: '', grade: '', ghs_symbol: '', qty: '', qty_unit: '', stock_qty: '', stock_unit: '', photo_base64: '', photo_url: '' },

    whInSuggestions: [],

    whOutForm: { taker_name: '', course_name: '', destination_lab_id: '', items: [] },

    signatureHasStroke: false,

    whDetailModal: { open: false, item: null },

    whEditModal: { open: false, data: {} },

    async loadWarehouse(silent = false) {
      try {
        const runner = silent ? this.runGasSilent.bind(this) : this.runGas.bind(this);
        const tasks = [runner('apiGetWarehouseData', this.session.token)];
        if (!this.masterItemsList || this.masterItemsList.length === 0) {
          tasks.push(this.runGasSilent('apiGetMasterItems', this.session.token));
        }
        const [res, masterRes] = await Promise.all(tasks);
        this.warehouseData = res;
        if (masterRes) {
          this.masterItemsList = Array.isArray(masterRes) ? masterRes : (masterRes?.items || []);
        }
      } catch (e) {
        if (!silent) this.showToast(e.message, 'error');
      }
    },

    getWarehouseAvailableYears() {
      const years = new Set([String(new Date().getFullYear())]);
      (this.warehouseData?.transactions || []).forEach(t => {
        const y = String(t.trx_date || '').slice(0, 4);
        if (/^\d{4}$/.test(y)) years.add(y);
      });
      (this.warehouseData?.stock || []).forEach(st => {
        const y = String(st.entry_date || st.updated_at || '').slice(0, 4);
        if (/^\d{4}$/.test(y)) years.add(y);
      });
      return Array.from(years).sort((a, b) => b.localeCompare(a));
    },

    openWhStockOpnameModal() {
      const now = new Date();
      const activeMonth = this.whMonthFilter && this.whMonthFilter !== 'ALL'
        ? this.whMonthFilter
        : String(now.getMonth() + 1).padStart(2, '0');
      const activeYear = this.whYearFilter && this.whYearFilter !== 'ALL'
        ? this.whYearFilter
        : String(now.getFullYear());

      this.whStockOpnameModal = {
        open: true,
        period_type: 'MONTHLY',
        month: activeMonth,
        year: activeYear,
        category: this.whCategoryFilter || 'ALL',
        officer_name: this.session?.full_name || '',
        officer_nip: this.session?.nim_nip && this.session.nim_nip !== '-' ? this.session.nim_nip : '',
        kasubag_name: this.whStockOpnameModal?.kasubag_name || '',
        kasubag_nip: this.whStockOpnameModal?.kasubag_nip || ''
      };
    },

    openWhLogReportModal(logType = 'IN') {
      const now = new Date();
      const activeMonth = String(now.getMonth() + 1).padStart(2, '0');
      const activeYear = String(now.getFullYear());

      this.whLogReportModal = {
        open: true,
        log_type: logType === 'OUT' ? 'OUT' : 'IN',
        period_type: 'MONTHLY',
        month: this.whLogReportModal?.month || activeMonth,
        year: this.whLogReportModal?.year || activeYear,
        category: 'ALL',
        officer_name: this.session?.full_name || '',
        officer_nip: this.session?.nim_nip && this.session.nim_nip !== '-' ? this.session.nim_nip : '',
        kasubag_name: this.whLogReportModal?.kasubag_name || this.whStockOpnameModal?.kasubag_name || '',
        kasubag_nip: this.whLogReportModal?.kasubag_nip || this.whStockOpnameModal?.kasubag_nip || ''
      };
    },

    buildWarehouseStockOpnameRows({ category = 'ALL', month = 'ALL', year = 'ALL', search = '' } = {}) {
      const q = String(search || '').toLowerCase().trim();
      const trxs = this.warehouseData?.transactions || [];
      const currentYear = String(new Date().getFullYear());

      const inByKey = new Map();
      const outByKey = new Map();
      const inByItem = new Map();
      const outByItem = new Map();
      const cumInByKey = new Map();
      const cumInByItem = new Map();

      const matchPeriod = (dateStr) => {
        const d = String(dateStr || '').slice(0, 10);
        if (!d) return month === 'ALL' && year === 'ALL';
        const y = d.slice(0, 4);
        const m = d.slice(5, 7);
        if (year !== 'ALL' && y !== year) return false;
        if (month !== 'ALL' && m !== month) return false;
        return true;
      };

      const isUpToPeriodEnd = (dateStr) => {
        if (month === 'ALL' && year === 'ALL') return true;
        const d = String(dateStr || '').slice(0, 10);
        if (!d) return true;
        const limitPrefix = month !== 'ALL'
          ? `${year === 'ALL' ? currentYear : year}-${month}`
          : `${year}-12`;
        return d.slice(0, 7) <= limitPrefix;
      };

      trxs.forEach(t => {
        const d = String(t.trx_date || '').slice(0, 10);
        const inSelectedPeriod = matchPeriod(d);
        const upToEnd = isUpToPeriodEnd(d);
        (t.items || []).forEach(it => {
          const itemId = String(it.item_id || '').trim();
          const batch = String(it.batch_lot || '').trim();
          const key = `${itemId}::${batch}`;
          const qty = Number(it.qty || 0);

          if (t.trx_type === 'IN') {
            if (inSelectedPeriod) {
              inByKey.set(key, (inByKey.get(key) || 0) + qty);
              inByItem.set(itemId, (inByItem.get(itemId) || 0) + qty);
            }
            if (upToEnd) {
              cumInByKey.set(key, (cumInByKey.get(key) || 0) + qty);
              cumInByItem.set(itemId, (cumInByItem.get(itemId) || 0) + qty);
            }
          } else if (t.trx_type === 'OUT') {
            if (upToEnd) {
              outByKey.set(key, (outByKey.get(key) || 0) + qty);
              outByItem.set(itemId, (outByItem.get(itemId) || 0) + qty);
            }
          }
        });
      });

      const enriched = (this.warehouseData?.stock || []).map(st => {
        const itemId = String(st.item_id || '').trim();
        const key = `${itemId}::${String(st.batch_lot || '').trim()}`;
        const hasDualUnit = ['Bahan', 'Bahan Kimia'].includes(st.category);
        const unitLabel = hasDualUnit ? (st.qty_unit || st.unit || 'Kemasan') : (st.unit || 'Unit');

        const fallbackAcqDate = /^\d{4}$/.test(String(st.acquisition_year || '').trim())
          ? `${String(st.acquisition_year).trim()}-01-01`
          : '';
        const entryDate = String(st.entry_date || fallbackAcqDate || st.updated_at || '').slice(0, 10);
        const entryYear = /^\d{4}$/.test(entryDate.slice(0, 4)) ? entryDate.slice(0, 4) : currentYear;

        const currentAvail = Number(st.qty_available ?? 0);
        const periodIn = inByKey.has(key) ? inByKey.get(key) : (inByItem.get(itemId) || 0);
        const cumIn = cumInByKey.has(key) ? cumInByKey.get(key) : (cumInByItem.get(itemId) || 0);
        const totalOut = outByKey.has(key) ? outByKey.get(key) : (outByItem.get(itemId) || 0);

        const isCarryover = year !== 'ALL' && entryYear < year;
        const baseTotal = Number(st.qty_total ?? st.qty_initial ?? currentAvail);

        const totalNum = (month === 'ALL' && year === 'ALL')
          ? Math.max(baseTotal, currentAvail + totalOut, periodIn)
          : isCarryover
            ? Math.max(0, (cumIn > 0 ? cumIn : baseTotal) - Math.max(0, totalOut - periodIn))
            : (periodIn > 0 ? periodIn : baseTotal);

        const sisaNum = (month === 'ALL' && year === 'ALL')
          ? currentAvail
          : Math.max(0, (cumIn > 0 ? cumIn : baseTotal) - totalOut);

        const totalDisplay = hasDualUnit && st.stock_qty !== undefined && st.stock_qty !== null
          ? `${totalNum} ${unitLabel} (${Number(st.stock_qty || 0)} ${st.stock_unit || st.unit || ''})`
          : `${totalNum} ${unitLabel}`;

        const sisaDisplay = hasDualUnit && st.stock_qty !== undefined && st.stock_qty !== null
          ? `${sisaNum} ${unitLabel} (${Number(st.stock_qty || 0)} ${st.stock_unit || st.unit || ''})`
          : `${sisaNum} ${unitLabel}`;

        return {
          ...st,
          _entry_date: entryDate,
          _entry_year: entryYear,
          _period_in: periodIn,
          _is_carryover: isCarryover,
          opname_total_num: totalNum,
          opname_sisa_num: sisaNum,
          opname_total_display: totalDisplay,
          opname_sisa_display: sisaDisplay
        };
      }).filter(st => {
        if (category && category !== 'ALL' && st.category !== category) return false;

        const currentAvail = Number(st.qty_available ?? 0);

        // 1. Jika filter tahun = 'ALL' (tampilan default Daftar Stok Gudang):
        //    Sembunyikan otomatis barang dari tahun-tahun sebelumnya yang stoknya sudah 0 (kosong)
        if (year === 'ALL') {
          if (st._entry_year < currentYear && currentAvail <= 0) return false;
        } else {
          // 2. Jika filter tahun/bulan tertentu dipilih (termasuk Export Laporan Stok Opname):
          const enteredInPeriod = matchPeriod(st._entry_date) || st._period_in > 0;
          if (!enteredInPeriod && !st._is_carryover) return false;

          // Jika barang berasal dari tahun sebelumnya (carryover) dan stoknya sudah 0,
          // sembunyikan otomatis dari daftar & laporan stok opname tahun berikutnya
          if (st._is_carryover && (currentAvail <= 0 || st.opname_sisa_num <= 0) && st._period_in <= 0) {
            return false;
          }
        }

        if (!q) return true;
        return (
          (st.item_name || '').toLowerCase().includes(q) ||
          (st.item_id || '').toLowerCase().includes(q) ||
          (st.category || '').toLowerCase().includes(q) ||
          (st.maker_type_spec || '').toLowerCase().includes(q) ||
          (st.cas_number || '').toLowerCase().includes(q)
        );
      });

      return this.sortByItemName(enriched, this.whSortOrder);
    },

    sortedWarehouseStock() {
      return this.buildWarehouseStockOpnameRows({
        category: this.whCategoryFilter,
        month: this.whMonthFilter,
        year: this.whYearFilter,
        search: this.whStockSearch
      });
    },

    flattenedWarehouseInLogs({ month = 'ALL', year = 'ALL', category = 'ALL', search } = {}) {
      const q = String(search !== undefined ? search : (this.whLogSearch || '')).toLowerCase().trim();
      const matchPeriod = (dateStr) => {
        const d = String(dateStr || '').slice(0, 10);
        if (!d) return month === 'ALL' && year === 'ALL';
        if (year !== 'ALL' && d.slice(0, 4) !== year) return false;
        if (month !== 'ALL' && d.slice(5, 7) !== month) return false;
        return true;
      };

      const trxs = (this.warehouseData.transactions || []).filter(
        t => t.trx_type === 'IN' && matchPeriod(t.trx_date)
      );
      const rows = [];
      trxs.forEach(t => {
        const items = t.items || [];
        if (items.length === 0) {
          if (category && category !== 'ALL') return;
          const fallbackRow = {
            row_key: (t.trx_id || 'IN') + '-empty',
            trx_id: t.trx_id,
            trx_date: t.trx_date,
            category: '-',
            item_id: '-',
            item_name: t.notes || 'Transaksi Barang Masuk (Detail item belum tercatat)',
            maker_type_spec: '',
            detail_info: '',
            qty: '-',
            unit: '',
            created_by: t.created_by || '-',
            notes: t.notes || '-'
          };
          if (!q || `${fallbackRow.trx_id} ${fallbackRow.item_name} ${fallbackRow.created_by} ${fallbackRow.notes}`.toLowerCase().includes(q)) {
            rows.push(fallbackRow);
          }
          return;
        }
        items.forEach((it, idx) => {
          if (category && category !== 'ALL' && it.category !== category) return;
          const detailParts = [];
          if (it.batch_lot && it.batch_lot !== '-') detailParts.push('Batch: ' + it.batch_lot);
          if (it.expiry_date) detailParts.push('Exp: ' + it.expiry_date);
          if (it.cas_number) detailParts.push('CAS: ' + it.cas_number);
          if (it.grade) detailParts.push('Grade: ' + it.grade);
          if (it.ghs_symbol) detailParts.push('GHS: ' + it.ghs_symbol);
          if (it.acquisition_year) detailParts.push('Thn: ' + it.acquisition_year);
          if (it.bmn_category) detailParts.push(it.bmn_category);
          const row = {
            row_key: (t.trx_id || 'IN') + '-' + (it.trx_item_id || idx),
            trx_id: t.trx_id,
            trx_date: t.trx_date,
            category: it.category || '-',
            item_id: it.item_id || '-',
            item_name: it.item_name || '-',
            maker_type_spec: it.maker_type_spec || '',
            detail_info: detailParts.join(' | '),
            qty: it.qty || 0,
            unit: it.category === 'Bahan Kimia' ? (it.qty_unit || 'Botol') : (it.unit || ''),
            created_by: t.created_by || '-',
            notes: t.notes || '-'
          };
          if (!q || `${row.trx_id} ${row.item_id} ${row.item_name} ${row.category} ${row.maker_type_spec} ${row.detail_info} ${row.created_by} ${row.notes}`.toLowerCase().includes(q)) {
            rows.push(row);
          }
        });
      });
      return rows;
    },

    filteredWarehouseOutLogs({ month = 'ALL', year = 'ALL', category = 'ALL', search } = {}) {
      const q = String(search !== undefined ? search : (this.whLogSearch || '')).toLowerCase().trim();
      const matchPeriod = (dateStr) => {
        const d = String(dateStr || '').slice(0, 10);
        if (!d) return month === 'ALL' && year === 'ALL';
        if (year !== 'ALL' && d.slice(0, 4) !== year) return false;
        if (month !== 'ALL' && d.slice(5, 7) !== month) return false;
        return true;
      };

      const trxs = (this.warehouseData.transactions || [])
        .filter(t => t.trx_type === 'OUT' && matchPeriod(t.trx_date))
        .map(t => {
          if (!category || category === 'ALL') return t;
          const filteredItems = (t.items || []).filter(it => it.category === category);
          return { ...t, items: filteredItems };
        })
        .filter(t => (!category || category === 'ALL') || (t.items && t.items.length > 0));

      if (!q) return trxs;
      return trxs.filter(t => {
        const itemNames = (t.items || []).map(i => `${i.item_id} ${i.item_name}`).join(' ');
        const hay = `${t.trx_id} ${t.trx_date} ${t.destination_lab_name} ${t.taker_name} ${t.course_name} ${t.created_by} ${itemNames}`.toLowerCase();
        return hay.includes(q);
      });
    },

    resetWhInForm(keepCategory = false) {
          const cat = keepCategory ? (this.whInForm.category || 'Alat') : 'Alat';
		  this.whInForm = {
			category: cat,
			trx_date: new Date().toISOString().slice(0, 10),
			item_id: '',
			item_name: '',
			course_name: '',
            maker_type_spec: '',
            unit: '',
            acquisition_year: '',
            bmn_category: '',
            batch_lot: '',
            expiry_date: '',
            cas_number: '',
            grade: '',
            ghs_symbol: '',
            qty: '',
            qty_unit: '',
            stock_qty: '',
            stock_unit: '',
            photo_base64: '',
            photo_url: ''
          };
          this.whInSuggestions = [];
        },

    openWhDetailModal(item) {
          this.whDetailModal = { open: true, item };
        },

	getWhItemOutHistory(item) {
      if (!item) return [];
      const itemId = String(item.item_id || '').trim().toLowerCase();
      const itemName = String(item.item_name || '').trim().toLowerCase();
      const trxs = Array.isArray(this.warehouseData?.transactions) ? this.warehouseData.transactions : [];

      return trxs
        .filter((t) => {
          const isOut = String(t.trx_type || t.type || '').trim().toUpperCase() === 'OUT';
          if (!isOut) return false;
          const matchId = itemId && String(t.item_id || '').trim().toLowerCase() === itemId;
          const matchName = itemName && String(t.item_name || '').trim().toLowerCase() === itemName;
          return matchId || matchName;
        })
        .map((t) => ({
          person: t.taker_name || '-',
          course: t.course_name || '-',
          lab: t.destination_lab_name || t.destination_lab_id || '-',
          qty: `${t.qty ?? 0} ${t.unit || item.unit || ''}`.trim(),
          date: String(t.trx_date || t.created_at || '-').slice(0, 10)
        }));
    },

    openWhEditModal(item) {
      this.whDetailModal.open = false;
      const cat = item.category || 'Bahan';
      const itemBatch = item.batch_lot === '-' ? '' : String(item.batch_lot || '').trim();

      // Ambil tanggal masuk asli dari Log Barang Masuk (IN) agar tidak tertimpa tanggal hari ini
      const matchedInLog = (this.flattenedWarehouseInLogs() || []).find(
        (log) => log.item_id === item.item_id && (!itemBatch || (log.detail_info || '').includes(itemBatch))
      ) || (this.flattenedWarehouseInLogs() || []).find((log) => log.item_id === item.item_id);

      const resolvedTrxDate = item.entry_date || matchedInLog?.trx_date || new Date().toISOString().slice(0, 10);
      const resolvedCourse = (item.proposing_course && item.proposing_course !== '-' ? item.proposing_course : '') || (matchedInLog?.course && matchedInLog.course !== '-' ? matchedInLog.course : '');

      const initQty = Number(item.qty_available || 0);
      const initStock = Number(item.stock_qty ?? item.qty_available ?? 0);
      const stockPerUnit = initQty > 0 ? (initStock / initQty) : 0;

      this.whEditModal = {
        open: true,
        stockPerUnit,
        data: {
          inv_id: item.inv_id,
          eq_inv_id: cat === 'Alat' ? item.inv_id : '',
          chem_inv_id: cat === 'Bahan Kimia' ? item.inv_id : '',
          mat_inv_id: (cat !== 'Alat' && cat !== 'Bahan Kimia') ? item.inv_id : '',
          item_id: item.item_id,
          old_category: cat, // WAJIB ADA agar tidak dianggap pindah kategori
          category: cat,
          trx_date: resolvedTrxDate,
          item_name: item.item_name || '',
          course_name: resolvedCourse,
          maker_type_spec: item.maker_type_spec || '',
          unit: item.unit || '',
          batch_lot: itemBatch,
          expiry_date: item.expiry_date || '',
          cas_number: item.cas_number || '',
          grade: item.grade || '',
          ghs_symbol: item.ghs_symbol || '',
          qty_available: initQty,
          qty_unit: item.qty_unit || 'Botol',
          stock_qty: initStock,
          stock_unit: item.stock_unit || item.unit || 'mL',
          photo_url: item.photo_url || '',
          photo_base64: ''
        }
      };
    },

    onWhEditQtyInput() {
      const ratio = Number(this.whEditModal?.stockPerUnit || 0);
      if (ratio > 0) {
        const q = Number(this.whEditModal.data.qty_available || 0);
        this.whEditModal.data.stock_qty = Number((q * ratio).toFixed(4));
      }
    },

    onWhEditStockInput() {
      const q = Number(this.whEditModal?.data?.qty_available || 0);
      const s = Number(this.whEditModal?.data?.stock_qty || 0);
      if (q > 0 && s >= 0) {
        this.whEditModal.stockPerUnit = s / q;
      }
    },

    getWhEditMergeCandidate() {
      const d = this.whEditModal?.data;
      if (!d || !d.open && !this.whEditModal?.open) return null;
      if (d.category === 'Alat') return null;
      const exp = String(d.expiry_date || '').trim();
      const name = String(d.item_name || '').trim().toLowerCase();
      return (this.warehouseData.stock || []).find(st =>
        st.inv_id !== d.inv_id &&
        st.category === d.category &&
        (st.item_id === d.item_id || String(st.item_name || '').trim().toLowerCase() === name) &&
        String(st.expiry_date || '').trim() === exp
      ) || null;
    },

    async submitWhEditModal() {
      try {
        const d = { ...this.whEditModal.data };
        d.course_name = String(d.course_name || '').trim();
        d.proposing_course = d.course_name;
        if (['Bahan', 'Bahan Kimia'].includes(d.category)) {
          d.qty_unit = String(d.qty_unit || '').trim();
          d.stock_unit = String(d.stock_unit || d.unit || '').trim();
          d.unit = d.stock_unit || d.unit;
        }
        const res = await this.runGas('apiUpdateWarehouseStockItem', this.session.token, d);
        this.recordInputHistory(d.maker_type_spec, d.unit, d.course_name);
        if (['Bahan', 'Bahan Kimia'].includes(d.category) && d.qty_unit) {
          this.recordInputHistory('', d.qty_unit);
        }
        this.whEditModal.open = false;
        this.showToast(res.message || 'Detail barang gudang berhasil diperbarui');

        await Promise.all([
          this.loadWarehouse(),
          this.runGasSilent('apiGetMasterItems', this.session.token)
            .then(mRes => { this.masterItemsList = mRes?.items || []; })
            .catch(() => {})
        ]);

        // Segarkan juga cache inventaris & katalog publik agar seluruh menu ikut ter-update
        if (typeof this.loadWorkspaceBundle === 'function') {
          await this.loadWorkspaceBundle(true);
        }
        if (typeof this.loadPublicHome === 'function') {
          this.loadPublicHome();
        }
      } catch (e) {
        this.showToast(e.message, 'error');
      }
    },

    async deleteWarehouseStockItem(item) {
          const ok = await this.askConfirm(`Yakin ingin menghapus "${item.item_name}" (${item.item_id}) dari Stok Gudang Pusat?`, 'Hapus Barang Gudang');
          if (!ok) return;
          try {
            const res = await this.runGas('apiDeleteWarehouseStockItem', this.session.token, item.category, item.inv_id);
            this.whDetailModal.open = false;
            this.showToast(res.message || 'Barang berhasil dihapus dari gudang');
            await this.loadWarehouse();
          } catch (e) {
            this.showToast(e.message, 'error');
          }
        },

    async searchMasterForWhIn() {
		  const q = (this.whInForm.item_name || '').toLowerCase().trim();
		  const cat = String(this.whInForm.category || '').toLowerCase().trim();

		  if (!q) {
			this.whInSuggestions = [];
			this.whInForm.item_id = '';
			return;
		  }

		  // Pastikan masterItemsList sudah terisi di memori browser (jika belum, ambil sekali saja)
		  if (!this.masterItemsList || this.masterItemsList.length === 0) {
			try {
			  const res = await this.runGasSilent('apiGetMasterItems', this.session.token);
			  this.masterItemsList = Array.isArray(res) ? res : (res?.items || []);
			} catch (e) {
			  console.error('Gagal memuat master data:', e);
			}
		  }

		  // Filter langsung di memori browser (Instan / 0 ms)
		  this.whInSuggestions = (this.masterItemsList || [])
			.filter(m => String(m.category || '').toLowerCase().trim() === cat)
			.filter(m =>
			  String(m.item_name || '').toLowerCase().includes(q) ||
			  String(m.item_id || '').toLowerCase().includes(q) ||
			  String(m.maker_type_spec || '').toLowerCase().includes(q)
			)
			.slice(0, 15);
		},

    selectWhInSuggestion(s) {
          this.whInForm.item_id = s.item_id || '';
          this.whInForm.item_name = s.item_name || '';
          this.whInForm.maker_type_spec = s.maker_type_spec || '';
          this.whInForm.unit = s.unit || '';
          this.whInForm.qty_unit = s.qty_unit || '';
          this.whInForm.stock_unit = s.stock_unit || '';
          this.whInForm.cas_number = s.cas_number || '';
          this.whInForm.grade = s.grade || s.model || '';
          this.whInForm.ghs_symbol = s.ghs_symbol || s.hazard_class || '';
          if (s.acquisition_year) this.whInForm.acquisition_year = s.acquisition_year;
          if (s.bmn_category) this.whInForm.bmn_category = s.bmn_category;
          this.whInForm.photo_url = s.photo_url || '';
          this.whInSuggestions = [];
          this.autoCalcWhInStock();
        },

    autoCalcWhInStock() {
      if (!['Bahan', 'Bahan Kimia'].includes(this.whInForm.category)) return;
      const name = String(this.whInForm.item_name || '').trim();
      if (!name) return;

      // Cari pola angka + satuan (abaikan angka persen seperti 70% / 96%)
      const regex = /(\d+(?:[.,]\d+)?)\s*(liter|ltr|l|ml|mililiter|kg|kilogram|gram|gr|g|mg|miligram|pcs|buah|lembar|batang|butir|biji)\b/gi;
      const matches = [...name.matchAll(regex)];
      if (matches.length === 0) return;

      const last = matches[matches.length - 1];
      const packSize = parseFloat(last[1].replace(',', '.'));
      const rawUnit = last[2].toLowerCase();
      if (!Number.isFinite(packSize) || packSize <= 0) return;

      // Peta dimensi & faktor konversi ke satuan dasar (mL untuk volume, gram untuk massa)
      const unitMap = {
        liter: { dim: 'vol', factor: 1000, small: 'mL' },
        ltr: { dim: 'vol', factor: 1000, small: 'mL' },
        l: { dim: 'vol', factor: 1000, small: 'mL' },
        ml: { dim: 'vol', factor: 1, small: 'mL' },
        mililiter: { dim: 'vol', factor: 1, small: 'mL' },
        kg: { dim: 'mass', factor: 1000, small: 'gram' },
        kilogram: { dim: 'mass', factor: 1000, small: 'gram' },
        gram: { dim: 'mass', factor: 1, small: 'gram' },
        gr: { dim: 'mass', factor: 1, small: 'gram' },
        g: { dim: 'mass', factor: 1, small: 'gram' },
        mg: { dim: 'mass', factor: 0.001, small: 'mg' },
        miligram: { dim: 'mass', factor: 0.001, small: 'mg' },
        pcs: { dim: 'count', factor: 1, small: 'pcs' },
        buah: { dim: 'count', factor: 1, small: 'buah' },
        lembar: { dim: 'count', factor: 1, small: 'lembar' },
        batang: { dim: 'count', factor: 1, small: 'batang' },
        butir: { dim: 'count', factor: 1, small: 'butir' },
        biji: { dim: 'count', factor: 1, small: 'biji' }
      };

      const src = unitMap[rawUnit];
      if (!src) return;

      // Jika satuan stok masih kosong, sarankan otomatis satuan terkecil (liter -> mL, kg -> gram)
      if (!String(this.whInForm.stock_unit || '').trim()) {
        this.whInForm.stock_unit = src.small;
        this.whInForm.unit = src.small;
      }

      const qty = Number(this.whInForm.qty);
      if (!Number.isFinite(qty) || qty <= 0) return;

      const targetKey = String(this.whInForm.stock_unit || '').trim().toLowerCase();
      const dst = unitMap[targetKey];
      if (!dst || dst.dim !== src.dim) return;

      const result = qty * packSize * (src.factor / dst.factor);
      this.whInForm.stock_qty = Math.round(result * 10000) / 10000;
    },

    async submitWarehouseIn() {
          try {
            const d = { ...this.whInForm };
            if (['Bahan', 'Bahan Kimia'].includes(d.category)) {
              d.qty_unit = String(d.qty_unit || '').trim();
              d.stock_unit = String(d.stock_unit || d.unit || '').trim();
              d.unit = d.stock_unit || d.unit;
            }
            const res = await this.runGas('apiWarehouseStockIn', this.session.token, d);
            this.recordInputHistory(d.maker_type_spec, d.unit);
            if (['Bahan', 'Bahan Kimia'].includes(d.category) && d.qty_unit) {
              this.recordInputHistory('', d.qty_unit);
            }
            this.showToast(res.message);
            this.resetWhInForm(true);

            await Promise.all([
              this.loadWarehouse(),
              this.runGasSilent('apiGetMasterItems', this.session.token)
                .then(mRes => { this.masterItemsList = mRes?.items || []; })
                .catch(() => {})
            ]);
          } catch (e) {
            this.showToast(e.message, 'error');
          }
        },

    initSignaturePad(forceReset = false) {
          const canvas = document.getElementById('whSignatureCanvas');
          if (!canvas) return;
          const ctx = canvas.getContext('2d');
          ctx.lineWidth = 2.5;
          ctx.lineCap = 'round';
          ctx.strokeStyle = '#064E3B';

          if (forceReset) {
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            this.signatureHasStroke = false;
          }

          if (canvas.dataset.bound === '1') return;
          canvas.dataset.bound = '1';

          let drawing = false;
          const getPos = (e) => {
            const rect = canvas.getBoundingClientRect();
            const clientX = e.touches ? e.touches[0].clientX : e.clientX;
            const clientY = e.touches ? e.touches[0].clientY : e.clientY;
            return { x: (clientX - rect.left) * (canvas.width / rect.width), y: (clientY - rect.top) * (canvas.height / rect.height) };
          };
          const start = (e) => { drawing = true; const p = getPos(e); ctx.beginPath(); ctx.moveTo(p.x, p.y); this.signatureHasStroke = true; };
          const move = (e) => { if (!drawing) return; e.preventDefault(); const p = getPos(e); ctx.lineTo(p.x, p.y); ctx.stroke(); };
          const end = () => { drawing = false; };

          canvas.addEventListener('mousedown', start);
          canvas.addEventListener('mousemove', move);
          window.addEventListener('mouseup', end);
          canvas.addEventListener('touchstart', start, { passive: false });
          canvas.addEventListener('touchmove', move, { passive: false });
          window.addEventListener('touchend', end);
        },

    clearSignaturePad() {
          const canvas = document.getElementById('whSignatureCanvas');
          if (!canvas) return;
          canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
          this.signatureHasStroke = false;
        },

    async submitWarehouseOut() {
          if (!this.whOutForm.destination_lab_id || this.whOutForm.items.length === 0) {
            this.showToast('Pilih lab tujuan dan minimal 1 barang', 'error'); return;
          }
          if (!this.signatureHasStroke) {
            this.showToast('Tanda tangan digital pengambil wajib diisi', 'error'); return;
          }
          try {
            const canvas = document.getElementById('whSignatureCanvas');
            const payload = { ...this.whOutForm, signature_base64: canvas.toDataURL('image/png') };
            const res = await this.runGas('apiWarehouseStockOut', this.session.token, payload);
            this.showToast(res.message);
            this.whOutForm = { taker_name: '', course_name: '', destination_lab_id: '', items: [] };
            this.clearSignaturePad();
            await this.loadWarehouse();
          } catch (e) {
            this.showToast(e.message, 'error');
          }
        },
		
	whRequests: [],
    whVerifyModal: { open: false, req: null, items: [], decision_notes: '' },

    openWhVerifyModal(req) {
      this.whVerifyModal = {
        open: true,
        req,
        decision_notes: req.decision_notes || '',
        items: (req.items || []).map(it => ({
          ...it,
          decision: it.decision === 'pending' ? 'approved' : it.decision,
          qty_approved: it.qty_approved || it.qty_requested,
          batch_lot_ed: it.batch_lot_ed || '',
          decision_note: it.decision_note || '',
          unit_price: it.unit_price || 0,
        })),
      };
    },

    async submitWhRequestVerification() {
      const m = this.whVerifyModal;
      const res = await this.runGas('apiVerifyWarehouseRequest', this.session.token, m.req.req_id, {
        items: m.items,
        decision_notes: m.decision_notes,
      });
      if (res?.success) {
        this.showToast(res.message, 'success');
        this.whVerifyModal.open = false;
        await this.loadWorkspace();
      } else {
        this.showToast(res?.message || 'Gagal menyimpan verifikasi gudang.', 'error');
      }
    },
  };
}
