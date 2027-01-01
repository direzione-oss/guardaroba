import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { newDb } from 'pg-mem';
import sharp from 'sharp';
import { buildApp } from './app.js';
import type { DbClient, DbPool } from './db/connection.js';

function createInMemoryPgPool(): DbPool {
  const mem = newDb({ autoCreateForeignKeyIndices: true });
  const pgAdapter = mem.adapters.createPg();
  const pool = new pgAdapter.Pool();

  return {
    query(text, params) {
      return pool.query(text, params);
    },
    async withTransaction<T>(fn: (client: DbClient) => Promise<T>): Promise<T> {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const res = await fn(client);
        await client.query('COMMIT');
        return res;
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    },
    async close() {
      await pool.end();
    },
  };
}

async function createSamplePng(r: number, g: number, b: number): Promise<Buffer> {
  return sharp({
    create: {
      width: 120,
      height: 120,
      channels: 3,
      background: { r, g, b },
    },
  })
    .png()
    .toBuffer();
}

function buildMultipart(
  fields: Record<string, string>,
  file: { name: string; filename: string; contentType: string; data: Buffer }
) {
  const boundary = '----GuardarobaTestBoundary7MA4YWxkTrZu0gW';
  const chunks: Buffer[] = [];

  for (const [key, val] of Object.entries(fields)) {
    chunks.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${key}"\r\n\r\n${val}\r\n`
      )
    );
  }

  chunks.push(
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="${file.name}"; filename="${file.filename}"\r\nContent-Type: ${file.contentType}\r\n\r\n`
    )
  );
  chunks.push(file.data);
  chunks.push(Buffer.from(`\r\n--${boundary}--\r\n`));

  return {
    payload: Buffer.concat(chunks),
    contentType: `multipart/form-data; boundary=${boundary}`,
  };
}

function extractCookie(res: { headers: Record<string, unknown> }): string {
  const setCookie = res.headers['set-cookie'];
  const first = Array.isArray(setCookie) ? setCookie[0] : String(setCookie || '');
  return first.split(';')[0];
}

describe('Guardaroba Multi-User PostgreSQL API end-to-end', () => {
  it('verifica invito, quote, isolamento, condivisione share_token, upload QR mobile e delete account', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'guardaroba-pg-test-'));
    const memPool = createInMemoryPgPool();
    const { app } = await buildApp(
      {
        nodeEnv: 'test',
        uploadDir: tmpDir,
        cookieSecure: false,
        jwtSecret: 'test-secret-key-for-unit-tests-123456',
        inviteCode: 'AMICI2027',
        maxGarmentsPerUser: 5,
        superAdminEmail: 'alice@example.com',
      },
      memPool
    );

    try {
      // 1. Healthcheck espone PostgreSQL, inviteRequired e maxGarmentsPerUser
      const health = await app.inject({ method: 'GET', url: '/api/health' });
      assert.equal(health.statusCode, 200);
      assert.equal(health.json().database, 'postgresql');
      assert.equal(health.json().features.inviteRequired, true);
      assert.equal(health.json().features.maxGarmentsPerUser, 5);

      // 2. Registrazione bloccata senza codice invito corretto (per utente non-superadmin)
      const regFail = await app.inject({
        method: 'POST',
        url: '/api/auth/register',
        payload: {
          email: 'intruso@example.com',
          password: 'password123',
          name: 'Intruso',
          inviteCode: 'SBAGLIATO',
        },
      });
      assert.equal(regFail.statusCode, 403);

      // Registrazione con codice invito valido
      const regA = await app.inject({
        method: 'POST',
        url: '/api/auth/register',
        payload: {
          email: 'alice@example.com',
          password: 'password123',
          name: 'Alice',
          inviteCode: 'AMICI2027',
        },
      });
      assert.equal(regA.statusCode, 201);
      const userAId = regA.json().user.id;
      const cookieA = extractCookie(regA);

      const regB = await app.inject({
        method: 'POST',
        url: '/api/auth/register',
        payload: {
          email: 'bob@example.com',
          password: 'password123',
          name: 'Bob',
          inviteCode: 'AMICI2027',
        },
      });
      assert.equal(regB.statusCode, 201);
      const userBId = regB.json().user.id;
      const cookieB = extractCookie(regB);

      // 2b. Verifica accesso SuperAdmin: Alice sì, Bob 403
      const adminDenied = await app.inject({
        method: 'GET',
        url: '/api/admin/overview',
        headers: { cookie: cookieB },
      });
      assert.equal(adminDenied.statusCode, 403);

      const adminOk = await app.inject({
        method: 'GET',
        url: '/api/admin/overview',
        headers: { cookie: cookieA },
      });
      assert.equal(adminOk.statusCode, 200);
      assert.equal(adminOk.json().stats.totalUsers, 2);

      // Revoca sessioni Bob -> il vecchio cookieB viene subito invalidato (401)
      const revokeBob = await app.inject({
        method: 'PATCH',
        url: `/api/admin/users/${userBId}`,
        headers: { cookie: cookieA },
        payload: { revokeSessions: true },
      });
      assert.equal(revokeBob.statusCode, 200);

      const bobAfterRevoke = await app.inject({
        method: 'GET',
        url: '/api/auth/me',
        headers: { cookie: cookieB },
      });
      assert.equal(bobAfterRevoke.statusCode, 401);

      // Bob rifà login e ottiene nuovo cookie valido
      const loginB = await app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { email: 'bob@example.com', password: 'password123' },
      });
      assert.equal(loginB.statusCode, 200);
      const cookieB2 = extractCookie(loginB);

      // 3. Upload 4 capi per Alice
      const garmentsToUpload = [
        { title: 'Camicia Bianca', category: 'shirt', formality: '4', rgb: [245, 245, 245] as const },
        { title: 'Pantaloni Blu Navy', category: 'trousers', formality: '4', rgb: [28, 42, 74] as const },
        { title: 'Blazer Cammello', category: 'outerwear', formality: '4', rgb: [193, 154, 107] as const },
        { title: 'Sneakers Bianche', category: 'shoes', formality: '2', rgb: [240, 240, 240] as const },
      ];

      const createdIds: string[] = [];
      for (const item of garmentsToUpload) {
        const png = await createSamplePng(item.rgb[0], item.rgb[1], item.rgb[2]);
        const mp = buildMultipart(
          { title: item.title, category: item.category, formality: item.formality },
          { name: 'file', filename: 'photo.png', contentType: 'image/png', data: png }
        );
        const res = await app.inject({
          method: 'POST',
          url: '/api/garments',
          headers: { cookie: cookieA, 'content-type': mp.contentType },
          payload: mp.payload,
        });
        assert.equal(res.statusCode, 201);
        createdIds.push(res.json().garment.id);
      }

      // 4. Ponte upload da cellulare via QR (carica il 5° capo senza cookie!)
      const sessionRes = await app.inject({
        method: 'POST',
        url: '/api/mobile-upload/session',
        headers: { cookie: cookieA },
      });
      assert.equal(sessionRes.statusCode, 201);
      const mobileToken = sessionRes.json().token;

      const checkMobile = await app.inject({
        method: 'GET',
        url: `/api/mobile-upload/${mobileToken}`,
      });
      assert.equal(checkMobile.statusCode, 200);
      assert.equal(checkMobile.json().valid, true);

      const png5 = await createSamplePng(40, 40, 40);
      const mp5 = buildMultipart(
        {},
        { name: 'file', filename: 'cintura-nera.png', contentType: 'image/png', data: png5 }
      );
      const mobileUploadRes = await app.inject({
        method: 'POST',
        url: `/api/mobile-upload/${mobileToken}/upload`,
        headers: { 'content-type': mp5.contentType },
        payload: mp5.payload,
      });
      assert.equal(mobileUploadRes.statusCode, 201);
      const fifthGarmentId = mobileUploadRes.json().garment.id;

      // 5. Verifica quota: il 6° capo supera MAX_GARMENTS_PER_USER=5 -> 403!
      const mp6 = buildMultipart(
        { title: 'Extra', category: 'top' },
        { name: 'file', filename: 'extra.png', contentType: 'image/png', data: png5 }
      );
      const quotaFail = await app.inject({
        method: 'POST',
        url: '/api/garments',
        headers: { cookie: cookieA, 'content-type': mp6.contentType },
        payload: mp6.payload,
      });
      assert.equal(quotaFail.statusCode, 403);

      // 6. Isolamento media tra Alice e Bob
      const mediaB = await app.inject({
        method: 'GET',
        url: `/api/media/${createdIds[0]}/thumb`,
        headers: { cookie: cookieB2 },
      });
      assert.equal(mediaB.statusCode, 404);

      // 7. Salva outfit e condividi via share_token
      const saveRes = await app.inject({
        method: 'POST',
        url: '/api/outfits',
        headers: { cookie: cookieA },
        payload: {
          name: 'Look Ufficio Smart',
          mode: 'intonato',
          occasion: 'ufficio',
          score: 91,
          explanation: 'Neutri bilanciati.',
          items: [
            { garmentId: createdIds[0], slot: 'shirt' },
            { garmentId: createdIds[1], slot: 'trousers' },
          ],
        },
      });
      assert.equal(saveRes.statusCode, 201);
      const outfitId = saveRes.json().outfit.id;

      const shareRes = await app.inject({
        method: 'POST',
        url: `/api/outfits/${outfitId}/share`,
        headers: { cookie: cookieA },
      });
      assert.equal(shareRes.statusCode, 200);
      const shareToken = shareRes.json().shareToken;
      assert.ok(shareToken);

      // Accesso pubblico in sola lettura all'outfit condiviso (senza cookie!)
      const pubRes = await app.inject({
        method: 'GET',
        url: `/api/shared/${shareToken}`,
      });
      assert.equal(pubRes.statusCode, 200);
      assert.equal(pubRes.json().outfit.name, 'Look Ufficio Smart');
      assert.equal(pubRes.json().outfit.items.length, 2);

      // Media dell'outfit condiviso accessibile, ma capo NON nell'outfit -> 404
      const pubImgOk = await app.inject({
        method: 'GET',
        url: `/api/shared/${shareToken}/media/${createdIds[0]}`,
      });
      assert.equal(pubImgOk.statusCode, 200);

      const pubImgForbidden = await app.inject({
        method: 'GET',
        url: `/api/shared/${shareToken}/media/${fifthGarmentId}`,
      });
      assert.equal(pubImgForbidden.statusCode, 404);

      // Revoca condivisione
      const revokeRes = await app.inject({
        method: 'DELETE',
        url: `/api/outfits/${outfitId}/share`,
        headers: { cookie: cookieA },
      });
      assert.equal(revokeRes.statusCode, 200);

      const pubAfterRevoke = await app.inject({
        method: 'GET',
        url: `/api/shared/${shareToken}`,
      });
      assert.equal(pubAfterRevoke.statusCode, 404);

      // 8. Cancellazione account + verifica pulizia fisica file su disco
      const userUploadDir = path.join(tmpDir, userAId);
      const filesBefore = await fs.readdir(userUploadDir);
      assert.ok(filesBefore.length > 0);

      const delFail = await app.inject({
        method: 'DELETE',
        url: '/api/auth/account',
        headers: { cookie: cookieA },
        payload: { password: 'wrongpassword' },
      });
      assert.equal(delFail.statusCode, 401);

      const delOk = await app.inject({
        method: 'DELETE',
        url: '/api/auth/account',
        headers: { cookie: cookieA },
        payload: { password: 'password123' },
      });
      assert.equal(delOk.statusCode, 200);

      await assert.rejects(() => fs.access(userUploadDir));
    } finally {
      await app.close();
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});
