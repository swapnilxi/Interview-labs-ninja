/**
 * fe-apis/verify/index.ts
 *
 * Certificate Verification API (Next.js-API twin of backend/modules/verify/router.py):
 * - Public: list companies, get company profile, check if a serial no. is valid
 * - Admin (users:manage): create/update/delete company profiles, list all serial numbers,
 *   add/bulk-add/update/delete serial numbers
 *
 * Seeds `HireExpert.pro` as the first company on schema initialization.
 */

import { NextResponse } from 'next/server';
import { withTodoDb, HttpError, type TodoDb } from '../todo/_shared';
import { getUserFromAuthHeader } from '../_shared/db';

const DEFAULT_PERMISSIONS: Record<string, string[]> = {
  editor: ['ai_lms:edit'],
  instructor: ['ai_lms:edit'],
  admin: ['ai_lms:edit', 'users:manage', 'users:delete'],
  superadmin: ['ai_lms:edit', 'users:manage', 'users:delete'],
};

export interface VerifyCompany {
  id: number;
  slug: string;
  name: string;
  description: string;
  website: string;
  created_by: number | null;
  created_at: string;
  updated_at: string;
  certificate_count?: number;
}

export interface VerifyCertificate {
  id: number;
  company_id: number;
  serial_no: string;
  holder_name: string;
  title: string;
  issued_at: string;
  status: 'valid' | 'revoked';
  created_by: number | null;
  created_at: string;
}

function ensureVerifySchema(db: TodoDb) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS verify_companies (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      website TEXT NOT NULL DEFAULT '',
      created_by INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);
  db.exec(`
    CREATE TABLE IF NOT EXISTS verify_certificates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company_id INTEGER NOT NULL REFERENCES verify_companies(id) ON DELETE CASCADE,
      serial_no TEXT NOT NULL,
      holder_name TEXT NOT NULL DEFAULT '',
      title TEXT NOT NULL DEFAULT '',
      issued_at TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'valid',
      created_by INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(company_id, serial_no)
    )
  `);
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_verify_cert_lookup
    ON verify_certificates(company_id, LOWER(serial_no))
  `);

  // Seed first company: HireExpert.pro (slug: hireexpert) (idempotent)
  let hireExpert = db.get<{ id: number; slug: string }>(
    "SELECT id, slug FROM verify_companies WHERE LOWER(slug) IN ('hireexpert', 'hireexpert.pro') OR LOWER(name) = 'hireexpert.pro'"
  );
  if (!hireExpert) {
    const res = db.run(
      `INSERT INTO verify_companies (slug, name, description, website)
       VALUES (?, ?, ?, ?)`,
      'hireexpert',
      'HireExpert.pro',
      'Official certificate verification portal for HireExpert.pro.',
      'https://hireexpert.pro'
    );
    hireExpert = { id: Number(res.lastInsertRowid), slug: 'hireexpert' };
  } else if (hireExpert.slug !== 'hireexpert') {
    db.run(
      "UPDATE verify_companies SET slug = 'hireexpert', name = 'HireExpert.pro' WHERE id = ?",
      hireExpert.id
    );
  }

  // Seed first certificate for HireExpert.pro (idempotent)
  const existingCert = db.get<{ id: number }>(
    "SELECT id FROM verify_certificates WHERE company_id = ? AND LOWER(TRIM(serial_no)) = LOWER('HEP/ITP/2026/07/001')",
    hireExpert.id
  );
  if (!existingCert) {
    db.run(
      `INSERT INTO verify_certificates (company_id, serial_no, holder_name, title, issued_at, status)
       VALUES (?, ?, '', '', '', 'valid')`,
      hireExpert.id,
      'HEP/ITP/2026/07/001'
    );
  }
}

function withVerifyDb<T>(fn: (db: TodoDb) => T): T {
  return withTodoDb((db) => {
    ensureVerifySchema(db);
    return fn(db);
  });
}

function resolveOptionalAdmin(req: Request, db: TodoDb): { userId: number; isAdmin: boolean } | null {
  const user = getUserFromAuthHeader(req.headers.get('authorization'));
  if (!user) return null;

  const statusRow = db.get<{ status?: string }>('SELECT status FROM users WHERE id = ?', user.id);
  if (statusRow?.status && statusRow.status !== 'approved') return null;

  const override = db.get<{ allowed: number }>(
    "SELECT allowed FROM user_permissions WHERE user_id = ? AND permission = 'users:manage'",
    user.id
  );
  const isAdmin = override
    ? override.allowed !== 0
    : (DEFAULT_PERMISSIONS[user.role] ?? []).includes('users:manage');

  return { userId: user.id, isAdmin };
}

function requireAdmin(req: Request, db: TodoDb): number {
  const user = getUserFromAuthHeader(req.headers.get('authorization'));
  if (!user) throw new HttpError(401, 'Log in required.');

  const statusRow = db.get<{ status?: string }>('SELECT status FROM users WHERE id = ?', user.id);
  if (statusRow?.status && statusRow.status !== 'approved') {
    throw new HttpError(403, 'Your account is not approved.');
  }

  const override = db.get<{ allowed: number }>(
    "SELECT allowed FROM user_permissions WHERE user_id = ? AND permission = 'users:manage'",
    user.id
  );
  const isAdmin = override
    ? override.allowed !== 0
    : (DEFAULT_PERMISSIONS[user.role] ?? []).includes('users:manage');

  if (!isAdmin) {
    throw new HttpError(403, 'Admin permission required.');
  }
  return user.id;
}

function sanitizeSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9._-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function findCompanyBySlug(db: TodoDb, slug: string): VerifyCompany | undefined {
  const clean = decodeURIComponent(slug).trim();
  return db.get<VerifyCompany>(
    `SELECT id, slug, name, description, website, created_by, created_at, updated_at
     FROM verify_companies
     WHERE LOWER(slug) = LOWER(?) OR LOWER(name) = LOWER(?)`,
    clean,
    clean
  );
}

async function readJsonBody(req: Request): Promise<Record<string, any>> {
  try {
    const body = await req.json();
    return body && typeof body === 'object' ? body : {};
  } catch {
    return {};
  }
}

export async function handleVerify(req: Request, segments: string[]): Promise<NextResponse> {
  try {
    const method = req.method.toUpperCase();
    const url = new URL(req.url);

    // /api/verify/companies
    if (segments.length === 1 && segments[0] === 'companies') {
      if (method === 'GET') {
        const companies = withVerifyDb((db) => {
          const auth = resolveOptionalAdmin(req, db);
          if (auth?.isAdmin) {
            return db.all<VerifyCompany>(
              `SELECT c.id, c.slug, c.name, c.description, c.website, c.created_by, c.created_at, c.updated_at,
                      (SELECT COUNT(*) FROM verify_certificates vc WHERE vc.company_id = c.id) AS certificate_count
               FROM verify_companies c
               ORDER BY c.id ASC`
            );
          }
          return db.all<VerifyCompany>(
            `SELECT id, slug, name, description, website, created_at, updated_at
             FROM verify_companies
             ORDER BY id ASC`
          );
        });
        return NextResponse.json({ companies });
      }

      if (method === 'POST') {
        const body = await readJsonBody(req);
        const name = String(body.name ?? '').trim();
        if (!name) throw new HttpError(400, 'Company name is required.');

        const slug = sanitizeSlug(String(body.slug ?? name));
        if (!slug) throw new HttpError(400, 'Valid company slug is required.');

        const description = String(body.description ?? '').trim();
        const website = String(body.website ?? '').trim();

        const created = withVerifyDb((db) => {
          const adminId = requireAdmin(req, db);
          const dup = db.get<{ id: number }>(
            'SELECT id FROM verify_companies WHERE LOWER(slug) = LOWER(?)',
            slug
          );
          if (dup) throw new HttpError(409, `Company "${slug}" already exists.`);

          const res = db.run(
            `INSERT INTO verify_companies (slug, name, description, website, created_by)
             VALUES (?, ?, ?, ?, ?)`,
            slug,
            name,
            description,
            website,
            adminId
          );
          return db.get<VerifyCompany>(
            'SELECT id, slug, name, description, website, created_by, created_at, updated_at FROM verify_companies WHERE id = ?',
            res.lastInsertRowid
          );
        });
        return NextResponse.json({ company: created }, { status: 201 });
      }
    }

    // /api/verify/companies/:slug
    if (segments.length === 2 && segments[0] === 'companies') {
      const slug = segments[1];

      if (method === 'GET') {
        const company = withVerifyDb((db) => {
          const found = findCompanyBySlug(db, slug);
          if (!found) throw new HttpError(404, 'Company not found.');
          return {
            id: found.id,
            slug: found.slug,
            name: found.name,
            description: found.description,
            website: found.website,
            created_at: found.created_at,
            updated_at: found.updated_at,
          };
        });
        return NextResponse.json({ company });
      }

      if (method === 'PATCH') {
        const body = await readJsonBody(req);
        const updated = withVerifyDb((db) => {
          requireAdmin(req, db);
          const found = findCompanyBySlug(db, slug);
          if (!found) throw new HttpError(404, 'Company not found.');

          const nextName = body.name !== undefined ? String(body.name).trim() : found.name;
          if (!nextName) throw new HttpError(400, 'Company name cannot be empty.');
          const nextDesc = body.description !== undefined ? String(body.description).trim() : found.description;
          const nextSite = body.website !== undefined ? String(body.website).trim() : found.website;

          db.run(
            `UPDATE verify_companies
             SET name = ?, description = ?, website = ?, updated_at = datetime('now')
             WHERE id = ?`,
            nextName,
            nextDesc,
            nextSite,
            found.id
          );
          return findCompanyBySlug(db, found.slug);
        });
        return NextResponse.json({ company: updated });
      }

      if (method === 'DELETE') {
        withVerifyDb((db) => {
          requireAdmin(req, db);
          const found = findCompanyBySlug(db, slug);
          if (!found) throw new HttpError(404, 'Company not found.');
          db.run('DELETE FROM verify_companies WHERE id = ?', found.id);
        });
        return NextResponse.json({ ok: true });
      }
    }

    // /api/verify/companies/:slug/check
    if (segments.length === 3 && segments[0] === 'companies' && segments[2] === 'check') {
      const slug = segments[1];
      let serialNo = '';
      if (method === 'GET') {
        serialNo = (url.searchParams.get('sno') || url.searchParams.get('serial_no') || '').trim();
      } else if (method === 'POST') {
        const body = await readJsonBody(req);
        serialNo = String(body.serial_no ?? body.sno ?? '').trim();
      } else {
        throw new HttpError(405, 'Method not allowed');
      }

      if (!serialNo) throw new HttpError(400, 'Please enter a serial number.');

      const result = withVerifyDb((db) => {
        const company = findCompanyBySlug(db, slug);
        if (!company) throw new HttpError(404, 'Company not found.');

        const cert = db.get<VerifyCertificate>(
          `SELECT id, serial_no, holder_name, title, issued_at, status, created_at
           FROM verify_certificates
           WHERE company_id = ? AND LOWER(TRIM(serial_no)) = LOWER(TRIM(?))`,
          company.id,
          serialNo
        );

        return {
          found: Boolean(cert),
          valid: Boolean(cert && cert.status === 'valid'),
          company: {
            slug: company.slug,
            name: company.name,
            website: company.website,
          },
          certificate: cert
            ? {
                serial_no: cert.serial_no,
                holder_name: cert.holder_name,
                title: cert.title,
                issued_at: cert.issued_at,
                status: cert.status,
              }
            : null,
        };
      });
      return NextResponse.json(result);
    }

    // /api/verify/companies/:slug/certificates (Admin-only!)
    if (segments.length === 3 && segments[0] === 'companies' && segments[2] === 'certificates') {
      const slug = segments[1];

      if (method === 'GET') {
        const data = withVerifyDb((db) => {
          requireAdmin(req, db);
          const company = findCompanyBySlug(db, slug);
          if (!company) throw new HttpError(404, 'Company not found.');
          const certificates = db.all<VerifyCertificate>(
            `SELECT id, company_id, serial_no, holder_name, title, issued_at, status, created_by, created_at
             FROM verify_certificates
             WHERE company_id = ?
             ORDER BY id DESC`,
            company.id
          );
          return { company, certificates };
        });
        return NextResponse.json(data);
      }

      if (method === 'POST') {
        const body = await readJsonBody(req);
        const result = withVerifyDb((db) => {
          const adminId = requireAdmin(req, db);
          const company = findCompanyBySlug(db, slug);
          if (!company) throw new HttpError(404, 'Company not found.');

          const holderName = String(body.holder_name ?? '').trim();
          const title = String(body.title ?? '').trim();
          const issuedAt = String(body.issued_at ?? '').trim();
          const certStatus = body.status === 'revoked' ? 'revoked' : 'valid';

          // Support single `serial_no` or bulk `serial_nos` (array or newline/comma-separated string)
          let rawList: string[] = [];
          if (Array.isArray(body.serial_nos)) {
            rawList = body.serial_nos.map((s: unknown) => String(s ?? '').trim());
          } else if (typeof body.serial_nos === 'string') {
            rawList = body.serial_nos.split(/[\n,]+/).map((s: string) => s.trim());
          } else if (body.serial_no !== undefined) {
            rawList = [String(body.serial_no).trim()];
          }

          const uniqueList = Array.from(new Set(rawList.filter(Boolean)));
          if (uniqueList.length === 0) {
            throw new HttpError(400, 'At least one serial number is required.');
          }

          let added = 0;
          let skipped = 0;
          db.transaction(() => {
            for (const sno of uniqueList) {
              const existing = db.get<{ id: number }>(
                'SELECT id FROM verify_certificates WHERE company_id = ? AND LOWER(TRIM(serial_no)) = LOWER(TRIM(?))',
                company.id,
                sno
              );
              if (existing) {
                skipped += 1;
                continue;
              }
              db.run(
                `INSERT INTO verify_certificates (company_id, serial_no, holder_name, title, issued_at, status, created_by)
                 VALUES (?, ?, ?, ?, ?, ?, ?)`,
                company.id,
                sno,
                holderName,
                title,
                issuedAt,
                certStatus,
                adminId
              );
              added += 1;
            }
          });

          const certificates = db.all<VerifyCertificate>(
            `SELECT id, company_id, serial_no, holder_name, title, issued_at, status, created_by, created_at
             FROM verify_certificates
             WHERE company_id = ?
             ORDER BY id DESC`,
            company.id
          );
          return { added, skipped, certificates };
        });
        return NextResponse.json(result, { status: 201 });
      }
    }

    // /api/verify/companies/:slug/certificates/:certId
    if (segments.length === 4 && segments[0] === 'companies' && segments[2] === 'certificates') {
      const slug = segments[1];
      const certId = Number(segments[3]);
      if (!Number.isInteger(certId) || certId <= 0) {
        throw new HttpError(400, 'Invalid certificate id.');
      }

      if (method === 'PATCH') {
        const body = await readJsonBody(req);
        const updated = withVerifyDb((db) => {
          requireAdmin(req, db);
          const company = findCompanyBySlug(db, slug);
          if (!company) throw new HttpError(404, 'Company not found.');

          const existing = db.get<VerifyCertificate>(
            'SELECT * FROM verify_certificates WHERE id = ? AND company_id = ?',
            certId,
            company.id
          );
          if (!existing) throw new HttpError(404, 'Certificate not found.');

          const nextSerial = body.serial_no !== undefined ? String(body.serial_no).trim() : existing.serial_no;
          if (!nextSerial) throw new HttpError(400, 'Serial number cannot be empty.');
          const nextHolder = body.holder_name !== undefined ? String(body.holder_name).trim() : existing.holder_name;
          const nextTitle = body.title !== undefined ? String(body.title).trim() : existing.title;
          const nextIssued = body.issued_at !== undefined ? String(body.issued_at).trim() : existing.issued_at;
          const nextStatus =
            body.status === 'revoked' ? 'revoked' : body.status === 'valid' ? 'valid' : existing.status;

          db.run(
            `UPDATE verify_certificates
             SET serial_no = ?, holder_name = ?, title = ?, issued_at = ?, status = ?
             WHERE id = ? AND company_id = ?`,
            nextSerial,
            nextHolder,
            nextTitle,
            nextIssued,
            nextStatus,
            certId,
            company.id
          );
          return db.get<VerifyCertificate>(
            'SELECT * FROM verify_certificates WHERE id = ?',
            certId
          );
        });
        return NextResponse.json({ certificate: updated });
      }

      if (method === 'DELETE') {
        withVerifyDb((db) => {
          requireAdmin(req, db);
          const company = findCompanyBySlug(db, slug);
          if (!company) throw new HttpError(404, 'Company not found.');
          const res = db.run(
            'DELETE FROM verify_certificates WHERE id = ? AND company_id = ?',
            certId,
            company.id
          );
          if (res.changes === 0) throw new HttpError(404, 'Certificate not found.');
        });
        return NextResponse.json({ ok: true });
      }
    }

    throw new HttpError(404, 'Not found');
  } catch (err) {
    if (err instanceof HttpError) {
      return NextResponse.json({ detail: err.detail }, { status: err.status });
    }
    console.error('[fe-apis/verify] error:', err);
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : 'Internal server error' },
      { status: 500 }
    );
  }
}
