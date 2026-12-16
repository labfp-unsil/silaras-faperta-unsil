export function createDocGeneratorMixin() {
  return {
    async getUnsilLogoDataUrl() {
      if (this._unsilLogoDataUrl) return this._unsilLogoDataUrl;
      try {
        const logoUrl = new URL('./assets/img/logo-unsil.png', window.location.href).href;
        const img = await new Promise((resolve, reject) => {
          const el = new Image();
          el.crossOrigin = 'anonymous';
          el.onload = () => resolve(el);
          el.onerror = reject;
          el.src = logoUrl;
        });
        const targetRes = 600; // Resolusi tinggi (~508 DPI untuk ukuran cetak 3 x 3 cm)
        const canvas = document.createElement('canvas');
        canvas.width = targetRes;
        canvas.height = targetRes;
        const ctx = canvas.getContext('2d');
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, targetRes, targetRes);
        this._unsilLogoDataUrl = canvas.toDataURL('image/png');
        return this._unsilLogoDataUrl;
      } catch (_) {
        return new URL('./assets/img/logo-unsil.png', window.location.href).href;
      }
    },

    async signGeneratedPdfDataUrl(base64DataUrl, reason = 'Dokumen Resmi SILARAS Fakultas Pertanian UNSIL') {
      if (!base64DataUrl || !this.session?.token || typeof this.runGas !== 'function') {
        return base64DataUrl;
      }
      try {
        const res = await this.runGas('apiSignPdfDocument', this.session.token, base64DataUrl, reason);
        return res?.signed_data_url || base64DataUrl;
      } catch (err) {
        console.warn('Penandatanganan kriptografi PDF dilewati:', err);
        return base64DataUrl;
      }
    },

    // [BARU] Helper Paraf Verifikasi Laboran berupa QR kecil di pojok kiri bawah halaman
    drawLaboranParafFooter({
      doc,
      marginX = 16,
      docId = '',
      verifierName = '',
      verifiedAt = '',
      isVerified = false,
      buildQrDataUrl = null,
      computeDocDigest = null,
    }) {
      if (!isVerified || !doc) return;

      const pageHeight = doc.internal.pageSize.getHeight();
      const boxW = 64;
      const boxH = 12.5;
      const boxX = marginX;
      const boxY = pageHeight - boxH - 6.5;

      const cleanDocId = String(docId || 'SILARAS').trim();
      const cleanName = String(verifierName || 'Laboran').trim();
      const rawTime = String(verifiedAt || '').trim();
      const timeLabel = rawTime
        ? rawTime.replace('T', ' ').slice(0, 16)
        : 'Terverifikasi';

      // Bingkai paraf mini
      doc.setDrawColor(16, 122, 87);
      doc.setFillColor(244, 251, 248);
      doc.setLineWidth(0.25);
      doc.roundedRect(boxX, boxY, boxW, boxH, 1.2, 1.2, 'FD');

      // QR Code kecil (9.5 x 9.5 mm)
      const qrSize = 9.5;
      if (typeof buildQrDataUrl === 'function') {
        const hashRaw = `${cleanDocId}|PARAF_LABORAN|${cleanName}|${rawTime}`;
        const sigHash = typeof computeDocDigest === 'function' ? computeDocDigest(hashRaw) : cleanDocId;
        const verifyUrl = new URL(window.location.origin + window.location.pathname);
        verifyUrl.searchParams.set('verify_doc', cleanDocId);
        verifyUrl.searchParams.set('paraf', String(sigHash).slice(0, 10));
        const qrImg = buildQrDataUrl(verifyUrl.toString());
        if (qrImg) {
          doc.addImage(qrImg, 'PNG', boxX + 1.5, boxY + 1.5, qrSize, qrSize);
        }
      }

      // Teks ringkas di kanan QR
      const textX = boxX + qrSize + 3;
      doc.setTextColor(12, 95, 68);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.2);
      doc.text('PARAF VERIFIKASI LABORAN', textX, boxY + 3.8);

      doc.setTextColor(30, 41, 59);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6);
      const nameLine = doc.splitTextToSize(cleanName, boxW - qrSize - 4.5)[0] || cleanName;
      doc.text(nameLine, textX, boxY + 7.2);

      doc.setTextColor(100, 116, 139);
      doc.setFontSize(5.5);
      doc.text(`${timeLabel} • SILARAS`, textX, boxY + 10.4);
      doc.setTextColor(0, 0, 0);
    },

    async buildEquipmentLoanDocPayload(loan) {
      if (!loan) return null;
      const jsPDF = window.jspdf?.jsPDF;
      if (!jsPDF) {
        throw new Error('Pustaka jsPDF belum dimuat. Muat ulang halaman dan coba lagi.');
      }

      const logoSrc = await this.getUnsilLogoDataUrl();
      const months = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
      const formatDateIndo = (ymd) => {
        const raw = String(ymd || '').slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw || '-';
        const [y, m, d] = raw.split('-');
        return `${Number(d)} ${months[Number(m) - 1] || m} ${y}`;
      };

      const today = new Date();
      const tanggalCetak = `${today.getDate()} ${months[today.getMonth()]} ${today.getFullYear()}`;
      const prof = loan.borrower_profile || {};
      const fallbackUser = (this.adminData?.users || []).find(
        (u) => u.user_id === loan.user_id || (u.full_name && u.full_name === loan.borrower_name)
      ) || {};

      const namaPeminjam = prof.full_name || fallbackUser.full_name || loan.borrower_name || '-';
      const nimNip = prof.nim_nip || fallbackUser.nim_nip || '-';
      const unitProdi = prof.unit_prodi || fallbackUser.unit_prodi || '-';
      const emailPeminjam = prof.email || fallbackUser.email || '-';
      const phonePeminjam = prof.phone || fallbackUser.phone || '-';
      const namaLab = loan.lab_name || loan.lab_id || 'Laboratorium Fakultas Pertanian';
      const allLabs = [
        ...(this.dashData?.laboratories || []),
        ...(this.adminData?.labs || []),
        ...(this.publicData?.labs || []),
      ];
      const labInfo = allLabs.find((lb) => lb.lab_id === loan.lab_id || lb.lab_name === namaLab) || {};
      const jabatanPenyetuju = labInfo.approver_role || 'Kepala Laboratorium';
      const labelJabatanTtd = jabatanPenyetuju === 'Wakil Dekan Bidang Akademik'
        ? 'Wakil Dekan Bidang Akademik'
        : `Kepala ${namaLab}`;
      const namaPejabatPenyetuju = labInfo.pic_name || '....................................................';
      const namaLaboran = (labInfo.laboran_name && String(labInfo.laboran_name).trim())
        ? String(labInfo.laboran_name).trim()
        : '........................................';

      const itemsList = typeof this.uniqueLoanItems === 'function'
        ? this.uniqueLoanItems(loan.items || [])
        : (loan.items || []);

      const statusDisplay = (!loan.status || ['pending_verification', 'verified_laboran'].includes(loan.status))
        ? 'borrowed'
        : loan.status;

      // Inisialisasi dokumen PDF A4 (210 x 297 mm)
      const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();
      const marginX = 18;
      const contentWidth = pageWidth - marginX * 2;
      let y = 14;

      // 1. KOP SURAT + LOGO UNSIL 3 x 3 cm (30 x 30 mm)
      if (logoSrc && logoSrc.startsWith('data:image')) {
        doc.addImage(logoSrc, 'PNG', marginX, y, 30, 30);
      }

      const textCenterX = marginX + 32 + (contentWidth - 32) / 2;
      doc.setTextColor(0, 0, 0);
      doc.setFont('times', 'bold');
      doc.setFontSize(11.5);
      doc.text('KEMENTERIAN PENDIDIKAN TINGGI,', textCenterX, y + 4.5, { align: 'center' });
      doc.text('SAINS, DAN TEKNOLOGI', textCenterX, y + 9.2, { align: 'center' });
      doc.setFontSize(13.5);
      doc.text('UNIVERSITAS SILIWANGI', textCenterX, y + 14.5, { align: 'center' });
      doc.setFontSize(12.5);
      doc.text('FAKULTAS PERTANIAN', textCenterX, y + 19.5, { align: 'center' });

      doc.setFont('times', 'normal');
      doc.setFontSize(8.5);
      doc.text('Kampus 2, Jalan Tamansari, Kelurahan Mugarsari, Kecamatan Tamansari', textCenterX, y + 23.8, { align: 'center' });
      doc.text('Kota Tasikmalaya, Kode Pos 46191', textCenterX, y + 27.3, { align: 'center' });
      doc.text('Telepon (0265) 330634, 333092 Faksimil (0265) 325812', textCenterX, y + 30.8, { align: 'center' });
      doc.text('Laman: http://unsil.ac.id/fakultas/fakultas-pertanian/ Pos-el: fp@unsil.ac.id', textCenterX, y + 34.3, { align: 'center' });

      y += 37;
      doc.setLineWidth(0.7);
      doc.line(marginX, y, pageWidth - marginX, y);
      doc.setLineWidth(0.25);
      doc.line(marginX, y + 1.1, pageWidth - marginX, y + 1.1);

      // 2. JUDUL & NOMOR TRANSAKSI
      y += 8.5;
      doc.setFont('times', 'bold');
      doc.setFontSize(12.5);
      const titleText = 'FORMULIR PEMINJAMAN PERALATAN LABORATORIUM';
      doc.text(titleText, pageWidth / 2, y, { align: 'center' });
      const titleW = doc.getTextWidth(titleText);
      doc.setLineWidth(0.35);
      doc.line((pageWidth - titleW) / 2, y + 1, (pageWidth + titleW) / 2, y + 1);

      y += 5.5;
      doc.setFont('times', 'normal');
      doc.setFontSize(11);
      const nomorPrefix = 'Nomor Transaksi: ';
      const nomorVal = String(loan.loan_id || '-');
      const totalNomorW = doc.getTextWidth(nomorPrefix) + doc.setFont('times', 'bold').getTextWidth(nomorVal);
      const nomorStartX = (pageWidth - totalNomorW) / 2;
      doc.setFont('times', 'normal');
      doc.text(nomorPrefix, nomorStartX, y);
      doc.setFont('times', 'bold');
      doc.text(nomorVal, nomorStartX + doc.getTextWidth(nomorPrefix), y);

      // 3. IDENTITAS PEMINJAM
      y += 8;
      doc.setFont('times', 'normal');
      doc.setFontSize(11);
      doc.text('Yang bertanda tangan di bawah ini:', marginX, y);
      y += 5.5;

      const researchTopicVal = String(loan.research_topic || '').trim();
      const supervisorInfoVal = String(loan.supervisor_signed_by || loan.supervisor_name || '').trim();

      const infoRows = [
        ['Nama Lengkap', namaPeminjam, true],
        ['NIM / NIP', nimNip, false],
        ['Unit / Program Studi', unitProdi, false],
        ['Email / No. HP', `${emailPeminjam} / ${phonePeminjam}`, false],
        ['Laboratorium Tujuan', namaLab, true],
        ['Tanggal Peminjaman', `${formatDateIndo(loan.loan_date)} s.d. ${formatDateIndo(loan.due_date)}`, false],
        ['Tujuan Peminjaman', loan.purpose || '-', false],
        ...(researchTopicVal ? [['Topik Penelitian', researchTopicVal, false]] : []),
        ...(supervisorInfoVal ? [['Dosen Pembimbing', supervisorInfoVal, false]] : []),
      ];

      for (const [label, val, isBold] of infoRows) {
        doc.setFont('times', 'normal');
        doc.text(label, marginX + 1, y);
        doc.text(':', marginX + 46, y);
        doc.setFont('times', isBold ? 'bold' : 'normal');
        const wrappedVal = doc.splitTextToSize(String(val), contentWidth - 50);
        doc.text(wrappedVal, marginX + 49, y);
        y += Math.max(5.5, wrappedVal.length * 5);
      }

      // 4. TABEL RINCIAN PERALATAN (autoTable otomatis mengulang header jika lanjut halaman)
      y += 2;
      doc.setFont('times', 'normal');
      doc.text('Mengajukan permohonan peminjaman peralatan laboratorium dengan rincian sebagai berikut:', marginX, y);
      y += 3;

      const tableBody = itemsList.length > 0
        ? itemsList.map((it, idx) => [
            String(idx + 1),
            String(it.item_id || '-'),
            String(it.item_name || '-'),
            `${Number(it.qty_requested ?? it.qty ?? 0)} ${it.unit || 'Unit'}`,
            String(it.condition_before || it.condition_status || 'Baik'),
          ])
        : [['-', '-', 'Tidak ada rincian peralatan.', '-', '-']];

      doc.autoTable({
        startY: y,
        margin: { left: marginX, right: marginX, top: 15, bottom: 15 },
        head: [['No', 'Kode Barang', 'Nama Peralatan', 'Jumlah', 'Kondisi Awal']],
        body: tableBody,
        theme: 'grid',
        styles: {
          font: 'times',
          fontSize: 10.5,
          textColor: [0, 0, 0],
          lineColor: [0, 0, 0],
          lineWidth: 0.25,
          cellPadding: 2.2,
          valign: 'middle',
        },
        headStyles: {
          fillColor: [240, 240, 240],
          textColor: [0, 0, 0],
          fontStyle: 'bold',
          halign: 'center',
        },
        columnStyles: {
          0: { halign: 'center', cellWidth: 11 },
          1: { halign: 'left', cellWidth: 27 },
          2: { halign: 'left', fontStyle: 'bold' },
          3: { halign: 'center', cellWidth: 24 },
          4: { halign: 'center', cellWidth: 26 },
        },
      });

      y = (doc.lastAutoTable?.finalY || y) + 5;

      // Helper pembangkit QR Code Data URL
      const buildQrDataUrl = (textPayload) => {
        try {
          if (typeof window.qrcode !== 'function') return null;
          const qr = window.qrcode(0, 'M');
          qr.addData(String(textPayload));
          qr.make();
          // cellSize dinaikkan dari 4 -> 14, margin 1 -> 2 agar hasil QR tajam/HD
          return qr.createDataURL(14, 2);
        } catch (_) {
          return null;
        }
      };

      // Helper penghitung kode checksum unik untuk validasi keaslian dokumen
      const computeDocDigest = (raw) => {
        let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
        for (let i = 0; i < raw.length; i++) {
          const ch = raw.charCodeAt(i);
          h1 = Math.imul(h1 ^ ch, 2654435761);
          h2 = Math.imul(h2 ^ ch, 1597334677);
        }
        h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
        h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
        return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).toUpperCase().padStart(12, '0');
      };

      // Helper menggambar Stempel Digital & QR Code E-Signature Terverifikasi Google pada kolom TTD
      const drawDigitalSignatureStamp = ({
        centerX,
        topY,
        signerName,
        signerRole,
        signerEmail,
        signedAt,
        isSigned,
      }) => {
        if (!isSigned) return;

        const stampW = 54;
        const stampH = 19.5;
        const boxX = centerX - stampW / 2;
        const boxY = topY;

        const cleanTimestamp = signedAt
          ? new Date(signedAt).toLocaleString('id-ID', {
              day: '2-digit',
              month: '2-digit',
              year: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            })
          : tanggalCetak;

        const normLoanId = String(loan.loan_id || '').trim().toUpperCase();
        const normRole = String(signerRole || '').trim().toLowerCase();
        const normName = String(signerName || '').trim().toLowerCase();
        const normEmail = String(signerEmail || '').trim().toLowerCase();
        const sigHash = computeDocDigest(`${normLoanId}|${normRole}|${normName}|${normEmail}`);

        const verifyUrl = new URL(window.location.origin + window.location.pathname);
        verifyUrl.searchParams.set('verify_doc', normLoanId);
        verifyUrl.searchParams.set('sig', sigHash.slice(0, 10));
        const qrContent = verifyUrl.toString();

        const qrImg = buildQrDataUrl(qrContent);

        // Bingkai stempel elektronik hijau-emerald resmi
        doc.setDrawColor(16, 122, 87);
        doc.setFillColor(244, 251, 248);
        doc.setLineWidth(0.35);
        doc.roundedRect(boxX, boxY, stampW, stampH, 1.5, 1.5, 'FD');

        // QR Code di sisi kiri stempel
        const qrSize = 16.5;
        if (qrImg) {
          doc.addImage(qrImg, 'PNG', boxX + 1.5, boxY + 1.5, qrSize, qrSize);
        }

        // Teks verifikasi Google di sisi kanan QR
        const textX = boxX + qrSize + 2.8;
        const maxTextW = stampW - qrSize - 4.2;

        doc.setTextColor(12, 95, 68);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.2);
        doc.text('E-SIGNED VIA GOOGLE', textX, boxY + 4.2);

        doc.setTextColor(30, 41, 59);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(5.5);
        const emailLines = doc.splitTextToSize(String(signerEmail || 'Terverifikasi SILARAS'), maxTextW);
        doc.text(emailLines.slice(0, 2), textX, boxY + 7.5);

        doc.setTextColor(71, 85, 105);
        doc.setFontSize(5.3);
        doc.text(`Wkt: ${cleanTimestamp}`, textX, boxY + 13.8);
        doc.setFont('courier', 'bold');
        doc.text(`ID:${sigHash.slice(0, 10)}`, textX, boxY + 17.2);

        // Kembalikan warna teks default hitam
        doc.setTextColor(0, 0, 0);
      };

      // 5. KOTAK STATUS + BLOK TANDA TANGAN + STEMPEL DIGITAL (DIKUNCI UTUH AGAR TIDAK PERNAH TERPOTONG)
      const statusBodyText = 'Peminjam bertanggung jawab penuh menjaga kebersihan, keamanan, dan keutuhan peralatan selama masa peminjaman hingga dikembalikan ke laboratorium. Jika dalam masa peminjaman terjadi kehilangan atau kerusakan, maka Peminjam bersedia memperbaiki/mengganti sesuai dengan spesifikasi.';
      doc.setFont('times', 'normal');
      doc.setFontSize(10);
      const wrappedStatus = doc.splitTextToSize(statusBodyText, contentWidth - 6);
      const statusBoxHeight = 8 + wrappedStatus.length * 4.4;

      const jabatanLines = doc.splitTextToSize(labelJabatanTtd, 54);
      const headerTtdLines = Math.max(2, 1 + jabatanLines.length);
      const stampAreaHeight = 22.5;
      const ttdBlockHeight = headerTtdLines * 4.6 + stampAreaHeight + 11;
      const totalClosingHeight = statusBoxHeight + 6 + ttdBlockHeight;

      // Jika sisa ruang di halaman saat ini tidak cukup untuk seluruh kotak status + tanda tangan, pindah utuh ke halaman baru
      if (y + totalClosingHeight > pageHeight - 15) {
        doc.addPage();
        y = 18;
      }

      // Gambar kotak status
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(0, 0, 0);
      doc.setLineWidth(0.25);
      doc.rect(marginX, y, contentWidth, statusBoxHeight, 'FD');

      let sy = y + 4.8;
      doc.setFont('times', 'bold');
      doc.text('Status Permohonan: ', marginX + 3, sy);
      const statusLabelW = doc.getTextWidth('Status Permohonan: ');
      doc.setFont('times', 'normal');
      doc.text(`DISETUJUI ${jabatanPenyetuju.toUpperCase()} (${statusDisplay})`, marginX + 3 + statusLabelW, sy);

      sy += 4.8;
      doc.text(wrappedStatus, marginX + 3, sy);

      const allUsers = this.adminData?.users || [];
      const approverName = loan.approved_by || loan.wd_approved_by || namaPejabatPenyetuju;
      const approverUser = allUsers.find((u) => u.full_name === approverName) || {};
      const verifierName = loan.verified_by || namaLaboran;
      const verifierUser = allUsers.find((u) => u.full_name === verifierName) || {};

      const isPracticumLoan =
        String(loan.activity_type || '').trim() === 'Praktikum' ||
        Boolean(loan.linked_booking_id) ||
        String(loan.purpose || '').includes('[Paket Praktikum');

      const ttdTopY = y + statusBoxHeight + 7;

      if (isPracticumLoan) {
        // Format 2 Penandatangan Khusus Peminjaman Alat Praktikum (Petugas Serah Terima Hari-H & Peminjam)
        const leftColX = marginX + contentWidth * 0.25;
        const rightColX = marginX + contentWidth * 0.75;

        const handoverOfficerName = String(
          loan.handover_by || loan.approved_by || loan.verified_by || namaLaboran || approverName || '-'
        ).trim();
        const knownOfficerList = [
          ...allUsers,
          ...(this.session?.user_id ? [this.session] : []),
        ];
        const handoverOfficerUser = knownOfficerList.find(
          (u) => String(u.full_name || '').trim().toLowerCase() === handoverOfficerName.toLowerCase()
        ) || {};
        const handoverOfficerEmail =
          handoverOfficerUser.email || verifierUser.email || approverUser.email || 'laboran.fp@unsil.ac.id';
        const isHandedOver = ['borrowed', 'return_requested', 'returned_partial', 'returned'].includes(
          String(statusDisplay)
        );

        // Tentukan label jabatan mengetahui berdasarkan role akun yang mengklik tombol diterima/dikembalikan
        const officerRolesJoined = Array.isArray(handoverOfficerUser.roles)
          ? handoverOfficerUser.roles.join(', ')
          : String(handoverOfficerUser.roles || '');
        const rawOfficerRole = String(
          loan.handover_role ||
          handoverOfficerUser.active_role ||
          officerRolesJoined ||
          handoverOfficerUser.role ||
          ''
        ).trim().toLowerCase();

        let handoverRoleLabel = 'Laboran / Kepala Lab';
        if (rawOfficerRole.includes('kepala')) {
          handoverRoleLabel = 'Kepala Laboratorium';
        } else if (rawOfficerRole.includes('laboran')) {
          handoverRoleLabel = 'Laboran';
        } else if (labInfo.pic_name && handoverOfficerName.toLowerCase() === String(labInfo.pic_name).trim().toLowerCase()) {
          handoverRoleLabel = 'Kepala Laboratorium';
        } else if (labInfo.laboran_name && handoverOfficerName.toLowerCase() === String(labInfo.laboran_name).trim().toLowerCase()) {
          handoverRoleLabel = 'Laboran';
        }

        doc.setFont('times', 'normal');
        doc.setFontSize(10.5);
        doc.text('Mengetahui / Serah Terima,', leftColX, ttdTopY, { align: 'center' });
        doc.text(handoverRoleLabel, leftColX, ttdTopY + 4.6, { align: 'center' });

        doc.text(`Tasikmalaya, ${tanggalCetak}`, rightColX, ttdTopY, { align: 'center' });
        doc.text('Peminjam', rightColX, ttdTopY + 4.6, { align: 'center' });

        const stampTopY = ttdTopY + headerTtdLines * 4.6 + 1.2;

        // Stempel E-Signature Kolom Kiri (Petugas Serah Terima Hari-H)
        drawDigitalSignatureStamp({
          centerX: leftColX,
          topY: stampTopY,
          signerName: handoverOfficerName,
          signerRole: 'Petugas Serah Terima',
          signerEmail: handoverOfficerEmail,
          signedAt: loan.handover_at || loan.approved_at || loan.verified_at,
          isSigned: isHandedOver,
        });

        // Stempel E-Signature Kolom Kanan (Peminjam)
        drawDigitalSignatureStamp({
          centerX: rightColX,
          topY: stampTopY,
          signerName: namaPeminjam,
          signerRole: 'Peminjam',
          signerEmail: emailPeminjam,
          signedAt: loan.created_at,
          isSigned: true,
        });

        const nameY = stampTopY + stampAreaHeight + 3.2;
        doc.setFont('times', 'bold');
        doc.setFontSize(10);
        doc.text(`( ${handoverOfficerName} )`, leftColX, nameY, { align: 'center' });
        doc.text(`( ${namaPeminjam} )`, rightColX, nameY, { align: 'center' });

        doc.setFont('times', 'italic');
        doc.setFontSize(8.5);
        doc.text(
          isHandedOver ? 'Diverifikasi Elektronik (Google Auth)' : 'Menunggu Verifikasi Petugas',
          leftColX,
          nameY + 4.2,
          { align: 'center' }
        );
        doc.text('Diverifikasi Elektronik (Google Auth)', rightColX, nameY + 4.2, { align: 'center' });
      } else {
        // [PERBAIKAN] Deteksi Role Pemohon (Dosen / PJ vs Mahasiswa) lebih fleksibel + fallback session
        const activeApplicant = fallbackUser || (
          this.session?.user?.email && String(this.session.user.email).toLowerCase() === String(emailPeminjam || '').toLowerCase()
            ? this.session.user
            : null
        );
        const applicantRoles = Array.isArray(activeApplicant?.roles)
          ? activeApplicant.roles
          : (typeof activeApplicant?.roles_json === 'string'
              ? (() => { try { return JSON.parse(activeApplicant.roles_json); } catch (_) { return []; } })()
              : []);
        const isApplicantLecturer = applicantRoles.some((r) => {
          const roleNorm = String(r).trim().toLowerCase();
          return roleNorm === 'dosen / pj' || roleNorm === 'dosen/pj' || roleNorm === 'dosen' || roleNorm === 'pj';
        });
        const isApprovedSigned = ['approved', 'approved_kalab', 'borrowed', 'return_requested', 'returned_partial', 'returned'].includes(String(statusDisplay));
        const stampTopY = ttdTopY + headerTtdLines * 4.6 + 1.2;
        const nameY = stampTopY + stampAreaHeight + 3.2;

        if (isApplicantLecturer) {
          // FORMAT 2 PENANDATANGAN (Pemohon adalah Dosen / PJ)
          const leftColX = marginX + contentWidth * 0.25;
          const rightColX = marginX + contentWidth * 0.75;

          doc.setFont('times', 'normal');
          doc.setFontSize(10.5);
          doc.text('Menyetujui,', leftColX, ttdTopY, { align: 'center' });
          doc.text(jabatanLines, leftColX, ttdTopY + 4.6, { align: 'center' });

          doc.text(`Tasikmalaya, ${tanggalCetak}`, rightColX, ttdTopY, { align: 'center' });
          doc.text('Peminjam (Dosen / PJ)', rightColX, ttdTopY + 4.6, { align: 'center' });

          drawDigitalSignatureStamp({
            centerX: leftColX,
            topY: stampTopY,
            signerName: approverName,
            signerRole: jabatanPenyetuju,
            signerEmail: approverUser.email || labInfo.pic_email || 'kalab.fp@unsil.ac.id',
            signedAt: loan.approved_at || loan.handover_at || loan.updated_at,
            isSigned: isApprovedSigned,
          });

          drawDigitalSignatureStamp({
            centerX: rightColX,
            topY: stampTopY,
            signerName: namaPeminjam,
            signerRole: 'Peminjam',
            signerEmail: emailPeminjam,
            signedAt: loan.created_at,
            isSigned: true,
          });

          doc.setFont('times', 'bold');
          doc.setFontSize(10);
          doc.text(`( ${approverName} )`, leftColX, nameY, { align: 'center' });
          doc.text(`( ${namaPeminjam} )`, rightColX, nameY, { align: 'center' });

          doc.setFont('times', 'italic');
          doc.setFontSize(8.5);
          doc.text(isApprovedSigned ? 'Ditandatangani Elektronik (Google Auth)' : 'Menunggu Persetujuan', leftColX, nameY + 4.2, { align: 'center' });
          doc.text('Diverifikasi Elektronik (Google Auth)', rightColX, nameY + 4.2, { align: 'center' });
        } else {
          // FORMAT 3 PENANDATANGAN (Pemohon Mahasiswa -> Kolom Tengah: Mengetahui Dosen Pembimbing / PJ)
          const colW = contentWidth / 3;
          const col1X = marginX + colW * 0.5;
          const col2X = marginX + colW * 1.5;
          const col3X = marginX + colW * 2.5;
          const supervisorDisplay = String(loan.supervisor_signed_by || loan.supervisor_name || '........................................').trim();
          const supervisorUser = allUsers.find((u) => u.full_name === supervisorDisplay) || {};
          const supervisorEmail = loan.supervisor_email || supervisorUser.email || 'dosen.fp@unsil.ac.id';
          const isSupervisorSigned = Boolean(loan.supervisor_signed_at);

          doc.setFont('times', 'normal');
          doc.setFontSize(10.5);
          doc.text('Menyetujui,', col1X, ttdTopY, { align: 'center' });
          doc.text(jabatanLines, col1X, ttdTopY + 4.6, { align: 'center' });

          doc.text('Mengetahui,', col2X, ttdTopY, { align: 'center' });
          doc.text('Dosen Pembimbing / PJ', col2X, ttdTopY + 4.6, { align: 'center' });

          doc.text(`Tasikmalaya, ${tanggalCetak}`, col3X, ttdTopY, { align: 'center' });
          doc.text('Peminjam', col3X, ttdTopY + 4.6, { align: 'center' });

          drawDigitalSignatureStamp({
            centerX: col1X,
            topY: stampTopY,
            signerName: approverName,
            signerRole: jabatanPenyetuju,
            signerEmail: approverUser.email || labInfo.pic_email || 'kalab.fp@unsil.ac.id',
            signedAt: loan.approved_at || loan.handover_at || loan.updated_at,
            isSigned: isApprovedSigned,
          });

          drawDigitalSignatureStamp({
            centerX: col2X,
            topY: stampTopY,
            signerName: supervisorDisplay,
            signerRole: 'Dosen Pembimbing / PJ',
            signerEmail: supervisorEmail,
            signedAt: loan.supervisor_signed_at,
            isSigned: isSupervisorSigned,
          });

          drawDigitalSignatureStamp({
            centerX: col3X,
            topY: stampTopY,
            signerName: namaPeminjam,
            signerRole: 'Peminjam',
            signerEmail: emailPeminjam,
            signedAt: loan.created_at,
            isSigned: true,
          });

          doc.setFont('times', 'bold');
          doc.setFontSize(10);
          doc.text(`( ${approverName} )`, col1X, nameY, { align: 'center' });
          doc.text(`( ${supervisorDisplay} )`, col2X, nameY, { align: 'center' });
          doc.text(`( ${namaPeminjam} )`, col3X, nameY, { align: 'center' });

          doc.setFont('times', 'italic');
          doc.setFontSize(8.5);
          doc.text(isApprovedSigned ? 'Ditandatangani Elektronik (Google Auth)' : 'Menunggu Persetujuan', col1X, nameY + 4.2, { align: 'center' });
          doc.text(isSupervisorSigned ? 'Ditandatangani Elektronik (Google Auth)' : 'Menunggu TTD Dosen / PJ', col2X, nameY + 4.2, { align: 'center' });
          doc.text('Diverifikasi Elektronik (Google Auth)', col3X, nameY + 4.2, { align: 'center' });
        }
      }

      this.drawLaboranParafFooter({
        doc,
        marginX,
        docId: loan.loan_id || 'SILARAS',
        verifierName: loan.verified_by || namaLaboran,
        verifiedAt: loan.verified_at || loan.approved_at || loan.updated_at,
        isVerified: Boolean(
          loan.verified_by ||
          loan.verified_at ||
          ['verified_laboran', 'approved', 'approved_kalab', 'borrowed', 'return_requested', 'returned_partial', 'returned'].includes(String(loan.status || ''))
        ),
        buildQrDataUrl,
        computeDocDigest,
      });

      const pdfBlob = doc.output('blob');
      const pdfBytes = new Uint8Array(doc.output('arraybuffer'));
      let binary = '';
      for (let i = 0; i < pdfBytes.length; i++) {
        binary += String.fromCharCode(pdfBytes[i]);
      }
      const base64DataUrl = 'data:application/pdf;base64,' + btoa(binary);
      const fileName = `Formulir_Peminjaman_${loan.loan_id || 'SILARAS'}.pdf`;
      return { pdfBlob, base64DataUrl, fileName };
    },

    async generateEquipmentLoanDoc(loan) {
      if (!loan) return;
      const now = Date.now();
      const lockKey = String(loan.loan_id || 'SILARAS');
      if (this._lastLoanDocKey === lockKey && now - (this._lastLoanDocTime || 0) < 1200) {
        return;
      }
      this._lastLoanDocKey = lockKey;
      this._lastLoanDocTime = now;

      if (loan.loan_doc_url && /^https?:\/\//i.test(loan.loan_doc_url)) {
        const rawUrl = String(loan.loan_doc_url);
        const idMatch = rawUrl.match(/\/d\/([a-zA-Z0-9_-]+)/) || rawUrl.match(/[?&]id=([a-zA-Z0-9_-]+)/);
        const downloadUrl = idMatch && idMatch[1]
          ? `https://drive.google.com/uc?export=download&id=${idMatch[1]}`
          : rawUrl;

        const a = document.createElement('a');
        a.href = downloadUrl;
        a.target = '_blank';
        a.rel = 'noopener';
        a.download = `Formulir_Peminjaman_${loan.loan_id || 'SILARAS'}.pdf`;
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        setTimeout(() => {
          if (a.parentNode) document.body.removeChild(a);
        }, 1500);

        this.showToast('Mengunduh Dokumen Peminjaman (.pdf) dari Google Drive...');
        return;
      }

      const payload = await this.buildEquipmentLoanDocPayload(loan);
      if (!payload) return null;

      const signedDataUrl = await this.signGeneratedPdfDataUrl(
        payload.base64DataUrl,
        `Formulir Peminjaman Peralatan Laboratorium #${loan.loan_id || ''}`,
      );

      if (loan._skipDownload) {
        return { base64DataUrl: signedDataUrl, fileName: payload.fileName };
      }

      const signedBlob = await (await fetch(signedDataUrl)).blob();
      const url = URL.createObjectURL(signedBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = payload.fileName;
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        if (a.parentNode) document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }, 1500);

      this.showToast('Dokumen Formulir Peminjaman (.pdf) bertanda tangan digital berhasil diunduh.');
      return { base64DataUrl: signedDataUrl, fileName: payload.fileName };
    },
	
	async buildRoomBookingDocPayload(booking) {
      if (!booking) return null;
      const jsPDF = window.jspdf?.jsPDF;
      if (!jsPDF) {
        throw new Error('Pustaka jsPDF belum dimuat. Muat ulang halaman dan coba lagi.');
      }

      const logoSrc = await this.getUnsilLogoDataUrl();
      const months = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
      const formatDateIndo = (ymd) => {
        const raw = String(ymd || '').slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw || '-';
        const [y, m, d] = raw.split('-');
        return `${Number(d)} ${months[Number(m) - 1] || m} ${y}`;
      };

      const today = new Date();
      const tanggalCetak = `${today.getDate()} ${months[today.getMonth()]} ${today.getFullYear()}`;
      const knownUsers = [
        ...(this.adminData?.users || []),
        ...(this.session?.user_id ? [this.session] : []),
      ];
      const findUser = (uid, name) => {
        const cleanName = String(name || '').trim().toLowerCase();
        return knownUsers.find(
          (u) => (uid && u.user_id === uid) || (cleanName && String(u.full_name || '').trim().toLowerCase() === cleanName)
        ) || {};
      };

      const prof = booking.pic_profile || {};
      const fallbackUser = findUser(booking.user_id, booking.pic_name);

      const namaPemohon = String(prof.full_name || fallbackUser.full_name || booking.pic_name || '-').trim();
      const unitProdi = prof.unit_prodi || fallbackUser.unit_prodi || booking.unit_prodi || '-';
      const emailPemohon = String(prof.email || fallbackUser.email || '-').trim();
      const phonePemohon = prof.phone || fallbackUser.phone || '-';
      const namaLab = booking.lab_name || booking.lab_id || 'Laboratorium Fakultas Pertanian';
	  
      let parsedNotes = null;
	  try {
	    parsedNotes = typeof booking.notes === 'string' && booking.notes.trim().startsWith('{')
	      ? JSON.parse(booking.notes)
		  : null;
	  } catch (_) {
		parsedNotes = null;
	  }
	  const isFromPracticum = Boolean(
		booking.is_unified_practicum ||
		parsedNotes?.unified_practicum ||
		parsedNotes?.signed_by_applicant_only
	  );
	  
      const allLabs = [
        ...(this.dashData?.laboratories || []),
        ...(this.adminData?.labs || []),
        ...(this.publicData?.labs || []),
      ];
      const labInfo = allLabs.find((lb) => lb.lab_id === booking.lab_id || lb.lab_name === namaLab) || {};
      const jabatanPenyetuju = labInfo.approver_role || 'Kepala Laboratorium';
      const labelJabatanTtd = jabatanPenyetuju === 'Wakil Dekan Bidang Akademik'
        ? 'Wakil Dekan Bidang Akademik'
        : `Kepala ${namaLab}`;
      const namaPejabatPenyetuju = labInfo.pic_name || '....................................................';
      const namaLaboran = (labInfo.laboran_name && String(labInfo.laboran_name).trim())
        ? String(labInfo.laboran_name).trim()
        : '........................................';

      const statusDisplay = (!booking.status || ['pending_verification', 'verified_laboran'].includes(booking.status))
        ? 'approved'
        : booking.status;

      const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();
      const marginX = 18;
      const contentWidth = pageWidth - marginX * 2;
      let y = 14;

      // 1. KOP SURAT + LOGO UNSIL 3 x 3 cm
      if (logoSrc && logoSrc.startsWith('data:image')) {
        doc.addImage(logoSrc, 'PNG', marginX, y, 30, 30);
      }

      const textCenterX = marginX + 32 + (contentWidth - 32) / 2;
      doc.setTextColor(0, 0, 0);
      doc.setFont('times', 'bold');
      doc.setFontSize(11.5);
      doc.text('KEMENTERIAN PENDIDIKAN TINGGI,', textCenterX, y + 4.5, { align: 'center' });
      doc.text('SAINS, DAN TEKNOLOGI', textCenterX, y + 9.2, { align: 'center' });
      doc.setFontSize(13.5);
      doc.text('UNIVERSITAS SILIWANGI', textCenterX, y + 14.5, { align: 'center' });
      doc.setFontSize(12.5);
      doc.text('FAKULTAS PERTANIAN', textCenterX, y + 19.5, { align: 'center' });

      doc.setFont('times', 'normal');
      doc.setFontSize(8.5);
      doc.text('Kampus 2, Jalan Tamansari, Kelurahan Mugarsari, Kecamatan Tamansari', textCenterX, y + 23.8, { align: 'center' });
      doc.text('Kota Tasikmalaya, Kode Pos 46191', textCenterX, y + 27.3, { align: 'center' });
      doc.text('Telepon (0265) 330634, 333092 Faksimil (0265) 325812', textCenterX, y + 30.8, { align: 'center' });
      doc.text('Laman: http://unsil.ac.id/fakultas/fakultas-pertanian/ Pos-el: fp@unsil.ac.id', textCenterX, y + 34.3, { align: 'center' });

      y += 37;
      doc.setLineWidth(0.7);
      doc.line(marginX, y, pageWidth - marginX, y);
      doc.setLineWidth(0.25);
      doc.line(marginX, y + 1.1, pageWidth - marginX, y + 1.1);

      // 2. JUDUL & NOMOR TRANSAKSI
      y += 8.5;
      doc.setFont('times', 'bold');
      doc.setFontSize(12.5);
      const titleText = 'FORMULIR PENGGUNAAN RUANGAN LABORATORIUM';
      doc.text(titleText, pageWidth / 2, y, { align: 'center' });
      const titleW = doc.getTextWidth(titleText);
      doc.setLineWidth(0.35);
      doc.line((pageWidth - titleW) / 2, y + 1, (pageWidth + titleW) / 2, y + 1);

      y += 5.5;
      doc.setFont('times', 'normal');
      doc.setFontSize(11);
      const nomorPrefix = 'Nomor Transaksi: ';
      const nomorVal = String(booking.booking_id || '-').replace(/^PRK-/i, 'BKG-');
      const totalNomorW = doc.getTextWidth(nomorPrefix) + doc.setFont('times', 'bold').getTextWidth(nomorVal);
      const nomorStartX = (pageWidth - totalNomorW) / 2;
      doc.setFont('times', 'normal');
      doc.text(nomorPrefix, nomorStartX, y);
      doc.setFont('times', 'bold');
      doc.text(nomorVal, nomorStartX + doc.getTextWidth(nomorPrefix), y);

      // 3. IDENTITAS PENANGGUNG JAWAB KEGIATAN (Tanpa NIM/NIP)
      y += 8;
      doc.setFont('times', 'normal');
      doc.setFontSize(11);
      doc.text('Yang bertanda tangan di bawah ini:', marginX, y);
      y += 5.5;

      const infoRows = [
        ['Penanggung Jawab', namaPemohon, true],
        ['Unit / Program Studi', unitProdi, false],
        ['Email / No. HP', `${emailPemohon} / ${phonePemohon}`, false],
        ['Ruangan / Laboratorium', namaLab, true],
        ['Jenis & Judul Kegiatan', `[${booking.activity_type || '-'}] ${booking.activity_title || '-'}`, false],
        ['Dosen Pengampu Praktikum', booking.supervisor_name || '-', false],
        ['Tanggal & Waktu', `${formatDateIndo(booking.booking_date)} | Pukul ${booking.start_time || '-'} s.d. ${booking.end_time || '-'} WIB`, true],
      ];

      for (const [label, val, isBold] of infoRows) {
        doc.setFont('times', 'normal');
        doc.text(label, marginX + 1, y);
        doc.text(':', marginX + 48, y);
        doc.setFont('times', isBold ? 'bold' : 'normal');
        const wrappedVal = doc.splitTextToSize(String(val), contentWidth - 52);
        doc.text(wrappedVal, marginX + 51, y);
        y += Math.max(5.5, wrappedVal.length * 5);
      }

      // 4. TABEL RINGKASAN JADWAL PENGGUNAAN RUANGAN
      y += 2.5;
      doc.autoTable({
        startY: y,
        margin: { left: marginX, right: marginX, top: 15, bottom: 15 },
        head: [['Laboratorium / Ruangan', 'Hari / Tanggal', 'Waktu (WIB)', 'Jenis Kegiatan']],
        body: [[
          namaLab,
          formatDateIndo(booking.booking_date),
          `${booking.start_time || '-'} - ${booking.end_time || '-'}`,
          booking.activity_type || '-',
        ]],
        theme: 'grid',
        styles: {
          font: 'times',
          fontSize: 10.5,
          textColor: [0, 0, 0],
          lineColor: [0, 0, 0],
          lineWidth: 0.25,
          cellPadding: 2.5,
          valign: 'middle',
          halign: 'center',
        },
        headStyles: {
          fillColor: [240, 240, 240],
          textColor: [0, 0, 0],
          fontStyle: 'bold',
        },
      });

      y = doc.lastAutoTable.finalY + 5;

      // 5. KOTAK PERNYATAAN TATA TERTIB & KESELAMATAN LABORATORIUM
      const rulesBoxH = 22;
      if (y + rulesBoxH + 54 > pageHeight - 14) {
        doc.addPage();
        y = 18;
      }

      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(0, 0, 0);
      doc.setLineWidth(0.3);
      doc.rect(marginX, y, contentWidth, rulesBoxH, 'FD');

      const isPracticumBooking =
        String(booking.activity_type || '').trim().toLowerCase() === 'praktikum' ||
        Boolean(booking.linked_booking_id) ||
        String(booking.purpose || '').includes('[Paket Praktikum');

      doc.setFont('times', 'bold');
      doc.setFontSize(9.5);
      doc.text('Status Permohonan:', marginX + 3, y + 5);
      doc.setFont('times', 'normal');
      const statusHeaderLabel = isPracticumBooking
        ? 'DIBOOKING UNTUK KEGIATAN PRAKTIKUM'
        : `DISETUJUI ${jabatanPenyetuju.toUpperCase()} (${statusDisplay})`;
      doc.text(statusHeaderLabel, marginX + 34, y + 5);

      const tataTertib = 'Pengguna ruangan wajib mematuhi prosedur K3 laboratorium, menjaga ketertiban dan kebersihan ruangan, menggunakan fasilitas sesuai kapasitas yang disetujui, serta memastikan seluruh peralatan dan instalasi listrik/air dalam keadaan aman setelah kegiatan selesai.';
      const wrappedRules = doc.splitTextToSize(tataTertib, contentWidth - 6);
      doc.text(wrappedRules, marginX + 3, y + 10);

      y += rulesBoxH + 7;

      // 6. BLOK TANDA TANGAN ELEKTRONIK + QR CODE HD (cellSize: 14)
      const buildQrDataUrl = (textPayload) => {
        try {
          if (typeof window.qrcode !== 'function') return null;
          const qr = window.qrcode(0, 'M');
          qr.addData(String(textPayload));
          qr.make();
          return qr.createDataURL(14, 2);
        } catch (_) {
          return null;
        }
      };

      const computeDocDigest = (rawInput) => {
        let h1 = 0xdeadbeef ^ rawInput.length;
        let h2 = 0x41c6ce57 ^ rawInput.length;
        for (let i = 0; i < rawInput.length; i++) {
          const ch = rawInput.charCodeAt(i);
          h1 = Math.imul(h1 ^ ch, 2654435761);
          h2 = Math.imul(h2 ^ ch, 1597334677);
        }
        h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
        h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
        return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).toUpperCase().padStart(14, '0');
      };

      const formatSignTimestamp = (isoStr) => {
        if (!isoStr) return '-';
        const d = new Date(isoStr);
        if (Number.isNaN(d.getTime())) return String(isoStr).slice(0, 16);
        const dd = String(d.getDate()).padStart(2, '0');
        const mm = String(d.getMonth() + 1).padStart(2, '0');
        const yyyy = d.getFullYear();
        const hh = String(d.getHours()).padStart(2, '0');
        const min = String(d.getMinutes()).padStart(2, '0');
        return `${dd}/${mm}/${yyyy}, ${hh}.${min}`;
      };

      const drawGoogleESignStamp = ({ centerX, topY, boxWidth, roleLabel, signerName, signerEmail, signedAt, isSigned }) => {
        const stampW = boxWidth;
        const stampH = 19.5;
        const boxX = centerX - stampW / 2;
        const boxY = topY;

        if (!isSigned) {
          doc.setDrawColor(160, 160, 160);
          doc.setLineDashPattern([1.2, 1.2], 0);
          doc.roundedRect(boxX, boxY, stampW, stampH, 1.5, 1.5, 'S');
          doc.setLineDashPattern([], 0);
          doc.setFont('times', 'italic');
          doc.setFontSize(8.5);
          doc.setTextColor(120, 120, 120);
          doc.text('Menunggu Tanda Tangan', centerX, boxY + 9, { align: 'center' });
          doc.text('Elektronik Terverifikasi', centerX, boxY + 13, { align: 'center' });
          doc.setTextColor(0, 0, 0);
          return;
        }

        const docId = String(booking.booking_id || 'SILARAS').trim().toUpperCase().replace(/^PRK-/i, 'BKG-');
        const normPayload = `${docId}|${String(roleLabel).trim().toLowerCase()}|${String(signerName).trim().toLowerCase()}|${String(signerEmail).trim().toLowerCase()}`;
        const sigHash = computeDocDigest(normPayload).slice(0, 10);

        const basePublicUrl = `${window.location.origin}${window.location.pathname}`;
        const verifyUrl = new URL(basePublicUrl);
        verifyUrl.searchParams.set('verify_doc', docId);
        verifyUrl.searchParams.set('sig', sigHash);
        const qrImg = buildQrDataUrl(verifyUrl.toString());

        doc.setFillColor(246, 252, 248);
        doc.setDrawColor(22, 101, 52);
        doc.setLineWidth(0.35);
        doc.roundedRect(boxX, boxY, stampW, stampH, 1.5, 1.5, 'FD');

        const qrSize = 16.5;
        if (qrImg) {
          doc.addImage(qrImg, 'PNG', boxX + 1.5, boxY + 1.5, qrSize, qrSize);
        }

        const textX = boxX + qrSize + 2.8;
        const maxTextW = stampW - qrSize - 4.2;

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.6);
        doc.setTextColor(22, 101, 52);
        doc.text('E-SIGNED VIA GOOGLE', textX, boxY + 4.3);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(5.7);
        doc.setTextColor(30, 41, 59);
        const emailLines = doc.splitTextToSize(String(signerEmail || '-'), maxTextW);
        doc.text(emailLines.slice(0, 2), textX, boxY + 7.7);

        doc.setFontSize(5.4);
        doc.setTextColor(71, 85, 105);
        doc.text(`Wkt: ${formatSignTimestamp(signedAt)}`, textX, boxY + 14.3);

        doc.setFont('courier', 'bold');
        doc.setFontSize(5.6);
        doc.setTextColor(15, 23, 42);
        doc.text(`ID:${sigHash}`, textX, boxY + 17.6);
        doc.setTextColor(0, 0, 0);
      };

      const stampAreaHeight = 20.5;

      if (isPracticumBooking) {
        // Format 1 Penandatangan Khusus Peminjaman Ruangan Praktikum (Penanggung Jawab)
        const rightColX = marginX + contentWidth * 0.75;
        const stampBoxWidth = contentWidth / 3 - 2;

        doc.setFont('times', 'normal');
        doc.setFontSize(10.5);
        doc.text(`Tasikmalaya, ${tanggalCetak}`, rightColX, y, { align: 'center' });

        y += 4.8;
        doc.text('Penanggung Jawab', rightColX, y, { align: 'center' });

        const stampTopY = y + 4.8 + 2.5;

        drawGoogleESignStamp({
          centerX: rightColX,
          topY: stampTopY,
          boxWidth: stampBoxWidth,
          roleLabel: 'Penanggung Jawab',
          signerName: namaPemohon,
          signerEmail: emailPemohon,
          signedAt: booking.created_at,
          isSigned: Boolean(namaPemohon && namaPemohon !== '-'),
        });

        const nameY = stampTopY + stampAreaHeight + 3.2;
        doc.setFont('times', 'bold');
        doc.setFontSize(10);
        doc.text(`( ${namaPemohon} )`, rightColX, nameY, { align: 'center' });

        doc.setFont('times', 'italic');
        doc.setFontSize(8.5);
        doc.text('Diverifikasi Elektronik (Google Auth)', rightColX, nameY + 4.2, { align: 'center' });
      } else {
        // [PERBAIKAN] Deteksi Role Pemohon (Dosen / PJ vs Mahasiswa) lebih fleksibel + fallback session
        const activeApplicant = fallbackUser || (
          this.session?.user?.email && String(this.session.user.email).toLowerCase() === String(emailPeminjam || '').toLowerCase()
            ? this.session.user
            : null
        );
        const applicantRoles = Array.isArray(activeApplicant?.roles)
          ? activeApplicant.roles
          : (typeof activeApplicant?.roles_json === 'string'
              ? (() => { try { return JSON.parse(activeApplicant.roles_json); } catch (_) { return []; } })()
              : []);
        const isApplicantLecturer = applicantRoles.some((r) => {
          const roleNorm = String(r).trim().toLowerCase();
          return roleNorm === 'dosen / pj' || roleNorm === 'dosen/pj' || roleNorm === 'dosen' || roleNorm === 'pj';
        });

        const approverName = String(booking.approved_by || namaPejabatPenyetuju).trim();
        const approverUser = findUser(null, approverName);
        const approverEmail = String(approverUser.email || labInfo.pic_email || 'kalab.fp@unsil.ac.id').trim();
        const isKalabSigned = ['approved', 'approved_kalab', 'in_use', 'in_progress', 'completed'].includes(String(statusDisplay));

        if (isApplicantLecturer) {
          // FORMAT 2 PENANDATANGAN (Pemohon adalah Dosen / PJ)
          const leftColX = marginX + contentWidth * 0.25;
          const rightColX = marginX + contentWidth * 0.75;
          const stampBoxWidth = contentWidth / 3 - 4;

          doc.setFont('times', 'normal');
          doc.setFontSize(10.5);
          doc.text('Menyetujui,', leftColX, y, { align: 'center' });
          doc.text(`Tasikmalaya, ${tanggalCetak}`, rightColX, y, { align: 'center' });

          y += 4.8;
          const jabatanLines = doc.splitTextToSize(labelJabatanTtd, contentWidth / 3 - 4);
          doc.text(jabatanLines, leftColX, y, { align: 'center' });
          doc.text('Penanggung Jawab (Dosen / PJ)', rightColX, y, { align: 'center' });

          const headerHeight = Math.max(1, jabatanLines.length) * 4.8;
          const stampTopY = y + headerHeight + 2.5;

          drawGoogleESignStamp({
            centerX: leftColX,
            topY: stampTopY,
            boxWidth: stampBoxWidth,
            roleLabel: jabatanPenyetuju,
            signerName: approverName,
            signerEmail: approverEmail,
            signedAt: booking.approved_at || booking.updated_at || booking.created_at,
            isSigned: isKalabSigned,
          });

          drawGoogleESignStamp({
            centerX: rightColX,
            topY: stampTopY,
            boxWidth: stampBoxWidth,
            roleLabel: 'Penanggung Jawab',
            signerName: namaPemohon,
            signerEmail: emailPemohon,
            signedAt: booking.created_at,
            isSigned: Boolean(namaPemohon && namaPemohon !== '-'),
          });

          const nameY = stampTopY + stampAreaHeight + 3.2;
          doc.setFont('times', 'bold');
          doc.setFontSize(10);
          doc.text(`( ${approverName} )`, leftColX, nameY, { align: 'center' });
          doc.text(`( ${namaPemohon} )`, rightColX, nameY, { align: 'center' });

          doc.setFont('times', 'italic');
          doc.setFontSize(8.5);
          doc.text(isKalabSigned ? 'Ditandatangani Elektronik (Google Auth)' : 'Menunggu Persetujuan', leftColX, nameY + 4.2, { align: 'center' });
          doc.text('Diverifikasi Elektronik (Google Auth)', rightColX, nameY + 4.2, { align: 'center' });
        } else {
          // FORMAT 3 PENANDATANGAN (Pemohon Mahasiswa -> Kolom Tengah: Mengetahui Dosen Pembimbing / PJ)
          const colW = contentWidth / 3;
          const col1X = marginX + colW * 0.5;
          const col2X = marginX + colW * 1.5;
          const col3X = marginX + colW * 2.5;
          const stampBoxWidth = colW - 4;

          const supervisorDisplay = String(booking.supervisor_signed_by || booking.supervisor_name || '........................................').trim();
          const supervisorUser = findUser(null, supervisorDisplay);
          const supervisorEmail = String(booking.supervisor_email || supervisorUser.email || 'dosen.fp@unsil.ac.id').trim();
          const isSupervisorSigned = Boolean(booking.supervisor_signed_at);

          doc.setFont('times', 'normal');
          doc.setFontSize(10.5);
          doc.text('Menyetujui,', col1X, y, { align: 'center' });
          doc.text('Mengetahui,', col2X, y, { align: 'center' });
          doc.text(`Tasikmalaya, ${tanggalCetak}`, col3X, y, { align: 'center' });

          y += 4.8;
          const jabatanLines = doc.splitTextToSize(labelJabatanTtd, colW - 4);
          doc.text(jabatanLines, col1X, y, { align: 'center' });
          doc.text('Dosen Pembimbing / PJ', col2X, y, { align: 'center' });
          doc.text('Penanggung Jawab', col3X, y, { align: 'center' });

          const headerHeight = Math.max(1, jabatanLines.length) * 4.8;
          const stampTopY = y + headerHeight + 2.5;

          drawGoogleESignStamp({
            centerX: col1X,
            topY: stampTopY,
            boxWidth: stampBoxWidth,
            roleLabel: jabatanPenyetuju,
            signerName: approverName,
            signerEmail: approverEmail,
            signedAt: booking.approved_at || booking.updated_at || booking.created_at,
            isSigned: isKalabSigned,
          });

          drawGoogleESignStamp({
            centerX: col2X,
            topY: stampTopY,
            boxWidth: stampBoxWidth,
            roleLabel: 'Dosen Pembimbing / PJ',
            signerName: supervisorDisplay,
            signerEmail: supervisorEmail,
            signedAt: booking.supervisor_signed_at,
            isSigned: isSupervisorSigned,
          });

          drawGoogleESignStamp({
            centerX: col3X,
            topY: stampTopY,
            boxWidth: stampBoxWidth,
            roleLabel: 'Penanggung Jawab',
            signerName: namaPemohon,
            signerEmail: emailPemohon,
            signedAt: booking.created_at,
            isSigned: Boolean(namaPemohon && namaPemohon !== '-'),
          });

          const nameY = stampTopY + stampAreaHeight + 3.2;
          doc.setFont('times', 'bold');
          doc.setFontSize(10);
          doc.text(`( ${approverName} )`, col1X, nameY, { align: 'center' });
          doc.text(`( ${supervisorDisplay} )`, col2X, nameY, { align: 'center' });
          doc.text(`( ${namaPemohon} )`, col3X, nameY, { align: 'center' });

          doc.setFont('times', 'italic');
          doc.setFontSize(8.5);
          doc.text(isKalabSigned ? 'Ditandatangani Elektronik (Google Auth)' : 'Menunggu Persetujuan', col1X, nameY + 4.2, { align: 'center' });
          doc.text(isSupervisorSigned ? 'Ditandatangani Elektronik (Google Auth)' : 'Menunggu TTD Dosen / PJ', col2X, nameY + 4.2, { align: 'center' });
          doc.text('Diverifikasi Elektronik (Google Auth)', col3X, nameY + 4.2, { align: 'center' });
        }
      }

      this.drawLaboranParafFooter({
        doc,
        marginX,
        docId: booking.booking_id || 'SILARAS',
        verifierName: booking.verified_by || namaLaboran,
        verifiedAt: booking.verified_at || booking.approved_at || booking.updated_at,
        isVerified: Boolean(
          booking.verified_by ||
          booking.verified_at ||
          ['verified_laboran', 'approved', 'approved_kalab', 'in_progress', 'completed'].includes(String(booking.status || ''))
        ),
        buildQrDataUrl,
        computeDocDigest,
      });

      const pdfBlob = doc.output('blob');
      const pdfBytes = new Uint8Array(doc.output('arraybuffer'));
      let binary = '';
      for (let i = 0; i < pdfBytes.length; i++) {
        binary += String.fromCharCode(pdfBytes[i]);
      }
      const base64DataUrl = 'data:application/pdf;base64,' + btoa(binary);
      const fileName = `Formulir_Penggunaan_Ruangan_${String(booking.booking_id || 'SILARAS').replace(/^PRK-/i, 'BKG-')}.pdf`;
      return { pdfBlob, base64DataUrl, fileName };
    },

    async generateRoomBookingDoc(booking) {
      if (!booking) return;
      const now = Date.now();
      const lockKey = String(booking.booking_id || 'SILARAS_BKG');
      if (this._lastRoomDocKey === lockKey && now - (this._lastRoomDocTime || 0) < 1200) {
        return;
      }
      this._lastRoomDocKey = lockKey;
      this._lastRoomDocTime = now;

      if (booking.booking_doc_url && /^https?:\/\//i.test(booking.booking_doc_url)) {
        const rawUrl = String(booking.booking_doc_url);
        const idMatch = rawUrl.match(/\/d\/([a-zA-Z0-9_-]+)/) || rawUrl.match(/[?&]id=([a-zA-Z0-9_-]+)/);
        const downloadUrl = idMatch && idMatch[1]
          ? `https://drive.google.com/uc?export=download&id=${idMatch[1]}`
          : rawUrl;

        const a = document.createElement('a');
        a.href = downloadUrl;
        a.target = '_blank';
        a.rel = 'noopener';
        a.download = `Formulir_Penggunaan_Ruangan_${String(booking.booking_id || 'SILARAS').replace(/^PRK-/i, 'BKG-')}.pdf`;
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        setTimeout(() => {
          if (a.parentNode) document.body.removeChild(a);
        }, 1500);

        this.showToast('Mengunduh Dokumen Penggunaan Ruangan (.pdf) dari Google Drive...');
        return;
      }

      const payload = await this.buildRoomBookingDocPayload(booking);
      if (!payload) return null;

      const signedDataUrl = await this.signGeneratedPdfDataUrl(
        payload.base64DataUrl,
        `Formulir Penggunaan Ruangan Laboratorium #${String(booking.booking_id || '').replace(/^PRK-/i, 'BKG-')}`,
      );

      if (booking._skipDownload) {
        return { base64DataUrl: signedDataUrl, fileName: payload.fileName };
      }

      const signedBlob = await (await fetch(signedDataUrl)).blob();
      const url = URL.createObjectURL(signedBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = payload.fileName;
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        if (a.parentNode) document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }, 1500);

      this.showToast('Dokumen Formulir Penggunaan Ruangan (.pdf) bertanda tangan digital berhasil diunduh.');
      return { base64DataUrl: signedDataUrl, fileName: payload.fileName };
    },

    async buildLandRentalDocPayload(rental) {
      if (!rental) return null;
      const jsPDF = window.jspdf?.jsPDF;
      if (!jsPDF) throw new Error('Pustaka jsPDF belum dimuat.');

      const logoSrc = await this.getUnsilLogoDataUrl();
      const months = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
      const formatDateIndo = (ymd) => {
        const raw = String(ymd || '').slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw || '-';
        const [y, m, d] = raw.split('-');
        return `${Number(d)} ${months[Number(m) - 1] || m} ${y}`;
      };

      const knownUsers = [
        ...(this.adminData?.users || []),
        ...(this.session?.user_id ? [this.session] : []),
      ];
      const findUser = (uid, name) => {
        const cleanName = String(name || '').trim().toLowerCase();
        return knownUsers.find(
          (u) => (uid && u.user_id === uid) || (cleanName && String(u.full_name || '').trim().toLowerCase() === cleanName)
        ) || {};
      };

      const prof = rental.renter_profile || {};
      const fallbackUser = findUser(rental.user_id, rental.renter_name);
      const namaPemohon = String(prof.full_name || fallbackUser.full_name || rental.renter_name || '-').trim();
      const unitProdi = String(prof.unit_prodi || fallbackUser.unit_prodi || rental.unit_prodi || '-').trim();
      const emailPemohon = String(prof.email || fallbackUser.email || '-').trim();
      const phonePemohon = String(prof.phone || fallbackUser.phone || '-').trim();
      const dosenPembimbing = String(rental.supervisor_name || '-').trim() || '-';
      const jenisKegiatan = String(rental.activity_type || 'Penelitian').trim();
      const judulKegiatan = String(rental.activity_title || '-').trim();

      const statusKey = String(rental.status || 'pending_verification').trim().toLowerCase();
      const statusLabelMap = {
        approved: 'DISETUJUI KEPALA LABORATORIUM (approved)',
        verified_laboran: 'DIVERIFIKASI LABORAN (verified_laboran)',
        pending_verification: 'MENUNGGU VERIFIKASI (pending_verification)',
        rejected: 'DITOLAK (rejected)',
      };
      const statusDisplay = statusLabelMap[statusKey] || `${statusKey.toUpperCase()} (${statusKey})`;

      const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const pageWidth = doc.internal.pageSize.getWidth();
      const marginX = 18;
      const contentWidth = pageWidth - marginX * 2;
      let y = 14;

      // 1. KOP SURAT RESMI UNSIL (Logo 3 x 3 cm + Garis Ganda)
      if (logoSrc && logoSrc.startsWith('data:image')) {
        doc.addImage(logoSrc, 'PNG', marginX, y, 30, 30);
      }

      const textCenterX = marginX + 32 + (contentWidth - 32) / 2;
      doc.setTextColor(0, 0, 0);
      doc.setFont('times', 'bold');
      doc.setFontSize(11.5);
      doc.text('KEMENTERIAN PENDIDIKAN TINGGI,', textCenterX, y + 4.5, { align: 'center' });
      doc.text('SAINS, DAN TEKNOLOGI', textCenterX, y + 9.2, { align: 'center' });
      doc.setFontSize(13.5);
      doc.text('UNIVERSITAS SILIWANGI', textCenterX, y + 14.5, { align: 'center' });
      doc.setFontSize(12.5);
      doc.text('FAKULTAS PERTANIAN', textCenterX, y + 19.5, { align: 'center' });

      doc.setFont('times', 'normal');
      doc.setFontSize(8.5);
      doc.text('Kampus 2, Jalan Tamansari, Kelurahan Mugarsari, Kecamatan Tamansari', textCenterX, y + 23.8, { align: 'center' });
      doc.text('Kota Tasikmalaya, Kode Pos 46191', textCenterX, y + 27.3, { align: 'center' });
      doc.text('Telepon (0265) 330634, 333092 Faksimil (0265) 325812', textCenterX, y + 30.8, { align: 'center' });
      doc.text('Laman: http://unsil.ac.id/fakultas/fakultas-pertanian/ Pos-el: fp@unsil.ac.id', textCenterX, y + 34.3, { align: 'center' });

      y += 37;
      doc.setLineWidth(0.7);
      doc.line(marginX, y, pageWidth - marginX, y);
      doc.setLineWidth(0.25);
      doc.line(marginX, y + 1.1, pageWidth - marginX, y + 1.1);

      // 2. JUDUL & NOMOR TRANSAKSI
      y += 9;
      doc.setFont('times', 'bold');
      doc.setFontSize(12.5);
      const titleText = 'FORMULIR PENGGUNAAN LAHAN / RUMAH KACA';
      doc.text(titleText, pageWidth / 2, y, { align: 'center' });
      const titleW = doc.getTextWidth(titleText);
      doc.setLineWidth(0.35);
      doc.line((pageWidth - titleW) / 2, y + 1, (pageWidth + titleW) / 2, y + 1);

      y += 5.5;
      doc.setFont('times', 'normal');
      doc.setFontSize(11);
      const nomorPrefix = 'Nomor Transaksi: ';
      const nomorVal = String(rental.rental_id || '-');
      const totalNomorW = doc.getTextWidth(nomorPrefix) + doc.setFont('times', 'bold').getTextWidth(nomorVal);
      const nomorStartX = (pageWidth - totalNomorW) / 2;
      doc.setFont('times', 'normal');
      doc.text(nomorPrefix, nomorStartX, y);
      doc.setFont('times', 'bold');
      doc.text(nomorVal, nomorStartX + doc.getTextWidth(nomorPrefix), y);

      // 3. IDENTITAS PEMOHON
      y += 9;
      doc.setFont('times', 'normal');
      doc.setFontSize(11);
      doc.text('Yang bertanda tangan di bawah ini sebagai:', marginX, y);
      y += 6;

      const infoRows = [
        ['Nama Pemohon', namaPemohon, true],
        ['Unit / Program Studi', unitProdi, false],
        ['Email / No. HP', `${emailPemohon} / ${phonePemohon}`, false],
        ['Dosen Pembimbing / PJ', dosenPembimbing, false],
        ['Topik Kegiatan / Penelitian', `[${jenisKegiatan}] ${judulKegiatan}`, false],
      ];

      for (const [label, val, isBold] of infoRows) {
        doc.setFont('times', 'normal');
        doc.text(label, marginX, y);
        doc.text(':', marginX + 52, y);
        doc.setFont('times', isBold ? 'bold' : 'normal');
        const wrapped = doc.splitTextToSize(String(val || '-'), contentWidth - 56);
        doc.text(wrapped, marginX + 55, y);
        y += Math.max(1, wrapped.length) * 5.2 + 0.6;
      }

      // 4. TABEL RINGKASAN PENGGUNAAN LAHAN (4 KOLOM)
      y += 3;
      const jenisNamaLahan = `${rental.land_type || '-'} — ${rental.land_name || rental.land_id || '-'}`;
      const luasDisewa = `${Number(rental.area_m2 || 0).toLocaleString('id-ID')} m²`;
      const periodePenggunaan = `${formatDateIndo(rental.start_date)} s.d. ${formatDateIndo(rental.end_date)}`;

      doc.autoTable({
        startY: y,
        margin: { left: marginX, right: marginX },
        theme: 'grid',
        headStyles: {
          fillColor: [240, 240, 240],
          textColor: [0, 0, 0],
          font: 'times',
          fontStyle: 'bold',
          fontSize: 10,
          halign: 'center',
          valign: 'middle',
        },
        styles: {
          font: 'times',
          fontSize: 10,
          cellPadding: 3,
          textColor: [0, 0, 0],
          lineColor: [180, 180, 180],
          lineWidth: 0.25,
          valign: 'middle',
        },
        columnStyles: {
          0: { cellWidth: 58, halign: 'left' },
          1: { cellWidth: 26, halign: 'center' },
          2: { cellWidth: 58, halign: 'center' },
          3: { cellWidth: 32, halign: 'center' },
        },
        head: [['Jenis / Nama Lahan', 'Luas yang Disewa', 'Periode Penggunaan', 'Jenis Kegiatan']],
        body: [[jenisNamaLahan, luasDisewa, periodePenggunaan, jenisKegiatan]],
      });

      // 5. STATUS PERMOHONAN & PERNYATAAN PEMOHON
      y = (doc.lastAutoTable?.finalY || y + 25) + 8;
      doc.setFont('times', 'bold');
      doc.setFontSize(10.5);
      doc.text(`Status Permohonan: ${statusDisplay}`, marginX, y);

      y += 7;
      doc.setFont('times', 'normal');
      doc.setFontSize(10);
      const pernyataan =
        'Pernyataan Pemohon: Saya bersedia memasang label identitas pada petak/rak, menjaga kebersihan area kerja, serta membongkar polibag dan sisa tanaman paling lambat 7 hari setelah tanggal estimasi selesai. Apabila melewati 14 hari tanpa pengajuan perpanjangan tertulis, laboran berhak membersihkan petak untuk pengguna berikutnya.';
      const wrappedPernyataan = doc.splitTextToSize(pernyataan, contentWidth);
      doc.text(wrappedPernyataan, marginX, y, { align: 'justify', maxWidth: contentWidth });
      y += wrappedPernyataan.length * 4.8 + 10;

      // 6. BLOK TANDA TANGAN ELEKTRONIK + QR CODE HD (Identik dengan Peminjaman Ruangan/Alat/Bahan)
      const buildQrDataUrl = (textPayload) => {
        try {
          if (typeof window.qrcode !== 'function') return null;
          const qr = window.qrcode(0, 'M');
          qr.addData(String(textPayload));
          qr.make();
          return qr.createDataURL(14, 2);
        } catch (_) {
          return null;
        }
      };

      const computeDocDigest = (rawInput) => {
        let h1 = 0xdeadbeef ^ rawInput.length;
        let h2 = 0x41c6ce57 ^ rawInput.length;
        for (let i = 0; i < rawInput.length; i++) {
          const ch = rawInput.charCodeAt(i);
          h1 = Math.imul(h1 ^ ch, 2654435761);
          h2 = Math.imul(h2 ^ ch, 1597334677);
        }
        h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
        h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
        return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).toUpperCase().padStart(14, '0');
      };

      const formatSignTimestamp = (isoStr) => {
        if (!isoStr) return '-';
        const d = new Date(isoStr);
        if (Number.isNaN(d.getTime())) return String(isoStr).slice(0, 16);
        const dd = String(d.getDate()).padStart(2, '0');
        const mm = String(d.getMonth() + 1).padStart(2, '0');
        const yyyy = d.getFullYear();
        const hh = String(d.getHours()).padStart(2, '0');
        const min = String(d.getMinutes()).padStart(2, '0');
        return `${dd}/${mm}/${yyyy}, ${hh}.${min}`;
      };

      const drawGoogleESignStamp = ({ centerX, topY, boxWidth, roleLabel, signerName, signerEmail, signedAt, isSigned }) => {
        const stampW = boxWidth;
        const stampH = 19.5;
        const boxX = centerX - stampW / 2;
        const boxY = topY;

        if (!isSigned) {
          doc.setDrawColor(160, 160, 160);
          doc.setLineDashPattern([1.2, 1.2], 0);
          doc.roundedRect(boxX, boxY, stampW, stampH, 1.5, 1.5, 'S');
          doc.setLineDashPattern([], 0);
          doc.setFont('times', 'italic');
          doc.setFontSize(8.5);
          doc.setTextColor(120, 120, 120);
          doc.text('Menunggu Tanda Tangan', centerX, boxY + 9, { align: 'center' });
          doc.text('Elektronik Terverifikasi', centerX, boxY + 13, { align: 'center' });
          doc.setTextColor(0, 0, 0);
          return;
        }

        const docId = String(rental.rental_id || 'SILARAS').trim().toUpperCase();
        const normPayload = `${docId}|${String(roleLabel).trim().toLowerCase()}|${String(signerName).trim().toLowerCase()}|${String(signerEmail).trim().toLowerCase()}`;
        const sigHash = computeDocDigest(normPayload).slice(0, 10);

        const basePublicUrl = `${window.location.origin}${window.location.pathname}`;
        const verifyUrl = new URL(basePublicUrl);
        verifyUrl.searchParams.set('verify_doc', docId);
        verifyUrl.searchParams.set('sig', sigHash);
        const qrImg = buildQrDataUrl(verifyUrl.toString());

        doc.setFillColor(246, 252, 248);
        doc.setDrawColor(22, 101, 52);
        doc.setLineWidth(0.35);
        doc.roundedRect(boxX, boxY, stampW, stampH, 1.5, 1.5, 'FD');

        const qrSize = 16.5;
        if (qrImg) {
          doc.addImage(qrImg, 'PNG', boxX + 1.5, boxY + 1.5, qrSize, qrSize);
        }

        const textX = boxX + qrSize + 2.8;
        const maxTextW = stampW - qrSize - 4.2;

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.6);
        doc.setTextColor(22, 101, 52);
        doc.text('E-SIGNED VIA GOOGLE', textX, boxY + 4.3);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(5.7);
        doc.setTextColor(30, 41, 59);
        const emailLines = doc.splitTextToSize(String(signerEmail || '-'), maxTextW);
        doc.text(emailLines.slice(0, 2), textX, boxY + 7.7);

        doc.setFontSize(5.4);
        doc.setTextColor(71, 85, 105);
        doc.text(`Wkt: ${formatSignTimestamp(signedAt)}`, textX, boxY + 14.3);

        doc.setFont('courier', 'bold');
        doc.setFontSize(5.6);
        doc.setTextColor(15, 23, 42);
        doc.text(`ID:${sigHash}`, textX, boxY + 17.6);
        doc.setTextColor(0, 0, 0);
      };

      const tglSource = rental.approved_at || rental.created_at || new Date().toISOString();
      const tglObj = new Date(tglSource);
      const tanggalCetak = Number.isNaN(tglObj.getTime())
        ? formatDateIndo(new Date().toISOString())
        : `${tglObj.getDate()} ${months[tglObj.getMonth()]} ${tglObj.getFullYear()}`;

      // [PERBAIKAN] Deteksi Role Pemohon (Dosen / PJ vs Mahasiswa) lebih fleksibel + fallback session
        const activeApplicant = fallbackUser || (
          this.session?.user?.email && String(this.session.user.email).toLowerCase() === String(emailPeminjam || '').toLowerCase()
            ? this.session.user
            : null
        );
        const applicantRoles = Array.isArray(activeApplicant?.roles)
          ? activeApplicant.roles
          : (typeof activeApplicant?.roles_json === 'string'
              ? (() => { try { return JSON.parse(activeApplicant.roles_json); } catch (_) { return []; } })()
              : []);
        const isApplicantLecturer = applicantRoles.some((r) => {
          const roleNorm = String(r).trim().toLowerCase();
          return roleNorm === 'dosen / pj' || roleNorm === 'dosen/pj' || roleNorm === 'dosen' || roleNorm === 'pj';
        });

      const kalabDisplay = String(rental.land_pic_name || rental.approved_by || '').trim();
      const kalabUser = findUser(rental.approved_by_id, kalabDisplay);
      const kalabEmail = String(rental.approved_by_email || kalabUser.email || 'fp@unsil.ac.id').trim();
      const pemohonDisplay = namaPemohon !== '-' ? namaPemohon : '';
      const isApproved = statusKey === 'approved';
      const dotsLine = '...............................................';
      const stampTopY = y + 8;
      const nameY = stampTopY + 23;

      if (isApplicantLecturer) {
        // FORMAT 2 PENANDATANGAN (Pemohon adalah Dosen / PJ)
        const leftColX = marginX + contentWidth * 0.25;
        const rightColX = marginX + contentWidth * 0.75;
        const stampBoxWidth = contentWidth / 3 - 2.5;

        doc.setFont('times', 'normal');
        doc.setFontSize(10);
        doc.text('Menyetujui,', leftColX, y, { align: 'center' });
        doc.text('Kepala Laboratorium Produksi', leftColX, y + 5, { align: 'center' });

        doc.text(`Tasikmalaya, ${tanggalCetak}`, rightColX, y, { align: 'center' });
        doc.text('Pemohon (Dosen / PJ)', rightColX, y + 5, { align: 'center' });

        drawGoogleESignStamp({
          centerX: leftColX,
          topY: stampTopY,
          boxWidth: stampBoxWidth,
          roleLabel: 'Kepala Laboratorium Produksi',
          signerName: kalabDisplay || 'Kepala Laboratorium Produksi',
          signerEmail: kalabEmail,
          signedAt: rental.approved_at || rental.updated_at,
          isSigned: isApproved,
        });

        drawGoogleESignStamp({
          centerX: rightColX,
          topY: stampTopY,
          boxWidth: stampBoxWidth,
          roleLabel: 'Pemohon',
          signerName: pemohonDisplay || 'Pemohon',
          signerEmail: emailPemohon !== '-' ? emailPemohon : 'fp@unsil.ac.id',
          signedAt: rental.created_at || tglSource,
          isSigned: true,
        });

        doc.setFont('times', 'bold');
        doc.setFontSize(9.5);
        doc.text(kalabDisplay || dotsLine, leftColX, nameY, { align: 'center' });
        doc.text(pemohonDisplay || dotsLine, rightColX, nameY, { align: 'center' });

        doc.setFont('times', 'italic');
        doc.setFontSize(8.2);
        doc.setTextColor(60, 60, 60);
        doc.text(isApproved ? 'Ditandatangani Elektronik (Google Auth)' : 'Menunggu Persetujuan', leftColX, nameY + 4.2, { align: 'center' });
        doc.text('Diverifikasi Elektronik (Google Auth)', rightColX, nameY + 4.2, { align: 'center' });
        doc.setTextColor(0, 0, 0);
      } else {
        // FORMAT 3 PENANDATANGAN (Pemohon Mahasiswa -> Kolom Tengah: Mengetahui Dosen Pembimbing / PJ)
        const colW = contentWidth / 3;
        const col1X = marginX + colW * 0.5;
        const col2X = marginX + colW * 1.5;
        const col3X = marginX + colW * 2.5;
        const stampBoxWidth = colW - 2.5;

        const supervisorDisplay = String(rental.supervisor_signed_by || dosenPembimbing || '').trim();
        const supervisorUser = findUser(null, supervisorDisplay);
        const supervisorEmail = String(rental.supervisor_email || supervisorUser.email || 'fp@unsil.ac.id').trim();
        const isSupervisorSigned = Boolean(rental.supervisor_signed_at);

        doc.setFont('times', 'normal');
        doc.setFontSize(10);
        doc.text('Menyetujui,', col1X, y, { align: 'center' });
        doc.text('Kepala Laboratorium Produksi', col1X, y + 5, { align: 'center' });

        doc.text('Mengetahui,', col2X, y, { align: 'center' });
        doc.text('Dosen Pembimbing / PJ', col2X, y + 5, { align: 'center' });

        doc.text(`Tasikmalaya, ${tanggalCetak}`, col3X, y, { align: 'center' });
        doc.text('Pemohon', col3X, y + 5, { align: 'center' });

        drawGoogleESignStamp({
          centerX: col1X,
          topY: stampTopY,
          boxWidth: stampBoxWidth,
          roleLabel: 'Kepala Laboratorium Produksi',
          signerName: kalabDisplay || 'Kepala Laboratorium Produksi',
          signerEmail: kalabEmail,
          signedAt: rental.approved_at || rental.updated_at,
          isSigned: isApproved,
        });

        drawGoogleESignStamp({
          centerX: col2X,
          topY: stampTopY,
          boxWidth: stampBoxWidth,
          roleLabel: 'Dosen Pembimbing / PJ',
          signerName: supervisorDisplay && supervisorDisplay !== '-' ? supervisorDisplay : 'Dosen Pembimbing / PJ',
          signerEmail: supervisorEmail,
          signedAt: rental.supervisor_signed_at,
          isSigned: isSupervisorSigned,
        });

        drawGoogleESignStamp({
          centerX: col3X,
          topY: stampTopY,
          boxWidth: stampBoxWidth,
          roleLabel: 'Pemohon',
          signerName: pemohonDisplay || 'Pemohon',
          signerEmail: emailPemohon !== '-' ? emailPemohon : 'fp@unsil.ac.id',
          signedAt: rental.created_at || tglSource,
          isSigned: true,
        });

        doc.setFont('times', 'bold');
        doc.setFontSize(9.5);
        doc.text(kalabDisplay || dotsLine, col1X, nameY, { align: 'center' });
        doc.text(supervisorDisplay && supervisorDisplay !== '-' ? supervisorDisplay : dotsLine, col2X, nameY, { align: 'center' });
        doc.text(pemohonDisplay || dotsLine, col3X, nameY, { align: 'center' });

        doc.setFont('times', 'italic');
        doc.setFontSize(8.2);
        doc.setTextColor(60, 60, 60);
        doc.text(isApproved ? 'Ditandatangani Elektronik (Google Auth)' : 'Menunggu Persetujuan', col1X, nameY + 4.2, { align: 'center' });
        doc.text(isSupervisorSigned ? 'Ditandatangani Elektronik (Google Auth)' : 'Menunggu TTD Dosen / PJ', col2X, nameY + 4.2, { align: 'center' });
        doc.text('Diverifikasi Elektronik (Google Auth)', col3X, nameY + 4.2, { align: 'center' });
        doc.setTextColor(0, 0, 0);
      }

      this.drawLaboranParafFooter({
        doc,
        marginX,
        docId: rental.rental_id || 'SILARAS',
        verifierName: rental.verified_by || 'Laboran Lahan',
        verifiedAt: rental.verified_at || rental.approved_at || rental.updated_at,
        isVerified: Boolean(
          rental.verified_by ||
          rental.verified_at ||
          ['verified_laboran', 'approved', 'approved_kalab', 'active', 'completed'].includes(String(rental.status || ''))
        ),
        buildQrDataUrl,
        computeDocDigest,
      });

      const pdfBlob = doc.output('blob');
      const pdfBytes = new Uint8Array(doc.output('arraybuffer'));
      let binary = '';
      for (let i = 0; i < pdfBytes.length; i++) binary += String.fromCharCode(pdfBytes[i]);
      const base64DataUrl = 'data:application/pdf;base64,' + btoa(binary);
      const fileName = `Formulir_Penggunaan_Lahan_${rental.rental_id || 'SILARAS'}.pdf`;
      return { pdfBlob, base64DataUrl, fileName };
    },

    async generateLandRentalDoc(rental) {
      if (!rental) return null;
      if (rental.rental_doc_url && /^https?:\/\//i.test(rental.rental_doc_url) && !rental._skipDownload) {
        const rawUrl = String(rental.rental_doc_url);
        const idMatch = rawUrl.match(/\/d\/([a-zA-Z0-9_-]+)/) || rawUrl.match(/[?&]id=([a-zA-Z0-9_-]+)/);
        const downloadUrl = idMatch?.[1] ? `https://drive.google.com/uc?export=download&id=${idMatch[1]}` : rawUrl;
        const a = document.createElement('a');
        a.href = downloadUrl;
        a.target = '_blank';
        a.rel = 'noopener';
        a.download = `Formulir_Penggunaan_Lahan_${rental.rental_id || 'SILARAS'}.pdf`;
        document.body.appendChild(a);
        a.click();
        setTimeout(() => a.remove(), 1500);
        this.showToast('Mengunduh Formulir Penggunaan Lahan (.pdf) dari Google Drive...');
        return;
      }

      const payload = await this.buildLandRentalDocPayload(rental);
      if (!payload) return null;
      const signedDataUrl = await this.signGeneratedPdfDataUrl(
        payload.base64DataUrl,
        `Bukti Penyewaan Lahan #${rental.rental_id || ''}`
      );
      if (rental._skipDownload) {
        return { base64DataUrl: signedDataUrl, fileName: payload.fileName };
      }

      const signedBlob = await (await fetch(signedDataUrl)).blob();
      const url = URL.createObjectURL(signedBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = payload.fileName;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 1500);
      this.showToast('Dokumen Bukti Penyewaan Lahan (.pdf) berhasil diunduh.');
      return { base64DataUrl: signedDataUrl, fileName: payload.fileName };
    },

    async buildMaterialUsageDocPayload(usage) {
      if (!usage) return null;
      const jsPDF = window.jspdf?.jsPDF;
      if (!jsPDF) {
        throw new Error('Pustaka jsPDF belum dimuat. Muat ulang halaman dan coba lagi.');
      }

      const logoSrc = await this.getUnsilLogoDataUrl();
      const months = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
      const formatDateIndo = (ymd) => {
        const raw = String(ymd || '').slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw || '-';
        const [y, m, d] = raw.split('-');
        return `${Number(d)} ${months[Number(m) - 1] || m} ${y}`;
      };

      const today = new Date();
      const tanggalCetak = `${today.getDate()} ${months[today.getMonth()]} ${today.getFullYear()}`;
      const prof = usage.requester_profile || {};
      const fallbackUser = (this.adminData?.users || []).find(
        (u) => u.user_id === usage.user_id || (u.full_name && u.full_name === usage.requester_name)
      ) || {};

      const namaPemohon = prof.full_name || fallbackUser.full_name || usage.requester_name || '-';
      const unitProdi = prof.unit_prodi || fallbackUser.unit_prodi || usage.unit_prodi || '-';
      const emailPemohon = prof.email || fallbackUser.email || '-';
      const phonePemohon = prof.phone || fallbackUser.phone || '-';
      const namaLab = usage.lab_name || usage.lab_id || 'Laboratorium Fakultas Pertanian';
      const kategoriBahan = String(usage.category || 'Bahan & Bahan Kimia');

      const allLabs = [
        ...(this.dashData?.laboratories || []),
        ...(this.adminData?.labs || []),
        ...(this.publicData?.labs || []),
      ];
      const labInfo = allLabs.find((lb) => lb.lab_id === usage.lab_id || lb.lab_name === namaLab) || {};
      const jabatanPenyetuju = labInfo.approver_role || 'Kepala Laboratorium';
      const labelJabatanTtd = jabatanPenyetuju === 'Wakil Dekan Bidang Akademik'
        ? 'Wakil Dekan Bidang Akademik'
        : `Kepala ${namaLab}`;
      const namaPejabatPenyetuju = labInfo.pic_name || '....................................................';
      const namaLaboran = (labInfo.laboran_name && String(labInfo.laboran_name).trim())
        ? String(labInfo.laboran_name).trim()
        : '........................................';

      const itemsList = Array.isArray(usage.items) ? usage.items : [];
      const statusDisplay = (!usage.status || ['pending_verification', 'verified_laboran'].includes(usage.status))
        ? 'approved'
        : usage.status;

      const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();
      const marginX = 18;
      const contentWidth = pageWidth - marginX * 2;
      let y = 14;

      // 1. KOP SURAT + LOGO UNSIL 3 x 3 cm
      if (logoSrc && logoSrc.startsWith('data:image')) {
        doc.addImage(logoSrc, 'PNG', marginX, y, 30, 30);
      }

      const textCenterX = marginX + 32 + (contentWidth - 32) / 2;
      doc.setTextColor(0, 0, 0);
      doc.setFont('times', 'bold');
      doc.setFontSize(11.5);
      doc.text('KEMENTERIAN PENDIDIKAN TINGGI,', textCenterX, y + 4.5, { align: 'center' });
      doc.text('SAINS, DAN TEKNOLOGI', textCenterX, y + 9.2, { align: 'center' });
      doc.setFontSize(13.5);
      doc.text('UNIVERSITAS SILIWANGI', textCenterX, y + 14.5, { align: 'center' });
      doc.setFontSize(12.5);
      doc.text('FAKULTAS PERTANIAN', textCenterX, y + 19.5, { align: 'center' });

      doc.setFont('times', 'normal');
      doc.setFontSize(8.5);
      doc.text('Kampus 2, Jalan Tamansari, Kelurahan Mugarsari, Kecamatan Tamansari', textCenterX, y + 23.8, { align: 'center' });
      doc.text('Kota Tasikmalaya, Kode Pos 46191', textCenterX, y + 27.3, { align: 'center' });
      doc.text('Telepon (0265) 330634, 333092 Faksimil (0265) 325812', textCenterX, y + 30.8, { align: 'center' });
      doc.text('Laman: http://unsil.ac.id/fakultas/fakultas-pertanian/ Pos-el: fp@unsil.ac.id', textCenterX, y + 34.3, { align: 'center' });

      y += 37;
      doc.setLineWidth(0.7);
      doc.line(marginX, y, pageWidth - marginX, y);
      doc.setLineWidth(0.25);
      doc.line(marginX, y + 1.1, pageWidth - marginX, y + 1.1);

      // 2. JUDUL & NOMOR TRANSAKSI
      y += 8.5;
      doc.setFont('times', 'bold');
      doc.setFontSize(12.5);
      const titleText = 'FORMULIR PENGGUNAAN BAHAN & BAHAN KIMIA LABORATORIUM';
      doc.text(titleText, pageWidth / 2, y, { align: 'center' });
      const titleW = doc.getTextWidth(titleText);
      doc.setLineWidth(0.35);
      doc.line((pageWidth - titleW) / 2, y + 1, (pageWidth + titleW) / 2, y + 1);

      y += 5.5;
      doc.setFont('times', 'normal');
      doc.setFontSize(11);
      const nomorPrefix = 'Nomor Transaksi: ';
      const nomorVal = String(usage.usage_id || '-');
      const totalNomorW = doc.getTextWidth(nomorPrefix) + doc.setFont('times', 'bold').getTextWidth(nomorVal);
      const nomorStartX = (pageWidth - totalNomorW) / 2;
      doc.setFont('times', 'normal');
      doc.text(nomorPrefix, nomorStartX, y);
      doc.setFont('times', 'bold');
      doc.text(nomorVal, nomorStartX + doc.getTextWidth(nomorPrefix), y);

      // 3. IDENTITAS PEMOHON (Tanpa NIM/NIP)
      y += 8;
      doc.setFont('times', 'normal');
      doc.setFontSize(11);
      doc.text('Yang bertanda tangan di bawah ini:', marginX, y);
      y += 5.5;

      const infoRows = [
        ['Nama Pemohon', namaPemohon, true],
        ['Unit / Program Studi', unitProdi, false],
        ['Email / No. HP', `${emailPemohon} / ${phonePemohon}`, false],
        ['Laboratorium / Gudang', namaLab, true],
        ['Kategori & Kegiatan', `${kategoriBahan} — ${usage.activity_type || '-'}`, false],
        ['Dosen Pembimbing', usage.supervisor_name || '-', false],
        ['Tanggal Penggunaan', formatDateIndo(usage.usage_date), false],
        ['Tujuan Penggunaan', usage.purpose || '-', false],
      ];

      for (const [label, val, isBold] of infoRows) {
        doc.setFont('times', 'normal');
        doc.text(label, marginX + 1, y);
        doc.text(':', marginX + 48, y);
        doc.setFont('times', isBold ? 'bold' : 'normal');
        const wrappedVal = doc.splitTextToSize(String(val), contentWidth - 52);
        doc.text(wrappedVal, marginX + 51, y);
        y += Math.max(5.5, wrappedVal.length * 5);
      }

      // 4. TABEL RINCIAN BAHAN & BAHAN KIMIA
      y += 2;
      doc.setFont('times', 'normal');
      doc.text('Mengajukan permohonan penggunaan bahan / bahan kimia dengan rincian sebagai berikut:', marginX, y);
      y += 3;

      const tableBody = itemsList.length > 0
        ? itemsList.map((it, idx) => [
            String(idx + 1),
            String(it.item_id || '-'),
            String(it.item_name || '-'),
            String(it.batch_lot || '-'),
            `${Number(it.qty_dispensed ?? it.qty_requested ?? 0)} ${it.unit || 'Unit'}`,
          ])
        : [['-', '-', 'Tidak ada rincian bahan.', '-', '-']];

      doc.autoTable({
        startY: y,
        margin: { left: marginX, right: marginX, top: 15, bottom: 15 },
        head: [['No', 'Kode Item', 'Nama Bahan / Bahan Kimia', 'Batch / Lot', 'Jumlah']],
        body: tableBody,
        theme: 'grid',
        styles: {
          font: 'times',
          fontSize: 10.5,
          textColor: [0, 0, 0],
          lineColor: [0, 0, 0],
          lineWidth: 0.25,
          cellPadding: 2.2,
          valign: 'middle',
        },
        headStyles: {
          fillColor: [240, 240, 240],
          textColor: [0, 0, 0],
          fontStyle: 'bold',
          halign: 'center',
        },
        columnStyles: {
          0: { halign: 'center', cellWidth: 11 },
          1: { halign: 'center', cellWidth: 26 },
          3: { halign: 'center', cellWidth: 28 },
          4: { halign: 'center', cellWidth: 26 },
        },
      });

      y = doc.lastAutoTable.finalY + 5;

      // 5. KOTAK PERNYATAAN PENANGANAN BAHAN & K3 KIMIA
      const rulesBoxH = 22;
      if (y + rulesBoxH + 54 > pageHeight - 14) {
        doc.addPage();
        y = 18;
      }

      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(0, 0, 0);
      doc.setLineWidth(0.3);
      doc.rect(marginX, y, contentWidth, rulesBoxH, 'FD');

      const isPracticumUsageHeader =
        String(usage.activity_type || '').trim().toLowerCase() === 'praktikum' ||
        Boolean(usage.linked_booking_id) ||
        String(usage.purpose || '').includes('[Paket Praktikum');

      doc.setFont('times', 'bold');
      doc.setFontSize(9.5);
      doc.text('Status Permohonan:', marginX + 3, y + 5);
      doc.setFont('times', 'normal');
      const statusHeaderLabel = isPracticumUsageHeader
        ? 'DIGUNAKAN UNTUK KEGIATAN PRAKTIKUM'
        : `DISETUJUI ${jabatanPenyetuju.toUpperCase()} (${statusDisplay})`;
      doc.text(statusHeaderLabel, marginX + 34, y + 5);

      const tataTertib = 'Pemohon wajib menggunakan Alat Pelindung Diri (APD) standar, membaca Lembar Data Keselamatan Bahan (MSDS/SDS) sebelum bekerja, menggunakan bahan sesuai takaran yang disetujui, serta menangani sisa bahan/limbah kimia sesuai prosedur K3 laboratorium.';
      const wrappedRules = doc.splitTextToSize(tataTertib, contentWidth - 6);
      doc.text(wrappedRules, marginX + 3, y + 10);

      y += rulesBoxH + 7;

      // 6. BLOK TANDA TANGAN ELEKTRONIK + QR CODE HD
      const buildQrDataUrl = (textPayload) => {
        try {
          if (typeof window.qrcode !== 'function') return null;
          const qr = window.qrcode(0, 'M');
          qr.addData(String(textPayload));
          qr.make();
          return qr.createDataURL(14, 2);
        } catch (_) {
          return null;
        }
      };

      const computeDocDigest = (rawInput) => {
        let h1 = 0xdeadbeef ^ rawInput.length;
        let h2 = 0x41c6ce57 ^ rawInput.length;
        for (let i = 0; i < rawInput.length; i++) {
          const ch = rawInput.charCodeAt(i);
          h1 = Math.imul(h1 ^ ch, 2654435761);
          h2 = Math.imul(h2 ^ ch, 1597334677);
        }
        h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
        h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
        return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).toUpperCase().padStart(14, '0');
      };

      const formatSignTimestamp = (isoStr) => {
        if (!isoStr) return '-';
        const d = new Date(isoStr);
        if (Number.isNaN(d.getTime())) return String(isoStr).slice(0, 16);
        const dd = String(d.getDate()).padStart(2, '0');
        const mm = String(d.getMonth() + 1).padStart(2, '0');
        const yyyy = d.getFullYear();
        const hh = String(d.getHours()).padStart(2, '0');
        const min = String(d.getMinutes()).padStart(2, '0');
        return `${dd}/${mm}/${yyyy}, ${hh}.${min}`;
      };

      const drawGoogleESignStamp = ({ centerX, topY, boxWidth, roleLabel, signerName, signerEmail, signedAt, isSigned }) => {
        const stampW = boxWidth;
        const stampH = 19.5;
        const boxX = centerX - stampW / 2;
        const boxY = topY;

        if (!isSigned) {
          doc.setDrawColor(160, 160, 160);
          doc.setLineDashPattern([1.2, 1.2], 0);
          doc.roundedRect(boxX, boxY, stampW, stampH, 1.5, 1.5, 'S');
          doc.setLineDashPattern([], 0);
          doc.setFont('times', 'italic');
          doc.setFontSize(8.5);
          doc.setTextColor(120, 120, 120);
          doc.text('Menunggu Tanda Tangan', centerX, boxY + 9, { align: 'center' });
          doc.text('Elektronik Terverifikasi', centerX, boxY + 13, { align: 'center' });
          doc.setTextColor(0, 0, 0);
          return;
        }

        const docId = String(usage.usage_id || 'SILARAS').trim().toUpperCase();
        const normPayload = `${docId}|${String(roleLabel).trim().toLowerCase()}|${String(signerName).trim().toLowerCase()}|${String(signerEmail).trim().toLowerCase()}`;
        const sigHash = computeDocDigest(normPayload).slice(0, 10);

        const basePublicUrl = `${window.location.origin}${window.location.pathname}`;
        const verifyUrl = new URL(basePublicUrl);
        verifyUrl.searchParams.set('verify_doc', docId);
        verifyUrl.searchParams.set('sig', sigHash);
        const qrImg = buildQrDataUrl(verifyUrl.toString());

        doc.setFillColor(246, 252, 248);
        doc.setDrawColor(22, 101, 52);
        doc.setLineWidth(0.35);
        doc.roundedRect(boxX, boxY, stampW, stampH, 1.5, 1.5, 'FD');

        const qrSize = 16.5;
        if (qrImg) {
          doc.addImage(qrImg, 'PNG', boxX + 1.5, boxY + 1.5, qrSize, qrSize);
        }

        const textX = boxX + qrSize + 2.8;
        const maxTextW = stampW - qrSize - 4.2;

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.6);
        doc.setTextColor(22, 101, 52);
        doc.text('E-SIGNED VIA GOOGLE', textX, boxY + 4.3);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(5.7);
        doc.setTextColor(30, 41, 59);
        const emailLines = doc.splitTextToSize(String(signerEmail || '-'), maxTextW);
        doc.text(emailLines.slice(0, 2), textX, boxY + 7.7);

        doc.setFontSize(5.4);
        doc.setTextColor(71, 85, 105);
        doc.text(`Wkt: ${formatSignTimestamp(signedAt)}`, textX, boxY + 14.3);

        doc.setFont('courier', 'bold');
        doc.setFontSize(5.6);
        doc.setTextColor(15, 23, 42);
        doc.text(`ID:${sigHash}`, textX, boxY + 17.6);
        doc.setTextColor(0, 0, 0);
      };

      const approverName = usage.approved_by || namaPejabatPenyetuju;
      const approverUser = (this.adminData?.users || []).find((u) => u.full_name === approverName) || {};
      const approverEmail = approverUser.email || 'kalab.fp@unsil.ac.id';
      const isKalabSigned = ['approved', 'approved_kalab', 'dispensed', 'completed'].includes(statusDisplay);

      const verifierName = usage.verified_by || namaLaboran;
      const verifierUser = (this.adminData?.users || []).find((u) => u.full_name === verifierName) || {};
      const verifierEmail = verifierUser.email || 'laboran.fp@unsil.ac.id';
      const isLaboranSigned = Boolean(usage.verified_by || usage.verified_at || isKalabSigned);

      const isPracticumUsage =
        String(usage.activity_type || '').trim().toLowerCase() === 'praktikum' ||
        Boolean(usage.linked_booking_id) ||
        String(usage.purpose || '').includes('[Paket Praktikum');

      if (isPracticumUsage) {
        // Format 2 Penandatangan Khusus Praktikum (Petugas Serah Terima Laboran/Ka. Lab & Pemohon Bahan)
        const leftColX = marginX + contentWidth * 0.25;
        const rightColX = marginX + contentWidth * 0.75;
        const stampBoxWidth = 56;

        doc.setFont('times', 'normal');
        doc.setFontSize(10.5);
        doc.text('Mengetahui / Serah Terima,', leftColX, y, { align: 'center' });
        doc.text(`Tasikmalaya, ${tanggalCetak}`, rightColX, y, { align: 'center' });

        y += 4.8;
        doc.text('Laboran / Kepala Lab', leftColX, y, { align: 'center' });
        doc.text('Pemohon Bahan', rightColX, y, { align: 'center' });

        const stampTopY = y + 4.8 + 2.5;
        const stampAreaHeight = 20.5;

        const officerName = String(
          usage.dispensed_by || usage.approved_by || usage.verified_by || namaLaboran || approverName || '-'
        ).trim();
        const officerUser = (this.adminData?.users || []).find((u) => u.full_name === officerName) || {};
        const officerEmail = officerUser.email || verifierEmail || approverEmail || 'laboran.fp@unsil.ac.id';
        const isOfficerSigned = Boolean(isLaboranSigned || isKalabSigned);

        drawGoogleESignStamp({
          centerX: leftColX,
          topY: stampTopY,
          boxWidth: stampBoxWidth,
          roleLabel: 'Petugas Serah Terima',
          signerName: officerName,
          signerEmail: officerEmail,
          signedAt: usage.dispensed_at || usage.approved_at || usage.verified_at || usage.created_at,
          isSigned: isOfficerSigned,
        });

        drawGoogleESignStamp({
          centerX: rightColX,
          topY: stampTopY,
          boxWidth: stampBoxWidth,
          roleLabel: 'Pemohon Bahan',
          signerName: namaPemohon,
          signerEmail: emailPemohon,
          signedAt: usage.created_at,
          isSigned: Boolean(namaPemohon && namaPemohon !== '-'),
        });

        const nameY = stampTopY + stampAreaHeight + 3.2;
        doc.setFont('times', 'bold');
        doc.setFontSize(10);
        doc.text(`( ${officerName} )`, leftColX, nameY, { align: 'center' });
        doc.text(`( ${namaPemohon} )`, rightColX, nameY, { align: 'center' });

        doc.setFont('times', 'italic');
        doc.setFontSize(8.5);
        doc.text(
          isOfficerSigned ? 'Diverifikasi Elektronik (Google Auth)' : 'Menunggu Verifikasi Petugas',
          leftColX,
          nameY + 4.2,
          { align: 'center' }
        );
        doc.text('Diverifikasi Elektronik (Google Auth)', rightColX, nameY + 4.2, { align: 'center' });
      } else {
        // FORMAT 2 PENANDATANGAN (Kepala Laboratorium & Pemohon Bahan; Paraf Laboran di QR kiri bawah)
        const leftColX = marginX + contentWidth * 0.25;
        const rightColX = marginX + contentWidth * 0.75;
        const stampBoxWidth = contentWidth * 0.42;

        doc.setFont('times', 'normal');
        doc.setFontSize(10.5);
        doc.text('Menyetujui,', leftColX, y, { align: 'center' });
        doc.text(`Tasikmalaya, ${tanggalCetak}`, rightColX, y, { align: 'center' });

        y += 4.8;
        const jabatanLines = doc.splitTextToSize(labelJabatanTtd, stampBoxWidth);
        doc.text(jabatanLines, leftColX, y, { align: 'center' });
        doc.text('Pemohon Bahan', rightColX, y, { align: 'center' });

        const headerHeight = Math.max(1, jabatanLines.length) * 4.8;
        const stampTopY = y + headerHeight + 2.5;
        const stampAreaHeight = 20.5;

        drawGoogleESignStamp({
          centerX: leftColX,
          topY: stampTopY,
          boxWidth: stampBoxWidth,
          roleLabel: jabatanPenyetuju,
          signerName: approverName,
          signerEmail: approverEmail,
          signedAt: usage.approved_at || usage.updated_at || usage.created_at,
          isSigned: isKalabSigned,
        });

        drawGoogleESignStamp({
          centerX: rightColX,
          topY: stampTopY,
          boxWidth: stampBoxWidth,
          roleLabel: 'Pemohon Bahan',
          signerName: namaPemohon,
          signerEmail: emailPemohon,
          signedAt: usage.created_at,
          isSigned: Boolean(namaPemohon && namaPemohon !== '-'),
        });

        const nameY = stampTopY + stampAreaHeight + 3.2;
        doc.setFont('times', 'bold');
        doc.setFontSize(10);
        doc.text(`( ${approverName} )`, leftColX, nameY, { align: 'center' });
        doc.text(`( ${namaPemohon} )`, rightColX, nameY, { align: 'center' });

        doc.setFont('times', 'italic');
        doc.setFontSize(8.5);
        doc.text(isKalabSigned ? 'Ditandatangani Elektronik (Google Auth)' : 'Menunggu Persetujuan', leftColX, nameY + 4.2, { align: 'center' });
        doc.text('Diverifikasi Elektronik (Google Auth)', rightColX, nameY + 4.2, { align: 'center' });
      }

      this.drawLaboranParafFooter({
        doc,
        marginX,
        docId: usage.usage_id || 'SILARAS',
        verifierName: verifierName,
        verifiedAt: usage.verified_at || usage.approved_at || usage.created_at,
        isVerified: isLaboranSigned,
        buildQrDataUrl,
        computeDocDigest,
      });

      const pdfBlob = doc.output('blob');
      const pdfBytes = new Uint8Array(doc.output('arraybuffer'));
      let binary = '';
      for (let i = 0; i < pdfBytes.length; i++) {
        binary += String.fromCharCode(pdfBytes[i]);
      }
      const base64DataUrl = 'data:application/pdf;base64,' + btoa(binary);
      const fileName = `Formulir_Penggunaan_Bahan_${usage.usage_id || 'SILARAS'}.pdf`;
      return { pdfBlob, base64DataUrl, fileName };
    },

    async generateMaterialUsageDoc(usage) {
      if (!usage) return;
      const now = Date.now();
      const lockKey = String(usage.usage_id || 'SILARAS_USG');
      if (this._lastUsageDocKey === lockKey && now - (this._lastUsageDocTime || 0) < 1200) {
        return;
      }
      this._lastUsageDocKey = lockKey;
      this._lastUsageDocTime = now;

      if (usage.usage_doc_url && /^https?:\/\//i.test(usage.usage_doc_url)) {
        const rawUrl = String(usage.usage_doc_url);
        const idMatch = rawUrl.match(/\/d\/([a-zA-Z0-9_-]+)/) || rawUrl.match(/[?&]id=([a-zA-Z0-9_-]+)/);
        const downloadUrl = idMatch && idMatch[1]
          ? `https://drive.google.com/uc?export=download&id=${idMatch[1]}`
          : rawUrl;

        const a = document.createElement('a');
        a.href = downloadUrl;
        a.target = '_blank';
        a.rel = 'noopener';
        a.download = `Formulir_Penggunaan_Bahan_${usage.usage_id || 'SILARAS'}.pdf`;
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        setTimeout(() => {
          if (a.parentNode) document.body.removeChild(a);
        }, 1500);

        this.showToast('Mengunduh Dokumen Penggunaan Bahan (.pdf) dari Google Drive...');
        return;
      }

      try {
        const payload = await this.buildMaterialUsageDocPayload(usage);
        if (!payload) return null;

        const signedDataUrl = await this.signGeneratedPdfDataUrl(
          payload.base64DataUrl,
          `Formulir Penggunaan Bahan & Bahan Kimia #${usage.usage_id || ''}`,
        );

        if (usage._skipDownload) {
          return { base64DataUrl: signedDataUrl, fileName: payload.fileName };
        }

        if (usage.status === 'completed' && !usage.usage_doc_url && this.session?.token && typeof this.runGas === 'function') {
          try {
            const upRes = await this.runGas(
              'apiAttachUsageDocument',
              this.session.token,
              usage.usage_id,
              signedDataUrl,
              payload.fileName
            );
            if (upRes?.success && typeof this.loadWorkspaceBundle === 'function') {
              await this.loadWorkspaceBundle(true);
            }
          } catch (upErr) {
            console.warn('Auto-upload PDF Penggunaan Bahan saat unduh gagal:', upErr);
          }
        }

        const signedBlob = await (await fetch(signedDataUrl)).blob();
        const url = URL.createObjectURL(signedBlob);
        const a = document.createElement('a');
        a.href = url;
        a.download = payload.fileName;
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        setTimeout(() => {
          if (a.parentNode) document.body.removeChild(a);
          URL.revokeObjectURL(url);
        }, 1500);

        this.showToast('Dokumen Penggunaan Bahan (.pdf) berhasil diunduh.');
        return { base64DataUrl: signedDataUrl, fileName: payload.fileName };
      } catch (err) {
        console.error('Gagal membuat PDF Penggunaan Bahan:', err);
        this.showToast(err?.message || 'Gagal membuat dokumen PDF Penggunaan Bahan.', 'error');
        return null;
      }

      this.showToast('Dokumen Formulir Penggunaan Bahan & Bahan Kimia (.pdf) bertanda tangan digital berhasil diunduh.');
      return { base64DataUrl: signedDataUrl, fileName: payload.fileName };
    },

    generateAssetDisposalBA(item) {
      if (!item) return;
      const today = new Date();
      const months = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
      const tanggalStr = `${today.getDate()} ${months[today.getMonth()]} ${today.getFullYear()}`;
      const qty = Number(item.qty_total || item.qty_available || 1);
      const unit = item.unit || 'Unit';
      const namaLab = item.location_name || 'Laboratorium Fakultas Pertanian';
      const petugas = this.session?.full_name || 'Laboran / Pengelola Laboratorium';

      const htmlDoc = `
        <html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
        <head><meta charset='utf-8'><title>Berita Acara Pemeriksaan & Usulan Penghapusan Aset</title>
        <style>
          body { font-family: 'Times New Roman', serif; font-size: 12pt; line-height: 1.5; margin: 2cm; }
          .kop { text-align: center; border-bottom: 3px double #000; padding-bottom: 10px; margin-bottom: 20px; }
          .kop h2, .kop h3, .kop p { margin: 2px 0; }
          .title { text-align: center; font-weight: bold; text-decoration: underline; margin: 18px 0 4px 0; font-size: 13pt; }
          .nomor { text-align: center; margin-bottom: 20px; }
          table.data { width: 100%; border-collapse: collapse; margin: 16px 0; }
          table.data th, table.data td { border: 1px solid #000; padding: 8px; text-align: left; font-size: 11pt; }
          table.data th { background-color: #f0f0f0; }
          table.ttd { width: 100%; margin-top: 40px; text-align: center; }
          table.ttd td { width: 50%; vertical-align: top; }
        </style>
        </head>
        <body>
          <div class="kop">
            <h3>KEMENTERIAN PENDIDIKAN TINGGI, SAINS, DAN TEKNOLOGI</h3>
            <h2>UNIVERSITAS SILIWANGI</h2>
            <h3>FAKULTAS PERTANIAN</h3>
            <p style="font-size:10pt;">Jalan Siliwangi No. 24 Kotak Pos 164 Tasikmalaya 46115</p>
          </div>

          <div class="title">BERITA ACARA PEMERIKSAAN KONDISI & USULAN PENGHAPUSAN ASET LABORATORIUM</div>
          <div class="nomor">Nomor: ....../UN58.04/LL/BA/${today.getFullYear()}</div>

          <p>Pada hari ini, tanggal <b>${tanggalStr}</b>, bertempat di <b>${namaLab}</b> Fakultas Pertanian Universitas Siliwangi, telah dilakukan pemeriksaan fisik dan kelayakan operasional terhadap barang inventaris laboratorium dengan rincian sebagai berikut:</p>

          <table class="data">
            <thead>
              <tr>
                <th>No</th>
                <th>Kode Barang</th>
                <th>Nama Peralatan & Spesifikasi</th>
                <th>Tahun / BMN</th>
                <th>Jumlah</th>
                <th>Status Kondisi</th>
                <th>Keterangan Kerusakan</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td style="text-align:center;">1</td>
                <td>${item.item_id || '-'}</td>
                <td><b>${item.item_name || '-'}</b><br/>${item.maker_type_spec || '-'}</td>
                <td>${item.acquisition_year || '-'} / ${item.bmn_category || '-'}</td>
                <td>${qty} ${unit}</td>
                <td><b>${item.condition_status || 'Rusak Berat'}</b></td>
                <td>${item.damage_notes || 'Mengalami kerusakan teknis dan tidak layak digunakan kembali.'}</td>
              </tr>
            </tbody>
          </table>

          <p>Berdasarkan hasil pemeriksaan teknis di lapangan, peralatan tersebut dinyatakan dalam kondisi <b>${item.condition_status || 'Rusak Berat'}</b> sehingga tidak dapat menunjang kegiatan praktikum maupun penelitian secara optimal, dan diusulkan untuk dilakukan tindak lanjut perbaikan menyeluruh atau proses penghapusan Barang Milik Negara (BMN) sesuai ketentuan yang berlaku.</p>

          <p>Demikian Berita Acara ini dibuat dengan sebenar-benarnya untuk dapat dipergunakan sebagaimana mestinya.</p>

          <table class="ttd">
            <tr>
              <td>
                Mengetahui,<br/>Kepala ${namaLab}
                <br/><br/><br/><br/><br/>
                ( .................................................... )<br/>
                NIP. ............................................
              </td>
              <td>
                Tasikmalaya, ${tanggalStr}<br/>Petugas Pemeriksa / Laboran
                <br/><br/><br/><br/><br/>
                <b>( ${petugas} )</b><br/>
                NIP/NIK. ....................................
              </td>
            </tr>
          </table>
        </body>
        </html>
      `;

      const blob = new Blob(['\ufeff', htmlDoc], { type: 'application/msword' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `BA_Penghapusan_Aset_${item.item_id || 'SILARAS'}_${today.toISOString().slice(0,10)}.doc`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    },

    async exportWarehouseStockOpnamePdf() {
      try {
        const jsPDF = window.jspdf?.jsPDF;
        if (!jsPDF) {
          throw new Error('Pustaka jsPDF belum dimuat. Muat ulang halaman dan coba lagi.');
        }

        const opt = this.whStockOpnameModal || {};
        const isMonthly = opt.period_type !== 'YEARLY';
        const monthNames = {
          '01': 'Januari', '02': 'Februari', '03': 'Maret', '04': 'April',
          '05': 'Mei', '06': 'Juni', '07': 'Juli', '08': 'Agustus',
          '09': 'September', '10': 'Oktober', '11': 'November', '12': 'Desember'
        };
        const targetYear = String(opt.year || new Date().getFullYear());
        const targetMonth = isMonthly ? String(opt.month || '01').padStart(2, '0') : 'ALL';

        const rows = this.buildWarehouseStockOpnameRows({
          category: opt.category || 'ALL',
          month: targetMonth,
          year: targetYear,
          search: ''
        });

        if (rows.length === 0) {
          this.showToast('Tidak ada data stok gudang pada periode yang dipilih untuk diekspor.', 'error');
          return;
        }

        const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
        const pageWidth = doc.internal.pageSize.getWidth();
        const pageHeight = doc.internal.pageSize.getHeight();
        const marginX = 14;
        const contentWidth = pageWidth - marginX * 2;
        let y = 12;

        // 1. Kop Surat Resmi Universitas Siliwangi - Fakultas Pertanian (Kampus 2 Mugarsari)
        const logoUrl = await this.getUnsilLogoDataUrl();
        if (logoUrl) {
          try {
            doc.addImage(logoUrl, 'PNG', marginX + 3, y, 30, 30);
          } catch (_) {}
        }

        const textCenterX = marginX + 35 + (contentWidth - 35) / 2;
        doc.setTextColor(0, 0, 0);
        doc.setFont('times', 'normal');
        doc.setFontSize(12);
        doc.text('KEMENTERIAN PENDIDIKAN TINGGI,', textCenterX, y + 4.5, { align: 'center' });
        doc.text('SAINS, DAN TEKNOLOGI', textCenterX, y + 9.5, { align: 'center' });
        doc.setFontSize(13.5);
        doc.text('UNIVERSITAS SILIWANGI', textCenterX, y + 14.8, { align: 'center' });
        doc.setFont('times', 'bold');
        doc.setFontSize(12.5);
        doc.text('FAKULTAS PERTANIAN', textCenterX, y + 19.8, { align: 'center' });

        doc.setFont('times', 'normal');
        doc.setFontSize(8.5);
        doc.text('Kampus 2, Jalan Tamansari, Kelurahan Mugarsari, Kecamatan Tamansari', textCenterX, y + 24.2, { align: 'center' });
        doc.text('Kota Tasikmalaya, Kode Pos 46191', textCenterX, y + 27.7, { align: 'center' });
        doc.text('Telepon (0265) 330634, 333092 Faksimil (0265) 325812', textCenterX, y + 31.2, { align: 'center' });
        doc.text('Laman: http://unsil.ac.id/fakultas/fakultas-pertanian/ Pos-el: fp@unsil.ac.id', textCenterX, y + 34.7, { align: 'center' });

        y += 37.5;
        doc.setLineWidth(0.8);
        doc.line(marginX, y, pageWidth - marginX, y);

        // 2. Judul Laporan Stok Opname (2 Baris) & Periode Laporan
        const periodLabel = isMonthly
          ? `Bulan ${monthNames[targetMonth] || targetMonth} Tahun ${targetYear}`
          : `Tahun ${targetYear}`;

        y += 7.5;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(11.5);
        doc.text('LAPORAN STOK OPNAME PERSEDIAAN', pageWidth / 2, y, { align: 'center' });
        doc.text('GUDANG LABORATORIUM', pageWidth / 2, y + 5, { align: 'center' });

        y += 12.5;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(10);
        doc.text('Periode Laporan', marginX, y);
        doc.text(`: ${periodLabel}`, marginX + 36, y);

        // 3. Tabel Stok Opname 8 Kolom (No, Kategori, Nama Barang, Maker/Type/Spek, Total Stok, Sisa Stok, Cek Fisik, Selisih)
        const tableBody = rows.map((r, idx) => [
          idx + 1,
          r.category || '-',
          r.item_name || '-',
          r.maker_type_spec || '-',
          r.opname_total_display || '0',
          r.opname_sisa_display || '0',
          '', // Kolom Cek Fisik (kotak centang digambar presisi melalui didDrawCell)
          ''  // Kolom Selisih (kosong untuk catatan pemeriksaan fisik)
        ]);

        doc.autoTable({
          startY: y + 3.5,
          margin: { left: marginX, right: marginX },
          head: [['No', 'Kategori', 'Nama Barang', 'Maker/Type/Spek', 'Total Stok', 'Sisa Stok', 'Cek Fisik', 'Selisih']],
          body: tableBody,
          theme: 'grid',
          styles: {
            font: 'helvetica',
            fontSize: 8.5,
            cellPadding: 2.2,
            minCellHeight: 8.2,
            valign: 'middle',
            textColor: [15, 23, 42],
            lineColor: [148, 163, 184],
            lineWidth: 0.2
          },
          headStyles: {
            fillColor: [6, 78, 59],
            textColor: [255, 255, 255],
            fontStyle: 'bold',
            halign: 'center',
            valign: 'middle',
            minCellHeight: 8.5
          },
          columnStyles: {
            0: { halign: 'center', cellWidth: 10 },
            1: { cellWidth: 20 },
            2: { cellWidth: 47 },
            3: { cellWidth: 35 },
            4: { halign: 'center', cellWidth: 17.5 },
            5: { halign: 'center', cellWidth: 17.5 },
            6: { halign: 'center', cellWidth: 17.5 },
            7: { halign: 'center', cellWidth: 17.5 }
          },
          didDrawCell: (data) => {
            if (data.section === 'body' && data.column.index === 6) {
              const boxSize = 3.2;
              const boxX = data.cell.x + (data.cell.width - boxSize) / 2;
              const boxY = data.cell.y + (data.cell.height - boxSize) / 2;
              doc.setDrawColor(51, 65, 85);
              doc.setLineWidth(0.25);
              doc.rect(boxX, boxY, boxSize, boxSize);
            }
          }
        });

        // 4. Blok Tanda Tangan: Mengetahui Kasubag Umum (Kiri) & Petugas Gudang (Kanan)
        let signY = (doc.lastAutoTable?.finalY || 120) + 12;
        if (signY + 46 > pageHeight - 12) {
          doc.addPage();
          signY = 20;
        }

        const now = new Date();
        const printDateStr = `${now.getDate()} ${monthNames[String(now.getMonth() + 1).padStart(2, '0')]} ${now.getFullYear()}`;
        const leftX = marginX + 6;
        const rightX = pageWidth / 2 + 16;

        const kasubagName = String(opt.kasubag_name || '').trim() || '......................................................';
        const kasubagNip = String(opt.kasubag_nip || '').trim() || '............................................';
        const officerName = String(opt.officer_name || '').trim() || '..............................................';
        const officerNip = String(opt.officer_nip || '').trim() || '.......................................';

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9.5);
        doc.setTextColor(0, 0, 0);
        doc.text('Mengetahui,', leftX, signY);
        doc.text('Kepala Sub Bagian Umum', leftX, signY + 5);
        doc.text('Fakultas Pertanian Universitas', leftX, signY + 10);
        doc.text('Siliwangi,', leftX, signY + 15);

        doc.text(`Tasikmalaya, ${printDateStr}`, rightX, signY);
        doc.text('Petugas Gudang,', rightX, signY + 5);

        doc.setFont('helvetica', opt.kasubag_name ? 'bold' : 'normal');
        doc.text(kasubagName, leftX, signY + 38);
        doc.setFont('helvetica', opt.officer_name ? 'bold' : 'normal');
        doc.text(officerName, rightX, signY + 38);

        doc.setFont('helvetica', 'normal');
        doc.text(`NIP. ${kasubagNip}`, leftX, signY + 43);
        doc.text(`NIP. ${officerNip}`, rightX, signY + 43);

        const suffix = isMonthly ? `${targetYear}_${targetMonth}` : `TAHUN_${targetYear}`;
        const fileName = `Stok_Opname_Gudang_Laboratorium_${suffix}.pdf`;
        doc.save(fileName);
        this.whStockOpnameModal.open = false;

        try {
          const pdfDataUrl = doc.output('datauristring');
          const upRes = await this.runGasSilent(
            'apiArchiveWarehousePdfDocument',
            this.session.token,
            'OPNAME',
            pdfDataUrl,
            fileName
          );
          this.showToast(upRes?.message || 'PDF Stok Opname berhasil diunduh & diarsipkan ke Google Drive.');
        } catch (upErr) {
          console.warn('Auto-upload PDF Stok Opname ke Drive gagal:', upErr);
          this.showToast('File PDF Stok Opname berhasil diunduh (arsip Drive tertunda).');
        }
      } catch (e) {
        this.showToast(e.message || 'Gagal mengekspor PDF Stok Opname', 'error');
      }
    },

    async exportWarehouseInLogPdf() {
      try {
        const jsPDF = window.jspdf?.jsPDF;
        if (!jsPDF) {
          throw new Error('Pustaka jsPDF belum dimuat. Muat ulang halaman dan coba lagi.');
        }

        const opt = this.whLogReportModal || {};
        const isMonthly = opt.period_type !== 'YEARLY';
        const monthNames = {
          '01': 'Januari', '02': 'Februari', '03': 'Maret', '04': 'April',
          '05': 'Mei', '06': 'Juni', '07': 'Juli', '08': 'Agustus',
          '09': 'September', '10': 'Oktober', '11': 'November', '12': 'Desember'
        };
        const targetYear = String(opt.year || new Date().getFullYear());
        const targetMonth = isMonthly ? String(opt.month || '01').padStart(2, '0') : 'ALL';

        const rawRows = this.flattenedWarehouseInLogs({
          month: targetMonth,
          year: targetYear,
          category: opt.category || 'ALL',
          search: ''
        });
        if (!rawRows || rawRows.length === 0) {
          this.showToast('Tidak ada data Log Barang Masuk pada periode yang dipilih untuk diekspor.', 'error');
          return;
        }

        const rows = [...rawRows].sort((a, b) =>
          String(a.trx_date || '').localeCompare(String(b.trx_date || '')) ||
          String(a.trx_id || '').localeCompare(String(b.trx_id || ''))
        );

        const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
        const pageWidth = doc.internal.pageSize.getWidth();
        const pageHeight = doc.internal.pageSize.getHeight();
        const marginX = 14;
        const contentWidth = pageWidth - marginX * 2;
        let y = 11;

        // 1. Kop Surat Resmi Universitas Siliwangi - Fakultas Pertanian (Kampus 2 Mugarsari)
        const logoUrl = await this.getUnsilLogoDataUrl();
        if (logoUrl) {
          try {
            doc.addImage(logoUrl, 'PNG', marginX + 24, y, 28, 28);
          } catch (_) {}
        }

        const textCenterX = pageWidth / 2 + 12;
        doc.setTextColor(0, 0, 0);
        doc.setFont('times', 'normal');
        doc.setFontSize(12);
        doc.text('KEMENTERIAN PENDIDIKAN TINGGI, SAINS, DAN TEKNOLOGI', textCenterX, y + 4.5, { align: 'center' });
        doc.setFontSize(13.5);
        doc.text('UNIVERSITAS SILIWANGI', textCenterX, y + 10, { align: 'center' });
        doc.setFont('times', 'bold');
        doc.setFontSize(12.5);
        doc.text('FAKULTAS PERTANIAN', textCenterX, y + 15.2, { align: 'center' });

        doc.setFont('times', 'normal');
        doc.setFontSize(8.5);
        doc.text('Kampus 2, Jalan Tamansari, Kelurahan Mugarsari, Kecamatan Tamansari, Kota Tasikmalaya, Kode Pos 46191', textCenterX, y + 20, { align: 'center' });
        doc.text('Telepon (0265) 330634, 333092 Faksimil (0265) 325812 | Laman: http://unsil.ac.id/fakultas/fakultas-pertanian/ | Pos-el: fp@unsil.ac.id', textCenterX, y + 24, { align: 'center' });

        y += 29;
        doc.setLineWidth(0.8);
        doc.line(marginX, y, pageWidth - marginX, y);

        // 2. Judul & Periode Laporan
        const periodLabel = isMonthly
          ? `Bulan ${monthNames[targetMonth] || targetMonth} Tahun ${targetYear}`
          : `Tahun ${targetYear}`;
        const catLabel = opt.category && opt.category !== 'ALL' ? opt.category : 'Semua Kategori (Alat, Bahan, Bahan Kimia)';

        y += 7;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(11.5);
        doc.text('LAPORAN LOG BARANG MASUK PERSEDIAAN', pageWidth / 2, y, { align: 'center' });
        doc.text('GUDANG LABORATORIUM', pageWidth / 2, y + 5, { align: 'center' });

        y += 11.5;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9.5);
        doc.text('Periode Laporan', marginX, y);
        doc.text(`: ${periodLabel}`, marginX + 34, y);
        doc.text('Kategori Barang', marginX, y + 4.8);
        doc.text(`: ${catLabel}`, marginX + 34, y + 4.8);

        // 3. Tabel Log Barang Masuk
        doc.autoTable({
          startY: y + 8,
          margin: { left: marginX, right: marginX },
          head: [['No', 'ID Transaksi', 'Tanggal', 'Kategori', 'Kode & Nama Barang', 'Spek / Batch / Info', 'Jumlah Masuk', 'Petugas']],
          body: rows.map((r, idx) => [
            idx + 1,
            r.trx_id || '-',
            String(r.trx_date || '').slice(0, 10),
            r.category || '-',
            `${r.item_id} - ${r.item_name}${r.maker_type_spec ? ' (' + r.maker_type_spec + ')' : ''}`,
            r.detail_info || '-',
            `${r.qty} ${r.unit || ''}`.trim(),
            r.created_by || '-',
          ]),
          theme: 'grid',
          styles: {
            font: 'helvetica',
            fontSize: 8,
            cellPadding: 2.2,
            valign: 'middle',
            textColor: [15, 23, 42],
            lineColor: [148, 163, 184],
            lineWidth: 0.2
          },
          headStyles: {
            fillColor: [6, 78, 59],
            textColor: [255, 255, 255],
            fontStyle: 'bold',
            halign: 'center',
            valign: 'middle'
          },
          columnStyles: {
            0: { halign: 'center', cellWidth: 10 },
            1: { cellWidth: 28 },
            2: { halign: 'center', cellWidth: 24 },
            3: { cellWidth: 24 },
            4: { cellWidth: 65 },
            5: { cellWidth: 56 },
            6: { halign: 'center', cellWidth: 26 },
            7: { cellWidth: 36 }
          }
        });

        // 4. Blok Tanda Tangan: Mengetahui Kasubag Umum (Kiri) & Petugas Gudang (Kanan)
        let signY = (doc.lastAutoTable?.finalY || 110) + 10;
        if (signY + 44 > pageHeight - 12) {
          doc.addPage();
          signY = 20;
        }

        const now = new Date();
        const printDateStr = `${now.getDate()} ${monthNames[String(now.getMonth() + 1).padStart(2, '0')]} ${now.getFullYear()}`;
        const leftX = marginX + 12;
        const rightX = pageWidth / 2 + 32;

        const kasubagName = String(opt.kasubag_name || '').trim() || '......................................................';
        const kasubagNip = String(opt.kasubag_nip || '').trim() || '............................................';
        const officerName = String(opt.officer_name || '').trim() || '..............................................';
        const officerNip = String(opt.officer_nip || '').trim() || '.......................................';

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9.5);
        doc.setTextColor(0, 0, 0);
        doc.text('Mengetahui,', leftX, signY);
        doc.text('Kepala Sub Bagian Umum', leftX, signY + 5);
        doc.text('Fakultas Pertanian Universitas Siliwangi,', leftX, signY + 10);

        doc.text(`Tasikmalaya, ${printDateStr}`, rightX, signY);
        doc.text('Petugas Gudang,', rightX, signY + 5);

        doc.setFont('helvetica', opt.kasubag_name ? 'bold' : 'normal');
        doc.text(kasubagName, leftX, signY + 34);
        doc.setFont('helvetica', opt.officer_name ? 'bold' : 'normal');
        doc.text(officerName, rightX, signY + 34);

        doc.setFont('helvetica', 'normal');
        doc.text(`NIP. ${kasubagNip}`, leftX, signY + 39);
        doc.text(`NIP. ${officerNip}`, rightX, signY + 39);

        const suffix = isMonthly ? `${targetYear}_${targetMonth}` : `TAHUN_${targetYear}`;
        const fileName = `Laporan_Log_Barang_Masuk_Gudang_${suffix}.pdf`;
        doc.save(fileName);
        this.whLogReportModal.open = false;

        try {
          const pdfDataUrl = doc.output('datauristring');
          const upRes = await this.runGasSilent(
            'apiArchiveWarehousePdfDocument',
            this.session.token,
            'LOG_IN',
            pdfDataUrl,
            fileName
          );
          this.showToast(upRes?.message || 'PDF Log Barang Masuk berhasil diunduh & diarsipkan ke Google Drive.');
        } catch (upErr) {
          console.warn('Auto-upload PDF Log Barang Masuk ke Drive gagal:', upErr);
          this.showToast('File PDF Log Barang Masuk berhasil diunduh (arsip Drive tertunda).');
        }
      } catch (e) {
        this.showToast(e.message || 'Gagal mengekspor PDF Log Barang Masuk', 'error');
      }
    },

    async exportWarehouseOutLogPdf() {
      try {
        const jsPDF = window.jspdf?.jsPDF;
        if (!jsPDF) {
          throw new Error('Pustaka jsPDF belum dimuat. Muat ulang halaman dan coba lagi.');
        }

        const opt = this.whLogReportModal || {};
        const isMonthly = opt.period_type !== 'YEARLY';
        const monthNames = {
          '01': 'Januari', '02': 'Februari', '03': 'Maret', '04': 'April',
          '05': 'Mei', '06': 'Juni', '07': 'Juli', '08': 'Agustus',
          '09': 'September', '10': 'Oktober', '11': 'November', '12': 'Desember'
        };
        const targetYear = String(opt.year || new Date().getFullYear());
        const targetMonth = isMonthly ? String(opt.month || '01').padStart(2, '0') : 'ALL';

        const rawLogs = this.filteredWarehouseOutLogs({
          month: targetMonth,
          year: targetYear,
          category: opt.category || 'ALL',
          search: ''
        });
        if (!rawLogs || rawLogs.length === 0) {
          this.showToast('Tidak ada data Log Barang Keluar pada periode yang dipilih untuk diekspor.', 'error');
          return;
        }

        const logs = [...rawLogs].sort((a, b) =>
          String(a.trx_date || '').localeCompare(String(b.trx_date || '')) ||
          String(a.trx_id || '').localeCompare(String(b.trx_id || ''))
        );

        const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
        const pageWidth = doc.internal.pageSize.getWidth();
        const pageHeight = doc.internal.pageSize.getHeight();
        const marginX = 14;
        let y = 11;

        // 1. Kop Surat Resmi Universitas Siliwangi - Fakultas Pertanian (Kampus 2 Mugarsari)
        const logoUrl = await this.getUnsilLogoDataUrl();
        if (logoUrl) {
          try {
            doc.addImage(logoUrl, 'PNG', marginX + 24, y, 28, 28);
          } catch (_) {}
        }

        const textCenterX = pageWidth / 2 + 12;
        doc.setTextColor(0, 0, 0);
        doc.setFont('times', 'normal');
        doc.setFontSize(12);
        doc.text('KEMENTERIAN PENDIDIKAN TINGGI, SAINS, DAN TEKNOLOGI', textCenterX, y + 4.5, { align: 'center' });
        doc.setFontSize(13.5);
        doc.text('UNIVERSITAS SILIWANGI', textCenterX, y + 10, { align: 'center' });
        doc.setFont('times', 'bold');
        doc.setFontSize(12.5);
        doc.text('FAKULTAS PERTANIAN', textCenterX, y + 15.2, { align: 'center' });

        doc.setFont('times', 'normal');
        doc.setFontSize(8.5);
        doc.text('Kampus 2, Jalan Tamansari, Kelurahan Mugarsari, Kecamatan Tamansari, Kota Tasikmalaya, Kode Pos 46191', textCenterX, y + 20, { align: 'center' });
        doc.text('Telepon (0265) 330634, 333092 Faksimil (0265) 325812 | Laman: http://unsil.ac.id/fakultas/fakultas-pertanian/ | Pos-el: fp@unsil.ac.id', textCenterX, y + 24, { align: 'center' });

        y += 29;
        doc.setLineWidth(0.8);
        doc.line(marginX, y, pageWidth - marginX, y);

        // 2. Judul & Periode Laporan
        const periodLabel = isMonthly
          ? `Bulan ${monthNames[targetMonth] || targetMonth} Tahun ${targetYear}`
          : `Tahun ${targetYear}`;
        const catLabel = opt.category && opt.category !== 'ALL' ? opt.category : 'Semua Kategori (Alat, Bahan, Bahan Kimia)';

        y += 7;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(11.5);
        doc.text('LAPORAN LOG BARANG KELUAR PERSEDIAAN', pageWidth / 2, y, { align: 'center' });
        doc.text('GUDANG LABORATORIUM', pageWidth / 2, y + 5, { align: 'center' });

        y += 11.5;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9.5);
        doc.text('Periode Laporan', marginX, y);
        doc.text(`: ${periodLabel}`, marginX + 34, y);
        doc.text('Kategori Barang', marginX, y + 4.8);
        doc.text(`: ${catLabel}`, marginX + 34, y + 4.8);

        // 3. Tabel Log Barang Keluar
        const bodyRows = [];
        let no = 1;
        for (const t of logs) {
          const items = t.items || [];
          const itemSummary = items.length > 0
            ? items.map(i => `${i.item_name} (${i.qty} ${i.unit || ''})`).join('; ')
            : '-';
          bodyRows.push([
            no++,
            t.trx_id || '-',
            String(t.trx_date || '').slice(0, 10),
            t.destination_lab_name || t.destination_lab_id || '-',
            t.taker_name || '-',
            t.course_name || '-',
            itemSummary,
            t.created_by || '-',
          ]);
        }

        doc.autoTable({
          startY: y + 8,
          margin: { left: marginX, right: marginX },
          head: [['No', 'ID Transaksi', 'Tanggal', 'Lab Tujuan', 'Pengambil', 'Mata Kuliah / Kegiatan', 'Rincian Barang Keluar', 'Petugas']],
          body: bodyRows,
          theme: 'grid',
          styles: {
            font: 'helvetica',
            fontSize: 8,
            cellPadding: 2.2,
            valign: 'middle',
            textColor: [15, 23, 42],
            lineColor: [148, 163, 184],
            lineWidth: 0.2
          },
          headStyles: {
            fillColor: [6, 78, 59],
            textColor: [255, 255, 255],
            fontStyle: 'bold',
            halign: 'center',
            valign: 'middle'
          },
          columnStyles: {
            0: { halign: 'center', cellWidth: 10 },
            1: { cellWidth: 28 },
            2: { halign: 'center', cellWidth: 23 },
            3: { cellWidth: 38 },
            4: { cellWidth: 34 },
            5: { cellWidth: 38 },
            6: { cellWidth: 66 },
            7: { cellWidth: 32 }
          }
        });

        // 4. Blok Tanda Tangan: Mengetahui Kasubag Umum (Kiri) & Petugas Gudang (Kanan)
        let signY = (doc.lastAutoTable?.finalY || 110) + 10;
        if (signY + 44 > pageHeight - 12) {
          doc.addPage();
          signY = 20;
        }

        const now = new Date();
        const printDateStr = `${now.getDate()} ${monthNames[String(now.getMonth() + 1).padStart(2, '0')]} ${now.getFullYear()}`;
        const leftX = marginX + 12;
        const rightX = pageWidth / 2 + 32;

        const kasubagName = String(opt.kasubag_name || '').trim() || '......................................................';
        const kasubagNip = String(opt.kasubag_nip || '').trim() || '............................................';
        const officerName = String(opt.officer_name || '').trim() || '..............................................';
        const officerNip = String(opt.officer_nip || '').trim() || '.......................................';

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9.5);
        doc.setTextColor(0, 0, 0);
        doc.text('Mengetahui,', leftX, signY);
        doc.text('Kepala Sub Bagian Umum', leftX, signY + 5);
        doc.text('Fakultas Pertanian Universitas Siliwangi,', leftX, signY + 10);

        doc.text(`Tasikmalaya, ${printDateStr}`, rightX, signY);
        doc.text('Petugas Gudang,', rightX, signY + 5);

        doc.setFont('helvetica', opt.kasubag_name ? 'bold' : 'normal');
        doc.text(kasubagName, leftX, signY + 34);
        doc.setFont('helvetica', opt.officer_name ? 'bold' : 'normal');
        doc.text(officerName, rightX, signY + 34);

        doc.setFont('helvetica', 'normal');
        doc.text(`NIP. ${kasubagNip}`, leftX, signY + 39);
        doc.text(`NIP. ${officerNip}`, rightX, signY + 39);

        const suffix = isMonthly ? `${targetYear}_${targetMonth}` : `TAHUN_${targetYear}`;
        const fileName = `Laporan_Log_Barang_Keluar_Gudang_${suffix}.pdf`;
        doc.save(fileName);
        this.whLogReportModal.open = false;

        try {
          const pdfDataUrl = doc.output('datauristring');
          const upRes = await this.runGasSilent(
            'apiArchiveWarehousePdfDocument',
            this.session.token,
            'LOG_OUT',
            pdfDataUrl,
            fileName
          );
          this.showToast(upRes?.message || 'PDF Log Barang Keluar berhasil diunduh & diarsipkan ke Google Drive.');
        } catch (upErr) {
          console.warn('Auto-upload PDF Log Barang Keluar ke Drive gagal:', upErr);
          this.showToast('File PDF Log Barang Keluar berhasil diunduh (arsip Drive tertunda).');
        }
      } catch (e) {
        this.showToast(e.message || 'Gagal mengekspor PDF Log Barang Keluar', 'error');
      }
    },

    async exportExcel(type) {
      try {
        const res = await this.runGas('apiExportData', this.session.token, type);
        this.downloadBase64File(res.base64, res.filename, res.mimeType);
        this.showToast('File Excel berhasil diekspor');
      } catch (e) { this.showToast(e.message, 'error'); }
    },
	
	async generateUnifiedPraktikumPdf(booking, options = {}) {
      if (!booking) return null;
      const returnDataUrl = Boolean(options?.returnDataUrl);

      // Jika sudah ada arsip resmi di Google Drive dan user mengklik tombol Dokumen Drive
      if (!returnDataUrl && booking.practicum_doc_url && /^https?:\/\//i.test(String(booking.practicum_doc_url))) {
        const rawUrl = String(booking.practicum_doc_url).trim();
        const idMatch = rawUrl.match(/\/d\/([a-zA-Z0-9_-]+)/) || rawUrl.match(/[?&]id=([a-zA-Z0-9_-]+)/);
        const directUrl = idMatch && idMatch[1]
          ? `https://drive.google.com/uc?export=download&id=${idMatch[1]}`
          : rawUrl;

        const a = document.createElement('a');
        a.href = directUrl;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.download = `Formulir_Praktikum_Terpadu_${booking.practicum_doc_url || 'SILARAS'}.pdf`;
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        setTimeout(() => {
          if (a.parentNode) document.body.removeChild(a);
        }, 1500);

        if (typeof this.showToast === 'function') {
          this.showToast('Membuka / mengunduh Dokumen Praktikum Terpadu dari Google Drive...');
        }
        return directUrl;
      }

      const { jsPDF } = window.jspdf;
      const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();
      const marginX = 14;
      const contentWidth = pageWidth - marginX * 2;

      // Kop Surat Resmi Universitas Siliwangi - Fakultas Pertanian
      const logoUrl = await this.getUnsilLogoDataUrl();
      if (logoUrl) {
        try {
          doc.addImage(logoUrl, 'PNG', marginX, 11, 20, 20);
        } catch (_) {}
      }
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10);
      doc.text('KEMENTERIAN PENDIDIKAN TINGGI, SAINS, DAN TEKNOLOGI', pageWidth / 2 + 8, 15, { align: 'center' });
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.text('UNIVERSITAS SILIWANGI', pageWidth / 2 + 8, 20.5, { align: 'center' });
      doc.setFontSize(11);
      doc.text('FAKULTAS PERTANIAN', pageWidth / 2 + 8, 25.5, { align: 'center' });
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.text('Jalan Siliwangi Nomor 24 Kotak Pos 164 Tasikmalaya 46115 | Laman: faperta.unsil.ac.id', pageWidth / 2 + 8, 30, { align: 'center' });
      doc.setLineWidth(0.7);
      doc.line(marginX, 33.5, pageWidth - marginX, 33.5);
      doc.setLineWidth(0.2);
      doc.line(marginX, 34.5, pageWidth - marginX, 34.5);
	  
	  doc.setFont('times', 'bold');
      doc.setFontSize(12);
      doc.text('FORMULIR PENGAJUAN PRAKTIKUM TERPADU', pageWidth / 2, 41, { align: 'center' });
      doc.setFont('times', 'normal');
      doc.setFontSize(10);
      doc.text(`Nomor : ${booking.booking_id || '-'}`, pageWidth / 2, 46, { align: 'center' });

      let parsedUserNote = '';
      const rawNoteStr = String(booking.notes || '').trim();
      if (rawNoteStr.startsWith('{')) {
        try {
          const parsedManifest = JSON.parse(rawNoteStr);
          parsedUserNote = String(parsedManifest?.user_notes || '').trim();
        } catch (_) {}
      } else {
        parsedUserNote = rawNoteStr;
      }
      const displayNote = parsedUserNote || '-';

      let y = 53;
      const metaRows = [
        ['Laboratorium', booking.lab_name || booking.lab_id || '-'],
        ['Jadwal', `${String(booking.booking_date || '').slice(0, 10)} (${booking.start_time || ''} - ${booking.end_time || ''})`],
        ['Mata Kuliah', booking.activity_title || '-'],
        ['Acara/Modul', booking.acara || '-'],
        ['Pemohon / PJ', `${booking.pic_name || '-'} (${booking.unit_prodi || '-'})`],
        ['Dosen Pengampu', booking.supervisor_name || '-'],
        ['Catatan', displayNote],
      ];

      doc.setFontSize(10);
      for (const [label, val] of metaRows) {
        doc.setFont('times', 'normal');
        doc.text(label, marginX, y);
        doc.text(':', marginX + 32, y);
        const wrappedVal = doc.splitTextToSize(String(val), contentWidth - 35);
        doc.text(wrappedVal, marginX + 35, y);
        y += Math.max(5.2, wrappedVal.length * 4.8);
      }
      y += 2;

      const addSection = (title, head, body, alwaysShow = false) => {
        const finalBody = Array.isArray(body) ? body : [];
        if (finalBody.length === 0 && !alwaysShow) return;
        if (y + 24 > pageHeight - 16) {
          doc.addPage();
          y = 20;
        }
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.5);
        doc.text(title, marginX, y);
        doc.autoTable({
          startY: y + 2,
          margin: { left: marginX, right: marginX },
          head: [head],
          body: finalBody,
          styles: { fontSize: 8.5, cellPadding: 2 },
          headStyles: { fillColor: [6, 78, 59], textColor: [255, 255, 255] }
        });
        y = doc.lastAutoTable.finalY + 7;
      };

      const eqItems = booking.equipment_items || [];
      const sectionABody = eqItems.length > 0
        ? eqItems.map((it, i) => [i + 1, it.item_name || it.item_id, it.qty ?? it.qty_requested ?? 0, it.unit || 'Unit', 'Baik'])
        : [['-', 'Tidak ada peminjaman peralatan laboratorium', '-', '-', '-']];
      addSection(
        'A. Peminjaman Peralatan Laboratorium',
        ['No', 'Nama Alat', 'Jumlah', 'Satuan', 'Keterangan'],
        sectionABody,
        true
      );

      const combinedLabMats = [
        ...(booking.material_items || []).map((m) => ({ ...m, cat: 'Bahan' })),
        ...(booking.chemical_items || []).map((c) => ({ ...c, cat: 'Bahan Kimia' }))
      ];
      const sectionBBody = combinedLabMats.length > 0
        ? combinedLabMats.map((it, i) => [i + 1, it.cat, it.item_name || it.item_id, it.qty ?? it.qty_requested ?? 0, it.unit || '-'])
        : [['-', '-', 'Tidak ada penggunaan bahan / bahan kimia lab', '-', '-']];
      addSection(
        'B. Penggunaan Bahan & Bahan Kimia Laboratorium',
        ['No', 'Kategori', 'Nama Bahan', 'Jumlah', 'Satuan'],
        sectionBBody,
        true
      );

      const whItems = booking.warehouse_items || [];
      const sectionCBody = whItems.length > 0
        ? whItems.map((it, i) => [i + 1, it.category || (it.is_fresh_po ? 'Bahan Segar' : 'Gudang'), it.item_name || it.item_id, it.qty ?? it.qty_requested ?? 0, it.unit || '-'])
        : [['-', '-', 'Tidak ada permintaan barang gudang / PO bahan segar', '-', '-']];
      addSection(
        'C. Permintaan Barang Gudang & PO Bahan Segar',
        ['No', 'Jenis', 'Nama Barang', 'Jumlah', 'Satuan'],
        sectionCBody,
        true
      );

      // Helper pembangkit QR Code HD & Checksum Keaslian Dokumen (Identik dengan Peminjaman Alat)
      const buildQrDataUrl = (textPayload) => {
        try {
          if (typeof window.qrcode !== 'function') return null;
          const qr = window.qrcode(0, 'M');
          qr.addData(String(textPayload));
          qr.make();
          return qr.createDataURL(14, 2);
        } catch (_) {
          return null;
        }
      };

      const computeDocDigest = (raw) => {
        let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
        for (let i = 0; i < raw.length; i++) {
          const ch = raw.charCodeAt(i);
          h1 = Math.imul(h1 ^ ch, 2654435761);
          h2 = Math.imul(h2 ^ ch, 1597334677);
        }
        h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
        h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
        return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).toUpperCase().padStart(12, '0');
      };

      // Blok Tanda Tangan Elektronik 2 Penandatangan (Laboran / Kepala Lab & Pemohon / Penanggung Jawab)
      if (y + 50 > pageHeight - 14) {
        doc.addPage();
        y = 20;
      }

      const knownUsers = [
        ...(this.adminData?.users || []),
        ...(this.session?.user_id ? [this.session] : []),
      ];
      const findUser = (uid, name) => {
        const cleanName = String(name || '').trim().toLowerCase();
        return knownUsers.find(
          (u) => (uid && u.user_id === uid) || (cleanName && String(u.full_name || '').trim().toLowerCase() === cleanName)
        ) || {};
      };

      const allLabs = [
        ...(this.dashData?.laboratories || []),
        ...(this.adminData?.labs || []),
        ...(this.publicData?.labs || []),
      ];
      const namaLabDoc = booking.lab_name || booking.lab_id || '';
      const labInfo = allLabs.find((lb) => lb.lab_id === booking.lab_id || lb.lab_name === namaLabDoc) || {};
      const defaultLaboran = (labInfo.laboran_name && String(labInfo.laboran_name).trim())
        ? String(labInfo.laboran_name).trim()
        : '';
      const defaultKalab = (labInfo.pic_name && String(labInfo.pic_name).trim())
        ? String(labInfo.pic_name).trim()
        : '';

      const formatSignTimestamp = (isoStr) => {
        const d = isoStr ? new Date(isoStr) : new Date();
        if (Number.isNaN(d.getTime())) return String(isoStr || '-').slice(0, 16);
        return d.toLocaleString('id-ID', {
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        });
      };

      const normDocId = String(booking.booking_id || '').trim().toUpperCase();
      const tglSurat = new Date().toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' });

      const stampW = 56;
      const stampH = 20;

      const drawPraktikumESignStamp = ({ centerX, topY, roleLabel, signerName, signerEmail, signedAt, isSigned }) => {
        const boxX = centerX - stampW / 2;
        const boxY = topY;

        if (!isSigned) {
          doc.setDrawColor(160, 160, 160);
          doc.setLineDashPattern([1.2, 1.2], 0);
          doc.roundedRect(boxX, boxY, stampW, stampH, 1.5, 1.5, 'S');
          doc.setLineDashPattern([], 0);
          doc.setFont('times', 'italic');
          doc.setFontSize(8.5);
          doc.setTextColor(120, 120, 120);
          doc.text('Menunggu Tanda Tangan', centerX, boxY + 9, { align: 'center' });
          doc.text('Elektronik Terverifikasi', centerX, boxY + 13.2, { align: 'center' });
          doc.setTextColor(0, 0, 0);
          return;
        }

        const sigHash = computeDocDigest(
          `${normDocId}|${String(roleLabel).trim().toLowerCase()}|${String(signerName).trim().toLowerCase()}|${String(signerEmail).trim().toLowerCase()}`
        );
        const verifyUrl = new URL(window.location.origin + window.location.pathname);
        verifyUrl.searchParams.set('verify_doc', normDocId);
        verifyUrl.searchParams.set('sig', sigHash.slice(0, 10));
        const qrImg = buildQrDataUrl(verifyUrl.toString());

        doc.setDrawColor(16, 122, 87);
        doc.setFillColor(244, 251, 248);
        doc.setLineWidth(0.35);
        doc.roundedRect(boxX, boxY, stampW, stampH, 1.5, 1.5, 'FD');

        const qrSize = 16.8;
        if (qrImg) {
          doc.addImage(qrImg, 'PNG', boxX + 1.5, boxY + 1.6, qrSize, qrSize);
        }

        const textX = boxX + qrSize + 2.8;
        const maxTextW = stampW - qrSize - 4.2;

        doc.setTextColor(12, 95, 68);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.2);
        doc.text('E-SIGNED VIA GOOGLE', textX, boxY + 4.3);

        doc.setTextColor(30, 41, 59);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(5.5);
        const emailLines = doc.splitTextToSize(String(signerEmail || '-'), maxTextW);
        doc.text(emailLines.slice(0, 2), textX, boxY + 7.6);

        doc.setTextColor(71, 85, 105);
        doc.setFontSize(5.3);
        doc.text(`Wkt: ${formatSignTimestamp(signedAt)}`, textX, boxY + 14.0);
        doc.setFont('courier', 'bold');
        doc.text(`ID:${sigHash.slice(0, 10)}`, textX, boxY + 17.5);
        doc.setTextColor(0, 0, 0);
      };

      // Data Penandatangan Tunggal: Pemohon / Penanggung Jawab
      const pemohonUser = findUser(booking.user_id, booking.pic_name);
      const signerName = String(booking.pic_name || pemohonUser.full_name || this.session?.full_name || '-').trim();
      const signerEmail = String(
        booking.pic_email ||
        booking.pic_profile?.email ||
        pemohonUser.email ||
        (booking.user_id === this.session?.user_id ? this.session?.email : '') ||
        'fp@unsil.ac.id'
      ).trim();

      const rightColX = marginX + contentWidth * 0.75;

      doc.setFont('times', 'normal');
      doc.setFontSize(10);
      doc.text(`Tasikmalaya, ${tglSurat}`, rightColX, y + 4, { align: 'center' });
      doc.text('Pemohon / Penanggung Jawab', rightColX, y + 9, { align: 'center' });

      const boxY = y + 11.5;

      // Stempel Kolom Kanan (Pemohon / Penanggung Jawab)
      drawPraktikumESignStamp({
        centerX: rightColX,
        topY: boxY,
        roleLabel: 'Pemohon',
        signerName: signerName,
        signerEmail: signerEmail,
        signedAt: booking.created_at,
        isSigned: Boolean(signerName && signerName !== '-'),
      });

      const nameY = boxY + stampH + 4.5;
      doc.setFont('times', 'bold');
      doc.setFontSize(10);
      doc.text(`( ${signerName} )`, rightColX, nameY, { align: 'center' });

      doc.setFont('times', 'italic');
      doc.setFontSize(8.5);
      doc.text('Ditandatangani Elektronik (Google Auth)', rightColX, nameY + 4.2, { align: 'center' });

      // Bentuk Base64 PDF bersih (identik dengan generateEquipmentLoanDoc)
      const pdfBytes = new Uint8Array(doc.output('arraybuffer'));
      let binary = '';
      for (let i = 0; i < pdfBytes.length; i++) {
        binary += String.fromCharCode(pdfBytes[i]);
      }
      const base64DataUrl = 'data:application/pdf;base64,' + btoa(binary);
      const fileName = `Formulir_Praktikum_Terpadu_${booking.booking_id || 'SILARAS'}.pdf`;

      // Jika dipanggil untuk kebutuhan upload/arsip ke backend (apiAttachPracticumDocument),
      // kembalikan PDF mentah agar backend yang melakukan signing satu kali (mencegah double-signing)
      if (returnDataUrl) {
        return base64DataUrl;
      }

      // Sematkan tanda tangan kriptografi PAdES satu kali untuk file yang diunduh langsung ke perangkat user
      const signedDataUrl = await this.signGeneratedPdfDataUrl(
        base64DataUrl,
        `Formulir Pengajuan Praktikum Terpadu #${booking.booking_id || ''}`,
      );

      // Unduh file PDF bertanda tangan digital menggunakan Blob URL
      try {
        const pdfBlob = await (await fetch(signedDataUrl)).blob();
        const blobUrl = URL.createObjectURL(pdfBlob);
        const a = document.createElement('a');
        a.href = blobUrl;
        a.download = fileName;
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        setTimeout(() => {
          if (a.parentNode) document.body.removeChild(a);
          URL.revokeObjectURL(blobUrl);
        }, 1500);
      } catch (_) {
        doc.save(fileName);
      }

      // Jika belum terarsip di Google Drive, kirim base64DataUrl mentah ke backend
      // (apiAttachPracticumDocument akan menandatanganinya satu kali sebelum upload ke Drive)
      if (booking.booking_id && this.session?.token && !booking.booking_doc_url) {
        try {
          const upRes = await this.runGas(
            'apiAttachPracticumDocument',
            this.session.token,
            booking.booking_id,
            base64DataUrl,
            fileName
          );
          if (upRes?.booking_doc_url) {
            booking.booking_doc_url = upRes.booking_doc_url;
            if (typeof this.showToast === 'function') {
              this.showToast('Dokumen bertanda tangan digital berhasil diunduh & diarsipkan ke Google Drive.');
            }
          }
        } catch (e) {
          console.warn('Arsip PDF praktikum ke Drive saat unduh gagal:', e);
        }
      }

      return signedDataUrl;
    },
	
  };
}