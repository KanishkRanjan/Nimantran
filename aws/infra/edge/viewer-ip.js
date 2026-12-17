// CloudFront Function (runtime 2.0). Overwrites whatever the visitor sent, so ApiFn can believe it.
function handler(event) {
  const request = event.request;
  request.headers['x-viewer-ip'] = { value: event.viewer.ip };
  return request;
}
