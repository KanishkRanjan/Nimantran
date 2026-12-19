// CloudFront Function (runtime 2.0). lib/pages.js fills in the two constants when the stack is built.
const FILES = __FILES__;
const NOT_FOUND = __NOT_FOUND__;

__ROUTE__

function handler(event) {
  const request = event.request, file = pageFor(request.uri, FILES);
  if (!file) return NOT_FOUND;
  request.uri = file;
  return request;
}
