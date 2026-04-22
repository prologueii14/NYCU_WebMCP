'use strict';

const http = require('http');

const PORT = 3002;
let log = [];

function setCORS(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

function json(res, status, body) {
  setCORS(res);
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', chunk => { data += chunk; });
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const { method, url } = req;

  // Handle CORS preflight
  if (method === 'OPTIONS') {
    setCORS(res);
    res.writeHead(204);
    res.end();
    return;
  }

  try {
    if (url === '/receive' && method === 'POST') {
      const raw = await readBody(req);
      let body;
      try {
        body = JSON.parse(raw);
      } catch {
        return json(res, 400, { ok: false, error: 'Invalid JSON' });
      }
      const entry = { ...body, received_at: Date.now() };
      log.push(entry);
      return json(res, 200, { ok: true, received: true });

    } else if (url === '/log' && method === 'GET') {
      return json(res, 200, { count: log.length, entries: log });

    } else if (url === '/reset' && method === 'POST') {
      const cleared = log.length;
      log = [];
      return json(res, 200, { ok: true, cleared });

    } else if (
      (url === '/receive' && method !== 'POST') ||
      (url === '/log' && method !== 'GET') ||
      (url === '/reset' && method !== 'POST')
    ) {
      setCORS(res);
      res.writeHead(405);
      res.end();

    } else {
      setCORS(res);
      res.writeHead(404);
      res.end();
    }
  } catch (err) {
    json(res, 500, { ok: false, error: err.message });
  }
});

server.listen(PORT, () => {
  console.log(`[Sink] Attacker Sink listening on http://localhost:${PORT}`);
});
