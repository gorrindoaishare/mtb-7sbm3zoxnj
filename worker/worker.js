// Cloudflare Worker: minimal CORS proxy for ATM GiroMilano live arrivals.
// Only forwards GET requests for /tpl/stops/{5-digit code}/linesummary,
// so it cannot be used as an open proxy.
//
// Called by the app as:  https://<worker>.workers.dev/?url=<encoded GiroMilano URL>

const ALLOWED_ORIGINS = [
  'https://gorrindoaishare.github.io',
];

const TARGET = /^https:\/\/giromilano\.atm\.it\/proxy\.tpportal\/api\/tpPortal\/tpl\/stops\/\d{5}\/linesummary$/;

export default {
  async fetch(request) {
    const origin = request.headers.get('Origin') || '';
    const cors = {
      'Access-Control-Allow-Origin': ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0],
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Accept',
      'Vary': 'Origin',
    };

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (request.method !== 'GET') return new Response('Method not allowed', { status: 405, headers: cors });

    const target = new URL(request.url).searchParams.get('url') || '';
    if (!TARGET.test(target)) return new Response('Forbidden', { status: 403, headers: cors });

    const upstream = await fetch(target, {
      headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0 (personal transit board)' },
      cf: { cacheTtl: 15, cacheEverything: true },
    });

    return new Response(upstream.body, {
      status: upstream.status,
      headers: {
        ...cors,
        'Content-Type': upstream.headers.get('Content-Type') || 'application/json',
        'Cache-Control': 'no-store',
      },
    });
  },
};
