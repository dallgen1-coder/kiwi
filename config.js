// =========================================================================
    // PWA Manifest & 키위루틴 앱 아이콘 동적 생성
    // =========================================================================
    (function setupPWA() {
      const iconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
        <defs>
          <linearGradient id="kwBg" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#EBF6DC"/>
            <stop offset="100%" stop-color="#C8EC98"/>
          </linearGradient>
          <linearGradient id="kwSkin" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#9A7248"/>
            <stop offset="100%" stop-color="#5C4026"/>
          </linearGradient>
          <radialGradient id="kwFlesh" cx="48%" cy="46%" r="52%">
            <stop offset="0%" stop-color="#ECFCCB"/>
            <stop offset="32%" stop-color="#BEF264"/>
            <stop offset="72%" stop-color="#84CC16"/>
            <stop offset="100%" stop-color="#4D7C0F"/>
          </radialGradient>
        </defs>
        <rect width="512" height="512" rx="116" fill="url(#kwBg)"/>
        <path d="M352 128 C374 86, 424 88, 434 114 C422 146, 384 156, 352 128 Z" fill="#3E9120"/>
        <path d="M356 126 C380 118, 404 114, 424 116" stroke="#ECFCCB" stroke-width="5" stroke-linecap="round" fill="none" opacity="0.7"/>
        <circle cx="262" cy="272" r="168" fill="#14532D" opacity="0.16"/>
        <circle cx="256" cy="260" r="166" fill="url(#kwSkin)"/>
        <circle cx="256" cy="260" r="146" fill="#4D7C0F"/>
        <circle cx="256" cy="260" r="136" fill="url(#kwFlesh)"/>
        <g stroke="#ECFCCB" stroke-width="5" opacity="0.55" stroke-linecap="round">
          <line x1="256" y1="260" x2="256" y2="145"/><line x1="256" y1="260" x2="313" y2="160"/>
          <line x1="256" y1="260" x2="355" y2="202"/><line x1="256" y1="260" x2="371" y2="260"/>
          <line x1="256" y1="260" x2="355" y2="318"/><line x1="256" y1="260" x2="313" y2="360"/>
          <line x1="256" y1="260" x2="256" y2="375"/><line x1="256" y1="260" x2="199" y2="360"/>
          <line x1="256" y1="260" x2="157" y2="318"/><line x1="256" y1="260" x2="141" y2="260"/>
          <line x1="256" y1="260" x2="157" y2="202"/><line x1="256" y1="260" x2="199" y2="160"/>
        </g>
        <ellipse cx="256" cy="260" rx="54" ry="48" fill="#F7FEE7"/>
        <g fill="#1F2937">
          <ellipse cx="256" cy="184" rx="7" ry="12"/><ellipse cx="294" cy="194" rx="7" ry="12" transform="rotate(30 294 194)"/>
          <ellipse cx="322" cy="222" rx="7" ry="12" transform="rotate(60 322 222)"/><ellipse cx="332" cy="260" rx="12" ry="7"/>
          <ellipse cx="322" cy="298" rx="7" ry="12" transform="rotate(120 322 298)"/><ellipse cx="294" cy="326" rx="7" ry="12" transform="rotate(150 294 326)"/>
          <ellipse cx="256" cy="336" rx="7" ry="12"/><ellipse cx="218" cy="326" rx="7" ry="12" transform="rotate(-150 218 326)"/>
          <ellipse cx="190" cy="298" rx="7" ry="12" transform="rotate(-120 190 298)"/><ellipse cx="180" cy="260" rx="12" ry="7"/>
          <ellipse cx="190" cy="222" rx="7" ry="12" transform="rotate(-60 190 222)"/><ellipse cx="218" cy="194" rx="7" ry="12" transform="rotate(-30 218 194)"/>
        </g>
        <path d="M168 188 A116 116 0 0 1 258 140" stroke="#FFFFFF" stroke-width="10" stroke-linecap="round" fill="none" opacity="0.5"/>
      </svg>`;
      const iconUrl = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(iconSvg);
      document.getElementById('apple-touch-icon').href = iconUrl;
      const manifest = {
        name: '키위루틴 - 실시간 그룹 초대 & 루틴',
        short_name: '키위루틴',
        start_url: window.location.pathname,
        display: 'standalone',
        background_color: '#F6FAF0',
        theme_color: '#EBF6DC',
        icons: [{ src: iconUrl, sizes: '512x512', type: 'image/svg+xml', purpose: 'any maskable' }]
      };
      const blob = new Blob([JSON.stringify(manifest)], { type: 'application/json' });
      document.getElementById('pwa-manifest').href = URL.createObjectURL(blob);
    })();

    // =========================================================================
    // Supabase 연결 설정
    // =========================================================================
    const SUPABASE_URL = 'https://envyzxfscaxfrckhleqn.supabase.co';
    const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVudnl6eGZzY2F4ZnJja2hsZXFuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU0OTI0ODgsImV4cCI6MjExMTA2ODQ4OH0.RDjM8UkVknTC75BR72vKAGVLpV15Fd9ek3fBiw6KppA';
    const isSupabaseConfigured = !SUPABASE_URL.includes('YOUR_PROJECT_ID');
    const sb = isSupabaseConfigured ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;

    // ================= 로컬 저장소 안전 읽기/쓰기 (파싱 예외 · 용량 초과 방지) =================
    function cloneStoredFallback(fallback) {
      if (Array.isArray(fallback)) return [...fallback];
      if (fallback && typeof fallback === 'object') return { ...fallback };
      return fallback;
    }

    function readStoredJson(key, fallback) {
      let raw = null;
      try {
        raw = localStorage.getItem(key);
      } catch (e) {
        return cloneStoredFallback(fallback);
      }
      if (raw === null || raw === undefined || raw === '') return cloneStoredFallback(fallback);
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(fallback)) return Array.isArray(parsed) ? parsed : cloneStoredFallback(fallback);
        if (fallback && typeof fallback === 'object') {
          return (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) ? parsed : cloneStoredFallback(fallback);
        }
        return parsed === undefined ? fallback : parsed;
      } catch (e) {
        console.warn(`손상된 로컬 데이터(${key})를 기본값으로 복구합니다.`, e);
        try { localStorage.removeItem(key); } catch (err) {}
        return cloneStoredFallback(fallback);
      }
    }

    // 용량 초과 시 덜 중요한 누적 데이터(오래된 DM·체크 기록·잔디)를 정리한 뒤 한 번 더 저장 시도
    function pruneHeavyLocalStorage() {
      try {
        const dm = readStoredJson('y40_dm_messages', {});
        Object.keys(dm).forEach(k => {
          if (Array.isArray(dm[k])) dm[k] = dm[k].slice(-40);
        });
        localStorage.setItem('y40_dm_messages', JSON.stringify(dm));
        const checks = readStoredJson('y40_group_member_checks', {});
        const cutoff = new Date();
        cutoff.setDate(cutoff.getDate() - 10);
        const cutoffStr = formatLocalDateKey(cutoff);
        Object.keys(checks).forEach(code => {
          Object.keys(checks[code] || {}).forEach(d => { if (d < cutoffStr) delete checks[code][d]; });
        });
        localStorage.setItem('y40_group_member_checks', JSON.stringify(checks));
        const accounts = readStoredJson('y40_accounts', {});
        Object.keys(accounts).forEach(nick => {
          const acc = accounts[nick] || {};
          if (typeof acc.photoUrl === 'string' && acc.photoUrl.startsWith('data:') && acc.photoUrl.length > 60000) acc.photoUrl = '';
          if (acc.dmMessages) {
            Object.keys(acc.dmMessages).forEach(k => {
              if (Array.isArray(acc.dmMessages[k])) acc.dmMessages[k] = acc.dmMessages[k].slice(-30);
            });
          }
        });
        localStorage.setItem('y40_accounts', JSON.stringify(accounts));
      } catch (e) {}
    }

    function safeSetLocalStorage(key, val) {
      try {
        localStorage.setItem(key, val);
        return true;
      } catch (e) {
        console.warn('localStorage 저장 용량 제한 → 정리 후 재시도:', key, e);
        pruneHeavyLocalStorage();
        try {
          localStorage.setItem(key, val);
          return true;
        } catch (err) {
          if (!window.__kiwiQuotaWarned) {
            window.__kiwiQuotaWarned = true;
            if (typeof showToast === 'function') showToast('⚠️ 기기 저장 공간이 부족해 일부 기록이 저장되지 않았습니다.');
          }
          return false;
        }
      }
    }

    function safeRemoveLocalStorage(key) {
      try { localStorage.removeItem(key); } catch (e) {}
    }

    function escapeHtml(str) {
      return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    // 인라인 onclick 문자열 안전 이스케이프 (전 파일 공용)
    function escapeInlineArg(str) {
      return escapeHtml(String(str ?? '').replace(/\\/g, '\\\\').replace(/'/g, "\\'"));
    }

    // 이미지 주소 검증: https/http, blob, 래스터 data:image 만 허용 (javascript:, svg data 등 차단)
    function sanitizeImageSrc(src) {
      const val = String(src || '').trim();
      if (!val) return '';
      if (/^https?:\/\/[^\s"'<>]+$/i.test(val)) return val;
      if (/^blob:https?:\/\/[^\s"'<>]+$/i.test(val)) return val;
      if (/^data:image\/(png|jpe?g|gif|webp);base64,[a-z0-9+/=\s]+$/i.test(val)) return val;
      return '';
    }

    // 엔터키 제출 (한글 IME 조합 중 엔터는 무시)
    function handleEnterKey(event, callback) {
      if (!event || event.key !== 'Enter' || event.isComposing || event.keyCode === 229) return;
      event.preventDefault();
      if (typeof callback === 'function') callback();
    }

    // 업로드 이미지 형식·용량 검사
    const MAX_UPLOAD_IMAGE_MB = 10;
    function validateImageFile(file) {
      if (!file) return '이미지 파일이 없습니다.';
      const type = String(file.type || '').toLowerCase();
      const okType = /^image\/(png|jpe?g|gif|webp|heic|heif)$/.test(type)
        || (!type && /\.(png|jpe?g|gif|webp|heic|heif)$/i.test(String(file.name || '')));
      if (!okType) return 'JPG · PNG · GIF · WEBP · HEIC 이미지만 올릴 수 있어요.';
      if (file.size > MAX_UPLOAD_IMAGE_MB * 1024 * 1024) return `이미지 용량은 최대 ${MAX_UPLOAD_IMAGE_MB}MB까지 가능합니다.`;
      return '';
    }

    function revokeObjectUrlSafe(url) {
      if (url && String(url).startsWith('blob:')) {
        try { URL.revokeObjectURL(url); } catch (e) {}
      }
    }

    // 공용 이미지 압축 유틸 (auth.js / room.js / routine.js 공용)
    function compressImageFile(file, maxSize = 720, quality = 0.75) {
      return new Promise((resolve, reject) => {
        if (!file) {
          reject(new Error('이미지 파일이 없습니다.'));
          return;
        }
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('파일 읽기 실패'));
        reader.onload = (e) => {
          const img = new Image();
          img.onerror = () => reject(new Error('이미지 디코딩 실패'));
          img.onload = () => {
            const canvas = document.createElement('canvas');
            let w = img.width;
            let h = img.height;
            if (w > maxSize || h > maxSize) {
              if (w >= h) {
                h = Math.round((h * maxSize) / w);
                w = maxSize;
              } else {
                w = Math.round((w * maxSize) / h);
                h = maxSize;
              }
            }
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext('2d');
            if (!ctx) {
              reject(new Error('이미지 처리 컨텍스트를 만들 수 없습니다.'));
              return;
            }
            ctx.drawImage(img, 0, 0, w, h);
            const dataUrl = canvas.toDataURL('image/jpeg', quality);
            const fallbackBlobFromDataUrl = () => {
              const bin = atob(dataUrl.split(',')[1] || '');
              const arr = new Uint8Array(bin.length);
              for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
              return new Blob([arr], { type: 'image/jpeg' });
            };
            if (canvas.toBlob) {
              canvas.toBlob((blob) => {
                resolve({ blob: blob || fallbackBlobFromDataUrl(), dataUrl });
              }, 'image/jpeg', quality);
            } else {
              resolve({ blob: fallbackBlobFromDataUrl(), dataUrl });
            }
          };
          img.src = e.target.result;
        };
        reader.readAsDataURL(file);
      });
    }

    // 공용 이미지 Storage 업로드 (Base64 DB 직접 저장 폴백 제거)
    async function uploadImageToStorage(file, options = {}) {
      const {
        prefix = 'img',
        maxSize = 720,
        quality = 0.75,
        bucket = 'routine-photos',
        validate = true
      } = options;
      if (!file) return { url: '', uploaded: false, error: '이미지 파일이 없습니다.' };
      if (validate && typeof validateImageFile === 'function') {
        const invalidMsg = validateImageFile(file);
        if (invalidMsg) return { url: '', uploaded: false, error: invalidMsg };
      }
      if (!sb || !sb.storage) {
        return { url: '', uploaded: false, error: '서버 스토리지에 연결할 수 없어 사진을 업로드할 수 없습니다.' };
      }
      let blob = null;
      try {
        const compressed = await compressImageFile(file, maxSize, quality);
        blob = compressed?.blob || null;
      } catch (e) {
        console.warn('이미지 압축 실패:', e);
        return { url: '', uploaded: false, error: '이미지를 처리하는 중 오류가 발생했습니다.' };
      }
      if (!blob) {
        return { url: '', uploaded: false, error: '이미지 데이터를 만들 수 없습니다.' };
      }
      try {
        const fileName = `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.jpg`;
        const { error } = await sb.storage.from(bucket).upload(fileName, blob, { contentType: 'image/jpeg' });
        if (error) {
          console.warn('Storage 업로드 오류:', error.message || error);
          return { url: '', uploaded: false, error: error.message || '사진 업로드에 실패했습니다.' };
        }
        const { data } = sb.storage.from(bucket).getPublicUrl(fileName);
        const publicUrl = sanitizeImageSrc(data?.publicUrl || '');
        if (!publicUrl) {
          return { url: '', uploaded: false, error: '업로드된 사진 주소를 확인할 수 없습니다.' };
        }
        return { url: publicUrl, uploaded: true, error: '' };
      } catch (e) {
        console.warn('Storage 업로드 예외:', e);
        return { url: '', uploaded: false, error: '사진 업로드 중 네트워크 오류가 발생했습니다.' };
      }
    }

    // 로컬 날짜 기준 YYYY-MM-DD 포맷 (전 파일 공용)
    function formatLocalDateKey(dateObj = new Date()) {
      const d = dateObj instanceof Date ? dateObj : new Date(dateObj);
      if (Number.isNaN(d.getTime())) return '';
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    }

    function toLocalDateStr(isoOrDateStr) {
      if (!isoOrDateStr) return '';
      const str = String(isoOrDateStr).trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
      const parsed = new Date(str);
      if (Number.isNaN(parsed.getTime())) return str.slice(0, 10);
      return formatLocalDateKey(parsed);
    }

    // ================= 비밀번호 해시 (평문 저장·비교 제거) =================
    // ※ 클라이언트 해시는 평문 노출을 막는 최소 조치입니다. 정식 서비스 전에는 Supabase Auth 등 서버 인증으로 전환하세요.
    const PW_HASH_PREFIX = 'h1$';
    function isHashedPassword(val) {
      return typeof val === 'string' && val.startsWith(PW_HASH_PREFIX);
    }

    function sha256HexFallback(text) {
      const rotr = (x, n) => (x >>> n) | (x << (32 - n));
      const K = [];
      const H = [];
      let found = 0;
      for (let cand = 2; found < 64; cand++) {
        let isPrime = true;
        for (let f = 2; f * f <= cand; f++) { if (cand % f === 0) { isPrime = false; break; } }
        if (!isPrime) continue;
        if (found < 8) H[found] = (Math.pow(cand, 1 / 2) * 0x100000000) | 0;
        K[found] = (Math.pow(cand, 1 / 3) * 0x100000000) | 0;
        found++;
      }
      const bytes = new TextEncoder().encode(text);
      const len = bytes.length;
      const total = (((len + 9) + 63) >> 6) << 6;
      const buf = new Uint8Array(total);
      buf.set(bytes);
      buf[len] = 0x80;
      const view = new DataView(buf.buffer);
      const bitLen = len * 8;
      view.setUint32(total - 4, bitLen >>> 0);
      view.setUint32(total - 8, Math.floor(bitLen / 0x100000000));
      const W = new Array(64);
      for (let i = 0; i < total; i += 64) {
        for (let t = 0; t < 16; t++) W[t] = view.getUint32(i + t * 4);
        for (let t = 16; t < 64; t++) {
          const s0 = rotr(W[t - 15], 7) ^ rotr(W[t - 15], 18) ^ (W[t - 15] >>> 3);
          const s1 = rotr(W[t - 2], 17) ^ rotr(W[t - 2], 19) ^ (W[t - 2] >>> 10);
          W[t] = (W[t - 16] + s0 + W[t - 7] + s1) | 0;
        }
        let [a, b, c, d, e, f, g, h] = H;
        for (let t = 0; t < 64; t++) {
          const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
          const ch = (e & f) ^ (~e & g);
          const t1 = (h + S1 + ch + K[t] + W[t]) | 0;
          const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
          const maj = (a & b) ^ (a & c) ^ (b & c);
          const t2 = (S0 + maj) | 0;
          h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
        }
        H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
        H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
      }
      return H.map(x => (x >>> 0).toString(16).padStart(8, '0')).join('');
    }

    async function hashPassword(plainPw) {
      const input = `kiwiroutine:v1:${String(plainPw ?? '')}`;
      try {
        if (window.crypto && window.crypto.subtle && window.isSecureContext) {
          const digest = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
          return PW_HASH_PREFIX + Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('');
        }
      } catch (e) {}
      return PW_HASH_PREFIX + sha256HexFallback(input);
    }

    // 저장값(해시 또는 구버전 평문)과 입력 비밀번호 비교
    function storedPasswordMatches(stored, plainPw, hashedPw) {
      if (!stored) return false;
      if (isHashedPassword(stored)) return stored === hashedPw;
      return plainPw !== null && plainPw !== undefined && stored === plainPw;
    }

    function isGuestNickname(nick) {
      const n = String(nick || '').trim();
      return !n || n === '게스트' || n.startsWith('유동_');
    }

    // ================= 팀원 루틴 스냅샷 캐시 (날짜가 오늘인 것만 사용) =================
    function setMemberRoutineCache(nick, items, dateStr) {
      if (!nick) return;
      if (!window.memberRoutinesCache) window.memberRoutinesCache = {};
      window.memberRoutinesCache[nick] = {
        date: dateStr || getTodayStr(),
        items: Array.isArray(items) ? items : []
      };
    }

    function getMemberRoutineCache(nick) {
      const entry = window.memberRoutinesCache && window.memberRoutinesCache[nick];
      if (!entry || Array.isArray(entry)) return null;
      return entry.date === getTodayStr() ? entry.items : null;
    }

    // 멤버 상태 문구에서 한 줄 각오 접두어만 안전하게 추출 (각오 내 '·' 문자 보존, room.js / routine.js 공용)
    function extractMemberBioPrefix(statusText) {
      const raw = String(statusText || '').trim();
      if (!raw) return '';
      // 끝부분의 "· 4/4 루틴 완료" 또는 "4/4 완료" 패턴만 제거해 한 줄 각오 보존
      const cleaned = raw.replace(/\s*·?\s*\d+\s*\/\s*\d+\s*(?:루틴\s*)?완료\s*$/, '').trim();
      return cleaned ? `${cleaned} · ` : '';
    }

    function normalize6DigitCode(raw) {
      const digits = String(raw ?? '').replace(/^(?:y40|kw|kiwi)-/i, '').replace(/\D/g, '');
      return digits.length === 6 ? digits : '';
    }

    function generateNumeric6Code() {
      return String(Math.floor(100000 + Math.random() * 900000));
    }

    function getTodayStr() {
      return formatLocalDateKey(new Date());
    }

    function getWeekLabel(dateStr) {
      // 'YYYY-MM-DD'는 new Date()가 UTC로 해석하므로 로컬 날짜로 직접 생성
      const m = String(dateStr || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
      const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(dateStr);
      const firstDayOfMonth = new Date(d.getFullYear(), d.getMonth(), 1);
      const weekNum = Math.ceil((d.getDate() + firstDayOfMonth.getDay()) / 7);
      return `${d.getMonth() + 1}월 ${weekNum}주차`;
    }

    // ================= 고정 루틴 기간 메타 직렬화 (DB 스키마 변경 없이 완벽 동기화) =================
    const PERIOD_META_SENTINEL_ID = '__kiwi_period_meta__';

    function parseFixedRoutinesWithMeta(rawArr, fallbackPeriod = null) {
      if (!Array.isArray(rawArr)) {
        return { routines: [], period: fallbackPeriod || null };
      }
      let meta = null;
      const cleanRoutines = [];
      rawArr.forEach(item => {
        if (item && (item._type === 'period_meta' || item.id === PERIOD_META_SENTINEL_ID)) {
          meta = {
            label: String(item.label || '').trim(),
            startDate: String(item.startDate || '').trim(),
            endDate: String(item.endDate || '').trim(),
            autoReturn: item.autoReturn !== false
          };
        } else if (item && typeof item === 'object') {
          cleanRoutines.push(item);
        }
      });
      return {
        routines: cleanRoutines,
        period: meta || fallbackPeriod || null
      };
    }

    function serializeFixedRoutinesWithMeta(routinesArr, periodObj = null) {
      const clean = (Array.isArray(routinesArr) ? routinesArr : []).filter(
        item => item && item._type !== 'period_meta' && item.id !== PERIOD_META_SENTINEL_ID
      );
      if (periodObj && (periodObj.label || periodObj.startDate || periodObj.endDate)) {
        return [
          ...clean,
          {
            id: PERIOD_META_SENTINEL_ID,
            _type: 'period_meta',
            label: String(periodObj.label || '').trim(),
            startDate: String(periodObj.startDate || '').trim(),
            endDate: String(periodObj.endDate || '').trim(),
            autoReturn: periodObj.autoReturn !== false
          }
        ];
      }
      return clean;
    }

    function getFixedPeriodStatus(periodObj) {
      if (!periodObj || (!periodObj.label && !periodObj.startDate && !periodObj.endDate)) {
        return { hasPeriod: false, isExpired: false, isUpcoming: false, badgeText: '', rangeText: '' };
      }
      const today = getTodayStr();
      const s = periodObj.startDate || '';
      const e = periodObj.endDate || '';
      const shortDate = (d) => d ? d.slice(5).replace('-', '.') : '';
      let rangeText = '';
      if (s && e) rangeText = `${shortDate(s)}~${shortDate(e)}`;
      else if (s) rangeText = `${shortDate(s)}~`;
      else if (e) rangeText = `~${shortDate(e)}`;

      let badgeText = '';
      let isExpired = false;
      let isUpcoming = false;
      if (e) {
        const diffDays = Math.round((new Date(e + 'T00:00:00') - new Date(today + 'T00:00:00')) / 86400000);
        if (diffDays < 0) {
          isExpired = true;
          badgeText = '기간 종료';
        } else if (diffDays === 0) {
          badgeText = '오늘 마감';
        } else {
          badgeText = `D-${diffDays}`;
        }
      }
      if (s && today < s) {
        isUpcoming = true;
        const diffStart = Math.round((new Date(s + 'T00:00:00') - new Date(today + 'T00:00:00')) / 86400000);
        badgeText = diffStart > 0 ? `시작 D-${diffStart}` : '시작 예정';
      }
      return { hasPeriod: true, isExpired, isUpcoming, badgeText, rangeText };
    }

    // 예약해 둔 고정 기간의 시작일이 되면 한 번만 안내하고 화면을 고정 루틴으로 전환
    function checkFixedPeriodStart(notify = false) {
      if (isInLobbyHome || currentGroup.routineMode !== 'FIXED_GROUP' || !currentGroup.fixedPeriod) return;
      const p = currentGroup.fixedPeriod;
      if (!p.startDate || getFixedPeriodStatus(p).isUpcoming) return;
      const key = `y40_fixed_start_seen_${currentGroup.code}_${p.startDate}`;
      if (localStorage.getItem(key) === '1') return;
      safeSetLocalStorage(key, '1');
      if (getTodayStr() !== p.startDate) return; // 오래전에 시작된 기간은 조용히 표시만
      if (typeof applyLobbyOrRoomView === 'function') applyLobbyOrRoomView();
      if (typeof renderTodayRoutines === 'function') renderTodayRoutines();
      if (notify && typeof showToast === 'function') {
        showToast(`🔒 오늘부터 '${p.label || '고정 루틴 기간'}'이 시작되어 방장 공통 루틴으로 진행합니다!`);
      }
    }

    function checkAndHandleFixedPeriodExpiry(notify = false) {
      if (isInLobbyHome || currentGroup.routineMode !== 'FIXED_GROUP') return;
      checkFixedPeriodStart(notify);
      const p = currentGroup.fixedPeriod;
      if (!p || p.autoReturn === false) return;
      const st = getFixedPeriodStatus(p);
      if (!st.isExpired) return;
      currentGroup.routineMode = 'PERSONAL_SHARE';
      currentGroup.fixedPeriod = null;
      if (typeof isCurrentRoomHost === 'function' && isCurrentRoomHost() && typeof syncFixedRoutinesToSupabase === 'function') {
        syncFixedRoutinesToSupabase();
      } else if (typeof persistFixedGroupState === 'function') {
        persistFixedGroupState();
      }
      if (typeof upsertSavedRoom === 'function' && currentGroup.code) {
        upsertSavedRoom({ code: currentGroup.code, routineMode: 'PERSONAL_SHARE', fixedPeriod: null });
      }
      if (typeof applyLobbyOrRoomView === 'function') applyLobbyOrRoomView();
      if (typeof renderTodayRoutines === 'function') renderTodayRoutines();
      if (notify && typeof showToast === 'function') {
        showToast('✅ 고정 루틴 기간이 종료되어 개인 루틴 모드로 자동 복귀했습니다!');
      }
    }

    // ================= PLUS 멤버십 상태 및 방 인원 확장 동기화 헬퍼 =================
    let isPlusMember = localStorage.getItem('y40_is_plus') === 'true';

    function getMaxRoutinesLimit() {
      return isPlusMember ? Infinity : 5;
    }

    function getMaxRoomCapacity(groupObj = currentGroup) {
      if (isInLobbyHome) return isPlusMember ? 6 : 3;
      // 정원은 서버 입장 검사(checkRoomCapacityAvailable)와 동일하게 '방의 PLUS 플래그'만 기준으로 판단
      // (방장 개인 PLUS를 화면에서만 6명으로 표시하면 실제 입장은 3명에서 막히는 불일치가 생김)
      return Boolean(groupObj?.isPlus || groupObj?.is_plus) ? 6 : 3;
    }

    async function syncRoomPlusStatus(isPlusVal, targetRoom = currentGroup, silent = false) {
      const flag = Boolean(isPlusVal);
      if (targetRoom && targetRoom.code) {
        targetRoom.isPlus = flag;
        if (!isInLobbyHome && currentGroup.code === targetRoom.code) {
          currentGroup.isPlus = flag;
          safeSetLocalStorage('y40_group_is_plus', String(flag));
        }
        const savedIdx = savedRooms.findIndex(r => r.code === targetRoom.code);
        if (savedIdx >= 0) {
          savedRooms[savedIdx].isPlus = flag;
          safeSetLocalStorage('y40_saved_rooms', JSON.stringify(savedRooms));
        }
      }
      if (sb && targetRoom?.id) {
        try {
          const { error } = await sb.from('groups').update({ is_plus: flag }).eq('id', targetRoom.id);
          if (error) {
            console.warn('방 PLUS 상태 DB 동기화 오류:', error.message);
            if (!silent) showToast('⚠️ 서버 방 정원 동기화 중 오류가 발생했습니다. 다시 시도해 주세요.');
            return false;
          }
        } catch (e) {
          console.warn('방 PLUS 동기화 예외:', e);
          return false;
        }
      } else if (sb && targetRoom?.code) {
        try {
          const { error } = await sb.from('groups').update({ is_plus: flag }).eq('invite_code', targetRoom.code);
          if (error) {
            console.warn('방 PLUS 상태 DB 동기화 오류:', error.message);
            if (!silent) showToast('⚠️ 서버 방 정원 동기화 중 오류가 발생했습니다. 다시 시도해 주세요.');
            return false;
          }
        } catch (e) {
          console.warn('방 PLUS 동기화 예외:', e);
          return false;
        }
      }
      if (activeRoomChannel && !isInLobbyHome && targetRoom?.code === currentGroup.code) {
        try {
          activeRoomChannel.send({
            type: 'broadcast',
            event: 'room_plus_updated',
            payload: { isPlus: flag, by: currentMember.nickname || '' }
          });
        } catch (e) {}
      }
      return true;
    }

    async function syncAllHostedRoomsPlusStatus(isPlusVal) {
      const flag = Boolean(isPlusVal);
      const myNick = (currentMember.nickname || '').trim();
      // 1) 로그인 계정 dc_users.is_plus 동기화
      if (sb && myNick && myNick !== '게스트' && !myNick.startsWith('유동_')) {
        try {
          await sb.from('dc_users').update({ is_plus: flag, updated_at: new Date().toISOString() }).eq('nickname', myNick);
        } catch (e) {}
      }
      // 2) 내가 방장인 모든 방의 정원 상태 동기화
      //    기기에 저장된 방 목록의 방장 정보가 오래됐거나 비어 있으면 일부 방이 빠지므로
      //    서버에서 '방장 = 나'인 방을 직접 찾아 한 번에 갱신
      const updatedCodes = new Set();
      if (sb && myNick && !isGuestNickname(myNick)) {
        try {
          const { data: rows, error } = await sb
            .from('groups')
            .update({ is_plus: flag })
            .eq('host_nickname', myNick)
            .select('id, invite_code');
          if (!error && Array.isArray(rows)) {
            rows.forEach(r => updatedCodes.add(r.invite_code));
          }
        } catch (e) {}
      }
      if (Array.isArray(savedRooms)) {
        for (const room of savedRooms) {
          const hostNick = (room.hostNickname || '').trim();
          const isMine = updatedCodes.has(room.code) || (myNick && hostNick === myNick);
          if (!isMine) continue;
          if (updatedCodes.has(room.code)) {
            room.isPlus = flag;
          } else {
            await syncRoomPlusStatus(flag, room, true); // 서버 일괄 갱신에서 빠진 방(로컬 모드 등)만 개별 처리
          }
          updatedCodes.add(room.code);
        }
        safeSetLocalStorage('y40_saved_rooms', JSON.stringify(savedRooms));
      }
      // 3) 현재 입장 중인 방이 내가 방장인 방이면 화면·다른 멤버에게 즉시 반영
      if (!isInLobbyHome && currentGroup.code && typeof isCurrentRoomHost === 'function' && isCurrentRoomHost()) {
        currentGroup.isPlus = flag;
        safeSetLocalStorage('y40_group_is_plus', String(flag));
        if (activeRoomChannel) {
          try {
            activeRoomChannel.send({ type: 'broadcast', event: 'room_plus_updated', payload: { isPlus: flag, by: currentMember.nickname || '' } });
          } catch (e) {}
        }
        updatedCodes.add(currentGroup.code);
        if (typeof renderGroupMembers === 'function') renderGroupMembers();
      }
      if (typeof renderSavedRoomsLobby === 'function') renderSavedRoomsLobby();
      return updatedCodes.size;
    }

    async function applyMyPlusToCurrentRoom() {
      if (isInLobbyHome || !currentGroup.code) return;
      if (!isCurrentRoomHost()) {
        showToast('👑 방 정원 확장은 방장만 적용할 수 있어요. 방장에게 요청해 주세요!');
        return;
      }
      if (!isPlusMember) {
        openPlusUpsellModal(
          '그룹 방 정원 3명 → 6명 확장',
          '월 1,900원 키위루틴 PLUS를 구독하면\n현재 방의 최대 인원이 6명으로 즉시 확장됩니다.'
        );
        return;
      }
      const ok = await syncRoomPlusStatus(true, currentGroup, false);
      if (ok) {
        renderGroupMembers();
        if (typeof renderRoomManageModalContent === 'function') renderRoomManageModalContent();
        if (typeof renderRoomInviteFriendsList === 'function') renderRoomInviteFriendsList();
        showToast('👑 이 방의 정원이 PLUS 최대 6명으로 확장되었습니다!');
      }
    }

    function updatePlusUI() {
      const badge = document.getElementById('header-plus-badge');
      const statusPill = document.getElementById('plus-status-pill');
      const mainBtn = document.getElementById('plus-subscribe-main-btn');
      const marketBannerText = document.getElementById('market-plus-banner-text');
      const marketBannerBtn = document.getElementById('market-plus-banner-btn');
      const hasRoomPlus = !isInLobbyHome && Boolean(currentGroup.isPlus);
      if (isPlusMember) {
        if (badge) badge.classList.remove('hidden');
        if (statusPill) {
          statusPill.textContent = '✨ PLUS 구독중 (무제한)';
          statusPill.className = 'text-[11px] font-extrabold text-[#1B500B] bg-[#D9F0B8] border border-[#B8D990] px-2.5 py-1 rounded-full';
        }
        if (mainBtn) {
          mainBtn.textContent = '✅ 키위루틴 PLUS 이용중 (해지하기)';
          mainBtn.className = 'w-full py-3 bg-[#DCEFC4] hover:bg-[#CBE5AA] border border-[#C2DEA2] text-[#142F10] font-extrabold text-xs rounded-2xl transition';
          mainBtn.onclick = cancelPlusMembership;
        }
        if (marketBannerText) marketBannerText.textContent = 'PLUS 혜택 적용 중 · 모든 무료/유료 루틴을 제한 없이 가져올 수 있습니다!';
        if (marketBannerBtn) marketBannerBtn.classList.add('hidden');
      } else {
        if (badge) badge.classList.toggle('hidden', !hasRoomPlus);
        if (statusPill) {
          statusPill.textContent = '현재: 무료 플랜';
          statusPill.className = 'text-[11px] font-bold text-[#2B4724] bg-[#DCEFC4] border border-[#C2DEA2] px-2.5 py-1 rounded-full';
        }
        if (mainBtn) {
          mainBtn.textContent = '월 1,900원으로 키위루틴 PLUS 시작하기 🥝';
          mainBtn.className = 'accent-btn w-full py-3.5 font-extrabold text-xs rounded-2xl shadow-lg';
          mainBtn.onclick = activatePlusMembership;
        }
        if (marketBannerText) marketBannerText.textContent = '월 1,900원으로 모든 유료 프리미엄 루틴을 제한 없이 잠금 해제하세요!';
        if (marketBannerBtn) marketBannerBtn.classList.remove('hidden');
      }
      renderTodayRoutines();
      renderMarketList(currentMarketCat);
      renderGroupMembers();
      if (typeof renderRoomInviteFriendsList === 'function') {
        const sheet = document.getElementById('room-invite-bottom-sheet');
        if (sheet && !sheet.classList.contains('hidden')) renderRoomInviteFriendsList();
      }
    }

    async function activatePlusMembership() {
      isPlusMember = true;
      safeSetLocalStorage('y40_is_plus', 'true');
      const upgradedCount = await syncAllHostedRoomsPlusStatus(true);
      saveAccountToLocalRegistry();
      updatePlusUI();
      if (upgradedCount > 0) {
        showToast(`🎉 키위루틴 PLUS 활성화 완료! 방 정원이 최대 6명으로 확장되었습니다.`);
      } else {
        showToast('🎉 키위루틴 PLUS가 활성화되었습니다! 계획 무제한 · 유료 루틴 · 방 정원 6명 확장!');
      }
      const manageModal = document.getElementById('room-manage-modal');
      if (manageModal && !manageModal.classList.contains('hidden') && typeof renderRoomManageModalContent === 'function') {
        renderRoomManageModalContent();
      }
    }

    async function cancelPlusMembership() {
      isPlusMember = false;
      safeSetLocalStorage('y40_is_plus', 'false');
      await syncAllHostedRoomsPlusStatus(false);
      saveAccountToLocalRegistry();
      updatePlusUI();
      showToast('무료 플랜으로 전환되었습니다.');
    }

    function openPlusUpsellModal(title, desc) {
      const titleEl = document.getElementById('upsell-modal-title');
      const descEl = document.getElementById('upsell-modal-desc');
      const modalEl = document.getElementById('plus-upsell-modal');
      if (titleEl) titleEl.textContent = title;
      if (descEl) descEl.innerHTML = escapeHtml(desc).replace(/\n/g, '<br/>');
      if (modalEl) modalEl.classList.remove('hidden');
      if (typeof lucide !== 'undefined') lucide.createIcons();
    }

    function closePlusUpsellModal() {
      const modalEl = document.getElementById('plus-upsell-modal');
      if (modalEl) modalEl.classList.add('hidden');
    }

    async function confirmUpsellUpgrade() {
      closePlusUpsellModal();
      await activatePlusMembership();
      // 방 정원 확장은 방장 권한과 일치시킴 (방장인 방만 즉시 6명 적용)
      if (!isInLobbyHome && currentGroup.code && !currentGroup.isPlus && isCurrentRoomHost()) {
        await syncRoomPlusStatus(true, currentGroup, true);
        renderGroupMembers();
        if (typeof renderRoomManageModalContent === 'function') renderRoomManageModalContent();
      }
    }

    // ================= 홈(로비) vs 활성 방 전환 & 내가 참여한 방 목록 자동 저장 =================
    let isInLobbyHome = true;
    safeSetLocalStorage('y40_in_lobby', 'true');
    const storedRawCode = localStorage.getItem('y40_invite_code');
    const initialCode = normalize6DigitCode(storedRawCode) || '';
    const _storedFixedParsed = parseFixedRoutinesWithMeta(
      readStoredJson('y40_group_fixed_routines', []),
      readStoredJson('y40_group_fixed_period', null)
    );
    let currentGroup = {
      id: localStorage.getItem('y40_group_id') || null,
      name: localStorage.getItem('y40_group_name') || '홈 · 내 루틴 라운지',
      code: initialCode,
      avatar: localStorage.getItem('y40_group_avatar') || '🥝',
      isPlus: localStorage.getItem('y40_group_is_plus') === 'true',
      routineMode: localStorage.getItem('y40_group_mode') || 'PERSONAL_SHARE',
      hostNickname: localStorage.getItem('y40_group_host') || '',
      fixedRoutines: _storedFixedParsed.routines,
      fixedPeriod: _storedFixedParsed.period,
      kickedUsers: readStoredJson('y40_group_kicked_users', []),
      weeklyCouponLimit: sanitizeWeeklyCouponLimit(localStorage.getItem('y40_group_weekly_coupon_limit'), 2)
    };

    function getRoomAvatarMap() {
      return readStoredJson('y40_room_avatars', {});
    }

    function saveRoomAvatarToMap(code, avatarVal) {
      if (!code) return;
      const map = getRoomAvatarMap();
      map[code] = avatarVal || '🥝';
      safeSetLocalStorage('y40_room_avatars', JSON.stringify(map));
    }

    function getRoomAvatar(code, fallback = '🥝') {
      const map = getRoomAvatarMap();
      const val = (code && map[code]) ? map[code] : (fallback || '🥝');
      return val === '🎯' ? '🥝' : val;
    }

    function renderRoomAvatarInnerHtml(rawAvatar) {
      const safeVal = (rawAvatar === '🎯' || !rawAvatar) ? '🥝' : rawAvatar;
      const parsed = parseAvatarDisplay(safeVal, '🥝');
      if (parsed.isImage) {
        return `<img src="${escapeHtml(parsed.src)}" alt="방 이미지" class="w-full h-full object-cover" />`;
      }
      return `<span>${escapeHtml(parsed.emoji || '🥝')}</span>`;
    }

    // 그룹 고정 방에서 내 개인별 오늘 인증/체크 상태만 별도 보관 (개인루틴과 완전히 분리)
    let groupMemberChecks = readStoredJson('y40_group_member_checks', {});
    // 30일 지난 고정 방 체크 기록 정리 (저장 공간 누적 방지)
    (function pruneOldGroupMemberChecks() {
      const cutoff = new Date();
      cutoff.setDate(cutoff.getDate() - 30);
      const cutoffStr = formatLocalDateKey(cutoff);
      let changed = false;
      Object.keys(groupMemberChecks).forEach(code => {
        const byDate = groupMemberChecks[code];
        if (!byDate || typeof byDate !== 'object') { delete groupMemberChecks[code]; changed = true; return; }
        Object.keys(byDate).forEach(d => { if (d < cutoffStr) { delete byDate[d]; changed = true; } });
      });
      if (changed) safeSetLocalStorage('y40_group_member_checks', JSON.stringify(groupMemberChecks));
    })();

    function getYesterdayStr() {
      const d = new Date();
      d.setDate(d.getDate() - 1);
      return formatLocalDateKey(d);
    }

    // 고정 방 루틴의 '내 연속 달성일' 계산: 어제 완료했다면 어제 연속일, 아니면 0
    function getFixedRoutineStreakBase(roomCode, routineId) {
      const y = getYesterdayStr();
      const chk = groupMemberChecks[roomCode]?.[y]?.[String(routineId)];
      return chk && chk.completed ? Math.max(1, Number(chk.streak) || 1) : 0;
    }

    // 개인 루틴 연속일 표시값: 마지막 완료일이 오늘/어제가 아니면 끊긴 것으로 0 처리
    function getDisplayStreak(r) {
      if (!r) return 0;
      const s = Math.max(0, Number(r.streak) || 0);
      if (r.lastDoneDate === undefined) return s; // 구버전 데이터(완료일 기록 없음)는 기존 값 유지
      if (!r.lastDoneDate) return 0;
      const today = getTodayStr();
      return (r.lastDoneDate === today || r.lastDoneDate === getYesterdayStr()) ? s : 0;
    }

    // 개인 루틴 완료/취소 시 연속일 갱신 (하루 1회만 증가, 취소 시 이전 값 복원)
    function applyRoutineCompletionStreak(r) {
      const today = getTodayStr();
      if (r.lastDoneDate === today) return;
      r.prevStreak = Math.max(0, Number(r.streak) || 0);
      r.prevLastDoneDate = r.lastDoneDate === undefined ? null : r.lastDoneDate;
      if (r.lastDoneDate === undefined) {
        r.streak = r.prevStreak + 1;
      } else {
        r.streak = r.lastDoneDate === getYesterdayStr() ? r.prevStreak + 1 : 1;
      }
      r.lastDoneDate = today;
    }

    function revertRoutineCompletionStreak(r) {
      if (r.lastDoneDate !== getTodayStr()) return;
      r.streak = Math.max(0, Number(r.prevStreak) || 0);
      r.lastDoneDate = r.prevLastDoneDate || null;
      delete r.prevStreak;
      delete r.prevLastDoneDate;
    }

    // 고정 루틴이 '지금' 적용 중인지: 시작일이 미래면(예약) 그때까지는 각자 개인 루틴으로 진행
    function isFixedRoutineActiveNow(groupObj = currentGroup) {
      if (!groupObj || groupObj.routineMode !== 'FIXED_GROUP') return false;
      const st = getFixedPeriodStatus(groupObj.fixedPeriod);
      if (st.isUpcoming) return false;
      if (st.isExpired && groupObj.fixedPeriod && groupObj.fixedPeriod.autoReturn !== false) return false;
      return true;
    }

    function isFixedRoutineScheduled(groupObj = currentGroup) {
      return Boolean(groupObj && groupObj.routineMode === 'FIXED_GROUP' && getFixedPeriodStatus(groupObj.fixedPeriod).isUpcoming);
    }

    function isViewingFixedGroupRoom() {
      return !isInLobbyHome && isFixedRoutineActiveNow(currentGroup);
    }

    function isCurrentRoomHost() {
      if (isInLobbyHome) return true;
      const myNick = (currentMember.nickname || '').trim();
      const hostNick = (currentGroup.hostNickname || '').trim();
      if (!hostNick) return false;
      return myNick === hostNick;
    }

    const ALL_WEEKDAYS = [0, 1, 2, 3, 4, 5, 6];
    const DAY_LABELS_KO = ['일', '월', '화', '수', '목', '금', '토'];

    function isRoutineActiveToday(r) {
      if (!Array.isArray(r.days) || r.days.length === 0) return true;
      const todayDay = new Date().getDay();
      return r.days.includes(todayDay);
    }

    function formatRoutineDaysBadge(days) {
      if (!Array.isArray(days) || days.length === 0 || days.length === 7) return '매일';
      const sorted = [...days].sort((a, b) => (a === 0 ? 7 : a) - (b === 0 ? 7 : b));
      if (sorted.join(',') === '1,2,3,4,5') return '평일';
      if (sorted.join(',') === '6,0') return '주말';
      return sorted.map(d => DAY_LABELS_KO[d]).join('·');
    }

    // ================= 24시간제 시간 파싱, 중복 감지 및 자동 정렬 유틸리티 =================
    function parseRoutineStartMinutes(timeStr) {
      const str = String(timeStr || '09:00').trim();
      const match = str.match(/(\d{1,2}):(\d{2})/);
      if (!match) return 9 * 60;
      const h = Math.min(23, Math.max(0, parseInt(match[1], 10)));
      const m = Math.min(59, Math.max(0, parseInt(match[2], 10)));
      return h * 60 + m;
    }

    function parseRoutineTimeRange(timeStr) {
      const str = String(timeStr || '09:00').trim();
      const matches = [...str.matchAll(/(\d{1,2}):(\d{2})/g)];
      if (matches.length === 0) {
        return { startHour: '09', startMin: '00', endHour: '', endMin: '' };
      }
      const startHour = String(Math.min(23, Math.max(0, parseInt(matches[0][1], 10)))).padStart(2, '0');
      const startMin = String(Math.min(59, Math.max(0, parseInt(matches[0][2], 10)))).padStart(2, '0');
      if (matches.length >= 2) {
        const endHour = String(Math.min(23, Math.max(0, parseInt(matches[1][1], 10)))).padStart(2, '0');
        const endMin = String(Math.min(59, Math.max(0, parseInt(matches[1][2], 10)))).padStart(2, '0');
        return { startHour, startMin, endHour, endMin };
      }
      return { startHour, startMin, endHour: '', endMin: '' };
    }

    function parseRoutineStartEndMinutes(timeStr) {
      const parsed = parseRoutineTimeRange(timeStr);
      const start = parseInt(parsed.startHour, 10) * 60 + parseInt(parsed.startMin, 10);
      if (parsed.endHour !== '' && parsed.endMin !== '') {
        let end = parseInt(parsed.endHour, 10) * 60 + parseInt(parsed.endMin, 10);
        if (end <= start) end += 24 * 60; // 자정 넘김 처리
        return { start, end, duration: Math.max(10, end - start) };
      }
      return { start, end: start + 30, duration: 30 };
    }

    function formatMinutesToHHMM(mins) {
      const wrapped = ((Math.round(mins) % 1440) + 1440) % 1440;
      const h = String(Math.floor(wrapped / 60)).padStart(2, '0');
      const m = String(wrapped % 60).padStart(2, '0');
      return `${h}:${m}`;
    }

    function shareAnyWeekday(daysA, daysB) {
      const a = (Array.isArray(daysA) && daysA.length > 0) ? daysA : ALL_WEEKDAYS;
      const b = (Array.isArray(daysB) && daysB.length > 0) ? daysB : ALL_WEEKDAYS;
      return a.some(d => b.includes(d));
    }

    function getTimeOverlapMinutes(timeStrA, timeStrB) {
      const a = parseRoutineStartEndMinutes(timeStrA);
      const b = parseRoutineStartEndMinutes(timeStrB);
      const overlap1 = Math.min(a.end, b.end) - Math.max(a.start, b.start);
      // 자정 넘김 케이스 비교 (24시간 보정)
      const overlap2 = Math.min(a.end + 1440, b.end) - Math.max(a.start + 1440, b.start);
      const overlap3 = Math.min(a.end, b.end + 1440) - Math.max(a.start, b.start + 1440);
      return Math.max(0, overlap1, overlap2, overlap3);
    }

    function sortRoutinesByTime(list) {
      if (!Array.isArray(list)) return [];
      return [...list].sort((a, b) => {
        const diff = parseRoutineStartMinutes(a.time) - parseRoutineStartMinutes(b.time);
        if (diff !== 0) return diff;
        return String(a.id || '').localeCompare(String(b.id || ''));
      });
    }

    function getActiveRoutinesList() {
      if (!isViewingFixedGroupRoom()) {
        return sortRoutinesByTime(routines.filter(isRoutineActiveToday));
      }
      const today = getTodayStr();
      const roomChecks = (groupMemberChecks[currentGroup.code] && groupMemberChecks[currentGroup.code][today]) || {};
      const cleanFixed = (currentGroup.fixedRoutines || []).filter(
        fr => fr && fr._type !== 'period_meta' && fr.id !== PERIOD_META_SENTINEL_ID
      );
      return sortRoutinesByTime(cleanFixed.filter(isRoutineActiveToday)).map(fr => {
        const chk = roomChecks[String(fr.id)] || {};
        return {
          ...fr,
          completed: !!chk.completed,
          restProtected: !!chk.restProtected,
          verifyMethod: chk.verifyMethod || null,
          // 내 연속일: 오늘 완료했으면 오늘 기록, 아니면 어제까지 이어진 연속일
          streak: chk.completed ? (Number(chk.streak) || 1) : getFixedRoutineStreakBase(currentGroup.code, fr.id)
        };
      });
    }

    function persistFixedGroupState() {
      safeSetLocalStorage('y40_group_mode', currentGroup.routineMode || 'PERSONAL_SHARE');
      safeSetLocalStorage('y40_group_host', currentGroup.hostNickname || '');
      safeSetLocalStorage('y40_group_is_plus', String(Boolean(currentGroup.isPlus)));
      safeSetLocalStorage('y40_group_fixed_routines', JSON.stringify(currentGroup.fixedRoutines || []));
      safeSetLocalStorage('y40_group_fixed_period', JSON.stringify(currentGroup.fixedPeriod || null));
      safeSetLocalStorage('y40_group_member_checks', JSON.stringify(groupMemberChecks));
    }

    let savedRooms = readStoredJson('y40_saved_rooms', []);
    if (savedRooms.length === 1 && savedRooms[0].code === '202601' && !savedRooms[0].id) {
      savedRooms = [];
      safeSetLocalStorage('y40_saved_rooms', JSON.stringify(savedRooms));
    }

    let currentMember = {
      id: localStorage.getItem('y40_member_id') || null,
      dcUserId: localStorage.getItem('y40_dc_user_id') || null,
      nickname: localStorage.getItem('y40_nickname') || '',
      password: localStorage.getItem('y40_password') || '',
      avatar: localStorage.getItem('y40_avatar') || '🙋🏻‍♂️',
      photoUrl: localStorage.getItem('y40_photo_url') || '',
      bio: localStorage.getItem('y40_bio') || ''
    };
    let activeRoomChannel = null;

    function upsertSavedRoom(roomObj) {
      if (!roomObj || !roomObj.code) return;
      const idx = savedRooms.findIndex(r => r.code === roomObj.code);
      const prev = idx >= 0 ? savedRooms[idx] : {};
      const resolvedAvatar = roomObj.avatar || prev.avatar || getRoomAvatar(roomObj.code, '🥝');
      saveRoomAvatarToMap(roomObj.code, resolvedAvatar);
      const parsedFixed = roomObj.fixedRoutines !== undefined
        ? parseFixedRoutinesWithMeta(roomObj.fixedRoutines, roomObj.fixedPeriod !== undefined ? roomObj.fixedPeriod : prev.fixedPeriod)
        : { routines: prev.fixedRoutines || [], period: roomObj.fixedPeriod !== undefined ? roomObj.fixedPeriod : (prev.fixedPeriod || null) };
      const entry = {
        code: roomObj.code,
        name: roomObj.name || prev.name || `그룹 (${roomObj.code})`,
        avatar: resolvedAvatar,
        id: roomObj.id || prev.id || null,
        memberId: roomObj.memberId !== undefined ? roomObj.memberId : (prev.memberId || null),
        isPlus: roomObj.isPlus !== undefined ? Boolean(roomObj.isPlus) : Boolean(prev.isPlus),
        routineMode: roomObj.routineMode || prev.routineMode || 'PERSONAL_SHARE',
        hostNickname: roomObj.hostNickname !== undefined ? roomObj.hostNickname : (prev.hostNickname || ''),
        fixedRoutines: parsedFixed.routines,
        fixedPeriod: parsedFixed.period,
        weeklyCouponLimit: roomObj.weeklyCouponLimit !== undefined
          ? Math.min(7, Math.max(0, Number(roomObj.weeklyCouponLimit)))
          : (prev.weeklyCouponLimit !== undefined ? prev.weeklyCouponLimit : 2),
        lastVisited: new Date().toISOString()
      };
      if (idx >= 0) {
        savedRooms[idx] = entry;
      } else {
        savedRooms.unshift(entry);
      }
      safeSetLocalStorage('y40_saved_rooms', JSON.stringify(savedRooms));
      saveAccountToLocalRegistry();
      renderSavedRoomsLobby();
    }

    // 방 전환·퇴장 시 이전 방의 멤버/피드/차단 목록/폴링이 다음 방에 섞이지 않도록 초기화
    function resetRoomScopedState() {
      membersList = [];
      liveFeeds = [];
      selectedPeerMember = null;
      currentGroup.kickedUsers = [];
      safeSetLocalStorage('y40_group_kicked_users', '[]');
      if (window.groupSyncIntervalId) {
        clearInterval(window.groupSyncIntervalId);
        window.groupSyncIntervalId = null;
      }
      if (activeRoomChannel && sb) {
        try { sb.removeChannel(activeRoomChannel); } catch (e) {}
      }
      activeRoomChannel = null;
      if (typeof manageRoomDraftDirty !== 'undefined') manageRoomDraftDirty = false;
    }

    // 목록에서 방 나가기: 서버 멤버 기록까지 정리해야 정원 자리가 비워짐 (방장이면 다음 멤버에게 자동 위임)
    async function removeSavedRoom(code, event) {
      if (event) event.stopPropagation();
      const room = savedRooms.find(r => r.code === code);
      if (!room) return;
      const ok = window.confirm(`[${room.name || code}] 방에서 나갈까요?\n멤버 목록에서 빠지고, 다시 들어오려면 초대코드가 필요합니다.`);
      if (!ok) return;
      const myNick = (currentMember.nickname || '').trim();
      let serverCleanupFailed = false;
      if (sb && room.id && myNick) {
        try {
          const { error: delErr } = await sb.from('group_members').delete().eq('group_id', room.id).eq('nickname', myNick);
          if (delErr) serverCleanupFailed = true;
          const { data: g } = await sb.from('groups').select('host_nickname').eq('id', room.id).maybeSingle();
          if (g && (g.host_nickname || '').trim() === myNick) {
            const { data: rest } = await sb.from('group_members').select('nickname').eq('group_id', room.id).order('created_at', { ascending: true });
            const nextHost = (rest || []).map(m => (m.nickname || '').trim()).find(n => n && n !== myNick);
            if (nextHost) {
              await sb.from('groups').update({ host_nickname: nextHost }).eq('id', room.id).eq('host_nickname', myNick);
            }
          }
        } catch (e) {
          serverCleanupFailed = true;
        }
      }
      if (!isInLobbyHome && currentGroup.code === code) {
        goToLobbyHome(true);
      }
      savedRooms = savedRooms.filter(r => r.code !== code);
      safeSetLocalStorage('y40_saved_rooms', JSON.stringify(savedRooms));
      saveAccountToLocalRegistry();
      renderSavedRoomsLobby();
      updateHeaderUI();
      showToast(serverCleanupFailed
        ? `⚠️ 방(${code})을 목록에서 제거했지만 서버 정리에 실패했습니다. 네트워크 확인 후 다시 시도해 주세요.`
        : `🚪 방(${code})에서 나왔습니다.`);
    }

    function goToLobbyHome(silent = false) {
      isInLobbyHome = true;
      safeSetLocalStorage('y40_in_lobby', 'true');
      resetRoomScopedState();
      applyLobbyOrRoomView();
      renderTodayRoutines();
      renderSavedRoomsLobby();
      if (!silent) showToast('🏠 홈 화면(내 원래 개인 루틴)으로 복귀했습니다.');
    }

    async function enterSavedRoom(code) {
      const target = savedRooms.find(r => r.code === code);
      resetRoomScopedState();
      isInLobbyHome = false;
      safeSetLocalStorage('y40_in_lobby', 'false');
      currentGroup.code = code;
      currentGroup.name = target?.name || `그룹 (${code})`;
      currentGroup.avatar = target?.avatar || getRoomAvatar(code, '🥝');
      currentGroup.id = target?.id || null;
      currentGroup.isPlus = Boolean(target?.isPlus);
      currentGroup.routineMode = target?.routineMode || 'PERSONAL_SHARE';
      currentGroup.hostNickname = target?.hostNickname || '';
      const parsedFixed = parseFixedRoutinesWithMeta(target?.fixedRoutines || [], target?.fixedPeriod || null);
      currentGroup.fixedRoutines = parsedFixed.routines;
      currentGroup.fixedPeriod = parsedFixed.period;
      currentGroup.weeklyCouponLimit = sanitizeWeeklyCouponLimit(target?.weeklyCouponLimit, 2);
      currentMember.id = (target?.memberId && target.memberId !== 'local-me') ? target.memberId : null;
      safeSetLocalStorage('y40_invite_code', currentGroup.code);
      safeSetLocalStorage('y40_group_name', currentGroup.name);
      safeSetLocalStorage('y40_group_avatar', currentGroup.avatar);
      persistFixedGroupState();
      if (currentGroup.id) safeSetLocalStorage('y40_group_id', currentGroup.id);
      else localStorage.removeItem('y40_group_id');
      if (currentMember.id) safeSetLocalStorage('y40_member_id', currentMember.id);
      else localStorage.removeItem('y40_member_id');
      applyLobbyOrRoomView();
      renderTodayRoutines();
      const entered = await initRealtimeGroup();
      if (entered !== false) showToast(`🚪 [${currentGroup.name}] 방에 입장했습니다!`);
    }

    function renderRoomModeStatusBar() {
      const bar = document.getElementById('room-mode-status-bar');
      if (!bar) return;
      if (isInLobbyHome) {
        bar.classList.add('hidden');
        return;
      }
      bar.classList.remove('hidden');
      const isFixed = isViewingFixedGroupRoom();
      const isScheduled = isFixedRoutineScheduled(currentGroup);
      const amIHost = isCurrentRoomHost();
      const pStatus = getFixedPeriodStatus(currentGroup.fixedPeriod);
      const hostChip = amIHost
        ? '<span class="text-[9.5px] font-extrabold bg-[#142F10] text-[#BEF264] px-1.5 py-0.5 rounded-full ml-1 align-middle">👑 내가 방장</span>'
        : '';
      const periodLabel = escapeHtml(currentGroup.fixedPeriod?.label || '고정 루틴 기간');

      if (isFixed) {
        const periodDetail = pStatus.hasPeriod
          ? `${pStatus.rangeText ? `${escapeHtml(pStatus.rangeText)} ` : ''}${pStatus.badgeText ? `<span class="bg-[#84CC16] text-[#142F10] px-1.5 py-0.5 rounded-full text-[9.5px] font-extrabold">${escapeHtml(pStatus.badgeText)}</span>` : ''}`
          : '기간 없이 계속 진행';
        bar.className = 'rounded-2xl px-3 py-2.5 bg-[#EBF6DC] border border-[#C8E2AA] text-[#142F10] flex items-center justify-between gap-2 shadow-sm';
        bar.innerHTML = `
          <div class="min-w-0">
            <p class="text-[12.5px] font-extrabold leading-snug break-keep text-pretty">🔒 ${periodLabel}${hostChip}</p>
            <p class="text-[11px] text-[#2B4724] mt-0.5 leading-snug break-keep text-pretty">방장 공통 루틴으로 진행 중 · ${periodDetail}</p>
          </div>
          ${amIHost ? `<button type="button" onclick="openRoomManageModal('mode')" class="px-2.5 py-1.5 bg-white hover:bg-[#F7FEE7] border border-[#C8E2AA] text-[#142F10] text-[11px] font-extrabold rounded-xl shrink-0 transition">기간 변경</button>` : ''}
        `;
      } else if (isScheduled) {
        const startShort = (currentGroup.fixedPeriod?.startDate || '').slice(5).replace('-', '.');
        bar.className = 'rounded-2xl px-3 py-2.5 bg-amber-50 border border-amber-200 text-[#142F10] flex items-center justify-between gap-2';
        bar.innerHTML = `
          <div class="min-w-0">
            <p class="text-[12.5px] font-extrabold leading-snug break-keep text-pretty">👤 지금은 각자 개인 루틴 진행 중${hostChip}</p>
            <p class="text-[11px] text-amber-900 mt-0.5 leading-snug break-keep text-pretty">⏳ ${startShort}부터 '${periodLabel}' 고정 루틴으로 자동 전환 (${escapeHtml(pStatus.badgeText)})</p>
          </div>
          ${amIHost ? `<button type="button" onclick="openRoomManageModal('mode')" class="px-2.5 py-1.5 bg-white border border-amber-200 text-[#142F10] text-[11px] font-extrabold rounded-xl shrink-0 transition">예약 수정</button>` : ''}
        `;
      } else {
        bar.className = 'rounded-2xl px-3 py-2.5 bg-white border border-black/[0.08] flex items-center justify-between gap-2';
        bar.innerHTML = `
          <div class="min-w-0">
            <p class="text-[12.5px] font-extrabold text-[#142F10] leading-snug break-keep">👤 개인 루틴 자유 진행 중${hostChip}</p>
            <p class="text-[11px] text-[#2B4724] mt-0.5 leading-snug break-keep text-pretty">각자 루틴을 실천하고 달성률을 공유해요.${amIHost ? ' 시험 기간처럼 함께 집중할 때는 고정 루틴으로 바꿀 수 있어요.' : ''}</p>
          </div>
          ${amIHost ? `<button type="button" onclick="openRoomManageModal('mode')" class="px-2.5 py-1.5 bg-[#EBF6DC] hover:bg-[#DFEFCA] text-[#142F10] text-[11px] font-extrabold rounded-xl shrink-0 transition">🔒 기간 고정</button>` : ''}
        `;
      }
    }

    function applyLobbyOrRoomView() {
      const lobbySec = document.getElementById('home-lobby-section');
      const roomSec = document.getElementById('active-room-section');
      const headerHomeBtn = document.getElementById('header-home-btn');
      const headerBrandIcon = document.getElementById('header-brand-icon');
      const headerRoomAvatar = document.getElementById('header-room-avatar-box');
      const routineHomeBtn = document.getElementById('routine-section-home-btn');
      const dashSub = document.getElementById('dashboard-subtitle-text');
      const modeBadge = document.getElementById('header-room-mode-badge');
      const secHeading = document.getElementById('routine-section-heading');
      const addRoutineBtn = document.getElementById('add-routine-action-btn');
      const soloBox = document.getElementById('solo-progress-box');
      const splitBox = document.getElementById('split-group-progress-box');
      if (isInLobbyHome) {
        if (soloBox) soloBox.classList.remove('hidden');
        if (splitBox) splitBox.classList.add('hidden');
        if (lobbySec) lobbySec.classList.remove('hidden');
        if (roomSec) roomSec.classList.add('hidden');
        if (headerHomeBtn) headerHomeBtn.classList.add('hidden');
        if (headerRoomAvatar) headerRoomAvatar.classList.add('hidden');
        if (headerBrandIcon) headerBrandIcon.classList.remove('hidden');
        if (routineHomeBtn) routineHomeBtn.classList.add('hidden');
        if (modeBadge) modeBadge.classList.add('hidden');
        if (secHeading) secHeading.textContent = '나의 오늘 루틴';
        if (addRoutineBtn) addRoutineBtn.classList.remove('hidden');
        if (dashSub) {
          dashSub.classList.remove('hidden');
          dashSub.textContent = '나만의 핵심 루틴을 관리하고, 아래 참여 중인 그룹 방을 선택해 입장하세요.';
        }
      } else {
        if (soloBox) soloBox.classList.add('hidden');
        if (splitBox) splitBox.classList.remove('hidden');
        if (lobbySec) lobbySec.classList.add('hidden');
        if (roomSec) roomSec.classList.remove('hidden');
        if (headerHomeBtn) headerHomeBtn.classList.remove('hidden');
        if (headerBrandIcon) headerBrandIcon.classList.add('hidden');
        if (headerRoomAvatar) {
          headerRoomAvatar.classList.remove('hidden');
          headerRoomAvatar.innerHTML = renderRoomAvatarInnerHtml(currentGroup.avatar);
        }
        if (routineHomeBtn) routineHomeBtn.classList.remove('hidden');
        if (dashSub) dashSub.classList.add('hidden');
        if (isViewingFixedGroupRoom()) {
          const isHost = isCurrentRoomHost();
          if (modeBadge) {
            modeBadge.classList.remove('hidden');
            modeBadge.textContent = isHost ? '🔒 고정·방장' : '🔒 그룹고정';
          }
          if (secHeading) secHeading.textContent = '우리 방 고정 루틴';
          if (addRoutineBtn) addRoutineBtn.classList.toggle('hidden', !isHost);
        } else {
          if (modeBadge) {
            modeBadge.classList.remove('hidden');
            modeBadge.textContent = isFixedRoutineScheduled(currentGroup) ? '⏳ 고정예약' : '👤 개인공유';
          }
          if (secHeading) secHeading.textContent = '나의 오늘 루틴';
          if (addRoutineBtn) addRoutineBtn.classList.remove('hidden');
        }
      }
      renderRoomModeStatusBar();
      refreshRestCouponsState(false);
      updateHeaderUI();
      if (typeof lucide !== 'undefined') lucide.createIcons();
    }

    function renderSavedRoomsLobby() {
      const container = document.getElementById('saved-rooms-list');
      const countBadge = document.getElementById('saved-rooms-count-badge');
      if (countBadge) countBadge.textContent = `${savedRooms.length}개`;
      if (!container) return;
      if (savedRooms.length === 0) {
        container.innerHTML = `
          <div class="text-center py-6 px-3 bg-[#F6FAF0] rounded-2xl border border-dashed border-black/15 space-y-1.5">
            <p class="text-xs font-extrabold text-[#2B4724]">아직 참여 중인 그룹 방이 없습니다</p>
            <p class="text-[11.5px] text-[#4E6445] leading-relaxed break-keep text-pretty">아래 버튼으로 새 방을 만들거나, 친구의 초대코드로 입장해 보세요!</p>
          </div>
        `;
        return;
      }
      container.innerHTML = savedRooms.map(room => {
        const isFixed = isFixedRoutineActiveNow(room);
        const isScheduled = isFixedRoutineScheduled(room);
        const modeTag = isFixed
          ? '<span class="text-[9.5px] font-extrabold bg-[#266B12]/[0.12] text-[#1B500B] px-1.5 py-0.5 rounded shrink-0">🔒 고정</span>'
          : isScheduled
            ? '<span class="text-[9.5px] font-extrabold bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded shrink-0">⏳ 고정 예약</span>'
            : '<span class="text-[9.5px] font-extrabold bg-black/[0.06] text-[#2B4724] px-1.5 py-0.5 rounded shrink-0">👤 개인</span>';
        const plusTag = room.isPlus
          ? '<span class="text-[9px] font-extrabold bg-[#142F10] text-[#BEF264] px-1.5 py-0.5 rounded shrink-0">6명</span>'
          : '';
        return `
        <div onclick="enterSavedRoom('${escapeInlineArg(room.code)}')" class="p-3 rounded-2xl bg-[#F6FAF0] hover:bg-[#EBF6DC] border border-black/[0.07] flex items-center justify-between gap-2 cursor-pointer transition group">
          <div class="flex items-center gap-2.5 min-w-0 flex-1">
            <div class="w-10 h-10 rounded-xl bg-[#142F10] text-white flex items-center justify-center text-lg overflow-hidden shrink-0 border border-black/10">
              ${renderRoomAvatarInnerHtml(room.avatar || getRoomAvatar(room.code, '🥝'))}
            </div>
            <div class="min-w-0">
              <div class="flex items-center gap-1 flex-wrap">
                <p class="text-[12.5px] font-extrabold text-[#142F10] group-hover:text-[#1B500B] leading-snug break-keep transition">${escapeHtml(room.name)}</p>
                ${modeTag}
                ${plusTag}
              </div>
              <p class="text-[10.5px] text-[#2B4724] mt-0.5">초대코드 <span class="font-mono font-bold">${escapeHtml(room.code)}</span></p>
            </div>
          </div>
          <div class="flex items-center gap-1 shrink-0">
            <span class="primary-dark-btn px-2.5 py-1.5 text-[10.5px] font-extrabold rounded-lg whitespace-nowrap">입장 →</span>
            <button type="button" onclick="removeSavedRoom('${escapeInlineArg(room.code)}', event)" class="p-1.5 text-[#4E6445] hover:text-rose-500 rounded-lg" title="목록에서 방 나가기">
              <i data-lucide="log-out" class="w-3.5 h-3.5"></i>
            </button>
          </div>
        </div>
      `;
      }).join('');
      if (typeof lucide !== 'undefined') lucide.createIcons();
    }

    // ================= 루틴 초기화 및 상태 =================
    let activeRoutineDateKey = getTodayStr();
    function normalizeRoutinesForToday(list) {
      const today = getTodayStr();
      if (!Array.isArray(list)) return [];
      return list.map(r => {
        const isDoneToday = r.completed === true && r.completedDate === today;
        const isRestToday = r.restProtected === true && r.completedDate === today;
        return {
          ...r,
          completed: isDoneToday || isRestToday,
          restProtected: isRestToday,
          completedDate: (isDoneToday || isRestToday) ? today : null,
          verifyMethod: (isDoneToday || isRestToday) ? (r.verifyMethod || 'check') : null
        };
      });
    }

    const defaultRoutinesSeed = [
      { id: 1, title: '💧 아침 기상 후 물 한 잔 & 스트레칭', time: '07:30 ~ 08:00', type: 'check', completed: false, restProtected: false, completedDate: null, streak: 1 },
      { id: 2, title: '📚 오늘의 핵심 집중 학습 50분', time: '13:00 ~ 13:50', type: 'check', completed: false, restProtected: false, completedDate: null, streak: 1 },
      { id: 3, title: '🏃🏻‍♂️ 가벼운 산책 또는 운동 30분', time: '20:00 ~ 20:30', type: 'check', completed: false, restProtected: false, completedDate: null, streak: 1 }
    ];
    const storedRoutinesRaw = readStoredJson('y40_routines', null);
    let routines = sortRoutinesByTime(storedRoutinesRaw ? normalizeRoutinesForToday(storedRoutinesRaw) : defaultRoutinesSeed);
    safeSetLocalStorage('y40_routines', JSON.stringify(routines));
    safeSetLocalStorage('y40_routine_active_date', activeRoutineDateKey);

    function checkAndResetDailyRoutines(notify = false) {
      refreshRestCouponsState(notify);
      if (typeof checkAndHandleFixedPeriodExpiry === 'function') {
        checkAndHandleFixedPeriodExpiry(notify);
      }
      const nowToday = getTodayStr();
      if (nowToday !== activeRoutineDateKey) {
        activeRoutineDateKey = nowToday;
        routines = normalizeRoutinesForToday(routines);
        safeSetLocalStorage('y40_routines', JSON.stringify(routines));
        safeSetLocalStorage('y40_routine_active_date', nowToday);
        if (typeof saveAccountToLocalRegistry === 'function') {
          saveAccountToLocalRegistry();
        }
        if (typeof updateTodayDateBadge === 'function') updateTodayDateBadge();
        if (typeof updateSoundToggleBtn === 'function') updateSoundToggleBtn();
        if (typeof updateBullseyeStreakBadge === 'function') updateBullseyeStreakBadge();
        if (typeof renderTodayRoutines === 'function') renderTodayRoutines();
        if (typeof renderGroupMembers === 'function') renderGroupMembers();
        if (typeof renderReportAndDiary === 'function') renderReportAndDiary();
        if (!isInLobbyHome && typeof syncMyMemberRecord === 'function') {
          syncMyMemberRecord();
        }
        if (notify) {
          showToast('🌅 새로운 하루가 시작되어 오늘 루틴과 달성률이 초기화되었습니다!');
        }
      }
    }
    setInterval(() => checkAndResetDailyRoutines(true), 60 * 1000);

    let dailyHistory = readStoredJson('y40_daily_history', {});
    // 그룹 잔디: { [방코드]: { [YYYY-MM-DD]: { pct, finishers, memberCount } } } 형태로 방별 분리 저장
    let groupDailyHistory = normalizeGroupDailyHistory(readStoredJson('y40_group_daily_history', {}));

    function normalizeGroupDailyHistory(raw) {
      const out = {};
      if (!raw || typeof raw !== 'object') return out;
      Object.keys(raw).forEach(key => {
        const val = raw[key];
        if (/^\d{4}-\d{2}-\d{2}$/.test(key)) {
          // 구버전(날짜 키 하나에 모든 방이 덮어써지던 구조) → 기록된 방 코드 기준으로 이관
          const code = val && val.roomCode;
          if (!code) return;
          if (!out[code]) out[code] = {};
          out[code][key] = { pct: Number(val.pct) || 0, finishers: Number(val.finishers) || 0, memberCount: Number(val.memberCount) || 0 };
        } else if (val && typeof val === 'object') {
          out[key] = { ...(out[key] || {}), ...val };
        }
      });
      // 60일 지난 기록은 정리
      const cutoff = new Date();
      cutoff.setDate(cutoff.getDate() - 60);
      const cutoffStr = formatLocalDateKey(cutoff);
      Object.keys(out).forEach(code => {
        Object.keys(out[code]).forEach(d => { if (d < cutoffStr) delete out[code][d]; });
      });
      return out;
    }

    function recordGroupDailyHistory(roomCode, dateStr, entry) {
      if (!roomCode) return;
      if (!groupDailyHistory[roomCode]) groupDailyHistory[roomCode] = {};
      groupDailyHistory[roomCode][dateStr] = {
        pct: Number(entry.pct) || 0,
        finishers: Number(entry.finishers) || 0,
        memberCount: Number(entry.memberCount) || 0
      };
      safeSetLocalStorage('y40_group_daily_history', JSON.stringify(groupDailyHistory));
    }

    // 리포트 그룹 잔디 대상 방: 입장 중인 방 → 없으면 가장 최근 방문한 방
    function getGroupGrassTarget() {
      if (!isInLobbyHome && currentGroup.code) {
        return { code: currentGroup.code, name: currentGroup.name, map: groupDailyHistory[currentGroup.code] || {} };
      }
      const sorted = [...savedRooms].sort((a, b) => String(b.lastVisited || '').localeCompare(String(a.lastVisited || '')));
      const room = sorted.find(r => groupDailyHistory[r.code]) || sorted[0];
      if (!room) return { code: '', name: '', map: {} };
      return { code: room.code, name: room.name, map: groupDailyHistory[room.code] || {} };
    }

    // ================= 나만 보기 회고 (서버에 올리지 않고 이 기기·계정에만 보관) =================
    let privateFeedsStore = readStoredJson('y40_private_feeds', {});

    function savePrivateFeedLocal(roomCode, feedItem) {
      if (!roomCode) return;
      if (!Array.isArray(privateFeedsStore[roomCode])) privateFeedsStore[roomCode] = [];
      privateFeedsStore[roomCode].unshift(feedItem);
      privateFeedsStore[roomCode] = privateFeedsStore[roomCode].slice(0, 30);
      safeSetLocalStorage('y40_private_feeds', JSON.stringify(privateFeedsStore));
    }

    function getPrivateFeedsLocal(roomCode) {
      return Array.isArray(privateFeedsStore[roomCode]) ? privateFeedsStore[roomCode] : [];
    }
    let reportGrassMode = 'personal';
    let weeklyDiaries = readStoredJson('y40_weekly_diaries', []);

    // ================= 주간 쿠폰 (매주 월요일 00:00 KST 자동 리셋 & 이월 불가) =================
    if (!localStorage.getItem('y40_weekly_coupon_migrated_v1')) {
      localStorage.removeItem('y40_coupons');
      safeSetLocalStorage('y40_weekly_coupon_migrated_v1', 'true');
    }

    function getKstMondayWeekKey(dateObj = new Date()) {
      const utcMs = dateObj.getTime() + (dateObj.getTimezoneOffset() * 60000);
      const kstDate = new Date(utcMs + 9 * 3600000);
      const dayOfWeek = kstDate.getUTCDay();
      const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
      const monday = new Date(Date.UTC(
        kstDate.getUTCFullYear(),
        kstDate.getUTCMonth(),
        kstDate.getUTCDate() + diffToMonday
      ));
      const y = monday.getUTCFullYear();
      const m = String(monday.getUTCMonth() + 1).padStart(2, '0');
      const d = String(monday.getUTCDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }

    function sanitizeWeeklyCouponLimit(val, fallback = 2) {
      if (val === undefined || val === null || val === '') return fallback;
      const num = Number(val);
      if (Number.isNaN(num)) return fallback;
      return Math.min(7, Math.max(0, Math.floor(num)));
    }

    function getActiveCouponScopeKey() {
      if (!isInLobbyHome && currentGroup && currentGroup.code) {
        return `room_${currentGroup.code}`;
      }
      return 'personal_home';
    }

    function getWeeklyCouponLimitForCurrentContext() {
      if (!isInLobbyHome && currentGroup && currentGroup.code) {
        return sanitizeWeeklyCouponLimit(currentGroup.weeklyCouponLimit, 2);
      }
      return sanitizeWeeklyCouponLimit(localStorage.getItem('y40_personal_weekly_coupon_limit'), 2);
    }

    function getWeeklyCouponUsageStore() {
      try {
        return readStoredJson('y40_weekly_coupon_usage', {});
      } catch (e) {
        return {};
      }
    }

    function getWeeklyCouponUsedCount() {
      const store = getWeeklyCouponUsageStore();
      const scope = getActiveCouponScopeKey();
      const currentWeek = getKstMondayWeekKey();
      const entry = store[scope];
      if (!entry || entry.weekKey !== currentWeek) {
        if (entry && entry.weekKey !== currentWeek) {
          store[scope] = { weekKey: currentWeek, used: 0 };
          safeSetLocalStorage('y40_weekly_coupon_usage', JSON.stringify(store));
        }
        return 0;
      }
      return Math.max(0, Math.floor(Number(entry.used) || 0));
    }

    function incrementWeeklyCouponUsedCount() {
      const store = getWeeklyCouponUsageStore();
      const scope = getActiveCouponScopeKey();
      const currentWeek = getKstMondayWeekKey();
      const prevUsed = (store[scope] && store[scope].weekKey === currentWeek)
        ? Math.max(0, Math.floor(Number(store[scope].used) || 0))
        : 0;
      store[scope] = { weekKey: currentWeek, used: prevUsed + 1 };
      safeSetLocalStorage('y40_weekly_coupon_usage', JSON.stringify(store));
    }

    let restCoupons = 2;
    let lastKnownKstWeekKey = getKstMondayWeekKey();

    function refreshRestCouponsState(notifyReset = false) {
      const currentWeek = getKstMondayWeekKey();
      const weekChanged = lastKnownKstWeekKey && lastKnownKstWeekKey !== currentWeek;
      lastKnownKstWeekKey = currentWeek;
      const limit = getWeeklyCouponLimitForCurrentContext();
      const used = getWeeklyCouponUsedCount();
      restCoupons = Math.max(0, limit - used);
      const badgeEl = document.getElementById('coupon-count-text');
      if (badgeEl) badgeEl.textContent = String(restCoupons);
      if (notifyReset && weekChanged) {
        showToast(`🎫 월요일 00:00 (KST) 기준으로 주간 쿠폰이 ${limit}장으로 초기화되었습니다!`);
      }
      return { limit, used, remaining: restCoupons };
    }
    refreshRestCouponsState(false);

    let friendsList = readStoredJson('y40_friends', []);
    let receivedFriendRequests = readStoredJson('y40_friend_req_in', []);
    let sentFriendRequests = readStoredJson('y40_friend_req_out', []);
    let hasUnreadDm = false;
    let dmMessages = readStoredJson('y40_dm_messages', {});
    let activeDmPartner = null;
    let dmChannel = null;
    let membersList = [];
    let liveFeeds = [];
    let selectedPeerMember = null;
    let pendingClipboardCode = null;
    let isDiaryPrivate = false;
    let selectedQuickMood = '🔥';
    let editingRoutineId = null;
    let tempProfileAvatar = '🙋🏻‍♂️';
    let tempProfilePhotoUrl = '';
    let tempProfilePhotoFile = null;

    // ================= 루틴 참고 · 마켓 (무료 + 유료 프리미엄 루틴) =================
    const marketItems = [
      {
        id: 'mk-prof',
        category: 'univ',
        isPaid: false,
        priceLabel: '무료',
        badge: '🆓 무료 · 교수 시그니처',
        title: '현직 교수 김민형 아침 연구 루틴',
        rate: '94%',
        preview: [
          '07:00 ~ 07:30 스마트폰 OFF · 백지 손글씨 사색 30분',
          '07:30 ~ 08:30 골든타임 딥워크 (핵심 1가지 완결)',
          '12:30 ~ 12:55 이어폰 없는 사색 산책 25분'
        ],
        importTasks: [
          { title: '✍️ 스마트폰 OFF · 백지 손글씨 사색 30분', time: '07:00 ~ 07:30', days: [0,1,2,3,4,5,6], type: 'check' },
          { title: '🧠 오전 골든타임 딥워크 (핵심 1가지 완결)', time: '07:30 ~ 08:30', days: [0,1,2,3,4,5,6], type: 'check' },
          { title: '🚶🏻‍♂️ 이어폰 없는 사색 산책 25분', time: '12:30 ~ 12:55', days: [0,1,2,3,4,5,6], type: 'check' }
        ]
      },
      {
        id: 'mk-worker-free',
        category: 'worker',
        isPaid: false,
        priceLabel: '무료',
        badge: '🆓 무료 · 직장인 기본',
        title: '직장인 퇴근 후 1시간 자기계발 루틴',
        rate: '86%',
        preview: ['19:30 ~ 19:45 퇴근 직후 15분 스트레칭', '20:00 ~ 20:30 직무 독서 30분'],
        importTasks: [
          { title: '🧘🏻‍♂️ 퇴근 직후 15분 스트레칭', time: '19:30 ~ 19:45', days: [1,2,3,4,5], type: 'check' },
          { title: '📚 퇴근 후 직무 아티클·독서 30분', time: '20:00 ~ 20:30', days: [1,2,3,4,5], type: 'check' }
        ]
      },
      {
        id: 'mk-cpa-paid',
        category: 'exam',
        isPaid: true,
        priceLabel: 'PLUS 전용',
        badge: '👑 유료 · 수석 합격생 비법',
        title: '세무사·CPA 동차 합격생 집중 순공 루틴',
        rate: '96%',
        preview: ['07:00 ~ 07:40 세법 조문 백지복습 40분', '13:30 ~ 15:00 재무회계 기출 타임어택', '21:30 ~ 22:30 오답노트 3회독 마감'],
        importTasks: [
          { title: '💻 세법 조문 백지복습 40분 집중', time: '07:00 ~ 07:40', days: [1,2,3,4,5,6], type: 'check' },
          { title: '✍️ 재무회계 기출 20문제 타임어택', time: '13:30 ~ 15:00', days: [1,2,3,4,5,6], type: 'check' },
          { title: '📒 당일 틀린 문제 오답노트 3회독', time: '21:30 ~ 22:30', days: [1,2,3,4,5,6], type: 'check' }
        ]
      },
      {
        id: 'mk-exec-paid',
        category: 'worker',
        isPaid: true,
        priceLabel: 'PLUS 전용',
        badge: '👑 유료 · 상위 1% 미라클모닝',
        title: '실리콘밸리 시니어 PM의 새벽 5시 몰입 루틴',
        rate: '93%',
        preview: ['05:15 ~ 05:35 냉수 샤워 & 10분 명상', '05:40 ~ 07:10 딥워크 핵심 기획 90분', '22:30 ~ 23:00 디지털 디톡스 취침 준비'],
        importTasks: [
          { title: '🧘 새벽 기상 후 10분 호흡 명상', time: '05:15 ~ 05:35', days: [1,2,3,4,5], type: 'check' },
          { title: '🚀 딥워크 핵심 과제 90분 몰입', time: '05:40 ~ 07:10', days: [1,2,3,4,5], type: 'check' },
          { title: '🌙 스마트폰 끄고 수면 루틴 준비', time: '22:30 ~ 23:00', days: [0,1,2,3,4,5,6], type: 'check' }
        ]
      },
      {
        id: 'mk-univ-paid',
        category: 'univ',
        isPaid: true,
        priceLabel: 'PLUS 전용',
        badge: '👑 유료 · 전액장학생 풀패키지',
        title: '학점 4.5 + 영어 스피킹 동시 달성 루틴',
        rate: '92%',
        preview: ['08:30 ~ 08:55 원어민 쉐도잉 25분', '16:00 ~ 16:40 당일 전공 필기 당일 복습'],
        importTasks: [
          { title: '🇬🇧 아침 원어민 쉐도잉 25분', time: '08:30 ~ 08:55', days: [1,2,3,4,5], type: 'check' },
          { title: '📖 당일 전공 수업 내용 40분 복습', time: '16:00 ~ 16:40', days: [1,2,3,4,5], type: 'check' }
        ]
      }
    ];
    let currentMarketCat = 'all';
    let pendingImportPayload = null;

    function parseAvatarDisplay(rawAvatar, fallbackEmoji = '🙋🏻‍♂️') {
      const val = String(rawAvatar || fallbackEmoji).trim();
      const looksLikeUrl = val.startsWith('IMG:') || /^(https?:|data:|blob:|javascript:|vbscript:)/i.test(val);
      if (looksLikeUrl) {
        const src = sanitizeImageSrc(val.startsWith('IMG:') ? val.slice(4) : val);
        // 허용되지 않는 주소(javascript:, svg data 등)는 이미지로 렌더링하지 않고 기본 이모지로 대체
        return src
          ? { isImage: true, src, emoji: fallbackEmoji }
          : { isImage: false, src: '', emoji: fallbackEmoji };
      }
      // 이모지 표시는 짧은 문자열만 허용 (임의의 긴 텍스트가 아바타 자리에 들어가는 것 방지)
      const emoji = Array.from(val).slice(0, 8).join('') || fallbackEmoji;
      return { isImage: false, src: '', emoji };
    }

    function getEncodedAvatarValue() {
      const safePhoto = sanitizeImageSrc(currentMember.photoUrl);
      if (safePhoto) {
        return `IMG:${safePhoto}`;
      }
      return currentMember.avatar || '🙋🏻‍♂️';
    }

    function renderAvatarBadgeHtml(rawAvatar, sizeClass = 'w-8 h-8 text-lg') {
      const parsed = parseAvatarDisplay(rawAvatar);
      if (parsed.isImage) {
        return `<img src="${escapeHtml(parsed.src)}" alt="프로필" class="${sizeClass} rounded-full object-cover border border-black/10 shrink-0" />`;
      }
      return `<span class="${sizeClass} rounded-full bg-[#EBF6DC] border border-black/[0.06] flex items-center justify-center shrink-0">${escapeHtml(parsed.emoji)}</span>`;
    }

    // ================= 실시간 그룹 방 초대 상태 & 예외 처리 설정 =================
    const ROOM_INVITE_TTL_MS = 24 * 60 * 60 * 1000;
    const ROOM_INVITE_COOLDOWN_MS = 5 * 60 * 1000;

    let receivedRoomInvites = readStoredJson('y40_room_invites_in', []);
    let sentRoomInvites = readStoredJson('y40_room_invites_out', []);
    let roomInviteCooldowns = readStoredJson('y40_room_invite_cooldowns', {});
    let selectedInviteFriendNicks = new Set();

    function isRoomInviteExpired(inv) {
      if (!inv || !inv.expiresAt) return false;
      return Date.now() > new Date(inv.expiresAt).getTime();
    }

    function getInviteCooldownRemainingMs(roomCode, targetNick) {
      const key = `${roomCode}:${targetNick}`;
      const lastSentAt = roomInviteCooldowns[key];
      if (!lastSentAt) return 0;
      const elapsed = Date.now() - Number(lastSentAt);
      return Math.max(0, ROOM_INVITE_COOLDOWN_MS - elapsed);
    }

    function updateRoomInviteBadges() {
      const validInCount = receivedRoomInvites.filter(inv => !isRoomInviteExpired(inv)).length;
      const lobbyBadge = document.getElementById('lobby-room-invite-badge');
      const roomDot = document.getElementById('room-header-invite-dot');
      if (lobbyBadge) {
        // 버튼 전체 textContent를 덮어쓰면 '도착한 초대가 있어요' 문구가 사라지므로 숫자 칸만 갱신
        const countEl = document.getElementById('lobby-room-invite-count');
        if (countEl) countEl.textContent = String(validInCount);
        lobbyBadge.classList.toggle('hidden', validInCount === 0);
      }
      if (roomDot) {
        roomDot.classList.toggle('hidden', validInCount === 0);
      }
      if (typeof updateFriendNotificationBadge === 'function') {
        updateFriendNotificationBadge();
      }
    }

    function saveRoomInvitesState() {
      safeSetLocalStorage('y40_room_invites_in', JSON.stringify(receivedRoomInvites));
      safeSetLocalStorage('y40_room_invites_out', JSON.stringify(sentRoomInvites));
      safeSetLocalStorage('y40_room_invite_cooldowns', JSON.stringify(roomInviteCooldowns));
      updateRoomInviteBadges();
      if (typeof saveAccountToLocalRegistry === 'function') {
        saveAccountToLocalRegistry();
      }
    }
