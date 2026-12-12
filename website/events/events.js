const eventCardsMarker = /<!-- event-cards:start -->[\s\S]*?<!-- event-cards:end -->/;
const mediaBase = new URL('https://gentoo.invalid/events/');

function readText(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function escapeHtml(value) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

function readMedia(item) {
  const type = item?.type;
  if (type !== 'billboard' && type !== 'image' && type !== 'video') return null;
  const labels = {
    beforeLabel: readText(item['before-label']),
    afterLabel: readText(item['after-label']),
  };
  if (type === 'billboard') return { type, ...labels };
  const src = readText(item.src);
  if (!src) return null;

  try {
    const url = new URL(src, mediaBase);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    return {
      type,
      src: url.origin === mediaBase.origin ? url.pathname + url.search + url.hash : url.href,
      alt: readText(item.alt),
      caption: readText(item.caption),
      ...labels,
    };
  } catch {
    return null;
  }
}

function renderMedia(media) {
  if (media.type === 'video') {
    const label = escapeHtml(media.alt || media.caption || 'Event video');
    return `<video src="${escapeHtml(media.src)}" aria-label="${label}" controls preload="none"></video>`;
  }

  const image = media.type === 'billboard'
    ? '<img class="billboard-image" src="/events/billboard.svg" width="1200" height="800" alt="GENTOO #37006 surrounded by handwritten sticky notes about sustainability" />'
    : `<img src="${escapeHtml(media.src)}" alt="${escapeHtml(media.alt)}" loading="lazy" />`;
  const before = media.beforeLabel
    ? `<span class="event-image-label event-image-label-before">${escapeHtml(media.beforeLabel)}</span>` : '';
  const after = media.afterLabel
    ? `<span class="event-image-label event-image-label-after">${escapeHtml(media.afterLabel)}</span>` : '';
  return before + image + after;
}

function renderCard(event, index) {
  const media = Array.isArray(event.media) ? event.media.map(readMedia).filter(Boolean) : [];
  let cover = readMedia(event.cover);
  if (cover?.type === 'video') cover = null;
  if (event.cover == null) {
    cover = media.find(({ type }) => type === 'billboard');
    if (!cover && event.id === 'gentoo-billboard' && !Array.isArray(event.media)) {
      cover = { type: 'billboard' };
    }
  }

  const date = readText(event.date);
  const location = readText(event.location);
  const description = readText(event.description);
  const title = readText(event.title);
  if (!title && !date && !location && !description && !cover && !media.length) return '';

  const titleId = `event-title-${index}`;
  const titleText = escapeHtml(title || (cover?.type === 'billboard' ? 'Gentoo billboard' : 'Event'));
  const fields = [
    `<span class="event-card-title" id="${titleId}">${titleText}</span>`,
    ...[date, location].filter(Boolean).map((text) => `<span class="event-meta">${escapeHtml(text)}</span>`),
  ].join('\n');
  const coverHtml = cover ? `<span class="event-cover">${renderMedia(cover)}</span>` : '';
  const attachments = media.filter((item) => item.type !== 'billboard' || cover?.type !== 'billboard');
  const mediaHtml = attachments.map((item) => {
    const caption = item.caption ? `<figcaption>${escapeHtml(item.caption)}</figcaption>` : '';
    return `<figure>${renderMedia(item)}${caption}</figure>`;
  }).join('\n');

  return `<article class="event-card">
    <button type="button" class="event-summary" aria-haspopup="dialog" aria-controls="event-dialog" aria-labelledby="${titleId}">
      ${fields}
      ${coverHtml}
    </button>
    <template class="event-extra">
      ${description ? `<p class="event-description">${escapeHtml(description)}</p>` : ''}
      ${mediaHtml ? `<div class="event-media">${mediaHtml}</div>` : ''}
    </template>
  </article>`;
}

function renderCards(events) {
  if (!Array.isArray(events)) throw new Error('Expected an array in events.json.');
  const cards = events.map((event, index) => (
    event && typeof event === 'object' ? renderCard(event, index) : ''
  )).filter(Boolean);
  return cards.join('\n') || '<p class="event-status" role="status">No events are listed yet.</p>';
}

function renderEventsPage(html, events) {
  if (!eventCardsMarker.test(html)) throw new Error('Events page is missing its card template.');
  return html
    .replace(eventCardsMarker, () => renderCards(events))
    .replace('id="event-list"', 'id="event-list" data-events-rendered');
}

function initEventDialog(list) {
  const dialog = document.getElementById('event-dialog');
  const title = document.getElementById('event-dialog-title');
  const body = dialog.querySelector('.event-dialog-body');

  list.addEventListener('click', (event) => {
    const button = event.target.closest('.event-summary');
    if (!button || dialog.open) return;

    const template = button.closest('.event-card').querySelector('.event-extra');
    const details = template?.content.cloneNode(true) ?? document.createDocumentFragment();
    const cover = button.querySelector('.event-cover');
    if (cover) details.insertBefore(cover.cloneNode(true), details.querySelector('.event-media'));

    title.textContent = button.querySelector('.event-card-title').textContent;
    const metadata = Array.from(button.querySelectorAll('.event-meta'), (field) => field.cloneNode(true));
    body.replaceChildren(...metadata, details);

    button.focus({ preventScroll: true });
    dialog.showModal();
    body.scrollTop = 0;
  });

  dialog.querySelector('.event-dialog-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    for (const video of body.querySelectorAll('video')) video.pause();
    body.replaceChildren();
  });
}

function initEventPage() {
  const list = document.getElementById('event-list');
  initEventDialog(list);
  if (list.hasAttribute('data-events-rendered')) return;

  const dataUrl = new URL('events.json', document.currentScript.src);
  fetch(dataUrl, { cache: 'no-cache' }).then(async (response) => {
    if (!response.ok) throw new Error(`Could not load events (HTTP ${response.status}).`);
    list.innerHTML = renderCards(await response.json());
  }).catch((error) => {
    console.error('Could not display event details.', error);
    const status = document.getElementById('event-status');
    status.textContent = 'Event details couldn’t be loaded.';
    status.hidden = false;
  });
}

if (typeof module === 'undefined') {
  initEventPage();
} else {
  module.exports = { renderEventsPage };
}
