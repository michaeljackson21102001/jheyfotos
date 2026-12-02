const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// Automatically load .env.local or .env without external dependencies
function loadEnvFile(filename) {
  const fullPath = path.join(__dirname, filename);
  if (!fs.existsSync(fullPath)) return;
  const content = fs.readFileSync(fullPath, 'utf8');
  content.split(/\r?\n/).forEach((line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) return;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) return;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
  });
}

loadEnvFile('.env.local');
loadEnvFile('.env');

const PORT = process.env.PORT || 3000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '652213';
const DATA_FILE = path.join(__dirname, 'data', 'portfolio.json');
const ANALYTICS_FILE = path.join(__dirname, 'data', 'analytics.json');
const SUPABASE_CONFIG_FILE = path.join(__dirname, 'data', 'supabase.config.json');
const PUBLIC_DIR = path.join(__dirname, 'public');
const UPLOADS_DIR = path.join(PUBLIC_DIR, 'uploads');

// Ensure directories exist
fs.mkdirSync(path.join(__dirname, 'data'), { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const activeTokens = new Set();

function normalizeSupabaseBaseUrl(rawUrl) {
  return String(rawUrl || '')
    .trim()
    .replace(/\/rest\/v1\/?$/i, '')
    .replace(/\/+$/, '');
}

function getSupabaseConfig() {
  let fileCfg = {};
  try {
    if (fs.existsSync(SUPABASE_CONFIG_FILE)) {
      fileCfg = JSON.parse(fs.readFileSync(SUPABASE_CONFIG_FILE, 'utf8'));
    }
  } catch (e) {}

  const url = normalizeSupabaseBaseUrl(fileCfg.url || process.env.SUPABASE_URL || process.env.SUPABASE_REST_URL || '');
  const key = (fileCfg.key || process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY || process.env.SUPABASE_ANON_KEY || '').trim();
  const bucket = (fileCfg.bucket || process.env.SUPABASE_BUCKET || 'portfolio').trim();
  const enabled = Boolean(url && key && (fileCfg.enabled !== false));

  return { url, key, bucket, enabled };
}

function saveSupabaseConfig(cfg) {
  const clean = {
    url: normalizeSupabaseBaseUrl(cfg.url || ''),
    key: (cfg.key || '').trim(),
    bucket: (cfg.bucket || 'portfolio').trim(),
    enabled: cfg.enabled !== false
  };
  fs.writeFileSync(SUPABASE_CONFIG_FILE, JSON.stringify(clean, null, 2), 'utf8');
  return clean;
}

async function ensureSupabaseBucketExists(sb = getSupabaseConfig()) {
  if (!sb.enabled) return;
  try {
    await fetch(`${sb.url}/storage/v1/bucket`, {
      method: 'POST',
      headers: {
        'apikey': sb.key,
        'Authorization': `Bearer ${sb.key}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        id: sb.bucket,
        name: sb.bucket,
        public: true
      })
    });
  } catch (e) {
    // Ignore if already exists or network error
  }
}

function readLocalData() {
  try {
    const raw = fs.readFileSync(DATA_FILE, 'utf8');
    return JSON.parse(raw);
  } catch (err) {
    return { settings: {}, albums: [] };
  }
}

function writeLocalData(data) {
  try {
    fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), 'utf8');
  } catch (err) {
    // On read-only serverless filesystems (e.g. Vercel), ignore local write failure when Supabase is active
    console.warn('Local disk write skipped:', err.message);
  }
}

async function readData() {
  const sb = getSupabaseConfig();
  if (sb.enabled) {
    try {
      const res = await fetch(`${sb.url}/rest/v1/portfolio_store?id=eq.main&select=data`, {
        headers: {
          'apikey': sb.key,
          'Authorization': `Bearer ${sb.key}`
        }
      });
      if (res.ok) {
        const rows = await res.json();
        if (Array.isArray(rows) && rows.length > 0 && rows[0].data && rows[0].data.albums) {
          return rows[0].data;
        }
        // If table is empty on Supabase, seed it with local data automatically
        const seed = readLocalData();
        await pushDataToSupabase(seed, sb);
        return seed;
      }
    } catch (err) {
      console.warn('Supabase read fallback to local JSON:', err.message);
    }
  }
  return readLocalData();
}

async function pushDataToSupabase(data, sb = getSupabaseConfig()) {
  if (!sb.enabled) return false;
  const res = await fetch(`${sb.url}/rest/v1/portfolio_store`, {
    method: 'POST',
    headers: {
      'apikey': sb.key,
      'Authorization': `Bearer ${sb.key}`,
      'Content-Type': 'application/json',
      'Prefer': 'resolution=merge-duplicates'
    },
    body: JSON.stringify({
      id: 'main',
      data,
      updated_at: new Date().toISOString()
    })
  });
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`Erro ao salvar no Supabase DB (${res.status}): ${txt}`);
  }
  return true;
}

async function writeData(data) {
  writeLocalData(data);
  const sb = getSupabaseConfig();
  if (sb.enabled) {
    try {
      await pushDataToSupabase(data, sb);
    } catch (err) {
      console.error('Supabase sync error:', err.message);
    }
  }
}

function emptyAnalytics() {
  return { version: 1, days: {}, recent: [] };
}

function readLocalAnalytics() {
  try {
    const raw = fs.readFileSync(ANALYTICS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? { version: 1, days: parsed.days || {}, recent: Array.isArray(parsed.recent) ? parsed.recent : [] } : emptyAnalytics();
  } catch (err) {
    return emptyAnalytics();
  }
}

function writeLocalAnalytics(analytics) {
  try {
    fs.writeFileSync(ANALYTICS_FILE, JSON.stringify(analytics, null, 2), 'utf8');
  } catch (err) {
    console.warn('Local analytics write skipped:', err.message);
  }
}

async function readAnalytics() {
  const sb = getSupabaseConfig();
  if (sb.enabled) {
    try {
      const res = await fetch(`${sb.url}/rest/v1/portfolio_store?id=eq.analytics&select=data`, {
        headers: { 'apikey': sb.key, 'Authorization': `Bearer ${sb.key}` }
      });
      if (res.ok) {
        const rows = await res.json();
        if (Array.isArray(rows) && rows.length > 0 && rows[0].data && typeof rows[0].data === 'object') {
          const d = rows[0].data;
          return { version: 1, days: d.days || {}, recent: Array.isArray(d.recent) ? d.recent : [] };
        }
      }
    } catch (err) {
      console.warn('Supabase analytics read fallback:', err.message);
    }
  }
  return readLocalAnalytics();
}

async function writeAnalytics(analytics) {
  writeLocalAnalytics(analytics);
  const sb = getSupabaseConfig();
  if (sb.enabled) {
    try {
      await fetch(`${sb.url}/rest/v1/portfolio_store`, {
        method: 'POST',
        headers: {
          'apikey': sb.key,
          'Authorization': `Bearer ${sb.key}`,
          'Content-Type': 'application/json',
          'Prefer': 'resolution=merge-duplicates'
        },
        body: JSON.stringify({
          id: 'analytics',
          data: analytics,
          updated_at: new Date().toISOString()
        })
      });
    } catch (err) {
      console.error('Supabase analytics sync error:', err.message);
    }
  }
}

function mergeAnalyticsEvents(store, events = []) {
  const data = store && typeof store === 'object' ? store : emptyAnalytics();
  if (!data.days || typeof data.days !== 'object') data.days = {};
  if (!Array.isArray(data.recent)) data.recent = [];

  for (const ev of events) {
    if (!ev || typeof ev !== 'object') continue;
    const dayKey = /^\d{4}-\d{2}-\d{2}$/.test(ev.day || '') ? ev.day : new Date().toISOString().slice(0, 10);
    if (!data.days[dayKey]) {
      data.days[dayKey] = {
        total: 0,
        visitors: [],
        overflowUnique: 0,
        mobile: 0,
        desktop: 0,
        whatsapp: 0,
        instagram: 0,
        email: 0,
        contactForm: 0,
        lightbox: 0,
        audio: 0,
        albums: {},
        albumVisitors: {},
        pages: {},
        referrers: {},
        hours: new Array(24).fill(0)
      };
    }
    const bucket = data.days[dayKey];
    if (!Array.isArray(bucket.visitors)) bucket.visitors = [];
    if (!Array.isArray(bucket.hours) || bucket.hours.length !== 24) bucket.hours = new Array(24).fill(0);
    if (!bucket.albums) bucket.albums = {};
    if (!bucket.albumVisitors) bucket.albumVisitors = {};
    if (!bucket.pages) bucket.pages = {};
    if (!bucket.referrers) bucket.referrers = {};

    bucket.total = (bucket.total || 0) + 1;

    const vid = String(ev.vid || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 12);
    if (vid && !bucket.visitors.includes(vid)) {
      if (bucket.visitors.length < 2500) bucket.visitors.push(vid);
      else bucket.overflowUnique = (bucket.overflowUnique || 0) + 1;
    }

    if (ev.device === 'mobile') bucket.mobile = (bucket.mobile || 0) + 1;
    else bucket.desktop = (bucket.desktop || 0) + 1;

    const hour = Number(ev.hour);
    if (Number.isInteger(hour) && hour >= 0 && hour < 24) {
      bucket.hours[hour] = (bucket.hours[hour] || 0) + 1;
    }

    const ref = String(ev.ref || 'Direto').slice(0, 40);
    if (ev.type === 'page_view' || ev.type === 'album_open') {
      bucket.referrers[ref] = (bucket.referrers[ref] || 0) + 1;
    }

    if (ev.type === 'whatsapp_click') bucket.whatsapp = (bucket.whatsapp || 0) + 1;
    if (ev.type === 'instagram_click') bucket.instagram = (bucket.instagram || 0) + 1;
    if (ev.type === 'email_click') bucket.email = (bucket.email || 0) + 1;
    if (ev.type === 'contact_form') bucket.contactForm = (bucket.contactForm || 0) + 1;
    if (ev.type === 'photo_lightbox') bucket.lightbox = (bucket.lightbox || 0) + 1;
    if (ev.type === 'audio_play') bucket.audio = (bucket.audio || 0) + 1;

    if (ev.albumSlug) {
      const slug = String(ev.albumSlug).slice(0, 80);
      if (ev.type === 'album_open') {
        bucket.albums[slug] = (bucket.albums[slug] || 0) + 1;
        if (vid) {
          if (!Array.isArray(bucket.albumVisitors[slug])) bucket.albumVisitors[slug] = [];
          if (!bucket.albumVisitors[slug].includes(vid) && bucket.albumVisitors[slug].length < 1000) {
            bucket.albumVisitors[slug].push(vid);
          }
        }
      }
    }

    if (ev.path) {
      const p = String(ev.path).slice(0, 80);
      bucket.pages[p] = (bucket.pages[p] || 0) + 1;
    }

    data.recent.unshift({
      ts: ev.ts || new Date().toISOString(),
      type: String(ev.type || 'click').slice(0, 30),
      label: String(ev.label || ev.path || '/').slice(0, 80),
      device: ev.device === 'mobile' ? 'mobile' : 'desktop',
      ref
    });
  }

  if (data.recent.length > 40) data.recent = data.recent.slice(0, 40);
  return data;
}

function sendJson(res, status, payload) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(payload));
}

function isAuthorized(req) {
  const auth = req.headers['authorization'] || req.headers['x-admin-token'] || '';
  const token = auth.replace(/^Bearer\s+/i, '').trim();
  if (token === ADMIN_PASSWORD || activeTokens.has(token)) {
    return true;
  }
  return false;
}

function parseJsonBody(req, maxBytes = 100 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const str = Buffer.concat(chunks).toString('utf8');
        resolve(str ? JSON.parse(str) : {});
      } catch (e) {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

function parseRawBody(req, maxBytes = 150 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('File too large (limit 150MB)'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function slugify(text) {
  return String(text || 'album')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'album';
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav'
};

function serveStaticFile(req, res, filePath) {
  fs.stat(filePath, (err, stats) => {
    if (err || !stats.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const isAsset = ['.woff2', '.jpg', '.jpeg', '.png', '.webp', '.avif', '.mp3', '.m4a', '.ogg', '.wav'].includes(ext);

    // Support HTTP Range requests for smooth MP3 audio seeking
    const range = req.headers.range;
    if (range && ['.mp3', '.m4a', '.ogg', '.wav'].includes(ext)) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : stats.size - 1;
      const chunkSize = (end - start) + 1;
      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${stats.size}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': chunkSize,
        'Content-Type': contentType
      });
      fs.createReadStream(filePath, { start, end }).pipe(res);
      return;
    }

    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': stats.size,
      'Accept-Ranges': 'bytes',
      'Cache-Control': isAsset ? 'public, max-age=31536000, immutable' : 'no-cache'
    });
    fs.createReadStream(filePath).pipe(res);
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = decodeURIComponent(parsedUrl.pathname);

    // Public Portfolio Data
    if (pathname === '/api/portfolio' && req.method === 'GET') {
      const data = await readData();
      return sendJson(res, 200, data);
    }

    // Public Click & Analytics Tracking
    if (pathname === '/api/analytics/track' && req.method === 'POST') {
      const body = await parseJsonBody(req, 1024 * 1024);
      const events = Array.isArray(body.events) ? body.events.slice(0, 30) : (body.type ? [body] : []);
      if (events.length > 0) {
        const current = await readAnalytics();
        const updated = mergeAnalyticsEvents(current, events);
        await writeAnalytics(updated);
      }
      return sendJson(res, 200, { ok: true });
    }

    // Admin Analytics Read & Reset
    if (pathname === '/api/analytics' && req.method === 'GET') {
      if (!isAuthorized(req)) return sendJson(res, 401, { error: 'Não autorizado' });
      const analytics = await readAnalytics();
      return sendJson(res, 200, { ok: true, analytics });
    }

    if (pathname === '/api/analytics' && req.method === 'DELETE') {
      if (!isAuthorized(req)) return sendJson(res, 401, { error: 'Não autorizado' });
      const fresh = emptyAnalytics();
      await writeAnalytics(fresh);
      return sendJson(res, 200, { ok: true, analytics: fresh });
    }

    // Auth Login
    if (pathname === '/api/auth/login' && req.method === 'POST') {
      const body = await parseJsonBody(req);
      if (body.password === ADMIN_PASSWORD) {
        const token = crypto.randomBytes(24).toString('hex');
        activeTokens.add(token);
        return sendJson(res, 200, { ok: true, token });
      }
      return sendJson(res, 401, { ok: false, error: 'Senha incorreta' });
    }

    if (pathname === '/api/auth/verify' && req.method === 'GET') {
      return sendJson(res, 200, { ok: isAuthorized(req) });
    }

    // Supabase Config Endpoints
    if (pathname === '/api/supabase/config' && req.method === 'GET') {
      if (!isAuthorized(req)) return sendJson(res, 401, { error: 'Não autorizado' });
      const sb = getSupabaseConfig();
      let sqlScript = '';
      try {
        sqlScript = fs.readFileSync(path.join(__dirname, 'supabase_setup.sql'), 'utf8');
      } catch (e) {}
      return sendJson(res, 200, {
        ok: true,
        url: sb.url,
        keyMasked: sb.key ? `${sb.key.slice(0, 12)}...${sb.key.slice(-6)}` : '',
        hasKey: Boolean(sb.key),
        bucket: sb.bucket,
        enabled: sb.enabled,
        sqlScript
      });
    }

    if (pathname === '/api/supabase/config' && req.method === 'POST') {
      if (!isAuthorized(req)) return sendJson(res, 401, { error: 'Não autorizado' });
      const body = await parseJsonBody(req);
      const current = getSupabaseConfig();
      const updated = saveSupabaseConfig({
        url: body.url !== undefined ? body.url : current.url,
        key: body.key ? body.key : current.key,
        bucket: body.bucket || current.bucket || 'portfolio',
        enabled: body.enabled !== false
      });

      // Test connection & push current data to Supabase
      if (updated.enabled && updated.url && updated.key) {
        await ensureSupabaseBucketExists(updated);
        const localData = readLocalData();
        await pushDataToSupabase(localData, updated);
      }

      return sendJson(res, 200, {
        ok: true,
        enabled: updated.enabled,
        url: updated.url,
        bucket: updated.bucket
      });
    }

    // Update general site settings (Personalization, Colors, Hero statement, WhatsApp, Bio)
    if (pathname === '/api/settings' && req.method === 'PUT') {
      if (!isAuthorized(req)) return sendJson(res, 401, { error: 'Não autorizado' });
      const body = await parseJsonBody(req);
      const data = await readData();
      data.settings = {
        ...data.settings,
        ...body,
        theme: { ...(data.settings.theme || {}), ...(body.theme || {}) },
        whatsapp: { ...(data.settings.whatsapp || {}), ...(body.whatsapp || {}) },
        audio: { ...(data.settings.audio || {}), ...(body.audio || {}) },
        labels: { ...(data.settings.labels || {}), ...(body.labels || {}) }
      };
      await writeData(data);
      return sendJson(res, 200, { ok: true, settings: data.settings });
    }

    // Upload Image or Audio Binary (Supports Supabase Storage CDN + Local Fallback)
    if (pathname === '/api/upload-file' && req.method === 'POST') {
      if (!isAuthorized(req)) return sendJson(res, 401, { error: 'Não autorizado' });
      const albumId = slugify(parsedUrl.searchParams.get('albumId') || 'general');
      const variant = parsedUrl.searchParams.get('variant') || 'orig';
      const extParam = (parsedUrl.searchParams.get('ext') || '.webp').toLowerCase().replace(/[^a-z0-9.]/g, '');
      const validExt = ['.jpg', '.jpeg', '.png', '.webp', '.avif', '.mp3', '.m4a', '.ogg', '.wav'].includes(extParam) ? extParam : '.webp';
      const photoBaseId = parsedUrl.searchParams.get('photoId') || crypto.randomBytes(8).toString('hex');

      const filename = variant === 'orig' || variant === 'audio'
        ? `${photoBaseId}${validExt}`
        : `${photoBaseId}_${variant}${validExt}`;

      const buffer = await parseRawBody(req);
      const contentType = MIME_TYPES[validExt] || 'image/webp';

      const sb = getSupabaseConfig();
      if (sb.enabled) {
        await ensureSupabaseBucketExists(sb);
        // Upload directly to Supabase Storage Bucket
        const objectPath = `${albumId}/${filename}`;
        const uploadUrl = `${sb.url}/storage/v1/object/${sb.bucket}/${objectPath}`;
        const sbRes = await fetch(uploadUrl, {
          method: 'POST',
          headers: {
            'apikey': sb.key,
            'Authorization': `Bearer ${sb.key}`,
            'Content-Type': contentType,
            'x-upsert': 'true',
            'Cache-Control': 'max-age=31536000'
          },
          body: buffer
        });

        if (!sbRes.ok) {
          const errTxt = await sbRes.text();
          throw new Error(`Supabase Storage erro (${sbRes.status}): Verifique se você executou o SQL no Supabase. Detalhe: ${errTxt}`);
        }

        const publicCdnUrl = `${sb.url}/storage/v1/object/public/${sb.bucket}/${objectPath}`;
        return sendJson(res, 200, {
          ok: true,
          storage: 'supabase',
          url: publicCdnUrl,
          size: buffer.length,
          photoId: photoBaseId,
          variant
        });
      }

      // Local Storage Fallback
      const albumUploadDir = path.join(UPLOADS_DIR, albumId);
      fs.mkdirSync(albumUploadDir, { recursive: true });
      const fullPath = path.join(albumUploadDir, filename);
      fs.writeFileSync(fullPath, buffer);

      const publicUrl = `/uploads/${albumId}/${filename}`;
      return sendJson(res, 200, {
        ok: true,
        storage: 'local',
        url: publicUrl,
        size: buffer.length,
        photoId: photoBaseId,
        variant
      });
    }

    // Create new album
    if (pathname === '/api/albums' && req.method === 'POST') {
      if (!isAuthorized(req)) return sendJson(res, 401, { error: 'Não autorizado' });
      const body = await parseJsonBody(req);
      const data = await readData();

      let baseSlug = slugify(body.slug || body.title || 'novo-album');
      let slug = baseSlug;
      let counter = 2;
      while (data.albums.some((a) => a.slug === slug || a.id === slug)) {
        slug = `${baseSlug}-${counter++}`;
      }

      const newAlbum = {
        id: slug,
        slug,
        title: body.title || 'Novo Álbum',
        category: body.category || 'Photography',
        date: body.date || new Date().toISOString().split('T')[0],
        location: body.location || '',
        description: body.description || '',
        cover: body.cover || {
          src: '',
          srcset: '',
          width: 3000,
          height: 4000,
          position: 'center'
        },
        photos: Array.isArray(body.photos) ? body.photos : [],
        tracks: Array.isArray(body.tracks) ? body.tracks : []
      };

      data.albums.unshift(newAlbum);
      await writeData(data);
      return sendJson(res, 201, { ok: true, album: newAlbum });
    }

    // Reorder albums
    if (pathname === '/api/albums/reorder' && req.method === 'PUT') {
      if (!isAuthorized(req)) return sendJson(res, 401, { error: 'Não autorizado' });
      const body = await parseJsonBody(req);
      const data = await readData();
      if (Array.isArray(body.orderedIds)) {
        const map = new Map(data.albums.map((a) => [a.id, a]));
        const reordered = [];
        body.orderedIds.forEach((id) => {
          if (map.has(id)) {
            reordered.push(map.get(id));
            map.delete(id);
          }
        });
        for (const remaining of map.values()) reordered.push(remaining);
        data.albums = reordered;
        await writeData(data);
      }
      return sendJson(res, 200, { ok: true, albums: data.albums });
    }

    // Update or Delete specific album
    const albumMatch = pathname.match(/^\/api\/albums\/([^/]+)$/);
    if (albumMatch) {
      if (!isAuthorized(req)) return sendJson(res, 401, { error: 'Não autorizado' });
      const albumId = albumMatch[1];
      const data = await readData();
      const idx = data.albums.findIndex((a) => a.id === albumId || a.slug === albumId);
      if (idx === -1) return sendJson(res, 404, { error: 'Álbum não encontrado' });

      if (req.method === 'PUT') {
        const body = await parseJsonBody(req);
        const existing = data.albums[idx];
        data.albums[idx] = {
          ...existing,
          title: body.title !== undefined ? body.title : existing.title,
          category: body.category !== undefined ? body.category : existing.category,
          date: body.date !== undefined ? body.date : existing.date,
          location: body.location !== undefined ? body.location : existing.location,
          description: body.description !== undefined ? body.description : existing.description,
          cover: body.cover !== undefined ? body.cover : existing.cover,
          photos: body.photos !== undefined ? body.photos : existing.photos,
          tracks: body.tracks !== undefined ? body.tracks : (existing.tracks || [])
        };
        await writeData(data);
        return sendJson(res, 200, { ok: true, album: data.albums[idx] });
      }

      if (req.method === 'DELETE') {
        data.albums.splice(idx, 1);
        await writeData(data);
        return sendJson(res, 200, { ok: true });
      }
    }

    // Add photos to an album
    const photosMatch = pathname.match(/^\/api\/albums\/([^/]+)\/photos$/);
    if (photosMatch && req.method === 'POST') {
      if (!isAuthorized(req)) return sendJson(res, 401, { error: 'Não autorizado' });
      const albumId = photosMatch[1];
      const body = await parseJsonBody(req);
      const data = await readData();
      const album = data.albums.find((a) => a.id === albumId || a.slug === albumId);
      if (!album) return sendJson(res, 404, { error: 'Álbum não encontrado' });

      const newPhotos = Array.isArray(body.photos) ? body.photos : [body];
      newPhotos.forEach((p) => {
        const photoObj = {
          id: p.id || crypto.randomBytes(6).toString('hex'),
          src: p.src,
          srcset: p.srcset || `${p.src} ${p.width || 3000}w`,
          width: Number(p.width) || 3000,
          height: Number(p.height) || 4000,
          caption: p.caption || '',
          fileSize: p.fileSize || 0,
          storage: p.storage || 'local'
        };
        album.photos.push(photoObj);
        if (!album.cover || !album.cover.src) {
          album.cover = {
            src: photoObj.src,
            srcset: photoObj.srcset,
            width: photoObj.width,
            height: photoObj.height,
            position: 'center'
          };
        }
      });

      await writeData(data);
      return sendJson(res, 200, { ok: true, album });
    }

    // Delete or update a specific photo
    const photoItemMatch = pathname.match(/^\/api\/albums\/([^/]+)\/photos\/([^/]+)$/);
    if (photoItemMatch) {
      if (!isAuthorized(req)) return sendJson(res, 401, { error: 'Não autorizado' });
      const [, albumId, photoId] = photoItemMatch;
      const data = await readData();
      const album = data.albums.find((a) => a.id === albumId || a.slug === albumId);
      if (!album) return sendJson(res, 404, { error: 'Álbum não encontrado' });

      if (req.method === 'DELETE') {
        album.photos = album.photos.filter((p) => p.id !== photoId);
        if (album.photos.length > 0 && (!album.cover || !album.cover.src)) {
          const first = album.photos[0];
          album.cover = {
            src: first.src,
            srcset: first.srcset,
            width: first.width,
            height: first.height,
            position: 'center'
          };
        }
        await writeData(data);
        return sendJson(res, 200, { ok: true, album });
      }

      if (req.method === 'PUT') {
        const body = await parseJsonBody(req);
        const photo = album.photos.find((p) => p.id === photoId);
        if (!photo) return sendJson(res, 404, { error: 'Foto não encontrada' });
        if (body.caption !== undefined) photo.caption = body.caption;
        if (body.setAsCover) {
          album.cover = {
            src: photo.src,
            srcset: photo.srcset,
            width: photo.width,
            height: photo.height,
            position: body.position || 'center'
          };
        }
        await writeData(data);
        return sendJson(res, 200, { ok: true, album });
      }
    }

    // Static Files & SPA routes
    if (pathname === '/admin' || pathname.startsWith('/admin/')) {
      return serveStaticFile(req, res, path.join(PUBLIC_DIR, 'admin.html'));
    }

    const safePath = path.normalize(pathname).replace(/^(\.\.[\/\\])+/, '');
    const candidatePath = path.join(PUBLIC_DIR, safePath);
    if (pathname !== '/' && fs.existsSync(candidatePath) && fs.statSync(candidatePath).isFile()) {
      return serveStaticFile(req, res, candidatePath);
    }

    return serveStaticFile(req, res, path.join(PUBLIC_DIR, 'index.html'));
  } catch (err) {
    console.error('Server error:', err);
    sendJson(res, 500, { error: err.message || 'Erro interno no servidor' });
  }
});

server.listen(PORT, () => {
  console.log(`Portfolio Server running at http://localhost:${PORT}`);
  console.log(`Admin Panel available at http://localhost:${PORT}/admin (Password: ${ADMIN_PASSWORD})`);
});
