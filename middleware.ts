export const config = {
  matcher: '/',
};

const LANDING_PAGE_HOSTS = new Set(['nexvoltora.com.br', 'www.nexvoltora.com.br']);

export default function middleware(request: Request) {
  const host = (request.headers.get('host') || '').split(':')[0].toLowerCase();

  if (LANDING_PAGE_HOSTS.has(host)) {
    const url = new URL('/nexvoltora-sistemas.html', request.url);
    const headers = new Headers();
    headers.set('x-middleware-rewrite', url.toString());
    return new Response(null, { headers });
  }

  const headers = new Headers();
  headers.set('x-middleware-next', '1');
  return new Response(null, { headers });
}
