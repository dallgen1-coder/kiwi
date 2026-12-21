// ================= C & D & E. 상대방 프로필 상세 보기, 친구 요청(수락/거절) & 실시간 1:1 메시지 =================
function isFriend(nickname) {
  return friendsList.some(f => f.nickname === nickname);
}

function hasIncomingFriendRequest(nickname) {
  return receivedFriendRequests.some(r => r.nickname === nickname);
}

function hasSentFriendRequest(nickname) {
  return sentFriendRequests.some(r => r.nickname === nickname);
}

function saveFriendsList() {
  safeSetLocalStorage('y40_friends', JSON.stringify(friendsList));
  if (typeof updateHeaderUI === 'function') updateHeaderUI();
  if (typeof saveAccountToLocalRegistry === 'function') saveAccountToLocalRegistry();
}

function saveFriendRequestsState() {
  safeSetLocalStorage('y40_friend_req_in', JSON.stringify(receivedFriendRequests));
  safeSetLocalStorage('y40_friend_req_out', JSON.stringify(sentFriendRequests));
  updateFriendNotificationBadge();
  if (typeof saveAccountToLocalRegistry === 'function') saveAccountToLocalRegistry();
}

function updateFriendNotificationBadge() {
  const badge = document.getElementById('unread-dm-badge');
  if (!badge) return;
  const validInvites = Array.isArray(receivedRoomInvites)
    ? receivedRoomInvites.filter(inv => !isRoomInviteExpired(inv)).length
    : 0;
  const shouldShow = hasUnreadDm || receivedFriendRequests.length > 0 || validInvites > 0;
  badge.classList.toggle('hidden', !shouldShow);
}

// Supabase friend_requests 테이블과 동기화 (테이블 미생성 시에도 오류 없이 실시간 브로드캐스트로 정상 작동)
async function syncFriendRequestsFromSupabase() {
  const myNick = (currentMember.nickname || '').trim();
  if (!sb || !myNick || myNick === '게스트') return;
  try {
    let friendsChanged = false;

    // 1) 나에게 온 대기 중(pending) · 이미 수락한(accepted) 요청 조회
    const { data: incoming, error: inErr } = await sb
      .from('friend_requests')
      .select('*')
      .eq('to_nickname', myNick)
      .in('status', ['pending', 'accepted'])
      .order('created_at', { ascending: false });

    if (myNick !== (currentMember.nickname || '').trim()) return;

    if (!inErr && Array.isArray(incoming)) {
      incoming.forEach(row => {
        if (row.status === 'accepted') {
          receivedFriendRequests = receivedFriendRequests.filter(r => r.nickname !== row.from_nickname);
          if (!isFriend(row.from_nickname)) {
            friendsList.push({
              nickname: row.from_nickname,
              avatar: row.from_avatar || '🙋🏻‍♂️',
              bio: row.from_bio || '',
              addedAt: new Date().toISOString()
            });
            friendsChanged = true;
          }
        } else if (row.status === 'pending') {
          if (!isFriend(row.from_nickname) && !hasIncomingFriendRequest(row.from_nickname)) {
            receivedFriendRequests.unshift({
              id: row.id,
              nickname: row.from_nickname,
              avatar: row.from_avatar || '🙋🏻‍♂️',
              bio: row.from_bio || '',
              requestedAt: row.created_at || new Date().toISOString()
            });
          }
        }
      });
    }

    // 2) 내가 보낸 요청 상태(pending / accepted / rejected) 조회
    const { data: outgoing, error: outErr } = await sb
      .from('friend_requests')
      .select('*')
      .eq('from_nickname', myNick)
      .order('created_at', { ascending: false });

    if (myNick !== (currentMember.nickname || '').trim()) return;

    if (!outErr && Array.isArray(outgoing)) {
      outgoing.forEach(row => {
        if (row.status === 'accepted') {
          sentFriendRequests = sentFriendRequests.filter(r => r.nickname !== row.to_nickname);
          if (!isFriend(row.to_nickname)) {
            friendsList.push({
              nickname: row.to_nickname,
              avatar: row.to_avatar || '🙋🏻‍♂️',
              bio: '',
              addedAt: new Date().toISOString()
            });
            friendsChanged = true;
          }
        } else if (row.status === 'rejected') {
          sentFriendRequests = sentFriendRequests.filter(r => r.nickname !== row.to_nickname);
        } else if (row.status === 'pending') {
          if (!isFriend(row.to_nickname) && !hasSentFriendRequest(row.to_nickname)) {
            sentFriendRequests.unshift({
              id: row.id,
              nickname: row.to_nickname,
              avatar: row.to_avatar || '🙋🏻‍♂️',
              bio: '',
              requestedAt: row.created_at || new Date().toISOString()
            });
          }
        }
      });
    }

    if (friendsChanged) saveFriendsList();
    saveFriendRequestsState();
    renderFriendsListModal();
    if (typeof renderGroupMembers === 'function') renderGroupMembers();
  } catch (e) {
    // friend_requests 테이블이 아직 없는 경우 실시간 브로드캐스트 모드로 조용히 폴백
  }
}

// ---------- 실시간 신호 전송 (상대 채널을 잠깐 열어 보내고 반드시 닫음: 채널 누수 방지) ----------
const outboundSocialChannels = new Map();
const OUTBOUND_CHANNEL_IDLE_MS = 8000;

function disposeOutboundChannel(targetNick) {
  const entry = outboundSocialChannels.get(targetNick);
  if (!entry) return;
  outboundSocialChannels.delete(targetNick);
  if (entry.idleTimer) clearTimeout(entry.idleTimer);
  entry.queue.forEach(q => q.resolve(false));
  entry.queue = [];
  try { sb.removeChannel(entry.ch); } catch (e) {}
}

function scheduleOutboundDispose(targetNick) {
  const entry = outboundSocialChannels.get(targetNick);
  if (!entry) return;
  if (entry.idleTimer) clearTimeout(entry.idleTimer);
  entry.idleTimer = setTimeout(() => disposeOutboundChannel(targetNick), OUTBOUND_CHANNEL_IDLE_MS);
}

async function flushOutboundQueue(targetNick) {
  const entry = outboundSocialChannels.get(targetNick);
  if (!entry || entry.status !== 'ready') return;
  while (entry.queue.length > 0) {
    const job = entry.queue.shift();
    try {
      const res = await entry.ch.send({ type: 'broadcast', event: job.eventName, payload: job.payloadObj });
      job.resolve(res === 'ok');
    } catch (e) {
      job.resolve(false);
    }
  }
  scheduleOutboundDispose(targetNick);
}

// 실시간 전달 + (DM·초대 등은) 서버 보관함 저장으로 오프라인 상대에게도 유실 없이 전달
const INBOX_PERSIST_EVENTS = new Set(['direct_msg', 'room_invite', 'room_invite_accepted', 'friend_remove']);

function sendRealtimeSocialSignal(targetNick, eventName, payloadObj) {
  if (!sb || !targetNick) return Promise.resolve(false);
  const payload = { ...payloadObj, msgId: payloadObj.msgId || `m_${Date.now()}_${Math.random().toString(36).slice(2, 8)}` };
  if (INBOX_PERSIST_EVENTS.has(eventName)) persistSocialSignalToInbox(targetNick, eventName, payload);
  // 내 DM 채널과 같은 이름의 채널을 열면 내 수신 채널이 닫히므로 자기 자신에게는 보내지 않음
  if (targetNick === currentMember.nickname) return Promise.resolve(false);
  return new Promise(resolve => {
    let entry = outboundSocialChannels.get(targetNick);
    if (!entry) {
      let ch;
      try {
        ch = sb.channel(`y40_dm_${targetNick}`);
      } catch (e) {
        resolve(false);
        return;
      }
      entry = { ch, queue: [], status: 'joining', idleTimer: null };
      outboundSocialChannels.set(targetNick, entry);
      ch.subscribe(status => {
        const cur = outboundSocialChannels.get(targetNick);
        if (!cur || cur.ch !== ch) return;
        if (status === 'SUBSCRIBED') {
          cur.status = 'ready';
          flushOutboundQueue(targetNick);
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          disposeOutboundChannel(targetNick);
        }
      });
    }
    entry.queue.push({ eventName, payloadObj: payload, resolve });
    scheduleOutboundDispose(targetNick);
    if (entry.status === 'ready') flushOutboundQueue(targetNick);
  });
}

// ---------- 서버 보관함(kiwi_inbox) : 테이블이 없으면 자동으로 실시간 전용 모드로 동작 ----------
let inboxTableAvailable = true;
let inboxSeenIds = readStoredJson('y40_inbox_seen', []);

function resetInboxSeenIds() {
  inboxSeenIds = [];
  safeRemoveLocalStorage('y40_inbox_seen');
}

function markInboxSeen(msgId) {
  if (!msgId) return true;
  if (inboxSeenIds.includes(msgId)) return false;
  inboxSeenIds.push(msgId);
  if (inboxSeenIds.length > 400) inboxSeenIds = inboxSeenIds.slice(-300);
  safeSetLocalStorage('y40_inbox_seen', JSON.stringify(inboxSeenIds));
  return true;
}

async function persistSocialSignalToInbox(targetNick, eventName, payload) {
  if (!sb || !inboxTableAvailable) return;
  try {
    const { error } = await sb.from('kiwi_inbox').insert([{
      msg_id: payload.msgId,
      to_nickname: targetNick,
      from_nickname: payload.from || currentMember.nickname || '',
      event: eventName,
      payload
    }]);
    if (error && (String(error.code) === '42P01' || String(error.code) === 'PGRST205' || /does not exist|not find/i.test(error.message || ''))) {
      inboxTableAvailable = false;
    }
  } catch (e) {}
}

async function fetchPendingInboxSignals() {
  const myNick = (currentMember.nickname || '').trim();
  if (!sb || !inboxTableAvailable || !myNick || myNick === '게스트') return;
  try {
    const { data, error } = await sb
      .from('kiwi_inbox')
      .select('*')
      .eq('to_nickname', myNick)
      .order('created_at', { ascending: true })
      .limit(200);
    if (myNick !== (currentMember.nickname || '').trim()) return;
    if (error) {
      if (String(error.code) === '42P01' || String(error.code) === 'PGRST205' || /does not exist|not find/i.test(error.message || '')) {
        inboxTableAvailable = false;
      }
      return;
    }
    if (!Array.isArray(data) || data.length === 0) return;

    // 실제로 처리 완료된 행만 서버 보관함에서 삭제 (친구 동기화 전 DM 유실 방지)
    const handledIds = [];
    data.forEach(row => {
      const handled = handleSocialEvent(
        row.event,
        { ...(row.payload || {}), msgId: row.msg_id || row.payload?.msgId },
        true
      );
      if (handled && row.id) handledIds.push(row.id);
    });
    if (handledIds.length > 0) {
      await sb.from('kiwi_inbox').delete().in('id', handledIds);
    }
  } catch (e) {}
}

function maybeRequestNotificationPermission() {
  // 알림 권한은 사용자 동작(버튼 터치) 시점에만 요청해야 브라우저가 차단하지 않음
  try {
    if ('Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission().catch(() => {});
    }
  } catch (e) {}
}

async function fetchAndRenderPeerRoutines(target) {
  const listEl = document.getElementById('peer-modal-routines-list');
  if (!listEl || !target) return;
  const isStillSelected = () => selectedPeerMember && selectedPeerMember.nickname === target.nickname;
  const today = getTodayStr();
  const todaysPeerFeeds = liveFeeds.filter(f => f.author === target.nickname && !f.isPrivate
    && (!f.createdAt || toLocalDateStr(f.createdAt) === today));

  let items = null;

  // 1) 오늘 날짜의 실시간 스냅샷(상대 앱이 보낸 실제 체크 상태)이 가장 정확
  const cached = getMemberRoutineCache(target.nickname);
  const dbSnapIsToday = target.updated_at && toLocalDateStr(target.updated_at) === today;
  if (Array.isArray(cached) && cached.length > 0) {
    items = cached;
  } else if (dbSnapIsToday && Array.isArray(target.routines_snapshot) && target.routines_snapshot.length > 0) {
    items = target.routines_snapshot;
  }

  // 2) 고정 스케줄 방인데 스냅샷이 없으면: 방 공통 루틴 + '오늘' 인증 피드로 완료 여부 추정
  if ((!items || items.length === 0) && isViewingFixedGroupRoom()
    && Array.isArray(currentGroup.fixedRoutines) && currentGroup.fixedRoutines.length > 0) {
    items = sortRoutinesByTime(currentGroup.fixedRoutines.filter(isRoutineActiveToday)).map(fr => {
      const matchedFeed = todaysPeerFeeds.find(f => f.text && f.text.startsWith(`[${fr.title}]`));
      return {
        title: fr.title,
        time: fr.time || '',
        completed: Boolean(matchedFeed),
        verifyMethod: matchedFeed?.photoUrl ? 'photo' : (matchedFeed ? 'check' : null)
      };
    });
  }

  // 3) Supabase DB(group_members 또는 dc_users)에서 상대방 루틴 조회
  if ((!items || items.length === 0) && sb) {
    try {
      if (target.id && target.id !== 'local-me') {
        const { data: gmRow } = await sb
          .from('group_members')
          .select('routines_snapshot, updated_at')
          .eq('id', target.id)
          .maybeSingle();
        if (gmRow && Array.isArray(gmRow.routines_snapshot) && gmRow.routines_snapshot.length > 0
          && toLocalDateStr(gmRow.updated_at) === today) {
          items = gmRow.routines_snapshot;
        }
      }
      if ((!items || items.length === 0) && !isViewingFixedGroupRoom()) {
        const { data: dcRow } = await sb
          .from('dc_users')
          .select('routines')
          .eq('nickname', target.nickname)
          .maybeSingle();
        if (dcRow && Array.isArray(dcRow.routines) && dcRow.routines.length > 0) {
          items = sortRoutinesByTime(dcRow.routines.filter(isRoutineActiveToday)).map(r => ({
            title: r.title,
            time: r.time || '',
            completed: (r.completed === true && r.completedDate === today) || (r.restProtected === true && r.completedDate === today),
            restProtected: r.restProtected === true && r.completedDate === today,
            verifyMethod: r.completedDate === today ? (r.verifyMethod || null) : null
          }));
        }
      }
    } catch (e) {}
  }

  // 4) 오늘 인증 피드에서 추론 가능한 루틴이 있다면 보완
  if (!items || items.length === 0) {
    const peerFeeds = todaysPeerFeeds.filter(f => f.text && f.text.startsWith('['));
    if (peerFeeds.length > 0) {
      const seen = new Set();
      items = [];
      peerFeeds.forEach(f => {
        const m = f.text.match(/^\[(.+?)\]/);
        if (m && !seen.has(m[1])) {
          seen.add(m[1]);
          items.push({
            title: m[1],
            time: '',
            completed: true,
            verifyMethod: f.photoUrl ? 'photo' : 'check'
          });
        }
      });
    }
  }

  // 응답이 늦게 도착하는 사이 다른 팀원 프로필로 바뀌었으면 덮어쓰지 않음
  if (!isStillSelected()) return;
  renderPeerRoutineDetails(target, items);
}

function renderPeerRoutineDetails(target, overrideItems = null) {
  const listEl = document.getElementById('peer-modal-routines-list');
  const countEl = document.getElementById('peer-modal-routines-count');
  if (!listEl || !target) return;
  if (selectedPeerMember && selectedPeerMember.nickname !== target.nickname) return;

  const items = overrideItems
    || getMemberRoutineCache(target.nickname)
    || [];

  if (!items || items.length === 0) {
    const { done: myDone, total: myTotal } = typeof calcMyProgress === 'function' ? calcMyProgress() : { done: 0, total: 0 };
    const safeStatusText = typeof getEffectiveMemberStatusText === 'function'
      ? getEffectiveMemberStatusText(target, myDone, myTotal)
      : (target.status_text || '');
    if (countEl) countEl.textContent = safeStatusText ? '' : '0개';
    listEl.innerHTML = `
      <div class="bg-white rounded-xl p-2.5 border border-black/[0.06] text-[11px] text-[#496240] text-center">
        상대방이 아직 오늘 루틴을 공유하지 않았어요. 
        <span class="text-[10px] text-[#7C9172]">(${escapeHtml(safeStatusText || '목표 루틴 대기 중')})</span>
      </div>
    `;
    return;
  }

  const sorted = sortRoutinesByTime(items);
  const doneCnt = sorted.filter(r => r.completed).length;
  if (countEl) countEl.textContent = `${doneCnt}/${sorted.length}개 달성`;

  const safeIdArg = escapeInlineArg(target.id);
  const safeNickArg = escapeInlineArg(target.nickname);

  listEl.innerHTML = sorted.map(r => {
    const isDone = Boolean(r.completed);
    const safeTitleArg = escapeInlineArg(r.title);
    const statusBadge = r.restProtected
      ? '<span class="text-[9px] font-extrabold bg-[#1E3E18] text-white px-1.5 py-0.5 rounded-md shrink-0">🌴 휴식</span>'
      : isDone
        ? `<span class="text-[9px] font-extrabold bg-[#327D1A]/15 text-[#266113] px-1.5 py-0.5 rounded-md shrink-0">${r.verifyMethod === 'photo' ? '📸 사진완료' : '✅ 완료'}</span>`
        : `<button type="button" onclick="pokeSpecificPeerRoutine('${safeIdArg}', '${safeNickArg}', '${safeTitleArg}')" class="text-[9px] font-extrabold bg-white hover:bg-[#1E3E18] hover:text-white text-[#1E3E18] border border-black/[0.12] px-1.5 py-0.5 rounded-md shrink-0 transition">👉 콕 찌르기</button>`;

    return `
      <div class="bg-white rounded-xl px-2.5 py-2 border border-black/[0.06] flex items-center justify-between gap-2 ${isDone ? 'opacity-75' : ''}">
        <div class="flex items-center gap-2 min-w-0 flex-1">
          <span class="w-4 h-4 rounded-full flex items-center justify-center text-[10px] shrink-0 ${isDone ? 'bg-[#327D1A] text-white font-bold' : 'border border-neutral-300 text-transparent'}">✓</span>
          <div class="min-w-0 flex-1">
            <p class="text-[12px] font-extrabold leading-snug break-keep line-clamp-2 ${isDone ? 'line-through text-[#7C9172]' : 'text-[#1E3E18]'}">${escapeHtml(r.title)}</p>
            ${r.time ? `<span class="text-[9px] font-mono font-bold text-[#496240] block">${escapeHtml(r.time)}</span>` : ''}
          </div>
        </div>
        ${statusBadge}
      </div>
    `;
  }).join('');
}

async function pokeSpecificPeerRoutine(memberId, nickname, routineTitle) {
  closePeerProfileModal();
  const card = document.getElementById(`peer-card-${memberId}`);
  if (card) {
    card.classList.remove('animate-poke');
    void card.offsetWidth;
    card.classList.add('animate-poke');
  }
  if (typeof pushFeedToBackend === 'function') {
    await pushFeedToBackend({
      author: currentMember.nickname,
      text: `👉 ${nickname}님의 [${routineTitle}] 루틴 도전을 콕 찔러 응원합니다!`,
      isPrivate: false
    });
  }
  showToast(`👉 ${nickname}님의 '${routineTitle}' 루틴을 콕 찔렀습니다!`);
}

function openPeerProfileModal(memberIdOrNick) {
  const target = membersList.find(m => String(m.id) === String(memberIdOrNick) || m.nickname === memberIdOrNick);
  if (!target) return;
  const isMe = target.id === currentMember.id || target.nickname === currentMember.nickname;
  if (isMe) {
    if (typeof openProfileModal === 'function') openProfileModal();
    return;
  }
  selectedPeerMember = target;
  const parsed = parseAvatarDisplay(target.avatar);
  const avatarBox = document.getElementById('peer-modal-avatar-box');
  const zoomHint = document.getElementById('peer-modal-zoom-hint');
  if (avatarBox) {
    if (parsed.isImage) {
      avatarBox.innerHTML = `<img src="${escapeHtml(parsed.src)}" alt="${escapeHtml(target.nickname)}" class="w-full h-full object-cover" />`;
      zoomHint?.classList.remove('hidden');
    } else {
      avatarBox.textContent = parsed.emoji;
      zoomHint?.classList.add('hidden');
    }
  }
  const nickEl = document.getElementById('peer-modal-nickname');
  if (nickEl) nickEl.textContent = target.nickname;

  const { pct: myCurPct, done: myDone, total: myTotal } = typeof calcMyProgress === 'function' ? calcMyProgress() : { pct: 0, done: 0, total: 0 };
  const rawStatus = typeof getEffectiveMemberStatusText === 'function'
    ? getEffectiveMemberStatusText(target, myDone, myTotal)
    : (target.status_text || '');
  const cleanBio = rawStatus.replace(/^💬\s*/, '');
  const bioEl = document.getElementById('peer-modal-bio');
  if (bioEl) bioEl.textContent = cleanBio || '함께 루틴 실천 중! 🔥';

  const pct = typeof getEffectiveMemberTodayProgress === 'function'
    ? getEffectiveMemberTodayProgress(target, myCurPct)
    : (Number(target.progress) || 0);
  const progTextEl = document.getElementById('peer-modal-progress-text');
  const progBarEl = document.getElementById('peer-modal-progress-bar');
  if (progTextEl) progTextEl.textContent = `${pct}%`;
  if (progBarEl) progBarEl.style.width = `${pct}%`;

  const listEl = document.getElementById('peer-modal-routines-list');
  if (listEl) listEl.innerHTML = '<p class="text-[11px] text-[#7C9172] text-center py-2">루틴 현황 불러오는 중...</p>';
  if (activeRoomChannel) {
    try {
      activeRoomChannel.send({ type: 'broadcast', event: 'request_routines_sync', payload: { from: currentMember.nickname } });
    } catch (e) {}
  }
  fetchAndRenderPeerRoutines(target);

  const todayStr = getTodayStr();
  const recentFeed = liveFeeds.find(f => f.author === target.nickname && !f.isPrivate
    && (!f.createdAt || toLocalDateStr(f.createdAt) === todayStr));
  const recentFeedEl = document.getElementById('peer-modal-recent-feed');
  if (recentFeedEl) {
    recentFeedEl.textContent = recentFeed
      ? `최근 활동: ${recentFeed.text} (${recentFeed.time})`
      : '오늘 공유된 완료 기록이 아직 없습니다.';
  }
  refreshPeerFriendButton();
  document.getElementById('peer-profile-modal')?.classList.remove('hidden');
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function closePeerProfileModal() {
  selectedPeerMember = null;
  document.getElementById('peer-profile-modal')?.classList.add('hidden');
}

function refreshPeerFriendButton() {
  if (!selectedPeerMember) return;
  const btn = document.getElementById('peer-friend-toggle-btn');
  if (!btn) return;
  const nick = selectedPeerMember.nickname;
  if (isFriend(nick)) {
    btn.textContent = '✅ 친구 (해제)';
    btn.className = 'py-2.5 bg-neutral-200 hover:bg-rose-100 text-[#1E3E18] hover:text-rose-700 font-extrabold text-[11px] rounded-xl transition';
  } else if (hasIncomingFriendRequest(nick)) {
    btn.textContent = '📩 요청 수락';
    btn.className = 'py-2.5 bg-[#327D1A] hover:bg-[#266113] text-white font-extrabold text-[11px] rounded-xl transition';
  } else if (hasSentFriendRequest(nick)) {
    btn.textContent = '⏳ 요청 취소';
    btn.className = 'py-2.5 bg-amber-100 hover:bg-rose-100 text-amber-800 hover:text-rose-700 font-extrabold text-[11px] rounded-xl transition';
  } else {
    btn.textContent = '➕ 친구 요청';
    btn.className = 'py-2.5 bg-[#EBF6DC] hover:bg-neutral-200 text-[#1E3E18] font-extrabold text-[11px] rounded-xl transition';
  }
}

async function sendFriendRequest(targetNick, targetAvatar = '🙋🏻‍♂️', targetBio = '') {
  const myNick = (currentMember.nickname || '').trim();
  if (!myNick || myNick === '게스트') {
    showToast('닉네임을 설정한 뒤 친구 요청을 보낼 수 있어요!');
    return;
  }
  if (!targetNick || targetNick === myNick) {
    showToast('본인에게는 친구 요청을 보낼 수 없습니다.');
    return;
  }
  if (isFriend(targetNick)) {
    showToast('이미 친구로 등록된 사용자입니다.');
    return;
  }
  if (hasIncomingFriendRequest(targetNick)) {
    await acceptFriendRequest(targetNick);
    return;
  }
  if (hasSentFriendRequest(targetNick)) {
    showToast('이미 친구 요청을 보냈습니다. 상대방의 수락을 기다려 주세요!');
    return;
  }

  const myAvatar = getEncodedAvatarValue();
  const myBio = currentMember.bio || '';
  const nowIso = new Date().toISOString();

  sentFriendRequests.unshift({
    nickname: targetNick,
    avatar: targetAvatar || '🙋🏻‍♂️',
    bio: targetBio || '',
    requestedAt: nowIso
  });
  saveFriendRequestsState();

  if (sb) {
    try {
      await sb.from('friend_requests').insert([{
        from_nickname: myNick,
        to_nickname: targetNick,
        from_avatar: myAvatar,
        to_avatar: targetAvatar || '🙋🏻‍♂️',
        from_bio: myBio,
        status: 'pending'
      }]);
    } catch (e) {}
  }

  sendRealtimeSocialSignal(targetNick, 'friend_request', {
    from: myNick,
    to: targetNick,
    avatar: myAvatar,
    bio: myBio,
    requestedAt: nowIso
  });

  refreshPeerFriendButton();
  renderFriendsListModal();
  if (typeof renderGroupMembers === 'function') renderGroupMembers();
  showToast(`📩 '${targetNick}'님에게 친구 요청을 보냈습니다!`);
}

async function acceptFriendRequest(fromNick) {
  const myNick = (currentMember.nickname || '').trim();
  const reqObj = receivedFriendRequests.find(r => r.nickname === fromNick);
  const fromAvatar = reqObj?.avatar || '🙋🏻‍♂️';
  const fromBio = reqObj?.bio || '';

  receivedFriendRequests = receivedFriendRequests.filter(r => r.nickname !== fromNick);
  sentFriendRequests = sentFriendRequests.filter(r => r.nickname !== fromNick);

  if (!isFriend(fromNick)) {
    friendsList.unshift({
      nickname: fromNick,
      avatar: fromAvatar,
      bio: fromBio,
      addedAt: new Date().toISOString()
    });
  }

  saveFriendsList();
  saveFriendRequestsState();

  if (sb) {
    try {
      await sb.from('friend_requests')
        .update({ status: 'accepted' })
        .eq('from_nickname', fromNick)
        .eq('to_nickname', myNick)
        .eq('status', 'pending');
    } catch (e) {}
  }

  sendRealtimeSocialSignal(fromNick, 'friend_request_accept', {
    from: myNick,
    to: fromNick,
    avatar: getEncodedAvatarValue(),
    bio: currentMember.bio || ''
  });

  refreshPeerFriendButton();
  renderFriendsListModal();
  if (typeof renderGroupMembers === 'function') renderGroupMembers();
  showToast(`🤝 '${fromNick}'님의 친구 요청을 수락했습니다! 이제 1:1 대화가 가능해요.`);
}

async function rejectFriendRequest(fromNick) {
  const myNick = (currentMember.nickname || '').trim();
  receivedFriendRequests = receivedFriendRequests.filter(r => r.nickname !== fromNick);
  saveFriendRequestsState();

  if (sb) {
    try {
      await sb.from('friend_requests')
        .update({ status: 'rejected' })
        .eq('from_nickname', fromNick)
        .eq('to_nickname', myNick)
        .eq('status', 'pending');
    } catch (e) {}
  }

  sendRealtimeSocialSignal(fromNick, 'friend_request_reject', {
    from: myNick,
    to: fromNick
  });

  refreshPeerFriendButton();
  renderFriendsListModal();
  showToast(`🙅🏻 '${fromNick}'님의 친구 요청을 거절했습니다.`);
}

async function cancelSentFriendRequest(toNick) {
  const myNick = (currentMember.nickname || '').trim();
  sentFriendRequests = sentFriendRequests.filter(r => r.nickname !== toNick);
  saveFriendRequestsState();

  if (sb) {
    try {
      await sb.from('friend_requests')
        .delete()
        .eq('from_nickname', myNick)
        .eq('to_nickname', toNick)
        .eq('status', 'pending');
    } catch (e) {}
  }

  sendRealtimeSocialSignal(toNick, 'friend_request_cancel', {
    from: myNick,
    to: toNick
  });

  refreshPeerFriendButton();
  renderFriendsListModal();
  showToast(`↩️ '${toNick}'님에게 보낸 친구 요청을 취소했습니다.`);
}

async function toggleFriendFromModal() {
  if (!selectedPeerMember) return;
  const nick = selectedPeerMember.nickname;
  if (isFriend(nick)) {
    await removeFriendByNickname(nick);
    refreshPeerFriendButton();
  } else if (hasIncomingFriendRequest(nick)) {
    await acceptFriendRequest(nick);
  } else if (hasSentFriendRequest(nick)) {
    await cancelSentFriendRequest(nick);
  } else {
    await sendFriendRequest(nick, selectedPeerMember.avatar || '🙋🏻‍♂️', selectedPeerMember.status_text || '');
  }
}

function openDmFromPeerModal() {
  if (!selectedPeerMember) return;
  const nick = selectedPeerMember.nickname;
  if (!isFriend(nick)) {
    if (hasIncomingFriendRequest(nick)) {
      showToast(`📩 '${nick}'님의 친구 요청을 먼저 수락하면 1:1 메시지를 보낼 수 있어요!`);
    } else if (hasSentFriendRequest(nick)) {
      showToast(`⏳ '${nick}'님이 친구 요청을 수락하면 1:1 메시지를 보낼 수 있어요!`);
    } else {
      showToast(`🤝 먼저 '친구 요청'을 보내고 상대방이 수락하면 1:1 메시지를 보낼 수 있어요!`);
    }
    return;
  }
  closePeerProfileModal();
  openFriendsListModal();
  openDmChatWithFriend(nick);
}

async function sendCheerFromPeerModal() {
  if (!selectedPeerMember) return;
  const peer = selectedPeerMember;
  closePeerProfileModal();
  const { pct: myCurPct } = typeof calcMyProgress === 'function' ? calcMyProgress() : { pct: 0 };
  const peerPct = typeof getEffectiveMemberTodayProgress === 'function'
    ? getEffectiveMemberTodayProgress(peer, myCurPct)
    : (Number(peer.progress) || 0);
  const type = peerPct >= 67 ? 'cheer' : 'poke';
  if (typeof triggerPeerAction === 'function') {
    await triggerPeerAction(peer.id, peer.nickname, type);
  }
}

function openFullImageViewer() {
  if (!selectedPeerMember) return;
  const parsed = parseAvatarDisplay(selectedPeerMember.avatar);
  if (!parsed.isImage) return;
  const targetImg = document.getElementById('full-image-target');
  if (targetImg) targetImg.src = parsed.src;
  document.getElementById('full-image-viewer')?.classList.remove('hidden');
}

function closeFullImageViewer() {
  document.getElementById('full-image-viewer')?.classList.add('hidden');
}

function openFriendsListModal() {
  hasUnreadDm = false;
  updateFriendNotificationBadge();
  const displayCode = (!isInLobbyHome && currentGroup.code) ? currentGroup.code : (savedRooms[0]?.code || '앱 링크');
  const codeEl = document.getElementById('friends-modal-code');
  if (codeEl) codeEl.textContent = displayCode;
  backToFriendsDirectory();
  document.getElementById('friends-list-modal')?.classList.remove('hidden');
  maybeRequestNotificationPermission();
  ensureDmChannelAndSync();
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function closeFriendsListModal() {
  activeDmPartner = null;
  document.getElementById('friends-list-modal')?.classList.add('hidden');
}

function backToFriendsDirectory() {
  activeDmPartner = null;
  document.getElementById('friends-dm-view')?.classList.add('hidden');
  document.getElementById('friends-directory-view')?.classList.remove('hidden');
  renderFriendsListModal();
}

function renderFriendsListModal() {
  // 0) 받은 실시간 현황 그룹 초대 렌더링
  const rInvBox = document.getElementById('friends-modal-room-invites-box');
  const rInvList = document.getElementById('friends-modal-room-invites-list');
  const rInvCount = document.getElementById('friends-modal-room-invites-count');
  if (rInvBox && rInvList) {
    if (!Array.isArray(receivedRoomInvites) || receivedRoomInvites.length === 0) {
      rInvBox.classList.add('hidden');
    } else {
      rInvBox.classList.remove('hidden');
      if (rInvCount) rInvCount.textContent = String(receivedRoomInvites.length);
      rInvList.innerHTML = receivedRoomInvites.map(inv => {
        const expired = isRoomInviteExpired(inv);
        const safeInvId = escapeInlineArg(inv.id);
        return `
          <div class="p-2.5 rounded-xl bg-white border border-rose-500/20 flex items-center justify-between gap-2">
            <div class="flex items-center gap-2 min-w-0 flex-1">
              ${renderAvatarBadgeHtml(inv.fromAvatar, 'w-8 h-8 text-sm')}
              <div class="min-w-0">
                <p class="text-[11.5px] font-extrabold text-[#1E3E18] leading-snug break-keep line-clamp-2"><b>${escapeHtml(inv.from)}</b>님이 <b>[${escapeHtml(inv.roomName)}]</b>에 초대</p>
                <p class="text-[10.5px] text-[#496240] leading-snug break-keep">${expired ? '⏰ 만료된 초대입니다' : `코드 ${escapeHtml(inv.roomCode)} · 지금 바로 참여 가능`}</p>
              </div>
            </div>
            <div class="flex items-center gap-1 shrink-0">
              ${expired
                ? `<button type="button" onclick="declineRoomInvite('${safeInvId}', true)" class="px-2 py-1 bg-neutral-200 text-[#496240] text-[10px] font-bold rounded-lg">삭제</button>`
                : `<button type="button" onclick="acceptRoomInvite('${safeInvId}')" class="accent-btn px-2.5 py-1 text-[10px] font-extrabold rounded-lg">수락</button>
                   <button type="button" onclick="declineRoomInvite('${safeInvId}')" class="px-2 py-1 bg-[#EBF6DC] hover:bg-rose-100 text-[#496240] hover:text-rose-600 text-[10px] font-bold rounded-lg transition">거절</button>`
              }
            </div>
          </div>
        `;
      }).join('');
    }
  }

  // 1) 받은 친구 요청 렌더링
  const inBox = document.getElementById('incoming-friend-requests-box');
  const inList = document.getElementById('incoming-friend-requests-list');
  const inCount = document.getElementById('incoming-requests-count');
  if (inBox && inList) {
    if (receivedFriendRequests.length === 0) {
      inBox.classList.add('hidden');
    } else {
      inBox.classList.remove('hidden');
      if (inCount) inCount.textContent = String(receivedFriendRequests.length);
      inList.innerHTML = receivedFriendRequests.map(req => {
        const safeNickArg = escapeInlineArg(req.nickname);
        return `
          <div class="p-2 rounded-xl bg-white border border-[#327D1A]/25 flex items-center justify-between gap-2">
            <div class="flex items-center gap-2 min-w-0 flex-1">
              ${renderAvatarBadgeHtml(req.avatar, 'w-8 h-8 text-sm')}
              <div class="min-w-0">
                <p class="text-xs font-extrabold text-[#1E3E18] truncate">${escapeHtml(req.nickname)}</p>
                <p class="text-[10.5px] text-[#496240] leading-snug break-keep line-clamp-2">${escapeHtml(req.bio || '친구 요청을 보냈어요')}</p>
              </div>
            </div>
            <div class="flex items-center gap-1 shrink-0">
              <button type="button" onclick="acceptFriendRequest('${safeNickArg}')" class="accent-btn px-2.5 py-1 text-[10px] font-extrabold rounded-lg">수락</button>
              <button type="button" onclick="rejectFriendRequest('${safeNickArg}')" class="px-2 py-1 bg-[#EBF6DC] hover:bg-rose-100 text-[#496240] hover:text-rose-600 text-[10px] font-bold rounded-lg transition">거절</button>
            </div>
          </div>
        `;
      }).join('');
    }
  }

  // 2) 보낸 친구 요청 렌더링
  const outBox = document.getElementById('sent-friend-requests-box');
  const outList = document.getElementById('sent-friend-requests-list');
  const outCount = document.getElementById('sent-requests-count');
  if (outBox && outList) {
    if (sentFriendRequests.length === 0) {
      outBox.classList.add('hidden');
    } else {
      outBox.classList.remove('hidden');
      if (outCount) outCount.textContent = String(sentFriendRequests.length);
      outList.innerHTML = sentFriendRequests.map(req => {
        const safeNickArg = escapeInlineArg(req.nickname);
        return `
          <div class="p-2 rounded-xl bg-white border border-black/[0.06] flex items-center justify-between gap-2">
            <div class="flex items-center gap-2 min-w-0 flex-1">
              ${renderAvatarBadgeHtml(req.avatar, 'w-7 h-7 text-xs')}
              <span class="text-xs font-bold text-[#1E3E18] truncate">${escapeHtml(req.nickname)}</span>
            </div>
            <button type="button" onclick="cancelSentFriendRequest('${safeNickArg}')" class="px-2 py-1 bg-[#EBF6DC] hover:bg-rose-100 text-[#496240] hover:text-rose-600 text-[10px] font-bold rounded-lg shrink-0 transition">요청 취소</button>
          </div>
        `;
      }).join('');
    }
  }

  // 3) 확정된 친구 목록 렌더링
  const container = document.getElementById('friends-list-container');
  const modalCount = document.getElementById('friends-modal-count');
  if (modalCount) modalCount.textContent = `${friendsList.length}명`;
  if (!container) return;
  if (friendsList.length === 0) {
    container.innerHTML = `
      <div class="text-center py-6 text-xs text-[#7C9172] space-y-1">
        <p class="font-bold text-[#496240]">아직 등록된 친구가 없습니다</p>
        <p>팀원 프로필을 누르거나 위 입력창에 닉네임을 입력해 친구 요청을 보내보세요!</p>
      </div>
    `;
    return;
  }
  const { pct: myCurPct } = typeof calcMyProgress === 'function' ? calcMyProgress() : { pct: 0 };
  container.innerHTML = friendsList.map(f => {
    const activeMember = membersList.find(m => m.nickname === f.nickname);
    const liveAvatar = activeMember ? activeMember.avatar : f.avatar;
    const activeProg = activeMember
      ? (typeof getEffectiveMemberTodayProgress === 'function' ? getEffectiveMemberTodayProgress(activeMember, myCurPct) : (Number(activeMember.progress) || 0))
      : 0;
    const msgs = dmMessages[f.nickname] || [];
    const lastMsgText = msgs.length > 0
      ? `💬 ${msgs[msgs.length - 1].text}`
      : (activeMember ? `🟢 방 참여중 · ${activeProg}%` : (f.bio || '1:1 메시지 가능'));
    const safeNickArg = escapeInlineArg(f.nickname);
    return `
      <div class="p-2.5 rounded-2xl bg-[#F6FAF0] border border-black/[0.06] flex items-center justify-between gap-2">
        <div class="flex items-center gap-2.5 min-w-0 flex-1">
          ${renderAvatarBadgeHtml(liveAvatar, 'w-9 h-9 text-base')}
          <div class="min-w-0">
            <p class="text-xs font-extrabold text-[#1E3E18] truncate">${escapeHtml(f.nickname)}</p>
            <p class="text-[10.5px] text-[#496240] leading-snug break-keep line-clamp-2">${escapeHtml(lastMsgText)}</p>
          </div>
        </div>
        <div class="flex items-center gap-1 shrink-0">
          <button type="button" onclick="openDmChatWithFriend('${safeNickArg}')" class="primary-dark-btn px-2.5 py-1.5 text-[10px] font-extrabold rounded-lg">💬 메시지</button>
          <button type="button" onclick="removeFriendByNickname('${safeNickArg}')" class="p-1.5 text-[#7C9172] hover:text-rose-500 rounded-lg" title="친구 삭제">
            <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
          </button>
        </div>
      </div>
    `;
  }).join('');
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function openDmChatWithFriend(partnerNick) {
  activeDmPartner = partnerNick;
  const partnerNameEl = document.getElementById('dm-chat-partner-name');
  if (partnerNameEl) partnerNameEl.textContent = partnerNick;
  document.getElementById('friends-directory-view')?.classList.add('hidden');
  document.getElementById('friends-dm-view')?.classList.remove('hidden');
  renderDmChatMessages();
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function renderDmChatMessages() {
  if (!activeDmPartner) return;
  const box = document.getElementById('dm-chat-messages');
  if (!box) return;
  const msgs = dmMessages[activeDmPartner] || [];
  const myNick = currentMember.nickname || '게스트';
  if (msgs.length === 0) {
    box.innerHTML = `<p class="text-center text-[11px] text-[#7C9172] py-12">첫 응원 메시지를 보내보세요! 👋</p>`;
    return;
  }
  box.innerHTML = msgs.map(m => {
    const isMe = m.sender === myNick;
    return `
      <div class="flex flex-col ${isMe ? 'items-end' : 'items-start'}">
        <div class="max-w-[80%] px-3 py-2 rounded-2xl text-xs leading-snug ${isMe ? 'bg-[#1E3E18] text-white rounded-br-xs' : 'bg-white border border-black/[0.08] text-[#1E3E18] rounded-bl-xs'}">
          ${escapeHtml(m.text)}
        </div>
        <span class="text-[9px] text-[#7C9172] mt-0.5 px-1">${escapeHtml(m.time)}</span>
      </div>
    `;
  }).join('');
  box.scrollTop = box.scrollHeight;
}

// 실시간(broadcast)과 서버 보관함에서 온 신호를 같은 로직으로 처리 (msgId로 중복 처리 방지)
function handleSocialEvent(eventName, payload, fromInbox = false) {
  if (!payload) return true;
  const myNick = (currentMember.nickname || '').trim();
  if ((payload.to || '').trim() !== myNick) return false;
  if (payload.msgId && inboxSeenIds.includes(payload.msgId)) return true;

  if (eventName === 'direct_msg') {
    const sender = payload.from;
    if (!sender) return true;
    // 친구 목록 동기화 전일 수 있으므로 읽음·삭제 처리하지 않고 보류
    if (!isFriend(sender)) return false;
    if (payload.msgId && !markInboxSeen(payload.msgId)) return true;
    if (!dmMessages[sender]) dmMessages[sender] = [];
    dmMessages[sender].push({
      sender,
      text: payload.text,
      time: payload.time
    });
    dmMessages[sender] = dmMessages[sender].slice(-200);
    safeSetLocalStorage('y40_dm_messages', JSON.stringify(dmMessages));
    if (activeDmPartner === sender) {
      renderDmChatMessages();
    } else {
      hasUnreadDm = true;
      updateFriendNotificationBadge();
      showToast(fromInbox ? `💬 ${sender}님이 보낸 메시지가 도착해 있어요.` : `💬 ${sender}: ${payload.text}`);
    }
    return true;
  }

  if (payload.msgId && !markInboxSeen(payload.msgId)) return true;

  if (eventName === 'friend_request') {
    const fromNick = payload.from;
    if (isFriend(fromNick) || hasIncomingFriendRequest(fromNick)) return true;
    receivedFriendRequests.unshift({
      nickname: fromNick,
      avatar: payload.avatar || '🙋🏻‍♂️',
      bio: payload.bio || '',
      requestedAt: payload.requestedAt || new Date().toISOString()
    });
    saveFriendRequestsState();
    refreshPeerFriendButton();
    renderFriendsListModal();
    showToast(`📩 '${fromNick}'님이 친구 요청을 보냈어요. 상단 ★ 친구 목록에서 수락하거나 거절할 수 있어요.`);
    return true;
  }
  if (eventName === 'friend_request_accept') {
    const accepter = payload.from;
    sentFriendRequests = sentFriendRequests.filter(r => r.nickname !== accepter);
    if (!isFriend(accepter)) {
      friendsList.unshift({
        nickname: accepter,
        avatar: payload.avatar || '🙋🏻‍♂️',
        bio: payload.bio || '',
        addedAt: new Date().toISOString()
      });
    }
    saveFriendsList();
    saveFriendRequestsState();
    refreshPeerFriendButton();
    renderFriendsListModal();
    if (typeof renderGroupMembers === 'function') renderGroupMembers();
    showToast(`🎉 '${accepter}'님이 친구 요청을 수락했습니다!`);
    return true;
  }
  if (eventName === 'friend_request_reject') {
    sentFriendRequests = sentFriendRequests.filter(r => r.nickname !== payload.from);
    saveFriendRequestsState();
    refreshPeerFriendButton();
    renderFriendsListModal();
    return true;
  }
  if (eventName === 'friend_request_cancel') {
    receivedFriendRequests = receivedFriendRequests.filter(r => r.nickname !== payload.from);
    saveFriendRequestsState();
    refreshPeerFriendButton();
    renderFriendsListModal();
    return true;
  }
  if (eventName === 'friend_remove') {
    friendsList = friendsList.filter(f => f.nickname !== payload.from);
    saveFriendsList();
    refreshPeerFriendButton();
    renderFriendsListModal();
    if (typeof renderGroupMembers === 'function') renderGroupMembers();
    return true;
  }
  if (eventName === 'room_invite') {
    handleIncomingRoomInvite(payload);
    return true;
  }
  if (eventName === 'room_invite_accepted') {
    if (!payload.roomCode || !payload.accepter) return true;
    sentRoomInvites = sentRoomInvites.filter(
      i => !(i.roomCode === payload.roomCode && i.to === payload.accepter)
    );
    saveRoomInvitesState();
    const sheet = document.getElementById('room-invite-bottom-sheet');
    if (sheet && !sheet.classList.contains('hidden')) {
      renderRoomInviteFriendsList();
    }
    return true;
  }
  return true;
}

const SOCIAL_EVENT_NAMES = [
  'direct_msg', 'friend_request', 'friend_request_accept', 'friend_request_reject',
  'friend_request_cancel', 'friend_remove', 'room_invite', 'room_invite_accepted'
];

let activeSocialSyncPromise = null;
let queuedSocialSync = false;

// 친구 목록 동기화가 끝난 뒤 보관함(DM·초대)을 조회하도록 순서 보장 + 중복 호출 병합
async function syncSocialState() {
  const myNick = (currentMember.nickname || '').trim();
  if (!sb || !myNick || myNick === '게스트') return;
  if (activeSocialSyncPromise) {
    queuedSocialSync = true;
    return activeSocialSyncPromise;
  }
  activeSocialSyncPromise = (async () => {
    try {
      do {
        queuedSocialSync = false;
        const syncNick = (currentMember.nickname || '').trim();
        if (!syncNick || syncNick === '게스트') break;
        await syncFriendRequestsFromSupabase();
        if (syncNick !== (currentMember.nickname || '').trim()) {
          queuedSocialSync = true;
          continue;
        }
        await fetchPendingInboxSignals();
      } while (queuedSocialSync);
    } finally {
      activeSocialSyncPromise = null;
    }
  })();
  return activeSocialSyncPromise;
}

// 끊긴 실시간 DM 채널을 다시 구독하고 보관함까지 함께 동기화
function ensureDmChannelAndSync() {
  const myNick = (currentMember.nickname || '').trim();
  if (!sb || !myNick || myNick === '게스트') return;
  const isChannelDead = !dmChannel || (dmChannel.state && dmChannel.state !== 'joined' && dmChannel.state !== 'joining');
  if (window.__kiwiDmChannelNeedsRefresh || isChannelDead) {
    initRealtimeDmChannel();
  } else {
    syncSocialState();
  }
}

function initRealtimeDmChannel() {
  updateFriendNotificationBadge();
  if (dmChannel && sb) {
    try { sb.removeChannel(dmChannel); } catch (e) {}
  }
  dmChannel = null;
  window.__kiwiDmChannelNeedsRefresh = false;
  const myNick = (currentMember.nickname || '').trim();
  if (!sb || !myNick || myNick === '게스트') return;
  const channel = sb.channel(`y40_dm_${myNick}`);
  dmChannel = channel;
  SOCIAL_EVENT_NAMES.forEach(eventName => {
    channel.on('broadcast', { event: eventName }, ({ payload }) => {
      if (dmChannel !== channel) return;
      handleSocialEvent(eventName, payload, false);
    });
  });
  channel.subscribe((status) => {
    if (dmChannel !== channel) return;
    if (status === 'SUBSCRIBED') {
      if (window.__kiwiDmChannelNeedsRefresh) {
        window.__kiwiDmChannelNeedsRefresh = false;
        syncSocialState();
      }
    } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
      window.__kiwiDmChannelNeedsRefresh = true;
    }
  });

  if (!window.__kiwiDmNetworkListenersBound) {
    window.__kiwiDmNetworkListenersBound = true;
    const refreshSocialState = () => {
      if (!document.hidden) ensureDmChannelAndSync();
    };
    window.addEventListener('online', refreshSocialState);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) refreshSocialState();
    });
  }

  // 로그인/초기화 시 친구 목록 먼저 동기화한 뒤 오프라인 DM·초대 조회
  syncSocialState();
}

async function sendDirectMessage(event) {
  event.preventDefault();
  if (!activeDmPartner) return;
  if (!isFriend(activeDmPartner)) {
    showToast('친구 상태인 사용자에게만 1:1 메시지를 보낼 수 있어요.');
    return;
  }
  const input = document.getElementById('dm-message-input');
  if (!input) return;
  const text = input.value.trim();
  if (!text) return;
  const myNick = currentMember.nickname || '게스트';
  const partner = activeDmPartner;
  const timeStr = new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
  if (!dmMessages[partner]) dmMessages[partner] = [];
  dmMessages[partner].push({
    sender: myNick,
    text,
    time: timeStr
  });
  dmMessages[partner] = dmMessages[partner].slice(-200);
  safeSetLocalStorage('y40_dm_messages', JSON.stringify(dmMessages));
  input.value = '';
  renderDmChatMessages();
  sendRealtimeSocialSignal(partner, 'direct_msg', {
    from: myNick,
    to: partner,
    avatar: getEncodedAvatarValue(),
    text,
    time: timeStr
  });
}

async function addFriendByNicknameInput() {
  const input = document.getElementById('direct-add-friend-input');
  if (!input) return;
  const nick = input.value.trim();
  if (!nick) { showToast('친구 요청을 보낼 닉네임을 입력해 주세요!'); return; }
  if (nick === currentMember.nickname) { showToast('본인에게는 친구 요청을 보낼 수 없습니다.'); return; }
  if (isGuestNickname(nick)) { showToast('게스트(유동) 사용자에게는 친구 요청을 보낼 수 없어요.'); return; }
  if (isFriend(nick)) { showToast('이미 친구 목록에 등록된 사용자입니다.'); return; }
  let foundAvatar = '🙋🏻‍♂️';
  let foundBio = '';
  const inRoom = membersList.find(m => m.nickname === nick);
  if (inRoom) {
    foundAvatar = inRoom.avatar || '🙋🏻‍♂️';
    foundBio = inRoom.status_text || '';
  } else if (sb) {
    // ★ 존재하지 않는 닉네임에는 요청을 보내지 않음
    const { data: dcUser, error } = await sb.from('dc_users').select('nickname, avatar, photo_url, bio').eq('nickname', nick).maybeSingle();
    if (error) {
      showToast('⚠️ 닉네임을 확인하지 못했습니다. 네트워크 상태를 확인해 주세요.');
      return;
    }
    if (!dcUser) {
      showToast(`🔍 '${nick}' 닉네임의 사용자를 찾을 수 없어요. 철자를 확인해 주세요.`);
      return;
    }
    const safePhoto = sanitizeImageSrc(dcUser.photo_url);
    foundAvatar = safePhoto ? `IMG:${safePhoto}` : (dcUser.avatar || '🙋🏻‍♂️');
    foundBio = dcUser.bio || '';
  }
  input.value = '';
  await sendFriendRequest(nick, foundAvatar, foundBio);
}

async function removeFriendByNickname(nick) {
  const myNick = (currentMember.nickname || '').trim();
  friendsList = friendsList.filter(f => f.nickname !== nick);
  saveFriendsList();
  // ★ 서버의 친구 요청(accepted) 기록까지 지워야 다음 동기화 때 친구가 자동으로 되살아나지 않음
  if (sb && myNick) {
    try {
      await sb.from('friend_requests').delete().eq('from_nickname', myNick).eq('to_nickname', nick);
      await sb.from('friend_requests').delete().eq('from_nickname', nick).eq('to_nickname', myNick);
    } catch (e) {}
  }
  sendRealtimeSocialSignal(nick, 'friend_remove', {
    from: myNick,
    to: nick
  });
  refreshPeerFriendButton();
  renderFriendsListModal();
  if (typeof renderGroupMembers === 'function') renderGroupMembers();
  showToast(`🗑️ '${nick}'님을 친구 목록에서 삭제했습니다.`);
}

// ================= F. 실시간 현황 그룹 초대 UX (보내는 사람 / 받는 사람 / 예외 처리) =================
let inviteSheetFilterMode = 'all';

function openRoomInviteBottomSheet() {
  if (isInLobbyHome || !currentGroup?.code) {
    if (typeof openInviteJoinModal === 'function') openInviteJoinModal();
    return;
  }
  selectedInviteFriendNicks.clear();
  inviteSheetFilterMode = 'all';
  document.querySelectorAll('.invite-filter-btn').forEach((el, idx) => {
    el.className = idx === 0
      ? 'invite-filter-btn px-2.5 py-1 rounded-full text-[11px] font-extrabold bg-[#1E3E18] text-white transition'
      : 'invite-filter-btn px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#EBF6DC] text-[#496240] hover:text-[#1E3E18] transition';
  });
  const codeEl = document.getElementById('invite-sheet-room-code');
  if (codeEl) codeEl.textContent = currentGroup.code;
  renderRoomInviteFriendsList();
  document.getElementById('room-invite-bottom-sheet')?.classList.remove('hidden');
  maybeRequestNotificationPermission();
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

// 이번에 더 초대할 수 있는 인원 = 정원 - 현재 인원
function getRemainingInviteSlots() {
  return Math.max(0, getMaxRoomCapacity(currentGroup) - membersList.length);
}

function closeRoomInviteBottomSheet() {
  document.getElementById('room-invite-bottom-sheet')?.classList.add('hidden');
}

function setInviteSheetFilter(mode, btn) {
  inviteSheetFilterMode = mode;
  document.querySelectorAll('.invite-filter-btn').forEach(el => {
    el.className = 'invite-filter-btn px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#EBF6DC] text-[#496240] hover:text-[#1E3E18] transition';
  });
  if (btn) {
    btn.className = 'invite-filter-btn px-2.5 py-1 rounded-full text-[11px] font-extrabold bg-[#1E3E18] text-white transition';
  }
  renderRoomInviteFriendsList();
}

function getInviteFriendStatusItems() {
  const maxCap = getMaxRoomCapacity(currentGroup);
  const roomFull = membersList.length >= maxCap;
  return friendsList.map(f => {
    const cleanNick = (f.nickname || '').trim();
    const alreadyMember = membersList.some(m => (m.nickname || '').trim() === cleanNick);
    const pendingInvite = sentRoomInvites.find(
      inv => inv.roomCode === currentGroup.code && inv.to === cleanNick && inv.status === 'pending' && !isRoomInviteExpired(inv)
    );
    const cooldownMs = getInviteCooldownRemainingMs(currentGroup.code, cleanNick);
    const isDisabled = alreadyMember || Boolean(pendingInvite) || cooldownMs > 0 || roomFull;
    return { friend: f, alreadyMember, pendingInvite, cooldownMs, roomFull, isDisabled };
  });
}

function selectAllAvailableInviteFriends() {
  const items = getInviteFriendStatusItems().filter(i => !i.isDisabled);
  if (items.length === 0) {
    showToast('현재 초대 가능한 친구가 없습니다.');
    return;
  }
  const slots = getRemainingInviteSlots();
  selectedInviteFriendNicks.clear();
  items.slice(0, slots).forEach(i => selectedInviteFriendNicks.add(i.friend.nickname));
  if (items.length > slots) {
    showToast(`👥 남은 정원이 ${slots}명이라 ${slots}명까지만 선택했어요.`);
  }
  renderRoomInviteFriendsList();
}

function renderRoomInviteFriendsList() {
  const container = document.getElementById('invite-sheet-friends-list');
  const sendBtn = document.getElementById('send-batch-invite-btn');
  const capInfo = document.getElementById('invite-sheet-capacity-info');
  if (!container) return;

  const maxCap = getMaxRoomCapacity(currentGroup);
  if (capInfo) {
    capInfo.textContent = `현재 인원 ${membersList.length}/${maxCap}명${maxCap === 6 ? ' (PLUS)' : ''} · 여러 명을 선택해 한 번에 초대하세요`;
  }

  if (friendsList.length === 0) {
    container.innerHTML = `
      <div class="text-center py-8 bg-[#F6FAF0] rounded-2xl border border-dashed border-black/15 space-y-1.5">
        <p class="text-xs font-extrabold text-[#496240]">초대할 수 있는 친구가 아직 없습니다</p>
        <p class="text-[11px] text-[#7C9172]">상단 ★ 친구 목록에서 먼저 친구를 추가해 보세요!</p>
      </div>
    `;
    if (sendBtn) {
      sendBtn.disabled = true;
      sendBtn.textContent = '선택한 친구 초대 보내기 (0명)';
    }
    return;
  }

  const allItems = getInviteFriendStatusItems();
  const visibleItems = inviteSheetFilterMode === 'available'
    ? allItems.filter(i => !i.isDisabled)
    : allItems;

  if (visibleItems.length === 0) {
    container.innerHTML = `
      <div class="text-center py-7 bg-[#F6FAF0] rounded-2xl border border-dashed border-black/15 space-y-1">
        <p class="text-xs font-extrabold text-[#496240]">현재 바로 초대 가능한 친구가 없습니다</p>
        <p class="text-[11px] text-[#7C9172]">이미 참여 중이거나 수락 대기 중인 친구만 있습니다.</p>
      </div>
    `;
  } else {
    container.innerHTML = visibleItems.map(({ friend, alreadyMember, pendingInvite, cooldownMs, roomFull, isDisabled }) => {
      const nick = friend.nickname;
      const checked = selectedInviteFriendNicks.has(nick);
      const safeNickArg = escapeInlineArg(nick);
      let statusControlHtml = '';

      if (alreadyMember) {
        statusControlHtml = `<span class="text-[10px] font-extrabold bg-[#EBF6DC] text-[#1E3E18] px-2.5 py-1 rounded-full">참여 중</span>`;
      } else if (pendingInvite) {
        statusControlHtml = `<span class="text-[10px] font-extrabold bg-amber-100 text-amber-800 px-2.5 py-1 rounded-full">수락 대기 중</span>`;
      } else if (cooldownMs > 0) {
        const remainMin = Math.ceil(cooldownMs / 60000);
        statusControlHtml = `<span class="text-[10px] font-bold bg-neutral-200 text-[#496240] px-2.5 py-1 rounded-full">${remainMin}분 후 재전송</span>`;
      } else if (roomFull) {
        statusControlHtml = `<span class="text-[10px] font-bold bg-rose-100 text-rose-700 px-2.5 py-1 rounded-full">정원 마감</span>`;
      } else {
        statusControlHtml = `<input type="checkbox" ${checked ? 'checked' : ''} onchange="toggleInviteFriendSelection('${safeNickArg}')" class="w-4 h-4 rounded accent-[#327D1A] cursor-pointer" />`;
      }

      return `
        <label class="p-3 rounded-2xl border ${isDisabled ? 'bg-neutral-50 border-black/[0.05] opacity-65 cursor-not-allowed' : (checked ? 'bg-[#327D1A]/[0.08] border-[#327D1A]/40 cursor-pointer' : 'bg-[#F6FAF0] hover:bg-[#EBF6DC] border-black/[0.08] cursor-pointer')} flex items-center justify-between gap-2.5 transition">
          <div class="flex items-center gap-2.5 min-w-0 flex-1">
            ${renderAvatarBadgeHtml(friend.avatar, 'w-9 h-9 text-base')}
            <div class="min-w-0">
              <p class="text-xs font-extrabold text-[#1E3E18] truncate">${escapeHtml(nick)}</p>
              <p class="text-[10.5px] text-[#496240] leading-snug break-keep line-clamp-2">${escapeHtml(friend.bio || '함께 실시간 루틴 도전하기')}</p>
            </div>
          </div>
          <div class="shrink-0">${statusControlHtml}</div>
        </label>
      `;
    }).join('');
  }

  if (sendBtn) {
    const slots = getRemainingInviteSlots();
    sendBtn.disabled = selectedInviteFriendNicks.size === 0 || slots === 0 || selectedInviteFriendNicks.size > slots;
    sendBtn.textContent = `선택한 친구 초대 보내기 (${selectedInviteFriendNicks.size}/${slots}명)`;
  }
}

function toggleInviteFriendSelection(nick) {
  if (selectedInviteFriendNicks.has(nick)) {
    selectedInviteFriendNicks.delete(nick);
  } else {
    const slots = getRemainingInviteSlots();
    if (selectedInviteFriendNicks.size >= slots) {
      showToast(`🚫 남은 정원이 ${slots}명이라 더 선택할 수 없어요.`);
      renderRoomInviteFriendsList();
      return;
    }
    selectedInviteFriendNicks.add(nick);
  }
  renderRoomInviteFriendsList();
}

async function sendBatchRoomInvites() {
  const myNick = (currentMember.nickname || '').trim();
  if (!myNick || myNick === '게스트') {
    showToast('닉네임을 설정한 뒤 친구에게 초대를 보낼 수 있어요!');
    return;
  }
  if (selectedInviteFriendNicks.size === 0) return;

  const maxCap = getMaxRoomCapacity(currentGroup);
  const slots = getRemainingInviteSlots();
  if (slots <= 0) {
    showToast(`🚫 정원 마감! 현재 방 인원이 최대 ${maxCap}명에 도달했습니다.`);
    return;
  }

  // ★ 남은 정원보다 많이 보내지 않도록 차단
  const targets = Array.from(selectedInviteFriendNicks).slice(0, slots);
  if (selectedInviteFriendNicks.size > slots) {
    showToast(`👥 남은 정원(${slots}명)만큼만 초대를 보냅니다.`);
  }
  const now = Date.now();
  const expiresAt = new Date(now + ROOM_INVITE_TTL_MS).toISOString();
  let sentCount = 0;

  for (const targetNick of targets) {
    if (membersList.some(m => (m.nickname || '').trim() === targetNick)) continue;
    if (getInviteCooldownRemainingMs(currentGroup.code, targetNick) > 0) continue;

    const invitePayload = {
      id: `inv_${now}_${Math.random().toString(36).slice(2, 7)}`,
      from: myNick,
      fromAvatar: getEncodedAvatarValue(),
      to: targetNick,
      roomCode: currentGroup.code,
      roomName: currentGroup.name,
      roomAvatar: currentGroup.avatar || '🥝',
      routineMode: currentGroup.routineMode || 'PERSONAL_SHARE',
      status: 'pending',
      createdAt: new Date(now).toISOString(),
      expiresAt
    };

    sentRoomInvites = sentRoomInvites.filter(
      i => !(i.roomCode === currentGroup.code && i.to === targetNick)
    );
    sentRoomInvites.unshift(invitePayload);
    roomInviteCooldowns[`${currentGroup.code}:${targetNick}`] = now;

    sendRealtimeSocialSignal(targetNick, 'room_invite', invitePayload);
    sentCount++;
  }

  selectedInviteFriendNicks.clear();
  saveRoomInvitesState();
  closeRoomInviteBottomSheet();

  if (sentCount > 0) {
    showToast(`📩 ${sentCount}명의 친구에게 [${currentGroup.name}] 실시간 초대를 보냈습니다!`);
  } else {
    showToast('재전송 제한 시간(5분) 이내이거나 이미 참여 중인 친구입니다.');
  }
}

function handleIncomingRoomInvite(payload) {
  if (!payload || (payload.to || '').trim() !== (currentMember.nickname || '').trim()) return;
  if (isRoomInviteExpired(payload)) return;

  receivedRoomInvites = receivedRoomInvites.filter(i => i.id !== payload.id);
  receivedRoomInvites.unshift({ ...payload, status: 'pending' });
  saveRoomInvitesState();

  const modeLabel = payload.routineMode === 'FIXED_GROUP' ? '고정 루틴방' : '실시간 루틴방';
  const contextMsg = `📩 ${payload.from}님이 [${payload.roomName}](${modeLabel})에 초대했습니다!`;

  // 권한 요청은 사용자 동작 시점(친구 목록·초대 시트 열기)에만 하고, 여기서는 허용된 경우에만 알림 표시
  if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
    try {
      new Notification('키위루틴 실시간 현황 초대', { body: contextMsg });
    } catch (e) {}
  } else {
    showToast(contextMsg);
  }

  renderReceivedRoomInvitesList();
  renderFriendsListModal();
}

function openReceivedRoomInvitesModal() {
  renderReceivedRoomInvitesList();
  document.getElementById('received-room-invites-modal')?.classList.remove('hidden');
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function closeReceivedRoomInvitesModal() {
  document.getElementById('received-room-invites-modal')?.classList.add('hidden');
}

function renderReceivedRoomInvitesList() {
  const container = document.getElementById('received-room-invites-list');
  const countEl = document.getElementById('received-invites-modal-count');
  if (countEl) countEl.textContent = `${receivedRoomInvites.length}건`;
  if (!container) return;

  if (receivedRoomInvites.length === 0) {
    container.innerHTML = `
      <div class="text-center py-10 bg-[#F6FAF0] rounded-2xl border border-dashed border-black/15 space-y-1">
        <p class="text-xs font-extrabold text-[#496240]">받은 실시간 현황 초대가 없습니다</p>
        <p class="text-[11px] text-[#7C9172]">친구가 그룹 방으로 초대하면 이곳에 바로 표시됩니다.</p>
      </div>
    `;
    return;
  }

  container.innerHTML = receivedRoomInvites.map(inv => {
    const expired = isRoomInviteExpired(inv);
    const modeText = inv.routineMode === 'FIXED_GROUP' ? '🔒 그룹 고정 스케줄' : '👤 개인 스케줄 공유';
    const timeText = inv.createdAt
      ? new Date(inv.createdAt).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })
      : '';
    const safeInvId = escapeInlineArg(inv.id);

    return `
      <div class="p-3.5 rounded-2xl border ${expired ? 'bg-neutral-50 border-black/[0.06] opacity-70' : 'bg-[#F6FAF0] border-black/[0.08]'} space-y-2.5">
        <div class="flex items-start gap-2.5">
          ${renderAvatarBadgeHtml(inv.fromAvatar, 'w-10 h-10 text-base')}
          <div class="min-w-0 flex-1">
            <p class="text-xs font-extrabold text-[#1E3E18] leading-snug">
              <span class="text-[#327D1A]">${escapeHtml(inv.from)}</span>님이 <span class="underline">[${escapeHtml(inv.roomName)}]</span> 실시간 현황에 초대했습니다
            </p>
            <p class="text-[10px] text-[#496240] mt-0.5">
              ${modeText} · 코드 <span class="font-mono font-bold">${escapeHtml(inv.roomCode)}</span> ${timeText ? `· ${escapeHtml(timeText)}` : ''}
            </p>
          </div>
        </div>
        ${expired
          ? `<div class="flex items-center justify-between pt-1 border-t border-black/[0.06]">
               <span class="text-[11px] font-extrabold text-rose-600">⏰ 이미 종료되었거나 만료된 현황입니다</span>
               <button type="button" onclick="declineRoomInvite('${safeInvId}', true)" class="px-2.5 py-1 bg-[#EBF6DC] hover:bg-[#DCEFC4] border border-[#C8E2AA] text-[#1E3E18] text-[10px] font-bold rounded-lg transition">목록에서 지우기</button>
             </div>`
          : `<div class="grid grid-cols-2 gap-2 pt-0.5">
               <button type="button" onclick="declineRoomInvite('${safeInvId}')" class="py-2 bg-white hover:bg-[#EBF6DC] border border-[#C8E2AA] text-[#496240] font-bold text-xs rounded-xl transition">
                 거절
               </button>
               <button type="button" onclick="acceptRoomInvite('${safeInvId}')" class="accent-btn py-2 font-extrabold text-xs rounded-xl">
                 수락하고 입장 🚀
               </button>
             </div>`
        }
      </div>
    `;
  }).join('');
}

let acceptingRoomInviteId = null;

async function acceptRoomInvite(inviteId) {
  const inv = receivedRoomInvites.find(i => i.id === inviteId);
  if (!inv || acceptingRoomInviteId) return;

  const dropInvite = () => {
    receivedRoomInvites = receivedRoomInvites.filter(i => i.id !== inviteId);
    saveRoomInvitesState();
    renderReceivedRoomInvitesList();
    renderFriendsListModal();
  };

  // 예외 1: 초대 유효시간(24시간) 만료 검증
  if (isRoomInviteExpired(inv)) {
    dropInvite();
    showToast('⏰ 이미 종료된 현황입니다. (초대 유효시간 만료)');
    return;
  }

  acceptingRoomInviteId = inviteId;
  try {
    // 예외 2: 수락 시점 기준 방 유효성, 강퇴 차단 여부 및 최대 정원 초과 실시간 검증
    if (sb) {
      let targetGroup = null;
      try {
        const { data, error } = await sb.from('groups').select('*').eq('invite_code', inv.roomCode).maybeSingle();
        if (error) throw error;
        targetGroup = data;
      } catch (e) {
        // 네트워크 오류: 초대는 지우지 않고 다시 시도할 수 있게 둠
        showToast('⚠️ 네트워크 오류로 초대를 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.');
        return;
      }
      if (!targetGroup) {
        dropInvite();
        showToast('🚫 이미 종료된 현황입니다. (존재하지 않는 그룹 방)');
        return;
      }
      const kickedList = Array.isArray(targetGroup.kicked_users) ? targetGroup.kicked_users : [];
      if (kickedList.includes((currentMember.nickname || '').trim())) {
        dropInvite();
        showToast('🚫 방장에 의해 내보내기 처리되어 재입장이 차단된 방입니다.');
        return;
      }
      if (typeof checkRoomCapacityAvailable === 'function') {
        const capCheck = await checkRoomCapacityAvailable(targetGroup, currentMember.nickname);
        if (!capCheck.allowed) {
          showToast(capCheck.reason);
          return;
        }
      }
    }

    let joined = false;
    try {
      joined = typeof joinGroupWithCode === 'function' ? (await joinGroupWithCode(inv.roomCode)) !== false : false;
    } catch (e) {
      console.warn('초대 수락 입장 오류:', e);
      joined = false;
    }
    if (!joined) {
      showToast('⚠️ 방 입장에 실패했습니다. 초대는 그대로 남겨둘게요. 다시 시도해 주세요.');
      return;
    }

    // 입장에 성공한 뒤에만 초대를 정리하고 보낸 사람에게 수락 알림
    dropInvite();
    closeReceivedRoomInvitesModal();
    closeFriendsListModal();
    sendRealtimeSocialSignal(inv.from, 'room_invite_accepted', {
      from: currentMember.nickname,
      to: inv.from,
      roomCode: inv.roomCode,
      accepter: currentMember.nickname
    });
  } finally {
    acceptingRoomInviteId = null;
  }
}

function declineRoomInvite(inviteId, silent = false) {
  receivedRoomInvites = receivedRoomInvites.filter(i => i.id !== inviteId);
  saveRoomInvitesState();
  renderReceivedRoomInvitesList();
  renderFriendsListModal();
  if (!silent) {
    showToast('초대를 거절했습니다. (상대방에게 별도 알림이 가지 않습니다)');
  }
}

if (typeof updateRoomInviteBadges === 'function') {
  updateRoomInviteBadges();
}
