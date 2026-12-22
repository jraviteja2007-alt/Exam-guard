import { test, expect } from '@playwright/test';

test.describe('ExamGuard AI End-to-End Platform Smoke', () => {
  test('public website loads navigation, features, and searchable help centre', async ({ page }) => {
    await page.goto('http://localhost:5173/');
    await expect(page.getByRole('heading', { name: /Smarter Examinations/i })).toBeVisible();
    await page.getByRole('link', { name: 'Help Centre' }).first().click();
    await expect(page.getByRole('heading', { name: /Troubleshooting & Candidate Support/i })).toBeVisible();
    await page.getByPlaceholder(/Search camera permissions/i).fill('offline');
    await expect(page.getByText(/Internet connectivity drops/i)).toBeVisible();
  });

  test('authenticated candidate can log in and view assigned assessments', async ({ page }) => {
    await page.goto('http://localhost:5173/login');
    await page.getByLabel('Email Address').fill('candidate@examguard.local');
    await page.getByLabel('Password').fill('ExamGuard@2026');
    await page.getByRole('button', { name: 'Sign In' }).click();
    await expect(page.getByText(/Assigned Examinations/i)).toBeVisible();
  });
});
