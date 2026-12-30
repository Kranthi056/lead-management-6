export type TemplateDataType =
  | 'text'
  | 'tel'
  | 'email'
  | 'number'
  | 'date'
  | 'select'
  | 'textarea';

export const TEMPLATE_DATA_TYPES: Array<{ value: TemplateDataType; label: string }> = [
  { value: 'text', label: 'Text' },
  { value: 'tel', label: 'Phone' },
  { value: 'email', label: 'Email' },
  { value: 'number', label: 'Number' },
  { value: 'date', label: 'Date' },
  { value: 'select', label: 'Dropdown' },
  { value: 'textarea', label: 'Long text' },
];

export const TEMPLATE_VALIDATION_RULES = [
  { value: 'none', label: 'None' },
  { value: 'non_empty', label: 'Non-empty' },
  { value: 'email', label: 'Valid email' },
  { value: 'phone', label: 'Valid phone' },
  { value: 'number', label: 'Numeric' },
  { value: 'date', label: 'Valid date' },
  { value: 'url', label: 'URL (http/https)' },
] as const;

export interface TemplateFieldConfig {
  fieldName: string;
  fieldKey: string;
  displayName: string;
  dataType: TemplateDataType;
  required: boolean;
  validationRule: string;
  columnOrder: number;
  active: boolean;
}

export interface TemplateVersion {
  id: string;
  templateId: string;
  versionNumber: number;
  versionLabel: string;
  changeSummary: string;
  status: string;
  fields: TemplateFieldConfig[];
  previousVersionId: string | null;
  createdById: string | null;
  createdByName: string;
  reviewedById: string | null;
  reviewedByName: string;
  reviewedAt: string | null;
  reviewNote: string;
  publishedAt: string | null;
  sheetsUsingCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface SheetTemplate {
  id: string;
  templateCode: string;
  name: string;
  description: string;
  productId: string | null;
  productName: string;
  status: string;
  activeVersionId: string | null;
  latestVersionNumber: number;
  activeVersion: TemplateVersion | null;
  latestVersion: TemplateVersion | null;
  versions: TemplateVersion[];
  sheetsUsingCount: number;
  createdById: string | null;
  createdByName: string;
  createdByRole: string;
  reviewedById: string | null;
  reviewedByName: string;
  reviewedAt: string | null;
  reviewNote: string;
  createdAt: string;
  updatedAt: string;
}

async function req<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
      ...(init?.headers ?? {}),
    },
    ...init,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const templatesApi = {
  async list(filters?: { productId?: string; status?: string }): Promise<SheetTemplate[]> {
    const p = new URLSearchParams();
    if (filters?.productId) p.set('productId', filters.productId);
    if (filters?.status) p.set('status', filters.status);
    const qs = p.toString();
    const res = await req<{ templates: SheetTemplate[] }>(`/api/templates${qs ? `?${qs}` : ''}`);
    return res.templates;
  },

  async listApproved(productId?: string): Promise<SheetTemplate[]> {
    const qs = productId ? `?productId=${encodeURIComponent(productId)}` : '';
    const res = await req<{ templates: SheetTemplate[] }>(`/api/templates/approved${qs}`);
    return res.templates;
  },

  async get(id: string): Promise<SheetTemplate> {
    const res = await req<{ template: SheetTemplate }>(`/api/templates/${encodeURIComponent(id)}`);
    return res.template;
  },

  async create(payload: {
    name: string;
    description?: string;
    productId?: string | null;
    changeSummary?: string;
    fields: TemplateFieldConfig[];
  }): Promise<SheetTemplate> {
    const res = await req<{ template: SheetTemplate }>('/api/templates', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.template;
  },

  async update(
    id: string,
    payload: {
      name?: string;
      description?: string;
      productId?: string | null;
      changeSummary?: string;
      fields?: TemplateFieldConfig[];
    },
  ): Promise<SheetTemplate> {
    const res = await req<{ template: SheetTemplate }>(`/api/templates/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    return res.template;
  },

  async submit(id: string, note = ''): Promise<SheetTemplate> {
    const res = await req<{ template: SheetTemplate }>(
      `/api/templates/${encodeURIComponent(id)}/submit`,
      {
        method: 'POST',
        body: JSON.stringify({ note }),
      },
    );
    return res.template;
  },

  async review(id: string, decision: 'approved' | 'rejected', note = ''): Promise<SheetTemplate> {
    const res = await req<{ template: SheetTemplate }>(
      `/api/templates/${encodeURIComponent(id)}/review`,
      {
        method: 'POST',
        body: JSON.stringify({ decision, note }),
      },
    );
    return res.template;
  },

  async toggleActive(id: string, active: boolean): Promise<SheetTemplate> {
    const res = await req<{ template: SheetTemplate }>(
      `/api/templates/${encodeURIComponent(id)}/toggle-active`,
      {
        method: 'POST',
        body: JSON.stringify({ active }),
      },
    );
    return res.template;
  },

  async downloadCsv(id: string, versionId?: string, fallbackName = 'template.csv'): Promise<void> {
    const qs = versionId ? `?versionId=${encodeURIComponent(versionId)}` : '';
    const res = await fetch(`/api/templates/${encodeURIComponent(id)}/download${qs}`, {
      credentials: 'include',
      headers: { 'X-Requested-With': 'XMLHttpRequest' },
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error((data as { error?: string }).error || `Download failed (${res.status})`);
    }
    const disp = res.headers.get('Content-Disposition') || '';
    const m = disp.match(/filename="?([^"]+)"?/i);
    const filename = m ? m[1] : fallbackName;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(url);
      a.remove();
    }, 1000);
  },
};
