import { useState } from 'react';
import { encode } from 'uqr';
import type { MobileStatus } from '../../../../main/ipc-contract';
import { Button } from '../../components/Button/Button';
import { useMobileAccess, useMobileAccessActions } from '../../hooks/useMobileAccess';
import { useNow } from '../../hooks/useNow';
import { errorMessage } from '../../services/api/client';
import { openExternal } from '../../services/external';
import styles from './Impostazioni.module.css';

const seen = new Intl.DateTimeFormat('it-IT', {
  timeZone: 'Europe/Rome',
  dateStyle: 'medium',
  timeStyle: 'short',
});

/** Telefoni collegati a questa Prisma: accesso con Tailscale, QR e revoca. */
export function MobileAccessSection() {
  const actions = useMobileAccessActions();
  /** Telefoni collegati quando si è mostrato il QR: se crescono, il collegamento è riuscito. */
  const [before, setBefore] = useState<number | null>(null);
  const access = useMobileAccess(before !== null || Boolean(actions.setEnabled.data?.consentUrl));
  const now = useNow(1_000);
  const status = access.data;
  if (!status) return null;

  const pairing = actions.pair.data;
  const waiting = before !== null && status.devices.length <= before;
  const showQr = pairing && waiting && pairing.expiresAt > now.getTime();
  const error = actions.setEnabled.error ?? actions.pair.error ?? actions.remove.error;

  return (
    <section aria-labelledby="h-telefono" className={styles.section}>
      <div className={styles.sectionHead}>
        <h2 id="h-telefono" className={styles.sectionTitle}>
          Telefono
        </h2>
        <span className={styles.sectionHint}>
          Usa Prisma dall’app Android con gli stessi contenuti di questo PC, anche fuori casa
        </span>
      </div>
      {!status.available ? (
        <p className={styles.sectionHint}>
          I dati stanno su un server remoto: nell’app Android scegli «Indirizzo e token» e usa
          quelli del server.
        </p>
      ) : (
        <>
          <TailscaleNote status={status} />
          <div className={styles.buttons}>
            {status.address ? (
              <Button
                disabled={actions.pair.isPending}
                onClick={() => {
                  setBefore(status.devices.length);
                  actions.pair.mutate();
                }}
              >
                {showQr ? 'Nuovo QR' : 'Collega un telefono'}
              </Button>
            ) : (
              <Button
                disabled={status.tailscale !== 'pronto' || actions.setEnabled.isPending}
                onClick={() => actions.setEnabled.mutate(true)}
              >
                {actions.setEnabled.isPending ? 'Attivo…' : 'Attiva l’accesso'}
              </Button>
            )}
            {status.enabled && (
              <Button
                variant="secondary"
                disabled={actions.setEnabled.isPending}
                onClick={() => {
                  setBefore(null);
                  actions.setEnabled.mutate(false);
                }}
              >
                Spegni l’accesso
              </Button>
            )}
          </div>
          {showQr && (
            <div className={styles.qrRow}>
              <QrCode text={pairing.link} />
              <div className={styles.accountText}>
                <span className={styles.accountName}>Inquadra il QR dall’app Prisma</span>
                <span className={styles.sectionHint}>
                  Sul telefono deve essere attivo Tailscale con lo stesso account. Il codice vale
                  una volta e scade tra {Math.ceil((pairing.expiresAt - now.getTime()) / 60_000)}{' '}
                  min.
                </span>
                <span>
                  <button
                    type="button"
                    className={styles.inlineLink}
                    onClick={() => void navigator.clipboard.writeText(pairing.link)}
                  >
                    Copia il collegamento
                  </button>
                </span>
              </div>
            </div>
          )}
          {before !== null && !waiting && <p className={styles.ok}>Telefono collegato</p>}
          {status.devices.map((device) => (
            <div key={device.id} className={styles.accountRow}>
              <div className={styles.accountText}>
                <span className={styles.accountName}>{device.name}</span>
                <span className={styles.accountStatus}>
                  Ultimo uso: {seen.format(device.lastSeenAt ?? device.createdAt)}
                </span>
              </div>
              <Button
                variant="secondary"
                size={32}
                disabled={actions.remove.isPending}
                onClick={() => {
                  if (window.confirm(`Scollegare «${device.name}»? Non potrà più usare Prisma.`)) {
                    setBefore(null);
                    actions.remove.mutate(device.id);
                  }
                }}
              >
                Scollega
              </Button>
            </div>
          ))}
        </>
      )}
      {status.problem || error ? (
        <p role="alert" className={styles.error}>
          {error ? errorMessage(error) : status.problem}
        </p>
      ) : null}
    </section>
  );
}

function TailscaleNote({ status }: { status: MobileStatus }) {
  if (status.tailscale === 'assente') {
    return (
      <p className={styles.sectionHint}>
        Serve Tailscale (gratuito per uso personale) sul PC e sul telefono.{' '}
        <button
          type="button"
          className={styles.inlineLink}
          onClick={() => void openExternal('https://tailscale.com/download')}
        >
          Scarica Tailscale
        </button>
      </p>
    );
  }
  if (status.tailscale === 'spento') {
    return <p className={styles.sectionHint}>Tailscale è spento: apri Tailscale e accedi.</p>;
  }
  if (status.consentUrl) {
    const url = status.consentUrl;
    return (
      <p className={styles.sectionHint}>
        Manca un passo: attiva l’https della tua rete Tailscale, poi premi di nuovo «Attiva
        l’accesso».{' '}
        <button type="button" className={styles.inlineLink} onClick={() => void openExternal(url)}>
          Apri la pagina di Tailscale
        </button>
      </p>
    );
  }
  return (
    <p className={styles.sectionHint}>
      {status.address
        ? `Attivo su ${status.address}, solo per i dispositivi della tua rete Tailscale`
        : 'Prisma resta chiusa verso internet: la vedono solo i tuoi dispositivi Tailscale. Il certificato https rende pubblico il nome del PC in un registro dei certificati.'}
    </p>
  );
}

/** QR come SVG: moduli neri su bianco in entrambi i temi, altrimenti molte fotocamere non lo leggono. */
function QrCode({ text }: { text: string }) {
  const { data, size } = encode(text, { border: 2 });
  const path = data
    .flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : '')))
    .join('');
  return (
    <svg
      role="img"
      aria-label="QR per collegare il telefono"
      viewBox={`0 0 ${size} ${size}`}
      width={220}
      height={220}
      shapeRendering="crispEdges"
    >
      <rect width={size} height={size} fill="white" />
      <path d={path} fill="black" />
    </svg>
  );
}
