export interface RouteDefinition {
  path: string;
  title: string;
}

export interface RouteMatch<R extends RouteDefinition = RouteDefinition> {
  route: R;
  params: Record<string, string>;
  query: URLSearchParams;
  path: string;
}

export interface RouteResolution<R extends RouteDefinition> {
  match: RouteMatch<R> | null;
  path: string;
  query: URLSearchParams;
}

export interface ParsedHash {
  path: string;
  query: URLSearchParams;
}

export function parseHash(hash: string): ParsedHash {
  const raw = hash.startsWith('#') ? hash.slice(1) : hash;
  const queryIndex = raw.indexOf('?');
  const pathPart = queryIndex === -1 ? raw : raw.slice(0, queryIndex);
  const queryPart = queryIndex === -1 ? '' : raw.slice(queryIndex + 1);

  let path = pathPart || '/';
  if (!path.startsWith('/')) path = `/${path}`;
  if (path.length > 1) path = path.replace(/\/+$/, '');
  return { path, query: new URLSearchParams(queryPart) };
}

function segments(path: string): string[] {
  return path.split('/').filter((segment) => segment.length > 0);
}

export function resolveHash<R extends RouteDefinition>(
  hash: string,
  routes: readonly R[]
): RouteResolution<R> {
  const { path, query } = parseHash(hash);
  const pathSegments = segments(path);

  for (const route of routes) {
    const routeSegments = segments(route.path);
    if (routeSegments.length !== pathSegments.length) continue;

    const params: Record<string, string> = {};
    let matched = true;
    for (const [index, routeSegment] of routeSegments.entries()) {
      const value = pathSegments[index];
      if (value === undefined) {
        matched = false;
        break;
      }
      if (routeSegment.startsWith(':')) {
        try {
          params[routeSegment.slice(1)] = decodeURIComponent(value);
        } catch {
          matched = false;
          break;
        }
      } else if (routeSegment !== value) {
        matched = false;
        break;
      }
    }

    if (matched) {
      return { match: { route, params, query, path }, path, query };
    }
  }

  return { match: null, path, query };
}

/**
 * Hash routing survives refresh/deep links without a server rewrite. Empty
 * hashes are normalised to "#/" once so the URL reflects the dashboard.
 */
export function startRouter(onChange: (hash: string) => void): () => void {
  if (!window.location.hash) {
    window.history.replaceState(
      null,
      '',
      `${window.location.pathname}${window.location.search}#/`
    );
  }

  const handle = (): void => {
    onChange(window.location.hash);
  };

  window.addEventListener('hashchange', handle);
  handle();

  return () => window.removeEventListener('hashchange', handle);
}
