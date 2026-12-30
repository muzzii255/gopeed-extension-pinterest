import * as parser from './parser/parse.js';

const url = 'https://www.pinterest.com/pin/11399805458250037/';
const settings = {
  proxyType: 'none',
  proxyHost: '',
  proxyPort: '',
  proxyUsername: '',
  proxyPassword: '',
};

if (!parser.extractPinId(url)) {
  throw parser.userError('Invalid Pinterest URL. Could not extract pin ID.');
}

const { pinID: pinId, pinData } = await parser.getPinData(url, settings);
const files = [];

if (pinData.videos) {
  const bestVideo = parser.getBestVideo(pinData.videos);
  if (bestVideo) {
    const videoName = bestVideo.url.split('/').pop().split('?')[0] || `pinterest_${pinId}.mp4`;
    files.push({
      name: videoName,
      req: { url: bestVideo.url },
    });
  }
}

if (pinData.images_orig?.url) {
  const imgUrl = pinData.images_orig.url;
  const imgName = imgUrl.split('/').pop().split('?')[0] || `pinterest_${pinId}.jpg`;
  files.push({
    name: imgName,
    req: { url: imgUrl },
  });
}

if (files.length === 0) {
  throw parser.userError('No downloadable media found in this pin.');
}

console.log(files);
