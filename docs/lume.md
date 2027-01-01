# Collegare Lume a Prisma

Lume può preparare i contenuti in Prisma con gli strumenti MCP esposti dall'app desktop. **Approvare, programmare,
pubblicare ed eliminare restano all'utente**: per quelle azioni non esiste nessuno strumento.

| Strumento            | Cosa fa                                                          | Conferma in Lume |
| -------------------- | ---------------------------------------------------------------- | ---------------- |
| `stato_prisma`       | idee e bozze per stato, prossime uscite, errori, lavori in corso | no               |
| `elenco_idee`        | idee salvate                                                     | no               |
| `elenco_contenuti`   | contenuti con lo stato di ogni bozza                             | no               |
| `leggi_contenuto`    | testi completi delle bozze                                       | no               |
| `crea_idea`          | salva un'idea                                                    | sì               |
| `genera_bozze`       | fa scrivere le bozze all'AI scelta in Prisma                     | sì               |
| `modifica_bozza`     | fa correggere una bozza non ancora approvata                     | sì               |
| `scegli_foto`        | sceglie da Pixabay copertina e foto di un articolo del blog      | sì               |
| `manda_in_revisione` | segna una bozza come da approvare                                | sì               |

## In Prisma

Impostazioni › Lume: accendere «Collega Lume», poi «Copia la chiave per Lume». L'ingresso è
`http://127.0.0.1:47618/mcp`: ascolta solo su questo computer, vuole la chiave e non dà accesso ad altre rotte.
Funziona mentre Prisma è aperta o in background.

## Lume su un altro computer

Con Tailscale si espone solo questo ingresso, mai altre porte. Esempio sulla porta 8443:

```powershell
tailscale serve --bg --https=8443 --set-path /prisma http://127.0.0.1:47618/mcp
```

`tailscale serve --https=8443 --set-path /prisma off` lo chiude. Se la rete ha regole di accesso, serve il permesso dal
computer di Lume a questo sulla porta 8443.

## In Lume

Impostazioni → Strumenti MCP → Aggiungi server: tipo «Indirizzo web», indirizzo
`https://<nome-del-pc>.<tailnet>.ts.net:8443/prisma` (oppure quello locale se Lume gira sullo stesso computer), e nelle
intestazioni la riga copiata da Prisma.
