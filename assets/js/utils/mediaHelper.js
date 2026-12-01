export function createMediaHelperMixin() {
  return {
    sortByItemName(list, order = 'asc') {
          const dir = order === 'desc' ? -1 : 1;
          return [...(list || [])].sort((a, b) => {
            const nameA = String(a?.item_name || '').trim();
            const nameB = String(b?.item_name || '').trim();
            return nameA.localeCompare(nameB, 'id', { sensitivity: 'base', numeric: true }) * dir;
          });
        },

    clearPhotoTarget(target) {
          if (target === 'whIn') {
            this.whInForm.photo_base64 = '';
            this.whInForm.photo_url = '';
          } else if (target === 'whEdit') {
            this.whEditModal.data.photo_base64 = '';
            this.whEditModal.data.photo_url = '';
          } else if (target === 'masterForm') {
            this.masterFormModal.data.photo_base64 = '';
            this.masterFormModal.data.photo_url = '';
          } else if (target === 'invForm') {
            this.invFormModal.data.photo_base64 = '';
            this.invFormModal.data.photo_url = '';
          }
        },

    normalizeDriveImgUrl(url) {
          if (!url) return '';
          const s = String(url).trim();
          if (s.startsWith('data:image')) return s;
          const m =
            s.match(/\/file\/d\/([a-zA-Z0-9_-]+)/) ||
            s.match(/lh3\.googleusercontent\.com\/d\/([a-zA-Z0-9_-]+)/) ||
            s.match(/[?&]id=([a-zA-Z0-9_-]+)/);
          if (m && m[1]) {
            return 'https://lh3.googleusercontent.com/d/' + m[1] + '=w1000';
          }
          return s;
        },

    setPhotoTargetBase64(target, dataUrl) {
          if (target === 'whIn') this.whInForm.photo_base64 = dataUrl;
          else if (target === 'whEdit') this.whEditModal.data.photo_base64 = dataUrl;
          else if (target === 'masterForm') this.masterFormModal.data.photo_base64 = dataUrl;
          else if (target === 'invForm') this.invFormModal.data.photo_base64 = dataUrl;
        },

    cropSourceToSquareDataUrl(sourceEl, srcWidth, srcHeight, outSize = 800, quality = 0.88) {
          const side = Math.min(srcWidth, srcHeight);
          const sx = Math.floor((srcWidth - side) / 2);
          const sy = Math.floor((srcHeight - side) / 2);
          const targetSize = Math.min(side, outSize);

          const canvas = document.createElement('canvas');
          canvas.width = targetSize;
          canvas.height = targetSize;
          const ctx = canvas.getContext('2d');
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(sourceEl, sx, sy, side, side, 0, 0, targetSize, targetSize);
          return canvas.toDataURL('image/jpeg', quality);
        },

    handleImageFile(event, target) {
          const file = event.target.files?.[0];
          if (!file) return;
          const reader = new FileReader();
          reader.onload = (e) => {
            const img = new Image();
            img.onload = () => {
              const squareDataUrl = this.cropSourceToSquareDataUrl(img, img.naturalWidth || img.width, img.naturalHeight || img.height);
              this.setPhotoTargetBase64(target, squareDataUrl);
            };
            img.src = e.target.result;
          };
          reader.readAsDataURL(file);
        },

    async openCameraModal(target) {
          this.cameraModal.open = true;
          this.cameraModal.target = target;
          try {
            const stream = await navigator.mediaDevices.getUserMedia({
              video: { facingMode: 'environment', width: { ideal: 1080 }, height: { ideal: 1080 } }
            });
            this.cameraModal.stream = stream;
            document.getElementById('silarasCameraVideo').srcObject = stream;
          } catch (e) {
            this.showToast('Kamera tidak dapat diakses: ' + e.message, 'error');
            this.closeCameraModal();
          }
        },

    captureCameraFrame() {
          const video = document.getElementById('silarasCameraVideo');
          const vw = video.videoWidth || 640;
          const vh = video.videoHeight || 640;
          const dataUrl = this.cropSourceToSquareDataUrl(video, vw, vh);
          this.setPhotoTargetBase64(this.cameraModal.target, dataUrl);
          this.closeCameraModal();
        },

    closeCameraModal() {
          if (this.cameraModal.stream) {
            this.cameraModal.stream.getTracks().forEach(t => t.stop());
          }
          this.cameraModal = { open: false, target: '', stream: null };
        }
  };
}
