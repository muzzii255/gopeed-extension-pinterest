const PINTEREST_HEADERS = {
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.8',
  'Cache-Control': 'no-cache',
  Pragma: 'no-cache',
  Priority: 'u=0, i',
  'Sec-CH-UA': '"Chromium";v="146", "Not-A.Brand";v="24", "Brave";v="146"',
  'Sec-CH-UA-Full-Version-List': '"Chromium";v="146.0.0.0", "Not-A.Brand";v="24.0.0.0", "Brave";v="146.0.0.0"',
  'Sec-CH-UA-Mobile': '?1',
  'Sec-CH-UA-Model': '"iPhone"',
  'Sec-CH-UA-Platform': '"iOS"',
  'Sec-CH-UA-Platform-Version': '"18.5"',
  'Sec-Fetch-Dest': 'document',
  'Sec-Fetch-Mode': 'navigate',
  'Sec-Fetch-Site': 'none',
  'Sec-Fetch-User': '?1',
  'Sec-GPC': '1',
  'Upgrade-Insecure-Requests': '1',
  'User-Agent':
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1',
};

function buildProxyUrl(settings) {
  if (!settings) return null;
  const { proxyType, proxyHost, proxyPort, proxyUsername, proxyPassword } = settings;

  if (!proxyType || proxyType === 'none' || !proxyHost || !proxyPort) {
    return null;
  }

  const scheme = proxyType === 'socks5' ? 'socks5' : 'http';
  let proxyUrl = `${scheme}://`;

  if (proxyUsername && proxyPassword) {
    proxyUrl += `${encodeURIComponent(proxyUsername)}:${encodeURIComponent(proxyPassword)}@`;
  }

  proxyUrl += `${proxyHost}:${proxyPort}`;
  return proxyUrl;
}

function getFetchOptions(settings, customHeaders) {
  const options = {
    headers: customHeaders || PINTEREST_HEADERS,
  };

  const proxyUrl = buildProxyUrl(settings);
  if (proxyUrl) {
    options.proxy = proxyUrl;
  }

  return options;
}

// Gopeed only shows MessageError to the user; any other error is swallowed and
// Gopeed falls back to downloading the page itself as an HTML file.
function userError(message) {
  return typeof MessageError === 'function' ? new MessageError(message) : new Error(message);
}

// Handles /pin/123/, /pin/some-title--123/ and trailing query strings.
const PIN_URL_PATTERN = /pinterest\.[a-z.]+\/pin\/(?:[^/?#]*--)?([0-9]+)/;

function extractPinId(url) {
  const pinMatch = url.match(PIN_URL_PATTERN);
  if (pinMatch) return pinMatch[1];

  const shortMatch = url.match(/pin\.it\/([A-Za-z0-9]+)/);
  if (shortMatch) return shortMatch[1];

  return null;
}

// Collects window.__PWS_RELAY_REGISTER_*_REQUEST__("<encoded request>"[, response]) calls.
function parseRelayCalls(html, kind) {
  const prefix = `window.__PWS_RELAY_REGISTER_${kind}_REQUEST__("`;
  const calls = [];
  const parts = html.split(prefix);
  for (let i = 1; i < parts.length; i++) {
    const part = parts[i];
    const keyEnd = part.indexOf('"');
    if (keyEnd === -1) continue;
    let request;
    try {
      request = JSON.parse(decodeURIComponent(part.substring(0, keyEnd)));
    } catch (e) {
      continue;
    }
    let response = null;
    if (kind === 'COMPLETED') {
      const scriptEnd = part.indexOf('</script>');
      const rest = part.substring(keyEnd + 1, scriptEnd === -1 ? part.length : scriptEnd);
      const bodyStart = rest.indexOf('{');
      const bodyEnd = rest.lastIndexOf(')');
      if (bodyStart === -1 || bodyEnd === -1) continue;
      try {
        response = JSON.parse(rest.substring(bodyStart, bodyEnd));
      } catch (e) {
        continue;
      }
    }
    calls.push({ request, response });
  }
  return calls;
}

function hasMedia(pinData) {
  return Boolean(pinData?.images_orig?.url || pinData?.videos?.videoList);
}

function checkPinResponse(resp) {
  if (resp.status === 429) {
    throw userError('Rate limited (429). Pinterest API is being flaky - please try again in a few seconds.');
  }
  if (!resp.ok) {
    throw userError(`Pinterest request failed with status ${resp.status}`);
  }
}

// pin.it short links redirect to /pin/<id>/sent/?invite_code=..., a share page
// that usually has no pin data, so only use the redirect to learn the pin ID.
async function resolvePinId(url, settings) {
  const direct = url.match(PIN_URL_PATTERN);
  if (direct) return direct[1];

  const resp = await fetch(url, getFetchOptions(settings));
  checkPinResponse(resp);
  await resp.text();
  const redirected = (resp.url || '').match(PIN_URL_PATTERN);
  if (!redirected) {
    throw userError('Could not find the pin ID for this Pinterest link.');
  }
  return redirected[1];
}

async function fetchPinPage(pinID, settings) {
  const resp = await fetch(`https://www.pinterest.com/pin/${pinID}/`, getFetchOptions(settings));
  checkPinResponse(resp);
  const html = await resp.text();

  let csrfToken = '';
  const setCookie = resp.headers.get('set-cookie') || '';
  const cookieMatch = setCookie.match(/csrftoken=([a-f0-9]+)/);
  if (cookieMatch) {
    csrfToken = cookieMatch[1];
  }
  if (!csrfToken) {
    const htmlMatch = html.match(/csrftoken["\s:=]+([a-f0-9]{32})/);
    if (htmlMatch) csrfToken = htmlMatch[1];
  }

  return { html, csrfToken };
}

// Pinterest serves two page variants for the same pin. One embeds the GraphQL
// pin query responses as completed relay requests...
function findPinDataInRelay(html, pinID) {
  const candidates = parseRelayCalls(html, 'COMPLETED')
    .filter(({ request }) => request?.variables?.pinId === pinID)
    .map(({ response }) => response?.data?.v3GetPinQueryv2?.data)
    .filter(hasMedia);
  return candidates.find((d) => d.videos?.videoList) || candidates[0] || null;
}

// ...the other embeds the pin in the redux state, in the REST API shape
// (images.orig, videos.video_list.V_720P), which is mapped to the GraphQL shape.
function findPinDataInInitialProps(html, pinID) {
  const match = html.match(/<script[^>]*id="__PWS_INITIAL_PROPS__"[^>]*>([\s\S]*?)<\/script>/);
  if (!match) return null;
  let props;
  try {
    props = JSON.parse(match[1]);
  } catch (e) {
    return null;
  }
  const pin = props?.initialReduxState?.pins?.[pinID];
  if (!pin) return null;

  const videoList = {};
  for (const [key, video] of Object.entries(pin.videos?.video_list || {})) {
    videoList[key.replace(/^V_/, 'v')] = video;
  }
  const pinData = {
    images_orig: pin.images?.orig?.url ? { url: pin.images.orig.url } : null,
    videos: Object.keys(videoList).length > 0 ? { videoList } : null,
  };
  return hasMedia(pinData) ? pinData : null;
}

async function queryPinData(html, pinID, csrfToken, settings) {
  const pending = parseRelayCalls(html, 'PENDING').find(
    ({ request }) => request?.queryID && request.variables?.pinId === pinID && 'isUnauth' in request.variables
  );
  if (!pending) throw userError('Could not find the pin query on the Pinterest page.');
  if (!csrfToken) throw userError('Could not find the Pinterest csrf token.');

  const graphqlHeaders = {
    Accept: 'application/json',
    'Accept-Language': 'en-US,en;q=0.7',
    'Cache-Control': 'no-cache',
    'Content-Type': 'application/json',
    Origin: 'https://www.pinterest.com',
    Pragma: 'no-cache',
    Priority: 'u=1, i',
    Referer: 'https://www.pinterest.com/',
    'Sec-CH-UA': '"Chromium";v="146", "Not-A.Brand";v="24", "Brave";v="146"',
    'Sec-CH-UA-Full-Version-List': '"Chromium";v="146.0.0.0", "Not-A.Brand";v="24.0.0.0", "Brave";v="146.0.0.0"',
    'Sec-CH-UA-Mobile': '?0',
    'Sec-CH-UA-Model': '""',
    'Sec-CH-UA-Platform': '"Linux"',
    'Sec-CH-UA-Platform-Version': '""',
    'Sec-Fetch-Dest': 'empty',
    'Sec-Fetch-Mode': 'cors',
    'Sec-Fetch-Site': 'same-origin',
    'Sec-GPC': '1',
    'User-Agent':
      'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Safari/537.36',
    'X-Pinterest-Appstate': 'active',
    'X-Pinterest-Graphql-Name': 'CloseupDetailQuery',
    'X-Pinterest-Pws-Handler': 'www/pin/[id].js',
    'X-Requested-With': 'XMLHttpRequest',
    'X-CSRFToken': csrfToken,
    Cookie: `csrftoken=${csrfToken};`,
    'X-Pinterest-Source-Url': `/pin/${pinID}/`,
  };

  // Send the variables the page itself uses: the query rejects any other set.
  const payload = {
    queryHash: pending.request.queryID,
    variables: pending.request.variables,
  };

  const fetchOptions = getFetchOptions(settings, graphqlHeaders);
  fetchOptions.method = 'POST';
  fetchOptions.body = JSON.stringify(payload);

  const resp = await fetch('https://www.pinterest.com/_/graphql/', fetchOptions);

  if (resp.status === 429) {
    throw userError('Rate limited (429). Pinterest API is being flaky - please try again in a few seconds.');
  }
  if (!resp.ok) {
    throw userError(`Pinterest GraphQL request failed with status ${resp.status}`);
  }

  const data = await resp.json();
  return data?.data?.v3GetPinQueryv2?.data || null;
}

async function getPinData(url, settings) {
  const pinID = await resolvePinId(url, settings);
  const { html, csrfToken } = await fetchPinPage(pinID, settings);

  const pinData =
    findPinDataInRelay(html, pinID) ||
    findPinDataInInitialProps(html, pinID) ||
    (await queryPinData(html, pinID, csrfToken, settings));

  if (!hasMedia(pinData)) {
    throw userError('No media found for this pin. The pin may not exist or the Pinterest page has changed.');
  }

  return { pinID, pinData };
}

function getBestVideo(videos) {
  if (!videos?.videoList) return null;

  const videoList = videos.videoList;
  const qualities = ['v720P', 'v480P', 'v360P', 'v240P'];

  for (const quality of qualities) {
    if (videoList[quality]?.url) {
      return videoList[quality];
    }
  }

  const availableVideos = Object.values(videoList).filter((v) => v?.url);
  if (availableVideos.length > 0) {
    return availableVideos.reduce((best, current) => {
      const bestHeight = best.height || 0;
      const currentHeight = current.height || 0;
      return currentHeight > bestHeight ? current : best;
    });
  }

  return null;
}

export { getPinData, extractPinId, getBestVideo, userError };
