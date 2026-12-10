import { apiJson } from '@/lib/http/apiClient';

export interface VerifyCompany {
  id: number;
  slug: string;
  name: string;
  description: string;
  website: string;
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
  created_at: string;
}

export interface VerifyCheckResult {
  found: boolean;
  valid: boolean;
  company: {
    slug: string;
    name: string;
    website: string;
  };
  certificate: {
    serial_no: string;
    holder_name: string;
    title: string;
    issued_at: string;
    status: 'valid' | 'revoked';
  } | null;
}

export async function listCompanies(): Promise<VerifyCompany[]> {
  const data = await apiJson<{ companies: VerifyCompany[] }>('/api/verify/companies');
  return data.companies;
}

export async function getCompany(slug: string): Promise<VerifyCompany> {
  const data = await apiJson<{ company: VerifyCompany }>(
    `/api/verify/companies/${encodeURIComponent(slug)}`
  );
  return data.company;
}

export async function createCompany(payload: {
  name: string;
  slug?: string;
  description?: string;
  website?: string;
}): Promise<VerifyCompany> {
  const data = await apiJson<{ company: VerifyCompany }>('/api/verify/companies', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return data.company;
}

export async function updateCompany(
  slug: string,
  payload: { name?: string; description?: string; website?: string }
): Promise<VerifyCompany> {
  const data = await apiJson<{ company: VerifyCompany }>(
    `/api/verify/companies/${encodeURIComponent(slug)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }
  );
  return data.company;
}

export async function deleteCompany(slug: string): Promise<void> {
  await apiJson<{ ok: boolean }>(`/api/verify/companies/${encodeURIComponent(slug)}`, {
    method: 'DELETE',
  });
}

export async function checkCertificate(slug: string, serialNo: string): Promise<VerifyCheckResult> {
  return apiJson<VerifyCheckResult>(
    `/api/verify/companies/${encodeURIComponent(slug)}/check?sno=${encodeURIComponent(serialNo)}`
  );
}

export async function listCertificates(slug: string): Promise<{
  company: VerifyCompany;
  certificates: VerifyCertificate[];
}> {
  return apiJson<{ company: VerifyCompany; certificates: VerifyCertificate[] }>(
    `/api/verify/companies/${encodeURIComponent(slug)}/certificates`
  );
}

export async function addCertificates(
  slug: string,
  payload: {
    serial_no?: string;
    serial_nos?: string[] | string;
    holder_name?: string;
    title?: string;
    issued_at?: string;
    status?: 'valid' | 'revoked';
  }
): Promise<{ added: number; skipped: number; certificates: VerifyCertificate[] }> {
  return apiJson<{ added: number; skipped: number; certificates: VerifyCertificate[] }>(
    `/api/verify/companies/${encodeURIComponent(slug)}/certificates`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export async function updateCertificate(
  slug: string,
  certId: number,
  payload: Partial<Pick<VerifyCertificate, 'serial_no' | 'holder_name' | 'title' | 'issued_at' | 'status'>>
): Promise<VerifyCertificate> {
  const data = await apiJson<{ certificate: VerifyCertificate }>(
    `/api/verify/companies/${encodeURIComponent(slug)}/certificates/${certId}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }
  );
  return data.certificate;
}

export async function deleteCertificate(slug: string, certId: number): Promise<void> {
  await apiJson<{ ok: boolean }>(
    `/api/verify/companies/${encodeURIComponent(slug)}/certificates/${certId}`,
    { method: 'DELETE' }
  );
}
