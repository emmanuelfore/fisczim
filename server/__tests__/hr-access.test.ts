import { describe, it, expect } from 'vitest';
import { isHrPermission, isHrRole } from '../../shared/hr-access';
describe('HR role boundary', () => {
 it('allows payroll and HR user administration', () => {
  expect(['nav.payroll', 'payroll.view', 'payroll.approve', 'users.manage'].every(isHrPermission)).toBe(true);
 });
 it('rejects platform wildcard, accounting and POS access', () => {
  for (const key of ['*', 'nav.dashboard', 'nav.pos', 'accounting.view']) expect(isHrPermission(key)).toBe(false);
 });
 it('rejects mixed roles and privileged legacy aliases', () => {
  expect(isHrRole({permissions:['payroll.view','nav.pos']})).toBe(false);
  expect(isHrRole({legacyRole:'admin',permissions:['payroll.view']})).toBe(false);
  expect(isHrRole({permissions:['nav.payroll','payroll.view']})).toBe(true);
 });
});
