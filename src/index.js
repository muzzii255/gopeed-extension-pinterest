import * as parser from './parser/parse.js';

gopeed.events.onResolve(async (ctx) => {
  const url = ctx.req.url;
  const settings = gopeed.settings;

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

  ctx.res = {
    name: `pinterest_${pinId}`,
    files: files,
  };
});
