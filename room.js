// ================= 그룹 방 정원 제한 체크 (무료 3명 / PLUS 6명) =================
async function checkRoomCapacityAvailable(groupObj, targetNickname) {
  if (!sb || !groupObj?.id) return { allowed: true };
  const isPlusRoom = Boolean(groupObj.is_plus || groupObj.isPlus);
  const maxCapacity = isPlusRoom ? 6 : 3;

  const { data: members, error } = await sb
    .from('group_members')
    .select('id, nickname')
    .eq('group_id', groupObj.id);

  if (error) {
    console.warn('정원 확인 조회 오류:', error.message);
    return { allowed: true };
  }

  const list = members || [];
  const cleanTarget = (targetNickname || '').trim();
  // 이미 해당 방에 등록된 기존 멤버는 정원이 꽉 차도 재입장 허용
  const isAlreadyMember = list.some(m => (m.nickname || '').trim() === cleanTarget);
  if (isAlreadyMember) {
    return { allowed: true, maxCapacity, currentCount: list.length };
  }

  if (list.length >= maxCapacity) {
    return {
      allowed: false,
      maxCapacity,
      currentCount: list.length,
      reason: `🚫 정원 초과! 이 방은 최대 ${maxCapacity}명(${isPlusRoom ? 'PLUS' : '무료'} 방)까지 입장할 수 있습니다.`
    };
  }

  return { allowed: true, maxCapacity, currentCount: list.length };
}

// ================= 이미지 압축 공용 유틸 (auth.js / room.js / routine.js 공용) =================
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

// 인라인 onclick 문자열 안전 이스케이프
function escapeInlineArg(str) {
  return escapeHtml(String(str ?? '').replace(/\\/g, '\\\\').replace(/'/g, "\\'"));
}

// ================= 1. 실시간 그룹 초기화 및 구독 =================
function handleKickedFromCurrentRoom(message) {
  const code = currentGroup.code;
  savedRooms = savedRooms.filter(r => r.code !== code);
  safeSetLocalStorage('y40_saved_rooms', JSON.stringify(savedRooms));
  if (typeof saveAccountToLocalRegistry === 'function') saveAccountToLocalRegistry({ skipServer: true });
  goToLobbyHome(true);
  showToast(message || '🚫 방장에 의해 해당 그룹 방에서 내보내기 되었습니다.');
}

function isMyNicknameKicked(kickedList) {
  const myNick = (currentMember.nickname || '').trim();
  return Array.isArray(kickedList) && myNick !== '' && kickedList.includes(myNick);
}

async function initRealtimeGroup() {
  updateHeaderUI();
  if (!sb) {
    const dbBadge = document.getElementById('db-status-badge');
    if (dbBadge) {
      dbBadge.textContent = '● LOCAL';
      dbBadge.className = 'text-[10px] font-extrabold text-[#2B4724]';
    }
    const bioPrefix = currentMember.bio ? `"${currentMember.bio}" · ` : '';
    const prog = calcMyProgress();
    membersList = [{
      id: 'local-me',
      nickname: currentMember.nickname,
      avatar: getEncodedAvatarValue(),
      progress: prog.pct,
      status_text: `${bioPrefix}${prog.done}/${prog.total} 완료`
    }];
    upsertSavedRoom({
      code: currentGroup.code,
      name: currentGroup.name,
      id: null,
      memberId: 'local-me',
      isPlus: Boolean(currentGroup.isPlus),
      routineMode: currentGroup.routineMode,
      hostNickname: currentGroup.hostNickname,
      fixedRoutines: currentGroup.fixedRoutines,
      fixedPeriod: currentGroup.fixedPeriod || null,
      weeklyCouponLimit: currentGroup.weeklyCouponLimit
    });
    if (typeof checkAndHandleFixedPeriodExpiry === 'function') {
      checkAndHandleFixedPeriodExpiry(false);
    }
    renderGroupMembers();
    return true;
  }

  const enteringCode = currentGroup.code;
  const { data: groupData, error: groupErr } = await sb.from('groups').select('*').eq('invite_code', enteringCode).maybeSingle();
  if (groupErr) {
    // 네트워크 오류: 저장된 방 정보로 화면은 유지하고 다음 동기화에서 재시도
    const dbBadge = document.getElementById('db-status-badge');
    if (dbBadge) {
      dbBadge.textContent = '● OFFLINE';
      dbBadge.className = 'text-[10px] font-extrabold text-rose-600';
    }
    showToast('⚠️ 서버에 연결할 수 없어 저장된 방 정보로 표시합니다.');
    return false;
  }
  if (currentGroup.code !== enteringCode || isInLobbyHome) return false; // 조회 중 다른 방으로 전환됨

  // ★ 존재하지 않는 방은 새로 만들지 않음 (유령 방 생성 방지)
  if (!groupData) {
    savedRooms = savedRooms.filter(r => r.code !== enteringCode);
    safeSetLocalStorage('y40_saved_rooms', JSON.stringify(savedRooms));
    goToLobbyHome(true);
    showToast(`🚫 초대코드 ${enteringCode} 방을 찾을 수 없습니다. (삭제되었거나 잘못된 코드)`);
    return false;
  }

  const kickedList = Array.isArray(groupData.kicked_users) ? groupData.kicked_users : [];
  if (isMyNicknameKicked(kickedList)) {
    handleKickedFromCurrentRoom('🚫 방장에 의해 내보내기 처리된 방입니다.');
    return false;
  }

  // ★ 1차 정원 초과 차단 (초대 링크 직행 및 새로고침 시 멤버 DB 등록 전 방어)
  const capCheck = await checkRoomCapacityAvailable(groupData, currentMember.nickname);
  if (!capCheck.allowed) {
    savedRooms = savedRooms.filter(r => r.code !== enteringCode);
    safeSetLocalStorage('y40_saved_rooms', JSON.stringify(savedRooms));
    goToLobbyHome(true);
    showToast(capCheck.reason);
    return false;
  }

  currentGroup.id = groupData.id;
  currentGroup.name = groupData.name;
  currentGroup.code = groupData.invite_code;
  currentGroup.isPlus = Boolean(groupData.is_plus);
  safeSetLocalStorage('y40_group_is_plus', String(currentGroup.isPlus));
  currentGroup.avatar = groupData.avatar_url || getRoomAvatar(currentGroup.code, currentGroup.avatar || '🥝');
  safeSetLocalStorage('y40_group_avatar', currentGroup.avatar);
  saveRoomAvatarToMap(currentGroup.code, currentGroup.avatar);
  currentGroup.routineMode = groupData.routine_mode || currentGroup.routineMode || 'PERSONAL_SHARE';
  currentGroup.hostNickname = groupData.host_nickname || currentGroup.hostNickname || '';

  const parsedGroupFixed = parseFixedRoutinesWithMeta(
    groupData.fixed_routines,
    currentGroup.fixedPeriod || null
  );
  currentGroup.fixedRoutines = parsedGroupFixed.routines;
  currentGroup.fixedPeriod = parsedGroupFixed.period;

  if (groupData.weekly_coupon_limit !== undefined && groupData.weekly_coupon_limit !== null) {
    currentGroup.weeklyCouponLimit = sanitizeWeeklyCouponLimit(groupData.weekly_coupon_limit, 2);
  } else {
    currentGroup.weeklyCouponLimit = sanitizeWeeklyCouponLimit(currentGroup.weeklyCouponLimit, 2);
  }
  safeSetLocalStorage('y40_group_weekly_coupon_limit', String(currentGroup.weeklyCouponLimit));
  currentGroup.kickedUsers = kickedList;
  safeSetLocalStorage('y40_group_id', currentGroup.id);
  safeSetLocalStorage('y40_group_name', currentGroup.name);
  safeSetLocalStorage('y40_invite_code', currentGroup.code);
  safeSetLocalStorage('y40_group_kicked_users', JSON.stringify(kickedList));
  persistFixedGroupState();

  if (typeof checkAndHandleFixedPeriodExpiry === 'function') {
    checkAndHandleFixedPeriodExpiry(false);
  }

  applyLobbyOrRoomView();
  renderTodayRoutines();

  await syncMyMemberRecord();
  if (isInLobbyHome || currentGroup.code !== enteringCode) return false; // 등록 중 강퇴·정원 초과로 퇴장된 경우
  await fetchGroupMembers();
  await fetchGroupFeeds();

  upsertSavedRoom({
    code: currentGroup.code,
    name: currentGroup.name,
    avatar: currentGroup.avatar,
    id: currentGroup.id,
    memberId: currentMember.id,
    isPlus: currentGroup.isPlus,
    routineMode: currentGroup.routineMode,
    hostNickname: currentGroup.hostNickname,
    fixedRoutines: currentGroup.fixedRoutines,
    fixedPeriod: currentGroup.fixedPeriod,
    weeklyCouponLimit: currentGroup.weeklyCouponLimit
  });

  if (activeRoomChannel) {
    try { sb.removeChannel(activeRoomChannel); } catch (e) {}
  }

  const channelGroupId = currentGroup.id;
  activeRoomChannel = sb.channel(`room-${channelGroupId}`)
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'groups', filter: `id=eq.${channelGroupId}` }, payload => {
      if (!payload.new || currentGroup.id !== channelGroupId || isInLobbyHome) return;
      const updatedKicked = Array.isArray(payload.new.kicked_users) ? payload.new.kicked_users : [];
      currentGroup.kickedUsers = updatedKicked;
      safeSetLocalStorage('y40_group_kicked_users', JSON.stringify(updatedKicked));
      if (isMyNicknameKicked(updatedKicked)) {
        handleKickedFromCurrentRoom();
        return;
      }

      const prevFixedStr = JSON.stringify({
        routines: currentGroup.fixedRoutines || [],
        period: currentGroup.fixedPeriod || null
      });
      const prevHost = (currentGroup.hostNickname || '').trim();
      const prevCouponLimit = currentGroup.weeklyCouponLimit;

      if (payload.new.name) {
        currentGroup.name = payload.new.name;
        safeSetLocalStorage('y40_group_name', currentGroup.name);
      }
      if (payload.new.avatar_url) {
        currentGroup.avatar = payload.new.avatar_url;
        safeSetLocalStorage('y40_group_avatar', currentGroup.avatar);
        saveRoomAvatarToMap(currentGroup.code, currentGroup.avatar);
      }
      if (typeof payload.new.is_plus !== 'undefined') {
        currentGroup.isPlus = Boolean(payload.new.is_plus);
        safeSetLocalStorage('y40_group_is_plus', String(currentGroup.isPlus));
      }
      currentGroup.routineMode = payload.new.routine_mode || currentGroup.routineMode;
      currentGroup.hostNickname = payload.new.host_nickname || currentGroup.hostNickname;

      const parsedUpdatedFixed = parseFixedRoutinesWithMeta(payload.new.fixed_routines, null);
      currentGroup.fixedRoutines = parsedUpdatedFixed.routines;
      currentGroup.fixedPeriod = parsedUpdatedFixed.period;

      if (payload.new.weekly_coupon_limit !== undefined && payload.new.weekly_coupon_limit !== null) {
        currentGroup.weeklyCouponLimit = sanitizeWeeklyCouponLimit(payload.new.weekly_coupon_limit, 2);
        safeSetLocalStorage('y40_group_weekly_coupon_limit', String(currentGroup.weeklyCouponLimit));
      }

      persistFixedGroupState();
      upsertSavedRoom({
        code: currentGroup.code,
        name: currentGroup.name,
        avatar: currentGroup.avatar,
        id: currentGroup.id,
        isPlus: currentGroup.isPlus,
        routineMode: currentGroup.routineMode,
        hostNickname: currentGroup.hostNickname,
        fixedRoutines: currentGroup.fixedRoutines,
        fixedPeriod: currentGroup.fixedPeriod,
        weeklyCouponLimit: currentGroup.weeklyCouponLimit
      });

      applyLobbyOrRoomView();
      renderTodayRoutines();
      if (typeof updatePlusUI === 'function') updatePlusUI();

      const nextFixedStr = JSON.stringify({
        routines: currentGroup.fixedRoutines,
        period: currentGroup.fixedPeriod
      });
      const manageModal = document.getElementById('room-manage-modal');
      if (manageModal && !manageModal.classList.contains('hidden')) {
        // 방장이 편집 중인 초안은 덮어쓰지 않고, 편집 중이 아닐 때만 서버 값으로 갱신
        if (!manageRoomDraftDirty) {
          manageRoomDraftMode = currentGroup.routineMode || 'PERSONAL_SHARE';
          manageRoomDraftFixed = Array.isArray(currentGroup.fixedRoutines)
            ? JSON.parse(JSON.stringify(currentGroup.fixedRoutines))
            : [];
        } else if (prevFixedStr !== nextFixedStr) {
          showToast('ℹ️ 다른 곳에서 고정 루틴 설정이 변경되었습니다. 저장 시 지금 편집 중인 내용으로 덮어씁니다.');
        }
        if (prevCouponLimit !== currentGroup.weeklyCouponLimit) manageRoomCouponDirty = false;
        renderRoomManageModalContent();
      }

      const nextHost = (currentGroup.hostNickname || '').trim();
      if (prevHost && nextHost && prevHost !== nextHost) {
        showToast(nextHost === (currentMember.nickname || '').trim()
          ? '👑 방장 권한을 위임받았습니다!'
          : `👑 방장이 '${nextHost}'님으로 변경되었습니다.`);
      }

      if (!isCurrentRoomHost() && prevFixedStr !== nextFixedStr) {
        showToast('🔒 방장이 우리 방 고정 루틴·기간 설정을 업데이트했습니다!');
      }
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'group_members', filter: `group_id=eq.${channelGroupId}` }, payload => {
      if (currentGroup.id !== channelGroupId || isInLobbyHome) return;
      if (payload.eventType === 'DELETE' && payload.old && currentMember.id && payload.old.id === currentMember.id) {
        handleKickedFromCurrentRoom();
        return;
      }
      fetchGroupMembers();
      if (payload.eventType === 'INSERT' && payload.new && payload.new.id !== currentMember.id
        && (payload.new.nickname || '') !== (currentMember.nickname || '')) {
        showToast(`🎉 새로운 멤버 '${payload.new.nickname}'님이 초대코드로 입장했습니다!`);
      }
    })
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'feeds', filter: `group_id=eq.${channelGroupId}` }, payload => {
      if (currentGroup.id !== channelGroupId || isInLobbyHome) return;
      const row = payload.new || {};
      const isRowPrivate = row.is_private === true || String(row.is_private).toLowerCase() === 'true';
      const isOtherUser = (row.author_name || '').trim() !== (currentMember.nickname || '').trim();
      if (isRowPrivate && isOtherUser) return;
      fetchGroupFeeds();
      if (isOtherUser) {
        showToast(`🔔 ${row.author_name}: ${row.content}`);
      }
    })
    .on('broadcast', { event: 'room_plus_updated' }, ({ payload }) => {
      if (!payload || typeof payload.isPlus === 'undefined' || currentGroup.id !== channelGroupId) return;
      currentGroup.isPlus = Boolean(payload.isPlus);
      safeSetLocalStorage('y40_group_is_plus', String(currentGroup.isPlus));
      upsertSavedRoom({
        code: currentGroup.code,
        isPlus: currentGroup.isPlus
      });
      if (typeof updatePlusUI === 'function') updatePlusUI();
      const manageModal = document.getElementById('room-manage-modal');
      if (manageModal && !manageModal.classList.contains('hidden')) {
        renderRoomManageModalContent();
      }
      if (payload.by && payload.by !== currentMember.nickname) {
        showToast(currentGroup.isPlus
          ? `👑 ${payload.by}님이 이 방을 PLUS 최대 6명으로 확장했습니다!`
          : 'ℹ️ 방 정원이 기본 3명으로 변경되었습니다.');
      }
    })
    .on('broadcast', { event: 'member_routines_sync' }, ({ payload }) => {
      if (!payload || !payload.nickname || currentGroup.id !== channelGroupId) return;
      const snap = Array.isArray(payload.routines) ? payload.routines : [];
      const snapDate = payload.date || toLocalDateStr(payload.updatedAt) || getTodayStr();
      if (snapDate !== getTodayStr()) return; // 어제 스냅샷은 오늘 달성률에 반영하지 않음
      setMemberRoutineCache(payload.nickname, snap, snapDate);
      const m = membersList.find(item => item.nickname === payload.nickname);
      if (m) {
        m.routines_snapshot = snap;
        const total = snap.length;
        const done = snap.filter(r => Boolean(r.completed)).length;
        const pct = total === 0 ? 0 : Math.round((done / total) * 100);
        m.progress = pct;
        m.completed_count = done;
        m.total_count = total;
        m.updated_at = payload.updatedAt || new Date().toISOString();
        const bioPart = String(m.status_text || '').includes('·')
          ? String(m.status_text).split('·')[0].trim() + ' · '
          : '';
        m.status_text = `${bioPart}${done}/${total} 루틴 완료`;
      }
      renderGroupMembers();
      if (selectedPeerMember && selectedPeerMember.nickname === payload.nickname && typeof renderPeerRoutineDetails === 'function') {
        renderPeerRoutineDetails(selectedPeerMember);
      }
    })
    .on('broadcast', { event: 'request_routines_sync' }, () => {
      if (currentGroup.id !== channelGroupId) return;
      broadcastMyRoutineSnapshot(buildMyRoutineSnapshot());
    })
    .subscribe((status) => {
      if (status === 'SUBSCRIBED' && activeRoomChannel) {
        try {
          activeRoomChannel.send({ type: 'broadcast', event: 'request_routines_sync', payload: { from: currentMember.nickname } });
          broadcastMyRoutineSnapshot(buildMyRoutineSnapshot());
        } catch (e) {}
      }
    });

  if (window.groupSyncIntervalId) clearInterval(window.groupSyncIntervalId);
  window.groupSyncIntervalId = setInterval(() => {
    if (!isInLobbyHome && currentGroup.id && !document.hidden) {
      if (typeof checkAndHandleFixedPeriodExpiry === 'function') {
        checkAndHandleFixedPeriodExpiry(true);
      }
      fetchGroupMembers();
      fetchGroupFeeds();
    }
  }, 5000);

  return true;
}

function buildMyRoutineSnapshot() {
  return getActiveRoutinesList().map(r => ({
    id: r.id,
    title: r.title,
    time: r.time || '',
    completed: Boolean(r.completed),
    restProtected: Boolean(r.restProtected),
    verifyMethod: r.verifyMethod || null
  }));
}

function broadcastMyRoutineSnapshot(snapshot) {
  if (!activeRoomChannel || !currentMember.nickname) return;
  try {
    activeRoomChannel.send({
      type: 'broadcast',
      event: 'member_routines_sync',
      payload: {
        nickname: currentMember.nickname,
        memberId: currentMember.id,
        routines: snapshot,
        date: getTodayStr(),
        updatedAt: new Date().toISOString()
      }
    });
  } catch (e) {}
}

// ---------- 내 멤버 기록 동기화: 동시 호출을 하나로 묶어 중복 등록 경합 방지 ----------
let memberSyncInFlight = null;
let memberSyncQueued = false;
let memberSyncTimer = null;

function scheduleMemberRecordSync(delay = 700) {
  if (isInLobbyHome) return;
  if (memberSyncTimer) clearTimeout(memberSyncTimer);
  memberSyncTimer = setTimeout(() => {
    memberSyncTimer = null;
    syncMyMemberRecord();
  }, delay);
}

function syncMyMemberRecord() {
  if (memberSyncInFlight) {
    memberSyncQueued = true;
    return memberSyncInFlight;
  }
  memberSyncInFlight = (async () => {
    try {
      do {
        memberSyncQueued = false;
        await syncMyMemberRecordCore();
      } while (memberSyncQueued && !isInLobbyHome);
    } catch (e) {
      console.warn('멤버 기록 동기화 오류:', e);
    } finally {
      memberSyncInFlight = null;
    }
  })();
  return memberSyncInFlight;
}

async function syncMyMemberRecordCore() {
  if (isInLobbyHome) return;
  const { pct, done, total } = calcMyProgress();
  const bioPrefix = currentMember.bio ? `💬 ${currentMember.bio} · ` : '';
  const statusText = `${bioPrefix}${done}/${total} 루틴 완료`;
  const encodedAvatar = getEncodedAvatarValue();
  const routineSnapshot = buildMyRoutineSnapshot();
  const groupId = currentGroup.id;
  const groupCode = currentGroup.code;

  if (currentMember.nickname) {
    setMemberRoutineCache(currentMember.nickname, routineSnapshot);
  }

  if (!sb || !groupId) {
    membersList = [{
      id: 'local-me',
      nickname: currentMember.nickname,
      avatar: encodedAvatar,
      progress: pct,
      status_text: statusText,
      routines_snapshot: routineSnapshot
    }];
    renderGroupMembers();
    return;
  }

  // 강퇴된 상태라면 기록 갱신·재등록을 하지 않음
  if (isMyNicknameKicked(currentGroup.kickedUsers)) {
    handleKickedFromCurrentRoom();
    return;
  }

  broadcastMyRoutineSnapshot(routineSnapshot);

  if (currentMember.id === 'local-me') currentMember.id = null;
  if (!currentMember.id && currentMember.nickname) {
    const { data: existingMember } = await sb
      .from('group_members')
      .select('id')
      .eq('group_id', groupId)
      .eq('nickname', currentMember.nickname)
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle();
    if (existingMember?.id) {
      currentMember.id = existingMember.id;
      safeSetLocalStorage('y40_member_id', existingMember.id);
    }
  }
  if (currentGroup.id !== groupId) return;

  if (currentMember.id) {
    const nowIso = new Date().toISOString();
    let { data, error } = await sb.from('group_members').update({
      group_id: groupId,
      nickname: currentMember.nickname,
      avatar: encodedAvatar,
      progress: pct,
      completed_count: done,
      total_count: total,
      status_text: statusText,
      routines_snapshot: routineSnapshot,
      updated_at: nowIso
    }).eq('id', currentMember.id).select().maybeSingle();

    if (error) {
      const fallback = await sb.from('group_members').update({
        nickname: currentMember.nickname,
        avatar: encodedAvatar,
        progress: pct,
        status_text: statusText,
        updated_at: nowIso
      }).eq('id', currentMember.id).select().maybeSingle();
      data = fallback.data;
      if (fallback.error) {
        const minimal = await sb.from('group_members').update({
          progress: pct,
          status_text: statusText
        }).eq('id', currentMember.id).select().maybeSingle();
        data = minimal.data;
        if (minimal.error) return; // 네트워크 오류 시 새로 등록하지 않음 (중복 등록 방지)
      }
    }
    if (data) return;
    // 업데이트 대상 행이 없음 = 내 멤버 기록이 삭제됨(강퇴 또는 다른 기기에서 나가기)
    currentMember.id = null;
    safeRemoveLocalStorage('y40_member_id');
  }

  // ★ 새로 등록하기 직전에 서버 기준으로 강퇴 여부·정원을 다시 확인 (강퇴 멤버 자동 재등록 차단)
  const { data: freshGroup, error: freshErr } = await sb
    .from('groups')
    .select('id, is_plus, kicked_users')
    .eq('id', groupId)
    .maybeSingle();
  if (freshErr) return;
  if (!freshGroup) {
    goToLobbyHome(true);
    showToast('🚫 방이 삭제되어 홈으로 이동했습니다.');
    return;
  }
  const freshKicked = Array.isArray(freshGroup.kicked_users) ? freshGroup.kicked_users : [];
  currentGroup.kickedUsers = freshKicked;
  if (isMyNicknameKicked(freshKicked)) {
    handleKickedFromCurrentRoom();
    return;
  }
  const capCheck = await checkRoomCapacityAvailable(freshGroup, currentMember.nickname);
  if (!capCheck.allowed) {
    savedRooms = savedRooms.filter(r => r.code !== groupCode);
    safeSetLocalStorage('y40_saved_rooms', JSON.stringify(savedRooms));
    goToLobbyHome(true);
    showToast(capCheck.reason);
    return;
  }
  if (currentGroup.id !== groupId || isInLobbyHome) return;

  let { data: inserted, error: insErr } = await sb.from('group_members').insert([{
    group_id: groupId,
    nickname: currentMember.nickname,
    avatar: encodedAvatar,
    progress: pct,
    completed_count: done,
    total_count: total,
    status_text: statusText,
    routines_snapshot: routineSnapshot
  }]).select().single();

  if (insErr) {
    if (String(insErr.code) === '23505') {
      // (group_id, nickname) 고유 제약이 있는 경우: 이미 다른 요청이 등록 → 기존 행 사용
      const { data: dupRow } = await sb.from('group_members').select('id').eq('group_id', groupId).eq('nickname', currentMember.nickname).maybeSingle();
      inserted = dupRow || null;
    } else {
      const fallbackIns = await sb.from('group_members').insert([{
        group_id: groupId,
        nickname: currentMember.nickname,
        avatar: encodedAvatar,
        progress: pct,
        completed_count: done,
        total_count: total,
        status_text: statusText
      }]).select().single();
      inserted = fallbackIns.data;
    }
  }

  if (inserted) {
    currentMember.id = inserted.id;
    safeSetLocalStorage('y40_member_id', inserted.id);
    upsertSavedRoom({
      code: groupCode,
      name: currentGroup.name,
      id: groupId,
      memberId: inserted.id
    });
  }
}

async function fetchGroupMembers() {
  if (!sb || !currentGroup.id) return;
  const requestGroupId = currentGroup.id;
  const { data } = await sb.from('group_members').select('*').eq('group_id', requestGroupId).order('created_at', { ascending: true });
  if (!data || currentGroup.id !== requestGroupId || isInLobbyHome) return; // 응답 도착 전 방이 바뀌었으면 무시
  // 같은 닉네임이 중복 등록된 경우(과거 경합으로 생긴 행) 화면·정원 계산에서는 하나만 사용
  const seenNicks = new Set();
  membersList = data.filter(m => {
    const key = (m.nickname || '').trim();
    if (!key || seenNicks.has(key)) return false;
    seenNicks.add(key);
    return true;
  });
  renderGroupMembers();
  const sheet = document.getElementById('room-invite-bottom-sheet');
  if (sheet && !sheet.classList.contains('hidden') && typeof renderRoomInviteFriendsList === 'function') {
    renderRoomInviteFriendsList();
  }
  const manageModal = document.getElementById('room-manage-modal');
  if (manageModal && !manageModal.classList.contains('hidden')) {
    renderRoomManageModalContent();
  }
}

function isFeedVisibleToMe(feed) {
  if (!feed || !feed.isPrivate) return true;
  const myNick = (currentMember.nickname || '').trim();
  const authorNick = (feed.author || feed.author_name || '').trim();
  return myNick !== '' && authorNick === myNick;
}

function formatFeedTimeLabel(createdAt) {
  const d = new Date(createdAt);
  if (Number.isNaN(d.getTime())) return '';
  const hm = d.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
  return toLocalDateStr(createdAt) === getTodayStr() ? hm : `${d.getMonth() + 1}.${d.getDate()} ${hm}`;
}

async function fetchGroupFeeds() {
  if (!sb || !currentGroup.id) return;
  const requestGroupId = currentGroup.id;
  const roomCode = currentGroup.code;
  const { data } = await sb.from('feeds').select('*').eq('group_id', requestGroupId).order('created_at', { ascending: false }).limit(40);
  if (!data || currentGroup.id !== requestGroupId || isInLobbyHome) return;
  const myNick = (currentMember.nickname || '').trim();
  const serverFeeds = data
    .filter(f => {
      const isPriv = f.is_private === true || String(f.is_private).toLowerCase() === 'true';
      if (!isPriv) return true;
      return (f.author_name || '').trim() === myNick; // 구버전에 서버로 올라간 내 비공개 글만 표시
    })
    .map(f => ({
      id: f.id,
      author: f.author_name,
      text: f.content,
      photoUrl: f.photo_url,
      createdAt: f.created_at,
      time: formatFeedTimeLabel(f.created_at),
      isPrivate: f.is_private === true || String(f.is_private).toLowerCase() === 'true'
    }));
  // '나만 보기' 회고는 서버에 올리지 않고 이 기기에만 보관 → 화면에서만 합쳐 보여줌
  const localPrivate = getPrivateFeedsLocal(roomCode)
    .filter(f => (f.author || '').trim() === myNick)
    .map(f => ({ ...f, time: formatFeedTimeLabel(f.createdAt) }));
  liveFeeds = [...serverFeeds, ...localPrivate]
    .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
    .slice(0, 50);
  renderLiveFeeds();
}

// ================= 2. 숫자 6자리 초대코드 생성 & 방 이동 =================
function openInviteJoinModal() {
  const activeBox = document.getElementById('invite-modal-active-room-box');
  if (isInLobbyHome) {
    activeBox?.classList.add('hidden');
  } else {
    activeBox?.classList.remove('hidden');
    const codeEl = document.getElementById('modal-current-code');
    if (codeEl) codeEl.textContent = currentGroup.code;
  }
  const joinInput = document.getElementById('join-code-input');
  if (joinInput) joinInput.value = '';
  document.getElementById('invite-join-modal')?.classList.remove('hidden');
}

function closeInviteJoinModal() {
  document.getElementById('invite-join-modal')?.classList.add('hidden');
}

let tempNewRoomAvatar = '🥝';
let tempNewRoomPhotoFile = null;
let tempNewRoomObjectUrl = '';

function selectNewRoomEmoji(emoji) {
  tempNewRoomAvatar = emoji;
  tempNewRoomPhotoFile = null;
  revokeObjectUrlSafe(tempNewRoomObjectUrl);
  tempNewRoomObjectUrl = '';
  const prev = document.getElementById('new-room-avatar-preview');
  if (prev) prev.textContent = emoji;
}

function handleNewRoomPhotoSelect(event) {
  const file = event.target.files[0];
  if (!file) return;
  const err = validateImageFile(file);
  if (err) {
    showToast(`⚠️ ${err}`);
    event.target.value = '';
    return;
  }
  revokeObjectUrlSafe(tempNewRoomObjectUrl);
  tempNewRoomPhotoFile = file;
  tempNewRoomObjectUrl = URL.createObjectURL(file);
  const prev = document.getElementById('new-room-avatar-preview');
  if (prev) prev.innerHTML = `<img src="${escapeHtml(tempNewRoomObjectUrl)}" class="w-full h-full object-cover" />`;
}

function openCreateRoomModeModal() {
  tempNewRoomAvatar = '🥝';
  tempNewRoomPhotoFile = null;
  revokeObjectUrlSafe(tempNewRoomObjectUrl);
  tempNewRoomObjectUrl = '';
  const prev = document.getElementById('new-room-avatar-preview');
  if (prev) prev.textContent = '🥝';
  const pInput = document.getElementById('new-room-photo-input');
  if (pInput) pInput.value = '';
  const titleEl = document.getElementById('new-room-title-input');
  if (titleEl) titleEl.value = '';
  const couponSelect = document.getElementById('new-room-weekly-coupon-select');
  if (couponSelect) couponSelect.value = '2';
  const fixedRadio = document.querySelector('input[name="roomRoutineMode"][value="FIXED_GROUP"]');
  if (fixedRadio) fixedRadio.checked = true;
  updateCreateRoomModeCardStyle();
  document.getElementById('create-room-mode-modal')?.classList.remove('hidden');
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function closeCreateRoomModeModal() {
  document.getElementById('create-room-mode-modal')?.classList.add('hidden');
  revokeObjectUrlSafe(tempNewRoomObjectUrl);
  tempNewRoomObjectUrl = '';
}

function updateCreateRoomModeCardStyle() {
  const val = document.querySelector('input[name="roomRoutineMode"]:checked')?.value || 'FIXED_GROUP';
  const fixedCard = document.getElementById('mode-card-fixed');
  const personalCard = document.getElementById('mode-card-personal');
  if (!fixedCard || !personalCard) return;
  if (val === 'FIXED_GROUP') {
    fixedCard.className = 'flex items-start gap-2.5 p-3 rounded-2xl border-2 border-[#142F10] bg-[#F6FAF0] cursor-pointer transition';
    personalCard.className = 'flex items-start gap-2.5 p-3 rounded-2xl border border-black/[0.1] bg-white cursor-pointer transition';
  } else {
    personalCard.className = 'flex items-start gap-2.5 p-3 rounded-2xl border-2 border-[#142F10] bg-[#F6FAF0] cursor-pointer transition';
    fixedCard.className = 'flex items-start gap-2.5 p-3 rounded-2xl border border-black/[0.1] bg-white cursor-pointer transition';
  }
}

async function uploadOrCompressRoomPhoto(file) {
  if (!file || validateImageFile(file)) return null;
  try {
    const { blob, dataUrl } = await compressImageFile(file, 480, 0.72);
    if (sb) {
      const fileName = `room_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.jpg`;
      const { error } = await sb.storage.from('routine-photos').upload(fileName, blob, { contentType: 'image/jpeg' });
      if (!error) {
        const { data } = sb.storage.from('routine-photos').getPublicUrl(fileName);
        if (data?.publicUrl) return `IMG:${data.publicUrl}`;
      }
    }
    if (sanitizeImageSrc(dataUrl)) return `IMG:${dataUrl}`;
  } catch (e) {
    console.warn('방 대표 사진 압축 실패, 기본 방식 진행:', e);
  }
  const dataUrl = await fileToCompressedDataUrl(file, 240);
  return sanitizeImageSrc(dataUrl) ? `IMG:${dataUrl}` : null;
}

let isCreatingRoom = false;

async function submitCreateRoomWithMode() {
  if (isCreatingRoom) return;
  const customTitle = (document.getElementById('new-room-title-input')?.value || '').trim();
  const selectedMode = document.querySelector('input[name="roomRoutineMode"]:checked')?.value || 'FIXED_GROUP';
  const couponSel = document.getElementById('new-room-weekly-coupon-select');
  const weeklyCouponLimit = sanitizeWeeklyCouponLimit(couponSel ? couponSel.value : 2, 2);
  isCreatingRoom = true;
  try {
    let finalRoomAvatar = tempNewRoomAvatar || '🥝';
    if (tempNewRoomPhotoFile) {
      const uploaded = await uploadOrCompressRoomPhoto(tempNewRoomPhotoFile);
      if (uploaded) finalRoomAvatar = uploaded;
      else showToast('⚠️ 대표 사진 처리에 실패해 기본 이모지로 만듭니다.');
    }
    closeCreateRoomModeModal();
    await createNewGroupRoom(selectedMode, customTitle, finalRoomAvatar, weeklyCouponLimit);
  } finally {
    isCreatingRoom = false;
  }
}

// 서버에 없는 6자리 코드를 생성 (중복 코드로 남의 방에 합쳐지는 문제 방지)
async function generateUniqueRoomCode() {
  for (let attempt = 0; attempt < 8; attempt++) {
    const code = generateNumeric6Code();
    if (savedRooms.some(r => r.code === code)) continue;
    if (!sb) return code;
    const { data, error } = await sb.from('groups').select('id').eq('invite_code', code).maybeSingle();
    if (error) return null;
    if (!data) return code;
  }
  return null;
}

async function createNewGroupRoom(routineMode = 'FIXED_GROUP', customTitle = '', roomAvatar = '🥝', weeklyCouponLimit = 2) {
  const roomIsPlus = Boolean(isPlusMember);
  const validWeeklyCoupon = sanitizeWeeklyCouponLimit(weeklyCouponLimit, 2);
  const hostNick = currentMember.nickname || '게스트';
  let randomCode = await generateUniqueRoomCode();
  if (!randomCode) {
    showToast('⚠️ 서버 연결이 불안정해 방을 만들지 못했습니다. 잠시 후 다시 시도해 주세요.');
    return false;
  }
  const roomName = customTitle || `그룹 (${randomCode})`;
  let createdRow = null;

  if (sb) {
    const basePayload = {
      name: roomName,
      is_plus: roomIsPlus,
      routine_mode: routineMode,
      host_nickname: hostNick,
      fixed_routines: [],
      kicked_users: []
    };
    for (let attempt = 0; attempt < 3 && !createdRow; attempt++) {
      let { data, error } = await sb.from('groups').insert([{
        ...basePayload,
        invite_code: randomCode,
        avatar_url: roomAvatar,
        weekly_coupon_limit: validWeeklyCoupon
      }]).select().single();
      if (error && String(error.code) === '23505') {
        randomCode = await generateUniqueRoomCode();
        if (!randomCode) break;
        continue;
      }
      if (error) {
        // 선택 컬럼(avatar_url / weekly_coupon_limit)이 없는 스키마 대비: 기본 정보로 만든 뒤 컬럼별로 따로 반영
        const fallbackRes = await sb.from('groups').insert([{ ...basePayload, invite_code: randomCode }]).select().single();
        data = fallbackRes.data;
        if (data) {
          const [avatarRes, couponRes] = await Promise.all([
            sb.from('groups').update({ avatar_url: roomAvatar }).eq('id', data.id),
            sb.from('groups').update({ weekly_coupon_limit: validWeeklyCoupon }).eq('id', data.id)
          ]);
          if (avatarRes.error) console.warn('방 대표 이미지 저장 실패:', avatarRes.error.message);
          if (couponRes.error) console.warn('방 쿠폰 한도 저장 실패:', couponRes.error.message);
        }
      }
      createdRow = data || null;
      if (!createdRow) break;
    }
    if (!createdRow) {
      showToast('⚠️ 방 개설에 실패했습니다. 네트워크 상태를 확인한 뒤 다시 시도해 주세요.');
      return false;
    }
  }

  resetRoomScopedState();
  currentGroup.code = randomCode;
  currentGroup.name = roomName;
  currentGroup.avatar = roomAvatar || '🥝';
  currentGroup.id = createdRow ? createdRow.id : null;
  currentGroup.isPlus = roomIsPlus;
  currentGroup.routineMode = routineMode;
  currentGroup.hostNickname = hostNick;
  currentGroup.fixedRoutines = [];
  currentGroup.fixedPeriod = null;
  currentGroup.weeklyCouponLimit = validWeeklyCoupon;
  currentMember.id = null;
  isInLobbyHome = false;
  safeRemoveLocalStorage('y40_member_id');
  if (currentGroup.id) safeSetLocalStorage('y40_group_id', currentGroup.id);
  else safeRemoveLocalStorage('y40_group_id');
  safeSetLocalStorage('y40_invite_code', randomCode);
  safeSetLocalStorage('y40_group_name', currentGroup.name);
  safeSetLocalStorage('y40_group_avatar', currentGroup.avatar);
  safeSetLocalStorage('y40_group_is_plus', String(roomIsPlus));
  safeSetLocalStorage('y40_group_weekly_coupon_limit', String(validWeeklyCoupon));
  saveRoomAvatarToMap(randomCode, currentGroup.avatar);
  safeSetLocalStorage('y40_in_lobby', 'false');
  persistFixedGroupState();
  closeInviteJoinModal();
  applyLobbyOrRoomView();
  renderTodayRoutines();

  if (sb) {
    const entered = await initRealtimeGroup();
    if (entered === false) return false;
  } else {
    upsertSavedRoom({
      code: randomCode,
      name: currentGroup.name,
      avatar: currentGroup.avatar,
      id: null,
      memberId: 'local-me',
      isPlus: roomIsPlus,
      routineMode,
      hostNickname: currentGroup.hostNickname,
      fixedRoutines: [],
      fixedPeriod: null,
      weeklyCouponLimit: validWeeklyCoupon
    });
    updateHeaderUI();
  }

  const modeDesc = routineMode === 'FIXED_GROUP' ? '그룹 고정 스케줄 방' : '개인 스케줄 공유 방';
  const capDesc = roomIsPlus ? ' · PLUS 최대 6명' : ' · 최대 3명';
  showToast(`✨ ${modeDesc}(${randomCode}${capDesc})이 개설되었습니다!`);
  return true;
}

// 초대코드 입장. 성공 시 true, 실패(없는 코드·강퇴·정원 초과·네트워크 오류) 시 false 반환
async function joinGroupWithCode(overrideCode = null) {
  const rawInput = overrideCode ?? (document.getElementById('join-code-input')?.value || '');
  const code = normalize6DigitCode(rawInput);
  if (!code) {
    showToast('숫자 6자리 초대코드를 정확히 입력해 주세요!');
    return false;
  }

  const existingSaved = savedRooms.find(r => r.code === code);

  // 온라인 모드: 방 존재 여부 · 강퇴 여부 · 정원 초과 여부를 먼저 검사한 뒤 화면 전환
  if (sb) {
    let targetGroup = null;
    try {
      const { data, error } = await sb.from('groups').select('*').eq('invite_code', code).maybeSingle();
      if (error) throw error;
      targetGroup = data;
    } catch (e) {
      showToast('⚠️ 네트워크 오류로 방 정보를 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.');
      return false;
    }

    // ★ 존재하지 않는 코드로는 방을 새로 만들지 않음 (유령 방 생성 방지)
    if (!targetGroup) {
      showToast(`🚫 초대코드 ${code}에 해당하는 방이 없습니다. 코드를 다시 확인해 주세요.`);
      return false;
    }

    const kickedList = Array.isArray(targetGroup.kicked_users) ? targetGroup.kicked_users : [];
    if (isMyNicknameKicked(kickedList)) {
      showToast('🚫 방장에 의해 내보내기 처리되어 재입장이 차단된 방입니다.');
      return false;
    }

    // ★ 2차 정원 초과 차단 (초대코드 입력 입장 시 화면 전환 전 즉시 차단)
    const capCheck = await checkRoomCapacityAvailable(targetGroup, currentMember.nickname);
    if (!capCheck.allowed) {
      showToast(capCheck.reason);
      return false;
    }

    resetRoomScopedState();
    currentMember.id = (existingSaved?.memberId && existingSaved.memberId !== 'local-me') ? existingSaved.memberId : null;
    if (currentMember.id) safeSetLocalStorage('y40_member_id', currentMember.id);
    else safeRemoveLocalStorage('y40_member_id');

    currentGroup.id = targetGroup.id;
    currentGroup.code = code;
    currentGroup.name = targetGroup.name;
    currentGroup.isPlus = Boolean(targetGroup.is_plus);
    safeSetLocalStorage('y40_group_is_plus', String(currentGroup.isPlus));
    if (targetGroup.avatar_url) {
      currentGroup.avatar = targetGroup.avatar_url;
      safeSetLocalStorage('y40_group_avatar', currentGroup.avatar);
      saveRoomAvatarToMap(code, currentGroup.avatar);
    } else {
      currentGroup.avatar = getRoomAvatar(code, existingSaved?.avatar || '🥝');
    }
    currentGroup.routineMode = targetGroup.routine_mode || 'PERSONAL_SHARE';
    currentGroup.hostNickname = targetGroup.host_nickname || '';
    currentGroup.kickedUsers = kickedList;

    const parsedJoinFixed = parseFixedRoutinesWithMeta(targetGroup.fixed_routines, null);
    currentGroup.fixedRoutines = parsedJoinFixed.routines;
    currentGroup.fixedPeriod = parsedJoinFixed.period;

    currentGroup.weeklyCouponLimit = (targetGroup.weekly_coupon_limit !== undefined && targetGroup.weekly_coupon_limit !== null)
      ? sanitizeWeeklyCouponLimit(targetGroup.weekly_coupon_limit, 2)
      : sanitizeWeeklyCouponLimit(existingSaved?.weeklyCouponLimit, 2);
    safeSetLocalStorage('y40_group_weekly_coupon_limit', String(currentGroup.weeklyCouponLimit));
    isInLobbyHome = false;

    safeSetLocalStorage('y40_invite_code', code);
    safeSetLocalStorage('y40_group_id', targetGroup.id);
    safeSetLocalStorage('y40_group_name', targetGroup.name);
    safeSetLocalStorage('y40_in_lobby', 'false');
    persistFixedGroupState();
    closeInviteJoinModal();
    applyLobbyOrRoomView();
    renderTodayRoutines();

    const entered = await initRealtimeGroup();
    if (entered === false) return false;

    if (!existingSaved) {
      await pushFeedToBackend({
        author: currentMember.nickname,
        text: `초대코드(${code})로 그룹에 합류했습니다! 👋`,
        isPrivate: false
      });
    }
    showToast(`🎉 '${currentMember.nickname}'님으로 [${currentGroup.name}]에 입장 완료!`);
    return true;
  }

  // 오프라인(로컬) 모드: 이 기기에 저장된 방만 재입장 가능
  if (!existingSaved) {
    showToast('🚫 오프라인 모드에서는 이 기기에 저장된 방에만 입장할 수 있습니다.');
    return false;
  }
  resetRoomScopedState();
  currentMember.id = existingSaved.memberId || null;
  if (currentMember.id) safeSetLocalStorage('y40_member_id', currentMember.id);
  else safeRemoveLocalStorage('y40_member_id');
  currentGroup.code = code;
  currentGroup.name = existingSaved.name || `그룹 (${code})`;
  currentGroup.isPlus = Boolean(existingSaved.isPlus);
  currentGroup.routineMode = existingSaved.routineMode || 'PERSONAL_SHARE';
  currentGroup.hostNickname = existingSaved.hostNickname || '';
  currentGroup.fixedRoutines = existingSaved.fixedRoutines || [];
  currentGroup.fixedPeriod = existingSaved.fixedPeriod || null;
  currentGroup.weeklyCouponLimit = sanitizeWeeklyCouponLimit(existingSaved.weeklyCouponLimit, 2);
  isInLobbyHome = false;
  safeSetLocalStorage('y40_invite_code', code);
  safeSetLocalStorage('y40_group_is_plus', String(currentGroup.isPlus));
  safeSetLocalStorage('y40_in_lobby', 'false');
  persistFixedGroupState();
  closeInviteJoinModal();
  applyLobbyOrRoomView();
  renderTodayRoutines();
  upsertSavedRoom({
    code,
    name: currentGroup.name,
    id: null,
    memberId: 'local-me',
    isPlus: currentGroup.isPlus,
    routineMode: currentGroup.routineMode,
    hostNickname: currentGroup.hostNickname,
    fixedRoutines: currentGroup.fixedRoutines,
    fixedPeriod: currentGroup.fixedPeriod
  });
  updateHeaderUI();
  showToast(`🚪 방 코드(${code})로 입장했습니다.`);
  return true;
}

// 클립보드 복사: 실제 성공 여부에 따라 안내 (권한 거부·비보안 환경 대비 대체 복사 포함)
async function copyTextToClipboard(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (e) {}
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch (e) {
    return false;
  }
}

async function copyInviteInfo() {
  const targetCode = (!isInLobbyHome && currentGroup.code)
    ? currentGroup.code
    : (savedRooms[0]?.code || '');
  const baseUrl = window.location.origin + window.location.pathname;
  if (!targetCode) {
    const ok = await copyTextToClipboard(baseUrl);
    showToast(ok
      ? '🔗 앱 접속 링크가 복사되었습니다! 방을 만든 뒤 초대코드를 공유해 보세요.'
      : `⚠️ 자동 복사가 막혀 있어요. 직접 복사해 주세요: ${baseUrl}`);
    return;
  }
  const inviteUrl = `${baseUrl}?code=${targetCode}`;
  const shareText = `[키위루틴 초대]
우리 그룹 루틴방에 함께해요!
링크: ${inviteUrl}
초대코드: ${targetCode}`;
  const ok = await copyTextToClipboard(shareText);
  showToast(ok
    ? `🔗 초대 링크와 숫자 코드(${targetCode})가 복사되었습니다!`
    : `⚠️ 자동 복사가 막혀 있어요. 초대코드 ${targetCode}를 직접 알려 주세요.`);
}

function updateHeaderUI() {
  const groupNameEl = document.getElementById('header-group-name');
  const inviteCodeEl = document.getElementById('header-invite-code');
  if (isInLobbyHome) {
    if (groupNameEl) groupNameEl.textContent = '홈 · 내 루틴 라운지';
    if (inviteCodeEl) inviteCodeEl.textContent = `참여 중인 방 ${savedRooms.length}개`;
  } else {
    if (groupNameEl) groupNameEl.textContent = currentGroup.name;
    if (inviteCodeEl) inviteCodeEl.textContent = `초대코드: ${currentGroup.code}`;
    const rBox = document.getElementById('header-room-avatar-box');
    if (rBox) rBox.innerHTML = renderRoomAvatarInnerHtml(currentGroup.avatar);
  }
  const nickEl = document.getElementById('header-nickname-text');
  if (nickEl) {
    nickEl.textContent = currentMember.nickname || '게스트';
    nickEl.title = currentMember.nickname || '게스트';
  }
  const friendCntEl = document.getElementById('header-friend-count');
  if (friendCntEl) friendCntEl.textContent = String(friendsList.length);
  const avatarBox = document.getElementById('header-avatar-box');
  if (avatarBox) {
    const safePhoto = sanitizeImageSrc(currentMember.photoUrl);
    if (safePhoto) {
      avatarBox.innerHTML = `<img src="${escapeHtml(safePhoto)}" class="w-full h-full object-cover" alt="내 프로필" />`;
    } else {
      avatarBox.textContent = currentMember.avatar || '🙋🏻‍♂️';
    }
  }
}

// ================= 3. 소그룹 방 관리 모달 (기본·멤버 / 모드·기간 / 방장 위임) =================
// routine.js 구버전 let 변수(tempManageRoomAvatar 등)와 충돌 방지를 위해 전용 변수명 사용
let manageRoomTabState = 'info';
let manageRoomDraftMode = 'PERSONAL_SHARE';
let manageRoomDraftFixed = [];
let manageRoomDraftDirty = false;   // 방장이 모드·고정 루틴 초안을 편집 중인지 (실시간 갱신으로 덮어쓰기 방지)
let manageRoomCouponDirty = false;  // 쿠폰 한도 저장 진행 중 (5초 폴링 렌더가 선택값을 되돌리지 않도록)
let manageRoomTempAvatar = '🥝';
let manageRoomTempPhotoFile = null;
let manageRoomTempObjectUrl = '';
let pendingHostTransferNick = null;

function openRoomManageModal(initialTab = 'info', keepDraft = false) {
  if (isInLobbyHome) return;
  if (!keepDraft) {
    manageRoomTempAvatar = currentGroup.avatar || '🥝';
    manageRoomTempPhotoFile = null;
    revokeObjectUrlSafe(manageRoomTempObjectUrl);
    manageRoomTempObjectUrl = '';
    const photoInput = document.getElementById('manage-room-photo-input');
    if (photoInput) photoInput.value = '';

    manageRoomDraftMode = currentGroup.routineMode || 'PERSONAL_SHARE';
    manageRoomDraftFixed = Array.isArray(currentGroup.fixedRoutines)
      ? JSON.parse(JSON.stringify(currentGroup.fixedRoutines))
      : [];
    manageRoomDraftDirty = false;
    manageRoomCouponDirty = false;

    const labelEl = document.getElementById('manage-fixed-label-input');
    const startEl = document.getElementById('manage-fixed-start-input');
    const endEl = document.getElementById('manage-fixed-end-input');
    const autoRetEl = document.getElementById('manage-fixed-autoreturn-checkbox');
    const p = currentGroup.fixedPeriod || {};
    if (labelEl) labelEl.value = p.label || '';
    if (startEl) startEl.value = p.startDate || '';
    if (endEl) endEl.value = p.endDate || '';
    if (autoRetEl) autoRetEl.checked = p.autoReturn !== false;
  }

  renderRoomManageModalContent();
  switchRoomManageTab(initialTab === 'mode' ? 'mode' : 'info');
  document.getElementById('room-manage-modal')?.classList.remove('hidden');
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function closeRoomManageModal() {
  document.getElementById('room-manage-modal')?.classList.add('hidden');
}

function markManageRoomDraftDirty() {
  manageRoomDraftDirty = true;
}

function switchRoomManageTab(tab = 'info') {
  manageRoomTabState = tab === 'mode' ? 'mode' : 'info';
  const infoBtn = document.getElementById('room-manage-tab-info-btn');
  const modeBtn = document.getElementById('room-manage-tab-mode-btn');
  const infoPanel = document.getElementById('room-manage-panel-info');
  const modePanel = document.getElementById('room-manage-panel-mode');
  const isInfo = manageRoomTabState === 'info';

  if (infoBtn) {
    infoBtn.className = isInfo
      ? 'py-1.5 text-[11.5px] font-extrabold rounded-lg bg-[#142F10] text-white transition'
      : 'py-1.5 text-[11.5px] font-bold rounded-lg text-[#142F10] hover:bg-white/60 transition';
    infoBtn.setAttribute('aria-selected', String(isInfo));
  }
  if (modeBtn) {
    modeBtn.className = !isInfo
      ? 'py-1.5 text-[11.5px] font-extrabold rounded-lg bg-[#142F10] text-white transition'
      : 'py-1.5 text-[11.5px] font-bold rounded-lg text-[#142F10] hover:bg-white/60 transition';
    modeBtn.setAttribute('aria-selected', String(!isInfo));
  }
  infoPanel?.classList.toggle('hidden', !isInfo);
  modePanel?.classList.toggle('hidden', isInfo);
  if (!isInfo) renderManageModePanelState();
}

function renderRoomManageModalContent() {
  if (isInLobbyHome) return;
  const amIHost = isCurrentRoomHost();
  const maxCap = (typeof getMaxRoomCapacity === 'function')
    ? getMaxRoomCapacity(currentGroup)
    : (currentGroup.isPlus ? 6 : 3);

  const roleBadge = document.getElementById('room-manage-role-badge');
  if (roleBadge) roleBadge.textContent = amIHost ? '👑 방장 권한' : '👤 일반 멤버';

  const titleEl = document.getElementById('room-manage-title');
  if (titleEl) titleEl.textContent = currentGroup.name;

  const codeEl = document.getElementById('room-manage-code');
  if (codeEl) codeEl.textContent = `CODE: ${currentGroup.code}`;

  const nameInput = document.getElementById('manage-room-name-input');
  if (nameInput && document.activeElement !== nameInput) nameInput.value = currentGroup.name;

  const avatarPreview = document.getElementById('manage-room-avatar-preview');
  if (avatarPreview) {
    avatarPreview.innerHTML = manageRoomTempObjectUrl
      ? `<img src="${escapeHtml(manageRoomTempObjectUrl)}" class="w-full h-full object-cover" />`
      : renderRoomAvatarInnerHtml(manageRoomTempAvatar || currentGroup.avatar);
  }

  document.getElementById('manage-room-edit-controls')?.classList.toggle('hidden', !amIHost);
  document.getElementById('manage-room-name-edit-row')?.classList.toggle('hidden', !amIHost);
  document.getElementById('manage-room-camera-badge')?.classList.toggle('hidden', !amIHost);

  // PLUS 방 정원 확장 상태 UI (정원 확장은 방장 권한)
  const plusStatusEl = document.getElementById('room-manage-plus-status-text');
  const plusBtnEl = document.getElementById('room-manage-plus-apply-btn');
  if (plusStatusEl && plusBtnEl) {
    if (currentGroup.isPlus) {
      plusStatusEl.textContent = `현재 PLUS 방 적용 중 (최대 ${maxCap}명 입장 가능)`;
      plusBtnEl.textContent = '✅ 6명 적용됨';
      plusBtnEl.disabled = true;
      plusBtnEl.className = 'bg-[#DCEFC4] border border-[#B5D294] text-[#285A17] px-2.5 py-1.5 rounded-xl text-[10.5px] font-extrabold shrink-0 cursor-default';
    } else if (!amIHost) {
      plusStatusEl.textContent = '현재 기본 정원 3명 · 방장이 PLUS를 적용하면 최대 6명까지 늘어납니다.';
      plusBtnEl.textContent = '방장 전용';
      plusBtnEl.disabled = true;
      plusBtnEl.className = 'bg-white border border-[#C8E2AA] text-[#4E6445] px-2.5 py-1.5 rounded-xl text-[10.5px] font-extrabold shrink-0 cursor-not-allowed';
    } else if (isPlusMember) {
      plusStatusEl.textContent = '내 PLUS 멤버십을 이 방에 적용하면 최대 6명으로 확장됩니다.';
      plusBtnEl.textContent = '6명 확장 적용';
      plusBtnEl.disabled = false;
      plusBtnEl.className = 'accent-btn px-2.5 py-1.5 rounded-xl text-[10.5px] font-extrabold shrink-0';
    } else {
      plusStatusEl.textContent = '현재 기본 정원 3명 · PLUS 구독 시 최대 6명 확장';
      plusBtnEl.textContent = 'PLUS 업그레이드';
      plusBtnEl.disabled = false;
      plusBtnEl.className = 'accent-btn px-2.5 py-1.5 rounded-xl text-[10.5px] font-extrabold shrink-0';
    }
  }

  // 주간 쿠폰 한도 UI (저장 중에는 폴링 렌더가 선택값을 되돌리지 않음)
  const couponSel = document.getElementById('manage-room-weekly-coupon-select');
  const couponHint = document.getElementById('manage-room-coupon-hint');
  const curLimit = sanitizeWeeklyCouponLimit(currentGroup.weeklyCouponLimit, 2);
  const curUsed = getWeeklyCouponUsedCount();
  const curRemain = Math.max(0, curLimit - curUsed);
  if (couponSel) {
    if (!manageRoomCouponDirty && document.activeElement !== couponSel) couponSel.value = String(curLimit);
    couponSel.disabled = !amIHost;
  }
  if (couponHint) {
    couponHint.textContent = `이번 주 잔여 ${curRemain}장 (설정 주 ${curLimit}장 · 사용 ${curUsed}회)`;
  }

  // 멤버 목록 + 방장 위임 / 내보내기 버튼
  const countEl = document.getElementById('room-manage-member-count');
  if (countEl) countEl.textContent = `${membersList.length}/${maxCap}`;

  const listEl = document.getElementById('room-manage-members-list');
  if (listEl) {
    listEl.innerHTML = membersList.map(m => {
      const isMe = m.id === currentMember.id || m.nickname === currentMember.nickname;
      const isHostMember = (currentGroup.hostNickname || '').trim() === (m.nickname || '').trim();
      const safeIdArg = escapeInlineArg(m.id || '');
      const safeNickArg = escapeInlineArg(m.nickname || '');
      const safeNickText = escapeHtml(m.nickname || '');
      return `
        <div class="flex items-center justify-between gap-2 bg-[#F6FAF0] px-3 py-2 rounded-xl border border-black/[0.06]">
          <div class="flex items-center gap-2 min-w-0">
            ${renderAvatarBadgeHtml(m.avatar, 'w-7 h-7 text-xs')}
            <span class="text-xs font-extrabold text-[#142F10] truncate">${safeNickText}${isMe ? ' (나)' : ''}</span>
            ${isHostMember ? '<span class="text-[9.5px] font-extrabold bg-[#142F10] text-[#BEF264] px-1.5 py-0.5 rounded shrink-0">👑 방장</span>' : ''}
          </div>
          ${(amIHost && !isMe) ? `
            <div class="flex items-center gap-1 shrink-0">
              <button type="button" onclick="openTransferHostConfirmModal('${safeNickArg}')" class="text-[10.5px] font-extrabold text-[#142F10] bg-[#EBF6DC] border border-[#C8E2AA] px-2 py-1 rounded-lg">위임</button>
              <button type="button" onclick="closeRoomManageModal(); kickMemberFromRoom('${safeIdArg}', '${safeNickArg}')" class="text-[10.5px] font-extrabold text-rose-600 bg-rose-50 px-2 py-1 rounded-lg">내보내기</button>
            </div>
          ` : ''}
        </div>
      `;
    }).join('');
  }

  // 👑 방장 위임 전용 영역 (방장에게만 표시)
  const transferBox = document.getElementById('room-manage-transfer-box');
  const transferSel = document.getElementById('room-manage-transfer-select');
  if (transferBox && transferSel) {
    const candidates = membersList
      .map(m => (m.nickname || '').trim())
      .filter(n => n && n !== (currentMember.nickname || '').trim());
    transferBox.classList.toggle('hidden', !amIHost);
    if (amIHost && document.activeElement !== transferSel) {
      const prevVal = transferSel.value;
      transferSel.innerHTML = candidates.length === 0
        ? '<option value="">위임할 멤버가 없어요</option>'
        : '<option value="">멤버 선택</option>' + candidates.map(n => `<option value="${escapeHtml(n)}">${escapeHtml(n)}</option>`).join('');
      if (candidates.includes(prevVal)) transferSel.value = prevVal;
      transferSel.disabled = candidates.length === 0;
    }
  }

  // 재입장 차단 목록
  const kickedBox = document.getElementById('room-manage-kicked-box');
  const kickedListEl = document.getElementById('room-manage-kicked-list');
  const kicked = Array.isArray(currentGroup.kickedUsers) ? currentGroup.kickedUsers : [];
  if (kickedBox && kickedListEl) {
    kickedBox.classList.toggle('hidden', kicked.length === 0);
    kickedListEl.innerHTML = kicked.map(nick => {
      const safeNickText = escapeHtml(nick);
      const safeNickArg = escapeInlineArg(nick);
      return `
        <span class="inline-flex items-center gap-1 bg-rose-50 border border-rose-200 text-rose-700 text-[10.5px] font-bold px-2 py-1 rounded-lg">
          ${safeNickText}
          ${amIHost ? `<button type="button" onclick="unblockKickedMember('${safeNickArg}')" class="font-extrabold hover:text-rose-900" aria-label="차단 해제">✕</button>` : ''}
        </span>
      `;
    }).join('');
  }

  renderManageModePanelState();
}

function triggerManageRoomPhoto() {
  if (!isCurrentRoomHost()) return;
  document.getElementById('manage-room-photo-input')?.click();
}

function selectManageRoomEmoji(emoji) {
  if (!isCurrentRoomHost()) return;
  manageRoomTempAvatar = emoji;
  manageRoomTempPhotoFile = null;
  revokeObjectUrlSafe(manageRoomTempObjectUrl);
  manageRoomTempObjectUrl = '';
  const preview = document.getElementById('manage-room-avatar-preview');
  if (preview) preview.textContent = emoji;
}

function handleManageRoomPhotoSelect(event) {
  const file = event.target.files[0];
  if (!file) return;
  const err = validateImageFile(file);
  if (err) {
    showToast(`⚠️ ${err}`);
    event.target.value = '';
    return;
  }
  revokeObjectUrlSafe(manageRoomTempObjectUrl);
  manageRoomTempPhotoFile = file;
  manageRoomTempObjectUrl = URL.createObjectURL(file);
  const preview = document.getElementById('manage-room-avatar-preview');
  if (preview) preview.innerHTML = `<img src="${escapeHtml(manageRoomTempObjectUrl)}" class="w-full h-full object-cover" />`;
}

// 방 이름·대표 이미지 저장: 컬럼별로 따로 반영해 한쪽 실패가 다른 쪽을 날리지 않도록 처리
async function saveRoomProfileChanges() {
  if (!isCurrentRoomHost()) {
    showToast('🔒 방장만 그룹 정보를 수정할 수 있습니다.');
    return;
  }
  const nameInput = document.getElementById('manage-room-name-input');
  const newName = nameInput ? nameInput.value.trim() : '';
  if (!newName) {
    showToast('그룹 이름을 입력해 주세요!');
    return;
  }
  const btn = document.getElementById('save-room-profile-btn');
  if (btn) btn.disabled = true;
  try {
    let finalAvatar = manageRoomTempAvatar || currentGroup.avatar || '🥝';
    let photoFailed = false;
    if (manageRoomTempPhotoFile) {
      const uploaded = await uploadOrCompressRoomPhoto(manageRoomTempPhotoFile);
      if (uploaded) finalAvatar = uploaded;
      else { photoFailed = true; finalAvatar = currentGroup.avatar || '🥝'; }
    }

    const failed = [];
    if (sb && currentGroup.id) {
      const [nameRes, avatarRes] = await Promise.all([
        sb.from('groups').update({ name: newName }).eq('id', currentGroup.id),
        sb.from('groups').update({ avatar_url: finalAvatar }).eq('id', currentGroup.id)
      ]);
      if (nameRes.error) failed.push('방 이름');
      if (avatarRes.error) failed.push('대표 이미지');
    }

    if (!failed.includes('방 이름')) {
      currentGroup.name = newName;
      safeSetLocalStorage('y40_group_name', newName);
    }
    if (!failed.includes('대표 이미지')) {
      currentGroup.avatar = finalAvatar;
      safeSetLocalStorage('y40_group_avatar', finalAvatar);
      saveRoomAvatarToMap(currentGroup.code, finalAvatar);
    }

    upsertSavedRoom({
      code: currentGroup.code,
      name: currentGroup.name,
      avatar: currentGroup.avatar,
      id: currentGroup.id,
      isPlus: currentGroup.isPlus,
      routineMode: currentGroup.routineMode,
      hostNickname: currentGroup.hostNickname,
      fixedRoutines: currentGroup.fixedRoutines,
      fixedPeriod: currentGroup.fixedPeriod || null,
      weeklyCouponLimit: currentGroup.weeklyCouponLimit
    });

    manageRoomTempAvatar = currentGroup.avatar;
    manageRoomTempPhotoFile = null;
    revokeObjectUrlSafe(manageRoomTempObjectUrl);
    manageRoomTempObjectUrl = '';
    updateHeaderUI();
    renderRoomManageModalContent();
    if (typeof renderTodayRoutines === 'function') renderTodayRoutines();
    if (failed.length > 0) {
      showToast(`⚠️ ${failed.join('·')} 저장에 실패했습니다. 나머지 항목은 저장되었습니다.`);
    } else if (photoFailed) {
      showToast('⚠️ 사진 처리에 실패해 이름만 저장했습니다.');
    } else {
      showToast('✅ 소그룹 방 정보가 저장되었습니다!');
    }
  } finally {
    if (btn) btn.disabled = false;
  }
}

// 쿠폰 한도는 선택 즉시 저장 (탭 전환·폴링 렌더로 선택값이 사라지는 문제 방지)
async function onManageRoomCouponChange(rawValue) {
  if (!isCurrentRoomHost()) {
    showToast('🔒 방장만 쿠폰 한도를 바꿀 수 있습니다.');
    renderRoomManageModalContent();
    return;
  }
  const nextLimit = sanitizeWeeklyCouponLimit(rawValue, currentGroup.weeklyCouponLimit);
  const prevLimit = currentGroup.weeklyCouponLimit;
  manageRoomCouponDirty = true;
  currentGroup.weeklyCouponLimit = nextLimit;
  let ok = true;
  if (sb && currentGroup.id) {
    const { error } = await sb.from('groups').update({ weekly_coupon_limit: nextLimit }).eq('id', currentGroup.id);
    if (error) ok = false;
  }
  if (!ok) {
    currentGroup.weeklyCouponLimit = prevLimit;
    showToast('⚠️ 쿠폰 한도 저장에 실패했습니다. 다시 시도해 주세요.');
  } else {
    safeSetLocalStorage('y40_group_weekly_coupon_limit', String(nextLimit));
    upsertSavedRoom({ code: currentGroup.code, weeklyCouponLimit: nextLimit });
    refreshRestCouponsState(false);
    showToast(`🎫 이 방의 주간 쿠폰 한도를 ${nextLimit}장으로 저장했습니다.`);
  }
  manageRoomCouponDirty = false;
  renderRoomManageModalContent();
}

async function unblockKickedMember(nickname) {
  if (!isCurrentRoomHost()) return;
  const prev = [...(currentGroup.kickedUsers || [])];
  const updated = prev.filter(n => n !== nickname);
  if (sb && currentGroup.id) {
    const { error } = await sb.from('groups').update({ kicked_users: updated }).eq('id', currentGroup.id);
    if (error) {
      showToast('⚠️ 차단 해제에 실패했습니다. 다시 시도해 주세요.');
      return;
    }
  }
  currentGroup.kickedUsers = updated;
  safeSetLocalStorage('y40_group_kicked_users', JSON.stringify(updated));
  renderRoomManageModalContent();
  showToast(`✅ '${nickname}'님의 재입장 차단이 해제되었습니다.`);
}

function selectManageRoomMode(mode) {
  if (!isCurrentRoomHost()) {
    showToast('🔒 방장만 루틴 운영 방식을 변경할 수 있습니다.');
    return;
  }
  const prevMode = manageRoomDraftMode;
  manageRoomDraftMode = mode === 'FIXED_GROUP' ? 'FIXED_GROUP' : 'PERSONAL_SHARE';
  markManageRoomDraftDirty();
  // 개인 → 고정으로 바꿀 때 기간이 비어 있으면 '오늘부터 7일'을 기본값으로 채워 '이번 기간만 고정'을 바로 저장할 수 있게 함
  if (prevMode !== 'FIXED_GROUP' && manageRoomDraftMode === 'FIXED_GROUP') {
    const startEl = document.getElementById('manage-fixed-start-input');
    const endEl = document.getElementById('manage-fixed-end-input');
    const labelEl = document.getElementById('manage-fixed-label-input');
    if (startEl && endEl && !startEl.value && !endEl.value) {
      applyManageFixedRange(0, 7);
      if (labelEl && !labelEl.value) labelEl.value = '집중 기간';
    }
    if (manageRoomDraftFixed.length === 0) {
      showToast('💡 아래 \'내 루틴 채우기\'로 내 루틴을 공통 루틴으로 바로 불러올 수 있어요.');
    }
  }
  renderManageModePanelState();
}

// startOffset일 뒤부터 days일 동안으로 기간 입력칸을 채움
function applyManageFixedRange(startOffset, days) {
  const startEl = document.getElementById('manage-fixed-start-input');
  const endEl = document.getElementById('manage-fixed-end-input');
  if (!startEl || !endEl) return;
  const fmt = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const start = new Date(`${getTodayStr()}T00:00:00`);
  start.setDate(start.getDate() + startOffset);
  const end = new Date(start);
  end.setDate(end.getDate() + (days - 1));
  startEl.value = fmt(start);
  endEl.value = fmt(end);
}

function setManageFixedPreset(preset) {
  if (!isCurrentRoomHost()) return;
  markManageRoomDraftDirty();
  if (preset === 'tomorrow7') {
    applyManageFixedRange(1, 7);
    showToast('📅 내일부터 7일 동안 고정 루틴으로 예약합니다. 그 전까지는 각자 개인 루틴으로 진행돼요.');
  } else if (preset === 'nextweek') {
    const day = new Date().getDay();
    const toMonday = ((8 - day) % 7) || 7;
    applyManageFixedRange(toMonday, 7);
    showToast('📅 다음 주 월~일 동안 고정 루틴으로 예약합니다.');
  }
  renderManageModePanelState();
}

function renderManageModePanelState() {
  const amIHost = isCurrentRoomHost();
  const isFixed = manageRoomDraftMode === 'FIXED_GROUP';
  const personalBtn = document.getElementById('manage-mode-personal-btn');
  const fixedBtn = document.getElementById('manage-mode-fixed-btn');
  const helperDesc = document.getElementById('manage-mode-helper-desc');
  const periodSec = document.getElementById('manage-fixed-period-section');
  const saveBtn = document.getElementById('save-room-mode-btn');

  if (personalBtn) {
    personalBtn.className = !isFixed
      ? 'py-2 rounded-xl border-2 border-[#142F10] bg-[#142F10] text-white text-[11px] font-extrabold transition'
      : 'py-2 rounded-xl border border-[#B5D294] bg-white text-[#142F10] text-[11px] font-extrabold transition';
    personalBtn.disabled = !amIHost;
    personalBtn.setAttribute('aria-pressed', String(!isFixed));
  }
  if (fixedBtn) {
    fixedBtn.className = isFixed
      ? 'py-2 rounded-xl border-2 border-[#142F10] bg-[#142F10] text-white text-[11px] font-extrabold transition'
      : 'py-2 rounded-xl border border-[#B5D294] bg-white text-[#142F10] text-[11px] font-extrabold transition';
    fixedBtn.disabled = !amIHost;
    fixedBtn.setAttribute('aria-pressed', String(isFixed));
  }
  if (helperDesc) {
    helperDesc.textContent = isFixed
      ? '정한 기간 동안만 방장 공통 루틴으로 진행하고, 종료일이 지나면 각자 개인 루틴으로 자동 복귀합니다. 시작일을 미래로 정하면 그날까지는 개인 루틴으로 진행돼요.'
      : '각자의 개인 루틴을 자유롭게 실천하고 달성률을 공유합니다. 시험 기간처럼 잠깐 함께 집중하고 싶을 때 \'기간 한정 고정\'으로 바꾸세요.';
  }
  periodSec?.classList.toggle('hidden', !isFixed);
  if (saveBtn) {
    saveBtn.disabled = !amIHost;
    saveBtn.textContent = amIHost
      ? (manageRoomDraftDirty ? '모드 · 기간 설정 저장 (변경사항 있음)' : '모드 · 기간 설정 저장')
      : '방장만 설정 변경 가능';
  }
  renderManageFixedRoutinesDraftList();
}

function renderManageFixedRoutinesDraftList() {
  const listEl = document.getElementById('manage-fixed-routines-list');
  if (!listEl) return;
  const amIHost = isCurrentRoomHost();
  if (!Array.isArray(manageRoomDraftFixed) || manageRoomDraftFixed.length === 0) {
    listEl.innerHTML = `<p class="text-[11px] text-[#4E6445] text-center py-2.5 bg-white rounded-xl border border-dashed border-[#B5D294]">등록된 고정 루틴이 없습니다. 아래 버튼으로 추가해 주세요.</p>`;
    return;
  }
  listEl.innerHTML = manageRoomDraftFixed.map((r, idx) => `
    <div class="flex items-center justify-between gap-2 bg-white px-2.5 py-2 rounded-xl border border-[#C8E2AA]">
      <div class="min-w-0">
        <p class="text-[12px] font-extrabold text-[#142F10] leading-snug break-keep line-clamp-2">${escapeHtml(r.title || '루틴')}</p>
        <p class="text-[10px] text-[#4E6445] tabular-nums">${escapeHtml(r.time || '09:00')} · ${typeof formatRoutineDaysBadge === 'function' ? escapeHtml(formatRoutineDaysBadge(r.days)) : '매일'}</p>
      </div>
      ${amIHost ? `<button type="button" onclick="removeManageFixedDraftItem(${idx})" class="text-[10.5px] font-bold text-rose-600 px-1.5 py-0.5 rounded hover:bg-rose-50 shrink-0">삭제</button>` : ''}
    </div>
  `).join('');
}

function removeManageFixedDraftItem(index) {
  if (!isCurrentRoomHost()) return;
  manageRoomDraftFixed.splice(index, 1);
  markManageRoomDraftDirty();
  renderManageModePanelState();
}

function setManageFixedQuickDays(days) {
  if (!isCurrentRoomHost()) return;
  const startEl = document.getElementById('manage-fixed-start-input');
  const endEl = document.getElementById('manage-fixed-end-input');
  if (!startEl || !endEl) return;
  markManageRoomDraftDirty();
  if (!days || days <= 0) {
    startEl.value = '';
    endEl.value = '';
    showToast('📅 상시 고정(기간 없음)으로 설정했습니다.');
    renderManageModePanelState();
    return;
  }
  const todayStr = getTodayStr();
  const base = new Date(`${todayStr}T00:00:00`);
  base.setDate(base.getDate() + (days - 1));
  const y = base.getFullYear();
  const m = String(base.getMonth() + 1).padStart(2, '0');
  const d = String(base.getDate()).padStart(2, '0');
  startEl.value = todayStr;
  endEl.value = `${y}-${m}-${d}`;
  renderManageModePanelState();
}

function fillManageFixedFromMyRoutines() {
  if (!isCurrentRoomHost()) return;
  if (typeof routines === 'undefined' || !Array.isArray(routines) || routines.length === 0) {
    showToast('먼저 내 개인 루틴을 추가한 뒤 불러와 주세요.');
    return;
  }
  manageRoomDraftFixed = routines.map((r, idx) => ({
    id: `fixed_${Date.now()}_${idx}`,
    title: r.title,
    time: r.time || '09:00',
    days: Array.isArray(r.days) && r.days.length > 0 ? [...r.days] : [...ALL_WEEKDAYS],
    type: r.type || 'check',
    streak: 1
  }));
  markManageRoomDraftDirty();
  renderManageModePanelState();
  showToast(`📋 내 루틴 ${manageRoomDraftFixed.length}개를 고정 목록으로 불러왔습니다. 저장 버튼을 눌러 확정해 주세요.`);
}

// 새 고정 루틴은 '초안'에 추가 → 저장 전까지 방 모드·서버에 반영하지 않음 (초안·기간 입력 유실 방지)
function openAddFixedRoutineFromManage() {
  if (!isCurrentRoomHost()) return;
  closeRoomManageModal();
  if (typeof openRoutineFormModal === 'function') {
    openRoutineFormModal(null, { target: 'manageDraft' });
  }
}

function addRoutineToManageDraft(routineObj) {
  manageRoomDraftFixed.push(routineObj);
  manageRoomDraftFixed = sortRoutinesByTime(manageRoomDraftFixed);
  if (manageRoomDraftMode !== 'FIXED_GROUP') manageRoomDraftMode = 'FIXED_GROUP';
  markManageRoomDraftDirty();
  openRoomManageModal('mode', true);
}

async function saveRoomModeAndPeriodSettings() {
  if (!isCurrentRoomHost()) {
    showToast('🔒 방장만 모드·기간 설정을 저장할 수 있습니다.');
    return;
  }
  const newMode = manageRoomDraftMode === 'FIXED_GROUP' ? 'FIXED_GROUP' : 'PERSONAL_SHARE';
  let newPeriod = null;

  if (newMode === 'FIXED_GROUP') {
    const label = (document.getElementById('manage-fixed-label-input')?.value || '').trim();
    const startDate = (document.getElementById('manage-fixed-start-input')?.value || '').trim();
    const endDate = (document.getElementById('manage-fixed-end-input')?.value || '').trim();
    const autoReturn = document.getElementById('manage-fixed-autoreturn-checkbox')?.checked !== false;

    if (startDate && endDate && endDate < startDate) {
      showToast('⚠️ 종료일은 시작일 이후여야 합니다.');
      return;
    }
    if (endDate && endDate < getTodayStr()) {
      showToast('⚠️ 종료일이 이미 지났습니다. 오늘 이후 날짜로 설정해 주세요.');
      return;
    }
    if (label || startDate || endDate) {
      newPeriod = { label, startDate, endDate, autoReturn };
    }
  }

  if (newMode === 'FIXED_GROUP' && manageRoomDraftFixed.length === 0) {
    showToast('⚠️ 공통 고정 루틴을 1개 이상 추가해 주세요. (\'내 루틴 채우기\' 또는 \'+ 새 고정 루틴 추가\')');
    return;
  }
  const nextFixed = newMode === 'FIXED_GROUP' ? sortRoutinesByTime(manageRoomDraftFixed) : currentGroup.fixedRoutines;
  const serializedFixed = serializeFixedRoutinesWithMeta(nextFixed || [], newMode === 'FIXED_GROUP' ? newPeriod : null);

  if (sb && currentGroup.id) {
    const { error } = await sb.from('groups').update({
      routine_mode: newMode,
      fixed_routines: serializedFixed
    }).eq('id', currentGroup.id);
    if (error) {
      console.warn('모드·기간 저장 오류:', error.message);
      showToast('⚠️ 서버 저장에 실패했습니다. 편집 내용은 유지되니 다시 저장해 주세요.');
      return;
    }
  }

  currentGroup.routineMode = newMode;
  currentGroup.fixedRoutines = nextFixed || [];
  currentGroup.fixedPeriod = newMode === 'FIXED_GROUP' ? newPeriod : null;
  manageRoomDraftDirty = false;

  persistFixedGroupState();
  upsertSavedRoom({
    code: currentGroup.code,
    name: currentGroup.name,
    id: currentGroup.id,
    isPlus: currentGroup.isPlus,
    routineMode: currentGroup.routineMode,
    hostNickname: currentGroup.hostNickname,
    fixedRoutines: currentGroup.fixedRoutines,
    fixedPeriod: currentGroup.fixedPeriod
  });

  closeRoomManageModal();
  applyLobbyOrRoomView();
  renderTodayRoutines();
  if (typeof renderGroupMembers === 'function') renderGroupMembers();
  if (newMode === 'FIXED_GROUP' && isFixedRoutineScheduled(currentGroup)) {
    const startShort = (newPeriod?.startDate || '').slice(5).replace('-', '.');
    showToast(`⏳ ${startShort}부터 고정 루틴이 시작되도록 예약했습니다. 그 전까지는 각자 개인 루틴으로 진행돼요.`);
  } else {
    showToast(newMode === 'FIXED_GROUP'
      ? (currentGroup.fixedRoutines.length > 0
        ? '🔒 지금부터 방장 공통 루틴으로 진행합니다!'
        : '🔒 고정 모드로 전환되었습니다. 공통 고정 루틴을 추가해 주세요!')
      : '👤 개인 루틴 자유 공유 모드로 전환되었습니다!');
  }
}

function openTransferHostFromSelect() {
  const sel = document.getElementById('room-manage-transfer-select');
  const nick = sel ? sel.value : '';
  if (!nick) {
    showToast('위임할 멤버를 먼저 선택해 주세요.');
    return;
  }
  openTransferHostConfirmModal(nick);
}

function openTransferHostConfirmModal(targetNickname) {
  if (!isCurrentRoomHost()) return;
  pendingHostTransferNick = targetNickname;
  const descEl = document.getElementById('transfer-host-confirm-desc');
  if (descEl) {
    descEl.innerHTML = `<b>${escapeHtml(targetNickname)}</b>님에게 방장 권한을 넘길까요?<br/>위임 후에는 일반 멤버 권한으로 전환됩니다.`;
  }
  document.getElementById('transfer-host-confirm-modal')?.classList.remove('hidden');
}

function closeTransferHostConfirmModal() {
  pendingHostTransferNick = null;
  document.getElementById('transfer-host-confirm-modal')?.classList.add('hidden');
}

// 방장 위임: 대상이 아직 방에 있는지(재직) + 내가 여전히 방장인지 서버 기준으로 확인한 뒤에만 반영
async function confirmTransferRoomHost() {
  if (!isCurrentRoomHost() || !pendingHostTransferNick) return;
  const targetNick = pendingHostTransferNick;
  const myNick = (currentMember.nickname || '').trim();
  const confirmBtn = document.getElementById('transfer-host-confirm-btn');
  if (confirmBtn) confirmBtn.disabled = true;
  try {
    if (sb && currentGroup.id) {
      const { data: targetRow, error: memberErr } = await sb
        .from('group_members')
        .select('id')
        .eq('group_id', currentGroup.id)
        .eq('nickname', targetNick)
        .limit(1)
        .maybeSingle();
      if (memberErr) {
        showToast('⚠️ 멤버 정보를 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.');
        return;
      }
      if (!targetRow) {
        closeTransferHostConfirmModal();
        showToast(`🚪 '${targetNick}'님은 이미 방을 나갔습니다. 다른 멤버를 선택해 주세요.`);
        fetchGroupMembers();
        return;
      }
      if (Array.isArray(currentGroup.kickedUsers) && currentGroup.kickedUsers.includes(targetNick)) {
        closeTransferHostConfirmModal();
        showToast('🚫 내보내기 처리된 멤버에게는 위임할 수 없습니다.');
        return;
      }
      const { data: updatedRows, error: updErr } = await sb
        .from('groups')
        .update({ host_nickname: targetNick })
        .eq('id', currentGroup.id)
        .eq('host_nickname', myNick)
        .select('id');
      if (updErr) {
        showToast('⚠️ 방장 위임에 실패했습니다. 다시 시도해 주세요.');
        return;
      }
      if (!Array.isArray(updatedRows) || updatedRows.length === 0) {
        closeTransferHostConfirmModal();
        showToast('ℹ️ 방장 정보가 이미 변경되어 위임할 수 없습니다. 화면을 새로 고칩니다.');
        await initRealtimeGroup();
        return;
      }
    } else if (!membersList.some(m => (m.nickname || '').trim() === targetNick)) {
      closeTransferHostConfirmModal();
      showToast(`🚪 '${targetNick}'님은 현재 방 멤버가 아닙니다.`);
      return;
    }

    closeTransferHostConfirmModal();
    currentGroup.hostNickname = targetNick;
    manageRoomDraftDirty = false;
    persistFixedGroupState();
    upsertSavedRoom({
      code: currentGroup.code,
      hostNickname: targetNick
    });

    applyLobbyOrRoomView();
    renderRoomManageModalContent();
    renderTodayRoutines();
    if (typeof renderGroupMembers === 'function') renderGroupMembers();
    showToast(`👑 방장 권한을 '${targetNick}'님에게 위임했습니다.`);
  } finally {
    if (confirmBtn) confirmBtn.disabled = false;
  }
}
