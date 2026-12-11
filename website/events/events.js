async function loadEvents() {
  const response = await fetch('/events/events.json', { cache: 'no-cache' });
  if (!response.ok) throw new Error(`Could not load events (HTTP ${response.status}).`);

  const events = await response.json();
  if (!Array.isArray(events)) throw new Error('Expected an array in events.json.');

  const list = document.getElementById('event-list');
  const billboardCard = document.getElementById('gentoo-billboard');
  const detailsTemplate = document.getElementById('event-details');
  const cards = [];
  let addedBillboard = false;

  for (const event of events) {
    if (!event || typeof event !== 'object') continue;

    const hasBillboard = event.id === billboardCard.id;
    if (hasBillboard && addedBillboard) continue;

    const details = detailsTemplate.content.firstElementChild.cloneNode(true);
    for (const field of details.querySelectorAll('[data-field]')) {
      const value = event[field.dataset.field];
      if (typeof value === 'string' && value.trim()) {
        field.textContent = value.trim();
      } else {
        field.remove();
      }
    }

    const hasDetails = details.childElementCount > 0;
    if (!hasBillboard && !hasDetails) continue;

    const card = hasBillboard ? billboardCard.cloneNode(true) : document.createElement('article');
    card.classList.add('event-card');
    if (hasDetails) card.prepend(details);
    cards.push(card);

    addedBillboard ||= hasBillboard;
  }

  list.replaceChildren(...cards);
}

loadEvents().catch((error) => {
  console.error('Could not display event details.', error);
});
