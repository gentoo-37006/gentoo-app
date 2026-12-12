const fs = require('node:fs');
const path = require('node:path');
const { renderEventsPage } = require('../website/events/events.js');

function readEventsPage(directory) {
  const html = fs.readFileSync(path.join(directory, 'index.html'), 'utf8');
  const events = JSON.parse(fs.readFileSync(path.join(directory, 'events.json'), 'utf8'));
  return renderEventsPage(html, events);
}

module.exports = { readEventsPage };
