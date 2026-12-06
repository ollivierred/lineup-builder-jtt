export const GOOGLE_SHEET_MIME = 'application/vnd.google-apps.spreadsheet';

export interface DriveRosterFile {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
}

export class DriveAuthError extends Error {
  constructor(message = 'Google Drive session expired. Sign in again to continue.') {
    super(message);
    this.name = 'DriveAuthError';
  }
}

const escapeDriveQueryValue = (raw: string): string =>
  raw.replace(/\\/g, '\\\\').replace(/'/g, "\\'");

export async function listDriveRosterFiles(
  accessToken: string,
  searchQuery = ''
): Promise<DriveRosterFile[]> {
  const typeFilter = [
    `mimeType = '${GOOGLE_SHEET_MIME}'`,
    `mimeType = 'text/csv'`,
    `mimeType = 'application/csv'`,
    `mimeType = 'text/comma-separated-values'`,
    `name contains '.csv'`
  ].join(' or ');

  const trimmed = searchQuery.trim();
  const qParts = ['trashed = false', `(${typeFilter})`];
  if (trimmed) {
    qParts.push(`name contains '${escapeDriveQueryValue(trimmed)}'`);
  }

  const params = new URLSearchParams({
    q: qParts.join(' and '),
    fields: 'files(id,name,mimeType,modifiedTime)',
    orderBy: 'modifiedTime desc',
    pageSize: '30',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true'
  });

  const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
    headers: {
      Authorization: `Bearer ${accessToken}`
    }
  });

  if (res.status === 401 || res.status === 403) {
    throw new DriveAuthError();
  }
  if (!res.ok) {
    throw new Error(`Could not load Google Drive files (${res.status})`);
  }

  const data = (await res.json()) as { files?: unknown };
  if (!Array.isArray(data.files)) return [];

  return data.files
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
    .map((item) => ({
      id: typeof item.id === 'string' ? item.id : '',
      name: typeof item.name === 'string' ? item.name : 'Untitled',
      mimeType: typeof item.mimeType === 'string' ? item.mimeType : '',
      ...(typeof item.modifiedTime === 'string' ? { modifiedTime: item.modifiedTime } : {})
    }))
    .filter((file) => Boolean(file.id));
}

export async function downloadDriveRosterCsv(
  accessToken: string,
  file: Pick<DriveRosterFile, 'id' | 'mimeType' | 'name'>
): Promise<string> {
  const encodedId = encodeURIComponent(file.id);
  const url =
    file.mimeType === GOOGLE_SHEET_MIME
      ? `https://www.googleapis.com/drive/v3/files/${encodedId}/export?mimeType=text%2Fcsv`
      : `https://www.googleapis.com/drive/v3/files/${encodedId}?alt=media&supportsAllDrives=true`;

  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`
    }
  });

  if (res.status === 401 || res.status === 403) {
    throw new DriveAuthError();
  }
  if (!res.ok) {
    throw new Error(`Could not read "${file.name}" from Google Drive (${res.status})`);
  }

  return res.text();
}

export function formatDriveModifiedDate(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}
