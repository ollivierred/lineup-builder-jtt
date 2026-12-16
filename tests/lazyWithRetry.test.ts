import { describe, expect, test } from 'bun:test';
import { isDynamicImportError, retryDynamicImport } from '../src/utils/lazyWithRetry';

describe('lazyWithRetry', () => {
  test('detects browser dynamic import failure messages', () => {
    expect(
      isDynamicImportError(
        new TypeError('error loading dynamically imported module: https://example.com/src/components/CheckInTab.tsx')
      )
    ).toBe(true);
    expect(
      isDynamicImportError(new TypeError('Failed to fetch dynamically imported module: https://example.com/a.js'))
    ).toBe(true);
    expect(isDynamicImportError(new TypeError('Importing a module script failed.'))).toBe(true);
    expect(isDynamicImportError(new Error('ChunkLoadError: Loading chunk 12 failed'))).toBe(true);
    expect(isDynamicImportError(new Error('Regular runtime bug'))).toBe(false);
  });

  test('retries transient dynamic import errors and succeeds when module becomes available', async () => {
    let calls = 0;
    const mod = await retryDynamicImport(
      async () => {
        calls += 1;
        if (calls < 3) {
          throw new TypeError('error loading dynamically imported module: /src/components/CheckInTab.tsx');
        }
        return { default: 'ok' };
      },
      [1, 1]
    );
    expect(calls).toBe(3);
    expect(mod.default).toBe('ok');
  });

  test('does not retry non-dynamic-import runtime errors', async () => {
    let calls = 0;
    let caught: unknown = null;
    try {
      await retryDynamicImport(
        async () => {
          calls += 1;
          throw new Error('Unexpected state error');
        },
        [1, 1]
      );
    } catch (err) {
      caught = err;
    }
    expect(calls).toBe(1);
    expect(caught).toBeInstanceOf(Error);
  });
});
