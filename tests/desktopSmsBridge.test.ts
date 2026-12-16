import { describe, expect, it } from 'bun:test';
import {
  buildGroupThreadKey,
  buildZipBytes,
  DESKTOP_SMS_BRIDGE_VERSION,
  getDesktopSmsExtensionFiles,
  matchesExistingGroupTitle,
  normalizeBridgePhones
} from '../src/utils/desktopSmsBridge';

describe('desktopSmsBridge', () => {
  describe('normalizeBridgePhones', () => {
    it('normalizes formatted US and international phone numbers and deduplicates', () => {
      expect(
        normalizeBridgePhones([
          '(913) 555-0192',
          '913.555.0192',
          '1-816-555-0144',
          '+44 20 7946 0958',
          '   ',
          '12345'
        ])
      ).toEqual(['9135550192', '+18165550144', '+442079460958']);
    });

    it('drops invalid or empty entries cleanly', () => {
      expect(normalizeBridgePhones(['', 'abc', '555-12'])).toEqual([]);
    });
  });

  describe('group thread key & existing group matching', () => {
    it('produces identical sorted canonical keys regardless of phone order or formatting', () => {
      const a = buildGroupThreadKey(['(913) 300-0495', '+1 816-555-0199']);
      const b = buildGroupThreadKey(['816.555.0199', '1-913-300-0495']);
      expect(a).toBe('8165550199|9133000495');
      expect(a).toBe(b);
    });

    it('matches existing group chats by raw phone numbers, full names, shortened first names, or mixed', () => {
      const targets = [
        { phone: '9133000495', resolvedName: 'Sarah Mick' },
        { phone: '+18165550199', resolvedName: 'Dave Mick' }
      ];

      expect(matchesExistingGroupTitle('(816) 555-0199, (913) 300-0495', targets)).toBe(true);
      expect(matchesExistingGroupTitle('Dave Mick, Sarah Mick', targets)).toBe(true);
      expect(matchesExistingGroupTitle('Dave, Sarah', targets)).toBe(true);
      expect(matchesExistingGroupTitle('Sarah & Dave', targets)).toBe(true);
      expect(matchesExistingGroupTitle('Sarah Mick, (816) 555-0199', targets)).toBe(true);
      expect(matchesExistingGroupTitle('Dave, Sarah, You', targets)).toBe(true);
    });

    it('rejects 1-on-1 chats, larger groups, and mismatched recipients', () => {
      const targets = [
        { phone: '9133000495', resolvedName: 'Sarah Mick' },
        { phone: '8165550199', resolvedName: 'Dave Mick' }
      ];

      expect(matchesExistingGroupTitle('Sarah Mick', targets)).toBe(false);
      expect(matchesExistingGroupTitle('Dave, Sarah, Coach Alex', targets)).toBe(false);
      expect(matchesExistingGroupTitle('Sarah, Sarah', targets)).toBe(false);
      expect(matchesExistingGroupTitle('Mick Family', targets)).toBe(false);
    });
  });

  describe('getDesktopSmsExtensionFiles', () => {
    it('generates a complete Manifest V3 Chrome extension bundle', () => {
      const files = getDesktopSmsExtensionFiles();
      const paths = files.map((f) => f.path);

      expect(paths).toEqual([
        'court-captain-messages-bridge/manifest.json',
        'court-captain-messages-bridge/background.js',
        'court-captain-messages-bridge/bridge-app.js',
        'court-captain-messages-bridge/bridge-messages.js',
        'court-captain-messages-bridge/README.txt'
      ]);

      const manifestFile = files.find((f) => f.path.endsWith('manifest.json'));
      expect(manifestFile).toBeDefined();

      const manifest = JSON.parse(manifestFile!.content) as {
        manifest_version: number;
        version: string;
        permissions: string[];
        host_permissions: string[];
        background: { service_worker: string };
        content_scripts: Array<{ matches: string[]; js: string[] }>;
      };

      expect(manifest.manifest_version).toBe(3);
      expect(manifest.version).toBe(DESKTOP_SMS_BRIDGE_VERSION);
      expect(manifest.permissions).toContain('tabs');
      expect(manifest.permissions).toContain('storage');
      expect(manifest.host_permissions).toContain('https://messages.google.com/*');
      expect(manifest.background.service_worker).toBe('background.js');

      const appScript = manifest.content_scripts.find((c) => c.js.includes('bridge-app.js'));
      const messagesScript = manifest.content_scripts.find((c) => c.js.includes('bridge-messages.js'));
      expect(appScript?.matches).toContain('https://*.github.io/*');
      expect(appScript?.matches).toContain('https://*.run.app/*');
      expect(messagesScript?.matches).toContain('https://messages.google.com/web/*');
    });

    it('generates syntactically valid JavaScript for all extension scripts', () => {
      const files = getDesktopSmsExtensionFiles().filter((f) => f.path.endsWith('.js'));
      expect(files.length).toBe(3);
      for (const file of files) {
        expect(() => new Function(file.content)).not.toThrow();
      }
    });
  });

  describe('buildZipBytes', () => {
    it('produces a valid Store-method ZIP archive with matching headers and payloads', () => {
      const files = getDesktopSmsExtensionFiles();
      const zip = buildZipBytes(files);
      const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
      const decoder = new TextDecoder();

      // Verify local file headers and embedded file data sequentially
      let offset = 0;
      const extracted = new Map<string, string>();
      for (let i = 0; i < files.length; i++) {
        expect(view.getUint32(offset, true)).toBe(0x04034b50);
        const compressedSize = view.getUint32(offset + 18, true);
        const uncompressedSize = view.getUint32(offset + 22, true);
        const nameLen = view.getUint16(offset + 26, true);
        const extraLen = view.getUint16(offset + 28, true);
        expect(compressedSize).toBe(uncompressedSize);

        const nameStart = offset + 30;
        const dataStart = nameStart + nameLen + extraLen;
        const name = decoder.decode(zip.subarray(nameStart, nameStart + nameLen));
        const content = decoder.decode(zip.subarray(dataStart, dataStart + uncompressedSize));
        extracted.set(name, content);

        offset = dataStart + compressedSize;
      }

      expect(extracted.size).toBe(files.length);
      for (const file of files) {
        expect(extracted.get(file.path)).toBe(file.content);
      }

      // Verify Central Directory header starts at exact offset
      expect(view.getUint32(offset, true)).toBe(0x02014b50);

      // Verify End of Central Directory (EOCD) at end of buffer
      const eocdOffset = zip.length - 22;
      expect(view.getUint32(eocdOffset, true)).toBe(0x06054b50);
      expect(view.getUint16(eocdOffset + 8, true)).toBe(files.length);
      expect(view.getUint16(eocdOffset + 10, true)).toBe(files.length);
      expect(view.getUint32(eocdOffset + 16, true)).toBe(offset);
    });
  });
});
