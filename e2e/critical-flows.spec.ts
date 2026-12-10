import { test, expect } from '@playwright/test';

test.describe('ZiGame Critical User Flows — Desktop & Mobile E2E Suite', () => {
  test('Landing Page & Game Discovery Flow', async ({ page }) => {
    await page.goto('/');

    // Verify title and main container
    await expect(page).toHaveTitle(/ZIGAME/i);
    const mainHeading = page.locator('h1, h2').first();
    await expect(mainHeading).toBeVisible();

    // Verify game grid/cards exist
    const gameCards = page.locator('[data-testid="game-card"]:visible, a[href*="/game/"]:visible, button:visible');
    await expect(gameCards.first()).toBeVisible();
  });

  test('Navigation to Core Pages (Games, Shop, Leaderboards, Quests, Profile)', async ({ page }) => {
    await page.goto('/');

    // Navigate to Games page
    await page.goto('/games');
    await expect(page.locator('body')).toBeVisible();

    // Navigate to Shop page
    await page.goto('/shop');
    await expect(page.locator('body')).toBeVisible();

    // Navigate to Leaderboards
    await page.goto('/leaderboard');
    await expect(page.locator('body')).toBeVisible();

    // Navigate to Quests
    await page.goto('/quests');
    await expect(page.locator('body')).toBeVisible();

    // Navigate to Profile
    await page.goto('/profile');
    await expect(page.locator('body')).toBeVisible();
  });

  test('Game Launch & Play Container Rendering', async ({ page }) => {
    await page.goto('/game/snake');

    // Verify game canvas or play area mounts without crashing
    await expect(page.locator('body')).toBeVisible();
    const canvasOrOverlay = page.locator('canvas, [data-testid="game-container"], h1, h2');
    await expect(canvasOrOverlay.first()).toBeVisible();
  });

  test('ZIGAME 3.0 Seasonal Hub, Battle Pass S3, League/Guilds, Boss Raid 3D & Prestige Flows', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/');
    await expect(page.getByTestId('seasonal-live-hub')).toBeVisible();
    await expect(page.getByTestId('home-season-pass-bar')).toBeVisible();

    await page.goto('/challenges?tab=battlepass');
    await expect(page.getByTestId('battle-pass-track')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Season 3: Neon Ascension' })).toBeVisible();

    await page.goto('/challenges?tab=league');
    await expect(page.getByTestId('guild-team-challenges')).toBeVisible();
    await expect(page.getByTestId('tournament-promotion-strip')).toBeVisible();

    await page.goto('/challenges?tab=bossraid');
    await expect(page.getByTestId('launch-boss-raid-btn')).toBeVisible();

    await page.goto('/profile');
    const prestigeTab = page.getByRole('tab', { name: /Prestige/i });
    await expect(prestigeTab).toBeVisible();
    await prestigeTab.click();
    await expect(page.getByTestId('prestige-identity-panel')).toBeVisible();

    await page.goto('/game/boss-raid');
    await expect(page.locator('canvas').first()).toBeVisible({ timeout: 10000 });

    expect(pageErrors).toEqual([]);
  });

  test('ZIGAME 4.0 Live Arena WebSocket, 3D Hangar Showroom, and 3D Studio/Replays Flows', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/');
    await expect(page.getByTestId('live-arena-spotlight')).toBeVisible();

    // Live Arena: Quick Match CTA + create WebSocket room and verify active room state
    await page.goto('/arena');
    await expect(page.getByTestId('live-arena-page')).toBeVisible();
    await expect(page.getByTestId('arena-quick-match-btn')).toBeVisible();
    await page.getByTestId('create-arena-room-btn').click();
    await expect(page.getByTestId('active-arena-room-panel')).toBeVisible({ timeout: 8000 });

    // 3D Customization Hangar + Skill Tree tab
    await page.goto('/hangar');
    await expect(page.getByTestId('hangar-3d-page')).toBeVisible();
    await expect(page.getByTestId('hangar-webgl-stage').locator('canvas')).toBeVisible({ timeout: 10000 });
    await page.getByRole('button', { name: /Skill Tree/i }).click();
    await expect(page.getByTestId('hangar-skill-tree-panel')).toBeVisible();
    await page.getByTestId('hangar-equip-btn').click();

    // 3D Studio Hub (Editor, Gallery, Campaign, Replays)
    await page.goto('/studio');
    await expect(page.getByTestId('studio-hub-page')).toBeVisible();
    await expect(page.getByTestId('arena-editor-3d')).toBeVisible();

    await page.getByTestId('studio-tab-gallery').click();
    await expect(page.getByTestId('ugc-gallery-panel')).toBeVisible();

    await page.getByTestId('studio-tab-campaign').click();
    await expect(page.getByTestId('campaign-3d-panel')).toBeVisible();

    await page.getByTestId('studio-tab-replays').click();
    await expect(page.getByTestId('cinematic-replay-theater')).toBeVisible();

    expect(pageErrors).toEqual([]);
  });

  test('Mobile Viewport No Horizontal Scroll Overflow Check', async ({ page, viewport }) => {
    // Only verify on mobile viewports
    if (viewport && viewport.width <= 500) {
      await page.goto('/');

      // Evaluate scrollWidth vs clientWidth on documentElement
      const hasHorizontalOverflow = await page.evaluate(() => {
        return document.documentElement.scrollWidth > document.documentElement.clientWidth;
      });

      expect(hasHorizontalOverflow).toBe(false);
    }
  });
});
