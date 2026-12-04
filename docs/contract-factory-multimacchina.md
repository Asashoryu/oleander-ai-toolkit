# contract-factory su più macchine — disegno

Stato: disegno confermato dall'utente, niente ancora implementato.

## In breve
Ogni PC è un nodo autonomo. Su ogni nodo le factory accese si dichiarano in un registro; una portineria le raccoglie in un solo indirizzo; i nodi collegati tra loro si vedono e si comandano a vicenda. Telefono e altri dispositivi usano solo il browser, sulla rete Tailscale. Il visualizzatore non usa SSH.

## Pezzi
| Pezzo | Cosa fa |
|---|---|
| Factory | `build.py serve` per un progetto, come oggi, con i suoi flag (`--agents`, `--control`) |
| Registro | Cartella nello stato dell'utente (`~/.local/state/contract-factory/`), fuori dal repository: una voce per factory accesa. Una voce che non risponde viene tolta |
| Portineria | Una per PC, avviata dalla prima factory se manca. È l'unica esposta con `tailscale serve` (:8443). Chiede la password e inoltra al progetto scelto. Si chiude quando non resta nessuna factory |

## Pagina
- **Pannello laterale** come i workspace di Ovis: macchine e, sotto ognuna, i progetti con factory accesa. Un click cambia progetto senza cambiare indirizzo.
- Un progetto spento sparisce. Una macchina non raggiungibile resta in elenco come offline.
- **Impostazioni:** elenco delle macchine registrate, con link, stato, e i pulsanti per inserire la password e scollegare.

## Collegare due macchine
1. Sul PC 1, nelle impostazioni, si incolla il link Tailscale del PC 2 e si scrive la **password del PC 2**.
2. Se è giusta, il PC 2 rilascia al PC 1 una chiave lunga e casuale. La password non viene salvata. Ora 1 entra in 2.
3. Sul PC 2 compare da sola la voce del PC 1, **in attesa di password**. 2 non vede ancora nulla di 1.
4. Quando sul PC 2 si scrive la **password del PC 1**, il PC 1 rilascia la sua chiave: l'accesso è bidirezionale.

| Stato della voce | Significato |
|---|---|
| In attesa di password | Quella macchina entra qui; da qui non si entra ancora in lei |
| Collegata | Accesso nei due versi |
| Solo in uscita | Da qui si entra in lei; lei non ha ancora inserito la password di questa |
| Offline | Non raggiungibile (PC spento o nessuna factory aperta) |

La voce in attesa nasce **solo** da un collegamento tra macchine fatto dalle impostazioni, dopo una password giusta. Un telefono o un browser che fa il login non crea voci.

**Scollega** annulla le chiavi nei due versi. Se l'altra macchina è offline, qui l'accesso si chiude subito e lei viene avvisata quando torna.

## Cosa vede chi entra
Con la password di un nodo si vedono e si gestiscono le sue sessioni e quelle dei nodi in cui quel nodo può entrare. Il nodo inoltra le richieste. Nessuna catena: si inoltra solo verso nodi collegati direttamente, e un nodo chiede agli altri solo i loro dati locali.

Un progetto acceso senza `--control` si può solo guardare, anche da remoto.

## Sicurezza
- Solo dentro la tailnet, cifrata. Restano i controlli di oggi (`access.py`): oggi è ammesso solo l'account Tailscale proprietario della macchina.
- La password di un nodo apre anche ciò che quel nodo raggiunge: per collegare macchine serve una password lunga.
- Chiavi diverse per ogni coppia e per ogni verso, salvate con permessi solo per l'utente, revocabili.
- Tentativi di password limitati, come oggi.
- Registro dei comandi inviati: quando, da quale macchina, a quale sessione.

## Decisioni confermate
- **Pannello:** per ogni progetto gli agenti con il loro stato: lavora, aspetta te, ha finito.
- **Avvisi:** un `!` nel pannello quando un agente di un'altra macchina aspetta risposta.
- **Nome delle macchine:** quello di Tailscale, modificabile nelle impostazioni.
- **Password:** almeno 10 caratteri per collegare macchine. Cambiarla annulla le chiavi rilasciate, cioè i collegamenti che davano accesso a quel PC.
- **Account:** solo macchine dell'account Tailscale proprietario.
- **Versioni diverse tra PC:** avviso, e funzioni non compatibili disattivate.

## Fuori da questo disegno
- Accendere a distanza una factory spenta: non trattato per ora.

## Non verificato
- Che la pagina di oggi funzioni inoltrata sotto un percorso della portineria.
- Windows: parti del visualizzatore leggono `/proc`.

## Passi
1. Registro delle factory accese.
2. Portineria con login e pannello dei progetti della macchina.
3. Impostazioni e collegamento in un verso, con stato raggiungibile/offline.
4. Voce in attesa e accesso bidirezionale; scollega.
5. Visualizzazione e comandi sulle sessioni remote, con registro dei comandi.

Ogni passo si prova prima di passare al successivo.
