// ================= 0. 나만의 루틴 직접 추가 / 수정 / 삭제 (무료 5개 vs PLUS 무제한) =================
async function syncFixedRoutinesToSupabase() {
  persistFixedGroupState();
  const cleanFixed = (Array.isArray(currentGroup.fixedRoutines) ? currentGroup.fixedRoutines : []).filter(
    item => item && item._type !== 'period_meta' && item.id !== (typeof PERIOD_META_SENTINEL_ID !== 'undefined' ? PERIOD_META_SENTINEL_ID : '__kiwi_period_meta__')
  );
  const serializedFixed = (typeof serializeFixedRoutinesWithMeta === 'function')
    ? serializeFixedRoutinesWithMeta(cleanFixed, currentGroup.fixedPeriod || null)
    : cleanFixed;
  upsertSavedRoom({
    code: currentGroup.code,
    name: currentGroup.name,
    id: currentGroup.id,
    routineMode: currentGroup.routineMode,
    hostNickname: currentGroup.hostNickname,
    fixedRoutines: cleanFixed,
    fixedPeriod: currentGroup.fixedPeriod || null
  });
  if (sb && currentGroup.id) {
    const { error } = await sb.from('groups').update({
      fixed_routines: serializedFixed,
      routine_mode: currentGroup.routineMode,
      host_nickname: currentGroup.hostNickname
    }).eq('id', currentGroup.id);
    if (error) {
      showToast('⚠️ 고정 루틴 서버 동기화에 실패했습니다. 네트워크 확인 후 다시 저장해 주세요.');
      return false;
    }
  }
  return true;
}

// 제목 앞 이모지 분리: '📚 영어 공부' → { emoji: '📚', text: '영어 공부' } (수정 시 이모지 중복 누적 방지)
const ROUTINE_EMOJI_REGEX = /^((?:\p{Extended_Pictographic}|\p{Regional_Indicator})(?:\uFE0F|\u200D|\p{Emoji_Modifier}|\p{Extended_Pictographic}|\p{Regional_Indicator})*)\s*/u;

function splitRoutineTitleEmoji(title) {
  let text = String(title || '').trim();
  let emoji = '';
  // 과거 버그로 이모지가 여러 번 붙은 제목도 앞쪽 이모지를 모두 걷어내고 첫 번째 것만 사용
  let m = text.match(ROUTINE_EMOJI_REGEX);
  while (m && m[1]) {
    if (!emoji) emoji = m[1];
    text = text.slice(m[0].length).trim();
    m = text.match(ROUTINE_EMOJI_REGEX);
  }
  return { emoji, text };
}

function ensureEmojiOption(selectEl, emoji) {
  if (!selectEl || !emoji) return;
  const exists = Array.from(selectEl.options).some(o => o.value === emoji);
  if (!exists) {
    const opt = document.createElement('option');
    opt.value = emoji;
    opt.textContent = emoji;
    opt.dataset.dynamic = 'true';
    selectEl.appendChild(opt);
  }
}

let selectedRoutineDays = [...ALL_WEEKDAYS];

function renderRoutineDayButtons() {
  document.querySelectorAll('.routine-day-btn').forEach(btn => {
    const d = Number(btn.dataset.day);
    const active = selectedRoutineDays.includes(d);
    btn.className = active
      ? 'routine-day-btn py-1.5 rounded-lg text-[11px] font-extrabold bg-[#1E3E18] text-white transition'
      : 'routine-day-btn py-1.5 rounded-lg text-[11px] font-bold bg-[#F6FAF0] text-[#496240] border border-black/[0.08] transition';
  });
}

function toggleRoutineDayBtn(btn) {
  const d = Number(btn.dataset.day);
  if (selectedRoutineDays.includes(d)) {
    if (selectedRoutineDays.length <= 1) {
      showToast('최소 1개 이상의 요일을 선택해야 합니다.');
      return;
    }
    selectedRoutineDays = selectedRoutineDays.filter(x => x !== d);
  } else {
    selectedRoutineDays.push(d);
  }
  renderRoutineDayButtons();
}

function setRoutineDaysPreset(preset) {
  if (preset === 'weekday') selectedRoutineDays = [1, 2, 3, 4, 5];
  else if (preset === 'weekend') selectedRoutineDays = [6, 0];
  else selectedRoutineDays = [...ALL_WEEKDAYS];
  renderRoutineDayButtons();
}

let isTimeSelectsInitialized = false;
function init24HourTimeSelects() {
  if (isTimeSelectsInitialized) return;
  const sH = document.getElementById('routine-start-hour');
  const sM = document.getElementById('routine-start-min');
  const eH = document.getElementById('routine-end-hour');
  const eM = document.getElementById('routine-end-min');
  if (!sH || !sM || !eH || !eM) return;

  const hourOpts = Array.from({ length: 24 }, (_, i) => {
    const v = String(i).padStart(2, '0');
    return `<option value="${v}">${v}시</option>`;
  }).join('');
  const minOpts = Array.from({ length: 12 }, (_, i) => {
    const v = String(i * 5).padStart(2, '0');
    return `<option value="${v}">${v}분</option>`;
  }).join('');

  sH.innerHTML = hourOpts;
  sM.innerHTML = minOpts;
  eH.innerHTML = `<option value="">--</option>` + hourOpts;
  eM.innerHTML = `<option value="">--</option>` + minOpts;

  // 시작 시 변경 시 종료 시가 설정되어 있을 때 자연스럽게 보정
  sH.addEventListener('change', () => {
    if (eH.value !== '' && eM.value === '') eM.value = sM.value;
  });
  eH.addEventListener('change', () => {
    if (eH.value === '') eM.value = '';
    else if (eM.value === '') eM.value = '00';
  });
  eM.addEventListener('change', () => {
    if (eM.value === '') eH.value = '';
    else if (eH.value === '') eH.value = sH.value;
  });

  isTimeSelectsInitialized = true;
}

function ensureOptionValue(selectEl, val) {
  if (!selectEl || !val) return;
  const exists = Array.from(selectEl.options).some(o => o.value === val);
  if (!exists) {
    const opt = document.createElement('option');
    opt.value = val;
    opt.textContent = val;
    selectEl.appendChild(opt);
  }
  selectEl.value = val;
}

let routineFormTarget = 'default'; // 'default' | 'manageDraft' (방 관리 모달의 고정 루틴 초안)

function openRoutineFormModal(editId = null, opts = {}) {
  if (typeof closeAllRoutineMenus === 'function') closeAllRoutineMenus();
  init24HourTimeSelects();
  routineFormTarget = opts && opts.target === 'manageDraft' ? 'manageDraft' : 'default';
  const isDraftTarget = routineFormTarget === 'manageDraft';
  const isFixedMode = isDraftTarget || isViewingFixedGroupRoom();
  if (isFixedMode && !isCurrentRoomHost()) {
    showToast('🔒 그룹 고정 방에서는 방장만 루틴을 추가·수정할 수 있습니다.');
    return;
  }
  const rawSourceList = isDraftTarget
    ? manageRoomDraftFixed
    : (isFixedMode ? (currentGroup.fixedRoutines || []) : routines);
  const maxLimit = getMaxRoutinesLimit();
  if (!editId && rawSourceList.length >= maxLimit) {
    openPlusUpsellModal(
      '무료 플랜은 하루 최대 5개까지 등록할 수 있어요',
      '키위루틴 PLUS(월 1,900원)로 업그레이드하면 개수 제한 없이 무제한으로 루틴을 구성할 수 있습니다!'
    );
    return;
  }
  editingRoutineId = editId;
  const badge = document.getElementById('routine-form-badge');
  const titleInput = document.getElementById('routine-title-input');
  const emojiInput = document.getElementById('routine-emoji-input');
  const sH = document.getElementById('routine-start-hour');
  const sM = document.getElementById('routine-start-min');
  const eH = document.getElementById('routine-end-hour');
  const eM = document.getElementById('routine-end-min');

  if (editId) {
    const target = rawSourceList.find(r => String(r.id) === String(editId));
    if (!target) return;
    badge.textContent = isFixedMode ? '🔒 우리 방 고정 루틴 수정' : '✏️ 내 루틴 수정하기';
    const { emoji: titleEmoji, text: titleText } = splitRoutineTitleEmoji(target.title);
    if (titleEmoji) {
      // 선택지에 없는 이모지(마켓·추천 루틴 등)도 선택지에 추가해 그대로 표시
      ensureEmojiOption(emojiInput, titleEmoji);
      emojiInput.value = titleEmoji;
    } else {
      emojiInput.value = '📚';
    }
    titleInput.value = titleText || target.title;
    const parsed = parseRoutineTimeRange(target.time || '09:00');
    ensureOptionValue(sH, parsed.startHour);
    ensureOptionValue(sM, parsed.startMin);
    if (parsed.endHour && parsed.endMin) {
      ensureOptionValue(eH, parsed.endHour);
      ensureOptionValue(eM, parsed.endMin);
    } else {
      eH.value = '';
      eM.value = '';
    }
    selectedRoutineDays = Array.isArray(target.days) && target.days.length > 0 ? [...target.days] : [...ALL_WEEKDAYS];
  } else {
    badge.textContent = isDraftTarget
      ? '🔒 고정 루틴 초안에 추가'
      : (isFixedMode ? '🔒 우리 방 고정 루틴 추가' : '✨ 나만의 루틴 만들기');
    emojiInput.value = '📚';
    titleInput.value = '';
    sH.value = '09';
    sM.value = '00';
    eH.value = '10';
    eM.value = '00';
    selectedRoutineDays = [...ALL_WEEKDAYS];
  }
  renderRoutineDayButtons();
  document.getElementById('routine-form-modal').classList.remove('hidden');
  setTimeout(() => titleInput.focus(), 50);
}

function closeRoutineFormModal() {
  const wasDraftTarget = routineFormTarget === 'manageDraft';
  editingRoutineId = null;
  routineFormTarget = 'default';
  document.getElementById('routine-form-modal').classList.add('hidden');
  return wasDraftTarget;
}

function cancelRoutineFormModal() {
  // 방 관리 초안에서 열었던 경우 취소하면 방 관리(모드·기간) 화면으로 돌아감
  if (closeRoutineFormModal() && typeof openRoomManageModal === 'function') {
    openRoomManageModal('mode', true);
  }
}

async function saveCustomRoutine() {
  const emoji = document.getElementById('routine-emoji-input').value;
  const rawTitle = document.getElementById('routine-title-input').value.trim();
  const sH = document.getElementById('routine-start-hour').value || '09';
  const sM = document.getElementById('routine-start-min').value || '00';
  const eH = document.getElementById('routine-end-hour').value;
  const eM = document.getElementById('routine-end-min').value;
  const startStr = `${sH}:${sM}`;
  const time = (eH !== '' && eM !== '') ? `${startStr} ~ ${eH}:${eM}` : startStr;
  const days = [...selectedRoutineDays];
  if (!rawTitle) {
    showToast('루틴 이름을 입력해 주세요!');
    return;
  }
  if (eH !== '' && eM !== '' && `${eH}:${eM}` === startStr) {
    showToast('⚠️ 종료 시간이 시작 시간과 같습니다. 종료 시간을 다시 선택해 주세요.');
    return;
  }
  // 사용자가 제목에 이모지를 직접 넣어도 중복으로 붙지 않도록 정리
  const cleanTitleText = splitRoutineTitleEmoji(rawTitle).text || rawTitle;
  const fullTitle = `${emoji} ${cleanTitleText}`;
  if (routineFormTarget === 'manageDraft') {
    if (!isCurrentRoomHost()) return;
    closeRoutineFormModal();
    addRoutineToManageDraft({
      id: 'gr_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
      title: fullTitle,
      time,
      days,
      type: 'check',
      streak: 1
    });
    showToast(`📝 '${cleanTitleText}' 루틴을 초안에 추가했습니다. '모드 · 기간 설정 저장'을 눌러 확정해 주세요.`);
    return;
  }
  const isFixedMode = isViewingFixedGroupRoom();
  if (isFixedMode) {
    if (!isCurrentRoomHost()) return;
    if (editingRoutineId) {
      const idx = currentGroup.fixedRoutines.findIndex(r => String(r.id) === String(editingRoutineId));
      if (idx !== -1) {
        currentGroup.fixedRoutines[idx] = { ...currentGroup.fixedRoutines[idx], title: fullTitle, time, days, type: 'check' };
      }
      showToast('🔒 고정 루틴이 수정되어 시간순으로 정렬되었습니다.');
    } else {
      currentGroup.fixedRoutines.push({
        id: 'gr_' + Date.now(),
        title: fullTitle,
        time,
        days,
        type: 'check',
        streak: 1
      });
      showToast(`🔒 '${cleanTitleText}' (${time}) 루틴이 시간순으로 추가되었습니다!`);
    }
    currentGroup.fixedRoutines = sortRoutinesByTime(currentGroup.fixedRoutines);
    closeRoutineFormModal();
    await syncFixedRoutinesToSupabase();
    renderTodayRoutines();
    return;
  }
  if (editingRoutineId) {
    const idx = routines.findIndex(r => String(r.id) === String(editingRoutineId));
    if (idx !== -1) {
      routines[idx] = { ...routines[idx], title: fullTitle, time, days, type: 'check' };
    }
    showToast('✏️ 루틴이 수정되어 시간순으로 정렬되었습니다.');
  } else {
    routines.push({
      id: Date.now() + Math.floor(Math.random() * 1000),
      title: fullTitle,
      time,
      days,
      type: 'check',
      completed: false,
      restProtected: false,
      completedDate: null,
      streak: 0,
      lastDoneDate: null
    });
    showToast(`✅ '${cleanTitleText}' (${time} · ${formatRoutineDaysBadge(days)}) 시간순으로 추가되었습니다!`);
  }
  routines = sortRoutinesByTime(routines);
  safeSetLocalStorage('y40_routines', JSON.stringify(routines));
  if (typeof saveAccountToLocalRegistry === 'function') {
    saveAccountToLocalRegistry();
  }
  closeRoutineFormModal();
  renderTodayRoutines();
}

let pendingDeleteRoutineTarget = null;

function openDeleteRoutineConfirmModal(id, fallbackIndex = -1, event = null) {
  if (event) {
    event.preventDefault();
    event.stopPropagation();
  }
  if (typeof closeAllRoutineMenus === 'function') closeAllRoutineMenus();
  if (isViewingFixedGroupRoom() && !isCurrentRoomHost()) {
    showToast('🔒 방장만 고정 루틴을 삭제할 수 있습니다.');
    return;
  }
  const activeList = getActiveRoutinesList();
  const targetObj = activeList.find(r => String(r.id) === String(id)) || (fallbackIndex >= 0 ? activeList[fallbackIndex] : null);
  pendingDeleteRoutineTarget = { id, fallbackIndex };
  const nameEl = document.getElementById('delete-routine-target-name');
  if (nameEl) {
    nameEl.textContent = targetObj ? targetObj.title : '선택한 루틴';
  }
  const modal = document.getElementById('delete-routine-confirm-modal');
  if (modal) {
    modal.classList.remove('hidden');
  }
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function closeDeleteRoutineConfirmModal() {
  pendingDeleteRoutineTarget = null;
  const modal = document.getElementById('delete-routine-confirm-modal');
  if (modal) {
    modal.classList.add('hidden');
  }
}

async function confirmDeleteRoutineAction() {
  if (!pendingDeleteRoutineTarget) return;
  const { id, fallbackIndex } = pendingDeleteRoutineTarget;
  closeDeleteRoutineConfirmModal();
  await deleteCustomRoutine(id, fallbackIndex);
}

async function deleteCustomRoutine(id, fallbackIndex = -1) {
  if (isViewingFixedGroupRoom()) {
    if (!isCurrentRoomHost()) {
      showToast('🔒 방장만 고정 루틴을 삭제할 수 있습니다.');
      return;
    }
    // fallbackIndex는 '오늘 요일·시간순으로 정렬된 화면 목록'의 순번이라 원본 배열 순번과 다름
    // → 반드시 화면 목록에서 대상 객체의 id를 찾아 id 기준으로만 삭제 (다른 루틴 동반 삭제 버그 수정)
    const source = currentGroup.fixedRoutines || [];
    let targetId = String(id ?? '');
    if (!source.some(r => String(r.id) === targetId) && fallbackIndex >= 0) {
      const shown = getActiveRoutinesList()[fallbackIndex];
      targetId = shown ? String(shown.id) : '';
    }
    if (!targetId || !source.some(r => String(r.id) === targetId)) {
      showToast('⚠️ 삭제할 루틴을 찾지 못했습니다. 화면을 새로 고친 뒤 다시 시도해 주세요.');
      return;
    }
    const prevFixed = source;
    currentGroup.fixedRoutines = source.filter(r => String(r.id) !== targetId);
    const ok = await syncFixedRoutinesToSupabase();
    if (ok === false) {
      currentGroup.fixedRoutines = prevFixed;
      persistFixedGroupState();
      renderTodayRoutines();
      return;
    }
    renderTodayRoutines();
    showToast('🗑️ 고정 루틴이 삭제되었습니다.');
    return;
  }

  const targetIdStr = String(id ?? '').trim();
  const beforeLen = routines.length;

  let filtered = routines.filter(r => String(r.id ?? '').trim() !== targetIdStr);

  if (filtered.length === beforeLen && fallbackIndex >= 0) {
    // getActiveRoutinesList()는 복사본을 반환하므로 객체 비교가 아닌 id로 찾아 삭제
    const shown = getActiveRoutinesList()[fallbackIndex];
    if (shown) {
      filtered = routines.filter(r => String(r.id ?? '').trim() !== String(shown.id ?? '').trim());
    }
  }
  if (filtered.length === beforeLen) {
    showToast('⚠️ 삭제할 루틴을 찾지 못했습니다.');
    return;
  }

  routines = filtered;
  safeSetLocalStorage('y40_routines', JSON.stringify(routines));

  if (typeof saveAccountToLocalRegistry === 'function') {
    saveAccountToLocalRegistry(); // 서버 반영은 디바운스로 한 번만 전송
  }

  renderTodayRoutines();
  showToast('🗑️ 루틴이 삭제되었습니다.');
}

// ================= 3. 루틴 & 멤버 렌더링 =================
function getEffectiveMemberTodayProgress(m, myCurPct) {
  const isMe = m.id === currentMember.id || m.nickname === currentMember.nickname;
  if (isMe) return myCurPct;
  const today = getTodayStr();

  // 1) 오늘 날짜의 실시간 broadcast 캐시가 있으면 최우선 사용 (어제 캐시는 무시)
  const cachedSnap = getMemberRoutineCache(m.nickname);
  if (Array.isArray(cachedSnap) && cachedSnap.length > 0) {
    const doneCnt = cachedSnap.filter(r => Boolean(r.completed)).length;
    return Math.round((doneCnt / cachedSnap.length) * 100);
  }

  // 2) DB 기록이 오늘 갱신된 것이 아니면 오늘 달성률은 0 (어제 값이 남지 않도록)
  const rawDate = m.updated_date || m.updated_at || m.created_at;
  if (rawDate && toLocalDateStr(rawDate) < today) return 0;

  // 3) 모든 저장 경로에서 함께 갱신되는 progress 값을 우선 사용 → 인증 취소 시 달성률이 정상적으로 내려감
  //    (예전에는 progress와 완료 개수 중 '큰 값'을 써서 내려가지 않는 문제가 있었음)
  const numProg = Number(m.progress);
  if (Number.isFinite(numProg) && m.progress !== null && m.progress !== '') {
    return Math.min(100, Math.max(0, Math.round(numProg)));
  }
  if (Number(m.total_count) > 0) {
    return Math.min(100, Math.round(((Number(m.completed_count) || 0) / Number(m.total_count)) * 100));
  }
  // 상태 문구의 마지막 "n/m" 사용 (앞쪽 한 줄 각오에 숫자가 있어도 오인하지 않도록)
  const matches = [...String(m.status_text || '').matchAll(/(\d+)\s*\/\s*(\d+)\s*루틴/g)];
  const last = matches[matches.length - 1];
  if (last && Number(last[2]) > 0) {
    return Math.min(100, Math.round((Number(last[1]) / Number(last[2])) * 100));
  }
  return 0;
}

function extractMemberTotalCount(m, fallbackTotal = 0) {
  const colTotal = Number(m?.total_count);
  if (Number.isFinite(colTotal) && colTotal > 0) return colTotal;
  const matches = [...String(m?.status_text || '').matchAll(/(\d+)\s*\/\s*(\d+)\s*(?:루틴\s*)?완료/g)];
  const last = matches[matches.length - 1];
  if (last && Number(last[2]) > 0) return Number(last[2]);
  return fallbackTotal;
}

function getEffectiveMemberStatusText(m, myCurDone, myCurTotal) {
  const isMe = m.id === currentMember.id || m.nickname === currentMember.nickname;
  if (isMe) {
    const myBio = currentMember.bio ? `💬 ${currentMember.bio} · ` : '';
    return `${myBio}${myCurDone}/${myCurTotal} 루틴 완료`;
  }

  const bioPrefix = extractMemberBioPrefix(m.status_text);

  // 1) 오늘 날짜 실시간 broadcast 스냅샷이 있으면 우선 사용
  const cachedSnap = getMemberRoutineCache(m.nickname);
  if (Array.isArray(cachedSnap) && cachedSnap.length > 0) {
    const doneCnt = cachedSnap.filter(r => Boolean(r.completed)).length;
    return `${bioPrefix}${doneCnt}/${cachedSnap.length} 루틴 완료`;
  }

  // 2) 마지막 기록이 오늘보다 이전이면 완료 개수는 0, 고정 방이면 분모도 방 공통 루틴 수로 통일
  const today = getTodayStr();
  const rawDate = m.updated_date || m.updated_at || m.created_at;
  const isStale = Boolean(rawDate && toLocalDateStr(rawDate) < today);
  if (isStale) {
    const displayTotal = isViewingFixedGroupRoom()
      ? myCurTotal
      : extractMemberTotalCount(m, 0);
    return `${bioPrefix}0/${displayTotal} 루틴 완료`;
  }

  return m.status_text || '';
}

function calcMyProgress() {
  const activeList = getActiveRoutinesList();
  const total = activeList.length;
  const done = activeList.filter(r => r.completed).length;
  const pct = total === 0 ? 0 : Math.round((done / total) * 100);
  return { pct, done, total };
}

function updateGroupSplitDashboard(myPct, myDone, myTotal) {
  const splitMyCount = document.getElementById('split-my-count');
  const splitMyPct = document.getElementById('split-my-pct');
  const splitMyStatus = document.getElementById('split-my-status');
  const splitMyBar = document.getElementById('split-my-bar');
  if (splitMyCount) splitMyCount.textContent = `${myDone}/${myTotal}개`;
  if (splitMyPct) splitMyPct.textContent = `${myPct}%`;
  if (splitMyStatus) {
    splitMyStatus.textContent = myTotal === 0 ? '루틴 없음' : myPct === 100 ? '🥝 100% 완주' : myPct > 0 ? '실천 중' : '시작 전';
  }
  if (splitMyBar) splitMyBar.style.width = `${myPct}%`;
  const effectiveMembers = membersList.length > 0
    ? membersList.map(m => ({ ...m, progress: getEffectiveMemberTodayProgress(m, myPct) }))
    : [{ nickname: currentMember.nickname || '나', progress: myPct }];
  const memberCount = effectiveMembers.length;
  const finishers = effectiveMembers.filter(m => (Number(m.progress) || 0) >= 100).length;
  const groupAvgPct = memberCount === 0
    ? myPct
    : Math.round(effectiveMembers.reduce((acc, m) => acc + (Number(m.progress) || 0), 0) / memberCount);
  const splitGroupFinishers = document.getElementById('split-group-finishers');
  const splitGroupPct = document.getElementById('split-group-pct');
  const splitGroupStatus = document.getElementById('split-group-status');
  const splitGroupBar = document.getElementById('split-group-bar');
  if (splitGroupFinishers) splitGroupFinishers.textContent = `완주 ${finishers}/${memberCount}명`;
  if (splitGroupPct) splitGroupPct.textContent = `${groupAvgPct}%`;
  if (splitGroupStatus) {
    splitGroupStatus.textContent = groupAvgPct === 100 ? '🔥 전원 완주' : `${memberCount}명 참여`;
  }
  if (splitGroupBar) splitGroupBar.style.width = `${groupAvgPct}%`;
  if (!isInLobbyHome && currentGroup.code) {
    recordGroupDailyHistory(currentGroup.code, getTodayStr(), { pct: groupAvgPct, finishers, memberCount });
  }
}

function recordTodayProgressSnapshot() {
  const today = getTodayStr();
  const todayRoutines = Array.isArray(routines) ? routines.filter(isRoutineActiveToday) : [];
  const personalTotal = todayRoutines.length;
  const personalDone = todayRoutines.filter(r => r.completed && r.completedDate === today).length;
  if (personalTotal === 0) {
    delete dailyHistory[today];
  } else {
    const personalPct = Math.min(100, Math.round((personalDone / personalTotal) * 100));
    dailyHistory[today] = {
      done: personalDone,
      total: personalTotal,
      pct: personalPct
    };
  }
  safeSetLocalStorage('y40_daily_history', JSON.stringify(dailyHistory));
  // 그룹 잔디는 updateGroupSplitDashboard()에서 방 코드별로 기록
  updateBullseyeStreakBadge();
  if (typeof saveAccountToLocalRegistry === 'function') {
    saveAccountToLocalRegistry();
  }
}

// ===== 루틴 카드 ⋯ 드롭다운 메뉴 상태/제어 =====
let routineMenuGlobalBound = false;
let routineMenuScrollBound = false;

function closeAllRoutineMenus(restoreFocus = false) {
  let activeBtn = null;
  document.querySelectorAll('.routine-menu-btn[aria-expanded="true"]').forEach(btn => {
    activeBtn = btn;
    btn.setAttribute('aria-expanded', 'false');
  });
  document.querySelectorAll('.routine-menu-panel').forEach(panel => {
    panel.classList.add('hidden');
  });
  document.querySelectorAll('.routine-card-item').forEach(cardEl => {
    cardEl.classList.remove('z-[25]');
  });
  if (restoreFocus && activeBtn && typeof activeBtn.focus === 'function') {
    activeBtn.focus();
  }
}

function positionRoutineMenuPanel(btn, panel) {
  panel.classList.remove('bottom-full', 'mb-1', 'origin-bottom-right');
  panel.classList.add('top-full', 'mt-1', 'origin-top-right');
  const btnRect = btn.getBoundingClientRect();
  const panelHeight = panel.offsetHeight || 84;
  const appContent = document.getElementById('app-content');
  const dock = document.querySelector('.liquid-glass-dock');
  const lowerBound = (dock && dock.offsetParent !== null)
    ? dock.getBoundingClientRect().top - 8
    : (appContent ? appContent.getBoundingClientRect().bottom - 8 : window.innerHeight - 8);
  const upperBound = appContent ? appContent.getBoundingClientRect().top + 8 : 8;
  const spaceBelow = lowerBound - btnRect.bottom;
  const spaceAbove = btnRect.top - upperBound;
  if (spaceBelow < panelHeight + 8 && spaceAbove > spaceBelow) {
    panel.classList.remove('top-full', 'mt-1', 'origin-top-right');
    panel.classList.add('bottom-full', 'mb-1', 'origin-bottom-right');
  }
}

function toggleRoutineCardMenu(event, btn) {
  if (event) {
    event.preventDefault();
    event.stopPropagation();
  }
  const wrap = btn.closest('.routine-menu-wrap');
  if (!wrap) return;
  const panel = wrap.querySelector('.routine-menu-panel');
  const cardEl = btn.closest('.routine-card-item');
  if (!panel) return;
  const willOpen = panel.classList.contains('hidden');
  closeAllRoutineMenus();
  if (willOpen) {
    panel.classList.remove('hidden');
    positionRoutineMenuPanel(btn, panel);
    btn.setAttribute('aria-expanded', 'true');
    if (cardEl) cardEl.classList.add('z-[25]');
  }
}

function bindRoutineMenuGlobalListeners() {
  if (!routineMenuGlobalBound) {
    routineMenuGlobalBound = true;
    document.addEventListener('click', (e) => {
      if (!e.target.closest('.routine-menu-wrap')) {
        closeAllRoutineMenus();
      }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeAllRoutineMenus(true);
    });
  }
  if (!routineMenuScrollBound) {
    const appContent = document.getElementById('app-content');
    if (appContent) {
      routineMenuScrollBound = true;
      appContent.addEventListener('scroll', () => closeAllRoutineMenus(), { passive: true });
    }
  }
}

function renderTodayRoutines() {
  const container = document.getElementById('my-routines-list');
  if (!container) return;
  container.innerHTML = '';

  let hasFixedIds = false;
  const seenIds = new Set();
  if (Array.isArray(routines)) {
    routines.forEach((item, i) => {
      if (item.id === undefined || item.id === null || item.id === '' || seenIds.has(String(item.id))) {
        item.id = Date.now() + i + Math.floor(Math.random() * 1000);
        hasFixedIds = true;
      }
      seenIds.add(String(item.id));
    });
    if (hasFixedIds) {
      safeSetLocalStorage('y40_routines', JSON.stringify(routines));
    }
  }

  refreshRestCouponsState(false);
  const activeList = getActiveRoutinesList();
  const isFixedMode = isViewingFixedGroupRoom();
  const canEditItem = !isFixedMode || isCurrentRoomHost();
  document.getElementById('coupon-count-text').textContent = restCoupons;
  document.getElementById('routine-count-pill').textContent = isPlusMember
    ? `${activeList.length}개 · 무제한`
    : `${activeList.length}/5개`;
  if (activeList.length === 0) {
    container.innerHTML = `
      <div class="text-center py-7 bg-white rounded-2xl border border-dashed border-black/15 space-y-1">
        <p class="text-xs font-extrabold text-[#496240]">${isFixedMode && !canEditItem ? '방장이 아직 고정 루틴을 등록하지 않았습니다' : '등록된 루틴이 없습니다'}</p>
        <p class="text-[11.5px] text-[#7C9172] leading-snug break-keep text-pretty px-4">${isFixedMode && !canEditItem ? '방장이 공통 루틴을 추가하면 자동으로 화면에 나타납니다.' : '오른쪽 위 "+ 루틴 추가" 버튼을 눌러 시작해 보세요!'}</p>
      </div>
    `;
  }
  bindRoutineMenuGlobalListeners();
  activeList.forEach((r, idx) => {
    const resolvedId = (r.id !== undefined && r.id !== null && r.id !== '') ? String(r.id) : `idx_${idx}`;
    const safeIdArg = `'${escapeInlineArg(resolvedId)}'`;
    const card = document.createElement('div');
    card.className = `routine-card-item relative px-3 py-2.5 rounded-2xl border transition-all flex items-center gap-2.5 ${
      r.completed ? 'bg-[#EBF6DC]/80 border-black/[0.05]' : 'surface-card'
    }`;
    // 루틴이 2개 이상일 때 마지막 카드는 기본으로 위로 열리도록 지정 (열 때 실제 화면 여백을 다시 계산)
    const openUpward = activeList.length > 1 && idx === activeList.length - 1;
    const menuPosClass = openUpward ? 'bottom-full mb-1 origin-bottom-right' : 'top-full mt-1 origin-top-right';
    // 수정·삭제는 ⋯ 드롭다운 메뉴로 정리해 제목·시간 영역 확보
    const iconBtnsHtml = canEditItem
      ? `<div class="routine-menu-wrap relative shrink-0 -mr-1">
           <button type="button" onclick="toggleRoutineCardMenu(event, this)" class="routine-menu-btn w-7 h-7 rounded-full flex items-center justify-center text-[#4E6445] hover:text-[#1E3E18] hover:bg-[#EBF6DC] transition [&>svg]:pointer-events-none" title="더보기" aria-label="루틴 메뉴 열기" aria-haspopup="menu" aria-expanded="false">
             <svg class="w-4 h-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="1.75"></circle><circle cx="12" cy="12" r="1.75"></circle><circle cx="12" cy="19" r="1.75"></circle></svg>
           </button>
           <div role="menu" class="routine-menu-panel hidden absolute right-0 ${menuPosClass} z-[25] min-w-[104px] bg-white border border-[#C8E2AA] rounded-xl shadow-lg p-1 animate-pop">
             <button type="button" role="menuitem" onclick="event.stopPropagation(); closeAllRoutineMenus(); openRoutineFormModal(${safeIdArg})" class="w-full text-left px-2.5 py-2 rounded-lg text-[12px] font-bold text-[#1E3E18] hover:bg-[#EBF6DC] flex items-center gap-2 whitespace-nowrap transition [&>svg]:pointer-events-none">
               <i data-lucide="pencil" class="w-3.5 h-3.5 text-[#4E6445]"></i>수정
             </button>
             <button type="button" role="menuitem" onclick="event.stopPropagation(); closeAllRoutineMenus(); openDeleteRoutineConfirmModal(${safeIdArg}, ${idx}, event)" class="w-full text-left px-2.5 py-2 rounded-lg text-[12px] font-bold text-rose-600 hover:bg-rose-50 flex items-center gap-2 whitespace-nowrap transition [&>svg]:pointer-events-none">
               <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>삭제
             </button>
           </div>
         </div>`
      : '';
    let actionHtml = '';
    if (r.restProtected) {
      actionHtml = `<span class="text-[11.5px] font-extrabold bg-[#1E3E18] text-white px-2.5 py-1.5 rounded-xl whitespace-nowrap">🌴 휴식</span>`;
    } else if (r.completed) {
      const doneLabel = r.verifyMethod === 'photo' ? '📸 완료' : '☑️ 완료';
      actionHtml = `<button type="button" onclick="event.stopPropagation(); toggleCheckRoutine(${safeIdArg})" class="bg-[#1E3E18] text-white text-[12px] font-bold px-2.5 py-1.5 rounded-xl whitespace-nowrap active:scale-95 transition" title="누르면 인증 취소">${doneLabel}</button>`;
    } else {
      actionHtml = `<button type="button" onclick="event.stopPropagation(); toggleCheckRoutine(${safeIdArg})" class="bg-[#F6FAF0] hover:bg-[#1E3E18] hover:text-white text-[#1E3E18] border border-black/[0.12] text-[12.5px] font-extrabold px-3.5 py-1.5 rounded-xl whitespace-nowrap active:scale-95 transition">인증</button>`;
    }
    const fixedTag = !canEditItem
      ? `<span class="text-[10.5px] font-bold text-[#4E6445] bg-black/[0.05] px-1.5 py-0.5 rounded">방장 고정</span>`
      : '';
    const streakVal = isFixedMode ? (Number(r.streak) || 0) : getDisplayStreak(r);
    card.innerHTML = `
      <button type="button" onclick="event.stopPropagation(); toggleCheckRoutine(${safeIdArg})" class="w-7 h-7 rounded-full flex items-center justify-center shrink-0 transition ${r.completed ? 'bg-[#327D1A] text-white' : 'border-2 border-neutral-300 hover:border-[#1E3E18]'}" aria-label="${r.completed ? '인증 취소' : '인증하기'}">
        ${r.completed ? '<i data-lucide="check" class="w-4 h-4 stroke-[2.5]"></i>' : ''}
      </button>
      <div class="min-w-0 flex-1">
        <p class="text-[14px] font-extrabold leading-snug break-keep line-clamp-2 ${r.completed ? 'line-through text-[#7C9172]' : 'text-[#1E3E18]'}">${escapeHtml(r.title)}</p>
        <div class="flex items-center gap-x-1.5 gap-y-1 mt-1 text-[11.5px] text-[#4E6445] tabular-nums flex-wrap">
          <span class="font-mono font-bold text-[#1E3E18]">${escapeHtml(r.time)}</span>
          <span class="text-[#1E3E18] font-bold bg-[#EBF6DC] px-1.5 py-0.5 rounded text-[10.5px]">${formatRoutineDaysBadge(r.days)}</span>
          ${streakVal > 0 ? `<span class="text-[#327D1A] font-bold">🔥 ${streakVal}일 연속</span>` : ''}
          ${fixedTag}
        </div>
      </div>
      <div class="shrink-0">${actionHtml}</div>
      ${iconBtnsHtml}
    `;
    container.appendChild(card);
  });
  const { pct, done, total } = calcMyProgress();
  const barEl = document.getElementById('my-progress-bar');
  // 축하 효과는 '같은 화면(홈/같은 방)·같은 날짜'에서 달성률이 실제로 올라간 경우에만 실행
  // (홈↔방 전환, 계정 전환, 날짜 변경, 데이터 동기화로 숫자가 바뀐 경우에는 실행하지 않음)
  const progressContextKey = `${currentMember.nickname || ''}|${isInLobbyHome ? 'home' : currentGroup.code}|${getTodayStr()}`;
  const prevContextKey = barEl.dataset.ctxKey || '';
  const prevPct = Number(barEl.dataset.prevPct || 0);
  const shouldCelebrate = prevContextKey === progressContextKey && pct > prevPct && pct > 0 && celebrationArmed;
  celebrationArmed = false;
  document.getElementById('my-progress-label').textContent = `${pct}% (${done}/${total})`;
  barEl.style.width = `${pct}%`;
  barEl.dataset.prevPct = String(pct);
  barEl.dataset.ctxKey = progressContextKey;
  const cheerEl = document.getElementById('my-progress-cheer-msg');
  if (cheerEl) {
    if (total === 0) cheerEl.textContent = '🥝 첫 루틴을 등록해 키위를 심어보세요!';
    else if (pct === 0) cheerEl.textContent = '🥝 오늘의 키위를 수확해 보세요!';
    else if (pct < 50) cheerEl.textContent = '🌱 산뜻한 출발! 리듬을 탔어요';
    else if (pct < 100) cheerEl.textContent = '🌱 싱싱한 키위 수확까지 얼마 안 남았어요!';
    else cheerEl.textContent = '🥝 PERFECT! 오늘 목표 100% 수확 완료!';
  }
  if (shouldCelebrate) {
    triggerTargetCelebration(pct === 100);
  }
  if (!isInLobbyHome) {
    const myIdx = membersList.findIndex(m => m.id === currentMember.id || m.nickname === currentMember.nickname);
    const bioPrefix = currentMember.bio ? `💬 ${currentMember.bio} · ` : '';
    const statusText = `${bioPrefix}${done}/${total} 루틴 완료`;
    const nowIso = new Date().toISOString();
    if (myIdx >= 0) {
      membersList[myIdx].progress = pct;
      membersList[myIdx].completed_count = done;
      membersList[myIdx].total_count = total;
      membersList[myIdx].status_text = statusText;
      membersList[myIdx].updated_at = nowIso;
    } else {
      membersList.unshift({
        id: currentMember.id || 'local-me',
        nickname: currentMember.nickname || '게스트',
        avatar: getEncodedAvatarValue(),
        progress: pct,
        completed_count: done,
        total_count: total,
        status_text: statusText,
        updated_at: nowIso
      });
    }
    renderGroupMembers(); // 내부에서 분할 대시보드·그룹 잔디까지 한 번에 갱신
  }
  recordTodayProgressSnapshot();
  const reportTab = document.getElementById('tab-report');
  if (reportTab && !reportTab.classList.contains('hidden')) renderReportAndDiary();
  if (!isInLobbyHome) {
    // 렌더링마다 서버 요청을 보내지 않고 짧은 간격으로 묶어서 한 번만 동기화
    if (typeof scheduleMemberRecordSync === 'function') scheduleMemberRecordSync();
    else syncMyMemberRecord();
  }
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

// 사용자가 직접 인증/쿠폰을 적용했을 때만 다음 렌더에서 축하 효과 허용
let celebrationArmed = false;
function armCelebration() {
  celebrationArmed = true;
}

function renderGroupMembers() {
  const container = document.getElementById('group-members-list');
  if (!container) return;
  const maxCap = typeof getMaxRoomCapacity === 'function'
    ? getMaxRoomCapacity()
    : ((isPlusMember || currentGroup?.isPlus) ? 6 : 3);
  const capBadge = document.getElementById('group-member-count-badge');
  if (capBadge) {
    capBadge.textContent = maxCap >= 6
      ? `${membersList.length}/${maxCap}명 (PLUS)`
      : `${membersList.length}/${maxCap}명`;
  }
  container.innerHTML = '';
  const { pct: myCurPct, done: myCurDone, total: myCurTotal } = calcMyProgress();
  const syncedMembers = membersList.map(m => ({
    ...m,
    progress: getEffectiveMemberTodayProgress(m, myCurPct),
    status_text: getEffectiveMemberStatusText(m, myCurDone, myCurTotal)
  }));
  if (!isInLobbyHome) {
    updateGroupSplitDashboard(myCurPct, myCurDone, myCurTotal);
  }
  const amIHost = isCurrentRoomHost();
  const hostNick = (currentGroup.hostNickname || '').trim();
  syncedMembers.forEach(m => {
    const isMe = m.id === currentMember.id || m.nickname === currentMember.nickname;
    const isMemberHost = hostNick && (m.nickname || '').trim() === hostNick;
    const isHigh = m.progress >= 67;
    const hostBadge = isMemberHost ? '<span class="text-[9px] font-extrabold bg-[#1E3E18] text-[#BEF264] px-1.5 py-0.2 rounded shrink-0">👑 방장</span>' : '';
    const friendMark = !isMe && isFriend(m.nickname) ? '<span class="text-[10px] font-extrabold text-[#327D1A]">★친구</span>' : '';
    const safeMemberIdArg = escapeInlineArg(m.id);
    const safeMemberNickArg = escapeInlineArg(m.nickname);
    const kickBtnHtml = (amIHost && !isMe)
      ? `<button onclick="kickMemberFromRoom('${safeMemberIdArg}', '${safeMemberNickArg}')" class="w-7 h-7 bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 text-xs font-extrabold rounded-xl flex items-center justify-center transition" title="방장 권한으로 내보내기 및 재입장 차단" aria-label="내보내기">✕</button>`
      : '';
    const card = document.createElement('div');
    card.id = `peer-card-${m.id}`;
    card.className = `p-3 rounded-xl border space-y-2 transition ${isMe ? 'bg-white border-[#1E3E18]/20 shadow-2xs' : 'bg-[#F6FAF0] border-black/[0.05]'}`;
    card.innerHTML = `
      <div class="flex items-center justify-between gap-2">
        <div onclick="openPeerProfileModal('${safeMemberIdArg}')" class="flex items-center gap-2.5 min-w-0 flex-1 cursor-pointer group">
          ${renderAvatarBadgeHtml(m.avatar, 'w-8 h-8 text-base')}
          <div class="min-w-0">
            <div class="flex items-center gap-1 flex-wrap">
              <span class="text-xs font-extrabold text-[#1E3E18] group-hover:text-[#327D1A] truncate transition">${escapeHtml(m.nickname)} ${isMe ? '(나)' : ''}</span>
              ${hostBadge}
              ${friendMark}
              <span class="text-[10px] font-bold px-1.5 py-0.2 rounded shrink-0 tabular-nums ${isMe ? 'bg-[#1E3E18] text-white' : 'bg-black/[0.06] text-[#496240]'}">${m.progress}%</span>
            </div>
            <p class="text-[11px] text-[#496240] leading-snug break-keep line-clamp-2">${escapeHtml(m.status_text || '')}</p>
          </div>
        </div>
        <div class="flex items-center gap-1 shrink-0">
          ${isMe
            ? `<button onclick="openProfileModal()" class="text-[11px] font-bold text-[#1E3E18] hover:bg-neutral-100 bg-white px-2.5 py-1 rounded-lg border border-black/[0.1] transition">프로필 수정</button>`
            : (isHigh
              ? `<button onclick="triggerPeerAction('${safeMemberIdArg}', '${safeMemberNickArg}', 'cheer')" class="px-2.5 py-1.5 accent-soft-bg text-[11px] font-extrabold rounded-xl transition">👏 응원</button>`
              : `<button onclick="triggerPeerAction('${safeMemberIdArg}', '${safeMemberNickArg}', 'poke')" class="px-2.5 py-1.5 bg-white border border-black/[0.1] text-[#1E3E18] text-[11px] font-extrabold rounded-xl transition">👉 찌르기</button>`) + kickBtnHtml
          }
        </div>
      </div>
      <div class="w-full h-1.5 bg-black/[0.07] rounded-full overflow-hidden">
        <div class="h-full ${m.progress === 100 ? 'bg-[#327D1A]' : 'bg-[#1E3E18]'} rounded-full transition-all duration-500" style="width: ${m.progress}%;"></div>
      </div>
    `;
    container.appendChild(card);
  });
  if (!isInLobbyHome && maxCap <= 3 && membersList.length >= maxCap) {
    const upsellBox = document.createElement('div');
    upsellBox.className = 'p-3 rounded-xl bg-[#327D1A]/[0.08] border border-[#327D1A]/25 flex items-center justify-between gap-2';
    const actionHtml = amIHost
      ? `<button onclick="applyMyPlusToCurrentRoom()" class="accent-btn px-2.5 py-1.5 rounded-lg text-[10px] font-extrabold shrink-0">6명 확장</button>`
      : '';
    upsellBox.innerHTML = `
      <div class="min-w-0">
        <p class="text-[11px] font-extrabold text-[#327D1A]">무료 방 정원(3명)이 모두 찼습니다</p>
        <p class="text-[10px] text-[#496240] break-keep">${amIHost ? 'PLUS를 이 방에 적용하면 최대 6명까지 함께할 수 있어요!' : '방장이 PLUS를 적용하면 최대 6명까지 늘어나요.'}</p>
      </div>
      ${actionHtml}
    `;
    container.appendChild(upsellBox);
  }
}

function renderLiveFeeds() {
  const list = document.getElementById('live-feed-list');
  if (!list) return;
  list.innerHTML = '';
  liveFeeds.filter(isFeedVisibleToMe).forEach(f => {
    const item = document.createElement('div');
    item.className = `p-2.5 rounded-xl text-xs space-y-1.5 ${f.isPrivate ? 'bg-[#1E3E18] text-white' : 'bg-[#F6FAF0] border border-black/[0.05] text-[#1E3E18]'}`;
    item.innerHTML = `
      <div class="flex items-start justify-between gap-2">
        <div class="leading-snug">
          ${f.isPrivate ? '<span class="inline-block text-[10px] font-extrabold bg-[#327D1A] text-white px-1.5 py-0.2 rounded mr-1">🔒 나만 보기</span>' : ''}
          <strong onclick="openPeerProfileModal('${escapeInlineArg(f.author)}')" class="font-extrabold hover:text-[#327D1A] cursor-pointer">${escapeHtml(f.author)}</strong> · ${escapeHtml(f.text)}
        </div>
        <span class="text-[10px] ${f.isPrivate ? 'text-neutral-400' : 'text-[#7C9172]'} shrink-0 tabular-nums">${escapeHtml(f.time)}</span>
      </div>
      ${sanitizeImageSrc(f.photoUrl) && !String(f.photoUrl).startsWith('blob:') ? `<img src="${escapeHtml(sanitizeImageSrc(f.photoUrl))}" alt="인증 사진" loading="lazy" class="w-full h-36 object-cover rounded-lg border border-black/[0.08]" />` : ''}
    `;
    list.appendChild(item);
  });
}

async function pushFeedToBackend(feedObj) {
  if (isInLobbyHome) return;
  const isPriv = Boolean(feedObj.isPrivate);
  const nowIso = new Date().toISOString();
  const safePhoto = sanitizeImageSrc(feedObj.photoUrl);
  const newFeedItem = {
    ...feedObj,
    photoUrl: safePhoto && !safePhoto.startsWith('blob:') ? safePhoto : null,
    isPrivate: isPriv,
    id: `local_${Date.now()}`,
    createdAt: nowIso,
    time: new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })
  };
  liveFeeds.unshift(newFeedItem);
  renderLiveFeeds();

  // ★ '나만 보기' 회고는 서버(공유 feeds 테이블)에 올리지 않음 → 다른 멤버가 조회할 수 없음
  if (isPriv) {
    savePrivateFeedLocal(currentGroup.code, newFeedItem);
    return;
  }

  if (sb && currentGroup.id) {
    const { error } = await sb.from('feeds').insert([{
      group_id: currentGroup.id,
      author_name: feedObj.author,
      content: feedObj.text,
      photo_url: newFeedItem.photoUrl,
      is_private: false
    }]);
    if (error) {
      console.error('피드 저장 오류:', error);
    }
  }
}

// ================= 4. 루틴 인증(사진 / 체크) & 상호작용 =================
let verifyingRoutineId = null;
let verifyingPhotoFile = null;
let verifyingPhotoPreviewUrl = '';
let isSubmittingVerification = false;

function setFixedGroupRoutineStatus(routineId, statusObj) {
  const today = getTodayStr();
  if (!groupMemberChecks[currentGroup.code]) groupMemberChecks[currentGroup.code] = {};
  if (!groupMemberChecks[currentGroup.code][today]) groupMemberChecks[currentGroup.code][today] = {};
  groupMemberChecks[currentGroup.code][today][String(routineId)] = statusObj;
  persistFixedGroupState();
}

// 고정 방 루틴 완료 처리: 연속일은 '어제 완료 여부' 기준으로 하루 1회만 증가
function markFixedRoutineDone(routineId, verifyMethod, restProtected = false) {
  const base = getFixedRoutineStreakBase(currentGroup.code, routineId);
  setFixedGroupRoutineStatus(routineId, {
    completed: true,
    restProtected,
    verifyMethod,
    streak: base + 1
  });
}

// 개인 루틴 완료 처리 (연속일 하루 1회 증가)
function markPersonalRoutineDone(realTarget, verifyMethod, restProtected = false) {
  applyRoutineCompletionStreak(realTarget);
  realTarget.completed = true;
  realTarget.restProtected = restProtected;
  realTarget.completedDate = getTodayStr();
  realTarget.verifyMethod = verifyMethod;
}

function toggleCheckRoutine(id) {
  if (typeof closeAllRoutineMenus === 'function') closeAllRoutineMenus();
  const activeList = getActiveRoutinesList();
  const target = activeList.find(r => String(r.id) === String(id));
  if (!target) return;
  if (target.restProtected) { showToast('🎫 주간 쿠폰이 적용된 루틴입니다.'); return; }
  if (target.completed) {
    if (isViewingFixedGroupRoom()) {
      // 취소 시 오늘 기록 자체를 지워 연속일이 이전 값으로 돌아가도록 처리
      const today = getTodayStr();
      if (groupMemberChecks[currentGroup.code]?.[today]) {
        delete groupMemberChecks[currentGroup.code][today][String(id)];
        persistFixedGroupState();
      }
    } else {
      const realTarget = routines.find(r => String(r.id) === String(id));
      if (realTarget) {
        realTarget.completed = false;
        realTarget.completedDate = null;
        realTarget.verifyMethod = null;
        revertRoutineCompletionStreak(realTarget);
        safeSetLocalStorage('y40_routines', JSON.stringify(routines));
        if (typeof saveAccountToLocalRegistry === 'function') saveAccountToLocalRegistry();
      }
    }
    renderTodayRoutines();
    showToast(`↩️ '${target.title}' 인증이 취소되었습니다.`);
    return;
  }
  openRoutineVerifyModal(target);
}

function openRoutineVerifyModal(routineObj) {
  verifyingRoutineId = routineObj.id;
  verifyingPhotoFile = null;
  revokeObjectUrlSafe(verifyingPhotoPreviewUrl);
  verifyingPhotoPreviewUrl = '';
  document.getElementById('verify-modal-routine-title').textContent = routineObj.title;
  document.getElementById('verify-photo-memo-input').value = '';
  document.getElementById('routine-verify-photo-input').value = '';
  document.getElementById('verify-choice-buttons').classList.remove('hidden');
  document.getElementById('verify-photo-preview-box').classList.add('hidden');
  document.getElementById('routine-verify-modal').classList.remove('hidden');
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function closeRoutineVerifyModal() {
  verifyingRoutineId = null;
  verifyingPhotoFile = null;
  revokeObjectUrlSafe(verifyingPhotoPreviewUrl);
  verifyingPhotoPreviewUrl = '';
  const img = document.getElementById('verify-photo-preview-img');
  if (img) img.removeAttribute('src');
  document.getElementById('routine-verify-modal').classList.add('hidden');
}

function triggerRoutinePhotoPicker() {
  document.getElementById('routine-verify-photo-input').click();
}

function resetRoutineVerifyPhotoStep() {
  verifyingPhotoFile = null;
  revokeObjectUrlSafe(verifyingPhotoPreviewUrl);
  verifyingPhotoPreviewUrl = '';
  document.getElementById('routine-verify-photo-input').value = '';
  document.getElementById('verify-photo-preview-box').classList.add('hidden');
  document.getElementById('verify-choice-buttons').classList.remove('hidden');
}

function handleRoutineVerifyPhotoSelect(event) {
  const file = event.target.files[0];
  if (!file) return;
  const err = validateImageFile(file);
  if (err) {
    showToast(`⚠️ ${err}`);
    event.target.value = '';
    return;
  }
  revokeObjectUrlSafe(verifyingPhotoPreviewUrl);
  verifyingPhotoFile = file;
  verifyingPhotoPreviewUrl = URL.createObjectURL(file);
  document.getElementById('verify-photo-preview-img').src = verifyingPhotoPreviewUrl;
  document.getElementById('verify-choice-buttons').classList.add('hidden');
  document.getElementById('verify-photo-preview-box').classList.remove('hidden');
}

async function confirmCheckOnlyVerification() {
  if (isSubmittingVerification) return;
  const activeList = getActiveRoutinesList();
  const target = activeList.find(r => String(r.id) === String(verifyingRoutineId));
  if (!target || target.completed) {
    closeRoutineVerifyModal();
    return;
  }
  isSubmittingVerification = true;
  try {
    if (isViewingFixedGroupRoom()) {
      markFixedRoutineDone(target.id, 'check');
    } else {
      const realTarget = routines.find(r => String(r.id) === String(verifyingRoutineId));
      if (!realTarget) return;
      markPersonalRoutineDone(realTarget, 'check');
      safeSetLocalStorage('y40_routines', JSON.stringify(routines));
      if (typeof saveAccountToLocalRegistry === 'function') saveAccountToLocalRegistry();
    }
    if (navigator.vibrate) navigator.vibrate(12);
    closeRoutineVerifyModal();
    armCelebration();
    renderTodayRoutines();
    await pushFeedToBackend({ author: currentMember.nickname, text: `[${target.title}] 체크 인증 완료! ☑️`, isPrivate: false });
    showToast(`☑️ '${target.title}' 체크 인증 완료!`);
  } finally {
    isSubmittingVerification = false;
  }
}

async function submitPhotoVerification() {
  if (isSubmittingVerification) return;
  const activeList = getActiveRoutinesList();
  const target = activeList.find(r => String(r.id) === String(verifyingRoutineId));
  if (!target || !verifyingPhotoFile) return;
  if (target.completed) {
    closeRoutineVerifyModal();
    return;
  }
  const btn = document.getElementById('submit-photo-verify-btn');
  btn.textContent = '사진 압축 및 업로드 중...';
  btn.disabled = true;
  isSubmittingVerification = true;
  try {
    const uploadRes = await uploadImageToStorage(verifyingPhotoFile, {
      prefix: 'verify',
      maxSize: 720,
      quality: 0.75
    });
    const finalPhotoUrl = uploadRes?.url || '';
    if (!finalPhotoUrl) {
      showToast(`⚠️ ${uploadRes?.error || '사진 업로드에 실패했습니다.'} 다시 시도하거나 체크 인증을 이용해 주세요.`);
      return;
    }

    const memo = document.getElementById('verify-photo-memo-input').value.trim();
    if (isViewingFixedGroupRoom()) {
      markFixedRoutineDone(target.id, 'photo');
    } else {
      const realTarget = routines.find(r => String(r.id) === String(verifyingRoutineId));
      if (!realTarget) return;
      markPersonalRoutineDone(realTarget, 'photo');
      safeSetLocalStorage('y40_routines', JSON.stringify(routines));
      if (typeof saveAccountToLocalRegistry === 'function') saveAccountToLocalRegistry();
    }

    closeRoutineVerifyModal();
    armCelebration();
    renderTodayRoutines();
    const feedMsg = memo ? `[${target.title}] 사진 인증! 📸 "${memo}"` : `[${target.title}] 사진 인증 완료! 📸`;
    await pushFeedToBackend({ author: currentMember.nickname, text: feedMsg, photoUrl: finalPhotoUrl, isPrivate: false });
    showToast(`📸 '${target.title}' 사진 인증이 완료되었습니다!`);
  } finally {
    btn.textContent = '사진 인증 완료 📸';
    btn.disabled = false;
    isSubmittingVerification = false;
  }
}

// ================= 5. 쿠폰(하루 전체 휴식), 다이어리 한 줄 기록, 응원/찌르기, 내보내기 =================
function openRestCouponModal() {
  const { limit, used, remaining } = refreshRestCouponsState(false);
  const after = Math.max(0, remaining - 1);
  document.getElementById('modal-coupon-remain').textContent = String(remaining);
  document.getElementById('modal-coupon-after').textContent = String(after);
  const limitInfoEl = document.getElementById('modal-coupon-limit-info');
  if (limitInfoEl) {
    limitInfoEl.textContent = `주간 한도 ${limit}장 · 이번 주 ${used}회 사용`;
  }
  const pendingCount = getActiveRoutinesList().filter(r => !r.completed).length;
  const confirmBtn = document.getElementById('confirm-full-day-rest-btn');
  if (confirmBtn) confirmBtn.disabled = remaining <= 0 || pendingCount === 0;
  document.getElementById('coupon-modal').classList.remove('hidden');
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function closeRestCouponModal() {
  document.getElementById('coupon-modal').classList.add('hidden');
}

async function applyFullDayRestCoupon() {
  const { remaining } = refreshRestCouponsState(false);
  if (remaining <= 0) {
    showToast('이번 주에 사용할 수 있는 주간 쿠폰이 모두 소진되었습니다. (매주 월요일 00:00 KST 리셋)');
    return;
  }
  const activeList = getActiveRoutinesList();
  if (activeList.length === 0) {
    showToast('적용할 오늘의 루틴이 없습니다.');
    return;
  }
  // 이미 인증한 루틴은 그대로 두고(사진·체크 기록 보존, 연속일 중복 증가 방지) 남은 루틴만 휴식 처리
  const pending = activeList.filter(r => !r.completed);
  if (pending.length === 0) {
    closeRestCouponModal();
    showToast('🎉 오늘 루틴을 이미 모두 완료해서 쿠폰을 쓸 필요가 없어요!');
    return;
  }
  incrementWeeklyCouponUsedCount();
  refreshRestCouponsState(false);

  if (isViewingFixedGroupRoom()) {
    pending.forEach(r => markFixedRoutineDone(r.id, 'rest', true));
  } else {
    const pendingIds = new Set(pending.map(r => String(r.id)));
    routines.forEach(r => {
      if (pendingIds.has(String(r.id))) markPersonalRoutineDone(r, 'rest', true);
    });
    safeSetLocalStorage('y40_routines', JSON.stringify(routines));
  }
  if (typeof saveAccountToLocalRegistry === 'function') saveAccountToLocalRegistry();

  closeRestCouponModal();
  renderTodayRoutines();
  await pushFeedToBackend({
    author: currentMember.nickname,
    text: '🎫 주간 쿠폰을 사용하여 오늘 하루 공식 재충전 휴식을 가집니다! 🌴',
    isPrivate: false
  });
  showToast(`🌴 주간 쿠폰 적용 완료! 남은 루틴 ${pending.length}개가 보호되었습니다.`);
}

function toggleDiaryPrivacy() {
  isDiaryPrivate = !isDiaryPrivate;
  const btn = document.getElementById('diary-privacy-toggle');
  const txt = document.getElementById('diary-privacy-text');
  if (isDiaryPrivate) {
    btn.className = 'text-[11px] font-bold px-2.5 py-1 rounded-full bg-[#1E3E18] text-white transition flex items-center gap-1';
    txt.textContent = '나만 보기';
  } else {
    btn.className = 'text-[11px] font-bold px-2.5 py-1 rounded-full bg-[#EBF6DC] text-[#496240] hover:text-[#1E3E18] transition flex items-center gap-1';
    txt.textContent = '그룹 공유';
  }
}

function selectQuickMood(emoji, btn) {
  selectedQuickMood = emoji;
  document.querySelectorAll('.quick-mood-btn').forEach(b => {
    b.className = 'quick-mood-btn p-1 rounded-lg opacity-50 hover:opacity-100';
  });
  btn.className = 'quick-mood-btn p-1 rounded-lg bg-white border border-black/15';
}

async function submitQuickDiary() {
  const input = document.getElementById('today-diary-input');
  const text = input.value.trim();
  if (!text) {
    showToast('한 줄 회고 내용을 입력해 주세요!');
    return;
  }
  input.value = '';
  await pushFeedToBackend({
    author: currentMember.nickname,
    text: `${selectedQuickMood} ${text}`,
    isPrivate: isDiaryPrivate
  });
  showToast(isDiaryPrivate ? '🔒 나만 보기 회고가 기록되었습니다.' : '📝 실시간 피드에 회고가 공유되었습니다!');
}

async function triggerPeerAction(memberId, nickname, type) {
  const card = document.getElementById(`peer-card-${memberId}`);
  if (card) {
    card.classList.remove('animate-poke');
    void card.offsetWidth;
    card.classList.add('animate-poke');
  }
  const msg = type === 'cheer'
    ? `👏 ${nickname}님의 꾸준한 루틴 달성을 힘차게 응원합니다!`
    : `👉 ${nickname}님, 오늘의 루틴도 함께 완료해 봐요!`;
  await pushFeedToBackend({
    author: currentMember.nickname,
    text: msg,
    isPrivate: false
  });
  showToast(type === 'cheer' ? `👏 ${nickname}님에게 응원을 보냈습니다!` : `👉 ${nickname}님을 콕 찔렀습니다!`);
}

let pendingKickTarget = null;
function kickMemberFromRoom(memberId, nickname) {
  if (!isCurrentRoomHost()) return;
  pendingKickTarget = { memberId, nickname };
  document.getElementById('kick-confirm-title').textContent = `'${nickname}'님을 내보낼까요?`;
  document.getElementById('kick-confirm-modal').classList.remove('hidden');
}

function closeKickConfirmModal() {
  pendingKickTarget = null;
  document.getElementById('kick-confirm-modal').classList.add('hidden');
}

async function confirmKickMemberAction() {
  if (!pendingKickTarget) return;
  const { memberId, nickname } = pendingKickTarget;
  closeKickConfirmModal();
  const kicked = Array.from(new Set([...(currentGroup.kickedUsers || []), nickname]));
  currentGroup.kickedUsers = kicked;
  safeSetLocalStorage('y40_group_kicked_users', JSON.stringify(kicked));
  if (sb && currentGroup.id) {
    // 차단 목록을 먼저 저장해야 내보낸 멤버의 앱이 자동 재등록하지 못함
    const { error: kickErr } = await sb.from('groups').update({ kicked_users: kicked }).eq('id', currentGroup.id);
    if (kickErr) {
      currentGroup.kickedUsers = kicked.filter(n => n !== nickname);
      safeSetLocalStorage('y40_group_kicked_users', JSON.stringify(currentGroup.kickedUsers));
      showToast('⚠️ 내보내기에 실패했습니다. 네트워크 확인 후 다시 시도해 주세요.');
      return;
    }
    await sb.from('group_members').delete().eq('group_id', currentGroup.id).eq('nickname', nickname);
    if (memberId && memberId !== 'local-me') {
      await sb.from('group_members').delete().eq('id', memberId);
    }
  }
  membersList = membersList.filter(m => String(m.id) !== String(memberId) && m.nickname !== nickname);
  renderGroupMembers();
  showToast(`🚫 '${nickname}'님을 내보내고 재입장을 차단했습니다.`);
}

function switchReportGrassTab(mode) {
  reportGrassMode = mode;
  const pBtn = document.getElementById('grass-tab-personal');
  const gBtn = document.getElementById('grass-tab-group');
  if (pBtn && gBtn) {
    pBtn.className = mode === 'personal'
      ? 'px-2.5 py-1 rounded-lg text-[11px] font-extrabold bg-[#1E3E18] text-white transition'
      : 'px-2.5 py-1 rounded-lg text-[11px] font-bold text-[#496240] hover:text-[#1E3E18] transition';
    gBtn.className = mode === 'group'
      ? 'px-2.5 py-1 rounded-lg text-[11px] font-extrabold bg-[#1E3E18] text-white transition'
      : 'px-2.5 py-1 rounded-lg text-[11px] font-bold text-[#496240] hover:text-[#1E3E18] transition';
  }
  renderReportAndDiary();
}
