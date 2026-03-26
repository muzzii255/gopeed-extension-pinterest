# gopeed-extension-pinterest

a gopeed extension for downloading pinterest images and videos.

## supported urls

```
https://www.pinterest.com/pin/123456789/
https://pinterest.com/pin/123456789/
https://pin.it/abc123
```

## installation

1. download the latest release or build from source
2. open gopeed settings > extensions
3. install from local file or drag and drop the extension

### building from source

```bash
npm install
npm run build
```

the built extension will be in `dist/index.js`.

## proxy configuration

if you're getting errors, pinterest may be rate limiting or blocking your ip. configure a proxy in the extension settings:

| setting        | description                         |
| -------------- | ----------------------------------- |
| proxy type     | `none`, `http`, or `socks5`         |
| proxy host     | server hostname or ip               |
| proxy port     | server port number                  |
| proxy username | auth username (optional if ip auth) |
| proxy password | auth password (optional if ip auth) |

## dealing with 429 errors

**pinterest's api is notoriously unreliable.** if you get a `429 rate limited` error, just try again - it usually works on the second or third attempt. this is a pinterest problem, not the extension.

tips:
1. wait a few seconds and retry
2. if errors persist, use a proxy
3. avoid downloading many pins in rapid succession
4. rotating residential proxies work best if you're doing bulk downloads

## feature requests

open an issue at [github.com/muzzii255/gopeed-extension-pinterest/issues](https://github.com/muzzii255/gopeed-extension-pinterest/issues).
