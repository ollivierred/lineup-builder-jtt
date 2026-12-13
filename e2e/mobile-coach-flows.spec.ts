import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

async function assertNoHorizontalOverflow(page: Page) {
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth
  }));
  expect(scrollWidth).toBeLessThanOrEqual(clientWidth + 2);
}

async function waitForAppReady(page: Page) {
  await page.addInitScript(() => {
    window.localStorage.setItem('jtt_dev_e2e_open_mode', '1');
  });
  await page.goto('/');
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
}

test.describe('Mobile Coach & Parent Flows (390×844)', () => {
  test('navigates all bottom tabs without horizontal overflow and switches teams', async ({ page }) => {
    await waitForAppReady(page);
    await assertNoHorizontalOverflow(page);

    const nav = page.getByRole('navigation', { name: 'Main navigation' });

    await nav.getByRole('button', { name: 'Check-In' }).click();
    await expect(nav.getByRole('button', { name: 'Check-In' })).toHaveAttribute('aria-current', 'page');
    await assertNoHorizontalOverflow(page);

    // Open mobile team switcher in the bottom dock and switch to the second team
    const switcherBtn = nav.getByRole('button', { name: /Switch team/i });
    await expect(switcherBtn).toBeVisible();
    await switcherBtn.click();

    const teamMenu = page.getByRole('menu', { name: 'Switch team' });
    await expect(teamMenu).toBeVisible();
    const teamOptions = teamMenu.getByRole('menuitemradio');
    const optionCount = await teamOptions.count();
    expect(optionCount).toBeGreaterThanOrEqual(2);

    const secondTeamLabel = (await teamOptions.nth(1).textContent()) || '';
    await teamOptions.nth(1).click();
    await expect(teamMenu).toBeHidden();
    await expect(switcherBtn).toContainText(`2/${optionCount}`);

    // Continue through Lineup and Matchday tabs
    await nav.getByRole('button', { name: 'Lineup' }).click();
    await expect(nav.getByRole('button', { name: 'Lineup' })).toHaveAttribute('aria-current', 'page');
    await assertNoHorizontalOverflow(page);

    await nav.getByRole('button', { name: 'Matchday' }).click();
    await expect(nav.getByRole('button', { name: 'Matchday' })).toHaveAttribute('aria-current', 'page');
    await assertNoHorizontalOverflow(page);

    // Confirm team selection persisted across tabs
    expect(secondTeamLabel.length).toBeGreaterThan(0);
    await expect(switcherBtn).toContainText(`2/${optionCount}`);
  });

  test('marks players available, runs Lineup Auto-Fill, and persists across reload', async ({ page }) => {
    await waitForAppReady(page);

    const nav = page.getByRole('navigation', { name: 'Main navigation' });
    await nav.getByRole('button', { name: 'Check-In' }).click();

    // Switch to Players sub-tab (uses ARIA role="tab")
    const playersSubTab = page.getByRole('tab', { name: 'Players' }).first();
    await playersSubTab.click();
    await expect(playersSubTab).toHaveAttribute('aria-selected', 'true');
    await assertNoHorizontalOverflow(page);

    // Mark all players IN via the bulk availability slide toggle so Auto-Fill has a full roster
    const allGroup = page.getByRole('group', { name: 'Set availability for all players' });
    await expect(allGroup).toBeVisible();
    await allGroup.getByRole('button', { name: 'Mark all players IN' }).click();

    // Move to Lineup tab and trigger Auto-Fill
    await nav.getByRole('button', { name: 'Lineup' }).click();
    const autoFillBtn = page.getByRole('button', { name: /Auto-Fill/i }).first();
    await expect(autoFillBtn).toBeVisible();
    await autoFillBtn.click();

    // Verify localStorage saved assigned players in courts
    const readFilledSlots = () =>
      page.evaluate(() => {
        const raw = window.localStorage.getItem('jtt_lineup_builder_v1');
        if (!raw) return 0;
        const parsed = JSON.parse(raw);
        const team =
          parsed.teams?.find((t: { id: string }) => t.id === parsed.activeTeamId) ||
          parsed.teams?.[0];
        if (!team?.courts) return 0;
        return team.courts.reduce(
          (sum: number, c: { slots?: string[] }) =>
            sum + (c.slots || []).filter((s) => Boolean(s)).length,
          0
        );
      });

    await expect.poll(readFilledSlots).toBeGreaterThan(0);
    const filledBeforeReload = await readFilledSlots();

    // Reload page and confirm persistence
    await page.reload();
    await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();

    const filledAfterReload = await readFilledSlots();
    expect(filledAfterReload).toBe(filledBeforeReload);
  });

  test('opens Help guidelines and Match History from Settings cleanly on mobile', async ({ page }) => {
    await waitForAppReady(page);

    // Open Settings modal from top header
    const settingsBtn = page.getByRole('button', { name: 'Settings' }).first();
    await expect(settingsBtn).toBeVisible();
    await settingsBtn.click();

    const settingsDialog = page.getByRole('dialog');
    await expect(settingsDialog).toBeVisible();
    await assertNoHorizontalOverflow(page);

    // Open Help (Guidelines & Checklist)
    await settingsDialog.getByRole('button', { name: /Help/i }).click();
    await expect(page.getByText(/Guidelines|Checklist/i).first()).toBeVisible();
    await assertNoHorizontalOverflow(page);

    // Close Help guide via Escape or Close button
    await page.keyboard.press('Escape');

    // Re-open Settings and open Match History
    await settingsBtn.click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: /Match History/i }).click();
    await expect(page.getByText('Match History').first()).toBeVisible();
    await assertNoHorizontalOverflow(page);
  });

  test('Parent RSVP route renders clean fallback without coach navigation', async ({ page }) => {
    await page.goto('/?r=invalid');

    await expect(page.getByText(/This RSVP link is invalid or incomplete/i)).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Main navigation' })).toHaveCount(0);
    await assertNoHorizontalOverflow(page);
  });

  test('screenshot OCR endpoint requires a verified Firebase ID token', async ({ request }) => {
    const unauthRes = await request.post('/api/parse-tennislink', {
      data: {
        images: [{ mimeType: 'image/png', data: 'iVBORw0KGgo=' }]
      }
    });
    expect(unauthRes.status()).toBe(401);
    const unauthBody = await unauthRes.json();
    expect(unauthBody.code).toBe('AUTH_REQUIRED');

    const badTokenRes = await request.post('/api/parse-tennislink', {
      headers: {
        Authorization: 'Bearer not-a-real-firebase-jwt'
      },
      data: {
        images: [{ mimeType: 'image/png', data: 'iVBORw0KGgo=' }]
      }
    });
    expect(badTokenRes.status()).toBe(401);
    const badTokenBody = await badTokenRes.json();
    expect(badTokenBody.code).toBe('AUTH_REQUIRED');
  });

  test('assigns slot via picker, swaps two court slots, and toggles court default on Lineup', async ({ page }) => {
    await waitForAppReady(page);

    const nav = page.getByRole('navigation', { name: 'Main navigation' });
    await nav.getByRole('button', { name: 'Check-In' }).click();
    await page.getByRole('tab', { name: 'Players' }).first().click();
    await page.getByRole('group', { name: 'Set availability for all players' })
      .getByRole('button', { name: 'Mark all players IN' })
      .click();

    await nav.getByRole('button', { name: 'Lineup' }).click();
    await assertNoHorizontalOverflow(page);

    const readActiveTeam = () =>
      page.evaluate(() => {
        const raw = window.localStorage.getItem('jtt_lineup_builder_v1');
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        return (
          parsed.teams?.find((t: { id: string }) => t.id === parsed.activeTeamId) ||
          parsed.teams?.[0] ||
          null
        );
      });

    // 1. Tap the first slot to open SlotPickerModal and manually assign a player
    const firstSlot = page.locator('[data-drop-slot="true"]').first();
    await expect(firstSlot).toBeVisible();
    const firstCourtId = await firstSlot.getAttribute('data-court-id');
    expect(firstCourtId).toBeTruthy();

    await firstSlot.locator('button').first().click();
    const pickerDialog = page.getByRole('dialog');
    await expect(pickerDialog).toBeVisible();
    await expect(pickerDialog.getByRole('heading', { name: /^Assign / })).toBeVisible();
    await assertNoHorizontalOverflow(page);

    // Pick the first available IN player option inside the scrollable list
    const playerOptionButtons = pickerDialog.locator('.overflow-y-auto button').filter({
      hasNotText: 'Clear Slot'
    });
    await expect(playerOptionButtons.first()).toBeVisible();
    await playerOptionButtons.first().click();
    await expect(pickerDialog).toBeHidden();

    await expect
      .poll(async () => {
        const team = await readActiveTeam();
        const court = team?.courts?.find((c: { id: string }) => c.id === firstCourtId);
        return Boolean(court?.slots?.[0]);
      })
      .toBe(true);

    // 2. Run Auto-Fill so multiple slots are populated, then swap slot 0 and slot 1
    await page.getByRole('button', { name: /Auto-Fill/i }).first().click();
    await expect
      .poll(async () => {
        const team = await readActiveTeam();
        const court = team?.courts?.find((c: { id: string }) => c.id === firstCourtId);
        return (court?.slots || []).filter(Boolean).length;
      })
      .toBeGreaterThanOrEqual(2);

    const beforeSwapTeam = await readActiveTeam();
    const beforeCourt = beforeSwapTeam.courts.find((c: { id: string }) => c.id === firstCourtId);
    const firstSlotPidBefore = beforeCourt.slots[0];
    const secondSlotPidBefore = beforeCourt.slots[1];
    expect(firstSlotPidBefore).toBeTruthy();
    expect(secondSlotPidBefore).toBeTruthy();
    expect(firstSlotPidBefore).not.toBe(secondSlotPidBefore);

    const slot0El = page.locator(`[data-drop-slot="true"][data-court-id="${firstCourtId}"][data-slot-idx="0"]`);
    const slot1El = page.locator(`[data-drop-slot="true"][data-court-id="${firstCourtId}"][data-slot-idx="1"]`);

    await slot0El.getByRole('button', { name: /^Swap / }).click();
    await expect(page.getByText(/Tap another slot to swap/i)).toBeVisible();
    await slot1El.locator('button').first().click();
    await expect(page.getByText(/Tap another slot to swap/i)).toBeHidden();

    await expect
      .poll(async () => {
        const team = await readActiveTeam();
        const court = team?.courts?.find((c: { id: string }) => c.id === firstCourtId);
        return { s0: court?.slots?.[0], s1: court?.slots?.[1] };
      })
      .toEqual({ s0: secondSlotPidBefore, s1: firstSlotPidBefore });

    // 3. Open the first court's ••• menu, mark it defaulted, verify persisted state, then clear default
    const courtLabel = beforeCourt.label as string;
    await page.getByRole('button', { name: `Court options for ${courtLabel}` }).click();
    const courtMenu = page.getByRole('menu');
    await expect(courtMenu).toBeVisible();
    await courtMenu.getByRole('menuitem', { name: 'Mark Defaulted' }).click();

    await expect(page.getByText('Match Defaulted').first()).toBeVisible();
    await expect
      .poll(async () => {
        const team = await readActiveTeam();
        const court = team?.courts?.find((c: { id: string }) => c.id === firstCourtId);
        return {
          isDefaulted: Boolean(court?.isDefaulted),
          filledCount: (court?.slots || []).filter(Boolean).length
        };
      })
      .toEqual({ isDefaulted: true, filledCount: 0 });
    await assertNoHorizontalOverflow(page);

    await page.getByRole('button', { name: 'Clear Default' }).first().click();
    await expect
      .poll(async () => {
        const team = await readActiveTeam();
        const court = team?.courts?.find((c: { id: string }) => c.id === firstCourtId);
        return Boolean(court?.isDefaulted);
      })
      .toBe(false);
  });

  test('enters court scores on Scorecard and logs match to Match History', async ({ page }) => {
    await waitForAppReady(page);

    const nav = page.getByRole('navigation', { name: 'Main navigation' });
    await nav.getByRole('button', { name: 'Check-In' }).click();

    // Ensure Details are unlocked, Home is selected, and enter a synthetic opponent name
    const unlockDetailsBtn = page.getByRole('button', { name: /^Unlock$/ }).first();
    if (await unlockDetailsBtn.isVisible().catch(() => false)) {
      await unlockDetailsBtn.click();
    }
    await page.getByRole('group', { name: 'Home or Away' }).getByRole('button', { name: 'Home' }).click();
    await page.getByPlaceholder('Opponent Team').fill('Northside Club');

    // Mark all players IN and Auto-Fill lineup
    await page.getByRole('tab', { name: 'Players' }).first().click();
    await page.getByRole('group', { name: 'Set availability for all players' })
      .getByRole('button', { name: 'Mark all players IN' })
      .click();

    await nav.getByRole('button', { name: 'Lineup' }).click();
    await page.getByRole('button', { name: /Auto-Fill/i }).first().click();

    // Navigate to Matchday -> Scorecard
    await nav.getByRole('button', { name: 'Matchday' }).click();
    const scorecardTab = page.getByRole('tab', { name: 'Scorecard' }).first();
    await scorecardTab.click();
    await expect(scorecardTab).toHaveAttribute('aria-selected', 'true');
    await assertNoHorizontalOverflow(page);

    // Enter scores for the first court (e.g., Doubles #1)
    const oppScoreInput = page.locator('input[aria-label^="Opponent score for "]').first();
    await expect(oppScoreInput).toBeVisible();
    const oppAriaLabel = (await oppScoreInput.getAttribute('aria-label')) || '';
    const courtLabel = oppAriaLabel.replace(/^Opponent score for /, '');
    expect(courtLabel.length).toBeGreaterThan(0);

    const ourScoreInput = page.locator(`input[aria-label$="score for ${courtLabel}"]`).first();
    await expect(ourScoreInput).toBeVisible();
    await ourScoreInput.fill('8');
    await oppScoreInput.fill('5');

    await expect(ourScoreInput).toHaveValue('8');
    await expect(oppScoreInput).toHaveValue('5');

    // Log match from Scorecard
    const logMatchBtn = page.getByRole('button', { name: /Log Match/i }).first();
    await expect(logMatchBtn).toBeVisible();
    await logMatchBtn.click();

    await expect(page.getByText('Match logged to History').first()).toBeVisible();
    await assertNoHorizontalOverflow(page);

    // Verify logged match appears in Matchday -> History sub-tab
    await page.getByRole('button', { name: 'View History' }).first().click();
    await expect(page.getByText(/Northside Club/i).first()).toBeVisible();
    await assertNoHorizontalOverflow(page);

    // Also verify logged match appears in Settings -> Match History
    await page.getByRole('button', { name: 'Settings' }).first().click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: /Match History/i }).click();
    await expect(page.getByText(/Northside Club/i).first()).toBeVisible();
    await assertNoHorizontalOverflow(page);
  });

  test('Private Club Mode blocks unauthenticated visitors cleanly without exposing demo data', async ({ page }) => {
    await page.goto('/');

    await expect(page.getByText('Private Club Access')).toBeVisible();
    await expect(page.getByRole('button', { name: /Sign in with Google/i })).toBeVisible();
    await expect(page.getByText(/Parents:/i)).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Main navigation' })).toHaveCount(0);
    await expect(page.getByText(/Baseline Club/i)).toHaveCount(0);
    await assertNoHorizontalOverflow(page);
  });

  test('Co-Coach invite link renders clean full-screen sign-in gate with zero demo data behind it', async ({ page }) => {
    // Even if Open Coach Mode is active, Co-Coach invite links stay cleanly gated
    await page.addInitScript(() => {
      window.localStorage.setItem('jtt_dev_e2e_open_mode', '1');
    });
    await page.goto('/?coachInvite=cinv_1234567890abcdef1234');

    await expect(page.getByText('Co-Coach Invite')).toBeVisible();
    await expect(page.getByRole('heading', { name: /Sign in to join/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Sign in with Google/i })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Main navigation' })).toHaveCount(0);
    await expect(page.getByText(/Baseline Club/i)).toHaveCount(0);
    await assertNoHorizontalOverflow(page);
  });

  test('Home tile Matches button opens Lineup when open and scrolls to Order of Play when full', async ({ page }) => {
    await waitForAppReady(page);
    const nav = page.getByRole('navigation', { name: 'Main navigation' });

    // Team 1 starts 4/4 filled -> Matches pill stays on Home and smooth-scrolls to Order of Play
    const fullMatchesBtn = page.getByRole('button', { name: /View Order of Play for/i }).first();
    await expect(fullMatchesBtn).toBeVisible();
    await fullMatchesBtn.click();

    await expect(nav.getByRole('button', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(100);

    // Tapping the new Scorecard icon button on the tile navigates directly to Matchday Scorecard
    await page.evaluate(() => window.scrollTo(0, 0));
    const scorecardTileBtn = page.getByRole('button', { name: /Open scorecard for/i }).first();
    await expect(scorecardTileBtn).toBeVisible();
    await scorecardTileBtn.click();
    await expect(nav.getByRole('button', { name: 'Matchday' })).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('tab', { name: 'Scorecard' }).first()).toHaveAttribute('aria-selected', 'true');

    // Switch to Team 2 (starts 0/4 open) -> Matches pill opens Lineup
    await nav.getByRole('button', { name: 'Home' }).click();
    await page.getByRole('button', { name: /Switch to 12's/i }).click();
    const openMatchesBtn = page.getByRole('button', { name: /Edit lineup for 12's/i }).first();
    await expect(openMatchesBtn).toBeVisible();
    await openMatchesBtn.click();
    await expect(nav.getByRole('button', { name: 'Lineup' })).toHaveAttribute('aria-current', 'page');

    // Switch back to Team 1, mark all players IN (so status is Lineup Ready), then tap active tile body -> Matchday Scorecard
    await nav.getByRole('button', { name: 'Home' }).click();
    await page.getByRole('button', { name: /Switch to 14's/i }).click();
    await nav.getByRole('button', { name: 'Check-In' }).click();
    await page.getByRole('tab', { name: 'Players' }).first().click();
    await page.getByRole('button', { name: 'Mark all players IN' }).click();
    await nav.getByRole('button', { name: 'Home' }).click();

    const activeTile = page.getByRole('button', { name: /Open Matchday Scorecard for/i }).first();
    await expect(activeTile).toBeVisible();
    await activeTile.locator('h4').click();
    await expect(nav.getByRole('button', { name: 'Matchday' })).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('tab', { name: 'Scorecard' }).first()).toHaveAttribute('aria-selected', 'true');
  });

  test('Match-Day Mode toggle previews Match-Day Coach view and exits cleanly back to Head Coach', async ({ page }) => {
    await waitForAppReady(page);
    const nav = page.getByRole('navigation', { name: 'Main navigation' });

    // Starts in Head Coach view with 4 tabs including Check-In
    await expect(nav.getByRole('button', { name: 'Check-In' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Reset' }).first()).toBeVisible();

    // Open Settings and turn ON Match-Day Mode
    await page.getByRole('button', { name: 'Settings' }).first().click();
    const settingsDialog = page.getByRole('dialog');
    await expect(settingsDialog).toBeVisible();
    await expect(settingsDialog.getByRole('button', { name: /Roster & Contacts/i })).toBeVisible();
    await expect(settingsDialog.getByRole('button', { name: /Message Templates/i })).toBeVisible();

    const matchDaySwitch = settingsDialog.getByRole('switch', { name: 'Toggle Match-Day Mode' });
    await expect(matchDaySwitch).toHaveAttribute('aria-checked', 'false');
    await matchDaySwitch.click();
    await expect(matchDaySwitch).toHaveAttribute('aria-checked', 'true');

    // Admin-only Settings rows hide immediately while Match-Day Mode toggle stays visible
    await expect(settingsDialog.getByRole('button', { name: /Roster & Contacts/i })).toHaveCount(0);
    await expect(settingsDialog.getByRole('button', { name: /^Teams$/i })).toHaveCount(0);
    await expect(settingsDialog.getByRole('button', { name: /Message Templates/i })).toHaveCount(0);
    await expect(settingsDialog.getByRole('button', { name: /Backups & Restore/i })).toHaveCount(0);
    await expect(settingsDialog.getByRole('button', { name: /Match History/i })).toBeVisible();

    // Close Settings and check streamlined Home + 3-tab bottom dock
    await page.keyboard.press('Escape');
    await expect(settingsDialog).toBeHidden();
    await expect(nav.getByRole('button', { name: 'Check-In' })).toHaveCount(0);
    await expect(nav.getByRole('button', { name: 'Home' })).toBeVisible();
    await expect(nav.getByRole('button', { name: 'Lineup' })).toBeVisible();
    await expect(nav.getByRole('button', { name: 'Matchday' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Reset' })).toHaveCount(0);
    await assertNoHorizontalOverflow(page);

    // Tapping the Calendar button on the Home tile opens the read-only Match Info sheet
    await page.getByRole('button', { name: /Match details for/i }).first().click();
    const infoSheet = page.getByRole('dialog', { name: /Match Info/i });
    await expect(infoSheet).toBeVisible();
    await expect(infoSheet.getByText('Squad Availability', { exact: true })).toBeVisible();
    await assertNoHorizontalOverflow(page);
    await page.keyboard.press('Escape');
    await expect(infoSheet).toBeHidden();

    // Lineup unlocks full controls (Auto-Fill, + Add Doubles / + Add Singles, Lock/Unlock, Player History)
    await nav.getByRole('button', { name: 'Lineup' }).click();
    await expect(page.getByRole('button', { name: /Auto-Fill/i }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: /Lock lineup|Unlock lineup/i }).first()).toBeVisible();
    await page.getByRole('button', { name: 'Lineup options' }).click();
    await expect(page.getByRole('menuitem', { name: 'Player History' })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: /\+ Add Doubles/i })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: /\+ Add Singles/i })).toBeVisible();
    await page.keyboard.press('Escape');
    await assertNoHorizontalOverflow(page);

    // Matchday shows Scorecard + History only (no Messages tab), and History hides Add Past
    await nav.getByRole('button', { name: 'Matchday' }).click();
    await expect(page.getByRole('tab', { name: 'Messages' })).toHaveCount(0);
    await expect(page.getByRole('tab', { name: 'Scorecard' }).first()).toBeVisible();
    await expect(page.getByRole('tab', { name: 'History' }).first()).toBeVisible();
    await page.getByRole('tab', { name: 'History' }).first().click();
    await expect(page.getByRole('button', { name: /Add Past/i })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Log Current/i })).toBeVisible();
    await assertNoHorizontalOverflow(page);

    // Exit Match-Day Mode via the header pill and confirm Head Coach view returns
    const exitPill = page.getByRole('button', { name: /Match-Day Mode preview/i }).first();
    await expect(exitPill).toBeVisible();
    await exitPill.click();
    await expect(nav.getByRole('button', { name: 'Check-In' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Messages' }).first()).toBeVisible();
  });
});



