export function createWarehouseModule() {
  return {
    warehouseData: { stock: [], transactions: [], labs: [], takers: [], courses: [] },

    warehouseTab: 'stock',

    whViewMode: 'grid',

    whStockSearch: '',

    whSortOrder: 'asc',

    whLogSearch: '',

    whInForm: { category: 'Alat', trx_date: new Date().toISOString().slice(0,10), item_id: '', item_name: '', maker_type_spec: '', unit: '', acquisition_year: '', bmn_category: '', batch_lot: '', expiry_date: '', cas_number: '', grade: '', ghs_symbol: '', qty: '', qty_unit: 'Botol', stock_qty: '', stock_unit: '', photo_base64: '', photo_url: '' },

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

    sortedWarehouseStock() {
          const q = (this.whStockSearch || '').toLowerCase().trim();
          const filtered = (this.warehouseData.stock || []).filter(st => {
            if (!q) return true;
            return (
              (st.item_name || '').toLowerCase().includes(q) ||
              (st.item_id || '').toLowerCase().includes(q) ||
              (st.category || '').toLowerCase().includes(q) ||
              (st.maker_type_spec || '').toLowerCase().includes(q)
            );
          });
          return this.sortByItemName(filtered, this.whSortOrder);
        },

    flattenedWarehouseInLogs() {
          const q = (this.whLogSearch || '').toLowerCase().trim();
          const trxs = (this.warehouseData.transactions || []).filter(t => t.trx_type === 'IN');
          const rows = [];
          trxs.forEach(t => {
            const items = t.items || [];
            if (items.length === 0) {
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

    filteredWarehouseOutLogs() {
          const q = (this.whLogSearch || '').toLowerCase().trim();
          const trxs = (this.warehouseData.transactions || []).filter(t => t.trx_type === 'OUT');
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
            qty_unit: 'Botol',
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

    openWhEditModal(item) {
      this.whDetailModal.open = false;
      const cat = item.category || 'Bahan';
      const itemBatch = item.batch_lot === '-' ? '' : String(item.batch_lot || '').trim();

      // Ambil tanggal masuk asli dari Log Barang Masuk (IN) agar tidak tertimpa tanggal hari ini
      const matchedInLog = (this.flattenedWarehouseInLogs() || []).find(
        (log) => log.item_id === item.item_id && (!itemBatch || (log.detail_info || '').includes(itemBatch))
      ) || (this.flattenedWarehouseInLogs() || []).find((log) => log.item_id === item.item_id);

      const resolvedTrxDate = item.entry_date || matchedInLog?.trx_date || new Date().toISOString().slice(0, 10);

      this.whEditModal = {
        open: true,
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
          maker_type_spec: item.maker_type_spec || '',
          unit: item.unit || '',
          batch_lot: itemBatch,
          expiry_date: item.expiry_date || '',
          cas_number: item.cas_number || '',
          grade: item.grade || '',
          ghs_symbol: item.ghs_symbol || '',
          qty_available: Number(item.qty_available || 0),
          qty_unit: item.qty_unit || 'Botol',
          stock_qty: Number(item.stock_qty ?? item.qty_available ?? 0),
          stock_unit: item.stock_unit || item.unit || 'mL',
          photo_url: item.photo_url || '',
          photo_base64: ''
        }
      };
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
        if (d.category === 'Bahan Kimia') {
          d.qty_unit = String(d.qty_unit || 'Botol').trim();
          d.stock_unit = String(d.stock_unit || d.unit || 'mL').trim();
          d.unit = d.stock_unit;
        }
        const res = await this.runGas('apiUpdateWarehouseStockItem', this.session.token, d);
        this.recordInputHistory(d.maker_type_spec, d.unit);
        if (d.category === 'Bahan Kimia') {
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
          this.whInForm.qty_unit = s.qty_unit || 'Botol';
          this.whInForm.stock_unit = s.stock_unit || s.unit || 'mL';
          this.whInForm.cas_number = s.cas_number || '';
          this.whInForm.grade = s.grade || s.model || '';
          this.whInForm.ghs_symbol = s.ghs_symbol || s.hazard_class || '';
          if (s.acquisition_year) this.whInForm.acquisition_year = s.acquisition_year;
          if (s.bmn_category) this.whInForm.bmn_category = s.bmn_category;
          this.whInForm.photo_url = s.photo_url || '';
          this.whInSuggestions = [];
        },

    async submitWarehouseIn() {
          try {
            const d = { ...this.whInForm };
            if (d.category === 'Bahan Kimia') {
              d.qty_unit = String(d.qty_unit || 'Botol').trim();
              d.stock_unit = String(d.stock_unit || d.unit || 'mL').trim();
              d.unit = d.stock_unit;
            }
            const res = await this.runGas('apiWarehouseStockIn', this.session.token, d);
            this.recordInputHistory(d.maker_type_spec, d.unit);
            if (d.category === 'Bahan Kimia') {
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
        }
  };
}
