const routes = new Set(['home','planner','advisor','data','guide','validation','recommendations']);

// Keep links portable under both localhost and a static site's project path.
export function resolveEntry(address) {
  const url = new URL(address);
  const last = url.pathname.split('/').filter(Boolean).at(-1);
  const page = url.hash.slice(1) || (routes.has(last) ? last : 'planner');
  url.hash = page;
  if (url.searchParams.get('plan') === 'mine') {
    url.searchParams.delete('example');
  } else if (!url.searchParams.has('example')) {
    if (page === 'planner' || page === 'advisor') url.searchParams.set('example','forest');
    else if (page === 'data' || page === 'validation') url.searchParams.set('plan','mine');
  }
  return url;
}

// A tab's demo survives refresh. A new visit to the start address gets a clean
// example. All personal plans are stored separately by the planner.
export function demoVisit(history, storage, makeId) {
  const id = history.state?.filedLinkVisit || makeId();
  const key = 'filedlink-forest-demo-' + id;
  function mark() {
    if (history.state?.filedLinkVisit !== id)
      history.replaceState({...history.state,filedLinkVisit:id},'');
  }
  mark();
  return {
    mark,
    read() { try { return JSON.parse(storage.getItem(key)); } catch { return null; } },
    write(value) { try { storage.setItem(key,JSON.stringify(value)); } catch {} },
  };
}
