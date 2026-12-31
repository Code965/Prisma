import { useState, type FormEvent } from 'react';
import { Button } from '@renderer/components/Button/Button';
import { PrismaMark } from '@renderer/components/PrismaMark/PrismaMark';
import styles from './ConnectScreen.module.css';
import { connectWithLink, connectWithToken, connection } from './connection';

type Mode = 'qr' | 'incolla' | 'token';

/** Lettore di QR caricato solo quando serve. */
async function scanQr(): Promise<string> {
  const { CapacitorBarcodeScanner, CapacitorBarcodeScannerTypeHint } =
    await import('@capacitor/barcode-scanner');
  const { ScanResult } = await CapacitorBarcodeScanner.scanBarcode({
    hint: CapacitorBarcodeScannerTypeHint.QR_CODE,
    scanInstructions: 'Inquadra il QR mostrato da Prisma sul PC',
    cancelButtonAccessibilityLabel: 'Annulla',
  });
  return ScanResult;
}

/** Primo avvio: collega il telefono alla Prisma sul PC (o a un server Prisma). */
export function ConnectScreen({ onConnected }: { onConnected: () => void }) {
  const [mode, setMode] = useState<Mode>('qr');
  const [link, setLink] = useState('');
  const [address, setAddress] = useState('');
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      onConnected();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void run(() =>
      mode === 'token'
        ? connectWithToken(connection, address, token)
        : connectWithLink(connection, link),
    );
  }

  return (
    <main className={styles.page}>
      <PrismaMark size={64} />
      <h1 className={styles.title}>Collega Prisma al PC</h1>
      <ol className={styles.steps}>
        <li>Attiva Tailscale sul telefono, con lo stesso account del PC</li>
        <li>
          Sul PC apri Prisma in <strong>Impostazioni › Telefono</strong> e premi «Collega un
          telefono»
        </li>
        <li>Inquadra il QR</li>
      </ol>

      {mode === 'qr' ? (
        <Button
          size={40}
          className={styles.wide}
          disabled={busy}
          onClick={() => void run(async () => connectWithLink(connection, await scanQr()))}
        >
          {busy ? 'Collego…' : 'Inquadra il QR'}
        </Button>
      ) : (
        <form className={styles.form} onSubmit={submit}>
          {mode === 'incolla' ? (
            <label className={styles.field}>
              Collegamento copiato dal PC
              <input
                value={link}
                onChange={(event) => setLink(event.target.value)}
                placeholder="prisma://collega?…"
                autoCapitalize="none"
                autoComplete="off"
              />
            </label>
          ) : (
            <>
              <label className={styles.field}>
                Indirizzo del server Prisma
                <input
                  type="url"
                  value={address}
                  onChange={(event) => setAddress(event.target.value)}
                  placeholder="https://prisma.miodominio.it"
                  autoCapitalize="none"
                />
              </label>
              <label className={styles.field}>
                Token del server (API_TOKEN)
                <input
                  type="password"
                  value={token}
                  onChange={(event) => setToken(event.target.value)}
                  autoComplete="off"
                />
              </label>
            </>
          )}
          <Button type="submit" size={40} className={styles.wide} disabled={busy}>
            {busy ? 'Collego…' : 'Collega'}
          </Button>
        </form>
      )}
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}

      <div className={styles.others}>
        {(
          [
            ['qr', 'Inquadra il QR'],
            ['incolla', 'Incolla il collegamento'],
            ['token', 'Indirizzo e token'],
          ] as const
        )
          .filter(([id]) => id !== mode)
          .map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={styles.link}
              onClick={() => {
                setMode(id);
                setError(null);
              }}
            >
              {label}
            </button>
          ))}
      </div>
    </main>
  );
}
