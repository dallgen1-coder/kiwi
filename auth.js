// ================= Safari 초대 링크 접속 & PWA 원클릭 입장 감지 =================
    async function handleInviteUrlAndClipboard() {
      const urlParams = new URLSearchParams(window.location.search);
      const rawUrlCode = urlParams.get('code');
      const cleanUrlCode = normalize6DigitCode(rawUrlCode);
      const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
      if (cleanUrlCode) {
        try {
          await navigator.clipboard.writeText(cleanUrlCode);
        } catch (e) {}
        window.history.replaceState({}, document.title, window.location.pathname);
        if (!isStandalone) {
          const bannerCodeEl = document.getElementById('banner-copied-code');
          const safariBannerEl = document.getElementById('invite-safari-banner');
          if (bannerCodeEl) bannerCodeEl.textContent = cleanUrlCode;
          if (safariBannerEl) safariBannerEl.classList.remove('hidden');
          if (typeof lucide !== 'undefined') lucide.createIcons();
        }
        openClipboardInviteModal(cleanUrlCode);
        return;
      }
      if (isStandalone && navigator.clipboard && navigator.clipboard.readText) {
        try {
          const clipText = (await navigator.clipboard.readText()).trim();
          const extracted = normalize6DigitCode(clipText);
          if (extracted && extracted !== currentGroup.code) {
            openClipboardInviteModal(extracted);
          }
        } catch (e) {}
      }
    }

    // 로그인 모달이 떠 있는 동안 감지된 초대코드는 보관했다가 로그인 모달이 닫힌 뒤 표시 (모달 겹침 방지)
    let deferredClipboardInviteCode = null;

    function isLoginModalOpen() {
      const m = document.getElementById('dc-login-modal');
      return Boolean(m && !m.classList.contains('hidden'));
    }

    function openClipboardInviteModal(code) {
      if (isLoginModalOpen()) {
        deferredClipboardInviteCode = code;
        return;
      }
      pendingClipboardCode = code;
      const codeEl = document.getElementById('detected-invite-code');
      const modalEl = document.getElementById('clipboard-invite-modal');
      if (codeEl) codeEl.textContent = code;
      if (modalEl) modalEl.classList.remove('hidden');
      if (typeof lucide !== 'undefined') lucide.createIcons();
    }

    function dismissClipboardInvite() {
      pendingClipboardCode = null;
      const modalEl = document.getElementById('clipboard-invite-modal');
      if (modalEl) modalEl.classList.add('hidden');
    }

    async function acceptClipboardInvite() {
      if (!pendingClipboardCode) return;
      const code = pendingClipboardCode;
      // 닉네임이 정해지지 않은 상태로 입장하면 '게스트' 이름으로 멤버가 등록되므로 먼저 로그인/게스트 입장을 거치게 함
      if ((currentMember.nickname || '').trim() === '게스트' || !currentMember.nickname) {
        dismissClipboardInvite();
        deferredClipboardInviteCode = code;
        showToast('먼저 닉네임으로 로그인하거나 게스트로 입장해 주세요!');
        openDcLoginModal(true);
        return;
      }
      dismissClipboardInvite();
      const joinInput = document.getElementById('join-code-input');
      if (joinInput) joinInput.value = code;
      await joinGroupWithCode(code);
    }

    // ================= A. 간편 로그인 & 기기 내 계정 저장/전환 =================
    function safeAuthInlineArg(str) {
      if (typeof escapeInlineArg === 'function') return escapeInlineArg(str);
      if (typeof safeConfigInlineArg === 'function') return safeConfigInlineArg(str);
      return escapeHtml(String(str ?? '').replace(/\\/g, '\\\\').replace(/'/g, "\\'"));
    }

    function renderSavedAccountsBox() {
      const savedAccounts = readStoredJson('y40_accounts', {});
      // '이 기기에 계정 저장'을 끈 계정은 목록에 노출하지 않음 (데이터 보관용으로만 유지)
      const nicks = Object.keys(savedAccounts).filter(n => savedAccounts[n] && savedAccounts[n].rememberOnDevice !== false);
      const box = document.getElementById('saved-accounts-box');
      const list = document.getElementById('saved-accounts-list');
      if (!box || !list) return;
      if (nicks.length === 0) {
        box.classList.add('hidden');
        return;
      }
      box.classList.remove('hidden');
      list.innerHTML = nicks.map(nick => {
        const acc = savedAccounts[nick] || {};
        const safePhoto = sanitizeImageSrc(acc.photoUrl);
        const avatarVal = safePhoto ? `IMG:${safePhoto}` : (acc.avatar || '🙋🏻‍♂️');
        const safeNickArg = safeAuthInlineArg(nick);
        return `
          <div class="flex items-center justify-between bg-white border border-black/[0.08] px-2.5 py-1.5 rounded-xl">
            <button type="button" onclick="quickSwitchSavedAccount('${safeNickArg}')" class="flex items-center gap-2 flex-1 text-left min-w-0">
              ${renderAvatarBadgeHtml(avatarVal, 'w-6 h-6 text-xs')}
              <span class="text-xs font-extrabold text-[#142F10] truncate">${escapeHtml(nick)}</span>
              ${currentMember.nickname === nick ? '<span class="text-[9px] font-extrabold accent-soft-bg px-1.5 py-0.5 rounded-full">현재 접속</span>' : ''}
            </button>
            <button type="button" onclick="deleteSavedAccount('${safeNickArg}')" class="text-[10px] font-bold text-[#4E6445] hover:text-rose-500 px-1.5">삭제</button>
          </div>
        `;
      }).join('');
    }

    async function quickSwitchSavedAccount(nick) {
      const savedAccounts = readStoredJson('y40_accounts', {});
      const acc = savedAccounts[nick];
      if (!acc) return;
      const nickEl = document.getElementById('login-nick-input');
      if (nickEl) nickEl.value = nick;
      if (!acc.password) {
        const pwEl = document.getElementById('login-pw-input');
        if (pwEl) { pwEl.value = ''; pwEl.focus(); }
        showToast('비밀번호를 입력해 로그인해 주세요.');
        return;
      }
      // 저장된 값은 해시이므로 입력창에 채우지 않고 그대로 인증에 사용
      await submitDcLogin({ nick, storedPassword: acc.password });
    }

    function deleteSavedAccount(nick) {
      const savedAccounts = readStoredJson('y40_accounts', {});
      if (savedAccounts[nick]) {
        savedAccounts[nick].rememberOnDevice = false;
        if (nick !== currentMember.nickname) {
          // 현재 접속 중이 아닌 계정은 기기 내 보관 데이터까지 삭제
          delete savedAccounts[nick];
        }
      }
      safeSetLocalStorage('y40_accounts', JSON.stringify(savedAccounts));
      renderSavedAccountsBox();
    }

    function openDcLoginModal(allowClose = true) {
      renderSavedAccountsBox();
      const curNick = String(currentMember.nickname || '');
      const nickEl = document.getElementById('login-nick-input');
      const pwEl = document.getElementById('login-pw-input');
      const closeBtn = document.getElementById('dc-login-close-btn');
      const modalEl = document.getElementById('dc-login-modal');
      if (nickEl) nickEl.value = isGuestNickname(curNick) ? '' : curNick;
      if (pwEl) pwEl.value = '';
      if (closeBtn) closeBtn.classList.toggle('hidden', !allowClose);
      if (modalEl) modalEl.classList.remove('hidden');
      if (typeof lucide !== 'undefined') lucide.createIcons();
    }

    function closeDcLoginModal() {
      const modalEl = document.getElementById('dc-login-modal');
      if (modalEl) modalEl.classList.add('hidden');
      if (deferredClipboardInviteCode) {
        const code = deferredClipboardInviteCode;
        deferredClipboardInviteCode = null;
        setTimeout(() => openClipboardInviteModal(code), 250);
      }
    }

    // ---------- 서버 계정 확인/생성 (로그인 시 로컬 데이터로 서버를 덮어쓰지 않음) ----------
    async function verifyOrCreateDcUser(nick, plainPw, pwHash) {
      if (!sb) return null;
      try {
        const { data: existing, error } = await sb
          .from('dc_users')
          .select('*')
          .eq('nickname', nick)
          .maybeSingle();
        if (error) return null;
        if (existing) {
          const stored = existing.password || '';
          const ok = !stored || storedPasswordMatches(stored, plainPw, pwHash);
          if (!ok) return { error: 'PASSWORD_MISMATCH' };
          if (stored !== pwHash) {
            // 구버전 평문 비밀번호 → 해시로 이관
            await sb.from('dc_users').update({ password: pwHash }).eq('id', existing.id);
            existing.password = pwHash;
          }
          return { user: existing, isNew: false };
        }
        const { data: inserted, error: insErr } = await sb
          .from('dc_users')
          .insert([{
            nickname: nick,
            password: pwHash,
            avatar: '🙋🏻‍♂️',
            photo_url: '',
            bio: '',
            friends: [],
            routines: []
          }])
          .select()
          .maybeSingle();
        if (insErr) {
          // 동시에 같은 닉네임이 생성된 경우(고유 제약 위반)
          if (String(insErr.code) === '23505') return { error: 'NICK_TAKEN' };
          return null;
        }
        return { user: inserted || { nickname: nick }, isNew: true };
      } catch (e) {
        return null;
      }
    }

    // ---------- 내 프로필·루틴·친구 목록을 서버에 반영 (디바운스) ----------
    let accountServerSyncTimer = null;
    let accountServerSyncReady = false;

    function buildDcUserServerPayload() {
      const photo = sanitizeImageSrc(currentMember.photoUrl);
      return {
        avatar: currentMember.avatar || '🙋🏻‍♂️',
        photo_url: photo,
        bio: currentMember.bio || '',
        friends: friendsList,
        routines,
        updated_at: new Date().toISOString()
      };
    }

    async function pushDcUserProfileToServer() {
      if (!sb || !currentMember.password || isGuestNickname(currentMember.nickname)) return false;
      if (!accountServerSyncReady) {
        scheduleAccountServerSync(2500);
        return false;
      }
      // payload와 인증 정보는 await 전에 동기적으로 확보 (계정 전환 직전 호출돼도 이전 계정 데이터로 정확히 전송)
      const nick = currentMember.nickname;
      const pwHash = currentMember.password;
      const payload = buildDcUserServerPayload();
      try {
        const { data, error } = await sb
          .from('dc_users')
          .update(payload)
          .eq('nickname', nick)
          .eq('password', pwHash)
          .select('id, updated_at');
        if (error) return false;
        if (Array.isArray(data) && data.length > 0 && currentMember.nickname === nick) {
          safeSetLocalStorage('y40_last_server_sync_at', data[0].updated_at || payload.updated_at);
        }
        return true;
      } catch (e) {
        return false;
      }
    }

    function scheduleAccountServerSync(delay = 1500) {
      if (!sb) return;
      if (accountServerSyncTimer) clearTimeout(accountServerSyncTimer);
      accountServerSyncTimer = setTimeout(() => {
        accountServerSyncTimer = null;
        pushDcUserProfileToServer();
      }, delay);
    }

    function flushAccountServerSync() {
      if (!accountServerSyncTimer) return;
      clearTimeout(accountServerSyncTimer);
      accountServerSyncTimer = null;
      pushDcUserProfileToServer();
    }

    // ---------- 계정별 데이터 스냅샷 / 초기화 / 복원 ----------
    function trimDmMessagesForStorage(dm, perPartner = 80) {
      const out = {};
      Object.keys(dm || {}).forEach(k => {
        if (Array.isArray(dm[k])) out[k] = dm[k].slice(-perPartner);
      });
      return out;
    }

    function collectAccountScopedSnapshot() {
      return {
        savedRooms,
        friends: friendsList,
        receivedFriendRequests,
        sentFriendRequests,
        routines,
        dailyHistory,
        weeklyDiaries,
        groupDailyHistory,
        groupMemberChecks,
        weeklyCouponUsage: typeof getWeeklyCouponUsageStore === 'function' ? getWeeklyCouponUsageStore() : {},
        personalCouponLimit: localStorage.getItem('y40_personal_weekly_coupon_limit'),
        dmMessages: trimDmMessagesForStorage(dmMessages),
        receivedRoomInvites,
        sentRoomInvites,
        roomInviteCooldowns,
        privateFeeds: privateFeedsStore
      };
    }

    function persistAccountScopedState() {
      safeSetLocalStorage('y40_routines', JSON.stringify(routines));
      safeSetLocalStorage('y40_daily_history', JSON.stringify(dailyHistory));
      safeSetLocalStorage('y40_group_daily_history', JSON.stringify(groupDailyHistory));
      safeSetLocalStorage('y40_weekly_diaries', JSON.stringify(weeklyDiaries));
      safeSetLocalStorage('y40_friends', JSON.stringify(friendsList));
      safeSetLocalStorage('y40_friend_req_in', JSON.stringify(receivedFriendRequests));
      safeSetLocalStorage('y40_friend_req_out', JSON.stringify(sentFriendRequests));
      safeSetLocalStorage('y40_saved_rooms', JSON.stringify(savedRooms));
      safeSetLocalStorage('y40_dm_messages', JSON.stringify(dmMessages));
      safeSetLocalStorage('y40_room_invites_in', JSON.stringify(receivedRoomInvites));
      safeSetLocalStorage('y40_room_invites_out', JSON.stringify(sentRoomInvites));
      safeSetLocalStorage('y40_room_invite_cooldowns', JSON.stringify(roomInviteCooldowns));
      safeSetLocalStorage('y40_group_member_checks', JSON.stringify(groupMemberChecks));
      safeSetLocalStorage('y40_private_feeds', JSON.stringify(privateFeedsStore));
      safeSetLocalStorage('y40_is_plus', String(Boolean(isPlusMember)));
    }

    const ROOM_SESSION_KEYS = [
      'y40_invite_code', 'y40_group_id', 'y40_group_name', 'y40_group_avatar', 'y40_group_mode',
      'y40_group_host', 'y40_group_fixed_routines', 'y40_group_fixed_period', 'y40_member_id',
      'y40_group_is_plus', 'y40_group_weekly_coupon_limit', 'y40_group_kicked_users'
    ];

    // 계정 전환·게스트 입장 시 이전 계정의 루틴/기록/친구/요청/방/일기/쿠폰/DM 등을 모두 비움
    function resetAccountScopedState() {
      flushAccountServerSync();
      resetRoomScopedState();
      isInLobbyHome = true;
      safeSetLocalStorage('y40_in_lobby', 'true');
      currentGroup = {
        id: null,
        name: '홈 · 내 루틴 라운지',
        code: '',
        avatar: '🥝',
        isPlus: false,
        routineMode: 'PERSONAL_SHARE',
        hostNickname: '',
        fixedRoutines: [],
        fixedPeriod: null,
        kickedUsers: [],
        weeklyCouponLimit: 2
      };
      routines = [];
      dailyHistory = {};
      groupDailyHistory = {};
      weeklyDiaries = [];
      friendsList = [];
      receivedFriendRequests = [];
      sentFriendRequests = [];
      savedRooms = [];
      dmMessages = {};
      receivedRoomInvites = [];
      sentRoomInvites = [];
      roomInviteCooldowns = {};
      groupMemberChecks = {};
      privateFeedsStore = {};
      isPlusMember = false;
      hasUnreadDm = false;
      activeDmPartner = null;
      selectedPeerMember = null;
      window.memberRoutinesCache = {};
      if (selectedInviteFriendNicks && typeof selectedInviteFriendNicks.clear === 'function') selectedInviteFriendNicks.clear();
      if (typeof resetInboxSeenIds === 'function') resetInboxSeenIds();
      ROOM_SESSION_KEYS.forEach(safeRemoveLocalStorage);
      ['y40_weekly_coupon_usage', 'y40_personal_weekly_coupon_limit', 'y40_last_server_sync_at'].forEach(safeRemoveLocalStorage);
      accountServerSyncReady = false;
      persistAccountScopedState();
    }

    function applyAccountSnapshot(acc) {
      if (!acc || typeof acc !== 'object') return;
      if (Array.isArray(acc.routines)) routines = sortRoutinesByTime(normalizeRoutinesForToday(acc.routines));
      if (acc.dailyHistory && typeof acc.dailyHistory === 'object') dailyHistory = { ...acc.dailyHistory };
      if (acc.groupDailyHistory && typeof acc.groupDailyHistory === 'object') groupDailyHistory = normalizeGroupDailyHistory(acc.groupDailyHistory);
      if (Array.isArray(acc.weeklyDiaries)) weeklyDiaries = [...acc.weeklyDiaries];
      if (Array.isArray(acc.friends)) friendsList = [...acc.friends];
      if (Array.isArray(acc.receivedFriendRequests)) receivedFriendRequests = [...acc.receivedFriendRequests];
      if (Array.isArray(acc.sentFriendRequests)) sentFriendRequests = [...acc.sentFriendRequests];
      if (Array.isArray(acc.savedRooms)) savedRooms = [...acc.savedRooms];
      if (acc.dmMessages && typeof acc.dmMessages === 'object') dmMessages = { ...acc.dmMessages };
      if (Array.isArray(acc.receivedRoomInvites)) receivedRoomInvites = [...acc.receivedRoomInvites];
      if (Array.isArray(acc.sentRoomInvites)) sentRoomInvites = [...acc.sentRoomInvites];
      if (acc.roomInviteCooldowns && typeof acc.roomInviteCooldowns === 'object') roomInviteCooldowns = { ...acc.roomInviteCooldowns };
      if (acc.groupMemberChecks && typeof acc.groupMemberChecks === 'object') groupMemberChecks = { ...acc.groupMemberChecks };
      if (acc.privateFeeds && typeof acc.privateFeeds === 'object') privateFeedsStore = { ...acc.privateFeeds };
      if (acc.weeklyCouponUsage && typeof acc.weeklyCouponUsage === 'object') {
        safeSetLocalStorage('y40_weekly_coupon_usage', JSON.stringify(acc.weeklyCouponUsage));
      }
      if (acc.personalCouponLimit !== undefined && acc.personalCouponLimit !== null) {
        safeSetLocalStorage('y40_personal_weekly_coupon_limit', String(acc.personalCouponLimit));
      }
      if (typeof acc.isPlusMember === 'boolean') isPlusMember = acc.isPlusMember;
    }

    function cloneDefaultRoutines() {
      return JSON.parse(JSON.stringify(defaultRoutinesSeed));
    }

    async function submitDcLogin(options = {}) {
      const nickEl = document.getElementById('login-nick-input');
      const pwEl = document.getElementById('login-pw-input');
      const rememberEl = document.getElementById('login-remember-check');
      const usingStored = Boolean(options && options.storedPassword);
      const nick = String((options && options.nick) ?? nickEl?.value ?? '').trim();
      const typedPw = usingStored ? '' : String(pwEl?.value ?? '').trim();
      const shouldRemember = usingStored ? true : Boolean(rememberEl?.checked);
      if (!nick) { showToast('닉네임을 입력해 주세요!'); return; }
      if (isGuestNickname(nick)) { showToast("'게스트' 또는 '유동_'으로 시작하는 닉네임은 사용할 수 없어요."); return; }
      if (!usingStored && typedPw.length < 4) { showToast('비밀번호를 4자리 이상 입력해 주세요!'); return; }
      const submitBtn = document.getElementById('dc-login-submit-btn');
      const defaultBtnLabel = '닉네임 · 비밀번호로 입장하기 🚀';
      if (submitBtn) {
        submitBtn.textContent = '로그인 확인 중...';
        submitBtn.disabled = true;
      }
      try {
        const legacyPlain = usingStored
          ? (isHashedPassword(options.storedPassword) ? null : options.storedPassword)
          : typedPw;
        const pwHash = usingStored && isHashedPassword(options.storedPassword)
          ? options.storedPassword
          : await hashPassword(legacyPlain);
        const savedAccounts = readStoredJson('y40_accounts', {});
        const localExisting = savedAccounts[nick] || null;
        if (localExisting && localExisting.password && !storedPasswordMatches(localExisting.password, legacyPlain, pwHash)) {
          showToast('❌ 이미 사용 중인 닉네임이거나 비밀번호가 일치하지 않습니다.');
          return;
        }
        const remoteRes = await verifyOrCreateDcUser(nick, legacyPlain, pwHash);
        if (remoteRes && remoteRes.error === 'PASSWORD_MISMATCH') {
          showToast('❌ 서버에 등록된 닉네임의 비밀번호와 일치하지 않습니다.');
          return;
        }
        if (remoteRes && remoteRes.error === 'NICK_TAKEN') {
          showToast('❌ 방금 다른 사용자가 같은 닉네임을 등록했습니다. 다른 닉네임을 사용해 주세요.');
          return;
        }
        if (!remoteRes && !localExisting && sb) {
          showToast('⚠️ 서버에 연결할 수 없어 새 계정을 확인할 수 없습니다. 잠시 후 다시 시도해 주세요.');
          return;
        }

        const prevNick = currentMember.nickname || '';
        const prevWasAccount = Boolean(currentMember.password) && !isGuestNickname(prevNick);
        const isSameAccount = prevWasAccount && prevNick === nick;
        const isBrandNew = Boolean(remoteRes?.isNew) || (!remoteRes && !localExisting);
        // 게스트로 쓰던 루틴·기록은 '새 계정을 만들 때'에만 이어받고, 다른 계정으로는 절대 섞지 않음
        const carried = (!prevWasAccount && isBrandNew)
          ? {
            routines: JSON.parse(JSON.stringify(routines || [])),
            dailyHistory: { ...dailyHistory },
            weeklyDiaries: [...weeklyDiaries],
            avatar: currentMember.avatar,
            photoUrl: currentMember.photoUrl,
            bio: currentMember.bio
          }
          : null;

        if (!isSameAccount) {
          if (prevWasAccount) saveAccountToLocalRegistry({ skipServer: true });
          resetAccountScopedState();
          if (localExisting) applyAccountSnapshot(localExisting);
          if (carried) {
            routines = sortRoutinesByTime(normalizeRoutinesForToday(carried.routines));
            dailyHistory = carried.dailyHistory;
            weeklyDiaries = carried.weeklyDiaries;
          } else if (isBrandNew && !localExisting) {
            routines = cloneDefaultRoutines();
          }
        }

        // ★ 서버(dc_users) 최신 정보 우선 반영: 루틴·친구·프로필·PLUS 권한
        const u = (remoteRes && remoteRes.user && !remoteRes.isNew) ? remoteRes.user : null;
        if (u) {
          if (Array.isArray(u.routines) && u.routines.length > 0) {
            routines = sortRoutinesByTime(normalizeRoutinesForToday(u.routines));
          }
          if (Array.isArray(u.friends) && (u.friends.length > 0 || !localExisting)) {
            friendsList = u.friends;
          }
        }
        const serverPlus = typeof remoteRes?.user?.is_plus === 'boolean' ? remoteRes.user.is_plus : null;
        if (serverPlus !== null) {
          isPlusMember = serverPlus;
        } else if (!isSameAccount && !localExisting) {
          isPlusMember = false;
        }

        const baseProfile = isSameAccount ? currentMember : (localExisting || carried || {});
        currentMember = {
          id: null,
          dcUserId: remoteRes?.user?.id || localExisting?.dcUserId || (isSameAccount ? currentMember.dcUserId : null) || null,
          nickname: nick,
          password: pwHash,
          avatar: (u && u.avatar) || baseProfile.avatar || '🙋🏻‍♂️',
          photoUrl: sanitizeImageSrc((u && u.photo_url) || baseProfile.photoUrl || ''),
          bio: (u && typeof u.bio === 'string' && u.bio) ? u.bio : (baseProfile.bio || '')
        };
        if (isSameAccount && !isInLobbyHome) {
          const room = savedRooms.find(r => r.code === currentGroup.code);
          currentMember.id = (room?.memberId && room.memberId !== 'local-me') ? room.memberId : null;
        }

        persistCurrentMember();
        persistAccountScopedState();
        safeSetLocalStorage('y40_session_persist', shouldRemember ? 'true' : 'false');
        if (u && u.updated_at) safeSetLocalStorage('y40_last_server_sync_at', u.updated_at);
        accountServerSyncReady = true;
        saveAccountToLocalRegistry({ rememberOnDevice: shouldRemember, skipServer: true });
        if (isBrandNew || !u) {
          await pushDcUserProfileToServer();
        }
        if (isPlusMember && typeof syncAllHostedRoomsPlusStatus === 'function') {
          syncAllHostedRoomsPlusStatus(true);
        }

        closeDcLoginModal();
        updatePlusUI();
        applyLobbyOrRoomView();
        renderSavedRoomsLobby();
        renderReportAndDiary();
        if (typeof updateRoomInviteBadges === 'function') updateRoomInviteBadges();
        initRealtimeDmChannel();
        if (!isInLobbyHome) {
          await initRealtimeGroup();
        }
        if (isBrandNew) {
          showToast(`🎉 '${nick}' 고정닉으로 입장 완료!`);
        } else {
          showToast(isPlusMember ? `👑 '${nick}'님 (PLUS 멤버)으로 로그인되었습니다!` : `🔓 '${nick}'님으로 로그인되었습니다!`);
        }
      } catch (e) {
        console.warn('로그인 처리 오류:', e);
        showToast('⚠️ 로그인 처리 중 문제가 발생했습니다. 다시 시도해 주세요.');
      } finally {
        if (submitBtn) {
          submitBtn.textContent = defaultBtnLabel;
          submitBtn.disabled = false;
        }
      }
    }

    async function enterAsGuest() {
      const prevWasAccount = Boolean(currentMember.password) && !isGuestNickname(currentMember.nickname);
      if (prevWasAccount) {
        // 로그인 계정 데이터는 계정 보관함에 저장한 뒤, 게스트는 빈 상태에서 시작
        saveAccountToLocalRegistry({ skipServer: true });
        resetAccountScopedState();
        routines = cloneDefaultRoutines();
        persistAccountScopedState();
      } else if (!isInLobbyHome) {
        resetRoomScopedState();
        isInLobbyHome = true;
        safeSetLocalStorage('y40_in_lobby', 'true');
      }
      const randomNum = Math.floor(100 + Math.random() * 900);
      isPlusMember = false;
      safeSetLocalStorage('y40_is_plus', 'false');
      safeSetLocalStorage('y40_session_persist', 'true');
      currentMember = {
        id: null,
        dcUserId: null,
        nickname: `유동_${randomNum}`,
        password: '',
        avatar: '🙋🏻‍♂️',
        photoUrl: '',
        bio: ''
      };
      accountServerSyncReady = true;
      persistCurrentMember();
      closeDcLoginModal();
      updatePlusUI();
      applyLobbyOrRoomView();
      renderSavedRoomsLobby();
      renderTodayRoutines();
      renderReportAndDiary();
      initRealtimeDmChannel();
      showToast(`👋 '${currentMember.nickname}'(유동)으로 입장했습니다.`);
    }

    function persistCurrentMember() {
      if (currentMember.id) safeSetLocalStorage('y40_member_id', currentMember.id);
      else safeRemoveLocalStorage('y40_member_id');
      if (currentMember.dcUserId) safeSetLocalStorage('y40_dc_user_id', currentMember.dcUserId);
      else safeRemoveLocalStorage('y40_dc_user_id');
      safeSetLocalStorage('y40_nickname', currentMember.nickname);
      safeSetLocalStorage('y40_password', currentMember.password || '');
      safeSetLocalStorage('y40_avatar', currentMember.avatar || '🙋🏻‍♂️');
      safeSetLocalStorage('y40_photo_url', currentMember.photoUrl || '');
      safeSetLocalStorage('y40_bio', currentMember.bio || '');
    }

    function saveAccountToLocalRegistry(opts = {}) {
      if (!currentMember.nickname || !currentMember.password || isGuestNickname(currentMember.nickname)) return;
      const savedAccounts = readStoredJson('y40_accounts', {});
      const prev = savedAccounts[currentMember.nickname] || {};
      const photo = (typeof currentMember.photoUrl === 'string'
        && currentMember.photoUrl.startsWith('data:')
        && currentMember.photoUrl.length > 150000) ? '' : currentMember.photoUrl;
      savedAccounts[currentMember.nickname] = {
        id: currentMember.id,
        dcUserId: currentMember.dcUserId,
        password: currentMember.password,
        avatar: currentMember.avatar,
        photoUrl: photo,
        bio: currentMember.bio,
        isPlusMember,
        rememberOnDevice: opts.rememberOnDevice !== undefined ? opts.rememberOnDevice : (prev.rememberOnDevice !== false),
        ...collectAccountScopedSnapshot()
      };
      safeSetLocalStorage('y40_accounts', JSON.stringify(savedAccounts));
      if (!opts.skipServer) scheduleAccountServerSync();
    }

    // 앱 시작 시: 평문 비밀번호 이관, 서버 PLUS 권한/최신 루틴 반영, 다른 기기에서 비밀번호가 바뀐 경우 재로그인 요구
    async function refreshAccountFromServer() {
      const nick = (currentMember.nickname || '').trim();
      if (!nick || isGuestNickname(nick) || !currentMember.password) {
        accountServerSyncReady = true;
        return;
      }
      let legacyPlain = null;
      if (!isHashedPassword(currentMember.password)) {
        legacyPlain = currentMember.password;
        currentMember.password = await hashPassword(legacyPlain);
        persistCurrentMember();
        saveAccountToLocalRegistry({ skipServer: true });
      }
      if (!sb) {
        accountServerSyncReady = true;
        return;
      }
      try {
        const { data: u, error } = await sb.from('dc_users').select('*').eq('nickname', nick).maybeSingle();
        if (error) {
          accountServerSyncReady = true;
          return;
        }
        if (!u) {
          const created = await verifyOrCreateDcUser(nick, legacyPlain, currentMember.password);
          if (created && created.user && created.user.id) currentMember.dcUserId = created.user.id;
          accountServerSyncReady = true;
          persistCurrentMember();
          scheduleAccountServerSync(500);
          return;
        }
        const ok = !u.password || storedPasswordMatches(u.password, legacyPlain, currentMember.password);
        if (!ok) {
          showToast('🔐 다른 기기에서 계정 정보가 변경되어 다시 로그인해 주세요.');
          openDcLoginModal(true);
          return;
        }
        if (u.password !== currentMember.password) {
          await sb.from('dc_users').update({ password: currentMember.password }).eq('id', u.id);
        }
        currentMember.dcUserId = u.id || currentMember.dcUserId;
        if (typeof u.is_plus === 'boolean' && u.is_plus !== isPlusMember) {
          isPlusMember = u.is_plus;
          safeSetLocalStorage('y40_is_plus', String(isPlusMember));
          updatePlusUI();
        }
        const lastSync = localStorage.getItem('y40_last_server_sync_at');
        const serverTs = u.updated_at ? new Date(u.updated_at).getTime() : 0;
        const localTs = lastSync ? new Date(lastSync).getTime() : 0;
        if (serverTs && serverTs - localTs > 3000) {
          // 다른 기기에서 더 최근에 저장한 루틴·친구·프로필을 우선 반영
          if (Array.isArray(u.routines) && u.routines.length > 0) {
            routines = sortRoutinesByTime(normalizeRoutinesForToday(u.routines));
            safeSetLocalStorage('y40_routines', JSON.stringify(routines));
          }
          if (Array.isArray(u.friends)) {
            friendsList = u.friends;
            safeSetLocalStorage('y40_friends', JSON.stringify(friendsList));
          }
          if (u.avatar) currentMember.avatar = u.avatar;
          if (typeof u.photo_url === 'string') currentMember.photoUrl = sanitizeImageSrc(u.photo_url);
          if (typeof u.bio === 'string') currentMember.bio = u.bio;
          safeSetLocalStorage('y40_last_server_sync_at', u.updated_at);
          renderTodayRoutines();
          updateHeaderUI();
        }
        persistCurrentMember();
        accountServerSyncReady = true;
        saveAccountToLocalRegistry({ skipServer: true });
      } catch (e) {
        accountServerSyncReady = true;
      }
    }

    // '로그인 상태 유지'를 끈 계정은 앱을 다시 열면 로그아웃 상태로 시작
    function endNonPersistentSessionAtStartup() {
      const nick = currentMember.nickname || '';
      if (localStorage.getItem('y40_session_persist') !== 'false') return false;
      if (!currentMember.password || isGuestNickname(nick)) return false;
      saveAccountToLocalRegistry({ skipServer: true });
      resetAccountScopedState();
      currentMember = { id: null, dcUserId: null, nickname: '게스트', password: '', avatar: '🙋🏻‍♂️', photoUrl: '', bio: '' };
      persistCurrentMember();
      safeSetLocalStorage('y40_session_persist', 'true');
      return true;
    }

    // ================= B. 프로필 수정 모달 =================
    let tempProfileObjectUrl = '';

    function releaseTempProfileObjectUrl() {
      revokeObjectUrlSafe(tempProfileObjectUrl);
      tempProfileObjectUrl = '';
    }

    function openProfileModal() {
      releaseTempProfileObjectUrl();
      tempProfileAvatar = currentMember.avatar || '🙋🏻‍♂️';
      tempProfilePhotoUrl = sanitizeImageSrc(currentMember.photoUrl);
      tempProfilePhotoFile = null;
      const nickEl = document.getElementById('profile-nick-input');
      const pwEl = document.getElementById('profile-pw-input');
      const bioEl = document.getElementById('profile-bio-input');
      const modalEl = document.getElementById('profile-edit-modal');
      if (nickEl) nickEl.value = currentMember.nickname || '';
      if (pwEl) {
        pwEl.value = '';
        pwEl.placeholder = currentMember.password ? '변경할 때만 입력 (4자리 이상)' : '계정으로 저장하려면 4자리 이상 입력';
      }
      if (bioEl) bioEl.value = currentMember.bio || '';
      refreshProfilePreviewCircle();
      if (modalEl) modalEl.classList.remove('hidden');
      if (typeof lucide !== 'undefined') lucide.createIcons();
    }

    function closeProfileModal() {
      const modalEl = document.getElementById('profile-edit-modal');
      if (modalEl) modalEl.classList.add('hidden');
      releaseTempProfileObjectUrl();
      tempProfilePhotoFile = null;
      const input = document.getElementById('profile-photo-input');
      if (input) input.value = '';
    }

    function refreshProfilePreviewCircle() {
      const circle = document.getElementById('profile-preview-circle');
      const resetBtn = document.getElementById('reset-profile-photo-btn');
      if (!circle) return;
      const src = sanitizeImageSrc(tempProfilePhotoUrl);
      if (src) {
        circle.innerHTML = `<img src="${escapeHtml(src)}" class="w-full h-full object-cover" />`;
        if (resetBtn) resetBtn.classList.remove('hidden');
      } else {
        circle.textContent = tempProfileAvatar;
        if (resetBtn) resetBtn.classList.add('hidden');
      }
    }

    function handleProfilePhotoSelect(event) {
      const file = event?.target?.files?.[0];
      if (!file) return;
      const err = validateImageFile(file);
      if (err) {
        showToast(`⚠️ ${err}`);
        event.target.value = '';
        return;
      }
      releaseTempProfileObjectUrl();
      tempProfilePhotoFile = file;
      tempProfileObjectUrl = URL.createObjectURL(file);
      tempProfilePhotoUrl = tempProfileObjectUrl;
      refreshProfilePreviewCircle();
    }

    function resetProfileToEmoji() {
      releaseTempProfileObjectUrl();
      tempProfilePhotoFile = null;
      tempProfilePhotoUrl = '';
      refreshProfilePreviewCircle();
    }

    function selectProfileEmoji(emoji) {
      releaseTempProfileObjectUrl();
      tempProfilePhotoFile = null;
      tempProfilePhotoUrl = '';
      tempProfileAvatar = emoji;
      refreshProfilePreviewCircle();
    }

    function fileToCompressedDataUrl(file, maxSize = 240) {
      return new Promise((resolve) => {
        if (!file) {
          resolve('');
          return;
        }
        const reader = new FileReader();
        reader.onerror = () => resolve('');
        reader.onload = (e) => {
          const img = new Image();
          img.onerror = () => resolve('');
          img.onload = () => {
            const canvas = document.createElement('canvas');
            let w = img.width;
            let h = img.height;
            if (w > h && w > maxSize) { h = Math.round((h * maxSize) / w); w = maxSize; }
            else if (h >= w && h > maxSize) { w = Math.round((w * maxSize) / h); h = maxSize; }
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext('2d');
            if (!ctx) {
              resolve('');
              return;
            }
            ctx.drawImage(img, 0, 0, w, h);
            resolve(canvas.toDataURL('image/jpeg', 0.8));
          };
          img.src = e.target.result;
        };
        reader.readAsDataURL(file);
      });
    }

    async function uploadProfilePhotoFile(file) {
      let uploaded = '';
      if (typeof compressImageFile === 'function') {
        try {
          const { blob, dataUrl } = await compressImageFile(file, 400, 0.72);
          if (sb) {
            const fileName = `avatar_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.jpg`;
            const { error } = await sb.storage.from('routine-photos').upload(fileName, blob, { contentType: 'image/jpeg' });
            if (!error) {
              const { data } = sb.storage.from('routine-photos').getPublicUrl(fileName);
              uploaded = data?.publicUrl || '';
            }
          }
          if (!uploaded) uploaded = dataUrl;
        } catch (e) {}
      }
      if (!uploaded) uploaded = await fileToCompressedDataUrl(file);
      return sanitizeImageSrc(uploaded);
    }

    async function saveProfileChanges() {
      const nickEl = document.getElementById('profile-nick-input');
      const pwEl = document.getElementById('profile-pw-input');
      const bioEl = document.getElementById('profile-bio-input');
      const newNick = (nickEl?.value || '').trim();
      const newPw = (pwEl?.value || '').trim();
      const newBio = (bioEl?.value || '').trim();
      const oldNick = (currentMember.nickname || '').trim();
      const wasAccount = Boolean(currentMember.password) && !isGuestNickname(oldNick);
      const nickChanged = newNick !== oldNick;
      const becomesAccount = !isGuestNickname(newNick);

      if (!newNick) { showToast('닉네임을 입력해 주세요!'); return; }
      if (nickChanged && isGuestNickname(newNick)) {
        showToast("'게스트' 또는 '유동_'으로 시작하는 닉네임은 사용할 수 없어요.");
        return;
      }
      if (newPw && newPw.length < 4) { showToast('비밀번호는 4자리 이상 입력해 주세요!'); return; }
      if (becomesAccount && !newPw && !currentMember.password) {
        showToast('🔐 고정닉으로 저장하려면 비밀번호를 4자리 이상 입력해 주세요.');
        return;
      }

      const btn = document.getElementById('save-profile-btn');
      const defaultBtnLabel = '프로필 저장하기 ✅';
      if (btn) {
        btn.textContent = '프로필 저장 중...';
        btn.disabled = true;
      }
      try {
        // 1) 닉네임 중복 검사 (기기 내 계정 + 서버)
        if (nickChanged && becomesAccount) {
          const reg = readStoredJson('y40_accounts', {});
          if (reg[newNick]) {
            showToast('❌ 이 기기에 이미 저장된 닉네임입니다. 다른 닉네임을 입력해 주세요.');
            return;
          }
          if (sb) {
            const { data: dup, error: dupErr } = await sb.from('dc_users').select('id').eq('nickname', newNick).maybeSingle();
            if (dupErr) {
              showToast('⚠️ 닉네임 중복 확인에 실패했습니다. 네트워크를 확인해 주세요.');
              return;
            }
            if (dup) {
              showToast('❌ 이미 사용 중인 닉네임입니다.');
              return;
            }
          }
        }

        const newHash = newPw ? await hashPassword(newPw) : currentMember.password;

        // 2) 프로필 사진 업로드 (임시 blob 주소는 절대 저장하지 않음)
        let finalPhotoUrl = sanitizeImageSrc(tempProfilePhotoUrl);
        if (finalPhotoUrl.startsWith('blob:')) finalPhotoUrl = '';
        if (tempProfilePhotoFile) {
          finalPhotoUrl = await uploadProfilePhotoFile(tempProfilePhotoFile);
          if (!finalPhotoUrl) {
            finalPhotoUrl = sanitizeImageSrc(currentMember.photoUrl);
            showToast('⚠️ 이미지 처리에 실패해 기존 프로필 이미지를 유지합니다.');
          }
        }

        // 3) 서버 계정 반영 (닉네임 변경 / 게스트 → 고정닉 생성 / 비밀번호 변경)
        if (becomesAccount && sb) {
          if (wasAccount) {
            if (nickChanged || newHash !== currentMember.password) {
              const { data: renamed, error: renameErr } = await sb
                .from('dc_users')
                .update({ nickname: newNick, password: newHash, updated_at: new Date().toISOString() })
                .eq('nickname', oldNick)
                .eq('password', currentMember.password)
                .select('id');
              if (renameErr || !Array.isArray(renamed) || renamed.length === 0) {
                showToast(String(renameErr?.code) === '23505'
                  ? '❌ 이미 사용 중인 닉네임입니다.'
                  : '⚠️ 서버 계정 정보 변경에 실패했습니다. 다시 로그인한 뒤 시도해 주세요.');
                return;
              }
            }
          } else {
            const created = await verifyOrCreateDcUser(newNick, null, newHash);
            if (!created || created.error || !created.isNew) {
              showToast(created?.error === 'PASSWORD_MISMATCH' || created?.isNew === false
                ? '❌ 이미 사용 중인 닉네임입니다.'
                : '⚠️ 서버에 계정을 만들지 못했습니다. 잠시 후 다시 시도해 주세요.');
              return;
            }
            currentMember.dcUserId = created.user?.id || null;
          }
        }

        // 4) 닉네임 변경 시 옛 계정 키 정리 + 방장 정보·멤버 기록 연동
        if (nickChanged && wasAccount) {
          const reg = readStoredJson('y40_accounts', {});
          const rememberFlag = reg[oldNick] ? reg[oldNick].rememberOnDevice : true;
          delete reg[oldNick];
          safeSetLocalStorage('y40_accounts', JSON.stringify(reg));
          savedRooms.forEach(r => {
            if ((r.hostNickname || '').trim() === oldNick) r.hostNickname = newNick;
          });
          safeSetLocalStorage('y40_saved_rooms', JSON.stringify(savedRooms));
          if ((currentGroup.hostNickname || '').trim() === oldNick) {
            currentGroup.hostNickname = newNick;
            persistFixedGroupState();
          }
          if (sb) {
            try {
              await sb.from('groups').update({ host_nickname: newNick }).eq('host_nickname', oldNick);
              await sb.from('group_members').update({ nickname: newNick }).eq('nickname', oldNick);
            } catch (e) {}
          }
          currentMember.nickname = newNick;
          currentMember.password = newHash;
          saveAccountToLocalRegistry({ rememberOnDevice: rememberFlag !== false, skipServer: true });
        }

        currentMember.nickname = newNick;
        currentMember.password = becomesAccount ? newHash : currentMember.password;
        currentMember.avatar = tempProfileAvatar;
        currentMember.photoUrl = finalPhotoUrl;
        currentMember.bio = newBio;
        accountServerSyncReady = true;
        persistCurrentMember();
        saveAccountToLocalRegistry({ skipServer: true });
        await pushDcUserProfileToServer();
        closeProfileModal();
        updateHeaderUI();
        renderGroupMembers();
        initRealtimeDmChannel();
        if (!isInLobbyHome) {
          await syncMyMemberRecord();
          await fetchGroupMembers();
        }
        showToast('✅ 프로필이 저장되었습니다!');
      } catch (e) {
        console.warn('프로필 저장 오류:', e);
        showToast('⚠️ 프로필 저장 중 문제가 발생했습니다. 다시 시도해 주세요.');
      } finally {
        if (btn) {
          btn.textContent = defaultBtnLabel;
          btn.disabled = false;
        }
      }
    }

    function switchAccountFromProfile() {
      closeProfileModal();
      openDcLoginModal(true);
    }
