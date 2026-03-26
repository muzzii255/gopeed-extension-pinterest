const headers = {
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

async function getQueryHash(url) {
  const resp = await fetch(url, { headers });
  if (!resp.ok) throw new Error(`Request failed: ${resp.status}`);

  const html = await resp.text();

  const urlParts = url.split('/').filter((x) => x !== '');
  const pinID = urlParts[urlParts.length - 1];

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

  let queryHash = '';
  const scriptRegex = /<script[^>]*>([\s\S]*?)<\/script>/gi;
  let match;
  while ((match = scriptRegex.exec(html)) !== null) {
    const content = match[1];
    if (
      content.includes('queryID') &&
      content.includes(pinID) &&
      content.includes('__PWS_RELAY_REGISTER_PENDING_REQUEST__')
    ) {
      const calls = content.split('window.__PWS_RELAY_REGISTER_PENDING_REQUEST__("');
      for (let i = 1; i < calls.length; i++) {
        let raw = calls[i];
        const endIdx = raw.indexOf('");');
        if (endIdx !== -1) {
          raw = raw.substring(0, endIdx);
        }
        raw = decodeURIComponent(raw);
        try {
          const query = JSON.parse(raw);
          if (query.variables && 'isUnauth' in query.variables) {
            queryHash = query.queryID;
            break;
          }
        } catch (e) {
          continue;
        }
      }
      if (queryHash) break;
    }
  }

  if (!queryHash) throw new Error('Could not find queryHash');
  if (!csrfToken) throw new Error('Could not find csrfToken');

  return { csrfToken, pinID, queryHash };
}

async function getImageData(url) {
  const { csrfToken, pinID, queryHash } = await getQueryHash(url);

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

  const payload = {
    queryHash: queryHash,
    variables: {
      pinId: pinID,
      isAuth: false,
      isDesktop: true,
      shouldPrefetchStoryPinFragment: false,
      isUnauth: true,
    },
  };

  const resp = await fetch('https://www.pinterest.com/_/graphql/', {
    method: 'POST',
    headers: graphqlHeaders,
    body: JSON.stringify(payload),
  });

  if (!resp.ok) throw new Error(`GraphQL request failed: ${resp.status}`);

  const data = await resp.json();
  return data;
}

export { getImageData };
