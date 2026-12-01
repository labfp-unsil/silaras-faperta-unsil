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

    async selectPrimaryRearDeviceId() {
          if (!navigator.mediaDevices?.enumerateDevices) return null;
          try {
            const devices = await navigator.mediaDevices.enumerateDevices();
            const videoInputs = devices.filter(d => d.kind === 'videoinput');
            if (videoInputs.length <= 1) return videoInputs[0]?.deviceId || null;

            const isFront = (lbl) => /front|depan|selfie|user|facing front/i.test(lbl);
            const isAuxLens = (lbl) => /ultra|wide|0\.5|0\.6|tele|zoom|macro|depth|bokeh|tof|ir|mono/i.test(lbl);
            const rearCameras = videoInputs.filter(d => d.label && !isFront(d.label));

            if (rearCameras.length === 0) return null;

            // 1. Prioritaskan kamera utama standar Android/iOS ("camera2 0, facing back" / "Back Camera" tanpa embel-embel lensa sekunder)
            const primaryMain = rearCameras.find(d => {
              const lbl = d.label.toLowerCase();
              return (/camera2?\s*0\b|main|utama|1x|standard/i.test(lbl) || !isAuxLens(lbl)) && !isAuxLens(lbl);
            });
            if (primaryMain?.deviceId) return primaryMain.deviceId;

            // 2. Fallback ke kamera belakang pertama dalam daftar
            return rearCameras[0]?.deviceId || null;
          } catch (_) {
            return null;
          }
        },

    async applyCameraAutoFocus(stream, triggerRefocus = false) {
          const track = stream?.getVideoTracks?.()[0];
          if (!track || typeof track.getCapabilities !== 'function') return;
          try {
            const caps = track.getCapabilities();
            const advanced = [];

            if (Array.isArray(caps.focusMode)) {
              if (triggerRefocus && caps.focusMode.includes('single-shot')) {
                await track.applyConstraints({ advanced: [{ focusMode: 'single-shot' }] });
              }
              if (caps.focusMode.includes('continuous')) {
                advanced.push({ focusMode: 'continuous' });
              } else if (caps.focusMode.includes('auto')) {
                advanced.push({ focusMode: 'auto' });
              }
            }

            // Pastikan zoom tetap pada 1x (tidak melebar ke ultrawide atau zoom telefoto)
            if (caps.zoom && typeof caps.zoom.min === 'number' && typeof caps.zoom.max === 'number') {
              const oneX = Math.min(Math.max(1, caps.zoom.min), caps.zoom.max);
              advanced.push({ zoom: oneX });
            }

            if (advanced.length > 0) {
              await track.applyConstraints({ advanced });
            }
          } catch (_) {}
        },

    async triggerCameraTapFocus() {
          if (!this.cameraModal?.stream) return;
          await this.applyCameraAutoFocus(this.cameraModal.stream, true);
        },

    async openCameraModal(target) {
          this.cameraModal.open = true;
          this.cameraModal.target = target;
          try {
            // Minta izin awal bila label device belum terbuka, lalu pilih kamera utama (bukan ultrawide/telefoto)
            let primaryDeviceId = await this.selectPrimaryRearDeviceId();
            let stream;

            if (primaryDeviceId) {
              stream = await navigator.mediaDevices.getUserMedia({
                video: {
                  deviceId: { exact: primaryDeviceId },
                  aspectRatio: { ideal: 1 },
                  width: { ideal: 1080 },
                  height: { ideal: 1080 }
                },
                audio: false
              });
            } else {
              const tempStream = await navigator.mediaDevices.getUserMedia({
                video: {
                  facingMode: { exact: 'environment' },
                  aspectRatio: { ideal: 1 },
                  width: { ideal: 1080 },
                  height: { ideal: 1080 }
                },
                audio: false
              });
              const resolvedId = await this.selectPrimaryRearDeviceId();
              const currentId = tempStream.getVideoTracks()[0]?.getSettings?.()?.deviceId;
              if (resolvedId && resolvedId !== currentId) {
                tempStream.getTracks().forEach(t => t.stop());
                stream = await navigator.mediaDevices.getUserMedia({
                  video: {
                    deviceId: { exact: resolvedId },
                    aspectRatio: { ideal: 1 },
                    width: { ideal: 1080 },
                    height: { ideal: 1080 }
                  },
                  audio: false
                });
              } else {
                stream = tempStream;
              }
            }

            this.cameraModal.stream = stream;
            const videoEl = document.getElementById('silarasCameraVideo');
            if (videoEl) {
              videoEl.srcObject = stream;
              await videoEl.play().catch(() => {});
            }
            await this.applyCameraAutoFocus(stream, false);
          } catch (e) {
            // Fallback universal jika device tidak mendukung exact constraint
            try {
              const fallbackStream = await navigator.mediaDevices.getUserMedia({
                video: { facingMode: 'environment', aspectRatio: { ideal: 1 }, width: { ideal: 1080 }, height: { ideal: 1080 } },
                audio: false
              });
              this.cameraModal.stream = fallbackStream;
              const videoEl = document.getElementById('silarasCameraVideo');
              if (videoEl) videoEl.srcObject = fallbackStream;
              await this.applyCameraAutoFocus(fallbackStream, false);
            } catch (err2) {
              this.showToast('Kamera tidak dapat diakses: ' + (err2?.message || e.message), 'error');
              this.closeCameraModal();
            }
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
