export async function requestProviderHostPermission(
  baseUrl: string,
): Promise<void> {
  let url: URL;
  try {
    url = new URL(baseUrl);
  } catch {
    throw new Error('Enter a valid provider Base URL.');
  }

  if (
    url.protocol === 'http:' &&
    (url.hostname === 'localhost' || url.hostname === '127.0.0.1')
  ) {
    return;
  }

  if (url.protocol !== 'https:' || url.username || url.password) {
    throw new Error('Use an HTTPS provider URL, or a local HTTP server on localhost.');
  }

  const origin = `${url.origin}/*`;
  const granted = await chrome.permissions.request({ origins: [origin] });
  if (!granted) {
    throw new Error(`Permission to connect to ${url.origin} was not granted.`);
  }
}
