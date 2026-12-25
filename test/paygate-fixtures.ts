export const TEST_PAYGATE_PRIVATE_KEY_PEM = `-----BEGIN PRIVATE KEY-----
MIIEvQIBADANBgkqhkiG9w0BAQEFAASCBKcwggSjAgEAAoIBAQDouUhP/+4jX9Sl
0hwSazrH4W0z+VYBhcrQAgZwbRWoQO6yKGjx/6+sZTgiDyL2Eac/VIoiKYZNQB7a
qQDpBuTG2iQn8nx1pkksIE5TlFGb1MISubnJmjFfcmJjqvnoZ3EPGKbeufuW6wQ7
ZEqK0o9D32nzVVGg/li1beRMYxy3QOfZn9C/T3aKyKTUXKi+CRVubdpDg+EE8ium
pJXTiL1CfTj/wTD55NDLt6nT7X94uml3zUid3aJybrMrZPJDSq5dQRtIcGaKbps7
LXLrmbkeRLDVBYoCJR2TNesLVZlafccKIq7rqwd19h7mKS6tZJrNMCcIcbn0N5Av
NJYwMOglAgMBAAECggEAX3QTkWCPS+oT/dmCkxlxOCehk2ZK3QAD8jJKctWDQwoy
/VbuyIePhf3UOsALnnMaLrMdnyp5//hzT0tvaKTftCIoH0xpuRW1wIgVqFlW6bwn
x+duqR557sSrT2cC7sxyxnbdhtAwvbNyfmvB2VPI2FVsDxbpDsgUGYJT1/L1BcIs
umEJHKNO38o2mA3ktv/zmFQC51dAmaD93P73fBn39qxkFBJjqn0hfyaKo4951/1o
4dfsloFtmyG4j99sQyQb7hB8QrtDMVO8bNqRWe/m4Dwn2Mr9UvTBsWHNKpNQeUFe
hLyZr3bDIFl6M4fWCZRtwMGdeTpPZkh0GvkEJZ2oFwKBgQD17GIX/BW13Lmsi2iI
Fm3sZeGjBwVvv23sR2FfVU/p28Qevn6bJmkyesgnGhtZWDITA4AEShbZvDM5+TJA
krrI5XePNR7xuPs7wgEHTh/e2Ni5rg9B0QVJvDFcEycuyO8AY6nae326PipTls2z
g3kY7u7D8Qy2ayVCah/0C+MckwKBgQDyQnEXoDetJ9E5eMC7D/gf032Um37UKBQC
+S4rqzZJgKIsCTClLeqd0rCgy7b28oRIKCv32mg8sxiO1TgMw3otUnNhBs3NZsDa
1QPFhKetZ29iNmza2Ml/xgNvKWUWEwJaJ/MMH0xKaYSZi07p/bYpihxRpA0ZliYa
v2h6cPiTZwKBgGR8iXyZcdmU7n2VnUn2OEZfPvqZlNwbkXP5ms0UlAnP1exmFF+b
K2MIDp8DqOcyBYwFYxrdl0azAw+ORr1h91a9hMQMha9p0aaSWE8+2gD6BFyixfMz
0IBXmKex39HbIuW6053F1hLy8eKj/Tt73lCU2RVRestTLq9bo+DZtpxnAoGAAhmB
UWsaEG4f6heZ1AU3aU8z723Jk50lT0FJnSdGuSxcO3V47nWPav7AeSRK2akQbG+s
seE6tgv3UoWWjsXC8VGdnmGotvcFBOCDv9p+eYpD9N3z45GtbWYR8YyyS5auloly
GdDLoHl5pLsIXA7O3V1NEYgSdP5QJjsydJ02ClECgYEArgk0a+TAXgaBIBidyX6r
J0ZJa5BpcnOf75KN97+L5rNdtkmoBAre47P9Hk7rFUkduLJ2Llc/GpwPZQev4wWG
BXRyT98aNCSTUT8z4HZZQrvnLyKLtrA/cCNSQkSZdVSZIijUz7vrQjaUlfDnWZnN
c0qgrN1tt+DjXhGcFhna67E=
-----END PRIVATE KEY-----`;

export const TEST_PAYGATE_PUBLIC_KEY_PEM = `-----BEGIN PUBLIC KEY-----
MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA6LlIT//uI1/UpdIcEms6
x+FtM/lWAYXK0AIGcG0VqEDusiho8f+vrGU4Ig8i9hGnP1SKIimGTUAe2qkA6Qbk
xtokJ/J8daZJLCBOU5RRm9TCErm5yZoxX3JiY6r56GdxDxim3rn7lusEO2RKitKP
Q99p81VRoP5YtW3kTGMct0Dn2Z/Qv092isik1FyovgkVbm3aQ4PhBPIrpqSV04i9
Qn04/8Ew+eTQy7ep0+1/eLppd81Ind2icm6zK2TyQ0quXUEbSHBmim6bOy1y65m5
HkSw1QWKAiUdkzXrC1WZWn3HCiKu66sHdfYe5ikurWSazTAnCHG59DeQLzSWMDDo
JQIDAQAB
-----END PUBLIC KEY-----`;

export const TEST_PAYGATE_WALLET = `0x${'11'.repeat(20)}`;

function decodeBase64(value: string): Uint8Array {
  const binary = atob(value.replace(/\s+/g, ''));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

function pemBodyToArrayBuffer(pem: string): ArrayBuffer {
  const body = pem
    .replace(/-----BEGIN PRIVATE KEY-----/g, '')
    .replace(/-----END PRIVATE KEY-----/g, '');
  const bytes = decodeBase64(body);
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

function encodeBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export async function generatePayGateTestKeyPair(): Promise<{
  privateKey: CryptoKey;
  publicKeyPem: string;
}> {
  const pair = (await crypto.subtle.generateKey(
    {
      name: 'RSASSA-PKCS1-v1_5',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    true,
    ['sign', 'verify'],
  )) as CryptoKeyPair;
  const spki = new Uint8Array(await crypto.subtle.exportKey('spki', pair.publicKey));
  const base64 = encodeBase64(spki);
  const lines = base64.match(/.{1,64}/g) ?? [base64];
  const publicKeyPem = `-----BEGIN PUBLIC KEY-----\n${lines.join('\n')}\n-----END PUBLIC KEY-----`;
  return { privateKey: pair.privateKey, publicKeyPem };
}

export async function signPayGateUrlWithKey(privateKey: CryptoKey, url: string): Promise<string> {
  const signature = new Uint8Array(
    await crypto.subtle.sign('RSASSA-PKCS1-v1_5', privateKey, new TextEncoder().encode(url)),
  );
  return encodeBase64(signature);
}

export async function signPayGateUrl(url: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'pkcs8',
    pemBodyToArrayBuffer(TEST_PAYGATE_PRIVATE_KEY_PEM),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = new Uint8Array(
    await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(url)),
  );
  return encodeBase64(signature);
}
