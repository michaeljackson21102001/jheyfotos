const DEFAULT_SB_URL = 'https://vrnzypluiwgktqkjekrt.supabase.co';
const DEFAULT_SB_ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZybnp5cGx1aXdna3Rxa2pla3J0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYwNzE3NTUsImV4cCI6MjExMTY0Nzc1NX0.reWv-OHYb18zGWoBloZHX_2AgPq1Mpbpm_Kj_7DLqHY';

function escAttr(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function isRealUserImage(url) {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  // Explicitly ignore old reference sample images in /pics/
  if (trimmed.startsWith('/pics/') || trimmed.includes('/pics/')) return false;
  return trimmed.startsWith('https://') || trimmed.startsWith('http://') || trimmed.startsWith('/uploads/');
}

function pickOptimalPreviewImage(album, origin) {
  if (!album) return '';
  const candidate = album.cover && album.cover.src
    ? album.cover
    : (Array.isArray(album.photos) && album.photos[0]) || null;
  if (!candidate) return '';

  // Prefer the 1200w grid variant from srcset (lighter & faster for Instagram/WhatsApp crawlers)
  if (candidate.srcset && typeof candidate.srcset === 'string') {
    const firstEntry = candidate.srcset.split(',')[0]?.trim().split(/\s+/)[0];
    if (isRealUserImage(firstEntry)) {
      return firstEntry.startsWith('/') ? `${origin}${firstEntry}` : firstEntry;
    }
  }

  if (isRealUserImage(candidate.src)) {
    return candidate.src.startsWith('/') ? `${origin}${candidate.src}` : candidate.src;
  }

  return '';
}

export async function onRequest(context) {
  const { request, env, next } = context;

  // Only intercept GET requests for public HTML pages
  if (request.method !== 'GET') return next();

  const url = new URL(request.url);
  const pathname = url.pathname;

  // Skip static assets, API routes, and Admin Panel
  if (
    pathname.startsWith('/admin') ||
    pathname.startsWith('/api/') ||
    /\.(js|css|json|png|jpg|jpeg|webp|avif|gif|svg|ico|woff2?|ttf|mp3|m4a|ogg|wav|map|txt|xml)$/i.test(pathname)
  ) {
    return next();
  }

  const response = await next();
  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('text/html')) {
    return response;
  }

  try {
    const sbUrl = (env && env.SUPABASE_URL ? env.SUPABASE_URL : DEFAULT_SB_URL)
      .replace(/\/rest\/v1\/?$/i, '')
      .replace(/\/+$/, '');
    const sbKey = (env && (env.SUPABASE_ANON_KEY || env.SUPABASE_KEY)) || DEFAULT_SB_ANON;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);

    const sbRes = await fetch(`${sbUrl}/rest/v1/portfolio_store?id=eq.main&select=data`, {
      headers: {
        'apikey': sbKey,
        'Authorization': `Bearer ${sbKey}`
      },
      signal: controller.signal
    });
    clearTimeout(timer);

    if (!sbRes.ok) return response;
    const rows = await sbRes.json();
    const portfolio = Array.isArray(rows) && rows.length > 0 ? rows[0].data : null;
    if (!portfolio || !Array.isArray(portfolio.albums)) return response;

    const settings = portfolio.settings || {};
    let artistName = settings.artistName || 'Jennifer Sarmento';
    if (/millena/i.test(artistName)) artistName = 'Jennifer Sarmento';

    let pageTitle = settings.pageTitle || `${artistName} | Portfólio`;
    if (/millena/i.test(pageTitle) || pageTitle === 'Jennifer Sarmento | Portfolio') pageTitle = `${artistName} | Portfólio`;

    let pageDesc = settings.metaDescription || `Portfólio fotográfico e trabalhos visuais de ${artistName}.`;
    if (/millena/i.test(pageDesc)) pageDesc = `Portfólio fotográfico e trabalhos visuais de ${artistName}.`;

    let previewImg = '';

    // 1. If sharing a specific album (/works/:slug), use THAT album's real cover & title
    if (pathname.startsWith('/works/')) {
      const slug = decodeURIComponent(pathname.replace(/^\/works\//, '').replace(/\/+$/, ''));
      const album = portfolio.albums.find((a) => a.slug === slug || a.id === slug);
      if (album) {
        pageTitle = `${album.title} — ${artistName}`;
        if (album.description) pageDesc = album.description;
        previewImg = pickOptimalPreviewImage(album, url.origin);
      }
    }

    // 2. Otherwise (Home / Works / About / Contact), pick the 1st album that has a real user-uploaded cover
    if (!previewImg) {
      for (const album of portfolio.albums) {
        const img = pickOptimalPreviewImage(album, url.origin);
        if (img) {
          previewImg = img;
          break;
        }
      }
    }

    let html = await response.text();

    // Update Title & Meta Tags dynamically
    html = html
      .replace(/<title id="doc-title">[\s\S]*?<\/title>/i, `<title id="doc-title">${escAttr(pageTitle)}</title>`)
      .replace(/<meta property="og:site_name" content="[^"]*">/i, `<meta property="og:site_name" content="${escAttr(artistName)}">`)
      .replace(/<meta property="og:title" content="[^"]*">/i, `<meta property="og:title" content="${escAttr(pageTitle)}">`)
      .replace(/<meta property="og:description" content="[^"]*">/i, `<meta property="og:description" content="${escAttr(pageDesc)}">`)
      .replace(/<meta name="twitter:title" content="[^"]*">/i, `<meta name="twitter:title" content="${escAttr(pageTitle)}">`)
      .replace(/<meta name="twitter:description" content="[^"]*">/i, `<meta name="twitter:description" content="${escAttr(pageDesc)}">`)
      .replace(/<meta name="description" content="[^"]*">/i, `<meta name="description" content="${escAttr(pageDesc)}">`);

    if (previewImg) {
      const ogImageTags = `<meta property="og:image" content="${escAttr(previewImg)}">\n  <meta property="og:image:secure_url" content="${escAttr(previewImg)}">\n  <meta name="twitter:image" content="${escAttr(previewImg)}">`;
      html = html
        .replace('<!-- DYNAMIC_OG_IMAGE -->', ogImageTags)
        .replace(/<meta name="twitter:card" content="summary">/i, `<meta name="twitter:card" content="summary_large_image">`);
    } else {
      html = html.replace('<!-- DYNAMIC_OG_IMAGE -->', '');
    }

    const newHeaders = new Headers(response.headers);
    newHeaders.set('Cache-Control', 'no-cache, max-age=0');
    return new Response(html, {
      status: response.status,
      statusText: response.statusText,
      headers: newHeaders
    });
  } catch (err) {
    // Graceful fallback: return clean HTML without any non-user preview image
    return response;
  }
}
