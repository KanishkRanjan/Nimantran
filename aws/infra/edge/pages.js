// CloudFront Function (runtime 2.0). lib/pages.js fills in the two constants when the stack is built.
const FILES = __FILES__;
const NOT_FOUND = __NOT_FOUND__;

function handler(event) {
  const request = event.request, path = request.uri;
  let file = path;
  if (path === '/') file = '/index.html';
  else if (/^\/e\/[a-z2-9]{12}\/?$/.test(path)) file = '/host.html';
  else if (/^\/g\/[a-z2-9]{12}\/?$/.test(path)) file = '/guest.html';
  else if (path === '/room' || path === '/room/') file = '/room/index.html';
  else if (FILES.includes(path + '.html')) file = path + '.html';
  if (!FILES.includes(file)) return NOT_FOUND;
  request.uri = file;
  return request;
}
