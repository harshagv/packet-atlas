const BASE = import.meta.env.BASE_URL.replace(/\/$/, '');

/** Turns a site path such as `/lessons/dns/` into one that works under any base path. */
export const href = (path: string): string => `${BASE}${path.startsWith('/') ? path : `/${path}`}`;

/** Drops the base path again. */
export const sitePath = (pathname: string): string => pathname.slice(BASE.length) || '/';
