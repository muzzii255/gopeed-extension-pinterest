import { getImageData } from './parser/parse.js';

const url = 'https://www.pinterest.com/pin/11399805458250037/';
const data = await getImageData(url);
console.log(data);
const imgUrl = data.data.v3GetPinQueryv2.data.images_orig.url;
const imgName = imgUrl.split('/').pop();

var files = [{ req: { url: imgUrl }, name: imgName }];
console.log(data.data.v3GetPinQueryv2.data.videos);
if (data.data.v3GetPinQueryv2.data.videos) {
  const videoUrl = data.data.v3GetPinQueryv2.data.videos.videoList.v720P.url;
  const videoName = videoUrl.split('/').pop();
  files.push({ req: { url: videoUrl }, name: videoName });
}

console.log(files);
