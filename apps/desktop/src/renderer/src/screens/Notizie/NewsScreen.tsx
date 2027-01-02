import {
  NEWS_SOURCE_INFO,
  NEWS_TOPICS,
  NEWS_TOPIC_LABELS,
  type NewsItem,
  type NewsTopic,
} from '@prisma-app/shared';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../../components/Button/Button';
import { Page } from '../../components/Page/Page';
import { useNews, useRefreshNews } from '../../hooks/useNews';
import { useNow } from '../../hooks/useNow';
import { errorMessage } from '../../services/api/client';
import {
  NEWS_VIEWS,
  countNews,
  filterNews,
  newsByDay,
  newsCooldown,
  newsSubtitle,
  type NewsView,
} from '../../services/news';
import { NewsCard } from './NewsCard';
import styles from './Notizie.module.css';

/** Notizie su AI e sviluppo dai feed ufficiali, con schede di studio dell'AI. */
export function NewsScreen() {
  const state = useNews();
  const refresh = useRefreshNews();
  const now = useNow(30_000);
  const [view, setView] = useState<NewsView>('tutte');
  const [topic, setTopic] = useState<NewsTopic | null>(null);
  const [query, setQuery] = useState('');
  const data = state.data;
  const items = data?.items ?? [];
  const wait = newsCooldown(data, now);
  const days = newsByDay(filterNews(items, { view, topic, query }), now);

  // La prima volta non c'è nulla da mostrare: si raccoglie subito, senza aspettare il giro orario.
  const neverRead = data?.checkedAt === null;
  const { mutate } = refresh;
  useEffect(() => {
    if (neverRead) mutate();
  }, [neverRead, mutate]);

  return (
    <Page
      title="Notizie"
      subtitle={newsSubtitle(data)}
      actions={
        <Button
          disabled={refresh.isPending || wait !== null}
          title={wait !== null ? `Di nuovo tra ${wait} min` : undefined}
          onClick={() => refresh.mutate()}
        >
          {refresh.isPending ? 'Leggo le fonti…' : 'Aggiorna'}
        </Button>
      }
    >
      <div className={styles.filters}>
        <div className={styles.chips} role="group" aria-label="Elenco">
          {NEWS_VIEWS.map(({ id, label }) => (
            <Chip key={id} on={view === id} onClick={() => setView(id)}>
              {label} <span className="mono">{countNews(items, id)}</span>
            </Chip>
          ))}
        </div>
        <div className={styles.chips} role="group" aria-label="Argomento">
          {NEWS_TOPICS.map((id) => (
            <Chip key={id} on={topic === id} onClick={() => setTopic(topic === id ? null : id)}>
              {NEWS_TOPIC_LABELS[id]}
            </Chip>
          ))}
        </div>
        <input
          type="search"
          className={styles.search}
          aria-label="Cerca nelle notizie"
          placeholder="Cerca"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>

      {(refresh.error ?? state.error) ? (
        <p role="alert" className={styles.error}>
          {errorMessage(refresh.error ?? state.error)}
        </p>
      ) : null}
      {data?.studyBlocked && (
        <p className={styles.note}>
          Per le schede di studio serve l’AI: <Link to="/impostazioni/ai">scegli il servizio</Link>.
        </p>
      )}

      {data && days.length === 0 && (
        <p className={styles.empty}>{emptyText(items, view, refresh.isPending || neverRead)}</p>
      )}
      {days.map((day) => (
        <section key={day.key} aria-label={day.label} className={styles.day}>
          <h2 className={styles.dayTitle}>{day.label}</h2>
          <div className={styles.list}>
            {day.items.map((item) => (
              <NewsCard key={item.id} item={item} canStudy={!data?.studyBlocked} />
            ))}
          </div>
        </section>
      ))}

      {data && data.failed.length > 0 && (
        <p className={styles.note}>
          Non hanno risposto all’ultima lettura:{' '}
          {data.failed.map(({ source }) => NEWS_SOURCE_INFO[source].label).join(', ')}.
        </p>
      )}
    </Page>
  );
}

function emptyText(items: readonly NewsItem[], view: NewsView, loading: boolean): string {
  if (loading) return 'Raccolgo le ultime notizie…';
  if (items.length === 0) return 'Nessuna notizia: riprova con «Aggiorna».';
  if (countNews(items, view) === 0) {
    return view === 'studiata'
      ? 'Ancora nessuna: quando hai finito con una notizia premi «Segna come studiata».'
      : 'Nessuna notizia messa da parte: premi «Salva» o «Studia» su quelle che ti interessano.';
  }
  return 'Nessuna notizia con questi filtri.';
}

function Chip(props: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={props.on}
      className={`${styles.chip} ${props.on ? styles.chipOn : ''}`}
      onClick={props.onClick}
    >
      {props.children}
    </button>
  );
}
