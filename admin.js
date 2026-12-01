(function () {
  const TOKEN_KEY = 'portfolio_admin_token';
  const SB_CFG_KEY = 'portfolio_supabase_cfg';
  const DEFAULT_SB_URL = 'https://vrnzypluiwgktqkjekrt.supabase.co';
  const DEFAULT_SB_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZybnp5cGx1aXdna3Rxa2pla3J0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYwNzE3NTUsImV4cCI6MjExMTY0Nzc1NX0.reWv-OHYb18zGWoBloZHX_2AgPq1Mpbpm_Kj_7DLqHY';
  const DEFAULT_SQL_SCRIPT = `CREATE TABLE IF NOT EXISTS public.portfolio_store (
  id TEXT PRIMARY KEY DEFAULT 'main',
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.portfolio_store ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Leitura publica do portfolio" ON public.portfolio_store;
CREATE POLICY "Leitura publica do portfolio" ON public.portfolio_store FOR SELECT USING (true);
DROP POLICY IF EXISTS "Escrita do portfolio via painel admin" ON public.portfolio_store;
CREATE POLICY "Escrita do portfolio via painel admin" ON public.portfolio_store FOR ALL USING (true) WITH CHECK (true);
INSERT INTO storage.buckets (id, name, public) VALUES ('portfolio', 'portfolio', true) ON CONFLICT (id) DO UPDATE SET public = true;
DROP POLICY IF EXISTS "Fotos publicas para visualizacao" ON storage.objects;
CREATE POLICY "Fotos publicas para visualizacao" ON storage.objects FOR SELECT USING (bucket_id = 'portfolio');
DROP POLICY IF EXISTS "Upload de fotos pelo painel admin" ON storage.objects;
CREATE POLICY "Upload de fotos pelo painel admin" ON storage.objects FOR INSERT WITH CHECK (bucket_id = 'portfolio');
DROP POLICY IF EXISTS "Atualizacao de fotos pelo painel admin" ON storage.objects;
CREATE POLICY "Atualizacao de fotos pelo painel admin" ON storage.objects FOR UPDATE USING (bucket_id = 'portfolio');
DROP POLICY IF EXISTS "Exclusao de fotos pelo painel admin" ON storage.objects;
CREATE POLICY "Exclusao de fotos pelo painel admin" ON storage.objects FOR DELETE USING (bucket_id = 'portfolio');`;

  let token = localStorage.getItem(TOKEN_KEY) || '';
  let hasNodeBackend = false;

  function getBrowserSbConfig() {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(SB_CFG_KEY)) || {}; } catch (e) {}
    return {
      url: (saved.url || DEFAULT_SB_URL).replace(/\/rest\/v1\/?$/i, '').replace(/\/+$/, ''),
      key: saved.key || DEFAULT_SB_KEY,
      bucket: saved.bucket || 'portfolio',
      enabled: saved.enabled !== false
    };
  }

  let state = {
    settings: {},
    albums: [],
    selectedAlbumId: null,
    mode: 'album', // 'album' | 'customize' | 'supabase'
    uploadOptimizationMode: 'webp4k', // 'webp4k' | 'webp6k' | 'original'
    supabaseConfig: { ...getBrowserSbConfig(), hasKey: true, keyMasked: 'eyJhbGciOiJI..._7DLqHY', sqlScript: DEFAULT_SQL_SCRIPT }
  };

  const loginScreen = document.getElementById('login-screen');
  const workspace = document.getElementById('admin-workspace');
  const albumListEl = document.getElementById('album-list');
  const albumsCountEl = document.getElementById('albums-total-count');
  const editorPanel = document.getElementById('editor-panel');
  const toastEl = document.getElementById('admin-toast');

  const tabAlbumsBtn = document.getElementById('btn-tab-albums');
  const tabCustomizeBtn = document.getElementById('btn-tab-customize');
  const tabSupabaseBtn = document.getElementById('btn-tab-supabase');

  const adminBottomNav = document.getElementById('admin-bottom-nav');
  const mobAdminAlbums = document.getElementById('mob-admin-albums');
  const mobAdminUpload = document.getElementById('mob-admin-upload');
  const mobAdminCustomize = document.getElementById('mob-admin-customize');
  const mobAdminSupabase = document.getElementById('mob-admin-supabase');

  let mobileViewMode = 'list'; // 'list' | 'editor'

  function setMobileView(view) {
    mobileViewMode = view;
    workspace.classList.toggle('mob-view-list', view === 'list');
    workspace.classList.toggle('mob-view-editor', view === 'editor');
    syncTopbarTabs();
  }

  function esc(str) {
    return String(str ?? '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[c]));
  }

  let toastTimer;
  function showToast(msg) {
    toastEl.textContent = `▪ ${msg}`;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 4000);
  }

  function syncTopbarTabs() {
    tabAlbumsBtn.classList.toggle('active-tab', state.mode === 'album');
    tabCustomizeBtn.classList.toggle('active-tab', state.mode === 'customize');
    tabSupabaseBtn.classList.toggle('active-tab', state.mode === 'supabase');

    if (mobAdminAlbums) mobAdminAlbums.classList.toggle('active', state.mode === 'album' && mobileViewMode === 'list');
    if (mobAdminUpload) mobAdminUpload.classList.toggle('active', state.mode === 'album' && mobileViewMode === 'editor');
    if (mobAdminCustomize) mobAdminCustomize.classList.toggle('active', state.mode === 'customize');
    if (mobAdminSupabase) mobAdminSupabase.classList.toggle('active', state.mode === 'supabase');
  }

  function slugify(text) {
    return String(text || 'album')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'album';
  }

  async function sbReadPortfolio() {
    const sb = getBrowserSbConfig();
    if (sb.enabled && sb.url && sb.key) {
      try {
        const res = await fetch(`${sb.url}/rest/v1/portfolio_store?id=eq.main&select=data`, {
          headers: { 'apikey': sb.key, 'Authorization': `Bearer ${sb.key}` }
        });
        if (res.ok) {
          const rows = await res.json();
          if (Array.isArray(rows) && rows.length > 0 && rows[0].data && Array.isArray(rows[0].data.albums)) {
            return rows[0].data;
          }
        }
      } catch (e) {}
    }
    const staticRes = await fetch('/portfolio.json');
    const seed = await staticRes.json();
    try { await sbWritePortfolio(seed); } catch (e) {}
    return seed;
  }

  async function sbWritePortfolio(data) {
    const sb = getBrowserSbConfig();
    if (!sb.enabled || !sb.url || !sb.key) return data;
    const res = await fetch(`${sb.url}/rest/v1/portfolio_store`, {
      method: 'POST',
      headers: {
        'apikey': sb.key,
        'Authorization': `Bearer ${sb.key}`,
        'Content-Type': 'application/json',
        'Prefer': 'resolution=merge-duplicates'
      },
      body: JSON.stringify({ id: 'main', data, updated_at: new Date().toISOString() })
    });
    if (!res.ok) {
      const errTxt = await res.text();
      throw new Error(`Execute o script SQL no Supabase primeiro! (${res.status}: ${errTxt})`);
    }
    return data;
  }

  async function uploadPhotoBlob(albumId, photoId, variant, ext, blob) {
    // Try Node backend first if running locally
    if (hasNodeBackend) {
      try {
        const r = await fetch(`/api/upload-file?albumId=${encodeURIComponent(albumId)}&photoId=${photoId}&variant=${variant}&ext=${encodeURIComponent(ext)}`, {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${token}` },
          body: blob
        });
        const ct = r.headers.get('content-type') || '';
        if (r.ok && ct.includes('application/json')) return await r.json();
      } catch (e) {}
    }

    // Direct upload to Supabase Storage from browser (Cloudflare Pages compatible)
    const sb = getBrowserSbConfig();
    const cleanAlbum = slugify(albumId);
    const filename = (variant === 'orig' || variant === 'audio') ? `${photoId}${ext}` : `${photoId}_${variant}${ext}`;
    const objectPath = `${cleanAlbum}/${filename}`;
    const uploadUrl = `${sb.url}/storage/v1/object/${sb.bucket}/${objectPath}`;

    const mimeMap = {
      '.webp': 'image/webp',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.png': 'image/png',
      '.avif': 'image/avif',
      '.mp3': 'audio/mpeg',
      '.m4a': 'audio/mp4',
      '.ogg': 'audio/ogg',
      '.wav': 'audio/wav'
    };

    const sbRes = await fetch(uploadUrl, {
      method: 'POST',
      headers: {
        'apikey': sb.key,
        'Authorization': `Bearer ${sb.key}`,
        'Content-Type': blob.type || mimeMap[ext] || 'application/octet-stream',
        'x-upsert': 'true',
        'Cache-Control': 'max-age=31536000'
      },
      body: blob
    });

    if (!sbRes.ok) {
      const errTxt = await sbRes.text();
      throw new Error(`Supabase Storage (${sbRes.status}): Execute o SQL no Supabase para criar o bucket 'portfolio'. (${errTxt})`);
    }

    return {
      ok: true,
      storage: 'supabase',
      url: `${sb.url}/storage/v1/object/public/${sb.bucket}/${objectPath}`,
      size: blob.size,
      photoId,
      variant
    };
  }

  async function apiFetch(url, options = {}) {
    const method = (options.method || 'GET').toUpperCase();
    const rawBody = options.body;

    // 1. Try local Node API if available
    if (hasNodeBackend) {
      try {
        const headers = { ...(options.headers || {}), 'Authorization': `Bearer ${token}` };
        let bodyToSend = rawBody;
        if (rawBody && typeof rawBody === 'object' && !(rawBody instanceof Blob)) {
          headers['Content-Type'] = 'application/json';
          bodyToSend = JSON.stringify(rawBody);
        }
        const res = await fetch(url, { ...options, method, headers, body: bodyToSend });
        const ct = res.headers.get('content-type') || '';
        if (ct.includes('application/json')) {
          if (res.status === 401) { logout(); throw new Error('Sessão expirada'); }
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || 'Erro na requisição');
          return data;
        }
      } catch (e) {
        if (e.message === 'Sessão expirada') throw e;
      }
    }

    // 2. Direct Browser -> Supabase Cloud execution (for Cloudflare Pages / Static Deploy)
    if (url === '/api/portfolio' && method === 'GET') {
      return await sbReadPortfolio();
    }

    if (url === '/api/supabase/config' && method === 'GET') {
      const sb = getBrowserSbConfig();
      return {
        ok: true,
        url: sb.url,
        keyMasked: sb.key ? `${sb.key.slice(0, 12)}...${sb.key.slice(-6)}` : '',
        hasKey: Boolean(sb.key),
        bucket: sb.bucket,
        enabled: sb.enabled,
        sqlScript: DEFAULT_SQL_SCRIPT
      };
    }

    if (url === '/api/supabase/config' && method === 'POST') {
      const current = getBrowserSbConfig();
      const next = {
        url: (rawBody.url || current.url).replace(/\/rest\/v1\/?$/i, '').replace(/\/+$/, ''),
        key: rawBody.key ? rawBody.key.trim() : current.key,
        bucket: (rawBody.bucket || current.bucket || 'portfolio').trim(),
        enabled: rawBody.enabled !== false
      };
      localStorage.setItem(SB_CFG_KEY, JSON.stringify(next));
      await sbWritePortfolio({ settings: state.settings, albums: state.albums });
      return { ok: true, ...next };
    }

    if (url === '/api/settings' && method === 'PUT') {
      const data = { settings: state.settings, albums: state.albums };
      data.settings = {
        ...data.settings,
        ...rawBody,
        theme: { ...(data.settings.theme || {}), ...(rawBody.theme || {}) },
        whatsapp: { ...(data.settings.whatsapp || {}), ...(rawBody.whatsapp || {}) },
        audio: { ...(data.settings.audio || {}), ...(rawBody.audio || {}) },
        labels: { ...(data.settings.labels || {}), ...(rawBody.labels || {}) }
      };
      await sbWritePortfolio(data);
      return { ok: true, settings: data.settings };
    }

    if (url === '/api/albums' && method === 'POST') {
      const data = { settings: state.settings, albums: [...state.albums] };
      let baseSlug = slugify(rawBody.slug || rawBody.title || 'novo-album');
      let slug = baseSlug;
      let counter = 2;
      while (data.albums.some((a) => a.slug === slug || a.id === slug)) {
        slug = `${baseSlug}-${counter++}`;
      }
      const newAlbum = {
        id: slug,
        slug,
        title: rawBody.title || 'Novo Álbum',
        category: rawBody.category || 'Photography',
        date: rawBody.date || new Date().toISOString().split('T')[0],
        location: rawBody.location || '',
        description: rawBody.description || '',
        cover: { src: '', srcset: '', width: 3000, height: 4000, position: 'center' },
        photos: [],
        tracks: []
      };
      data.albums.unshift(newAlbum);
      await sbWritePortfolio(data);
      return { ok: true, album: newAlbum };
    }

    if (url === '/api/albums/reorder' && method === 'PUT') {
      const data = { settings: state.settings, albums: [...state.albums] };
      await sbWritePortfolio(data);
      return { ok: true, albums: data.albums };
    }

    const albumMatch = url.match(/^\/api\/albums\/([^/]+)$/);
    if (albumMatch) {
      const albumId = decodeURIComponent(albumMatch[1]);
      const data = { settings: state.settings, albums: [...state.albums] };
      const idx = data.albums.findIndex((a) => a.id === albumId || a.slug === albumId);
      if (idx === -1) throw new Error('Álbum não encontrado');
      if (method === 'PUT') {
        data.albums[idx] = { ...data.albums[idx], ...rawBody };
        await sbWritePortfolio(data);
        return { ok: true, album: data.albums[idx] };
      }
      if (method === 'DELETE') {
        data.albums.splice(idx, 1);
        await sbWritePortfolio(data);
        return { ok: true };
      }
    }

    const photosMatch = url.match(/^\/api\/albums\/([^/]+)\/photos$/);
    if (photosMatch && method === 'POST') {
      const albumId = decodeURIComponent(photosMatch[1]);
      const data = { settings: state.settings, albums: [...state.albums] };
      const album = data.albums.find((a) => a.id === albumId || a.slug === albumId);
      if (!album) throw new Error('Álbum não encontrado');
      const newPhotos = Array.isArray(rawBody.photos) ? rawBody.photos : [rawBody];
      newPhotos.forEach((p) => {
        album.photos.push(p);
        if (!album.cover || !album.cover.src) {
          album.cover = { src: p.src, srcset: p.srcset, width: p.width, height: p.height, position: 'center' };
        }
      });
      await sbWritePortfolio(data);
      return { ok: true, album };
    }

    const photoItemMatch = url.match(/^\/api\/albums\/([^/]+)\/photos\/([^/]+)$/);
    if (photoItemMatch) {
      const albumId = decodeURIComponent(photoItemMatch[1]);
      const photoId = decodeURIComponent(photoItemMatch[2]);
      const data = { settings: state.settings, albums: [...state.albums] };
      const album = data.albums.find((a) => a.id === albumId || a.slug === albumId);
      if (!album) throw new Error('Álbum não encontrado');

      if (method === 'DELETE') {
        album.photos = album.photos.filter((p) => p.id !== photoId);
        if (album.photos.length > 0 && (!album.cover || !album.cover.src)) {
          const first = album.photos[0];
          album.cover = { src: first.src, srcset: first.srcset, width: first.width, height: first.height, position: 'center' };
        }
        await sbWritePortfolio(data);
        return { ok: true, album };
      }

      if (method === 'PUT') {
        const photo = album.photos.find((p) => p.id === photoId);
        if (!photo) throw new Error('Foto não encontrada');
        if (rawBody.caption !== undefined) photo.caption = rawBody.caption;
        if (rawBody.setAsCover) {
          album.cover = { src: photo.src, srcset: photo.srcset, width: photo.width, height: photo.height, position: 'center' };
        }
        await sbWritePortfolio(data);
        return { ok: true, album };
      }
    }

    throw new Error('Operação não suportada');
  }

  function logout() {
    token = '';
    localStorage.removeItem(TOKEN_KEY);
    workspace.classList.remove('active');
    if (adminBottomNav) adminBottomNav.classList.remove('visible');
    loginScreen.style.display = 'flex';
  }

  const DEFAULT_ADMIN_LABELS = {
    navHome: 'INÍCIO',
    navWorks: 'TRABALHOS',
    navAbout: 'SOBRE',
    navContact: 'CONTATO',
    navMenu: 'MENU',
    navWhatsAppMob: 'WHATS',
    filterAll: 'TODOS',
    albumBack: '← VOLTAR AOS TRABALHOS',
    gridCol1: '1 COL (EDITORIAL)',
    gridCol2: '2 COLS',
    gridCol3: '3 COLS',
    albumPrev: '← ÁLBUM ANTERIOR',
    albumNext: 'PRÓXIMO ÁLBUM →',
    footerContact: '▪ ENTRE EM CONTATO',
    footerAlbums: '▪ TODOS OS ÁLBUNS',
    footerAbout: '▪ SOBRE A ARTISTA',
    backToTop: 'Voltar ao Topo ↑',
    contactSend: 'ENVIAR MENSAGEM →',
    contactWhatsApp: '▪ INICIAR CONVERSA NO WHATSAPP →',
    contactWhatsAppDirect: 'CHAMAR NO WHATSAPP →',
    audioPlay: '▶ TOCAR',
    audioPause: '❚❚ PAUSAR',
    audioStop: '■ PARAR',
    lightboxZoom: '[+] ZOOM 1:1',
    lightboxFit: '[-] AJUSTAR À TELA',
    lightboxDownload: '[↓] HD',
    lightboxClose: '[X] FECHAR'
  };

  function sanitizeLegacyDefaults(s = {}) {
    const out = { ...s };
    if (/millena/i.test(out.artistName || '')) out.artistName = 'JENNIFER SARMENTO';
    if (!out.artistMonogram || (out.artistMonogram === 'M' && /jennifer/i.test(out.artistName || 'JENNIFER'))) out.artistMonogram = 'J';
    if (/millena/i.test(out.pageTitle || '') || out.pageTitle === 'Jennifer Sarmento | Portfolio') {
      out.pageTitle = 'Jennifer Sarmento | Portfólio';
    }
    if (out.jobTitle === 'Photographer | Visual Artist') out.jobTitle = 'Fotógrafa | Artista Visual';
    if (/millenakras/i.test(out.email || '')) out.email = 'contato@jennifersarmento.com';
    if (/millenakras/i.test(out.instagram || '')) out.instagram = '@jennifersarmento';
    if (/millenakras/i.test(out.instagramUrl || '')) out.instagramUrl = 'https://www.instagram.com/jennifersarmento/';
    if (out.aboutLocation === 'Brazil / Worldwide') out.aboutLocation = 'Brasil / Mundial';
    if (out.aboutTitle === 'CAPTURING THE RAW ATMOSPHERE OF LIVE SHOWS & VISUAL CULTURE.') {
      out.aboutTitle = 'CAPTURANDO A ATMOSFERA AUTÊNTICA DE MOMENTOS AO VIVO & CULTURA VISUAL.';
    }
    if (typeof out.aboutText === 'string' && out.aboutText.startsWith('Visual artist and concert photographer focused on translating')) {
      out.aboutText = 'Artista visual e fotógrafa dedicada a traduzir momentos intensos, retratos autênticos e atmosferas únicas em narrativas visuais marcantes.\n\nCada álbum deste portfólio é preservado em ultra-alta resolução, permitindo vivenciar o grão, a iluminação e a emoção de cada registro com máxima fidelidade no computador e no celular.';
    }
    if (Array.isArray(out.aboutSpecialties)) {
      const specMap = {
        'Concert Photography': 'Fotografia de Shows & Eventos',
        'Tour Documentation': 'Documentação de Turnês',
        'Editorial & Portraits': 'Editorial & Retratos',
        'Poster & Visual Design': 'Design Visual & Direção de Arte',
        'Visual Design': 'Design Visual'
      };
      out.aboutSpecialties = out.aboutSpecialties.map((item) => specMap[item] || item);
    }
    if (out.heroMarkup && (/millena/i.test(out.heroMarkup) || /A PHOTOGRAPHER AND VISUAL ARTIST DRAWN TO/i.test(out.heroMarkup))) {
      out.heroMarkup = '{SOU} {JENNIFER SARMENTO}, FOTÓGRAFA E ARTISTA VISUAL ATRAÍDA PELA {MÚSICA}, {MOVIMENTO} E PELA {ENERGIA} DOS MOMENTOS AO VIVO. EU *AMO* EXPLORAR A ATMOSFERA, A {EMOÇÃO} E A INTENSIDADE {AUTÊNTICA} DE CADA {REGISTRO}.';
    }
    if (Array.isArray(out.heroSegments)) {
      const joined = out.heroSegments.map((seg) => seg.text || '').join('');
      if (/millena/i.test(joined) || /A PHOTOGRAPHER AND VISUAL ARTIST DRAWN TO/i.test(joined)) {
        out.heroSegments = [];
      }
    }
    return out;
  }

  async function loadPortfolio() {
    const data = await apiFetch('/api/portfolio');
    state.settings = sanitizeLegacyDefaults(data.settings || {});
    state.albums = Array.isArray(data.albums) ? data.albums : [];
    if (!state.selectedAlbumId && state.albums.length > 0) {
      state.selectedAlbumId = state.albums[0].id;
    }
    try {
      const sbCfg = await apiFetch('/api/supabase/config');
      state.supabaseConfig = sbCfg;
    } catch (e) {}
    renderSidebar();
    renderEditor();
  }

  // Persist Album Order after Drag & Drop or Arrows
  async function persistAlbumOrder(fromIndex, toIndex) {
    if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0 || fromIndex >= state.albums.length || toIndex >= state.albums.length) {
      return;
    }
    const arr = [...state.albums];
    const [moved] = arr.splice(fromIndex, 1);
    arr.splice(toIndex, 0, moved);
    state.albums = arr;
    renderSidebar();
    try {
      await apiFetch('/api/albums/reorder', { method: 'PUT', body: { orderedIds: arr.map((a) => a.id) } });
      showToast('Ordem dos álbuns atualizada!');
    } catch (err) {
      showToast(`Erro ao salvar ordem: ${err.message}`);
    }
  }

  // Render Left Sidebar of Albums (With Desktop + Mobile Drag and Drop!)
  function renderSidebar() {
    syncTopbarTabs();
    albumsCountEl.textContent = state.albums.length;
    albumListEl.innerHTML = state.albums.map((album, idx) => {
      const coverSrc = (album.cover && album.cover.src) || (album.photos && album.photos[0] && album.photos[0].src) || '/favicon.svg';
      const count = Array.isArray(album.photos) ? album.photos.length : 0;
      const tracksCount = Array.isArray(album.tracks) ? album.tracks.length : 0;
      const isSelected = state.mode === 'album' && state.selectedAlbumId === album.id;
      return `
        <div class="album-list-item ${isSelected ? 'selected' : ''}" draggable="true" data-album-index="${idx}" data-select-album="${esc(album.id)}">
          <div class="drag-handle" title="Arraste para reordenar" aria-label="Arraste para reordenar">⠿</div>
          <img src="${esc(coverSrc)}" alt="" class="album-thumb" draggable="false">
          <div class="album-item-info">
            <div class="album-item-title">${esc(album.title)}</div>
            <div class="album-item-meta">${esc(album.category || 'Photography')} · [${count} FOTOS]${tracksCount > 0 ? ` · ♫ ${tracksCount}` : ''}</div>
          </div>
          <div class="order-btns">
            <button type="button" class="order-btn" data-move-up="${idx}" title="Mover para cima">&uarr;</button>
            <button type="button" class="order-btn" data-move-down="${idx}" title="Mover para baixo">&darr;</button>
          </div>
        </div>
      `;
    }).join('');

    let dragSrcIndex = null;

    function clearDragMarkers() {
      albumListEl.querySelectorAll('.album-list-item').forEach((el) => {
        el.classList.remove('dragging', 'drag-over-top', 'drag-over-bottom');
      });
    }

    albumListEl.querySelectorAll('.album-list-item').forEach((item) => {
      const idx = Number(item.getAttribute('data-album-index'));

      // Select album on click
      item.addEventListener('click', (e) => {
        if (e.target.closest('.order-btn') || e.target.closest('.drag-handle')) return;
        state.mode = 'album';
        state.selectedAlbumId = item.getAttribute('data-select-album');
        setMobileView('editor');
        renderSidebar();
        renderEditor();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });

      // Desktop HTML5 Drag & Drop
      item.addEventListener('dragstart', (e) => {
        dragSrcIndex = idx;
        item.classList.add('dragging');
        e.dataTransfer.effectAllowed = 'move';
        try { e.dataTransfer.setData('text/plain', String(idx)); } catch (err) {}
      });

      item.addEventListener('dragover', (e) => {
        e.preventDefault();
        if (dragSrcIndex === null || dragSrcIndex === idx) return;
        e.dataTransfer.dropEffect = 'move';
        const rect = item.getBoundingClientRect();
        const isTopHalf = (e.clientY - rect.top) < (rect.height / 2);
        item.classList.toggle('drag-over-top', isTopHalf);
        item.classList.toggle('drag-over-bottom', !isTopHalf);
      });

      item.addEventListener('dragleave', () => {
        item.classList.remove('drag-over-top', 'drag-over-bottom');
      });

      item.addEventListener('drop', async (e) => {
        e.preventDefault();
        if (dragSrcIndex === null || dragSrcIndex === idx) {
          clearDragMarkers();
          return;
        }
        const rect = item.getBoundingClientRect();
        const isTopHalf = (e.clientY - rect.top) < (rect.height / 2);
        let targetIdx = isTopHalf ? idx : idx + 1;
        if (dragSrcIndex < targetIdx) targetIdx -= 1;
        const from = dragSrcIndex;
        dragSrcIndex = null;
        clearDragMarkers();
        await persistAlbumOrder(from, targetIdx);
      });

      item.addEventListener('dragend', () => {
        dragSrcIndex = null;
        clearDragMarkers();
      });

      // Mobile Touch Drag & Drop on the grip handle (⠿)
      const handle = item.querySelector('.drag-handle');
      if (handle) {
        let touchDragging = false;
        let touchTargetIdx = idx;

        handle.addEventListener('touchstart', (e) => {
          e.stopPropagation();
          touchDragging = true;
          touchTargetIdx = idx;
          item.classList.add('dragging');
        }, { passive: true });

        handle.addEventListener('touchmove', (e) => {
          if (!touchDragging || !e.touches[0]) return;
          e.preventDefault();
          const touchY = e.touches[0].clientY;
          const items = Array.from(albumListEl.querySelectorAll('.album-list-item'));
          items.forEach((el) => el.classList.remove('drag-over-top', 'drag-over-bottom'));

          for (let i = 0; i < items.length; i++) {
            const rect = items[i].getBoundingClientRect();
            if (touchY >= rect.top && touchY <= rect.bottom) {
              const isTop = (touchY - rect.top) < (rect.height / 2);
              if (i !== idx) {
                items[i].classList.add(isTop ? 'drag-over-top' : 'drag-over-bottom');
              }
              touchTargetIdx = isTop ? i : i + 1;
              if (idx < touchTargetIdx) touchTargetIdx -= 1;
              break;
            }
          }
        }, { passive: false });

        handle.addEventListener('touchend', async () => {
          if (!touchDragging) return;
          touchDragging = false;
          clearDragMarkers();
          if (touchTargetIdx !== idx) {
            await persistAlbumOrder(idx, touchTargetIdx);
          }
        });
      }
    });

    albumListEl.querySelectorAll('[data-move-up]').forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const idx = Number(btn.getAttribute('data-move-up'));
        if (idx <= 0) return;
        await persistAlbumOrder(idx, idx - 1);
      });
    });

    albumListEl.querySelectorAll('[data-move-down]').forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const idx = Number(btn.getAttribute('data-move-down'));
        if (idx >= state.albums.length - 1) return;
        await persistAlbumOrder(idx, idx + 1);
      });
    });
  }

  // Smart Image Optimizer: Converts & scales to maxDimension in high-bitrate WebP (visually lossless)
  function createOptimizedImageBlob(imgElement, maxDimension, quality = 0.93, mimeType = 'image/webp') {
    return new Promise((resolve) => {
      const origW = imgElement.naturalWidth;
      const origH = imgElement.naturalHeight;
      let targetW = origW;
      let targetH = origH;

      if (maxDimension && (origW > maxDimension || origH > maxDimension)) {
        if (origW >= origH) {
          targetW = maxDimension;
          targetH = Math.round(origH * (maxDimension / origW));
        } else {
          targetH = maxDimension;
          targetW = Math.round(origW * (maxDimension / origH));
        }
      }

      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(imgElement, 0, 0, targetW, targetH);
      canvas.toBlob((blob) => resolve({ blob, width: targetW, height: targetH }), mimeType, quality);
    });
  }

  function loadImageFromFile(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = (err) => {
        URL.revokeObjectURL(url);
        reject(err);
      };
      img.src = url;
    });
  }

  // Upload multiple files with smart 4K WebP optimization for Supabase Storage efficiency
  async function handleFilesUpload(files, album) {
    const fileList = Array.from(files).filter((f) => f.type.startsWith('image/'));
    if (!fileList.length) return;

    const progressBox = document.getElementById('upload-progress-box');
    const progressText = document.getElementById('upload-progress-text');
    const progressFill = document.getElementById('upload-progress-fill');

    progressBox.classList.add('active');
    const uploadedPhotos = [];
    const optMode = state.uploadOptimizationMode;

    for (let i = 0; i < fileList.length; i++) {
      const file = fileList[i];
      const pct = Math.round((i / fileList.length) * 100);
      progressFill.style.width = `${pct}%`;

      try {
        const img = await loadImageFromFile(file);
        const photoId = `ph_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

        let masterBlob = file;
        let masterW = img.naturalWidth || 3000;
        let masterH = img.naturalHeight || 4000;
        let masterExt = '.webp';

        if (optMode === 'webp4k') {
          progressText.textContent = `OTIMIZANDO 4K WEBP LOSSLESS (${i + 1}/${fileList.length}): ${file.name}...`;
          const opt = await createOptimizedImageBlob(img, 4096, 0.93, 'image/webp');
          masterBlob = opt.blob;
          masterW = opt.width;
          masterH = opt.height;
          masterExt = '.webp';
        } else if (optMode === 'webp6k') {
          progressText.textContent = `OTIMIZANDO 6K WEBP MASTER (${i + 1}/${fileList.length}): ${file.name}...`;
          const opt = await createOptimizedImageBlob(img, 6000, 0.95, 'image/webp');
          masterBlob = opt.blob;
          masterW = opt.width;
          masterH = opt.height;
          masterExt = '.webp';
        } else {
          progressText.textContent = `SUBINDO ARQUIVO 100% BRUTO (${i + 1}/${fileList.length}): ${file.name}...`;
          const extMatch = file.name.match(/\.[a-zA-Z0-9]+$/);
          masterExt = extMatch ? extMatch[0].toLowerCase() : '.jpg';
        }

        // 1. Upload Master Photo (4K WebP / 6K WebP / Raw Original)
        const origRes = await uploadPhotoBlob(album.id, photoId, 'orig', masterExt, masterBlob);

        if (!origRes.ok) throw new Error(origRes.error || 'Falha no upload');

        const srcsetParts = [];

        // 2. Generate responsive 1200px WebP variant for instant grid loading on Mobile & Desktop (~150KB)
        if (masterW > 1300) {
          const v1200 = await createOptimizedImageBlob(img, 1200, 0.90, 'image/webp');
          if (v1200 && v1200.blob) {
            const res1200 = await uploadPhotoBlob(album.id, photoId, 'grid', '.webp', v1200.blob);
            if (res1200.ok) srcsetParts.push(`${res1200.url} ${v1200.width}w`);
          }
        }

        srcsetParts.push(`${origRes.url} ${masterW}w`);

        const sizeKB = Math.round((masterBlob.size || file.size) / 1024);
        uploadedPhotos.push({
          id: photoId,
          src: origRes.url,
          srcset: srcsetParts.join(', '),
          width: masterW,
          height: masterH,
          caption: `${album.title} — ${masterW} × ${masterH}px (${sizeKB} KB)`,
          fileSize: masterBlob.size || file.size,
          storage: origRes.storage || 'local'
        });
      } catch (err) {
        console.error('Upload error on file:', file.name, err);
        showToast(`Erro ao subir ${file.name}: ${err.message}`);
      }
    }

    progressFill.style.width = '100%';
    progressText.textContent = 'SALVANDO FOTOS NO BANCO DE DADOS...';

    if (uploadedPhotos.length > 0) {
      const updated = await apiFetch(`/api/albums/${encodeURIComponent(album.id)}/photos`, {
        method: 'POST',
        body: { photos: uploadedPhotos }
      });
      const idx = state.albums.findIndex((a) => a.id === album.id);
      if (idx !== -1) state.albums[idx] = updated.album;
      showToast(`${uploadedPhotos.length} foto(s) Ultra-HD adicionada(s) com sucesso!`);
    }

    setTimeout(() => {
      progressBox.classList.remove('active');
      renderSidebar();
      renderEditor();
    }, 400);
  }

  // Upload MP3 / Audio files for an album respecting maxTracksPerAlbum limit
  async function handleAudioFilesUpload(files, album) {
    const audioFiles = Array.from(files).filter((f) => {
      const name = (f.name || '').toLowerCase();
      return f.type.startsWith('audio/') || name.endsWith('.mp3') || name.endsWith('.m4a') || name.endsWith('.ogg') || name.endsWith('.wav');
    });
    if (!audioFiles.length) {
      showToast('Selecione arquivos de áudio válidos (.mp3, .m4a, .ogg, .wav)');
      return;
    }

    const audioCfg = state.settings.audio || {};
    const maxTracks = Math.max(1, Number(audioCfg.maxTracksPerAlbum) || 3);
    const existingTracks = Array.isArray(album.tracks) ? [...album.tracks] : [];
    const remainingSlots = maxTracks - existingTracks.length;

    if (remainingSlots <= 0) {
      showToast(`Limite de ${maxTracks} música(s) por álbum atingido! Aumente o limite X acima para adicionar mais.`);
      return;
    }

    const toUpload = audioFiles.slice(0, remainingSlots);
    if (audioFiles.length > remainingSlots) {
      showToast(`Apenas ${remainingSlots} música(s) serão enviadas (limite atual: ${maxTracks} por álbum).`);
    }

    const progressBox = document.getElementById('audio-progress-box');
    const progressText = document.getElementById('audio-progress-text');
    const progressFill = document.getElementById('audio-progress-fill');
    if (progressBox) progressBox.classList.add('active');

    const addedTracks = [];
    for (let i = 0; i < toUpload.length; i++) {
      const file = toUpload[i];
      if (progressFill) progressFill.style.width = `${Math.round((i / toUpload.length) * 100)}%`;
      if (progressText) progressText.textContent = `ENVIANDO MÚSICA (${i + 1}/${toUpload.length}): ${file.name}...`;

      try {
        const extMatch = file.name.match(/\.[a-zA-Z0-9]+$/);
        const ext = extMatch ? extMatch[0].toLowerCase() : '.mp3';
        const trackId = `trk_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        const cleanTitle = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();

        const res = await uploadPhotoBlob(album.id, trackId, 'audio', ext, file);
        if (!res.ok) throw new Error(res.error || 'Falha no upload do áudio');

        addedTracks.push({
          id: trackId,
          title: cleanTitle || `Faixa ${existingTracks.length + addedTracks.length + 1}`,
          src: res.url,
          size: file.size
        });
      } catch (err) {
        console.error('Audio upload error:', err);
        showToast(`Erro ao subir ${file.name}: ${err.message}`);
      }
    }

    if (progressFill) progressFill.style.width = '100%';
    if (progressText) progressText.textContent = 'SALVANDO TRILHA SONORA NO ÁLBUM...';

    if (addedTracks.length > 0) {
      const updatedTracks = [...existingTracks, ...addedTracks];
      const updated = await apiFetch(`/api/albums/${encodeURIComponent(album.id)}`, {
        method: 'PUT',
        body: { tracks: updatedTracks }
      });
      const idx = state.albums.findIndex((a) => a.id === album.id);
      if (idx !== -1) state.albums[idx] = updated.album;
      showToast(`${addedTracks.length} música(s) MP3 adicionada(s) ao álbum!`);
    }

    setTimeout(() => {
      if (progressBox) progressBox.classList.remove('active');
      renderSidebar();
      renderEditor();
    }, 350);
  }

  // Parse Hero Markup string for live preview inside Admin
  function parseHeroMarkupPreview(markup) {
    const tokenRegex = /(\{[^{}]+\}|\*[^*]+\*)/g;
    const parts = String(markup || '').split(tokenRegex);
    return parts.filter(Boolean).map((part) => {
      if (part.startsWith('{') && part.endsWith('}')) {
        return `<span class="font-utara"><strong>${esc(part.slice(1, -1))}</strong></span>`;
      }
      if (part.startsWith('*') && part.endsWith('*')) {
        return `<span class="font-italic"><strong>${esc(part.slice(1, -1))}</strong></span>`;
      }
      return `<strong>${esc(part)}</strong>`;
    }).join('');
  }

  // Main Router for Right Editor Panel
  function renderEditor() {
    syncTopbarTabs();
    if (state.mode === 'customize') {
      renderCustomizationEditor();
      return;
    }
    if (state.mode === 'supabase') {
      renderSupabaseEditor();
      return;
    }
    renderAlbumEditor();
  }

  // 1. ALBUM & PHOTO UPLOAD EDITOR
  function renderAlbumEditor() {
    const album = state.albums.find((a) => a.id === state.selectedAlbumId);
    if (!album) {
      editorPanel.innerHTML = `
        <div class="editor-body">
          <p class="mono-title">NENHUM ÁLBUM SELECIONADO</p>
          <p>Clique em <strong>[+] NOVO ÁLBUM</strong> na barra lateral para criar seu primeiro álbum.</p>
        </div>
      `;
      return;
    }

    const photos = Array.isArray(album.photos) ? album.photos : [];
    const tracks = Array.isArray(album.tracks) ? album.tracks : [];
    const audioCfg = state.settings.audio || {};
    const maxTracks = Math.max(1, Number(audioCfg.maxTracksPerAlbum) || 3);
    const coverSrc = (album.cover && album.cover.src) || '';
    const sbActive = state.supabaseConfig && state.supabaseConfig.enabled;

    editorPanel.innerHTML = `
      <div class="panel-header">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;width:100%">
          <button type="button" class="btn btn-sm mobile-back-to-list-btn" id="btn-mob-back-list">&larr; VOLTAR AOS ÁLBUNS</button>
          <span class="mono-title" style="color:${sbActive ? '#16a34a' : '#767676'}">
            ${sbActive ? '● SUPABASE ATIVO' : '● LOCAL'}
          </span>
        </div>
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;width:100%">
          <h2 style="flex:1;min-width:140px">${esc(album.title)}</h2>
          <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
            <a href="/works/${esc(album.slug)}" target="_blank" class="btn btn-sm">↗ VER</a>
            <button type="button" class="btn btn-danger btn-sm" id="btn-delete-album">EXCLUIR</button>
          </div>
        </div>
      </div>

      <div class="editor-body">
        <!-- Quick Mobile Album Selector -->
        <div class="field mobile-back-to-list-btn" style="flex-direction:column;width:100%;background:#fafafa;padding:12px;border:1.5px solid #000">
          <label>ÁLBUM SELECIONADO PARA EDITAR / SUBIR FOTOS:</label>
          <select id="mobile-quick-album-select" style="width:100%;border:1.5px solid #000;padding:10px;font-weight:700">
            ${state.albums.map((a) => `<option value="${esc(a.id)}" ${a.id === album.id ? 'selected' : ''}>${esc(a.title)} (${(a.photos || []).length} fotos)</option>`).join('')}
          </select>
        </div>

        <form id="album-meta-form" style="display:flex;flex-direction:column;gap:16px">
          <span class="mono-title">▪ 1. INFORMAÇÕES DO ÁLBUM (CAPA & DETALHES)</span>
          <div class="form-grid">
            <div class="field">
              <label>TÍTULO DO ÁLBUM / ARTISTA / SHOW</label>
              <input type="text" name="title" value="${esc(album.title)}" required>
            </div>
            <div class="field">
              <label>CATEGORIA (EX: Photography, Design, Tour)</label>
              <input type="text" name="category" value="${esc(album.category || 'Photography')}" required>
            </div>
            <div class="field">
              <label>DATA DO PROJETO</label>
              <input type="date" name="date" value="${esc(album.date || '')}">
            </div>
            <div class="field">
              <label>LOCAL / SUBTÍTULO</label>
              <input type="text" name="location" value="${esc(album.location || '')}" placeholder="Ex: São Paulo, Brazil / Live Tour">
            </div>
          </div>
          <div class="field">
            <label>DESCRIÇÃO DO ÁLBUM (EXIBIDA NO TOPO DA PÁGINA DO ÁLBUM)</label>
            <textarea name="description" placeholder="Descreva a atmosfera, equipamento ou contexto desse ensaio/show...">${esc(album.description || '')}</textarea>
          </div>
          <div style="display:flex;justify-content:flex-end">
            <button type="submit" class="btn btn-primary" style="width:100%">SALVAR INFORMAÇÕES DO ÁLBUM</button>
          </div>
        </form>

        <hr style="border:0;border-top:2px solid #000;width:100%;margin:4px 0">

        <!-- Smart Optimization Mode + Dropzone -->
        <div style="display:flex;flex-direction:column;gap:14px">
          <span class="mono-title">▪ 2. SUBIR FOTOS EM QUALIDADE MÁXIMA</span>
          <div class="field">
            <label>MODO DE OTIMIZAÇÃO (PARA NÃO LOTAR O SUPABASE):</label>
            <select id="opt-mode-select" style="width:100%;max-width:100%;border:1.5px solid #000;padding:10px;font-family:'Geist Mono',monospace;font-size:12px;background:#fff">
              <option value="webp4k" ${state.uploadOptimizationMode === 'webp4k' ? 'selected' : ''}>★ 4K WEBP 93% (~700KB · +1.200 fotos/1GB)</option>
              <option value="webp6k" ${state.uploadOptimizationMode === 'webp6k' ? 'selected' : ''}>6K WEBP 95% (~1.4MB · ~700 fotos/1GB)</option>
              <option value="original" ${state.uploadOptimizationMode === 'original' ? 'selected' : ''}>100% BRUTO ORIGINAL (10MB a 25MB/foto)</option>
            </select>
          </div>

          <label class="upload-dropzone" id="dropzone">
            <input type="file" id="file-input" multiple accept="image/jpeg,image/png,image/webp,image/avif" style="display:none">
            <strong>[+] TOCAR PARA SELECIONAR OU ARRASTAR FOTOS</strong>
            <p>
              No modo <strong>★ 4K WEBP 93%</strong>, cada foto mantém 100% da nitidez em 4K (até 4096px) reduzindo de ~18MB para ~700KB.
            </p>
          </label>

          <div class="upload-progress-box" id="upload-progress-box">
            <span class="mono-title" id="upload-progress-text">PROCESSANDO FOTOS...</span>
            <div class="progress-bar-track">
              <div class="progress-bar-fill" id="upload-progress-fill"></div>
            </div>
          </div>
        </div>

        <hr style="border:0;border-top:2px solid #000;width:100%;margin:4px 0">

        <!-- Album Soundtrack (MP3) Upload & Manager -->
        <div class="audio-section-box">
          <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px">
            <span class="mono-title">▪ 3. TRILHA SONORA DO ÁLBUM (MÚSICAS MP3) [${tracks.length} / ${maxTracks}]</span>
            <div class="audio-limit-pill">
              <span>LIMITE POR ÁLBUM (X):</span>
              <input type="number" id="inline-max-tracks" min="1" max="30" value="${maxTracks}">
              <button type="button" class="btn btn-sm" id="btn-save-max-tracks">OK</button>
            </div>
          </div>

          <label class="upload-dropzone" id="audio-dropzone" style="padding:20px 14px;${tracks.length >= maxTracks ? 'opacity:0.55;pointer-events:none' : ''}">
            <input type="file" id="audio-file-input" multiple accept="audio/mpeg,.mp3,audio/*" style="display:none" ${tracks.length >= maxTracks ? 'disabled' : ''}>
            <strong style="font-size:15px">♫ ${tracks.length >= maxTracks ? `LIMITE DE ${maxTracks} MÚSICA(S) ATINGIDO` : '[+] SUBIR MÚSICA(S) MP3 PARA ESTE ÁLBUM'}</strong>
            <p>
              ${tracks.length >= maxTracks
                ? `Aumente o número X acima (atualmente ${maxTracks}) ou remova uma faixa para enviar outra.`
                : `Quando o cliente abrir este álbum, a música começará tocando baixinho com player de Pause, Stop e Volume. Restam ${maxTracks - tracks.length} vaga(s).`}
            </p>
          </label>

          <div class="upload-progress-box" id="audio-progress-box">
            <span class="mono-title" id="audio-progress-text">ENVIANDO ÁUDIO...</span>
            <div class="progress-bar-track">
              <div class="progress-bar-fill" id="audio-progress-fill"></div>
            </div>
          </div>

          ${tracks.length > 0 ? `
            <div class="audio-track-list">
              ${tracks.map((trk, tIdx) => `
                <div class="audio-track-row">
                  <span class="mono-title">[${String(tIdx + 1).padStart(2, '0')}]</span>
                  <input type="text" value="${esc(trk.title || 'Faixa')}" data-track-title="${esc(trk.id)}" placeholder="Nome da música">
                  <audio controls preload="none" src="${esc(trk.src)}"></audio>
                  <div style="display:flex;gap:4px">
                    <button type="button" class="btn btn-sm" data-track-up="${tIdx}" title="Subir faixa">&uarr;</button>
                    <button type="button" class="btn btn-sm" data-track-down="${tIdx}" title="Descer faixa">&darr;</button>
                    <button type="button" class="btn btn-danger btn-sm" data-del-track="${esc(trk.id)}" title="Remover música">✕</button>
                  </div>
                </div>
              `).join('')}
            </div>
          ` : ''}
        </div>

        <hr style="border:0;border-top:2px solid #000;width:100%;margin:4px 0">

        <div style="display:flex;flex-direction:column;gap:14px">
          <span class="mono-title">▪ 4. FOTOS DO ÁLBUM [${photos.length}] (CLIQUE EM "DEFINIR CAPA" PARA ESCOLHER A CAPA DA HOME)</span>
          <div class="admin-photos-grid">
            ${photos.map((photo, index) => {
              const isCover = coverSrc === photo.src;
              const num = String(index + 1).padStart(2, '0');
              return `
                <div class="admin-photo-card ${isCover ? 'is-cover' : ''}">
                  ${isCover ? '<span class="cover-badge">★ CAPA DO ÁLBUM</span>' : ''}
                  <div class="admin-photo-preview">
                    <img src="${esc(photo.src)}" alt="">
                    <span class="res-badge">${photo.width || 3000} × ${photo.height || 4000} PX</span>
                  </div>
                  <div class="admin-photo-controls">
                    <input type="text" value="${esc(photo.caption || '')}" data-caption-id="${esc(photo.id)}" placeholder="Legenda da foto [${num}]">
                    <div class="admin-photo-actions">
                      <button type="button" class="btn btn-sm" data-set-cover="${esc(photo.id)}" style="flex:1">
                        ${isCover ? '★ CAPA ATUAL' : 'DEFINIR CAPA'}
                      </button>
                      <button type="button" class="btn btn-danger btn-sm" data-del-photo="${esc(photo.id)}" title="Remover foto">✕</button>
                    </div>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      </div>
    `;

    const mobBackBtn = document.getElementById('btn-mob-back-list');
    if (mobBackBtn) {
      mobBackBtn.addEventListener('click', () => {
        setMobileView('list');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    }

    const mobQuickSelect = document.getElementById('mobile-quick-album-select');
    if (mobQuickSelect) {
      mobQuickSelect.addEventListener('change', (e) => {
        state.selectedAlbumId = e.target.value;
        renderSidebar();
        renderEditor();
      });
    }

    document.getElementById('opt-mode-select').addEventListener('change', (e) => {
      state.uploadOptimizationMode = e.target.value;
    });

    const metaForm = document.getElementById('album-meta-form');
    metaForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(metaForm);
      const res = await apiFetch(`/api/albums/${encodeURIComponent(album.id)}`, {
        method: 'PUT',
        body: {
          title: fd.get('title'),
          category: fd.get('category'),
          date: fd.get('date'),
          location: fd.get('location'),
          description: fd.get('description')
        }
      });
      const idx = state.albums.findIndex((a) => a.id === album.id);
      if (idx !== -1) state.albums[idx] = res.album;
      renderSidebar();
      renderEditor();
      showToast('Informações do álbum salvas!');
    });

    document.getElementById('btn-delete-album').addEventListener('click', async () => {
      if (!confirm(`Tem certeza que deseja excluir o álbum "${album.title}"?`)) return;
      await apiFetch(`/api/albums/${encodeURIComponent(album.id)}`, { method: 'DELETE' });
      state.albums = state.albums.filter((a) => a.id !== album.id);
      state.selectedAlbumId = state.albums[0] ? state.albums[0].id : null;
      renderSidebar();
      renderEditor();
      showToast('Álbum excluído');
    });

    const dropzone = document.getElementById('dropzone');
    const fileInput = document.getElementById('file-input');
    fileInput.addEventListener('change', (e) => {
      if (e.target.files && e.target.files.length) handleFilesUpload(e.target.files, album);
    });
    dropzone.addEventListener('dragover', (e) => { e.preventDefault(); dropzone.classList.add('dragover'); });
    dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
    dropzone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropzone.classList.remove('dragover');
      if (e.dataTransfer.files && e.dataTransfer.files.length) handleFilesUpload(e.dataTransfer.files, album);
    });

    // Audio MP3 handlers
    const btnSaveMaxTracks = document.getElementById('btn-save-max-tracks');
    const inlineMaxTracks = document.getElementById('inline-max-tracks');
    if (btnSaveMaxTracks && inlineMaxTracks) {
      btnSaveMaxTracks.addEventListener('click', async () => {
        const val = Math.max(1, Math.min(30, Number(inlineMaxTracks.value) || 3));
        const res = await apiFetch('/api/settings', {
          method: 'PUT',
          body: { audio: { ...(state.settings.audio || {}), maxTracksPerAlbum: val } }
        });
        state.settings = res.settings;
        renderEditor();
        showToast(`Limite de músicas por álbum definido para ${val}!`);
      });
    }

    const audioDropzone = document.getElementById('audio-dropzone');
    const audioFileInput = document.getElementById('audio-file-input');
    if (audioFileInput && audioDropzone) {
      audioFileInput.addEventListener('change', (e) => {
        if (e.target.files && e.target.files.length) handleAudioFilesUpload(e.target.files, album);
      });
      audioDropzone.addEventListener('dragover', (e) => { e.preventDefault(); audioDropzone.classList.add('dragover'); });
      audioDropzone.addEventListener('dragleave', () => audioDropzone.classList.remove('dragover'));
      audioDropzone.addEventListener('drop', (e) => {
        e.preventDefault();
        audioDropzone.classList.remove('dragover');
        if (e.dataTransfer.files && e.dataTransfer.files.length) handleAudioFilesUpload(e.dataTransfer.files, album);
      });
    }

    editorPanel.querySelectorAll('[data-track-title]').forEach((inp) => {
      inp.addEventListener('change', async () => {
        const trackId = inp.getAttribute('data-track-title');
        const nextTracks = (album.tracks || []).map((t) => t.id === trackId ? { ...t, title: inp.value.trim() || t.title } : t);
        const res = await apiFetch(`/api/albums/${encodeURIComponent(album.id)}`, {
          method: 'PUT',
          body: { tracks: nextTracks }
        });
        const idx = state.albums.findIndex((a) => a.id === album.id);
        if (idx !== -1) state.albums[idx] = res.album;
        showToast('Nome da música atualizado!');
      });
    });

    editorPanel.querySelectorAll('[data-track-up]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const tIdx = Number(btn.getAttribute('data-track-up'));
        const nextTracks = [...(album.tracks || [])];
        if (tIdx <= 0) return;
        [nextTracks[tIdx - 1], nextTracks[tIdx]] = [nextTracks[tIdx], nextTracks[tIdx - 1]];
        const res = await apiFetch(`/api/albums/${encodeURIComponent(album.id)}`, {
          method: 'PUT',
          body: { tracks: nextTracks }
        });
        const idx = state.albums.findIndex((a) => a.id === album.id);
        if (idx !== -1) state.albums[idx] = res.album;
        renderEditor();
        showToast('Ordem da trilha sonora atualizada');
      });
    });

    editorPanel.querySelectorAll('[data-track-down]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const tIdx = Number(btn.getAttribute('data-track-down'));
        const nextTracks = [...(album.tracks || [])];
        if (tIdx >= nextTracks.length - 1) return;
        [nextTracks[tIdx], nextTracks[tIdx + 1]] = [nextTracks[tIdx + 1], nextTracks[tIdx]];
        const res = await apiFetch(`/api/albums/${encodeURIComponent(album.id)}`, {
          method: 'PUT',
          body: { tracks: nextTracks }
        });
        const idx = state.albums.findIndex((a) => a.id === album.id);
        if (idx !== -1) state.albums[idx] = res.album;
        renderEditor();
        showToast('Ordem da trilha sonora atualizada');
      });
    });

    editorPanel.querySelectorAll('[data-del-track]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const trackId = btn.getAttribute('data-del-track');
        const nextTracks = (album.tracks || []).filter((t) => t.id !== trackId);
        const res = await apiFetch(`/api/albums/${encodeURIComponent(album.id)}`, {
          method: 'PUT',
          body: { tracks: nextTracks }
        });
        const idx = state.albums.findIndex((a) => a.id === album.id);
        if (idx !== -1) state.albums[idx] = res.album;
        renderSidebar();
        renderEditor();
        showToast('Música removida do álbum');
      });
    });

    editorPanel.querySelectorAll('[data-caption-id]').forEach((inp) => {
      inp.addEventListener('change', async () => {
        const photoId = inp.getAttribute('data-caption-id');
        const res = await apiFetch(`/api/albums/${encodeURIComponent(album.id)}/photos/${encodeURIComponent(photoId)}`, {
          method: 'PUT',
          body: { caption: inp.value }
        });
        const idx = state.albums.findIndex((a) => a.id === album.id);
        if (idx !== -1) state.albums[idx] = res.album;
        showToast('Legenda atualizada');
      });
    });

    editorPanel.querySelectorAll('[data-set-cover]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const photoId = btn.getAttribute('data-set-cover');
        const res = await apiFetch(`/api/albums/${encodeURIComponent(album.id)}/photos/${encodeURIComponent(photoId)}`, {
          method: 'PUT',
          body: { setAsCover: true }
        });
        const idx = state.albums.findIndex((a) => a.id === album.id);
        if (idx !== -1) state.albums[idx] = res.album;
        renderSidebar();
        renderEditor();
        showToast('Capa do álbum atualizada!');
      });
    });

    editorPanel.querySelectorAll('[data-del-photo]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const photoId = btn.getAttribute('data-del-photo');
        const res = await apiFetch(`/api/albums/${encodeURIComponent(album.id)}/photos/${encodeURIComponent(photoId)}`, {
          method: 'DELETE'
        });
        const idx = state.albums.findIndex((a) => a.id === album.id);
        if (idx !== -1) state.albums[idx] = res.album;
        renderSidebar();
        renderEditor();
        showToast('Foto removida do álbum');
      });
    });
  }

  // 2. COMPLETE SITE CUSTOMIZATION EDITOR (Colors, Hero Statement + Toggle, WhatsApp, Identity & Bio)
  function renderCustomizationEditor() {
    const s = state.settings || {};
    const t = s.theme || {};
    const wa = s.whatsapp || {};
    const audio = s.audio || {};
    const lbl = { ...DEFAULT_ADMIN_LABELS, ...(s.labels || {}) };
    const audioMaxTracks = Math.max(1, Number(audio.maxTracksPerAlbum) || 3);
    const audioVolPct = Math.round((audio.defaultVolume !== undefined ? Number(audio.defaultVolume) : 0.25) * 100);

    const defaultMarkup = '{SOU} {JENNIFER SARMENTO}, FOTÓGRAFA E ARTISTA VISUAL ATRAÍDA PELA {MÚSICA}, {MOVIMENTO} E PELA {ENERGIA} DOS MOMENTOS AO VIVO. EU *AMO* EXPLORAR A ATMOSFERA, A {EMOÇÃO} E A INTENSIDADE {AUTÊNTICA} DE CADA {REGISTRO}.';
    const currentMarkup = s.heroMarkup || defaultMarkup;
    const defaultContactIntro = 'Disponível para ensaios fotográficos, cobertura de shows e eventos, retratos artísticos e projetos de direção visual.';
    const currentContactIntro = (s.contactIntroText && String(s.contactIntroText).trim()) ? s.contactIntroText : defaultContactIntro;
    const currentAboutPhoto = s.aboutPhoto || '';
    const fallbackAboutPhoto = (state.albums[0] && state.albums[0].cover && state.albums[0].cover.src) || '';

    editorPanel.innerHTML = `
      <div class="panel-header">
        <h2>🎨 PERSONALIZAÇÃO COMPLETA DO SITE</h2>
        <button type="button" class="btn btn-primary btn-sm" id="btn-save-all-top">SALVAR TODAS AS ALTERAÇÕES</button>
      </div>

      <div class="editor-body">
        <form id="full-customize-form" style="display:flex;flex-direction:column;gap:24px">

          <!-- SECTION A: CORES BASE E CORES DE DESTAQUE -->
          <div class="settings-section-card">
            <div class="settings-section-header">
              <h3>▪ 1. CORES BASE, CORES DE DESTAQUE & BORDAS</h3>
              <div style="display:flex;gap:8px">
                <button type="button" class="btn btn-sm" id="preset-light">PRESET BRANCO ORIGINAL</button>
                <button type="button" class="btn btn-sm" id="preset-dark">PRESET DARK MODE</button>
                <button type="button" class="btn btn-sm" id="preset-editorial">PRESET EDITORIAL OFF-WHITE</button>
              </div>
            </div>

            <div class="form-grid-3">
              <div class="field">
                <label>COR DE FUNDO DO SITE (BASE)</label>
                <div class="color-picker-wrap">
                  <input type="color" id="cp-bgColor" value="${esc(t.bgColor || '#ffffff')}">
                  <input type="text" name="bgColor" id="tx-bgColor" value="${esc(t.bgColor || '#ffffff')}">
                </div>
              </div>

              <div class="field">
                <label>COR DE FUNDO DOS CARDS / ÁLBUNS</label>
                <div class="color-picker-wrap">
                  <input type="color" id="cp-cardBgColor" value="${esc(t.cardBgColor || '#ffffff')}">
                  <input type="text" name="cardBgColor" id="tx-cardBgColor" value="${esc(t.cardBgColor || '#ffffff')}">
                </div>
              </div>

              <div class="field">
                <label>COR PRINCIPAL DO TEXTO</label>
                <div class="color-picker-wrap">
                  <input type="color" id="cp-textColor" value="${esc(t.textColor || '#000000')}">
                  <input type="text" name="textColor" id="tx-textColor" value="${esc(t.textColor || '#000000')}">
                </div>
              </div>

              <div class="field">
                <label>COR DE DESTAQUE (BOTÕES / LINKS ATIVOS)</label>
                <div class="color-picker-wrap">
                  <input type="color" id="cp-accentColor" value="${esc(t.accentColor || '#000000')}">
                  <input type="text" name="accentColor" id="tx-accentColor" value="${esc(t.accentColor || '#000000')}">
                </div>
              </div>

              <div class="field">
                <label>COR DESTAQUE DAS PALAVRAS DO TOPO (HERO)</label>
                <div class="color-picker-wrap">
                  <input type="color" id="cp-heroHighlightColor" value="${esc(t.heroHighlightColor || '#000000')}">
                  <input type="text" name="heroHighlightColor" id="tx-heroHighlightColor" value="${esc(t.heroHighlightColor || '#000000')}">
                </div>
              </div>

              <div class="field">
                <label>COR DAS BORDAS DA GRADE</label>
                <div class="color-picker-wrap">
                  <input type="color" id="cp-borderColor" value="${esc(t.borderColor || '#000000')}">
                  <input type="text" name="borderColor" id="tx-borderColor" value="${esc(t.borderColor || '#000000')}">
                </div>
              </div>

              <div class="field">
                <label>COR DOS TEXTOS SECUNDÁRIOS / CATEGORIAS</label>
                <div class="color-picker-wrap">
                  <input type="color" id="cp-mutedColor" value="${esc(t.mutedColor || '#868686')}">
                  <input type="text" name="mutedColor" id="tx-mutedColor" value="${esc(t.mutedColor || '#868686')}">
                </div>
              </div>

              <div class="field">
                <label>ESPESSURA DAS BORDAS (PX)</label>
                <select name="borderWidth">
                  <option value="0" ${Number(t.borderWidth) === 0 ? 'selected' : ''}>0px (Sem bordas)</option>
                  <option value="1" ${Number(t.borderWidth) === 1 ? 'selected' : ''}>1px (Fina)</option>
                  <option value="2" ${(t.borderWidth === undefined || Number(t.borderWidth) === 2) ? 'selected' : ''}>2px (Original da Referência)</option>
                  <option value="3" ${Number(t.borderWidth) === 3 ? 'selected' : ''}>3px (Brutalista Forte)</option>
                </select>
              </div>
            </div>
          </div>

          <!-- SECTION B: SESSÃO DO TOPO (HERO STATEMENT + BOTÃO LIGA/DESLIGA) -->
          <div class="settings-section-card">
            <div class="settings-section-header">
              <h3>▪ 2. SESSÃO DE FRASES DO TOPO (HERO) + BOTÃO LIGA / DESLIGA</h3>
            </div>

            <div class="switch-box">
              <div class="switch-label">
                <strong>EXIBIR SESSÃO DE FRASES NO TOPO DA HOME (LIGA / DESLIGA)</strong>
                <span>Quando desligado, a página inicial começa diretamente na grade de álbuns.</span>
              </div>
              <input type="checkbox" class="toggle-input" name="heroEnabled" id="hero-enabled-toggle" ${s.heroEnabled !== false ? 'checked' : ''}>
            </div>

            <div class="field">
              <label>FRASE PERSONALIZADA DO TOPO (USE {PALAVRA} PARA FONTE DISPLAY UTARA E *PALAVRA* PARA ITÁLICO FINO)</label>
              <textarea name="heroMarkup" id="hero-markup-input" rows="4" style="font-family:'Geist Mono',monospace;font-size:13px">${esc(currentMarkup)}</textarea>
              <span style="font-family:'Geist Mono',monospace;font-size:11px;color:var(--gray)">
                Dica: Coloque entre chaves <code>{TEXTO}</code> as palavras que quer destacar na fonte artística <strong>Utara Variable</strong> (e na cor de destaque do topo), e entre asteriscos <code>*TEXTO*</code> o que quiser em <em>Itálico Fino</em>.
              </span>
            </div>

            <div class="field">
              <label>ALINHAMENTO DO TEXTO DO TOPO</label>
              <select name="heroAlignment" id="hero-align-select">
                <option value="justify" ${(s.heroAlignment || 'justify') === 'justify' ? 'selected' : ''}>Justificado (Bloco Retangular Igual à Referência)</option>
                <option value="left" ${s.heroAlignment === 'left' ? 'selected' : ''}>Alinhado à Esquerda</option>
                <option value="center" ${s.heroAlignment === 'center' ? 'selected' : ''}>Centralizado</option>
              </select>
            </div>

            <div class="field">
              <label>PRÉ-VISUALIZAÇÃO AO VIVO DA FRASE DO TOPO:</label>
              <div class="hero-live-preview" id="hero-live-preview">${parseHeroMarkupPreview(currentMarkup)}</div>
            </div>
          </div>

          <!-- SECTION C: BOTÃO DIRETO PARA O WHATSAPP + MENSAGEM PRÉ-DEFINIDA -->
          <div class="settings-section-card">
            <div class="settings-section-header">
              <h3>▪ 3. BOTÃO DIRETO PARA O WHATSAPP (NÚMERO & MENSAGEM PRÉ-DEFINIDA)</h3>
            </div>

            <div class="switch-box">
              <div class="switch-label">
                <strong>ATIVAR INTEGRAÇÃO COM WHATSAPP NO SITE</strong>
                <span>Adiciona botão de contato direto que abre o WhatsApp com sua mensagem pronta.</span>
              </div>
              <input type="checkbox" class="toggle-input" name="waEnabled" ${wa.enabled !== false ? 'checked' : ''}>
            </div>

            <div class="form-grid">
              <div class="field">
                <label>NÚMERO DO WHATSAPP (COM DDI + DDD, APENAS NÚMEROS)</label>
                <input type="text" name="waNumber" value="${esc(wa.number || '5511999999999')}" placeholder="Ex: 5511999999999">
              </div>
              <div class="field">
                <label>TEXTO DO BOTÃO</label>
                <input type="text" name="waButtonText" value="${esc(wa.buttonText || 'WHATSAPP')}" placeholder="Ex: WHATSAPP / ORÇAMENTO">
              </div>
            </div>

            <div class="field">
              <label>MENSAGEM PRÉ-DEFINIDA (QUE JÁ VEM ESCRITA QUANDO O CLIENTE CLICA)</label>
              <textarea name="waMessage" rows="2">${esc(wa.message || 'Olá! Vi seu portfólio e gostaria de conversar sobre um projeto/ensaio.')}</textarea>
            </div>

            <div class="form-grid-3">
              <div class="switch-box">
                <div class="switch-label">
                  <strong>BOTÃO FLUTUANTE</strong>
                  <span>No canto inferior direito</span>
                </div>
                <input type="checkbox" class="toggle-input" name="waShowFloating" ${wa.showFloating !== false ? 'checked' : ''}>
              </div>

              <div class="switch-box">
                <div class="switch-label">
                  <strong>LINK NO MENU TOPO</strong>
                  <span>Ao lado de About / Contact</span>
                </div>
                <input type="checkbox" class="toggle-input" name="waShowInNav" ${wa.showInNav !== false ? 'checked' : ''}>
              </div>

              <div class="switch-box">
                <div class="switch-label">
                  <strong>ESTILO DO BOTÃO FLUTUANTE</strong>
                  <span>Cor do botão</span>
                </div>
                <select name="waFloatingStyle" style="width:auto;border:1.5px solid #000;padding:6px">
                  <option value="brutalist" ${(wa.floatingStyle || 'brutalist') === 'brutalist' ? 'selected' : ''}>Editorial (Cor Destaque)</option>
                  <option value="green" ${wa.floatingStyle === 'green' ? 'selected' : ''}>Verde WhatsApp (#25D366)</option>
                </select>
              </div>
            </div>
          </div>

          <!-- SECTION D: TRILHA SONORA / MÚSICAS MP3 NOS ÁLBUNS -->
          <div class="settings-section-card">
            <div class="settings-section-header">
              <h3>▪ 4. TRILHA SONORA DOS ÁLBUNS (MÚSICAS MP3 & VOLUME)</h3>
            </div>

            <div class="switch-box">
              <div class="switch-label">
                <strong>TOCAR AUTOMATICAMENTE AO ABRIR O ÁLBUM</strong>
                <span>Quando ativado, a música do álbum começa tocando baixinho assim que o cliente abre o álbum.</span>
              </div>
              <input type="checkbox" class="toggle-input" name="audioAutoplay" ${audio.autoplay !== false ? 'checked' : ''}>
            </div>

            <div class="form-grid">
              <div class="field">
                <label>NÚMERO MÁXIMO DE MÚSICAS POR ÁLBUM (X)</label>
                <input type="number" name="audioMaxTracks" min="1" max="30" value="${audioMaxTracks}" required>
              </div>
              <div class="field">
                <label>VOLUME INICIAL AO ABRIR O ÁLBUM (<span id="audio-vol-label">${audioVolPct}%</span>)</label>
                <div style="display:flex;align-items:center;gap:12px;border:1.5px solid #000;padding:11px 12px;background:#fff">
                  <span style="font-family:'Geist Mono',monospace;font-size:11px">BAIXO</span>
                  <input type="range" name="audioDefaultVolume" id="audio-vol-range" min="5" max="100" value="${audioVolPct}" style="flex:1;accent-color:#000">
                  <span style="font-family:'Geist Mono',monospace;font-size:11px">ALTO</span>
                </div>
              </div>
            </div>
          </div>

          <!-- SECTION E: IDENTIDADE, PÁGINA SOBRE (FOTO DEDICADA + BIO) & CONTATO -->
          <div class="settings-section-card">
            <div class="settings-section-header">
              <h3>▪ 5. IDENTIDADE, PÁGINA "SOBRE" (FOTO SEPARADA + BIO) & CONTATO</h3>
            </div>

            <div class="form-grid">
              <div class="field">
                <label>NOME DO ARTISTA (LOGO TOPO DESKTOP)</label>
                <input type="text" name="artistName" value="${esc(s.artistName || 'JENNIFER SARMENTO')}" required>
              </div>
              <div class="field">
                <label>MONOGRAMA (CÍRCULO CENTRAL NO MOBILE)</label>
                <input type="text" name="artistMonogram" maxlength="2" value="${esc(s.artistMonogram || 'J')}" required>
              </div>
              <div class="field">
                <label>SUBTÍTULO / PROFISSÃO</label>
                <input type="text" name="jobTitle" value="${esc(s.jobTitle || 'Fotógrafa | Artista Visual')}">
              </div>
              <div class="field">
                <label>TÍTULO DA ABA DO NAVEGADOR (SEO)</label>
                <input type="text" name="pageTitle" value="${esc(s.pageTitle || 'Jennifer Sarmento | Portfólio')}">
              </div>
              <div class="field">
                <label>E-MAIL DE CONTATO</label>
                <input type="email" name="email" value="${esc(s.email || 'contato@jennifersarmento.com')}">
              </div>
              <div class="field">
                <label>INSTAGRAM (@HANDLE)</label>
                <input type="text" name="instagram" value="${esc(s.instagram || '@jennifersarmento')}">
              </div>
              <div class="field">
                <label>LINK COMPLETO DO INSTAGRAM</label>
                <input type="text" name="instagramUrl" value="${esc(s.instagramUrl || 'https://www.instagram.com/jennifersarmento/')}">
              </div>
              <div class="field">
                <label>LOCALIZAÇÃO / BASE (EXIBIDA EM CONTATO)</label>
                <input type="text" name="aboutLocation" value="${esc(s.aboutLocation || 'Brasil / Mundial')}">
              </div>
            </div>

            <!-- Dedicated Photo Uploader for the About Page -->
            <div class="field" style="border:1.5px solid #000;padding:16px;background:#fafafa;gap:12px">
              <label>FOTO EXCLUSIVA DA PÁGINA "SOBRE" (CONFIGURADA SEPARADAMENTE DOS ÁLBUNS)</label>
              <div style="display:flex;flex-wrap:wrap;gap:16px;align-items:center">
                <div style="width:120px;height:150px;border:2px solid #000;background:#fff;overflow:hidden;flex-shrink:0;display:flex;align-items:center;justify-content:center">
                  ${(currentAboutPhoto || fallbackAboutPhoto)
                    ? `<img id="about-photo-preview-img" src="${esc(currentAboutPhoto || fallbackAboutPhoto)}" alt="Foto Sobre" style="width:100%;height:100%;object-fit:cover;display:block">`
                    : `<span id="about-photo-preview-empty" style="font-family:'Geist Mono',monospace;font-size:10px;text-align:center;padding:8px;color:#767676">SEM FOTO</span>`}
                </div>
                <div style="flex:1;min-width:200px;display:flex;flex-direction:column;gap:10px">
                  <span id="about-photo-status" style="font-family:'Geist Mono',monospace;font-size:11px;color:${currentAboutPhoto ? '#16a34a' : '#767676'}">
                    ${currentAboutPhoto ? '● USANDO FOTO EXCLUSIVA DA PÁGINA SOBRE' : '● NENHUMA FOTO EXCLUSIVA DEFINIDA (USANDO CAPA DO 1º ÁLBUM COMO PADRÃO)'}
                  </span>
                  <div style="display:flex;flex-wrap:wrap;gap:8px">
                    <label class="btn btn-primary btn-sm" style="cursor:pointer">
                      <input type="file" id="about-photo-file-input" accept="image/jpeg,image/png,image/webp,image/avif" style="display:none">
                      [+] ENVIAR FOTO PARA "SOBRE"
                    </label>
                    <button type="button" class="btn btn-danger btn-sm" id="btn-remove-about-photo" style="${currentAboutPhoto ? '' : 'display:none'}">
                      ✕ REMOVER FOTO EXCLUSIVA
                    </button>
                  </div>
                  <input type="hidden" name="aboutPhoto" id="about-photo-url-input" value="${esc(currentAboutPhoto)}">
                  <span style="font-family:'Geist Mono',monospace;font-size:10px;color:#767676">
                    Envie um retrato seu ou qualquer imagem em alta qualidade. Ela aparecerá somente na página "Sobre".
                  </span>
                </div>
              </div>
            </div>

            <div class="field">
              <label>TÍTULO DA PÁGINA "SOBRE"</label>
              <input type="text" name="aboutTitle" value="${esc(s.aboutTitle || '')}">
            </div>

            <div class="field">
              <label>TEXTO BIOGRÁFICO (PÁGINA "SOBRE")</label>
              <textarea name="aboutText" rows="5">${esc(s.aboutText || '')}</textarea>
            </div>

            <div class="field">
              <label>ESPECIALIDADES (SEPARADAS POR VÍRGULA)</label>
              <input type="text" name="aboutSpecialties" value="${esc((s.aboutSpecialties || []).join(', '))}">
            </div>

            <div class="field">
              <label>TEXTO DE "CANAIS DIRETOS" (PÁGINA "ENTRE EM CONTATO")</label>
              <textarea name="contactIntroText" rows="3" placeholder="Ex: Disponível para ensaios fotográficos, cobertura de eventos...">${esc(currentContactIntro)}</textarea>
            </div>
          </div>

          <!-- SECTION F: PERSONALIZAR TEXTOS DE TODOS OS BOTÕES & MENUS -->
          <div class="settings-section-card">
            <div class="settings-section-header">
              <h3>▪ 6. PERSONALIZAR TEXTOS DE TODOS OS BOTÕES & MENUS</h3>
              <button type="button" class="btn btn-sm" id="btn-reset-labels">RESTAURAR PADRÃO PT-BR</button>
            </div>
            <p style="margin:0;font-size:12px;color:#555;line-height:1.5">
              Personalize livremente o texto de qualquer botão ou item de menu do seu portfólio (topo, menu mobile, barra inferior, filtros, página do álbum, rodapé, contato, player de música e lightbox).
            </p>

            <span class="mono-title">NAVEGAÇÃO, MENU & BARRA INFERIOR MOBILE</span>
            <div class="form-grid-3">
              <div class="field">
                <label>BOTÃO INÍCIO</label>
                <input type="text" name="lbl_navHome" value="${esc(lbl.navHome)}">
              </div>
              <div class="field">
                <label>BOTÃO TRABALHOS</label>
                <input type="text" name="lbl_navWorks" value="${esc(lbl.navWorks)}">
              </div>
              <div class="field">
                <label>BOTÃO SOBRE</label>
                <input type="text" name="lbl_navAbout" value="${esc(lbl.navAbout)}">
              </div>
              <div class="field">
                <label>BOTÃO CONTATO</label>
                <input type="text" name="lbl_navContact" value="${esc(lbl.navContact)}">
              </div>
              <div class="field">
                <label>BOTÃO MENU (MOBILE)</label>
                <input type="text" name="lbl_navMenu" value="${esc(lbl.navMenu)}">
              </div>
              <div class="field">
                <label>ABA WHATSAPP (BARRA MOBILE)</label>
                <input type="text" name="lbl_navWhatsAppMob" value="${esc(lbl.navWhatsAppMob)}">
              </div>
            </div>

            <span class="mono-title">FILTROS & PÁGINA DO ÁLBUM</span>
            <div class="form-grid-3">
              <div class="field">
                <label>BOTÃO FILTRO "TODOS"</label>
                <input type="text" name="lbl_filterAll" value="${esc(lbl.filterAll)}">
              </div>
              <div class="field">
                <label>BOTÃO VOLTAR AOS TRABALHOS</label>
                <input type="text" name="lbl_albumBack" value="${esc(lbl.albumBack)}">
              </div>
              <div class="field">
                <label>GRADE: 1 COLUNA</label>
                <input type="text" name="lbl_gridCol1" value="${esc(lbl.gridCol1)}">
              </div>
              <div class="field">
                <label>GRADE: 2 COLUNAS</label>
                <input type="text" name="lbl_gridCol2" value="${esc(lbl.gridCol2)}">
              </div>
              <div class="field">
                <label>GRADE: 3 COLUNAS</label>
                <input type="text" name="lbl_gridCol3" value="${esc(lbl.gridCol3)}">
              </div>
              <div class="field">
                <label>BOTÃO ÁLBUM ANTERIOR</label>
                <input type="text" name="lbl_albumPrev" value="${esc(lbl.albumPrev)}">
              </div>
              <div class="field">
                <label>BOTÃO PRÓXIMO ÁLBUM</label>
                <input type="text" name="lbl_albumNext" value="${esc(lbl.albumNext)}">
              </div>
            </div>

            <span class="mono-title">RODAPÉ & PÁGINA DE CONTATO</span>
            <div class="form-grid-3">
              <div class="field">
                <label>RODAPÉ: CONTATO</label>
                <input type="text" name="lbl_footerContact" value="${esc(lbl.footerContact)}">
              </div>
              <div class="field">
                <label>RODAPÉ: TODOS OS ÁLBUNS</label>
                <input type="text" name="lbl_footerAlbums" value="${esc(lbl.footerAlbums)}">
              </div>
              <div class="field">
                <label>RODAPÉ: SOBRE</label>
                <input type="text" name="lbl_footerAbout" value="${esc(lbl.footerAbout)}">
              </div>
              <div class="field">
                <label>BOTÃO VOLTAR AO TOPO</label>
                <input type="text" name="lbl_backToTop" value="${esc(lbl.backToTop)}">
              </div>
              <div class="field">
                <label>BOTÃO ENVIAR MENSAGEM</label>
                <input type="text" name="lbl_contactSend" value="${esc(lbl.contactSend)}">
              </div>
              <div class="field">
                <label>BOTÃO GRANDE WHATSAPP (CONTATO)</label>
                <input type="text" name="lbl_contactWhatsApp" value="${esc(lbl.contactWhatsApp)}">
              </div>
              <div class="field">
                <label>LINK WHATSAPP DIRETO (CONTATO)</label>
                <input type="text" name="lbl_contactWhatsAppDirect" value="${esc(lbl.contactWhatsAppDirect)}">
              </div>
            </div>

            <span class="mono-title">PLAYER DE MÚSICA & VISUALIZADOR DE FOTOS (LIGHTBOX)</span>
            <div class="form-grid-3">
              <div class="field">
                <label>PLAYER: TOCAR</label>
                <input type="text" name="lbl_audioPlay" value="${esc(lbl.audioPlay)}">
              </div>
              <div class="field">
                <label>PLAYER: PAUSAR</label>
                <input type="text" name="lbl_audioPause" value="${esc(lbl.audioPause)}">
              </div>
              <div class="field">
                <label>PLAYER: PARAR</label>
                <input type="text" name="lbl_audioStop" value="${esc(lbl.audioStop)}">
              </div>
              <div class="field">
                <label>LIGHTBOX: ZOOM 1:1</label>
                <input type="text" name="lbl_lightboxZoom" value="${esc(lbl.lightboxZoom)}">
              </div>
              <div class="field">
                <label>LIGHTBOX: AJUSTAR À TELA</label>
                <input type="text" name="lbl_lightboxFit" value="${esc(lbl.lightboxFit)}">
              </div>
              <div class="field">
                <label>LIGHTBOX: BAIXAR HD</label>
                <input type="text" name="lbl_lightboxDownload" value="${esc(lbl.lightboxDownload)}">
              </div>
              <div class="field">
                <label>LIGHTBOX: FECHAR</label>
                <input type="text" name="lbl_lightboxClose" value="${esc(lbl.lightboxClose)}">
              </div>
            </div>
          </div>

          <div style="display:flex;justify-content:flex-end">
            <button type="submit" class="btn btn-primary" style="padding:16px 28px;font-size:14px">
              SALVAR TODA A PERSONALIZAÇÃO DO SITE &rarr;
            </button>
          </div>
        </form>
      </div>
    `;

    // Sync color pickers <-> text inputs
    ['bgColor', 'cardBgColor', 'textColor', 'accentColor', 'heroHighlightColor', 'borderColor', 'mutedColor'].forEach((key) => {
      const cp = document.getElementById(`cp-${key}`);
      const tx = document.getElementById(`tx-${key}`);
      if (cp && tx) {
        cp.addEventListener('input', () => { tx.value = cp.value; updateHeroLivePreviewColors(); });
        tx.addEventListener('input', () => { if (/^#[0-9a-fA-F]{6}$/.test(tx.value)) cp.value = tx.value; updateHeroLivePreviewColors(); });
      }
    });

    function setThemePreset(preset) {
      Object.entries(preset).forEach(([k, val]) => {
        const cp = document.getElementById(`cp-${k}`);
        const tx = document.getElementById(`tx-${k}`);
        if (cp) cp.value = val;
        if (tx) tx.value = val;
      });
      updateHeroLivePreviewColors();
    }

    document.getElementById('preset-light').addEventListener('click', () => {
      setThemePreset({
        bgColor: '#ffffff',
        cardBgColor: '#ffffff',
        textColor: '#000000',
        accentColor: '#000000',
        heroHighlightColor: '#000000',
        borderColor: '#000000',
        mutedColor: '#868686'
      });
    });

    document.getElementById('preset-dark').addEventListener('click', () => {
      setThemePreset({
        bgColor: '#0a0a0a',
        cardBgColor: '#121212',
        textColor: '#f5f5f5',
        accentColor: '#ffffff',
        heroHighlightColor: '#e11d48',
        borderColor: '#2e2e2e',
        mutedColor: '#9ca3af'
      });
    });

    document.getElementById('preset-editorial').addEventListener('click', () => {
      setThemePreset({
        bgColor: '#f6f4f0',
        cardBgColor: '#fcfbf9',
        textColor: '#141413',
        accentColor: '#141413',
        heroHighlightColor: '#b91c1c',
        borderColor: '#141413',
        mutedColor: '#6b6a65'
      });
    });

    // Live Hero Preview
    const markupInput = document.getElementById('hero-markup-input');
    const previewBox = document.getElementById('hero-live-preview');
    const alignSelect = document.getElementById('hero-align-select');

    function updateHeroLivePreviewColors() {
      const bg = document.getElementById('tx-bgColor').value || '#ffffff';
      const fg = document.getElementById('tx-textColor').value || '#000000';
      const hl = document.getElementById('tx-heroHighlightColor').value || '#000000';
      const bd = document.getElementById('tx-borderColor').value || '#000000';
      previewBox.style.backgroundColor = bg;
      previewBox.style.color = fg;
      previewBox.style.borderColor = bd;
      previewBox.style.textAlign = alignSelect.value;
      previewBox.querySelectorAll('.font-utara, .font-italic').forEach((el) => {
        el.style.color = hl;
      });
    }

    markupInput.addEventListener('input', () => {
      previewBox.innerHTML = parseHeroMarkupPreview(markupInput.value);
      updateHeroLivePreviewColors();
    });
    alignSelect.addEventListener('change', updateHeroLivePreviewColors);
    updateHeroLivePreviewColors();

    const audioVolRange = document.getElementById('audio-vol-range');
    const audioVolLabel = document.getElementById('audio-vol-label');
    if (audioVolRange && audioVolLabel) {
      audioVolRange.addEventListener('input', () => {
        audioVolLabel.textContent = `${audioVolRange.value}%`;
      });
    }

    // Dedicated About Page Photo Upload & Remove Handlers
    const aboutPhotoFileInput = document.getElementById('about-photo-file-input');
    const aboutPhotoUrlInput = document.getElementById('about-photo-url-input');
    const btnRemoveAboutPhoto = document.getElementById('btn-remove-about-photo');
    const aboutPhotoStatus = document.getElementById('about-photo-status');

    if (aboutPhotoFileInput) {
      aboutPhotoFileInput.addEventListener('change', async (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        if (aboutPhotoStatus) {
          aboutPhotoStatus.style.color = '#000';
          aboutPhotoStatus.textContent = '⏳ ENVIANDO FOTO DA PÁGINA SOBRE...';
        }
        try {
          const img = await loadImageFromFile(file);
          const opt = await createOptimizedImageBlob(img, 2400, 0.93, 'image/webp');
          const photoId = `about_${Date.now()}`;
          const uploadRes = await uploadPhotoBlob('about', photoId, 'orig', '.webp', opt.blob);
          if (!uploadRes.ok) throw new Error(uploadRes.error || 'Falha no upload');

          const newUrl = uploadRes.url;
          if (aboutPhotoUrlInput) aboutPhotoUrlInput.value = newUrl;
          const res = await apiFetch('/api/settings', { method: 'PUT', body: { aboutPhoto: newUrl } });
          state.settings = res.settings;

          const previewImg = document.getElementById('about-photo-preview-img');
          if (previewImg) {
            previewImg.src = newUrl;
          } else {
            renderCustomizationEditor();
          }
          if (aboutPhotoStatus) {
            aboutPhotoStatus.style.color = '#16a34a';
            aboutPhotoStatus.textContent = '● FOTO EXCLUSIVA DA PÁGINA SOBRE SALVA!';
          }
          if (btnRemoveAboutPhoto) btnRemoveAboutPhoto.style.display = 'inline-block';
          showToast('Foto da página "Sobre" atualizada com sucesso!');
        } catch (err) {
          console.error('About photo upload error:', err);
          if (aboutPhotoStatus) {
            aboutPhotoStatus.style.color = '#dc2626';
            aboutPhotoStatus.textContent = `✕ ERRO NO UPLOAD: ${err.message}`;
          }
          showToast(`Erro ao enviar foto: ${err.message}`);
        }
      });
    }

    if (btnRemoveAboutPhoto) {
      btnRemoveAboutPhoto.addEventListener('click', async () => {
        if (aboutPhotoUrlInput) aboutPhotoUrlInput.value = '';
        const res = await apiFetch('/api/settings', { method: 'PUT', body: { aboutPhoto: '' } });
        state.settings = res.settings;
        renderCustomizationEditor();
        showToast('Foto exclusiva removida (usando capa do 1º álbum).');
      });
    }

    // Reset all button labels back to Portuguese defaults
    const btnResetLabels = document.getElementById('btn-reset-labels');
    if (btnResetLabels) {
      btnResetLabels.addEventListener('click', () => {
        Object.entries(DEFAULT_ADMIN_LABELS).forEach(([k, val]) => {
          const input = form.querySelector(`[name="lbl_${k}"]`);
          if (input) input.value = val;
        });
        showToast('Textos restaurados no formulário — clique em SALVAR para confirmar.');
      });
    }

    // Form Submit Handler
    const form = document.getElementById('full-customize-form');
    async function saveAllSettings(e) {
      if (e) e.preventDefault();
      const fd = new FormData(form);
      const specialtiesRaw = String(fd.get('aboutSpecialties') || '');
      const specialties = specialtiesRaw.split(',').map((x) => x.trim()).filter(Boolean);

      const labelsPayload = {};
      Object.keys(DEFAULT_ADMIN_LABELS).forEach((k) => {
        const val = String(fd.get(`lbl_${k}`) || '').trim();
        labelsPayload[k] = val || DEFAULT_ADMIN_LABELS[k];
      });

      const payload = {
        artistName: fd.get('artistName'),
        artistMonogram: fd.get('artistMonogram'),
        jobTitle: fd.get('jobTitle'),
        pageTitle: fd.get('pageTitle'),
        email: fd.get('email'),
        instagram: fd.get('instagram'),
        instagramUrl: fd.get('instagramUrl'),
        aboutLocation: fd.get('aboutLocation'),
        aboutPhoto: fd.get('aboutPhoto') || '',
        aboutTitle: fd.get('aboutTitle'),
        aboutText: fd.get('aboutText'),
        aboutSpecialties: specialties,
        contactIntroText: fd.get('contactIntroText') || '',
        labels: labelsPayload,
        heroEnabled: form.querySelector('[name="heroEnabled"]').checked,
        heroMarkup: fd.get('heroMarkup'),
        heroAlignment: fd.get('heroAlignment'),
        theme: {
          bgColor: fd.get('bgColor'),
          cardBgColor: fd.get('cardBgColor'),
          textColor: fd.get('textColor'),
          accentColor: fd.get('accentColor'),
          heroHighlightColor: fd.get('heroHighlightColor'),
          borderColor: fd.get('borderColor'),
          mutedColor: fd.get('mutedColor'),
          borderWidth: Number(fd.get('borderWidth'))
        },
        whatsapp: {
          enabled: form.querySelector('[name="waEnabled"]').checked,
          number: String(fd.get('waNumber') || '').replace(/\D+/g, ''),
          buttonText: fd.get('waButtonText') || 'WHATSAPP',
          message: fd.get('waMessage') || '',
          showFloating: form.querySelector('[name="waShowFloating"]').checked,
          showInNav: form.querySelector('[name="waShowInNav"]').checked,
          showInFooter: true,
          floatingStyle: fd.get('waFloatingStyle') || 'brutalist'
        },
        audio: {
          maxTracksPerAlbum: Math.max(1, Math.min(30, Number(fd.get('audioMaxTracks')) || 3)),
          defaultVolume: Math.max(0.05, Math.min(1, (Number(fd.get('audioDefaultVolume')) || 25) / 100)),
          autoplay: form.querySelector('[name="audioAutoplay"]').checked
        }
      };

      const res = await apiFetch('/api/settings', { method: 'PUT', body: payload });
      state.settings = res.settings;
      showToast('Personalização completa salva! Abra o site para ver.');
    }

    form.addEventListener('submit', saveAllSettings);
    document.getElementById('btn-save-all-top').addEventListener('click', saveAllSettings);
  }

  // 3. SUPABASE CLOUD INTEGRATION EDITOR & STEP-BY-STEP GUIDE
  function renderSupabaseEditor() {
    const sb = state.supabaseConfig || {};
    editorPanel.innerHTML = `
      <div class="panel-header">
        <h2>⚡ INTEGRAÇÃO SUPABASE (BANCO DE DADOS + STORAGE DE FOTOS 4K)</h2>
        <span class="mono-title" style="color:${sb.enabled ? '#16a34a' : '#767676'}">
          ${sb.enabled ? '● CONECTADO AO SUPABASE' : '● USANDO DISCO LOCAL'}
        </span>
      </div>

      <div class="editor-body">
        <div class="settings-section-card">
          <div class="settings-section-header">
            <h3>▪ PASSO 1: EXECUTAR O SCRIPT SQL NO SEU PAINEL SUPABASE</h3>
            <button type="button" class="btn btn-sm" id="btn-copy-sql">📋 COPIAR SCRIPT SQL</button>
          </div>
          <p style="margin:0;line-height:1.5;color:#333">
            1. Crie uma conta/projeto grátis em <a href="https://supabase.com" target="_blank" style="text-decoration:underline;font-weight:600">supabase.com</a>.<br>
            2. No menu lateral esquerdo do Supabase, clique em <strong>SQL Editor</strong> &rarr; <strong>New Query</strong>.<br>
            3. Copie o código SQL abaixo, cole lá e clique em <strong>RUN</strong>. Ele criará automaticamente a tabela <code>portfolio_store</code> e o bucket público de fotos <code>portfolio</code>!
          </p>
          <textarea id="sql-script-box" readonly rows="8" style="font-family:'Geist Mono',monospace;font-size:11px;background:#f8f8f8;border:1.5px solid #000;padding:12px">${esc(sb.sqlScript || '-- Veja o arquivo supabase_setup.sql na raiz do projeto')}</textarea>
        </div>

        <div class="settings-section-card">
          <div class="settings-section-header">
            <h3>▪ PASSO 2: CONECTAR URL E CHAVE DO PROJETO SUPABASE</h3>
          </div>
          <p style="margin:0;line-height:1.5;color:#333">
            No painel do Supabase, vá em <strong>Project Settings (ícone de engrenagem)</strong> &rarr; <strong>API</strong> e copie a <strong>Project URL</strong> e a chave <strong>service_role (ou anon public)</strong>:
          </p>
          <form id="supabase-config-form" style="display:flex;flex-direction:column;gap:16px">
            <div class="switch-box">
              <div class="switch-label">
                <strong>ATIVAR ARMAZENAMENTO E BANCO NO SUPABASE</strong>
                <span>Quando ativado, todos os álbuns e fotos novos sobem direto para a nuvem do Supabase.</span>
              </div>
              <input type="checkbox" class="toggle-input" name="enabled" ${sb.enabled ? 'checked' : ''}>
            </div>

            <div class="form-grid">
              <div class="field">
                <label>SUPABASE PROJECT URL</label>
                <input type="text" name="url" value="${esc(sb.url || '')}" placeholder="https://seu-projeto.supabase.co">
              </div>
              <div class="field">
                <label>NOME DO BUCKET DE FOTOS</label>
                <input type="text" name="bucket" value="${esc(sb.bucket || 'portfolio')}" placeholder="portfolio">
              </div>
            </div>

            <div class="field">
              <label>SUPABASE API KEY (ANON PUBLIC OU SERVICE_ROLE SECRET) ${sb.hasKey ? `— ATUAL: ${esc(sb.keyMasked)}` : ''}</label>
              <input type="password" name="key" value="" placeholder="${sb.hasKey ? 'Deixe em branco para manter a chave salva ou cole uma nova chave' : 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...'}">
            </div>

            <div style="display:flex;justify-content:flex-end">
              <button type="submit" class="btn btn-primary">CONECTAR & SINCRONIZAR PORTFÓLIO COM SUPABASE &rarr;</button>
            </div>
          </form>
        </div>
      </div>
    `;

    document.getElementById('btn-copy-sql').addEventListener('click', () => {
      const box = document.getElementById('sql-script-box');
      navigator.clipboard.writeText(box.value);
      showToast('Script SQL copiado para a área de transferência!');
    });

    const form = document.getElementById('supabase-config-form');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(form);
      try {
        await apiFetch('/api/supabase/config', {
          method: 'POST',
          body: {
            url: fd.get('url'),
            key: fd.get('key'),
            bucket: fd.get('bucket') || 'portfolio',
            enabled: form.querySelector('[name="enabled"]').checked
          }
        });
        state.supabaseConfig = await apiFetch('/api/supabase/config');
        renderSupabaseEditor();
        showToast('Supabase conectado e dados sincronizados com sucesso!');
      } catch (err) {
        showToast(`Erro ao conectar Supabase: ${err.message}`);
      }
    });
  }

  // Topbar & Mobile Bottom Bar Tab Buttons
  tabAlbumsBtn.addEventListener('click', () => {
    state.mode = 'album';
    setMobileView('editor');
    renderSidebar();
    renderEditor();
  });

  tabCustomizeBtn.addEventListener('click', () => {
    state.mode = 'customize';
    setMobileView('editor');
    renderSidebar();
    renderEditor();
  });

  tabSupabaseBtn.addEventListener('click', () => {
    state.mode = 'supabase';
    setMobileView('editor');
    renderSidebar();
    renderEditor();
  });

  if (mobAdminAlbums) {
    mobAdminAlbums.addEventListener('click', () => {
      state.mode = 'album';
      setMobileView('list');
      renderSidebar();
      renderEditor();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  if (mobAdminUpload) {
    mobAdminUpload.addEventListener('click', () => {
      state.mode = 'album';
      setMobileView('editor');
      renderSidebar();
      renderEditor();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  if (mobAdminCustomize) {
    mobAdminCustomize.addEventListener('click', () => {
      state.mode = 'customize';
      setMobileView('editor');
      renderSidebar();
      renderEditor();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  if (mobAdminSupabase) {
    mobAdminSupabase.addEventListener('click', () => {
      state.mode = 'supabase';
      setMobileView('editor');
      renderSidebar();
      renderEditor();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  document.getElementById('btn-new-album').addEventListener('click', async () => {
    const title = prompt('Digite o nome do novo álbum (ex: Bring Me The Horizon | Live 2026):');
    if (!title || !title.trim()) return;
    const category = prompt('Categoria do álbum (ex: Photography, Design, Concert):', 'Photography') || 'Photography';

    const res = await apiFetch('/api/albums', {
      method: 'POST',
      body: {
        title: title.trim(),
        category: category.trim(),
        date: new Date().toISOString().split('T')[0],
        photos: []
      }
    });
    state.albums.unshift(res.album);
    state.mode = 'album';
    state.selectedAlbumId = res.album.id;
    setMobileView('editor');
    renderSidebar();
    renderEditor();
    showToast(`Álbum "${res.album.title}" criado! Agora arraste as fotos Ultra-HD.`);
  });

  function showWorkspaceUI() {
    loginScreen.style.display = 'none';
    workspace.classList.add('active');
    if (adminBottomNav) adminBottomNav.classList.add('visible');
    if (window.innerWidth <= 900) {
      setMobileView('list');
    } else {
      setMobileView('editor');
    }
  }

  // Login Handler (Works both on Local Node Server and Static Cloudflare Pages)
  document.getElementById('login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const pwd = document.getElementById('login-password').value;
    const errEl = document.getElementById('login-error');
    errEl.style.display = 'none';
    try {
      let loggedIn = false;
      try {
        const apiRes = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ password: pwd })
        });
        const ct = apiRes.headers.get('content-type') || '';
        if (ct.includes('application/json')) {
          const res = await apiRes.json();
          if (!res.ok) throw new Error(res.error || 'Senha inválida');
          hasNodeBackend = true;
          token = res.token;
          loggedIn = true;
        }
      } catch (innerErr) {
        if (innerErr.message === 'Senha inválida' || innerErr.message === 'Senha incorreta') {
          throw innerErr;
        }
      }

      if (!loggedIn) {
        // Static hosting mode (Cloudflare Pages)
        if (pwd !== '652213') throw new Error('Senha incorreta');
        hasNodeBackend = false;
        token = 'static_admin_session';
      }

      localStorage.setItem(TOKEN_KEY, token);
      showWorkspaceUI();
      await loadPortfolio();
    } catch (err) {
      errEl.textContent = `▪ ${err.message}`;
      errEl.style.display = 'block';
    }
  });

  async function initAdmin() {
    if (!token) return;
    try {
      const apiRes = await fetch('/api/auth/verify', {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const ct = apiRes.headers.get('content-type') || '';
      if (apiRes.ok && ct.includes('application/json')) {
        const res = await apiRes.json();
        if (res.ok) {
          hasNodeBackend = true;
          showWorkspaceUI();
          await loadPortfolio();
          return;
        }
      }
    } catch (e) {}

    if (token === 'static_admin_session' || token.length > 10) {
      hasNodeBackend = false;
      showWorkspaceUI();
      await loadPortfolio();
    } else {
      logout();
    }
  }

  initAdmin();
})();
