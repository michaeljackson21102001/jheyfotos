(function () {
  let state = {
    settings: {},
    albums: [],
    activeCategory: 'ALL',
    albumGridCols: 2,
    lightbox: {
      open: false,
      photos: [],
      index: 0,
      zoomed: false
    }
  };

  const appRoot = document.getElementById('app-root');
  const mobileMenuBtn = document.getElementById('mobile-menu-btn');
  const mobileDrawer = document.getElementById('mobile-drawer');

  function esc(str) {
    return String(str ?? '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[c]));
  }

  const DEFAULT_LABELS = {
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

  function getLabels() {
    const custom = (state.settings && state.settings.labels) || {};
    const merged = { ...DEFAULT_LABELS };
    Object.keys(DEFAULT_LABELS).forEach((k) => {
      if (custom[k] && String(custom[k]).trim()) {
        merged[k] = String(custom[k]).trim();
      }
    });
    return merged;
  }

  function formatDate(dateStr) {
    if (!dateStr) return '';
    try {
      const d = new Date(dateStr + 'T12:00:00');
      return d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' });
    } catch {
      return dateStr;
    }
  }

  // Build WhatsApp URL with pre-defined message
  function buildWhatsAppUrl(wa) {
    if (!wa || !wa.number) return '#';
    const cleanNum = String(wa.number).replace(/\D+/g, '');
    const msg = encodeURIComponent(wa.message || '');
    return `https://wa.me/${cleanNum}${msg ? `?text=${msg}` : ''}`;
  }

  // Apply customizable theme colors & borders from settings.theme
  function applyTheme(theme = {}) {
    const root = document.documentElement;
    if (theme.bgColor) root.style.setProperty('--bg', theme.bgColor);
    if (theme.cardBgColor) root.style.setProperty('--card-bg', theme.cardBgColor);
    if (theme.textColor) root.style.setProperty('--fg', theme.textColor);
    if (theme.mutedColor) root.style.setProperty('--gray-text', theme.mutedColor);
    if (theme.accentColor) root.style.setProperty('--accent', theme.accentColor);
    if (theme.heroHighlightColor) root.style.setProperty('--hero-highlight', theme.heroHighlightColor);
    if (theme.borderColor) root.style.setProperty('--border-black', theme.borderColor);
    if (theme.borderWidth !== undefined) root.style.setProperty('--border-w', `${Number(theme.borderWidth)}px`);
  }

  // Parse Hero Markup string: {TEXT} -> Utara Variable font, *TEXT* -> Light Italic, plain -> Inter Display Bold
  function parseHeroMarkupToHtml(markup) {
    const tokenRegex = /(\{[^{}]+\}|\*[^*]+\*)/g;
    const parts = String(markup).split(tokenRegex);
    return parts.filter(Boolean).map((part) => {
      if (part.startsWith('{') && part.endsWith('}')) {
        const inner = part.slice(1, -1);
        return `<span class="font-utara"><strong>${esc(inner)}</strong></span>`;
      }
      if (part.startsWith('*') && part.endsWith('*')) {
        const inner = part.slice(1, -1);
        return `<span class="font-italic"><strong>${esc(inner)}</strong></span>`;
      }
      return `<strong>${esc(part)}</strong>`;
    }).join('');
  }

  // Build mixed-typography Hero statement
  function renderHeroStatement(settings) {
    if (settings.heroMarkup && String(settings.heroMarkup).trim()) {
      return parseHeroMarkupToHtml(settings.heroMarkup);
    }
    if (Array.isArray(settings.heroSegments) && settings.heroSegments.length > 0) {
      return settings.heroSegments.map((seg) => {
        if (seg.font === 'utara') {
          return `<span class="font-utara"><strong>${esc(seg.text)}</strong></span>`;
        }
        if (seg.font === 'italic') {
          return `<span class="font-italic"><strong>${esc(seg.text)}</strong></span>`;
        }
        return `<strong>${esc(seg.text)}</strong>`;
      }).join('');
    }
    return `<strong>${esc(settings.heroCustomText || 'SOU JENNIFER SARMENTO, FOTÓGRAFA E ARTISTA VISUAL.')}</strong>`;
  }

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
        if (!out.heroMarkup) {
          out.heroMarkup = '{SOU} {JENNIFER SARMENTO}, FOTÓGRAFA E ARTISTA VISUAL ATRAÍDA PELA {MÚSICA}, {MOVIMENTO} E PELA {ENERGIA} DOS MOMENTOS AO VIVO. EU *AMO* EXPLORAR A ATMOSFERA, A {EMOÇÃO} E A INTENSIDADE {AUTÊNTICA} DE CADA {REGISTRO}.';
        }
      }
    }
    return out;
  }

  // Update Header, Footer, Theme, Custom Button Labels & WhatsApp buttons
  function syncShell() {
    const s = state.settings || {};
    const lbl = getLabels();
    const count = state.albums.length;

    applyTheme(s.theme || {});

    if (s.pageTitle) document.title = s.pageTitle;
    const setTxt = (id, text) => {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    };

    const artistEl = document.getElementById('nav-artist-name');
    const jobEl = document.getElementById('nav-job-title');
    const monoEl = document.getElementById('nav-monogram');
    const navCount = document.getElementById('nav-works-count');
    const drawerCount = document.getElementById('drawer-works-count');
    const mobileCount = document.getElementById('mobile-works-count');
    const footerEmail = document.getElementById('footer-email');
    const footerInsta = document.getElementById('footer-insta');

    if (artistEl && s.artistName) artistEl.textContent = s.artistName;
    if (jobEl && s.jobTitle) jobEl.textContent = s.jobTitle;
    if (monoEl) monoEl.textContent = s.artistMonogram || (s.artistName ? s.artistName[0] : 'J');
    if (navCount) navCount.textContent = `[${count}]`;
    if (drawerCount) drawerCount.textContent = `[${count}]`;
    if (mobileCount) mobileCount.textContent = `${lbl.navWorks} [${count}]`;

    // Sync all customizable navigation, drawer, footer, bottom bar, player & lightbox button labels
    setTxt('lbl-nav-menu', lbl.navMenu);
    setTxt('lbl-nav-works', lbl.navWorks);
    setTxt('lbl-nav-about', lbl.navAbout);
    setTxt('lbl-nav-contact', lbl.navContact);
    setTxt('lbl-drawer-home', lbl.navHome);
    setTxt('lbl-drawer-works', lbl.navWorks);
    setTxt('lbl-drawer-about', lbl.navAbout);
    setTxt('lbl-drawer-contact', lbl.navContact);
    setTxt('lbl-footer-contact', lbl.footerContact);
    setTxt('lbl-footer-albums', lbl.footerAlbums);
    setTxt('lbl-footer-about', lbl.footerAbout);
    setTxt('back-to-top-btn', lbl.backToTop);
    setTxt('mob-tab-home-label', lbl.navHome);
    setTxt('mob-tab-works-label', `${lbl.navWorks} [${count}]`);
    setTxt('mob-tab-about-label', lbl.navAbout);
    setTxt('mob-tab-contact-label', lbl.navContact);
    setTxt('mob-tab-wa-text', lbl.navWhatsAppMob);
    setTxt('ap-stop-btn', lbl.audioStop);
    setTxt('lb-download-btn', lbl.lightboxDownload);
    setTxt('lb-close-btn', lbl.lightboxClose);

    if (footerEmail && s.email) {
      footerEmail.href = `mailto:${s.email}`;
      footerEmail.textContent = `E-MAIL: ${s.email.toUpperCase()}`;
    }
    if (footerInsta && s.instagram) {
      footerInsta.href = s.instagramUrl || 'https://www.instagram.com/';
      footerInsta.textContent = `INSTA: ${s.instagram}`;
    }

    // WhatsApp integration
    const wa = s.whatsapp || {};
    const waUrl = buildWhatsAppUrl(wa);
    const waEnabled = wa.enabled !== false && Boolean(wa.number);

    const fab = document.getElementById('whatsapp-fab');
    const fabText = document.getElementById('whatsapp-fab-text');
    const navWaItem = document.getElementById('nav-wa-item');
    const navWaLink = document.getElementById('nav-wa-link');
    const drawerWaItem = document.getElementById('drawer-wa-item');
    const drawerWaLink = document.getElementById('drawer-wa-link');
    const footerWaLi = document.getElementById('footer-wa-li');
    const footerWaLink = document.getElementById('footer-wa-link');
    const mobTabWa = document.getElementById('mob-tab-wa');
    const metaTheme = document.getElementById('meta-theme-color');

    if (metaTheme && s.theme && s.theme.bgColor) {
      metaTheme.setAttribute('content', s.theme.bgColor);
    }
    if (mobTabWa) {
      mobTabWa.style.display = waEnabled ? 'flex' : 'none';
      mobTabWa.href = waUrl;
    }

    if (fab) {
      fab.href = waUrl;
      fab.classList.toggle('visible', waEnabled && wa.showFloating !== false);
      fab.classList.toggle('green-style', wa.floatingStyle === 'green');
      if (fabText) fabText.textContent = wa.buttonText || 'WHATSAPP';
    }
    if (navWaItem && navWaLink) {
      navWaItem.style.display = (waEnabled && wa.showInNav) ? 'flex' : 'none';
      navWaLink.href = waUrl;
      navWaLink.textContent = wa.buttonText || 'WHATSAPP';
    }
    if (drawerWaItem && drawerWaLink) {
      drawerWaItem.style.display = (waEnabled && wa.showInNav) ? 'flex' : 'none';
      drawerWaLink.href = waUrl;
      drawerWaLink.textContent = `${wa.buttonText || 'WHATSAPP'} ↗`;
    }
    if (footerWaLi && footerWaLink) {
      footerWaLi.style.display = (waEnabled && wa.showInFooter !== false) ? 'block' : 'none';
      footerWaLink.href = waUrl;
      footerWaLink.textContent = `WHATSAPP: +${String(wa.number).replace(/\D+/g, '')}`;
    }
  }

  // Render an Album Card
  function renderAlbumCard(album) {
    const cover = album.cover || (album.photos && album.photos[0]) || {};
    const src = cover.src || '/pics/Kz9Ry184fG6GW6duwy8mFd1p6Vg.jpg';
    const srcset = cover.srcset || `${src} ${cover.width || 3000}w`;
    const width = cover.width || 3000;
    const height = cover.height || 4000;
    const pos = cover.position || 'center';
    const photoCount = Array.isArray(album.photos) ? album.photos.length : 1;
    const hasAudio = Array.isArray(album.tracks) && album.tracks.length > 0;
    const catText = (album.category || 'Fotografia') === 'Photography' ? 'Fotografia' : (album.category || 'Fotografia');

    return `
      <article class="work-card" data-album-slug="${esc(album.slug)}" role="link" tabindex="0">
        <a class="work-card-media" href="/works/${esc(album.slug)}" data-route="/works/${esc(album.slug)}">
          <figure class="work-card-figure">
            <img
              decoding="async"
              width="${width}"
              height="${height}"
              sizes="(min-width: 1200px) max(min(100vw, 2048px) / 3, 240px), (min-width: 810px) and (max-width: 1199.98px) max(min(100vw, 2048px) / 2, 240px), (max-width: 809.98px) max(min(100vw, 2048px), 240px)"
              srcset="${esc(srcset)}"
              src="${esc(src)}"
              alt="${esc(album.title)}"
              style="object-position: ${esc(pos)}"
            >
            <span class="album-photo-count-badge">${hasAudio ? '♫ · ' : ''}[${photoCount} ${photoCount === 1 ? 'FOTO' : 'FOTOS'}]</span>
          </figure>
        </a>
        <div class="work-card-body">
          <div class="work-card-text">
            <p class="work-card-category">${esc(catText)}</p>
            <h3 class="work-card-title">
              <a href="/works/${esc(album.slug)}" data-route="/works/${esc(album.slug)}">${esc(album.title)}</a>
            </h3>
          </div>
        </div>
      </article>
    `;
  }

  function normalizeCategoryDisplay(rawCat) {
    const c = (rawCat || 'Fotografia').trim();
    if (c.toUpperCase() === 'PHOTOGRAPHY') return 'FOTOGRAFIA';
    return c.toUpperCase();
  }

  // Render Home Page (Hero + Grid of Albums)
  function renderHome(showFilter = false) {
    const s = state.settings || {};
    const lbl = getLabels();
    const heroEnabled = s.heroEnabled !== false;
    const heroAlign = s.heroAlignment || 'justify';

    const categories = ['ALL', ...new Set(state.albums.map((a) => normalizeCategoryDisplay(a.category)))];
    const filteredAlbums = state.activeCategory === 'ALL'
      ? state.albums
      : state.albums.filter((a) => normalizeCategoryDisplay(a.category) === state.activeCategory);

    const filterHtml = (showFilter || categories.length > 2) ? `
      <div class="filter-bar">
        <div class="filter-tabs">
          ${categories.map((cat) => {
            const count = cat === 'ALL'
              ? state.albums.length
              : state.albums.filter((a) => normalizeCategoryDisplay(a.category) === cat).length;
            const catLabel = cat === 'ALL' ? lbl.filterAll : cat;
            return `<button type="button" class="filter-btn ${state.activeCategory === cat ? 'active' : ''}" data-filter-cat="${esc(cat)}">${esc(catLabel)} [${count}]</button>`;
          }).join('')}
        </div>
        <span class="mono-label">PORTFÓLIO ULTRA-HD</span>
      </div>
    ` : '';

    const heroHtml = heroEnabled ? `
      <div class="hero-section">
        <h1 class="hero-title" dir="auto" style="text-align:${esc(heroAlign)}">${renderHeroStatement(s)}</h1>
      </div>
    ` : `<div class="hero-spacer-when-off"></div>`;

    appRoot.innerHTML = `
      ${heroHtml}
      ${filterHtml}
      <section class="works-section">
        <div class="cards-grid">
          ${filteredAlbums.map(renderAlbumCard).join('')}
        </div>
      </section>
    `;

    appRoot.querySelectorAll('[data-filter-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.activeCategory = btn.getAttribute('data-filter-cat');
        renderRoute();
      });
    });

    appRoot.querySelectorAll('.work-card').forEach((card) => {
      card.addEventListener('click', (e) => {
        if (e.target.closest('a')) return;
        const slug = card.getAttribute('data-album-slug');
        navigateTo(`/works/${slug}`);
      });
    });
  }

  // Render Exclusive Album Detail Page
  function renderAlbumDetail(slug) {
    const lbl = getLabels();
    const albumIdx = state.albums.findIndex((a) => a.slug === slug || a.id === slug);
    const album = state.albums[albumIdx];

    if (!album) {
      stopAndHideAudioPlayer();
      appRoot.innerHTML = `
        <div class="editorial-page">
          <p class="mono-label">404 / NÃO ENCONTRADO</p>
          <h1 class="album-title-large">ÁLBUM NÃO ENCONTRADO</h1>
          <a href="/" data-route="/" class="back-link">${esc(lbl.albumBack)}</a>
        </div>
      `;
      return;
    }

    // Start or keep playing this album's MP3 soundtrack
    loadAlbumSoundtrack(album);

    const photos = Array.isArray(album.photos) && album.photos.length > 0
      ? album.photos
      : (album.cover ? [{ id: 'cover', ...album.cover, caption: album.title }] : []);

    const prevAlbum = state.albums[(albumIdx - 1 + state.albums.length) % state.albums.length];
    const nextAlbum = state.albums[(albumIdx + 1) % state.albums.length];
    const catText = (album.category || 'Fotografia') === 'Photography' ? 'Fotografia' : (album.category || 'Fotografia');

    const words = (album.title || '').split(' ');
    const titleHtml = words.map((w, i) => i === 0 ? `<span class="utara-accent">${esc(w)}</span>` : esc(w)).join(' ');

    appRoot.innerHTML = `
      <div class="album-view">
        <div class="album-header">
          <div class="album-back-bar">
            <a href="/" data-route="/" class="back-link">${esc(lbl.albumBack)}</a>
            <div class="album-layout-switcher">
              <span>GRADE:</span>
              <button type="button" class="layout-btn ${state.albumGridCols === 1 ? 'active' : ''}" data-cols="1">${esc(lbl.gridCol1)}</button>
              <button type="button" class="layout-btn ${state.albumGridCols === 2 ? 'active' : ''}" data-cols="2">${esc(lbl.gridCol2)}</button>
              <button type="button" class="layout-btn ${state.albumGridCols === 3 ? 'active' : ''}" data-cols="3">${esc(lbl.gridCol3)}</button>
            </div>
          </div>

          <div class="album-meta-row">
            <span>▪ ${esc(catText)}</span>
            ${album.date ? `<span>▪ ${esc(formatDate(album.date))}</span>` : ''}
            ${album.location ? `<span>▪ ${esc(album.location)}</span>` : ''}
            <span>▪ [${photos.length} ${photos.length === 1 ? 'FOTO EM ALTA RESOLUÇÃO' : 'FOTOS EM ALTA RESOLUÇÃO'}]</span>
          </div>

          <h1 class="album-title-large">${titleHtml}</h1>
          ${album.description ? `<p class="album-description">${esc(album.description)}</p>` : ''}
        </div>

        <div class="album-photos-grid cols-${state.albumGridCols}" id="album-photos-container">
          ${photos.map((photo, index) => {
            const w = Number(photo.width) || 3000;
            const h = Number(photo.height) || 4000;
            const isLandscape = w > h * 1.15;
            const numLabel = String(index + 1).padStart(2, '0');
            return `
              <figure class="album-photo-item ${isLandscape ? 'landscape' : ''}" data-photo-index="${index}">
                <div class="album-photo-wrapper">
                  <img
                    decoding="async"
                    loading="${index < 4 ? 'eager' : 'lazy'}"
                    width="${w}"
                    height="${h}"
                    sizes="${state.albumGridCols === 1 ? 'min(100vw, 1200px)' : '(min-width: 810px) min(50vw, 600px), 100vw'}"
                    srcset="${esc(photo.srcset || `${photo.src} ${w}w`)}"
                    src="${esc(photo.src)}"
                    alt="${esc(photo.caption || `${album.title} - ${numLabel}`)}"
                  >
                </div>
                <figcaption class="album-photo-caption-bar">
                  <span>[${numLabel}] ${esc(photo.caption || album.title)}</span>
                  <span>${w} × ${h} PX · CLIQUE PARA AMPLIAR HD</span>
                </figcaption>
              </figure>
            `;
          }).join('')}
        </div>

        ${state.albums.length > 1 ? `
          <div class="album-nav-footer">
            <a href="/works/${esc(prevAlbum.slug)}" data-route="/works/${esc(prevAlbum.slug)}" class="album-nav-box">
              <span class="album-nav-label">${esc(lbl.albumPrev)}</span>
              <span class="album-nav-name">${esc(prevAlbum.title)}</span>
            </a>
            <a href="/works/${esc(nextAlbum.slug)}" data-route="/works/${esc(nextAlbum.slug)}" class="album-nav-box" style="text-align:right;align-items:flex-end">
              <span class="album-nav-label">${esc(lbl.albumNext)}</span>
              <span class="album-nav-name">${esc(nextAlbum.title)}</span>
            </a>
          </div>
        ` : ''}
      </div>
    `;

    // Bind Grid Column Switcher (keeps music playing without restarting!)
    appRoot.querySelectorAll('[data-cols]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.albumGridCols = Number(btn.getAttribute('data-cols')) || 2;
        renderAlbumDetail(slug);
      });
    });

    appRoot.querySelectorAll('[data-photo-index]').forEach((el) => {
      el.addEventListener('click', () => {
        const idx = Number(el.getAttribute('data-photo-index')) || 0;
        openLightbox(photos, idx, album.title);
      });
    });
  }

  // Render About Page (Supports dedicated configurable About photo)
  function renderAbout() {
    const s = state.settings || {};
    const specs = Array.isArray(s.aboutSpecialties)
      ? s.aboutSpecialties
      : ['Fotografia de Shows & Eventos', 'Documentação de Turnês', 'Editorial & Retratos', 'Design Visual & Direção de Arte'];

    const coverAlbum = state.albums[0];
    const fallbackSrc = (coverAlbum && coverAlbum.cover && coverAlbum.cover.src) || '/pics/Kz9Ry184fG6GW6duwy8mFd1p6Vg.jpg';
    const portraitSrc = (s.aboutPhoto && String(s.aboutPhoto).trim()) ? s.aboutPhoto : fallbackSrc;

    appRoot.innerHTML = `
      <div class="editorial-page">
        <h1 class="hero-title" style="text-align:left">
          <span class="font-utara"><strong>SOBRE</strong></span>
          <strong> ${esc(s.artistName || 'JENNIFER SARMENTO')}</strong>
        </h1>

        <div class="editorial-grid">
          <div class="editorial-col" style="padding:0;justify-content:space-between">
            <img src="${esc(portraitSrc)}" alt="${esc(s.artistName)}" style="width:100%;height:100%;max-height:540px;object-fit:cover;display:block">
          </div>
          <div class="editorial-col">
            <span class="mono-label">▪ BIOGRAFIA & VISÃO</span>
            <h2 style="font-family:'Inter Display',sans-serif;font-size:28px;line-height:1.2em;text-transform:uppercase">
              ${esc(s.aboutTitle || 'CAPTURANDO A ATMOSFERA AUTÊNTICA DE MOMENTOS AO VIVO & CULTURA VISUAL.')}
            </h2>
            <div class="editorial-body">${esc(s.aboutText || '')}</div>

            <div style="margin-top:16px">
              <span class="mono-label" style="display:block;margin-bottom:12px">▪ ESPECIALIDADES & DISCIPLINAS</span>
              <ul class="specialties-list">
                ${specs.map((item, idx) => `
                  <li>
                    <span>${esc(item)}</span>
                    <span style="color:var(--gray-text)">[0${idx + 1}]</span>
                  </li>
                `).join('')}
              </ul>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  // Render Contact Page (Customizable Direct Channels intro text + all buttons customizable)
  function renderContact() {
    const s = state.settings || {};
    const lbl = getLabels();
    const wa = s.whatsapp || {};
    const waUrl = buildWhatsAppUrl(wa);
    const waEnabled = wa.enabled !== false && Boolean(wa.number);
    const contactIntro = (s.contactIntroText && String(s.contactIntroText).trim())
      ? s.contactIntroText
      : 'Disponível para ensaios fotográficos, cobertura de shows e eventos, retratos artísticos e projetos de direção visual.';

    appRoot.innerHTML = `
      <div class="editorial-page">
        <h1 class="hero-title" style="text-align:left">
          <span class="font-utara"><strong>ENTRE EM</strong></span>
          <strong> CONTATO</strong>
        </h1>

        <div class="editorial-grid">
          <div class="editorial-col">
            <span class="mono-label">▪ CANAIS DIRETOS</span>
            <p class="editorial-body">${esc(contactIntro)}</p>
            <ul class="specialties-list" style="margin-top:12px">
              <li>
                <span>E-MAIL</span>
                <a href="mailto:${esc(s.email || 'contato@jennifersarmento.com')}" style="text-decoration:underline">${esc(s.email || 'contato@jennifersarmento.com')}</a>
              </li>
              <li>
                <span>INSTAGRAM</span>
                <a href="${esc(s.instagramUrl || '#')}" target="_blank" rel="noopener" style="text-decoration:underline">${esc(s.instagram || '@jennifersarmento')}</a>
              </li>
              ${waEnabled ? `
              <li>
                <span>WHATSAPP DIRETO</span>
                <a href="${esc(waUrl)}" target="_blank" rel="noopener" style="text-decoration:underline">${esc(lbl.contactWhatsAppDirect)}</a>
              </li>
              ` : ''}
              <li>
                <span>LOCALIZAÇÃO</span>
                <span>${esc(s.aboutLocation || 'BRASIL / MUNDIAL')}</span>
              </li>
            </ul>
            ${waEnabled ? `
              <a href="${esc(waUrl)}" target="_blank" rel="noopener" style="margin-top:12px;background:var(--accent);color:var(--bg);padding:16px;text-align:center;font-family:'Geist Mono',monospace;font-size:13px;text-transform:uppercase;display:block;border:var(--border-w) solid var(--border-black)">
                ${esc(lbl.contactWhatsApp)}
              </a>
            ` : ''}
          </div>

          <div class="editorial-col">
            <span class="mono-label">▪ ENVIE UMA MENSAGEM</span>
            <form id="contact-form" style="display:flex;flex-direction:column;gap:16px">
              <input type="text" required placeholder="SEU NOME" style="width:100%;border:1.5px solid var(--border-black);background:var(--bg);color:var(--fg);padding:14px;font-family:'Geist Mono',monospace;font-size:13px;outline:none">
              <input type="email" required placeholder="SEU E-MAIL" style="width:100%;border:1.5px solid var(--border-black);background:var(--bg);color:var(--fg);padding:14px;font-family:'Geist Mono',monospace;font-size:13px;outline:none">
              <textarea rows="5" required placeholder="DETALHES DO PROJETO / DATAS / MENSAGEM" style="width:100%;border:1.5px solid var(--border-black);background:var(--bg);color:var(--fg);padding:14px;font-family:'Geist Mono',monospace;font-size:13px;outline:none;resize:vertical"></textarea>
              <button type="submit" style="background:var(--accent);color:var(--bg);border:none;padding:16px;font-family:'Geist Mono',monospace;font-size:13px;text-transform:uppercase;cursor:pointer">${esc(lbl.contactSend)}</button>
              <p id="contact-feedback" class="mono-label" style="color:var(--fg);display:none"></p>
            </form>
          </div>
        </div>
      </div>
    `;

    const form = document.getElementById('contact-form');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        trackEvent('contact_form', { path: '/contact', label: 'Enviou formulário de contato' }, true);
        const fb = document.getElementById('contact-feedback');
        fb.style.display = 'block';
        fb.textContent = `▪ OBRIGADO! MENSAGEM PRONTA PARA ${(s.email || 'CONTATO@JENNIFERSARMENTO.COM').toUpperCase()}.`;
        form.reset();
      });
    }
  }

  // =========================================================
  // LIGHTBOX LOGIC (100% Original Quality & 1:1 Zoom)
  // =========================================================
  const lbOverlay = document.getElementById('lightbox');
  const lbImg = document.getElementById('lb-img');
  const lbStage = document.getElementById('lb-stage');
  const lbCounter = document.getElementById('lb-counter');
  const lbCaption = document.getElementById('lb-caption');
  const lbResolution = document.getElementById('lb-resolution');
  const lbZoomBtn = document.getElementById('lb-zoom-btn');
  const lbDownloadBtn = document.getElementById('lb-download-btn');
  const lbCloseBtn = document.getElementById('lb-close-btn');
  const lbPrevBtn = document.getElementById('lb-prev-btn');
  const lbNextBtn = document.getElementById('lb-next-btn');

  function openLightbox(photos, index, albumTitle) {
    state.lightbox.open = true;
    state.lightbox.photos = photos;
    state.lightbox.index = index;
    state.lightbox.albumTitle = albumTitle || '';
    state.lightbox.zoomed = false;
    lbOverlay.classList.add('open');
    document.body.style.overflow = 'hidden';
    updateLightboxSlide();
    trackEvent('photo_lightbox', {
      path: window.location.pathname,
      label: `Ampliou foto HD — ${albumTitle || 'Portfólio'}`
    });
  }

  function closeLightbox() {
    state.lightbox.open = false;
    state.lightbox.zoomed = false;
    lbStage.classList.remove('zoomed');
    lbOverlay.classList.remove('open');
    document.body.style.overflow = '';
  }

  function toggleLightboxZoom() {
    const lbl = getLabels();
    state.lightbox.zoomed = !state.lightbox.zoomed;
    if (state.lightbox.zoomed) {
      lbStage.classList.add('zoomed');
      lbZoomBtn.textContent = lbl.lightboxFit;
    } else {
      lbStage.classList.remove('zoomed');
      lbZoomBtn.textContent = lbl.lightboxZoom;
    }
  }

  function updateLightboxSlide() {
    const lbl = getLabels();
    const { photos, index, albumTitle } = state.lightbox;
    const photo = photos[index];
    if (!photo) return;

    state.lightbox.zoomed = false;
    lbStage.classList.remove('zoomed');
    lbZoomBtn.textContent = lbl.lightboxZoom;

    lbImg.src = photo.src;
    lbImg.alt = photo.caption || albumTitle;
    lbDownloadBtn.href = photo.src;

    const cur = String(index + 1).padStart(2, '0');
    const tot = String(photos.length).padStart(2, '0');
    lbCounter.textContent = `${cur} / ${tot} — ${albumTitle.toUpperCase()}`;
    lbCaption.textContent = photo.caption || albumTitle;
    lbResolution.textContent = `${photo.width || 3000} × ${photo.height || 4000} PX · QUALIDADE MÁXIMA`;
  }

  function nextSlide() {
    const len = state.lightbox.photos.length;
    if (!len) return;
    state.lightbox.index = (state.lightbox.index + 1) % len;
    updateLightboxSlide();
  }

  function prevSlide() {
    const len = state.lightbox.photos.length;
    if (!len) return;
    state.lightbox.index = (state.lightbox.index - 1 + len) % len;
    updateLightboxSlide();
  }

  lbCloseBtn.addEventListener('click', closeLightbox);
  lbZoomBtn.addEventListener('click', toggleLightboxZoom);
  lbImg.addEventListener('click', toggleLightboxZoom);
  lbNextBtn.addEventListener('click', nextSlide);
  lbPrevBtn.addEventListener('click', prevSlide);

  // Touch Swipe Left/Right on Mobile Lightbox (when not zoomed 1:1)
  let touchStartX = 0;
  let touchStartY = 0;
  lbStage.addEventListener('touchstart', (e) => {
    if (state.lightbox.zoomed || e.touches.length !== 1) return;
    touchStartX = e.touches[0].clientX;
    touchStartY = e.touches[0].clientY;
  }, { passive: true });

  lbStage.addEventListener('touchend', (e) => {
    if (state.lightbox.zoomed || !touchStartX) return;
    const dx = e.changedTouches[0].clientX - touchStartX;
    const dy = e.changedTouches[0].clientY - touchStartY;
    touchStartX = 0;
    touchStartY = 0;
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      if (dx < 0) nextSlide();
      else prevSlide();
    }
  }, { passive: true });

  document.addEventListener('keydown', (e) => {
    if (!state.lightbox.open) return;
    if (e.key === 'Escape') closeLightbox();
    if (e.key === 'ArrowRight') nextSlide();
    if (e.key === 'ArrowLeft') prevSlide();
  });

  // =========================================================
  // ALBUM SOUNDTRACK AUDIO PLAYER (Play/Pause, Stop, Volume, Autoplay)
  // =========================================================
  const audioPlayerEl = document.getElementById('album-audio-player');
  const audioTag = document.getElementById('album-audio-el');
  const audioEq = document.getElementById('audio-eq');
  const audioTitleEl = document.getElementById('audio-track-title');
  const audioTimeEl = document.getElementById('audio-track-time');
  const audioProgressWrap = document.getElementById('audio-progress-wrap');
  const audioProgressFill = document.getElementById('audio-progress-fill');
  const apPlayBtn = document.getElementById('ap-play-btn');
  const apStopBtn = document.getElementById('ap-stop-btn');
  const apPrevBtn = document.getElementById('ap-prev-btn');
  const apNextBtn = document.getElementById('ap-next-btn');
  const apMuteBtn = document.getElementById('ap-mute-btn');
  const apVolSlider = document.getElementById('ap-vol-slider');
  const apVolPct = document.getElementById('ap-vol-pct');

  let audioState = {
    albumId: null,
    tracks: [],
    index: 0,
    volume: 0.25,
    lastVolume: 0.25,
    userStopped: false,
    waitingForGesture: false
  };

  function fmtAudioTime(sec) {
    if (!sec || !isFinite(sec)) return '00:00';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  function syncAudioUI() {
    if (!audioPlayerEl || !audioTag) return;
    const lbl = getLabels();
    const isPlaying = !audioTag.paused && !audioTag.ended;
    if (audioEq) audioEq.classList.toggle('playing', isPlaying);
    if (apPlayBtn) {
      apPlayBtn.textContent = isPlaying ? lbl.audioPause : lbl.audioPlay;
      apPlayBtn.classList.toggle('is-playing', isPlaying);
    }
    if (apStopBtn) {
      apStopBtn.textContent = lbl.audioStop;
    }
    const track = audioState.tracks[audioState.index];
    const total = audioState.tracks.length;
    if (audioTitleEl && track) {
      const prefix = total > 1 ? `[${String(audioState.index + 1).padStart(2, '0')}/${String(total).padStart(2, '0')}] ` : '♫ ';
      const hint = audioState.waitingForGesture ? '▶ TOQUE PARA OUVIR · ' : '';
      audioTitleEl.textContent = `${hint}${prefix}${track.title || 'TRILHA SONORA'}`;
    }
    if (apPrevBtn) apPrevBtn.style.display = total > 1 ? 'inline-block' : 'none';
    if (apNextBtn) apNextBtn.style.display = total > 1 ? 'inline-block' : 'none';

    const volPct = Math.round((audioTag.muted ? 0 : audioTag.volume) * 100);
    if (apVolSlider) apVolSlider.value = volPct;
    if (apVolPct) apVolPct.textContent = `${volPct}%`;
    if (apMuteBtn) apMuteBtn.textContent = (audioTag.muted || volPct === 0) ? '🔇' : (volPct < 45 ? '🔉' : '🔊');
  }

  function tryPlayCurrentTrack() {
    if (!audioTag || !audioState.tracks.length) return;
    audioState.userStopped = false;
    const playPromise = audioTag.play();
    if (playPromise && typeof playPromise.then === 'function') {
      playPromise.then(() => {
        audioState.waitingForGesture = false;
        syncAudioUI();
      }).catch(() => {
        // Browser blocked autoplay on direct cold URL load — wait for first touch/click anywhere
        audioState.waitingForGesture = true;
        syncAudioUI();
        const unlock = () => {
          if (audioState.waitingForGesture && !audioState.userStopped && audioState.tracks.length) {
            audioTag.play().then(() => {
              audioState.waitingForGesture = false;
              syncAudioUI();
            }).catch(() => {});
          }
          document.removeEventListener('click', unlock);
          document.removeEventListener('touchstart', unlock);
        };
        document.addEventListener('click', unlock, { once: true });
        document.addEventListener('touchstart', unlock, { once: true, passive: true });
      });
    }
  }

  function loadTrackAtIndex(idx, shouldPlay = true) {
    if (!audioTag || !audioState.tracks.length) return;
    audioState.index = (idx + audioState.tracks.length) % audioState.tracks.length;
    const track = audioState.tracks[audioState.index];
    audioTag.src = track.src;
    audioTag.load();
    if (audioProgressFill) audioProgressFill.style.width = '0%';
    if (audioTimeEl) audioTimeEl.textContent = '00:00 / 00:00';
    syncAudioUI();
    if (shouldPlay) tryPlayCurrentTrack();
  }

  function loadAlbumSoundtrack(album) {
    if (!audioPlayerEl || !audioTag) return;
    const tracks = Array.isArray(album.tracks) ? album.tracks.filter((t) => t && t.src) : [];
    if (!tracks.length) {
      stopAndHideAudioPlayer();
      return;
    }

    // If same album is already loaded (e.g. user changed 1/2/3 col grid), keep playing without interrupting
    if (audioState.albumId === album.id && audioPlayerEl.classList.contains('visible')) {
      return;
    }

    const audioCfg = (state.settings && state.settings.audio) || {};
    const defaultVol = audioCfg.defaultVolume !== undefined ? Math.max(0.05, Math.min(1, Number(audioCfg.defaultVolume))) : 0.25;
    const autoplay = audioCfg.autoplay !== false;

    audioState.albumId = album.id;
    audioState.tracks = tracks;
    audioState.index = 0;
    audioState.volume = defaultVol;
    audioState.lastVolume = defaultVol;
    audioState.userStopped = false;
    audioState.waitingForGesture = false;
    audioState.trackedPlay = false;

    audioTag.volume = defaultVol;
    audioTag.muted = false;

    audioPlayerEl.classList.add('visible');
    document.body.classList.add('has-audio-player');
    loadTrackAtIndex(0, autoplay);
  }

  function stopAndHideAudioPlayer() {
    if (!audioPlayerEl || !audioTag) return;
    audioTag.pause();
    audioTag.currentTime = 0;
    audioTag.removeAttribute('src');
    audioState.albumId = null;
    audioState.tracks = [];
    audioState.waitingForGesture = false;
    audioState.userStopped = true;
    audioPlayerEl.classList.remove('visible');
    document.body.classList.remove('has-audio-player');
    syncAudioUI();
  }

  if (audioTag) {
    audioTag.addEventListener('timeupdate', () => {
      const cur = audioTag.currentTime || 0;
      const dur = audioTag.duration || 0;
      if (audioTimeEl) audioTimeEl.textContent = `${fmtAudioTime(cur)} / ${fmtAudioTime(dur)}`;
      if (audioProgressFill && dur > 0) {
        audioProgressFill.style.width = `${Math.min(100, (cur / dur) * 100)}%`;
      }
    });
    audioTag.addEventListener('play', () => {
      syncAudioUI();
      if (audioState.albumId && !audioState.trackedPlay) {
        audioState.trackedPlay = true;
        trackEvent('audio_play', {
          path: window.location.pathname,
          albumSlug: audioState.albumId,
          label: `Ouviu trilha sonora — ${audioState.albumId}`
        });
      }
    });
    audioTag.addEventListener('pause', syncAudioUI);
    audioTag.addEventListener('ended', () => {
      if (audioState.tracks.length > 1) {
        loadTrackAtIndex(audioState.index + 1, true);
      } else {
        audioTag.currentTime = 0;
        tryPlayCurrentTrack();
      }
    });
  }

  if (apPlayBtn) {
    apPlayBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!audioTag || !audioState.tracks.length) return;
      if (audioTag.paused) {
        tryPlayCurrentTrack();
      } else {
        audioState.userStopped = true;
        audioState.waitingForGesture = false;
        audioTag.pause();
        syncAudioUI();
      }
    });
  }

  if (apStopBtn) {
    apStopBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!audioTag) return;
      audioState.userStopped = true;
      audioState.waitingForGesture = false;
      audioTag.pause();
      audioTag.currentTime = 0;
      if (audioProgressFill) audioProgressFill.style.width = '0%';
      if (audioTimeEl) audioTimeEl.textContent = `00:00 / ${fmtAudioTime(audioTag.duration)}`;
      syncAudioUI();
    });
  }

  if (apPrevBtn) {
    apPrevBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      loadTrackAtIndex(audioState.index - 1, true);
    });
  }

  if (apNextBtn) {
    apNextBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      loadTrackAtIndex(audioState.index + 1, true);
    });
  }

  if (apVolSlider) {
    apVolSlider.addEventListener('input', (e) => {
      const val = Number(e.target.value) / 100;
      audioTag.muted = val === 0;
      audioTag.volume = val;
      if (val > 0) audioState.lastVolume = val;
      syncAudioUI();
    });
  }

  if (apMuteBtn) {
    apMuteBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (audioTag.muted || audioTag.volume === 0) {
        audioTag.muted = false;
        audioTag.volume = audioState.lastVolume || 0.25;
      } else {
        audioState.lastVolume = audioTag.volume;
        audioTag.muted = true;
      }
      syncAudioUI();
    });
  }

  if (audioProgressWrap) {
    audioProgressWrap.addEventListener('click', (e) => {
      if (!audioTag || !audioTag.duration) return;
      const rect = audioProgressWrap.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      audioTag.currentTime = ratio * audioTag.duration;
    });
  }

  // =========================================================
  // ROUTING & NAVIGATION
  // =========================================================
  const mobileBackdrop = document.getElementById('mobile-drawer-backdrop');

  function closeMobileDrawer() {
    mobileMenuBtn.classList.remove('open');
    mobileDrawer.classList.remove('open');
    if (mobileBackdrop) mobileBackdrop.classList.remove('open');
  }

  mobileMenuBtn.addEventListener('click', () => {
    const isOpen = mobileDrawer.classList.toggle('open');
    mobileMenuBtn.classList.toggle('open', isOpen);
    if (mobileBackdrop) mobileBackdrop.classList.toggle('open', isOpen);
  });

  if (mobileBackdrop) {
    mobileBackdrop.addEventListener('click', closeMobileDrawer);
  }

  function navigateTo(path) {
    closeMobileDrawer();
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
    renderRoute();
  }

  document.addEventListener('click', (e) => {
    const extLink = e.target.closest('a[href]');
    if (extLink) {
      const href = extLink.getAttribute('href') || '';
      if (href.includes('wa.me') || href.includes('whatsapp.com')) {
        trackEvent('whatsapp_click', { path: window.location.pathname, label: 'Clicou no WhatsApp' }, true);
      } else if (href.includes('instagram.com')) {
        trackEvent('instagram_click', { path: window.location.pathname, label: 'Clicou no Instagram' }, true);
      } else if (href.startsWith('mailto:')) {
        trackEvent('email_click', { path: window.location.pathname, label: 'Clicou no E-mail' }, true);
      }
    }

    const routeEl = e.target.closest('[data-route]');
    if (routeEl) {
      if (e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      navigateTo(routeEl.getAttribute('data-route'));
    }
  });

  window.addEventListener('popstate', () => {
    closeMobileDrawer();
    renderRoute();
  });

  function renderRoute() {
    const path = window.location.pathname.replace(/\/+$/, '') || '/';
    const hash = window.location.hash.replace(/^#/, '');

    // If user navigates to /admin or #admin inside index.html/404.html, redirect to /admin.html if not already there
    if (path === '/admin' || path.startsWith('/admin/') || hash === 'admin') {
      window.location.replace('/admin.html');
      return;
    }

    document.querySelectorAll('.nav-link[data-route], .mob-tab-item[data-route]').forEach((a) => {
      const r = a.getAttribute('data-route');
      const isHome = (path === '/' || path === '/index.html') && r === '/';
      const isWorks = (path === '/works' || path.startsWith('/works/')) && r === '/works';
      const isExact = r !== '/' && r !== '/works' && r === path;
      a.classList.toggle('active', isHome || isWorks || isExact);
    });

    if (path === '/' || path === '/index.html') {
      stopAndHideAudioPlayer();
      renderHome(false);
      trackEvent('page_view', { path: '/', label: 'Visitou Início (Home)' });
    } else if (path === '/works') {
      stopAndHideAudioPlayer();
      renderHome(true);
      trackEvent('page_view', { path: '/works', label: 'Abriu Trabalhos' });
    } else if (path.startsWith('/works/')) {
      const slug = decodeURIComponent(path.replace('/works/', ''));
      renderAlbumDetail(slug);
      const album = state.albums.find((a) => a.slug === slug || a.id === slug);
      if (album) {
        trackEvent('album_open', {
          path: `/works/${album.slug}`,
          albumSlug: album.slug,
          label: `Abriu álbum "${album.title}"`
        });
      }
    } else if (path === '/about') {
      stopAndHideAudioPlayer();
      renderAbout();
      trackEvent('page_view', { path: '/about', label: 'Visitou Sobre' });
    } else if (path === '/contact') {
      stopAndHideAudioPlayer();
      renderContact();
      trackEvent('page_view', { path: '/contact', label: 'Visitou Contato' });
    } else {
      stopAndHideAudioPlayer();
      renderHome(false);
      trackEvent('page_view', { path: '/', label: 'Visitou Início (Home)' });
    }
  }

  const SUPABASE_URL = 'https://vrnzypluiwgktqkjekrt.supabase.co';
  const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZybnp5cGx1aXdna3Rxa2pla3J0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYwNzE3NTUsImV4cCI6MjExMTY0Nzc1NX0.reWv-OHYb18zGWoBloZHX_2AgPq1Mpbpm_Kj_7DLqHY';

  // =========================================================
  // ANALYTICS & CLICK TRACKER (Local Node + Supabase Cloud)
  // =========================================================
  let hasLocalNodeApi = false;
  const analyticsQueue = [];
  let analyticsFlushTimer = null;
  let analyticsFlushing = false;

  function getOrCreateVisitorId() {
    try {
      let vid = localStorage.getItem('pf_vid');
      if (!vid || vid.length < 6) {
        vid = (Date.now().toString(36).slice(-4) + Math.random().toString(36).slice(2, 6)).slice(0, 8);
        localStorage.setItem('pf_vid', vid);
      }
      return vid;
    } catch (e) {
      return 'anon_' + Math.random().toString(36).slice(2, 6);
    }
  }

  function detectReferrerSource() {
    try {
      const params = new URLSearchParams(window.location.search);
      const utm = params.get('utm_source') || params.get('ref');
      if (utm) {
        const u = utm.toLowerCase();
        if (u.includes('insta')) return 'Instagram';
        if (u.includes('whats') || u.includes('wpp')) return 'WhatsApp';
        if (u.includes('google')) return 'Google';
        if (u.includes('tiktok')) return 'TikTok';
        if (u.includes('face') || u.includes('fb')) return 'Facebook';
        return utm.slice(0, 24);
      }
      const ref = document.referrer || '';
      if (!ref) return 'Direto';
      const host = new URL(ref).hostname.toLowerCase().replace(/^www\./, '');
      if (host === window.location.hostname.toLowerCase().replace(/^www\./, '')) return 'Direto';
      if (host.includes('instagram') || host === 'l.instagram.com') return 'Instagram';
      if (host.includes('whatsapp') || host.includes('wa.me')) return 'WhatsApp';
      if (host.includes('google.')) return 'Google';
      if (host.includes('facebook') || host.includes('fb.com') || host === 'l.facebook.com' || host === 'm.facebook.com') return 'Facebook';
      if (host.includes('tiktok')) return 'TikTok';
      if (host.includes('pinterest')) return 'Pinterest';
      if (host.includes('youtube') || host.includes('youtu.be')) return 'YouTube';
      if (host.includes('t.co') || host.includes('twitter') || host.includes('x.com')) return 'X / Twitter';
      return host.slice(0, 30) || 'Direto';
    } catch (e) {
      return 'Direto';
    }
  }

  const SESSION_REFERRER = detectReferrerSource();

  function getLocalDateKey(d = new Date()) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function shouldIgnoreAnalytics() {
    try {
      if (localStorage.getItem('pf_ignore_analytics') === '1') return true;
      const ua = (navigator.userAgent || '').toLowerCase();
      if (/bot|crawler|spider|headless|lighthouse|facebookexternalhit|whatsapp|instagram/i.test(ua) && !/mobile|android|iphone/i.test(ua)) {
        return true;
      }
    } catch (e) {}
    return false;
  }

  function mergeClientEvents(store, events) {
    const data = store && typeof store === 'object' ? store : { version: 1, days: {}, recent: [] };
    if (!data.days || typeof data.days !== 'object') data.days = {};
    if (!Array.isArray(data.recent)) data.recent = [];

    events.forEach((ev) => {
      const dayKey = ev.day || getLocalDateKey();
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
      const b = data.days[dayKey];
      if (!Array.isArray(b.visitors)) b.visitors = [];
      if (!Array.isArray(b.hours) || b.hours.length !== 24) b.hours = new Array(24).fill(0);
      if (!b.albums) b.albums = {};
      if (!b.albumVisitors) b.albumVisitors = {};
      if (!b.pages) b.pages = {};
      if (!b.referrers) b.referrers = {};

      b.total = (b.total || 0) + 1;
      if (ev.vid && !b.visitors.includes(ev.vid)) {
        if (b.visitors.length < 2500) b.visitors.push(ev.vid);
        else b.overflowUnique = (b.overflowUnique || 0) + 1;
      }
      if (ev.device === 'mobile') b.mobile = (b.mobile || 0) + 1;
      else b.desktop = (b.desktop || 0) + 1;

      if (Number.isInteger(ev.hour) && ev.hour >= 0 && ev.hour < 24) {
        b.hours[ev.hour] = (b.hours[ev.hour] || 0) + 1;
      }
      const ref = ev.ref || 'Direto';
      if (ev.type === 'page_view' || ev.type === 'album_open') {
        b.referrers[ref] = (b.referrers[ref] || 0) + 1;
      }
      if (ev.type === 'whatsapp_click') b.whatsapp = (b.whatsapp || 0) + 1;
      if (ev.type === 'instagram_click') b.instagram = (b.instagram || 0) + 1;
      if (ev.type === 'email_click') b.email = (b.email || 0) + 1;
      if (ev.type === 'contact_form') b.contactForm = (b.contactForm || 0) + 1;
      if (ev.type === 'photo_lightbox') b.lightbox = (b.lightbox || 0) + 1;
      if (ev.type === 'audio_play') b.audio = (b.audio || 0) + 1;

      if (ev.albumSlug && ev.type === 'album_open') {
        b.albums[ev.albumSlug] = (b.albums[ev.albumSlug] || 0) + 1;
        if (ev.vid) {
          if (!Array.isArray(b.albumVisitors[ev.albumSlug])) b.albumVisitors[ev.albumSlug] = [];
          if (!b.albumVisitors[ev.albumSlug].includes(ev.vid) && b.albumVisitors[ev.albumSlug].length < 1000) {
            b.albumVisitors[ev.albumSlug].push(ev.vid);
          }
        }
      }
      if (ev.path) {
        b.pages[ev.path] = (b.pages[ev.path] || 0) + 1;
      }
      data.recent.unshift({
        ts: ev.ts,
        type: ev.type,
        label: ev.label || ev.path || '/',
        device: ev.device,
        ref
      });
    });

    if (data.recent.length > 40) data.recent = data.recent.slice(0, 40);
    return data;
  }

  async function flushAnalytics(useKeepalive = false) {
    if (analyticsFlushing || analyticsQueue.length === 0) return;
    const batch = analyticsQueue.splice(0, 30);
    analyticsFlushing = true;

    try {
      if (hasLocalNodeApi) {
        const res = await fetch('/api/analytics/track', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ events: batch }),
          keepalive: useKeepalive
        });
        if (res.ok) {
          analyticsFlushing = false;
          if (analyticsQueue.length > 0) flushAnalytics(false);
          return;
        }
      }

      // Direct Supabase Cloud Analytics (Cloudflare Pages compatible)
      let current = { version: 1, days: {}, recent: [] };
      const getRes = await fetch(`${SUPABASE_URL}/rest/v1/portfolio_store?id=eq.analytics&select=data`, {
        headers: {
          'apikey': SUPABASE_ANON_KEY,
          'Authorization': `Bearer ${SUPABASE_ANON_KEY}`
        }
      });
      if (getRes.ok) {
        const rows = await getRes.json();
        if (Array.isArray(rows) && rows.length > 0 && rows[0].data) {
          current = rows[0].data;
        }
      }
      const updated = mergeClientEvents(current, batch);
      await fetch(`${SUPABASE_URL}/rest/v1/portfolio_store`, {
        method: 'POST',
        headers: {
          'apikey': SUPABASE_ANON_KEY,
          'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
          'Content-Type': 'application/json',
          'Prefer': 'resolution=merge-duplicates'
        },
        body: JSON.stringify({
          id: 'analytics',
          data: updated,
          updated_at: new Date().toISOString()
        }),
        keepalive: useKeepalive
      });
    } catch (e) {
      // Silently ignore analytics network failures
    } finally {
      analyticsFlushing = false;
      if (analyticsQueue.length > 0) {
        setTimeout(() => flushAnalytics(false), 600);
      }
    }
  }

  function trackEvent(type, meta = {}, immediate = false) {
    if (shouldIgnoreAnalytics()) return;
    const now = new Date();
    const isMobile = window.innerWidth <= 809 || /android|iphone|ipad|ipod|mobile/i.test(navigator.userAgent || '');
    analyticsQueue.push({
      type,
      path: meta.path || window.location.pathname,
      albumSlug: meta.albumSlug || '',
      label: meta.label || '',
      vid: getOrCreateVisitorId(),
      device: isMobile ? 'mobile' : 'desktop',
      ref: SESSION_REFERRER,
      day: getLocalDateKey(now),
      hour: now.getHours(),
      ts: now.toISOString()
    });

    clearTimeout(analyticsFlushTimer);
    if (immediate) {
      flushAnalytics(true);
    } else {
      analyticsFlushTimer = setTimeout(() => flushAnalytics(false), 850);
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushAnalytics(true);
  });

  async function fetchPortfolioData() {
    // 1. Try local Node API first (if running via node server.js)
    try {
      const apiRes = await fetch('/api/portfolio');
      const ct = apiRes.headers.get('content-type') || '';
      if (apiRes.ok && ct.includes('application/json')) {
        const data = await apiRes.json();
        if (data && Array.isArray(data.albums) && data.albums.length > 0) {
          hasLocalNodeApi = true;
          return data;
        }
      }
    } catch (e) {}

    // 2. Try Supabase Cloud DB directly (works on Cloudflare Pages / static hosting)
    try {
      const sbRes = await fetch(`${SUPABASE_URL}/rest/v1/portfolio_store?id=eq.main&select=data`, {
        headers: {
          'apikey': SUPABASE_ANON_KEY,
          'Authorization': `Bearer ${SUPABASE_ANON_KEY}`
        }
      });
      if (sbRes.ok) {
        const rows = await sbRes.json();
        if (Array.isArray(rows) && rows.length > 0 && rows[0].data && Array.isArray(rows[0].data.albums)) {
          return rows[0].data;
        }
      }
    } catch (e) {}

    // 3. Fallback to bundled /portfolio.json
    const staticRes = await fetch('/portfolio.json');
    return await staticRes.json();
  }

  async function init() {
    try {
      const data = await fetchPortfolioData();
      state.settings = sanitizeLegacyDefaults(data.settings || {});
      state.albums = Array.isArray(data.albums) ? data.albums : [];
      syncShell();
      renderRoute();
    } catch (err) {
      console.error('Failed to load portfolio data:', err);
    }
  }

  init();
})();
