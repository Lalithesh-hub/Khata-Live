import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const dockerfile = fs.readFileSync(path.resolve(process.cwd(), 'Dockerfile'), 'utf8');
const dockerignore = fs.readFileSync(path.resolve(process.cwd(), '.dockerignore'), 'utf8');

describe('production Docker configuration', () => {
  it('installs CA certificates required for direct Turso TLS connections', () => {
    expect(dockerfile).toMatch(/apt-get update[\s\S]*apt-get install[\s\S]*ca-certificates/);
  });

  it('keeps local env files and SQLite data out of the production image', () => {
    expect(dockerignore.split(/\r?\n/)).toContain('.env');
    expect(dockerignore.split(/\r?\n/)).toContain('.env.*');
    expect(dockerignore.split(/\r?\n/)).toContain('data');
  });
});
