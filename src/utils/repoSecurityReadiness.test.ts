import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  isPlaceholderConfigValue,
  resolveFirebaseClientConfig,
} from './firebaseConfigLoader';

const ROOT_DIR = path.resolve(__dirname, '../..');

function collectProjectFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (
      entry.name === 'node_modules' ||
      entry.name === 'dist' ||
      entry.name === '.aistudio' ||
      entry.name === '.git'
    ) {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectProjectFiles(full));
    } else if (/\.(ts|tsx|js|mjs|cjs|md|json|html|css)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

describe('Repository Security & GitHub Integration Readiness', () => {
  it('excludes secret files, private keys, service accounts, and local Firebase config in .gitignore', () => {
    const gitignore = fs.readFileSync(path.join(ROOT_DIR, '.gitignore'), 'utf8');
    expect(gitignore).toContain('.env');
    expect(gitignore).toContain('!.env.example');
    expect(gitignore).toContain('firebase-applet-config.json');
    expect(gitignore).toContain('!firebase-applet-config.example.json');
    expect(gitignore).toContain('*service-account*.json');
    expect(gitignore).toContain('*.pem');
    expect(gitignore).toContain('*.key');
  });

  it('keeps .env.example and firebase-applet-config.example.json free of real secrets', () => {
    const envExample = fs.readFileSync(path.join(ROOT_DIR, '.env.example'), 'utf8');
    const configExample = fs.readFileSync(
      path.join(ROOT_DIR, 'firebase-applet-config.example.json'),
      'utf8'
    );

    // Required documented variables exist
    expect(envExample).toContain('GEMINI_API_KEY=');
    expect(envExample).toContain('VITE_FIREBASE_API_KEY=');
    expect(envExample).toContain('VITE_FIREBASE_PROJECT_ID=');
    expect(envExample).toContain('VITE_FIREBASE_AUTH_DOMAIN=');
    expect(envExample).toContain('VITE_FIREBASE_APP_ID=');

    // Zero real keys or credentials in templates
    for (const content of [envExample, configExample]) {
      expect(content).not.toMatch(/AIza[0-9A-Za-z_-]{35}/);
      expect(content).not.toMatch(/sk-[A-Za-z0-9]{20,}/);
      expect(content).not.toMatch(/BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY/);
    }
  });

  it('resolves Firebase client config from VITE_* env vars first, falls back to local file, and handles missing config gracefully', () => {
    expect(isPlaceholderConfigValue('YOUR_FIREBASE_WEB_API_KEY')).toBe(true);
    expect(isPlaceholderConfigValue('CHANGE_ME')).toBe(true);
    expect(isPlaceholderConfigValue('')).toBe(true);

    // 1. Env-first overrides local file cleanly
    const fromEnv = resolveFirebaseClientConfig(
      {
        VITE_FIREBASE_API_KEY: 'test-public-web-key',
        VITE_FIREBASE_AUTH_DOMAIN: 'example-app.firebaseapp.com',
        VITE_FIREBASE_PROJECT_ID: 'example-app',
        VITE_FIREBASE_APP_ID: '1:123456:web:abcdef',
        VITE_FIREBASE_FIRESTORE_DATABASE_ID: 'custom-db',
      },
      {
        apiKey: 'fallback-key',
        authDomain: 'fallback.firebaseapp.com',
        projectId: 'fallback-proj',
        appId: '1:999:web:zzz',
      }
    );
    expect(fromEnv.configured).toBe(true);
    expect(fromEnv.source).toBe('env');
    expect(fromEnv.config?.projectId).toBe('example-app');
    expect(fromEnv.config?.firestoreDatabaseId).toBe('custom-db');

    // 2. Falls back to local file when env vars are blank or placeholders
    const fromFallback = resolveFirebaseClientConfig(
      {
        VITE_FIREBASE_API_KEY: 'YOUR_FIREBASE_WEB_API_KEY',
      },
      {
        apiKey: 'local-public-key',
        authDomain: 'local.firebaseapp.com',
        projectId: 'local-proj',
        appId: '1:111:web:222',
      }
    );
    expect(fromFallback.configured).toBe(true);
    expect(fromFallback.source).toBe('local_file');
    expect(fromFallback.config?.apiKey).toBe('local-public-key');

    // 3. Returns structured missing-field error instead of crashing when unconfigured
    const missing = resolveFirebaseClientConfig({}, null);
    expect(missing.configured).toBe(false);
    expect(missing.missingFields).toEqual([
      'VITE_FIREBASE_API_KEY',
      'VITE_FIREBASE_AUTH_DOMAIN',
      'VITE_FIREBASE_PROJECT_ID',
      'VITE_FIREBASE_APP_ID',
    ]);
    expect(missing.errorMessage).toContain('Continue with Demo Account');
  });

  it('contains zero real API keys, private keys, or service-account credentials in tracked source, test, or doc files', () => {
    const files = collectProjectFiles(ROOT_DIR).filter((filePath) => {
      const rel = path.relative(ROOT_DIR, filePath);
      // firebase-applet-config.json is gitignored for GitHub pushes and kept locally for AI Studio runtime
      return rel !== 'firebase-applet-config.json' && rel !== 'bun.lock';
    });

    expect(files.length).toBeGreaterThan(20);

    for (const filePath of files) {
      const content = fs.readFileSync(filePath, 'utf8');
      const rel = path.relative(ROOT_DIR, filePath);
      expect(content, `Unexpected Google/Firebase API key literal in ${rel}`).not.toMatch(
        /AIza[0-9A-Za-z_-]{35}/
      );
      expect(content, `Unexpected OpenAI/Stripe-style secret key in ${rel}`).not.toMatch(
        /\bsk-[A-Za-z0-9]{20,}/
      );
      expect(content, `Unexpected GitHub token in ${rel}`).not.toMatch(
        /\bgh[po]_[A-Za-z0-9]{20,}/
      );
      expect(content, `Unexpected private key block in ${rel}`).not.toMatch(
        /-----BEGIN (RSA |EC |DSA |OPENSSH )?PRIVATE KEY-----/
      );
    }
  });
});
