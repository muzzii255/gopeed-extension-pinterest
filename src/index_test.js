import * as parser from './parser/parse.js';

const url = 'https://www.pinterest.com/pin/11399805458250037/';
const settings = {
  proxyType: 'none',
  proxyHost: '',
  proxyPort: '',
  proxyUsername: '',
  proxyPassword: '',
};

const pinId = parser.extractPinId(url);
if (!pinId) {
  throw new Error('Invalid Pinterest URL. Could not extract pin ID.');
}

const data = await parser.getPinData(url, settings);
const pinData = data.data.v3GetPinQueryv2.data;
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
  throw new Error('No downloadable media found in this pin.');
}

console.log(files);
