// Client-side ECDH P-256 + HKDF-SHA256 + AES-256-GCM payload encryption
// Protects sensitive student, staff, payroll, and credential payloads in transit
// above and beyond TLS.

export interface EncryptedEnvelope {
  v: 1;
  alg: 'ECDH-P256-HKDF-SHA256-AES256-GCM';
  kid: string;
  epk: JsonWebKey;
  iv: string;
  ciphertext: string;
}

interface CachedServerKey {
  kid: string;
  cryptoKey: CryptoKey;
}

let cachedKey: CachedServerKey | null = null;
let keyPromise: Promise<CachedServerKey> | null = null;

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export function clearCachedEncryptionKey(): void {
  cachedKey = null;
  keyPromise = null;
}

async function getServerPublicKey(): Promise<CachedServerKey> {
  if (cachedKey) return cachedKey;
  if (keyPromise) return keyPromise;

  keyPromise = (async () => {
    const res = await fetch('/api/security/public-key');
    if (!res.ok) {
      throw new Error('Unable to retrieve server encryption public key');
    }
    const data = (await res.json()) as {
      kid: string;
      publicKeyJwk: JsonWebKey;
    };
    const cryptoKey = await window.crypto.subtle.importKey(
      'jwk',
      data.publicKeyJwk,
      { name: 'ECDH', namedCurve: 'P-256' },
      false,
      []
    );
    cachedKey = { kid: data.kid, cryptoKey };
    return cachedKey;
  })();

  try {
    return await keyPromise;
  } finally {
    keyPromise = null;
  }
}

export function isWebCryptoAvailable(): boolean {
  return typeof window !== 'undefined' && Boolean(window.crypto?.subtle);
}

export async function encryptSensitivePayload(
  payload: unknown,
  method: string,
  path: string
): Promise<{ encrypted_payload: EncryptedEnvelope }> {
  if (!isWebCryptoAvailable()) {
    throw new Error('Web Crypto API is required for encrypted student & payroll transmission.');
  }

  const serverKey = await getServerPublicKey();

  // Generate fresh ephemeral ECDH P-256 keypair per sensitive request (Forward Secrecy)
  const ephemeralPair = await window.crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits']
  );

  const sharedBits = await window.crypto.subtle.deriveBits(
    { name: 'ECDH', public: serverKey.cryptoKey },
    ephemeralPair.privateKey,
    256
  );

  const hkdfBaseKey = await window.crypto.subtle.importKey(
    'raw',
    sharedBits,
    'HKDF',
    false,
    ['deriveKey']
  );

  const cleanPath = path.split('?')[0];
  const encoder = new TextEncoder();
  const salt = encoder.encode(`ghana-sms-kid:${serverKey.kid}`);
  const info = encoder.encode(`ghana-sms-v1:${method.toUpperCase()}:${cleanPath}`);
  const aad = encoder.encode(`${method.toUpperCase()}:${cleanPath}`);

  const aesKey = await window.crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt,
      info,
    },
    hkdfBaseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt']
  );

  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const plaintext = encoder.encode(JSON.stringify(payload ?? {}));

  const encryptedBuf = await window.crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv,
      additionalData: aad,
      tagLength: 128,
    },
    aesKey,
    plaintext
  );

  const epk = await window.crypto.subtle.exportKey('jwk', ephemeralPair.publicKey);

  return {
    encrypted_payload: {
      v: 1,
      alg: 'ECDH-P256-HKDF-SHA256-AES256-GCM',
      kid: serverKey.kid,
      epk,
      iv: toBase64(iv),
      ciphertext: toBase64(new Uint8Array(encryptedBuf)),
    },
  };
}
