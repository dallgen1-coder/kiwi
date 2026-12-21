    // ================= 5. 탐색·설계 탭 (무료 / 유료 루틴 마켓) =================
    function renderMarketList(cat = 'all') {
      currentMarketCat = cat;
      const container = document.getElementById('market-list-container');
      if (!container) return;
      let items = marketItems;
      if (cat === 'free') items = marketItems.filter(m => !m.isPaid);
      else if (cat === 'paid') items = marketItems.filter(m => m.isPaid);
      else if (cat !== 'all') items = marketItems.filter(m => m.category === cat);
      container.innerHTML = items.map(item => {
        const locked = item.isPaid && !isPlusMember;
        const safeIdArg = escapeInlineArg(item.id);
        const badgeStyle = item.isPaid
          ? 'bg-[#1E3E18] text-[#BEF264]'
          : 'bg-[#EBF6DC] text-[#1E3E18]';
        const btnHtml = locked
          ? `<button onclick="importRoutineToToday('${safeIdArg}')" class="accent-btn w-full py-2.5 text-xs font-extrabold rounded-xl flex items-center justify-center gap-1.5">🔒 PLUS 멤버십으로 잠금 해제 후 가져오기</button>`
          : `<button onclick="importRoutineToToday('${safeIdArg}')" class="primary-dark-btn w-full py-2.5 text-xs font-extrabold rounded-xl">${item.isPaid ? '👑 PLUS 혜택으로 내 루틴에 추가하기' : '내 루틴에 추가하기'}</button>`;
        return `
          <div class="surface-card rounded-2xl p-4 space-y-2.5 ${item.isPaid ? 'border-[#1E3E18]/20' : ''}">
            <div class="flex items-center justify-between gap-2">
              <span class="text-[11px] font-extrabold ${badgeStyle} px-2.5 py-0.5 rounded-full">${escapeHtml(item.badge)}</span>
              <span class="text-xs font-extrabold text-[#327D1A] tabular-nums">평균 달성률 ${escapeHtml(item.rate)}</span>
            </div>
            <h3 class="text-sm font-extrabold text-[#1E3E18]">${escapeHtml(item.title)}</h3>
            <div class="bg-[#F6FAF0] rounded-xl p-2.5 space-y-1 border border-black/[0.05]">${item.preview.map(p => `<p class="text-xs text-[#496240]">• ${escapeHtml(p)}</p>`).join('')}</div>
            ${btnHtml}
          </div>
        `;
      }).join('');
    }
    function filterMarket(cat) {
      document.querySelectorAll('.market-cat-btn').forEach(btn => {
        const isSelected = btn.dataset.cat === cat;
        btn.setAttribute('aria-pressed', String(isSelected));
        if (isSelected) {
          btn.className = 'market-cat-btn px-3 py-1.5 rounded-full text-xs font-extrabold bg-[#1E3E18] text-white shrink-0 transition';
        } else if (btn.dataset.cat === 'paid') {
          btn.className = 'market-cat-btn px-3 py-1.5 rounded-full text-xs font-extrabold bg-white text-[#1B500B] border border-[#266B12]/45 shrink-0 transition';
        } else {
          btn.className = 'market-cat-btn px-3 py-1.5 rounded-full text-xs font-bold bg-white text-[#1E3E18] border border-[#B5D294] shrink-0 transition';
        }
      });
      renderMarketList(cat);
    }
    let importConflictState = null;

    function openImportModeModal(sourceTitle, tasks) {
      if (!Array.isArray(tasks) || tasks.length === 0) return;
      pendingImportPayload = { sourceTitle, tasks };
      const titleEl = document.getElementById('import-modal-title');
      const descEl = document.getElementById('import-modal-desc');
      const subEl = document.getElementById('import-append-subdesc');
      const modalEl = document.getElementById('import-mode-modal');
      if (titleEl) titleEl.textContent = `'${sourceTitle}' (${tasks.length}개 루틴)`;
      if (descEl) {
        // 가져온 루틴은 항상 '내 개인 루틴'에 저장됨 → 고정 루틴 방에서는 저장 위치를 명확히 안내
        descEl.textContent = isViewingFixedGroupRoom()
          ? `지금은 방장 고정 루틴 방이라, 가져온 루틴은 🏠 홈의 내 개인 루틴(현재 ${routines.length}개)에 저장됩니다. 기존 목록 뒤에 추가할까요, 비우고 새로 교체할까요?`
          : `현재 ${routines.length}개의 개인 루틴을 사용 중입니다. 기존 목록 뒤에 추가할까요, 비우고 새로 교체할까요?`;
      }
      if (subEl) {
        subEl.textContent = isPlusMember
          ? 'PLUS 무제한 혜택으로 기존 루틴 뒤에 제한 없이 추가'
          : '기존 루틴과 연속 기록을 유지한 채 빈 슬롯(최대 5개)에 추가';
      }
      if (modalEl) modalEl.classList.remove('hidden');
    }
    function closeImportModeModal() {
      pendingImportPayload = null;
      const modalEl = document.getElementById('import-mode-modal');
      if (modalEl) modalEl.classList.add('hidden');
    }

    function normalizeImportDays(days) {
      return (Array.isArray(days) && days.length > 0) ? [...days] : [...ALL_WEEKDAYS];
    }

    function findImportConflicts(task, pool) {
      const hits = [];
      for (const other of pool) {
        if (!other || other === task) continue;
        if (other.idx !== undefined && task.idx !== undefined && other.idx === task.idx) continue;
        if (!shareAnyWeekday(task.days, other.days)) continue;
        const overlapMins = getTimeOverlapMinutes(task.time, other.time);
        if (overlapMins > 0) {
          hits.push({
            title: other.title || '기존 루틴',
            time: other.time || '',
            overlapMins,
            source: other.importSource === 'new' ? 'new' : 'existing'
          });
        }
      }
      return hits;
    }

    function describeImportConflict(hit) {
      if (!hit) return '';
      const who = hit.source === 'new' ? '함께 가져오는 루틴' : '기존 루틴';
      return `${who} '${hit.title}'(${hit.time || '시간 지정'})과 ${hit.overlapMins}분 겹침`;
    }

    // 추천 시간: 원래 시각에서 가까운 순서(+15, -15, +30, -30 …)로, 생활 시간대(05:00~24:00) 안에서만 탐색
    function suggestNonOverlappingTime(task, pool) {
      const parsed = parseRoutineStartEndMinutes(task.time);
      const hasRange = String(task.time || '').includes('~');
      const duration = parsed.duration;
      const step = 15;
      const DAY_START = 5 * 60;
      const DAY_END = 24 * 60;
      for (let i = 1; i <= 76; i++) {
        for (const dir of [1, -1]) {
          const candStart = parsed.start + dir * i * step;
          const candEnd = candStart + duration;
          if (candStart < DAY_START || candEnd > DAY_END) continue;
          const candStr = hasRange
            ? `${formatMinutesToHHMM(candStart)} ~ ${formatMinutesToHHMM(candEnd)}`
            : formatMinutesToHHMM(candStart);
          if (findImportConflicts({ ...task, time: candStr }, pool).length === 0) {
            return candStr;
          }
        }
      }
      return task.time || '09:00';
    }

    function buildImportRoutineRecord(t, idx) {
      return {
        id: Date.now() + idx * 7 + Math.floor(Math.random() * 1000),
        title: t.title,
        time: t.time || '09:00',
        days: normalizeImportDays(t.days),
        type: t.type || 'check',
        completed: false,
        restProtected: false,
        completedDate: null,
        streak: 0,
        lastDoneDate: null
      };
    }

    function commitImportedRoutines(sourceTitle, mode, selectedTasks) {
      if (mode === 'replace') {
        routines = sortRoutinesByTime(selectedTasks.map((t, idx) => buildImportRoutineRecord(t, idx)));
      } else {
        routines = sortRoutinesByTime([...routines, ...selectedTasks.map((t, idx) => buildImportRoutineRecord(t, idx))]);
      }
      safeSetLocalStorage('y40_routines', JSON.stringify(routines));
      if (typeof saveAccountToLocalRegistry === 'function') saveAccountToLocalRegistry();
      renderTodayRoutines();
      switchTab('today');
      const placeHint = isViewingFixedGroupRoom() ? ' (🏠 홈의 내 개인 루틴에서 확인할 수 있어요)' : '';
      if (mode === 'replace') {
        showToast(`🔄 기존 루틴을 비우고 '${sourceTitle}' ${selectedTasks.length}개로 시간순 교체했습니다!${placeHint}`);
      } else {
        showToast(`➕ '${sourceTitle}' 루틴 ${selectedTasks.length}개가 시간순으로 추가되었습니다!${placeHint}`);
      }
    }

    function buildImportConflictDraft(sourceTitle, mode, tasks) {
      const maxLimit = getMaxRoutinesLimit();
      const basePool = mode === 'replace' ? [] : routines.map(r => ({ ...r, importSource: 'existing' }));
      const availableSlots = Number.isFinite(maxLimit)
        ? Math.max(0, maxLimit - basePool.length)
        : Infinity;
      const acceptedPool = [...basePool];
      let usedSlots = 0;

      const items = tasks.map((t, idx) => {
        const origTime = t.time || '09:00';
        const days = normalizeImportDays(t.days);
        const normTask = { title: t.title, time: origTime, days, type: t.type || 'check' };
        const conflicts = findImportConflicts(normTask, acceptedPool);
        const hasConflict = conflicts.length > 0;
        const suggestedTime = hasConflict ? suggestNonOverlappingTime(normTask, acceptedPool) : origTime;
        const finalTime = hasConflict ? suggestedTime : origTime;
        const withinSlot = usedSlots < availableSlots;
        if (withinSlot) {
          usedSlots++;
          acceptedPool.push({ ...normTask, time: finalTime, idx, importSource: 'new' });
        }
        return {
          idx,
          title: normTask.title,
          type: normTask.type,
          days,
          origTime,
          time: finalTime,
          suggestedTime,
          hasConflict,
          conflictReason: hasConflict ? describeImportConflict(conflicts[0]) : '',
          include: withinSlot,
          overLimitInitially: !withinSlot
        };
      });

      const conflictCount = items.filter(it => it.hasConflict).length;
      const limitOverflowCount = Math.max(0, tasks.length - (Number.isFinite(availableSlots) ? availableSlots : tasks.length));

      return {
        sourceTitle,
        mode,
        maxLimit,
        baseCount: basePool.length,
        availableSlots,
        conflictCount,
        limitOverflowCount,
        removeExistingIds: [],
        items
      };
    }

    // 칸이 부족할 때 기존 루틴을 비우면 그만큼 추가 가능 칸이 늘어남
    function getImportSlots(state) {
      if (!Number.isFinite(state.maxLimit)) return Infinity;
      if (state.mode === 'replace') return state.maxLimit;
      return Math.max(0, state.maxLimit - (state.baseCount - state.removeExistingIds.length));
    }

    function getImportBasePool(state) {
      if (state.mode === 'replace') return [];
      const removed = new Set(state.removeExistingIds.map(String));
      return routines
        .filter(r => !removed.has(String(r.id)))
        .map(r => ({ ...r, importSource: 'existing' }));
    }

    function toggleImportExistingRemoval(routineId) {
      if (!importConflictState) return;
      const key = String(routineId);
      const list = importConflictState.removeExistingIds.map(String);
      importConflictState.removeExistingIds = list.includes(key) ? list.filter(id => id !== key) : [...list, key];
      // 칸이 늘어나면 한도 때문에 빠져 있던 루틴을 순서대로 다시 포함
      const slots = getImportSlots(importConflictState);
      let selected = importConflictState.items.filter(it => it.include).length;
      importConflictState.items.forEach(it => {
        if (!it.include && it.overLimitInitially && selected < slots) {
          it.include = true;
          selected++;
        }
      });
      renderImportConflictModalState();
    }

    function renderImportExistingSection(state) {
      const box = document.getElementById('import-conflict-existing');
      if (!box) return;
      const show = state.mode === 'append' && Number.isFinite(state.maxLimit) && routines.length > 0
        && (state.limitOverflowCount > 0 || state.removeExistingIds.length > 0);
      box.classList.toggle('hidden', !show);
      if (!show) return;
      const removed = new Set(state.removeExistingIds.map(String));
      box.innerHTML = `
        <div class="space-y-0.5">
          <p class="text-[12px] font-extrabold text-[#142F10]">🧺 칸이 부족해요 · 비울 기존 루틴 선택</p>
          <p class="text-[11px] text-[#2B4724] leading-snug break-keep text-pretty">무료 플랜은 루틴 ${state.maxLimit}개까지예요. 비울 루틴을 고르면 그 자리에 새 루틴이 들어갑니다. <button type="button" onclick="openPlusUpsellModal('루틴 개수 제한 없이 쓰기', 'PLUS(월 1,900원)를 구독하면 기존 루틴을 지우지 않고 무제한으로 추가할 수 있어요.')" class="font-extrabold text-[#266B12] underline">PLUS로 무제한</button></p>
        </div>
        <div class="space-y-1">
          ${routines.map(r => `
            <label class="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl border ${removed.has(String(r.id)) ? 'bg-rose-50 border-rose-200' : 'bg-white border-black/[0.08]'} cursor-pointer">
              <span class="min-w-0">
                <span class="block text-[12px] font-extrabold leading-snug break-keep ${removed.has(String(r.id)) ? 'line-through text-[#7C9172]' : 'text-[#142F10]'}">${escapeHtml(r.title)}</span>
                <span class="block text-[10.5px] font-mono text-[#4E6445]">${escapeHtml(r.time || '')}</span>
              </span>
              <span class="flex items-center gap-1 shrink-0 text-[10.5px] font-extrabold ${removed.has(String(r.id)) ? 'text-rose-700' : 'text-[#4E6445]'}">
                ${removed.has(String(r.id)) ? '비우기' : '유지'}
                <input type="checkbox" ${removed.has(String(r.id)) ? 'checked' : ''} onchange="toggleImportExistingRemoval('${escapeInlineArg(String(r.id))}')" class="w-4 h-4 accent-rose-600" />
              </span>
            </label>
          `).join('')}
        </div>
      `;
    }

    function openImportConflictModal(state) {
      importConflictState = state;
      const modalEl = document.getElementById('import-conflict-modal');
      if (!modalEl) {
        const fallback = state.items.filter(it => it.include).slice(0, getImportSlots(state));
        commitImportedRoutines(state.sourceTitle, state.mode, fallback);
        return;
      }
      const applyBtn = document.getElementById('import-conflict-apply-btn');
      if (applyBtn) {
        applyBtn.textContent = state.mode === 'replace' ? '수정안대로 교체' : '수정안대로 추가';
      }
      renderImportConflictModalState();
      modalEl.classList.remove('hidden');
    }

    function closeImportConflictModal() {
      importConflictState = null;
      const modalEl = document.getElementById('import-conflict-modal');
      if (modalEl) modalEl.classList.add('hidden');
    }

    function toggleImportConflictItem(idx) {
      if (!importConflictState || !importConflictState.items[idx]) return;
      const state = importConflictState;
      const item = state.items[idx];
      if (!item.include && Number.isFinite(getImportSlots(state))) {
        const selectedCount = state.items.filter(it => it.include).length;
        if (selectedCount >= getImportSlots(state)) {
          // 한도 초과 항목을 다시 켤 때는 다른 항목을 해제하거나 기존 루틴을 비워야 함
          showToast(`칸이 부족해요. 다른 루틴을 해제하거나 위에서 기존 루틴을 비워 주세요. (최대 ${state.maxLimit}개)`);
          renderImportConflictModalState();
          return;
        }
      }
      item.include = !item.include;
      renderImportConflictModalState();
    }

    function toggleImportConflictTimeChoice(idx, useSuggested) {
      if (!importConflictState || !importConflictState.items[idx]) return;
      const item = importConflictState.items[idx];
      item.time = useSuggested ? item.suggestedTime : item.origTime;
      renderImportConflictModalState();
    }

    function updateImportConflictCustomTime(idx, side, value) {
      if (!importConflictState || !importConflictState.items[idx] || !value) return;
      const item = importConflictState.items[idx];
      const hasRange = String(item.origTime || '').includes('~') || String(item.time || '').includes('~');
      const curParsed = parseRoutineStartEndMinutes(item.time);
      const curStartStr = formatMinutesToHHMM(curParsed.start);
      const curEndStr = formatMinutesToHHMM(curParsed.end);
      if (!/^\d{1,2}:\d{2}$/.test(value)) return;
      if (side === 'start') {
        if (hasRange) {
          const [sh, sm] = value.split(':').map(Number);
          const newStart = (sh || 0) * 60 + (sm || 0);
          const newEnd = newStart + curParsed.duration;
          item.time = `${formatMinutesToHHMM(newStart)} ~ ${formatMinutesToHHMM(newEnd)}`;
        } else {
          item.time = value;
        }
      } else {
        // 종료 시각 검증: 시작과 같으면 0분 루틴이 되므로 거부 (자정을 넘기는 종료는 허용)
        if (value === curStartStr) {
          showToast('⚠️ 종료 시각이 시작 시각과 같아요. 다른 시각을 선택해 주세요.');
          renderImportConflictModalState();
          return;
        }
        item.time = `${curStartStr} ~ ${value}`;
      }
      renderImportConflictModalState();
    }

    function renderImportConflictModalState() {
      if (!importConflictState) return;
      const state = importConflictState;
      const summaryEl = document.getElementById('import-conflict-summary');
      const listEl = document.getElementById('import-conflict-list');
      const liveEl = document.getElementById('import-conflict-live-status');
      const applyBtn = document.getElementById('import-conflict-apply-btn');

      if (summaryEl) {
        const parts = [];
        if (state.conflictCount > 0) parts.push(`시간 겹침 ${state.conflictCount}건`);
        if (state.limitOverflowCount > 0) {
          parts.push(`무료 한도(${state.maxLimit}개) 초과 ${state.limitOverflowCount}개`);
        }
        const reasonText = parts.length > 0 ? parts.join(' · ') : '조정할 항목';
        const limitDesc = Number.isFinite(state.maxLimit)
          ? `현재 ${state.baseCount}개 사용 중 · ${state.availableSlots}개 더 추가 가능`
          : 'PLUS 무제한';
        const conflictHelp = state.conflictCount > 0 ? ' 겹치는 루틴은 가까운 빈 시간으로 자동 조정해 두었어요.' : '';
        summaryEl.textContent = `'${state.sourceTitle}'을(를) 가져오면 ${reasonText}이 생겨요 (${limitDesc}).${conflictHelp} 포함할 루틴과 시간을 확인해 주세요.`;
      }

      renderImportExistingSection(state);
      const slotsNow = getImportSlots(state);
      const selectedItems = state.items.filter(it => it.include);
      const overLimitNow = Number.isFinite(slotsNow) && selectedItems.length > slotsNow;
      const basePool = getImportBasePool(state);
      const liveConflicts = [];
      const checkPool = [...basePool];
      selectedItems.forEach(it => {
        const hits = findImportConflicts(it, checkPool);
        if (hits.length > 0) {
          liveConflicts.push({ idx: it.idx, title: it.title, hit: hits[0] });
        }
        checkPool.push({ ...it, importSource: 'new' });
      });

      // 다시 그리기 전에 포커스가 있던 입력칸을 기억했다가 복원 (시간 입력 중 포커스가 사라지는 문제 방지)
      const focusedEl = document.activeElement;
      const focusKey = focusedEl && listEl && listEl.contains(focusedEl) ? focusedEl.dataset.focusKey : null;

      if (listEl) {
        listEl.innerHTML = state.items.map(it => {
          const parsed = parseRoutineStartEndMinutes(it.time);
          const hasRange = String(it.time || '').includes('~');
          const startVal = formatMinutesToHHMM(parsed.start);
          const endVal = formatMinutesToHHMM(parsed.end);
          const curHit = liveConflicts.find(c => c.idx === it.idx);
          const cardCls = !it.include
            ? 'bg-[#F6FAF0]/60 border-black/[0.06] opacity-65'
            : (curHit ? 'bg-amber-50/70 border-amber-300' : 'bg-[#F6FAF0] border-[#C8E2AA]');
          const timeBadge = it.hasConflict
            ? `<span class="text-[10px] font-extrabold text-amber-800 bg-amber-100 px-1.5 py-0.5 rounded">${it.time !== it.origTime ? '겹침 자동 조정됨' : '시간 겹침'}</span>`
            : '';
          const limitBadge = it.overLimitInitially && !it.include
            ? `<span class="text-[10px] font-extrabold text-[#496240] bg-black/[0.06] px-1.5 py-0.5 rounded">한도 초과 제외</span>`
            : '';
          const conflictHint = it.hasConflict
            ? `<p class="text-[10.5px] text-amber-800 leading-snug break-keep">${escapeHtml(it.conflictReason)} · 원본 ${escapeHtml(it.origTime)}</p>`
            : '';
          const quickBtns = it.hasConflict
            ? `<div class="flex items-center gap-1.5 flex-wrap">
                <button type="button" onclick="toggleImportConflictTimeChoice(${it.idx}, true)" class="text-[10px] font-extrabold px-2 py-0.5 rounded-md border ${it.time === it.suggestedTime ? 'bg-[#1E3E18] text-white border-[#1E3E18]' : 'bg-white text-[#1E3E18] border-[#C8E2AA]'}">추천 ${escapeHtml(it.suggestedTime)}</button>
                <button type="button" onclick="toggleImportConflictTimeChoice(${it.idx}, false)" class="text-[10px] font-bold px-2 py-0.5 rounded-md border ${it.time === it.origTime ? 'bg-amber-600 text-white border-amber-600' : 'bg-white text-[#496240] border-black/[0.1]'}">원본 ${escapeHtml(it.origTime)}</button>
              </div>`
            : '';

          return `
            <div class="rounded-2xl border p-2.5 space-y-1.5 transition ${cardCls}">
              <div class="flex items-start justify-between gap-2">
                <label class="flex items-start gap-2 min-w-0 flex-1 cursor-pointer">
                  <input type="checkbox" ${it.include ? 'checked' : ''} onchange="toggleImportConflictItem(${it.idx})" class="mt-0.5 accent-[#1E3E18] shrink-0" />
                  <div class="min-w-0">
                    <p class="text-[12.5px] font-extrabold text-[#142F10] leading-snug break-keep line-clamp-2">${escapeHtml(it.title)}</p>
                    <div class="flex items-center gap-1 flex-wrap mt-0.5">
                      ${timeBadge}
                      ${limitBadge}
                      ${curHit && it.include ? `<span class="text-[10px] font-extrabold text-rose-700 bg-rose-50 border border-rose-200 px-1.5 py-0.5 rounded">아직 ${curHit.hit.overlapMins}분 겹침</span>` : ''}
                    </div>
                  </div>
                </label>
              </div>
              ${conflictHint}
              <div class="flex items-center gap-1.5 flex-wrap pl-5">
                <input type="time" data-focus-key="${it.idx}-start" aria-label="${escapeHtml(it.title)} 시작 시각" value="${escapeHtml(startVal)}" onchange="updateImportConflictCustomTime(${it.idx}, 'start', this.value)" class="text-[11px] font-mono font-bold bg-white border border-[#C8E2AA] rounded-lg px-1.5 py-1 text-[#142F10]" />
                ${hasRange ? `<span class="text-[11px] text-[#496240]">~</span><input type="time" data-focus-key="${it.idx}-end" aria-label="${escapeHtml(it.title)} 종료 시각" value="${escapeHtml(endVal)}" onchange="updateImportConflictCustomTime(${it.idx}, 'end', this.value)" class="text-[11px] font-mono font-bold bg-white border border-[#C8E2AA] rounded-lg px-1.5 py-1 text-[#142F10]" />` : ''}
              </div>
              ${quickBtns ? `<div class="pl-5">${quickBtns}</div>` : ''}
            </div>
          `;
        }).join('');
        if (focusKey) {
          const restore = listEl.querySelector(`[data-focus-key="${focusKey}"]`);
          if (restore) restore.focus();
        }
      }

      if (liveEl) {
        const finalCount = basePool.length + selectedItems.length;
        const limitLabel = Number.isFinite(state.maxLimit) ? `/${state.maxLimit}개` : '개 (무제한)';
        if (selectedItems.length === 0) {
          liveEl.textContent = '선택된 루틴이 없습니다. 최소 1개 이상 선택하거나 취소해 주세요.';
          liveEl.className = 'text-[11px] font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2 shrink-0';
        } else if (overLimitNow) {
          liveEl.textContent = `한도 초과: 선택 ${selectedItems.length}개 반영 시 ${finalCount}${limitLabel}입니다. ${selectedItems.length - slotsNow}개를 해제하거나 기존 루틴을 비워 주세요.`;
          liveEl.className = 'text-[11px] font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2 shrink-0';
        } else if (liveConflicts.length > 0) {
          liveEl.textContent = `반영 예정 ${finalCount}${limitLabel} · 아직 시간 겹침 ${liveConflicts.length}건이 남아 있습니다. (그대로 반영 가능)`;
          liveEl.className = 'text-[11px] font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 shrink-0';
        } else {
          const removedNote = state.removeExistingIds.length > 0 ? ` (기존 ${state.removeExistingIds.length}개 비움)` : '';
          liveEl.textContent = `반영 예정 ${finalCount}${limitLabel}${removedNote} · 시간 충돌 없이 바로 ${state.mode === 'replace' ? '교체' : '추가'}됩니다!`;
          liveEl.className = 'text-[11px] font-bold text-[#1E560E] bg-[#EBF6DC] border border-[#C8E2AA] rounded-xl px-3 py-2 shrink-0';
        }
      }

      if (applyBtn) {
        const disabled = selectedItems.length === 0 || overLimitNow;
        applyBtn.disabled = disabled;
        applyBtn.classList.toggle('opacity-50', disabled);
        applyBtn.classList.toggle('cursor-not-allowed', disabled);
      }
    }

    function applyConflictResolvedImport() {
      if (!importConflictState) return;
      const state = importConflictState;
      const selected = state.items.filter(it => it.include);
      if (selected.length === 0) {
        showToast('추가할 루틴을 최소 1개 이상 선택해 주세요.');
        return;
      }
      const slots = getImportSlots(state);
      if (Number.isFinite(slots) && selected.length > slots) {
        showToast(`무료 플랜 한도(${state.maxLimit}개)를 초과했습니다. 일부 항목을 해제하거나 기존 루틴을 비워 주세요.`);
        return;
      }
      const removedIds = new Set(state.removeExistingIds.map(String));
      closeImportConflictModal();
      if (state.mode === 'append' && removedIds.size > 0) {
        routines = routines.filter(r => !removedIds.has(String(r.id)));
      }
      commitImportedRoutines(state.sourceTitle, state.mode, selected);
      if (removedIds.size > 0) showToast(`🧺 기존 루틴 ${removedIds.size}개를 비우고 새 루틴 ${selected.length}개를 넣었습니다.`);
    }

    function executePendingImport(mode) {
      if (!pendingImportPayload) return;
      const { sourceTitle, tasks } = pendingImportPayload;
      // 칸이 꽉 차 있어도 바로 막지 않고, 수정 팝업에서 비울 루틴을 고르거나 PLUS를 선택하게 함
      const draftState = buildImportConflictDraft(sourceTitle, mode, tasks);
      closeImportModeModal();
      if (draftState.conflictCount > 0 || draftState.limitOverflowCount > 0) {
        openImportConflictModal(draftState);
        return;
      }
      commitImportedRoutines(sourceTitle, mode, draftState.items);
    }
    function importRoutineToToday(id) {
      const item = marketItems.find(m => m.id === id);
      if (!item) return;
      if (item.isPaid && !isPlusMember) {
        openPlusUpsellModal(
          `'${item.title}' 유료 루틴 잠금 해제`,
          '월 1,900원 키위루틴 PLUS 멤버십에 가입하면 마켓의 모든 유료 프리미엄 루틴을 추가 결제 없이 가져올 수 있습니다.'
        );
        return;
      }
      openImportModeModal(item.title, item.importTasks);
    }
    let customSelection = { goal: '학업/자격증', level: '입문', pattern: '아침형' }, generatedDrafts = [];

    // HTML의 미선택 버튼 클래스(border-[#B5D294] text-[#1E3E18])와 JS가 치환하던 문자열이 달라
    // 선택 표시가 바뀌지 않던 문제 → 문자열 치환 대신 선택/미선택 클래스 묶음을 명시적으로 교체
    const DESIGN_OPT_ACTIVE_CLASSES = ['border-2', 'border-[#1E3E18]', 'bg-[#1E3E18]', 'text-white'];
    const DESIGN_OPT_INACTIVE_CLASSES = ['border', 'border-[#B5D294]', 'bg-white', 'text-[#1E3E18]'];
    const DESIGN_OPT_LEGACY_CLASSES = ['border-black/[0.08]', 'text-[#496240]'];

    function selectDesignOption(key, value, btn) {
      customSelection[key] = value;
      const cls = key === 'goal' ? '.design-goal-btn' : key === 'level' ? '.design-level-btn' : '.design-pattern-btn';
      document.querySelectorAll(cls).forEach(b => {
        const active = b === btn;
        b.classList.remove(...DESIGN_OPT_ACTIVE_CLASSES, ...DESIGN_OPT_INACTIVE_CLASSES, ...DESIGN_OPT_LEGACY_CLASSES);
        b.classList.add(...(active ? DESIGN_OPT_ACTIVE_CLASSES : DESIGN_OPT_INACTIVE_CLASSES));
        b.setAttribute('aria-pressed', String(active));
      });
      const resultBox = document.getElementById('custom-draft-result');
      if (resultBox) resultBox.classList.add('hidden'); // 조건이 바뀌면 이전 초안은 숨김
    }
    // ---------- AI 맞춤 추천 루틴 (목적 · 난이도 · 생활패턴 조합으로 4~5개 구체 설계) ----------
    // 생활패턴별 시간대 (분 단위 시작 시각)
    const DESIGN_PATTERN_SLOTS = {
      '아침형': { anchor: 6 * 60 + 30, prime: 7 * 60, morning: 9 * 60, midday: 12 * 60 + 30, afternoon: 15 * 60, evening: 19 * 60 + 30, night: 21 * 60 + 30 },
      '올빼미형': { anchor: 23 * 60, prime: 21 * 60, morning: 11 * 60, midday: 13 * 60, afternoon: 16 * 60, evening: 19 * 60, night: 22 * 60 + 30 },
      '유동적': { anchor: 8 * 60 + 30, prime: 10 * 60, morning: 9 * 60 + 30, midday: 12 * 60 + 30, afternoon: 16 * 60, evening: 19 * 60, night: 21 * 60 + 30 }
    };

    // 생활패턴 고정 습관 (리듬을 잡아 주는 첫 번째 루틴)
    const DESIGN_PATTERN_ANCHORS = {
      '아침형': { title: '☀️ 기상 직후 물 한 잔 + 스트레칭', mins: [10, 10, 15], slot: 'anchor', reason: '아침형 리듬을 고정하는 첫 신호예요.' },
      '올빼미형': { title: '🌙 자정 전 화면 끄고 잠자리 준비', mins: [20, 30, 30], slot: 'anchor', reason: '늦게 자는 패턴에서 수면 시간을 지키는 마무리 루틴이에요.' },
      '유동적': { title: '🗓️ 오늘 루틴 시간 정하기', mins: [5, 5, 10], slot: 'anchor', reason: '일정이 매일 달라도 아침에 시간을 먼저 정하면 실천률이 올라가요.' }
    };

    // 목적별 루틴 후보 (난이도별 시간: [입문, 보통, 챌린지])
    const DESIGN_GOAL_TASKS = {
      '학업/자격증': [
        { key: 'deep', title: ['📚 핵심 과목 집중 공부', '📚 핵심 과목 집중 공부 (뽀모도로 2세트)', '📚 핵심 과목 딥워크 (뽀모도로 3세트)'], mins: [25, 50, 90], slot: 'prime', reason: '집중이 가장 잘 되는 시간대에 가장 중요한 공부를 배치했어요.' },
        { key: 'practice', title: ['✍️ 문제 5개 풀기', '✍️ 기출 문제 풀이 + 채점', '✍️ 실전 모의 타임어택'], mins: [20, 40, 60], slot: 'afternoon', reason: '배운 내용을 문제로 바로 확인해 실력으로 바꿔요.' },
        { key: 'review', title: ['📝 오늘 배운 내용 3줄 정리', '📝 백지 복습 (안 보고 써 보기)', '📝 백지 복습 + 오답 원인 정리'], mins: [10, 20, 30], slot: 'night', reason: '자기 전 복습은 기억이 오래 남아요.' },
        { key: 'memorize', title: ['🇬🇧 단어·개념 10개 암기', '🇬🇧 단어·개념 20개 암기', '🇬🇧 단어·개념 30개 + 누적 테스트'], mins: [10, 15, 20], slot: 'midday', reason: '짧은 자투리 시간에 반복 암기를 넣었어요.' },
        { key: 'plan', title: ['🧠 공부 목표 1줄 쓰기', '🧠 오늘 공부 목표 3가지 정하기', '🧠 주간 진도표 점검 + 오늘 목표'], mins: [5, 10, 10], slot: 'morning', reason: '목표를 먼저 정하면 공부 시간이 흩어지지 않아요.' }
      ],
      '건강/운동': [
        { key: 'cardio', title: ['🚶🏻‍♂️ 가볍게 걷기', '🏃🏻‍♂️ 걷기·러닝 섞어서', '🏃🏻‍♂️ 러닝 (인터벌 포함)'], mins: [20, 30, 40], slot: 'prime', reason: '몸이 깨어 있는 시간대에 유산소를 배치했어요.' },
        { key: 'strength', title: ['💪 맨몸 운동 (스쿼트·푸시업)', '💪 맨몸 근력 3세트', '💪 분할 근력 운동 (상·하체 번갈아)'], mins: [15, 30, 45], slot: 'evening', reason: '근력 운동은 하루 활동 뒤 체온이 오른 시간대가 좋아요.' },
        { key: 'stretch', title: ['🧘 스트레칭', '🧘 스트레칭 + 폼롤러', '🧘 모빌리티 루틴 (전신)'], mins: [10, 15, 20], slot: 'night', reason: '하루를 마무리하며 굳은 몸을 풀어 줘요.' },
        { key: 'water', title: ['💧 물 마시기 체크 (오전·오후)', '💧 물 1.5L 나눠 마시기', '💧 물 2L 나눠 마시기 + 기록'], mins: [5, 5, 5], slot: 'midday', reason: '점심 즈음 한 번 체크하면 놓치지 않아요.' },
        { key: 'meal', title: ['🥗 한 끼 채소 챙기기', '🥗 단백질 챙긴 식사 기록', '🥗 세 끼 식단 기록 + 간식 점검'], mins: [10, 10, 15], slot: 'afternoon', reason: '운동 효과를 식단으로 받쳐 줘요.' }
      ],
      '생활습관': [
        { key: 'read', title: ['📖 책 10쪽 읽기', '📖 독서 30분', '📖 독서 + 한 줄 인용 기록'], mins: [15, 30, 45], slot: 'prime', reason: '머리가 맑은 시간대에 독서를 넣었어요.' },
        { key: 'tidy', title: ['🧹 책상 정리', '🧹 방 한 구역 정리', '🧹 방 정리 + 내일 준비물 챙기기'], mins: [10, 15, 20], slot: 'evening', reason: '저녁 정리는 다음 날 아침을 가볍게 만들어요.' },
        { key: 'journal', title: ['📝 감사한 일 1가지 쓰기', '📝 하루 회고 3줄', '📝 하루 회고 + 내일 계획'], mins: [5, 10, 15], slot: 'night', reason: '자기 전 짧은 기록으로 하루를 정리해요.' },
        { key: 'detox', title: ['📵 SNS 끄고 쉬기', '📵 디지털 디톡스 (SNS·영상 끄기)', '📵 디지털 디톡스 (알림 전체 끄기)'], mins: [30, 60, 90], slot: 'afternoon', reason: '스마트폰 사용 시간을 의식적으로 줄여요.' },
        { key: 'money', title: ['💰 오늘 지출 기록', '💰 지출 기록 + 예산 확인', '💰 지출 기록 + 주간 예산 점검'], mins: [5, 10, 10], slot: 'midday', reason: '하루 한 번 기록하면 소비 습관이 보이기 시작해요.' }
      ]
    };

    const DESIGN_LEVEL_INFO = {
      '입문': { idx: 0, count: 4, days: [1, 2, 3, 4, 5], dayDesc: '평일만', tip: '부담 없이 시작할 수 있도록 짧게 구성했어요.' },
      '보통': { idx: 1, count: 5, days: [1, 2, 3, 4, 5, 6], dayDesc: '월~토', tip: '하루 한 시간 남짓으로 꾸준함을 만드는 구성이에요.' },
      '챌린지': { idx: 2, count: 5, days: [0, 1, 2, 3, 4, 5, 6], dayDesc: '매일', tip: '시간과 강도를 높인 집중 구성이에요. 쿠폰으로 쉬는 날을 챙기세요.' }
    };

    // 선호 시각부터 가까운 빈 시간(05:00~24:00, 10분 간격 여유)을 찾아 배치
    function placeDesignTask(preferredStart, duration, placed) {
      const DAY_START = 5 * 60;
      const DAY_END = 24 * 60;
      const fits = (start) => {
        const end = start + duration;
        if (start < DAY_START || end > DAY_END) return false;
        return placed.every(p => end + 10 <= p.start || start >= p.end + 10);
      };
      for (let i = 0; i <= 80; i++) {
        for (const dir of (i === 0 ? [0] : [1, -1])) {
          const cand = preferredStart + dir * i * 15;
          if (fits(cand)) return cand;
        }
      }
      return preferredStart;
    }

    function buildDesignDrafts(goal, level, pattern) {
      const levelInfo = DESIGN_LEVEL_INFO[level] || DESIGN_LEVEL_INFO['입문'];
      const slots = DESIGN_PATTERN_SLOTS[pattern] || DESIGN_PATTERN_SLOTS['아침형'];
      const anchor = DESIGN_PATTERN_ANCHORS[pattern] || DESIGN_PATTERN_ANCHORS['아침형'];
      const pool = DESIGN_GOAL_TASKS[goal] || DESIGN_GOAL_TASKS['학업/자격증'];
      const picks = [
        { title: anchor.title, mins: anchor.mins[levelInfo.idx], slot: anchor.slot, reason: anchor.reason, days: [0, 1, 2, 3, 4, 5, 6] },
        ...pool.slice(0, levelInfo.count - 1).map(t => ({
          title: t.title[levelInfo.idx],
          mins: t.mins[levelInfo.idx],
          slot: t.slot,
          reason: t.reason,
          days: [...levelInfo.days]
        }))
      ];
      const placed = [];
      const drafts = picks.map(p => {
        const start = placeDesignTask(slots[p.slot] ?? slots.prime, p.mins, placed);
        placed.push({ start, end: start + p.mins });
        return {
          title: p.title,
          time: `${formatMinutesToHHMM(start)} ~ ${formatMinutesToHHMM(start + p.mins)}`,
          days: p.days,
          type: 'check',
          mins: p.mins,
          reason: p.reason,
          include: true,
          _start: start
        };
      });
      return drafts.sort((a, b) => a._start - b._start);
    }

    function generateCustomDrafts() {
      const { goal, level, pattern } = customSelection;
      generatedDrafts = buildDesignDrafts(goal, level, pattern);
      const levelInfo = DESIGN_LEVEL_INFO[level] || DESIGN_LEVEL_INFO['입문'];
      const totalMins = generatedDrafts.reduce((acc, d) => acc + d.mins, 0);
      document.getElementById('draft-summary-tag').textContent = `${goal} · ${level} · ${pattern} · ${generatedDrafts.length}개`;
      const summaryEl = document.getElementById('draft-summary-desc');
      if (summaryEl) {
        summaryEl.textContent = `하루 약 ${totalMins}분 · 주요 루틴은 ${levelInfo.dayDesc} 반복. ${levelInfo.tip}`;
      }
      renderGeneratedDrafts();
      document.getElementById('custom-draft-result').classList.remove('hidden');
    }

    function renderGeneratedDrafts() {
      const box = document.getElementById('generated-draft-items');
      if (!box) return;
      box.innerHTML = generatedDrafts.map((d, i) => `
        <label class="flex items-start gap-2.5 bg-white p-2.5 rounded-xl border ${d.include ? 'border-[#C8E2AA]' : 'border-black/[0.06] opacity-60'} cursor-pointer">
          <input type="checkbox" ${d.include ? 'checked' : ''} onchange="toggleGeneratedDraft(${i})" class="mt-1 w-4 h-4 accent-[#1E3E18] shrink-0" />
          <div class="min-w-0 flex-1 space-y-0.5">
            <p class="text-[13px] font-extrabold text-[#1E3E18] leading-snug break-keep">${escapeHtml(d.title)}</p>
            <p class="text-[11.5px] text-[#2B4724] tabular-nums">
              <span class="font-mono font-bold">${escapeHtml(d.time)}</span> · ${d.mins}분 · ${escapeHtml(formatRoutineDaysBadge(d.days))}
            </p>
            <p class="text-[11px] text-[#4E6445] leading-snug break-keep text-pretty">${escapeHtml(d.reason)}</p>
          </div>
        </label>
      `).join('');
      const btn = document.getElementById('confirm-custom-drafts-btn');
      const count = generatedDrafts.filter(d => d.include).length;
      if (btn) {
        btn.disabled = count === 0;
        btn.textContent = count === 0 ? '추가할 루틴을 선택해 주세요' : `선택한 ${count}개 내 루틴에 추가하기 ✅`;
      }
    }

    function toggleGeneratedDraft(idx) {
      if (!generatedDrafts[idx]) return;
      generatedDrafts[idx].include = !generatedDrafts[idx].include;
      renderGeneratedDrafts();
    }

    function confirmCustomDrafts() {
      const selected = (generatedDrafts || []).filter(d => d.include).map(d => ({
        title: d.title, time: d.time, days: d.days, type: d.type
      }));
      if (selected.length === 0) {
        showToast('추가할 루틴을 1개 이상 선택해 주세요.');
        return;
      }
      const { goal, level, pattern } = customSelection;
      openImportModeModal(`AI 추천 (${goal} · ${level} · ${pattern})`, selected);
    }

    // ================= 6. 리포트·일기 탭 =================
    let selectedWeeklyMood = '🥳 뿌듯함';
    function selectReportMood(mood, btn) {
      selectedWeeklyMood = mood;
      document.querySelectorAll('.report-mood-btn').forEach(b => b.className = 'report-mood-btn px-2.5 py-1 rounded-lg bg-[#EBF6DC] text-[#496240] text-xs font-bold');
      btn.className = 'report-mood-btn px-2.5 py-1 rounded-lg bg-[#1E3E18] text-white text-xs font-bold';
    }
    function saveWeeklyDiary() {
      const titleInput = document.getElementById('weekly-diary-title');
      const textArea = document.getElementById('weekly-diary-textarea');
      const title = titleInput.value.trim();
      const text = textArea.value.trim();
      if (!text) {
        showToast('회고 일기 내용을 입력해 주세요!');
        return;
      }
      const today = getTodayStr();
      const { pct } = calcMyProgress();
      const newEntry = {
        id: Date.now(),
        date: today,
        weekLabel: getWeekLabel(today),
        mood: selectedWeeklyMood,
        title: title || `${getWeekLabel(today)} 회고 기록`,
        content: text,
        rate: pct
      };
      weeklyDiaries.unshift(newEntry);
      safeSetLocalStorage('y40_weekly_diaries', JSON.stringify(weeklyDiaries));
      if (typeof saveAccountToLocalRegistry === 'function') saveAccountToLocalRegistry();
      titleInput.value = '';
      textArea.value = '';
      renderReportAndDiary();
      showToast('📔 주간 디지털 다이어리가 누적 저장되었습니다!');
    }
    function deleteWeeklyDiary(id) {
      weeklyDiaries = weeklyDiaries.filter(d => String(d.id) !== String(id));
      safeSetLocalStorage('y40_weekly_diaries', JSON.stringify(weeklyDiaries));
      if (typeof saveAccountToLocalRegistry === 'function') saveAccountToLocalRegistry();
      renderReportAndDiary();
      showToast('🗑️ 다이어리 기록이 삭제되었습니다.');
    }
    function renderReportAndDiary() {
      const today = getTodayStr();
      const weekBadge = document.getElementById('diary-week-badge');
      if (weekBadge) weekBadge.textContent = `${getWeekLabel(today)} · ${today}`;
      const recordedDates = Object.keys(dailyHistory).sort();
      let overallAvg = 0;
      if (recordedDates.length > 0) {
        const sum = recordedDates.reduce((acc, k) => acc + (Number(dailyHistory[k].pct) || 0), 0);
        overallAvg = Math.round(sum / recordedDates.length);
      }
      let streakDays = 0;
      const cursor = new Date();
      for (let i = 0; i < 365; i++) {
        const key = formatLocalDateKey(cursor);
        if (dailyHistory[key] && dailyHistory[key].pct > 0) {
          streakDays++;
          cursor.setDate(cursor.getDate() - 1);
        } else if (i === 0) {
          cursor.setDate(cursor.getDate() - 1);
        } else {
          break;
        }
      }
      const avgEl = document.getElementById('report-avg-rate');
      const streakEl = document.getElementById('report-streak-days');
      const countEl = document.getElementById('report-diary-count');
      if (avgEl) avgEl.textContent = `${overallAvg}%`;
      if (streakEl) streakEl.textContent = `${streakDays}일`;
      if (countEl) countEl.textContent = `${weeklyDiaries.length}편`;
      const bullseyeStreak = calcBullseyeStreakDays();
      const bLabel = document.getElementById('report-bullseye-streak-label');
      if (bLabel) bLabel.textContent = `현재 ${bullseyeStreak}일 연속`;
      [
        { id: 'badge-card-1d', req: 1 },
        { id: 'badge-card-3d', req: 3 },
        { id: 'badge-card-7d', req: 7 }
      ].forEach(item => {
        const el = document.getElementById(item.id);
        if (!el) return;
        if (bullseyeStreak >= item.req) {
          el.className = 'p-2 rounded-xl border-2 border-[#327D1A] bg-[#EBF6DC]/60 opacity-100 shadow-2xs transition';
        } else {
          el.className = 'p-2 rounded-xl border border-black/[0.06] bg-[#F6FAF0] opacity-45 transition';
        }
      });
      const weeklyGrid = document.getElementById('weekly-bars-grid');
      if (weeklyGrid) {
        const now = new Date();
        const dayOfWeek = now.getDay();
        const mondayOffset = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
        const monday = new Date(now);
        monday.setDate(now.getDate() + mondayOffset);
        const dayNames = ['월', '화', '수', '목', '금', '토', '일'];
        let weekSum = 0;
        let activeDays = 0;
        const barsHtml = [];
        for (let i = 0; i < 7; i++) {
          const d = new Date(monday);
          d.setDate(monday.getDate() + i);
          const key = formatLocalDateKey(d);
          const rec = dailyHistory[key];
          const pct = rec ? Number(rec.pct) || 0 : 0;
          const isToday = key === today;
          if (rec) {
            weekSum += pct;
            activeDays++;
          }
          const barHeight = pct > 0 ? Math.max(14, Math.round(pct * 0.85)) : 8;
          const barColor = pct === 0
            ? 'bg-[#EBF6DC]'
            : isToday
              ? 'bg-[#327D1A]'
              : pct >= 80
                ? 'bg-[#1E3E18]'
                : 'bg-neutral-400';
          barsHtml.push(`
            <div class="flex flex-col items-center gap-1 h-full justify-end">
              <span class="text-[10px] font-bold tabular-nums ${isToday ? 'text-[#327D1A]' : 'text-[#496240]'}">${pct}%</span>
              <div class="w-full ${barColor} rounded-t-lg transition-all duration-300" style="height: ${barHeight}%;"></div>
              <span class="text-xs ${isToday ? 'font-extrabold text-[#327D1A]' : 'font-bold text-[#496240]'}">${dayNames[i]}</span>
            </div>
          `);
        }
        weeklyGrid.innerHTML = barsHtml.join('');
        const weeklyAvg = activeDays > 0 ? Math.round(weekSum / activeDays) : 0;
        const wAvgEl = document.getElementById('weekly-avg-badge');
        if (wAvgEl) wAvgEl.textContent = `주간 평균 ${weeklyAvg}%`;
      }
      const hm = document.getElementById('monthly-heatmap');
      if (hm) {
        const grassTarget = reportGrassMode === 'group' ? getGroupGrassTarget() : null;
        const sourceMap = reportGrassMode === 'group' ? grassTarget.map : dailyHistory;
        const captionEl = document.getElementById('grass-mode-caption');
        if (captionEl) {
          captionEl.textContent = reportGrassMode === 'group'
            ? (grassTarget.code
              ? `[${grassTarget.name || grassTarget.code}] 방 멤버 평균 달성률(최근 35일) 기록입니다.`
              : '참여 중인 방이 없어 그룹 잔디 기록이 없습니다.')
            : '나의 개인 루틴 일별 달성률(최근 35일) 기록입니다.';
        }
        const cells = [];
        for (let i = 34; i >= 0; i--) {
          const d = new Date();
          d.setDate(d.getDate() - i);
          const key = formatLocalDateKey(d);
          const pct = sourceMap[key] ? Number(sourceMap[key].pct) || 0 : 0;
          const isToday = key === today;
          let bgCls = 'bg-[#EBF6DC] text-[#7C9172]';
          if (pct >= 90) bgCls = 'bg-[#1E3E18] text-white';
          else if (pct >= 50) bgCls = 'bg-[#327D1A] text-white';
          else if (pct > 0) bgCls = 'bg-[#B9E28C] text-[#1E3E18]';
          const labelPrefix = reportGrassMode === 'group' ? '그룹 평균 달성률' : '개인 달성률';
          cells.push(`
            <div title="${key}: ${labelPrefix} ${pct}%" class="h-6 rounded-md ${bgCls} ${isToday ? 'ring-2 ring-[#1E3E18]' : ''} flex items-center justify-center text-[9px] font-bold tabular-nums">
              ${d.getDate()}
            </div>
          `);
        }
        hm.innerHTML = cells.join('');
      }
      const listEl = document.getElementById('saved-diaries-list');
      if (listEl) {
        if (weeklyDiaries.length === 0) {
          listEl.innerHTML = `
            <div class="text-center py-6 bg-[#F6FAF0] rounded-xl border border-dashed border-black/15 text-[11px] text-[#7C9172]">
              아직 기록된 다이어리가 없어요. 위 입력창에 첫 회고를 남기면 날짜와 달성률이 함께 쌓입니다.
            </div>
          `;
        } else {
          listEl.innerHTML = weeklyDiaries.map(item => `
            <div class="bg-[#F6FAF0] rounded-xl p-3 border border-black/[0.06] text-xs space-y-1.5">
              <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-1.5 flex-wrap">
                  <span class="text-[10px] font-extrabold bg-[#1E3E18] text-white px-2 py-0.5 rounded-full">${escapeHtml(item.weekLabel)}</span>
                  <span class="text-[10px] text-[#7C9172] tabular-nums">${escapeHtml(item.date)}</span>
                  <span class="text-[10px] font-extrabold accent-soft-bg px-1.5 py-0.5 rounded tabular-nums">달성률 ${item.rate}%</span>
                </div>
                <button onclick="deleteWeeklyDiary('${escapeInlineArg(item.id)}')" class="text-[10px] text-[#7C9172] hover:text-rose-500 shrink-0">삭제</button>
              </div>
              <div class="flex items-center gap-1.5">
                <span class="font-extrabold text-[#1E3E18] shrink-0">${escapeHtml(item.mood)}</span>
                <strong class="font-extrabold text-[#1E3E18] leading-snug break-keep line-clamp-2">${escapeHtml(item.title)}</strong>
              </div>
              <p class="text-[#496240] leading-relaxed whitespace-pre-line">${escapeHtml(item.content)}</p>
            </div>
          `).join('');
        }
      }
    }

    // ================= 7. 탭 전환 & 토스트 =================
    function switchTab(tabName) {
      ['today', 'explore', 'report', 'plus'].forEach(t => document.getElementById(`tab-${t}`).classList.add('hidden'));
      document.getElementById(`tab-${tabName}`).classList.remove('hidden');
      if (navigator.vibrate) navigator.vibrate(8);
      document.querySelectorAll('.nav-btn').forEach(btn => {
        btn.className = btn.dataset.tab === tabName
          ? 'nav-btn py-2 rounded-full flex flex-col items-center gap-0.5 bg-[#1E3E18] text-white font-extrabold transition'
          : 'nav-btn py-2 rounded-full flex flex-col items-center gap-0.5 text-[#496240] hover:text-[#1E3E18] font-semibold transition';
      });
      if (tabName === 'report') renderReportAndDiary();
      if (tabName === 'explore') renderMarketList(currentMarketCat);
    }
    function switchExploreSubtab(sub) {
      document.getElementById('explore-market-view').classList.toggle('hidden', sub !== 'market');
      document.getElementById('explore-custom-view').classList.toggle('hidden', sub === 'market');
      document.getElementById('subtab-market-btn').className = sub === 'market'
        ? 'py-2 text-xs font-extrabold rounded-xl bg-white text-[#1E3E18] shadow-2xs transition'
        : 'py-2 text-xs font-bold rounded-xl text-[#496240] hover:text-[#1E3E18] transition';
      document.getElementById('subtab-custom-btn').className = sub !== 'market'
        ? 'py-2 text-xs font-extrabold rounded-xl bg-white text-[#1E3E18] shadow-2xs transition'
        : 'py-2 text-xs font-bold rounded-xl text-[#496240] hover:text-[#1E3E18] transition';
    }

    // ================= 8. 효과음(Web Audio API) & 연속 수확 뱃지 =================
    let isSoundEnabled = true;
    try {
      isSoundEnabled = localStorage.getItem('y40_sound_enabled') !== 'false';
    } catch (e) {}
    // 효과음마다 AudioContext를 새로 만들면 브라우저 한도(약 6개)에 걸려 소리가 멈추고 메모리가 쌓임 → 하나만 재사용
    let sharedAudioCtx = null;
    function getSharedAudioContext() {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
        sharedAudioCtx = new AudioCtx();
      }
      if (sharedAudioCtx.state === 'suspended') {
        sharedAudioCtx.resume().catch(() => {});
      }
      return sharedAudioCtx;
    }
    function playTargetHitSound(isBullseye100 = false) {
      if (!isSoundEnabled) return;
      try {
        const ctx = getSharedAudioContext();
        if (!ctx) return;
        const now = ctx.currentTime;
        if (isBullseye100) {
          // 100% BULLSEYE: 상쾌한 4화음 팡파르 차임 (C5 - E5 - G5 - C6)
          const notes = [523.25, 659.25, 783.99, 1046.50];
          notes.forEach((freq, idx) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(freq, now + idx * 0.085);
            gain.gain.setValueAtTime(0.001, now + idx * 0.085);
            gain.gain.exponentialRampToValueAtTime(0.16, now + idx * 0.085 + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.085 + 0.55);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.onended = () => { try { osc.disconnect(); gain.disconnect(); } catch (e) {} };
            osc.start(now + idx * 0.085);
            osc.stop(now + idx * 0.085 + 0.58);
          });
        } else {
          // 일반 달성: 맑은 벨 딩동 (G5 -> C6)
          [783.99, 1046.50].forEach((freq, idx) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(freq, now + idx * 0.07);
            gain.gain.setValueAtTime(0.001, now + idx * 0.07);
            gain.gain.exponentialRampToValueAtTime(0.12, now + idx * 0.07 + 0.015);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.07 + 0.35);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.onended = () => { try { osc.disconnect(); gain.disconnect(); } catch (e) {} };
            osc.start(now + idx * 0.07);
            osc.stop(now + idx * 0.07 + 0.38);
          });
        }
      } catch (e) {}
    }
    function toggleSoundSetting() {
      isSoundEnabled = !isSoundEnabled;
      safeSetLocalStorage('y40_sound_enabled', String(isSoundEnabled));
      updateSoundToggleBtn();
      if (isSoundEnabled) {
        playTargetHitSound(false);
        showToast('🔔 수확 효과음이 켜졌습니다!');
      } else {
        showToast('🔕 효과음이 음소거되었습니다.');
      }
    }
    function updateSoundToggleBtn() {
      const btn = document.getElementById('sound-toggle-btn');
      if (!btn) return;
      btn.textContent = isSoundEnabled ? '🔔' : '🔕';
      btn.title = isSoundEnabled ? '효과음 켜짐 (터치 시 음소거)' : '효과음 꺼짐 (터치 시 켜기)';
    }
    function calcBullseyeStreakDays() {
      let streak = 0;
      const cursor = new Date();
      for (let i = 0; i < 365; i++) {
        const key = formatLocalDateKey(cursor);
        const pct = dailyHistory[key] ? Number(dailyHistory[key].pct) || 0 : 0;
        if (pct === 100) {
          streak++;
          cursor.setDate(cursor.getDate() - 1);
        } else if (i === 0) {
          cursor.setDate(cursor.getDate() - 1);
        } else {
          break;
        }
      }
      return streak;
    }
    function updateBullseyeStreakBadge() {
      const badge = document.getElementById('bullseye-streak-badge');
      if (!badge) return;
      const s = calcBullseyeStreakDays();
      if (s >= 7) {
        badge.textContent = `🏆 ${s}일 연속 퍼펙트 수확`;
        badge.className = 'inline-flex items-center gap-1 bg-amber-400/25 text-[#92400E] border border-amber-300/30 text-[10px] font-extrabold px-2 py-0.5 rounded-full tabular-nums';
      } else if (s >= 3) {
        badge.textContent = `🔥 ${s}일 연속 수확 뱃지`;
        badge.className = 'inline-flex items-center gap-1 bg-[#D9F0B8] text-[#266113] border border-[#B8D990] text-[10px] font-extrabold px-2 py-0.5 rounded-full tabular-nums';
      } else if (s >= 1) {
        badge.textContent = `🥝 ${s}일 연속 수확`;
        badge.className = 'inline-flex items-center gap-1 bg-[#DCEFC4] text-[#285A17] border border-[#C2DEA2] text-[10px] font-bold px-2 py-0.5 rounded-full tabular-nums';
      } else {
        badge.textContent = `🥝 0일 연속 수확`;
        badge.className = 'inline-flex items-center gap-1 bg-[#DCEFC4] text-[#285A17] border border-[#C2DEA2] text-[10px] font-bold px-2 py-0.5 rounded-full tabular-nums';
      }
    }
    function triggerTargetCelebration(isBullseye100 = false) {
      playTargetHitSound(isBullseye100);
      const badge = document.getElementById('dashboard-target-badge');
      const layer = document.getElementById('confetti-layer');
      if (badge) {
        badge.classList.remove('animate-bullseye');
        void badge.offsetWidth;
        badge.classList.add('animate-bullseye');
      }
      if (!layer) return;
      const colors = ['#327D1A', '#68BC32', '#BEF264', '#FDE047', '#FFFFFF', '#84CC16'];
      const count = isBullseye100 ? 28 : 12;
      for (let i = 0; i < count; i++) {
        const piece = document.createElement('span');
        piece.className = 'confetti-piece';
        piece.style.left = `${10 + Math.random() * 80}%`;
        piece.style.top = `${Math.random() * 20}%`;
        piece.style.backgroundColor = colors[i % colors.length];
        piece.style.animationDelay = `${Math.random() * 0.25}s`;
        layer.appendChild(piece);
        setTimeout(() => piece.remove(), 1450);
      }
    }
    function showToast(msg) {
      const container = document.getElementById('toast-container');
      if (!container) return;
      // 토스트가 쌓여 화면을 가리지 않도록 최대 3개까지만 유지
      while (container.children.length >= 3) container.firstElementChild.remove();
      const toast = document.createElement('div');
      toast.className = 'bg-[#1E3E18]/95 text-white text-xs font-bold px-4 py-2.5 rounded-full shadow-lg animate-pop text-center max-w-[340px]';
      toast.textContent = msg;
      container.appendChild(toast);
      setTimeout(() => { toast.style.opacity = '0'; setTimeout(() => toast.remove(), 250); }, 2500);
    }
    function updateTodayDateBadge() {
      const now = new Date();
      const days = ['일', '월', '화', '수', '목', '금', '토'];
      const dateText = formatLocalDateKey(now).replace(/-/g, '.');
      const badgeEl = document.getElementById('today-date-badge');
      if (badgeEl) badgeEl.textContent = `${dateText} (${days[now.getDay()]})`;
    }
    function hideAppSplashScreen() {
      document.documentElement.classList.add('app-ready');
      const splash = document.getElementById('app-splash-screen');
      const themeMeta = document.getElementById('meta-theme-color');
      if (themeMeta) themeMeta.setAttribute('content', '#F6FAF0');
      if (!splash) return;
      splash.style.opacity = '0';
      splash.style.pointerEvents = 'none';
      setTimeout(() => {
        splash.remove();
      }, 500);
    }
    function updateStatusClock() {
      const el = document.getElementById('status-clock');
      if (!el) return;
      const now = new Date();
      el.textContent = `${now.getHours()}:${String(now.getMinutes()).padStart(2, '0')}`;
    }

    window.addEventListener('DOMContentLoaded', () => {
      updateTodayDateBadge();
      updateStatusClock();
      setInterval(updateStatusClock, 30 * 1000);
      if (typeof endNonPersistentSessionAtStartup === 'function') endNonPersistentSessionAtStartup();
      updateSoundToggleBtn();
      updateBullseyeStreakBadge();
      if (typeof updateRoomInviteBadges === 'function') updateRoomInviteBadges();
      setTimeout(() => {
        const statusEl = document.getElementById('splash-status-text');
        if (statusEl) statusEl.textContent = '준비 완료! 시작합니다 ✨';
      }, 350);
      setTimeout(() => {
        hideAppSplashScreen();
        if (typeof handleInviteUrlAndClipboard === 'function') handleInviteUrlAndClipboard();
      }, 600);
      if (!currentMember.nickname || currentMember.nickname === '게스트') {
        currentMember.nickname = '게스트';
        if (typeof accountServerSyncReady !== 'undefined') accountServerSyncReady = true;
        updatePlusUI();
        applyLobbyOrRoomView();
        renderSavedRoomsLobby();
        renderReportAndDiary();
        openDcLoginModal(true);
      } else {
        updatePlusUI();
        applyLobbyOrRoomView();
        renderSavedRoomsLobby();
        renderReportAndDiary();
        initRealtimeDmChannel();
        // 서버 기준 PLUS 권한·최신 루틴 반영 및 구버전 평문 비밀번호 해시 이관
        if (typeof refreshAccountFromServer === 'function') refreshAccountFromServer();
        if (!isInLobbyHome) {
          initRealtimeGroup();
        }
      }
      if (typeof lucide !== 'undefined') lucide.createIcons();
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) {
          checkAndResetDailyRoutines(true);
          updateStatusClock();
        }
      });
      // 자정 초기화 타이머는 config.js에서 1분 간격으로 하나만 실행 (중복 타이머 제거)
    });

/* =========================================================================
 * 키위루틴 (KiwiRoutine) — 달성도별 골드키위 색상·SVG 동시 진화 (단색 막대 버전)
 * -------------------------------------------------------------------------
 * - 그라데이션·쉬머 제거: 달성 막대를 해당 달성도의 키위 단색으로 통일
 * - 0% ~ 30%: #266B12 (풋풋한 그린키위)
 * - 50%:      #9CB825 (올리브 옐로우그린)
 * - 75%:      #E2C200 (라이트 골드키위)
 * - 100%:     #FFD400 (황금빛 골드키위 + 키위 아이콘 스파클, 주황기 없음)
 * - 기존 #dashboard-target-badge 키위 SVG 위치·크기를 유지한 채 색만 보간
 * - 홈 바 끝·그룹 2분할·팀원 리스트·프로필 모달 고정 위치 동적 키위 동기화
 * - 레이스 캐릭터 X / 완주 왕관 X (방장 표시용 👑 방장 뱃지는 유지)
 * ========================================================================= */
(function () {
  'use strict';

  // 달성 막대 단색 보간 테이블 (달성도별 키위 대표색과 1:1 통일)
  const BAR_STOPS = [
    [0, '#266B12'],
    [30, '#266B12'],
    [50, '#9CB825'],
    [75, '#E2C200'],
    [100, '#FFD400']
  ];

  // 기존 키위 단면 SVG 파츠별 색상 진화 테이블
  // (rim·fleshEdge를 막대 단색과 일치시켜 키위와 막대가 자연스럽게 한 톤으로 보이도록 정렬)
  const KIWI_PART_STOPS = {
    skinLight:  [[0, '#A67C4E'], [30, '#A67C4E'], [50, '#AD814C'], [75, '#B88B44'], [100, '#C29538']],
    skinDark:   [[0, '#6B4A2B'], [30, '#6B4A2B'], [50, '#755029'], [75, '#855A22'], [100, '#94661B']],
    rim:        [[0, '#266B12'], [30, '#266B12'], [50, '#7D961C'], [75, '#C2A600'], [100, '#D4A900']],
    fleshInner: [[0, '#ECFCCB'], [30, '#ECFCCB'], [50, '#F7FCC2'], [75, '#FFF7B2'], [100, '#FFFCE0']],
    fleshMid:   [[0, '#9AD64B'], [30, '#9AD64B'], [50, '#D5E342'], [75, '#F4DE26'], [100, '#FFE838']],
    fleshOuter: [[0, '#4F9A20'], [30, '#4F9A20'], [50, '#9CB825'], [75, '#E2C200'], [100, '#FFD400']],
    fleshEdge:  [[0, '#266B12'], [30, '#266B12'], [50, '#7D961C'], [75, '#B89A00'], [100, '#D9AE00']],
    leaf:       [[0, '#266B12'], [30, '#266B12'], [50, '#73A322'], [75, '#BEA612'], [100, '#E0B400']],
    core:       [[0, '#F7FEE7'], [30, '#F7FEE7'], [50, '#FCFCE0'], [75, '#FFFBE0'], [100, '#FFFDF0']]
  };

  // 밝은 노랑·골드 단계에서 단색 막대 경계가 또렷하게 보이도록 하는 얇은 안쪽 테두리 투명도
  const BAR_EDGE_ALPHA_STOPS = [
    [0, 0],
    [30, 0],
    [50, 0.16],
    [75, 0.28],
    [100, 0.42]
  ];

  const SVG_NS = 'http://www.w3.org/2000/svg';

  function clampPct(val) {
    const n = Number(val);
    if (!Number.isFinite(n)) return 0;
    return Math.max(0, Math.min(100, Math.round(n)));
  }

  function hexToRgb(hex) {
    const h = hex.replace('#', '');
    return [
      parseInt(h.slice(0, 2), 16),
      parseInt(h.slice(2, 4), 16),
      parseInt(h.slice(4, 6), 16)
    ];
  }

  function rgbToHex(r, g, b) {
    const to = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
    return `#${to(r)}${to(g)}${to(b)}`.toUpperCase();
  }

  function lerpColor(stops, pct) {
    const p = clampPct(pct);
    for (let i = 0; i < stops.length - 1; i++) {
      const [p0, c0] = stops[i];
      const [p1, c1] = stops[i + 1];
      if (p <= p1) {
        const t = p1 === p0 ? 0 : (p - p0) / (p1 - p0);
        const [r0, g0, b0] = hexToRgb(c0);
        const [r1, g1, b1] = hexToRgb(c1);
        return rgbToHex(r0 + (r1 - r0) * t, g0 + (g1 - g0) * t, b0 + (b1 - b0) * t);
      }
    }
    return stops[stops.length - 1][1];
  }

  function lerpNumber(stops, pct) {
    const p = clampPct(pct);
    for (let i = 0; i < stops.length - 1; i++) {
      const [p0, v0] = stops[i];
      const [p1, v1] = stops[i + 1];
      if (p <= p1) {
        const t = p1 === p0 ? 0 : (p - p0) / (p1 - p0);
        return v0 + (v1 - v0) * t;
      }
    }
    return stops[stops.length - 1][1];
  }

  function getProgressColor(pct) {
    return lerpColor(BAR_STOPS, pct);
  }

  function getBarEdgeShadow(pct) {
    const alpha = lerpNumber(BAR_EDGE_ALPHA_STOPS, pct);
    if (alpha <= 0.01) return 'none';
    return `inset 0 0 0 1px rgba(181, 134, 0, ${alpha.toFixed(2)})`;
  }

  function getKiwiPalette(pct) {
    const out = {};
    Object.keys(KIWI_PART_STOPS).forEach((k) => {
      out[k] = lerpColor(KIWI_PART_STOPS[k], pct);
    });
    return out;
  }

  function getStageMeta(pct) {
    const p = clampPct(pct);
    if (p >= 100) return { key: 'gold', label: '황금빛 골드키위', color: '#FFD400' };
    if (p >= 75) return { key: 'ripe', label: '라이트 골드키위', color: '#E2C200' };
    if (p >= 50) return { key: 'mid', label: '올리브 옐로우그린', color: '#9CB825' };
    return { key: 'start', label: '풋풋한 그린키위', color: '#266B12' };
  }

  function parsePctFromText(text) {
    const m = String(text || '').match(/(\d{1,3})\s*%/);
    return m ? clampPct(m[1]) : null;
  }

  function parsePctFromBar(barEl) {
    if (!barEl) return null;
    const raw = barEl.style && barEl.style.width ? barEl.style.width : '';
    const m = raw.match(/(\d+(?:\.\d+)?)\s*%/);
    return m ? clampPct(m[1]) : null;
  }

  // 기존 SVG(#dashboard-target-badge 등) 내부의 스파클 레이어를 1회만 삽입
  function ensureSparklesGroup(svgEl) {
    let g = svgEl.querySelector('g[data-kiwi-sparkles="true"]');
    if (g) return g;
    g = document.createElementNS(SVG_NS, 'g');
    g.setAttribute('data-kiwi-sparkles', 'true');
    g.setAttribute('fill', '#FFD400');
    g.style.transition = 'opacity 420ms ease';
    g.style.opacity = '0';
    g.innerHTML = [
      '<path d="M9 12 L10.2 15.2 L13.4 16.4 L10.2 17.6 L9 20.8 L7.8 17.6 L4.6 16.4 L7.8 15.2 Z"/>',
      '<path d="M55 24 L56 26.6 L58.6 27.6 L56 28.6 L55 31.2 L54 28.6 L51.4 27.6 L54 26.6 Z"/>',
      '<path d="M50 47 L50.8 49.2 L53 50 L50.8 50.8 L50 53 L49.2 50.8 L47 50 L49.2 49.2 Z"/>'
    ].join('');
    svgEl.appendChild(g);
    return g;
  }

  // 기존 키위 단면 SVG의 위치·크기를 건드리지 않고 색만 실시간 보간
  function updateKiwiSvgColors(svgEl, pct) {
    if (!svgEl) return;
    const p = clampPct(pct);
    const pal = getKiwiPalette(p);

    const skinGrad = svgEl.querySelector('radialGradient[id^="kwSkin"], linearGradient[id^="kwSkin"]');
    if (skinGrad) {
      const stops = skinGrad.querySelectorAll('stop');
      if (stops[0]) {
        stops[0].style.transition = 'stop-color 480ms ease';
        stops[0].setAttribute('stop-color', pal.skinLight);
      }
      if (stops[1]) {
        stops[1].style.transition = 'stop-color 480ms ease';
        stops[1].setAttribute('stop-color', pal.skinDark);
      }
    }

    const fleshGrad = svgEl.querySelector('radialGradient[id^="kwFlesh"]');
    if (fleshGrad) {
      const stops = fleshGrad.querySelectorAll('stop');
      const colors = [pal.fleshInner, pal.fleshMid, pal.fleshOuter, pal.fleshEdge];
      stops.forEach((st, idx) => {
        if (!colors[idx]) return;
        st.style.transition = 'stop-color 480ms ease';
        st.setAttribute('stop-color', colors[idx]);
      });
    }

    const rimCircle = svgEl.querySelector('circle[r="20"]');
    if (rimCircle) {
      rimCircle.style.transition = 'fill 480ms ease';
      rimCircle.setAttribute('fill', pal.rim);
    }

    const leafPath = svgEl.querySelector('path[d^="M44 15"]');
    if (leafPath) {
      leafPath.style.transition = 'fill 480ms ease';
      leafPath.setAttribute('fill', pal.leaf);
    }

    const coreEl = svgEl.querySelector('ellipse[rx="7.6"]');
    if (coreEl) {
      coreEl.style.transition = 'fill 480ms ease';
      coreEl.setAttribute('fill', pal.core);
    }

    const sparkles = ensureSparklesGroup(svgEl);
    if (p >= 100) {
      sparkles.style.opacity = '1';
      sparkles.classList.add('kiwi-sparkles-active');
    } else if (p >= 75) {
      sparkles.style.opacity = '0.45';
      sparkles.classList.remove('kiwi-sparkles-active');
    } else {
      sparkles.style.opacity = '0';
      sparkles.classList.remove('kiwi-sparkles-active');
    }
  }

  // 고정 위치용 동적 키위 SVG 생성 (기존 아이콘과 동일 스타일·고유 gradient ID)
  function createDynamicKiwiSvg(uid, size) {
    const safeId = String(uid).replace(/[^a-zA-Z0-9_-]/g, '_');
    const wrap = document.createElement('span');
    wrap.className = 'kiwi-dyn-icon';
    wrap.dataset.kiwiUid = safeId;
    wrap.innerHTML = [
      `<svg viewBox="0 0 64 64" width="${size}" height="${size}" xmlns="${SVG_NS}" aria-hidden="true">`,
      '<defs>',
      `<radialGradient id="kwSkin_${safeId}" cx="40%" cy="35%" r="65%">`,
      '<stop offset="0%" stop-color="#A67C4E"/>',
      '<stop offset="100%" stop-color="#6B4A2B"/>',
      '</radialGradient>',
      `<radialGradient id="kwFlesh_${safeId}" cx="48%" cy="46%" r="54%">`,
      '<stop offset="0%" stop-color="#ECFCCB"/>',
      '<stop offset="35%" stop-color="#9AD64B"/>',
      '<stop offset="78%" stop-color="#4F9A20"/>',
      '<stop offset="100%" stop-color="#266B12"/>',
      '</radialGradient>',
      '</defs>',
      '<path d="M44 15 C48 8, 56 9, 57 14 C54 19, 48 20, 44 15 Z" fill="#266B12"/>',
      '<path d="M45 14.5 C49 13, 52.5 12.5, 55.5 13.5" stroke="#FFFDF0" stroke-width="1.2" stroke-linecap="round" fill="none" opacity="0.72"/>',
      `<circle cx="31" cy="33" r="23" fill="url(#kwSkin_${safeId})"/>`,
      '<circle cx="31" cy="33" r="20" fill="#266B12"/>',
      `<circle cx="31" cy="33" r="18.6" fill="url(#kwFlesh_${safeId})"/>`,
      '<g stroke="#FFFDF0" stroke-width="1.1" opacity="0.6" stroke-linecap="round">',
      '<line x1="31" y1="33" x2="31" y2="17"/><line x1="31" y1="33" x2="39" y2="19"/>',
      '<line x1="31" y1="33" x2="44.8" y2="25"/><line x1="31" y1="33" x2="47" y2="33"/>',
      '<line x1="31" y1="33" x2="44.8" y2="41"/><line x1="31" y1="33" x2="39" y2="47"/>',
      '<line x1="31" y1="33" x2="31" y2="49"/><line x1="31" y1="33" x2="23" y2="47"/>',
      '<line x1="31" y1="33" x2="17.2" y2="41"/><line x1="31" y1="33" x2="15" y2="33"/>',
      '<line x1="31" y1="33" x2="17.2" y2="25"/><line x1="31" y1="33" x2="23" y2="19"/>',
      '</g>',
      '<ellipse cx="31" cy="33" rx="7.6" ry="6.8" fill="#F7FEE7"/>',
      '<g fill="#1E2D1A">',
      '<ellipse cx="31" cy="22.3" rx="1.1" ry="1.8"/><ellipse cx="36.4" cy="23.8" rx="1.1" ry="1.8" transform="rotate(30 36.4 23.8)"/>',
      '<ellipse cx="40.3" cy="27.6" rx="1.1" ry="1.8" transform="rotate(60 40.3 27.6)"/>',
      '<ellipse cx="41.7" cy="33" rx="1.8" ry="1.1"/>',
      '<ellipse cx="40.3" cy="38.4" rx="1.1" ry="1.8" transform="rotate(120 40.3 38.4)"/>',
      '<ellipse cx="36.4" cy="42.2" rx="1.1" ry="1.8" transform="rotate(150 36.4 42.2)"/>',
      '<ellipse cx="31" cy="43.7" rx="1.1" ry="1.8"/>',
      '<ellipse cx="25.6" cy="42.2" rx="1.1" ry="1.8" transform="rotate(-150 25.6 42.2)"/>',
      '<ellipse cx="21.7" cy="38.4" rx="1.1" ry="1.8" transform="rotate(-120 21.7 38.4)"/>',
      '<ellipse cx="20.3" cy="33" rx="1.8" ry="1.1"/>',
      '<ellipse cx="21.7" cy="27.6" rx="1.1" ry="1.8" transform="rotate(-60 21.7 27.6)"/>',
      '<ellipse cx="25.6" cy="23.8" rx="1.1" ry="1.8" transform="rotate(-30 25.6 23.8)"/>',
      '</g>',
      '<path d="M19.5 23 A15.5 15.5 0 0 1 31.5 16.5" stroke="#FFFFFF" stroke-width="1.8" stroke-linecap="round" fill="none" opacity="0.55"/>',
      '</svg>'
    ].join('');
    return wrap;
  }

  // 달성 막대 단색 통일 적용 (그라데이션·쉬머 완전 제거, 키위 색상과 1:1 일치)
  function applyBarStyle(barEl, pct) {
    if (!barEl) return;
    const p = clampPct(pct);
    const solidColor = getProgressColor(p);
    const shadow = p > 0 ? getBarEdgeShadow(p) : 'none';
    const key = `${p}|${solidColor}`;
    if (barEl.dataset.kiwiBarKey === key) return;
    barEl.dataset.kiwiBarKey = key;

    barEl.classList.remove('mint-shimmer-bar');
    if (p >= 100) {
      barEl.classList.add('kiwi-gold-bar-100');
    } else {
      barEl.classList.remove('kiwi-gold-bar-100');
    }

    barEl.style.setProperty('background-image', 'none', 'important');
    barEl.style.setProperty('background-color', solidColor, 'important');
    barEl.style.setProperty('animation', 'none', 'important');
    barEl.style.setProperty('box-shadow', shadow, 'important');
  }

  function applyPctBadgeStyle(el, pct) {
    if (!el) return;
    const p = clampPct(pct);
    if (el.dataset.kiwiPillPct === String(p)) return;
    el.dataset.kiwiPillPct = String(p);

    if (p >= 100) {
      el.style.backgroundColor = '#FFF8D6';
      el.style.border = '1px solid #E5B800';
      el.style.color = '#6B4E00';
    } else if (p >= 75) {
      el.style.backgroundColor = '#FFFBEB';
      el.style.border = '1px solid #E2C200';
      el.style.color = '#6B4E00';
    } else if (p >= 50) {
      el.style.backgroundColor = '#F4F9E2';
      el.style.border = '1px solid #9CB825';
      el.style.color = '#2B4724';
    } else {
      el.style.backgroundColor = '#EBF6DC';
      el.style.border = '1px solid #C2DEA2';
      el.style.color = '#142F10';
    }
  }

  // 1) 홈 달성도 대시보드 (#solo-progress-box)
  function syncSoloDashboard() {
    const box = document.getElementById('solo-progress-box');
    const bar = document.getElementById('my-progress-bar');
    const label = document.getElementById('my-progress-label');
    if (!box || !bar) return;

    const pct = parsePctFromText(label ? label.textContent : '') ?? parsePctFromBar(bar) ?? 0;
    const isComplete = pct >= 100;
    const completeStr = isComplete ? 'true' : 'false';
    if (box.dataset.kiwiComplete !== completeStr) {
      box.dataset.kiwiComplete = completeStr;
    }

    // 기존 왼쪽 키위 아이콘 SVG 색만 제자리에서 변화
    const badgeSvg = document.querySelector('#dashboard-target-badge svg');
    if (badgeSvg && badgeSvg.dataset.kiwiPct !== String(pct)) {
      badgeSvg.dataset.kiwiPct = String(pct);
      updateKiwiSvgColors(badgeSvg, pct);
    }

    // 홈 바 행 레이아웃(상단 % 핀 + 오른쪽 고정 키위) 1회 구성
    const track = bar.parentElement;
    if (track && !track.closest('.kiwi-solo-bar-row')) {
      const row = document.createElement('div');
      row.className = 'kiwi-solo-bar-row';
      const wrap = document.createElement('div');
      wrap.className = 'kiwi-solo-track-wrap';
      const pill = document.createElement('span');
      pill.id = 'kiwi-solo-floating-pct';
      pill.className = 'kiwi-floating-pct';
      const endKiwi = createDynamicKiwiSvg('solo_end', 28);
      endKiwi.id = 'kiwi-solo-end-icon';

      track.parentElement.insertBefore(row, track);
      wrap.appendChild(pill);
      wrap.appendChild(track);
      row.appendChild(wrap);
      row.appendChild(endKiwi);
    }

    applyBarStyle(bar, pct);

    if (label) {
      label.classList.toggle('kiwi-gold-text-100', isComplete);
    }

    const pill = document.getElementById('kiwi-solo-floating-pct');
    if (pill) {
      const textVal = `${pct}%`;
      if (pill.textContent !== textVal) pill.textContent = textVal;
      const clampedLeft = `${Math.max(10, Math.min(90, pct))}%`;
      if (pill.style.left !== clampedLeft) pill.style.left = clampedLeft;
      applyPctBadgeStyle(pill, pct);
    }

    const endIcon = document.getElementById('kiwi-solo-end-icon');
    if (endIcon && endIcon.dataset.kiwiPct !== String(pct)) {
      endIcon.dataset.kiwiPct = String(pct);
      endIcon.dataset.kiwiComplete = completeStr;
      updateKiwiSvgColors(endIcon.querySelector('svg'), pct);
    }
  }

  // 2) 그룹 2분할 달성도 (#split-group-progress-box)
  function syncSplitCard(opts) {
    const pctEl = document.getElementById(opts.pctId);
    const barEl = document.getElementById(opts.barId);
    const statusEl = document.getElementById(opts.statusId);
    if (!pctEl || !barEl) return;

    const card = barEl.closest('#split-group-progress-box > div');
    const pct = parsePctFromText(pctEl.textContent) ?? parsePctFromBar(barEl) ?? 0;
    const isComplete = pct >= 100;
    const completeStr = isComplete ? 'true' : 'false';

    if (card && card.dataset.kiwiComplete !== completeStr) {
      card.dataset.kiwiComplete = completeStr;
    }
    pctEl.classList.toggle('kiwi-gold-text-100', isComplete);
    applyBarStyle(barEl, pct);

    // % 옆에 고정 위치 동적 키위 아이콘 삽입 (1회)
    let icon = document.getElementById(opts.iconId);
    if (!icon) {
      const pctRow = pctEl.parentElement;
      if (pctRow) {
        icon = createDynamicKiwiSvg(opts.iconId, 28);
        icon.id = opts.iconId;
        const leftGroup = document.createElement('div');
        leftGroup.style.display = 'inline-flex';
        leftGroup.style.alignItems = 'center';
        leftGroup.style.gap = '6px';
        pctRow.insertBefore(leftGroup, pctEl);
        leftGroup.appendChild(pctEl);
        leftGroup.appendChild(icon);
      }
    }
    if (icon && icon.dataset.kiwiPct !== String(pct)) {
      icon.dataset.kiwiPct = String(pct);
      icon.dataset.kiwiComplete = completeStr;
      updateKiwiSvgColors(icon.querySelector('svg'), pct);
    }

    if (statusEl) {
      if (isComplete) {
        if (statusEl.textContent !== opts.completeLabel && !statusEl.dataset.origStatusText) {
          statusEl.dataset.origStatusText = statusEl.textContent;
        }
        statusEl.classList.add('kiwi-gold-badge');
        if (statusEl.textContent !== opts.completeLabel) {
          statusEl.textContent = opts.completeLabel;
        }
      } else {
        if (statusEl.classList.contains('kiwi-gold-badge')) {
          statusEl.classList.remove('kiwi-gold-badge');
          if (statusEl.textContent === opts.completeLabel && statusEl.dataset.origStatusText) {
            statusEl.textContent = statusEl.dataset.origStatusText;
          }
          delete statusEl.dataset.origStatusText;
        }
      }
    }
  }

  function syncSplitDashboard() {
    syncSplitCard({
      pctId: 'split-my-pct',
      barId: 'split-my-bar',
      statusId: 'split-my-status',
      iconId: 'kiwi_split_my',
      completeLabel: '골드키위 완주!'
    });
    syncSplitCard({
      pctId: 'split-group-pct',
      barId: 'split-group-bar',
      statusId: 'split-group-status',
      iconId: 'kiwi_split_group',
      completeLabel: '전원 수확 완료!'
    });
  }

  // 3) 팀원 리스트 달성도 ([id^="peer-card-"])
  function syncPeerCards() {
    const cards = document.querySelectorAll('[id^="peer-card-"]');
    cards.forEach((card, idx) => {
      const bar = card.querySelector('div.rounded-full.overflow-hidden > div');
      const pctBadge = Array.from(card.querySelectorAll('span')).find((sp) => /^\d{1,3}%$/.test(sp.textContent.trim()));
      const pct = parsePctFromText(pctBadge ? pctBadge.textContent : '') ?? parsePctFromBar(bar) ?? 0;
      const isComplete = pct >= 100;
      const completeStr = isComplete ? 'true' : 'false';

      if (card.dataset.kiwiComplete !== completeStr) {
        card.dataset.kiwiComplete = completeStr;
      }
      applyBarStyle(bar, pct);

      if (pctBadge) {
        if (isComplete) {
          if (!pctBadge.dataset.origClass) {
            pctBadge.dataset.origClass = pctBadge.className;
          }
          pctBadge.classList.add('kiwi-gold-badge');
          pctBadge.classList.remove('bg-[#1E3E18]', 'text-white', 'bg-black/[0.06]', 'text-[#496240]');
        } else if (pctBadge.classList.contains('kiwi-gold-badge')) {
          if (pctBadge.dataset.origClass) {
            pctBadge.className = pctBadge.dataset.origClass;
            delete pctBadge.dataset.origClass;
          } else {
            pctBadge.classList.remove('kiwi-gold-badge');
          }
        }

        let icon = card.querySelector('.kiwi-peer-dyn-icon');
        if (!icon) {
          const uid = `peer_${card.id || idx}_${idx}`;
          icon = createDynamicKiwiSvg(uid, 18);
          icon.classList.add('kiwi-peer-dyn-icon');
          pctBadge.insertAdjacentElement('afterend', icon);
        }
        if (icon.dataset.kiwiPct !== String(pct)) {
          icon.dataset.kiwiPct = String(pct);
          icon.dataset.kiwiComplete = completeStr;
          updateKiwiSvgColors(icon.querySelector('svg'), pct);
        }
      }
    });
  }

  // 4) 팀원 프로필 모달 (#peer-profile-modal)
  function syncPeerModal() {
    const pctText = document.getElementById('peer-modal-progress-text');
    const bar = document.getElementById('peer-modal-progress-bar');
    if (!pctText || !bar) return;

    const pct = parsePctFromText(pctText.textContent) ?? parsePctFromBar(bar) ?? 0;
    const isComplete = pct >= 100;

    pctText.classList.toggle('kiwi-gold-text-100', isComplete);
    applyBarStyle(bar, pct);

    let icon = document.getElementById('kiwi_peer_modal_icon');
    if (!icon && pctText.parentElement) {
      icon = createDynamicKiwiSvg('peer_modal', 20);
      icon.id = 'kiwi_peer_modal_icon';
      const wrap = document.createElement('span');
      wrap.style.display = 'inline-flex';
      wrap.style.alignItems = 'center';
      wrap.style.gap = '4px';
      pctText.parentElement.insertBefore(wrap, pctText);
      wrap.appendChild(pctText);
      wrap.appendChild(icon);
    }
    if (icon && icon.dataset.kiwiPct !== String(pct)) {
      icon.dataset.kiwiPct = String(pct);
      icon.dataset.kiwiComplete = isComplete ? 'true' : 'false';
      updateKiwiSvgColors(icon.querySelector('svg'), pct);
    }
  }

  let rafId = null;
  let isApplying = false;

  function applyAll() {
    if (isApplying) return;
    isApplying = true;
    try {
      syncSoloDashboard();
      syncSplitDashboard();
      syncPeerCards();
      syncPeerModal();
    } finally {
      isApplying = false;
    }
  }

  function scheduleApply() {
    if (rafId !== null) return;
    rafId = window.requestAnimationFrame(() => {
      rafId = null;
      applyAll();
    });
  }

  function hookGlobalFn(fnName) {
    const orig = window[fnName];
    if (typeof orig !== 'function' || orig.__kiwiGoldHooked) return;
    const wrapped = function () {
      const result = orig.apply(this, arguments);
      scheduleApply();
      return result;
    };
    wrapped.__kiwiGoldHooked = true;
    window[fnName] = wrapped;
  }

  function init() {
    applyAll();

    // 기존 렌더 함수 안전 래핑 (routine-v3.js 수정 없이 자동 동기화)
    ['renderTodayRoutines', 'renderGroupMembers', 'updateGroupSplitDashboard', 'openPeerProfileModal'].forEach(hookGlobalFn);

    // 텍스트/스타일 변화 감시 (중복 변경 방지 가드로 무한 루프 차단)
    const observeIds = ['solo-progress-box', 'split-group-progress-box', 'group-members-list', 'peer-profile-modal'];
    const observer = new MutationObserver(() => {
      if (!isApplying) scheduleApply();
    });
    observeIds.forEach((id) => {
      const el = document.getElementById(id);
      if (el) {
        observer.observe(el, {
          childList: true,
          subtree: true,
          characterData: true,
          attributes: true,
          attributeFilter: ['style']
        });
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  // 콘솔/외부 호출용 헬퍼 공개
  window.KiwiGoldEvolution = {
    refresh: applyAll,
    getProgressColor,
    getBarEdgeShadow,
    getKiwiPalette,
    getStageMeta,
    updateKiwiSvgColors
  };
})();
