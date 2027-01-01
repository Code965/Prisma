import { COVER_SECTION, type ArticleImage, type StockItem } from '@prisma-app/shared';

const fromPhoto = (photo: StockItem, section: number): ArticleImage => ({
  pixabayId: photo.id,
  section,
  alt: '',
  user: photo.user.slice(0, 100),
  pageUrl: photo.pageUrl,
});

const inOrder = (images: readonly ArticleImage[]): ArticleImage[] =>
  [...images].sort((a, b) => a.section - b.section);

/** Dove va una foto in più: la copertina se manca, poi la prima sezione senza foto. */
export function freeSection(images: readonly ArticleImage[], sections: number): number {
  const used = new Set(images.map((image) => image.section));
  for (let section = COVER_SECTION; section <= sections; section++) {
    if (!used.has(section)) return section;
  }
  return Math.max(1, sections);
}

export function addPhoto(
  images: readonly ArticleImage[],
  photo: StockItem,
  section: number,
): ArticleImage[] {
  return inOrder([...images, fromPhoto(photo, section)]);
}

/** La descrizione si azzera: parlava della foto di prima. */
export function replacePhoto(
  images: readonly ArticleImage[],
  pixabayId: number,
  photo: StockItem,
): ArticleImage[] {
  return images.map((image) =>
    image.pixabayId === pixabayId ? fromPhoto(photo, image.section) : image,
  );
}

/** La copertina è una sola: chi prende quel posto lo scambia con chi c'era. */
export function movePhoto(
  images: readonly ArticleImage[],
  pixabayId: number,
  section: number,
): ArticleImage[] {
  const moved = images.find((image) => image.pixabayId === pixabayId);
  if (!moved) return [...images];
  return inOrder(
    images.map((image) => {
      if (image === moved) return { ...image, section };
      if (section === COVER_SECTION && image.section === COVER_SECTION) {
        return { ...image, section: moved.section };
      }
      return image;
    }),
  );
}
