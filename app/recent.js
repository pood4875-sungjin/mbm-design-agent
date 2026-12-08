// 12-07 사용자 「최근 캠페인은 이런 식으로 최근 캠페인 리스트가 나와야 함」(피그마 Recents 캡처) — 사이드바 「최근」 = 저장된 캠페인 카드 격자.
//   카드: 위 썸네일(소재 한 장을 칸에 꽉 차게 — 탭 미리보기와 같은 __mbmPeekItems), 아래 이름 · 「소재 N종 · 3일 전 수정」. 최근 수정 순.
//   썸네일은 화면에 들어온 카드만 그린다(IntersectionObserver) — 그림 채운 기록(hydrate)과 렌더가 무겁다.
//   「새 캠페인」 화면(제목 「어떤 캠페인을 시작할까요?」 입력)은 그대로 #hero — 오가기는 app/calendar.js 의 홈 화면 고르기(setMode).

const esc = s => String(s ?? '').replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));

/** 사이드바·탭과 같은 이름(app.js campaignName) — 고친 이름 → 채용: 회사 직무 → 행사명 */
export function recentName(c) {
  const ctx = c?.context ?? {};
  if (ctx.userName) return ctx.userName;
  const k = ctx.core ?? {};
  return ctx.kind === 'recruit' ? [k.client, k.role].filter(Boolean).join(' ') || '채용 캠페인' : (k.name || '캠페인');
}

/** 「방금 · 5분 전 · 3시간 전 · 어제 · 3일 전 · 2주 전 · 3개월 전 · 1년 전」 */
export function agoKo(t, now = Date.now()) {
  const ms = now - new Date(t ?? 0).getTime();
  if (!t || !Number.isFinite(ms)) return '';
  const m = Math.floor(ms / 60000), h = Math.floor(m / 60), d = Math.floor(h / 24);
  if (m < 1) return '방금';
  if (m < 60) return `${m}분 전`;
  if (h < 24) return `${h}시간 전`;
  if (d < 2) return '어제';
  if (d < 14) return `${d}일 전`;
  if (d < 60) return `${Math.floor(d / 7)}주 전`;
  if (d < 365) return `${Math.floor(d / 30)}개월 전`;
  return `${Math.floor(d / 365)}년 전`;
}

// 12-07 사용자 「상단 핀 고정 기능도 넣어줘」(피그마 카드 오른쪽 위 별) — 별을 누르면 고정, 고정한 캠페인이 맨 앞. 이 브라우저에만 저장
const PIN_KEY = 'mbm-recent-pins';
export const loadPins = () => { try { const a = JSON.parse(localStorage.getItem(PIN_KEY) ?? '[]'); return Array.isArray(a) ? a.filter(x => typeof x === 'string') : []; } catch { return []; } };
const savePins = a => { try { localStorage.setItem(PIN_KEY, JSON.stringify(a)); } catch {} };
/** 고정한 것 먼저(고정한 순서 그대로 — 나중에 고정한 게 앞), 그다음 최근 수정 순 */
export function orderRecent(list, pins) {
  const at = new Map(pins.map((id, i) => [id, i]));
  return list.slice().sort((a, b) => {
    const pa = at.has(a.id), pb = at.has(b.id);
    if (pa !== pb) return pa ? -1 : 1;
    if (pa) return at.get(b.id) - at.get(a.id);
    return String(b.savedAt ?? '').localeCompare(String(a.savedAt ?? ''));
  });
}
// 12-07 사용자 「핀 아이콘으로 만들어줘」 — 별 → 압정(머리 · 몸통 · 바늘). 고정하면 채운 파랑
const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="pinBody" d="M8.5 3.5h7M9.5 3.5v5.2L6.5 13v1.5h11V13l-3-4.3V3.5"/><path d="M12 14.5V21"/></svg>';

export function mountRecent({ host, campStore, openCampaign, onNew }) {
  const sec = document.createElement('section');
  sec.id = 'recentView'; sec.hidden = true; sec.setAttribute('aria-label', '최근 캠페인');
  host.after(sec);
  let pins = loadPins();
  const list = () => orderRecent(campStore?.isReady?.() ? campStore.list() : [], pins);

  let io = null;
  function render() {
    const cs = list();
    sec.innerHTML = `
      <div class="rcBar"><h2>최근 캠페인</h2>${cs.length ? `<span class="rcCnt">${cs.length}</span>` : ''}
        <button type="button" class="calPill pri" data-new><svg class="ic" aria-hidden="true" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>새 캠페인</button></div>
      ${cs.length ? `<div class="rcGrid">${cs.map(c => {
        const n = c.artifacts?.length ?? 0, t = c.logoThumb;
        const pinned = pins.includes(c.id);
        // 카드 안에 별 버튼이 있어 카드는 button 이 아닌 링크 역할 div(Enter·Space 로 열림)
        return `<div class="rcCard${pinned ? ' pinned' : ''}" data-id="${esc(c.id)}" role="link" tabindex="0" aria-label="${esc(recentName(c))} 열기">
          <button type="button" class="rcPin" data-pin="${esc(c.id)}" aria-pressed="${pinned}" aria-label="${pinned ? '고정 풀기' : '위에 고정'}" title="${pinned ? '고정 풀기' : '위에 고정'}">${STAR}</button>
          <span class="rcThumb${t?.tile === 'dark' ? ' dark' : ''}" data-thumb="${esc(c.id)}">${t?.src ? `<img src="${esc(t.src)}" alt="">` : `<b>${esc(recentName(c).slice(0, 2))}</b>`}</span>
          <span class="rcMeta"><span class="rcIco${t?.src ? (t.tile === 'dark' ? ' dark' : ' light') : ''}" aria-hidden="true">${t?.src ? `<img src="${esc(t.src)}" alt="">` : ''}</span>
            <span class="rcTxt"><b>${esc(recentName(c))}</b><small>${[n ? `소재 ${n}종` : '', c.savedAt ? `${agoKo(c.savedAt)} 수정` : ''].filter(Boolean).join(' · ')}</small></span></span>
        </div>`;
      }).join('')}</div>` : `<div class="rcEmpty"><p>아직 만든 캠페인이 없어요.</p><button type="button" class="calPill" data-new>새 캠페인 만들기</button></div>`}`;
    // 썸네일 — 보이는 카드만, 소재 중 칸 비율에 가장 가까운 한 장을 꽉 차게(넘치는 쪽은 가운데 기준 잘림)
    io?.disconnect();
    io = typeof IntersectionObserver === 'function' ? new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { io.unobserve(e.target); drawThumb(e.target); } }), { root: sec, rootMargin: '200px' }) : null;
    // 지금 화면 안에 있는 카드는 바로 그린다(창이 뒤에 있으면 관찰자가 늦게 부를 수 있다) — 나머지는 스크롤로 들어올 때
    setTimeout(() => {   // rAF 는 창이 뒤에 있으면 안 돈다
      const vb = sec.getBoundingClientRect();
      sec.querySelectorAll('[data-thumb]').forEach(el => {
        const r = el.getBoundingClientRect();
        if (!io || (r.top < vb.bottom + 200 && r.bottom > vb.top - 200)) drawThumb(el); else io.observe(el);
      });
    }, 0);
  }
  function drawThumb(tile) {
    const id = tile.dataset.thumb;
    if (!campStore?.hydrate || !window.__mbmPeekItems) return;
    campStore.hydrate(id).then(full => {
      if (!tile.isConnected) return;
      const its = window.__mbmPeekItems(full, 99); if (!its.length) return;
      const TW = tile.clientWidth, TH = tile.clientHeight, R = TW / TH;
      if (!TW || !TH) return;
      const best = its.reduce((p, i) => Math.abs(Math.log(i.w / i.h / R)) < Math.abs(Math.log(p.w / p.h / R)) ? i : p);
      // 12-07 사용자 「썸네일 비율에 맞게 썸네일 칸(카드) 크기를 잡으라」 — 꽉 채우되 자르지 않는다: 칸 높이를 고른 소재 비율로(폭에 맞춰 축소).
      //   너무 길쭉한 소재는 카드가 지나치게 커지므로 칸 비율(16:9)에 가장 가까운 소재를 고르고, 높이는 폭의 0.4~1.25배 안
      const k = TW / best.w, H = Math.round(Math.min(Math.max(best.h * k, TW * .4), TW * 1.25));
      tile.style.aspectRatio = 'auto'; tile.style.height = `${H}px`;
      const f = document.createElement('iframe');
      f.width = best.w; f.height = best.h; f.tabIndex = -1; f.setAttribute('aria-hidden', 'true'); f.loading = 'lazy';
      f.style.transform = `translate(0px,${Math.round((H - best.h * k) / 2)}px) scale(${k})`;
      f.srcdoc = best.doc;
      tile.classList.add('shot'); tile.replaceChildren(f);
    }).catch(() => {});
  }
  sec.onclick = e => {
    if (e.target.closest('[data-new]')) return onNew?.();
    const p = e.target.closest('[data-pin]');
    if (p) { const id = p.dataset.pin; pins = pins.includes(id) ? pins.filter(x => x !== id) : [...pins, id]; savePins(pins); render(); sec.querySelector(`[data-pin="${CSS.escape(id)}"]`)?.focus(); return; }
    const c = e.target.closest('[data-id]'); if (c) openCampaign?.(c.dataset.id);
  };
  sec.onkeydown = e => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('.rcCard')) { e.preventDefault(); openCampaign?.(e.target.dataset.id); }
  };
  addEventListener('storage', e => { if (e.key === PIN_KEY) { pins = loadPins(); if (!sec.hidden) render(); } });
  return { el: sec, render };
}
