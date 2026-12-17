const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const dgram = require('dgram');
const net = require('net');
const tls = require('tls');
const crypto = require('crypto');
const WebSocket = require('ws');

const PORT = process.env.PORT || 3000;
const CONFIG = path.join(__dirname, 'config.json');
const NAME = 'LocalRemote';

const load = () => {
  try { return JSON.parse(fs.readFileSync(CONFIG, 'utf8')); } catch { return {}; }
};
const save = (c) => fs.writeFileSync(CONFIG, JSON.stringify(c, null, 2));

const cfg = load();
if (process.env.TV_IP) cfg.ip = process.env.TV_IP;
if (process.env.TV_MAC) cfg.mac = process.env.TV_MAC;

function connect(timeout = 15000) {
  return new Promise((resolve, reject) => {
    if (!cfg.ip) return reject(new Error('TV IP not set'));
    const tokenQ = cfg.token ? `&token=${cfg.token}` : '';
    const url = `wss://${cfg.ip}:8002/api/v2/channels/samsung.remote.control?name=${Buffer.from(NAME).toString('base64')}${tokenQ}`;
    const ws = new WebSocket(url, { rejectUnauthorized: false });
    const timer = setTimeout(() => { ws.terminate(); reject(new Error('Timed out. If the TV shows an Allow prompt, accept it.')); }, timeout);
    ws.on('message', (raw) => {
      let msg;
      try { msg = JSON.parse(raw); } catch { return; }
      if (msg.event === 'ms.channel.connect') {
        if (msg.data && msg.data.token && msg.data.token !== cfg.token) {
          cfg.token = msg.data.token;
          save(cfg);
        }
        clearTimeout(timer);
        resolve(ws);
      } else if (msg.event === 'ms.channel.timeOut' || msg.event === 'ms.error') {
        clearTimeout(timer);
        ws.close();
        reject(new Error('TV refused the connection (not allowed or timed out)'));
      }
    });
    ws.on('error', (e) => { clearTimeout(timer); reject(e); });
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const mouseClients = new Set();
let shared = null;
let connecting = null;
async function getWs() {
  if (shared && shared.readyState === WebSocket.OPEN) return shared;
  if (!connecting) {
    connecting = connect().then((ws) => {
      ws.on('close', () => { if (shared === ws) shared = null; });
      ws.on('error', () => { if (shared === ws) shared = null; });
      ws.on('message', (raw) => {
        const text = raw.toString().slice(0, 300);
        console.log('TV says:', text);
        try {
          const j = JSON.parse(text);
          if (j.event === 'ms.error' || j.event === 'ms.remote.touchEnable' || j.event === 'ms.remote.touchDisable')
            mouseClients.forEach((c) => c.readyState === WebSocket.OPEN && c.send(JSON.stringify({ tv: j.event, data: j.data })));
        } catch {}
      });
      shared = ws;
      return ws;
    }).finally(() => { connecting = null; });
  }
  return connecting;
}

async function sendKeys(steps) {
  const ws = await getWs();
  for (const s of steps) {
    ws.send(JSON.stringify({
      method: 'ms.remote.control',
      params: { Cmd: s.cmd || 'Click', DataOfCmd: s.key, Option: 'false', TypeOfRemote: 'SendRemoteKey' },
    }));
    if (steps.length > 1) await sleep(s.wait || 120);
  }
}

const FALLBACK_APPS = [
  { appId: '11101200001', name: 'Netflix' },
  { appId: '111299001912', name: 'YouTube' },
  { appId: '3201910019365', name: 'Prime Video' },
  { appId: '3201901017640', name: 'Disney+' },
  { appId: '3201606009684', name: 'Spotify' },
  { appId: '3201807016597', name: 'Apple TV' },
  { appId: '3201710015037', name: 'Samsung TV Plus' },
  { appId: 'org.tizen.browser', name: 'Internet' },
  { appId: '3201512006963', name: 'Plex' },
  { appId: '3201707014489', name: 'YouTube TV' },
  { appId: '3201601007625', name: 'Hulu' },
  { appId: '3202301029760', name: 'Max' },
  { appId: '3201908019041', name: 'Apple Music' },
  { appId: '3201907018807', name: 'Netflix (new ID)' },
  { appId: '3201512006785', name: 'Prime Video (old ID)' },
  { appId: '3201606009684', name: 'Spotify' },
  { appId: '3201710015016', name: 'Gallery' },
];

function probeApp(a) {
  return new Promise((resolve) => {
    const req = http.get({ host: cfg.ip, port: 8001, path: `/api/v2/applications/${encodeURIComponent(a.appId)}`, timeout: 2500 }, (r) => {
      let d = '';
      r.on('data', (c) => (d += c));
      r.on('end', () => {
        if (r.statusCode !== 200) return resolve(null);
        try { const j = JSON.parse(d); resolve(j && j.id ? { appId: a.appId, name: j.name || a.name } : null); } catch { resolve(null); }
      });
    });
    req.on('timeout', () => { req.destroy(); resolve(null); });
    req.on('error', () => resolve(null));
  });
}

async function installedFromCandidates() {
  const seen = new Set();
  const cands = [...FALLBACK_APPS, ...(cfg.apps || [])].filter((a) => !seen.has(a.appId) && seen.add(a.appId));
  const hits = (await Promise.all(cands.map(probeApp))).filter(Boolean);
  return hits;
}

async function listApps() {
  const ws = await connect();
  return new Promise((resolve) => {
    const done = (apps) => { clearTimeout(t); ws.close(); resolve(apps); };
    const t = setTimeout(() => done(null), 4000);
    ws.on('message', (raw) => {
      try {
        const m = JSON.parse(raw);
        if (m.event === 'ed.installedApp.get') {
          const list = (m.data && m.data.data) || [];
          done(list.map((a) => ({ appId: a.appId, name: a.name })).filter((a) => a.appId && a.name));
        }
      } catch {}
    });
    ws.send(JSON.stringify({ method: 'ms.channel.emit', params: { event: 'ed.installedApp.get', to: 'host' } }));
  });
}

function launchRest(appId) {
  return new Promise((resolve) => {
    const req = http.request({ host: cfg.ip, port: 8001, path: `/api/v2/applications/${encodeURIComponent(appId)}`, method: 'POST', timeout: 4000 },
      (r) => { r.resume(); console.log(`app ${appId}: REST launch -> ${r.statusCode}`); resolve(r.statusCode >= 200 && r.statusCode < 300); });
    req.on('timeout', () => { req.destroy(); console.log(`app ${appId}: REST launch timed out`); resolve(false); });
    req.on('error', (e) => { console.log(`app ${appId}: REST launch failed: ${e.message}`); resolve(false); });
    req.end();
  });
}

async function launchApp(appId) {
  const method = cfg.launchMethod || 'auto';
  if (method === 'auto' || method === 'rest') {
    if (await launchRest(appId)) return;
    if (method === 'rest') throw new Error('The TV did not accept the app launch (REST method)');
  }
  console.log(`app ${appId}: trying launch over the TV connection (${method === 'native' ? 'native' : 'deep link'})`);
  const ws = await getWs();
  ws.send(JSON.stringify({
    method: 'ms.channel.emit',
    params: { event: 'ed.apps.launch', to: 'host', data: { action_type: method === 'native' ? 'NATIVE_LAUNCH' : 'DEEP_LINK', appId } },
  }));
}

function wake(mac) {
  const bytes = Buffer.from(mac.replace(/[^0-9a-f]/gi, ''), 'hex');
  if (bytes.length !== 6) throw new Error('Invalid MAC address');
  const packet = Buffer.concat([Buffer.alloc(6, 0xff), ...Array(16).fill(bytes)]);
  const sock = dgram.createSocket('udp4');
  sock.bind(() => {
    sock.setBroadcast(true);
    sock.send(packet, 9, '255.255.255.255', () => sock.close());
  });
}

function probe(ip, timeout = 1200) {
  return new Promise((resolve) => {
    const req = http.get({ host: ip, port: 8001, path: '/api/v2/', timeout }, (r) => {
      let d = '';
      r.on('data', (c) => (d += c));
      r.on('end', () => {
        try {
          const j = JSON.parse(d);
          const dev = j.device || {};
          resolve({
            ip,
            name: j.name || dev.name || 'Samsung TV',
            model: dev.modelName || j.model || '',
            frame: dev.FrameTVSupport === 'true',
            power: dev.PowerState || '',
          });
        } catch { resolve(null); }
      });
    });
    req.on('timeout', () => { req.destroy(); resolve(null); });
    req.on('error', () => resolve(null));
  });
}

async function scan() {
  const subnets = new Set();
  for (const list of Object.values(require('os').networkInterfaces()))
    for (const n of list)
      if (n.family === 'IPv4' && !n.internal) subnets.add(n.address.split('.').slice(0, 3).join('.'));
  const ips = [];
  for (const s of subnets) for (let i = 1; i < 255; i++) ips.push(`${s}.${i}`);
  const found = [];
  const queue = ips.slice();
  await Promise.all(Array.from({ length: 64 }, async () => {
    while (queue.length) {
      const r = await probe(queue.shift());
      if (r) found.push(r);
    }
  }));
  return found.sort((a, b) => b.frame - a.frame);
}

function youtubeId(input) {
  let u;
  try { u = new URL(String(input).trim()); } catch { return null; }
  const host = u.hostname.replace(/^(www|m|music)\./, '');
  let id = null;
  if (host === 'youtu.be') id = u.pathname.slice(1).split('/')[0];
  else if (host === 'youtube.com') {
    if (u.pathname === '/watch') id = u.searchParams.get('v');
    else { const m = u.pathname.match(/^\/(shorts|live|embed|v)\/([^/?]+)/); if (m) id = m[2]; }
  }
  return id && /^[\w-]{11}$/.test(id) ? id : null;
}

function discoverDial(timeout = 3500) {
  return new Promise((resolve) => {
    const sock = dgram.createSocket('udp4');
    const msg = Buffer.from('M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: "ssdp:discover"\r\nMX: 2\r\nST: urn:dial-multiscreen-org:service:dial:1\r\n\r\n');
    let done = false;
    const finish = (v) => { if (done) return; done = true; clearTimeout(t); try { sock.close(); } catch {} resolve(v); };
    const t = setTimeout(() => finish(null), timeout);
    sock.on('message', (buf, rinfo) => {
      if (rinfo.address !== cfg.ip) return;
      const m = buf.toString().match(/^location:\s*(\S+)/im);
      if (!m) return;
      http.get(m[1], { timeout: 2500 }, (r) => {
        r.resume();
        const base = r.headers['application-url'];
        finish(base ? base.replace(/\/+$/, '') : null);
      }).on('error', () => finish(null)).on('timeout', () => finish(null));
    });
    sock.on('error', () => finish(null));
    sock.bind(() => {
      sock.send(msg, 1900, cfg.ip);
      sock.send(msg, 1900, '239.255.255.250');
    });
  });
}

function postText(urlStr, payload) {
  return new Promise((resolve) => {
    let u;
    try { u = new URL(urlStr); } catch { return resolve(0); }
    const req = http.request({ host: u.hostname, port: u.port || 80, path: u.pathname + u.search, method: 'POST', timeout: 4000,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Content-Length': Buffer.byteLength(payload) } },
      (r) => { r.resume(); resolve(r.statusCode); });
    req.on('timeout', () => { req.destroy(); resolve(0); });
    req.on('error', () => resolve(0));
    req.end(payload);
  });
}

async function dialLaunch(app, payload) {
  if (!cfg.dialUrl) {
    cfg.dialUrl = await discoverDial();
    console.log('DIAL address:', cfg.dialUrl || 'not found');
    if (cfg.dialUrl) save(cfg);
  }
  const targets = [];
  if (cfg.dialUrl) targets.push(`${cfg.dialUrl}/${app}`);
  targets.push(`http://${cfg.ip}:8080/ws/apps/${app}`);
  for (const t of targets) {
    const code = await postText(t, payload);
    console.log(`DIAL POST ${t} -> ${code}`);
    if (code >= 200 && code < 300) return true;
  }
  return false;
}

async function openYoutube(id) {
  console.log(`youtube: video ${id}`);
  if (await dialLaunch('YouTube', `v=${id}`)) return 'dial';
  console.log('youtube: DIAL failed, launching the app through the TV connection');
  const ws = await getWs();
  ws.send(JSON.stringify({
    method: 'ms.channel.emit',
    params: { event: 'ed.apps.launch', to: 'host', data: { action_type: 'DEEP_LINK', appId: '111299001912', metaTag: `v=${id}` } },
  }));
  return 'app';
}

async function typeText(text, enter) {
  const ws = await getWs();
  ws.send(JSON.stringify({
    method: 'ms.remote.control',
    params: { Cmd: Buffer.from(text, 'utf8').toString('base64'), DataOfCmd: 'base64', Option: 'false', TypeOfRemote: 'SendInputString' },
  }));
  if (enter) { await sleep(400); await sendKeys([{ key: 'KEY_ENTER' }]); }
}

const types = {
  '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript',
  '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png',
};

/* Art Mode: a separate channel on the same TV connection port */
function artConnect(timeout = 9000) {
  return new Promise((resolve, reject) => {
    if (!cfg.ip) return reject(new Error('TV IP not set'));
    const tokenQ = cfg.token ? `&token=${cfg.token}` : '';
    const url = `wss://${cfg.ip}:8002/api/v2/channels/com.samsung.art-app?name=${Buffer.from(NAME).toString('base64')}${tokenQ}`;
    const ws = new WebSocket(url, { rejectUnauthorized: false });
    let settled = false, fallback;
    const ok = () => { if (settled) return; settled = true; clearTimeout(timer); clearTimeout(fallback); resolve(ws); };
    const fail = (e) => { if (settled) return; settled = true; clearTimeout(timer); clearTimeout(fallback); try { ws.terminate(); } catch {} reject(e); };
    const timer = setTimeout(() => fail(new Error('The TV did not answer on its Art Mode channel')), timeout);
    ws.on('message', (raw) => {
      let m; try { m = JSON.parse(raw); } catch { return; }
      if (m.event === 'ms.channel.ready') ok();
      else if (m.event === 'ms.channel.connect') fallback = setTimeout(ok, 1200);
      else if (m.event === 'ms.channel.timeOut' || m.event === 'ms.error') fail(new Error('The TV refused the Art Mode channel'));
    });
    ws.on('error', fail);
  });
}

async function artRequest(request, extra = {}, timeout = 6000) {
  const ws = await artConnect();
  const id = crypto.randomUUID();
  return new Promise((resolve) => {
    const seen = [];
    const done = (v) => { clearTimeout(t); try { ws.close(); } catch {} resolve(v); };
    const t = setTimeout(() => done({ timeout: true, seen }), timeout);
    ws.on('message', (raw) => {
      let m; try { m = JSON.parse(raw); } catch { return; }
      seen.push(String(raw).slice(0, 200));
      if (m.event !== 'd2d_service_message') return;
      let d = m.data; try { d = JSON.parse(d); } catch {}
      console.log('art reply:', JSON.stringify(d).slice(0, 300));
      done({ data: d });
    });
    ws.on('error', () => done({ error: true }));
    ws.send(artEmit(request, id, extra));
  });
}

const artEmit = (request, id, extra = {}) =>
  JSON.stringify({ method: 'ms.channel.emit', params: { data: JSON.stringify({ request, id, request_id: id, ...extra }), to: 'host', event: 'art_app_request' } });

/* Sends a photo to the Frame: ask the TV for a socket, stream the file, then show it */
async function artUpload(buf, type) {
  const ws = await artConnect();
  const waitFor = (name, ms) => new Promise((resolve, reject) => {
    const t = setTimeout(() => { ws.off('message', on); reject(new Error('timeout')); }, ms);
    const on = (raw) => {
      let m, d; try { m = JSON.parse(raw); d = JSON.parse(m.data); } catch { return; }
      if (m.event !== 'd2d_service_message') return;
      if (d.event === name) { clearTimeout(t); ws.off('message', on); resolve(d); }
      else if (d.event === 'error') { clearTimeout(t); ws.off('message', on); reject(new Error('The TV refused the photo (error ' + d.error_code + ')')); }
    };
    ws.on('message', on);
  });
  try {
    const id = crypto.randomUUID();
    const ready = waitFor('ready_to_use', 8000);
    const stamp = new Date().toISOString().slice(0, 19).replace(/-/g, ':').replace('T', ' ');
    ws.send(artEmit('send_image', id, {
      file_type: type, image_date: stamp, matte_id: 'none', portrait_matte_id: 'none', file_size: buf.length,
      conn_info: { d2d_mode: 'socket', connection_id: Math.floor(Math.random() * 4294967295), id },
    }));
    const info = JSON.parse((await ready).conn_info);
    const added = waitFor('image_added', 40000);
    const header = Buffer.from(JSON.stringify({ num: 0, total: 1, fileLength: buf.length, fileName: 'remote.' + type, fileType: type, secKey: info.key, version: '4.3.4.0' }));
    const size = Buffer.alloc(4); size.writeUInt32BE(header.length);
    const opts = { host: cfg.ip, port: Number(info.port), rejectUnauthorized: false };
    const sock = info.secured === true || info.secured === 'true' ? tls.connect(opts) : net.connect(opts);
    sock.on('error', () => {});
    sock.write(Buffer.concat([size, header, buf]));
    try {
      const d = await added;
      const imageId = d.image_id || d.content_id;
      ws.send(artEmit('select_image', crypto.randomUUID(), { content_id: imageId, show: true }));
      await sleep(800);
      return imageId;
    } finally { sock.destroy(); }
  } finally { try { ws.close(); } catch {} }
}

/* The TV only answers Art Mode requests while Art Mode is showing */
async function setArtMode(on) {
  const status = await artRequest('get_artmode_status', {}, 3000);
  const now = artValue(status);
  if (now === (on ? 'on' : 'off')) return 'already';
  if (now === undefined) {
    if (!on) return 'already';
    await sendKeys([{ key: 'KEY_POWER' }]);
    return 'power key';
  }
  await artRequest('set_artmode_status', { value: on ? 'on' : 'off' }, 4000);
  return 'art channel';
}

const artValue = (r) => (r && r.data && typeof r.data === 'object' ? r.data.value : undefined);

/* Scenes: a few plain lines per scene */
function resolveApp(name) {
  const t = String(name).toLowerCase().trim();
  const all = [...(cfg.apps || []), ...FALLBACK_APPS];
  return all.find((a) => a.appId === name.trim()) || all.find((a) => a.name.toLowerCase() === t) || all.find((a) => a.name.toLowerCase().includes(t));
}
function parseScript(script) {
  const lines = String(script || '').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
  if (!lines.length) throw new Error('Add at least one step');
  if (lines.length > 40) throw new Error('A scene can have up to 40 steps');
  return lines.map((l, i) => {
    const bad = (m) => { throw new Error(`Line ${i + 1}: ${m}`); };
    let m;
    if ((m = l.match(/^key\s+(KEY_[A-Z0-9_]+)(?:\s+x(\d{1,2}))?$/i))) return { t: 'key', key: m[1].toUpperCase(), n: Math.min(+m[2] || 1, 20) };
    if ((m = l.match(/^app\s+(.+)$/i))) { if (!resolveApp(m[1])) bad(`no app called "${m[1]}". Add it in the Apps tab first`); return { t: 'app', name: m[1].trim() }; }
    if ((m = l.match(/^wait\s+(\d+(?:\.\d+)?)$/i))) return { t: 'wait', s: Math.min(+m[1], 30) };
    if ((m = l.match(/^text\s+(.+)$/i))) return { t: 'text', text: m[1].slice(0, 200) };
    if ((m = l.match(/^art\s+(on|off)$/i))) return { t: 'art', on: m[1].toLowerCase() === 'on' };
    return bad('start with key, app, wait, text or art');
  });
}
async function runScene(script) {
  for (const st of parseScript(script)) {
    if (st.t === 'key') for (let i = 0; i < st.n; i++) { await sendKeys([{ key: st.key }]); await sleep(180); }
    else if (st.t === 'app') { const a = resolveApp(st.name); if (a) await launchApp(a.appId); }
    else if (st.t === 'wait') await sleep(st.s * 1000);
    else if (st.t === 'text') await typeText(st.text, false);
    else if (st.t === 'art') await setArtMode(st.on);
  }
}

/* Read-only check of what the TV offers */
const tcpOpen = (port, timeout = 1500) => new Promise((resolve) => {
  const s = net.connect({ host: cfg.ip, port, timeout });
  s.on('connect', () => { s.destroy(); resolve(true); });
  s.on('timeout', () => { s.destroy(); resolve(false); });
  s.on('error', () => resolve(false));
});
function tvInfo() {
  return new Promise((resolve) => {
    const req = http.get({ host: cfg.ip, port: 8001, path: '/api/v2/', timeout: 3000 }, (r) => {
      let d = ''; r.on('data', (c) => (d += c)); r.on('end', () => { try { resolve(JSON.parse(d)); } catch { resolve(null); } });
    });
    req.on('timeout', () => { req.destroy(); resolve(null); });
    req.on('error', () => resolve(null));
  });
}
async function diagnose() {
  if (!cfg.ip) throw new Error('TV IP not set');
  const [info, p8001, p8002, p1515, p1516, p26101] = await Promise.all([tvInfo(), ...[8001, 8002, 1515, 1516, 26101].map((p) => tcpOpen(p))]);
  const d = info && info.device;
  const out = {
    reachable: !!info,
    model: d && d.modelName, year: d && d.model, name: d && d.name, network: d && d.networkType, power: d && d.PowerState,
    frame: d && d.FrameTVSupport, tokenAuth: d && d.TokenAuthSupport, developerMode: d && d.developerMode,
    ports: { remote8001: p8001, remoteSecure8002: p8002, ipControl1515: p1515, ipControl1516: p1516, developer26101: p26101 },
  };
  for (const [k, req, extra] of [['artApi', 'api_version'], ['artMode', 'get_artmode_status'], ['artBrightness', 'get_brightness']]) {
    try { const r = await artRequest(req, extra, 5000); out[k] = r.timeout ? { noAnswer: true, tvSent: r.seen } : r.data; } catch (e) { out[k] = 'error: ' + e.message; }
  }
  return out;
}

function rawBody(req, max) {
  return new Promise((resolve, reject) => {
    const chunks = []; let n = 0;
    req.on('data', (c) => { n += c.length; if (n > max) { reject(new Error('That photo is too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function body(req) {
  return new Promise((resolve) => {
    let d = '';
    req.on('data', (c) => (d += c));
    req.on('end', () => { try { resolve(JSON.parse(d || '{}')); } catch { resolve({}); } });
  });
}

const json = (res, code, obj) => {
  res.writeHead(code, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(obj));
};

const server = http.createServer(async (req, res) => {
  try {
    if (req.method === 'GET' && req.url === '/api/config') {
      return json(res, 200, { ip: cfg.ip || '', mac: cfg.mac || '', paired: !!cfg.token, launchMethod: cfg.launchMethod || 'auto' });
    }
    if (req.method === 'GET' && req.url === '/api/scan') {
      return json(res, 200, { tvs: await scan() });
    }
    if (req.method === 'GET' && req.url === '/api/apps') {
      const custom = cfg.apps || [];
      const merge = (list) => {
        const m = new Map();
        [...list, ...custom].forEach((a) => m.set(a.appId, a));
        return [...m.values()];
      };
      const apps = await listApps();
      const ids = custom.map((a) => a.appId);
      if (apps && apps.length) return json(res, 200, { apps: merge(apps), source: 'tv', custom: ids });
      const probed = await installedFromCandidates();
      if (probed.length) return json(res, 200, { apps: merge(probed), source: 'probed', custom: ids });
      return json(res, 200, { apps: merge(FALLBACK_APPS), source: 'common', custom: ids });
    }
    if (req.method === 'POST' && req.url === '/api/text') {
      const b = await body(req);
      const text = String(b.text || '').slice(0, 500);
      if (!text) return json(res, 400, { error: 'Type something first' });
      await typeText(text, !!b.enter);
      return json(res, 200, { ok: true });
    }
    if (req.method === 'POST' && req.url === '/api/youtube') {
      const b = await body(req);
      const id = youtubeId(b.url);
      if (!id) return json(res, 400, { error: 'That is not a YouTube video link' });
      const via = await openYoutube(id);
      return json(res, 200, { ok: true, via });
    }
    if (req.method === 'POST' && req.url === '/api/apps/custom') {
      const b = await body(req);
      cfg.apps = cfg.apps || [];
      if (b.remove) cfg.apps = cfg.apps.filter((a) => a.appId !== b.remove);
      else {
        if (!/^[\w.\-]+$/.test(b.appId || '') || !(b.name || '').trim()) return json(res, 400, { error: 'Enter a name and an app ID' });
        cfg.apps = cfg.apps.filter((a) => a.appId !== b.appId).concat({ appId: b.appId, name: b.name.trim() });
      }
      save(cfg);
      return json(res, 200, { ok: true });
    }
    if (req.method === 'POST' && req.url === '/api/launch') {
      const { appId } = await body(req);
      if (!/^[\w.\-]+$/.test(appId || '')) return json(res, 400, { error: 'Bad app id' });
      await launchApp(appId);
      return json(res, 200, { ok: true });
    }
    if (req.method === 'POST' && req.url === '/api/config') {
      const b = await body(req);
      if (typeof b.ip === 'string') {
        if (b.ip && !/^\d{1,3}(\.\d{1,3}){3}$/.test(b.ip)) return json(res, 400, { error: 'Invalid IP' });
        if (b.ip !== cfg.ip) { delete cfg.token; delete cfg.dialUrl; if (shared) shared.close(); }
        cfg.ip = b.ip;
      }
      if (typeof b.mac === 'string') cfg.mac = b.mac;
      if (['auto', 'remote', 'native', 'rest'].includes(b.launchMethod)) cfg.launchMethod = b.launchMethod;
      save(cfg);
      return json(res, 200, { ok: true });
    }
    if (req.method === 'POST' && req.url === '/api/key') {
      const { key } = await body(req);
      if (!/^KEY_[A-Z0-9_]+$/.test(key || '')) return json(res, 400, { error: 'Bad key' });
      await sendKeys([{ key }]);
      return json(res, 200, { ok: true });
    }
    if (req.method === 'POST' && req.url === '/api/off') {
      await sendKeys([{ cmd: 'Press', key: 'KEY_POWER', wait: 3200 }, { cmd: 'Release', key: 'KEY_POWER' }]);
      return json(res, 200, { ok: true });
    }
    if (req.method === 'POST' && req.url === '/api/wake') {
      if (!cfg.mac) return json(res, 400, { error: 'Set the TV MAC address first' });
      wake(cfg.mac);
      return json(res, 200, { ok: true });
    }
    if (req.method === 'GET' && req.url === '/api/diag') {
      return json(res, 200, await diagnose());
    }
    if (req.method === 'GET' && req.url === '/api/art') {
      const [m, b] = [await artRequest('get_artmode_status'), await artRequest('get_brightness')];
      return json(res, 200, { mode: artValue(m) ?? null, brightness: artValue(b) ?? null });
    }
    if (req.method === 'POST' && req.url === '/api/art') {
      const { mode } = await body(req);
      if (mode !== 'on' && mode !== 'off') return json(res, 400, { error: 'Choose on or off' });
      const via = await setArtMode(mode === 'on');
      return json(res, 200, { ok: true, via });
    }
    if (req.method === 'POST' && req.url === '/api/art/brightness') {
      const { value } = await body(req);
      const n = Math.round(Number(value));
      if (!(n >= 0 && n <= 10)) return json(res, 400, { error: 'Brightness is 0 to 10' });
      const r = await artRequest('set_brightness', { value: n }, 4000);
      if (r.timeout) return json(res, 409, { error: 'Turn Art Mode on first. The TV only changes art brightness while Art Mode is showing.' });
      return json(res, 200, { ok: true });
    }
    if (req.method === 'POST' && req.url.startsWith('/api/art/upload')) {
      const type = new URL(req.url, 'http://x').searchParams.get('type') === 'png' ? 'png' : 'jpg';
      let buf;
      try { buf = await rawBody(req, 25 * 1024 * 1024); } catch (e) { return json(res, 413, { error: e.message }); }
      if (!buf.length) return json(res, 400, { error: 'No photo received' });
      try { return json(res, 200, { ok: true, id: await artUpload(buf, type) }); }
      catch (e) {
        return json(res, e.message === 'timeout' ? 409 : 502, { error: e.message === 'timeout' ? 'The TV did not take the photo. Turn Art Mode on first, then try again.' : e.message });
      }
    }
    if (req.method === 'GET' && req.url === '/api/links') {
      const QR = require('qrcode');
      const urls = [];
      for (const list of Object.values(require('os').networkInterfaces()))
        for (const n of list) if (n.family === 'IPv4' && !n.internal) {
          if (secure) urls.push({ label: 'Secure, best for the app and microphone', url: `https://${n.address}:${HTTPS_PORT}` });
          urls.push({ label: 'Plain, same Wi-Fi', url: `http://${n.address}:${PORT}` });
        }
      const links = await Promise.all(urls.map(async (u) => ({ ...u, svg: await QR.toString(u.url, { type: 'svg', margin: 2, errorCorrectionLevel: 'M' }) })));
      return json(res, 200, { links });
    }
    if (req.method === 'GET' && req.url === '/api/icons') {
      let files = [];
      try { files = fs.readdirSync(path.join(__dirname, 'public', 'icons', 'apps')).filter((f) => f.endsWith('.svg')).map((f) => f.slice(0, -4)); } catch {}
      return json(res, 200, { icons: files });
    }
    if (req.method === 'GET' && req.url === '/api/scenes') {
      return json(res, 200, { scenes: cfg.scenes || [] });
    }
    if (req.method === 'POST' && req.url === '/api/scenes') {
      const b = await body(req);
      cfg.scenes = cfg.scenes || [];
      if (b.remove) cfg.scenes = cfg.scenes.filter((x) => x.name !== b.remove);
      else {
        const name = String(b.name || '').trim().slice(0, 40);
        if (!name) return json(res, 400, { error: 'Give the scene a name' });
        try { parseScript(b.script); } catch (e) { return json(res, 400, { error: e.message }); }
        cfg.scenes = cfg.scenes.filter((x) => x.name !== name).concat({ name, script: String(b.script).slice(0, 2000) });
      }
      save(cfg);
      return json(res, 200, { ok: true });
    }
    if (req.method === 'POST' && req.url === '/api/scene') {
      const { name } = await body(req);
      const sc = (cfg.scenes || []).find((x) => x.name === name);
      if (!sc) return json(res, 404, { error: 'No scene with that name' });
      await runScene(sc.script);
      return json(res, 200, { ok: true });
    }
    if (req.method === 'GET') {
      const route = req.url.split('?')[0];
      const file = route === '/' || route === '/share' ? '/index.html' : route === '/qr' ? '/qr.html' : route;
      const full = path.join(__dirname, 'public', path.normalize(file).replace(/^(\.\.[/\\])+/, ''));
      if (!full.startsWith(path.join(__dirname, 'public'))) { res.writeHead(403); return res.end(); }
      return fs.readFile(full, (err, data) => {
        if (err) { res.writeHead(404); return res.end('Not found'); }
        const headers = { 'Content-Type': types[path.extname(full)] || 'application/octet-stream' };
        if (file === '/sw.js') headers['Cache-Control'] = 'no-cache';
        res.writeHead(200, headers);
        res.end(data);
      });
    }
    res.writeHead(404); res.end();
  } catch (e) {
    console.log(`error on ${req.method} ${req.url}: ${e.message}`);
    json(res, 502, { error: e.message });
  }
});

const mouseServer = new WebSocket.Server({ noServer: true });
const onUpgrade = (req, socket, head) => {
  if (req.url !== '/mouse') return socket.destroy();
  mouseServer.handleUpgrade(req, socket, head, (c) => mouseServer.emit('connection', c));
};
server.on('upgrade', onUpgrade);

// Optional HTTPS: used when certs/cert.pem and certs/key.pem exist (see make-https.sh)
const HTTPS_PORT = process.env.HTTPS_PORT || 3443;
let secure = null;
try {
  secure = https.createServer({
    cert: fs.readFileSync(path.join(__dirname, 'certs', 'cert.pem')),
    key: fs.readFileSync(path.join(__dirname, 'certs', 'key.pem')),
  }, server.listeners('request')[0]);
  secure.on('upgrade', onUpgrade);
} catch {}
mouseServer.on('connection', (client) => {
  mouseClients.add(client);
  client.on('close', () => mouseClients.delete(client));
  let sentMoves = 0;
  client.on('message', async (raw) => {
    try {
      const m = JSON.parse(raw);
      const tv = await getWs();
      const mouse = (params) => tv.send(JSON.stringify({ method: 'ms.remote.control', params: { ...params, TypeOfRemote: 'ProcessMouseDevice' } }));
      if (m.t === 'm') {
        const x = Math.max(-300, Math.min(300, Math.round(m.dx)));
        const y = Math.max(-300, Math.min(300, Math.round(m.dy)));
        if (x || y) {
          mouse({ Cmd: 'Move', Position: { x, y, Time: '0' } });
          if (sentMoves++ < 3) console.log(`pointer move sent: ${x},${y}`);
        }
      } else if (m.t === 'c') {
        // The TV's pointer is activated by Move; OK then acts as the click.
        tv.send(JSON.stringify({ method: 'ms.remote.control', params: { Cmd: 'Click', DataOfCmd: 'KEY_ENTER', Option: 'false', TypeOfRemote: 'SendRemoteKey' } }));
      } else if (m.t === 'k' && /^KEY_[A-Z0-9_]+$/.test(m.key || '')) {
        tv.send(JSON.stringify({ method: 'ms.remote.control', params: { Cmd: 'Click', DataOfCmd: m.key, Option: 'false', TypeOfRemote: 'SendRemoteKey' } }));
      }
    } catch (e) {
      if (client.readyState === WebSocket.OPEN) client.send(JSON.stringify({ error: e.message }));
    }
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`TV remote running: http://localhost:${PORT}`);
  const nets = require('os').networkInterfaces();
  for (const list of Object.values(nets))
    for (const n of list) if (n.family === 'IPv4' && !n.internal) console.log(`On your phone: http://${n.address}:${PORT}`);
});
if (secure) secure.listen(HTTPS_PORT, '0.0.0.0', () => console.log(`Secure: https://localhost:${HTTPS_PORT}`));
