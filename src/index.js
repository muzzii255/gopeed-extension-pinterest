import * as parser from './parser/parse.js';

gopeed.events.onResolve(async (ctx) => {
  const url = ctx.req.url;
  const settings = gopeed.settings;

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

  ctx.res = {
    name: `pinterest_${pinId}`,
    files: files,
  };
});
