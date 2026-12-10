// Which picture a card shows: cardImage.ts (preferThumb, inheritThumb, preferParentPoster).
import {imageUrl} from './api';

const thumbs = it => [
  it.ImageTags?.Thumb && [it.Id, 'Thumb', it.ImageTags.Thumb],
  it.SeriesThumbImageTag && [it.SeriesId, 'Thumb', it.SeriesThumbImageTag],
  it.ParentThumbItemId && [it.ParentThumbItemId, 'Thumb', it.ParentThumbImageTag],
  it.BackdropImageTags?.length && [it.Id, 'Backdrop', it.BackdropImageTags[0]],
  it.Type === 'Episode' && it.ParentBackdropImageTags?.length && [it.ParentBackdropItemId, 'Backdrop', it.ParentBackdropImageTags[0]],
];
const primary = it => it.ImageTags?.Primary && [it.Id, 'Primary', it.ImageTags.Primary];
const seriesPoster = it => it.SeriesPrimaryImageTag && [it.SeriesId, 'Primary', it.SeriesPrimaryImageTag];

// the picture a card shows: [item id, image type, tag], or undefined
function cardPicture(it, shape, own) {
  let order;
  if (it.Type === 'CollectionFolder' || it.Type === 'UserView') order = [primary(it)];
  else if (shape === 'backdrop') order = own ? [primary(it), ...thumbs(it)] : [...thumbs(it), primary(it)];
  else if (it.Type === 'Episode') order = [seriesPoster(it), primary(it)];
  else order = [primary(it), seriesPoster(it), it.ParentPrimaryImageTag && [it.ParentPrimaryImageItemId, 'Primary', it.ParentPrimaryImageTag]];
  if (it.PrimaryImageTag && !it.ImageTags) order = [[it.Id, 'Primary', it.PrimaryImageTag]]; // people
  return order.find(Boolean);
}
export function cardImage(it, shape, width, height, own = false) {
  const found = cardPicture(it, shape, own);
  return found ? imageUrl(found[0], found[1], found[2], {width, height}) : null;
}
// the BlurHash of that picture, when the server sent one
export function cardBlurHash(it, shape, own = false) {
  const found = cardPicture(it, shape, own);
  return found ? it.ImageBlurHashes?.[found[1]]?.[found[2]] ?? null : null;
}
// the title as a picture: the item's, or its show's
export function logo(it, height = 150) {
  const found = it.ImageTags?.Logo ? [it.Id, it.ImageTags.Logo] : it.ParentLogoImageTag ? [it.ParentLogoItemId, it.ParentLogoImageTag] : null;
  return found ? imageUrl(found[0], 'Logo', found[1], {height, format: 'Png'}) : null;
}
export function backdrop(it) {
  if (it.BackdropImageTags?.length) return imageUrl(it.Id, 'Backdrop', it.BackdropImageTags[0], {width: 1920, height: 1080, quality: 80});
  if (it.ParentBackdropImageTags?.length) return imageUrl(it.ParentBackdropItemId, 'Backdrop', it.ParentBackdropImageTags[0], {width: 1920, height: 1080, quality: 80});
  return null;
}
