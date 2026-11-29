import crypto from 'crypto';

export interface R2Status {
  configured: boolean;
  accountIdMasked: string | null;
  bucketName: string | null;
  publicUrl: string | null;
  endpointHost: string | null;
}

function getR2Config() {
  const accountId = (process.env.CLOUDFLARE_R2_ACCOUNT_ID || '').trim();
  const accessKeyId = (process.env.CLOUDFLARE_R2_ACCESS_KEY_ID || '').trim();
  const secretAccessKey = (process.env.CLOUDFLARE_R2_SECRET_ACCESS_KEY || '').trim();
  const bucketName = (process.env.CLOUDFLARE_R2_BUCKET_NAME || '').trim();
  const publicUrl = (process.env.CLOUDFLARE_R2_PUBLIC_URL || '').trim().replace(/\/+$/, '');

  const validAccount = /^[a-z0-9]{16,64}$/i.test(accountId);
  const validBucket = /^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(bucketName);
  const validPublicUrl =
    !publicUrl || /^https:\/\/[a-z0-9.-]+(:\d+)?(\/.*)?$/i.test(publicUrl);

  const configured = Boolean(
    validAccount && validBucket && accessKeyId && secretAccessKey && validPublicUrl
  );

  return {
    configured,
    accountId,
    accessKeyId,
    secretAccessKey,
    bucketName,
    publicUrl: validPublicUrl ? publicUrl : '',
    endpointHost: validAccount ? `${accountId}.r2.cloudflarestorage.com` : '',
  };
}

export function isR2Configured(): boolean {
  return getR2Config().configured;
}

export function getR2Status(): R2Status {
  const cfg = getR2Config();
  return {
    configured: cfg.configured,
    accountIdMasked: cfg.accountId
      ? `${cfg.accountId.slice(0, 4)}••••${cfg.accountId.slice(-4)}`
      : null,
    bucketName: cfg.bucketName || null,
    publicUrl: cfg.publicUrl || null,
    endpointHost: cfg.endpointHost || null,
  };
}

function sha256Hex(data: Buffer | string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return crypto.createHmac('sha256', key).update(data).digest();
}

function signR2Request(params: {
  method: 'PUT' | 'GET' | 'DELETE';
  host: string;
  objectPath: string;
  body: Buffer;
  contentType?: string;
  accessKeyId: string;
  secretAccessKey: string;
}) {
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const region = 'auto';
  const service = 's3';
  const payloadHash = sha256Hex(params.body);

  const encodedPath = params.objectPath
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');

  const headersToSign: Record<string, string> = {
    host: params.host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
  };
  if (params.contentType) {
    headersToSign['content-type'] = params.contentType;
  }

  const sortedHeaderKeys = Object.keys(headersToSign).sort();
  const canonicalHeaders = sortedHeaderKeys
    .map((k) => `${k}:${headersToSign[k]}\n`)
    .join('');
  const signedHeaders = sortedHeaderKeys.join(';');

  const canonicalRequest = [
    params.method,
    `/${encodedPath}`,
    '',
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = hmacSha256(`AWS4${params.secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, region);
  const kService = hmacSha256(kRegion, service);
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = crypto.createHmac('sha256', kSigning).update(stringToSign).digest('hex');

  const authorization = `AWS4-HMAC-SHA256 Credential=${params.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const requestHeaders: Record<string, string> = {
    'x-amz-date': amzDate,
    'x-amz-content-sha256': payloadHash,
    Authorization: authorization,
  };
  if (params.contentType) {
    requestHeaders['Content-Type'] = params.contentType;
  }

  return {
    url: `https://${params.host}/${encodedPath}`,
    headers: requestHeaders,
  };
}

export async function uploadObjectToR2(params: {
  schoolId: number;
  category: 'students' | 'staff' | 'branding' | 'documents';
  fileName: string;
  mimeType: string;
  buffer: Buffer;
  customPrefix?: string;
}): Promise<{
  key: string;
  url: string;
  storageProvider: 'cloudflare-r2';
}> {
  const cfg = getR2Config();
  if (!cfg.configured) {
    throw new Error(
      'Cloudflare R2 credentials are not configured in server environment secrets.'
    );
  }

  const cleanFileName =
    params.fileName
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .replace(/_+/g, '_')
      .slice(0, 64) || 'asset.bin';
  const safePrefix = (params.customPrefix || '')
    .replace(/[^a-zA-Z0-9/_-]/g, '')
    .replace(/^\/+|\/+$/g, '');
  const baseFolder = safePrefix
    ? `${safePrefix}/school-${params.schoolId}`
    : `schools/school-${params.schoolId}`;
  const key = `${baseFolder}/${params.category}/${Date.now()}-${crypto
    .randomBytes(6)
    .toString('hex')}-${cleanFileName}`;

  const signed = signR2Request({
    method: 'PUT',
    host: cfg.endpointHost,
    objectPath: `${cfg.bucketName}/${key}`,
    body: params.buffer,
    contentType: params.mimeType,
    accessKeyId: cfg.accessKeyId,
    secretAccessKey: cfg.secretAccessKey,
  });

  const resp = await fetch(signed.url, {
    method: 'PUT',
    headers: signed.headers,
    body: new Uint8Array(params.buffer),
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`Cloudflare R2 upload failed (${resp.status}): ${errText.slice(0, 160)}`);
  }

  const publicUrl = cfg.publicUrl
    ? `${cfg.publicUrl}/${key}`
    : `/api/storage/object?key=${encodeURIComponent(key)}`;

  return {
    key,
    url: publicUrl,
    storageProvider: 'cloudflare-r2',
  };
}

export async function fetchObjectFromR2(key: string): Promise<{
  buffer: Buffer;
  contentType: string;
}> {
  const cfg = getR2Config();
  if (!cfg.configured) {
    throw new Error('Cloudflare R2 is not configured.');
  }
  const signed = signR2Request({
    method: 'GET',
    host: cfg.endpointHost,
    objectPath: `${cfg.bucketName}/${key}`,
    body: Buffer.alloc(0),
    accessKeyId: cfg.accessKeyId,
    secretAccessKey: cfg.secretAccessKey,
  });

  const resp = await fetch(signed.url, {
    method: 'GET',
    headers: signed.headers,
  });
  if (!resp.ok) {
    throw new Error(`Unable to fetch object from Cloudflare R2 (${resp.status})`);
  }
  const arr = await resp.arrayBuffer();
  return {
    buffer: Buffer.from(arr),
    contentType: resp.headers.get('content-type') || 'application/octet-stream',
  };
}
