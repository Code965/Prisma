import {
  ARTICLE_IMAGES_MAX,
  COVER_SECTION,
  articleSections,
  effectiveSection,
  type ArticleImage,
  type StockItem,
} from '@prisma-app/shared';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useArticlePhotos } from '../../hooks/useStudio';
import { useStockStatus } from '../../hooks/useVideo';
import { api } from '../../services/api/endpoints';
import { errorMessage } from '../../services/api/client';
import { addPhoto, freeSection, movePhoto, replacePhoto } from '../../services/article-images';
import styles from './ArticleImages.module.css';

interface ArticleImagesProps {
  body: string;
  images: readonly ArticleImage[];
  readOnly: boolean;
  picking: boolean;
  onPick: () => void;
  onChange: (images: ArticleImage[]) => void;
}

/** Cosa si sta cercando: la foto da sostituire, una in più, o niente. */
type Searching = { replace: number } | 'add' | null;

/** Copertina e foto dell'articolo: le sceglie l'AI da Pixabay, qui si cambiano, spostano e tolgono. */
export function ArticleImages(props: ArticleImagesProps) {
  const { body, images, readOnly, picking, onPick, onChange } = props;
  const [searching, setSearching] = useState<Searching>(null);
  const stock = useStockStatus();
  const { urls, ready } = useArticlePhotos(images);
  const sections = articleSections(body);
  const configured = stock.data?.configured ?? false;
  const locked = readOnly || picking;

  function choose(photo: StockItem) {
    onChange(
      searching === 'add' || searching === null
        ? addPhoto(images, photo, freeSection(images, sections.length))
        : replacePhoto(images, searching.replace, photo),
    );
    setSearching(null);
  }

  return (
    <section aria-label="Copertina e foto" className={styles.box}>
      <div className={styles.head}>
        <span className={styles.title}>Copertina e foto</span>
        {configured && !readOnly && (
          <button
            type="button"
            className={styles.link}
            disabled={picking || !body.trim()}
            onClick={onPick}
          >
            {picking ? 'Scelgo le foto…' : images.length > 0 ? 'Scegline altre' : 'Scegli le foto'}
          </button>
        )}
      </div>

      {stock.data && !configured && (
        <p className={styles.note}>
          Le foto arrivano da Pixabay: inserisci la tua chiave gratuita in{' '}
          <Link to="/impostazioni/video" className={styles.link}>
            Impostazioni › Strumenti video
          </Link>
          .
        </p>
      )}
      {configured && images.length === 0 && (
        <p className={styles.note}>L’articolo è senza foto: uscirebbe senza copertina.</p>
      )}

      {images.map((image) => {
        const photo = urls.get(image.pixabayId);
        const where = effectiveSection(image.section, Math.max(1, sections.length));
        return (
          <div key={image.pixabayId} className={styles.row}>
            {photo ? (
              <img className={styles.thumb} src={photo.previewUrl} alt="" />
            ) : (
              <span className={styles.thumb}>{ready ? 'Non più disponibile' : ''}</span>
            )}
            <div className={styles.fields}>
              <select
                aria-label="Posizione"
                className={styles.input}
                value={where}
                disabled={locked}
                onChange={(event) =>
                  onChange(movePhoto(images, image.pixabayId, Number(event.target.value)))
                }
              >
                <option value={COVER_SECTION}>Copertina</option>
                {sections.length === 0 && <option value={1}>In fondo al testo</option>}
                {sections.map((heading, index) => (
                  <option key={index} value={index + 1}>
                    Sotto «{heading}»
                  </option>
                ))}
              </select>
              <input
                aria-label="Descrizione della foto"
                className={styles.input}
                value={image.alt}
                maxLength={200}
                placeholder="Cosa si vede nella foto"
                readOnly={locked}
                onChange={(event) =>
                  onChange(
                    images.map((other) =>
                      other === image ? { ...other, alt: event.target.value } : other,
                    ),
                  )
                }
              />
              {!readOnly && (
                <div className={styles.actions}>
                  <button
                    type="button"
                    className={styles.link}
                    disabled={locked || !configured}
                    onClick={() => setSearching({ replace: image.pixabayId })}
                  >
                    Cambia
                  </button>
                  <button
                    type="button"
                    className={styles.link}
                    disabled={locked}
                    onClick={() => onChange(images.filter((other) => other !== image))}
                  >
                    Togli
                  </button>
                </div>
              )}
            </div>
          </div>
        );
      })}

      {configured && !readOnly && searching === null && images.length < ARTICLE_IMAGES_MAX && (
        <button
          type="button"
          className={styles.link}
          disabled={locked}
          onClick={() => setSearching('add')}
        >
          Aggiungi una foto
        </button>
      )}
      {searching !== null && !locked && (
        <PhotoSearch
          taken={images.map((image) => image.pixabayId)}
          onChoose={choose}
          onClose={() => setSearching(null)}
        />
      )}
    </section>
  );
}

interface PhotoSearchProps {
  taken: readonly number[];
  onChoose: (photo: StockItem) => void;
  onClose: () => void;
}

function PhotoSearch({ taken, onChoose, onClose }: PhotoSearchProps) {
  const [text, setText] = useState('');
  const search = useMutation({
    mutationFn: (q: string) =>
      api.stockSearch({ q, kind: 'image', orientation: 'horizontal', lang: 'it' }),
  });
  const ready = text.trim().length >= 2;
  const photos = (search.data?.items ?? []).filter((item) => !taken.includes(item.id));

  return (
    <div className={styles.search}>
      <form
        className={styles.searchBar}
        onSubmit={(event) => {
          event.preventDefault();
          if (ready) search.mutate(text.trim());
        }}
      >
        <input
          aria-label="Cerca una foto su Pixabay"
          className={styles.input}
          value={text}
          maxLength={100}
          autoFocus
          placeholder="Cerca su Pixabay, per esempio «scrivania portatile»"
          onChange={(event) => setText(event.target.value)}
        />
        <button type="submit" className={styles.link} disabled={!ready || search.isPending}>
          {search.isPending ? 'Cerco…' : 'Cerca'}
        </button>
        <button type="button" className={styles.link} onClick={onClose}>
          Chiudi
        </button>
      </form>
      {search.error ? (
        <p role="alert" className={styles.error}>
          {errorMessage(search.error)}
        </p>
      ) : search.isSuccess && photos.length === 0 ? (
        <p className={styles.note}>Nessuna foto trovata: prova con altre parole.</p>
      ) : null}
      {photos.length > 0 && (
        <div className={styles.results}>
          {photos.map((photo) => (
            <button
              key={photo.id}
              type="button"
              className={styles.result}
              title={`${photo.tags} · foto di ${photo.user} da Pixabay`}
              onClick={() => onChoose(photo)}
            >
              <img src={photo.previewUrl} alt={photo.tags} loading="lazy" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
