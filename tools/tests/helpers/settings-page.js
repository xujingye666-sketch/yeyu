'use strict';

// Opens the settings page at one field: its category or section, with the row it is folded into open.
async function showSetting(page, id) {
  await page.evaluate((fieldId) => {
    if (currentAppPage() !== 'settings') openModal('settings-modal');
    revealSettingsField(fieldId);
  }, id);
  await page.waitForFunction(() => !_uiMotions.size);
}
async function fillSetting(page, id, value) {
  await showSetting(page, id);
  await page.locator('#' + id).fill(value);
}
async function openSettings(page, section) {
  await page.evaluate((key) => {
    if (currentAppPage() !== 'settings') openModal('settings-modal');
    openSettingsSection(key, true);
  }, section);
  await page.waitForFunction(() => !_uiMotions.size);
}
const saveBar = (page) => page.locator('#settings-modal .save-bar');

module.exports = { showSetting, fillSetting, openSettings, saveBar };
