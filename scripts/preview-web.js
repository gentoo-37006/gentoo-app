const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { readEventsPage } = require('./events-page');

const siteOnly = process.argv.includes('--site-only');
const root = path.resolve(__dirname, siteOnly ? '../website' : '../dist');
const eventsPage = path.join(root, 'events', 'index.html');
const legacyRoutes = new Set([
  'sign-in', 'pending', 'downloads', 'projects', 'inventory', 'competition',
  'scouting', 'picklist', 'talkie', 'schedule', 'driver-station', 'notifications',
  'settings', 'admin',
]);
const mimeTypes = {
  '.html': 'text/html; charset=utf-8', '.js': 'application/javascript',
  '.css': 'text/css', '.json': 'application/json', '.png': 'image/png',
  '.ico': 'image/x-icon', '.svg': 'image/svg+xml', '.webp': 'image/webp',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.avif': 'image/avif',
  '.mp4': 'video/mp4', '.webm': 'video/webm',
};

const server = http.createServer((request, response) => {
  try {
    const url = new URL(request.url, 'http://localhost');
    const pathname = decodeURIComponent(url.pathname);
    if (!siteOnly && legacyRoutes.has(pathname.split('/')[1])) {
      response.writeHead(302, { Location: `/app${url.pathname}${url.search}` });
      response.end();
      return;
    }
    let file = path.resolve(root, `.${pathname}`);
    if (file !== root && !file.startsWith(`${root}${path.sep}`)) {
      response.writeHead(403).end();
      return;
    }
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    if (!siteOnly && !fs.existsSync(file) && (pathname === '/app' || pathname.startsWith('/app/'))) {
      file = path.join(root, 'app/index.html');
    }
    // One static page serves every scouting card; it reads the team from the path.
    if (!fs.existsSync(file) && pathname.startsWith('/allianceinfo/')) {
      file = path.join(root, 'allianceinfo/index.html');
    }
    if (!fs.existsSync(file)) {
      response.writeHead(404).end('Not found');
      return;
    }
    let eventsHtml = null;
    if (siteOnly && file === eventsPage) {
      try {
        eventsHtml = readEventsPage(path.dirname(file));
      } catch (error) {
        console.error('Could not render the Events preview:', error.message);
      }
    }
    response.writeHead(200, {
      'Content-Type': pathname === '/.well-known/apple-app-site-association'
        ? 'application/json' : mimeTypes[path.extname(file).toLowerCase()] ?? 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    if (eventsHtml === null) {
      fs.createReadStream(file).pipe(response);
    } else {
      response.end(eventsHtml);
    }
  } catch {
    response.writeHead(400).end('Bad request');
  }
});

server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') server.listen(0, '127.0.0.1');
  else throw error;
});
server.listen(Number(process.env.PORT) || (siteOnly ? 4174 : 4173), '127.0.0.1', () => {
  console.log(`Team website: http://127.0.0.1:${server.address().port}`);
  if (!siteOnly) {
    console.log(`Gentoo app: http://127.0.0.1:${server.address().port}/app`);
    console.log(`Scouting card: http://127.0.0.1:${server.address().port}/allianceinfo/<team>`);
  }
});
