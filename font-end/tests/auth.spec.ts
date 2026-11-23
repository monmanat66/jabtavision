import { test, expect } from './setup';
import { test as anonymous } from '@playwright/test';
import { cameras, summary } from './fixtures';

anonymous('anonymous requests require login and cannot access camera media', async ({ page, request }) => {
  await page.goto('/summary');
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByRole('button', { name: 'เข้าสู่ระบบ', exact: true })).toBeVisible();
  expect((await request.get('/api/auth/me')).status()).toBe(401);
  expect((await request.get('/api/cameras')).status()).toBe(401);
  expect((await request.get('/api/stream?id=1')).status()).toBe(401);
  expect((await request.get('/api/auth/media?camera_id=1')).status()).toBe(404);
});

for (const role of ['user', 'admin', 'master_admin']) {
  test(`${role} navigation and direct page access follow permissions`, async ({ page }) => {
    const permissions = ['dashboard.view', 'live.view'];
    if (role !== 'user') permissions.push('reports.export');
    if (role === 'master_admin') permissions.push('cameras.manage', 'ai.manage');
    await page.route('**/api/auth/me', r => r.fulfill({ json: { user: {
      id: 'scoped', username: role, name: role, role, role_code: role,
      enabled: true, must_change_password: false, camera_ids: ['1'],
      permissions, csrf: 'test-csrf',
    } } }));
    await page.route('**/api/cameras', r => r.fulfill({ json: { cameras } }));
    await page.route('**/api/summary?**', r => r.fulfill({ json: summary }));
    await page.goto('/summary');
    const nav = page.getByRole('navigation').getByRole('link', { name: 'จัดการกล้อง', exact: true });
    if (role === 'master_admin') await expect(nav).toBeVisible();
    else await expect(nav).toHaveCount(0);
    const reports = page.getByRole('navigation').getByRole('link', { name: 'ส่งออกรายงาน', exact: true });
    if (role === 'user') await expect(reports).toHaveCount(0);
    else await expect(reports).toBeVisible();
    await page.goto('/users');
    await expect(page.getByText('คุณไม่มีสิทธิ์เข้าถึงหน้านี้', { exact: true })).toBeVisible();
    if (role !== 'master_admin') {
      await page.goto('/cameras');
      await expect(page.getByText('คุณไม่มีสิทธิ์เข้าถึงหน้านี้', { exact: true })).toBeVisible();
    }
  });
}
