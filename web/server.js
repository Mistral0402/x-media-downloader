#!/usr/bin/env node
'use strict';

const http = require('node:http');
const https = require('node:https');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { spawn, execFileSync } = require('node:child_process');
const { Readable } = require('node:stream');

const PORT = Number(process.env.PORT || 8765);
const HOST = process.env.HOST || '127.0.0.1';
const PUBLIC_DIR = path.join(__dirname, 'public');

const API_UA = 'x-media-downloader-web/2.0 (+https://github.com/Mistral0402/x-media-downloader)';
const MEDIA_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36';

function detectSystemProxy() {
  const envProxy = process.env.HTTPS_PROXY || process.env.https_proxy || process.env.HTTP_PROXY || process.env.http_proxy;
  if (envProxy) {
    try {
      const u = new URL(envProxy.includes('://') ? envProxy : `http://${envProxy}`);
      if (u.protocol === 'http:' || u.protocol === 'https:') {
        return { host: u.hostname, port: Number(u.port) || 8080 };
      }
    } catch {}
  }
  if (process.platform === 'win32') {
    try {
      const out = execFileSync(
        'reg',
        ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings'],
        { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }
      );
      const enabled = /ProxyEnable\s+REG_DWORD\s+0x1/i.test(out);
      const match = out.match(/ProxyServer\s+REG_SZ\s+([^\r\n]+)/i);
      if (enabled && match && match[1]) {
        let raw = match[1].trim();
        if (raw.includes('=')) {
          const mHttps = raw.match(/https=([^;]+)/i) || raw.match(/http=([^;]+)/i);
          raw = mHttps ? mHttps[1] : raw.split(';')[0];
        }
        if (!raw.startsWith('socks')) {
          const u = new URL(raw.includes('://') ? raw : `http://${raw}`);
          return { host: u.hostname, port: Number(u.port) || 8080 };
        }
      }
    } catch {}
  }
  return null;
}

const SYSTEM_PROXY = detectSystemProxy();

function requestViaHttps(targetUrl, headers = {}, timeoutMs = 25000, redirects = 5) {
  return new Promise((resolve, reject) => {
    const u = new URL(targetUrl);
    const reqHeaders = { ...headers, Host: u.host };

    const handleResponse = (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirects > 0) {
        res.resume();
        const nextUrl = new URL(res.headers.location, targetUrl).toString();
        return requestViaHttps(nextUrl, headers, timeoutMs, redirects - 1).then(resolve, reject);
      }
      resolve(res);
    };

    if (SYSTEM_PROXY && u.protocol === 'https:') {
      const connectReq = http.request({
        host: SYSTEM_PROXY.host,
        port: SYSTEM_PROXY.port,
        method: 'CONNECT',
        path: `${u.hostname}:${u.port || 443}`,
        timeout: timeoutMs,
      });
      connectReq.on('connect', (connectRes, socket) => {
        if (connectRes.statusCode !== 200) {
          socket.destroy();
          return reject(new Error(`Proxy CONNECT failed: HTTP ${connectRes.statusCode}`));
        }
        const tlsReq = https.request({
          hostname: u.hostname,
          port: u.port || 443,
          path: u.pathname + u.search,
          method: 'GET',
          headers: reqHeaders,
          socket,
          agent: false,
          servername: u.hostname,
          timeout: timeoutMs,
        }, handleResponse);
        tlsReq.on('timeout', () => { tlsReq.destroy(new Error('Request timed out')); });
        tlsReq.on('error', reject);
        tlsReq.end();
      });
      connectReq.on('timeout', () => { connectReq.destroy(new Error('Proxy CONNECT timed out')); });
      connectReq.on('error', reject);
      connectReq.end();
      return;
    }

    const mod = u.protocol === 'https:' ? https : http;
    const req = mod.request(targetUrl, { method: 'GET', headers: reqHeaders, timeout: timeoutMs }, handleResponse);
    req.on('timeout', () => { req.destroy(new Error('Request timed out')); });
    req.on('error', reject);
    req.end();
  });
}

async function fetchBuffer(targetUrl, headers = {}, timeoutMs = 30000) {
  const res = await requestViaHttps(targetUrl, headers, timeoutMs);
  const chunks = [];
  for await (const chunk of res) chunks.push(chunk);
  return {
    status: res.statusCode || 500,
    headers: res.headers,
    buffer: Buffer.concat(chunks),
  };
}

const ALLOWED_MEDIA_HOSTS = new Set([
  'video.twimg.com',
  'pbs.twimg.com',
  'abs.twimg.com',
  'ton.twimg.com',
]);

function findFfmpeg() {
  if (process.env.FFMPEG_PATH && fs.existsSync(process.env.FFMPEG_PATH)) {
    return process.env.FFMPEG_PATH;
  }
  const binName = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';
  const pathDirs = (process.env.PATH || '').split(path.delimiter);
  for (const dir of pathDirs) {
    if (!dir) continue;
    const candidate = path.join(dir, binName);
    if (fs.existsSync(candidate)) return candidate;
  }
  if (process.platform === 'win32') {
    const candidates = [
      'C:\\ffmpeg\\bin\\ffmpeg.exe',
      'C:\\Program Files\\ffmpeg\\bin\\ffmpeg.exe',
      path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WinGet', 'Links', 'ffmpeg.exe'),
      path.join(os.homedir(), 'scoop', 'shims', 'ffmpeg.exe'),
      'C:\\ProgramData\\chocolatey\\bin\\ffmpeg.exe',
    ];
    for (const c of candidates) {
      if (c && fs.existsSync(c)) return c;
    }
    // Shallow generic lookup (depth 2) in Program Files
    for (const root of ['C:\\Program Files', 'C:\\Program Files (x86)']) {
      if (!fs.existsSync(root)) continue;
      try {
        for (const d1 of fs.readdirSync(root, { withFileTypes: true })) {
          if (!d1.isDirectory()) continue;
          const p1 = path.join(root, d1.name);
          const f1 = path.join(p1, 'ffmpeg.exe');
          if (fs.existsSync(f1)) return f1;
          try {
            for (const d2 of fs.readdirSync(p1, { withFileTypes: true })) {
              if (!d2.isDirectory()) continue;
              const f2 = path.join(p1, d2.name, 'ffmpeg.exe');
              if (fs.existsSync(f2)) return f2;
            }
          } catch {}
        }
      } catch {}
    }
  }
  return null;
}

const FFMPEG_BIN = findFfmpeg();

function parseXUrl(rawUrl) {
  const m = String(rawUrl || '').trim().match(
    /(?:https?:\/\/)?(?:www\.|mobile\.)?(?:x\.com|twitter\.com|fxtwitter\.com|vxtwitter\.com)\/([^/\s?]+)\/status\/(\d+)/i
  );
  if (!m) return null;
  return { user: m[1], tweetId: m[2] };
}

function pickBestMp4(variants, fallbackUrl) {
  const list = Array.isArray(variants) ? variants : [];
  const mp4s = list.filter(
    (v) => v && (v.content_type === 'video/mp4' || (v.url && /\.mp4(\?|$)/i.test(String(v.url))))
  );
  if (mp4s.length > 0) {
    mp4s.sort((a, b) => (Number(b.bitrate) || 0) - (Number(a.bitrate) || 0));
    return String(mp4s[0].url);
  }
  return fallbackUrl ? String(fallbackUrl) : null;
}

async function fetchJson(url, timeoutMs = 15000) {
  const res = await fetchBuffer(url, { 'User-Agent': API_UA, Accept: 'application/json' }, timeoutMs);
  if (res.status < 200 || res.status >= 300) throw new Error(`HTTP ${res.status}`);
  return JSON.parse(res.buffer.toString('utf8'));
}

async function extractTweetMedia(user, tweetId) {
  const errors = [];

  // 1. FxTwitter API
  try {
    const fx = await fetchJson(`https://api.fxtwitter.com/${encodeURIComponent(user)}/status/${tweetId}`);
    const tweet = fx && fx.tweet;
    const media = tweet && tweet.media;
    if (media) {
      const raw = Array.isArray(media.all)
        ? media.all
        : [...(media.videos || []), ...(media.photos || [])];
      const items = [];
      for (const m of raw) {
        const type = String(m.type || 'video');
        if (type === 'photo') {
          let url = String(m.url || '');
          if (url && !url.includes('name=')) {
            url += (url.includes('?') ? '&' : '?') + 'name=orig';
          }
          items.push({
            kind: 'photo',
            url,
            thumbnail: String(m.url || url),
            width: Number(m.width) || 0,
            height: Number(m.height) || 0,
            duration: 0,
          });
        } else {
          const best = pickBestMp4(m.variants, m.url);
          if (best) {
            items.push({
              kind: type === 'gif' || type === 'animated_gif' ? 'gif' : 'video',
              url: best,
              thumbnail: String(m.thumbnail_url || ''),
              width: Number(m.width) || 0,
              height: Number(m.height) || 0,
              duration: Math.round((Number(m.duration) || 0) * 100) / 100,
            });
          }
        }
      }
      if (items.length > 0) {
        return {
          sourceApi: 'fxtwitter',
          tweetId,
          user: (tweet.author && tweet.author.screen_name) || user,
          authorName: (tweet.author && tweet.author.name) || user,
          text: String(tweet.text || ''),
          items,
        };
      }
    }
  } catch (err) {
    errors.push(`fxtwitter: ${err.message}`);
  }

  // 2. VxTwitter API
  try {
    const vx = await fetchJson(`https://api.vxtwitter.com/${encodeURIComponent(user)}/status/${tweetId}`);
    if (vx && Array.isArray(vx.media_extended) && vx.media_extended.length > 0) {
      const items = [];
      for (const m of vx.media_extended) {
        const type = String(m.type || 'video');
        const size = m.size || {};
        if (type === 'image') {
          items.push({
            kind: 'photo',
            url: String(m.url || ''),
            thumbnail: String(m.thumbnail_url || m.url || ''),
            width: Number(size.width) || 0,
            height: Number(size.height) || 0,
            duration: 0,
          });
        } else if (m.url) {
          items.push({
            kind: type === 'gif' ? 'gif' : 'video',
            url: String(m.url),
            thumbnail: String(m.thumbnail_url || ''),
            width: Number(size.width) || 0,
            height: Number(size.height) || 0,
            duration: Math.round(((Number(m.duration_millis) || 0) / 1000) * 100) / 100,
          });
        }
      }
      if (items.length > 0) {
        return {
          sourceApi: 'vxtwitter',
          tweetId,
          user: String(vx.user_screen_name || user),
          authorName: String(vx.user_name || user),
          text: String(vx.text || ''),
          items,
        };
      }
    }
  } catch (err) {
    errors.push(`vxtwitter: ${err.message}`);
  }

  // 3. Twitter Syndication API
  try {
    const syn = await fetchJson(
      `https://cdn.syndication.twimg.com/tweet-result?id=${tweetId}&lang=en&token=x`
    );
    if (syn && Array.isArray(syn.mediaDetails) && syn.mediaDetails.length > 0) {
      const items = [];
      for (const m of syn.mediaDetails) {
        const orig = m.original_info || {};
        if (m.type === 'photo' && m.media_url_https) {
          items.push({
            kind: 'photo',
            url: `${m.media_url_https}?name=orig`,
            thumbnail: String(m.media_url_https),
            width: Number(orig.width) || 0,
            height: Number(orig.height) || 0,
            duration: 0,
          });
        } else if (m.video_info && Array.isArray(m.video_info.variants)) {
          const best = pickBestMp4(m.video_info.variants);
          if (best) {
            items.push({
              kind: m.type === 'animated_gif' ? 'gif' : 'video',
              url: best,
              thumbnail: String(m.media_url_https || ''),
              width: Number(orig.width) || 0,
              height: Number(orig.height) || 0,
              duration: Math.round(((Number(m.video_info.duration_millis) || 0) / 1000) * 100) / 100,
            });
          }
        }
      }
      if (items.length > 0) {
        return {
          sourceApi: 'syndication',
          tweetId,
          user: (syn.user && syn.user.screen_name) || user,
          authorName: (syn.user && syn.user.name) || user,
          text: String(syn.text || ''),
          items,
        };
      }
    }
  } catch (err) {
    errors.push(`syndication: ${err.message}`);
  }

  const msg = errors.length
    ? `Unable to extract media (${errors.join('; ')})`
    : 'No downloadable media found in this post.';
  throw new Error(msg);
}

function validateMediaUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:') return null;
  if (!ALLOWED_MEDIA_HOSTS.has(parsed.hostname.toLowerCase())) return null;
  return parsed.toString();
}

function probeMedia(filePath) {
  let raw = '';
  try {
    execFileSync(FFMPEG_BIN, ['-i', filePath], { stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (err) {
    raw = String(err.stderr || '') + String(err.stdout || '');
  }
  let duration = 0;
  const dm = raw.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
  if (dm) duration = Number(dm[1]) * 3600 + Number(dm[2]) * 60 + Number(dm[3]);
  let width = 0;
  let height = 0;
  const rm = raw.match(/Video:[^\r\n]*?,\s*(\d{2,5})x(\d{2,5})(?:[\s,[])/);
  if (rm) {
    width = Number(rm[1]);
    height = Number(rm[2]);
  }
  let fps = 0;
  const fm = raw.match(/(\d+(?:\.\d+)?)\s*fps/);
  if (fm) fps = Number(fm[1]);
  return { duration, width, height, fps };
}

function runFfmpeg(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(FFMPEG_BIN, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (d) => { stderr += d.toString(); });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg exited with code ${code}: ${stderr.trim()}`));
    });
  });
}

async function convertBufferToGif(mp4Path, gifPath, overrideFps, overrideMaxWidth, compressLevel = 0) {
  const info = probeMedia(mp4Path);
  const c = Math.max(0, Math.min(100, Number(compressLevel) || 0));
  const filters = [];

  // Quality-preserving FFmpeg compression mapping
  let maxColors = 256;
  let bayerScale = 3;
  let fpsCap = 0;
  let widthScale = 1;
  if (c > 0 && c <= 35) {
    const t = c / 35;
    maxColors = Math.round(256 - t * 64); // 256 -> 192
    bayerScale = 3;
    fpsCap = c >= 25 ? 24 : 0;
  } else if (c > 35 && c <= 70) {
    const t = (c - 35) / 35;
    maxColors = Math.round(192 - t * 64); // 192 -> 128
    bayerScale = 4;
    fpsCap = Math.round(20 - t * 5);
    widthScale = 1 - t * 0.35;
  } else if (c > 70) {
    const t = (c - 70) / 30;
    maxColors = Math.round(128 - t * 64); // 128 -> 64
    bayerScale = 5;
    fpsCap = Math.round(15 - t * 6);
    widthScale = 0.65 - t * 0.3;
  }

  let targetFps = Number(overrideFps) || 0;
  if (targetFps <= 0) {
    targetFps = info.fps > 30 ? 30 : 0;
  }
  if (fpsCap > 0) {
    targetFps = targetFps > 0 ? Math.min(targetFps, fpsCap) : fpsCap;
  }
  if (targetFps > 0) filters.push(`fps=${targetFps}`);

  let targetWidth = Number(overrideMaxWidth) || 0;
  if (targetWidth <= 0) {
    targetWidth = widthScale < 1 && info.width > 0 ? Math.max(180, Math.round(info.width * widthScale)) : 0;
  } else if (widthScale < 1 && targetWidth > 240) {
    targetWidth = Math.max(180, Math.round(targetWidth * (0.4 + 0.6 * widthScale)));
  }
  if (targetWidth > 0) filters.push(`scale=${targetWidth}:-1:flags=lanczos`);

  const pre = filters.length ? `${filters.join(',')},` : '';
  const vf = `${pre}split[s0][s1];[s0]palettegen=max_colors=${maxColors}:stats_mode=diff[p];[s1][p]paletteuse=dither=bayer:bayer_scale=${bayerScale}:diff_mode=rectangle`;

  await runFfmpeg(['-y', '-v', 'error', '-i', mp4Path, '-vf', vf, '-loop', '0', gifPath]);
  await runFfmpeg(['-v', 'error', '-i', gifPath, '-f', 'null', '-']);
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readJsonBody(req, maxBytes = 64 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('Request body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'));
      } catch {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function sanitizeFilename(name, ext) {
  const clean = String(name || 'x-media')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80) || 'x-media';
  return clean.endsWith(`.${ext}`) ? clean : `${clean}.${ext}`;
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json; charset=utf-8',
  '.ico': 'image/x-icon',
};

const server = http.createServer(async (req, res) => {
  try {
    const reqUrl = new URL(req.url, `http://${HOST}:${PORT}`);
    const pathname = reqUrl.pathname;

    if (pathname === '/api/health' && req.method === 'GET') {
      return sendJson(res, 200, {
        ok: true,
        mode: 'local-server',
        version: '2.0.0',
        ffmpegAvailable: Boolean(FFMPEG_BIN),
      });
    }

    if (pathname === '/api/extract' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const parsed = parseXUrl(body.url);
      if (!parsed) {
        return sendJson(res, 400, { error: 'Invalid X / Twitter status URL. Example: https://x.com/user/status/1234567890' });
      }
      const data = await extractTweetMedia(parsed.user, parsed.tweetId);
      return sendJson(res, 200, data);
    }

    if (pathname === '/api/proxy' && req.method === 'GET') {
      const mediaUrl = validateMediaUrl(reqUrl.searchParams.get('url') || '');
      if (!mediaUrl) return sendJson(res, 400, { error: 'Invalid or disallowed media URL' });

      const headers = { 'User-Agent': MEDIA_UA };
      if (req.headers.range) headers.Range = req.headers.range;

      const upstream = await requestViaHttps(mediaUrl, headers, 30000);
      const respHeaders = {
        'Content-Type': upstream.headers['content-type'] || 'application/octet-stream',
        'Cache-Control': 'public, max-age=3600',
      };
      if (upstream.headers['content-length']) respHeaders['Content-Length'] = upstream.headers['content-length'];
      if (upstream.headers['content-range']) respHeaders['Content-Range'] = upstream.headers['content-range'];
      if (upstream.headers['accept-ranges']) respHeaders['Accept-Ranges'] = upstream.headers['accept-ranges'];

      res.writeHead(upstream.statusCode || 200, respHeaders);
      upstream.pipe(res);
      return;
    }

    if (pathname === '/api/download' && req.method === 'GET') {
      const mediaUrl = validateMediaUrl(reqUrl.searchParams.get('url') || '');
      if (!mediaUrl) return sendJson(res, 400, { error: 'Invalid or disallowed media URL' });

      const format = (reqUrl.searchParams.get('format') || 'mp4').toLowerCase();
      const baseName = reqUrl.searchParams.get('name') || 'x-media';
      const fps = Number(reqUrl.searchParams.get('fps') || 0);
      const maxWidth = Number(reqUrl.searchParams.get('maxWidth') || 0);
      const compress = Number(reqUrl.searchParams.get('compress') || 0);

      if (format === 'mp4' || format === 'photo') {
        const upstream = await requestViaHttps(mediaUrl, { 'User-Agent': MEDIA_UA }, 45000);
        if ((upstream.statusCode || 500) >= 400) {
          upstream.resume();
          return sendJson(res, 502, { error: `Upstream returned HTTP ${upstream.statusCode}` });
        }

        const ct = upstream.headers['content-type'] || (format === 'mp4' ? 'video/mp4' : 'image/jpeg');
        let ext = format === 'mp4' ? 'mp4' : 'jpg';
        if (format === 'photo') {
          if (ct.includes('png')) ext = 'png';
          else if (ct.includes('webp')) ext = 'webp';
        }
        const filename = sanitizeFilename(baseName, ext);
        const respHeaders = {
          'Content-Type': ct,
          'Content-Disposition': `attachment; filename="${filename}"`,
        };
        if (upstream.headers['content-length']) respHeaders['Content-Length'] = upstream.headers['content-length'];

        res.writeHead(200, respHeaders);
        upstream.pipe(res);
        return;
      }

      if (format === 'gif') {
        if (!FFMPEG_BIN) {
          return sendJson(res, 500, { error: 'FFmpeg not found on server. Install FFmpeg to enable GIF conversion.' });
        }

        const tmpId = crypto.randomBytes(8).toString('hex');
        const tmpMp4 = path.join(os.tmpdir(), `xdl_${tmpId}.mp4`);
        const tmpGif = path.join(os.tmpdir(), `xdl_${tmpId}.gif`);

        try {
          const upstream = await fetchBuffer(mediaUrl, { 'User-Agent': MEDIA_UA }, 45000);
          if (upstream.status >= 400) throw new Error(`Upstream returned HTTP ${upstream.status}`);
          fs.writeFileSync(tmpMp4, upstream.buffer);

          await convertBufferToGif(tmpMp4, tmpGif, fps, maxWidth, compress);
          const gifBuf = fs.readFileSync(tmpGif);
          const filename = sanitizeFilename(baseName, 'gif');

          res.writeHead(200, {
            'Content-Type': 'image/gif',
            'Content-Length': gifBuf.length,
            'Content-Disposition': `attachment; filename="${filename}"`,
          });
          res.end(gifBuf);
        } finally {
          fs.rmSync(tmpMp4, { force: true });
          fs.rmSync(tmpGif, { force: true });
        }
        return;
      }

      return sendJson(res, 400, { error: `Unsupported format: ${format}` });
    }

    // Serve static files from web/public
    const relPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    const safePath = path.normalize(path.join(PUBLIC_DIR, relPath));
    if (!safePath.startsWith(PUBLIC_DIR) || !fs.existsSync(safePath) || fs.statSync(safePath).isDirectory()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }

    const ext = path.extname(safePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
    fs.createReadStream(safePath).pipe(res);
  } catch (err) {
    if (!res.headersSent) {
      sendJson(res, 500, { error: err && err.message ? err.message : 'Internal server error' });
    } else {
      res.end();
    }
  }
});

const SHOULD_OPEN = process.argv.includes('--open');

server.listen(PORT, HOST, () => {
  const url = `http://${HOST}:${PORT}`;
  console.log(`X Media Downloader Web UI running at ${url}`);
  console.log(`FFmpeg: ${FFMPEG_BIN || 'NOT FOUND (MP4/Photo works; install FFmpeg for GIF)'}`);
  if (SYSTEM_PROXY) console.log(`Proxy:  http://${SYSTEM_PROXY.host}:${SYSTEM_PROXY.port} (auto-detected)`);
  if (SHOULD_OPEN) {
    try {
      if (process.platform === 'win32') {
        spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' }).unref();
      } else if (process.platform === 'darwin') {
        spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
      } else {
        spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
      }
    } catch {}
  }
});
