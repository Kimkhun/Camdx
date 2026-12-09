// Generates one Ed25519 key pair per member (plus the gateway and the certificate-signing key).
// Existing keys are kept. Private keys never go into git.
//   <root>/<member>/private.pem      <root>/public/<member>.pem
import { generateKeyPairSync } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = process.env.KEYS_ROOT ?? join(dirname(fileURLToPath(import.meta.url)), 'keys');

const KEYS = [
  { name: 'gateway', dir: 'gateway', file: 'private.pem' },
  { name: 'hospital', dir: 'hospital', file: 'private.pem' },
  { name: 'registry', dir: 'registry', file: 'private.pem' },
  { name: 'registry-certificate', dir: 'registry', file: 'certificate.pem' },
  { name: 'national-id', dir: 'national-id', file: 'private.pem' },
  { name: 'idpoor', dir: 'idpoor', file: 'private.pem' },
  { name: 'nsaf', dir: 'nsaf', file: 'private.pem' },
  { name: 'immunization', dir: 'immunization', file: 'private.pem' },
];

mkdirSync(join(root, 'public'), { recursive: true });
for (const { name, dir, file } of KEYS) {
  const privateFile = join(root, dir, file);
  const publicFile = join(root, 'public', `${name}.pem`);
  if (existsSync(privateFile) && existsSync(publicFile)) continue;
  mkdirSync(join(root, dir), { recursive: true });
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  writeFileSync(privateFile, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
  writeFileSync(publicFile, publicKey.export({ type: 'spki', format: 'pem' }));
  console.log(`generated key pair: ${name}`);
}
console.log('keys ready');
