import { describe, expect, it } from 'vitest';
import { configureLibsqlCertificateBundle } from '../../src/db/database.ts';

const LINUX_CA_BUNDLE = '/etc/ssl/certs/ca-certificates.crt';

describe('libSQL TLS certificate configuration', () => {
  it('uses the Linux CA bundle when no explicit certificate path is configured', () => {
    const env: NodeJS.ProcessEnv = {};

    configureLibsqlCertificateBundle(env, (candidate) => candidate === LINUX_CA_BUNDLE);

    expect(env.SSL_CERT_FILE).toBe(LINUX_CA_BUNDLE);
  });

  it('preserves an explicitly configured certificate path', () => {
    const env: NodeJS.ProcessEnv = { SSL_CERT_FILE: '/custom/ca-bundle.pem' };
    let checkedPath: string | undefined;

    configureLibsqlCertificateBundle(env, (candidate) => {
      checkedPath = candidate;
      return true;
    });

    expect(env.SSL_CERT_FILE).toBe('/custom/ca-bundle.pem');
    expect(checkedPath).toBeUndefined();
  });
});
