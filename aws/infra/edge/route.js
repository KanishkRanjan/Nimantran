export function pageFor(path, files) {
  let file = path;
  if (path === '/') file = files.includes('/room/landing.html') ? '/room/landing.html' : '/index.html';
  else if (/^\/e\/[a-z2-9]{12}\/?$/.test(path)) file = '/host.html';
  else if (/^\/g\/[a-z2-9]{12}\/?$/.test(path)) file = '/guest.html';
  else if (path === '/room' || path === '/room/') file = '/room/index.html';
  else if (files.includes(path + '.html')) file = path + '.html';
  return files.includes(file) ? file : null;
}
