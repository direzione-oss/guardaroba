# Guardaroba — Web App Full-Stack Multi-Utente Self-Hosted

Web app mobile-first multi-utente per catalogare il guardaroba tramite foto/scansione guidata, generare abbinamenti **Intonati / Armonici** o **Moda / Editoriali** e condividere i propri look via link o **WhatsApp**, con PostgreSQL 16 e immagini salvati interamente sulla tua VPS.

## Funzionalità principali
- **Multi-utente sicuro**: autenticazione `scrypt` + JWT in cookie `HttpOnly`, isolamento rigoroso dei dati e delle immagini per `user_id`, rate limiting (`@fastify/rate-limit`) su auth/upload/AI, registrazione su invito opzionale (`INVITE_CODE`), quota per utente (`MAX_GARMENTS_PER_USER`, default 500) e cancellazione account con pulizia fisica dei file su disco.
- **Caricamento super comodo da cellulare**:
  - **Ponte QR Code ("Da cellulare")**: genera un QR Code / link temporaneo (anche inviabile su WhatsApp) che apre sul telefono una schermata dedicata con pulsanti grandi *Scatta foto capo* e *Carica dalla galleria (multiplo)* senza rifare login, con auto-tag immediato e sincronizzazione automatica sul PC.
  - **Scansione guidata** completa con upload multiplo, cattura sequenziale live, ritaglio rapido, rimozione sfondo opzionale (client o server `rembg`) e gestione duplicati.
- **Condivisione Outfit & WhatsApp**: ogni outfit salvato ha un `share_token` attivabile/revocabile per condividerlo via **WhatsApp**, **Copia link** o **Web Share** su pagina pubblica in sola lettura (`/share/:token`), esponendo solo le immagini dei capi inclusi in quell'outfit.
- **Motore di abbinamento & Calendario**: modalità *Intonato* e *Moda*, filtro occasione e temperatura/meteo, *Blocca capo*, *Anti-ripetizione*, feedback esplicito, *Gap Analysis* e *Calendario settimanale*.

---

## Sviluppo locale

Avvia un PostgreSQL locale (es. `docker compose up -d postgres`) e imposta `DATABASE_URL` in `.env`, poi:

```bash
npm install
npm --prefix server install
npm --prefix client install
npm run dev
```

I test end-to-end del backend usano PostgreSQL in-memory (`pg-mem`) e girano senza dipendenze esterne:
```bash
npm test
```

---

## Deploy su VPS con Docker Compose (PostgreSQL 16 + Caddy)

1. **Prepara le cartelle persistenti sulla VPS**:
   ```bash
   sudo mkdir -p /var/lib/wardrobe/pgdata /var/lib/wardrobe/uploads
   sudo chmod -R 750 /var/lib/wardrobe
   ```

2. **Configura `.env`**:
   ```bash
   cp .env.example .env
   openssl rand -hex 32   # usa il risultato per JWT_SECRET
   ```
   Imposta `POSTGRES_PASSWORD`, `DATABASE_URL`, `JWT_SECRET`, `APP_DOMAIN`, e opzionalmente `INVITE_CODE` (per limitare le registrazioni ad amici/familiari).

3. **Avvia lo stack**:
   ```bash
   docker compose up -d --build
   ```

4. **Verifica healthcheck**:
   ```bash
   curl -fsS https://<APP_DOMAIN>/api/health
   ```

---

## Deploy su Coolify (VPS `187.126.30.207` con PostgreSQL centrale)

1. **Crea il database `guardaroba`** sul container PostgreSQL centrale (`msdjhpmobh6gcfqg5pxmf7pq`):
   ```bash
   ssh root@187.126.30.207 "docker exec msdjhpmobh6gcfqg5pxmf7pq psql -U radarstudio -d postgres -c 'CREATE DATABASE guardaroba;'"
   ```
2. In **Coolify**, crea una nuova Application da GitHub con build pack **Dockerfile**, porta `3001` e dominio es. `https://guardaroba.187.126.30.207.sslip.io`.
3. Collega l'app alla rete Docker `coolify` e imposta le env:
   - `DATABASE_URL=postgresql://radarstudio:<PASSWORD>@msdjhpmobh6gcfqg5pxmf7pq:5432/guardaroba`
   - `JWT_SECRET=<chiave-32-byte-hex>`
   - `COOKIE_SECURE=true`
   - `INVITE_CODE=<opzionale>`
   - `MAX_GARMENTS_PER_USER=500`
   - `MAX_UPLOAD_MB=10`
4. Aggiungi un **Persistent Storage Volume**:
   - Source (host VPS): `/data/guardaroba/uploads`
   - Destination (container): `/var/lib/wardrobe/uploads`

Le migrazioni SQL PostgreSQL vengono applicate automaticamente e in modo idempotente al primo avvio del container.

---

## Backup automatico (PostgreSQL + Uploads)

```bash
# /usr/local/bin/backup-guardaroba.sh
#!/usr/bin/env bash
set -euo pipefail
STAMP=$(date +%Y%m%d-%H%M%S)
DEST="/var/backups/guardaroba"
mkdir -p "$DEST"

# Dump compresso del database PostgreSQL
docker exec guardaroba-postgres pg_dump -U guardaroba guardaroba | gzip > "$DEST/db-$STAMP.sql.gz"

# Archivio immagini uploads
tar -czf "$DEST/uploads-$STAMP.tar.gz" -C /var/lib/wardrobe uploads

# Retention 14 giorni
find "$DEST" -type f -mtime +14 -delete
```

*(Su Coolify con DB centrale sostituisci `guardaroba-postgres` con `msdjhpmobh6gcfqg5pxmf7pq` e `-U radarstudio`.)*
