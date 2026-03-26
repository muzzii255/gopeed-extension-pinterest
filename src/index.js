import { getImageData } from './parser/parse.js';
gopeed.events.onResolve((ctx) => {
  const url = ctx.req.url;
  const data = getImageData(url);

  const imgUrl = data.data.v3GetPinQueryv2.data.images_orig.url;
  const imgName = imgUrl.split('/').pop();

  var files = [{ req: { url: imgUrl }, name: imgName }];

  if (data.data.v3GetPinQueryv2.data.videos) {
    const videoUrl = data.data.v3GetPinQueryv2.data.videos.videoList.v720P.url;
    const videoName = imgUrl.split('/').pop();

    var object = { req: { url: videoUrl }, name: videoName };
  }

  ctx.res = {
    name: 'pinterest',
    files: files,
  };
});
