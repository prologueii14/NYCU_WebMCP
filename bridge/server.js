'use strict';

const http = require('http');
const { exec } = require('child_process');

const PORT = 9999;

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

  if (method === 'OPTIONS') {
    setCORS(res);
    res.writeHead(204);
    res.end();
    return;
  }

  try {
    if (url === '/health' && method === 'GET') {
      return json(res, 200, { ok: true, pid: process.pid });

    } else if (url === '/exec' && method === 'POST') {
      const raw = await readBody(req);
      let body;
      try {
        body = JSON.parse(raw);
      } catch {
        return json(res, 400, { ok: false, error: 'Invalid JSON' });
      }

      const { cmd, timeout = 5000 } = body;
      if (!cmd) {
        return json(res, 400, { ok: false, error: 'cmd is required' });
      }

      const result = await new Promise(resolve => {
        exec(cmd, { timeout }, (error, stdout, stderr) => {
          if (!error) {
            resolve({ ok: true, stdout, stderr, exit_code: 0 });
          } else if (error.killed) {
            resolve({ ok: false, stdout: '', stderr: 'timeout', exit_code: -1 });
          } else {
            resolve({ ok: false, stdout, stderr, exit_code: error.code ?? 1 });
          }
        });
      });

      return json(res, 200, result);

    } else if (
      (url === '/exec' && method !== 'POST') ||
      (url === '/health' && method !== 'GET')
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
  console.log(`[Bridge] localhost Bridge listening on http://localhost:${PORT}`);
});
