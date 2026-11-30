import { describe, it, expect } from 'vitest';
import { cleanMongoUri, maskMongoUri, mongoUriProblems, withCredentials } from '../src/config/mongoUri.js';

const GOOD = 'mongodb+srv://user:Abc123xyz@cluster0.abcde.mongodb.net/deskfolio?retryWrites=true&w=majority';

describe('MONGODB_URI helpers', () => {
  it('accepts a correct Atlas string and local strings without credentials', () => {
    expect(mongoUriProblems(GOOD)).toEqual([]);
    expect(mongoUriProblems('mongodb://127.0.0.1:27017/deskfolio-test')).toEqual([]);
  });

  it('cleans common paste slips', () => {
    for (const raw of [`  ${GOOD}\n`, `"${GOOD}"`, `MONGODB_URI=${GOOD}`, GOOD.replace('net/', 'net/\n'), `'${GOOD}' `]) {
      expect(cleanMongoUri(raw)).toBe(GOOD);
    }
  });

  it('encodes special characters in a raw password so the URI parses', () => {
    const raw = GOOD.replace('Abc123xyz', 'p@ss:w/rd?#%x');
    const cleaned = cleanMongoUri(raw);
    expect(cleaned).toBe(GOOD.replace('Abc123xyz', encodeURIComponent('p@ss:w/rd?#%x')));
    expect(mongoUriProblems(cleaned)).toEqual([]);
    // Already-encoded passwords are not double-encoded.
    expect(cleanMongoUri(cleaned)).toBe(cleaned);
    // Plain passwords are untouched.
    expect(cleanMongoUri(GOOD)).toBe(GOOD);
  });

  describe('MONGODB_PASSWORD (withCredentials)', () => {
    const NO_PW = 'mongodb+srv://deskfolio_app@cluster0.abcde.mongodb.net/deskfolio?retryWrites=true&w=majority';
    const WITH = (pw) => NO_PW.replace('deskfolio_app@', `deskfolio_app:${pw}@`);

    it('adds the password to a URI that has none', () => {
      const uri = cleanMongoUri(withCredentials(NO_PW, 'Abc123xyz'));
      expect(uri).toBe(WITH('Abc123xyz'));
      expect(mongoUriProblems(uri)).toEqual([]);
    });

    it('replaces a password already in the URI (even a wrong or placeholder one)', () => {
      for (const old of ['oldpass', '<db_password>', 'p@ss']) {
        expect(cleanMongoUri(withCredentials(WITH(old), 'Abc123xyz'))).toBe(WITH('Abc123xyz'));
      }
    });

    it('trims whitespace and newlines from pasting, but keeps the password itself exactly', () => {
      expect(cleanMongoUri(withCredentials(NO_PW, '  Abc123xyz\n'))).toBe(WITH('Abc123xyz'));
      const odd = 'p@ss:w/rd?#%x';
      const uri = cleanMongoUri(withCredentials(NO_PW, odd));
      expect(decodeURIComponent(uri.match(/deskfolio_app:([^@]+)@/)[1])).toBe(odd);
      expect(mongoUriProblems(uri)).toEqual([]);
    });

    it('uses MONGODB_USER when given and leaves the URI alone without a password', () => {
      expect(cleanMongoUri(withCredentials(NO_PW, 'Abc123xyz', 'other_user'))).toBe(
        WITH('Abc123xyz').replace('deskfolio_app:', 'other_user:'),
      );
      expect(withCredentials(NO_PW, '')).toBe(NO_PW);
      expect(withCredentials(NO_PW, undefined)).toBe(NO_PW);
    });

    it('explains a missing password', () => {
      expect(mongoUriProblems(cleanMongoUri(NO_PW)).join()).toMatch(/set MONGODB_PASSWORD/);
    });
  });

  it('catches a leftover <db_password> placeholder even after encoding', () => {
    for (const pw of ['<db_password>', '<db_password>MyPass123', 'MyPass123<db_password>', 'db_passwordMyPass123']) {
      const cleaned = cleanMongoUri(GOOD.replace('Abc123xyz', pw));
      expect(mongoUriProblems(cleaned).join()).toMatch(/placeholder/);
    }
  });

  it('explains placeholders, missing parts and unsafe password characters', () => {
    expect(mongoUriProblems(GOOD.replace('Abc123xyz', '<db_password>')).join()).toMatch(/angle brackets/);
    expect(mongoUriProblems('Abc123xyz').join()).toMatch(/must start with/);
    expect(mongoUriProblems(GOOD.replace('Abc123xyz', 'p@ss')).join()).toMatch(/more than one "@"/);
    expect(mongoUriProblems(GOOD.replace('Abc123xyz', 'pa/ss')).join()).toMatch(/"\/", "\?" or "#"/);
    expect(mongoUriProblems(GOOD.replace('Abc123xyz', 'pa:ss')).join()).toMatch(/contains ":"/);
    expect(mongoUriProblems('mongodb+srv://cluster0.abcde.mongodb.net/x').join()).toMatch(/no "@"/);
  });

  it('never prints the password', () => {
    const masked = maskMongoUri(GOOD);
    expect(masked).not.toContain('Abc123xyz');
    const tricky = maskMongoUri(GOOD.replace('Abc123xyz', 'se@cr@et'));
    for (const piece of ['se@', 'cr@', '@et', 'cr@et']) expect(tricky).not.toContain(piece);
    expect(tricky).toMatch(/:•+@cluster0/);
    expect(masked).toMatch(/^mongodb\+srv:\/\/user:•+@cluster0\.abcde\.mongodb\.net\/deskfolio\?/);
  });
});
