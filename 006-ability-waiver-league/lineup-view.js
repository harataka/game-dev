// 打順の並び替え（002 の操作：≡ のドラッグ、↑↓、2人を順にタップ）。onSwap と onOrder に結果を返す
// view.js を先に読み込む

const SLIDE_MS = 160;
const SCROLL_EDGE = 80;
const SCROLL_MAX = 14;

// list の li は card.key（守備位置）を持つ。order は、今の並びの key の配列
function enableReorder(list, order, onOrder) {
  let dragging = false;
  let selected = null;

  const commit = (next) => onOrder(next);
  const swap = (a, b) => {
    const next = [...order];
    const i = next.indexOf(a);
    const j = next.indexOf(b);
    [next[i], next[j]] = [next[j], next[i]];
    commit(next);
  };
  const select = (key) => {
    selected = key;
    for (const card of list.children) card.classList.toggle('selected', card.key === key);
  };

  list.addEventListener('touchmove', (e) => { if (dragging) e.preventDefault(); }, { passive: false });
  list.addEventListener('contextmenu', (e) => e.preventDefault());
  list.addEventListener('click', (event) => {
    const card = event.target.closest('li');
    if (!card || dragging || event.target.closest('button, .handle, details')) return;
    if (!selected || selected === card.key) select(selected ? null : card.key);
    else swap(selected, card.key);
  });
  list.addEventListener('pointerdown', (event) => {
    const card = event.target.closest('li');
    if (!card || !event.isPrimary || event.button !== 0 || dragging || !event.target.closest('.handle')) return;
    event.preventDefault();
    select(null);
    startDrag(event.pointerId, card, event.clientY);
  });

  // DOM を並べ替え、位置が変わったカードを元の位置からすべらせる
  const slide = (except, change) => {
    const items = [...list.children].filter((el) => el !== except);
    const before = items.map((el) => el.getBoundingClientRect().top);
    items.forEach((el) => el.getAnimations().forEach((animation) => animation.cancel()));
    change();
    items.forEach((el, i) => {
      const delta = before[i] - el.getBoundingClientRect().top;
      if (delta) el.animate([{ transform: `translateY(${delta}px)` }, { transform: 'none' }], { duration: SLIDE_MS, easing: 'ease-out' });
    });
  };

  function startDrag(pointerId, card, startY) {
    dragging = true;
    navigator.vibrate?.(15);
    const rect = card.getBoundingClientRect();
    const grabOffset = startY - rect.top;
    const gap = element('li', 'placeholder');
    gap.style.height = `${rect.height}px`;
    card.before(gap);
    Object.assign(card.style, { top: `${rect.top}px`, left: `${rect.left}px`, width: `${rect.width}px`, height: `${rect.height}px` });
    card.classList.add('dragging');

    let y = startY;
    let frame = 0;
    const others = () => [...list.children].filter((el) => el !== card && el !== gap);
    const place = () => {
      card.style.top = `${y - grabOffset}px`;
      const center = y - grabOffset + rect.height / 2;
      const cards = others();
      const listTop = list.getBoundingClientRect().top - list.offsetTop;
      const index = cards.filter((el) => listTop + el.offsetTop + el.offsetHeight / 2 < center).length;
      const current = cards.filter((el) => gap.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_PRECEDING).length;
      if (index !== current) slide(card, () => list.insertBefore(gap, cards[index] || null));
    };
    const autoScroll = () => {
      const depth = y < SCROLL_EDGE ? y - SCROLL_EDGE : Math.max(0, y - (window.innerHeight - SCROLL_EDGE));
      if (depth) {
        const from = window.scrollY;
        window.scrollBy(0, Math.max(-1, Math.min(1, depth / SCROLL_EDGE)) * SCROLL_MAX);
        if (window.scrollY !== from) place();
      }
      frame = requestAnimationFrame(autoScroll);
    };
    const onMove = (e) => {
      if (e.pointerId !== pointerId) return;
      y = e.clientY;
      place();
    };
    const onEnd = (e) => {
      if (e.pointerId !== pointerId) return;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onEnd);
      window.removeEventListener('pointercancel', onEnd);
      cancelAnimationFrame(frame);
      dragging = false;
      if (!card.isConnected || !gap.isConnected) return;
      gap.replaceWith(card);
      card.classList.remove('dragging');
      card.removeAttribute('style');
      const next = [...list.children].map((li) => li.key);
      if (next.some((key, i) => key !== order[i])) commit(next);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
    frame = requestAnimationFrame(autoScroll);
  }
}
